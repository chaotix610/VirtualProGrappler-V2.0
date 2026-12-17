# Movement and the Ring

Where a wrestler is, how he moves, what stops him, and how he gets in and out of the ring and onto the turnbuckle.

This page owns space: ring geometry, location, walking, running and rebounds, collision and push-out, ring transit, climbing and dives. Strikes are in MOVE-SYSTEM.md, *Strikes*; whip counters and the guard in REVERSALS.md; the states themselves in [HFSM-BLUEPRINT.md](HFSM-BLUEPRINT.md).

> **Source.** Every rule here is **WWF No Mercy (USA) NTSC‑U v1.1** behaviour, as traced from the game's code and data. The numbers are also in `nm-movement.csv`, `nm-ring-geometry.csv` and `nm-engine-animations.csv`. VPG follows No Mercy unless a rule is marked **VPG design**.
>
> **Status tags**: **[Confirmed]** seen in No Mercy's code · **[Data]** read from No Mercy's tables or animation files · **[Inferred]** reasoned, not proven · **[Unverified]** not traced; build a placeholder.
>
> **Naming.** States and slots by number, with a name beside them.
>
> **Package H status, 2026-11-27.** Increment 1 added ring, apron and floor transits (110, 111, 155), ringside obstacles, stuns 23/24 and the running L evade. Increment 2 adds the front Irish whip and its first-rope and corner counters, turnbuckle climbs and climb-downs, perch and apron dives, and the reviewed apron grapple and tree-of-woe playbacks. The over-the-top fall (112), apron corner traversal and whip crashes (21/22) remain open.

**Kickoff revision, 2026-10-21.** Rules marked **VPG design** incorporate the
user's movement clarifications and override the exported No Mercy behavior.
Research CSVs remain unchanged. [Implementation decisions](IMPLEMENTATION-DECISIONS.md)
records the agreed rules, approved placeholders and unresolved data gaps.

---

## 1. Units and Axes

- **Time** in updates, 30 per second.
- **Distance** in game units: **1 unit = 0.01 m**. `animations.json` and GLB samples use metres; convert at the data boundary. Metres are given in brackets.
- **Speed** in units per update (u/upd). × 0.3 gives m/s.
- **Angles** in degrees. No Mercy measures a turn as 4096 units (1024 = 90°, 341 ≈ 30°).
- **Horizontal** means the x/z plane. Every range check ignores height unless a rule says otherwise.
- **World axes**: y is up and the ring is centred on (0, 0). Yaw 0° faces +z; yaw 90° faces +x.
- **Joints**: a wrestler's joints are numbered j = skeleton index in `animations.json` + 1: 1 pelvis, 2 lower abdomen, 3 upper body, 4 neck, 5 head, 6 / 7 / 8 left lower leg / upper leg / foot, 9 left hand, 10 left fingers, 11 left forearm, 12 left upper arm, 13 / 14 / 15 right lower leg / upper leg / foot, 16 right forearm, 17 right hand, 18 right fingers, 19 right upper arm.

---

## 2. The Ring and Location

### 2.1 Position [Confirmed]

- A wrestler is a **base position** (x, y, z), a **yaw**, and his joint positions in world space.
- Distances to other wrestlers, corners and ropes are measured from the **pelvis**.
- Height counts in only three places: the wall height bands (§2.6), the strike height test (MOVE-SYSTEM.md, *Strikes*) and dives (§7).

### 2.2 Heights [Confirmed] / [Data]

|Surface or pose|Height|
|---|---|
|floor|y = 0|
|ring mat, apron|y = 90 (0.90 m)|
|standing pelvis|about 88 above the base|
|lying pelvis|15–25 above the base|
|perched on a turnbuckle (pelvis)|177 (1.77 m), 0.87 m above standing on the mat|

When his location changes, his base y is reset to that surface: 90 in the ring, on the apron or on the announce table, 0 on the floor.

### 2.3 Facing and the D‑Pad

- The **cardinal D‑pad directions are fixed to the world**, not to the wrestler or the camera: Up = +z (north), Right = +x (east), Down = −z (south), Left = −x (west). **[Confirmed]**
- **Inside the ring**, a diagonal moves in a straight line toward its corresponding ring corner: UR → c0, DR → c1, DL → c2, UL → c3. The approved locomotion destination is the reachable standing point **(±200, ±200)**, allowing the 30-unit wall sphere to fit inside the ropes. The physical corner remains at (±230, ±230) for corner checks and climbing. This applies to walking and running; it is not necessarily a 45° world heading from the current position. **VPG design**
- **Outside the ring**, diagonals are the ordinary world NE/SE/SW/NW directions, 45° between cardinals. Apron-corner continuation has its own rule (§6.4). **VPG design**
- **Sides**: the ring is split into four 90° sectors centred on the axes: side 0 (+z), 1 (+x), 2 (−z), 3 (−x). Every wrestler has two side numbers, one from his base and one from his pelvis.
    - On side s, "toward the ropes or the edge" is Up, Right, Down, Left for s = 0, 1, 2, 3.
    - "Toward the ring" is the opposite: Down, Left, Up, Right.

### 2.4 Corners [Confirmed]

The four corners are c0 (+x, +z), c1 (+x, −z), c2 (−x, −z) and c3 (−x, +z), at (±230, ±230), y 90.

**VPG corner-contact rule:** a diagonal run also reaches its chosen corner
when its animated wall sphere touches both adjacent ropes. It stops normally,
without rebounding. The nominal approach point remains (±200, ±200), but the
actual sampled radius can be greater than the 30-unit minimum: one run pose has
radius about 43 and can be blocked near base (179, 178). Do not leave that
runner running indefinitely against the corner. This contact rule supplements
the source's radial checks below.

- "Toward the corner" is UR, DR, DL, UL for c0–c3; "away from it" is DL, UL, UR, DR.
- **In a corner** means the pelvis is within a horizontal radius of the corner point. Four radii are used:

|Radius|Metres|Used for|
|---|---|---|
|43.8|0.44 m|where a run will end; a stagger into a corner|
|56.6|0.57 m|standing|
|73.5|0.74 m|refusing a diagonal run when already there|
|127.3|1.27 m|another check (caller not identified)|

### 2.5 Location [Confirmed]

Each wrestler has a set of **location bits**:

|Bit|Area|
|---|---|
|1|ring|
|2|apron|
|4|ringside floor|
|`0x20`|the area of location code 7|
|`0x40`|the announce-table box [Inferred from where its box sits]|
|`0x80`, `0x100`|two more boxes|
|`0x400`|cage or ladder area|
|`0x800`|on the turnbuckle|

Location changes **only** through an animation's **location code** (§5.4) and the transit states (§6). Walking can't change it, because the walls keep a wrestler inside his area.

**Location codes** (the low half of an animation's `t0` byte): **1** ring (y 90), **2** ringside floor (y 0), **3** apron (y 90), **6** the cage or ladder area, **7** location `0x20` (y 90).
**4** keeps the existing perch base and sets the `0x800` turnbuckle location for top-rope taunts. **[Unverified, Package H Increment 2 D11]**

### 2.6 Walls [Confirmed]

Each area has a list of vertical quads. A quad blocks only within its **height band**. These are the standard arena's (other arenas weren't dumped):

|Feature|Where (units)|Metres|Height band|
|---|---|---|---|
|**Ropes**|x = ±230 and z = ±230|2.30 m from centre (4.60 m inside the ropes)|90–220 (the mat to 1.30 m above it)|
|**Apron** (each side)|235 to 295 out from the centre, ±208 along the side|2.35–2.95 m out, 4.16 m long|90–220|
|**Ring skirt**|x = ±280 and z = ±280|2.80 m|0–90|
|**Ring posts**|(±280, ±280)|—|—|
|**Steps**|corners c0 and c2 only: quad (219, 280) – (315, 378) – (378, 315) – (280, 219), mirrored at c2|2.19–3.78 m|—|
|**Barricade**|x = ±530 (z −615 to +455); z = +530 (\|x\| 140–455); chamfered corners|5.30 m|0–100|
|**Entrance aisle**|walls x = ±140 from z 530 to 800; end wall z = 800|8.00 m|0–100|
|**Far (−z) side**|barricade z = −690 (\|x\| 113–455); a box \|x\| < 113, z −690 to −530 sticks out toward the ring|6.90 m / 5.30 m|0–100|

**What touching a wall allows.** Every wall has a direction (the D‑pad direction that pushes into it), a type (rope, apron, barricade, skirt, steps) and three flags:

- **solid**: a whipped runner crashes into it (§4.6);
- **outer edge**: you can go over it (the ropes, the apron's outer edge);
- **inner face**: it leads inward (the apron's ring side, the middle sections of the skirt, the announce-table box).

The skirt's corner pieces have neither edge flag, so you can't climb in at a corner. `nm-ring-geometry.csv` summarizes these features in 27 rows; it does not contain every individual quad. Some corner-piece coordinates, steps' height bands and per-face flags still need a complete source. The exported apron boxes also need reconciliation with VPG's continuous corner travel (§6.4).

### 2.7 Focus (VPG design)

- A wrestler retains his focused opponent until the player changes it. An aerial attack uses that existing focus; climbing does not require a new target-selection action.
- While free to act, **C-Right** cycles available opponents in ascending horizontal pelvis-to-pelvis distance, wrapping from farthest to nearest. Equal distances use player-index order. Evaluate the ordering when the press is processed.
- C-Right can also change focus while **climbing or perched** (state 10). The dive slot and aim point use the focused opponent at launch (§7).
- Standing/walking uses the focus for its existing facing rule (§3.3). Running faces the travel direction throughout the run, including after the controls are released; standing/walking resumes facing the focused opponent.
- Initially focus the nearest available opponent; if the focused opponent becomes unavailable, choose the nearest remaining opponent. With no available opponents, focus is empty. Process C-Right before movement in that wrestler's turn. **VPG design**
- A focus change while standing/walking uses the normal turn of up to **30° per update**. It does not enter the separate 47-update state 2. The untraced C-Right lock-up option is not resolved by this free-control rule (HFSM-BLUEPRINT.md §5.3).

---

## 3. Walking

### 3.1 Speed [Confirmed]

Each speed **level** has two speeds: one for moving **toward** the opponent and one for moving **away**. There's no acceleration: the full speed applies on the first update the D‑pad is held and stops the update it's released.

|Level|Toward|Away|
|---|---|---|
|0|4.5 u/upd (1.35 m/s)|3.4 (1.02 m/s)|
|1|5.25 (1.58 m/s)|3.7 (1.11 m/s)|
|2|6.0 (1.80 m/s)|4.0 (1.20 m/s)|
|3|6.75 (2.03 m/s)|4.3 (1.29 m/s)|

### 3.2 The Level [Confirmed]

The level comes from the **speed parameter** (PARAMETERS.md, field 0; 1–3 in the roster) and the **leg joint** (50 at the start; it never regenerates):

|Speed parameter|Leg ≥ 30|10 ≤ leg < 30|Leg < 10|
|---|---|---|---|
|1|1|1|0|
|2|2|1|0|
|3|3|2|1|

- In **Special!** the leg joint counts as 50.
- **Weight, height and movement style don't enter it.** Only the speed parameter, the leg joint and Special! do.

### 3.3 Direction and Facing

- The source builds the step **per axis**: the x part uses "toward" when it closes the x gap to the opponent and "away" otherwise, and the same for z. Its 45° diagonals multiply each axis by 0.7071. **[Confirmed]**
- VPG's direction rule is §2.3: inside the ring, walk directly toward the chosen corner; outside, use the ordinary world diagonal. Preserve that unit direction `(dx, dz)` and use one direction-weighted speed: `dx² × xSpeed + dz² × zSpeed`, where each axis speed is the source's toward/away choice. This preserves cardinal speed and equal-speed diagonals without bending the path. Do not apply a fixed 0.7071 direction to an arbitrary corner bearing. **VPG design**
- Which value an axis with no gap to close gets (moving purely sideways) wasn't checked. **[Unverified]** Approved placeholder: use the level's away speed, e.g. 4.3 units/update at level 3. Mark the implementation `// UNVERIFIED: MOVEMENT §3.3`.
- Standing and walking (state 1), a wrestler **turns toward his focused opponent** by up to 30° per update, everywhere except the apron. Walking away or sideways is a back-pedal or strafe. **[Confirmed]** for the turn limit and apron exception.
- Walking into the ropes or a corner stops further movement into that boundary. Walking never causes a rope rebound. **VPG design**

### 3.4 Animations [Data]

- **Walk and run cycles have no travel.** All displacement comes from the speeds above.
- The cycle played (forward, half-turned, sideways or backward, in 7 movement styles) follows the angle between movement and facing. [Inferred from the animation names]
- **Approved provisional selector:** use the nearest of 0°, +45°, +90°, 180°, −45°, −90°, in that order for ties. They select the six walk clips in each style's group, starting at 11752. The side ordering and exact original thresholds remain untraced; mark `// UNVERIFIED: MOVEMENT §3.4`.

### 3.5 Special Cases [Confirmed]

|Case|Speed|
|---|---|
|walking along the apron|3.0 u/upd (0.90 m/s), whatever the level|
|running along the apron|12.0 (3.60 m/s)|
|back-hold Run option (127), and one other slow mode|1.5 (0.45 m/s)|
|a fast mode (caller not identified)|8.0 (2.40 m/s)|
|a slow mode (caller not identified)|walk × 1/8|

### 3.6 Hurt and Stunned

- Damage changes walking **only** through the leg-joint level drop (§3.2). [Confirmed]
- Below 15 in a joint, the stand, walk and guard animations switch to the "hurt" sets (DAMAGE-SYSTEM.md §2.3). They have no travel either, so they don't change speed. [Data]
- Dazed, doubled-over and staggering wrestlers (50 / 51 / 53) don't walk.
- **Pushing a dazed opponent**: walking into a dazed (50) opponent moves at **half speed** and carries him along. This applies when the walk direction is within 2° of the bearing to him and the walker faces him within 22.6°. [Confirmed]

### 3.7 Walking the Opponent in a Lock-Up [Unverified]

The input is known: the attacker holds the D‑pad 7+ updates (HFSM-BLUEPRINT.md §5.3). The code that moves the pair wasn't found. Build it as both wrestlers walking together at the attacker's walk speed until it's traced.

The stand-in is implemented as one shared translation, applied to each member
in his own turn, once per tick. It uses the attacker's existing speed level,
toward/away tables and direction-weighted speed (§3.3), relative to the receiver;
in-ring diagonals retain the corner-directed rule. Held samples during the six
positioning updates count toward the seven-sample threshold, but translation
begins only in the picking phase. Mark `// UNVERIFIED: MOVEMENT §3.7`. Lock-up
playback/positioning still needs a supplied setup plan; this stand-in does not
establish those missing animation selectors.

---

## 4. Running and Rebounds

### 4.1 Starting a Run [Confirmed]

Run (C‑Down) from standing enters state 3 at **twice** the level's "toward" speed. It's constant: no acceleration, and the cycles have no travel.

|Level|Run speed|
|---|---|
|0|9.0 u/upd (2.70 m/s)|
|1|10.5 (3.15 m/s)|
|2|12.0 (3.60 m/s)|
|3|13.5 (4.05 m/s)|

The direction is fixed at the start. VPG uses the focused opponent and the direction rules below; facing then follows the run, not a moving opponent. **VPG design**

|D‑pad at the start|Run direction|Run bits set|
|---|---|---|
|cardinal|straight at that side's ropes, perpendicular to them|aimed (2), plus 1|
|diagonal, inside ring|straight at that corner|aimed (2), plus others|
|diagonal, outside ring|the ordinary world diagonal|aimed (2), plus others|
|none|toward the focused opponent at run start|**first leg without D‑pad** (4) only|

- If the run line ends inside a corner (0.44 m), **into the corner** (8) is added.
- If he's already against the ropes he's running at, he first turns round over 6 updates and starts with a rebound.
- The source refuses a diagonal run already within 73.5 units of its corner. VPG uses the held-Run climbing action there when eligible (§7.1), rather than requiring another run across that distance.
- A diagonal floor-to-ring slide-in has an explicit direction handoff after the entry/get-up: the outside world diagonal becomes a line toward that direction's ring corner (§4.7). **VPG design**

### 4.2 Continuing and Stopping a Voluntary Run (VPG design)

- Releasing Run or the D-pad does **not** stop the run. He keeps the established travel direction and faces that direction.
- After the run has started, a fresh D-pad or Run press stops it **immediately in state 1**. Pressing another direction while Run remains held stops rather than steers. A stopped run requires a **new Run press** to start again; a continuously held Run button cannot restart it. The approved diagonal slide-in continuation (§4.7) is an explicit exception to requiring a new press. The source's state-3 stop-animation path is not used for this voluntary stop.
- Starting a running move, being caught/hit by another wrestler, or colliding with a standing wrestler ends the current run. The move, hit or collision supplies its own next state (§4.6).
- A downed wrestler, an engaged pair or an outside solid obstacle stops an ordinary run. Specific transit actions take precedence when their required input is held (§4.7). Existing step-over/run-up states 158/159 need their entry conditions reconciled with this obstacle rule.
- Reaching a ring corner stops normally, with no collision animation. If Run remains held, begin the eligible turnbuckle climb (§7.1).
- R while running performs the assigned Roll/Cartwheel; L performs a separate duck-around running evade (REVERSALS.md §7.5). Neither is steering.
- These voluntary controls do not apply to a forced whipped run. Its counters are §4.5.

### 4.3 Rebounds [Confirmed]

- A runner within 88° of head-on to the ropes **rebounds** (state 4). A more glancing contact slides along them.
- **In**: 5 updates; he snaps to face the ropes and his ropes count goes up by 1.
- **Out**: 13 updates; he snaps to face **inward** on that side, so the rebound is **always perpendicular** to the rope whatever the incoming angle. He runs on at full speed toward the opposite rope.
- **VPG phase-motion decision:** hold position for the 5-update in phase; move inward at full code-driven run speed during all 13 out updates.
- Rebounds happen only while running. Cardinal D-pad runs meet their side's ropes head-on; diagonal runs in the ring go to corners instead. A no-D-pad run can meet a rope obliquely; a qualifying rebound still leaves perpendicular to it. **VPG design**
- **No limit** on a player's own run: standing and lying reset the rebound counter, so it never runs out. Only state 165 (turn and start a run, used by the CPU or the director) sets a limit: 3 rebounds, then the run stops (state 3 step 3).
- **After any rebound**: first leg without D‑pad (4) is cleared, **whipped** (`0x20`) is cleared, `0x80` is cleared, and bits 1 and 2 are set.

11953 and 11954 play the ordinary 5- and 13-update phases. A successful B/L/R
counter uses 11955 for the in phase and 11956 for a stationary, 34-update rope
hold. The turn at the start of a run against the ropes samples 11958 in
state 4 step 5 using the existing six-update turn clock. 11957 remains unassigned.

### 4.4 The Run Bits

|Bit|Meaning|True when|
|---|---|---|
|1|running at a side|set on a cardinal start and after any rebound|
|2|**aimed or rebounded**|after any rebound, and from the start of any D‑pad run|
|4|**first leg without D‑pad**|from a run started without the D‑pad until the first rope|
|8|**into the corner**|the run line ends inside a corner|
|`0x20`|**whipped**|set by an Irish whip; cleared by every rebound|
|`0x80`, `0x100`|over-the-top run (§4.7)|setter not traced|

Bits 2 and 4 pick B → slot 192 vs 196 and the dive slot 265 vs 266 (§4.8). [Confirmed]

### 4.5 Whipped Runners

Voluntary and whipped running share states **3 / 4**. The run bits distinguish
them; do not invent a new leaf id for forced running. A whipped runner cannot
use the ordinary voluntary stop/evade controls while forced. The whip counter
at the first rope, the A-mark and the stop rule are in REVERSALS.md §7.3.

The exported behavior clears whipped bit `0x20` at every rebound (§4.3). When a
previously whipped wrestler gains voluntary stopping control is still an open
VPG decision; a separate restriction beyond that cleared bit is not yet specified.

The implemented runner enters 3 with 11839 at loop frame 0, the release
heading and ordinary code run speed. The existing voluntary controls apply
when the out phase clears the whipped bit.

### 4.6 Collisions and Crashes [Confirmed]

|Situation|Result|
|---|---|
|two runners within 120 of each other, heading ≥ 60° apart|both go to **5** (running into each other, 45 updates). What decides 53 or 1 at its end wasn't traced **[Unverified]**|
|a runner runs into a guarding wrestler|runner to **5**; the guarder blocks (77)|
|a whipped runner hits a **solid** outside wall (barricade, steps, skirt, announce-table box)|**21** (REVERSALS.md, *Whip Counters*)|
|a whipped runner comes within 55 (0.55 m) of a **ring post**|**22**: 45 updates, 1.4 m of travel, ends lying|

VPG's ordinary runner also stops on contact with a free-standing wrestler,
downed wrestler, engaged pair or outside obstacle (§4.2). The table's specific
two-runner, guarding and forced-whip reactions retain their own handlers. A
normal corner arrival is a plain stop or climb, not state 5.

**Approved placeholder:** after state 5's 45 updates, return to state 1. The
original choice between 53 and 1 remains untraced; mark the implementation
`// UNVERIFIED: MOVEMENT §4.6`.

**Approved collision-clip stand-in:** use file 11860 until the choice among
11860–11862 is traced. Keep the same `UNVERIFIED` section reference. Both
runners enter 5 through the match-owned collision reaction API, without a
grapple engagement (Blueprint §1.7).

### 4.7 Running Transit (VPG design)

Run motion retains the 50-unit (0.5 m) look-ahead check. The following user-approved routes replace the original input-to-transit routes:

|Input|Condition|Result|
|---|---|---|
|C-Up pressed at rope contact|running from inside the ring toward the ropes|leave the ring and stand on the apron (110); this is not the floor roll-out 154|
|Run still held at contact|running from the floor into a climbable middle section of the ring skirt|slide under the bottom rope into the ring (155), regardless of the focused opponent's location; a diagonal entry can resume running after getting up, as below|
|Run still held at contact|running into a climbable table|climb onto the table; exact state/clip mapping still needs verification|
|Run held at a ring/apron corner|eligible for a flying move|climb the turnbuckle (10)|
|no transit input applies|ordinary run meets an outside obstacle|stop normally|

**Diagonal slide-in continuation (VPG design):**

- Preserve the approach's diagonal direction through the slide-in and its
  get-up. If Run remains held when the wrestler has entered the ring and gotten
  up, automatically resume running (state 3), without another Run press.
- Apply the **inside-ring** direction rule from the position where running
  resumes: NE → c0, SE → c1, SW → c2, NW → c3. Run in a straight line toward
  that corner, rather than retaining the outside 45° world heading. Face the
  resumed travel direction.
- This is a direction handoff on entering the ring, not steering an ongoing
  run with a new D-pad press. Once running resumes, the ordinary continuation,
  stopping, collision and held-Run corner-climb rules apply (§§4.2, 7.1).

Holding Run into the ropes from **inside** the ring rebounds (§4.3); it does
not automatically roll out just because the focused opponent is outside.
The source's C-Up floor roll-out (154), C-Up roll-in and opponent-outside
automatic roll-out triggers are superseded by the table above. State 154 keeps
its identity and animation data; any other VPG entry trigger remains unspecified.

The original over-the-top check remains research behavior, not an extra voluntary transit:

|Input|Condition|Result|
|---|---|---|
|—|run bit `0x80` or `0x100` set, run under 20 updates old, touching the ropes|over-the-top check → **112**. What sets those bits wasn't traced **[Unverified]**|

**On the apron**, running speed remains 12.0. Continuing to hold Run at a corner mounts the turnbuckle. Walking around apron corners is §6.4; outward/inward transit is §6.1.

### 4.8 The Running Dive (113) [Confirmed]

- In the ring, opponent outside, A held.
- **Slot**: 265 if run bit 2 is clear (first leg of a no-D‑pad run), 266 if it's set; 267 when the wrestler has neither.
- **Range R**: 180 (1.80 m), or **390** (3.90 m) for 265 / 266 when that slot's record has flag `0x20`. 267 always uses 180.
- The dive starts when the distance along the run line to the ropes is between R − 12 and R. Flight is in §7.3.

---

## 5. Collision and Displacement

### 5.1 Walls [Confirmed]

Every update, states that move run a **wall push-out**.

- The wrestler is a **sphere**. Its centre is the horizontal centre of his joints' bounding box, at base y + 10. Its radius is the box's largest horizontal half-extent, at least 30 (0.30 m) in some states.
- Any wall in his location's list that the sphere enters, within the wall's height band, pushes him straight out by the penetration.
- The push-out records which wall directions were touched, and remembers the last two walls. Transits and rebounds read them.
- **Approved milestone-2 stand-in:** states 1, 2, 48, 3, 4 and 5 all use a minimum sphere radius of 30. The original list of minimum-radius states is untraced; mark `// UNVERIFIED: MOVEMENT §5.1`.

### 5.2 Bodies [Confirmed]

- Two wrestlers who share a location bit push each other apart.
- A **standing** wrestler is a circle of radius **33** (0.33 m) at his pelvis, the **same for everyone**: size and weight don't change it.
- A lying wrestler, or one in a special posture, is an **ellipse** fitted to his joints. Props are circles of radius 60.
- Overlap = r₁ + r₂ (+20 in the special case) − distance. Each update he moves **overlap ÷ div** away along the line between them: div 4 while walking or running, 2 during strikes.
- If the total push in one update is 15 or more, it's scaled down to 7.5, so a deep overlap clears over several updates instead of snapping.
- **Approved coincidence stand-in:** when body centres coincide exactly, the lower player index separates west and the higher index east. Mark `// UNVERIFIED: MOVEMENT §5.2`; the original tie direction was not traced.

### 5.3 Root Motion Against Code Motion [Confirmed] / [Data]

- An animation moves the body only when it's played with **root-motion mode 1** (the pelvis x/z goes into the base every frame); mode bit 8 adds y.
- Moves (85 / 86) play with mode 1. Strike reactions play with mode 3, or mode 2 for some reaction overrides.
- Walking and running are pure code motion. Everything with travel (transits, reactions, rolls, falls) gets its displacement from the animation.

**VPG data precedence:** sampled GLB joint/root trajectories govern motion;
CSV lengths govern gameplay time. Do not rescale a trajectory to a CSV travel
summary. For example, file 11796's GLB root moves approximately (84, 84) units
horizontally (118.8 total), while the summary says (84, 82) (117.4 total).
File 11860 also has a different net root displacement. These source/export
discrepancies remain recorded; the user approved preserving the GLB samples.

### 5.4 The End of an Animation [Confirmed]

Three things happen at the end of **every** animation:

- the yaw adds the animation's **end turn**;
- the **lying flags** come from the **end code** (20–47 lying, odd = face down, 44 / 45 sitting);
- the **location code** is applied, which resets base y to that surface.

There's **no snap** to a target position. Leftover overlap is cleared by the body push-out (§5.2).

### 5.5 Knockback and Airborne [Confirmed]

- **Knockback has no velocity.** A hit wrestler is moved only by his reaction animation's root motion, plus the push-out. Per-reaction distances are in MOVE-SYSTEM.md, *Strikes*, and `nm-engine-animations.csv`.
- **Airborne**: while the airborne flag is set, each update y += vy and vy += g, and he lands when y reaches the surface. Dives set vy from the flight time (§7.3).

---

## 6. Ring Transit

### 6.1 The Trigger (VPG design)

For walking/standing transit, he must be touching the relevant wall/edge with
the D-pad pointing into it. **C-Up tap versus hold uses 8 updates** (MOVE-SYSTEM.md
§3.3). Running transit has the separate triggers in §4.7.

|Starting area|Touching / D-pad|Input|Result|
|---|---|---|---|
|ring|ropes, toward them|tap C-Up|**110**, leave the ring and stop standing on the apron|
|ring|ropes, toward them|hold C-Up|**110**, continue all the way to the floor|
|apron|outer edge, outward|C-Up|**110**, down to the floor|
|apron|inner face, toward ring|C-Up|**111**, into the ring|
|floor|ring skirt's climbable middle section, toward it|tap C-Up|**111**, climb onto the apron and stop|
|floor|ring skirt's climbable middle section, toward it|hold C-Up|**111**, enter the ring through an uninterrupted authored transit; do not require a second C-Up press|
|floor|a step face, toward it|C-Up|**110**, up the steps (source route)|
|floor|climbable announce-table box, toward it|C-Up while walking|**111**, onto the table|

The floor-to-ring held-C-Up path chains 12119 into 12121 in their shared
authored origin. The chosen clip's location code sets the final surface
(§5.4). Step-end routes from the apron remain open pending the corner rule
(§6.4).

### 6.2 Transit Animations [Data]

Distances are along his facing at the start. The full list is in `nm-engine-animations.csv`.

|Animation|What|Forward|Up / down|Updates|
|---|---|---|---|---|
|11852 / 13019|roll out under the ropes, ring → floor|245 / 184 (2.45 / 1.84 m)|−87 / −90|30 / 29|
|11853 / 13018|roll in under the ropes, floor → ring|206 / 152|+93 / +90|35 / 25|
|11857|climb from the floor onto the apron|67|+92|24|
|11855|duck through the ropes onto the apron|109|+2|31|
|12109 / 12112 / 12115|leave the ring, step 1 (through the ropes)|58 / 36 / 57|+9 / +63 / +9|24 / 18 / 29|
|12110 / 12113 / 12116|step 2, staying on the apron|33 / 51 / 33|about −4 / −58 / −5|33 / 18 / 34|
|12111 / 12114 / 12117|step 2, down to the floor|105 / 159 / 85|−98 / −153 / −100|33 / 25 / 43|
|12128 / 13017|apron → floor|72 / 98|−93 / −90|26 / 31|
|12119 → 12120|floor → apron, tap continuation|52 + 18|+53 + 41|25 + 10|
|12119 → 12121|floor → ring, hold continuation|52 + 91|+53 + 34|25 + 46|
|13016|floor entry ending inside the rope line|113|+90|31|
|12122–12126|apron → ring (kinds 2–6)|72, 128, 63, 135, 176|about −4|38–58|
|12143 / 12144|over the top rope (kinds 1–2)|206 / 197|−24 / −18, to lying|40 / 42|
|11979|stepping over a wrestler on the mat (158)|208|0|24|
|11980|running up to a wrestler on the mat (159)|174|0|17|

**[Unverified]** Increment 1 selects 12109 → 12110/12111 for ring exits,
12119 → 12120/12121 for floor entries, 12122 for apron → ring and 12128 for
apron → floor. The source kind selector is open. The apron uses the inward-facing
11745 stance and a 265-unit radial track clamped to ±178 along each side.

### 6.3 Over the Top Rope (112) [Confirmed]

Four ways in:

1. A **heavy** strike reaction in the ring that touches the ropes in its first 5 updates and passes the over-the-top test (pushed out within ±20°).
2. A **staggering** wrestler (53) backing into the ropes when the lean test fails (HFSM-BLUEPRINT.md §4, state 23).
3. A hit on a wrestler **leaning on the ropes** (23) that wins a type 18 roll.
4. A runner with the over-the-top run bits, under 20 updates into the run (§4.7).

Its animations end lying (dazed for two of them) after 0.7–2.1 m of travel. [Data]

### 6.4 Moving Around Apron Corners (VPG design)

- Tangential movement follows the apron to a corner. Continuing to hold that
  direction carries the wrestler around onto the adjacent side; the exported
  end wall must not permanently stop this approved traversal.
- Example: south apron + Right reaches the SE corner, then continues onto the
  east apron while Right remains held.
- Holding Run while reaching the corner instead begins the turnbuckle climb,
  if a flying slot is available. Canceling that climb returns to the apron.
- Exact traversal clips/geometry, facing and the interpretation of new input
  after crossing a corner still require specification. Do not invent a new
  numeric state or teleport between the disconnected reference boxes.

---

## 7. The Turnbuckle and Dives

### 7.1 Climbing (10)

- **From the ring**: run diagonally toward the corner and keep Run held at arrival, or hold toward the corner + Run while already there. With a flying slot filled, enter 10 and climb (HFSM-BLUEPRINT.md §6.3). Reaching it with Run released simply stops, without a collision animation. **VPG design**
- The source places him at the corner and uses one of four climb animations (40, 35, 80 or 65 updates). The pelvis rises 0.85–0.89 m. Which plays depends on the record's flag 8 and a profile bit. **[Data]**
- **From the apron**: keep Run held on arrival at the corner; the source climb lasts 40–52 updates. **VPG design** for entry; **[Data]** for timing.
- If the opponent is lying, the **climb's length is added to his get-up timer**, so climbing never lets him up sooner.
- Remember whether the climb began in the ring or on the apron. **R pressed at any time during climbing cancels the aerial and returns him to that original surface.** The cancellation stays effective even if R is released before the climb ends. **VPG design**
- If Run is released during climbing and neither A nor B is held, finish the climb and immediately jump, unless canceled with R. **VPG design**
- Focus persists during climbing, and C-Right may change it (§2.7). The selected opponent need not remain in the same posture or location throughout the climb.

**Package H Increment 2 D9/D10 [Unverified].** The ring climb starts 56.6
units inward from the rope corner. The apron climb starts 178 units along
the apron centre line at radial 265. The selected dive's backward flag
chooses the facing, and movement-style parity selects between the two ring
clips for that facing until the source profile bit is traced. Climb playback
allows the reviewed post overlap. The climb-down returns to the original
surface with 12089 or 12090 in the ring, or 12098/12097 on the two adjacent
apron sides. An out-facing apron perch turns inward before the descent.

### 7.2 Perched

- He crouches on top in a 30-update loop, facing out or in.
- **R** pressed any time before the aerial starts cancels it and climbs down (source clips: 29–42 updates). Return to the climb's original ring/apron surface. **VPG design** for the full cancellation window and destination.
- The **stick** plays taunt 233, which can start Special!.
- **A, B or Run held** keeps him perched, up to **150 updates** (5 s). A/B may take over by being held before Run is released. Releasing all three jumps; reaching the maximum also jumps. The 150-update maximum applies to perching after the climb. **VPG design**, retaining the spec's timer.
- C-Right may cycle focus while perched. At launch, use the **current focused opponent** and pick the dive slot from his situation then (HFSM-BLUEPRINT.md §6.3). R cancellation takes priority over starting the jump. **VPG design**
- The dive check always passes outside tag matches.

### 7.3 Flight [Confirmed]

This applies to 121–125, and to the flight shared by 113–120.

|Quantity|Rule|
|---|---|
|Flight time|**t12 − t11 + 1** updates, from the clip's timing bytes (MOVE-SYSTEM.md §6.1)|
|Aim|the currently focused opponent's joint named by the record's **dive aim** joint, taken at launch [Inferred: computed once]; the persistent focus is VPG design|
|Maximum reach (horizontal)|2 × the record's **dive reach** × T, with T = 0.70 / 0.85 / 1.00 / 1.15 / 1.30 by the diver's **dive reach factor** (PARAMETERS.md, field 20)|
|Minimum reach|60, 100 or 120, by state|
|Out of reach|he lands at the maximum, short of the target|
|Height|vertical speed = (landing height − start height) ÷ flight time, with gravity|

The yaw is clamped around a reference direction by slot:

|Slots|Reference|Clamp|
|---|---|---|
|256 / 257, 261 / 262, 279|corner inward|±40°|
|263 / 264, 280|corner outward|±110°|
|269, 278|side inward|±20°|
|270|corner inward|±20°|
|273–275, 281|his own facing|±30°|
|272|a point 4.81 m out from the corner|—|

A record with flag 8 turns him backward (+180°).

**Package H Increment 2 D11 [Unverified].** The perch uses 12092 with root
motion disabled. Dives start at the perch base and use the selected
record's t11/t12. Knee Drop 16643 and Body Splash 16602 use code-driven
descent when t12 is 255. The last airborne sample holds until the diver
reaches the landing surface and enters lying. Apron dive 271 starts from
the apron stance and uses the floor as its landing surface.

### 7.4 Hit, Miss and Landing [Confirmed]

- The dive is tested **every update of the flight** as a hit (MOVE-SYSTEM.md, *Strikes*, hit types 13–15).
- **Hit**: the victim goes to 99 (hit while lying) or to 49. A record that **ends in a pin** goes straight into 68 / 69 if the facing allows. A dive that lands on a wrestler who is pinning or holding someone **breaks that hold**.
- **Miss** (the target moved away from the aim point, or the reach fell short): the diver's Spirit changes by the record's missed-Spirit value. If he lands lying, he takes engine record 25 on himself (DAMAGE-SYSTEM.md §5.2).
- **Landing**: base y = 90 in the ring, on the apron or on the announce table, otherwise 0.

> **VPG implementation (`DIVES-AND-PINS-SPEC` `DV-D1..DV-D11`):** Standing hits force heavy `45` (`12626`/`12627`), blocking guards duck into `76` step `3` (`12105`), dazed targets keep the `104` roll window, lying hits play state `99` (`12106`/`12107`/`12108`) deferred to landing alongside `A+1`/`A+3`/`A+4` outcomes (`diveOutcomes.ts`), in-ring `endsInPin` dives steer and glide (`6` updates, up to `180°`) into `68/69` (`12267 → 12268/12269`) while outside `264` dives never pin (`A+4`), and apron dive `271` (`117`) reverses yaw `180°` with clip-carried drop.

### 7.5 The Dive States

|State|Slots|What|Entry|
|---|---|---|---|
|113|265 / 266 / 267|running dive over or through the ropes at an outside opponent|running in the ring, A held, opponent outside (§4.8)|
|114|268|dive from the ropes to the outside|at the ropes, A, opponent outside|
|115|269|springboard from the ropes onto a lying opponent|at the ropes, D‑pad toward them, A, opponent lying in the ring|
|116|270|attack from the corner on a lying opponent|in a corner, D‑pad toward it, A, opponent lying in the ring|
|117|271|dive from the apron to the floor|on the apron, D‑pad toward the edge, A, opponent outside|
|118|272|running dive off the apron|running on the apron, A, opponent outside|
|119|273 / 274 / 275 / 281|springboard from the apron into the ring|on the apron, D‑pad toward the ring, A, opponent in the ring (standing / down / Special! / on a partner's shoulders)|
|120|278|rebound springboard attack|running in the ring after a rebound, A pressed|
|121|256 / 257|top-rope dive at a standing opponent|perched, release; opponent standing in the ring|
|122|263 / 264|top-rope dive to the outside|opponent outside or on the apron|
|123|261 / 262|top-rope dive at a lying, pinning, pinned or held opponent|opponent down in the ring|
|124 / 125|279 / 280|top-rope dive at an opponent on a partner's shoulders, in the ring / outside|tag matches only|
|192|—|dive off the edge of an outside wall|at an outside wall's edge, A; shares 117 / 118's handler|

---

## 8. Other Movement States [Confirmed]

|State|What|
|---|---|
|2 (turning to face another wrestler)|47 updates, ±90° end turn; the pelvis moves 1.2 m within the animation; back to 1. Approved provisional rule: explicit transitions must supply a left/right turn; no automatic C-Right entry. Files 11795 (−90°) / 11796 (+90°).|
|48 (back to stance)|Approved provisional rule: play documented file 12519 for one update, then return to 1. Fuller recovery selection remains untraced; mark the stand-in `// UNVERIFIED: MOVEMENT §8`.|
|5 (running into each other)|§4.6|
|22 (whipped into a ring post)|§4.6|
|158 / 159 (stepping over / running up to a downed wrestler)|§6.2|
|165 (turn and start a 3-rebound run)|turns toward a side of the ring, avoiding the side within 60° of the opponent's facing, over 6 updates, then runs. Not set by player code; it belongs to the CPU or the director [Inferred]|
|193 (staggered into a cage wall)|from a stagger, against a wall type that the standard arena doesn't have [Inferred: the cage]|

---

## 9. Open Items

Unverified research behavior needs an explicit placeholder and a
`// UNVERIFIED:` comment naming the owning section. See [implementation decisions](IMPLEMENTATION-DECISIONS.md)
for the milestone-by-milestone questions.

- **Sideways walking**: approved away-speed placeholder; the source behavior remains untraced (§3.3).
- **Walking the opponent in a lock-up**: the shared-translation stand-in is implemented (§3.7); the original code and production lock-up setup selectors remain missing.
- **The end of state 5**: approved 45 updates → 1 placeholder; the source's 53/1 choice remains untraced (§4.6).
- The entry to step-over/run-up states, and voluntary control after a whip rebound (§§4.2, 4.5).
- **Over-the-top run bits**: what sets them (§4.7).
- **Which transit animation** plays in each case (§6.2).
- **Apron corner travel**: exact geometry, clips, facing and subsequent input rules (§6.4).
- **State 2 and state 48**: use the approved provisional transitions and file 12519 while fuller source rules remain missing (§8).
- **Incomplete wall/collision data**: individual outside/apron quads, height bands, per-face flags, original minimum-radius states and the +20 overlap case (§§2.6, 5). The complete four rope quads are used in milestone 2; other areas fail explicitly until milestone 9 supplies their geometry.
- **Animation lengths**: use CSV gameplay timing and hold the GLB endpoint for extra updates (MOVE-SYSTEM.md §13.2).
- **Other arenas**: only the standard arena's walls were dumped (§2.6).
- **Two radii and speeds** whose callers weren't identified (§2.4, §3.5).

---

## 10. Data Files

The `nm-*.csv` files are in `data/reference/no-mercy/`. Only `src/data/` may read them. Preserve the research files during the kickoff build; future migration/removal follows HFSM-BLUEPRINT.md §9.

|File|Holds|
|---|---|
|`nm-ring-geometry.csv`|27 summary rows for ring features, wall bounds, types, flags and location bits; incomplete for individual quads|
|`nm-movement.csv`|speeds, radii, ranges and angles, with their conditions|
|`nm-engine-animations.csv`|the 393 engine animations movement, transit and reactions use: length, end code, end turn, travel|
|`animations.json`|the clips themselves, in metres, with root motion in the pelvis|

The catalog lives at `data/animations/animations.json`; its schema is
`data/schemas/animations.schema.json`. The implemented file-number map and numeric
clip loader are described in MOVE-SYSTEM.md §11 and the implementation decisions.
