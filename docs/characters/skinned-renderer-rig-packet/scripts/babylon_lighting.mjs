// Babylon.js 9.30 WebGL lighting comparison in headless Chromium (Playwright from the repo's node_modules).
//
//   cd docs/characters/skinned-renderer-rig-packet/scripts
//   node babylon_lighting.mjs <out-dir>        # writes <out-dir>/lighting_*.png and <out-dir>/lighting.json
//   python3 -I build_lighting_sheet.py <out-dir>  # stitches screenshots/babylon_lighting.jpg
//
// Serves the repository read-only on 127.0.0.1 (random port) so the page can import the repo's own
// @babylonjs/core + @babylonjs/loaders ES modules through an import map; no Vite, no writes to the repo.
// Scene: CombatDebugScene's right-handed setup and mat colour, steve_austin + aki_man (and the native
// animation-GLB mesh) posed by retarget_reference.mjs on 11737 f0, camera on +Z looking at their fronts.
// Setups: A = CombatDebugScene today (one HemisphericLight, default intensity 1, black ground colour);
// B = hemispheric fill (0.55, ground colour 0.35) + directional key (1.6) from the camera side;
// (the left body is aki_man at x = -0.95, the middle one the native animation-GLB mesh, the right one steve_austin)
// C = A with every glTF PBR material set unlit (flat N64-style texture colour).
import { createServer } from "node:http";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../../..");
const OUT = resolve(process.cwd(), process.argv[2] ?? ".");
mkdirSync(OUT, { recursive: true });
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".glb": "model/gltf-binary",
  ".html": "text/html", ".wasm": "application/wasm" };

const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<script type="importmap">{"imports":{"@babylonjs/core":"/node_modules/@babylonjs/core/index.js",
"@babylonjs/core/":"/node_modules/@babylonjs/core/","@babylonjs/loaders/":"/node_modules/@babylonjs/loaders/"}}</script>
<style>html,body{margin:0;background:#000}canvas{width:640px;height:480px;display:block}</style></head>
<body><canvas id="c" width="640" height="480"></canvas>
<script type="module">
import { ArcRotateCamera, Color3, Color4, DirectionalLight, Engine, HemisphericLight, MeshBuilder, Scene, StandardMaterial, Vector3, TransformNode, Quaternion } from "@babylonjs/core";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader.js";
import "@babylonjs/loaders/glTF/2.0/index.js";
import { SkinnedRig, decodeClip, simPose, qyaw } from "/docs/characters/skinned-renderer-rig-packet/scripts/retarget_reference.mjs";
const canvas = document.getElementById("c");
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
const scene = new Scene(engine);
scene.useRightHandedSystem = true;
scene.clearColor = new Color4(.055,.075,.1,1);                       // CombatDebugScene
const camera = new ArcRotateCamera("cam", Math.PI/2, 1.35, 4.2, new Vector3(0, 0.95, 0), scene);
const ground = MeshBuilder.CreateGround("mat", { width: 4.6, height: 4.6 }, scene);
const gm = new StandardMaterial("mat-color", scene); gm.diffuseColor = new Color3(.16,.23,.29); gm.specularColor = Color3.Black(); ground.material = gm;
const clipBytes = new Uint8Array(await (await fetch("/assets/animations/shared/standing/stances/standing-movement-style-0.glb")).arrayBuffer());
const frame = decodeClip(clipBytes)[0];
const bodies = [];
async function place(url, x, isAnim) {
  const c = await LoadAssetContainerAsync(url, scene, { pluginExtension: ".glb", pluginOptions: { gltf: { animationStartMode: 0 } } });
  c.addAllToScene();
  if (isAnim) {                                                       // native mesh: play its own clip at frame 0
    const w = new TransformNode("anim-wrap", scene); c.rootNodes[0].parent = w; w.position.x = x;
    c.animationGroups[0].start(false); c.animationGroups[0].pause(); c.animationGroups[0].goToFrame(0);
  } else {
    for (const g of c.animationGroups) g.dispose();
    const rig = new SkinnedRig(c, 0.01);
    const { P, Q } = simPose(frame, [x, 0, 0], 0);
    rig.applyWorld(P, Q);
  }
  for (const m of c.meshes) if (m.skeleton) m.alwaysSelectAsActiveMesh = true;
  bodies.push(c);
}
await place("/assets/animations/shared/standing/stances/standing-movement-style-0.glb", 0.0, true);
await place("/assets/characters/models/steve_austin.glb", 0.95, false);
await place("/assets/characters/models/aki_man.glb", -0.95, false);
const hemi = new HemisphericLight("combat-light", new Vector3(0,1,0), scene);   // CombatDebugScene today
const key = new DirectionalLight("key", new Vector3(0.35, -0.8, -0.6), scene);
const materials = bodies.flatMap(c => c.materials);
window.setup = async (name, hidden) => {
  hemi.intensity = 1; hemi.groundColor = new Color3(0,0,0); key.setEnabled(false);
  for (const m of materials) m.unlit = false;
  if (name === "B") { hemi.intensity = 0.55; hemi.groundColor = new Color3(0.35,0.35,0.38); key.setEnabled(true); key.intensity = 1.6; }
  if (name === "C") for (const m of materials) m.unlit = true;
  for (const c of bodies) for (const m of c.meshes) m.isVisible = !hidden;
  await scene.whenReadyAsync();          // PBR shaders compile asynchronously; unready meshes are skipped
  scene.render(); scene.render();
  return materials.map(m => m.getClassName()).filter((v, i, a) => a.indexOf(v) === i);
};
window.ready = true;
</script></body></html>`;

const server = createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/__lighting.html") { res.writeHead(200, { "content-type": "text/html" }); return res.end(PAGE); }
  if (url.pathname === "/favicon.ico") { res.writeHead(204); return res.end(); }
  const path = resolve(REPO, "." + decodeURIComponent(url.pathname));
  if (!path.startsWith(REPO + sep)) { res.writeHead(403); return res.end(); }
  try {
    if (!statSync(path).isFile()) throw new Error("not a file");
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
    res.end(readFileSync(path));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`http://127.0.0.1:${port}/__lighting.html`);
await page.waitForFunction(() => window.ready === true, null, { timeout: 120000 });
const result = { babylon: "9.30.0", browser: browser.version(), setups: {}, errors };
for (const name of ["A", "B", "C"]) {
  for (const hidden of [true, false]) {                // empty scene under the same lighting -> wrestler mask
    const classes = await page.evaluate(([n, h]) => window.setup(n, h), [name, hidden]);
    const file = join(OUT, `lighting_${hidden ? "bg" : ""}${name}.png`);
    await page.locator("canvas").screenshot({ path: file });
    if (!hidden) result.setups[name] = { file, materialClasses: classes };
  }
}
writeFileSync(join(OUT, "lighting.json"), JSON.stringify(result, null, 1));
console.log(JSON.stringify(result));
await browser.close();
server.close();
