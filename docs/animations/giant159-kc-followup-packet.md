# Giant slot 159, KC-D4 five-move review and link-183 seams (evidence packet)

**Status: evidence for [GIANT159-AND-KC-FOLLOWUP-SPEC](../combat/GIANT159-AND-KC-FOLLOWUP-SPEC.md)
(`GP-D1..GP-D8`, awaiting approval). Nothing in `src/`, `data/` or `tests/` changed.**

Measured headless in Blender 5.0.1 (`/opt/blender/blender -b --factory-startup`, no MCP socket) and in pure
Python/numpy from the animation GLBs, the catalog and the No Mercy reference tables, plus one read-only Vitest probe
of the runtime's own move resolution. Everything is reproducible:

```sh
docs/animations/giant159-kc-followup-packet/scripts/run_all.sh      # from the repo root, about 2.5 minutes
```

It writes only `analysis.json` and `screenshots/*.jpg` here; intermediates go to a temp dir that is removed on
success, and `__pycache__` is cleaned on exit. Two consecutive clean runs produce byte-identical outputs (§9).

## 1. Findings

1. **Giant 159 (record 747, `17158/17159` "historic body slam").** Every one of the 23 playable wrestlers reaches
   it against Andre (the only playable giant, weight class `0x1000`), and `17159` has no placement today, so the
   move throws "lacks paired placement". The receiver's start fits the front lock-up loop at
   `[-0.02, 0, 0.72] / -178°` (mean seam 5.3 cm over the 30 loop samples). The lift is authored chest to chest:
   with two Austin reference meshes the torso classes intersect on 48 of 71 samples there; a torso-free placement
   needs `[0.03, 0, 0.85] / 172.5°` and a 17 cm start seam. The local BVH grid moves the pick to
   **`[-0.02, 0, 0.75] / 177°`** (6.5 cm mean seam, 39/71 torso samples) — GP-D1.
2. **Giant 160 (record 748, the giant's reversal at 159's t9 = 52).** `17160/17161` are the same take as
   `17159/17158` from frame 52 (0.0 cm). `PairedMoves.enter` keeps 17159's root travel (−7, −24 cm) on the reversing
   giant, which pops **25.0 cm**; with `17160` in the PK-D5 actor-root rebase set the pop is 0.0 cm and the receiver
   placement is **`[0.02, 0, 0.75] / -177°`** (0.07 cm) — GP-D2. Andre's reversal style 0 selects 160 (all styles do).
3. **Giant 161/162 (back).** 161's catalog `[0, 0, 0.39] / 0°` matches the back-lock-up continuity within
   0.7 cm / 1.3° (keep; promote to `likely`). 162's receiver fits too (5.3 cm), but Andre's actor clip `17164`
   starts 31 cm from the lock-up pelvis (root z +2 vs −29 cm): a **30.6 cm pop**. With `17164` re-based the receiver
   placement becomes **`[0.01, 0, -0.40] / 0°`** (5.8 cm, torso-free) — GP-D3.
4. **Scan.** Across all non-ground paired slots of the 23 playable Singles wrestlers (4 901 rows, links and
   hold/pin continuations followed), **33 reachable receivers have no placement** (32 by a selector, 1 corner edge
   case) out of 167 without one; 134 are unreachable (whip/running grapples, ground attacks, combos, unused
   tables). Besides 159/160: 1 front swap variant, 2 back counters, 3 apron moves, 13 strike counters and
   12 hold/pin continuations. All get proposals (GP-D5, §4).
5. **Continuation actor pop.** Hold/pin continuations start with `rootMotion: false` and no pelvis rebase
   (`mat.ts commitPin/commitSubmission`), after `PairedMoves` has already accumulated the parent's root travel. A
   continuation clip authored in the parent's take coordinates therefore draws its actor displaced by the parent's
   whole travel: **42 of the 57 reachable continuation edges pop more than 10 cm** (27 of them same-take), up to
   210 cm (Dragon Rana pin). This is a runtime issue, not a placement one. Re-basing the actor pelvis at entry
   on the 30 same-take edges brings 29 of them to ≤ 4.95 cm. Nine same-take back holds also carry a `raw`
   category placement `[0, 0, 0.16] / 0°` against their parent's `[0, 0, 0.39] / 0°`. The parent's value cuts
   their receiver seam from 21–25 cm to 0.7–3.6 cm — GP-D6.
6. **KC-D4 review (Part B).** Against the 11888/11889 catch, family A keeps Pushing Takedown (1/20 torso samples),
   Sidewalk Slam (19/36, no better option within 10 cm) and Capture Suplex (8/32 → 7/32 at 5 cm). Two overrides pass
   the GP-D4 rule: **Manhattan Drop `[0.01, 0, 1.12] / 186°`** (13 → 7 torso samples, 99 → 41 pairs, seam 4.96 cm)
   and **Counter Stunner `[-0.03, 0, 1.12] / 186°`** (1 → 0, seam 4.05 cm).
7. **Link-183 records (Part C).** 1688 has no owner. 861 (7 playable owners) ends in the catch pose and links with
   an 11 cm receiver jump under family A. **2061** (Austin, AKI Man, Jericho; fires in M10-08 seed 1 tick 2720)
   ends with the pair 33 cm closer and 20.7° turned: the 183 receiver jumps **43 cm** under family A (33 cm without
   the endTurn). Its own placement `[0, 0, 0.63] / 180°` is confirmed exactly (same take as the knee strikes it
   reverses, 0.0 cm). A per-source-record 183 placement brings every link to ≤ 4.9 cm — GP-D7.

## 2. Inputs, conventions and the runtime hand-off model

- **Units and frames.** Metres, +Y up, clips face +Z. A placement `(t, yaw)` puts the receiver's clip frame at
  `actor + rotate(t, actorYaw)` facing `actorYaw + yaw` (MOVE-SYSTEM §6.2; `rotate` of `geometry.ts`). Catalog
  values are rounded to 0.01 m / 0.5°, yaw written in (−180°, 180°] (so 186° is written −174°).
- **Seams** are mean joint distances (cm) of the 19-joint skeleton as drawn. Lock-up starts use every loop sample
  (holds play `loop: true, rootMotion: false`, `strikePreview.ts`); a seam is reported as mean / max over the loop.
- **Hand-off** (`animation.ts`, `pairedMoves.ts`, `mat.ts`): while a clip plays with root motion the drawn joints are
  `origin + rotate(joints[f])` and the body position advances by the root's xz travel. When the same member starts
  its next clip (link, counter link, hold/pin continuation, t9 swap) it keeps that body position, turns by the
  finished clip's `endTurn` (`applyEnding`, not at a swap), and the other member is re-placed. A move completes at
  frame `length − 1` (sampled at `min(frame, played)`). PK-D5's `rebaseActorRoot` (only
  `elevatedCornerDefenderRootRebaseFiles` today) instead puts the new clip's first pelvis on the drawn pelvis.
- **Same take.** A continuation (or swap variant) whose two start poses equal the parent's poses at the hand-off
  frame *without any transform* (≤ 6 cm each) shares the parent's coordinates; its receiver placement then equals
  the parent's exactly.
- **BVH.** `mathutils.bvhtree.BVHTree.overlap` between the two clips' own reference meshes (the Austin rig, 790
  triangles) on every 2nd half-frame and the last. Torso class = pelvis, lower abdomen, upper body, neck and head on
  both bodies (the kick-catch packet's class). Andre's real model is bulkier, so giant counts are lower bounds.
- **Runtime facts used** (probe `scripts/placement_scan.probe.ts` through `availableAttack`, `attackEnding`,
  `reversalVariantOffset` and `clipGap`): the 23 `SINGLES_INVENTORY` wrestlers (AKI Man borrows Austin's moveset),
  playable reversal styles {0, 2, 3}, Andre the only giant (style 0).

## 3. Part A1 — giant fallbacks 159–162

| Slot | Record / files | Start | Timing (len, end, endTurn, t9) | Result |
|---|---|---|---|---|
| 159 | 747 `17158/17159` historic body slam | front lock-up `11905/11906` `[0,0,0.74]/180` | 141/131, end 20, −70° / −144.8°, t9 52 | actor seam 5.1 cm (2.2–9.8 over the loop), posture 2.1 cm; continuity `[-0.02,0,0.72]/-178` (fit 4.1 cm) |
| 160 | 748 `17160/17161` push-away escape | 159 t9 swap at frame 52 | 83/79, end 1, 0°, — | same take (0.0 cm); giant pops 25.0 cm without rebase |
| 161 | 749 `17162/17163` historic back drop | back lock-up `11909/11910` `[0,0,0.70]/0` | 109/113, end 20/21, −4.9° / 160.3° | catalog `[0,0,0.39]/0`: receiver 5.2 cm (≤ 6.9), actor 5.5 cm; continuity `[0.00,0,0.40]/1.3` |
| 162 | 750 `17164/17165` hip-push escape | back lock-up, giant defender | 103/103, end 1, 155° / 0° | catalog `[-0.01,0,-0.70]/4`: receiver 5.3 cm, **actor 30.6 cm** (root z +2 vs −29 cm) |

**159 trade-off** (whole-move grid, 936 candidates × 71 samples; `analysis.json → part_a.giant159_sweep.pareto`):

| Placement | Mean / max loop seam (cm) | Torso samples / pairs |
|---|---|---|
| continuity `[-0.02, 0, 0.72] / -178°` | 5.34 / 9.48 | 48 / 2807 |
| front lock-up value `[0, 0, 0.74] / 180°` | 5.71 / 11.23 | — |
| **chosen `[-0.02, 0, 0.75] / 177°`** (local grid, ≤ +2 cm) | **6.45 / 11.67** | **39 / 1976** |
| `[0, 0, 0.79] / 180°` | 9.04 | 30 / 839 |
| `[0, 0, 0.82] / 180°` | 11.58 | 12 / 169 |
| torso-free `[0.03, 0, 0.85] / 172.5°` | 17.04 | 0 / 0 |

The torso pairs are the actor's head and chest in the giant's chest and belly during the hug-and-lift
(`4-2`, `2-0`, `2-2`, arm pairs `11-2`, `18-6` at samples 16–102); pushing the giant away clears them only by
breaking the grip. See `screenshots/giant159.jpg`.

**160 / 162 with and without the actor-root rebase** (`screenshots/giant160_162.jpg`):

| Case | Actor pop (cm) | Receiver placement | Receiver seam (cm) | Torso samples |
|---|---|---|---|---|
| 160 runtime | 25.0 | `[0.09, 0, 0.99] / -177°` | 0.07 | 0/42 |
| **160 rebase (`17160`)** | **0.0** | **`[0.02, 0, 0.75] / -177°`** | 0.07 | 23/42 (the 159 hug continued) |
| 162 runtime (catalog) | 30.6 | `[-0.01, 0, -0.70] / 4°` | 5.25 | 0/52 |
| **162 rebase (`17164`)** | **4.9** (loop mean) | **`[0.01, 0, -0.40] / 0°`** (local grid) | 5.83 | 0/52 |

## 4. Part A2 — every reachable receiver without a placement

**Reachability** (`scripts/scan.py`, families with evidence in `analysis.json → scan.families`): lock-up tables
1–64/73–81/108–138, back counters 84/85 (non-giant defender), apron 145–152, giant 159–162, outside 287+, counter
punch 180/181, kick-catch 182–185, strong-strike counters 187/189/191 and running counters 193–199 are reachable; the
corner running counters 201/203 are an edge case (a corner target cannot be guarding at contact). Derived
front/turnbuckle variants count only if a playable defender style selects them; links, counter links and hold/pin
continuations inherit their parents' reachability (every parent edge of every owner). Not reachable: combos 65–72/82–83,
Irish-whip grapples 86–95 (states 91/92), double teams, running grapples 104/105, turnbuckle counters 141/142, strong
strikes 176–179 (states 43/44), ground attacks 209–216, apron strikes/stomps, armbar/choke reversals.

**Proposals** (`screenshots/missing_lockup.jpg`, `missing_strike_counters.jpg`, `missing_continuations.jpg`; seam =
worst over the start references, mean over a lock-up loop; actor = the actor's own start pop):

| File | Move | Slots | Owners | Kind | Proposal | Status | Method | Seam cm | Actor cm | Torso |
|---|---|---|---|---|---|---|---|---|---|---|
| 13442 | rev 1/1 only (Hopping Rolling Pin reversal) | 36 | 3 | swap | `[0.03,0,0.73]/-177.5` | likely | continuity + BVH local | 6.3 | 14 | 9/26 |
| 14772 | Counter Back Flip | 84,85 | 4 | back counter | `[-0.02,0,-0.77]/3.5` | hypothesis | continuity | 4.8 | 4 (28 via link 131) | 2/31 |
| 14766 | Counter Snapmare | 85 | 3 | back counter | `[-0.05,0,-0.79]/-2` | hypothesis | continuity + BVH local | 11.2 | 7 (27 via link 131) | 1/20 |
| 16836 | Sunset Flip Over Ropes | 150 | 12 | apron | `[0.04,0,0.85]/-173` | likely | continuity + BVH local | 7.2 | 5 | 15/46 |
| 16844 | Suplex to Outside | 150,151 | 7 | apron | `[0.03,0,0.75]/176.5` | likely | continuity + BVH local | 7.2 | 5 | 4/49 |
| 16856 | Powerbomb to Outside | 151 | 1 | apron | `[-0.02,0,0.70]/-171.5` | likely | continuity + BVH local | 8.0 | 5 | 11/63 |
| 15345 | Strong Attack [B] | 180 | 7 | strike counter | `[0,0,1.10]/180` | hypothesis | exact duplicate of `15346/15347` | — | — | 0/14 |
| 15357 | Strong Attack [A/B] | 180 | 2 | strike counter | `[0,0,1.10]/180` | hypothesis | exact duplicate of `15346/15347` | — | — | 0/14 |
| 15363 | Falling Arm Breaker | 180 | 1 | strike counter | `[0.28,0,1.07]/-165` | hypothesis | chain from 187 `15031/15032` (fit 1.9 cm) | 1.9 | 8 | 0/49 |
| 15365 | Back Slide | 181 | 2 | strike counter | `[-0.03,0,0.85]/179.5` | hypothesis | same take as its pin `15366/15367` | — | — | 8/27 |
| 15375 | Mahistrol Cradle | 181 | 1 | strike counter | `[0,0,0.70]/180` | hypothesis | facing sweep (grip first) | — | — | 7/35 |
| 15063 | Dropkick to Knee 01 counter | 187,191 | 6 | strike counter | `[0,0,0.76]/180` | hypothesis | facing sweep | — | — | 0/8 |
| 15119 | Russian Hook Punch counter | 187 | 1 | strike counter | `[0,0,0.88]/180` | hypothesis | facing sweep | — | — | 0/14 |
| 15058 | Jumping Front Dropkick counter | 189–203 | 11 | strike counter | `[0,0,1.02]/180` | hypothesis | facing sweep | — | — | 0/16 |
| 15090 | High Spinning Wheel Kick counter | 191,197,203 | 3 | strike counter | `[0,0,1.00]/180` | hypothesis | facing sweep | — | — | 0/16 |
| 15220 | Clothesline L 02 counter | 197,199,203 | 2 | strike counter | `[0,0,1.42]/180` | hypothesis | facing sweep | — | — | 0/21 |
| 15239 | Spinning Wheel Kick 01 counter | 197,199,203 | 4 | strike counter | `[0,0,0.94]/180` | hypothesis | facing sweep | — | — | 0/12 |
| 15289 | Spear counter | 199,203 | 1 | strike counter | `[0,0,1.06]/180` | hypothesis | facing sweep (grip first) | — | — | 9/12 |
| 15261 | Thump running counter | 201 (edge) | 1 | strike counter | `[0,0,0.86]/180` | hypothesis | facing sweep | — | — | 0/8 |
| 15367 | Back Slide part 2 (pin) | 297… | 3 | continuation | `[-0.03,0,0.85]/179.5` | hypothesis | same take (181) | 6.7 | 35 | 0/16 |
| 15575 | Shoulder Thrusts part 2 | 300… | 20 | continuation | `[0,0,0.70]/180` | hypothesis | same take (108) | 5.2 | 29 | 0/12 |
| 15523 | 10 Punch part 2 | 302… | 15 | continuation | `[0,0,0.70]/180` | hypothesis | same take (113) | 0.9 | 43 | 0/11 |
| 15513 | Foot Choke part 2 | 304… | 5 | continuation | `[0,0,0.70]/180` | hypothesis | same take (118) | 1.1 | 45 | 0/16 |
| 15565 | Knee Strikes part 2 | 304… | 8 | continuation | `[0,0,0.70]/180` | hypothesis | same take (118) | 2.5 | 45 | 1/22 |
| 15491 | Multiple Clothesline part 2 | 306… | 2 | continuation | `[0,0,0.70]/180` | hypothesis | same take (123) | 1.8 | 36 | 0/13 |
| 15471 | Flury part 2 | 307,312 | 1 | continuation | `[0,0,0.70]/180` | hypothesis | same take (113) | 3.3 | 5 | 0/6 |
| 15689 | Dragon Rana part 2 (pin) | 311 | 1 | continuation | `[0,0,0.70]/180` | hypothesis | same take (128) | 0.4 | 210 | 12/12 |
| 13166 | strike-counter hold part 2 | 312… | 8 | continuation | `[0.24,0,0.57]/-179.5` | likely | continuity from 199 `15121/15122` | 1.1 | 3 | 0/16 |
| 15539 | Thump part 2 | 312,315 | 1 | continuation | `[0,0,0.70]/180` | hypothesis | same take (123) | 2.0 | 38 | 5/29 |
| 15377 | Mahistrol Cradle part 2 (pin) | 313 | 1 | continuation | `[-0.24,0,-0.60]/-179.5` | hypothesis | continuity from 15375 (this packet) | 1.4 | 10 | 7/7 |
| 15637 | Stink Face part 2 | 314 | 1 | continuation | `[0,0,0.70]/180` | hypothesis | same take (128) | 2.1 | 63 | 13/13 |

Rules (`scripts/measure.py`): lock-up, swap and chain starts use the continuity fit, then a ±5° / ±0.06 m BVH grid
may move it for fewer torso samples at ≤ 2 cm more seam (never for a shared take). Strike counters have no fixed
previous pose (the striker is anywhere in reach), so the order is: exact duplicate of a placed pair → same take with
a continuation → chain continuity (fit ≤ 5 cm) → a BVH distance line under the facing prior (yaw 180°, tx 0, like
every placed strike counter): fewest torso samples, contact at sample 0, most contact samples, middle of the run;
if that lands ≥ 1.70 m away or touches on < 30 % of samples the move's torso contact is authored (cradles, spears)
and the grip (contact at sample 0) comes first. An unconstrained grid drifted to its tx edge (±0.18 m) and is only
reported. Contacts in the hold continuations with torso samples (Stink Face, Dragon Rana pin) are the authored hold.

## 5. Continuation actor-pop audit (GP-D6)

`analysis.json → continuation_actor_jump_audit` lists all 57 reachable parent → continuation edges of the 23
playable wrestlers with the actor's start pop under today's runtime, the parent's root travel and whether the pair
shares the take. 42 pop more than 10 cm (31 of them already have a catalog placement, most `raw` category
values); for the 27 same-take edges the pop equals the parent's root travel. Largest: Dragon Rana pin 210 cm,
`13817→13819` 172 cm, `14576→14578` 153 cm, `14320→14322` 99 cm; common ones: 10 Punch (15 owners) 43 cm, Shoulder
Thrusts (20 owners) 29 cm, `13779→13781` (16 owners) 29 cm, `14414→14416` (12 owners) 36 cm. The placements in §4 are
the in-take ones (the pair stays consistent); re-basing the actor pelvis at continuation entry removes the pop.

**Re-based (`gp_d6_rebased_actor_cm`).** The continuation's first pelvis is set on the parent's last drawn pelvis
(x/z), with the yaw `applyEnding` leaves. On the 30 same-take edges the actor start drops to 0.34–4.95 cm, except
Stalling Piledriver `13975→13977`: its parent turns 44.3° at the end, so it goes from 20.4 to only 18.7 cm (0.33 cm
if that turn is undone). The list is in `proposed_data.continuation_pelvis_rebase.edges`.

**Receiver corrections** (`same_take_receiver_corrections`). Nine same-take back holds have the category value
`[0, 0, 0.16] / 0°` (`raw`), but their take continues the back lock-up move placed at `[0, 0, 0.39] / 0°`:

| Receiver | Hold | Receiver seam, re-based: catalog → parent's placement (cm) | Without re-base (cm) |
|---|---|---|---|
| `14387` | Sleeper Hold | 25.1 → 3.6 | 24.5 → 4.0 |
| `14397` | Abdominal Stretch | 22.5 → 1.3 | 22.6 → 1.2 |
| `14407` | Surfboard Stretch | 22.5 → 0.9 | 23.4 → 1.9 |
| `14417` | School Boy | 21.3 → 2.7 | 21.0 → 3.5 |
| `14509` | German Suplex Pin | 22.4 → 1.2 | 30.4 → 7.6 |
| `14579` | German Suplex/Roll Pin | 23.5 → 0.7 | 23.5 → 0.8 (and `14536→14578`, not same take: 18.1 → 4.9) |
| `14621` | Rear Naked Choke | 23.2 → 1.6 | 23.5 → 1.8 |
| `14661` | Abdominal Neck Wrench | 22.8 → 2.2 | 21.4 → 3.7 |
| `14742` | Multiple German Suplex | 21.2 → 2.0 | 22.2 → 1.2 |

Outside the same take, 19 of the 27 edges keep receiver seams above 10 cm at their existing `raw` catalog values
(up to 3.3 m, `13727→13730`). They are not reviewed here (`continuation_actor_jump_audit[*].receiver_seam_cm`;
"runtime" is relative to the drawn actor when the actor itself jumps more than 10 cm).

## 6. Part B — KC-D4 five-move review

Whole-move grid around family A (yaw 181–201° step 5, tx −0.15…0.09, tz 0.96…1.20 step 0.04; 245 candidates), seam =
the moved kicker's world seam against catch sample 14 (`screenshots/kc_review.jpg`):

| Master | Move (files) | Family A torso samples / pairs, seam s14 | Best at ≤ 5 cm | Torso-free | Decision |
|---|---|---|---|---|---|
| 5460 | Manhattan Drop Counter (`15422/15423`) | 13/32, 99, 2.42 cm | `[0.01,0,1.12]/186`: 7, 41, 4.96 cm | `[-0.07,0,1.08]/201` at 6.5 cm | **override** |
| 5470 | Pushing Takedown Counter (`15416/15417`) | 1/20, 2, 2.39 cm | family | `[-0.07,0,1.08]/201` at 5.4 cm | keep family |
| 5560 | Counter Stunner (`15450/15451`) | 1/52, 32, 1.15 cm | `[-0.03,0,1.12]/186`: 0, 0, 4.05 cm | same | **override** |
| 5480 | Sidewalk Slam Counter (`15424/15425`) | 19/36, 833, 2.25 cm | `[-0.03,0,1.12]/196`: 18, 568 | none ≤ 10 cm | keep family |
| 5550 | Capture Suplex Counter (`15436/15437`) | 8/32, 345, 1.96 cm | `[-0.07,0,1.08]/196`: 7, 227 | none ≤ 10 cm | keep family |

GP-D4 rule: override only if the ≤ 5 cm candidate removes the torso samples, or halves the torso pairs and cuts the
torso samples by a quarter. Worst mid-loop seams rise from 7.3/8.7 cm to 10.7/10.7 cm for the two overrides
(the KC-D10 render blend covers the posture part).

## 7. Part C — records that link to slot 183

Owners from `nm-resolved-movesets.csv` (64 reference wrestlers, first costume) joined to the playable roster;
the link plays the *owner's* slot 183 with the same actor/receiver (`moveEndings.attackEnding` → `counter`,
`strikeCombat.prepareEnd` → `counters.moves.prepare(owner, 183, …, 100, 101)`), snapped (`blendEntry` is only for
TS and out of 105/106), the actor turned by the record's `endTurn` (`applyEnding`).

| Record | Files | Owners (playable) | Own placement | 183 receiver jump, family A (cm) | Per-record link placement (worst seam) |
|---|---|---|---|---|---|
| 861 Spinning Back Kick 04 counter | `15047/15048`, len 6 | 44 (albert, andre, bradshaw, buh-buh-ray, bull-buchanan, jericho, d-von) | `[0,0,1.45]/180` hypothesis | 11.1–12.3 (actor 2.3–3.9; 12.4 into 5470) | `[-0.02,0,1.19]/175` (4.9) |
| 1688 返し ("kaeshi") | `17310/17311` | none | none | — | — (unreachable) |
| 2061 rev 1/1 Catch (knee strikes 01/03 reversal) | `13331/13332`, len 40, endTurn −20.7° | 6 (steve-austin 46, aki-man, chris-jericho 21) | `[0,0,0.63]/180` raw, **same take as 13333/13334 and 13449/13450 at t9 6 (0.0 cm)** | 42.7–44.1 (33 without endTurn) | `[0.24,0,0.74]/-159.5` (4.5) |
| 2064 rev 1/1 Catch (knee strikes 02) | `13343/13344` | 5 (none playable) | `[0,0,0.63]/180` raw, same take (0.0 cm) | 75.8–77.1, actor 44–51 | `[0.11,0,0.32]/-159.5` (2.6) |
| 2095 rev 1/1 only (tie-up knee strikes) | `13749/13750`, endTurn −13.7° | 2 (none playable) | `[0,0,0.63]/180` raw (start 4.9–6.7 cm) | 32.2–32.3 | `[0.20,0,0.85]/-163.5` (3.4) |

Under the Part B overrides 861 → 5460 drops to 9.0 cm; 2061 → 5460 stays 43.3 cm. Keeping the runtime endTurn is
right for the actor (2061 → 5470: 9.6 cm with it, 17.4 cm without). **M10-08** (seed 1 tick 2720, Austin vs AKI
Man, both Austin's moveset) plays 2061 and then Austin's 183 = master 5470 Pushing Takedown `15416/15417`: today a
43.4 cm receiver snap; with GP-D7 4.5 cm. **Preloading:** `strikeClipFiles` preloads every moveset's
strike-counter slots (180–185 and odd 187–203), so 183 is always loaded; `frontGrappleClips` loads 13331/13332 with
the derived front variants and visits counter links. No cold load is needed (`screenshots/link183.jpg`).

## 8. Contact sheets

| Sheet | Content |
|---|---|
| `giant159.jpg` | lock-up ghosts vs 159 start (chosen, continuity, lock-up value), the move at the chosen placement (three-quarter and side) |
| `giant160_162.jpg` | 160 swap runtime vs rebase, 160 through the move, 161 start and move, 162 runtime vs rebase |
| `kc_review.jpg` | each KC-D4 move: start under family A, the worst torso sample, the override at that sample and at its start |
| `link183.jpg` | each link record's last pair (ghosts) and two owners' 183 starts under family A and the per-record placement |
| `missing_lockup.jpg` | 13442, 14772, 14766, 16836, 16844, 16856: start against the previous pose, then three move samples |
| `missing_strike_counters.jpg` | the 13 strike counters: start (chain ghosts where one exists) and four move samples |
| `missing_continuations.jpg` | the 12 continuations: parent's last pair (ghosts) vs the runtime start (shows the GP-D6 pop), then the loop |

## 9. Reproduction and verification

`scripts/run_all.sh` runs, in order: the Vitest probe (`placement_scan.probe.ts`, packet-local config, cache in
the work dir) → `scan.py` → `facts.py` → `measure.py prefit` → 19 whole-move Blender sweeps → `measure.py mid` → 23
local sweeps → `measure.py post` → 1 sweep → `measure.py final` → `tiles.py` → 7 Workbench renders +
`build_sheet.py` → `build_outputs.py`. Blender jobs run 6 at a time (`JOBS`). Verified 2026-12-17 after the last
script change: two consecutive clean runs from the repo root exited 0 in about 2 minutes each. They produced
identical SHA-256 for `analysis.json` and all seven JPGs, and left no `__pycache__` or temp files in the
repository or `/tmp`.

## 10. Limits

- Both bodies are the Austin reference mesh; Andre's model is bulkier, so the giant torso counts are lower bounds.
- The strike-counter placements (`hypothesis`) rest on contact geometry only; the real start depends on where the
  striker stands when the guard answer fires. Review them in play.
- Seams measure the skeleton; the render blend and shadows are not modelled. Turnbuckle and apron surfaces are not
  modelled (heights come from the clips).
- Records 2064/2095 and the 64-wrestler owner lists are reference data; only 861 and 2061 have playable owners.

## 11. Files

`analysis.json` (scan, Part A/B/C detail, continuation audit and receiver corrections, `proposed_data`: 48 catalog
placements, rebase files, same-take edges, link-183 placements), `screenshots/*.jpg`, and `scripts/`:
`run_all.sh`, `placement_scan.probe.ts` + `vitest.probe.config.mts`, `scan.py`, `facts.py`, `common.py`,
`measure.py`, `blender_tool.py` (overlap/sweep/render), `tiles.py`, `build_sheet.py`, `build_outputs.py`.
