# Dive reactions, auto-pins and targets spec (`117`, `121`–`125`, `99`)

**Status: integrated (`DV-D1..DV-D12` approved and merged 2026-12-17, `70e99491` / `026d080f`).** Evidence:
[dives-and-pins packet](../animations/dives-and-pins-packet.md) (headless
Blender 5.0.1, `analysis.json`, six contact sheets, reproducible with
`docs/animations/dives-and-pins-packet/scripts/run_all.sh`). Every value this
spec cites is in `analysis.json`; the rows to copy into data files are in
`analysis.json → proposed_data`. (Open question 7 check on merged `DV-D6`:
Benoit's Diving Headbutt `1630` — slot `262`, Special — connects from `266` to
`462` cm against lying Austin on the calibration ray.)

**Source status.**

- **Confirmed** (source tables, packet §§2, 4–5, 8):
  - the slot → state map: 256/257 → 121, 261/262 → 123, 263/264 → 122,
    271 → 117; 279/280 (124/125) are tag-only; 258–260, 276 and 277 are
    never written;
  - the shared 121–125 handler `0x8013c164` sets only **76, 99, 104 and
    178**; the 99 handler `0x800e97b8` sets only **49**; the 117 handler
    `0x8013b538` sets only **48**;
  - `nm-engine-animations.csv` names **12626 / 12627** "45 dive-hit
    reaction", **12105** "76 steps 3/4 crouch dodge" and
    **12106 / 12107 / 12108** "99 hit while lying", with their lengths, end
    codes and travel;
  - record flags: `0x200` ends in a pin (1617, 1627, 1629, 1632, 1633, 1634,
    1637, 1638), `0x8` turns the diver 180° at launch, `0x10` splash,
    `0x100000` unblockable (1633 only);
  - MOVE-SYSTEM §10.2 reverses the strike direction for slots 269–271.
- **Identified by the packet** [Measured]: each lying-target record's
  `(opponent)` file and the files after it are the **diver's own landing
  outcomes** (A+1 cover / hit-and-rise, A+3 miss, A+4 hit-no-pin); every
  cover ends 1.29–1.84 cm from pin hold **12268**; the cover implies a target
  placement that fits lying 12520 to 2.79 cm and receiver entry **12267**
  to 0.02 cm; 12105 is sample-identical to eight catalogued clips.
- **Not in any source table:** when the 99 reaction starts relative to the
  landing, how the diver is aligned to the target for the cover, the facing
  rule for an auto-pin, and what an outside `0x200` dive does. Every rule
  for those is **VPG design**.

## Clips and seams

| Item | Value | Packet |
|---|---|---|
| Standing hit | `12626` front (36 updates, 2.37 m back) / `12627` from behind (32, 2.40 m forward); both end code 39 → 49 face down; start 6.1 / 2.7 cm from stance 12519 | §4.1 |
| Guard dodge | `12105` crouch dodge, 23 updates, 0.45 m, end code 1 → 48, 45° end turn; byte- and sample-identical to `back-spinning-wheel-kick-strong-strike-counter` and seven other catalogued clips | §4.1 |
| Lying hit (99) | `12106` splash bounce (23, face up), `12107` face-up roll 1.50 m (21), `12108` face-down roll 1.58 m (26); all → 49 | §5.1 |
| VPG lying-hit timing | connects 11–24 updates before a strike joint is within 25 cm of the target, diver pelvis 1.68–2.26 m above the mat | §5.2 |
| Open-flight landing | VPG leaves the root 27–156 cm under the mat; the held last sample's root reaches the mat 1–11 updates earlier, the frame the outcome clips continue from | §5.4 |
| Landing outcomes | A+1 cover (8 pin records) or hit-and-rise (11), A+3 miss, A+4 hit-no-pin (pin records); outcome start 0–25 cm pose / 9–50 cm world from the actor clip's end | §5.4 |
| Cover → hold | cover end → 12268 1.29–1.84 cm; rebase at the switch 0.20–1.35 m (Phoenix: 179.8° turn), 1.6–1.9 cm after it | §6.1 |
| Target in the cover frame | `[0.35, 0, 0.82]` m / 90° (Body, Frog, 450 Splash), per record in `proposed_data.outcomes[*].cover_target_placement` | §6.1 |
| VPG flight vs cover | root lands 14–83 cm past the cover position; anchoring the target moves the diver 14–120 cm across a 24-point yaw sweep; a steered launch leaves 0 cm at the ideal yaw, ≤ 24 cm within ±30°, ≤ 92 cm worst | §§6.2–6.3 |
| Apron dive 271 | VPG facing connects 0 / 6, reversed 6 / 6; clip-end pelvis 69–73 cm under the floor, 17–21 cm above it with the root kept on the apron | §8 |

## Decisions (awaiting approval)

- **DV-D1 Standing hit: a forced 45 knockdown with 12626 / 12627.**
  - **Recommended:**
    - A dive that connects with a standing target (121, 122 on a standing
      opponent, 117) puts the target in **45** with file **12626**, or
      **12627** when the hit comes from behind. The reaction size is
      `"heavy"`; `chooseReaction` and the record's reaction class are not
      consulted (all 36 reachable records have class 0 and special index 0,
      and the engine CSV names these two files for the dive hit).
    - `behind = hitFromBehind(target.yaw, strikeDirection(bearing(dive.direction), diverPelvis, targetPelvis))`.
      The **travel heading**, not the body yaw, is the strike direction, so
      flag-8 dives (body turned 180°) and the 271 reversal (DV-D11) need no
      extra flip.
    - Damage moves from the contact update to the reaction's step 0 through
      the existing `strikeDamage` hook (`applyStrikeHit` →
      `applyRecordHit(diver, diver, target, record, slot)`, the same values
      as today). That hook may return **46 / 47** (MOVE-SYSTEM §10.2 step 6).
    - A target in a positional stun (rope lean, corner) takes the hit
      through `positionalHit`, as every strike does.
  - **Alternatives:**
    - (b) Keep today's snap to 49 on the hit update: no reaction clip, no
      knock-back.
    - (c) Use the ordinary `chooseReaction` / `ordinaryReactionFile` path:
      light and stagger reactions become possible, which contradicts the
      CSV's dedicated dive reaction.
  - **Open:** 12626 travels 2.37 m; near a rope the existing reaction
    physics clamps it as it does every knock-back.
- **DV-D2 Guarding target ducks the dive.**
  - **Recommended:** a target in **76 / 77** that is **not** hit from behind,
    hit by a record without `0x100000`, plays **12105** in **76 step 3** with
    root motion; the dive becomes a miss (no damage, no further hit tests;
    the diver gets the DV-D9 miss). When 12105 ends: apply its `endTurn`,
    `setEndPosture(1)`, enter **48**. A from-behind dive on a guarding target
    takes the DV-D1 reaction (MOVE-SYSTEM §10.2 step 2).
  - **Alternatives:**
    - (b) Block it (77, block Spirit) like an ordinary strike.
    - (c) Ignore the guard: always DV-D1.
  - **Open:** whether steps 3 and 4 are two halves of one dodge or two
    variants; VPG plays the whole clip as step 3.
- **DV-D3 Dazed target can roll away.**
  - **Recommended:** a target in **50 / 51 / 53** goes through the existing
    `Reversals.dazedStrike(diver, target, behind, match)` (DAZED-COUNTER-SPEC
    DC-D5–D7: from behind, button, roll). On `true` the target is already in
    **104** and the dive becomes a miss; otherwise DV-D1.
  - **Alternatives:** (b) always 104 for a dazed target (no button or roll);
    (c) no 104 branch.
  - **Open:** none.
- **DV-D4 Lying hit: state 99.**
  - **Recommended:**
    - Register **99 "hit while lying"** in `reactions.ts` (parent
      `"Reacting"`). The target plays the file with root motion; damage is
      applied once at step 0 through the same `strikeDamage` hook. A 47
      result calls `freshCut` and stays in 99; a 46 result is ignored (the
      target is already down).
    - File: face down → **12108**; face up and record flag `0x10` (splash)
      → **12106**; other face-up hits → **12107**. Only the eight pin records
      carry `0x10`, so 12106 is their no-pin reaction.
    - At the clip end (end code 20 / 21) the target re-enters **49**. That
      is a fresh entry: `Recovery.enter` records the knockdown (K + 1), rolls
      type 7 again and restarts B4 (HFSM §7.2), which today's `diveHit`
      skips for a target already in 49.
  - **Alternatives:**
    - (b) Keep the target in 49 and only apply damage (today).
    - (c) Use the ground-attack hits 12901–12906: they belong to ground
      strikes 97 / 98 / 40, not dives.
  - **Open:** the roll direction of 12107 / 12108 relative to the diver
    (packet open question 4); VPG plays them in the target's own frame.
- **DV-D5 Lying-hit timing: decide in flight, apply at landing.**
  - **Recommended:** keep the hit test as it is (the 261 calibration and its
    tests stay valid). When it connects with a **lying** target, mark the
    dive as hit and defer every effect (99, damage, the pin) to the diver's
    landing (DV-D6). At landing the target must still be a valid lying
    target: state 49, `posture.lying`, body available, unpaired, not in a
    transition. Otherwise the deferred hit is dropped and the dive ends as a
    miss (DV-D9), matching today's "takes the dive miss path if a target
    enters get-up after launch".
  - **Records without a landing outcome** (standing-target records and 271
    meeting a lying target) resolve a lying hit on the hit update with
    DV-D4 [Unverified].
  - **Alternatives:**
    - (b) Apply at the hit update (today's timing, 11–24 updates before
      contact).
    - (c) A vertical gate for lying targets (strike joint within 25 cm of
      the target's top). This moves the 261 calibration edges and their
      tests.
  - **Open:** the source's own lying-dive test timing is not traced.
- **DV-D6 Open-flight landing and the outcome clips.**
  - **Recommended:**
    - **Root on the surface.** During an open flight (t12 = 255) the root is
      `max(pelvisHeight − sampledPelvisY, surface)`. The dive lands when the
      clip has finished (its last sample is held) **and**
      `pelvisHeight − sampledPelvisY ≤ surface`. This replaces Package H D11's
      pelvis-at-surface + 20 cm and, for records with an outcome row, the
      `synthesizeLying` hand-off. Closed flights keep today's height curve.
    - **Outcome clip.** For the 19 lying-target records
      (`proposed_data.outcomes`), when the actor clip is done and the dive
      has landed, the diver stays in its dive state at **step 1** and plays
      one outcome clip with root motion from where the actor clip left the
      root (no end turn: all 19 actor clips have end turn 0):
      - lying hit, pin → DV-D7 (the diver leaves the dive state);
      - lying hit, no pin → **A+1 hit-and-rise** (11 non-pin records) or
        **A+4** (pin records), DV-D8;
      - miss → **A+3**, DV-D9.
    - When the outcome clip ends: apply its `endTurn`, `setEndPosture(endCode)`,
      call `diveMiss` for a miss, and enter `endState(endCode)`.
  - **Alternatives:**
    - (b) Keep D11 and `synthesizeLying`: no outcome clips, the root ends
      27–156 cm under the mat.
    - (c) Play the outcomes from D11's landing and lift the root to the
      surface: a 27–156 cm pop.
  - **Open:** none.
- **DV-D7 endsInPin auto-pin.**
  - **Recommended:**
    - **When:** a deferred lying hit (DV-D5) from an `endsInPin` record,
      both wrestlers in the ring (`LOCATION.RING`), the target face up and
      not sitting, and `pinAllowed` (if set) accepts the pair. This is how
      the spec reads MOVEMENT §7.4's "if the facing allows" (face up only:
      12521 does not fit the cover, packet §6.1).
    - **Steered launch:** for such a record and target at launch, aim the
      travel at `aimJoint − rotate(coverAimOffset, bodyYaw)` instead of the
      aim joint (`proposed_data.outcomes[*].cover_aim_offset_cm`, rotated by
      the unsteered body yaw). Body yaw is chosen as today; only the travel
      direction (clamped as today) and length change.
    - **Entry:** apply the record's damage, then start a pin pair (68 / 69)
      whose entry is the diver's **cover A+1** and the target's **12267**,
      both one-shot without root motion. The **target is anchored**. The
      diver's root and yaw glide linearly over the first **6** entry updates
      from the landing transform to the cover placement
      (`target_in_diver_frame`, `proposed_data.outcomes[*].cover_target_placement`).
    - **Switch to the hold:** when both entries end, apply
      `alignPair(diver, target, placement(12269), anchorReceiver = true)`,
      reset the diver's previous transform and `commitPose(true)`, then play
      hold **12268 / 12269**. The root moves 0.20–1.35 m (Phoenix turns
      179.8°) while the drawn pose moves 1.6–1.9 cm. Pin timer, referee,
      kick-out (12270 / 12271) and release (12272 / 12273) are the existing
      approach-2 path; both start 0.17 cm from the hold's end.
  - **Cost:** with steering, the glide is 0 cm at the ideal relative yaw,
    ≤ 24 cm within ±30° and ≤ 92 cm at worst, plus a turn equal to the yaw
    error (up to 180°), while the cover starts in the air (pelvis
    0.62–1.54 m above its root).
  - **Alternatives:**
    - (b) Snap at the entry instead of gliding: the same distances as one
      `commitPose(true)` pop.
    - (c) No steering, glide only: 14–120 cm (mean 59–102 cm).
    - (d) Pin only within ±45° of the ideal relative yaw; otherwise DV-D8.
      Fewer pins, smaller glides.
    - (e) Anchor the diver and slide the target 14–116 cm.
  - **Open:** is a turn of up to 180° during a 6-update glide acceptable, or
    should (d) bound it?
- **DV-D8 Lying hit without a pin.**
  - **Recommended:** a valid deferred lying hit that does not pin (non-pin
    record; face-down or sitting target; either wrestler outside the ring;
    `pinAllowed` refuses) gives the target DV-D4 (99 + damage) and the diver
    **A+1 hit-and-rise** (non-pin records, end code 2 → 48; 1620 Double Stomp
    ends upright, code 1 → 48) or **A+4** (pin records, end code 2 → 48).
    A+2 (roll-off) is unused.
  - **Alternatives:** (b) A+2 roll-off for pin records outside the ring;
    (c) outside `0x200` dives pin and let the referee refuse the count.
  - **Open:** the source rule for an outside `0x200` dive (264 for 15
    playable wrestlers, including Austin and AKI Man).
- **DV-D9 Miss outcome.**
  - **Recommended:** a dive with an outcome row that misses (never
    connected, ducked, rolled away, or the deferred target is no longer
    valid) plays **A+3** and ends in its end code: 21 face down / 20 face up
    → 49. `diveMiss` runs at the outcome's end (miss Spirit, `lastDamage 25`
    when lying), as today at the dive's end. Records without an outcome row
    keep today's ending.
  - **Alternatives:** (b) keep `synthesizeLying` for misses only.
  - **Open:** 1619 / 1623's A+3 is a roll-off and 1636's ends tilted
    (face up, hands off to lying pose 12885 at 0.8 cm); both are used as
    misses.
- **DV-D10 Targeting.**
  - **Recommended:**
    - Keep `dive.target` = the focused opponent and the per-update
      `!engagement && !inTransition` gate. In Singles the only candidate is
      the focus, and a perched diver's opponent cannot be in a pair with
      anyone else.
    - `flyingMove`: drop **70 / 71** from "down" to match the source slot
      map (lying, 68 / 69, or 72–75 without `0x800000`). In Singles 68–75
      are unreachable for the opponent of a perched diver, so nothing
      changes in play.
  - **Alternatives:** (b) no change; (c) let a dive hit an engaged pair and
    break its hold (MOVEMENT §7.4), for multi-wrestler matches.
  - **Open:** what the members of a broken hold play (packet open
    question 6).
- **DV-D11 Apron dive 271 (117).**
  - **Recommended:**
    - Turn the body 180° at launch for 117, as flag 8 does (MOVE-SYSTEM
      §10.2's 269–271 reversal; both clips travel −Z).
    - Keep the root on the apron for the whole clip (no code-driven height:
      the clip contains the 0.9 m drop), then apply landing code 2 at the
      clip end. The clip ends with the pelvis 17–21 cm above the floor.
    - Hits use DV-D1 (standing) or DV-D5's no-outcome rule (lying).
  - **Alternatives:** (b) reverse only; (c) no change (never connects, ends
    69–73 cm under the floor).
  - **Open:** none.
- **DV-D12 Data and loading.**
  - **Recommended:**
    - **Identity:** map `12627 → hit-by-a-strike-other-reaction-12627`
      (catalogued, unmapped) and `12105 →
      back-spinning-wheel-kick-strong-strike-counter` (byte- and
      sample-identical, the 12544 precedent). Add the 27 unmapped A+3 / A+4
      GLBs as shared catalog entries `unnamed-<file>` and map them
      (`proposed_data.catalog_additions`, `file_map_additions`, 29 rows).
    - **Timing:** 12105, 12106–12108, 12626 and 12627 already have
      engine-CSV rows and every A+1 has a move-CSV row. The 27 outcome files
      get an **UNVERIFIED** `diveOutcomeFallbacks` row: length = the GLB's
      played half-frames (as the A+1 rows), end code 21 / 20 lying face
      down / up, 2 on hands and knees, end turn 0
      (`proposed_data.fallback_timings`).
    - **Loading:** add 12105, 12106, 12107, 12108, 12626 and 12627 to the
      shared preload set (the target needs them on the hit update). The
      diver's outcome files are requested with the actor file at launch
      through the existing positional `resource` gate.
  - **Alternatives:** (b) a new shared catalog entry for 12105 at
    `unidentified/identical-to-known/ducking-dodge-12105.glb`, which needs a
    schema change (that directory is not allowed); (c) preload the outcome
    files in `strikeClipFiles` instead of at launch.
  - **Open:** none.

## Integration contract (for the TypeScript worker, after approval)

Mark every rule in code with `// VPG design: DIVES-AND-PINS-SPEC DV-Dn.` or,
for data without a source row, `// UNVERIFIED: DIVES-AND-PINS-SPEC DV-Dn.`
The contract assumes the recommended choices; a different approved
alternative changes only the rows it names. Exact values are in
`docs/animations/dives-and-pins-packet/analysis.json → proposed_data`.

### Data

1. **`data/animations/animation-file-map.json`** (DV-D12)
   - Add the 29 rows of `proposed_data.file_map_additions` in file order:
     `12105 → back-spinning-wheel-kick-strong-strike-counter`,
     `12627 → hit-by-a-strike-other-reaction-12627`, and
     `<file> → unnamed-<file>` for 16585, 16586, 16595, 16596, 16605,
     16606, 16610, 16611, 16615, 16616, 16620, 16621, 16625, 16626, 16634,
     16638, 16642, 16646, 16650, 16654, 16658, 16662, 16666, 16667, 16671,
     16675 and 16679.
   - Append to `description`: "The dives-and-pins packet (DV-D12) adds the
     dive reaction 12627, the crouch dodge 12105 (verified against every
     decoded sample of its catalogued identical clip) and the 27 diver
     landing outcomes A+3 / A+4, verified from their embedded GLB file
     fields."
2. **`data/animations/animations.json`** (DV-D12): add the 27 objects of
   `proposed_data.catalog_additions` verbatim (`group: "shared"`,
   `directory: "unidentified/unnamed"`, `role: null`,
   `shared_by_all_wrestlers: true`, one UNVERIFIED note each), after the
   existing `unnamed-*` shared entries in id order. Update any catalog-size
   assertions.
3. **`data/schemas/*`:** no change. Shared `unidentified/unnamed` entries
   without `pair` / `placement` already validate, and 12105 maps to an
   existing id.

### Source

4. **`src/data/combat/animations.ts`** (DV-D12)

   ```ts
   // UNVERIFIED: DIVES-AND-PINS-SPEC DV-D12. No timing row: GLB played half-frames; 21/20 lying face down/up, 2 hands and knees.
   const diveOutcomeFallbacks:ReadonlyMap<number,{length:number;endCode:number;endTurn:number}>=new Map([
     // the 27 rows of proposed_data.fallback_timings, e.g.
     [16605,{length:22,endCode:21,endTurn:0}],[16606,{length:36,endCode:2,endTurn:0}],
   ]);
   ```

   - Add `diveOutcomeFallbacks.has(file)` to `clipGap`, `?? diveOutcome` to
     the `fallback` and `endTurn` chains of `clipDefinition`, and
     `"dive-outcome-fallback"` to `ClipDefinition.timingSource` and its
     expression.
5. **New `src/data/combat/diveOutcomes.ts`** (DV-D4, D6–D9, D12)

   ```ts
   // VPG design: DIVES-AND-PINS-SPEC DV-D6. Diver landing outcomes keyed by the dive's actor file (packet §5.4).
   export interface DiveOutcome {
     readonly hit:number;             // A+1: cover (pin records) or hit-and-rise
     readonly miss:number;            // A+3
     readonly noPin:number|null;      // A+4, pin records only
     readonly cover:PairPlacement|null;           // target in the cover frame (cm, deg), DV-D7
     readonly coverAim:{x:number;z:number}|null;  // target aim joint in the cover frame (cm), DV-D7
   }
   export const DIVE_OUTCOMES:ReadonlyMap<number,DiveOutcome>;   // 19 rows from proposed_data.outcomes
   export const DIVE_REACTION={front:12626,behind:12627,dodge:12105,splash:12106,faceUp:12107,faceDown:12108} as const;
   export function lyingDiveReaction(faceDown:boolean,flags:number):number; // DV-D4
   export function diveOutcomeFiles(actorFile:number):readonly number[];     // [hit, miss, noPin?] or []
   ```

   - Rows: key `outcomes[*].actor`; `hit` = `hit` or `cover`; `cover` =
     `{translation:{x,y,z} = cover_target_placement.translation_cm, yaw:cover_target_placement.yaw_deg}`;
     `coverAim = {x:cover_aim_offset_cm[0], z:cover_aim_offset_cm[1]}`.
     Example: `16602 → {hit:16603, miss:16605, noPin:16606, cover:{translation:{x:35,y:0,z:82}, yaw:90}, coverAim:{x:12,z:82}}`.
6. **`src/data/combat/strikeClips.ts`** (DV-D12): add
   `12105,12106,12107,12108,12626,12627` to `sharedFiles` with
   `// VPG design: DIVES-AND-PINS-SPEC DV-D12.`
7. **`src/game/combat/reactions.ts`** (DV-D1, DV-D4)
   - `receive(...)` gains a last parameter
     `forced?:{readonly size:ReactionSize;readonly file:number}`. When set,
     it replaces `chooseReaction` / `ordinaryReactionFile`; everything else
     (hit count, `positionalHit`, `reactToStrike`, same-state restart) is
     unchanged.
   - New `receiveLying(attacker, target, record, slot, file, match)`: same
     member checks as `receive`; builds a `StrikeReaction` with
     `size:"heavy"`, `flags:0`, the given `file`; calls
     `match.reactToStrike(target, hit, 99)`.
   - Define state **99** (`"hit while lying"`, parent `"Reacting"`):
     `enter` plays `hit.file` with root motion; `update` applies damage once
     at step 0 (`options.damage`; on 47 call `options.freshCut`, ignore 46;
     then `setState(w, 99, 1)`), advances, and on `done` calls `finish`
     (end code 20 / 21 → 49, `receiverEnd`), then `afterUpdate`.
8. **`src/game/combat/Match.ts`** (DV-D4): `reactToStrike(target, reaction, state?: 45 | 53 | 99)`;
   the default stays `reaction.size === "stagger" ? 53 : 45`.
9. **`src/game/combat/guard.ts`** (DV-D2)
   - New `dodgeDive(w, match)`: requires 76 / 77 (else throw);
     `match.setState(w, 76, 3)`; plays `12105` one-shot **with** root motion.
   - In the 76 `update`, step 3: advance with root motion (add the rotated
     root delta to the position); when done, `yaw += clip.endTurn`,
     `setEndPosture(clip.endCode)`, `setState(w, endState(clip.endCode))`
     (48). Skip the guard clock and `faceFocus` during step 3.
10. **`src/game/combat/turnbuckle.ts`** (DV-D1–D3, D5–D7, D9–D11)
    - **Options:**

      ```ts
      /** DV-D1–D3: a standing target was hit. "dodged" turns the dive into a miss. */
      readonly diveHit:(w:Wrestler,target:Wrestler,move:AttackMove,behind:boolean,m:Match)=>"hit"|"dodged";
      /** DV-D4/D5/D8: the deferred lying hit, at the diver's landing (99 + damage). */
      readonly diveLyingHit:(w:Wrestler,target:Wrestler,move:AttackMove,m:Match)=>void;
      /** DV-D7: start the auto-pin; true when the pin pair started. */
      readonly divePin:(w:Wrestler,target:Wrestler,move:AttackMove,outcome:DiveOutcome,m:Match)=>boolean;
      ```

      `diveMiss` is unchanged.
    - **`Dive`** gains `lying:boolean`, `dodged:boolean`,
      `outcome:"hit"|"noPin"|"miss"|null`, `readonly surface:number`
      (`landingCode === 2 ? 0 : MAT_HEIGHT`) and `readonly clipDrop:boolean`
      (`state === 117`).
    - **`climbing` / `apron`:** the resource gate requests
      `[actorFile, ...diveOutcomeFiles(actorFile)]` and waits until all are
      ready (`files.map(f => resource(w, f)).every(Boolean)`, so every load
      starts on the first call).
    - **`launch`:**
      - body yaw adds 180° when `flags & 8` **or** `state === 117` (DV-D11);
      - steering (DV-D7): if `move.record.endsInPin`,
        `DIVE_OUTCOMES.get(actorFile)?.coverAim` exists, the target is
        lying face up and not sitting, and both are in the ring, compute the
        unsteered yaw as today, `o = rotate({x:coverAim.x, y:0, z:coverAim.z}, bodyYaw)`
        and `end = aim − o` (x/z). Then
        `direction = heading(turnToward(reference, bearing(end − position), clamp))`
        and `travel = min(2·reach·factor, max(minReach, distance(position, end)))`.
        The body yaw stays the unsteered one;
      - `endHeight` is unchanged for closed flights; open flights no longer
        use it.
    - **`diving`, flight:**
      - root height: `clipDrop` → leave `position.y` unchanged; open →
        `max(height − player.joints[0].y, surface)`; closed → unchanged;
      - landed: `clipDrop` or closed → `age >= duration`; open →
        `player.done && height − player.joints[0].y <= surface`. Apply the
        landing code when landed, except `clipDrop` (at the clip end);
      - hit test: unchanged condition plus `!dive.dodged`. On contact:
        `dive.hit = true`; if `target.posture.lying` and the actor file has
        an outcome row, set `dive.lying = true` (DV-D5). If lying without an
        outcome row, call `diveLyingHit` now. Otherwise compute
        `behind` (DV-D1) and call `diveHit`; on `"dodged"` set
        `dive.hit = false`, `dive.dodged = true`.
    - **`diving`, end** (`player.done && dive.landed`):
      - `clipDrop`: `b.loc.applyCode(2, b.position)` first;
      - an outcome row exists and `dive.outcome === null` → `land()`;
      - otherwise today's ending (open-flight `synthesizeLying` stays the
        fallback for records without an outcome row).
    - **`land()`** (DV-D5–D9):
      1. `valid = dive.hit && dive.lying && target` is in 49, `posture.lying`,
         body available, unpaired and not in a transition.
      2. If `valid`, `endsInPin`, target face up and not sitting, both in the
         ring, and `divePin(...)` returns true → return (the diver is in 68).
      3. If `valid`, call `diveLyingHit`; kind = `endsInPin ? "noPin" : "hit"`.
         Else kind = `"miss"`.
      4. Play `hit` / `noPin` / `miss` one-shot with root motion, set
         `dive.outcome = kind`, `match.setState(w, w.state, 1)`.
    - **Outcome update** (step 1, at the top of `diving`): snapshot the
      previous transform, advance with root motion; when done,
      `yaw += clip.endTurn`, `setEndPosture(clip.endCode)`,
      `diveMiss(w, move, posture.lying)` for `"miss"`, then
      `setState(w, endState(clip.endCode))`.
    - **`flyingMove`** (DV-D10): `down = posture.lying || state 68 / 69 || state 72–75`.
11. **`src/data/combat/matPlayback.ts`** (DV-D7): new
    `divePinPlayback(cover:number, coverPlacement:PairPlacement):PinCoverPlan|null`
    → approach 2 (`12266` family): `actor/receiver = playbackPair(12268, true, false)`,
    `placement = clipDefinition(12269).placement`, `anchorReceiver: true`,
    `entry = {actor:{file:cover, loop:false, rootMotion:false}, receiver:{file:12267, loop:false, rootMotion:false}}`,
    `entryPlacement: coverPlacement`, `entryGlide: 6`. Null when either
    placement is missing.
12. **`src/game/combat/mat.ts`** (DV-D7)
    - `PinCoverPlan` gains `readonly entryPlacement?:PairPlacement` and
      `readonly entryGlide?:number`.
    - `commitPin`: when `plan.entryPlacement` is set, do not align at
      commit. Store `holdPlacement = plan.placement` and, with
      `entryGlide`, a glide from the actor's current x / z / yaw to the
      anchored transform `alignPair` would produce for `entryPlacement`
      (factor the math out of `alignPair` into a pure helper; y unchanged).
    - `updatePin`, entering branch, actor side: after `advanceOnce`, step
      the glide (`t = min(1, ++age / updates)`; yaw through
      `angleDifference`).
    - At the entry → hold switch: if `holdPlacement`, call
      `alignPair(actor, receiver, holdPlacement, true)`, set the actor's
      `previousPosition` / `previousYaw` to the new values and
      `commitPose(true)`, then play the holds as today.
    - New public
      `startDivePin(actor, receiver, plan:PinCoverPlan, record:MoveRecord, match):Engagement|null`:
      refuse (`null`, no gap) unless the receiver is in 49, lying face up,
      not sitting, unpaired, not in a transition, both are in the ring and
      `pinAllowed` (if set) accepts; `canPlayCover(plan)` or `reportGap`;
      then `clearPairGaps` and
      `commitPin(actor, actor, receiver, plan, null, record, false, match, undefined, hasUpdatedThisTick(actor) && hasUpdatedThisTick(receiver))`.
    - Add `canStartDivePin(actor, receiver, match):boolean` with the same
      refusal checks, so the caller can test before applying damage.
13. **`src/ui/combat/strikePreview.ts`** (wiring)

    ```ts
    diveHit:(w,target,move,behind,m)=>{
      // VPG design: DIVES-AND-PINS-SPEC DV-D2.
      if((target.state===76||target.state===77) && !behind && !(move.record.flags&0x100000)) {
        this.combat.guard.dodgeDive(target,m); return "dodged";
      }
      // VPG design: DIVES-AND-PINS-SPEC DV-D3.
      if([50,51,53].includes(target.state) && this.reversals.dazedStrike(w,target,behind,m))return "dodged";
      // VPG design: DIVES-AND-PINS-SPEC DV-D1.
      this.combat.reactions.receive(w,target,0,move.record,behind,m,0,move.slot,
        {size:"heavy",file:behind?DIVE_REACTION.behind:DIVE_REACTION.front});
      return "hit";
    },
    diveLyingHit:(w,target,move,m)=>this.combat.reactions.receiveLying(
      w,target,move.record,move.slot,lyingDiveReaction(target.posture.faceDown,move.record.flags),m),
    divePin:(w,target,move,outcome,m)=>{
      // VPG design: DIVES-AND-PINS-SPEC DV-D7.
      const plan=divePinPlayback(outcome.hit,outcome.cover!);
      if(!plan || !this.mat.canStartDivePin(w,target,m))return false;
      this.strikeEffects++;
      this.hit("dive",()=>this.condition.applyRecordHit(w,w,target,move.record,move.slot,m));
      return this.mat.startDivePin(w,target,plan,move.record,m)!==null;
    },
    ```

    - Remove today's immediate `applyRecordHit` / `setState(target, 49)`.
      Standing and 99 hits now count in `strikeEffects` through
      `strikeDamage` at the reaction's step 0; the pin counts in `divePin`.
14. **No change:** `strikes.ts`, `strikeGeometry.ts` (`jointStrikeConnects`
    stays horizontal, DV-D5), `recovery.ts` (`Recovery.enter` already
    restarts on 99 → 49), `transitions.ts`, the CPU (M10-08 never dives,
    packet §9), and `docs/HANDOFF.md` / `IMPLEMENTATION-DECISIONS.md` (the
    coordinator updates those, and MOVE-SYSTEM / MOVEMENT §7.4, after
    merge).

### Unit tests

- **`tests/combat/reactions.test.ts`**
  - forced dive reaction: `receive(..., {size:"heavy", file:12626})` enters
    45 on 12626 with root motion even with RNG and health that would pick a
    light reaction; damage once at step 0; a 46 / 47 damage result still
    enters 46 / 47; `strikeHitCount` increments as for ordinary hits;
  - 99: `receiveLying` enters 99 on the file; damage once at step 0; a 47
    result calls `freshCut` and stays in 99; at the clip end the target
    re-enters 49 with the end posture of 12106 / 12107 (face up) or 12108
    (face down), and `Recovery` records a new knockdown (K + 1, new B4).
- **`tests/combat/guard.test.ts`:** `dodgeDive` from 76 and from 77 →
  `[76, step 3, 12105]`; the root moves with the clip (0.45 m in 23
  updates); at the end, state 48 with the yaw changed by
  `clipDefinition(12105).endTurn`.
- **`tests/combat/ringPositions.test.ts`**
  - **update** "calibrates Rock slot 256 …" and the CHAR-D2 vector tests:
    the hit / miss edges (45 / 40, 370 / 371, 383 / 384, 134 / 125 cm)
    should not move, because the test is horizontal and steering applies
    only to in-ring pin dives. DV-D6 raises an open flight's root to the
    surface, so a strike joint that used to be under the target's lowest
    joint now passes the vertical window; if a downed edge moves, re-derive
    it and note the change in the test. `receiverStateAtContact` becomes
    **45** for standing targets
    and, for downed targets, the effect is counted at the diver's landing
    (assert the target in **99** then, with 12107 for Knee Drop / Back
    Elbow Drop); `endState` / `endFile` follow the outcome (A+1 → 48 for
    hits, A+3 → 49 for misses);
  - **update** "holds open-ended dive %i at its final sample and lands into
    49": after landing the diver is in the dive state at step 1 on the A+3
    file (16646 for 16643, 16605 for 16602) with the root on the surface
    (`MAT_HEIGHT` / 0) on the landing update; raise the loop bound to the
    A+3 length; the final 49 / height / location assertions stay;
  - **update** "loads apron taunt 234 and apron dive 271 …": the diver's
    root stays at the apron height until the clip ends, then `[49, 0, FLOOR]`
    as today; the floor target (standing, facing the apron) enters 45 on
    12626 or 12627 (DV-D11);
  - **keep** "takes the dive miss path if a target enters get-up after
    launch" (DV-D5's validity check); `diveAt` still reports one hit or one
    miss per row;
  - **new** standing: front → 12626, from behind (target yaw turned 180°) →
    12627; no damage on the contact update, damage on the target's next
    update;
  - **new** guard: target in 76 facing the dive → 76 step 3 on 12105, no
    damage, diver's miss Spirit; same target turned away → 45 / 12627;
  - **new** dazed: target in 51 hit from behind with A held and
    `rng.roll → true` → 104 and a miss; from the front → 45;
  - **new** lying, no pin (Austin 261 = 1616 on a face-up target): no effect
    before landing; on landing the diver plays 16636 at step 1, the target
    enters 99 on 12107 with one damage dispatch; then the diver ends in 48
    and the target in 49 with K incremented;
  - **new** auto-pin (a moveset with 261 = 1617, e.g. Big Boss Man or Dean
    Malenko, against a face-up target in 49): the launch is steered (root at
    landing within 1 cm of `aim − rotate((12, 0, 82), bodyYaw)`); on landing
    the pair enters 68 / 69 on entries 16603 / 12267; the target does not
    move; after 6 entry updates the diver's root / yaw equal the cover
    placement (±0.5 cm / ±0.5°); at the hold switch both play 12268 / 12269
    and the diver's root equals the `alignPair(12269, anchored)` result; one
    damage dispatch before the pin timer starts;
  - **new** no pin: the same dive on a face-down target → diver A+4 16606,
    target 99 on 12108; Austin's 264 (1617) on a face-up target outside →
    A+4 16606 and 99 on 12106;
  - **new** miss: 1617 with the target moved out of reach → A+3 16605, then
    49 face down, miss Spirit −10 and `lastDamage 25`.
- **`tests/combat/mat.test.ts`:** `startDivePin` refuses (returns null, no
  gap, no state change) for a face-down, sitting, outside or
  `pinAllowed: () => false` receiver; with a valid receiver the glide and the
  switch re-alignment behave as above and the existing kick-out / release
  clips play from the hold.
- **`tests/combat/animations.test.ts` / `tests/catalogs.test.ts`:** the 29
  file-map rows resolve; `clipDefinition(12105)` keeps the engine timing
  (`length 23`, `endCode 1`) and its frames equal
  `back-spinning-wheel-kick-strong-strike-counter`'s; each of the 27
  outcome files gives `timingSource: "dive-outcome-fallback"` with the
  `proposed_data.fallback_timings` length / end code; `clipGap` is null for
  all 52 files the spec plays (6 reactions, 19 A+1, 27 A+3 / A+4); the full
  catalog validates.
- **`tests/combat/strikeClips.test.ts`:** `strikeClipFiles(...)` contains
  12105, 12106, 12107, 12108, 12626 and 12627 for any roster.
- **`tests/save/wrestlers.test.ts`** "runs light and giant boundary
  profiles through a real turnbuckle dive …" only checks the 121 launch and
  exit and should pass unchanged. Any other test that asserts the dive's
  immediate 49 moves to the reaction states above.

### Browser test (`tests/browser-combat/strike-counter.spec.ts`)

1. **Update** "controlled turnbuckle dive hits at 370 cm and misses at
   371 cm …": at 370 cm, `receiverStateAtContact` is **45** and P2's
   readout shows `animation 12626` (Austin faces the dive); the dispatch
   count and health checks are unchanged; Rock still ends in 48. At 371 cm
   nothing changes.
2. **New** "turnbuckle Knee Drop hits a lying opponent at landing": Rock
   (261 = 1623 Knee Drop) perched as in (1); Austin lying face up in 49 on
   the dive line (`setEndPosture(20)`, `extendGetUp(200)`). Step until
   Rock's `121`/`123` step changes to 1: Rock on `animation 16644 / 0`,
   Austin `99` on `animation 12107`, one dispatch. Step until Rock is in 48
   and Austin back in 49.
3. **Checks:** no "Preview paused" text; `checkRuntime()`. Screenshots
   `dive-hit-45.png` and `dive-lying-99.png`.

The auto-pin is covered by unit tests: none of the preview's four
wrestlers has an in-ring pin dive (Rock and Taker 261 = 1623, Austin and
Kane 261 = 1616).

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
- **M10-08:** the 110 replays never enter 10, 99 or 113–125 (packet §9), so
  the replay gate is unaffected.

## Open questions

1. **DV-D7:** accept a glide that can turn the diver up to 180° in 6
   updates, or bound the auto-pin to ±45° of the ideal relative yaw (d)?
2. **DV-D8:** outside the ring, should an `0x200` dive (264) pin and let the
   referee refuse the count, or never pin (recommended)?
3. **DV-D5:** the source's lying-dive hit timing (vertical gate or not) is
   untraced; the recommendation keeps the hit test and moves only the
   effects.
4. **DV-D4:** 12107 / 12108 roll direction relative to the diver.
5. **DV-D9:** 1619 / 1623 (roll-off) and 1636 (tilted) as miss clips.
6. **DV-D10:** a dive into a pinning or holding pair "breaks that hold"
   (MOVEMENT §7.4); what both members play is untraced and not reachable in
   Singles.
7. **Packet:** Benoit Diving Headbutt (1630) never connects against a lying
   12520 in the replica; recheck after DV-D6.
