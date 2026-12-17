# Ground strikes packet: states `97` / `98`, slots `209`–`216`, reactions `12901`–`12906`

**Status: evidence for [GROUND-STRIKES-SPEC](../combat/GROUND-STRIKES-SPEC.md)
(decisions `GS-D1..GS-D13` awaiting approval). Nothing in `src/`, `data/` or
`tests/` changed.** Regenerate everything with

```sh
bash docs/animations/ground-strikes-packet/scripts/run_all.sh      # from the repository root, ~8 minutes
```

It writes [`analysis.json`](ground-strikes-packet/analysis.json) (21 checks,
summary, `proposed_data`, every measured row) and the five contact sheets in
[`screenshots/`](ground-strikes-packet/screenshots/). Two consecutive runs
produced byte-identical files (§11). Tags: **[Data]** a source table row,
**[Confirmed]** a traced source rule in the project docs, **[Measured]** this
packet's measurement, **[Inferred]** a reading of measurements,
**[Unverified]** not traced, **VPG design** a proposal.

## Findings in brief

- **Data is complete.** All 138 records of the four ground-strike families
  (1118–1255) have actor files, catalog identities and timing rows; every
  reference moveset fills all eight slots; there are no `(opponent)` rows and
  no identity or timing gaps. Each record's "receiver" file is simply the
  next record's actor file. All 138 records have flags `0x2000` only, link 0,
  reaction class 0 and location code 0 [Data, Measured].
- **No ground strike ends face down.** End codes are 1 (83), 2 (32), 13 (3),
  20 (17) and 46 (3). The self-knockdown drops (20 / 46) end **face up**
  [Data].
- **`12901`–`12906` are clean state-99 clips** for lying targets: already
  mapped and timed, zero root travel, 2.1–3.0 cm from the canonical lying
  poses at the start, 0.6–1.0 cm from the next lying loop at the end
  [Data, Measured]. Nothing in the 5,789-GLB scan is a dedicated reaction for
  a **sitting or all-fours** target. Two quartets of sitting / all-fours
  clips (12204 / 12218 / 12229 / 12243 and the unnamed 12205 / 12219 /
  12230 / 12244) knock the target flat or make it flinch
  [Measured; role Inferred].
- **VPG's joint test does not fit.** Against legal placements it would
  connect in 54 % (running) to 92 % (all fours) of cases, and as low as 8 %
  for 1161. It also throws on the list bytes 20 / 21, which Austin's slot-214
  record 1217 (37 movesets) uses. The source hits lying targets
  **automatically** in the window [Confirmed, MOVE-SYSTEM §10.1]. Without help
  the strike lands 32–38 cm (median) from the torso, so the packet steers it
  (≤ 6 cm per update, GS-D4).
- **The prototype works in the real engine.** Every one of the 62 roster
  records, against every posture its slots allow (132 runs), hits, deals
  damage and never halts the preview. The steered strike is ≤ 2.5 cm from the
  torso line [Measured].
- **Endings:** today every ground strike returns through 48 (12519). For the
  35 records that leave the attacker kneeling or lying, that is a 69–153 cm
  joint jump. Handing off to 79 (12157, or 12153 → 12157) cuts it to
  4–27 cm [Measured].
- **Get-up clock:** if 99 → 49 counts as a fresh knockdown (the dives rule,
  DV-D4), one ground strike drops the target's remaining get-up clock from
  100 to **0** at every tested health. Hitting a downed opponent would help
  them up (GS-D7) [Measured].
- **CPU / M10-08:** the CPU never presses B near a lying opponent. All 110
  M10-08 replays are byte-identical with the prototype installed, both
  human-only and for every controller. Directed cases show a human strike
  connecting on a lying hard CPU in all four postures [Measured].

## 1. Inventory

### 1.1 Slots and states [Data, Confirmed]

| Slot | State | Target | Chooser condition (`nm-slot-map.csv`, HFSM §6.1 / §6.2) |
| --- | --- | --- | --- |
| 209 / 210 | 97 | lying face up / face down | B in state 1; opponent lying within **120**, angle < **341** units (29.97°) of facing; weapon → 40 |
| 213 / 214 | 97 | sitting face up / face down (all fours) | as 209, opponent sitting (`+0x80 & 0x10`) |
| 211 / 212 | 98 | lying face up / face down | B while running (not as the whipped runner, `0x20`); within **130**, angle < **512** units (45°) |
| 215 / 216 | 98 | sitting face up / face down | as 211, opponent sitting |

- States 97, 98 and 40 share handler `0x80123bd4`, whose only static target
  is **99**. 99's handler `0x800e97b8` sets only **49**.
  `nm-player-states.csv` lists state 1's B input as `34 / 97 / 41`, so 97
  starts straight from state 1 with no tap/hold wait. HFSM §6.2 omits 98's
  45° window; the slot map has it.
- Hit types 2 / 4: only lying targets, connecting **automatically** when the
  two locations overlap. Candidates are within 460 cm horizontally, searched
  in ascending player index [Confirmed, MOVE-SYSTEM §10.1].
- States that set 99, from the scan: 40, 97, 98, 114, 119–125 and 207.

### 1.2 Records and roster joins [Data, Measured]

| Category | Records | Used by the 64 reference movesets | Used by the 23 playable | End codes |
| --- | --- | --- | --- | --- |
| 65 standing, lying target | 1118–1149 (32) | 28 | | 1 ×14, 2 ×10, 13 ×2, 20 ×5, 46 ×1 |
| 66 running | 1150–1164 (15) | 14 | | 1 ×4, 2 ×8, 13 ×1, 20 ×2 |
| 67 sitting | 1165–1208 (44) | 10 | | 1 ×32, 2 ×6, 20 ×5, 46 ×1 |
| 68 sitting face down | 1209–1255 (47) | 10 | | 1 ×33, 2 ×8, 20 ×5, 46 ×1 |
| **all** | **138** | **62** | **34** | |

- **256 costume movesets** agree with their base movesets. All eight slots are
  filled in all 64 reference movesets; 1163 Stomp alone fills 178 slot
  entries.
- **Identity / timing:** 0 actor gaps, 0 receiver identity gaps, 0 receiver
  rows marked `(opponent)`, every receiver file = actor + 1 = the next
  record's actor (`analysis.json → facts.records.*.receiver_is_next_records_actor`).
- **Flags** `0x2000` (works on a giant) on all 138; no `0x200` pin, no
  `0x10` splash, no `0x100000`. Link slot 0, reaction fields 0 / 0, location
  code 0, aim joint 1 on all 138.
- **Damage:** base damage 2–10 (1154 Hip Press 10); KO 1154 (5), 1155 (3),
  1162 (1); bleed 1155 (3). Parts hit: body 125, flying 13.
- **Miss Spirit** (`missed_spirit_change`, the field VPG reads as
  `diveMissSpirit`): category 65 −3 ×1 / −2 ×31; 66 −3 ×11 / −2 ×4;
  67 0 ×24 / −2 ×19 / −3 ×1; 68 0 ×24 / −2 ×22 / −3 ×1. Every ordinary
  standing or running strike family has 0.
- **List bytes:** 1143 Sak-Fu Stomp `21, 21, 21` (both legs), 1172 and 1217
  Double Axe Handle `20, 16, 11` (both arms). `diveStrikePoints(20 / 21)`
  already expands them (`strikeGeometry.ts`).
- **Location:** no record restricts location. The standing chooser gives an
  attacker on the apron the apron strikes (31–33), so the source never
  starts 97 there. On the floor, locations overlap.

## 2. What VPG does today [Measured, engine probe]

| Situation | Result |
| --- | --- |
| B in state 1 next to a lying opponent (any posture, 90 cm) | `34 → 48 → 1`, an ordinary strike in the air; 0 strike effects; target stays in 49 |
| B while running at a lying opponent | `StrikeInput.running` returns false (`strikeInput.ts:66`: "Ground-strike states have their own later chooser"); the runner stops at 57.5 cm (body contact) → 1 → 34 / 35 |

- **Missing pieces:** `strikes.ts` has no 97 / 98, and `strikeClips.ts`
  preloads neither the 209–216 actor files nor 12901–12906.
- **Already in place:** the `"Attacking.GroundStrikes"` group exists, and
  `Reactions.receiveLying` registers 99 (DV-D4).
- **Joint test:** `jointStrikeConnects` throws `RangeError: Invalid strike joint`
  on record 1172 (and would on 1143 / 1217).

## 3. Reaction clips

### 3.1 `12901`–`12906`, hit while lying by a ground attack [Data, Measured]

| File | Kind | Length | End code → loop | Start seam (canonical) | End seam | Root travel | Pelvis peak |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 12901 | face up 1 | 16 | 20 → 12877 | 2.9 cm | 0.6 cm | 0 | 19 cm (update 8) |
| 12902 | face up 2 | 19 | 20 → 12877 | 2.8 | 0.7 | 0 | 43 cm (6) |
| 12903 | face up 3 | 39 | 38 → 12895 | 2.8 | 0.7 | 0 | 43 cm (6) |
| 12904 | face down 1 | 16 | 21 → 12878 | 3.0 | 0.6 | 0 | 20 cm (14) |
| 12905 | face down 2 | 17 | 39 → 12896 | 2.1 | 1.0 | 0 | 29 cm (2) |
| 12906 | face down 3 | 17 | 21 → 12878 | 2.6 | 0.9 | 0 | 37 cm (4) |

- All six are in `animation-file-map.json` and `nm-engine-animations.csv`
  ("Hit while lying on the mat; by a ground attack; kind n", used by 99). No
  data additions are needed.
- **Start poses:** the worst start seam over the 13 lying loops is 32–36 cm,
  so a target whose loop has drifted from the canonical pose starts with a
  visible pop. Kinds 2 and 3 share their first ~8 updates (a bounce); kind 3
  then writhes for 39 updates.
- **Batch 3 dive hits** (`reactions.ts`, DV-D4), for comparison: 12106 (23
  updates, start 7.1 cm, travel 0.01 m), 12107 (21, 19.9 cm, **rolls
  1.50 m**) and 12108 (26, 6.5 cm, **rolls 1.58 m**). The ground-strike
  clips stay in place.

### 3.2 Full scan [Measured]

- **Census:** 5,789 GLBs with 5,789 distinct embedded ids (3,126 moves, 828
  shared, 1,835 unidentified); 1,106 keep the pelvis below 0.6 m throughout;
  172 start in a state-49 pose.
- **Candidates:** the 172 clips that start within 12 cm of a state-49 pose,
  keep the pelvis below 0.6 m and last at most 60 updates are listed in
  `analysis.json → scan.candidates` with classes: 6 ground-strike reactions
  (99), 2 dive reactions (99), 4 + 4 "rolling on the mat" clips, 2 knocked
  flat, 28 lying loops, 46 move clips and 80 with no name row. None is named
  as a sitting / all-fours ground-strike reaction.

### 3.3 Sitting and all-fours candidates [Measured; role Inferred; routing Unverified]

`12901`–`12906` start lying, so a sitting (12202) or all-fours (12227) target
would pop more than 30 cm into them. Eight clips start within 5 cm of those
poses and look like a hit:

| File | Start pose | Motion (first 4 updates) | Length | End | Data today | Pushed |
| --- | --- | --- | --- | --- | --- | --- |
| 12204 | sitting | head thrown back 66 cm, knocked flat | 18 | 20 face up | engine "Rolling on the mat; kind 1"; preloaded (153 bridge) | back |
| 12205 | sitting | stays up ~8 updates, then lies back | 26 | 20 | **unnamed**, no timing row | none |
| 12218 | sitting | flinch, head back 31 cm, recovers | 15 | 44 sitting | engine "kind 2", file-mapped | back |
| 12219 | sitting | flinch, head forward 12 cm | 16 | 44 | **unnamed**, no timing row | forward |
| 12229 | all fours | collapses flat, forward 10–16 cm | 22 | 21 face down | engine "kind 3"; preloaded (153 bridge) | forward |
| 12230 | all fours | crushed: pelvis −29 cm in 4 updates | 18 | 21 | **unnamed**, no timing row | forward |
| 12243 | all fours | small flinch | 15 | 45 all fours | engine "kind 4", file-mapped | none |
| 12244 | all fours | flinch down, head forward 11 cm | 16 | 45 | catalogued `lying-on-the-mat-12244`, **no file-map row**, no timing row | forward |

- The engine rows name 12204 / 12218 / 12229 / 12243 "Rolling on the mat"
  and tie them to 153 by name only. ROLLAWAY-153-SPEC uses 12204 and 12229 as
  bridges.
- The spec's GS-D6 maps quartet A to hits from the front and quartet B to
  hits from behind. The "Pushed" column (head z movement of ±10 cm or more)
  supports that for 12204, 12218, 12219, 12230 and 12244. 12205 and 12243
  are not directional. 12229 drifts toward a front attacker.
- The rows needed for the unnamed clips are in `proposed_data`: 3 catalog
  rows, 4 file-map rows and 4 fallback timings (lengths 26 / 16 / 18 / 16,
  end codes 20 / 44 / 21 / 45).

## 4. Contact and geometry

### 4.1 Over all legal placements [Measured, `measure.py`]

Grid: distance 66–120 cm (97) or 70–130 cm (98), facing error within ±30° /
±45°, 12 target yaws, Austin's normalized radii, first hit-window update.
Rows are the used records.

| Category | Records | Joint test connects (mean / min) | Strike within 25 cm of the torso, unsteered | Steering shift p50 (median / max over records) | Max shift | Left after the 6 cm/update cap |
| --- | --- | --- | --- | --- | --- | --- |
| 65 standing | 28 | 85 % / 51 % (1118) | 22 % | 30 / 57 cm | 95 cm (1135) | 0 |
| 66 running | 14 | 54 % / **8 %** (1161) | 14 % | 27 / 105 cm | **137 cm** (1161) | 1.9 cm (1152) |
| 67 sitting | 10 | 90 % / 67 % (1203) | 19 % | 29 / 57 cm | 89 cm (1171) | **16.9 cm** (1171) |
| 68 all fours | 10 | 92 % / 73 % (1250) | 26 % | 20 / 48 cm | 86 cm (1235) | 2.1 cm (1235) |

- **Running drops reach far:** at the first window update the strike is
  155–206 cm ahead of the start for 1152 Elbow Drop 01 (168), 1161 Senton
  Splash 02 (206) and 1162 Senton Splash 03 (155), beyond the 130 cm range.
  They must be steered **backwards**; 1161's shift needs the whole 25-update
  approach.
- **Vertical contact:** for lying and sitting targets the strike skin always
  reaches below the top of the torso (skin tops 37 / 34 / 82.7 / 62.7 cm for
  12520 / 12521 / 12202 / 12227). Over an all-fours target, four records stay
  above it: 1210 Axe Kick 01 **+21.9 cm** (used once), 1245 +13.9, 1231
  +13.2 and 1239 +4.8 (used once). Sheet 1 row 6 shows 1210.

### 4.2 Overlap, headless Blender 5.0.1 [Measured]

- **Method:** 3,456 tiles: each used record × target pose × (no reaction, or
  each reaction the selector could play), at 0, 2, 4, 6, 8 and 12 updates
  after the first window update, with the GS-D4 stage (attacker 90 cm beside
  the target, steered). The table gives the deepest attacker vertex inside the
  target, the worst of the six samples, as a mean over records.

| Target | Attacker | No reaction | kind 1 | kind 2 | kind 3 |
| --- | --- | --- | --- | --- | --- |
| face up 12520 | drop (ends down) | 13.0 | 13.3 (12901) | 24.2 | 23.5 |
| face up 12520 | stays on its feet | 12.9 | 13.9 | 19.3 | 18.7 |
| face down 12521 | drop | 14.6 | 14.1 (12904) | 16.2 | 20.4 |
| face down 12521 | stays on its feet | 12.3 | 11.6 | 16.7 | 18.1 |

- **Lying targets:** kind 1 overlaps no more than no reaction at all; kinds 2
  and 3 bounce the pelvis up to 43 cm into the attacker (+5 to +11 cm). This
  supports kind 1 for every drop (GS-D5).
- **Sitting and all fours:** all eight candidates sit within ±4 cm of the
  control (`summary.overlap_deepest_attacker_vertex`).

## 5. Engine probe with the prototype [Measured]

`engine_probe.test.ts` runs `ground_strikes_prototype.ts`, the spec's
contract as a run-time install, inside the real `StrikePreview`, `Match`,
`Reactions` and `Recovery`. It loads the real clips and drives a
`VirtualPad`: Steve Austin attacks Chris Jericho, Austin's hit radii, 90 cm
beside the target (running: from state 3).

- **Coverage:** 132 runs (62 records × the postures their slots allow), none
  halted. Each hits once, deals the record's damage and plays the GS-D5 /
  GS-D6 reaction (12901 ×42, 12904 ×42, 12204 ×16, 12229 ×18, 12205 ×4,
  12218 ×3, 12243 ×3, 12230 ×2, 12219 ×1, 12244 ×1). Kinds 2 / 3 did not
  occur because the target had full health.
- **Steering:** with steering the strike centroid is ≤ 2.5 cm from the
  pelvis–chest line at the hit (97 and 98). Without it, the median is
  32 cm (97) and 38 cm (98), the maximum 64 / 116 cm. The applied shift has a
  median of 35 / 37 cm and a maximum of 64 / 116 cm.
- **Miss:** a target whose clock runs out before the window gets up and is
  missed; the attacker loses exactly `missed_spirit_change` (50 → 47 for
  1118) and the target's health is unchanged.
- **Get-up clock:** the clock was set to 100, and Austin's 1118 hit Jericho
  at five health levels (255 / 180 / 120 / 60 / 20). After 99 → 49 the clock
  is **0** in every case and K goes 1 → 2. The target rises at once (standing
  at update 91) and the attacker is free at update 68. `measure.py`'s B4
  table gives the same result (0 for damage 2–10 and K = 2, except
  5–35 updates at health ≤ 60).
- **Directed cases inside the M10-08 rig** (§9) confirm the hit and the CPU
  gate with real `CpuController`s.

## 6. Attacker endings [Measured]

| End code (records) | Best next clip (yaw-fitted pose seam) | Today: 12519 seam | Engine joint jump, proposal | Engine joint jump through today's 48 |
| --- | --- | --- | --- | --- |
| 1 (83) | 12519, ≤ 2.9 cm | ≤ 2.9 cm | median 10 cm, unchanged | same |
| 13 (3) | 12519, ≤ 10.1 cm | ~10 cm | 48–51 cm (1140 / 1144 / 1158), unchanged | same |
| 2 (32) kneeling | **12157**, ≤ 3.1 cm, ≤ 7.3° | 24–26 cm | 79 → 12157: median 11–14 cm, max 27 | 69–153 cm |
| 20 (17), 46 (3) lying face up | **12153**, ≤ 4.3 cm, ≤ 5.1° | 53–55 cm | 79 → 12153 → 12157 | |

- The engine jump is the largest joint move between the last attack update and
  the first update of the next state (`summary.engine_probe.endings`):
  - 97 → 79: proposal max 26.9 cm against 69.3–152.4 cm through 48;
  - 98 → 79: proposal max 18.6 cm against 72.4–152.7 cm through 48.
- Every 48 hand-off also shows a 71 cm joint jump from 12519 to stance 11737
  one update later. Ordinary strikes do the same today, so it is not specific
  to ground strikes.
- Sheet 5 shows six records.

## 7. Body push [Measured]

- **Today's push applies to lying wrestlers:** `Locomotion.physics` pushes
  every wrestler in the same location apart (33 + 33 cm, divisor 4 outside
  strikes). Lying wrestlers are included.
- **Push on during the strike:**
  - replica: the attacker slides up to 114 cm and the target up to 86 cm
    (1119 Backflip Splash: 86 / 64 cm);
  - engine probe: the target slides 16 cm at the median and 62 cm at most,
    and the steered strike ends up 22 cm (median) to 72 cm from the torso.
- **With the pair exempt while 97 / 98 plays (GS-D9):** the target moves
  only by its own clips. That is the reaction's root travel (0 for
  12901–12906, 7–14 cm for the knock-flat sitting clips), plus its get-up
  when a long attack outlasts the reaction (12153: up to 30 cm, e.g. 1157
  People's Elbow).
- **After the strike:** the normal push resumes and separates the pair: the
  target slides 27 cm (median) over the next 30 updates. Standing beside any
  lying wrestler does the same today.

## 8. Preloading [Measured]

| Movesets | Files today | KiB today | GS-D11 attack files added | KiB added |
| --- | --- | --- | --- | --- |
| Austin (also AKI Man's moveset) | 428 | 40,157 | 6 | 582 |
| Essa Rios + Andre (worst pair) | 474 | 44,806 | 13 | 1,328 |
| all 23 playable | 699 | 68,788 | 34 | 3,389 |

- The 14 reaction files total 1,254 KiB; 12 of them are new to the startup
  set (12204 and 12229 are already preloaded).
- Per playable wrestler: 6–7 attack files, 566–713 KiB.
- A match adds at most ~1.3 MiB of attack clips plus 1.2 MiB of reactions,
  about 6 % on top of today's 40–45 MiB, so the spec preloads rather than
  loading on demand (GS-D11).

## 9. M10-08 replays and the CPU [Measured]

`replay_scan.py` copies the gate's two 3,600-update replay tests (25
CPU-vs-CPU and 30 scripted-human-vs-CPU matchups, each run twice, every gate
assertion kept). It runs them in five modes:

| Mode | Matchups | Identical to today | Ground strikes started |
| --- | --- | --- | --- |
| baseline (second run observes: would the chooser start one?) | 55 | 55 (the gate's own replay check) | 0 would start |
| human (as proposed) | 55 | **55**, byte-identical traces | 0 |
| all (no control check) | 55 | **55** | 0 |
| ground script, today | 30 | (baseline) | — |
| ground script, proposal | 30 | 29 | 1 (human, 97, missed: the CPU rose first) |

- **Why nothing starts in the gate:** the CPU's `legalActions` never strike a
  lying focus (`cpu/actions.ts`), and the gate's scripted human presses B only
  next to a standing opponent. In the ground-script variant the human also
  taps B every fourth update within 115 cm of a lying focus. Even then the
  CPU lies in 49 for only 0–8 of 3,600 updates, so one strike starts in 30
  matches. All 30 replays stay identical across the gate's two runs, and the
  gate's checks pass.
- **Directed cases** (seed 42n, `createCpuMatchRig`, 240 updates, twice each,
  `namedGap()` null every update):

| Case | Target | Today | Proposal |
| --- | --- | --- | --- |
| human attacker, hard CPU lying | face up | 34 in the air, 0 damage | 97 (1118) → 12901, −3 health, attacker → 79 |
| | face down | same | 97 (1149) → 12904, −3, → 48 |
| | sitting | same | 97 (1186) → 12204, −4, → 48 |
| | all fours | same | 97 (1217) → 12230 (from the side, counted behind), −5, → 48 |
| hard CPU attacker, idle wrestler lying | all four | the CPU's own actions; it never presses B within range of the lying wrestler | identical state sequences and health; the chooser is never reached |

## 10. Screenshots

| Sheet | Shows |
| --- | --- |
| [`standing_ground_strikes.jpg`](ground-strikes-packet/screenshots/standing_ground_strikes.jpg) | 97: 1118, 1148, 1149, 1186, 1217, 1210. Start, unsteered vs steered (top views with the strike centroid and aim point), across the line at the hit, clip end |
| [`running_ground_strikes.jpg`](ground-strikes-packet/screenshots/running_ground_strikes.jpg) | 98: 1163, 1157, 1152, 1161, 1154, same columns |
| [`lying_reactions.jpg`](ground-strikes-packet/screenshots/lying_reactions.jpg) | 12901–12906 under a drop or a stomp, samples 0 / 4 / 8 / last |
| [`sitting_reactions.jpg`](ground-strikes-packet/screenshots/sitting_reactions.jpg) | the eight sitting / all-fours candidates, front and behind |
| [`attacker_endings.jpg`](ground-strikes-packet/screenshots/attacker_endings.jpg) | last attack pose vs today's 12519 vs the proposed 79 clips for end codes 2, 20, 46, 1 and 13 |

## 11. Method and reproduction

- **Pipeline:** `run_all.sh` runs these steps in order (headless Blender
  5.0.1 with factory startup, never the MCP socket):
  1. `facts.py`: records, slots, roster joins, reactions, code facts;
  2. `scan.py`: all GLBs, engine rows, states that set 99;
  3. `measure.py`: pure-Python GLB decoding through the skinned-renderer rig
     packet's `rig_tools.py`;
  4. `overlap_spec.py` and `blender_tool.py overlap`;
  5. `engine_probe.test.ts` (own Vitest config, never part of `npm test`);
  6. `replay_scan.py` (temporary copy of the M10-08 tests under the ignored
     `node_modules/`, deleted after);
  7. `tiles.py` and `blender_tool.py render`;
  8. `build_sheet.py` (Pillow);
  9. `build_outputs.py`, which exits non-zero if one of its 21 checks fails.
- **Residue:** Python runs with `-I -B` and `PYTHONDONTWRITEBYTECODE=1`, and
  the script deletes any `__pycache__` on exit. The work directory is a new
  temporary directory, removed on success.
- **Placement:** `gs_common.Stage` and the prototype share the contact rule:
  turn toward the nearest point of the pelvis–chest segment, then glide so
  the strike joints' centroid reaches it at the first window update, capped
  at 6 cm per update.
- **Runtime:** ~8 minutes, about 6 of them for the five replay modes.
- **Reproducibility:** two consecutive runs from the repository root exited 0
  with byte-identical `analysis.json` and screenshots (SHA-256 compared).

## 12. Open questions

1. Which reaction the source plays for a sitting or all-fours target in 99
   is untraced (§3.3).
2. Does the source count 99 → 49 as a new knockdown? If it does, a ground
   strike lets the target up at once (§5, GS-D7).
3. How the source picks among kinds 1–3 is untraced (GS-D5).
4. Running drops whose strike lands past the 130 cm range (1152, 1160–1162)
   may rely on a source alignment that is untraced; VPG steers backwards
   (GS-D4).
5. Rope contact during long drops is not measured: the attacker can travel up
   to 2.08 m (standing, 1134) or 2.84 m (running, 1161), and the wall push
   uses no minimum radius in 97 / 98.
