# Continuation seams outside the same take and ground-grapple reversals (evidence packet)

**Handoff status (2026-12-17).** The GP-D6 continuation audit and GG-D7 ground review are complete.
Runtime approval, including the recommended rope policy, is pending in
[CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC](../combat/CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC.md)
(`CS-D1..CS-D10`).

Measured headless in Blender 5.0.1 (`/opt/blender/blender -b --factory-startup`, no MCP socket) and in
Python/numpy from the animation GLBs and the catalog, plus two read-only Vitest probes of the engine at `8776e8ae`:
one as it is, one with the spec's whole contract (data rows, source and test edits) applied in memory. Everything
is reproducible:

```sh
bash docs/animations/continuation-seams-packet/scripts/run_all.sh
```

Run from the repository root. The script checks the baseline source, assets, catalog and reference packets before
starting. It writes `analysis.json` and `screenshots/*.jpg` here and removes its scratch directory on exit.
Two consecutive clean runs produce byte-identical outputs (§10).

## 1. Findings

1. **Part A, 27 edges outside the same take** (GP-D6 open question 4). Of the 57 reachable hold/pin continuation
   edges that GP-D6 listed, 30 are the parent's own take (merged, re-based). The other 27 (18 pins, 9 holds) enter
   with the parent's whole root travel on the actor and a stale category placement on the receiver: 23 pop
   > 10 cm. Worst: Hopping Rolling Pin 192 / 142 cm (actor / receiver mean), Rolling Crutch Pin 149 / 145 cm,
   Northern Lights Suplex 01 18 / 162 cm, Small Package 11 / 127 cm, Knee Strikes 01 76 / 100 cm.
2. **Pelvis rebase plus a continuity fit fixes 23 of them.** With the continuation started on the parent's last
   drawn pelvis (the same-take rule) and the receiver placement fitted to the parent's last frame, every one of the
   23 starts ≤ 8.96 cm mean (CS-D1, CS-D2). Two parents of `13599` need their own receiver placement
   (turnbuckle reversal `15468`, apron Sunset Flip Over Ropes `16835`). The other 4 edges are already ≤ 7.4 cm and
   stay as they are (one is the pinned `blendD9` T5 hand-off).
3. **Rebase without the fit is not enough** (`analysis.json → part_a.edges[*].seam_rebased_same_placement`): the
   actor drops to ≤ 5.8 cm (Knee Strikes 01: 37 cm until its end turn goes, finding 5), but receivers at their
   category value stay 33–338 cm off. Hopping Rolling Pin's receiver belongs 2.75 m behind the actor.
4. **No path bypasses `Mat.prepareHold`.** Turnbuckle (108–128), apron (150), strike-counter (180–203) and lock-up
   parents all finish through `StrikeCombat.prepareEnd` → `prepareHold` → `continueSameTake`; carries do too but
   parent no edge; `startPin` / `startPinHold` / `startSubmission` / `startDivePin` have no parent move; ground
   openers already rebase through GG-D2. So the rule lives in `pairedHandoffs.ts` (a second edge map) and
   `mat.ts` (`continueSameTake`, `tryContinuationPlacement`).
5. **End turns spin holds.** `Mat.advanceLoop` adds the loop clip's `endTurn` at every wrap. Knee Strikes 01's loop
   `13335` turns the actor 89.3° per cycle, Stalling Piledriver `13977` 44.3°, Shoulder Thrusts `13967` 3.2°, the
   Cocky Pin receiver `15842` 0.4°. Without the opener's end turn the actor faces the receiver (Knee Strikes 01
   within 10.5°, with it 99.8°). Removing it at entry and at wraps (CS-D3) also fixes the one same-take edge
   GP-D6 left at 18.7 cm (Stalling Piledriver → 0.5 cm).
6. **Standing hold releases jump.** An `immediate` release re-bases only ground openers and pins: 23 of 58 edges
   jump > 10 cm into 48/49 (Choke Takedown 179 cm, Surfboard Stretch 119 cm, Mandible Claw 100 cm). Re-basing and
   easing every hold release brings the pelvis to ≤ 1.7 cm and every joint step to ≤ 20 cm (CS-D4).
7. **Ground reversals never play for a human today.** In all 32 probe runs (8 slots × 4 anchors) a won reversal
   stops with "Missing ground reversal": nothing fetches the pair and `reviewedGroundPlacement` refuses its
   `hypothesis` receiver. With the reversal receivers at the inverse of the class kneel (`likely`, CS-D5) and the
   reversal branch asking `groundMoveResources` (CS-D6), every run fetches its pair on demand, plays and ends
   in 49 / 48.
8. **The reversal winner ends kneeling.** All eight reversal clips end with codes `[2, 20]`. The stance clip
   `12519` is 37–40 cm from the winner's last pose; the kneel-to-stand clip `12157` is 2.5–7.8 cm (CS-D9).
9. **Three kneel classes put the knees inside the body.** The kneel pose against the lying pose: feet / face down
   at 1.15 m has 59 BVH pairs, head / sitting at 0.55 m 176, feet / sitting at 1.00 m 54 (CS-D7 → 1.40, 0.80,
   1.30 m).
10. **14 `hypothesis` ground openers are ready.** At the CS-D7 distances, 14 openers pass the contact check (limb
    contact ≥ 60 % of samples, depth ≤ 10 cm) and their 10 continuations refit within 6.8 cm (CS-D8). Three stay
    out: Armbar 01 and Eye Gouge (their continuations want the opener at 1.25 m) and Release German Suplex
    (torso depth 14 cm, footprint 3.31 m).
11. **The CPU side does not move.** The 529 CPU certificates hash identically with and without the contract
    (`810742f9…`); the startup file set (699 files) contains no reversal file; `defense.groundRoll` stays false.

## 2. Inputs, conventions and the engine model

- **Inputs:** `data/animations/animations.json` (catalog placements, `raw` markers), the animation GLBs under
  `assets/animations/`, the move tables and timings decoded read-only by the giant159-kc packet's
  `scripts/common.py`, and the engine itself at `8776e8ae` (SHA-256 of the catalog and selected source inputs in
  `analysis.json → inputs_sha256`).
- **Conventions:** metres, +Y up, clips face +Z. A placement is the receiver's clip frame in the actor's clip
  frame (`translation_m`, `yaw_degrees`); catalog rounding 0.01 m / 0.5°, yaw in (−180°, 180°], quaternions to
  6 places. The runtime works in cm. A seam is the mean distance between corresponding joints (cm) of the last
  drawn pose and the next one; "pelvis" is the root joint's step.
- **Engine probe** (`scripts/probe.test.ts`, seed `42n`): real catalog, real clips, a `StrikePreview` host.
  1. Every reachable continuation edge: an owner of the parent slot starts it against The Rock, the probe steps
     until both leave the hold, and records the entry, every loop-wrap turn and the release.
  2. Every reversal slot 237..251 at four anchors (centre facing 0° and 90°; 1.5 m off centre facing 0° and
     180°): the attacker kneels at the class placement, the defender taps L at update 8 of the kneel with that
     roll forced, and the probe records the start, the rise and the farthest joint.
  3. Every ground opener of the 23 playable wrestlers (specials 155–158 included) from the kneel.
  4. The 529 CPU certificates (`buildHostCapabilityCertificate`, startup file union per pair), hashed.
- **Contract run:** the same probe with `scripts/contract.mts` loaded as a Vite plugin: the 47 catalog rows replace
  their entries and the 15 source edits replace their `find` text (each must occur exactly once at `8776e8ae`).
  `analysis.json → engine` holds both runs side by side (`today` / `proposed`).
- **Blender:** 115 sweeps. Each places two posed Austin reference meshes and counts BVH overlaps per body class
  (hands, limbs, torso), depth and gaps per sample: continuation loops over a placement grid, ground receivers over
  z 0.20–1.90 m, the kneel `12168` against the four lying poses, and the opener continuations. Eight Workbench
  renders make the sheets.

## 3. Part A — the 27 continuation edges outside the same take

Entry = the first drawn update of the continuation; actor / receiver mean joint step in cm, engine probe. The
proposed column applies the whole contract (CS-D1..CS-D4). The last row is not one of the 27: it is the ground
opener Clutching Punch into its hold, probed alongside them as a control (GG-D2 already rebases it).

| Edge (actor files) | Name | Kind | Slots | Receiver placement today | Entry today (cm) | Proposed placement | Entry proposed (cm) | Decision |
|---|---|---|---|---|---|---|---|---|
| `15121 → 13165` | Unnamed N11531AC | hold | 191–201 | [0.24, 0, 0.57] / -179.5 | 6.62 / 2.43 | [0.24, 0, 0.57] / -179.5 | 6.62 / 2.43 | kept |
| `13333 → 13335` | Knee Strikes 01 | hold | 20, 45 | [0, 0, 0.63] / 180 raw | 75.82 / 99.69 | [0, 0, 0.65] / 180 | 7.26 / 6.86 | CS-D1 |
| `13597 → 13599` | Powerbomb Pin 04 | pin | 55 | [0, 0, 0.63] / 180 raw | 5.16 / 55.43 | [0, 0, 0.03] / 180 | 2.89 / 1.95 | CS-D1 |
| `13621 → 13599` | Powerbomb Pin 03 | pin | 70 | [0, 0, 0.63] / 180 raw | 6.66 / 52.85 | [0, 0, 0.03] / 180 | 2.84 / 3.22 | CS-D1 |
| `13669 → 13599` | Tiger Driver w/Pin | pin | 70 | [0, 0, 0.63] / 180 raw | 5.87 / 55.61 | [0, 0, 0.03] / 180 | 2.73 / 2.11 | CS-D1 |
| `15468 → 13599` | rev 1/4 HH | pin | 109–124 | [0, 0, 0.63] / 180 raw | 3.51 / 36.84 | [0.02, 0, 0.31] / -176 | 2.7 / 3.76 | CS-D1 + override |
| `16835 → 13599` | Sunset Flip Over Ropes | pin | 150 | [0, 0, 0.63] / 180 raw | 1.45 / 45.84 | [0.17, 0, 0.24] / -172 | 1.45 / 2.42 | CS-D1 + override |
| `13585 → 13609` | Running Powerbomb Pin | pin | 60 | [0, 0, 0.63] / 180 raw | 12.25 / 49.56 | [0, 0, 0.06] / 180 | 2.43 / 4.31 | CS-D1 |
| `13683 → 13609` | rev 2/2 | pin | 57, 62 | [0, 0, 0.63] / 180 raw | 16.63 / 67.48 | [0, 0, 0.06] / 180 | 8.01 / 6.95 | CS-D1 |
| `13737 → 13609` | Hopping Sunset Flip Pin | pin | 35 | [0, 0, 0.63] / 180 raw | 10.02 / 42.28 | [0, 0, 0.06] / 180 | 5.78 / 6.41 | CS-D1 |
| `13635 → 13637` | Northern Lights Suplex 01 | pin | 60 | [0, 0, 0.63] / 180 raw | 18.08 / 161.64 | [0, 0, -1.17] / 180 | 1.88 / 2.37 | CS-D1 |
| `13295 → 13661` | rev 2/2 HH | pin | 7–57 | [0, 0, 0.63] / 180 raw | 10.96 / 105.12 | [-0.1, 0, -0.65] / 180 | 5.88 / 6.17 | CS-D1 |
| `13659 → 13661` | Small Package | pin | 40 | [0, 0, 0.63] / 180 raw | 10.61 / 126.5 | [-0.1, 0, -0.65] / 180 | 6.01 / 4.79 | CS-D1 |
| `13565 → 13687` | rev 2/4 Rana | pin | 57, 62 | [0, 0, 0.63] / 180 raw | 3.19 / 4.42 | [0, 0, 0.65] / 180 | 3.19 / 3.74 | CS-D2 row only |
| `13685 → 13687` | Hurracanrana Pin | pin | 55, 60 | [0, 0, 0.63] / 180 raw | 3.21 / 3.74 | [0, 0, 0.65] / 180 | 3.21 / 4.27 | CS-D2 row only |
| `13727 → 13729` | Hopping Rolling Pin | pin | 35 | [0, 0, 0.63] / 180 raw | 192.1 / 141.52 | [0, 0, -2.75] / 180 | 6.07 / 6.2 | CS-D1 |
| `13767 → 13769` | Reverse Armbar | hold | 50 | [0, 0, 0.63] / 180 raw | 14.02 / 55.1 | [0.47, 0, 0.14] / -178 | 2.94 / 3.96 | CS-D1 |
| `13881 → 13769` | rev 1/2 GG | hold | 46, 51 | [0, 0, 0.63] / 180 raw | 18.73 / 50.72 | [0.47, 0, 0.14] / -178 | 2.94 / 3.96 | CS-D1 |
| `15219 → 13769` | Unnamed N12141AC | hold | 197, 199, 203 | [0, 0, 0.63] / 180 raw | 17.07 / 38.02 | [0.47, 0, 0.14] / -178 | 2.94 / 4.64 | CS-D1 |
| `13791 → 13793` | Canadian Back Breaker | hold | 35 | [0, 0, 0.63] / 180 raw | 4.6 / 92.81 | [-0.04, 0, -0.34] / -179.5 | 1.04 / 1.67 | CS-D1 |
| `13805 → 13807` | Two Handed Choke Lift | hold | 55 | [0, 0, 0.63] / 180 raw | 8.09 / 38.04 | [0, 0, 0.18] / 178.5 | 1.18 / 2.98 | CS-D1 |
| `15288 → 13915` | Unnamed N12501AC | hold | 199, 203 | [0, 0, 0.63] / 180 raw | 16.22 / 40.39 | [0, 0, 0.12] / 180 | 8.96 / 5.84 | CS-D1 |
| `14566 → 14568` | Spinning Hurracanrana Pin | pin | 81 | [0, 0, 0.16] / 0 raw | 14.88 / 66.44 | [0, 0, -0.65] / 0 | 2.57 / 3.05 | CS-D1 |
| `14536 → 14578` | Rolling Crutch Pin | pin | 81 | [0, 0, 0.39] / 0 | 149.2 / 145.23 | [0, 0, 0.39] / 0 | 1.05 / 4.8 | CS-D1 |
| `15020 → 15022` | Unnamed N11011AC | hold | 187–203 | [0.28, 0, -0.55] / 180 | 7.35 / 4.83 | [0.28, 0, -0.55] / 180 | 7.35 / 4.83 | kept (blendD9 T5) |
| `13763 → 15366` | Backslide Pin | pin | 40 | [-0.03, 0, 0.85] / 179.5 | 34.15 / 36.18 | [-0.03, 0, 0.85] / 179.5 | 5.57 / 8.11 | CS-D1 |
| `15374 → 15376` | Mahistrol Cradle | pin | 181 | [-0.24, 0, -0.6] / -179.5 | 10.27 / 10.02 | [-0.24, 0, -0.6] / -179.5 | 2.86 / 2.61 | CS-D1 |
| `15889 → 15891` | Clutching Punch | hold | 236 | [0, 0, 1] / 0 | 7.65 / 4.15 | [0, 0, 1] / 0 | 7.65 / 4.15 | ground path (GG-D2), unchanged |

- **GP-D6 comparison.** The predecessor's raw receiver-seam column has 20 edges above 10 cm. Its replacement
  for the Rolling Crutch Pin receiver `14579` reduces the modeled 18.15 cm to 4.86 cm, leaving 19 flags.
  `part_a.edges[*].gp_d6_receiver_seam_cm` preserves both values. The 334.54 cm flag on `13727 → 13730`
  identifies the parent actor and continuation receiver. The table uses both actor files, `13727 → 13729`.
  `part_a.edges[*].seam_today` and `seam_rebased_same_placement` compare both members on every edge under the
  same geometry assumptions. The table uses the engine's actual frame selection, placement and root motion.
- **Fit quality:** continuity residuals 0.23–4.44 cm (`part_a.edges[*].fit`). Statuses: §6 of the spec.
- **Contact:** every refitted continuation receiver keeps limb contact on 100 % of its loop samples
  (`part_a.continuation_loops_bvh`), checked by `measure.py`.
- **Scoop-piledriver reversal swaps:** `13296` is the receiver of the reversal 2/2 that eight base moves swap into
  at t9 (`part_a.reversal_13295_swaps`). At `[-0.10, 0, 0.35] / 180°` the swaps start 2.2–5.9 cm from the base
  move (25–31 cm at the category value).
- **`15220`:** the strike counter `15219`'s receiver, parent of `15219 → 13769`: 1.42 → 0.95 m for two-hand contact
  (6 → 44 % of samples) and continuity into the `13770` armbar loop.
- **Remaining single-joint steps** at entry reach 36 cm (Backslide Pin receiver), the same order as the merged
  same-take edges (Back Slide 38 cm, Multiple Clothesline 39 cm). They are posture changes, not root jumps.

## 4. Part A — end turns and releases

| Hold | Loop end turn | Today: entry / per-wrap turn | Proposed | Facing error to the receiver (no turn / turn) |
|---|---|---|---|---|
| Knee Strikes 01 `13333 → 13335` | 89.3° | 76 / 100 cm, 89.3° per loop | 7.3 / 6.9 cm, none | 10.5° / 99.8° |
| Stalling Piledriver `13975 → 13977` (same take) | 44.3° | 18.7 / 18.3 cm, 44.3° per loop | 0.5 / 1.1 cm, none | 0.0° / 44.3° |
| Shoulder Thrusts `13965 → 13967` (same take) | 3.2° | 2.4 / 4.3 cm, 3.2° per loop | 1.6 / 3.8 cm, none | 0.0° / 3.2° |

The other 28 same-take entries are unchanged by the contract (`engine.edges[*]`).

Releases into 48/49 (39 of the 58 edges; worst five of the 23 that jump > 10 cm):

| Hold | Today: pelvis actor / receiver, mean step (cm) | Proposed: pelvis, mean, max joint step (cm) |
|---|---|---|
| Choke Takedown `13817` | 179.5 / 0.5, 190.9 / 22.3 | 0.2 / 0.1, 11.1 / 4.7, 20 |
| Surfboard Stretch `14404` | 58.5 / 118.5, 73.2 / 139.2 | 0.5 / 0.1, 5.5 / 12.1, 20 |
| Mandible Claw `14320` | 100 / 0, 128.5 / 14.5 | 0.1 / 0, 10.8 / 3.9, 20 |
| Stink Face `15634` | 55.0 / 0.7, 64.7 / 35.1 | 0.3 / 0.2, 11.0 / 8.9, 20 |
| Abdominal Stretch `14394` | 53.2 / 0, 64.6 / 68.4 | 0 / 0, 8.9 / 7.2, 20 |

Across all 58 edges the proposed release pelvis is ≤ 1.7 cm and the largest mean step 17.2 cm (today 190.9 cm).

## 5. Part B — kneel classes

| Class (attacker at) | Today | First contact-free | Proposed | Kneel BVH pairs today → proposed |
|---|---|---|---|---|
| head / face up | 1.00 | 1.15 | 1.00 (open question) | 54 → 54 |
| head / face down | 1.10 | 1.10 | 1.10 | 0 |
| feet / face up | 1.40 | 1.45 | 1.40 | unchanged |
| feet / face down | 1.15 | 1.50 | **1.40** | 59 → 24 |
| head / sitting | 0.55 | 0.80 | **0.80** | 176 → 0 |
| head / all fours | 1.10 | 1.15 | 1.10 | unchanged |
| feet / sitting | 1.00 | 1.35 | **1.30** | 54 → 18 |
| feet / all fours | 1.00 | 1.05 | 1.00 | unchanged |

`part_b.kneel_clearance` and `part_b.class_contact_curves` (mean one-hand contact of each class's openers per z).
The CPU's certificates use only 238 (head / face down), 240 (feet / face up) and 246 (head / all fours).

## 6. Part B — the eight fixed ground reversals

Placement and attacker start seam from the clip geometry (`part_b.reversals`); start, rise and travel from the
engine at the centre anchors (`engine.reversals`, contract applied).

| Slot | Files | Class | Receiver today → proposed | Attacker start, geometry (cm) today → proposed | Engine start attacker / defender (cm) | Rise winner / attacker (cm) | Root travel defender (m) | Footprint (m) | Conservative radial margin (m) |
|---|---|---|---|---|---|---|---|---|---|
| 237 | `16037/16038` | head / face up | −0.80 → −1.00 / 0 | 21.3 → 5.7 | 5.7 / 4.7 | 6.3 / 3.3 | [0.62, 0.58] | 1.50 | 0.80 |
| 239 | `16039/16040` | head / face down | 1.05 → 1.10 / 180 | 6.4 → 2.5 | 2.5 / 13.4 | 7.8 / 1.1 | [0.00, −0.05] | 1.79 | 0.51 |
| 241 | `16514/16515` | feet / face up | 1.30 → 1.40 / 180 | 13.1 → 6.7 | 6.7 / 3.9 | 6.1 / 1.5 | [−0.01, 0.36] | 2.06 | 0.24 |
| 243 | `16516/16517` | feet / face down | −1.15 → −1.40 / 0 | 6.1 → 6.1 | 6.1 / 5.4 | 5.6 / 2.1 | [−0.03, −0.38] | 2.29 | 0.01 |
| 245 | `16163/16164` | head / sitting | −0.55 → −0.80 / 0 | 2.3 → 2.3 | 2.3 / 4.2 | 2.5 / 2.9 | [0.26, 0.16] | 1.93 | 0.37 |
| 247 | `16165/16166` | head / all fours | 1.00 → 1.10 / 180 | 10.7 → 1.9 | 1.9 / 2.7 | 5.7 / 5.8 | [0.04, −0.01] | 1.81 | 0.49 |
| 249 | `17316/17317` | feet / sitting | 1.00 → 1.30 / 180 | 5.2 → 5.2 | 5.2 / 2.6 | 4.2 / 2.0 | [0.06, 0.24] | 2.12 | 0.18 |
| 251 | `17320/17321` | feet / all fours | −0.55 → −1.00 / 0 | 47.6 → 4.4 | 4.4 / 3.5 | 4.0 / 1.2 | [0.51, 0.05] | 2.41 | 0.00 |

- **Start seams, frame by frame.** `engine.reversals[*].proposed.updates.start_updates` records four updates on
  either side of the hand-off and the first reversal update. Each row gives both members' state, file, clip frame,
  pelvis x/z and joint step since the previous update. The baseline stops during the kneel, with its last five
  updates in `today.last_updates`. The geometry comparison projects the blocked reversal using its catalog
  placement. Slots 243, 245 and 249 match the class distance in both versions. The 239 defender is mid-cycle in
  its lying loop when L fires (13.4 cm mean, 43.9 cm worst joint).
- **Contact** (`part_b.ground_receiver_contact_by_z`, the reversal pair over its whole length): the proposed
  distances touch less than today's values, for example 251 limb contact 79 → 46 % of samples and torso pairs
  24 → 0, 249 torso pairs 52 → 0, 243 torso pairs 53 → 35.
- **Exits.** Every run ends with the attacker in 49 (lying clip `12877`, end code 20) and the winner in 48
  through `12157` (end code 2). Codes 3 and 4 route to 51 and 50 respectively and do not occur in these
  pairs. The winner takes its authored end turn (180° for 237). See `proposed.updates.exit_updates` for the
  last four paired updates and the first exit update.
- **Rope side:** at the off-centre anchor with the attacker on the rope side (one facing per slot), the ring
  boundary held the kneel about 2.14 m from the centre. The reversal placement then puts the attacker back at the
  class distance: a 17–76 cm start step, and joints up to 3.05 m from the defender's start
  (spec open question 3). At the other three anchors the start is the same as at the centre.
- **Clearance.** The table gives the conservative radial margin relative to the 2.30 m rope radius.
  `proposed.updates.paired_clearance` measures actual signed joint clearance to the four rope planes and
  the largest correction that `wallPush` would request for either wall sphere. All eight have positive
  joint clearance (12.66–70.10 cm across slots) and zero wall-sphere correction at both centre anchors.
  All eight cross the rope plane on their outward-facing off-centre test (16.22–75.34 cm). The opposite
  facing produces zero correction at the same position. State 70/71 starts in the ring, so ringside
  fixture and barricade walls are outside this check.

## 7. Part B — `hypothesis` ground moves

| Opener (receiver) | Slot / class | Today z | Proposed z, status | Opener contact at proposed z: limb / both hands %, depth cm | Continuation (receiver) today → refit, seams actor / receiver cm |
|---|---|---|---|---|---|
| Cocky Pin `15840` | 155 head / face up | 0.85 | 1.00 likely | 83 / 0, 0 | `15842` 0.85 → 0.99, 1.4 / 0.0 |
| Sleeper Hold `16054` | 244 head / sitting | 0.80 | 0.80 likely | 82 / 18, 5.4 | `16056` 0.80 → 0.80 / −1.5°, 1.2 / 1.6 |
| Neck Wrench `16104` | 244 head / sitting | 0.55 | 0.80 likely | 73 / 68, 3.3 | `16106` 0.55 → 0.81, 1.3 / 1.5 |
| Surfboard Stretch `16114` | 244 head / sitting | 0.55 | 0.80 likely | 65 / 60, 0 | `16116` 0.57 → 0.82, 2.5 / 2.6 |
| Rear Naked Choke `16154` | 246 head / all fours | 1.40 | 1.30 likely | 88 / 79, 7.9 | `16156` 1.40 → 1.30, 1.1 / 1.1 |
| Knee Smash `16427` | 240 feet / face up | 1.35 | 1.40 likely | 79 / 63, 0 | — |
| Reverse Achilles Lock `16441` | 242 feet / face down | 1.15 | 1.40 likely | 100 / 29, 0.6 | `16443` 1.15 → 1.39, 5.2 / 1.9 |
| Boston Crab `16451` | 242 feet / face down | 1.15 | 1.40 likely | 100 / 54, 2.2 | `16453` 1.15 → 1.40, 2.4 / 0.9 |
| Single Crab `16461` | 242 feet / face down | 1.15 | 1.40 likely | 100 / 38, 0 | `16463` 1.15 → 1.41, 1.6 / 1.2 |
| Bow and Arrow Lock `16481` | 242 feet / face down | 1.00 | 1.40 likely | 96 / 29, 0 | `16483` 1.01 → 1.41, 3.0 / 6.8 |
| Mexican Surfboard Stretch `16491` | 242 feet / face down | 1.15 | 1.40 likely | 100 / 58, 0 | `16493` 1.19 → 1.44, 3.3 / 4.0 |
| Knee Stomp `16503` | 242 feet / face down | 1.15 | 1.40 likely | 88 / 25, 0 | — |
| Elbow crush `17315` | 248 feet / sitting | 1.00 | 1.30 likely | 88 / 4, 0 | — |
| Knee stomp `17319` | 250 feet / all fours | 1.00 | 1.00 likely | 75 / 46, 0 | — |
| Release German Suplex `16501` | 158 feet / face down | 1.30 | 1.40 hypothesis | 71 / 42, 14.6 | — |

- **Engine:** the 14 `likely` openers now play for a human and reach their hold or their release (they stopped with
  "Missing ground move"). Still stopped: Release German Suplex ("Missing ground move"), Armbar 01 `15737` and
  Eye Gouge `15899` ("Missing hold continuation": their continuation receivers `15740` / `15902` stay
  `hypothesis`).
- **Held back:** with the opener at the head / face-up distance 1.00 m, the continuation fits are today's values
  (Armbar 01 part 2 `[0.21, 0, 0.25] / -2.5°`, seams 7.3 / 6.4 cm; Eye Gouge part 2 `[-0.01, 0, 1.02] / -0.5°`,
  0.8 / 3.1 cm), but no hand touches the receiver and the bodies interpenetrate 13–14 cm. With the opener at
  1.25 m (`HEAD_FACE_UP_REVIEW`) the fits move to `[0.21, 0, 0.50]` and `[-0.01, 0, 1.27]`: one-hand contact on
  100 % of samples (both hands 70 % and 100 %), depth 13.1 and 9.2 cm. Head Pound, Choke Hold and Clutching Punch
  fit best at 1.00 m, so a 1.25 m class would cost them (spec open question 1).
- **Worst pose steps through the 41 opener runs** (contract applied, `engine.openers[*].proposed.worst_step_cm`):
  4–17 cm for the others, 46 cm for Elbow crush's code-2 exit to stance, 64–92 cm in the pin kick-out clips
  `12260/12280` (Cocky Pin, both Mahistrol Cradles). The contract changes neither (spec open question 2).

## 8. Integration check

The contract was applied in memory to the full unit suite (`CS_SUITE=1`, spec §10):

- data and source edits only: 1602 of 1614 pass. The 12 failures are exactly the tests that pin today's
  behaviour, listed in spec §8;
- With the test edits (`CS_TESTS=1`), 1,619 of 1,619 Vitest tests in 81 files pass (five added), including
  the M10-08 replays in `cpuIntegration` and the `singlesRoster` 529-certificate test.

A copy of the repository with the edits written out passed `npx vue-tsc --noEmit` and
`npx vite build --outDir <temporary dir> --emptyOutDir`. No browser test was run.

## 9. Contact sheets

Workbench renders use two Austin reference meshes. The clip actor is blue and the clip receiver is orange.
Wireframe ghosts mark the previous pose. In the reversal sheet the defender becomes the clip actor.

| Sheet | Content |
|---|---|
| `a_pin_entries.jpg` | the 18 pin edges: parent's last pair (ghosts) against the continuation's first pair, today and proposed, three-quarter and top views |
| `a_hold_entries.jpg` | the 9 hold edges in the same layout and the `13295/13296` swap row |
| `a_loops.jpg` | the 12 changed continuation receivers and two refitted parent pairs at both placements, plus the two `13600` overrides |
| `a_turns_releases.jpg` | the three end-turn holds (today's per-wrap turn against none) and four releases (13817, 14404, 14384, 14320) into 48/49 |
| `b_classes.jpg` | the three changed classes: kneel against the lying pose today / first contact-free / proposed, side and top; opener rows; head / face-up review rows |
| `b_openers.jpg` | the 15 ground openers at today's and the proposed distance through the move |
| `b_continuations.jpg` | the 10 refitted continuations and the held-back Armbar 01 / Eye Gouge variants |
| `b_reversals.jpg` | the eight reversals: today's and the proposed start against the kneel, three samples, the end with the `12157` rise, end from the top |

## 10. Reproduction and verification

`scripts/run_all.sh` runs, in order: the engine probe at `8776e8ae` → `measure.py fit` (seams, continuity fits,
proposed rows, sweep specs) → 115 Blender sweeps → `measure.py read` (BVH contact; fails if any decision leaves its
evidence) → the engine probe with the contract → `tiles.py` → 8 Workbench renders + `build_sheet.py` →
`build_outputs.py` (asserts every row's `id`, `path` and current placement against the catalog, and the spec's
engine claims: no stopped edge, no wrap turn, entries ≤ 10 cm mean, releases ≤ 20 cm per joint, every reversal
fetched and risen through `12157`, identical certificates). Blender jobs run 8 at a time (`JOBS`).

On 2026-12-17, two consecutive runs from the repo root exited 0 in 71.4 and 75.7 seconds. All eight JPGs
and [analysis.json](continuation-seams-packet/analysis.json) matched byte for byte across the runs. The analysis
SHA-256 is `dee711e8588ddf2c11a95155bc6a43d6bdb740a06700797482112f26fc528654`. Both runs removed their
scratch directories and generated no Python bytecode.

## 11. Limits

- Both bodies are the Austin reference mesh; bulkier wrestlers intersect more.
- Seams measure the gameplay skeleton before render blending. Clearance uses the engine's wall planes and
  joint-bounds spheres. The Workbench sheets show the poses without the live arena.
- The probe drives one owner per edge and one wrestler pair per reversal; the four anchors sample the ring, they do
  not cover every rope position.
- Strike-counter parents (`15219`, `15288`, `15374`) start wherever the striker stands; their fits assume the
  counter's own placement.
- Statuses follow the placements a fit rests on; a `likely` row is a measured fit, not a source value.

## 12. Files

`analysis.json` (Part A edges, end turns, swaps and loop contact; Part B classes, openers, continuations,
reversals and contact curves; both engine runs; `proposed_data`: 47 catalog rows, 23 fitted edges, class
distances, source and test edits), `screenshots/*.jpg`, and `scripts/`: `run_all.sh`, `probe.test.ts` +
`vitest.probe.config.mts` + `contract.mts`, `cs_common.py`, `decisions.py`, `measure.py`, `blender_tool.py`
(sweep / render), `tiles.py`, `build_sheet.py`, `build_outputs.py`.
