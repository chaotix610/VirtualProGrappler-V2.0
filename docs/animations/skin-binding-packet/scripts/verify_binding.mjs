// DEV-04 numeric binding check. Loads the real simulation modules through Vite SSR, plays every clip the dev-tool
// fixture loads (Austin's moveset for both participants, DEV-01) plus the recovery and ground clips the sandbox selects,
// and compares, at every simulation update and several headings, with root motion on and off:
//   1. the simulation's 19 world joints (Body.joints) with the joints of steve_austin.glb and aki_man.glb posed by
//      skin_mapping.mjs, at the proposed render scale and at the authored root scale;
//   2. the Austin model's skinned mesh with the Austin mesh embedded in each clip GLB (the mesh every placement review
//      fitted against), vertex by vertex.
// Also measures each model's floor contact in the standing stance. Writes results.json next to this script's folder.
//
//   node docs/animations/skin-binding-packet/scripts/verify_binding.mjs [--out <file>]
// Run from the repository root (Vite needs vite.config.ts there). No files outside --out are written.
import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";
import { readGlb } from "../../../../tools/rebuild-character-on-austin-rig.mjs";
import * as M from "./skin_mapping.mjs";

const OUT = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "docs/animations/skin-binding-packet/results.json";
const HEADINGS = [0, 37.5, 90, 180, 251, 315];
const START = [-110, 90, 35];
// Recovery, ground and lock-up clips selected by approved stand-ins rather than the moveset (decision log §§25–38).
const EXTRA = [11905, 11906, 11907, 11908, 11909, 11910, 11911, 11912, 12153, 12157, 12158, 12168, 12220, 12245, 12558, 12559,
  12562, 12563, 12603, ...Array.from({ length: 24 }, (_, i) => 12877 + i), 12202, 12227, 12520, 12521,
  ...Array.from({ length: 32 }, (_, i) => 12326 + i), ...Array.from({ length: 16 }, (_, i) => 12358 + i)];

const server = await createServer({ configFile: "vite.config.ts", server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { combatCatalog } = await server.ssrLoadModule("/src/data/combat/catalog.ts");
  const { strikeClipFiles } = await server.ssrLoadModule("/src/data/combat/strikeClips.ts");
  const { clipDefinition, clipGap, clipLoader } = await server.ssrLoadModule("/src/data/combat/animations.ts");
  const { AnimationPlayer } = await server.ssrLoadModule("/src/game/combat/animation.ts");
  const { Body } = await server.ssrLoadModule("/src/game/combat/body.ts");
  const { rotate } = await server.ssrLoadModule("/src/game/combat/geometry.ts");

  const austinEntry = combatCatalog.wrestlers.find(w => /AUSTIN/i.test(w.profile.fullName ?? w.profile.name ?? ""));
  if (!austinEntry) throw new Error("Steve Austin is missing from the combat catalog");
  const fixtureFiles = strikeClipFiles([austinEntry.moveset, austinEntry.moveset], combatCatalog);
  const files = [...new Set([...fixtureFiles, ...EXTRA])].filter(f => clipGap(f) === null).sort((a, b) => a - b);
  const skipped = EXTRA.filter(f => clipGap(f) !== null).map(f => ({ file: f, gap: clipGap(f) }));
  const bytes = async p => { const b = fs.readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const load = clipLoader(bytes);

  const models = { austin: readGlb(fs.readFileSync("assets/characters/models/steve_austin.glb")), akiman: readGlb(fs.readFileSync("assets/characters/models/aki_man.glb")) };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const v3 = p => [p.x, p.y, p.z];

  // Vertex correspondence between the model mesh and the clips' embedded mesh, in the standing stance at heading 37.5.
  const stanceGlb = readGlb(fs.readFileSync(clipDefinition(11737).path));
  const stanceSample = M.clipSample(stanceGlb, 0), stanceFirst = stanceSample.get("pelvis").t;
  const stancePose = M.rigPose(stanceSample, { rootMotion: true, firstPelvis: stanceFirst });
  const stanceModel = M.skinnedVertices(models.austin, M.modelWorlds(models.austin, stancePose, M.wrapperMatrix(START, 37.5), M.RENDER_SCALE));
  const stanceClip = M.clipMeshVertices(stanceGlb, stanceSample, { rootMotion: true, firstPelvis: stanceFirst }, START, 37.5);
  // Each model vertex -> its nearest clip vertex. Both meshes repeat positions at UV seams, so the check runs from the
  // model side (every rendered vertex) and reports the clip side's coverage separately.
  const nearest = (from, to) => from.map(a => {
    let best = -1, d = Infinity;
    to.forEach((b, i) => { const e = dist(a.p, b.p); if (e < d) { d = e; best = i; } });
    return { index: best, distance: d, sameJoint: to[best].joint === a.joint };
  });
  const match = nearest(stanceModel, stanceClip), back = nearest(stanceClip, stanceModel);
  const count = list => list.reduce((acc, j) => { acc[j] = (acc[j] ?? 0) + 1; return acc; }, {});
  const correspondence = {
    clipVertices: stanceClip.length, modelVertices: stanceModel.length,
    distinctClipPositions: new Set(stanceClip.map(v => v.p.map(x => x.toFixed(3)).join())).size,
    distinctModelPositions: new Set(stanceModel.map(v => v.p.map(x => x.toFixed(3)).join())).size,
    modelToClipMaxUnits: Math.max(...match.map(m => m.distance)), modelToClipJointDisagreements: match.filter(m => !m.sameJoint).length,
    clipToModelMaxUnits: Math.max(...back.map(m => m.distance)), clipToModelJointDisagreements: back.filter(m => !m.sameJoint).length,
    modelVerticesPerJoint: count(stanceModel.map(v => v.joint)), clipVerticesPerJoint: count(stanceClip.map(v => v.joint)),
  };

  const perClip = [];
  let worst = { render: 0, authored: 0, authoredRootMotion: 0, mesh: 0, aki: 0 };
  for (const file of files) {
    const def = clipDefinition(file), clip = await load(file), glb = readGlb(fs.readFileSync(def.path));
    const firstPelvis = M.clipSample(glb, 0).get("pelvis").t;
    const row = { file, id: def.id, length: def.length, playedHalfFrames: def.playedHalfFrames, updates: 0, renderJointErr: 0, authoredJointErr: 0, authoredWorstJoint: null, authoredRootMotionErr: 0, meshErr: 0, akiVsAustinJointErr: 0 };
    for (const rootMotion of [true, false]) for (const heading of HEADINGS) {
      const body = new Body({ position: { x: START[0], y: START[1], z: START[2] }, yaw: heading, speed: 2, movementStyle: 0 });
      body.animation = new AnimationPlayer(clip, false, rootMotion);
      const meshCheck = rootMotion && (heading === 37.5 || heading === 251);
      for (let update = 0; update <= def.length; update++) {
        const sim = body.joints.map(v3), position = v3(body.position);
        const k = Math.max(0, Math.min(Math.floor(body.animation.frame), def.playedHalfFrames));
        const sample = M.clipSample(glb, k), pose = M.rigPose(sample, { rootMotion, firstPelvis });
        const wrapper = M.wrapperMatrix(position, body.yaw);
        const worlds = M.modelWorlds(models.austin, pose, wrapper, M.RENDER_SCALE);
        const joints = M.modelJoints(models.austin, worlds);
        row.renderJointErr = Math.max(row.renderJointErr, ...joints.map((j, i) => dist(j, sim[i])));
        const authored = M.modelJoints(models.austin, M.modelWorlds(models.austin, pose, wrapper, M.AUTHORED_ROOT_SCALE));
        authored.forEach((j, i) => {
          const e = dist(j, sim[i]);
          if (e > row.authoredJointErr) { row.authoredJointErr = e; row.authoredWorstJoint = M.JOINTS[i].rig; }
          if (rootMotion) row.authoredRootMotionErr = Math.max(row.authoredRootMotionErr, e);
        });
        if (heading === 251) {
          const aki = M.modelJoints(models.akiman, M.modelWorlds(models.akiman, pose, wrapper, M.RENDER_SCALE));
          row.akiVsAustinJointErr = Math.max(row.akiVsAustinJointErr, ...aki.map((j, i) => dist(j, joints[i])));
        }
        if (meshCheck) {
          const modelMesh = M.skinnedVertices(models.austin, worlds);
          const clipMesh = M.clipMeshVertices(glb, sample, { rootMotion, firstPelvis }, position, body.yaw);
          row.meshErr = Math.max(row.meshErr, ...match.map((m, i) => dist(modelMesh[i].p, clipMesh[m.index].p)));
        }
        row.updates++;
        // Root motion as PairedMoves.update applies it: the base moves by the turned pelvis delta.
        const delta = rotate(body.animation.advance(), body.yaw);
        body.position.x += delta.x; body.position.z += delta.z;
      }
    }
    worst = { render: Math.max(worst.render, row.renderJointErr), authored: Math.max(worst.authored, row.authoredJointErr), authoredRootMotion: Math.max(worst.authoredRootMotion, row.authoredRootMotionErr), mesh: Math.max(worst.mesh, row.meshErr), aki: Math.max(worst.aki, row.akiVsAustinJointErr) };
    perClip.push(row);
  }

  // Floor contact in the standing stance (sample 0 of 11737) on the mat (y = 90): lowest vertex, game units.
  const floor = {};
  for (const [name, model] of Object.entries(models)) for (const [label, scale] of [["render", M.RENDER_SCALE], ["authored", M.AUTHORED_ROOT_SCALE]]) {
    const verts = M.skinnedVertices(model, M.modelWorlds(model, stancePose, M.wrapperMatrix(START, 0), scale));
    const ys = verts.map(v => v.p[1]);
    floor[`${name}_${label}`] = { lowest: Math.min(...ys) - START[1], highest: Math.max(...ys) - START[1] };
  }
  // Facing: in the clips' rest pose (identity rotations; the catalog says a wrestler faces +Z there) the feet's vertices
  // (toes) sit ahead of the ankle joints. Their horizontal direction from the ankles must equal the simulation heading
  // (sin yaw, cos yaw) at every heading, for both models. The stance itself turns the feet, so it is not used here.
  const restSample = new Map(stanceGlb.json.nodes.map(n => [n.name, { t: n.translation ?? [0, 0, 0], r: n.rotation ?? [0, 0, 0, 1] }]));
  const restPose = M.rigPose(restSample, { rootMotion: false, firstPelvis: restSample.get("pelvis").t });
  const facing = {};
  for (const [name, model] of Object.entries(models)) facing[name] = HEADINGS.map(heading => {
    const worlds = M.modelWorlds(model, restPose, M.wrapperMatrix(START, heading), M.RENDER_SCALE);
    const verts = M.skinnedVertices(model, worlds), joints = M.modelJoints(model, worlds);
    let dx = 0, dz = 0;
    for (const [bone, index] of [["LeftFoot", 7], ["RightFoot", 14]]) {
      const own = verts.filter(v => v.joint === bone), cx = own.reduce((s, v) => s + v.p[0], 0) / own.length, cz = own.reduce((s, v) => s + v.p[2], 0) / own.length;
      dx += cx - joints[index][0]; dz += cz - joints[index][2];
    }
    const toes = Math.atan2(dx, dz) * 180 / Math.PI, error = ((toes - heading + 540) % 360) - 180;
    return { heading, toesBearing: +toes.toFixed(2), errorDegrees: +error.toFixed(2) };
  });
  const clipVerts = M.clipMeshVertices(stanceGlb, stanceSample, { rootMotion: true, firstPelvis: stanceFirst }, START, 0).map(v => v.p[1]);
  floor.clip_mesh = { lowest: Math.min(...clipVerts) - START[1], highest: Math.max(...clipVerts) - START[1] };

  const summary = {
    generatedBy: "docs/animations/skin-binding-packet/scripts/verify_binding.mjs",
    fixtureFiles: fixtureFiles.length, checkedFiles: files.length, skippedExtras: skipped,
    headings: HEADINGS, start: START, renderScale: M.RENDER_SCALE, authoredRootScale: M.AUTHORED_ROOT_SCALE,
    updatesChecked: perClip.reduce((s, r) => s + r.updates, 0),
    worstRenderJointErrUnits: worst.render, worstAuthoredJointErrUnits: worst.authored, worstAuthoredJointErrRootMotionUnits: worst.authoredRootMotion,
    worstMeshErrUnits: worst.mesh, worstAkiVsAustinJointErrUnits: worst.aki,
    correspondence, floor, facing,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ summary, clips: perClip.map(r => ({ ...r, renderJointErr: +r.renderJointErr.toExponential(3), authoredJointErr: +r.authoredJointErr.toFixed(3), authoredRootMotionErr: +r.authoredRootMotionErr.toFixed(3), meshErr: +r.meshErr.toExponential(3), akiVsAustinJointErr: +r.akiVsAustinJointErr.toExponential(3) })) }, null, 1) + "\n");
  console.log(JSON.stringify(summary, null, 1));
} finally {
  await server.close();
}
