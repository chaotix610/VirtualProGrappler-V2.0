# Stage 2A Report: `aki_man.glb` Preset A Polish & Character Creator Blender MCP QA

**Date:** 2026-12-18  
**Tooling:** Blender 5.0.1 (headless + live Blender MCP scene `VPG Creator Wrestler Polish`, unsaved; default `Scene` untouched), `polish_wrestler.py` (Preset A), `verify_wrestler_glb.mjs`, Vitest, Babylon.js 9.30 `NullEngine`.  
**Deliverables:**
- `assets/characters/models/aki_man.glb` (polished with Preset A)
- `tests/combat/rigAudit.test.ts` (`aki_man` inventory row updated for byte size and vertex count only)
- `docs/characters/wrestler-shading-pilot/CAW-BLENDER-REPORT.md` (this report)
- `docs/characters/wrestler-shading-pilot/caw_metrics.json`
- `docs/characters/wrestler-shading-pilot/renders/caw_before_after_blender.jpg`

All other 22 holdover GLBs in `assets/characters/models/` and `assets/characters/models/legacy/aki_man_2x.glb` were left completely untouched.

---

## 1. Bundled `aki_man.glb` — Preset A Polish & Verification

Approved **Preset A** (per-bone KD-tree merge at `1 µm`, smooth shading, hard edges `>80°` globally / `>65°` on UV & material seams, `WeightedNormal` `FACE_AREA`, `weight=50`, `thresh=0.01`, `keep_sharp=True`, surgical mesh-accessor splice) was applied to `assets/characters/models/aki_man.glb` and verified against the original backup.

| Gate / Metric | Result |
| --- | --- |
| Binary size | `4,115,648 B → 4,112,780 B` (`-2,868 B` / `-0.07%`) |
| glTF vertices | `656 → 601` (`-8.38%`) |
| Triangles | `672 → 672` (`+0%`) |
| `multi_vg` / non-rigid vertices | `0` (`rigid=true`) |
| `numericHitRadii` max delta | `0.000 cm` (`0%` across all 19 joints) |
| Bind-pose dimension max delta | `0.000 m` |
| UV range drift | `0` |
| Primitives / Materials / Textures | `21 / 21 / 20` (Hidden Neck quad intact) |
| Image byte parity | `true` (`0 B` delta, SHA-256 identical) |
| Embedded animations | `119 / 119` (`6,902` channels, `6,902` samplers, names exact) |
| Babylon 9.30 `NullEngine` | **PASS** (`21` meshes, `19` joints, max joint err `1.986e-7 m`, `0` non-finite verts) |
| `verify_wrestler_glb.mjs` overall | **8 / 8 gates PASS** (`0` failures, `0` warnings) |

### Vitest Combat Rig Verification

Updated ONLY the `aki_man` row in `tests/combat/rigAudit.test.ts` (`4115648 → 4112780`, `656 → 601`) and ran all 4 required test suites:

- `tests/combat/rigAudit.test.ts` — **27/27 PASS**
- `tests/combat/hitRadii.test.ts` — **20/20 PASS**
- `tests/combat/singlesRoster.test.ts` — **14/14 PASS**
- `tests/combat/skinnedRetarget.test.ts` — **6/6 PASS**
- **Total: 4/4 test files, 67/67 tests PASS.**

---

## 2. Character Creator Wrestlers — Blender 5.0.1 Preset A QA

Four representative Character Creator wrestlers (`the-rock.json`, `steve-austin.json`, `undertaker.json`, `default.json`) were compiled directly through production `compileModularCharacterGlb` (`src/renderer/character/CharacterComposer.ts`) and processed with the exact Preset A algorithm (preserving each CAW GLB's `Armature` root scale `[0.01, 0.01, 0.01]`, identity rotation `[0, 0, 0, 1]`, `0` embedded animations, materials, samplers, and 4× HD PNG bytes).

Full structured data: [`caw_metrics.json`](caw_metrics.json).  
High-resolution contact sheet (`3800 × 2142 px`, live Blender MCP EEVEE textured + Workbench clay): [`renders/caw_before_after_blender.jpg`](renders/caw_before_after_blender.jpg).

### Before vs. After Metrics Summary

| Wrestler | Parts | Unique Verts (Spatial / Per-Bone) | glTF Verts (Before → After) | Tris | Bytes (Before → After) | Cross-Part Seam Splits `>5°` (Before → After) | Sharp `≥60°` Edges Split (Before → After) | `multi_vg` | UV Drift | `numericHitRadii` Max Δ | Babylon 9.30 `NullEngine` |
| --- | ---: | ---: | --- | ---: | --- | --- | --- | ---: | ---: | ---: | --- |
| **The Rock** (`the-rock.json`) | 23 | 408 / 408 | 698 → 742 (`+6.3%`) | 790 (`+0%`) | 563,388 → 565,684 (`+2,296 B`) | `9` (max `16.34°`) → `1` (max `83.88°`*) | `3/198` → `95/198` (`103` smooth) | `0` | `0.0` | `0.000 cm` | PASS (`2.072e-7 m`) |
| **Steve Austin** (`steve-austin.json`) | 23 | 408 / 408 | 698 → 741 (`+6.2%`) | 790 (`+0%`) | 520,936 → 523,176 (`+2,240 B`) | `6` (max `16.34°`) → `1` (max `83.88°`*) | `3/201` → `94/201` (`107` smooth) | `0` | `0.0` | `0.000 cm` | PASS (`2.072e-7 m`) |
| **Undertaker** (`undertaker.json`) | 23 | 416 / 416 | 695 → 736 (`+5.9%`) | 786 (`+0%`) | 696,964 → 699,100 (`+2,136 B`) | `9` (max `16.74°`) → `2` (max `69.52°`*) | `3/211` → `98/211` (`113` smooth) | `0` | `0.0` | `0.000 cm` | PASS (`2.072e-7 m`) |
| **Default CAW** (`default.json`) | 23 | 408 / 408 | 709 → 751 (`+5.9%`) | 790 (`+0%`) | 577,088 → 579,280 (`+2,192 B`) | `12` (max `16.34°`) → `1` (max `83.88°`*) | `3/191` → `93/191` (`98` smooth) | `0` | `0.0` | `0.000 cm` | PASS (`2.072e-7 m`) |

*\*Remaining `1`–`2` cross-part splits after Preset A are intentional structural creases exceeding the hard-edge threshold (`>80°` globally / `>65°` on seams): `pelvis <-> pelvis_2` at `83.88°` (groin underside on Rock/Austin/Default) and `left/right_lower_leg <-> left/right_upper_leg` at `69.52°` (trouser knee/shin fold on Undertaker). Every smooth torso, neck, head, abdomen, and waist seam split (`17–19` positions `>1°`, `6–12` positions `>5°` before) dropped cleanly to `0°`.*

### Invariants Confirmed on All 4 Creator Wrestlers
- **Zero geometry/UV mutation:** Corner-by-corner `(position, UV, bone)` triangle sets are 100% identical to the compiled originals (`max_uv_bounds_drift = 0.0`, `corner_uvs_positions_bones_identical = true`).
- **Zero skinning regression:** `multi_vg = 0`, `WEIGHTS_0 = [1, 0, 0, 0]`, `numericHitRadii` delta = `0.000000 cm` on all 19 joints.
- **Zero texture/rig mutation:** Non-mesh bufferViews, 4× HD PNG bytes, samplers, materials, inverse bind matrices, and `Armature` root transform are SHA-256 identical.
- **Unit normals:** `max_normal_length_error <= 3.95e-8` across all 4 models.

---

## 3. Visual QA Findings (`renders/caw_before_after_blender.jpg`)

Rendered in live Blender MCP (`VPG Creator Wrestler Polish`) across 5 before/after pairs per wrestler: Front (EEVEE), 3/4 (EEVEE), Head/Torso close-up (EEVEE), 3/4 Clay (Workbench), and Head/Torso Clay (Workbench).

1. **Cross-part torso, neck, and waist seam cleanup:** In the Workbench clay close-ups, the original compiled GLBs show faint shading breaks along the vertical torso split (`upper_body <-> upper_body_2`), neck/trapezius junction (`head <-> upper_body`, `face <-> upper_body`), and waist (`lower_abdomen <-> pelvis`). Preset A merges these same-bone seam vertices before computing normals, producing continuous lighting across the neck, traps, pecs, ribcage, and waist.
2. **Recovery of crisp structural corners (elimination of N64 pillow-shading):** Original modular parts carried almost no hard edges (`3/191–211` edges `≥60°`, and only `1–3/85–93` edges `≥80°`), averaging normals around 90°+ corners. In the 3/4 and close-up clay tiles, Preset A restores clean plane breaks on:
   - **Boot soles & ankles** (`11–12` hard edges per foot) — boots sit flat and grounded instead of looking rounded/mushy at the sole.
   - **Hands & fingers** (`14` hard edges per hand, `15–17` per finger block) — fingers and knuckles read crisply instead of bleeding dark gradients across the fingertips.
   - **Nose underside & jaw overhang** (`2–4` edges on `face`, `2–3` on `head/face <-> upper_body/upper_body_2`) — sharper facial planes without disrupting smooth cheeks/forehead.
   - **Groin/pelvis underside** (`3–6` edges per pelvis half) — eliminates dark normal wrap on the front of the trunks.
3. **Cleaner planar highlights from Weighted Normals (`FACE_AREA`, `weight=50`):** Large low-poly chest, shoulder, forearm, and thigh faces hold even shading instead of bowing toward adjacent narrow strip triangles.
4. **4× HD texture fidelity:** EEVEE textured renders show zero UV seams torn, zero mirror-wrap glitches on trunks/face/vests/tattoos, and intact `alphaMode: MASK` edges.

---

## 4. Creator-Specific Mesh Quirks & Notes for Runtime Normal Polish

These structural findings from Blender inspection apply directly to any runtime TypeScript/Babylon normal-polishing pass over `CharacterComposer.buildParts`:

1. **Zero cross-bone coincident vertices (`0` on all 4 wrestlers):**  
   Unlike bundled `aki_man.glb` (which has 7 cross-bone coincident vertices), `skinModularMeshToAki` (`src/data/characters/akiRig.ts`) assigns every shared seam vertex across modular parts to the **same** bone (`unique_spatial_positions == unique_same_bone_positions`: `408` for Rock/Austin/Default, `416` for Undertaker). All `105–115` cross-part shared positions per wrestler are same-bone and safe to weld/average without ever creating multi-bone blends.
2. **Front/back split seams on torso, abdomen, and pelvis:**  
   The N64 AKI body splits the core into front/back pairs (`upper_body`/`upper_body_2`, `lower_abdomen`/`lower_abdomen_2`, `pelvis`/`pelvis_2`) plus `head`/`face`. Before polish, these seams account for virtually all smooth-surface normal mismatches (`6–12` vertices `>5°`, up to `16.74°`; `17–19` vertices `>1°`). Welding normals across primitives by `(quantized position, bone)` resolves all of them.
3. **Internal `neck` anchor quad (slot 4, model `5375`):**  
   Every Character Creator wrestler contains a detached 4-vertex, 2-triangle planar quad (`x ∈ [-0.05, 0.05]`, `y ∈ [0.59, 0.69]`, `z = 0`, `4` open boundary edges) inside the neck volume. It pins `numericHitRadii[3] == 5.0 cm` (the `Neck` bone radius). Keep it intact and never weld or cull it.
4. **Overhanging open cuffs on baggy trousers / gear (Undertaker):**  
   Undertaker's trouser legs (`left_lower_leg` model `4671`, `right_lower_leg` model `4673`, `y ∈ [-0.83, -0.28] m`) overhang the boots (`left_foot` `4394`, `right_foot` `4401`, `y ∈ [-0.88, -0.75] m`) by `8 cm` as unbridged open rings, producing `20` boundary edges (`5` each on `left/right_lower_leg` and `left/right_foot`) and `24` fewer cross-bone triangles (`156` vs `180`). A tight merge tolerance (`1e-6`–`1e-5 m`) preserves these open cuffs cleanly without bridging trouser hems to boots.
5. **Cross-bone bridging triangles (`19.85%`–`22.78%` of faces):**  
   `156–180` triangles span two bones (across `pelvis`, `lower_abdomen`, `upper_body`, `head`, `lower_leg`, `forearm`). They smooth cleanly with Preset A as long as vertex merging itself remains strictly per-bone.
6. **Hard-edge thresholds on seams vs. interior edges:**  
   Preset A's `80°` interior / `65°` seam hard-edge split works cleanly across all 4 wrestlers (`105–111` hard edges total: `85–93` by angle, `18–20` on seams), adding only `41–44` split glTF vertices (`+5.9%` to `+6.3%`) and `+2.1–2.3 KB` per compiled GLB while preserving `+0%` triangles.
7. **Doubled faces & non-manifold geometry:**  
   All 4 ring-attire wrestlers had `0` doubled faces, `0` non-manifold edges, and `0` degenerate triangles. Entrance attire and layered hair/hat/coat parts on other roster wrestlers can introduce open boundary rings or doubled back-faces, so runtime normal polishing should keep boundary/non-manifold edges hard and never collapse opposite-wound coincident faces.
