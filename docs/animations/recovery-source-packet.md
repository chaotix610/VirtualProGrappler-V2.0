# Recovery, stun, lying and get-up source packet (Package E)

Reviewed **2026-11-27** with Blender 5.0.1 through Blender MCP (addon 1.8) in a new scene,
**`VPG Recovery Clip Review`**, plus a headless GLB/CSV survey. This packet supplies the
animation identity, timing, trajectory, continuity and missing-rule evidence that
[IMPLEMENTATION-PLAN.md](../IMPLEMENTATION-PLAN.md) Package E requires for every hook in
`RecoveryOptions` (`src/game/combat/recovery.ts`): states **49, 50, 51, 52, 79 and 153**.

**Rule boundary:** this packet changes no catalog, map, loader, test or runtime file
(`data/animations/animations.json`, `data/animations/animation-file-map.json`, `src/`,
`tests/`). No repository GLB and no existing Blender scene was modified. Every timing,
selector or end-code value proposed below is a stand-in that needs user approval and an
`UNVERIFIED` marker. Verified source facts and proposals are kept in separate columns.

## Artifacts in this packet

| File | Purpose |
| --- | --- |
| [`analysis.json`](recovery-source-packet/analysis.json) | Machine-readable inventory of 275 candidate GLBs (embedded ids, map/CSV joins, baked samples, root travel, pelvis height, posture, loop wrap), end-code→pose matching over 645 lying entries, stun/get-up/roll continuity, end-turn sign check, Blender visual classification |
| [`proposed-catalog-manifest.json`](recovery-source-packet/proposed-catalog-manifest.json) | Narrow proposed `animation-file-map.json` identity additions, timing stand-ins and per-hook playback tables awaiting approval |
| [`scripts/glb_tools.py`](recovery-source-packet/scripts/glb_tools.py) | Headless GLB decoder (same forward kinematics as `src/data/combat/clips.ts`) and posture descriptors |
| [`scripts/survey.py`](recovery-source-packet/scripts/survey.py) | Reproducible survey: `python3 -I docs/animations/recovery-source-packet/scripts/survey.py` regenerates `analysis.json` (about 10 s) |
| [`scripts/recovery_review.py`](recovery-source-packet/scripts/recovery_review.py) | Blender 5.0.1 import and Workbench render script (creates and uses only the `VPG Recovery Clip Review` scene) |
| [`scripts/build_sheets.py`](recovery-source-packet/scripts/build_sheets.py) | Stitches renders into the JPEG sheets and deletes the raw PNGs (`--delete-raw`) |
| [`screenshots/stun_50_51_52_loops.jpg`](recovery-source-packet/screenshots/stun_50_51_52_loops.jpg) | 50/51/52 waiting and recovering candidates, side and front-left views |
| [`screenshots/lying_49_poses_by_end_code.jpg`](recovery-source-packet/screenshots/lying_49_poses_by_end_code.jpg) | All 28 lying poses, labelled by the end code each one serves |
| [`screenshots/getup_79_chain.jpg`](recovery-source-packet/screenshots/getup_79_chain.jpg) | 12603 landing, then lying→kneel (face up, face down, sitting, all fours), the kneel hold and both kneel→stand clips |
| [`screenshots/getup_79_slow_and_full_variants.jpg`](recovery-source-packet/screenshots/getup_79_slow_and_full_variants.jpg) | Slow "step 2–4" get-ups and the two 100-update full get-ups that end dazed |
| [`screenshots/roll_153_candidates.jpg`](recovery-source-packet/screenshots/roll_153_candidates.jpg) | 153 roll family (top and feet views over a 0.5 m grid; red = engine +X, blue = facing +Z) and the four posture rolls |

Render conventions: the side view is from the wrestler's left (engine +X), so a wrestler
facing +Z faces **left** in the image. The top view puts the facing direction (+Z) up and
engine +X on the **left**. Each clip shows its raw baked root travel.

**Measurement conventions** (match `src/game/combat/animation.ts`): metres; +Y up;
wrestlers face +Z; `rotate(v, yaw)` is the right-handed rotation about +Y.

- **render:** the maximum joint distance between the pose the engine draws on clip A's
  last update (`localJoints()`) and clip B's first update rotated by A's end turn.
  `body.position` carries over between them.
- **shape:** the same distance after removing both pelvises' horizontal positions.

All continuity numbers are heading-invariant: a spot check at 0°, 90°, 180° and 275° gave
identical values, for example 12153→12171 = 14.23 cm at every heading.

---

## 1. Identity and CSV timing inventory

**Identity:** I indexed all 5,789 GLBs under `assets/animations/` by their embedded fields.
Every file has `asset.extras.animation_file == animations[0].extras.file`, with zero
mismatches. That includes all 275 candidates under `shared/ground/{getting-up,lying,rolling,picking-up}`,
`shared/hit-reactions`, `shared/turnbuckle`, the dazed and doubled-over stances, and four
`unidentified/` get-up files. Of the 275:

- 147 are both mapped and CSV-timed.
- 34 have a CSV row but no map entry. Most are hit reactions or staggers outside E. The
  relevant ones are 12162 and 12163.
- 94 have neither. They include all 66 pick-up clips (owned by 56/57, outside E), the
  tree-of-woe set, the lying poses for codes 44–47 and the sitting and all-fours get-ups.

**Timing:** `nm-move-timing.csv` has **no** rows for any clip below. The CSV column means
`nm-engine-animations.csv`. Baked half-frames are export measurements, never gameplay
clocks. Where the CSV is one update longer, the approved rule applies: hold the final
sample. Root travel is the GLB pelvis delta `(dx, dy, dz)` in metres. CSV travel summaries
disagree in sign or magnitude for several clips (for example 12153 is CSV `z +10` versus
GLB `+0.30`, and 12060 is `−238` versus `+2.82`). The approved precedence is GLB motion.

### Stun clips (`stunPlayback`: 50 / 51 / 52)

| File | Catalog id | Role (evidence) | Map | CSV length / end code → state | Baked hf | Root travel m | Loop wrap cm | Entry evidence |
| ---: | --- | --- | :-: | --- | ---: | --- | ---: | --- |
| 12556 | `dazed-on-the-feet-kind-1` | 50 waiting, style A | ✓ | 54 / 4 → 50 | 54 | (0, 0, −0.01) | 3.8 | 12003/12006 (end 4) land at f0, 3.2 cm shape; 12162/12163 land at f54, 3.2 cm (sign-corrected turn, §6) |
| 12557 | `dazed-on-the-feet-kind-2` | 50 recovering, style A | ✓ | 25 / 1 → 48 | 24 | (0, −0.04, −0.14) | — | 12556 last → f0 = 8.7 cm; end → 12519 = **3.2 cm** (rootMotion true) |
| 12558 | `dazed-on-the-feet-kind-3` | 50 waiting, style B | ✓ | 22 / 4 → 50 | 22 | (0, 0, 0) | 0.0 | 12145/12146 (ring falls, end 4) land at f0, 3.6 cm; `nm-player-states` sample for 50 |
| 12559 | `dazed-on-the-feet-kind-4` | 50 recovering, style B | ✓ | 13 / 1 → 48 | 13 | (0, 0.01, −0.09) | — | 12558 → f0 = 0.0 cm; end → 12519 = 28.8 cm (upright square stance, not 12519) |
| 12562 | `doubled-over-after-a-move` | 51 waiting, one-shot | ✓ | 19 / 0 → 48 | 18 | (0, −0.01, −0.23) | **58.0** (not a loop) | All 16 end-code-3 engine clips land at f0, ≤ 11.2 cm (8.4 cm for the turned staggers 12542/12544/12546 with the corrected sign); 39 move receivers with end 3, median 9.6 cm |
| 12563 | `doubled-over-after-a-move-straightening-up` | 51 recovering | ✓ | 7 / 1 → 48 | 7 | (0, 0.08, −0.01) | — | 12562 last → f0 = 4.3 cm shape. Pelvis authored at z = −0.29…−0.30 m, so the step into 12519 jumps 29–30 cm |
| 12075 | `hung-upside-down-in-the-corner` | 63 receiver → 52 | — | **absent** | 64 | (0.01, 0.10, 0.04) | — | End → 12076 = 0.0 cm (M9 corner hang) |
| 12076 | `hanging-upside-down-in-the-corner` | 52 waiting | — | **absent** | 44 | (0, 0, 0) | 0.8 | 12079 (strike while hanging, end 10) lands at 0.3 cm; 12075 at 0.0 cm |
| 12081 | `hanging-upside-down-in-the-corner-dropping-down` | 52 recovering | — | **absent** | 28 | (0.22, −0.68, 0.59) | — | 12076 last → f0 = 0.0 cm. Ends face down; the best lying pose is 12878 (code 21) at 1.5 cm after −155° yaw |

### Lying clips (`lyingPlayback`: 49)

| Files | Catalog ids | Map | CSV | Baked hf | Evidence |
| --- | --- | :-: | --- | --- | --- |
| 12877–12900 | `lying-on-the-mat-pose-1…24` | ✓ | lengths 20–45; **end code = 19 + pose number** (20…43), each returning to 49 | 20–44 | Static loops (wrap ≤ 4.3 cm, zero travel); `used_by` = "49 lying pose (end code = pose)" |
| 12202 / 12227 / 12520 / 12521 | `lying-on-the-mat-pose-25/26/27/28` | — | **absent** | 42 / 42 / 30 / 30 | Sitting / all fours / face up / face down; static (wrap 0.7 / 1.0 / 0.0 / 0.0 cm) |
| 12218 / 12243 | `rolling-on-the-mat-kind-2/4` | ✓ | 15 / end 44; 15 / end 45 | 14 / 14 | CSV-timed sitting and all-fours idles (wrap 12.1 / 4.9 cm) |
| 12204 / 12229 | `rolling-on-the-mat-kind-1/3` | ✓ | 18 / end 20; 22 / end 21 | 18 / 22 | Posture changes: sitting → flat face up; all fours → flat face down. The CSV `used_by` "153" annotation comes from the name only |
| 12620, 12709, 12732, 12244, 12308, 12318 | `lying-on-the-mat-12xxx` | — | 12620 only (61 / end 0) | 16–60 | Other face-down / all-fours lying poses; not the best match for any end code |

### Get-up and roll clips (`recoveryPlayback`: 79 / 153)

| File | Catalog id | Phase (visual) | Map | CSV length / end / turn | Baked hf | Root travel m |
| ---: | --- | --- | :-: | --- | ---: | --- |
| 12153 | `getting-up-kind-1` | face up → one-knee crouch | ✓ | 33 / 2 / 0 | 32 | (0.05, 0.50, 0.30) |
| 12154 / 12155 / 12156 | `getting-up-kind-1-step-2/3/4` | slow face up → crouch (rolls/crawls) | ✓ | 48 / 2 / +90; 81 / 2 / −180; 142 / 2 / +160 | 48 / 80 / 142 | (0, 0.49, 0.55); (−0.40, 0.50, 0.30); (−0.39, 0.51, 0.24) |
| 12158 | `getting-up-kind-3` | face down → crouch | ✓ | 29 / 2 / 0 | 28 | (0.02, 0.51, −0.30) |
| 12159 / 12160 / 12161 | `getting-up-kind-3-step-2/3/4` | slow face down → crouch | ✓ | 54 / 2 / 0; 81 / 2 / 0; 132 / 2 / −20 | 54 / 80 / 132 | (0.21, 0.49, −0.25) ×2; (−0.20, 0.50, −0.24) |
| 12166 | `getting-up-kind-8` | face up → rolls onto front → crouch | ✓ | 45 / 2 / −180 | 44 | (−0.81, 0.50, 0.30) |
| 12220 (= 12203) | `getting-up-kind-6` | sitting → crouch | — | **absent** | 30 | (0.17, 0.54, 0.26) |
| 12221 / 12222 | `getting-up-kind-6-step-2/3` | slow sitting → crouch | — | **absent** | 30 / 106 | — |
| 12245 (= 12228) | `getting-up-kind-7` | all fours → crouch | — | **absent** | 24 | (0, 0.21, 0.04) |
| 12246 / 12247 | `getting-up-kind-7-step-2/3` | slow all fours → crouch | — | **absent** | 24 / 88 | — |
| 12171 | `getting-up-kind-4` | crouch hold (static) | ✓ | 24 / 2 / 0 | 24 | (0, 0, 0) |
| 12157 (= 11932) | `getting-up-kind-2` | crouch → 12519 stance | ✓ | 10 / 1 / 0 | 10 | (0, 0.19, 0) |
| 12172 | `getting-up-kind-5` | crouch → **backward roll** → stand | ✓ | 28 / 1 / 0 | 28 | (0.08, 0.23, **−1.56**) |
| 12162 / 12163 | `falling-over-the-top-rope-12162/12163` | full 100-update get-up from face up / face down, ends **dazed** | — | 100 / 4 / +110; 100 / 4 / +20 | 100 / 100 | (−0.82, 0.75, 0.54); (0.05, 0.75, 0.17) |
| 12164 / 12165 / 12167 / 12173 | `unidentified/unnamed-*` | face up / face down / face down → crouch; crouch hold | — | absent | 66 / 32 / 44 / 14 | — |
| 12135 | `rolling-sideways-on-the-mat-one-way` | face up, half roll to the wrestler's **right** onto the front | ✓ | 15 / 0 / 0 | 14 | **(−0.49, 0, 0)** |
| 12137 | `rolling-sideways-on-the-mat-other-way` | face up, half roll to the wrestler's **left** onto the front | ✓ | 15 / 0 / 0 | 14 | **(+0.51, 0.01, 0)** |
| 12136 = 12138 (identical samples) | `…-one-way-other-side`, `…-other-way-other-side` | face down, gathers into the roll-ready pose; no body travel | ✓ | 15 / 0 / 0 | 14 | (0, 0, 0) |
| 12139 / 12140 | `…-rolling-on-one-way/other-way` | full **360°** roll cycle with the pelvis pinned at the origin | ✓ | 23 / 0 / 0 | 22 | (0, 0, 0); the body centre swings −0.11…+0.08 m |

Duplicates confirmed sample-for-sample: 12157 = 11932, 12155 = 11931, 12220 = 12203,
12245 = 12228 and 12136 = 12138. 12159 and 12160 share a start and end but differ in
length and samples (74 cm apart mid-clip).

---

## 2. Lying (`49`): the end code selects the pose

I took every clip whose timing row ends lying (end code 20–47): 645 clips from
`nm-engine-animations.csv` plus receiver rows in `nm-move-timing.csv`. I compared each
clip's final pose against frame 0 of the 38 lying-pose candidates (`analysis.json`
`end_code_to_pose`):

| End code | Clips | Best-matching pose | Best = expected | Median distance (cm) | Generic posture pose instead: median / max (cm) |
| --- | ---: | --- | ---: | ---: | --- |
| 20 (face up) | 220 | 12877 (pose 1) | 100% | 2.5 | 12520: 11.3 / 96.7 |
| 21 (face down) | 83 | 12878 (pose 2) | 80.7% (rest 12521 / 12896) | 2.8 | 12521: 11.6 / 98.0 |
| 22–36, 40–42 | 2–32 each | 12877 + (code − 20) | 100% for every code | 1.9–6.4 | 46–101 |
| 38 (face up) | 119 | 12895 (pose 19) | 99.2% | 2.2 | 12520: 21.6 / 95.2 |
| 39 (face down) | 26 | 12896 (pose 20) | 100% | 2.4 | 12521: 22.6 / 25.2 |
| 44 (sitting) | 9 | **12202** (pose 25) | 9/9 | 1.9 | — |
| 45 (sitting face down) | 13 | **12227** (pose 26) | 13/13 | 2.1 | — |
| 46 (face up) | 45 | **12520** (pose 27) | 45/45 | 2.1 | — |
| 47 (face down) | 6 | **12521** (pose 28) | 6/6 | 2.5 | — |

Codes 37 and 43 have poses (12894, 12900) but no entry clips in the data.

- **Verified mapping:** codes 20…43 → file `12877 + (code − 20)`, 44 → 12202, 45 → 12227,
  46 → 12520 and 47 → 12521. Each pose's own CSV end code equals the code it serves.
  Odd codes are face down and 44/45 are sitting, matching Blueprint §4.3 (see
  `lying_49_poses_by_end_code.jpg`).
- **Knocked flat:** the approved fallback 12603 (46/47 → 49 face up, end code 46) ends
  2.0 cm shape / 10.3 cm render from **12520**. 12877 is 10.5 cm shape away. 12602
  (end 47) ends 2.5 cm from 12521. So the most common lying entry in the VPG sandbox lands
  in a pose that has **no CSV timing row** (decision 1).
- **Loop and root motion:** every pose is static (zero travel, wrap ≤ 4.3 cm), so
  `loop: true, rootMotion: false`.
- **Flat versus special poses:** 521 of the 645 entries (80.8%) end in a flat posture
  (codes 20, 21, 38, 39, 44–47). The other 124 end in special poses (codes 22–37, 40–43:
  curled, on the side, legs up). Every get-up or roll start is at least **39.5 cm** render
  from those (`pose_to_getup_or_roll_start`). No shared bridge clip exists (decision 3).

## 3. Stun (`50 / 51 / 52`)

- **50 has two self-consistent styles.**
  - **A:** 12556 (54-update loop, wrap 3.8 cm) → 12557 (25 updates, end 1 → 48). It ends
    3.2 cm render from 12519.
  - **B:** 12558 (22-update loop, wrap 0.0 cm) → 12559 (13 updates). The handoff is
    seamless (0.0 cm), but it ends in an upright square stance 28.8 cm from 12519.
  - In-ring entries land in A: walls/steps 12003/12006, the full get-ups 12162/12163 and
    the one move receiver with end code 4 (23.9 cm). The over-the-top-rope falls
    12145/12146 land in B (3.6 cm).
  - `nm-player-states` lists "Dazed on the feet, kind 3" (12558) as a sample observed in
    state 50. The A/B selector is untraced.
- **51:** 12562 is a one-shot doubling-over that backs away 0.23 m (wrap 58 cm). It must
  play once and hold its final sample until the stun clock ends, which `recovery.ts`
  already allows because only `recovering` must not loop. Then 12563 straightens up.
  - With `rootMotion: false`, 12562 → 12563 is 5.0 cm render (27.0 cm with true).
  - 12563's pelvis is authored 0.29–0.30 m behind its origin, so 12563 → 12519 snaps the
    pelvis forward **29–30 cm** with either setting.
  - If the stun clock ends while 12562 is still mid-clip, its pose can be up to 59.7 cm
    from 12563 frame 0 (at 12562 frame 0). The handler switches immediately at step 0.
- **52:** 12076 is a static upside-down hang. It is entered seamlessly from 12079, the
  strike reaction while hanging (end code 10, 0.3 cm), and from 12075, the corner-hang
  receiver (0.0 cm). 12081 drops head-first to the mat (0.0 cm from 12076's last frame).
  - 12081 ends **lying face down**. With `rootMotion: true`, an end code of 21 and a −155°
    end turn, it is 12.0 cm render from 12878 (74.8 cm with `rootMotion: false`).
  - None of the four corner files has a CSV row. 52 is reachable only through the M9
    corner hang (62/63) and re-entries after 12079.

## 4. Getting up (`79`): a two-phase chain, not one clip

- **Phase 1 (lying → one-knee crouch), by posture.** Face up: 12153. Face down: 12158.
  Sitting: 12220. All fours: 12245. The flat lying poses meet these starts at
  1.6–11.3 cm render: 12877/12520 → 12153 = 6.7 / 11.3 cm; 12878/12521 → 12158 =
  5.9 / 13.0 cm; 12202 → 12220 = 1.7 cm; 12227 → 12245 = 1.6 cm. 12603's landing → 12153
  = 16.5 cm render (10.8 cm shape).
- **Phase-1 ends meet the crouch hold.** Every CSV-timed lying→crouch clip ends 1.6–6.1 cm
  shape (9.3–14.2 cm render) from the crouch hold 12171, and 3.6–8.3 cm shape
  (10.4–15.1 cm render) from 12157's frame 0. Most of the render figure is a ~10 cm
  authored horizontal pelvis offset. The turned slow variants need the sign-corrected
  turn (§6). Phase 1 from sitting (12220, end turn −110°) reaches 12157 at 11.4 cm;
  from all fours (12245), 6.1 cm.
- **But phase 1 ends 71–79 cm render from 12519,** with the pelvis 21–23 cm low. Today
  `recoveryPlayback` returns **one** clip and `finish()` follows its end code 2 → 48 →
  12519. A single get-up clip would therefore visibly snap from crouching to standing
  (decision 3).
- **Phase 2 (crouch → stand).** 12157 (10 updates) ends **3.4 cm** from 12519. 12172 is a
  backward somersault, travelling −1.56 m in 28 updates. It ends 8.6 cm from 12519 with
  `rootMotion: true` (164.6 cm with false). 12168 (going down on one knee) is the exact
  reverse of 12157 (0.0 cm).
- **Variants with no traced selector:**
  - the slow "step 2–4" get-ups (48–142 updates, through rolls, crawls and kneeling);
  - 12166, which rolls over before rising;
  - the full 100-update get-ups 12162/12163, which end in 50 dazed rather than 48.
- **Research sample evidence.** `nm-player-states` lists the samples observed in 79 as
  "Getting up, kind 4 | kind 5" (12171, 12172) and in 78 as "kind 2 | kind 4" (12157,
  12171). It names 79's animation range as 12153–12172 and marks both 78 and 79
  multi-step. This supports the chained model (phase 1 → 12171 hold → 12157 or 12172) but
  does not identify the selector.

## 5. Rolling on the mat (`153`)

- **Source facts (`nm-player-states`).**
  - 153 is entered from 49 when `+0x94 & 1`; 79 is entered from 49 when B4 < 0.
  - 153 plays "anim 15–23". The six `rolling-sideways-on-the-mat` clips are exactly 15
    and 23 updates long.
  - Its exit (`leaves_to`) is untraced.
- **Clip structure (Blender and survey, `rolls_153`).**
  - **Entry from face up:** 12135 rolls toward the wrestler's right (−0.49 m X); 12137
    rolls toward the left (+0.51 m X). Each is a half roll onto the front, ending 8.5–12.4
    cm from the cycle start after a 180° yaw.
  - **Entry from face down:** 12136 (= 12138), gathering in place. It reaches the cycle
    start at 8.7 / 12.5 cm.
  - **Cycle:** 12139 / 12140, a full 360° roll in each direction with **no exported root
    travel**. They link to each other at 7.0–8.2 cm and loop at 13.8–13.9 cm, so the
    original travel must have been code-driven. Its speed is untraced.
- **Directions.** Only the wrestler's left and right exist. No forward or backward mat
  roll exists in the 153 family. The only backward roll is 12172, which belongs to the
  get-up family.
- **Exit.** All six clips have CSV end code **0 (→ 48 standing)** while the pelvis stays at
  0.16–0.24 m. Finishing through that code would snap to 12519. No roll clip ends within
  38.6 cm of any lying pose, even when yaw is free. So 153's exit state and travel are
  unresolved (decision 4).

## 6. Cross-cutting finding: the CSV end-turn sign versus the GLB facing

`finish()` applies `body.yaw += endTurn` with `endTurn = end_turn_units × 360 / 4096`
(`clipDefinition`). For every upright clip with a non-symmetric turn, the GLB's final facing
matches the **opposite** sign (`analysis.json` `end_turn_sign_check`):

| File | CSV end turn | GLB final facing | Error if the engine adds the turn | Error if it subtracts | Render into next pose (add / subtract) |
| ---: | ---: | ---: | ---: | ---: | --- |
| 11795 (state 2 turn) | −90° | +88.3° | 179.9° | 0.1° | 102.2 / 4.3 cm |
| 11796 (state 2 turn) | +90° | −90.1° | 178.4° | 1.6° | 97.0 / 6.2 cm |
| 12154 (get-up) | +90° | −107.0° | 178.4° | 1.6° | 148.8 / 12.6 cm |
| 12156 (get-up) | +160° | −176.4° | 39.0° | 1.0° | 50.6 / 11.9 cm |
| 12161 (get-up) | −20° | +3.6° | 39.0° | 1.0° | 49.6 / 11.9 cm |
| 12617 (sit → crouch) | −82.3° | +66.0° | 163.7° | 0.9° | 149.5 / 11.9 cm |
| 12162 → 12556 (shape at best phase) | +110° | — | 59.3 cm | 3.2 cm | — |

The yaw-searched end-code matching over the 645 lying entries agrees: 295 votes for the
inverted sign against 75 for the current one. This affects every turned clip, including
state 2's 11795/11796, not just Package E. ±180° turns are sign-agnostic.

## 7. Rule and contract table for `RecoveryOptions`

| Hook | Verified source facts | Unresolved, needs approval |
| --- | --- | --- |
| `stunPlayback` | 50 styles A (12556 → 12557) and B (12558 → 12559); 51: 12562 (one-shot) → 12563; 52: 12076 → 12081. All 50/51 clips are mapped and CSV-timed | 52 timing and end code (none in the CSV); A/B selector; the 51 authored pelvis offset (decision 2) |
| `lyingPlayback` | End code 20–47 → pose file (§2), 645 clips; 12603 → 12520 | Timing for 12202/12227/12520/12521; the runtime needs the stored numeric end code, not only posture flags (decision 1) |
| `recoveryPlayback(79)` | Phase-1 by posture → crouch → 12157/12172; continuity in §4 | Sequence support versus a single-clip snap; variant selectors; bridge from special poses (decision 3) |
| `recoveryPlayback(153)` | Entry 12135/12137 or 12136, cycle 12139/12140; two directions; no exported cycle travel | Travel speed, exit state and end-code handling (decision 4) |
| `selectGetUp` | 79 if B4 < 0; 153 if `+0x94 & 1` (setter untraced) | Decision 4 |
| `forceFifteen` | "Forced to 15 under a lying flag that isn't traced" (Blueprint §7.2). The 46 handler sets `+0x92 \|= 0x10` on a type-6 quick-recovery success; 47 sets `+0x8C & 0x800` (`nm-player-states`) | Decision 5 |
| `prepareLyingEntrySuccess` | 49 rolls type 7 once on entry. `nm-player-states` lists 78 as entered **from 49** with samples 12157/12171 | Decision 6 |
| `treeOfWoeStrong` | Type 7 ×8 strong / ×4 weak (Blueprint §7.1). Entries are 63 (M9 hang) and the 12079 re-entry | Decision 7 |
| `blockers` | Contract `{obstructed, opponentTaunting, opponentRunningAtYou}`; owners exist: `runningAt()` (`strikeGeometry.ts`, approved <90° placeholder), taunt states 27/28, `bodyPush` radius 33 and `wallSphere`/`wallPush` with `ringGeometry.walls` (`collision.ts`) | Decision 8 |
| `lyingContext` | Owner-supplied: last damage (damage routine), special move (move record), after submission (mat release), match options (rules) | No clip evidence applies; it remains an owner hook |

### Decisions to present before Sol integrates Package E

1. **Lying playback.** Select by the numeric end code: 20…43 → `12877 + (code − 20)`,
   44 → 12202, 45 → 12227, 46 → 12520, 47 → 12521. Use `loop: true, rootMotion: false`.
   - This requires storing the finishing clip's end code (for example a `lastEndCode`
     beside `endPosture`).
   - Approve the timing stand-ins for 12202/12227/12520/12521: length = baked 42/42/30/30
     and end code = own code, marked `UNVERIFIED`. Add them to `animation-file-map.json`.
   - Alternative: a posture-only table (12520/12521/12202/12227). It costs a median
     11–23 cm on flat codes and 46–101 cm on special poses.
2. **Stun playback.**
   - (a) 50 = style A, 12556 (loop, rootMotion false) → 12557 (rootMotion true). Style B
     stays unused until ring-transit falls (M9) or a traced selector exists.
   - (b) 51 = 12562 (one-shot hold, rootMotion false) → 12563 (rootMotion false),
     accepting the authored 29–30 cm pelvis snap into 12519, or have Sol compensate for
     the frame-0 offset.
   - (c) 52 = 12076 (loop, 44) → 12081 (28, rootMotion true, end code 21, end turn −155°
     in engine convention), all `UNVERIFIED` stand-ins. Defer until the M9 corner hang if
     preferred.
3. **79 get-up model.**
   - Recommended: extend `RecoveryPlayback` to an ordered phase list. Phase 1 by posture
     (12153 face up, 12158 face down, 12220 sitting, 12245 all fours), then 12157. Every
     handoff stays at ≤ 15.1 cm render (≤ 8.7 cm shape), and the chain ends 3.4 cm from
     12519.
   - 12220/12245 need timing stand-ins (30 and 24, end code 2, end turns −110° / 0°).
   - Alternative: one clip per posture, accepting a 71–79 cm crouch → stand snap.
   - Either way, slow variants, 12166, 12172 and 12162/12163 stay excluded until a
     selector is supplied.
   - Accept that the 124/645 special-pose entries snap ≥ 39.5 cm into phase 1.
4. **79 versus 153.** Proposed stand-in: `selectGetUp` always returns **79** (`UNVERIFIED`)
   and 153 stays an explicit gap.
   - What would close it: the setter of `+0x94 & 1`, the code-driven roll speed and 153's
     exit, because CSV end code 0 → 48 would stand a lying wrestler up instantly.
   - If the user instead wants 153 as a VPG design (for example a direction-driven
     sideways roll), the clip facts are: entry 12135 (right, −0.49 m) or 12137 (left,
     +0.51 m) from face up, or 12136 from face down; then the 12139/12140 cycle.
5. **Force-15.** Proposed narrow stand-in: `forceFifteen = false` (`UNVERIFIED`).
   - The only nearby source flag is 46's `+0x92 |= 0x10` "quick recovery" bit, and the
     approved VPG placeholder already routes a 46 success to 78 without entering 49.
   - The user may instead choose to interpret that bit as the force-15 flag (46 success →
     49 with a 15-update get-up), replacing the 78 placeholder.
6. **Lying-entry type-7 success.** It cannot stay a gap for the E gate: P > 0 once Spirit
   ≤ 60 (3.1% at Health ≥ 128, up to 12.5%).
   - Recommended: reuse the approved 78 placeholder (12153, 33 updates → 48). This is
     consistent with 78 being entered from 49 in `nm-player-states`.
   - With decision 3's phases, 78 could play 12153 → 12157 and remove its current
     71 cm crouch → stand snap.
   - Alternatives: set the get-up timer to 0, or keep the hook null (pauses).
7. **Tree-of-woe strength.** Keep the explicit hook until the M9 hang exists. The strong or
   weak flag comes from the hang's hold. For the 12079 re-entry, reuse the strength stored
   from the original hang (stand-in).
8. **Blockers.** Proposed narrow contract:
   - `opponentTaunting`: an opponent in 27/28 focused on this wrestler.
   - `opponentRunningAtYou`: `runningAt(opponent, w)` for opponents in 3/4.
   - `obstructed`: another wrestler's pelvis within the 33-unit body radius of this
     wrestler's pelvis (someone standing over or on them).
   - Ring walls only matter for clips with travel, such as 12172's −1.56 m or 153's
     lateral roll, via `wallSphere`/`wallPush`. They are not needed for the
     recommended 79 chain, whose horizontal travel is ≤ 0.31 m.
9. **End-turn sign (cross-cutting, §6).** Ask Sol to triage before any turned get-up
   (12154/12156/12161/12617) or state 2 turn is relied on. The GLB evidence says the
   engine should apply `−end_turn_units × 360 / 4096`.

The proposed identities, stand-ins and playback tables are in
[`proposed-catalog-manifest.json`](recovery-source-packet/proposed-catalog-manifest.json).
