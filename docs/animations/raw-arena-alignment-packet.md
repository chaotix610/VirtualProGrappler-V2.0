# RAW is WAR arena and ring alignment packet (Match Dev Tool, Stage 1)

Reviewed **2026-11-28** on base `910c58a7` (branch `chaotix610/dev-arena-alignment-packet`). The following tools
produced the evidence:

- **Blender 5.0.1** ran headless (`/opt/blender/blender -b --factory-startup`). It imported every GLB with its own
  glTF importer and rendered the Workbench tiles. Blender MCP was not used, so the user's live Blender session and
  add-ons were not touched.
- **Babylon.js 9.30.0** ran in headless **Chromium 158** (Playwright, swiftshader WebGL). It executed the repository's
  real `loadArena`, `arenaById` and `CombatCharacterRig` through a temporary Vite dev server.
- The real **30 Hz simulation** (Vitest 5 probe, `Match` + `StrikePreview` + real clips) recorded every character
  pose.
- An exact numpy GLB decoder supplied every coordinate.

**Rule boundary.** This packet adds files only under `docs/animations/raw-arena-alignment-packet*`. It changes no
source, test, data, asset, `dist/` or `node_modules/` file, and no other document. No GLB was modified and no
`.blend` was saved. Vite and Vitest caches went to the OS temp directory, and the Vitest fs-module cache was
disabled, so the tracked `node_modules/.vite` and `node_modules/.vitest-cache` trees are untouched.

**Status.** This is evidence and a specification. Nothing is integrated. [§7](#7-decisions-for-sign-off) lists
decisions **D1–D15** for the user.

## Artifacts

| File | Purpose |
| --- | --- |
| [`analysis.json`](raw-arena-alignment-packet/analysis.json) | Every number below: GLB landmarks in glTF space, barricade face list, candidate wrapper matrices and Babylon `TransformNode` fields, landmark residuals, character contacts for both models, and the trimmed Babylon runtime audit (`babylon_runtime`) |
| [`scripts/run_all.sh`](raw-arena-alignment-packet/scripts/run_all.sh) | Rebuilds the packet end to end in about 50 s |
| [`scripts/sim_fixtures.probe.ts`](raw-arena-alignment-packet/scripts/sim_fixtures.probe.ts) + [`vitest.probe.config.mts`](raw-arena-alignment-packet/scripts/vitest.probe.config.mts) | Read-only simulation probe: face-off, apron `11745`, climb `12086` → perch `12092`, outside floor, whipped wall crash `21`/`12005` |
| [`scripts/arena_tools.py`](raw-arena-alignment-packet/scripts/arena_tools.py), [`scripts/measure.py`](raw-arena-alignment-packet/scripts/measure.py) | GLB decoding (shares `rig_tools.py` with the [rig packet](../characters/skinned-renderer-rig-packet.md)), landmarks, candidates, Form L skinning, contacts |
| [`scripts/babylon_probe.mjs`](raw-arena-alignment-packet/scripts/babylon_probe.mjs) + [`babylon_probe.ts`](raw-arena-alignment-packet/scripts/babylon_probe.ts) / [`.html`](raw-arena-alignment-packet/scripts/babylon_probe.html) | Right- vs left-handed `loadArena` audit, the candidate match scene, camera framing and lighting statistics |
| [`scripts/camera_search.py`](raw-arena-alignment-packet/scripts/camera_search.py) | Projection search for the hard-cam presets |
| [`scripts/blender_render.py`](raw-arena-alignment-packet/scripts/blender_render.py), [`scripts/build_sheets.py`](raw-arena-alignment-packet/scripts/build_sheets.py) | Blender tiles; labelled contact sheets whose numbers are read from `analysis.json` |
| [`faceoff_and_feet.jpg`](raw-arena-alignment-packet/screenshots/faceoff_and_feet.jpg) | Launch fixture, soles on the canvas, candidates A1 / B1 / B2 with the sim overlay |
| [`landmarks_apron_turnbuckle_floor.jpg`](raw-arena-alignment-packet/screenshots/landmarks_apron_turnbuckle_floor.jpg) | Apron ledge and rope grip, perch post clearance (B2 vs B1), floor contact (B2 vs A1), wall crash, steps, arena walls |
| [`camera_and_lighting.jpg`](raw-arena-alignment-packet/screenshots/camera_and_lighting.jpg) | Babylon camera presets and lighting setups with luminance statistics |

**Conventions.**
- **glTF space:** metres, +Y up, right-handed. It equals Babylon world space when `scene.useRightHandedSystem = true`.
- **Simulation:** game units / 100 = metres, the same axes, and `rotate(v, yaw) = R_y(yaw)` (+Z turns toward +X).
- **Wrappers:** a wrapper maps *sim metres = M · glTF metres* and is one parent `TransformNode`.
- **Ring corner names** (`nw`, `ne`, `sw`, `se`) follow ArenaScene's left-handed view. glTF `(+x, +z)` is `nw` and
  coincides with sim corner **c0** `(+230, +230)`.

---

## 1. Executive summary

1. **`loadArena` already works unchanged in a right-handed scene.** Measured in Babylon 9.30:
   - In RH, `__root__` is the identity: scaling `(1, 1, 1)`, no rotation, determinant +1.
   - In LH, it is a 180° Y turn with scaling `(1, 1, −1)`, determinant −1.
   - All 110 non-billboard meshes satisfy *RH (x, y, z) = LH (−x, y, z)* with **0 m** error. That is the same
     picture, not a mirror image, so text reads correctly.
   - Billboard light cards stay upright in both (world up y = 0.932).
   - The glow layer loads in both.
   - `ArcRotateCamera` uses the same α convention in both: α = +90° puts the camera on +Z.
   - **No `ArenaLoader` change is needed**, so `ArenaViewer`/`ArenaEditor` are not touched.
2. **The mismatch is between the arena and the simulation, not between the handedness modes.**
   - These match the sim under the identity orientation: stage and entrance aisle (+Z), side barricades, aisle walls,
     and the floor's ring hole.
   - The **steps** do not. The GLB pairing puts them at glTF `(+x, −z)` / `(−x, +z)`, on the c1/c3 diagonal. The sim
     step walls are at **c0/c2** `(+,+)` / `(−,−)`.
   - The steps mesh is bilaterally symmetric (0.0 m mirror error). Turning the steps about the ring centre fixes this
     without mirroring anything.
3. **No single uniform wrapper fits** (candidates A1–A3). With the canvas on 0.90 m:
   - The floor lands **26–37 cm low**, because the GLB platform is 1.528 m tall, not 0.90 m.
   - Every A candidate also leaves apron feet hanging **10–35 cm** off the ledge.
4. **The GLB ring is not proportioned like the simulation ring.**
   - Ledge outside the ropes: GLB 0.12 × the rope half-span, sim 0.22 × (2.30 → 2.80).
   - The GLB turnbuckles sit *inside* the rope corner.
   - The animations give the target geometry:
     - `11745` apron hands grip the top rope at z ≈ 2.31 m, y ≈ 2.13 m.
     - `12092` perch soles stand at **y 2.135 m**, about 21 cm outside the rope corner.
     - Both the face-off and floor fixtures have soles within −10.0…+0.3 mm of their surface.
   - **Recommended candidate B2** ("split, fitted ring"): five runtime `TransformNode`s plus a steps node override.
     Its residuals:
     - Canvas y, all four rope lines, all four skirt planes and floor y are exact.
     - Side barricades are exact; the entrance wall is +3.75 cm and the aisle walls 0.67 cm.
     - Top rope is −3.7 cm against 2.13 m, posts −6.3 cm, steps exact.
     - Perch soles sit 2.3 cm above the top rope with 19.7 cm post clearance. In B1 the post runs through the body
       (−4.9 cm).
   - The **far barricade** is the one environment landmark that cannot match: GLB −5.26 m against the sim far wall at
     −6.90 m (+164 cm). The sim has an announce-table zone that the RAW GLBs do not model.
5. **Camera and lighting.**
   - **Recommended default hard cam:** α −90°, β 1.24, r 11.0, target (0, 1.8, 1.5), camera at (0, 5.37, −8.90). It
     frames the whole ring down to the near skirt, both wrestlers and the RAW IS WAR lettering.
   - In a right-handed scene viewed from the stage-facing side, **P1 (x −1.10) appears screen-right**.
   - **Recommended split lighting:** the arena keeps ArenaScene's hemispheric 1.0, and the wrestlers get Setup B with
     the key flipped to come from the camera side. Wrestler luma rises 87.7 → 94.0 and dark pixels fall
     23.4% → 16.3%, with the arena unchanged.
   - The glow layer has no measurable effect on wrestler pixels (94.0 with or without it).

## 2. RAW is WAR asset and landmark audit (glTF space, exact vertex data)

`arenaParts(raw)` gives four parts, all at position `[0, 0, 0]` and rotation `[0, 0, 0]`: floor, barricade, outer,
then stage. `loadArena` adds the ring, two copies of the steps and the lit ceiling. Babylon reports 70 ring, 4 steps,
32 arena and 57 ceiling meshes.

| Asset | Exact bounds min → max (m) | Landmarks |
| --- | --- | --- |
| `ring-standard.glb` | (−3.326, 0.156, −3.673) → (3.499, 3.458, 3.208) | See the ring table. Babylon's AABB is slightly larger, (−3.363 … 3.499, …, 3.246), because rotated posts are boxed by their OBB corners |
| `arena_floor.glb` | (−6.36, 0.225, −6.36) → (6.36, 0.225, 9.363) | Surface **y 0.2250**. Square **ring hole ±3.36** about the origin. Entrance floor \|x\| ≤ 1.68 runs from z 6.363 to 9.363 |
| `barricade.glb` | (−6.56, −0.025, −6.515) → (6.56, 1.45, 9.410) | Inner faces: sides **x ±6.36** (z −5.475…5.565), far **z −6.315**, entrance **z +6.405** (\|x\| 1.68–5.52), aisle walls **x ±1.68** (z 6.405–9.41). 45° chamfers. Height to y 1.40–1.45; 0.20 m thick |
| `ring-steps.glb` × 2 | ne (2.630, 0, −5.063) → (4.893, 1.285, −2.800); sw (−4.659, 0, 2.205) → (−2.396, 1.285, 4.468) | Top **y 1.285**, base y 0. High end toward the ring. Quadrants **(+x, −z)** and **(−x, +z)**. Authored footprint 1.28 × 1.92 m |
| `arena_outer.glb` | (−27.19, −0.025, −27.19) → (27.19, 15.42, 45.08) | Crowd stairs from \|x\|, \|z\| = 21.36 at y 0.72 |
| `raw_stage.glb` | (−10.39, 0.658, 16.77) → (10.82, 14.06, 32.73) | Ramp z 16.77 → 26.36 (y 0.66 → 3.03). Stage floor y 3.054 at z 26.39–32.71. Centre screen x ±5.83, y 5.68–11.51, z 31.09 |
| `ceiling_trusses_lit.glb` | (−9.05, 0.734, −9.05) → (9.05, 13.28, 9.05) | Lower truss y 12.02–12.66. Banners y 9.28–12.0 at \|x\| 4.64–6.72. 44 `glow_` cards (y 11.85–12.75). 8 `beam_` shafts reaching **y 0.734**. ArenaLoader's "±11.8" comment is Babylon's inflated AABB (±11.77); the exact extent is ±9.05 |

**Ring landmarks** (glTF):

| Landmark | Value |
| --- | --- |
| Canvas | One quad, top **y 1.7527**; x −3.2861…3.4992, z −3.6733…3.1120. Centre (0.1065, −0.2806), half-span 3.3927 |
| Skirt (`apron-*`) | Vertical quads on the canvas edges, **bottom y 0.1563**, height 1.596 |
| Ropes | Square centre **(0.0632, −0.1818)**, half-span **3.0255** on all four sides. Radius 0.0224. Centre heights bottom / middle / top **2.2321 / 2.6705 / 3.1926**, i.e. 0.479 / 0.918 / 1.440 above the canvas |
| Apron ledge outside the ropes | +x 0.410, −x 0.324, +z 0.268, −z 0.466. The canvas centre is offset (+0.043, −0.099) from the rope centre |
| Posts | Centres (rope-centre relative) ±3.302 / ±3.304. y 1.762–3.458, radius 0.0865 |
| Top turnbuckle pads (the `12092` perch) | Centre about ±2.93 per axis from the rope centre, *inside* the 3.0255 rope corner. Top y 3.300, bottom 3.063. Box per corner, e.g. `nw-top` (2.839…3.145, 3.063…3.300, 2.596…2.902) |

**Authored-layout observation (ArenaViewer today; nothing proposed).** The ring is not centred on the arena:
- The rope centre is offset (+0.063, −0.182) m and the canvas centre (+0.107, −0.281) m.
- The floor's ±3.36 ring hole is centred on the origin.
- The skirt therefore misses the hole edge: gaps of 7.4 cm (−x) and 24.8 cm (+z), overhangs of 13.9 cm (+x) and
  31.3 cm (−z).

The candidate B wrappers centre both groups, which closes these gaps in the match scene.

## 3. Handedness and `ArenaLoader` right-handed compatibility

| Item | Right-handed (`useRightHandedSystem = true`) | Left-handed (ArenaScene) | Consequence |
| --- | --- | --- | --- |
| glTF `__root__` (ring, both steps, four arena parts, ceiling) | scaling (1, 1, 1), rotation none, det +1 | rotation (0, 1, 0, 0) = 180° Y, scaling (1, 1, −1), det −1 | glTF (x, y, z) → RH (x, y, z) and LH (−x, y, z): **the same picture** |
| 110 non-billboard meshes, world bounds | RH = LH with x negated, max error **0 m** | — | No visual mirroring; "RAW IS WAR" reads correctly in RH (sheet 3) |
| `placePart` | No-op for RAW (all four parts at zero offset/rotation). 0 of the 10 bundled arena JSONs set `position`/`rotation` | — | **Latent only.** A non-zero offset is applied in world space after `__root__`, so in RH its x lands mirrored relative to the LH picture, and `RotationYawPitchRoll(yaw)` turns the opposite way on screen |
| `RING_STEPS_PLACEMENTS` (`placeSteps`) | Writes the `ring-steps` node, a child of `__root__`, so it is in glTF space | Same | Handedness-agnostic: the steps sit in the same place in both pictures, at glTF (+x, −z) / (−x, +z) |
| `applyLightCards` billboards | `glow_01` world (7.711, 12.305, 2.301) = authored; up (0, 0.932, 0.362) | (−7.711, 12.305, 2.301); same up | Detaching from `__root__` is harmless in RH (the parent is the identity); cards stay upright |
| `GlowLayer` `lightCardBloom` | Created (intensity 0.8, kernel 32) | Same | Identical behaviour |
| `ArcRotateCamera` α | α +90° → (0, 6.40, **+8.41**) | Same | ArenaScene's α −90° looks from −Z at the stage; CombatDebugScene's α +90° looks from +Z with the stage behind it |

**Why the steps disagree with the sim.**
- The sim numbers (`nm-ring-geometry.csv`) equal the arena's *left-handed* world coordinates: steps at (+,+)/(−,−),
  entrance at +z.
- The simulation itself is right-handed and renders unmirrored in RH. Everything x-symmetric therefore lines up: stage,
  aisle, barricades, floor hole, ceiling.
- The steps are the only x-asymmetric part, so they land on the other diagonal.

**Minimal, non-breaking adjustment.** Leave `ArenaLoader.ts` unchanged. Add a match-scene wrapper step that runs after
`loadArena(scene, raw)` in the right-handed match scene:

```ts
// After `const loaded = await loadArena(scene, arena)` in a scene with useRightHandedSystem = true.
const node = (name: string, t: TRS) => Object.assign(new TransformNode(`match-${name}`, scene), {
  position: new Vector3(...t.position), scaling: new Vector3(...t.scaling), rotationQuaternion: Quaternion.Identity(),
});
const groups = Object.fromEntries(Object.entries(B2_GROUPS).map(([name, t]) => [name, node(name, t)]));
for (const mesh of loaded.ring) if (mesh.name !== "__root__") mesh.parent = groups[ringGroup(mesh.name)];
loaded.steps.filter(m => m.name === "ring-steps").forEach((mesh, i) => setTRS(mesh, MATCH_STEPS[i]));   // c0, c2
for (const mesh of [...loaded.arena, ...loaded.ceiling]) if (!mesh.parent) mesh.parent = groups.environment;
```

- `ringGroup` maps the ring meshes:
  - `canvas`, `apron-*` → `ring_platform`
  - `turnbuckle-*`, `ring-post-*` → `ring_turnbuckles`
  - `rope-north-*`, `rope-south-*` → `ring_ropes_x`
  - `rope-east-*`, `rope-west-*` → `ring_ropes_z`
- `!mesh.parent` catches the arena and ceiling `__root__` nodes *and* the billboard cards that `applyLightCards`
  detached.
- In the probe this parented 5 / 52 / 6 / 6 meshes to the ring groups and 49 to the environment group. `glow_01` landed
  at (6.426, 10.066, 1.917) = 0.8333 × its authored offset from the floor.
- Characters are not parented; they stay in sim metres as today.

## 4. Simulation-to-arena transform candidates

The simulation targets (m) come from `src/data/combat/movement.ts` / `nm-ring-geometry.csv`:
- floor y 0; canvas y 0.90
- ropes ±2.30, band y 0.90–2.20
- apron track 2.65 (box 2.35–2.95)
- skirt walls ±2.80; posts (±2.80, ±2.80)
- barricades: sides x ±5.30 (z −6.15…4.55), entrance z +5.30, aisle ±1.40 to z 8.00, far z −6.90 (\|x\| 1.13–4.55),
  announce-table front z −5.30, band 0–1.0
- steps quad at c0 (2.19, 2.80)–(3.15, 3.78)–(3.78, 3.15)–(2.80, 2.19), mirrored at c2

Every candidate keeps the identity orientation: no yaw, no mirror.

| Candidate | Wrappers |
| --- | --- |
| **A1** | One uniform 0.760197 (ropes → ±2.30) about the rope centre, canvas → 0.90 |
| **A2** | One uniform 0.781100 (canvas edge → ±2.65) about the canvas centre |
| **A3** | One uniform 0.833333 (side barricades → ±5.30) |
| **B1** | Split: platform 0.825314 (skirt → ±2.80) about the canvas centre; structure uniform 0.760197; environment 0.833333 with the floor on y 0; steps fitted |
| **B2** | As B1, but turnbuckles + posts uniform 0.828694 (top pads' inner faces on the rope lines); ropes 0.828694 along their length and in y, 0.760197 across (lines at ±2.30) |

**Landmark residuals** (mapped − target, cm; full rows are in `analysis.json → candidates.*.landmarks`):

| Landmark (target) | A1 | A2 | A3 | B1 | **B2** |
| --- | --- | --- | --- | --- | --- |
| Canvas top y (0.90) | 0.0 | 0.0 | 0.0 | 0.0 | **0.0** |
| Canvas edge / skirt +x / −x / +z / −z (±2.80) | −18.8 / +25.4 / −29.6 / +14.6 | ±15.0 | +6.3 / −0.9 / −5.5 / −11.0 | 0.0 | **0.0** |
| Rope lines, all four (±2.30) | 0.0 | +2.9 / −9.7 / +14.1 / +1.4 | ±22.1 | 0.0 | **0.0** |
| Top rope centre y (≈2.13, from the animations) | −13.5 | −10.5 | −3.0 | −13.5 | **−3.7** |
| Posts (2.80) | −28.9 | −16.4…−27.6 | −4.7 | −28.9 | **−6.3** |
| Top pad inner face (rope line 2.30) | −18.9 | −11.0 | +1.4 | −18.9 | **+0.1** |
| Floor y (0) | **−26.1** | −29.3 | −37.3 | 0.0 | **0.0** |
| Barricade sides ±x (±5.30) | −51.3 / +41.7 | −41.5 / +24.9 | −5.3 / −5.3 | 0.0 | **0.0** |
| Barricade entrance +z (5.30) | −29.3 | −7.8 | +18.9 | +3.75 | **+3.75** |
| Aisle walls +x / −x (±1.40) | −16.5 / +8.1 | −16.5 / +1.1 | −4.6 / −4.6 | +0.67 / +0.67 | **+0.67 / +0.67** |
| Aisle end z (8.00) | −74.4 | −46.8 | −4.6 | −19.8 | **−19.8** |
| Far wall (−6.90) / table front (−5.30) | +224 / +64 | +219 / +59 | +179 / +19 | +164 / +3.75 | **+164 / +3.75** |
| Barricade top y (1.00) | −36.8 | −37.6 | −39.4 | −2.1 | **−2.1** |
| Steps | c1/c3, 5.7–6.1 m from the sim quads | c1/c3 | c1/c3 | on c0/c2, 0.0 | **on c0/c2, 0.0** |

**B2 wrapper fields (Babylon `TransformNode`).** Every group uses `rotationQuaternion` identity and maps sim metres
from glTF metres. The matrices are in `analysis.json → candidates.B2.groups`.

| Group | Meshes | `position` | `scaling` |
| --- | --- | --- | --- |
| `ring_platform` | `canvas`, `apron-*` | (−0.087929, −0.546499, 0.231599) | (0.825314, 0.825314, 0.825314) |
| `ring_turnbuckles` | `turnbuckle-*`, `ring-post-*` | (−0.052373, −0.552425, 0.150632) | (0.828694, 0.828694, 0.828694) |
| `ring_ropes_x` | `rope-north-*`, `rope-south-*` | (−0.052373, −0.552425, 0.138181) | (0.828694, 0.828694, 0.760197) |
| `ring_ropes_z` | `rope-east-*`, `rope-west-*` | (−0.048044, −0.552425, 0.150632) | (0.760197, 0.828694, 0.828694) |
| `environment` | floor, barricade, outer, stage, ceiling roots + detached light cards | (0, −0.187502, 0) | (0.833333, 0.833333, 0.833333) |
| `ring-steps` node, c0 | (replaces `RING_STEPS_PLACEMENTS` in the match scene) | (2.895939, 0.472763, 3.004894), q (0.65328158, 0.270598, −0.27059809, 0.65328136) | 0.700389 |
| `ring-steps` node, c2 | | (−2.895939, 0.472763, −3.004894), q (−0.27059809, 0.65328136, −0.65328158, −0.270598) | 0.700389 |

- **Steps:** each set is turned 45° / 225° about Y, which puts the high end toward the corner. The steps top lands at
  exactly 0.90 m with the base on the floor. The footprint is 1.345 × 0.897 m against the sim quad's 1.372 × 0.877 m.
- **Platform skirt option:**
  - With a uniform platform scale, the skirt runs from 0.90 m down to −0.42 m, hidden under the floor. Only **68.3%**
    of the skirt texture shows, and its lower part is cut off.
  - The alternative is platform y-scale **0.563795** (position y −0.088145). The skirt then spans exactly floor →
    canvas and the whole texture shows, but squashed to 68.3% height.
- **Scale cross-checks** of the environment scale 0.8333:
  - The floor hole maps to ±2.80, exactly the platform edge.
  - The barricade top lands at 0.979 m against the sim band's 1.0 m.
  - The aisle walls land at ±1.40 m.

## 5. Character contact at the simulation fixtures

**Method.**
- Models: `steve_austin.glb` and the rebuilt `aki_man.glb`.
- Skinning: Form L exactly as `CombatCharacterRig.applyPose` (alpha 1), at 0.01 m/unit, from the recorded
  `Body.poseChannels`. Joint error against the sim pose is **0.15 µm**. The same models were also posed in Chromium by
  the real `CombatCharacterRig` class.

**Fixtures** (real simulation):
- **F1 face-off:** P1 (−110, 90, 0) at +90° and P2 (+110, 90, 0) at −90°, `11737`, 60 updates.
- **F2 apron:** `11745` at (0, 90, 265), yaw 180; also the track ends (±178, 265) and the corner (265, 265).
- **F3 perch:** `12086` climb from the c0 d0 anchor, then `12092` at (242.30, 90, 240.89), yaw 224.3.
- **F4 floor:** (0, 0, 360), yaw 180.
- **F5 wall crash:** a whipped floor runner into the +x barricade. State 21 `12005` triggers at x 438.

Values below are steve_austin / aki_man. Signs: + means above, or a gap.

| Check | A1 | A3 | B1 | **B2** |
| --- | --- | --- | --- | --- |
| F1 sole − canvas over 60 updates (mm) | −9.9…+0.3 / −10.0…+0.2 | same | same | **−9.9…+0.3 / −10.0…+0.2** (the idle clip's own 1 cm dip) |
| F2 sole − canvas (mm) | −11.5…−3.1 / −12.0…−3.5 | same | same | **same** |
| F2 heel overhang past the platform edge (cm) | 34.5 / 33.6 | 10.4 / 9.5 | 4.9 / 4.0 | **4.9 / 4.0**; 3.7–4.7 at the track ends and the corner |
| F2 toes outside the rope line (cm) | 13.6 / 13.4 | same | same | **13.6 / 13.4** |
| F2 hands: inside the rope line / centre above the top rope (cm) | −2.5 / 13.5; −7.9 / 13.8 | −24.7 / 2.9 | −2.5 / 13.5 | **−2.5 / 3.6; −7.9 / 3.9** (grip around the rope) |
| F3 soles − top rope top surface (cm) | 12.3 | 1.6 | 12.3 | **2.3** |
| F3 body clearance to the c0 post (cm) | −4.9 / −4.8 | 21.8 / 23.1 | **−4.9 / −4.8** (post through the body) | **19.7 / 21.0** |
| F4 sole − floor (mm) | **+251…+262** (floating) | +363…+373 | −9.9…+0.3 | **−9.9…+0.3 / −10.0…+0.2** |
| F4b floor body at the skirt wall: front − skirt plane (cm) | +23.9 / +27.9 | −0.2 / +3.8 | −5.7 / −1.7 | **−5.7 / −1.7** |
| F5 body past the barricade face (cm) | 61.9 | 15.8 | 10.6 / 10.5 | **10.6 / 10.5** (barricade exactly at the sim wall) |

- **Perch.** The `12092` soles straddle the corner on the rope extensions: one at (2.30, 2.51), the other at
  (2.52, 2.29). In B2, 9–14% of the sole vertices are over the c0 top-pad box and the rest are on the rope.
- **Wall crash.** The joints stop 7.4 cm short of x 530 (522.6). The mesh overshoot comes from the clip, and is the
  same for the native mesh.
- **Skirt line.** The 2.80 skirt line balances two contacts: apron heels 4.0–4.9 cm over the edge against floor bodies
  1.7–5.7 cm into the skirt.

![Face-off and feet](raw-arena-alignment-packet/screenshots/faceoff_and_feet.jpg)

![Apron, turnbuckle, floor](raw-arena-alignment-packet/screenshots/landmarks_apron_turnbuckle_floor.jpg)

## 6. Camera framing and lighting

**Camera** (Babylon `ArcRotateCamera`, fov 0.8 rad vertical, 960 × 600; `babylon_runtime.frames`):

| Preset | α, β, r, target | Camera | Frames | Verdict |
| --- | --- | --- | --- | --- |
| **Default hard cam** | −90°, 1.24, 11.0, (0, 1.8, 1.5) | (0, 5.37, −8.90) | Whole ring with the near skirt to the floor (y 0.988); wrestlers 0.162–0.167 of the frame height (feet to head); RAW IS WAR lettering and screen bottom; screen top just out (−0.065) | **Recommended** |
| Stage wide | −90°, 1.24, 15.75, (0, 2.0, 4.0) | (0, 7.12, −10.90) | Whole screen and banners; wrestlers 0.125–0.130 | Optional preset |
| High angle | −90°, 1.16, 10.5, (0, 1.25, 0.6) | (0, 5.44, −9.03) | 23.5° down instead of 19°; wrestlers 0.159–0.164; screen top cut | Optional preset |
| CombatDebugScene today | +90°, 1.04, 8.5, (0, 1.2, 0) | (0, 5.50, 7.33) | Stage behind the camera; P1 screen-left; wrestlers 0.182–0.188 | Keep for the sandbox |

- **Preset search.** `camera_search.py` uses a pinhole model with a 2.47 m head marker, so its heights read about
  10% larger than Babylon's joint-based values above. Among all presets with β ≤ 1.25 that frame the platform, the
  near skirt and the lettering, its best wrestler height is 0.187–0.188; the chosen default scores 0.179. Requiring
  the *whole* screen drops the best to 0.144, and β ≤ 1.15 cannot frame the whole screen at all.
- **Clearances** for the default camera:
  - It is below the trusses (y 9.82–10.36 at environment scale) and outside every beam card (|z| ≤ 6.8).
  - Nothing occludes the wrestlers.
  - The far platform corners are occluded only by their own posts.
  - Use `minZ` 0.1.

**Lighting** (luma = Rec.709 mean over wrestler pixels; mask from a render with the wrestlers hidden):

| Setup | Default hard cam: wrestlers (dark %), frame, clipped | Close-up: wrestlers (dark %) |
| --- | --- | --- |
| A — ArenaScene only: hemispheric 1.0 | 87.7 (23.4%), 64.4, 0.1% | 77.9 (32.1%) |
| B — Setup B on everything, key (0.35, −0.8, **−0.6**) as in the sandbox, i.e. from +Z | — | 70.1 (36.0%): lights the wrestlers' backs |
| C — Setup B on everything, key (0.35, −0.8, **+0.6**) from the camera | 93.9 (16.3%), 68.9, **0.4%** | 84.6 (25.0%) |
| **D — split:** arena hemispheric 1.0 (`includedOnlyMeshes` = arena), wrestlers Setup B with the key from the camera (`includedOnlyMeshes` = wrestler primitives) | **94.0 (16.3%), 64.4, 0.1%** | **84.6 (25.2%)** |
| D with the glow layer disabled | 94.0, 64.4 | 84.6 |

![Camera and lighting](raw-arena-alignment-packet/screenshots/camera_and_lighting.jpg)

## 7. Decisions for sign-off

| # | Decision | Recommendation (measured basis) |
| --- | --- | --- |
| **D1** | Handedness | Load RAW into the **right-handed** match scene with the **unchanged `loadArena`** (§3: 0 m mirror error, upright billboards, glow intact). Leave `ArenaViewer`/`ArenaEditor` left-handed and untouched. If `placePart` offsets or rotations are ever used in a RH scene, negate x and yaw there (latent; no bundled arena uses them) |
| **D2** | Orientation | **Identity, no mirror:** stage and aisle +Z match the sim aisle +z, and text reads correctly. Reject the x-mirror, which fixes the steps but mirrors every logo, and reject ±90° turns, which put the aisle on a solid sim wall |
| **D3** | Wrapper scheme | Adopt **B2** as a separate match-scene module, not inside `ArenaLoader`. **B1** is a simpler fallback: perch post through the body (−4.9 cm) and top rope −13.5 cm. Reject **A1–A3**: floor −26…−37 cm and apron heels 10–35 cm off the ledge |
| **D4** | B2 numbers | Use the §4 table exactly: platform 0.825314, turnbuckles/posts 0.828694, ropes 0.828694 along and in y with 0.760197 across, environment 0.833333 with the floor on y 0, all identity rotation |
| **D5** | Steps | In the match scene, override the two `ring-steps` nodes with the §4 c0/c2 TRS: scale 0.700389, top 0.90 m, a turn only. The sim step walls stay as they are. `RING_STEPS_PLACEMENTS` is unchanged for the viewer |
| **D6** | Skirt texture | **Uniform platform** (68.3% of the skirt texture visible, undistorted). Alternative: y-scale 0.563795, whole texture, squashed to 68% |
| **D7** | Far barricade / announce table | Accept for Stage 2. The GLB far wall is at −5.26 against the sim's −6.90 (+164 cm) and no table mesh exists, but the GLB wall coincides with the sim table front (+3.75 cm). Provide a sim floor-wall overlay toggle and log a far-side barricade + announce-table asset follow-up. No simulation change |
| **D8** | Skirt line ±2.80 | Accept: it balances apron heels 4.0–4.9 cm over the edge against floor bodies 1.7–5.7 cm into the skirt, and it equals the floor hole edge |
| **D9** | Wall crash overshoot | Accept the 10.5 cm mesh overshoot into the barricade. It comes from the `12005` clip, and the barricade is already exactly at the sim wall |
| **D10** | Default camera | **Hard cam α −90°, β 1.24, r 11.0, target (0, 1.8, 1.5), fov 0.8, minZ 0.1.** Accept that P1 (x −1.10) is screen-right, which follows from a RH sim with the stage at +Z. Alternative: the sandbox's +Z camera, with P1 left and the stage hidden |
| **D11** | Camera modes | Presets {default, stage wide, high angle} plus a **dev orbit toggle** (`attachControl`; β 0.5–1.45, r 4–25). Dynamic framing (target = wrestler midpoint, clamped radius) as an opt-in follow-up, off by default |
| **D12** | Lighting | **Split lighting (D):** the arena keeps hemispheric 1.0; the wrestlers get Setup B (fill 0.55, ground 0.35; key 1.6) through `includedOnlyMeshes`, with the key direction **(0.35, −0.8, +0.6)** for the stage-side camera. Setup B on everything washes the canvas: 0.4% clipped, frame luma +4.5 |
| **D13** | Glow layer | Keep `lightCardBloom` as `loadArena` creates it. It has no measurable effect on the wrestlers (94.0 with or without). Excluding wrestler meshes from its render target is an optional performance follow-up |
| **D14** | Light-card parenting | In the wrapper, also parent the billboard cards that `applyLightCards` detached (`parent === null`) to `environment` (verified: `glow_01` lands at 0.8333 × its authored offset) |
| **D15** | Scope guard | Simulation coordinates, physics, hit bounds (legacy `aki_man_2x.glb`, D3 of §33) and GLBs stay unchanged. Characters stay unparented in sim metres. The match-scene wrapper is render-only |

## 8. Reproduce

```sh
docs/animations/raw-arena-alignment-packet/scripts/run_all.sh [work-dir]
```

The script runs these steps in order:
1. The Vitest simulation probe.
2. `measure.py`.
3. `babylon_probe.mjs`, which needs Chromium 1254 through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`; the script defaults
   it to the Playwright cache.
4. `measure.py --babylon=…`.
5. `blender_render.py` under `/opt/blender/blender -b --factory-startup`.
6. `build_sheets.py` and `camera_search.py`.

Only `analysis.json` and `screenshots/*.jpg` in this packet are written. Raw PNG tiles and logs stay in the work
directory. A full run takes about 50 s.

## 9. Limits

- **Workbench tiles hide the light cards** (`glow_`/`beam_`), which are additive effects in the app. The Babylon sheet
  shows them as the app renders them.
- **The top-rope target of 2.13 m is inferred** from two animations (`11745` hands, `12092` soles). The
  simulation's rope wall band (0.90–2.20) is a collision band, not a rope height.
- **Contact numbers are clip properties.** The face-off/floor soles and the `12005` overshoot match the native mesh (rig
  packet §6.1). The wrappers do not change them.
- **The perch was measured at c0 only.** The four corners are symmetric in the wrapped ring: the rope centre
  half-spans are equal and the pad offsets agree within 3 mm.
- **One Chromium console message:** a 404 for a resource that Playwright's response listener never saw, most likely
  the automatic `/favicon.ico` request. There were no page, shader or WebGL errors.
- **Broadcast-camera judgment.** No NM camera parameters are in the repository. The presets are chosen by measured
  framing, not by matching the N64 camera.
