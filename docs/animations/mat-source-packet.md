# Mat source packet (package G, part 1)

Reviewed **2026-11-24** by headless decoding of the repository GLBs against the
real catalog and moveset pipeline, with one Blender mesh check. This is the
evidence for milestone 8's missing selectors: ground setup and drag (70/71),
rollover (54/55), pin cover (68/69), release, submission crawl and the referee
count. The rules that gate them were settled earlier the same day
([decision log §28](../combat/IMPLEMENTATION-DECISIONS.md#28-milestone-8-rule-review--2026-11-24)).
The user **approved all four recommendations on 2026-11-24**, amending the
release posture rule after the end-code finding below
([decisions](#decisions-requested)). Release, crawl and the sandbox referee
count were integrated the same day
([decision log §31](../combat/IMPLEMENTATION-DECISIONS.md#31-mat-source-packet-and-release-slice--2026-11-24));
the ground placements are the next step. The stand-ins are marked
`UNVERIFIED` in code; none is a recovered rule.

**Outcome**

| Selector | Finding | Status |
| --- | --- | --- |
| Ground setup (A → 70/71) | Every ground move starts with the actor **bent over** at its origin and the receiver in his exact lying pose at his own root. No clip goes from standing to that pose | Source fact; setup motion has no source |
| Ground-move placement | The catalog's 0/0 is an *assumed* status, not a recovered fit. The Choke Hold puts the choke on the **feet** at 0/0 and on the neck at 180°; most moves fit neither without a large offset | **Blocks the ground setup**: per-move placements needed |
| Rollover (54/55) | **12358–12373**: four approaches each way, actor bent before and after, receiver face down ↔ face up | Identities verified; placement and approach choice unknown |
| Pin cover (68/69) | **12256–12293**: four approaches × four steps (cover, 30-update loop, kick-out, pinner gets up), plus variants. Every pinned receiver lies face up | Identities verified; placement and approach choice unknown |
| Hold/pin release | No release clips exist. The source handlers only set states (68, 69, 73 → 48) | Source fact; immediate release approved and integrated |
| Submission crawl | "Presses crawl to the ropes"; no distance or direction recorded | Stand-in approved and integrated |
| Referee count | `nm-match-rules.csv`: one count per 30 updates, 3 wins | Source rule, director-owned; sandbox stand-in approved and integrated |
| Ground drag | No drag clip found anywhere in the catalog | Gap |

Machine-readable results: [`inventory.json`](mat-source-packet/inventory.json)
(ground slots, plain-pin and hold records from the moveset pipeline) and
[`analysis_results.json`](mat-source-packet/analysis_results.json) (decoded
clips).

## Rules the slice must follow

From the specs and research tables, unchanged:

- A standing wrestler within 100 units of an opponent **in state 49**, in the
  same area, enters ground grapple 70/71 with A, or with C-Left
  (`nm-player-states.csv` row 70). In 70, C-Left held drags; otherwise C-Left
  leads to the rollover 54/55 ("70 (no drag)" in row 54) and A to the ground
  move for the opponent's posture and end (Blueprint §6.4). This reconciles
  §6.1's "C-Left → 54/55" with the state table: the rollover passes through
  70.
- The one on the mat gets the Spirit-only reversal (row 71; already built).
- Pins: the director counts **1 per 30 updates, 3 = defeat**, only in the ring
  and between active participants; with Pinfall off the kick-out timer still
  runs (`nm-match-rules.csv`, *Pinfall*).
- Submissions: "A/B/L/R mash; presses crawl to ropes" (row 73). Rope break:
  "a pinned or held wrestler touching the ropes in the ring breaks the
  pin/hold; crawling to the ropes for holds without no_crawl"
  (`nm-match-rules.csv`, *Rope break*).
- The handlers' static state setters: 68 → 48, 69 → 48, 72 → 1/24/48/52,
  73 → 48 (`nm-player-states.csv`). No handler sets a release clip.

## Inventory

For the preview roster (Rock, Austin, Undertaker, Kane;
[`inventory.json`](mat-source-packet/inventory.json)):

- **Ground slots 236–251:** 23 distinct records. The eight reversal slots
  (237 … 251) hold the same records for all four. Nine are holds that
  continue into 72/73, one (Rock's 246 Mahistrol Cradle) is a pin with a
  continuation, and the rest release to 48/49.
- **Ground specials 155–158:** Rock's 155 People's Elbow and 157 Figure 4 Leg
  Lock, Undertaker's and Kane's 155 Undertaker's Pin (a pin with a
  continuation).
- **Roster-wide:** 71 ground-move receiver files, every one with the catalog
  placement 0/0 (`raw` turn 0, distance 0) and status *"assumed: target
  authored in the actor frame"*.
- **Plain pins** (a pin ending with no continuation, which need a generic
  cover): only dives (261/262/264) among real moves. They are milestone 9
  and unreachable in the sandbox. A manual cover input is not in the specs
  (COMBAT §12 lists it as open).
- **Holds:** 201 hold records roster-wide; 140 are submissions, 40 have
  `no_crawl_to_the_ropes`.

None of the shared mat clips below has a gameplay timing row or an entry in
`animation-file-map.json`. Each GLB's `asset.extras.animation_file` and
animation `extras.file` both equal the file number.

## The ground-grapple pose

The preview has 26 ground records: 18 moves and the 8 shared reversals. The
first frame of every one of the 18 moves has the actor in the same bent-over
pose: 1.4–5.5 cm mean from the rollover's first frame (Armbar 02: 13 cm). The
receiver's first frame is his lying pose at his own root, to under 1 cm: face
up (12877, pelvis (0, 18, −10), head toward −z), face down (12878, pelvis
(0, 19, 10), head toward +z) or the sitting poses. The reversals (237 … 251)
start the other way round, with the on-mat wrestler as actor.

The rollover actor clips start and end in that pose, and every pin cover's
step 1 starts from it. So 70's pose is "bent over the downed opponent", and
the rollover and the cover both start from it. No clip in the catalog goes
from standing to the bent pose. The nearest is pick-up step 1 (12248–12254,
standing → crouched, ending 20 cm to one side), which belongs to state 56.

## Ground-move placement

With the receiver at the actor's root and yaw (the catalog's 0/0), the
receiver needs no move at the start: his first frame is already his lying
pose. The actor would step onto the receiver's root and face the receiver's
yaw. But the moves themselves do not line up at 0/0:

- **Choke Hold** (236, 15859/15860 and its loop 15861/15862): at 0/0 the
  actor ends kneeling past the receiver's **feet**, hands on his ankles, while
  the receiver raises his hands to his own throat. Turned 180° about the
  actor, the same frames put the actor kneeling behind the head with his
  hands on the neck (12 cm grip) and the receiver gripping his arms. Blender
  mesh check, frame 10 of the loop:
  [catalog 0/0](mat-source-packet/screenshots/choke-hold-part-2-catalog-yaw0.png),
  [180°](mat-source-packet/screenshots/choke-hold-part-2-yaw180.png);
  [stick figures](mat-source-packet/screenshots/choke-hold-sticks.png).
- **Groin Knee Drop** (240): at 0/0 the actor's hands meet the receiver's feet
  at frame 10 (10 cm), but the knee lands at z 118, 128 cm from the groin.
  No rigid placement fits both moments.
- Over the second half of each record, the median distance from the actor's
  nearest hand to the receiver is under 25 cm for only 7 of the 26: four at
  yaw 0, five at yaw 180 (Head Pound and Choke Hold qualify at both). Eight
  stay 50 cm or more away at both (for example Sitting Reverse Armbar 88 / 73
  cm, Mahistrol Cradle 86 / 96 cm, People's Elbow 98 / 102 cm). See
  `groundMoves` in the results.

So the 0/0 placements are not a reliable source, and the ground setup can't
position the actor until each move has a fitted placement. A simple
contact score (hand distance and core overlap) did not identify placements
reliably: it found the Choke Hold best at 45°, 1.15 m. The placements need
a per-move review with meshes, as package B did for the lock-up.

## Rollover (54/55)

| Files | Clip | Half-frames | Receiver |
| --- | --- | ---: | --- |
| 12358/12359 … 12364/12365 | rolling the target over, approaches 1–4 | 32 / 24 / 32 / 24 | face down → face up; pelvis x 0, +10, 0, −10 |
| 12366/12367 … 12372/12373 | the same, the other way, approaches 1–4 | 32 / 24 / 32 / 24 | face up → face down |

The actor starts and ends bent over (loop seam 1.5–4 cm), so the rollover
returns to the ground-grapple pose, consistent with entering from 70. The
receiver starts and ends at his own root. At 0/0 the actor's hands stay 20–50
cm from the receiver throughout, so the pairs need placements. The pick-up
clips use the same "approach" numbering: face up / face down crossed with
left / right side (step 1 ends 20 cm to one side). For the rollover the
receiver is face down in every "rolled over" clip, so its four approaches
are probably sides and ends, not posture. That is untraced.

## Pin cover (68/69)

Each approach has four steps; the pinned wrestler is always face up at his
own root (lying pose 1):

| Step | Pinner (approach 1 / 2 / 3 / 4) | Pinned | Meaning (from the poses) |
| --- | --- | --- | --- |
| 1 | 12256 / 12266 / 12276 / 12286: bent → covering (16 / 14 / 18 / 20 half-frames) | 12257 … 12287 | cover |
| 2 | 12258 / 12268 / 12278 / 12288 (30) | 12259 … 12289 | seamless hold loop (seam 0.0); 11977 is a copy of 12258 |
| 3 | 12260 / 12270 / 12280 / 12290: thrown 0.9–1.0 m sideways, ending lying (30 / 30 / 30 / 27) | 12261 … 12291 | kick-out |
| 4 | 12262 / 12272 / 12282 / 12292: gets up to standing (36 / 58 / 45 / 58) | 12263 … 12293 | pinner stands (after the fall or a rope break) |

The covers differ: approach 1 lies face down along the receiver (pelvis at
36 cm height), approach 2 the same but 44 cm further forward, approach 3
leans back with the receiver's legs lifted (a cradle), approach 4 lies across
him on one side. Files 12294–12303 repeat approach 2's and 4's steps with the
pinner offset 50 cm sideways; 12275, 12285, 12305, 12311 and 12321 are extra
pinned loops. All need placements, and no source says which approach to
pick. In the sandbox no flow reaches a generic cover yet: pins from moves play
their own continuation (for example Undertaker's Pin, Austin's School Boy).

## Release, crawl and the referee count

These need no clips or placements:

- **Release.** No hold or pin release clip exists: the ground-move catalog
  has only part 2 (the loop) for each hold, and no shared clip is named for a
  release, escape or rope break. The handlers set 48 directly. The pin
  cover's step 3 (kick-out) belongs with the generic cover above.
- **Crawl.** No distance per press or direction is recorded. Presses are
  already throttled to one per 3 updates for the escape clock.
- **Referee count.** The match rule is the only source; the referee clips
  (12933–12940) and the director contract are not written.

## Decisions requested

All four were approved as recommended on 2026-11-24; decision 2 was amended
the same day (below).

1. **Ground-move placements:** a per-move placement review with meshes for
   the preview roster's ground moves (26 records) and, with it, the rollover,
   pin-cover and pick-up pairs, before enabling ground grapples
   (recommended); or keep the catalog 0/0 and accept misplaced moves as a
   known limitation.
2. **Hold and pin release (escape, kick-out, rope break):** release
   immediately: the actor to 48, the receiver to 49 if his hold clip ends
   lying, otherwise 48, `UNVERIFIED` (recommended); or keep the gap. Lying
   receivers then get up through 79 as usual.

   **Amended:** 133 of the 138 hold and pin loops roster-wide carry end code
   0, so "his hold clip ends lying" would almost never hold and every held
   wrestler would pop upright. The approved rule reads his current pose
   instead: pelvis below 40 cm = on the mat (49), head 40 cm or more above
   the pelvis = sitting, torso facing down = face down; otherwise 48. 87 of
   the 147 hold-loop receivers end with the pelvis below 40 cm. A 49 entry
   without a lying end code lies on the pose for that posture (codes 20, 21,
   44, 45).
3. **Submission crawl:** each accepted press (at most one every 3 updates)
   moves the pair **4 units** toward the nearest in-ring rope, the rope break
   firing on contact, `UNVERIFIED` (recommended); or keep the gap. From the
   centre that is about 50 presses, five seconds of fast mashing.
4. **Referee count in the sandbox:** a preview-only stand-in from the match
   rule (count 1, 2, 3 at 30, 60, 90 updates of the pin; 3 reports the
   pinfall), replaced by the director later (recommended); or keep the gap.

## Method and reproduction

1. `npx vitest run --config docs/animations/mat-source-packet/scripts/packet.vitest.config.mjs`
   runs `scripts/inventory.check.test.ts` against the real `src/` catalog and
   moveset pipeline, with Vitest's root and caches in a temporary directory,
   and writes `inventory.json`.
2. `node docs/animations/mat-source-packet/scripts/analyze.mjs` decodes the
   clips with the grapple packet's `glb.mjs` and writes
   `analysis_results.json`.
3. The Blender check imported `choke-hold-part-2.glb` and its target twice
   (Blender 5.0.1, MCP add-on 1.8, protocol 15), one target turned 180° about
   the actor's origin, at frame 10.

Not established: placements for any shared mat pair or ground move, which
approach the source picks, gameplay timing for the shared clips, the drag,
and how the source animates entering 70.
