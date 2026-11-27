# Climbs/dives, Irish whips/carries and shared apron-grapple placement source packet (Package H, increment 2)

Reviewed **2026-11-27** on top of `def2572d` with Blender 5.0.1 through Blender MCP (addon 1.8)
in a new scene, **`VPG Ring Positions Inc2 Review`** (collection `VPG_RingPositionsInc2Review`),
plus a headless GLB/CSV survey. The heavy BVH placement sweeps ran in the same Blender 5.0.1
build in background mode (`/opt/blender/blender -b --factory-startup`, nothing saved), using the
same harness. The packet supplies the evidence Sol needs before integrating Package H
increment 2: the shared apron-grapple placement study Increment 1 deferred (its decision 10), the
Irish whip and rope-rebound clips, the corner/carry/tree-of-woe audit, and the turnbuckle climbs,
perch, climb-downs, dives and taunts.

**Rule boundary.** This packet changes no catalog, map, schema, loader, test, runtime or combat
spec file. No repository GLB was edited and no `.blend` was saved. Only the new scene was created
and used; `Scene`, `VPG Ordinary Grapple Review`, `VPG Recovery Clip Review`,
`VPG Mat Source Review` and `VPG Ring Positions Review` were not touched. Verified source facts and
proposals are kept apart. Every placement, anchor, location code, timing stand-in and selector
proposed here needs user approval and an `UNVERIFIED` marker. **No placement carries `raw`**, and
every clip without a CSV row is marked `UNVERIFIED` in the manifest.

## Artifacts

| File | Purpose |
| --- | --- |
| [`analysis.json`](ring-positions-inc2-packet/analysis.json) | 116 surveyed GLBs: identities, CSV joins, end-turn sign check, whip chains and 12 → 3 handoff, rope rebounds, turnbuckle anchors, Austin/Rock slots, corner audit, apron-grapple kinematics, 43 transitions at four headings, and the recorded Blender study (`blender.*`) |
| [`proposed-catalog-manifest.json`](ring-positions-inc2-packet/proposed-catalog-manifest.json) | Proposed placements, timing stand-ins, anchors and pairings, plus the explicit gaps. Nothing is applied |
| [`scripts/glb_tools.py`](ring-positions-inc2-packet/scripts/glb_tools.py) | Headless GLB decoder (same forward kinematics as `src/data/combat/clips.ts`), unchanged from Increment 1 |
| [`scripts/survey.py`](ring-positions-inc2-packet/scripts/survey.py) | `python3 -I docs/animations/ring-positions-inc2-packet/scripts/survey.py` regenerates both JSON files (about 8 s). It embeds the recorded Blender results |
| [`scripts/inc2_review.py`](ring-positions-inc2-packet/scripts/inc2_review.py) | Blender harness: imports, BVH contact, surface-role feasibility, the background modes `sweep`, `refine`, `reps`, `whip`, `check` and `climb`, ring props and the sheet plan (`render_sheet(name)`) |
| [`scripts/build_sheets.py`](ring-positions-inc2-packet/scripts/build_sheets.py) | Stitches the raw renders into the JPEG sheets; `--delete-raw` removes them |
| [`apron_grapple_placements.jpg`](ring-positions-inc2-packet/screenshots/apron_grapple_placements.jpg) | 134/135 and 156/157 at their proposed or competing placements, over ring/apron/skirt/floor props |
| [`irish_whip_and_rebounds.jpg`](ring-positions-inc2-packet/screenshots/irish_whip_and_rebounds.jpg) | Whip start/release at the lock-up placement, 12 → 3, rope rebounds, the rope-hold counter, start variants |
| [`turnbuckle_climb_perch_dive.jpg`](ring-positions-inc2-packet/screenshots/turnbuckle_climb_perch_dive.jpg) | Climbs, perch, climb-downs, Austin/Rock dives and taunts in world ring coordinates at corner c0 |
| [`corner_tree_of_woe_audit.jpg`](ring-positions-inc2-packet/screenshots/corner_tree_of_woe_audit.jpg) | 62/63 tree of woe, 52 loop and drop, 25 stop-and-turn, slot-207 counters, unpaired whip clips |

**Conventions** (match `src/game/combat/animation.ts` and the earlier packets): metres in GLB
fields, game units (1 unit = 1 cm) in geometry; +Y up; a clip starts facing +Z; `rotate(v, yaw)`
is right-handed about +Y. Engine end turn = **−`end_turn_units` × 360 / 4096**. A placement is the
receiver root relative to the actor root in actor-local metres plus a yaw. Ring: ropes 230, apron
235–295 (centre line 265), skirt 280, rope corner (230, 230), post (280, 280), floor 0.90 m below
the ring surface (`nm-ring-geometry.csv`, MOVEMENT §2.6).

---

## 1. Identity and timing inventory

**All 116 GLBs have `asset.extras.animation_file == animations[0].extras.file`**, with zero
mismatches (`analysis.json inventory`).

| Family | GLBs | Engine CSV | Move timing | File map | Catalog | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `shared/irish-whip` | 27 | **0** | **0** | 0 | 27 | Whip start/release kinds, target variants |
| Whip candidates in `unidentified/` | 7 | 0 | 0 | 0 | 0 | 11995, 11997, 12835, 13036, 13038, 13040 (id adjacency), 15258 (named by similarity) |
| `shared/running/rope-rebounds` | 6 | 6 | 0 | 4 | 6 | 11955, 11957 unmapped |
| `shared/apron/grapples` | 12 | **0** | **0** | 0 | 12 | Six actor/receiver pairs |
| Apron grapple attempt 11902/11903 | 2 | 0 | 0 | 0 | 2 | — |
| Slot 154 pair 16870/16871 | 2 | 0 | 2 | 0 | 1 | Record 746; 16871 lives in `unidentified/` |
| `moves/ringside/pull-out-of-ring` | 4 | 0 | 4 | 0 | 4 | Sample-identical to apron kind 5 |
| `shared/turnbuckle/climbing` | 15 | 15 | 0 | 11 | 15 | — |
| `shared/turnbuckle/corner` | 17 | 12 | 0 | 13 | 17 | 11914, 12074, 12075, 12076, 12081 untimed |
| `moves/irish-whip/corner-counters` | 3 | 0 | 3 | 0 | 3 | Slot 207 (state 26) |
| 12055 (25), 12079 (→ 52) | 2 | 2 | 0 | 1 | 1 | 12055 has no catalog or map entry |
| Run cycles 11835/11839/11842/11843/11844 | 5 | 5 | 0 | 5 | 5 | Handoff references |
| Austin/Rock dives and taunts | 14 | 0 | 14 | 0 | 14 | Timed by their move records |
| **Total** | **116** | | | | | |

- **Sample-identical duplicates:** 11995 = 13036, 11996 = 13037, 11997 = 13038, 11998 = 13039,
  12912 = 16041 = 16043, 12913 = 16042 = 16044, 12050 = 12051, 12091 = 12092.
- **Timing gaps.** No Irish-whip clip (27 + 7 candidates) and no shared apron-grapple clip has a row
  in either CSV. That includes the whip start/release pairs that MOVEMENT/REVERSALS describe.
  Every timed clip in scope has a CSV length equal to its baked half-frames or one update longer
  (the approved hold rule).
- **End-turn sign (`end_turn_sign_check`).** Nine turned clips (|turn| ≥ 5°) were checked against
  their next-state reference pose. The engine convention wins on every sign-distinguishable one:
  the apron climbs 12093–12096 (error 0.9–3.9° against 84.7–96.2° for the raw CSV sign) and the
  outside climb-downs 12097/12098, which end in the **apron stance 11745** at 45.7° / −42.9° against
  engine 45.0° / −45.7° (raw sign off by 88.6–90.7°). 12055, 12086 and 12087 turn by about 180°
  and cannot tell the signs apart. `cc155344` holds.

## 2. Shared apron-grapple placement study (134/135, 156/157)

### 2.1 Source roles and what is traced

- REVERSALS §4.2: from the ringside floor, a grab on an opponent **standing on the apron** plays
  fixed slot **154** (pair 156/157). A grab on an opponent **in the ring, or also outside**, goes to
  134/135.
- Slot 154 plays record **746** (16870/16871): 38 / 45 half-frames, end codes 1 / 3 (51 doubled
  over), location code **2** (floor) for both.
- The strike counter of slot 219 (apron attack to outside) puts the pair in 134/135 and plays
  engine animation **11890** (slot-map note on 154; REVERSALS counter table). Its receiver is the
  apron attacker.
- Kind 5 (12912/12913) is sample-identical to records **717/718** "Pull out of ring, table": 47
  half-frames; actor end code 1, end angle 299.9; receiver end code 22 (lying face up), 359.3;
  location code 0. No slot-map category or slot uses them.
- No selector for kinds 2, 3, 4, 5 or 6 was found.

### 2.2 Kinematics (`apron_grapples`)

| Kind | Actor / receiver | Samples | Receiver | Height onset | Ending family |
| --- | --- | --- | --- | ---: | --- |
| 1 | 11890 / 11891 | 39 / 45 | standing 0.84 → doubled over 0.90 m lower | 14 | receiver = 16871 over the last 16 samples |
| 154 | 16870 / 16871 | 39 / 45 | standing 0.95 → doubled over 0.90 m lower | 14 | as kind 1 |
| 2 | 13070 / 13071 | 31 / 33 | standing → doubled over 0.90 m lower | 15 | — |
| 3 | 13072 / 13073 | 55 / 55 | standing → down on its level (f18–36) → face up 0.90 m lower | 15 | ≈ kind 5 (5.4 / 5.8 cm) |
| 5 | 12912 / 12913 | 48 / 48 | kneeling → down on its level → face up 0.90 m lower | 8 | ≈ kind 3 |
| 4 | 13074 / 13075 | 27 / 27 | standing → face down **on its own level** | 11 | ≈ kind 6 (6.2 / 5.1 cm) |
| 6 | 12914 / 12915 | 22 / 22 | standing → face down on its own level | 6 | ≈ kind 4 |

Every actor ends standing on its own surface. In kinds 1, 2, 3, 5 and 154 the receiver ends 0.90 m
below its start surface. Since the grabber is on the floor (§2.1), the receiver must start on the
ring/apron level: receiver **y = +0.90 m** in the actor frame. Kinds 4 and 6 fit either "receiver
on the ring/apron" (y = +0.90) or "both on the floor" (y = 0).

### 2.3 Method (`blender.apron_grapple_method`)

1. **BVH contact.** Blender `BVHTree` overlap of the two skinned meshes on every baked sample
   (actor frame f against receiver frame f, shorter clip held). *Core* is pelvis, abdomen, chest,
   neck, head and upper legs on both bodies. *Hand* is actor hand/fingers/forearm faces touching any
   receiver face. The contact window runs from 12 samples before the receiver's height onset to 4
   after it.
2. **Coarse sweep.** Yaw 0–345 in 15° steps, x −1.0…1.0 m, z −0.8…1.6 m in 0.1 m steps, receiver
   y 0 or +0.90: **25,200 placements per pair**. A placement survives with no core pair on any frame
   and hand contact on at least two sampled window frames.
3. **Surface roles.** For each survivor and each outward ring normal φ (5° steps), the study finds
   the actor radial interval satisfying three rules:
   - Every vertex more than 0.15 m below the ring/apron surface is outside the skirt (≥ 280), so
     the receiver reaches the floor only over the apron edge.
   - In every frame the receiver is on the ring/apron level, one supporting element (a foot when
     upright, the torso when lying) is on the platform (≤ 295).
   - On the same-level case, the actor's support also stays on the platform.

   "Apron" additionally puts the receiver's frame-0 pelvis at radial 235–295; "ring" puts it inside
   the ropes (≤ 230).
4. **Refinement** (±30° in 5° steps, ±0.25 m in 0.05 m steps) around each dominant band.
5. **Visual verification.** Every representative is rendered over ring/apron/skirt/floor props,
   using the feasible φ nearest 180° (actor facing the ring) and the middle of the radial interval.

### 2.4 Results (`blender.apron_grapple_study`, `apron_grapple_verdicts`)

| Kind | Clean (coarse) | y +0.90: surface-feasible / apron-start / max window frames | Refined band (max window contact) | Representative (yaw, x, y, z) | BVH, all frames | Verdict |
| --- | ---: | --- | --- | --- | --- | --- |
| 1 | 1590 | 385 / 203 / 17 | 325–355°, x −0.60…−0.15, z 0.75–0.95 | 340°, −0.35, +0.90, 0.85 | core 0; hands 19/45 (f0–18) | **hypothesis**; receiver on the apron (a ring start is infeasible) |
| 154 | 777 | 137 / 137 / 17 | 320–15°, x −0.45…0.05, z 0.35–0.70 | 345°, −0.20, +0.90, 0.65 | core 0; hands 23/45 (f1–23) | **hypothesis**; receiver on the apron. The y = 0 alternative reaches only 8 window frames |
| 3 | 2284 | 260 / **0** / 17 | 150–205°, x −0.25…0.25, z 0.95–1.25 | 175°, 0.00, +0.90, 1.15 | core 0; hands 39/55 (f0–38) | **hypothesis**; receiver starts **inside the ropes** (apron start −4.8 units) |
| 5 | 2328 | 375 / **0** / 13 | 150–200°, x −0.45…0.05, z 1.30–1.65 | 175°, −0.20, +0.90, 1.50 | core 0; hands 33/48 (f0–32) | **hypothesis**; receiver kneeling inside the ropes ("pull out of ring") |
| 2 | 1470 | 402 / 402 / 14 | A: 170–210°, x −0.15…0.35, z 0.75–1.10 / B: 75° | A: 190°, 0.10, +0.90, 1.00 / B: 75°, −0.30, +0.90, 0.25 | both core 0; hands 17 / 18 | **not uniquely placeable**: two disjoint bands 115° apart, B with the higher window contact (16 against 14) |
| 4 | 2025 | 1107 / 1094 / 11 | 10 coarse clusters at y +0.90, 5 at y 0 | A: 5°, −0.25, +0.90, 0.65 / B: 15°, −0.60, 0, 0.55 | both core 0 | **not uniquely placeable**; surface role open |
| 6 | 1133 | 761 / 749 / 8 | 7 coarse clusters at y +0.90 | A: 220°, 0.15, +0.90, 1.25 / B: 305°, −0.25, +0.90, 0.85 | both core 0 | **not uniquely placeable** |

What this shows:

- **Surface roles are decidable for five of the seven pairs.** Kinds 1 and 154 have the receiver
  on the apron, matching record 746's location codes and the slot-219 counter. Kinds 3 and 5 have
  the receiver inside the ropes: no apron start satisfies the edge rules, and kind 5 is literally
  the "pull out of ring" record.
- **The surviving bands are broad (30–55° of yaw, 0.3–0.5 m)**, so the four proposed placements
  are `hypothesis`, not `likely`. Each is the visually correct reading inside one connected band at
  its refined maximum. The sheet shows the grab, the pull over the edge, and the landing at floor
  level with no body interpenetration.
- **Kinds 2, 4 and 6 cannot be uniquely placed** without gameplay context. Kind 2 has two disjoint
  clean bands. Kinds 4 and 6 also leave the surface role open.
- **The y component is a surface-height difference** (actor on the floor, receiver on the
  ring/apron level). In the engine each wrestler's base y comes from his location, so a loader
  should take x, z and yaw from the placement and y from the surfaces (decision 1).
- **11902/11903 apron grapple attempt:** 11903 starts in the apron stance 11745 (6.4 cm);
  11902 starts 13.0 cm from it. Neither has a CSV row (Increment 1 §4).

## 3. Irish whips, rebounds, catches, carries and corner setup

### 3.1 Whip identities and pairing (`irish_whip.pairs`, `end_poses`)

| Pair | Samples | Start pose | End |
| --- | --- | --- | --- |
| **11981 / 11982** start | 29 / 29 | **continues the lock-up end** (11905/11906: 6.9 / 3.0 cm) | release handoff pose |
| **11983 / 11984** release | 26 / 18 | 11981/11982 end, same origin (5.8 / 11.5 cm) | 11983: 12519 turned −178.4° (5.6 cm); 11984: running |
| 11986 / 11985 release kind 3 / target kind 6 | 20 / 20 | as the release | 11985 stumbles sideways (4.2, 6.0 u/upd) |
| 11987 / 11988 release kind 2 / target kind 7 | 28 / 27 | as the release | 11988 face down (9.6 cm); 11987 low |
| 11989 / 11990 start kind 3 | 93 / 93 | = 11981 / 11982 start (0.0 cm) | both 12519 (2.5 / 3.2 cm) |
| 11991 / 11992 start kind 2; 11993 / 11994 start kind 4 | 35, 99 | a different start pose (16 / 52 cm from the lock-up end) | kind 4 both 12519 |
| 11995 / 11996, 11997 / 11998, 11999 / 12000, 12823 / 12824 | 47/61, 49/55, 45/51, 49/51 | = 11981 / 11982 start | target ends 0.90 m lower face up / 0.90 m higher face up / doubled over / on all fours |
| Unpaired: 12001, 12002, 12825, 12826, 12834, 12835, 15258 | — | 22–144 cm from any whip, run or stance pose | roles untraced |

- State 11's sample animations name **start kinds 2 and 4**. State 12's name **target kinds 6, 8,
  10 and 11** (11985, 12001, 12825, 12826). No other selector exists.
- **Timing: `UNVERIFIED`.** No whip clip has a CSV row. The manifest uses the GLB played
  half-frames as a stand-in.

### 3.2 Placement: the whip inherits the lock-up placement (`blender.whip_study`)

- At the approved front lock-up placement **[0, 0, 0.74] m / 180°**, the 11981/11982 start is
  clean: core 0 on 29/29 frames, hand contact on **29/29**.
- An independent whip sweep (yaw 15°, 0.1 m) puts the maximum-contact band at 180–195°,
  x 0–0.1, z 0.7–0.8. That band contains the lock-up placement.
- Together with the lock-up continuity (6.9 / 3.0 cm), this supports **`likely`** for 11982.
- The release inherits it through shared-origin authoring: 2 core face pairs on frame 0 only, hands
  on frames 0–15, then the target leaves (`likely`).
- 11985 and 11988 are `hypothesis`: 10 and 11 core faces on 3 and 8 frames.
- 11989–11994 are also clean at the lock-up placement. 11995/11996, 11997/11998, 11999/12000 and
  12823/12824 throw the target through the whipper there (21–36 core faces), so they need their own
  setup and are held back.

### 3.3 Release kinematics and 12 → 3 (`irish_whip.run_handoff`)

- 11983 turns the whipper 180° while releasing (ends in 12519 at −178.4°). The stand-in engine end
  turn is 180° (no CSV).
- 11984 ends running at **9.7 u/upd**, between run levels 0 and 1 (9.0 / 10.5). Its last pose is
  the 11839 run cycle at its loop frame (18 ≡ 0) within **5.4 cm at 2.8°**. So the whipped runner
  hands off to state 3's ordinary cycle with no turn, and code speed continues.
- 11843/11844 ("run during a move") match worse (22–47 cm).

### 3.4 Rope rebounds (4) and the first-rope counter (`rope_rebounds`)

| Clip | CSV updates | End code / turn | Map | Role |
| --- | ---: | --- | --- | --- |
| 11953 | 5 | 0 / 0 | yes | in |
| 11954 | 13 | 12 / −0.4 (engine +0.4) | yes | out; 6.5 cm into 11839 at 0.1° |
| 11955 | 5 | 0 / 0 | **no** | counter in |
| 11956 | 34 | 1 / 0 | yes | holding the ropes; ends in 12519 (0.0 cm) |
| 11958 | 14 | 0 / 0 | yes | state 4 step 5, turning round |
| 11957 | 17 | 52 / 4.6 | **no** | "ropes", 0.75 m forward travel; no traced role |

The in → out handoff is a 171° snap, which is MOVEMENT §4.3's "snaps to face inward". With the
snap applied it is 15.2 cm (11.9 re-based).

### 3.5 25/26, whip catches 91/92, carries 89, 58–63 (`corner_and_whip_counters`)

- **25 stop and turn:** 12055 (CSV 17 updates, engine turn 180°) ends in 12519 at 179.1° within
  4.4 cm. It has no catalog or map entry (`unidentified/`).
- **26 corner counter attack:** plays the runner's own slot 207. Austin and Rock both use master
  7730 Boot to Face (15341, record 1113, 33 half-frames, end code 1). The record's receiver field
  (15342) is the neighbouring Sling Over record.
- **91/92 whip catch:** both rosters' slots 86–93 resolve to timed move records (e.g. Austin
  86/87 Monkey Toss, Rock 90/91 Powerslam; `austin_rock_slots`). They belong to the move system,
  not to this packet's gaps.
- **62/63 tree of woe:** 12074 / 12075 (65 / 65 samples, **no CSV**).
  - The lock-up placement overlaps (76 faces on 23 frames). The whip-mode sweep optimum
    **180°, (−0.20, 0, 0.80)** is clean on 65/65 frames with hands on 56 (`hypothesis`).
  - Frame 0 does not continue the lock-up end (13.7 / 47 cm).
  - 12075 ends on the 52 loop 12076 (1.5 cm); 12076 wraps at 0.8 cm and hands to 12081 at
    0.0 cm, which ends face down (9.7 cm).
- **58/59, 60/61 and 89/90:** no clip identified. 60/61 are untraced states. 89 is entered from a
  lock-up record flag (0x800 / 0x1000), and no shared "to a corner / to the ropes" clip exists.

## 4. Turnbuckle (10), perch, climb-downs, dives and taunts

### 4.1 Ring climbs and the top-turnbuckle anchor (`turnbuckle.ring_climbs`, `blender.climb_post_clearance`)

The perch 12092 has its pelvis at 1.77 m and its feet at **1.38 m, 0.08 m above the 1.30 m
rope-band top**. Every climb rises 0.85–0.89 m and ends within 2.1–4.7 cm of 12092.

| Clip | Updates | Feet end (fwd) | Start radius putting the feet on the rope corner | Feet past the corner from d0 = 56.6 | Perch facing | Closest approach to the post axis (d0 = 43.8 / 56.6 / 73.5) |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| 12084 kind 1 | 40 | 0.63 m | 63.2 | 6.6 | out (engine −0.7°) | 0.2 / **7.9** / 24.9 cm (right hand) |
| 12085 kind 2 | 35 | 0.68 m | 68.1 | 11.5 | out | 23.6 / 29.9 / 42.1 cm |
| 12086 kind 3 | 80 | 0.70 m | 70.3 | 13.7 | in (179.3°) | 0.7 / **0.9** / 1.9 cm (right lower leg / foot) |
| 12087 kind 4 | 65 | 0.67 m | 67.2 | 10.7 | in (179.3°) | 0.8 / **0.4** / 14.7 cm (right hand) |

- The feet-on-the-rope-corner start radius (63–70 units) falls between the "standing" (56.6) and
  "refuse a diagonal run" (73.5) in-corner radii.
- From **d0 = 56.6** every climb perches 6.6–13.7 units past the rope corner, on the 70.7-unit
  turnbuckle segment toward the post. In kinds 1 and 4 the right hand reaches the post (0.4–7.9 cm
  from its axis), as if gripping it.
- **Kind 3 (12086) passes its lower leg within 0.9–1.9 cm of the post axis** at every tested
  radius. It would clip any post thicker than about 4 cm.

### 4.2 Apron climbs (`turnbuckle.apron_climbs`)

The study solved, for each apron climb, the start on side 0 (facing the ring) that puts its perched
feet on the rope corner:

| Clip | Updates | Map | Solved start (tangential, radial) | Perch facing (world) | Post clearance from (178, 265) |
| --- | ---: | --- | --- | --- | --- |
| 12093 (→ c0) | 52 | no | **177.4, 265.2** | −135.7° = in | 1.3 cm (right foot) |
| 12094 (→ c3) | 52 | yes | **181.4, 263.8** | in | 2.5 cm (left foot) |
| 12095 (→ c3) | 40 | no | 186.7, 277.8 | out | 27.5 cm |
| 12096 (→ c0) | 40 | yes | 187.6, 277.3 | 44.3° = out | 47.3 cm |

Apron kind 1 (12093/12094) is authored for a start exactly on the **apron centre line (265, within
1.2 units)** at the **178-unit tangential limit** (within 3.4). Started there, kind 2 perches 12–13
units inside the corner. Kind 1's foot also passes within 1.3–2.5 cm of the post axis.

### 4.3 Perch facing and climb-downs (`turnbuckle.climb_downs`)

These use a perch with the feet on the rope corner.

| Clip | Perch facing | Landing pelvis (units) | End | End reference |
| --- | --- | --- | --- | --- |
| 12090 (kinds 1–2) | out | (181, 174) ring, backward | faces the corner | 12519, 3.1 cm |
| 12089 (kinds 3–4) | in | (169, 184) ring, forward | faces the ring centre | 12519, 6.5 cm |
| 12097 | in | (262, 189) **side-1 apron** | faces the ring (−90°) | **11745**, 4.5 cm @ 45.7° |
| 12098 | in | (171, 260) **side-0 apron** | faces the ring (179.3°) | **11745**, 6.3 cm @ −42.9° |

The outside climb-downs land on the two adjacent aprons in the apron stance facing the ring, but
only from an **in-facing** perch. From an out-facing perch (apron kind 2) they land facing along
the apron. No clip covers that case.

### 4.4 Austin/Rock dives and taunts (`austin_rock_slots`, `dives_and_taunts`)

| Slot | Austin | Rock | Record timing | Start vs perch 12092 | GLB end |
| --- | --- | --- | --- | --- | --- |
| 256 / 263 | 16566 Double Axe Handle | same | 1602: 42 hf, t11 12 → t12 26 (15-update flight) | 3.8 cm | standing at ring level, 0.50 m forward |
| 257 | 16572 Flying Clothesline | (none) | 1605: 42 hf, t11 15 → t12 25, end 21 | 4.3 cm | lying face down, 1.55 m forward |
| 261 | 16635 Back Elbow Drop | 16643 Knee Drop | 1616: 28 hf, t11 8 → t12 28 / 1623: 26 hf, t11 8, **t12 255** | 5.2 / 13.6 cm | 16635 low (0.72 m); 16643 **ends airborne at 1.76 m** |
| 264 | 16602 Body Splash | 16643 Knee Drop | 1617: 25 hf, t11 8, **t12 255** | 9.9 cm | 0.86 m |
| 233 (top-rope taunt) | 17147 Taunt 005 | 17144 Taunt 004 | 1475: 82 hf / 1474: 119 hf; end code 9; **location code 4** | 3.2 cm | back on the perch (7.6 / 9.6 cm) |
| 234 (apron taunt) | 17153 Taunt 001 | same | 1484: 49 hf, end code 1 | **11745 apron stance, 5.2 cm** | static |
| 270 / 271 / 272 | 16817 / 16820 / 16822 | 16820 (271) | 1659 / 1663 / 1665 (271/272 location 2) | 12519 6.4 cm / 11745 3.4 cm / — | lying (floor for 271/272) |

- `nm-move-timing.csv` covers every Austin/Rock dive and taunt through its attacker row.
  `nm-engine-animations.csv` covers none.
- Each dive starts from the perch (3.8–13.6 cm). The raw GLB travel is short (0.35–1.55 m)
  because the reach and vertical speed are code-driven (MOVEMENT §7.3, §5.5).
- Knee Drop and Body Splash have **t12 = 255**: their flight is open-ended and the attacker clip
  stops in the air. Their landing rule is untraced.
- For single-actor records, the receiver field names a neighbouring record's clip (for example
  16567 under Double Axe Handle).

## 5. Transitions and multi-heading continuity (`transitions`)

43 handoffs were played with the engine's root-motion semantics at headings **0°, 90°, 180° and
275°**. Every number was identical at all four headings, so the poses chain the same way on every
side and corner. *As-is* is today's `AnimationPlayer` (the next clip's frame-0 pelvis offset is
kept). *Re-based* puts the next clip's frame-0 pelvis on the extracted root.

| Handoff | As-is cm | Re-based cm |
| --- | ---: | ---: |
| lock-up end → whip start (actor / whipped) | 6.9 / 3.0 | 7.3 / 3.6 |
| **whip start → release (actor / whipped)** | **61.5 / 25.1** | 6.6 / 7.0 |
| whip release → run 11839 (12 → 3) | 29.3 | 11.3 (5.4 at the loop frame, 2.8°) |
| whipper release → 12519 (180° stand-in) | 64.8 | 5.8 |
| rebound in → out (180° snap) / out → run | 15.2 / 10.7 | 11.9 / 13.1 |
| counter in → rope hold (180° snap) / hold → 12519 | 26.6 / 3.0 | 18.1 / 0.0 |
| 12055 → 12519 (engine 180°) | 6.6 | 4.6 |
| ring climbs → perch | 2.1–4.7 | 2.1–5.0 |
| apron climbs → perch | 2.8–5.6 | 2.0–6.0 |
| perch → climb-downs | 3.0–4.9 | 2.3–5.3 |
| climb-downs → 12519 / 11745 | 2.9–6.7 | 3.8–6.7 |
| perch → dives (16566, 16572, 16635 / 16643, 16602) | 4.0–6.4 / 13.9, 10.1 | 4.0–7.0 / 14.3, 10.6 |
| perch ↔ top-rope taunts | 4.3 → 7.6–9.6 | same |
| 11745 → apron taunt 17153 / dive 16820 / attempt 11903 | 7.1 / 4.9 / 7.0 | 7.1 / 3.9 / 6.4 |
| 12075 → 52 loop 12076 / 12076 → 12081 | 5.5 / 0.0 | 0.8 / 0.0 |

The whip start → release and release → stance handoffs reproduce Increment 1's §5.2 finding. A
step authored in its predecessor's origin pops by the predecessor's travel (25–65 cm) unless it is
re-based or concatenated.

---

## 6. Rule status

| Item | Recovered source fact | Approved VPG design | Proposal (needs approval) | Unresolved |
| --- | --- | --- | --- | --- |
| Apron grapples 134/135, 156/157 | Slot 154 = record 746 (location 2/2); 11890 ← slot-219 counter; kind 5 = records 717/718 | — | Surface roles + hypothesis placements for kinds 1, 154, 3, 5 (D1); timing stand-ins (D3) | Kinds 2/4/6 placement and selectors (D2); timing for 1–4, 6 |
| Irish whip 11/12 | 27 identities; chain authoring; state sample animations | REVERSALS §3.5, MOVEMENT §4.5 | 11981/11982 → 11983/11984 at the lock-up placement, re-based chain, GLB lengths (D5) | Timing, end turns, kind selectors (D6) |
| 12 → 3 | 11984 ends in the 11839 cycle at 9.7 u/upd | Forced run shares 3/4 | Hand off at the loop frame, no turn (D5) | Control after a rebound (open) |
| Rope rebound 4 | 11953/11954/11955/11956/11958 timed | §4.3 phase rule | Clip roles as listed (D7) | 11957 role; 11955 map entry |
| 25 / 26 | 12055 timed (180°); slot 207 records | REVERSALS §7.3 | 12055 catalog/map entry (D8) | — |
| Turnbuckle 10 | Climb/perch/climb-down clips, timing, end turns | MOVEMENT §7.1–7.2 control rules | d0 = 56.6, apron start (178, 265), facing and climb-down pairing (D9, D10) | Post radius; out-facing outside climb-down |
| Dives / taunts | Austin/Rock slots, record timing, flight frames | MOVEMENT §7.3–7.5 | Start from the perch anchor (D11) | t12 = 255 landing; location code 4 |
| Tree of woe 62/63 | Clips, 52 loop/drop continuity | REVERSALS §4.2 (L option) | Hypothesis placement, GLB lengths (D12) | Corner anchor, timing |
| 58/59, 60/61, 89/90 | States only | — | Keep gaps (D13) | Clips |

## Numbered decisions needed before Sol integrates Package H Increment 2

1. **Apron-grapple surface roles and placements (kinds 1, 154, 3, 5).** Approve, marked
   `UNVERIFIED`:
   - **Kind 1 (11891)**: yaw 340°, (−0.35, +0.90, 0.85), receiver on the apron.
   - **Slot 154 (16871)**: yaw 345°, (−0.20, +0.90, 0.65), receiver on the apron.
   - **Kind 3 (13073)**: yaw 175°, (0.00, +0.90, 1.15), receiver inside the ropes.
   - **Kind 5 (12913)**: yaw 175°, (−0.20, +0.90, 1.50), receiver inside the ropes.
   - All are `hypothesis`, with no `raw`. The y component is the surface difference: the loader
     takes x, z and yaw from the placement and each wrestler's base y from his location.
   - *Alternative:* keep explicit gaps for all six pairs.
2. **Kinds 2, 4 and 6 stay explicit gaps.** They cannot be uniquely placed: kind 2 has two disjoint
   clean bands; kinds 4/6 have 7–10 clusters and an open surface role.
   - Supply either the selector (receiver posture or location per kind) or the intended surface
     role (receiver on the apron, or both on the floor) before any placement is chosen.
3. **Apron-grapple timing stand-ins.** None of the 12 clips has a CSV row.
   - Approve GLB played half-frames as the length, `UNVERIFIED`.
   - Receiver location stand-in 2 (floor) for kinds 1, 2, 3, 5; unchanged for kinds 4/6.
   - Kind 5 may borrow its identical records 717/718 (47 half-frames; end codes 1 and 22, the
     receiver lying face up).
4. **Slot 154 (156/157).** Adopt record 746 (16870/16871, 38/45 half-frames, location 2/2) with the
   decision-1 placement. 16871 needs a catalog entry, since it lives in `unidentified/`. 16870 is
   catalogued as `unused-special`.
5. **Irish whip 11/12.**
   - Play 11981/11982 from the lock-up at the approved placement [0, 0, 0.74] / 180°
     (11982 `likely`), then 11983/11984 **re-based on the extracted root**. As-is pops are 61.5 / 25.1 cm.
   - Use GLB lengths (28 / 28, then 25 / 17 half-frames), `UNVERIFIED`.
   - Apply a 180° end turn to 11983 (`UNVERIFIED`; GLB −178.4°).
   - Hand 11984 to the 11839 run cycle at its loop frame with no turn, keeping the code run speed.
6. **Whip variants stay out** until selectors are traced: start kinds 2/3/4, release kinds 2/3 with
   target kinds 6/7, the 11995–12000/12823 pairs and the unpaired 12001/12002/12825/12826/12834/15258.
   Record the pairing table as identity evidence only.
7. **Rope rebound clips.**
   - Confirm 11953 (in, 5) → 11954 (out, 13) with the §4.3 inward snap.
   - Use 11955 → 11956 for the B/L/R first-rope counter. 11955 needs a map entry.
   - Use 11958 for state 4 step 5.
   - Leave 11957 unassigned.
8. **25 / 26.** Give 12055 a catalog and map entry for state 25 (17 updates, engine 180°, verified).
   State 26 plays the runner's slot 207 from its move record. No new clip is needed.
9. **Turnbuckle anchor and post.**
   - Ring climbs: the frame-0 pelvis sits on the inward diagonal at the in-corner standing radius
     **56.6**, which perches the feet 6.6–13.7 units past the rope corner.
   - Apron climbs: start on the apron centre line at the **178** tangential limit.
   - Decide the post treatment: kind 3 (12086) passes 0.9 cm and apron kind 1 passes 1.3–2.5 cm
     from the post axis. Either accept visual clipping, use no post collision, or prefer other kinds.
10. **Perch facing and climb-down pairing.**
    - Facing out: kinds 1/2 and apron kind 2. Facing in: kinds 3/4 and apron kind 1.
    - Climb-downs: 12090 from facing out, 12089 from facing in, and 12098/12097 from facing in by
      apron side (side 0 / side 1).
    - Choose a rule for an R-cancel from an out-facing apron perch: turn 180° then 12097/12098, or
      climb down into the ring with 12090.
11. **Dives and taunts.**
    - Start every perch dive and taunt from the perch anchor. Use record lengths and t11/t12 flight
      frames from `nm-move-timing.csv`.
    - Supply the landing rule for t12 = 255 dives (16643, 16602), whose attacker clip ends airborne.
    - Decide what taunt location code 4 means (proposal: stay perched).
12. **Tree of woe 62/63.** Adopt 12074/12075 at the `hypothesis` placement 180°, (−0.20, 0, 0.80)
    with GLB lengths (64 / 64), `UNVERIFIED`, then 12076 loop → 12081 drop. The corner anchor
    (where the pair stands relative to the turnbuckle) still needs a rule.
13. **58/59, 60/61 and 89/90 stay explicit gaps.** No source clip was identified. 89 is entered
    from a lock-up record flag, with no shared carry clip.
14. **End-turn sign.** Keep the `cc155344` engine convention. It is re-confirmed on every
    sign-distinguishable turned clip here, including both outside climb-downs into 11745.

The proposed placements, timing stand-ins, anchors, pairings and gaps are in
[`proposed-catalog-manifest.json`](ring-positions-inc2-packet/proposed-catalog-manifest.json).
