# Ground drag source packet

Reviewed **2026-11-24** by headless decoding of the repository GLBs and a
Blender mesh check (Blender 5.0.1, MCP add-on 1.8, protocol 15). This is the
evidence for milestone 8's ground drag, which the
[mat source packet](mat-source-packet.md) left as a gap ("no drag clip found
anywhere in the catalog"). That search covered the catalog only. The
**unidentified pool** (`assets/animations/unidentified/`, 1,835 GLBs outside
`animations.json`) holds a complete drag set. It also gathers the evidence for
the open push-out question ([Mat integration checkpoint](../combat/IMPLEMENTATION-DECISIONS.md#28-package-g-mat-integration-and-package-h-increment-1-ring-positions-packet--2026-11-27)),
because a drag walks the pair toward the ropes.
The user **approved all four recommendations on 2026-11-25** and they were
integrated the same day ([integration](#integration),
[Ground drag in Wave 2](../combat/IMPLEMENTATION-DECISIONS.md#35-wave-2-char-02-normalized-hit-radii-m10-cpu-ai-match-director-dev-06-blending-and-ground-drag--2026-11-28)).
The 24 files used now live in `assets/animations/shared/ground/dragging/`.

## Findings

| Topic | Finding | Status |
| --- | --- | --- |
| Drag clips | **12326–12357**: four groups of eight files, actor even, receiver odd: entry, loop, let-go and a short variant per group | Identified by motion; no source name or timing |
| Groups | Face up / face down × head / feet, the same posture × end categories the 70 setup already picks | Grip and pose evidence |
| Grip | In every loop the actor's hands hold one receiver limb rigidly (2.0–3.5 cm residual over 27 frames) while both travel 62–63 cm | Fitted |
| Placement | Three groups fit the approved 70 start spot exactly; face up, head needs 1.3 m instead of 1.0 m | Mesh check |
| Chain | 12168's end → entry → loop → wrap → let-go → free poses is continuous to 0.2–3.2 cm, if the let-go waits for a loop wrap | Measured |
| Push-out | Wall push-out moves each member of a paired move separately; partners already skip the body push | Engine fact; rule undecided |

Machine-readable results: [`analysis_results.json`](drag-source-packet/analysis_results.json)
(pool scan, block summary, grip fits, chain continuity) and
[`mesh_results.json`](drag-source-packet/mesh_results.json) (mesh regions and
checks).

## Rules the drag must follow

From the specs and research tables, unchanged:

- In ground grapple 70, **C-Left held drags**; A/B pick
  (`nm-player-states.csv` row 70; Blueprint §6.4; COMBAT, *Ground grapple*).
  Row 54 is entered from "70 (no drag)". No state of its own is listed for the
  drag, so it runs inside 70/71.
- The engine already decides at the end of the 12168 setup: C-Left still held
  → drag (currently the `ground drag` gap), otherwise the rollover or A's move
  (decision log §33).
- A drag needs a lying target in 49 within 100 units, as 70 does (§28).

## Finding the clips

`scripts/analyze.mjs` decodes every pool GLB and flags a member that is lying
(pelvis below 35 cm, torso facing up or down) on more than 70% of its frames
while its pelvis travels more than 40 cm. 49 files qualify. Only three are
lying on every frame *and* return to their own pose at the end (pose seam
under 5 cm): **12337, 12345 and 12353**. A body that keeps its pose while it
travels 62–63 cm every cycle is being dragged. Their neighbours complete the
set:

| Group | Entry | Loop | Let-go | Short variant | Loop grip (aligned yaw) |
| --- | --- | --- | --- | --- | --- |
| Face up, head | 12326/12327 | 12328/12329 | 12330/12331 | 12332/12333 | hands on the receiver's hands and forearms, 0° |
| Face up, feet | 12334/12335 | 12336/12337 | 12338/12339 | 12340/12341 | hands on the right foot, 180° |
| Face down, head | 12342/12343 | 12344/12345 | 12346/12347 | 12348/12349 | hands on the right forearm, 180° |
| Face down, feet | 12350/12351 | 12352/12353 | 12354/12355 | 12356/12357 | hands on the left foot, 0° |

Every group has the same shape: entry 23 samples, loop 27, let-go and short
variant 11 (the variant's receiver has 9). Each entry starts and each let-go
ends in the shared bent ground-grapple pose (1.5–2.1 cm); the loop's pose
differs from it by 12–16 cm (he stands more upright while pulling). Every receiver entry starts in the plain lying
pose for its posture (0.2–1.1 cm), and the let-go returns him to it. The short
variant's actor is identical to the let-go actor (0.0 cm). Its 9-sample
receiver differs from the let-go's by 3.6–4.4 cm in the feet groups and sits
one cycle's travel (64–65 cm) away in the head groups. Its purpose is unknown,
so it is left out.
12342 sat in `named-by-similarity/` as "front-headlock-12342". The reference
tables have no rows for these files; masters 12330/12340/12350 in
`nm-master-moves.csv` are unrelated diving moves in the master numbering.

The loop's actor walks straight back (−62 cm along his own facing per cycle)
and the receiver travels with him. At the aligned yaw, the rigid-grip fit
(hand = rotate(receiver joint, yaw) + t on all 27 frames) gives the receiver
at about 1.33, 1.35, 1.26 and 1.35 m in front of the actor. The 70 setup's
category placements are 1.0, 1.5, 1.3 and 1.4 m on the same yaws.

![Drag loops at the proposed placements](drag-source-packet/screenshots/drag_loops_sheet.png)

## Placement

The mesh check (`scripts/blender_drag.py`) imports each pair with the ground
review's tooling and counts, per placement at the aligned yaw, the frames on
which the actor's hands touch the gripped limb and the frames with core-to-core
overlap. These are the loop placements with the grip on all 27 frames and no
core overlap, searched ±0.15 m across and ±0.2 m along the body around the
proposed placement:

| Group | Valid x (m) | Valid z (m) | Centre | 70 start spot | Inside? |
| --- | --- | --- | --- | --- | --- |
| Face up, head | −0.15 to 0.15 | 1.10 to 1.475 | (0.01, 1.26) | (0, 1.0) / 0° | **no** |
| Face up, feet | −0.15 to 0.125 | 1.30 to 1.60 | (−0.02, 1.45) | (0, 1.5) / 180° | yes |
| Face down, head | −0.15 to 0.15 | 1.10 to 1.425 | (0.02, 1.28) | (0, 1.3) / 180° | yes |
| Face down, feet | −0.15 to 0.15 | 1.20 to 1.60 | (0.00, 1.41) | (0, 1.4) / 0° | yes |

At the 70 spots of the last three groups, deep-vertex counts (sampled
vertices more than 5 cm inside the other mesh, mostly hands in the gripped
limb) equal or beat the region centre: 89 vs 142, 42 vs 39, 102 vs 104 over
the loop. For face up, head, the 70 spot keeps the grip on 25 of 27 frames,
but the actor's legs sink into the receiver's shoulders: 338 deep vertices,
against 52 at 1.3 m and 60 at the centre. A sweep from 0.9 to 1.1 m stays
above 150.

At the proposed placements, every entry forms the grip over its second half
(from frame 9–16 to the end), every loop holds it on all 27 frames, and every
let-go releases it after 1–2 frames, all without core overlap.

![Face up, head: entry, the 70 spot and the let-go](drag-source-packet/screenshots/drag_chain_sheet.png)

## Chain continuity

Raw clip coordinates, both members, all four groups
(`analysis_results.json` → `groups.*.chain`):

| Join | Actor | Receiver |
| --- | --- | --- |
| 70 setup end (12168) / lying pose → entry start (pose) | 2.9–3.2 cm | 0.2–1.1 cm |
| Entry end → loop start (absolute, same frame) | 1.8–2.7 cm | 1.7–2.9 cm |
| Loop wrap, with one cycle's travel added to the base | 0.8–1.3 cm | 0.4–1.0 cm |
| Loop wrap → let-go start (pose) | 0.6–1.4 cm | 0.6–1.6 cm |
| Mid-cycle loop frame → let-go start (pose), worst | 18.6–23.1 cm | 11.8–30.7 cm |
| Let-go end → free pose (bent / lying) | 1.9–2.0 cm | 0.2–0.8 cm |

So entry and loop share one frame and one placement. The let-go joins
the loop only at a wrap. In the head groups it is authored at the loop's
start; in the feet groups, one cycle further on. Both members shift together,
so in either case it keeps the loop's placement once its actor is re-anchored
(the §33 continuation rule).

## What the engine would need

- **Travelling loop.** Hold loops do not travel. Played with root motion, the
  current `AnimationPlayer.advance` would step the base back 62 cm at every
  wrap (frame 0's root minus the last frame's). The drag loop must instead
  step to the loop's end sample (frame 0 plus the cycle's travel). Hold loops
  keep today's behaviour.
- **Let-go at a wrap.** Releasing C-Left mid-cycle finishes the cycle first
  (at most 25 updates, 0.83 s) to avoid an 18–31 cm pop.
- **Boundary.** At 2.4 cm per update the drag reaches the ropes. One rule
  that never needs the push-out: before each cycle, if a further cycle's
  travel would carry either wrestler's wall sphere into a wall of his
  location, play the let-go instead.
- **Timing.** No source rows, so each clip's baked half-frames (entry 22,
  loop 26, let-go 10) as `mat-fallback` clocks, as for the rollover. The
  actor's let-go ends standing (end code 1, then 48, as the rollover actor
  does). The receiver keeps his posture and lying loop (code 20 face up, 21
  face down, no end turn).

## Push-out

`Locomotion.physics` skips the body push between partners (MOVE-SYSTEM §6.2)
but runs the wall push-out on every wrestler, so a rope moves one member of an
active paired move and not the other. Recorded cases: the browser gate's
counter receiver pushed 48 cm near a corner (the 15023 hold placement then
snaps him back, §33); a lying ground-move receiver pushed 6.6 units near the
+x rope at the Armbar's start, after which the hold breaks on rope contact
(§34). The source's list of states that run the push-out is untraced
(MOVEMENT §5.1). Possible rules:

- **Pair as a unit (recommended):** compute both members' wall corrections
  and move both by the larger one per wall. The pair keeps its placement, both
  stay inside the ring, and rope contact is still recorded per member for rope
  breaks. Near the ropes, moves slide inward together. The browser gate's
  counter transforms change (Austin moves with Rock).
- **No wall push for active paired members:** bodies may pass the rope plane
  during a move. The push-out resumes after the release, so a deep overlap
  snaps out then (walls have no 15 → 7.5 cap).
- **Keep as is:** members are pushed separately; continuation placements
  repair holds, other moves stay misaligned until they end.

## Decisions requested

All four were approved as recommended on 2026-11-25.

1. **Drag clips and selection:** use 12326–12357 as the ground drag, chosen
   by the opponent's posture and the end the attacker is at (the 70
   categories). Entry → loop while C-Left is held → let-go. The short
   variants stay unused. Sitting and kneeling opponents keep the `ground drag`
   gap (no clips). `UNVERIFIED` (recommended).
2. **Placement:** keep the 70 start spot for face up feet (1.5 m / 180°),
   face down head (1.3 m / 180°) and face down feet (1.4 m / 0°). For face up,
   head, place the drag at **1.3 m / 0°** and move the attacker there from the
   1.0 m spot linearly over the 22-update entry, the receiver staying put (as
   12168's approach) (recommended). Alternatives: jump the receiver 30 cm at
   the entry, or keep 1.0 m with the leg overlap.
3. **Timing, release and end:** baked half-frames as `mat-fallback` clocks
   (22 / 26 looping / 10). Root motion on, with the loop's travel carried into
   the base at each wrap. Releasing C-Left finishes the cycle, then the let-go
   plays. Before each cycle, a cycle that would reach a wall plays the let-go
   instead. The drag goes straight back with no steering, and A/B, the ground
   reversal and Special! have no effect on it. Afterwards the attacker goes to
   48 and the opponent to 49 in the same posture, as after the rollover.
   `UNVERIFIED` (recommended). Alternative for the end: stay in 70 and let A/B
   pick a ground move at the new spot.
4. **Push-out of active paired moves:** the pair as a unit (recommended), no
   wall push for paired members, or keep as is ([above](#push-out)).

## Integration

Done on 2026-11-25
([Ground drag in Wave 2](../combat/IMPLEMENTATION-DECISIONS.md#35-wave-2-char-02-normalized-hit-radii-m10-cpu-ai-match-director-dev-06-blending-and-ground-drag--2026-11-28)):

- **Files:** the entry, loop and let-go pairs (24 files, bytes unchanged) moved
  from the pool to `assets/animations/shared/ground/dragging/` as
  `dragging-a-downed-target-approach-N-step-M` (actor) and
  `being-dragged-on-the-mat-approach-N-step-M` (receiver), approaches 1–4 in
  the table's order, steps 1 entry, 2 loop, 3 let-go. They are catalogued and
  verified identities in `animation-file-map.json`. The short variants stay in
  the pool.
- **Data:** `mat-fallback` clocks in `src/data/combat/animations.ts`; the
  approaches and placements in `src/data/combat/ground.ts` (`drag`).
- **Engine:** `Mat` runs the drag inside 70/71 from a `GroundDragPlan`
  (`groundDragPlan` in `matSelection.ts`); `Locomotion.physics` pushes an
  engaged pair out of walls as a unit. Two details the packet did not
  anticipate: the let-go that follows a cycle is included in the wall
  look-ahead (its wider pose touched the rope after a full-length drag), and
  both pelvises are kept in place at the release to 48/49, because feet-end
  let-gos keep their cycle offset under root motion (the release otherwise
  jumped 55–65 cm).
- **Validation:** unit tests drive all four approaches with real clips through
  the preview; the combat Chromium gate drives a real-input drag.

## Method and reproduction

1. `node docs/animations/drag-source-packet/scripts/analyze.mjs` decodes the
   pool (plus `shared/ground/dragging/`, where the drag files now live) and the
   block with the grapple packet's `glb.mjs` and writes
   `analysis_results.json` (about 2 s).
2. In Blender (MCP, one short call per line), run
   `exec(open(".../drag-source-packet/scripts/blender_drag.py").read())`, then
   `D = bpy.app.driver_namespace["vpg_drag"]` and `D.setup()`, `D.build()`,
   `D.cache()`, `D.regions()`, `D.check()`, `D.compare()`, `D.save()` and
   `D.renders()`. The script reuses `ground-placement-review/scripts/blender_ground.py`
   in its own "VPG Ground Placement Review" scene and writes
   `mesh_results.json` and the screenshots.
3. `python3 docs/animations/drag-source-packet/scripts/sheet.py` builds the
   two contact sheets.

Not established: the drag's source name, timing and steering; what the short
variant's 9-sample receiver is for; whether the source runs the wall push-out
during paired moves; skinned rendering in the game.
