# Running-grapple promotion packet

Phase A1 evidence for promoting the remaining running grapples (slots `104` / `105`, `3 → 80 → 85/86`) and for a
CPU opt-in. It checks the 13 `hypothesis` `-1A` families and the gated Two-Handed Facebuster on the skinned
character meshes, not on the clip skeleton alone.

- **Date and base.** 2026-12-19, `main` `ea2b5bca`.
- **Tools.** Headless Blender 5.0.1 CLI, with no MCP socket.
- **Decisions.** [RUNNING-GRAPPLE-PROMOTION-SPEC.md](../combat/RUNNING-GRAPPLE-PROMOTION-SPEC.md) (`RGP-D1..RGP-D13`).
- **Builds on.**
  - [running-grapple-packet.md](running-grapple-packet.md): joint-level line fits, RG-D6 placements, start records and
    timing.
  - [RUNNING-GRAPPLE-SPEC.md](../combat/RUNNING-GRAPPLE-SPEC.md): `RG-D1..RG-D11`, integrated in §55.
- **Data.** [analysis.json](running-grapple-promotion-packet/analysis.json) holds every number below. Its
  `proposed_data` uses only schema fields (`translation_m`, `yaw_degrees`, `rotation_xyzw`, `status`) and no `raw`.
- **Sheets.** [screenshots/](running-grapple-promotion-packet/screenshots/): 20 contact sheets of the posed meshes.
- **Scripts.** [scripts/](running-grapple-promotion-packet/scripts/). Reproduce with
  `bash docs/animations/running-grapple-promotion-packet/scripts/run_all.sh` from the repository root.

Tags: [Data] read from repository data or code; [Measured] computed here; [Design] a VPG choice.

## 1. Findings

1. **Five of the thirteen families are clean on the meshes and become `likely`** [Measured]. Each needs at most a
   small placement change:

   | Family | Placement change (x, d) | Owners |
   | --- | --- | --- |
   | Bulldog (105) | (+0.30, 0.66) → (+0.34, 0.62) | 15 |
   | Neck Breaker (104) | (+0.30, 0.88) → (+0.34, 0.84) | 5 |
   | Head Scissor Takedown 01 (104) | (0, 0.96) → (+0.04, 0.96) | 4 |
   | Monkey Flip (104) | (0, 0.82) → (0, 0.74) | 3 |
   | Rock Spinning DDT (104) | (−0.34, 0.58) → (−0.30, 0.54) | none (reference) |

   After promotion, 21 of the 23 playable movesets have a `likely` slot 104 and all 23 have a `likely` slot 105. The
   two exceptions are Al Snow (Head Scissor Takedown 02) and Essa Rios (Jump Swinging DDT).
2. **Eight families stay `hypothesis`** [Measured]:
   - Head Scissor Takedown 02, Jump Swinging DDT, Hurracanrana, Sambo Suplex, T-Bone Suplex and Half Nelson Suplex:
     the bodies pass through each other beyond the approved envelope, even at the best small refinement.
   - Running DDT 01 and 02: the front facelock never holds. The bodies separate long before the receiver lands.
3. **The RG-D6 yaw is right for every family** [Measured]. The opposite facing (yaw + 180) often scores lower
   because a body turned away avoids frontal overlap. It is never the move: the Rock Spinning DDT at yaw 0 lands side
   by side, head to feet, not head-first beside the actor (§8).
4. **Connect under the 50 cm RG-D4 bound** [Measured]:
   - For every promoted family, every body-contact distance D = 62–95 cm whose grab passes also passes the entry.
   - The Bulldog's start clip (16754) grabs only up to D = 88 cm, so a contact at 89–95 cm is a clean whiff, not a
     snap.
   - The Two-Handed Facebuster's RG-D6 placement fails the entry at D = 93–95 cm (52.2 cm snap). A d of 0.46 fixes
     it.
5. **Three lying `-1A` actors join `ACTOR_LYING_FILES`** [Measured]:
   - 16690, Head Scissor Takedown 01: code 38 → 12895, 8.6 cm seam.
   - 16715, Monkey Flip: code 20 → 12877, 0.9 cm.
   - 16750, Rock Spinning DDT: code 20 → 12877, 0.7 cm.

   Over the 3-tick DEV-06 blend these spread 1.43 cm or less per sample. 16720 and 16740 (the Running DDTs) stay out
   with their families.
6. **The Two-Handed Facebuster's end code 13 is an ordinary back-to-stance ending** [Measured]:
   - All 62 code-13 files (106 timing rows) end 9.8–10.4 cm from stance 12519. Among them are strikes,
     front grapples and taunts that VPG plays today through `endState(13) = 48`. 16770's 10.2 cm is typical.
   - None of the 62 ends nearer the kneel rise 12157; 16770 is 22.1 cm from it.
   - The RG-D7 gate can go (RGP-D9).
7. **The CPU press window is narrow and aim-sensitive** [Measured, from a model]:
   - At |aim error| ≤ 1°, a static standing target connects from attempt-start pelvis gaps of 162–268 cm for the
     Swinging Neck Breaker (the 11904 attempt) and 60–218 cm for the Bulldog (16754).
   - At ±2°, the Swinging Neck Breaker needs ≥ 202–220 cm.
   - In the 110 M10-08 replays, 38 of the 128 CPU voluntary-run segments offer one press update. All are slot 104
     and all are the 201 cm opening run.
   - At the proposed 250 / 400 / 550‰, that is about 16 CPU attempts in total. The M10-08 digest changes, so it must
     be re-baselined (§10).

## 2. Method

### 2.1 Bodies

- **Meshes.** `steve_austin.glb` and `aki_man.glb`, posed with Form L skinning
  ([skinned-renderer-rig-packet.md §4.3](../characters/skinned-renderer-rig-packet.md); rigid, one joint per vertex).
- **Model orders.** Every family is measured in both: Austin actor with AKI receiver, and the reverse.
- **Pose check.** The posed joints equal the clip P to 0.2 µm.
- **Attempt frame.** The `-1A` actor's clip sits at the origin. The receiver's clip is placed by `translation_m` and
  `yaw_degrees`, as the catalog places it.

### 2.2 Inside tests

The model meshes are open and non-manifold, so a point-in-mesh test is undefined.

- **Hulls.** Each joint's part gets a convex hull, built in Blender with `bmesh.ops.convex_hull` (`blender_promo.py
  hulls`): 612 faces for Austin and 558 for AKI. The hull moves rigidly with its joint.
- **Depth.** The depth of a surface sample inside another body is its distance to the nearest hull plane.
- **Samples.** 11.6k (Austin) and 11.1k (AKI) barycentric surface samples (3 cm spacing).
- **Pair classes.** core–core (head or torso into head or torso), limb–core and limb–limb.
- **Cross-check.** §9 checks the hull measure against Blender's triangle BVH on the real meshes.

### 2.3 Per-sample measures

| Measure | Definition |
| --- | --- |
| clip excess | the sum over the three pair classes of max(0, depth − allowance). Allowances: 4 cm core–core; 8 cm limb–core and limb–limb (about half an upper arm or thigh). A grapple needs contact, and low-poly hulls cannot avoid some. |
| grip | mean limb gap (arms, hands, legs, feet to the receiver) over the first 40% of the samples |
| intended contact | the gap between the move's contact parts, within 3 cm counting as held (table below) |
| key samples | connect (0); peak contact (most attacker samples within 1 cm of the receiver before impact); impact (first sample with the receiver's pelvis within 8 cm of its final height); end |

Contact parts by family:

| Contact | Families | Parts |
| --- | --- | --- |
| headlock | Bulldog, Neck Breaker, Jump Swinging DDT, the DDTs, Two-Handed Facebuster and the calibration headlocks | arm or hand on head or neck |
| leg wrap | the head scissors and Hurracanrana | both legs on the neck or shoulders |
| feet on body | Monkey Flip | foot or leg on the torso |
| body wrap | Sambo Suplex, T-Bone Suplex, Release German Suplex | arms around the torso |
| half nelson | Half Nelson Suplex | arm on the torso or head |

### 2.4 Placement search

- **Grid** (`grid.py`):
  - Same facing: Δx ∈ {−8 … +8} cm and Δd ∈ {−40 … +40} cm, both in 4 cm steps around RG-D6 (105 placements).
  - Opposite facing: 129 placements.
  - Every third sample, both model orders.
- **Score.** Mean clip excess plus grip, taken from the worse model order.
- **Refinement.** The best placement in the small box |Δx| ≤ 4 cm, |Δd| ≤ 12 cm, adopted only when it lowers the
  score by at least 0.5 cm.
  - Larger moves are not refinements: a far optimum means the bodies only stop clipping by giving up the hold.
  - The best d over the full ±40 cm line is reported as a diagnostic.
- **Connect repair.** If the chosen placement does not connect cleanly over D = 62–95 cm, take the best small-box
  placement that does, provided it scores no worse than RG-D6.
- **Detail.** The chosen placement and RG-D6 are then measured on every sample (`promote.py`).

### 2.5 Connect, press and endings

Joint-level, and the same tests the engine runs.

- **Connect** (`contact.py`):
  - The grab is `frontLockup.ts grabContacts`, via the running-grapple packet's `measure.grab_contact`.
  - The entry is `standingPairEntry` with the RG-D4 50 cm horizontal and 15 cm vertical bound.
  - The first window sample whose grab passes decides, because `connectRunning` sets `contacted` before the
    preflight.
  - The target is stance 12519 on the heading line, D cm ahead at the window's first sample.
- **Press envelope.** A static target at pelvis gap P and aim error θ when the attempt starts. The start clip's root
  motion carries the runner, and body collision pushes the pelvises 62 cm apart.
- **Endings** (`endings.py`). The last sample against the next pose at the engine end turn, pelvises aligned, as a
  joint mean and as a vertex mean and maximum on each mesh.

### 2.6 Rendering

- **Renderer.** Blender Workbench (`blender_promo.py render`), one orthographic close-up camera per tile.
- **Colours.** Orange is the `-1A` actor; blue is the receiver.
- **Markers.** A red box marks the deepest point beyond the allowance at that sample. It is often hidden inside a body,
  so captions give its depth.
- **Assembly.** Sheets are built by the running-grapple packet's `build_sheet.py` and stored as 64-colour PNGs.
- **Review.** Every sheet was read for the verdicts (§5).

## 3. Verdict rule

The rule is [Design] (`RGP-D1`). Every check is taken at the proposed placement, on every sample, in the worse model
order. Thresholds come from the seven approved `likely` `-1A` families at their RG-D6 placements:

| Family | Clip mean | Clip p90 | Clip max | Grip | Intended share / run |
| --- | --- | --- | --- | --- | --- |
| Swinging Neck Breaker | 0.03 | 0.12 | 0.29 | 0.69 | 0.917 / 22 |
| Face Crusher 01 | 0.03 | 0.13 | 0.42 | 0.00 | 0.913 / 21 |
| Release German Suplex | **4.70** | **13.05** | 13.37 | 0.28 | **0.528** / 19 |
| Chin Breaker | 1.22 | 5.49 | 7.74 | 0.57 | 0.595 / 16 |
| Chokeslam | 2.39 | 6.57 | 22.06 | 0.06 | 0.840 / 42 |
| Face Crusher 02 | 0.03 | 0.04 | 0.42 | 0.00 | 0.909 / 19 |
| Two-Handed Facebuster | 0.70 | 1.21 | 10.64 | **1.17** | 0.727 / 16 |

All lengths are in cm; the run is in samples.

| Check | Passes when |
| --- | --- |
| **V1 clip** | clip mean ≤ 4.70, clip p90 ≤ 13.05 and grip ≤ 1.17 cm. This is the worst of the approved families: no worse than what already ships. |
| **V2 intended contact** | held on ≥ 50% of the samples before impact, or unbroken for ≥ 8 samples (4 updates, longer than the 3-tick render blend). The run clause covers moves whose hold is mid-clip (the head scissors). |
| **V3 connect** | over D = 62–95 cm, every grab also passes the 50 cm entry |
| **V4 ending** | actor end code 1, 2, 13 (RGP-D9) or lying 20/38 (RGP-D8) |
| **V5 visual** | the contact sheet shows the hold at the peak and the landing, with no body passing through the other |

The verdict is `likely` when V1–V5 all pass and `hypothesis` otherwise.

## 4. Results

Placements are given as (x, d) in metres. Metrics are clip mean / p90 / grip in cm, then the intended-contact share
and run. Connect is checked over D = 62–95 cm at the proposed placement.

| Family (master, slot, owners) | RG-D6 | Proposed | Connect 62–95 | Failed checks | Verdict |
| --- | --- | --- | --- | --- | --- |
| Bulldog (3660, 105, 15) | (+0.30, 0.66) 3.82/6.60/1.00, 0.79/30 | (+0.34, 0.62) 2.54/5.94/0.44, 0.87/33 | clean, grab to 88 | — | **likely** |
| Neck Breaker (3590, 104, 5) | (+0.30, 0.88) 1.16/5.53/0.45, 0.20/3 | (+0.34, 0.84) 0.90/5.13/0.22, 0.55/5 | clean | — | **likely** |
| Head Scissor Takedown 01 (3540, 104, 4) | (0, 0.96) 3.14/12.46/0.50, 0.44/16 | (+0.04, 0.96) 2.76/12.29/0.64, 0.42/12 | clean | — | **likely** |
| Monkey Flip (3580, 104, 3) | (0, 0.82) 2.26/8.92/0.00, 0.47/16 | (0, 0.74) 1.08/3.58/0.00, 0.50/17 | clean | — | **likely** |
| Head Scissor Takedown 02 (3550, 104, 1) | (0, 1.00) 9.50/20.61/0.33 | (+0.04, 1.08)* 5.95/14.40/0.71 | clean* | V1, V5 | hypothesis |
| Jump Swinging DDT (3570, 104, 1) | (0, 0.86) 4.83/15.84/0.91 | (+0.04, 0.98) 3.58/13.22/0.45 | clean | V1, V5 | hypothesis |
| Hurracanrana (3560, 104, 0) | (0, 0.70) 4.95/13.64/0.00 | (0, 0.82) 4.29/14.98/0.09 | clean | V1, V5 | hypothesis |
| Rock Spinning DDT (3600, 104, 0) | (−0.34, 0.58) 1.15/3.59/0.00, 0.67/25 | (−0.30, 0.54) 0.23/1.05/0.00, 0.80/26 | clean | — | **likely** |
| Running DDT 01 (3610, 104, 0) | (0, 0.56) 3.16/10.63/0.00, 0.09/3 | unchanged | clean | V2, V5 | hypothesis |
| Running DDT 02 (3620, 104, 0) | (0, 0.64) 5.24/14.23/0.00, 0.28/5 | (+0.04, 0.52) 2.31/6.93/0.00, 0.13/4 | clean | V2, V5 | hypothesis |
| Sambo Suplex (3630, 104, 0) | (0, 1.06) 7.17/20.02/0.50 | (−0.04, 1.10)* 5.42/17.49/0.70 | clean* | V1, V5 | hypothesis |
| T-Bone Suplex (3650, 104, 0) | (0, 0.78) 5.05/18.04/0.03 | (−0.04, 0.66) 3.59/14.17/0.00 | clean | V1, V5 | hypothesis |
| Half Nelson Suplex (3690, 105, 0) | (0, 0.78) 5.93/13.25/0.31 | (−0.04, 0.90) 2.15/8.94/2.04 | clean | V1 (grip), V5 | hypothesis |
| Two-Handed Facebuster (3710, 105, 0) | (0, 0.42) 0.70/1.21/1.17, 0.73/16; fails at 93–95 | (−0.04, 0.46)* 0.44/1.44/1.66 | clean* | V3 at RG-D6; V1 grip at the repair | `likely` (approved; RGP-D9) |

\* Connect repair: the score-best small-box placement failed the 62 cm (Head Scissor Takedown 02, Sambo) or 93–95 cm
(Two-Handed Facebuster) entry.

Families left `hypothesis` keep their RG-D6 rows. Their small-box placements are evidence only and are not proposed.

### Full-range diagnostic

The best d on the heading line over ±40 cm:

- **Small-box optimum is also the line optimum:** Monkey Flip (−8 cm) and Rock Spinning DDT (−4 cm).
- **Far optima:**

  | Family | Δd | Score at the far optimum | Score at RG-D6 |
  | --- | --- | --- | --- |
  | Head Scissor Takedown 02 | −40 | 2.81 | 10.21 |
  | Jump Swinging DDT | −36 | 2.76 | 5.35 |
  | Hurracanrana | +36 | 2.50 | 4.78 |
  | Sambo | −40 | 3.81 | 7.95 |
  | T-Bone | −40 | 2.66 | 4.98 |

  Each far optimum is the receiver moved out of the actor's hold, with the clip spent elsewhere. None is a placement
  that keeps the move, and V2 or the sheets reject them.

## 5. Per-family reading of the sheets

| Sheet | Reading |
| --- | --- |
| [family_3660.png](running-grapple-promotion-packet/screenshots/family_3660.png) | **Bulldog.** From behind, the actor's arm wraps the receiver's head (s17) and both drop face-first (s38). The refinement lowers the clip mean from 3.82 to 2.54 cm and the grip from 1.0 to 0.44 cm. |
| [family_3590.png](running-grapple-promotion-packet/screenshots/family_3590.png) | **Neck Breaker.** The arm hooks the neck (s12) and the receiver rotates over beside the actor (s20). At RG-D6 the hand is off the head for most of the move (intended share 0.20); the refinement brings it to 0.55. |
| [family_3540.png](running-grapple-promotion-packet/screenshots/family_3540.png), [sequence_3540.png](running-grapple-promotion-packet/screenshots/sequence_3540.png) | **Head Scissor Takedown 01.** The actor climbs onto the shoulders (s13), hangs inverted with the legs around the head (s19–s32, gap 0) and flips the receiver (s39). The inverted actor's torso dips 12.4 cm beyond the allowance into the receiver's chest at s32–s34, about as deep as the approved Release German (13.37 cm maximum). |
| [family_3580.png](running-grapple-promotion-packet/screenshots/family_3580.png), [sequence_3580.png](running-grapple-promotion-packet/screenshots/sequence_3580.png) | **Monkey Flip.** The feet plant on the torso (s8) and the receiver is thrown over. Both land apart, as a monkey flip does. |
| [family_3600.png](running-grapple-promotion-packet/screenshots/family_3600.png) | **Rock Spinning DDT.** The arm is around the neck through the spin (s9) and the head is driven down beside the actor's head (s45). |
| [family_3550.png](running-grapple-promotion-packet/screenshots/family_3550.png) | **Head Scissor Takedown 02.** The inverted receiver sinks 5–9 cm beyond the allowance into the actor (s42–s45). |
| [family_3570.png](running-grapple-promotion-packet/screenshots/family_3570.png), [sequence_3570.png](running-grapple-promotion-packet/screenshots/sequence_3570.png) | **Jump Swinging DDT.** The swing reads (headlock held s8–s55), but the receiver's head passes through the actor's torso while the actor wraps the shoulders (s24–s31). V1 misses by 0.17 cm at p90. |
| [family_3560.png](running-grapple-promotion-packet/screenshots/family_3560.png) | **Hurracanrana.** The receiver's torso sinks into the actor's hips while both are inverted (s28). |
| [family_3610.png](running-grapple-promotion-packet/screenshots/family_3610.png), [family_3620.png](running-grapple-promotion-packet/screenshots/family_3620.png) | **Running DDT 01 / 02.** The receiver's head is inside the actor's chest at the catch (s2, s6). The bodies then separate long before the receiver lands (impact s32–s35). These start-less reference clips may need a placement or start the line fit cannot see. |
| [family_3630.png](running-grapple-promotion-packet/screenshots/family_3630.png), [family_3650.png](running-grapple-promotion-packet/screenshots/family_3650.png), [family_3690.png](running-grapple-promotion-packet/screenshots/family_3690.png) | **Sambo, T-Bone, Half Nelson.** The lifted receiver's torso is inside the actor (8.9, 10.7–13.0 and 10.2–12.6 cm beyond the allowance). |
| [calibration.png](running-grapple-promotion-packet/screenshots/calibration.png) | **The approved families,** for comparison. Release German and Chin Breaker show visible peak penetration too. |

## 6. Lying actor exits

Each row compares the actor's last sample with the state-49 pose of its end code, at the engine end turn, pelvises
aligned. Sheet: [lying_actor_exits.png](running-grapple-promotion-packet/screenshots/lying_actor_exits.png).

| Actor | Family | Code → pose | Joint mean | Vertex mean / max (Austin, AKI) | Per blended sample | In `ACTOR_LYING_FILES` |
| --- | --- | --- | --- | --- | --- | --- |
| 16690 | Head Scissor Takedown 01 | 38 → 12895 | 8.6 | 10.7 / 20.7, 10.7 / 20.8 | 1.43 | add (promoted) |
| 16715 | Monkey Flip | 20 → 12877 | 0.9 | 1.7 / 10.9, 1.7 / 12.2 | 0.15 | add (promoted) |
| 16720 | Running DDT 02 | 20 → 12877 | 1.1 | 1.1 / 2.4, 1.1 / 2.4 | 0.18 | no (hypothesis) |
| 16740 | Running DDT 01 | 20 → 12877 | 1.1 | 1.1 / 2.4, 1.1 / 2.4 | 0.18 | no (hypothesis) |
| 16750 | Rock Spinning DDT | 20 → 12877 | 0.7 | 1.4 / 10.9, 1.5 / 12.0 | 0.12 | add (promoted) |

All lengths are in cm.

- **16690.** The legs and arms lie wider than 12895's. The seam stays within the 10 cm class of the code-13 stance
  seams VPG already plays (§7).
- **Engine path.** Today `endingReady` accepts only actor codes 1/2, and `connectRunning` only `actorState 48`. A
  lying actor therefore needs RGP-D8's three changes. Without them, `attackEnding` would send a lying-ending actor to
  48 (stance) and pop it upright.

## 7. Two-Handed Facebuster and end code 13

- **Code 13 is ordinary** [Data].
  - `reactionRules.ts endState` maps 13 to 48 exactly like 0/1/2/49, and state 48 plays stance 12519.
  - `groundStrikes.ts` already treats 13 like 1.
  - Only `Grapples.requestRunning`'s RG-D7 guard and `endingReady` keep the running grapple out.
- **Survey of every code-13 row** [Measured].
  - 106 rows in 62 files, including Cyclone Forearm 15196, Pimp Lariat 15195, Rock Jumping Clothesline 15308, Last
    Ride 14075, Jericho Powerbomb 14368 and the standing taunts.
  - All end 9.8–10.4 cm from stance (p10 9.8, median 10.0, p90 10.2) and 21.2–24.4 cm from the kneel rise.
  - 16770: 10.2 cm to stance after −112.5° (vertex mean 11.7 / 9.9 cm, max 53.3 / 60.5 cm, from the guard-pose arms);
    22.1 cm to 12157.
  - The code-13 end pose is one shared standing guard pose, not a kneel.
- **Contact and connect** [Measured].
  - RG-D6 (0, 0.42) is clean: 0.70 / 1.21 / 1.17. The hands are on the head from behind (s9) and the face is driven
    into the mat (s22).
  - The entry fails at D = 93–95 cm (52.2 cm snap), so a contact there is a whiff.
  - (−0.04, 0.46) connects over 62–95 cm (48.8 cm at 95) with less clip (0.44 / 1.44) but a 1.66 cm grip.
- **Sheet.** [two_handed_facebuster.png](running-grapple-promotion-packet/screenshots/two_handed_facebuster.png).
- **Recommendation.** Ungate it (RGP-D9). No playable moveset owns slot 105 = 3710, so this changes reference/CC
  movesets only.

## 8. Rock Spinning DDT facing

[rock_spinning_ddt_facing.png](running-grapple-promotion-packet/screenshots/rock_spinning_ddt_facing.png) compares
the two facings:

| Yaw | Placement | Clip mean / p90 | Landing |
| --- | --- | --- | --- |
| 180 (slot 104: the receiver faces the runner) | (−0.30, 0.54) | 0.23 / 1.05 | the receiver's head is driven down beside the actor's head |
| 0 (best placement) | (−0.42, 0.38) | 0.42 / 1.22 | both land side by side, head to feet |

Both are clean, but only yaw 180 is a DDT. **Keep yaw 180.** All 14 receivers start facing +Z (within 1–9°), so the
slot's facing (104 → 180, 105 → 0) holds throughout.

## 9. Triangle cross-check

Blender `BVHTree.overlap` and `find_nearest` were run on the real posed meshes, every sample, at the proposed
placements, for 40 model-order jobs (`bvh_check.py`).

- **Coverage.** In 35 of the 40 jobs, the share of samples with any core–core triangle intersection is at least the
  share whose hull depth exceeds 4 cm. In those, the hulls flag nothing the triangles do not.
- **Over-reporting.** In the other five the hull measure over-reports: Sambo, Half Nelson, Release German, Chin
  Breaker and Chokeslam. A convex torso hull fills the concave space between the arms that a lifted body occupies.
  This makes V1 conservative for suplexes. It does not touch the five promotions, which all sit well inside V1.
- **Hand gaps** (`measured.bvh_cross_check`).
  - Where the sampled gap at sample 0 is positive (20 jobs), the triangle-exact gap agrees within 0.3 cm.
  - Where a hand sample is already inside the receiver's hull (sampled gap 0, 20 jobs), the triangle gap is 0–0.7 cm,
    and 2.8 cm once (T-Bone, AKI actor). The hull is slightly larger than the mesh, so the grip term is, if anything,
    optimistic by that much.

## 10. CPU press window and the M10-08 replays

### 10.1 Press bands

For the press bands, the attempt starts the update after a 2-update A hold (RG-D2, with RG-D10 staging), and a runner
closes 18.0 cm per update on a standing target (p10–p90 17.5–18.5). So the CPU must start holding at the attempt-start
gap + 36 cm.

| Family (start clip) | Attempt-start band, \|θ\| ≤ 1° | Hold-start band |
| --- | --- | --- |
| Swinging Neck Breaker | 162–268 | 198–304 |
| Bulldog (16754) | 60–218 | 96–254 |
| Neck Breaker (16684) | 136–226 | 172–262 |
| Head Scissor Takedown 01, Monkey Flip, Release German, Chin Breaker, Chokeslam | 60–268 | 96–304 |
| Rock Spinning DDT, Face Crushers (16749 and its kind) | 60–240 | 96–276 |
| Two-Handed Facebuster (connect-repaired) | 60–272 | 96–308 |

All bands are in cm. Aim matters: at ±2° the Swinging Neck Breaker needs P ≥ 202–220 cm, and at ±4° most bands
start 118–234 cm out (Swinging Neck Breaker 234). A collision 62 cm out slides an off-axis runner past the target.

### 10.2 Replay scan

Source: `replay_scan.py` (a read-only copy of the gate's two 3600-update tests) and `cpu_window.py`.

- **Volume.** 110 runs, 396,000 updates; 128 CPU voluntary-run segments; no A held while running.
- **Run starts.** CPU runs start 88–207 cm out (median 188), with an aim error of 0.4° median.
- **Eligible updates.** Target standing (grab-target states other than 3/4/80/107), same location, not lying, no
  engagement, |θ| ≤ 1°, and the hold-start gap inside the band: 38 segments, one update each.
  - All are slot 104, Austin's Swinging Neck Breaker, at the 201 cm match-opening run.
  - No slot-105 (Bulldog) opportunity occurs: a CPU never runs at an opponent's back here.
- **Expected attempts** at the proposed `preset.runningGrapple` 250 / 400 / 550‰ (easy / normal / hard):

  | Difficulty | Attempts |
  | --- | --- |
  | easy | 2.0 |
  | normal | 3.2 |
  | hard | 7.7 |
  | easy-vs-hard runs | 3.2 |
  | **total** | **about 16** |

- **Determinism.** Each attempt adds a state-80 running attempt, a possible 107 block by a CPU defender (as a
  `"grab"` after frame 0, RG-D8), and a token RNG draw. The ordered aggregate digest `4fe3acbc…` therefore changes, and
  M10-08 must be re-baselined. Pair determinism is unaffected (seeded RNG, staging drained per update).

The 201 cm opening sits 3 cm inside the 198 cm hold-start edge. The rule is fragile there, so an engine probe must set
the final band (RGP-D12).

## 11. Proposed data

All rows are in `proposed_data.placements` in `analysis.json`, with `role: "connect"`, the `-1A` receiver, status
`likely` and no `raw`.

| File | Family | translation_m | yaw_degrees | rotation_xyzw | Change |
| --- | --- | --- | --- | --- | --- |
| 16756 | Bulldog | [0.34, 0, 0.62] | 0 | [0, 0, 0, 1] | promote + refine |
| 16686 | Neck Breaker | [0.34, 0, 0.84] | 180 | [0, 1, 0, 0] | promote + refine |
| 16691 | Head Scissor Takedown 01 | [0.04, 0, 0.96] | 180 | [0, 1, 0, 0] | promote + refine |
| 16716 | Monkey Flip | [0, 0, 0.74] | 180 | [0, 1, 0, 0] | promote + refine |
| 16751 | Rock Spinning DDT | [−0.30, 0, 0.54] | 180 | [0, 1, 0, 0] | promote + refine |
| 16771 | Two-Handed Facebuster | [−0.04, 0, 0.46] | 0 | [0, 0, 0, 1] | refine (RGP-D9 option a) |

Further proposals:

- `actor_lying_files_add`: 16690, 16715, 16750.
- Ungate end code 13.
- CPU press bands and presets (`proposed_data.cpu`).

## 12. Files and reproduction

- **Scripts.**
  - `rgp_common.py`: bodies, hulls, depth, families.
  - `grid.py`, `promote.py`, `contact.py`, `endings.py`, `bvh_check.py`.
  - `blender_promo.py`: hulls, BVH, render.
  - `replay_scan.py`, `cpu_window.py`, `sheets.py`, `figures.py`, `build_outputs.py`.
- **Reuse.** The scripts reuse `running-grapple-packet/scripts/` (`rg_common`, `measure.grab_contact`,
  `build_sheet.py`) and `skinned-renderer-rig-packet/scripts/rig_tools.py`.
- **`run_all.sh`.**
  - Checks Blender 5.0.1 and works in a packet-local `.work-*` directory, removed on exit together with any
    `__pycache__`.
  - Writes only `analysis.json` and `screenshots/*.png`.
  - Takes about 20 minutes with 14 jobs.

## 13. Limits and open items

- **Press band.** It comes from a static-target collision-push model. The engine's collision response and a
  walking target can shift it, so an engine probe must confirm it before the CPU rule ships (RGP-D12).
- **Rendering.** The sheets are Workbench renders of the posed meshes. An in-play look with the real renderer,
  including the DEV-06 blend and the actors' own models, is still worth doing for the five promotions.
- **Hull allowance.** The allowances (4 / 8 cm) and the use of convex hulls make V1 a comparison against the approved
  families, not an absolute measure.
- **Not reviewed here.** The `-2A` alternate rows, which RG-D6 keeps `hypothesis`.
- **Running DDTs.** Their start records are unknown. Their failure may be a placement the heading-line model cannot
  reach, so they need a source trace, not a mesh refinement.
