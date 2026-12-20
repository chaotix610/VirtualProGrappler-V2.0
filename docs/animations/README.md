# Animations

Reviewed **2026-12-19**. Animations are skinned GLB clips, listed in the
animation catalog and referenced by move records. Paired moves normally
provide one clip for each wrestler.

The catalog contains **4,035 clips** and the explicit numeric file map has
**592 entries**. The typed loader also resolves move clips from the record
and role. Singles, Match Dev Tool and the combat sandbox share numeric
playback and skinned rendering. The renderer interpolates local poses and
blends eligible cross-clip seams. The simulation owns root travel, yaw,
placement and contact. [Combat continuity checkpoint](../combat/IMPLEMENTATION-DECISIONS.md#40-wave-5-package-k-and-blend-d9--2026-12-08)

Match Dev preloads **537** files. The bundled Singles roster has a
**914-file** startup union across all directed matchups. Selected ground moves,
running grapples and newer dives can stage additional clips on demand. A
missing required placement or clip produces an explicit gap.
[Handoff inventory](../HANDOFF.md#data-inventory-and-unresolved-sources)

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

Shared clips use the [explicit file map](../../data/animations/animation-file-map.json),
validated by [the file-map schema](../../data/schemas/animation-file-map.schema.json).
The 393-row engine timing table covers only part of the shared catalog. The
file map covers movement, lock-ups and releases, recovery, mat pairs, ring
transfers, pick-ups, kick catches and other reviewed identities. Unidentified
assets need a catalog identity and evidence before runtime use. The numeric
loader reports missing files by identity.
Engine CSV `end_turn_units` uses the opposite sign to glTF `+Y` yaw and is
negated in `src/data/combat/animations.ts` (`cc155344`, re-confirmed across
Packages E, H1, H2, I and J).

The [animation schema](../../data/schemas/animations.schema.json) permits
`pair` and `placement` on specific reviewed shared clip families. Use
`likely` or `hypothesis` for inferred geometry. Reserve `raw` for recovered
source values.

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

**Additional evidence packets**

- [Apron grapples and ring-post crashes](apron-grapple-and-post-crash-packet.md)
- [Rear grapple source review](back-grapple-source-packet.md)
- [Rear lock-up partner options](back-hold-run-option-packet.md)
- [Chained counters and turnbuckle grabs](chained-counters-tb-packet.md)
- [Continuation seams](continuation-seams-packet.md)
- [Continuity and mat gaps](continuity-and-mat-gaps-packet.md)
- [Dazed counters and rear-strike dodge](dazed-counter-packet.md)
- [Dives and pins](dives-and-pins-packet.md)
- [Ground drag](drag-source-packet.md)
- [Elevated corner whip](elevated-corner-whip-packet.md)
- [Floor lock-ups](floor-lockup-packet.md)
- [Corner flurry location code](flurry-t0-5-packet.md)
- [Giant fallbacks and kick-catch follow-ups](giant159-kc-followup-packet.md)
- [Grapple source](grapple-source-packet.md)
- [Ground grapples](ground-grapples-packet.md)
- [Remaining catalog ground moves](ground-moves-remaining-packet.md)
- [Ground strikes](ground-strikes-packet.md)
- [Handling states](handling-states-packet.md)
- [Kick catches](kick-catch-packet.md)
- [Lock-up and dazed spins](lockup-spins-packet.md)
- [Mid-rope Irish whips](mid-rope-whip-packet.md)
- [Rope, apron and springboard dives](missing-1v1-dives-packet.md)
- [Recovering attacks, apron strikes and second-rope dives](missing-1v1-part1-packet.md)
- [Multi-stage arena alignment](multi-stage-alignment-packet.md)
- [Pick-up source review](pick-up-source-packet.md)
- [Pick-up, step-over and run hurdle](pickup-stepover-packet.md)
- [Pin kick-out turns](pin-kickout-turn-packet.md)
- [RAW is WAR arena alignment](raw-arena-alignment-packet.md)
- [Mat roll-away and rope roll-out](rollaway-153-packet.md)
- [Rope throw-out and roll-in](rope-throw-roll-in-packet.md)
- [Running grapples](running-grapple-packet.md)
- [Running-grapple placements and CPU opt-in](running-grapple-promotion-packet.md)
- [Skin binding](skin-binding-packet.md)
- [Surface collision](surface-collision-packet.md)
- [Test of Strength](test-of-strength-packet.md)
- [Whip throws and perch grabs](whip-perch-polish-packet.md)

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
   with full meshes in Blender and confirm runtime placement in the skinned preview.
5. Run the existing validation commands below.

```sh
npx vitest run --maxWorkers=2
npm run typecheck
npx vite build --outDir "$(mktemp -d)" --emptyOutDir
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
and this guide for the current storage format. For gameplay, inspect [the numeric loader](../../src/data/combat/animations.ts)
and [the clip player](../../src/game/combat/animation.ts).
`AnimationPlayer.continueWith` preserves the root frame on shared-origin
steps. Cross-take handoffs may require a reviewed rebase or placement. Match
Director owns officiating, and Babylon renders the sampled poses.
[Match Director spec](../combat/MATCH-DIRECTOR-SPEC.md) ·
[Continuity seam spec](../combat/CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC.md)
