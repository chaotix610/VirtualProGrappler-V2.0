# Ground strikes spec (`97` / `98`, slots `209`–`216`, reactions `12901`–`12906`)

**Status: integrated (`GS-D1..GS-D13` approved and merged 2026-12-17, `e22b6e7b` / `7828c8fc`).**
Evidence: [ground-strikes packet](../animations/ground-strikes-packet.md)
(headless Blender 5.0.1, `analysis.json` with 21 passing checks, five contact
sheets, an engine probe and the M10-08 replays; reproducible with
`docs/animations/ground-strikes-packet/scripts/run_all.sh`). Every value this
spec cites is in `analysis.json`; the rows to copy into data files are in
`analysis.json → proposed_data`. The contract below has been run as a
run-time prototype (`scripts/ground_strikes_prototype.ts`) inside the real
`StrikePreview`, `Match`, `Reactions` and `Recovery`, and inside the M10-08
CPU rig (packet §§5, 9).

**Source status.**

- **Confirmed** (source tables and traced rules):
  - **Choosers** (HFSM §6.1 / §6.2, `nm-slot-map.csv`):
    - state 1 + B with the opponent lying within **120** and angle
      < **341** units of facing → **97**, slot **209 / 210 / 213 / 214** for
      face up / face down / sitting / sitting face down;
    - state 3 + B (not the whipped runner) within **130**, angle < **512**
      → **98**, slot **211 / 212 / 215 / 216**;
    - state 1 lists B as `34 / 97 / 41`, so 97 starts directly with no
      tap/hold wait;
    - a weapon turns 97 into 40 (out of scope).
  - **Handlers:** 97 / 98 / 40 share handler `0x80123bd4`, whose only static
    target is **99**; 99 sets only **49**.
  - **Hit types 2 / 4** (MOVE-SYSTEM §10.1): only lying targets, connecting
    **automatically** in the t3–t4 window when the two locations overlap
    (candidates within 460 cm, ascending player index).
  - **Clips:** `nm-engine-animations.csv` names **12901–12906** "hit while
    lying on the mat; by a ground attack; kind 1–3" (face up / other side),
    used by 99.
  - **Records:** all 138 ground-strike records (1118–1255) carry flags
    `0x2000` only, link 0, reaction class 0, location code 0. End codes are
    1, 2, 13, 20 and 46.
  - **Knockdown count:** K resets each state-1 update and adds 1 on every 49
    entry (HFSM §7.2).
- **Identified by the packet** [Measured]:
  - zero data gaps; every receiver file is the next record's actor;
  - the six reactions are in-place, 2–3 cm seams;
  - eight sitting / all-fours clips that look like hit reactions (§3.3);
  - the joint test connects in only 8–100 % of legal placements;
  - kneeling and lying endings match **12157** / **12153** within 4.3 cm;
  - the CPU never presses B near a lying opponent.
- **Not in any source table:**
  - how the source aligns the strike with the target;
  - which reaction a sitting or all-fours target plays;
  - which of kinds 1–3 is chosen;
  - whether 99 → 49 counts as a new knockdown;
  - what the attacker does after a drop.

  Every rule for those is **VPG design**.

## Clips and seams

| Use | Clip(s) | Seam / evidence (packet §) |
| --- | --- | --- |
| Lying hit, face up | **12901** kind 1 / 12902 / 12903 | start 2.8–2.9 cm from 12520, end 0.6–0.7 cm into 12877 / 12895, no root travel (§3.1) |
| Lying hit, face down | **12904** kind 1 / 12905 / 12906 | start 2.1–3.0 cm from 12521, end 0.6–1.0 cm into 12878 / 12896 (§3.1) |
| Sitting hit (VPG design) | 12204 / 12205 flat, 12218 / 12219 flinch | start 1.3–4.7 cm from 12202 (§3.3) |
| All-fours hit (VPG design) | 12229 / 12230 flat, 12243 / 12244 flinch | start 1.1–3.3 cm from 12227 (§3.3) |
| Attacker ends kneeling (code 2) | 79 → **12157** | ≤ 3.1 cm, ≤ 7.3° after the end turn; today's 12519 is 24–26 cm away (§6) |
| Attacker ends lying (20 / 46) | 79 → **12153** → 12157 | ≤ 4.3 cm, ≤ 5.1°; 12519 is 53–55 cm away (§6) |
| Attacker ends standing (1 / 13) | 48 → 12519 (today) | ≤ 2.9 cm (1), ~10 cm (13) |

## Decisions (awaiting approval)

- **GS-D1 Standing chooser (97).**
  - **Recommended:** in `StrikeInput.standing`, after the corner taunt, R and
    A and **before** `Strikes.requestStanding`, B (`down | pressed`) starts
    **97** when all of these hold:
    - **attacker:** controlled (GS-D12), unpaired, not on the apron
      (`LOCATION.RING` or `FLOOR`);
    - **focus:** a body that is `available`, in **49 or 99**, `posture.lying`,
      unpaired, in a location overlapping the attacker's;
    - **geometry:** horizontal pelvis distance **< 120** and
      `|angleDifference(bearing(attacker → focus pelvis), yaw)| < 341 · 360 / 4096`
      (29.97°);
    - **move:** `availableAttack(moveset, slot)` returns a move, with the
      slot from the focus posture: **209** face up, **210** face down, **213**
      sitting (end code 44), **214** sitting face down / all fours (45).

    Otherwise B falls through to today's `requestStanding` (34), so a press
    outside the window behaves exactly as now. The strike starts on the press
    update, with no 8-update tap/hold wait.
  - **Alternatives:**
    - (b) decide 97 inside 34 after the tap/hold wait (adds up to 8 updates
      of delay);
    - (c) any lying wrestler within range, not only the focus (the source
      chooser reads the opponent; in Singles this is the same).
  - **Open:** none.
- **GS-D2 Running chooser (98).**
  - **Recommended:**
    - in `StrikeInput.running`, replace today's
      `if(!target?.body || target.posture.lying)return false;` with a call to
      the ground chooser when the focus is lying;
    - the conditions are those of GS-D1 with distance **< 130**, angle
      **< 512** units (45°) and state **3** (never as the whipped runner,
      `run.bits & 0x20`), giving slots **211 / 212 / 215 / 216**;
    - if the chooser declines, `running` returns `false` as today (the run
      continues, and body contact at 66 cm stops it in 1);
    - the press window therefore runs from 130 cm down to 66 cm.
  - **Alternatives:** (b) 130 cm without a facing check (HFSM §6.2 as
    written; the slot map has the 512 limit).
  - **Open:** none.
- **GS-D3 Hit rule: automatic in the window.**
  - **Recommended:**
    - The first update with `inHitWindow(frame, t3, t4, length)` (same
      window rule as every strike) looks for a target in ascending player
      index: `posture.lying`, state **49 or 99**, unpaired, overlapping
      location, horizontal pelvis distance ≤ **460**. The first match is hit
      once (`connected = true`, step 2, as `Strikes`).
    - In Singles that is the stored focus whenever it is still down. A focus
      that got up (79 / 153 / standing) is missed.
    - No joint test: `jointStrikeConnects` must never receive record bytes
      20 / 21 (it throws on record 1172, and 1217 is the slot-214 move of 37
      reference movesets).
  - **Alternatives:**
    - (b) the stored focus only;
    - (c) `jointStrikeConnects` with list expansion: connects in 54 %
      (running) to 92 % of legal placements, 8 % for 1161 (packet §4.1);
    - (d) a 3D reach test from the strike joints to the target's torso.
  - **Open:** none (MOVE-SYSTEM §10.1 is explicit).
- **GS-D4 Steered contact.**
  - **Recommended:**
    - **Where to aim:** on the start update, take the aim point **A**, the
      point of the target's pelvis–upper-body segment (joints 1 → 3,
      horizontal) nearest the attacker's position, and set `begin =
      max(1, t3)`.
    - **Turn:** the attacker turns toward A by `angleDifference(bearing(A −
      position), yaw) / begin` on each of updates 1..begin.
    - **Glide:** it also moves by `shift / begin` on each of those updates.
      `shift` is A minus the predicted centroid of the record's strike joints
      at update `begin` (the clip's own root path, rotated by the progressive
      turn), capped at **6 cm per update** (`6 · begin`).
    - **Strike joints:** the record's points with 20 / 21 expanded through
      `diveStrikePoints` and duplicates removed.
    - **Measured** (packet §5): ≤ 2.5 cm from the torso line at the hit for
      all 132 runs (unsteered median 32 / 38 cm). The cap leaves ≤ 2.1 cm,
      except 1171 Dropkick to Knee from far placements (16.9 cm).
  - **Alternatives:**
    - (b) no steering (the hit still lands by GS-D3, but the strike visibly
      misses the body by 32–38 cm at the median and up to 116 cm);
    - (c) snap the attacker to an authored placement (none exists for these
      solo clips);
    - (d) steer the target instead.
  - **Open:** none.
- **GS-D5 Lying reaction: 99 with 12901–12906.**
  - **Recommended:** the hit calls the existing
    `Reactions.receiveLying(attacker, target, record, slot, file, match, …)`
    (99, damage once at step 0, 47 → `freshCut` and stays, 46 ignored).
    `kind` is chosen as follows:
    - **1** (12901 face up / 12904 face down) by default, and always when the
      attacker's clip ends down (end code 2 / 20 / 46);
    - for attackers that stay on their feet (end code 1 / 13): kind **2**
      (12902 / 12905) when the target's health at the hit is **< 64**, kind
      **3** (12903 / 12906) when **< 32**.

    Overlap supports kind 1 for drops: kinds 2 / 3 bounce the pelvis up to
    43 cm, into the falling attacker (+11 cm deepest vertex, packet §4.2).
    Not 12106–12108 (the dive hits roll 1.5 m).
  - **Alternatives:**
    - (b) always kind 1;
    - (c) a seeded combat-RNG pick among kinds 1–3 (costs one draw per hit);
    - (d) by record base damage.
  - **Open:** the source's kind selection.
- **GS-D6 Sitting and all-fours reactions.**
  - **Recommended:** a target with `posture.sitting` plays, through the same
    `receiveLying`:

    | Target | Base damage ≥ 4 (knocked flat) | Base damage < 4 (flinch, stays) |
    | --- | --- | --- |
    | sitting, front | 12204 | 12218 |
    | sitting, behind | 12205 | 12219 |
    | all fours, front | 12229 | 12243 |
    | all fours, behind | 12230 | 12244 |

    - **Front / behind:** `behind = hitFromBehind(target.yaw,
      strikeDirection(attacker.yaw, attacker.pelvis, target.pelvis))`.
    - **Ends:** flat clips end lying (20 / 21) and the target re-enters 49
      face up / face down; flinches end in 44 / 45 and it stays sitting / on
      all fours.
    - **Evidence:** the motion supports the side for 12204, 12218, 12219,
      12230 and 12244. 12205 and 12243 are not directional, and 12229 drifts
      10–16 cm forward (packet §3.3).
  - **Alternatives:**
    - (b) quartet A only (12204 / 12218 / 12229 / 12243, already timed; only
      12218 / 12243 need preloading; no new data rows);
    - (c) no sitting-specific clip: 12901 / 12904 after a pose snap (> 30 cm
      pop);
    - (d) by base-damage tiers instead of direction for the all-fours pair
      (12230 = crush, 12229 = collapse).
  - **Open:** the source's routing for sitting targets (no table row).
- **GS-D7 Get-up clock after the hit.**
  - **Recommended:**
    - The 99 → 49 re-entry stays a **new knockdown**: K + 1, new type-7 roll
      and B4, as DV-D4.
    - The new clock is then **never shorter than what was left at the hit**:
      the attacker's `receiveLying` call passes `keepGetUp = remaining`.
      After the re-entry, Reactions extends the clock by `remaining − new`
      when that is positive (`CombatTimers.extendGetUp`, the turnbuckle-climb
      precedent, MOVEMENT §7).
    - **Why:** measured, a fresh B4 after one ground strike is **0** at
      every health from 255 to 20 (K = 2, damage 2–10). Without the floor,
      hitting a downed opponent lets them up at once (packet §5).
  - **Alternatives:**
    - (b) DV-D4 unchanged (fresh B4 only; the target rises as soon as the
      reaction ends);
    - (c) no new knockdown (no K + 1, the clock simply continues);
    - (d) extend by the reaction length.
  - **Open:** whether the source counts 99 → 49 as a knockdown.
- **GS-D8 Attacker ending.**
  - **Recommended:** at the clip end apply `endTurn`, the location code and
    `setEndPosture(code)`, then:
    - **1 / 13** → **48** (today);
    - **2** (kneeling) → **79**, played as **12157 only**;
    - **20 / 46** (lying face up) → **79** through Recovery's lying get-up
      (12153 → 12157).

    `recoveryPlayback` gets one branch: state 79 with `!w.posture.lying` →
    `{file:12157, loop:false, rootMotion:true}`. The largest joint jump on
    the hand-off falls from 69–153 cm (through 48) to ≤ 27 cm (packet §6).
  - **Alternatives:**
    - (b) 48 for every code (today; a visible snap to standing);
    - (c) enter 49 for 20 / 46 and let the normal get-up clock run (the
      attacker stays down and can be hit; no source support).
  - **Open:** none.
- **GS-D9 Body push.**
  - **Recommended:** while the attacker is in 97 / 98, `Locomotion.physics`
    leaves the attacker and the stored target out of each other's body push
    (both directions). Walls and ropes still push, and other wrestlers still
    push both.
    - **Without the exemption:** the target slides up to 62 cm and the
      steered strike lands 22 cm (median) to 72 cm from the torso.
    - **With it:** the target moves only by its own reaction / get-up clips.
    - **After the strike:** the normal push separates the pair again (target
      slides 27 cm at the median, as when anyone stands beside a lying
      wrestler today).
  - **Alternatives:**
    - (b) keep today's push;
    - (c) also exempt the pair until they are 66 cm apart.
  - **Open:** none.
- **GS-D10 Miss.**
  - **Recommended:** if no target was hit by the clip end, the attacker's
    Spirit changes by the record's `missed_spirit_change` (VPG field
    `diveMissSpirit`; −3 / −2 / 0 by record, every ordinary strike family has
    0) [Inferred from the field's population]. There is no self-damage and
    no separate miss clip: none exists, and receiver files are other
    records' actors. The ending is GS-D8.
  - **Alternatives:** (b) no miss Spirit; (c) DV-D9's `lastDamage 25` as
    well (documented for dives only).
  - **Open:** none.
- **GS-D11 Preload.**
  - **Recommended:** `strikeClipFiles` includes the actor files of slots
    209–216 for every moveset in the match, plus the 14 reaction files of
    GS-D5 / GS-D6 in `sharedFiles`:
    - 12901–12906, 12205, 12218, 12219, 12230, 12243 and 12244 are new;
    - 12204 and 12229 are already listed.

    Cost: Austin +6 files / 582 KiB, worst pair +13 / 1,328 KiB, reactions
    1,254 KiB, about 6 % on top of today's 40–45 MiB (packet §8).
  - **Alternatives:** (b) on-demand loading through `loadingMoves` on the
    press (one update of hold, as paired moves).
  - **Open:** none.
- **GS-D12 CPU stays frozen.**
  - **Recommended:** the chooser requires `w.control.kind === "human"`, the
    `selectGetUp` precedent. Two independent locks keep the CPU out:
    - the gate;
    - `cpu/actions.ts`: `legalActions` never offers a strike at a lying focus,
      so the CPU never presses B in range (packet §9).

    All 110 M10-08 replays stay byte-identical with the feature on (also
    with the gate removed).
  - **Opt-in later** (exact rules, not part of this contract):
    1. add `groundStrike: boolean` to `CapabilityCertificate`, default
       `false`; `buildHostCapabilityCertificate` sets it only when every 209–216
       actor file of the moveset and the 14 reactions are loaded;
    2. a legal action `groundStrike` in `legalActions` when the focus is in
       49, distance < 120 (or running < 130), |angle| < 341 (512), with B as
       the single pad word;
    3. relax the chooser gate to `human || certificate.groundStrike`;
    4. M10-08 compares each run with its own replay, not with a stored trace.
       Re-run all 110 and record that CPU-vs-CPU traces now differ from
       today's (parity broken by design), and add a directed CPU case like
       packet §9.
  - **Alternatives:** (b) allow the CPU now (traces change wherever the CPU
    is near a lying opponent, which is today never in the gate).
  - **Open:** none.
- **GS-D13 Effects and scope.**
  - **Recommended:**
    - **Effects:** damage, Spirit, KO and bleed come from the record through
      `receiveLying` → `strikeDamage` → `applyStrikeHit` (1154 KO 5, 1155 KO 3
      bleed 3, 1162 KO 1). One strike counts one `strikeEffects`.
    - **No pin, no guard interaction:** no record has `0x200`, and a lying
      target cannot guard.
    - **No hit count change:** 99 is not an ordinary reaction.
    - **Out of scope:** weapon state 40, stomps on a pinner 41 / 42 (slots
      222 / 223), apron strikes 31–33, multi-man candidates beyond Singles.
  - **Open:** none.

## Integration contract (for the TypeScript worker, after approval)

Mark every rule in code with `// VPG design: GROUND-STRIKES-SPEC GS-Dn.` or,
for data without a source row, `// UNVERIFIED: GROUND-STRIKES-SPEC GS-Dn.`
The contract assumes the recommended choices; a different approved
alternative changes only the rows it names. Exact values are in
`docs/animations/ground-strikes-packet/analysis.json → proposed_data`.

### Data

1. **`data/animations/animation-file-map.json`** (GS-D6)
   - Add the 4 rows of `proposed_data.file_map_additions` in file order:
     `12205 → unnamed-12205`, `12219 → unnamed-12219`,
     `12230 → unnamed-12230`, `12244 → lying-on-the-mat-12244`.
   - Append to `description`: "The ground-strikes packet (GS-D6) adds the
     sitting / all-fours hit candidates 12205, 12219, 12230 and 12244,
     verified from their embedded GLB file fields."
2. **`data/animations/animations.json`** (GS-D6): add the 3 objects of
   `proposed_data.catalog_additions` verbatim (`unnamed-12205`,
   `unnamed-12219`, `unnamed-12230`; `group: "shared"`,
   `directory: "unidentified/unnamed"`, one UNVERIFIED note each) after the
   existing `unnamed-*` shared entries in id order. Update catalog-size
   assertions (today 4,030 entries / 898 shared / 522 file-map rows).
3. **`data/schemas/*`, `data/reference/*`:** no change.

### Source

4. **`src/data/combat/animations.ts`** (GS-D6)

   ```ts
   // UNVERIFIED: GROUND-STRIKES-SPEC GS-D6. No timing row: GLB played half-frames; end code from the end pose.
   const groundReactionFallbacks:ReadonlyMap<number,{length:number;endCode:number;endTurn:number}>=new Map([
     [12205,{length:26,endCode:20,endTurn:0}],[12219,{length:16,endCode:44,endTurn:0}],
     [12230,{length:18,endCode:21,endTurn:0}],[12244,{length:16,endCode:45,endTurn:0}],
   ]);
   ```

   Add `groundReactionFallbacks.has(file)` to `clipGap`, `?? groundReaction`
   to the `fallback` and `endTurn` chains of `clipDefinition`, and
   `"ground-reaction-fallback"` to `ClipDefinition.timingSource` and its
   expression.
5. **New `src/data/combat/groundStrikes.ts`** (GS-D1, D2, D5, D6, D8)

   ```ts
   // VPG design: GROUND-STRIKES-SPEC GS-D1/D2. nm-slot-map.csv 209-216: range in cm, facing limit in 4096ths of a turn.
   export const GROUND_STRIKE_WINDOW = Object.freeze({ 97: { range: 120, facing: 341 }, 98: { range: 130, facing: 512 } });
   export const groundStrikeSlots: readonly number[] = Object.freeze([209, 210, 211, 212, 213, 214, 215, 216]);
   export function groundStrikeSlot(state: 97 | 98, p: { sitting: boolean; faceDown: boolean }): number {
     return (state === 97 ? (p.sitting ? 213 : 209) : (p.sitting ? 215 : 211)) + (p.faceDown ? 1 : 0);
   }
   // VPG design: GROUND-STRIKES-SPEC GS-D5. Kind 1/2/3 by file; nm-engine-animations.csv "hit while lying ... by a ground attack".
   export const LYING_GROUND_REACTION = Object.freeze({ faceUp: [12901, 12902, 12903], faceDown: [12904, 12905, 12906] });
   // VPG design: GROUND-STRIKES-SPEC GS-D6. [flat, flinch] x [front, behind].
   export const SITTING_GROUND_REACTION = Object.freeze({
     sitting: { flat: [12204, 12205], flinch: [12218, 12219] },
     allFours: { flat: [12229, 12230], flinch: [12243, 12244] },
   });
   export const SITTING_FLAT_DAMAGE = 4;
   export const groundReactionFiles: readonly number[] = Object.freeze([12204, 12205, 12218, 12219, 12229, 12230, 12243, 12244,
     12901, 12902, 12903, 12904, 12905, 12906]);
   export function groundReactionFile(target: { sitting: boolean; faceDown: boolean }, attackerStaysUp: boolean,
     behind: boolean, baseDamage: number, health: number): number;   // the tables above; attackerStaysUp = end code 1 or 13
   // VPG design: GROUND-STRIKES-SPEC GS-D8.
   export function groundStrikeNextState(endCode: number): 48 | 79 { return endCode === 2 || endCode >= 20 ? 79 : 48; }
   ```

6. **`src/data/combat/strikeClips.ts`** (GS-D11)
   - Add `...groundStrikeSlots` to the slot list `strikeClipFiles` reads
     (beside `soloStrikeSlots`).
   - Add 12205, 12218, 12219, 12230, 12243, 12244 and 12901–12906 to
     `sharedFiles` with `// VPG design: GROUND-STRIKES-SPEC GS-D11.`
     (12204 / 12229 are already there for RA-D14).
7. **`src/game/combat/types.ts`:** `STATE.GROUND_STRIKE = 97`,
   `STATE.RUNNING_GROUND_STRIKE = 98`.
8. **New `src/game/combat/groundStrikes.ts`** (GS-D1–D5, D8–D10, D12): class
   `GroundStrikes`.

   ```ts
   export interface GroundStrikeOptions {
     readonly states: StateRegistry; readonly clips: ClipLibrary; readonly catalog: CombatCatalog;
     readonly reactions: Reactions;
     readonly afterUpdate: (w: Wrestler, m: Match) => void;          // Locomotion.physics
     readonly allowed: (w: Wrestler) => boolean;                      // GS-D12: w.control.kind === "human"
     readonly health: (w: Wrestler) => number;                        // condition snapshot
     readonly getUpRemaining: (w: Wrestler) => number;                // GS-D7
     readonly missSpirit: (w: Wrestler, amount: number) => void;      // GS-D10
   }
   export class GroundStrikes {
     constructor(options: GroundStrikeOptions);   // defines 97 / 98 under "Attacking.GroundStrikes"
     standing(w: Wrestler, m: Match): boolean;    // GS-D1; true = started
     running(w: Wrestler, m: Match): boolean;     // GS-D2
     pushExempt(w: Wrestler, other: Wrestler): boolean;   // GS-D9: true while either is the other's live 97/98 partner
     activeMove(w: Wrestler): ActiveMoveIdentity | null;  // same shape as Strikes.activeMove
   }
   export function groundStrikeJoints(record: MoveRecord): readonly number[];  // 20/21 via diveStrikePoints, deduplicated
   ```

   - **`start`:**
     - store `{target, move, timing, begin, turn, step, connected:false}`;
     - `match.setState(w, 97 | 98)`;
     - `enter` plays `move.master.actorFile` (no loop, root motion) at frame
       0;
     - the press update runs one `update` immediately, as
       `Strikes.advanceStarted`.
   - **`update`:**
     1. save `previousPosition` / `previousYaw`;
     2. while `elapsed < begin`, add `turn` to the yaw and `step` to the
        position (GS-D4);
     3. advance the player and add its rotated root delta;
     4. in the window, the first valid candidate (GS-D3) gets
        `receiveLying(w, t, record, slot, groundReactionFile(…), m,
        {keepGetUp: getUpRemaining(t)})`, followed by
        `m.setState(w, w.state, 2)`;
     5. at the end: `endTurn`, `loc.applyCode`, `setEndPosture(code)`; if
        nothing was hit, `missSpirit(w, record.diveMissSpirit)`; then
        `setState(w, groundStrikeNextState(code))`;
     6. `afterUpdate`.
   - **`exit`** clears the instance and the push exemption.
   - A press while the clip is not loaded is a code error (GS-D11 preloads),
     not a gap.
9. **`src/game/combat/strikeInput.ts`** (GS-D1, D2)
   - Add a ninth optional constructor argument
     `ground?: { standing(w, m): boolean; running(w, m): boolean }`.
   - In `standing`, before the B line:
     `if((w.pad.down|w.pad.pressed)&BUTTON.B && this.ground?.standing(w,match))return true;`
   - In `running`, replace the lying early return with
     `if(!target?.body)return false; if(target.posture.lying)return this.ground?.running(w,match) ?? false;`
     and drop the "later chooser" comment.
10. **`src/game/combat/locomotion.ts`** (GS-D9)
    - Add `readonly pushExempt?: (w: Wrestler, other: Wrestler) => boolean`
      to `LocomotionOptions`.
    - Add `&& !this.options.pushExempt?.(w, other)` to the `others` filter in
      `physics`.
11. **`src/game/combat/reactions.ts`** (GS-D7)
    - `receiveLying(…, match, options?: { keepGetUp?: number })` stores
      `keepGetUp` on the reaction.
    - When `lyingHit` ends and the target re-enters 49, call
      `this.options.keepGetUp?.(w, kept)` after `setState(w, 49)`.
    - New `ReactionOptions.keepGetUp?: (w, updates) => void`. Dives pass
      nothing, so DV-D4 is unchanged.
12. **`src/game/combat/strikeCombat.ts`**
    - Construct `GroundStrikes` after `Reactions` (`states`, `clips`,
      `catalog`, `reactions`, `afterUpdate`, plus the options' new
      `groundStrike` hooks).
    - Pass `{standing, running}` as the ninth `StrikeInput` argument, and
      expose `readonly groundStrikes`.
    - Add to `StrikeCombatOptions`:
      `groundStrike?: { allowed; health; getUpRemaining; missSpirit }`.
13. **`src/ui/combat/strikePreview.ts`** (GS-D7–D10, D12)
    - **`Locomotion` options:**
      `pushExempt:(w,o)=>this.combat?.groundStrikes.pushExempt(w,o) ?? false`.
    - **`StrikeCombat` options** (`groundStrike`):
      - `allowed: w => w.control.kind === "human"`;
      - `health: w => this.condition.snapshot(w).health`;
      - `getUpRemaining: w => this.timers.snapshot(w).getUp`;
      - `missSpirit: (w, n) => this.spirit.change(w, n)`.
    - **`Reactions` options:** `keepGetUp: (w, kept) => { const now =
      this.timers.snapshot(w).getUp; if (kept > now)
      this.timers.extendGetUp(w, kept - now); }`.
    - **`recoveryPlayback`:** before the posture branch add
      `if (state === 79 && !w.posture.lying) return {file:12157,loop:false,rootMotion:true};`
      (GS-D8).
    - **`activeMove`:** add `?? this.combat.groundStrikes.activeMove(w)`
      after `this.combat.strikes.activeMove(w)`.
14. **`src/game/combat/cpu/*`:** no change (GS-D12). Add a comment at the
    lying-focus exclusion in `actions.ts` pointing to GS-D12's opt-in rules.

### Unit tests

- **New `tests/combat/groundStrikes.test.ts`**:
  - **Choosers, from a real `StrikePreview` with `VirtualPad` B:**
    - standing **119.9 / 120** cm and **341 / 342** units;
    - running **129.9 / 130** and **511 / 512**;
    - each posture → slots 209–216;
    - refused on the apron, for a whipped runner, for a target in 79 / 153 or
      paired, and for a CPU-controlled attacker (B falls through to 34 /
      `running` returns false).
  - **`groundStrikeJoints`:** 1172 / 1217 → `[9,11,12,17,16,19]`, 1143 →
    `[8,6,7,15,13,14]`; `jointStrikeConnects` is never called.
  - **Steering:** Austin's 1118 from 90 cm beside a face-up target hits at
    update 31 with the strike centroid ≤ 3 cm from the torso line; the shift
    per update ≤ 6 cm.
  - **Hit:** exactly one `receiveLying` per strike, step 2 on the hit
    update, one `strikeEffects`, the record's damage; a target that rises
    before t3 is missed, and Spirit changes by `diveMissSpirit` (50 → 47 for
    1118).
  - **Reactions:** the GS-D5 / GS-D6 table, including health 63 / 64 and
    31 / 32 with 1142 (code 1) and with 1118 (code 2, always kind 1),
    base damage 3 / 4, front / behind.
  - **Endings:**
    - 1142 → 48 → 1;
    - 1118 → 79 on 12157 → 48;
    - 1125 → 79 on 12153 then 12157;
    - the largest joint jump on the 97 → 79 hand-off ≤ 30 cm.
  - **Push:** with a lying target 40 cm away the target does not move while
    97 plays and is pushed again after it ends.
  - **GS-D7:** clock 100 before the hit → ≥ 100 − (updates elapsed) after
    re-entry, with K = 2.
- **`tests/combat/animations.test.ts`** (or the catalog test that counts
  entries): the four fallback rows give `timingSource
  "ground-reaction-fallback"`, `clipGap` null; the catalog / file-map counts
  are +3 / +4.
- **`tests/combat/strikeClips.test.ts`:** Austin's preload adds 16545,
  16523, 16561, 16171, 16214, 16554 (actor files of slots 209–216: 1118,
  1149, 1150, 1186, 1217, 1163; packet `facts.records[*].actor_file`; take
  them from there again if a moveset changes) and the 12 new reaction files.
- **`tests/combat/reactions.test.ts`:** `receiveLying` with `keepGetUp`
  extends the clock after 49; without it (dives) the clock is the fresh B4.
- **`tests/combat/cpuIntegration.test.ts`:** add the packet's directed case.
  A hard CPU standing 90 cm from and facing an idle wrestler lying in 49
  (four postures, 240 updates) never enters 97 / 98. The 110 replays are
  unchanged.

### Browser test (`tests/browser-combat/strike-counter.spec.ts`)

Real input through the preview's keyboard bindings (B = `Escape`, Run =
`KeyK` with a direction). Lay Austin down as the dive test does
(`setState(austin, 0)`, `setEndPosture(code)`, `setState(austin, 49)`,
`timers.extendGetUp(austin, 200)`). Move Taker and Kane 2 m away.

1. **New** "real B next to a lying opponent plays the Rock Stomp and 12901":
   - **setup:** Austin face up (20); Rock 90 cm beside his torso, facing it;
     `control(page, 0)`;
   - **press:** `tap(page, "Escape")`: Rock `97` on `animation 16543`;
   - **hit:** step to the window: Austin `99` on `animation 12901`, one
     strike effect, health 253;
   - **after:** Rock `48` then `1`; Austin back in `49`;
   - screenshot `ground-strike-97.png`.
2. **New** "real running B plays the People's Elbow and Rock gets up
   through 12157":
   - **setup:** Austin face up 3 m ahead; Rock runs (`ArrowRight` + `KeyK`);
   - **press:** `Escape` once the readout distance is < 130 cm: Rock `98` on
     `animation 16563`;
   - **hit:** Austin `99` on `12901`;
   - **after:** at the clip end Rock is in `79` on `animation 12157`, then
     `48` / `1`;
   - screenshot `ground-strike-98.png`.
3. **New** "real B facing away from a lying opponent still throws a standing
   strike": Rock turned 180° → `34`, no strike effect, Austin stays `49`.
4. **New** "real B at a sitting opponent plays the sitting flinch": Austin
   `setEndPosture(44)`; Rock in front of him (slot 213 = 1203 Rock Stomp,
   base damage 2) → Rock `97` on `16210`, Austin `99` on `12218`, then back
   to `49` sitting.
5. **Checks:** no "Preview paused" text, `checkRuntime()` and no alert.

### Gate

```sh
npx vitest run --maxWorkers=2
npm run typecheck
npx vite build --outDir <temporary dir> --emptyOutDir
npm run test:browser          # production Chromium suite (rebuilds tracked dist/)
npm run test:browser:combat   # development combat Chromium suite
bash docs/animations/ground-strikes-packet/scripts/run_all.sh   # optional: re-measure with the integrated engine
```

- **Baseline:** 1,614 Vitest tests in 81 files, 68 development-combat and 24
  production Chromium tests, 529 certificates. New tests add to these
  counts.
- **Browser runs:** export `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to the
  installed Chromium.
- **`dist/`:** restore the tracked copy after `npm run test:browser`, or
  leave the browser suites to the coordinator.
- **M10-08:** the 110 replays never start a ground strike (packet §9), so
  the gate is unaffected. The prototype ran inside the gate's own
  assertions, byte-identical in all 55 matchups.

## Open questions

1. **GS-D6:** the source's reaction for a sitting / all-fours target in 99.
   The recommendation uses eight measured candidates; alternative (b) needs
   no new data rows.
2. **GS-D7:** does 99 → 49 count as a new knockdown in the source? The
   recommendation keeps K + 1 but never lets the clock shrink.
3. **GS-D5:** the source's selection among kinds 1–3.
4. **GS-D4:** running drops whose strike lands past 130 cm (1152, 1161, 1162)
   are steered backwards by up to 137 cm. Accept that, or require a minimum
   start distance for those records?
5. **Ropes:** long drops carry the attacker up to 2.84 m (1161). The wall
   push keeps the joints inside the ropes with no minimum radius in 97 / 98;
   a browser check near the ropes is not part of this contract.
