# Stage 2B report: Preset-A shading for Character Creator wrestlers and Babylon.js polish

**Date:** 2026-12-19. **Base:** `edded9b8`. **Tooling:** npm, Vitest, vue-tsc, headless
Blender 5.0.1 (`/opt/blender/blender -b`; the live Blender MCP session was not used), headless
Chromium 1254 (SwiftShader WebGL2) through Playwright.

**Scope:** every Character Creator wrestler (the 65 bundled roster documents and every
player-created wrestler). They are all assembled by `CharacterComposer.buildParts`, previewed by
`AkiCharacterRig`/`CharacterStage`, and compiled for matches by `compileModularCharacterGlb` →
`buildAkiCharacterGlb`. The material polish also applies to every wrestler GLB that the game
loads with materials, including `aki_man.glb`. Nothing in `assets/`, `data/`, `dist/` or
`tests/combat/rigAudit.test.ts` changed.

## Summary

- **`src/data/characters/polishNormals.ts`** ports Preset A from the Stage 1 pilot
  ([`polish_wrestler.py`](polish_wrestler.py), [PILOT-REPORT.md](PILOT-REPORT.md)) to plain
  TypeScript. `CharacterComposer.buildParts` runs it on all parts of a wrestler together, right
  after `skinModularMeshToAki` assigns each vertex its rigid bone.
- **Blender parity:** on five wrestlers, polishNormals.ts and `polish_wrestler.py --preset A`
  differ by a **mean 0.002°** and a **maximum 0.063°** of normal angle. Vertex counts,
  merged-vertex counts and hard-edge counts are **identical**.
- **Invariants:** 0 extra triangles, 0.000 cm hit-radius delta, 100% rigid single-bone skin,
  identical position, UV and bone at every triangle corner, and unit normals. The pass takes
  about **0.9 ms** per wrestler (median).
- **Babylon polish:**
  - Compiled CAW GLBs carry roughness 0.76 and trilinear mipmapped samplers.
  - The runtime material pass sets roughness 0.76, trilinear sampling and 4× anisotropy.
  - Every wrestler view (Character Creator, match arena, roster preview, combat sandbox) gets a
    cool rim light and a darker fill ground colour.
- **WebGL before/after:** [`renders/caw_babylon_before_after.jpg`](renders/caw_babylon_before_after.jpg).

## 1. `polishNormals.ts`

### Algorithm

The pass runs on all composed parts of one wrestler at once. Positions are metre-space (AKI
units × 0.01).

1. **Per-bone merge.** Coincident vertices within `1e-4` m are merged for topology only, and
   only when they share a rigid bone (`jointsUint8[4v]`). A sort-and-sweep finds the pairs. A
   greedy pass in input order then picks the canonical vertex, matching the pilot's KD-tree.
   Vertices of different bones are never merged. Faces whose merged vertex set repeats an
   earlier face's go on their own vertex layer, as the pilot's "doubled faces" do. The roster
   has up to 4 such triangles in one costume.
2. **Edges.** The pass builds shared-edge adjacency over all non-degenerate triangles. For
   each edge it records the dihedral angle and whether the edge is a part seam (faces from two
   parts) or a UV seam (the two faces disagree on the UV at either end by more than `1e-6`). It
   also records boundary edges (1 face), non-manifold edges (more than 2 faces) and edges whose
   two faces have opposite winding.
3. **Hard edges.** An edge is hard if it is a boundary or non-manifold edge, if its angle is
   above **80°**, or if it is a UV or part seam with an angle above **65°**. Edges with
   opposite winding also separate fans, as in Blender's loop-normal split.
4. **Smooth fans and Weighted Normals.** A union-find over triangle corners joins the corners
   at each end of every smooth edge. Each connected set is one smooth fan around a merged
   vertex. Each fan's normal uses Blender's Weighted Normal modifier in `FACE_AREA` mode:
   faces are taken in decreasing area order, each fan moves to the next weight tier when the
   area differs from the tier value by more than `thresh = 0.01`, and a face in tier `r`
   contributes `area · n_face / base^r`.
   - **The weight formula.** In `MOD_weighted_normal.cc` the base is `weight / 50`. Values above
     1 are stretched to `(w − 1) · 25` when that exceeds 1, and the ends of the range map to
     `SHRT_MAX` and `1/SHRT_MAX`.
   - **At the preset's `weight = 50`, the base is exactly 1**, so every face contributes its
     area and `thresh` has no effect. The numerical parity below (0.002° mean) confirms this.
     The full tier logic is implemented anyway and unit-tested through `weightedNormalBase()`.
5. **Rebuild.** Each part keeps its vertex order, so vertex `i` stays vertex `i`. A copy is
   appended only when one vertex's triangles in that part belong to more than one fan. Copies
   carry the exact `position`, `uv`, `jointsUint8`, `matricesIndices` and `weights` of their
   source. Index buffers keep their type (they switch to `Uint32Array` only past 65,536
   vertices).
   - **Fallbacks.** Vertices outside every valid triangle keep their normalized source normal.
     Degenerate triangles keep their source slots. A fan whose weighted sum cancels uses its
     first face's normal.

### Integration

- `CharacterComposer.buildParts` calls `polishNormals(parts)` after building every part. It
  returns the polished parts and the pass's `shading` stats. The manifest `influence` seam runs
  and vertex order are untouched.
- `new CharacterComposer(manifest, fetchBytes, { polishNormals: false })` returns the source
  normals. Only the tests and the parity script use it.
- The preview (`AkiCharacterRig.build`), the export (`AkiCharacterRig.exportGlb`) and the match
  compile (`compileModularCharacterGlb`, and `compileCawModelBytes` through it) all go through
  `buildParts`. The creator and the match therefore get identical normals; a unit test compares
  the two vertex buffers.
- `AkiCharacterRig.facts().vertices` now counts the appended copies: about +42 per wrestler,
  for example 698 → 742 on the-rock.

The December 19 hand-normal refinement preserves unit-normalized authored
normals on hands and fingers in the runtime Preset A. Other parts still use
the weighted-normal smooth fans. The numerical rows below are the original
Stage 2B measurements.
[Runtime preset](../../../src/data/characters/polishNormals.ts)

### Per-wrestler results (costume 1)

| Wrestler | Triangles | Vertices (source → polished) | Merged | Hard edges (angle + seam) | Part seams | Boundary |
| --- | --- | --- | --- | --- | --- | --- |
| default | 790 | 709 → 751 | 408 | 111 (93 + 18) | 121 | 4 |
| the-rock | 790 | 698 → 742 | 408 | 107 (88 + 19) | 121 | 4 |
| steve-austin | 790 | 698 → 741 | 408 | 105 (87 + 18) | 121 | 4 |
| undertaker | 786 | 695 → 736 | 416 | 105 (85 + 20) | 111 | 24 |
| kane | 790 | 698 → 741 | 408 | 105 (89 + 16) | 121 | 4 |

The steve-austin numbers (408 merged vertices, 105 hard edges) are the pilot's numbers for
`steve_austin.glb`, which is built from the same creator meshes.

**Cross-part seams.** Before the pass, 17–19 of the ~115 same-bone positions shared by two parts
showed normals split by more than 1° (up to 16.7°). That split is what drew the light/dark bands
at the torso/waist, arm/wrist and leg/boot joins. After the pass, only 1–2 such positions remain
split, and they sit on real hard edges.

**Whole roster:** all 65 wrestlers × 260 costumes pass. No degenerate triangles, normals unit
within 4.3e-8, no triangle-count change. The worst single run was 6.1 ms, cold, while browser
tests competed for CPU; the median is about 0.9 ms.

## 2. Blender 5.0.1 parity

[`caw-parity/run_caw_parity.sh`](caw-parity/run_caw_parity.sh) runs three steps:

1. Compose each wrestler with its source normals and write `<id>_source.glb`.
2. Run the unchanged `polish_wrestler.py --preset A` on it in headless Blender, through
   [`caw_parity_driver.py`](caw-parity/caw_parity_driver.py).
3. Compare every triangle corner with polishNormals.ts.

`polish_wrestler.py`'s `verify()` pins the roster GLB root (scale 0.010966…, rotation
[0, 1, 0, 6.1e-17]). A CAW GLB has the creator armature root instead (scale 0.01, identity
rotation). The driver accepts that one difference when the output root equals the input root,
then repeats `verify()`'s remaining checks. The mesh processing never reads node transforms.
Results: [`caw-parity/caw_parity_metrics.json`](caw-parity/caw_parity_metrics.json).

| Wrestler | Triangles | Vertices TS / Blender | Merged TS / Blender | Hard edges TS / Blender | Mean ° | Median ° | p99 ° | Max ° | Source normals vs Blender, mean / max ° |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| the-rock | 790 | 742 / 742 | 408 / 408 | 107 / 107 | 0.0019 | 0.0016 | 0.0043 | 0.0525 | 13.6 / 99.0 |
| steve-austin | 790 | 741 / 741 | 408 / 408 | 105 / 105 | 0.0019 | 0.0016 | 0.0040 | 0.0525 | 13.4 / 99.0 |
| undertaker | 786 | 736 / 736 | 416 / 416 | 105 / 105 | 0.0018 | 0.0015 | 0.0043 | 0.0626 | 13.5 / 99.0 |
| kane | 790 | 741 / 741 | 408 / 408 | 105 / 105 | 0.0021 | 0.0016 | 0.0043 | 0.0626 | 13.4 / 99.0 |
| default | 790 | 751 / 751 | 408 / 408 | 111 / 111 | 0.0016 | 0.0016 | 0.0040 | 0.0044 | 13.0 / 99.0 |

- **Corners and counts.** Positions and UVs match Blender's output at every corner (0
  mismatches). The vertex counts match exactly too, so the two implementations split vertices
  identically.
- **Remaining difference.** The 0.002° mean is about the precision of Blender's custom-normal
  storage (16-bit angles in each loop-normal space).
- **Scale of the change.** The last column shows how much Preset A changes the authored source
  normals.
- **Fixture.** The-rock's Blender normals are stored (as int16) in
  `tests/characters/fixtures/the-rock.blender-preset-a.normals.json`, so the unit suite repeats
  the check without Blender: mean < 0.05°, max < 0.25°. It currently measures 0.0020° mean and
  0.0526° max.

## 3. Babylon.js material and lighting parameters

| Place | Setting | Before | After |
| --- | --- | --- | --- |
| `akiGlbExport.ts` (compiled CAW GLB) | `roughnessFactor` / `metallicFactor` | 0.9 / 0 | **0.76** / 0 |
| | sampler `magFilter` / `minFilter` | 9729 / 9729 (no mipmaps) | 9729 / **9987** (`LINEAR_MIPMAP_LINEAR`) |
| `CombatCharacterRig.ts` `loadCharacterContainer` (materials loaded) | `PBRMaterial.roughness` | 1.0 (roster GLBs) / 0.9 (CAW) | **0.76** |
| | albedo `Texture` sampling / anisotropy | as loaded (`NEAREST_NEAREST_MIPNEAREST` roster, bilinear CAW) / 4 | **`TRILINEAR_SAMPLINGMODE`** / **4** |
| | skipped | – | materials with `alpha ≤ 0` (AKI Man's `Hidden Neck quad`) |
| `matchArenaPresets.ts` `LIGHTING` (id `"D"`) | `wrestlerGround` | [0.35, 0.35, 0.35] | **[0.24, 0.24, 0.26]** |
| | `wrestlerFill` / `wrestlerKey` / `arenaFill` | 0.55 / 1.6 / 1 | unchanged |
| | `wrestler-rim` (new, `includedOnlyMeshes` = wrestler primitives) | – | **0.52**, direction **[−0.35, −0.45, −0.82]**, diffuse [0.88, 0.93, 1] |
| `CombatDebugScene.ts` | `combat-fill.groundColor` | (0.35, 0.35, 0.35) | **(0.24, 0.24, 0.26)** |
| | `combat-rim` (new; excludes the mat and ring lines) | – | **0.5**, direction **[−0.35, −0.45, 0.82]**, diffuse [0.88, 0.93, 1] |
| `rosterPreviewScene.ts` | `roster-preview-fill` intensity / ground | 0.75 / (0.3, 0.3, 0.32) | **0.58** / **(0.22, 0.22, 0.25)** |
| | `roster-preview-rim` (new) | – | **0.52**, direction **[0.35, −0.45, 0.82]**, diffuse [0.88, 0.93, 1] |
| `AkiCharacterRig.ts` (creator preview) | `RawTexture` | no mipmaps, bilinear | **mipmaps, `TRILINEAR_SAMPLINGMODE`, anisotropy 4** |
| | `StandardMaterial.specularColor` / `specularPower` | 0.08 / 64 (default) | **0.14 / 32** |
| `CharacterStage.ts` | `creator-fill` intensity / ground | 0.85 / (0.28, 0.2, 0.36) | **0.62** / **(0.20, 0.16, 0.26)** |
| | `creator-rim` (new) | – | **0.48**, direction **(−0.35, −0.5, 0.8)**, diffuse **(0.88, 0.93, 1.0)** |

- **Light directions.** Each rim travels from behind the wrestler toward that view's camera:
  −Z in the match (camera at −Z), +Z in the sandbox, roster preview and creator.
- **Rim colour.** The same cool tint, (0.88, 0.93, 1), is used everywhere for consistency. The
  task gave the tint only for the creator rim.
- **Untouched settings.** The polish leaves metallic, alpha mode, alpha cut-off, back-face
  culling, two-sided lighting and texture wrapping alone. Arena lighting, bloom, exposure and
  contrast are unchanged.
- **Mipmaps.** Trilinear sampling uses mipmaps only where the texture already has them. Babylon
  drops to a non-mipmap minification filter otherwise. Every composed creator tile in the roster
  is a power of two.
- **Look of the 23 roster GLBs.** Their N64-style `NEAREST` texel look becomes smooth trilinear
  filtering. This follows the approved design; it is the most visible change on those models.
- **Match dev readback.** `MatchArenaScene`'s development readback now also reports each light's
  `diffuse` and, for hemispheric lights, `groundColor`.

## 4. WebGL before/after

[`renders/caw_babylon_before_after.jpg`](renders/caw_babylon_before_after.jpg). The views
compared are:

- the Character Creator stage, with the-rock, steve-austin and undertaker in an idle stance;
- the match roster preview for the same three wrestlers;
- RAW is WAR match crops from the gameplay camera: undertaker vs the-rock, and the-rock vs
  steve-austin;
- close-ups of the-rock's head and torso in the creator.

**Method:** [`babylon-harness/run_babylon_before_after.sh`](babylon-harness/run_babylon_before_after.sh)
builds two code trees:

- **BEFORE:** `git archive edded9b8`.
- **AFTER:** the working tree.

The same harness page ([`babylon-harness/main.ts`](babylon-harness/main.ts)) runs in each tree
on its own Vite dev server. In each tree it drives the real classes: `CharacterStage`,
`createRosterPreviewScene` with `loadCharacterContainer` and `CombatCharacterRig`, and
`MatchArenaScene`. The CAW models are compiled by each tree's own `compileModularCharacterGlb`.
Two runs produce byte-identical sheets.

Mean luminance of wrestler pixels, before → after:

| View | the-rock | steve-austin | undertaker |
| --- | --- | --- | --- |
| Character Creator | 67.8 → 66.1 (−2.5%) | 99.3 → 95.6 (−3.7%) | 65.1 → 63.0 (−3.2%) |
| Roster preview | 72.2 → 67.5 (−6.5%) | 102.1 → 94.6 (−7.3%) | 69.8 → 64.8 (−7.1%) |
| Match (pair crops) | rock vs taker 72.0 → 74.1 (+2.8%) | austin vs rock 86.0 → 87.8 (+2.1%) | |
| Creator head close-up | 87.0 → 89.4 (+2.8%) | | |

What changes on screen:

- **Shading.** The deltoids, shoulders, pecs and face shade smoothly, without the breaks where
  parts meet. The nose and brow show a crisper soft highlight.
- **Rim.** The cool rim separates the shoulders and heads from the dark arena and the preview
  backdrop.
- **Undersides.** They are darker, so the body reads as rounded. Overall brightness barely
  changes. The match view is slightly brighter because of the rim. The roster preview is about
  7% darker because its fill drops from 0.75 to 0.58, as specified.
- **Textures.** They are smoother at a distance: mipmaps remove texel shimmer, and they also
  soften small-scale texture detail a little.

## 5. Tests and verification

- **New `tests/characters/polishNormals.test.ts`** (15 tests). It checks:
  - the Blender weight mapping;
  - the same-bone merge across parts, and no merge across bones;
  - an 85° hard edge splitting with copies and no new triangles;
  - the 65° seam limit, for UV and part seams;
  - area weighting, flipped winding and degenerate triangles.
- **Per wrestler** (default, the-rock, steve-austin, undertaker, kane), the same file checks:
  - identical triangles and corners (position, UV, bone);
  - rigid `[1, 0, 0, 0]` weights and unit finite normals;
  - identical `numericHitRadii`;
  - cross-part seam splits going from ≥ 15 to ≤ 2;
  - runtime (median < 2 ms);
  - Blender parity against the fixture;
  - identical normals and indices in the creator preview and the compiled match GLB;
  - the GLB sampler (9729/9987) and roughness (0.76);
  - the runtime PBR polish, including the skip of AKI Man's hidden neck quad.
- **New `tests/renderer/wrestlerLighting.test.ts`** covers the roster preview fill, key and rim.
- **Updated files:**
  - `tests/renderer/matchArenaScene.test.ts`: the light order now includes `wrestler-rim` (0.52,
    [−0.35, −0.45, −0.82], diffuse, wrestler-only scope), the fill ground is
    [0.24, 0.24, 0.26], and the `LIGHTING` values are asserted.
  - `tests/browser-combat/match-dev-tool.spec.ts`: the light-name list now includes
    `wrestler-rim`.
- **Results:**
  - `npm run typecheck`: 0 errors.
  - `npx vitest run tests/characters/ tests/renderer/ --maxWorkers=2`: **69/69 tests in 8
    files**.
  - Full unit suite `npx vitest run --maxWorkers=2`: **1,827/1,827 tests in 88 files**.
  - Dev combat Chromium (`match-dev-tool.spec.ts` + `skinned-renderer.spec.ts`): **23/23**. They
    ran from a temporary copy of `playwright.combat.config.ts` on port 4185, because port 4175
    was held by another checkout's server.

## Reproduce

```sh
# Blender parity (headless Blender 5.0.1) and the unit-test fixture:
bash docs/characters/wrestler-shading-pilot/caw-parity/run_caw_parity.sh /tmp/vpg-caw-parity
# WebGL before/after sheet:
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=$HOME/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome \
  bash docs/characters/wrestler-shading-pilot/babylon-harness/run_babylon_before_after.sh edded9b8
# Unit checks:
npx vitest run tests/characters/ tests/renderer/ --maxWorkers=2
```
