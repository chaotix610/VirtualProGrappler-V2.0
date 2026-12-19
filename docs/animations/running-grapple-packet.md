# Evidence packet for running grapples (slots 104/105, state 80 step 8)

**Evidence for [RUNNING-GRAPPLE-SPEC](../combat/RUNNING-GRAPPLE-SPEC.md)
(`RG-D1`…`RG-D11`, awaiting approval), 2026-12-19.** The running attempt
(state `80` step 8), the running front and back grapples (slots `104`/`105`,
played through `85/86`), the source labels `160/161`, the shared attempt clip
`shared/running/running-grapple/grapple-attempt-kind-4.glb` (11904), and the 100
GLBs in `moves/running/running-grapple/`. Base `main` at `edded9b8`. Headless
Blender 5.0.1 (`--factory-startup`, nothing saved, no MCP socket), a read-only
Vitest engine probe, and a read-only copy of the M10-08 replay tests. No file in
`src/`, `data/`, `tests/`, `assets/` or `dist/` was changed. Every number below
is in [`analysis.json`](running-grapple-packet/analysis.json) and is regenerated
by

```sh
bash docs/animations/running-grapple-packet/scripts/run_all.sh
```

Two consecutive runs exit 0 with byte-identical `analysis.json` and contact
sheets, and leave no `__pycache__`, temporary test copy or work directory
(§13). `analysis.json → proposed_data` holds the exact rows that the spec's
integration contract cites.

Tags

- **Confirmed** (`[Data]`) records a source table, a GLB or HEAD code.
- **Measured** (`[Measured]`) uses GLB poses, Blender (its glTF importer and
  BVH), the engine probe or the replays.
- **VPG design** proposes an engine rule or inferred placement.
- **Untraced / Deferred** identifies missing source evidence and the scope
  boundary. `[Inferred]` marks an interpretation of the available facts.

Conventions

- Clips and placements use metres. The engine uses cm and runs at 30
  updates/s.
- +Y is up. Clips face +Z.
- A placement `(t, yaw)` puts the receiver at `actor + rotate(t, actorYaw)`,
  facing `actorYaw + yaw`. `rotate` is `x' = x cos + z sin`,
  `z' = −x sin + z cos`.
- The CSV `end_angle_deg` has the opposite sign to engine yaw
  (`endTurn = csv ≥ 180 ? 360 − csv : −csv`).
- "Pose" distances are mean per-joint distances over the 19 joints with the
  pelvises aligned. "Absolute" distances keep each clip's origin.
- "Core" means overlapping triangle pairs per frame between the two bodies'
  pelvis, abdomen, chest, neck and head meshes, plus attacker-leg-on-core
  pairs. "Grip" is the nearer attacker hand's gap to the receiver's surface,
  averaged over the first 40% of the swept frames. Score = core / 10 + grip
  (the chained-counters packet's whip-throw rule). A "medium" fit has
  score ≤ 3, core ≤ 10 and grip ≤ 3 cm.
- `-1A` is the connect pair (master + 2), `-2A` the catalog's "reversal" pair
  (master + 4). `--K` is the start record (master + 0), actor-only.

## 1. Findings in brief

1. **Nothing of the running grapple exists at HEAD.** `StrikeInput.running`
   handles B, L and R only; A held while running does nothing. In the engine
   probe the runner keeps running, stops at body contact (62 cm pelvis gap,
   3 → 1) and no engagement forms, for a target facing either way and every
   press distance from 70 to 200 cm (`measured.engine_probe.runner_a_press_today`).
   States 160/161 are not defined; `src` never mentions 11904 or the
   running-grapple directory [Data].
2. **Every playable wrestler has both moves, and every file resolves.** All 46
   slot entries (23 wrestlers × 104/105) resolve through `availableAttack` to
   one of nine masters. Every start, `-1A` and `-2A` file has a runtime identity
   and timing row (`clipGap` null). Slot 104: Swinging Neck Breaker 9, Neck
   Breaker 5, Head Scissor Takedown 01 4, Monkey Flip 3, Head Scissor
   Takedown 02 1, Jump Swinging DDT 1. Slot 105: Bulldog 15, Face Crusher 01 4,
   Release German Suplex 4 [Data].
3. **Each family is three records, and only `-1A` is the move.** The 20
   masters `M` (14 front, category 10; 6 back, category 11) each own `M` (the
   `--K` start, actor-only, the record that carries damage 15, spirit +3/−2 and
   the grab window), `M+2` (`-1A`, the connect pair) and `M+4` (`-2A`, named
   "reversal" by the catalog). All 60 records have `reversible = 0`,
   `t7 = t8 = t9 = 0`, flags `0x2000` (works on a giant) and no link.
   `availableAttack(…, 104)` returns `M`, whose `receiverFile` is the `-1A`
   **actor** file: the connect must resolve `M+2` through `catalog.masters`
   [Data].
4. **11904 is the attempt clip 14 start files share.** Its two embedded IDs
   agree (55 samples, 54 played half-frames, 28 keyframes). Its content is
   identical to 14 `--K` start files (12 front families, Half Nelson and
   Release German). It is absent from the engine CSV, the file map and `src`
   (`clipGap(11904) = "identity"`). Nothing needs it at runtime: each family
   plays its own start file, and those have timing rows [Data].
5. **The four attempt contents carry the runner 2.4–2.8 m and drift
   sideways in two of them.** 11904: 284 cm straight ahead, 169–174 cm by the
   window (samples 20–21), first speeds 12.5/12.5/11/11 cm per update (VPG run
   speed level 2 is 12), 5.0 cm per update in the window. The Neck Breaker /
   Bulldog start (16684) drifts to x = −0.30…−0.32 m at its window (15–16); the
   Rock Spinning DDT / Face Crusher start (16749) to x = +0.32…+0.35 m at 19–20.
   Every attempt starts 6.9–9.9 cm from a run-cycle pose and ends 0.6–1.1 cm
   from stance after the engine's end turn [Measured].
6. **The catalog's assumed placement is wrong for all 40 receivers.** Both
   clips of a pair start at the origin, so `[0, 0, 0] / 0` puts the two
   pelvises together: score 7.1–82.8 (core 3.6–60 per frame) [Measured].
7. **Proposed placements: 7 `likely`, 33 `hypothesis`.** The model is the
   source's own (a turn and a distance, `raw`), with the receiver on the
   runner's heading line: `x` = minus the attempt's lateral drift
   (0, +0.30 or −0.34 m), yaw 180 (front) or 0 (back), and `d` fitted in
   Blender. `likely` needs a `-1A` role, an interior optimum, a medium fit and a
   facing the mesh confirms by ≥ 0.5 score: Chin Breaker, Chokeslam, Swinging
   Neck Breaker, Face Crusher 01, Face Crusher 02, Release German Suplex and
   Two-Handed Facebuster. In playable movesets that is 17 of the 46 slot
   entries (§5) [VPG design].
8. **The drift is real evidence for the line model.** Off the line, the mesh
   optimum for the drifting families lands at the mirror offset (+0.32…+0.48 m
   after 16684, −0.24…−0.32 m after 16749). The Face Crusher `-2A` receiver
   scores 0.18 at x = −0.34 after its own drifting attempt but 13.8 at x = 0
   after the Two-Handed Facebuster attempt that reuses it [Measured].
9. **The playable `-1A` fits that fail are the most used.** Bulldog (15
   playable owners) scores 4.48 (core 25.4); Neck Breaker 6.57 (grip 5.6 cm);
   Head Scissor Takedown 01 9.13 and 02 8.31 (and the opposite facing fits
   better); Monkey Flip 1.57 with core 15.4; Jump Swinging DDT 2.51 with core
   16.3. These stay `hypothesis` for review (§5.4) [Measured].
10. **`-2A` reads as the opposite-facing variant, not a reversal.** Clip
    contents are shared across sides: the Neck Breaker `-1A` (front) is the
    Bulldog `-2A`, the Rock Spinning DDT `-2A` is the Face Crusher 01 `-1A`
    (back). Five of six `-2A` contents fit the opposite facing better, by
    1.6–24.5 score; the Half Nelson / Release German `-2A` does not. No traced
    code selects `M+4`, so all 20 `-2A` rows stay `hypothesis` and unrouted
    [Inferred].
11. **Connect seams are small.** With the actor's pelvis rebased onto the
    attempt at the grab sample, the `-1A` actor's first pose is 4.5–10.2 cm
    from the attempt pose; every receiver's first pose is 0.9–4.5 cm from
    stance [Measured].
12. **Five `-1A` actors end lying and need `ACTOR_LYING_FILES`.** 16690
    (code 38), 16715, 16720, 16740, 16750 (code 20), seams 0.7–1.1 cm except
    Head Scissor Takedown 01 (8.6 cm). Eleven `-1A` actors end in the kneel
    (code 2 → 12157, 1.5–2.0 cm). Two-Handed Facebuster's actor ends code 13
    with a 10.2 cm seam to stance. All receivers end lying (codes 20, 21, 22,
    38; ≤ 1.7 cm) [Measured].
13. **The 107 block has a source rule and poor first-pose fits.** The slot map
    says a defender who blocks a running attempt plays his own slot 90 and the
    pair becomes 91/92. Ten playable defenders own a CT-D3-approved throw at
    91; 13 own one of the gated throws. The runner's window pose is 14.8–25.7 cm
    from the throw receivers' first poses and the blocker's 107 pose is
    15–39 cm from the throw actors'. The existing 108/109 counter clips fit
    better: 13.2–14.9 cm (runner) and 4.3–13.2 cm (blocker, ages 0–4)
    [Measured].
14. **Startup can stay at 914 files, and M10-08 is untouched.** On-demand
    staging adds nothing at startup; preloading the start files adds 9 files
    (929 KiB), start + `-1A` 27 (2,804 KiB), all three 45 (4,700 KiB). In 110
    replays (396,000 updates) neither the CPU nor the scripted human ever holds
    A while running; 190 voluntary runs start; 160/161 never appear [Measured].

## 2. Inventory (`analysis.json → confirmed`)

The census finds 5,789 animation GLBs with no missing or duplicate embedded ID.
The 101 running-grapple GLBs (11904 plus 100 in `moves/running/running-grapple/`)
decode to 49 distinct contents; the catalog's `identical_to` lists agree with the
decoded content (`confirmed.census`, `identity_groups`).

| Master | Family | Slot | Start | -1A pair | -2A pair | Window | Playable owners |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3520 | Chin Breaker | 104 | 16744 | 16745/16746 | 16747/16748 | 20-21 of 54 | 0 |
| 3530 | Chokeslam | 104 | 16704 | 16705/16706 | 16707/16708 | 20-21 of 54 | 0 |
| 3540 | Head Scissor Takedown 01 | 104 | 16689 | 16690/16691 | 16692/16693 | 20-21 of 54 | 4 |
| 3550 | Head Scissor Takedown 02 | 104 | 16729 | 16730/16731 | 16732/16733 | 20-21 of 54 | 1 |
| 3560 | Hurracanrana | 104 | 16709 | 16710/16711 | 16712/16713 | 20-21 of 54 | 0 |
| 3570 | Jump Swinging DDT | 104 | 16734 | 16735/16736 | 16737/16738 | 20-21 of 54 | 1 |
| 3580 | Monkey Flip | 104 | 16714 | 16715/16716 | 16717/16718 | 20-21 of 54 | 3 |
| 3590 | Neck Breaker | 104 | 16684 | 16685/16686 | 16687/16688 | 15-16 of 56 | 5 |
| 3600 | Rock Spinning DDT | 104 | 16749 | 16750/16751 | 16752/16753 | 19-20 of 55 | 0 |
| 3610 | Running DDT 01 | 104 | 16739 | 16740/16741 | 16742/16743 | 20-21 of 54 | 0 |
| 3620 | Running DDT 02 | 104 | 16719 | 16720/16721 | 16722/16723 | 20-21 of 54 | 0 |
| 3630 | Sambo Suplex | 104 | 16699 | 16700/16701 | 16702/16703 | 20-21 of 54 | 0 |
| 3640 | Swinging Neck Breaker | 104 | 16724 | 16725/16726 | 16727/16728 | 20-21 of 54 | 9 |
| 3650 | T-Bone Suplex | 104 | 16694 | 16695/16696 | 16697/16698 | 20-21 of 54 | 0 |
| 3660 | Bulldog | 105 | 16754 | 16755/16756 | 16757/16758 | 15-16 of 56 | 15 |
| 3670 | Face Crusher 01 | 105 | 16759 | 16760/16761 | 16762/16763 | 19-20 of 55 | 4 |
| 3680 | Face Crusher 02 | 105 | 16764 | 16765/16766 | 16767/16768 | 19-20 of 55 | 0 |
| 3690 | Half Nelson Suplex | 105 | 16774 | 16775/16776 | 16777/16778 | 20-21 of 54 | 0 |
| 3700 | Release German Suplex | 105 | 16779 | 16780/16781 | 16782/16783 | 20-21 of 54 | 4 |
| 3710 | Two Handed Facebuster | 105 | 16769 | 16770/16771 | 16772/16773 | 20-21 of 47 | 0 |

"Window" is the start record's attacker `t3–t4` and clip length (updates). The
start record's receiver field names the `-1A` actor file; no start file has a
receiver. Start-record contact fields: 16 masters use attack-with 17, connect
points 9/9, attack-to 1; Neck Breaker 12, 11/9, 3; Bulldog 11, 11/11, 3; Rock
Spinning DDT and both Face Crushers 16, 16/16, 3 (`confirmed.families`).

Shared contents (`confirmed.identity_groups`):

- 11904 = the 14 start files whose window is 20–21 of 54 (12 front
  families, Half Nelson and Release German).
- The front `-2A` pair 16747/16748 is shared by 12 front families.
- Neck Breaker `-1A` (16685/16686) = Bulldog `-2A` (16757/16758), and Neck
  Breaker `-2A` = Bulldog `-1A`.
- Rock Spinning DDT `-2A` (16752/16753) = Face Crusher 01 `-1A` (16760/16761).
- The Face Crusher 01, Face Crusher 02 and Two-Handed Facebuster `-2A` pairs
  share one content.
- Head Scissor Takedown 02's `-1A` receiver (16731) = the Half Nelson and
  Release German `-2A` receivers (16778, 16783).
- The Half Nelson and Release German `-2A` actors share one content (16777 =
  16782), so those two `-2A` pairs are identical.

The reference roster fills 104 and 105 for 64/64 wrestlers; slot 104 uses 12
masters (Chokeslam 3530 and Hurracanrana 3560 by nobody), slot 105 all six.
Andre the Giant is the one playable giant (`confirmed.roster`,
`playable_giants`).

## 3. Source facts (`analysis.json → confirmed.slot_rows`, `state_rows`, `doc_refs`)

- **Slot 104** [Confirmed]: "3 running → 80 step 8 → grab search → 85/86 (no
  lock-up)"; input "A down this and the last update while running";
  conditions "has 104/105; attacker not behind the target; not while being the
  whipped runner (+0x86&0x20 → whip counters only)"; `+0x78 = 0x840` (running
  attempt).
- **Slot 105** [Confirmed]: "3 running → 80 step 8 → 85/86", attacker behind
  the target (`0x8012E2D8 & 8`).
- **Slots 108 / 130 / 145** [Confirmed]: a running attempt that grabs a
  cornered opponent plays 108 (front) or 130 (back) straight; at an apron
  opponent (`+0x78 & 0x240`) it plays 145.
- **Slot 90** [Confirmed]: "a defender who blocks (L, state 107) a RUNNING
  grapple attempt (+0x78&0x40) plays his own 90 and the pair becomes 91/92
  (0x801269DC)".
- **Slots 141/142** exclude running attempts (`+0x78&0x40` clear).
- **Slots 159/161** are the fixed giant fallbacks for lock-up and chained
  moves whose record lacks `works_on_a_giant`.
- **State 3** accepts "A (running grapple 104/105)". **State 80** lists "85/86
  whip/running grapple" among its exits. **State 107** leaves to 108/109 "if a
  grab connects while B2 ≤ 4", else 48. **States 160/161** are untraced
  (handlers `0x80129f04` / `0x8012a034`, tag Unverified; 161's static setter
  targets 81/82). State 159 is "running up to a wrestler on the mat".
- **Docs**: [COMBAT.md](../combat/COMBAT.md) line 323 ("no lock-up and no
  reversal roll. Only a grapple block stops it");
  [HFSM-BLUEPRINT](../combat/HFSM-BLUEPRINT.md) line 180 labels "160 / 161
  running grapple connect", line 312 sends "whip catch or running grapple"
  straight into its move, line 499 lists "A down 2 updates → 104, or 105 from
  behind"; [REVERSALS.md](../combat/REVERSALS.md) line 62;
  [IMPLEMENTATION-DECISIONS](../combat/IMPLEMENTATION-DECISIONS.md) line 245
  ("160/161 remain absent"); [CHAINED-COUNTERS-TB-SPEC](../combat/CHAINED-COUNTERS-TB-SPEC.md)
  line 25 (the L block of a running grapple awaits state 80 step 8).

HEAD code (`confirmed.head_code`): `SHARED_BOUNDARY_STATES` already contains
85/86; `inTransition` contains 91/92 and 136/137 but not 85/86; grab
`TARGET_STATES` are 1–5, 23, 24, 34–37, 45, 50, 51, 53, 76, 77, 80 and 107;
the pelvis cap is 96 cm and the aim cone 80°; `GRAPPLE_BLOCK_WINDOW_MAX_AGE`
is 4 and a rear contact bypasses the block; the giant substitution sits in
`grapples.ts`; `ACTOR_LYING_FILES` is 14897, 14928, 15456, 15598, 15600, 15606,
15678, 15724; `strikeClipFiles` never mentions 104 or 105; the ground
placement gate (likely-only) is `strikePreview.ts:309`; the on-demand staging
comment ("Match time is paused between those updates") is present.

## 4. Attempt clips (`measured.attempts`)

| Start content (records) | Samples | Window | Travel (to window) | Axis / lateral | Speeds (first, window) | Run entry | Miss seam |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11904 (14) | 55 | 20–21 | 284 cm (169, 174) | 0° / 1 cm | 12.5, 12.5, 11, 11 / 5.0 | 8.4 cm | 0.9 cm |
| 16684 Neck Breaker, Bulldog | 57 | 15–16 | 241 cm (135, 142) | −12.5° / 63 cm | 9.5, 9.5, 10.1, 10.1 / 7.0 | 9.9 cm | 0.9 cm |
| 16749 Rock Spinning DDT, Face Crushers | 55 | 19–20 | 282 cm (157, 164) | 17.5° / 85 cm | 13, 13, 5.5, 5.5 / 6.7 | 6.9 cm | 1.1 cm (turn 20°) |
| 16769 Two-Handed Facebuster | 47 | 20–21 | 270 cm (171, 178) | 0° / 1 cm | 12.5, 12.5, 11, 11 / 6.0–6.5 | 8.4 cm | 0.6 cm |

"Run entry" is the first pose against the best phase of the run cycles
11839–11842 after the best yaw. "Miss seam" is the last sample against stance
after the timing row's end turn (end code 1 → 48). The pelvis stays 72–95 cm
high. At the window samples the pelvis has drifted to x = −0.30 / −0.32 m
(16684) and +0.32 / +0.35 m (16749); the other two stay within 1 cm of the
line.

**Contact envelope** (`contact_envelope`). A standing target (stance 12519) on
the runner's heading line, its pelvis `D` cm ahead of the runner's pelvis, passes
the VPG grab test (`frontLockup.ts`: either hand within `0.8 × 33 + reach / 2`
of the target pelvis, chest or head, pelvis gap ≤ 96 cm, aim ≤ 80°) at:

| Attempt | Front (facing the runner) | Back (facing away) |
| --- | --- | --- |
| 11904 | D 3–95 (s20), 2–95 (s21) | 1–95 |
| 16684 | 6–80 (s15), 6–90 (s16) | 6–68, 6–82 |
| 16749 | 6–90, 7–89 | 6–90, 7–89 |
| 16769 | 3–95, 1–95 | 1–95 |

Body collision keeps the pelvises at least about 62–66 cm apart (probe: 62 cm),
so in play the grab connects at D ≈ 0.62–0.95 m.

**11904's contract** (`proposed_data.attempt_file_11904`). Runtime needs no
11904 entry: the 14 content-identical start files have identities and timing
rows. If a tool wants 11904 by itself, its identity is
`grapple-attempt-kind-4` and its timing can copy the identical start record's
row (record 575: 54 updates, window 20–21, end code 1, end turn 0), marked
`UNVERIFIED`.

## 5. Receivers and placements (`measured.placement_groups`, `proposed_data.placements`)

### 5.1 Model

The source stores a grapple placement as a turn and a distance only
(`animations.json` `raw`: front grapples 512/63, back grapples 0/16): the
receiver stands on a line through the actor at a fixed yaw. For a running
grapple that line is the runner's heading. The runner aims at the target (the
80° cone about `body.yaw`), the attempt carries the pelvis forward, and the
connect pair starts on the rebased pelvis without turning the root. A target
that stood on the heading line therefore sits at `x = −drift` across the
connect actor's frame: 0 for the 11904 and Two-Handed Facebuster attempts,
+0.30 m after 16684, −0.34 m after 16749 (2 cm steps). Yaw is 180 for a front
`-1A` (the receiver faces the runner) and 0 for a back `-1A`. A `-2A` takes the
opposite facing (§7). `d` is fitted on the line `d = −0.10 … 1.60 m` in 2 cm
steps, sweeping every second sample of the shorter clip (plus the last) with
Blender's BVH. A placement group is one pair content after one attempt content:
the 40 receivers form 24 groups [VPG design].

Status (`placement_rule`): `likely` needs every test, otherwise `hypothesis`.

- **L1** the role is `-1A` (no traced route plays `-2A`).
- **L2** the optimum is more than 4 cm from either end of the line.
- **L3** the optimum is a medium fit.
- **L4** the opposite facing's line optimum scores at least 0.5 worse.

Reported but not gated: the `d` band (every line placement within 0.5 of the
best score; any of them fits equally well by this measure), the connect range
(window samples × target distance `D` where the grab passes and the receiver's
snap to the proposed placement is ≤ 45 cm, the CT-D2 bound), and an off-line
diagnostic grid (x ±0.48 m in 8 cm, d ±0.24 m, yaw ±20°, both facings). Off the
line the score is under-determined (any side-on placement with no overlap and
one hand touching scores near 0), so the grid optimum often sits on its
boundary and is never proposed.

### 5.2 Results

| Records (receiver) | x, d (m) / yaw | Status | Score | Core | Grip cm | Opposite facing | d band (m) | Connect D (cm) | Off-line best (x / yaw / score) | Assumed score |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 576 Chin Breaker -1A (16746) | 0.00, 1.02 / 180 | likely | 1.33 | 3.3 | 1.0 | 7.00 | 1.00-1.08 | 57-95 | +0.08 / 160 / 0.56 | 35.1 |
| 12 generic front -2A (577, 580, 583, 586, 589, 592, 595, 604, 607, 610, 613, 616) | 0.00, 0.88 / 0 | hypothesis (L1, L3) | 3.40 | 18.4 | 1.6 | 5.03 | 0.82-0.90 | 40-95 | +0.48 / 0 / 0.22 | 51.0 |
| 579 Chokeslam -1A (16706) | 0.00, 0.86 / 180 | likely | 1.24 | 4.3 | 0.8 | 1.77 | 0.74-1.00 | 36-95 | -0.16 / 160 / 0.32 | 22.9 |
| 582 Head Scissor Takedown 01 -1A (16691) | 0.00, 0.96 / 180 | hypothesis (L3, L4) | 9.13 | 31.5 | 6.0 | 7.97 | 0.84-0.98 | 52-95 | +0.08 / 160 / 6.08 | 16.0 |
| 585 Head Scissor Takedown 02 -1A (16731) | 0.00, 1.00 / 180 | hypothesis (L3, L4) | 8.31 | 75.3 | 0.8 | 6.28 | 0.94-1.26 | 56-95 | -0.24 / 200 / 3.39 | 77.2 |
| 588 Hurracanrana -1A (16711) | 0.00, 0.70 / 180 | hypothesis (L3) | 22.48 | 56.1 | 16.9 | 23.82 | 0.58-0.74 | 26-95 | -0.48 / 190 / 11.74 | 27.7 |
| 591 Jump Swinging DDT -1A (16736) | 0.00, 0.86 / 180 | hypothesis (L3) | 2.51 | 16.3 | 0.9 | 3.85 | 0.84-0.92 | 41-95 | +0.24 / 160 / 0.74 | 68.3 |
| 594 Monkey Flip -1A (16716) | 0.00, 0.82 / 180 | hypothesis (L3) | 1.57 | 15.4 | 0.0 | 14.10 | 0.76-1.00 | 34-95 | -0.48 / 170 / 0.60 | 25.0 |
| 597 Neck Breaker -1A (16686), 619 Bulldog -2A (16758) | 0.30, 0.88 / 180 | hypothesis (L1, L3) | 6.57 | 10.0 | 5.6 | 17.67 | 0.84-0.94 | 44-90 | +0.48 / 180 / 2.03 | 73.5 |
| 598 Neck Breaker -2A (16688), 618 Bulldog -1A (16756) | 0.30, 0.66 / 0 | hypothesis (L1, L3) | 4.48 | 25.4 | 1.9 | 34.25 | 0.62-0.72 | 22-82 | +0.40 / 0 / 2.41 | 45.7 |
| 600 Rock Spinning DDT -1A (16751) | -0.34, 0.58 / 180 | hypothesis (L4) | 0.47 | 1.0 | 0.4 | 0.39 | 0.52-0.62 | 9-90 | -0.24 / 160 / 0.16 | 7.1 |
| 601 Rock Spinning DDT -2A (16753), 621 Face Crusher 01 -1A (16761) | -0.34, 0.56 / 0 | hypothesis / likely (L1 for 601) | 0.09 | 0.0 | 0.1 | 11.61 | 0.34-0.60 | 12-90 | -0.24 / -10 / 0.03 | 40.5 |
| 603 Running DDT 01 -1A (16741) | 0.00, 0.56 / 180 | hypothesis (L3) | 1.70 | 12.3 | 0.5 | 8.02 | 0.44-0.62 | 8-95 | +0.16 / 160 / 0.36 | 12.3 |
| 606 Running DDT 02 -1A (16721) | 0.00, 0.64 / 180 | hypothesis (L3, L4) | 2.25 | 19.6 | 0.3 | 2.54 | 0.60-0.66 | 19-95 | +0.48 / 200 / 0.09 | 15.1 |
| 609 Sambo Suplex -1A (16701) | 0.00, 1.06 / 180 | hypothesis (L3) | 2.34 | 18.8 | 0.5 | 5.64 | 0.90-1.12 | 58-95 | -0.32 / 160 / 0.10 | 29.2 |
| 612 Swinging Neck Breaker -1A (16726) | 0.00, 1.10 / 180 | likely | 1.24 | 0.0 | 1.2 | 9.67 | 0.96-1.16 | 66-95 | -0.16 / 160 / 0.55 | 12.2 |
| 615 T-Bone Suplex -1A (16696) | 0.00, 0.78 / 180 | hypothesis (L3, L4) | 3.07 | 21.5 | 0.9 | 2.57 | 0.70-0.88 | 34-95 | -0.40 / 170 / 0.16 | 20.3 |
| 622 Face Crusher 01 -2A (16763), 625 Face Crusher 02 -2A (16768) | -0.34, 0.68 / 180 | hypothesis (L1) | 0.18 | 0.0 | 0.2 | 24.69 | 0.56-0.72 | 24-90 | -0.32 / 180 / 0.26 | 82.8 |
| 624 Face Crusher 02 -1A (16766) | -0.34, 0.56 / 0 | likely | 0.37 | 0.0 | 0.4 | 16.79 | 0.52-0.60 | 12-90 | -0.32 / -10 / 0.17 | 50.4 |
| 627 Half Nelson Suplex -1A (16776) | 0.00, 0.78 / 0 | hypothesis (L3) | 3.06 | 22.6 | 0.8 | 4.06 | 0.76-0.82 | 34-95 | +0.40 / -20 / 1.04 | 38.2 |
| 628 Half Nelson Suplex -2A (16778), 631 Release German Suplex -2A (16783) | 0.00, 0.96 / 180 | hypothesis (L1, L3, L4) | 7.06 | 63.1 | 0.8 | 3.61 | 0.92-1.02 | 55-95 | +0.16 / 160 / 1.35 | 53.0 |
| 630 Release German Suplex -1A (16781) | 0.00, 0.74 / 0 | likely | 1.35 | 7.6 | 0.6 | 4.65 | 0.62-0.78 | 26-95 | -0.08 / -20 / 0.52 | 32.9 |
| 633 Two Handed Facebuster -1A (16771) | 0.00, 0.42 / 0 | likely | 1.75 | 1.9 | 1.6 | 37.42 | 0.40-0.44 | 1-87 | +0.32 / -20 / 1.62 | 28.5 |
| 634 Two Handed Facebuster -2A (16773) | 0.00, 0.84 / 180 | hypothesis (L1, L3) | 13.82 | 13.4 | 12.5 | 28.58 | 0.82-0.90 | 40-95 | -0.32 / 180 / 0.26 | 82.8 |

"Opposite facing" is the line optimum's score with the other yaw (same `x`).
"Connect D" is the union over the grab-window samples. The exact rows, with
`rotation_xyzw` and no `raw`, are `proposed_data.placements`; the full line
profiles, track and off-line results are under `measured.placement_groups`.

### 5.3 Playable coverage

| Slot | Master | Owners | Status |
| --- | --- | --- | --- |
| 104 | 3640 Swinging Neck Breaker | 9 | likely |
| 104 | 3590 Neck Breaker | 5 | hypothesis (L3) |
| 104 | 3540 Head Scissor Takedown 01 | 4 | hypothesis (L3, L4) |
| 104 | 3580 Monkey Flip | 3 | hypothesis (L3) |
| 104 | 3550 Head Scissor Takedown 02 | 1 | hypothesis (L3, L4) |
| 104 | 3570 Jump Swinging DDT | 1 | hypothesis (L3) |
| 105 | 3660 Bulldog | 15 | hypothesis (L3) |
| 105 | 3670 Face Crusher 01 | 4 | likely |
| 105 | 3700 Release German Suplex | 4 | likely |

A likely-only gate enables 17 of 46 playable slot entries (9 + 4 + 4).

### 5.4 Review list

- **Bulldog** (15 owners): core 25.4 on the line; the off-line grid finds
  2.41 at x = +0.40, close to the drift model's +0.30. The tiles (back_connect
  row 1) look like a bulldog with interpenetrating hips.
- **Neck Breaker** (5): core 10.0 but the nearer hand is 5.6 cm off; the
  off-line grid prefers x = +0.48.
- **Head Scissor Takedowns** (5): heavy leg-on-head overlap (core 31.5 and
  75.3) and the opposite facing scores better; the takedown's leg wrap is
  intended contact, but these clips interpenetrate.
- **Monkey Flip, Jump Swinging DDT, Running DDTs, Sambo, T-Bone, Half
  Nelson**: grip under 1 cm with core 12–23; a close-contact move
  interpenetrates the low-poly meshes this much. These are the obvious
  candidates for an in-play visual review.
- **Hurracanrana** (no playable owner): no fit (score 22.5).

## 6. Seams and endings (`measured.pairs`)

- **Connect, actor.** The family's attempt at each window sample against the
  `-1A` actor's first pose. With the pelvis rebased (what root motion plus a
  pelvis-preserving switch gives), the best sample is 4.5–6.6 cm for the
  11904 families, 4.7–5.3 cm after 16749, 10.2 cm after 16684 (sample 16) and
  8.6 cm for the Two-Handed Facebuster. Carrying the clip root instead costs
  0.3–4.6 cm more (`connect_seam.carried`).
- **Connect, receiver.** Every receiver's first pose is 0.9–4.5 cm from stance
  after the best yaw and 12.3–15.3 cm from a run-cycle pose, so a standing,
  walking or blocking target enters cleanly.
- **Actor endings.** Kneel (code 2 → 12157): Chokeslam, Head Scissor
  Takedown 02, Hurracanrana, Jump Swinging DDT, Neck Breaker, Sambo, Swinging
  Neck Breaker, T-Bone, Bulldog, Half Nelson, Release German, 1.5–2.0 cm at the
  engine turn. Stance (code 1): Chin Breaker (turn 45), Face Crusher 01
  (−109.7) and 02 (−90), 1.1–2.9 cm. Lying, not in `ACTOR_LYING_FILES`:
  16690 (code 38, 8.6 cm), 16715, 16720, 16740 (code 20, 0.9–1.1 cm), 16750
  (code 20, 0.7 cm). Two-Handed Facebuster 16770: code 13, 10.2 cm to stance
  after −112.5°.
- **Receiver endings.** Codes 20, 21, 22 and 38, all within 1.7 cm of their
  state-49 pose (12877, 12878, 12879, 12895).
- **Root travel.** Receivers travel up to 3.0 m (Half Nelson −2.99 m); actors
  up to 3.7 m (Bulldog `-1A` z +3.71 m), which is why the ring fit (§9)
  matters.
- **Timing rows.** Every `-1A`/`-2A` record has window 1–1 and t9 = 0
  (`reversalFrame` 1 at runtime); t16 location-switch frames exist but no
  record changes location here.

## 7. Reversal, giant and the `-2A` pairs (`measured.placement_groups`, `confirmed.families`)

- **No reversal.** All 60 records are not reversible and have t9 = 0, so the
  t9 swap frame and the immediate back reversal never apply. COMBAT.md and
  REVERSALS.md agree: no lock-up, no roll [Data].
- **No giant substitution.** Every record carries `works_on_a_giant`
  (`0x2000`), so `grapples.ts`'s `0x1000 && !worksOnGiant → 159/161` never
  fires; Andre receives the normal move and performs Neck Breaker / Bulldog
  [Data].
- **`-2A` = opposite facing** [Inferred]. Line optima at the opposite facing
  beat the slot facing for the generic front `-2A` (3.40 vs 5.03), the Neck
  Breaker / Bulldog crossover (4.48 vs 34.25 and 6.57 vs 17.67), the Rock
  Spinning DDT `-2A` (0.09 vs 11.61), the Face Crusher `-2A` (0.18 vs 24.69)
  and the Two-Handed Facebuster `-2A` (13.82 vs 28.58). The Half Nelson /
  Release German `-2A` prefers the same facing as its `-1A` (7.06 vs 3.61),
  and its receiver is Head Scissor Takedown 02's `-1A` receiver, which also
  prefers yaw 0. The catalog's "reversal" name is a label. A plausible selector
  would be a 104 attempt that reaches a target from behind (or 105 from the
  front), but no traced code chooses master + 4.
- **Two-Handed Facebuster `-2A` mismatch** [Measured]. Its attempt does not
  drift, but its `-2A` clips are the Face Crusher ones authored after a
  drifting attempt: the actor seam is 26.8 cm and the receiver fit 13.82 at
  x = 0, against 0.18 at x = −0.34.

## 8. The 107 block (`measured.block_107`)

The source rule (slot 90): a defender in 107 who blocks a running attempt plays
his own slot 90 and the pair becomes 91/92, i.e. the defender throws the
runner with his slot-91 throw. VPG's HEAD block counter for ordinary grabs is
108/109 (block age ≤ 4; a rear contact bypasses it).

| Defender's 90 → 91 | Owners | CT-D3 | Runner window → throw receiver s0 | Blocker 107 → throw actor s0 (ages 0–4) |
| --- | --- | --- | --- | --- |
| 3130 → 3132 Abdominal Stretch | cactus-jack, chris-benoit | gated | 23.8, 25.7 cm | 15.4–18.7 cm |
| 3180 → 3182 Body Press Drop | bull-buchanan, d-von-dudley | approved | 20.4, 22.0 | 17.9–20.3 |
| 3190 → 3192 Body Press Slam | british-bulldog, buh-buh-ray-dudley | approved | 20.4, 22.1 | 24.0–24.6 |
| 3250 → 3252 Lou Thesz Press Pin | andre-the-giant | gated | 22.6, 24.2 | 16.6–21.5 |
| 3260 → 3262 Manhattan Drop | christian, crash, edge | approved | 18.3, 17.0 | 22.0–28.0 |
| 3300 → 3302 Powerslam | bradshaw, chris-jericho, d-lo-brown, dean-malenko, essa-rios | gated | 14.8, 15.9 | 37.3–39.0 |
| 3310 → 3312 Hard Powerslam | faarooq | approved | 16.9, 17.8 | 37.2–38.8 |
| 3340 → 3342 Mountain Bomb | albert | gated | 19.3, 21.4 | 21.4–23.5 |
| 3360 → 3362 Sleeper Hold | aki-man, chyna, steve-austin | gated | 21.8, 23.3 | 17.0–20.3 |
| 3390 → 3392 Spinebuster | big-boss-man | gated | 19.2, 22.2 | 26.6–30.0 |
| 3410 → 3412 Tilt A Whirl Back Breaker | al-snow, eddie-guerrero | approved | 17.8, 19.2 | 21.2–23.3 |

Runner distances are pose distances after the best yaw at 11904 samples 20 and
21; blocker distances use 11877 (kind 2; 11878 gives the same numbers). Ten
playable defenders own an approved throw, 13 a gated one. The 108/109 counter
pair fits both sides better: runner → 11859 13.2 / 14.9 cm (after a −27° and
−29° turn), blocker → 11858 4.3, 8.3, 12.5, 12.7, 13.2 cm at ages 0–4. The
block clip itself travels 74 cm. In 110 replays no runner ever met a blocker
(§11).

## 9. Ring and floor fit (`measured.placement_groups.*.ring`)

Every joint of both bodies over every sample at the proposed placement, in the
attacker's frame. In the ring the attacker's start root is tried on a 10 cm grid
inside ±1.97 m at 8 headings; it fits when every joint below the top rope (clip
y ≤ 1.30 m) stays inside ±2.30 m. On the floor it is tried between the skirt
(±2.80 m) and the barricades (x ±5.30 m, z −6.15…4.55 m); steps, aisle and table
are ignored.

| Group | Reach radius m | In-ring starts fitting | Shift p50/p95/max m | Floor starts fitting | Track: frames with core / frames | Nearer hand f0 cm |
| --- | --- | --- | --- | --- | --- | --- |
| 576:16746 | 2.82 | 24% | 0.73/2.18/2.68 | 15% | 5/57 | 8.2 |
| 577:16748 | 1.94 | 18% | 0.60/1.38/1.83 | 12% | 18/75 | 9.7 |
| 579:16706 | 1.80 | 48% | 0.06/1.23/1.62 | 40% | 15/75 | 7.0 |
| 582:16691 | 3.63 | 14% | 1.33/2.99/3.46 | 10% | 32/59 | 6.6 |
| 585:16731 | 1.69 | 27% | 0.37/1.12/1.43 | 24% | 50/69 | 9.1 |
| 588:16711 | 2.88 | 13% | 0.74/2.24/2.66 | 16% | 31/69 | 1.1 |
| 591:16736 | 3.87 | 9% | 1.61/3.25/3.79 | 10% | 32/95 | 7.8 |
| 594:16716 | 2.76 | 13% | 0.71/2.12/2.51 | 17% | 18/51 | 0.1 |
| 597:16686 | 2.95 | 25% | 0.71/2.29/2.71 | 17% | 14/49 | 6.3 |
| 598:16688 | 4.00 | 8% | 1.62/3.33/3.72 | 11% | 35/65 | 15.7 |
| 600:16751 | 2.81 | 16% | 0.85/2.20/2.84 | 10% | 4/57 | 0.4 |
| 601:16753 | 3.22 | 15% | 1.10/2.63/3.19 | 8% | 0/51 | 0.1 |
| 603:16741 | 2.17 | 18% | 0.58/1.53/1.96 | 15% | 16/51 | 0.1 |
| 606:16721 | 2.14 | 23% | 0.48/1.50/1.87 | 19% | 19/47 | 1.5 |
| 609:16701 | 2.63 | 30% | 0.51/1.98/2.45 | 20% | 28/73 | 0.7 |
| 612:16726 | 1.82 | 28% | 0.38/1.22/1.72 | 20% | 1/55 | 8.1 |
| 615:16696 | 2.17 | 23% | 0.55/1.63/2.32 | 14% | 37/75 | 5.0 |
| 622:16763 | 2.97 | 19% | 0.91/2.41/2.95 | 10% | 0/49 | 0.2 |
| 624:16766 | 2.80 | 27% | 0.60/2.14/2.58 | 19% | 0/35 | 0.1 |
| 627:16776 | 3.19 | 1% | 1.20/2.58/3.22 | 6% | 32/83 | 4.3 |
| 628:16778 | 1.73 | 28% | 0.35/1.12/1.47 | 24% | 53/69 | 9.1 |
| 630:16781 | 2.08 | 18% | 0.60/1.48/1.95 | 12% | 14/71 | 0.8 |
| 633:16771 | 3.24 | 18% | 1.07/2.64/3.14 | 13% | 8/49 | 1.1 |
| 634:16773 | 2.97 | 21% | 0.91/2.41/2.95 | 13% | 16/49 | 8.2 |

Only 1–48% of in-ring starts fit a whole running grapple without a wall slide,
and the median shift is 0.06–1.62 m. A pre-shift like `clampLockupTravel` would
have to move the pair metres. The track columns are the full-move Blender sweep
at the proposed placement (frames with any core overlap, and the nearer hand's
gap at the first frame).

## 10. Engine probe (`measured.engine_probe`)

- **HEAD A while running.** Ten cases (target facing the runner or away; A held
  three updates once inside 200, 150, 110, 90 or 70 cm): the runner goes
  3 → 1 at body contact (62 cm), the target stays in 1, no engagement. Run
  speed 11.5–13 cm per update at speed 2.
- **Slot resolution.** 46 entries; every start, `-1A` and `-2A` file resolves
  with identity and timing; every receiver's runtime placement is the
  catalog's `[0, 0, 0] / 0` with the `assumed` status; 11904 has an identity gap.
- **Preload** (`preload.options`; 914 distinct startup files today):

| Option | Startup files | Added | Added KiB | Worst directed pair |
| --- | --- | --- | --- | --- |
| A: on demand | 914 | 0 | 0 | — |
| A′: start files at startup | 923 | 9 | 929 | aki-man vs al-snow +4 (413 KiB) |
| B: start + `-1A` pair | 941 | 27 | 2,804 | aki-man vs al-snow +12 (1,249 KiB) |
| C: start + `-1A` + `-2A` | 959 | 45 | 4,700 | aki-man vs al-snow +20 (2,094 KiB) |

On demand, one selection stages three files (start, `-1A` actor, `-1A`
receiver; about 310 KiB).

## 11. M10-08 (`measured.replays`)

The two 3600-update replay tests (110 runs, 396,000 updates), copied unchanged
with a read-only hook:

| Counter | CPU | Human |
| --- | --- | --- |
| voluntary run starts | 74 | 116 |
| whipped run starts | 98 | 92 |
| A down this and the last update in 3 (voluntary / whipped) | 0 / 0 | 0 / 0 |
| … with an eligible target ahead (front / back) | 0 / 0 | 0 / 0 |
| a voluntary runner within 200 cm and 80° of a blocker in 107 | 0 | 0 |
| B pressed while running voluntarily | 0 | 0 |

States 159, 160 and 161 never appear. A human-only running grapple cannot
change any replay: the scripted human never holds A while running.

## 12. Contact sheets (`screenshots/`)

Blender Workbench renders of each GLB's own skinned reference mesh. Orange =
attacker, blue = receiver or target, grey = the pose being replaced, green = the
catalog's assumed placement.

- [`attempt.png`](running-grapple-packet/screenshots/attempt.png): the four
  attempt contents at sample 0, both window samples with a standing target on
  the heading line 0.66 m ahead, the miss pose with stance after the end turn,
  and a top view showing the drift.
- [`front_connect.png`](running-grapple-packet/screenshots/front_connect.png):
  Swinging Neck Breaker, Chin Breaker, Chokeslam (likely), Monkey Flip, Jump
  Swinging DDT, both Head Scissor Takedowns, Neck Breaker, Rock Spinning DDT
  and Hurracanrana: attempt + first poses, then 1/3, 2/3 and last.
- [`back_connect.png`](running-grapple-packet/screenshots/back_connect.png):
  Bulldog, Face Crusher 01 and 02, Release German, Half Nelson and Two-Handed
  Facebuster.
- [`alternate_and_assumed.png`](running-grapple-packet/screenshots/alternate_and_assumed.png):
  six `-2A` rows (generic front, Neck Breaker, Rock Spinning DDT, Half Nelson,
  Face Crusher, Two-Handed Facebuster at x = 0), then the assumed `[0, 0, 0] / 0`
  against the proposed placement for Swinging Neck Breaker and Bulldog.
- [`block_107.png`](running-grapple-packet/screenshots/block_107.png): the
  runner at the window against a 107 blocker at ages 0, 2 and 4, and the
  Hard Powerslam throw (3312) as the blocker's 90 → 91 would start it.

## 13. Reproduction and checks

`scripts/run_all.sh` runs, in order:

1. `facts.py` (census, identities, source tables, rosters, HEAD code, doc anchors);
2. `measure.py` (attempts, seams, endings, proxy fits, 107 block; line-sweep and
   verify specs);
3. `blender_tool.py verify`: Blender's glTF importer at 30 fps against the
   decoder for 137 GLBs (every running-grapple file plus stance, run cycles,
   kneel, block, counter, throw and ending-pose files);
4. four line sweeps, `place.py line`, eight off-line grid sweeps,
   `place.py final`, the track sweep;
5. the engine probe (`engine.probe.ts`, `vitest.probe.config.mts`, Vite cache
   in the work dir);
6. `replay_scan.py` (the 110 M10-08 replays, read-only hook);
7. `tiles.py`, five Blender renders, each followed by `build_sheet.py`;
8. `build_outputs.py`.

`rg_common.py`, `blender_tool.py` (sweep and render), `build_sheet.py`,
`replay_scan.py` and the probe config derive from the chained-counters
packet's tools; the GLB decoder is `rig_tools.py` from the skinned-renderer rig
packet.

Requirements: Blender 5.0.1 at `$BLENDER` (default `/opt/blender/blender`; the
script checks the version); Python ≥ 3.11 with numpy and Pillow; Node with the
repository's `node_modules`. `PYTHONDONTWRITEBYTECODE=1` and `python3 -I -B`
keep bytecode out of the tracked tree.

- **Importer cross-check**: 137 GLBs, 7,200 samples, every frame range
  `0 … samples − 1` at 30 fps with 19 bones; the largest joint difference from
  the decoder is 0.001 cm (`measured.blender_importer_crosscheck`).
- Two consecutive runs from the repo root exit 0; `analysis.json` and the five
  PNGs have identical SHA-256 both times.
- After each run the packet-local `.work-*` directory (replay copy, Vite
  caches, sweep files) is gone and no `__pycache__` remains.
- `git diff --stat -- src/ data/ tests/ dist/ assets/` is empty.
- `analysis.json` holds the base commit and excludes the run time and
  checkout paths.

## 14. Limits and untraced (`analysis.json → untraced_or_deferred`)

- **160/161.** The handlers `0x80129f04` / `0x8012a034` are untraced: whether
  the original snaps the receiver, and when.
- **Original placement.** The catalog's `[0, 0, 0] / 0` is an assumption
  (`raw` 0/0); no source table gives a running-grapple placement. Every
  proposed row is a mesh fit on a model.
- **`-2A` selector.** No traced code chooses master + 4.
- **11904 timing.** Absent from the engine CSV like 11892, 11893, 11902 and
  11903; the identical start rows stand in.
- **Cornered (108/130) and apron (145) running attempts** are in the slot map
  but not measured here.
- **The 107 block** beyond the slot-90 sentence: the attempt's own outcome and
  timing.
- **Giants.** Whether the original plays something else for a giant is
  untraced; the data says nothing substitutes.
- **Probe scope.** Two roster entries with the Austin model's hit radii and the
  built-in ring; mesh contact uses each GLB's reference mesh. The score is a
  contact proxy; it cannot tell intended contact from interpenetration.
