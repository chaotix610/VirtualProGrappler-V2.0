# Lock-up spins and dazed spin packet

Reviewed **2026-12-14** with Blender 5.0.1 (headless, factory startup, nothing
saved). This packet covers the HANDOFF item "Lock-up spins (kinds `5/6/13`)"
and the standing C-Left dazed spin `151/152`. No `src/`, test, data, catalog or
schema file changed. The decisions are in
[LOCKUP-SPINS-SPEC.md](../combat/LOCKUP-SPINS-SPEC.md) (`SP-D1..D7`).

```sh
docs/animations/lockup-spins-packet/scripts/run_all.sh [work_dir]
```

The script runs from the repository root in about 45 s. Intermediate JSON,
render specs and raw tiles go to `work_dir` (default: a new temporary
directory). Only the three sheets and `analysis.json` are written into the
packet.

| Output | Content |
|---|---|
| [analysis.json](lockup-spins-packet/analysis.json) | Identity, duplicates, reference-table and engine rows, every pose fit, placements, seams, end turns, clearance, BVH overlap, the 5,789-GLB scan, the source and runtime facts, and the recommended `lockupFallbacks` rows |
| [lockup_spins_side.jpg](lockup-spins-packet/screenshots/lockup_spins_side.jpg) | Six samples per pair, 3/4 view, at the recommended placement |
| [lockup_spins_top.jpg](lockup-spins-packet/screenshots/lockup_spins_top.jpg) | The same samples from above |
| [lockup_spins_seams.jpg](lockup-spins-packet/screenshots/lockup_spins_seams.jpg) | Frame 0 over the starting hold and the last frame over the next hold (wireframes), plus the dazed stand-in row |

| Script | Role |
|---|---|
| `common.py` | Holds, candidate pairs, fits (`yaw_fit`, `rigid_fit`), placement algebra |
| `facts.py` | Catalog, file-map and GLB identity; reference CSVs; spec and runtime lines (read-only) |
| `measure.py` | Start/end poses, roles, placements, seams, end turns, pair motion, floor and wall clearance |
| `scan.py` | Every GLB against about 350 hold, stance, dazed and grab poses; duplicates |
| `tiles.py` | Workbench render specs and the BVH overlap tiles (with front/back hold baselines) |
| `build_sheet.py`, `build_outputs.py` | Contact sheets and `analysis.json` |

Rendering and BVH overlap reuse
`docs/animations/back-hold-run-option-packet/scripts/blender_tool.py`. Pose
decoding reuses the skinned-renderer rig packet's `rig_tools.py`.

**Conventions.** Metres, +Y up, a clip faces +Z. Engine yaw is `rotate()` in
`geometry.ts`. A placement `(t, yaw)` puts the receiver's clip frame at
`actor + rotate(t, actorYaw)`, facing `actorYaw + yaw`. A pose fit is the mean
distance of the 19 joints after pelvis alignment and the best yaw. A seam is
the world mean joint distance after one rigid fit of the whole pair. An end
turn is the engine-yaw turn that, applied to the next state's pose, reproduces
the clip's last pose (the `lockupFallbacks` `endTurn`, in degrees).

## 1. Findings

1. **There are two motions, not three.**
   - **Kinds 5 and 6 are one motion** with the file roles swapped: `11930 ≈
     11937` (0.39 cm) and `11929 ≈ 11938` (0.78 cm). `11939/11940` are
     joint-identical to `11937/11938` (byte-different files).
   - In both, one wrestler starts **unclinched, in stance** and steps round
     behind the other, who starts in the front lock-up attacker's reach. The
     pair ends in a clean **back lock-up**.
     - Kind 5: the **actor file goes behind** (`11929`: stance `12519`
       0.0 cm → back-hold actor 1.05 cm). This matches the back-corner packet's
       "actor spins behind".
     - Kind 6: the **receiver file goes behind** (`11938`: stance 1.41 cm →
       back-hold actor 2.22 cm; roles swap).
   - **Kind 13** starts in the back hold (3.1 / 2.5 cm). The attacker turns
     the receiver round (−220°) into a **front lock-up** (1.4 / 1.1 cm) and
     keeps control.
   - **`11935/11936`** (uncataloged) is kind 13's mirror. It starts in the
     back hold (1.1 / 1.3 cm). The **receiver** turns round (−191°) and ends
     as the front lock-up **attacker** (1.1 / 1.0 cm): roles swap.
2. **Every spin ends cleanly in an approved hold.** End seams at the
   recommended placements are 0.9–2.5 cm (kinds 5/6) and 2.9–4.5 cm (kind 13,
   `11935`). Re-entering `81/82` needs no new loop.
3. **Kinds 5/6 do not start from a settled front lock-up.** The goer starts in
   stance, about 10.5 cm from the clinched hold receiver `11906`. The reacher
   matches the hold attacker `11905` (1.1–1.9 cm) and the grab contact frames
   (3.3–3.8 cm). Entering from the `81/82` loop therefore costs a one-update
   start seam of 6–13 cm. Kind 13 and `11935` start from the back hold within
   3–4.6 cm.
4. **No clip is a dazed spin.** The scan of all 5,789 GLBs found no clip that
   starts and ends dazed with a turn (class C is empty). The `151/152`
   animation is not identified. Kind 5 is the closest stand-in: its goer
   starts exactly in stance (0.0 cm), but the other half starts in a
   lock-up reach, at least 17.7 cm from either dazed pose.
5. **The source gives the dazed-spin trigger, not the lock-up spin
   triggers** (§7).
   - **Confirmed:** HFSM-BLUEPRINT §6.1 (a Confirmed section) has standing
     **C-Left, opponent dazed (50) within 85 → `151/152`, "spin him; he stays
     dazed"**.
   - **Not in the source:** state 81 accepts A/B/L/C-Up/C-Down/C-Right, never
     C-Left. No reference table, engine-animation row or slot selects any
     spin clip.
   - Every lock-up spin trigger in the spec is therefore a **VPG design**.
6. **Identity and catalog.**
   - Kinds 5/6/13 and `11939/11940` are cataloged under
     `shared/grappling/lock-up/`, with no placement and no file-map entry.
   - `11935/11936` have no catalog entry (`unidentified/unnamed/`).
7. **Clearance is the main runtime risk.**
   - The spins reach 0.53–0.74 m beyond the hold's footprint.
   - Kinds 5/6 dip a toe 8.2 cm below the floor at frame 9. The holds stay
     within 1.7 cm of it.
   - Body overlap stays within the hold baselines.

## 2. Identity

| File | Catalog id | Path | Half-frames | File map | Note |
|---|---|---|---:|---|---|
| `11929` | `lock-up-actor-kind-5` | `shared/grappling/lock-up/lock-up-actor-kind-5.glb` | 20 | no | goer |
| `11930` | `lock-up-target-kind-5` | `…/lock-up-target-kind-5.glb` | 20 | no | reacher, ≈ `11937` |
| `11937` | `lock-up-actor-kind-6` | `…/lock-up-actor-kind-6.glb` | 20 | no | reacher, = `11939` |
| `11938` | `lock-up-target-kind-6` | `…/lock-up-target-kind-6.glb` | 20 | no | goer, = `11940`, ≈ `11929` |
| `11939/11940` | `lock-up-11939` / `lock-up-11940` | `…/lock-up-1193x.glb` | 20 | no | duplicates of kind 6 |
| `11933` | `lock-up-actor-kind-13` | `…/lock-up-actor-kind-13.glb` | 30 | no | back → front, keeps control |
| `11934` | `lock-up-target-kind-13` | `…/lock-up-target-kind-13.glb` | 30 | no | turned round |
| `11935` | — | `unidentified/unnamed/unnamed-11935.glb` | 26 | no | back → front, becomes receiver |
| `11936` | — | `unidentified/unnamed/unnamed-11936.glb` | 26 | no | turns round, becomes attacker |

- **References.** No animation-file column of `data/reference/no-mercy/*.csv`
  names any candidate. The only matching cells are unrelated `master_id` /
  `family_base` values (11930, 11931, 11940, 11941 as move ids).
  `nm-engine-animations.csv` has no row for `11929–11944` or `12437–12439`.
- **Not spins.**
  - `11931/11932` are getting-up clips.
  - `12437–12439` match no hold (10–18 cm).

## 3. Placement and seams

| Pair | Played half-frames | Recommended placement (receiver file) | Basis | Start seam (actor / receiver file) | End seam | End turns (engine °) |
|---|---:|---|---|---|---|---|
| kind 5 `11929/11930` | 20 (0.67 s) | `[0.154, 0, 0.690]` / −179.5° | end fit | 13.1 / 6.1 cm (defender goes behind); 13.0 / 10.7 cm (attacker goes behind) | 0.85 / 1.99 cm | +109.5 / −70.5 |
| kind 6 `11937/11938` | 20 (0.67 s) | `[0.224, 0, 0.656]` / −175.2° | end fit | 8.4 / 13.3 cm (attacker on `11937`); 12.6 / 13.6 cm (swapped) | 2.41 / 2.49 cm | −70.0 / +104.0 |
| kind 13 `11933/11934` | 30 (1.00 s) | `[0.010, 0, 0.311]` / 2.1° | compromise, λ 0.5 | 4.58 / 4.28 cm | 4.36 / 4.47 cm | −0.3 / −178.6 |
| `11935/11936` | 26 (0.87 s) | `[0.002, 0, 0.297]` / 3.2° | compromise, λ 0.5 | 2.99 / 2.91 cm | 2.94 / 3.10 cm | +0.5 / −179.9 |

- **Kinds 5/6: use the end fit.**
  - The start fit puts kind 5 at `[−0.061, 0, 0.694]` / 172.2°. Its end seam
    is then 11 cm, and an actor-anchored receiver jumps 21.8 cm.
  - The best start/end compromise is no better (worst seam 10.8 cm), because
    the start mismatch is the goer's posture, not the placement.
- **Kind 13 and `11935`: use the compromise.**
  - The start and end fits differ by about 0.12 m in depth (kind 13 start
    `[0.011, 0, 0.381]` / 4.4°, end `[0.010, 0, 0.241]` / −0.3°).
  - The midpoint halves the worst seam (kind 13: 8.8 → 4.6 cm). The back
    hold's own receiver `11910` carries the same kind of −0.29 m authoring
    offset (back-corner packet §3.7).
- **End turns** fit the next hold's half: back actor / back receiver for kinds
  5/6, front actor / front receiver for kind 13 and `11935`.
  - The two halves agree with the hold placement within 0.5° (kind 5),
    1.2° (kind 6) and 2.8–3.8° (kind 13, `11935`, from the compromise yaw).
  - The end turns against stance `12519` (16–20 cm fits) are listed in
    `analysis.json` for the dazed stand-in.
- **Pair motion.**

| Pair | Pelvis spacing start → min / max → end | Midpoint drift | Goer travel / turn |
|---|---|---:|---|
| kind 5 | 70.7 → 40.5 → 41.9 cm | 0.49 m | `11929` 0.92 m, +137° |
| kind 6 | 68.3 → 40.4 → 41.5 cm | 0.45 m | `11938` 0.85 m, +124° |
| kind 13 | 29.1 → 98.4 → 72.9 cm | 0.44 m | `11934` 0.58 m, −220° |
| `11935` | 28.9 → 108.9 → 72.9 cm | 0.19 m | `11936` 0.41 m, −191° |

## 4. Clearance and overlap

| Pair | Reach beyond the starting hold (bearing from the actor's facing) | Lowest vertex (cm, floor 0) | BVH frames with overlap | Max tri-pairs |
|---|---|---|---|---:|
| kind 5 | 0.72 m (1°, straight ahead) | −8.17 (`11929` f9), −4.27 | 21/21 | 184 |
| kind 6 | 0.74 m (157°) | −4.27, −8.17 (`11938` f9) | 21/21 | 208 |
| kind 13 | 0.53 m (−87°) | −2.53, −6.48 (`11934` f15) | 14/31 | 139 |
| `11935` | 0.74 m (24°) | −3.76, −3.50 | 26/27 | 201 |
| front hold `11905/11906` (baseline) | — | −0.79, −1.27 | 31/31 | 213 (mean 176) |
| back hold `11909/11910` (baseline) | — | −0.86, −1.68 | 31/31 | 123 (mean 106) |

- **Walls.** A spin needs up to 0.74 m more room than the hold it starts from.
  `clampLockupTravel(geometry, actor, receiver, travel, joints)` already
  shifts a pair inward from sampled joints (`reversals.ts` does this with
  the frame-0 joints of the grab-counter pair). The spec passes every sampled
  joint of the spin to it.
- **Floor.** The 8.2 cm sink is the toe of `11929`'s pivot foot (the mesh
  vertex 25 cm beyond the right-foot joint) at frame 9, while the pelvis drops
  from 0.90 to 0.81 m. `11934` dips its left toe 6.5 cm at frame 15. Both are
  authored in the clips; no placement changes them.
- **Overlap.** The spins stay within the clinched-hold baselines (front
  max 213, back max 123).

## 5. Scan of all 5,789 GLBs

`scan.py` decodes every GLB (0 failures, about 19 s) and fits its first and
last pose against the four holds, both halves (best loop frame), dazed
`12556/12557/12558`, stance `12519`, standing `11737` and the grab-contact
frames.

| Class | Rule | Hits |
|---|---|---|
| A hold → hold | start and end within 6 cm of different hold halves | 16: the candidates; Counter Grapple `14767/14768` (back-hold role swap, integrated); Super Back Drop reversal `15700/15701`; flurry reversal `15461` (= `12083`, `15595`); **`12071/12073`** (corner receiver, front ↔ back, 178°) |
| B stance → hold | start in stance, end in a hold | 3: `11929`, `11938`, `11940` |
| C dazed spin | start and end dazed, turn ≥ 45° | **none** |
| D dazed ↔ hold | one end dazed, the other a hold | **`12067/12069`** (corner receiver → back-hold actor pose) |
| E grab contact → hold | start in a grab-contact frame | kinds 5/6, the front lock-up loop, `11913`, `14993` |

- **Carried forward**, not used here:
  - `12071/12073` is a turnaround of a cornered receiver: the likely clip
    for the corner C-Left `60/61` (HANDOFF item 3, handling states).
  - `12067/12069` moves a cornered receiver out: likely `58/59`.
- **No other candidate.** Besides `11935/11936`, no uncataloged clip starts
  in one ordinary (non-corner) hold and ends in another.

## 6. The dazed stand-in (`151/152`)

The last sheet row places kind 5 against a dazed receiver.

| Seam | Fit |
|---|---|
| `11930` frame 0 vs dazed `12556` / `12558` | ≥ 17.7 cm |
| `11930` last frame vs dazed `12556` | 14.2 cm (turn −67.6°) |
| `11929` last frame vs stance `12519` | 16.3 cm (turn +126.2°) |
| `11929/11930` last frame vs back lock-up | 0.85 / 1.99 cm |

- Kind 5 can stand in for `151/152` only with a visible pop at the start
  (dazed → reach).
- It ends either in the back lock-up (clean) or back in dazed / stance (14–16
  cm pops).
- Kind 13 "spins him" visibly (the receiver turns −220°), but it starts from
  the back hold. Its receiver starts 14 cm from dazed, its actor 15 cm.

## 7. Source and rule status

**Confirmed source facts**

- **Trigger.** HFSM-BLUEPRINT §6.1 (Standing, `[Confirmed]`): order Run, R,
  A, B, L, **C-Left**, C-Up.
  - C-Left rows: cornered opponent within 120 → `60/61`; **dazed (50) within
    85 → `151/152`, "spin him; he stays dazed"**; lying within 100 → `54/55`.
  - The tree lists "151 / 152 spinning a dazed one" under
    `Engaged.Handling`.
- **States.** `nm-player-states.csv`:
  - **151**: handler `0x800eaae4`, untraced, `Unverified`, static setter
    targets `81 82`. That pair is shared by 64 states (2, 6, 21, 23, 54, 107,
    108, 127, …), so it says nothing specific.
  - **152**: handler `0x800eac40`, untraced, static setter target **`50`**.
    It is the only state whose sole target is 50, which agrees with "he stays
    dazed".
  - No input, entry, animation or timing is traced for either.
- **Lock-up inputs.**
  - State **81** accepts "A/B/L/C-Up/C-Down/C-Right pick; stick; R alone
    releases; D-pad ≥ 7 walks". It has **no C-Left**.
  - State 82 accepts "A/B/L/R first press → reversal roll (type 1)" and
    leaves to "86 receiver, 85 own counter (back/apron), swapped 81".
- **Selectors.**
  - `nm-slot-map.csv` has no C-Left row.
  - No slot, reference table or engine-animation row selects `11929–11940`.
- **Dazed.**
  - State 50 accepts mash, and R/L/A → dazed counter rolls 12/13
    (REVERSALS §7.2). "What each success plays was not traced."
  - MOVEMENT: walking into a dazed opponent pushes him at half speed.

**Runtime facts (read-only)**

- **Lock-up options.** `grappleRules.lockupOptionAvailable` allows front
  `C-Down`, `C-Right` (TS-D1) and `L` (not on the floor), plus `C-Up` only
  with a rope throw. It rejects every back, apron and turnbuckle option
  except the anchored corner `C-Down`.
  - `projectLockupPick` order: steal → C-Down → L → C-Up → C-Right → A/B.
  - **C-Left is ignored in every lock-up today.**
- **Standing order.** `strikeInput.standing`: corner taunt, R guard, A grab,
  B strike, L grapple block, **C-Left `mat.rollover`**, standing taunt.
  - A C-Left with no lying target falls through.
- **Unused state ids.** `STATE` ends at `STRENGTH_EXCHANGE_RECEIVER: 1005`.
  - `151/152` are not defined.
  - `stateRegistry` accepts `0..210` minus `83, 84, 87, 88, 162`, plus the
    VPG set.
- **Default binding.** C-Left is `KeyJ` (`data/settings/control-mappings.json`).

**VPG design (proposed, not source)**

- C-Left as the lock-up spin button.
- The kind 5 / kind 6 split on the reversal flag.
- The kind 13 / `11935` split.
- Every placement in §3.
- The re-entry into `81/82`.
- Any `151/152` animation.

## 8. Readings of kinds 5/6

The start pose (goer in stance, reacher in the lock-up / grab reach) admits
three readings. None is confirmed.

- **R1, grab response.** The grabbed wrestler slips behind the grabber as
  the grab lands. This is the best pose fit: the reacher is 2.4 cm from
  `11859` frame 0 and 3.8 cm from the strong grab's contact frame. But
  state 80's exits (81/82, 85/86, 108/109, 131–133) have no spin.
- **R2, lock-up option or reversal.** The attacker (kind 5) or the defender
  (kind 6) goes behind from the front lock-up.
  - The labels support it: "actor spins behind" for kind 5, "target spins
    behind" for kind 6.
  - The cost is a 6–13 cm start seam.
  - The spec recommends this reading as VPG design (SP-D2).
- **R3, dazed spin.** The actor's start is exactly stance (0.0 cm), as a
  standing C-Left would need. But the other half is not dazed.

## 9. Not covered

- **Corner, apron and rope-lean spins.**
  - Kinds 5/6 end 1–2 cm from the ordinary back hold but 6.9 cm or more
    from the back-corner hold, and a 0.5–0.74 m sweep does not fit against a
    turnbuckle.
  - The scan found no paired corner spin. `12071/12073` turn a cornered
    receiver front ↔ back and likely belong to `60/61`.
- **`12071/12073` and `12067/12069`.** They go to the handling-states packet
  (`58/59`, `60/61`).
