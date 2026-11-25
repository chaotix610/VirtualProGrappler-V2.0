# Move System

How a button press becomes a move, an animation, damage and the next state, and which document owns each step.

This page owns the pieces no other document does: time, input, the slot and moveset model, the move lifecycle, strikes, the Spirit economy and pins. For everything else it points to the owning document. The [implementation decisions](IMPLEMENTATION-DECISIONS.md) record agreed VPG changes and unresolved conflicts.

>
> **Status tags**: **[Confirmed]** · **[Data]** read from the tables · **[Inferred]** reasoned, not proven · **[Unverified]** not checked yet.
>
> **Naming.** States and slots by number, with a name beside them: "state 45 (hit by a strike)", "slot 205 (strike at a runner)".
>
> **Implementation status, 2026-10-26:** milestones 1–3, 6 and the milestone-7 reversal slice are implemented. Strike/reaction/guard/counter handlers, the grapple/timer/recovery core and lock-up/grapple reversals and running Roll/Cartwheel are built. Milestones 4–5 remain incomplete: the approved 15021/15023 placements need integration validation and browser review; contact/lock-up/recovery source inputs remain missing. Milestone 8 now has ground grapple/rollover/pin/submission handlers, hold playback, escape timers, wrench damage and defeat callbacks; missing production selectors/referee integration and cross-spec questions keep it incomplete. Paired 108/109 selector/placement, whip/carry reversals, running L evade and apron/top-rope/winner taunt triggers remain source/milestone-9/director work. See the [project handoff](../HANDOFF.md) for installed leaves, validation and next steps.

**Kickoff revision, 2026-10-21.** User-approved controls and implementation
choices are marked **VPG design**. They override exported No Mercy input prose;
the research data and catalogs remain unchanged during this documentation pass.

---

## 1. The Documents

|Document|Owns|
|---|---|
|**MOVE-SYSTEM.md** (this page)|time, input, the slot and moveset model, the move lifecycle, strikes, the Spirit economy, pins|
|**HFSM-BLUEPRINT.md**|the state machine: states and steps, transitions, the engagement object, get-up and stun timers, the per-state slot choosers|
|**MOVEMENT.md**|ring geometry and location, walking, running and rebounds, collision and push-out, ring transit, the turnbuckle and dives|
|**REVERSALS.md**|every reversal and counter: lock-up rolls, variants, the guard, strike and whip counters, giants|
|**DAMAGE-SYSTEM.md**|health, max health, joint stamina, the damage formula, submissions, KO, bleeding|
|**PARAMETERS.md**|the ten offense/defense values and the other wrestler profile fields|
|**Match director** and **CPU** documents (to come)|pins and counts, results, run-ins, the guest referee; the CPU controller that writes a virtual pad|

The `nm-*.csv` files are in `data/reference/no-mercy/`. Only `src/data/` may read them. Preserve them during the kickoff build; eventual migration/removal follows HFSM-BLUEPRINT.md §9.

|Data file|Holds|
|---|---|
|`move-slots.json` v3|No Mercy's 291 moveset slots: what fills each, how it's triggered, its inputs and conditions|
|`moves.json` v3|the move catalog (1,543 No Mercy moves): names, positions, eligible `slot_ids`, power grades, animation files|
|`data/reference/no-mercy/_all-wrestlers.json`|the available 64-wrestler roster: 49 profile fields, 157 stored moveset slots each and costume indices covering the 256 CSV entries|
|`nm-move-data.csv`|all 2,136 No Mercy damage records: damage, parts, joint damage, spirit, flags|
|`nm-move-timing.csv`|both animations of every record: length, end code, grab/hit window, reversal frame, location switch|
|`nm-player-states.csv`|No Mercy's 211 wrestler states|
|`nm-slot-map.csv`, `nm-reversal-variants.csv`|the slot map and the reversal variant table|
|`nm-master-moves.csv`, `nm-resolved-movesets.csv`|master id → record and animation files; every roster wrestler's moveset after load|
|`nm-strike-hits.csv`|per strike record: striking joints, reaction class, light and heavy animations, knockdown and knockback|
|`nm-engine-animations.csv`, `nm-movement.csv`, `nm-ring-geometry.csv`|engine animations, speeds and ranges, and the ring's walls (MOVEMENT.md)|
|`animations.json`|the GLB animation catalog and paired-clip placement|

---

## 2. Time [Confirmed]

- The match logic runs **30 updates per second**. The match clock rolls one second every 30 updates.
- Animations advance **one half-frame per update**, so an animation's length in half-frames is its length in updates. `played_half_frames` in `animations.json` is already in updates.
- Every timer in these documents is in updates (÷ 30 = seconds).
- **VPG design rule:** run the game logic on a fixed **30 Hz** tick and render at the display rate, interpolating between ticks. That way No Mercy's timers can be used unchanged.
- **Random numbers:** one draw is a uniform integer 0–999 from the match's seeded generator. No Mercy draws from a 32-value pool (REVERSALS.md); copying the pool only matters for move-for-move replay parity.
- **VPG generator choice:** use **PCG32 XSH-RR**, an unsigned 64-bit seed and a fixed stream selector of **54**. Use the reference seeding procedure and explicit unsigned-width arithmetic. Produce bounded draws with rejection sampling, not a biased remainder of every 32-bit output. Verify raw output against the [PCG reference implementation](https://www.pcg-random.org/using-pcg-c-basic.html). No random draw is consumed for a probability gate that exits without rolling. This is an authorized implementation choice, not a claim about No Mercy's generator.
- **Update order:** each wrestler takes one turn per update, and the first player moves up by one every update. Engaged pairs go first. **[Confirmed]** VPG uses zero-based internal indices, starts the first tick at index 0 (displayed player 1), then rotates after each tick. The full order is in HFSM-BLUEPRINT.md §2. It decides, for example, whether a strike's damage lands this update or next (§10.2).
- **VPG timing decision:** use the research CSV length for gameplay. Sample the GLB at its normal rate and hold its final sample for any extra gameplay update. Never stretch a clip to reconcile a longer CSV duration (§13.2).
- **VPG motion decision:** use actual GLB joint/root samples, preserving the supplied trajectory even where its net displacement differs from the CSV summary (MOVEMENT.md §5.3).

---

## 3. Input [Confirmed]

### 3.1 Buttons

The game reads a **virtual N64 pad**. `control-mappings.json` binds it to keyboard, mouse or gamepad.

|Button|Main uses|
|---|---|
|**A**|grapple: grab attempt, ground grapple, move choice in a lock-up, dives|
|**B**|strike; move choice in a lock-up|
|**R / Block**|guard (held) against strikes; pick up; cancel climbing/perching and climb down; Roll/Cartwheel while running (6, slot 208); break off a lock-up (alone, as the attacker)|
|**L / Evade**|grapple defense (a timed press, 107); separate duck-around evade while running (state/clip mapping open); corner hang in a lock-up; reversal press|
|**C‑Down**|run; held at diagonal floor-to-ring slide-in completion resumes running toward the corresponding ring corner (MOVEMENT.md §4.7); Irish whip inside a lock-up|
|**C‑Up**|**ring transit**: tap versus hold chooses apron versus full ring/floor transit while walking; pressed at rope contact while running leads to the apron (MOVEMENT.md §§4.7, 6). In a lock-up: tag and partner options; shoulder carry from behind|
|**C‑Left**|roll a lying opponent over; spin a dazed one; act on one stuck in the corner (HFSM-BLUEPRINT.md §6.1)|
|**C‑Right**|cycle focus by opponent distance while free to act, climbing or perched (MOVEMENT.md §2.7); the separate lock-up move-pick option remains untraced|
|**D‑pad**|world-relative cardinal movement; in-ring diagonals aim at corners, outside diagonals use world directions; direction part of a move choice|
|**Stick**|taunts; specials (Special!). "Tilted" means past 41 on either axis: a level, not a flick|

Reversal and counter presses accept **A, B, L or R**. **[Confirmed]**

The CPU fills a virtual pad that feeds the same input code, so it faces the same windows, rolls and timers. **[Confirmed]**

The revised focus, running defenses and transit entries in this table are
**VPG design**. The numerical state/slot identity of the new L running evade is
still missing; do not reuse state 6/slot 208 for both running defenses.

### 3.2 Input Words

Each update the game keeps a 10-sample history and derives:

|Word|Meaning|Who reads it|
|---|---|---|
|**down**|held this update|standing actions|
|**pressed**|went down since the preceding sample, including a latched press already released by this sample (VPG design)|edge-triggered actions; the shoulder-carry escape|
|**down or pressed, this or last update**|a one-update grace|the lock-up move choice|
|**down last update**|held last update|—|
|**stick**|tilted, plus x/y|taunts, specials|

**VPG pad sampling:**

- Each virtual stick axis is an integer **−80 through +80**. Clamp normalized
  device axes to −1…+1, scale by 80 and round to the nearest integer, with exact
  half-way values rounded away from zero. Digital stick bindings supply ±80
  (100% deflection). Preserve positive virtual y for stick-up when adapting
  a device whose vertical axis has the opposite sign.
- The stick is **tilted when `abs(x) > 41` or `abs(y) > 41`**. This is a level,
  not a fresh edge. The mapper's current gamepad direction threshold must not
  replace the combat pad's numeric stick test.
- For opposing D-pad inputs, the **most recently pressed held direction wins
  per axis**. Releasing it exposes the older opposing direction if still held.
  This permits orthogonal directions together for diagonals.
- Latch observed button press edges until the next simulation sample. A press
  and release entirely between ticks sets `pressed` while leaving `down` clear;
  do not manufacture an extra held sample. Include that press in the recent
  input word and tap decision.
- Human device adapters extend the existing `src/game/VirtualController.ts`
  and use `src/data/controls.ts` bindings. Keep menu behavior intact. States
  consume only virtual snapshots/words; future CPU pads use the same sampler.

### 3.3 Tap and Hold

- **Hold** = the button was down in all of the last **8** samples (8 updates). Released earlier = **tap**.
- A grab held 8 updates is **strong**; a tap is **weak**. The strength is set when the attempt starts and decides the lock-up's slots, the attacker's pick time and the reversal health multiplier.
- A B held 8 updates is a **strong strike**.
- **C-Up** uses the same **8-update threshold** (about 0.27 seconds) for the
  walking transit choices in MOVEMENT.md §6.1. Release before that threshold is
  a tap; reaching it is a hold. **VPG design**

### 3.4 Mashing

- **Accepted presses**: at most one every 3 updates.
- **Get-up, stun and submission-escape timers**: every 4th accepted press takes 1 extra update off.
- **Pins**: a separate table by referee count (§9).

For stun/get-up duration formulas, the approved VPG rule is to floor the final
result and then clamp to zero, retaining intermediate fractions and applying
location multipliers first (Blueprint §§7.1–7.2). The pin/submission below-zero
termination question remains open.

---

## 4. Slots and Movesets

### 4.1 Slot Numbers

Slots are **No Mercy's moveset slot numbers**: 1–291 in `move-slots.json` v3, with each wrestler holding a move (or nothing) in each. The `slot_id`s are readable names; the number is the key.

### 4.2 Where Each Slot's Move Comes From [Confirmed]

At match setup the loader builds each wrestler's slots in five steps.

|Step|Slots|Source|
|---|---|---|
|**1. Stored**|157|the wrestler's moveset file (the **Wrestling** style list; the Combo list, which no roster wrestler uses, has 159)|
|**2. Fixed**|13|the same move for every wrestler: 154, 159, 161, 220, 221 and the eight ground reversals 237–251 (odd)|
|**3. Derived**|95|slot base + k gets the base move's family member **master + 2k** (table below)|
|**4. Continuation**|one per hold|every slot whose record is a hold (pin, submission, carry) gets an extra slot, 292 and up, holding **master + 1**: the repeating part|
|**5. Capability bits**|—|each filled special or flying slot sets a bit in the profile. The input handlers only offer a move when its bit is set|

**Milestone-3 reference setup (VPG design):** the user approved explicit
lookups for the 13 fixed masters and 273 observed filled-continuation parents
in `data/combat/reference-setup.json`. Allocate continuations in ascending
source-slot order starting at 292; repeated masters get separate slots. Eight
additional pin-ending masters (12320, 12420, 12440, 12470, 12480, 12490, 12520,
12530) reserve **empty** continuation slots because master + 1 is absent.
Preserve these holes: Steve Austin's slot 321 is empty and his final
continuation is 322. This matches the expected-results export; do not invent
missing masters or compress the numbering.

The legacy capability bit positions remain unavailable. The approved VPG API
uses **numeric slot availability** (`ReadonlySet<number>`) for filled base
slots instead of inventing packed bit positions. Continuation slots are not
base capabilities.

|Derived from base slots|k|What they are|
|---|---|---|
|5, 10, … 60|1–4|front lock-up reversal variants (6–9 … 61–64)|
|108, 113, 118, 123|1–4|turnbuckle-front reversal variants|
|130, 132, 134, 136|1|turnbuckle-back reversals|
|159, 161|1|giant-fallback reversals (160, 162)|
|86, 88, 90, 92, 94, 96|1|the **throw half** of a whip or double-team catch (87 … 97)|
|186, 188 … 202|1|the strike-counter version the **defender** plays (187 … 203)|
|287|1–4|variants of 287 (288–291)|

- **Move families**: a move's records are numbered by **master id**. The move itself is master, its continuation half master + 1, its reversal variants master + 2, + 4, and so on.
- **Animations**: the attacker's animation file is `file 496[master] + 13090`; the receiver's is the next file.
- **Unused**: 24 slot numbers are never filled. 12 stored slots are never played by the match code (71, 72, 82, 83, 129, 139, 153, 225, 252–255); 224 and 226 are for entrances.
- **Capability examples**: no flying slot means the wrestler can't climb at all; no 270 means no second-rope attack.

### 4.3 VPG Movesets (VPG design rule)

- A VPG moveset stores the **157 stored slots** only: slot number → move. The loader builds the other 95 + 13 + continuations, exactly as No Mercy does.
- Deriving needs each move's **master id** and family. `nm-master-moves.csv` supplies them: master id → record and animation files. A family is a block of ten master ids (the move, + 1 its continuation, + 2k its variants). **[Data]**
- **Checked on the whole roster**: applying §4.2 to the stored slots reproduces `nm-resolved-movesets.csv` exactly for all 256 roster entries: every derived slot is master + 2k of its base, every continuation is master + 1, and every empty derived slot is one whose family member doesn't exist. **[Data]**
- Several masters can share one record, so always join **master → record**, never record → master.
- A master whose animation file comes out as 13090 / 13091 has **no animation**.
- **VPG design:** an attempted attack with this no-animation sentinel is unavailable. Stay in standing state **1**, without starting an attack or generating a hit. Keep its resolved moveset assignment; this policy also applies to the repaired Chop 01 assignments below.
- Use **`data/reference/no-mercy/_all-wrestlers.json`**, replacing the missing `_all-wrestlers_min.json`. Each of its 64 wrestlers has 157 `moveset.slots` entries, including empty assignments, and 49 `profile.allParams` fields. Join nonempty `animationFile` values to move records and validate uniqueness rather than using move names or listed damage grades.
- `rosterIndex` and `costumeIndices` map those wrestlers to the 256 reference entries. Each wrestler's four costume entries have identical resolved movesets. Only `src/data/` reads the roster, and the resolved CSV remains the comparison oracle, not the source of stored slots.
- The supplied roster has 53 assigned Chop 01 entries whose `animationFile` is null. The user approved explicit wrestler-id/slot → master **4760**, record **771** repairs in `reference-setup.json`. This is a filled **no-animation sentinel** assignment, not an invented clip. Apply the repair at the reference-import boundary; do not guess from move names or change the reference roster.

### 4.4 Who Picks the Slot [Confirmed]

There's no single slot resolver. **Each state's handler picks the slot** from the inputs it reads, the opponent's state, distance and angle, Special! and the capability bits. The blueprint defines one chooser per state; `nm-slot-map.csv` lists the input and conditions for every slot.

|Situation|State|Slots|Owner|
|---|---|---|---|
|Lock-up, front / back / turnbuckle / apron|81|1–60, 70, 73–81, 108–138, 145–151|REVERSALS.md, *Move Selection*|
|Standing strikes and ground attacks|1 → 34–44, 97|172–190, 205, 209–214, 218–222|blueprint|
|Ground grapple|1 → 70|236–250, 155–158|REVERSALS.md, *Ground Grapple Reversal*|
|Running|3|104, 105, 192–204, 208, 211–216, 223, 265–267, 278|blueprint|
|Whip catches|80|86–94, 96|blueprint|
|Corner, ropes, apron, top turnbuckle|1, 10|256–275, 279–281|blueprint|
|Taunts|1 → 27|227–235|§8.4|
|Counters|76, 105, 71, 82, …|84, 85, 148, 152, 180–185, 187–203, 207, 237–251|REVERSALS.md|

The engine also **substitutes** slots without any input:

- **159 / 161** when the opponent is a giant and the chosen move can't lift one;
- **287** when a move that carries the opponent to the ropes or a corner starts outside the ring;
- **154** for a grab from ringside on an opponent standing on the apron;
- a random slot within 73–76 or 77–80 when a record links into a back grapple.

---

## 5. The Pipeline

One move, from input to the next state.

```text
input ─► state handler ─► slot ─► moveset ─► record + animations ─► engagement ─► execute ─► counters ─► damage + spirit ─► next state ─► link
```

|#|Step|What happens|Owner|
|---|---|---|---|
|1|**Input**|The pad is read into the input words (§3). Human and CPU go through the same path.|this page|
|2|**State handler**|The wrestler's current state runs once this update and reads the inputs it cares about.|blueprint|
|3|**Slot**|The handler picks a slot from inputs, the opponent's state, distance, angle, Special! and capability bits (§4.4). Lock-up reversals are rolled before this step and applied here (step 7).|blueprint; REVERSALS|
|4|**Moveset**|Slot → master id → damage record and animation pair. An empty slot plays nothing.|this page §4|
|5|**Record and animations**|The record supplies damage, parts, joint damage, spirit and flags (`nm-move-data.csv`). The animations supply length, end code, windows and the reversal frame (`nm-move-timing.csv`), and the target's placement against the actor (`animations.json`).|DAMAGE-SYSTEM; §6|
|6|**Engagement**|A **pair setter** puts both wrestlers into matching states at once: lock-up 81/82, move 85/86, pin 68/69, submission 72/73, ground grapple 70/71, whip 11/12, whip catch 91/92, and so on.|blueprint|
|7|**Execute**|The actor plays the attacker animation and the receiver the receiver animation, one half-frame per update (§6).|this page §6|
|8|**Counters**|A won lock-up roll takes effect when the attacker picks; the front swap happens at the reversal frame. Strike counters are tested inside the hit window; whip counters while running.|REVERSALS|
|9|**Damage and spirit**|At the end of the move's animation (strikes: at the start of the target's reaction, in his own turn, §10.2; holds: each wrench). Four factors, health, max health, joints, log, then spirit, KO and bleed rolls.|DAMAGE-SYSTEM; §8|
|10|**Next state**|The actor returns to stance; the receiver's next state comes from his animation's **end code** (§6.3). Stun and get-up timers start there.|this page §6.3; blueprint|
|11|**Link**|If the record links to a slot, that slot plays next: combos, multi-part moves, chained grapples (§6.4).|this page §6.4|

---

## 6. The Move Lifecycle [Confirmed]

### 6.1 Animation Timing Bytes

Each animation has a block of timing bytes; `nm-move-timing.csv` lists them with the engine defaults applied.

|Byte|Use|
|---|---|
|**t3 / t4**|the grab window (grapple attempts) and the hit window (strikes); 0 counts as 1, 255 as the full length|
|**t9**|the reversal frame: where a front reversal swaps roles, and where a whip can be reversed; 0 counts as 1|
|**t10**|breakaway frame (ground submissions)|
|**t0** (low nibble)|the **location code**, applied at the **end of every animation**: 1 ring, 2 ringside floor, 3 apron, 6 cage or ladder area, 7 the area of location bit `0x20` (y 90). Base y snaps to that surface (MOVEMENT.md §5.4)|
|**t16**|a location-switch or table-break frame. Whether it switches the location part-way through a move wasn't checked **[Unverified]**|
|**t11 / t12**|the **dive flight window**: flight lasts t12 − t11 + 1 updates (MOVEMENT.md §7.3)|
|**t1** bit 7|repeat|
|end code|the receiver's next state (§6.3)|

`t8`, `t2`, `t18` and `t19` aren't read by the match code. `t5`, `t13`–`t15` and `t17` are untraced.

### 6.2 Playing a Move

- The actor (85) and receiver (86) each play their animation from frame 0, one half-frame per update.
- **VPG scheduling:** each member advances only in his own CPU → input → state → regions turn. Each half advances at most once per tick; paired completion waits until both have fewer than two updates left, then releases both together (Blueprint §§2, 5.4).
- The receiver is placed against the actor using the pair's placement (translation and turn, in `animations.json`).
- **Strike-counter placement:** the first four roster profiles' 60 strike-counter assignments use 20 distinct receiver files. No source placement was recovered for them. The Blender review placed 19 entries; the user then approved **15021** at `[-0.1, 0, 0.8]` m / 180°, accepting its recorded lunge/clamp overlap, and derived **15023** at `[0.28, 0, -0.55]` m / 180°. These two `hypothesis` placements are in the catalog; their real-clip handoff passes headlessly, with browser review pending. At P2 the looping hold overlaps torso-to-torso without showing the arm grip, an accepted known limitation of the compromise. All 60 assignments now have placement, with no `raw`. This is a specific approved compromise; missing placement elsewhere must still be reported. See [the review](../animations/strike-counter-placement-review.md). Do not assume a universal grapple distance.
- The move ends when **fewer than 2 half-frames** remain. Then:
    - the record's damage is applied (DAMAGE-SYSTEM.md);
    - the actor goes back to stance (state 48), unless the record is flagged `no_return_to_stance`, in which case his own end code applies;
    - the receiver goes to the state his end code names.
- The end of **every** animation also adds its **end turn** to the yaw, sets the lying flags from the end code and applies the location code. **VPG data rule (approved 2026-11-23):** the research CSVs measure end turns in the opposite rotational sense to the GLBs and engine yaw, so the data adapter negates them once (decision log §27). **VPG rule for continued moves (approved 2026-11-24, `UNVERIFIED`):** an end turn re-aligns the base with the facing the clip's last frame shows, for a next clip authored facing +Z. A hold or pin loop that continues the move is authored in the move's own clip frame instead, so a part 1 that hands off to its continuation loop applies no end turn, and a loop applies none when it wraps. The loop's end turn is applied once, when the wrestler leaves it for a free state (the immediate mat release). Links, strikes, counters and other new moves keep the turn (decision log §36). Nothing snaps the two wrestlers to a position; the body push-out separates them (MOVEMENT.md §5).

### 6.3 End Codes → Next State

|Receiver's end code|Next state|
|---|---|
|0, 1, 2, 13, 49|48 back to stance|
|3|51 doubled over|
|4|50 dazed|
|7, 8|24 stuck in the corner (the two codes differ in one orientation flag)|
|10|52 tree of woe|
|20–47|49 lying: odd codes face down; 44 and 45 also sitting up|
|anything else|1 standing|

Getting up, stun timers and what each of these states accepts are in the blueprint.

### 6.4 Links [Confirmed]

- A record can name a **link**: a moveset slot to play next, from the same wrestler's moveset.
- Links reach only 45, 50, 55, 60, 70, 74, 77, 81, 85, 180, 183, 186, 188, 190, 236, 240 and 244.
- A link into 73–76 or 77–80 picks a random slot in that group of four.
- A link into a back or turnbuckle grapple against a giant gets one automatic giant reversal roll (REVERSALS.md).
- At move completion, a nonzero link names the next slot, retaining the moveset owner (Blueprint §8). Where it goes depends on the link:

|Link|Result|
|---|---|
|186 / 188 / 190|a strong strike (state 35) played as a follow-up, aimed at the opponent|
|192 / 194 / 196 / 198|a running strike (state 7) as a follow-up. No record links to these, so the path is unused|
|other links in 180–203, including 180 and 183|the counter pair 100 / 101|
|end code 6 with no link|back into the lock-up (81 / 82)|
|holds|the pin-type hold 74 / 75 when the end flag also has `0x200`; otherwise the submission 72 / 73|
|73–80 (back grapples)|a random slot in that group of four, then 95 / 96. **VPG (approved 2026-11-24, `UNVERIFIED`):** read from the moveset owner, performed by the actor; 95/96 share 85/86's playback|

**Source discrepancy and recorded clarification (2026-10-24).** The previous
wording said a link requires an **end flag `0x400`**. That runtime end flag is
not exported separately and must not be equated with the move record's
`flags_hex`. Counter record **828** has record flags **0x2000**, link **188**,
and zero base damage. In supplied No Mercy footage (`counters-1a.mp4`), Austin
deflects Rock's arm and automatically performs his own slot-188 **Austin
Punch**, without further input. Both remain facing each other; no obvious snap
was reported. The punch uses ordinary hit/reaction rules; the observed knockdown
does not make every such follow-up an unconditional knockdown.

The implementation follows the nonzero-link dispatch in Blueprint §8, marked
`UNVERIFIED` for the untraced runtime gate. It validates the next move before
effects or transition, preserves the selected moveset owner, and gives a linked
strike its first animation advance on the next update. A linked strike may hit
its former receiver in standing-stun state 50/51; this does not broaden the
ordinary initial candidate filter to unrelated stunned wrestlers.

Record **886** instead has **0x2580**, including the submission bit **0x400**,
and no link slot. Supplied footage (`counters-1b.mp4`) shows an arm-catching
takedown into a ground submission, consistent with continuation record **887**,
files **15022/15023**. The ending resolver hands this to **72/73** with its
allocated continuation (slot **312** for The Rock's counter slot **191**).
Milestone 8's `Mat` module now plays available hold continuations, applies
31-update wrench damage and runs escape/tap-out checks. The preview no longer
stops solely on entering 72/73; it stops when a required crawl/release or other
selector is absent. The user-approved numerical placement for receiver file
**15021** and derived continuation **15023** is in the catalog. The real-clip
handoff into the hold passes headlessly; the clips' authored split is not
pose-continuous, and the test checks that jump exactly (decision log §22).
Browser review is still pending. The parry 180
(15346/15347) now has a reviewed `hypothesis` placement and plays with real
clips into the automatic Austin Punch.

### 6.5 Same-Slot Counter

The move chooser counts how many times in a row the same slot was played. Nothing that reads it has been found. **[Unverified]**

---

## 7. What Feeds the Damage Step

|Input|Symbol|Comes from|Defined in|
|---|---|---|---|
|Base damage|`D`|the record (`base_damage`, or `special_damage` after the named previous move)|DAMAGE-SYSTEM §4.1|
|Part used / part hit|select `A`, `B`, `S`|the record|PARAMETERS §2.1|
|Attacker offense / defender defense|`A` / `B`|profiles|PARAMETERS|
|Attacker's joint for the part used|`S`|match state (50 in Special!)|DAMAGE-SYSTEM §4.2|
|Spirit gap|`ΔSpirit`|match state|DAMAGE-SYSTEM §4.4|
|Special!|—|Spirit state|§8|
|Joint damage, submission skill|—|the record; both profiles|DAMAGE-SYSTEM §6|
|Damage mode|—|the defender's state; the technical flag|DAMAGE-SYSTEM §5.1|

---

## 8. Spirit [Confirmed]

### 8.1 The Meter

- Spirit runs **0–100** and starts at **50**.
- It has three special states, in which it doesn't move: **empty**, **full** and **Special!**.

### 8.2 What Changes It

- **A hit**: the attacker gains the record's `own_spirit_gain` (+3 more if his health is 48 or less); the defender changes by the record's `their_spirit_change`. While bleeding, each change also gets the bleeding bonus (−1 / 0 / +1).
- **A reversal**: the reversal record's own values. The cancelled move gives nothing.
- **Drift**, while standing (state 1), every 120 updates:

|Spirit|Change|
|---|---|
|51 or more|−1|
|50|0|
|31–49|+2|
|30 or less|+3|
|in the ring with the opponent outside|−8 instead|

### 8.3 Empty, Full and Special!

|State|Starts|Lasts|Ends with Spirit at|
|---|---|---|---|
|**Empty**|Spirit reaches 0|300 updates|40|
|**Full**|Spirit reaches 100|600 updates, or until Spirit drops below 100|70|
|**Special!**|a taunt while full (or one of five other triggers)|600 updates, **−60 per hit taken**|60|

- Performing a special or finisher does **not** end Special!.
- A ringside companion (REVERSALS.md §2.7) is capped at 99, so he never gets full or Special!.

### 8.4 Taunts

|Input|Slot|
|---|---|
|Stick up / left / right|227 / 228 / 229 (only when Spirit isn't full and he isn't in Special!)|
|Stick down|kneel (no slot)|
|Stick when full, or already in Special!|**230**: starts Special! if full|
|Stick on the apron / getting up / in a corner (D‑pad toward it) / on the top turnbuckle|234 / 231 / 232 / 233 (233 can also start Special!)|
|After the match, as the winner|235|
|**Mock taunt**: within 7 frames of a stick taunt, swing the stick at least 135° the other way|plays the **opponent's** 227, 228, 229 or 231 at random, or his 230 if he's in Special!|

### 8.5 What Special! Does

|Effect|Where|
|---|---|
|Damage: joint stamina counts as 50; total × 1.2|DAMAGE-SYSTEM §4|
|Specials and finishers become available (Special! at the moment of the grab, a strong hold, the stick)|REVERSALS, *Move Selection*|
|Lock-up reversals disabled against a defender who isn't in Special!; Max Health used for the health multiplier; attacker's pick time 90 if the **defender** is in Special!|REVERSALS|
|Get-up timer 0; stun timers 0; submission escape timer 60|blueprint; DAMAGE-SYSTEM §7|
|No KO roll|DAMAGE-SYSTEM §8|

**VPG reconciliation:** Blueprint §7.1's source table explicitly names
Special! overrides only for types 2 and 3. The approved rule makes types
**2, 4, 5, 7 and 10 zero**, retaining **60 for type 3**. Get-up time is zero.
The special move's −2 adjustment to the get-up formula affects only effective
K; it does not reduce the stored consecutive-knockdown count (Blueprint §7.2).

---

## 9. Pins [Confirmed]

**Current implementation:** `matRules.ts` implements the timer below, sampled
mashing and strictly below-zero expiry; `mat.ts` installs 68/69 and pin-type
holds 74/75, tracks prior pins and exposes pinfall callbacks. The preview's
referee count, cover and release selectors are missing. **Approved
2026-11-24** (decision log §28): the kick-out happens strictly below zero,
and the rope break needs contact with an in-ring rope. Blueprint §7's floor at
0 covers the stun and get-up clocks only.

### 9.1 The Kick-Out Timer

When a pin starts, the pinned wrestler gets a countdown `R` in updates:

$$
R = \frac{\text{PinnerSpirit}}{5} + T_{\text{last}} + 95 + 2 \cdot \text{TimesPinnedBefore} - \left(\frac{\text{Spirit}}{3} + \frac{\text{Health}}{2}\right) + \max(0,\ \text{AvgDamage}_{30s} - 15)
$$

|Last hit's damage|`T_last`|
|---|---|
|15 or less|10|
|16–30|15|
|31–45|20|
|more|25|

- If `R ≥ 90` and his Spirit is 90 or more, `R = 87`.
- The countdown starts at `max(R, 15)` (and never below 0).
- **AvgDamage** is the damage log's average per hit over the last 30 seconds (DAMAGE-SYSTEM.md §5.3).
- The move's own Pin value is **not** read.

### 9.2 Each Update

- The countdown drops by 1.
- **Mashing** (A, B, L or R, accepted at most every 3rd update) takes off more, by the referee's count:

|Referee's count|Extra per accepted press|
|---|---|
|0|1 every 2nd press|
|1|1|
|2, first 16 updates|2|
|2, after that|3|

- Below 0 → **kick-out**, unless his stick is tilted that update (then it holds at 0).
- **Rope break**: with the rule on and the pinned wrestler in the ring, touching the ropes breaks the pin, unless the record is flagged `ignores_the_ropes`. Contact means his body touches an in-ring rope (ropes at ±230 from centre).
- **The count**: the referee counts once every 30 updates; at 3 the pin wins. **[Inferred]** that this ends the match.

### 9.3 What It Means

- Spirit 90 or more always kicks out.
- Fresh wrestlers kick out almost at once: half their health comes off the timer.
- Late in a match, a big last hit, a high-spirit pinner and a run of heavy damage all keep the shoulders down.

Pin-type holds (states 74/75) share the pin handlers and also deal a damage tick every 31 updates. **[Inferred]** They are pinning combinations; which records start them isn't traced.

---

## 10. Strikes [Confirmed]

A strike is a solo state (34–37, 7, 43, 44, 31–33, 97, 98, 41, 42, 191) that looks for a hit while its animation plays. It isn't an engagement: the target is put into a reaction state, and the damage lands there.

### 10.1 Hit Detection

1. **Window.** The strike tests for a hit on every update while its animation is between **t3 and t4** (0 counts as 1, 255 as the full length). Hit type 24 has no window. The **first hit ends the search**: the strike moves to its "connected" step.
2. **Candidates.** Every other wrestler within **460** (4.6 m), pelvis to pelvis, horizontally, filtered by hit type:
    - **Type 1** (standing and running strikes): never a **lying** wrestler, nor two other special postures. From the ring, never anyone outside it. A wrestler in state 9 always qualifies. So standing strikes can't hit a man on the mat.
    - **Types 2 / 4** (ground strikes): only lying targets, and they hit **automatically** if the two locations overlap.
    - **Types 20 / 23** (stomps on a pinner or holder): automatic on any candidate in an overlapping location.

   **Approved VPG implementation choices:** search in ascending player index,
   stopping at the first hit. Until the two unnamed exclusions for type 1 are
   identified, milestone 4 restricts candidates to its explicitly supported
   states; the broader filter remains pending.
3. **Striking points** come from the record, by hit type:
    - **Joint method** (types 1, 3, 17–19, 21, 22, 24–27, 29, 30): the three joints in the record's `attack_with_joint`, `connect_point_1` and `connect_point_2`, numbered as in MOVEMENT.md §1. A right punch is typically 16 / 17 / 18 (right forearm, hand, fingers); a right kick 13 / 14 / 15; a left kick 6 / 7 / 8. Types 3 and 24 use one point.
    - **List method** (types 5–16, 28, 31): the record byte picks a joint list:

|List|Joints|List|Joints|
|---|---|---|---|
|1|pelvis, lower abdomen, both upper legs|9–12|left hand, forearm, upper arm|
|2|lower abdomen, pelvis, upper body|13–15|right foot, lower leg, upper leg|
|3|upper body, lower abdomen, head|16–19|right hand, forearm, upper arm|
|4–5|head, upper body|20|both arms|
|6–8|left foot, lower leg, upper leg|21|both legs|

4. **Target points**: only the target's **head** and **pelvis**.
5. **The test.** A strike connects when some striking point P and target point T meet both:
    - horizontal distance(P, T) ≤ r(P) + r(T);
    - P's height is between the target's lowest joint and **180** (1.80 m) above it, the same for everyone.
6. **Radii.** Each joint's radius is ½ × k × the largest horizontal extent of that bone in the wrestler's own model, computed at match load. Bigger models hit, and get hit, from a little farther. Against a prop, r(T) is 60.

   **Approved VPG bounds placeholder [Unverified]:** use vertices rigidly
   assigned to each bone in the model's bind pose, including skin inverse-bind
   transforms and model scale. Convert metres once in `src/data/`. Defer
   blended-weight models instead of selecting a guessed dominant bone. Mark
   `// UNVERIFIED: MOVE-SYSTEM §10.1` until the original bounds routine is traced.

|k|Joints|
|---|---|
|2.6|pelvis|
|1.5|lower abdomen, head, right foot|
|1.25|upper body|
|1.0|neck|
|3.0|both forearms|
|2.0|the rest|

7. **Hit type and hit flags by striking state.** The flags travel with the hit and pick the reaction (§10.2).

|Striking state|Hit type|Hit flag|
|---|---|---|
|34 (weak strike)|1|weak `0x1`|
|35 (strong strike)|1|strong `0x2`|
|36 (strike at a runner, slot 205)|1|at a runner `0x4`|
|37 (recovering attack)|1|recovering `0x100`|
|7 (running strike)|1|running `0x8` (`0x10` for some slots)|
|26 (corner counter attack)|1|`0x8000`|
|43 (corner strike)|21|`0x1000`|
|44 (tree of woe strike)|22|`0x2000`|
|38 / 39 (weapon strikes)|3|weapon `0x200`|
|8 (weapon run)|3|`0x400`|
|97 / 98 / 40 (ground strikes)|2 or 4|—|
|41 / 42 (stomps)|23 or 20|—|
|31–33 (apron strikes)|2 (automatic)|—|
|191 (strike down from a raised area)|—|`0x200000`|
|121–123 / 124 / 125 (dives)|13 / 14 / 15|dive `0x800`|

**Approved provisional running flag [Unverified]:** milestone 4 uses **0x8**
for ordinary running strikes until the per-slot **0x10** selector is traced.
Mark `// UNVERIFIED: MOVE-SYSTEM §10.1`.

### 10.2 On Connect

1. **What the target keeps**: the attacker, the hit flags and a copy of the move's record.
2. **From behind.** The strike direction is the average of the attacker's facing and the attacker → target bearing (reversed for slots 61, 219, 269–271 and 278, for slot 207 with record flag `0x100000`, and in the cage area). If the target faces within **90°** of it (he's facing away), the hit is **from behind**: it uses the alternate reaction animations, and a guard doesn't stop it.
3. **The target's situation** is checked first:

|Target's state|What happens|
|---|---|
|taunting (27)|loses 10 Spirit|
|guarding (76 / 77)|the guard rules (REVERSALS.md, *The Guard*)|
|dazed, doubled over or staggering (50 / 51 / 53)|the dazed-counter check runs first (REVERSALS.md)|
|leaning on the ropes (23)|a type 18 roll: success sends him **over the top** (112); failure plays 23's own reaction|
|stuck in the corner (24), tree of woe (52), against a cage wall (193)|extra result bits for the reaction|
|on the apron|a weak strike gives a short stagger on the apron (70 %), turned to face the ring; otherwise, and for any other strike, he falls off [Inferred]|

4. **Hit count.** Each connect adds 1 to the target's hit count (max 4), unless the strike has flag `0x100000`. What resets it wasn't traced. **[Unverified]**
5. **The reaction size.** The target's **health band** (≥ 128, ≥ 64, ≥ 32, below), his hit count and the strike's flags pick one of three sizes:
    - **light**: state 45, ends standing;
    - **stagger**: state 53, ends doubled over;
    - **heavy**: state 45's special reaction, **always a knockdown**.

The table gives the chance of a **light** reaction, out of 1000; the rest is stagger unless it says shifted. **Shifted** means one size up: light → stagger, stagger → heavy.

|Strike|Health ≥ 128|≥ 64|≥ 32|< 32|Remainder|
|---|---|---|---|---|---|
|weak, 1st hit|900|800|700|550|stagger|
|weak, 2nd hit|800|700|550|450|stagger|
|weak, 3rd hit|700|550|450|400|stagger|
|weak, 4th hit or more|550|450|400|200|stagger|
|strong or weapon|900|700|500|350|shifted|
|at a runner|300|300|300|300|shifted|
|other|900|900|900|900|stagger|

Other targets use other rows:

- **Running target**: weak 700 / 600 / 500 / 300; strong 600 / 500 / 350 / 250, shifted; at a runner 300, shifted; other 200.
- **Doubled over (51)**: strong 400 / 300 / 200 / 100, shifted; at a runner always heavy; weak 850 / 700 / 500 / 400; other 400.
- **Dazed (50)**: strong 300 / 200 / 100 / 50, shifted; at a runner always heavy; other 200. Weak is three-way (light / stagger / heavy): 850 / 150 / 0, 600 / 300 / 100, 500 / 200 / 200, 500 / 300 / 200 by health band.
- **Flag `0x40`**: 750 / 600 / 350 / 250.

**Approved VPG placeholder:** the source's dazed weak-strike health-32–63 row
500 / 200 / 200 totals only 900. Use **500 / 200 / 300** until corrected source
data is available, and mark `// UNVERIFIED: MOVE-SYSTEM §10.2`. The missing 100
goes to heavy; do not silently normalize the original row.

So, on a standing target, a **strong strike** never gives a light reaction: it staggers, or **knocks down** 100 / 300 / 500 / 650 times in 1000 by health band. A **weak strike** never knocks down; the stagger share grows as health drops and with each hit in the count.

6. **Damage** is applied when the reaction starts: **step 0 of 45 or 53**, in the target's own turn (HFSM-BLUEPRINT.md §2). A block, or result bit `0x80000`, skips it. The record's KO and bleed rolls can then turn it into **46** (knocked flat) or **47** (knocked flat with a fresh cut) (DAMAGE-SYSTEM.md §8).

   **Approved VPG fallback [Unverified]:** both **46** and **47** play file
   **12603**, using its **45-update** CSV duration and GLB root motion. Its
   end code 46 leads to **49**, face up; that end code is distinct from state
   id 46. State 47 also carries the fresh-cut effect. This selector consumes
   no random draw. Mark `// UNVERIFIED: MOVE-SYSTEM §10.2` until the original
   KO/cut selector is traced. State 46's approved quick recovery is in
   REVERSALS §8.

7. **Reaction animations** [Data]. Travel is along the target's facing at the start; the clips are posed so that it carries him away from the striker [Inferred].

   **VPG health-sample decision:** choose the ordinary reaction clip using
   health **at connect**, including the heavy health-below-100 variant. Keep
   that clip when reaction damage later changes health, except when a KO/cut
   result changes the state to 46/47.

|Size|Animation (record class → file; + 1 for the from-behind version)|Updates|Travel|Ends|
|---|---|---|---|---|
|light|class 0 → 12531, 1 → 12533, 2 → 12535, 3 → 12537, 5 → 12539, 6 → 12531|18|0 (class 5: 0.16 m)|standing (48)|
|light|class 4 → 12575 (a low-blow type)|94|1.54 m, −30° turn|standing|
|stagger|12543; overrides 12541, 12545, 12867, 12060 (stumbling out of a corner)|21 or 25|1.17–1.32 m (12060: 2.4 m)|doubled over (51)|
|heavy|class 0 → 12565, 1 → 12567, 2 / 5 → 12569, 3 / 4 → 12571, 6 → 12573|21–38|0.20–0.85 m|lying (49)|
|heavy, health < 100|the same + 14 → 12579 … 12587|21–47|0.20–0.99 m|lying or sitting up|
|special set A|12596 + 2 × the record's special index|25–94|0.24–1.54 m|lying, or standing for 12598|
|special set B|12628 + the record's special index|29–37|0.38–1.51 m|lying|
|other overrides|12062, 12064, 12079, 12080, 12629, 12868, 12907|13–45|0–1.4 m|12062 stuck in the corner, 12079 tree of woe, 12907 standing, the rest lying|

Per record, the light and heavy animations, knockdown and knockback are in `nm-strike-hits.csv`.

8. **Knockback** is only that animation's travel, with no velocity (MOVEMENT.md §5.5). A heavy reaction in the ring that touches the ropes in its first 5 updates can go **over the top** (112).
9. **No hit pause.** Neither wrestler's animation stops on connect: the striker runs on in his connected step and the target's reaction starts at once. [Confirmed for the code read; an emulator frame-step would settle it]

### 10.3 Strikes Don't Chain

- Strikes 34 and 35 end without a link, so they go to the recovery (48), then standing, and B is read again only in state 1. Pressing B during a strike doesn't queue another.
- A strike can be **linked to** from the end of a move (§6.4).
- The guard, blocking, strike counters, and what happens when two strikes land in the same update are in REVERSALS.md, *The Guard*.

### 10.4 Record Fields Used by Strikes and Dives

The research CSV's column names don't all say what the fields do. VPG's own move data should use the names on the right.

|`nm-move-data.csv` column|What it is|VPG name|
|---|---|---|
|`attack_with_joint`, `connect_point_1`, `connect_point_2`|the three striking joints, or a joint-list number (§10.1)|`strike_points`|
|`strike_reaction_1`|the **reaction class** 0–6: the main reaction|`reaction_class`|
|`strike_reaction`|index into the two special reaction sets|`special_reaction_index`|
|`attack_to_joint`|the joint a **dive** aims at; strikes don't read it|`dive_aim_joint`|
|`fly_target`|the dive reach base|`dive_reach`|
|`missed_spirit_change`|the diver's Spirit change on a miss|`dive_miss_spirit`|

---

## 11. How the Data Files Reference Each Other

```text
_all-wrestlers.json (data/reference/no-mercy/)
  wrestler → profile (PARAMETERS) + moveset: 157 × { slot, animationFile }
        │                                        │
        ▼                                        ▼
move-slots.json v3                       nm-move-data.csv
  slot (1–291), slot_id, fill,             record → damage, parts, joints,
  trigger, inputs, conditions              spirit, flags, link
        ▲                                        │
        │ slot_ids (eligibility)                 │ attacker / receiver animation file
moves.json v3                                    ▼
  move → name, position, slot_ids,       nm-move-timing.csv
  power grade, ko/bleed/feature,           animation → length, end code,
  actor/target GLB filenames               windows, reversal frame
        │                                        │
        └────────────────► animations.json ◄─────┘
                             GLB clip, record keys, pair, placement
```

- **Joins** that work today: moveset entry → record (by animation file); move → slots (by `slot_id`); animation → records (`animations.json` move uses).
- **Master ids**: `nm-master-moves.csv` maps master id → record and animation files.
- **Missing**: `moves.json` has no record index or master id, and `animations.json` has no animation file numbers (§13, items 1 and 3).

**Milestone 3 loading plan (VPG design):**

1. Import/parse CSV text only in `src/data/` and return normalized typed
   catalogs. Bundle imports through Vite; game systems do not fetch research
   paths or parse CSV.
2. Resolve the roster's stored slots to masters, then fill fixed slots,
   `master + 2k` derived slots, `master + 1` hold continuations and capabilities.
   Compare the complete result against `nm-resolved-movesets.csv`, including
   continuation slot numbering and empty entries. Use the approved reference
   setup lookup, preserve empty continuation allocations, and expose numeric
   slot availability instead of missing legacy capability bit assignments.
3. For move clips, join **`animations[].moves[].record` plus actor/target role**
   to the matching record's attacker/receiver animation file in
   `nm-move-data.csv`. This supplies 3,126 unambiguous file-number → GLB-id
   mappings in the inspected catalogs. Preserve the master's own files and
   detect the master no-animation pair 13090/13091 before looking up clips.
4. Build a reviewed explicit file-number map for shared clips. Engine names
   yield 306 unique normalized matches among 393 engine-animation rows; 87
   required reconciliation before explicit reviews. The catalog has 828 shared clips, so those engine
   rows do not cover the whole shared catalog. Do not guess at runtime or
   substitute an `identical_to` clip without a verified identity mapping.
5. The explicit map is `data/animations/animation-file-map.json`, validated by
   `data/schemas/animation-file-map.schema.json`. It currently contains 319
   shared-file identities, including all 63 locomotion files. Runtime move
   joins add 3,126 file identities; the remaining source gaps are reported by
   the catalog. Resolve GLB filenames through catalog entries and
   `requireAsset('assets/animations/' + path)`. Convert metre-based placement
   and samples to game units when producing simulation data.

   Eleven identities (11858/11859, 11879–11882, 11892/11893, 11905/11906, 12168)
   are verified from both `asset.extras.animation_file` and animation
   `extras.file` in their GLBs. Identity and gameplay timing are separate:
   attempts use the documented 22/34 clocks and approved missed-grab → 48
   fallback, explicitly marked `UNVERIFIED`; the two base lock-up files still
   reject gameplay loading until timing/placement/variant selectors are supplied
   (Blueprint §§5.2–5.3).

---

## 12. Vocabulary

|Use|Not|Meaning|
|---|---|---|
|**update**|frame, tick|one step of the match logic; 30 per second|
|**slot** (a number) / `slot_id`|—|a moveset position. The number is the key; `slot_id` is its name|
|**stored / fixed / derived** slot|—|where the slot's move comes from at load (§4.2)|
|**record**|move entry|one No Mercy damage record (`nm-move-data.csv`)|
|**master id**|—|a move family member; master + 1 is the continuation, + 2k the variants|
|**move**|—|one entry of `moves.json`|
|`move_id`|`move_key`|the unique move reference|
|**actor / target**|player/opponent|who performs a move and who receives it|
|**attacker / defender**|initiator/recipient|roles inside an engagement; they swap on a reversal|
|**engagement**|interaction|two wrestlers in paired states, set together|
|**countered**|reversed|a strike cancelled by a guard|
|**reversed**|countered|a grapple whose roles swap|
|**power grade**|power tier, move rating|S–G on a move, bucketed from `D`|
|**base damage**, `D`|move power|the number the damage formula uses|
|**part used / part hit**|attack area|the body parts that pick offense and defense|
|**Special!**|special mode|the state entered by taunting at full Spirit|
|**turn**|—|one wrestler's share of an update: CPU, input, state, regions (HFSM-BLUEPRINT.md §2)|
|**reaction class / size**|hit reaction|the record picks the class; a roll picks light, stagger or heavy (§10.2)|
|**location code**|—|the area an animation leaves a wrestler in, applied at its end|
|**run bits**|—|first leg without D‑pad, aimed or rebounded, whipped, into the corner (MOVEMENT.md §4.4)|
|**game unit**|—|0.01 m|

---

## 13. Open Decisions

1. **Move data.** Damage, parts, joint damage, spirit and flags live in `nm-move-data.csv`, keyed by record; `moves.json` has grades only. Either add record and master ids to `moves.json` (v4), or keep the records as their own file and join through master ids. Either way, use the field names in §10.4.
2. **Animation timing metadata.** The timing bytes (§6.1) and end codes are in `nm-move-timing.csv` but not in `animations.json`. Keep separate normalized timing keyed by numeric file in the data loader. **Settled VPG rule:** CSV timing governs gameplay; hold the GLB's final sample for any extra gameplay update, without stretching the clip. For 1,499 of the 3,126 mapped move clips, the CSV is one update longer than catalog `played_half_frames`; shared clips also disagree. Walk style 0 is 25 in `nm-engine-animations.csv`, 24 in the catalog/GLB.
3. **Animation keys.** The join and explicit-map plan is §11. Twenty non-sentinel files referenced by masters lack record-link mappings, although several GLBs exist under `unidentified/`. File 17524 also has no move-timing row. Identify them and the remaining shared clips rather than assuming aliases.
4. **Misleading `slot_id`s** (`ducking_strike`, the ground "submission" slots, the weak/strong running strikes). Renaming them needs `moves.json` updated at the same time.
5. **Untraced behaviour**, to fill with placeholders until traced:
    - what the dazed counters and the pick-up reversal play;
    - what resets the strike hit count (§10.2);
    - the lying flags that force the get-up timer to 15;
    - the open movement items (MOVEMENT.md §9).
6. **Scope.** Weapons, ladders, the cage, tag partners, the referee's own states and the entrance overlay are in No Mercy's state list but not yet planned for VPG.
7. **New running evade.** L's duck-around action is distinct from R's state 6/slot 208 Roll/Cartwheel. Its numeric mapping and timing are missing (REVERSALS.md §7.5).
8. **Reaction probabilities and timers.** The source dazed weak-strike row in §10.2 for health 32–63 totals 900/1000; the approved, implemented provisional row is **500/200/300**. Original source values remain untraced; do not reopen the approved stand-in as an unanswered choice. Pin timer termination below zero (§9) still conflicts with Blueprint §7's blanket zero floor; see the implementation decisions.
