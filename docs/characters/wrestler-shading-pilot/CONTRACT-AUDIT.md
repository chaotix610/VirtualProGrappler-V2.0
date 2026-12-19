# Stage 1 Contract Audit & Babylon/GLB Verification Spec (Wrestler Visual Polish)

> **Scope:** Read-only contract audit, 23-wrestler + CAW baseline inventory (`baseline_23_inventory.json`), Babylon.js 9.30 rendering/lighting analysis, and deterministic verifier (`verify_wrestler_glb.mjs`) gating Stage 1 pilots and the Stage 2 23-wrestler batch export. No runtime source, test, or asset files were modified in Stage 1.

---

## 1. Executive Summary & Key Empirical Findings

Four empirical discoveries from binary inspection of all 23 roster GLBs, 10 CAW creator mesh GLBs, and Babylon.js 9.30 `NullEngine` material/lighting inspection directly shape the Stage 1–2 pipeline:

1. **The roster GLBs (and CAW creator meshes) are NOT per-triangle flat-shaded.**
   - Across all 23 roster GLBs, **99.70%–99.76% of triangles already have smooth interpolated vertex normals** (`flatTrianglePct: 0.24%–0.30%`), and **70.27%–86.77%** of vertices are indexed and reused across multiple triangles.
   - Within every individual primitive across all 23 models, **`withinPrimDivergentNormals === 0`**: every duplicate position within a primitive is a UV-seam split whose coincident vertices carry **identical** smooth normals.
   - **True root causes of the "blocky and flat" appearance:**
     1. **Ultra-low-poly silhouette (`672–826` triangles, `346–434` unique 3D positions per entire wrestler)** — coarse 6–8 sided N64 limb/torso prisms.
     2. **Over-smoothed sharp corners + coarse N64 normals + cross-primitive seams** — on `steve_austin.glb`, **201 interior edges have dihedral angles ≥ 60° (87 ≥ 80°)** and **198 of those 201 (98.5%) are smoothed over with a single shared normal**, producing muddy/pillowy Gouraud gradients across 90° creases (boot soles, wrist cuffs, jaw/cranium, shoulder caps). Authored normals also deviate substantially from true area-weighted face averages (`p50 = 6.38°`, `p90 = 24.87°`, `max = 50.77°` on `steve_austin`; `max = 85.97°` on `aki_man`), and cross-primitive boundaries have **16–98 coincident clusters with divergent normals** (up to `170.82°` on `aki_man`, `58.12°` on `cactus_jack`).
     3. **Matte PBR + point-sampled textures + no IBL/rim light in Babylon.js 9.30** — all 23 GLBs omit `roughnessFactor` (glTF 2.0 default **`roughness = 1.0`**) with `metallicFactor = 0`, use **`GL_NEAREST` / `GL_NEAREST_MIPMAP_NEAREST`** texture samplers (`magFilter: 9728, minFilter: 9984`), and render in scenes with `scene.environmentTexture = null`, `toneMappingEnabled = false`, a single front-3/4 `DirectionalLight`, and a high `HemisphericLight` ground lift (`groundColor = 0.35`, `intensity = 0.55`).

2. **Beveling vs. pinned combat hit-radii contract (CRITICAL).**
   - `numericHitRadii` derives gameplay strike hit radii directly from each bone's bind-pose horizontal X/Z vertex extents (`0.5 * k * max(xSpan, zSpan) * factor`, with `k = 2.6` on Pelvis and `3.0` on Forearms).
   - Convex beveling cuts *inward* on outer corners: shaving even `0.2 cm` off both sides of the pelvis shifts the Pelvis hit radius by `0.5 * 2.6 * 0.4 = 0.52 cm`.
   - Three unit suites pin exact radii: `tests/combat/hitRadii.test.ts` (`toBeCloseTo(..., 4)`), `tests/combat/rigAudit.test.ts` (`toBeCloseTo(..., 4)` and bind-pose `dimensions` to `8` decimal places), and `tests/combat/singlesRoster.test.ts` (`toFixed(2)` for **all 23 wrestlers' pelvis & head**).
   - **Implication:** Normal recalculation + weighted normals + hard-edge splitting produce **0.000000 cm** hit-radii drift. Any beveling must either preserve extremal per-bone X/Z/Y silhouette vertices (or restrict bevels to interior creases) *or* be explicitly approved with synchronized test updates if gameplay radii move by more than `0.005 cm`.

3. **Mesh-graft export strategy strongly recommended for Stage 2.**
   - Mesh geometry + skinning is only **39–43 KB (~0.7%)** of each 4.1–6.5 MB GLB; the remaining **99.3%** is the 119 embedded animations (`3.4–5.3 MB` across JSON + BIN) and embedded PNGs (`0.6–2.3 MB`).
   - Direct Blender glTF re-export risks reordering nodes, altering `inverseBindMatrices` precision, re-encoding PNGs, changing samplers, or dropping/mutating any of the `6,902` animation channels — which would break `tests/combat/hitRadii.test.ts` lines 239–250 (exact `aki_man` vs `steve_austin` node/skin/IBM/animation/sampler parity) and `rigAudit.test.ts`.
   - Grafting only the modified mesh primitives back onto each original GLB (the same proven pattern used by `tools/rebuild-character-on-austin-rig.mjs`) keeps roots, 19 bones, IBMs, 119 animations, samplers, and embedded PNG bytes **bit-identical** while shipping the new smoothed/beveled geometry cleanly.

4. **Special assets to protect:**
   - **`assets/characters/models/aki_man.glb`**: Material `20` (`"Hidden Neck quad"`, primitive `20`) is a 4-vertex, 2-triangle invisible UV-less quad (`baseColorFactor: [1,1,1,0]`, `alphaMode: "MASK"`) that supplies AKI Man's `5.0 cm` Neck hit radius and `21`-primitive count. Blender MUST NOT delete or merge it.
   - **`assets/characters/models/legacy/aki_man_2x.glb`**: Historical regression evidence per **CHAR-D5**. Pinned by SHA-256 (`5ebd18f227fba1ce360451274f2887f5bd7e8ff228014412c710bbeeb8120be3`) in `rigAudit.test.ts`; MUST remain completely untouched.

---

## 2. Baseline 23-Wrestler Inventory Summary

Full per-model JSON (including all 19 normalized/raw hit radii, bind-pose dimensions, image resolutions, normal stats, and SHA-256 hashes) is recorded in [`baseline_23_inventory.json`](./baseline_23_inventory.json).

### Aggregate Roster Facts (23 models, excluding `legacy/aki_man_2x.glb`)
- **Total size:** `140,290,604 B` (`133.79 MiB`), range `4,115,648 B` (`aki_man`) to `6,492,536 B` (`cactus_jack`).
- **Generators:** 21 models by `VPG Engine character export (WWF No Mercy data read with AKI Anvil)`, 1 (`steve_austin`) by `Khronos glTF Blender I/O v5.0.21`, 1 (`aki_man`) by `VPG character rebuild on the Steve Austin rig (tools/rebuild-character-on-austin-rig.mjs)`.
- **Rig & Animations:** 23/23 have exact root names `[rootName, "root_motion"]`, root scale `0.010966712608933449`, root rotation `[0, 1, 0, 6.123234262925839e-17]`, 19 bones in catalog hierarchy matching `wrestlerRest`, **100% rigid single-bone skinning**, and exactly **119 embedded animations** (`6,902` channels / `6,902` samplers).
- **Geometry:** `1` mesh node per file, `13–24` primitives, `656–747` vertices, `672–826` triangles, `346–434` unique global positions, `0` non-unit or NaN normals, `0.24%–0.30%` flat triangles (`99.70%–99.76%` smooth), `0` within-primitive divergent normal clusters, `16–98` cross-primitive divergent normal clusters.
- **Materials & Samplers:** All visible materials have `metallicFactor: 0`, `roughnessFactor` omitted (= `1.0`), `doubleSided: true`, `alphaMode: "MASK"`, `alphaCutoff: 0.05000000074505806`, zero normal/occlusion/emissive/metallicRoughness textures. Every model uses a single sampler: `[{"magFilter": 9728, "minFilter": 9984}]` (`NEAREST` / `NEAREST_MIPMAP_NEAREST`). Only `aki_man` material `20` (`Hidden Neck quad`) differs (`baseColorFactor: [1,1,1,0]`, no texture, no `TEXCOORD_0`, `doubleSided: false`, omitted `metallicFactor` = `1.0`).

### Per-Model Baseline Table

| Model ID | Bytes | Prims | Mats / Tex | Verts | Tris | Unique Pos | Flat % | Cross-Prim Norm Div | Img KB | Anim KB | Pelvis / Head Radii (cm) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `aki_man` | 4,115,648 | 21 | 21 / 20 | 656 | 672 | 346 | 0.30% | 98 | 593 | 1,989 | 41.60 / 18.75 |
| `al_snow` | 6,305,380 | 23 | 23 / 23 | 698 | 790 | 408 | 0.25% | 19 | 919 | 2,636 | 41.60 / 18.75 |
| `albert` | 5,959,188 | 23 | 23 / 23 | 699 | 794 | 420 | 0.25% | 16 | 582 | 2,636 | 46.80 / 18.00 |
| `andre_the_giant` | 6,167,292 | 23 | 23 / 23 | 701 | 798 | 412 | 0.25% | 17 | 784 | 2,636 | 50.70 / 18.00 |
| `big_boss_man` | 6,069,376 | 23 | 23 / 23 | 733 | 826 | 426 | 0.24% | 40 | 687 | 2,636 | 46.80 / 17.25 |
| `bradshaw` | 6,191,148 | 23 | 23 / 23 | 705 | 802 | 424 | 0.25% | 28 | 808 | 2,636 | 46.80 / 18.75 |
| `british_bulldog` | 6,185,492 | 23 | 23 / 23 | 698 | 790 | 408 | 0.25% | 19 | 802 | 2,636 | 41.60 / 17.25 |
| `buh_buh_ray_dudley` | 6,245,120 | 24 | 24 / 24 | 727 | 818 | 434 | 0.24% | 17 | 857 | 2,636 | 57.20 / 17.25 |
| `bull_buchanan` | 6,042,548 | 23 | 23 / 23 | 723 | 810 | 418 | 0.25% | 27 | 662 | 2,636 | 41.60 / 18.00 |
| `cactus_jack` | 6,492,536 | 24 | 24 / 24 | 747 | 822 | 432 | 0.24% | 26 | 1,098 | 2,636 | 66.30 / 18.75 |
| `chris_benoit` | 6,268,264 | 23 | 23 / 23 | 698 | 790 | 408 | 0.25% | 19 | 883 | 2,636 | 41.60 / 17.25 |
| `chris_jericho` | 6,249,820 | 23 | 23 / 23 | 698 | 790 | 408 | 0.25% | 17 | 865 | 2,636 | 41.60 / 18.75 |
| `christian` | 6,334,968 | 23 | 23 / 23 | 697 | 790 | 408 | 0.25% | 19 | 948 | 2,636 | 41.60 / 18.75 |
| `chyna` | 6,300,272 | 23 | 23 / 23 | 703 | 808 | 427 | 0.25% | 17 | 914 | 2,636 | 32.50 / 17.25 |
| `crash` | 6,179,864 | 23 | 23 / 23 | 699 | 794 | 410 | 0.25% | 19 | 797 | 2,636 | 41.60 / 17.25 |
| `d_lo_brown` | 6,008,296 | 23 | 23 / 23 | 700 | 794 | 410 | 0.25% | 17 | 630 | 2,636 | 41.60 / 17.25 |
| `d_von_dudley` | 6,167,072 | 23 | 23 / 23 | 708 | 806 | 416 | 0.25% | 30 | 784 | 2,636 | 41.60 / 17.25 |
| `dean_malenko` | 6,131,312 | 23 | 23 / 23 | 698 | 790 | 408 | 0.25% | 19 | 750 | 2,636 | 41.60 / 17.25 |
| `eddie_guerrero` | 6,252,752 | 23 | 23 / 23 | 697 | 790 | 408 | 0.25% | 27 | 868 | 2,636 | 41.60 / 18.75 |
| `edge` | 6,304,468 | 23 | 23 / 23 | 697 | 790 | 408 | 0.25% | 19 | 918 | 2,636 | 41.60 / 18.75 |
| `essa_rios` | 6,272,724 | 23 | 23 / 23 | 697 | 790 | 408 | 0.25% | 19 | 887 | 2,636 | 41.60 / 18.75 |
| `faarooq` | 6,183,028 | 23 | 23 / 23 | 707 | 806 | 426 | 0.25% | 28 | 799 | 2,636 | 41.60 / 17.25 |
| `steve_austin` | 5,864,036 | 13 | 13 / 13 | 708 | 790 | 408 | 0.25% | 17 | 2,307 | 1,989 | 41.60 / 17.25 |
| *`legacy/aki_man_2x` (DO NOT EDIT)* | *94,792* | *20* | *20 / 20* | *652* | *670* | *344* | *0.00%* | *98* | *25* | *0* | *41.60 / 18.75* |

---

## 3. CAW Creator Meshes Comparison (`assets/characters/creator/meshes/`)

There are **546 GLB files** across 5 subdirectories (`bodies/`, `heads/`, `hats/`, `extras/`, `swaps/`). We sampled 10 representative GLBs spanning body sets, male/female heads, hats, hair/gear extras, upper-body gear, boots, gloves, and entrance attire:

| Category | Sample File | Nodes | Verts | Tris | Unique Pos | Reuse % | Flat % | Within-Prim Div Normals | UV Range (N64 Texels) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Body (standard) | `bodies/set-00.glb` | 20 | 609 | 669 | 349 | 84.89% | 0.00% | 0 | U: 0.27..63.27, V: 0.27..63.27 |
| Body (heavy) | `bodies/set-06.glb` | 20 | 627 | 703 | 367 | 85.96% | 0.00% | 0 | U: 0.27..63.27, V: 0.27..63.27 |
| Head (male) | `heads/male-s0-h00.glb` | 2 | 84 | 119 | 66 | 95.24% | 0.00% | 0 | U: 0.27..31.27, V: 2.27..63.27 |
| Head (female) | `heads/female-s7-h22.glb` | 2 | 82 | 111 | 63 | 90.24% | 0.00% | 0 | U: 0.27..31.27, V: 0.27..62.27 |
| Hat / Headgear | `hats/hat-0-1-0.glb` | 3 | 86 | 119 | 66 | 97.67% | 0.00% | 0 | U: 0.27..49.27, V: 0.27..62.27 |
| Extra (hair/gear) | `extras/extras-g1-set0.glb` | 1 | 18 | 10 | 12 | 55.56% | 0.00% | 0 | U: 1.27..28.27, V: 3.27..58.27 |
| Swap (upper) | `swaps/upper-k10-set0.glb` | 8 | 229 | 271 | 155 | 88.65% | 0.00% | 0 | U: 0.27..63.27, V: 0.27..63.27 |
| Swap (boots) | `swaps/boots-k1-column0.glb` | 2 | 98 | 90 | 52 | 82.65% | 0.00% | 0 | U: 0.27..63.27, V: 0.27..31.27 |
| Swap (gloves) | `swaps/gloves-k7-column0.glb` | 4 | 152 | 120 | 72 | 67.11% | 0.00% | 0 | U: 0.27..31.27, V: 0.27..15.27 |
| Swap (entrance) | `swaps/entrance-k1-set0.glb` | 14 | 424 | 513 | 270 | 87.97% | 0.00% | 0 | U: 0.27..63.27, V: 0.27..63.27 |

### Key Architectural Differences vs. the 23 Roster GLBs
1. **Same normal pattern:** Like the 23 roster models, CAW creator meshes are **already 100% smooth-shaded (`flatTrianglePct = 0.00%`, `withinPrimDivergentNormals = 0`)** with ultra-low N64 polygon density (`~669–703` body tris + `~111–119` head tris).
2. **Unskinned, material-less part libraries:** Creator GLBs contain **0 skins, 0 animations, 0 materials, and 0 textures**. Each node is an untransformed mesh in AKI units with UVs stored in logical N64 texel coordinates (`0..64`, normalized by `CharacterComposer.ts` via `2 + uv / tileDim`).
3. **CRITICAL VERTEX-ORDER SEAM CONSTRAINT (`src/data/characters/akiRig.ts` L104–L110):**
   `skinModularMeshToAki` assigns vertex bone indices **strictly by vertex index order** using `manifest.json`'s packed `influence` byte:
   ```ts
   const first = influence >> 4;
   const second = influence & 15;
   const joint = index < first ? runs[0] : index < first + second ? runs[1] : partBone;
   ```
   Any beveling, subdivision, or hard-edge vertex splitting on creator GLBs would alter vertex indices/counts and silently corrupt seam bone assignments unless `manifest.json` `influence` metadata is recomputed or replaced with explicit `JOINTS_0` attributes.
4. **Different preview & export materials:**
   - In the Character Creator preview (`AkiCharacterRig.ts`), parts render with Babylon `StandardMaterial` (`specularColor = (0.08, 0.08, 0.08)`, `twoSidedLighting = true`, `BILINEAR_SAMPLINGMODE`).
   - When compiled to a combat GLB via `buildAkiCharacterGlb` (`src/data/characters/akiGlbExport.ts`), parts export with `roughnessFactor: 0.9`, `metallicFactor: 0`, `magFilter: 9729 / minFilter: 9729` (`LINEAR`), and `rootScale: 0.01` with identity rest rotations.
5. **Follow-up recommendation:** **Do NOT bundle CAW creator meshes into the Stage 2 roster batch.** Because there are 546 files and vertex-order seam skinning requires a custom topology-preserving or seam-aware exporter (plus manifest updates), handle CAW visual polish in a separate follow-up pass. Note that a *normal-only* weighted/smoothed pass that keeps vertex order 1:1 would be safe for CAW meshes without touching `manifest.json`, whereas beveling/edge-splitting requires updating `CharacterComposer` / `akiRig.ts` to read explicit seam bone tags.

---

## 4. Hard Contract Invariants (Runtime & Test Suite)

### 4.1 `src/data/combat/hitRadii.ts`
- **Binary layout:** Valid glTF 2.0 GLB with embedded JSON + BIN chunks; single embedded buffer (`buffer === 0`), non-sparse accessors, finite components (`POSITION` VEC3, `JOINTS_0` VEC4, `WEIGHTS_0` VEC4, `inverseBindMatrices` MAT4).
- **Single skinned pelvis & top-level root:** Exactly one pelvis joint node referenced by skinned meshes; its parent must be a top-level scene root node (no parent of its own).
- **Root transform criteria (`rootScaleAndYaw`):** Yaw-only unit quaternion (`|rx| <= 1e-6`, `|rz| <= 1e-6`, `|len - 1| <= 1e-6`) and positive uniform scale (`sx > 0`, `|sx - sy| <= 1e-9`, `|sx - sz| <= 1e-9`).
- **100% rigid skin weights:** Every skinned vertex must have non-negative weights, **exactly 1** non-zero weight slot, and `|weight - 1| <= 1e-6`. Any blended weight throws `"Blended skin weights need a separately approved hit-bounds rule"`.
- **Known bones:** Every skin joint must map to one of the 19 `jointNames` or `modelBoneNames`.

### 4.2 `src/renderer/CombatCharacterRig.ts` & `src/renderer/CombatCharacterViews.ts`
- **Right-handed scene requirement:** `loadCharacterContainer` requires `scene.useRightHandedSystem === true`, loads with `GLTFLoaderAnimationStartMode.NONE`, and strips/disposes all embedded `animationGroups`.
- **Skeleton & joints (`CombatCharacterRig.instantiate`):**
  - `entries.skeletons.length === 1`.
  - Exactly 19 active bones (`bone.getIndex() >= 0`) uniquely mapped by `modelBoneNames` / `jointNames` to 19 distinct linked `TransformNode`s.
  - Parent hierarchy must match `jointParents` exactly (`node.parent === this.joints[parent]`).
  - `pelvis.parent` must be a `TransformNode` whose parent is Babylon's `"__root__"` loader root.
  - Root transform criteria identical to `hitRadii.ts` (`|rx|, |rz| <= 1e-6`, positive uniform scale within `1e-9`).
- **Skinned primitives:** `loaderRoot.getChildMeshes()` must contain ≥ 1 `Mesh` with `mesh.skeleton === skeleton && mesh.getTotalVertices() > 0`.
- **Per-slot isolation (`CombatCharacterViews`):** `instantiateModelsToScene(name => name, false, { doNotInstantiate: true, predicate: entry => !(entry instanceof AnimationGroup) })` creates independent skeletons and joints for mirror matches from a single shared `AssetContainer`.

### 4.3 Test Suite Impact Matrix

| Test File | Assertions That MUST Stay Unchanged (Hard Contract) | Assertions Affected by GLB Geometry/Material Changes |
| --- | --- | --- |
| `tests/combat/rigAudit.test.ts` | - 23-file inventory IDs & `rootName` (`[rootName, "root_motion"]`)<br>- Root TRS (`translation=[0,0,0]`, `scale=0.010966712608933449`, `rotation=[0,1,0,6.123234262925839e-17]`)<br>- `wrestlerRest` rest pose on `[0, 11, 18, 6, 13]`<br>- `skins.length === 1`, 19 bones, catalog hierarchy, 1 skinned mesh node, `JOINTS_0`/`WEIGHTS_0` only, `bind.rigid === true`<br>- `textures.length`, `materials.length`, `animations.length === 119`<br>- `legacy/aki_man_2x.glb` exact bytes, SHA-256, dims (CHAR-D5)<br>- `normalized[3] ≈ 5` (Neck), `chyna` min (`32.5`) & `cactus_jack` max (`66.3`) pelvis extrema | - **Controlled updates required in Stage 2** inside `inventory` table (L41–L65): `bytes` (col 2), `vertices` (col 5), and — *only if bevels alter outer extents* — `minY/maxY/height/xSpan/zSpan` (cols 6–10, currently `toBeCloseTo(..., 8)`)<br>- If bevels shift pelvis radii by `> 0.00005 cm`, L344–L349 (`toBeCloseTo(..., 4)`) would also fail unless outer extrema are preserved |
| `tests/combat/hitRadii.test.ts` | - Rigid-only enforcement & root validation<br>- `aki_man` vs `steve_austin` parity (L238–L251): identical `nodes` (except names at indices 19 & 20: `"akiman_mesh"`, `"akiman"`, mesh `"AkiMan"`), identical `skins[0].joints`, **byte-identical `inverseBindMatrices`**, identical `119` animation names, identical `samplers`, clean `generator` text<br>- `legacy/aki_man_2x.glb` parity against `aki_man.glb` (L115: all 18 non-Neck joints `toBeCloseTo(aki[joint], 3)`) | - L106–L118 pin exact normalized radii (`aki[0]=41.6`, `austin[0]=41.6`, `aki[3]=5`, `austin[3]=5`, `aki[4]=18.75`, `austin[4]=17.25`, joints 6/8/10 to `4` decimals) and raw `aki[0]=45.62153`, `aki[3]=5.48336`. **Preserving extremal vertices keeps all of these 100% green without touching tests!** |
| `tests/combat/singlesRoster.test.ts` *(extra catch)* | - 23-wrestler registry IDs, model paths, startup clip union, `models.counts.reads === 23` | - L38–L62 & L184 pin `[pelvis.toFixed(2), head.toFixed(2)]` for **all 23 wrestlers** (exact to `0.005 cm`). Must stay unchanged if bevels preserve extremal vertices, or requires explicit review/update if hit radii change |
| `tests/combat/skinnedRetarget.test.ts` *(extra catch)* | - `a.meshes.length === (steve_austin ? 13 : 21)` (L144)<br>- 38 unique joints across 2 clones, `animationGroupCount === 0`, `maxAlignment <= 0.001 m` | - None if primitive counts (`13` / `21`) and rig remain unchanged |
| `tests/renderer/renderBlend.test.ts` | - Form L blend math, root/yaw/fixed-bone exactness, CPU-skinned vertex step reduction (`peakBlendedMeshStep < peakRefMeshStep * 0.6`), overlays from `Body.pose` | - None (vertex-count agnostic; automatically tests CPU skinning on new vertex counts!) |
| `tests/renderer/matchArenaScene.test.ts` | - B2 arena alignment, shared container / independent slot rigs, joint accuracy `< 0.001` game units, split lighting assertions (`arena-fill: 1`, `wrestler-fill: 0.55`, `wrestler-key: 1.6`, direction `[0.35, -0.8, 0.6]`, `lightingPreset: "D"`) | - **Note:** L212–L217 assert exact `data.lights` tuple `[ambient, fill, key]` and intensities/direction. Adding a 4th light or changing Preset D intensities in `MatchArenaScene` requires updating L212–L217 |
| `tests/renderer/singlesArena.test.ts` | - All 10 bundled arenas load with `strictSkins: true`, mirror matches instantiate independent rigs, `lighting: { id: "D" }` | - None for GLB-only changes |
| `tests/characters/akiRig.test.ts` | - Native AKI layout, seam vertex-order rigid skinning, 4x HD tile composition, `compileModularCharacterGlb` combat radii & Form L parity | - None for Stage 1–2 roster GLB changes (only affected if CAW creator meshes or `akiGlbExport.ts` are modified later) |

---

## 5. Babylon.js 9.30 Rendering, Material & Lighting Audit

### 5.1 Current Scene-by-Scene Lighting & Material Matrix (Verified in Babylon 9.30 RH `NullEngine`)

| Scene / File | Camera Pos (RH World) & Forward | Material Class & Key Props | Texture Sampling | Key Light (`DirectionalLight`) | Fill Light (`HemisphericLight`) | IBL (`environmentTexture`) & Tone Mapping |
| --- | --- | --- | --- | --- | --- | --- |
| **`MatchArenaScene.ts`** + `matchArenaPresets.ts` (Preset D) | Default: `(0, 5.37, -8.90)` looking `+Z` `(0, -0.33, +0.95)` | `PBRMaterial` (glTF): `roughness=1.0`, `metallic=0`, `twoSidedLighting=true`, `alphaMode=MASK (0.05)` | Mode `4` (`NEAREST_NEAREST_MIPNEAREST`, aniso 4) from GLB sampler `9728/9984` | `wrestler-key`: dir `[0.35, -0.8, +0.6]`, intensity **`1.6`** (front-left 3/4 from camera side) | `wrestler-fill`: dir `(0, 1, 0)`, intensity **`0.55`**, `groundColor=[0.35, 0.35, 0.35]` (fill/key ratio **34%**) | `environmentTexture = null`<br>`toneMappingEnabled = false`, `exposure = 1`, `contrast = 1` |
| **`CombatDebugScene.ts`** | `(0, 5.50, +7.33)` looking `-Z` `(0, -0.51, -0.86)` | `PBRMaterial` (glTF): same as above | Mode `4` (`NEAREST_NEAREST_MIPNEAREST`) | `combat-key`: dir `[0.35, -0.8, -0.6]`, intensity **`1.6`** | `combat-fill`: dir `(0, 1, 0)`, intensity **`0.55`**, `groundColor=[0.35, 0.35, 0.35]` | `environmentTexture = null`<br>default image processing |
| **`rosterPreviewScene.ts`** | `(0, 1.63, +3.54)` looking `-Z` `(0, -0.19, -0.98)` (wrestler faces `+Z`) | `PBRMaterial` (glTF): same as above (`textureFloatRender=false` forces RGBD BRDF) | Mode `4` (`NEAREST_NEAREST_MIPNEAREST`) | `roster-preview-key`: dir `[-0.35, -0.8, -0.6]`, intensity **`1.4`** (front-right 3/4) | `roster-preview-fill`: dir `(0, 1, 0)`, intensity **`0.75`**, `groundColor=[0.30, 0.30, 0.32]` (fill/key ratio **54%**) | `environmentTexture = null`<br>default image processing |
| **`CharacterStage.ts`** + `AkiCharacterRig.ts` (CAW Preview) | Front: `(0, 1.29, +3.52)` looking `-Z` `(0, -0.12, -0.99)` | `StandardMaterial`: `specularColor=(0.08, 0.08, 0.08)`, `twoSidedLighting=true`, `alphaCutOff=0.5` | Mode `2` (`BILINEAR_SAMPLINGMODE`) | `creator-key`: dir `[0.4, -1.15, -0.8]`, intensity **`1.25`** | `creator-fill`: dir `(0, 1, 0)`, intensity **`0.85`**, `groundColor=(0.28, 0.20, 0.36)` | N/A (`StandardMaterial` Phong/Blinn specular) |

### 5.2 Why Renderer & Material Settings Contribute Significantly to the "Flat" Look
1. **`roughness = 1.0` + `environmentTexture = null` eliminates all specular modeling:**
   - In Babylon.js 9.30 `PBRMaterial`, setting `roughness = 1.0` (the glTF 2.0 default when `roughnessFactor` is omitted from all 23 roster GLBs) turns the GGX specular term into an ultra-wide, near-zero-amplitude lobe. Combined with `environmentTexture = null` (no Fresnel/grazing rim reflections at all), wrestlers render as **pure chalky Lambertian diffuse**.
   - Even with clean bevels and smooth normals, a pure `roughness = 1.0` surface cannot catch subtle edge highlights on beveled shoulders, brow ridges, leather boots, or muscle contours!
2. **High fill-to-key ratio & front-aligned key light flatten form contrast:**
   - In `rosterPreviewScene.ts` (where wrestlers are viewed closest up!), `fill = 0.75` vs `key = 1.4` (54% fill ratio) plus `groundColor = 0.30` washes out shadow cavities under the jaw, pectorals, arms, and knees.
   - In `MatchArenaScene.ts`, the key light (`[0.35, -0.8, +0.6]`) shines almost along the camera's view vector (`[0, -0.33, +0.95]`, angle ~36° from camera axis). With no rim/back light and neutral grey `groundColor = [0.35, 0.35, 0.35]`, silhouettes blend into the dark arena backdrop and cylindrical limbs show weak core shadows.
3. **`GL_NEAREST` / `NEAREST_MIPMAP_NEAREST` texture filtering:**
   - Every roster GLB explicitly sets `samplers: [{ magFilter: 9728, minFilter: 9984 }]`. Although textures are already upscaled (`256×512`–`1024×512`), `NEAREST_MIPMAP_NEAREST` causes crisp aliasing and mip-level popping during camera zoom/motion compared to trilinear (`LINEAR_MIPMAP_LINEAR`, `9987`) + `LINEAR` (`9729`). (Note: `hitRadii.test.ts` L249 asserts `aki.json.samplers === austin.json.samplers`, so any sampler change must be applied consistently across both or overridden in Babylon at load time.)

### 5.3 What Improves from GLB Normals + Bevels Alone vs. Optional Lightweight Tweaks

| Improvement Area | GLB Geometry + Normals Alone | Optional Lightweight Material / Renderer Tweaks |
| --- | --- | --- |
| **Polygonal silhouette kinks (arms, shoulders, boots, jaw)** | **High impact** from subtle bevels / chamfered limb creases (adds silhouette facets & clean highlight strips). | None — geometry-only. |
| **Muddy Gouraud shading across ≥ 60° corners & cross-primitive seams** | **High impact** from recalculated area/face-weighted smooth normals + sharp-edge preservation (`~55°–65°` auto-smooth / hard-edge split) + welded/transferred cross-primitive boundary normals. | None — normal-only. |
| **Chalky / matte "flat" surface appearance (no edge catchlights)** | **Low–medium impact** at `roughness = 1.0`: bevels smooth the diffuse terminator, but cannot show specular rim/bevel catchlights! | **High impact (zero geometry risk):** Lower `PBRMaterial.roughness` from `1.0` to **`0.72–0.80`** (either in GLB `roughnessFactor` or in `CombatCharacterRig.ts` post-load — wait: setting it in `CombatCharacterRig.ts` keeps GLBs strict & lets you tune globally without re-exporting 23 GLBs!). |
| **Form separation & shadow depth in `MatchArenaScene` & `rosterPreviewScene`** | **Low impact** alone. | **Medium–high impact:** Add a subtle cool back/rim `DirectionalLight` (e.g., intensity `0.45–0.65` opposite camera) to `rosterPreviewScene.ts` (no test asserts its light count!) and optionally slightly lower `wrestler-fill` groundColor / add rim in `MatchArenaScene` (requires updating `matchArenaScene.test.ts` L212–L217). |
| **Texture shimmer / stair-stepping in close-ups** | None. | **Low–medium impact:** Switch sampler or Babylon `updateSamplingMode(Texture.TRILINEAR_SAMPLINGMODE)` on loaded wrestler albedo textures (keep `anisotropicFilteringLevel = 4`). |

**Recommendation for Stage 1 Pilot Evaluation:** Evaluate Claude's Stage 1 pilot GLBs first under the **unmodified** Babylon renderer (so geometry/normal gains are measured honestly), and run a quick A/B visual comparison with `roughness = 0.78` + subtle rim light in `rosterPreviewScene` to decide whether a lightweight Stage 3 renderer polish PR is warranted.

---

## 6. Reusable Contract Verifier (`verify_wrestler_glb.mjs`)

[`verify_wrestler_glb.mjs`](./verify_wrestler_glb.mjs) is a zero-extra-dependency Node ESM script that imports the **real production TypeScript modules** (`src/data/combat/hitRadii.ts`, `src/renderer/CombatCharacterRig.ts`, `src/data/combat/animations.ts`, `src/data/combat/clips.ts`, `src/game/combat/animation.ts`, `src/game/combat/body.ts`) via Vite's built-in SSR loader alongside `@babylonjs/core` `9.30.0` `NullEngine` and `@babylonjs/loaders/glTF`.

### Checks Performed (8 Gates)
1. **`1_glb_binary_validity`**: Strict glTF 2.0 binary header, 4-byte chunk alignment, single embedded BIN buffer, bufferView bounds, and exact byte-size delta.
2. **`2_rig_roots_bones_ibm`**: Exact root names (`[rootName, "root_motion"]`), root scale (`0.010966712608933449`), yaw-only root rotation (`[0, 1, 0, ~0]`), 19 bones in exact order & catalog parent hierarchy, all-19-bone rest-pose TRS delta, and inverse-bind matrix delta + byte-exactness.
3. **`3_animations_119`**: Exact `119` animations, identical names in order, and per-animation channel/sampler count parity (`6,902` channels / `6,902` samplers).
4. **`4_materials_textures_images`**: Material/texture/image counts, `alphaMode` & `doubleSided` invariance, PBR factor diff detection, sampler parity, and per-image SHA-256 embedded byte parity (optional `--allow-image-reencode`, `--allow-sampler-change`, `--allow-material-prop-change`).
5. **`5_rigid_skin_weights`**: Direct per-vertex rigid-weight inspection + real `numericHitRadii(buf, { rootScale: 0.01 })` execution with zero blended-weight errors.
6. **`6_hit_radii_and_bind_bounds`**: Exact per-joint `numericHitRadii` deltas (all 19 bones, max abs cm & relative %) and bind-pose `[minY, maxY, height, xSpan, zSpan]` deltas in metres (configurable `--max-radii-delta-cm`, `--max-dim-delta-m`).
7. **`7_geometry_normals_uvs`**: Mesh/primitive count parity, vertex & triangle counts and `%` deltas, degenerate triangle count, unit-length normal check (zero NaN/zero/non-unit), smooth-vs-flat triangle %, sharp-edge (`≥ 45°`, `≥ 60°`) hard-split ratio, coincident-position normal diversity (within-primitive & global), and UV finiteness + `[minU, maxU]`/`[minV, maxV]` range parity (`--max-uv-delta`).
8. **`8_babylon_nullengine_runtime`**: Real Babylon.js `9.30.0` `NullEngine` right-handed `Scene`, loads candidate via `loadCharacterContainer(..., false)`, instantiates `CombatCharacterRig.instantiate(container, 0)`, verifies 19 joints & single shared skeleton & 0 residual animationGroups, applies real retargeted standing clip `11737` across frames `[0, 10, 20]`, asserts joint alignment `< 0.001 m`, and CPU-skins every primitive mesh verifying 100% finite transformed vertex positions.

### Usage Examples
```sh
# Single-model pilot check:
node docs/characters/wrestler-shading-pilot/verify_wrestler_glb.mjs \
  --original assets/characters/models/steve_austin.glb \
  --candidate /path/to/pilot/steve_austin.glb

# Full 23-wrestler Stage 2 batch check (writes detailed JSON report):
node docs/characters/wrestler-shading-pilot/verify_wrestler_glb.mjs \
  --dir /path/to/stage2_candidates \
  --json-out /path/to/stage2_verify_report.json
```

### Self-Test Command & Output (`steve_austin.glb` vs. itself)

Command:
```sh
node docs/characters/wrestler-shading-pilot/verify_wrestler_glb.mjs \
  --original assets/characters/models/steve_austin.glb \
  --candidate assets/characters/models/steve_austin.glb
```

Output (exit code `0`):
```text
=== [PASS] assets/characters/models/steve_austin.glb (vs assets/characters/models/steve_austin.glb) ===
  [OK  ] GLB binary: 5864036 B (delta +0 B / 0%)
  [OK  ] Rig/IBM: roots=["steveaustin","root_motion"] 19-bones=true order=true maxRestTrans=0 maxIbm=0 ibmExact=true
  [OK  ] Animations: 119/119 namesMatch=true channels=6902 samplers=6902
  [OK  ] Mats/Tex/Img: mats=13/13 texs=13/13 imgByteParity=true (delta 0 B) samplersMatch=true
  [OK  ] Rigid skinning: rigid=true nonRigidVerts=0 numericHitRadii=true
  [OK  ] HitRadii/Bounds: maxRadiiDelta=0 cm (none, 0%) maxDimDelta=0 m
  [OK  ] Geometry/Normals/UVs: prims=13 verts=708 (+0%) tris=790 (+0%) smooth=99.75% sharp60Split=3/201 uvDrift=0
  [OK  ] Babylon 9.30 NullEngine: meshes=13 joints=19 maxJointErr=1.986e-7 m verts=708 nonFinite=0

SUMMARY: 1/1 passed (overall: PASS)

--- JSON SUMMARY ---
{
  "overallPass": true,
  "passedCount": 1,
  "totalCount": 1,
  "results": [
    {
      "original": "assets/characters/models/steve_austin.glb",
      "candidate": "assets/characters/models/steve_austin.glb",
      "pass": true,
      "failures": [],
      "warnings": [],
      "checkStatus": {
        "1_glb_binary_validity": true,
        "2_rig_roots_bones_ibm": true,
        "3_animations_119": true,
        "4_materials_textures_images": true,
        "5_rigid_skin_weights": true,
        "6_hit_radii_and_bind_bounds": true,
        "7_geometry_normals_uvs": true,
        "8_babylon_nullengine_runtime": true
      }
    }
  ]
}
```

Batch self-test across all 23 roster models (`--dir assets/characters/models --json-only`) also passed **23/23 (`overallPass: true`)** with exit code `0` and pure parseable JSON output on stdout.
