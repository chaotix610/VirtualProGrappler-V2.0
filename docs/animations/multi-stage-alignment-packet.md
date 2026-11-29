# Multi-stage arena alignment packet: RAW is WAR, Royal Rumble and Monday Nitro (Wave 3, Stage 1B)

Reviewed **2026-11-28** on base `9d116af6` (branch `chaotix610/w3-stages-alignment-packet`). The following tools
produced the evidence:

- **Blender 5.0.1** ran headless (`/opt/blender/blender -b --factory-startup`). It imported every stage, floor,
  barricade, outer, ring, steps and ceiling GLB with its own glTF importer and rendered the Workbench tiles. Blender
  MCP was not used, so the user's live Blender session and add-ons were not touched.
- **Babylon.js 9.30.0** ran the repository's real `loadArena(…, { strict: true, staticLightCards: true })` (the
  options `MatchArenaScene` uses) in two places:
  - a **NullEngine** Vitest probe over all 10 bundled arenas and 9 Arena Editor-style user arenas, with real GLB bytes
    and real asset paths;
  - headless **Chromium 158** (Playwright, swiftshader WebGL) with `CombatCharacterRig`, which rendered the camera,
    lighting and bundled-arena tiles.
- The real **30 Hz simulation** posed Austin and AKI Man. It reused the approved RAW packet's read-only sim probe
  unchanged (face-off `11737`, ringside floor fixture).
- An exact numpy GLB decoder supplied every coordinate. It reuses the RAW packet's `arena_tools.py` / `measure.py`
  and the rig packet's `rig_tools.py`.

**Rule boundary.** This packet adds only this file and files under `docs/animations/multi-stage-alignment-packet/`.
- It changes no source, test, data, asset, `dist/` or `node_modules/` file, and no other document.
- No GLB was moved, renamed or modified, and no `.blend` was saved.
- Every intermediate went to `/tmp`. Vite and Vitest caches went to the OS temp directory with the Vitest fs-module
  cache off, so the tracked `node_modules/.vite` and `node_modules/.vitest-cache` trees are untouched. Python ran with
  `-B` / `PYTHONDONTWRITEBYTECODE=1`.

**Status.** This is evidence and a specification for Stage 2; nothing is integrated.
[§12](#12-decisions-for-sign-off-stage-d1stage-d8) lists decisions **STAGE-D1 to STAGE-D8**.

## Artifacts

| File | Purpose |
| --- | --- |
| [`analysis.json`](multi-stage-alignment-packet/analysis.json) | Every number below. It holds the GLB audit, stage landmarks in glTF space, ring/steps invariance, the stage-keyed presets and their alternatives, residuals against the sim walls, floor coverage, camera clearance, `nitro_outer` vs `arena_outer`, character contacts, the NullEngine strict-load audit (`strict_load`), the Chromium summary (`babylon_runtime`) and the proposed `matchArenaPresets.ts` values (`proposed_matchArenaPresets`) |
| [`scripts/run_all.sh`](multi-stage-alignment-packet/scripts/run_all.sh) | Rebuilds the packet end to end in about 85 s; intermediates go to `/tmp` |
| [`scripts/stage_tools.py`](multi-stage-alignment-packet/scripts/stage_tools.py), [`scripts/measure_stages.py`](multi-stage-alignment-packet/scripts/measure_stages.py) | GLB decoding and inventory, generic barricade/floor landmark extraction, sim walls, ray casting, environment derivation, residuals, camera clearance |
| [`scripts/strict_load.probe.ts`](multi-stage-alignment-packet/scripts/strict_load.probe.ts) + [`vitest.probe.config.mts`](multi-stage-alignment-packet/scripts/vitest.probe.config.mts) | NullEngine strict-load audit: 10 bundled + 9 user arenas, RH vs LH mirror check, texture-slot coverage, the proposed wrappers applied like `MatchArenaScene.applyAlignment` |
| [`scripts/babylon_probe.mjs`](multi-stage-alignment-packet/scripts/babylon_probe.mjs) + [`babylon_probe.ts`](multi-stage-alignment-packet/scripts/babylon_probe.ts) / [`.html`](multi-stage-alignment-packet/scripts/babylon_probe.html) | Chromium renders: camera presets, lighting statistics, bundled-arena matrix, user arenas with imported images |
| [`scripts/blender_render.py`](multi-stage-alignment-packet/scripts/blender_render.py), [`scripts/build_sheets.py`](multi-stage-alignment-packet/scripts/build_sheets.py) | Blender tiles; labelled contact sheets whose numbers are read from `analysis.json` |
| [`stages_overview.jpg`](multi-stage-alignment-packet/screenshots/stages_overview.jpg) | The three stages from the `default` hard cam, `stageWide` and a whole-arena oblique, with the face-off and the sim overlay |
| [`floor_barricade_fit.jpg`](multi-stage-alignment-packet/screenshots/floor_barricade_fit.jpg) | Royal Rumble / Monday Nitro: top views, ringside floor fixture at y 0, steps c0/c2, entrance, aisle, far side, barricade height |
| [`nitro_outer_and_lights.jpg`](multi-stage-alignment-packet/screenshots/nitro_outer_and_lights.jpg) | `nitro_outer` vs `arena_outer`, the removed crowd, light-card placement, the ceiling group |
| [`bundled_arenas_matrix.jpg`](multi-stage-alignment-packet/screenshots/bundled_arenas_matrix.jpg) | All 10 bundled arenas plus 2 user arenas under the stage-keyed presets (Babylon) |
| [`cameras_and_lighting.jpg`](multi-stage-alignment-packet/screenshots/cameras_and_lighting.jpg) | `stageWide` framing, the Royal Rumble radius cap, `highAngle`, and split lighting D (Babylon) |

**Conventions** (unchanged from the [RAW packet](raw-arena-alignment-packet.md)):
- **glTF space:** metres, +Y up, right-handed. It equals Babylon world space when `scene.useRightHandedSystem = true`.
- **Simulation:** game units / 100 = metres, the same axes.
- **Wrappers:** a wrapper maps *sim metres = M · glTF metres* and is one parent `TransformNode`. Every wrapper here
  has identity rotation.
- **Wall offsets:** a positive offset (cm) means the visible GLB face lies *beyond* the sim wall, so a wrestler stops
  short of it (an invisible wall). A negative offset means the face lies *inside* the walkable side, so a wrestler can
  walk into the mesh. Offsets are sampled at y = 0.5 m along each sim wall's normal, within 3 m. The RAW packet's
  "far barricade +164 cm" was written as mapped z minus target z; in this convention it reads **−163.8 cm**.

**File names in the brief.** The shared ring is `assets/environments/arenas/shared/ring/models/ring-standard.glb`,
the steps are `…/models/ring-steps.glb`, and the ceiling is `…/models/ceiling_trusses_lit.glb`. The brief's
`ring.glb` and `arena_ceiling.glb` do not exist.

**Simulation walls, verified from `src/data/combat/movement.ts`** (the brief's "±5.26" is the RAW GLB's far
barricade, not a sim wall):
- side walls x ±5.30 (z −6.15…4.55), with 45° chamfers to the entrance wall z +5.30 (|x| 1.40…4.55);
- aisle walls x ±1.40 to the aisle end z +8.00;
- far chamfers to the far wall z −6.90 (|x| 1.13…4.55);
- announce-table box: sides x ±1.13, front z −5.30;
- band y 0–1.0; skirt walls ±2.80;
- step quads at c0/c2; corners (±2.30, 0.90, ±2.30); apron track 2.65.

---

## 1. Executive summary

1. **All 10 bundled arenas load cleanly in strict mode** (NullEngine and Chromium):
   - no warnings, no zero-vertex, disabled or invisible meshes;
   - all 14 referenced texture files exist, sniff and decode;
   - **0 m** right- vs left-handed mirror error across every mesh: 105–123 non-billboard meshes per arena, plus 44–65
     billboard cards by translation.
2. **The B2 ring groups and `MATCH_STEPS` are invariant across all three stages.** Re-running the approved B2
   derivation with each stage's floor and barricade gives ring matrices identical to RAW's (**0.0** difference, before
   and after the 6-decimal rounding). Only the `environment` group depends on the stage.
3. **Royal Rumble needs its own `environment` wrapper:** position **(−0.061583, −0.130252, +0.206667)**, scaling
   **0.833333**, identity rotation.
   - Its floor and barricade are the RAW ±6.36 m shapes, but authored around **(0.0739, −0.248)** at floor y
     **0.1563** (the ring skirt's bottom).
   - Centring gives floor y **+0.0003 mm**, ring-hole edges on the 2.80 m skirt line (0.0 cm), side walls **0.0 cm**
     and the announce-table front **0.0 cm**.
   - Applying RAW's B2 rule verbatim would misplace the walls by up to 26.5 cm.
4. **Monday Nitro reuses RAW's floor and barricade,** so its `environment` equals the approved B2 environment
   exactly: **(0, −0.187502, 0)**, scaling **0.833333**.
   - `nitro_outer.glb` and `arena_outer.glb` have identical roots, materials and shared triangles. `nitro_outer`
     only removes **36 crowd triangles** behind the stage set, 0.575 m from the nearest stage vertex.
   - Both outers share the wrapper; no per-part transform is needed.
5. **All three stages lie on +Z,** the sim entrance aisle side, and their text reads unmirrored in the right-handed
   renders.
   - Nearest stage geometry: RAW z 13.98 m, Royal Rumble **5.31 m** (its brick entranceway starts at the barricade
     opening), Nitro 13.46 m.
6. **Light cards parent without drift.**
   - Nitro adds 21 `flare_` billboards and 4 `haze_` cards to the ceiling's 44 `glow_` and 8 `beam_`.
   - After parenting, every detached billboard sits at M · authored within **≤ 7.95 × 10⁻⁷ m**. Babylon keeps the
     parent's scale and translation for billboards, and every wrapper has identity rotation.
7. **The shared ceiling should get a stage-invariant `ceiling` group** equal to RAW's environment. Parenting it to the
   Royal Rumble environment would put the trusses and beams **(−6.16, +20.67) cm** off the ring centre and 5.7 cm
   higher.
8. **Camera presets and split lighting D carry over unchanged,** with one Royal Rumble exception.
   - With D, wrestler luma is **94.0 / 94.2 / 94.0** (RAW / RR / Nitro) against 87.7 / 87.8 / 87.6 with arena light
     only.
   - **The exception:** `stageWide`'s dynamic radius reaches 25 m when a wrestler stands at the sim aisle end. In
     Royal Rumble that puts the camera behind the crowd stands; the render looks clean only because the crowd falls
     inside the 0.1 m near plane.
   - Cap the Royal Rumble orbit radius at **24.3 m** (≥ 0.5 m clearance).
9. **Authored-geometry gaps** (documented; no sim or GLB change):
   - Royal Rumble has a 7.2 m-wide entrance and no aisle barricade: the visible brick walls stand **+140 cm** outside
     the sim aisle walls on each side.
   - Its walkway is **10.9 cm** below the sim floor along the whole sim aisle.
   - Its barricade rises **18.75 cm** above the sim's 1.0 m band.
   - Its far barricade is **−160 cm** from the sim far wall (RAW and Nitro: −163.8 cm).

## 2. Inventory: stages, arenas and GLBs

[`data/environments/stages.json`](../../data/environments/stages.json) defines the three stages. `arenaParts` loads the
floor, barricade and outer (falling back to the stage's first listed piece), then the stage GLB, all at zero offset.
`loadArena` adds the shared ring, two sets of steps and the lit ceiling.

| Stage | Bundled arenas | Pieces |
| --- | --- | --- |
| `raw_is_war` | `budokan` (hidden), `kingofthering`, `nomercy`, `raw`, `smackdown`, `summerslam`, `survivorseries`, `wrestlemania` | `arena_floor`, `barricade`, `arena_outer`, `raw_stage` |
| `royal_rumble` | `royalrumble` | `royal_rumble_floor`, `royal_rumble_barricade`, `royal_rumble_outer`, `royal_rumble_stage` |
| `monday_nitro` | `mondaynitro` (`outer` = `nitro_outer`) | `arena_floor`, `barricade`, `arena_outer` **or** `nitro_outer`, `monday_nitro_stage` |

**Unreferenced GLBs** in the models tree: `stage/monday_nitro.glb` (an older Nitro stage authored at about twice the
scale with another origin, 18 meshes) and `ceiling_trusses.glb` (the unlit predecessor of `ceiling_trusses_lit.glb`).
Neither is loaded; leave them.

## 3. GLB audit (glTF space, exact vertex data; `analysis.json → glb_audit`, `stage_landmarks_glTF`)

| GLB | Bounds min → max (m) | Roots / meshes | Landmarks |
| --- | --- | --- | --- |
| `arena_floor` (RAW, Nitro) | (−6.36, 0.225, −6.36) → (6.36, 0.225, 9.363) | 3 / 3; `floor_ringside_entrance` root det −1 | Surface **y 0.2250**. Ring hole ±3.36 centred on (0, 0). Entrance floor \|x\| ≤ 1.68, z 6.36–9.36 |
| `royal_rumble_floor` | (−6.286, 0.1563, −6.608) → (6.434, 0.1563, 6.112) | 1 / 1 | Surface **y 0.1563**, equal to the ring skirt's bottom. Ring hole ±3.36 centred on **(0.0739, −0.248)**. No entrance floor. It meets the authored skirt exactly on −x and +z |
| `barricade` (RAW, Nitro) | (−6.56, −0.025, −6.515) → (6.56, 1.45, 9.410) | 1 / 1; root det −1 | Inner faces: sides ±6.36; far −6.315; entrance +6.407 with a gap at x −1.68…1.69; aisle walls x −1.665 / +1.688 to z 9.41. Centre (0, +0.046). Inner face top 1.425, cap 1.45 |
| `royal_rumble_barricade` | (−6.486, 0.131, −6.808) → (6.634, 1.581, 6.312) | 1 / 1; root det +1 | The RAW ±6.36 shape (45° chamfers at ±5.52) centred on **(0.0739, −0.248)**. Entrance segments only at \|x − 0.07\| ≥ 3.58: a **7.17 m gap**. **No aisle walls.** Inner face top 1.581 (1.425 above its floor) |
| `arena_outer` / `nitro_outer` | (−27.19, −0.025, −27.19) → (27.19, 15.42, 45.08) | 2 / 2 (4 primitives) each | Bowl floor y −0.025. Identical roots, materials and images. `nitro_outer` drops 28 `mat_crowd_upper` + 8 `mat_crowd_lower` triangles at z 31.2–40.1 (§7) |
| `royal_rumble_outer` | (−30.40, 0.0, −24.72) → (29.56, 16.53, 36.58) | 2 / 2 (4 primitives) | Bowl floor y 0. Crowd materials `mat_crowd_1/2/3`. The far (−Z) stands are **2.5 m nearer** the ring than RAW's (−24.72 vs −27.19) |
| `raw_stage` | (−10.39, 0.658, 16.77) → (10.82, 14.06, 32.73) | 14 / 14 | Ramp from z 16.77 (y 0.658). Centre screen x ±5.83, y 5.68–11.51, z 31.09 |
| `royal_rumble_stage` | (−3.875, −0.025, 6.120) → (4.115, 11.36, 23.90) | 12 / 12 (34 primitives) | Brick-walled entranceway. `walkway` y **0.025**, z 6.12–23.30, \|x\| ≤ 3.33. Brick walls at x 3.435…3.735 / −3.285…−3.585 from z 6.165. `brick_wall_6` (low wall) at x −3.285…−1.525, z 7.29–9.37. `logo` y 5.92–11.36, z 20.9–23.9. No light cards |
| `monday_nitro_stage` | (−13.95, −0.5, 16.15) → (13.95, 12.63, 37.0) | 33 / 33 (35 primitives) | Floor `plane.001` y **0.0**, z 16.15–37.0, \|x\| ≤ 4.4. `entrance_truss` z 33.75–36.75, y 0–9. `entrance_banners` z 36.25, y 5.5–12.6. Two `WCW_Logo` meshes. **21 `flare_` + 4 `haze_` cards** |
| `ring-standard`, `ring-steps`, `ceiling_trusses_lit` | as in the RAW packet | 69 / 1 / 56 | Shared by every arena; 44 `glow_` and 8 `beam_` cards in the ceiling |

**Facing.** Every stage's solid geometry lies on +Z, the entrance aisle side, like RAW's: stage centroid z 30.6 /
15.2 / 33.0 m in glTF space. No stage needs a yaw. The hero meshes' vertex normals disagree (RAW screen and RR logo
point +Z, Nitro banners −Z), but every stage material is `doubleSided`, so the normals do not affect visibility. The
Babylon tiles show "royal rumble", "WCW" and "NITRO" reading correctly in the right-handed scene.

## 4. Strict `loadArena` audit of the 10 bundled arenas (`analysis.json → strict_load`)

The resolver is the app's own `resolveAsset(path)`, and the file must also exist on disk. NullEngine accepts any
texture URL, so the probe also checks every texture value on disk with the app's `sniffImage`, and `measure_stages.py`
decodes each one fully with Pillow. The Chromium probe decodes them for real on top of that.

| Arena | Stage | Strict | Meshes ring / steps / arena / ceiling | Mirror error RH vs LH (non-billboard / billboard) | Wrapped billboard drift |
| --- | --- | --- | --- | --- | --- |
| `budokan` (hidden) | raw_is_war | OK | 70 / 4 / 32 / 57 | 0 m (111) / 0 m (44) | 2.05 × 10⁻⁷ m |
| `kingofthering`, `nomercy`, `raw`, `smackdown`, `summerslam`, `survivorseries`, `wrestlemania` | raw_is_war | OK | 70 / 4 / 32 / 57 | 0 m (111) / 0 m (44) | 2.05 × 10⁻⁷ m |
| `royalrumble` | royal_rumble | OK | 70 / 4 / **44** / 57 | 0 m (**123**) / 0 m (44) | 2.05 × 10⁻⁷ m |
| `mondaynitro` | monday_nitro | OK | 70 / 4 / **47** / 57 | 0 m (**105**) / 0 m (**65**) | 7.95 × 10⁻⁷ m |

- **Warnings, zero-vertex meshes, disabled or invisible meshes:** none in any arena.
- **Texture files:** 14 distinct files, all present, bundled and decodable. For example, `apron_royal_rumble.png` is a
  1024×256 RGBA PNG, and `rope_2.png` (`budokan`) is 5120×128.
- **Proposed wrappers applied** exactly like `MatchArenaScene.applyAlignment`, with a `ceiling` group added:
  - 5 / 52 / 6 / 6 ring meshes go to the four ring groups;
  - `environment` takes the four part roots, plus 21 Nitro flares for `mondaynitro`;
  - `ceiling` takes its root and the 44 detached glows.
- **Babylon read-back of Royal Rumble:**
  - `floor_ringside` spans ±5.30 at y −3 µm, and the canvas spans ±2.80 at y 0.900;
  - the barricade outer box is ±5.467, top 1.1875;
  - the walkway sits at y −0.1094 from z 5.307. These match the numpy values.
- **Content observations** (data, not alignment; sheet 4):
  - `mondaynitro.json` dresses the WCW set with `apron_raw.png` (RAW IS WAR lettering).
  - `wrestlemania.json` names no canvas or apron art, so its ring shows the GLB's plain packed textures.
  - `budokan` is the only arena with blue mats and posts.

## 5. Stage-keyed B2 preset derivation

### 5.1 Ring groups and steps are invariant

| Stage | Max field difference vs approved B2 (`ring_platform`, `ring_turnbuckles`, `ring_ropes_x`, `ring_ropes_z`) | `MATCH_STEPS` difference | Unrounded matrices vs `raw_is_war` |
| --- | --- | --- | --- |
| `raw_is_war`, `royal_rumble`, `monday_nitro` | **0.0** each | **0.0** | **0.0** |

B2's ring groups use only `ring-standard.glb` landmarks (canvas, skirt, rope lines, top pads) and sim targets. The
floor and barricade enter only the environment group. The steps are absolute sim transforms: base on y 0 and top
0.90 at c0/c2, which every stage's floor meets at y 0.

### 5.2 `environment` per stage

The proposed rule, `env_rule("centred")`:
- k = 5.30 / (half the distance between the barricade's side inner faces);
- the floor's ring hole is centred on the sim origin;
- the floor surface goes to y 0.

For RAW this reproduces the approved B2 environment exactly (difference 0.0), because RAW's hole is centred on
(0, 0).

| Stage | k | Centre (glTF xz) | Floor y (glTF) | `position` | `scaling` |
| --- | --- | --- | --- | --- | --- |
| `raw_is_war` (B2, approved) | 0.833333 | (0, 0) | 0.2250019 | (0, −0.187502, 0) | 0.833333 |
| `royal_rumble` | 0.833333 | **(0.0739, −0.248)** | **0.1563028** | **(−0.061583, −0.130252, 0.206667)** | 0.833333 |
| `monday_nitro` | 0.833333 | (0, 0) | 0.2250019 | (0, −0.187502, 0) | 0.833333 |

**Why centring is needed for Royal Rumble** (`analysis.json → environment_rule_alternatives.royal_rumble`):

| Rule | `position` / `scaling` | Side walls (cm) | Entrance segments (cm) | Table front (cm) | Ring-hole edges (m; target ±2.80) |
| --- | --- | --- | --- | --- | --- |
| RAW B2 rule verbatim (k from the +x face, no centring) | (0, −0.128756, 0) / 0.823762 | +4.3 / 0.0 | −26.5 | +14.3 | x −2.707…2.829, z −2.972…2.564 |
| Uniform 0.833333, not centred | (0, −0.130252, 0) / 0.833333 | −6.2 / +6.2 | −20.7 | +20.7 | x −2.738…2.862, z −3.007…2.593 |
| **Centred (proposed)** | (−0.061583, −0.130252, 0.206667) / 0.833333 | **0.0 / 0.0** | **0.0** on the barricade (+4.4 at the brick-wall edge, §6) | **0.0** | **±2.800** |

**Monday Nitro.** It has the same floor and barricade as RAW, so the environment is RAW's. Nothing about either outer
or the Nitro stage asks for a separate per-part transform:
- `nitro_outer` and `arena_outer` have identical root TRS and identical shared triangles (§7).
- The Nitro stage floor `plane.001` (authored y 0) lands at **−0.1875 m**, 2.1 cm above the bowl floor (−0.208 m) it
  was modelled on.
- It starts at z 13.46 m, beyond the sim aisle end (8.00 m), so no wrestler reaches it.
- Lifting it 0.1875 m would float it above the bowl floor.

### 5.3 Ceiling group and detached billboards

| Stage | Ceiling parented to `environment`: centre vs ring (cm, x / z); lower truss y | Stage-invariant `ceiling` group (= RAW environment) |
| --- | --- | --- |
| `raw_is_war`, `monday_nitro` | 0.0 / 0.0; 9.829 m | 0.0 / 0.0; 9.829 m (identical) |
| `royal_rumble` | **−6.16 / +20.67**; **9.886 m** | **0.0 / 0.0; 9.829 m** |

- The ceiling GLB is shared and authored about the origin, like the ring. A stage-invariant `ceiling` group keeps the
  trusses, banners, glows and the beams aimed at the ring identical in every arena.
- `applyLightCards` detaches every billboard (`flare_`, `glow_`) to world space. In the right-handed scene `__root__`
  is the identity, so the detached world position equals the authored one.
- Parent each detached card to the group of the load it came from: stage cards → `environment`, ceiling glows →
  `ceiling`. Babylon keeps a billboard parent's scale and translation and drops its rotation; every wrapper here has
  identity rotation.
- Measured drift is at most 7.95 × 10⁻⁷ m. For example, `glow_01` lands at (6.426, 10.066, 1.917) = 0.833333 ×
  authored + the ceiling offset.
- `haze_` and `beam_` cards are not billboards; they stay under their `__root__` and follow it.

## 6. Residuals against the simulation (`analysis.json → residuals`)

**Floor, hole and barricade height** (proposed wrappers, from the 6-decimal TransformNode fields):

| Check | RAW (B2) | Royal Rumble | Monday Nitro |
| --- | --- | --- | --- |
| Ringside floor y (target 0) | −0.0005 mm | **+0.0003 mm** | −0.0005 mm |
| Ring-hole edges vs skirt ±2.80 | 0.0 cm (all four) | **0.0 cm** | 0.0 cm |
| Barricade inner face top / cap (sim band top 1.0) | 1.000 / 1.021 m | **1.1875 / 1.1875 m (+18.75 cm)** | 1.000 / 1.021 m |
| Outer bowl floor y | −0.208 m | −0.130 m | −0.208 m |
| Ringside fixture (0, 0, 3.60): sole − floor, Austin / AKI Man | −9.9…+0.3 / −10.0…+0.2 mm | **same** (36/36 and 41/41 sole vertices over the GLB floor) | same |
| Face-off soles − canvas | −9.9…+0.3 / −10.0…+0.2 mm (ring invariant) | same | same |

**Barricade and boundary faces vs the sim floor walls** (median offset, cm, at y 0.5 m; + = beyond the sim wall,
− = inside the walkable side):

| Sim wall | RAW (B2) | Royal Rumble | Monday Nitro |
| --- | --- | --- | --- |
| Sides x ±5.30 | 0.0 (88% of samples within 1 cm; the far 1.55 m lies in the far-chamfer zone, down to −68) | **0.0** (88%; down to −64) | 0.0 (88%) |
| Entrance chamfers | +6.2 | +3.5 | +6.2 |
| Entrance z +5.30, −x / +x | +4.0 / +3.8 | **+4.4** (0.0 on the barricade, +4.4 at the brick-wall edge, +97.8 at `brick_wall_6`) / **0.0** on the barricade, but 44% of the wall has **no visible face** within 3 m (x 1.40…2.98) | +4.0 / +3.8 |
| Aisle walls x −1.40 / +1.40 | −0.4 / +2.7 (the walls lean; the RAW packet measured +0.67 at the base) | **+139.9 / +140.1** (brick walls at x ±2.80; `brick_wall_6` reaches −6.8) | −0.4 / +2.7 |
| Aisle end z +8.00 | no face (the floor ends at 7.80) | no face | no face |
| Far chamfers | −178.6 (−228…−129) | −173.2 (−223…−123) | −178.6 |
| Far wall z −6.90 | **−163.8** | **−160.0** | **−163.8** |
| Announce-table front z −5.30 | −3.8 | **0.0** | −3.8 |
| Announce-table sides x ±1.13 | no mesh | no mesh | no mesh |

**Sim walkable floor covered by the GLB ringside floor at y 0** (0.1 m grid, 9,870 samples inside the barricade
outline, excluding the skirt square and step quads):

| Zone | RAW | Royal Rumble | Monday Nitro |
| --- | --- | --- | --- |
| Main, \|z\| ≤ 5.30 | 99.28% (0.56 m² uncovered at the far chamfer corners) | 99.28% | 99.28% |
| Aisle, z > 5.30 | 92.6% (0.56 m² beyond the floor end at z 7.80; bowl −0.208) | **0%**: walkway at **−0.1094 m** for the whole aisle; `brick_wall_6` intrudes | 92.6% |
| Far zone, z < −5.30 | 0% (12.88 m² behind the far barricade) | 0% (bowl −0.130) | 0% |

**Stage and entrance placement** (wrapped): the nearest stage geometry and the first walkable stage surface are at
- RAW: z 13.98 m; ramp at y +0.361
- Royal Rumble: z **5.31 m**; walkway at y **−0.109**
- Nitro: z 13.46 m; stage floor at y −0.1875

Hero landmarks:
- RAW centre screen: y 4.54–9.40, z 25.9.
- Royal Rumble `logo`: y 4.80–9.34, z 17.6–20.1.
- Nitro `entrance_banners`: y 4.40–10.33, z 30.2.

![Stages overview](multi-stage-alignment-packet/screenshots/stages_overview.jpg)

![Floor and barricade fit](multi-stage-alignment-packet/screenshots/floor_barricade_fit.jpg)

## 7. `monday_nitro`: `nitro_outer.glb` vs `arena_outer.glb` (`analysis.json → nitro_outer_vs_arena_outer`)

| Mesh / material | `arena_outer` triangles | `nitro_outer` triangles | Removed (glTF bounds) |
| --- | --- | --- | --- |
| `crowd` / `mat_crowd_stairs` | 78 | 78 | 0 |
| `crowd` / `mat_crowd_upper` | 92 | 64 | 28 (x ±24.72, y 3.1–14.6, z 31.2–40.1) |
| `crowd` / `mat_crowd_lower` | 88 | 80 | 8 (x ±21.36, y 1.0–6.5, z 31.2–37.4) |
| `outer_walls` / `mat_outer_walls` | 58 | 58 | 0 |

- `nitro_outer` adds nothing. It shares the root TRS, the materials, the embedded images and every remaining vertex
  (0.0 m difference).
- The removed section is the crowd behind the stage set: wrapped z 26.0–33.4 m, y 0.6–12.0 m.
- It is 0.575 m from the nearest Nitro stage vertex, so `arena_outer` does not intersect the set.
- It hides **0 of 49** samples on each of the banners, truss and WCW logos from every camera preset.
- The difference is purely cosmetic: with `arena_outer`, crowd seats show through the open truss (sheet 3, B / E).
- Both outers use the same `environment` wrapper. The Arena Editor's default for `monday_nitro` (the first listed
  outer) is `arena_outer`; `mondaynitro.json` picks `nitro_outer`.

![nitro_outer and light cards](multi-stage-alignment-packet/screenshots/nitro_outer_and_lights.jpg)

## 8. Cameras and split lighting D (`analysis.json → presets.*.camera_checks`, `camera_clearance`, `stage_wide_framing`, `babylon_runtime`)

**Shared presets** (α −90°, fov 0.8, 960 × 600), Babylon frame reports:

| Preset | Camera | Wrestler height (all stages; ring invariant) | Hero top on screen (y; < 0 = above the frame): RAW screen / RR logo / Nitro banners | Nearest geometry |
| --- | --- | --- | --- | --- |
| `default` (r 11, β 1.24, target (0, 1.8, 1.5)) | (0, 5.37, −8.90) | 0.162–0.167 | −0.065 / −0.105 / −0.081 | 4.76 m (`ceiling_lights`) in every stage |
| `stageWide` (r 15.75, target (0, 2.0, 4.0)) | (0, 7.12, −10.90) | 0.125–0.130 | **+0.010 / −0.0074 / −0.0125** (0 / 4.4 / 7.5 px of 600 cut) | 4.87 m (`ceiling_truss_lower`) |
| `highAngle` (r 10.5, β 1.16, target (0, 1.25, 0.6)) | (0, 5.44, −9.03) | 0.159–0.164 | −0.183 / −0.224 / −0.201 | 4.76 m |

- From every preset's base position the ring, ropes, apron, near skirt and stage are in frame with a clear line of
  sight. No prop, truss or outer wall is within the near plane (light cards ≥ 3.96 m).
- `default` and `highAngle` cut the top of every stage's hero piece, as RAW's already does. They are ring cameras.
- **Optional `stageWide` fit:** raising only the target fully frames the hero piece with the RAW screen's 1% margin and
  keeps the near canvas edge in frame. Royal Rumble needs target y **2.38** (wrestlers 0.123–0.127 of the frame
  height); Nitro needs **2.67** (wrestlers 0.121–0.125, against 0.125–0.130 for the shared preset).

**Dynamic radius and orbit clearance.** `MatchArenaScene.render` grows the radius by 1.75 × the wrestler reach beyond
2.65 m, up to `orbit.radius[1]` = 25. A wrestler at the sim aisle end (reach 8.00) drives the radius to the values
below.

| Preset | Radius at the aisle end | Largest radius with ≥ 0.5 m clearance and a clear line of sight, RAW / RR / Nitro | ≥ 0.1 m (minZ) |
| --- | --- | --- | --- |
| `default` | 20.36 | 21.4 / 21.1 / 21.4 | 21.9 / 21.65 / 21.9 |
| `stageWide` | **25.0** | 24.55 / **24.3** / 24.55 | 25.0 / **24.8** / 25.0 |
| `highAngle` | 19.86 | 21.6 / 21.3 / 21.6 | 22.15 / 21.85 / 22.15 |

- **Royal Rumble at r 25** puts the camera at (0, 10.12, −19.64), 2.9 cm behind the crowd stands. The line of sight
  to the target and ring is blocked at 3.8 cm; Babylon's pick returns `crowd_primitive1`. The tile looks clean only
  because that crowd surface is inside `minZ` 0.1.
- RAW and Nitro stay 0.184 m in front of their crowd.
- **Proposed:** `royal_rumble` orbit radius `[4, 24.3]`; RAW and Nitro keep `[4, 25]`.
- The dev orbit has no collision in any stage. The ceiling lights and hanging banners come within 0.5 m from
  r ≈ 9.25–9.75 m (every stage), and Royal Rumble's `brick_wall_1` from r 5.0 m at β 1.45. This is acceptable for a
  dev toggle and unchanged from RAW.

**Split lighting D** (`MatchArenaScene.addLights`; luma = Rec.709 mean over wrestler pixels):

| View / setup | RAW | Royal Rumble | Monday Nitro |
| --- | --- | --- | --- |
| Default hard cam, A (hemispheric 1.0 only) | 87.7 (23.4% < 40), frame 64.4 | 87.8 (23.4%), frame 67.8 | 87.6 (23.4%), frame 70.8, 1.0% clipped |
| Default hard cam, **D** | **94.0** (16.3%), frame 64.4 | **94.2** (16.3%), frame 67.8 | **94.0** (16.3%), frame 70.9, 1.0% clipped (flares) |
| Default hard cam, D without glow | 94.0 | 94.2 | 94.0 (frame 70.1, 0.7% clipped) |
| Close-up, A → **D** | 77.9 → **84.6** | 78.4 → **85.2** | 78.1 → **84.8** |

- D's wrestler lights use `includedOnlyMeshes`, so wrestler luma does not depend on the stage.
- The RAW row reproduces the RAW packet's numbers exactly (87.7 → 94.0; 77.9 → 84.6), which validates the harness.
- Nitro's flare cards clip 1.0% of the frame through the glow layer but change no wrestler pixel.
- No lighting change is needed.

![Cameras and lighting](multi-stage-alignment-packet/screenshots/cameras_and_lighting.jpg)

## 9. Custom user arenas (Arena Editor) — `analysis.json → strict_load.userArenas`, `slotCoverage`

| Variant (strict, NullEngine; the first two are also rendered in Chromium) | Result |
| --- | --- |
| `monday_nitro` + `arena_outer.glb` (the editor default) | OK; the same wrappers; billboard drift 7.95 × 10⁻⁷ m |
| `monday_nitro` with only `stage` set (pieces fall back to the stage's first listed) | OK (`arena_outer`) |
| `royal_rumble` with `user-image:<sha256>` on canvas, apron, ringside mats, barricade and **ceiling banners**, plus all 11 colour controls | OK. Textures resolve to the held blob URLs, and every colour lands on its target material |
| `monday_nitro` + `nitro_outer`, bundled custom textures, **no `mat_ceiling_banners`** | OK (the slot is optional; the packed banner art stays) |
| A `user-image` ref whose bytes are not held | **Rejected:** `user-image:000…0: required asset is missing` |
| Unparsable colour / CSS named colour (`white`) | **Rejected:** `invalid color for "canvasColor"` / `"ropeMiddleColor"`. `cssColorToRgb` takes only `#rgb`, `#rrggbb`, `rgb()` and `rgba()`, which is what the editor's colour input writes |
| `mat_floor_ringside_corners` on `royal_rumble` (that material exists only in RAW's floor) | **Rejected** by name. The editor never writes it |
| Hand-edited `monday_nitro` naming the Royal Rumble floor | `loadArena` **accepts** it. `partsListedByStage.floor` = false, so a preset lookup keyed on stage alone would mis-wrap it (STAGE-D1) |

- **Slot coverage:** every material of the 10 editor slots exists in all four stage/outer combinations (RAW, Royal
  Rumble, Nitro + `arena_outer`, Nitro + `nitro_outer`). Those slots are ringside mats, barricade, ceiling banners,
  canvas, apron, post, ropes, turnbuckle, bolt cover and steps.
- **The match fixture resolver:** `resolveMatchDevFixture` passes the bundled `resolveAsset`, so a user arena's
  imported images would fail strict load there. To support user arenas, the match scene should take the
  `acquireImageUrls(...).resolve` resolver that `ArenaScene` already uses. Strict mode then fails fast and names any
  unreadable import.

![Bundled arenas matrix](multi-stage-alignment-packet/screenshots/bundled_arenas_matrix.jpg)

## 10. Proposed `matchArenaPresets.ts` values (Stage 2; nothing changed here)

`analysis.json → proposed_matchArenaPresets` holds the same values. This sketch is illustrative, not repository
code:

```ts
// Ring groups (B2) and MATCH_STEPS: unchanged and shared by every stage.
const RAW_ENV = { position: [0, -0.187502, 0], scaling: uniform(0.833333), rotationQuaternion: identity } as const;
export const MATCH_STAGE_ENVIRONMENTS = {
  raw_is_war:   { id: "B2",       environment: RAW_ENV, orbitRadius: [4, 25] },
  royal_rumble: { id: "B2-RR",    environment: { position: [-0.061583, -0.130252, 0.206667], scaling: uniform(0.833333),
                                                 rotationQuaternion: identity }, orbitRadius: [4, 24.3] },
  monday_nitro: { id: "B2-NITRO", environment: RAW_ENV, orbitRadius: [4, 25] },
} as const;
export const MATCH_CEILING = RAW_ENV;   // stage-invariant `ceiling` group
// matchArenaPresetFor(arena): look up arena.stage, and require the arena's floor and barricade to be the ones the
// stage lists (the environment is derived from them); either listed outer is fine. Cameras and lighting D are shared.
// Detached billboards: cards from loaded.arena -> environment, cards from loaded.ceiling -> ceiling.
```

## 11. Reproduce and limits

```sh
docs/animations/multi-stage-alignment-packet/scripts/run_all.sh [work-dir]   # default: a new /tmp/vpg-multi-stage-XXXXXX
```

The script runs these steps in order:
1. The RAW packet's sim probe.
2. `measure_stages.py`, pass 1.
3. The NullEngine strict-load probe.
4. `babylon_probe.mjs`, which needs Chromium 1254 through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`; the script defaults it
   to the Playwright cache.
5. `measure_stages.py`, pass 2, which adds the strict and Chromium summaries.
6. `blender_render.py` under `/opt/blender/blender -b --factory-startup`.
7. `build_sheets.py`.

Only `analysis.json` and `screenshots/*.jpg` in this packet are written. A full run takes about 85 s.

- **Workbench limits.** Blender hides the light cards, or draws them as outlines, and ignores colour tints and the
  apron art's UV transform. The Babylon tiles show these as the app renders them.
- **NullEngine never decodes textures.** File existence, `sniffImage` and a full Pillow decode cover that, and the
  Chromium run decodes them for real.
- **Wall offsets are sampled at y 0.5 m.** The RAW aisle walls lean, so their offset varies with height: +0.67 cm at the
  base in the RAW packet, +2.68 cm here.
- **Clearance is geometric.** It assumes the camera may not sit inside crowd geometry even when `minZ` hides it, and
  takes the reach from the sim aisle end (8.00 m) as an upper bound on the pelvis position.
- **One Chromium console message:** a 404 for a resource that Playwright's response listener never saw, most likely
  the automatic `/favicon.ico` request. There were no page, shader or WebGL errors.

## 12. Decisions for sign-off (STAGE-D1–STAGE-D8)

| # | Decision | Recommendation (measured basis) |
| --- | --- | --- |
| **STAGE-D1** | Preset keying | Key the match preset by **`arena.stage`**, not by arena id. All 10 bundled arenas and any user arena on these stages then get a preset. Share the B2 ring groups, `MATCH_STEPS`, cameras and lighting D across stages; only `environment` (and `orbit.radius`) differ. **Also validate the parts:** the arena's floor and barricade must be the ones the stage lists, because the environment is derived from them; either listed outer is fine. Otherwise return no preset, which matches today's "no approved match arena preset" error. A hand-edited mismatch loads in `loadArena` (§9) and would otherwise be mis-wrapped |
| **STAGE-D2** | `royal_rumble` transform | `environment` **position (−0.061583, −0.130252, 0.206667), scaling 0.833333, identity rotation**, the centred rule. Floor y +0.0003 mm; ring-hole edges, side walls and table front 0.0 cm; the ringside fixture's soles sit on the GLB floor exactly as in RAW. Reject RAW's B2 rule applied verbatim (k 0.823762; up to −26.5 cm) and the uncentred uniform wrapper (±6.2 cm sides, ±20.7 cm entrance and table) |
| **STAGE-D3** | `monday_nitro` transform and outers | `environment` = the approved B2 environment **(0, −0.187502, 0), 0.833333**: same floor and barricade as RAW. `nitro_outer.glb` and `arena_outer.glb` **share** it with no per-part transform: identical roots, materials and shared vertices; `nitro_outer` only removes 36 crowd triangles behind the set, which occlude no hero sample. Keep the Nitro stage under the shared wrapper (floor −0.1875 m on the bowl floor, beyond the sim aisle end) |
| **STAGE-D4** | Ceiling group and billboards | Add a **stage-invariant `ceiling` group equal to RAW's environment**. It is identical for RAW and Nitro; for Royal Rumble it avoids a (−6.16, +20.67) cm truss and beam offset and a 5.7 cm rise. Parent each detached billboard to the group of the load it came from (stage cards → `environment`, ceiling glows → `ceiling`): measured drift ≤ 7.95 × 10⁻⁷ m, upright, glow layer intact |
| **STAGE-D5** | Cameras and lighting | Keep `default`, `stageWide`, `highAngle`, fov 0.8, `minZ` 0.1 and **split lighting D unchanged for every stage**. Wrestler luma under D is 94.0 / 94.2 / 94.0; nothing clips or occludes at the base radii. **Royal Rumble `orbit.radius` = [4, 24.3]:** at 25 the `stageWide` camera sits behind the RR crowd, hidden only by the near plane. Optional, not required: per-stage `stageWide` target y **2.38 (RR) / 2.67 (Nitro)** to clear the logo and banner tops, which are 4.4 / 7.5 px cut today |
| **STAGE-D6** | Custom user arenas | Supported by strict `loadArena` once the match scene receives the **`acquireImageUrls(...).resolve`** resolver instead of the bundled `resolveAsset`. Verified: `user-image:<sha256>` refs (including ceiling banners), all colour controls, omitted `mat_ceiling_banners`, `monday_nitro` + `arena_outer` or `nitro_outer`, and every editor slot's materials in every stage. Strict failures stay fail-fast and named: missing image bytes, an invalid or named colour, a RAW-only material |
| **STAGE-D7** | `budokan` (hidden) policy | `hidden` stays a **menu** concern. `budokan` strict-loads like every RAW arena (raw_is_war stage, blue mats and posts), so the stage-keyed preset applies automatically when it is requested by id. Keep it out of pickers (`availableArenas()` already excludes hidden arenas unless `includeHidden`) and add no match-specific special case |
| **STAGE-D8** | Authored-geometry gaps (no sim or GLB change) | Document and log asset follow-ups, as RAW's D7 did. **Royal Rumble:** the entrance is 7.17 m wide with no aisle barricade, so the sim aisle walls ±1.40 sit **140 cm inside** the brick walls; the sim entrance wall is invisible for 1.40 < x < 2.98; `brick_wall_6` intrudes 6.8 cm into the sim aisle; the walkway sits **10.9 cm below** the sim floor along the whole aisle; the barricade stands **18.75 cm above** the sim band; the far wall is **−160 cm** from the sim far wall; the far stands are about 2.3 m nearer the ring in the match frame, hence the radius cap. **Nitro = RAW:** far wall −163.8 cm; entrance +3.8…+4.0 cm; aisle-end floor 7.80 vs 8.00; the stage floor is 18.75 cm below the sim floor but beyond reach. The unreferenced `monday_nitro.glb` and `ceiling_trusses.glb` stay as they are |
