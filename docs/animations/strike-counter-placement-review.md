# Strike-counter placement review

Current status **2026-10-27**: all 20 receiver files have visually
inferred placement, covering all 60 preview counter assignments. After the
footage-informed [second pass](#second-pass--2026-10-26), the user
[approved the 15021 compromise and derived 15023 hold placement](#approved-compromise--2026-10-26).
Both carry `hypothesis`, with the recorded overlap retained. Their real-clip
handoff is validated headlessly ([handoff check](#validation)). The
[Blender handoff check](#blender-handoff-check--2026-10-27) found that the
derived 15023 hold overlaps on every update without showing the arm grip; the
user kept the approved placement and accepted that as a known limitation.
Milestone 4 still needs browser validation. See the [project handoff](../HANDOFF.md) for
current implementation, validation and the next review tasks. The methods and
per-file evidence below describe the **2026-10-23 review** unless they say
otherwise.

Reviewed **2026-10-23** with Blender 5.0.1 through Blender MCP (addon 1.8,
protocol 14). This review covers the 20 receiver ("target") files used by the
60 strike-counter assignments of the first four roster profiles: The Rock,
Steve Austin, Undertaker and Kane.

**Outcome:** the 2026-10-23 review gave 18 target entries in
[`animations.json`](../../data/animations/animations.json) a `placement`
(39 assignments; 8 `likely`, 10 `hypothesis`). The 2026-10-26 second pass added
15347 (4 assignments, `hypothesis`), for **19 entries and 43 assignments**
(8 `likely`, 11 `hypothesis`). The later user-approved compromise adds
**15021** (17 assignments, `hypothesis`) and its derived hold **15023**:
**20 counter entries, plus one continuation**. Neither review pass changed HFSM behaviour, combat rules, input, timing,
pairings or root-motion extraction; subsequent engine work is recorded in the
follow-up and handoff. Milestone 4 is not declared complete.

## What is source and what is inferred

No original placement was recovered for any of the 20 files. The research CSVs
have no placement columns. The GLB `extras` record only the source, file number
and mesh, and the external No Mercy notes on this machine contain none. Every value
below is therefore **visually inferred** from mesh-contact checks, and no entry
has `raw`, which existing entries use for recovered source values. The
schema's `status` enum is unchanged:

- **`likely`**: two or more distinct contact events agree on one static
  placement; the distance band is about 0.15 m or narrower; there is no
  torso/head/upper-leg interpenetration (apart from incidental contact on the
  mat); and the reading is clear from several viewpoints.
- **`hypothesis`**: plausible and penetration-free, but constrained by one
  contact event, a broad band, or a ridge where turn trades against sideways
  offset.

The later approval makes a specific exception for **15021**, accepting its
documented lunge/clamp overlap as a `hypothesis`; **15023** is derived from it.
This does not relax the review criteria for other files.

Pairs were resolved only through each target's `pair.actor_id`/`actor_path`,
which matched the actor's `pair.target_id`. The file identities match the GLB
`extras.animation_file` values and the record joins from the `src/data`
adapters.

## Coordinates and placement convention

- Catalog and GLB units are metres with `+Y` up, and a wrestler faces `+Z`.
  `translation_m` is in the actor's frame. `yaw_degrees` turns the target about
  `+Y` by the engine's `geometry.rotate`: `x' = x cos + z sin`,
  `z' = z cos − x sin`.
- `rotation_xyzw` is the same right-handed turn about `+Y`:
  `[0, sin(yaw/2), 0, cos(yaw/2)]`, in schema `[x, y, z, w]` order. Blender
  stores quaternions as `(w, x, y, z)` and was not used for serialisation.
- Blender imports glTF `(x, y, z)` as `(x, −z, y)`, a proper rotation. Engine
  translation `(x, y, z)` was therefore applied as Blender location
  `(x, −z, y)`, and engine yaw as a rotation about Blender `+Z` by the same
  angle. The review harness's mesh search uses the same formulas.
- The slap convention check matched: `slap-target` at `[0, 0, 0.63]` and 180°
  puts its target 0.63 m ahead, facing the actor. That value was not reused.
- `src/data/combat/animations.ts` multiplies by 100 into game units, and the
  updated test asserts this for every repaired entry.

## Timing and root motion in the review

- Blender ran at 30 fps, so Blender frame *f* is GLB sample *f*; this was
  checked against the TypeScript-equivalent decoder at several frames.
- Each pair was checked from update 0 to the longer of the two CSV lengths,
  read through the existing `src/data` adapters. A clip shorter than that holds
  its final key, matching the hold-final-sample rule. Nothing was stretched.
- The actor armature stayed at identity. Each target armature was parented to
  a separate `T<file>_placement` empty, with all animated pelvis/root motion
  left in the clip. In the engine, `PairedMoves` applies root deltas through
  `advance()` and renders with `localJoints()`, whose net world joint is
  `start + rotate(joint, yaw)`. That is exactly the static parent transform, so
  motion is not applied twice.
- Blender used the Steve Austin mesh embedded in every GLB with its bind
  transforms (rigid skin, one joint per vertex). No retargeting was needed.

## Method

1. Each pair was imported into its own collection inside a new scene,
   **VPG Strike Counter Placement Review**. The existing scene was not
   modified.
2. Identity placement was inspected first. In every pair both clips start near
   the origin facing `+Z`, and identity produces torso/head interpenetration,
   peaking at 150–339 core face pairs; 15032 has it on all 7 updates and 15433
   on 95 of 106. The exception is 15229/15232, which peaks at 35 on 2 updates.
   There, identity sends the diver away from the actor, facing the same way, so
   the reviewed arm-on-head contact cannot happen. None of the 20 is authored
   in a shared frame.
3. Both clips were watched side by side to identify the interaction: the
   attacking limb, the catch or hold, and the impact frame. Joint heights and
   velocities from the decoded samples located impacts.
4. A placement search ran on the deformed meshes: BVH triangle overlap on every
   candidate and frame, split into torso/head/upper-leg "core" overlap and the
   reviewed contacts. Candidates had to show no core penetration across the
   whole clock and reproduce the contacts. Penetration-free placements with no
   intended contact are common at almost any turn, so contact alone was never
   accepted.
5. The chosen placement was inspected from several viewpoints at the opening,
   contact, main-action and release moments. It was then re-verified on every
   update.

## Summary

| File | Target entry | `translation_m` | `yaw_degrees` | `rotation_xyzw` | Status | Sheet |
| --- | --- | --- | --- | --- | --- | --- |
| 15021 | `standing-clothesline-01-strong-strike-counter-part-1-target` | [-0.1, 0, 0.8] | 180 | [0, 1, 0, 0] | hypothesis, approved overlap | [approval](#approved-compromise--2026-10-26) |
| 15023 | `standing-clothesline-01-strong-strike-counter-part-2-target` | [0.28, 0, -0.55] | 180 | [0, 1, 0, 0] | hypothesis, derived hold | [derivation](#approved-compromise--2026-10-26) |
| 15032 | `throat-thrust-01-counter-target` | [0, 0, 1.4] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15032_final.jpg) |
| 15048 | `spinning-back-kick-04-counter-target` | [0, 0, 1.45] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15048_final.jpg) |
| 15108 | `mongolian-chop-strong-strike-counter-target` | [0, 0, 0.8] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15108_final.jpg) |
| 15122 | `roundhouse-middle-kick-01-counter-part-1-target` | [0, 0, 1.2] | 180 | [0, 1, 0, 0] | likely | [sheet](strike-counter-placement-review/screenshots/15122_final.jpg) |
| 15229 | `diving-spinning-lariat-counter-target` | [0.05, 0, 1.35] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15229_final.jpg) |
| 15232 | `diving-shoulder-block-counter-target` | [0.05, 0, 1.35] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15232_final.jpg) |
| 15255 | `shoulder-block-running-strike-counter-target` | [0.2, 0, 1.25] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15255_final.jpg) |
| 15347 | `strong-attack-d-pad-b-target` | [0, 0, 1.1] | 180 | [0, 1, 0, 0] | hypothesis (2026-10-26) | [sheet](strike-counter-placement-review/screenshots/15347_final.jpg), [rejected 0](strike-counter-placement-review/screenshots/15347_rejected0.jpg) |
| 15403 | `front-special-grapple-special-counter-punch-target` | [0.15, 0, 1.25] | 180 | [0, 1, 0, 0] | likely | [sheet](strike-counter-placement-review/screenshots/15403_final.jpg) |
| 15407 | `dragon-screw-counter-02-target` | [0.1, 0, 1.2] | 180 | [0, 1, 0, 0] | likely | [sheet](strike-counter-placement-review/screenshots/15407_final.jpg) |
| 15411 | `standing-clothesline-01-counter-kick-target` | [-0.1, 0, 1.35] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15411_final.jpg) |
| 15415 | `elbow-crush-counter-target` | [0.1, 0, 1.15] | 190 | [0, 0.996195, 0, -0.087156] | likely | [sheet](strike-counter-placement-review/screenshots/15415_final.jpg) |
| 15417 | `pushing-takedown-counter-target` | [0.35, 0, 1.15] | 205 | [0, 0.976296, 0, -0.21644] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15417_final.jpg) |
| 15421 | `leg-push-takedown-counter-target` | [-0.15, 0, 1] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15421_final.jpg) |
| 15423 | `manhattan-drop-counter-target` | [-0.15, 0, 1.3] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15423_final.jpg) |
| 15433 | `low-blow-counter-03-target` | [0, 0, 0.95] | 180 | [0, 1, 0, 0] | likely | [sheet](strike-counter-placement-review/screenshots/15433_final.jpg) |
| 15451 | `counter-stunner-target` | [0.1, 0, 1.1] | 180 | [0, 1, 0, 0] | likely | [sheet](strike-counter-placement-review/screenshots/15451_final.jpg) |
| 15453 | `special-back-grapple-target` | [0, 0, 1.15] | 180 | [0, 1, 0, 0] | likely | [sheet](strike-counter-placement-review/screenshots/15453_final.jpg) |
| 15455 | `enzuigiri-kick-reversal-target` | [0.15, 0, 0.95] | 180 | [0, 1, 0, 0] | likely | [sheet](strike-counter-placement-review/screenshots/15455_final.jpg) |

All repaired turns are 180° except 15415 (190°) and 15417 (205°). In the
shared raised-kick opening pose of files 15407–15453, the target's hips are
already turned about 22° in its own frame. That explains why several
leg-catch fits sit on a ridge off 180°.

## Per-file evidence

### 15021 — `standing-clothesline-01-strong-strike-counter-part-1-target` (first-pass finding)

- **Moments reviewed:** frames 0, 5, 10, 14, 18, 22, 27, 35.
- **Rejected** `[0.05, 0, 0.97]` m at 180°: End arm hold reads well (frames 22-35) but torso/head interpenetrate on frames 2-22 (up to 87 core face pairs).
- **Rejected** `[-0.35, 0, 0.5]` m at 180°: Only penetration-free family near 180 degrees; limbs overlap through frames 0-6 and the late reach (19-21) never becomes the sustained hold the actor's end pose implies.
- **Rejected** `[-0.3, 0, -0.4]` m at 75°: Best hold score in a full 360-degree search, but the clothesline arrives from the side/behind and frame 0 visibly overlaps.
- **Exact uncertainty:** No static transform satisfies both the opening clothesline exchange and the closing arm hold. Part-1 segment; the hold may continue into part 2. Needs the source placement or a reviewed multi-part rule.
- **2026-10-26 second pass:** the footage and the part-2 continuation confirm this finding; see [below](#15021-with-its-hold-continuation-15023-still-unresolved).
- **Later approval:** the user accepted the recorded compromise; see [below](#approved-compromise--2026-10-26). The rejected fits remain historical evidence.

### 15032 — `throat-thrust-01-counter-target` (hypothesis)

- **Evidence:** Target lunges with a throat thrust; fingertips reach the actor's throat on frame 0 without penetration and the actor's left hand closes on the thrusting right hand on frame 6. Frames 0-5 have no other contact.
- **Moments reviewed:** frames 0, 3, 6, 7.
- **Mesh check (every update):** 7 updates; contact on 1; torso/head/upper-leg overlap: none.
- **Tolerance:** distance 1.35-1.45 m; yaw 160-195 degrees with compensating lateral offset -0.3..0.3 m.
- **Concern:** Six-frame lead-in that links to slot 180; one contact event; yaw/lateral loosely constrained.

### 15048 — `spinning-back-kick-04-counter-target` (hypothesis)

- **Evidence:** The kicking right foot extends along the target's own +Z at hand height; at 1.45 m it lightly touches the actor's chest (frame 0) and head (frame 2) and is trapped by the actor's hands on frames 5-6.
- **Moments reviewed:** frames 0, 2, 4, 6.
- **Mesh check (every update):** 7 updates; contact on 4; torso/head/upper-leg overlap: none.
- **Tolerance:** distance 1.4-1.5 m at 180 degrees; contact-only search admits yaw 165-195 with lateral -0.4..0.2 m.
- **Concern:** Six-frame lead-in that links to slot 183; contact is a single catch.

### 15108 — `mongolian-chop-strong-strike-counter-target` (hypothesis)

- **Evidence:** Target's raised hands meet the actor's guarding forearms on frames 0-1 (blocked chop); target then doubles over and holds while the actor lowers its guard. No core penetration on any update.
- **Moments reviewed:** frames 0, 1, 2, 6, 14.
- **Mesh check (every update):** 15 updates; contact on 4; torso/head/upper-leg overlap: none.
- **Tolerance:** distance 0.7-0.9 m; yaw 160-200 degrees; lateral -0.3..0.3 m.
- **Concern:** Single block contact; the segment does not show what causes the double-over.

### 15122 — `roundhouse-middle-kick-01-counter-part-1-target` (likely)

- **Evidence:** Actor holds the raised left foot continuously on frames 0-16 (joint fit residual <= 0.06 m), twists at 20 and takes the target down keeping the leg through 33. Contact on all 34 updates, zero core penetration.
- **Moments reviewed:** frames 0, 6, 8, 12, 16, 20, 24, 28, 33.
- **Mesh check (every update):** 34 updates; contact on 34; torso/head/upper-leg overlap: none.
- **Tolerance:** distance 1.15-1.3 m; yaw 165-200 degrees.
- **Concern:** Part-1 segment; judged on the supplied frames only.

### 15229 — `diving-spinning-lariat-counter-target` (hypothesis)

- **Evidence:** Diving target's head meets the actor's left arm (frames 0-2) and the actor's hands drive its back down (3-8) before it lands in front of the actor. No core penetration.
- **Moments reviewed:** frames 0, 2, 4, 6, 8, 10, 14, 21.
- **Mesh check (every update):** 22 updates; contact on 8; torso/head/upper-leg overlap: none.
- **Tolerance:** distance 1.25-1.35 m along a ridge where yaw 150-200 degrees trades against lateral -0.55..0.6 m.
- **Concern:** Arm-into-head overlap on frame 0 stays 87-110 face pairs anywhere on the ridge; yaw is not independently constrained. Actor and target samples are identical to 15232's pair.

### 15232 — `diving-shoulder-block-counter-target` (hypothesis)

- **Evidence:** Actor and target clips are sample-for-sample identical to the 15228/15229 pair (catalog identical_to), so the 15229 review applies unchanged.
- **Moments reviewed:** frames 0, 2, 4, 6, 8, 10, 14, 21.
- **Mesh check (every update):** 22 updates; contact on 8; torso/head/upper-leg overlap: none.
- **Tolerance:** as 15229.
- **Concern:** As 15229.

### 15255 — `shoulder-block-running-strike-counter-target` (hypothesis)

- **Evidence:** Actor drops sideways in front of the runner; their legs tangle on frames 4-14 and the runner pitches forward, landing across the actor's legs. Zero core penetration on all 41 updates.
- **Moments reviewed:** frames 0, 4, 7, 10, 13, 18, 26, 40.
- **Mesh check (every update):** 41 updates; contact on 24; torso/head/upper-leg overlap: none.
- **Tolerance:** distance 1.1-1.3 m; ridge of yaw 140-180 degrees with lateral -0.2..0.3 m.
- **Concern:** Reads as a trip, but whether the actor's legs hook the ankles (toe-hold) or the runner falls over the body is ambiguous; yaw/lateral form a ridge.

### 15347 — `strong-attack-d-pad-b-target` (hypothesis, placed by the 2026-10-26 second pass)

- **2026-10-23 pass (superseded):** moments 0, 4, 7, 9, 12, 16, 20, 26. It looked for a strike that drives the target's head sideways on frames 7-12. It **rejected** `[0.65, 0, 0.5]` m at 180°, the only fit for that reading, because the target stood beside the actor facing about 50° away and the contacts were arm-into-head, fingers-into-pelvis and hand-into-arm. No placement for that reading had the target facing within 39° of the actor.
- **Placement:** `[0, 0, 1.1]` m at 180°, read as a parry; see the [second pass](#15347-the-parry-before-austin-punch).

### 15403 — `front-special-grapple-special-counter-punch-target` (likely)

- **Evidence:** Target reaches in; its hand is parried on the actor's left arm (frames 6-7), then the actor's left fist lands on and stays at the target's face on frames 15-18 (hand and head heights 1.37/1.38-1.41 m). Zero core penetration.
- **Moments reviewed:** frames 0, 3, 6, 9, 12, 14, 16, 18.
- **Mesh check (every update):** 19 updates; contact on 6; torso/head/upper-leg overlap: none.
- **Tolerance:** distance 1.15-1.3 m; yaw 160-200 degrees; lateral -0.1..0.25 m.
- **Concern:** Lateral/yaw tolerance is moderate.

### 15407 — `dragon-screw-counter-02-target` (likely)

- **Evidence:** Actor holds the raised right leg on frames 0-24, drops into the screw holding it through frame 43, and both end apart. Zero core penetration on all 66 updates.
- **Moments reviewed:** frames 0, 8, 12, 16, 24, 30, 32, 36, 40, 44, 64.
- **Mesh check (every update):** 66 updates; contact on 44; torso/head/upper-leg overlap: none.
- **Tolerance:** distance 1.0-1.25 m; yaw 175-200 degrees; lateral 0.0..0.3 m.
- **Concern:** None beyond the moderate yaw band.

### 15411 — `standing-clothesline-01-counter-kick-target` (hypothesis)

- **Evidence:** Actor's hands touch the raised leg (frames 6, 12-14), the clothesline arm passes at the actor's neck height without contact, and the actor's lunging right arm drives into the midsection on frames 26-28 as the target's torso accelerates. No core penetration.
- **Moments reviewed:** frames 0, 12, 18, 22, 25, 28, 34, 46.
- **Mesh check (every update):** 47 updates; contact on 12; torso/head/upper-leg overlap: none.
- **Tolerance:** contacts alone admit 0.9-1.5 m; the clothesline miss needs >= 1.2 m, leaving about 1.2-1.45 m; lateral -0.3..0.0 m.
- **Concern:** Broad band; the catalogued name says kick but the actor's feet stay below 0.3 m, so the impact is read as an arm strike.

### 15415 — `elbow-crush-counter-target` (likely)

- **Evidence:** Actor holds the raised right leg through the takedown (frames 0-60, 15 of 16 sampled), raises and drops the elbow onto the leg (frames 66-84), then both lie apart. Only incidental grounded core contact on frames 89-90 (up to 8 face pairs).
- **Moments reviewed:** frames 0, 16, 30, 44, 58, 72, 78, 90, 108.
- **Mesh check (every update):** 109 updates; contact on 92; torso/head/upper-leg overlap: frames 89, 90 (at most 8 face pairs).
- **Tolerance:** distance 1.1-1.15 m; yaw 180-210 degrees with lateral 0.0..0.3 m.
- **Concern:** Yaw chosen as 190 degrees because it had the least interpenetration on the ridge; 180 also holds 14 of 16 frames.

### 15417 — `pushing-takedown-counter-target` (hypothesis)

- **Evidence:** Actor's hands hold the raised right leg on frames 0-12, push it at 16 and the target falls back and lies away from the actor. Zero core penetration.
- **Moments reviewed:** frames 0, 4, 8, 12, 16, 20, 28, 39.
- **Mesh check (every update):** 40 updates; contact on 17; torso/head/upper-leg overlap: none.
- **Tolerance:** yaw 190-220 degrees; lateral 0.05..0.5 m; distance 0.85-1.35 m.
- **Concern:** Broad region. The shared raised-kick start pose is itself turned about 22 degrees, which is a plausible reason the best yaw is off 180.

### 15421 — `leg-push-takedown-counter-target` (hypothesis)

- **Evidence:** Actor holds the raised right leg on frames 0-16 and drives it upward (17-22); the target falls back away from the actor. Zero core penetration.
- **Moments reviewed:** frames 0, 6, 12, 16, 20, 24, 30, 37.
- **Mesh check (every update):** 38 updates; contact on 21; torso/head/upper-leg overlap: none.
- **Tolerance:** hold alone admits yaw 150-230 degrees and 0.7-1.2 m; requiring the push narrows 180-degree solutions to 0.85-1.05 m at lateral -0.2..0.05 m.
- **Concern:** Broad region.

### 15423 — `manhattan-drop-counter-target` (hypothesis)

- **Evidence:** Kick caught on frames 0-6; the actor works in under the target with the target's arms over its head and shoulders (14-30), drops to a knee with the target's hips on it (30-42), and the target falls away. No core penetration.
- **Moments reviewed:** frames 0, 6, 14, 22, 30, 36, 42, 62.
- **Mesh check (every update):** 63 updates; contact on 40; torso/head/upper-leg overlap: none.
- **Tolerance:** yaw 165-195 degrees; distance 1.3-1.4 m.
- **Concern:** Sustained arm-into-head overlap (up to 172 face pairs at this placement, frames 8-38) at every candidate; the clinch geometry may exceed what static placement can fit with this bulky mesh.

### 15433 — `low-blow-counter-03-target` (likely)

- **Evidence:** The high kick passes over the ducking actor, brushing it (frames 6-14); the actor's low blow lands on the target's pelvis on frames 20-30; the target doubles over and collapses beside the actor. Zero core penetration on all 106 updates.
- **Moments reviewed:** frames 0, 8, 14, 20, 26, 32, 44, 70, 104.
- **Mesh check (every update):** 106 updates; contact on 35; torso/head/upper-leg overlap: none.
- **Tolerance:** distance 0.9-1.0 m; yaw 170-190 degrees; lateral -0.2..0.2 m.
- **Concern:** None significant.

### 15451 — `counter-stunner-target` (likely)

- **Evidence:** Kick caught (0-23), gut kick contact (40), the actor grabs the head (50-54) and drops with the target's jaw on its shoulder (56-68). Zero core penetration on all 103 updates.
- **Moments reviewed:** frames 0, 12, 24, 36, 46, 54, 60, 75, 102.
- **Mesh check (every update):** 103 updates; contact on 43; torso/head/upper-leg overlap: none.
- **Tolerance:** distance 1.0-1.1 m; yaw 170-240 degrees with lateral 0.1..0.4 m.
- **Concern:** Yaw/lateral ridge; distance is tight.

### 15453 — `special-back-grapple-target` (likely)

- **Evidence:** Actor holds the raised right leg (frames 0-10, 11 of 11), spins the target to face away (14-20), then clamps on from behind at the waist (22-29, 8 of 8) ready for linked slot 81. Zero core penetration.
- **Moments reviewed:** frames 0, 6, 10, 14, 18, 22, 26, 29.
- **Mesh check (every update):** 30 updates; contact on 25; torso/head/upper-leg overlap: none.
- **Tolerance:** distance 1.05-1.2 m; yaw 170-200 degrees; lateral -0.1..0.15 m.
- **Concern:** None significant.

### 15455 — `enzuigiri-kick-reversal-target` (likely)

- **Evidence:** Here the actor starts in the raised-kick pose: the target holds the actor's right leg (frames 0-14), the actor leaps and its left foot meets the target's head on frames 20-21, then lands while the target falls. Zero core penetration.
- **Moments reviewed:** frames 0, 8, 14, 17, 20, 26, 40, 56.
- **Mesh check (every update):** 57 updates; contact on 29; torso/head/upper-leg overlap: none.
- **Tolerance:** hold alone admits 0.8-1.2 m; the head kick requires 0.85-1.0 m at lateral 0.05..0.2 m.
- **Concern:** Head-kick contact is three frames.

## Second pass — 2026-10-26

Blender 5.0.1 through Blender MCP (addon 1.8, protocol 14) with the supplied
gameplay footage, as the open follow-up below asked: the parry checked
separately from the Austin Punch that follows it, and the clothesline takedown
together with its hold continuation. The harness above was reused unchanged in
a separate scene holding only 15346/15347, 15020/15021 and 15022/15023. The
acceptance rules and status definitions are those of the first pass. The
footage gives sequences and facing only; no source offsets were recovered, and
the new value carries no `raw`.

### 15347: the parry before Austin Punch

- **Footage:** `counters-1a.mp4`, about 56.8–59.5 s. That stretch is slowed
  about 2.5×: roughly 7.5 distinct images per video second, about 12 updates.
  Rock's punch reaches Austin's raised guard and Austin's arm deflects it. Rock
  turns away and doubles over, and only then does Austin wind up the separate
  Austin Punch. Both face each other throughout.
- **Clips:** the target's right fist is already fully extended (0.73 m ahead,
  1.36 m high) on frame 0, against the actor's raised left forearm. The
  receiver ends doubled over (end code 3, state 51). Austin Punch's first
  sample equals the parry actor's last sample: same hand position and the same
  −44° hip turn. The link is authored to chain.
- **Evidence:** at `[0, 0, 1.1]` m and 180°, the actor's left hand and forearm
  meet the fist on frame 0 and stay on the fist and forearm while sweeping it
  aside through frame 7. There is no contact after frame 7 and zero
  torso/head/upper-leg overlap on all 26 updates. From behind the actor's right
  shoulder (roughly the footage camera), the arm meeting, the wide sweep of the
  actor's left arm and the doubled-over finish follow the video.
- **Tolerance:** distance 1.04–1.22 m at 180°. Below 1.02 m the fist lands on the
  actor's head; beyond 1.26 m it misses the guard on frame 0. The same contact
  holds along a ridge from yaw 130° (lateral about −0.5 m) to 230° (about
  +0.5 m). 180° follows the footage's face-to-face exchange.
- **Second constraint tested:** the actor's right hand appears to reach Rock's
  chest in the footage. In 3D it stays 0.28–0.6 m from the target's torso
  (updates 8–24). That arm goes out to the actor's right side, and the apparent
  reach is a camera overlap. With the engine's real clips, hit radii, counter
  dispatch and strike test, the linked Austin Punch connected at every
  distance tested from 0.8 to 1.8 m. Neither narrows the band.
- **Status:** `hypothesis`: one contact event and a broad yaw/lateral ridge. The
  first pass's strike reading is superseded rather than contradicted, and its
  rejected candidate is kept in `placements.json`. The identical clips
  `strong-attack-b-target` and `strong-attack-a-b-target` are outside this
  scope and were not changed.
- [Contact sheet](strike-counter-placement-review/screenshots/15347_final.jpg);
  the full-clock check is in `verification.json`.

### 15021 with its hold continuation 15023: still unresolved

- **Footage:** `counters-1b.mp4`, about 13.4–16.0 s, real time. Rock lunges in
  with the clothesline and passes alongside Austin. Austin catches the arm and
  turns with him until both face the same way. He then drops to the mat and
  holds the arm in the ground submission.
- **Clips:** the target lunges about 1.05 m forward in its own frame, then falls
  about 0.75 m to its right. The actor turns almost a full circle clockwise
  (hip facing −6° → −341°) while dropping to the mat.
- **Continuation:** part 2 (15022/15023, record 887) continues part 1 exactly.
  The actor's part-2 first sample equals his part-1 last sample minus part-1
  root travel `(0.32, 0, −0.03)` within 0.03 m. The engine's extracted root
  motion therefore keeps him continuous. The target's part-2 first sample is its
  part-1 last sample translated by `(0.70, 0, −1.38)` with unchanged
  orientation. The hold placement is therefore not a free choice. A snap-free
  hand-off needs `P2 = P1 − (0.32, 0, −0.03) − rotate((0.70, 0, −1.38), yaw)`
  at the same yaw, which is `P1 + (0.38, 0, −1.35)` at 180°. With the
  first pass's end-hold fit `[0.05, 0, 0.97]` at 180°, the derived
  `[0.43, 0, −0.38]` holds the target's right arm on all 31 part-2 updates with
  zero core overlap.
- **Part 1 search:** a full 360° search (10°, 0.1 m; 17,784 candidates) found
  11,056 core-free placements, none with the opening arm catch (frames 0–8).
  Every placement with both the catch and the end hold has 26–48 core face pairs
  on 10–27 updates. The best compromise, `[−0.1, 0, 0.8]` at 180°, overlaps
  during the lunge (updates 0–8) and where the arm is clamped against the
  actor's chest (27–32), up to 36 core face pairs.
- **Outcome:** unresolved under the review's no-core-penetration rule. 15023
  stays unplaced with it, because its placement follows from 15021's. Placing
  both needs either source data or an approved rule that accepts this
  interpenetration for multi-part counters.

## Approved compromise — 2026-10-26

After the second pass, the user explicitly chose: “Accept the reviewed placement
and its derived hold placement.” This authorizes this pair's recorded
compromise, without a general fallback for other missing placements.

- **15021:** `[-0.1, 0, 0.8]` m at 180°, `hypothesis`. This preserves the
  opening arm catch and end hold, accepting the previously measured overlap
  on updates 0–8 and 27–32 (up to 36 core face pairs).
- **15023:** `[0.28, 0, -0.55]` m at 180°, `hypothesis`, derived by
  `P2 = P1 + (0.38, 0, -1.35)`. No independent hold fit is introduced.

The catalog adds only these two placement blocks (no `raw`). The approval and
derivation are recorded in `placements.json`; the existing application script
reproduces both. Production still requires catalog placement. The old clean
hold check used a different P1, so it is not evidence of penetration-free mesh
playback at this new P2. No new Blender overlap check or skinned browser review
was performed for this approval.

## Blender handoff check — 2026-10-27

Blender 5.0.1 (MCP addon 1.8, protocol 14) in its own scene,
**VPG Counter Handoff Check**, built by `scripts/handoff_check.py`. Both parts
sit in the engine's world frame: 15020/15021 at P1, then the hold 15022/15023
on a base at the actor's body after part 1 (pelvis travel `(0.32, 0, −0.03)` m,
end turn 0) with 15023 at P2. Five pelvis positions match the engine decoder
exactly. Results are in `handoff_check.json`; `verification.json` gains rows for
15021 and 15023 in its existing format.

| Clip at placement | Updates | Max core face pairs | Core updates | Notes |
| --- | --- | --- | --- | --- |
| 15021 at P1 `[-0.1, 0, 0.8]` | 35 | 36 | 0–8, 27–32 | Reproduces the second pass's measurement |
| 15023 at P2 `[0.28, 0, -0.55]` | 30 (loop) | 23 | all 30 | Actor upper body/pelvis into target upper body; actor hands never touch the target's arm |

- **Hold:** at P2 the hold continues part 1's late arm-clamp overlap for as
  long as the submission loops, and the arm grip seen in the footage never
  shows. The second pass's end-hold value P2′ `[0.43, 0, -0.38]` is core-free
  with the grip on all 30 updates, but it is `(0.15, 0, 0.17)` m from P2, the
  same offset as between the end-hold P1 fit and the approved P1. Using it would
  pop the receiver's root 22.7 cm at the handoff. Of 169 offsets within
  ±0.30 m, 76 are core-free; the nearest is 7 cm away without the grip, and the
  nearest with the grip on every update is 18 cm away.
- **Seam:** the processed-but-unshown part-1 frame 34 differs from hold frame 0
  by up to 8.32 cm of mesh (actor right foot) and 3.82 cm (target left foot),
  slightly more than the joint figures below. What the player sees is frame 33
  then hold frame 0: a 19.9 cm actor step after a 14.1 cm one, settling to
  3 cm per update in the hold. The hold's own loop wrap jumps 8.65 cm (actor
  head) every 30 updates.
- **Decision:** the user chose “Keep as approved.” The seamless handoff stays;
  the continuous hold overlap and missing grip are a known limitation of the
  15021 compromise, recorded on 15023 in `placements.json`. No catalog value
  changed.

Sheets: [15021_final](strike-counter-placement-review/screenshots/15021_final.jpg),
[15023_final](strike-counter-placement-review/screenshots/15023_final.jpg),
[handoff ticks and overlay](strike-counter-placement-review/screenshots/15021-15023_handoff.jpg)
and [hold at P2 versus P2′](strike-counter-placement-review/screenshots/15023_p2_compare.jpg).
The check scene was left in the open, unsaved Blender session and is
reproducible from the script.

## Review artefacts

All under [`strike-counter-placement-review/`](strike-counter-placement-review/):

| Path | Contents |
| --- | --- |
| `placements.json` | Decisions, evidence, tolerance bands and rejected candidates, including the 15021 `second_pass`, later approval and derived 15023; the single input for the catalog edit and the renders, and authoritative where the `.blend` differs |
| `verification.json` | Mesh-overlap results for every gameplay update at each final placement (21 entries; 15021 and 15023 added by the 2026-10-27 handoff check) |
| `handoff_check.json` | 2026-10-27 handoff check: per-update overlap for 15021/15023, seam mesh jumps and the 15023 P2 offset search |
| `strike-counter-placement-review.blend` | The 2026-10-23 review scene: 20 pair collections, `T<file>_placement` empties at their final values (identity for the two then unresolved) and decisions as custom properties. All collections sit at the origin; show one at a time. Not updated by the second pass, so 15347 still shows identity there. |
| `screenshots/<file>_final.jpg` | Contact sheets: side, front three-quarter and top views at each reviewed moment (blue actor, red target) |
| `screenshots/<file>_rejected<n>.jpg` | The candidates rejected by the first pass for 15021 and 15347 |
| `screenshots/15021-15023_handoff.jpg`, `15023_p2_compare.jpg` | Handoff ticks with a seam overlay, and the hold at P2 versus the end-hold P2′ (same camera) |
| `scripts/pairs.py`, `fit.py`, `search.py`, `timeline.py`, `constrained.py`, `contact.py`, `firstpass.py` | Read-only GLB decoding (as `clips.ts`), joint-contact fits and capsule searches used for first passes |
| `scripts/blender_review.py` | Blender harness: build the scene, mesh-overlap search, full-clock verification and evidence rendering |
| `scripts/contact_sheets.py` | Combines rendered frames into the sheets |
| `scripts/handoff_check.py`, `handoff_sheet.py` | The 2026-10-27 handoff check in Blender (reuses `blender_review.py`), and its two sheets |
| `scripts/apply_placements.py` | Writes `repair` decisions onto their target entries only, preserving catalog formatting; entries already placed must match their decision exactly and are left alone |

The capsule model in `search.py` underestimates the bulky mesh, so final
decisions rest on the Blender mesh checks only.

## Validation

**Original review checkpoint (2026-10-23):**

- `npm test`: 191 passed in 20 files, including schema validation of
  `animations.json` against the unchanged `animations.schema.json`.
- `npm run typecheck`: passed.
- [`tests/combat/strikeClips.test.ts`](../../tests/combat/strikeClips.test.ts)
  no longer expects 60 missing assignments. It now requires exactly
  {15021, 15347} missing (21 assignments) and 18 placed receivers. Each placed
  receiver must have finite values, an allowed status, no `raw`, a normalised
  pure-`+Y` quaternion that agrees with `yaw_degrees`, zero vertical offset, a
  plausible distance, and metre-to-game-unit conversion through
  `clipDefinition`.
- That review's catalog diff added 270 lines (18 `placement` blocks) and changed
  no other line.

**Second pass (2026-10-26):** the catalog diff adds one 15-line `placement`
block (15347) and changes no other line. `strikeClips.test.ts` now requires
exactly {15021} missing (17 assignments) and 19 placed receivers, under the
same per-entry checks. Two new real-clip cases cover the parry and the
clothesline counter. With the production-style catalog lookup, counter 180
places 15347 1.1 m ahead, turned to face Austin. It plays 15346/15347, hands
off to 35/51 with Austin's slot 188 (file 15198) and lands that punch. Counter
191 still throws for 15021 without creating an engagement. `npm test`: **427
passed across 34 files**. Typecheck and the production build pass.
Interactive in-game skinned alignment remains unvalidated.

**Handoff check (2026-10-27):** after the approval, counter 191 plays
15020/15021 into hold 15022/15023 with real clips at yaws 0/90/180/275. The
split is not pose-continuous in the source clips, so the test now checks the
authored jump exactly instead of a blanket tolerance
([decision log §22](../combat/IMPLEMENTATION-DECISIONS.md#22-counter-handoff-validation--2026-10-27)):

| Member | Max joint jump | Root | Authored pose change | Placement effect |
| --- | --- | --- | --- | --- |
| Actor 15020 → 15022 | 7.17 cm (right foot) | `(2, −1, −3)` units | up to 5.44 cm | none; the body is not re-placed |
| Receiver 15021 → 15023 | 2.94 cm (left foot) | 0.00 horizontal, −2 vertical | up to 3.05 cm | P2 continues the root exactly |

This confirms the 15023 derivation numerically. The mesh-overlap result is the
separate [Blender handoff check](#blender-handoff-check--2026-10-27). `npm test`:
**431 passed across 34 files**; typecheck and the production build pass.

## Open follow-up

**Gameplay evidence supplied 2026-10-24; implementation resumed 2026-10-25.**
`/home/chris/Videos/counters-1a.mp4` shows Austin deflecting Rock's weak arm
strike and then automatically performing Austin Punch. The user confirms no
additional input, continued facing toward each other and no obvious snapping.
The data joins this to counter 180 (15346/15347) → Austin's own slot 188.
`/home/chris/Videos/counters-1b.mp4` shows the standing-clothesline counter
catching the arm and taking Rock into a ground submission, consistent with
15020/15021 and continuation 15022/15023. The Blender review should therefore
check the parry separately from the subsequent punch, and the takedown together
with its hold continuation. These observations do not supply numerical offsets
or prove a static transform is impossible. The original rejected fits above
remain the review's findings, not a newly approved dynamic-placement rule.

The engine now dispatches the automatic strike and plays the available hold
continuation through the mat module. Production placement checks remain
strict: CombatSandbox reads catalog placement only, with no fallback.

The [second pass](#second-pass--2026-10-26) did this review on 2026-10-26.
The parry read cleanly and 15347 received a `hypothesis` placement, so counter
180 now plays with real clips into the automatic Austin Punch. The clothesline
takedown has no core-free static fit preserving its catch and hold. The later
[approval](#approved-compromise--2026-10-26) accepts the recorded overlap;
the continuation's placement is fully determined by part 1's.

The supplied videos are outside the repository at the paths above. Both were
available and reviewed on 2026-10-26; a future session must check they are
still there. No running Blender session is assumed. The JSON evidence, contact
sheets and scripts in this folder are the portable review artifacts; the
`.blend` reflects the first pass only. Milestone 8 now supplies hold playback,
wrench damage and escape/tap-out checks; missing crawl/release selectors and
director integration still prevent a complete production flow.

- Re-check the approved 15021 compromise and derived 15023 in the in-engine
  paired player when skinned rendering exists, retaining the recorded overlap
  and the hold's continuous overlap/missing grip as known limitations rather
  than treating the placement as source data. If source placement turns up,
  revisit the trade-off measured in the
  [Blender handoff check](#blender-handoff-check--2026-10-27).
- 15347 is a single-contact `hypothesis` on a broad yaw ridge; re-check it in
  the in-engine paired player once skinned rendering exists.
- `hypothesis` entries should be re-checked in the in-engine paired player once
  skinned rendering exists, especially 15229/15232 (ridge and arm/head
  overlap), 15255 (trip versus toe-hold) and 15423 (clinch overlap).
- `tumbling-body-press-counter-target` shares samples with 15229/15232 but is
  outside this scope and was not changed.
