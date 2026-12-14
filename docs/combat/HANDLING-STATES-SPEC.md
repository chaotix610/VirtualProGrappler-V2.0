# Handling states spec (58/59, 60/61, 89/90)

**Status: integrated, 2026-12-14 (HS-D1..HS-D14 approved as recommended; commit `223cf2e0`, merged `6874606f`).** Evidence:
[handling-states-packet.md](../animations/handling-states-packet.md) (§ numbers below refer to it), with
`analysis.json` and `proposed-catalog-manifest.json` beside it. Every number here is reproduced by
`docs/animations/handling-states-packet/scripts/run_all.sh`.

## Background

Today `positionPairs.ts` defines 58/59, 60/61 and 89/90 as `Engaged.Handling` gaps whose update interrupts the
match. 89/90 is reachable now: `strikePreview.ts` sends every `0x1800` lock-up pick into it. So any human player
as one of 8 of the 23 playable wrestlers who presses the strong front grapple that holds their carry
(slot 30 or 35) gets "Missing lock-up carry playback". 58/59 and 60/61 have no input route.

The packet shows how a carry works. A source move (record flag `0x0800 to_the_ropes` or `0x1000 to_a_corner`)
has three phases:

1. **Lift**: the main record, played from the front lock-up with the catalog placement.
2. **Carry loop**: the continuation record, master + 1, `repeat_flag = 1`, no root travel.
3. **Arrival finish**: the loop's files + 2 / + 3. These are uncatalogued, and no record names them.

The engine moves the pair along the actor's facing until the destination is in range. The source does not
trace the arrival test, the speed or the effect timing; the measurements stand in for them. Each such rule is
marked `UNVERIFIED` (from measurement) or `VPG design` (a choice). No source evidence links any clip to
58/59 or 60/61.

---

## Decisions (awaiting approval)

Each decision gives the recommended choice first, then its alternatives.

- **HS-D1 Scope: integrate the three playable carries.**
  - **Recommended:** records **188 Rope Drop Clothesline** (Andre, Big Boss Man, Buh Buh Ray, Cactus Jack,
    D-Lo Brown, D-Von), **190 Running Knee Strike** (Bradshaw) and **206 Somersault Kick** (Essa Rios).
    These are the only `0x1800` records in the 23-wrestler roster (§2.3).
  - **The other three records stay out:**
    - 158 Oklahoma Slam is assigned to nobody.
    - 335 Sumo Attack 02 belongs to Earl Hebner.
    - 727 Praying Rope Walk belongs to Mae Young and starts from the apron.

    A pick of one of them keeps today's "lock-up carry playback" gap (no playable wrestler can reach it).
    Their measurements stay in the packet for a later roster.
  - *Alternative A:* integrate all six families from the measured data. 158, 335 and 727 then have no
    playable user to test them with.
  - *Alternative B:* integrate only the two `to_the_ropes` records (188, 190), and play 206 as an ordinary
    move (lift only, end code 52 → standing). Essa Rios's lift then ends with the receiver running away.
- **HS-D2 Flow: the lift is an ordinary 85/86 move; the carry and the finish are 89/90.**
  - **Recommended:**
    1. The lift plays through the normal lock-up move path in **85/86**: giant and outside substitutions,
       preflight, the reversal at t9, the catalog placement.
    2. When the lift completes un-reversed, the pair moves to **89 (carrying) / 90 (carried)** for the loop and
       then the finish.
    3. The pair leaves 89/90 by the finish's exits (HS-D10).

    The source's state table supports this: 85 lists 89/90 among its targets.
  - *Alternative:* enter 89/90 straight from 81/82 (the table's "entered from 81"), play the lift inside 89/90,
    and give 89/90 its own reversal at t9. That duplicates the reversal and preflight paths.
- **HS-D3 Reversal priority and timing: the lock-up reversal comes first; nothing else can stop the carry.**
  - **Recommended:**
    - `prepareMove` runs in this order: lookup → giant → outside slot 287 → **resource preflight (including the
      carry clips, HS-D4)** → **reversal** → start. The carry no longer short-circuits before preflight and
      reversal.
    - A defender whose type-1 roll succeeded reverses the lift exactly as for any reversible front move. The
      lift plays to t9 (188: 14 of 48; 190 and 206: 21 of 49 and 53), and then the pair swaps into slot
      + 1 + n:
      - 188: `13293/13294`, `13295/13296`, or the `13090` sentinel.
      - 190 and 206: `13461/13462` or `13463/13464`.
    - At t9 the receiver has risen ≤ 5 cm (§3.7), so a reversed carry never lifts anyone, and a reversed move
      never reaches 89/90.
    - There is no escape inside 89/90 for these records: the only escape clip is Oklahoma's `13491/13492`
      (§3.6), and 158 is out of scope.
  - *Alternative:* add a mash escape in 89/90 as a VPG design. There is no clip for it.
- **HS-D4 Continuation slot and preflight.**
  - **Recommended:**
    - The loop is the move's continuation record (master + 1: records 189 / 191 / 207). It is taken from the
      owner's moveset continuation slot: the slot ≥ 292 that the moveset pairs with the stored slot.
      - Andre 293.
      - Big Boss Man 297.
      - Buh Buh Ray 296.
      - Cactus Jack 295.
      - D-Lo 298.
      - D-Von 295.
      - Bradshaw 297.
      - Essa Rios 295.
    - Preflight runs before the move starts (`moveResources`). It needs all six clips: the lift pair, the
      loop pair and the finish pair.
      - While any clip is loading → `"loading"`: the pick stays latched, with the reversal roll and pick
        timer held.
      - A missing continuation slot or `CARRIES` entry → the gap `"lock-up carry playback"`, before anything
        starts.
  - *Alternative:* look the loop record up directly by master + 1, without the continuation slot. This
    loses the source's slot allocation.
- **HS-D5 Placement and handoff.** `UNVERIFIED` (measured)
  - **Recommended:**
    - The lift keeps the catalog placement `[0, 0, 63] cm / 180°`.
    - At the lift → loop handoff:
      - Re-base the actor horizontally so its world pelvis is continuous: the PK-D5 `rebaseActorRoot`
        rule. The lift's root offsets are 25 / 106 cm (188), −30 / −77 (190) and −4 / −29 (206).
      - **Do not apply the lift's `endTurn`.** 206 has 185.6°, but the loop is authored in the lift's frame:
        the facing changes by ≤ 3.2°.
    - The receiver is placed from the actor with the fitted loop placement. The finish uses the same
      placement:

      | Record | Receiver translation (cm) | Yaw |
      |---|---|---:|
      | 188 | (−25.2, 0, −22.0) | 176.48° |
      | 190 | (25.8, 0, −58.4) | −176.26° |
      | 206 | (−2.2, 0, −161.3) | −170.36° |

      The handoffs are then 0.6–2.4 cm (§3.1, §3.2). The catalog value would be 0.89–2.24 m off.
    - At the loop → finish handoff, re-base the actor the same way. The offsets are ≤ 5 cm.
  - *Alternative:* keep the catalog placement and blend. The seams then measure 0.9–2.2 m.
- **HS-D6 Travel: the actor drives, both move together, straight ahead.**
  - **Recommended (VPG design on measured evidence):**
    - During the loop the engine moves the actor along its facing each update. The receiver is re-placed
      from the actor by the HS-D5 placement each update; it never moves on its own.
    - The heading is the actor's facing at the end of the lift, with no steering (exception: 206, HS-D7).
      `to_the_far_side` is already in the lift: the 190 and 206 lifts turn the actor −167° and −169°.
    - **Speed** is the actor's own MOVEMENT level (§3.3):
      - Without `runs_there` (188): walk toward, `toward[level]` (4.5 at level 0).
      - With `runs_there` (190, 206): run, `run[level]` (9.0 / 10.5 / 12.0 / 13.5).

      The foot-locked clip speeds 3.7 (188) and 12.2 (206) fall in these bands; 14.95 (190) is 1.45 above
      the top run level.
  - *Alternative:* fixed foot-locked speeds per record (3.7 / 14.95 / 12.2), so the feet never slide. This
    ignores the wrestler's speed level.
- **HS-D7 Destination triggers.** `UNVERIFIED` (measured)
  - **Recommended:**
    - **188 (ropes):** cast a ray from the actor's pelvis along its facing to the first ring wall
      (`geometry.walls`). Start the finish when the ray distance is ≤ **58.7 cm**. The finish then lays the
      neck on the top rope at sample 17 (§3.4).
    - **190 (ropes):** the same, with ≤ **123.1 cm** (neck contact at sample 11).
    - **206 (corner):**
      1. At the start of the loop, pick the ring corner (`geometry.corners`) with the smallest angle between
         the actor's facing and the bearing to it.
      2. Turn the actor toward that corner by at most the MOVEMENT `turnLimit` per update.
      3. Start the finish when the actor's pelvis is ≤ **217.7 cm** from the corner point.

      How 217.7 cm was derived: in the finish the receiver hits the corner (`12050` at f0, 1.3 cm), and by
      sample 15 it has its back to the post (`12056`, 7.1 cm), having moved only 3.5 cm. Putting the corner
      56.6 cm behind it there, at the runtime's stuck anchor (`cornerRadii[1]`), puts the corner 217.7 cm
      ahead of the actor at finish start. Sumo's corner finish, derived the same way, gives 222.9 cm.
  - *Alternative:* trigger on the receiver's position, its neck or pelvis reaching the rope plane or the
    corner anchor. This is equivalent on the measured geometry but needs per-record contact points.
- **HS-D8 Fallbacks.** `VPG design`
  - **Recommended:**
    - If the trigger already holds when the lift ends, start the finish at once and skip the loop.
    - If the pair has not arrived 300 updates (10 s) after the loop starts, start the finish where it is.
      This is a safety net: the ring is closed, so a straight ray always meets a wall.
    - Outside the ring nothing changes: slot 287 replaces every `0x1800` pick when the attacker is outside
      (FL-D3).
  - *Alternative:* abort to the lift's own ending (end code 0 / 52) on timeout, with no damage.
- **HS-D9 Finish clips and catalog identities.**
  - **Recommended:**
    - Play the main finishes `13479/13480` (188), `13469/13470` (190) and `13489/13490` (206). Their seams
      are 1.0 / 1.3, 7.5 / 14.5 and 10.1 / 32.0 cm; the 206 receiver's jump is its corner impact.
    - Give the six files catalog entries and file-map rows: `<move>-part-3` and `<move>-part-3-target`,
      listed in `proposed-catalog-manifest.json`.
    - Do not use the alternates:
      - `13483/13484` is the near-rope Rope Drop (contact 36 cm, entry seam 10.1 / 18.6 cm).
      - `13473/13474` is a near-copy of the Knee finish (0.8 / 2.3 cm).
  - *Alternative:* use `13483/13484` when the Rope Drop trigger already holds at the lift's end (HS-D8, the
    first fallback). It has a cleaner lying exit, code 38 at 2.7 cm.
- **HS-D10 Exits and clocks.** `UNVERIFIED` (end codes from the end pose)
  - **Recommended:**
    - Exits go through the ordinary paired-move ending: end posture, `prepareEnd`-style destination check,
      then the end states with their stun or get-up clocks. The end codes come from the nearest end-code
      clip (§3.5):

      | Record | Actor | Receiver |
      |---|---|---|
      | 188 | code 0 → **48** | lying code **24** (`12881`, 20.9 cm; the clip ends mid-settle) → **49** |
      | 190 | code 0 → **48** | lying code **46** (`12520`, 11.3 cm) → **49** |
      | 206 | code 0 → **48** | code **3** (`12562`, 3.3 cm) → **51** doubled over, stun type 2 |

    - End turns are 0, and the location code is 0 (ring).
    - No clock runs in 89/90 except the HS-D8 cap. The lock-up pick timer stops when the lift starts, as for
      any move.
  - *Alternative (188):* receiver code 46, the face-up posture fallback, in place of 24.
- **HS-D11 Effects exactly once.**
  - **Recommended:**
    - The lift's completion applies **no** effects.
    - When the finish completes, the **main record's** effects are applied once through the existing
      paired-move `damage` hook, using the retained lift move:
      - 188: base 15, spirit +5 / −7, head 3, pin 3.
      - 190: base 15, +5 / −7, body 1, pin 1.
      - 206: base 10, +5 / −7, pin 1.
    - KO and bleed run through the same path; both chances are 0 on all three records.
    - The continuation record's own damage (2 / 1 / 0) is **not** applied.
    - A guard flag on the carry makes a second application impossible. An aborted carry (match end or
      reset) applies nothing.
    - A reversed lift applies only its reversal record's effects, as today.
  - *Alternative:* apply the continuation damage once as well (188: 17; 190: 16; 206: 10).
- **HS-D12 Transition protection and input.** `VPG design`
  - **Recommended:**
    - 89 and 90 are committed transitions for their whole length (loop and finish): `inTransition` returns
      true.
    - Both wrestlers' inputs are ignored.
    - The pair stays in `Engaged.Handling`.
    - During the finish the wall solver must not push the pair off the rope or corner it is aimed at. The
      records' `ignores_the_ropes` flag lets the carried body cross the rope plane (the 188 receiver reaches
      37 cm past it).
  - *Alternative:* protect only the finish, and leave the loop attackable (no third party in singles).
- **HS-D13 CPU.**
  - **Recommended:** `certifyLockupSlot` keeps rejecting `0x1800` records in this increment, so certificates
    and replays stay unchanged, as with TS-D5. Lifting the exclusion is a follow-up after the browser gate.
  - *Alternative:* in the same increment, certify a `0x1800` pick when its record has a `CARRIES` entry and
    all six clips are loaded.
- **HS-D14 58/59 and 60/61: defer.**
  - **Recommended:** keep both as `Engaged.Handling` gaps. Neither has an input route, so neither is
    reachable. The packet records the reasons:
    - No record, timing row, selector or engine-animation row names any of `12061`, `12065–12073`.
    - The state rows are Inferred / Unverified.
    - The pairing calibration fails on all four approved controls, by 9–18 cm.
    - The input is in conflict: 58 is "R held" while VPG's R is guard; 60 is "L held" in the export but
      C-Left in the Blueprint.

    The new readings are recorded for a later source trace:
    - 60/61 turns a stuck opponent round into the other corner lock-up: `12071` → `11918` (2.5 cm), `12073`
      → `11914` (2.1 cm).
    - 58/59 pulls the opponent out, ending dazed: `12067`, `12069`.
    - The four states' only setter targets are 81/82.
  - *Alternative A (VPG design, UNVERIFIED):* 60/61 as "turn round in the corner" from a corner lock-up
    option. It would use the sequential pairs `12070/12071` (code 7 → back hold) and `12072/12073` (code 8
    → front hold) at the unverified sweep distance 0.44 m, and end in `11917/11918` or `11913/11914`.
  - *Alternative B (VPG design, UNVERIFIED):* 58/59 on R held near a stuck opponent within 120, using
    `12066/12067` (code 7) or `12068/12069` (code 8). It first needs a decision on guard precedence.

---

## Integration contract (for the TypeScript worker)

Implement HS-D1..HS-D13 as approved; HS-D14 changes no code. Do not change `dist/`. Follow `CLAUDE.md`:
`npx vitest run --maxWorkers=2`, `npm run typecheck`, and
`npx vite build --outDir <tmp> --emptyOutDir`.

### 1. Catalog (from `docs/animations/handling-states-packet/proposed-catalog-manifest.json`)

| File | Change |
|---|---|
| `data/animations/animations.json` | Add the six `new_catalog_entries` (`13479/13480`, `13469/13470`, `13489/13490`; ids `rope-drop-clothesline-part-3[-target]`, `running-knee-strike-part-3[-target]`, `somersault-kick-front-strong-part-3[-target]`; group `moves`). Replace the placement of `13478`, `13468` and `13488` (today `[0, 0, 0.63] / 180`, "inferred from category") with the `proposed_placements`, and give `13480`, `13470` and `13490` the same placements. No `raw` fields. If the schema rejects pathless or unpaired moves, add a narrow named exception for exactly these six files, as Package K did. |
| `data/animations/animation-file-map.json` | Add the six `file_map_additions`. |
| `src/data/combat/animations.ts` | Timing stand-ins for the six files from `unverified_timing_standins` (`length` = samples − 1; end codes per HS-D10; `endTurn` 0), marked `// UNVERIFIED: HANDLING-STATES-SPEC HS-D10`. |
| `tests/catalogs.test.ts` | Extend the expected ids and counts. |

### 2. Data table: `src/data/combat/carries.ts` (new)

```ts
// VPG design + UNVERIFIED measurements: HANDLING-STATES-SPEC HS-D5..HS-D10.
export interface CarryDefinition {
  readonly record: number;                         // main (lift) record: 188 | 190 | 206
  readonly continuationRecord: number;             // master + 1: 189 | 191 | 207
  readonly destination: "ropes" | "corner";        // record flag 0x0800 / 0x1000
  readonly loop: readonly [number, number];        // [actor, receiver] files
  readonly finish: readonly [number, number];
  readonly placement: { readonly translation: Vec3; readonly yaw: number }; // cm, degrees; loop and finish
  readonly triggerCm: number;                      // HS-D7: ray distance to the wall / distance to the corner
  readonly speed: "walk" | "run";                  // HS-D6: runs_there (flag 0x00010000) → "run"
  readonly endCodes: { readonly actor: number; readonly receiver: number }; // HS-D10
}
export const CARRIES: ReadonlyMap<number, CarryDefinition>;   // keyed by main record
export const CARRY_TIMEOUT_UPDATES = 300;                       // HS-D8
```

| record | continuation | destination | loop | finish | placement (cm / °) | triggerCm | speed | endCodes |
|---:|---:|---|---|---|---|---:|---|---|
| 188 | 189 | ropes | 13477/13478 | 13479/13480 | (−25.2, 0, −22.0) / 176.48 | 58.7 | walk | 0 / 24 |
| 190 | 191 | ropes | 13467/13468 | 13469/13470 | (25.8, 0, −58.4) / −176.26 | 123.1 | run | 0 / 46 |
| 206 | 207 | corner | 13487/13488 | 13489/13490 | (−2.2, 0, −161.3) / −170.36 | 217.7 | run | 0 / 3 |

### 3. Lock-up move path: `src/game/combat/grapples.ts`

- Change `GrappleOptions.carry` (line 108) to the shape below. It no longer returns an action:

  ```ts
  readonly carry?: (pair: Engagement, attack: AttackMove) => CarryPlan | "missing" | null;
  ```

  - `null`: not a `0x1800` record.
  - `"missing"`: a `0x1800` record without a `CARRIES` entry, or the owner's moveset lacks the continuation
    slot.
  - `CarryPlan`: the definition plus the resolved continuation `AttackMove`.
- In `prepareMove` (lines 406–445), delete the early `if(carry)return carry;`. The new order is:
  1. lookup, giant substitution (159/161) and outside slot (287): unchanged.
  2. `const plan = this.options.carry?.(pair, move)`. If it returns `"missing"`, call
     `this.missing(pair.actor, "lock-up carry playback", match)` and return null.
  3. `moveResources(pair, selected, move)`. For a carry it must cover the lift, loop and finish pairs (six
     files). `"loading"` keeps the pick latched.
  4. Reversal (`pair.reversal.reversed && move.record.reversible` → `reversedMove`): unchanged. The plan is
     dropped, because the reversal record has no `0x1800`.
  5. Otherwise `this.options.moves.prepare(choice.owner, move.slot, pair.actor, pair.receiver, match, 85, 86,
     pair, "move", null, plan ?? undefined)`.

### 4. Paired moves: `src/game/combat/pairedMoves.ts`

- `prepare(…)` gains an optional last parameter `continuation?: CarryPlan`, stored on the `PairedMove`.
- In `finish()`, before `prepareEnd`: if `move.continuation` is set, do the following and return. It is never
  set on a reversed pick, because step 4 of §3 drops the plan.

  1. Set `move.finished = true`.
  2. Skip `applyEnding`, `damage` and `receiverEnd`.
  3. Hand the pair to `PairedMoveOptions.continueCarry(move, match)` (new, required when `continuation` is
     used).

  The `PairedMove` instance is kept, so its `damage` can be applied later (HS-D11).
- The existing atomic-completion checks still hold: the hook must replace `pair.move` or re-pair the
  engagement into 89/90.

### 5. Carry runtime: `src/game/combat/carries.ts` (new; same pattern as `testOfStrength.ts`)

- **States.** Define 89 (`STATE` name `CARRYING`) and 90 (`CARRIED`), both paired, parent `Engaged.Handling`.
  Remove `[89, 90]` from the gap list in `positionPairs.ts` (lines 83–88); keep `[58, 59]` and `[60, 61]`.
- **`start(move: PairedMove, match)`**, called by `continueCarry`:
  1. Re-pair the engagement as `match.pair("carry", actor, 89, receiver, 90, pair)`.
  2. Re-base the actor's world pelvis horizontally onto the loop's frame 0 (the PK-D5 formula); keep its yaw
     (no `endTurn`).
  3. Place the receiver with `CARRIES.placement`.
  4. Play the loop clips with `loop = true`.
  5. Record `phase = "loop"`, `startedAt` and `effectsApplied = false`.
  6. For 206, choose the target corner (HS-D7).
  7. If the trigger already holds, go straight to the finish (HS-D8).
- **Each update in the loop** (the actor's turn only):
  1. For 206, turn toward the target corner (≤ `turnLimit`).
  2. Advance the actor by `speed × facing`, with speed `toward[level]` or `run[level]`.
  3. Re-place the receiver.
  4. Test the trigger, or the 300-update timeout. On either, start the finish.
- **Finish:**
  1. Re-base the actor as above and place the receiver.
  2. Play the finish clips once.
  3. When both halves complete:
     - apply effects once: `options.damage(liftMove, match)` with the retained lift move, and set
       `effectsApplied`;
     - apply the end codes from `CARRIES.endCodes` through the same `setEndPosture` / `prepareEnd` /
       `receiverEnd` route as `PairedMoves.finish`;
     - release the engagement.
- **Wall handling:** during the loop, the shared wall solver for the pair. During the finish, `"sides"` (as
  for anchored or cross-rope moves), so the pair is not pushed off its target rope or corner.
- **Snapshot:** expose `{ record, phase, updates, triggerDistanceCm }` for tests and the dev tool, like
  `StrengthSnapshot`.
- Mark every measured constant `// UNVERIFIED: HANDLING-STATES-SPEC HS-D5/D7` and every invented rule
  `// VPG design: HANDLING-STATES-SPEC HS-D6/D8/D12`.

### 6. Wiring: `src/ui/combat/strikePreview.ts`

- Replace `carry:` (line 447) with a resolver that returns a `CarryPlan` from `CARRIES` and the owner's
  continuation slot, or `"missing"` / `null`.
- Construct `Carries` next to `TestOfStrength` (line 372) and pass `continueCarry` to the `PairedMoves`
  options.
- Extend the lock-up `moveResources` preflight with the plan's four extra files.
- Leave `outsideSlot` (line 445) unchanged.

### 7. Transition protection: `src/game/combat/transitions.ts`

Add `STATE.CARRYING` and `STATE.CARRIED` to the `return true` cases, with the comment
`// VPG design: HANDLING-STATES-SPEC HS-D12`.

### 8. CPU: `src/ui/combat/matchBootstrap.ts`

No change to `certifyLockupSlot` (line 563; HS-D13). Add a test that asserts a CPU with a carry in slot 35
never picks it.

### 9. Tests

- **`tests/combat/carries.test.ts`** (new, headless):
  - **Data:**
    - `CARRIES` has exactly 188/190/206 with the table values.
    - Every file exists in the catalog.
    - The continuation slots resolve for all 8 playable owners: Andre 30 → 293, Big Boss Man 35 → 297,
      Buh Buh Ray 35 → 296, Cactus Jack 35 → 295, D-Lo 35 → 298, D-Von 35 → 295, Bradshaw 35 → 297,
      Essa Rios 30 → 295.
  - **Flow:**
    - Front lock-up, pick slot 35 (Big Boss Man).
    - The state sequence is 81/82 → 85/86 → 89/90 (loop) → 89/90 (finish) → 48 / 49.
    - "lock-up carry playback" is never reported.
    - The lift → loop pelvis jump is ≤ 5 cm.
  - **Travel:** in the loop the actor moves `toward[level]` per update for 188 and `run[level]` for 190
    and 206. The receiver keeps its placement within 1 cm.
  - **Trigger:**
    - 188 starts its finish when the ray distance falls to ≤ 58.7 cm.
    - 190 at ≤ 123.1 cm.
    - 206 at ≤ 217.7 cm from the chosen corner. At finish sample 15 the 206 receiver is 56.6 ± 5 cm from
      that corner.
  - **Fallbacks:**
    - A lift that ends inside the trigger skips the loop.
    - A loop forced to 300 updates (stub speed 0) starts the finish.
  - **Reversal:**
    - With `pair.reversal.reversed`, 188 swaps at t9 = 14 into `13293/13294`, and 190 and 206 at t9 = 21
      into `13461/13462`.
    - No state 89/90 is ever entered.
    - Only the reversal record's damage applies.
  - **Preflight:** with the finish files unloaded, the pick stays latched (`"loading"`) and no state changes.
    With no continuation slot, the result is the gap before 85/86.
  - **Effects exactly once:**
    - After the finish, the receiver's HP falls by exactly the 188 record's damage.
    - Spirit changes +5 / −7.
    - The `damage` hook is called once.
    - An aborted carry (match reset mid-loop) calls it zero times.
  - **Exits:**
    - 188 / 190: actor 48, receiver 49 (lying codes 24 / 46).
    - 206: receiver 51 with a type-2 stun.
  - **Giant:** 188 against a giant plays the slot-159 fallback; no carry starts.
  - **Floor:** both on the floor → slot 287.
  - **Protection:** `inTransition` is true in 89 and 90.
- **`tests/combat/grapples.test.ts`:** update the ordering test. Preflight and reversal now run before the
  carry, and `prepareMove` no longer short-circuits on `0x1800`.
- **`tests/combat/positionPairs` / state-registry tests:** 58–61 are still gaps, and 89/90 are defined by
  `Carries`.
- **Browser (`tests/browser-combat/strike-counter.spec.ts`, or a new `carry.spec.ts`):**
  - Big Boss Man vs any opponent, in the ring centre.
  - Front lock-up, strong grab, D-pad Up.
  - The match is not interrupted.
  - The live state map shows 89/90, then 48/49.
  - The receiver's HP drops once.
  - If Playwright's expected headless shell is missing, point `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` at the
    cached Chromium.

### 10. Docs (the integrating worker's commit)

- A new `IMPLEMENTATION-DECISIONS.md` section recording HS-D1..HS-D14 as approved.
- The HANDOFF current-state block.
- The state diagram rebuilt: 89/90 live, 58–61 still gaps.
- This spec's status line changed to "integrated".
