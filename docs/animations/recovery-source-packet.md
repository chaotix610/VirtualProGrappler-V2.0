# Recovery source packet (implementation plan package E)

Reviewed **2026-11-23** by headless decoding of the repository GLBs against the
research CSVs. No Blender session was needed: every question here is a pose,
loop or handoff measurement. This is the package-E evidence for recovery:
standing stuns (50/51), lying (49) and getting up (79). The user **approved
every recommended stand-in on 2026-11-23**
([below](#decisions-approved-2026-11-23)). They are VPG stand-ins, not
recovered rules. The same session integrated them
([decision log §27](../combat/IMPLEMENTATION-DECISIONS.md#27-recovery-integration--2026-11-23)).
Tree of woe (52) and the mat roll (153) still report named gaps. See the
[project handoff](../HANDOFF.md).

**Outcome**

| Required input | Finding | Status |
| --- | --- | --- |
| Lying clip (49) | Pose *n* carries end code 19 + *n*. 677 of 710 lying endings land nearest the pose for their own code; all 76 endings with codes 44–47 land on poses 25–28 | Approved stand-in; poses 1–24 rest on the engine CSV's "end code = pose" note |
| Get-up clip (79) | By posture flags: face up 12153, face down 12158, sitting 12220, sitting face down 12245; each ends on one kneel pose, which 12157 raises to standing | Approved stand-in; two phases in 79 |
| 79 versus 153 | 153 needs the untraced flag `+0x94&1`, and two candidate clip families exist | Approved: always 79; 153 stays a gap |
| Dazed (50) | 12558 is a seamless loop and the state CSV's sample clip; 12559 starts on its first pose | Approved stand-in |
| Doubled over (51) | All 55 code-3 endings start 12562, which ends where 12563 begins | Approved stand-in; the stun timer decides |
| Force-15, type-7 success | Untraced | Approved: off / no effect |
| Get-up blockers | Taunting and running-at queries already exist; "something blocks him" is untraced | Approved: existing queries; obstructed never |
| Tree of woe (52) | Unreachable in the sandbox; 12076/12081 have no identity map or timing rows | Gap kept |
| End-turn sign | Every engine site applied CSV end turns in the opposite sense to the GLB motion | Approved fix at the data boundary |

Machine-readable results: [`analysis_results.json`](recovery-source-packet/analysis_results.json),
produced by [`scripts/analyze.mjs`](recovery-source-packet/scripts/analyze.mjs).
The integrated changes are listed in the [`manifest.json`](recovery-source-packet/manifest.json).

## What is source and what is inferred

- **Recovered:** embedded GLB file identities; `nm-engine-animations.csv`
  (lengths, end codes, end turns, `used_by` notes, including "49 lying pose
  (end code = pose)" on 12877–12900); `nm-player-states.csv` rows for
  49–53, 78, 79 and 153; `nm-move-timing.csv` end codes and angles.
- **Absent:** timing rows for lying poses 25–28 (12202, 12227, 12520, 12521)
  and the sitting get-ups 12220/12245. No table says which get-up "kind" or
  "step" variant plays, what sets `+0x94&1`, what the force-15 flag is, or what
  a type-7 entry success does.
- **Inferred here:** every pose, loop and handoff measurement, the posture
  grouping of get-ups, and the end-turn sign.

## Identity

Every reviewed file carries its number in both `asset.extras.animation_file`
and the animation's `extras.file` (no mismatches in `analysis_results.json`).
The primary clips were already in the explicit map. These six were added:

| File | Catalog id | Played half-frames | Use |
| ---: | --- | ---: | --- |
| 12202 | `lying-on-the-mat-pose-25` | 42 | lying, end code 44 (sitting) |
| 12227 | `lying-on-the-mat-pose-26` | 42 | lying, end code 45 (sitting face down) |
| 12520 | `lying-on-the-mat-pose-27` | 30 | lying, end code 46 (knocked flat) |
| 12521 | `lying-on-the-mat-pose-28` | 30 | lying, end code 47 |
| 12220 | `getting-up-kind-6` | 30 | get-up from 44 |
| 12245 | `getting-up-kind-7` | 24 | get-up from 45 |

## Lying (49)

- **Selection.** MOVE-SYSTEM §6.3 sends end codes 20–47 to 49. Lying pose
  *n* (12877 + *n* − 1 for 1–24, then 12202, 12227, 12520, 12521) carries end
  code 19 + *n*. For each of the 710 distinct clips that end in 20–47, the last
  frame was compared with every lying pose at the engine-implied turn. The
  nearest pose was the one for the clip's own code in 677 cases (per-code
  medians 0.8–4.2 cm, except code 30 at 8.1 cm). Most of the rest picked a near-twin
  pose (1 ↔ 19, 2 ↔ 20). Codes 44–47 matched poses 25–28 in 76 of 76.
- **Loop.** All 28 poses loop: first and last samples differ by at most
  2.2 cm mean (4.3 cm max) with no root travel. A pose's end code re-enters 49
  with the same pose, so looping matches the source data. Playback: `loop`,
  no root motion.
- **Entry code.** `Recovery` captures the end code of the clip still on the
  body when it enters 49, before any recovery clip replaces it. This is the
  source posture rule ("the posture comes from the end code of the animation
  that put them there"). A non-lying code (for example, a hold release that
  does not end lying) reports the `lying animation` gap.
- **Stand-in timing.** Poses 25–28 loop on their baked half-frames and carry
  their own lying code as end code, as poses 1–24 do in the CSV.

## Getting up (79)

- **Kind by posture.** Each get-up's first frame matches one posture family
  (top matches in `getup_from_lying`):

  | Posture (end code) | Get-up | Start against its pose |
  | --- | --- | --- |
  | Face up (20, 38, 46) | 12153 kind 1 | 1.7 / 6.6 / 3.3 cm |
  | Face down (21, 39, 47) | 12158 kind 3 | 2.4 / 4.9 / 5.1 cm |
  | Sitting (44) | 12220 kind 6 | 1.3 cm |
  | Sitting face down (45) | 12245 kind 7 | 1.7 cm |

  The engine already derives these flags from the end code (Blueprint §4.3).
- **The kneel chain.** Every lying → kneel clip ends on the static pose of
  12171 (kind 4, a 24-update kneel hold): 0.6–1.9 cm mean after its end turn.
  12168 (stand → kneel) ends exactly where 12157 (kind 2, kneel → stand,
  10 updates) starts. The kneel's pelvis is 69 cm high, against 88 cm
  standing, so 79 plays two phases: the posture's get-up, then 12157, which
  ends through end code 1 to 48. 11932 is a byte-identical copy of 12157.
- **Unused variants.** The "step 2–4" variants (12154–12156, 12159–12161,
  12221–12222, 12246–12247) start from the same poses but last up to
  142 updates and add turns. Kind 8 (12166) turns 180°. 12172 rises while
  travelling 156 cm, the likely run-out after a diagonal slide-in. Their
  selectors are untraced, so none plays.
- **Stand-in timing.** 12220/12245 play their baked 30/24 half-frames to end
  code 2, like every CSV get-up. 12220's end turn is +110° in the CSV's sign
  convention: the best fit of its last frame to the kneel pose, at the same
  1° resolution that reproduces every CSV get-up turn within 1°
  (`end_turn_convention_check`).
- **Measured in the engine.** For entries 12565 (code 20), 12566 (21),
  12579 (44), 12580 (45) and 12603 (46), the largest single-update joint move
  is 1.6–10.4 cm from the lying loop into the get-up and 12.4–15.3 cm across
  the kneel handoff. Both are within the get-up clips' own largest
  single-update step of 14.5–17.8 cm. The one-update stance in 48 adds 6.5 cm.

## State 153

153 ("rolling sideways on the mat") is entered from 49 only under
`+0x94&1`, and its CSV timing is "anim 15–23". Two families fit that range.
Rolling sideways (12135–12140) starts from face-up/face-down poses and has no
lying end code. "Rolling on the mat" (12204–12243, `used_by` 153) takes the
sitting poses back down (44 → 20, 45 → 21) or idles them. Neither the flag nor
the family is traced, so the approved stand-in always selects 79. 153's
playback stays the `recovery animation` gap if anything selects it.

## Standing stuns (50, 51)

- **Dazed.** 12558 (kind 3, 22 updates, end code 4) loops exactly and is the
  state CSV's sample clip for 50. 12559 (kind 4, 13 updates, end code 1) starts
  on its first pose (0.0 cm). Mid-loop the handoff grows to 10.6 cm. The
  alternative pair 12556/12557 hands off at 2.1 cm, but 12556 only nearly
  loops. The 10 code-4 endings start nearest 12556 (4), 12558 (2) or, 12 cm
  away, 12557 (4).
- **Doubled over.** All 55 code-3 endings start nearest 12562 (5.3 cm mean).
  12562 (19 updates, root travel −23 cm) does not loop and ends 1.5 cm from
  12563 (7 updates, end code 1), so it plays once with root motion and holds
  its final pose. A fresh wrestler's type-2 stun is 11 updates. When the stun
  ends before 12562 finishes, the switch costs up to 40 cm (the user chose the
  stun timer over letting 12562 finish; see below).

## Untraced flags and blockers

- `selectGetUp` returns 79, `forceFifteen` false, and a type-7 entry success
  runs no action. The roll itself still happens once per real entry, so RNG
  consumption is unchanged.
- Blockers: `opponentTaunting` is any other wrestler in 27/28 (`isTaunting`).
  `opponentRunningAtYou` is `runningAt`, the approved approaching half-plane
  already used for strike-at-runner. `obstructed` is never true until
  milestone 9's world owner can supply it.

## End-turn sign

While measuring the get-up handoffs, the CSV end turns turned out to have the
opposite rotational sense to the exported GLBs and the engine's yaw. A
positive engine yaw turns +Z toward +X about +Y. Every CSV get-up turn fits
at the negated angle within 1°. In the engine's own handoff math
(`end_turn_sign`), 12154 (CSV +90°) jumps 148.8 cm with the CSV sign and
12.6 cm negated; 12156 (+160°) jumps 50.6 versus 11.9 cm; 12161 (−20°)
49.6 versus 11.9 cm. Of 80 move-CSV clips that end near the standing stance
with a turn of at least 20°, 46 continue only with the negated angle, none
with the CSV sign, and 34 match neither within 15°. Before the fix every
engine site did `yaw += endTurn` with the CSV value, so the 1,214 move-timing
rows and 139 engine rows with turns other than 0 or ±180° ended facing the
wrong way. The user approved converting once at the data boundary
(`engineYaw` in `src/data/combat/animations.ts`). State 2's provisional rule
now plays 11796 (engine −90°) for a negative turn and 11795 (+90°) for a
positive one.

## Decisions approved 2026-11-23

The user chose every recommended option:

1. **Get-up:** two phases in 79, lying → kneel by posture, then 12157 to
   standing. Lying loops the pose for its entry code, with poses 25–28 and
   12220/12245 on the stand-in timing above.
2. **Standing stuns:** dazed 12558 → 12559; doubled over 12562 → 12563. The
   stun timer decides when to straighten up.
3. **Untraced flags:** always 79, force-15 off, type-7 success has no effect.
4. **Blockers:** existing `isTaunting` and `runningAt` queries; obstructed
   never.
5. **End turns:** negate every CSV and stand-in end turn at the data
   boundary.

## Known limitations

- Codes 22–37 and 40–43 (17% of lying endings in the move CSV) loop poses
  that no get-up starts from. The get-up's first frame is 14–37 cm (mean)
  away; the other codes' poses are at most 6.6 cm away.
- Short doubled-over stuns pop up to 40 cm; dazed recoveries up to 10.6 cm
  mid-loop.
- 48 remains the provisional one-update stance, so the end of 12157 snaps by
  about 6.5 cm.
- Validation uses numeric clips, deterministic tests and debug skeletons.
  Skinned-mesh alignment, other wrestler models and 52/153 are not covered.

## Reproduce

```sh
node docs/animations/recovery-source-packet/scripts/analyze.mjs
npx vitest run tests/combat/recoverySelection.test.ts tests/combat/recovery.test.ts tests/combat/animations.test.ts
```

The script reuses package B's decoder
([`glb.mjs`](grapple-source-packet/scripts/glb.mjs)), which mirrors
`src/data/combat/clips.ts`, and finishes in a few seconds.
