# Reversals and Counters

How a grapple is reversed, how strikes are guarded and countered, and every other counter a wrestler can make.

**Implementation status, 2026-10-26:** guard 76/77, paired strike counters
100/101, provisional kick catch 105/106, lock-up reversal rolls (`type 1`/`8`),
`nm-reversal-variants.csv` variant selection, `t9` front/turnbuckle swaps,
back/apron counters (`84/85/162/148/152`), chained grapple links (`73–80`,
`108–123`) with automatic giant rolls, standing grapple defense `107 -> 108/109`
(provisional `11878` on `107`, explicit selector/placement hook on `108/109`),
simultaneous-grab role swap and voluntary running Roll/Cartwheel (`6`, slot `208`)
are implemented. Milestone 8's mat module also implements ground-grapple
Spirit-only (`type 0`) reversal checks and fixed posture reversal selection.
Ground setup/playback still needs production selectors. Counter placement 15021 and paired
`108/109` selector/placement remain missing; whip/carry reversals (`M9`),
dazed-counter animations and the unmapped running `L` evade remain explicit
hooks/future milestone slices. See the [project handoff](../HANDOFF.md) for
validation and how to resume.

**Package H Increment 2, 2026-11-27.** The front Irish whip, role swap,
first-rope counter and corner counters 25/26 are implemented. The slot-219
counter uses the reviewed kind-1 apron pair. Carry playback (`89/90`) and
Batch-2 reversal updates (`dazedCounter` `50/51/53` / state `104` `11887`, plus
kick-catch `11888/11889` looping playback and `record 856` → `slot 81`
preloading; [decision log §§50–51](IMPLEMENTATION-DECISIONS.md#51-item-3-batch-2-combat-slices-integrated-dazed-counters-505153--104-state-153-roll-away-stage-a-and-kick-catch-clips-105106--100101--2026-12-16))
are implemented.

> **Source.** Every rule here is **WWF No Mercy (USA) NTSC‑U v1.1** behaviour, as traced from the game's code and data. VPG follows No Mercy unless a rule is marked **VPG design**.
>
> **Status tags**: **[Confirmed]** seen in No Mercy's code · **[Data]** read from No Mercy's tables · **[Inferred]** reasoned, not proven · **[Unverified]** not traced; build a placeholder.
>
> **Naming.** States and slots by No Mercy's numbers, with a name beside them.
>
> **Time** is in **updates**: the match logic runs 30 updates per second, and animations advance one half-frame per update.
>
> **Chances** are out of 1000. A roll draws R from 0–999 and succeeds when **R ≤ P**, so P = 500 is a 50.1 % chance. P = 0 always fails without drawing.

**Kickoff revision, 2026-10-21.** User-approved running defenses are
**VPG design** (§7.5). R is the Roll/Cartwheel in state 6, slot 208; L has a
separate running evade whose numeric mapping is still missing. The
[implementation decisions](IMPLEMENTATION-DECISIONS.md) track that gap and the
unresolved whip-control and chance-table questions. Research exports remain unchanged.

---

## 1. Overview

A **grapple reversal** happens when the **defender** wins a reversal roll during the lock-up and the **attacker** then picks a move that can be reversed. The roll and its effect are two separate steps:

1. **The roll** happens on the defender's first button press during the lock-up. It only stores "reversed".
2. **The effect** happens when the attacker picks his move. If that move isn't reversible, the stored success is thrown away. **[Confirmed]**

A grapple move is any move picked from a lock-up: **A** or **B**, alone or with a D‑pad direction; **C‑Down** (Run) for an Irish whip; or the **stick** for a special (§4).

|Where|Reversal|
|---|---|
|standing grapples, front and back|the lock-up roll (§2) **[Confirmed]**|
|turnbuckle grapples, front and back|the same roll and resolution **[Confirmed]**|
|apron grapples, in both directions|the same roll; the defender plays his own counter (§3.1) **[Confirmed]**|
|ground grapples|a separate Spirit-only roll (§7.1) **[Confirmed]**|
|Irish whips|a won lock-up roll also reverses the whip (§3.5) **[Confirmed]**|
|running and whip-catch grapples|no lock-up, so no roll; only the grapple block stops them (§4.1). A whip catch connects straight into its throw half (slot + 1); the throw is a follow-up, not a reversal **[Confirmed]**|
|strikes|no roll: the guard and strike counters (§5, §6)|

---

## 2. The Lock-Up Reversal Roll

### 2.1 The Input Window [Confirmed]

- The defender must press **A, B, L or R**. The roll happens on that press.
- **One roll per lock-up.** More presses don't raise the chance; an "already rolled" mark blocks further rolls until the next lock-up starts.
- If nothing is pressed, nothing happens that update, and the check runs again the next.
- The press must come **before the attacker picks**. The check runs every update of the defender's lock-up state (82) until then:

|Phase|Updates|
|---|---|
|positioning after the grab|6|
|attacker's time to pick, **strong** grab|210|
|attacker's time to pick, **weak** grab|150|
|attacker's time to pick, defender in Special!|90|

- If the timer runs out, or the attacker presses **R alone**, the hold breaks with no move.
- The attacker picks on his first press of A, B, L, C‑Up, C‑Down or C‑Right, or by tilting the stick with Special! from the grab. The pick reads a press from this update **or the last one**, so a defender who waits can lose the window on the very next update.

### 2.2 The Spirit Band [Confirmed]

The base chance comes from the **defender's Spirit**:

|Defender's Spirit|P|Chance|
|---|---|---|
|100|500|50.1 %|
|81–99|333|33.4 %|
|61–80|250|25.1 %|
|31–60|125|12.6 %|
|11–30|62|6.3 %|
|0–10|31|3.2 %|

The same values form a second, identical table that the ground grapple reversal uses (§7.1).

**Random numbers.** No Mercy draws from a pool of 32 pre-rolled values: each draw picks one of the 32 at random, returns it and refills that slot from the generator. Each value is uniform 0–999. VPG can draw straight from a seeded generator; copying the pool only matters for move-for-move replay parity with No Mercy. **(VPG design)**

VPG's selected generator is PCG32 with rejection-sampled 0–999 draws
(MOVE-SYSTEM.md §2). Keep the routine's **R ≤ P** comparison and no-draw gates;
choosing the generator does not change these chance tables.

### 2.3 Special! [Confirmed]

|Attacker|Defender|Effect|
|---|---|---|
|in Special!|not in Special!|**no reversal**: the check exits before the roll, so no random number is used|
|in Special!|in Special!|normal rules. With a strong grab the defender's **max** health is used (§2.4), so ×2 or ×4 often applies|
|not in Special!|in Special!|normal rules, and the attacker's time to pick drops to **90**|

Many special grapples have no reversal animation or slot, which is probably why the gate exists. [Inferred]

### 2.4 Strong Grab Health Scaling [Confirmed]

Only for a **strong** grab (A held 8 updates before the grapple attempt; it covers front, back, turnbuckle and apron holds).

- Health used: the defender's **current health**, or his **max health** if he's in Special!.

|Defender's health|Effect|
|---|---|
|≥ 192|P × 4|
|128–191|P × 2|
|below 128|none|

So strong grapples are much harder to land early in the match.

### 2.5 Weight [Confirmed]

$$
W = \left\lfloor \frac{\text{defender's weight factor}}{3} \right\rfloor - \left\lfloor \frac{\text{attacker's weight factor}}{3} \right\rfloor, \qquad W > 0 \Rightarrow P \times 2
$$

There's no penalty when W ≤ 0. The **weight factor** is computed at match setup from the listed weight: `(weight in lb − 100) / 42`, integer division (PARAMETERS.md, field 21). Roster weight codes 500 and 503 count as 120 lb, 501 as 140 and 502 as 300.

|Weight factor|÷ 3|Examples|
|---|---|---|
|2|0|X‑Pac, Chris Benoit, Eddie Guerrero, Jeff Hardy, Chris Jericho, Kurt Angle (≤ 225 lb)|
|3|1|Steve Austin, Triple H, Shawn Michaels, Edge|
|4|1|The Rock, Mankind, Test, Bradshaw|
|5|1|Undertaker, Kane, Big Boss Man, Albert|
|7|2|Rikishi, Mark Henry|
|10|3|Viscera|
|11|3|Andre the Giant|

So anyone up to 225 lb never gets the bonus, and anyone heavier gets ×2 against them. 226–315 lb all count the same.

**Example**: Jeff Hardy (2) grabs Undertaker (5), who has 61–80 Spirit. Base 250; 5 ÷ 3 = 1, 2 ÷ 3 = 0, so ×2 = 500, a 50.1 % chance. With a strong grab and Undertaker at 192+ health: ×4 = 2000, capped, 100 %.

**Weight class.** The same setup sets one of three class flags in the profile: under 131 (≤ 230 lb) `0x400`; 131–299 `0x800`; 300 or more (≥ 400 lb) `0x1000`, the **giant** class.

### 2.6 Giants [Confirmed]

The giants are **Rikishi, Mark Henry, Viscera and Andre the Giant**: the weight class sets it, not a per-wrestler setting.

For a **giant defender**:

- **No press is needed.** The roll happens as soon as the lock-up starts.
- The chance is **replaced** by a Spirit-gap formula; weight and health don't count:

$$
P = 500 - 10 \times \max(0,\ \text{attacker's Spirit} - \text{defender's Spirit})
$$

- The ringside-companion rule (§2.7) doesn't apply to giants.
- **Moves that can't lift a giant**: if the attacker picks a move whose record isn't marked *works on a giant*, it's replaced by slot **159** (front) or **161** (back).
- **Back reversal**: a giant reversing from behind plays slot **162**.
- **Chained grapples**: when a finished move links into a back grapple (73–80, picked at random within the weak or strong four) or a turnbuckle grapple (108–123) against a giant, one automatic roll with the giant formula runs. It needs a reversible record and passes the Special! gate. Success: the giant plays his counter (162 when the chained move became 161, else 84 / 85, or the front variant for turnbuckle moves).

> **VPG implementation (`GIANT159-AND-KC-FOLLOWUP-SPEC` `GP-D1..GP-D3`):** Front fallback `159` (`17159`, `likely`) and back fallback/reversals `160–162` (`17161/17163/17165`, `likely`) are catalogued and wired, with actor-root rebases on `17160` (`160`) and `17164` (`162`) via `giantReversalActorRootRebaseFiles`.

### 2.7 Ringside Companions [Confirmed]

In some match modes, players 3 and 4 can be a **ringside companion**: the associate named in player 1's or 2's profile, present at ringside from the bell. (A **run-in**, who arrives later, is different and isn't affected.) A ringside companion:

- never gets a lock-up reversal success, unless he's a giant;
- has no ground grapple reversal, no strike counters and no dazed counters;
- has Spirit capped at 99, so he never reaches full or Special!;
- can't have his finisher stolen;
- can't escape a shoulder carry.

### 2.8 The Whole Calculation (Standing Lock-Up)

0. **Gates**, every update of the defender's lock-up: attacker in Special! and defender not → no reversal. Already rolled → no reversal. No A, B, L or R pressed (and not a giant) → wait.
1. **Spirit band**: P from §2.2.
2. **Weight**: × 2 if W > 0 (§2.5).
3. **Strong grab**: × 4 or × 2 by health (§2.4).
4. **Giant defender**: replace P with the giant formula (§2.6).
5. **Cap**: P = max(0, min(P, 1000)).
6. **Roll**: P = 0 fails; otherwise reversed if R ≤ P. The real chance is min(P + 1, 1000) / 1000.
7. **Result**: mark "already rolled"; on success also mark "reversed", unless the defender is a ringside companion.
8. **Effect**, when the attacker picks: an Irish whip is swapped at the whip's reversal frame (§3.5); a reversible move is reversed (§3); anything else loses the success.

**Effective chance after multipliers:**

|Spirit|Base|× 2|× 4|× 8 (weight and strong)|
|---|---|---|---|---|
|100|50.1 %|100 %|100 %|100 %|
|81–99|33.4 %|66.7 %|100 %|100 %|
|61–80|25.1 %|50.1 %|100 %|100 %|
|31–60|12.6 %|25.1 %|50.1 %|100 %|
|11–30|6.3 %|12.5 %|24.9 %|49.7 %|
|0–10|3.2 %|6.3 %|12.5 %|24.9 %|

---

## 3. What a Successful Reversal Does

### 3.1 The Attacker Picks a Move [Confirmed]

The slot comes from the move-selection table (§4.2). Then:

1. The defender isn't marked "reversed" → no reversal.
2. The chosen move's record isn't **reversible** → the success is thrown away and the move runs normally. 350 of the 2,095 move records are reversible.
3. Otherwise it depends on the hold:

|Hold|What the defender does|States after|
|---|---|---|
|**back**, weak|plays **his own** slot **84**|defender 85 (actor), attacker 86|
|**back**, strong|plays his own slot **85**|defender 85, attacker 86|
|**back**, giant defender|plays his own slot **162**|defender 85, attacker 86|
|**apron**: attacker in the ring, defender on the apron|plays his own slot **148**|defender 85, attacker 86|
|**apron**: attacker on the apron, defender in the ring|plays his own slot **152**|defender 85, attacker 86|
|**front** or **turnbuckle front**|the **attacker's** move starts; the reversal is the attacker's slot **+ 1 + n**, from the **attacker's** moveset|attacker 85, defender 86, then swapped (§3.3)|
|**turnbuckle back**|as front, but n is always 0: slot + 1 (131 / 133 / 135 / 137)|attacker 85, defender 86, then swapped|

### 3.2 Picking the Variant (Front and Turnbuckle Front) [Confirmed]

- **n** (0–3) comes from the **reversal variant table**: the row is the **defender's reversal style** (PARAMETERS.md, field 1), and the column is the **record** of the attacker's chosen move, not its slot. The full table is `nm-reversal-variants.csv`. [Data]
- The roster uses styles 0 (40 wrestlers), 2 (22), 1 (1) and 3 (1).
- Only 117 of the 2,136 records ever pick past the first variant; every other record gives n = 0.
- For front and turnbuckle-front moves the pick always lands on a variant that has an animation. For turnbuckle-back (130–136), the giant fallbacks (159, 161) and 287, n is always 0. [Data]
- The variants aren't stored in the moveset: they're **derived at load** from the base move's family (MOVE-SYSTEM.md §4.2). So the same move can be reversed in up to four ways, chosen by **who is reversing**.

### 3.3 The Swap Frame (Front and Turnbuckle) [Confirmed]

- The attacker's move animation starts as normal.
- When it reaches its **reversal frame** (timing byte t9; 0 counts as 1), the attacker switches to the receiver half of the reversal and the defender to its actor half. The states swap: defender 85, attacker 86.
- 1,962 of 2,095 attacker animations have reversal frame 1, so in practice the swap is immediate. Per-move frames are in `nm-move-timing.csv`. [Data]

### 3.4 Damage and Spirit [Confirmed]

- A reversal is an ordinary move: its record deals damage at the end of its animation through the normal damage formula (DAMAGE-SYSTEM.md). There's no extra "reversal damage".
- Spirit comes from the reversal record's own values. The cancelled move gives nothing.

### 3.5 Irish Whip Reversal [Confirmed]

If the defender won the roll and the attacker presses **Run**:

- the whip starts normally (whipper 11, whipped 12);
- at the whipped wrestler's reversal frame, the "reversed" mark **swaps whipper and whipped** (engine record 4);
- there's no reversible check, so every whip can be reversed.

**Package H Increment 2 D5 [Unverified].** The standard whip pair has no
timing CSV row. The swap uses frame 1 and restarts the start clips with
the roles exchanged. Engine record 4's effects remain untraced.

### 3.6 Both Grab at Once [Confirmed]

If the target was making his own grapple attempt, within its first 3 updates, when the grab connected, the lock-up starts **role-swapped**: the target becomes the attacker, with 210 or 150 updates to pick.

---

## 4. Move Selection

### 4.1 Making the Grab [Confirmed]

- A press of A starts a grapple attempt. If B is pressed too, it becomes a strike instead.
- **Tap or hold**: holding A for **8** updates makes the grab **strong**; releasing earlier makes it **weak**.
- The grab only connects inside the attempt animation's window:

|Attempt|Animation length|Grab window|
|---|---|---|
|weak|22 updates|updates 13–14|
|strong|34 updates|updates 20–21|

Embedded GLB metadata verifies attempt files **11892/11893**. Their missing
timing rows use the documented clocks above; the approved missed-grab fallback
returns through **48** (`UNVERIFIED`, HFSM-BLUEPRINT §5.2). Exact contact geometry
and candidate order remain required inputs, rather than invented defaults.

- **Grapple block**: pressing **L** while standing, when no other L action applies, starts the block (107). The block animation plays once, and any grab that connects within **5 updates** of the press is countered (pair 108 / 109). It's a timed press, not a hold. R is the strike guard (§5).

### 4.2 Picking the Move [Confirmed]

|Hold|Weak A|Weak B|Strong A|Strong B|Stick (Special!)|
|---|---|---|---|---|---|
|front: no direction / Left‑Right / Up / Down|1 / 2 / 3 / 4|5 / 10 / 15 / 20|25 / 30 / 35 / 40|45 / 50 / 55 / 60|70|
|back: no direction / any direction|73 / 74|75 / 76|77 / 78|79 / 80|81|
|turnbuckle front|108|113|118|123|128|
|turnbuckle back|130|132|134|136|138|
|apron: attacker in the ring, opponent on the apron (A or B)|145|145|146|146|147|
|apron: attacker on the apron, opponent in the ring (A or B)|149|149|150|150|151|

- **Front diagonals (VPG design):** Up/Down takes priority over Left/Right. The virtual pad first resolves opposing directions by last input wins.
- **Simultaneous choices (VPG design):** eligible finisher steal first, then Run → L → C-Up → C-Right → A → B. L applies only from the front; R alone breaks off. The 150/210/90-update picking clock starts after the six positioning updates (HFSM-BLUEPRINT §5.3).
- **From the ringside floor**: a grab on an opponent standing on the apron plays fixed slot **154** (the same move for every wrestler; pair 156 / 157). A grab on an opponent in the ring, or also outside, goes to pair 134 / 135. Neither is a lock-up, so neither has a roll.
- **Special**: needs all three: Special! when the grapple attempt **started**, a **strong** grab, and the stick tilted.
- **Finisher steal**: A+B together, with Special! at the start, a strong grab, and a defender who isn't a ringside companion → the defender's **own** slot 70 (front) or 81 (back).
- **Run** (C‑Down) → Irish whip. A strong grab makes a strong whip.
- **L** (front only) → corner hang (pair 62 / 63).

**Package H Increment 2 D1–D4 [Unverified] & AG-D1 (2026-12-14) [VPG design].** Slot 154 uses record 746
and plays 16870/16871 from the floor and apron surfaces. Kind 1 uses
11890/11891 on the slot-219 counter path. Under AG-D1 ([APRON-AND-POST22-DECISIONS.md](APRON-AND-POST22-DECISIONS.md#ag-d1--floor--ring-selector-kind-3-when-the-receiver-faces-the-grabber-kind-4-otherwise)),
a standing floor grab on a standing (`state 1`) in-ring opponent enters `134/135`
using kind 3 (`13072/13073`) when the receiver faces the grabber (within 60°) and
kind 4 (`13074/13075`) otherwise. Kinds 5 and 6 (mid-motion duplicates) and kind 2
(untraced front kick `13067`) stay unwired.

---

## 5. The Guard [Confirmed]

- **Guarding (76)**: R held from standing. The guard lasts at least **5 updates** and keeps turning to face the focused opponent, up to 30° per update. Its age counts up from 0. Releasing R after 5 updates plays the stand animation and returns to standing **6 updates** later.
- **It covers the front half.** A guard stops any strike that isn't **from behind** (MOVE-SYSTEM.md §10.2). Since he keeps turning to face the opponent, it's nearly always facing the right way, unless the opponent gets behind him faster than 30° per update.
- **Blocking (77)**: a blocked strike plays a 4-update blocked-strike animation (by movement style and hurt set). **No damage.** At the end the blocker gets engine record 3 (**+1 Spirit**) and goes back to 76 with his guard age set high, so nothing can be countered off a block.
- **Strong strikes are blocked like weak ones.**
- **What a guard can't block**:
    - weapon strikes (38 / 39), the weapon run (8), and strikes with flag `0x100000`;
    - any hit from behind;
    - a flag-`0x40` strike when the guarder stands in one particular area.
- **A runner who runs into a guarding wrestler** doesn't strike at all: he goes to state 5 (running into each other), and the guarder blocks (77).
- **Two strikes in the same update.** There's no priority rule. Each strike runs its own hit test in its own wrestler's turn, and a striker can be hit. So when both are in their hit windows on the same update, the one whose turn comes first (HFSM-BLUEPRINT.md §2) connects, and his hit ends the other's strike. If the first one misses, both can land. [Inferred from the turn order and the candidate filter]

## 6. Strike Counters [Confirmed]

- **Window**: the defender must be **guarding** (holding R, state 76) and must have **started** guarding at most 2 updates before the strike connects (guard age < 3). The strike is tested every update of its animation's hit window (timing bytes t3–t4; MOVE-SYSTEM.md §6.1). No roll.

|Incoming strike|Counter|
|---|---|
|Weak punch (slots 172/173)|defender's own slot **180**; **181** if he is in Special! **and** at Spirit 100|
|Weak kick (174/175)|**catch** (states 105/106), then A → slot 183, B → 184, within 90 updates (30 if the kicker is in Special!). Catcher in Special! → **185** at once. No press → the kicker escapes with his own slot 182.|
|Strong / running strikes|the defender plays the **attacker's** slot + 1 (187, 189 … 203) from the attacker's moveset|
|Turnbuckle strikes (107–109)|pair 102/103|

**Observed in supplied footage, 2026-10-24:** Austin's ordinary weak-arm-strike
counter deflects Rock's arm, then automatically executes Austin Punch (slot
180 → own slot 188), with no additional input. Countering Rock's standing
clothesline catches the arm and takes him into a ground submission (counter
slot 191 → continuation; actor 72 / receiver 73). These establish the action
sequences, not numerical placement offsets. See MOVE-SYSTEM §6.4 for the
retained runtime-end-flag discrepancy and current handoff implementation.

**Which counter pair starts**, checked in this order from the front:

|Incoming|Pair|
|---|---|
|a strike with flag `0x100000`|144 (the guarder alone)|
|the attacker playing slot 183|186 / 187|
|the guarder standing in one particular area (location bit 8)|no counter|
|the attacker in 7 (except slot 204), 8, 32, 34, 35, 38, 39 or 191, playing a kick (174 / 175)|the **catch**, 105 / 106|
|the same, playing 107–109|102 / 103|
|the same, playing 219|134 / 135|
|the same, anything else|the punch counter, **100 / 101**|

*(Doc correction AG-D6, 2026-12-14: an earlier table line listed "73 or 219"; slot 73 is Back grapple weak, not a strike, so only slot 219 enters 134/135.)*

- **From behind**, a guarder gets nothing and the strike lands. A target who isn't guarding but is in the dazed-counter path (50 / 51 / 53) **rolls away** instead (state 104: 28 updates, 1.9 m, a 150° turn, then back to stance).
- **Not counterable**: 36 (strike at a runner, slot 205) and 37 (recovering attack). A fresh guard just **blocks** them. **[Confirmed]**
- A ringside companion (§2.7) never counters.
- **Strike at a runner**: its counter slot would be 206, which the loader never fills.

**Kick-catch clips and follow-up handoff (`KC-D1..KC-D10`, 2026-12-16,
[decision log §51](IMPLEMENTATION-DECISIONS.md#51-item-3-batch-2-combat-slices-integrated-dazed-counters-505153--104-state-153-roll-away-stage-a-and-kick-catch-clips-105106--100101--2026-12-16)):**
states **105/106** now map and play the embedded **11888/11889** shared pair
(`catching-a-kick` / `kick-caught-by-the-actor`, `14` played half-frames looped
without root motion under `kickCatchFallbacks` `[UNVERIFIED]`,
[KICK-CATCH-SPEC.md](KICK-CATCH-SPEC.md)) during the **90-update** decision
window (**30** if the kicker is in Special!), keeping the documented
183/184/185 follow-ups, immediate Special! `185`, and own-slot-182 timeout
escape. On entry (`VPG design`), the catcher stays anchored while the kicker
snaps to `[−0.03, 0, 1.08]` m / `191.0°` (`hypothesis`) after in-ring
`clampLockupTravel` pre-fitting; follow-ups out of `105/106` use the `KC-D4(a)`
unified family placements (with `blendEntry` enabled and `record 856` →
`slot 81` plus giant `161` preloaded). The catcher's input is read in his own
turn with **A → slot 183** priority on simultaneous A+B edges (`VPG design`).
Although timing rows **13577/13578** use catch names, their record-170 join
stays Powerbomb Pin 07 continuation assets (MOVE-SYSTEM §13.3).

---

## 7. Other Counters

### 7.1 Ground Grapple Reversal [Confirmed]

- state 70 = the wrestler applying the ground grapple;
- state 71 = the one on the mat. **[Confirmed]**

The check:

- Gate: the actor is in Special! and the one on the mat isn't → no reversal.
- No reversal if the one on the mat is a ringside companion (§2.7).
- Needs A, B, L or R. One roll, using the **first** table only: Spirit, no weight, no health.
- Success → the one on the mat plays the ground reversal: the actor's slot + 1. **[Confirmed]**
- These eight reversal slots are fixed fills. Each is index 1 of its category's list, so **every wrestler has the same eight ground reversals**.
- Reversing a ground special (155–158) still plays the posture's regular reversal.

|Opponent's posture|At the head|At the feet|
|---|---|---|
|Face up|236 → 237|240 → 241|
|Face down|238 → 239|242 → 243|
|Sitting|244 → 245|248 → 249|
|Sitting, face-down flag|246 → 247|250 → 251|

The actor's slot is picked from posture and position. In Special!, a lying (not sitting) opponent gets 155–158 instead, if that slot is filled.

### 7.2 Dazed Counters [Confirmed]

While dazed (50), doubled over (51) or staggering (53), a press of R, L or A made under 3 updates ago and still held allows a roll:

|Type|P|
|---|---|
|12|by a per-wrestler counter: 120 → 100 … 0 → 666|
|13|700|
|14|500|
|15|600|

- What each success plays was not traced. **[Unverified]**
- **Implemented VPG behavior (`DC-D1..DC-D10`, 2026-12-16, [DAZED-COUNTER-SPEC.md](DAZED-COUNTER-SPEC.md)):**
  qualifying held buttons (`pressAge(b) < 3 && (down & b) !== 0`) roll once per
  opportunity using `50 → 700` (type 13), `51 → 600` (type 15), or `53 → 500`
  (type 14), excluding ringside companions (type 12 stays deferred). On grabs,
  `L` takes priority into `108/109` and `A` into a role-swapped weak lock-up;
  on strikes from behind in ring/floor locations, a won roll enters protected
  `STATE.ROLL_AWAY` (`104`, mapped `11887` `roll-away-dodge-11887` → `48`),
  missing cleanly while clearing stun. CPU `dazedRoll` stays disabled for
  baseline replay parity (`[decision log §51](IMPLEMENTATION-DECISIONS.md#51-item-3-batch-2-combat-slices-integrated-dazed-counters-505153--104-state-153-roll-away-stage-a-and-kick-catch-clips-105106--100101--2026-12-16)`).

### 7.3 Whip Counters [Confirmed]

Whip counters use the **whip counter table** (100→1000, 81→500, 61→333, 31→250, 11→200, 0→125), rolled on the **runner's** Spirit:

- **Into the corner**:
    - window: whipped and running, between **75 and 175** units from the corner;
    - input: one press of A, B, L or R, **one roll per whip**.
    - A → corner counter move (slot 207, state 26);
    - B, L or R → stop and turn round (state 25, 17 updates).
- **Off the ropes**:
    - window: the first rope only, in the first 3 updates of the rebound;
    - input: A, B, L or R.
    - **B, L or R** → he grabs the ropes and stops (34 updates); the run ends.
    - **A** → he rebounds normally, with the **A-mark** set.
    - **The stop rule**: at the end of a rebound, a runner who still has the whipped bit (MOVEMENT.md §4.4) and **no** A-mark, on his second rope or later, stops and stands (state 1). Every rebound clears the whipped bit, so this only fires if something sets it again after the first rope, and what would do that wasn't found. No other effect of the A-mark was found. **[Confirmed]** (other readers of the mark: **[Unverified]**)
- **Into a solid outside wall**: a whipped runner who hits the barricade, the steps, the ring skirt or the announce-table box goes to **state 21**:
    - impact animation, 11 updates; then one press of A, B, L or R rolls the **type 3** check (this table);
    - **success**: he recovers (25 updates) and ends standing;
    - **failure**: he falls (49 updates), ends **dazed**, and takes a **type 4** stun of `180 − (Spirit/2 + Health/4)` updates. **[Confirmed]**
- **Into a ring post**: within 0.55 m of a post, state 22. No counter: he falls (45 updates) and ends lying. **[Confirmed]**
- **Gate**: no counter when the whipper is in Special! and the runner isn't. All of these also need profile flag `0x2000` on the runner, which every roster wrestler has. **[Data]**

**Open VPG control rule:** forced and voluntary runs use states 3/4 with
different run flags. A forced runner cannot use the ordinary voluntary stop
controls. The source clears whipped bit `0x20` at every rebound; when that
wrestler gains voluntary control after rebounding has not been decided
(MOVEMENT.md §4.5). Do not infer a new permanent forced-running state.

### 7.4 Grapple on a Turnbuckle Opponent [Confirmed]

Slots 141 / 142 aren't a reversal roll. They're an ordinary grab on an opponent who is on the turnbuckle.

- The grab connects while he is climbing or perched (state 10), in the dive states 121–125 before he has left, or in state 149 step 3.
- The attacker must be in the ring, and it can't be a running attempt.
- 141 plays if his facing is within 90° of the corner's direction; otherwise 142, from behind.

### 7.5 Standing and Running Defenses

|Situation|L / Evade|R / Block|
|---|---|---|
|standing|timed grapple defense (107, §4.1)|held strike guard (76, §5)|
|voluntary run|separate duck-around running evade; numeric mapping open|state **6**, slot **208**, the assigned **Roll** or **Cartwheel**|

- The R running action's state/slot and the two eligible moves are present in
  the data. The input is R pressed while running in the ring area. **[Confirmed] / [Data]**
- **L while running** ducks and moves around behind the focused opponent,
  ending facing him. The opponent continues his normal facing behavior, so
  getting behind him may create a brief opening before he turns. **VPG design**
- The L action is distinct from R's Roll/Cartwheel. Its state, slot/clip,
  displacement, timing and defensive windows are not yet specified. Do not
  assign a new numeric leaf or substitute 6/208 for it.
- A forced whipped runner cannot use these ordinary running defenses; he gets
  the whip counters (§7.3). Control after a rebound is the open rule noted there.

### 7.6 Escape From a Shoulder Carry [Confirmed]

- A wrestler carried on the opponent's shoulders (state 130, entered from a back lock-up + C‑Up) escapes by pressing buttons. It's a mash test on newly pressed buttons; the threshold wasn't recorded.
- Success plays his own slot 168. Not while the stick is tilted, and never for a ringside companion (§2.7).

---

## 8. Check Types of the Chance Routine [Confirmed]

Every roll goes through one shared routine, by type:

|Type|Formula|Used for|
|---|---|---|
|0|the Spirit band table (§2.2)|ground grapple reversal|
|1|the Spirit band × weight × health|lock-up reversal|
|2|health table (≥ 196 / 128 / 64 / 32 / 0 → 3 / 7 / 15 / 31 / 62; 0 in Special!)|no caller in the match code|
|3|the whip counter table (§7.3)|whip counters, a whip into a solid wall|
|4|bleed|after a hit (DAMAGE-SYSTEM.md §8)|
|5|KO (only when health < 25)|after a hit (DAMAGE-SYSTEM.md §8)|
|6|recovery|knocked flat (46)|
|7|lying-down roll|entering state 49 (HFSM-BLUEPRINT.md §7.2)|
|8|giant formula (§2.6)|lock-up with a giant defender, chained grapples|
|9|1000 / (4 − profile field 6)|state 138|
|10|weight and health rows|state 129|
|11|Spirit table 100 → 600 … 0 → 100|being picked up|
|12–15|by a per-wrestler counter / 700 / 500 / 600|dazed counters (§7.2)|
|16–18|a per-wrestler value × 100|two callers, not traced|
|19|ladder|knocked off a ladder|

**Approved VPG quick-recovery placeholder:** type 6's probability source is
missing. The user requested another existing chance type until it is available;
use **type 7's probability** from Blueprint §7.2:
`floor((100 − Spirit) / 40) / D × 1000`, D = 32 at health ≥128, otherwise 16;
0 in Special!. This substitutes the probability only, without claiming the
untraced type-7 success effect is quick recovery. Mark
`// UNVERIFIED: REVERSALS §8`; retain the source gap and do not invent a
profile-field-7 table.

**Approved VPG quick-recovery success [Unverified]:** a successful roll in
state 46 skips the lying timer and enters **78**, playing file **12153** for
**33 updates**. Its end code 2 returns to **48** (MOVE-SYSTEM §6.3). This is a
provisional success action until the original recovery selector is supplied;
mark `// UNVERIFIED: REVERSALS §8` in its implementation. It does not define
type 7's original success effect.

---

## 9. Open Items [Unverified]

Build each as a placeholder:

- what each **dazed counter** plays (§7.2);
- what the **pick-up reversal** (type 11) plays;
- any effect of the whip **A-mark** beyond the stop rule (§7.3);
- the mash threshold for the **shoulder-carry escape** (§7.6);
- what **C‑Right** starts in a lock-up;
- the separate L running evade's numeric mapping, timing, displacement and defensive windows (§7.5);
- voluntary control after a whipped rebound (§7.3);
- the missing quick-recovery (type 6) formula/table, and complete source tables for partially described check types (§8). A named check is not permission to invent its probability.
