# Animations

Implementation status reviewed **2026-11-28**. See the
[project handoff](../HANDOFF.md) for current baseline, validation and remaining gaps.

Animations are stored as individual skinned GLB files, described by an animation
catalog, and referenced by the combat move catalog. A two-wrestler move normally
has separate clips for the **actor** performing it and the **target** receiving it.

The catalog and assets exist today (**3,960** catalog entries, **431** explicit
shared/mapped file identities, **3,544** resolved numeric animation files). The
combat sandbox loads numeric GLB joint samples and Form L local channels, renders
skinned 3D Austin-rig character meshes in Babylon.js with skeleton-exact
`0.01 m/unit` normalization and optional `Debug skeleton` / `Hit bounds` /
`Focus lines` overlays, and interpolates between simulation poses in local space
(preserving bone lengths to `0.143 µm`). Its data inspector loads individual
move clips on demand; front, back, corner, and apron grapples, reviewed ground
grapples, and turnbuckle dives/taunts also load on demand. Cross-clip animation
blending remains future work. Paired playback is
implemented and Chromium-verified for reviewed strike counters, front
(`11905–11908`), back (`11909–11912`), mat-side corner (`11913/11914` front,
`11917–11920` back), and apron (`11921–11928`) lock-ups, standing front grab
counters (`108/109`, `11858/11859`), reviewed ground moves, rollovers (`54/55`),
manual pins (`68/69`), Irish whips (`11/12`), tree of woe (`62/63`), and
reviewed apron grapples (`134/135`, `156/157`). Unreviewed placements
(including unreviewed `"assumed"` ground targets and deferred elevated corner
moves) and missing selectors are reported explicitly.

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
`data/schemas/animation-file-map.schema.json`. As of **2026-11-28** (Packages A–J
complete), the explicit map contains **431** embedded-GLB-verified shared and
special identities across locomotion (**129** files in `locomotionFiles`),
front/back/corner/apron lock-ups (`11902–11903`, `11905–11914`, `11917–11928`),
recovery (`12877–12900`, `12202`, `12227`, `12520–12521`, `12556–12559`,
`12562–12563`, `12076`, `12081`, `12153`, `12157–12158`, `12220`, `12245`), mat
rollover/pinning (`12358–12373`, `12256–12263`, `12266–12273`, `12276–12283`,
`12286–12293`), ring transits, apron stance (`11745`), running-`L` duck-around
(`11850/11851`), whipped wall crashes (`12003–12005`), over-the-top falls
(`12143/12144`), corners (`12052`, `12055`), climbs (`12093`, `12095`), rebounds
(`11955`), Irish whips (`11981–11984`), tree of woe (`12074/12075`), reviewed
apron grapples (`11890/11891`, `13072/13073`, `12912/12913`, `16870/16871`), and
standing grab blocks/counters (`11858/11859`, `11877–11882`).
**70** of the 393 engine CSV rows still need reconciliation, and **19**
master-used receiver files still lack GLB identities (file `17524` also lacks
gameplay timing). The loader reports these gaps instead of guessing aliases.
Engine CSV `end_turn_units` uses the opposite sign to glTF `+Y` yaw and is
negated in `src/data/combat/animations.ts` (`cc155344`, re-confirmed across
Packages E, H1, H2, I and J).

Narrow schema exceptions in `data/schemas/animations.schema.json`
(`shared_front_lockup`, `shared_mat_pair`, `shared_increment_2_pair`,
`shared_package_i_pair`, `shared_package_j_pair`) allow explicitly reviewed
`pair` and `placement` (`likely` or `hypothesis`, always forbidding `raw`)
strictly on approved shared IDs while preserving strict rules for all other
shared clips.

## Blender 5.0.1 source-evidence packets

Every visually inferred placement, timing stand-in and step-chain continuity
measurement is recorded with reproducible scripts and Workbench contact sheets:

- [Strike-counter placement review](strike-counter-placement-review.md) (Package A: 20 preview counter receivers + derived hold `15023`)
- [Ordinary grapple source packet](ordinary-grapple-source-packet.md) (Package B: `11892–11940`, front lock-up/release `11905–11908`)
- [Recovery source packet](recovery-source-packet.md) (Package E: 645-clip `endCode → 49` table, `50/51/52` stuns, two-phase `79`, `end_turn` sign audit)
- [Mat source packet](mat-source-packet.md) (Package G: `12168` setup, 4-approach rollover `54/55` & pin `68/69`, ground-grapple `[0,0,0]` disproof & 4 verified Austin/Rock moves)
- [Ring positions packet — Increment 1](ring-positions-packet.md) (Package H1: `C-Up` transits `110/111`, step-chain re-basing, `11745` apron track, corners `23/24`, running-`L` `11850→11851`)
- [Ring positions packet — Increment 2](ring-positions-inc2-packet.md) (Package H2: shared apron-grapple placement study, Irish whips `11/12`, rebounds `4`, `25/26`, turnbuckle climbs `10`/perch/dives/taunts, tree of woe `62/63`)
- [Back & corner lock-ups + 108/109 grab counters packet](back-corner-counter-packet.md) (Package I: `11909–11912` back lock-up/release, `[0,0,0.16]` back-move disproof → `[0,0,0.39]`, `84/85/162` reversals, `11913/11914` & `11917–11920` corner lock-ups, ground-level corner moves & `t9` reversals, elevated corner-move deferral, and byte-identical `107/108/109` placement)
- [Apron lock-ups & M9 gaps packet](apron-lockup-m9-packet.md) (Package J: `kind-8` `11921–11924` & `kind-4` `11925–11928` apron lock-ups/releases, apron attempts `11902/11903`, `145–152` moves/counters, state `21` wall crash `12003–12005`, state `112` over-the-top `12143/12144`, apron corner L-path, handling inventory `58/59`/`60/61`/`89/90`, and corner-climb discovery `12099–12102`)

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
playback (`AnimationPlayer.continueWith` for shared-origin step chains), the
file map, and Packages A–H (strikes/counters, front lock-ups, recovery, mat
combat, and ring positions Increments 1 & 2) are implemented and Chromium-verified.
Remaining unreviewed placements, director/referee integration, and skinned-mesh
rendering remain open. Follow [the handoff](../HANDOFF.md) for current validation
and next steps.
