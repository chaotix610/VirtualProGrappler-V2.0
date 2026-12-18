# Continuation seams outside the same take and human ground-grapple reversals (`CS-D1..CS-D10`)

**Status: integrated (`CS-D1..CS-D10` + §11 Q3 approved and merged 2026-12-17, `fdd7abcb` / `f54c5747`).** Evidence:
[continuation-seams packet](../animations/continuation-seams-packet.md) (headless Blender 5.0.1 and two read-only
Vitest engine probes, `analysis.json`, eight contact sheets, reproducible with
`docs/animations/continuation-seams-packet/scripts/run_all.sh`). This spec answers
[GIANT159-AND-KC-FOLLOWUP-SPEC](GIANT159-AND-KC-FOLLOWUP-SPEC.md) open questions 3 and 4 (GP-D6), GG-D7 and the
`hypothesis` ground-move review of [GROUND-GRAPPLES-SPEC](GROUND-GRAPPLES-SPEC.md) §4. Integrated in Task C1 (`run_88fe8c7c3f8b`).

**Source status.**

- **Confirmed** (the runtime at `8776e8ae`, read in code and measured by the probes):
  - every hold or pin continuation that follows a paired move enters through
    `PairedMoves.finish` → `applyEnding` (adds the opener's `endTurn` to the actor's yaw) →
    `StrikeCombat.prepareEnd` → `options.prepareHold` (`strikePreview.ts:312`) → `Mat.prepareHold` →
    `continueSameTake` → `commitPin` / `commitSubmission`. Lock-up moves, the strike counters 180–203, the
    turnbuckle moves 108–128 and the apron move 150 all take this path;
  - `Mat.advanceLoop` adds the loop clip's `endTurn` to the wrestler's yaw at every loop wrap;
  - an `immediate` hold release re-bases the drawn pelvises only for ground openers (`hold.groundOpener`) and pin
    actors, and eases the pose only for ground openers;
  - a human's won ground reversal always stops with the named gap "Missing ground reversal": the reversal branch
    of `Mat.executeGroundGrapple` never fetches the pair, and even with both clips resident `strikePreview`'s
    `reviewedGroundPlacement` refuses the `hypothesis` receiver placements (pinned by the `strikeClips` test
    "preflights a human ground reversal even with both hypothesis clips resident");
  - all eight fixed reversal clips end with codes `[2, 20]`: the reversing defender kneels, the attacker lies.
- **Identified by this packet:**
  - the 27 reachable continuation edges outside the 30 same-take edges of GP-D6, their seams and continuity fits;
  - which category placements (`raw`) are wrong and what fits instead;
  - that the kneel-to-stand clip `12157` starts 2.5–7.8 cm from every reversal winner's last pose (the stance
    clip `12519` is 37–40 cm away);
  - kneel distances per lying class from contact sweeps.
- **Not in any source table:** every placement, the pelvis rebases, the class distances, the loading rule and the
  rise clip below. Every rule here is **VPG design**.

## 1. Clips and seams

| Item | Today | Proposed | Packet |
|---|---|---|---|
| 27 continuation edges outside the same take (18 pins, 9 holds) | 23 pop > 10 cm at entry, worst Hopping Rolling Pin 192 / 142 cm (actor / receiver mean), Rolling Crutch Pin 149 / 145 cm | 23 edges start on the opener's drawn pelvis with fitted receiver placements: every edge ≤ 8.96 cm mean | §3 |
| Knee Strikes 01 `13333 → 13335` | 76 / 100 cm entry, then the actor spins 89.3° every loop | 7.3 / 6.9 cm, no turn | §3, §4 |
| Stalling Piledriver `13975 → 13977` (same take, GP-D6 (e)) | 18.7 / 18.3 cm (44.3° end turn) | 0.5 / 1.1 cm | §4 |
| Standing hold releases to 48/49 (39 of 58 edges) | pelvis jumps up to 179 cm (Choke Takedown), 23 edges > 10 cm | pelvis ≤ 1.7 cm, joint steps ≤ 20 cm | §4 |
| Eight scoop-piledriver reversal swaps into `13295/13296` | 25–31 cm receiver snap at t9 | 2.2–5.9 cm | §3 |
| Eight fixed ground reversals 237–251 (human) | "Missing ground reversal" in all 32 probe runs | fetched on demand, winner rises through `12157`, original attacker starts ≤ 6.71 cm mean at the centre and the winner's rise is ≤ 7.8 cm | §6 |
| Three kneel classes | knees inside the lying body (feet/face-down 1.15, head/sitting 0.55, feet/sitting 1.00 m) | 1.40 / 0.80 / 1.30 m | §5 |
| 14 `hypothesis` ground openers | "Missing ground move" (human) | play into their holds or releases | §7 |

Placements are receiver placements relative to the actor (`translation_m`, `yaw_degrees`; MOVE-SYSTEM §6.2),
rounded to 0.01 m / 0.5°, yaw in (−180°, 180°]. Seams are mean joint distances between the last drawn pose and the
next one, in cm, from the engine probe (`analysis.json → engine`).

## 2. Entry paths into a continuation

No hold or pin continuation bypasses `Mat.prepareHold`; the 58 reachable edges and the other entries are:

1. **Through `prepareHold`** (every edge in this spec): lock-up moves, back moves, strike counters 180–203
   (`15020`, `15121`, `15219`, `15288`, `15374` parents), turnbuckle moves (`15468`, slots 109/114/119/124, and the
   turnbuckle same-take edges), the apron move 150 (`16835`, `crossRope`), and the ground openers 155–158 / 236–251.
   `continueSameTake` runs in all three branches (pin continuation, pin hold `PIN_HOLD_ACTOR`, submission).
2. **Carries** finish through `completeCarry` → `prepareEnd` too, but no carry record parents a continuation edge.
3. **Direct starts** (`Mat.startPin`, `startPinHold`, `startSubmission`, `startDivePin`) have no parent paired
   move. Their entry placements follow the existing setup. CS-D4 applies when they release immediately.
4. **Ground openers** already start their continuation on the opener's drawn pelvis through the GG-D2 `rebase`
   argument of `commitPin` / `commitSubmission`. They do not change, and none of their continuations is in the
   new map.

So the exact rules are:

- `pairedHandoffs.ts`: a new `fittedContinuationParents` map (continuation actor file → parent actor file →
  optional receiver placement override), disjoint from `sameTakeContinuationParents`.
- `mat.ts`: `continueSameTake` accepts a parent listed in either map; `tryContinuationPlacement` takes the
  parent's actor file and prefers the per-edge override from the new map.

## 3. Decisions (awaiting approval)

- **CS-D1 Start 23 more continuation edges on the opener's drawn pelvis.**
  - **Recommended:** add the 23 edges below (parent actor file → continuation actor file) to
    `fittedContinuationParents`. At entry the actor's x/z moves so that the continuation's first pelvis is the
    parent's last drawn pelvis, exactly as for the 30 same-take edges. Every one of the 23 then starts ≤ 8.96 cm
    mean (actor and receiver).

    | Continuation actor | Parents |
    |---|---|
    | `13335` Knee Strikes 01 hold | `13333` |
    | `13599` pin | `13597` Powerbomb Pin 04, `13621` Powerbomb Pin 03, `13669` Tiger Driver w/Pin, `15468` turnbuckle reversal, `16835` Sunset Flip Over Ropes |
    | `13609` pin | `13585` Running Powerbomb Pin, `13683` reversal, `13737` Hopping Sunset Flip Pin |
    | `13637` pin | `13635` Northern Lights Suplex 01 |
    | `13661` pin | `13295` scoop-piledriver reversal, `13659` Small Package |
    | `13729` pin | `13727` Hopping Rolling Pin |
    | `13769` hold | `13767` Reverse Armbar, `13881` reversal, `15219` strike counter |
    | `13793` hold | `13791` Canadian Back Breaker |
    | `13807` hold | `13805` Two Handed Choke Lift |
    | `13915` hold | `15288` strike counter |
    | `14568` pin | `14566` Spinning Hurracanrana Pin |
    | `14578` pin | `14536` Rolling Crutch Pin |
    | `15366` pin | `13763` Backslide Pin |
    | `15376` pin | `15374` Mahistrol Cradle (strike counter 181) |

  - **Kept as today (4 edges):** `15020 → 15022` (approved hand-off pinned by `blendD9` T5, 7.4 / 4.8 cm),
    `15121 → 13165` (6.6 / 2.4 cm), `13565 → 13687` and `13685 → 13687` (≤ 3.2 / 4.4 cm; only their receiver's
    `raw` 0.63 m becomes 0.65 m, CS-D2).
  - **Alternatives:**
    - (b) also rebase the 4 kept edges: changes the pinned T5 hand-off for no gain;
    - (c) no rebase, receiver placements only: the actor pops stay (Hopping Rolling Pin 192 cm, Knee Strikes 01
      76 cm, Backslide Pin 34 cm);
    - (d) rebase every continuation from a finished paired move without a list (GP-D6 (d)): also changes the
      kept edges and any future record without review.
  - **Open:** single-joint steps up to 36 cm remain at entry (Backslide Pin receiver, a posture change). The merged
    same-take edges have the same order (Back Slide 38 cm, Multiple Clothesline 39 cm).
- **CS-D2 Receiver placements for the fitted edges.**
  - **Recommended:** the 14 CS-D2 catalog rows of §6 (continuity with the opener's last frame under the rebase),
    without `raw`, plus two per-edge overrides in `fittedContinuationParents` for the `13600` receiver:
    from `15468`: `{x: 2, z: 31} cm / -176°`; from `16835`: `{x: 17, z: 24} cm / -172°`.
    - Status rule (as in the giant159-kc packet): `likely` only when every parent receiver placement the fit rests
      on is `likely` and not changed here: `13336`, `13638`, `13730`, `13794`, `13808`. The rest stay
      `hypothesis`.
    - `13296` (receiver of the scoop-piledriver reversal 2/2, swapped into at t9 from eight base moves and parent
      of `13295 → 13661`): `[-0.10, 0, 0.35] / 180°`. The eight swaps drop from 25–31 cm to 2.2–5.9 cm.
    - `15220` (receiver of the strike counter `15219`, parent of `15219 → 13769`, GP-D5): `[0, 0, 0.95] / 180°`
      (was 1.42 m). It ends where the `13770` armbar loop starts, and the counter's hands reach the receiver:
      two-hand contact on 44 % of samples (6 % at 1.42 m), worst depth 5.3 cm.
  - **Alternatives:**
    - (b) keep the category values (`[0, 0, 0.63] / 180°` front, `[0, 0, 0.16] / 0°` back): receiver pops 37–162 cm;
    - (c) one catalog value for `13600` without overrides: the turnbuckle and apron parents' own fits lie 28 and
      27 cm (4° and 8°) away from it.
  - **Open:** none.
- **CS-D3 No opener end turn at a fitted or same-take continuation, and none at loop wraps.**
  - **Recommended:** in `continueSameTake`, undo the opener's `endTurn` (`body.yaw -= move.actorClip.endTurn`)
    before the rebase, and delete the yaw step at loop wraps in `Mat.advanceLoop`. The hold keeps the facing the
    opener was drawn with.
    - Of the 130 reachable hold/pin loop files only three actor loops carry an end turn: `13335` (89.3°), `13977`
      (44.3°), `13967` (3.2°), plus the Cocky Pin receiver loop `15842` (0.4°). Today each turns its wrestler by
      that amount at every wrap.
    - Knee Strikes 01: without the turn the actor faces the receiver within 10.5° (99.8° with it). Stalling
      Piledriver: 0.0° (44.3°).
    - Of the 30 merged same-take edges only Stalling Piledriver (18.7 / 18.3 → 0.5 / 1.1 cm) and Shoulder Thrusts
      (2.4 / 4.3 → 1.6 / 3.8 cm) change; the other 28 entries are identical.
  - **Alternatives:** (b) the BLEND-D9 facing contract as today (spin stays); (c) CS-D3 on the fitted edges only
    (Stalling Piledriver keeps 18.7 cm).
  - **Open:** the facing after the release now is the opener's, not opener + end turn. The stance clip fits the
    hold's last pose best at 22° (Stalling Piledriver) and 51° (Knee Strikes 01) of yaw; CS-D4 eases the pose
    either way.
- **CS-D4 Standing hold releases leave on the drawn pelvises.**
  - **Recommended:** an `immediate` release re-bases both pelvises for every hold, not only ground openers and
    pin actors, and eases every hold's drawn pose with `preparePoseStepLimit(20)`.
    - 23 of the 58 edges jump > 10 cm at release today (Choke Takedown 179 cm, Surfboard Stretch 119 cm,
      Mandible Claw 100 cm). Proposed: pelvis ≤ 1.7 cm, joint steps ≤ 20 cm per update on every edge.
    - `blendD9` measures a smaller receiver pelvis rotation step after the release (7.34 → 1.72).
  - **Alternatives:** (b) rebase without easing (the posture still changes in one update); (c) today.
  - **Open:** none.
- **CS-D5 Reversal receiver placements are the inverse of the class kneel.**
  - **Recommended:** the eight reversal receivers are placed where the attacker already kneels:

    | Slot | Files | Name | Class | Today | Proposed |
    |---|---|---|---|---|---|
    | 237 | `16037/16038` | Upkick and get up | head / face up | `[0,0,-0.80] / 0` | `[0,0,-1.00] / 0` |
    | 239 | `16039/16040` | Leg sweep takedown | head / face down | `[0,0,1.05] / 180` | `[0,0,1.10] / 180` |
    | 241 | `16514/16515` | Kick down | feet / face up | `[0,0,1.30] / 180` | `[0,0,1.40] / 180` |
    | 243 | `16516/16517` | Boston crab sit-up reversal | feet / face down | `[0,0,-1.15] / 0` | `[0,0,-1.40] / 0` |
    | 245 | `16163/16164` | Sitting up grapple head, reversal | head / sitting | `[0,0,-0.55] / 0` | `[0,0,-0.80] / 0` |
    | 247 | `16165/16166` | Sitting down grapple head, reversal leg takedown | head / all fours | `[0,0,1.00] / 180` | `[0,0,1.10] / 180` |
    | 249 | `17316/17317` | Kick back | feet / sitting | `[0,0,1.00] / 180` | `[0,0,1.30] / 180` |
    | 251 | `17320/17321` | Kick back | feet / all fours | `[0,0,-0.55] / 0` | `[0,0,-1.00] / 0` |

    All `likely`. At the ring centre the attacker's start step is 1.9–6.7 cm mean (today's placements would be
    2.3–47.6 cm from the class kneel). The defender starts 2.6–13.4 cm (the 239 defender's lying loop is mid-cycle
    when the reversal fires; 43.9 cm worst joint).
    - With `likely` receivers the pair passes `reviewedGroundPlacement` and `groundGrappleClips` for a human.
    - Contact at the new distance (BVH, attacker vs defender over the reversal): the kicks and escapes touch less
      than at today's values, for example 251 limb contact 79 → 46 % of samples, torso pairs 24 → 0; 243 torso
      pairs 53 → 35.
  - **Alternatives:** (b) promote today's values: attacker start steps up to 48 cm (251).
  - **Open:** rope side, see open question 3.
- **CS-D6 Human ground reversals load on demand; CPU stays off.**
  - **Recommended:** the reversal branch of `Mat.executeGroundGrapple` asks
    `options.groundMoveResources(pair, defender, reversal)` like the opener branch: `"loading"` waits,
    `"missing"` reports "ground reversal", `null` plays. `strikePreview`'s existing `preflightGroundMove` fetches
    the pair, because CS-D5 makes both reversal receivers `likely` for `groundGrappleClips`.
    - The reversal files stay out of `strikeClipFiles` (startup), and `groundGrappleClips(…, { cpu: true })` still
      returns `null` for them (`cpuGroundPairs`).
    - `matchBootstrap.ts` keeps `groundRoll: Boolean(options.groundReversalSupported)` with the option unset, so
      no CPU certificate offers a ground roll.
  - **Alternatives:** (b) preload all eight reversal pairs for every human (16 files at startup); (c) enable
    `groundReversalSupported` for the CPU as well (changes all 529 certificates and M10-08 traces; not
    recommended before the rope question is settled).
  - **Open:** none.
- **CS-D7 Kneel distances per class.**
  - **Recommended:** `groundClassPlacement` z (cm): feet / face down 115 → **140**, head / sitting 55 → **80**,
    feet / sitting 100 → **130**. The other five classes do not change (head / face up 100, head / face down 110,
    feet / face up 140, head / all fours 110, feet / all fours 100).
    - At today's distances the kneel pose (`12168`, last frame) intersects the lying pose: 59, 176 and 54 BVH
      pairs. At the proposed distances: 24, 0 and 18; none from 1.50, 0.80 and 1.35 m.
    - 1.40 and 1.30 m stop 10 and 5 cm short of contact-free; 1.40 m matches the feet / face-up class. There the
      class's `likely` openers keep limb contact on 88–100 % of samples with ≤ 2.2 cm depth (six feet / face-down
      openers) and 88 % with none (Elbow crush). They also pass at the contact-free distances (alternative b),
      which move the attacker another 5–10 cm away.
  - **Alternatives:** (b) the first contact-free distances 1.50 / 0.80 / 1.35 m; (c) today.
  - **Open:** head / face up stays 1.00 m although the kneel touches the lying pose there (54 pairs; clear from
    1.15 m). Head Pound, Choke Hold and Clutching Punch fit best at 1.00 m; only Armbar 01 and Eye Gouge want
    1.25 m (open question 1).
- **CS-D8 Promote 14 ground openers and their continuations.**
  - **Recommended:** the CS-D8 rows of §6: 14 openers `likely` at their class distance (Cocky Pin 1.00, Sleeper
    Hold / Neck Wrench / Surfboard Stretch 0.80, Rear Naked Choke 1.30, Knee Smash 1.40, Reverse Achilles Lock /
    Boston Crab / Single Crab / Bow and Arrow Lock / Mexican Surfboard Stretch / Knee Stomp 1.40, Elbow crush
    1.30, Knee stomp 1.00 m), Release German Suplex `16501` at 1.40 m but still `hypothesis`, and the 10
    continuation receivers refitted to their opener (`likely`, 0.04–6.8 cm).
    - The 14 promoted openers that stopped with "Missing ground move" now play for a human: Knee Stomp, Sleeper
      Hold, Elbow crush, Knee stomp, Knee Smash, Single Crab, Surfboard Stretch, Bow and Arrow Lock, Reverse
      Achilles Lock, Neck Wrench, Cocky Pin, Boston Crab, Rear Naked Choke, Mexican Surfboard Stretch.
    - **Held back:** Armbar 01 `15740` and Eye Gouge `15902` (their openers keep "Missing hold continuation";
      their continuation fits want the opener at 1.25 m, see CS-D7 open), and Release German Suplex (`hypothesis`,
      so still "Missing ground move": footprint 3.31 m, torso depth 13.9–14.6 cm at 1.30–1.40 m).
  - **Alternatives:** (b) promote the openers only and keep their continuations at today's values (the receiver
    snaps by the placement difference, 10–40 cm, at the hold); (c) promote nothing (today).
  - **Open:** Rear Naked Choke `16154` stays 20 cm off its class (1.30 m against 1.10 m; 30 cm today): at the class
    value the torsos interpenetrate up to 11.6 cm, at 1.30 m 7.9 cm with two-hand contact on 79 % of samples.
    Elbow crush releases to stance with a 46 cm pose step (open question 2).
- **CS-D9 The reversal winner rises from the kneel.**
  - **Recommended:** a won ground reversal (odd slots 237–251) releases to 48/49 on both drawn pelvises, and a
    winner that ends kneeling (end code 2, state 48) enters 48 through the kneel-to-stand clip `12157` instead of
    the stance clip `12519`. Rise steps: winner 2.5–7.8 cm mean (≤ 17 cm max), attacker into 49: 1.1–5.8 cm.
    Code 20 selects 49. Only codes 3 and 4 would select 51 or 50, and neither occurs in the eight pairs.
  - **Alternatives:** (b) stance `12519` on the drawn pelvis (37–40 cm pose step); (c) the plain release (stance
    clip, no pelvis rebase).
  - **Open:** the same kneel rise could serve the ground openers whose actors end at code 2 (Elbow crush). That
    would change CPU openers and M10-08 traces, so it is left out (open question 2).
- **CS-D10 M10-08 and the 529 CPU certificates.**
  - **Recommended:** keep the M10-08 gate's assertions unchanged.
    - The 529 certificates are byte-identical with and without the contract (SHA-256
      `810742f9aef7ca79ab2d19a6916198561331a9bb0f6653f38d52a699b9f1a173`); `defense.groundRoll` stays `false`; the
      startup files do not change and contain no reversal file.
    - CS-D7 changes no class the certificates offer the CPU: 14 wrestlers have CPU ground openers, all in slots
      238, 240 or 246 (Austin and AKI Man: 238 / 240; Essa Rios: 246).
    - CS-D1, CS-D3 and CS-D4 change the drawn pose of any listed continuation and of every hold release the CPU
      enters. The gate compares each run with its own replay, so no golden data changes. With the contract and
      test changes applied, the full suite passes 1619 / 1619, including every `cpuIntegration` test.
  - **Open:** if a seed stops showing approach, offense or recovery after the change, report it rather than tune
    the seed.

## 4. Integration contract (for the TypeScript worker, after approval)

Mark every rule in code with `// VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-Dn.` and data without a
source row with `// UNVERIFIED: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-Dn.` The contract assumes the
recommended choices. A different approved alternative changes only the rows it names.

The core contract is machine-checked. The rope policy awaits approval as described in §11.
`docs/animations/continuation-seams-packet/analysis.json → proposed_data` holds the 47 catalog rows
(`catalog_placements`), the 23 fitted edges (`fitted_continuation_parents`), the class distances
(`ground_class_distances`), and every source and test change as exact text replacements (`source_edits`,
`test_edits`, generated from `scripts/contract.mts`). Each `find` text occurs exactly once at `8776e8ae`, and
every row's `id`, `path` and current placement were asserted against the catalog at that commit. The packet's
Vitest config applies them in memory (§10), so the worker can check a hand-written change against the same gate.

## 5. Order of work

1. Data (§6), then `pairedHandoffs.ts` and `mat.ts` (CS-D1..CS-D4, CS-D6), `matRules.ts` (CS-D7),
   `locomotion.ts` and `strikeCombat.ts` (CS-D9).
2. Unit tests (§8), then the gate (§10).

## 6. Data

**`data/animations/animations.json`**: set `placement` on these 47 entries (`proposed_data.catalog_placements`,
matched by `id`; `file` and `path` are given for checking). Remove `raw` where the current value has it. Leave
every other field and entry unchanged. Rows marked ¹ replace a value proposed by the ground-grapples packet
(33 rows) or by GP-D5 (`15220`).

| File | Catalog id | Today | translation_m | yaw_degrees | rotation_xyzw | status | Decision |
|---|---|---|---|---|---|---|---|
| `13296` | `scoop-piledriver-reversal-2-of-2-hh-target` | [0, 0, 0.63] / 180 raw | [-0.1, 0, 0.35] | 180 | [0, 1, 0, 0] | hypothesis | CS-D2 |
| `13336` | `knee-strikes-01-part-2-target` | [0, 0, 0.63] / 180 raw | [0, 0, 0.65] | 180 | [0, 1, 0, 0] | likely | CS-D2 |
| `13600` | `powerbomb-pin-04-part-2-target` | [0, 0, 0.63] / 180 raw | [0, 0, 0.03] | 180 | [0, 1, 0, 0] | hypothesis | CS-D2 |
| `13610` | `powerbomb-pin-05-part-2-target` | [0, 0, 0.63] / 180 raw | [0, 0, 0.06] | 180 | [0, 1, 0, 0] | hypothesis | CS-D2 |
| `13638` | `northern-lights-suplex-01-part-2-target` | [0, 0, 0.63] / 180 raw | [0, 0, -1.17] | 180 | [0, 1, 0, 0] | likely | CS-D2 |
| `13662` | `small-package-front-strong-part-2-target` | [0, 0, 0.63] / 180 raw | [-0.1, 0, -0.65] | 180 | [0, 1, 0, 0] | hypothesis | CS-D2 |
| `13688` | `hurracanrana-pin-front-strong-part-2-target` | [0, 0, 0.63] / 180 raw | [0, 0, 0.65] | 180 | [0, 1, 0, 0] | hypothesis | CS-D2 |
| `13730` | `hopping-rolling-pin-part-2-target` | [0, 0, 0.63] / 180 raw | [0, 0, -2.75] | 180 | [0, 1, 0, 0] | likely | CS-D2 |
| `13770` | `reverse-armbar-front-strong-part-2-target` | [0, 0, 0.63] / 180 raw | [0.47, 0, 0.14] | -178 | [0, -0.999848, 0, 0.017452] | hypothesis | CS-D2 |
| `13794` | `canadian-back-breaker-front-strong-part-2-target` | [0, 0, 0.63] / 180 raw | [-0.04, 0, -0.34] | -179.5 | [0, -0.99999, 0, 0.004363] | likely | CS-D2 |
| `13808` | `two-handed-choke-lift-part-2-target` | [0, 0, 0.63] / 180 raw | [0, 0, 0.18] | 178.5 | [0, 0.999914, 0, 0.01309] | likely | CS-D2 |
| `13916` | `guillotine-choke-part-2-target` | [0, 0, 0.63] / 180 raw | [0, 0, 0.12] | 180 | [0, 1, 0, 0] | hypothesis | CS-D2 |
| `14569` | `spinning-hurracanrana-pin-part-2-target` | [0, 0, 0.16] / 0 raw | [0, 0, -0.65] | 0 | [0, 0, 0, 1] | hypothesis | CS-D2 |
| `15220` | `clothesline-l-02-counter-part-1-target` | [0, 0, 1.42] / 180 | [0, 0, 0.95] | 180 | [0, 1, 0, 0] | hypothesis | CS-D2 ¹ |
| `16038` | `upkick-and-get-up-target` | [0, 0, -0.8] / 0 | [0, 0, -1] | 0 | [0, 0, 0, 1] | likely | CS-D5 ¹ |
| `16040` | `leg-sweep-takedown-target` | [0, 0, 1.05] / 180 | [0, 0, 1.1] | 180 | [0, 1, 0, 0] | likely | CS-D5 ¹ |
| `16164` | `sitting-up-grapple-head-reversal-target` | [0, 0, -0.55] / 0 | [0, 0, -0.8] | 0 | [0, 0, 0, 1] | likely | CS-D5 ¹ |
| `16166` | `sitting-down-grapple-head-reversal-leg-takedown-target` | [0, 0, 1] / 180 | [0, 0, 1.1] | 180 | [0, 1, 0, 0] | likely | CS-D5 ¹ |
| `16515` | `kick-down-target` | [0, 0, 1.3] / 180 | [0, 0, 1.4] | 180 | [0, 1, 0, 0] | likely | CS-D5 ¹ |
| `16517` | `boston-crab-sit-up-reversal-target` | [0, 0, -1.15] / 0 | [0, 0, -1.4] | 0 | [0, 0, 0, 1] | likely | CS-D5 ¹ |
| `17317` | `kick-back-sitting-up-reversal-kick-target` | [0, 0, 1] / 180 | [0, 0, 1.3] | 180 | [0, 1, 0, 0] | likely | CS-D5 ¹ |
| `17321` | `kick-back-kneeling-feet-reversal-target` | [0, 0, -0.55] / 0 | [0, 0, -1] | 0 | [0, 0, 0, 1] | likely | CS-D5 ¹ |
| `15840` | `cocky-pin-special-upper-body-facing-up-target` | [0, 0, 0.85] / 0 | [0, 0, 1] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `15842` | `cocky-pin-special-upper-body-facing-up-part-2-target` | [0, 0, 0.85] / 0 | [0, 0, 0.99] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `16054` | `sleeper-hold-upper-body-sitting-up-target` | [0, 0, 0.8] / 0 | [0, 0, 0.8] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `16056` | `sleeper-hold-upper-body-sitting-up-part-2-target` | [0, 0, 0.8] / 0 | [0, 0, 0.8] | -1.5 | [0, -0.01309, 0, 0.999914] | likely | CS-D8 ¹ |
| `16104` | `neck-wrench-upper-body-sitting-up-target` | [0, 0, 0.55] / 0 | [0, 0, 0.8] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `16106` | `neck-wrench-upper-body-sitting-up-part-2-target` | [0, 0, 0.55] / 0 | [0, 0, 0.81] | 0.5 | [0, 0.004363, 0, 0.99999] | likely | CS-D8 ¹ |
| `16114` | `surfboard-stretch-upper-body-sitting-up-target` | [0, 0, 0.55] / 0 | [0, 0, 0.8] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `16116` | `surfboard-stretch-upper-body-sitting-up-part-2-target` | [0, 0, 0.57] / 1.1 | [0, 0, 0.82] | 1 | [0, 0.008727, 0, 0.999962] | likely | CS-D8 ¹ |
| `16154` | `rear-naked-choke-upper-body-kneeling-target` | [0, 0, 1.4] / 180 | [0, 0, 1.3] | 180 | [0, 1, 0, 0] | likely | CS-D8 ¹ |
| `16156` | `rear-naked-choke-upper-body-kneeling-part-2-target` | [0, 0, 1.4] / 180 | [0, 0, 1.3] | 180 | [0, 1, 0, 0] | likely | CS-D8 ¹ |
| `16427` | `knee-smash-lower-body-facing-up-target` | [0, 0, 1.35] / 180 | [0, 0, 1.4] | 180 | [0, 1, 0, 0] | likely | CS-D8 ¹ |
| `16441` | `reverse-achilles-lock-target` | [0, 0, 1.15] / 0 | [0, 0, 1.4] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `16443` | `reverse-achilles-lock-part-2-target` | [0, 0, 1.15] / 0 | [0, 0, 1.39] | -1 | [0, -0.008727, 0, 0.999962] | likely | CS-D8 ¹ |
| `16451` | `boston-crab-lower-body-facing-down-target` | [0, 0, 1.15] / 0 | [0, 0, 1.4] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `16453` | `boston-crab-lower-body-facing-down-part-2-target` | [0, 0, 1.15] / 0 | [0, 0, 1.4] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `16461` | `single-crab-target` | [0, 0, 1.15] / 0 | [0, 0, 1.4] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `16463` | `single-crab-part-2-target` | [0, 0, 1.15] / 0 | [0.01, 0, 1.41] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `16481` | `bow-and-arrow-lock-target` | [0, 0, 1] / 0 | [0, 0, 1.4] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `16483` | `bow-and-arrow-lock-part-2-target` | [-0.03, 0, 1.01] / 0.2 | [-0.03, 0, 1.41] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `16491` | `mexican-surfboard-stretch-target` | [0, 0, 1.15] / 0 | [0, 0, 1.4] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `16493` | `mexican-surfboard-stretch-part-2-target` | [0.01, 0, 1.19] / 0.4 | [0.01, 0, 1.44] | 0.5 | [0, 0.004363, 0, 0.99999] | likely | CS-D8 ¹ |
| `16501` | `release-german-suplex-lower-body-facing-down-target` | [0, 0, 1.3] / 0 | [0, 0, 1.4] | 0 | [0, 0, 0, 1] | hypothesis | CS-D8 ¹ |
| `16503` | `knee-stomp-lower-body-facing-down-target` | [0, 0, 1.15] / 0 | [0, 0, 1.4] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |
| `17315` | `elbow-crush-target` | [0, 0, 1] / 180 | [0, 0, 1.3] | 180 | [0, 1, 0, 0] | likely | CS-D8 ¹ |
| `17319` | `knee-stomp-lower-body-kneeling-target` | [0, 0, 1] / 0 | [0, 0, 1] | 0 | [0, 0, 0, 1] | likely | CS-D8 ¹ |

Every current value in the "Today" column is `hypothesis` except the 13 `raw` rows (category-inferred).

## 7. Source

1. **`src/data/combat/pairedHandoffs.ts`** (CS-D1, CS-D2): export, after `counterLinkPlacements`,

   ```ts
   // UNVERIFIED: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D1/CS-D2. Continuations that are not their parent's
   // take but still start on its drawn pelvis: continuation actor file, then parent actor file. A placement replaces the
   // receiver's catalog placement on that edge only.
   export const fittedContinuationParents: ReadonlyMap<number, ReadonlyMap<number, PairPlacement | null>>
   ```

   with the 23 edges of CS-D1 (`null` = use the catalog placement) and the two `13599` overrides
   `[15468, { translation: { x: 2, y: 0, z: 31 }, yaw: -176 }]` and
   `[16835, { translation: { x: 17, y: 0, z: 24 }, yaw: -172 }]`. The generated text is
   `contract.mts → fittedMapSource`.
2. **`src/game/combat/mat.ts`:**
   - import `fittedContinuationParents` next to `sameTakeContinuationParents`;
   - `tryContinuationPlacement(continuation, parentFile?)`: if `fittedContinuationParents.get(actorFile)?.get(parentFile)`
     is a placement, use it instead of `options.placement(receiverFile)`. Both `prepareHold` calls pass
     `move.actorClip.file` (CS-D2);
   - `continueSameTake`: return unless the parent is in `sameTakeContinuationParents` **or**
     `fittedContinuationParents` for the continuation's actor file (CS-D1); then `body.yaw -= move.actorClip.endTurn`
     and rebase under that yaw (CS-D3);
   - `advanceLoop`: delete `if (player.loop && player.frame === 0) b.yaw += player.clip.endTurn;` (CS-D3);
   - the `immediate` release in the hold-release path:
     `endpoints = rebase || plan.kind === "immediate" ? bodies.map(body => body.pelvis) : null` and
     `easePose = hold ? bodies.map(body => body.preparePoseStepLimit(20)) : []` (CS-D4);
   - the reversal branch of `executeGroundGrapple` (CS-D6), before `tryPreparePairedMove`:

     ```ts
     const { moveset } = active.receiver;
     const reversal = moveset && availableAttack(moveset, choice.reversalSlot, this.options.catalog);
     const resources = reversal && this.options.groundMoveResources?.(pair, active.receiver, reversal);
     if (resources === "loading") return;
     if (resources === "missing") {
       this.reportGap(active.receiver, "ground reversal", match);
       return;
     }
     ```

     Keep `checkGroundReversal` in the 71 setup window. Fresh A/B/L/R are the existing reversal inputs,
     subject to the opponent Special and companion checks and one spirit roll. `chooseGroundGrapple` uses
     `baseSlot + 1` for the fixed reversal regardless of which normal, special or stolen opener was chosen.
3. **`src/game/combat/matRules.ts`** (CS-D7): in `groundClassPlacement`,
   `z = sitting ? (atHead ? (faceDown ? 110 : 80) : (faceDown ? 100 : 130)) : atHead ? (faceDown ? 110 : 100) : 140`.
   (`sitting` covers sitting up and, with `faceDown`, all fours.) The all-fours values (110 at the head, 100 at
   the feet) and the yaw rule do not change.
4. **`src/game/combat/locomotion.ts`** (CS-D9): a `kneelRises` `WeakSet<Wrestler>`, a public
   `prepareKneelRise(w)` that adds to it, and in state 48's `enter`, after the `finishingWhip` branch:
   `else if (this.kneelRises.delete(w)) this.play(w, 12157, false, true, true);`
5. **`src/game/combat/strikeCombat.ts`** (CS-D9): in `prepareEnd`'s release branch, before the plain
   `match.release`, for a move whose `move.move.slot` is odd in 237..251: capture both drawn pelvises, and return a
   commit that calls `options.motion.prepareKneelRise(move.actor)` when `end.actorState === STATE.BACK_TO_STANCE`
   and `move.actorClip.endCode === 2`, then `match.release(...)`, then `body.rebasePelvis(pelvis)` for both.
6. **Loader and CPU contracts.**
   - `src/data/combat/groundGrappleClips.ts` checks both clips exist and the receiver row has `likely`
     placement and the matching `actorPath`. The reversal ending is `release`, so the loader returns just
     the pair. `cpuGroundPairs` still rejects it with `{ cpu: true }`.
   - `src/ui/combat/strikePreview.ts` uses `preflightGroundMove` to stage exactly those files. While
     `loadingMove` is true, the host pauses gameplay updates. On the first ready update, `updateGround` retries
     the executing setup with the same reversal result. The defender becomes move actor (85) and the original
     attacker becomes receiver (86). `Mat` clears both gaps and commits the prepared move once. A rejected fetch
     surfaces the named ground reversal gap. A lost roll still follows the ordinary opener path.
   - `src/data/combat/strikeClips.ts` keeps all 16 reversal files outside the startup union. Its existing
     recovery files already include `12157`.
   - `src/ui/combat/matchBootstrap.ts` leaves `groundReversalSupported` unset in production CPU writer and
     sandbox certificate calls. `groundRoll: Boolean(options.groundReversalSupported)` stays false, which
     suppresses the CPU's state-71 L action while preserving the human input route.
   - The coordinator records approval and integration in the handoff, implementation decisions, ground-grapple
     review checklist and GP-D6 open questions.

## 8. Unit tests

The same changes are `proposed_data.test_edits`; with them the full suite passes 1619 / 1619 (1614 today plus 5
new tests). Without them, 12 tests that pin today's behaviour fail, all listed here.

- **`tests/combat/blendD9.test.ts`** (CS-D4): both `quaternionDistance(..., pelvisRotation)` expectations
  `7.34 → 1.72`.
- **`tests/combat/catalog.test.ts`:**
  - the 80-row ground-grapples check compares the 33 superseded rows with this packet's rows (import
    `docs/animations/continuation-seams-packet/analysis.json`, overlay by `id`);
  - Chyna's Boston Crab: `groundGrappleClips(chyna, bostonCrab, combatCatalog)` is `[16450, 16451, 16452, 16453]`,
    and `null` with `{ cpu: true }` (CS-D8);
  - the GP-D5 row `15220` becomes `[0, 0, 0.95]`;
  - new "applies every proposed row, never raw, keyed by id and file": 47 rows, each `animationFileIds.get(file)`
    is its `id` and the catalog placement equals the row.
- **`tests/combat/mat.test.ts`:**
  - the continuation table: Rolling Crutch Pin becomes `sameTake: true` (CS-D1) and a new row Knee Strikes 01
    (`opener [13333, 13334]`, `hold [13335, 13336]`, states `[72, 73]`, `z: 65`, `yaw: 180`, `sameTake: true`);
  - the yaw check becomes `toBeCloseTo(startYaw, 6)` (CS-D3), and the yaw stays `startYaw` through two loop
    lengths while the loop plays;
  - "keeps the standing Reverse Armbar actor root…" becomes "starts the standing Reverse Armbar hold on the
    opener's drawn pelvis (CS-D1)": `position` is `{ ...root, x: root.x - 50 }` and `pelvis.x ≈ root.x`;
  - new: CS-D7 distances `[100, 110, 140, 140, 80, 110, 130, 100]` for head / face up, head / face down,
    feet / face up, feet / face down, head / sitting, head / all fours, feet / sitting, feet / all fours; and
    CS-D1's 23 edges are disjoint from the same-take map.
- **`tests/combat/packageIAudit.test.ts`** (CS-D2): continuation status counts become `{ hypothesis: 34 }`; the
  same-take receiver check skips `14569` and asserts its refit `[0, 0, -0.65] / 0`, `hypothesis`.
- **`tests/combat/strikeClips.test.ts`:**
  - "reports Missing ground move for Chyna's hypothesis Boston Crab…" becomes "fetches Chyna's Boston Crab on
    demand and plays it into its hold": states `[72, 73]`, files `[16452, 16453]`, loads `[16450..16453]`, no gap;
  - "preflights a human ground reversal even with both hypothesis clips resident" becomes "fetches a human
    ground reversal on demand and rises from it": states `[86, 85]` on `[16038, 16037]`, `placement` called with
    `16038`, then the winner plays `12157` in 48 and the attacker's `lastEndCode` is 20, no gap;
  - new "keeps the fixed ground reversals out of CPU certificates and the startup files": for every moveset and
    odd slot 237..251, neither file is in `strikeClipFiles`, `groundGrappleClips` returns the pair for a human and
    `null` with `{ cpu: true }`.
- **`tests/combat/cpuIntegration.test.ts`** (M10-08) and the `singlesRoster` 529-certificate test: unchanged; they
  must pass as they are (CS-D10).

If the rope policy in §11 is approved, add paired tests at the same 1.5 m anchor for slot 241 facing each
direction. The inward case starts the loaded reversal. The outward case consumes exactly one reversal roll
and stages the ordinary opener even when the reversal pair is already loaded. Also reject an individual
reversal-file request to verify the ground reversal gap and zero effects before playback.

## 9. Chromium acceptance in `tests/browser-combat/strike-counter.spec.ts`

Run these when integrating the TypeScript contract. The evidence packet uses engine probes and Workbench.

1. **Human ground reversal rises from the kneel.** In a cold browser context, track requests for the reversal
   pair. P1 starts a head/face-up ground grapple on P2 (states 70/71) at centre. P2 taps L during setup with a
   verified seed whose roll succeeds. Assert neither `16037` nor `16038` is requested before the winning L.
   Hold one response to verify both players remain in setup, then release it and assert [86, 85] on
   [16038, 16037] followed by [49, 48] on [12877, 12157]. Assert one role swap and no runtime error with
   `checkRuntime()`. Capture the first `12157` frame as `ground-reversal-237.png`.
2. **Standing to hold.** An owner of Knee Strikes 01 in slot 20 or 45 plays it into `13335/13336`. Assert the
   actors stay in 72/73 and their yaws stay constant across two wraps. Verify both exit on their drawn pelvises.
3. **Boundary policy.** Use slot 241 about 1.5 m from centre in both orientations. Centre and the
   inward-facing route play 241. The outward route follows the approved response in open question 3.
   Check that the move result loads the selected pair and applies damage once.

## 10. Gate

```sh
npx vitest run --maxWorkers=2
npm run typecheck
npx vite build --outDir <temporary dir> --emptyOutDir
npm run test:browser:combat
```

Before the hand-written change, the worker can run the packet's version of the contract against an untouched
checkout (nothing is written to `src/`, `data/` or `tests/`):

```sh
(
  packet="$PWD/docs/animations/continuation-seams-packet"
  cache=$(mktemp -d "$packet/.suite.XXXXXX") || exit
  trap 'rm -rf -- "$cache"' EXIT
  CS_SUITE=1 CS_TESTS=1 CS_CONTRACT="$packet/analysis.json" \
    CS_CACHE="$cache" TMPDIR="$cache" npx vitest run --maxWorkers=2 \
    --config "$packet/scripts/vitest.probe.config.mts"
)
```

Leave `npm run test:browser` to the coordinator: it rebuilds the tracked `dist/`. For browser runs, export
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to the installed Chromium.

## 11. Open questions

1. **CS-D7 / CS-D8:** head / face up stays at 1.00 m for Head Pound, Choke Hold and Clutching Punch. With the
   opener at 1.00 m no hand of the Armbar 01 or Eye Gouge continuation touches the receiver (13–14 cm
   interpenetration); with the opener at 1.25 m (Armbar 01 part 2 `[0.21, 0, 0.50]`, Eye Gouge part 2
   `[−0.01, 0, 1.27]`) one hand touches on 100 % of samples. Add a per-move kneel distance so they can be
   promoted, or keep them held back?
2. **Code-2 exits of ground openers:** Elbow crush `17314` ends kneeling and snaps 46 cm into stance. CS-D9's kneel
   rise would fix it but changes CPU openers and M10-08 traces. The pin kick-out clips `12260/12280` (Cocky Pin,
   Mahistrol Cradle) step 64–92 cm; no decision here touches them.
3. **Rope side of a ground reversal.** All eight pairs clear the four rope planes at both centre anchors by
   12.66 cm or more. When the defender lies 1.5 m from centre and the attacker kneels on the rope side,
   the boundary holds the kneel at about 2.14 m from centre. Starting the reversal at the class distance
   then gives the attacker a 17–76 cm step and crosses the rope plane by 16.22–75.34 cm. The opposite
   facing at the same position gives zero wall-sphere correction. The 1.50–2.41 m radial footprints
   are a conservative estimate and cannot predict clearance for a particular facing.

   **Recommendation before enabling human reversals in Singles.** Approve a fit check on the reversal branch.
   Once the clips load and before committing the role swap, run both clips' `AnimationPlayer` samples off
   their prospective `PairedMoves.prepare` origins and yaws, through the last playable paired update. For each
   sampled frame, transform the joints to world space and test `wallSphere(position, joints, 0)` against
   the current ring walls with `wallPush`. Accept a touching sphere with zero push. If any sphere needs
   correction, consume the existing roll, clear `reversed` and start the originally chosen ground opener
   through its ordinary preflight. Key the loading result by engagement and attack slot so the ready
   reversal cannot satisfy the opener's load. The same rule covers both local human controller slots.
   The probe measures the boundary failure with the core CS-D5/6/9 contract. The fit check and fallback
   require their own tests in the TypeScript integration.

   Alternatives are to apply GG-D9's permissive opener policy to reversals, which leaves the measured steps
   and crossings, or shift both ground reversal origins inward, which displaces the lying defender.
4. **CS-D3 facing after release:** accept the opener's facing for the exit to stance (Knee Strikes 01 is 51° off
   the stance clip's best fit), or turn by the end turn at release with CS-D4's easing?
