# Ground placement review (package G, part 2)

Reviewed **2026-11-24** with skinned meshes in Blender (5.0.1, MCP add-on 1.8)
and headless decoding of the repository GLBs. This is the mesh placement review
the user chose in the [mat source packet](mat-source-packet.md) (decision 1),
before ground grapples are enabled. It covers the preview roster's 26 ground
records, their 12 hold and pin continuations, the 70 setup motion and the
shared rollover, pin-cover and pick-up pairs. The user **approved all seven
recommendations on 2026-11-24** ([decisions](#decisions-requested)), and the
ground grapple and rollover slice was integrated the same day
([integration](#integration), decision log §33). A later
[roster spot check](#roster-spot-check) the same day (decision log §35) found
that the category placements hold for the rest of the roster, and applied them
to its 45 other ground-move receivers and 37 continuation receivers.
Every one is a VPG stand-in, to be marked `UNVERIFIED` in code; none is a
recovered source rule.

**Outcome**

| Question | Finding | Status |
| --- | --- | --- |
| Ground-move placement | **One placement per slot category** fits every move and the shared reversal of that category: the attacker starts 0.3–0.8 m outside the end he works on (head or feet), facing along the opponent's body | Approved; integrated |
| Catalog 0/0 | At 0/0 the bent attacker stands on the opponent (frame-0 overlap for the sitting and kneeling postures), and 22 of the 26 records score worse than at their category placement | Replaced for the preview's 26 records |
| Hold and pin continuations | 10 of 12 loops continue part 1 in part 1's own clip frame (0.7–3 cm), but the engine re-bases the actor first, so he jumps by part 1's whole travel: **26–195 cm**. The same affects the integrated front and back holds (Surfboard Stretch 52 cm, School Boy 36 cm, Choke Takedown 172 cm) | Approved; integrated (attacker re-anchored, opponent placed) |
| 70 setup motion | **12168** (`going-down-on-one-knee-12168`) goes from the standing stance to the bent ground-grapple pose (3.5 cm mean) without travel; the state table lists it as the sample animation for state 54, which is entered from 70 | Approved; integrated |
| Rollover 54/55 | Approach 3 lifts the legs from the **feet** spot; 1, 2 and 4 roll him from the **head** spot. The opponent ends turned 180° | Approved; integrated |
| Pin cover 68/69 | Four approaches, each one placement for cover, loop, kick-out (step 3) and stand-up (step 4, which follows the loop) | Placements recorded; selector with the dives (M9) |
| Pick-up step 1 (56) | The attacker stands at the opponent's side, about 0.76 m away, and lifts the head; approach = posture × the side the head is on | Placements recorded for state 56; steps 4–5 open |

Machine-readable results: [`inventory.json`](ground-placement-review/inventory.json)
(records, continuations and other preview holds), [`mesh_results.json`](ground-placement-review/mesh_results.json)
(per-record mesh metrics at the proposed and catalog placements),
[`continuations.json`](ground-placement-review/continuations.json) (handoffs),
[`shared_placements.json`](ground-placement-review/shared_placements.json) and
[`chains.json`](ground-placement-review/chains.json) (shared pairs).
The proposed changes are in [`manifest.json`](ground-placement-review/manifest.json).

## Rules the review follows

From the specs and research tables, unchanged:

- A standing wrestler within 100 units (pelvis to pelvis) of an opponent in 49
  enters 70/71 with A. The slot comes from the opponent's posture and **which end
  the attacker is at** (`nm-slot-map.csv` rows 236–251, index
  `head*4 + sitting*2 + facedown`; Special! 155–158 for lying opponents). The
  engine already resolves `atHead` and calls `groundSetup(actor, receiver,
  atHead)`.
- The move is chosen **inside 70** (step 4). So when 70 begins, only the end and
  the posture are known: the source cannot position the attacker for a
  particular move, only for a category. Every move in a category, and that
  category's reversal (237 … 251, played from 71 with the roles swapped), must
  start from the same relative placement.
- Every ground move starts with the attacker in one bent-over pose at his origin
  and the opponent in his lying pose at his own root (mat packet).

## Method

All 38 pairs were imported into a separate Blender scene
(`VPG Ground Placement Review`; the user's scene is untouched) with
[`scripts/blender_ground.py`](ground-placement-review/scripts/blender_ground.py),
which reproduces the engine's world positions for a paired move: the actor at
the origin, the target parented to a placement empty, root motion in the clips.
For each candidate placement the script intersects the two skinned meshes on
every baked sample and records:

- **contact**: an actor face of the record's `part_used` (arms, legs, body or,
  for "flying", any) touching a target face of its `part_hit`;
- **support**: every target bone that rises more than 20 cm above its frame-0
  height must touch the attacker on that frame (something has to hold it up);
- **core overlap**: torso, neck or head faces of both bodies intersecting;
- **depth**: sampled vertices more than 5 cm inside the other mesh, including
  on frame 0.

These numbers alone mislead. Unconstrained searches settle on odd turns
(240°, 60°), and they score the face-down Camel Clutch best at 0.2 m, with the
attacker beyond the head. Joint-only pre-fits (grip co-motion, hand distance)
were also unreliable and were dropped. So the review combined them with a
category-constrained search (yaw 0/90/180/270, x ±0.4 m, z −1.4 to +1.8 m in
0.1–0.2 m steps, summed over every move of the category plus its inverted
reversal) and a visual check of each record at the winner. A joint probe
([`scripts/probe.mjs`](ground-placement-review/scripts/probe.mjs),
[`scripts/poses.mjs`](ground-placement-review/scripts/poses.mjs)) checked
facing and contacts in numbers. It caught a wrong but plausible-looking fit:
at yaw 0 the face-down Camel Clutch's attacker ends sitting on the back but
facing the feet ([rejected sheet](ground-placement-review/screenshots/camel-clutch-238-yaw0-rejected.png)).

## Proposed category placements

Receiver (the opponent) relative to the actor (the attacker), engine metres in
the actor frame, yaw about +Y; quaternions `[0, 0, 0, 1]` for 0° and
`[0, 1, 0, 0]` for 180°. "Start spot" is where the attacker stands at frame 0,
in the opponent's frame.

| Category (slots) | Placement | Start spot | Records reviewed |
| --- | --- | --- | --- |
| Face up, head (236, 155) | **[0, 0, 1.0] m, 0°** | 0.28 m past the head, facing the feet | Armbar 02, Head Pound, Choke Hold, People's Elbow, Undertaker's Pin; reversal 237 |
| Face down, head (238, 156) | **[0, 0, 1.3] m, 180°** | 0.60 m past the head | Sitting Reverse Armbar, Camel Clutch (1519); reversal 239 |
| Face up, feet (240, 157) | **[0, 0, 1.5] m, 180°** | 0.82 m past the feet | Groin Knee Drop, Side Leg Lock, Knee Smash, Figure 4 Leg Lock; reversal 241 |
| Face down, feet (242, 158) | **[0, 0, 1.4] m, 0°** | 0.70 m past the feet | Single Crab, Knee Stomp; reversal 243 |
| Sitting, head (244) | **[0, 0, 0.9] m, 0°** | 0.83 m behind his back | Sleeper Hold; reversal 245 |
| Sitting, feet (248) | **[0.2, 0, 0.6] m, 180°** | at his feet, facing him | elbow crush (2006); reversal 249 |
| Kneeling, head (246) | **[−0.2, 0, 1.2] m, 180°** | 0.66 m past the head | Mahistrol Cradle, Camel Clutch (1584); reversal 247 |
| Kneeling, feet (250) | **[0, 0, 1.0] m, 0°** | 0.73 m behind him | knee stomp (2008); reversal 251 |

The reversals (237 … 251) use the inverse: the bent attacker (their receiver)
relative to the downed defender. That is `[0, 0, −1.0] m / 0°` for 237 and
`[0, 0, −1.4] m / 0°` for 243; the 180° categories invert to themselves.

Sheets, five evenly spaced samples per record (blue attacker, red opponent):
[face up, head](ground-placement-review/screenshots/face-up-head.png),
[face down](ground-placement-review/screenshots/face-down.png),
[face up, feet](ground-placement-review/screenshots/face-up-feet.png),
[sitting and kneeling](ground-placement-review/screenshots/sitting-kneeling.png).

What the sheets show:

- **Face up, head.** The attacker bends over the head on frame 0, then Armbar 02
  holds the arm across the chest, the Head Pound kneels at the shoulder, the
  Choke mounts the chest with the hands on the neck, Undertaker's Pin covers,
  People's Elbow straddles the chest, and the upkick reversal launches him.
  The alternative 180° / 0 (the mat packet's Choke check) also gives a clean
  choke from behind the head, but there the attacker's front foot is on the
  opponent's chest on frame 0, and the other four moves fit worse
  ([sheet](ground-placement-review/screenshots/face-up-head-alternative-180.png)).
- **Face down, head.** Both moves step over the head, turn and sit on the back:
  the arm is pulled up, or the chin is drawn back into the hands (Camel Clutch).
- **Face up, feet.** The attacker lifts the legs into his hands before the Groin
  Knee Drop, so the move the mat packet called unfittable fits once the end
  is right. The Side Leg Lock and Figure 4 step in and lock the legs.
- **Face down, feet; kneeling; sitting.** The Single Crab, both knee stomps and
  the elbow crush work a leg from the feet. The Mahistrol Cradle rolls the
  opponent up with the attacker, instead of finishing 1–2 m apart as at 0/0.
  The kneeling Camel Clutch sits on the back, and the Sleeper wraps the neck
  from behind. At 0.6 m the Sleeper's bodies pass through each other; at
  0.9 m there is no torso overlap.

Scores ([`mesh_results.json`](ground-placement-review/mesh_results.json)) are
higher than at the catalog 0/0 for 22 of 26 records. The four exceptions are
small: the face-down Camel Clutch (2 vs 9), and three reversals whose
defenders rise through their own lifted limbs, which the support term counts
against them. Frame-0 overlap at 0/0 is 9–19 deep vertices for the sitting and
kneeling categories, against 0–6 at the proposals.

**Confidence.** The category structure is the strongest evidence: every
category's best joint fit lands on an aligned yaw (0° or 180°) at a distance
that puts the attacker just outside the end he is at, and its reversal agrees.
The exact distances are uncertain by about ±0.1–0.2 m: the score is noisy
between neighbouring 0.1 m steps, and the sheets, not the score, decided
between close values. The 0.2 m sideways offsets in the sitting-feet and kneeling-head
categories follow those poses' off-centre heads. Moves in the five categories
with one or two reviewed moves (sitting, kneeling, face-down feet) have the
least support. Status `hypothesis` throughout.

**Scope.** Only the preview's 26 records were reviewed here. The roster has 71
ground records in all; the 26 include all eight shared reversals. The other 45
were checked later ([roster spot check](#roster-spot-check)).

## Hold and pin continuations

After part 1 of a hold, the engine starts the continuation loop (72/73, 68/69)
without root motion from the actor's current base, then re-places the receiver
from it (`Mat.commitSubmission` → `alignReceiver`). The base has by then
absorbed part 1's pelvis travel.

| Continuation | Actor, same clip frame (part 1 last → loop first) | Actor jump in the engine today | Part-1 travel |
| --- | --- | --- | --- |
| 10 of 12 ground loops | 0.7–2.8 cm | **26–195 cm** (Choke 105, Mahistrol 195) | 27–193 cm |
| Armbar 02 → 68, Camel Clutch 1519 → 1520 | 78 / 125 cm (actor clip re-based) | 19 / 4 cm | 76 / 121 cm |

The receivers' loops all continue part 1 in its frame (0.3–3.4 cm). So for most
holds the loop is authored to continue in part 1's clip frame, and the engine
counts the travel twice. Other preview holds already reachable in the sandbox
show the same jump ([`continuations.json`](ground-placement-review/continuations.json),
"other preview hold"): Rock's Surfboard Stretch 52 cm, Taker's Abdominal Stretch
52 cm, Austin's School Boy 36 cm, Kane's Sleeper Hold 26 cm and the Choke
Takedown continuation 172 cm.

**Proposed rule.** At a continuation start, re-anchor each member's base so
that his first loop pelvis (x, z) lands on his last part-1 pelvis, keeping his
yaw. This handles both export conventions without per-file flags. Measured
over all 12 ground continuations, it leaves a pose-only jump of 0.7–3.5 cm for
both members. The receiver placement the same rule implies equals part 1's
placement for the ten same-frame loops (within 2 cm). For the two re-based
ones it is `[0.21, 0, 0.24] m / 0°` (68) and `[0, 0, 0.05] m / 180°` (1520).

## The 70 setup motion

No ground move's clip goes from standing to the bent pose. One shared clip does:
**12168**, already in the catalog with engine-CSV timing (10 updates, its 10 baked
half-frames) and used for the kneel taunt. Its first frame is 14.5 cm from the
standing stance (11737), and its last frame is **3.5 cm** from the bent pose
(the rollover's first frame, which every ground move's first frame matches
within 1.4–5.5 cm), with no root travel. `nm-player-states.csv` names "Going
down on one knee" as the sample animation of state 54, the rollover entered
from 70. Pick-up step 1 (12248–12254), the mat packet's nearest candidate,
ends 17–28 cm from the bent pose and travels 33 cm.

The start spots are 0.6–1.5 m from the opponent's root, while A works within
1.0 m pelvis to pelvis. So the setup has to move the attacker; the opponent,
lying, should not move. Today's `groundSetup` hook moves the receiver instead
(`alignReceiver`).

## Shared mat pairs

Done after the first four decisions, as decision 4 asked. Sheets:
[rollover, face down, 1–2](ground-placement-review/screenshots/rollover-face-down-approaches-1-2.png),
[3–4](ground-placement-review/screenshots/rollover-face-down-approaches-3-4.png),
[rollover, face up, 1–2](ground-placement-review/screenshots/rollover-face-up-approaches-1-2.png),
[3–4](ground-placement-review/screenshots/rollover-face-up-approaches-3-4.png),
[pin covers and pick-ups](ground-placement-review/screenshots/pin-cover-and-pick-up.png).
Results: [`shared_placements.json`](ground-placement-review/shared_placements.json)
and [`chains.json`](ground-placement-review/chains.json) (step continuity).
The overlap score cannot rank these pairs. It saturates on any touch, and a
stricter "lifted bones must be held" score stays flat because the opponent
partly lifts himself. So the fits come from the poses, checked visually. The
earlier preliminary reading (side approaches best,
[`shared_preliminary.json`](ground-placement-review/shared_preliminary.json))
came from that saturating score and is superseded.

### Rollover (54/55)

- **Identity and timing.** The actor clips are shared by both directions: 12358
  = 12366, 12362 = 12370, and 12360 = 12364 = 12368 = 12372. Each opponent clip
  starts in his lying pose at yaw 0 (0.2–0.3 cm) and ends in the opposite lying
  pose turned **180°** (0.5–2.9 cm), so the opponent needs a 180° end turn to
  continue in 49. The actor ends where he started (seam 1.5–4 cm). There are no
  timing rows; the baked lengths are 32 (approaches 1, 3) and 24 (2, 4)
  half-frames.
- **Approaches.** Approach **3** lifts the opponent's legs and flips him by
  them. It fits only at the **feet** spot, where the legs rise into the hands,
  in both directions. Approaches **1, 2 and 4** roll him about his long axis
  (1 and 4 one way, 2 the other; 4 also raises an arm and the head). At the
  **head** spot the hands stay on the head and shoulders through the roll; at
  the feet spot they hold only the feet. Side spots also look plausible for
  1, 2 and 4 at 0.9 m (0.6 m puts the attacker on the opponent), but the
  attacker would first have to move there from his 70 spot.
- **Placement.** The current category placement for the opponent's posture and
  end before the roll, so the attacker does not move: face down head
  [0, 0, 1.3] m / 180°, face down feet [0, 0, 1.4] / 0°, face up head
  [0, 0, 1.0] / 0°, face up feet [0, 0, 1.5] / 180°. On the face-down set,
  approaches 2 and 4 hold the opponent 10 cm off-centre throughout, a 10 cm
  shift at the start.

### Pin cover (68/69)

Each approach's four steps share one clip frame. Step 1 (cover), step 2 (loop)
and step 3 (kick-out: the pinner is thrown and ends lying) follow each other
within 0–6 cm. Step 4 (the pinner stands up) continues **step 2** (0–0.7 cm),
not step 3 (49–56 cm), so it is the release from the cover itself, after a
rope break or the count. Placements from the step-2 loop (the pinner's pelvis,
chest and head over the opponent's), all 180°:

| Approach | Cover | Placement |
| --- | --- | --- |
| 1 (12256–12263) | face down along him, chest to chest | [0, 0, 0.25] m |
| 2 (12266–12273) | the same, 44 cm further up his body | [0, 0, 0.70] m |
| 3 (12276–12283) | cradle: rolls his legs up | [−0.13, 0, 1.6] m |
| 4 (12286–12293) | diagonally across one side | [0.12, 0, 0.65] m |

The covers start with the pinner bent at the opponent's waist (approaches 1, 2,
4) or feet (3), not at a 70 spot. They serve plain pins after dives (milestone
9), where the diver's landing decides the start, so the approach selector
belongs with that milestone. No cover is reachable in the sandbox today.

### Pick-up step 1 (56)

Each step 1 starts standing and ends crouched with both hands lifting the
opponent's head (to 31–42 cm). The attacker leans left in approaches 1 and 4
and right in 2 and 3. The head fixes the hands (spread 1–4 cm over the last
five samples at any turn). End-on turns put a foot within 3–13 cm of the
opponent's torso. That leaves the attacker standing at the opponent's side,
about 0.76 m from his root, with the head on the side he leans to:

| Approach | Opponent | Head on the attacker's | Placement |
| --- | --- | --- | --- |
| 1 (12248) | face up | left | [0.06, 0, 0.76] m / 90° |
| 2 (12250) | face up | right | [−0.06, 0, 0.76] m / 270° |
| 3 (12254) | face down | right | [−0.23, 0, 0.75] m / 90° |
| 4 (12252) | face down | left | [0.22, 0, 0.76] m / 270° |

Steps 1–3 continue in one frame (1–5 cm); steps 4 and 5 do not (17–104 cm even
after pelvis re-anchoring), so they need their own handoff review when state 56
is integrated. State 56 is not registered in the sandbox.

**Resolved 2026-11-25:** steps 4 and 5 are branches (4 after step 2, 5 after
step 1), each continuing in the same frame; see the
[pick-up source packet](pick-up-source-packet.md). Pick-up is integrated
(decision log §38).

## Decisions requested

All four were approved as recommended on 2026-11-24
([Mat source packet checkpoint](../combat/IMPLEMENTATION-DECISIONS.md#27-package-e-recovery-integration-and-package-g-mat-source-packet--2026-11-27)).

1. **Ground-move placements:** one placement per slot category as tabled (the
   reversals inverted), status `hypothesis`, applied to the preview's 26
   records (recommended). Or fit each move separately (no reviewed fit beats
   its category clearly, and 70 cannot know the move), or keep the catalog
   0/0. Optionally, extend the categories to the rest of the roster's ground
   files now, unreviewed, or after a sample check (recommended: later).
2. **Continuation handoff:** the pelvis re-anchoring rule for every
   continuation start (ground, front and back holds and pins), with the derived
   continuation placements (recommended). Or keep the engine and add derived
   placements only: the receiver continues, but the attacker still jumps
   26–195 cm on 10 of the 12 ground holds, and the integrated holds keep their
   jumps.
3. **70 setup:** play **12168** (10 updates; see the correction under
   [integration](#integration)) on the attacker while code motion
   slides and turns him from where he pressed A to the category start spot. The
   opponent stays put and loops his lying pose (71). 70 then holds 12168's last
   pose until a pick, C-Left or the opponent's reversal, `UNVERIFIED`
   (recommended). Or snap the attacker to the start spot at the move start (a
   pop of up to about 1.5 m).
4. **Next step:** continue this review with the rollover, pin-cover and pick-up
   placements and their approach selectors before integrating the ground setup
   (recommended). Or integrate decisions 1–3 first, which makes ground moves
   playable while rollover and cover keep their gaps.

Requested after the shared pairs; all three approved as recommended on 2026-11-24:

5. **Rollover:** from 70, the attacker stays at his category spot, and the pair
   plays at that category placement. Approach 3 at the feet; at the head, 1, 2
   or 4 picked by the match RNG. The opponent turns 180° at the end, and the
   clocks are the baked lengths (32 or 24 updates), `UNVERIFIED`; then the
   existing release (48 / 49, posture flipped) (recommended). Or always
   approach 1 at the head, or move the attacker to a side spot first.
6. **Pin cover:** record the four approach placements now (`hypothesis`):
   step 3 for a kick-out and step 4 for any other release. Leave the approach
   selector to milestone 9's dives, where the cover starts (recommended). Or
   keep the generic cover a gap until then.
7. **Pick-up step 1:** record the four placements and the approach rule
   (posture × the side the head is on) for state 56's integration, steps 4–5
   to be reviewed then (recommended). Or leave pick-up out of this packet.

## Integration

Integrated on 2026-11-24 after the user approved all seven decisions
([Mat integration checkpoint](../combat/IMPLEMENTATION-DECISIONS.md#28-package-g-mat-integration-and-package-h-increment-1-ring-positions-packet--2026-11-27)).

- **Data.** `src/data/combat/ground.ts` holds the eight category placements,
  the 12168 setup, the rollover pairs by posture and approach, and, recorded but
  not wired, the pin-cover (decision 6) and pick-up (decision 7) placements.
  `scripts/apply_placements.py` wrote the 26 move receivers and 12 continuation
  receivers into `data/animations/animations.json` (status `hypothesis`; the
  catalog schema has no "derived" status). The 16 rollover files gained
  verified identities in `animation-file-map.json` and `mat-fallback` clocks in
  `animations.ts` (baked lengths; opponent end codes 20/21 and the 180° turn).
- **Selectors.** `matSelection.ts`: `groundCategory`, `inversePlacement`,
  `groundSetupPlan` and `rolloverPlan`, wired in the strike preview.
- **Engine.** `Mat` moves the attacker over the setup clip to the inverse of the
  category placement while the opponent keeps his lying loop. C-Left now enters
  70 first and decides at the end of the setup: still held drags (a gap), else
  the rollover. Both rollover members start on the same update, so the
  opponent's end turn lands straight on his lying pose. At every continuation
  start after a move, the attacker's base is re-anchored by pelvis continuity
  and the opponent is placed from it by the continuation's placement.
- **Decision 2 as implemented.** The packet described re-anchoring each member.
  When nothing displaces the opponent during part 1, that is identical to
  re-anchoring the attacker and placing the opponent by the derived placement:
  the derived placements were computed for exactly that. The combat browser gate
  found a case where they differ. Near a corner the ropes pushed Rock 48 cm
  during the 15020/15021 counter, and re-anchoring both members would have kept
  Austin's grip 48 cm from Rock for the whole 15023 hold. The engine therefore
  re-anchors the attacker and places the opponent by the continuation's
  placement, which also keeps the approved P2 authoritative. On 15022/15023 the
  attacker's largest joint jump falls from 7.17 to 5.00 cm and the opponent's
  rises from 2.94 to 5.35 cm (he moves with the attacker's 3.6 cm root-offset
  correction).
- **Correction.** Decision 3 said 15 updates for 12168, from the handoff's data
  table; `nm-engine-animations.csv` gives 10 (its baked length), and the engine
  uses the CSV. The handoff table is corrected.
- **Evidence** (real clips, preview, virtual pad; `tests/combat/groundSelection.test.ts`):
  Undertaker's setup lasts 10 updates and ends exactly 1.0 m from Austin's root
  while Austin does not move; the Choke Hold's re-placement of Austin is a no-op,
  and the hold starts with the attacker moving under 6 cm (was 105 cm) and the
  opponent under 5 cm. Rock's Armbar 02 (a re-based loop) and Surfboard Stretch
  (was 52 cm) hold starts stay under 12 and 6 cm. A C-Left at the feet of a
  face-down Austin plays approach 3 from the face-down feet spot and leaves him
  face up on lying pose 1, continuous within 5 cm.

## Roster spot check

Done on 2026-11-24 (decision log §35). Decision 1 approved the category
placements for the rest of the roster only after a spot check. Files are in
[`roster/`](ground-placement-review/roster/).

**Inventory.** The 64 reference movesets reach **71 ground records**
([`roster_inventory.json`](ground-placement-review/roster/roster_inventory.json)).
The 26 reviewed ones include all eight shared reversals (one per category,
used by every wrestler). That leaves **45 move receivers**, none of them in the
sitting-feet or kneeling-feet categories: face up head 12, face up feet 12,
sitting head 7, face down feet 7, face down head 6 and kneeling head 1. 38 of
them continue into a hold or pin (39 loops; one, 68, is shared with the
reviewed Armbar 02).

**Start poses (all 45).** The category rule rests on every move in a category
starting from the same relation. It holds roster-wide. Each receiver's first
frame matches its category's reviewed receivers exactly: the same pelvis spot,
head direction and head height (to the centimetre and degree). Every attacker
starts in the same bent pose at his origin, within 4 cm.

**Capsule screen (all 71).** [`roster_screen.mjs`](ground-placement-review/scripts/roster_screen.mjs)
models each bone as a capsule and computes the review's score without Blender
([`screen.json`](ground-placement-review/roster/screen.json)). On the reviewed
moves it agrees with the mesh about which of the category placement and the
catalog 0/0 is better for 18 of 19; the miss is the review's own exception
(the face-down Camel Clutch). It is weak on reversals, which are all already
reviewed. On the 45, the category placement scores higher than 0/0 for 42.
Rear Naked Choke 1523 scores lower, and Cocky Pin and Clutching Punch tie.
Like the mesh search, its per-record best placement is noisy, so it only
flagged outliers.

**Mesh and visual check (24 of 45).** All 9 outliers, both thin categories
(five of seven sitting-head moves, the only kneeling-head one), the most-used
moves and controls in each category. Scored as in the review
([`mesh_spot_check.json`](ground-placement-review/roster/mesh_spot_check.json));
sheets at the category placement, five samples each:
[face up, head 1](ground-placement-review/roster/screenshots/face-up-head-1.png),
[2](ground-placement-review/roster/screenshots/face-up-head-2.png),
[face down, head](ground-placement-review/roster/screenshots/face-down-head.png),
[face up, feet](ground-placement-review/roster/screenshots/face-up-feet.png),
[face down, feet](ground-placement-review/roster/screenshots/face-down-feet.png),
[sitting and kneeling, head](ground-placement-review/roster/screenshots/sitting-kneeling-head.png).

| Move (record) | Slots | Users | Score, category / 0/0 | Frame-0 depth, category / 0/0 |
| --- | --- | --- | --- | --- |
| Cocky Pin (2104) | 155 | 3 | 9 / 7 | 3 / 3 |
| Clutching Punch (1494) | 236 | 30 | −4 / −4 | 18 / 4 |
| Venis Grind and Punch (1518) | 236 | 1 | −127 / −112 | 0 / 11 |
| Goku-Raku Stretch (2110) | 155 | 1 | −44 / −94 | 5 / 3 |
| Mounted Position Punching (1506) | 236 | 5 | −29 / −24 | 0 / 11 |
| Armbar 01 (1490) | 155, 236 | 5 | 36 / −28 | 0 / 4 |
| Strangle Hold (1512) | 155 | 1 | 70 / −58 | 13 / 3 |
| Rear Naked Choke (1523) | 238, 156 | 10 | −48 / −35 | 11 / 2 |
| Mahistrol Cradle (1521) | 238 | 14 | 45 / 32 | 8 / 11 |
| Crippler Crossface (2117) | 156 | 1 | −1 / −23 | 3 / 15 |
| Headbutt to Groin (1537) | 240 | 4 | −6 / −32 | 3 / 0 |
| Spinning Leg Crush (1547) | 240 | 3 | 0 / −28 | 15 / 8 |
| Single Leg Crab (1545) | 240 | 7 | 99 / −35 | 15 / 6 |
| Sharpshooter (2126) | 157 | 1 | 71 / −61 | 3 / 2 |
| Release German Suplex (1561) | 158 | 1 | −4 / −42 | 5 / 21 |
| Bow and Arrow Lock (1554) | 242 | 6 | 48 / −83 | 3 / 9 |
| Reverse Achilles Lock (1562) | 242 | 6 | 35 / −34 | 4 / 12 |
| Mexican Surfboard Stretch (1559) | 242 | 2 | 95 / −58 | 6 / 10 |
| Neck Wrench (1576) | 244 | 1 | −3 / −40 | 7 / 50 |
| Buffalo Sleeper Hold (1568) | 244 | 2 | 46 / −6 | 7 / 45 |
| Front Headlock (1574) | 244 | 1 | −4 / −39 | 8 / 47 |
| Ne-han (1578) | 244 | 1 | 64 / −68 | 0 / 46 |
| Surfboard Stretch (1582) | 244 | 2 | 6 / −39 | 3 / 53 |
| Rear Naked Choke (1588) | 246 | 7 | −16 / −32 | 2 / 33 |

What the sheets show: every one of the 24 works the end it starts at, faces
along the body and makes the contact its name describes. The three moves that
score below 0/0 are mounts or lie along the back: Mounted Position Punching
and Venis Grind and Punch step over the chest and straddle it, and Rear Naked
Choke lies on the back. The score counts that torso-on-torso contact as core
overlap, as it did for the reviewed face-down Camel Clutch. Venis Grind's low
score comes from the opponent's raised limbs, which the support term counts
as unsupported at any placement. Cocky Pin stands at the head with a foot on
the chest. All 24 follow the reviewed pattern.

**Category distances.** Re-running the review's category-constrained sum
with the sampled moves added moves no category optimum by more than 0.2 m:
face up head peaks at 1.2 m (approved 1.0; 1.0 and 1.3 score within 1% of each
other), face down head 1.2 (1.3), face up feet 1.3 (1.5, within 1%), face
down feet 1.5 (1.4), sitting head 1.0 (0.9, within 4%), kneeling head 1.1
(1.2). That is within the review's stated ±0.1–0.2 m uncertainty, so the
approved values stand.

**One per-move outlier.** At the face-up head category's 1.0 m, the
Goku-Raku Stretch attacker's legs pass through the opponent's back while he
lifts him to sitting (samples 28–84; 759 deep vertices against 121 at 1.3 m;
[sheet](ground-placement-review/roster/screenshots/goku-raku-stretch-1.0-vs-1.3.png)).
70 cannot know the move, so it keeps the category placement. The overlap is
recorded as a known limitation of one Special! move with one user.

**Continuations.** [`roster_continuations.mjs`](ground-placement-review/scripts/roster_continuations.mjs)
derives each continuation receiver's placement with decision 2's rule, using
the review's formula `t_c = t1 + rot(r(n) − cr(0), y1) − (a(n) − ca(0))`,
`y_c = y1`. It reproduces all 12 reviewed values exactly
([`continuations.json`](ground-placement-review/roster/continuations.json)).
That formula assumes no turn at the handoff. Since the
[end-turn rule](#end-turns-on-continued-moves) the engine applies none there.
Before it, the engine turned the attacker at the handoff, which mattered only
for Ultimate Punching among the ground moves.
The two loop files shared by two moves derive the same value from both
(15740: Armbar 01 and 02, `[0.21, 0, 0.24]` m / 0°; 15872: Mounted Position
Punching and Venis Grind and Punch, `[0, 0, 1.0]` m / 0°). With the rule, pose-only
jumps are 0–5 cm mean, as in the review. The largest are Mounted Position
Punching and Venis Grind (actor 5.3 / 13.8 cm max) and Eastern Stretch (4.9 /
20.7 cm), all authored in the clips.

**Applied.** [`roster_manifest.py`](ground-placement-review/scripts/roster_manifest.py)
writes [`roster/manifest.json`](ground-placement-review/roster/manifest.json)
(with the previous assumed values from `95b3ae3b`), and `apply_placements.py`
now applies it with the review's own entries. 45 move receivers gained their
category placement, and 37 continuation receivers (38 entries, 15872 twice)
their derived placement, all `hypothesis` with no `raw`. Ultimate Punching's
(15882, `[0.01, 0, 1.01]` m / 0°) followed once the end-turn rule below was
settled. `tests/combat/groundSelection.test.ts` checks every roster ground
receiver against its category, and all 51 continued ground moves against the
derivation recomputed from the real clips with the engine's own loader and
`rotate`.

Not established: the same as the review, plus how the source itself treats
end turns on continued moves, and the 21 unsampled moves beyond the start-pose
and capsule checks.

### End turns on continued moves

Ultimate Punching (2113, slot 155, one user) ends part 1 and its loop with a
−146.6° attacker turn (the CSV's 146.6 with end code 1, back to stance). The
engine applied it when part 1 completed, before re-anchoring, and again at
every loop wrap, although the loop is authored without it: unturned, it
continues part 1 within 3.6 cm mean and its seam closes within 2.8 cm; turned,
both jump about 50 cm. The attacker would have spun 146.6° per loop. The user
approved the recommended rule on 2026-11-24 (decision log §36), after this
check of all nine roster continued moves with turns
([`end_turns.mjs`](ground-placement-review/scripts/end_turns.mjs),
[`end_turns.json`](ground-placement-review/roster/end_turns.json)).

- **What an end turn is.** For the 299 upright, stance-ending master clips with
  a turn of 20° or more, the turn equals the clip's final chest facing after a
  constant measurement offset (signed residual quartiles −29° to −15°). So
  `yaw += endTurn` re-aligns the base for a next clip authored facing +Z.
- **Continuations.** Somersault Kick ends as a release (its continuation is
  never played) and Shoulder Thrusts and Cocky Pin turn about −360°. In the six
  others, every loop continues part 1 and closes its seam unturned:

  | Move | Member, turn | Into loop, unturned / turned (cm mean) | Seam, unturned / turned |
  | --- | --- | --- | --- |
  | Knee Strikes 01 (Austin, 45) | actor, −270.7° | 3.8 / 36.2 | 3.2 / 35.1 |
  | Knee Strikes 03 | actor, −270.7° | 4.6 / 36.1 | 4.0 / 35.2 |
  | Knee Strikes 02 | receiver, −320.6° | 2.7 / 17.1 | 2.6 / 16.8 |
  | Stalling Piledriver | actor, −315.7° | 0.3 / 18.7 | 0.3 / 18.7 |
  | Jumping Armbar Takedown | actor, −182.1° | 0.7 / 66.7 | 0.0 / 66.7 |
  | Ultimate Punching | actor, −146.6° | 3.6 / 51.6 | 2.8 / 50.3 |

- **The release.** Applying the loop's turn when the hold releases to stance
  cuts the facing change (offset-corrected, mean over the loop): Ultimate
  Punching 149° → 31°, Knee Strikes 01/03 53° → 36°, Stalling Piledriver 28° →
  16°, Knee Strikes 02's receiver 30° → 14°.
- **Rule, as implemented.** A part 1 that hands off to its hold or pin loop
  applies no end turn (`continuesInLoop` in `pairedMoves.ts`); a loop applies
  none when it wraps (`Mat.advanceLoop`); the immediate release applies each
  member's loop turn once (`Mat.applyLoopEndTurns`). Links, strikes, counters,
  generic covers and other new moves keep the turn at completion.

## Reproduction

1. `npx vitest run --config docs/animations/ground-placement-review/scripts/review.vitest.config.mjs`
   writes `inventory.json` from the real catalog and moveset pipeline, with
   Vitest's root and caches in a temporary directory.
2. In Blender: `exec(open(".../scripts/blender_ground.py").read())`, then
   `G = bpy.app.driver_namespace["vpg_ground"]`, `G.build(keys)`,
   `G.cache(key)`, `G.score(...)`, `G.depth(...)`, `G.summary(...)` and
   `G.render(...)` (see the script's header). Keep each call under about 20 s;
   the add-on drops longer replies.
3. `node docs/animations/ground-placement-review/scripts/continuations.mjs`
   writes `continuations.json` (needs `mesh_results.json`);
   `node .../scripts/chains.mjs` writes `chains.json`; `poses.mjs`,
   `shared_poses.mjs` and `probe.mjs` print the pose and contact checks used in
   the text.
4. `scripts/sheet.py` and `scripts/stack.py` (system Python with Pillow)
   compose the render PNGs into the sheets.
5. Roster spot check: `npx vitest run --config docs/animations/ground-placement-review/scripts/roster.vitest.config.mjs`
   writes `roster/roster_inventory.json`; `node .../scripts/roster_screen.mjs`
   writes `roster/screen.json` (about 20 s); `node .../scripts/roster_continuations.mjs`
   writes `roster/continuations.json`; `python3 .../scripts/roster_manifest.py`
   writes `roster/manifest.json`; `python3 .../scripts/apply_placements.py`
   applies it (a re-run is a no-op); `node .../scripts/end_turns.mjs` writes
   `roster/end_turns.json`. `blender_ground.py` also resolves the
   roster's `R<record>` keys; `roster/mesh_spot_check.json` holds its scores.

Not established: source placements or a source setup motion, gameplay timing
for 70's hold and the shared pairs, how the source moves the attacker into
place, which rollover approach the source picks at the head, the cover's
approach selector, pick-up steps 4–5, the drag, skinned rendering in the game,
and any wrestler model other than the Austin mesh the clips carry.
