// Babylon.js (repo node_modules) renders of the three stages under the proposed stage-keyed presets, the bundled-arena
// matrix and Arena Editor-style user arenas, in headless Chromium (swiftshader WebGL).
//
//   node docs/animations/multi-stage-alignment-packet/scripts/babylon_probe.mjs <analysis.json> <sim_fixtures.json> <out-dir>
//
// Starts a temporary Vite dev server on 127.0.0.1 (random port) with the repo's aliases and its dependency cache in the
// OS temp dir (the tracked node_modules/.vite is never touched), so babylon_probe.ts runs the repository's real
// ArenaLoader / arenas / CombatCharacterRig / matchArenaPresets modules. Writes only <out-dir>.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../../..");
const PROBE = "docs/animations/multi-stage-alignment-packet/scripts/babylon_probe.html";
const [analysisPath, fixturesPath, outArg] = process.argv.slice(2);
const OUT = resolve(process.cwd(), outArg ?? ".");
mkdirSync(OUT, { recursive: true });
const A = JSON.parse(readFileSync(analysisPath, "utf8"));
const sim = JSON.parse(readFileSync(fixturesPath, "utf8"));

const server = await createServer({
  configFile: false, root: REPO, publicDir: false, clearScreen: false, logLevel: "warn",
  cacheDir: join(tmpdir(), `vpg-multi-stage-vite-${process.pid}`),
  resolve: { alias: { "@": join(REPO, "src"), "#data": join(REPO, "data") } },
  server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false, watch: null },
  optimizeDeps: { entries: [PROBE] },
});
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
const errors = [], failed = [];
page.on("pageerror", e => errors.push(String(e)));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
page.on("response", r => { if (r.status() >= 400) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });
await page.goto(`${base}/${PROBE}`);
await page.waitForFunction(() => window.ready === true, null, { timeout: 180000 });

const result = { babylon: JSON.parse(readFileSync(join(REPO, "node_modules/@babylonjs/core/package.json"), "utf8")).version,
  browser: browser.version(), errors, failedRequests: failed, stages: {}, bundled: {}, user: {} };
const fx = sim.fixtures;
const faceoff = [{ model: "assets/characters/models/steve_austin.glb", frame: fx.F1_p1.frames[0] },
                 { model: "assets/characters/models/aki_man.glb", frame: fx.F1_p2.frames[0] }];
const metres = p => [p.x / 100, p.z / 100];
const walls = [
  ...sim.geometry.ropeWalls.map(w => ({ a: metres(w.a), b: metres(w.b), y: [w.yMin / 100, w.yMax / 100], color: [1, 0.85, 0.1] })),
  ...sim.geometry.floorWalls.map(w => ({ a: metres(w.a), b: metres(w.b), y: [w.yMin == null ? 0 : w.yMin / 100, w.yMax == null ? 1 : w.yMax / 100],
    color: w.type === 0x10 ? [0.2, 1, 0.4] : w.type === 8 ? [0.2, 0.8, 1] : [1, 0.4, 0.9] })),
];
const CAMS = A.camera_presets;
const shot = name => page.locator("canvas").screenshot({ path: join(OUT, `${name}.png`) });
const presetOf = sid => ({ environment: A.presets[sid].environment, ceiling: A.presets[sid].ceiling_option_invariant });
const ringPoints = { platformNearLeft: [2.8, 0.9, -2.8], platformNearRight: [-2.8, 0.9, -2.8], platformFarLeft: [2.8, 0.9, 2.8],
  platformFarRight: [-2.8, 0.9, 2.8], skirtFloorNearLeft: [2.8, 0.02, -2.8], skirtFloorNearRight: [-2.8, 0.02, -2.8] };
const heroPoints = sid => Object.fromEntries(Object.entries(A.residuals[sid].stage.hero_bounds_m).flatMap(([name, b]) => {
  const c = [0, 1, 2].map(k => (b.min[k] + b.max[k]) / 2);
  return [[`${name} top`, [c[0], b.max[1], c[2]]], [`${name} bottom`, [c[0], b.min[1], c[2]]]];
}));
const frame = async (name, preset, points = {}) => {
  const report = await page.evaluate(p => window.frame(p), { ...preset, points });
  await shot(name);
  return { preset, report };
};
const CLOSE = { raw_is_war: { alpha: -Math.PI / 2, beta: 1.45, radius: 13, target: [0, 6.8, 25] },
  royal_rumble: { alpha: -Math.PI / 2, beta: 1.47, radius: 11, target: [0, 5.2, 18] },
  monday_nitro: { alpha: -Math.PI / 2, beta: 1.45, radius: 15, target: [0, 5.2, 28.5] } };

// ---- 1. the three stages under their proposed presets (representative bundled arena per stage)
for (const [sid, arenaId] of [["raw_is_war", "raw"], ["royal_rumble", "royalrumble"], ["monday_nitro", "mondaynitro"]]) {
  const row = { arena: arenaId, frames: {}, lighting: {}, lightingCloseUp: {} };
  row.build = await page.evaluate(s => window.build(s), { arena: arenaId, ...presetOf(sid), wrestlers: faceoff });
  const pts = { ...ringPoints, ...heroPoints(sid) };
  for (const [mode, cam] of Object.entries(CAMS)) row.frames[mode] = await frame(`stage_${sid}_${mode}`, cam, pts);
  const fit = A.presets[sid].stage_wide_framing.fit;
  if (fit && fit.target_raise_m > 0) row.frames.stageWide_fit = await frame(`stage_${sid}_stageWide_fit`, { ...CAMS.stageWide, target: fit.target }, pts);
  const clr = A.presets[sid].camera_clearance.presets.stageWide;
  row.frames.stageWide_aisle_end = await frame(`stage_${sid}_stageWide_r${clr.radius_at_sim_aisle_end_m}`, { ...CAMS.stageWide, radius: clr.radius_at_sim_aisle_end_m }, ringPoints);
  if (clr.max_radius_m["clear_0.5m"] < clr.radius_at_sim_aisle_end_m) {
    row.frames.stageWide_clear = await frame(`stage_${sid}_stageWide_r${clr.max_radius_m["clear_0.5m"]}`, { ...CAMS.stageWide, radius: clr.max_radius_m["clear_0.5m"] }, ringPoints);
  }
  row.frames.closeup = await frame(`stage_${sid}_closeup`, CLOSE[sid]);
  await page.evaluate(p => window.frame(p), { ...CAMS.default, points: {} });
  for (const setup of [{ name: "arena-viewer", tag: "A" }, { name: "split", tag: "D" }, { name: "split", glow: false, tag: "D_no_glow" }]) {
    row.lighting[setup.tag] = await page.evaluate(x => window.lighting({ ...x, stats: true }), setup);
  }
  await page.evaluate(p => window.frame(p), { alpha: -Math.PI / 2, beta: 1.42, radius: 4.6, target: [0, 1.75, 0], points: {} });
  for (const setup of [{ name: "arena-viewer", tag: "A" }, { name: "split", tag: "D" }]) {
    row.lightingCloseUp[setup.tag] = await page.evaluate(x => window.lighting({ ...x, stats: true }), setup);
    await shot(`closeup_${sid}_${setup.tag}`);
  }
  await page.evaluate(x => window.lighting(x), { name: "split" });
  // sim-wall overlay
  row.overlayBuild = await page.evaluate(s => window.build(s), { arena: arenaId, ...presetOf(sid), wrestlers: faceoff, walls });
  row.frames.overlay_top = await frame(`overlay_top_${sid}`, { alpha: -Math.PI / 2, beta: 0.02, radius: 19, target: [0, 0, 0.6] });
  row.frames.overlay_default = await frame(`overlay_default_${sid}`, CAMS.default);
  result.stages[sid] = row;
}

// ---- 2. every bundled arena under the preset of its stage, default hard cam
for (const file of readdirSync(join(REPO, "data/environments/arenas")).filter(f => f.endsWith(".json")).sort()) {
  const id = file.replace(/\.json$/, "");
  const stage = JSON.parse(readFileSync(join(REPO, "data/environments/arenas", file), "utf8")).stage;
  const build = await page.evaluate(s => window.build(s), { arena: id, ...presetOf(stage), wrestlers: faceoff });
  const f = await frame(`bundled_${id}`, CAMS.default);
  result.bundled[id] = { stage, build, cameraPosition: f.report.cameraPosition };
}

// ---- 3. Arena Editor-style user arenas
const stages = JSON.parse(readFileSync(join(REPO, "data/environments/stages.json"), "utf8")).stages;
const nitro = stages.find(s => s.id === "monday_nitro");
const nitroArenaOuter = { id: "user-nitro-arena-outer", displayName: "User Nitro (arena_outer)", stage: "monday_nitro",
  floor: nitro.floors[0], barricade: nitro.barricades[0], outer: nitro.outers[0] };
result.user.nitro_arena_outer = { build: await page.evaluate(s => window.build(s), { arena: nitroArenaOuter, ...presetOf("monday_nitro"), wrestlers: faceoff }) };
result.user.nitro_arena_outer.stageWide = await frame("user_nitro_arena_outer_stageWide", CAMS.stageWide, heroPoints("monday_nitro"));
result.user.nitro_arena_outer.closeup = await frame("user_nitro_arena_outer_closeup", CLOSE.monday_nitro);
const canvasRef = await page.evaluate(p => window.userImage(p), "assets/environments/arenas/shared/ring/textures/canvas/canvas_raw.png");
const floorRef = await page.evaluate(p => window.userImage(p), "assets/environments/arenas/shared/textures/floor_ringside/floor_mat_1_blue_double.png");
const bannerRef = await page.evaluate(p => window.userImage(p), "assets/environments/arenas/shared/textures/ceiling_banners/raw_is_war_banner.png");
const rr = stages.find(s => s.id === "royal_rumble");
const rrUser = { id: "user-rr-images", displayName: "User RR (imported images)", stage: "royal_rumble",
  floor: rr.floors[0], barricade: rr.barricades[0], outer: rr.outers[0],
  ringTextures: { mat_canvas: canvasRef, canvasColor: "#ffffff", apronColor: "#1030a0", ropeTopColor: "rgba(255, 0, 0, 1)",
    ropeMiddleColor: "#ffffff", ropeBottomColor: "rgb(0, 0, 255)", ringStepsColor: "#b0b0c0" },
  arenaTextures: { mat_floor_ringside: floorRef, mat_ringside_barricade: floorRef, mat_ceiling_banners: bannerRef } };
result.user.rr_user_images = { refs: [canvasRef, floorRef, bannerRef],
  build: await page.evaluate(s => window.build(s), { arena: rrUser, ...presetOf("royal_rumble"), wrestlers: faceoff }) };
result.user.rr_user_images.default = await frame("user_rr_images_default", CAMS.default);
result.user.rr_user_images.high = await frame("user_rr_images_high", { alpha: -Math.PI / 2 + 0.5, beta: 0.9, radius: 12, target: [0, 0.8, 0.5] });

writeFileSync(join(OUT, "babylon_probe.json"), JSON.stringify(result, null, 1));
console.log(JSON.stringify({ errors, failed, stages: Object.keys(result.stages), bundled: Object.keys(result.bundled) }));
await browser.close();
await server.close();
