# Dazed counters (50/51/53) and the state-104 roll-away dodge spec

**Status: approved and integrated, 2026-12-16 (`DC-D1..DC-D10`; merged `74911b24`, [decision log §51](IMPLEMENTATION-DECISIONS.md#51-item-3-batch-2-combat-slices-integrated-dazed-counters-505153--104-state-153-roll-away-stage-a-and-kick-catch-clips-105106--100101--2026-12-16)).** Evidence:
[dazed-counter packet](../animations/dazed-counter-packet.md) (headless Blender 5.0.1, the 5,789-GLB scan,
`analysis.json`, five contact sheets). Section numbers below (§n) refer to that packet.

**Source status.**

- **Confirmed:** the input rule and roll types (REVERSALS §7.2: held R/L/A pressed under 3 updates ago; types
  12 = per-wrestler counter 120 → 100 … 0 → 666, 13 = 700, 14 = 500, 15 = 600), the behind-strike roll-away into
  **104** (REVERSALS §6: 28 updates, about 1.9 m, about 150°, back to stance), the companion exclusion
  (REVERSALS §2.7), the strike-connect order (MOVE-SYSTEM §10.2: the dazed check runs first), the grab rows
  (HFSM-BLUEPRINT §5.2: L + won roll → 108/109; fresh A while dazed → role-swapped lock-up) and the engine row of
  **11887 "Roll #1"** (28 updates, end 2 → 48, 1704 units, "state 104 roll-away dodge").
- **Not traced:** what a success plays besides those three rows, which of types 12/13 state 50 uses when, the
  type-12 counter, whether the A swap rolls, the 104 handler (`0x800e9f90`), and the per-state button notes in
  `nm-player-states.csv` (53: "R pressed <3 → counter roll 14").
- **VPG today:** `grabResponse` checks only L/A press age (no held test, no R, no roll) and reports the
  `"dazed counter"` gap because `StrikePreview` passes no hook; strikes have no dazed branch; 104 and 11887 are
  unregistered; the CPU `dazedRoll` certificate is `false` everywhere.

Every rule below that the sources do not fix is **VPG design** and is marked so.

## Clips and seams

| Use | Clip | Timing | Travel | Seam in | Seam out |
|---|---|---|---|---|---|
| 104 roll-away | **11887** `unidentified/named-by-similarity/roll-11887.glb` (unmapped today) | engine CSV: 28 updates, end 2 → 48, endTurn **−149.765625°** | 2.19 m at +31.9° (left of forward); pelvis 0.80 → 0.22 → 0.66 m | 21–47 cm (median 25–32 cm by source) | 46 cm into 12519 (48), the same as state 6's Roll today (43 cm) |
| L on a grab | 11858/11859 (108/109, shipped) | shipped | — | 13–25 cm median (dazed → 11858/11878) | shipped |
| A on a grab | 11905/11906 (81/82, shipped) | shipped | — | 18–29 cm median (dazed → 11905/11906) | shipped |

- **11887 ≠ 15320.** 11887 is the slot-208 Roll 15320 turned **+9.96°** (0.83 cm residual), which is why its
  end turn is −149.8° instead of −160° (§2).
- **No other clip** in the 5,789 GLBs is a dazed counter, roll-away or dazed grab escape (§2).
- **Walls.** 64 % of in-ring and 67 % of floor starts are pushed by the wall pass; the body slides along the
  ropes/skirt/barricade/steps, with 17–25 cm of mesh past the wall line while pressed (§5).
- **Floor dip.** The mesh dips 10 cm under the surface mid-roll, as 15320 does (§3).

## Decisions (awaiting approval)

- **DC-D1 Identity, catalog and timing of 11887.**
  - **Recommended:** catalog 11887 as **`roll-away-dodge-11887`** with its path unchanged and map
    `{file: 11887, clipId: "roll-away-dodge-11887"}`. Timing comes from the existing engine-CSV row (no
    fallback row, no move-timing row). State 104 always plays 11887.
  - **Alternatives:** (b) play the slot-208 move (15320 Roll / 15321 Cartwheel) — rejected: a different file, a
    10° different path and −160°/−199.7° turns, and slot 208 is per-wrestler; (c) leave 104 unregistered and keep
    the ordinary reaction — rejected: REVERSALS §6 is confirmed.
- **DC-D2 Input rule.**
  - **Recommended:** a button **b** counts when `pad.pressAge(b) < 3 && (pad.down & b) !== 0`, for b in R, L, A,
    read from the target's pad at the contact (REVERSALS §7.2). It replaces today's L/A press-age test.
  - **Alternatives:** (b) keep press age only (today) — rejected, §7.2 says "still held"; (c) per-state buttons
    from `nm-player-states.csv` (50: R/L/A, 51: unstated, 53: R only) — kept as an open question.
- **DC-D3 Chance.**
  - **Recommended:** one `match.rng.roll(P)` per qualifying contact, P by the target's state: **50 → type 13
    (700)**, **51 → type 15 (600)**, **53 → type 14 (500)**. No Special!, Spirit or health term. A companion
    target, or a contact with no qualifying button, draws nothing.
    `// UNVERIFIED: DAZED-COUNTER-SPEC DC-D3.` Type 12 stays unimplemented: its per-wrestler counter is untraced.
  - **Alternatives:** (b) 50 uses type 12 with the counter fixed at 0 (P = 666); (c) 50 draws both 12 and 13.
- **DC-D4 Grab outcomes** (target 50/51/53, the grab reaches `Reversals.grabResponse`).
  - **Recommended** (VPG design where marked):
    1. **L** qualifies and the 108/109 plan exists (`grabCounter` returns a plan and `canStartGrabCounter`
       accepts it): roll. Success → **108/109** with the target as actor, exactly as the 107 path
       (`startGrabCounter(target, grabber, plan)`).
    2. Otherwise **A** qualifies: roll. Success → **role-swapped lock-up**: `grapples.prepareLockup(target,
       grabber, hold)` with `swapped: true`, `strong: false`, `specialAtGrab` = the target's Special! at the
       contact, the other bits as the simultaneous-grab branch builds them.
       `// UNVERIFIED: DAZED-COUNTER-SPEC DC-D4.`
    3. **R alone**, a failed roll or a companion: return `false`, so the ordinary lock-up proceeds.
    4. One draw at most per contact (L wins when both L and A qualify). The `"dazed counter"` gap is no longer
       reported from this branch.
  - **Alternatives:** (b) A swaps without a roll (HFSM §5.2 read literally); (c) a failed roll still blocks the
    grab.
- **DC-D5 Strike outcomes** (target 50/51/53 struck by an ordinary or linked strike).
  - **Recommended:**
    - **From behind** (`hitFromBehind`, as `contact` computes it) with R, L or A qualifying and a won roll →
      **state 104**. The strike **misses**: no reaction, no damage, no hit-count change, no Spirit change; the
      attacker's strike plays on as connected (it cannot hit again).
      `// UNVERIFIED: DAZED-COUNTER-SPEC DC-D5` for the miss bookkeeping.
    - **From the front:** no dazed check and **no draw**; the ordinary reaction (REVERSALS traces nothing
      there).
    - A lost roll from behind: the ordinary reaction.
  - **Alternatives:** (b) front success plays the 12105 crouch dodge — rejected: 12105 is the guard's
    strike-counter dodge (joint-identical to 12 counter clips) with no source link to 50/51/53; (c) front success
    also rolls away into 104.
- **DC-D6 Reach.**
  - **Recommended:** no change to who can be struck or grabbed. `INITIAL_STRIKE_TARGET_STATES` keeps 53 and not
    50/51, so the roll-away comes from 53 and from linked strikes on 50/51; grabs keep reaching 50/51/53. The
    dazed spin (LOCKUP-SPINS-SPEC SP-D5) does not consult the dazed counter. A target whose location is not ring
    or floor (apron, steps, turnbuckle) gets no roll-away.
    `// VPG design: DAZED-COUNTER-SPEC DC-D6.`
  - **Alternative:** add 50/51 to the strike target set (MOVE-SYSTEM §10.2 suggests they can be struck). That
    changes every match where a CPU strikes a dazed opponent and needs its own decision and re-baseline.
- **DC-D7 State 104 playback.**
  - **Recommended:**
    - Registered by `Reversals` as `STATE.ROLL_AWAY = 104`, name "roll-away dodge", parent **`Reacting`**
      (HFSM §4).
    - Entry keeps the target's **position and body yaw** (no rebase, no re-aim) and plays 11887 with root
      motion. With a striker behind, the roll goes away from him, 31.9° to the roller's left, and ends facing back
      along the path within 1.7° (§3).
    - Each update advances like state 6 (`advanceSolo`) and runs `afterUpdate` (physics). When the clip is
      done: `yaw += endTurn`, `loc.applyCode(locationCode ?? 0)`, `setEndPosture(2)`, `setState(endState(2))` = 48.
    - Entering 104 clears the target's stun timer, as a lock-up entry from a stun already does
      (`clearStun`). `// VPG design: DAZED-COUNTER-SPEC DC-D7.`
    - 104 is a protected transition (`inTransition`): no grabs, dives or strikes start against it.
  - **Alternatives:** (b) re-aim the yaw −31.9° so the roll goes straight ahead; (c) aim directly away from
    the striker's bearing. Neither has a source and neither improves the seams (§4.1).
- **DC-D8 Boundaries.**
  - **Recommended:** the standard wall pass, as state 6 Roll uses today: minimum wall-sphere radius 0 during 104,
    ring rope walls in the ring, floor walls and posts on the floor. No clamp, no cancel, no pre-check.
  - **Alternatives:** (b) stop the root motion at the first wall contact; (c) refuse the roll-away (ordinary
    reaction) when a pre-simulated path would be pushed more than a threshold. Both add rules no source has.
- **DC-D9 CPU.**
  - **Recommended:** no CPU change in this package. `dazedCounterSupported` stays unset, `dazedRoll` stays
    `false`, and the 110 M10-08 replays and 529 certificates must stay byte-identical.
  - **Future enabling** (its own decision, with a re-baseline): pass `dazedCounterSupported` from the hosts once
    the runtime ships; change `counter:dazed` to `gesture("hold", BUTTON.L, { samples: 3 })`, because a one-sample
    tap is held only on its press update; add 53 to the leaves the action serves.
  - **Alternative:** enable it now and re-baseline every replay.
- **DC-D10 Seams.**
  - **Recommended:** accept the 21–47 cm entry pop and the 46 cm exit pop, as state 6 does today; no blend, no
    new clip, no placement.
  - **Alternative:** a renderer cross-fade for 104 entry/exit, as a separate presentation task.

## Integration contract (for the TypeScript worker, after approval)

The contract assumes the recommended choices. A different approved alternative changes only the rows it names.
Mark each rule in code with `// UNVERIFIED: DAZED-COUNTER-SPEC DC-Dn.` or `// VPG design: DAZED-COUNTER-SPEC
DC-Dn.` as the decision says.

### Data

1. **`data/animations/animations.json`** — add, beside the other `unidentified/named-by-similarity` entries:

   ```json
   {"id": "roll-away-dodge-11887", "path": "unidentified/named-by-similarity/roll-11887.glb",
    "filename": "roll-11887.glb", "name": "Roll #1 (roll-away dodge)", "group": "shared",
    "directory": "unidentified/named-by-similarity", "role": null, "keyframes": 15,
    "played_half_frames": 28, "samples": 29, "duration_seconds": 0.9333,
    "shared_by_all_wrestlers": true,
    "notes": ["UNVERIFIED: dazed-counter-packet DC-D1. Engine CSV 11887 'Roll #1' (state 104 roll-away dodge); the slot-208 Roll 15320 turned +10 deg."]}
   ```

2. **`data/animations/animation-file-map.json`** — add `{"file": 11887, "clipId": "roll-away-dodge-11887"}` in
   file order.
3. No schema, timing-CSV or fallback change: `clipDefinition(11887)` must return length 28, end code 2, end turn
   −149.765625, `timingSource: "engine-csv"`.

### Source

1. **`src/game/combat/types.ts`** — add `ROLL_AWAY: 104` to `STATE`.
2. **`src/game/combat/reversalRules.ts`** — add:
   - `DAZED_COUNTER_CHANCE = { 50: 700, 51: 600, 53: 500 } as const` and
     `dazedCounterChance(state: 50 | 51 | 53): number` (DC-D3);
   - `dazedButton(pad: InputWords, button: number): boolean` =
     `pad.pressAge(button) < 3 && (pad.down & button) !== 0` (DC-D2).
3. **`src/game/combat/reversals.ts`**
   - **Options:** remove `dazedCounter`. Add `dazedCounterStart?: (target: Wrestler, match: Match) => void`
     (called once on any DC-D4/D5 success, before the outcome starts; StrikePreview clears the stun there).
   - **`grabResponse`:** replace the 50/51/53 branch (lines 387–395) with DC-D4: companion → `false`; L
     qualifies and the plan is startable → roll `dazedCounterChance(state)`, success → `startGrabCounter(target,
     grabber, plan, match)`; else A qualifies → roll, success → `grapples.prepareLockup(target, grabber,
     swappedHold, match)` (return `null` only if `prepareLockup` returns null, as the simultaneous branch does);
     anything else → `false`. Keep it before the simultaneous-grab branch.
   - **New `dazedStrike(attacker: Wrestler, target: Wrestler, behind: boolean, match: Match): boolean`:**
     returns `true` only when it started 104. Order: `target.state` in 50/51/53 → `behind` → target location
     ring or floor → not companion → any of R/L/A qualifies → `match.rng.roll(dazedCounterChance(state))` →
     `dazedCounterStart`, `rollAways.add(target)`, `match.setState(target, STATE.ROLL_AWAY)`. No draw before the
     button test.
   - **Define state 104** in the constructor, next to state 6:
     `{ id: STATE.ROLL_AWAY, name: "roll-away dodge", parent: "Reacting", enter: plays
     `new AnimationPlayer(options.clips.get(11887), false, true)`, `w.frame = 0` (throws if not entered through
     `dazedStrike`), update: `updateRollAway` then `afterUpdate`, exit: clears the bookkeeping and the gap }`.
     Entering does not advance the clip in the same call (as `reactions.receive`).
   - **`updateRollAway`:** a copy of `updateEvade` without `evadeComplete`: `once`, `advanceSolo`, and on done
     `yaw += endTurn`, `applyCode`, `setEndPosture(endCode)`, `setState(endState(endCode))`.
   - **`pending(w)`** keeps reporting nothing for 104 (no gap source).
   - Delete the `"dazed counter"` member of `ReversalGap` if nothing else reports it.
4. **`src/game/combat/strikes.ts`**
   - `StrikeOptions`: add `dazedStrike?: (attacker: Wrestler, target: Wrestler, behind: boolean, match: Match) =>
     boolean`.
   - `contact()`: after the 76/77 block and before the final `reactions.receive`, add
     `if ((target.state === 50 || target.state === 51 || target.state === 53) &&
     this.options.dazedStrike?.(w, target, behind, match)) return;`.
5. **`src/game/combat/strikeCombat.ts`** — pass a new optional `dazedStrike` option through to `Strikes`.
6. **`src/ui/combat/strikePreview.ts`**
   - `StrikeCombat` options (line 262): `dazedStrike: (a, t, behind, m) => this.reversals.dazedStrike(a, t,
     behind, m)` (the closure reads `this.reversals` at call time; it is constructed later).
   - `Reversals` options (line 348): `dazedCounterStart: w => this.timers.clearStun(w)`; drop nothing else.
   - The debug state names/HUD pick up 104 from the registry; no `stunPlayback`/`recoveryPlayback` change.
7. **`src/game/combat/transitions.ts`** — add `case STATE.ROLL_AWAY:` to the always-protected list.
8. **CPU (DC-D9)** — no change to `cpu/actions.ts`, `cpu/policy.ts` or `matchBootstrap.ts`.
   `cpu/perception.ts` treats 104 as a transition if it lists leaves explicitly.
9. **Docs** — the coordinator updates HANDOFF, `IMPLEMENTATION-DECISIONS.md` and REVERSALS §7.2/§9 after
   approval; rebuild `docs/combat/state-diagram.html` with its `run_all.sh` if 104 is drawn there.

### Unit tests

- **`tests/combat/catalog.test.ts` / `tests/catalogs.test.ts`:** 11887 resolves to `roll-away-dodge-11887`;
  `clipDefinition(11887)` = `{ length: 28, endCode: 2, endTurn: −149.765625, playedHalfFrames: 28,
  timingSource: "engine-csv" }`. Adjust any catalog-count assertion by one.
- **New `tests/combat/dazedCounter.test.ts`** (CombatSandbox / `StrikePreview`, as `strikeCounters.test.ts`):
  - **Rules:** `dazedCounterChance` = 700/600/500; `dazedButton` true for press age 0–2 while held, false at
    age 3, after release, and for B.
  - **Grab, L:** target 50 holds a fresh L; `vi.spyOn(match.rng, "roll")` returns true → called once with 700;
    pair 108/109, target is the actor (11858), grabber 11859. Returning false → ordinary 81/82, grabber actor.
  - **Grab, A:** target 51 with fresh A, roll true (600) → 81/82 with the **target as actor**, `hold.swapped`,
    `strong === false`.
  - **Grab, no draw:** R only, a released L, or a companion target → ordinary lock-up and `roll` not called
    (`match.rng.stateHex` unchanged).
  - **Strike from behind:** target 53 facing away, fresh R held, roll true (500) → target 104 on 11887; health,
    `strikeHitCount`, Spirit unchanged; `inTransition(target)`; the attacker's instance stays connected and cannot
    hit again.
  - **Strike from the front, or no button:** ordinary reaction and `roll` not called.
  - **Playback, ring centre** (target alone at (0, 0) yaw 0, nothing within 66 cm): after 28 updates of 104 the
    position is **(116.0, 186.0) cm ± 1** and the yaw **−149.765625°** (mod 360); the next update is 48 and then
    1. The stun timer is 0 from the 104 entry.
  - **Playback, ropes** (start (0, 130) yaw 0): no joint ever has z > 230; the roll ends at **(116.0, 210.4) cm ±
    2** (the packet's wall-pass replica, set-up R2). A larger difference means the replica and the runtime pass
    disagree: report it rather than widen the tolerance.
  - **Transitions:** `inTransition` is true in 104; `strikeCandidates` and `frontLockup` skip a 104 target.
- **`tests/combat/reversals.test.ts`:** remove or rewrite any expectation of the `"dazed counter"` gap.
- **`tests/combat/cpuIntegration.test.ts` / `cpuPolicy.test.ts`:** unchanged, including
  `expect(directedCert.defense.dazedRoll).toBe(false)`; the 110 M10-08 replays and 529 certificates pass
  byte-identically. A replay difference is a contract failure: report the tick and the input, do not
  re-baseline.

### Browser test (`tests/browser-combat/strike-counter.spec.ts`)

Model it on the dazed-spin case ("real standing C-Left spins a dazed opponent", about line 907):

1. Two players. P2 on a mocked gamepad, as `multiplayer-input.spec.ts` (`gamepadInput`), so P2's R is a real
   pad input.
2. Through the dev hooks place P1 behind P2 (P2 facing away), within strike range, set P2 to 53 and refresh.
3. Hold P2's R on the gamepad, then P1 taps its strike (B) key. Choose the reset seed/tick so the 500 roll succeeds
   and record `match.rng.stateHex` before and after (one draw).
4. Assert P2 is in **104** with clip **11887**, P2's health unchanged, then after 28 updates **48** and then
   **1**, with the pelvis about 2.2 m from its start.
5. A second strike with R released gives the ordinary reaction and no extra draw.
6. No "Preview paused" text; `checkRuntime()`.

### Gate

```sh
npx vitest run --maxWorkers=2
npm run typecheck
npx vite build --outDir <temporary dir> --emptyOutDir
npm run test:browser:combat   # development combat Chromium suite
```

- **Browser runs** need `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` set to the installed Chromium.
- Do not run `npm run test:browser` or `npm run build` (both write the tracked `dist/`); the coordinator runs the
  production suite if needed.

## Open questions

1. **DC-D3:** when does state 50 roll type 12 instead of 13, and what is type 12's per-wrestler counter?
2. **DC-D2:** do 51 and 53 accept only some buttons (`nm-player-states.csv` lists R alone for 53)?
3. **DC-D4:** does the dazed A role swap roll (REVERSALS §7.2) or not (HFSM §5.2 row)? What does R do on a grab?
4. **DC-D5:** what does a dazed counter do against a strike from the front?
5. **DC-D6:** should ordinary strikes reach 50/51 (MOVE-SYSTEM §10.2) — a separate parity-breaking change?
6. **DC-D8:** is the rope slide (64 % of ring starts pushed, mesh up to 25 cm past the rope line) acceptable, as
   it is for the shipped state-6 Roll?
7. **Carried forward:** state 153 (lying roll-away, MATREC-D8) is a different state; 11887 is not its clip and
   this spec does not cover it.
