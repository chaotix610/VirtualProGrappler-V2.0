# Kick-catch packet (`105/106` → `100/101`)

Reviewed **2026-12-16** on `bc78bf9d` with Blender 5.0.1 (headless, factory
startup, nothing saved, no MCP socket) and the unchanged runtime. It is the
evidence for [KICK-CATCH-SPEC](../combat/KICK-CATCH-SPEC.md), which replaces
the frozen contact-pose placeholder of
[REVERSALS §6](../combat/REVERSALS.md) with the real catch clips. No `src/`,
test, catalog or schema file changed.

Reproduce everything (about two minutes) from the repository root:

```sh
docs/animations/kick-catch-packet/scripts/run_all.sh [work_dir]
```

| Output | Content |
|---|---|
| [analysis.json](kick-catch-packet/analysis.json) | Identities, the 5,789-GLB scan, clip motion, placement fit and BVH validation, entry and exit seams, whole-move overlap, the 64-wrestler audit, proposed data fragments, and source line anchors |
| [catch_pair.jpg](kick-catch-packet/screenshots/catch_pair.jpg) | The catch pair at the recommended placement, samples 0/4/7/11/14 from four views |
| [catch_placement.jpg](kick-catch-packet/screenshots/catch_placement.jpg) | The recommended placement against three yaw-180 values and the far end of the two-hand ridge |
| [kick_entry.jpg](kick-catch-packet/screenshots/kick_entry.jpg) | All 11 roster kicks in slots 174/175 at their best-reach sample against the guard, with the catch start as wireframe; guard → catch |
| [followup_starts.jpg](kick-catch-packet/screenshots/followup_starts.jpg) | All 20 follow-ups (182–185) at sample 0 against the catch's last sample: catalog vs family placement |
| [followup_overlap.jpg](kick-catch-packet/screenshots/followup_overlap.jpg) | The five follow-ups whose torso meshes intersect at one placement, at their worst sample |
| [record170.jpg](kick-catch-packet/screenshots/record170.jpg) | Record 170 (`13577/13578`) beside the real catch clips |
| [scripts/](kick-catch-packet/scripts) | Facts, scan, measurement, Blender harness, tiles, sheet and output builders, `run_all.sh` |

Conventions: metres, +Y up, clips face +Z. A placement `(t, yaw)` puts the
receiver at `actor + rotate(t, actorYaw)`, facing `actorYaw + yaw`
(MOVE-SYSTEM §6.2). **Catcher** = state 105 = actor of the catch pair
(`11888`); **kicker** = state 106 = receiver (`11889`). Distances are mean
joint distances over the 19 joints unless a row names one joint. BVH counts
are intersecting triangle pairs (contact or interpenetration), not depths.
Bodies are each GLB's own reference mesh (Steve Austin).

## 1. Summary

1. **The two GLBs are the catch, and they carry real engine file ids.**
   `catching-a-kick.glb` embeds `11888` and `kick-caught-by-the-actor.glb`
   embeds `11889`, in both `asset.extras.animation_file` and the animation's
   `extras.file`. No other of the 5,789 GLBs embeds either id or shares their
   sample hash. They sit in the shared engine block between `11887` (Roll #1,
   state 104) and `11890/11891` (apron grapple kind 1). **No synthetic ids are
   needed.** Neither file is in `animation-file-map.json`,
   `nm-engine-animations.csv` or `nm-move-timing.csv`, so they need a file-map
   identity and an UNVERIFIED timing fallback (KC-D1).
2. **The pair is a 14-half-frame hold loop, not an entry.** Sample 0 is
   already the caught-leg pose. Loop closure is 0.43 cm (catcher) and
   1.62 cm (kicker); the kicker hops (pelvis 91–101 cm), and the catcher sways
   (pelvis 83–85 cm, no root travel).
3. **Record 170 is still the Powerbomb Pin 07 continuation.** Its Anvil
   animation names ("Catching a kick") are a mislabel. `13577/13578` are lying
   pin loops (pelvis 50–63 cm), at least 17.5 / 69.7 cm from any catch pose,
   and they continue Powerbomb Pin 06, Pin 07 and Kohya-Otoshi within
   0.36–1.72 cm.
4. **Recommended catch placement: kicker at `[-0.03, 0, 1.08]` m, yaw
   191.0° (hypothesis).** It is the only family of clean holds: across
   14,175 coarse and 1,331 fine BVH candidates, the kicker's right shin/foot
   touches both catcher hands without any other contact only on a ridge from
   yaw 190° to 217.5°. No yaw-180 value works: each puts the foot into the
   catcher's body or touches with one hand. Validated on all 15 samples:
   grip-only contact on 15, both hands on 14 (sample 8 is left hand + arms).
5. **All 20 follow-ups start in the catch pose.** Every 182–185 clip in the
   roster begins within 0.4–3.3 cm (posture) of the catch's last sample. With
   one **family placement** (the catch placement for the 183–185 kicker
   receivers, its inverse `[-0.24, 0, 1.05]`/169° for the 182 catcher
   receiver), the re-placed member starts within **0.85–2.42 cm**. With
   today's catalog placements it jumps **9.3–38.7 cm**, and 10 receivers have
   **no placement at all**, so 8 playable wrestlers' follow-ups would throw.
   The continuity fits of all 20 follow-ups agree with the family placement
   within 1.5 cm / 3.8°, which is what one shared authoring frame would give.
6. **Entry is the large seam.** Weak kicks connect with the guard from
   143–211 cm (pelvis separation, Austin radii), but the catch holds the
   pelvises 108–112 cm apart. Re-placing the kicker moves his root
   21–103 cm at maximum reach, and his posture changes 15–36 cm (kick contact
   → catch sample 0). The catcher's guard → catch posture change is
   13.5–24.3 cm.
7. **Runtime is mostly ready.** `105/106` already hold an engagement, use the
   shared paired boundary (`SHARED_BOUNDARY_STATES` has 100/101/105/106), and
   hand off to `PairedMoves` as `100/101`. Slots 180–185 are already
   preloaded. The gaps are identity, timing, the clip players, the entry
   placement, the follow-up placements and the follow-up blend.

## 2. Identity and file ids

| | `11888` catching-a-kick | `11889` kick-caught-by-the-actor |
|---|---|---|
| Path | `shared/guarding/catching-a-kick.glb` | `shared/guarding/kick-caught-by-the-actor.glb` |
| `asset.extras.animation_file` / animation `extras.file` | 11888 / 11888 | 11889 / 11889 |
| Keyframes / played half-frames / samples | 8 / 14 / 15 | 8 / 14 / 15 |
| Mesh, generator | STEVE AUSTIN, VPG Engine animation export (AKI Anvil) | same |
| Catalog entry | `catching-a-kick`, role null, no pair, no placement | `kick-caught-by-the-actor`, role null, no pair, no placement |
| `animation-file-map.json` / engine CSV / move-timing CSV | absent / absent / absent | absent / absent / absent |

- **States** (`nm-player-states.csv`): 105 (handler `0x800ea01c`, "Catching a
  kick", entered from a weak kick vs guard age < 3; A → 183, B → 184,
  Special! → 185 at once; window 90 updates, 30 if the kicker is in Special!)
  and 106 (`0x800ea1e4`, "Kick caught by the opponent"; escapes with his own
  slot 182 on timeout). Both are tagged Confirmed. The sample animation names
  are the two GLB names.
- **Neighbours** (`analysis.json` → `identity.neighbour_files`): `11877–11882`
  grapple block/counter clips (state 107), `11883–11886` unnamed,
  `11887` Roll #1 (state 104), **`11888/11889`**, `11890/11891` apron grapple
  kind 1, `11892–11895` grapple attempts. The catch belongs to this engine
  block, next to the other guard/counter reactions.
- **Mirrors:** no GLB is the other-leg catch. The nearest mirrored poses are
  6.4 cm (catcher) and 10.7–12.9 cm (kicker) away, in unrelated moves.

## 3. Motion

| | Catcher `11888` | Kicker `11889` |
|---|---:|---:|
| Loop closure (sample 14 → 0) | 0.43 cm | 1.62 cm |
| Largest distance from sample 0 | 3.46 cm | 7.95 cm |
| Largest joint step between samples | 2.95 cm | 6.36 cm |
| Root travel | 0 | 1 cm (z) |
| Pelvis height | 83–85 cm | 91–101 cm (hop) |
| Feet | 15 / 19 cm | support foot 14–17 cm, caught foot 90–92 cm |

## 4. Exhaustive scan

All 5,789 animation GLBs decode (0 failures, 5,789 distinct embedded ids,
4,804 distinct sample hashes). Thresholds: 10 cm "match", 15 cm "near";
joints-only, best yaw.

- **Clips that leave the catch** (sample 0 within 5 cm of catch sample 14):
  25 per role. They are the 20 follow-up clips of §7, their duplicates
  (`15076/15077` Back Kick Sweep, `15412/15413` Standing Clothesline 02,
  `15448/15449` Weak Back Grapple = Special Back Grapple), and
  `13949–13952` ("Reversal" / "Dragon Screw 01 reversal").
- **Clips that end in the catch** (last sample within 5 cm of catch
  sample 0, 7 per role): `15047/15048` Spinning Back Kick 04 counter
  (record 861) and its duplicate `15102/15103`; `13331/13332` and
  `13343/13344` Knee Strikes 01/02 reversal "(Catch)" (records 2061/2064);
  `13749/13750` Tie Up Knee Strikes reversal (record 2095); and
  `17310/17311` Shoot-style grapple strike reversal (record 1688, receiver
  ends as the catcher) with its duplicate `13014/13015`. These five records
  **link to slot 183**: they reach the catch pose by another route and play
  the catcher's A follow-up through the existing `end.kind === "counter"`
  link. They are not the entry of 105/106.
- **Record 170** (`13577/13578`, "Unnamed N05022-A", 30 half-frames,
  `repeat 1`, flags `ends_in_a_pin`): masters 881/891/1621 continue families
  880 (Powerbomb Pin 06, the only one in `continuationParents`, one
  wrestler's slot 60 → 305), 890 (Pin 07) and 1620 (Kohya-Otoshi).

  | Parent | Parent files | Actor end → `13577` s0 | Receiver end → `13578` s0 |
  |---|---|---:|---:|
  | Powerbomb Pin 06 | 13617/13618 | 0.92 cm | 0.71 cm |
  | Powerbomb Pin 07 | 13575/13576 | 0.83 cm | 0.36 cm |
  | Kohya-Otoshi | 14097/14098 | 0.86 cm | 1.72 cm |

  The nearest catch pose is 17.5 cm (`13577` vs `11888`) and 69.7 cm (`13578`
  vs `11889`) away. **Keep record 170 as the pin continuation; do not alias
  it to the catch** (MOVE-SYSTEM §13.3 stands).

## 5. Placement

### 5.1 Method

`blender_tool.py fit` builds each body from its GLB reference mesh, turns the
kicker by `yaw` and moves him by `(tx, 0, tz)` in the catcher frame, and runs
`BVHTree.overlap` on samples 0, 4, 7, 11 and 14. Each intersecting triangle
pair is classified by the joints of its triangles:

- **left / right grip:** catcher left or right hand/fingers × kicker right
  shin/foot;
- **arm:** catcher forearms/upper arms × shin/foot;
- **leg into body:** shin/foot × any other catcher part;
- **body:** any other kicker part × any catcher part.

A candidate is **clean** when it has no leg-into-body or body pair on any
sample, and **two-handed** when both grips are present on every sample.
Among clean two-handed candidates, the rule picks the one that minimises the
mean world seam of the member that `PairedMoves` re-places at follow-up start,
averaged over the 23 playable wrestlers' slot 182–185 assignments that have a
catalog placement. The value is rounded to 0.01 m / 0.5° and re-validated on
all 15 samples.

### 5.2 Result

- **Coarse grid:** yaw 160–225° (2.5°), tx −0.40…0.20 m, tz 0.70…1.20 m
  (0.025 m): 14,175 candidates. 2,637 are clean with some hand/arm contact;
  only **21 are clean and two-handed**, on a ridge that turns about the
  gripped ankle: yaw 190° `[-0.05, 1.075]` → 217.5° `[0.20, 0.85–0.875]`.
- **Fine grid** (±2.5°, ±0.025 m at 0.5° / 0.005 m around the coarse
  winner): 73 of 1,331 valid; best `[-0.025, 0, 1.085]`/191.0°.
- **Recommended:** **`[-0.03, 0, 1.08]` / 191.0°**, status `hypothesis`
  (`rotation_xyzw` `[0, 0.995396, 0, -0.095846]`).

| Sample | 0 | 2 | 4 | 6 | 8 | 10 | 12 | 14 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Ankle → left fingers (cm) | 8.0 | 9.0 | 14.1 | 11.6 | 11.2 | 11.0 | 7.9 | 8.4 |
| Ankle → right fingers (cm) | 19.0 | 18.0 | 18.8 | 19.0 | 20.7 | 21.0 | 19.2 | 19.3 |
| Pelvis distance (cm) | 109.0 | 108.0 | 108.0 | 109.0 | 112.0 | 112.0 | 110.0 | 110.0 |
| Kicker support foot height (cm) | 14.3 | 16.9 | 20.3 | 17.9 | 15.7 | 14.6 | 13.2 | 14.0 |

BVH on all 15 samples: grip pairs only (28–73 per sample), no torso or other
contact; both hands on 14 samples (sample 8: left hand 38, right 0, the arm
carries the leg); kicker leg to catcher grip surface 0.05–0.76 cm. The
ankle-to-finger joint distances are larger than the mesh gap because the
fingers joint sits at the knuckles.

### 5.3 Family placement for the follow-ups

Each follow-up clip starts in the catch pose in its own frame. Fitting, for
each of the 20 follow-ups, the receiver placement that makes the re-placed
member start exactly where the catch left it gives:

- 183–185 (kicker receivers): `[-0.018…-0.036, 0, 1.069…1.093]` m,
  yaw 190.0–194.8° (fit residual 0.7–2.1 cm);
- 182 (catcher receiver, against the kicker actor): `[-0.242, 0, 1.06]`/168°.
  The inverse of the catch placement is `[-0.236, 0, 1.054]`/169°.

All 20 agree with the family placement within 1.5 cm / 3.8°. The **family
placement** used below is the catch placement itself for 183–185 and its
inverse rounded to `[-0.24, 0, 1.05]`/169.0° for 182.

### 5.4 Rejected candidates (`catch_placement.jpg`)

| Candidate | Grid class (5 samples) | Mean moved seam |
|---|---|---:|
| `[0.1, 0, 1.1]`/180, the cluster of "likely" follow-up placements | left hand 2/5, right 0/5, shin into catcher on 1/5 | 17.4 cm |
| `[0, 0, 1.0]`/180 | left hand 5/5, right 0/5, foot into the abdomen/chest on 5/5 | 21.3 cm |
| `[-0.175, 0, 1.0]`/180 | both hands, shin into the body on 5/5 | 30.5 cm |
| `[0.2, 0, 0.875]`/217.5, far end of the ridge | both hands, clean | 39.6 cm |

The mean moved seam is measured against today's catalog follow-up
placements. Those placements were estimated from mid-move contacts
(strike-counter-placement-review) and scatter: the implied catch placements
span tx −0.25…0.14 m, tz 0.94…1.35 m, yaw 172–191°. Two "likely" ones whose
clips start in identical poses (Low Blow Counter 03, Counter Stunner) differ
by 18 cm.

## 6. Entry seams

### 6.1 Kicks (slots 174/175, all 64 wrestlers)

Each kick's attacker clip is sampled over its effective hit window against
the guard pose `11863` sample 1, with the runtime hit model (strike points,
pelvis/head targets, normalized Austin radii; MOVE-SYSTEM §10.1). "Reach" is
the largest pelvis separation at which the kick still connects. The Python
model is about 4 cm conservative: Front Kick 01 connects to 143 cm here and to
147 cm in `strikeClips.test.ts` (CHAR-D6).

| Master | Kick | Slots (playable uses) | Window | Reach (cm) | Kicker posture → catch s0 | Kicking foot height | Kicker root jump / world seam at max reach | at 66 cm |
|---|---|---|---|---:|---:|---:|---:|---:|
| 4910 | Front Kick 01 | 174 (21) | 9–10 | 143–154 | 26.5 cm | 70–86 cm | 46 / 33 cm | 42 / 78 cm |
| 4920 | Front Kick 02 | 174, 175 | 11–13 | 188–192 | 32.8–36.2 | 73–83 | 84 / 69 | 42 / 74 |
| 4930 | Front Kick 03 | 174 | 10–11 | 196–211 | 16.9–17.4 | 41–63 | 103 / 39 | 42 / 113 |
| 4940 | Front Kick 04 | 174, 175 | 12–13 | 143–168 | 24.6–29.0 | 131–156 | 60 / 40 | 42 / 79 |
| 4950 | Front Kick 05 | 174 (1), 175 (21) | 11–12 | 201–204 | 25.7–28.0 | 85–92 | 96 / 39 | 42 / 121 |
| 4960 | Low Kick 01 | 174, 175 | 9–11 | 165–182 | 15.1–18.1 | 66–76 | 74 / 51 | 42 / 75 |
| 4980 | Low Kick 03 | 175 | 18–19 | 175–182 | 23.0–24.0 | 82–94 | 74 / 40 | 42 / 90 |
| 4990 | Low Kick 04 | 174, 175 | 10–11 | 168–174 | 26.0–26.2 | 50–58 | 66 / 36 | 42 / 95 |
| 5030 | Low Kick 08 | 175 | 8–9 | 192–203 | 15.9–17.1 | 67–77 | 95 / 42 | 42 / 104 |
| 5050 | Middle Kick 01 | 175 (2) | 11–12 | 195–199 | 18.1–18.3 | 83–89 | 91 / 45 | 42 / 96 |
| 5100 | Spinning Crescent Kick | 174 (1), 175 | 11–13 | 129–165 | 17.8–20.9 | 129–139 | 57 / 35 | 42 / 75 |

The caught foot is at 92 cm in the catch. The kicker turns 11° at entry (from
facing the catcher to the 191° catch yaw). Reach across the extremes of the
normalized radii: Chyna 141–196 cm, Cactus Jack 179–238 cm.

### 6.2 Guard → catch (catcher)

| Guard clip | Sample 1 → `11888` s0 (posture) |
|---|---:|
| `11863` guard, styles 0/4/5/6 | 24.1 cm |
| `11864` guard, styles 1–3 | 19.5 cm |
| `11865` hurt head | 21.6 cm |
| `11866` hurt body | 13.5 cm |
| `11867` hurt arms | 19.0 cm |
| `11868` hurt legs | 14.4 cm |

The catcher's root does not move at entry when he is anchored (KC-D5).

## 7. Exit seams

Seams are at the follow-up's first sample, with the catch at the recommended
placement. 183–185: the catcher is the actor and stays anchored; the kicker
receiver is re-placed by the follow-up placement. 182: the kicker is the
actor (anchored); the catcher receiver is re-placed against him.

| Master | Follow-up | Slots | Files | Playable uses | Catalog placement | Moved seam at catalog (cm) | Moved seam at family: s14 / worst loop sample (cm) | Anchored member seam (cm) | Start BVH at family: grip / other | Whole-move torso pairs: catalog / family |
|---|---|---|---|---:|---|---:|---:|---:|---:|---|
| 5390 | Back Kick Sweep Counter | 183,184 | 15418/15419 | 2 | — | **missing** | 1.29 / 7.96 | 1.68 | 71/0 | — / 0 |
| 5400 | Dragon Screw Counter 01 | 183,184 | 15404/15405 | 4 | — | **missing** | 1.58 / 8.26 | 1.19 | 72/0 | — / 0 |
| 5410 | Dragon Screw Counter 02 | 184,185 | 15406/15407 | 0 | `[0.1, 0, 1.2]`/180 likely | 18.07 | 1.58 / 8.26 | 1.19 | 72/0 | 0 / 0 |
| 5420 | Dragon Screw Counter 03 | 183 | 15408/15409 | 1 | — | **missing** | 1.65 / 8.29 | 2.89 | 97/4 | — / 0 |
| 5430 | Elbow Crush Counter | 183,184 | 15414/15415 | 11 | `[0.1, 0, 1.15]`/190 likely | 14.3 | 0.98 / 7.88 | 1.02 | 104/4 | 0 / 0 |
| 5440 | Leg Push Takedown Counter | 183,184 | 15420/15421 | 5 | `[-0.15, 0, 1]`/180 hypothesis | 15.2 | 0.85 / 8.29 | 0.82 | 77/0 | 0 / 0 |
| 5450 | Mandara Hineri | 183 | 15426/15427 | 0 | — | **missing** | 1.15 / 8.65 | 2.91 | 137/4 | — / 0 |
| 5460 | Manhattan Drop Counter | 183,184 | 15422/15423 | 7 | `[-0.15, 0, 1.3]`/180 hypothesis | 23.55 | 2.42 / 7.33 | 3.8 | 74/0 | 0 / 12 (s14) |
| 5470 | Pushing Takedown Counter | 183,184 | 15416/15417 | 8 | `[0.35, 0, 1.15]`/205 hypothesis | 38.0 | 2.39 / 8.08 | 13.69 | 83/0 | 0 / 2 (s12) |
| 5480 | Sidewalk Slam Counter | 183,184 | 15424/15425 | 3 | — | **missing** | 2.25 / 7.26 | 4.01 | 85/0 | — / 63 (s16) |
| 5490 | Standing Clothesline 01 | 184 | 15410/15411 | 5 | `[-0.1, 0, 1.35]`/180 hypothesis | 27.05 | 0.85 / 8.29 | 0.82 | 77/0 | 0 / 0 |
| 5510 | Low Blow Counter 01 | 184 | 15428/15429 | 0 | — | **missing** | 1.15 / 8.65 | 0.39 | 82/0 | — / 0 |
| 5520 | Low Blow Counter 02 | 183 | 15430/15431 | 0 | — | **missing** | 1.15 / 8.65 | 0.39 | 82/0 | — / 0 |
| 5530 | Low Blow Counter 03 | 184 | 15432/15433 | 0 | `[0, 0, 0.95]`/180 likely | 14.95 | 1.15 / 8.65 | 0.39 | 82/0 | 0 / 0 |
| 5540 | Low Blow Counter 04 | 183 | 15434/15435 | 0 | — | **missing** | 1.15 / 8.65 | 0.39 | 82/0 | — / 0 |
| 5550 | Capture Suplex Counter | 185 | 15436/15437 | 0 | — | **missing** | 1.95 / 8.51 | 6.82 | 24/36 | — / 81 (s44) |
| 5560 | Counter Stunner | 185 | 15450/15451 | 2 | `[0.1, 0, 1.1]`/180 likely | 13.8 | 1.15 / 8.65 | 0.39 | 82/0 | 0 / 32 (s66) |
| 5570 | Standing Ankle Lock | 185 | 15438/15439 | 1 | — | **missing** | 0.98 / 7.88 | 1.02 | 104/4 | — / 0 |
| 5580 | Special Back Grapple | 185 | 15452/15453 | 20 | `[0, 0, 1.15]`/180 likely | 9.25 | 2.37 / 9.41 | 1.5 | 77/0 | 0 / 0 |
| 5590 | Enzuigiri kick reversal (unnamed master) | 182 | 15454/15455 | 23 | `[0.15, 0, 0.95]`/180 likely | 38.69 | 1.46 / 4.42 | 1.65 | 85/6 | 0 / 0 |

- **Posture seams** (best-yaw, the shape change only) at catch sample 14:
  0.39–1.23 cm (catcher role) and 0.72–2.28 cm (kicker role) for 183–185;
  worst over the loop 5.6 / 7.7 cm.
- **Leaving mid-loop:** the "worst loop sample" column is the seam if the
  follow-up starts while the catch loop is away from sample 0/14. It is mostly
  the kicker's hop: his pelvis is up to 9.1 cm off the follow-up's start
  (1.4–1.7 cm at sample 14). This drives KC-D2.
- **Anchored member:** the catcher actor of Pushing Takedown Counter starts
  13.7 cm away in world (2.2 cm in posture): `15416` is turned about 4°
  against the catch. All others are ≤ 6.8 cm.
- **Whole-move BVH** (every 2nd sample of each follow-up, both bodies;
  `followup_overlap.jpg`): at the catalog placements no torso pair
  intersects. At the family placement, five moves have torso intersections:
  Manhattan Drop (12 pairs at s14, 13 samples), Pushing Takedown (2, one
  sample), Counter Stunner (32 at s66, one sample), and the two unplaced
  slams, Sidewalk Slam (63 at s16, 19 samples) and Capture Suplex (81 at s44,
  8 samples). Austin's mesh is the reference for every wrestler, so these
  counts are indicative; they are a per-move review item, not a reason to
  keep a 9–39 cm start jump.
- **Missing placements:** receivers `15405`, `15409`, `15419`, `15425`,
  `15427`, `15429`, `15431`, `15435`, `15437`, `15439`. `PairedMoves.prepare`
  throws "lacks paired placement" for them today.
- **Hold continuation:** Standing Ankle Lock (record 854, a submission)
  continues with record 855 (`15440/15441`), whose receiver also has no
  placement; `mat.prepareHold` reports a "hold continuation" gap without
  one. With the family placement on both, the end → start seam is
  1.94 cm (actor) / 2.83 cm (receiver). It is the only follow-up with a
  continuation.

## 8. Roster audit

No wrestler's 256 costume movesets differ in these slots, so the audit is per
wrestler. Every kick and follow-up record has its timing rows.

| Playable | 174 | 175 | 182 | 183 | 184 | 185 | Follow-ups without a placement |
|---|---|---|---|---|---|---|---|
| aki-man (Austin moveset) | 4910 | 4950 | 5590 | 5470 | 5460 | 5560 | |
| al-snow | 4910 | 4950 | 5590 | 5470 | 5430 | 5580 | |
| albert | 4910 | 4950 | 5590 | 5390 | 5430 | 5580 | 183 |
| andre-the-giant | 4910 | 4950 | 5590 | 5440 | 5430 | 5580 | |
| big-boss-man | 4910 | 4950 | 5590 | 5440 | 5460 | 5580 | |
| bradshaw | 4910 | 4950 | 5590 | 5440 | 5490 | 5580 | |
| british-bulldog | 4910 | 4950 | 5590 | 5470 | 5490 | 5580 | |
| buh-buh-ray-dudley | 4910 | 4950 | 5590 | 5460 | 5430 | 5580 | |
| bull-buchanan | 4910 | 4950 | 5590 | 5460 | 5490 | 5580 | |
| cactus-jack | 4910 | 4950 | 5590 | 5470 | 5430 | 5580 | |
| chris-benoit | 4910 | 4950 | 5590 | 5440 | 5400 | 5580 | 184 |
| chris-jericho | 4950 | 5050 | 5590 | 5420 | 5430 | 5580 | 183 |
| christian | 4910 | 4950 | 5590 | 5400 | 5480 | 5580 | 183, 184 |
| chyna | 4910 | 4950 | 5590 | 5470 | 5430 | 5580 | |
| crash | 4910 | 4950 | 5590 | 5470 | 5430 | 5580 | |
| d-lo-brown | 4910 | 4950 | 5590 | 5470 | 5490 | 5580 | |
| d-von-dudley | 4910 | 4950 | 5590 | 5460 | 5430 | 5580 | |
| dean-malenko | 4910 | 4950 | 5590 | 5480 | 5430 | 5570 | 183, 185 |
| eddie-guerrero | 4910 | 4950 | 5590 | 5460 | 5430 | 5580 | |
| edge | 4910 | 4950 | 5590 | 5400 | 5440 | 5580 | 183 |
| essa-rios | 5100 | 5050 | 5590 | 5390 | 5400 | 5580 | 183, 184 |
| faarooq | 4910 | 4950 | 5590 | 5480 | 5490 | 5580 | 183 |
| steve-austin | 4910 | 4950 | 5590 | 5470 | 5460 | 5560 | |

- **23 playable:** 8 have a follow-up without a placement; all 23 have a
  start seam above 10 cm with today's catalog values (slot 182 alone is
  38.7 cm for everyone); 18 use at least one `hypothesis` placement.
- **All 64 reference wrestlers:** slot 182 is master 5590 for all 64, so all
  64 are flagged for the start seam; 28 have a follow-up without a placement;
  43 use a `hypothesis` placement. Full per-wrestler rows and 250 flags are in
  `analysis.json` → `roster`.
- With the family placement, every follow-up of all 64 wrestlers starts
  within 2.42 cm, and none lacks a placement.

## 9. Runtime facts (unchanged code, `analysis.json` → `source_anchors`)

- `strikeCounters.ts`: `counter()` pairs the defender (105) with the
  attacker (106) and sets the clock limit from `kickCatchLimit` (90, or 30 if
  the kicker is in Special!). With `immediateSlot === 185` it starts 185 at
  once. `enter` freezes the current contact pose; `update` runs `waiting()`
  (catcher's turn only: Special! → 185; A/B press edges → 183/184, A wins;
  otherwise `age++`, and at the limit the kicker starts his own 182) and then
  `afterUpdate(w, m, "shared")`.
- `followUp` calls `PairedMoves.start(owner, slot, actor, receiver, match,
  100, 101, pair)`: the catch engagement is reused. `prepare` reads
  `placement(receiverFile)` (throws if missing), places the receiver against
  the actor, and `enter` snaps (`commitPose(true)`) unless `blendEntry`,
  which is only set for a Test of Strength.
- `locomotion.ts`: `SHARED_BOUNDARY_STATES` already holds 100, 101, 105 and
  106, so the pair is moved together by `pairedBoundary` at walls and ropes.
- `transitions.ts`: `inTransition` does not list 100/101/105/106; engaged
  wrestlers are already excluded from strike and grab targets.
- `strikeClips.ts`: `strikeCounterSlots` already preloads 180–185 files;
  `sharedFiles` lacks `11888/11889`.
- `animations.ts`: `clipGap(11888)` and `clipGap(11889)` return `"identity"`;
  after mapping they would return `"timing"`.
- Render blend (BLEND-D1–D9): N = 3 ticks; the pelvis is drawn exactly, and
  `commitPose(true)` snaps are drawn unblended. A follow-up's root jump is
  therefore always visible; only posture offsets can blend.

## 10. Limits

- One reference mesh (Steve Austin) for every body; BVH counts are
  intersection counts, not depths.
- The hit model reproduces the runtime within about 4 cm (§6.1).
- The catch placement is a hypothesis from mesh contact; no source table
  gives it. The family argument (§5.3) supports it.
- `11888/11889` have no timing row: the length (14 half-frames), end code and
  looping are VPG decisions (KC-D1, KC-D2).
- The five records that link to 183 from the catch pose (§4) were not
  measured for link seams.
