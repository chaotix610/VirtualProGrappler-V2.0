# Apron grapple kinds 1–6 and their selectors; post crash state 22 (evidence packet)

Reviewed **2026-12-14** on top of `4d45596c`. Every geometry check and render ran in **Blender 5.0.1**
in background mode (`/opt/blender/blender -b --factory-startup`, nothing saved, Workbench renders). The
Blender MCP socket was not used. A headless GLB/CSV survey supplies identities, timing and joins. Methods,
coordinates and the BVH core/hand criteria follow
[ring-positions-inc2-packet §2](ring-positions-inc2-packet.md#2-shared-apron-grapple-placement-study-134135-156157)
and the [surface-collision packet](surface-collision-packet.md).

**Rule boundary.** This packet changes no catalog, map, schema, loader, test, runtime, `dist/`, asset or
reference file. No GLB was edited and no `.blend` was saved. The decisions are in
[APRON-AND-POST22-DECISIONS.md](../combat/APRON-AND-POST22-DECISIONS.md) and **await user approval**.
Nothing is applied.

## Artifacts

| File | Purpose |
| --- | --- |
| [`analysis.json`](apron-grapple-and-post-crash-packet/analysis.json) | Everything below: reference-table facts, the 5,789-GLB scan, identities, the Part A sweep and BVH study, the Part B set-ups, reachability and the Option A heading sweep |
| [`apron_kinds_1_154_3_5.jpg`](apron-grapple-and-post-crash-packet/screenshots/apron_kinds_1_154_3_5.jpg) | Kinds 1, 154, 3 and 5: the best swept placement and the approved catalog placement, against the platform and side-0 ropes |
| [`apron_kinds_2_4.jpg`](apron-grapple-and-post-crash-packet/screenshots/apron_kinds_2_4.jpg) | Kinds 2 and 4: the best placement for each context and receiver facing |
| [`apron_kind_6.jpg`](apron-grapple-and-post-crash-packet/screenshots/apron_kind_6.jpg) | Kind 6: the same |
| [`post_crash_options.jpg`](apron-grapple-and-post-crash-packet/screenshots/post_crash_options.jpg) | Post crash options A, A′, B, B′, B0 and C at the south-west post (combat c1) |
| [`scripts/run_all.sh`](apron-grapple-and-post-crash-packet/scripts/run_all.sh) | Regenerates `analysis.json` and the four sheets (about 90 s) |
| `scripts/common.py` | GLB decoding (rig_tools from the skinned-renderer packet), reference poses, the floor walls as `movement.ts` builds them, ring props after the B2 wrapper |
| `scripts/facts.py` | Joins the clips against every reference CSV, the catalog and the file map; collects every mention of state 22 or a post |
| `scripts/scan.py` | Decodes all 5,789 animation GLBs; finds sample-identical copies and the nearest library pose for each target's first and last frame |
| `scripts/prepare.py` | Part A placement sweep and surface rules (numpy); Part B set-ups, reachability and the Option A heading sweep |
| `scripts/blender_study.py` | Blender 5.0.1: BVH overlap against each other and the ring meshes; Workbench tiles |
| `scripts/build_sheet.py`, `scripts/build_outputs.py` | Contact sheets (Pillow) and `analysis.json` |

### Regenerating

```bash
docs/animations/apron-grapple-and-post-crash-packet/scripts/run_all.sh [work_dir]
```

Verified **2026-12-14**: exit 0 in 93 s. It reports `Blender 5.0.1 (hash a3db93c5b259)`, renders 150 apron
tiles and 36 post tiles, writes the four sheets and `analysis.json`, and leaves no `__pycache__`. It writes
only `analysis.json` and `screenshots/*.jpg`. Intermediate files go to `work_dir`, or to a temporary folder
that is removed afterwards. Override the binary with `BLENDER=...`.

## Method

- **Coordinates.** Engine metres, +Y up; clips face +Z. A pair placement is the receiver root in the actor's
  frame plus a receiver yaw. Ring side 0 has its outward normal along +Z. The ropes are at 2.30 m, the
  visual platform edge and skirt at 2.80 m, the CSV apron box to 2.95 m, and the mat at 0.90 m.
- **Ring props.** `ring-standard.glb` meshes go through the B2 match-scene wrapper. `raw_is_war`,
  `royal_rumble` and `monday_nitro` all use this ring (`src/game/ringConfig.ts`) and the same ring
  groups. No bundled arena JSON has a `collision` field, so the built-in defaults apply in all three. The
  measurements below hold for every shipped arena.
- **Part A contexts.**
  - **F>A:** actor on the floor, receiver on the apron (+0.90 m).
  - **F>R:** actor on the floor, receiver inside the ropes (+0.90 m).
  - **A>R:** actor on the apron, receiver in the ring, same level.
  - Both on the floor is not a 134/135 context: FL-D1 sends same-floor grabs to the ordinary lock-up.
- **Part A sweep** (`prepare.py`):
  - **Joint pre-filter.** Yaw 0–345° in 15° steps, x −1.0…1.0 m and z −0.6…1.8 m in 0.1 m steps. No
    core joints may come within 0.16 m. An actor hand or forearm joint must come within 0.12 m of a
    receiver bone on at least 4 frames of the contact window.
  - **Surface rules** are inc2's, at actor yaws 135–225°.
  - **Facing.** Each candidate's receiver is classed **out** (facing the floor wrestler), **in** (back
    turned, facing the ring centre) or **side**, split at ±60°.
  - **Candidates.** The best 12 per (kind, context, facing) go to Blender, plus the approved catalog
    placement (rows marked *catalog*).
- **Blender.** `BVHTree.overlap` runs per frame between the two skinned meshes (core = pelvis, abdomen,
  chest, neck, head, upper legs; hands = hands, fingers, forearms). It also runs between each body and
  the platform, the side-0 ropes, the posts, the turnbuckles and the other ropes. The study records the
  deepest vertex inside the visual platform box. *Clean* means no core overlap on any frame.
- **Part B** runs at post **c1 (280, −280)**. The B2-wrapped post `ring-post-sw` stands there with no
  steps. It reuses the engine code paths in `locomotion.ts` (`whippedSurfaceContact`,
  `startSolidImpact`, `constrainFixturePose`). Reachability uses straight forced runs at every heading
  (5° steps) and lateral offset (−0.5…0.5 m), each with 2 m of free floor behind it. The runner moves
  10.5 units per update, and the engine's trigger order applies: post first, then solid walls within
  1.00 m.

## Part A — apron grapple kinds 1–6 and slot 154

### A.1 What the reference tables trace

- **Slot 154** (fixed fill, every wrestler) is played from ringside at an opponent **standing on the
  apron**. It uses pair 156/157 and plays record **746** (16870/16871).
- **The same slot-154 row** notes that the `0x4000000` path, *a strike counter of slot 219*, plays
  engine animation **11890** instead, in pair 134/135.
- **Slot 219** (apron attack to outside) notes that *its strike counter puts the pair in 134/135*.
  Its moveset records are **740** "Strong Kick" (actor **16864**, 200 of 256 slot entries) and **741**
  "Weak Kick" (actor 16865, 56). Both are back kicks: the kicking foot ends about 0.79 m behind the
  kicker.
- **Slot 145** notes that a ringside attacker never gets that hold: `0x80126EEC` sends him to 134/135 or
  156/157. REVERSALS §4.2: an opponent in the ring, or also outside, goes to 134/135.
- **Records 717/718** ("Unnamed N2901-A" / "N29061A"; GLBs 16041–16044 named "Pull out of ring, table")
  are sample-identical to **kind 5**. They are master moves 4260/4270, but **no slot and no resolved
  moveset (0 of 64,308 rows) uses them.**
- **Kinds 2, 3, 4, 6**, and kind 1's 11890/11891 apart from the slot-154 note, have **no**
  engine-animation, move-data, timing, slot or master-move row. The master-moves table has master IDs
  11890, 11891, 13070 and 12520, but those are unrelated master records (animations
  16470–16473, 17345/17346, 16582/16583). They are not joins.
- **REVERSALS' strike-counter table** says that playing *"73 or 219"* leads to 134/135. Slot 73 is
  *Back grapple weak*, not a strike, so only 219 is consistent with the slot map. The runtime already
  uses only 219.

### A.2 Identities (`analysis.json` → `identities`)

The last two columns are the nearest library pose over all 5,789 GLBs, and the nearest standard
reference pose.

| Kind | Actor / receiver | Samples | Receiver first frame | Receiver last frame | Actor | Source join | Verdict |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| **1** | 11890 / 11891 | 39 / 45 | **16864 (= 12925) frame 12, 4.6 cm**: the slot-219 back kick at full extension | doubled over (12562, 3.7 cm), 0.9 m lower: on the floor. Identical to 16871 f44 (0.0 cm) | stance → stance (1.3 / 1.4 cm) | slot-154 note + slot 219 | **traced; implemented** (`sharedApron(1)` from the slot-219 guard counter) |
| **154** | 16870 / 16871 | 39 / 45 | apron stance 11745 (1.2 cm) | as kind 1 | stance → stance; 16870 end ≈ 11890 f38 (0.8 cm) | record 746, slot 154 | **traced; implemented** (`ringsideGrab` → 156/157) |
| **2** | 13070 / 13071 | 31 / 33 | **13067 frame 12, 2.2 cm**, an uncatalogued **front** kick (right foot 1.03–1.10 m ahead at 0.48–0.70 m). Every other library frame is ≥ 15.8 cm away, including the slot 218/219/220/221 apron kicks | doubled over (2.9 cm), 0.9 m lower | actor first ≈ strike reaction 12533 f14 (6.2 cm) → stance (1.0) | none | **untraced**: the counter of a front apron kick that no slot or record plays |
| **3** | 13072 / 13073 | 55 / 55 | standing (12539 f0 1.2 cm; stance 2.4) | lying face up on the floor, 0.9 m lower (code 22; 35 cm from 12520, nearest 13980 f48 0.6 cm) | crouched reach (12469 f0 3.8) → stance (0.7) | none | **implementable**; selector untraced |
| **5** | 12912 / 12913 | 48 / 48 | **13073 frame 8, 2.6 cm**: already bent. 11.1 cm from stance, 11.4 from apron stance | as kind 3 | 12468 f0 (2.2) → stance (1.6) | records 717/718 (unused) | **duplicate of 3**, entered 8 samples in |
| **4** | 13074 / 13075 | 27 / 27 | standing (stance 2.1 cm) | **face down on its own level** (12521, 5.4 cm; pelvis 0.88 → 0.19 m) | 13817 f4 (4.0) → stance (1.0) | none | **implementable** (geometry); selector untraced |
| **6** | 12914 / 12915 | 22 / 22 | **13075 frame 4, 4.3 cm**. 20.9 cm from stance, 15.9 from apron stance | face down (12521, 5.8 cm) | 12469 f0 (9.8) → stance (2.6) | none | **duplicate of 4**, entered 4 samples in |

In kinds 1, 2, 3, 5 and 154 the receiver ends 0.9 m below where he started, so the floor grabber's
receiver must start on the apron or ring level. Kinds 4 and 6 end on the receiver's own level, face down.

### A.3 Where each kind fits (sweep + Blender)

Each cell gives surface-feasible placements / BVH-clean of the 12 checked ("—" = none feasible):

| Kind | F>A out | F>A in | F>A side | F>R out | F>R in | F>R side | A>R (any) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | — | 184 / **7** | — | — | — | — | — |
| 154 | — | 178 / 0 (catalog **clean**) | — | — | — | — | — |
| 2 | 349 / 0 | — | 229 / **8** | — | — | — | — |
| 3 | — | — | — | 143 / **10** (catalog **clean**) | — | — | out 275 / 0 |
| 5 | — | — | — | 184 / **11** (catalog **clean**) | — | — | out 87 / 0 |
| 4 | 292 / 0 | 494 / **10** | 538 / 1 | 20 / **12** | 59 / **12** | 131 / **10** | 1,773 / **0** (core overlap; actor 8 cm into the apron) |
| 6 | 152 / 2 | 349 / **12** | 375 / 3 | 26 / 7 | 98 / **12** | 108 / 8 | 355 / 12 of 36 |

Representatives (best clean, ranked by window hand frames, then the fewest rope frames, then platform
depth), all with core 0:

| Row | Placement (yaw; x, y, z) | Actor radial, yaw | Hand frames | Receiver rope frames | Platform depth receiver / actor |
| --- | --- | --- | ---: | ---: | --- |
| kind 1 catalog (F>A in) | 340°; −0.35, 0.90, 0.85 | 3.49 m, 225° | 17 | 11 | 4.1 / 0.0 cm |
| kind 154 catalog (F>A in) | 345°; −0.20, 0.90, 0.65 | 3.39 m, 210° | 17 | 6 | 4.1 / 0.0 cm |
| kind 3 catalog (F>R out) | 175°; 0.00, 0.90, 1.15 | 3.26 m, 180° | 17 | 34 | 7.7 / 5.2 cm |
| kind 5 catalog (F>R out) | 175°; −0.20, 0.90, 1.50 | 3.58 m, 180° | 13 | 25 | 9.8 / 2.0 cm |
| kind 4 F>R in (proposed) | 345°; −0.20, 0.90, 1.40 | 3.47–3.60 m, 180° | 6 | 13 | 7.0 / 3.8 cm |
| kind 4 F>A in | 0°; −0.20, 0.90, 0.70 | 3.52 m, 180° | 11 | 13 | 7.0 / 3.8 cm |
| kind 2 F>A side | 195°; 0.20, 0.90, 1.00 | 3.67 m, 180° | 14 | 11 | 5.9 / 0.0 cm |
| kind 6 F>R in | 0°; −0.10, 0.90, 1.50 | 3.63 m, 180° | 5 | 9 | 5.5 / 0.0 cm |

What the study shows:

- **The approved catalog placements of kinds 1, 154, 3 and 5 are BVH-clean** against each other and the
  ring. Kind 154's swept top 12 all touch core (the hand-frame ranking favours deeper grabs), so its
  approved placement remains the best.
- **Kinds 3 and 5 are floor → ring, receiver facing out.** No apron start is feasible, and from the apron
  (A>R) every candidate overlaps core. This agrees with inc2.
- **Kind 1 and slot 154 are floor → apron, receiver back turned.** The receiver is mid back-kick for kind
  1 and in the apron stance for 154. This agrees with inc2.
- **Kind 4 fits a floor grabber and a receiver in the ring, at any facing** (10–12 of 12 clean). The
  back-turned band has the best margin. It also fits an apron receiver whose back is turned. From the
  apron (A>R) it is never clean. Its hand contact is short: 6–11 window frames against 13–17 for kinds 1,
  3 and 5. inc2 left its surface role open. The study narrows it to "floor grabber, raised receiver".
- **Kind 2 fits only F>A**, in one band near 195° (8 of 12 clean). inc2's second band (75°) is not clean
  under these BVH rules.
- **Rope frames.** The receiver passes through the side-0 ropes on 6–34 frames in every floor → raised
  route. This includes the approved kind 3 placement, which inc2 accepted. VPG ropes are not solid for
  paired clips.

### A.4 Routes

| Route | Kinds | Status |
| --- | --- | --- |
| Slot-219 apron back kick countered from the floor → 134/135 | 1 | **traced, implemented** (`strikes.ts` guard counter → `sharedApron(1)`) |
| Ringside grab at a standing apron opponent → 156/157 | 154 | **traced, implemented** (`ringsideGrab`) |
| Ringside grab at a standing ring opponent who faces the grabber → 134/135 | 3 | **implementable**: clean catalog placement and stand-ins exist, but the selector is untraced. Today FL-D5 makes this contact a miss |
| Ringside grab at a standing ring opponent whose back is turned (or side-on) → 134/135 | 4 | **implementable**: clean placements, no catalog entry, untraced selector |
| Kind 5 (records 717/718) | 5 | **duplicate** of 3, entered at kind 3 frame 8. Its records are unreachable (no slot, no moveset) |
| Kind 6 | 6 | **duplicate** of 4, entered at kind 4 frame 4 |
| Counter of an apron **front** kick | 2 | **untraced**: its kick, 13067, is played by nothing |
| Kind 4 or 6 at an apron receiver | 4, 6 | **conflicts** with slot 154, which owns every standing apron receiver |
| "73 or 219" counter line in REVERSALS | — | **doc conflict**: slot 73 is a back grapple. Keep 219 only |

## Part B — post crash (state 22)

### B.1 Source facts

- **State 22** has handler `0x8010e9ac`, label *untraced* [Unverified], and no sample animations.
- **Trigger.**
  - `nm-movement.csv`: *ring post radius*, whipped runner, **55 units**, `0x80110D7C` → state 22
    [Confirmed].
  - `nm-ring-geometry.csv`: four posts at **(±280, ±280)**; a whipped runner within 55 hits the post
    → 22 [Confirmed].
  - REVERSALS §7.3: no counter; the wrestler falls (45 updates) and ends lying.
- **Clip.**
  - `nm-engine-animations.csv` row **12625** "Animation 12625": 45 updates, end code 46 → 49 lying,
    pelvis 0.90 → 0.18 m, 1.40 m horizontal, used by *"22 whipped into a ring post"*.
  - 12625 has no catalog, file-map, move or timing entry. Its GLB is
    `unidentified/unnamed/unnamed-12625.glb`.
- **12625 is sample-identical to 12603** (`knocked-flat-kind-2`, already in the catalog and used by the
  SC brick fall) and to **12868** (`hit-by-a-strike-other-reaction-kind-7`). 12603's engine row carries
  the same numbers (45 updates, end 46 → 49, 1.40 m, −0.72 m).
- **Pose.** 12625 starts near the dazed stance (12556 f22, 5.3 cm), turns 6° → 103°, travels 1.40 m
  **backward**, and ends face up (12520, 0.7 cm).
- **No other state-22 trigger or clip** appears in any table. Every mention of state 22 or a post is one
  of the three rows above.

### B.2 Post geometry (all three arenas)

| Item | Combat geometry (`movement.ts`) | Visual (`ring-standard.glb` + B2) |
| --- | --- | --- |
| Posts | points (±2.80, ±2.80), default `fixture` | cylinders, axis (±2.737, ±2.738), radius **7.3 cm**, y 0.908–2.313 m (above the platform only). The axis is **8.9 cm inside** the combat point along the diagonal |
| Platform / skirt | skirt walls at 2.80, apron box to 2.95 | box ±2.80, top 0.90 (no lip beyond 2.80) |
| Steps | quads at c0 (+,+) and c2 (−,−) | — |

### B.3 Which posts can trigger

| Post | Runs (heading × offset) | Post first | Pre-empted by | Trigger distance |
| --- | ---: | ---: | --- | --- |
| c0 (280, 280) | 792 | **0** | steps 74, skirt 74 (no floor run-up 644) | — |
| c1 (280, −280) | 792 | **117** | skirt 224 (no run-up 451) | 0.494–0.543 m |
| c2 (−280, −280) | 792 | **0** | steps 140, skirt 77 (no run-up 575) | — |
| c3 (−280, 280) | 792 | **62** | skirt 151 (no run-up 579) | 0.494–0.543 m |

Only the two posts without steps can be hit. This follows from the source geometry: the steps cover c0
and c2.

### B.4 Options measured at c1 on the diagonal run

| Set-up | Chain | Visual post gap (min) | Platform gap (min) | BVH overlaps | End | End pelvis | End clearance |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **A** state 22 as recorded: 12625 at the 0.55 m trigger, run yaw | 45 updates | **22.3 cm** (never touches) | 27.2 cm | none | lying face up (12520 0.9 cm) → 49 | (4.19, −4.17) | skirt 97 cm, barricade 52 cm |
| **A′** the same moved 22.3 cm along the run | 45 | 0.0 (touch at f2) | 11.5 cm | none | as A | (4.03, −4.01) | skirt 75, barricade 68 |
| **B** current SC `fixture`: back to the post, 12148 hands on the plane through (2.80, −2.80) | 19 + loop 35 + 21 | **−6.8 cm** (body into the post) | 1.8 cm | **posts on 4 frames** | **standing** (12519 9.8 cm) → 48 | (3.16, −3.16) | skirt 27 |
| **B′** B with the plane moved out 6.8 cm | as B | −0.2 cm | 6.6 cm | posts on 1 frame | standing | (3.21, −3.21) | skirt 32 |
| B0 control: B against the side-1 skirt | as B | — | −1.3 cm | platform on 7 frames (1.3 cm) | standing | (3.32, 0.00) | skirt 15 |
| **C** posts as `brick` (existing override): 12005 → 12603 (fall branch), pelvis 1.00 m | 11 + 45 | 18.9 cm | 27.9 cm | none | lying face up → 49 (or 12003 → 50 dazed on a won roll) | (4.53, −4.53) | **barricade 18.5** |

- **The fixture lean does not fit a post.** On a skirt (B0) the lean loses 1.3 cm into the platform. On
  a 7.3 cm post the plane through the combat point is only 1.6 cm outside the visual surface, and the
  back reaches up to 8.4 cm behind the hand plane. B penetrates the post on frames 0, 1, 5 and 6. B′ shows that a
  6.8 cm post-only plane offset fixes it on the diagonal.
- **State 22 as recorded leaves a 22 cm air gap on the diagonal.** The 55-unit trigger is measured from
  the combat point, and the visual axis sits 8.9 cm further in. A′ closes the gap there, but see B.5.

### B.5 Option A at every post-first run

These numbers are from 179 runs: 117 at c1 and 62 at c3 (`part_b.option_a_sweep`):

| Anchor | Visual post gap | Runs into the platform / skirt (limbs) | Behind the barricade | Pelvis min gap to skirt / barricade |
| --- | --- | --- | --- | --- |
| **run yaw, no rebase** | 0.3–23.2 cm (touches on 2 runs) | 19 / 117 and 6 / 62 (≤ 10.8 / 20.8 cm) | **0** (end clearance ≥ 12.4 cm) | 21 / 82 cm (c1); 11 / 82 cm (c3) |
| run yaw, rebased to contact (A′ rule) | −7.2 … 14.6 cm: **73 runs into the post** | 76 / 117 and 33 / 62 (≤ 24.9 cm) | 0 | 11 / 100 cm |
| yaw turned to face the post (brick style) | 7.9–21.6 cm | 0 / 117 and 1 / 62 | **21 / 117 and 29 / 62** | 29 / 57 cm |

- **Keeping the run yaw retraces the free run-up.** Turning to face the post sends the 1.40 m backward
  fall sideways into the side barricade on 28 % of runs.
- **A contact rebase only works on the diagonal.** Off-diagonal, it pushes the body into the post or
  the skirt.
- **The pelvis stays outside the 30 cm wall radius** on all but 3 of 179 runs for the recommended
  anchor. The engine's pelvis wall push handles those 3. Only the limbs clip the skirt, on 14 % of runs.

### B.6 How SURFACE-COLLISION-SPEC would support each option

| Option | Schema / code |
| --- | --- |
| **A** (state 22) | New collision value `"post"`, valid for posts only: `SurfaceCollision` gains `"post"`, and `RingPost.collision` becomes `"post" \| "fixture" \| "brick"`. The default for posts in all three arenas changes from `fixture` to `post`. A new `STATE.WHIPPED_POST_CRASH = 22` branch goes in `whippedSurfaceContact`. Per-arena `collision.posts` overrides keep `fixture` / `brick` available |
| **B** (status quo) | No change. B′ needs a post-only plane offset (0.068 m) in `startSolidImpact` |
| **C** | No code: `collision: { posts: "brick" }` per arena. The trigger widens to 100 units |

This amends **SC-D4**, the user decision of 2026-12-13 that listed posts as `fixture`. See PC-D1.

## Decisions

All numbered decisions (AG-D1…AG-D6, PC-D1…PC-D6), with pros, cons, alternatives and Codex's exact
integration contract, are in
[docs/combat/APRON-AND-POST22-DECISIONS.md](../combat/APRON-AND-POST22-DECISIONS.md).
