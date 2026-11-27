# Package G — Mat Grapple, Rollover, Pin, and Release Source Packet

**Status:** Evidence packet complete; awaiting user approval of Section 8 decisions before Sol integrates Package G.  
**Environment:** Blender 5.0.1 MCP (`VPG Mat Source Review` scene only; no other scene, GLB, production catalog, `src/`, or `tests/` file touched).  
**Machine-readable outputs:** [analysis.json](file:///home/chris/orca/workspaces/VirtualProGrappler-V2/coral/docs/animations/mat-source-packet/analysis.json), [proposed-catalog-manifest.json](file:///home/chris/orca/workspaces/VirtualProGrappler-V2/coral/docs/animations/mat-source-packet/proposed-catalog-manifest.json).  
**Reproducible scripts:** [glb_tools.py](file:///home/chris/orca/workspaces/VirtualProGrappler-V2/coral/docs/animations/mat-source-packet/scripts/glb_tools.py), [survey.py](file:///home/chris/orca/workspaces/VirtualProGrappler-V2/coral/docs/animations/mat-source-packet/scripts/survey.py), [mat_review.py](file:///home/chris/orca/workspaces/VirtualProGrappler-V2/coral/docs/animations/mat-source-packet/scripts/mat_review.py), [build_sheets.py](file:///home/chris/orca/workspaces/VirtualProGrappler-V2/coral/docs/animations/mat-source-packet/scripts/build_sheets.py).

---

## 1. Executive Summary

We audited **157 mat-related GLBs** across `shared/pinning/` (63), `shared/referee/` (16), `shared/ground/picking-up/` (66), and 12 spot-checked Austin/Rock ground grapple & continuation clips under `moves/ground/`, verified all embedded IDs, measured pose/loop continuity across four world headings (`0°`, `90°`, `180°`, `275°`), ran BVH + visual Workbench reviews in Blender 5.0.1, and audited the four open Milestone 8 cross-spec conflicts in `src/game/combat/mat.ts` and `src/game/combat/matRules.ts`.

**Five decisive findings:**

1. **Zero embedded ID mismatches** across all 157 scanned GLBs (`asset.extras.animation_file == animations[0].extras.file` on every file).
2. **One unifying ground-approach coordinate system governs `70/71`, `54/55`, and `68/69`:**
   - `12168` (`shared/referee/going-down-on-one-knee-12168.glb`, **already mapped** and **present in `nm-engine-animations.csv`** with `length_updates = 10`, `end_code = 2`) transitions the actor cleanly from standing (`3.4 cm` from `12519[0]`) to a one-knee crouch (`pelvis = [0, 0.70, 0]`).
   - Every tested ground grapple (`3.6–8.8 cm`), every rollover actor (`6.3–16.7 cm`), and every pin step-1 actor (`8.5–10.3 cm`) starts in that exact kneeling pose.
   - All four cardinal approaches (`1 = Head`, `2 = Right Side`, `3 = Feet`, `4 = Left Side`) place the lying target along `+Z` (`0.78–1.42 m`) at the matching cardinal yaw (`0°`, `+90°`, `180°`, `-90°`), flipped by `180°` between face-up (`12520`, head at `-Z`) and face-down (`12521`, head at `+Z`).
3. **Rollover (`54/55`) receivers require a `180°` `endTurn` on handoff to `49`:** Every rollover target clip (`12359–12373` odd) rolls the wrestler in place without rotating head-to-feet, so its final pose matches the opposite lying pose (`12520` / `12521`) rotated by **`180°`** (`10.2–12.0 cm` error with `180°` turn vs `>140 cm` head/feet flip without it).
4. **Catalog ground-grapple `"assumed: target authored in the actor frame"` (`[0, 0, 0] / 0°`) is provably wrong:** All 148 `moves/ground/*-target.glb` entries in `data/animations/animations.json` carry that assumed status (with no `translation` or `yaw`, because `_all-wrestlers.json` has `opponentAnimation = null`). Blender inspection on four diverse Austin/Rock ground moves (`Head Pound`, `Sitting Reverse Armbar` + continuation, `Groin Knee Drop`, `Mahistrol Cradle` + continuation) proves `[0, 0, 0] / 0°` misses completely (up to `2.6 m` separation on `Mahistrol Cradle p2`), whereas cardinal `[0, 0, Z] + 0°/180°` aligns every contact cleanly.
5. **Strict honesty on missing source assets:** Zero `shared/pinning/` clips have rows in `nm-engine-animations.csv`. No source clips or displacement rules exist for **`groundDrag`**, **`submissionCrawl`**, or **dedicated submission release clips**; `refereeCount` remains a director hook; and zero roster moves have `flags & 0x600 === 0x600` (pin-type hold `74/75`).

---

## 2. Identity & Source Inventory

| Family | Directory | GLBs | Embedded ID Match | In `nm-engine-animations.csv` | In `nm-move-timing.csv` | In `animation-file-map.json` | Combat Role |
|---|---|---:|---:|---:|---:|---:|---|
| Ground approach kneel | `shared/referee/going-down-on-one-knee-12168..12170.glb` | 3 | 3/3 | **3/3** | 0/3 | 1/3 (`12168`) | `70` ground setup (actor) & kneeling entry into `54`/`68` |
| Rollover (`54/55`) | `shared/pinning/roll*-approach-1..4.glb` | 16 | 16/16 | **0/16** | 0/16 | 0/16 | 4 approaches × 2 directions (`dn→up` `12358–12365`, `up→dn` `12366–12373`) |
| Pinning (`68/69`) | `shared/pinning/pin*-approach-1..4-step-1..4.glb` | 32 | 32/32 | **0/32** | 0/32 | 0/32 | 4 approaches × 4 steps (`entry`, `hold`, `kickout`, `release`) |
| Pinning duplicates/offsets | `shared/pinning/` (`11977`, `12275`, `12285`, `12294–12321`) | 15 | 15/15 | **0/15** | 0/15 | 0/15 | Exact/shifted variants of A1–A4 (`11977 == 12258` at `0.0 cm`; `12296/12298/12302` are A2 shifted `+0.50 m` in `X`) |
| Referee count / give-up | `shared/referee/referee-*.glb` (`12933–12956`) | 13 | 13/13 | 0/13 | 0/13 | 0/13 | **Director-owned** referee animations (out of player combat scope) |
| Picking up (`56/57`) | `shared/ground/picking-up/*.glb` (`11951–11952`, `12174–12255`) | 66 | 66/66 | 0/66 | 0/66 | 0/66 | States **`56/57`** (`R` near lying opponent, starts standing `69.5 cm` from `12168`), **not** `70/71` |
| Ground moves (spot-checked) | `moves/ground/*` (Austin/Rock slots `236, 238, 240, 246` + conts) | 12 | 12/12 | 0/12 | **12/12** | 0/12 | Paired ground moves & hold continuations (`148` total targets in `animations.json`) |

### Note on `shared/pinning/` extra files (`11977`, `12275`, `12285`, `12294–12321`)
Headless joint comparison against Approaches 1–4 shows these 15 files are duplicates or lateral-offset variants rather than missing release/submission clips:
- `11977` = `12258` (`0.0 cm`, A1 hold), `12275` / `12299` / `12305` = `12269` (`0.0 cm`, A2 hold target), `12297` = `12267` (`0.0 cm`, A2 entry target), `12301` = `12271` (`0.0 cm`, A2 kick-out target), `12303` = `12273` (`1.0 cm`, A2 release target).
- `12296`, `12298`, `12302` match `12266`, `12268`, `12272` (A2 actor) shifted by exactly `x = +0.50 m` (alternate lateral pin offset along the torso).

---

## 3. Timing & Playback Audit

- **Verified CSV timing (no stand-in needed):**
  - `12168` (`going-down-on-one-knee-12168.glb`): `nm-engine-animations.csv` gives `frames = 6`, `length_updates = 10`, `end_code = 2`, `end_turn_deg = 0.0`, `travel_y_m = -0.19`.
  - All 12 spot-checked Austin/Rock ground grapple & continuation clips (`15909/15910`, `15975–15978`, `16422/16423`, `16133–16136`) have full rows in `nm-move-timing.csv`.
- **Missing CSV timing (explicit timing gaps requiring `// UNVERIFIED` approval if integrated):**
  - **All 16 rollover clips (`12358–12373`)** and **all 32 pinning clips (`12256–12293`)** are absent from `nm-engine-animations.csv` and `nm-move-timing.csv`.
  - Their baked GLB `played_half_frames` (`samples - 1` at 30 Hz, `time_step_ok = true` on every file) are exact integers (`13–58` half-frames), and every pin hold loop (`12258/12259`, `12268/12269`, `12278/12279`, `12288/12289`) has `played_half_frames = 30` with **`0.0 cm` frame-0-to-end loop closure**.
  - Proposed stand-in clocks use `played_half_frames`, marked `// UNVERIFIED: Package G baked half-frames (no nm-engine-animations.csv row)` — never presented as verified CSV timing.
- **Note on `Mat` pin playback model (`src/game/combat/mat.ts`):**
  - `Mat` currently models `PinCoverPlan` as a **single looping playback** (`actorPlayback`/`receiverPlayback`), whereas No Mercy's manual cover has an explicit **step-1 entry** (`14–20` hf) feeding into the **step-2 hold loop** (`30` hf, `0.0 cm` loop), followed by **step-3 kick-out** or **step-4 release**. Sol can either play step-2 directly for a minimal vertical slice, or add optional `entry` phase support to `PinCoverPlan` (Decision 3).

---

## 4. Placement & Visual Verification (Blender 5.0.1)

All placements below are **visually inferred** from Blender 5.0.1 Workbench renders and BVH overlap checks (`status: "likely"`, **no `raw` field**).

### 4.1 Ground Setup `12168` (`70/71`)

![Ground Setup 12168](file:///home/chris/orca/workspaces/VirtualProGrappler-V2/coral/docs/animations/mat-source-packet/screenshots/ground_setup_12168.jpg)

- `12168` starts `3.4 cm` from standing stance `12519[0]` and drops cleanly onto one knee at `pelvis = [0.00, 0.70, 0.00]`.
- Every ground grapple actor (`3.6–8.8 cm`), rollover actor (`6.3–16.7 cm`), and pin step-1 actor (`8.5–10.3 cm`) starts in that exact kneeling posture (`nm-player-states.csv` also names *"Going down on one knee"* as state `54`'s sample animation).
- During state `70/71` (`groundSetup`), the actor plays `12168` (`loop: false`, `length: 10` hf) while the receiver holds its existing lying/sitting pose (`12520`, `12521`, `12202`, or `12227`) during the `10`-update ground-reversal window.

### 4.2 Rollover (`54/55`) — 4 Cardinal Approaches × 2 Directions

![Rollover 54/55 Approaches](file:///home/chris/orca/workspaces/VirtualProGrappler-V2/coral/docs/animations/mat-source-packet/screenshots/rollover_54_55_approaches.jpg)

| Approach & Side | Direction | Actor / Target | Baked hf | Placement `[x, y, z]` (m) | Yaw | Target Start Ref | Target End Ref (needs `180°` turn) | Multi-heading `55→49` error (`0°/90°/180°/275°`) |
|---|---|---|---:|---|---:|---|---|---|
| A1 Head | `dn → up` | `12358 / 12359` | 32 / 32 | `[0.00, 0.00, 1.15]` | `180°` | `dn_12521` (`11.1 cm`) | `up_12520 @ 180°` (`10.2 cm`) | `10.2 / 10.2 / 10.2 / 10.2 cm` |
| A2 Right Side | `dn → up` | `12360 / 12361` | 24 / 24 | `[0.00, 0.00, 0.78]` | `-90°` | `dn_12521` (`11.1 cm`) | `up_12520 @ 180°` (`11.3 cm`) | `11.3 / 11.3 / 11.3 / 11.3 cm` |
| A3 Feet | `dn → up` | `12362 / 12363` | 32 / 32 | `[0.00, 0.00, 1.15]` | `0°` | `dn_12521` (`11.1 cm`) | `up_12520 @ 180°` (`11.0 cm`) | `11.0 / 11.0 / 11.0 / 11.0 cm` |
| A4 Left Side | `dn → up` | `12364 / 12365` | 24 / 24 | `[0.00, 0.00, 0.78]` | `+90°` | `dn_12521` (`11.1 cm`) | `up_12520 @ 180°` (`11.8 cm`) | `11.8 / 11.8 / 11.8 / 11.8 cm` |
| A1 Head | `up → dn` | `12366 / 12367` | 32 / 32 | `[0.00, 0.00, 1.15]` | `0°` | `up_12520` (`10.9 cm`) | `dn_12521 @ 180°` (`11.0 cm`) | `11.0 / 11.0 / 11.0 / 11.0 cm` |
| A2 Right Side | `up → dn` | `12368 / 12369` | 24 / 24 | `[0.00, 0.00, 0.80]` | `+90°` | `up_12520` (`10.9 cm`) | `dn_12521 @ 180°` (`11.8 cm`) | `11.8 / 11.8 / 11.8 / 11.8 cm` |
| A3 Feet | `up → dn` | `12370 / 12371` | 32 / 32 | `[0.00, 0.00, 1.15]` | `180°` | `up_12520` (`10.9 cm`) | `dn_12521 @ 180°` (`11.7 cm`) | `11.7 / 11.7 / 11.7 / 11.7 cm` |
| A4 Left Side | `up → dn` | `12372 / 12373` | 24 / 24 | `[0.00, 0.00, 0.80]` | `-90°` | `up_12520` (`10.9 cm`) | `dn_12521 @ 180°` (`12.0 cm`) | `12.0 / 12.0 / 12.0 / 12.0 cm` |

*(Actor clips are reused identically between directions: `12358 == 12366`, `12360 == 12364 == 12368 == 12372`, `12362 == 12370`, all `0.00 cm` diff.)*

### 4.3 Pinning (`68/69`) — 4 Cardinal Approaches × 4 Steps (Entry, Hold, Kick-Out, Release)

![Pin 68/69 Approaches](file:///home/chris/orca/workspaces/VirtualProGrappler-V2/coral/docs/animations/mat-source-packet/screenshots/pin_68_69_approaches.jpg)

![Pin Kick-Out and Release](file:///home/chris/orca/workspaces/VirtualProGrappler-V2/coral/docs/animations/mat-source-packet/screenshots/pin_kickout_and_release.jpg)

| Approach & Style | Shared Placement `[x, y, z]` / Yaw | Entry (Step 1) | Hold Loop (Step 2) | Kick-Out (Step 3) | Release / Rope Break (Step 4) | Step Continuity (`1→2` / `2→3` / `2→4` act/tgt) |
|---|---|---|---|---|---|---|
| **A1 Head** (double-leg press) | `[0.00, 0.00, 0.96]` / `0°` | `12256 / 12257` (16/16 hf) | `12258 / 12259` (30/30 hf, **0.0 cm** loop) | `12260 / 12261` (30/38 hf) | `12262 / 12263` (36/13 hf) | `1.7/0.0` · `0.0/0.0` · `0.0/0.0 cm` |
| **A2 Right Side** (flat lateral press) | `[0.35, 0.00, 1.03]` / `+90°` | `12266 / 12267` (14/14 hf) | `12268 / 12269` (30/30 hf, **0.0 cm** loop) | `12270 / 12271` (30/30 hf) | `12272 / 12273` (58/58 hf) | `1.4/0.1` · `0.6/0.1` · `0.6/0.0 cm` |
| **A3 Feet** (climb-up leg hook) | `[0.00, 0.00, 1.42]` / `180°` | `12276 / 12277` (18/18 hf) | `12278 / 12279` (30/30 hf, **0.0 cm** loop) | `12280 / 12281` (30/30 hf) | `12282 / 12283` (45/26 hf) | `12.0/8.2` · `1.5/0.0` · `0.0/0.0 cm` |
| **A4 Left Side** (lateral leg hook) | `[-0.26, 0.00, 0.95]` / `-90°` | `12286 / 12287` (20/20 hf) | `12288 / 12289` (30/30 hf, **0.0 cm** loop) | `12290 / 12291` (27/27 hf) | `12292 / 12293` (58/36 hf) | `2.5/6.5` · `1.4/6.0` · `1.4/2.4 cm` |

All four step chains share one exact placement per approach and preserve identical continuity across all four tested world headings (`0°`, `90°`, `180°`, `275°`).

### 4.4 Ground Grapple Spot-Check — Catalog `[0, 0, 0] / 0°` Disproved

![Ground Grapple Assumed Zero vs Verified](file:///home/chris/orca/workspaces/VirtualProGrappler-V2/coral/docs/animations/mat-source-packet/screenshots/ground_grapple_zero_vs_verified.jpg)

| Move (Austin / Rock Slot) | Actor / Target | Catalog Status | Pelvis Distance @ Mid (`[0,0,0] / 0°`) | Blender-Verified Placement | Pelvis Distance @ Mid (Verified) | Visual Result |
|---|---|---|---:|---|---:|---|
| `236` Head Pound | `15909 / 15910` | `assumed` (no `t`/`yaw`) | `0.96 m` (punches mat behind target) | `[0.00, 0.00, 1.00]` / `0°` | `0.61 m` | Knees straddle shoulders; fist lands square on face |
| `238` Sitting Reverse Armbar | `15975 / 15976` | `assumed` (no `t`/`yaw`) | `1.20 m` (kneels on head, misses arm) | `[0.00, 0.00, 1.10]` / `180°` | `0.62 m` | Clean arm hook & roll-over into seated lock |
| `319` Sitting Reverse Armbar p2 | `15977 / 15978` | `assumed` (no `t`/`yaw`) | `0.73 m` (pulls empty air) | `[0.00, 0.00, 1.10]` / `180°` | `0.29 m` | Hands wrench target's trapped arm cleanly |
| `240` Groin Knee Drop | `16422 / 16423` | `assumed` (no `t`/`yaw`) | `1.32 m` (kneels in torso, misses legs) | `[0.00, 0.00, 1.40]` / `180°` | `1.07 m` | Both hands lock target's ankles mid-air before drop |
| `246` Mahistrol Cradle | `16133 / 16134` | `assumed` (no `t`/`yaw`) | `0.81 m` (rolls opposite directions) | `[0.00, 0.00, 1.10]` / `180°` | `0.40 m` | Clean cradle roll-up from kneeling all-fours |
| `322` Mahistrol Cradle p2 | `16135 / 16136` | `assumed` (no `t`/`yaw`) | **`2.64 m` (opposite sides of mat!)** | `[0.00, 0.00, 1.30]` / `180°` | `0.40 m` | Locked cradle pin hold (`0.0 cm` actor loop) |

**Implication:** Ground grapple moves MUST NOT be integrated blindly on top of the catalog's `assumed` `[0, 0, 0] / 0°` entries. Each ground move in a vertical slice requires Blender-verified placement (and continuation clips checked for continuity — note that Rock's `236` `Armbar 02` `15747 → 15739` has an `80.0 cm` actor jump into `Armbar 01 p2`, whereas `Sit Rev Armbar`, `Single Crab`, `Sleeper Hold`, `Mahistrol Cradle`, and `Figure 4` all hand off cleanly within `1.3–3.9 cm`).

---

## 5. Transitions & End-State Findings

1. **Rollover (`54/55 → 48 / 49`):**
   - Actor ends kneeling (`3.6–6.4 cm` from `12168_end`); `Mat.updateRollover` releases actor to `48` (`12519` rises smoothly from crouch/stance) and receiver to `49` (`LYING`) with flipped `faceDown`.
   - **Critical fix required in timing metadata:** All 8 rollover target clips (`12359–12373` odd) MUST carry **`endTurn = π` (`180°`)** (and matching `endCode` `46` for face-up / `47` for face-down), because `12520` (head `-Z`) and `12521` (head `+Z`) are authored `180°` opposite. Without `endTurn = π`, the rolled wrestler flips head-for-feet on the `55 → 49` handoff (`>140 cm` snap); with `endTurn = π`, handoff error is `10.2–12.0 cm` across all four world headings.
2. **Pin Step-3 Kick-Out vs Step-4 Release (`68/69` end states):**
   - **Step-4 Release / Rope Break (`12262/12263`, `12272/12273`, `12282/12283`, `12292/12293`):** Actor stands cleanly (`1.0–4.5 cm` from `12519`; note `12282` A3 finishes at `yaw = -90°` so needs `endTurn = -π/2`), Target relaxes to `12520` (`10.9–13.2 cm`) → **Actor → `48` (`BACK_TO_STANCE`), Receiver → `49` (`LYING`)**.
   - **Step-3 Kick-Out (`12260/12261`, `12270/12271`, `12280/12281`, `12290/12291`):** Target stays face-up (`10.3–10.9 cm` from `12520` → **`49` `LYING`**), while **the actor is thrown sideways onto the mat (`pelvis_y = 0.17–0.18 m`, lying!)**. Notice `nm-player-states.csv` lists static setter target `48` for `68/69`, which would snap the lying pinner instantly upright into `12519`, whereas releasing the kicked-off actor to `49` (`LYING`, with `endTurn = π` on A1) matches the clip's authored end pose cleanly (Decision 4).
3. **Empty-continuation pin moves (`reference-setup.json` `emptyContinuationParents`):**
   - All 8 empty-continuation pin moves (`12320` Body Splash through `12530` 450 Splash) are diving splashes that enter `Mat.prepareHold` without a continuation clip and fall back to `options.pinPlayback` (`68/69`). Once `pinPlayback` is wired, both manual covers and those splash-into-pin endings share the same verified `68/69` cover clips.

---

## 6. Rule Status & The Four Open M8 Cross-Spec Conflicts

Before Sol ships Package G integration, the four open Milestone 8 rule conflicts already documented in `DAMAGE-SYSTEM.md §7`, `MOVE-SYSTEM.md §9.2`, `HFSM-BLUEPRINT.md §7`, and `src/game/combat/mat.ts` / `matRules.ts` require explicit decisions:

| # | Conflict | Spec Sources | Current Code (`mat.ts` / `matRules.ts`) | Concrete Example | Recommendation |
|---|---|---|---|---|---|
| **C1** | **Pin kick-out & submission escape termination: strictly `< 0` vs zero floor** | `MOVE-SYSTEM.md §9.2` ("Below 0 → kick-out, unless stick tilted then holds at 0") & `DAMAGE-SYSTEM.md §7` ("Below 0, he escapes") **vs** `HFSM-BLUEPRINT.md §7` ("All count down 1 per update, floor at 0") | `matRules.ts:155,196` uses strictly **`next < 0`** (stick tilt holds pin at `0`, preventing `< 0`) | Timer at `1`: next tick → `0` (still pinned/held); following tick → `-1` (kicks out / escapes). Stick tilt holding at `0` only makes sense if `0` does **not** escape! | **Approve strictly `< 0`** (keep current `matRules.ts` behavior; update Blueprint §7 note that hold timers trigger below `0` while stun/get-up timers floor at `0`). |
| **C2** | **Submission escape timer health direction & recomputation** | `DAMAGE-SYSTEM.md §7` formula `floor((300 + AttackerSpirit/2 - Spirit/4 - Health) / 2)` **vs** prose ("Offense parameters only shorten a submission through health damage, which lowers the escape timer", `PARAMETERS.md §5`) | `matRules.ts:177` implements the **written formula once at hold entry** (never recomputes on wrenches) | Equal Spirit `50`: at `Health = 200`, `floor((300 + 25 - 12.5 - 200)/2) = 56` updates; at `Health = 40`, `floor((300 + 25 - 12.5 - 40)/2) = 136` updates (damaged wrestler stays trapped *longer* — which actually matches wrestling gameplay!). | **Approve written formula computed once at entry** (keep `matRules.ts`; mark the prose sentence in `DAMAGE-SYSTEM.md §7` / `PARAMETERS.md §5` as a spec wording error where "shorten/lowers" meant the opposite sign). |
| **C3** | **Rope-break distance ("within 230 units") vs ring-rope contact** | `DAMAGE-SYSTEM.md §7` ("within 230 units of the ropes") **vs** `MOVE-SYSTEM.md §9.2` ("touching the ropes breaks the pin") | `mat.ts:1253–1261` (`touchesRingRopes`) checks `wallSphere`/`wallPush` **ring-rope wall contact** (plus `loc.touched`) | Ring half-width is `~245–265` units (`2.45–2.65 m`), so "within 230 units of any rope" would trigger rope breaks almost everywhere inside the ring, making pins/submissions impossible! | **Approve ring-rope wall contact** (`touchesRingRopes` in `mat.ts`; keep current behavior for both pins and submissions). |
| **C4** | **Ground-target eligibility during `79` (getting up) and `153` (rolling)** | `HFSM-BLUEPRINT.md §6.1` ("a lying opponent within 100") **vs** `mat.ts:571,616` checking `target.posture.lying` | `mat.ts` checks `target.posture.lying` (which stays `true` throughout `79` getting up and `153` rolling until `48`/`1` normalizes posture!) | A defender mid-standup in phase 2 (`12157`, almost upright) still has `posture.lying === true`, allowing a standing attacker to snap them back into a ground grapple `70/71` or rollover `54/55`! | **Restrict `requestGroundGrapple` and `requestRollover` (and manual pin entry) to `target.state === STATE.LYING` (`49`) only** (matching `nm-player-states.csv` `49` as the lying state and preventing mid-get-up snaps). |

---

## 7. Explicit Remaining Gaps & Director Hooks

- **`groundDrag` (`70` holding `C-Left`):** No source GLB or drag movement vector exists in `assets/animations/` or `data/reference/`. Keep returning `null` so `Mat` reports `"ground drag"` honestly.
- **`submissionCrawl` (`72/73`):** No crawl animation or per-press crawl step vector exists. Keep returning `null` so `Mat` reports `"submission crawl"` honestly (or gate crawl tests explicitly).
- **Submission release clips (`72/73`, `74/75`):** No dedicated submission escape or rope-break release GLBs exist. `Mat` already supports `{ kind: "immediate", actorState: STATE.BACK_TO_STANCE, receiverState: STATE.LYING }` (Decision 5) vs keeping an explicit `"submission escape"` / `"rope break"` gap.
- **`refereeCount` (`68/69`, `74/75`):** Stays an explicit **director hook** supplied by the match/sandbox shell (10 referee counting GLBs `12933–12940`, `12956` remain outside player combat state).
- **`74/75` pin-type holds:** Zero records in the 64-wrestler roster have `flags & 0x600 === 0x600`; unit coverage remains synthetic.
- **Unreviewed ground-grapple catalog targets:** 142 of 148 `moves/ground/*-target.glb` entries remain unreviewed until visually audited; only the 4 spot-checked Austin/Rock pairs (6 pairs including continuations) are verified in this packet.

---

## 8. Numbered Decisions Needed Before Sol Integrates Package G

Please approve or adjust these **9 decisions** before Sol implements Package G:

1. **Rollover (`54/55`) scope & `UNVERIFIED` timing stand-ins:** Approve mapping all 16 rollover clips (`12358–12373`, 4 approaches × 2 directions) with a narrow `animations.schema.json` exception for those shared IDs, Blender-verified cardinal `likely` placements (no `raw`), baked-`hf` `UNVERIFIED` timing stand-ins, and **`endTurn = π` (`180°`)** on all 8 target clips so `55 → 49` preserves head/feet orientation. *(Alternative: Approach 1 only, 4 clips.)*
2. **Pinning (`68/69`) scope & `UNVERIFIED` timing stand-ins:** Approve mapping Pin Approaches 1–4 (`12256–12263`, `12266–12273`, `12276–12283`, `12286–12293` — 32 clips, or narrower A1+A2 = 16 clips?) with the same narrow schema exception, shared cardinal `likely` placements per approach, and baked-`hf` `UNVERIFIED` timing stand-ins (`endTurn = -π/2` on `12282`).
3. **Pin entry step-1 playback:** Should `PinCoverPlan` add an optional one-shot `entry` phase (`12256/12257` → `12258/12259` loop) for manual covers (recommended — clean kneeling-to-cover transition!), or enter step-2 hold directly?
4. **Pin step-3 kick-out end state for the pinner:** Approve releasing the kicked-off pinner to `STATE.LYING` (`49`, with `endTurn = π` on A1 `12260`) to match the authored lying end pose of `12260/12270/12280/12290`, while step-4 release (`12262/12272/12282/12292`) releases actor to `STATE.BACK_TO_STANCE` (`48`) and receiver to `STATE.LYING` (`49`)? *(Alternative: `48` for both, accepting a lying→standing snap on kick-out.)*
5. **Ground setup (`70/71`) & first ground-grapple slice:** Approve wiring `groundSetup` to `12168` (actor, verified CSV `len = 10`) + receiver's current lying/sitting pose (`12520`/`12521`/`12202`/`12227`), AND approve mapping the **4 Blender-verified Austin/Rock ground grapple pairs** (`236 Head Pound`, `238 Sitting Reverse Armbar + 319 p2`, `240 Groin Knee Drop`, `246 Mahistrol Cradle + 322 p2`) with their verified `likely` placements while keeping all other unreviewed ground slots explicitly gated? *(Alternative: wire `70/71` + rollover + pin first and defer ground-grapple catalog edits to a dedicated ground-moves sweep.)*
6. **Submission release (`72/73` escape / rope break):** Approve `{ kind: "immediate", actorState: STATE.BACK_TO_STANCE, receiverState: STATE.LYING }` (cleanly closes the submission loop in the sandbox, including the Rock `191` counter → `312` submission!) OR keep `"submission escape"` / `"rope break"` as an explicit gap?
7. **M8 Conflict C1 (`< 0` vs zero floor) & C2 (submission health formula):** Approve keeping `matRules.ts` as-is (strictly `< 0` termination for pin/submission holds; written health formula computed once at entry) and updating the spec docs to resolve the wording contradiction.
8. **M8 Conflict C3 (rope break 230u vs wall contact):** Approve keeping `mat.ts` ring-rope wall contact (`touchesRingRopes`) for both pins and submissions.
9. **M8 Conflict C4 (`79/153` ground-target eligibility):** Approve restricting `requestGroundGrapple`, `requestRollover`, and manual pin entry to **`target.state === STATE.LYING` (`49`)** only (preventing mid-get-up/roll snaps while `posture.lying` is still `true`).
