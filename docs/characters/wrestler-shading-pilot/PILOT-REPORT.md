# Wrestler smooth-shading pilot (Stage 1) report

**Date:** 2026-12-18. **Tooling:** Blender 5.0.1 (live MCP session plus headless), npm/Vitest.
**Inputs (read-only):** `assets/characters/models/{steve_austin,aki_man,cactus_jack}.glb`.
**Scope:** files under `docs/characters/wrestler-shading-pilot/` only. Nothing in `assets/`,
`src/`, `data/`, `tests/` or `dist/` changed, and no `.blend` file was saved.

## Recommendation: Preset A

Preset A costs **0 extra triangles** and leaves **every hit radius exactly unchanged**. It removes
the shading breaks where materials meet. Preset A is:

1. Merge coincident vertices, but only within one bone.
2. Discard the stored per-primitive normals.
3. Smooth-shade, keeping hard edges above 80° (above 65° on UV or material seams).
4. Apply Weighted Normals (face area, weight 50, `keep_sharp=True`).

Presets B and C add 15–40% triangles. Their bevels make the shoulders and deltoids look more
faceted, not less, and they shift radii by up to 0.36 cm. Their only gain is slightly crisper
boot soles and fingers in close-ups.

| Model | glTF verts | Triangles | Bytes | Max hit-radius Δ | Bind-pose Δ | `multi_vg` | Posed-vertex Δ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| steve_austin | 708 → 737 (+4.1%) | 790 → 790 | 5,864,036 → 5,865,544 (+1,508) | 0.000 cm | 0.000 cm | 0 | 6.0e-8 m |
| aki_man | 656 → 601 (−8.4%) | 672 → 672 | 4,115,648 → 4,112,780 (−2,868) | 0.000 cm | 0.000 cm | 0 | 9.6e-7 m |
| cactus_jack | 747 → 786 (+5.2%) | 822 → 822 | 6,492,536 → 6,494,524 (+1,988) | 0.000 cm | 0.000 cm | 0 | 2.4e-7 m |

Exports: [`exports/`](exports/). Images: [`renders/preset_comparison_austin.jpg`](renders/preset_comparison_austin.jpg),
[`renders/pilot_trio_before_after.jpg`](renders/pilot_trio_before_after.jpg). All numbers:
[`pilot_metrics.json`](pilot_metrics.json).

## What made the models look blocky

- **Normals split at material edges.** The GLBs store one primitive per material, and some
  files carry different normals on each side of a primitive edge at the same bind position and
  bone. AKI Man is the outlier: **91 positions split by more than 5° (median 28.5°, up to
112.6°)**. That gives
  the visible light/dark bands at the chest band, waist, knees, wrists and collar (clay row of
  the trio sheet). The roster survey in `pilot_metrics.json` finds 6–30 split positions (up to
  60°) in every other wrestler.
- **Steve Austin was already smooth.** Its normals are the authored N64 vertex normals; only 6
  positions split, by at most 16°. On Austin, Preset A is close to neutral: it keeps flatter
  planes on the face, nose and pecs, but the overall smoothness is unchanged.
- **The silhouette is low-poly** (672–822 triangles). Normals cannot change that. Only
  subdivision would, and that is out of budget.

## Pipeline (`polish_wrestler.py`)

`polish_wrestler.py` is self-contained and deterministic. It runs headless
(`--input/--output/--preset [--metrics] [--set key=json]`) or from the live session
(`polish(input, output, preset, keep=True)`). The steps:

1. **Rebuild the mesh with bmesh in glTF mesh space.** Each primitive becomes a material slot
   and each skin joint a rigid vertex group. `TEXCOORD_0` is stored unchanged in `UVMap`. The
   stored `NORMAL` data is not imported, so stale normals cannot leak through.
2. **Merge per bone.** A KD-tree per bone (1 µm) welds same-bone vertices. Vertices of
   different bones are never welded, even when they coincide (AKI Man has 7 such positions).
   UVs stay per-loop, so seams keep their exact UVs. The result is 708→408, 656→353 and
   747→438 Blender vertices. A face whose merged vertex set already exists keeps its own vertex
   layer; Cactus Jack has 4 such doubled faces.
3. **Smooth plus hard edges.** All faces are smooth. An edge is hard above 80°, or above 65°
   when it is a UV or material seam. Non-manifold and boundary edges stay hard. This gives
   105 hard edges on Austin, 99 on AKI Man and 110 on Cactus.
4. **Bevel (B and C only).** One segment, `clamp_overlap=True`, `loop_slide=True`. An edge is
   bevelled only when its whole neighbourhood is one textured material, one UV island (no seam
   touches either end) and one bone. New vertices then cannot blend skin weights or straddle a
   UV seam.
   - bmesh extrapolates some chamfer UVs from the face on the far side of the edge, with an
     error proportional to width (up to 0.015 UV at 5 mm and 0.03–0.044 at 10 mm). It also
     averages UVs in pointer-hash order, so results varied by one float32 ULP between runs.
   - The pipeline therefore re-derives every new vertex's UV by float64 barycentric
     interpolation on its source triangle. Each trimmed face keeps its exact original texel
     mapping, and exports are byte-deterministic. Where stacked coplanar surfaces with
     different UVs are equally close (AKI Man's hands), bmesh's UV picks the surface.
5. **Rigid weights.** Every vertex is checked for exactly one bone at weight 1.0, and the run
   aborts if any vertex gains a second bone. Float drift such as 0.99999988 is reset to 1.0
   (0–15 vertices in B/C).
6. **Weighted Normal modifier**, evaluated but not applied (`FACE_AREA` for A and B,
   `FACE_AREA_WITH_ANGLE` for C; weight 50, thresh 0.01, `keep_sharp=True`).
7. **Surgical splice.** The script triangulates and de-duplicates (vertex, normal, UV) per
   primitive. It then rewrites only each primitive's POSITION, NORMAL, TEXCOORD_0, JOINTS_0
   (`[bone,0,0,0]` u8), WEIGHTS_0 (`[1,0,0,0]` f32) and u16 indices accessors.
   - Every other JSON value and every other bufferView byte stays bit-identical: nodes, skin,
     inverse binds, 119 animations, materials, samplers, raw PNG bytes and `asset`.
   - bufferViews are repacked in their original order with 4-byte alignment.
   - JSON is re-serialized in the input's own number style: Python repr for Austin and Cactus,
     ECMAScript for AKI Man's rebuild-tool output.
   - Accessors whose data did not change keep their original bounds. Cactus stores float64
     POSITION min/max; rewritten POSITION accessors get float32-exact bounds.
8. **Self-check.** The script re-reads its output and raises if anything outside the mesh
   accessors changed. It also checks root scale and rotation, rigid weights, unit normals and
   the animation count.

Blender's glTF exporter was not used. It rebuilds the whole container, so the root
transform, node set, animation export and PNG encoding could all change. The splice makes the
rig, animation and texture risk zero. **Proof:** `--preset none` writes all three inputs back **byte for byte**
(SHA-256 identical).

### Preset parameters

| Parameter | A | B | C |
| --- | --- | --- | --- |
| Merge | per bone, 1 µm | same | same |
| Hard edge angle / on seams | 80° / 65° | same | same |
| Bevel | none | 5 mm, edges ≥ 70°, ≥ 3 cm | 10 mm, edges ≥ 75°, ≥ 2 cm |
| Weighted Normals | FACE_AREA, 50, keep sharp | same | FACE_AREA_WITH_ANGLE, 50, keep sharp |
| Bevelled edges (Austin / AKI / Cactus) | 0 / 0 / 0 | 20 / 52 / 20 | 10 / 54 / 11 |
| Triangles | +0% / +0% / +0% | +28.9% / +39.6% / +31.6% | +15.4% / +33.6% / +17.5% |
| Bytes | +1,508 / −2,868 / +1,988 | +8,348 / +3,272 / +9,956 | +4,952 / +1,624 / +6,236 |
| Max hit-radius Δ (cm) | 0 / 0 / 0 | 0.359 Head / 0.176 upper arms / 0.359 Head | 0.352 Head / 0.185 R fingers / 0.352 Head |

Each bevelled edge costs about 10 triangles. The chamfer adds 2, and each end re-fans about 4
triangles of the surrounding faces. Bevel selection is therefore the budget lever.

### Visual comparison (`renders/preset_comparison_austin.jpg`)

- **A** matches the original's smoothness and keeps crisper facial, nose and pec planes. The
  texture reads the same.
- **B:** the Weighted Normals modifier gives the large faces next to each chamfer their own
  normals. That is the hard-surface look, and it turns Austin's deltoids and upper arms into
  visible facets in both clay and texture.
- **C** is smoother than B, but its shoulders still show facets. In both, the boot-sole and
  finger chamfers are visible only in close-ups.
- **Kneepads, boots, trunks, wristbands, hands and face** show no UV stretching or texture
  bleeding in any preset (bevel UVs are re-derived as above).

The trio sheet (`renders/pilot_trio_before_after.jpg`) shows front, 3/4, close-up, 3/4 clay, and
frame 12 of each GLB's own `big_clothesline` animation. Both columns use the same Blender glTF
importer.

## Invariants verified

| Check | Result |
| --- | --- |
| Rigid skin (`numericHitRadii` would throw on blends) | `multi_vg = 0` for all 9 variants. No vertex gained a second bone, and every WEIGHTS_0 is exactly `[1,0,0,0]`. |
| UVs, Preset A | Every triangle's corners (position, UV, bone) are **identical** to the original's; only normals differ. |
| UVs, B/C | Seam count and length unchanged (257/162/268 edges). UV bounds stay inside each material's original bounds (1e-6 float32 tolerance). No UV tears. |
| Rig / animations / materials / textures | SHA-256 identical for non-mesh bufferViews, image bytes and non-mesh JSON. Roots `[name, "root_motion"]`, scale `0.010966712608933449`, rotation `[0,1,0,6.123234262925839e-17]`, 19 joints, 119 animations, 13/21/24 materials, 13/20/24 textures. |
| Container rules from `rigAudit.test.ts` | One JSON and one BIN chunk, 4-byte padding, buffer length within `[bin−3, bin]`, in-bounds aligned accessors, never `normalized`, no sparse accessors. 5,868 / 5,969 / 14,128 checks pass. |
| Normals | Unit length within 4.9e-8 everywhere. |
| Hit radii (`numericHitRadii`, `rootScale: 0.01`) | A: all 19 joints unchanged on all three models. B/C: see the preset table; the only increase is +0.043 cm (AKI Man C, left fingers). |
| Bind-pose dimensions (audit method) | Unchanged on every variant (Δ = 0.000 cm). Bevels move some per-joint extents (the radii above) but never the whole-body extremes. |
| Animation | At `big_clothesline` frame 12, every posed vertex of the A exports matches the original within 1e-6 m (408 / 353 / 432 bind keys). |
| Determinism | Repeated headless runs give byte-identical GLBs, and the batch run reproduces the rendered exports. |

Normalized hit radii (cm), unchanged under A, in joint order pelvis … right-upper-arm:

- steve_austin `41.6, 25.5, 28.75, 5, 17.25, 22, 24, 29, 12, 10, 19.5, 20, 22, 24, 21.75, 19.5, 12, 10, 20`
- aki_man `41.6, 25.5, 28.75, 5, 18.75, 22, 25, 29, 11, 10, 21, 20, 22, 25, 21.75, 21, 11, 10, 20`
- cactus_jack `66.3, 33, 32.5, 5, 18.75, 23, 29, 29, 14, 10, 22.5, 22, 23, 29, 21.75, 22.5, 14, 10, 22`

## Edge cases to watch in the 23-wrestler batch

1. **Test inventory.** `tests/combat/rigAudit.test.ts` pins each model's glTF vertex count and
   byte size: Austin 708→737 / 5,864,036→5,865,544, AKI Man 656→601 / 4,115,648→4,112,780,
   Cactus 747→786 / 6,492,536→6,494,524. Stage 2 must update those rows. Bind dimensions and
   normalized radii (including the CHAR-D7 pelvis extrema 32.5 / 66.3) do not change.
2. **Steve Austin's authored normals.** Austin is the template model, and its normals were
   already smooth. A replaces them with recomputed ones; the look is close, with slightly
   flatter planes. The coordinator should decide whether to run A on Austin for consistency or
   keep its authored normals. The batch should run A on everything else.
3. **Expected gain by model.** Largest on AKI Man, then big_boss_man (30 split positions),
   bradshaw (25), d_von_dudley and faarooq (22), cactus_jack (19), bull_buchanan (17) and
   chyna (16, up to 60°). The rest have 9–14 small splits (≤ 27°).
4. **Doubled faces** (only Cactus Jack in the roster, 4 faces) stay on their own vertex layer.
   Their 32 edges count as boundary edges, which is expected.
5. **Primitives without `TEXCOORD_0`** (AKI Man's "Hidden Neck quad") are supported. They are
   never bevelled, and their accessor set is kept as is.
6. **Cross-bone faces** (about 23% of faces bridge two bones' vertices) are fine for
   smoothing. They are why bevels require a single-bone neighbourhood.
7. **Coplanar stacked surfaces** (AKI Man's hands) only matter for bevel UVs and are handled
   there.
8. **JSON number style differs by origin** (Python versus JavaScript). The splice reproduces
   either; if a future input matches neither, it falls back to Python style, which is
   numerically identical.
9. **Blender session quirks** (renders only). The importer adds an NLA track per animation, so
   set `use_nla = False` before posing. Collections hidden in the viewport keep stale poses.
   Workbench ignores mirrored-repeat UV nodes, so textured renders use EEVEE.

## Reproduce

```bash
# Exports and pilot_metrics.json (headless Blender, then Vitest with the real numericHitRadii)
bash docs/characters/wrestler-shading-pilot/run_pilot.sh /tmp/vpg-shading-pilot
# One model
/opt/blender/blender -b --factory-startup --python docs/characters/wrestler-shading-pilot/polish_wrestler.py -- \
  --input assets/characters/models/aki_man.glb --output /tmp/aki_man_A.glb --preset A
```

The images come from the live session through `render_pilot.py` (`setup_scene`, `load`,
`solo`, `shot`, `set_action`, and `pose_check`, which writes `pose_check.json` for
`merge_metrics.py`). `compose_sheets.py` lays out the tiles. All work runs in the scene
`VPG Wrestler Shading Pilot`.

| File | Role |
| --- | --- |
| `polish_wrestler.py` | Pipeline, presets, splice and self-checks (Blender 5.0.1) |
| `pilot_driver.py`, `run_pilot.sh` | Batch: presets none/A/B/C × 3 models, exports, metrics |
| `measure_pilot.test.ts`, `vitest.pilot.config.ts` | `numericHitRadii` and bind-pose measurement (outside the unit suite) |
| `merge_metrics.py` | Builds `pilot_metrics.json`, including corner-level UV checks and the roster survey |
| `render_pilot.py`, `compose_sheets.py` | Live-session renders and sheet layout |
| `exports/*.glb` | Preset A pilot exports |
| `renders/*.jpg` | Comparison sheets |
