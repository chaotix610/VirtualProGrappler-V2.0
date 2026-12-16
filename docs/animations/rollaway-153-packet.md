# State 153 roll-away: exit and travel (evidence packet, `MATREC-D8`)

**Status:** evidence for [ROLLAWAY-153-SPEC](../combat/ROLLAWAY-153-SPEC.md)
(decisions `RA-D1..RA-D14`, awaiting approval). Headless Blender 5.0.1, numpy
and Pillow. Nothing under `src/`, `tests/`, `data/` or `assets/` changed.

The questions:

- What do the ten roll-family clips (`12135–12140`, kinds 1–4
  `12204/12218/12229/12243`) show?
- Does any of the 5,789 animation GLBs chain out of a roll, so that the
  38–55 cm exit snap measured by
  [continuity-and-mat-gaps §4.3](continuity-and-mat-gaps-packet.md) goes away?
- How far does a roll travel per update? `12135/12137` carry authored root
  travel; the cycles `12139/12140` are pinned and need code-driven travel.
- Where does a roll fit in the ring and on the floor? What about the ropes,
  posts, apron edge, steps, barricade and skirt?
- What did No Mercy use 153 for?

## Artifacts

| Path | Contents |
|---|---|
| [`rollaway-153-packet/analysis.json`](rollaway-153-packet/analysis.json) | Every number below: `facts` (CSV rows, `+0x94` bits, source anchors), `scan`, `measure` (identities, motion, rates, seams, chains, travel models, ring space, roll-out sweep, scenarios), `blender_study` (BVH per update, clip floor) and `sheets` |
| [`screenshots/roll_family.jpg`](rollaway-153-packet/screenshots/roll_family.jpg) | The 12 clips: 5 samples along the body axis plus a top view of every sample |
| [`screenshots/exit_chains.jpg`](rollaway-153-packet/screenshots/exit_chains.jpg) | 13 in-ring chains, per engine update (entry, cycle, exit, get-up) |
| [`screenshots/rollout_chains.jpg`](rollaway-153-packet/screenshots/rollout_chains.jpg) | 3 roll-outs under the bottom rope (side view: travel and the 0.9 m drop) |
| [`screenshots/seams.jpg`](rollaway-153-packet/screenshots/seams.jpg) | 11 handoffs, as-is against turn + pelvis rebase (axis and top views) |
| [`screenshots/arena_clearance.jpg`](rollaway-153-packet/screenshots/arena_clearance.jpg) | 12 placements A–L against `ring-standard.glb`, the floor walls and posts |
| [`rollaway-153-packet/scripts/`](rollaway-153-packet/scripts/) | `run_all.sh`, `facts.py`, `scan.py`, `measure.py`, `blender_study.py`, `build_sheet.py`, `build_outputs.py`, `ra_common.py` |

### Regenerating

```sh
docs/animations/rollaway-153-packet/scripts/run_all.sh [work_dir]   # about 2 min; needs /opt/blender/blender 5.0.1
```

`run_all.sh` writes only `analysis.json` and `screenshots/*.jpg`. Intermediate
files go to `work_dir` (a temporary folder, removed afterwards, when none is
given). Blender runs `-b --factory-startup`, saves no `.blend` and imports no
repository module. The Python stages set `sys.dont_write_bytecode`, and the
script removes any `__pycache__` folder that a run creates. Two consecutive
runs produce byte-identical outputs.

## Method

- **Clips.** Joints come from each GLB's embedded animation, decoded with
  the rig packet's `rig_tools.py` (19 joints, engine metres, +Y up, clips
  face +Z). Meshes are each GLB's own 698-vertex reference skin at every
  sample.
- **Scan.** All 5,789 GLBs, joints only (`scan.py`):
  - name hits;
  - a lying-roll classifier: pelvis below 0.35 m on ≥ 60 % of samples, and
    the chest normal turning ≥ 150° about the body axis;
  - sample-identical duplicates;
  - the nearest first sample (exits) and last sample (entries) to every
    family clip, with the yaw searched in 2° steps and the pelvis XZ
    rebased.
- **Seams.** A seam is the mean / max distance over the 19 joints between
  the outgoing clip's last drawn sample and the incoming clip's first
  sample.
  - *As-is* is what `Recovery.finish → play` draws today.
  - *Turned* adds the best yaw about the pelvis plus `Body.rebasePelvis`.
- **Engine replay.** `measure.py`'s `Playback` replays Recovery per update:
  - `rootMotion` phases move `Body.position` by the pelvis XZ delta and draw
    `localJoints()`;
  - a new phase starts at the current position;
  - the proposed `turn`, `rebase`, `travel` and `reverse` fields
    ([spec](../combat/ROLLAWAY-153-SPEC.md#integration-contract)) apply at
    phase starts;
  - the lying wall push is `wallSphere(…, 0)` against the rope walls (ring),
    or the combat floor walls and posts (floor).
- **Blender 5.0.1** (`blender_study.py`). Ring props are `ring-standard.glb`
  after the B2 match wrapper (as in the apron-grapple packet). Floor
  obstacles are 4 cm slabs on the combat floor walls: skirt 0.90 m, steps
  0.60 m, barricade and announce table 1.00 m. Per update the study records:
  - `BVHTree.overlap` of the body against each prop group;
  - `find_nearest` distances;
  - penetration into the platform volume and below the floor.

  Workbench tiles are 240 px, orthographic.

## 1. Source facts (`analysis.json → facts`)

| Fact | Source | Status |
|---|---|---|
| 153 "rolling sideways on the mat": handler `0x8011f590`, role self, `entered_from` **`49 (+0x94&1)`**, `leaves_to` —, `accepts_input` —, timing **"anim 15–23"** | `nm-player-states.csv` row 155 | Confirmed row |
| 49 lists "79 getting up, 153 rolling" in `leaves_to`; "stick tilted holds the count at 0" | `nm-player-states.csv` | Confirmed |
| **Only the Pinfall result writes `+0x94\|=1`**: "loser `+0x94\|=1`, winner `\|=4`; match-over `0x8016B599\|=0x40`". The other results write 8, 0x10–0x1000 | `nm-match-results.csv` (20 `+0x94` rows) | Confirmed |
| Slot 235 (automatic winner taunts) reads **`+0x94&4` (winner)** and the match-over flag | `nm-slot-map.csv` row 236 | Confirmed |
| 154/155 "rolling under the ropes" (handler `0x8011fde8`), entered_from — | `nm-player-states.csv` | Data |
| `12135–12140`: 15/15/15/15/23/23 updates, end code 0 (→ 48 stance), `travel_x` 49 / 0 / 51 / 0 / 0 / 0 (cm). `12139/12140` have no authored travel | `nm-engine-animations.csv` | Confirmed |
| Kinds 1–4 `12204/12218/12229/12243`: 18/15/22/15 updates, end codes **20/44/21/45** (→ 49 lying), all `used_by` "153 rolling on the mat" | `nm-engine-animations.csv` | Confirmed |
| `12141/12142`: **no** engine-animation row, no catalog name (`unidentified/unnamed/unnamed-1214x.glb`) | CSV + catalog | — |
| Standing rolls under the ropes `11852–11857`, `13018/13019` (end code 1, stance); `nm-movement` "roll out under the ropes" 11852 / 13019 = 2.45 / 1.84 m | `nm-engine-animations.csv`, `nm-movement.csv` | Confirmed |

**Reading.** 153 is entered only from 49, and only when bit 1 of `+0x94` is
set. Only the pinfall loser gets that bit (**Inferred**). So No Mercy's 153 is
the **pinned loser's post-match roll on the mat**, the counterpart of the
winner's slot-235 taunt. It is not a gameplay roll-away. No table ties 153 to
a D-pad input, the get-up timer or an opponent's position. The ten clips'
lengths (15, 18, 22, 23) all fall inside "anim 15–23". **Any player-driven
roll-away is VPG design.**

## 2. The roll family and the 5,789-GLB scan

![Roll family](rollaway-153-packet/screenshots/roll_family.jpg)

| Clip | Samples / updates | Posture first → mid → last | Roll about the body axis | Pelvis travel (clip X) | Deepest vertex below the mat |
|---|---|---|---:|---|---:|
| `12135` one way | 15 / 15 | face up → on side → face down | −163° | **−0.49 m authored** (CSV 49) | 6.8 cm |
| `12136` one way, other side (= `12138`) | 15 / 15 | face down throughout ("gather") | 1° | 0 | 5.7 cm |
| `12137` other way | 15 / 15 | face up → on side → face down | +170° | **+0.51 m authored** (CSV 51) | 7.8 cm |
| `12139` rolling on, one way | 23 / 23 | face down → face up → face down | −346° | **0 (pinned)**; no-slip +1.16 m | 17.7 cm |
| `12140` rolling on, other way | 23 / 23 | face down → face up → face down | +343° | **0 (pinned)**; no-slip −1.09 m | 13.1 cm |
| `12204` kind 1 | 19 / 18 | sitting → face up (lies back) | 0° | 0.13 m along the axis | 6.0 cm |
| `12218` kind 2 | 15 / 15 | sitting idle (= `12202` within 0.3 cm) | 2° | 0 | 6.8 cm |
| `12229` kind 3 | 23 / 22 | all fours → face down (lies flat) | 11° | 0.10 m along the axis | 7.1 cm |
| `12243` kind 4 | 15 / 15 | all-fours idle (= `12227` within 0.4 cm) | 0° | 0 | 1.7 cm |
| `12141` unnamed | 45 / 44 (stand-in) | face down → face up, **rolls off the mat** | −531° | +1.88 m, pelvis drops 0.94 m from sample 28 | 96.9 cm (the drop) |
| `12142` unnamed | 45 / 44 (stand-in) | face down → face up, **rolls off the mat** | +524° | −1.96 m, pelvis drops 0.93 m from sample 28 | 99.3 cm (the drop) |

- **Scan** (`analysis.json → scan`):
  - 5,789 GLBs decoded, 0 failures.
  - 265 name hits for `roll|lying|on the mat|mat`.
  - **81 lying rolls.** Besides the family they are:
    - pinning roll-overs (`12260`, `12280`, `12359–12373`);
    - hit-while-lying reactions (`12107/12108`, 1.5–1.6 m lateral);
    - submission targets;
    - two over-the-top-rope falls;
    - 56 unnamed files, which include `12141/12142`.
  - Only `12136 = 12138` is a duplicate.
- **No other clip chains out of a roll.** The nearest non-family first
  samples to every roll end are rear-naked-choke target poses
  (`15988–15994`, 7.8–9.1 cm). Those are submission receivers, not exits.
- **Standing rope rolls.** `11852–11857`, `13018/13019` all start upright,
  91–100 cm mean from the roll ends (`measure.seams.rope_rolls_from_stance`).
  They are the ring transits that `SLIDE_IN` already uses (`11853`), not
  153 exits.
- **`12141/12142` are roll-outs under the ropes.**
  - About 1.5 rolls with the same body orientation as the cycles. Each
    starts 2–5 cm from a cycle end without a turn (`12136 → 12142`
    3.5/9.9 cm, `12139 → 12141` 4.0/13.9 cm).
  - The pelvis leaves the mat after 1.03–1.06 m (`12141`) or 1.16–1.20 m
    (`12142`) of travel.
  - They land face up 0.93–0.94 m lower. Turned 180° and rebased onto the
    floor, the landing is **2.9–3.6 cm** from `12877` (code 20) and
    **3.7–4.6 cm** from `12153`.

## 3. What kinds 1–4 show (`measure.seams.kinds`)

Kinds 1–4 **are not rolls and not exits**. They are posture bridges and idles
for the two non-flat lying postures, each ending in its own CSV end-code pose:

| Kind | Clip | Start | End = code pose | End → roll entry | End → get-up start |
|---|---|---|---|---|---|
| 1 | `12204` | sitting (`12202` 1.3 cm) | face up, code 20 (`12877` 2.1 cm) | `12135` 3.9/14.1, `12137` 2.9/7.2 | `12153` 2.2/6.3 |
| 2 | `12218` | sitting idle (loop wrap 4.9 cm) | code 44 (`12202` 0.3 cm) | — | `12220` 1.2/1.7 |
| 3 | `12229` | all fours (`12227` 1.7 cm) | face down, code 21 (`12878` 1.6 cm) | `12136` 2.5/6.7 | `12158` 2.5/6.1 |
| 4 | `12243` | all-fours idle (wrap 2.4 cm) | code 45 (`12227` 0.4 cm) | — | `12245` 2.0/3.0 |

Together with the rolls, this reads as one handler covering every lying
posture:

- **flat:** roll (`12135–12140`);
- **sitting / all fours:** settle flat (kinds 1 and 3) or hold (kinds 2 and
  4).

The handler's sequencing is untraced ("multi_step not detected").

## 4. Seams (`measure.seams`, `measure.lying_entry`)

![Seams](rollaway-153-packet/screenshots/seams.jpg)

**Entries.** These are lying poses → entry clip, drawn as-is (no turn needed;
the best turn changes ≤ 1.1 cm):

- canonical face-up `12520` → `12135` 6.5/17.8 cm, → `12137` 4.3/12.4 cm;
- face-down `12521` → `12136` 5.2/11.8 cm.

Over the 11 face-up code poses (`12877+`), the median entry is **22.7 cm**
(min 5.0, max 31.1). That is the same kind of pose pop that 79's
`12153/12158` entry already has from those poses.

**Links: entry → cycle.** The entries end head −Z and the cycles start head
+Z. As-is the seams are ~98 cm, so a **180° turn + pelvis rebase** is
required:

| Link | As-is | Turned + rebased | Roll continues? |
|---|---:|---:|---|
| `12135 → 12139` | 97.8 / 160.4 | **4.3 / 13.5** (−180°) | **yes**: same intrinsic roll sense (−163°, −346°), and travel stays −X world |
| `12135 → 12140` | 98.4 / 164.9 | 2.9 / 7.3 (179°) | **no**: after the turn `12140` rolls back (+X world) |
| `12137 → 12140` | 98.0 / 159.4 | **4.3 / 9.3** (179°) | **yes** (+X world) |
| `12137 → 12139` | 97.5 / 155.3 | 3.4 / 11.4 | no |
| `12136 → 12139` / `→ 12140` | 3.5 / 14.9, 3.5 / 9.9 | no turn | yes: +X / −X world |
| `12139 → 12139` (repeat) | 4.1 / 13.9 | — | yes |
| `12139 → 12141`, `12140 → 12142` | 4.8 / 12.3, 5.6 / 12.3 | 4.0 / 13.9, 5.1 / 12.2 | yes (roll-out) |

**Correction to MATREC-D8.** The old pairing was "right `12135 → 12140`, left
`12137 → 12139`". That pairing goes by pose distance alone. By roll sense and
travel direction, the pairing is **`12135 → 12139`** and **`12137 → 12140`**
(each with a −180° / +179° turn). The pose cost is 1–1.5 cm more.

**Exits from a cycle end** (`12139` shown; `12140` within 1 cm):

| Exit | As-is | Notes |
|---|---:|---|
| `12139 → 12158` (79 face-down phase 1) | **19.8 / 75.6** | today's MATREC-D8 snap: the arms jump 75 cm |
| `12139 → 12245` (79 all-fours phase 1) | 29.0 / 47.0 | |
| `12139 → 12521` (49, code 47) | 18.3 / 76.2 | `fitLyingPose` picks `12521` for every roll end: 17.5–19.1 / 74.9–77.5 cm |
| `12139 → 12878` (49, code 21) | 20.1 / 76.7 | |
| **`12139 → 12136` reversed** (its last sample) | **2.2 / 6.8** | `12140` end: 2.9 / 8.9; `12135` end turned −180°: 2.6 / 8.4; `12137` end: 2.9 / 8.7 |
| reversed `12136` end (= its sample 0) → `12158` | **2.3 / 5.2** | → `12878` 1.3 / 2.5; → `12521` 5.2 / 11.8 |

**The fix for the exit snap is the gather `12136` played backwards.** The roll
ends; the wrestler un-gathers into the flat face-down pose; then the existing
face-down get-up `12158 → 12157` plays. Every handoff stays ≤ 4.3 cm mean
(≤ 14.9 cm max), apart from the existing `12158 → 12157` seam (10.1/12.4 cm).
It costs 15 updates. No other GLB offers a better exit.

## 5. Lateral travel (`measure.roll_rates`, `measure.travel_model_comparison`)

- **Authored rate.** `12135` travels 0.49 m over 163°; `12137` travels
  0.51 m over 170°. The roll-outs' pre-drop revolution covers 0.96 / 1.11 m.
  **Mean 1.057 m per 360°.** A torso of circumference ≈ 1.33 m (the
  measured section perimeter) rolling on a ~0.20 m-high centre
  (2πh ≈ 1.2 m) gives the same order.
- **Pinned cycles.** `12139/12140` have zero root travel in both the GLB and
  the CSV. The engine must drive the travel. Four models were measured by the
  torso's contact slide: the mean displacement of the lowest 2 cm of torso
  skin per update, where 0 means a roll without slipping. Authored
  `12135/12137` slide 1.49/1.12 cm per update.

| Model (`12139` / `12140`) | Cycle travel | Torso slide, mean / max per update |
|---|---:|---|
| **calibrated**: 1.057 m/360° × each sample's roll increment | **+1.015 / −1.005 m** | **1.50 / 5.68**, 1.45 / 3.69 cm |
| uniform: same total, 4.6 cm every update | +1.015 / −1.005 m | 1.94 / 6.94, 1.35 / 4.03 cm |
| no-slip: exactly cancel the slide | +1.159 / −1.092 m | 0 by construction (jittery: 0.1–11.6 cm per update) |
| none (today) | 0 | 5.27 / 11.55, 4.97 / 8.60 cm |

Calibrated per-update travel, in cm along clip +X, for updates 1–23 (the
23rd adds 0):

- `12139`: 5.03, 5.03, 5.01, 5.17, 5.09, 5.13, 5.64, 5.57, 5.59, 5.60, 6.43,
  6.58, 6.18, 5.87, 4.89, 5.18, 2.38, 2.32, 2.20, 2.24, 2.15, 2.16, 0
- `12140`: −4.52, −4.63, −4.73, −4.76, −4.30, −4.77, −4.45, −4.19, −3.97,
  −3.85, −4.61, −4.69, −6.27, −6.16, −6.18, −6.07, −4.55, −4.70, −3.24,
  −3.27, −3.37, −3.25, 0

## 6. Floor contact and penetration (`blender_study.clip_floor`)

Deepest skin vertex below the mat in each clip's own frame (mat at 0):

| Clips | cm |
|---|---|
| entries `12135/12136/12137` | 6.8 / 5.7 / 7.8 |
| cycles `12139` / `12140` | **17.7** / 13.1 (a hand / shoulder sweeps through the mat at mid-roll) |
| kinds 1–4 `12204/12218/12229/12243` | 6.0 / 6.8 / 7.1 / 1.7 |
| static lying `12877/12878/12521` (baseline) | 4.7 / 4.3 / 4.0 |
| get-ups `12158/12153/12245/12157` | 9.5 / 13.1 / 5.8 / 0.7 |

The cycles go 9–13 cm deeper than the lying baseline. This is authored: the
pelvis stays 0.16–0.22 m high, and travel does not change it. It is the same
order as the get-ups already in play (`12153` 13.1 cm, `12158` 9.5 cm).

## 7. Arena clearance

![Arena clearance](rollaway-153-packet/screenshots/arena_clearance.jpg)

### 7.1 Space each plan needs (`measure.ring_space`)

The needed distance runs from the pelvis to the wall the roll heads at (body
axis parallel to the wall). It is the plan's lateral travel plus the lying
wall-sphere lead (radius 0.71–0.72 m; minimum radius 0 in 49/153).

| Plan (§8) | Pelvis lateral travel | Needed pelvis-to-wall ahead | Sphere lead (needed − travel) |
|---|---:|---:|---:|
| R1-rev / S1-rev (full roll, own right) | 1.525 m | **2.37 m** | 0.84 m |
| L1-rev (full roll, own left) | 1.495 m | **2.25 m** | 0.76 m |
| D1-rev / F1-rev (face down, `12139`, +X) | 1.035 m | **1.88 m** | 0.84 m |
| D1L-rev (face down, `12140`, −X) | 0.985 m | **1.74 m** | 0.76 m |
| R0-rev (half roll, right) | 0.51 m | **1.36 m** | 0.85 m |
| L0-rev (half roll, left) | 0.49 m | **1.25 m** | 0.76 m |
| direct-exit R1 / L1 / D1 / R0 (MATREC-D8 style) | same | 2.31 / 2.25 / 1.82 / 1.30 m | |

The ring's rope square is ±2.30 m. **A full roll does not fit from dead
centre toward a rope**: scenario A pushes 6.9 cm. It only fits along a
diagonal, where the ray to the ropes is up to 3.25 m. Half rolls fit from
≥ 1.25–1.36 m.

What happens when the space is short: the wall push takes the travel back
and the body **rolls in place**. Simulated with the wall push on:

| Start gap from the rope | R1-rev push (travel lost) | R0-rev | D1-rev |
|---|---:|---:|---:|
| 0.80 m | 156.9 cm | 55.5 cm | 107.9 cm |
| 1.20 m | 116.9 cm | 15.5 cm | 67.9 cm |
| 1.60 m | 76.9 cm | 0 | 27.9 cm |

Resting lying poses settle 0.62–0.83 m (pelvis) from a rope; sitting
`12202` settles 0.04–0.41 m.

### 7.2 Placements A–L (`measure.scenarios` + `blender_study.scenarios`)

| | Placement | Push (wall) | BVH overlaps beyond the mat (updates) | Platform penetration |
|---|---|---:|---|---:|
| A | ring centre, R1-rev at the +Z rope | 6.9 cm | none (ropes 27.4 cm away) | 17.7 cm (cycle dip) |
| B | resting at the +Z rope, R1-rev at it | **164.2 cm** | none | 17.7 |
| C | resting at the +Z rope, R1-rev away | 0 | none | 17.7 |
| D | 1.30 m from the rope, R0-rev at it | 5.5 cm | none | 9.5 |
| E | corner, 0.80 m from both ropes, R1-rev | 156.9 cm | **ropes and bottom rope, 8 each** (the body reaches the corner ropes) | 17.7 |
| F | roll-out (transit), face down resting at the ropes, `12136 → 12142` | — | ropes 11, skirt 12 | 16.9; lands 3.57 m |
| G | roll-out, face up 1.20 m from the ropes, `12135 → 12141` | — | ropes 14, skirt 13 | **35.4**; lands 3.47 m |
| H | roll-out 1.60 m along side 0 (toward the c0 steps) | — | ropes 15, skirt 12, **turnbuckles 3, steps 4** | 16.9 |
| I | floor, 0.80 m from the skirt, R1-rev at it | 156.9 cm | none (stops 10.3 cm short) | — |
| J | floor, beside the c0 steps, R1-rev at them | 157.1 cm | none (28.5 cm from the steps, 23.5 cm from the barricade) | — |
| K | floor, 0.80 m from the barricade, R1-rev at it | 156.9 cm | none (10.3 cm short) | — |
| L | apron, lying along side 0, R0-rev outward | — (no apron wall) | **skirt 34** | ends at 3.13 m, beyond the apron edge 2.95 m: hovers |

- **Ring and floor.** The lying wall push keeps a roll clear of the ropes,
  skirt, steps and barricade: 10–29 cm visual margin in I–K.
- **The cost.** A blocked roll silently becomes a roll in place, a
  1–1.6 m skate. A look-ahead must choose a shorter plan or refuse.
- **Corners.** The side rope is not in the roll's direction of travel, and
  the body can still clip it (E).
- **The apron has no wall for a lying body.** A roll there leaves the
  0.60 m-wide apron.

### 7.3 Roll-outs (`measure.rollout_sweep`, `measure.rollout_geometry`)

![Roll-out chains](rollaway-153-packet/screenshots/rollout_chains.jpg)

Start sweep toward the +Z ropes. The visual platform edge is at 2.80 m; the
bottom rope's underside is 0.38 m above the canvas.

| Plan | Start gap (pelvis → rope) | Pelvis at the drop − edge | Hover updates | Penetration after the drop | Bottom rope overlap | Lands (pelvis) |
|---|---:|---:|---:|---:|---:|---:|
| Dout (`12136 → 12142`) | 0.50 m | +0.20 | 2 | 14.8 cm | 35.8 cm (8 upd.) | 3.76 m |
| Dout | **0.60–0.70 m** | **+0.10 – 0.00** | **0** | **14.8 cm** | 27.5–23.1 cm (8–11) | 3.66–3.56 m |
| Dout | 0.90 m | −0.20 | 0 | 32.4 cm | 18.3 cm | 3.36 m |
| Rout (`12135 → 12141`) | 0.80 m | +0.25 | 6 | 8.5 cm | 18.7 cm | 3.87 m |
| Rout | **1.00–1.10 m** | **±0.05** | **0** | 15.4–25.4 cm | 19.8–26.5 cm | 3.67–3.57 m |
| Rout | 1.20 m | −0.15 | 0 | 35.4 cm | 22.3 cm | 3.47 m |

- **Where the roll-out matches the edge.** The face-down roll-out drops
  exactly at the edge when the pelvis starts **0.60–0.70 m** from the rope.
  That is where a face-down body already rests against the ropes (rest gap
  0.693 m).
- **Bottom rope.** Every start that drops near the edge crosses the
  bottom-rope plane by 17–36 cm: the clips roll taller than VPG's 0.38 m
  gap.
- **Lateral band** (`rollout_sweep.lateral`), side 0 at the edge-matched
  start:
  - face down: body clear of the c0 steps and posts for pelvis offsets
    **−1.6 … +1.4 m** along the side;
  - face up: **−1.8 … +1.2 m**.
  - Toward the stepped corner the landing enters the steps outline from
    +1.6 m. Toward the other post the body touches the post from −1.8 m.

## 8. Chains (`measure.chains`; engine replay at the ring centre, no walls)

![Exit chains](rollaway-153-packet/screenshots/exit_chains.jpg)

| Plan | Phases | Updates | Handoffs (mean / max cm) | Pelvis travel (lateral, along the axis) |
|---|---|---:|---|---|
| **R1-rev** face up, roll own right | `12135 → 12139 (turn 180°, rebase, travel) → 12136 rev (rebase) → 12158 (rebase) → 12157` | 91 | 4.3/13.5, 2.2/6.8, 2.3/5.2, 10.1/12.4 | −1.525, +0.40 m |
| **L1-rev** face up, roll own left | `12137 → 12140 (turn 180°) → 12136 rev → 12158 → 12157` | 91 | 4.3/9.0, 2.9/8.9, 2.3/5.2, 10.1/12.4 | +1.495, +0.40 |
| **D1-rev** face down, +X | `12136 → 12139 (travel) → 12136 rev → 12158 → 12157` | 91 | 3.5/14.9, 2.2/6.8, 2.3/5.2, 10.1/12.4 | +1.035, −0.40 |
| **D1L-rev** face down, −X | `12136 → 12140 (travel) → 12136 rev → 12158 → 12157` | 91 | 3.5/9.9, 2.9/8.9, 2.3/5.2, 10.1/12.4 | −0.985, −0.40 |
| **R0-rev** half roll right | `12135 → 12136 rev (turn 180°) → 12158 → 12157` | 68 | 2.6/8.4, 2.3/5.2, 10.1/12.4 | −0.51, +0.40 |
| **L0-rev** half roll left | `12137 → 12136 rev (turn 180°) → 12158 → 12157` | 68 | 2.9/8.7, 2.3/5.2, 10.1/12.4 | +0.49, +0.40 |
| **S1-rev** sitting | `12204 → 12135 (rebase) → 12139 → 12136 rev → 12158 → 12157` | 109 | 4.1/14.7, 4.3/13.5, 2.2/6.8, 2.3/5.2, 10.1/12.4 | −1.525, +0.27 |
| **F1-rev** all fours | `12229 → 12136 (rebase) → 12139 → 12136 rev → 12158 → 12157` | 113 | 2.5/6.7, 3.5/14.9, 2.2/6.8, 2.3/5.2, 10.1/12.4 | +1.035, −0.30 |
| R1 / L1 / D1 (direct exit) | cycle → `12158` | 76 | … **19.8–19.9 / 75.6–76.7** at the exit | as above |
| R0 (direct exit) | `12135 → 12158` | 53 | **20.5 / 76.8** | −0.51 |
| R1-lie (exit to 49) | cycle → `12521` | 67 | **18.3 / 76.2** | −1.505 |
| R1-out / Dout / Rout | … → `12141`/`12142` → `12877` on the floor | 111 / 88 / 88 | 4.0/13.9 or 3.5/9.9, then 3.6/8.6 or 2.9/5.6 | −3.39 / −1.96 / −2.37, drop −0.91 |

For comparison, today's 79 from a face-down pose is `12158 → 12157`, 38
updates. A full roll-away adds 53 updates (1.8 s) and a half roll adds 30.

## 9. What this settles for `MATREC-D8`

| MATREC-D8 said | Evidence now |
|---|---|
| right `12135 → 12140`, left `12137 → 12139` | **`12135 → 12139`, `12137 → 12140`**, each turned 180° + rebased (§4). The old pairing rolls back the way it came |
| block a roll unless the pelvis is ≥ 1.21–1.30 m from the rope | that holds for the **half** roll only (1.25–1.36 m); a full roll needs 2.25–2.37 m and a face-down roll 1.74–1.88 m (§7.1) |
| exit to 79 through `12245` (55 cm) or to 49 (≥ 38 cm) | **exit through `12136` reversed → `12158 → 12157`**: every handoff ≤ 4.3 cm mean / 8.9 cm max at the exit (§4). No other GLB chains out |
| `12139/12140` travel unresolved | calibrated code-driven travel, 1.015 / 1.005 m per cycle, as a per-update table (§5) |
| (not covered) | `12141/12142` are roll-outs under the ropes; they fit face down at the ropes within a ±1.4 m band (§7.3) |
| (not covered) | No Mercy's 153 is the pinfall loser's post-match roll (`+0x94&1`), Inferred (§1) |

## 10. Validation and limits

- **Reproducibility.** `run_all.sh` ran twice from the repository root.
  Both runs exited 0, wrote byte-identical `analysis.json` and screenshots,
  and left no `__pycache__` or temporary files. `git status` shows only this
  packet and the spec.
- **Identity.** The identity and timing of `12141/12142` are **UNVERIFIED**:
  no CSV row; the 44-update length is the GLB's played length.
- **Travel.** The travel model is VPG design calibrated on authored clips,
  not a traced engine routine.
- **Geometry.** Ring geometry is `ring-standard.glb` (shared by `raw_is_war`,
  `royal_rumble` and `monday_nitro`). The floor obstacles are the combat
  walls, not their visual meshes.
- **Wall push.** The `Playback` wall push replicates
  `Locomotion.physics` for lying bodies. It is not the TypeScript code
  itself.
