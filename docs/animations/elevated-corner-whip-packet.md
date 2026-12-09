# Elevated corner climbs, 23-wrestler elevated corner moves & reversals, corner whips (`11991–11994`) and `BLEND-D9a` lying posture flips (Package K source packet)

Reviewed **2026-12-08** on base `6d934a0f` with **Blender 5.0.1** (both live Blender MCP in a fresh review scene **`VPG Package K Review`**, collection `VPG_PackageKReview`, and headless `/opt/blender/blender -b --factory-startup` for reproducible BVH sweeps and Workbench renders). Headless GLB decoding, CSV joins, 23-wrestler roster enumeration, multi-heading handoffs and Form L (`steve_austin.glb` / `aki_man.glb`) mesh checks follow [IMPLEMENTATION-PLAN.md § Evidence contract between agents](../IMPLEMENTATION-PLAN.md#evidence-contract-between-agents) and the Package B/E/G/H/I/J and continuity packets.

**Rule boundary.** This packet creates files **only** under `docs/animations/elevated-corner-whip-packet.md` and `docs/animations/elevated-corner-whip-packet/`. No file in `src/`, `tests/`, `data/`, `assets/`, `dist/`, `docs/HANDOFF.md`, `docs/IMPLEMENTATION-PLAN.md` or `docs/combat/IMPLEMENTATION-DECISIONS.md` was edited. No repository GLB was modified, no `.blend` file was saved, and Blender's existing `Scene` was untouched. **Zero `raw` fields** appear on any proposed placement. Every clip absent from `nm-engine-animations.csv` and `nm-move-timing.csv` is explicitly marked `UNVERIFIED`.

**Rule-status labels.**
- **Confirmed:** directly measured from repository GLBs, reference CSVs, or engine source code.
- **VPG design:** a proposed project rule where no No Mercy source rule is traced.
- **hypothesis / likely:** a Blender-fitted or continuity-inferred placement (`likely` when inherited from an approved lock-up with low frame-0 error and clean BVH; `hypothesis` when newly fitted or carrying an accepted close-contact overlap exception).
- **UNVERIFIED:** a timing, end-turn, location, or selector stand-in that must carry `// UNVERIFIED` in code once approved.

---

## Artifacts

| File | Purpose |
| --- | --- |
| [`analysis.json`](elevated-corner-whip-packet/analysis.json) | Complete machine-readable evidence: 5,789-GLB embedded-ID index, Part A climb/nearby/release/23-wrestler roster/handoff surveys, Part B `11991–11994` corner whip survey, Part C `BLEND-D9a` joint + Form L mesh + 621-clip corpus sign check, and full Blender 5.0.1 BVH & corner-clearance studies under `blender` |
| [`proposed-catalog-manifest.json`](elevated-corner-whip-packet/proposed-catalog-manifest.json) | Exact proposed additions for `animations.json` (2 new catalog entries + 21 placements, **0 `raw` fields**), `animation-file-map.json` (8 entries), narrow `shared_package_k_pair` schema exception, and 8 `UNVERIFIED` timing stand-ins, each linked to `PK-D*`. Nothing applied |
| [`scripts/glb_tools.py`](elevated-corner-whip-packet/scripts/glb_tools.py) | Pure-Python/numpy GLB decoder (same forward kinematics as `src/data/combat/clips.ts`) |
| [`scripts/pkgk_common.py`](elevated-corner-whip-packet/scripts/pkgk_common.py) | Shared embedded-ID scanner, engine transforms, 4-heading handoff helpers, reference-table loaders, and Form L skinning wrapper (reusing `rig_tools.py` read-only) |
| [`scripts/pkgk_blender.py`](elevated-corner-whip-packet/scripts/pkgk_blender.py) | Reproducible Blender 5.0.1 harness: `run` (BVH sweeps, corner clearance, `recommended_eval`) and `render` (37 Workbench panels across 5 contact sheets), plus live `VPG Package K Review` staging |
| [`scripts/survey.py`](elevated-corner-whip-packet/scripts/survey.py) | Regenerates `analysis.json` and calls `manifest.py` (`PYTHONDONTWRITEBYTECODE=1 python3 -I .../survey.py --blender <study.json>`) |
| [`scripts/manifest.py`](elevated-corner-whip-packet/scripts/manifest.py) | Builds `proposed-catalog-manifest.json` from `analysis.json` and asserts zero `raw` keys |
| [`scripts/build_sheets.py`](elevated-corner-whip-packet/scripts/build_sheets.py) | Stitches raw Workbench PNGs into labelled JPEGs (`--delete-raw` cleans `screenshots/raw/`) |
| [`elevated_climbs_and_handoffs.jpg`](elevated-corner-whip-packet/screenshots/elevated_climbs_and_handoffs.jpg) | Part A: `12099/12100` front climb (`11913/11914 -> Superplex 15600/15601`) and `12101/12102` back climb (`11917/11918 -> Super Back Drop 15698/15699`) at corner `c0` |
| [`elevated_front_moves_23roster.jpg`](elevated-corner-whip-packet/screenshots/elevated_front_moves_23roster.jpg) | Part A: All 9 elevated front corner moves at `[0, 0, 0.64] / 180°` and all 4 front elevated reversals at corner `c0` |
| [`elevated_back_moves_and_reversals.jpg`](elevated-corner-whip-packet/screenshots/elevated_back_moves_and_reversals.jpg) | Part A: All 3 elevated back corner moves at `[0, 0, 0.38] / 0°`, back reversal `15704/15705` at `[0, 0, -0.32] / 0°`, and top-rope perch endings (`15718` & `15704`, `endCode = 9`) |
| [`corner_whips_11991_11994.jpg`](elevated-corner-whip-packet/screenshots/corner_whips_11991_11994.jpg) | Part B: `11991/11992` front-corner pull-out -> re-based `11983/11984` -> `11839` diagonal run, and `11993/11994` blocked/resisted corner whip ending in `12519` |
| [`blend_d9a_lying_flips.jpg`](elevated-corner-whip-packet/screenshots/blend_d9a_lying_flips.jpg) | Part C (`BLEND-D9a`): Form L `steve_austin.glb` / `aki_man.glb` verification of `13540 -> 12877`, `15023 -> 12520/12521/12886`, and large-`|end_turn|` lying spot-checks (`13520`, `13204`) |

**Conventions.** Identical to `src/game/combat/{geometry,animation,pairedMoves}.ts` and Packages B–J: metres, `+Y` up, clips face `+Z`, `rotate(v, yaw)` right-handed about `+Y`, game units = cm (`100 u = 1 m`), engine `endTurn = (csv >= 180 ? 360 - csv : -csv)`. Corner `c0` has rope corner `(2.30, 2.30) m`, post `(2.80, 2.80) m`, rope band `0–1.30 m`, and VPG stuck-in-corner anchor `0.566 m` inside `(2.30, 2.30)` along the inward diagonal (`(1.900, 1.900) m`; code 7 faces `225°` into ring, code 8 faces `45°` into corner). Every handoff was verified at **4 headings (`0°, 90°, 180°, 275°`)** and came out **identical at all four (`identical_at_headings: true`)**.

---

## 1. Executive summary

1. **Full embedded-ID GLB index is 100% clean (Confirmed).** Scanning all **5,789 GLBs** under `assets/animations/` finds **5,789 unique embedded IDs**, **0** `asset.extras.animation_file != animations[0].extras.file` mismatches, and **0** duplicate embedded IDs.
2. **Elevated corner climbs `12099/12100` (front) and `12101/12102` (back) are confirmed and matched to the exact source selector flag `leaps_onto_the_opponent` (`0x00100000`) (Confirmed).**
   - **`12099/12100`** (`81` samples / `80` hf, absent from CSVs → `UNVERIFIED`): starts **5.2 / 1.8 cm** from front corner lock-up `11913/11914` at `[0, 0, 0.70] / 180°`, lifts the receiver onto the top turnbuckle (`y = 1.40 m`) and climbs the actor onto the second ropes (`y = 1.72 m`), aligning **all 9** front elevated moves at **`[0, 0, 0.64] m / 180°`** within **1.7–4.7 cm**.
   - **`12101/12102`** (`113` samples / `112` hf, absent from CSVs → `UNVERIFIED`): starts **0.0 / 0.0 cm** from back corner lock-up `11917/11918` at `[0, 0, 0.38] / 0°`, lifts the back-turned receiver onto the top turnbuckle (`y = 1.39 m`) and climbs the actor (`y = 1.79 m`). **Critical authoring difference:** all 3 back elevated moves (`15698/15699`, `15702/15703`, `15718/15719`) carry `12101/12102`'s shared origin (`p0A.z = +0.35 m`, `p0T.z = +0.25 m`), so they continue at **`[0, 0, 0.38] / 0°`** within **1.1–4.4 cm** ONLY if `12101/12102` runs without root motion (or via `continueWith` re-basing); naive root motion double-counts by **34–39 cm**.
   - Every single elevated corner move in the 23-wrestler Singles + 4-Sandbox union (**12/12**) carries `flags & 0x00100000` (`leaps_onto_the_opponent`), and **0** ground-level corner moves carry it.
3. **Full 23-wrestler Singles + 4-Sandbox elevated corner inventory is exactly 17 pairs (9 front moves, 4 front reversals, 3 back moves, 1 back reversal), with zero continuations and zero unplaced ground-level corner moves (Confirmed).**
   - `15616/15617` (`Frankensteiner rev 1/1`) is **BIN-identical** (`0.00 cm` on every sample) to `15602/15603` (`Superplex rev 1/3`).
   - Four elevated moves/reversals end with the **actor lying on the mat** (`15598` `endCode 20`, `15600` `20`, `15678` `47`, `15606` `20`, `y = 0.14–0.18 m`), requiring the same `landsLying` preservation that Package J added for apron slots `146/152`.
   - Two elevated back clips (**`15718` Super German Suplex** and **`15704` Back rev 1/1**) end with the **actor perched on the top turnbuckle** (`endCode = 9`, `locationCode = 4`, `y = 1.77 m`, **1.8 / 1.5 cm** from `12092` perch!). Conversely, **`15602/15616`** (`Superplex rev 1/3` / `Frankensteiner rev 1/1`) carries `locationCode = 4` in CSV even though the actor lands standing on the mat (`y = 0.85 m`, `endCode = 1`) — a CSV metadata trap flagged in `PK-D7`.
4. **No front-corner break-off release clip exists in all 5,789 GLBs (Confirmed).** `11915/11916` are BIN-identical to flurry reversal 4/4 (`15465/15464`). Among VPG break-off options from `11913/11914`, returning the actor to `48` (`12519`, `31.8 cm`) and the receiver to **`24` (`12056` stuck-in-corner loop, `4.6 cm`!)** is vastly cleaner than direct `48/48` (`46.8 cm` receiver pop) or reusing `11907/11908` (`54.7 cm` receiver pop).
5. **Corner whips `11991–11994` are front-corner only; no back-corner whip exists in all 5,789 GLBs (Confirmed).**
   - **`11991/11992`** (`35` samples / `34` hf, `UNVERIFIED`): starts **3.0 / 3.4 cm** from front corner lock-up `11913/11914`, is **0/35 core-free** at **`[0, 0, 0.70] / 180°` (`likely`)**, pulls the receiver out of the corner, and chains via **`continueWith` re-basing** into standard Irish whip release **`11983/11984`** (`7.0 / 4.4 cm` re-based vs `63.3 / 59.7 cm` as-is!). `11984` launches the receiver into `11839` run (`10.12 u/upd`, `11.3 cm` re-based / `7.2 cm` at loop frame 18) with **`0.0°` deviation** along the inward corner diagonal.
   - **`11993/11994`** (`99` samples / `98` hf, `UNVERIFIED`): identical to `11991/11992` through frame `24`, diverges at frame `25` into a **blocked/resisted corner whip** (matching `11989/11990` over its tail), is **0/99 core-free** at `[0, 0, 0.70] / 180°`, and ends with both wrestlers standing (`12519`, `8.3 / 16.5 cm`, neither running).
6. **`BLEND-D9a` lying posture flips are completely explained and visually proven in Blender 5.0.1 Form L (Confirmed).**
   - **Sign convention is 199–0 unanimous:** across all `621` unique lying-ending clips (`endCode 20–47`) in `nm-move-timing.csv`, all **199** unambiguous angles (`> 15°` from `0°/180°/360°`) agree **199-to-0** with the current engine formula `endTurn = -csv` (mod 360°).
   - **`13540 → 12877` (`165.4°` flip in `T3_knockdown_getup`):** At `endTurn = -164.9°`, `13540 f72` matches `12877 f0` to **`1.64 cm` joint / `1.77 cm` Austin mesh / `1.78 cm` AKI Man mesh** (vs `43.98 cm` at `+164.9°` and `170.88 cm` at `0°`). The real bug is in `src/game/combat/pairedMoves.ts:136–139`: `PairedMoves.update` calls `applyEnding` (`body.yaw += endTurn`) when `length - frame < 2` (`13540` length `73` finishes **2 ticks before** `13539` length `75`, and before `afterUpdate`!), flipping `13540` itself by **164.9° (`170.36 cm` joint / `215.50 cm` mesh)** for 2 ticks before `finish()` snaps `12877` **164.9° back**! Deferring `applyEnding` to `finish()` (matching the existing `crossRope` path on lines 157–160) eliminates the flip completely.
   - **`15023 → 12520` (`178°` flip in `T5_counter_15021_15023`):** `15023` is a looping Crossface submission (`endCode = 0`) whose GLB ends **FACE DOWN** (`front_up = -0.991`, `head_yaw = -161.0°`). `mat.ts` immediate release preserves `posture.faceDown = false`, so `strikePreview.ts:212` falls back to **FACE UP `12520`** (`front_up = +0.999`, `111.28 cm` joint / `119.59 cm` Austin / `125.98 cm` AKI Man — a **178° belly-to-back roll flip**). Switching immediate submission release for face-down holds to **face-down `12521` with a `180°` yaw turn** (or `12886 @ -176°`, `50.77 cm` joint / `65.88 cm` mesh) eliminates both the 178° roll flip and the 161° yaw mismatch.

---

## 2. Part A — Elevated corner climbs (`12099–12102`), 23-wrestler elevated moves/reversals & front-corner release search

### 2.1 Embedded-ID index & `12099–12102` (+ nearby corner/lock-up scan)

All **5,789 GLBs** under `assets/animations/` were scanned by `asset.extras.animation_file` and `animations[0].extras.file`: **0 mismatches**, **0 duplicate IDs** (`analysis.json → embedded_id_index`).

| File | Repository path | Catalog ID | File map | CSV timing | Samples (hf) | 30 Hz | Pelvis f0 → fN (m) | Travel (m) | End front yaw | BIN SHA256 (16) | Role (evidence) |
| ---: | --- | --- | --- | --- | ---: | --- | --- | --- | ---: | --- | --- |
| **12099** | `shared/grappling/lock-up/leaping-onto-the-target-from-the-lock-up-kind-1.glb` | `leaping-onto-the-target-from-the-lock-up-kind-1` | no | **absent (`UNVERIFIED`)** | 81 (80) | ok | `(0, 0.87, 0)` → `(0, 1.72, +0.32)` | `(0, +0.85, +0.32)` | `0.7°` | `e5aadc73ec8918bb` | **Front elevated climb, actor** (`5.2 cm` from `11913` f0; ends on 2nd ropes) |
| **12100** | `unidentified/unnamed/unnamed-12100.glb` | **none** | no | **absent (`UNVERIFIED`)** | 81 (80) | ok | `(0, 0.77, -0.04)` → `(0, 1.40, -0.27)` | `(0, +0.63, -0.23)` | `-1.6°` | `45b1c68c06ff040a` | **Front elevated climb, receiver** (`1.8 cm` from `11914` f0; ends seated on top turnbuckle) |
| **12101** | `shared/grappling/lock-up/leaping-onto-the-target-from-the-lock-up-kind-2.glb` | `leaping-onto-the-target-from-the-lock-up-kind-2` | no | **absent (`UNVERIFIED`)** | 113 (112) | ok | `(0, 0.88, 0)` → `(0, 1.79, +0.34)` | `(0, +0.91, +0.34)` | `2.1°` | `7a17ba1633e79d8e` | **Back elevated climb, actor** (`0.0 cm` from `11917` f0; ends on 2nd ropes) |
| **12102** | `unidentified/unnamed/unnamed-12102.glb` | **none** | no | **absent (`UNVERIFIED`)** | 113 (112) | ok | `(0, 0.94, 0)` → `(0, 1.39, +0.25)` | `(0, +0.45, +0.25)` | `0.7°` | `ae238860adda7084` | **Back elevated climb, receiver** (`0.0 cm` from `11918` f0; ends seated facing post) |

**Nearby ID scan (`12095–12108`, `11913–11920`, `11929–11940`; `analysis.json → part_a.nearby_corner_lockup_scan`):**
- `12095–12098`: solo apron turnbuckle climbs / climb-downs (already verified in Package H Inc 2).
- `12103`: `walk-forward.glb` (engine CSV); `12104`: `unnamed-12104.glb` (61 samples, standing `0.90 → 0.90 m`, `z = -0.44 m`, unmatched to any corner lock-up); `12105`: `ducking-dodge-12105.glb` (engine CSV); `12106–12108`: lying hit reactions (engine CSV).
- `11913–11914` (front corner lock-up), `11915–11916` (BIN-identical to flurry reversal 4/4 `15465/15464`), `11917–11920` (back corner lock-up & release), `11929–11940` (lock-up spins, already catalogued in Package I). **No other elevated corner climb or corner release exists.**

**Blender 5.0.1 BVH & corner `c0` clearance for climbs (`analysis.json → blender.climbs`):**

| Climb pair | Placement (`status`) | Full-clip BVH core frames (max pairs) | Grip / hand frames | Top core part-pairs | Clean `x=0` band | Corner `c0` stuck-anchor clearance (past rope / post min / below mat) | Post-climb world seat & feet at `c0` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **12099 / 12100** (front) | `[0, 0, 0.70]` / `180°` (`likely`, accepted lift overlap) | **45/81** (`max 73`) | **31 / 43** | `head>upper-body` (326), `upper-body>upper-body` (253) | `0.86 m` only (`1` point; pops `16 cm` & loses lift grip) | Actor: `-2.8 cm` (0 f) / `105.2 cm` / `0`<br>Receiver: `15.4 cm` (18 f) / `84.2 cm` / `0` | Actor feet `0.83 m` inside corner at `y = 0.97 m` (2nd rope); receiver seat `0.30 m` inside corner at `y = 1.40 m` |
| **12101 / 12102** (back) | `[0, 0, 0.38]` / `0°` (`likely`, accepted lift overlap) | **34/113** (`max 67`) | **62 / 65** | `head>upper-body` (681), `upper-body>upper-body` (459) | `0.58–0.60 m` (pops `20 cm` off `11917/11918`) | Actor: `36.4 cm` (27 f) / `84.6 cm` / `0`<br>Receiver: `62.7 cm` (69 f) / `32.7 cm` / `0` | Actor feet `0.65 m` inside corner at `y = 1.03 m` (2nd rope); receiver seat `0.32 m` inside corner at `y = 1.39 m` |

### 2.2 Front-corner break-off release search (all 5,789 GLBs)

Every GLB in the repository was checked against `11913` f0 and `11914` f0 (`analysis.json → part_a.front_corner_release_search`):
- **Confirmed absent:** ZERO shared or unidentified front-corner break-off release clip exists.
- **`11915/11916` re-confirmed as duplicates:** BIN SHA-256 `11915 == 15465` (`8f5e95c754307ab9`) and `11916 == 15464` (`548f2f6187adf666`) — flurry reversal 4/4 copies.
- Every other `shared/` or `unidentified/` match within 12 cm of `11913` f0 is already accounted for: `11991/11993` (`2.98 cm`, corner whips), `12083/15595` (`4.96 cm`, reversals), `12099` (`5.24 cm`, elevated climb), `12074` (`5.64 cm`, tree of woe), and move duplicates (`15534`, `15546`, `15684`).

**Quantified VPG break-off options from `11913/11914` at `[0, 0, 0.70] / 180°` (identical at all 4 headings `0°, 90°, 180°, 275°`):**

| Candidate break-off policy | Actor handoff (`11913 → …`) | Receiver handoff (`11914 → …`) | Notes |
| --- | --- | --- | --- |
| **Option A (Recommended, `PK-D6`): Direct `48 / 24`** (`12519` / `12056` stuck loop) | `31.8 cm` (as-is & re-based) | **`4.6 cm`** (as-is & re-based) | Receiver stays leaning in corner (`state 24`, `12056` matches `11914` to `4.6 cm`), attacker releases cleanly to stance (`48`). Matches wrestling physics & minimizes pop |
| **Option B: Direct `48 / 48`** (`12519` / `12519`) | `31.8 cm` | `46.8 cm` as-is / `45.6 cm` re-based | Pops receiver upright out of corner lean in 1 tick; frees defender immediately |
| **Option C: Reuse ring release `11907 / 11908`** at `[0, 0, 0.70]` | `14.9 cm` f0 / `16.7 cm` worst | `54.7 cm` f0 / `55.9 cm` worst | Largest receiver pop (`55 cm` upright snap from corner lean) + `11908` steps backward into turnbuckle ropes |

### 2.3 Full 23-wrestler Singles + 4-Sandbox elevated corner inventory

Scanning `src/data/combat/singlesRoster.ts` (**23** playable Singles wrestlers; `aki-man` borrows `steve-austin`'s moveset) unioned with the **4** Sandbox wrestlers (`the-rock`, `steve-austin`, `undertaker`, `kane`) across corner slots `108–139` (`analysis.json → part_a.roster_23_singles_and_sandbox`):
- **Reversal styles present:** `{0, 2, 3}` (weight classes: `light`, `normal`, `giant` via `andre-the-giant`).
- **Source selector flag:** **12/12** elevated corner moves carry `flags & 0x00100000` (`leaps_onto_the_opponent`); **0** ground-level corner moves carry it.
- **Continuations:** **0** elevated corner moves have a `link_slot`, hold (`0x400`), or pin (`0x200`) continuation.
- **Ground-level corner coverage:** **0** reachable ground-level corner moves across all 23 Singles + 4 Sandbox wrestlers lack a placement (only the unreached `@B @Y((( none ok )))@D` sentinel `13090/13091` in unused Frankensteiner derived slots `119–121`/`124–126` is unplaced).
- **Duplicate proof:** `15616/15617` (`Frankensteiner rev 1/1`) is **BIN-identical** (`0.00 cm` max diff on all samples) to `15602/15603` (`Superplex rev 1/3`).

| Side | Role | Actor / Target | Move name | Slots | Singles-23 count | Sandbox-4 wrestlers | `nm-reversal-variants` styles `0–5` | Samples (CSV len) |
| --- | --- | --- | --- | --- | ---: | --- | --- | --- |
| Front | Move | `15598 / 15599` | Super DDT | `118, 128, 129` | 5 | Kane | `[1,1,1,1,1,2]` → `15602/15604` | `87/96` (`87/95`) |
| Front | Move | `15600 / 15601` | Superplex | `118, 123, 128` | 11 | Rock, Kane | `[1,1,1,1,1,2]` → `15602/15604` | `79/89` (`78/88`) |
| Front | Move | `15614 / 15615` | Frankensteiner | `118, 123, 128, 129` | 9 | — | `[3,3,3,3,3,3]` → `15616` | `81/69` (`81/69`) |
| Front | Move | `15620 / 15621` | Frankensteiner with Kiss | `128` | 1 | — | `[3,3,3,3,3,3]` → `15616` | `100/88` (`99/87`) |
| Front | Move | `15626 / 15627` | Double Underhook Suplex | `123, 129` | 1 | — | `[1,1,1,1,1,2]` → `15602/15604` | `103/89` (`102/88`) |
| Front | Move | `15628 / 15629` | Samoan Drop | `123, 128, 129` | 7 | — | `[1,1,1,1,1,2]` → `15602/15604` | `115/105` (`115/105`) |
| Front | Move | `15630 / 15631` | Super RB | `128, 129` | 3 | Rock | `[1,1,1,1,1,2]` → `15602/15604` | `91/71` (`90/70`) |
| Front | Move | `15632 / 15633` | Super Belly to Belly | `123, 128` | 2 | — | `[1,1,1,1,1,2]` → `15602/15604` | `90/69` (`89/68`) |
| Front | Move | `15678 / 15679` | Super Powerbomb | `128, 129` | 1 | — | `[1,1,1,1,1,2]` → `15602/15604` | `97/97` (`96/96`) |
| Front | Rev | `15602 / 15603` | Superplex rev 1/3 | `120, 125` | 12 | Rock, Kane | (reached by styles `0–4`) | `41/43` (`41/43`) |
| Front | Rev | `15604 / 15605` | Superplex rev 2/3 | `121, 126` | 12 | Rock, Kane | (reached by style `5`) | `45/45` (`45/45`) |
| Front | Rev | `15606 / 15607` | Superplex rev 3/3 | `122, 127` | 12 | Rock, Kane | (allocated slot; unreached by `0–5`) | `109/109` (`108/108`) |
| Front | Rev | `15616 / 15617` | Frankensteiner rev 1/1 (`= 15602/15603`) | `122, 127` | 7 | — | (reached by styles `0–5`) | `41/43` (`41/43`) |
| Back | Move | `15698 / 15699` | Super Back Drop | `134, 136, 138, 139` | 22 | Rock, Austin, Taker, Kane | `[0,0,0,0,0,0]` → `15704` | `123/97` (`123/97`) |
| Back | Move | `15702 / 15703` | Reverse Frankensteiner | `138, 139` | 1 | — | `[0,0,0,0,0,0]` → `15704` | `131/131` (`130/130`) |
| Back | Move | `15718 / 15719` | Super German Suplex | `138, 139` | 2 | — | `[0,0,0,0,0,0]` → `15704` | `150/117` (`149/117`) |
| Back | Rev | `15704 / 15705` | Turnbuckle back rev 1/1 | `135, 137` | 22 | Rock, Austin, Taker, Kane | (reached by styles `0–5`) | `53/53` (`52/52`) |

### 2.4 Blender 5.0.1 BVH placements, corner `c0` clearance & 4-heading handoffs

**Why pose-aligned category placements beat unconstrained zero-core grid optima for elevated moves:**
- All **9** front elevated moves align to the final frame of `12099/12100` (from `[0, 0, 0.70] / 180°`) inside a **0.6 cm** band: `z = 0.640–0.646 m`, `yaw ≈ 180°`, with **1.7–4.7 cm** receiver error. Unconstrained zero-core BVH search finds **0/600** clean points for Frankensteiner, Frankensteiner with Kiss, Samoan Drop and Super Powerbomb (thigh-around-head / over-shoulder carries inherently touch core polygons), and pushing them to `z = 0.80–0.96 m` / `±10°` pops the receiver **16–32 cm** off the turnbuckle and drops hand contact to `0/81`!
- Similarly, all **3** back elevated moves align to the final frame of `12101/12102` (shared origin) inside a **0.3 cm** band: `z = 0.381–0.384 m`, `yaw = 0°`, with **1.1–2.6 cm** receiver error. Pushing Super Back Drop or Super German Suplex to `z = 0.72 m / 15°` pops the receiver **34 cm** toward the post and drops hand contact from **68/123 → 4/123** and **64/150 → 7/150**.
- Therefore, just like back grapples (`[0, 0, 0.39]`) in Package I and `15021/15023` in Package A, the recommended placements use **pose-aligned category placements** (`[0, 0, 0.64] / 180°` front, `[0, 0, 0.38] / 0°` back, `hypothesis` with accepted close-contact grapple overlap), while recording every zero-core alternative where one exists (`analysis.json → blender.elevated_front` / `elevated_back`).

| Move / Reversal | Recommended placement (`status`) | Climb → Move handoff A / R (cm, 4 headings) | BVH core frames (max) | Grip / hand | Corner `c0` max past rope A / R (cm) & min post R (cm) | Actor end (`code@turn`, loc, pose err) | Receiver end (`code@turn`, pose err) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Front elevated moves (all 9): `[0, 0, 0.64]` / `180°` (`hypothesis`, `PK-D3`)** | | | | | | | |
| Super DDT `15598/15599` | `[0, 0, 0.64]` / `180°` (core-free alt: `[0, 0.76]`/`175°`) | `7.4 / 5.9` (`7.2 / 5.4` reb) | `56/96` (`75`) | `75 / 67` | `-3.9 / 21.3` (`72.7`) | **`20 @ +2.8°` (LYING!)**, loc 1, `5.2 cm` | `22 @ +23.9°`, `3.0 cm` |
| Superplex `15600/15601` | `[0, 0, 0.64]` / `180°` (core-free alt: `[0, 0.74]`/`170°`) | `5.6 / 3.1` (`4.2 / 2.4` reb) | `46/89` (`74`) | `53 / 26` | `-3.3 / 19.3` (`80.7`) | **`20 @ +0.4°` (LYING!)**, loc 1, `2.0 cm` | `38 @ +0.4°`, `2.2 cm` |
| Frankensteiner `15614/15615` | `[0, 0, 0.64]` / `180°` (`0/600` clean) | `8.4 / 2.6` (`9.2 / 2.9` reb) | `14/81` (`135`) | `25 / 25` | `-2.1 / 5.0` (`85.2`) | `1 @ 180°`, loc 1, `1.4 cm` | `38 @ +0.4°`, `1.8 cm` |
| Frankensteiner w/ Kiss `15620/15621` | `[0, 0, 0.64]` / `180°` (`0/600` clean) | `8.4 / 2.6` (`9.2 / 2.9` reb) | `15/100` (`160`) | `16 / 18` | `-2.1 / 5.0` (`85.2`) | `1 @ 180°`, loc 1, `3.4 cm` | `38 @ +0.4°`, `2.4 cm` |
| Double Underhook `15626/15627` | `[0, 0, 0.64]` / `180°` (core-free alt: `[0, 0.72]`/`170°`) | `7.5 / 2.0` (`7.8 / 1.9` reb) | `53/103` (`65`) | `34 / 58` | `-3.2 / 4.7` (`56.4`) | `1 @ 180°`, loc 1, `1.4 cm` | `28 @ 0°`, `1.9 cm` |
| Samoan Drop `15628/15629` | `[0, 0, 0.64]` / `180°` (`0/600` clean) | `10.7 / 3.3` (`10.7 / 4.2` reb) | `84/115` (`152`) | `78 / 94` | `2.3 / 17.5` (`75.0`) | `2 @ -92.5°` (kneel), loc 1 | `20 @ +90.4°`, `1.5 cm` |
| Super RB `15630/15631` | `[0, 0, 0.64]` / `180°` (core-free alt: `[0, 0.86]`/`170°`) | `7.6 / 2.0` (`7.8 / 2.0` reb) | `36/91` (`85`) | `43 / 45` | `-4.0 / 5.4` (`85.2`) | `1 @ 180°`, loc 1, `1.4 cm` | `20 @ -119.9°`, `2.4 cm` |
| Super Belly to Belly `15632/15633` | `[0, 0, 0.64]` / `180°` (core-free alt: `[-0.05, 0.70]`/`190°`) | `7.6 / 2.0` (`7.8 / 1.9` reb) | `34/90` (`54`) | `38 / 41` | `-3.1 / 5.9` (`85.2`) | `1 @ 180°`, loc 1, `5.7 cm` | `38 @ +0.4°`, `1.8 cm` |
| Super Powerbomb `15678/15679` | `[0, 0, 0.64]` / `180°` (`0/600` clean) | `4.7 / 3.3` (`3.8 / 3.1` reb) | `55/97` (`153`) | `56 / 61` | `-3.1 / 18.9` (`61.1`) | **`47 @ 180°` (LYING!)**, loc 0, `1.9 cm` | `46 @ -179.6°`, `3.5 cm` |
| **Back elevated moves (all 3): `[0, 0, 0.38]` / `0°` (`hypothesis`, `PK-D4`; shared origin with `12101/12102`!)** | | | | | | | |
| Super Back Drop `15698/15699` | `[0, 0, 0.38]` / `0°` | `6.3 / 4.4` no-RM (`39.2 / 34.3` RM-dbl!) | `52/123` (`94`) | `73 / 68` | `6.9 / 28.7` (`33.6`) | `2 @ -119.9°` (kneel), loc 1 | `39 @ -19.7°`, `2.7 cm` |
| Reverse Frankensteiner `15702/15703` | `[0, 0, 0.38]` / `0°` | `4.9 / 1.1` no-RM (`36.5 / 34.2` RM-dbl!) | `13/131` (`99`) | `32 / 34` | `8.6 / 25.2` (`33.6`) | `1 @ 0°`, loc 1, `1.0 cm` | `38 @ 0°`, `2.0 cm` |
| Super German Suplex `15718/15719` | `[0, 0, 0.38]` / `0°` | `3.9 / 1.4` no-RM (`36.0 / 34.2` RM-dbl!) | `47/150` (`135`) | `60 / 64` | `28.2 / 29.1` (`33.6`) | **`9 @ -0.7°` (PERCH!)**, **loc 4**, **`1.8 cm`** to `12092` | `38 @ -74.9°`, `2.1 cm` |
| **Elevated reversals (all 5, `t9 = 1`, `PK-D5`)** | | **Swap jump Def / Att (cm)** | | | | | |
| Superplex rev 1/3 `15602/15603` | `[0, 0, 1.15]` / `180°` (core-free; `15602` has `+0.43 m` f0 offset!) | `50.4 / 58.6` (pelvis `43.0 / 51.0`) | **`0/43`** (`0`) | `4 / 8` | Mat-safe; `0` below mat | `1 @ +8.4°`, **loc 4 ANOMALY (`y = 0.85 m` mat!)** | `20 @ 0°`, `1.0 cm` |
| Superplex rev 2/3 `15604/15605` | `[0, 0, 0.74]` / `180°` (`0.64`: `14/45` core `max 30`) | `12.8 / 18.5` (pelvis `0.0 / 10.2`) | **`0/45`** (`0`) | `0 / 1` | Mat-safe; `0` below mat | `1 @ 0°`, loc 1, `5.3 cm` | `46 @ 0°`, `1.4 cm` |
| Superplex rev 3/3 `15606/15607` | `[0, 0, 0.64]` / `180°` (sunset-flip carry) | `5.8 / 10.4` (pelvis `0.0 / 1.8`) | `68/109` (`142`) | `60 / 57` | Mat-safe; `0` below mat | **`20 @ -179.6°` (LYING!)**, loc 1, `2.5 cm` | `22 @ -178.9°`, `7.4 cm` |
| Frankensteiner rev 1/1 `15616/15617` | `[0, 0, 1.15]` / `180°` (BIN `= 15602/15603`) | `53.5 / 61.2` (pelvis `43.0 / 51.0`) | **`0/43`** (`0`) | `4 / 8` | Mat-safe; `0` below mat | `1 @ +8.4°`, **loc 4 ANOMALY (`y = 0.85 m` mat!)** | `20 @ 0°`, `1.0 cm` |
| Turnbuckle back rev 1/1 `15704/15705` | `[0, 0, -0.32]` / `0°` (`0.28 m` exact separation; `-0.03` has `max 229` core!) | `33.4 / 37.4` (pelvis `29.2 / 28.1`; drops to ~`5 cm` if defender re-based!) | **`0/53`** (`0`) | `13 / 2` | Mat-safe; `0` below mat | **`9 @ -0.7°` (PERCH!)**, **loc 4**, **`1.5 cm`** to `12092` | `20 @ -19.7°`, `1.4 cm` |

**Three critical Part A runtime catches:**
1. **Shared-origin back climb (`12101/12102 → 15698/15702/15718`):** Because all 3 back elevated moves start at `p0A.z = +0.35 m`, `p0T.z = +0.25 m`, `12101/12102` must hand off with `rootMotion = false` (or `continueWith` re-basing on the move) to get `1.1–6.3 cm` continuity instead of a `34–39 cm` double-counting pop.
2. **Actor landing states (`PK-D7`):**
   - `15598` (Super DDT), `15600` (Superplex), `15678` (Super Powerbomb), and `15606` (Superplex rev 3/3) finish with the **actor lying flat (`endCode 20/47`, `y = 0.14–0.18 m`)** → `moveEndings.ts` must honor `actorState === 49` (not force `48`), matching Package J's `landsLying` rule for apron slots `146/152`.
   - `15718` (Super German Suplex) and `15704` (Back rev 1/1) finish with the **actor perched on the top turnbuckle (`endCode = 9`, `locationCode = 4`, `y = 1.77 m`, `1.5–1.8 cm` from `12092`)** → actor must enter perched top-rope state (`1` with `LOCATION.TOP_TURNBUCKLE` / `12092`), NOT snap down to mat stance `48`.
   - **`15602 / 15616` CSV `locationCode = 4` trap:** Even though `nm-move-timing.csv` stores `location_after_t0_low = 4` on `15602`/`15616`, the GLB ends standing on the mat (`pN = [0.05, 0.85, +1.02]`, `endCode = 1`, `y = 0.85 m`, `feet_y = 0.0 m`). Applying `loc4` (`TOP_TURNBUCKLE`) would wrongly mark a mat-standing wrestler as perched on the top rope! Override `15602`/`15616` end location to ring (`loc1`) (`PK-D7`).
3. **Reversal `f0` pelvis offsets (`15602/15616` `+0.43 m`, `15704` `-0.04 m` vs `15699` `+0.25 m`):** Under standard `PairedMoves.prepare` (no defender re-base), `[0, 0, 1.15] / 180°` (`15602/15616`) and `[0, 0, -0.32] / 0°` (`15704/15705`) are **100% core-free (`0/43`, `0/53`)** and preserve exact inter-body separation, at the cost of the authored `43 / 29 cm` pelvis root shift at `t9 = 1`. Re-basing the reversing defender onto its pre-swap world pelvis eliminates the root shift (`PK-D5`).

![Part A elevated corner climbs and handoffs](elevated-corner-whip-packet/screenshots/elevated_climbs_and_handoffs.jpg)
![Part A all 9 elevated front moves and 4 front reversals](elevated-corner-whip-packet/screenshots/elevated_front_moves_23roster.jpg)
![Part A all 3 elevated back moves, back reversal and perch endings](elevated-corner-whip-packet/screenshots/elevated_back_moves_and_reversals.jpg)

---

## 3. Part B — Corner whip starts (`11991–11994`) & reversals

### 3.1 Identities, CSV absence & exhaustive back-corner whip search

| File | Repository path | Catalog ID | CSV timing | Samples (hf) | Pelvis f0 → fN (m) | Travel (m) | End front yaw | Role (evidence) |
| ---: | --- | --- | --- | ---: | --- | --- | ---: | --- |
| **11991** | `shared/irish-whip/irish-whip-actor-start-kind-2.glb` | `irish-whip-actor-start-kind-2` | **absent (`UNVERIFIED`)** | 35 (34) | `(-0.01, 0.88, 0.01)` → `(-0.58, 0.77, -0.72)` | `(-0.57, -0.11, -0.73)` | `45.3°` | **Front-corner whip start, actor** (`3.0 cm` from `11913` f0; ends `2.9 cm` pel-rel from `11981` end → chains into `11983`) |
| **11992** | `shared/irish-whip/irish-whip-target-11992.glb` | `irish-whip-target-11992` | **absent (`UNVERIFIED`)** | 35 (34) | `(0, 0.78, -0.04)` → `(0, 0.90, +0.58)` | `(0, +0.12, +0.62)` | `-11.0°` | **Front-corner whip start, receiver** (`3.4 cm` from `11914` f0; ends `4.8 cm` pel-rel from `11982` end → chains into `11984`) |
| **11993** | `shared/irish-whip/irish-whip-actor-start-kind-4.glb` | `irish-whip-actor-start-kind-4` | **absent (`UNVERIFIED`)** | 99 (98) | `(-0.01, 0.88, 0.01)` → `(-0.30, 0.90, -1.15)` | `(-0.29, +0.02, -1.16)` | `-35.0°` | **Front-corner blocked/resisted whip, actor** (`0.0 cm` = `11991` f0..24; diverges at `f=25`; tail `≤ 1.4 cm` pel-rel from `11989`; ends standing `12519`) |
| **11994** | `shared/irish-whip/irish-whip-target-11994.glb` | `irish-whip-target-11994` | **absent (`UNVERIFIED`)** | 99 (98) | `(0, 0.78, -0.04)` → `(0, 0.90, +0.42)` | `(0, +0.12, +0.46)` | `-27.3°` | **Front-corner blocked/resisted whip, receiver** (`0.0 cm` = `11992` f0..24; plants & shakes off whip; ends standing `12519`, never runs) |

- **No back-corner whip exists (Confirmed):** Scanning all **5,789 GLBs** against back-corner lock-up `11917` f0 (`< 10 cm`) returns only `11917` (lock-up), `11919` (back release), `12101` (back elevated climb), `15701` (back reversal target), and `15706` (Forearm Smash). Corner whips are strictly **front-corner** (`11913/11914`).
- **Role of `11993/11994` vs whip reversal (Confirmed):** `11993/11994` is **not** a role-swapping whip reversal (neither wrestler ends running; both finish standing in `12519` at `f=98`). Visually in Blender (`corner_whips_11991_11994.jpg` rows 5–6), it is the **resisted / blocked corner whip** (identical to standard ring `11989/11990` after the corner pull-out). A true role-swapped corner whip reversal swaps into standard whip release/start (`PositionPairs.startWhip`) or remains gated (`PK-D9`).

### 3.2 Blender 5.0.1 BVH placements, corner `c0` clearance & 4-heading handoffs

| Pair | Placement (`status`) | Clean `x=0, yaw=180°` band | Core frames (max) | Grip / hand | Corner `c0` clearance (past rope A / R, post min R, below mat) |
| --- | --- | --- | --- | --- | --- |
| **`11991 / 11992`** | **`[0, 0, 0.70]` / `180°` (`likely`, `PK-D8`)** | **`0.70–0.92 m`** (12/12 pts) | **`0/35`** (`0`) | `8 / 30` | Actor: `-5.6 cm` (0 f) / `123.9 cm` / `0`<br>Receiver: `12.4 cm` (25 f, initial lean) / `92.7 cm` / `0` |
| `11991 / 11992` (at ring `0.74`) | `[0, 0, 0.74]` / `180°` | — | `0/35` (`0`) | `7 / 23` | Actor `-8.4 cm` (worse f0 lock-up pop `6.2 cm` vs `3.4 cm`) |
| **`11993 / 11994`** | **`[0, 0, 0.70]` / `180°` (`hypothesis`, `PK-D9`)** | **`0.70–0.92 m`** (12/12 pts) | **`0/99`** (`0`) | `8 / 50` | Same `c0` clearance as `11991/11992`; pulls both cleanly into ring |
| **Chained `11983 / 11984`** (re-based from `11991/11992` f34) | effective `[-0.01, 0, 0.85]` / `180°` (via `continueWith`) | — | `3/26` (`13`, brief f0–2 chest graze) | `12 / 16` | Actor: `-45.1 cm` (0 f) / `209.5 cm` / `0`<br>Receiver: `-18.1 cm` (0 f) / `128.2 cm` / `2` |

**Multi-heading handoff continuity (identical at `0°, 90°, 180°, 275°`; `analysis.json → part_b.handoffs_4_headings`):**

| Handoff | As-is max joint / pelvis (cm) | Re-based (`continueWith`) max joint / pelvis (cm) | Notes |
| --- | --- | --- | --- |
| `11913/11914 → 11991/11992` at `[0, 0, 0.70]` | `3.0 / 3.4` f0 (`10.4 / 9.3` worst) | — (starts at lock-up root) | Inherits front corner lock-up seamlessly (`6.2 cm` at `0.74`) |
| **`11991/11992 → 11983/11984`** (actor / receiver) | **`63.3 / 59.7`** (`61.4 / 57.2` pelvis) | **`7.0 / 4.4`** (`1.0 / 0.0` pelvis) | **MUST use `continueWith` re-basing** (same as `11981/11982 → 11983/11984`) |
| **`11984 → 11839`** whipped run (`12 → 3`) | `29.3` (`21.0` pelvis) | **`11.3`** (`1.0` pelvis; **`7.2 cm`** at loop frame 18) | Exit speed **`10.12 u/upd`**; combined `11992` (`+0.62 m`) + `11984` (`+1.84 m`) = **`+2.46 m`** along exact inward diagonal (**`0.0°` deviation**, aimed straight at opposite corner `c2`!) |
| **`11983 → 12519`** whipper (`48`, `endTurn = 180°`) | `64.8` (`62.6` pelvis) | **`5.8`** (`0.5` pelvis) | Matches Package H Inc 2 `prepareWhipFollowThrough` |
| **`11993/11994 → 12519/12519`** (`48/48`, `0°`) | `8.1 / 17.9` (`1.4 / 4.0` pelvis) | `8.3 / 16.5` (`0.0 / 0.0` pelvis) | Both finish upright facing across ring; neither runs |

![Part B corner whips 11991-11994](elevated-corner-whip-packet/screenshots/corner_whips_11991_11994.jpg)

---

## 4. Part C — `BLEND-D9a` lying posture flips (Blender 5.0.1 Form L visual & geometric verification)

All Part C checks were computed on both the 19-joint catalog skeleton and exact **Form L** skinned meshes (`steve_austin.glb`, 708 verts; `aki_man.glb`, 656 verts) and rendered in Workbench (`blend_d9a_lying_flips.jpg`).

### 4.1 Case 1: `13540 → 12877` (`Belly to Belly Suplex 01` receiver, `endCode = 20`, CSV `end_angle_deg = 164.9°`)

| Test condition | Yaw applied to `12877 f0` | Joint max error vs `13540 f72` (cm) | `steve_austin.glb` Form L max vert (cm) | `aki_man.glb` Form L max vert (cm) | Visual verdict (`blend_d9a_lying_flips.jpg` rows 1–2) |
| --- | ---: | ---: | ---: | ---: | --- |
| **Engine `-end_angle_deg`** | **`-164.9°`** | **`1.64`** | **`1.77`** | **`1.78`** | **Exact single-body overlap** (head, torso, arms, legs coincide; `13540` `head_yaw = +15.2°`, `12877` `179.9° - 164.9° = +15.0°`) |
| Opposite sign `+end_angle_deg` | `+164.9°` | `43.98` | `55.75` | `55.69` | Skewed `30.2°` (`179.9° + 164.9° = -15.2°` vs `+15.2°`) |
| Zero turn `0°` | `0.0°` | `170.88` | `215.95` | `215.76` | Completely reversed head-to-feet (`164.7°` off) |

**Proven root cause of the `165.4°` / `162.16 cm` flip in `T3_knockdown_getup` (`analysis.json → part_c_blend_d9a.case_13540_to_12877.premature_applyEnding_root_cause`):**
- `timing.ts`'s `-164.9°` sign is **100% correct** and `12877` is the **#1 nearest lying pose** of all 28 lying clips (`1.64 cm` vs `#2 12520` at `10.90 cm`).
- The flip is a **`PairedMoves.update` sequencing bug** in `src/game/combat/pairedMoves.ts:136–143`:
  - `13539` (actor) has `length = 75`; `13540` (receiver) has `length = 73` (**2 ticks shorter**).
  - At tick 124 (`13540` frame `72`, `length - frame < 2`), line 138 calls `this.applyEnding(receiver, 13540)` **immediately** (`body.yaw += -164.9°`), **before** line 142's `afterUpdate` (`commitPose()`) and **2 ticks before** `finish()`!
  - Consequently, on ticks 124 & 125 `13540 f72` is drawn **double-rotated by `-164.9°`** (jumping **`170.36 cm` joint / `215.50 cm` Austin mesh** from `f71`, matching the `172.8 cm` `clip_max_step_cm.from` spike recorded in `continuity-and-mat-gaps-packet/analysis.json`!), and then on tick 126 when `finish()` finally switches to `12877`, it **snaps `164.9°` back** (`170.88 cm` / `215.95 cm`)! Even on equal-length moves, calling `applyEnding` before `afterUpdate` commits one wrong-yaw frame.
- **Fix (`PK-D10`):** Defer `applyEnding` into `PairedMoves.finish()` for **all** paired moves (identical to the existing `move.crossRope` fix already on `pairedMoves.ts:157–160`). That collapses the `13540 → 12877` seam from **162.16 cm / 165.4°** to **1.64 cm / ~1.5°**!

### 4.2 Case 2: `15023 → 12520` (`Standing Clothesline Counter part 2` Crossface hold, `endCode = 0`, `repeat = 1`)

`15023` ends **FACE DOWN** (`front_up = -0.991`, `pelvis_y = 0.20 m`, `head_yaw = -161.0°`, left arm pinned in Crossface). Because `15023` has `endCode = 0`, `mat.ts`'s immediate submission release (`normalizeUnpairedPosture`) preserves `posture.faceDown = false`, so `strikePreview.ts:212` falls back to **FACE UP `12520`** (`front_up = +0.999`, `head_yaw = +179.8°`).

| Candidate lying pose & yaw | Target posture (`front_up`, `head_yaw`) | Joint max error vs `15023 f30` (cm) | `steve_austin.glb` Form L max vert (cm) | `aki_man.glb` Form L max vert (cm) | Visual verdict (`blend_d9a_lying_flips.jpg` rows 3–4) |
| --- | --- | ---: | ---: | ---: | --- |
| **Today: `12520 @ 0°`** | **face up** (`+0.999`, `+179.8°`) | `111.28` | `119.59` | `125.98` | **178° roll flip** (belly-down → face-up!) |
| `12520 @ 180°` | face up (`+0.999`, `-0.2°`) | `161.90` | `203.07` | `202.93` | Wrong side AND reversed head-to-feet |
| `12521 @ 0°` | face down (`-1.000`, `+0.1°`) | `163.50` | `206.41` | `206.06` | Right side (face down), but **161° head-to-feet yaw flip!** |
| **`12521 @ 180°`** | **face down** (`-1.000`, `-179.9°`) | **`80.78`** | **`84.01`** | **`90.96`** | **Zero roll flip, head-to-feet aligned** (`18.9°` yaw diff; residual is arm un-trapping from Crossface) |
| `12521 @ -161°` | face down (`-1.000`, `-160.9°`) | `79.07` | `86.87` | `97.07` | Minimal further gain over clean `180°` |
| **`12886 @ -176°`** (#1 of all 28 lying poses) | **face down** (`-0.894`, `-174.1°`) | **`50.77`** | **`65.88`** | **`65.81`** | Closest pose in entire lying library (face down, slightly bent limbs matching Crossface release) |

**Root cause & fix (`PK-D11`):** Immediate submission release on a `repeat = 1, endCode = 0` hold cannot assume `faceDown = false, endTurn = 0`. Deriving the receiver's release posture & yaw from the hold's actual body frame (face-down → `12521` with `180°` yaw turn, or `12886 @ 180°` / clip-derived yaw) eliminates the 178° belly-to-back flip without inventing any new GLB.

### 4.3 Corpus-wide lying `end_turn` sign check & 6-move Form L spot-check

Across all **621** unique lying-ending clips (`endCode 20–47`) in `nm-move-timing.csv`, **199** have an unambiguous turn (`> 15°` away from `0°, 180°, 360°`). The vote is **199-to-0 unanimous** in favor of `timing.ts`'s `-end_angle_deg` convention (**0** `csv_pos`, **0** `zero`, **0** disagreements).

| Clip | Move (role) | `endCode` → lying clip | CSV `end_angle_deg` → Engine `endTurn` | Joint err: Engine / +CSV / 0° (cm) | `steve_austin` Form L: Engine / +CSV / 0° (cm) | `aki_man` Form L: Engine (cm) |
| ---: | --- | --- | --- | --- | --- | ---: |
| `13540` | Belly to Belly Suplex 01 (recv) | `20` → `12877` | `164.9°` → **`-164.9°`** | **`1.64`** / `43.98` / `170.88` | **`1.77`** / `55.75` / `215.95` | **`1.78`** |
| `13520` | Fallaway Slam (recv) | `20` → `12877` | `269.6°` → **`+90.4°`** | **`1.72`** / `172.16` / `121.99` | **`1.93`** / `217.56` / `154.18` | **`2.05`** |
| `13522` | Belly to Back Spin Suplex (recv) | `38` → `12895` | `269.6°` → **`+90.4°`** | **`1.80`** / `172.15` / `121.51` | **`2.00`** / `221.37` / `156.19` | **`1.94`** |
| `13542` | Front Grapple rev 1/1 (recv) | `20` → `12877` | `239.8°` → **`+120.2°`** | **`1.37`** / `148.92` / `148.64` | **`1.45`** / `188.27` / `187.96` | **`1.46`** |
| `13204` | Throat Thrust (recv) | `21` → `12878` | `103.7°` → **`-103.7°`** | **`10.79`** / `165.93` / `130.15` | **`11.78`** / `214.65` / `167.68` | **`13.20`** |
| `13884` | DDT 02 (recv) | `23` → `12880` | `270.4°` → **`+89.6°`** | **`4.18`** / `155.12` / `107.83` | **`5.18`** / `197.92` / `137.34` | **`5.46`** |

![Part C BLEND-D9a lying posture flips](elevated-corner-whip-packet/screenshots/blend_d9a_lying_flips.jpg)

---

## 5. Rule-status summary

| Topic | Confirmed source fact | Approved / proposed VPG design | Hypothesis / fitted placement | UNVERIFIED / unresolved |
| --- | --- | --- | --- | --- |
| Embedded-ID index | 5,789 GLBs, 0 mismatches, 0 duplicate IDs | — | — | — |
| Elevated corner selector | `flags & 0x00100000` (`leaps_onto_the_opponent`) marks 12/12 elevated corner moves and 0 ground moves | Gate climb `12099/12100` (front) / `12101/12102` (back) on `leaps_onto_the_opponent` in corner lock-up | — | Whether a `t9` reversal can fire during the climb vs only at move frame 1 (`PK-D5`) |
| Elevated climbs `12099–12102` | `12099/12100` (81 samp) continues `11913/11914`; `12101/12102` (113 samp) continues `11917/11918` (`0.0 cm`); back moves share origin with `12101/12102` | `12101/12102` runs without root motion (or `continueWith` on back move) to avoid `34–39 cm` pop | `12100` `[0,0,0.70]/180°` (`likely`), `12102` `[0,0,0.38]/0°` (`likely`), accepted lift overlap | Clocks `80/80` and `112/112` absent from CSV (`UNVERIFIED`) |
| Elevated moves (12) & reversals (5) | All 17 pairs have CSV timing rows; `15616/15617` BIN `= 15602/15603`; zero continuations; `15598/15600/15678/15606` actor ends lying; `15718/15704` actor ends perched (`endCode 9, loc 4`) | Extend `landsLying` in `moveEndings.ts` to elevated actor-lying codes; route `endCode 9, loc 4` to top-rope perch; override `15602/15616` `loc 4` anomaly to mat (`loc 1`) | Front moves `[0,0,0.64]/180°`, back moves `[0,0,0.38]/0°`, revs `[0,0,1.15]/180°`, `[0,0,0.74]/180°`, `[0,0,0.64]/180°`, `[0,0,-0.32]/0°` (`hypothesis`, zero `raw`) | Whether `t9` swap re-bases defender root for `15602/15616` & `15704` (`PK-D5`) |
| Front-corner release | No shared release clip exists in 5,789 GLBs (`11915/11916` = flurry rev 4/4) | Direct `48 / 24` (`12519` / `12056`, `4.6 cm` receiver jump) (`PK-D6`) | — | No No Mercy clip; `48 / 24` is VPG design |
| Corner whips `11991–11994` | Front-corner only (0 back-corner whip clips in 5,789 GLBs); `11991/11992` chains into `11983/11984 → 11839` along `0.0°` inward diagonal; `11993/11994` is blocked/resisted whip ending in `12519` | `continueWith` re-basing `11991/11992 → 11983/11984`; keep `11993/11994` for resisted/blocked whip or deferred (`PK-D8/D9`) | `11992` `[0,0,0.70]/180°` (`likely`, `0/35` core), `11994` `[0,0,0.70]/180°` (`hypothesis`, `0/99` core) | Clocks `34/34` & `98/98` absent from CSV (`UNVERIFIED`); no traced selector for `11993/11994` |
| `BLEND-D9a` lying flips | `timing.ts` `-end_angle_deg` confirmed **199–0**; `13540 → 12877` is `1.64 cm` (`1.77 cm` Austin); `15023` is face-down (`-0.991`) with `endCode = 0` | Defer `PairedMoves.applyEnding` to `finish()` (`PK-D10`); face-down hold release uses `12521 @ 180°` or `12886 @ 180°` (`PK-D11`) | — | Immediate-release yaw/pose rule for `endCode = 0` holds is VPG design (`UNVERIFIED`) |

---

## 6. User decisions required before Stage 2 integration (`PK-D1` – `PK-D12`)

- **`PK-D1` — Front elevated corner climb `12099 / 12100`:**
  - **Recommended:** Add catalog entry `elevated-corner-climb-front-target-12100`, map `12099/12100`, place `12100` at **`[0, 0, 0.70] / 180°` (`likely`, accepted lift overlap `45/81`)** under narrow `shared_package_k_pair` (zero `raw`), use `UNVERIFIED` stand-in clocks `80/80`, and gate entry on `record.flags & 0x00100000` (`leaps_onto_the_opponent`) in front corner lock-up.
  - *Alternative:* Keep elevated front corner moves gated until further climb-reversal rules are traced.

- **`PK-D2` — Back elevated corner climb `12101 / 12102` & shared-origin handoff:**
  - **Recommended:** Add catalog entry `elevated-corner-climb-back-target-12102`, map `12101/12102`, place `12102` at **`[0, 0, 0.38] / 0°` (`likely`, accepted lift overlap `34/113`)**, use `UNVERIFIED` stand-in clocks `112/112`, and play `12101/12102` with `rootMotion = false` (or `continueWith` on the incoming back elevated move) so the shared-origin back moves (`p0A.z = +0.35`, `p0T.z = +0.25`) hand off at **1.1–6.3 cm** instead of popping **34–39 cm**.
  - *Alternative:* Run `12101/12102` with `rootMotion = true` and subtract `f0` pelvis offset via `continueWith` on both halves of the back elevated move.

- **`PK-D3` — Placement of all 9 elevated front corner moves (`23-wrestler` union):**
  - **Recommended:** Apply the unified pose-aligned category placement **`[0, 0, 0.64] / 180°` (`hypothesis`, accepted close-contact grapple overlap)** to all 9 front elevated moves (`15598/15599`, `15600/15601`, `15614/15615`, `15620/15621`, `15626/15627`, `15628/15629`, `15630/15631`, `15632/15633`, `15678/15679`), giving **2.0–5.9 cm** receiver handoff from `12099/12100` and full grip/hand contact.
  - *Alternative:* Use individual core-free placements (`0.72–0.86 m / 170°–190°`) for the 5 moves that have them (accepting `10–22 cm` pop + `10°` twist) and `[0, 0, 0.64] / 180°` only for the 4 moves with `0/600` clean points.

- **`PK-D4` — Placement of all 3 elevated back corner moves (`23-wrestler` union):**
  - **Recommended:** Apply the shared-origin category placement **`[0, 0, 0.38] / 0°` (`hypothesis`, accepted close-contact grapple overlap)** to all 3 back elevated moves (`15698/15699`, `15702/15703`, `15718/15719`), giving **1.1–4.4 cm** receiver handoff from `12101/12102` and `32–73` grip frames.
  - *Alternative:* Use individual low-core placements (`0.50–0.72 m / ±15°`), accepting a `12–34 cm` pop toward the post and losing 90% of hand contact.

- **`PK-D5` — Placements & `t9` swap policy for all 5 elevated corner reversals:**
  - **Recommended:** Place **`15602/15603` & `15616/15617`** at **`[0, 0, 1.15] / 180°`** (`0/43` core), **`15604/15605`** at **`[0, 0, 0.74] / 180°`** (`0/45` core), **`15606/15607`** at **`[0, 0, 0.64] / 180°`** (`68/109` sunset-flip carry), and **`15704/15705`** at **`[0, 0, -0.32] / 0°`** (`0/53` core, exact `0.28 m` separation), all `hypothesis`, firing `t9` at move frame 1 (after the climb completes). Optionally re-base the reversing defender's root on `15602/15616` (`+0.43 m`) and `15704` (`-0.29 m`) to remove the authored root shift at swap.
  - *Alternative:* Keep standard `PairedMoves.prepare` with no defender re-base (preserving the `43 cm` / `29 cm` authored swap shifts while remaining 100% core-free).

- **`PK-D6` — Front-corner break-off release from `11913 / 11914`:**
  - **Recommended:** Implement **direct `48 / 24`** break-off (actor → `48` `12519` `31.8 cm`, receiver returns to `24` `12056` stuck-in-corner loop at **`4.6 cm`**), clearly marked `// UNVERIFIED` (VPG design, since no front-corner release clip exists in all 5,789 GLBs).
  - *Alternative:* Implement direct `48 / 48` (`46.8 cm` receiver pop) or keep front-corner break-off as an explicit gap.

- **`PK-D7` — Elevated corner end-posture & location rules (actor-lying, actor-perch, and `15602/15616` `loc4` anomaly):**
  - **Recommended:** (a) Extend `moveEndings.ts`'s `landsLying` check to honor `actorState === 49` on elevated corner moves/reversals whose actor `endCode` is lying (`15598`, `15600`, `15678`, `15606`); (b) route `endCode = 9` + `locationCode = 4` (`15718` Super German Suplex & `15704` Back rev 1/1) to the perched top-turnbuckle state (`1` + `LOCATION.TOP_TURNBUCKLE` / `12092`); (c) add an explicit `// UNVERIFIED` override treating **`15602` / `15616`** (`endCode = 1`, `pN.y = 0.85 m` mat standing) as `locationCode = 1` (ring) rather than CSV's erroneous `4`.
  - *Alternative:* Follow raw CSV `locationCode = 4` on `15602/15616` (causes wrong top-rope location on a mat-standing wrestler).

- **`PK-D8` — Front-corner Irish whip `11991 / 11992 → 11983 / 11984 → 11839`:**
  - **Recommended:** Map `11991/11992`, place `11992` at **`[0, 0, 0.70] / 180°` (`likely`, `0/35` core)** with `UNVERIFIED` clocks `34/34`, trigger on `C-Down` from front corner lock-up (`11913/11914`), and chain via **`continueWith` re-basing** into `11983/11984` (`7.0 / 4.4 cm`) → `48` (`12519`) / `3` (`11839` run along exact `0.0°` inward diagonal toward opposite corner). Keep back-corner whip explicitly unavailable (no clip exists).
  - *Alternative:* Defer corner whips or chain without `continueWith` (causes `60–63 cm` pop).

- **`PK-D9` — Resisted/blocked corner whip `11993 / 11994` & corner whip reversal rule:**
  - **Recommended:** Catalog & map `11993/11994` at **`[0, 0, 0.70] / 180°` (`hypothesis`, `0/99` core)** with `UNVERIFIED` clocks `98/98`, and either (a) play it as the `// UNVERIFIED` corner-whip defense/block outcome when a defender wins the whip roll (both return to `48/48` standing, matching `11993/11994`'s visual motion), OR (b) keep `11993/11994` catalogued-only while routing a reversed corner whip through standard role-swapped `PositionPairs.startWhip` once `11991/11992` pulls clear of the corner.
  - *Alternative:* Do not add `11993/11994` to the runtime preload yet; keep only `11991/11992` active.

- **`PK-D10` — `BLEND-D9a` Fix 1: Defer `PairedMoves.applyEnding` to `finish()` (`13540 → 12877`):**
  - **Recommended:** Move `this.applyEnding(...)` out of `PairedMoves.update` (line 138) into `PairedMoves.finish()` for **all** paired moves (matching the existing `move.crossRope` path on lines 157–160). This keeps `timing.ts`'s 199–0 confirmed `-end_angle_deg` sign untouched and eliminates the `170.4 cm` / `164.9°` premature flip inside `13540` (and every other unequal-length or turned paired move).
  - *Alternative:* Keep `applyEnding` in `update` (leaves the `165°` flip bug intact on `13540 → 12877` and all unequal-length paired moves).

- **`PK-D11` — `BLEND-D9a` Fix 2: Immediate submission release posture & yaw (`15023 → 12520/12521`):**
  - **Recommended:** When `Mat` executes an immediate release from a looping `endCode = 0` hold whose receiver clip ends face-down (such as `15023`, `front_up = -0.991`, `head_yaw = -161°`), derive the receiver's `faceDown` flag and `180°` release yaw from the hold clip's body frame so `15023` exits to **`12521 @ +180°`** (`80.8 cm`, face-down → face-down, aligned) — or optionally **`12886 @ +180°`** (`51 cm`, closest face-down pose) — instead of flipping 178° belly-to-back into face-up `12520`.
  - *Alternative:* Keep `15023 → 12520` as an accepted flip exempted by DEV-06's posture-flip guard.

- **`PK-D12` — `shared_package_k_pair` schema exception:**
  - **Recommended:** Add a narrow `shared_package_k_pair` schema exception in `animations.schema.json` covering strictly `[12100, 12102, 11992, 11994]` (forbidding `raw`), following the exact pattern of `shared_increment_2_pair`, `shared_package_i_pair`, `shared_package_j_pair` and `shared_ground_drag_pair`.
  - *Alternative:* Omit `11994` if `PK-D9` defers `11993/11994`.
