# AKI Man on Austin's rig (CHAR-01)

Completed **2026-11-27** by Claude Opus 5.5 with Blender 5.0.1 over MCP.
[Implementation plan](../IMPLEMENTATION-PLAN.md#the-queue) step 3;
[decision log §44](../combat/IMPLEMENTATION-DECISIONS.md#44-aki-man-on-austins-rig--2026-11-27).

`assets/characters/models/aki_man.glb` was rebuilt on Steve Austin's rig, like
the 21 roster models rebuilt on 2026-10-26. CHAR-01 temporarily kept the old
export byte-for-byte as the sandbox hit-size fixture. The measurements and
screenshots below record that checkpoint. CHAR-02 uses the rebuilt models for
hit sizes and gives AKI Man the roster's hidden Neck quad.

## What the rebuild does

[`tools/rebuild-character-on-austin-rig.mjs`](../../tools/rebuild-character-on-austin-rig.mjs)
is a dependency-free Node script that replaces the 2026-10-26 scratchpad
converter. Reproduce the original rebuild in a scratch directory using the
legacy export in Git:

```sh
vpg_rebuild_dir=$(mktemp -d)
git show d6cdd0a2:assets/characters/models/aki_man.glb > "$vpg_rebuild_dir/aki_man_2x.glb"
node tools/rebuild-character-on-austin-rig.mjs \
  "$vpg_rebuild_dir/aki_man_2x.glb" "$vpg_rebuild_dir/aki_man.glb" \
  --name akiman --mesh-name AkiMan --report "$vpg_rebuild_dir/rebuild-report.json"
```

Add `--neck-quad` to reproduce the CHAR-02 model.

- **Rig and animations:** Austin's 22 nodes, skin, inverse binds, scenes,
  sampler and all 119 animations are copied unchanged. The accessor and buffer
  bytes are identical; only indices and offsets move. Austin's shared animation
  inputs are kept as they are. Only the root and mesh nodes are renamed
  (`akiman`, `akiman_mesh`; mesh `AkiMan`, skin `akiman`).
- **Mesh:** both files bind their mesh in world space: each inverse bind is the
  inverse of its joint's bind matrix. The two raw rigs agree to within 1.5×10⁻⁵
  raw units. One matrix therefore maps every vertex: Austin's root times the
  inverse of the old root, `(x, y, z) → (−x, y, −z) × 0.4984869`
  (0.0109667 / 0.022 and a 180° turn about +Y). Normals turn the same way.
  Weights stay rigid, with joints matched by name; the skin joint order is
  already Austin's.
- **Textures:** each of the 20 parts used UVs between 2 and 5 with repeat or
  mirrored-repeat wraps and linear filtering. The tool takes the whole UV tiles
  each part touches, rounds the tile counts up to powers of two, and resamples
  those tiles at 8× bilinearly with the source's wraps. The UVs are remapped
  into 0–1. Austin's nearest sampler then keeps the source's filtered look.
  Every material copies Austin's (`MASK`, cutoff 0.05, double-sided,
  metallic 0). The source textures have no transparent texels.
- **Generator text:** "VPG character rebuild on the Steve Austin rig
  (tools/rebuild-character-on-austin-rig.mjs)". There is no "local reference
  only" text.

The tool re-reads its output before writing and exits non-zero unless every
check below passes. Two runs produced the same SHA-256 (`7480d20b…bc08bd`,
4,114,460 bytes). The source keeps its SHA-256 `5ebd18f2…120be3`, which matches
`HEAD`.

## Checks

|Check|Result|
|---|---|
|Rig byte identity with `steve_austin.glb` (nodes except two names, skin joints, inverse binds, scenes, sampler, 119 animations' channels and data)|All identical|
|Bind-pose mesh vs. the legacy mesh mapped by the root-to-root matrix|Max **0.00015 mm**, under 0.001 mm|
|Mesh in all **5,077 keyframe poses** of Austin's 119 animations vs. the legacy mesh posed with the same node values and mapped|Max **0.00033 mm** (`standing_clothesline` at 0 s), under 0.001 mm|
|Joint positions vs. Austin in those poses|0 mm|
|Separate Python skinning (numpy) of the bind pose|Max 0.00014 mm|
|Baked texture, nearest lookup at the new UVs, vs. the source, bilinear lookup with its wraps at the old UVs (four points per triangle)|Mean difference **0.95** of 255; 99th percentile 11.1; max 16.6 at sharp edges (1/8-texel sampling)|
|Height (bind pose)|Rebuilt **1.952 m**; Austin 1.941 m; legacy 3.916 m|
|`numericHitRadii` (see below)|Loads; every bone within 10% of Austin's except Neck|

CHAR-01 hit sizes in game units, measured at the authored scale. The rebuilt sizes are the
legacy sizes × 0.4984869 exactly (legacy / rebuilt = 2.006071):

|Joint|Rebuilt|Austin|Legacy|Joint|Rebuilt|Austin|Legacy|
|---|---|---|---|---|---|---|---|
|1 pelvis|45.62|45.62|91.52|11 left forearm|23.03|21.39|46.20|
|2 lower abdomen|27.97|27.97|56.10|12 left upper arm|21.93|21.93|44.00|
|3 upper body|31.53|31.53|63.25|13 right lower leg|24.13|24.13|48.40|
|4 neck|**0**|5.48|0|14 right upper leg|27.42|26.32|55.00|
|5 head|20.56|18.92|41.25|15 right foot|23.85|23.85|47.85|
|6 left lower leg|24.13|24.13|48.40|16 right forearm|23.03|21.39|46.20|
|7 left upper leg|27.42|26.32|55.00|17 right hand|12.06|13.16|24.20|
|8 left foot|31.80|31.80|63.80|18 right fingers|10.97|10.97|22.00|
|9 left hand|12.06|13.16|24.20|19 right upper arm|21.93|21.93|44.00|
|10 left fingers|10.97|10.97|22.00| | | | |

`tests/combat/hitRadii.test.ts` checks the current model sizes and verifies
Austin's nodes, skin joints, inverse binds, sampler and 119 animation names.

## Contact sheet

![Austin, rebuilt AKI Man and legacy AKI Man at rest, in a strike, a grapple and a get-up](aki-man-rebuild/screenshots/contact-sheet.jpg)

Rows: rest (bind pose), `austin_punch` at 0.5 s, `suplex` at 1.5 s and clip
12153 (getting-up-kind-1) at 0.5 s. The legacy column is shown at Austin's root
scale and turn, so shapes compare one-to-one. The rebuilt and legacy models
match in shape, deformation and texture in every pose.

![As stored: rebuilt AKI Man beside the legacy file at its stored 0.022 root](aki-man-rebuild/screenshots/as-stored.jpg)

The legacy file as stored is twice the size and faces the other way from
Austin's rig.

To reproduce the sheet, run these from the repository root after rebuilding:

```sh
node docs/characters/aki-man-rebuild/scripts/pose_models.mjs "$vpg_rebuild_dir/posed" \
  "$vpg_rebuild_dir/aki_man_2x.glb" "$vpg_rebuild_dir/aki_man.glb"
blender -b --python docs/characters/aki-man-rebuild/scripts/blender_contact_sheet.py -- <posed dir> <render dir>
python3 docs/characters/aki-man-rebuild/scripts/sheet.py <render dir> docs/characters/aki-man-rebuild/screenshots
```

`pose_models.mjs` writes scratch copies of the three models. Each copy holds
one four-key STEP animation with identical raw node values for all three. This
session ran the Blender functions over MCP in short calls, inside a new
`CHAR01_contact` scene, then removed that scene. Workbench is unsuitable: it
ignores the glTF importer's mirrored-repeat UV nodes and draws the legacy
textures wrongly. EEVEE draws them correctly.

## Findings for later steps

DEV-04's [skin-binding packet](../animations/skin-binding-packet.md) measured
the last two findings across every fixture clip; they hold, with the clips' six
animated bone translations added.

- **AKI Man has no Neck hit size (0).** His mesh has no vertices on the Neck
  bone, before and after the rebuild. Austin's mesh has some, and every
  rebuilt roster model carries the hidden 4-vertex Neck quad from its source
  export. The legacy fixture applied that 0 to every sandbox wrestler during
  CHAR-01. The user chose to add the quad to AKI Man in CHAR-02.
- **Austin's animations turn the Pelvis 180° from the bind pose.** In the
  embedded animations the Pelvis rotation is Y180 × the clip's rotation, and the
  root carries another 180°. Animated characters therefore face the opposite
  way from the bind pose. The animations' Pelvis height counts from the floor
  (clip metres ÷ 0.01, for example 90 raw). In the bind pose the root origin is
  at the waist, with the feet at −0.965 m. This is **DEV-04**'s mapping work.
- **Clip-to-rig conventions:** Pelvis = Y180 × q; upper arms and upper legs =
  q × X180; the rest of each limb = X180⁻¹ × q × X180; spine, neck and head
  unchanged. These reproduce the embedded `austin_punch` from the
  `austin-punch` clip exactly at its first and last keys. Mid-swing the two
  differ by up to 0.16 per quaternion component; the embedded copy is a 24 fps
  resample, not an exact copy of the numeric clip. DEV-04 should treat the
  numeric clips as the authority, as the settled decisions already do.
