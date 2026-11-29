# Skinned animation continuity (DEV-06) and mat/recovery source gaps (ground drag, submission crawl, 153)

Reviewed **2026-11-28** on base `9c299baa` (branch `chaotix610/dev06-continuity-drag-packet`). Wave 2, Stage 1
evidence packet. Inputs:

- Part A uses real 30 Hz simulation recordings: `Match` + `StrikePreview` through `ui/combat/matchBootstrap.createMatch`,
  replaying the Package F browser key sequences headlessly. It drives the Form L channels onto `steve_austin.glb` and
  the rebuilt `aki_man.glb` with the rig packet's `rig_tools.py`.
- Part B decodes the repository GLBs and reference CSVs and checks contact with Blender **5.0.1** headless BVH
  (`/opt/blender/blender -b --factory-startup`, nothing saved).

**Rule boundary.** This packet adds files only under `docs/animations/continuity-and-mat-gaps-packet*`. No file in
`src/`, `tests/`, `data/`, `assets/`, `dist/` or `node_modules/` changed. No GLB, CSV or other document was edited,
and no live Blender scene was touched. Every value below is evidence or a proposal awaiting the decisions in §6.

**Rule-status labels.**

- **Confirmed:** measured from repository GLBs, CSVs or the running engine.
- **VPG design:** a proposed project rule with no source.
- **hypothesis:** a fitted or inferred value, such as a placement.
- **UNVERIFIED:** a stand-in that must carry the `// UNVERIFIED` marker.

## Artifacts

| File | Purpose |
| --- | --- |
| [`analysis.json`](continuity-and-mat-gaps-packet/analysis.json) | Every number in this document. Part A: 13 recordings' transition audit (144 events), the 16-policy blend sweep per event, the snap and loop questions, Form L mesh steps on both models. Part B: pool scan, drag identities and chains, BVH grid, clearance, 153 survey, crawl search |
| [`proposed-catalog-manifest.json`](continuity-and-mat-gaps-packet/proposed-catalog-manifest.json) | 24 `animation-file-map.json` and `animations.json` additions, the `shared_ground_drag_pair` schema-exception id list, the UNVERIFIED drag timing table and the drag plan. Zero `raw` fields |
| [`scripts/run_all.sh`](continuity-and-mat-gaps-packet/scripts/run_all.sh) | Reproduces everything (about 4 minutes); intermediates go to a temp dir |
| [`scripts/sim_record.probe.ts`](continuity-and-mat-gaps-packet/scripts/sim_record.probe.ts), [`vitest.probe.config.mts`](continuity-and-mat-gaps-packet/scripts/vitest.probe.config.mts) | Read-only recorder. Its Vite and Vitest cache go to the OS temp dir with `fsModuleCache: false` |
| [`scripts/packet_tools.py`](continuity-and-mat-gaps-packet/scripts/packet_tools.py), [`continuity.py`](continuity-and-mat-gaps-packet/scripts/continuity.py) | Form L forward kinematics and retargeting (reusing `rig_tools.py` unchanged), the blend policies, the audit and the sweep |
| [`scripts/mat_gaps.py`](continuity-and-mat-gaps-packet/scripts/mat_gaps.py), [`mat_finalize.py`](continuity-and-mat-gaps-packet/scripts/mat_finalize.py) | GLB index by embedded id, pool scan, drag/153/crawl survey, wall look-ahead clearance |
| [`scripts/blender_tool.py`](continuity-and-mat-gaps-packet/scripts/blender_tool.py) | Blender 5.0.1: `study` (BVH drag placement grid) and `render` (Workbench tiles) |
| [`scripts/tiles.py`](continuity-and-mat-gaps-packet/scripts/tiles.py), [`build_sheets.py`](continuity-and-mat-gaps-packet/scripts/build_sheets.py), [`build_outputs.py`](continuity-and-mat-gaps-packet/scripts/build_outputs.py) | Contact-sheet specs, stitching with labels taken from the JSON, and the final JSON outputs |
| [`screenshots/blending_comparison.jpg`](continuity-and-mat-gaps-packet/screenshots/blending_comparison.jpg) | Today vs the recommended blend on 7 real transitions, steve_austin Form L |
| [`screenshots/ground_drag_approaches.jpg`](continuity-and-mat-gaps-packet/screenshots/ground_drag_approaches.jpg) | The 4 drag groups (entry, loop, let-go) at the BVH-verified placements |
| [`screenshots/roll_153_variants.jpg`](continuity-and-mat-gaps-packet/screenshots/roll_153_variants.jpg) | 12135/12137 entries, 12136 (= 12138) gather, 12139/12140 cycles, with top-view trajectories |

**Conventions.** These follow `clips.ts`, `animation.ts`, `body.ts` and the rig packet. Units are metres with +Y up;
clips face +Z. Game units are centimetres. Quaternions are glTF `[x, y, z, w]`. `rotate(v, yaw)` turns
right-handed about +Y. The **render sample** rate is 4 per tick (120 Hz), placed between ticks exactly as
`CombatCharacterViews` interpolates.

---

## 1. Recordings and pipeline checks (Confirmed)

| Recording | Ticks | Content (sandbox: Rock P1 at (-110, 110), Austin P2 at (110, 110), seed 42) |
| --- | ---: | --- |
| `T1_locomotion` / `T1b_run_rebound` | 76 / 35 | idle 11737 → walk 11752/11757 → idle; run 11835 → 11839 → Run-press stop; rope rebound 11953/11954 |
| `T2a_strike_stun` | 53 | Rock 172 (13093) → 48 12519 → 1; Austin reaction 12531 → 48 → 1 |
| `T2b_parry_punch_stun51` | 157 | parry 180 (15346/15347) → automatic 188 → Rock **51** 12562 → 12563, hit while recovering → 12565 → 49 → 79 (12153 → 12157) → 48 → 1 |
| `T2c_stun50` | 46 | staged state 50 (type-2 stun timer), then the real handler: 12556 → 12557 → 48 → 1 |
| `T3_knockdown_getup` | 212 | strong lock-up → 13539/13540 → Austin 49 (12877) → two-phase 79 (12153 → 12157) → 48 → 1 |
| `T4a` / `T4b` / `T4c` | 125 / 62 / 187 | lock-up 11905/11906 → 13201/13202; R break-off 11907/11908; seed 7 `t9` swap 13397/13398 → 13402/13401 |
| `T5_counter_15021_15023` | 163 | Rock strong A+B 15030 → Austin counter 15020/15021 → hold 15022/15023 → rope-break release |
| `T6_ring_transit` | 162 | C-Up 12109 → 12110 (`continueWith`) → apron 11745 → 12128 → floor → slide-in 11853 → 48 → 1 |

Where `strike-counter.spec.ts` drives the same sequence (T2b, T3, T4a–c, T5, T6), the recorded states, files and
frames match its assertions. Pipeline checks:

- Forward kinematics of the committed channels, with the pelvis at `Body.pose[0]`, reproduces every `Body.pose`
  joint to **0.178 µm**.
- Form L (rig packet §4.3) on `steve_austin.glb` and `aki_man.glb` reproduces the simulation joints to
  **0.176 µm** (376 poses each).
- Across all recordings there are 119 clip switches and 25 loop wraps. 22 of the switches happen inside a
  `commitPose(true)` snap.

## 2. Part A: measured transition discontinuities (Confirmed)

**Metric definitions.**

- *Step:* the largest joint move between two committed ticks. Today a non-snap switch is slerped across that tick.
- *Pop:* the instantaneous jump at a snap.
- *Pelvis:* the world pelvis jump.
- *Shape:* the joint change after removing the pelvis translation and the body yaw. Only this part is reachable by a
  local-channel blend.
- *Angle:* the bone world-orientation change, as max/mean over the 19 joints.
- *Local peak:* the largest root-relative joint move between two 120 Hz render samples. It is shown today and with
  the recommended blend (§3).
- *Mesh:* the largest Form L steve_austin vertex move per render sample.

### 2.1 Representative transitions by requested group

| # | Transition (member, tick) | Kind | Step max/mean (cm) | Pop (cm) | Pelvis (cm) | Shape (cm) | Angle max/mean (°) | Local peak today → blend (cm) | Mesh today → blend (cm) |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | --- | --- |
| 1 | idle 11737 → walk 11752 (Rock t9) | in-state | 19.98 / 12.83 | — | 10.98 | 16.91 | 42.1 / 19.2 | 3.96 → 1.43 | 6.06 → 5.25 |
| 1 | walk 11752 → idle 11737 (Rock t25) | in-state | 46.48 / 16.46 | — | 3.20 | 47.13 | 54.8 / 30.5 | 12.53 → 4.33 | 14.12 → 5.01 |
| 1 | idle → run start 11835 (Rock t33) | state | 83.97 / 40.92 | — | 13.04 | 38.59 | 138.8 / 98.8 | 9.43 → 3.71 | 26.07 → 20.31 |
| 1 | run 11839 → idle 11737, Run-press stop (Rock t48) | state | 77.98 / 29.60 | — | 2.50 | 77.19 | 96.5 / 57.3 | 22.21 → 7.33 | 25.68 → 12.61 |
| 1, 2 | **48 → 1: 12519 → 11737** (16 occurrences) | stance | **71.18** / 15.13 (left fingers) | — | 2.00 | 69.49 | **122.5** / 44.8 | 19.01 → 4.96 | 24.75 → 8.93 |
| 2 | idle → reaction 12531 (Austin t30) | state | 66.23 / 14.21 | — | 1.35 | 66.60 | 107.3 / 41.5 | 16.63 → 5.86 | 21.63 → 10.16 |
| 2 | 51: 12562 → 12563 (Rock t69) | in-state | 33.37 / 11.82 | — | 4.72 | 29.06 | 53.2 / 21.1 | 7.40 → 3.35 | 9.50 → 3.81 |
| 2 | 12563 → reaction 12565 (Rock t71) | state | 55.13 / 29.92 | — | **30.83** | 45.20 | 98.7 / 40.1 | 14.45 → 5.46 | — |
| 2 | 50: 12556 → 12557 (Austin t16) | in-state | 52.39 / 17.60 | — | 8.51 | 53.07 | 71.9 / 30.6 | 15.17 → 10.06 | 15.08 → 11.25 |
| 2 | parry start 11863 → 15346 (Austin t30) | snap | 84.14 / 21.98 | 84.14 | 13.47 | 89.22 | 160.0 / 54.5 | kept (snap) | — |
| 3 | move receiver 13540 → lying 12877 (Austin t126) | state | **162.16** / 77.91 | — | 9.00 | 170.99 | **165.4** / 164.9 | guard: as today | — |
| 3 | 49 12877 → 79 12153 (Austin t164) | state | 7.41 / 2.19 | — | 0.00 | 7.41 | 33.5 / 7.2 | 2.88 → 3.19 | — |
| 3 | 79 12153 → 12157 (Austin t197) | in-state | 15.05 / 10.94 | — | 10.20 | 6.63 | 10.4 / 4.3 | 2.62 → 2.62 | — |
| 3 | 13539 → 48 12519 (Rock t126) | state | 73.67 / 37.89 | — | 22.51 | 128.25 | 99.7 / 39.7 | 16.44 → 5.45 | — |
| 4 | grab 11892 → lock-up 11905 (Rock t24) | snap | 22.26 / 8.49 | 22.26 | 4.47 | 22.06 | 44.1 / 16.3 | kept (snap) | — |
| 4 | idle → lock-up 11906 (Austin t24) | snap | 79.87 / 20.70 | 79.87 | 5.50 | 84.43 | 106.1 / 43.5 | kept (snap) | — |
| 4 | lock-up → move 13201 / 13202 (t32) | snap | 20.40 / 20.08 | 20.40 / 19.40 | 5.39 / 12.37 | 16.61 / 11.07 | 43.5 / 44.0 | kept (snap) | — |
| 4 | break-off 11905 → 11907 / 11906 → 11908 (t31) | in-state | 20.85 / 23.71 | — | 4.00 / 6.58 | 17.55 / 17.39 | 60.2 / 42.2 | 4.45 → 3.55 / 4.59 → 2.55 | — |
| 4 | **`t9` swap** 13397 → 13402 / 13398 → 13401 (t79) | snap | 53.78 / 65.67 | 53.78 / 57.06 | **49.71 / 52.00** | **7.27 / 5.97** | 22.2 / 9.0 | kept (snap) | — |
| 5 | 15030 → 15021 (Rock t45) / 11863 → 15020 (Austin t45) | snap | 52.22 / 100.62 | 52.22 / 105.16 | 29.26 / 11.58 | 34.99 / 113.64 | 46.3 / 152.5 | kept (snap) | — |
| 5 | **15020 → 15022** (Austin, actor, t79) | snap | **7.17** / 4.94 | 7.17 | 3.74 | 4.93 | 7.7 / 4.0 | kept (snap) | — |
| 5 | **15021 → 15023** (Rock, receiver, t79) | snap | 50.87 / 47.19 | 50.87 | **46.99** | 12.41 | 20.1 / 9.9 | kept (snap) | — |
| 6 | walk 11757 → transit 12109 (Rock t31) | state | 105.73 / 42.67 | — | 4.00 | 63.30 | 166.4 / 120.0 | 16.72 → 5.61 | 41.24 → 33.78 |
| 6 | **12109 → 12110 `continueWith`** (t55) | in-state | 13.27 / 6.58 | — | 6.80 | 18.86 | 28.8 / 11.2 | 4.67 → 3.07 | — |
| 6 | 12110 → apron idle 11745 (t88) | state | 23.48 / 21.80 | — | 22.49 | 97.16 | 9.3 / 3.9 | 0.97 → 0.89 | — |
| 6 | idle → slide-in 11853 (t122) | state | 58.27 / 25.12 | — | 6.39 | 53.13 | 71.8 / 41.0 | 19.01 → 5.71 | 24.75 → 9.96 |

The full 144-event table is in `analysis.json → part_a_continuity.transitions`.

### 2.2 Findings

1. **The 48 → 1 seam is the largest systematic pop** (Confirmed).
   - Every return to stance draws the one-tick `12519` pose and then `11737`: 71.2 cm at the left fingers and
     122.5° at the left forearm, all inside one tick.
   - It occurs 16 times in these recordings, after every strike, release, get-up and transit.
2. **Two posture flips are handoff mismatches, not blend problems** (Confirmed; cause UNVERIFIED).
   - `13540 → 12877`: the move receiver's end pose turns 165° about the vertical into the end-code lying pose
     (162 cm at the feet; the pelvis moves only 9 cm).
   - `15023 → 12520`: the immediate submission release flips the pose 178°.
   - The blend guard (§3) leaves both as today. They are reported for a separate end-turn/lying-pose triage (BLEND-D9).
3. **The `t9` swap's pop is root re-placement** (Confirmed).
   - Both members' pelvises jump 49.7 / 52.0 cm.
   - The root-relative shape changes only 7.3 / 6.0 cm.
   - A local-channel blend therefore cannot hide it.
4. **Reviewed counter, unchanged** (Confirmed).
   - The actor's `15020 → 15022` jump is exactly **7.17 cm**, the authored value asserted in decision log §22.
   - Rock, the receiver, pops **50.87 cm** in the real sandbox approach. Of that, **46.86 cm** is the ring-rope
     push-out drifting him off his authored root path from 15021 frame 15 onward (`analysis.json →
     part_a_continuity.counter_root_drift`). The actor drifts 0.0 cm. Today the wall push moves each paired member
     separately (`Locomotion.physics`). The 15023 placement then re-snaps him.
   - The authored 2.94 cm receiver jump, the placement and the accepted overlap are recorded unchanged.
   - The push-out drift is a pre-existing paired push-out behaviour (BLEND-D9, MATREC-D5).
5. **`continueWith` step chains are already continuous** (Confirmed). `12109 → 12110` has a 4.7 cm local peak,
   within the authored motion.
6. **Authored pelvis offsets stay as root pops** (Confirmed). Examples: `12563 → 12565` (30.8 cm) and
   `13539 → 12519` (22.5 cm). The root is authoritative, so the blend leaves them as they are.

## 3. Part A: render-only cross-clip blend policy

### 3.1 Recommended policy (VPG design): offset decay, 3 ticks, `pelvis: auto`

**Scope.** The policy runs inside `CombatCharacterRig.applyPose` / `CombatCharacterViews`, on top of today's
inter-tick slerp/lerp. The simulation, `Body`, timing, collision, hit detection and root motion are untouched.

1. **Trigger.** The `AnimationPlayer` behind the committed pose differs from the previous committed tick's player.
   This covers state changes, in-state chains and `continueWith`. Loop wraps keep their player and are not
   triggers (BLEND-D3).
2. **Exemptions, drawn exactly as today:**
   - (a) a `commitPose(true)` snap inside that tick;
   - (b) the posture-flip guard: the pelvis world rotation changes by more than 90° and either pose is not upright
     (pelvis tilt ≥ 45°);
   - (c) no previous drawn pose: match reset, wrestler creation, model hot-swap or rig instantiation, missing
     channels or skeleton fallback.
3. **Offset at the switch.**
   - Let `S` be the pose drawn at the last outgoing tick `k−1`, including any residual offset from an earlier
     blend.
   - Let `C` be the first incoming committed pose.
   - Per joint 1–18: `o_j = S.r_j ⊗ C.r_j⁻¹` (parent frame) and `d_j = S.t_j − C.t_j` (the six animated
     translation channels).
   - Pelvis (`auto`): only between two upright poses, `o_p = swing(S.pelvisQ) ⊗ swing(C.pelvisQ)⁻¹`. The swing is
     taken about world +Y. Otherwise the offset is the identity.
4. **Drawing at render time τ** (ticks; `α` is today's alpha):
   - `w = clamp((τ − (k−1)) / 3, 0, 1)`.
   - `base` is today's interpolation of the incoming stream; across the first interval it holds `C`.
   - Local rotations: `o_j^(1−w) ⊗ base.r_j`. Translations: `base.t_j + (1−w)·d_j`.
   - Pelvis rotation: `swing(o_p^(1−w) ⊗ swing(base.pelvisQ)) ⊗ twist(today.pelvisQ)`, which keeps the drawn yaw
     exactly today's.
   - **Pelvis position:** always today's lerp of `Body.pose[0]`.
5. **Clock.** The blend uses simulation ticks plus the same `α`. It freezes with Pause and advances one tick per
   *Step one update*, so screenshots stay deterministic.
6. **Re-entry.** A new switch during a blend starts from the drawn pose. Offsets compose, and nothing pops at a
   chained switch, such as `13093 → 12519 → 11737`.

### 3.2 Sweep (60 visible seams; analysis.json → sweep_summary)

A seam is **visible** when it is a non-snap switch whose today local peak exceeds 1.25 × the faster clip's authored
peak + 1 cm.

| Policy | Median peak local step (cm / 1/120 s) | Median reduction vs today | Median deviation from the simulation, visible seams (cm) | Max deviation, all switches (cm) | Pelvis yaw error (°) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `N0_hard_cut` | 54.19 | −266% | 54.38 | 170.99 | 164.9 |
| `N1_today` (inter-tick slerp) | 13.46 | 0% | 0 | 0 | 0 |
| `offset_linear_N2` (67 ms) | 6.06 | 49% | 24.85 | 49.96 | 0 |
| **`offset_linear_N3` (100 ms), recommended** | **4.13** | **65%** | **32.84** | **63.89** | **0** |
| `offset_linear_N4` (133 ms) | 3.51 | 70% | 36.63 | 70.23 | 0 |
| `offset_smooth_N3` (smoothstep) | 5.41 | 53% | 36.25 | 69.55 | 0 |
| `crossfade_linear_N3` (frozen source) | 4.36 | 65% | 32.84 | 63.89 | 0 |
| `offset_linear_N3_pelvis_world` | 6.29 | 51% | 35.52 | 93.78 | **88.5** |
| `offset_linear_N3_pelvis_swing` (all poses) | 4.13 | 65% | 32.84 | 82.04 | 0 |
| `offset_linear_N3_pelvis_none` | 4.58 | 64% | 31.09 | 63.89 | 0 |
| `offset_linear_N3_no_flip_guard` | 4.13 | 65% | 33.36 | 74.96 | 0 |

Why N = 3 and these choices:

- **Length.** The knee rule picks the smallest N whose next tick adds under 10 points of reduction. It selects
  **N = 3**: 2 → 3 adds 16 points, 3 → 4 adds 5, and the deviation keeps growing.
- **Linear before smoothstep.** At the same length the linear curve smooths more.
- **Offset decay before crossfade.** They score alike, but offset decay keeps the incoming clip's own velocity.
- **`pelvis: auto` over `swing`.** In a sitting or lying body a yaw change leaks into the swing. At
  `13202 → 12245`, swing-on-all-poses drew 8.5 cm worse than today; `auto` limits the worst regression on any
  non-snap switch to +1.6 cm.
- **Rejected `world` pelvis.** It lags the simulated yaw by up to 88.5°.

**Mesh (Form L, 60 visible seams), median / max peak vertex step per render sample:**

| Model | Today | Recommended | Hard cut |
| --- | --- | --- | --- |
| steve_austin | 16.77 / 64.23 cm | **9.74** / 64.23 cm | 59.45 / 119.47 cm |
| aki_man | 18.68 / 67.05 cm | **10.63** / 67.05 cm | 65.75 / 125.9 cm |

The maximum is unchanged because it comes from root pops and guarded flips.

### 3.3 Exactness (Confirmed, every render sample of every window)

- **Root.** The pelvis world position error is **0 µm** and the drawn pelvis yaw error is **0°**.
- **Fixed bones.** The 12 bones whose translation is never animated keep their rig length to **< 0.0001 µm**
  (float64), so no part gaps or stretches.
- **Animated offsets.** The six animated translation offsets (spine, shoulders, hips) move at most **23.5 mm** from
  today's drawing, inside the authored ranges.
- **Hit bounds.** Gameplay hit bounds are unaffected: they use `Body.pose`.
- **Visual cost.** The cost is the drawn deviation from the simulated pose during the 100 ms: median 32.8 cm and
  max 63.9 cm on visible seams.

### 3.4 Snap-exemption rules and evidence (analysis.json → snap_question, loop_question)

| Situation | Rule | Evidence |
| --- | --- | --- |
| `commitPose(true)` paired placement snaps: lock-up start, paired move `enter`, counter start, grab counter, mat entries, re-based releases | **Snap cleanly, as today** | The local-only variant cuts the median local peak from 23.9 to 4.4 cm. It deviates from the authored paired contact by a median **21.8 cm** and up to **83.5 cm** in the first 100 ms: the lock-up receiver's arms hang outside the tie. Package F asserts sub-µm skinned alignment at these snaps |
| `t9` role swap (13397/13398 → 13402/13401) | **Snap cleanly** | Root re-placement 49.7/52.0 cm against only 7.3/6.0 cm of local change. A local blend hides nothing |
| Counter handoff `15020/15021 → 15022/15023` | **Snap cleanly; recorded unchanged** | The approved authored jump (7.17 cm actor, 2.94 cm receiver; §22 asserts it to 5×10⁻⁷ units) stays exactly visible |
| `continueWith` chains and stance transitions (48 → 1, walk ↔ idle, chains in 50/51/79/110) | **Blend** | Today the 48 → 1 local peak is 19.0 cm per sample; the blend draws 5.0 cm |
| Loop wrap of the same player | **Never blend** | The recorded idle, walk and lying wraps peak at 1.5 cm either way. The 15023 hold wrap (8.65 cm, §23) stays authored as accepted |
| Pelvis world rotation > 90° with a non-upright pose | **Draw as today (guard)** | It catches exactly `13540 → 12877` and `15023 → 12520`. Without the guard the deviation reaches 75 cm through the mat |
| Match reset, rig (re)instantiation or model hot-swap, missing channels, first frame | **No blend; reset blend state** | No valid drawn pose to start from |

**Snap detection** (render-side, no simulation change). `commitPose(true)` replaces `previousPose` with a new array
inside the tick. So after the end-of-tick commit, `body.previousPose !==` the `body.pose` array the renderer saw on
the previous tick. This is the probe's own snap test. A one-line presentation-only counter on `Body` is an
alternative (BLEND-D4).

### 3.5 Integration notes for Sol (renderer only)

- **Per-rig state:** a blend record holding the last player reference, the last committed pose reference, the
  offsets, `t0` and the last drawn channels. `applyPose(body, alpha)` gains `body.animation` and the match tick.
- **Overlays.** Debug skeleton, hit bounds and focus lines should draw `Body.pose`, which is gameplay truth,
  instead of the blended rig joints (BLEND-D7). Today `CombatCharacterViews.point()` reads rig joints when the mesh
  is skinned.
- **Tests.** Existing skinned-alignment assertions hold at snaps, since snaps are exempt, and at least 3 ticks after
  a switch. Assertions placed inside a blend window need `blendTicks = 0`.
- **Evidence:** contact sheet `blending_comparison.jpg`.

![Blending comparison](continuity-and-mat-gaps-packet/screenshots/blending_comparison.jpg)

---

## 4. Part B: mat and recovery source clips

**Index.** All 5,789 GLBs were indexed by embedded `asset.extras.animation_file`. Named files such as
`rolling-sideways-*.glb` carry no number in their names.

**Pool scan.** The scan covered `unidentified/` (1,835 files), `shared/ground/` and `moves/ground/`: 2,388 GLBs. It
looked for members that lie on more than 70% of samples, travel more than 0.2 m and close their loop within 5 cm.
**Exactly four** qualify: `12329, 12337, 12345, 12353`.

### 4.1 `groundDrag`: 12326–12357 (identified by motion; Confirmed identities, hypothesis placements)

This **supersedes `mat-source-packet` §7**, whose "no source GLBs" finding searched the catalog only. The historical
`drag-source-packet` from the main checkout was re-derived independently on this tree. Its identities and chains
reproduce. Its placements differ because our grip criterion differs: see below.

| Group (`faceDown`, `atHead`) | Entry a/r | Loop a/r | Let-go a/r | Short (unused) | Samples e/l/g | Loop travel | Let-go authored at |
| --- | --- | --- | --- | --- | --- | --- | --- |
| face up, head (F, T) | 12326/12327 | 12328/12329 | 12330/12331 | 12332/12333 | 23/27/11 | 0.62 m, 2.38 cm/update | loop start |
| face up, feet (F, F) | 12334/12335 | 12336/12337 | 12338/12339 | 12340/12341 | 23/27/11 | 0.62 m, 2.38 | loop end |
| face down, head (T, T) | 12342†/12343 | 12344/12345 | 12346/12347 | 12348/12349 | 23/27/11 | 0.63 m, 2.42 | loop start |
| face down, feet (T, F) | 12350/12351 | 12352/12353 | 12354/12355 | 12356/12357 | 23/27/11 | 0.62 m, 2.38 | loop end |

† `unidentified/named-by-similarity/front-headlock-12342.glb`; the others are `unidentified/unnamed/unnamed-<id>.glb`.

**Identity and timing** (Confirmed):

- All 32 files have `asset.extras.animation_file == animations[0].extras.file == id`.
- All are sampled on the 30 Hz grid.
- None is in `animations.json` or `animation-file-map.json`.
- None has an `nm-engine-animations.csv` or `nm-move-timing.csv` row. Timing is therefore an UNVERIFIED baked
  half-frame stand-in: entry 22, loop 26 (loop), let-go 10.

**Roles** (Confirmed): the even file is the actor, kneeling or crouched (pelvis 0.55–0.85 m). The odd file is the
lying receiver: face up or face down on every sample.

**Steering and direction** (Confirmed): the actor walks straight back (heading 180° in his frame) with no authored
steering.

**Chain** (Confirmed, cm):

| Join | Actor | Receiver |
| --- | --- | --- |
| our 70 setup: 12168 end / the 12520 or 12521 lying pose → entry start | 6.3–6.9 | 0.1 (yaw 1–4°) |
| entry end → loop start | 3.9–5.6 | 3.1–7.5 |
| loop wrap **with** the cycle's travel carried | 1.5–3.1 | 1.1–3.6 |
| loop wrap **without** travel (today's looping `rootMotion` steps back) | **64.0–65.0** | **63.0–65.2** |
| loop wrap → let-go start | 1.3–3.2 | 1.6–3.5 |
| mid-cycle → let-go (release without waiting) | 36.1–43.6 | 27.1–64.6 |
| let-go end → 12168 end kneel / → 12519 standing | **3.6–3.7** / 72.3–72.6 | lying pose 0.1 (yaw ±1–4°) |

**Placements** (hypothesis, no `raw`): the receiver root in the actor frame, anchoring the receiver as the
rollover, pin and ground moves already do. The method:

- **Rigid-grip fit.** Over the 27 loop samples, fit `hand(f) = t + rotate(limb(f), yaw)`.
- **BVH grid.** A Blender 5.0.1 BVH search ran around the fit (±0.15 m across, ±0.25 m along, 0.025 m step, 273
  points per group). It required the gripping hand within 2 cm of, or overlapping, the gripped limb on every loop
  sample, and zero core-to-core face overlap.
- **Choice.** Of the valid points, the one nearest the rigid fit.

| Group | Grip (residual) | Placement `translation_m` / yaw / `rotation_xyzw` | BVH: grip entry / loop / let-go; core frames | Valid region x · z (points) |
| --- | --- | --- | --- | --- |
| face up, head | left hand → receiver left hand (4.55 cm) | `[0.032, 0, 1.36]` / 0° / `[0, 0, 0, 1]` | 7/23 · 27/27 · 1/11; 0 | −0.043…0.157 · 1.235…1.51 (39) |
| face up, feet | right fingers → right foot (3.04 cm) | `[-0.098, 0, 1.42]` / 180° / `[0, 1, 0, 0]` | 6/23 · 27/27 · 2/11; 0 | −0.248…−0.023 · 1.32…1.595 (96) |
| face down, head | left hand → right forearm (3.47 cm) | `[0.094, 0, 1.361]` / 180° / `[0, 1, 0, 0]` | 3/23 · 27/27 · 2/11; 0 | −0.056…0.144 · 1.261…1.436 (36) |
| face down, feet | right fingers → left foot (4.04 cm) | `[-0.067, 0, 1.416]` / 0° / `[0, 0, 0, 1]` | 9/23 · 27/27 · 3/11; 0 | −0.217…−0.017 · 1.191…1.666 (137) |

- The head groups' rigid fits themselves overlap the core: 8 frames / 7 pairs and 9 frames / 18 pairs. Hence the
  nearest valid point.
- The historical centres were (0.01, 1.26), (−0.02, 1.45), (0.02, 1.28) and (0.00, 1.41). They lie inside or near
  these regions but used a different contact test.
- The entry forms the grip over its last 3–9 samples. The let-go releases it after 1–3 samples.

**Boundary and paired push-out.**

- **Today (Confirmed).** `Locomotion.physics` skips the partner body push but pushes each paired member out of the
  ring-rope walls separately. A drag toward the ropes would separate the grip; T5 shows the same mechanism moving
  the counter receiver 46.9 cm.
- **Wall spheres (Confirmed).** Over the drag, the wall sphere radius (`collision.wallSphere`) is 0.24–0.46 m for
  the actor and 0.58–0.77 m for the receiver.
- **Look-ahead rule (VPG design).**
  - Before each cycle, start the let-go instead if the next cycle plus the let-go would put either sphere into a
    rope wall. That needs **0.65–0.79 m** behind the actor root.
  - The entry is refused when entry plus let-go would not fit (0.15–0.16 m).
  - With this rule no push-out occurs during a drag.
  - In this ±2.30 m ring a receiver lying at the centre allows **1 cycle** (0.62 m). About 3 cycles fit across
    the ring.
  - The pair also needs 0.87–0.93 m of lateral clearance.

**Engine path** (VPG design, all existing mechanisms):

- `Mat` runs the drag inside 70/71 while C-Left is held: entry, then loop.
- The loop is replayed as a one-shot chained with `AnimationPlayer.continueWith` each cycle. That carries the 62 cm
  travel; a looping `rootMotion` player would step back 64 cm.
- The let-go starts only at a wrap.
- Afterwards both return to the 70/71 post-setup decision: A/B picks a move at the new spot (MATREC-D4).

![Ground drag approaches](continuity-and-mat-gaps-packet/screenshots/ground_drag_approaches.jpg)

### 4.2 `submissionCrawl`: confirmed source gap

**Source text** (Confirmed):

- `nm-player-states.csv` row 73: "A/B/L/R mash; presses crawl to ropes".
- `nm-match-rules.csv`, Rope break: "crawling to the ropes for holds without no_crawl".
- COMBAT.md and DAMAGE-SYSTEM §7: "a step on any press unless the record is flagged `no_crawl_to_the_ropes`".

**Search results** (Confirmed):

- No catalog entry, CSV animation name or GLB path mentions crawl.
- The only travelling lying loops in 2,388 scanned GLBs, including every `moves/ground` submission hold, are the
  four drag receivers.
- No step length or direction rule exists.
- **All 198 records flagged `submission` allow the crawl.** The 43 `no_crawl_to_the_ropes` records are corner,
  stalling and flurry moves.

The crawl is therefore a translation of the held pair with no clip of its own. No source supplies its step. Proposed
narrow stand-in: `submissionCrawl` returns `false` (UNVERIFIED). Presses still feed the escape timer and nothing
moves, so the hold loop stays seamless and no per-member push-out occurs. The alternative VPG design is in
MATREC-D7.

### 4.3 State 153 roll-away: 12135–12140 (Confirmed facts; exit unresolved)

| File | Variant (body-relative) | CSV length / end code / turn | Engine end turn (`−end_turn`) | Pelvis travel | Posture | Nearest lying pose at end | Pelvis-to-rope needed |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 12135 | face up → half roll to the **right** | 15 / 0 (→ 48) / 0 | 0° | **−0.49 m** x (CSV `travel_x` +49: sign disagrees; the GLB governs) | up → down | 12880, 38.6 cm | **1.30 m** |
| 12137 | face up → half roll to the **left** | 15 / 0 / 0 | 0° | **+0.51 m** x (CSV +51) | up → down | 12880, 39.2 cm | **1.21 m** |
| 12136 = 12138 | face down, gathers into the roll pose (identical samples) | 15 / 0 / 0 | 0° | 0 | down → down | 12880, 39.2 cm | 0.87 m |
| 12139 | full 360° cycle to the **left** (pelvis −344.5° about +Z) | 23 / 0 / 0 | 0° | 0 (code-driven travel untraced) | down → down | 12880, 39.4 cm | 0.85 m |
| 12140 | full 360° cycle to the **right** (+345.5°) | 23 / 0 / 0 | 0° | 0 | down → down | 12880, 38.1 cm | 0.92 m |

**Clip facts:**

- All six are mapped (`shared/ground/rolling/`) and CSV-timed, with embedded ids matching.
- **Starts:** 12135 and 12137 start 8.6–15.5 cm from the face-up lying poses 12520/12877; 12136 starts 2.5 cm
  from 12878.
- **Chains:**
  - Right-hand: 12135 → 12140, 7.3 cm.
  - Left-hand: 12137 → 12139, 10.6 cm.
  - Face-down gather 12136 → 12139 / 12140: 12.3 / 7.1 cm.
  - The cycles link to each other at 7.0–8.2 cm and loop at 13.8–13.9 cm.
- **Turn:** the body axis turn is ≈ 0° on all six, so the `−end_turn` rule is sign-agnostic here.

**Exit** (Confirmed problem):

- The CSV end code 0 → 48 would stand a lying wrestler up with a **138–182 cm** snap.
- No roll ends within 38 cm of any of 38 lying poses.
- The nearest get-up start is 12247/12245 (all fours → crouch) at **53.9–55.5 cm**.
- `nm-player-states.csv`: 153 is entered from 49 when `+0x94 & 1`; its `leaves_to` is "—" and the setter is
  untraced.

**Wall:** the lying/rolling wall sphere is 0.67–0.78 m, so a lying body is pushed whenever its centre is within
about 0.78 m of a rope. A full entry roll toward a rope needs the pelvis 1.21–1.30 m from it. In the ±2.30 m ring
that is only possible within about 1.0–1.1 m of the centre line, or when rolling away from the nearer rope.

![153 roll family](continuity-and-mat-gaps-packet/screenshots/roll_153_variants.jpg)

---

## 5. Rule-status summary

| Item | Status |
| --- | --- |
| All transition, sweep, mesh, exactness, identity, CSV, chain, travel, BVH and wall-sphere measurements | Confirmed |
| Snap detection by `previousPose` identity; per-member wall push-out of paired members; T5 46.9 cm receiver drift | Confirmed (engine behaviour) |
| Render-only offset-decay blend (N = 3, `pelvis: auto`, guard, exemptions, overlays on `Body.pose`) | VPG design |
| Drag set 12326–12357 as `groundDrag`; selection by (`faceDown`, `atHead`); return to the 70/71 decision; look-ahead stop | VPG design |
| Drag placements (4) | hypothesis (status `hypothesis`, no `raw`) |
| Drag clocks 22/26/10, end codes (let-go actor 2, receiver 20/21), end turn 0 | UNVERIFIED |
| `submissionCrawl = false`; `selectGetUp = 79` (153 stays a gap) | UNVERIFIED stand-ins |
| Cause of the `13540 → 12877` / `15023 → 12520` flips; 153's exit, travel and setter; the drag's source name and timing | Unresolved |

## 6. Decisions requested

### 6.1 Blend (`BLEND-D*`)

| ID | Decision | Recommendation (alternatives) |
| --- | --- | --- |
| **BLEND-D1** | Enable a render-only cross-clip blend in `CombatCharacterRig` / `CombatCharacterViews` | **Yes: offset decay, 3 ticks (100 ms), linear, tick-clocked.** It cuts the visible-seam median 65% (13.5 → 4.1 cm per render sample) at a median 32.8 cm drawn deviation. (2 ticks: 49% / 24.9 cm. 4 ticks: 70% / 36.6 cm. Off.) |
| **BLEND-D2** | Root authority | **Pelvis world position always today's `Body.pose[0]` lerp. Pelvis yaw always today's. Pelvis tilt offset only between upright poses (`auto`); joints 1–18 rotations and the six animated translations blend.** (Rejected: `world`, 88.5° yaw lag; `swing` on all poses, +8.5 cm regression.) |
| **BLEND-D3** | Trigger | **A new `AnimationPlayer` between committed ticks.** It includes `continueWith` and in-state chains, and excludes loop wraps (≤ 1.5 cm measured; the 15023 wrap stays authored) |
| **BLEND-D4** | Snap exemption | **Every `commitPose(true)` draws exactly as today:** paired starts, `t9` swap, counter handoff, mat entries, grab counter, re-based releases. Detect it render-side by `previousPose` identity, or by an optional presentation-only `Body` snap counter. (Alternative: blend local pose across snaps with the root exact: up to 83.5 cm off the authored contact.) |
| **BLEND-D5** | Posture-flip guard | **Draw as today when the pelvis world rotation changes > 90° and either pose has a pelvis tilt ≥ 45°.** It catches only `13540 → 12877` and `15023 → 12520` |
| **BLEND-D6** | Hard resets | **No blend and a cleared blend state** on match reset, rig instantiate or hot-swap, missing channels or skeleton fallback, and the first frame |
| **BLEND-D7** | Overlays and tests | **Debug skeleton, hit bounds and focus lines draw `Body.pose`.** Browser alignment checks sample snaps or blend-complete ticks, or set the blend to 0 |
| **BLEND-D8** | Offset decay vs frozen crossfade | **Offset decay** (equal pop reduction; keeps the incoming velocity) |
| **BLEND-D9** | Non-render findings | **Route as separate investigations; the blend must not mask them:** (a) the 165°/178° lying flips at `13540 → 12877` / `15023 → 12520`, end turn or lying-pose selection; (b) per-member rope push-out of paired members (T5 receiver drift 46.9 cm, re-snapped by 15023's placement) |

### 6.2 Mat and recovery (`MATREC-D*`)

| ID | Decision | Recommendation (alternatives) |
| --- | --- | --- |
| **MATREC-D1** | `groundDrag` source | **Adopt 12326–12357** (entry, loop, let-go; the 8 short-variant files stay unused), selected by the receiver's `faceDown` and `resolveAtHead`. Side approaches use the head/feet result like the ground moves. `UNVERIFIED: identified by motion` |
| **MATREC-D2** | Drag placements | **The four values in §4.1** with `status: "hypothesis"` and no `raw`; anchor the receiver and re-place the actor. (Alternative: the historical centres; the valid regions above contain the alternatives) |
| **MATREC-D3** | Drag timing and playback | **Baked half-frame clocks 22 / 26 / 10 (UNVERIFIED `mat-fallback`)**, end turn 0, the loop chained by `continueWith` each cycle, the let-go only at a wrap; end codes let-go actor 2 and receiver 20/21 |
| **MATREC-D4** | After the let-go | **Return to the 70/71 post-setup decision.** The let-go ends 3.6 cm from 12168's kneel and the receiver back in its lying pose. (Alternative: release to 48/49 with 12157 kneel → stand, avoiding a 72.6 cm kneel → 12519 snap) |
| **MATREC-D5** | Drag boundary | **Look-ahead stop:** before each cycle, let go if the next cycle plus let-go would bring either wall sphere into a rope (0.65–0.79 m behind the actor). Refuse the entry under 0.15–0.16 m. The general paired push-out policy stays open (BLEND-D9b) |
| **MATREC-D6** | Catalog and schema | **Add the 24 entries at today's paths** (no GLB moved) plus 24 file-map rows, with a narrow `shared_ground_drag_pair` schema exception for exactly those ids: targets need `pair` + `placement` `hypothesis`, no `raw`. (Alternative: move or rename into `shared/ground/dragging/` first) |
| **MATREC-D7** | `submissionCrawl` | **Confirmed source gap → `false` (UNVERIFIED):** presses feed the escape timer, nothing moves. (Alternative VPG design: move the pair as a unit by a user-chosen k units per accepted press toward the nearest rope; rope break on contact) |
| **MATREC-D8** | State 153 | **Keep `selectGetUp = 79`; 153 stays an explicit gap.** If 153 is wanted as VPG design, the facts are in §4.3: right 12135 → 12140, left 12137 → 12139, face down 12136 → either; block a roll unless the pelvis is ≥ 1.21–1.30 m from the rope on that side; exit to 79 through 12245 (55 cm) or to 49 (≥ 38 cm), never through CSV code 0 → 48 |
| **MATREC-D9** | Mat packet errata | **Record that `mat-source-packet` §7's `groundDrag` "no source GLBs" is superseded** (catalog-only search) |

The proposed entries are in
[`proposed-catalog-manifest.json`](continuity-and-mat-gaps-packet/proposed-catalog-manifest.json): 24 file-map rows,
24 `animations.json` entries, the schema-exception id list, the timing table and the drag plan.

## 7. Reproduce, validation and limits

```sh
docs/animations/continuity-and-mat-gaps-packet/scripts/run_all.sh [work_dir]   # ≈ 4 min; needs Blender 5.0.1
```

**Validation:**

- The pipeline was rerun end to end from an empty temp dir.
- Every contact sheet was inspected; its printed numbers come from the same JSON as `analysis.json`.
- `git status` shows only `docs/animations/continuity-and-mat-gaps-packet*`.
- The recorder writes nothing in the repository; its caches live in the OS temp dir.
- `PYTHONDONTWRITEBYTECODE` keeps `__pycache__` out of `docs/characters/…`.

**Limits:**

- Rendering was Workbench on the CPU. The blend was evaluated in numpy with the rig packet's verified Form L. No
  Babylon or browser run of the blend exists, because the renderer has none yet.
- "Visible seam" is a measured criterion, not a perceptual study.
- State 50 was entered by staging its stun timer; every later update is the real handler.
- Drag placements are fits. The drag's source name, timing and steering remain untraced.
