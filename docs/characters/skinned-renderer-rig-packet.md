# Skinned combat renderer: rig retargeting and skinned-mesh alignment packet

Reviewed **2026-11-28** on top of `2d4ddf71` (`chaotix610/continue-project-implementation`). Blender **5.0.1**
through Blender MCP (addon 1.8, protocol 15) built the live review scene **`VPG Skinned Renderer Review`**
(collection `VPG_SkinnedRendererReview`). The BVH sweeps, the importer cross-check and every Workbench render ran in
the same Blender build in background mode (`/opt/blender/blender -b --factory-startup`, nothing saved). The
retarget was also run in the repository's **Babylon.js 9.30** (`NullEngine`, right-handed scene, real glTF loader)
and rendered in headless **Chromium 158** (Playwright revision 1254, swiftshader WebGL).

**Rule boundary.** This packet adds files only under `docs/characters/skinned-renderer-rig-packet*`. It changes no
source, test, catalog, schema, asset, `dist/` or `node_modules/` file. No GLB was edited and no `.blend` was saved.
In the live Blender session only the new scene was created; `Scene`, `VPG Mat Source Review`,
`VPG Ordinary Grapple Review`, `VPG Package I Review`, `VPG Package J Review`, `VPG Recovery Clip Review`,
`VPG Ring Positions Inc2 Review` and `VPG Ring Positions Review` were not touched.

**Status.** This is evidence and a specification for Sol. Nothing is integrated. §8 lists the decisions that need
the user before `src/renderer/CombatDebugScene.ts` changes.

## Artifacts

| File | Purpose |
| --- | --- |
| [`analysis.json`](skinned-renderer-rig-packet/analysis.json) | All numbers in this document: rig/scale/skin/material audit of the 23 character GLBs and the animation rig, retarget verification (21 clips × 4 headings), alignment and scale policies, interpolation, hit radii, the 5,789-file channel survey, the Blender study (`blender`) and the Babylon results (`babylon`) |
| [`scripts/rig_tools.py`](skinned-renderer-rig-packet/scripts/rig_tools.py) | Pure-numpy GLB decoder (clips.ts forward kinematics plus world rotations and local channels), character model/skin decoder, glTF rigid skinning, and every retarget form (W, L, closed form, three rejected mappings) |
| [`scripts/audit.py`](skinned-renderer-rig-packet/scripts/audit.py) | Writes `analysis.json` (about 1 minute); `--fixture-dir` writes numpy vertices for the Babylon check |
| [`scripts/blender_review.py`](skinned-renderer-rig-packet/scripts/blender_review.py) | Blender 5.0.1 harness: `study` (importer cross-check + BVH pairs), `render` (Workbench tiles), live display through MCP |
| [`scripts/build_sheets.py`](skinned-renderer-rig-packet/scripts/build_sheets.py) | Stitches the Workbench tiles into the JPEG contact sheets |
| [`scripts/retarget_reference.mjs`](skinned-renderer-rig-packet/scripts/retarget_reference.mjs) | The verified Babylon.js reference implementation of §4 (forms W and L), shared by the two scripts below |
| [`scripts/babylon_check.mjs`](skinned-renderer-rig-packet/scripts/babylon_check.mjs), [`scripts/babylon_runs.py`](skinned-renderer-rig-packet/scripts/babylon_runs.py) | Babylon 9.30 NullEngine verification against Babylon's own animation playback and the numpy vertices |
| [`scripts/babylon_lighting.mjs`](skinned-renderer-rig-packet/scripts/babylon_lighting.mjs), [`scripts/build_lighting_sheet.py`](skinned-renderer-rig-packet/scripts/build_lighting_sheet.py) | Chromium/WebGL lighting comparison and its luminance statistics |
| [`rest_scale_audit.jpg`](skinned-renderer-rig-packet/screenshots/rest_scale_audit.jpg) | Authored transforms versus the skeleton-exact normalization, with a 0.5 m ruler |
| [`retarget_counterexamples.jpg`](skinned-renderer-rig-packet/screenshots/retarget_counterexamples.jpg) | §4 against the four rejected mappings, steve_austin and aki_man |
| [`locomotion_grounding.jpg`](skinned-renderer-rig-packet/screenshots/locomotion_grounding.jpg) | 11737, 11752, 11839, 12877 and 12092 with the native mesh as a grey wire cage |
| [`strike_counter_15020_15023.jpg`](skinned-renderer-rig-packet/screenshots/strike_counter_15020_15023.jpg) | The reviewed counter at P1 and the hold at P2, native / steve_austin / aki_man |
| [`lockups_counters.jpg`](skinned-renderer-rig-packet/screenshots/lockups_counters.jpg) | Front, back, corner and apron lock-ups, pin 12256/12257 and grab counter 11858/11859 |
| [`textured_importer_check.jpg`](skinned-renderer-rig-packet/screenshots/textured_importer_check.jpg) | Blender's own glTF importer and Armature deform driven by §4, textured: faces toward +Z, no twisted part |
| [`babylon_lighting.jpg`](skinned-renderer-rig-packet/screenshots/babylon_lighting.jpg) | Babylon WebGL: today's single hemispheric light, a key + fill rig, and unlit materials |

**Conventions** (as in `src/data/combat/clips.ts`, `src/game/combat/geometry.ts` and the earlier packets):
- Engine and glTF space: metres, +Y up, right-handed; a clip faces +Z; game units are centimetres.
- Quaternions are glTF `[x, y, z, w]`. `a ⊗ b` is the Hamilton product; it applies `b` first. This is the
  product of `clips.ts` `multiply` and of Babylon's `Quaternion.multiplyToRef` (checked in the 9.30 source).
- `rotate(v, yaw)` is the right-handed rotation about +Y, so `q_yaw = [0, sin(yaw/2), 0, cos(yaw/2)]`.
- A placement is the receiver root relative to the actor root in actor-local metres plus a yaw, applied as
  `PairedMoves.prepare` does. The 15022/15023 hold sits on the base left by part 1, as in
  [decision log §23](../combat/IMPLEMENTATION-DECISIONS.md#23-blender-handoff-check--2026-10-27).
- *Native mesh* means the skinned "STEVE AUSTIN" mesh embedded in every animation GLB. *BVH core* is the face set
  of pelvis, lower abdomen, upper body, neck, head and both upper legs, as in the placement reviews.
- Every check ran at headings 0°, 90°, 180° and 275° and an off-origin body position `(0.37, 0, −0.23)` m.

---

## 1. Executive summary

1. **The retarget is closed-form and exact.** The 23 character rigs have the animation rig's bone offsets in model
   units. They differ only by a root transform and by a 180° X rest rotation on the four limb roots. §4 maps a
   clip pose onto any of them. It is exact to **0.2 µm** in numpy (all 21 review clips, 4 headings), **0.6 µm**
   in Babylon 9.30 and **1 µm** through Blender's importer. Retargeted **steve_austin is the native mesh**: its
   per-bone nearest-vertex distance is **0.4 µm**, its BVH overlap series match the native mesh frame for frame,
   and its foot-to-mat error is 0.
2. **Two rig traps produce twisted or inverted limbs.**
   - A rename-only mapping writes the clip's local rotations onto the PascalCase bones and keeps their rest
     offsets. It turns every limb upside down: joints land **1.16–1.60 m** off and the lowest vertex floats up to
     **1.56 m**.
   - Copying the local rotations *and* translations puts every joint in the right place. It still flips every
     limb part 180° about its bone (**1.03 m** vertex error). A debug-skeleton overlay cannot detect this
     failure, because the joints are correct.
3. **Rotation-only retargeting is not enough.** All 5,789 animation GLBs animate the *translations* of the lower
   abdomen, upper body, both upper arms and both upper legs. They move up to **27.7 cm** from the rest offsets.
   Keeping the rest offsets misplaces joints by up to **8.2 cm** on the review clips.
4. **The engine discards what the renderer needs.** `numericClip` keeps world joint *positions* only. Head, feet
   and fingers are leaf joints, so their orientation cannot be recovered from positions. A skinned renderer needs
   per-joint rotations from the decoder. §4.6 lists the minimal plain-TypeScript additions.
5. **Scale and facing.**

   | Rig | Metres per model unit | Authored height | Native facing | Root origin |
   | --- | --- | --- | --- | --- |
   | Animation rig | **0.01** | 1.77 m | +Z | Feet at y = 0 |
   | `steve_austin.glb` and the other 21 roster GLBs | **0.0109667** (1.097×) | 1.94 m | −Z | At the hips |
   | `aki_man.glb` (on this branch) | **0.022** (2.2×) | **3.92 m** | +Z | At the hips |

   The 21 roster GLBs have rigs bit-identical to Austin's.
   - **Skeleton-exact normalization** sets 0.01 m per unit. Every model then gets the animation skeleton:
     Austin is 1.77 m and AKI Man 1.78 m. Feet are grounded exactly and the approved contacts are preserved.
   - The authored scale fails either way.
     - With the pelvis at the simulation pelvis, the feet sink **7.1–9.4 cm** for Austin and **0.9–1.2 m** for
       AKI Man in the standing clips.
     - Scaling the whole pose instead keeps the feet down but breaks contacts. The approved core-free lock-ups
       gain **8–39** core face pairs for Austin and about **200** for AKI Man.
6. **Reviewed strike counter `15020/15021 → 15022/15023`.** This is the alignment check left pending by
   decision log §§23–24.
   - The Blender harness reproduces the 2026-10-27 handoff check frame for frame on the native mesh: P1 maximum
     **36** core face pairs on updates 0–8 and 27–32, hold maximum **23** on all 30 updates.
   - steve_austin gives the same series exactly.
   - aki_man gives **30** and **36**, from its different body shape. Its hands also touch the receiver on 25/30
     hold updates.
   - The accepted hold overlap stays as documented. Nothing in this packet changes it.
7. **Lock-ups and counters.** The front, back, corner and apron lock-ups and grab counter 108/109 are core-free for
   the native mesh, steve_austin and aki_man. Hand contact occurs on the same number of updates (31/31, and 7/7
   for 108/109). steve_austin's core series is identical to the native mesh's. Facing is +Z, with no backwards
   torso or head.
8. **Hit bounds use the wrong scale today.** The sandbox loads hit radii from `aki_man.glb` at its authored 0.022
   scale. On average they are **2.10×** the native body. The same model normalized would give 0.96×.
9. **Babylon.js gotchas, each confirmed in 9.30.**
   - The default loader autoplays the first of the roster GLB's 119 animation groups (`10_punch`). That group
     overwrites the retargeted bones every frame.
   - Skinned bounding boxes stay at the bind pose, so frustum culling breaks as the wrestlers move.
   - The materials are PBR (metallic 0, roughness 1). Under today's single `HemisphericLight` they render 24%
     darker than unlit.
10. **Interpolate in local space.** Lerping world joint positions between 30 Hz ticks shortens bones by up to
    **25.6 mm** mid-tick in fast strikes. Slerping the local channels keeps every bone length. It is also glTF's
    own interpolation of these clips.

## 2. Rest-pose, scale and facing audit

World-space numbers come from the glTF node hierarchy and the vertices at the bind pose. The inverse-bind matrices
equal the inverse node rest pose to 2×10⁻⁷ in every file, so `POSITION` already holds the bind pose. *Sole* is the
lowest vertex.

| Model | Root node (TRS) | m/unit (× anim) | Native facing | Authored height | Pelvis / foot joint above sole | Normalized height (0.01 m/unit) | Vertices / triangles | Rigid |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Native animation mesh ([`standing-movement-style-0.glb`](../../assets/animations/shared/standing/stances/standing-movement-style-0.glb)) | `steve-austin-armature`, identity; pelvis node `[0, 0.98, 0]` | 0.01 (1.000) | +Z | **1.770 m** (feet on y = 0) | 0.98 / 0.14 m | 1.770 m | 698 / 790 | yes |
| [`aki_man.glb`](../../assets/characters/models/aki_man.glb) | `aki-man`: scale 0.022, rotation identity; Pelvis `[0, 10, 0]` | 0.022 (**2.200**) | +Z | **3.916 m**, sole at y −1.936 | 2.156 / 0.308 m | 1.780 m | 652 / 670 | yes |
| [`steve_austin.glb`](../../assets/characters/models/steve_austin.glb) | `steveaustin`: scale 0.0109667126, rotation `[0, 1, 0, 0]` (180° Y); Pelvis `[0, 10, 0]` | 0.0109667 (1.097) | **−Z** | 1.941 m, sole at y −0.965 | 1.075 / 0.154 m | 1.770 m | 708 / 790 | yes |
| [`andre_the_giant.glb`](../../assets/characters/models/andre_the_giant.glb) | same as Austin | 0.0109667 (1.097) | −Z | 1.941 m | 1.075 / 0.154 m | 1.770 m | 701 / 798 | yes |
| [`chris_jericho.glb`](../../assets/characters/models/chris_jericho.glb) | same as Austin | 0.0109667 (1.097) | −Z | 1.941 m | 1.075 / 0.154 m | 1.770 m | 698 / 790 | yes |
| [`chyna.glb`](../../assets/characters/models/chyna.glb) | same as Austin | 0.0109667 (1.097) | −Z | 1.919 m | 1.075 / 0.154 m | 1.750 m | 703 / 808 | yes |
| Other 17 roster GLBs | same as Austin | 0.0109667 | −Z | 1.930–1.941 m | 1.075 / 0.154 m | 1.76–1.77 m | — | yes |

- **AKI Man really is about 2× too tall.** Its vertices are in full 0.022-scale world space, not half scale. The
  bind mesh is 3.92 m tall and 1.41 m wide, and the shin is 0.814 m long. The animation rig is 1.77 m tall with a
  0.37 m shin. Normalized, AKI Man is 1.78 m.
- **Facing.** Facing was verified from the toes (mean foot vertex minus the foot joint) and the head vertices.
  - steve_austin and the roster face **−Z** in GLB world space: the root's 180° Y turn puts their left side on −X.
  - aki_man and the native mesh face **+Z**.
  - The normalization wrapper's yaw is minus the root yaw: −180° for the Austin rig, 0° for this aki_man.
- **The roster is one rig.** For all 21 roster GLBs, the joint TRS and inverse-bind matrices differ from Austin's by
  exactly 0. aki_man has the same joint offsets in units (to 1.5×10⁻⁵), a different root and different inverse
  binds. It has **no Neck vertices**: its Neck hit radius is 0.
- **Shape difference from the native mesh.** The normalized rest pose was compared with the native rest pose,
  using per-bone nearest-vertex distance.
  - steve_austin: **0.0** on every bone. It is the same N64 body.
  - chris_jericho: head only, 3.3 cm.
  - andre_the_giant: up to 9.0 cm (pelvis, belly).
  - chyna: up to 17.2 cm (lower legs).
  - aki_man: up to 29.8 cm (its lower-abdomen part).

  These distances are body shape, not retarget error.
- **The pelvis rest height is solved by driving the pelvis.** The character roots sit at hip height, and the feet
  hang 0.81 m (Austin) or 1.63 m (AKI) below the root. §4 writes the simulation pelvis into the Pelvis node every
  frame, so no static offset is needed.

**Bone segments** (rest offset length; the same unit numbers in every rig):

| Segment | Units | Animation rig (m) | Austin rig authored (m) | aki_man authored (m) |
| --- | --- | --- | --- | --- |
| LowerAbdomen / UpperBody / Neck / Head | 13 / 12 / 23 / 14 | 0.13 / 0.12 / 0.23 / 0.14 | 0.143 / 0.132 / 0.252 / 0.154 | 0.286 / 0.264 / 0.506 / 0.308 |
| UpperLeg (hip offset) / LowerLeg / Foot | 9.85 / 37 / 43 | 0.0985 / 0.37 / 0.43 | 0.108 / 0.406 / 0.472 | 0.217 / 0.814 / 0.946 |
| UpperArm (shoulder offset) / Forearm / Hand / Fingers | 30.41 / 27.07 / 22 / 11 | 0.304 / 0.271 / 0.22 / 0.11 | 0.334 / 0.297 / 0.241 / 0.121 | 0.669 / 0.596 / 0.484 / 0.242 |

**Bind rotations `B(j)`.** These are the products of the authored rest rotations from Pelvis down. They are
identical in all 23 models to 8×10⁻⁶°.

| Joints | `B(j)` | Child offset in the parent frame |
| --- | --- | --- |
| Pelvis, LowerAbdomen, UpperBody, Neck, Head | identity | as the animation rig (`+Y` up the spine) |
| LeftUpperArm, RightUpperArm, LeftUpperLeg, RightUpperLeg (*limb roots*) | 180° about X, `[1, 0, 0, 0]` | the joint itself sits at the animation offset; its children point **+Y** |
| Forearm, Hand, Fingers, LowerLeg, Foot on both sides (*limb chain*) | 180° about X, `[1, 0, 0, 0]` | `+Y` in the model, `−Y` in the animation rig (e.g. LowerLeg `[0, +37, 0]` ⇔ `[0, −0.37, 0]` m) |

The animation rig has identity rest rotations on every joint, so its bind rotation is the identity everywhere.

![Rest pose and scale audit](skinned-renderer-rig-packet/screenshots/rest_scale_audit.jpg)

## 3. Skinning and materials

- **The skins are strictly rigid.** All 23 character GLBs and the native mesh use exactly one joint per vertex
  with weight 1 (`WEIGHTS_0 = [1, 0, 0, 0]`). There are no blended vertices, so every part moves as one rigid body
  with its bone. This is what makes the rigid-delta ground truth in §4.5 exact.
- **Babylon's glTF loader keeps glTF skinning semantics in a right-handed scene.** This was checked in the 9.30
  source and then numerically.
  - `__root__` gets no 180°/`(1, 1, −1)` conversion when `useRightHandedSystem` is true.
  - The skinned mesh is reparented as a sibling of the skeleton root: it ends up under the model root node.
  - Bones are linked to the joint TransformNodes, and `Skeleton.prepare` copies their *local* TRS.
  - Each bone's absolute inverse bind is the file's inverse-bind matrix.
  - So a skinned vertex is `W_joint(t) · IBM · v`, including any parent we add above `__root__`. Babylon's
    CPU-skinned vertices match the numpy glTF skinning to **0.6 µm**.

| Material property | Roster GLBs (`steve_austin` etc.) | `aki_man.glb` | Native animation mesh |
| --- | --- | --- | --- |
| Count | 13–23 (Austin 13) | 20 | 15 |
| Model | glTF PBR metallic-roughness: metallic 0, roughness 1 (default), baseColorFactor 1 | same | same, roughness explicit 1 |
| Alpha | `MASK`, cutoff **0.05** | `MASK`, cutoff 0.5 (default) | `MASK`, cutoff 0.5 |
| Double-sided | yes (Babylon sets `backFaceCulling = false`) | yes | yes |
| Textures | one embedded PNG base colour per material; no normal, emissive or ORM maps | same | same |
| Sampler | **NEAREST** / NEAREST_MIPMAP_NEAREST, REPEAT (Babylon `samplingMode` 4) | LINEAR / LINEAR_MIPMAP_LINEAR, REPEAT × MIRRORED_REPEAT | LINEAR, MIRRORED_REPEAT |
| Vertex colours (`COLOR_0`) | none | none | none |
| Embedded animations | **119** (unused; see §7) | 0 | 1 |

## 4. Retargeting specification

### 4.1 Constants per model (read from the GLB at load)

- `N`: the model root, the parent of `Pelvis` (`steveaustin`, `aki-man`, …). Its rotation must be a pure yaw
  `φ_N`: Austin rig 180°, this aki_man 0°. Its scale must be uniform `s_N`: 0.0109667126 or 0.022.
- `u`: metres per model unit after normalization. The recommendation is **`u = 0.01`**, so 1 model unit = 1 game
  unit = 1 cm (decision 8.1).
- **Wrapper `W`.** Add a TransformNode as the parent of the loader's `__root__`, at the world origin, with
  rotation `q_yaw(−φ_N)` and uniform scaling `k = u / s_N`: 0.91185 for the Austin rig, 0.454545 for this aki_man.
  `W · N` is then a pure scale by `u` with no rotation, and the model faces +Z.
- `B(j)`: the product of the authored rest rotations from Pelvis down to joint `j` (§2 table). Read it from the
  TransformNodes before the first write. Optionally assert it against the table to 1×10⁻⁵ so a wrong rig fails
  loudly.
- `S(j)`: the authored joint-node scales. They are 1 ± 6×10⁻⁸, so they can be ignored.

### 4.2 Form W: from world joint transforms (tick-exact)

Inputs for wrestler `w` at one tick:
- `P(j)`: world joint position in metres. This is exactly `body.pose[j] / 100` today.
- `Q(j)`: the world joint rotation in the same frame: `Q(j) = q_yaw(body.yaw) ⊗ Q_clip(j, frame)`, where
  `Q_clip` is the forward-kinematics world rotation that `numericClip` computes and discards (§4.6).

For every joint (`p` is the parent in the catalog skeleton):

```text
Qc(j)   = Q(j) ⊗ B(j)                                   // character bone world rotation
Pelvis  : position = P(pelvis) / u           rotation = Qc(pelvis)
other j : position = rotate(conj(Qc(p)), P(j) − P(p)) / u     rotation = conj(Qc(p)) ⊗ Qc(j)
```

These are local TransformNode values under `W · N`. Write them to `node.position` and `node.rotationQuaternion`.
Root motion, placements, `continueWith` re-basing and surface height are already inside `P` and `Q`.

### 4.3 Form L: from the clip's local channels (recommended at runtime)

Inputs:
- The world pelvis `P(pelvis)` (from `body.pose[0]`) and `Q(pelvis) = q_yaw(body.yaw) ⊗ r_clip(pelvis)`. The
  animation armature root is the identity.
- The clip's local channels for joints 1–18: `t_clip(j)` in metres and `r_clip(j)`.

```text
Pelvis  : position = P(pelvis) / u           rotation = Q(pelvis) ⊗ B(pelvis)
other j : position = rotate(conj(B(p)), t_clip(j)) / u        rotation = conj(B(p)) ⊗ r_clip(j) ⊗ B(j)
```

### 4.4 Closed form for the 19-joint No Mercy rig (`B ∈ {I, X}`, `X = [1, 0, 0, 0]`)

| Joint set | `r_char` from `r_clip = (x, y, z, w)` | `t_char` (model units, `u = 0.01`) | Form W world `Qc` from `Q = (x, y, z, w)` |
| --- | --- | --- | --- |
| Torso: LowerAbdomen, UpperBody, Neck, Head | `(x, y, z, w)` | `100 · t_clip` | `Q` |
| Limb roots: Left/RightUpperArm, Left/RightUpperLeg | `r ⊗ X = (w, z, −y, −x)` | `100 · t_clip` | `(w, z, −y, −x)` |
| Limb chain: Forearm, Hand, Fingers, LowerLeg, Foot | `X⁻¹ r X = (x, −y, −z, w)` | `100 · (t_x, −t_y, −t_z)` | `(w, z, −y, −x)` |
| Pelvis | `q_yaw ⊗ r_clip(pelvis)` | `100 · P(pelvis)` (world, metres) | `Q` |

This table applies to every GLB on the shared rig. It reproduces the general forms to **0.3 µm**
(`closed_form_vs_rigid_truth_vertex_m`). Reading `B` from the file is still preferable because it also covers a
future rig variant.

### 4.5 Why it is exact

The animation rig's bind rotation is the identity everywhere. For a rigid part on joint `j`, the ground truth is the
normalized bind vertex moved by that joint's motion from rest: `v' = P(j) + Q(j) · (W·v − W·J_rest(j))`. Forms W
and L produce the same world transform for every character joint, `T(P(j)) · Q(j) · B(j) · S(u)`. Multiplied by
the file's inverse-bind matrix, that transform reduces to the expression above. Numerically:

| Check (max over 21 review clips × 4 headings × all frames, both steve_austin and aki_man) | Result |
| --- | --- |
| Form W joint position vs simulation joints | 0.1 µm |
| Form L joint position vs simulation joints | 0.2 µm |
| Form W vs form L vertices | 0.2 µm |
| Form W vs rigid ground truth (independent of `B` and the IBMs) | 0.1 µm |
| Closed form (§4.4) vs rigid ground truth | 0.3 µm |
| Part orientation `Qc(j) ⊗ conj(B(j))` vs `Q(j)` | 6×10⁻⁶° |
| andre_the_giant, chris_jericho, chyna (11752, 15021, 11906) vs rigid ground truth | 0.1 µm |

### 4.6 Engine data the renderer needs (plain TypeScript, nothing Babylon-specific)

Today the renderer receives only `b.pose` / `b.previousPose`, the world positions from
[`Body.joints`](../../src/game/combat/body.ts). For form L, the minimal additions are:

1. [`numericClip`](../../src/data/combat/clips.ts) already builds `local[]` (each joint's `p` and `q`) per frame
   before forward kinematics. Freeze the 19 joints' local rotations and the six channel translations alongside
   `frames`. Make them an optional `AnimationClip` field, so hand-built test clips stay valid and fall back to
   the skeleton view. The pelvis entry is also its world rotation, because the armature root is the identity.
2. [`AnimationPlayer`](../../src/game/combat/animation.ts): add `localChannels()`, sampled with the same clamp as
   `sample(frame)`. Root-motion extraction never touches rotations.
3. [`Body`](../../src/game/combat/body.ts) and `samplePose` ([`locomotion.ts`](../../src/game/combat/locomotion.ts)):
   snapshot `channels` / `previousChannels` next to `pose` / `previousPose`. The channels are the local channels
   plus `q_yaw(yaw) ⊗ r(pelvis)`. Do the same at the
   [`reversals.ts`](../../src/game/combat/reversals.ts) grab-counter reset, which writes `pose = previousPose`
   directly.
4. Renderer, per frame:
   - pelvis position: the existing lerp of `pose[0]`;
   - pelvis rotation: `slerp(prev, cur, α)`;
   - local rotations: slerp; channel translations: lerp;
   - then `applyLocal` (§4.3).

Form W needs world rotations instead: `q_yaw ⊗ Q_clip`, snapshotted the same way. Form W is exact at ticks but
not between them (§4.7).

### 4.7 Interpolation between 30 Hz ticks

The worst cases over the review clips at α = 0.5 (`analysis.json → interpolation`):

| Clip | Form W bone-length change from lerped positions | Form W vs form L vertex gap |
| --- | --- | --- |
| 15020 strike counter actor | 25.6 mm | 43.3 mm |
| 11858 grab counter actor | 22.9 mm | 28.5 mm |
| 11839 run | 12.9 mm | 14.3 mm |
| 15021 strike counter receiver | 12.4 mm | 29.0 mm |
| Lock-ups, holds, lying, perched | ≤ 1.0 mm | ≤ 1.3 mm |

Lerping world positions shortens fast-moving limbs mid-tick. The current debug skeleton has the same artefact,
which is invisible as lines but visible as part gaps on a mesh. Form L keeps every bone length exactly. Its
in-between is the glTF clip's own LINEAR interpolation (local slerp/lerp), which Babylon's AnimationGroup also
uses. Draw any debug overlay from the skinned rig's bones (`getAbsolutePosition`) so it matches the mesh.

### 4.8 Reference implementation for TypeScript

[`retarget_reference.mjs`](skinned-renderer-rig-packet/scripts/retarget_reference.mjs) is the code verified in §5.3.
Its core is:

```ts
type Q = readonly [number, number, number, number];
const qmul = (a: Q, b: Q): Q => { const [x, y, z, w] = a, [X, Y, Z, W] = b;
  return [w*X + x*W + y*Z - z*Y, w*Y - x*Z + y*W + z*X, w*Z + x*Y - y*X + z*W, w*W - x*X - y*Y - z*Z]; };
const qconj = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];
const qyaw = (deg: number): Q => [0, Math.sin(deg * Math.PI / 360), 0, Math.cos(deg * Math.PI / 360)];

// Load: one AssetContainer per model, animationStartMode NONE, dispose its animation groups (§7).
const root = bones[0].parent as TransformNode;                 // model root N
const facing = 2 * Math.atan2(root.rotationQuaternion!.y, root.rotationQuaternion!.w) * 180 / Math.PI;
const wrapper = new TransformNode("vpg-normalize", scene);
container.rootNodes[0].parent = wrapper;                        // __root__: identity in a right-handed scene
wrapper.rotationQuaternion = Quaternion.FromArray(qyaw(-facing));
wrapper.scaling.setAll(0.01 / root.scaling.x);
const B: Q[] = [];                                              // fill parent-first from the rest rotations
// B[j] = PARENT[j] < 0 ? rest(j) : qmul(B[PARENT[j]], rest(j))

// Per frame, form L (pelvisP in metres, pelvisQ = q_yaw ⊗ r_clip(pelvis), local[j] = { t, r }):
bones[0].position.set(pelvisP.x / 0.01, pelvisP.y / 0.01, pelvisP.z / 0.01);
bones[0].rotationQuaternion!.copyFromFloats(...qmul(pelvisQ, B[0]));
for (let j = 1; j < 19; j++) {
  const inv = qconj(B[PARENT[j]]), t = rotate(inv, local[j].t);
  bones[j].position.set(t[0] / 0.01, t[1] / 0.01, t[2] / 0.01);
  bones[j].rotationQuaternion!.copyFromFloats(...qmul(qmul(inv, local[j].r), B[j]));
}
```

`PARENT` and the bone order are the catalog skeleton and `modelBones` in
[`hitRadii.ts`](../../src/data/combat/hitRadii.ts). The reference asserts its table against
`data/animations/animations.json` at start-up. For two wrestlers on the same GLB, use
`container.instantiateModelsToScene(..., false, { doNotInstantiate: true })`. That clones the skeleton and joint
nodes; instances cannot carry separate skeletons.

### 4.9 Rejected mappings (measured, steve_austin; aki_man is the same to 1 cm)

| Mapping | Joint error | Vertex error | Visible failure |
| --- | --- | --- | --- |
| Rename-only: clip local rotations on PascalCase bones, model rest offsets | 1.16–1.60 m | up to 2.04 m | limbs point upward; lowest vertex 0.56–0.76 m above the mat in the standing clips |
| Clip local rotations **and** translations copied, no `B` conjugation | 0.2 µm | **1.03 m** on every clip | every limb part flipped about its bone; the joints and debug skeleton look perfect |
| §4 rotations with rest translations (rotation-only) | up to 8.2 cm (15020) | up to 8.2 cm | shoulders and hips drift; parts gap or overlap |
| Authored scale with the pelvis at the simulation pelvis | 6.5–10.4 cm (Austin), 0.8–1.3 m (AKI) | — | feet sink 7.1–9.4 cm (Austin), 0.9–1.2 m (AKI) in the standing clips |

![Retarget versus rejected mappings](skinned-renderer-rig-packet/screenshots/retarget_counterexamples.jpg)

## 5. Verification in three implementations

### 5.1 numpy (`audit.py`)

Every review clip was checked: 11737, 11752, 11839, 12877, 12092, 15020–15023, 11905, 11906, 11909, 11910, 11913,
11914, 11921, 11922, 12256, 12257, 11858 and 11859. Each ran at four headings and the off-origin position, over all
frames (`analysis.json → retarget_verification`; §4.5 table).

### 5.2 Blender 5.0.1 importer cross-check (`blender_review.py study`)

This check is independent of the numpy decoder and skinning.
- Blender's glTF importer loads the animation GLB, and Blender evaluates its action.
- Bone frames come back to glTF space through each bone's importer axis correction. The correction is a pure
  rotation for both models.
- §4 form W then drives the *imported* steve_austin and aki_man armatures. Blender's Armature modifier deforms the
  textured meshes.
- Clips 11752, 15021, 11906 and 12877 ran at yaw 37° and position `(0.3, 0, −0.2)`, sampled every 4–5 frames.

| Measure | Max |
| --- | --- |
| Blender-evaluated animation joints vs our decoder | 0.38 µm |
| Blender-skinned steve_austin vs numpy skinning (per-bone nearest vertex) | 0.75 µm |
| Blender-skinned steve_austin vs Blender-evaluated native mesh | 0.98 µm |
| Imported bone heads vs simulation joints | 7.3 µm (float32 armature space) |
| Blender-skinned aki_man vs numpy skinning | 0.84 µm |

The [textured sheet](skinned-renderer-rig-packet/screenshots/textured_importer_check.jpg) renders these driven
imports. Front views show faces toward +Z, boots and knee pads the right way round, and no rotated forearm, hand or
foot.

### 5.3 Babylon.js 9.30 (`babylon_check.mjs`, `babylon_runs.py`)

The setup matches `CombatDebugScene`: `NullEngine`, `useRightHandedSystem = true`, and the real
`@babylonjs/loaders` glTF 2.0 loader. The animation GLB plays through Babylon's own `AnimationGroup`, and the
character is driven by `retarget_reference.mjs`.

| Run | Babylon animation vs decoder (joint / quaternion component) | Character joints vs sim | Character vs native mesh (per-bone NN) | Form W vs form L | Babylon vs numpy vertices |
| --- | --- | --- | --- | --- | --- |
| steve_austin 11752, 15021, 11906, 12877, 12092 | ≤ 0.3 µm / 1×10⁻⁷ | ≤ 0.5 µm | **≤ 0.7 µm** | ≤ 0.6 µm | 0.6 µm (11752) |
| aki_man 11752, 15021, 11906 | ≤ 0.3 µm / 1×10⁻⁷ | ≤ 0.5 µm | 0.298 m (body shape, as numpy) | ≤ 0.5 µm | 0.6 µm (11752) |
| andre_the_giant 11906 | ≤ 0.2 µm | 0.3 µm | 0.090 m (body shape) | 0.4 µm | — |
| Rename-only counter-example (both models) | — | **1.584 m** | 1.76 m; lowest vertex +0.76 m | — | — |

## 6. Alignment tables

### 6.1 Locomotion and foot grounding

*Foot error* is the character's lowest foot-bone vertex minus the native mesh's on the same frame (cm; positive =
higher). Ranges cover every frame. The native mesh's own lowest vertex is the clip's reference. The perched clip
stands on the turnbuckle top (≈1.24 m), not the mat.

| File | Clip | Native lowest vertex y (cm) | steve_austin §4 | aki_man §4 min / max | Austin authored, sim pelvis | AKI authored, sim pelvis | Austin authored uniform: foot / max joint error | AKI authored uniform: foot / max joint error |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `11737` | standing | −1.0 … 0.0 | **0.00** | −0.1 / 0.0 | −8.6 … −8.1 | −107 … −101 | −0.1…0.0 / 14.5 | −1.2…0.0 / 180 |
| `11752` | walk forward | −5.5 … −1.0 | **0.00** | −0.5 / +0.4 | −9.4 … −8.9 | −117 … −111 | −0.5…−0.1 / 14.9 | −7.4…−1.2 / 186 |
| `11839` | run | −4.0 … 12.9 | **0.00** | −0.2 / +0.5 | −8.9 … −7.5 | −111 … −93 | −0.4…+1.2 / 15.0 | −4.0…+16.5 / 186 |
| `12877` | lying on the mat | −4.7 … −3.5 | **0.00** | +1.0 / +2.4 | −2.2 … −2.1 | −24 … −21 | −0.4…−0.3 / 7.5 | −2.5…+0.5 / 93 |
| `12092` | perched on the turnbuckle | 123.5 … 124.4 | **0.00** | 0.0 / 0.0 | −5.1 … −4.8 | −64 … −60 | +11.9…+12.0 / 19.6 | +148…+149 / 243 |

Pelvis delta and joint error against the simulation are **0** for §4 on every frame of every review clip. The
authored policies reach a maximum joint error of 6.5–24.1 cm (Austin) and 0.8–3.0 m (AKI). The uniform policy
also moves the pelvis, by up to 17 cm (Austin) and 2.1 m (AKI). The full per-clip table, including every pair
member, is `analysis.json → alignment`.

- steve_austin is grounded exactly, as the native mesh is.
- aki_man's feet are within ±0.5 cm when standing, walking or running.
- aki_man is up to +2.9 cm off in poses where its differently shaped foot or body is lowest: 15020, 15022, lying,
  and the pin receiver. This is its mesh, not the retarget.

![Locomotion and grounding](skinned-renderer-rig-packet/screenshots/locomotion_grounding.jpg)

### 6.2 Reviewed strike counter `15020/15021 → 15022/15023`

P1 is `[−0.10, 0, 0.80]` m / 180° and P2 is `[0.28, 0, −0.55]` m / 180°. The hold sits on part 1's base at frame 34
with a 0° end turn. *Hand* counts updates on which an actor hand or forearm face touches any receiver face.

| Bodies | P1 (35 updates): max core pairs / core updates / hand | P2 hold (30 updates): max core pairs / core updates / hand | Core series vs native |
| --- | --- | --- | --- |
| Native mesh (this harness) | **36** / 15 (0–8, 27–32) / 22 | **23** / 30 / 0 | — |
| Decision log §23, 2026-10-27 | 36 / 15 (0–8, 27–32) | 23 / 30 | identical, frame for frame |
| steve_austin §4 | 36 / 15 / 22 | 23 / 30 / 0 | **identical** |
| aki_man §4 | 30 / 16 / 23 | 36 / 30 / 25 | differs by up to 16 / 14 pairs |
| steve_austin actor → aki_man receiver | 31 / 14 / 22 | 22 / 30 / 0 | — |
| steve_austin at authored scale (uniform 1.097×) | 28 / 11 / 20 | 32 / 30 / 24 | differs by up to 32 / 17 |
| aki_man at authored scale (uniform 2.2×) | 95 / 5 / 1 | 81 / 30 / 9 | — |

The skinned-mesh alignment pending since decision log §§23–24 is now measured.
- With steve_austin at the skeleton-exact scale, the skinned renderer shows exactly the reviewed overlap. That
  includes the accepted continuous hold overlap with no hand grip.
- aki_man shows its own, different contact.
- The authored-scale variants move contact by up to 32 pairs. They are not acceptable.

![Strike counter](skinned-renderer-rig-packet/screenshots/strike_counter_15020_15023.jpg)

### 6.3 Lock-ups, pin and grab counter

Every pair was swept over all its frames: lock-ups 31 updates, pin and 108/109 17 updates. Cells give max core
pairs / updates with hand contact.

| Pair | Placement | Native | steve_austin §4 | aki_man §4 | Austin → aki_man | Austin authored uniform | AKI authored uniform |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Front lock-up 11905/11906 | `[0, 0, 0.74]` / 180° | 0 / 31 | 0 / 31 (identical) | 0 / 31 | 0 / 31 | **33** / 31 | **204** / 0 |
| Back lock-up 11909/11910 | `[0, 0, 0.70]` / 0° | 0 / 31 | 0 / 31 (identical) | 0 / 31 | 0 / 31 | 8 / 31 | 235 / 31 |
| Corner front lock-up 11913/11914 | `[0, 0, 0.70]` / 180° | 0 / 31 | 0 / 31 (identical) | 0 / 31 | **8** / 31 | 18 / 31 | 209 / 31 |
| Apron lock-up kind 8 11921/11922 | `[0, 0, 0.73]` / 180° | 0 / 31 | 0 / 31 (identical) | 0 / 31 | 0 / 31 | 39 / 31 | 199 / 0 |
| Pin approach 1 12256/12257 | `[0, 0, 0.96]` / 0° | 163 / 13 | 163 / 13 (identical) | 143 / 14 | 157 / 13 | 161 / 14 | 140 / 8 |
| Grab counter 108/109 11858/11859 | `[0, 0, 0.62]` / 180° | 0 / 7 | 0 / 7 (identical) | 0 / 7 | 0 / 7 | 23 / 7 | 215 / 10 |

- The pin is a lying cover, so its core contact is by design.
- The mixed corner lock-up's 8 pairs come from aki_man's wider receiver body against Austin's arms (§8.7).

Across all eight pairs, the contact sheets show no twisted wrist, ankle, elbow or knee, and no backwards torso or
head. Every body faces the way the native mesh does.

![Lock-ups and counters](skinned-renderer-rig-packet/screenshots/lockups_counters.jpg)

### 6.4 Model-derived hit radii (game units, `hitRadii.ts` rules)

| Source | Pelvis | UpperBody | Head | LeftUpperArm | LeftForearm | LeftFoot | Mean ratio to native |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Native animation mesh | 41.6 | 28.75 | 17.25 | 20.0 | 19.5 | 29.0 | 1.00 |
| **aki_man as authored (what the sandbox loads today)** | **91.5** | **63.3** | **41.3** | **44.0** | **46.2** | **63.8** | **2.10** |
| aki_man skeleton-exact | 41.6 | 28.75 | 18.75 | 20.0 | 21.0 | 29.0 | 0.96 (Neck 0) |
| steve_austin as authored | 45.6 | 31.5 | 18.9 | 21.9 | 21.4 | 31.8 | 1.10 |
| steve_austin skeleton-exact | 41.6 | 28.75 | 17.25 | 20.0 | 19.5 | 29.0 | 1.00 |
| andre_the_giant / chyna skeleton-exact | 50.7 / 32.5 | 30.0 / 22.5 | 18.0 / 17.25 | 22.0 / 13.0 | 22.5 / 13.5 | 29.0 / 24.0 | 1.09 / 0.83 |

[`CombatSandbox.vue`](../../src/ui/CombatSandbox.vue) passes `loadModelHitRadii("assets/characters/models/aki_man.glb")`
to `StrikePreview` for all four participants. Those radii describe a body 2.2× the size of the one a skinned
renderer would show (decision 8.3).

## 7. Babylon.js integration notes and gotchas

1. **Stop the embedded animations.** Load with
   `pluginOptions: { gltf: { animationStartMode: GLTFLoaderAnimationStartMode.NONE } }` and dispose
   `container.animationGroups`. With the defaults, the roster GLB starts `10_punch`, the first of its 119 groups,
   and a written bone rotation is overwritten on the next `scene.render()` (measured).
2. **Culling.** Skinned bounding boxes stay at the bind pose. With the pelvis 3.3 m away, the box centre stayed at
   x = 0. Set `mesh.alwaysSelectAsActiveMesh = true` on each wrestler's primitives; it costs little for four
   bodies. `refreshBoundingInfo({ applySkeleton: true })` also works but skins on the CPU each call.
3. **Keep the right-handed scene.** The spec relies on `useRightHandedSystem = true`, which `CombatDebugScene`
   already sets, so `__root__` stays the identity. In a left-handed scene the loader inserts a 180° Y turn and a
   `(1, 1, −1)` scale, and simulation coordinates would need converting.
4. **Primitive split.** Babylon makes one mesh per glTF primitive: 13 for Austin, 20 for AKI Man. Each bone's
   `_index` is the glTF skin-joint index, so `matricesIndices` refer to it, not to the bone's position in
   `skeleton.bones`.
5. **Materials** load as `PBRMaterial`: metallic 0, roughness 1, `transparencyMode` ALPHATEST, cutoff 0.05 on the
   roster, `backFaceCulling` false. Roster textures sample with NEAREST (`samplingMode` 4), which keeps the N64
   pixel look.
6. **Lighting.** In Chromium/WebGL ([sheet](skinned-renderer-rig-packet/screenshots/babylon_lighting.jpg)), the
   wrestler-pixel luma means are:

   | Setup | Luma mean | Pixels below 40 |
   | --- | --- | --- |
   | A: today's single `HemisphericLight` (intensity 1, black ground colour) | **82.7** | 29% |
   | B: hemispheric 0.55 + ground colour 0.35 + directional key 1.6 | 90.5 | 25% |
   | C: unlit materials | 108.5 | 24% |

   Setup A is usable but renders vertical fronts at about half intensity and undersides near black. There is no
   environment texture in the repo, so PBR gets no image-based fill.
7. **Shader readiness.** PBR shaders compile asynchronously, and a mesh whose material is not ready is skipped.
   The first lighting capture was empty for that reason. Wait for `scene.whenReadyAsync()` before trusting the
   first frames or screenshots, for example in the Package F browser gate.
8. **Loading cost.** Babylon parsed the 5.9 MB `steve_austin.glb`, with its 119 animation groups, in about 0.14 s
   in Node. Dispose the groups after load.

![Babylon lighting](skinned-renderer-rig-packet/screenshots/babylon_lighting.jpg)

## 8. Decisions needed before integration

1. **Scale normalization policy.** Recommended: **skeleton-exact for every model** (`u = 0.01`: wrapper scale
   0.91185 for the Austin rig, 0.454545 for this aki_man). It is the only policy with zero foot and joint error
   that preserves the reviewed contacts.
   - Per-character size (for example a larger andre_the_giant) cannot come from skeleton scale. Without new
     placement reviews it would break every approved placement.
   - All roster GLBs already share Austin's skeleton. Their visible size differences come from the meshes
     (1.75–1.77 m).
2. **Which AKI Man file.** The committed `aki_man.glb` on this branch is the legacy 0.022 export (94 KB). The
   main checkout has an *uncommitted* replacement (4.1 MB), apparently the CHAR-01 Austin-rig rebuild. It is not
   on this branch and was not audited here. §4 handles either, because `φ_N`, `s_N` and `B` are read from the
   file. Choose:
   - (a) keep the legacy file and normalize at runtime;
   - (b) commit the rebuild and its hit-size fixture first.

   The missing Neck part (radius 0) is a separate question for either choice.
3. **Hit-bounds source.** Today the radii come from aki_man at authored scale (2.10× the native body). Recommended:
   derive them from each participant's rendered model under the same normalization, as character-cleanup-plan's
   model metadata contract requires. This **changes gameplay**: strike reach and hit tests shrink by about half.
   It needs approval, test updates and probably its own package.
4. **Default sandbox wrestler models for P1–P4.** The preview's profiles (The Rock, Steve Austin, Undertaker,
   Kane) have no matching GLBs except Austin. Options:
   - (a) **steve_austin for all four.** This exactly matches every reviewed placement; tint per player.
   - (b) **steve_austin / chris_jericho / andre_the_giant / chyna.** Shape variety; chris_jericho differs from the
     native body only at the head.
   - (c) Keep aki_man as P1–P4 or as a toggle. Its contacts differ (§6.2–6.3).

   Recommended: (a) as the alignment default, with (b) behind a sandbox selector.
5. **Debug-skeleton overlay default.** Recommended: off once meshes load, with a toggle. Keep the heading and focus
   lines. Draw the overlay from the skinned rig's bones (§4.7) so it never disagrees with the mesh.
6. **Lighting.** Choose one:
   - **B**, key + fill: recommended for depth while keeping PBR;
   - **C**, unlit: closest to flat N64 colour, independent of lights;
   - **A**, keep today's light.

   Optionally add an environment texture later, as a new asset.
7. **Body-shape contact differences.** aki_man, chyna and andre_the_giant meshes differ from the reviewed native
   body. For example aki_man is 30 vs 36 core pairs at P1, a mixed corner lock-up has 8 core pairs, and chyna's
   feet are up to 2.3 cm off. Choose:
   - (a) accept these as cosmetic, with placements staying reviewed on the Austin body;
   - (b) require per-model placement reviews.

   Recommended: (a).
8. **Runtime data path.** Choose:
   - **form L local channels** with local slerp (recommended: exact at ticks, constant bone lengths);
   - **form W world rotations** (simpler snapshot, but up to 25.6 mm of mid-tick bone shortening).

   Either needs the optional `AnimationClip` field and the `Body` snapshots of §4.6.
9. **Embedded roster animations.** Recommended: dispose the 119 groups at load. Stripping them from the GLBs would
   save about 5 MB per file, but it is an asset change for a separate task.
10. **Fallback.** Clips without rotation data (hand-built test fixtures, missing data) should fall back to today's
    skeleton lines, never to a guessed pose.

## 9. Reproduce

Run from the repository root, with Python ≥ 3.11 + numpy + Pillow, Node 22, Blender 5.0.1, and Chromium 1254 for
the lighting step. `<tmp>` is any scratch directory outside the repo.

```sh
python3 -I docs/characters/skinned-renderer-rig-packet/scripts/audit.py --fixture-dir <tmp>/fixtures
/opt/blender/blender -b --factory-startup --python \
  docs/characters/skinned-renderer-rig-packet/scripts/blender_review.py -- study <tmp>/blender_study.json
python3 -I docs/characters/skinned-renderer-rig-packet/scripts/babylon_runs.py <tmp>/fixtures <tmp>/babylon.json
(cd docs/characters/skinned-renderer-rig-packet/scripts && \
  PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=~/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome \
  node babylon_lighting.mjs <tmp>/lighting)
python3 -I docs/characters/skinned-renderer-rig-packet/scripts/build_lighting_sheet.py <tmp>/lighting
python3 -I docs/characters/skinned-renderer-rig-packet/scripts/audit.py --blender <tmp>/blender_study.json \
  --babylon <tmp>/babylon.json --lighting <tmp>/lighting/lighting.json
/opt/blender/blender -b --factory-startup --python \
  docs/characters/skinned-renderer-rig-packet/scripts/blender_review.py -- render
python3 -I docs/characters/skinned-renderer-rig-packet/scripts/build_sheets.py --delete-raw
```

Timings: about 1 minute per audit, 11 s for the study, 11 s for the Babylon matrix, 11 s for the renders, and
3 s for lighting. Live review in Blender, through MCP or the text editor:

```python
VPG_SCRIPTS = "<repo>/docs/characters/skinned-renderer-rig-packet/scripts"
g = {"__name__": "vpg_live", "VPG_SCRIPTS": VPG_SCRIPTS}
exec(open(VPG_SCRIPTS + "/blender_review.py").read(), g)
g["show_panel"]("strike_counter_15020_15023", 3)   # any sheet / panel from sheet_plan()
```

## 10. Limits

- Nothing ran on a hardware GPU. The WebGL renders used swiftshader. Skinning was verified on Babylon's CPU path
  (`getPositionData(true)`), which uses the same bone matrices as the GPU path.
- What lies between ticks is not measurable from the 30 Hz data. Form L assumes glTF LINEAR interpolation of the
  local channels.
- Only steve_austin and aki_man were swept over all 21 clips. andre_the_giant, chris_jericho and chyna were checked
  on three clips, and the rest of the roster through the bit-identical rig audit.
- The contact sheets show sampled frames. The numbers cover every frame.
- No browser or Package F test was added or run against a skinned renderer, because none exists yet. The
  [handoff](../HANDOFF.md) and [character cleanup plan](character-cleanup-plan.md) remain the owners of the renderer
  and character-data tasks.
