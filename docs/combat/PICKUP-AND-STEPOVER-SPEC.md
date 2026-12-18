# Pick-up and step-over spec (`56`/`57`, `158`, `159`)

**Status: integrated (`PS-D1..PS-D15` approved and merged 2026-12-17, `8af3b529` / `48c730d5`).** Evidence:
[pick-up and step-over packet](../animations/pickup-stepover-packet.md)
(headless Blender 5.0.1, a read-only Vitest engine probe, the 110 M10-08
replays, `analysis.json`, six contact sheets, reproducible with
`docs/animations/pickup-stepover-packet/scripts/run_all.sh`). Every value this
spec cites is in `analysis.json`; the rows to copy into data files are in
`analysis.json → proposed_data`. Base: `main` at `8776e8ae`.

## Source status

- **Confirmed** (source tables and HEAD code, packet §§2–3):
  - `nm-player-states.csv`: **56** is entered from "1 (R near lying opp,
    dist<100)"; **57** makes a "type 11 roll (health ≤128)", result
    unverified; **158** is entered from "1 (Run near lying opp)"; **159** has
    no entry text but state **3** lists 159 among its static setters; 158 and
    159 list **81 / 82** as setters; state 1 reads "R held→76/56/58/64;
    Run(C-Down) held→3/158".
  - `nm-engine-animations.csv`: **11979** "Stepping over a wrestler on the
    mat" (158; 24 updates; 208 cm; end code 1 → 48; end turn −2048 units =
    180°) and **11980** "Running up to a wrestler on the mat" (159; 17
    updates; 174 cm forward, 1 cm lateral; end code **12**; end turn −4
    units, about −0.4°). The CSV's decoded next-state label for code 12
    reads `1 standing`. See the running clip comparison below.
  - REVERSALS §8: type 11 "being picked up", Spirit table 100 → 600 …
    0 → 100.
  - The 64-file pick-up tree in `shared/ground/picking-up/` (4 approaches ×
    long steps lift / pull / stand / counter / half and short steps lift /
    stand / counter; receiver = actor + 1), with embedded file ids.
  - HEAD has **no** pick-up: the 2026-11-25 integration (`6f598aa8`,
    `src/game/combat/pickUp.ts`, `pickUpConfig`, 64 file-map rows,
    `pickUpReversalChance`) was dropped by merge `6d934a0f`. The
    "integrated" lines in `pick-up-source-packet.md` and
    `ground-placement-review.md` are stale.
- **Approved earlier** (2026-11-25, pick-up source packet decisions 1–4,
  then decision log §38, now lost from HEAD): the tree and its entry and
  approach walk; R still held at the end of the lift → full pick-up,
  released → half; the type-11 roll at health ≤ 128 with the banded Spirit
  table picks the ending; the face-down counter goes into the back hold
  81/82. This spec re-adopts them and amends only what `PS-D6`, `PS-D7` and
  `PS-D8` name.
- **Measured** (packet §§4–8): joins, end poses and fitted turns, BVH
  contact of every step and crossing, the engine prototype of all four
  states, ropes, boundaries and the M10-08 counts.
- **Inferred:** end code 12 is "stay running" for 11980. Its six uses in
  `nm-engine-animations.csv` are running clips 11835, 11839–11841, 11954
  and 11980. The 81/82 setters may be a generic grab interrupt. The source
  conditions for those setters are untraced.
- **Not in any source table:** the branch selectors of the pick-up, how 158
  and 159 align to the body, what happens near the ropes, and the body push
  during a crossing. Every rule for those is **VPG design**.

## Clips and seams

| Clip | Use | Length | Seams (measured) |
| --- | --- | --- | --- |
| lift (12248, 12250, 12254, 12252; short 12206, 12208, 12233, 12231) | 56/57 step 1 | 16–28 | attacker starts on stance 12519 (0 cm), 5–25 cm from idles; receiver 1.9–5.1 cm from its lying pose |
| pull, stand, counter, half | later steps | 14–28 | joins ≤ 4.9 cm attacker, ≤ 2.5 cm receiver, one shared origin |
| 11909 / 11910 | back-hold loop after the face-down counter | 30 | counter end 1.6–1.9 cm from the loop's poses |
| 11979 | 158 | 24 | start 2.8 cm from stance, 5–24 cm from idles and walks; end 1.4 cm from stance after the 180° turn |
| 11980 | 159 | 17 | start 3.6 cm from run phase 6; end 4.2 cm from run phase 0 (styles 0–5), 21 cm (style 6) |

## Decisions (awaiting approval)

- **PS-D1 Scope and clip identities.**
  - **Recommended:** 56/57 use only the 64-file tree. 158 plays **11979**
    and 159 plays **11980**: 159 is a **running hurdle** over a lying body
    that keeps running (end code 12 → 3), not a walk-up. The unpaired
    11951 / 11952 / 16107 stay unused.
  - **Alternatives:** (b) read 159 as "run up and stop" (end code 12 → 1
    through `endState`'s default); the clip's last pose is 4.2 cm from run
    phase 0 and 29 cm from stance, so a stop would need a second clip that
    does not exist.
  - **Evidence:** packet §§1–3, 7.
- **PS-D2 R in state 1: a fresh press picks up, everything else guards.**
  - **Recommended:** in `StrikeInput.standing`, after the corner taunt and
    **before** `if(w.pad.down&BUTTON.R)`, a **fresh R press**
    (`w.pad.pressed & BUTTON.R`) asks the pick-up (`PS-D3`). If it starts,
    R is used; otherwise the existing line guards on the same update, as
    today. R held from an earlier update never picks up; a wrestler already
    in 76 or 77 never enters 56; nothing in 76 changes.
  - **Alternatives:** (b) R held (the source wording "R held") picks up
    whenever eligible; a held guard that drifts near a lying opponent would
    then turn into a pick-up. (c) A double tap.
  - **Trade-off:** near a lying, eligible opponent a fresh R no longer
    guards. In Singles the only other wrestler is the lying one, who cannot
    strike from 49; in tag or multi a third wrestler can. Guard by holding R
    first, then approaching, still works.
  - **Evidence:** today R near a lying opponent always enters 76 (11
    updates for a one-update tap); HFSM line 444 lists "guard (76), pick up
    (56)" under R (packet §§3, 5).
- **PS-D3 Eligibility for 56.**
  - **Recommended:** the actor is in 1, not engaged, has a body; the target
    is `body.focus`, available, in **49**, `posture.lying`, not engaged, not
    `inTransition`. Both location bits must equal `LOCATION.RING`, or
    both must equal `LOCATION.FLOOR`. Require horizontal pelvis distance
    **> 0 and < 100 cm** and absolute
    `angleDifference(bearing(targetPelvis − actorPelvis), actorYaw)` **≤ 45°**
    after the existing `faceFocus` call. The facing cone is a VPG decision
    that leaves the same-update guard available when the target is behind
    the actor. Check the chosen form's full branch set and 11909/11910
    before pairing. Missing assets report a `"pick-up"` gap and R falls
    through to guard.
  - **Boundary priority:** keep standing transit, corner climb, and Run
    ahead of the R chooser. Eligibility excludes apron, turnbuckle, table,
    mixed surfaces, and the upright corner target in 24. State 58 (corner
    handling) remains deferred. A target lying near the ropes or corner
    qualifies under the same rules, with PS-D9 handling the boundary.
  - **Alternatives:** (b) select any nearby lying wrestler; (c) allow a
    360° pick-up as the previous VPG slice did.
  - **Evidence:** source row 56 provides the range; the old
    `PickUp.request` provides the focus, surface, and posture checks.
- **PS-D4 Plan and branches.**
  - **Recommended:**
    - Form by the target's end posture: 46 / 47 → **long**, 44 / 45 →
      **short** (`posture.sitting`).
    - `approach = (faceDown ? 3 : 1) + (x < 0 ? 1 : 0)`, where `x` is the
      attacker's pelvis in the target's frame
      (`rotate(attacker.pelvis − target.position, −target.yaw).x`); a tie
      takes +X.
    - Long form: R still down when the lift ends → **pull**, else **half**
      (approved).
    - After the pull (long) or the lift (short), the receiver rolls type 11
      once: only if receiver health ≤ **128** and not (attacker in Special
      and receiver not), chance `pickUpReversalChance(receiver spirit)`
      (600 / 500 / 400 / 300 / 200 / 100 for Spirit ≥ 100 / 81 / 61 / 31 /
      11 / else, out of 1000) through `match.rng.roll`.
    - Face up: success → **counter** (the receiver hits back), failure →
      **stand**. Face down: success → **stand** (the receiver escapes the hold),
      failure → **counter** (into the back hold). (Approved.)
  - **Alternatives:** (b) skip the Special rule (the old code rolled
    always).
  - **Evidence:** approved 2026-11-25 decisions 2–3; the Special rule
    copies `Mat`'s ground reversal.
- **PS-D5 Entry alignment and pose ease.**
  - **Recommended:**
    - `match.pair("handling", actor, 56, target, 57)`; the receiver is
      **anchored** (does not move); the attacker's start spot is the
      inverse of the chain's placement from the receiver.
    - The lift plays without root motion; the attacker glides to the start
      spot and turns to its yaw linearly over
      `clamp(ceil(distance / 9), 4, 10)` updates, then holds it (≤ 12.8 cm
      per update measured).
    - Capture `body.preparePoseStepLimit(20)` on both members before the
      clip change and invoke the returned callbacks after pose setup.
    - The step after the lift starts root-motion players at the existing
      shared clip origin and fitted relation. The following step uses
      `AnimationPlayer.continueWith` for each member to carry that origin.
      Advance each member at most once per match update. A finished player
      holds its final sample until both players report done.
  - **Alternatives:** (b) glide during the lift's own length, as the old
    code did (16–28 updates, slower than a walk on short distances);
    (c) no ease (start steps 59–83 cm attacker, up to 110 cm receiver from
    damage poses).
  - **Evidence:** packet §5 (entry 84 runs, damage-pose starts 24 codes;
    ordinary walk → idle is 31–56 cm).
- **PS-D6 Placements for approaches 3/4 (re-approval).**
  - **Recommended:** keep 1/2 (`[0.06, 0, 0.76]` / 90°,
    `[−0.06, 0, 0.76]` / 270°, long and short). Replace 3/4:
    3 long `[0.14, 0, 0.79]` / 90°, 3 short `[−0.02, 0, 0.81]` / 90°,
    4 long `[−0.14, 0, 0.79]` / 270°, 4 short `[0.02, 0, 0.81]` / 270°.
  - **Alternatives:** (b) the exact back-hold fits (3 long
    `[0.158, 0, 0.792]` / 90.9° …), which lose some hand contact on the
    lift; (c) keep the recorded values.
  - **Trade-off:** the proposed values leave the nearer hand 3–6 cm off the
    body during the face-down stand-up; the recorded values fuse the bodies.
  - **Evidence:** recorded: core-on-core contact in 7 of 16 tracks (3–19
    frames, up to 115 triangle pairs), 36–40 cm slide into the back hold,
    engine pelvises 5–22 cm apart in 81/82. Proposed: 0 core contact in all
    tracks, 0–7 cm slide, 35–41 cm apart (the loop's own 41 cm). Sheet
    `pickup_facedown_placements.jpg`.
- **PS-D7 Endings.**
  - **Recommended:** at the end of the last step (both players done), apply
    each clip's fitted `endTurn` about the kept pelvis, then:
    - **stand:** release to **48 / 50** and `timers.startStun(receiver,
      {type:2})` (amends the approved 48/48);
    - **counter, face up:** **51 / 48**, `startStun(actor, {type:2})`;
    - **counter, face down:** set 11909/11910, rebase each member onto its
      pre-handoff pelvis, and call `Grapples.prepareLockup(actor, receiver,
      {back:true, …}, match, pair)` (81/82, approved). The lock-up owns the
      final fitted spacing. If the handoff fails, release both to 48 with
      the same pose capture and pelvis rebase used for solo exits;
    - **half:** **48 / 49** (sitting 44 face up, all fours 45 face down),
      see `PS-D8`.
    - For solo exits, rebase the new clips to the pre-handoff pelvises.
      For all endings, capture the 20 cm pose ease before replacing the
      clips and activate it after the handoff.
    - Use the existing type-2 duration calculation, including its Spirit
      and Special rules. The pick-up adds no separate health, damage, or
      Spirit adjustment.
  - **Alternative:** (b) stand → 48/48 as previously approved. Even at its
    best yaw, stance 12519 is 20.4–21.2 cm from the last receiver pose.
    The fitted 12556 seam is 1.0–1.3 cm.
  - **Evidence:** packet §§4–5; sheet `pickup_endings.jpg`.
- **PS-D8 Half pick-up keeps the get-up countdown.**
  - **Recommended:** at 57 entry save `timers.snapshot(receiver)` (`getUp`,
    `knockdowns`); after the half's release into 49, restore both with a new
    `CombatTimers.restoreGetUp(w, saved)`. The half is not a new knockdown.
  - **Alternatives:** (b) today's 49 entry (the consecutive-knockdown
    formula gives **0**: the receiver is in 79 within 12 updates, measured);
    (c) a fixed 60 updates.
  - **Trade-off:** the 49 entry still makes its one type-7 roll (an RNG
    draw); only the timers are restored.
- **PS-D9 Pair boundary for 56/57.**
  - **Recommended:** run `motion.physics(w, match, "shared")` for each
    member after sampling it and before the step handoff. This uses the
    current pair solver for the mat, ropes, and ringside floor, translates
    both clips together, and bypasses member-to-member push. Adding the two
    leaves to `SHARED_BOUNDARY_STATES` also gives generic dispatch the usual
    `"sides"` fallback. Explicit `"shared"` is required for wall correction.
  - **Alternatives:** (b) solo boundaries (release pops up to 36.7 cm in the
    ring, 62.8 cm on the floor); (c) refuse floor pick-ups whose free path
    intersects a solid. The conservative plane check accepts 47 of 2,672
    attempts, so a production blocker would need a sweep using the live
    one-sided floor contact rules.
  - **Trade-off:** ring: 1,280 of 1,600 runs never push; the other 320 shift
    ≤ 21.1 cm per update, residual 0. Floor: 1,551 of 2,672 shared runs
    push; the floor cases flagged by the conservative plane check have a
    median largest update shift of 1.8 cm, p95 38.6 cm and max **71.6 cm**.
    Residual is ≤ 21.6 cm. See open question 2.
- **PS-D10 158 entry.**
  - **Recommended:** in `Locomotion`'s standing update, after the corner
    climb and **before** `startRun`, a fresh C-Down press asks
    `actions.stepOver(w, match)` on a neutral D-pad. An aimed Run keeps its
    existing cardinal or diagonal route. A neutral Run starts 158 when:
    - the focused target qualifies, or the nearest qualifying same-surface
      body does (horizontal pelvis distance, then lowest wrestler index).
      It must be available, unengaged, in 49 with `posture.lying` and
      `!posture.sitting`, on the same exact ring or floor surface, and in
      `STEP_OVER_CROSSABLE_END_CODES` = **20, 21, 25, 29, 31, 38, 39, 46,
      47** (a lying body with `lastEndCode` null counts as 46 face up or 47
      face down);
    - its pelvis is **≥ 60 cm** forward in the actor's facing frame after
      `faceFocus`, **< 100 cm** away horizontally, and within **±20 cm**
      laterally;
    - its yaw is within **±30°** of perpendicular to the actor's facing;
    - its remaining get-up is ≥ **27** updates (`PS-D11`);
    - 11979's actual path, including the first five glide updates, touches no wall or post
      (`PS-D11`).
    Otherwise C-Down starts the run as today.
  - **Action:** `setState(w, 158)`; play 11979 with root motion from the
    current pelvis (`rebasePelvis`), `preparePoseStepLimit(20)`; during the
    first 5 updates add `(gap − 95) / 5` cm per update along the facing so
    the body is **95 cm** ahead of the adjusted clip origin, where `gap`
    is the local forward (z) distance. Preserve the lateral offset. At the end
    `yaw += endTurn` (180°), `setEndPosture(1)` → 48.
  - **Alternatives:** (b) no glide (at 60–67 cm the feet land on the body for
    7 frames); (c) allow sitting / all fours (2 of 204 and 0 of 204 clear
    positions); (d) allow every flat pose 20–43 (the excluded ones are hit
    for a median of 1.5–9 frames, up to 725 triangle pairs); (e) ±40 cm
    lateral (up to 8 frames, 329 pairs on the canonical poses).
  - **Allow-list rule:** a pose is crossable when, at the 95 cm start, the
    median contact over the positions within ±30° and ±20 cm is at most one
    frame (11979 brushes even the canonical lying poses for one frame).
  - **Evidence:** packet §6, `measured.bvh.crossable_poses.step_over_158`;
    sheet `stepover_158.jpg`.
- **PS-D11 Crossing physics, ropes and the target's get-up.**
  - **Recommended:**
    - While a wrestler is in 158 / 159, `Locomotion.physics` leaves the
      crossed body out of `others` for both of them (no body push, no
      runner stop, no guard collision); walls, posts and the floor still
      apply.
    - Test the clip's prospective root and joint positions from the entry
      pelvis against the active arena geometry. Use `wallSphere` with
      radius floor 0 for `wallPush` on the mat or `floorWallPush` on the
      floor, and with radius floor `minimumWallRadius` for floor posts.
      Include the position adjustment already applied at each update of the
      five-update glide. The probe's square ring runs first pass at 135 cm
      (158) and 180 cm (159) from the ropes. Those distances describe that
      geometry and heading. The path test decides the general case.
    - The crossing never extends the target's get-up; entry requires the
      remaining get-up to be at least `length + ceil(length / 12) + 1`
      (**27 / 20**). `Countdown` may subtract one extra update every 12
      updates for mashing, with one tick reserved for entry ordering.
      If the target leaves the eligible posture/state or surface, loses its
      body, or becomes engaged during playback, clear the exclusion and
      end at eased 48 around the last pelvis. Other body collisions and
      the target's own wall constraints keep running throughout.
  - **Alternatives:** (b) body push on (158 deflected 52–54 cm or the target
    shoved 51–54 cm; 159 pushed back 45–58 cm and stopped); (c) extend the
    get-up by the clip length, as the turnbuckle climb does (repeated
    step-overs would keep an opponent down indefinitely); (d) allow the wall
    push near the ropes (lands 21.6 / 63.6 cm from the ropes after a
    visible 5–88 cm correction).
- **PS-D12 159 entry: the runner stop becomes a hurdle.**
  - **Recommended:** in the 66 cm runner-stop branch of `Locomotion.physics`,
    use the first blocker in the existing stable order. Strike/evade
    selection and fresh D-pad/Run stop happen earlier in `running()`.
    Running collision with another runner and guard collision also resolve
    first. If `actions.hurdle(w, body, match)` accepts the blocker, enter
    159 and update sides. Otherwise keep the existing stop and wall
    corrections. `hurdle` accepts when:
    - the actor is in 3, voluntary (`!(run.bits & 0x20)`), not ducking and
      `run.corner === null`; state 4 never starts a hurdle;
    - the body is available, in 49, lying flat, unengaged, on the same ring
      or floor surface, has remaining get-up ≥ 20, and its lying code is in
      `HURDLE_CROSSABLE_END_CODES` =
      **20, 21, 25, 27, 29, 31, 38, 39, 41, 42, 43, 46, 47** (median 0
      contact frames at 60 cm);
    - the forward gap along `run.direction` after this update's locomotion
      step is **≥ 50 cm**, horizontal distance **≤ 66 cm**, lateral gap
      **≤ 20 cm** in either direction, and the two headings are within
      **±30°** of perpendicular;
    - 11980's path touches no wall or post.
  - **Coexistence:** a standing running strike (7) takes priority when
    selected. The source also describes a running ground strike (98), but
    HEAD declines a lying target in `StrikeInput.running` and has no 98
    chooser. This slice adds no 98 input. When 98 is implemented, it belongs
    in the same pre-physics action phase and wins over 159 when accepted.
    Rebounds (4), corner arrivals, and floor transit stay in existing
    locomotion. If the blocker and a solid coincide, a rejected hurdle falls
    through to today's body-stop and wall behavior.
  - **Action:** `setState(w, 159)`, `yaw = bearing(run.direction)`, play
    11980 with root motion from the current pelvis,
    `preparePoseStepLimit(30)`.
  - **Alternatives:** (b) trigger farther out (contact grows past 75 cm);
    (c) ±15° and ±40 cm (54/54 clear at 50–60 cm, but a runner must cross
    almost square); (d) ±30° and ±40 cm (76–84 of 90 clear, one to four
    frames otherwise).
  - **Evidence:** packet §7, `measured.bvh.crossable_poses.hurdle_159`;
    sheet `hurdle_159.jpg`.
- **PS-D13 159 exit: back to running.**
  - **Recommended:** at 11980's end, a new `Locomotion.resumeRun(w, match)`
    enters 3 **without** the one-shot run start: it plays the style's run
    cycle (11839, or 11840 + style − 4) from sample 0, keeps `run.direction`,
    `run.bits` and `run.ropes`, and applies `preparePoseStepLimit(30)`. No
    end turn (11980's −4 units are ignored; the run heading rules).
  - **Alternatives:** (b) re-enter 3 normally (its run start gives a
    93.9 cm step); (c) end in 1 (no matching stop clip).
  - **Evidence:** end step 11.2 cm (styles 0–5), 52.2 cm → 30 cm with the
    ease (style 6); lands 108–121 cm past the body (packet §7).
- **PS-D14 CPU gating and hooks (M10-08 parity).**
  - **Recommended:** new `StrikePreviewHooks.pickUp` and `.stepOver`
    (default off in `StrikePreview`; `matchBootstrap` directed matches
    default them on, like `matRoll`). Each entry also requires
    `w.control.kind === "human"`. CPU wrestlers never reach 56, 158 or 159;
    a CPU can still be the **receiver** of a human's pick-up and the body
    a human steps over.
  - **Alternatives:** (b) ungated: no CPU presses R or C-Down near a lying
    opponent in the 110 replays. Six CPU runs are stopped close to a lying
    body. Any that satisfy PS-D12 could take a different route.
  - **Evidence:** packet §8. The scripted human never presses R or C-Down
    near a lying opponent and is never stopped by one (0 / 0 / 0), so
    turning the hooks on in directed matches leaves the replays unchanged.
- **PS-D15 State-machine coexistence, effects and preloading.**
  - **Recommended:**
    - STATE names `PICK_UP_ACTOR: 56`, `PICK_UP_RECEIVER: 57`,
      `STEP_OVER: 158`, `RUN_HURDLE: 159`; parents `Engaged.Handling`
      (56/57, paired), `Control.Approach` (158), `Moving.Running` (159).
    - `inTransition` gains **56, 57, 158, 159** under the project's rule for
      locked playback. The crossed opponent stays targetable in 49.
      State exits clear the action and any collision exclusion.
    - The actions award no damage or Spirit change. The type-11 roll and
      the ordinary type-2 stun calculation use the current Spirit.
    - Preload the 64 pick-up files and 11979 / 11980 with the shared strike
      clips (11909 / 11910 are already preloaded).
  - **Alternative for later multi-man rules:** allow grab interruption of
    158/159 after tracing what activates the source 81/82 setters.

## Trade-offs in one place

| Choice | Gain | Cost |
| --- | --- | --- |
| Fresh R picks up (PS-D2) | guard stays exactly as today otherwise | no fresh-press guard next to an eligible lying opponent |
| 3/4 placements (PS-D6) | no fused bodies, clean back hold | needs re-approval; hands 3–6 cm off in the face-down stand |
| 48/50 stand (PS-D7) | keeps the clip's dazed end pose | changes an approved ending; adds a short stun |
| Shared boundary (PS-D9) | no release pops | floor shoves up to 71.6 cm per update |
| 95 cm glide (PS-D10) | one-frame foot brush instead of 7 frames | a visible 5-update slide of up to 35 cm |
| Body push off (PS-D11) | straight crossings, target untouched | bodies overlap briefly by design |
| Path check (PS-D11) | excludes paths through solid geometry | a square crossing toward ropes needs 135 cm (158) or 180 cm (159) in the tested ring |
| Pose allow-lists (PS-D10, PS-D12) | excludes the largest body intersections | 158 refused over 17 of 26 lying poses, 159 over 13 |
| Human only (PS-D14) | M10-08 unchanged, CPU unchanged | CPU never picks up or steps over |

## Integration contract (for the TypeScript worker, after approval)

Mark every rule in code with `// VPG design: PICKUP-AND-STEPOVER-SPEC PS-Dn.`,
or `// UNVERIFIED: PICKUP-AND-STEPOVER-SPEC PS-Dn.` for data without a source
row. Exact values are in
`docs/animations/pickup-stepover-packet/analysis.json → proposed_data`; the
old implementation to port is at `6f598aa8` (`git show
6f598aa8:src/game/combat/pickUp.ts`, `…/matSelection.ts` `pickUpApproach` /
`pickUpPlan`, `…/reversalRules.ts`, `…/data/combat/ground.ts`
`pickUpConfig`).

### Data

1. **`data/animations/animation-file-map.json`** (PS-D1): add the 64 rows of
   `proposed_data["data/animations/animation-file-map.json"].add` in file
   order (12174 → `picking-up-a-downed-target-approach-1-step-2` …
   12255 → `being-picked-up-off-the-mat-approach-3-step-1`). Append to
   `description`: "The pick-up and step-over packet (PS-D1) restores the 64
   pick-up files, verified from their embedded GLB file fields."
2. **`data/animations/animations.json`** (PS-D1, PS-D6): on the 64 existing
   entries set `role`, `pair` and (targets only) `placement` from
   `proposed_data["data/animations/animations.json"].set_role_pair_placement`
   (`rotation_xyzw` included; status `likely` for 1/2, `hypothesis` for
   3/4). No new entries.

### Source

3. **`src/data/combat/animations.ts`** (PS-D1, PS-D7)

   ```ts
   // UNVERIFIED: PICKUP-AND-STEPOVER-SPEC PS-D7. No timing rows: GLB samples − 1, fitted end turns (engine yaw).
   const pickUpFallbacks:ReadonlyMap<number,{length:number;endCode:number;endTurn:number}>=new Map([
     // the 64 rows of proposed_data["src/data/combat/animations.ts"].pickUpFallbacks, e.g.
     [12178,{length:22,endCode:1,endTurn:86.4}],[12179,{length:22,endCode:4,endTurn:-178.9}],
   ]);
   ```

   - endCode 0 = the handler owns the exit (lift, pull, face-down counter);
     1 → 48, 3 → 51, 4 → 50, 44 / 45 → 49.
   - Add `pickUpFallbacks.has(file)` to `clipGap` and use
     `const pickUp = pickUpFallbacks.get(file)` in the `fallback`,
     `endTurn` (`pickUp?.endTurn` in degrees), and `timingSource` chains.
     Add `"pick-up-fallback"` to `ClipDefinition.timingSource`. 11979/11980
     keep their `engine-csv` timing and existing identity rows.
4. **New `src/data/combat/pickUp.ts`** (PS-D3..PS-D6)

   ```ts
   export interface PickUpChain {
     readonly approach: 1 | 2 | 3 | 4;
     readonly form: "long" | "short";
     readonly faceDown: boolean;
     readonly lift: number; readonly pull: number | null; readonly stand: number;
     readonly counter: number; readonly half: number | null;   // actor files; receiver = file + 1
     readonly placement: { readonly translation: Vec3; readonly yaw: number };   // cm, degrees
   }
   export const PICK_UP_CHAINS: readonly PickUpChain[];   // proposed_data …pickUp.ts PICK_UP_CHAINS (m → cm)
   export const PICK_UP_FILES: readonly number[];         // the 64 files
   export const PICK_UP_BACK_HOLD_LOOP = { actor: 11909, receiver: 11910 } as const;
   export const PICK_UP_RANGE_CM = 100, PICK_UP_MAX_FACING_DEG = 45;
   export const PICK_UP_GLIDE_CM_PER_UPDATE = 9, PICK_UP_GLIDE_UPDATES_MIN = 4, PICK_UP_GLIDE_UPDATES_MAX = 10;
   export const PICK_UP_POSE_EASE_CM = 20;
   export function pickUpChain(approach: 1 | 2 | 3 | 4, form: "long" | "short"): PickUpChain;
   ```

5. **New `src/data/combat/stepOver.ts`** (PS-D10..PS-D13)

   ```ts
   export const STEP_OVER_FILE = 11979, RUN_HURDLE_FILE = 11980;
   export const STEP_OVER_RANGE_CM = 100, STEP_OVER_MIN_AHEAD_CM = 60;
   export const STEP_OVER_START_GAP_CM = 95, STEP_OVER_GLIDE_UPDATES = 5;
   export const HURDLE_TRIGGER_CM = 66, HURDLE_MIN_AHEAD_CM = 50;
   export const STEP_OVER_POSE_EASE_CM = 20, HURDLE_POSE_EASE_CM = 30, HURDLE_EXIT_EASE_CM = 30;
   export const CROSSING_MAX_OFF_PERPENDICULAR_DEG = 30, CROSSING_MAX_LATERAL_CM = 20;
   export const STEP_OVER_CROSSABLE_END_CODES: ReadonlySet<number> = new Set([20, 21, 25, 29, 31, 38, 39, 46, 47]);
   export const HURDLE_CROSSABLE_END_CODES: ReadonlySet<number> =
     new Set([20, 21, 25, 27, 29, 31, 38, 39, 41, 42, 43, 46, 47]);
   ```

6. **`src/data/combat/strikeClips.ts`** (PS-D15): add `...PICK_UP_FILES,
   STEP_OVER_FILE, RUN_HURDLE_FILE` to `sharedFiles`.
7. **`src/game/combat/types.ts`** (PS-D15): `PICK_UP_ACTOR: 56,
   PICK_UP_RECEIVER: 57, STEP_OVER: 158, RUN_HURDLE: 159`.
8. **`src/game/combat/transitions.ts`** (PS-D15): `inTransition` adds
   `PICK_UP_ACTOR`, `PICK_UP_RECEIVER`, `STEP_OVER`, and `RUN_HURDLE`.
9. **`src/game/combat/reversalRules.ts`** (PS-D4): restore
   `PICK_UP_ROLL_MAX_HEALTH = 128` and `pickUpReversalChance(spirit)`
   exactly as at `6f598aa8`.
10. **`src/game/combat/combatTimers.ts`** (PS-D8):
    `restoreGetUp(w: Wrestler, saved: Pick<TimerSnapshot, "getUp" | "knockdowns">): void`
    sets the get-up countdown and the knockdown count.
11. **New `src/game/combat/pickUp.ts`** (PS-D2..PS-D9): `class PickUp`, a
    port of the `6f598aa8` class with these changes:
    - `request(actor, match): boolean` checks `PS-D3` and returns false to
      let R guard. `PS-D14`'s gate is applied by the caller. Report missing
      clips via a nonfatal diagnostic with the file id, without invoking
      `StrikePreview.stop` or taking the input;
    - the glide (`PS-D5`) replaces the walk over the lift's length; ease 20
      on both members at the start and at the end;
    - apply `motion.physics(w, match, "shared")` while paired; the step
      after the pull uses `continueWith` on both players;
    - the roll adds the Special rule (`PS-D4`);
    - endings per `PS-D7`, including `startStun(…, {type:2})` for 50 and
      51; the half restores the saved timers (`PS-D8`);
    - states defined with `paired: true, parent: "Engaged.Handling"` and an
      `exit` that drops the record.
12. **New `src/game/combat/stepOver.ts`** (PS-D10..PS-D13): `class StepOver`
    with `stepOver(w, match): boolean` (158), `hurdle(w, body, match):
    boolean` (159), `crossing(w): Wrestler | null` (the body being crossed),
    and state 158/159 handlers with `exit` hooks. Use `lyingCode(w)` here
    (`lastEndCode`, or 46/47 from `posture.faceDown` if null) and
    `pathClear(w, file, yaw, from, glidePerUpdate?): boolean` (the probe's
    `touchesAWall`, negated and extended for the applied glide and active
    arena geometry). Resolve missing crossing clips as ordinary eligibility
    failures so the existing run/stop continues.
13. **`src/game/combat/locomotion.ts`** (PS-D9..PS-D13)
    - `SHARED_BOUNDARY_STATES` adds 56 and 57.
    - `LocomotionActions` gains `stepOver?(w, match): boolean`,
      `hurdle?(w, body, match): boolean`, and `crossing?(w): Wrestler | null`.
      The standing update calls `stepOver` before `startRun` on a fresh
      neutral C-Down. Register these alongside the existing standing,
      running and guard actions. `setActions` replaces its object, so pass
      the full composed object through `StrikeInput`/`StrikeCombat`.
    - The `others` filter in `physics` excludes the two members when
      `this.actions.crossing?.(w) === other || this.actions.crossing?.(other) === w`.
    - The runner-stop branch takes `others.find` within `HURDLE_TRIGGER_CM`;
      after the existing runner and guard branches, if
      `this.actions.hurdle?.(w, blocker, match)` returns true, call
      `b.loc.updateSides(b.position, b.pelvis)` and return; otherwise
      `match.setState(w, 1)` as today.
    - `resumeRun(w, match)`: enter 3 playing the run cycle from sample 0
      (a `resuming` set read by state 3's `enter`). Consume the marker in
      `enter` and preserve the run fields. Capture the pose ease before
      changing clips, then rebase and activate it once 3 is installed.
14. **`src/game/combat/strikeInput.ts`** (PS-D2): `HandlingInputActions`
    gains `pickUp?(w, match): boolean`; in `standing`, before the R-down
    guard line:
    `if((w.pad.pressed&BUTTON.R) && this.handling?.pickUp?.(w,match))return true;`
15. **`src/ui/combat/strikePreview.ts`** (PS-D14): `StrikePreviewHooks`
    gains `pickUp?: boolean` and `stepOver?: boolean`; construct `PickUp`
    and `StepOver`, wire `handling.pickUp` and `actions.stepOver` /
    `actions.hurdle` only when the hook is on, each guarded by
    `w.control.kind === "human"`.
16. **`src/ui/combat/matchBootstrap.ts`** (PS-D14): `directedHooks` adds
    `pickUp: hooks?.pickUp ?? true, stepOver: hooks?.stepOver ?? true`.

### Unit tests

- **New `tests/combat/pickUp.test.ts`** (real clips through `StrikePreview`
  with `{pickUp: true}`; the packet probe's `rig()` is a template):
  - R tap near a lying opponent at 70 / 99 cm enters 56/57; at 100 cm, or
    with R held from the previous update, or for a CPU writer, it enters 76
    on the same update; a wrestler in 76 never enters 56;
  - with the target 45° off the post-focus yaw the pick-up is eligible;
    farther off, behind, at zero gap, on a different surface, on the apron,
    or in 24 or 79, R guards on the same update when the guard route is
    available; simultaneous Run/R preserves Run priority;
  - each of the 4 approaches × long / short, with R held or released and
    the roll forced both ways (stub `match.rng`), ends in the `PS-D7` states
    (48/50, 51/48, 81/82, 48/49) with stun type 2 on 50/51;
  - attacker and receiver joint steps ≤ 20 cm at the start and at the end;
    joins ≤ 16 cm;
  - the face-down counter's back hold forms with pelvises 30–45 cm apart;
  - the half restores `getUp` and `knockdowns` saved at 57 entry;
  - no roll at health > 128, or when the attacker is in Special and the
    receiver is not;
  - a missing clip reports gap `"pick-up"` and R guards; wall-bound ring
    and floor pick-ups apply a shared displacement to both wrestlers.
- **New `tests/combat/stepOver.test.ts`** (`{stepOver: true}`):
  - C-Down tap at 67 / 80 / 95 / 99 cm in front of a perpendicular face-up
    and face-down body: 158 → 48 → 1, lands 110–118 cm past the body
    (113–114 measured), faces it, the body never moves, start joint step
    ≤ 20 cm;
  - C-Down with D-pad, at a forward gap < 60, at 45° off perpendicular,
    30 cm lateral, a sitting body, a body in damage pose 28, a body with
    get-up < 27, or 125 cm from the ropes: preserve ordinary Run behavior;
  - a voluntary run at a perpendicular body: `3 > 159 > 3`, the body never
    moves, start and end joint steps ≤ 30 cm, style 6 included; a whipped
    run, state 4, duck-around, a body on all fours, damage pose 32, a body
    with get-up < 20, a body behind the runner, or a body 170 cm from the
    ropes: preserve the ordinary routes;
  - running strike, opposing runner and guard collision keep priority;
    check floor barricade/post rejection, safe floor passage, and the
    existing rope rebound after a clean 159. If the target leaves 49 before
    completion, verify the 48 abort and collision-exclusion cleanup;
  - a CPU writer: both 158 and 159 refused.
- **`tests/combat/cpuIntegration.test.ts`:** unchanged; its replays must
  match the base traces and never visit 56, 57, 158 or 159. Compare trace
  digests against the base with hooks defaulted off and through the
  directed setup, where the hooks default on but reject CPU writers.
- **Transition coverage:** exercise `inTransition` and attack target filters
  during all four playback states, plus 49 for the body being crossed and
  50's waiting step after a stand finish.
- **`tests/combat/animations.test.ts`** (or the file that covers
  `clipGap`): the 64 files resolve with `timingSource "pick-up-fallback"`.

### Browser tests (`tests/browser-combat/match-dev-tool.spec.ts`)

The Match Dev Tool runs a directed match, where `matchBootstrap` turns both
hooks on (the sandbox in `strike-counter.spec.ts` creates matches without
hooks). Follow "real P1 input rolls away from 49 and stands up": stub
`session.frame` with `advanceMatch`, seat the wrestlers through
`setupState.session.run` (`setEndPosture`, `setState(·, 49)`,
`rebasePelvis`, `runtime.timers.extendGetUp(·, 300)`), read leaf, clip and
timers from `snapshots(page)`, and press P1's keys (R = `KeyE`, C-Down =
`KeyK`).

1. **New** "real P1 R picks up a lying opponent, held for the full pick-up
   and tapped for the half": P2 lying face up (46) with P1's pelvis 80 cm
   on P2's +X side, facing P2. Hold `KeyE`: P1 leaf 56 on clip 12248, P2
   57 on 12249; step to the end with `match.rng.draw` forced high (no
   reversal): P1 48, P2 50. Repeat with a one-update tap: P1 48, P2 49 with
   `timers.getUp` within 2 of the value read on the update before the tap
   (`PS-D8`).
2. **New** "real P1 R still guards outside pick-up eligibility": seat P2
   standing 80 cm ahead, then lying 100 cm away, and then lying behind P1.
   On each fresh `KeyE` tap P1 enters 76.
3. **New** "real P1 C-Down steps over a lying opponent and a run hurdles
   one": P2 lying face up across P1's facing, pelvis 90 cm ahead; tap
   `KeyK`: P1 158 on 11979, then 48, P2's pelvis unchanged and still 49.
   Then P1 300 cm away facing P2, tap `KeyK`: P1 3 → 159 on 11980 → 3.
4. **Checks:** `blockReason` and `diagnostic` null; `checkErrors()`;
   screenshots `pickup-56-57.png`, `stepover-158.png`, `hurdle-159.png`.

### Gate

```sh
npx vitest run --maxWorkers=2
npm run typecheck
npx vite build --outDir <temporary dir> --emptyOutDir
npm run test:browser          # production Chromium suite (rebuilds tracked dist/)
npm run test:browser:combat   # development combat Chromium suite
```

- **Browser runs:** export `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to the
  installed Chromium.
- **`dist/`:** restore the tracked copy after `npm run test:browser`, or
  leave the browser suites to the coordinator.
- **M10-08:** CPU writers never reach the new entries, and the scripted
  human never meets their inputs (packet §8), so the replays are unchanged.
- **Packet:** this packet reproduces base `8776e8ae`. After integration,
  run it in a checkout of the evidence commit so its prototype definitions
  and HEAD gap checks still refer to the audited implementation.

## Open questions

1. **PS-D2:** fresh R near an eligible lying opponent picks up; should a
   held R ever pick up (the source wording)?
2. **PS-D9:** accept floor shoves of up to 71.6 cm per update, or clamp
   the pair boundary's per-update shift (for example to 21 cm, the ring
   maximum)?
3. **PS-D4:** what the source plays on a successful type-11 roll is still
   untraced; the approved stand-in (face up: counter, face down: free)
   stays.
4. **PS-D7:** 95/96 (chained back grapple) instead of 81/82 after the
   face-down counter?
5. **PS-D8:** should the half's 49 entry also skip its type-7 roll?
6. **PS-D10/PS-D12:** 11979 has a median one-frame brush at the proposed
   95 cm start. Accept it, or drop 158 and keep only 159? Should the
   allow-lists be loosened to every flat pose (20–43)?
7. **PS-D15:** trace the 81/82 setters before considering grab interrupts
   in tag or multi matches.
