# Apron lock-ups 145–152, whip wall crash 21, over the top rope 112 and apron corner / handling states (Package J source packet)

Reviewed **2026-11-27** on top of `c4f69366` with Blender 5.0.1 through Blender MCP (addon 1.8,
protocol 15). The live review scene is a new one, **`VPG Package J Review`** (collection
`VPG_PackageJReview`). The BVH sweeps, world audits and Workbench renders ran in the same Blender 5.0.1
build in background mode (`/opt/blender/blender -b --factory-startup`, nothing saved), with the same
harness. A headless GLB/CSV survey supplies identities, timing, roster joins, end states and handoffs.
Methodology, coordinate conventions, BVH core-overlap criteria and layout follow
[IMPLEMENTATION-PLAN.md § Evidence contract between agents](../IMPLEMENTATION-PLAN.md#evidence-contract-between-agents)
and the Package B/E/G/H/I packets, most directly the
[back/corner/counter packet](back-corner-counter-packet.md) and the
[ring-positions Increment 2 packet](ring-positions-inc2-packet.md).

**Rule boundary.** This packet changes no catalog, map, schema, loader, test, runtime, `dist/` or
combat-spec file. No repository GLB was edited and no `.blend` was saved. Only the new scene was
created; `Scene`, `VPG Ordinary Grapple Review`, `VPG Recovery Clip Review`, `VPG Mat Source Review`,
`VPG Ring Positions Review`, `VPG Ring Positions Inc2 Review` and `VPG Package I Review` were not touched.

**Approval status.** The user approved every recommendation in §8 on **2026-11-27**. That approval is
recorded here; nothing is applied. Integration into `src/`, `data/` and `tests/` is a separate step for
the coding owner, and every stand-in without a CSV row still needs an `UNVERIFIED` marker in code.
**No proposed placement carries `raw`.**

## Artifacts

| File | Purpose |
| --- | --- |
| [`analysis.json`](apron-lockup-m9-packet/analysis.json) | 152 surveyed GLBs: identities, byte/sample equality, CSV joins, roster slots, lock-up/release kinematics, grab attempts, every apron move's end state against its location code, State 21/112 audits, the handling-state pose search, and the condensed Blender study under `blender` |
| [`proposed-catalog-manifest.json`](apron-lockup-m9-packet/proposed-catalog-manifest.json) | Exact entries for `animation-file-map.json`, catalog pairs/placements, the schema exception and the timing / end-turn / location stand-ins, each tied to a §8 decision. Nothing is applied |
| [`scripts/glb_tools.py`](apron-lockup-m9-packet/scripts/glb_tools.py) | Headless GLB decoder (same forward kinematics as `src/data/combat/clips.ts`), copied from the Package H/I packets |
| [`scripts/pkgj_common.py`](apron-lockup-m9-packet/scripts/pkgj_common.py) | Shared numpy transforms with surface heights, ring/apron world geometry, the apron anchors, the move list and the id → path map |
| [`scripts/pkgj_review.py`](apron-lockup-m9-packet/scripts/pkgj_review.py) | Blender 5.0.1 harness: GLB import, skinned-mesh caching, BVH contact, the sweep and world-audit jobs, live display (`show_members`) and the contact-sheet plan |
| [`scripts/recommend.py`](apron-lockup-m9-packet/scripts/recommend.py) | The explicit rules that turn the Blender study into the recommended placements |
| [`scripts/survey.py`](apron-lockup-m9-packet/scripts/survey.py) | `python3 -I docs/animations/apron-lockup-m9-packet/scripts/survey.py --blender <study.json>` regenerates both JSON files (about 40 s) |
| [`scripts/manifest.py`](apron-lockup-m9-packet/scripts/manifest.py) | Builds the manifest from `analysis.json` |
| [`scripts/build_sheets.py`](apron-lockup-m9-packet/scripts/build_sheets.py) | Stitches the raw renders into the JPEG sheets; `--delete-raw` removes them |
| [`apron_lockups_kind8_kind4.jpg`](apron-lockup-m9-packet/screenshots/apron_lockups_kind8_kind4.jpg) | Kind 8 and kind 4 lock-ups and releases across the ropes at their placements, grab contact from the ring and from the apron |
| [`apron_moves_and_reversals.jpg`](apron-lockup-m9-packet/screenshots/apron_moves_and_reversals.jpg) | 145, 146, 148 (both variants), 149, 149/150, 150, 151 and 152 at the track anchor |
| [`whip_wall_crash_21.jpg`](apron-lockup-m9-packet/screenshots/whip_wall_crash_21.jpg) | `12005 → 12004 / 12003` at sphere contact against the recommended 1.00 m trigger |
| [`over_the_top_112.jpg`](apron-lockup-m9-packet/screenshots/over_the_top_112.jpg) | Floor falls, apron-side starts, apron landings and the same-level fall that floats |
| [`apron_corner_c0.jpg`](apron-lockup-m9-packet/screenshots/apron_corner_c0.jpg) | Apron limit `(1.78, 2.65)`, post `(2.80, 2.80)`, the three continuation paths, the authored climb route |
| [`handling_candidates.jpg`](apron-lockup-m9-packet/screenshots/handling_candidates.jpg) | 58/59 and 60/61 candidates, the carry loop, the carried-forward corner climb |

**Conventions** (as in `src/game/combat/animation.ts`, `pairedMoves.ts`, `location.ts` and the earlier packets):
- Placements are in metres; contact distances are in game units (1 unit = 1 cm).
- +Y is up and a clip starts facing +Z. `rotate(v, yaw)` is right-handed about +Y and `bearing(v) = atan2(x, z)`.
- A placement is the receiver root relative to the actor root, in actor-local metres, plus a yaw. Its y is
  a surface difference: each member's base y comes from its own location (Package H Increment 2 decision 1).
- Engine end turn = **−`end_turn_units` × 360 / 4096** for `nm-engine-animations.csv` and **360 − a**
  (a ≥ 180) else **−a** for `nm-move-timing.csv` (`cc155344`, `src/data/combat/timing.ts`).
- **World (ring side 0, +Z):** ropes at z = 2.30 (wall band 0–1.30 m above the mat), apron box 2.35–2.95
  (1D track 2.65, tangential limit ±1.78, box ±2.08), skirt 2.80, post (2.80, 2.80), floor y = 0, ring mat
  and apron y = 0.90 (`nm-ring-geometry.csv`, MOVEMENT §2.2/§2.6). A standing ring wrestler's pelvis stops at
  **2.00** (30-unit wall sphere). Rope lines drawn at 0.45/0.85/1.25 m above the mat are the Package I props;
  only the 0–1.30 band is sourced.
- **Apron anchor:** the apron member stands on the track `(0, 2.65)` facing the ring (yaw 180, as
  `locomotion.ts alignApron` does); the ring member is derived from the placement.
- Handoffs: *as-is* means the next clip draws its frame 0 at the body root (`AnimationPlayer`); *re-based*
  means its frame-0 pelvis goes on the previous final pelvis (`continueWith`). Every handoff was measured at
  headings **0°, 90°, 180° and 275°**, and every number came out identical at all four.
- BVH sets: *core* = pelvis, lower-abdomen, upper-body, neck, head and upper legs on both bodies. *Grip* =
  arm faces against the other body's torso. *Hand* = actor hand/forearm faces touching any receiver face.

---

## 1. Executive summary

1. **Identities are clean.** All 152 surveyed GLBs carry `asset.extras.animation_file ==
   animations[0].extras.file` and the expected id, on a 30 Hz time base. The eight apron lock-up clips
   `11921–11928` and the apron attempts `11902/11903` have **no CSV row**. Every apron move, counter,
   State 21 clip and State 112 clip has one.
2. **Kind 8 (ring attacker → apron defender, 145–147) is core-free from z = 0.72.**
   - Release kind 11 (`11923/11924`) is core-free from 0.70.
   - Proposal: `[0, 0, 0.73]` / 180° (`likely`). Lock-up 0/31 core frames with grip 31/31; release 0/34.
   - On the track the ring actor's root sits at **1.92**, inside the 2.00 limit.
   - The release lands both members on their own surface with no end turn: actor → `12519` 0.0 cm,
     apron receiver → `11745` 3.2 cm.
3. **Kind 4 (apron attacker → ring defender, 149–151) is core-free from z = 0.84.**
   - Release kind 12 (`11927/11928`) is core-free from 0.78.
   - Proposal: `[0, 0, 0.85]` / 180° (`likely`). The receiver's authored +0.09 m pelvis offset explains the
     wider gap.
   - Ring receiver root **1.80**; `11928` ends exactly in `12519` (0.0 cm re-based).
   - The apron actor `11927` ends **exactly on `12559` frame 0** (0.0 cm). `12559` (CSV: 13 updates,
     end 1 → 48) then reaches the apron stance `11745` within 1.8 cm.
4. **Grabs reach across the ropes, but today no code path starts an apron lock-up.**
   - `grabContacts` gives an apron grabber no contacts, and a ring grabber only targets ring wrestlers.
   - Blender contact from the ring: `11892/11893` touch an apron target on the track with the grabber's
     pelvis at **1.75–1.97** (inside 2.00) and a pelvis gap of **68–91 u**.
   - From the apron, the apron-authored attempts `11902/11903` start in `11745` (10.2 / 4.1 cm) and do not
     travel forward. `11892/11893` would lunge 0.48–0.77 m into the ropes.
5. **All 15 apron move/counter pairs line up with their lock-up.**
   - Frame-0 alignment puts kind-8 moves at z 0.72–0.73 and kind-4 moves at 0.75–0.85, with 1.2–7.2 cm of
     receiver error.
   - Every terminal member's world end agrees with its CSV location code, with a vertical pop of ≤ 3 cm.
   - Every turned member ends within 0.1–4.2° of the `cc155344` engine turn.
   - Suplex-family throws carry the thrown member over the top rope (pelvis 1.43–1.59 m above the mat at
     the rope plane). Chokeslam, Powerbomb and Tiger Driver receivers cross at 0.94–0.97 m, below the
     assumed top-rope line.
6. **State 21's authored crash needs the wall about 1 m ahead.**
   - Timing rows are verified: `12005` 11 updates → `12004` 25 (→ 48) or `12003` 49 (end 4 → 50,
     stun type 4). `12006/12007` are sample-identical copies.
   - At sphere contact (pelvis 0.30 m from the wall) the legs go **41–68 cm** through it, and **69–73 cm**
     even with the pelvis clamped.
   - The chain is clean only if `12005` starts with its pelvis **0.91–0.98 m** from the wall plane.
7. **Only kinds 1 and 2 of State 112 work from a ring start.**
   - `12143/12144` start at the wall-sphere limit, cross the rope plane with the pelvis 1.17–1.21 m above
     the mat, and land face down / face up on the floor at z ≈ 4.0, clipping the apron edge by ≤ 7.3 cm.
   - Kinds 5/7/8/9 clear the apron block only from starts at **2.50–2.94** (beyond the rope plane).
   - Kinds 3/4 (`12145/12146`) land standing and dazed on the apron (12558: 3.5/3.6 cm). Kind 6 (`12152`)
     lies across the apron with its legs under the bottom rope.
   - `13054–13061` (four unique, four byte-copies) have **no 0.90 m drop**, so from the ring they end lying
     0.90 m above the floor.
   - `12162/12163` are floor get-ups. `12910 = 12126` is an apron → ring leap, not a fall.
   - The CSV end turns match the GLB on every clip (engine sign ≤ 5.5° error, raw sign 34–180°).
8. **No continuous apron corner path is clean, and no corner clip exists.**
   - The L path along both tracks passes **1.3 cm** from the post axis and through the turnbuckle.
   - The chord goes 36 cm, and the arc about the post 50 cm, inside the ring.
   - The only authored way round is the existing apron climb → perch → outside climb-down onto the
     adjacent apron (Package H Increment 2 §4.2–4.3).
9. **Handling states: real candidates exist, but 58/59, 60/61 and 89/90 stay deferred.**
   - An uncatalogued family `12061–12073` starts in the stuck-in-corner poses (0.0–1.0 cm). `12065/12067/12069`
     are pulled out of the corner (58/59 candidates), and `12071` is turned round from code 7 to the code-8
     pose (178.7°, a 60/61 candidate).
   - There are no timing rows, and BVH contact does not single out the pairings.
   - Carries (89/90) are move-specific: a main record lifts out of the front lock-up and its master + 1
     continuation loops with zero travel. Undertaker's slot 35 Rope Drop Clothesline (188 → 189) is the
     only sandbox carry. The arrival and finish are untraced.
10. **Carried forward (out of scope).**
    - `12099/12100` and `12101/12102` are the source-authored climbs from the corner lock-ups to the
      superplex-family and Super Back Drop starts (2.3–4.1 cm). This corrects Package I §4.4, which found no
      such clip.
    - `11991–11994` are corner Irish-whip starts, core-free at the corner front placement.

---

## 2. Identity, timing and roster inventory

### 2.1 Apron lock-up, release and attempt clips

| File | Catalog id | In file map | CSV timing | Samples (hf) | Root travel (m) | Loop wrap (cm) | Frame 0 (evidence) |
| ---: | --- | --- | --- | ---: | --- | ---: | --- |
| 11921 | `lock-up-actor-kind-8` | no | **absent** | 31 (30) | (0.02, 0, 0) | 2.8 | ring actor, reaching forward over the ropes |
| 11922 | `lock-up-target-kind-8` | no | **absent** | 31 (30) | 0 | 2.9 | apron receiver |
| 11923 | `lock-up-actor-kind-11` | no | **absent** | 17 (16) | (0, −0.02, −0.05) | — | 2.0 cm from `11921` f0; ends in `12519` (0.0 cm) |
| 11924 | `lock-up-target-kind-11` | no | **absent** | 34 (33) | (0, +0.13, 0) | — | 1.2 cm from `11922` f0; ends in `11745` (3.2 cm, −0.7°) |
| 11925 | `lock-up-actor-kind-4` | no | **absent** | 31 (30) | 0 | 2.1 | apron actor |
| 11926 | `lock-up-target-kind-4` | no | **absent** | 31 (30) | 0 | 2.2 | ring receiver (pelvis +0.09 m forward) |
| 11927 | `lock-up-actor-kind-12` | no | **absent** | 41 (40) | (0, −0.01, +0.07) | — | 1.5 cm from `11925` f0; ends **on `12559` f0 (0.0 cm)** |
| 11928 | `lock-up-target-kind-12` | no | **absent** | 35 (34) | (0, +0.06, −0.29) | — | 1.9 cm from `11926` f0; ends in `12519` (0.0 cm) |
| 11902 | `grapple-attempt-kind-5` | no | **absent** | 27 (26) | 0 | — | 10.2 cm from `11745`; max hand reach f9 |
| 11903 | `grapple-attempt` | no | **absent** | 35 (34) | 0 | — | **4.1 cm from `11745`**; max hand reach f18–19 |

- **Which side is which.** Both clips of each pair reach forward along +Z, so each pair is face to face
  around 180°. The roles come from the moves the lock-ups feed:
  - Club to Chest (145) has its attacker at location code 1 (ring), so the kind-8 actor is in the ring.
  - Arm Breaker (149) has its attacker at code 3 (apron), so the kind-4 actor is on the apron.
  - Package I §4.1 found the same split by pose (1.5–3.6 cm).
- **Weak and strong apron attempts.** The ring attempts are 22 (weak) and 34 (strong) updates long.
  `11902` (26 hf) and `11903` (34 hf) are the nearest analogues; that pairing is a VPG stand-in.
- **Releases are not loops.** The 36.6–55.8 cm difference between the first and last frames of
  `11923/11924/11927/11928` is the release itself, not a loop wrap.

### 2.2 Apron moves and own-slot counters (timing rows verified)

| Move | Actor / target | Record | Length (hf) actor / target | End code actor / target | Location code actor / target | Engine end turn actor / target | t9 |
| --- | --- | ---: | --- | --- | --- | --- | ---: |
| Club to Chest | `16827/16828` | 719 | 81 / 91 | 1 / **21** | 1 / **2** | 0° / **+90°** | 1 |
| Suplex to Inside | `16825/16826` | 720 | 74 / 83 | 20 / 28 | 1 / 1 | 0° / 0° | 1 |
| Suplex Reverse (148) | `16831/16832` | 722 | 74 / 70 | 1 / 3 | 1 / 1 | **+180°** / +0.4° | 1 |
| Suplex Reverse to Outside (148) | `16833/16834` | 723 | 135 / 113 | 1 / 28 | 3 / 2 | +1.4° / 0° | 1 |
| Arm Breaker | `16841/16842` | 724 | 89 / 89 | 1 / 20 | 3 / 1 | 0° / 0° | 1 |
| Guillotine | `16839/16840` | 725 | 50 / 52 | 1 / 42 | **2** / 0 | 0° / −0.4° | 1 |
| Guillotine Drop | `16837/16838` | 726 | 49 / 61 | 1 / 42 | **2** / 1 | **−139.9°** / +27.8° | 1 |
| Chokeslam to Outside | `16853/16854` | 731 | 105 / 108 | 1 / 38 | 2 / 2 | **+180°** / −89.6° | 1 |
| Suplex Reversal to Inside (152) | `16859/16860` | 734 | 124 / 133 | 20 / 28 | 1 / 1 | 0° / 0° | 1 |
| *Survey only:* Suplex to Outside | `16843/16844` | 730 | 96 / 74 | 1 / 28 | 3 / 2 | 0° / 0° | 1 |
| *Survey only:* Powerbomb to Outside | `16855/16856` | 732 | 122 / 124 | 1 / 38 | 2 / 2 | +180° / −120.2° | 1 |
| *Survey only:* Tiger Driver to Outside | `16857/16858` | 733 | 133 / 134 | 20 / 38 | 2 / 2 | −89.6° / −89.6° | 1 |
| *Survey only:* Sunset Flip Over Ropes | `16835/16836` | 729 | 90 / 90 | **0** / **0** | 1 / 1 | 0° / 0° | 1 |
| *Survey only:* Praying Rope Walk | `16847/16848` (+ part 2 `16849/16850`) | 727 (+728) | 86 / 86 | **0** / **0** | 1 / 1 | 0° / 0° | 1 |

Notes on the table:

- **End code 0.** Sunset Flip and Praying Rope Walk end in a continuation (Praying Rope Walk carries the
  carry flag `to_a_corner`, and its part 2 is a repeat loop), so their end state is not terminal.
- **Duplicates and unreferenced files in the category:**
  - Record 721 (`16829/16830`) is **sample-identical** (same BIN chunk) to Suplex to Inside.
  - `16846` equals the Arm Breaker target. `16845` shares its frame 0 with the Arm Breaker actor but differs
    by up to 11.0 cm.
  - `16851/16852` are unnamed and unreferenced.
- **Category size.** The two directories hold 8 + 24 files, as the task states.

### 2.3 Roster: The Rock, Steve Austin, Undertaker, Kane (`nm-resolved-movesets.csv`)

| Slot | The Rock | Steve Austin | Undertaker | Kane | Reversible |
| ---: | --- | --- | --- | --- | --- |
| 145 (weak, ring → apron) | Club to Chest | same | same | same | yes |
| 146 (strong) | Suplex to Inside | same | same | same | yes |
| 147 (Special!) | — | — | — | — | — (no roster wrestler fills 147) |
| 148 (counter, defender on the apron) | Suplex Reverse | Suplex Reverse | **Suplex Reverse to Outside** | **Suplex Reverse to Outside** | no |
| 149 (weak, apron → ring) | **Arm Breaker** | Guillotine | Guillotine | Guillotine | yes |
| 150 (strong) | **Guillotine** | Guillotine Drop | Guillotine Drop | Guillotine Drop | yes |
| 151 (Special!) | — | — | **Chokeslam to Outside** | — | yes |
| 152 (counter, defender in the ring) | Suplex Reversal to Inside | same | same | same | no |
| 154 (fixed, from the floor) | record 746 `16870/16871` (Package H inc 2) | same | same | same | no |

- `nm-slot-map.csv` makes 147 and 151 conditional on a capability bit: "Special! at grab AND strong,
  **has 147** (params+0x3C&0x80)", and the same for 151 (`&0x100`).
- `grappleRules.ts` returns 147/151 on any special pick today (§8.8).
- Every 145/146/149/150/151 record is reversible. A won lock-up roll therefore always reaches the
  defender's own 148 or 152 (REVERSALS §3.1).

### 2.4 Byte and sample equality

| Files | BIN chunk identical | Decoded max joint, all samples | Meaning |
| --- | --- | ---: | --- |
| 12006 / 12003, 12007 / 12004 | yes | 0.0 cm | State 21 "variants" are copies (same CSV rows) |
| 13056 / 13054, 13057 / 13055, 13060 / 13058, 13061 / 13059 | yes | 0.0 cm | four unique same-level falls |
| 12910 / 12126 | yes | 0.0 cm | apron → ring leap (Package H inc 1) |
| 16829 / 16825, 16830 / 16826 | yes | 0.0 cm | record 721 = Suplex to Inside |
| 16846 / 16842 | yes | 0.0 cm | Arm Breaker target copy |
| 16845 / 16841 | no | 11.0 cm (f0 identical) | Arm Breaker actor variant |
| 12145 / 12146, 12162 / 12163, 11902 / 11903 | no | — | genuinely different clips |

---

## 3. Pillar 1: apron lock-ups, grabs across the ropes, apron moves and counters

![Apron lock-ups](apron-lockup-m9-packet/screenshots/apron_lockups_kind8_kind4.jpg)

### 3.1 BVH sweeps (1,025 placements per family)

The grid was yaw 170–190° (5°), x ±0.10 m (0.05 steps) and z 0.40–1.20 m (0.02 steps), on every baked
sample. The release was swept on the same grid as its lock-up, because they share an origin (1.2–2.0 cm).

| z (m), x = 0, yaw 180° | 0.64 | 0.66 | 0.68 | 0.70 | **0.72** | 0.74 | 0.76 | 0.78 | 0.80 | 0.82 | **0.84** | 0.86–1.20 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| kind 8 `11921/11922` / release `11923/11924` max core pairs | 43 / 41 | 38 / 36 | 36 / 27 | 25 / 0 | **0 / 0** | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| kind 4 `11925/11926` / release `11927/11928` max core pairs | 142 / 76 | 126 / 72 | 106 / 70 | 89 / 54 | 85 / 44 | 74 / 28 | 68 / 19 | 49 / 0 | 24 / 0 | 4 / 0 | **0 / 0** | 0 / 0 |

- **Kind 8.**
  - Clean bands: lock-up from z 0.72, release from 0.70, both holding to 1.20 on every tested yaw and x
    line (0.68–0.76 across lines).
  - At the recommended `[0, 0, 0.73]` / 180°: lock-up 0/31 core frames with grip and hand 31/31; release
    0/34 with grip 18/34.
  - The approved front lock-up value `[0, 0, 0.74]` is also clean here (0/31, 0/34).
- **Kind 4.**
  - Clean bands: lock-up from 0.84 (0.76–0.96 across lines), release from 0.78.
  - At the recommended `[0, 0, 0.85]` / 180°: lock-up 0/31 with grip 31/31; release 0/41 with grip 10/41.
  - At 0.74, kind 4 overlaps on all 31 frames (74 pairs), so the front lock-up value does not carry over.
- **Rule** (`recommend.py`): the smallest z on the x = 0 / 180° line from which the lock-up *and* its
  release stay core-free, plus 0.01 m, as in Package I. Quaternion `[0, 1, 0, 0]`, `likely`.

### 3.2 World geometry at the track anchor

| Pair | Ring member root z (m) | Ring member pelvis z over the clip (m) | Apron member pelvis z over the clip (m) | Parts past the rope plane, in the band (cm): torso / arms / legs | Apron block, mat or floor penetration |
| --- | ---: | --- | --- | --- | --- |
| kind 8 lock-up | **1.92** | 1.92–1.96 | 2.65–2.68 | ring −0.2 / 24.9 / 3.3; apron −9.4 / 10.4 / 5.6 | none |
| kind 11 release | 1.92 | 1.88–1.93 | 2.48–2.65 | ring −5.6 / 15.1 / 10.1; apron 16.5 / 42.2 / 6.7 | none |
| kind 4 lock-up | **1.80** | 1.89–1.93 | 2.62–2.63 | apron −3.0 / 30.1 / −6.2; ring 3.4 / 15.0 / 9.5 | none |
| kind 12 release | 1.80 | 1.60–1.89 | 2.56–2.65 | apron 4.9 / 36.2 / 8.5; ring −0.1 / 8.2 / 8.0 | none |

- **The ropes.**
  - Only arms reach across the rope plane during the lock-ups (10–30 cm), with torsos within 3.4 cm of it.
  - Where the torsos reach the rope plane they are 1.10–1.35 m above the mat, around the top-rope line.
  - During the kind-11 release the apron receiver leans 16.5 cm over the rope line. The ring actor's foot
    slides ≤ 10 cm past it on 14 frames.
- **The surfaces.** Each member keeps to its own surface through lock-up and release:
  - ring pelvis ≤ 1.96, inside the 2.00 limit;
  - apron pelvis 2.48–2.68, inside the 2.35–2.95 apron box;
  - apron feet always on the box (0 unsupported foot vertices).
- **Why the gap is 0.73 / 0.85.**
  - The lock-ups are authored to the apron geometry. With the apron member on the 2.65 track, the
    clean placement leaves the ring member exactly where a ring wrestler can stand.
  - The pelvis gap is 0.72 m for kind 8 and 0.74 m for kind 4.

### 3.3 Releases, end turns and handoffs (headings 0/90/180/275, identical)

| Handoff | Actor (cm) | Receiver (cm) |
| --- | ---: | ---: |
| kind 8 loop wrap / lock-up → release at the loop point / worst lock-up frame | 2.8 / 2.0 / 16.0 | 2.9 / 1.2 / 13.2 |
| `11923` → `12519` (ring), `11924` → `11745` (apron), turn 0°: as-is / re-based | 1.0 / **0.0** | 3.2 / 3.2 |
| kind 4 loop wrap / lock-up → release at the loop point / worst lock-up frame | 2.1 / 1.5 / 18.3 | 2.2 / 1.9 / 18.0 |
| `11928` → `12519` (ring), turn 0°: as-is / re-based | — | 9.0 / **0.0** |
| `11927` → `11745` directly (apron) | 30.9 / 29.1 | — |
| `11927` → **`12559`** (re-based) → `12559` end vs `11745` | **0.0** → 1.8 | — |

- **No release turns.** All four release ends face the same way as their next stance (0.0°, −0.7°, 2.3°,
  0.0°), so every release end turn is **0°**. Both members keep facing each other across the ropes, and the
  apron member stays facing the ring, as `alignApron` requires.
- **The kind-12 apron actor.** `11927` ends in a bent "dazed kind 4" pose. Playing `12559` (CSV row:
  13 updates, end 1 → 48) as a re-based continuation lands it in the apron stance with no visible jump.
  Going straight to `11745` pops 29–31 cm.

### 3.4 Grab contact across the ropes

| Grabber (window) | Target | Clean grip band, placement z (m) | Pelvis gap at contact (units) | World result on side 0 |
| --- | --- | --- | --- | --- |
| `11892` weak (f13–14) from the ring | `11745` on the track | 1.40–1.58 | **68–89** | grabber pelvis **1.79–1.97** (≤ 2.00) |
| `11893` strong (f20–21) from the ring | `11745` on the track | 1.08–1.30 | **68.5–91** | grabber pelvis **1.75–1.97** |
| `11903` strong-length (f17–19, max reach) from the apron | `11737` in the ring | 0.82–1.08 | 76–103.5 | ring target root 1.57–1.83 |
| `11902` weak-length (f8–10, max reach) from the apron | `11737` in the ring | 0.94–1.14 | 83–104 | ring target root 1.51–1.71 |
| `11892` / `11893` played from the apron (comparison) | `11737` in the ring | 1.30–1.60 / 0.96–1.30 | 59–92 / 56.5–91 | the grabber's pelvis would travel 0.71 / 0.38 m forward by the window, past the rope plane |

- **From the ring.**
  - The grab already reaches an apron target. Its pelvis gap fits `frontLockup.ts`'s 96-unit cap and its
    contact cone, and the attempt's root motion is stopped by the wall sphere at 2.00, which is where the
    contact band lies.
  - What blocks it today is `grabContacts`' target filter (ring grabbers only see `LOCATION.RING` targets).
- **From the apron.**
  - `grabContacts` returns `[]` for an apron grabber.
  - The authored apron attempts start in `11745` and do not travel, so they are the right clips. Their grab
    windows have no CSV row; the frames of maximum hand reach are the stand-in.
  - The near half of their band fits the 96-unit cap.
- The contact *policy* (candidate order, joints, radii, windows) is a VPG contract, not something Blender
  can establish (§8.4).

### 3.5 Apron moves 145–147 and 149–151

![Apron moves and reversals](apron-lockup-m9-packet/screenshots/apron_moves_and_reversals.jpg)

Each placement is the frame-0 alignment to the lock-up receiver (the receiver's lock-up pose continues with
no pop), rounded to 0.01 m / 1°, `hypothesis`. BVH at that placement covers every sample.

| Move | Slots | Placement (m / deg) | Receiver error (cm) | Core (frames) | Top core part pairs | Grip / hand | Lock-up → move jump, actor / receiver: loop point (worst frame), cm |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| Club to Chest | 145 all four | `[−0.01, 0, 0.72]` / 177° | 2.8 | 72 (21/91) | upper-body > head 493 | 40 / 51 | 3.8 / 2.9 (16.0 / 15.6) |
| Suplex to Inside | 146 all four | `[0.00, 0, 0.73]` / −178° | 3.5 | 113 (55/83) | upper-body > head 1,830 | 65 / 45 | 7.4 / 3.6 (19.0 / 14.8) |
| Arm Breaker | 149 Rock | `[−0.01, 0, 0.76]` / 178° | 2.6 | 58 (17/89) | upper-body > upper-body 144 | 37 / 53 | 3.9 / 2.7 (18.8 / 21.0) |
| Guillotine | 149 Austin/UT/Kane, 150 Rock | `[−0.01, 0, 0.84]` / 180° | 1.6 | **0** (0/53) | — | 23 / 23 | 3.4 / 1.8 (19.9 / 18.7) |
| Guillotine Drop | 150 Austin/UT/Kane | `[−0.01, 0, 0.76]` / 180° | 1.9 | **0** (0/61) | — | 15 / 15 | 4.7 / 2.2 (18.3 / 19.8) |
| Chokeslam to Outside | 151 Undertaker | `[0.01, 0, 0.85]` / −177° | 3.5 | 132 (55/109) | upper-body > upper-body 522 | 82 / 88 | 4.7 / 3.6 (16.3 / 19.9) |
| *Survey:* Suplex to Outside | — | `[−0.02, 0, 0.78]` / 177° | 5.1 | 60 (35/97) | head > upper-body 375 | 51 / 54 | 6.4 / 5.1 |
| *Survey:* Powerbomb to Outside | — | `[0.00, 0, 0.75]` / −177° | 3.5 | 106 (81/125) | pelvis > head 594 | 81 / 97 | 4.7 / 3.5 |
| *Survey:* Tiger Driver to Outside | — | `[−0.01, 0, 0.76]` / −180° | 1.2 | 79 (64/135) | left-upper-leg > head 1,285 | 74 / 95 | 3.3 / 1.4 |
| *Survey:* Sunset Flip Over Ropes | — | `[−0.01, 0, 0.84]` / −179° | 1.6 | 160 (32/91) | pelvis > pelvis 660 | 29 / 40 | 6.4 / 2.0 |
| *Survey:* Praying Rope Walk | — | `[−0.01, 0, 0.85]` / 180° | 2.7 | **0** (0/87) | — | 32 / 87 | 5.7 / 3.1 |

- **Alignment, not a single category value.**
  - Kind-8 moves align at the lock-up's own z (0.72–0.73).
  - Kind-4 moves split into a 0.84–0.85 group (Guillotine, Chokeslam, Sunset Flip, Praying Rope Walk),
    which continues `11926`'s +0.09 m pelvis offset, and a 0.75–0.78 group (Arm Breaker, Guillotine Drop,
    the to-outside throws), whose targets start without it.
  - Either way the receiver continues within 1.2–5.1 cm. One category value would pop the other group by
    7–10 cm.
- **Overlap.**
  - The remaining core overlap is the authored lift clinch: the head tucked under the arm in every
    suplex/powerbomb, and the chokeslam grip. It is the same pattern Package I accepted for lifts.
  - The local sweep (±0.15 m / ±0.30 m / ±15°) finds clean placements 6–20 cm away only by breaking the
    clinch. Chokeslam and Sunset Flip have none.
- **Jumps.** The actor's lock-up → move jump of 3.3–7.4 cm is authoring; the actor root does not move.

**End states at the track anchor (joint world positions, location code applied at the clip end):**

| Move | Actor ends | Receiver ends | Rope crossing (pelvis height above the mat at the plane) | Platform clipping (max depth) |
| --- | --- | --- | --- | --- |
| Club to Chest | ring, 12519 (1.7 cm) | **floor** z 3.29, face down, pop −1 cm, facing +89.8° (engine +90°) | — (knocked off the apron edge) | receiver 12.9 cm into the apron edge, 7.5 cm below the floor |
| Suplex to Inside | ring, lying (code 20) | **ring** z −0.25, side-lying (code 28), pop 2 cm | receiver **1.59 m** inward (over the top rope) | ≤ 9.2 cm into the mat |
| Arm Breaker | **apron** 11745 (1.6 cm) | ring, face up (code 20) | — | ≤ 6.0 cm into the mat |
| Guillotine | **floor** z 3.63, 12519 (2.0 cm) | ring (code 0), lying (code 42) | — | actor 18.1 cm into the apron edge while dropping |
| Guillotine Drop | **floor** z 3.54, facing −140.1° (engine −139.9°) | ring, lying, +28.8° (engine +27.8°) | — | actor 5.8 cm; receiver ≤ 7.9 cm into the mat |
| Chokeslam to Outside | **floor** z 3.20, −175.8° (engine +180°) | **floor** z 3.97, −90.2° (engine −89.6°) | receiver 0.94 m outward | none |

Every member's world end height agrees with its location code's surface (pop −1 to +3 cm). Every
horizontal end position lies in the code's area (ring z < 2.30, apron 2.35–2.95, floor > 2.80).

### 3.6 Own-slot counters 148 / 152 (immediate, defender keeps root and yaw)

The defender, which was the lock-up receiver, plays the counter's actor half from its lock-up root. The
attacker is re-placed as the counter's receiver, as for back reversals 84/85 (REVERSALS §3.1). Each
placement continues the attacker's lock-up pose.

| Counter | Users | Defender | Placement (m / deg) | Core (frames) | Defender / attacker jump (cm) | Ends | Crossing |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Suplex Reverse (148) | Rock, Austin | apron (kind-8 receiver) | `[−0.01, 0, 0.72]` / −179° | 101 (50/75) | 4.6 / 7.2 | defender vaults into the **ring** (+180°, 2.6 cm to 12519); attacker doubled over 51 in the ring (11.1 cm) | defender pelvis **1.43 m** inward |
| Suplex Reverse to Outside (148) | Undertaker, Kane | apron | `[0.01, 0, 0.73]` / 180° | 45 (57/135) | 4.3 / 2.4 | defender stays on the **apron** (11745, 3.2 cm); attacker on the **floor** z 3.84 (code 28) | attacker pelvis **1.52 m** outward |
| Suplex Reversal to Inside (152) | all four | ring (kind-4 receiver) | `[0.00, 0, 0.82]` / −178° | 115 (103/134) | 10.2 / 3.0 | both in the **ring** (codes 20 / 28) | attacker pelvis **1.50 m** inward |

- The overlaps are the suplex clinch again.
- Suplex Reverse to Outside's defender sinks up to 25.5 cm into the apron surface while it throws. Its
  pose kneels at the 2.65 track, so this is an authored limitation of the 1D track anchor. Suplex to Outside
  shows the same (26.9 cm).

### 3.7 Category survey

- `moves/ringside/grapple-to-apron` holds 8 files: 3 unique pairs plus record 721's copy.
- `moves/apron/grapple-from-apron` holds 24 files: 11 pairs plus Praying Rope Walk part 2.
- All of them have `placement: null` today, and all were swept (`analysis.json blender.apron_moves`).
- The nine survey-only pairs carry recorded placements for a later roster (§8.5).

---

## 4. Pillar 2: whip wall crash (21) and over the top rope (112)

### 4.1 State 21 (`12003–12007`)

![State 21](apron-lockup-m9-packet/screenshots/whip_wall_crash_21.jpg)

| Clip | CSV (updates, end → state, turn) | Samples | Travel (m) | Role |
| --- | --- | ---: | --- | --- |
| 12005 | 11, end 0, 0° | 11 | (0, −0.10, −0.04) | impact; frame 0 continues run `11839` f6 (20.2 cm pelvis-relative, 16.8 cm at 27.8°) |
| 12004 | 25, end **1 → 48**, 0° | 25 | (0, +0.12, **+0.61**) | success: recovers and walks forward |
| 12003 | 49, end **4 → 50** (stun type 4), 0° | 49 | (0, +0.16, +0.43) | failure: sits (pelvis 0.29 m), gets up dazed |
| 12006 / 12007 | same rows as 12003 / 12004 | 49 / 25 | — | sample-identical copies, "not seen played" |

- **The authored geometry.** At the end of the impact the feet are 0.36–0.52 m in front of the pelvis,
  in a recoil with the torso back. `12004/12003` then start with the feet up to 0.65 m ahead and walk
  forward.
- **Clearance needed.** Measured over every vertex inside the wall's height band:

| Wall | Wall distance needed from `12005` f0 pelvis (m): 12005 / chain success / chain failure | Penetration at sphere contact (cm) | Residual with the pelvis clamped at 0.30 m (cm) |
| --- | --- | --- | --- |
| skirt (z 2.80, band 0–0.90) | 0.71 / **0.98** / **0.91** | 41 / 68 / 61 | 69 / 73 |
| barricade (band 0–1.00) | 0.78 / 0.98 / 0.91 | 48 / 68 / 61 | 70 / 73 |

- **Handoffs:**
  - `12005` end → `12004/12003` f0: 22.2 / 20.9 cm as-is (23.4 / 21.6 re-based). This is an authored
    discontinuity.
  - `12004` end → `12519`: 6.8 cm as-is, 6.6 cm re-based (2.2°).
  - `12003` end → `12556` (50 waiting): 8.7 cm as-is, **3.2 cm** re-based (1.1°). Package E recorded the
    same landing.
- **Recommended trigger.** At 1.00 m the chain never enters the wall band. `12004` ends with its pelvis
  0.39 m from the wall and `12003` at 0.57 m, both outside the wall sphere, and the whole crash plays in
  front of the wall (sheet rows 3–4) (§8.9).

### 4.2 State 112 (`12143–12146`, `12151/12152`, `12908/12909/12911`, `12162/12163`, `13054–13061`)

![State 112](apron-lockup-m9-packet/screenshots/over_the_top_112.jpg)

Each clip was turned so its root travel points out of the ring. Its start pelvis z0 was swept from 1.40
to 3.00 (0.02 steps) at base y 0.90 (`blender.over_the_top`). *Block* counts vertices inside the
apron/skirt volume (2.30 ≤ z < 2.80, below the 0.90 surface); *sink* counts vertices below the ring mat.

| Clip (kind) | Faces | CSV: updates, end, engine turn (GLB end facing) | Pelvis drop (m) / travel (m) | Pelvis crossing height at z0 = 2.00 (m above the mat) | Block at z0 = 2.00 (depth) | Clean start band z0 (m) | End at z0 = 2.00 | Verdict |
| --- | --- | --- | --- | ---: | --- | --- | --- | --- |
| 12143 (1) | ropes, falls forward | 40, 21 face down, +101.25° (101.5°) | −1.70 / 2.06 | **1.21** | 7.3 cm | ≥ 2.42 (≤ 5 cm from 2.40) | **floor** z 4.06 | **ring → floor, usable** |
| 12144 (2) | ring, falls backward | 42, 20 face up, −89.65° (−92.7°) | −1.66 / 2.01 | **1.17** | 4.7 cm | ≥ 2.10 (≤ 5 cm from 1.56) | **floor** z 4.01 | **ring → floor, usable** |
| 12151 (5) | ring, backward | 27, 21, −74.88° (−74.3°) | −1.53 / 1.24 | 1.22 | **84.5 cm** | ≥ 2.50 | floor z 3.24, body through the apron | start over the ropes only |
| 12908 (7) | ring, backward | 32, 21, +90° (90.0°) | −1.61 / 1.25 | 0.21 | **95.7 cm** | ≥ 2.90 | through the apron | apron-side start only |
| 12909 (8) | ring, backward | 40, 29, +79.8° (80.3°) | −1.63 / 1.52 | 0.87 | 41.9 cm | ≥ 2.74 (2.66) | through the apron | apron-side start only |
| 12911 (9) | ring, backward | 48, 20, +110.04° (111.7°) | −1.64 / 1.19 | 0.31 | **94.2 cm**, mat 91.6 | ≥ 2.94 | through the apron | apron-side start only |
| 12145 (3) | ropes, forward | 75, 4 → 50, +180° (179.7° vs 12558) | +0.10 / 0.83 | 0.89 | 11.0 cm | ≥ 2.56 | **apron**, standing, feet 2.73–3.12 | apron landing (dazed) |
| 12146 (4) | ring, backward | 78, 4 → 50, 0° (−0.3° vs 12558) | +0.11 / 0.77 | 0.89 | 11.6 cm | ≥ 2.26 | **apron**, standing, feet 2.67–3.06 | apron landing (dazed) |
| 12152 (6) | ropes, forward | 29, 21, +60.12° (59.7°) | −0.62 / 0.74 | 0.56 | 5.6 cm (mat 6.3) | ≥ 2.62 | **apron**, lying, pelvis 2.74, feet 1.74–2.23 | lies across the apron |
| 13054 (= 13056) | ropes | 25, 20, −19.69° (−20.2°) | −0.93 (starts seated, pelvis 1.11) / 1.42 | 1.29 | 0 | all | lying **0.90 m above the floor**, z 3.42 | no drop |
| 13055 (= 13057) | ring | 33, 21, 0° (−0.1°) | −0.74 / 1.54 | 1.22 | 5.5 cm | ≥ 2.88 | floating, z 3.54 | no drop |
| 13058 (= 13060) | ropes | 31, 20, −44.65° (−45.0°) | −0.66 / 1.39 | 0.89 | 8.7 cm | ≥ 2.62 | floating, z 3.39 | no drop |
| 13059 (= 13061) | ring | 31, 20, +135.35° (135.0°) | −0.64 / 1.33 | 0.88 | 0 | all | floating, z 3.33 | no drop |
| 12162 / 12163 | — | 100, 4 → 50, −110.04° / −20.04° (−104.5° / −14.7° vs 12556) | +0.75 | — | — | — | — | get-ups from lying (f0 = 12877 face up 3.1 cm / 12878 face down 4.7 cm) |
| 12910 (= 12126) | — | 37, end 1, 0° | −0.03 / 1.80 | 1.62 | 0 | all | — | apron → ring leap (H1), not a fall |

- **End turns.** The engine (negated) sign matches the GLB end facing on every turned clip, within
  0.0–5.5°. The raw CSV sign is off by 34.7–180°. This is the `cc155344` convention confirmed on 15 more
  clips.
- **No 0.90 m pop for kinds 1/2.** `12143/12144` end with the pelvis at world y 0.17 / 0.16. With location
  code 2 (floor) applied at the end, the lying poses `12878/12877` are drawn at 0.18–0.19, a pop of
  ≤ 2 cm.
- **Clearance over the top rope.** The rope-band top is 1.30 m above the mat. Kinds 1/2/5 and 13055 pivot
  at the rope plane with the pelvis 1.17–1.23 m above the mat, at the top-rope line (1.25 m in the props).
  The other kinds cross at 0.21–0.89 m, between or under the assumed rope lines, and also need apron-side
  starts.
- **The same-level family.**
  - `13054–13061` keep their landing at the start level, so from the ring they lie 0.90 m in the air
    beyond the apron.
  - A floor-level "over the barricade" reading was also tested (barricade z 5.30, band 0–1.00). No start
    clears the barricade slab: the best is 13054 with 28 vertex-frames, torso 1.10 m at the plane.
  - So no geometry explains them without a code-driven drop (MOVEMENT §5.5's airborne fall). They stay
    deferred (§8.11).

---

## 5. Pillar 3: apron corner continuation, handling states and carried-forward links

### 5.1 Apron corner continuation (MOVEMENT §6.4)

![Apron corner c0](apron-lockup-m9-packet/screenshots/apron_corner_c0.jpg)

- **No dedicated clip exists.**
  - `shared/apron/` holds only floor ↔ apron ↔ ring transits, the grapple attempts and the six apron
    grapple pairs.
  - No `nm-engine-animations.csv` row is an apron walk or apron corner turn.
  - Apron walking is code motion (3.0 u/update) with the state-1 side-step clips (`11754` / `11757` for
    style 0), facing fixed inward (`locomotion.ts`).
  - The geometry is the two disconnected `apron box` rows (±2.08 along each side).

Metrics over the 11745 mesh (and the side-step clips at the limit):

| Pose / path | Closest vertex to the post axis (cm) | Deepest vertex inside the ring square (cm) | Farthest past the apron edge 2.95 (cm) | Closest vertex to the turnbuckle segment, rope band (cm) |
| --- | ---: | ---: | ---: | ---: |
| `11745` at the side-0 limit (1.78, 2.65), facing the ring | 51.3 | 2.5 (hands) | −10.1 | 9.3 |
| `11754` / `11757` side-steps at the limit | 54.1 / 53.2 | 7.4 / 4.6 | +0.6 / −1.3 | 14.3 / 15.4 |
| **L path** along both tracks through (2.65, 2.65), yaw 180 → 90 | **1.3** | 2.5 | 22.6 | **0.0** |
| **Chord** (1.78, 2.65) → (2.65, 1.78) | 35.7 | **36.2** | 7.5 | 0.0 |
| **Arc about the post** (r 1.03) | 53.6 | **49.6** | 7.5 | 0.0 |

- **Every continuous path is blocked.**
  - The turnbuckle runs diagonally from the rope corner (2.30, 2.30) to the post (2.80, 2.80), at the
    platform corner, and splits the two apron strips.
  - Every continuous path goes through the post and turnbuckle (L path), through the ropes into the ring
    (chord, arc), or past the apron boxes, which end at ±2.08.
  - A clean continuous traversal is not geometrically possible.
- **The authored route round the corner** (Package H Increment 2 §4.2–4.3, already integrated):
  1. The apron climb `12093` starts exactly at the limit (177.4, 265.2) and perches.
  2. The outside climb-down `12097` lands on the **side-1** apron at (262, 189), in `11745` facing the ring
     (4.5 cm). `12098` lands back on side 0.
  3. This works only from an in-facing perch.
- MOVEMENT §6.4 requires a continuation that "must not permanently stop" at the end wall, and forbids
  teleporting or inventing a new state. §8.12 records the recommended reconciliation.

### 5.2 Handling states 58/59, 60/61 and 89/90 (inventory)

![Handling candidates](apron-lockup-m9-packet/screenshots/handling_candidates.jpg)

- **Source rows.**
  - `nm-player-states.csv`: **58** "pulling an opponent out of the corner" (from 1, R, opponent in the
    corner, distance < 120); **59** pulled out of the corner; **60/61** untraced (HFSM-BLUEPRINT labels
    them "C-Left on a cornered opponent"); **89/90** "carrying to a corner / ropes" (from 81, record flag
    `0x800/0x1000`, Anvil `to_a_corner / to_the_ropes`).
  - None has a timing rule or a sample animation.
  - No `nm-engine-animations.csv` row is used by any of them.
- **Pose search.** All **2,663** shared and unidentified GLBs were scanned. Each frame 0 was compared, at
  the best yaw, with the cornered poses (`12056`, `12057`, `12050`, `12058`, `12147–12150`, `11914`,
  `11918`) and the lock-up poses (`11905/11906`, `11909/11910`).

| Candidate | Frame 0 | End | Catalog / CSV | Reading |
| --- | --- | --- | --- | --- |
| `12066`, `12068`, `12070`, `12072` | `12519` stance (0.0–2.4 cm) | `12519` (2.4–4.4 cm), travel −0.88 / −0.30 / −0.30 / +0.14 m | uncatalogued, no CSV | standing actor halves |
| `12065` | code-8 stuck `12057` (0.0 cm) | face up, travel −0.80 m | uncatalogued, no CSV | **58/59 candidate**: pulled out and thrown down |
| `12067` | code-7 stuck `12056` (1.0 cm) | dazed `12556` (7.7 cm) | uncatalogued, no CSV | **58/59 candidate** |
| `12069` | `12057` (0.0 cm) | dazed `12556` (3.7 cm) | uncatalogued, no CSV | **58/59 candidate** |
| `12071` | `12056` (0.8 cm) | code-8 corner pose `11918` turned **178.7°** (2.2 cm) | uncatalogued, no CSV | **60/61 candidate**: turned round in the corner |
| `12073` | `12057` (0.0 cm) | code-7 `11914` turned 178.4° (4.2 cm) | uncatalogued, no CSV | reverse turn |
| `12063` | `12057` (0.0 cm) | `11918` (2.7 cm) | CSV "Animation 12063", 15 updates, **end code 8** | code-8 entry into the back-corner pose |
| `12061` / `12062` / `12064` | near `11918` / `12056` / `11914` | — | 12062/12064 are hit-reaction overrides of 45 | not handling |

- **Pairing is not unique.** A BVH sweep paired every actor half with every receiver half, face to face
  and from behind (558 placements each). The best clean contact counts were:
  - 12068/12067: 11 of 11 sampled frames;
  - 12070/12067: 11/10;
  - 12072/12069: 10/10;
  - 12072/12073: 10/8;
  - 12072/12071: 10/7.

  Several combinations fit, there is no timing row, and no selector names a clip, so 58/59 and 60/61 stay
  **deferred** with these candidates recorded (§8.13).
- **Carries (89/90).** Twelve move records carry flag `0x1800`: six main records (Oklahoma Slam, Rope Drop
  Clothesline, Running Knee Strike, Somersault Kick, Sumo Attack 02, Praying Rope Walk) and their
  continuation records (master + 1). For Rope Drop Clothesline (188 → 189):
  - The main record `13475/13476` starts from the front lock-up (6.4 / 4.4 cm) and lifts the receiver
    0.76 m onto the shoulder.
  - The continuation `13477/13478` starts on the main record's end (4.0 / 2.3 cm), has `repeat_flag = 1`,
    30 half-frames, zero root travel and a 4.7 / 3.9 cm loop wrap. That is a carry loop for code-driven
    travel ("runs there", "stops when the one carried arrives").

  Oklahoma Slam has the same structure (4.6 / 5.5 cm). In the sandbox only **Undertaker's slot 35** (record
  188, continuation slot 297) is a carry. The arrival/finish and the travel speed are untraced, so 89/90
  stay deferred (§8.14).

### 5.3 Carried-forward findings (outside Package J's scope)

| Clips | Frame 0 | End | BVH at the Package I corner placement | Meaning |
| --- | --- | --- | --- | --- |
| `12099` / `12100` ("leaping onto the target from the lock-up", kind 1) | corner front lock-up `11913` 4.4 cm / `11914` 1.8 cm | superplex `15600` f0 **4.1 cm** / `15601` f0 **2.3 cm** (Super RB target 1.7 cm) | `[0, 0, 0.70]` / 180°: 73 core pairs on 45/81 frames (head > upper-body grasp) | the authored climb onto the turnbuckle with the opponent |
| `12101` / `12102` (kind 2) | `11917` / `11918` **0.0 cm** | Super Back Drop `15698` f0 4.0 cm / `15699` f0 3.0 cm | `[0, 0, 0.38]` / 0°: 67 pairs on 34/113 frames | the back-corner equivalent |
| `11991/11992`, `11993/11994` (whip start kinds 2/4) | `11913` / `11914` 3.2 / 3.3 cm | 12556 / 12519 | `[0, 0, 0.70]` / 180°: **core-free**, hand 30/35 and 50/99 | Irish whip out of the front corner lock-up |

Package I §4.4 stated that "no shared climb-onto-the-turnbuckle-with-the-opponent clip was found". These
clips are that link: the 0.63 m elevated-start snap of Package I decision 11 has an authored source path.
They need their own placement study in the elevated-corner slice (§8.15).

---

## 6. Rule status

| Item | Verified source fact | Approved VPG design (before this packet) | Approved here (§8, 2026-11-27) | Still unresolved |
| --- | --- | --- | --- | --- |
| Apron lock-ups kind 8 / 4 | Ids `11921–11928`; no CSV; role split by move location codes; release ends | Pick clocks, six positioning updates (front, Package D) | Placements, stand-ins, `12559` continuation, re-based releases (§8.1–8.3) | Gameplay timing |
| Grab contact across the ropes | Contact bands (mesh facts); `11902/11903` start in `11745` | 96-unit cap, ±80° cone | Target filter, apron attempts, track anchor (§8.4) | Apron attempt windows |
| Apron moves 145–151 | CSV rows, codes, end turns; frame-0 alignment | Surface-y rule (H2 D1) | Per-move placements (§8.5), surfaces (§8.7), empty slots (§8.8) | Authored lift overlaps |
| Counters 148 / 152 | Defender's own slot (REVERSALS §3.1); CSV rows | `reversalRules.ts` own-slot counters | Placements (§8.6) | — |
| State 21 | CSV rows; copies `12006/12007` | Whipped runner → 21 at a solid wall (MOVEMENT §4.6) | 1.00 m trigger, re-based chain (§8.9) | Original contact distance |
| State 112 | CSV rows and end turns; drop/landing geometry | Four entry routes (MOVEMENT §6.3) | Kinds 1/2 with location 2 (§8.10) | Kind selector; apron-landing selector; 1305x drop |
| Apron corner | No clip; two disconnected apron boxes | Continuous traversal (MOVEMENT §6.4) | L path, no post collision (§8.12) | Exact corner geometry / clip |
| 58/59, 60/61, 89/90 | Candidate clips; carry record structure | Explicit gaps | Stay deferred (§8.13–8.14) | Selectors, timing, pairing |

---

## 7. Contact sheets

The six sheets are embedded in §§3–5. Colours: blue = actor, red = receiver/target, grey = reference or
ghost pose, green = a third pose. Apron, corner and wall panels are in world ring coordinates on side 0.

---

## 8. Numbered decisions needed before integration

Verified facts are in §§2–5; everything below is a VPG contract choice. **The user approved every
recommendation below on 2026-11-27.** Each needs an `UNVERIFIED` marker wherever no CSV row exists, and no
placement carries `raw`. The exact entries are in
[`proposed-catalog-manifest.json`](apron-lockup-m9-packet/proposed-catalog-manifest.json).

1. **Kind-8 apron lock-up (145–147).** — *Approved 2026-11-27.*
   - Map `11921–11924`, pair them (kind 8 loop, kind 11 release), and add a narrow schema exception
     `shared_package_j_pair` (pair required, receiver placement without `raw`).
   - Placement **`[0, 0, 0.73]` m / 180°** (`likely`) on `11922` and `11924`.
   - Stand-ins (`UNVERIFIED`, GLB played half-frames): 30/30 loop with no root motion; release 16/33 with
     root motion, end code 1 → 48, end turn 0°.
2. **Kind-4 apron lock-up (149–151).** — *Approved.*
   - Map `11925–11928` the same way. Placement **`[0, 0, 0.85]` / 180°** (`likely`) on `11926` and `11928`.
   - Stand-ins 30/30 loop and 40/34 release, end code 1 → 48, 0°.
   - `11927` continues re-based into **`12559`** (CSV 13 updates, end 1 → 48) before the apron idle
     `11745`.
3. **Release handoffs.** — *Approved.*
   - Re-based (`continueWith`), as for back releases. The ring member goes to `12519` (0.0 cm). The apron
     member goes to `11745` (3.2 cm; via `12559` for kind 12).
   - Both stay on their own surface; no location change.
4. **Grab contact and positioning across the ropes.** — *Approved.*
   - **Ring grabber:** extend `grabContacts` so a ring grabber's `11892/11893` may target a wrestler on the
     apron (`LOCATION.APRON`), giving `hold.defenderOnApron`.
   - **Apron grabber:** plays `11902` (weak) / `11903` (strong) against a ring target, giving
     `hold.attackerOnApron`. Map both. Windows `UNVERIFIED` at maximum hand reach: f8–10 and f17–19.
   - Keep the 96-unit pelvis cap and the ±80° cone.
   - **Positioning:** keep the apron member on its track anchor (z 2.65, facing the ring) and move only the
     ring member to anchor − rotate(P), like `cornerLockupPosition`. That leaves the ring member at 1.92 /
     1.80, inside the 2.00 limit.
   - `walkDelta` stays `{0, 0}` in apron lock-ups.
5. **Apron move placements (frame-0 alignment, `hypothesis`).** — *Approved.*
   - Sandbox moves now: Club to Chest `[−0.01, 0, 0.72]` / 177°, Suplex to Inside `[0.00, 0, 0.73]` /
     −178°, Arm Breaker `[−0.01, 0, 0.76]` / 178°, Guillotine `[−0.01, 0, 0.84]` / 180°, Guillotine Drop
     `[−0.01, 0, 0.76]` / 180°, Chokeslam to Outside `[0.01, 0, 0.85]` / −177°.
   - The survey-only placements in §3.5 apply with the first roster that uses them.
   - Accept the authored lift-clinch overlaps and the apron-edge clipping listed in §3.5 (≤ 18 cm; ≤ 27 cm
     for the to-outside throws' kneeling apron actor).
6. **Counter placements 148 / 152 (`hypothesis`).** — *Approved.*
   - Suplex Reverse `[−0.01, 0, 0.72]` / −179°, Suplex Reverse to Outside `[0.01, 0, 0.73]` / 180°,
     Suplex Reversal to Inside `[0.00, 0, 0.82]` / −178°.
   - Immediate own-slot counter; the defender keeps its root and yaw (states defender 85, attacker 86).
   - Accept the suplex-clinch overlaps and Suplex Reverse to Outside's 25.5 cm apron-surface sink at the
     2.65 track (§3.6).
7. **Surfaces for apron moves.** — *Approved.*
   - Apply a placement's x/z/yaw only; base y comes from each member's location.
   - At each clip end, apply the CSV location code and the `cc155344` engine end turn. Both are verified
     for every terminal member (pops ≤ 3 cm, turns ≤ 4.2°).
8. **Empty Special! slots 147 / 151.** — *Approved.*
   - Follow the slot map's capability condition ("has 147 / 151"): a Special! pick on an empty 147/151
     falls back to the strong slot (146 / 150) instead of failing.
   - In the sandbox, 147 is empty for all four and 151 is filled only for Undertaker.
9. **State 21 wall crash.** — *Approved.*
   - Enter 21 when a whipped runner's pelvis comes within **1.00 m** of a solid outside wall plane
     (`UNVERIFIED`; the authored chain needs 0.91–0.98 m).
   - Play `12005` (11) → `12004` (25, → 48) or `12003` (49, → 50 with stun type 4), re-based.
   - Never map `12006/12007`.
10. **State 112 falls.** — *Approved.*
    - Enable kinds 1/2 for ring starts: **`12143`** when the wrestler faces the ropes (falls forward) and
      **`12144`** when the wrestler faces the ring (falls backward).
    - Location stand-in **2 (floor)** at the clip end (`UNVERIFIED`); CSV end codes 21/20 and engine turns
      +101.25° / −89.65°.
    - Start from the current body position, which is within the 2.00 limit (apron-edge clip ≤ 7.3 cm).
11. **State 112 variants left unselected.** — *Approved.*
    - Record `12145/12146` (apron landings, location 3, end 4 → 50 via `12558`) and `12152` (lying across
      the apron, location 3) for a later apron-outcome selector.
    - Keep kinds 5/7/8/9 (apron-side starts only) and `13054–13061` (no drop) deferred.
    - Exclude `12910` (= `12126`, an apron → ring entry). The get-ups `12162/12163` stay with the recovery
      rules.
12. **Apron corner continuation.** — *Approved.*
    - To honour MOVEMENT §6.4's continuous traversal without a teleport, holding the tangential direction
      past the ±1.78 limit walks the member along the **L path** on both 1D tracks through (2.65, 2.65)
      at 3.0 u/update.
    - Interpolate the yaw 180° → 90° over the corner leg, keep the side-step clips, and switch `baseSide`
      when the member crosses the corner diagonal.
    - Disable post collision for the apron member on that leg. This accepts the visual clipping through the
      post and turnbuckle (1.3 cm from the post axis), one of the options Package H Increment 2 decision 9
      offered for the apron climbs (whose own post clearance is 1.3–2.5 cm).
    - Run held at the limit keeps the existing climb route (`12093/12094` → `12092` → `12097/12098`), which
      is the only authored way round the corner.
13. **States 58/59 and 60/61 stay deferred.** — *Approved.*
    - Record the candidate family `12061–12073`: 58/59 receivers `12065/12067/12069`, 60/61 turn `12071`,
      actor halves `12066/12068/12070/12072`, and `12063` as the code-8 entry.
    - Integrate only once a selector, timing and a unique pairing are supplied. They keep their explicit
      gaps.
14. **States 89/90 stay deferred.** — *Approved.*
    - Record the carry structure: main record = lift from the lock-up; continuation (master + 1, repeat) =
      zero-travel carry loop.
    - Undertaker's slot 35 Rope Drop Clothesline keeps its explicit gap until the arrival/finish and travel
      speed are specified.
15. **Carry forward the corner links.** — *Approved.*
    - Hand `12099/12100`, `12101/12102` (corner climbs to the elevated starts) and `11991–11994` (corner
      whip starts, core-free at `[0, 0, 0.70]` / 180°) to the elevated-corner / corner-options slice.
    - Nothing from them is integrated in Package J. This corrects Package I §4.4's "no climb clip" note.
16. **Unused files.** — *Approved.* Do not map record 721 (`16829/16830`, a copy of Suplex to Inside),
    `16845/16846`, `16851/16852`, `12006/12007` or `12910`.

---

## 9. Reproducing

```sh
# 1. Blender study (background, nothing saved; about 4.5 min)
S=<scratch dir>
/opt/blender/blender -b --factory-startup --python docs/animations/apron-lockup-m9-packet/scripts/pkgj_review.py -- run $S/study.json
# 2. Survey + manifest (embeds the condensed study; about 40 s)
python3 -I docs/animations/apron-lockup-m9-packet/scripts/survey.py --blender $S/study.json
# 3. Contact sheets
/opt/blender/blender -b --factory-startup --python docs/animations/apron-lockup-m9-packet/scripts/pkgj_review.py -- render $S/study.json
python3 -I docs/animations/apron-lockup-m9-packet/scripts/build_sheets.py --delete-raw
```

- **Determinism.** A full fresh run reproduced the incremental study exactly: no field differed apart from
  `meta`.
- **Live review through Blender MCP.** `exec` `pkgj_review.py` with `VPG_REPO` set, then call
  `show_members(...)` / `render_panel(...)`.
  - It only ever uses the `VPG Package J Review` scene.
  - Every MCP call starts in a fresh namespace; the mesh cache persists in
    `bpy.app.driver_namespace["vpg_pkgj"]`.
