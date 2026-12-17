# Ground Grapples Roster Placements (states 70/71): Evidence Packet

Status: evidence packet and proposals. Nothing under `src/`, `data/` or `assets/` changes here. The decisions and
the Codex integration contract are in [GROUND-GRAPPLES-SPEC.md](../combat/GROUND-GRAPPLES-SPEC.md).
Base: `main` at `157fa638`. Tooling: Blender 5.0.1 (headless, `--factory-startup`, no MCP socket), Python 3 +
numpy + Pillow, and a read-only Vitest engine probe. Machine-readable results, including `proposed_data`, are in
[ground-grapples-packet/analysis.json](ground-grapples-packet/analysis.json). Contact sheets are in
[ground-grapples-packet/screenshots/](ground-grapples-packet/screenshots/).

Reproduce from the repository root (about two minutes; needs `node_modules`):

```sh
docs/animations/ground-grapples-packet/scripts/run_all.sh
```

Two consecutive runs exit 0 with byte-identical `analysis.json` and `screenshots/*.jpg`, and leave no
`__pycache__` or temp directory (§13).

## 1. Findings

1. **Scope.** Slots 155-158 (Special!) and 236-251 (ground grapples and their universal reversals) resolve to 71
   masters across the 64-wrestler reference roster. The 23 playable Singles wrestlers reach 49 of them:
   - 41 openers: 33 regular and 8 Special! (6 of the Special! moves are special-only);
   - all 8 universal reversals (237/239/241/243/245/247/249/251);
   - 31 hold/pin continuations.

   The playable masters fill 1024 of 1053 reference slot assignments and fully cover 47 of 64 reference wrestlers.
   22 masters are used only by reference (non-playable) wrestlers.
2. **Identity and timing gaps: none.** All 71 masters and their continuations have catalog identities, and their
   timing comes from `nm-move-timing.csv` or `nm-engine-animations.csv`. None of the 19 HANDOFF identity-gap
   files (14793 ... 17524) is in the ground set. The Python moveset replica agrees with
   `nm-resolved-movesets.csv` on every slot of all 64 wrestlers.
3. **Placements today.** 74 of the 80 playable receiver clips have only the catalog's `assumed` [0, 0, 0] / 0
   placement: 37 openers, 8 reversals and 29 continuations.
   Only Package G's six pairs are `likely`. `strikePreview.ts:334` (the task's "~318") throws on any non-`likely`
   `moves/ground/` placement, and `groundGrappleClips.ts` hard-codes those six pairs, so humans can select only
   Head Pound, Sitting Reverse Armbar, Groin Knee Drop and Mahistrol Cradle (246). Head Pound then stops at
   "Missing hold continuation".
4. **Proposed placements** (`analysis.json` `proposed_data`, 80 receivers):
   - openers: 26 `likely` (4 already reviewed) and 15 `hypothesis`;
   - reversals: 8 `hypothesis`;
   - continuations: 19 `likely` (2 already reviewed) and 12 `hypothesis`.

   All openers start from the same 12168 kneel and one of four lying/sitting loops, so the start transform belongs
   to the approach class (posture x head/feet). Package G's reviewed values fix four classes, and the BVH window
   rule (§5) confirms or moves each move inside its class. One reviewed value changes: Mahistrol Cradle 246's
   continuation receiver 16136 goes from [0, 0, 1.30] to [0, 0, 1.10] (GG-D4).
5. **Live hand-off defect in the reviewed paths (engine probe).** When a hold or pin continuation starts, the actor
   jumps by the opener's accumulated root travel, and the receiver follows because it is re-aligned to the actor:
   - Sitting Reverse Armbar: 83.8 cm (actor) / 79.3 cm (receiver);
   - Mahistrol Cradle (246): 198.5 / 214.7 cm. The Mahistrol receiver lands 2.06 m behind the actor, past the
     rope line, which triggers an immediate rope-break release (157.8 / 206.2 cm more);
   - Sitting Reverse Armbar's submission release to 48/49: 124.2 / 74.9 cm.

   The Python model of the current engine reproduces these jumps (80.9 / 80.9 cm and 195.8 / 195.5 cm). Re-basing
   the continuation actor's frame-0 pelvis onto the opener's last drawn pelvis (the `Mat.finishDrag` pattern,
   GG-D2) brings every actor step to 1-18 cm and 29 of 31 receiver steps to 11 cm or less (max joint). It also
   makes the receiver placement recoverable in closed form (rigid residual of 3.6 cm or less for 28 of 31).
6. **Move-start snap.** The actor snaps 26-119 cm when an opener starts (probe). Opener frame 0 puts the pelvises
   73-90 cm apart at the head of a face-up receiver, 94-98 cm at the head of a face-down receiver, 47-73 cm at the
   head of a sitting receiver, 105-136 cm at the head of an all-fours receiver and 100-150 cm at the feet. But
   `GROUND_GRAPPLE_RANGE` is 100 cm and the kneel plays wherever the actor stood. GG-D8 aligns the setup to the
   class placement.
7. **Severe overlap and clearance flags** (6 entries, all proposed as `hypothesis`):
   - openers: Neck Wrench (244, core overlap 25 pairs, borderline); Rear Naked Choke (246, 33-37 pairs; the
     window is not contiguous, so it is a `hypothesis` at 1.40 m); Release German Suplex (158, footprint radius
     3.45 m, wider than the 2.30 m rope half-width from any anchor);
   - continuations: Eye Gouge p2 (75 pairs) and Neck Wrench p2 (81 pairs) hold torso-through-torso throughout the
     loop; Mexican Surfboard p2 touches in only 4 of 10 samples.
8. **CPU (M10-08).** The Python certificate replica matches `buildHostCapabilityCertificate` for all 23 wrestlers
   (Austin/AKI Man: 238, 240). Adopting every proposed `likely` through the existing `groundGrappleClips` gate would
   give Austin/AKI Man [236, 238, 240, 246], so CPU behaviour and replay parity change. GG-D6 keeps the CPU set
   frozen until M10-08 is re-baselined.

## 2. Sources

- Moveset and ending data:
  - `data/reference/no-mercy/*.csv` (move timing, engine animations, resolved movesets, ring geometry);
  - `data/combat/reference-setup.json` (fixed slots, repairs, continuation parents);
  - `_all-wrestlers.json`;
  - `src/data/combat/animations.json` (catalog identities and placements).
- Engine code (read only):
  - `movesets.ts`, `moveEndings.ts`, `animations.ts`, `groundGrappleClips.ts`;
  - `matRules.ts` (slot selection, `GROUND_GRAPPLE_RANGE`), `mat.ts` (alignment, continuations, releases);
  - `strikePreview.ts` (placement gate, ground preflight), `matchBootstrap.ts` (CPU certificate).
- Geometry: each animation GLB's own skinned reference mesh, decoded by `rig_tools.py` from the
  skinned-renderer-rig packet (read only). Blender receives numpy vertex arrays and does not use its glTF importer.
- Prior reviews: [mat-source-packet.md](mat-source-packet.md) Package G (the six reviewed pairs, pin and
  rollover approach placements).

## 3. Enumeration (slots 155-158, 236-251)

Slot selection (`matRules.ts`): `base = 236 + 8*sitting + 4*(at feet) + 2*faceDown`. The reversal slot is base + 1.
For a non-sitting receiver, Special! slots 155-158 replace 236/238/240/242. Postures: face-up 12520, face-down 12521,
sitting 12202 and all-fours 12227 (all-fours uses the face-down bit with sitting set, i.e. 246/250). Masters by slot
for the 23 playable wrestlers (`-` = empty slot):

| Wrestler (moveset) | 155 | 156 | 157 | 158 | 236 | 237 | 238 | 239 | 240 | 241 | 242 | 243 | 244 | 245 | 246 | 247 | 248 | 249 | 250 | 251 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| aki-man (steve-austin) | - | - | - | - | 11590 | 11720 | 11710 | 11730 | 11770 | 11950 | 11900 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| al-snow | - | - | - | - | 11530 | 11720 | 11680 | 11730 | 11790 | 11950 | 11940 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| albert | - | - | - | - | 11520 | 11720 | 11710 | 11730 | 11770 | 11950 | 11940 | 11960 | 12040 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| andre-the-giant | - | - | - | - | 11520 | 11720 | 11670 | 11730 | 11860 | 11950 | 11880 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| big-boss-man | - | - | - | - | 11570 | 11720 | 11710 | 11730 | 11770 | 11950 | 11940 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| bradshaw | - | - | - | - | 11560 | 11720 | 11710 | 11730 | 11830 | 11950 | 11930 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| british-bulldog | - | - | - | - | 11530 | 11720 | 11710 | 11730 | 11790 | 11950 | 11940 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| buh-buh-ray-dudley | - | - | - | - | 11600 | 11720 | 11710 | 11730 | 11770 | 11950 | 11940 | 11960 | 12010 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| bull-buchanan | - | - | - | - | 11560 | 11720 | 11710 | 11730 | 11790 | 11950 | 11940 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| cactus-jack | - | - | - | - | 11590 | 11720 | 11690 | 11730 | 11830 | 11950 | 11900 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| chris-benoit | 11500 | 16720 | 16770 | 11920 | 11530 | 11720 | 11710 | 11730 | 11850 | 11950 | 11900 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| chris-jericho | 16650 | - | 16800 | - | 11530 | 11720 | 11680 | 11730 | 11790 | 11950 | 11940 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| christian | - | - | - | - | 11530 | 11720 | 11680 | 11730 | 11770 | 11950 | 11940 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| chyna | - | - | - | - | 11600 | 11720 | 11710 | 11730 | 11770 | 11950 | 11870 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| crash | - | - | - | - | 11530 | 11720 | 11680 | 11730 | 11790 | 11950 | 11930 | 11960 | 12030 | 12080 | 12070 | 12090 | 16160 | 16170 | 16180 | 16190 |
| d-lo-brown | - | - | - | - | 11530 | 11720 | 11710 | 11730 | 11780 | 11950 | 11900 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| d-von-dudley | - | - | - | - | 11520 | 11720 | 11710 | 11730 | 11780 | 11950 | 11940 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| dean-malenko | - | - | 16790 | - | 11530 | 11720 | 11670 | 11730 | 11800 | 11950 | 11880 | 11960 | 12040 | 12080 | 12070 | 12090 | 16160 | 16170 | 16180 | 16190 |
| eddie-guerrero | - | - | - | - | 11580 | 11720 | 11680 | 11730 | 11790 | 11950 | 11940 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| edge | - | - | - | - | 11520 | 11720 | 11690 | 11730 | 11820 | 11950 | 11940 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| essa-rios | - | - | - | - | 11530 | 11720 | 11670 | 11730 | 11840 | 11950 | 11910 | 11960 | 12030 | 12080 | 12060 | 12090 | 16160 | 16170 | 16180 | 16190 |
| faarooq | - | - | - | - | 11530 | 11720 | 11710 | 11730 | 11830 | 11950 | 11900 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |
| steve-austin | - | - | - | - | 11590 | 11720 | 11710 | 11730 | 11770 | 11950 | 11900 | 11960 | 12030 | 12080 | 12050 | 12090 | 16160 | 16170 | 16180 | 16190 |

Every playable master, its ending (`moveEndings.attackEnding`), its receiver placement today and its continuation:

| Master | Name | Slots | Family | Kind | Actor/receiver | Receiver now | Continuation (slot, files, now) | Playable wrestlers |
|---|---|---|---|---|---|---|---|---|
| 11500 | Armbar 01 | 155, 236 | special | hold | 15737/15738 | assumed | 11501 (slot 321, 15739/15740, assumed) | 1: chris-benoit |
| 16650 | Cocky Pin | 155 | special special-only | pin | 15839/15840 | assumed | 16651 (slot 308, 15841/15842, assumed) | 1: chris-jericho |
| 11690 | Rear Naked Choke | 156, 238 | special | hold | 15985/15986 | assumed | 11691 (slot 317, 15987/15988, assumed) | 2: cactus-jack, edge |
| 16720 | Crippler Crossface | 156 | special special-only | hold | 16005/16006 | assumed | 16721 (slot 322, 16007/16008, assumed) | 1: chris-benoit |
| 16770 | Sharpshooter | 157 | special special-only | hold | 16350/16351 | assumed | 16771 (slot 323, 16352/16353, assumed) | 1: chris-benoit |
| 16790 | Texas Cloverleaf | 157 | special special-only | hold | 16402/16403 | assumed | 16791 (slot 315, 16404/16405, assumed) | 1: dean-malenko |
| 16800 | Walls of Jericho | 157 | special special-only | hold | 16428/16429 | assumed | 16801 (slot 309, 16430/16431, assumed) | 1: chris-jericho |
| 11920 | Release German Suplex | 158 | special special-only | release | 16500/16501 | assumed | - | 1: chris-benoit |
| 11520 | Choke Hold | 236 | regular | hold | 15859/15860 | assumed | 11521 (slot 316, 15861/15862, assumed) | 4: albert, andre-the-giant, d-von-dudley, edge |
| 11530 | Clutching Punch | 236 | regular | hold | 15889/15890 | assumed | 11531 (slot 321, 15891/15892, assumed) | 10: al-snow, british-bulldog, chris-benoit, chris-jericho, christian, crash, d-lo-brown, dean-malenko, essa-rios, faarooq |
| 11560 | Eye Gouge | 236 | regular | hold | 15899/15900 | assumed | 11561 (slot 322, 15901/15902, assumed) | 2: bradshaw, bull-buchanan |
| 11570 | Face Stretch | 236 | regular | release | 15919/15920 | assumed | - | 1: big-boss-man |
| 11580 | Face Twist | 236 | regular | release | 15921/15922 | assumed | - | 1: eddie-guerrero |
| 11590 | Head Pound | 236 | regular | hold | 15909/15910 | likely (reviewed) | 11591 (slot 316, 15911/15912, assumed) | 3: aki-man, cactus-jack, steve-austin |
| 11600 | Mounted Position Punching | 236 | regular | hold | 15869/15870 | assumed | 11601 (slot 317, 15871/15872, assumed) | 2: buh-buh-ray-dudley, chyna |
| 11720 | Upkick and get up | 237 | reversal | release | 16037/16038 | assumed | - | 23: aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq, steve-austin |
| 11670 | Camel Clutch | 238 | regular | hold | 15965/15966 | assumed | 11671 (slot 329, 15967/15968, assumed) | 3: andre-the-giant, dean-malenko, essa-rios |
| 11680 | Mahistrol Cradle | 238 | regular | pin | 15955/15956 | assumed | 11681 (slot 323, 15957/15958, assumed) | 5: al-snow, chris-jericho, christian, crash, eddie-guerrero |
| 11710 | Sitting Reverse Armbar | 238 | regular | hold | 15975/15976 | likely (reviewed) | 11711 (slot 319, 15977/15978, likely, reviewed) | 13: aki-man, albert, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, chris-benoit, chyna, d-lo-brown, d-von-dudley, faarooq, steve-austin |
| 11730 | Leg sweep takedown | 239 | reversal | release | 16039/16040 | assumed | - | 23: aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq, steve-austin |
| 11770 | Groin Knee Drop | 240 | regular | release | 16422/16423 | likely (reviewed) | - | 7: aki-man, albert, big-boss-man, buh-buh-ray-dudley, christian, chyna, steve-austin |
| 11780 | Headbutt to Groin | 240 | regular | release | 16424/16425 | assumed | - | 2: d-lo-brown, d-von-dudley |
| 11790 | Knee Smash | 240 | regular | release | 16426/16427 | assumed | - | 6: al-snow, british-bulldog, bull-buchanan, chris-jericho, crash, eddie-guerrero |
| 11800 | Leg Lock | 240 | regular | hold | 16310/16311 | assumed | 11801 (slot 324, 16312/16313, assumed) | 1: dean-malenko |
| 11820 | Side Leg Lock | 240 | regular | hold | 16290/16291 | assumed | 11821 (slot 318, 16292/16293, assumed) | 1: edge |
| 11830 | Single Leg Crab | 240 | regular | hold | 16340/16341 | assumed | 11831 (slot 318, 16342/16343, assumed) | 3: bradshaw, cactus-jack, faarooq |
| 11840 | Spinning Leg Crush | 240 | regular | release | 16390/16391 | assumed | - | 1: essa-rios |
| 11850 | STF | 240 | regular | hold | 16370/16371 | assumed | 11851 (slot 332, 16372/16373, assumed) | 1: chris-benoit |
| 11860 | Wishbone | 240 | regular | hold | 16412/16413 | assumed | 11861 (slot 320, 16414/16415, assumed) | 1: andre-the-giant |
| 11950 | Kick down | 241 | reversal | release | 16514/16515 | assumed | - | 23: aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq, steve-austin |
| 11870 | Boston Crab | 242 | regular | hold | 16450/16451 | assumed | 11871 (slot 323, 16452/16453, assumed) | 1: chyna |
| 11880 | Bow and Arrow Lock | 242 | regular | hold | 16480/16481 | assumed | 11881 (slot 325, 16482/16483, assumed) | 2: andre-the-giant, dean-malenko |
| 11900 | Knee Stomp | 242 | regular | release | 16502/16503 | assumed | - | 6: aki-man, cactus-jack, chris-benoit, d-lo-brown, faarooq, steve-austin |
| 11910 | Mexican Surfboard Stretch | 242 | regular | hold | 16490/16491 | assumed | 11911 (slot 318, 16492/16493, assumed) | 1: essa-rios |
| 11930 | Reverse Achilles Lock | 242 | regular | hold | 16440/16441 | assumed | 11931 (slot 321, 16442/16443, assumed) | 2: bradshaw, crash |
| 11940 | Single Crab | 242 | regular | hold | 16460/16461 | assumed | 11941 (slot 320, 16462/16463, assumed) | 11: al-snow, albert, big-boss-man, british-bulldog, buh-buh-ray-dudley, bull-buchanan, chris-jericho, christian, d-von-dudley, eddie-guerrero, edge |
| 11960 | Boston crab sit-up reversal | 243 | reversal | release | 16516/16517 | assumed | - | 23: aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq, steve-austin |
| 12010 | Neck Wrench | 244 | regular | hold | 16103/16104 | assumed | 12011 (slot 320, 16105/16106, assumed) | 1: buh-buh-ray-dudley |
| 12030 | Sleeper Hold | 244 | regular | hold | 16053/16054 | assumed | 12031 (slot 321, 16055/16056, assumed) | 20: aki-man, al-snow, andre-the-giant, big-boss-man, bradshaw, british-bulldog, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, eddie-guerrero, edge, essa-rios, faarooq, steve-austin |
| 12040 | Surfboard Stretch | 244 | regular | hold | 16113/16114 | assumed | 12041 (slot 326, 16115/16116, assumed) | 2: albert, dean-malenko |
| 12080 | Sitting up grapple head, reversal | 245 | reversal | release | 16163/16164 | assumed | - | 23: aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq, steve-austin |
| 12050 | Camel Clutch | 246 | regular | hold | 16143/16144 | assumed | 12051 (slot 319, 16145/16146, assumed) | 20: aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, d-lo-brown, d-von-dudley, eddie-guerrero, edge, faarooq, steve-austin |
| 12060 | Mahistrol Cradle | 246 | regular | pin | 16133/16134 | likely (reviewed) | 12061 (slot 322, 16135/16136, likely, reviewed) | 1: essa-rios |
| 12070 | Rear Naked Choke | 246 | regular | hold | 16153/16154 | assumed | 12071 (slot 327, 16155/16156, assumed) | 2: crash, dean-malenko |
| 12090 | Sitting down grapple head, reversal leg takedown | 247 | reversal | release | 16165/16166 | assumed | - | 23: aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq, steve-austin |
| 16160 | Elbow crush | 248 | regular | release | 17314/17315 | assumed | - | 23: aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq, steve-austin |
| 16170 | Kick back | 249 | reversal | release | 17316/17317 | assumed | - | 23: aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq, steve-austin |
| 16180 | Knee stomp | 250 | regular | release | 17318/17319 | assumed | - | 23: aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq, steve-austin |
| 16190 | Kick back | 251 | reversal | release | 17320/17321 | assumed | - | 23: aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq, steve-austin |

**Special-only** (reached only through 155-158): Cocky Pin (Chris Jericho), Crippler Crossface (Chris Benoit),
Sharpshooter (Chris Benoit), Texas Cloverleaf (Dean Malenko), Walls of Jericho (Chris Jericho) and Release German
Suplex (Chris Benoit). Armbar 01 and Rear Naked Choke (11690) are Special! for one playable wrestler and regular
for others.

**CPU vs human.** Every playable wrestler can be human- or CPU-controlled, so all 49 masters are shared rosters.
What differs is the gate:
- Humans pass `preflightGroundMove`: a reviewed pair with a `likely` receiver.
- The CPU also needs `buildHostCapabilityCertificate`. A base slot is certified only if its Special! slot (when
  filled) also certifies, holds need a reviewed continuation, and `groundReversalSupported` is never set, so the
  CPU never rolls ground reversals.

Today humans can start 4 masters (Head Pound fails at its continuation). The CPU uses SRA (238), GKD (240) and
Mahistrol 246, depending on the moveset (§11).

**Reference-only masters** (22; no playable wrestler reaches them):

| Master | Name | Slots | Reference wrestlers |
|---|---|---|---|
| 11630 | Strangle Hold | 155 | perry-saturn |
| 16640 | Bow Pin | 155 | ho, taka-michinoku |
| 16680 | Goku-Raku Stretch | 155 | mae-young |
| 16690 | People's Elbow | 155 | the-rock |
| 16700 | Ultimate Punching | 155 | earl-hebner |
| 16710 | Undertaker's Pin | 155 | kane, undertaker |
| 16730 | Recliner Pin | 156 | taka-michinoku, the-kat |
| 16740 | Rings of Saturn | 156 | perry-saturn |
| 16750 | Russian Neck Drop | 156 | linda-mcmahon |
| 11760 | Figure 4 Leg Lock | 157, 240 | jim-ross, shawn-michaels, the-rock, trish-stratus |
| 16760 | Figure 4 Pin | 157 | taka-michinoku |
| 16780 | Spinning Toe Hold | 157 | linda-mcmahon |
| 16810 | Ankle Lock | 158 | ken-shamrock |
| 11510 | Armbar 02 | 236 | the-rock |
| 11660 | Venis Grind and Punch | 236 | val-venis |
| 11810 | Reverse Figure 4 Leg Lock | 240 | mae-young |
| 11890 | Indian Deathlock | 242 | the-kat |
| 11970 | Buffalo Sleeper Hold | 244 | linda-mcmahon, stephanie-mcmahon |
| 11980 | Dragon Sleeper Hold | 244 | vince-mcmahon |
| 11990 | Eastern Stretch | 244 | the-kat |
| 12000 | Front Headlock | 244 | jim-ross |
| 12020 | Ne-han | 244 | mae-young |

**Unused clips.** 151 of the 271 `moves/ground/` actor clips in the catalog are reached by no ground-grapple slot of
any of the 64 wrestlers. Most are sitting-up ground strikes, which other slot ranges serve. The rest are grapple
variants no moveset uses, for example the facing-up sleeper, triangle, surfboard, eastern stretch and neck wrench,
dragon sleeper, gangsta stretch and `rear-naked-choke-delay`. The full list is
`analysis.json.enumeration.unused_ground_actor_clips`.

**Head Pound's continuation.** Master 11591, slot 316, clips 15911/15912, catalog `assumed`. Its derived placement is
[0, 0, 0.99] / 0.1 (`likely`; rigid residual 3.2 cm; re-based step 5/7 cm; loop BVH core 0). With GG-D2 and GG-D3
it completes the Head Pound path that stops today.

## 4. Identity / timing audit and placement census

- Identity gaps: 0. Timing gaps: 0 (`clipGap` replica over every actor, receiver and continuation file of all 71
  masters).
- HANDOFF identity-gap cross-check: none of 14793, 14903, 15014, 15019, 15076, 15096, 15099, 15102, 15114, 15127,
  15247, 15257, 15286, 15292, 15295, 15311, 15334, 15338 or 17524 is a ground-grapple actor, receiver or
  continuation file.
- Placement census of the 80 playable receivers today:
  - openers: `likely` 4 (15910, 15976, 16134, 16423), `assumed` 45;
  - continuations: `likely` 2 (15978, 16136), `assumed` 29;
  - actor files have no placement (`missing`), which is correct for actors.

  `assumed` is the catalog's generic "target authored in the actor frame" [0, 0, 0] / 0. It is wrong for every
  ground pair measured here: the receivers are authored 0.55-1.40 m from the actor origin (§6).
- End codes: hold and pin openers end with codes 0/0 and an end turn of 0. The exception is the Cocky Pin receiver
  (code 38, 0.4° end turn, which its continuation loop repeats on every loop; GG-D10). Release receivers end lying
  (codes 32-40 -> state 49). Reversal actors (the defenders) end standing (code 2) and their receivers lie (code 20).

## 5. Method

1. **Approach classes.** Every opener starts from the same two poses: the last frame of the 12168 kneel and the
   receiver's posture loop. Kneel -> opener frame 0 differs by only 1-6 cm of pose after a yaw fit, and posture loop
   -> receiver frame 0 by 0-6 cm mean (§8). So the start transform is a property of the class. Yaw follows the
   receiver's body axis: 0 at the head of a face-up receiver, 180 at the head of a face-down receiver, and so on.
   Distance priors come from Package G's `likely` reviews:
   - head/face-up 1.00 m (Head Pound; corroborated by pin approach 1 at 0.96 and rollover approach 1 at 1.15);
   - head/face-down 1.10 m (Sitting Reverse Armbar; rollover 1.15);
   - feet/face-up 1.40 m (Groin Knee Drop; pin approach 3 at 1.42);
   - head/all-fours 1.10 m (Mahistrol 246);
   - feet/face-down 1.15 m (rollover approach 3 only; no ground move verifies it, so the class stays `hypothesis`);
   - the sitting and feet/all-fours classes have no review. They use the median window centre of their openers:
     head/sitting 0.55, feet/sitting 1.00, feet/all-fours 1.00.
2. **BVH windows** (`blender_tool.py scan`, mathutils `BVHTree.overlap`, 10 samples per pair):
   - Each candidate is the class yaw ±10°, lateral -0.2..0.2 m, and distance prior ±0.5 m, or 0.20-1.90 m when
     there is no prior. 9457 candidates over 59 pairs.
   - Triangle pairs are "core" (pelvis/abdomen/chest/neck/head against the same group on the other body) or
     "limb".
   - Contact-feasible distances are those whose contact fraction is at least 80% of the scan maximum. The window
     is the contact-feasible distances whose core overlap is within 10 pairs of their minimum.
   - The class prior is kept when it lies in the window; otherwise the nearest window distance is taken.
   - Status: `likely` only for a ground-verified class with the prior in the window and no severe flag, otherwise
     `hypothesis`. Reversals are always `hypothesis` (GG-D7).
3. **Calibration.** The rule run on the 10 Package G pairs that start from the 12168 kneel puts 7 of 10 verified
   distances in the window, including all 4 ground moves. The misses are pin approach 1 (an intended body press, 56
   core pairs) and the two rollover approach-1 entries (contact in only 5 of 10 samples). BVH metrics alone have no
   unique optimum at the verified placements, which is why the class prior decides and the window only confirms or
   moves it.

   | Package G pair | Verified | Window (m) | In window | BVH core/limb/contact at verified |
|---|---|---|---|---|
| Head Pound (15909/15910) | [0, 0, 1.00] / 0 | 0.50-1.20 | yes | 0/113/0.9 |
| Sitting Reverse Armbar (15975/15976) | [0, 0, 1.10] / 180 | 0.60-1.45 | yes | 9/98/0.9 |
| Groin Knee Drop (16422/16423) | [0, 0, 1.40] / 180 | 0.90-1.45 | yes | 0/80/0.8 |
| Mahistrol Cradle (246) (16133/16134) | [0, 0, 1.10] / 180 | 0.85-1.25 | yes | 9/78/1.0 |
| pin approach 1 entry (12256/12257) | [0, 0, 0.96] / 0 | 0.46-0.71 | no | 56/154/1.0 |
| pin approach 3 entry (12276/12277) | [0, 0, 1.42] / 180 | 0.92-1.42 | yes | 9/126/0.9 |
| rollover face-down approach 1 (12358/12359) | [0, 0, 1.15] / 180 | 0.65-1.05 | no | 0/22/0.5 |
| rollover face-down approach 3 (12362/12363) | [0, 0, 1.15] / 0 | 0.65-1.35 | yes | 0/68/1.0 |
| rollover face-up approach 1 (12366/12367) | [0, 0, 1.15] / 0 | 0.65-1.05 | no | 0/23/0.5 |
| rollover face-up approach 3 (12370/12371) | [0, 0, 1.15] / 180 | 0.65-1.35 | yes | 0/84/1.0 |

4. **Reversals.** The anchored body is the lying defender (the reversal's actor) and the kneeling attacker moves.
   The reversal placement is the inverse of the opener-equivalent placement: yaw' = -yaw, t' = -rot(t, -yaw).
5. **Continuations.** 29 of 31 continuation loops are authored in their opener's origin: the opener actor's last
   frame and the loop's frame 0 differ by 0.3-8.5 cm (mean). The exceptions are Camel Clutch 238, authored at the
   opener's end (123 cm), and Armbar 01 p2 (80 cm). Under the GG-D2 re-base, the receiver placement that keeps the receiver
   continuous is a closed-form rigid fit (yaw + horizontal translation) of the continuation receiver's frame 0 onto
   the opener receiver's last drawn pose. When re-using the opener placement keeps the receiver within 3 cm (mean),
   the opener placement is proposed instead. A second BVH scan (±0.1 m grid around the derived placement) audits
   each loop.
6. **Engine probe** (`engine_probe.test.ts`, read only). It plays the reviewed slots 236/238/240/246 through the
   real `StrikePreview`/`Mat` at yaw 0 and 90 and records state, file, position, yaw and joints on every update.
   It also records the real CPU certificate for all 23 wrestlers.

## 6. Opener and reversal placements

Placement = receiver root in the actor frame, `[x, 0, z] m / yaw°`. Reversal rows (R) give the kneeling attacker
(the reversal receiver) in the lying defender's frame. BVH values are mean triangle pairs per sample (core/limb)
and the contact fraction at the proposed placement. Start pelvis is the frame-0 pelvis distance. Footprint R is the
largest horizontal reach of either body from the anchored root during the move.

| Slots | Move (master) | Class | Receiver | Proposed placement | Status | Window (m) | Prior in window | BVH core/limb/contact | Start pelvis (cm) | Footprint R (m) | Flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 155, 236 | Armbar 01 (11500) | head/face_up | 15738 | [0.00, 0, 1.00] / 0 | likely | 0.50-1.50 | yes | 2/198/1.0 | 87 | 1.27 | - |
| 155 | Cocky Pin (16650) | head/face_up | 15840 | [0.00, 0, 0.85] / 0 | hypothesis | 0.50-0.85 | no | 0/32/1.0 | 73 | 1.16 | - |
| 156, 238 | Rear Naked Choke (11690) | head/face_down | 15986 | [0.00, 0, 1.10] / 180 | likely | 0.60-1.10 | yes | 8/96/0.9 | 96 | 1.34 | - |
| 156 | Crippler Crossface (16720) | head/face_down | 16006 | [0.00, 0, 1.10] / 180 | likely | 0.60-1.40 | yes | 5/89/0.9 | 97 | 1.49 | - |
| 157 | Sharpshooter (16770) | feet/face_up | 16351 | [0.00, 0, 1.40] / 180 | likely | 0.90-1.65 | yes | 1/208/0.9 | 147 | 1.73 | - |
| 157 | Texas Cloverleaf (16790) | feet/face_up | 16403 | [0.00, 0, 1.40] / 180 | likely | 0.90-1.80 | yes | 9/222/1.0 | 147 | 1.67 | - |
| 157 | Walls of Jericho (16800) | feet/face_up | 16429 | [0.00, 0, 1.40] / 180 | likely | 1.40-1.75 | yes | 1/152/0.9 | 150 | 1.70 | - |
| 158 | Release German Suplex (11920) | feet/face_down | 16501 | [0.00, 0, 1.30] / 0 | hypothesis | 0.65-1.50 | no | 21/112/0.6 | 135 | 3.45 | footprint radius 3.45 m >= rope half-width 2.30 m: crosses a rope line from any anchor position |
| 236 | Choke Hold (11520) | head/face_up | 15860 | [0.00, 0, 1.00] / 0 | likely | 0.50-1.20 | yes | 0/116/1.0 | 88 | 1.36 | - |
| 236 | Clutching Punch (11530) | head/face_up | 15890 | [0.00, 0, 1.00] / 0 | likely | 0.50-1.05 | yes | 0/97/1.0 | 86 | 1.28 | - |
| 236 | Eye Gouge (11560) | head/face_up | 15900 | [0.00, 0, 1.00] / 0 | likely | 0.50-1.15 | yes | 22/108/1.0 | 88 | 1.28 | - |
| 236 | Face Stretch (11570) | head/face_up | 15920 | [0.00, 0, 1.00] / 0 | likely | 0.50-1.00 | yes | 0/72/0.9 | 89 | 1.39 | - |
| 236 | Face Twist (11580) | head/face_up | 15922 | [0.00, 0, 1.00] / 0 | likely | 0.50-1.05 | yes | 0/46/0.8 | 90 | 1.33 | - |
| 236 | Head Pound (11590) | head/face_up | 15910 | [0.00, 0, 1.00] / 0 | likely (reviewed) | 0.50-1.20 | yes | 0/113/0.9 | 88 | 1.28 | - |
| 236 | Mounted Position Punching (11600) | head/face_up | 15870 | [0.00, 0, 1.00] / 0 | likely | 0.50-1.50 | yes | 4/89/0.9 | 84 | 1.30 | - |
| 237 | Upkick and get up (11720) R | head/face_up | 16038 | [0.00, 0, -0.80] / 0 | hypothesis | 0.50-0.80 | no | 0/54/0.8 | 69 | 1.57 | - |
| 238 | Camel Clutch (11670) | head/face_down | 15966 | [0.00, 0, 1.10] / 180 | likely | 0.60-1.45 | yes | 4/58/0.9 | 94 | 1.40 | - |
| 238 | Mahistrol Cradle (11680) | head/face_down | 15956 | [0.00, 0, 1.10] / 180 | likely | 0.60-1.10 | yes | 9/67/0.9 | 98 | 1.77 | - |
| 238 | Sitting Reverse Armbar (11710) | head/face_down | 15976 | [0.00, 0, 1.10] / 180 | likely (reviewed) | 0.60-1.45 | yes | 9/98/0.9 | 97 | 1.37 | - |
| 239 | Leg sweep takedown (11730) R | head/face_down | 16040 | [0.00, 0, 1.05] / 180 | hypothesis | 0.60-1.05 | no | 0/96/0.8 | 93 | 2.02 | - |
| 240 | Groin Knee Drop (11770) | feet/face_up | 16423 | [0.00, 0, 1.40] / 180 | likely (reviewed) | 0.90-1.45 | yes | 0/80/0.8 | 149 | 1.69 | - |
| 240 | Headbutt to Groin (11780) | feet/face_up | 16425 | [0.00, 0, 1.40] / 180 | likely | 0.90-1.40 | yes | 0/65/0.9 | 148 | 1.68 | - |
| 240 | Knee Smash (11790) | feet/face_up | 16427 | [0.00, 0, 1.35] / 180 | hypothesis | 0.90-1.35 | no | 0/60/0.8 | 142 | 1.80 | - |
| 240 | Leg Lock (11800) | feet/face_up | 16311 | [0.00, 0, 1.40] / 180 | likely | 0.90-1.70 | yes | 0/109/0.9 | 147 | 1.67 | - |
| 240 | Side Leg Lock (11820) | feet/face_up | 16291 | [0.00, 0, 1.40] / 180 | likely | 1.25-1.70 | yes | 6/137/0.8 | 146 | 1.65 | - |
| 240 | Single Leg Crab (11830) | feet/face_up | 16341 | [0.00, 0, 1.40] / 180 | likely | 0.90-1.70 | yes | 4/120/0.9 | 145 | 1.64 | - |
| 240 | Spinning Leg Crush (11840) | feet/face_up | 16391 | [0.00, 0, 1.40] / 180 | likely | 1.20-1.55 | yes | 1/118/0.8 | 149 | 1.69 | - |
| 240 | STF (11850) | feet/face_up | 16371 | [0.00, 0, 1.40] / 180 | likely | 0.90-1.70 | yes | 6/124/1.0 | 145 | 1.65 | - |
| 240 | Wishbone (11860) | feet/face_up | 16413 | [0.00, 0, 1.40] / 180 | likely | 0.90-1.60 | yes | 0/40/0.9 | 147 | 1.66 | - |
| 241 | Kick down (11950) R | feet/face_up | 16515 | [0.00, 0, 1.30] / 180 | hypothesis | 0.90-1.30 | no | 0/47/0.8 | 139 | 1.91 | - |
| 242 | Boston Crab (11870) | feet/face_down | 16451 | [0.00, 0, 1.15] / 0 | hypothesis | 0.65-1.65 | yes | 2/139/1.0 | 121 | 1.38 | - |
| 242 | Bow and Arrow Lock (11880) | feet/face_down | 16481 | [0.00, 0, 1.00] / 0 | hypothesis | 0.75-1.55 | no | 7/125/1.0 | 106 | 1.69 | - |
| 242 | Knee Stomp (11900) | feet/face_down | 16503 | [0.00, 0, 1.15] / 0 | hypothesis | 0.65-1.50 | yes | 0/81/0.9 | 123 | 1.42 | - |
| 242 | Mexican Surfboard Stretch (11910) | feet/face_down | 16491 | [0.00, 0, 1.15] / 0 | hypothesis | 0.65-1.65 | yes | 2/133/0.9 | 121 | 1.68 | - |
| 242 | Reverse Achilles Lock (11930) | feet/face_down | 16441 | [0.00, 0, 1.15] / 0 | hypothesis | 0.65-1.65 | yes | 0/150/1.0 | 123 | 1.43 | - |
| 242 | Single Crab (11940) | feet/face_down | 16461 | [0.00, 0, 1.15] / 0 | hypothesis | 0.65-1.65 | yes | 4/73/1.0 | 121 | 1.45 | - |
| 243 | Boston crab sit-up reversal (11960) R | feet/face_down | 16517 | [0.00, 0, -1.15] / 0 | hypothesis | 0.85-1.55 | yes | 8/140/1.0 | 121 | 2.16 | - |
| 244 | Neck Wrench (12010) | head/sitting | 16104 | [0.00, 0, 0.55] / 0 | hypothesis | 0.45-0.65 | yes | 25/155/1.0 | 47 | 1.00 | unavoidable core overlap (25 pairs mean; minimum 25 over the contact-feasible distances) |
| 244 | Sleeper Hold (12030) | head/sitting | 16054 | [0.00, 0, 0.80] / 0 | hypothesis | 0.80-0.80 | no | 13/54/0.8 | 73 | 1.12 | - |
| 244 | Surfboard Stretch (12040) | head/sitting | 16114 | [0.00, 0, 0.55] / 0 | hypothesis | 0.40-0.70 | yes | 1/138/1.0 | 47 | 1.00 | - |
| 245 | Sitting up grapple head, reversal (12080) R | head/sitting | 16164 | [0.00, 0, -0.55] / 0 | hypothesis | 0.35-0.60 | yes | 2/101/0.9 | 47 | 1.92 | - |
| 246 | Camel Clutch (12050) | head/all_fours | 16144 | [0.00, 0, 1.10] / 180 | likely | 0.60-1.40 | yes | 0/128/0.8 | 110 | 1.41 | - |
| 246 | Mahistrol Cradle (12060) | head/all_fours | 16134 | [0.00, 0, 1.10] / 180 | likely (reviewed) | 0.85-1.25 | yes | 9/78/1.0 | 105 | 1.77 | - |
| 246 | Rear Naked Choke (12070) | head/all_fours | 16154 | [0.00, 0, 1.40] / 180 | hypothesis | 0.60-1.45 | no | 37/159/0.8 | 136 | 1.64 | unavoidable core overlap (37 pairs mean; minimum 33 over the contact-feasible distances) |
| 247 | Sitting down grapple head, reversal leg takedown (12090) R | head/all_fours | 16166 | [0.00, 0, 1.00] / 180 | hypothesis | 0.60-1.00 | no | 4/76/0.8 | 100 | 1.74 | - |
| 248 | Elbow crush (16160) | feet/sitting | 17315 | [0.00, 0, 1.00] / 180 | hypothesis | 0.70-1.30 | yes | 2/92/1.0 | 102 | 1.33 | - |
| 249 | Kick back (16170) R | feet/sitting | 17317 | [0.00, 0, 1.00] / 180 | hypothesis | 0.90-1.05 | yes | 6/90/0.8 | 105 | 1.82 | - |
| 250 | Knee stomp (16180) | feet/all_fours | 17319 | [0.00, 0, 1.00] / 0 | hypothesis | 0.80-1.40 | yes | 0/38/0.7 | 100 | 1.32 | - |
| 251 | Kick back (16190) R | feet/all_fours | 17321 | [0.00, 0, -0.55] / 0 | hypothesis | 0.20-0.55 | no | 0/91/0.8 | 55 | 2.02 | - |

Sheets: [02](ground-grapples-packet/screenshots/02_openers_head_face_up.jpg),
[03](ground-grapples-packet/screenshots/03_openers_head_face_down_all_fours.jpg),
[04](ground-grapples-packet/screenshots/04_openers_feet_face_up.jpg),
[05](ground-grapples-packet/screenshots/05_openers_feet_face_down_sitting_all_fours.jpg),
[06](ground-grapples-packet/screenshots/06_reversals.jpg).

Visual spot checks of contested distances, rendered separately at alternative distances:
- Sleeper Hold: 0.55 m pushes the actor's legs into the receiver's torso; the proposed 0.80 m is clean.
- Neck Wrench: 0.80 m looked cleaner than the proposed 0.55 m (a `hypothesis` at the class median). Review at
  0.80 (GG-D7 review list).
- Eye Gouge: 1.00 and 1.30 m are both plausible; 1.00 is the class prior and in the window.
- Rear Naked Choke 246: 1.10 and 1.50 m both drape the actor over the receiver; the overlap is intended contact.
- Cocky Pin: 0.85 and 1.00 m both put the foot on the chest. The window ends at 0.85 because at 1.00 the foot
  touches in only 4 of 10 samples.

## 7. Continuations

Current-engine jump: the step at the 85/86 -> 68/69 or 72/73 hand-off as the engine plays it today, i.e. the actor
drawn at its accumulated root travel and the receiver aligned to it. Re-based step: the same hand-off with GG-D2 and
the proposed placement.

| Continuation (slot) | Parent | Receiver | Proposed placement (source) | Status | Current-engine jump actor/receiver (cm) | Re-based step actor/receiver (cm) | Rigid residual (cm) | Loop BVH core/limb/contact | Flags |
|---|---|---|---|---|---|---|---|---|---|
| 11501 (321) | Armbar 01 (11500) | 15740 | [0.21, 0, 0.25] / -2.5 (derived) | hypothesis | 30/25 | 18/24 | 6.5 | 24/257/1.0 | - |
| 16651 (308) | Cocky Pin (16650) | 15842 | [0.00, 0, 0.85] / 0 (opener) | hypothesis | 59/57 | 3/0 | 0.0 | 0/15/1.0 | - |
| 11691 (317) | Rear Naked Choke (11690) | 15988 | [0.00, 0, 1.10] / 180 (opener) | likely | 105/102 | 12/1 | 0.7 | 56/390/1.0 | - |
| 16721 (322) | Crippler Crossface (16720) | 16008 | [0.00, 0, 1.10] / 180 (opener) | likely | 120/117 | 7/7 | 1.9 | 1/76/1.0 | - |
| 16771 (323) | Sharpshooter (16770) | 16353 | [0.00, 0, 1.40] / 180 (opener) | likely | 186/185 | 2/2 | 0.7 | 2/391/1.0 | - |
| 16791 (315) | Texas Cloverleaf (16790) | 16405 | [0.00, 0, 1.40] / 180 (opener) | likely | 190/189 | 2/2 | 1.0 | 22/293/1.0 | - |
| 16801 (309) | Walls of Jericho (16800) | 16431 | [0.00, 0, 1.40] / 180 (opener) | likely | 154/153 | 1/0 | 0.1 | 10/254/1.0 | - |
| 11521 (316) | Choke Hold (11520) | 15862 | [0.00, 0, 1.00] / 0 (opener) | likely | 112/106 | 9/4 | 1.4 | 0/130/1.0 | - |
| 11531 (321) | Clutching Punch (11530) | 15892 | [0.00, 0, 1.00] / 0 (opener) | likely | 125/122 | 9/5 | 1.9 | 0/182/1.0 | - |
| 11561 (322) | Eye Gouge (11560) | 15902 | [-0.01, 0, 1.02] / -0.4 (derived) | hypothesis | 53/55 | 2/9 | 3.1 | 75/229/1.0 | unavoidable core overlap (75 pairs mean) |
| 11591 (316) | Head Pound (11590) | 15912 | [0.00, 0, 0.99] / 0.1 (derived) | likely | 118/117 | 5/7 | 3.2 | 0/147/1.0 | - |
| 11601 (317) | Mounted Position Punching (11600) | 15872 | [0.00, 0, 1.00] / 0 (opener) | likely | 118/113 | 14/3 | 1.4 | 17/165/1.0 | - |
| 11671 (329) | Camel Clutch (11670) | 15968 | [0.00, 0, -0.16] / 179.5 (derived) | likely | 4/7 | 6/6 | 2.3 | 22/104/1.0 | - |
| 11681 (323) | Mahistrol Cradle (11680) | 15958 | [0.00, 0, 1.10] / 180 (opener) | likely | 196/198 | 3/5 | 1.5 | 36/114/1.0 | - |
| 11711 (319) | Sitting Reverse Armbar (11710) | 15978 | [0.00, 0, 1.10] / 180 (opener) | likely (reviewed) | 81/81 | 6/2 | 1.3 | 36/306/1.0 | - |
| 11801 (324) | Leg Lock (11800) | 16313 | [0.00, 0, 1.40] / 180 (opener) | likely | 175/177 | 2/5 | 1.7 | 0/362/1.0 | - |
| 11821 (318) | Side Leg Lock (11820) | 16293 | [0.00, 0, 1.39] / -179.6 (derived) | likely | 118/121 | 5/11 | 3.6 | 20/284/1.0 | - |
| 11831 (318) | Single Leg Crab (11830) | 16343 | [-0.01, 0, 1.44] / 179.4 (derived) | likely | 139/139 | 9/10 | 1.9 | 42/224/1.0 | - |
| 11851 (332) | STF (11850) | 16373 | [0.00, 0, 1.40] / 180 (opener) | likely | 156/145 | 14/2 | 0.8 | 60/199/1.0 | - |
| 11861 (320) | Wishbone (11860) | 16415 | [0.00, 0, 1.40] / 180 (opener) | likely | 104/104 | 1/1 | 0.3 | 0/60/1.0 | - |
| 11871 (323) | Boston Crab (11870) | 16453 | [0.00, 0, 1.15] / 0 (opener) | hypothesis | 122/120 | 5/3 | 0.8 | 32/165/1.0 | - |
| 11881 (325) | Bow and Arrow Lock (11880) | 16483 | [-0.03, 0, 1.01] / 0.2 (derived) | hypothesis | 189/189 | 5/26 | 6.7 | 7/133/1.0 | - |
| 11911 (318) | Mexican Surfboard Stretch (11910) | 16493 | [0.01, 0, 1.19] / 0.4 (derived) | hypothesis | 77/79 | 11/8 | 4.0 | 0/29/0.4 | loop contact in fewer than half the samples |
| 11931 (321) | Reverse Achilles Lock (11930) | 16443 | [0.00, 0, 1.15] / 0 (opener) | hypothesis | 89/88 | 8/4 | 1.8 | 46/261/1.0 | - |
| 11941 (320) | Single Crab (11940) | 16463 | [0.00, 0, 1.15] / 0 (opener) | hypothesis | 120/120 | 3/2 | 1.2 | 56/174/1.0 | - |
| 12011 (320) | Neck Wrench (12010) | 16106 | [0.00, 0, 0.55] / 0 (opener) | hypothesis | 19/20 | 3/5 | 1.5 | 81/246/1.0 | unavoidable core overlap (81 pairs mean) |
| 12031 (321) | Sleeper Hold (12030) | 16056 | [0.00, 0, 0.80] / 0 (opener) | hypothesis | 27/30 | 4/4 | 1.5 | 66/195/1.0 | - |
| 12041 (326) | Surfboard Stretch (12040) | 16116 | [0.00, 0, 0.57] / 1.1 (derived) | hypothesis | 8/12 | 6/10 | 2.6 | 4/155/1.0 | - |
| 12051 (319) | Camel Clutch (12050) | 16146 | [0.00, 0, 1.10] / 180 (opener) | likely | 122/121 | 4/3 | 1.1 | 0/324/1.0 | - |
| 12061 (322) | Mahistrol Cradle (12060) | 16136 | [0.00, 0, 1.10] / 180 (opener) | likely (reviewed) | 196/196 | 2/3 | 1.2 | 31/108/1.0 | - |
| 12071 (327) | Rear Naked Choke (12070) | 16156 | [0.00, 0, 1.40] / 180 (opener) | hypothesis | 131/134 | 3/5 | 1.1 | 117/318/1.0 | - |

Sheets: [07](ground-grapples-packet/screenshots/07_continuations_a.jpg) and
[08](ground-grapples-packet/screenshots/08_continuations_b.jpg). Each row shows the opener end, continuation frame 0
re-based, mid-loop, and the current engine's frame 0 against a grey ghost of the opener end.

- With the re-base, actors step 1-18 cm and receivers 0-11 cm (max joint) for 29 of 31 continuations. The
  exceptions are Armbar 01 (24 cm) and Bow and Arrow (26 cm), whose rigid residuals are 6.5 and 6.7 cm, so both are
  `hypothesis`.
- Armbar 01 p2 needs [0.21, 0, 0.25] / -2.5 (residual 6.5 cm, `hypothesis`). Re-using the opener placement would
  misplace its receiver by 78 cm.
- Camel Clutch 238 p2 is authored at the opener's end and needs [0, 0, -0.16] / 179.5. It is continuous with or
  without the re-base (4/7 cm today).
- Sitting Reverse Armbar p2: the derived placement [-0.02, 0, 1.11] / -179.9 reproduces the reviewed
  [0, 0, 1.10] / 180, which stays unchanged.
- Mahistrol Cradle 246 p2: the derived placement is [-0.01, 0, 1.09] / -179.7. The reviewed 1.30 was chosen on the
  loop alone. It leaves a ~20 cm receiver step under the re-base and has more torso overlap (49 vs 31 core pairs).
  GG-D4 proposes 1.10.
- Loop closure (last frame -> frame 0) is 0-5.3 cm for every loop. Loop end turns are 0, except the Cocky Pin
  receiver's 0.4°.

## 8. Entry seams and end poses

Entry seams by class (anchored posture loop -> anchored body's frame 0; 12168 last frame -> kneeling body's frame 0
after yaw fit; frame-0 pelvis distance; the at-head rule says the kneeling body's pelvis is on the receiver's head
side for head classes):

| Class | Moves | Anchored posture seam mean/max (cm) | Kneel->opener f0 pose (cm, after yaw fit) | Start pelvis distance (cm) | At-head rule consistent |
|---|---|---|---|---|---|
| feet/all_fours | 1 | 1-1 / 2 | 3-3 | 100-100 | 1/1 |
| feet/all_fours R | 1 | 2-2 / 4 | 3-3 | 55-55 | 1/1 |
| feet/face_down | 7 | 5-5 / 11 | 2-6 | 106-135 | 7/7 |
| feet/face_down R | 1 | 5-5 / 11 | 2-2 | 121-121 | 1/1 |
| feet/face_up | 12 | 3-3 / 11 | 1-4 | 142-150 | 12/12 |
| feet/face_up R | 1 | 3-3 / 11 | 4-4 | 139-139 | 1/1 |
| feet/sitting | 1 | 2-2 / 2 | 5-5 | 102-102 | 1/1 |
| feet/sitting R | 1 | 1-1 / 4 | 3-3 | 105-105 | 1/1 |
| head/all_fours | 3 | 0-1 / 3 | 1-3 | 105-136 | 3/3 |
| head/all_fours R | 1 | 1-1 / 2 | 1-1 | 100-100 | 1/1 |
| head/face_down | 5 | 5-5 / 13 | 2-3 | 94-98 | 5/5 |
| head/face_down R | 1 | 6-6 / 14 | 2-2 | 93-93 | 1/1 |
| head/face_up | 9 | 3-4 / 12 | 1-3 | 73-90 | 9/9 |
| head/face_up R | 1 | 3-3 / 13 | 2-2 | 69-69 | 1/1 |
| head/sitting | 3 | 0-1 / 2 | 1-4 | 47-73 | 3/3 |
| head/sitting R | 1 | 2-2 / 3 | 2-2 | 47-47 | 1/1 |

- The anchored body steps 3-6 cm mean (11-14 cm max joint) at move start. The probe measures the same 6.9-12.3 cm.
- The kneeling body's pose is continuous (1-6 cm). Only its position snaps (GG-D8).
- End poses:
  - Hold/pin openers end in the pose their continuation starts from (0.3-8.5 cm, §5 item 5).
  - Release openers end with the actor near stance: 1-2 cm for Groin Knee Drop, Headbutt to Groin, Knee Smash,
    Spinning Leg Crush and both knee stomps, 10 cm for Face Stretch/Twist and 28 cm for Elbow crush. Release German
    Suplex's actor ends lying (code 20). Release receivers end 5-30 cm (after yaw) from the nearest lying loop,
    which the 48/49 transition absorbs as today for Groin Knee Drop: 1.8 / 7.6 cm in the probe.
  - Reversal receivers end 3 cm from the face-up loop.

## 9. Engine probe: what the reviewed paths do today

| Case | Transition (update) | States/files | Max joint step actor/receiver (cm) |
|---|---|---|---|
| slot 236 (steve-austin) | 11 | 70:12168 71:12520 -> 85:15909 86:15910 | 25.9/12.3 |
| slot 236 (steve-austin) | end | Missing hold continuation | - |
| slot 238 (the-rock) | 11 | 70:12168 71:12521 -> 85:15975 86:15976 | 117.3/12.2 |
| slot 238 (the-rock) | 64 | 85:15975 86:15976 -> 72:15977 73:15978 | 83.8/79.3 |
| slot 238 (the-rock) | 97 | 72:15977 73:15978 -> 48:12519 49:12521 | 124.2/74.9 |
| slot 240 (the-rock) | 11 | 70:12168 71:12520 -> 85:16422 86:16423 | 111.1/8.3 |
| slot 240 (the-rock) | 98 | 85:16422 86:16423 -> 48:12519 49:12893 | 1.8/7.6 |
| slot 246 (the-rock) | 11 | 70:12168 71:12227 -> 85:16133 86:16134 | 119.3/6.9 |
| slot 246 (the-rock) | 69 | 85:16133 86:16134 -> 68:16135 69:16136 | 198.5/214.7 |
| slot 246 (the-rock) | 70 | 68:16135 69:16136 -> 68:12282 69:12283 | 157.8/206.2 |
| slot 246 (the-rock) | 115 | 68:12282 69:12283 -> 48:12519 49:12520 | 9.8/10.9 |

- Move start: the actor snaps 25.9-119.3 cm and the anchored receiver steps 6.9-12.3 cm. The snap depends on where
  the 12168 kneel played. At yaw 90 the snap is 79.8-107.9 cm, so it is not an artefact of the yaw-0 fixture.
- 238 -> 72/73 at update 64: 83.8 / 79.3 cm. Model: 80.9 / 80.9 cm, the opener actor's root travel of
  (-0.19, 0.77) m.
- 72/73 -> 48/49 at update 97: 124.2 / 74.9 cm. The loop clip's pelvis is far from its root and the release
  restarts the stance/lying clips at the body root with no pelvis re-base (GG-D3).
- 246 -> 68/69 at update 69: 198.5 / 214.7 cm. Model: 195.8 / 195.5 cm with the derived 1.10; the extra ~19 cm on
  the receiver is the catalog's 1.30. The receiver lands past the rope line, `touchesRingRopes` fires, and the pin
  releases at update 70 into 12282/12283 (157.8 / 206.2 cm).
- 236 Head Pound stops at "Missing hold continuation" (unreviewed continuation 15912).
- 240 Groin Knee Drop (release) is clean at its end (1.8 / 7.6 cm).

## 10. Clearance and flags

- Ropes are at ±2.30 m (`nm-ring-geometry.csv`). Footprint radii from the anchored root:
  - 1.00-1.80 m for openers;
  - 1.57-2.16 m for reversals (the defender rolls away);
  - 1.06-1.77 m for continuations.

  `analysis.json` gives `anchor_max_offset_from_centre_m = 2.30 - R` for every move. This is conservative because
  R is the reach in any direction. For example, Boston crab sit-up reversal would fit with certainty only if the
  anchor were within 0.14 m of the centre line on both axes.
- Release German Suplex throws the receiver 3.45 m and crosses a rope line from any anchor position (GG-D9).
- Severe/unavoidable overlap flags: see §1 item 7. They are kept as `hypothesis`, except that Eye Gouge's opener is
  `likely` while its continuation is a `hypothesis` with the flag.

## 11. CPU certificate now and after

| Wrestler | CPU certificate now (engine = replica) | CPU certificate if every proposed `likely` is adopted | Human-selectable after |
|---|---|---|---|
| aki-man | [238, 240] | [236, 238, 240, 246] | [236, 238, 240, 246] |
| al-snow | - | [236, 238, 246] | [236, 238, 246] |
| albert | [238, 240] | [236, 238, 240, 246] | [236, 238, 240, 246] |
| andre-the-giant | - | [236, 238, 240, 246] | [236, 238, 240, 246] |
| big-boss-man | [238, 240] | [236, 238, 240, 246] | [236, 238, 240, 246] |
| bradshaw | [238] | [238, 240, 246] | [238, 240, 246] |
| british-bulldog | [238] | [236, 238, 246] | [236, 238, 246] |
| buh-buh-ray-dudley | [238, 240] | [236, 238, 240, 246] | [236, 238, 240, 246] |
| bull-buchanan | [238] | [238, 246] | [238, 246] |
| cactus-jack | - | [236, 238, 240, 246] | [236, 238, 240, 246] |
| chris-benoit | - | [238, 240, 246] | [156, 157, 236, 238, 240, 246] |
| chris-jericho | - | [238, 246] | [157, 236, 238, 246] |
| christian | [240] | [236, 238, 240, 246] | [236, 238, 240, 246] |
| chyna | [238, 240] | [236, 238, 240, 246] | [236, 238, 240, 246] |
| crash | - | [236, 238] | [236, 238] |
| d-lo-brown | [238] | [236, 238, 240, 246] | [236, 238, 240, 246] |
| d-von-dudley | [238] | [236, 238, 240, 246] | [236, 238, 240, 246] |
| dean-malenko | - | [236, 238, 240] | [157, 236, 238, 240] |
| eddie-guerrero | - | [236, 238, 246] | [236, 238, 246] |
| edge | - | [236, 238, 240, 246] | [236, 238, 240, 246] |
| essa-rios | [246] | [236, 238, 240, 246] | [236, 238, 240, 246] |
| faarooq | [238] | [236, 238, 240, 246] | [236, 238, 240, 246] |
| steve-austin | [238, 240] | [236, 238, 240, 246] | [236, 238, 240, 246] |

"After" assumes `groundGrappleClips` accepts every proposed `likely` pair (GG-D5) with the existing special-slot and
continuation rules. Chris Benoit and Chris Jericho stay without 236 for the CPU because their Special! 155 (Armbar 01,
Cocky Pin) is not `likely`. GG-D6 keeps the CPU on the current set until M10-08 is re-baselined.

## 12. Screenshots

| Sheet | Content |
|---|---|
| [01_calibration_package_g.jpg](ground-grapples-packet/screenshots/01_calibration_package_g.jpg) | The 10 Package G pairs at their verified placements, with the window verdict |
| [02_openers_head_face_up.jpg](ground-grapples-packet/screenshots/02_openers_head_face_up.jpg) | 9 head/face-up openers at the proposed placement |
| [03_openers_head_face_down_all_fours.jpg](ground-grapples-packet/screenshots/03_openers_head_face_down_all_fours.jpg) | 8 head/face-down and head/all-fours openers |
| [04_openers_feet_face_up.jpg](ground-grapples-packet/screenshots/04_openers_feet_face_up.jpg) | 12 feet/face-up openers |
| [05_openers_feet_face_down_sitting_all_fours.jpg](ground-grapples-packet/screenshots/05_openers_feet_face_down_sitting_all_fours.jpg) | 12 feet/face-down, sitting and feet/all-fours openers |
| [06_reversals.jpg](ground-grapples-packet/screenshots/06_reversals.jpg) | The 8 universal ground reversals |
| [07_continuations_a.jpg](ground-grapples-packet/screenshots/07_continuations_a.jpg), [08_continuations_b.jpg](ground-grapples-packet/screenshots/08_continuations_b.jpg) | 31 continuations: opener end, re-based frame 0, mid-loop, current-engine jump |

Each opener row shows 4 evenly spaced samples (frame 0 to the last drawn frame). Blue is the actor clip, orange the
receiver clip, grey the opener end. Workbench, orthographic, oblique view.

## 13. Reproduction and verification

`scripts/run_all.sh` runs these stages:
1. `enumerate.py`
2. the Vitest engine probe
3. `measure.py prefit`
4. Blender `scan`
5. `measure.py final`
6. Blender continuation `scan`
7. `measure.py finish`
8. `tiles.py`
9. Blender `render` (8 sheets, 360 tiles)
10. `build_sheet.py`
11. `build_outputs.py`

Intermediate files live in a temp dir that is removed on success, and `__pycache__` directories are removed on exit.
The script refuses to run without `node_modules`.

Verification on this machine: two consecutive runs both exited 0. `sha256sum analysis.json screenshots/*.jpg` was
identical across the runs, and `git status` showed only this packet directory.

| File | sha256 |
|---|---|
| `analysis.json` | `482703c5b56d7b13a2d2c546db780afc237b7fa36f0c36722be3d9eebf443ee8` |
| `screenshots/01_calibration_package_g.jpg` | `02e2f9c0d848443ef3397fa30ee3af4a822757b2aea196a27fdb9e75145f6bdd` |
| `screenshots/02_openers_head_face_up.jpg` | `4a49ef9bcd45428b8d3024674b57d9ba5ba4fd7e776befc9aa8192662d12ab75` |
| `screenshots/03_openers_head_face_down_all_fours.jpg` | `62f2eb7bc454ac8af8aad3a8098478705162f7d61a76d4cdc9d7f7c2338a5c69` |
| `screenshots/04_openers_feet_face_up.jpg` | `a0a3aed93891c9b9c188b47f756bb7b959d804d77f33ac96314ed492b0adbc07` |
| `screenshots/05_openers_feet_face_down_sitting_all_fours.jpg` | `d6ec3048f35fe162dde7d6e97d94b21f3deb4da0b947d3191a47ede8a908a227` |
| `screenshots/06_reversals.jpg` | `1a1ce1cb3ece1fcbe0df14d5f850bfeef1ae305534a106096c610168f0d1df71` |
| `screenshots/07_continuations_a.jpg` | `70170b0dc853ae96cbf955140741b921424be32d6f34546cb10f5ff809e628ab` |
| `screenshots/08_continuations_b.jpg` | `a7594faeef28b17415ec11b7cb591ec4d45d7ae53befe4a0252001c440da9958` |

## 14. Limitations and open questions

- BVH overlap counts triangle pairs on the low-poly reference meshes. They rank candidates within a move but are not
  a physical penetration depth. Statuses lean on the reviewed class priors, and a `hypothesis` needs an in-game
  look.
- The feet/face-down class has no reviewed ground move. Its 1.15 m comes from the rollover approach and is in the
  window of all its openers, but it stays `hypothesis` until one move is reviewed (GG-D1).
- Sitting and all-fours feet classes rest on 1-3 openers each.
- The probe covers only the reviewed slots. Paths behind the line-318 gate (all `assumed` receivers) cannot run in
  the engine until data changes.
- Re-base steps of 9-18 cm (Armbar 01, Mounted Position Punching, STF, Rear Naked Choke 156) are authored pose
  differences between the opener's last frame and the loop's frame 0. Placement cannot remove them.
