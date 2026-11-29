// Babylon.js (repo node_modules) audit of the RAW arena in right- and left-handed scenes, plus the camera and
// lighting renders of the candidate match scene, in headless Chromium (swiftshader WebGL).
//
//   node docs/animations/raw-arena-alignment-packet/scripts/babylon_probe.mjs \
//        <analysis.json> <sim_fixtures.json> <out-dir> [candidate=B2]
//
// Starts a temporary Vite dev server on 127.0.0.1 (random port) with the repo's aliases and its dependency
// cache in the OS temp dir (the tracked node_modules/.vite is never touched), so babylon_probe.ts runs the
// repository's real ArenaLoader / arenas / CombatCharacterRig modules. Writes only <out-dir>.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../../..");
const [analysisPath, fixturesPath, outArg, candidateKey = "B2"] = process.argv.slice(2);
const OUT = resolve(process.cwd(), outArg ?? ".");
mkdirSync(OUT, { recursive: true });
const analysis = JSON.parse(readFileSync(analysisPath, "utf8"));
const sim = JSON.parse(readFileSync(fixturesPath, "utf8"));

const server = await createServer({
  configFile: false, root: REPO, publicDir: false, clearScreen: false, logLevel: "warn",
  cacheDir: join(tmpdir(), `vpg-raw-arena-vite-${process.pid}`),
  resolve: { alias: { "@": join(REPO, "src"), "#data": join(REPO, "data") } },
  server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false, watch: null },
  optimizeDeps: { entries: ["docs/animations/raw-arena-alignment-packet/scripts/babylon_probe.html"] },
});
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, "");

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
const failed = [];
page.on("response", r => { if (r.status() >= 400) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });
await page.goto(`${base}/docs/animations/raw-arena-alignment-packet/scripts/babylon_probe.html`);
await page.waitForFunction(() => window.ready === true, null, { timeout: 180000 });

const result = { babylon: JSON.parse(readFileSync(join(REPO, "node_modules/@babylonjs/core/package.json"), "utf8")).version,
  browser: browser.version(), candidate: candidateKey, errors, failedRequests: failed };

// ---- 1. handedness audit
result.audit = {};
for (const rh of [true, false]) result.audit[rh ? "rightHanded" : "leftHanded"] = await page.evaluate(r => window.audit(r), rh);
const byName = side => Object.fromEntries(result.audit[side].meshes.map(m => [`${m.group}/${m.name}/${m.material}`, m]));
const R = byName("rightHanded"), L = byName("leftHanded");
let mirrorError = 0, compared = 0;
for (const [key, m] of Object.entries(R)) {
  const l = L[key];
  if (!l || m.billboard) continue;   // billboards orient to the camera; compared separately
  compared++;
  mirrorError = Math.max(mirrorError, Math.abs(m.min[0] + l.max[0]), Math.abs(m.max[0] + l.min[0]),
    Math.abs(m.min[1] - l.min[1]), Math.abs(m.max[1] - l.max[1]), Math.abs(m.min[2] - l.min[2]), Math.abs(m.max[2] - l.max[2]));
}
result.audit.comparison = { meshesCompared: compared, maxErrorOf_RH_equals_LH_mirroredInX_m: mirrorError,
  note: "non-billboard world bounds: RH (x, y, z) == LH (-x, y, z) means the same picture, i.e. no visual mirroring" };

// ---- 2. the candidate match scene
const cand = analysis.candidates[candidateKey];
const groups = Object.fromEntries(Object.entries(cand.groups).map(([k, v]) => [k, v.babylon_transform_node]));
const steps = Array.isArray(cand.steps) ? cand.steps.map(s => ({ position: s.position, quaternion: s.quaternion, scaling: s.scaling })) : undefined;
const fx = sim.fixtures;
const metres = p => [p.x / 100, p.z / 100];
const walls = [
  ...sim.geometry.ropeWalls.map(w => ({ a: metres(w.a), b: metres(w.b), y: [w.yMin / 100, w.yMax / 100], color: [1, 0.85, 0.1] })),
  ...sim.geometry.floorWalls.map(w => ({ a: metres(w.a), b: metres(w.b), y: [w.yMin == null ? 0 : w.yMin / 100, w.yMax == null ? 1 : w.yMax / 100],
    color: w.type === 0x10 ? [0.2, 1, 0.4] : w.type === 8 ? [0.2, 0.8, 1] : [1, 0.4, 0.9] })),
];
const STAGE = {
  faceoff: [{ model: "assets/characters/models/steve_austin.glb", frame: fx.F1_p1.frames[0] },
            { model: "assets/characters/models/aki_man.glb", frame: fx.F1_p2.frames[0] }],
};
result.build = await page.evaluate(spec => window.build(spec), { groups, steps, wrestlers: STAGE.faceoff, walls: [] });

const w = result.build.world;
const screen = w.centerScreen, stage = w.stage, truss = w.ceilingTruss;
const points = {
  platformNearLeft: [2.8, 0.9, -2.8], platformNearRight: [-2.8, 0.9, -2.8], platformFarLeft: [2.8, 0.9, 2.8], platformFarRight: [-2.8, 0.9, 2.8],
  skirtFloorNearLeft: [2.8, 0, -2.8], skirtFloorNearRight: [-2.8, 0, -2.8],
  postTopFarLeft: [w.postNW.max[0] - 0.06, w.postNW.max[1], w.postNW.max[2] - 0.06],
  stageScreenTopCentre: [0, screen.max[1], screen.max[2]], stageScreenBottomCentre: [0, screen.min[1], screen.min[2]],
  stageScreenTopLeft: [screen.max[0], screen.max[1], screen.max[2]], stageScreenTopRight: [screen.min[0], screen.max[1], screen.max[2]],
  stageFloorFront: [0, stage.max[1], stage.min[2]], trussLowerNear: [0, truss.min[1], truss.min[2]],
};
const PRESETS = {
  // CombatDebugScene today: camera on +Z (entrance side) looking at -Z; the RAW stage is behind the camera.
  sandbox_default: { alpha: Math.PI / 2, beta: 1.04, radius: 8.5, target: [0, 1.2, 0] },
  // Recommended default: camera on -Z looking at the stage; full ring down to the near skirt, both wrestlers,
  // the RAW IS WAR lettering (found by the projection search in camera_search.py).
  hardcam_default: { alpha: -Math.PI / 2, beta: 1.24, radius: 11.0, target: [0, 1.8, 1.5] },
  // Whole stage screen and banners; wrestlers smaller.
  hardcam_stage_wide: { alpha: -Math.PI / 2, beta: 1.24, radius: 15.75, target: [0, 2.0, 4.0] },
  // Higher angle (23.5° down); the screen top leaves the frame; wrestlers about the same size as the default.
  hardcam_close: { alpha: -Math.PI / 2, beta: 1.16, radius: 10.5, target: [0, 1.25, 0.6] },
};
result.frames = {};
result.lighting = {};
await page.evaluate(s => window.lighting(s), { name: "split", key: [0.35, -0.8, 0.6] });
for (const [name, preset] of Object.entries(PRESETS)) {
  result.frames[name] = { preset, report: await page.evaluate(p => window.frame(p), { ...preset, points }) };
  await page.locator("canvas").screenshot({ path: join(OUT, `camera_${name}.png`) });
}
// ---- 3. lighting comparison on the stage hard cam
await page.evaluate(p => window.frame(p), { ...PRESETS.hardcam_default, points: {} });
const SETUPS = [
  { name: "arena-viewer", tag: "A_arena_viewer_hemi1" },
  { name: "setup-b-all", key: [0.35, -0.8, -0.6], tag: "B_setupB_all_key_from_plusZ" },
  { name: "setup-b-all", key: [0.35, -0.8, 0.6], tag: "C_setupB_all_key_from_camera" },
  { name: "split", key: [0.35, -0.8, 0.6], tag: "D_split_arena_hemi1_wrestlers_setupB" },
  { name: "split", key: [0.35, -0.8, 0.6], glow: false, tag: "E_split_no_glow" },
];
for (const s of SETUPS) {
  result.lighting[s.tag] = await page.evaluate(x => window.lighting(x), s);
  await page.locator("canvas").screenshot({ path: join(OUT, `lighting_${s.tag}.png`) });
}
// close-up of the wrestlers' fronts under each setup (character luminance is measured on these)
await page.evaluate(p => window.frame(p), { alpha: -Math.PI / 2, beta: 1.42, radius: 4.6, target: [0, 1.75, 0], points: {} });
result.lightingCloseUp = {};
for (const s of SETUPS) {
  result.lightingCloseUp[s.tag] = await page.evaluate(x => window.lighting(x), s);
  await page.locator("canvas").screenshot({ path: join(OUT, `closeup_${s.tag}.png`) });
}
await page.evaluate(s => window.lighting(s), { name: "split", key: [0.35, -0.8, 0.6] });

// ---- 4. sim-wall overlay views (alignment of the candidate with the simulation geometry)
result.overlay = await page.evaluate(spec => window.build(spec), { groups, steps, wrestlers: STAGE.faceoff, walls });
await page.evaluate(s => window.lighting(s), { name: "split", key: [0.35, -0.8, 0.6] });
for (const [name, preset] of Object.entries({
  overlay_top: { alpha: -Math.PI / 2, beta: 0.02, radius: 17, target: [0, 0, 0.6], fov: 0.8 },
  overlay_hardcam: PRESETS.hardcam_default,
})) {
  result.frames[name] = { preset, report: await page.evaluate(p => window.frame(p), { ...preset, points: {} }) };
  await page.locator("canvas").screenshot({ path: join(OUT, `${name}.png`) });
}

// ---- 5. landmark fixtures with the sim-wall overlay: perch (Austin), apron (AKI Man), floor (Austin), wall crash (AKI Man)
const reach = fx.F5_crash.frames.reduce((best, f) => (Math.max(...f.pose.map(p => p[0])) > Math.max(...best.pose.map(p => p[0])) ? f : best));
result.landmarkBuild = await page.evaluate(spec => window.build(spec), { groups, steps, walls, wrestlers: [
  { model: "assets/characters/models/steve_austin.glb", frame: fx.F3_perch.frames[0] },
  { model: "assets/characters/models/aki_man.glb", frame: fx.F2_apron.frames[0] },
  { model: "assets/characters/models/steve_austin.glb", frame: fx.F4_floor.frames[0] },
  { model: "assets/characters/models/aki_man.glb", frame: reach },
] });
result.landmarkBuild.crashFrame = { file: reach.file, frame: reach.frame, tick: reach.tick };
await page.evaluate(s => window.lighting(s), { name: "split", key: [0.35, -0.8, 0.6] });
for (const [name, preset] of Object.entries({
  landmark_perch_c0: { alpha: -2.356, beta: 1.25, radius: 3.4, target: [2.45, 1.9, 2.45] },
  landmark_apron_side0: { alpha: 0.35, beta: 1.35, radius: 3.6, target: [0.0, 1.5, 2.5] },
  landmark_floor_and_steps: { alpha: 0.6, beta: 1.2, radius: 5.5, target: [1.2, 0.8, 3.4] },
  landmark_wall_crash: { alpha: 1.9, beta: 1.15, radius: 3.8, target: [5.0, 0.8, 0.0] },
})) {
  result.frames[name] = { preset, report: await page.evaluate(p => window.frame(p), { ...preset, points: {} }) };
  await page.locator("canvas").screenshot({ path: join(OUT, `${name}.png`) });
}

writeFileSync(join(OUT, "babylon_probe.json"), JSON.stringify(result, null, 1));
console.log(JSON.stringify({ errors, comparison: result.audit.comparison, roots: [result.audit.rightHanded.roots, result.audit.leftHanded.roots] }, null, 1));
await browser.close();
await server.close();
