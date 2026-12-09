// DEV-04 contact-sheet scene. Runs the real simulation pieces (Body, AnimationPlayer, rotate, catalog placements)
// through Vite SSR to place Steve Austin (P1) and AKI Man (P2) for each panel, then writes scratch GLBs whose single
// STEP animation holds one key per panel (key i at i seconds): the character root (wrapper x authored Y180, at the
// render or authored scale) and the 19 joints from skin_mapping.mjs. Also writes panels.json with each wrestler's
// simulation joints (metres, glTF axes) for Blender's overlay markers.
//
//   node docs/animations/skin-binding-packet/scripts/pose_scene.mjs <output directory>
// Then blender_contact_sheet.py (over MCP or `blender -b`), then sheet.py.
import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";
import { readGlb, writeGlb } from "../../../../tools/rebuild-character-on-austin-rig.mjs";
import * as M from "./skin_mapping.mjs";

const OUT = process.argv[2] ?? (() => { throw new Error("Usage: node pose_scene.mjs <output directory>"); })();
const HEADINGS = [0, 90, 225];
const HIDDEN = { translation: [0, -100, 0], rotation: [0, 0, 0, 1], scale: [1e-5, 1e-5, 1e-5] };

const server = await createServer({ configFile: "vite.config.ts", server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { combatCatalog } = await server.ssrLoadModule("/src/data/combat/catalog.ts");
  const { clipDefinition, clipLoader } = await server.ssrLoadModule("/src/data/combat/animations.ts");
  const { AnimationPlayer } = await server.ssrLoadModule("/src/game/combat/animation.ts");
  const { Body } = await server.ssrLoadModule("/src/game/combat/body.ts");
  const { rotate } = await server.ssrLoadModule("/src/game/combat/geometry.ts");
  const { availableAttack } = await server.ssrLoadModule("/src/game/combat/attackSelection.ts");
  const { frontLockupConfig } = await server.ssrLoadModule("/src/data/combat/lockup.ts");

  const austin = combatCatalog.wrestlers.find(w => /AUSTIN/i.test(w.profile.fullName ?? w.profile.name ?? ""));
  const punch = availableAttack(austin.moveset, 188, combatCatalog);
  if (!punch) throw new Error("Austin Punch (slot 188) is unavailable");
  const bytes = async p => { const b = fs.readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const load = clipLoader(bytes), glbs = new Map();
  const glbOf = file => { if (!glbs.has(file)) glbs.set(file, readGlb(fs.readFileSync(clipDefinition(file).path))); return glbs.get(file); };

  /** One wrestler playing `file` from its start to sample `k`, root motion applied the way PairedMoves applies it. */
  async function play(file, k, position, yaw) {
    const clip = await load(file), body = new Body({ position: { x: position[0], y: position[1], z: position[2] }, yaw, speed: 2, movementStyle: 0 });
    body.animation = new AnimationPlayer(clip, false, true);
    for (let i = 0; i < k; i++) { const d = rotate(body.animation.advance(), body.yaw); body.position.x += d.x; body.position.z += d.z; }
    const glb = glbOf(file), sample = Math.max(0, Math.min(Math.floor(body.animation.frame), clip.playedHalfFrames));
    const pose = M.rigPose(M.clipSample(glb, sample), { rootMotion: true, firstPelvis: M.clipSample(glb, 0).get("pelvis").t });
    return { file, sample, position: [body.position.x, body.position.y, body.position.z], yaw: body.yaw, pose, sim: body.joints.map(j => [j.x / 100, j.y / 100, j.z / 100]) };
  }
  const placed = (actor, placement) => {
    const o = rotate(placement.translation, actor.yaw);
    return { position: [actor.position[0] + o.x, actor.position[1] + o.y, actor.position[2] + o.z], yaw: actor.yaw + placement.yaw };
  };
  const front = { translation: { x: 0, y: 0, z: frontLockupConfig.placement.distance }, yaw: frontLockupConfig.placement.yaw };
  const back = { translation: { x: 0, y: 0, z: frontLockupConfig.back.placement.distance }, yaw: frontLockupConfig.back.placement.yaw };
  /** The sample where a clip reaches farthest along +Z with a hand (strike contact) or lifts its pelvis highest. */
  const argmax = (file, score) => { const g = glbOf(file), n = clipDefinition(file).playedHalfFrames; let best = 0, v = -Infinity; for (let k = 0; k <= n; k++) { const s = score(M.clipSample(g, k)); if (s > v) { v = s; best = k; } } return best; };
  const handReach = s => { const w = clipWorld(s); return Math.max(w.get("left-fingers")[2], w.get("right-fingers")[2]); };
  const pelvisHeight = s => clipWorld(s).get("pelvis")[1];
  function clipWorld(sample) {
    const parent = { "lower-abdomen": "pelvis", "upper-body": "lower-abdomen", "left-upper-arm": "upper-body", "left-forearm": "left-upper-arm", "left-hand": "left-forearm", "left-fingers": "left-hand", "right-upper-arm": "upper-body", "right-forearm": "right-upper-arm", "right-hand": "right-forearm", "right-fingers": "right-hand" };
    const out = new Map(), at = name => {
      if (out.has(name)) return out.get(name);
      const n = sample.get(name), p = parent[name];
      const w = p ? (() => { const pw = at(p); return { t: M.qrot(pw.q, n.t).map((v, i) => v + pw.t[i]), q: M.qmul(pw.q, n.r) }; })() : { t: n.t, q: n.r };
      out.set(name, w); return w;
    };
    return new Map(["pelvis", ...Object.keys(parent)].map(n => [n, at(n).t]));
  }

  const strikeFrame = argmax(punch.master.actorFile, handReach), suplexFrame = argmax(13236, pelvisHeight);
  const rows = [
    { key: "strike", label: `Austin Punch (${punch.master.actorFile}) at its reach, sample ${strikeFrame}; AKI Man in stance 1 m ahead`,
      make: async yaw => { const a = await play(punch.master.actorFile, strikeFrame, [0, 90, 0], yaw); const p = placed(a, { translation: { x: 0, y: 0, z: 100 }, yaw: 180 }); return { austin: a, akiman: await play(11737, 0, p.position, p.yaw) }; } },
    { key: "lockup", label: "Front lock-up 11905 / 11906 at 0.63 m / 180°, sample 15",
      make: async yaw => { const a = await play(11905, 15, [0, 90, 0], yaw); const p = placed(a, front); return { austin: a, akiman: await play(11906, 15, p.position, p.yaw) }; } },
    { key: "suplex", label: `Suplex 13235 / 13236 at the catalog's 0.63 m / 180°, sample ${suplexFrame} (receiver highest)`,
      make: async yaw => { const a = await play(13235, 0, [0, 90, 0], yaw); const p = placed(a, combatCatalog.clip(13236).placement); return { austin: await play(13235, suplexFrame, [0, 90, 0], yaw), akiman: await play(13236, suplexFrame, p.position, p.yaw) }; } },
    { key: "getup", label: "AKI Man getting up (12153, sample 16); Austin in stance 1.5 m ahead of him",
      make: async yaw => { const k = await play(12153, 16, [0, 90, 0], yaw); const p = placed({ position: [0, 90, 0], yaw }, { translation: { x: 0, y: 0, z: 150 }, yaw: 180 }); return { akiman: k, austin: await play(11737, 0, p.position, p.yaw) }; } },
    { key: "release", label: "Back-hold release 11911 / 11912 at 0.47 m / 0°, sample 37 (root motion carried in the base)",
      make: async yaw => { const a0 = await play(11911, 0, [0, 90, 0], yaw); const p = placed(a0, back); return { austin: await play(11911, 37, [0, 90, 0], yaw), akiman: await play(11912, 37, p.position, p.yaw) }; } },
  ];

  const panels = [];
  for (const row of rows) for (const yaw of HEADINGS) {
    const members = await row.make(yaw);
    panels.push({ sheet: "headings", row: row.key, label: row.label, heading: yaw, scale: M.RENDER_SCALE, members });
  }
  // Scale and axes: side-by-side stance (clip mesh, render scale, authored scale) and the lock-up at both scales.
  const stanceAt = async x => play(11737, 0, [x, 90, 0], 90);
  panels.push({ sheet: "scale", row: "bind", label: "As stored: Austin's bind pose (left) and the clips' rest pose (right)", heading: 0, scale: "bind",
    members: { austin: { position: [0, 90, -60], yaw: 0, bind: true }, clip: { position: [0, 90, 60], yaw: 0, rest: true } } });
  panels.push({ sheet: "scale", row: "stance", label: "Stance 11737 facing +X: clip mesh | model at 0.01 | model at 0.0109667", heading: 90, scale: "mixed",
    members: { clip: await stanceAt(0), austin: { ...(await stanceAt(0)), offsetZ: 0.7, scale: M.RENDER_SCALE }, austin2: { ...(await stanceAt(0)), offsetZ: 1.4, scale: M.AUTHORED_ROOT_SCALE } } });
  for (const [label, scale] of [["0.01", M.RENDER_SCALE], ["0.0109667", M.AUTHORED_ROOT_SCALE]]) {
    const a = await play(11905, 15, [0, 90, 0], 90), p = placed(a, front);
    panels.push({ sheet: "scale", row: `lockup-${label}`, label: `Lock-up at root scale ${label}`, heading: 90, scale, members: { austin: a, akiman: await play(11906, 15, p.position, p.yaw) } });
  }

  // ---------------------------------------------------------------- posed GLBs
  const Y180 = [0, 1, 0, 0];
  function rootTrs(member, scale) {
    const s = member.scale ?? scale;
    const position = member.position.map(v => v / 100);
    if (member.offsetZ) position[2] += member.offsetZ;
    return { translation: position, rotation: M.qmul(M.yawQuat(member.yaw), Y180), scale: [s, s, s] };
  }
  function posed(file, rootName, keyed) {
    const glb = readGlb(fs.readFileSync(file)), json = structuredClone(glb.json), chunks = [glb.bin];
    let length = glb.bin.length;
    const add = (values, type, extra = {}) => {
      const pad = (4 - (length % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); length += pad; }
      const b = Buffer.from(new Float32Array(values.flat()).buffer);
      json.bufferViews.push({ buffer: 0, byteLength: b.length, byteOffset: length }); chunks.push(b); length += b.length;
      json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: 5126, count: values.length, type, ...extra });
      return json.accessors.length - 1;
    };
    const input = add(panels.map((_, i) => [i]), "SCALAR", { min: [0], max: [panels.length - 1] });
    const names = [rootName, ...M.JOINTS.map(j => keyed.rigNames ? j.rig : j.clip)];
    const samplers = [], channels = [];
    for (const name of names) {
      const node = json.nodes.findIndex(n => n.name === name), rest = json.nodes[node];
      const restTrs = { translation: rest.translation ?? [0, 0, 0], rotation: rest.rotation ?? [0, 0, 0, 1], scale: rest.scale ?? [1, 1, 1] };
      for (const [p, type] of [["translation", "VEC3"], ["rotation", "VEC4"], ["scale", "VEC3"]]) {
        samplers.push({ input, interpolation: "STEP", output: add(panels.map((panel, i) => (keyed.at(panel, i, name) ?? restTrs)[p]), type) });
        channels.push({ sampler: samplers.length - 1, target: { node, path: p } });
      }
    }
    json.animations = [{ name: "dev04_panels", channels, samplers }];
    json.buffers = [{ byteLength: length }];
    return writeGlb(json, Buffer.concat(chunks, length));
  }
  fs.mkdirSync(OUT, { recursive: true });
  const characterKeys = memberKey => ({
    rigNames: true,
    at(panel, _i, name) {
      const m = panel.members[memberKey];
      if (!m) return name === (memberKey.startsWith("austin") ? "steveaustin" : "akiman") ? HIDDEN : null;
      if (m.bind) return name === "steveaustin" ? { translation: m.position.map(v => v / 100), rotation: Y180, scale: [M.AUTHORED_ROOT_SCALE, M.AUTHORED_ROOT_SCALE, M.AUTHORED_ROOT_SCALE] } : null;
      if (name === "steveaustin" || name === "akiman") return rootTrs(m, panel.scale);
      const t = m.pose.get(name); return { translation: t.translation, rotation: t.rotation, scale: [1, 1, 1] };
    },
  });
  fs.writeFileSync(path.join(OUT, "austin.glb"), posed("assets/characters/models/steve_austin.glb", "steveaustin", characterKeys("austin")));
  fs.writeFileSync(path.join(OUT, "austin2.glb"), posed("assets/characters/models/steve_austin.glb", "steveaustin", characterKeys("austin2")));
  fs.writeFileSync(path.join(OUT, "akiman.glb"), posed("assets/characters/models/aki_man.glb", "akiman", characterKeys("akiman")));
  // The stance clip's own embedded Austin mesh (the placement reviews' reference), placed like the simulation places joints.
  const stance = glbOf(11737);
  fs.writeFileSync(path.join(OUT, "clip.glb"), posed(clipDefinition(11737).path, "steve-austin-armature", {
    rigNames: false,
    at(panel, _i, name) {
      const m = panel.members.clip;
      if (!m) return name === "steve-austin-armature" ? HIDDEN : null;
      const sample = m.rest ? new Map(stance.json.nodes.map(n => [n.name, { t: n.translation ?? [0, 0, 0], r: n.rotation ?? [0, 0, 0, 1] }])) : M.clipSample(stance, m.sample);
      if (name === "steve-austin-armature") {
        const first = M.clipSample(stance, 0).get("pelvis").t, now = sample.get("pelvis").t;
        const shift = m.rest ? [0, 0, 0] : M.qrot(M.yawQuat(m.yaw), [first[0] - now[0], 0, first[2] - now[2]]);
        return { translation: m.position.map((v, i) => v / 100 + shift[i]), rotation: M.yawQuat(m.yaw), scale: [1, 1, 1] };
      }
      const n = sample.get(name); return { translation: n.t, rotation: n.r, scale: [1, 1, 1] };
    },
  }));
  const json = panels.map((p, i) => ({ index: i, sheet: p.sheet, row: p.row, label: p.label, heading: p.heading, scale: p.scale,
    members: Object.fromEntries(Object.entries(p.members).map(([k, m]) => [k, { file: m.file ?? null, sample: m.sample ?? null, position: m.position, yaw: m.yaw, offsetZ: m.offsetZ ?? 0, sim: m.sim ?? null }])) }));
  fs.writeFileSync(path.join(OUT, "panels.json"), JSON.stringify(json, null, 1));
  console.log(JSON.stringify(json.map(p => `${p.index} ${p.sheet}/${p.row} @${p.heading}`), null, 0));
} finally {
  await server.close();
}
