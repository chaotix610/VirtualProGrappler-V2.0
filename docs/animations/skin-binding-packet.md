# Skin-binding packet (DEV-04)

Completed **2026-11-27** by Claude Opus 5.5 with Blender 5.0.1 over MCP.
[Skinned-renderer integration](../combat/IMPLEMENTATION-DECISIONS.md#33-skinned-mesh-combat-renderer-and-aki-man-rig-rebuild--2026-11-28).

This packet maps the simulation's state onto the skin of
`assets/characters/models/steve_austin.glb` and `aki_man.glb`. Both use
Austin's rig since CHAR-01. The mapping reproduces the simulation's 19 joints
to within a millionth of a millimetre at every update of all 477 clips the
dev tool loads. It does so at six headings, with root motion on and off.
Austin's mesh skinned this way equals, vertex for vertex, the Austin mesh
embedded in each clip, which is the mesh every placement review fitted
against. Nothing in `src/` changed. DEV-05 builds the renderer from this.

The models' authored root scale is **9.67% larger** than the simulation's
skeleton. CHAR-02 approved the simulation scale for the visible meshes
and hit bounds. [Scale measurement](#scale-a-decision-for-the-user)

## The mapping

The simulation draws wrestler *w* at
`world joint = body.position + rotate(localJoint, body.yaw)`
([`body.ts`](../../src/game/combat/body.ts)). Here `localJoint` is the clip
node's world position × 100. With root motion on, the pelvis x/z stays at the
first sample's value and `body.position` carries the travel
(`AnimationPlayer.localJoints`). Yaw turns +Z toward +X about +Y,
right-handed, so simulation axes are glTF axes in game units (÷ 100 for
metres). A character model shows exactly those joints when:

|Node|Transform|
|---|---|
|Per-wrestler parent|`T(position / 100) · R_y(yaw)`|
|Model root (`steveaustin` / `akiman`)|Authored rotation Y180; scale **0.01** (authored 0.0109667, see below)|
|`Pelvis`|Rotation `Y180⁻¹ · q`; translation `(−x, y, −z) / 0.01`, with x/z from sample 0 when root motion is on|
|`LowerAbdomen`, `UpperBody`, `Neck`, `Head`|Rotation `q`; translation `t / 0.01`|
|`LeftUpperArm`, `RightUpperArm`, `LeftUpperLeg`, `RightUpperLeg`|Rotation `q · X180`; translation `t / 0.01`|
|Forearms, hands, fingers, lower legs, feet|Rotation `X180⁻¹ · q · X180`; translation `X180⁻¹ · t / 0.01`|

`q` and `t` are the clip node's local rotation and translation at the sample
the simulation shows. That sample is
`clamp(floor(player.frame), 0, playedHalfFrames)`. Joint order is the catalog
skeleton's; clip names map to rig names in
[`skin_mapping.mjs`](skin-binding-packet/scripts/skin_mapping.mjs) (`pelvis`
→ `Pelvis`, `left-upper-arm` → `LeftUpperArm`, …). That file implements the
mapping as pure functions for DEV-05 to port.

Why each rule holds:

- **Pelvis and root.** The rig's root turns 180° about Y and its raw data
  faces +Z, so the bind pose faces −Z. The Pelvis rotation cancels that turn.
  Posed, the character faces +Z like the clips, and yaw 0 faces +Z. This is
  CHAR-01's "Pelvis = Y180 × q" (Y180⁻¹ is the same rotation). The Pelvis
  translation is measured in the root's turned frame, hence (−x, y, −z).
- **Limbs.** The rig's upper arms and legs rest turned X180, with children
  pointing along +Y. In the clips every bone rests unturned, with limbs
  pointing along −Y. The conjugations carry that constant change of frame
  down each limb, and child offsets inside a turned bone flip y and z.
- **Translations.** The clips animate six translations: the pelvis plus
  `lower-abdomen`, `upper-body`, both upper legs and both upper arms, which
  move up to 1.5 cm from rest. The simulation's joints include them, so the
  renderer must apply them. CHAR-01's posing script applied only the pelvis's;
  that does not affect its findings.
- **Origin.** In the bind pose the root origin is at the waist, 0.11 m below
  the pelvis, and the feet are at −0.965 m. Posed, the Pelvis translation
  counts from the floor, so the root origin is the floor point and the parent
  goes at `body.position` (y = 90 on the mat).

## Checks

[`verify_binding.mjs`](skin-binding-packet/scripts/verify_binding.mjs) loads
the real `catalog`, `strikeClips`, `animations`, `AnimationPlayer`, `Body` and
`rotate` through Vite SSR. It plays every clip the
[DEV-01 fixture](../combat/MATCH-DEV-TOOL-CONTRACT.md) loads (Austin's moveset for both
participants: **477 files**), applying root motion as `PairedMoves.update`
does, at headings 0°, 37.5°, 90°, 180°, 251° and 315°, with root motion on and
off. The approved recovery, ground and lock-up clips are all in that set. Only
the drag's unused short variants (12332/3, 12340/1, 12348/9, 12356/7) have no
identity. Results: [`results.json`](skin-binding-packet/results.json).

|Check|Result|
|---|---|
|Model joints (render scale 0.01) vs `Body.joints`, **203,652 updates**|Max **2.1 × 10⁻⁵** game units (0.0002 mm)|
|AKI Man's joints vs Austin's under the same pose|0 (same rig)|
|Austin model mesh vs the clip's embedded mesh, skinned at the same updates (headings 37.5° and 251°, root motion on)|Max **6.2 × 10⁻⁵** units (0.0006 mm)|
|Vertex correspondence in the stance|408 distinct positions in each mesh; nearest-vertex distance ≤ 0.00044 mm both ways; **every vertex on the same bone**. The model's 708 vertices repeat 8 head and 2 hand positions more than the clip's 698 (UV seams)|
|Blender: importer-posed bone heads vs the simulation joints (16 panels × 2 wrestlers × 19 joints)|Max **6.8 × 10⁻⁶ m** (0.007 mm)|
|Facing: toes' bearing from the ankles in the clips' rest pose, every heading|Austin: equals the heading. AKI: heading + 4.9° (his shoes are modelled slightly turned)|
|Floor contact, standing stance on the mat|Lowest vertex 1.7 mm below the mat (Austin and the clip mesh), 1.8 mm (AKI)|
|Model joints at the **authored** root scale vs `Body.joints`|Median 14.8 cm per clip; stance head **14.5 cm** high; lock-up hands about 15 cm; worst 27.7 cm with root motion (17504's fingers), 32.4 cm without (13240's foot)|

## Scale: a decision for the user

The character GLBs store raw units under a root scale of **0.0109667**. The
clips store metres, and their skeleton and embedded mesh match the models'
raw data at **0.01** per raw unit. That is the simulation's scale: game units
are centimetres, and every placement, contact band and mesh review was fitted
on those clips. At the authored scale the models are 9.67% larger than the
skeleton they are posed by:

|Bind-pose height|At 0.01 (simulation)|At 0.0109667 (authored)|Billed|
|---|---|---|---|
|Steve Austin|1.770 m (the clip mesh: 1.77 m)|1.941 m|6'2" (1.88 m)|
|AKI Man|1.780 m|1.952 m|6'1" (1.85 m)|

**CHAR-02 approved an effective root scale of 0.01 for both models.**
That means multiplying the authored scale by 0.911852 as a render-only
adjustment, the parent transform the
[character cleanup plan](../characters/character-cleanup-plan.md#model-metadata-contract)
proposes. Then the meshes sit on the simulation joints and match what every
placement review saw. No GLB, clip or simulation value changes.
At the authored scale, joints miss the meshes by 15 cm in a lock-up, and
paired moves show overlaps and gaps the reviews never saw. Rescaling the
simulation instead would invalidate every fitted placement.

CHAR-02 computes hit sizes at the same 0.01 scale in `loadModelHitRadii`.
Austin's pelvis radius is 41.6 cm at this scale and his 1.77 m model height
is about 11 cm below his billed height. DEV-05 uses 0.01 for the visible
meshes. The decision is recorded in
[CHAR-02 integration](../combat/IMPLEMENTATION-DECISIONS.md#35-wave-2-char-02-normalized-hit-radii-m10-cpu-ai-match-director-dev-06-blending-and-ground-drag--2026-11-28).

## Contact sheets

![Austin and AKI Man skinned at render scale 0.01 with the simulation's joints overlaid, five moves at headings 0, 90 and 225 degrees](skin-binding-packet/screenshots/headings.jpg)

Each panel is posed by the simulation code at a fixed camera. Orange is Austin
(P1) and cyan is AKI Man (P2): the 19 `Body.joints` and their bones, drawn
over the skinned meshes. Yellow is the actor's heading. Red +X and blue +Z are
the simulation's axes. The rows are Austin Punch (slot 188, file 15198) at its
reach; the front lock-up at its approved 0.63 m / 180°; the suplex
13235/13236 at its catalog placement with the receiver highest; AKI getting up
(12153); and the back-hold release 11911/11912 at its last sample, with root
motion carried in the base. Skeletons and meshes coincide in every panel.
Facing follows the heading, and both wrestlers stand on the mat.

![Bind pose vs the clips' rest pose, the stance at both scales beside the clip mesh, and the lock-up at both scales](skin-binding-packet/screenshots/scale-and-axes.jpg)

The scale and axes sheet shows four panels:

- **Top left:** as stored, with no pose. The clips' rest faces +Z with its
  feet on the mat. Austin's bind pose faces −Z, and with its origin at the
  waist it sinks into the mat.
- **Top right:** the stance at the authored scale, at 0.01 and as the clip's
  own mesh. Only the authored figure misses its joints, with the top of its
  head 16 cm higher (181 vs. 165 cm above the mat).
- **Bottom:** the lock-up at both scales.

## Findings

**Asset findings** (the GLB files):

1. **Authored root scale 0.0109667 vs the simulation's 0.01**, as above. The
   fix can be render-only; the files need not change.
2. **The bind pose cannot be shown.** It faces −Z with its origin at the
   waist. The renderer must apply a clip pose before a model's first visible
   frame.
3. **The 119 embedded animations and the `root_motion` node are not
   authoritative.** They differ from the numeric clips mid-swing (CHAR-01).
   Babylon's glTF loader (9.30.0, installed) starts the first animation group
   by default (`animationStartMode` FIRST), which would play Austin's
   `10_punch`. DEV-05 must load with that set to NONE and never drive
   `root_motion`.
4. **AKI Man's Neck hit bounds.** CHAR-02 added the roster's hidden
   four-vertex quad, giving him a 5 cm Neck radius at the approved scale.
5. **AKI's shoes point 4.9° off his heading** on average, measured toe from
   ankle in the rest pose. This is cosmetic mesh shape, not binding.
6. **No skin defects.** Austin's model binding is the clips' embedded mesh ×
   1.09667, turned 180°, with every vertex on the same bone. AKI's binding is
   rigid and on the same rig. Both stand on the mat.

**Simulation and renderer interface gaps** (inputs for DEV-05; no rule
changes):

1. **Rotations are discarded.** `numericClip` keeps only world joint
   positions. Positions cannot recover the skin pose: twist about a bone is
   lost, and head, feet and fingers have no child to aim at. DEV-05 needs
   each clip's local rotations and its six animated translations per sample.
   Decode them in `src/data` next to the positions, Babylon-free, keyed by clip
   file and sample.
2. **No render snapshot.** `samplePose` stores world points
   (`pose`/`previousPose`). `previousPosition`/`previousYaw` are written at
   each member's update instead, and nothing records the previous clip and
   sample. To interpolate between ticks, capture at `samplePose` the position,
   yaw, clip file, sample and root-motion flag, for the current and previous
   tick. Blending across a clip change belongs to DEV-06.
3. **Read the sample index and root-motion flag from the player.** The sample
   is `clamp(floor(frame), 0, playedHalfFrames)` with
   `frame = loop ? elapsed % length : min(elapsed, length)`. The pelvis x/z is
   sample 0's when `rootMotion` is on, and the sample's own when it is off.
4. **Handedness.** The mapping assumes glTF axes map directly to the scene, as
   in `CombatDebugScene`'s right-handed Babylon scene. A left-handed scene
   adds the loader's conversion root, and the parent transform must account
   for it.

**Placement gaps: none new.** The mapping is per wrestler, so a pair renders
exactly where the simulation places it. The known visual limitations (the
accepted 15023 overlap, the t9 and link-handoff pops) are unchanged and belong
to DEV-06.

## Reproduce

Run these from the repository root. The first two write only their named
outputs. The third needs Blender 5.0, either headless or by running its
functions over MCP in short calls; the script's header describes both.

```sh
node docs/animations/skin-binding-packet/scripts/verify_binding.mjs            # results.json (~25 s)
node docs/animations/skin-binding-packet/scripts/pose_scene.mjs <posed dir>    # posed GLBs + panels.json
blender -b --python docs/animations/skin-binding-packet/scripts/blender_contact_sheet.py -- <posed dir> <render dir>
python3 docs/animations/skin-binding-packet/scripts/sheet.py <render dir> <posed dir>/panels.json docs/animations/skin-binding-packet/screenshots
```

`pose_scene.mjs` writes scratch copies of the two models and of the stance
clip. Each copy holds one STEP animation with a key per panel, covering the
root transform and the 19 joints. [`panels.json`](skin-binding-packet/panels.json)
records each panel's clips, samples, positions, yaws and simulation joints.
`blender_contact_sheet.py` runs `check_joints()` before rendering and stops if
Blender's posed joints are more than 0.1 mm from the simulation's. This session
ran it over MCP in a new `DEV04_contact` scene. Its renders matched the
working renders, apart from shading noise on under 1% of pixels in three
panels. The scene was then removed with `remove_scene()`, leaving the user's
Blender scene as it was. Renders use EEVEE with the Standard view transform.
