import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { canonicalizeHfsmDocument, createState, parseHfsmDocument, parseHfsmJson } from "@/game/hfsm/model";
import { createHfsmEditorHandlers } from "../../tools/vite-hfsm-editor.mjs";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("HFSM dev persistence middleware handlers", () => {
  it("saves, lists, and reloads a schema-valid HFSM document cleanly", () => {
    const dir = mkdtempSync(join(tmpdir(), "vpg-hfsm-test-"));
    tempDirs.push(dir);
    const handlers = createHfsmEditorHandlers({ hfsmDir: dir });

    const sample = parseHfsmJson(
      readFileSync(new URL("../../data/hfsm/wrestler-core.hfsm.json", import.meta.url), "utf8"),
    );
    const edited = createState(sample, {
      id: "taunting_temp",
      label: "Taunt",
      kind: "leaf",
      parentId: "standing",
      layout: { x: 220, y: 110 },
    }).doc;

    const saveRes = handlers.saveModel(canonicalizeHfsmDocument(edited));
    expect(saveRes.status).toBe(200);
    expect(saveRes.payload.ok).toBe(true);
    expect(saveRes.payload.created).toBe(true);

    const list = handlers.listModels();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe("wrestler-core");
    expect(list[0].stateCount).toBe(edited.states.length);

    const loadRes = handlers.loadModel("wrestler-core");
    expect(loadRes.status).toBe(200);
    const reloaded = parseHfsmDocument(loadRes.payload.model);
    expect(reloaded).toEqual(canonicalizeHfsmDocument(edited));
  });

  it("rejects path traversal IDs and schema-invalid payloads", () => {
    const dir = mkdtempSync(join(tmpdir(), "vpg-hfsm-test-"));
    tempDirs.push(dir);
    const handlers = createHfsmEditorHandlers({ hfsmDir: dir });

    expect(handlers.loadModel("../schemas/hfsm").status).toBe(400);
    expect(handlers.saveModel({ id: "../escape", schemaVersion: 1 }).status).toBe(400);
    expect(
      handlers.saveModel({
        id: "valid-id",
        schemaVersion: 1,
        name: "Missing states",
        initialStateId: "a",
        states: [],
        transitions: [],
      }).status,
    ).toBe(422);
  });
});
