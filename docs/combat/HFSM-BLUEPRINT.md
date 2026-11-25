# VPG HFSM Blueprint

The wrestler state machine for VPG: its states, how they're grouped, how two wrestlers are paired, how each state picks moves, and the order everything runs in each update.

> **Source.** The state model is **WWF No Mercy (USA) NTSC‑U v1.1**'s, as traced from the game's code. The grouping, object design and code are **VPG design**. Rules owned by other documents are referenced, not repeated:
> - **MOVE-SYSTEM.md**: time, input, slots and movesets, the move lifecycle, strikes, Spirit, pins
> - **MOVEMENT.md**: ring geometry, location, walking and running, collision, ring transit, the turnbuckle and dives
> - **REVERSALS.md**: every reversal and counter, and the guard
> - **DAMAGE-SYSTEM.md**: damage, joints, submissions, KO and bleeding
> - **PARAMETERS.md**: the wrestler profile
>
> **Naming.** States and slots are named by No Mercy's numbers, with a name beside them: "state 45 (hit by a strike)", "slot 205 (strike at a runner)". The number is the identifier.
>
> **Status tags**: **[Confirmed]** seen in No Mercy's code · **[Data]** read from No Mercy's tables · **[Inferred]** reasoned, not proven · **[Unverified]** not traced; build a placeholder.
>
> **Time** is in **updates** (30 per second). **Distance** is in game units (1 unit = 0.01 m), **angles** in degrees.
>
> **Implementation status, 2026-10-27:** milestones 1–3, 6 and the milestone-7 reversal slice are implemented. Milestone 4's strike/guard/counter handlers need browser review; the user-approved 15021/15023 placements are in the catalog and their real-clip handoff passes headlessly. Milestone 5's grappling/timer/recovery core still needs contact/lock-up/recovery selectors. Milestone 8 now has ground grapple, rollover, pin and submission handlers with timers, wrench damage and defeat callbacks, but production selectors/referee integration and cross-spec review remain. The full tree below is intended behavior, not a list of installed handlers. See the [project handoff](../HANDOFF.md) for the exact installed leaves, validation and next steps.

**Kickoff revision, 2026-10-21.** The agreed input, focus, movement and transit
changes are **VPG design** rules, not new No Mercy research claims. They take
precedence over the unchanged research exports. See
[implementation decisions](IMPLEMENTATION-DECISIONS.md) for the decisions,
milestones 1–3 file plan, animation join and remaining questions. The user has
authorized implementation in §10's build order.

---

## 1. Principles

1. **One update is one 30 Hz tick.** Given the same inputs and seed, a match plays out identically.
2. **No Mercy's state ids are the leaves.** Every leaf is one of No Mercy's 211 states, keeping its number. Multi-step states keep their steps as sub-states. The hierarchy above the leaves only groups them for shared rules; it never changes what a leaf does.
3. **States read the pad, not raw devices.** Every wrestler has a virtual N64 pad. A human's comes from `control-mappings.json`; the CPU writes its own. States read the same input words for both (MOVE-SYSTEM.md §3).
4. **Paired states are set together.** When one wrestler acts on another, an **engagement** puts both into matching states in the same update and holds what they share: roles, the pick timer, reversal bits and the move being played. This is No Mercy's pair setter.
5. **States pick slots; data supplies moves.** Each state's handler turns inputs and context into a **slot number**. The moveset turns that into a record and animations. No state contains a move name.
6. **Context lives in regions that don't own transitions.** Spirit, condition, location and control run beside the main state and are read by it. Only the Spirit region has states of its own, and they never change the main state directly.
7. **Wrestlers don't write each other's state.** An engagement or the match director owns cross-wrestler transitions. **Approved VPG exceptions:** match-owned collision APIs atomically put two runners into state 5, or a runner into 5 and a guard into 77, without an engagement; a match-owned strike-reaction API sets the target's reaction, with damage applied in the target's own turn. These APIs are implemented.

---

## 2. One Update

Everything below runs once per update, in this order. It's No Mercy's order; where VPG adds a choice it's marked. **[Confirmed]** unless marked.

|#|Step|What happens|
|---|---|---|
|1|**Director, before**|Run-ins come in or advance (director doc, to come).|
|2|**Player pass**|Every wrestler takes **one turn**, in the order below.|
|3|**Director, after**|The pin count, the match clock (one second per 30 updates), the count-out, then the defeat checks. A defeat raised by a state in step 2 is resolved **in the same update**.|
|4|**Animation**|Each wrestler's pose is sampled at his current half-frame for the renderer; paired receivers are placed against their actor. **(VPG design)**|

**The order of the player pass.**

1. The **starting player** moves up by one every update (1, 2, 3, 4, 1, …). So players run in index order only one update in four. **VPG design:** internal indices are zero-based, the first tick starts at index 0 (displayed player 1), and the starting index advances **after** the tick.
2. Wrestlers in an **engagement** go first, each pair back to back. Which half of a pair runs first isn't traced; VPG runs the **actor** first. **[Unverified]**
3. Everyone else follows, from the starting player.
4. A wrestler can ask to run **again** at the end of the pass (No Mercy's re-run flag). What sets it isn't traced. **[Unverified]**

**One wrestler's turn.**

1. **CPU**: if he's computer-controlled and not in state 163 (run-in arrival), the CPU writes his virtual pad (CPU document).
2. **Input**: his pad is sampled into the 10-update history and the input words are derived (MOVE-SYSTEM.md §3.2).
3. **State**: his state's handler runs its current step. For a paired strike counter, only this member's clip advances in this turn; the engagement releases both atomically when both halves have fewer than two updates remaining (§5.4). **VPG design.**
4. **Regions**: his Spirit timers and drift, health regeneration, and stun and escape timers. Where No Mercy ticks each of these inside the turn isn't traced; VPG ticks them last. **(VPG design)**

**Why the order matters.**

- **Strike damage lands in the target's turn.** A connecting strike only puts the target into state 45 (hit by a strike) or 53 (staggering). The damage is applied at **step 0 of that state**, in his own turn. So it lands later in this update if he runs after the striker, otherwise on the next update (MOVE-SYSTEM.md, *Strikes*).
- **Two strikes in the same update** go to whoever runs first: his hit moves the other into a reaction, which ends that strike (REVERSALS.md, *The Guard*).
- **The rotation makes both fair over time.** A fixed order would give player 1 every tie.
- **The CPU perceives the match as it stands at his turn**, including what earlier wrestlers did this update.

**Double defeats.** The director's checks in step 3 go in **player-index order**, not the rotating order. When two defeats of the same kind happen on the same update (a double KO), the lower-numbered player loses and the match ends before the other's is read.

**Replays** are out of scope. In No Mercy, while one plays, step 2 runs only the replay.

Rendering runs outside the update and interpolates between the last two poses. **(VPG design)**

The implemented generator is **PCG32**, with the seed/stream and unbiased 0–999
conversion defined in MOVE-SYSTEM.md §2. The existing virtual controller now
supplies held state, analog values and latched press edges to the combat sampler;
states consume the derived input words (MOVE-SYSTEM.md §3).

**Milestone 1 scheduling:** the runtime follows the per-wrestler sequence above,
including each member of a pair. It snapshots the normal turn order and tracks
completed turns, so a new pair cannot process a partner twice. §8's original
batched sketch is superseded. Strike-counter playback guards each member's
clock against advancing twice in a tick. Future reversal decisions still need
their own once-per-update processing.

**Re-run placeholder:** a requested rerun gets at most one extra state pass at
the end of the player pass, reusing that tick's input. Input histories, CPU and
per-update regions are not ticked twice. **[Unverified]**; what requests a rerun
in No Mercy remains untraced.

---

## 3. Regions

Each wrestler has one exclusive **main** region (§4) and four orthogonal regions.

|Region|Kind|Holds|Read by|
|---|---|---|---|
|**Spirit**|small state machine|Spirit 0–100 and the state Normal / Empty / Full / Special!, with their timers (MOVE-SYSTEM.md §8)|choosers (specials, taunts), damage, reversal gates, timers|
|**Condition**|data and rules|current and max health, five joints, held limb, bleeding, KO bit, last damage `T`, damage log, knockdowns in a row, strike hit count (DAMAGE-SYSTEM.md)|damage, timers, pins, hurt animation sets, reaction rolls, walk speed|
|**Location**|data|the location bits (ring, apron, floor, table and other boxes, turnbuckle), the two side numbers, and the walls touched this update (MOVEMENT.md §2). It changes only through animation location codes and the transit states.|choosers, transits, rope breaks, apron moves, hit candidates|
|**Control**|—|human or CPU, and which pad|the CPU and input steps of his turn|

The Spirit region's transitions come from its own timers and from events: a hit landed or taken, a taunt at full, a reversal. It tells the main region nothing; states read it when they need it.

---

## 4. The Main State Tree

Leaves are `id name`. Paired leaves are shown as `actor / receiver`. Superstates are VPG groupings.

```text
Wrestler
├── Match
│   ├── 0  pre-bell
│   └── Taunting ............ 27 taunt, 28 corner taunt
│
├── Control  (free to act)
│   ├── 1  standing / walking
│   ├── 2  turning to face another wrestler
│   ├── 48 back to stance
│   ├── 9  L-press fallback
│   ├── Defending ........... 76 guard (R held), 77 blocking a strike, 107 grapple block (L),
│   │                          144 counter against a guard-breaking strike
│   └── Approach ............ 158 stepping over a downed wrestler, 159 running up to one
│
├── Moving
│   ├── Running ............. 3 running, 4 rebounding off the ropes, 5 running into each other,
│   │                          6 Roll / Cartwheel (R, slot 208), 165 turn and start a 3-rebound run
│   ├── Whipped ............. 21 into a solid outside wall, 22 into a ring post,
│   │                          25 stop and turn, 26 corner counter attack
│   ├── RingTransit ......... 110 leaving the ring or going down, 111 coming in or going up,
│   │                          112 over the top rope, 154 / 155 rolling out / in under the ropes
│   └── Turnbuckle .......... 10 climbing / perched, 121–125 top-turnbuckle dives
│
├── Attacking  (solo actor)
│   ├── Strikes ............. 34 weak strike (decides tap / hold), 35 strong strike,
│   │                          36 strike at a runner, 37 recovering attack, 7 running strike,
│   │                          43 corner strike, 44 tree of woe strike, 31–33 apron strikes,
│   │                          191 strike down from a raised area
│   ├── GroundStrikes ....... 97 ground strike, 98 running ground strike,
│   │                          41 stomp on a pinner, 42 running stomp
│   └── Dives ............... 113 running dive at an outside opponent,
│                              114–120 rope, corner, apron and rebound attacks,
│                              192 dive off the edge of an outside wall
│
├── Reacting  (solo receiver)
│   ├── 45 hit by a strike (light or heavy reaction)
│   ├── 53 staggering (stagger reaction)
│   ├── 46 knocked flat, 47 knocked flat with a fresh cut
│   ├── 99 hit while lying
│   └── 104 roll-away dodge
│
├── Stunned
│   ├── 50 dazed, 51 doubled over
│   ├── 23 leaning on the ropes, 24 stuck in the corner
│   ├── 52 tree of woe
│   └── 193 staggered into a cage wall
│
├── Down
│   ├── 49 lying (face up, face down, sitting)
│   ├── 78 / 79 getting up
│   └── 153 rolling on the mat
│
├── Engaged  (always set as a pair by an engagement)
│   ├── Grab ................ 80 grapple attempt (solo until it connects)
│   │                          108 / 109 grab countered
│   ├── LockUp .............. 81 attacker / 82 defender
│   ├── LockUpOptions ....... 11 / 12 Irish whip, 62 / 63 corner hang,
│   │                          127 / 128 back-hold Run option, 129 / 130 shoulder carry,
│   │                          208 / 209 lock-up option [Unverified]
│   ├── Move ................ 85 performing / 86 receiving,
│   │                          160 / 161 running grapple connect
│   ├── Catches ............. 91 / 92 whip catch, 131–133 double-team grab
│   ├── Counters ............ 100 / 101 punch counter, 102 / 103 turnbuckle-strike counter,
│   │                          105 / 106 kick catch
│   ├── Ground .............. 70 / 71 ground grapple, 54 / 55 rolling over, 66 / 67 pin approach
│   ├── Holds ............... 72 / 73 submission, 68 / 69 pin, 74 / 75 pin-type hold
│   ├── Handling ............ 56 / 57 pick-up, 58 / 59 out of the corner, 64 / 65, 89 / 90 carry,
│   │                          60 / 61 C‑Left on a cornered opponent, 151 / 152 spinning a dazed one
│   ├── Apron ............... 134 / 135, 156 / 157 ringside and apron grapples
│   ├── Turnbuckle .......... 136 / 137 grab on a turnbuckle opponent
│   └── Chained ............. 93 / 94 giant, 95 / 96 back
│
└── OutOfScope  (placeholders: stand still, accept director events)
    ├── weapons ............. 8, 38–40, 138–143, 145, 210
    ├── tag ................. 13–20, 147–149, 169
    ├── referee ............. 166–168
    ├── director ............ 146, 150, 163, 164
    ├── ladder .............. 170–189, 207
    ├── cage ................ 190, 194–206
    └── untraced ............ 29 → 30, 126
```

- **Empty** in No Mercy (no handler): 83, 84, 87, 88, 162. Leave them out.
- **80 is the exception to the Engaged grouping's ownership rule:** it runs solo until a connection creates the engagement (§5.2).
- **Notes on some states**:
    - **47** is knocked flat with a fresh cut. 46 and 47 are entered only from the KO and bleed rolls after a hit: a KO goes to 46, a cut to 47. Approved VPG fallback **[Unverified]**: both play file **12603** for **45 updates**, then **49** face up (MOVE-SYSTEM §10.2). State 47 retains the fresh-cut effect.
    - **113–125** aren't one family. Only 121–125 start from the top turnbuckle; 113 is the running dive and 114–120 the rope, corner, apron and rebound attacks. 124 and 125 aim at an opponent on a partner's shoulders, so they only happen in tag matches.
    - **21** is a whipped runner hitting **any** solid outside wall: the barricade, the steps, the ring skirt or the announce-table box.
    - **23** is entered when a **staggering** wrestler (53) backs into the ropes anywhere in the ring; only if that fails does a corner contact give 24.
    - States 2, 5, 22, 165 and 192 are described in MOVEMENT.md; 7, 31–33, 99 and 191 in MOVE-SYSTEM.md, *Strikes*; 104 and 144 in REVERSALS.md.
    - **13–20** are tag and partner options in a lock-up (C‑Up in 81); **146, 150, 163, 164** belong to the match director; **168** is the guest referee's count.
    - **29 → 30** (an animation with 1.4 m of travel, then a run) and **126** (leads to 111) have no setter found.
    - **36** is a strike at an opponent **running at you**.
    - **107** is entered by a **timed L press**.
    - **91 / 92** are the **whip catch**, playing slot + 1 (the throw).
    - The separate **L running evade** ducks around behind the focused opponent. Its numeric state/slot/clip has not been identified; do not assign it a new id or reuse 6/208 (REVERSALS.md §7.5).
- Where this document and `nm-player-states.csv` disagree on a state's label, this document is right.

### 4.1 What Superstates Do

Superstates hold rules shared by all their leaves.

|Superstate|Shared rules|
|---|---|
|**Wrestler**|Accepts director events: freeze, release, match end, KO.|
|**Control**|Health regenerates and Spirit drifts here (state 1 only).|
|**Moving**|Speed comes from the speed parameter and the leg joint; the wall and body push-out run every update (MOVEMENT.md).|
|**Reacting**|The strike's record names a **reaction class** (0–6); a roll on the target's health band and hit count picks the **size**: light (45, ends standing), stagger (53, ends doubled over) or heavy (45's special reaction, always a knockdown). Situations override it: from behind, running, dazed, on the apron, against a wall (MOVE-SYSTEM.md, *Strikes*). Damage is applied at step 0. Knocked flat (46) allows one quick-recovery roll.|
|**Stunned**, **Down**|Entered with a stun or get-up timer (§7); mashing shortens it.|
|**Engaged**|Paired leaves are owned by an engagement (§5). They can't leave on their own; the engagement moves both wrestlers at once. State 80's solo attempt phase is the explicit exception (§5.2).|
|**OutOfScope**|Placeholder: idle animation; leaves to 1 when the director releases.|

### 4.2 Steps

Multi-step states run a step number that starts at 0. Step 0 almost always starts the animation and sets up; later steps wait for it or for input. A transition to the same state with a new step is a step change, not a re-entry. **[Confirmed]**

### 4.3 Posture Queries

Choosers ask about the opponent. These queries are answered from his state, his step and his flags. **[Confirmed]** unless marked.

|Query|True when|
|---|---|
|`lying(faceDown, sitting)`|in 49 (or a lying pin or hold state); flags give face-down and sitting. The flags are set from the **end code** at the end of every animation: 20–47 lying, odd face down, 44 / 45 sitting|
|`running`, `whipped`, `strongWhip`, `rebounded`, `firstLegNoDpad`|in 3 / 4 with the run bits (MOVEMENT.md §4): **first leg without D‑pad** = bit 4, true only from a run started without the D‑pad until the first rope; **aimed or rebounded** = bit 2, true after any rebound and from the start of any D‑pad run; **whipped** = `0x20`, cleared by every rebound; **into the corner** = 8|
|`stuckInCorner`, `treeOfWoe`|stuck-in-corner or tree-of-woe flag|
|`pinningOrHolding`|applying a pin or a hold|
|`onTurnbuckle`|climbing or perched (10), or in a dive state 121–125 before leaving, or 149 step 3|
|`dazedFamily`|50, 51 or 53|
|`location`, `side`, `inCorner(radius)`|location bits; the side (0–3) of his base and of his pelvis; within a corner radius (MOVEMENT.md §2)|
|`facing(angle)`, `distance()`|spatial queries, pelvis to pelvis and **horizontal** unless a rule says otherwise; distances in game units|

---

## 5. Engagements

An **engagement** is created by a pair setter and owns both wrestlers until it hands them back. Every **Engaged** leaf belongs to one, except the solo attempt phase of 80 explicitly described in §5.2.

```ts
interface Engagement {
  kind: EngagementKind;          // 'grab' | 'lockup' | 'move' | 'whip' | 'whipCatch' | 'pin' | ...
  a: Wrestler; b: Wrestler;      // the two wrestlers, as paired
  attacker: Wrestler;            // lock-up roles; swap on a reversal
  defender: Wrestler;
  hold: HoldBits;                // strong, back, turnbuckle, defenderOnApron, attackerOnApron,
                                 // specialAtGrab, specialRequested, swapped, whipMode
  pickTimer: number;             // B2, lock-ups only
  reversal: { rolled: boolean; reversed: boolean; frontPending: boolean; swapDone: boolean };
  move?: MoveInstance;           // while 85/86 or another paired move plays
}

interface MoveInstance {
  owner: Wrestler;               // whose moveset the slot was read from
  slot: number; master: number; record: MoveRecord;
  actor: Wrestler; receiver: Wrestler;
  actorClip: AnimTiming; receiverClip: AnimTiming;   // from nm-move-timing / animations.json
  frame: number;                 // half-frames played = updates
}
```

### 5.1 Pair Setter

`pair(kind, a, stateA, b, stateB)` sets both wrestlers' states and steps in the same update, creates or reuses the engagement, and copies the hold bits forward. All of these are pairs: 11/12, 54/55, 56/57, 58/59, 62/63, 64/65, 68/69, 70/71, 72/73, 74/75, 81/82, 85/86, 89/90, 91/92, 93/94, 95/96, 100/101, 102/103, 105/106, 108/109, 127/128, 129/130, 131–133, 134/135, 136/137, 156/157, 208/209. **[Confirmed]**

### 5.2 Grab → Lock-Up [Confirmed]

**State 80, grapple attempt** (the grabber alone, until it connects):

|Step|What happens|
|---|---|
|0|Clear the hold bits. Set **special at grab** if he's in Special! *now*.|
|1|Wait for tap or hold (8 updates). If B is involved, it becomes a strike (34). A hold sets **strong**.|
|3|Play the attempt: weak 22 updates (grab window 13–14), strong 34 updates (window 20–21). Whip catches and running grapples use their own attempts.|
|4|While the animation is inside its grab window, search for a target: hand joints against his body within `radius × 0.8 + reach / 2`, facing within about 160°. Whip catches: radius 90, angle under about 20°.|

**Milestone-5 source boundary (VPG design):** embedded GLB source metadata
verifies weak attempt **11892** and strong attempt **11893**. Their gameplay
timing rows/end codes are absent; use the documented **22/34** clocks and the
approved missed-grab return through **48**, marked `UNVERIFIED`. This fallback
does not establish original end metadata. The exact contact joints, meanings of
`radius`/`reach`, and search order are also missing. A required contact hook
supplies ordered contacts; missing geometry pauses the preview at the contact
frame. An empty result means a verified search found no contact. Exceptional
grab blocks and role swaps remain milestone-7 hooks.

**Approved first-slice contact (VPG design, 2026-11-23):** in place of the
untraced formula, a candidate connects during the window when its pelvis is
0.56–0.94 m ahead of the grabber's pelvis and within 0.3 m of his facing line,
checked in ascending player index; lying targets and other areas are skipped.
The band is mesh-calibrated on 11892/11893 against a standing target
([grapple source packet](../animations/grapple-source-packet.md)); mark it
`UNVERIFIED`. A target outside the front half-plane gets the back bit, and one
standing in a corner the turnbuckle bit; both currently report a missing setup.

**When the grab connects** (first match wins):

|Situation|Result|
|---|---|
|Target is in 107 and pressed L within the last 5 updates|grab countered: pair 108 / 109|
|Target is dazed-family, pressed L under 3 updates ago, and wins a roll|grab countered: pair 108 / 109|
|Target is also grabbing (in 80 step 4 for under 3 updates), or pressed A under 3 updates ago while dazed|lock-up **role-swapped**: he becomes the attacker|
|Grabber is behind the target|**back** hold|
|Whip catch or running grapple|straight into its move (91 / 92, or 85 / 86); no lock-up|
|Otherwise|pair **81 / 82**|

### 5.3 Lock-Up (81 / 82) [Confirmed]

1. **Positioning**: 6 updates.
2. **Pick timer**: 210 for a strong hold, 150 for a weak one, **90** if the defender is in Special!. It drops by 1 every picking update. **VPG design:** start counting only after all six positioning updates, preserving the full pick window; input on its final update can still pick a move.
3. **Attacker's inputs**, read as "down or pressed this or last update":

|Input|Result|
|---|---|
|R alone|break off: pick timer to 0|
|D‑pad held 7+ updates|walk the opponent|
|Stick, with special at grab|request the special|
|A, B, L, C‑Up, C‑Down or C‑Right|**pick now**|
|nothing until the timer runs out|release animation; both back to neutral|

4. **Defender**: every update, the lock-up reversal check runs (REVERSALS.md). A won roll only sets **reversed**.
5. **The pick**:

|Pick|Result|
|---|---|
|A or B (± D‑pad), stick for a special|slot from the lock-up table (REVERSALS.md, *Move Selection*), then reversal resolution|
|C‑Down (Run)|Irish whip, pair 11 / 12; from behind, 127 / 128|
|L (front only)|corner hang, pair 62 / 63|
|C‑Up|tag and partner logic; from behind, shoulder carry 129 / 130|
|C‑Right|**[Unverified]** (208 / 209 is a lock-up option pair; which input starts it isn't traced)|
|A+B with Special! at the grab and a strong hold|**finisher steal**: the defender's own 70 or 81|

**Simultaneous-input priority (VPG design):** check finisher steal first
(including the non-companion gate), then **Run → L → C-Up → C-Right → A → B**.
L is eligible only from the front. R alone breaks off. This lets Run choose a
whip while A remains held from the grab. For a front-table diagonal, **Up/Down
takes priority over Left/Right**; opposing directions are already resolved by
the virtual pad. Stick Special! still requires a strong grab and Special! at
grab start.

6. **Reversal resolution** (REVERSALS.md, *What a Successful Reversal Does*):
    - not reversed, or the record isn't reversible: the move plays, 85 / 86;
    - back or apron hold: the defender plays his own counter slot; he becomes the actor (85);
    - front or turnbuckle: the move plays, with **front reversal pending**; the swap happens at the reversal frame (§5.4).
7. **Giants**: a record that can't lift a giant becomes slot 159 (front) or 161 (back).

**Required source inputs:** base lock-up GLBs identify themselves as **11905 /
11906**, but that identity does not supply their gameplay timing, placement,
variant choice, or release animation selectors. `grapples.ts` requires a setup
plan (both playbacks plus per-member positioning) and a release plan. The
preview pauses when either is missing; test plans are fixtures, not original
selectors. **Approved first slice (2026-11-23, `UNVERIFIED`):** an in-ring
front hold plays 11905/11906 as a 30-update loop without root motion at
`[0, 0, 0.63]` m / 180°, the source front-grapple placement that every lock-up
move uses. Over the six positioning updates the attacker turns to face the
defender while the defender slides along the line between them into that
placement. Timer expiry or R plays release 11907/11908 (26 updates, root
motion) immediately, then both go to 48. **Approved back hold (2026-11-24,
`UNVERIFIED`):** a grab from behind loops 11909/11910 at `[0, 0, 0.47]` m / 0°
(fitted to the back moves' first frames; the moves themselves use the
recovered 16/0), positions as the front does with the receiver ending facing
away, and releases through 11911/11912 (38 updates, root motion), then 48
([back-grapple source packet](../animations/back-grapple-source-packet.md)).
Turnbuckle and apron holds still report missing setup/release. Availability uses numeric slots; giant/reversible record flags are
normalized in `src/data/`. Walking uses MOVEMENT §3.7's explicit stand-in.
Reversal checks/resolution, outside substitutions and positional options call
their later owners through hooks. No CPU/director behavior is implemented.

### 5.4 Playing a Move (85 / 86) [Confirmed]

Each update, the engagement:

1. Advances each member's clip one half-frame in that member's own turn, after his CPU and input steps and before his regions. Paired strike counters use this approved **VPG design** rule; neither member advances twice during a rerun.
2. **Front reversal**: when the actor reaches his clip's reversal frame (`t9`) and front reversal is pending, the actor plays the receiver half of the reversal record and the receiver its actor half. Actor and receiver swap: defender 85, attacker 86.
3. **Whip reversal**: for 11 / 12, the whipped wrestler checks **reversed** at the whip's reversal frame and the roles swap.
4. **Location switch**: the location code in `t0` applies at the end of the clip (below). Whether frame `t16` also switches it part-way through an apron move wasn't checked. **[Unverified]**
5. **End**: when both halves have fewer than 2 half-frames remaining, release the pair atomically. A shorter half holds its final processed pose until the other completes. At completion:
    - apply the record's damage, spirit, KO and bleed (DAMAGE-SYSTEM.md);
    - the actor goes to 48, or to his own end code's state if the record says `no_return_to_stance`;
    - the receiver goes to his end code's state (MOVE-SYSTEM.md §6.3) and starts a stun timer (type 2);
    - if the record has a **link**, the actor's next move is that slot (MOVE-SYSTEM.md §6.4).

The implemented ending resolver distinguishes release, a linked strike,
another counter pair, a hold, and a later lock-up/positional link. It validates
destinations and resources before applying effects once. Linked strikes retain
the moveset owner and aim at the previous receiver; counter chains reuse the
engagement. A per-member tick guard persists across counter phases, preventing
reruns from advancing a newly started phase again in the same update. Hold and
other later handlers receive explicit handoff callbacks rather than fabricated
timer behavior. MOVE-SYSTEM §6.4 records the runtime-end-flag discrepancy exposed
by the supplied counter footage.

**The end of every animation**, paired or not, does three more things:

- the wrestler's yaw adds the clip's **end turn**;
- the lying flags are set from the **end code**;
- the clip's **location code** (`t0`) is applied, and base y snaps to that surface: 0.90 m in the ring or on the apron, 0 on the floor.

There's **no snap** to a target position. Any overlap left between the two wrestlers is cleared over the next updates by the body push-out (MOVEMENT.md §5).

### 5.5 Holds (Pin, Submission, Carry) [Confirmed]

- A move links into a hold when its end flag has `0x400`: into the **pin-type hold 74 / 75** when the flag also has `0x200`, otherwise into the **submission 72 / 73** (MOVE-SYSTEM.md §6.4). A dive whose record *ends in a pin* goes straight into 68 / 69 (MOVEMENT.md §7).
- The hold's own record is applied once, when it starts.
- Its **continuation** slot (292 and up) supplies the repeating part.
- Submissions wrench every 31 updates (DAMAGE-SYSTEM.md); pin-type holds tick every 31 updates.
- Pins run the kick-out timer (MOVE-SYSTEM.md §9). The director's referee count decides the fall.
- The engagement ends on escape, tap-out, kick-out, rope break or the fall. Both wrestlers then go to the states the outcome names.

**Approved VPG stand-ins (2026-11-24) [Unverified]:** no hold or pin release
clip exists, so an escape, kick-out or rope break releases at once: the
attacker to 48, the held wrestler to 49 when his current pose is on the mat
(pelvis below 40 cm; sitting and face-down read from the pose too), otherwise
48. Each press the escape clock accepts crawls the pair 4 units toward the
nearest in-ring rope. Only the development preview counts pins (1 per 30
updates, 3 wins); the director owns the real count (decision log §31).

### 5.6 Ending an Engagement

An engagement ends when it hands both wrestlers to unpaired states. Nothing else may move an engaged wrestler, except a director event, which ends the engagement first.

---

## 6. Slot Choosers

Each state that starts moves has a chooser: `(self, opponent, input) → slot | null`. Every chooser:

- checks the slot is **filled** and its **capability bit** is set;
- checks **Special!** for specials;
- applies the **giant** and **outside** substitutions (MOVE-SYSTEM.md §4.4).

`nm-slot-map.csv` has the full input and conditions for every slot; these are the summaries.

### 6.1 Standing (State 1) [Confirmed]

Tries in this order; the first that applies wins:

1. Corner contact, rope contact, other contact.
2. Weapons (out of scope).
3. Run, R, A, B, L, C‑Left, C‑Up.
4. The stick.

**VPG tap/hold decision:** state 34 retains the focused target's situation and
distance from the initial B input. When tap/hold resolves, read the current
D-pad/A inputs for the variant. No attack clip is selected while pending.

|Input|Situation|Result|
|---|---|---|
|**Run**|—|run (3); over a downed wrestler, step over (158)|
|**R**|—|guard (76), pick up (56), out of the corner (58), or 64. **Approved VPG stand-in (2026-11-25) [Unverified]:** R pressed near an opponent lying in 49 (< 100) picks him up before the guard ([pick-up packet](../animations/pick-up-source-packet.md), decision log §38)|
|**A**|a lying opponent within 100|ground grapple (70 / 71; §6.4)|
|**A**|otherwise|grapple attempt (80)|
|**L**|no other L action applies|grapple block (107); one branch plays 9, a fallback that type 1 strikes always hit [Inferred purpose]|
|**C‑Left**|opponent stuck in the corner, within 120|60 / 61|
|**C‑Left**|opponent dazed (50), within 85|spin him: 151 / 152; he stays dazed|
|**C‑Left**|opponent lying, within 100|roll him over: 54 / 55|
|**C‑Up**|touching the ropes, the apron edge, the ring skirt, the steps or the table box, with the D‑pad into it|ring transit: 110 or 111 (MOVEMENT.md §6). This is C‑Up's main use in singles|
|**C-Right**|free to act|cycle focus by horizontal opponent distance before movement and the other action choices (MOVEMENT.md §2.7); use the ordinary 30° turn|
|**Stick**|—|taunt (27; MOVE-SYSTEM.md §8.4)|

C-Up walking transit uses the **8-update tap/hold threshold**: ring → apron
on tap, ring → floor on hold; floor → apron on tap, floor → ring on hold.
Apron inward/outward C-Up enters the ring or goes to the floor. **VPG design**,
with exact routes in MOVEMENT.md §6.1. Walking diagonals inside the ring aim
at their corners' reachable standing points (±200, ±200), and walking into a boundary stops
without rebounding (MOVEMENT.md §3.3).

**B, standing** (tap or hold decided in 34):

**Approved approaching-runner placeholder [Unverified]:** "running at you"
means the travel direction points into the half-plane toward you, with an
angle strictly less than **90°**. Mark `// UNVERIFIED: HFSM-BLUEPRINT §6.1`
until the original approach selector is traced.

|Opponent|Tap|Hold (8+ updates)|
|---|---|---|
|lying within 120, within about 30° of facing|97 → 209 / 210 / 213 / 214 (face up / face down / sitting / sitting face-down)|same|
|pinning or holding someone, or the referee kneeling, within 120|41 → 222|same|
|running at you|36 → 205|35|
|stuck in the corner, within 180|43 → 176, or 177 with the D‑pad|35|
|in the tree of woe, within 180|44 → 178, or 179 with the D‑pad|35|
|otherwise, closer than 100|172, or 173 with the D‑pad|35 → 186; 188 with the D‑pad; 190 for A+B|
|otherwise, 100 or farther|174, or 175 with the D‑pad|same|
|on the apron|31–33 → 218 / 219 by D‑pad and the opponent's location; 220 / 221 if he's on the apron too|same|
|on a raised area (location `0x3C0`), opponent on the floor within 160|191|same|

### 6.2 Running (State 3) [Confirmed]

A whipped runner gets only the whip counters (REVERSALS.md).

**VPG design:** an ordinary run persists after releasing the controls and faces
the travel direction. Fresh D-pad/Run presses stop immediately in 1 rather than steer; ordinary
obstacle contact stops, except for an eligible held-input transit. A diagonal
run goes to its corner and stops normally, or climbs if Run remains held.
MOVEMENT.md §§4.1–4.7 own the precise rules and outstanding cases. Forced
running still uses states 3/4 with run flags; control after a whip rebound is open.

|Input|Situation|Slot|
|---|---|---|
|B|default|7 → 192 on the first leg of a run started without the D‑pad (run bit 2 clear); otherwise 196. With A also down: 194 / 198|
|B|opponent whipped into a corner, or stuck in one|200 (202 with A)|
|B|opponent in the tree of woe|204|
|B|opponent lying within 130|98 → 211 / 212 / 215 / 216|
|B|opponent pinning or holding, or the referee kneeling, within 180|42 → 223|
|A down 2 updates|has a running grapple|104, or 105 from behind|
|A down|in the ring, opponent outside|113 → **265** if run bit 2 is clear (first leg of a no-D‑pad run), **266** if it's set (after any rebound, or any D‑pad run); 267 (also on the stick) when he has neither. The dive starts when the ropes are 168–180 ahead, or 378–390 for a 265 / 266 record with flag `0x20` (MOVEMENT.md §4)|
|A pressed|in the ring, after a rebound|120 → 278|
|A down|running on the apron, opponent outside|118 → 272|
|R pressed|in the ring area|Roll / Cartwheel: 6 → 208|
|L pressed|voluntary run|separate duck-around running evade; numeric state/slot/clip mapping open (REVERSALS.md §7.5)|
|C-Up pressed|running toward the ropes from inside, at contact|leave to the apron (110), not the floor roll-out 154|
|Run still held|from the floor, contact with a climbable ring-skirt section|slide under the ropes into the ring (155); no opponent-outside requirement; diagonal entries resume 3 after getting up if Run remains held|
|Run still held|contact with a climbable table|climb onto it; state/clip mapping open|

The revised running defense and transit entries are **VPG design**. Holding
Run into the ropes inside the ring rebounds; it no longer automatically rolls
out when the focused opponent is outside. Ropes use the 5-update in / 13-update
out rebound, leaving perpendicular even after an oblique no-D-pad approach.
The 5-update in phase holds position; the 13-update out phase moves at full run
speed. Starting a voluntary run again requires a new Run press.

After a **diagonal floor-to-ring slide-in (155)**, finish the entry/get-up. If
Run remains held, automatically resume **3**, preserving the approach's diagonal
direction but applying the inside-ring rule from the new position: NE → c0,
SE → c1, SW → c2, NW → c3. Face and run directly toward that corner. No new Run
press is required; ordinary run stopping and corner-climb rules then apply.
**VPG design**, owned by MOVEMENT.md §4.7.

### 6.3 Corner, Ropes, Apron and Top Turnbuckle [Confirmed]

|Where|Input|Situation|Result|
|---|---|---|---|
|corner reached from ring or apron|Run still held|has a flying slot|climb (10); reaching it with Run released is a normal stop|
|corner, D‑pad toward it|A|opponent lying in the ring|116 → 270|
|corner, D‑pad toward it|stick|—|28 → 232|
|ropes|A|opponent outside|114 → 268|
|ropes, D‑pad toward them|A|opponent lying in the ring|115 → 269|
|apron, D‑pad toward the edge|A|opponent outside|117 → 271|
|apron, D‑pad toward the ring|A|opponent in the ring|119 → 273 standing, 274 down, 275 in Special!, 281 on a partner's shoulders|
|apron|stick|—|27 → 234|

**Top turnbuckle (10)**:

- Holding A, B or Run keeps him perched, up to **150 updates** (5 s); A/B can take over by being held before Run is released. Releasing all three jumps, as does reaching the maximum. **VPG design**, retaining the timer.
- Releasing Run during the climb with A/B released finishes the climb, then jumps. **VPG design**
- **R pressed any time from climb start until the aerial starts cancels it**, returning him to the ring or apron according to where he climbed from. The stick still taunts (233). **VPG design** for the cancellation window and return surface.
- Focus persists through climbing/perching; C-Right can cycle it. Use the current focused opponent at launch, without requiring a new target-selection action. **VPG design**
- If the dive check fails with the opponent in the ring, he climbs down instead. Outside tag matches the check always passes.
- Climbing, perching, flight and landing are in MOVEMENT.md §7. Climbing onto a turnbuckle while the opponent is lying adds the climb's length to his get-up timer.
- The dive slot is picked **at the jump**, from the opponent's situation then:

|Opponent|Slot|
|---|---|
|in the ring, standing|256 (257 in Special!)|
|in the ring, lying, pinning, pinned or held|261 (262 in Special!)|
|outside or on the apron, standing|263|
|outside, down|264|
|on a partner's shoulders, in the ring / outside|279 / 280|

### 6.4 Ground Grapple (70) [Confirmed]

- The slot is picked from the opponent's posture and which end he's at: face up 236 / 240, face down 238 / 242, sitting 244 / 248, sitting face-down 246 / 250 (head / feet).
- In Special!, a lying (not sitting) opponent gets 155–158 instead, if filled.
- A+B together in Special! uses the **opponent's** special.
- The one on the mat (71) gets the spirit-only reversal (REVERSALS.md).
- While holding C‑Left, the actor drags him instead of picking.

**Approved VPG stand-in (2026-11-25) [Unverified]:** the drag runs inside
70/71 with the shared clips 12326–12357, chosen by the opponent's posture and
the attacker's end: entry, a travelling loop cycle repeated while C‑Left stays
held, then the let-go. Releasing C‑Left finishes the current cycle; a cycle
that would reach a wall plays the let-go instead. There is no steering. Then
the attacker goes to 48 and the opponent to 49 in his posture. Sitting and
kneeling opponents have no drag clips ([drag source packet](../animations/drag-source-packet.md),
decision log §37).

**Approved VPG stand-in (2026-11-24) [Unverified]:** "a lying opponent" for A
(70 / 71) and C‑Left (54 / 55) means a wrestler **in state 49**. Falling
(46 / 47), getting up (79) and rolling away (153) do not qualify, even while
the lying posture remains; A near such a wrestler is an ordinary grab attempt
(80). The source tests the opponent's status as `+0x80 & 9 == 8`: lying bit set
and bit 0x1 clear. Bit 0x1 is untraced, so this reading is marked `UNVERIFIED`
(decision log §28). Ground strikes keep their own lying test.

### 6.5 Whip Catches (80) [Confirmed]

|Input|Opponent running at you after|Slot|
|---|---|---|
|tap A|a normal whip|86|
|hold A|a normal whip|88|
|tap A|a strong whip|90|
|hold A|a strong whip|92|
|stick (Special!, has 94)|any whip|94|

- 86 and 88 also work on a runner who wasn't whipped but is coming at you.
- The catch connects into pair 91 / 92, and 91 plays **slot + 1**, the throw.
- **Double team**: both partners in a grab attempt facing a runner → 96, then 97.

### 6.6 Counters

The guard and blocking, strike counters (guard timing), the kick catch, dazed counters, whip counters, the grapple block and the ground reversal are in REVERSALS.md. Their states are in §4: 76 / 77, 100–106, 104, 144, 108 / 109, 21, 25 / 26, 71.

---

## 7. Timers [Confirmed]

All count down 1 per update, floor at 0. Unless noted, mashing (A, B, L or R, accepted at most every 3 updates) takes 1 extra off for every 4th accepted press.

**VPG rounding decision:** for stun and get-up durations, floor the **final
computed result**, then clamp to zero. Keep fractional intermediate divisions;
for get-up time, apply any location multiplier before flooring.

**VPG expiry decision (approved 2026-11-24):** the floor at 0 covers the stun
and get-up clocks, which act on the update they are observed at 0. That is the
same update as the source's `B4 < 0` check (49 → 79 in the state table). Pin
kick-out and submission escape are signed: they end on the update the
countdown would go **below 0**, so a timer of R ends on update R+1 and a mash
press that overshoots ends it at once. A tilted stick clamps a pin at 0, so
it cannot end that update (MOVE-SYSTEM §9.2; DAMAGE-SYSTEM §7; decision log §28).
Countdowns run in each wrestler's final timer region (§2), once per update;
state reruns reuse input and do not tick the clocks again.

### 7.1 Stun Timers

|Type|Used by|Updates|
|---|---|---|
|2|the receiver at the end of every move; 63, 24, 23|`100 − (Spirit/2 + Health/4)`; 0 in Special!|
|3|held in a submission (73)|`(300 + AttackerSpirit/2 − Spirit/4 − Health) / 2`; 60 in Special!|
|4|one other caller|`180 − (Spirit/2 + Health/4)`|
|5|state 128|`(200 + AttackerSpirit/2 − Spirit/4 − Health) / 2`|
|7|tree of woe (52)|`(100 − (Spirit/2 + Health/4)) × 8` from a strong hold, × 4 from a weak one|
|10|cage (198)|`(100 − (Spirit/2 + Health/4)) × 4`|

**VPG Special! decision:** types **2, 4, 5, 7 and 10 become zero** in Special!;
type **3 remains 60**. The source table names overrides only for types 2 and
3; this decision reconciles the other types with MOVE-SYSTEM §8.5's blanket
summary without changing their ordinary formulas.

### 7.2 Getting Up (49 → 79)

On entering 49:

$$
B4 = 3 \cdot \text{LastDamage} + 180 - \frac{\text{Health} + \text{Spirit}}{2} - 80 \cdot K
$$

- **K** = knockdowns in a row. It goes up on each entry to 49 and resets every update he's in state 1. **VPG clarification:** a special move subtracts 2 only from K used in this calculation; the stored streak still increases by 1. The effective K may be negative.
- **LastDamage** is 180 after being knocked flat or after a submission.
- × 1.5 when he's outside the ring in matches with option `0x2000`; × 0.65 when he's on the apron. **[Inferred]** from the location bits.
- **0 in Special!**. Forced to 15 under a lying flag that isn't traced. **[Unverified]**

When it runs out, he gets up (79) or rolls away (153). It's held at 0 while:

- his stick is tilted;
- something blocks him;
- the opponent is taunting at him;
- the opponent is running at him.

**On entry**, one roll (type 7): `floor((100 − Spirit) / 40) / D × 1000`, with D = 32 at health 128 or more, else 16; 0 in Special!. What success does isn't traced. **[Unverified]**

**Approved integration hooks:** `src/game/combat/recovery.ts` registers
**49, 50–52, 79 and 153**. Animation selectors, 79-versus-153 selection,
get-up blockers and missing condition context are required integration inputs.
The untraced force-15 flag and type-7 success action also use explicit hooks;
no packed flag or success outcome is invented. A missing choice reports a
specific gap and preserves the pose. The development preview pauses there,
after an already-armed automatic linked strike has resolved.

**Approved VPG stand-ins (2026-11-23) [Unverified]:** 49 loops the lying pose
whose own end code is the entry end code (poses 1–24 per the engine CSV, 25–28
measured). 79 plays the get-up for the posture flags (face up, face down,
sitting, sitting face down) to the kneel, then the kneel-to-standing clip, as
two steps. Dazed and doubled-over stuns wait, then recover when the stun clock
expires. 79 is always chosen over 153, force-15 is off and a type-7 success has
no effect. Taunting and running-at use the taunt owner's 27/28 query and the
approved approaching half-plane; nothing is treated as obstructing. Tree of
woe (52) and 153's playback still report gaps. See the
[recovery source packet](../animations/recovery-source-packet.md) and
decision log §27.

The standing-stun handlers wait for the stun clock, then play the supplied
recovery clip. Getting-up/rolling clips finish through their numeric end codes,
including end turn, posture and location. Playback advances at most once per
wrestler per update. Same-leaf step changes do not repeat lying entry, increment
the knockdown streak or roll again. Last-damage queries and get-up blockers
remain condition/world integration hooks; the director and CPU are not built.

### 7.3 Others

|Timer|Where|
|---|---|
|Knocked flat (46): one press of A, B, L or R rolls for a quick recovery (type 6; temporarily type 7's probability). Approved provisional success skips the lying timer and enters 78 with file 12153 for 33 updates, then 48.|REVERSALS.md §8, approved VPG placeholders|
|Lock-up pick timer|§5.3|
|Guard: lasts at least 5 updates; releasing R returns to standing 6 updates later|REVERSALS.md, *The Guard*|
|Whipped into a solid wall (21): one press of A, B, L or R rolls type 3; a failure falls dazed with a type 4 stun|REVERSALS.md|
|Kick-catch follow-up: 90 updates (30 if the kicker is in Special!)|REVERSALS.md|
|Pin kick-out|MOVE-SYSTEM.md §9|
|Spirit: empty, full, Special!, drift|MOVE-SYSTEM.md §8|
|Health regeneration|DAMAGE-SYSTEM.md §1.1|

---

## 8. Code Skeleton (TypeScript)

The sketch shows the shape, not the full engine. Babylon.js is only the renderer; nothing here depends on it. The implemented foundation is in `src/game/combat/`. Its scheduler follows §2's per-member turns, atomic paired transitions and duplicate-turn protection. The historical paired `turnOrder`/`turn` sketch below batches input and is not the implemented scheduler.

```ts
type StateId = number;              // No Mercy's state id

interface InputWords {
  down: number; pressed: number;    // button masks
  downLast: number;                 // previous sample's held buttons
  recent: number;                   // down or pressed, this or last update
  stick: { tilted: boolean; x: number; y: number }; // axes -80..80; tilted past 41
  tapHold(button: number): 'tap' | 'hold' | 'pending';
}

interface StateDef {
  id: StateId;
  parent: string;                   // superstate, e.g. 'Control', 'Engaged.LockUp'
  paired?: boolean;                 // Engaged leaves: driven by the engagement
  enter?(w: Wrestler, m: Match): void;
  update(w: Wrestler, m: Match): void;   // switches on w.step
  exit?(w: Wrestler, m: Match): void;
}

class Wrestler {
  state: StateId = 0; step = 0;
  prevState: StateId = 0; prevStep = 0;
  frame = 0;                        // half-frames into the current clip
  engagement: Engagement | null = null;
  focus: Wrestler | null = null;    // persistent selection; initial assignment is a setup hook
  ranThisUpdate = false; rerun = false; // player pass bookkeeping (§2)
  pad!: InputWords;
  spirit!: SpiritRegion; cond!: Condition; loc!: Location;
  moveset!: ResolvedMoveset;        // 291 slots + continuations, built at load
  profile!: Profile;                // PARAMETERS.md
}

class Match {
  rng!: SeededRng;                  // PCG32; rejection-sampled uniform 0–999 draws
  wrestlers: Wrestler[] = [];
  engagements: Engagement[] = [];
  director!: Director;

  setState(w: Wrestler, s: StateId, step = 0) {
    if (w.state === s) { w.step = step; return; }        // step change, not re-entry
    STATES[w.state].exit?.(w, this);
    w.prevState = w.state; w.prevStep = w.step;
    w.state = s; w.step = step; w.frame = 0;
    STATES[s].enter?.(w, this);
  }

  pair(kind: EngagementKind, a: Wrestler, sa: StateId, b: Wrestler, sb: StateId, e?: Engagement) {
    const eng = e ?? newEngagement(kind, a, b);
    a.engagement = b.engagement = eng;
    this.setState(a, sa); this.setState(b, sb);          // same update, no gap
    if (!e) this.engagements.push(eng);
  }

  start = 0;                                            // first tick: player 1, internal index 0 (§2)

  update() {                                             // one 30 Hz tick
    this.director.beforeWrestlers(this);                 // run-ins
    for (const w of this.wrestlers) w.ranThisUpdate = false;
    for (const w of this.turnOrder()) this.turn(w);
    for (const w of this.wrestlers) if (w.rerun) { w.rerun = false; this.turn(w, true); }
    this.director.afterWrestlers(this);                  // pin count, clock, count-out, defeats (index order)
    for (const w of this.wrestlers) w.animate();         // pose for the renderer
    if (this.wrestlers.length) this.start = (this.start + 1) % this.wrestlers.length;
  }

  turnOrder(): Wrestler[] {                              // engaged pairs first, actor first [Unverified]
    const rot = [...this.wrestlers.slice(this.start), ...this.wrestlers.slice(0, this.start)];
    const engaged = rot.filter(w => w.engagement && w === w.engagement.attacker);
    return [...engaged, ...rot.filter(w => !engaged.includes(w))];
  }

  turn(w: Wrestler, again = false) {
    if (w.ranThisUpdate && !again) return;
    const group = w.engagement ? [w.engagement.attacker, w.engagement.defender] : [w];
    for (const p of group) {
      if (p.isCpu && p.state !== 163) p.ai.writePad(this);   // CPU document
      p.pad = samplePad(p);
    }
    if (w.engagement) w.engagement.update(this);          // both halves (§5.3–5.5)
    else STATES[w.state].update(w, this);                 // strike damage lands here, in 45 / 53 step 0
    for (const p of group) { p.spirit.update(p, this); p.cond.update(p, this); p.ranThisUpdate = true; }
  }
}
```

**A chooser**, the lock-up pick (§5.3):

```ts
function pickLockUpSlot(e: Engagement, pad: InputWords): number | null {
  const strong = e.hold.strong, back = e.hold.back;
  if (e.hold.specialRequested && e.hold.specialAtGrab && strong) return back ? 81 : 70;
  const btn = pad.recent & (A | B);
  if (!btn) return null;
  const isA = (btn & A) !== 0;
  const dir = pad.down & UP ? 2 : pad.down & DOWN ? 3 : pad.down & (LEFT | RIGHT) ? 1 : 0;
  if (back) return (strong ? 77 : 73) + (isA ? 0 : 2) + (dir === 0 ? 0 : 1);
  const base = strong ? (isA ? 25 : 45) : (isA ? 1 : 5);
  const step = isA && !strong ? 1 : 5;                           // weak A: 1–4; others: steps of 5
  return base + step * dir;
}
```

This table-only example follows the priority/finisher-steal dispatch in §5.3.
Turnbuckle and apron holds use their own rows of the same table (REVERSALS.md). After the pick: check the slot is filled, apply the giant substitution, then run reversal resolution (§5.3, step 6).

**The end of a move** (§5.4, step 5):

```ts
function endMove(m: Match, e: Engagement) {
  const mv = e.move!;
  hitRoutine(m, mv.actor, mv.receiver, mv.record);            // DAMAGE-SYSTEM.md
  const actorNext = mv.record.flags.noReturnToStance ? endCodeState(mv.actorClip) : 48;
  const recvNext = endCodeState(mv.receiverClip);              // MOVE-SYSTEM.md §6.3
  release(m, e);
  m.setState(mv.actor, actorNext);
  m.setState(mv.receiver, recvNext);
  startStunTimer(mv.receiver, 2);
  if (mv.record.link) queueLink(mv.actor, mv.owner, mv.record.link);
}
```

---

## 9. Data the Machine Reads

|Need|From|
|---|---|
|Slot meanings, triggers, inputs|`data/combat/move-slots.json` v3, with `data/schemas/move-slots.schema.json`; chooser behavior follows the owning specs' VPG overrides, not the catalog's research prose|
|Move catalog and slot eligibility|`data/combat/moves.json` v3, with `data/schemas/moves.schema.json`; runtime damage still comes from records, not power grades|
|Each wrestler's 157 stored slots|`data/reference/no-mercy/_all-wrestlers.json`, `moveset.slots`; null entries remain empty|
|Derived, fixed and continuation slots|built at load from move families (MOVE-SYSTEM.md §4.2), using the master ids in `nm-master-moves.csv`. `nm-resolved-movesets.csv` is the expected result for every roster wrestler|
|Damage records|`nm-move-data.csv`|
|Strike reactions, striking joints, knockdown and knockback per record|`nm-strike-hits.csv`|
|Clip length, end codes, windows, reversal frame, location switch, dive flight window|`nm-move-timing.csv` (or the animation schema, once extended)|
|Engine animations (walk, run, transits, reactions): length, end code, end turn, travel|`nm-engine-animations.csv`|
|Ring geometry, walls, location bits; speeds and radii|`nm-ring-geometry.csv` (27 feature-summary rows, incomplete for individual quads), `nm-movement.csv` (MOVEMENT.md)|
|Clips and paired placement|`data/animations/animations.json`, with `data/schemas/animations.schema.json`; resolve catalog paths under `assets/animations/`. `animation-file-map.json` supplies explicit shared identities; move files join by record + role (MOVE-SYSTEM.md §11)|
|Profiles|`data/reference/no-mercy/_all-wrestlers.json`, `profile.allParams` (PARAMETERS.md)|
|Reversal variants|`nm-reversal-variants.csv`|

**The `nm-*.csv` files are temporary.** **(VPG design)**

- **Kickoff scope:** preserve the reference exports unchanged during milestones 1–3. The available `_all-wrestlers.json` replaces the missing `_all-wrestlers_min.json`; only `src/data/` reads this reference roster. Its 64 wrestlers each have 49 profile fields and 157 stored slots; `costumeIndices` map them onto the 256 CSV entries.
- They're No Mercy's data as exported during research, and they all live in **`data/reference/no-mercy/`**. They stay only until VPG has its own data files, and are then **deleted**.
- Each one is either converted into a VPG data file (JSON in `data/`, with a schema in `data/schemas/`) or folded into an existing one, such as `moves.json` or `animations.json`.
- Until then, only the data-loading layer (`src/data/`) reads them. Game systems never read a CSV directly, so replacing one changes a loader, not game code.
- A file can be deleted when all three are true: its data lives in a VPG file with a schema; the loader reads that file instead; and the tests pass against it.
- **Reference files** go once their check is done. `nm-player-states.csv` and `nm-slot-map.csv` only check the choosers and `move-slots.json`. `nm-resolved-movesets.csv` is the expected result for the moveset loader; keep it until the loader passes, then delete it or turn it into a small test fixture.
- When the last one is gone, delete `data/reference/no-mercy/` too; no file in the project should name an `nm-*.csv`. Update this table and the documents that list data files (MOVE-SYSTEM.md §1, MOVEMENT.md §10) as each one goes.

**Milestone 3 join:** roster slot → authoritative master → record and numeric
animation files → timing and GLB ids. Join move GLBs via
`animations[].moves[].record` plus role; use a reviewed explicit map for shared
clips. The implemented shared map/schema paths are
`data/animations/animation-file-map.json` and
`data/schemas/animation-file-map.schema.json`. There are 321 explicit shared
identities, including the complete 63-file locomotion subset and thirteen grab /
lock-up / release / kneel / grapple-defense identities verified from embedded
GLB source fields. Attempts 11892/11893 use §5.2's fallback timing; lock-up
11905/11906 and release 11907/11908 use the approved `UNVERIFIED` loop/release
clocks (§5.3); 12168 and the six grapple-defense
clips use their engine-timing rows (`11859`/`11882` still lack static placement).
Twenty master-used receiver files remain unmapped; file 17524 also lacks timing.
`src/data/` alone imports/parses the CSVs, normalizes units and supplies typed
simulation data. The resolved CSV remains the expected output, not a replacement
for the stored roster input. See MOVE-SYSTEM.md §11 and the implementation
decisions for coverage counts, timing discrepancies and missing identities.

---

## 10. Build Order (VPG design)

Each milestone targets an independently usable sandbox slice. Milestones with
unresolved required source data remain explicitly incomplete even when their
headless core tests pass; current status and next steps are in
[the handoff](../HANDOFF.md#next-work-in-order).

1. **Tick and input**: 30 Hz loop with the rotating player pass (first tick player 1), PCG32 with uniform 0–999 draws, existing virtual-controller integration, 10-sample input words, latched between-tick presses, numeric stick and 8-update tap/hold.
2. **Locomotion**: 1, 2, 48, running 3 / 4 / 5, location, ring geometry, walls and push-out (MOVEMENT.md).
3. **Data**: load slots, a moveset, records, timing and clips; build the resolved moveset and check it against `nm-resolved-movesets.csv`.
4. **Strikes**: 34–37, 7, hit detection, reactions 45 / 53 / 46 / 47, guard 76 / 77; strike counters 100 / 101 and the kick catch 105 / 106.
5. **Grappling**: 80 → 81 / 82 → 85 / 86, the lock-up table, end codes, stun and get-up timers (50–53, 49, 79).
6. **Damage and Spirit**: the hit routine, Spirit region, Special!, taunts.
7. **Reversals**: the lock-up roll and resolution, front swap, back and apron counters, whip reversal.
8. **The mat**: ground grapples 70 / 71, pins 68 / 69 with the director's count, submissions 72 / 73.
9. **Ring positions**: corners, ring transit 110–112 and 154 / 155, the turnbuckle and dives 113–125, apron and outside, whip crashes 21 / 22, carries.
10. **CPU**: a controller that writes the virtual pad.

**Application work alongside this combat order:** the
[save-system plan](../settings/save-file-plan.md#2-implementation-sequencing)
defines S1–S5. **S1–S3 are implemented** (IndexedDB foundation, existing
settings/arena integration, portable backup/restore and imported texture
images), without depending on combat milestones 4–5 or 8–10. Wrestler (S4) and
progress (S5) persistence land with the corresponding creation and gameplay
features. These tasks do not renumber this HFSM list or put
database/archive I/O into the simulation. See the
[handoff roadmap](../HANDOFF.md#persistence-roadmap) for release gates.

The [milestones 1–3 file plan](IMPLEMENTATION-DECISIONS.md#2-milestones-13)
keeps the engine under `src/game/combat/`, reference adapters under
`src/data/combat/`, a development sandbox in `src/ui/` and visualization in
`src/renderer/`. Each milestone needs tests of the spec's numbers and must pass
**`npm test` and `npm run typecheck`** before being called complete. Director and
CPU hooks remain unimplemented pending their specifications. The last full
baseline is **431 passed (34 files)** on 2026-10-27, including the 367-test
combat baseline, with typecheck and production build passing then.
Checkpoints are in the decision log.
Open the development combat sandbox with `?combat=1` to inspect
four pads and the fixed tick. Input-only mode holds state 0; **Load ring
locomotion** enables states 1, 2, 48, 3, 4 and 5 with animated skeletons.
**Inspect combat data** exposes resolved slots, records, timing, clip samples
and source gaps. **Load strike preview** installs milestones 4–8's available
handlers with live health/max health/joints, Spirit/Special!, ring taunts (27/28), standing
grapple defense (107), paired grab counters (108/109), lock-up reversal rolls /
`t9` swaps and voluntary running Roll/Cartwheel (6, slot 208). It
pauses at missing recovery selectors after any automatic linked strike resolves,
or at missing mat/positional inputs. Milestone 5 registers **80 → 81/82 → 85/86**,
with the numeric table, six-update positioning, full pick clocks, release and move-ending
dispatch. Required contact/setup/release and recovery selectors still report
missing source choices. Tap/hold A previews the grab until its first missing
contact query; A+B during an ordinary grab follows the strike path. Milestone 5
is not complete while those source inputs are absent. Milestone 8 registers **54/55, 68/69, 70/71,
72/73 and 74/75**. Available hold continuations now play with the approved
release, crawl and preview referee-count stand-ins, and ground grapples and the
rollover play through the approved setup and placements (decision log §§31–33),
and since 2026-11-25 the drag (§37); the generic pin cover remains missing in the preview. The approved 15021 compromise and derived
15023 hold placement are in the catalog; their real-clip handoff passes
headlessly, with browser review pending. Other missing placement still fails explicitly. See the handoff
for all 50 installed leaves and the remaining mat rule questions.

---

## 11. Open Items

**[Unverified] behaviour**, to build as placeholders:

- what C‑Right does in a lock-up, and the 208 / 209 option;
- what the dazed counters and the pick-up reversal play;
- whether the whipped runner's A-mark does anything beyond the stop rule (REVERSALS.md);
- the lying flags that force the get-up timer to 15, and what the type 7 roll does;
- the original within-pair order and rerun setter; VPG's actor-first order and at-most-one extra state pass are already implemented (§2);
- the entry to 29 → 30 and to 126;
- open movement sources: original pair-walking code, exact transit/apron-corner clips, and the original choice of 53 or 1 after state 5 (MOVEMENT.md §9). Pair walking and state-5 recovery have explicit implemented stand-ins; corner-directed speed, voluntary run stopping, climb release/cancellation and the 150-update perch limit are settled VPG rules;
- what resets the strike hit count (MOVE-SYSTEM.md, *Strikes*).

**Covered by companion documents (to come)**: the match director (counts, results, run-ins, the guest referee) and the CPU controller.

**VPG decisions** still to make:

- Weapons, tag, the referee as a wrestler, ladders and the cage: scope.
- Voluntary control after a whip rebound. Initial focus is nearest; an unavailable focus falls back to nearest; C-Right runs before movement. A stopped voluntary run requires a new Run press. State 2 is explicitly entered with a supplied left/right turn, and state 48 provisionally plays file 12519 for one update before 1.
- The new L running evade's numeric state/slot/clip, timing and displacement.
- Shared processing within future paired handlers and the missing pairs in §5.1. The runtime's per-member scheduling follows §2; collision and strike-reaction ownership exceptions are approved in §1.7.
- The sideways-away-speed and 45-update state-5 → 1 placeholders are approved; retain `UNVERIFIED` comments for their untraced research behavior. Corner-directed walking uses direction-weighted toward/away speeds (MOVEMENT.md §3.3).

**Data and cross-spec gaps** are tracked in
[implementation decisions §4](IMPLEMENTATION-DECISIONS.md#4-questions-still-open):
incomplete geometry and animation identities, original setup/capability tables,
eight empty continuation families, timer termination, submission wording/rope
breaks and missing engine/recovery tables. The fixed/continuation lookup and
numeric availability API are approved and built; the incomplete strike row uses
the approved 500/200/300 stand-in. Those are no longer unanswered policy choices.
CSV timing governs gameplay, holding the GLB endpoint for any extra update
(MOVE-SYSTEM.md §13.2). Settle each remaining gap before implementing the
behavior it affects.
