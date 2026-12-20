# Ground Grapples Roster Placements (states 70/71): Spec and Integration Contract

Status: integrated (`GG-D1..GG-D10` approved and merged 2026-12-17, `3aca580f` / `8b5a88d3`). Evidence: [ground-grapples-packet.md](../animations/ground-grapples-packet.md) and
[analysis.json](../animations/ground-grapples-packet/analysis.json) (`proposed_data`). Base: `ff237de7` (`157fa638` + Phase A).
This spec records the approved ground-grapple contract integrated in Task C1 (`run_5ab3ce390e2b`).

**Singles input update (2026-12-20).** Standing A selects the assigned
ground move by the target's downed posture and the attacker's approach.
The setup retains the target's authored state-49 pose while the attacker
kneels. A human can also reach the head or feet of a settled target on the
same surface outside the usual pelvis range. If the Special! opener is
unavailable, use the certified base opener for that posture and approach.
[Decision log §58](IMPLEMENTATION-DECISIONS.md#58-singles-corner-whip-running-grapple-and-mat-inputs--2026-12-20)

## 1. Context

- Slots 155-158 and 236-251 give the 23 playable Singles wrestlers 49 ground-grapple masters: 41 openers, all 8
  universal reversals and 31 hold/pin continuations. There are no identity or timing gaps, and none of the 19
  HANDOFF gap files is in the set.
- 74 of the 80 receiver clips have only the catalog's `assumed` [0, 0, 0] / 0 placement. Two hard-coded gates make
  them unplayable:
  - `strikePreview.ts:334` (task "~318") throws "lacks reviewed placement" for any `moves/ground/` file whose
    placement is not `likely`;
  - `groundGrappleClips.ts` accepts only the six Package G pairs.
- The reviewed paths themselves jump 80-215 cm at the opener -> continuation hand-off and 75-124 cm at the
  submission release (packet §9). The Mahistrol 246 jump puts the receiver past the rope line and forces a rope
  break.

## 2. Decisions

Each decision gives the recommended choice, the alternatives and the open questions. **Gate** marks decisions that
change CPU behaviour, M10-08 replay traces or certificate counts.

### GG-D1: Write the measured opener placements, keep the `likely`-only gate

- **Recommended.** Replace the `assumed` placement of all 41 opener receivers with `proposed_data`
  (`role: "opener"`): 26 `likely` and 15 `hypothesis`. Translation is on the class axis and yaw is the class yaw
  (0 or 180). Keep the `strikePreview.ts:334` rule exactly as it is (`likely` only), so `hypothesis` entries stay
  blocked at runtime but are recorded for review.
- **Why these values.** Every opener starts from the 12168 kneel and the receiver's posture loop. Package G's
  reviewed pairs fix the class distance: head/face-up 1.00, head/face-down 1.10, feet/face-up 1.40,
  head/all-fours 1.10 m. The BVH window confirms the prior for 26 of the 29 openers in those classes. Cocky Pin
  (0.85), Knee Smash (1.35) and Rear Naked Choke 246 (1.40, flagged) moved and are `hypothesis`. Calibration put 7 of 10 Package G placements in the
  window, including all 4 ground moves.
- **`hypothesis` rule.** Status is `hypothesis` when there is no reviewed ground move in the class (feet/face-down
  1.15, head/sitting 0.55, feet/sitting 1.00, feet/all-fours 1.00), when the move left the class prior, or when it
  carries a flag (Neck Wrench 244, Rear Naked Choke 246, Release German Suplex 158).
- **Alternatives.** (a) Write only the 26 `likely` entries and leave the rest `assumed`; this loses the measured
  values. (b) Promote everything to `likely`; this is not supported by the evidence for the unreviewed classes.
- **Open.** In-game review of one feet/face-down move (Boston Crab or Single Crab) would make that class
  ground-verified. That promotes up to 7 openers and 5 continuations, subject to their windows and flags: Bow and
  Arrow sits at 1.00 and Release German Suplex is flagged. Neck Wrench looked cleaner at 0.80 m than at the class-median 0.55 m (packet §6).
- **Gate.** Data alone changes nothing at runtime while GG-D5/GG-D6 are not applied. With GG-D5 it widens human
  selection, and GG-D6 keeps the CPU unchanged.

### GG-D2: Re-base the actor pelvis at the hold/pin continuation hand-off

- **Recommended.** In `Mat.prepareHold`'s three commit closures (pin + continuation -> 68/69, pin-type hold ->
  74/75, submission -> 72/73), follow the `Mat.finishDrag` pattern (`mat.ts` ~1427-1443):
  1. capture `endpoint = actor.body.pelvis` before the continuation clip is played;
  2. after the actor's continuation frame 0 is set (`enterPin`/`enterSubmission`), call
     `actor.body.rebasePelvis(endpoint)`;
  3. only then call `alignReceiver(actor, receiver, placement)` with the continuation placement;
  4. call `commitPose(true)` again on both bodies so the first drawn frame has no blend from the pre-re-base pose.

  The current order (`alignReceiver` inside `commitSubmission`/`commitPin` before `match.pair` enters the states)
  must change, for example through an optional `rebase?: Vec2` argument applied after entry.
- **Evidence.**
  - Today the actor is drawn at its accumulated opener root travel: SRA 83.8 / 79.3 cm, Mahistrol 246
    198.5 / 214.7 cm (probe). The model agrees within 3 cm, or within 19 cm where the 1.30 placement is involved.
  - With the re-base, all 31 continuations hand off with actor steps of 1-18 cm. 29 of 31 receivers stay at 11 cm
    or less; the exceptions are Armbar 01 (24 cm) and Bow and Arrow (26 cm), both `hypothesis`.
  - The remaining steps are authored pose differences.
  - The re-base also covers the two loops not authored in the opener's origin (Camel Clutch 238, Armbar 01 p2).
- **Alternatives.** (a) Turn `rootMotion` on for continuation loops; this is wrong, because loops would walk.
  (b) Bake the root travel into each continuation placement; this works only without a re-base, needs one more
  number per move, and leaves the actor jump. (c) Leave as is.
- **Open.** Direct `startPin`/`commitSubmission` callers outside `prepareHold` (`mat.ts` 684/746/779) start from
  their own entry poses. Keep them unchanged unless a probe shows the same jump.
- **Gate.** Changes the positions in the CPU's certified SRA (238) path for Austin/AKI Man and others. M10-08
  replays compare run against run, so they should still be identical. Re-run the 110 replays and the 529
  certificates. Any trace fixture that stores positions must be re-baselined in the same change.

### GG-D3: Re-base both pelvises when a ground hold or pin releases

- **Recommended.** In the release paths that leave 68/69, 72/73 and 74/75 for 48/49 or the pin release clips
  (`tryBeginRelease`, the kick-out, escape, rope-break and release reasons), capture both bodies' pelvis before the
  next clip is played and `rebasePelvis` after it is set, as `finishDrag` does.
- **Evidence.** SRA 72/73 -> 48/49 jumps 124.2 / 74.9 cm today, because the loop's pelvis is far from its root and
  the stance/lying clip restarts at the root. GG-D2 alone does not remove this: the loop's local pelvis offset
  remains. Groin Knee Drop's release is already clean (1.8 / 7.6 cm), so release-ending openers are not affected.
- **Alternatives.** Re-base only the receiver; the actor's jump (124 cm) is the larger one.
- **Gate.** Same as GG-D2 (the CPU's SRA path).

### GG-D4: Mahistrol Cradle 246 continuation receiver 16136: 1.30 -> 1.10

- **Recommended.** Set `mahistrol-cradle-upper-body-kneeling-part-2-target` to [0, 0, 1.10] / 180 together with
  GG-D2. Under the re-base the derived placement is [-0.01, 0, 1.09] / -179.7 (residual 1.2 cm). 1.30 leaves a
  ~20 cm receiver step and more torso overlap (49 vs 31 core pairs).
- **Alternatives.** Keep 1.30. It was reviewed on the loop alone, which was the only choice while the hand-off
  jumped 2 m.
- **Open.** Without GG-D2 neither value is continuous, so land GG-D4 in the same change as GG-D2.
- **Gate.** Essa Rios's CPU certificate includes 246. The placement shift changes that path's positions (re-run
  M10-08).

### GG-D5: Replace the hard-coded `reviewedPairs` with catalog data

- **Recommended.** In `groundGrappleClips.ts`, accept a pair when all of these hold:
  - the receiver's catalog placement is `likely`;
  - the receiver entry's `pair.actor_path` is the actor file's path (the reviewed placement belongs to this
    actor);
  - neither file has a `clipGap`.

  Keep the rest of the function: endings, and the rule that a hold with an unreviewed continuation returns the
  opener pair only, so Mat reports the continuation gap.
- **Alternatives.** Extend the map by hand with 45 entries; this duplicates data and drifts.
- **Gate.** `matchBootstrap.ts` calls the same function (`certifyGroundAttack`, line ~619), so this alone would
  expand the CPU set. Apply it only together with GG-D6.

### GG-D6: Freeze the CPU ground set until M10-08 is re-baselined (Gate)

- **Recommended.** Give the CPU certificate its own allowlist, `cpuGroundPairs`, equal to today's six pairs.
  Either pass an option to `groundGrappleClips(..., { cpu: true })` or keep a separate predicate in
  `matchBootstrap.ts`. Humans get the data-driven set (GG-D5).
- **Result.** The CPU certificates stay as today for all 23 wrestlers (Austin/AKI Man [238, 240], Essa Rios [246],
  Christian [240], ...; packet §11). `cpuIntegration.test.ts` keeps passing unchanged at ~393, ~878, ~886 and
  ~1113 (Head Pound rejected), and the 529-certificate count holds.
- **Alternative (follow-up milestone).** Lift the freeze. Austin/AKI Man would become [236, 238, 240, 246] and all
  23 wrestlers would gain openers. This needs new CPU expectations, the Head Pound rejection tests rewritten,
  and the 110 replays re-run. CPU ground reversals stay off (`groundReversalSupported` unset) either way.
- **Open.** Whether the human-only widening is acceptable for 2P/CPU parity in the Match Dev Tool. Recommended:
  yes, because CPU legality is a separate certificate by design (CPU-D rules).

### GG-D7: Ground reversals stay `hypothesis` and blocked

- **Recommended.** Write the 8 reversal receiver placements (`role: "reversal"`) as `hypothesis`. Geometry:
  - the lying defender (the reversal's actor) stays anchored and the kneeling attacker (receiver) is placed;
  - the placement is the inverse of the opener-equivalent placement, `yaw' = -yaw`, `t' = -rot(t, -yaw)`, so
    face-up head reversals place the receiver at [0, 0, -0.80] / 0, etc.

  Do not change the runtime: the `strikePreview.ts:334` gate keeps blocking them for humans and
  `groundReversalSupported` stays unset for the CPU.
- **Open.**
  - Confirm that a human ground-reversal attempt against a ground opener is pre-checked and does not throw from the
    placement callback. The probe did not exercise reversals.
  - A later review promotes the 8 values after an in-game look (sheet 06).
- **Gate.** None while blocked.

### GG-D8: Align the kneel to the class placement during the 70/71 setup

- **Recommended.**
  - During the 12168 kneel (10 half-frames), lerp the actor's position and yaw toward the class placement relative
    to the anchored receiver: yaw from the receiver's body axis, distance from the class prior in packet §5.
  - At the opener start, `alignPair(..., anchorReceiver)` then moves the actor only by the per-move residual: 0 for
    the 26 `likely` class-prior moves, at most 0.55 m for `hypothesis` moves.
- **Evidence.** Today the actor snaps 25.9-119.3 cm at the opener start (probe, yaw 0 and 90). Opener frame 0 puts
  the pelvises 47-150 cm apart, depending on the class, while the setup plays at any distance under
  `GROUND_GRAPPLE_RANGE` (100 cm).
- **Alternatives.** (a) Snap at setup start instead of lerping, which moves the visible jump earlier. (b) Keep the
  snap.
- **Open.** Whether the lerp may cross walls or ropes. Reuse the existing ring clamp if one applies to setup
  positions.
- **Gate.** Changes CPU ground positions (re-run M10-08). Can ship after GG-D2/GG-D3.

### GG-D9: Rope clearance policy

- **Recommended.** No new gating now. The packet records `anchor_max_offset_from_centre_m` for every move.
  - Release German Suplex (158, Chris Benoit) throws the receiver 3.45 m from the anchor, so it crosses a rope line
    from any anchor position. It stays `hypothesis` until a policy exists.
  - GG-D2 removes the only rope contact seen in the probe, the spurious Mahistrol 246 rope break.
- **Alternatives.** (a) Refuse openers whose footprint would cross a rope from the current anchor. (b) Clamp the
  released receiver to the ring.
- **Open.** What the original game does near ropes, and whether releases should roll out of the ring.

### GG-D10: Cocky Pin receiver loop turn

- **Recommended.** Leave it. The Cocky Pin receiver's end turn of 0.4° (opener and loop) is authored data. It adds
  0.4° per loop only if loops apply `endTurn`. The move is `hypothesis` (0.85 m, contact edge) and special-only
  (Chris Jericho).
- **Open.** Confirm whether looping playback applies `endTurn` on wrap. If it does, zero it for `loop: true` mat
  playback in a later change.

## 3. Integration Contract (Codex)

Land it in this order. Each step must keep `npx vitest run --maxWorkers=2`, `npm run typecheck`, and the temp-dir
build (`npx vite build --outDir <tmp> --emptyOutDir`) green. Never write `dist/`.

### 3.1 `data/animations/animations.json` (GG-D1, GG-D4, GG-D7)

- Apply `analysis.json.proposed_data` (80 entries, one per receiver file; the files are unique). For each entry,
  find the catalog animation whose `id === catalog_id` (and `path === path`) and replace its `placement` object
  with `entry.placement` exactly:
  ```json
  {"translation_m": [x, 0.0, z], "yaw_degrees": y, "rotation_xyzw": [0.0, s, 0.0, c], "status": "likely" | "hypothesis"}
  ```
  Drop the old `raw` block. Do not touch actor entries.
- Expected diff:
  - 74 entries go from `assumed` to the proposal: 37 openers, 8 reversals and 29 continuations; 22 + 17 of them
    become new `likely` entries;
  - 1 reviewed entry changes (16136, 1.30 -> 1.10);
  - 5 reviewed entries are unchanged (15910, 15976, 15978, 16134, 16423).
- `rotation_xyzw` is `[0, sin(yaw/2), 0, cos(yaw/2)]` rounded to 6 dp, and `translation_m` is rounded to 0.01 m.
  Yaw 180 is written as `180.0`, never `-180.0`.
- If any catalog schema check rejects `hypothesis` as a status, extend it to accept `likely | hypothesis | assumed:
  ...`.

### 3.2 `src/data/combat/groundGrappleClips.ts` (GG-D5, GG-D6)

- Remove `reviewedPairs`. `reviewedPair(attack)` returns `[actorFile, receiverFile]` when the receiver's
  `clipDefinition(receiverFile).placement?.status === "likely"`, the receiver catalog entry's `pair.actor_path`
  matches the actor's path, and neither file has a `clipGap`.
- Add `cpuGroundPairs` (exactly the six current pairs: 15910<-15909, 15976<-15975, 15978<-15977, 16423<-16422,
  16134<-16133, 16136<-16135). Give `groundGrappleClips` an options argument `{ cpu?: boolean }`; when `cpu` is
  true, also require the pair to be in `cpuGroundPairs`.
- `matchBootstrap.ts` `certifyGroundAttack` (~line 619) calls it with `{ cpu: true }`, and `strikePreview.ts`
  `preflightGroundMove` (~line 672) without it.

### 3.3 `src/ui/combat/strikePreview.ts:334` placement gate

- Keep the rule `moves/ground/` + `status !== "likely"` -> throw. Change only the message, so a `hypothesis`
  entry names its status ("placement status hypothesis is not reviewed").
- No other change: `hypothesis` openers, continuations and reversals remain blocked for both humans and the CPU.

### 3.4 `src/game/combat/mat.ts` (GG-D2, GG-D3, then GG-D8)

1. **GG-D2.** In `prepareHold`'s three closures:
   - capture `const endpoint = move.actor.body!.pelvis` (a copy) before committing;
   - pass it to `commitPin`/`commitSubmission` as a new optional `rebase?: Vec2`;
   - after `match.pair(...)` has entered the states (so the continuation frame 0 is set), run
     `actor.body.rebasePelvis(rebase)`, then `this.alignReceiver(actor, receiver, placement)`, then
     `commitPose(true)` on both bodies;
   - when `rebase` is undefined, keep the existing order (other callers are unchanged).
2. **GG-D3.** Wherever a ground pin or submission release plays the next clip (the `tryBeginRelease` callers at
   ~1075/1111/1120 and the submission equivalents at ~1243), capture both pelvises before the switch and
   `rebasePelvis` after it, as `finishDrag` (~1427) does.
3. **GG-D8** (separate change). During `enterGround` playback of 12168, lerp the actor toward the class placement
   (`groundClassPlacement(atHead, posture)`) using the class table in `analysis.json.geometry.classes`
   (`yaw`, `prior.tz`).
4. No change to slot selection (`matRules.ts`), CPU policy, or `groundReversalSupported`.

### 3.5 CPU and replay impact

| Change | Human | CPU certificate | M10-08 replays / 529 certificates |
|---|---|---|---|
| 3.1 data only | none (gates unchanged) | none | unchanged |
| 3.2 with `cpu` freeze | today 4 masters; after, every `likely` opener whose continuation is `likely` (packet §11, e.g. Austin 236/238/240/246) | unchanged (replica = engine for all 23) | unchanged counts |
| 3.4 GG-D2/D3 | continuous hand-offs | same set, but positions in the SRA/Mahistrol paths change | re-run; run-vs-run identity must hold; re-baseline only fixtures that store positions |
| 3.4 GG-D8 | no start snap | same set, setup positions change | re-run as above |
| Lift the freeze (later) | - | Austin/AKI Man [236, 238, 240, 246]; all 23 change | new expectations; rewrite the Head Pound rejection tests |

### 3.6 Unit tests (Vitest)

- `tests/combat/catalog.test.ts` or a new `groundPlacements.test.ts`:
  - every receiver in `analysis.json.proposed_data` has `status` `likely|hypothesis`;
  - `translation_m[1] === 0`;
  - `rotation_xyzw` equals `[0, sin(y/2), 0, cos(y/2)]` within 1e-6;
  - no playable ground receiver keeps `assumed`;
  - 16136 is [0, 0, 1.1] / 180.
- `groundGrappleClips`:
  - Head Pound (Austin 236) returns `[15909, 15910, 15911, 15912]`;
  - Boston Crab (`hypothesis`) returns `null`;
  - with `{ cpu: true }` Head Pound returns `null`;
  - a pair whose receiver `pair.actor_path` does not match its actor returns `null`.
- `tests/combat/strikeClips.test.ts` (~line 198):
  - the 236 case now loads its continuation (`continuation: [15911, 15912]`) and reaches 72/73;
  - replace "a resident but unreviewed continuation must still fail the placement gate" with a case built on a
    `hypothesis` hold (for example Single Crab 242 with Al Snow, or Boston Crab 242 with Chyna).
- `tests/combat/mat.test.ts`, new hand-off continuity tests (yaw 0 and 90, on-mat fixture as in `strikeClips`):
  - 238 SRA: max joint step at 85/86 -> 72/73 at most 20 cm for both bodies (today 83.8 / 79.3), and at
    72/73 -> 48/49 at most 20 cm (today 124.2 / 74.9);
  - 246 Mahistrol: 85/86 -> 68/69 at most 20 cm (today 198.5 / 214.7), and no rope-break release on the first
    continuation update.
- `tests/combat/cpuIntegration.test.ts` unchanged and green (freeze). `tests/combat/singlesRoster.test.ts` 529
  certificates unchanged.

### 3.7 Browser tests (Playwright, `npm run test:browser` only with a temp `--outDir` build)

- `tests/browser-combat/strike-counter.spec.ts` "real C-Left rolls a lying target over and real A takes the
  reviewed ground hold": add a continuity assertion. Read `position()` and the pelvis of both players at 85/86's
  last update and at the first 72/73 update, and require a step under 0.2 m (today ~0.8 m).
- Add one human Head Pound run (face-up at head, Austin): 70/71 -> 85/86 (15909/15910) -> 72/73 (15911/15912),
  with the fetched ground GLBs equal to the four Head Pound files.

## 4. Review checklist (before promoting `hypothesis`)

- Feet/face-down class: one in-game review (Boston Crab, Single Crab or Reverse Achilles) can promote up to 7
  openers and, with GG-D2, their 5 continuations.
- Sitting (Sleeper, Neck Wrench at 0.80 vs 0.55, Surfboard Stretch), feet/sitting (Elbow crush), feet/all-fours
  (Knee stomp 250).
- The 8 reversals (sheet 06).
- Flags: Rear Naked Choke 246 (37 core pairs, isolated window at 1.40), Eye Gouge p2 and Neck Wrench p2 (75/81 core
  pairs through the loop), Mexican Surfboard p2 (contact in 4 of 10 samples), Release German Suplex (3.45 m).
