# Handling states packet (58/59, 60/61, 89/90)

Reviewed **2026-12-14** with Blender 5.0.1 (headless, `--factory-startup`, nothing saved). This packet gives the
evidence for the three remaining **Engaged.Handling** pairs, which `positionPairs.ts` still defines as gaps:

| States | Gap name today | Meaning in the source table |
|---|---|---|
| `58/59` | "carry playback" | pull a stuck opponent out of the corner (from 1: R, opponent in the corner, distance < 120) |
| `60/61` | "untraced corner pair" | untraced. HFSM-BLUEPRINT says C-Left on a cornered opponent, but the state-1 export row says "L held → 107/60/64" |
| `89/90` | "lock-up carry playback" | carry to the ropes or a corner (from 81 when the record has flag `0x0800 to_the_ropes` / `0x1000 to_a_corner`) |

It continues Package J §5.2 ([apron-lockup-m9-packet.md](apron-lockup-m9-packet.md#52-handling-states-5859-6061-and-8990-inventory)),
which recorded the candidates and deferred all three. The decisions drawn from this packet are in
[HANDLING-STATES-SPEC.md](../combat/HANDLING-STATES-SPEC.md). No `src/`, test, data, catalog or schema file changed.

```sh
docs/animations/handling-states-packet/scripts/run_all.sh [work_dir]
```

The run takes about 16 s and needs Python ≥ 3.11 with numpy and Pillow, plus `/opt/blender/blender`. It writes
only the files below; the two sheets are byte-identical between runs.

| Output | Content |
|---|---|
| [analysis.json](handling-states-packet/analysis.json) | The full `0x0800/0x1000` inventory (records, masters, families, 58 slot assignments, wrestlers, reversals, timing rows), carry phase measurements, the 5,789-GLB scan summary and the corner study |
| [proposed-catalog-manifest.json](handling-states-packet/proposed-catalog-manifest.json) | Catalog entries and file-map rows for the three uncatalogued finishes, the fitted receiver placements for the loops and finishes, and the finishes' timing stand-ins (not applied; HS-D5, HS-D9, HS-D10) |
| [carry_chains.jpg](handling-states-packet/screenshots/carry_chains.jpg) | Lift → loop → finish for Rope Drop Clothesline, Running Knee Strike and Somersault Kick, plus the Oklahoma escape |
| [corner_candidates.jpg](handling-states-packet/screenshots/corner_candidates.jpg) | The four sequential pairs `12066/67 … 12072/73` at their sweep distance (UNVERIFIED), plus `12065` and `12061` alone |

| Script | Job |
|---|---|
| `glb_index.py` | File id, path, catalog and runtime-map entry of every GLB (5,789; no duplicate ids) |
| `facts.py` | Every `0x1800` record, master, family, slot, wrestler, reversal variant, timing row and the playable roster |
| `scan.py` | All 5,789 GLBs: frame 0 against 11 cornered poses and 2 stances, and every other frame against the 12 carry-loop halves |
| `carry.py` | Carry phases, seams, fitted placements, foot-locked speeds, destinations, end codes, reversal swaps and frame-0 followers |
| `corner.py` | 58–61 candidates: start/end poses, ends against the three lock-up loops, the facing-sweep calibration and 48 pair tests |
| `tiles.py`, `build_sheet.py` | Tile poses for the Workbench renderer (reused from the rope-throw packet) and the captioned sheets |
| `build_outputs.py` | Merges everything into `analysis.json` and writes `proposed-catalog-manifest.json` |

Units: distances are cm unless marked m; speeds are cm per update (30 Hz); "half-frames" are the timing CSV's
units (one GLB sample each). Pose distances are mean joint distances after removing the pelvis position, and
"yaw-free" means each pose is first turned to face +Z.

---

## 1. Findings

1. **Twelve records carry `0x1800`, in six families**, and every family is the same three-phase move: a
   **lift** (the main record, played from the front lock-up), a **carry loop** (the continuation record,
   master + 1, `repeat_flag = 1`, zero root travel), and an **arrival finish**. The finishes are always the
   loop's files + 2 / + 3. They are uncatalogued, and no record, master or timing row names them.
2. **Only three records reach the playable roster**:
   - **188 Rope Drop Clothesline**: 6 playable wrestlers.
   - **190 Running Knee Strike**: Bradshaw.
   - **206 Somersault Kick**: Essa Rios.

   That makes 8 of 23 playable wrestlers. For a human player, each of these picks hits the 89/90 gap today
   ("Missing lock-up carry playback": Match interrupted). The CPU never picks them, because
   `certifyLockupSlot` excludes `0x1800`.
3. **Who moves.** In every loop the planted foot slips straight along the actor's facing (direction
   `(−0.04…0.10, 1.0)`), and the receiver's slip matches it. So the engine moves both bodies together along
   the actor's heading. The foot-locked speeds fall in the MOVEMENT walk band (no `runs_there`: 3.7, 4.7) and
   the run band (`runs_there`: 9.0, 9.7, 12.2, 14.95).
4. **Where they stop.** The finishes fix the arrival geometry:
   - **Rope Drop**: the carried wrestler's neck lands on the top rope 58.7 cm ahead of the actor.
   - **Knee Strike**: the neck lands on the ropes 123 cm ahead.
   - **Corner finishes** (Somersault, Sumo): both put the post 2.18 m and 2.23 m ahead of the actor.
5. **Reversals come first.** At the reversal frame t9 the receiver has barely left the mat (rise ≤ 5 cm; t9
   is 29–44 % of the lift).
   - The reversal variants are shared front-grapple reversal records: 47/49 (`13293`, `13295`; used by 14
     master blocks each) and 192/193 (`13461`, `13463`).
   - Those clips start 25–34 cm from the lock-up, and the t9 swap seams are 41.5–68.5 cm.

   A reversed carry is therefore an ordinary front reversal, and it belongs before any carry. The current
   carry hook in `prepareMove` runs **before** the reversal and before resource preflight.
6. **No shared carry-walk exists.** No actor loop pose appears in any clip outside its own family. Only the
   Knee and Somersault receivers' loops resemble generic runs (`11839`, 4.3 cm), because those receivers
   run ahead on their own feet.
7. **58/59 and 60/61 still have no source link.** The candidates `12061–12073` have no timing row, record,
   master, selector or engine-animation row. Two new facts narrow the reading:
   - The state table gives **81/82 (lock-up) as the only setter targets** of 58, 59, 60 and 61.
   - **`12071` ends in the corner back lock-up target `11918` (2.5 cm)** and **`12073` in the corner front
     lock-up target `11914` (2.1 cm)**. These are the two corner lock-up loops the runtime already plays.

   Geometry still cannot pair or place the halves: the facing sweep misses all four calibration pairs by
   9–18 cm.

---

## 2. Source facts and inventory

### 2.1 Records (`nm-move-data.csv`, `nm-master-moves.csv`, `nm-move-timing.csv`)

| Record | Master | Name | Files | Flags | Mask | Base dmg / spirit / pin | t9 | Lift length | Notes |
|---:|---:|---|---|---|---|---|---:|---:|---|
| 158 | 820 | Oklahoma Slam | 13829/13830 | `0x04C51001` | corner | 30 / +7 −10 / 3 | 12 | 42 | runs_there, reversible; **assigned to nobody** |
| 159 | 821 | (continuation) | 13831/13832 | `0x00C53000` | corner | 1 | – | loop 12 | works_on_a_giant |
| 188 | 960 | Rope Drop Clothesline | 13475/13476 | `0x00C40805` | ropes | 15 / +5 −7 / 3, head 3 | 14 | 48 | reversible; **no runs_there**, no works_on_a_giant |
| 189 | 961 | (continuation) | 13477/13478 | `0x00C42804` | ropes | 2 | – | loop 30 | works_on_a_giant |
| 190 | 970 | Running Knee Strike | 13465/13466 | `0x00C70805` | ropes | 15 / +5 −7 / 1, body 1 | 21 | 49 | to_the_far_side, runs_there, reversible |
| 191 | 971 | (continuation, Anvil name "RUN") | 13467/13468 | `0x00C72804` | ropes | 1 | – | loop 18 | |
| 206 | 1070 | Somersault Kick | 13485/13486 | `0x00C73005` | corner | 10 / +5 −7 / 1 | 21 | 53 | to_the_far_side, runs_there, works_on_a_giant, reversible; end code 52 |
| 207 | 1071 | (continuation) | 13487/13488 | `0x00C73004` | corner | 0 | – | loop 18 | |
| 335 | 2020 | Sumo Attack 02 | 14121/14122 | `0x0085300C` | corner | 30 / 0 −5 / 1 | 1 | 23 | runs_there; **not reversible**; no ignores_the_ropes |
| 336 | 2021 | (continuation, receiver "Walk half turned") | 14123/14124 | `0x0085300C` | corner | 3 / 0 −2 | – | loop 15 | |
| 727 | 4360 | Praying Rope Walk | 16847/16848 | `0x00403005` | corner | 20 / +5 −7 / 1, head 1 | 1 | 86 | reversible flag, but its apron slot 150 has no reversal variants; no stops_when; location code 1 |
| 728 | 4361 | (continuation) | 16849/16850 | `0x00403004` | corner | 3 / +2 −2 | – | loop 30 | |

- The knockout and bleed chances are **0** on all twelve records.
- Every lift has end code 0 (→ 48), except Somersault Kick (52 → state 1).
- The loops' `t0_high` values are 12 / 6 / 12 / 6 / 12 / 12, in table order.

### 2.2 Families and reversal variants (family = master block of 10)

| Base master | +1 continuation | +2 / +3 | +4 / +5 | +6 / +7 |
|---:|---|---|---|---|
| 820 / 960 (shared block) | 821 / 961 | rec 47 `13293/13294` "rev 1/2 GG" / rec 48 | rec 49 `13295/13296` "rev 2/2 HH" / rec 50 | rec 51 `13090/13091` "none ok" sentinel / rec 52 |
| 970 / 1070 | 971 / 1071 | rec 192 `13461/13462` "rev 1/2" | rec 193 `13463/13464` "rev 2/2" | – |
| 2020, 4360 | 2021, 4361 | – | – | – |

A front reversal plays slot + 1 + n, with n from `nm-reversal-variants`. For the slot-35 Rope Drop that is
slot 36 → 13293, 37 → 13295 and 38 → 13090 (the no-animation sentinel). For the Knee Strike and Somersault
Kick it is 13461 and 13463.

### 2.3 Every slot assignment (`nm-resolved-movesets.csv`, 64 wrestlers × 4 costumes)

The table lists 58 assignments: 29 stored and 29 continuations, on 27 of 64 reference wrestlers. Each
continuation is allocated from slot 292 upward in ascending source-slot order. All four costumes of a wrestler
agree.

| Record | Wrestler: stored slot → continuation slot |
|---|---|
| 188 Rope Drop (22) | **andre-the-giant 30 → 293**, **big-boss-man 35 → 297**, **buh-buh-ray-dudley 35 → 296**, **cactus-jack 35 → 295**, **d-lo-brown 35 → 298**, **d-von-dudley 35 → 295**, godfather 35 → 297, grand-master-sexay 35 → 296, hardcore-holly 35 → 296, ho 35 → 294, ivory 35 → 296, ken-shamrock 35 → 296, mankind 35 → 295, mick-foley 35 → 295, rikishi 35 → 298, shawn-michaels 35 → 293, steven-richards 35 → 296, test 35 → 295, triple-h 35 → 295, undertaker 35 → 297, val-venis 35 → 295, viscera 35 → 298 |
| 190 Running Knee Strike (2) | **bradshaw 35 → 297**, val-venis 30 → 294 |
| 206 Somersault Kick (2) | **essa-rios 30 → 295**, stephanie-mcmahon 35 → 294 |
| 335 Sumo Attack 02 (2) | earl-hebner 70 → 297 and 72 → 298 (front specials; slot 72 has no traced selector) |
| 727 Praying Rope Walk (1) | mae-young 150 → 318 (apron strong grapple) |
| 158 Oklahoma Slam | nobody |

**Bold** marks the 8 playable wrestlers (`singlesRoster.ts`, 23 entries; AKI Man borrows steve-austin's set,
which has no carry). Every stored slot is a strong front grapple from the lock-up (30 = D-pad Left/Right, 35 =
D-pad Up), except Earl Hebner's front specials and Mae Young's apron slot.

- **Floor:** when the attacker is outside (`+0x82 & 0x3C4`), the slot map's slot 287 replaces any `0x1800`
  pick at "85/93/95 move start". Its record is 2076 (Undertaker: 2075). VPG already does this
  (`strikePreview.ts outsideSlot`, MOVE-SYSTEM §4.4 / FL-D3).
- **Giants:** record 188 lacks `works_on_a_giant`, so against a giant it is replaced by the slot-159 fallback
  before any carry logic (`grapples.ts prepareMove`). Records 190 and 206 work on giants.

### 2.4 State rows (`nm-player-states.csv`)

| State | Handler | Label | Entered from | Static setter targets |
|---:|---|---|---|---|
| 58 | `0x8010e5c8` | pulling an opponent out of the corner (Inferred) | 1 (R, opp in corner, dist < 120) | 81 82 |
| 59 | `0x8010e660` | pulled out of the corner (Inferred) | 58 | 81 82 |
| 60 | `0x8010e6d0` | untraced (Unverified) | – | 81 82 |
| 61 | `0x8010e660` (**same handler as 59**) | untraced (Unverified) | – | 81 82 |
| 85 | `0x800e8f1c` | performing a move | 81, counters | 81 82 **89 90** |
| 89 | `0x80129128` | carrying to a corner / ropes, actor (multi-step) | 81 (record flag 0x800/0x1000) | 81 82 **86** |
| 90 | `0x801297e0` | carried | 82 | 81 82 **85** |

Some of these setter targets bear on the design:
- 85 can set 89/90, which fits a lift that plays as an ordinary move and then hands over to the carry.
- 89 → 86 and 90 → 85 is a role swap during the carry, which fits the Oklahoma escape clip (§3.6).
- In the state-1 row, R held lists `76/56/58/64` and L held lists `107/60/64`. VPG maps R to guard and L to
  grapple block; neither state machine has a route into 58 or 60.

---

## 3. Carries (89/90)

![Carry chains](handling-states-packet/screenshots/carry_chains.jpg)

### 3.1 Phases and seams

The lift is placed with the catalog front-grapple placement `[0, 0, 0.63] m / 180°`. The loop and finish are
placed with the receiver placement fitted to the lift's last sample (§3.2). Seams are pose distances
(actor / receiver).

| Family | Lift vs front lock-up `11905/11906` | Lift → loop | Loop closure | Loop → finish | Finish files |
|---|---|---|---|---|---|
| Rope Drop 188 | 3.3 / 2.2 | 1.2 / 2.3 | 1.0 / 1.4 | 1.0 / 1.3 | 13479/13480 (47 / 61 samples) |
| Knee Strike 190 | 3.5 / 1.4 | 2.5 / 4.9 | 2.9 / 5.0 | 7.5 / 14.5 | 13469/13470 (43 / 43) |
| Somersault 206 | 3.5 / 1.4 | 6.5 / 7.5 | 8.9 / 8.9 | 10.1 / **32.0** (receiver hits the corner) | 13489/13490 (55 / 41) |
| Oklahoma 158 | 8.5 / 16.5 | 1.9 / 1.5 | 1.3 / 0.8 | 2.5 / 5.2 | 13833/13834 (73 / 69) |
| Sumo 335 | 3.3 / 2.5 | 3.6 / 3.3 | 2.0 / 1.8 | 2.7 / 1.7 | 14125/14126 (23 / 25) |
| Praying 727 | 17.9 / 12.2 (apron start) | 1.4 / 1.2 | 1.5 / 1.5 | 8.7 / 1.9 | 16851/16852 (115 / 107) |

- **Root re-base at the lift → loop handoff.** The loop clips start at their own origin. The actor's root
  must continue from the lift's end, which sits away from the lift's origin by:
  - Rope Drop: 25 / 106 cm (x / z).
  - Knee: −30 / −77.
  - Somersault: −4 / −29.
  - Oklahoma: 13 / 108.
  - Sumo: −1 / 82.
  - Praying: −28 / 25.

  The actor's facing changes by ≤ 3.6°.
- **Turn in the lift.** The Knee and Somersault lifts turn the actor −167° and −169° (`to_the_far_side`): the
  pair leaves in the direction opposite to the lock-up facing. The Rope Drop lift turns the actor +26°.
- **Frame-0 followers.** A search over all 5,789 frame-0 poses found exactly this chain:
  - The lift end is followed by the loop (Rope Drop 1.24 / 1.08 cm, the finish being equally close).
  - The loop end is followed by the loop or the finish.
  - The finish ends are followed by nothing family-specific.

### 3.2 Placements

`t` is the receiver's root translation (m) in the actor clip frame, and the yaw is in degrees. The residual
is the fit's mean joint error on the handed-over pose.

| Family | Lift (catalog) | Loop (fitted from the lift end) | Finish fit from the loop end | Carried pelvis, actor frame (x, y, z cm) / relative yaw |
|---|---|---|---|---|
| Rope Drop | `[0, 0, 0.63] / 180` | **`[−0.252, 0, −0.220] / 176.48`** (1.0 cm) | `[−0.255, 0, −0.228] / 176.28` (0.9 cm, 0.2° from the loop) | (−22, 158, −14) / 134°: on the shoulder |
| Knee Strike | same | **`[0.258, 0, −0.584] / −176.26`** (4.9 cm) | `[0.226, 0, −0.617] / 177.04` (4.6 cm, 6.7°) | (−24, 87, 59) / 5°: running 59 cm ahead |
| Somersault | same | **`[−0.022, 0, −1.613] / −170.36`** (7.6 cm) | not measurable (the receiver turns at the corner) | (16, 91, 161) / 10°: running 161 cm ahead |
| Oklahoma | same | `[−0.261, 0, −0.128] / −179.28` (2.6 cm) | `[−0.263, 0, −0.161] / 176.22` (3.3 cm, 4.5°) | (−26, 152, −3) / −165° |
| Sumo | same | `[0.036, 0, 0.884] / 177.06` (2.7 cm) | `[0.073, 0, 0.905] / −178.82` (4.3 cm, 4.1°) | (0, 94, 85) / 174°: pushed, face to face |
| Praying | same | `[0.197, 0, 0.482] / 179.06` (1.1 cm) | `[0.210, 0, 0.465] / −178.52` (2.1 cm, 2.4°) | (48, 92, −20) / −1° |

- The catalog placement is 0.25–2.24 m from the loop fit, so the catalog value is wrong for the loop and
  finish halves.
- For the five families whose finish can be fitted, the finish shares the loop's placement within 0.9–4.6 cm
  and ≤ 6.7°. So a family's loop and finish halves are authored in one pair frame.

### 3.3 Travel: who moves, and how fast

| Family | Actor foot-locked speed | Receiver | Flag | MOVEMENT band |
|---|---:|---:|---|---|
| Rope Drop | **3.7** | 1.44 (carried, legs swing) | no runs_there | walk toward 4.5 (level 0) |
| Praying | 4.7 | 4.98 | no runs_there | walk |
| Sumo | 9.0 | 8.07 | runs_there | run 9.0 / 10.5 / 12.0 / 13.5 |
| Oklahoma | 9.7 | 0 (carried) | runs_there | run |
| Somersault | **12.2** | 12.23 | runs_there | run |
| Knee Strike | **14.95** | 16.05 | runs_there | run (1.45 above level 3) |

The direction is the actor's facing in every family (x ≤ 0.10 of the unit vector). The loop's root travel is
zero (≤ 1 cm), so the engine supplies all of the motion. The carried pose drifts ≤ 6.2 cm over a loop
(Somersault: 18.9).

### 3.4 Destinations (finish start, loop placement, actor frame)

| Family | Contact | Where | Trigger distance (actor pelvis →) |
|---|---|---|---|
| Rope Drop | neck stops at sample 17 | (−14.9, 130.6, **58.7**) cm, 1.306 m high (top rope 1.19 m) | top-rope line **0.59 m** ahead |
| Rope Drop alt `13483/13484` | neck stops at sample 7 | (−42.4, 130.6, **36.1**) | 0.36 m |
| Knee Strike | neck stops at sample 11 | (32.2, 129.2, **123.1**), 1.29 m high | ropes **1.23 m** ahead |
| Somersault | receiver hits the corner | f0 = hit pose `12050` (1.3 cm); back to the post by sample 15 (`12056`, 7.1 cm) with 3.5 cm of movement; post at (17.5, –, **217.0**) | post **2.18 m** ahead |
| Sumo | receiver pushed into the corner | ends stuck code 7 `12056` (1.6 cm) after 83 cm; post at (−20.5, –, 222) | post 2.23 m ahead |
| Oklahoma | neck lowest at sample 5 | (5.8, 99.2, 26.6), 0.99 m | – (slam, no rope or post contact) |

- With the corner put 56.6 cm (the runtime's stuck anchor) behind the receiver at the sample where it has its
  back to the post, both corner finishes put the corner 2.18–2.23 m ahead of the actor.
- The rope finishes stop 0.59 m (carried on the shoulder) and 1.23 m (running ahead) short of the ropes.

### 3.5 Exits (finish end; nearest end-code clip, yaw-free)

| Family | Actor | Receiver |
|---|---|---|
| Rope Drop | `12519` 1.3 cm → code 0 → **48** | lying face up. Nearest lying clip code 24 (`12881`) at **20.9 cm**; the receiver half is 14 samples longer and still moving 17.9 cm over its last 5 → **49** |
| Rope Drop alt | `12519` 1.2 cm → 48 | lying face up, code 38 (`12895`) 2.7 cm → 49 |
| Knee Strike | `12519` 1.0 cm → 48 | lying face up, code 46 (`12520`) 11.3 cm → **49** |
| Somersault | `12519` 2.1 cm → 48 | doubled over `12562` 3.3 cm → code 3 → **51** |
| Sumo | `12519` 1.0 cm → 48 | stuck `12056` 1.6 cm → code 7 → 24 |
| Oklahoma | doubled over `12562` 13.0 cm | lying on side, code 28 (`12885`) 2.1 cm → 49 |
| Praying | `12519` 1.8 cm → 48 | lying face up, code 20 (`12877`) 24.3 cm → 49 |

### 3.6 Alternate clips (loop files + 6 / + 7, and the Oklahoma block)

- **`13483/13484`, Rope Drop near-rope variant.**
  - Seam from the loop: 10.1 / 18.6 cm.
  - Neck contact at sample 7, 36 cm ahead (main finish: sample 17, 59 cm). It is the arrival used when the
    ropes are already close.
  - It ends with a clean lying code 38.
- **`13473/13474`, Knee alternate.** It matches the main finish within 0.8 / 2.3 cm mean; only the
  receiver's end turn differs (−145° vs −52°).
- **`13491/13492`, Oklahoma escape.** It starts on the Oklahoma loop (1.5 / 2.2 cm from the lift and loop
  ends). The carrier ends doubled over (`12562`, 2.7 cm) and the carried wrestler ends in `12519` (2.3 cm):
  an escape from the carry, matching the 89 → 86 / 90 → 85 setter targets. No other family has one.
- `13471/13472` and `13481/13482` sit in the same blocks but are byte-identical chops (`identical-to-known`).

### 3.7 Reversal timing

| Family | t9 / lift | Receiver rise at t9 | Reversal clips (start vs lock-up) | Swap seams at t9 (attacker → reversal receiver / defender → reversal actor) |
|---|---|---:|---|---|
| Rope Drop | 14 / 48 (0.29) | 5.0 cm | 13293/13294 (30.2 / 27.1), 13295/13296 (30.4 / 26.0) | 65.4 / 41.5, 63.9 / 41.8 |
| Knee Strike | 21 / 49 (0.44) | 1.0 cm | 13461/13462, 13463/13464 (25.4 / 33.5) | 68.5 / 57.8 |
| Somersault | 21 / 53 (0.40) | 1.0 cm | same as the Knee | 68.5 / 57.8 |
| Oklahoma | 12 / 42 (0.29) | −3.0 cm | 13293/13295 pair | 65.8 / 41.8, 64.2 / 42.1 |

At t9 every receiver is still on its feet, so a reversed carry never lifts anyone. The reversal records are
not carry-specific:
- Records 47 and 49 are the reversal variants of 14 master blocks each (`nm-master-moves.csv`; the catalog
  names their clips `scoop-piledriver-reversal-…`).
- Records 192 and 193 are shared by the Knee Strike and Somersault Kick blocks.

So the existing front-reversal swap at t9 applies unchanged.

### 3.8 Carry-walk scan (all 5,789 GLBs, every second frame against the 12 loop halves, ≤ 6 cm)

152 clips have some frame within 6 cm of a loop half. Every match for an actor loop half is inside its own
family. The 13 matches outside a family are all receivers running on their own feet:

| Loop half | Outside matches |
|---|---|
| `13468` Knee receiver | runs `11839`, `11840`, `11841`, `17523` (4.31 cm); Somersault halves `13486`, `13488` (5.2 cm) |
| `13488` Somersault receiver | `11980` running up to a wrestler on the mat (4.21 cm); `16552`, `15008`, `15342`, `15343`, `16802`, `11895` (5.3–5.8 cm) |

There is no shared carry-walk clip: each carry needs its own loop.

---

## 4. Corner handling (58/59, 60/61)

![Corner candidates](handling-states-packet/screenshots/corner_candidates.jpg)

### 4.1 Cornered-start scan

74 of 5,789 GLBs start within 8 cm of a cornered pose (`12050/12051`, `12056–12059`, `12063`, `12147–12150`).
Fifteen are uncatalogued:

- `11916`, `12082`, `15592` and `15594` are byte-identical reversals.
- `15535` and `15547` are named by similarity (big chop).
- `13490` is the Somersault finish receiver (§3.4).
- `15685` (121 samples) sits between the Diamond Dust and Dragon Rana targets, so it is a turnbuckle move
  target.
- `12063` is CSV "Animation 12063" (15 updates, end code 8): the code-8 entry.
- That leaves **`12061`, `12065`, `12067`, `12069`, `12071` and `12073`**: cornered receivers with no
  source row. Their actor-looking partners `12066`, `12068`, `12070` and `12072` start in the `12519` stance.

### 4.2 Candidate clips

| Clip | Samples | Start | End | Root travel (x, z) | Turn | End vs the lock-up loops |
|---|---:|---|---|---|---:|---|
| `12066` | 31 | `12519` 1.0 | `12519` 1.4 | −61 / −63 | −0.6° | none (≥ 10.7) |
| `12068` | 31 | `12519` 0.0 | `12519` 1.4 | −22 / −21 | 4.5° | none (≥ 11.2) |
| `12070` | 37 | `12519` 0.0 | `12519` 1.6 | −22 / −21 | 3.4° | none (≥ 10.9) |
| `12072` | 37 | `12519` 0.0 | `12519` 1.5 | +10 / +10 | 2.0° | none (≥ 11.0) |
| `12067` | 31 | code 7 `12056` 0.5 | dazed `12556` 2.1, standing | 0.5 / 17 | −2.4° | none (≥ 15.6) |
| `12069` | 33 | code 8 `12057` 0.0 | dazed `12556` 2.2, standing | 0.5 / −18 | −6.9° | none (≥ 15.3) |
| `12071` | 37 | code 7 `12056` 0.2 | **corner back lock-up target `11918` 2.5** | 0.4 / 15 | **178.4°** | **`11918` 2.5** |
| `12073` | 39 | code 8 `12057` 0.0 | code 7 pose `12056` 2.0 | −0.4 / 16 | **173.5°** | **corner front lock-up target `11914` 2.1** |
| `12065` | 33 | code 8 `12057` 0.0 | lying face up | 2 / −80 | 176.9° | none |
| `12061` | 59 | corner back lock-up target `11918` 3.5 | doubled over `12562` 2.9 | −3 / −187 | 1.2° | none |

This supports the following reading:
- **60/61 turns the stuck opponent round into the other corner lock-up.** `12071` (back to the post) ends in
  the back-hold target loop, and `12073` (facing the post) ends in the front-hold target loop. Both are
  consistent with 60/61's only setter targets, 81/82.
- **58/59 pulls the opponent out.** `12067` and `12069` end standing and dazed, away from the post.
- The actor halves end in the stance (`12519`), 15–19 cm from the lock-up actor loops. If they belong to
  these states, the lock-up entry would have to blend them.

`12065` (thrown down face up) and `12061` (backs out of a back-corner hold, 1.87 m) fit neither reading.

### 4.3 Pairing calibration (negative result)

The facing sweep places the receiver at `t = (0, 0, d)` with its yaw set by its start code (7 → 180°,
8 → 0°). It picks the `d` with the most hand-contact samples whose cores stay 15 cm apart. It was run first on
four pairs with approved placements:

| Control | Approved d | Sweep d (band) | Error |
|---|---:|---|---:|
| Front lock-up `11905/11906` | 0.74 | 0.85 (0.85) | 11 cm |
| Corner front lock-up `11913/11914` | 0.70 | 0.52 (0.52–0.54) | 18 cm |
| Rope Drop lift `13475/13476` | 0.63 | 0.81 (0.81–0.84) | 18 cm |
| Corner whip start `11991/11992` | 0.70 | 0.61 (0.60–0.65) | 9 cm |

None of the four approved distances falls in its band. Two earlier methods also failed calibration:
- Grip consistency found a grip in only one control.
- A rigid-grip least-squares fit scored most pairs 11 of 11, with control errors of 5–91 cm.

Package J's BVH sweep was likewise non-unique. The sequential pairs' sweep distances (`12066/67` 0.33 m,
`12068/69` 0.30, `12070/71` 0.44, `12072/73` 0.44) are therefore drawn as **UNVERIFIED** and used by no
decision. `analysis.json → corner.pairs` holds all 48 tests: 4 actors × 6 receivers × 2 yaws.

### 4.4 Source gaps that block 58/59 and 60/61

1. No record, master, timing row, selector or engine-animation row names any of `12061`, `12065–12073`.
2. The state rows are tagged Inferred (58/59) and Unverified (60/61); none has a timing rule.
3. Pairing and placement are not recoverable from geometry (§4.3).
4. The input is unresolved:
   - 58: the export says R held from state 1, but VPG uses R for guard.
   - 60: the export says L held, but the Blueprint says C-Left.

---

## 5. Runtime as of `4d45596c` (read only)

| Where | What it does now |
|---|---|
| `src/ui/combat/strikePreview.ts:447` | `carry: move.record.flags & 0x1800 ? () => match.pair("carry", actor, 89, receiver, 90, pair) : null` |
| `src/ui/combat/strikePreview.ts:445` | `outsideSlot`: both on the floor and `0x1800` → slot 287 |
| `src/game/combat/grapples.ts:406–445` `prepareMove` | lookup → giant 159/161 → outside slot → **`carry` (returns early)** → `moveResources` → reversal (`reversedMove`) → `moves.prepare(…, 85, 86, …)` |
| `src/game/combat/positionPairs.ts:83–88` | 58/59, 60/61 and 89/90 are `Engaged.Handling` states whose update calls `options.missing` (Match interrupted) |
| `src/ui/combat/matchBootstrap.ts:563` `certifyLockupSlot` | rejects `0x1800` records, so the CPU never picks a carry |
| `src/game/combat/transitions.ts` `inTransition` | no handling state listed |
| `src/game/combat/locomotion.ts:738` `enterPositionalStun` | the corner anchor (`corner − outward × cornerRadii[1]` = 56.6 cm) and the code-7 / code-8 loops `12056/12057` |

---

## 6. Reproduction notes

- `scan.py` loads the back-hold packet's joints-only decoder by file path, because importing it as `scan`
  would import itself.
- `glb_index.py` reads only the GLB JSON chunk.
- Headless Blender ignores `PYTHONDONTWRITEBYTECODE`. `run_all.sh` deletes the `__pycache__` folders it can
  leave in the reused packets' `scripts/` folders.
- The renders reuse `docs/animations/rope-throw-roll-in-packet/scripts/blender_tool.py render` unchanged
  (Workbench, numpy vertex arrays, nothing saved).
