# Damage System

### Engine Mechanics

This document specifies how the engine will model wrestler health, joint stamina, move damage and the damage a hit deals.

**Implementation status, 2026-10-26:** milestone 6 is implemented in
`src/game/combat/{damageRules,condition,spirit,taunts}.ts` and wired into the
combat preview. Health/max health, five-part joint stamina and held-limb hurt
states, the 30-second damage log, consecutive state-1 regeneration, bleeding/KO
rolls, Spirit/Special! regions and ring taunts (27/28, kneel 12168, mock taunt)
are active and unit-tested. Profile field 5's bleeding Spirit adjustment uses an
explicit `UNVERIFIED` mapping; states 46/47 still use the provisional file-12603
selector. Milestone 8's `matRules.ts`/`mat.ts` now implement submission/pin
timers, 31-update wrench damage, tap-out checks and defeat callbacks. Production
mat selectors/referee integration and cross-spec review remain pending. See the [project handoff](../HANDOFF.md)
for validation and ordered next steps.

> **Source.** Every rule here is **WWF No Mercy (USA) NTSC‑U v1.1** behaviour, as traced from the game's code and data.
>
> **Naming.** States and slots by number, with a name beside them.
>
> **Status tags**
> - **[Confirmed]**: seen in the No Mercy code
> - **[Data]**: read from No Mercy's tables (nm-move-data.csv, nm-wrestler-params.csv)
> - **[Inferred]**: reasoned from the code or data, not proven
> - **[Unverified]**: not checked yet; treat as a working assumption
>
> **Time** is in **updates**: the match logic runs 30 updates per second.

**Kickoff review, 2026-10-21.** The movement/input clarifications do not change
the formulas below. Outstanding damage, submission and timer contradictions are
recorded in [implementation decisions](IMPLEMENTATION-DECISIONS.md#4-questions-still-open)
and noted at the affected sections. They must be resolved before the affected
behavior is implemented.

# 1. Health System

## 1.1 Current Health

Every wrestler begins a match with **Current Health = 255**. **[Confirmed]**

- It goes down when he takes damage, and never below 0.
- It can't go above Max Health.
- **Regeneration** **[Confirmed]**: only while he is standing or walking (state 1), every **60 updates** he regains parameter field 3 points of health. While bleeding, it's field 4 points every **90 updates** instead (see §8).

## 1.2 Max Health

Max Health also begins at **255**. Unlike Current Health, it:

- **Never regenerates**
- **Never drops below 64**
- **Drops by a quarter of the damage, and at least 1 point** whenever the move has any base damage :

$$
\text{MaxHealthDamage} = \max\left(1,\ \left\lfloor \frac{\text{MainHealthDamage}}{4} \right\rfloor\right) \quad \text{if } D \ne 0
$$

So a hit of 1–3 damage still costs 1 Max Health.

If Current Health is above Max Health after Max Health drops, it is forced down to match.

**In Special!**, the health value used by the reversal roll is **Max Health** (see REVERSALS.md). **[Confirmed]**

## 1.3 Health Example

A Pendulum Backbreaker might deal:

- **20 Current Health damage** → 255 → 235
- **5 Max Health damage** → 255 → 250

Current Health can regenerate back up to 250, but no higher.

# 2. Joint Stamina System

## 2.1 Joint Pools

Each wrestler has **five joint stamina pools**, each starting at **50.0** **[Confirmed]**:

- **Head** (neck, jaw)
- **Body** (sternum, abdomen, spine, lower back)
- **Arms** (shoulder, elbow, wrist)
- **Legs** (hip, knee, ankle, toe)
- **Flying** (abstract "aerial" stamina)

- They are floating-point values (e.g. 48.7) and go down to 0.
- They **never recover** during a match. **[Inferred]** No code that adds to them was found.

## 2.2 Held Limb [Confirmed]

- After a hit to a **non-flying** part, if that joint's stamina is less than or equal to all four non-flying joints (and at most 50), it becomes the **held limb**. Only one limb is held at a time.
- The standing and walking animations switch to the "hurt" sets for that limb once its stamina is **below 15.0**. **[Data]**
- Parameters don't affect joint damage, so how soon a limb gets held doesn't depend on them (PARAMETERS.md §2.1).

## 2.3 Movement Penalty [Confirmed]

The **leg** joint lowers the wrestler's walking and running speed level (MOVEMENT.md §3.2):

|Speed parameter|Leg ≥ 30|10 ≤ leg < 30|Leg < 10|
|---|---|---|---|
|1|1|1|0|
|2|2|1|0|
|3|3|2|1|

- In **Special!** the leg counts as 50.
- That's the **only** way damage changes movement. The hurt walk animations have no travel, so they look slower but don't move him slower.

# 3. Move Parameters

Each move record defines these values. The column names are those in nm-move-data.csv. **[Data]**

|Value|Column|Notes|
|---|---|---|
|Base damage `D`|`base_damage`|0–45|
|Special damage|`special_damage`, `special_damage_if_previous_record`|replaces `D` when the attacker's previous move was that record (§4.1)|
|Part used|`part_used`|head / body / arms / legs / flying; picks the attacker's offense and joint|
|Part hit|`part_hit`|picks the defender's defense|
|Joint damage|`head_damage` … `flying_damage`|one value per pool|
|Spirit|`own_spirit_gain`, `their_spirit_change`, `missed_spirit_change`|see §5.4|
|KO chance|`knockout_chance`|index 0–5 into the KO table (§8)|
|Bleed chance|`bleed_chance`|see §8|
|Flags|`flags_set`|`no_health_loss` (technical), `submission`, `rope_break_applies`, `ends_in_a_pin`, `works_on_a_giant`, `reversible`, …|

Two columns don't feed damage **[Confirmed]**:

- **`pin_chance`**: the pin routine never reads it.
- **`link_slot`**: the link chains into a **moveset slot**, not a damage record.

### Repeating Moves

Moves that repeat (submissions, held pin combinations) have **two records** **[Confirmed]**:

- the move itself, applied once when the hold starts;
- its **continuation**, the next member of its move family, applied at every wrench.

Example: Figure 4 Leg Lock is record 1534 (`D` 5, legs 3, flying 3); its continuation is record 1535 (`D` 2, legs 2, flying 2). **[Data]**

# 4. Main Health Damage Calculation [Confirmed]

Main Health Damage `T` is the sum of three factors, then the Special! bonus.

Let:

- $D$ = base damage (or special damage, §4.1)
- $S$ = the **attacker's own** joint stamina for the **part used**
- $A$ = the attacker's offense parameter for the part used
- $B$ = the defender's defense parameter for the part hit
- $\Delta\text{Spirit}$ = attacker's Spirit − defender's Spirit

Each factor is truncated toward zero, and **a negative factor counts as 0**.

## 4.1 Base Damage

$$
D = \begin{cases} \text{special damage} & \text{if the record names a previous record and it was the attacker's last move} \\ \text{base damage} & \text{otherwise} \end{cases}
$$

## 4.2 Factor 1 — Joint-Adjusted Base Damage

$$
\text{Factor1} = \left\lfloor (S + 50) \cdot D \cdot 0.01 \right\rfloor
$$

- $S$ is the **attacker's** joint for the part used. **[Confirmed]** A worn-out limb deals less damage.
- If the attacker is in **Special!**, $S = 50$.

## 4.3 Factor 2 — Parameter Bonus

$$
\text{Factor2} = \left\lfloor \max(0,\ A - B) \cdot D \cdot 0.1 \right\rfloor
$$

- Parameters are 1–5, so the bonus is at most 40% of $D$.
- Higher defense cancels the bonus but never takes damage below Factor 1.
- See PARAMETERS.md for how the parameters are assigned.

## 4.4 Factor 3 — Spirit Bonus

$$
\text{Factor3} = \begin{cases} \left\lfloor \max(0,\ \Delta\text{Spirit}) / 20 \right\rfloor & \text{if } D \ne 0 \\ 0 & \text{otherwise} \end{cases}
$$

- One extra point for every 20 points of Spirit advantage, so at most 5.
- A Spirit deficit gives 0, not a penalty. **[Confirmed]**

## 4.5 Factor 4 — Special! Bonus

$$
T = \text{Factor1} + \text{Factor2} + \text{Factor3}
$$

$$
\text{MainHealthDamage} = \begin{cases} \lfloor T \cdot 1.2 \rfloor & \text{if the attacker is in Special!} \\ T & \text{otherwise} \end{cases}
$$

# 5. Applying Main Health Damage

## 5.1 Damage Modes

The hit routine picks one of three modes:

|Mode|When|Current Health|Max Health|Damage log|Last damage, hurt flash|
|---|---|---|---|---|---|
|**0 Normal**|otherwise|−T|−max(1, ⌊T/4⌋), floor 64|logged|set|
|**1 Held**|defender pinned (69, 75) or in a submission (73)|−T|−max(1, ⌊T/4⌋), floor 64|not logged|not set|
|**2 Technical**|record flag `no_health_loss`|unchanged|unchanged|not logged|set|

- Joint damage (§6) applies in every mode.
- "Last damage" is the `T` of the most recent hit. The get-up and pin timers read it.

## 5.2 When Damage Lands

- **Grapple moves and reversals**: at the **end** of the move's animation. **[Confirmed]** A move record is one application, however many impacts its animation shows.
- **Strikes** **[Confirmed]**: not on connect. Connecting only puts the target into his reaction, state 45 (hit by a strike) or 53 (staggering). The damage is applied at **step 0 of that state**, in the target's own turn: later in the same update if he runs after the striker, otherwise on the next update (HFSM-BLUEPRINT.md §2). A block (77), or reaction result bit `0x80000`, skips it.
- **Dives**: on a hit, like a strike. On a **miss**, the diver's Spirit changes by the record's missed-Spirit value, and if he lands lying he takes engine record **25** on himself: damage 25 (× 1.25 in one case), with the technical flag, so only joint and last-damage effects. Another miss path applies engine record **26**: damage 30, his own Spirit +7, the opponent's −10, also technical. **[Confirmed]**
- **Blocks**: no damage; the blocker gets engine record 3 (+1 Spirit) (REVERSALS.md, *The Guard*).
- **Holds**: once when the hold starts (the move record), then at each wrench (the continuation record; §7).

**Missing source:** engine records use a separate numbering space from
`nm-move-data.csv` move records. For example, engine record 3 is the block Spirit
effect, while move record 3 is a Chop. No complete engine-record table is
supplied. Do not resolve these engine ids through the move-record catalog.

## 5.3 Damage Log [Confirmed]

- The log has 30 one-second slots, advanced by the match clock.
- Each mode-0 hit adds one hit and its `T` to the current slot.
- Only the **pin** formula reads it, as the average damage per hit over the last 30 seconds (see MOVE-SYSTEM.md).

## 5.4 Spirit From a Hit [Confirmed]

- The attacker gains `own_spirit_gain`, **+3** if his Current Health is 48 or less.
- The defender's Spirit changes by `their_spirit_change` (signed).
- While bleeding, every gain or drain also gets the bleeding bonus (−1 / 0 / +1, parameter field 5).
- Spirit doesn't move while a wrestler is at empty, full or in Special!.
- Every hit taken in Special! removes 60 updates from the Special! timer.

The rest of the Spirit economy is in MOVE-SYSTEM.md.

# 6. Joint Stamina Damage

## 6.1 Normal Hits

$$
\text{JointStamina}_i \mathrel{-}= \text{MoveDamage}_i \qquad \text{(floor 0)}
$$

## 6.2 Submission Skill

**Only while the defender is held in a submission** (state 73), the attacker-versus-defender **submission skill** matrix is added to each joint value that is **not 0**. **[Confirmed]**

- It doesn't apply to pins, or to the opening hit of a submission.
- Submission skill is parameter field 22.

Let $M_i$ be the record's damage to joint $i$ and $K$ the matrix value:

$$
\text{JointStaminaDamage}_i = M_i + K \qquad (M_i \ne 0)
$$

|Attacker ↓ / Defender →|Novice|Normal|Expert|
|---|---|---|---|
|**Novice**|0|−0.3|−0.5|
|**Normal**|+0.3|0|−0.3|
|**Expert**|+1.0|+0.5|0|

**[Confirmed]**

# 7. Submissions [Confirmed]

**Current implementation, 2026-10-26:** `mat.ts` plays continuation pairs in
72/73 and runs the wrench, escape and tap-out paths below; pin-type holds use
74/75. The preview supplies no crawl or release plan, so it pauses when those
choices are needed. The core exposes a submission-defeat callback; match
resolution remains with the director. The three wording questions below were
settled on 2026-11-24 (decision log §28).

- **Wrench:** every **31 updates**, the continuation record hits the held wrestler (mode 1, plus the skill matrix).
- **Tap-out:** at a wrench, if the record is a submission, the held wrestler's Spirit is **90 or less**, and the targeted joint is at **0**, he submits. **[Inferred]** The targeted joint is the record's part hit.
- **Escape:** the held wrestler's escape timer starts at

$$
\left\lfloor \frac{300 + \text{AttackerSpirit}/2 - \text{Spirit}/4 - \text{Health}}{2} \right\rfloor \text{ updates} \qquad (60 \text{ in Special!})
$$

  and drops by 1 every update, plus 1 for every 4th accepted button press (presses count at most once every 3 updates). Below 0, he escapes. It is computed once, when the hold starts.
- **Rope break:** with the rope-break rule on and a record flagged `rope_break_applies` (and not `ignores_the_ropes`), the hold breaks when the held wrestler, in the ring, touches an in-ring rope. Unless the record is flagged `no_crawl_to_the_ropes`, the held wrestler crawls toward them on any press.
- Lower health and Spirit give a **longer** escape countdown, so a worn-down wrestler stays in the hold for more wrenches. Offense parameters matter only through health damage dealt before a hold starts (PARAMETERS.md §5).

**Approved resolutions (2026-11-24, decision log §28):**

- **Health term:** the formula is the rule. It subtracts health, so lower
  health gives a longer escape countdown. The earlier prose, which said lower
  health shortens the escape, was a summary error. The timer is not
  recalculated when a wrench lowers health. Examples: a fresh defender (255
  health, 50 Spirit) against a 50-Spirit attacker gets 28 updates and escapes
  before the first 31-update wrench. A worn defender (80 health, 30 Spirit)
  against an 80-Spirit attacker gets 126 updates, about four wrenches.
- **Termination:** escape happens strictly **below 0**, as for the pin
  kick-out. HFSM-BLUEPRINT.md §7's floor at 0 covers the stun and get-up
  clocks.
- **Rope break:** contact with an in-ring rope. "230 units" is the ropes'
  distance from ring centre (`nm-ring-geometry.csv`), not a range. The
  match-rules table says the wrestler must be "touching the ropes".

# 8. KO and Bleeding [Confirmed]

- **Bleeding:** after a hit, if the bleeding rule is on, the record's bleed chance isn't 0, the victim can bleed (parameter field 2) and the two aren't partners, one roll at

$$
P = \frac{1000}{15 - \text{field 2} - \text{record bleed} - \lfloor \text{Spirit}/30 \rfloor} \quad \text{(out of 1000)}
$$

  While bleeding, health regenerates field 4 points every 90 updates instead of field 3 every 60, and Spirit changes get the field-5 bonus.
- **KO:** after a hit, if the record's KO chance isn't 0, the victim's Current Health is **below 25**, he isn't on the apron and isn't in Special!, one roll at `[16, 133, 166, 222, 333, 666][record KO]` out of 1000. Success sets his KO bit; with the KO rule on, it ends the match.
- **What the target plays** **[Confirmed]**: after a strike, a KO success sends him to **46** (knocked flat) and a bleed success to **47** (knocked flat with a fresh cut). Those rolls are the only way into 46 and 47. How the KO plays out after that belongs to the match director document.
- **Approved VPG animation fallback [Unverified]:** both 46 and 47 play file **12603** for **45 updates**, then enter **49** face up. State 47 also carries the fresh-cut effect. This is an agreed stand-in for the missing selector (MOVE-SYSTEM §10.2), not a traced No Mercy rule.

# 9. Worked Example (Figure 4 Leg Lock)

No Mercy records 1534 (the hold) and 1535 (each wrench). Equal parameters, so Factor 2 is 0. The attacker's legs are at 35.0, and his Spirit is 64 points above the defender's. He is Expert, the defender Novice.

### The hold starts (record 1534, `D` = 5)

|Factor|Attacker not in Special! (S = 35)|Attacker in Special! (S = 50)|
|---|---|---|
|Factor 1|⌊85 × 5 × 0.01⌋ = **4**|⌊100 × 5 × 0.01⌋ = **5**|
|Factor 2|0|0|
|Factor 3|⌊64 / 20⌋ = **3**|**3**|
|Main Health Damage|**7**|⌊8 × 1.2⌋ = **9**|
|Max Health damage|max(1, ⌊7/4⌋) = **1**|max(1, ⌊9/4⌋) = **2**|

- Mode 0: logged.
- Joint damage: **3 legs, 3 flying**. No skill bonus, because the defender isn't in state 73 yet.

### Each wrench (record 1535, `D` = 2)

|Factor|Not in Special!|In Special!|
|---|---|---|
|Factor 1|⌊85 × 2 × 0.01⌋ = **1**|⌊100 × 2 × 0.01⌋ = **2**|
|Factor 3|**3**|**3**|
|Main Health Damage|**4**|⌊5 × 1.2⌋ = **6**|
|Max Health damage|**1**|**1**|

- Mode 1: not logged.
- Joint damage: 2 + 1.0 = **3 legs**, 2 + 1.0 = **3 flying** (Expert vs Novice).

# 10. Summary of Engine Behavior

- Health and joint stamina are **separate but linked**: the attacker's own joint stamina scales the health damage he deals.
- Spirit and Special! give momentum swings: up to +5 damage, ×1.2, and full joint power in Special!.
- **Technical** moves deal joint damage only: no Current Health, no Max Health, no log.
- **Max Health** always drops at least 1 when a move has base damage.
- The **submission skill** matrix applies only while a submission is held.
- The **held limb** drives the hurt animations.

## Open Items [Unverified]

- What reads the same-slot repeat counter kept by the move chooser.
- How a KO plays out after state 46 (match director document).
