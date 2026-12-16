# Dazed counters (50/51/53) and the state-104 roll-away dodge (evidence packet)

Reviewed **2026-12-16** on top of `bc78bf9d`. Every geometry check and render ran in **Blender 5.0.1** in
background mode (`/opt/blender/blender -b --factory-startup`, nothing saved, Workbench renders). The Blender MCP
socket was not used. A headless survey of all 5,789 animation GLBs and the reference CSVs supplies identities,
timing and joins. Conventions follow the earlier animation packets
([apron-grapple-and-post-crash](apron-grapple-and-post-crash-packet.md),
[back-hold-run-option](back-hold-run-option-packet.md)).

**Rule boundary.** This packet changes no catalog, map, schema, loader, test, runtime, `dist/`, asset or reference
file. No GLB was edited and no `.blend` was saved. The decisions are in
[DAZED-COUNTER-SPEC.md](../combat/DAZED-COUNTER-SPEC.md) and **await user approval**. Nothing is applied.

## Artifacts

| File | Purpose |
| --- | --- |
| [`analysis.json`](dazed-counter-packet/analysis.json) | Everything below: source facts with quoted lines, the 5,789-GLB scan, motion, seams, end turns, the ring and floor wall-push sweeps, the representative set-ups and the Blender BVH results |
| [`start_seams_50_51_53_to_11887.jpg`](dazed-counter-packet/screenshots/start_seams_50_51_53_to_11887.jpg) | Each dazed-family source pose against 11887 frame 0 (front, side and top) |
| [`end_seams_11887_to_48_and_1.jpg`](dazed-counter-packet/screenshots/end_seams_11887_to_48_and_1.jpg) | 11887's last frame against 12519 (state 48) and 11737 (state 1) at the engine end turn, and the shipped state-6 Roll for comparison |
| [`roll_candidates_11887_15320_12105.jpg`](dazed-counter-packet/screenshots/roll_candidates_11887_15320_12105.jpg) | 11887 against the slot-208 Roll 15320 (raw and after a 10° turn), and the 12105 crouch dodge |
| [`roll_away_ring_boundaries.jpg`](dazed-counter-packet/screenshots/roll_away_ring_boundaries.jpg) | Ring set-ups R1–R4 with the runtime wall push: strobes, the largest-push frame and the state-48 stance |
| [`roll_away_floor_boundaries.jpg`](dazed-counter-packet/screenshots/roll_away_floor_boundaries.jpg) | Floor set-ups F1–F3 against the barricade, skirt and steps |
| [`scripts/run_all.sh`](dazed-counter-packet/scripts/run_all.sh) | Regenerates `analysis.json` and the five sheets (about 45 s) |
| `scripts/dc_common.py` | Shared helpers: GLB identity and decoding (rig_tools from the skinned-renderer packet, the back-hold packet's joints-only decoder), pose fits, combat walls rebuilt as `movement.ts` builds them, `wallSphere`/`wallPush` ports, ring/barricade/steps props after the match-scene wrappers |
| `scripts/facts.py` | Reference rows (player states, engine and move timing, slot 208 masters), catalog/file-map identity, 23 spec and 34 code quotes with line numbers |
| `scripts/glb_scan.py` | The exhaustive scan: tokens, first/last pose fits against six reference sets, motion classes, duplicates, nearest library poses |
| `scripts/measure.py` | Motion, floor clearance, start and end seams, the 15320 → 11887 rotation, grab-escape posture fits |
| `scripts/prepare.py` | Ring and floor wall-pass sweeps, the rope clearance table, set-ups R1–R4/F1–F3 and the Blender inputs |
| `scripts/blender_study.py` | Blender BVH checks per frame and the Workbench tiles |
| `scripts/build_sheet.py`, `scripts/build_outputs.py` | Contact sheets (Pillow) and the merged `analysis.json` |

### Regenerating

```sh
docs/animations/dazed-counter-packet/scripts/run_all.sh            # temporary work dir, removed afterwards
docs/animations/dazed-counter-packet/scripts/run_all.sh /tmp/work  # keep the intermediate files
```

Python runs as `python3 -I -B`; every script sets `sys.dont_write_bytecode` before its local imports, and
`run_all.sh` removes only the bytecode folders the run itself created (in this packet, the rig packet and the
back-hold packet). Two consecutive runs from the repository root exited 0 and wrote byte-identical
`analysis.json` and sheets. `facts.inputs_last_commit` records the last commit that touched any file the packet
reads, so committing the packet does not change it.

## Method

- **Units and frames.** Engine metres, +Y up, a clip faces +Z and its +X is the wrestler's left.
  `rotate(v, yaw) = (x cos + z sin, z cos − x sin)`. Combat walls and sweeps are in centimetres.
- **Pose fit.** Pelvis-relative mean distance of the 19 catalog joints after the best yaw about +Y.
- **Seam.** The world mean joint distance between the outgoing pose and the incoming pose, both drawn as the
  runtime would draw them at the same body position: root motion extracted (pelvis xz held at its first-frame
  offset), 12556/12562 without root motion, staggers with root motion. "Keep yaw" draws 11887 at the source's
  body yaw.
- **End turn.** `endTurn = −end_turn_units × 360 / 4096` for engine-CSV rows (`animations.ts clipDefinition`);
  move-CSV turns are `360 − deg` or `−deg` (`timing.ts`).
- **Wall pass.** `prepare.py` replays the root motion the way the runtime would for a new state 104: per update,
  `AnimationPlayer.advance` moves the position by the rotated pelvis delta, `Body.joints` places the local
  joints, and each wall of the surface pushes the position out (`collision.ts wallSphere`, minimum radius 0
  outside states 1–5/48; floor walls through `floorWallPush`, then `pushOffPosts` at radius 30). After frame 28
  the body enters 48 (12519 frame 0 at yaw + endTurn, minimum radius 30) for one more pass. Body push and the
  whipped/over-the-top rules are left out (a lone roller).
- **Props.** `ring-standard.glb` through the approved B2 wrapper, `barricade.glb` through `RAW_ENVIRONMENT`,
  `ring-steps.glb` through `MATCH_STEPS` (`matchArenaPresets.ts`). Bodies are each GLB's own reference (Austin)
  mesh.

## 1. Source mechanics

### 1.1 What the sources say

| Source | Text (quoted in `analysis.json` → `facts`) | Status |
|---|---|---|
| REVERSALS §7.2 (line 409) | "While dazed (50), doubled over (51) or staggering (53), a press of R, L or A made under 3 updates ago and still held allows a roll" | Confirmed |
| REVERSALS §7.2 table | type 12 "by a per-wrestler counter: 120 → 100 … 0 → 666", 13 = 700, 14 = 500, 15 = 600 | Confirmed |
| REVERSALS §7.2 | "What each success plays was not traced." | **Unverified** |
| REVERSALS §6 (line 357) | from behind, "A target who isn't guarding but is in the dazed-counter path (50 / 51 / 53) **rolls away** instead (state 104: 28 updates, 1.9 m, a 150° turn, then back to stance)" | Confirmed |
| REVERSALS §2.7 (line 175) | a ringside companion "has no ground grapple reversal, no strike counters and no dazed counters" | Confirmed |
| MOVE-SYSTEM §10.2 (line 579) | on strike connect, "dazed, doubled over or staggering (50 / 51 / 53): the dazed-counter check runs first" | Confirmed |
| HFSM-BLUEPRINT §5.2 (lines 309–310) | grab connect: "Target is dazed-family, pressed L under 3 updates ago, and wins a roll → grab countered: pair 108 / 109"; "pressed A under 3 updates ago while dazed → lock-up role-swapped" | Confirmed rows, roll for A not stated |
| HFSM-BLUEPRINT §4 (line 159) | `104 roll-away dodge` under **Reacting** | Confirmed |
| `nm-player-states.csv` | 50: "mash; R/L/A just pressed → dazed counter rolls 12/13"; 51: "mash; counter roll 15"; 53: "R pressed <3 → counter roll 14"; 104: handler `0x800e9f90` "untraced (plays the anim 'Roll')", setters 81/82 | 104 Unverified |
| `nm-engine-animations.csv` 11887 | "Roll #1", 15 key frames, 28 updates, end code 2 → 48, end turn 1704 units (149.8°), travel x 82 / y −14 / z 186, 2.03 m, used by "state 104 roll-away dodge" | Confirmed row |
| `nm-engine-animations.csv` 12105 | "Crouch dodge #1", 23 updates, end 1 → 48, 512 units (45°), used by "76 steps 3/4 crouch dodge" | Confirmed row |

**Not traced:** which of types 12/13 state 50 uses when; the type-12 per-wrestler counter; what a front-strike
or grab success plays beyond the HFSM rows; whether the A role swap rolls; and the 53-only-R note against the
§7.2 R/L/A rule.

### 1.2 What VPG does today

| Place | Behaviour (line) |
|---|---|
| `reversals.ts grabResponse` (388–395) | For 50/51/53, `pressAge(L) < 3 \|\| pressAge(A) < 3` (no held test, no R) → companion `false`, else the optional `dazedCounter` hook, else the `"dazed counter"` gap (`null`, the grab stalls). |
| `strikePreview.ts` (348) | Constructs `Reversals` without `dazedCounter`, so the branch above can only report the gap. |
| `strikes.ts contact` (181–201) | Only 76/77 have a pre-reaction branch; a 53 target always gets `reactions.receive`. |
| `strikeGeometry.ts` (14–21) | `INITIAL_STRIKE_TARGET_STATES` contains **53** but not 50/51; 50/51 are struck only by a linked strike aimed at them (MOVE-SYSTEM §6.4). |
| `frontLockup.ts` (11–12) | Grab targets include 50, 51 and 53. |
| `types.ts` / `stateRegistry.ts` | No `STATE` constant for 104; ids 0–210 are allowed. |
| `cpu/actions.ts` (397) | `counter:dazed` = `gesture("tap", BUTTON.L)` for leaves 50/51 when `certificate.defense.dazedRoll`. |
| `matchBootstrap.ts` (92, 767) | `dazedRoll: Boolean(options.dazedCounterSupported)`; no caller passes the option, so every CPU has `dazedRoll === false` (asserted in `cpuIntegration.test.ts` line 380). |
| `cpuIntegration.test.ts` (187–209) | The scripted human presses only B (every 4 updates) in 49/50/51, nothing in 53, and R only in state 1 (press at tick mod 19 = 9, held through 11). |

**Consequence for the 110 M10-08 replays.** With the CPU flag off and the scripted human never holding R/L/A in
50/51/53, a dazed check gated on a fresh *held* R/L/A draws no random number in any replay. The existing L/A-only
branch sees no such input either. Wiring the check should therefore keep every replay byte-identical while the
CPU flag stays off; the full suite is the proof. Turning `dazedRoll` on changes CPU inputs and RNG draws and needs a re-baseline.

## 2. Clip identity (`analysis.json` → `facts.identity`, `scan`)

| File | GLB | Catalog / file map | Timing | Notes |
|---|---|---|---|---|
| **11887** | `unidentified/named-by-similarity/roll-11887.glb` (embedded 11887, "Roll", 28 half-frames, 29 samples) | **none / none** (runtime identity: none) | engine CSV: 28, end 2 → 48, −149.766° | The engine's state-104 clip |
| 15320 | `moves/running/evasion/roll-evasion.glb` | `roll-evasion`, record 1117 | move CSV: 28, end 2, 160.0° → −160° | Slot 208 master 7770 (236 roster slots); state 6 |
| 15321 | `moves/running/evasion/cartwheel.glb` | `cartwheel`, record 1116 | move CSV 21, 199.7° | Slot 208 master 7760 (20 roster slots) |
| 12105 | `unidentified/identical-to-known/ducking-dodge-12105.glb` ("Ducking dodge", 22 half-frames; CSV says 23) | none / none | engine CSV: 23, end 1 → 48, −45° | Joint-identical to 12 strike-counter dodge clips (below) |

**11887 is not a duplicate of the slot-208 Roll file.** It is the same motion turned about +Y:

- No GLB is joint-identical or near-identical (world < 1 cm) to 11887. Per frame, 15320's posture fits 11887 at
  **0.82 cm** mean, at a consistent yaw of **9.3–10.6°** (frames 1 and 17: 14.5° and 12.1°).
- One rigid transform for all frames — **+9.96° and a (−0.049, +0.003) m shift** — maps 15320 onto 11887 with a
  **0.83 cm** mean residual; untransformed they differ by 18.1 cm mean, and the largest joint difference is
  0.40 m.
- That turn also explains the timing rows: 15320's travel (0.81, 2.02) m turned 10° is 11887's (1.16, 1.86) m,
  and the move-CSV −160° plus 10° is the engine-CSV −149.8°.
- The mirrored posture differs by 26 cm, so it is not the left/right mirror.

**12105 is the strike-counter crouch dodge.** It is joint-identical to `dropkick-to-knee-running-strike-counter`,
`rolling-wheel-kick-02-counter`, `spinning-roundhouse-kick-counter`, `spinning-wheel-kick-01/02-running-strike-counter`,
`spinning-wheel-kick-03-counter`, `back-spinning-wheel-kick-strong-strike-counter`, `fast-spinning-wheel-kick-counter`
and `ducking-dodge-15096/15099/15127/15334`. Its first frame is also frame 0 of other strike-counter clips
(0.0 cm: `diving-shoulder-block-counter`, `diving-spinning-lariat-counter`, `tumbling-body-press-counter`,
`dropkick-to-knee-01-counter`), 9.6 cm from 12519. It ends 1.9 cm from 12519 at −44.7° (engine −45°).

**No other clip is a dazed counter, roll-away or dazed grab escape.** The scan decoded all 5,789 GLBs (no
failures, 299,496 library frames):

- **ESCAPE** (dazed-specific start, ends near stance, moves): 16 clips — German Suplex 02, Spinning Leg Crush,
  Face Twist, Chop, taunts, a grapple attempt, leaving the ring, over-the-top falls and Guard (target). They start
  in crouches that happen to sit near a stagger frame; none is a dazed escape.
- **RECOVERY**: 28 clips; the only dazed ones are the existing recoveries 12557 and 12563.
- **ROLL** (standing roll, ≥ 1 m): 162 clips; the 13 under `unidentified/` without an engine row
  (15257, 13833, 15660, 11899, 12648, 12932, 13800, 14027, 14039, 14094, 16591, 16596, 16616) differ from 11887 by
  **28–43 cm** (time-normalised posture) and are parts of moves.
- **GRAB** (dazed start into a lock-up hold): 15589 (a strike follow-up), 11933 (lock-up kind 13), 11952
  (picking up a downed target) — none is a dazed escape.
- **Tokens**: 313 GLBs whose name or path contains roll/dodge/evade/duck/daze/stagger/escape/counter/… are listed
  with their dazed-start and stance-end fits; none adds a candidate.
- 11887's first frame is nearest to 15320 f0 (0.54 cm) and 15321 f0 (5.8 cm); its last frame to 15320 f28
  (0.80 cm). The nearest dazed pose is 15.0 cm (12558 f12), stagger 13.6, stance 17.4, run 12.6, lock-up 12.2.

## 3. Motion and floor clearance (`measure.motion`)

| Clip | Samples | Root travel (lateral, forward) | Bearing | Pelvis y first / min / last | Lowest vertex | End turn |
|---|---:|---|---:|---|---:|---:|
| **11887** | 29 | (+1.16, +1.86) m = **2.19 m** | **+31.9°** | 0.80 / 0.22 / 0.66 m | **−0.10 m** (26 of 29 frames below −1 cm) | **−149.77°** |
| 15320 | 29 | (+0.81, +2.02) m = 2.18 m | +21.9° | 0.80 / 0.22 / 0.66 m | −0.10 m (26 frames) | −160° |
| 15321 | 21 | (−0.76, +1.97) m = 2.11 m | −21.1° | 0.84 / 0.71 / 0.71 m | −0.08 m | −199.7° |
| 12105 | 23 | (+0.42, +0.17) m = 0.45 m | +68.0° | 0.90 / 0.64 / 0.89 m | −0.01 m | −45° |

- **CSV vs GLB.** The engine row's travel_x 82 does not match the GLB's 116; travel_z 186 does. REVERSALS'
  "1.9 m" is the forward component; the full pelvis travel is 2.19 m.
- **Floor.** The reference mesh dips up to 10 cm below the floor during the roll, exactly as the shipped
  state-6 Roll 15320 does; the lowest joint is −1.2 cm. It is a property of the rip, not of placement.
- **Direction.** With the body yaw kept, the roll travels 31.9° to the wrestler's left of straight ahead. A hit
  from behind means the striker is behind, so the roll goes away from him. The end yaw (start + endTurn) faces
  back along the path, towards the start point, within **1.7°**.

## 4. Seams

### 4.1 Into 104 (`measure.start_seams.11887`, sheet 1)

World mean joint distance (cm), min / median / max over every source frame:

| Source (as the runtime draws it) | Keep yaw | Best yaw about the body origin | Best yaw + xz shift | Posture only |
|---|---|---|---|---|
| 50 dazed loop 12556 (no root motion) | 24.0 / 26.2 / 32.3 | 20.5 / 23.7 / 29.6 | 17.2 / 20.8 / 26.9 | 15.4 / 19.3 / 24.1 |
| 50 dazed kind 3 12558 (source sample) | 24.2 / 25.1 / 26.3 | 24.2 / 25.1 / 26.3 | 19.9 / 21.4 / 23.1 | 15.0 / 15.3 / 16.0 |
| 51 doubled over 12562 (no root motion) | 22.4 / 32.3 / 37.7 | 22.3 / 23.3 / 25.9 | 17.0 / 17.8 / 18.9 | 17.2 / 17.9 / 20.3 |
| 53 stagger 12543/12544 (root motion) | 21.4 / 30.0 / 47.1 | 21.3 / 28.2 / 46.9 | 14.0 / 23.1 / 37.9 | 13.6 / 21.3 / 35.9 |
| 53 stagger kinds 1/4/5 (12541/12545/12867) | 22.4 / 31.6 / 47.1 | 22.2 / 31.4 / 46.9 | 16.5 / 27.2 / 37.9 | 16.2 / 22.8 / 35.9 |

- **Every entry is a pop of about 20–35 cm.** 11887 starts in a deep crouch at the roll's take-off (sheet 1);
  no dazed-family frame comes within 13 cm even with free yaw and shift.
- **Yaw does not fix it.** The best yaw helps 51 (median 32 → 23 cm, at about −46°) and barely changes the rest.
- **Precedent.** The shipped state-6 Roll starts from the run with 12.6–28.9 cm seams (run files 11835–11842).

### 4.2 Out of 104 (`measure.end_seams`, sheet 2)

| Clip → next pose at the engine end turn | World mean | Pelvis offset | Posture-only fit |
|---|---:|---|---|
| 11887 f28 → 12519 (48) at −149.77° | **46.1 cm** | (0.17, −0.01) m | 25.4 cm at −145.7° (4.0° from the engine) |
| 11887 f28 → 11737 (1) at −149.77° | 43.6 cm | (0.17, −0.01) m | 23.9 cm at −166.1° |
| 15320 f28 → 12519 at −160° (state 6 today) | 42.8 cm | (0.11, 0.01) m | 25.2 cm at −155.1° |
| 12105 f22 → 12519 at −45° | 2.1 cm | (0, 0) m | 1.9 cm |

The roll ends in a crouch (closest dazed-family pose: 12562 f11, 8.1 cm), so 48's one-update stance is a 46 cm
pop, about the same as the state-6 Roll ships with today. The engine end turn is within 4° of the best fit, which
confirms the sign rule.

### 4.3 Grab escapes (`measure.grab_escape_posture_cm`)

The dazed poses fit the grab-counter and lock-up first frames at 13–25 cm median (12556 → 11878 16.0 cm, → 11858
18.4 cm, → 11905 24.9 cm). They are the same pops the 107 → 108/109 and 81/82 entries already have from other
standing poses. No clip starts dazed and ends in a hold (§2).

## 5. Boundaries (`boundary`, `blender_part_a`, sheets 4–5)

### 5.1 Sweeps (wall pass, no Blender)

| Sweep | Runs | Pushed | Push when pushed (median / p90 / max) | Travel (median) |
|---|---:|---:|---|---:|
| Ring: 21 × 21 cells (±2.00 m, 0.20 m step) × 24 yaws | 10,584 | **63.6 %** (two ropes 14.1 %) | 93 / 180 / 237 cm | 202 cm |
| … 0–50 cm from the nearest rope | 1,920 | 86 % | 121 / 204 / 237 cm | 186 cm |
| … 50–100 cm | 4,608 | 67 % | 116 / 175 / 207 cm | 194 cm |
| … 100–150 cm | 2,112 | 56 % | 76 / 116 / 124 cm | 204 cm |
| … 150–200 cm | 1,728 | 46 % | 40 / 76 / 84 cm | 219 cm |
| … 200–230 cm (the centre) | 216 | 22 % | 18 / 24 / 24 cm | 219 cm |
| Floor: cells outside the skirt, inside the barricade × 24 yaws | 33,301 valid | **67.4 %** | 63 / 140 / 230 cm | 206 cm |

- **Floor pieces touched** (share of valid runs): barricade 31 %, skirt 25 %, steps 9.9 %, announce table 4.8 %,
  posts 2.4 %.
- **Wall sphere.** The joint-box radius is 38–63 cm during the roll and 38–41 cm in the 48 stance. After the
  roll the 48 stance is pushed in 51 % of ring runs (median 9 cm, max 18 cm).
- **Largest single-update push**: 52 cm.
- **Rope clearance** (mid-side start, travel heading relative to the outward rope normal; smallest start
  distance from the rope line with no contact on that side): 0° (straight at it) — never, even from the centre;
  30° 211 cm; 45° 187 cm; 60° 154 cm; 90° (parallel) 76 cm; 120° 47 cm; 135° 40 cm; 150° 33 cm; 180° 30 cm.

The 2.19 m roll does not fit most of a 4.60 m ring: unless it starts near the centre heading diagonally, the wall
pass slides it along the ropes. That is how the runtime already plays the state-6 Roll (the same motion).

### 5.2 Representative set-ups (Blender BVH)

| Set-up | Start (cm), yaw | End (unpushed) | Travel | Wall push (+ at 48) | BVH frames (of 30) | Mesh beyond the touched wall |
|---|---|---|---:|---|---|---:|
| R1 ring centre, yaw kept | (0, 0), 0° | (116, 186) | 219 cm | 0 | platform 27 | — |
| R2 1.0 m inside side-0 ropes, facing them | (0, 130), 0° | (116, 210) ((116, 316)) | 141 cm | 106 cm (+2) | platform 27, ropes 8 | 24.5 cm past the rope line |
| R3 1.2 m from both ropes, aimed at the post | (110, 110), 13.1° | (203, 198) ((265, 265)) | 128 cm | 101 cm (+10) | platform 27, ropes 6 | 23.8 / 10.8 cm |
| R4 0.6 m inside, parallel to the ropes | (−100, 170), 58.1° | (119, 155) ((119, 170)) | 220 cm | 15 cm | platform 27, ropes 5 | 19.4 cm |
| F1 floor, rolling at the barricade | (−405, 0), −122° | (−515, 0) ((−624, 0)) | 110 cm | 109 cm (+10) | barricade 22 | 16.6 cm |
| F2 floor, rolling back at the skirt | (−430, 0), 58.1° | (−295, 0) ((−211, 0)) | 135 cm | 84 cm (+10) | platform 21 | 16.6 cm into the platform box |
| F3 floor, rolling at the steps | (430, 180), −65.6° | (380, 289) ((308, 362)) | 120 cm | 103 cm (+6) | steps 8 | 23.6 cm |

- **Platform overlaps in the ring** are the 10 cm floor dip of §3; they match state 6.
- **Rope overlaps** happen only when the wall pass presses the body against the ropes: the wall sphere is built
  from joints, so hands, feet and head reach 19–25 cm past the rope line. Nothing goes through a post or
  turnbuckle in any set-up.
- **On the floor** the mesh reaches 17–24 cm into the barricade, apron skirt or steps while pushed.

## 6. Findings

1. **11887 is the roll-away clip and is unmapped.** It has a GLB, an engine timing row (28 updates, end 2 → 48,
   −149.77°) and no catalog or file-map entry, so `clipDefinition(11887)` throws today.
2. **It is not a duplicate of slot 208's Roll.** It is 15320 turned +10° (0.83 cm residual). A runtime that
   played 15320 would roll 10° further to the right and end turned −160° instead of −149.8°.
3. **No dazed escape, dazed counter or other roll-away clip exists** in the 5,789 GLBs. The only playback the
   sources name for a dazed-counter success is 104/11887 (behind strikes), 108/109 (L on a grab) and the
   role-swapped lock-up (A on a grab). 12105 is the guard's crouch dodge, with no source link to 50/51/53.
4. **Every entry into 104 is a 20–35 cm pop**, and the exit into 48 is a 46 cm pop. Both are in line with the
   state-6 Roll that ships today.
5. **Walls decide the distance.** 64 % of ring starts and 67 % of floor starts are pushed; the body slides along
   ropes, skirt, barricade and steps, with 17–25 cm of mesh past the wall line while pressed.
6. **The inputs differ from the code.** Code: L/A pressed under 3 updates, no held test, no R, grabs only, no
   roll. Sources: held R/L/A, a roll typed by state (13/12 for 50, 15 for 51, 14 for 53), and both strikes and
   grabs.
7. **Strike reach.** Ordinary strikes cannot target 50/51 today (`INITIAL_STRIKE_TARGET_STATES`), so in VPG the
   roll-away is reachable from 53 and from linked strikes on 50/51 only.
8. **M10-08 parity** holds if the check needs a fresh held R/L/A and the CPU `dazedRoll` flag stays off.

The recommended runtime rules, alternatives and the TypeScript integration contract are in
[DAZED-COUNTER-SPEC.md](../combat/DAZED-COUNTER-SPEC.md).
