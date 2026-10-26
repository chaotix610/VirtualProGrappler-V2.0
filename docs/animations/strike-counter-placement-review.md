# Strike-counter placement review

Current status checked **2026-10-26**: the 18 visually inferred placements and
two missing entries below are unchanged. Milestone 4 still needs placement
15021/15347; milestone 5's grapple/timer core and milestone 8's mat core now
exist with required source hooks. See the [project handoff](../HANDOFF.md) for
current implementation, validation and the next review tasks. The original
Blender methods/evidence below describe the **2026-10-23 review**, not a new
placement decision.

Reviewed **2026-10-23** with Blender 5.0.1 through Blender MCP (addon 1.8,
protocol 14). This review covers the 20 receiver ("target") files used by the
60 strike-counter assignments of the first four roster profiles: The Rock,
Steve Austin, Undertaker and Kane.

**Outcome:** 18 target entries in
[`animations.json`](../../data/animations/animations.json) received
`placement` (39 assignments; 8 `likely`, 10 `hypothesis`). Files **15021** and
**15347** (21 assignments) stay without placement. That review changed no HFSM
behaviour, combat rules, input, timing, pairings or root-motion extraction;
subsequent engine work is recorded in the follow-up and handoff. Milestone 4
is not declared complete.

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
| 15021 | `standing-clothesline-01-strong-strike-counter-part-1-target` | — | — | — | unresolved | [rejected 0](strike-counter-placement-review/screenshots/15021_rejected0.jpg), [rejected 1](strike-counter-placement-review/screenshots/15021_rejected1.jpg), [rejected 2](strike-counter-placement-review/screenshots/15021_rejected2.jpg) |
| 15032 | `throat-thrust-01-counter-target` | [0, 0, 1.4] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15032_final.jpg) |
| 15048 | `spinning-back-kick-04-counter-target` | [0, 0, 1.45] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15048_final.jpg) |
| 15108 | `mongolian-chop-strong-strike-counter-target` | [0, 0, 0.8] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15108_final.jpg) |
| 15122 | `roundhouse-middle-kick-01-counter-part-1-target` | [0, 0, 1.2] | 180 | [0, 1, 0, 0] | likely | [sheet](strike-counter-placement-review/screenshots/15122_final.jpg) |
| 15229 | `diving-spinning-lariat-counter-target` | [0.05, 0, 1.35] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15229_final.jpg) |
| 15232 | `diving-shoulder-block-counter-target` | [0.05, 0, 1.35] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15232_final.jpg) |
| 15255 | `shoulder-block-running-strike-counter-target` | [0.2, 0, 1.25] | 180 | [0, 1, 0, 0] | hypothesis | [sheet](strike-counter-placement-review/screenshots/15255_final.jpg) |
| 15347 | `strong-attack-d-pad-b-target` | — | — | — | unresolved | [rejected 0](strike-counter-placement-review/screenshots/15347_rejected0.jpg) |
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

### 15021 — `standing-clothesline-01-strong-strike-counter-part-1-target` (unresolved, placement left absent)

- **Moments reviewed:** frames 0, 5, 10, 14, 18, 22, 27, 35.
- **Rejected** `[0.05, 0, 0.97]` m at 180°: End arm hold reads well (frames 22-35) but torso/head interpenetrate on frames 2-22 (up to 87 core face pairs).
- **Rejected** `[-0.35, 0, 0.5]` m at 180°: Only penetration-free family near 180 degrees; limbs overlap through frames 0-6 and the late reach (19-21) never becomes the sustained hold the actor's end pose implies.
- **Rejected** `[-0.3, 0, -0.4]` m at 75°: Best hold score in a full 360-degree search, but the clothesline arrives from the side/behind and frame 0 visibly overlaps.
- **Exact uncertainty:** No static transform satisfies both the opening clothesline exchange and the closing arm hold. Part-1 segment; the hold may continue into part 2. Needs the source placement or a reviewed multi-part rule.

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

### 15347 — `strong-attack-d-pad-b-target` (unresolved, placement left absent)

- **Moments reviewed:** frames 0, 4, 7, 9, 12, 16, 20, 26.
- **Rejected** `[0.65, 0, 0.5]` m at 180°: Only placements where the actor's sweeping left hand meets the target's head on frames 6-9; the target stands beside the actor facing about 50 degrees away, and the contacts are arm-into-head, fingers-into-pelvis and hand-into-arm rather than a strike.
- **Exact uncertainty:** The target's head is driven sideways on frames 7-12 at the actor's hand height, but no placement where that happens has the target facing within 39 degrees of the actor (full 360-degree search). Pairing and roles are as catalogued; the interaction does not resolve to one static transform.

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

## Review artefacts

All under [`strike-counter-placement-review/`](strike-counter-placement-review/):

| Path | Contents |
| --- | --- |
| `placements.json` | Decisions, evidence, tolerance bands and rejected candidates; the single input for the catalog edit and the renders |
| `verification.json` | Mesh-overlap results for every gameplay update at each final placement |
| `strike-counter-placement-review.blend` | The review scene: 20 pair collections, `T<file>_placement` empties at their final values (identity for the two unresolved) and decisions as custom properties. All collections sit at the origin; show one at a time. |
| `screenshots/<file>_final.jpg` | Contact sheets: side, front three-quarter and top views at each reviewed moment (blue actor, red target) |
| `screenshots/<file>_rejected<n>.jpg` | The rejected candidates for 15021 and 15347 |
| `scripts/pairs.py`, `fit.py`, `search.py`, `timeline.py`, `constrained.py`, `contact.py`, `firstpass.py` | Read-only GLB decoding (as `clips.ts`), joint-contact fits and capsule searches used for first passes |
| `scripts/blender_review.py` | Blender harness: build the scene, mesh-overlap search, full-clock verification and evidence rendering |
| `scripts/contact_sheets.py` | Combines rendered frames into the sheets |
| `scripts/apply_placements.py` | Writes `repair` decisions onto their target entries only, preserving catalog formatting |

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

**Latest baseline (2026-10-26):** `npm test` reports **367 passed across 30
files**. Typecheck, build and sandbox SSR pass. The placement expectations above remain in
`strikeClips.test.ts`. No new Blender fit or interactive in-game skinned
alignment validation was performed during the documentation pass.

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
continuation through the mat module. Its tests use explicitly labeled fixture
alignment. Production placement checks for these two missing entries remain
strict; their metadata and the
18 visually inferred entries are unchanged.

The supplied videos are outside the repository at the paths above. A future
session must check that they are available (both files existed on 2026-10-26;
they were not re-reviewed in this documentation pass). No running Blender session is
assumed. The `.blend`, JSON evidence, contact sheets and scripts in this folder
are the portable review artifacts. Milestone 8 now supplies hold playback,
wrench damage and escape/tap-out checks; missing crawl/release selectors and
director integration still prevent a complete production flow. This does not
resolve the two missing counter placements.

- 15021 and 15347 need the original placement data, or a reviewed rule for
  multi-part and sidestep counters. They must not get a guessed offset.
- `hypothesis` entries should be re-checked in the in-engine paired player once
  skinned rendering exists, especially 15229/15232 (ridge and arm/head
  overlap), 15255 (trip versus toe-hold) and 15423 (clinch overlap).
- `tumbling-body-press-counter-target` shares samples with 15229/15232 but is
  outside this scope and was not changed.
