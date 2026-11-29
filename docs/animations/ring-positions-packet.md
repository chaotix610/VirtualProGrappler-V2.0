# Ring positions, apron, corner and running-L source packet (Package H, increment 1)

Reviewed **2026-11-27** on top of `6761b1f5` with Blender 5.0.1 through Blender MCP
(addon 1.8) in a new scene, **`VPG Ring Positions Review`** (collection
`VPG_RingPositionsReview`), plus a headless GLB/CSV survey. The packet supplies the
evidence [IMPLEMENTATION-PLAN.md](../IMPLEMENTATION-PLAN.md) asks for before Sol implements
milestone 9 increment 1: outside/apron geometry, the C-Up ring transits (110, 111, 154/155),
the apron-facing convention, corners (23, 24), turnbuckle climbing (10), the shared apron
grapples (134/135, 156/157) and the running-`L` evade.

**Rule boundary.** This packet changes no catalog, map, schema, loader, test or runtime file.
No repository GLB was edited and no `.blend` was saved. Only the new scene was created and
used; `Scene`, `VPG Ordinary Grapple Review`, `VPG Recovery Clip Review` and
`VPG Mat Source Review` were not touched. Verified source facts and proposals are kept apart.
Every location code, chain rule, stance, selector and running-`L` entry proposed below is a
stand-in that needs user approval and an `UNVERIFIED` marker. No placement here carries `raw`.

## Artifacts

| File | Purpose |
| --- | --- |
| [`analysis.json`](ring-positions-packet/analysis.json) | 141 surveyed GLBs: embedded ids, map/catalog/CSV joins, pelvis heights, root travel, end-facing yaw search, duplicates, ring-geometry audit, simulated transit landings and handoffs, step families, stances, apron-grapple sweep, corner/climb continuity, running-`L` audit |
| [`proposed-catalog-manifest.json`](ring-positions-packet/proposed-catalog-manifest.json) | Proposed increment-1 slice, location-code stand-ins, corner tables, running-`L` candidate, deferred climbs and explicit gaps. Nothing is applied |
| [`scripts/glb_tools.py`](ring-positions-packet/scripts/glb_tools.py) | Headless GLB decoder (same forward kinematics as `src/data/combat/clips.ts`), shared with the E/G packets |
| [`scripts/survey.py`](ring-positions-packet/scripts/survey.py) | `python3 -I docs/animations/ring-positions-packet/scripts/survey.py` regenerates `analysis.json` (about 6 s). It embeds the recorded Blender sweep and the visual classification |
| [`scripts/ring_review.py`](ring-positions-packet/scripts/ring_review.py) | Blender harness: imports, ring props in the clip frame, BVH contact, the sheet render plan (`render_sheet(name)`) |
| [`scripts/build_sheets.py`](ring-positions-packet/scripts/build_sheets.py) | Stitches the raw renders into the JPEG sheets; `--delete-raw` removes them |
| [`transit_121xx_family.jpg`](ring-positions-packet/screenshots/transit_121xx_family.jpg) | The six C-Up routes of the recommended slice, over ring/apron/floor/rope props |
| [`transit_variants_rolls_130xx.jpg`](ring-positions-packet/screenshots/transit_variants_rolls_130xx.jpg) | Other step families, running roll/leap exits, slide-in, apron→ring variants, 130xx clips |
| [`apron_stance_and_grapples.jpg`](ring-positions-packet/screenshots/apron_stance_and_grapples.jpg) | Apron stance `11745` vs `12519`, apron grapple attempt, the six shared apron-grapple pairs at zero placement |
| [`corner_23_24_climb_10.jpg`](ring-positions-packet/screenshots/corner_23_24_climb_10.jpg) | 23 lean, 24 stuck, 10 climbs/perch/climb-downs with height lines |
| [`running_l_candidates.jpg`](ring-positions-packet/screenshots/running_l_candidates.jpg) | `11850 → 11851` duck-around, other evades, the `running/running/` set |

**Conventions** (match `src/game/combat/animation.ts`): metres in GLB fields, game units
(1 unit = 1 cm) in geometry; +Y up; a clip starts facing +Z; `rotate(v, yaw)` is the
right-handed rotation about +Y. Engine end turn = **−`end_turn_units` × 360 / 4096** (the
Package E fix in `cc155344`). Side views look from the wrestler's left (+X), so forward is
image left. Ring props are drawn in the clip frame from the wall-contact start distance.

- **Contact start:** the pelvis radial distance (from the ring centre along the side normal)
  when the engine wall sphere touches the triggering wall. The sphere is the joint-bounds
  centre with radius max(30, half-extent) (`collision.ts`). Ring starts touch the ropes (230),
  floor starts touch the skirt (280), and apron starts use the apron centre line (265).
- **Landing:** contact start + GLB forward travel, classified against ropes 230, apron
  235–295 and skirt 280, with the push-out the end sphere would need.
- **chain cm:** the render distance at a step-1 → step-2 handoff when step 2 is re-based so
  its frame-0 pelvis continues the extracted root. **engine as-is cm** is the same handoff
  under today's `AnimationPlayer` (§5.2).
- **final cm:** the last clip's last update against the next-state reference pose, with the
  location reset re-basing y (MOVEMENT §5.4). Every handoff number was identical at 0°, 90°,
  180° and 275°.

---

## 1. Identity and timing inventory

**All 126 GLBs in the eight directories have `asset.extras.animation_file ==
animations[0].extras.file`**, with zero mismatches. That holds for the 15 extra candidates
too (unidentified transit/evade clips and the slot-208 moves).

| Directory | GLBs | Engine CSV row | In `animation-file-map.json` | Notes |
| --- | ---: | ---: | ---: | --- |
| `shared/ringside/leaving-the-ring` | 13 | 13 | 13 | Four ring-exit step families plus 12128/13017 (apron→floor) and 12803 (cage) |
| `shared/apron/standing-on-apron` | 18 | 14 | 12 | Floor-entry steps, apron→ring entries, 11902/11903 grapple attempt (no CSV), 13024/13025 (no CSV, identical), 12805 (cage) |
| `shared/ropes` | 25 | 25 | 15 | Roll-out/roll-in/duck-through (154/155), over-the-top falls (112), 12162/12163 full get-ups |
| `shared/running/rope-rebounds` | 6 | 6 | 4 | State 4 in/out, whip-counter rope hold, turn at the ropes |
| `shared/turnbuckle/corner` | 17 | 12 | 13 | 23 lean, 24 stuck, 52 tree-of-woe set (Package E) |
| `shared/turnbuckle/climbing` | 15 | 15 | 11 | 10 climbs from ring/apron, perch, climb-downs |
| `shared/apron/grapples` | 12 | **0** | **0** | Six actor/receiver pairs (134/135, 156/157); no timing anywhere |
| `shared/running/running` | 20 | 20 | 20 | Run start/cycle/stop, collisions, step-over, run-up. No evade |
| **Total** | **126** | **105** | **88** | `nm-move-timing.csv` has no row for any of them |

- **Sample-identical duplicates** (0.00 cm over every sample, `analysis.json duplicates`):
  11839 = 11840 = 11841; 11860 = 11861 = 11862; 12050 = 12051; 12091 = 12092;
  12126 = 12910; 13024 = 13025; 13054 = 13056; 13055 = 13057; 13058 = 13060; 13059 = 13061.
- **Untimed** (no row in either CSV): 11902, 11903, 13024, 13025, 11914, 12074, 12075,
  12076, 12081 and all 12 apron-grapple files. Package E already proposed stand-ins for
  12076/12081.
- **CSV vs GLB:** the CSV length equals the baked half-frames for 67 timed files and is one
  update longer for 38 (the approved hold-final-sample rule). The time step is exact on every
  file. The CSV travel and pelvis summaries **drop or flip signs**. 12128's backward hop is
  `+72` forward in the CSV against GLB −0.72 m. Fall pelvis heights are unsigned (12143: CSV
  73 against GLB −0.73 m). The approved GLB-motion precedence (MOVEMENT §5.3) must govern.
- **No engine clip carries a location code.** `nm-engine-animations.csv` has no location
  column. `clipDefinition` returns `locationCode: null` for engine-CSV clips, so
  `Location.applyCode(0)` leaves the wrestler's area and base y unchanged after every
  transit. This is the main blocker for increment 1 (decision 2).

## 2. Ring geometry audit

`nm-ring-geometry.csv` (27 rows), MOVEMENT §2.6 and `src/data/combat/movement.ts` agree on
every value they share (`analysis.json geometry_audit`):

| Feature | CSV / MOVEMENT (units) | Runtime today |
| --- | --- | --- |
| Ropes | x, z = ±230; band y 90–220; types 0x802/0x102/0x402/0x202, flags 0x94 | The only walls built (location 1, inward normals) |
| Corners c0–c3 | (±230, 90, ±230); yaw out [512, 1536, −1536, −512] | `ringGeometry.corners` |
| Apron box (per side) | 235–295 out, ±208 along, y 90–220; outer edge flag 4, inner face 8 | **Absent** |
| Ring skirt, middle | ±280, y 0–90, flags 0x1D9 (climbable) | Absent |
| Skirt corner pieces | "near (±280, ±280)", flags 0x101 (solid only); **no coordinates** | Absent |
| Posts | (±280, ±280); whipped runner within 55 → 22 | Absent |
| Steps (c0, c2) | quad (219,280)–(315,378)–(378,315)–(280,219); **no height band** | Absent |
| Barricade, aisle, far side, table box | as MOVEMENT §2.6 | Absent |
| Surfaces | floor 0; ring and apron 90 | `matHeight` 90; `Location.applyCode` resets base y |

Outside the ring, `Locomotion` throws (*"outside/apron movement is milestone 9"*), so every
missing area fails explicitly today.

**Derived constraints** that matter for increment 1:

- **The apron cannot hold the engine wall sphere.** The apron is 60 units deep. The standing
  poses have sphere radii above 30: 12519 is 37.1, the apron stance 11745 is 38.5 and 11737
  is 35.7. No sphere fits between the inner face (235) and the outer edge (295) without both
  walls pushing at once. A radius-30 sphere fits only at the centre line, 265. Every
  transit landing on the apron needs 15.8–22.7 units of push-out. Decision 5 proposes a
  different apron constraint.
- **Gaps between the boxes.** The apron starts 5 units outside the rope line (230 → 235) and
  overhangs the skirt by 15 (295 vs 280). Its boxes stop at ±208 along each side, which leaves
  22 units to the corner line and 72 to the posts. No box covers the apron corner squares, so
  MOVEMENT §6.4's continuous corner travel needs new geometry. The post point (280, 280)
  lies inside such a square. The CSV's "end near c0/c2 past 175" step trigger matches the
  178-unit tangential limit of a radius-30 sphere.
- **Heights agree with the GLBs.** Every ring→floor clip ends 0.90 m below its start surface
  (pelvis −0.02…0.00 m against a 0.90 m standing pelvis). Every floor→ring/apron clip ends
  0.90 m above it (pelvis 1.79–1.84 m). The perch is 1.77 m (MOVEMENT §2.2: 177). Perched
  feet are at 1.38 m, just above the 1.30 m top of the rope band.

## 3. C-Up transits (110, 111, 154/155)

### 3.1 Step families (shared-origin continuity)

A step-2 clip is authored in its step-1 clip's origin: its frame-0 pelvis equals the step-1
final pelvis to within 2–4 cm. The match is sharp. A correct pair matches at 3.5–10.3 cm and
every cross-family pair is 52–173 cm (`analysis.json step_families`):

| Family | Step 1 | Step 2 tap (stay) | Step 2 hold (continue) | Visual |
| --- | --- | --- | --- | --- |
| Ring exit K1 | 12109 (24) | 12110 → apron (6.4 cm) | 12111 → floor (6.4 cm) | Steps out between the ropes, straddles them |
| Ring exit K2 | 12112 (18) | 12113 → apron (8.3) | 12114 → floor (8.3) | Vaults onto the ropes (pelvis 1.54 m) |
| Ring exit K3 | 12115 (29) | 12116 → apron (5.2) | 12117 → floor (5.0) | Steps over sideways |
| Ring exit K5 | 12129 (22) | 12130 → apron (4.3), unmapped | 12131 → floor (4.3), unmapped | Crouches through; 12131 ends in the style-6 stance |
| Floor entry F1 | 12119 (25) | 12120 → apron (3.5) | 12121 → ring (5.8); 12118 → ring (7.2, unmapped) | Climbs onto the edge, kneeling (1.42 m) |
| Floor entry F2 | 12132 (22) | 12133 → apron (7.1), unmapped | 12134 → ring (10.3), unmapped | Jumps onto the edge, lying across it (1.15 m) |

- **End code 49 is the movement-style-6 stance.** 12127, 12131 and 12134 end 1.7 cm from
  11743 (`Standing; movement style 6`). 11847, the style-6 run stop, also has end code 49.
  So K5, F2 and 12127 look like style-6 variants. That fits the open movement-style decoding
  gap; it is not a traced selector.
- **12129 conflict.** Its CSV end turn is −81.2° (engine +81.2°). Applying it breaks the
  chain into 12130/12131 (144.7 cm); not applying it gives 4.3 cm. Keep K5 out of
  increment 1.

### 3.2 Route map with verified numeric clips

The recommended increment-1 clip per route is in **bold**. Updates are CSV totals. Landing is
the simulated pelvis radial distance and the area.

| Route (MOVEMENT §6.1 / §4.7) | Clips | Updates | Travel fwd / Δy (m) | Landing (units) | Final facing | Handoff chain / as-is (cm) | Final into next pose |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| ring → apron, tap C-Up (110) | **12109 → 12110** | 57 | 0.91 / 0 | 270 apron (push 18) | toward the ring | 9.6 / 65.2 | 11745: 1.3 cm @ −179° (engine 180°); 12519: 35.4 cm |
| | 12112→12113, 12115→12116 | 36, 63 | 0.87, 0.90 / 0 | 268, 267 apron | toward the ring | 6.5/44.1, 5.2/57.5 | 11745: 1.0, 0.9 cm |
| | 11855 (duck through, single clip) | 31 | 1.09 / 0 | 283 apron | toward the ring | — | 11745: 1.5 cm |
| ring → floor, hold C-Up (110) | **12109 → 12111** | 57 | 1.62 / −0.90 | 341 floor | toward the ring | 9.6 / 65.2 | 12519: **2.8 cm** |
| | 12112→12114, 12115→12117 | 43, 72 | 1.94, 1.42 / −0.90 | 375, 319 floor | ring, away | 6.5/44.1, 5.0/57.5 | 4.8, 8.5 cm |
| running ring → apron, C-Up at contact (110) | reuse **12109 → 12110**; 11856 (unmapped) | 57; 38 | 1.13 / 0 (11856) | 289 apron | toward the ring | — | 11856: 3.8 cm to 11745 |
| running roll-out / leap-out (source 154) | 11852; 13019 | 30; 29 | 2.45; 1.84 / −0.90 | 419; 361 floor | ring; away | — | 3.8; 6.2 cm |
| apron → floor, outward C-Up (110) | **12128** (hops **backward**) | 26 | −0.72 / −0.90 | 349 floor | toward the ring | — | **4.5 cm** |
| | 13017 (starts facing out) | 31 | 0.98 / −0.90 | 349 floor | away | — | 2.4 cm |
| apron → ring, C-Up toward ring (111) | **12122** | 38 | 0.74 / 0 | 205 ring | toward the centre | — | **5.6 cm** |
| | 12124, 12127, 13024 (no CSV) | 58, 55, — | 0.63, 0.64, 0.81 | 214, 213, 196 ring | — | — | 7.4, 72.5 (style 6), 2.4 cm |
| | 12123, 12125, 12126 (= 12910) | 40, 38, 37 | 1.28, 1.37, 1.80 | 148, 143, 99 ring | — | — | 5.3, 6.2, 6.0 cm (leap/flip over the top rope) |
| floor → apron, tap C-Up (111) | **12119 → 12120** | 35 | 0.70 / +0.90 | 264 apron (push 23) | toward the ring | 3.5 / 55.3 | 11745: 1.2 cm @ −0.2°; 12519: 33.4 cm |
| | 11857 (climb; no roll) | 24 | 0.67 / +0.90 | 270 apron | toward the ring | — | 11745: 3.3 cm |
| | 13016 | 31 | 1.13 / +0.90 | **220, inside the rope line** | toward the centre | — | 12519: 2.4 cm |
| floor → ring, hold C-Up (111; one transit) | **12119 → 12121** | 71 | 1.43 / +0.90 | 191 ring | toward the centre | 5.2 / 56.2 | **6.9 cm** |
| | 12119 → 12118 (unmapped), 13018 | 83, 25 | 1.32, 1.52 / +0.90 | 202, 183 ring | — | 6.4 / 57.6 | 8.0, 3.7 cm |
| running floor → ring, Run held (155) | **11853**; 11854 (unmapped, from a run pose) | 35; 35 | 2.06, 2.08 / +0.90 | 141, 136 ring | toward the centre | — | 4.2, 7.9 cm |

What this shows:

- **Tap versus hold is a step-2 choice.** The ring-exit and floor-entry tap and hold routes
  share step 1 (12109, 24 updates; 12119, 25 updates). The 8-update C-Up decision is
  available before step 1 ends, so the hold route is one uninterrupted playback without a
  second press (MOVEMENT §6.1).
- **Corrections to MOVEMENT §6.2's research table** (the coordinator owns that file):
  - 12122–12126 are apron→ring entries that land 99–214 units from the centre, inside the
    ropes. They are not walks along the apron.
  - 12121 is the hold continuation from 12119 into the ring, not a one-clip floor→apron.
  - 11855 ducks through the ropes onto the apron; it does not roll at apron level.
  - 11857 climbs onto the apron; it does not roll.
  - 13016 travels 1.13 m and carries the pelvis inside the rope line.
- **The 130xx clips form a separate set.** 13016–13019 and 13024 start and end in 12519
  (1.4–2.7 cm), with no apron stance. 13017 needs an outward-facing apron start. 13024/13025
  have no CSV row. No selector chooses between the 121xx and 130xx sets.
- **Over the top rope (112).** Falls 12143/12144/12151/12908/12909/12911 drop to the floor
  lying. Their end codes select the lying pose, and their end turns match the engine
  convention (§5.1). 12145 lands on the apron dazed (end 4). 112's run-bit entry is untraced.
  Its other entries are already specified M4/M9 rules, so 112 stays a hook for increment 1.
- **Steps (110 "up the steps")** have no identified clip. The CSV has no step heights.

## 4. Apron-facing convention and the apron stance

- **On the apron the 121xx family faces the ring.** Every apron arrival ends facing inward:
  ring exits through their 180° engine end turn, floor entries with 0°. Every apron
  departure starts facing inward. 12122 steps forward into the ring. 12128 hops **backward**
  to the floor, so the outward C-Up needs no turn. 13017 is the only outward-facing
  departure.
- **The apron stance is a distinct, catalogued-in-CSV pose: 11745.** 11745 is a 24-update
  static loop with 0.0 cm wrap. It has a CSV row (`used_by` empty, end code 1) but no catalog
  or map entry, because it lives in `unidentified/`.
  - Every apron arrival ends on its frame 0: 12110 1.3 cm, 12113 1.0, 12116 0.9, 12130 1.6,
    11855 1.5, 11856 3.8, 12120 1.2, 12133 2.0, 11857 3.3 cm. The yaw matches the engine end
    turn.
  - Every apron departure starts from it: 12122 2.2, 12124 4.6, 12127 1.8, 12123 5.7,
    12125 5.1, 12126 3.9, 12128 3.3 cm. The grapple attempt 11903 starts at 4.1 cm.
  - 12519 is 22.5–27.0 cm from all of these.
  - The same square stance ends 11795/11796 (state-2 turns, 2.4–2.5 cm) and 12559 (Package
    E's "upright square stance", 2.2 cm).
- **No apron walk or turn clip exists.** MOVEMENT gives 3.0 / 12.0 u/upd code motion along
  the apron, with no auto-turn there (§3.3). With the facing fixed inward, a tangential
  D-pad press is a sideways walk. The existing ±90° walk cycles (state-1 selector) are the
  only candidates.

## 5. Timing, playback and engine contract findings

### 5.1 End-turn sign confirmed again

24 turned clips (|turn| ≥ 5° and not 180°) were checked by a yaw search of the final pose
against the next-state reference (`analysis.json end_turn_sign_check`). The engine
convention (negated CSV) is better on all 24.

- For the 20 clips whose final pose matches its reference within 6 cm, the engine sign is off
  by only 0.3–5.5°. These include over-the-top falls (12143 +101.2° → GLB 101.5°; 12911
  +110° → 109.7°), apron climbs (12094 −49.2° → −47.0°; 12096 −135.7° → −136.6°) and the
  12162/12163 get-ups.
- The raw CSV sign is off by 34.7–178.9° on those same clips.
- Four looser matches still favour the engine sign: 11848/11849 at 17°, and 12097/12098 at
  18° with a 25 cm match. All four end in the square stance.

The `cc155344` fix holds for milestone 9.

### 5.2 Step chains under today's `AnimationPlayer`

With `rootMotion: true`, `localJoints()` keeps a clip's frame-0 pelvis offset. Playing a
step-2 clip after its step-1 clip therefore **double-counts step 1's travel**: 44–65 cm at
every handoff, against 3.5–10.3 cm authored. Two fixes work: re-base the step-2 clip so its
frame-0 pelvis continues the extracted root, or concatenate the steps into one playback
(decision 3).

### 5.3 Vertical surface changes

The raw pelvis y carries the ±0.90 m surface change during playback, and `advance()` never
extracts y. Re-basing base y by the clip's location code at the end gives continuous final
handoffs: 12111 2.8 cm, 12128 4.5, 12121 6.9, 11853 4.2 cm. **Without location codes** (the
`null` today), the next pose is drawn at the old surface: floor landings pop 0.90 m back up,
and floor entries sink 0.90 m into the ring.

### 5.4 Loop and root-motion evidence

- All transit clips have travel and need `rootMotion: true`.
- 11745 (0.0 cm wrap), 12148 (0.5 cm), 12056 (0.0 cm), 12057 (1.3 cm) and 12092 (0.0 cm) are
  static loops: use `loop: true, rootMotion: false`.

## 6. Corners (23, 24) and the turnbuckle (10)

**23, leaning on the ropes.** The clips are all mapped and CSV-timed:

| Clip | Role | Updates | End code |
| --- | --- | ---: | --- |
| 12147 | enter | 19 | 0 |
| 12148 | loop | 35 | 0 |
| 12150 | hit while leaning | 21 | 0 |
| 12149 | exit | 21 | 13 → 48 |

- `nm-player-states` labels 23 "leaning in the corner", and the files are named
  "leaning-in-the-corner". The Blueprint label ("on the ropes") wins. The clip supports it:
  the hands hook back at 1.05–1.20 m, 0.04–0.21 m behind the pelvis and 0.83 m apart, which
  fits a straight top rope better than two corner ropes (inferred).
- 12147 → 12148 is an authored 20.0 cm step. 12148 → 12149 is 4.4 cm, and 12150 returns to
  12148 at 0.5 cm.

**24, stuck in the corner.** The CSV end codes 7 and 8 both lead to 24:

| Clip | Role | End code |
| --- | --- | --- |
| 12052 | enter (catalogued, not mapped) | 7 |
| 12056 | slumped loop | 7 |
| 12058 | exit from 12056 | 1 |
| 12057 | "other side" loop, bent over the turnbuckle | 8 |
| 12059 | exit from 12057, steps back 0.31 m | 1 |
| 12050 (= 12051) | hit while stuck, 6 updates | — |
| 12060 | 53 stagger out of a corner, 2.82 m doubled over | 3 → 51 |

- Every handoff is 1.3–4.5 cm. 11914 (no CSV) is 4.6 cm from 12056. 12063 (unidentified, end
  8) is sample-identical to 12057 at frame 0.
- The pelvis is 0.77 m (code 7) versus 0.94 m (code 8).
- Which entry leads to which loop, and the corner anchor and facing, are untraced
  (decision 9).
- No clip for **58/59** (pull out of the corner) was found.

**10, the turnbuckle** (deferred to increment 2; the facts are recorded):

| Group | Clips | Updates | End turn (engine) |
| --- | --- | --- | --- |
| Ring climbs | 12084 kind 1 (rope by rope), 12085 kind 2 (spring) | 40, 35 | ≈0°: on top facing out toward the post |
| Ring climbs | 12086 kind 3, 12087 kind 4 (both turn round) | 80, 65 | +179.3°: facing back into the ring |
| Apron climbs | 12094, 12096; mirrors 12093, 12095 (unmapped) | 52, 40 | ±49°, ±135° |
| Perch | 12092 (= 12091), 30-update loop | 30 | — |
| Climb-downs | 12090 (kinds 1–2, backward), 12089 (kinds 3–4, forward) | 29, 40 | — |
| Climb-downs | 12097/12098 (outside, to the apron) | 42 | — |

- These match MOVEMENT §7.1: 40/35/80/65 updates, a 0.85–0.89 m rise, apron climbs of 40–52
  and climb-downs of 29–42.
- Climb ends match 12092 at 2.3–4.2 cm; the perch → climb-down starts are 3.0–4.9 cm.
- 12088 (spring up and back down, 90 updates) has no state.
- 113–125 play per-move records, apart from the shared perch (12091 "121–125 dive
  approach").

## 7. Shared apron grapples (134/135, 156/157)

- **Roles and selectors.** The slot-map note on slot 154 traces one selector: the strike
  counter to slot 219 (apron attack to outside) puts the pair in 134/135 and plays engine
  animation **11890**. Slot 154 itself (156/157, ringside grapple at an apron opponent) plays
  move files 16870/16871. None of the six shared pairs (11890/11891, 13070–13075,
  12912–12915) has CSV timing, a map entry or a catalog placement.
- **Pairing evidence.** At zero placement the pairs read as one authored interaction. In
  kinds 1, 2, 3 and 5 the receiver drops 0.90 m to a lower surface; in kinds 4 and 6 it ends
  lying at its start level. But zero placement overlaps heavily: 44–329 core face pairs on
  8–23 frames. That is unlike front lock-up's single clean `[0, 0, 0.74]` m / 180°.
- **Sweep result.** A coarse BVH sweep tested 756 placements per pair: yaw 0/180, receiver
  y 0/+0.90 m, x ±0.4 m, z ±1.0 m. It finds **32–141 core-free placements per kind with hand
  contact and no unique optimum**. Four of the six "best" placements sit on the sweep
  boundary. Both heights and both yaws produce clean candidates, although the +0.90 m height
  is favoured 2:1.

**Conclusion:** these need a dedicated placement study with contact-frame semantics and
surface roles. That study is not part of increment 1, so keep the hooks explicit
(decision 10).

## 8. Running-`L` audit

1. **No No Mercy running-`L` state, slot or input exists in the traced data. This is a
   confirmed source gap.**
   - State 3's traced inputs are *A (104/105), B (running strikes), stick; whipped runner:
     A/B/L/R once near a corner*. `L` appears only in the whip counter.
   - No `nm-slot-map.csv` row has `L` in state 3.
   - Slot 208 / state 6 is R only. Its masters are 7770 Roll (15320, 236 records) and 7760
     Cartwheel (15321, 20 records).
   - No player-state or engine row mentions an evade, except 6 (evasion, R), 12105 (76 crouch
     dodge) and 11887 (104 roll-away dodge).
2. **The 20 `shared/running/running` GLBs contain no evade.** They are run start/cycle/stop
   by style, stop-with-turn, collisions, step-over and run-up.
3. **`unidentified/` holds a source-authored duck-around inside state 3:**
   - **11850** (engine CSV `used_by` = "state 3 step 4"; 25 updates, end 0) starts and ends
     in a run pose: 11.8 cm and 4.6 cm from the 11839 run cycle. It ducks (pelvis 0.74 m)
     while side-stepping 0.67 m to the wrestler's left, then rejoins the run line.
   - **11851** (CSV 15 updates, end 1, engine end turn 180°; no `used_by`) starts on 11850's
     frame 10 at **7.9 cm** in the same origin. Every other frame is 13.6 cm or more away.
   - 11851 rises and swings 1.38 m forward and back across the run line. It ends in 12519,
     turned −177.5° against the engine's 180° (7.8 cm).
   - Together, 11850 frames 0–10 → 11851 take 25 updates. They finish 1.38 m along the run
     line, 0.06 m off it, **facing back the way they came**. That is MOVEMENT/REVERSALS
     §7.5's "duck and move around behind the focused opponent, ending facing him".
   - What triggers step 4 is untraced, and only the left side is authored. Neither file has a
     catalog or map entry.

The running-`L` *input* stays a source gap. A VPG stand-in could use this existing source
step and its clips without a new numeric leaf (decision 8).

---

## 9. Rule status

| Item | Recovered source fact | Approved VPG design | Proposal (needs approval) | Unresolved |
| --- | --- | --- | --- | --- |
| Ring/apron/floor geometry | CSV rows (§2) | Rope walls in code; corner (±200) approach | Apron as a track (D5) | Skirt corner pieces, step heights, apron corners |
| C-Up routes 110/111 | Clip identities, CSV timing, GLB travel, step families | MOVEMENT §6.1 tap/hold routes; "use the first of each set" | 121xx K1/F1 + 12122/12128 (D1) | Kind selector |
| Location after a transit | Surface codes 1/2/3 exist | — | Per-clip code table (D2) | No location byte for engine clips |
| Step chaining | Shared-origin authoring (3.5–10.3 cm) | — | Re-base or concatenate (D3) | 12129 end-turn conflict |
| Apron facing and idle | Arrivals face the ring; 11745 matches them all | No auto-turn on the apron | 11745 idle, inward facing (D4) | Apron walk clip |
| Running transits | 11853 / 11854 slide-in, 11856 roll to apron | §4.7 triggers | D6 | Running C-Up clip |
| 112 | Fall clips, end codes, end turns | Entry list (§6.3) | Hook in increment 1 (D7) | Run-bit setter |
| Running `L` | No input or state; 11850/11851 duck-around clips | §7.5 behaviour | D8 | Trigger, side |
| 23/24 | Clips, CSV timing, continuity, stun types 9/2 | — | Tables (D9) | Anchor, facing, code-7/8 choice |
| Apron grapples | 11890 ← slot-219 counter | — | Keep gaps (D10) | Placement, timing, roles |
| Climbs/dives (10, 113–125) | Clips, timing, heights | §7 control rules | Increment 2 | Kind selector (flag 8 + profile bit) |

## Numbered decisions needed before Sol integrates Package H increment 1

1. **Increment-1 transit clips.** This set already *is* MOVEMENT §6.2's approved "use the
   first of each set" placeholder, now with verified identities:

   | Route | Clips |
   | --- | --- |
   | ring → apron (tap) | 12109 → 12110 |
   | ring → floor (hold) | 12109 → 12111 |
   | apron → floor | 12128 |
   | apron → ring | 12122 |
   | floor → apron (tap) | 12119 → 12120 |
   | floor → ring (hold) | 12119 → 12121 |

   - All are mapped and CSV-timed. Keep `// UNVERIFIED: MOVEMENT §6.2` for the untraced kind
     choice.
   - Exclude K2/K3/K5, F2, apron kinds 3–8, the 130xx set and 13024 until a selector exists.
   - Ask the coordinator to correct the 12121/12122–12126/11855/11857 labels in MOVEMENT
     §6.2.
2. **Location-code stand-ins.** Approve an explicit table, inferred from GLB end height and
   the geometry landing, and marked `UNVERIFIED`:

   | Location code | Clips |
   | --- | --- |
   | 3 (apron) | 12110, 12120 |
   | 2 (floor) | 12111, 12128 |
   | 1 (ring) | 12121, 12122, 11853 |
   | 0 (unchanged) | step clips 12109, 12119 |

   - This needs a home for engine-clip location codes, for example a narrow table beside
     `recoveryFallbacks` in `src/data/combat/animations.ts`.
3. **Step-chain playback.** Approve playing step 2 re-based on step 1's extracted root (or one
   concatenated playback), with step-1 end turns not applied (all 0 in the slice).
   - Hold versus tap is decided by the 8-update C-Up rule while step 1 plays.
   - Without this, every two-step transit pops 44–65 cm.
4. **Apron stance and facing.**
   - Adopt **11745** as the apron idle: loop, no root motion, CSV length 24. This needs a new
     catalog entry plus a map entry, `UNVERIFIED` role.
   - The wrestler faces the ring on the apron, with no auto-turn.
   - Tangential D-pad presses use the existing ±90° walk cycles at 3.0 u/upd, facing fixed.
   - Outward C-Up plays 12128's backward hop, so no turn is needed.
   - *Alternative:* stay on 12519 and accept 33–35 cm snaps on every apron arrival and
     departure.
5. **Apron and outside geometry model.**
   - Treat the apron as a one-dimensional track. The base is held at radial 265; the
     tangential range is clamped to ±178 (208 − 30), with the CSV's step triggers past 175.
     Sphere walls cannot fit the 74–77-unit standing sphere in 60 units.
   - Build floor walls from the CSV rows: skirt middle ±280 (0–90), posts, steps, barricade,
     aisle, far side and table box. Keep corner pieces and step heights as explicit gaps.
   - Defer MOVEMENT §6.4 corner continuation (new corner squares around the posts) to a later
     increment unless the user wants it now.
6. **Running transits.**
   - **(a) Run held into the skirt (155):** use **11853** (mapped), or 11854 (run-pose start;
     needs a catalog entry).
   - **(b) Running C-Up at rope contact (110):** reuse **12109 → 12110**, accepting a ~39 cm
     run-pose → stance snap at the start. The alternative is 11856 (run-pose roll onto the
     apron; needs a catalog entry).
   - Leave the source 154 roll-outs (11852, 13019) unused, as MOVEMENT §4.7 supersedes their
     triggers.
7. **Over the top (112).** Keep 112 as an explicit hook in increment 1. When enabled, the
   fall clips' end codes and engine end turns are verified (§5.1), and their location stand-in
   would be 2 (floor). 12145/12146 (apron/dazed landings) need their own location decision.
8. **Running-`L` stand-in.** Approve, `UNVERIFIED`, **L while voluntarily running → state 3
   step 4**: play 11850 frames 0–10, then 11851 (25 updates, ends facing back 1.38 m along the
   run line). This needs catalog and map entries for both files and a branch-at-frame
   playback.
   - Duck to the wrestler's left only, since that is the only authored side.
   - It never uses 6/208 or a new numeric leaf.
   - *Alternative:* keep the explicit `Missing running evade` gap.
9. **Corners 23/24.**
   - **23:** 12147 → 12148 loop → 12149 exit, with 12150 for hits.
   - **24:** 12052 → 12056 (code 7, slumped) → 12058, or 12057 (code 8, facing the
     turnbuckle) → 12059, with 12050 for hits and 12060 for the 53 stagger-out.
   - Supply the anchor rule: for example, base at the in-corner standing radius (56.6) facing
     the corner's outward/inward yaw, and the base so the hands meet the top rope for 23.
   - Supply the code-7 versus code-8 choice; 12052 needs a map entry.
   - *Alternative:* keep 23/24 as hooks until their entry rules (stagger into ropes/corner)
     are scheduled.
10. **Shared apron grapples (134/135, 156/157).** Keep the explicit gaps in increment 1 and
    schedule a dedicated placement study (surface roles, contact frames, timing stand-ins).
    Zero placement overlaps, and the coarse sweep has no unique optimum. Only 11890 has a
    traced selector.
11. **12129 and the style-6 kinds.** Record K5 (12129 → 12130/12131), F2 (12132 →
    12133/12134) and 12127 as probable movement-style-6 variants (end code 49 = style-6
    stance). Leave them out until style decoding is traced. Ask whether 12129's −81.2° CSV
    turn should be ignored when chaining; it breaks the 4.3 cm authored continuity.

The proposed identities, location codes, tables and gaps are in
[`proposed-catalog-manifest.json`](ring-positions-packet/proposed-catalog-manifest.json).
