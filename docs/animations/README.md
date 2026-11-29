# Animations

Implementation status reviewed **2026-10-26**; recovery and end-turn notes updated **2026-11-23**; drag and pick-up files added **2026-11-25**. See the
[project handoff](../HANDOFF.md) for current blockers, validation and next steps.

Animations are stored as individual skinned GLB files, described by an animation
catalog, and referenced by the combat move catalog. A two-wrestler move normally
has separate clips for the **actor** performing it and the **target** receiving it.

The catalog and assets exist today. The combat sandbox loads numeric GLB joint
samples, displays ring-locomotion skeletons and interpolates between simulation
poses. Its data inspector loads individual move clips on demand. Skinned
character rendering and blending remain future work; the
[skin-binding packet](skin-binding-packet.md) (DEV-04) maps numeric samples
onto the character rigs exactly. Paired playback is
implemented for strike counters, the grappling core and mat holds/ground
moves/rollovers. Ground slots 236–251 and 155–158 and their available hold/pin
continuations are included in the preview preload, as is the approved in-ring
front lock-up slice: lock-up 11905/11906, release 11907/11908, the front
table, its reversal variants and slot 70 with their continuations (see the
[grapple source packet](grapple-source-packet.md)), and the approved recovery
clips: 28 lying poses, four get-ups, the kneel-to-standing clip and the dazed
and doubled-over pairs (see the [recovery source packet](recovery-source-packet.md)).
The ground setup 12168, the rollover pairs 12358–12373 and the drag's 24 files
(12326–12355, found in `unidentified/` and moved to `shared/ground/dragging/`
on 2026-11-25; see the [drag source packet](drag-source-packet.md)) are
preloaded too.
Missing placement or
setup/release/crawl/cover selections are reported explicitly; fixture playback
does not establish production selectors or visual alignment.

## Files and directories

| Location | Purpose |
| --- | --- |
| [`data/animations/animations.json`](../../data/animations/animations.json) | Clip identities, paths, timing, skeleton, move references, and pairing metadata |
| `assets/animations/moves/` | Clips associated with moves, organized by category |
| `assets/animations/shared/` | Common engine clips, organized by activity and position |
| [`data/combat/moves.json`](../../data/combat/moves.json) | Moves and their actor/target animation references |
| [`data/combat/move-slots.json`](../../data/combat/move-slots.json) | Slots to which moves can be assigned |
| [`data/schemas/animations.schema.json`](../../data/schemas/animations.schema.json) | Animation catalog validation rules |

`moves/` includes grapples, strikes, taunts, walking styles, and other move
categories. `shared/` includes standing, walking, running, hit reactions,
getting up, lock-ups, pinning, and other common actions. A clip's group describes
its catalog organization; it does not itself specify whether playback loops.

See [Resource layout](../resource-layout.md) for conventions shared across domains.

## Finding a clip

Each entry in the catalog's `animations` array describes one GLB. These fields
identify the same resource in different contexts:

| Field | Example | Meaning |
| --- | --- | --- |
| `id` | `slap` | Unique clip ID, without the extension |
| `filename` | `slap.glb` | Reference used by the move catalog |
| `directory` | `moves/grappling/front-grapple` | Folder within the animation assets |
| `path` | `moves/grappling/front-grapple/slap.glb` | Path relative to `assets/animations/` |
| `name` | `Slap` | Display label |
| `group` | `moves` | Top-level asset group: `moves` or `shared` |
| `role` | `actor` | `actor`, `target`, or JSON `null` for shared clips |

Despite their names, `actor_animation_id` and `target_animation_id` in
`moves.json` contain **filenames**, including `.glb`. Resolve those against
catalog entries by `filename`, then use the entry's `path` to locate the asset.
Move IDs use underscores, while animation IDs use hyphens; use the explicit
references rather than deriving one from the other.

For example:

```text
move_id: slap
  actor_animation_id: slap.glb
    -> catalog id: slap
    -> assets/animations/moves/grappling/front-grapple/slap.glb
  target_animation_id: slap-target.glb
    -> catalog id: slap-target
    -> assets/animations/moves/grappling/front-grapple/slap-target.glb
```

The move catalog uses the literal string `"null"` when it has no animation
reference. This differs from JSON `null` used for a shared animation's `role`.
A missing target clip does not specify which reaction should play; that decision
belongs to the combat rules. Ordinary strikes already use generic receiver
reactions; paired moves still require their verified actor/receiver files.

Some running and Irish whip grapples start with shared lead-in animations.
Their move references identify the move itself, rather than the lead-in.
`slot_animation_overrides` is currently empty for the imported No Mercy data.

## Timing and sampling

The exported clips preserve the source game's timing:

- Source keyframes are stored at 15 per second.
- The source game advances one **half frame** per update at 30 updates per second.
- GLBs are baked at 30 samples per second, with linear interpolation.
- Samples include both half frame zero and the final played half frame.

The catalog records:

```text
samples = played_half_frames + 1
duration_seconds = played_half_frames / 30
```

`duration_seconds` is rounded to four decimal places. For example,
`standing-movement-style-0` has 16 source keyframes, 30 played half frames,
31 baked samples, and a duration of 1 second.

`keyframes` counts source keyframes; `samples` counts baked GLB samples. Neither
is a renderer frame count. The implemented `AnimationPlayer` advances one
gameplay half-frame per 30 Hz update; the renderer interpolates the previous and
current numeric poses independently. The browser need not render at 30 FPS.

These fields describe clip length. They do not define hit events, damage frames,
counter windows, looping, playback speed, or transitions. Those behaviors need
runtime rules or additional metadata.

**Combat timing decision:** the research timing CSVs and exported clip lengths are
not always equal. For 1,499 of the 3,126 mapped move clips, the CSV length is one
update longer than `played_half_frames`; shared clips also show differences.
For example, walk style 0 is 25 in `nm-engine-animations.csv`, but 24 in this
catalog and its GLB. The equations above describe the actual export. The
user-approved rule is to use **CSV gameplay timing**, sample the GLB at its
normal rate and **hold its final sample** for any extra gameplay update; see
[MOVE-SYSTEM.md §13](../combat/MOVE-SYSTEM.md#13-open-decisions). Do not stretch
the clip or shorten the gameplay timer to make them agree.

## Numeric animation file identities

The combat reference data uses No Mercy's numeric animation files; this catalog
uses GLB ids. The data adapters join `animations[].moves[]` **record + role** to
`nm-move-data.csv`'s attacker/receiver file. That provides 3,126 unambiguous
mappings in the inspected data. Detect masters' no-animation sentinel pair
13090/13091 before trying to resolve it as real clips.

Shared clips need a reviewed explicit mapping, not a runtime filename guess.
There are 828 shared catalog clips, while `nm-engine-animations.csv` names only
393 engine animations. Of those rows, 306 uniquely match normalized catalog
names; 87 need reconciliation. Some master files also lack record-link mappings.
Assets under `assets/animations/unidentified/` are not automatically entries in
the current catalog; investigate their identities before using them.

The implemented files are `data/animations/animation-file-map.json` and
`data/schemas/animation-file-map.schema.json`. The map contains **327** explicit
shared identities: the 306 unique name joins, the reviewed one-sample stance
mapping for file 12519, and file 12544's catalogued identical clip. Every decoded
joint sample of the original 12544 GLB matches the canonical clip in tests.
Nineteen more mappings are verified from both embedded GLB source fields
(`asset.extras.animation_file` and animation `extras.file`): weak/strong grabs
11892/11893, base lock-up actor/target 11905/11906, lock-up release 11907/11908,
kneel 12168, grapple defense/counter clips 11858/11859 and 11879–11882, lying
poses 25–28 (12202, 12227, 12520, 12521) and sitting get-ups 12220/12245. The
grabs use the spec's 22/34 clocks and approved missed-grab → 48 fallback
(`UNVERIFIED`). The lock-up loop (30) and release (26) use user-approved
`UNVERIFIED` clocks from the [grapple source packet](grapple-source-packet.md),
and the six recovery clips use the [recovery source packet](recovery-source-packet.md)'s
approved `recovery-fallback` timing; no source timing row exists for any of them.
The drag's entry, loop and let-go pairs (12326–12331, 12334–12339,
12342–12347, 12350–12355; 2026-11-25) are verified the same way and use
approved `mat-fallback` clocks, as are the 64 pick-up chain files (2026-11-25;
see the [pick-up source packet](pick-up-source-packet.md)). The map now holds
**435** explicit shared identities (347 before the drag and pick-up files).

**End-turn sign (approved 2026-11-23):** the research CSVs measure end turns in
the opposite rotational sense to these GLBs and the engine's yaw. The data
adapter (`engineYaw` in `src/data/combat/animations.ts`) negates every CSV and
stand-in end turn once, so `ClipDefinition.endTurn` is already in engine yaw.
The `events` timing record keeps the raw CSV values.
The 63 locomotion clips load as a subset.
78 engine rows still need reconciliation. Twenty master-used receiver files
lack GLB identities, and file 17524 lacks gameplay timing. The loader reports
these gaps instead of guessing aliases. Only
`src/data/` reads research inputs and produces numeric clip samples and mapping
data for the plain TypeScript simulation. Resolve browser asset URLs through
the existing registry. See the
[combat implementation decisions](../combat/IMPLEMENTATION-DECISIONS.md#3-data-loading-and-animation-joins).

Actual GLB samples govern joint/root motion even where the CSV travel summary
differs. The user approved this precedence alongside CSV gameplay timing; see
[MOVEMENT.md §5.3](../combat/MOVEMENT.md#53-root-motion-against-code-motion-confirmed--data).

## Skeleton, coordinates, and root motion

The clips are exported with the Steve Austin costume 1 model. Every GLB uses
the catalog's 19-joint skeleton, whose entries specify joint order, names,
parents, and rest offsets. The hierarchy includes the pelvis, abdomen, upper
body, neck, head, arms, hands, fingers, legs, and feet.

The export uses rigid skinning: each vertex is influenced by one joint, matching
the N64 original. The rest pose has its feet at `y = 0`.

Coordinate conventions are:

- Distances are metres, converted from source game units by multiplying by `0.01`.
- glTF coordinates are right-handed, with `+Y` up.
- Wrestlers face `+Z`; the source game's `-Z` forward axis is converted on export.
- Root motion is included: the pelvis carries the animation stream's absolute
  position.

The implemented player extracts root deltas when its caller enables root
motion, then removes that travel from local joints. Code-driven locomotion
uses its documented speeds instead. This prevents applying travel twice.
Using clips on a different character requires a compatible rig or retargeting;
the catalog's wrestler usage lists do not implement that compatibility.

## Paired animations and placement

Actor and target clips are exported separately, each at the origin. Loading
both at the same world position will not necessarily align a move.

An entry's optional `pair` identifies its counterpart by catalog ID and path:
an actor can have `target_id` / `target_path`, and a target can have
`actor_id` / `actor_path`.

Optional `placement` describes the target root relative to the actor root:

| Field | Meaning |
| --- | --- |
| `translation_m` | Target offset in metres in the actor's local coordinate frame |
| `yaw_degrees` | Target orientation about `+Y` relative to the actor |
| `rotation_xyzw` | Quaternion representation, when supplied |
| `raw` | Original placement values retained from the source |
| `status` | Confidence in the placement interpretation |

For `slap-target`, the supplied offset is `[0, 0, 0.63]` with a yaw of
180 degrees and status `likely`. With the actor facing `+Z`, this places the
target 0.63 metres ahead, facing back toward the actor.

To interpret that placement in a world scene, rotate the local offset by the
actor's orientation and add the actor's position. Compose the target's relative
yaw with the actor's orientation. Keep the target's placement transform separate
from its animated pelvis motion.

The implemented `PairedMoves` starts both clips together, advances each only in
its member's own turn and completes atomically when both have fewer than two
gameplay updates remaining. A shorter half holds its final processed pose.
Per-member tick guards persist across linked phases. Pair metadata alone does
not establish that scheduling/completion rule or guarantee accurate alignment.
Inspect placement confidence and preview both clips together before relying on
an offset. Missing placement requires investigation rather than an assumed
universal grapple distance.

The strike-counter receivers used by the first four roster profiles had no
source placement. A Blender mesh-contact review added visually inferred
placement to 19 of those 20 entries. The user then approved the recorded
15021 overlap compromise and derived hold 15023, now in the working catalog.
All 20 counter receivers and this continuation carry `likely` or `hypothesis`
and no `raw`, because `raw` is reserved for recovered source values. Counter distances range from 0.8 to 1.45 metres
and turns from 180 to 205 degrees, so they confirm that no single counter
offset applies. See the
[strike-counter placement review](strike-counter-placement-review.md).

## Other catalog metadata

The catalog also retains information useful for browsing and tracing clips:

- `moves` lists source move records, their roles and categories, and associated
  VPG move IDs. An empty `move_ids` array means that record has no VPG slot.
- `category_ids` refers to the top-level `categories` map. Categories include
  mappings to VPG slot IDs and groups.
- `wrestlers` lists wrestlers whose source default movesets use a referenced move.
- `shared_by_all_wrestlers` marks common engine animations.
- `identical_to` lists clips with byte-identical source game animation data.
  This does not mean their catalog identities or uses are interchangeable.
- `notes` retains rename and placement notes where supplied.
- Top-level `directories` records the number of clips in each asset folder.

## Resolving browser URLs

The catalog's `path` is relative to the animation asset directory. Prefix it
before passing it to the existing [asset resolver](../../src/data/assets.ts):

```ts
import { requireAsset } from "./assets"; // From a module in src/data/.

const url = requireAsset(`assets/animations/${animation.path}`);
```

This example illustrates URL resolution. The actual numeric loader is
`src/data/combat/animations.ts` (`clipDefinition`, `clipLoader`), backed by
`clips.ts` for GLB joint decoding.
`requireAsset()` throws for an unknown asset, while `resolveAsset()` returns
`null`. The loader fetches the resolved URL and supplies numeric samples to the
simulation; Babylon is used only by the separate renderer.

Vite discovers GLBs through the shared asset registry and handles their build
URLs. Files under `source/` directories and filenames containing `#` are
excluded. Keep runtime animation files in the cataloged asset tree.

## Adding or changing animations

1. Place the GLB under the appropriate `assets/animations/moves/` or
   `assets/animations/shared/` folder, preserving the documented rig, units,
   orientation, and sampling conventions.
2. Add or update its catalog entry. Keep `id`, `filename`, `directory`, and
   `path` consistent, and update the directory totals.
3. For move clips, update the move's filename references and the animation's
   move/category metadata. For paired clips, record counterpart references and
   placement information where known.
4. Verify numeric file identity from record/role joins or reviewed explicit
   evidence, and gameplay timing from its source. Embedded GLB file IDs do not
   establish gameplay timing or a selector. Check paired placement in Blender
   with full meshes; the in-app debug player currently renders skeletons only.
5. Run the existing validation commands below.

```sh
npm test
npm run typecheck
npm run build
```

[Schema tests](../../tests/data.test.ts) validate the JSON structure.
[Catalog tests](../../tests/catalogs.test.ts) check unique identifiers, move and
slot references, actor/target roles, pair and duplicate references, GLB existence,
path consistency, sample counts, rounded durations, and directory totals.
The build checks TypeScript and production asset bundling.

These checks do not prove that a clip animates correctly, that a different
character can use its rig, or that paired wrestlers visually align.

## Relationship to combat design documents

The [combat move system](../combat/MOVE-SYSTEM.md),
[HFSM blueprint](../combat/HFSM-BLUEPRINT.md) and
[implementation decisions](../combat/IMPLEMENTATION-DECISIONS.md) define combat
execution and the implemented numeric-file join. Use the animation JSON, its schema
and this guide for the current storage format. Numeric clip loading, root-motion
playback, the file map and the strike/grapple/mat core are implemented. The
approved 15021/15023 integration diagnostic, back/turnbuckle/apron lock-ups, tree-of-woe/153 recovery, mat selectors, referee integration,
skinned rendering and ring-position gameplay remain open. Follow
[the handoff](../HANDOFF.md) for validation and how to resume.
