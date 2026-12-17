# Item 3 Batch 4 pre-integration contract audit

**Base:** `8776e8ae2a2f2051e291fb07d3e58eab4fec00c2`, the same commit as `main` at gate start. Commands ran from the isolated `chaotix610/audit-item3-batch4` worktree. The handoff names Codex gpt-6.2-sol for the regression gate and TypeScript integration. The coordinator approved this session for the documentation-only audit.

**Integration status.** The three slices still need implementation. All 62 ground-strike moves and six shared ground-hit reactions already resolve in the catalog. Pick-up has verified asset evidence and needs live identity and timing rows. Step-over and run-up have both identity and engine timing. The replay-impact routes are Knee Strikes 01’s non-same-take submission, which the gate already plays, and the eight voluntary runs that currently stop against a lying opponent. The replay gate has no coverage of successful ground reversals.

## 1. Baseline gate

| Check | Result on `8776e8ae` |
|---|---|
| `npm run typecheck` | Exit 0. `vue-tsc --noEmit` reported 0 errors. |
| `npx vitest run --maxWorkers=2` | Exit 0. **81 files, 1,614 tests passed** in 166.56 s (Vitest 5.0.4). Includes the two M10-08 matrix tests (110 simulations) and `singlesRoster.test.ts`’s 529 directed certificates (23 × 23, including mirrors). |
| `grappleResources` in `src/` | 0 production references or callers. The module is exercised by the unit audit. |
| Browser APIs under `src/game/combat/` | 0 DOM, actual `window` / `document`, Web Storage, IndexedDB, or browser-global API references. Broad text scan returned four comments/string literals using “window” for gameplay timing. Also 0 Vue, Babylon, research CSV or `#data` imports in this subtree. |
| Legacy GLB in `src/` | 0 references to `aki_man_2x`, `legacy/aki_man_2x.glb` or any `legacy/*.glb` path. |
| `npx vite build --outDir /tmp/vpg-b4-audit-build --emptyOutDir --manifest` | Exit 0 (Vite 8.3.4, 9,578 modules, 11.15 s). **6,204** manifest keys, including one `isEntry` (`index.html`), 65 `isDynamicEntry` and 6,138 other entries. 293 JS entries, 5,829 GLBs and 82 other assets. **0** matches for `CombatSandbox`, `MatchDevTool`, or `HfsmEditor` in manifest keys and values, case-insensitive. Temporary output removed after inspection. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/home/chris/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome npm run test:browser:combat` | Exit 0. **68/68 passed** (12.7 min, Chromium revision 1254, one worker). |
| `git diff --stat -- dist/` | Empty. |

### M10-08 ordered replay digest and coverage

**Ordered SHA-256 aggregate:** `22da325d04b712726785ea40bca9479558e5975a606b36d30fdd69844d0e6996`. For each completed simulation, hash the UTF-8 bytes of `JSON.stringify(trace)` from `runAuditedSingles` with SHA-256. Append the lowercase hex digest and one LF to the aggregate input, including the final LF. Then SHA-256 that byte stream. Order is the 50 CPU-vs-CPU runs followed by the 60 scripted-human-vs-CPU runs, in the tests’ seed, matchup or preset/index order, first run then identical replay. The tests still assert full equality within each of the 55 pairs. 102 runs reached 3,600 updates and two each ended at 2,453, 2,675, 3,165 and 3,350, for **390,486** total. Node 22.22.2.

The read-only probe ran disposable Vitest copies of both test files with the original assertions (23/23 passed). It observed successful `Mat.commitPin` / `commitSubmission` calls by outgoing and incoming actor/receiver file IDs, `Mat.checkGroundReversal` rolls, `Match.pair` role swaps and named gaps, and the live input and physics call sites. The scoped hooks only observed data and delegated to the original methods. Temporary copies and probe output were removed. [Replay fixture](../../tests/combat/cpuIntegration.test.ts#L220) · [Roster fixture](../../tests/combat/singlesRoster.test.ts)

| Probe | 110 M10-08 simulations | Other cases in the two test files |
|---|---|---|
| 27 non-same-take seams | **72 commits in 50 runs**, all record **2059** Knee Strikes 01, `13333/13334 → 13335/13336`, into `72/73`. First hit was seed 0, Hard vs Hard, match tick 1,426, wrestler index 1. All 26 other edges had zero commits. 386 total authored-continuation commits in 102 runs. | Four authored-continuation commits in the dedicated mat and RNG-isolation cases, zero from the 27-edge inventory. The roster fixture certifies routing without running a match. |
| `70/71` reversal | 596 ground entries in 108 runs. Zero first eligible defender rolls, successful rolls, swaps or ground reversal gaps. | Two ground entries and zero rolls or swaps. The dedicated test’s valid reversal press is a lock-up reversal in `82`. A separate case asserts that the unreviewed `71` response produces no CPU action. |
| R near downed / pick-up | Zero standing R press or hold samples at the action hook against an available, unpaired, same-area `49` focus within 100. Zero `56/57` transitions. | Zero observed triggers. |
| Run over downed / step-over | Zero standing Run presses with that focus within 100. **Eight** voluntary state-3 overlaps with an available, unpaired, same-area `49` opponent at ≤66, all stopped in `1`. Eight runs, first seed 0 Hard vs Hard, tick 3,542, wrestler index 0. Zero `158/159` transitions. The overlap measurement uses the existing collision band since the source gives no step-over distance. | Zero observed triggers. |
| Ground strikes and ground-hit reactions | Zero B samples at the standing or voluntary-running action hooks within the corresponding `49` range and aim cone, and zero `40/97/98/99` transitions. Proximity probe used <120 / <30° standing and <130 / <45° running. | Zero observed triggers. State 99’s dive branch has separate `ringPositions.test.ts` coverage. |

Re-baseline the replay digest when accounting for Knee Strikes 01’s seam or changing the run collision outcome. The determinism requirement continues to be equality of the two runs for each seed and assignment. The digest measures committed gameplay trace fields with positions rounded to two decimals. The edge counts and input overlap observations capture paths outside those trace fields.

## 2. Slice 1 — Ground strikes and state 99

### Source routing

| Slots | Source trigger | Required conditions |
|---|---|---|
| 209 / 210 | Standing `1` + B → `97` | Lying up/down respectively. Range <120, facing angle <341 source units (about 30°). Weapon branch uses `40`. |
| 211 / 212 | Running `3` + B → `98` | Lying up/down. Range <130, facing <512 source units (45°), voluntary run, whipped bit `0x20` clear. |
| 213 / 214 | Standing `1` + B → `97` | Sitting / sitting with face-down flag. Same standing range and facing gate. |
| 215 / 216 | Running `3` + B → `98` | Sitting / sitting with face-down flag. Same running gate and whip exclusion. |

`nm-player-states.csv` confirms standing `97` at handler `0x80123bd4`. The row for `98` calls its entry untraced, while `nm-slot-map.csv` supplies the confirmed running slot selector (`0x801109D8`, table `0x801469B8`). Standing uses table `0x801469B0`. All slots are populated for all 64 reference wrestlers. [State rows](../../data/reference/no-mercy/nm-player-states.csv) · [Slot selectors](../../data/reference/no-mercy/nm-slot-map.csv)

The source hit window is t3–t4, with automatic contact on an eligible lying target in an overlapping location for hit types 2 and 4. Range and facing choose the attack at entry. The contact pass follows the ground hit rules and preserves first-hit ownership. The source establishes the six ground-hit reaction clips and their ends. It leaves the exact choice of kind and “other side” within the set open for further source review. Keep the weapon and dive paths distinct at call sites. [MOVE-SYSTEM §10](MOVE-SYSTEM.md#10-strikes-confirmed) · [Dives packet](../animations/dives-and-pins-packet.md)

### Inventory and timing

The audit joined `_all-wrestlers.json` by `rosterIndex` to `nm-resolved-movesets.csv`, then used the assigned master and its damage record and actor/receiver files. All four costume rows per reference wrestler agree in these slots. A live Vitest probe independently resolved the 64 catalog movesets and 23 production Singles records using `availableAttack`. AKI Man borrows Austin’s moveset. The **512** reference assignments use **62** records/masters and the **184** Singles assignments use **34** of those. All assignments are stored. [Roster resolver](../../src/data/combat/singlesRoster.ts) · [Reference assignments](../../data/reference/no-mercy/nm-resolved-movesets.csv)

- All 62 records have flags `0x00002000` (`works_on_a_giant`). The `0x1800` carry/rope mask, Special-only flag dependency, `no_return_to_stance`, and `link_slot` are zero throughout. Three conditional Special damage entries are separate damage data: record 1144 (40 after 1851), 1155 (30 after 1429), and 1157 (40 after 2112). All 62 have reaction class and Special reaction index 0, so those bytes do not distinguish the six ground reactions.
- Seven actor clocks do end in a down posture: 1124 → code 46, and 1125, 1126, 1127, 1128, 1131 and 1161 → code 20. The current generic strike exit sends an unflagged actor to `48`, while applying the clip’s posture and end turn. The authored down poses need an explicit `97/98` end contract before choosing whether the actor remains down. Actor end-code distribution is 1 × 32, 2 × 20, 13 × 3, 20 × 6 and 46 × 1. Receiver codes are 0 × 1, 1 × 33, 2 × 19, 13 × 3, 20 × 5 and 46 × 1.
- All **124** distinct actor/receiver files resolve through catalog record/role joins and have move CSV clocks. There are **0** identity gaps, **0** move-timing gaps, **0** explicit file-map entries, and **0** engine CSV rows for this set. All 62 actor move timings have source location code 0. In 36 files the CSV gameplay clock is one update longer than the baked `played_half_frames` (16168, 16169, 16170, 16173, 16174, 16181, 16190, 16211, 16212, 16215, 16218, 16219, 16226, 16234, 16519, 16520, 16522, 16524, 16525, 16527, 16529, 16530, 16531, 16535, 16538, 16540, 16546, 16547, 16548, 16550, 16552, 16553, 16555, 16556, 16557, 16564). `AnimationPlayer` clamps sample selection to the last baked frame and keeps the gameplay clock. The probe found **0** of the playable actor files already in the per-wrestler strike startup union. [Animation resolver](../../src/data/combat/animations.ts#L22) · [Animation player](../../src/game/combat/animation.ts#L92)
- The receiver file from a move master identifies the paired asset. Ground-strike runtime damage uses the shared state-99 reaction chosen at contact. `strikePoints` retain the three record bytes in order even though the source’s automatic hit types use the location test. [Record decoder](../../src/data/combat/records.ts#L38)

`M length/end/windowBegin/windowEnd` gives the effective move timing for that file, in simulation updates. The last column counts assignments in the 64 reference and 23 Singles inventories. The raw flags are uniform as documented above.

| Record | Master | Move | Actor / receiver files | Actor / receiver catalog IDs | Actor / receiver clock | strikePoints | Ref / Singles |
|---|---|---|---|---|---|---|---|
| 1118 | 7780 | Austin Elbow Drop | 16545/16546 | austin-elbow-drop-ground-strike / jumping-body-splash-ground-strike | M 57/2/31/33 / M 51/2/26/27 | 16,19,17 | 1/2 |
| 1119 | 7790 | Backflip Splash | 16539/16540 | backflip-splash-ground-strike / soccer-kick-02-ground-strike | M 58/2/36/37 / M 27/1/13/14 | 3,2,1 | 3/1 |
| 1120 | 7800 | Big Splash | 16534/16535 | big-splash-ground-strike / elbow-drop-02-ground-strike | M 56/2/30/31 / M 25/46/14/15 | 3,2,1 | 5/2 |
| 1121 | 7810 | Buchanan Stomp | 16536/16537 | buchanan-stomp-ground-strike / scotty-worm-chop | M 32/1/16/18 / M 54/13/32/34 | 15,13,14 | 2/1 |
| 1124 | 7840 | Elbow Drop 02 | 16535/16536 | elbow-drop-02-ground-strike / buchanan-stomp-ground-strike | M 25/46/14/15 / M 32/1/16/18 | 16,19,3 | 18/8 |
| 1125 | 7850 | Elbow Drop 03 | 16521/16522 | elbow-drop-03-ground-strike / stomp-01-ground-strike | M 30/20/21/22 / M 27/1/14/15 | 16,19,3 | 6/3 |
| 1126 | 7860 | Elbow Drop 04 | 16519/16520 | elbow-drop-04-ground-strike / elbow-drop-06-ground-strike | M 39/20/26/27 / M 39/20/29/30 | 16,19,3 | 7/2 |
| 1127 | 7870 | Elbow Drop 05 | 16518/16519 | elbow-drop-05-ground-strike / elbow-drop-04-ground-strike | M 32/20/19/20 / M 39/20/26/27 | 16,19,3 | 1/0 |
| 1128 | 7880 | Elbow Drop 06 | 16520/16521 | elbow-drop-06-ground-strike / elbow-drop-03-ground-strike | M 39/20/29/30 / M 30/20/21/22 | 16,19,3 | 3/1 |
| 1129 | 7890 | Falling Headbutt | 16530/16531 | falling-headbutt-ground-strike / jumping-punch-ground-strike | M 79/1/36/37 / M 39/20/25/26 | 5,4,3 | 3/2 |
| 1130 | 7900 | Flip Splash | 16528/16529 | flip-splash-ground-strike / leg-drop-ground-strike | M 50/2/24/25 / M 45/2/29/30 | 3,2,1 | 3/1 |
| 1131 | 7910 | Jumping Punch | 16531/16532 | jumping-punch-ground-strike / knee-drop-01-ground-strike | M 39/20/25/26 / M 36/1/22/23 | 17,18,16 | 2/0 |
| 1132 | 7920 | Jumping Body Splash | 16546/16547 | jumping-body-splash-ground-strike / jumping-stomp | M 51/2/26/27 / M 41/1/21/22 | 5,4,3 | 2/2 |
| 1133 | 7930 | Jumping Shoulder Drop | 16548/16549 | jumping-shoulder-drop / sak-fu-stomp | M 65/2/29/30 / M 38/1/21/22 | 5,4,3 | 1/0 |
| 1134 | 7940 | Jumping Stomp | 16547/16548 | jumping-stomp / jumping-shoulder-drop | M 41/1/21/22 / M 65/2/29/30 | 15,8,13 | 1/0 |
| 1135 | 7950 | Knee Drop 01 | 16532/16533 | knee-drop-01-ground-strike / knee-drop-02-ground-strike | M 36/1/22/23 / M 58/2/33/35 | 13,14,15 | 5/2 |
| 1136 | 7960 | Knee Drop 02 | 16533/16534 | knee-drop-02-ground-strike / big-splash-ground-strike | M 58/2/33/35 / M 56/2/30/31 | 13,6,14 | 3/1 |
| 1137 | 7970 | D'lo Leg Drop | 16544/16545 | dlo-leg-drop / austin-elbow-drop-ground-strike | M 71/1/42/43 / M 57/2/31/33 | 6,7,8 | 1/1 |
| 1138 | 7980 | Leg Drop | 16529/16530 | leg-drop-ground-strike / falling-headbutt-ground-strike | M 45/2/29/30 / M 79/1/36/37 | 13,15,14 | 9/2 |
| 1140 | 8000 | Pimp Leg Drop | 16538/16539 | pimp-leg-drop-ground-strike / backflip-splash-ground-strike | M 87/13/50/52 / M 58/2/36/37 | 13,6,14 | 3/0 |
| 1141 | 8010 | Road Dogg Knee Drop | 16542/16543 | road-dogg-knee-drop-ground-strike / rock-stomp-ground-strike | M 76/2/49/51 / M 38/1/23/25 | 13,6,1 | 2/0 |
| 1142 | 8020 | Rock Stomp | 16543/16544 | rock-stomp-ground-strike / dlo-leg-drop | M 38/1/23/25 / M 71/1/42/43 | 8,6,7 | 2/0 |
| 1144 | 8040 | Scotty Worm Chop | 16537/16538 | scotty-worm-chop / pimp-leg-drop-ground-strike | M 54/13/32/34 / M 87/13/50/52 | 18,17,16 | 1/0 |
| 1145 | 8050 | Senton Splash | 16527/16528 | senton-splash-ground-strike / flip-splash-ground-strike | M 45/2/21/22 / M 50/2/24/25 | 3,2,1 | 1/0 |
| 1146 | 8060 | Soccer Kick 01 | 16524/16525 | soccer-kick-01-ground-strike / cocky-kick-ground-strike | M 27/1/14/15 / M 27/1/13/14 | 15,13,13 | 2/1 |
| 1147 | 8070 | Soccer Kick 02 | 16540/16541 | soccer-kick-02-ground-strike / elbow-drop-01-ground-strike | M 27/1/13/14 / M 78/1/35/37 | 15,13,13 | 2/0 |
| 1148 | 8080 | Stomp 01 | 16522/16523 | stomp-01-ground-strike / stomp-02-ground-strike | M 27/1/14/15 / M 30/1/12/14 | 15,13,13 | 32/11 |
| 1149 | 8090 | Stomp 02 | 16523/16524 | stomp-02-ground-strike / soccer-kick-01-ground-strike | M 30/1/12/14 / M 27/1/14/15 | 15,13,13 | 7/3 |
| 1150 | 8100 | Austin Elbow Drop | 16561/16562 | austin-elbow-drop-running-ground-attack / road-dogg-knee-drop-running-ground-attack | M 57/2/31/33 / M 76/2/49/51 | 16,19,17 | 2/4 |
| 1151 | 8110 | Big Splash | 16560/16561 | big-splash-running-ground-attack / austin-elbow-drop-running-ground-attack | M 56/2/30/31 / M 57/2/31/33 | 3,2,1 | 2/1 |
| 1152 | 8120 | Elbow Drop 01 | 16550/16551 | elbow-drop-01-running-ground-attack / elbow-drop-02-running-ground-attack | M 53/1/17/18 / M 32/20/19/20 | 16,19,3 | 45/17 |
| 1154 | 8140 | Hip Press | 16559/16560 | hip-press / big-splash-running-ground-attack | M 68/1/25/26 / M 56/2/30/31 | 1,14,7 | 3/1 |
| 1155 | 8150 | Knee Drop | 16553/16554 | knee-drop-running-ground-attack / stomp-running-ground-attack | M 63/2/21/23 / M 28/1/10/12 | 6,13,7 | 2/0 |
| 1156 | 8160 | Leg Drop | 16556/16557 | leg-drop-running-ground-attack / vince-elbow-drop | M 61/1/23/25 / M 121/2/81/83 | 15,13,14 | 6/3 |
| 1157 | 8170 | People's Elbow | 16563/16564 | peoples-elbow-running-ground-attack / senton-splash-03 | M 75/2/24/25 / M 55/2/19/21 | 16,19,19 | 1/0 |
| 1158 | 8180 | Pimp Leg Drop | 16555/16556 | pimp-leg-drop-running-ground-attack / leg-drop-running-ground-attack | M 87/13/50/52 / M 61/1/23/25 | 13,6,14 | 1/0 |
| 1159 | 8190 | Road Dogg Knee Drop | 16562/16563 | road-dogg-knee-drop-running-ground-attack / peoples-elbow-running-ground-attack | M 76/2/49/51 / M 75/2/24/25 | 13,6,1 | 2/1 |
| 1160 | 8200 | Senton Splash 01 | 16558/16559 | senton-splash-01 / hip-press | M 44/2/19/20 / M 68/1/25/26 | 3,2,1 | 8/0 |
| 1161 | 8210 | Senton Splash 02 | 16552/16553 | senton-splash-02 / knee-drop-running-ground-attack | M 43/20/25/26 / M 63/2/21/23 | 3,2,1 | 3/1 |
| 1162 | 8220 | Senton Splash 03 | 16564/16565 | senton-splash-03 / big-chop-flying-to-standing | M 55/2/19/21 / M 42/1/24/26 | 2,3,1 | 2/0 |
| 1163 | 8230 | Stomp | 16554/16555 | stomp-running-ground-attack / pimp-leg-drop-running-ground-attack | M 28/1/10/12 / M 87/13/50/52 | 15,13,13 | 178/64 |
| 1164 | 8240 | Vince Elbow Drop | 16557/16558 | vince-elbow-drop / senton-splash-01 | M 121/2/81/83 / M 44/2/19/20 | 16,19,17 | 1/0 |
| 1167 | 8270 | Axe Kick 02 | 16190/16191 | axe-kick-02-sitting-up-ground-strike / stomp-02-sitting-up-ground-strike | M 27/1/17/18 / M 30/1/12/14 | 15,13,14 | 1/0 |
| 1169 | 8290 | Chop | 16173/16174 | chop-sitting-up-ground-strike / axe-kick-01-sitting-up-ground-strike | M 33/1/19/20 / M 33/1/19/20 | 18,10,17 | 1/0 |
| 1171 | 8310 | Dropkick to Knee | 16169/16170 | dropkick-to-knee-sitting-up-ground-strike / low-kick-09-sitting-up-ground-strike | M 35/2/12/14 / M 33/1/17/18 | 15,13,14 | 13/8 |
| 1172 | 8320 | Double Axe Handle | 16172/16173 | double-axe-handle-sitting-up-ground-strike / chop-sitting-up-ground-strike | M 33/1/19/21 / M 33/1/19/20 | 20,16,11 | 20/2 |
| 1184 | 8440 | Jumping Front Dropkick | 16167/16168 | jumping-front-dropkick-sitting-up-ground-strike / low-kick-08-sitting-up-ground-strike | M 52/2/11/13 / M 29/1/11/12 | 15,13,14 | 3/0 |
| 1186 | 8460 | Kick | 16171/16172 | kick-sitting-up-ground-strike / double-axe-handle-sitting-up-ground-strike | M 25/1/11/12 / M 33/1/19/21 | 15,13,14 | 20/13 |
| 1192 | 8520 | Low Kick 03 | 16181/16182 | low-kick-03-sitting-up-ground-strike / low-kick-04-sitting-up-ground-strike | M 31/1/18/19 / M 22/1/10/11 | 13,14,15 | 1/0 |
| 1197 | 8570 | Low Kick 08 | 16168/16169 | low-kick-08-sitting-up-ground-strike / dropkick-to-knee-sitting-up-ground-strike | M 29/1/11/12 / M 35/2/12/14 | 15,13,14 | 3/0 |
| 1203 | 8630 | Rock Stomp | 16210/16211 | rock-stomp-sitting-up-ground-strike / flipping-heel-kick | M 38/1/23/25 / M 57/1/19/21 | 8,6,7 | 1/0 |
| 1208 | 8680 | Stomp 02 | 16191/16192 | stomp-02-sitting-up-ground-strike / austin-elbow-drop-sitting-up-ground-strike | M 30/1/12/14 / M 57/2/31/33 | 15,13,13 | 1/0 |
| 1210 | 8700 | Axe Kick 01 | 16218/16219 | axe-kick-01-kneeling-ground-strike / dropkick-to-knee-kneeling-ground-strike | M 33/1/19/20 / M 35/2/12/14 | 15,13,14 | 1/0 |
| 1211 | 8710 | Axe Kick 02 | 16234/16235 | axe-kick-02-kneeling-ground-strike / stomp-02-kneeling-ground-strike | M 27/1/17/18 / M 30/1/12/14 | 15,13,14 | 1/0 |
| 1214 | 8740 | Buchanan Stomp | 16245/16246 | buchanan-stomp-kneeling-ground-strike / elbow-drop-01-kneeling-ground-strike | M 32/1/16/18 / M 78/1/35/37 | 15,13,14 | 1/1 |
| 1217 | 8770 | Double Axe Handle | 16214/16215 | double-axe-handle-kneeling-ground-strike / low-kick-09-kneeling-ground-strike | M 33/1/19/21 / M 33/1/17/18 | 20,16,11 | 37/18 |
| 1225 | 8850 | Flipping Heel Kick | 16211/16212 | flipping-heel-kick / jumping-leg-drop-kneeling-ground-strike | M 57/1/19/21 / M 75/1/37/39 | 15,13,14 | 2/0 |
| 1232 | 8920 | Jumping Leg Drop | 16212/16213 | jumping-leg-drop-kneeling-ground-strike / front-kick-04-kneeling-ground-strike | M 75/1/37/39 / M 25/1/11/12 | 15,13,14 | 5/1 |
| 1235 | 8950 | Knee Drop 03 | 16216/16217 | knee-drop-03 / quick-knee-thrust | M 40/1/14/15 / M 26/1/10/12 | 13,14,15 | 13/2 |
| 1239 | 8990 | Low Kick 03 | 16226/16227 | low-kick-03-kneeling-ground-strike / low-kick-04-kneeling-ground-strike | M 31/1/18/19 / M 22/1/10/11 | 13,14,15 | 1/0 |
| 1248 | 9080 | Quick Knee Thrust | 16217/16218 | quick-knee-thrust / axe-kick-01-kneeling-ground-strike | M 26/1/10/12 / M 33/1/19/20 | 14,1,13 | 2/1 |
| 1250 | 9100 | Rock Stomp | 16257/16258 | rock-stomp-kneeling-ground-strike / armbar | M 38/1/23/25 / M 34/0/1/1 | 8,6,7 | 1/0 |

### Shared reaction assets

The six entries are present in both `animations.json` and the explicit `animation-file-map.json`, with matching embedded GLB file IDs and engine CSV clocks. They have no move-timing rows. They are absent from current shared combat startup files. `E` lists engine length and end code. All six finish in `49`, with even codes 20/38 face up and odd 21/39 face down. [Animation catalog](../../data/animations/animations.json) · [Explicit map](../../data/animations/animation-file-map.json) · [Engine clocks](../../data/reference/no-mercy/nm-engine-animations.csv)

| File | Catalog ID | Explicit map | CSV clock | Baked half-frames |
|---|---|---|---|---|
| 12901 | hit-while-lying-on-the-mat-by-a-ground-attack-kind-1 | hit-while-lying-on-the-mat-by-a-ground-attack-kind-1 | E 16/20 | 16 |
| 12902 | hit-while-lying-on-the-mat-by-a-ground-attack-kind-2 | hit-while-lying-on-the-mat-by-a-ground-attack-kind-2 | E 19/20 | 18 |
| 12903 | hit-while-lying-on-the-mat-by-a-ground-attack-kind-3 | hit-while-lying-on-the-mat-by-a-ground-attack-kind-3 | E 39/38 | 38 |
| 12904 | hit-while-lying-on-the-mat-by-a-ground-attack-other-side-kind-1 | hit-while-lying-on-the-mat-by-a-ground-attack-other-side-kind-1 | E 16/21 | 16 |
| 12905 | hit-while-lying-on-the-mat-by-a-ground-attack-other-side-kind-2 | hit-while-lying-on-the-mat-by-a-ground-attack-other-side-kind-2 | E 17/39 | 16 |
| 12906 | hit-while-lying-on-the-mat-by-a-ground-attack-other-side-kind-3 | hit-while-lying-on-the-mat-by-a-ground-attack-other-side-kind-3 | E 17/21 | 16 |

### Live entry and integration points

| Area | Live behavior and hook |
|---|---|
| Standing input | [`Locomotion.standing`](../../src/game/combat/locomotion.ts#L541) turns toward focus, handles transits, apron and corner climb/run first, then delegates to [`StrikeInput.standing`](../../src/game/combat/strikeInput.ts#L50). B currently requests ordinary `34` tap/hold (choice `34/35/36` via `standingStrikeChoice`). The lying-focus ground selection belongs at the B dispatch, before the ordinary pending choice. |
| Running input | [`Locomotion.running`](../../src/game/combat/locomotion.ts#L828) handles duck and stop, then calls the running action before movement and collision. [`StrikeInput.running`](../../src/game/combat/strikeInput.ts#L61) rejects whipped runs and returns false on B with a lying focus. That exact focus branch is available for `98`. The standing-target route keeps `7`, slots 192/196/200 (or A+B variants), and the existing R/L evade priorities. |
| Actor and match | [`Strikes.start/select/update`](../../src/game/combat/strikes.ts#L55) registers only `7/26/32/34/35/36/37`, advances root motion, checks t3/t4, hits once, and applies clip end turn, location and posture. [`strikeCandidates`](../../src/game/combat/strikeGeometry.ts#L16) excludes lying, paired, unavailable and protected targets for ordinary strikes. Extend the actor leaf/instance route and preserve the ordinary candidate predicate. `advanceStarted` shares the initiating locomotion pass. [`StateRegistry`](../../src/game/combat/stateRegistry.ts#L17) already has `Attacking.GroundStrikes` but neither leaf is registered. [`Match.setState/reactToStrike`](../../src/game/combat/Match.ts#L87) owns solo transitions and protects engagements. |
| Receiver and preview | [`Reactions.receiveLying`](../../src/game/combat/reactions.ts#L119) preflights a clip, writes one damage-pending hit, and enters/restarts `99` through `Match.reactToStrike`. The next receiver step applies damage once and goes through fresh `49` at clip end. The only live caller is the deferred dive path in [`StrikePreview`](../../src/ui/combat/strikePreview.ts#L535), with 12106–12108. Ground dispatch can supply 12901–12906 after selector and damage behavior are agreed. Keep hit-target revalidation at contact (availability, pairing, transition and shared area), including a target that started getting up while B was in flight. |
| Preload and CPU | [`strikeClipFiles`](../../src/data/combat/strikeClips.ts#L16) should stage the chosen ground actor files and six shared hit files if entry remains synchronous. [`buildHostCapabilityCertificate`](../../src/ui/combat/matchBootstrap.ts#L462) certifies existing ordinary branches, and its running predicate tests 192/196/200. [`legalActions`](../../src/game/combat/cpu/actions.ts#L402) requires a standing target for the current running B and exposes ground A/C-Left via a separate posture branch. [`PerceptionAdapter`](../../src/game/combat/cpu/perception.ts#L235) already publishes posture, surface, pose, transition attackability and running context. New CPU ground-B eligibility needs its own certified slots and both reaction families staged where used. Initial parity can keep the current CPU action set. |

### Reference slot matrix

Each cell is a record ID in the inventory above. The master/file/timing row applies to every instance of that record.

| Reference ID | 209 | 210 | 211 | 212 | 213 | 214 | 215 | 216 |
|---|---|---|---|---|---|---|---|---|
| the-rock | 1142 | 1142 | 1157 | 1163 | 1203 | 1250 | 1163 | 1163 |
| steve-austin | 1118 | 1149 | 1150 | 1150 | 1186 | 1217 | 1163 | 1163 |
| undertaker | 1125 | 1138 | 1152 | 1163 | 1172 | 1235 | 1163 | 1163 |
| kane | 1138 | 1148 | 1152 | 1163 | 1172 | 1235 | 1163 | 1163 |
| steven-richards | 1124 | 1148 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| mankind | 1126 | 1138 | 1152 | 1163 | 1172 | 1235 | 1163 | 1163 |
| cactus-jack | 1126 | 1138 | 1152 | 1163 | 1172 | 1235 | 1163 | 1163 |
| mick-foley | 1126 | 1138 | 1152 | 1163 | 1172 | 1235 | 1163 | 1163 |
| shawn-michaels | 1126 | 1149 | 1152 | 1163 | 1172 | 1235 | 1163 | 1163 |
| triple-h | 1136 | 1128 | 1152 | 1163 | 1172 | 1235 | 1163 | 1163 |
| x-pac | 1124 | 1148 | 1156 | 1152 | 1172 | 1217 | 1163 | 1163 |
| mr-ass | 1148 | 1124 | 1152 | 1163 | 1172 | 1217 | 1163 | 1163 |
| road-dogg | 1141 | 1148 | 1159 | 1163 | 1172 | 1217 | 1163 | 1163 |
| chris-benoit | 1149 | 1124 | 1152 | 1163 | 1171 | 1217 | 1163 | 1163 |
| dean-malenko | 1124 | 1136 | 1152 | 1163 | 1171 | 1248 | 1163 | 1163 |
| perry-saturn | 1125 | 1148 | 1152 | 1163 | 1171 | 1217 | 1163 | 1163 |
| eddie-guerrero | 1124 | 1148 | 1161 | 1163 | 1171 | 1217 | 1163 | 1163 |
| chris-jericho | 1148 | 1146 | 1152 | 1163 | 1171 | 1217 | 1163 | 1163 |
| kurt-angle | 1126 | 1148 | 1152 | 1163 | 1171 | 1217 | 1163 | 1163 |
| tazz | 1149 | 1149 | 1163 | 1163 | 1172 | 1217 | 1163 | 1163 |
| test | 1124 | 1148 | 1152 | 1163 | 1172 | 1217 | 1163 | 1163 |
| godfather | 1140 | 1148 | 1158 | 1152 | 1172 | 1232 | 1163 | 1163 |
| d-lo-brown | 1137 | 1135 | 1152 | 1163 | 1172 | 1217 | 1163 | 1163 |
| val-venis | 1136 | 1125 | 1152 | 1163 | 1172 | 1217 | 1163 | 1163 |
| ken-shamrock | 1146 | 1135 | 1152 | 1163 | 1197 | 1235 | 1163 | 1163 |
| rikishi | 1138 | 1148 | 1156 | 1163 | 1172 | 1232 | 1163 | 1163 |
| grand-master-sexay | 1126 | 1148 | 1152 | 1163 | 1172 | 1217 | 1163 | 1163 |
| scotty-too-hotty | 1144 | 1148 | 1152 | 1163 | 1171 | 1225 | 1163 | 1163 |
| edge | 1132 | 1148 | 1152 | 1163 | 1171 | 1217 | 1163 | 1163 |
| christian | 1132 | 1148 | 1152 | 1163 | 1171 | 1235 | 1163 | 1163 |
| matt-hardy | 1131 | 1148 | 1161 | 1152 | 1171 | 1232 | 1163 | 1163 |
| jeff-hardy | 1119 | 1130 | 1163 | 1152 | 1184 | 1232 | 1163 | 1163 |
| faarooq | 1129 | 1138 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| bradshaw | 1124 | 1148 | 1156 | 1163 | 1186 | 1217 | 1163 | 1163 |
| d-von-dudley | 1125 | 1148 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| buh-buh-ray-dudley | 1125 | 1120 | 1152 | 1156 | 1186 | 1217 | 1163 | 1163 |
| hardcore-holly | 1124 | 1135 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| crash | 1124 | 1148 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| big-boss-man | 1135 | 1124 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| albert | 1128 | 1148 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| al-snow | 1148 | 1124 | 1152 | 1163 | 1171 | 1217 | 1163 | 1163 |
| steve-blackman | 1131 | 1129 | 1152 | 1163 | 1186 | 1235 | 1163 | 1163 |
| british-bulldog | 1126 | 1148 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| mark-henry | 1120 | 1148 | 1152 | 1163 | 1172 | 1217 | 1163 | 1163 |
| viscera | 1120 | 1120 | 1154 | 1160 | 1186 | 1217 | 1163 | 1163 |
| andre-the-giant | 1120 | 1129 | 1154 | 1151 | 1186 | 1217 | 1163 | 1163 |
| bull-buchanan | 1121 | 1125 | 1152 | 1163 | 1186 | 1214 | 1163 | 1163 |
| essa-rios | 1119 | 1130 | 1156 | 1152 | 1171 | 1232 | 1163 | 1163 |
| taka-michinoku | 1124 | 1148 | 1152 | 1163 | 1184 | 1217 | 1163 | 1163 |
| chyna | 1124 | 1148 | 1159 | 1163 | 1186 | 1217 | 1163 | 1163 |
| stephanie-mcmahon | 1127 | 1147 | 1155 | 1160 | 1167 | 1211 | 1163 | 1163 |
| tori | 1124 | 1148 | 1152 | 1160 | 1186 | 1217 | 1163 | 1163 |
| terri | 1134 | 1149 | 1163 | 1152 | 1186 | 1217 | 1163 | 1163 |
| trish-stratus | 1145 | 1148 | 1160 | 1163 | 1208 | 1210 | 1163 | 1163 |
| lita | 1119 | 1130 | 1161 | 1160 | 1171 | 1235 | 1163 | 1163 |
| ivory | 1138 | 1149 | 1163 | 1152 | 1172 | 1235 | 1163 | 1163 |
| linda-mcmahon | 1147 | 1121 | 1155 | 1160 | 1197 | 1225 | 1163 | 1163 |
| the-kat | 1128 | 1138 | 1160 | 1156 | 1197 | 1235 | 1163 | 1163 |
| mae-young | 1124 | 1148 | 1154 | 1151 | 1186 | 1217 | 1163 | 1163 |
| ho | 1148 | 1124 | 1152 | 1163 | 1186 | 1248 | 1163 | 1163 |
| vince-mcmahon | 1141 | 1140 | 1164 | 1160 | 1169 | 1217 | 1163 | 1163 |
| shane-mcmahon | 1124 | 1148 | 1152 | 1163 | 1172 | 1217 | 1163 | 1163 |
| earl-hebner | 1133 | 1140 | 1162 | 1163 | 1184 | 1217 | 1163 | 1163 |
| jim-ross | 1135 | 1148 | 1162 | 1163 | 1192 | 1239 | 1163 | 1163 |

### Playable Singles slot matrix

| Singles ID | 209 | 210 | 211 | 212 | 213 | 214 | 215 | 216 |
|---|---|---|---|---|---|---|---|---|
| aki-man | 1118 | 1149 | 1150 | 1150 | 1186 | 1217 | 1163 | 1163 |
| al-snow | 1148 | 1124 | 1152 | 1163 | 1171 | 1217 | 1163 | 1163 |
| albert | 1128 | 1148 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| andre-the-giant | 1120 | 1129 | 1154 | 1151 | 1186 | 1217 | 1163 | 1163 |
| big-boss-man | 1135 | 1124 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| bradshaw | 1124 | 1148 | 1156 | 1163 | 1186 | 1217 | 1163 | 1163 |
| british-bulldog | 1126 | 1148 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| buh-buh-ray-dudley | 1125 | 1120 | 1152 | 1156 | 1186 | 1217 | 1163 | 1163 |
| bull-buchanan | 1121 | 1125 | 1152 | 1163 | 1186 | 1214 | 1163 | 1163 |
| cactus-jack | 1126 | 1138 | 1152 | 1163 | 1172 | 1235 | 1163 | 1163 |
| chris-benoit | 1149 | 1124 | 1152 | 1163 | 1171 | 1217 | 1163 | 1163 |
| chris-jericho | 1148 | 1146 | 1152 | 1163 | 1171 | 1217 | 1163 | 1163 |
| christian | 1132 | 1148 | 1152 | 1163 | 1171 | 1235 | 1163 | 1163 |
| chyna | 1124 | 1148 | 1159 | 1163 | 1186 | 1217 | 1163 | 1163 |
| crash | 1124 | 1148 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| d-lo-brown | 1137 | 1135 | 1152 | 1163 | 1172 | 1217 | 1163 | 1163 |
| d-von-dudley | 1125 | 1148 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| dean-malenko | 1124 | 1136 | 1152 | 1163 | 1171 | 1248 | 1163 | 1163 |
| eddie-guerrero | 1124 | 1148 | 1161 | 1163 | 1171 | 1217 | 1163 | 1163 |
| edge | 1132 | 1148 | 1152 | 1163 | 1171 | 1217 | 1163 | 1163 |
| essa-rios | 1119 | 1130 | 1156 | 1152 | 1171 | 1232 | 1163 | 1163 |
| faarooq | 1129 | 1138 | 1152 | 1163 | 1186 | 1217 | 1163 | 1163 |
| steve-austin | 1118 | 1149 | 1150 | 1150 | 1186 | 1217 | 1163 | 1163 |

## 3. Slice 2 — Pick-up and stepping over

### State and asset contract

| State | `nm-player-states.csv` | Live catalog/clock coverage |
|---|---|---|
| 56 (actor) | Handler `0x80133cc0`, multi-step. From `1` with R near a lying opponent, distance <100. Animation-timed setters `1/24/48/52`. | The 32 actor clips below have catalog entries and matching embedded file IDs. Zero live explicit file-map entries, move/engine CSV timing rows or `matFallbacks` entries. |
| 57 (receiver) | Handler `0x80134114`, multi-step. Enters from `49`, rolls type 11 at health ≤128. Setters `1/24/48/49/52/95/96`. Sample label “Lock-up, the one grappled, kind 3.” Source reversal result unverified. | The 32 receiver clips have the same coverage gaps. Packet clocks/end turns and the approach placements are the implementation evidence. |
| 158 (solo step-over) | Handler `0x800ead70`. Confirmed entry `1` with Run near a lying opponent. Setters `81/82`. Source gives neither a numerical entry distance nor a documented lock-up selector. | `11979` maps to `stepping-over-a-wrestler-on-the-mat`. Engine 24 updates, baked 24 half-frames, end code 1 → `48`, engine turn −180°, travel 208 units forward (2.08 m). The plain animation exit and conditional setter targets are separate source observations. |
| 159 (solo run-up) | Handler `0x800eaedc`. Data-tagged. Entry and sample animation blank in the state row. Setters `3/81/82`. | `11980` maps to `running-up-to-a-wrestler-on-the-mat`. Engine 17 updates, baked 16 half-frames, end code 12 → `1`, engine turn about −0.4°, travel 174 units forward (1.74 m). The extra gameplay update holds the final sample. |

The `11979/11980` IDs agree in the catalog, file map, GLB extras and engine CSV. Both files lack move-timing rows, use the engine clock and are absent from `locomotionFiles` and `strikeClipFiles`. State `159` here is the solo run-up leaf. The installed giant fallback **slot** `159` selects paired files `17158/17159` in the grapple flow. [States](../../data/reference/no-mercy/nm-player-states.csv) · [Shared clocks](../../data/reference/no-mercy/nm-engine-animations.csv) · [Locomotion preload list](../../src/data/combat/animations.ts#L187)

The 64 pick-up GLBs are present in the catalog and their embedded IDs match all the pairs below. The same directory also contains solo `11951/11952`, outside the approved pair tree. The historical pick-up packet describes an earlier integration, including `pickUp.ts`, a config and a Chromium test. At this base the live source, file map, runtime clocks, state registry and active tests lack that integration, so the packet serves as evidence for rebuilding the route. [Pick-up packet and approved decisions](../animations/pick-up-source-packet.md) · [Analysis](../animations/pick-up-source-packet/analysis_results.json)

| Approach | Posture / head side | Long actor/receiver (1–5) | Short actor/receiver (1–3) | Baked half-frames A/R in order |
|---|---|---|---|---|
| 1 | face up / left | 12248/12249, 12174/12175, 12178/12179, 12182/12183, 12198/12199 | 12206/12207, 12210/12211, 12214/12215 | 18/18, 26/26, 22/22, 26/20, 22/22 / short 28/28, 22/22, 26/20 |
| 2 | face up / right | 12250/12251, 12176/12177, 12180/12181, 12184/12185, 12200/12201 | 12208/12209, 12212/12213, 12216/12217 | 16/16, 26/26, 22/22, 26/20, 22/22 / short 28/28, 22/22, 26/20 |
| 3 | face down / right | 12254/12255, 12188/12189, 12192/12193, 12196/12197, 12225/12226 | 12233/12234, 12237/12238, 12241/12242 | 16/16, 26/26, 18/18, 18/18, 26/26 / short 24/24, 22/22, 14/14 |
| 4 | face down / left | 12252/12253, 12186/12187, 12190/12191, 12194/12195, 12223/12224 | 12231/12232, 12235/12236, 12239/12240 | 16/16, 26/26, 20/20, 18/18, 28/26 / short 24/24, 22/22, 14/14 |

### R dispatch and pair boundaries

1. [`Locomotion.standing`](../../src/game/combat/locomotion.ts#L541) owns the `faceFocus` update and tests climbing/perching and area transits before ordinary standing actions. `standingTransit` and position handling retain apron/corner priorities. [`StrikeInput.standing`](../../src/game/combat/strikeInput.ts#L50) tries the corner taunt hook, then sends every held R that reaches this branch to `Guard.start`. The hook has no target, range, posture or press-edge test. [`Guard.start`](../../src/game/combat/guard.ts#L61) checks only that the actor is in `1` and enters `76`. A fresh `76` has age 0 (<3 counter window), and release requires age ≥5 plus six release updates. Existing state-specific R for guard, counters, running evasion and corner/transit behavior has its own owner.
2. Give the eligible standing R press to the pick-up path immediately before the held-R guard fallback. Follow the ordinary mat entry gates in [`Mat.requestGroundGrapple/requestRollover`](../../src/game/combat/mat.ts#L894): unpaired standing actor with a body, available unpaired `49` target in shared area, under 100, no protected transition. Resolve approach by posture and which side of the attacker the head is on. An ineligible target leaves the held-R path available for guarding. Corner outcomes `24/52` and corner extraction `58/59` still need their own selectors. Mark any narrower approved ring/floor scope explicitly. [Transition protection](../../src/game/combat/transitions.ts) · [Mat approach review](../animations/ground-placement-review.md#pick-up-step-1-56)
3. The approved pick-up tree uses held/released R at the end of step 1 for full (step 2) or half (step 5), and always lifts fully from the short form. The approved type-11 stand-in is automatic after full lift, health ≤128, with Spirit bands 100–600 per 1,000. Face-up success sends the actor to `51` and receiver to `48`. Face-down success frees both to `48`. Face-down failure enters the back hold `81/82` on `11909/11910`, with placement adjustment. The half lift returns actor `48` and receiver `49` sitting or kneeling. Use `Match.pair` and `release` for paired ownership, preflight all chosen branches, and reuse the ground/hold timing and protection contracts. The source’s `95/96` setters and exact reversal result are unresolved by the CSV. [Approved branches](../animations/pick-up-source-packet.md#decisions-requested)

### Run entry, collision and bounds

- **Run initiation.** `Locomotion.standing` gives held Run + eligible diagonal corner climb priority, then a pressed `BUTTON.C_DOWN` calls [`startRun`](../../src/game/combat/locomotion.ts#L466). It excludes apron/corner-at-pad cases, sets the run vector from directional input or focus, stores run flags/tick, enters `3` and can immediately enter rope start-rebound `4` step 5. The first running update is inline. State `158` has a confirmed standing-entry source row. Keep its selector local to this Run input path unless evidence also approves replacement at collision during an already active run. The separate `159` source entry is still unspecified.
- **Running update.** [`stopPressed/running`](../../src/game/combat/locomotion.ts#L819) reserve fresh Run for run stop, running-L duck uses `3` step 4, and `actions.running` processes B and R/L before the direction-speed advance. Movement data supplies 9.0 to 13.5 units/update and a fixed corner destination when set. Whipped runs have their own `0x20`, corner, wall and rebound behavior. A start/run-over selector should preserve these early exits and give `98` its earlier B action window.
- **Physics after movement.** [`Locomotion.physics`](../../src/game/combat/locomotion.ts#L1100) first handles paired boundaries, transits and whipped surface contact. It builds same-area collision candidates excluding the current partner, transits, ducking runners and the whipper during a whip. Other runners within 120 and ≥60° difference enter `5` through `Match.collideRunners`. A guard within 66 triggers `5/77`. Any remaining body within 66 stops `3` (or `4` step 1) in `1`, including a downed body. The simulated eight contacts used this final condition. A committed step-over must avoid the generic stop/body push on its crossed target while preserving other bodies and bounds. The render clip travels farther than the contact band.
- **Bounds.** [`collision.ts`](../../src/game/combat/collision.ts) applies body push-out (33-unit target radius, divisors 4 walk/run or 2 for designated strikes) and wall/post correction with a pose-derived wall sphere. `Locomotion.physics` then applies apron/floor/ring walls and surface handling, with a 30-unit minimum wall radius for standing/running leaves. [`movement.ts`](../../src/data/combat/movement.ts) supplies ring geometry, arena overrides, and source collision constants. `158/159` need a defined routing policy at ropes, corners, and solid floor obstacles for their root motion, and a defined collision treatment for the downed body. Source setter hints alone do not establish safe post-animation lock-up routing. [Movement §§4–5](MOVEMENT.md)

### CPU, preload and fixture impact

- `inTransition` currently has no 56/57/158/159 branches. A paired `56/57` is already protected by engagement checks in hit and grab selection. Define how solo `158/159` and any unpaired entry/exit are seen by targeting, collision and navigation. `cpu/perception.ts` derives visible posture, engagement phase, attackability, transits and voluntary/whipped running. CPU revalidation uses those facts.
- [`legalActions`](../../src/game/combat/cpu/actions.ts#L402) lists voluntary running B against a standing target, running R/L evades, Run stop, standing Run under the approach limits, and standing guard. There is currently no certificate for pick-up/step-over. A raw CPU R or C-Down gesture can acquire new meaning under the input hooks even if the CPU policy stays frozen. Guard and running actions need eligibility/revalidation tests when dynamic proximity changes. Ground A and rollover still use the `49` posture gate.
- [`matchBootstrap.ts`](../../src/ui/combat/matchBootstrap.ts#L103) shares clip and model resources and builds certificates after the startup union. [`matchDevFixture.ts`](../../src/data/combat/matchDevFixture.ts#L94) runs `strikeClipFiles`, requires each asset and loads the same clips through its production-style resource helper. `11979/11980` can join the locomotion list once their entry is installed. The 64 pick-up clips need explicit IDs and authored fallback clocks, then either an intentional shared preload or preflight of the chosen approach’s complete reachable tree before the first paired transition. The latter requires the same loading/failed-resource discipline as the existing paired move path. The fixture, sandbox and production entry points must agree on the chosen rule.

## 4. Slice 3 — Continuations and class promotion

### GP-D6 live handoff and certificate scope

The giant/KC packet has **57** continuation edges. Every one of its **30** same-take edges matches `pairedHandoffs.ts`’s continuation actor file → parent actor file lookup, and all **27** entries below fall outside it. Packet receiver jump exceeds 10 cm for 20 of the original measurements and for 19 with the applied `14579` correction (18.15 → 4.86 cm). Fifteen have an actor jump >10 cm. The table retains the packet values while taking the placement and owners from the live catalog. Twenty-two use a raw category placement, four use `hypothesis`, and one uses `likely`. [Packet rows](../animations/giant159-kc-followup-packet/analysis.json) · [Live rebase map](../../src/data/combat/pairedHandoffs.ts) · [GP-D6 spec](GIANT159-AND-KC-FOLLOWUP-SPEC.md)

- [`PairedMoves.finish`](../../src/game/combat/pairedMoves.ts#L209) resolves the ending and prepares the next transition before damage, applies both members’ end turns and end posture, then calls the prepared closure. [`StrikeCombat.prepareEnd`](../../src/game/combat/strikeCombat.ts#L89) dispatches hold and pin endings to [`Mat.prepareHold`](../../src/game/combat/mat.ts#L629), where the continuation has to be loaded and have finite placement. Each commit calls `continueSameTake` before alignment and looping playback. For these 27 parents the lookup falls through and the current world root is retained. By-slot GG-D2 ground pelvis rebase covers `155–158/236–251`; none of the 27 standing/counter parents falls in those slot groups.
- `attackEnding` dispatches authored continuations to `68/69` (pin), `72/73` (submission) or `74/75` (pin hold) using `endsInPin`, `0x400` and `0x200`. The 27 audited edges end at `68` or `72`. [`Mat.startPin`](../../src/game/combat/mat.ts#L733), [`startPinHold/startSubmission`](../../src/game/combat/mat.ts#L834) and dive/manual cover callers also reach the commit methods. The direct helpers have no finished-parent contract and bypass the same-take rebase. A parent-specific change belongs at the authored continuation boundary. Keep manual cover, dive auto-pin, empty continuation, and direct fixture behavior intact.
- [`StrikePreview.preflightMove`](../../src/ui/combat/strikePreview.ts#L704) handles normal and corner lock-up routes and stages the selected parent/variant and ending resources through `frontGrappleClips`. It requires a matching corner anchor/side for elevated moves. Corner front-reversal files `15468/15469` and cross-rope `16835/16836` come through that pair machinery. The perch release hook is a release ending, and the dive `startDivePin` callback takes a cover plan with no member of this 27-edge set. Strike counters draw from the preloaded strike subsets and can reach the same `prepareHold`.
- The owner list uses live `AttackMove` plus `attackEnding` over each resolved Singles moveset. The packet lists reachable scan routes. The broader live assignment join also finds alias slots `83→307`, `83→304`, and `72→301` on the edges where shown. Those aliases are outside the ordinary pick sets. For `13565/13566 → 13687/13688`, live data adds Andre (`37→298`), Bradshaw (`62→301`), Eddie Guerrero (`62→299`) and Essa Rios (`62→300`). The certificate probe independently resolves which slots the current pick and opponent-style rules admit.
- The certificate column counts distinct directed `actor × opponent` certificates in the 529-pair startup-union probe. A direct count uses live `lockupPicks`, including applicable corner/apron picks and giant substitution. A reversal count uses the same `resolveLockupReversal` decision as the certificate builder for a certified base pick and opponent. Ordinary paired continuation certification checks clips and placement presence, location and ending support, and pin/release capability. The standing/counter check accepts inferred and hypothesis placements. A zero in the table means no certified direct pick or certified pick reversal mapped to the edge. Guard-counter and player-driven chain paths require their own routing tests. [Certificate builder](../../src/ui/combat/matchBootstrap.ts#L462) · [Certificate fixture](../../tests/combat/singlesRoster.test.ts)

`raw front` means category-inferred `[0,0,0.63]` m / 180° and `raw back` means `[0,0,0.16]` m / 0°. The four `hypothesis` entries are `14579` [0,0,0.39] / 0°, `15367` [−0.03,0,0.85] / 179.5°, `15377` [−0.24,0,−0.60] / −179.5°, and `15023` [0.28,0,−0.55] / 180°. The `likely` entry `13166` is [0.24,0,0.57] / −179.5°. “Actor leaf” identifies the committed hold or pin.

| Parent record | Move | Parent files → continuation files | Actor leaf | Owner slots | Receiver placement | Packet actor / receiver cm | Singles owners | Directed CPU certificates |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 132 | Hopping Rolling Pin | 13727/13728 → 13729/13730 | 68 | 35→294 | raw front | 194.10 / 334.54 | crash | 23 pick (all opponents) |
| 456 | Rolling Crutch Pin | 14536/14537 → 14578/14579 | 68 | 81→306, 83→307 | hypothesis | 149.85 / 18.15 → 4.86 | dean-malenko | 23 pick (all opponents) |
| 2059 | Knee Strikes 01 | 13333/13334 → 13335/13336 | 72 | 20→292, 45→296 | raw front | 74.78 / 5.83 | aki-man, chris-jericho, steve-austin | 69 pick (all opponents) |
| 35 | Backslide Pin | 13763/13764 → 15366/15367 | 68 | 40→297, 40→299 | hypothesis | 34.01 / 3.27 | al-snow, chyna | 46 pick (all opponents) |
| 88 | rev 1/2 GG | 13881/13882 → 13769/13770 | 72 | 46→296, 46→299, 46→300, 46→301, 51→296, 51→303 | raw front | 18.37 / 69.01 | bradshaw, buh-buh-ray-dudley, cactus-jack, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, edge | 10 reversal |
| 151 | Northern Lights Suplex 01 | 13635/13636 → 13637/13638 | 68 | 60→299, 60→304 | raw front | 17.34 / 178.84 | chris-benoit, christian, edge | 69 pick (all opponents) |
| 1004 | Unnamed N12141AC | 15219/15220 → 13769/13770 | 72 | 197→314, 199→327, 203→329 | raw front | 16.73 / 46.65 | chris-benoit, faarooq | 0 |
| 1091 | Spinning Hurracanrana Pin | 14566/14567 → 14568/14569 | 68 | 81→303, 83→304 | raw back | 14.56 / 80.61 | al-snow, essa-rios | 46 pick (all opponents) |
| 180 | Reverse Armbar | 13767/13768 → 13769/13770 | 72 | 50→297 | raw front | 13.74 / 69.01 | dean-malenko | 0 |
| 1049 | Unnamed N12501AC | 15288/15289 → 13915/13916 | 72 | 199→311, 203→312 | raw front | 13.38 / 53.28 | edge | 0 |
| 138 | rev 2/2 | 13683/13684 → 13609/13610 | 68 | 57→298, 57→299, 57→306, 62→299 | raw front | 11.77 / 53.99 | al-snow, bull-buchanan, christian, crash, edge, essa-rios | 54 reversal |
| 134 | Hopping Sunset Flip Pin | 13737/13738 → 13609/13610 | 68 | 35→296 | raw front | 11.73 / 52.55 | eddie-guerrero, essa-rios | 46 pick (all opponents) |
| 194 | Running Powerbomb Pin | 13585/13586 → 13609/13610 | 68 | 60→304 | raw front | 11.04 / 61.30 | d-lo-brown | 23 pick (all opponents) |
| 201 | Small Package | 13659/13660 → 13661/13662 | 68 | 40→295, 40→296, 40→297, 40→298, 40→299, 40→300, 40→301, 40→302, 40→303 | raw front | 10.37 / 129.17 | big-boss-man, bradshaw, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq | 368 pick (all opponents) |
| 831 | Mahistrol Cradle | 15374/15375 → 15376/15377 | 68 | 181→313 | hypothesis | 10.02 / 1.44 | essa-rios | 0 |
| 49 | rev 2/2 HH | 13295/13296 → 13661/13662 | 68 | 7→293, 12→293, 22→293, 22→294, 22→297, 27→296, 32→295, 32→296, 37→297, 37→298, 37→299, 37→300, 37→301, 42→300, 52→302, 57→297 | raw front | 9.65 / 103.32 | albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chyna, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, essa-rios, faarooq | 264 reversal |
| 234 | Two Handed Choke Lift | 13805/13806 → 13807/13808 | 72 | 55→300 | raw front | 7.87 / 37.29 | andre-the-giant | 22 pick (except Andre) |
| 164 | Powerbomb Pin 03 | 13621/13622 → 13599/13600 | 68 | 70→300, 72→301 | raw front | 6.40 / 53.02 | eddie-guerrero | 23 pick (all opponents) |
| 167 | Powerbomb Pin 04 | 13597/13598 → 13599/13600 | 68 | 55→303 | raw front | 5.67 / 54.47 | buh-buh-ray-dudley | 23 pick (all opponents) |
| 226 | Tiger Driver w/Pin | 13669/13670 → 13599/13600 | 68 | 70→300, 72→301 | raw front | 5.66 / 55.04 | dean-malenko | 23 pick (all opponents) |
| 59 | Canadian Back Breaker | 13791/13792 → 13793/13794 | 72 | 35→297 | raw front | 4.94 / 91.90 | andre-the-giant | 22 pick (except Andre) |
| 886 | Unnamed N11011AC | 15020/15021 → 15022/15023 | 72 | 187→312, 187→320, 189→309, 191→310, 193→313, 195→310, 195→311, 195→312, 195→313, 195→314, 195→315, 195→318, 195→319, 195→325, 197→311, 197→312, 197→313, 197→314, 197→315, 199→310, 199→312, 199→314, 199→315, 199→316, 199→317, 199→319, 199→320, 201→312, 201→313, 201→314, 201→315, 201→316, 201→318, 201→321, 203→311, 203→313, 203→314, 203→315, 203→316, 203→317, 203→320, 203→321 | hypothesis | 4.94 / 1.57 | aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, essa-rios, faarooq, steve-austin | 0 |
| 638 | rev 1/4 HH | 15468/15469 → 13599/13600 | 68 | 109→301, 109→303, 109→304, 109→305, 109→306, 109→307, 109→308, 109→309, 109→311, 109→313, 109→315, 114→303, 114→304, 114→305, 114→306, 114→307, 114→308, 114→309, 114→310, 114→311, 114→313, 114→315, 114→317, 119→305, 119→308, 119→309, 119→311, 119→315, 124→306, 124→307, 124→308, 124→309, 124→310, 124→311, 124→313 | raw front | 3.46 / 36.74 | All 23 | 207 reversal |
| 869 | Unnamed N11531AC | 15121/15122 → 13165/13166 | 72 | 191→313, 197→314, 197→316, 197→326, 199→312, 199→313, 199→315, 201→328 | likely | 3.02 / 1.10 | aki-man, al-snow, albert, british-bulldog, bull-buchanan, cactus-jack, chris-benoit, steve-austin | 0 |
| 62 | rev 2/4 Rana | 13565/13566 → 13687/13688 | 68 | 37→298, 57→304, 62→299, 62→300, 62→301, 62→303, 62→304, 62→305 | raw front | 2.59 / 3.72 | al-snow, andre-the-giant, bradshaw, british-bulldog, buh-buh-ray-dudley, chyna, d-lo-brown, eddie-guerrero, essa-rios, faarooq | 48 reversal |
| 136 | Hurracanrana Pin | 13685/13686 → 13687/13688 | 68 | 55→297, 55→298, 55→305, 60→298 | raw front | 1.90 / 2.46 | al-snow, bull-buchanan, christian, crash, edge, essa-rios | 138 pick (all opponents) |
| 729 | Sunset Flip Over Ropes | 16835/16836 → 13599/13600 | 68 | 150→307, 150→309, 150→310, 150→312, 150→314, 150→317, 150→318, 150→320 | raw front | 1.07 / 45.64 | al-snow, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios | 276 pick (all opponents) |

The reversal memberships below describe the exact directed-certificate subsets in the table. Base pick slots precede the swap. The table’s owner slots identify the resulting move after the swap.

| Parent actor file | Certified base picks and opponents |
|---|---|
| 13881 | Against Essa Rios only. Base 45 for Bradshaw, Buh Buh Ray, Cactus Jack, Chris Jericho, Chyna, Crash, D-Von and Edge. Base 50 for Christian and D'Lo. |
| 13683 | Base 55 for Al Snow, Bull Buchanan, Christian, Edge and Essa Rios, and base 60 for Crash. Each against Chris Benoit, Chris Jericho, Christian, Crash, D'Lo, Dean Malenko, Eddie Guerrero, Edge and Essa Rios. |
| 13295 | Any opponent except Andre. Base picks by actor: Albert 55, Big Boss Man 20, Bradshaw 30, British Bulldog 35/40, Bull Buchanan 5/20/35, Chris Benoit 20/25/35, Chyna 35/50, D'Lo 30, Dean Malenko 20, Eddie Guerrero 20, Essa Rios 20 and Faarooq 10/35. |
| 15468 | All 23 as attacking certificate owners, against the same nine defenders as 13683. Every actor has base picks 108 and 113. Base 118 additionally for AKI Man, Albert, Andre, Bull Buchanan, Cactus Jack, Chyna, Crash and Austin. Base 123 additionally for AKI Man, Albert, Andre, Big Boss Man, Bradshaw, Bull Buchanan, Cactus Jack, Chris Jericho, Christian, Eddie Guerrero, Edge, Essa Rios, Faarooq and Austin. Counts are 68 actor/slot combinations, 612 route rows and 207 distinct certificates. |
| 13565 | Base 60 for Al Snow, British Bulldog, Chyna, D'Lo and Faarooq, base 55 and 60 for Buh Buh Ray. Against the same defenders as 13683 except Essa Rios. |

### GG-D7 universal reversals

All eight odd slots resolve to the same fixed master/record for all 64 reference wrestlers and all 23 Singles movesets. `matRules.groundGrappleBaseSlot` chooses `236 + sitting×8 + feet×4 + faceDown×2`. A successful defender uses the regular base + 1 from the defender’s moveset even if the original pick would be an actor Special or a stolen Special (`155–158`). The placements below are in the live catalog with status `hypothesis`. [Source decisions](GROUND-GRAPPLES-SPEC.md#gg-d7-ground-reversals-stay-hypothesis-and-blocked) · [Slot rules](../../src/game/combat/matRules.ts#L248)

| Master | Move | Slots | Actor / receiver | Translation (m) | Yaw (°) | Packet flags |
|---|---|---|---|---|---|---|
| 11720 | Upkick and get up | 237 | 16037/16038 | [0.0, 0.0, -0.8] | 0.0 | — |
| 11730 | Leg sweep takedown | 239 | 16039/16040 | [0.0, 0.0, 1.05] | 180.0 | — |
| 11950 | Kick down | 241 | 16514/16515 | [0.0, 0.0, 1.3] | 180.0 | — |
| 11960 | Boston crab sit-up reversal | 243 | 16516/16517 | [0.0, 0.0, -1.15] | 0.0 | — |
| 12080 | Sitting up grapple head, reversal | 245 | 16163/16164 | [0.0, 0.0, -0.55] | 0.0 | — |
| 12090 | Sitting down grapple head, reversal leg takedown | 247 | 16165/16166 | [0.0, 0.0, 1.0] | 180.0 | — |
| 16170 | Kick back | 249 | 17316/17317 | [0.0, 0.0, 1.0] | 180.0 | — |
| 16190 | Kick back | 251 | 17320/17321 | [0.0, 0.0, -0.55] | 0.0 | — |

Slot → damage record: 237→1528, 239→1529, 241→1566, 243→1567, 245→1590, 247→1591, 249→2007, 251→2009.

- During the `70/71` kneel, [`Mat.checkGroundReversal`](../../src/game/combat/mat.ts#L1761) checks once per tick and attempts one Spirit-only roll on the receiver’s first eligible A/B/L/R press, including the final kneel update. Companions and a non-Special defender against a Special attacker are excluded. [`Mat.updateGround`](../../src/game/combat/mat.ts#L1707) attempts to swap ownership and start `85/86` via the defender’s reversal slot after a success. This branch bypasses the normal `groundMoveResources` staging hook. A missing clip or placement reports the named “ground reversal” gap before any role change. Promotion needs resource staging and a positive swap test as well as a status decision.
- [`StrikePreview.reviewedGroundPlacement`](../../src/ui/combat/strikePreview.ts#L279) rejects ground paths whose placement status is other than `likely`, including when clips are already loaded. The regular [`preflightGroundMove`](../../src/ui/combat/strikePreview.ts#L690) stages [`groundGrappleClips`](../../src/data/combat/groundGrappleClips.ts) output. Its human filter requires both files, exact actor path and `likely` placement. If a `likely` opener’s continuation is unreviewed, it loads only the opener and `Mat.prepareHold` reports the hold gap before committing the ending.
- The CPU has a separate six-pair `cpuGroundPairs` allowlist: `15909/15910`, `15975/15976`, `15977/15978`, `16422/16423`, `16133/16134`, `16135/16136`. CPU certification checks the normal and applicable Special opener plus the needed reviewed continuation. `groundRoll` is gated by host `groundReversalSupported` and is false in the replay/roster fixtures. The membership probe yielded `238` for AKI Man, Albert, Big Boss Man, Bradshaw, British Bulldog, Buh Buh Ray, Bull Buchanan, Chyna, D'Lo, D-Von, Faarooq and Austin, `240` for AKI Man, Albert, Big Boss Man, Buh Buh Ray, Christian, Chyna and Austin, and `246` for Essa Rios. Those are the only certified ground opener slots in the 529 directed certificates. Promoting a human receiver status alone should leave the CPU allowlist and defense capability frozen until re-baselined. [GG-D6](GROUND-GRAPPLES-SPEC.md#gg-d6-freeze-the-cpu-ground-set-until-m10-08-is-re-baselined-gate) · [CPU ground certificate](../../src/ui/combat/matchBootstrap.ts#L620)
- [`grappleResources.test.ts`](../../tests/combat/grappleResources.test.ts#L43) exercises the dormant ordinary grapple audit, including ready/blocked placements and standing reversal and ending/link rules. Its declared scopes exclude ground slots. `159–162` in that test are giant fallback slots. Applicable checks are the mat suite, ground clip and catalog tests, the 529-certificate gate, and focused Chromium input cases. The mat suite already has a fake-clip test for first eligible reversal input on the final kneel tick. The eight real catalog placements and their production loading need separate coverage. [Mat reversal test](../../tests/combat/mat.test.ts#L1265)

### All blocked hypothesis openers and continuations

The live 80 placements from the ground packet are **45 likely and 35 hypothesis**. The 35 are the eight reversals above, 15 openers and 12 continuations below. The slots of continuations are the packet’s representative allocated slots. Live `moveset.continuations` supplies the concrete owner’s slot. [Ground packet rows](../animations/ground-grapples-packet/analysis.json) · [Promotion checklist](GROUND-GRAPPLES-SPEC.md#4-review-checklist-before-promoting-hypothesis)

**Openers**

| Master | Move | Slots | Actor / receiver | Translation (m) | Yaw (°) | Packet flags |
|---|---|---|---|---|---|---|
| 16650 | Cocky Pin | 155 | 15839/15840 | [0.0, 0.0, 0.85] | 0.0 | — |
| 11920 | Release German Suplex | 158 | 16500/16501 | [0.0, 0.0, 1.3] | 0.0 | footprint radius 3.45 m >= rope half-width 2.30 m: crosses a rope line from any anchor position |
| 11790 | Knee Smash | 240 | 16426/16427 | [0.0, 0.0, 1.35] | 180.0 | — |
| 11870 | Boston Crab | 242 | 16450/16451 | [0.0, 0.0, 1.15] | 0.0 | — |
| 11880 | Bow and Arrow Lock | 242 | 16480/16481 | [0.0, 0.0, 1.0] | 0.0 | — |
| 11900 | Knee Stomp | 242 | 16502/16503 | [0.0, 0.0, 1.15] | 0.0 | — |
| 11910 | Mexican Surfboard Stretch | 242 | 16490/16491 | [0.0, 0.0, 1.15] | 0.0 | — |
| 11930 | Reverse Achilles Lock | 242 | 16440/16441 | [0.0, 0.0, 1.15] | 0.0 | — |
| 11940 | Single Crab | 242 | 16460/16461 | [0.0, 0.0, 1.15] | 0.0 | — |
| 12010 | Neck Wrench | 244 | 16103/16104 | [0.0, 0.0, 0.55] | 0.0 | unavoidable core overlap (25 pairs mean; minimum 25 over the contact-feasible distances) |
| 12030 | Sleeper Hold | 244 | 16053/16054 | [0.0, 0.0, 0.8] | 0.0 | — |
| 12040 | Surfboard Stretch | 244 | 16113/16114 | [0.0, 0.0, 0.55] | 0.0 | — |
| 12070 | Rear Naked Choke | 246 | 16153/16154 | [0.0, 0.0, 1.4] | 180.0 | unavoidable core overlap (37 pairs mean; minimum 33 over the contact-feasible distances) |
| 16160 | Elbow crush | 248 | 17314/17315 | [0.0, 0.0, 1.0] | 180.0 | — |
| 16180 | Knee stomp | 250 | 17318/17319 | [0.0, 0.0, 1.0] | 0.0 | — |

**Continuations**

| Master | Move | Slots | Actor / receiver | Translation (m) | Yaw (°) | Packet flags |
|---|---|---|---|---|---|---|
| 11501 | Armbar 01 (continuation) | 321 | 15739/15740 | [0.21, 0.0, 0.25] | -2.5 | — |
| 16651 | Cocky Pin (continuation) | 308 | 15841/15842 | [0.0, 0.0, 0.85] | 0.0 | — |
| 11561 | Eye Gouge (continuation) | 322 | 15901/15902 | [-0.01, 0.0, 1.02] | -0.4 | unavoidable core overlap (75 pairs mean) |
| 11871 | Boston Crab (continuation) | 323 | 16452/16453 | [0.0, 0.0, 1.15] | 0.0 | — |
| 11881 | Bow and Arrow Lock (continuation) | 325 | 16482/16483 | [-0.03, 0.0, 1.01] | 0.2 | — |
| 11911 | Mexican Surfboard Stretch (continuation) | 318 | 16492/16493 | [0.01, 0.0, 1.19] | 0.4 | loop contact in fewer than half the samples |
| 11931 | Reverse Achilles Lock (continuation) | 321 | 16442/16443 | [0.0, 0.0, 1.15] | 0.0 | — |
| 11941 | Single Crab (continuation) | 320 | 16462/16463 | [0.0, 0.0, 1.15] | 0.0 | — |
| 12011 | Neck Wrench (continuation) | 320 | 16105/16106 | [0.0, 0.0, 0.55] | 0.0 | unavoidable core overlap (81 pairs mean) |
| 12031 | Sleeper Hold (continuation) | 321 | 16055/16056 | [0.0, 0.0, 0.8] | 0.0 | — |
| 12041 | Surfboard Stretch (continuation) | 326 | 16115/16116 | [0.0, 0.0, 0.57] | 1.1 | — |
| 12071 | Rear Naked Choke (continuation) | 327 | 16155/16156 | [0.0, 0.0, 1.4] | 180.0 | — |

The feet/face-down class comprises the six regular 242 openers above, Special 158 Release German, and five continuations. The 3.45 m Release German footprint remains a separate rope-clearance question under GG-D9. The sitting/all-fours classes need their own checks, including both head-side 244 placements for Neck Wrench (approved review point 0.55 m versus 0.80 m), Rear Naked Choke’s narrow clearance at 1.40 m, and feet/sitting Elbow crush and feet/all-fours Knee stomp. Eye Gouge and Neck Wrench continuations have 75/81 mean core contacts, and the Mexican Surfboard loop has contact in 4 of 10 samples. The Cocky Pin is Special-only and retains its foothold/contact and loop-turn review under GG-D10.

## Handoff status

Baseline recorded and pre-integration contract audit complete at `8776e8ae`. The highest replay-sensitive work is to validate the Knee Strikes 01 seam and the existing run-over stops with the paired replay comparison. Ground-strike, pick-up, step-over/run-up and GG-D7 require focused real-input coverage for the new leaves. Evidence still needed includes the six-way ground-hit selector, `97/98` self-down policy, step-over/run-up entry and bounds, and promotion decisions for the blocked ground rows.
