# Back and corner lock-ups, turnbuckle moves and 108/109 grab counters (Package I source packet)

Reviewed **2026-11-27** on top of `0804eb00` with Blender 5.0.1 through Blender MCP (addon 1.8,
protocol 15). The review scene is a new one, **`VPG Package I Review`** (collection
`VPG_PackageIReview`). The heavy BVH sweeps and the Workbench renders ran in the same Blender 5.0.1
build in background mode (`/opt/blender/blender -b --factory-startup`, nothing saved), with the
same harness. A headless GLB/CSV survey supplies identities, timing, roster joins and handoffs.
Methodology, coordinate conventions, BVH core-overlap criteria and layout follow
[IMPLEMENTATION-PLAN.md § Evidence contract between agents](../IMPLEMENTATION-PLAN.md#evidence-contract-between-agents)
and the Package B/E/G/H packets, starting with the
[ordinary grapple source packet](ordinary-grapple-source-packet.md).

**Rule boundary.** This packet changes no catalog, map, schema, loader, test, runtime, `dist/` or
combat-spec file. No repository GLB was edited and no `.blend` was saved. Only the new scene was
created; `Scene`, `VPG Ordinary Grapple Review`, `VPG Recovery Clip Review`, `VPG Mat Source Review`,
`VPG Ring Positions Review` and `VPG Ring Positions Inc2 Review` were not touched.

Verified source facts and VPG proposals are kept apart (§6). Every placement, timing stand-in, end
turn, anchor and selector proposed here needs user approval (§7) and an `UNVERIFIED` marker in code.
**No proposed placement carries `raw`.** Every clip without a CSV row is labelled `UNVERIFIED`.

## Artifacts

| File | Purpose |
| --- | --- |
| [`analysis.json`](back-corner-counter-packet/analysis.json) | 140 surveyed GLBs: identities, byte/sample equality, CSV joins, roster slots, pose identity, kinematics, end facing, all handoffs at four headings, the category alignment survey (175 pairs), and the condensed Blender study under `blender` |
| [`proposed-catalog-manifest.json`](back-corner-counter-packet/proposed-catalog-manifest.json) | Exact proposed entries for `animation-file-map.json`, a needed catalog entry, `animations.json` placements and the timing/end-turn stand-ins, each tied to a §7 decision. Nothing is applied |
| [`scripts/glb_tools.py`](back-corner-counter-packet/scripts/glb_tools.py) | Headless GLB decoder (same forward kinematics as `src/data/combat/clips.ts`), copied unchanged from the Package H packets |
| [`scripts/pkgi_common.py`](back-corner-counter-packet/scripts/pkgi_common.py) | Shared numpy transforms (placement, frame-0 alignment, lock-up/t9/end handoffs) and the id → path map, used by both the survey and Blender |
| [`scripts/pkgi_review.py`](back-corner-counter-packet/scripts/pkgi_review.py) | Blender 5.0.1 harness: GLB import, skinned-mesh caching, BVH contact, the sweep jobs, corner clearance, the elevated-anchor solve, live display (`show_members`) and the contact-sheet plan |
| [`scripts/recommend.py`](back-corner-counter-packet/scripts/recommend.py) | The explicit rules that turn the Blender study into the recommended placements (used by both the harness and the survey) |
| [`scripts/survey.py`](back-corner-counter-packet/scripts/survey.py) | `python3 -I docs/animations/back-corner-counter-packet/scripts/survey.py [--blender <study.json>]` regenerates both JSON files (about 15 s) |
| [`scripts/manifest.py`](back-corner-counter-packet/scripts/manifest.py) | Builds the proposed manifest from `analysis.json` |
| [`scripts/build_sheets.py`](back-corner-counter-packet/scripts/build_sheets.py) | Stitches the raw renders into the JPEG sheets; `--delete-raw` removes them |
| [`back_lockup_and_release.jpg`](back-corner-counter-packet/screenshots/back_lockup_and_release.jpg) | `11909/11910` and `11911/11912` at `[0, 0, 0.70]` / 0°, and the strong back-grab contact |
| [`back_moves_catalog_vs_category.jpg`](back-corner-counter-packet/screenshots/back_moves_catalog_vs_category.jpg) | Atomic Drop and Sideslam at the catalog `[0, 0, 0.16]` against the pose-aligned `[0, 0, 0.39]`; Sleeper Hold; reversal `84` |
| [`corner_lockups_and_moves.jpg`](back-corner-counter-packet/screenshots/corner_lockups_and_moves.jpg) | Corner c0 in world coordinates: `11913/11914`, Shoulder Thrusts, Knee Strikes, the style-0 t9 swap, `11917/11918`, `11919/11920` and Forearm Smash `130` |
| [`corner_elevated_moves.jpg`](back-corner-counter-packet/screenshots/corner_elevated_moves.jpg) | Superplex and Super Back Drop starting on the turnbuckle, with the ground-level lock-up they replace drawn in grey |
| [`grab_block_counter_107_108_109.jpg`](back-corner-counter-packet/screenshots/grab_block_counter_107_108_109.jpg) | `107` block variants, the grab contact, and `108/109` at `[0, 0, 0.62]` / 180° |

**Conventions** (as in `src/game/combat/animation.ts`, `pairedMoves.ts` and the earlier packets):
- Placements are in metres; contact distances are in game units (1 unit = 1 cm).
- +Y is up and a clip starts facing +Z. `rotate(v, yaw)` is right-handed about +Y and `bearing(v) = atan2(x, z)`.
- A placement is the receiver root relative to the actor root, in actor-local metres, plus a yaw.
  `PairedMoves.prepare` and `Reversals.startGrabCounter` snap the receiver to it.
- Engine end turn = **−`end_turn_units` × 360 / 4096** (`cc155344`).
- Handoffs use `AnimationPlayer` root-motion semantics. *As-is* means the next clip draws its frame 0
  at the body root. *Re-based* means its frame-0 pelvis is put on the previous final pelvis, as
  `continueWith` does. Every handoff was measured at headings **0°, 90°, 180° and 275°**, and every
  number came out identical at all four (`identical_at_headings` in `analysis.json`).
- Ring geometry (`nm-ring-geometry.csv`): ropes 230, rope corner (230, 230), post (280, 280), rope band
  0–1.30 m above the mat. The stuck-in-corner root sits **56.6 units** inside the corner on the
  diagonal (`locomotion.ts enterPositionalStun`). Code 7 (`12056`) faces the ring; code 8 (`12057`)
  faces the corner.
- BVH sets: *core* = pelvis, lower-abdomen, upper-body, neck, head and upper legs on both bodies.
  *Grip* = arm faces against the other body's torso. *Hand* = actor hand/forearm faces touching any
  receiver face.

---

## 1. Executive summary

1. **Identities are clean.** All 140 surveyed GLBs carry `asset.extras.animation_file ==
   animations[0].extras.file` and the expected id, on a 30 Hz time base. None of the lock-up candidates
   (`11909–11934`, `12438`) has a row in `nm-engine-animations.csv` or `nm-move-timing.csv`. The
   `107/108/109` clips do have rows.
2. **Back lock-up `[0, 0, 0.70]` m / 0° is confirmed.**
   - Lock-up `11909/11910` is core-free from z = 0.67 and release `11911/11912` from z = 0.69
     (x = 0, yaw 0°). At 0.70 they are `0/31` and `0/39` core frames, with grip on `31/31` and `19/39`.
   - `11910`'s authored z = −0.29 m pelvis puts the target pelvis **0.41 m** ahead of the actor's.
   - The release target turns **177.7°** and ends facing the actor (2.3° error) in `12519`. It needs
     an engine end turn of **+180°**, and re-basing: as-is 29.3 cm, re-based 2.8 cm.
3. **CRITICAL CHECK: the catalog back-move placement `[0, 0, 0.16]` / 0° is disproved.**
   - It overlaps on **all 14** checked Austin/Rock/Undertaker/Kane back moves: 87–178 core face
     pairs on 6–86 frames, dominated by pelvis-to-pelvis interpenetration (up to 1,435 pairs per clip).
     It also pops the receiver **22.6–28.8 cm** out of the lock-up (36.8 cm for Falling Back Drop).
   - Frame-0 alignment to the lock-up receiver puts the moves at **`[0, 0, 0.35–0.41]`**: 12 of 14
     within 1.0–4.7 cm of receiver error, Historic Back Drop at 9.6 cm, and Falling Back Drop
     (z 0.33) a 40 cm authoring outlier.
   - A survey of all **76 lock-up-entry back-grapple pairs** in the catalog (the other 27 are part-2
     continuations) gives **z 0.32–0.41**, with 62 of them within 5 cm.
   - Proposal: `[0, 0, 0.39]` / 0° (`hypothesis`).
4. **The corner lock-ups are identified by pose, not by name.**
   - **Front:** actor **`11913`** is uncatalogued (`unidentified/named-by-similarity/front-special-grapple-11913.glb`).
     Its target **`11914`** sits 2.4 cm from the code-7 stuck loop `12056`. Every front corner move
     starts 1–8 cm from this pair.
   - **Back:** **`11917/11918`** (kind 7); `11918` is 4.5 cm from the code-8 loop `12057`.
     Turnbuckle-back Forearm Smash frame 0 is identical (0.0 cm).
   - **Back release:** **`11919/11920`** (kind 10).
   - **No front corner release exists in the shared clips:** `11915/11916` are byte copies of flurry
     reversal 4/4.
   - Kind 8 and kind 4 are the **apron** lock-ups (1.5–3.6 cm to the slot 145–151 moves), and `12438`
     matches nothing.
5. **Corner placements:**
   - The front lock-up is core-free from `[0, 0, 0.70]` / 180°, with grip 31/31. All seven sandbox
     flurry moves align there within 1.1–1.7 cm (Walk on The Rope 10.1 cm), as do 29 of the 33
     ground-level front-turnbuckle pairs in the catalog (z 0.693–0.724). The other four are the t9
     reversals.
   - The back lock-up and its release are core-free from **`[0, 0, 0.38]`** / 0°.
   - At the VPG stuck anchor everything stays inside the ring apart from the cornered receiver
     leaning 5–14 cm into the ropes (back: 26–32 cm over the top rope).
6. **The superplex family and Super Back Drop start on the turnbuckle.**
   - The actor's pelvis is at 1.70–1.79 m with its feet on the second ropes; the receiver is seated
     at 1.40 m.
   - They pop **86–128 cm** out of the ground-level lock-up, and the receiver root must move
     **0.70–0.88 m** from the stuck anchor, to 0.21–0.38 m *past* the rope corner. This needs a
     decision (§7.11).
   - It matters because Super Back Drop fills back-corner slots 134/136/138/139 for all four
     wrestlers.
7. **t9 swaps (all records have reversal frame 1).**
   - Flurry reversals continue at **3–5 cm defender / 10–16 cm attacker**.
   - The style-0 reversal reached by all four sandbox wrestlers (flurry 3/4) swaps cleanly from all
     seven flurry moves: defender 3.7–8.9 cm (Walk on The Rope 21.4), attacker 11.9–22.5 cm.
   - The superplex reversal 1/3 that style-0 defenders reach pops the defender **50 cm**, because of
     an authored +0.43 m pelvis offset.
8. **107/108/109.**
   - `11877 = 11878`, `11879 = 11880`, `11858 = 11881` and `11859 = 11882` are **byte-identical
     animation data**: same BIN chunk, only 3–4 identity JSON fields differ, 0.0 cm on every sample,
     identical CSV rows. So the `#1/#2` selector cannot change what plays.
   - `108/109` is core-free from `[0, 0, 0.62]` / 180°.
   - The grabber's zero-pop placement depends on the contact distance (z ≈ separation − 0.03 m).
   - Exits are verified: `11858 → 48` at 3.4–3.6 cm; `11859 → 51` doubled over (end code 3, not 50)
     at 9.2–11.4 cm.

---

## 2. Identity, timing and roster inventory

### 2.1 Lock-up, release and spin clips

| File | Catalog id | In file map | CSV timing | Samples (hf) | Root travel (m) | Loop wrap (cm) | Frame-0 pelvis (m) | Identity (evidence) |
| ---: | --- | --- | --- | ---: | --- | ---: | --- | --- |
| 11909 | `lock-up-actor-kind-3` | no | **absent** | 31 (30) | (0.01, 0.00, 0.00) | 1.5 | (0, 0.78, 0) | back lock-up loop, actor behind |
| 11910 | `lock-up-target-kind-3` | no | **absent** | 31 (30) | (0.00, 0.01, 0.01) | 2.2 | (0, 0.80, **−0.29**) | back lock-up loop, target in front |
| 11911 | `lock-up-actor-kind-9` | no | **absent** | 39 (38) | (0.00, 0.11, −0.55) | — | (0, 0.78, 0) | back release, actor steps back |
| 11912 | `lock-up-target-kind-9` | no | **absent** | 39 (38) | (0.00, 0.09, +0.77) | — | (0, 0.81, −0.28) | back release, target breaks free and turns 177.7° |
| 11913 | **none** (unidentified) | no | **absent** | 31 (30) | 0 | 1.1 | (0, 0.88, 0) | **corner front lock-up, actor** |
| 11914 | `stuck-in-the-corner-11914` | no | **absent** | 31 (30) | 0 | 1.3 | (0, 0.77, −0.04) | **corner front lock-up, target** (2.4 cm from `12056`) |
| 11917 | `lock-up-actor-kind-7` | no | **absent** | 25 (24) | 0 | 1.0 | (0, 0.88, 0) | **corner back lock-up, actor** |
| 11918 | `lock-up-target-kind-7` | no | **absent** | 25 (24) | 0 | 1.2 | (0, 0.94, 0) | **corner back lock-up, target** (4.5 cm from `12057`) |
| 11919 | `lock-up-actor-kind-10` | no | **absent** | 43 (42) | (0.00, 0.02, −1.49) | — | (0, 0.88, −0.01) | corner back release, actor backs off |
| 11920 | `lock-up-target-kind-10` | no | **absent** | 43 (42) | (0.01, −0.04, 0.05) | — | (0, 0.94, 0) | corner back release, target stands and turns −177.1° |
| 11929 / 11930 | `kind-5` | no | **absent** | 21 / 21 | actor (−0.22, −0.12, +0.89) | — | — | front → back spin, actor ends behind |
| 11937 / 11938 (= 11939 / 11940) | `kind-6` | no | **absent** | 21 / 21 | target (−0.22, −0.10, +0.82) | — | — | front → back spin, target ends behind |
| 11933 / 11934 | `kind-13` | no | **absent** | 31 / 31 | both −0.39 x; target +0.43 z | — | — | back → front spin |
| 11921–11924 | `kind-8` / `kind-11` | no | absent | 31 / 31, 17 / 34 | — | 2.8 / 2.9 | — | apron lock-up (defender on the apron, 145–147) |
| 11925–11928 | `kind-4` / `kind-12` | no | absent | 31 / 31, 41 / 35 | — | 2.1 / 2.2 | — | apron lock-up (attacker on the apron, 149–151) |
| 12438 | `lock-up-12438` | no | absent | 31 | (0, −0.10, −0.03) | 26.1 | — | unresolved (≥ 36 cm from every candidate frame 0) |

The release and spin clips share their predecessor's origin: `11911/11912` start 1.6/4.5 cm from
`11909/11910` frame 0, and `11919/11920` start 1.0/0.0 cm from `11917/11918`.

### 2.2 107 grapple block and 108/109 grab counter (byte and sample level)

| Files | Whole GLB identical | BIN chunk identical | JSON fields differing | Decoded max joint, all samples | CSV rows |
| --- | --- | --- | --- | ---: | --- |
| 11877 vs 11878 (`kind-2` vs `kind-1`) | no | **yes** | 4 (identity, name) | **0.0 cm** | both 19 updates, end 1 → 48, turn 0, travel 75 |
| 11879 vs 11880 (`#1` vs `#2`) | no | **yes** | 3 (identity) | **0.0 cm** | both 15, end 1 → 48 |
| 11858 vs 11881 (counter `#1` / `#2`) | no | **yes** | 3 (identity) | **0.0 cm** | both 17, end 1 → 48, turn 0 |
| 11859 vs 11882 (countered `#1` / `#2`) | no | **yes** | 3 (identity) | **0.0 cm** | both 17, **end 3 → 51 doubled over**, `end_turn` −4 units (engine +0.35°) |
| 11877 vs 11879 | no | no | 88 (different accessor layout) | — (20 vs 15 samples) | 19 vs 15 |
| 11937/11938 vs 11939/11940; 12050 vs 12051 | no | yes | 4 | 0.0 cm | — |
| 11915 / 11916 vs 15465 / 15464 (flurry reversal 4/4) | no | yes | 4 | 0.0 cm | — |

- The only differences are `asset.extras.animation_file`, `animations[0].extras.file`, `extras.path`
  and sometimes `animations[0].name`. So the `#1/#2` "variants" are duplicate source entries.
- The GLB travel is backward: −0.74 m (`11877/11878`) and −0.69 m (`11879/11880`). The CSV's
  `travel_z_forward = 75 / 69` is the magnitude. `11878` and `11879` differ by 11.0 cm at frame 0 and
  both end in `12519` (1.3 / 2.3 cm).
- `nm-player-states.csv`: state **107** "leaves to 108/109 if a grab connects while B2 ≤ 4 (B2 counts
  up from 0); else 48", timing rule "anim 11877/11878 (0x2E65/0x2E66)". **108** is the counter actor,
  **109** the countered grabber; both are entered from `80` connect.
- The task's "receiver endCode 3 → 50/51": the CSV maps code 3 to **51** only. Code 4 → 50. `11859`
  ends 10.8 cm from `12562` (51) and 63.7 cm from `12519`.

### 2.3 Roster: Rock, Steve Austin, Undertaker, Kane (`nm-resolved-movesets.csv`)

All four have **reversal style 0** and weight class *normal*. So in a four-wrestler sandbox the giant
slots `161/162` are never reached, the flurry reversal is always **3/4** (n = 2), and the superplex
reversal is always **1/3** (n = 1).

| Slot | The Rock | Steve Austin | Undertaker | Kane |
| ---: | --- | --- | --- | --- |
| 73 / 74 | Falling Back Drop `14380` | Falling Back Drop | Falling Back Drop | Sideslam `14434` |
| 75 / 76 | Shin Breaker 01 `14442` | Forearm Smash `14440` | Forearm Smash | Shin Breaker 01 |
| 77 / 78 | Surfboard Stretch `14404` | School Boy `14414` | Abdominal Stretch `14394` | Sleeper Hold `14384` |
| 79 / 80 | Atomic Drop `14382` | Big Clothesline `14482` | Shin Breaker 01 | Big Clothesline |
| 81 / 83 | Reverse DDT 02 `14480` | Rear Naked Choke `14618` | Reverse DDT 02 | Reverse Suplex `14432` |
| 84 | Counter Elbow Strike `14763` | same | same | same |
| 85 | Counter Grapple `14767` | Counter Groin Kick `14761` | Counter Russian Leg Sweep `14769` | Counter Russian Leg Sweep |
| 108 | Shoulder Thrusts `15572` | Shoulder Thrusts | Eye Rake on Ropes `15532` | Shoulder Thrusts |
| 113 | Knee Strikes `15562` | 10 Punch `15520` | Knee Strikes | Knee Strikes |
| 118 | Foot Choke `15510` | Knee Strikes | Foot Choke | Foot Choke |
| 123 | **Superplex** `15600` | Mudhole Stomping `15558` | Walk on The Rope `15560` | **Superplex** |
| 128 (special) | **Super RB** `15630` | Mudhole Stomping | Walk on The Rope | **Super DDT** `15598` |
| 109–112, 114–117, 119–122 (+124–127 Austin/Undertaker) | flurry reversals 1/4–4/4 (`15468`, `15460`, `15462`, `15464`) | same | same | same |
| 124 / 125–127 (Rock, Kane) | chop `13090/13091` (unreachable for style 0) / superplex reversals 1/3–3/3 (`15602–15607`) | — | — | same as Rock |
| 130 / 132 | Forearm Smash TB `15706` | same | same | same |
| 131 / 133 | turnbuckle-back reversal `15700` | same | same | same |
| 134 / 136 / 138 / 139 | **Super Back Drop** `15698` | same | same | same |
| 135 / 137 | reversal `15704` | same | same | same |
| 161 / 162 | `17162` / `17164` (giant only) | same | same | same |

Every record in these slots is reversible. The reversal frame t9 is 0 or 1 everywhere (effective 1),
so every front and turnbuckle swap is immediate.

---

## 3. Pillar 1: back lock-up, release, back grabs and back moves

![Back lock-up and release](back-corner-counter-packet/screenshots/back_lockup_and_release.jpg)

### 3.1 BVH sweep around Package B's `[0, 0, 0.70]` / 0°

The grid was yaw ∈ {−5°, 0°, +5°}, x ∈ [−0.10, +0.10] m (0.05 steps), z ∈ [0.55, 0.85] m (0.02
steps), on every baked sample.

| z (m), x = 0, yaw 0° | 0.55 | 0.59 | 0.61 | 0.63 | 0.65 | 0.67 | **0.69** | **0.70** | 0.71–0.85 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `11909/11910` max core pairs (frames / 31) | 94 (31) | 75 (31) | 43 (27) | 8 (11) | 6 (1) | 0 | 0 | **0 (0)**, grip 31/31 | 0 |
| `11911/11912` max core pairs (frames / 39) | 69 (13) | 63 (10) | 23 (4) | 20 (3) | 14 (2) | 3 (1) | 0 | **0 (0)**, grip 19/39 | 0 |

- **Clean band for both pairs:** it starts at z = 0.63–0.69 for x ≤ 0 and at 0.71–0.79 for
  x = +0.05/+0.10, and holds to 0.85 at every tested yaw.
- At the catalog back-move value `[0, 0, 0.16]`, `11909/11910` shows **321** core pairs on 31/31 frames.
- **Recommendation:** `[0, 0, 0.70]` / 0°, quaternion `[0, 0, 0, 1]`, `likely`. That is the smallest
  clean value plus 1 cm, and it equals Package B's value.

### 3.2 Root motion, release turn and handoffs

- **Loop:** `11909/11910` wrap 1.5 / 2.2 cm, with no root travel (`loop: true, rootMotion: false`).
- **Release:**
  - The actor steps −0.55 m and the target +0.77 m; pelvis separation goes from 0.42 m to 1.74 m.
  - The actor ends in `12519` within 3.7 cm at 1.0°. The target ends in `12519` within 1.9 cm, facing
    **177.7°** in the actor frame; the bearing from target to actor is 180°, so the error is 2.3°.
  - With no CSV row, the proposed **engine** end turns are `11911` = 0° and `11912` = **+180°**. In the
    `cc155344` negated-CSV convention that equals `end_turn_units = −2048`. The half turn's sign is
    unobservable.
  - Both use end code 1 → 48, so the receiver lands in `12519` facing the actor.

| Handoff (headings 0/90/180/275, all identical) | Actor (cm) | Target (cm) |
| --- | ---: | ---: |
| `11909/11910` loop wrap (f30 → f0) | 1.5 | 2.2 |
| lock-up → release at the loop point / worst lock-up frame | 1.6 / 10.5 | 4.5 / 11.8 |
| release end → `12519`, as-is (target with +180°) | 3.7 | **29.3** |
| release end → `12519`, **re-based** (target with +180°) | 3.7 | **2.8** |
| release end → `12519`, re-based, target *without* the turn | — | 101.3 |

The 29.3 cm as-is pop is `11912`'s authored −0.28 m frame-0 pelvis offset, which `AnimationPlayer`
keeps on the body. Re-basing the stance onto the final pelvis, as H1's `continueWith` does, removes it
(§7.2).

### 3.3 Back-grab contact kinematics (`11892` f13–14, `11893` f20–21 vs `11737`)

| Attempt | Target | Clean grip band, target root z (m) | Pelvis-to-pelvis at contact (units) | Clean lateral cone at mid band (bearing from the grabber's pelvis) |
| --- | --- | --- | --- | --- |
| `11892` weak f13–14 | behind (yaw 0°) | 1.22–1.44 | **49–74** | −8.7° … +31.6° |
| `11893` strong f20–21 | behind (yaw 0°) | 0.88–1.14 | **48.5–75** | −13.4° … +35.5° |
| `11892` weak | front (180°) | 1.30–1.66 | 57–96 (Package B: 66–96) | −10.8° … +14.2° |
| `11893` strong | front (180°) | 0.96–1.30 | 56.5–91 | −14.9° … +14.9° |

- `frontLockup.ts` accepts a contact at pelvis distance ≤ **96 u** within **±80°** of the grabber's
  facing. It calls it a back hold when `|angleDifference(aim + 180, target.yaw)| > 90`.
- Blender's clean back contacts fall entirely inside that rule. They connect 8–22 u *closer* than
  front grabs, and within a narrower, right-hand-biased cone.
- The rule is therefore a superset. The 49–75 u band and the cone are mesh facts. The search policy
  (candidate order, joints, radii) is a VPG contract, not something Blender can establish (§7.3).
- `frontLockupPosition` already works for a back hold: with placement yaw 0 it turns the receiver to
  `bearing + 0°`, i.e. facing away from the actor.

### 3.4 CRITICAL CHECK: back-grapple move placement

![Back moves catalog vs category](back-corner-counter-packet/screenshots/back_moves_catalog_vs_category.jpg)

`moves/grappling/back-grapple/*` carries `[0, 0, 0.16]` / 0° (`hypothesis` on 76 targets, `inferred
from category` on 27). That placement includes the source bytes `raw: {turn_units: 0,
distance_units: 16}`. Each move below was evaluated in three ways:

- at that placement;
- at its frame-0 **alignment**: the receiver root/yaw that continues the lock-up receiver
  (`11910` at 0.70) with no pop;
- at the nearest core-free placement in a local ±0.15 m / ±0.30 m / ±10° sweep.

| Move | Actor / target | Slots | Frame-0 alignment to the lock-up receiver (m / deg, receiver error) | Core at catalog `[0,0,0.16]` | Core at category `[0,0,0.39]` | Top core part pairs at 0.16 | Lock-up → move receiver jump: 0.16 / 0.39 (cm) | Nearest core-free |
|---|---|---|---|---|---|---|---|---|
| Falling Back Drop | `14380/14381` | Rock/Austin/Undertaker 73-74 | `[-0.009, 0.333]` / 1.7° (40.0 cm) | 140 (53/75) | 80 (28/75) | pelvis>pelvis 638, upper-body>upper-body 623 | 36.8 / 42.6 | none within ±0.30 m |
| Shin Breaker 01 | `14442/14443` | Rock 75-76, Undertaker 79-80, Kane 75-76 | `[0.015, 0.388]` / -4.4° (3.8 cm) | 139 (64/102) | 93 (44/102) | upper-body>left-upper-leg 894, upper-body>upper-body 781 | 25.0 / 4.6 | `[-0.14, 0.64]` / -4.0° |
| Surfboard Stretch | `14404/14405` | Rock 77-78 | `[-0.007, 0.37]` / 2.4° (3.4 cm) | 88 (6/30) | 0 (0/30) | pelvis>pelvis 74, left-upper-leg>pelvis 72 | 22.9 / 4.1 | `[-0.01, 0.37]` / 2.0° |
| Atomic Drop | `14382/14383` | Rock 79-80 | `[-0.001, 0.391]` / 0.5° (4.3 cm) | 137 (74/121) | 68 (35/121) | head>upper-body 1161, upper-body>upper-body 980 | 25.7 / 4.3 | `[-0.1, 0.49]` / 0.0° |
| Reverse DDT 02 | `14480/14481` | Rock/Undertaker 81, 83 | `[-0.014, 0.392]` / 3.9° (4.2 cm) | 100 (38/65) | 38 (11/65) | upper-body>upper-body 557, left-upper-leg>pelvis 380 | 26.1 / 4.3 | `[-0.01, 0.54]` / 4.0° |
| Forearm Smash | `14440/14441` | Austin/Undertaker 75-76 | `[-0.007, 0.385]` / 2.0° (2.5 cm) | 130 (14/47) | 6 (2/47) | left-upper-leg>pelvis 206, upper-body>pelvis 116 | 25.4 / 2.8 | `[-0.01, 0.44]` / 2.0° |
| School Boy | `14414/14415` | Austin 77-78 | `[-0.0, 0.399]` / 0.4° (1.0 cm) | 120 (28/44) | 168 (27/44) | upper-body>pelvis 450, head>pelvis 345 | 24.3 / 1.4 | none within ±0.30 m |
| Big Clothesline | `14482/14483` | Austin/Kane 79-80 | `[-0.003, 0.379]` / 2.1° (4.0 cm) | 96 (14/35) | 25 (3/35) | pelvis>pelvis 173, right-upper-leg>pelvis 167 | 24.6 / 4.6 | `[-0.05, 0.43]` / 2.0° |
| Rear Naked Choke | `14618/14619` | Austin 81, 83 | `[-0.001, 0.386]` / 1.4° (2.7 cm) | 171 (60/67) | 180 (37/67) | pelvis>pelvis 1435, upper-body>upper-body 1185 | 24.5 / 2.9 | none within ±0.30 m |
| Abdominal Stretch | `14394/14395` | Undertaker 77-78 | `[0.011, 0.359]` / -3.2° (4.1 cm) | 178 (39/45) | 57 (32/45) | left-upper-leg>left-upper-leg 754, pelvis>left-upper-leg 690 | 23.4 / 6.1 | `[-0.14, 0.51]` / -3.0° |
| Sideslam | `14434/14435` | Kane 73-74 | `[0.015, 0.386]` / -3.9° (4.1 cm) | 105 (72/86) | 37 (23/86) | upper-body>upper-body 842, upper-body>left-upper-leg 788 | 25.7 / 4.6 | `[-0.09, 0.44]` / -4.0° |
| Sleeper Hold | `14384/14385` | Kane 77-78 | `[0.002, 0.381]` / 0.1° (2.2 cm) | 121 (27/27) | 0 (0/27) | upper-body>upper-body 482, pelvis>pelvis 412 | 24.1 / 2.7 | `[0.0, 0.38]` / 0.0° |
| Reverse Suplex | `14432/14433` | Kane 81, 83 | `[-0.014, 0.351]` / 3.7° (4.7 cm) | 87 (41/73) | 50 (16/73) | upper-body>upper-body 612, pelvis>upper-body 167 | 22.6 / 7.0 | `[0.09, 0.45]` / -1.0° |
| Historic Back Drop (161 giant) | `17162/17163` | fixed slot 161, all four | `[-0.008, 0.406]` / 1.6° (9.6 cm) | 177 (86/113) | 81 (18/113) | pelvis>pelvis 1246, left-upper-leg>left-upper-leg 1091 | 28.8 / 9.6 | none within ±0.30 m |

What this shows:

- **`[0, 0, 0.16]` is neither core-free nor pose-aligned.**
  - Every move overlaps there, mostly pelvis-to-pelvis and torso-to-torso: the bodies sit inside each
    other, as the Atomic Drop and Sideslam panels show.
  - Every move also pops the receiver 22.6–28.8 cm at the handoff.
  - The receiver's pelvis would be only 0.19–0.21 m ahead of the actor's, against 0.41 m in the lock-up.
- **The moves are authored for the back lock-up's arrangement.**
  - 13 of 14 align at z 0.35–0.41 with 1.0–9.6 cm receiver error. The median of the 12 within 5 cm
    gives **`[0, 0, 0.39]` / 0°**.
  - At 0.39 the overlap falls sharply on most moves: Surfboard Stretch and Sleeper Hold become fully
    core-free; Forearm Smash and Big Clothesline drop to 6 and 25 pairs.
  - What remains is chest-to-back contact in lifts (head/upper-body against the target's upper-body),
    which is authored throw contact rather than the 0.16 interpenetration.
  - School Boy and Rear Naked Choke keep large pair counts at every placement: tight clinches,
    with no clean placement within ±0.30 m.
- **Outliers:** Falling Back Drop's target frame 0 is not the lock-up pose (40 cm at best), and its
  actor starts 19.9 cm away. Reverse Suplex's actor starts 19.1 cm away. Either pops whatever
  placement is used.
- **Category survey** (`analysis.json category_alignment`): the catalog has 103 back-grapple pairs.
  27 are part-2 continuations and do not start from the lock-up. All **76** lock-up-entry pairs align
  at **z 0.323–0.406** (62 within 5 cm), and every one carries `[0, 0, 0.16]` today.
- **What `distance_units: 16` means remains unknown.** It is not the pelvis separation: the targets'
  frame-0 pelvis sits at z +0.03…+0.05, so 0.16 gives 0.19–0.21 m. By analogy, the front-grapple
  category's `distance_units: 63` sits 11 cm short of the approved 0.74 m front lock-up. The source
  bytes are kept as evidence and are not used as a root offset (§7.4).

### 3.5 Back reversals 84 / 85 / 162 (defender's own slot, immediate, no t9)

The defender (the lock-up target, in front) keeps its root and yaw and plays the counter's actor
half. The attacker behind is re-placed as the receiver. `moves/grappling/counters/*` has
`placement: null` today.

| Reversal | Actor (defender) / target (attacker) | Slot / users | Placement (frame-0 alignment, m / deg) | Core (frames) | Defender / attacker jump from the back lock-up (cm) |
|---|---|---|---|---|---|
| Counter Elbow Strike (84) | `14763/14764` | 84: Rock, Austin, Undertaker, Kane | `[-0.01, 0, -0.84]` / 2.0° | 0 (0/45) | 4.6 / 2.8 |
| Counter Grapple (85) | `14767/14768` | 85: Rock | `[-0.01, 0, -0.78]` / 2.0° | 184 (20/35) | 7.5 / 5.3 |
| Counter Groin Kick (85) | `14761/14762` | 85: Austin | `[0.05, 0, -0.85]` / -7.0° | 8 (3/55) | 4.8 / 10.6 |
| Counter Russian Leg Sweep (85) | `14769/14770` | 85: Undertaker, Kane | `[0.01, 0, -0.85]` / -2.0° | 100 (31/67) | 5.3 / 4.9 |
| Hip Push Escape (162 giant defender) | `17164/17165` | fixed 162, all four | `[-0.01, 0, -0.7]` / 4.0° | 0 (0/103) | 31.8 / 8.0 |

- The attacker sits 0.70–0.85 m behind the defender, in the same direction.
- Counter Grapple and Counter Russian Leg Sweep overlap during their throws (Russian Leg Sweep's
  nearest clean placement `[−0.14, 0, −1.10]` / −7° loses the hook).
- Hip Push `162` pops the defender 31.8 cm, but no sandbox wrestler is a giant.

### 3.6 Multi-heading handoffs (lock-up → move, at headings 0/90/180/275, identical)

- At the category placement, the actor jumps 1.5–11.1 cm between the lock-up loop point and move
  frame 0. That is authoring; the actor root does not move. The exceptions are Falling Back Drop
  19.9 cm and Reverse Suplex 19.1 cm.
- The receiver jumps **1.4–7.0 cm** at the loop point (9.6 cm Historic, 42.6 cm Falling Back Drop)
  and 10.9–15.9 cm in the worst case over all lock-up updates.
- At `[0, 0, 0.16]` the receiver jumps 22.6–36.8 cm.
- Full rows are in `analysis.json back_move_handoffs` / `back_counter_handoffs`.

### 3.7 Lock-up spin transitions (`11929/11930`, `11937/11938`, `11933/11934`)

| Pair | Starts from | Start alignment (m / deg, err) | Ends in | Measured end turns (engine) | BVH at start lock-up / at alignment / nearest clean | End → next lock-up jump (actor / target) |
| --- | --- | --- | --- | --- | --- | --- |
| `11929/11930` kind 5 | front lock-up (actor f0 33.0 cm from `11905`) | `[−0.002, 0.768]` / −178.1° (12.2 cm) | actor = `11909` pose (1.6 cm), target = `11910` pose (4.0 cm): **actor spins behind** | actor +109.0°, target −67.7° | 102 (11/21) / 109 (10/21) / `[0.15, 0.92]` / −178° clean | 1.6 / 21.7 cm into `11909/11910` |
| `11937/11938` kind 6 (= `11939/11940`) | front lock-up (actor 5.0 cm) | `[0.026, 0.707]` / −172.2° (18.8 cm) | actor = `11910` pose (4.7 cm), target = `11909` pose (5.4 cm): **target spins behind** (roles swap) | target +104.8°, actor −68.1° | 116 (11/21) / 140 (11/21) / `[0.18, 0.91]` / −177° clean | 6.3 / 28.5 cm into a role-swapped back lock-up |
| `11933/11934` kind 13 | back lock-up (actor 10.3 cm from `11909`) | `[0.003, 0.393]` / 5.2° (4.8 cm) | actor = `11905` pose (3.0 cm), target = `11906` pose at −177.7° (2.4 cm): **back → front** | actor ≈ 0°, target ≈ 180° | 0 contact at `[0,0,0.70]` / clean, hand 11/31 at 0.393 | 4.8 / 19.1 cm into `11905/11906` |

These identities and arrangements are verified. No selector, gameplay timing or end-turn row exists
for them, so they stay **deferred** (§7.6). Kind 13's start at z = 0.393, not 0.70, is the same
−0.29 m authoring offset seen in `11910`.

---

## 4. Pillar 2: corner (turnbuckle) lock-ups and corner moves

![Corner lock-ups and moves](back-corner-counter-packet/screenshots/corner_lockups_and_moves.jpg)

### 4.1 Which shared clips are the corner lock-ups (pose identity, best yaw)

| Candidate frame 0 | `12056` code 7 stuck (faces ring) | `12057` code 8 stuck (over the turnbuckle) | `12147/12148/12150` lean (23) | Closest move frame 0 | Verdict |
| --- | ---: | ---: | ---: | --- | --- |
| `11914` | **2.4 cm** | 56.6 | 52.8–52.9 | every front-turnbuckle move target: 1–2 cm (Walk on The Rope 11) | **front corner target** |
| `11913` | 35.9 | 45.6 | 46.2–85.8 | every front-turnbuckle move actor: 1–8 cm | **front corner actor** |
| `11918` (= `11920` f0) | 56.4 | **4.5** | 71.2–72.7 | Forearm Smash TB target **0.0 cm** | **back corner target** |
| `11917` (= `11919` f0) | 42.6 | 30.1 | 66.0–68.1 | Forearm Smash TB actor **0.0 cm** | **back corner actor** |
| `11921/11922` kind 8 | 40.8 / 51.9 | 46.1 / 49.2 | ≥ 40.7 | ringside grapple to apron (145–147) **2.3–3.6 cm** | apron lock-up, not corner |
| `11925/11926` kind 4 | 47.9 / 32.9 | 48.2 / 36.5 | ≥ 43.7 | apron grapple from apron (149–151) **1.5–2.0 cm** | apron lock-up, not corner |
| `12438` | 51.4 | 39.8 | ≥ 64.5 | ≥ 36 cm to every corner, apron, double-team and test-of-strength frame 0 | unresolved |

- **A turnbuckle-back pair exists in the shared clips:** `11917/11918` with release `11919/11920`.
  The code-8 stuck loop `12057` reaches `11918`'s frame 0 within 4.8 cm, and the code-7 loop `12056`
  reaches `11914` within 2.4 cm.
- **A front-corner release does not exist.** `11915/11916` are byte copies of flurry reversal 4/4
  (`15465/15464`, the defender's push-off). No other shared clip separates a front corner pair.
- The superplex-family starts match no lock-up (≥ 83 cm): they are elevated (§4.4).

### 4.2 Corner lock-up BVH sweeps

| Pair | Grid | Core-free band on x = 0 at the facing yaw | Recommended | BVH at recommended |
| --- | --- | --- | --- | --- |
| `11913/11914` front | yaw 170–190° (5°), x ±0.10, z 0.40–1.00 (0.02) | **0.70–1.00 at 180°** (from 0.64–0.66 at 170–175°) | **`[0, 0, 0.70]` / 180°** (`likely`) | core 0/31, grip 31/31 |
| `11917/11918` back | yaw −10…+10°, x ±0.10, z 0.20–1.00 | **0.38–1.00 at 0°** (0.34 for x = −0.05/−0.10) | **`[0, 0, 0.38]` / 0°** (`likely`) | core 0/25, grip 25/25 |
| `11919/11920` back release | same | 0.38–1.00 at 0° (0.36 at −5° and −10°) | same placement (shared origin) | core 0/43, grip 3/43 |

**Corner back release:** the actor backs off −1.49 m. The target stays in the corner (0.05 m), stands
up and turns **−177.1°** to face the actor (2.6° error), ending in `12519` within 2.9 cm. Pelvis
separation at the end is 1.93 m. With a proposed `11920` engine end turn of +180° and code 1 → 48,
the handoff into `12519` is 3.6 cm as-is and re-based; the actor's is 3.7 / 2.8 cm.

### 4.3 Corner moves of the four sandbox wrestlers

Placements are evaluated at the corner category or the lock-up alignment. World clearance is measured
at the VPG stuck anchor: corner c0, receiver root (1.90, 1.90) at 56.6 units. The front receiver
faces the ring (yaw −135°) and the back receiver faces the corner (45°).

| Move | Actor / target | Slots | Lock-up alignment (m / deg, receiver error) | Proposed placement | Core (frames) | Grip / hand frames | Lock-up → move actor / receiver jump (cm) | Corner c0: receiver past rope plane / closest post approach (cm) |
|---|---|---|---|---|---|---|---|---|
| Shoulder Thrusts | `15572/15573` | Rock/Austin/Kane 108 | `[0.0, 0.696]` / 179.8° (1.7 cm) | `[0.0, 0, 0.7]` / 180.0° | 0 (0/37) | 1 / 3 | 4.3 / 1.9 | 8.7 / 96.1 |
| Eye Rake on Ropes | `15532/15533` | Undertaker 108; Rock 129 | `[-0.001, 0.7]` / -180.0° (1.1 cm) | `[0.0, 0, 0.7]` / 180.0° | 22 (16/85) | 51 / 46 | 1.3 / 1.1 | 9.0 / 105.6 |
| Knee Strikes | `15562/15563` | Rock/Undertaker/Kane 113; Austin 118 | `[0.0, 0.696]` / 179.6° (1.7 cm) | `[0.0, 0, 0.7]` / 180.0° | 62 (15/51) | 0 / 11 | 7.4 / 1.9 | 7.5 / 91.5 |
| 10 Punch | `15520/15521` | Austin 113 | `[0.0, 0.696]` / -179.4° (1.7 cm) | `[0.0, 0, 0.7]` / 180.0° | 32 (12/61) | 58 / 59 | 7.1 / 1.6 | 13.9 / 98.0 |
| Foot Choke | `15510/15511` | Rock/Undertaker/Kane 118; Kane 129 | `[0.0, 0.698]` / -179.9° (1.1 cm) | `[0.0, 0, 0.7]` / 180.0° | 0 (0/45) | 3 / 3 | 5.6 / 1.1 | 7.2 / 92.6 |
| Mudhole Stomping | `15558/15559` | Austin 123, 128, 129 | `[0.003, 0.697]` / -179.3° (1.7 cm) | `[0.0, 0, 0.7]` / 180.0° | 0 (0/153) | 2 / 10 | 1.7 / 1.8 | 11.7 / 104.9 |
| Walk on The Rope | `15560/15561` | Undertaker 123, 128, 129 | `[-0.02, 0.724]` / 178.1° (10.1 cm) | `[0.0, 0, 0.7]` / 180.0° | 32 (18/251) | 21 / 142 | 13.0 / 10.1 | 5.1 / 111.6 |
| Superplex | `15600/15601` | Rock/Kane 123 | `[0.056, 0.722]` / -152.3° (86.7 cm) | `[0.0, 0, 0.74]` / 170.0° | 0 (0/89) | 42 / 29 | 91.7 / 88.9 | 59.4 / 27.9 |
| Super RB | `15630/15631` | Rock 128 (special) | `[0.058, 0.717]` / -152.3° (86.2 cm) | `[0.0, 0, 0.86]` / 170.0° | 0 (0/91) | 28 / 27 | 92.2 / 89.1 | 51.9 / 22.6 |
| Super DDT | `15598/15599` | Kane 128 (special) | `[0.057, 0.718]` / -153.3° (87.2 cm) | `[0.0, 0, 0.76]` / 175.0° | 0 (0/96) | 65 / 64 | 92.3 / 88.3 | 63.0 / 18.0 |
| Forearm Smash (turnbuckle back) | `15706/15707` | 130, 132 (all four) | `[0.0, 0.38]` / 0.0° (0.0 cm) | `[0.0, 0, 0.38]` / 0.0° | 0 (0/71) | 6 / 6 | 0.0 / 0.0 | 31.7 / 61.9 |
| Super Back Drop | `15698/15699` | 134, 136, 138, 139 (all four) | `[0.003, 0.054]` / -7.8° (87.0 cm) | `[0.0, 0, 0.72]` / 15.0° | 6 (1/123) | 45 / 4 | 105.3 / 127.9 | 79.3 / 0.2 |

The four elevated rows use their solved turnbuckle anchor, not the stuck anchor (§4.4).

- **One shared category placement per side.**
  - Front flurry moves share **`[0, 0, 0.70]` / 180°**, the lock-up placement itself. Shoulder
    Thrusts, Foot Choke and Mudhole Stomping are fully core-free there.
  - The overlaps on Knee Strikes (`right-upper-leg > pelvis/lower-abdomen`), 10 Punch
    (`left-upper-leg > right-upper-leg`), Eye Rake and Walk on The Rope are the authored strike
    contacts (knees, stomps) on 12–18 frames.
  - Back corner: Forearm Smash TB is `[0, 0, 0.38]` / 0°, identical to its lock-up frame.
- **Category survey.** Of 66 front-turnbuckle pairs in the catalog, 14 are part-2 continuations,
  19 start elevated and 33 start at ground level. 29 of those 33 align at **z 0.693–0.724** /
  178–181° (27 at 0.693–0.702; Diamond Dust 0.720 and Walk on The Rope 0.724). The remaining four are the flurry reversals, which are entered by the t9 swap. In the
  back category, Forearm Smash is the only ground-level lock-up entry; the other four are elevated.
- **Clearance at the stuck anchor:**
  - Front actor: 0–5.7 cm past the rope planes, ≥ 0.92 m from the post.
  - Front receiver: leans 5.1–13.9 cm into the ropes and stays ≥ 0.91 m from the post. The lock-up
    itself stays inside (0.0 cm).
  - The back receiver bends **25.9–31.7 cm over the top rope**, as authored for code 8, and comes
    within 0.60–0.63 m of the post.
  - No body enters the floor except a few hand/foot vertices (≤ 18) under the mat on stomps.

### 4.4 Elevated corner moves (superplex family, Super Back Drop)

![Elevated corner moves](back-corner-counter-packet/screenshots/corner_elevated_moves.jpg)

In each of these moves frame 0 is already on the turnbuckle:

- **Superplex family:** the actor stands on the second ropes (pelvis 1.70–1.71 m, feet at
  0.94–0.99 m, ±0.41 m apart) and faces the corner. The receiver sits on the top turnbuckle (pelvis
  1.40 m, feet on the second rope) and faces the ring.
- **Super Back Drop:** both face the corner (actor pelvis 1.79 m).
- **Anchor solve.** The actor's frame-0 feet were put on the two rope lines of corner c0 (MOVEMENT
  §2.6). The BVH placement came from a refined sweep (yaw ±20° in 5° steps, x ±0.10, z 0.02 steps).
  No core-free placement exists on the x = 0 / 180° line, so the nearest clean yaw (170–175°) was used.

| Move | Placement (x, z, yaw) | Core (frames) | Grip / hand | Actor root from the rope corner (m) | Receiver pelvis past the rope corner (m) | Receiver root shift from the stuck anchor (m) | Closest post approach actor / receiver (cm) |
| --- | --- | --- | --- | ---: | ---: | ---: | --- |
| Superplex | `[0.00, 0.74, 170]` | 0 (0/89) | 42 / 29 | 0.529 | **0.211** | **0.777** | 56.5 / 27.9 |
| Super RB | `[0.00, 0.86, 170]` | 0 (0/91) | 28 / 27 | 0.542 | 0.318 | 0.884 | 52.9 / 22.6 |
| Super DDT | `[0.00, 0.76, 175]` | 0 (0/96) | 65 / 64 | 0.522 | 0.238 | 0.804 | 49.1 / 18.0 |
| Super Back Drop | `[0.00, 0.72, 15]` | 6 (1/123) | 45 / 4 | 0.587 | 0.375 | 0.699 | 41.3 / **0.2** |

- With the feet on the ropes, the receiver sits on the 0.71 m turnbuckle segment between the rope
  corner and the post. That is physically plausible, and the renders read correctly.
- The cost is a discontinuity no placement can remove:
  - The receiver pelvis rises **0.63 m** in one update.
  - Its root moves **0.70–0.88 m** from where `24` stands it.
  - The handoff out of the lock-up is 86–89 cm (receiver) / 92 cm (actor). For Super Back Drop it is
    106–128 cm.
- The source must snap here too, or play an untraced climb. No shared climb-onto-the-turnbuckle-with-
  the-opponent clip was found.
- Super Back Drop's receiver passes within 0.2 cm of the post axis.
- These placements are `hypothesis` and gated on §7.11.

### 4.5 t9 swap continuity on the derived reversals

At the attacker's reversal frame (t9 = 1 on every record here), the defender keeps its body root and
starts the reversal's actor half. The attacker is re-placed as the reversal receiver (`pairedMoves.ts`
swap, REVERSALS §3.3). Each placement below is the alignment that continues the attacker's pose.

| Reversal | Actor / target | Derived slots | Reached by | Base move (placement) | Reversal placement (m / deg) | Core (frames) | t9 swap jump defender / attacker (cm) |
|---|---|---|---|---|---|---|---|
| Flurry reversal 1/4 HH | `15468/15469` | 109/114/119/124 (n=0) | reversal styles 2, 3, 5 | Shoulder Thrusts `[0.0, 0.7, 180.0]` | `[-0.0, 0, 0.74]` / -177.0° | 204 (33/67) | 3.0 / 10.1 |
| Flurry reversal 2/4 | `15460/15461` | 110/115/120/125 (n=1) | reversal style 4 | Shoulder Thrusts `[0.0, 0.7, 180.0]` | `[-0.0, 0, 0.76]` / -178.0° | 149 (14/43) | 4.4 / 15.8 |
| Flurry reversal 3/4 | `15462/15463` | 111/116/121/126 (n=2) | reversal styles 0, 1 (all four sandbox wrestlers) | Shoulder Thrusts `[0.0, 0.7, 180.0]` | `[0.01, 0, 0.76]` / -175.0° | 56 (27/137) | 5.0 / 14.2 |
| Flurry reversal 4/4 | `15464/15465` | 112/117/122/127 (n=3) | no style | Shoulder Thrusts `[0.0, 0.7, 180.0]` | `[0.0, 0, 0.75]` / -176.0° | 0 (0/53) | 4.0 / 13.9 |
| Superplex reversal 1/3 | `15602/15603` | 125 (n=1) | reversal styles 0-4 (all four sandbox wrestlers) | Superplex `[0.0, 0.74, 170.0]` | `[0.14, 0, 0.72]` / -170.0° | 218 (19/43) | 50.4 / 10.2 |
| Superplex reversal 2/3 | `15604/15605` | 126 (n=2) | reversal style 5 | Superplex `[0.0, 0.74, 170.0]` | `[0.14, 0, 0.72]` / -169.0° | 8 (2/45) | 12.8 / 10.3 |
| Superplex reversal 3/3 | `15606/15607` | 127 (n=3) | no style | Superplex `[0.0, 0.74, 170.0]` | `[0.14, 0, 0.71]` / -171.0° | 182 (63/109) | 5.8 / 9.3 |
| Turnbuckle back reversal 1/1 (131/133) | `15700/15701` | 131, 133 (all four) | Forearm Smash | Forearm Smash (turnbuckle back) `[0.0, 0.38, 0.0]` | `[0.01, 0, -0.43]` / -1.0° | 4 (1/27) | 3.3 / 8.7 |
| Turnbuckle back reversal 1/1 (135/137) | `15704/15705` | 135, 137 (all four) | Super Back Drop | Super Back Drop `[0.0, 0.72, 15.0]` | `[0.12, 0, -0.36]` / -19.0° | 0 (0/53) | 33.4 / 8.2 |

**Style 0 (all four sandbox wrestlers): flurry reversal 3/4 from each flurry move**

| Base move | Defender jump (cm) | Attacker jump (cm) | Attacker pelvis jump (cm) |
| --- | ---: | ---: | ---: |
| Shoulder Thrusts | 5.0 | 14.2 | 3.1 |
| Eye Rake on Ropes | 8.9 | 12.4 | 7.1 |
| Knee Strikes | 4.4 | 14.9 | 1.0 |
| 10 Punch | 4.0 | 22.5 | 7.6 |
| Foot Choke | 4.0 | 17.4 | 2.6 |
| Mudhole Stomping | 3.7 | 11.9 | 4.7 |
| Walk on The Rope | 21.4 | 12.1 | 5.7 |

- **One flurry-reversal placement fits all seven base moves:** `[0, 0, 0.75]` / −176° ± 1.5°.
  The attacker's 10–22 cm whole-body jump is mostly a pose change; its pelvis moves only 1–8 cm.
- The core pairs on 1/4, 2/4 and 3/4 are the authored throw (the defender reverses by slamming the
  attacker into the corner).
- The turnbuckle-back reversal `15700/15701` sits 0.43 m behind the defender and continues at
  3.3 / 8.7 cm. Its record links on to the defender's slot 85 (slot map).
- Superplex reversal 1/3 (the style-0 pick) pops the **defender** 50.4 cm, and the 135/137 reversal
  33.4 cm. Both are reversal actor clips authored with a large frame-0 pelvis offset, so no reversal
  placement can fix them; they inherit §7.11.

---

## 5. Pillar 3: 107 grapple block and 108/109 grab counters

![107 / 108 / 109](back-corner-counter-packet/screenshots/grab_block_counter_107_108_109.jpg)

### 5.1 BVH sweep for `11858/11859` (= `11881/11882`)

The grid was yaw 160–200° (5°), x ±0.15 (0.05), z 0.40–1.40 (0.02). Both copies give identical
numbers, as expected from identical data.

| z (m), x = 0, yaw 180° | 0.40 | 0.46 | 0.50 | 0.54 | 0.58 | 0.60 | **0.62** | 0.66 | 0.70 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| max core pairs | 199 | 127 | 93 | 30 | 15 | 7 | **0** | 0 | 0 |
| grip / hand frames (of 17) | 5 / 11 | 4 / 9 | 4 / 7 | 6 / 8 | 5 / 7 | 4 / 7 | **4 / 7** | 3 / 6 | 3 / 6 |

- The clean band starts at 0.60–0.62 for yaw 165–185° and runs to the sweep edge, 1.40.
- At **`[0, 0, 0.62]` / 180°** contact falls on frames 0–4 (the blocker's grab on the arm) and
  15–16.
- **Recommendation:** `[0, 0, 0.62]` / 180°, quaternion `[0, 1, 0, 0]`, `hypothesis`.

### 5.2 Handoff into 108/109 and the exits

The grabber is at its grab window: `11892` f13–14 or `11893` f20–21. The defender is in `107`
(`11878`) at block update 0–4, the counter window B2 ≤ 4. Grabber-to-blocker pelvis separation at
contact was taken as 60–90 u, inside the Blender contact band (§3.3). Rows are identical at the four
headings.

| Attempt | Blocker jump into `11858` f0 (cm) | Grabber jump into `11859` f0 at `[0, 0, 0.62]` (cm) | Zero-pop placement z for the grabber (m) |
| --- | --- | --- | --- |
| `11892` weak | 10.2 at block update 0; 25.9 / 41.9 / 42.5 / 43.2 at updates 1–4 | 9.6–36.3 (pelvis 5.0–25.1) | 0.570–0.878 (yaw 177–182°) |
| `11893` strong | same | 7.6–30.0 | 0.565–0.881 |

- The zero-pop placement tracks the contact distance: **z ≈ separation − 0.03 m** (0.57 at 60 u,
  0.87 at 90 u). The BVH floor is 0.62.
- The blocker's start pose `11858` f0 continues **block update 0** (10.2 cm). Later updates have
  already stepped back, since `11878` travels −0.74 m.
- `Reversals.startGrabCounter` keeps the blocker's yaw and snaps the grabber in front of it. A grab
  from the side or behind therefore swings the grabber around the blocker (§7.13).

| Exit (headings 0/90/180/275, identical) | As-is (cm) | Re-based (cm) | End pose check |
| --- | ---: | ---: | --- |
| `11858` → `12519` (108 → **48**, end 1, turn 0) | 3.6 | 3.4 | 3.3 cm at 0.9° |
| `11859` → `12562` (109 → **51 doubled over**, end 3, engine turn +0.35°) | 9.2 | 11.4 | 10.8 cm at −3.0° (vs `12519`: 63.7 cm) |

`strikePreview.ts` already starts a type-2 stun on a 50/51 exit, which matches the verified end code 3.

### 5.3 Block variants

- `11877 = 11878` (kind 2 / kind 1) and `11879 = 11880` (`#1` / `#2`) are byte-identical in their
  animation data.
- **The two families differ:**
  - `11877/11878`: 19 updates, steps back 0.74 m.
  - `11879/11880`: 15 updates, steps back 0.69 m.
  - Their frame 0 differs by 11.0 cm; both end in `12519`.
- State 107's timing rule names `11877/11878`. `strikePreview.ts` plays `11878`, which is equivalent
  to `11877`.
- No selector or role for `11879/11880` was traced.
- Both block clips start 56.9 / 62.3 cm from standing `11737`, so the block's own entry already pops
  a little in today's provisional slice. That is outside this packet's placements.

---

## 6. Rule status

| Item | Verified source fact | Approved VPG design | Proposal (needs approval) | Unresolved |
| --- | --- | --- | --- | --- |
| Back lock-up/release | Ids `11909–11912`; no CSV; release kinematics and end facing; slot-map back selection 73–81 | Grab contact, six-update positioning and pick clocks (front, Package D) | `[0, 0, 0.70]` / 0° `likely`; GLB-length stand-ins; `11912` +180° + re-basing (§7.1–7.2) | Gameplay timing; back contact policy (§7.3) |
| Back moves 73–81, 161 | Roster joins; frame-0 alignment of 76/76 lock-up-entry pairs at 0.32–0.41 | — | `[0, 0, 0.39]` / 0° `hypothesis`, source bytes moved to a note (§7.4) | `distance_units: 16` semantics; Falling Back Drop |
| Back reversals 84/85/162 | Defender's own slot, immediate (REVERSALS §3.1) | `reversalRules.ts` | Per-counter placements (§7.5) | Counter overlaps; giant 162 pop |
| Spins (kinds 5/6/13) | Identities, arrangements, end turns measured | — | Keep deferred (§7.6) | Selector, timing |
| Corner front lock-up | `11913/11914` by pose (1–8 cm to every move); no front release | `24` anchor (H1) | Catalog entry for `11913`; `[0, 0, 0.70]` / 180° `likely`; entry rule (§7.7) | Break-off clip (§7.9) |
| Corner back lock-up | `11917/11918` + `11919/11920` by pose (0.0 cm to Forearm Smash) | `24` code 8 faces the corner | `[0, 0, 0.38]` / 0° `likely`; `11920` +180° (§7.8–7.9) | Timing |
| Corner ground moves | 29/33 front pairs align at 0.693–0.702; t9 = 1 everywhere | — | Category `[0, 0, 0.70]` / 180°, back `[0, 0, 0.38]` / 0°; flurry reversals `[0, 0, 0.75]` / −176° (§7.10, §7.12) | Authored strike overlaps |
| Corner elevated moves | 19 front + 4 back starts on the turnbuckle; 0.63 m rise, 0.70–0.88 m root shift | — | Defer, or accept the snap with the solved anchor (§7.11) | Source climb or snap |
| 107/108/109 | CSV rows; byte-identical copies; exits 48/51 | Provisional `11878` on 107; `grabCounter` hook | `[0, 0, 0.62]` / 180° `hypothesis`; single clip pair; facing rule (§7.13–7.14) | Contact-distance placement; `11879` role |

---

## 7. Numbered decisions needed before integration

Verified facts are listed in §§2–5. Everything below is a VPG contract choice. Each approved item
needs an `UNVERIFIED` marker wherever no CSV row exists, and no proposed placement carries `raw`.
Exact entries are in
[`proposed-catalog-manifest.json`](back-corner-counter-packet/proposed-catalog-manifest.json).

1. **Back lock-up slice.**
   - Map `11909–11912`.
   - Add a narrow schema exception like `shared_front_lockup` for `11910/11912`, with placement
     **`[0, 0, 0.70]` m / 0°** (`likely`; `0/31` and `0/39` core frames).
   - Timing stand-ins `UNVERIFIED`:
     - `11909/11910`: 30 updates, `loop: true, rootMotion: false`.
     - `11911/11912`: 38 updates, `rootMotion: true`, end code 1 → 48.
2. **Back release end turn and re-basing.**
   - Engine end turn `11912` = **+180°** (`UNVERIFIED`; CSV-convention equivalent −2048 units under
     `cc155344`) and `11911` = 0°.
   - Hand off release → `12519` **re-based** onto the final pelvis (2.8 cm). As-is pops 29.3 cm.
3. **Back-grab contact.**
   - Blender puts clean back contact at **49–75 u** pelvis separation within about −13°…+36° of the
     grabber's facing.
   - Option A: keep `frontLockup.ts`'s 96 u / ±80° search for both sides (a superset).
   - Option B: tighten back grabs (for example ≤ 80 u / ±45°).
   - Either way, reuse `frontLockupPosition` with placement yaw 0° for the six-update positioning.
4. **Back-grapple move placement (critical).** Replace `[0, 0, 0.16]` with the pose-aligned
   **`[0, 0, 0.39]` / 0°** (`hypothesis`), first on the 14 verified sandbox moves. The `raw` source
   bytes must move out of `placement` into a note, because the translation is no longer derived from
   them. Then choose:
   - (a) extend to all 76 lock-up-entry back-grapple targets, which the category survey supports;
   - (b) only the verified 14; or
   - (c) per-move nearest core-free placements, which pop 2.4–31 cm at the handoff.

   Also accept as known limitations:
   - Falling Back Drop's 37–43 cm frame-0 pop, at every placement;
   - the authored clinch overlaps of School Boy and Rear Naked Choke.
5. **Back reversals 84/85/162.**
   - Approve the per-counter alignment placements (attacker 0.70–0.85 m behind; `hypothesis`): Counter
     Elbow Strike `[−0.01, 0, −0.84]` / 2°, Counter Grapple `[−0.01, 0, −0.78]` / 2°, Counter Groin
     Kick `[0.05, 0, −0.85]` / −7°, Counter Russian Leg Sweep `[0.01, 0, −0.85]` / −2° and Hip Push
     `[−0.01, 0, −0.70]` / 4°.
   - Accept the throw overlaps of Counter Grapple and Russian Leg Sweep.
   - `162` stays giant-only.
6. **Spin transitions stay deferred.**
   - Record kinds 5, 6 (= `11939/11940`) and 13 as identity evidence only, with their measured end
     turns and start placements.
   - Wire them only once a selector (for example the `127/129` back options or the untraced C-Right
     option) and timing are supplied.
7. **Corner front lock-up.**
   - Add a catalog entry for **`11913`** (proposed id `front-turnbuckle-lock-up-actor-11913`) and pair
     it with `11914`.
   - Map both. Placement **`[0, 0, 0.70]` / 180°** (`likely`); timing stand-in 30 / 30, loop.
   - **Entry rule:** a grab connecting on a target in state **24** code 7 (`12056`), or 23, should set
     `hold.turnbuckle`. Two code changes follow:
     - `frontLockup.ts` keys it off `LOCATION.TURNBUCKLE`, which is the *perched* bit, today.
     - The grab target states need 23/24 added.
   - **Positioning:** keep the cornered receiver at its stuck anchor and move the actor
     (actor = receiver − `rotate(P)`), not the reverse.
8. **Corner back lock-up.**
   - Map `11917–11920`, placement **`[0, 0, 0.38]` / 0°** (`likely`).
   - Entry from a code-8 target (`12057`, facing the corner) grabbed from behind.
   - Timing stand-ins 24 (loop) and 42 (release).
9. **Corner releases.**
   - `11919` = 0° and `11920` = **+180°** engine end turn; both end code 1 → 48 (3.6 cm into
     `12519`).
   - For the front corner no shared release exists. Choose between:
     - R does nothing in a corner lock-up;
     - reuse `11907/11908` (unreviewed in a corner); or
     - keep an explicit gap.
10. **Corner ground-level move placements.**
    - Front flurry category **`[0, 0, 0.70]` / 180°** for the 7 sandbox moves, optionally for the 29
      aligned catalog targets.
    - Turnbuckle-back Forearm Smash **`[0, 0, 0.38]` / 0°**.
    - All `hypothesis`, accepting the authored knee/stomp overlaps.
11. **Elevated corner moves (Superplex 123, Super RB / Super DDT 128, Super Back Drop
    134/136/138/139).** Choose:
    - (a) defer them, which leaves only Forearm Smash 130/132 for back-corner grabs, and choose what
      the empty slots do;
    - (b) accept a one-update snap onto the turnbuckle with the solved anchor and the `hypothesis`
      placements from §4.4. Super Back Drop's receiver passes within 0.2 cm of the post axis.
12. **t9 reversal placements.**
    - Flurry reversals 1/4–4/4 **`[0, 0, 0.74–0.76]` / −175…−178°** (one shared `[0, 0, 0.75]` / −176°
      is within 1.5° / 1 cm).
    - Turnbuckle-back reversal `15700/15701` `[0.01, 0, −0.43]` / −1°.
    - The superplex reversals and `15704/15705` inherit decision 11 (defender pops 50 / 33 cm).
13. **108/109 placement and facing.**
    - Choose (a) a fixed **`[0, 0, 0.62]` / 180°** (`hypothesis`, core-free; the grabber pops 8–36 cm
      depending on the contact gap), or (b) a contact-distance placement `max(0.62, separation −
      0.03)` m.
    - Decide whether the blocker turns to face the grabber at counter start. Today the grabber is
      snapped in front of the blocker's current yaw.
14. **108/109 and 107 clip selection.**
    - Play `11858/11859` for every counter: `11881/11882` are byte-identical copies, so no `#1/#2`
      selector is needed.
    - Exits verified from CSV: `11858` → 48; `11859` → **51** (end 3, engine +0.35°), not 50.
    - Keep provisional `11878` (= `11877`) on 107. `11879/11880` remain an untraced alternative.
15. **Out-of-scope identities to carry forward.** Kind 8 (`11921–11924`) and kind 4 (`11925–11928`)
    go to a future **apron lock-up** packet (slots 145–152). `12438` and slot 124's chop
    (`13090/13091`, unreachable for style 0) stay unresolved.

---

## 8. Reproducing

```sh
# 1. Blender study (background, nothing saved; about 10 min in total)
S=<scratch dir>
/opt/blender/blender -b --factory-startup --python docs/animations/back-corner-counter-packet/scripts/pkgi_review.py -- run $S/study.json \
    back_lockup back_release spins back_moves back_grab counter_108_109 corner_lockups corner_moves corner_geometry
/opt/blender/blender -b --factory-startup --python docs/animations/back-corner-counter-packet/scripts/pkgi_review.py -- run $S/study.json \
    corner_elevated recommended_eval
# 2. Survey + manifest (embeds the condensed study)
python3 -I docs/animations/back-corner-counter-packet/scripts/survey.py --blender $S/study.json
# 3. Contact sheets
/opt/blender/blender -b --factory-startup --python docs/animations/back-corner-counter-packet/scripts/pkgi_review.py -- render $S/study.json
python3 -I docs/animations/back-corner-counter-packet/scripts/build_sheets.py --delete-raw
```

For a live review through Blender MCP, `exec` `pkgi_review.py` with `VPG_REPO` set, then call
`show_members(...)` / `render_panel(...)`. It only ever uses the `VPG Package I Review` scene.

## 9. Approved integration limits

The runtime uses the surveyed `[0, 0, 0.39]` m back-grapple placement for
all 76 lock-up-entry catalog targets and the manifest's fixed giant fallback
target `17163`. Falling Back Drop has an authored 37–43 cm jump at frame zero.
School Boy and Rear Naked Choke retain their authored clinch overlaps. Counter
Grapple and Counter Russian Leg Sweep retain their authored throw overlaps.

Front corner break-off and unsupported corner options stop at explicit gaps.
Elevated corner bases and reversals, along with corner hold continuations
without reviewed placement, remain gated. Spin and apron lock-ups, the
alternate block clips `11879/11880`, dazed counters, `12438` and the
slot-124 sentinel `13090/13091` remain deferred.
