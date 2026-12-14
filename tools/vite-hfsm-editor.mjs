/**
 * Development tooling module. Dev-only endpoints backing the visual HFSM Editor.
 * File: tools/vite-hfsm-editor.mjs
 *
 * `apply: "serve"` guarantees this middleware never enters production builds.
 * Writes are validated against data/schemas/hfsm.schema.json (Ajv 2020-12) and
 * strictly confined to data/hfsm/<id>.hfsm.json.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const DEFAULT_HFSM_DIR = path.join(root, "data", "hfsm");
const DEFAULT_SCHEMA_PATH = path.join(root, "data", "schemas", "hfsm.schema.json");

const ID_PATTERN = /^[a-z][a-z0-9_-]*$/;
const FILE_SUFFIX = ".hfsm.json";
const ENDPOINT = "/__hfsm-editor";

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) reject(new Error("Body too large"));
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch (error) {
        reject(new Error(`Body is not JSON: ${error.message}`));
      }
    });
    req.on("error", reject);
  });
}

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

export function createHfsmEditorHandlers({
  hfsmDir = DEFAULT_HFSM_DIR,
  schemaPath = DEFAULT_SCHEMA_PATH,
} = {}) {
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
  const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);

  const ensureDir = () => {
    if (!fs.existsSync(hfsmDir)) fs.mkdirSync(hfsmDir, { recursive: true });
  };

  const listModels = () => {
    ensureDir();
    const files = fs
      .readdirSync(hfsmDir)
      .filter((name) => name.endsWith(FILE_SUFFIX))
      .sort();
    const models = [];
    for (const filename of files) {
      const id = filename.slice(0, -FILE_SUFFIX.length);
      if (!ID_PATTERN.test(id)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(hfsmDir, filename), "utf8"));
        models.push({
          id: typeof parsed.id === "string" ? parsed.id : id,
          name: typeof parsed.name === "string" ? parsed.name : id,
          path: `data/hfsm/${filename}`,
          stateCount: Array.isArray(parsed.states) ? parsed.states.length : 0,
          transitionCount: Array.isArray(parsed.transitions) ? parsed.transitions.length : 0,
        });
      } catch {
        models.push({ id, name: `${id} (invalid JSON)`, path: `data/hfsm/${filename}`, stateCount: 0, transitionCount: 0 });
      }
    }
    return models;
  };

  const loadModel = (id) => {
    if (!ID_PATTERN.test(String(id ?? ""))) {
      return { status: 400, payload: { error: `Invalid HFSM id "${String(id ?? "")}". Expected ${ID_PATTERN}.` } };
    }
    const file = path.join(hfsmDir, `${id}${FILE_SUFFIX}`);
    if (!fs.existsSync(file)) {
      return { status: 404, payload: { error: `HFSM model "${id}" not found.` } };
    }
    const model = JSON.parse(fs.readFileSync(file, "utf8"));
    return { status: 200, payload: { model, path: `data/hfsm/${id}${FILE_SUFFIX}` } };
  };

  const saveModel = (model) => {
    if (!model || typeof model !== "object" || Array.isArray(model)) {
      return { status: 400, payload: { error: "Missing `model` object." } };
    }
    const id = String(model.id ?? "");
    if (!ID_PATTERN.test(id)) {
      return { status: 400, payload: { error: `Invalid HFSM id "${id}". Expected ${ID_PATTERN}.` } };
    }
    if (!validate(model)) {
      return {
        status: 422,
        payload: {
          error: "HFSM model does not match data/schemas/hfsm.schema.json.",
          details: (validate.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`),
        },
      };
    }

    ensureDir();
    const file = path.join(hfsmDir, `${id}${FILE_SUFFIX}`);
    const created = !fs.existsSync(file);
    fs.writeFileSync(file, `${JSON.stringify(model, null, 2)}\n`, "utf8");
    return {
      status: 200,
      payload: {
        ok: true,
        created,
        id,
        path: `data/hfsm/${id}${FILE_SUFFIX}`,
      },
    };
  };

  return { listModels, loadModel, saveModel };
}

export function hfsmEditorPlugin() {
  return {
    name: "vpg-hfsm-editor",
    apply: "serve",

    configureServer(server) {
      const handlers = createHfsmEditorHandlers();

      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith(ENDPOINT)) return next();

        const url = new URL(req.url, "http://localhost");

        if (url.pathname === `${ENDPOINT}/status` && req.method === "GET") {
          return send(res, 200, { writable: true, dir: "data/hfsm" });
        }

        if (url.pathname === `${ENDPOINT}/list` && req.method === "GET") {
          return send(res, 200, { models: handlers.listModels() });
        }

        if (url.pathname === `${ENDPOINT}/load` && req.method === "GET") {
          const result = handlers.loadModel(url.searchParams.get("id"));
          return send(res, result.status, result.payload);
        }

        if (url.pathname === `${ENDPOINT}/save` && req.method === "POST") {
          try {
            const body = await readJsonBody(req);
            const result = handlers.saveModel(body?.model);
            return send(res, result.status, result.payload);
          } catch (error) {
            return send(res, 400, { error: String(error.message ?? error) });
          }
        }

        return send(res, 404, { error: "Unknown hfsm-editor endpoint." });
      });
    },
  };
}
