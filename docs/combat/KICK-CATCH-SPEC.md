# Kick-catch spec (`105/106` clips and the `100/101` follow-up handoff)

**Status: approved and integrated, 2026-12-16 (`KC-D1..KC-D10` with `KC-D4(a)` and `KC-D2(a)`, plus `record 856` → `slot 81` preload fix; merged `7e44efc8`, [decision log §51](IMPLEMENTATION-DECISIONS.md#51-item-3-batch-2-combat-slices-integrated-dazed-counters-505153--104-state-153-roll-away-stage-a-and-kick-catch-clips-105106--100101--2026-12-16)).** Evidence:
[kick-catch packet](../animations/kick-catch-packet.md) (headless Blender
5.0.1, `analysis.json`, six contact sheets, reproducible with
`docs/animations/kick-catch-packet/scripts/run_all.sh`).

**Source status.**

- **Confirmed** (`nm-player-states.csv`, REVERSALS §6, implemented as a
  placeholder in `strikeCounters.ts`):
  - a weak kick (slot 174/175) into a fresh guard (age < 3, not on the apron)
    pairs the defender in **105** with the kicker in **106**;
  - the catcher's A → **183**, B → **184**, Special! → **185** at once;
  - the window is 90 updates, 30 if the kicker is in Special!;
  - on timeout the kicker escapes with his own **182**.
- **Identified by this packet:** the clips are `11888` (catcher) and `11889`
  (kicker), from the ids embedded in both GLBs. Record 170 (`13577/13578`)
  stays the Powerbomb Pin 07 continuation.
- **Not in any source table:** the clips' timing, whether they loop, and the
  pair placement. Every rule for those is **VPG design**.

## Clips and seams

| Item | Value | Packet |
|---|---|---|
| Catch pair | `11888` catching-a-kick / `11889` kick-caught-by-the-actor, 14 half-frames, near-closed loop (0.43 / 1.62 cm) | §§2–3 |
| Catch placement | kicker `[-0.03, 0, 1.08]` m / 191.0° from the catcher, `hypothesis`; grip-only BVH contact on 15/15 samples, both hands on 14 | §5.2 |
| Entry (kick → catch) | kicker root 21–103 cm at max reach, posture 15–36 cm; catcher guard → catch posture 13.5–24.3 cm | §6 |
| Exit at catalog placements | re-placed member jumps 9.3–38.7 cm; 10 receivers have no placement | §7 |
| Exit at the family placement | re-placed member 0.85–2.42 cm at catch sample 14, ≤ 9.4 cm mid-loop (kicker hop) | §§5.3, 7 |

## Decisions (awaiting approval)

- **KC-D1 Identity, catalog and timing.**
  - **Recommended:**
    - Map `11888 → catching-a-kick` and `11889 → kick-caught-by-the-actor`
      in `animation-file-map.json`. The GLBs embed these ids, so no
      synthetic ids are needed.
    - Make the two catalog entries a pair: `catching-a-kick` role `actor`,
      `kick-caught-by-the-actor` role `target` with the KC-D3 placement.
    - Add an **UNVERIFIED** timing fallback for both files: `length 14`
      (played half-frames), `endCode 0`, `endTurn 0`, in a new
      `kickCatchFallbacks` map with `timingSource: "kick-catch-fallback"`.
      `locationCode` stays `null` (standing).
  - **Alternatives:**
    - (b) Put the two rows in `lockupFallbacks`. This needs no new
      `timingSource`, but the clips would report `"lockup-fallback"`.
    - (c) Synthetic ids: rejected, because the embedded ids are real and
      unused elsewhere.
  - **Open:** none.
- **KC-D2 Loop or play once during the window.**
  - **Recommended: loop** (`AnimationPlayer(clip, true, false)`, frames
    0–13). The clips are an authored closed cycle (the kicker hops on his
    support foot), and a frozen pose for up to 90 updates (3 s) would look
    dead.
  - **Cost:** a follow-up that starts mid-cycle meets the clip away from
    sample 0/14. The re-placed member's seam rises from ≤ 2.42 cm to
    ≤ 9.4 cm, mostly the kicker's pelvis height (up to 9.1 cm). The render
    blend (KC-D10) smooths the posture part; the pelvis is drawn exactly, so
    the height change shows as one pop.
  - **Alternatives:**
    - (b) Play once, then hold sample 14 (`loop = false`). Follow-ups always
      start within 2.42 cm, but the pose freezes after 14 updates.
    - (c) Loop, and delay a chosen follow-up to the next loop wrap. Seams
      stay ≤ 2.42 cm, but A/B respond up to 13 updates late.
  - **Open:** is a ≤ 9 cm pelvis pop at a mid-cycle A/B press acceptable?
    If not, choose (b).
- **KC-D3 Catch placement.**
  - **Recommended: kicker at `[-0.03, 0, 1.08]` m, yaw 191.0° relative to
    the catcher (`hypothesis`).** It is the fine-grid winner, rounded. The
    kicker's shin and foot touch both hands with no other contact (§5.2).
  - **Alternatives:**
    - (b) `[0.1, 0, 1.1]` / 180°, the value most current follow-up
      placements imply. One hand only, and the shin enters the catcher on
      one sample.
    - (c) A higher-yaw point on the two-hand ridge, e.g. `[0.125, 0, 1.0]` /
      205°. Clean, but 34–40 cm follow-up seams.
  - **Open:** none; any later evidence from source only refines the value.
- **KC-D4 Follow-up receiver placements.**
  - **Recommended: (a) one family placement for all 21 receiver files.**
    - Each 183–185 kicker receiver gets the catch placement
      `[-0.03, 0, 1.08]` / 191.0°. That is 19 files, plus the Standing Ankle
      Lock hold continuation `15441`, whose seam is 1.94 / 2.83 cm.
    - The 182 catcher receiver `15455` gets the catch placement's inverse,
      `[-0.24, 0, 1.05]` / 169.0°.
    - All are `hypothesis`. This replaces 10 existing values (6 `likely`)
      and fills 11 missing ones.
    - **Why:** every follow-up clip starts in the catch pose in its own
      frame. The 20 per-move continuity fits agree with this value within
      1.5 cm / 3.8°, and the 182 fit matches the inverse within 1 cm / 1°.
      The existing values were estimated from mid-move contacts and scatter
      by 18 cm between clips that start identically.
  - **Cost:** at the family placement, the whole-move BVH finds torso
    intersections in five moves:

    | Move | Torso intersections | Catalog placement |
    |---|---|---|
    | Manhattan Drop | 12 pairs at s14 | none at catalog |
    | Pushing Takedown | 2 pairs | none at catalog |
    | Counter Stunner | 32 pairs at s66 | none at catalog |
    | Sidewalk Slam | 63 pairs | no catalog value |
    | Capture Suplex | 81 pairs | no catalog value |

  - **Alternatives:**
    - (b) Keep the 10 existing values and fill only the 11 missing ones with
      the family placement. The existing ones keep a 9.3–38.7 cm root jump
      at follow-up start, drawn unblended.
    - (c) Keep everything and gate the missing ones (KC-D8).
  - **Open:** after (a), should the five moves get a per-move BVH review
    packet (mid-move correction, as BLEND-D9 did for other seams)?
- **KC-D5 Entry: anchor and how the kicker arrives.**
  - **Recommended: anchor the catcher and snap the kicker** to the catch
    placement in `counter()`, the way `PairedMoves` snaps every strike
    counter receiver today.
    - The catcher keeps his position and yaw, and his guard → catch posture
      change blends over the 3 render ticks (no `commitPose(true)`).
    - The kicker gets `commitPose(true)` after the move (root 21–103 cm).
  - **Alternatives:**
    - (b) Glide the kicker to the catch placement over 6 member updates,
      like `frontLockupPosition` (HFSM §5.3). This is smoother, but A/B
      during the glide start the follow-up from a half-placed kicker.
    - (c) Anchor the kicker and move the catcher.
  - **Open:** none.
- **KC-D6 Wall and rope safety.**
  - **Recommended:**
    - **At entry**, when both wrestlers are in the ring and not both on the
      floor, shift both endpoints by
      `clampLockupTravel(geometry, catcher.position, kickerEnd, {x:0,z:0})`
      before placing them, as `frontLockupPosition` does. On the floor,
      leave it to the shared floor wall solver (FL-D4 precedent).
    - **During the hold**, keep `afterUpdate(w, m, "shared")`.
      `SHARED_BOUNDARY_STATES` already contains 105/106, so `pairedBoundary`
      moves the pair together.
    - **Follow-ups** keep today's 100/101 handling.
  - **Alternative:** (b) no entry pre-fit; rely only on the shared boundary
    solver, which corrects the pair after the snap.
  - **Open:** none.
- **KC-D7 Special! catch (`immediateSlot === 185`).**
  - **Recommended: keep starting 185 at once** (the source says "at once").
    `PairedMoves` places the kicker by 185's receiver placement, which under
    KC-D4 (a) is the catch placement. The visible result is the KC-D5 snap
    straight into the 185 clip.
  - **Alternative:** (b) play one catch cycle (14 updates) first, then 185.
  - **Open:** none.
- **KC-D8 Missing follow-up placements.**
  - **Recommended:** solved by KC-D4 (a) or (b); no gate is needed.
  - **Alternative, only with KC-D4 (c):** treat a follow-up slot whose
    receiver has no placement as unavailable. A/B then do nothing, and the
    clock runs out into 182. Eight playable wrestlers would lose A and/or B
    follow-ups.
  - **Open:** none.
- **KC-D9 Transition protection.**
  - **Recommended: no change to `transitions.ts`.** 105/106 (and 100/101)
    hold an engagement, and every strike, grab, spin and dive-hit target
    search already skips engaged wrestlers.
  - **Alternative:** (b) add 105/106 to `inTransition`. It is redundant, and
    it would also hide them from CPU perception's `attackable`.
  - **Open:** none.
- **KC-D10 Follow-up blend.**
  - **Recommended:** a follow-up started from the catch sets `blendEntry`,
    so its first pose blends from the last catch pose instead of snapping.
    The condition is
    `existing?.kind === "counter" && (actor.state === 105 || actor.state === 106)`.
    Chained counters out of 100/101, and plain strike counters, keep
    snapping.
  - **Alternative:** (b) keep the snap. The ≤ 2.42 cm start seam (≤ 9.4 cm
    mid-cycle) is then drawn unblended.
  - **Open:** none.

## Integration contract (for the TypeScript worker, after approval)

Mark every rule in code with `// VPG design: KICK-CATCH-SPEC KC-Dn.` or, for
data without a source row, `// UNVERIFIED: KICK-CATCH-SPEC KC-Dn.` The
contract assumes the recommended choices. A different approved alternative
changes only the rows it names. The exact values are in
`docs/animations/kick-catch-packet/analysis.json` → `proposed_data`.

### Data

1. **`data/animations/animation-file-map.json`** (KC-D1)
   - Add `{ "file": 11888, "clipId": "catching-a-kick" }` and
     `{ "file": 11889, "clipId": "kick-caught-by-the-actor" }` between
     `11882` and `11890`.
   - Append to `description`: "The kick-catch packet (KC-D1) adds the catch
     pair 11888/11889, verified from both embedded GLB file fields."
2. **`data/animations/animations.json`**
   - **Catch pair** (KC-D1/KC-D3):
     - `catching-a-kick`: `role: "actor"`,
       `pair: { target_id: "kick-caught-by-the-actor", target_path: "shared/guarding/kick-caught-by-the-actor.glb" }`.
     - `kick-caught-by-the-actor`: `role: "target"`,
       `pair: { actor_id: "catching-a-kick", actor_path: "shared/guarding/catching-a-kick.glb" }`,
       and `placement: { translation_m: [-0.03, 0, 1.08], yaw_degrees: 191.0, rotation_xyzw: [0, 0.995396, 0, -0.095846], status: "hypothesis" }`.
     - Leave names and the other fields unchanged.
   - **Follow-up receivers** (KC-D4 (a)): set `placement` on these 21
     entries, all `status: "hypothesis"`, without `raw`.
     - **Family A** — `translation_m [-0.03, 0, 1.08]`, `yaw_degrees 191.0`,
       `rotation_xyzw [0, 0.995396, 0, -0.095846]`. Receiver files:
       `15405`, `15407`, `15409`, `15411`, `15415`, `15417`, `15419`,
       `15421`, `15423`, `15425`, `15427`, `15429`, `15431`, `15433`,
       `15435`, `15437`, `15439`, `15451`, `15453`, and the continuation
       `15441`.
     - **Family B** — `translation_m [-0.24, 0, 1.05]`, `yaw_degrees 169.0`,
       `rotation_xyzw [0, 0.995396, 0, 0.095846]`. Receiver file: `15455`
       (`enzuigiri-kick-reversal-target`).
     - Take the catalog ids from
       `proposed_data.followup_receiver_placements_kc_d4_option_a[*].id` and
       `proposed_data.hold_continuation_placements_kc_d4_option_a[*].id`. For
       example, `15441` is `standing-ankle-lock-part-2-target` and `15419`
       is `back-kick-sweep-counter-counter-kick-target`.
3. **`data/schemas/animations.schema.json`** (KC-D1)
   - Today the shared chain's final `else` forbids `pair` and `placement`
     on shared entries, so add:
     - a `$defs.shared_kick_catch_pair`, modelled on
       `shared_rope_throw_pair`: `required: ["pair"]`; if `id` is
       `kick-caught-by-the-actor`, then `required: ["placement"]`,
       `role: "target"`, `placement.status: "hypothesis"` and no `raw`;
       otherwise `role: "actor"`;
     - one more `if id ∈ ["catching-a-kick", "kick-caught-by-the-actor"]
       then $ref shared_kick_catch_pair` link in the chain under
       `$defs.animation.allOf[1].then.allOf[1]`, before the final `else`.
   - The follow-up receivers are `group: "moves"` entries; their schema
     already accepts a placement.

### Source

4. **`src/data/combat/animations.ts`** (KC-D1)

   ```ts
   // UNVERIFIED: KICK-CATCH-SPEC KC-D1. No timing row exists: GLB played half-frames, stay (end code 0), no end turn.
   const kickCatchFallbacks:ReadonlyMap<number,{length:number;endCode:number;endTurn:number}>=new Map([
     [11888,{length:14,endCode:0,endTurn:0}],[11889,{length:14,endCode:0,endTurn:0}],
   ]);
   ```

   - Add `kickCatchFallbacks.has(file)` to `clipGap`.
   - Add `?? kickCatch` to the `fallback` chain and `endTurn` chain of
     `clipDefinition`.
   - Add `"kick-catch-fallback"` to `ClipDefinition.timingSource` and to the
     `timingSource` expression.
5. **`src/data/combat/strikeClips.ts`** (KC-D1): add `11888,11889` to
   `sharedFiles`, with `// VPG design: KICK-CATCH-SPEC KC-D1.`
6. **`src/game/combat/strikeCounters.ts`**
   - **Options** (KC-D6): `StrikeCounterOptions` gains
     `readonly geometry?:RingGeometry`.
     - `StrikeCombatOptions` gains the same field and passes it through in
       `strikeCombat.ts`.
     - `strikePreview.ts` supplies its `geometry`.
     - Without it (unit tests), there is no pre-fit.
   - **`counter()`, catch branch** (KC-D3/D5/D6). Before `match.pair(...)`:
     1. `p = this.options.placement(11889)` (cm, degrees).
     2. `end = catcher.position + rotate(p.translation, catcher.yaw)` (x/z).
        The kicker's `y` follows the catcher's, unless the two are on
        different surfaces, which a catch never pairs.
     3. If `geometry` is set, both members are in the ring, and not both are
        on the floor: compute
        `shift = clampLockupTravel(geometry, catcher.position, end, {x:0,z:0})`
        and add it to both the catcher's position and `end`.
     4. Set the kicker's position to `end` and his yaw to
        `catcher.yaw + p.yaw`. Set both `previousPosition`/`previousYaw` to
        the new values.
   - **`enter` for 105/106** (KC-D2/D5). Replace the frozen-pose throw:
     - set `w.body.animation = new AnimationPlayer(clips.get(w.state === 105 ? 11888 : 11889), true, false)`
       and `w.frame = 0`;
     - the kicker gets `commitPose(true)`; the catcher does not (his
       guard → catch posture blends).
   - **`update` for 105/106** (KC-D2): run `waiting(w,m)`. If the state is
     unchanged, call `w.body.animation.advance()`, set
     `w.frame = w.body.animation.frame`, then call
     `afterUpdate(w, m, "shared")`.
   - **Unchanged:** `waiting()`, `followUp()`, the clock and its limit,
     A-over-B priority, and the `immediateSlot === 185` path (KC-D7).
7. **`src/game/combat/pairedMoves.ts`** (KC-D10)

   ```ts
   // VPG design: TEST-OF-STRENGTH-SPEC TS-D4; KICK-CATCH-SPEC KC-D10 (follow-ups out of 105/106).
   const blendEntry=existing?.kind==="testOfStrength"
     || (existing?.kind==="counter" && (actor.state===105 || actor.state===106));
   ```

8. **No change:** `locomotion.ts` (`SHARED_BOUNDARY_STATES` already has
   100/101/105/106), `transitions.ts` (KC-D9), `guardRules.ts`,
   `matchBootstrap.ts` (its placement lookup reads the new catalog values),
   and `docs/HANDOFF.md` / `IMPLEMENTATION-DECISIONS.md`. The coordinator
   updates those docs, and REVERSALS §6, after merge.

### Unit tests

- **`tests/combat/strikeCounters.test.ts`**: rename "provisional kick-catch
  holding and follow-ups" to "kick-catch clips and follow-ups". The sandbox
  `clips` must provide `11888/11889` (14 played half-frames), and
  `placement` must return the catch placement for `11889`, family A for the
  183–185 receivers, and family B for `15455`.
  - **Entry:** after `counter(..., catchAnswer)`:
    - catcher on `11888`, kicker on `11889`, both at frame 0, `loop === true`,
      `rootMotion === false`;
    - catcher position and yaw unchanged;
    - kicker at `catcher + rotate({x:-3,y:0,z:108}, catcher.yaw)` (±0.01 cm),
      yaw `catcher.yaw + 191` (mod 360).
  - **Loop:** frames go `0…13` and back to `0` after 14 updates. `catchAge`
    still counts one per catcher turn, and the 90 / 30 timeout still starts
    182 with the kicker as owner and actor. Replace today's "contact poses
    stay frozen" assertions.
  - **Follow-up continuity:**
    - after A (183), B (184) and Special! (185), the kicker's root is within
      0.5 cm of where the catch left it, and the catcher's root is unchanged;
    - after the 182 timeout, the catcher's root is within 1.5 cm and the
      kicker's is unchanged;
    - `pair.move.blendEntry === true` in all four cases.
  - **No blend elsewhere:** a 172 parry (100/101 from `counter()` with
    `kind:"counter"`) and a linked counter started from 100/101 both have
    `blendEntry === false`.
  - **Walls** (with a `geometry` option): a catch whose catcher stands
    20 cm inside a rope and faces it ends with both roots inside the ring
    corners by at least `BODY_RADIUS`, and the kicker keeps the catch
    placement relative to the catcher.
  - **Special!:** `immediateSlot:185` still yields state 100 with slot 185 at
    once, and the kicker is at the family placement.
- **`tests/combat/strikeClips.test.ts`:** `strikeClipFiles(...)` contains
  `11888` and `11889` for any roster.
- **`tests/catalogs.test.ts`:**
  - the full catalog validates;
  - `catching-a-kick` / `kick-caught-by-the-actor` validate only with their
    pair, the target needs a `hypothesis` placement, and a `raw` field is
    rejected (as the rope-throw case does);
  - `animation-file-map.json` maps `11888/11889`.
- **`tests/combat/catalog.test.ts`** (or wherever `clipDefinition` is
  covered):
  - `clipGap(11888) === null`;
  - `clipDefinition(11888)` gives `{length:14, endCode:0, endTurn:0, timingSource:"kick-catch-fallback", placement:null}`;
  - `clipDefinition(11889).placement` is
    `{translation:{x:-3,y:0,z:108}, yaw:191, status:"hypothesis"}`;
  - each of the 21 receiver files above has the family placement, and every
    playable wrestler's 182–185 assignment resolves a placement (none
    throws).
- **Regression:** `tests/combat/grappleResources.test.ts` keeps
  `"steve-austin:183 ready 15417"`.

### Browser test (`tests/browser-combat/strike-counter.spec.ts`)

Model it on "real weak B Front Kick hits at 142 cm…" (positions) and "real
combat input reaches both reviewed counters…" (P2 guard).

1. **Setup:** Rock (P1, kicker) and Austin (P2, catcher) face each other
   142 cm apart; Taker and Kane are parked; `match.rng.draw = () => 999`.
2. **Kick:** `control(0)`, `tap("Escape")` → `animation 13116 / 1`. Step to
   kick frame 7, then `control(1)` and hold `KeyE` (P2 guard, state 76).
   Step until Rock's frame 9.
3. **Catch:** expect P2 `105` on `animation 11888` and P1 `106` on
   `animation 11889`, both at frame 0 or 1 (the catcher may already have
   taken his turn in the contact tick). Record P2's frame as `f0`.
   - The P1 readout equals Austin's position + `rotate((-3, 0, 108), yaw)`,
     with yaw +191° (to 0.1 cm / 0.1°).
   - Austin's position is unchanged.
4. **Loop:** after `step(14)`, P2 is on `11888 / f0` again, and it has
   passed frame 13 on the way (KC-D2).
5. **Follow-up:** `tap("Enter")` (P2 A) → P2 `100` with `animation 15416 / 0`
   (Austin's 183, Pushing Takedown Counter) and P1 `101` with `15417 / 0`.
   P1's position moves ≤ 1 cm.
6. **Timeout case:** a second `reset` with no P2 press. After 90 updates
   (30 with P1 in Special!), P1 `100` plays `15454` (182) and P2 `101` plays
   `15455`. P2 moves ≤ 1.5 cm.
7. **Checks:** no "Preview paused" text; `checkRuntime()`.
8. **Screenshots:** `kick-catch-105.png` and `kick-catch-183.png`.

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

## Open questions

1. **KC-D2:** loop with a ≤ 9 cm pelvis pop on a mid-cycle press, or hold the
   last sample?
2. **KC-D4:** after adopting the family placement, review the five moves
   whose torso meshes intersect (Manhattan Drop, Pushing Takedown, Counter
   Stunner, Sidewalk Slam, Capture Suplex) in a per-move packet?
3. **Not measured:** the link seams of the five records that end in the catch
   pose and link to 183 (records 861, 1688, 2061, 2064, 2095; packet §4). They
   use the same 183 receiver placements, so KC-D4 changes their link too.
4. **Carried forward:** whether No Mercy draws the catch as a loop.
   `nm-player-states.csv` names the animation but not its timing.
