# Grapple source packet (implementation plan package B)

Reviewed **2026-11-23** with Blender 5.0.1 through Blender MCP (addon 1.8,
protocol 15) plus headless decoding of the repository GLBs. This is the
package-B evidence for the first ordinary-grapple slice (package D). The user
**approved all four recommended stand-ins on 2026-11-23**
([below](#decisions-approved-2026-11-23)); they are VPG stand-ins, not
recovered rules. Package D integrated them the same day
([Front lock-up checkpoint](../combat/IMPLEMENTATION-DECISIONS.md#26-package-d-front-lock-up-integration-and-package-e-recovery-packet--2026-11-27));
back, turnbuckle and apron holds still report `lock-up setup` /
`lock-up release`. See the [project handoff](../HANDOFF.md) and the
[contract audit](../combat/GRAPPLE-CONTRACT-AUDIT.md).

**Outcome**

| Required input | Finding | Status |
| --- | --- | --- |
| Lock-up identities | 11905/11906 verified; the release candidate 11907/11908 is verified from the same embedded fields | Source fact |
| Lock-up playback | 11905/11906 are seamless 30-update loops with no root travel | Approved `UNVERIFIED` stand-in; no source timing row |
| Lock-up placement | **[0, 0, 0.63] m, 180°**, the front-grapple placement recovered on all 241 moves that start from the lock-up pose | Approved; inferred from source placements |
| Release | **11907/11908** (`lock-up-…-kind-2`) start in the lock-up pose and end standing apart | Approved `UNVERIFIED` stand-in; not traced |
| Grab → lock-up | The attempts' contact-window frames (13–14, 20) are the poses nearest the lock-up loop start | GLB evidence agreeing with Blueprint §5.2 |
| Contacts and positioning | Physical bands measured; no source for radius/reach meaning or the positioning motion | Approved VPG design stand-ins |

Machine-readable results: [`analysis_results.json`](grapple-source-packet/analysis_results.json)
(headless), [`mesh_results.json`](grapple-source-packet/mesh_results.json)
(Blender), [`hand_reach_results.json`](grapple-source-packet/hand_reach_results.json)
(radius tests against `src/`) and the proposed changes in
[`manifest.json`](grapple-source-packet/manifest.json).

## What is source and what is inferred

- **Recovered:** embedded GLB file identities; the research CSVs; the catalog's
  `raw` placements. Every `raw` placement in the catalog is one of three
  constants: 63 units / turn 512 (409 entries), 16 / 0 (103) and 0 / 0 (222).
  Their extraction provenance is not documented in this repository.
- **Absent:** neither `nm-engine-animations.csv` nor `nm-move-timing.csv` has a
  row for 11892, 11893, 11905, 11906, 11907 or 11908. No research table maps
  the lock-up "kinds", releases or contacts to gameplay conditions.
- **Inferred here:** loopability, pose continuity, release selection and every
  mesh measurement. Nothing below adds `raw`, which stays reserved for
  recovered values.

## Identity

All reviewed files carry the same number in `asset.extras.animation_file` and
in the animation's `extras.file`:

| File | Catalog id | Path (under `assets/animations/`) | Played half-frames |
| ---: | --- | --- | ---: |
| 11892 | `grapple-attempt-weak` | `shared/grappling/lock-up/grapple-attempt-weak.glb` | 22 |
| 11893 | `grapple-attempt-strong` | `shared/grappling/lock-up/grapple-attempt-strong.glb` | 34 |
| 11905 | `lock-up-actor` | `shared/grappling/lock-up/lock-up-actor.glb` | 30 |
| 11906 | `lock-up-target` | `shared/grappling/lock-up/lock-up-target.glb` | 30 |
| 11907 | `lock-up-actor-kind-2` | `shared/grappling/lock-up/lock-up-actor-kind-2.glb` | 26 |
| 11908 | `lock-up-target-kind-2` | `shared/grappling/lock-up/lock-up-target-kind-2.glb` | 26 |

11905–11940 form a contiguous lock-up block. 11939/11940 are byte-identical to
kind 6 (11937/11938), as the catalog's `identical_to` already records.
11935/11936 are unnamed and do not start from the lock-up pose.

## Timing and playback

- **11905/11906 loop.** Frame 30 matches frame 0 within 1.7 cm (mean 1.0 /
  0.7 cm), less than half the largest in-clip step (3.5 cm). The pelvis never
  travels (maximum wander 1 cm). Proposed playback: `loop: true`,
  `rootMotion: false`, loop period 30. The lock-up's gameplay duration is the
  6 + 150/210/90 pick clock, so this period affects only the visual cycle. It
  is still a GLB-derived value with no source row and needs approval.
- **11907/11908 release.** 26 played half-frames; no source row. Proposed
  stand-in: length 26, end code 1 (standing; `beginRelease` already sends both
  members to 48), end turn 0, location code `null`, `loop: false`,
  `rootMotion: true` (the separation is root travel: actor 49 cm and receiver
  58 cm backward in their own frames). At the end, both hip angles equal the
  grab attempts' ready-stance angle (−36° against stance 11737), so there is
  no net turn.
- **11892/11893** keep the approved 22/34 fallback clocks. They lunge forward
  0.69–0.72 m (weak, frames 13–14) and 0.39 m (strong, frames 20–21) by their
  contact windows.

## Placement

**Recommendation: receiver 11906 at `[0, 0, 0.63]` m, yaw 180°, relative to
actor 11905** (`rotation_xyzw [0, 1, 0, 0]`, status `likely`, no `raw`).

- **Source corroboration.** 241 catalog move pairs have both halves starting
  in the lock-up loop pose: both halves within 5 cm mean joint distance, 159
  of them within 3 cm and 18 within 1 cm. **All 241** carry `raw` 63 units /
  turn 512. At that placement their
  frame-0 pelvises sit 51–72 cm apart (median 58). The lock-up therefore needs
  this placement for every lock-up → move start to be seamless. At any other
  value, `PairedMoves` re-places the receiver by the difference.
- **Calibration of the `raw` frame.** Grapple moves have no source hit window
  (`t3`/`t4` are 0), so the impact comes from the receiver's own clip:
  `head-butt-02-target`'s head is still through frame 20 and starts its
  reaction at frame 21. At its raw 63/512 placement the two heads meet on
  frames 19–22, with no torso overlap; at 0.70 m only on 20–21; at 0.75 m and
  beyond never. This supports the recovered constant in this export's metre
  frame, including turn 512 = 180°, and excludes the 0.85 m fit. `slap` was
  inconclusive: its hand reaches the head on frames 8–12 at 0.63–0.70 m, but
  the receiver reacts at frame 19.
- **Mesh check of the lock-up itself.** At 0.63 m the loop is a tight clinch:
  heads pressed together and upper arms interlocked on all 30 updates (maximum
  66 core face pairs, all head/neck/shoulder), never torso-to-torso. At 180°
  and x = 0, the loop is overlap-free from 0.725 m to at least 1.0 m, the edge
  of the searched grid. A joint-only grip fit
  (left fingers to the other's head joint, right fingers to the other's
  elbow) put the loop at about 0.86 m / 168°. That fit assumed where the
  fingers sit, and the headbutt calibration contradicts it, so it is
  **not recommended**: [0.85 m sheet](grapple-source-packet/screenshots/LU_alt085.jpg).
- Sheets: [lock-up at 0.63](grapple-source-packet/screenshots/LU_final.jpg),
  [headbutt at 0.63](grapple-source-packet/screenshots/HB_raw063.jpg),
  [headbutt at 0.80](grapple-source-packet/screenshots/HB_alt080.jpg).

## Transitions

Measured on decoded joints, with root extraction exactly as
`AnimationPlayer.localJoints`. Placement and body yaw are shared rigid
transforms, so these magnitudes are the same at every heading.

| Handoff | Largest joint jump | Notes |
| --- | --- | --- |
| 11892 f13 / f14 → 11905 f0 | 10.2 / 10.2 cm (mean 4.0 / 3.2) | The window frames are the closest 11892 poses to the loop start |
| 11893 f20 / f21 → 11905 f0 | 10.6 / 13.6 cm (mean 4.2 / 5.2) | f20 is closest to 11905's loop point |
| Standing 11737 → 11906 f0 | 79.9 cm | The receiver changes posture completely; needs renderer blending, not placement |
| 11905/11906 phase *k* → 11907/11908 f0 | 6.6 / 4.0 cm at *k* = 0; worst 20.9 / 19.9 cm | Release clips begin at the loop boundary pose |
| 11905/11906 phase *k* → frame 0 (any lock-up move start) | worst 19.4 / 21.5 cm at *k* = 14 | Moves start from the loop's first pose |

Every lock-up handoff is smaller than the release's own largest in-clip step
(41.3 / 29.7 cm). Waiting for the loop boundary would remove up to 15 cm of
jump at the cost of up to 29 updates of delay; switching immediately matches
how `PairedMoves` already starts moves.

## Release selection

Candidate ranking over the unnamed and "kind" clips
([`release_candidates`](grapple-source-packet/analysis_results.json)):

- **11907/11908 (kind 2)** is the only pair with both halves starting in the
  lock-up loop pose (actor 1.8 cm mean from 11905's loop point, receiver
  2.3 cm from 11906 f0) **and** ending upright and apart. At the 0.63 m
  placement it continues the clinch to update 10, disengages by 12, is fully
  separated from 14, never overlaps torso-to-torso, and ends about 1.70 m
  apart, pelvis to pelvis: [release sheet](grapple-source-packet/screenshots/RL_final.jpg).
- Kind 8 (11921/11922) starts and ends in the lock-up pose with no travel: an
  alternate loop, not a release.
- Kinds 5/6 and 11939/11940 start from the lock-up actor pose but end crouched
  (pelvis 79–81) and turned; they are not releases.
- 11913, 11915 and 12099 start from 11905 f0 but are moves (special grapple,
  reversal, leap).

The selection is evidence-based, not traced: no table says No Mercy plays
11907/11908 on a time-out or break-off. Back, turnbuckle and apron lock-ups
need their own releases and stay gaps.

## Grab contact geometry

Mesh test: the grabber's hands touching the target's upper body, head or arms,
with no core body overlap, against a standing target (11737) facing the
grabber. Distances are pelvis to pelvis, measured from the grabber's position
at the window frame (after the lunge):

| Window frame | Clean hand contact, straight ahead | Sideways tolerance at 0.65 / 0.75 / 0.85 m |
| --- | --- | --- |
| 11892 f13 | 0.61–0.93 m | −0.40…0.55 / −0.05…0.15 / −0.05…0.20 m |
| 11892 f14 | 0.58–0.94 m | −0.35…0.55 / −0.15…0.50 / −0.05…0.20 m |
| 11893 f20 | 0.61–0.91 m | −0.40…0.15 / −0.10…0.20 / −0.05…0.20 m |
| 11893 f21 | 0.56–0.86 m | −0.45…0.55 / −0.25…0.50 / −0.05…0.45 m |

The near edge (about 0.58 m) is where bodies start to overlap; the 0.63 m
lock-up sits just inside it. Sideways tolerance is irregular, a property of
these meshes rather than a policy.

Radius-based tests using the existing model radii (Austin: hand 13.2,
fingers 11.0, head 18.9, pelvis 45.6) reach farther. Their far edges, across
the four window frames, are 1.19–1.25 m for the MOVE-SYSTEM §10.1 strike test
on hand joints against head/pelvis; 1.08–1.13 m with a 0.8 factor; 1.04–1.10 m
against the head only; and 1.06–1.12 m against upper body/neck/head. Using one
of them would start grabs 15–30 cm before the hands visibly touch, and the six
positioning updates would then close up to about 0.6 m. Blueprint §5.2's
`radius × 0.8 + reach / 2` cannot be resolved from this evidence: Blender
contact cannot establish the gameplay search policy.

## Decisions approved 2026-11-23

The user chose the recommended option in each case. Recorded in the
[settled decisions](../combat/IMPLEMENTATION-DECISIONS.md#1-settled-decisions);
mark each one `UNVERIFIED` in code.

1. **Lock-up placement:** `[0, 0, 0.63]` m / 180°, accepting the clinch
   overlap. Rejected: the overlap-free 0.85 m, which re-places the receiver by
   about 22 cm at every move start.
2. **Timing and release:** 11905/11906 loop every 30 updates without root
   motion. Pick-timer expiry or R break-off of an in-ring front lock-up plays
   11907/11908 **immediately from the current loop phase** (length 26, end
   code 1, end turn 0, root motion), then both go to 48. Rejected: waiting
   for the loop boundary.
3. **Six-update positioning (`LockupSetup.position`):** linearly over
   progress 1–6, the grabber turns to face the receiver while the receiver
   slides along the line between them to 0.63 m and turns to face back. Each
   member moves in his own turn. Rejected: grabber fixed; meeting halfway.
4. **Contacts (`GrappleOptions.contacts`):** during the window, a candidate
   connects when its pelvis is **0.56–0.94 m ahead** of the grabber's pelvis
   and **within 0.3 m of his facing line**, checked in ascending player
   index. Rejected: reusing the strike hit test (it reaches 1.04–1.25 m).
   Blueprint §5.2 still owns front versus back hold and the exceptional
   counter/role-swap cases.

Front-lock-up variants beyond the base pair (kinds 2–13 used as loops or
special cases), and back/turnbuckle/apron releases, are out of scope for the
first slice and keep reporting gaps.

## Method and reproduction

1. Headless: `node docs/animations/grapple-source-packet/scripts/analyze.mjs`
   decodes the GLBs with `scripts/glb.mjs`, which mirrors `numericClip` (it
   matched Blender's bone positions exactly at frames 0, 10 and 25), and
   writes `analysis_results.json`.
2. Blender: open any scene, then run
   `exec(open(".../grapple-source-packet/scripts/blender_grapple.py").read())`,
   `build()`, then `mesh_report(part)` for `"lockup"`, `"lockup_grid"`,
   `"release"`, `"calibration"` and `"grab"`. Each part finishes in under
   20 s and merges into `mesh_results.json`. `render(...)` plus
   `scripts/contact_sheets.py --prune` rebuild the sheets. The script adds a
   separate scene, **VPG Grapple Source Packet Review**, and never edits
   repository GLBs. Conventions (glTF `(x, y, z)` → Blender `(x, −z, y)`,
   identity actor, target parented to a placement empty, frame *f* = sample
   *f*) match the [strike-counter review](strike-counter-placement-review.md#coordinates-and-placement-convention).
3. Radius tests: `npx vitest run --config
   docs/animations/grapple-source-packet/scripts/hand-reach.vitest.config.mjs`
   runs `src/` `numericHitRadii`/`jointStrikeConnects` with Vitest's root and
   caches in a temporary directory, so tracked `node_modules` stays unchanged.
   It writes `hand_reach_results.json`.

Not established: skinned rendering in the app, other wrestler models (all
meshes here are Steve Austin's), source gameplay timing, and any
contact/positioning policy.
