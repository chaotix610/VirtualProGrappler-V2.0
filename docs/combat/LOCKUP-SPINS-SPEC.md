# Lock-up spins and dazed spin spec

**Status: integrated, 2026-12-14 (SP-D1..D7 approved as recommended; commit `7803e2e9`, merged `49525476`).** Evidence:
[lock-up spins packet](../animations/lockup-spins-packet.md) (headless Blender
5.0.1, `analysis.json`, three contact sheets).

**Source status.**

- The **dazed-spin trigger** is a confirmed source fact (HFSM-BLUEPRINT §6.1):
  standing **C-Left** with the opponent **dazed (50) within 85** plays
  **`151/152`**, and "he stays dazed".
- What `151/152` play is **not traced**: both handlers are untraced, and no
  clip of the 5,789 starts and ends dazed.
- **No source input selects a lock-up spin.** State 81 accepts no C-Left, and
  no table selects `11929–11940`.
- Every lock-up spin rule below is therefore **VPG design**, as the Test of
  Strength was. The `151/152` animation is a **stand-in**.

## Clips and seams

| Clip pair | Motion | Half-frames | Placement of the receiver file | Seam in (from the hold loop) | Seam out (into the next hold) |
|---|---|---:|---|---|---|
| kind 5 `11929/11930` | `11929` (stance) steps behind `11930` (lock-up reach): front → back | 20 | `[0.154, 0, 0.690]` / −179.5° | 13.0 / 10.7 cm (attacker on `11929`) | 0.85 / 1.99 cm, back hold, same roles |
| kind 6 `11937/11938` (= `11939/11940`) | same motion, `11938` steps behind `11937` | 20 | `[0.224, 0, 0.656]` / −175.2° | 8.4 / 13.3 cm (attacker on `11937`) | 2.41 / 2.49 cm, back hold, roles swap |
| kind 13 `11933/11934` | from the back hold, `11933` turns `11934` round: back → front | 30 | `[0.010, 0, 0.311]` / 2.1° | 4.58 / 4.28 cm | 4.36 / 4.47 cm, front hold, same roles |
| `11935/11936` (uncataloged) | from the back hold, `11936` turns round and takes the front | 26 | `[0.002, 0, 0.297]` / 3.2° | 2.99 / 2.91 cm | 2.94 / 3.10 cm, front hold, roles swap |

- **Seams.** A seam is the world mean joint distance at the boundary.
  - The seams in are one-update pops: the kind 5/6 goer starts unclinched.
  - The seams out are 1–4.5 cm: each spin ends in an approved hold.
- **Reach.** The spins reach 0.53–0.74 m beyond the hold's footprint.
- **Overlap.** Body overlap stays within the clinched-hold baselines.

## Decisions (awaiting approval)

- **SP-D1 Identity, catalog and timing.**
  - **Recommended:**
    - Map `11929/11930`, `11937/11938`, `11933/11934` and `11935/11936`.
    - Give `11935/11936` new catalog entries `unnamed-11935` /
      `unnamed-11936`, with the paths unchanged.
    - Add the four receiver placements above. Kinds 5/6 are `likely` (end
      fit 0.9–2.5 cm); kind 13 and `11935` are `hypothesis` (start/end
      compromise).
    - Add `lockupFallbacks` rows with the played half-frames, `endCode` 0
      and the measured engine end turns.
    - Leave `11939/11940` unmapped, as duplicates of kind 6.
  - **Alternative:** map only the pairs the approved SP-D2/D3/D5 use.
- **SP-D2 Front lock-up spin.**
  - **Recommended: C-Left** in an ordinary standing **front** lock-up (ring
    or floor) spins the **attacker behind** the defender with **kind 5**
    (attacker on `11929`). It ends in a **back lock-up `81/82`** with the
    same attacker.
  - **Reversed:** if the defender holds a won lock-up reversal
    (`pair.reversal.reversed`) when C-Left is picked, **kind 6** plays
    instead. The attacker plays `11937` and the defender `11938`: the
    **defender steps behind** and becomes the back-hold attacker (roles
    swap). The reversal is consumed.
  - **Why C-Left:**
    - It is the only C button with nothing assigned in a front lock-up
      (C-Right is the Test of Strength, TS-D1).
    - No Mercy's standing C-Left is its turn-him-round button: corner
      `60/61`, dazed `151/152`, rollover `54/55`.
    - The labels support the split: kind 5 "actor spins behind", kind 6
      "target spins behind".
  - **Priority:** Run (C-Down) → L → C-Up → C-Right → **C-Left** → A → B.
  - **Cost:** a 10–13 cm pop at the first update, because the clips start
    from an unclinched goer.
  - **Alternatives:**
    - (b) Defender only: no attacker option. Kind 6 plays only when the
      reversed defender presses C-Left during his own pick window.
    - (c) Do not wire front spins.
- **SP-D3 Back lock-up spin.**
  - **Recommended: C-Left** in an ordinary standing **back** lock-up plays
    **kind 13**. The attacker turns the defender round into a **front
    lock-up `81/82`** with the same attacker.
  - **Reversed:** with a won reversal, **`11935/11936`** plays. The defender
    turns out and becomes the front attacker (roles swap).
  - Back C-Down (`127/128`) and C-Up (`129/130`) stay multi-man rules
    (BH-D2). Back C-Left is unassigned in the source.
  - **Alternatives:**
    - (b) Back **C-Right** instead (also unassigned).
    - (c) Kind 13 only, with no reversed variant.
    - (d) Do not wire back spins.
- **SP-D4 After a spin.**
  - **Recommended:** the pair re-enters **`81/82`** as a fresh lock-up:
    - the new hold's loop (`11909/11910` after kinds 5/6, `11905/11906` after
      kind 13 and `11935`);
    - the usual 6 positioning updates;
    - a fresh pick timer;
    - reset reversal flags, so the defender may roll again.
  - **Hold bits:** `back` flips.
    - When the roles **stay**, `strong` and `specialAtGrab` are kept.
    - When the roles **swap**, the new attacker's hold is weak:
      `strong`, `specialAtGrab` and `specialRequested` are all false, giving
      the 150-update clock.
    - Spins may chain (front → back → front).
  - **Alternatives:**
    - (b) Keep the remaining pick timer instead of a fresh one, which limits
      chaining.
    - (c) Allow one spin per lock-up.
- **SP-D5 Dazed spin `151/152` (standing C-Left).**
  - **Trigger (source).** Standing C-Left with the focus opponent:
    - in **state 50**;
    - within **85** (pelvis distance);
    - on the same surface;
    - not engaged and not in a transition.
  - **Order (source):** C-Left tries the corner (`60/61`, not built), then
    **dazed**, then lying (rollover).
  - **Recommended:** build it with the **kind 5 stand-in**.
    - **Roles:** the actor plays `11929` (`151`) and the dazed opponent plays
      `11930` (`152`), placed in front of the actor.
    - **End:** the opponent **returns to 50**. His stun keeps counting
      through the spin and is never restarted, so "he stays dazed" for
      whatever stun is left. The actor goes `48 → 1`, standing behind him.
    - **Why:** this follows the source as far as it is known:
      - `152`'s only setter target is 50;
      - "he stays dazed";
      - a standing C-Left start (the actor's first frame is exactly stance
        0.0 cm).
      - The ordinary back grab (grab from behind → back hold) is the
        follow-up.
    - **Cost:**
      - the opponent's start is ≥ 17.7 cm from dazed (dazed → reach pop);
      - the end returns are 14–16 cm pops (back-hold poses → dazed /
        stance).
    - **Facing:** only when the actor is in front of the opponent (bearing
      within ±90° of his facing). Otherwise C-Left falls through.
  - **Alternatives:**
    - (b) Same clip, but end in a **back lock-up `81/82`** with the actor
      as attacker. The end seams are ≤ 2 cm and it uses `151`'s generic
      `81 82` setter targets, but the opponent leaves 50.
    - (c) **Defer `151/152`** until its animation is traced. C-Left on a
      dazed opponent stays ignored.
  - **Open question for the user:** in No Mercy, what does C-Left on a
    dazed opponent look like? Does he stay dazed facing away, or does it end
    in a hold?
- **SP-D6 Eligibility and walls.**
  - **Holds:** ordinary ring and floor holds only. Corner, rope-lean
    (`hold.turnbuckle`) and apron holds ignore C-Left, as now.
  - **Ring:** before frame 0, the pair is shifted inward with
    `clampLockupTravel` over every sampled joint of both halves at the spin
    placement. This is how `reversals.ts` fits the grab counter.
  - **Floor:** the press is ignored (falls through to A/B) when any sampled
    joint would come within `BODY_RADIUS` of a ringside wall.
  - The same checks apply to the dazed spin.
  - **Alternative:** ring only.
- **SP-D7 CPU and engine.**
  - **CPU (recommended):** the CPU does not start spins in this increment,
    so certificates and replays stay unchanged (as TS-D5).
    - **Alternative:** certify C-Left at the same low weight as the other
      lock-up options.
  - **States:**
    - New VPG states **`1006/1007`** (`LOCKUP_SPIN_ACTOR/RECEIVER`) under
      `Engaged.LockUpOptions`, for all four lock-up spins.
    - The dazed spin uses source ids **`151/152`** under `Engaged.Handling`.
    - All four are transitions under TP: inputs are ignored and no grab,
      strike or reversal targets them.
  - **Docs:** the state diagram is rebuilt, with `1006/1007` marked VPG
    design and `151/152` marked stand-in.

## Integration contract (for the TypeScript worker, after approval)

Every rule below is marked in code with
`// VPG design: LOCKUP-SPINS-SPEC SP-Dn.` The contract assumes the recommended
choices. A different approved alternative changes only the rows it names.

### Data

1. **`data/animations/animations.json`**
   - **Existing entries.** Set `role` and the `pair` links on
     `lock-up-actor-kind-5`/`lock-up-target-kind-5`,
     `lock-up-actor-kind-6`/`lock-up-target-kind-6` and
     `lock-up-actor-kind-13`/`lock-up-target-kind-13`. Copy the
     `lock-up-actor-kind-3`/`-target-kind-3` shape.
   - **New entries.** Add `unnamed-11935` (role `actor`) and
     `unnamed-11936` (role `target`):
     - path `unidentified/unnamed/unnamed-1193x.glb`, group `shared`,
       directory `unidentified/unnamed`;
     - keyframes 14, played half-frames 26, samples 27, duration 0.8667;
     - shared by all wrestlers;
     - names "Lock-up spin, back to front, turn-out (actor)" / "(target)".
   - **Receiver placements:**

     | Entry | `translation_m` | `yaw_degrees` | `rotation_xyzw` | `status` |
     |---|---|---:|---|---|
     | `lock-up-target-kind-5` | `[0.154, 0, 0.69]` | −179.5 | `[0, -0.9999904807, 0, 0.0043633093]` | `likely` |
     | `lock-up-target-kind-6` | `[0.224, 0, 0.656]` | −175.2 | `[0, -0.9991228301, 0, 0.0418756537]` | `likely` |
     | `lock-up-target-kind-13` | `[0.01, 0, 0.311]` | 2.1 | `[0, 0.0183249314, 0, 0.9998320843]` | `hypothesis` |
     | `unnamed-11936` | `[0.002, 0, 0.297]` | 3.2 | `[0, 0.0279216387, 0, 0.999610115]` | `hypothesis` |

   - `lock-up-11939`/`lock-up-11940` stay unchanged.
2. **`data/animations/animation-file-map.json`.** Add these entries in file
   order: `11929 lock-up-actor-kind-5`, `11930 lock-up-target-kind-5`,
   `11933 lock-up-actor-kind-13`, `11934 lock-up-target-kind-13`,
   `11935 unnamed-11935`, `11936 unnamed-11936`, `11937 lock-up-actor-kind-6`,
   `11938 lock-up-target-kind-6`.
3. **`data/schemas/animations.schema.json`.** Change it only if a test
   rejects the new entries; no new field is needed.

### Source

4. **`src/data/combat/animations.ts`, `lockupFallbacks`** (SP-D1):

   ```ts
   // VPG design: LOCKUP-SPINS-SPEC SP-D1. Played half-frame clocks and measured engine end turns.
   [11929,{length:20,endCode:0,endTurn:109.5}],[11930,{length:20,endCode:0,endTurn:-70.5}],
   [11937,{length:20,endCode:0,endTurn:-70.0}],[11938,{length:20,endCode:0,endTurn:104.0}],
   [11933,{length:30,endCode:0,endTurn:-0.3}],[11934,{length:30,endCode:0,endTurn:-178.6}],
   [11935,{length:26,endCode:0,endTurn:0.5}],[11936,{length:26,endCode:0,endTurn:-179.9}],
   ```

5. **`src/game/combat/types.ts`.** Add `LOCKUP_SPIN_ACTOR: 1006,
   LOCKUP_SPIN_RECEIVER: 1007` (SP-D7) and `DAZED_SPIN_ACTOR: 151,
   DAZED_SPIN_RECEIVER: 152` to `STATE`.
6. **`src/game/combat/stateRegistry.ts`.** Add `1006/1007` to `VPG_STATES`.
   `151/152` are already allocatable.
7. **`src/game/combat/transitions.ts`, `inTransition`.** Return true for
   `1006`, `1007`, `151` and `152`.
8. **`src/game/combat/grappleRules.ts`.**
   - `lockupOptionAvailable` (SP-D2/D3/D6). Insert before the `hold.back`
     early return:

     ```ts
     if (button === BUTTON.C_LEFT) return !hold.turnbuckle && !hold.attackerOnApron && !hold.defenderOnApron
       && context.spinFits !== false;
     ```

     Add `spinFits?: boolean` to `LockupOptionContext`. Live picks pass the
     SP-D6 floor check; pure projections may omit it.
   - `projectLockupPick`. After the C-Right branch and before the A/B move:

     ```ts
     if ((recent & BUTTON.C_LEFT) && lockupOptionAvailable(hold, BUTTON.C_LEFT, input)) {
       return {kind:"option",button:BUTTON.C_LEFT,actorState:STATE.LOCKUP_SPIN_ACTOR,
         receiverState:STATE.LOCKUP_SPIN_RECEIVER,specialRequested};
     }
     ```

     Update the priority comment to Run/L/C-Up/C-Right/C-Left/A/B.
9. **New `src/game/combat/lockupSpins.ts`, class `LockupSpins`.** Shaped like
   `TestOfStrength`.
   - **Variants.** The attacker always plays the first file.

     | Variant | Hold | Reversed | Files | Roles after |
     |---|---|---|---|---|
     | front | front | no | `[11929, 11930]` | kept |
     | front reversed | front | yes | `[11937, 11938]` | swap |
     | back | back | no | `[11933, 11934]` | kept |
     | back reversed | back | yes | `[11935, 11936]` | swap |
     | dazed | standing | — | `[11929, 11930]` | — |

   - **`files`.** All eight files, for `preflightOption`.
   - **States.** Defines `1006/1007` (parent `Engaged.LockUpOptions`) and
     `151/152` (parent `Engaged.Handling`). Each `update` advances the
     non-looping, root-motion players as `TestOfStrength.update` does.
   - **`start(pair, match)`** (lock-up):
     - Read `pair.hold.back` and `pair.reversal.reversed`. If reversed,
       set `reversed=false` and `swapDone=true`.
     - Place the receiver at `actor + rotate(placement.translation,
       actor.yaw)`, facing `actor.yaw + placement.yaw`. Keep the old pelvis
       midpoint with one shared translation (the TS-D2 pattern), then apply
       the SP-D6 wall shift.
     - Call `match.pair("option", actor, 1006, receiver, 1007, pair)` and
       set `pair.move = null`.
   - **`startDazed(actor, target, match)`:**
     - Same placement, from the actor's spot.
     - Call `match.pair("handling", actor, 151, target, 152)`.
     - The target's stun timer is untouched.
   - **End of a lock-up spin.** When both players are done:
     - Each body turns by its clip's `endTurn`.
     - The new attacker is the old receiver on a swap variant.
     - Re-enter through `grapples.prepareLockup(newActor, newReceiver,
       hold, match, pair)()`, with `hold = {...pair.hold, back: !back}` and
       the SP-D4 bits.
     - Before positioning starts, rebase each body so its new loop's
       frame-0 pelvis lands on the spin's last pelvis (`body.rebasePelvis`).
     - If `prepareLockup` returns null, report `missing("lock-up spin
       re-entry")`.
   - **End of the dazed spin.** The target goes to `50` (`setState`, no stun
     restart). The actor goes to `48`, with the stance rebase used by back
     releases (`rebaseStance`).
10. **`src/ui/combat/strikePreview.ts`.**
    - Construct `this.lockupSpins` next to `testOfStrength`, with `states`,
      `clips`, `placement`, `geometry` and `grapples`.
    - Extend the `option` dispatch:

      ```ts
      option:(pair,pick,match)=>pick.button===BUTTON.C_RIGHT ? /* TS */
        : pick.button===BUTTON.C_LEFT
          ? ()=>this.preflightOption(pair,this.lockupSpins.files,"lock-up spin animation") ?? this.lockupSpins.start(pair,match)
          : this.positionPairs.lockupOption(pair,pick.button,match),
      ```

    - Pass `spinFits` into `lockupPick` for floor holds (SP-D6).
11. **`src/game/combat/strikeInput.ts`, `standing`.** Change the C-Left line
    so the dazed spin is tried before the rollover:
    `if(w.pad.pressed&BUTTON.C_LEFT && (this.handling?.dazedSpin?.(w,match) || this.mat?.rollover?.(w,match)))return true;`.
    `dazedSpin` checks the SP-D5 trigger, facing and SP-D6 fit. It returns
    false (falls through) otherwise.
12. **CPU (SP-D7).**
    - `cpu/actions.ts` certifies no C-Left lock-up pick and no dazed-spin
      action.
    - `cpu/perception.ts` treats `1006/1007/151/152` as transitions (no
      action).
    - Certificates and replay fixtures stay byte-identical.
13. **Docs.** Rebuild `docs/combat/state-diagram.html` with
    `docs/combat/state-diagram/run_all.sh`. The coordinator updates
    HANDOFF and the decision log.

### Unit tests

- **`tests/combat/grappleRules.test.ts`:**
  - C-Left is available in a front and a back hold (ring and floor).
  - It is ignored in corner, rope-lean and apron holds, and when
    `spinFits === false`.
  - `projectLockupPick` returns `{kind:"option", button:C_LEFT,
    actorState:1006, receiverState:1007}`.
  - C-Right still wins over C-Left; C-Left wins over A/B.
- **New `tests/combat/lockupSpins.test.ts`** (CombatSandbox, as
  `testOfStrength.test.ts`):
  - **Front:** C-Left gives `[1006,1007]` with `[11929,11930]` for 20
    updates, then `[81,82]` with `[11909,11910]`, `hold.back === true` and
    the same attacker.
  - **Front reversed** (`pair.reversal.reversed = true`): `[11937,11938]`,
    then `[81,82]` with the old defender as actor, `hold.back`, `strong ===
    false`, and `reversal.reversed === false`.
  - **Back:** `[11933,11934]` for 30 updates, then `[81,82]` with
    `[11905,11906]` and `hold.back === false`.
  - **Back reversed:** `[11935,11936]` for 26 updates, then front, roles
    swapped.
  - **Boundary:** no pelvis moves more than 3 cm between the last spin update
    and the first hold update.
  - **Placement:** after the 6 positioning updates, the receiver is at the
    approved hold placement (`[0,0,0.70]/0` back, `[0,0,0.74]/180` front).
  - **Fresh hold:** a fresh pick timer (`lockupPickDuration`).
  - **Transition:** during `1006/1007`, `inTransition` is true and defender
    presses roll nothing.
  - **Walls:** a pair 20 cm from the ropes is shifted inward so that no
    sampled joint crosses them.
  - **Dazed:** standing C-Left against a state-50 opponent within 85 in front
    gives `[151,152]` with `[11929,11930]`.
    - Afterwards: opponent back in `50` without a stun restart (remaining
      stun ≤ its value at the press), actor `48 → 1`.
    - It does nothing at distance 86, behind the opponent, or with the
      opponent in state 1.
    - C-Left with a lying opponent still rolls over (`54/55`).
- **Transitions** (next to the TS-D6 cases in
  `tests/combat/testOfStrength.test.ts`): `inTransition` is true for
  `1006/1007/151/152`.
- **`tests/combat/cpuPolicy.test.ts` / `cpuIntegration.test.ts`:** no legal
  action presses C-Left in `81`, and none targets a dazed spin. Existing
  certificates are unchanged.
- **`tests/combat/catalog.test.ts`, `tests/catalogs.test.ts`:** the eight
  files resolve, placements and fallbacks load, and `11939/11940` stay
  unmapped.

### Browser test (`tests/browser-combat/strike-counter.spec.ts`)

Model it on the Test of Strength case (about line 832):

1. Two players, P2 idle. Walk in, then `Enter` → `[81,82]` with
   `[11905,11906]`.
2. `tap("KeyJ")` (default C-Left), `step` → `[1006,1007]` with
   `[11929,11930]`.
3. `combatUpdates(26)` → `[81,82]` with `[11909,11910]`, phase `picking`.
4. `tap("KeyJ")` → `[1006,1007]` with `[11933,11934]`.
5. `combatUpdates(36)` → `[81,82]` with `[11905,11906]`.
6. No "Preview paused" text; `checkRuntime()`.

A second case sets P2 to state 50 through the dev hooks, as the mid-rope test
sets state 23. `KeyJ` → `[151,152]` with `[11929,11930]` → P2 back in `50`,
P1 `48 → 1`.

### Gate

```sh
npx vitest run --maxWorkers=2
npm run typecheck
npx vite build --outDir <temporary dir> --emptyOutDir
npm run test:browser          # production Chromium suite (rebuilds tracked dist/)
npm run test:browser:combat   # development combat Chromium suite
```

- **Browser runs** need `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` set to the
  installed Chromium.
- **`dist/`:** restore the tracked copy after `npm run test:browser`. The
  coordinator runs the browser suites if the worker cannot.

## Open questions

1. **SP-D5:** what C-Left on a dazed opponent looks like in No Mercy.
2. **SP-D2:** is a 10–13 cm one-update pop at the start of a front spin
   acceptable? If not, only the reversed variant (b) or no front spin (c)
   remains: no clip starts from a clinched front hold.
3. **SP-D4:** should spins chain freely, or once per lock-up?
4. **Carried forward:** `12071/12073` (cornered receiver turned front ↔
   back) for corner C-Left `60/61`, and `12067/12069` for `58/59`. Both go
   to the handling-states packet.
