# Missing 1v1 dives: rope, apron, ringside & springboard flying attacks (`265–269`, `272–275`, `278`) — evidence packet

**Status: evidence for [MISSING-1V1-DIVES-SPEC](../combat/MISSING-1V1-DIVES-SPEC.md) (`MD-D1`…`MD-D11`, awaiting approval), 2026-12-19.** Base `main` at `cb5da70c`.

Tools:

- headless Blender 5.0.1 (`--factory-startup`, nothing saved, no MCP socket);
- a read-only Vitest engine probe (`scripts/engine.probe.ts`, `scripts/vitest.probe.config.mts`) reading HEAD data adapters (`combatCatalog`, `clipDefinition`, `clipGap`, `DIVE_OUTCOMES`, `strikeClipFiles`, `ringGeometry`, `movementData`).

No file in `src/`, `data/`, `tests/`, `assets/`, or `dist/` was edited. Every number below is stored in [`analysis.json`](missing-1v1-dives-packet/analysis.json) and regenerated cleanly from the repository root by:

```sh
bash docs/animations/missing-1v1-dives-packet/scripts/run_all.sh
```

A full run completes in roughly one minute (`JOBS=4`), produces `analysis.json` and all eight multi-angle skinned-mesh contact sheets (`206` tiles across `35` rows), and enforces `10/10` automated checks (`analysis.json → checks`). `analysis.json → proposed_data` carries the exact Phase B tables with **zero `raw` fields**.

Tags: **[Data]** read from a source table, catalog, or GLB; **[Measured]** computed from the GLB joint/mesh geometry or Blender BVH; **[Inferred]** deduced from data and measurements; **[Unverified]** not traced in source disassembly; **VPG** current HEAD TypeScript behavior.

Conventions: simulation metres (`1 m = 100` engine units), `+Y` up, clips face `+Z`, engine yaw uses `rotate()` in `src/game/combat/geometry.ts` (`x' = x cos + z sin`, `z' = −x sin + z cos`). All replicas run on ring side `0` (`+Z` outward; ropes at `z = 2.30 m`, canvas/skirt edge at `z = 2.80 m`, apron track at `z = 2.65 m` clamped `±1.78 m`, barricade reference at `z = 5.30 m`, mat `y = 0.90 m`, floor `y = 0.00 m`). Because the ring is four-way symmetric, every measurement holds on all four sides.

---

## 1. Findings in brief

1. **100% solo inventory — zero paired moves, zero `endsInPin`, zero open flights (`t12 = 255`).** The 10 in-scope slots (`265–269`, `272–275`, `278`) span **31 records** (**29** attacks + **2** non-attacking `267` diving taunts) and **42 played move clips** across states **`113`, `114`, `115`, `118`, `119`, `120`** [Data]. Every single played move clip already resolves at HEAD with **`clipGap === null`** and **`timingSource: "move-csv"`** [Data].
2. **All `11` `assumed` placements in `moves/ringside/flying-attacks/` are diver step-2 clips, not paired receivers.** Records `1639–1649` (`265/266`, state `113`) store the diver's own airborne/landing second half in `receiverFile` (`16785, 16787, 16789, 16791, 16793, 16795, 16797, 16799, 16801, 16803, 16805`), continuing `actorFile[-1]` at **`0.0–13.8 cm`** pose continuity (`0.0 cm` exact on `1640` and `1645`) [Measured]. None of the 31 records is paired; `animations.json` requires **0 placement edits** and `proposed_data` carries **zero `raw` fields** (`MD-D9`).
3. **Zero additions to `DIVE_OUTCOMES` and `+0` startup preload.** Unlike the 19 open-flight turnbuckle lying-target records in `dives-and-pins-packet`, every record here has a closed flight window (`t12 = 0` or `21–200`, never `255`) and finishes cleanly in its own `endCode` (`1`, `2`, `13`, `20`, or `21`). `DIVE_OUTCOMES` needs **0 new rows** (`MD-D8`). All 6 dive reaction clips (`12105–12108`, `12626`, `12627`) are already in `sharedFiles` (`914` Singles / `537` Match Dev startup files); staging move clips on-demand via `Turnbuckle.resource()` keeps startup preload at **`+0`** (`MD-D10`).
4. **Three distinct flight/motion models are required (`MD-D3`).** Applying `Turnbuckle`'s current `121–123` model (`Model D`: root motion off + code travel + height curve) blindly to every state breaks `113`, `114`, `118`, and `119`:
   - **State `113` (`265/266/267`):** `t11 = t12 = 0` (zero flight window). Pure root motion (**Model R**) with 2-clip chaining (`same-origin` for `1639, 1640, 1643, 1645`; `rebased` for `1641, 1642, 1644, 1646, 1647, 1648, 1649`) connects all 11 attacks at `0.40–3.45 m` outside the ropes [Measured].
   - **States `114`, `118`, `119` (`268`, `272`, `273–275`):** clips carry `42–298 cm` of authored root travel (and `-0.90 m` floor drops on `114`/`118`). Model D without `clipDrop` drops divers **`93–111 cm` under the floor**, and even with `clipDrop` leaves **`42–299 cm`** end-of-clip pelvis jumps and `-1.10 m` barricade overshoots [Measured]. Pure Model R lets `118` (`1666–1668`) sink **`57–89 cm`** through the ring apron skirt. **Model A** (root motion on + flight-window correction `c` along travel heading, clamped to each record's safe band, plus generalized `clipDrop`) eliminates both floor/platform sink (`0.0–2.9 cm` on `118`) and barricade overshoot, connecting all 15 attacks (`0.40–3.40 m` outside / `0.30–3.20 m` in-ring) [Measured].
   - **States `115`, `120` (`269`, `278`):** in-place springboards (`1656`/`1678` share sample-identical `16812 ≡ 16880` with only `3.0 cm` clip travel; `1677` has `41.2 cm`). **Model D** (existing `Turnbuckle` closed-flight code travel, `reversed` inward `±20°` clamp — `strikes.ts:184` already lists `269` and `278`) carries them cleanly across the mat (`0.30–1.90 m` / `0.30–2.55 m` / `0.30–2.05 m`) [Measured].
5. **Rope-plant launch offsets fix `114` and `119` (`MD-D4`).** Launching `114` (`268`) from stance rope-wall contact (`0.50 m` from the ropes) jams the diver's hands/torso through the ropes on frame 0 and lands `1652`/`1654` at/past the `5.30 m` barricade. Placing the root where the clip's opening top-rope hand plant lands (`0.93–1.12 m` inside the ropes for `114`; `0.20–0.27 m` outside for `119`, vs the `0.35 m` apron track) aligns hands and feet to the B2 ropes cleanly (`s4_114_rope_dive.png`, `s7_119_apron_standing.png`) [Measured].
6. **Pelvis rebase + `12157` kneel-rise close every landing seam (`MD-D7`, `MD-D8`).** Rebasing the pelvis at dive exit cuts `1.0–40.0 cm` end jumps (and `116.7–129.0 cm` on integrated `117`!) to **`0.9–6.0 cm`** on `30/31` records (`10.1 cm` on `1643` upright `endCode 13`), provided the `8` records ending in `endCode 2` (`1639, 1651, 1669, 1670, 1672, 1674, 1675, 1676`) enter `48` through `prepareKneelRise` (`12157`, `2.4–6.0 cm`) rather than popping `37.2–40.0 cm` into upright `12519` [Measured].
7. **`268` fallback engine clips (`12103`/`12104`) and apron running (`locomotion.ts:515`).** When slot `268` is empty (`13/23` playable Singles), `nm-slot-map.csv` cites `12103`/`12104`: `12103` (`walk-forward`) backs away `0.51 m` and ends crouched; `12104` (`unnamed-12104.glb`, `clipGap: "identity"`, `61` samples) steps onto the ropes and looks out (`1.4 cm` to stance) [Measured]. On the apron, `locomotion.ts:515` explicitly refuses `startRun` (`LOCATION.APRON`), which blocks `272` (`118`) until apron running is enabled (`MD-D5`) [Data].

---

## 2. Inventory [Data]

### 2.1 Slots (`analysis.json → facts.slots`)

| Slot | State | Category | 64 Ref. | 23 Playable | Playable records & wrestlers |
| --- | --- | --- | --- | --- | --- |
| `265` | `113` | Running diving attack (pre-rebound) | `59/64` | `22/23` | `1639` (21 wrestlers), `1644` (Essa Rios) |
| `266` | `113` | Running diving attack (post-rebound) | `59/64` | `22/23` | `1639` (12), `1646` (4: Benoit, Jericho, Crash, D'Lo), `1641` (2: Christian, Edge), `1642` (2: D-Von, Eddie), `1640` (Essa Rios), `1644` (Al Snow) |
| `267` | `113` | Diving taunt (rebounded, non-corner) | `9/64` | `1/23` | `1650` (Essa Rios) |
| `268` | `114` | Flying attack to outside (standing at ropes) | `31/64` | `10/23` | `1653` (10: Al Snow, Benoit, Jericho, Christian, D'Lo, D-Von, Malenko, Eddie, Edge, Essa Rios) |
| `269` | `115` | Rope inside attack (springboard, lying target) | `4/64` | `2/23` | `1656` (2: Jericho, Essa Rios) |
| `272` | `118` | Running flying attack from apron | `28/64` | `13/23` | `1666` (6: Benoit, Jericho, Christian, D-Von, Malenko, Eddie), `1665` (5: AKI Man, Cactus Jack, D'Lo, Edge, Austin), `1667` (2: Crash, Essa Rios) |
| `273` | `119` | Apron → ring flying attack (standing target) | `13/64` | `6/23` | `1670` (5: Jericho, Christian, Eddie, Edge, Essa Rios), `1671` (Al Snow) |
| `274` | `119` | Apron → ring flying attack (lying target) | `13/64` | `6/23` | `1675` (3: Jericho, Eddie, Essa Rios), `1676` (3: Al Snow, Christian, Edge) |
| `275` | `119` | Apron → ring flying attack (Special!, standing) | `6/64` | `2/23` | `1670` (Al Snow), `1672` (Essa Rios) |
| `278` | `120` | Rebound flying attack (in-ring springboard) | `16/64` | `6/23` | `1677` (5: Christian, Crash, Eddie, Edge, Essa Rios), `1678` (Jericho) |

Only `1` of `23` playable Singles wrestlers (`andre-the-giant`) leaves `265/266` empty. Note that `1673` belongs to tag-only slot `281` (Doomsday Device) and is excluded.

### 2.2 All 31 records and 42 played clips (`analysis.json → facts.records`, `measure.records`)

All 31 records have `endsInPin = false`, `reactionClass = 0`, `specialReactionIndex = 0`, `linkSlot = 0`, `clipGap = null`, and `timingSource = "move-csv"`. Flags: `0x2000` works on giant (all 31); `0x100` (`1639, 1643, 1665–1668, 1677`); `0x40` one-hit check (`1669, 1670, 1672`); `0x20` `390 cm` range band in `113` (`1647, 1648`).

| Rec | State | Slots | Name | Flags | Played clip(s) | Len | t11–t12 | Hit win | Travel cm | Apex cm | Low cm | Drop | Loc | End / turn | Reach | Aim | Strike joints | Miss Sp |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `1639` | `113` | `265/266` | Baseball Slide | `0x2100` | `16800+16801` | `1+51` | `0–0` | `10–12` | `0.0+96.8` | `90` | `−7` | no | `1` | `2 / 180°` | `100` | `3` | `[15,13,14]` | `0` |
| `1640` | `113` | `265/266` | Corkscrew Attack | `0x2000` | `16804+16805` | `20+19` | `0–0` | `3–7` | `278.0+73.5` | `155` | `−85` | yes | `2` | `20 / −47.8°` | `100` | `3` | `[3,2,5]` | `−10` |
| `1641` | `113` | `265/266` | Diving Body Press | `0x2000` | `16792+16793` | `11+34` | `0–0` | `12–20` | `115.3+269.2` | `174` | `−97` | yes | `2` | `21 / 99.1°` | `100` | `3` | `[3,2,5]` | `−10` |
| `1642` | `113` | `265/266` | Diving Elbow | `0x2000` | `16794+16795` | `15+28` | `0–0` | `2–6` | `203.4+181.0` | `98` | `−103` | yes | `2` | `21 / 75.2°` | `100` | `3` | `[17,16,19]` | `−10` |
| `1643` | `113` | `265/266` | Dropkick Through Ropes | `0x2100` | `16796+16797` | `9+28` | `0–0` | `3–8` | `147.0+135.3` | `94` | `−78` | yes | `2` | `13 / 180°` | `100` | `3` | `[8,6,7,15,13,14]` | `−10` |
| `1644` | `113` | `265/266` | Rope Flip | `0x2000` | `16784+16785` | `11+34` | `0–0` | `14–19` | `110.0+263.0` | `179` | `−85` | yes | `2` | `20 / 0°` | `100` | `3` | `[3,2,5]` | `−10` |
| `1645` | `113` | `265/266` | Sideways Corkscrew Attack | `0x2000` | `16802+16803` | `14+31` | `0–0` | `11–17` | `178.2+199.2` | `160` | `−92` | yes | `2` | `20 / 80.2°` | `100` | `3` | `[5,3]` | `−10` |
| `1646` | `113` | `265/266` | Suicide Dive | `0x2000` | `16798+16799` | `11+31` | `0–0` | `7–13` | `132.0+264.5` | `103` | `−88` | yes | `2` | `21 / 0°` | `100` | `3` | `[5,3]` | `−10` |
| `1647` | `113` | `265/266` | Tumbling Side Flip 01 | `0x2020` | `16786+16787` | `34+38` | `0–0` | `16–24` | `328.0+304.0` | `176` | `−81` | yes | `2` | `20 / 0°` | `100` | `3` | `[3,2,5]` | `−10` |
| `1648` | `113` | `265/266` | Tumbling Side Flip 02 | `0x2020` | `16788+16789` | `34+32` | `0–0` | `16–24` | `328.0+295.0` | `153` | `−89` | yes | `2` | `21 / 180°` | `100` | `3` | `[3,2,5]` | `−10` |
| `1649` | `113` | `265/266` | 3rd Rope Body Press | `0x2000` | `16790+16791` | `20+31` | `0–0` | `6–14` | `186.0+212.0` | `213` | `−91` | yes | `2` | `21 / 0°` | `100` | `3` | `[3,2,5]` | `−10` |
| `1650` | `113` | `267` | Fake Diving Attack | `0x2000` | `16806` | `48` | `0–0` | `1–1` | `54.0` | `94` | `+12` | no | `0` | `1 / 0°` | `0` | `1` | `[3,2,5]` | `0` |
| `1651` | `113` | `267` | Flip Over Fake | `0x2000` | `16807` | `80` | `0–0` | `1–1` | `51.0` | `129` | `+10` | no | `0` | `2 / 0°` | `0` | `1` | `[3,2,5]` | `0` |
| `1652` | `114` | `268` | Fake Attack /Dive Attack | `0x2000` | `16811` | `77` | `60–67` | `59–70` | `298.1` | `94` | `−88` | yes | `2` | `21 / 45°` | `75` | `3` | `[3,2,5]` | `−10` |
| `1653` | `114` | `268` | Vaulting Body Press | `0x2000` | `16808` | `45` | `18–29` | `14–26` | `286.2` | `179` | `−88` | yes | `2` | `21 / 90°` | `75` | `3` | `[3,2,5]` | `−10` |
| `1654` | `114` | `268` | 3rd Rope 180 Moonsault | `0x2000` | `16810` | `54` | `18–29` | `33–41` | `278.0` | `229` | `−91` | yes | `2` | `21 / 180°` | `75` | `3` | `[3,2,5]` | `−10` |
| `1655` | `114` | `268` | 3rd Rope Side Body Press | `0x2000` | `16809` | `50` | `24–38` | `30–43` | `297.1` | `186` | `−87` | yes | `2` | `21 / 45°` | `75` | `3` | `[3,2,5]` | `−10` |
| `1656` | `115` | `269` | Moonsault From 2nd Rope | `0x2000` | `16812` | `40` | `16–27` | `32–35` | `3.0` | `196` | `−13` | no | `0` | `21 / 0°` | `50` | `3` | `[1,2,7,14]` | `−10` |
| `1665` | `118` | `272` | Diving Elbow | `0x2100` | `16822` | `33` | `6–24` | `17–22` | `203.1` | `136` | `−101` | yes | `2` | `21 / 0°` | `110` | `3` | `[17,16,19]` | `−7` |
| `1666` | `118` | `272` | Dropkick | `0x2100` | `16824` | `32` | `5–23` | `13–20` | `69.0` | `96` | `−85` | yes | `2` | `21 / 180°` | `125` | `3` | `[8,6,7,15,13,14]` | `−7` |
| `1667` | `118` | `272` | Running Flip | `0x2100` | `16821` | `37` | `9–21` | `14–18` | `117.2` | `93` | `−85` | yes | `2` | `20 / 0°` | `110` | `3` | `[1,2,7,14]` | `−7` |
| `1668` | `118` | `272` | Thump | `0x2100` | `16823` | `33` | `5–22` | `15–19` | `126.0` | `105` | `−82` | yes | `2` | `1 / 180°` | `110` | `3` | `[1,2,7,14]` | `−7` |
| `1669` | `119` | `273/275` | Dropkick | `0x2040` | `16872` | `90` | `27–43` | `40–43` | `42.2` | `220` | `−4` | no | `1` | `2 / 180°` | `100` | `3` | `[8,6,7,15,13,14]` | `−5` |
| `1670` | `119` | `273/275` | Missile Dropkick | `0x2040` | `16873` | `69` | `30–41` | `38–41` | `97.0` | `216` | `+3` | no | `1` | `2 / 180°` | `100` | `3` | `[8,6,7,15,13,14]` | `−5` |
| `1671` | `119` | `273/275` | Shoulder Block | `0x2000` | `16875` | `42` | `19–30` | `23–26` | `54.9` | `158` | `0` | no | `1` | `21 / 0°` | `100` | `3` | `[1,2,7,14]` | `−5` |
| `1672` | `119` | `273/275` | Spinning Wheel Kick | `0x2040` | `16874` | `70` | `28–44` | `39–42` | `207.8` | `204` | `−5` | no | `1` | `2 / 180°` | `100` | `3` | `[15,13,14]` | `−5` |
| `1674` | `119` | `274` | Crab Elbow | `0x2000` | `16878` | `230` | `181–200` | `194–201` | `135.1` | `170` | `+6` | no | `1` | `2 / 90°` | `75` | `2` | `[9,11,12]` | `−3` |
| `1675` | `119` | `274` | Slingshot Body Splash | `0x2000` | `16877` | `47` | `22–34` | `32–35` | `155.0` | `205` | `+5` | no | `1` | `2 / −144.8°` | `75` | `2` | `[3,2,5]` | `−3` |
| `1676` | `119` | `274` | Slingshot Leg Drop | `0x2000` | `16879` | `73` | `25–39` | `38–40` | `145.1` | `156` | `+3` | no | `1` | `2 / −90°` | `75` | `3` | `[15,13,14]` | `−3` |
| `1677` | `120` | `278` | Back Elbow | `0x2100` | `16881` | `42` | `16–28` | `20–25` | `41.2` | `119` | `+5` | no | `1` | `20 / 0°` | `75` | `4` | `[17,16,19]` | `−3` |
| `1678` | `120` | `278` | Springboad Lionsault | `0x2000` | `16880` | `40` | `16–31` | `25–32` | `3.0` | `196` | `−13` | no | `1` | `21 / 0°` | `75` | `3` | `[3,2,5]` | `−3` |

**Identities & shared prefixes (`analysis.json → measure.identities`):**

- **Sample-identical pairs:** `16786 ≡ 16788` (step-1 tumbling approach shared by `1647` and `1648`) and **`16812 ≡ 16880`** (`1656` Moonsault From 2nd Rope and `1678` Springboad Lionsault play the exact same 41-sample clip under different timing windows `16–27` vs `16–31` and `locationCode` `0` vs `1`).
- **Shared slingshot prefixes:** `16872/16873/16874/16876` share `19–29` opening apron-slingshot samples; `16875/16879` share `13` opening samples.

---

## 3. Method & RAW is WAR B2 ring geometry

- **Skinned meshes.** `steve_austin.glb` (orange diver) and `aki_man.glb` (blue target) are posed by the renderer's Form L retarget (`wp_common.form_l`, max joint error `< 1e-6 m`). Every Blender BVH ring check runs on **both** `steve_austin` and `aki_man` (`62` full-clip BVH runs total).
- **B2 ring (`ring-standard.glb`, `analysis.json → measure.ropes_b2`).** On side `0` (`+Z`):
  - Bottom rope: `y = 1.297 m`, `z = 2.300 m`, radius `0.019 m` (`x ∈ [-2.399, +2.485] m`).
  - Middle rope: `y = 1.661 m`, `z = 2.300 m`, radius `0.019 m`.
  - Top rope: `y = 2.093 m`, `z = 2.300 m`, radius `0.019 m`.
  - Canvas/apron skirt outer edge: `z = 2.80 m`; apron 1D track: `z = 2.65 m`, `x ∈ [-1.78, +1.78] m`; barricade reference: `z = 5.30 m`.
  - Wall-sphere contact roots (`MOVEMENT §5.1`, radius `≥ 0.30 m`): `12519` stance touches `z = 2.30` at **`root_z = 1.803 m`** (`0.497 m` inside the ropes, sphere radius `0.371 m`); `11839` run frame `0` touches at `root_z = 1.681 m` (radius `0.598 m`).
- **Hit model.** `jointStrikeConnects` (`strikeGeometry.ts`) using CHAR-02 normalized radii (`steve_austin` attacking `aki_man` in stance `12519` or lying `12520` across the dive line).
- **Three motion models evaluated:**
  - **Model R (pure root motion):** clip's own root travel (`rootMotion = true`); root remains on start surface while a `clip_drop` clip carries its `-0.90 m` drop; `locationCode` applied at clip end.
  - **Model A (root motion + clamped flight correction):** Model R plus a uniform horizontal offset `c` along `travel_yaw` spread over `t11..t12`, clamped to the record's safe correction band (no excess platform/floor sink beyond `self_sink + 2 cm`; floor landings `≥ 0.30 m` past the `2.80 m` skirt and all joints `≥ 0.10 m` inside the `5.30 m` barricade; ring landings pelvis `≥ 0.40 m` inside `2.30 m`).
  - **Model D (integrated `Turnbuckle` flight):** `rootMotion = false`, code travel `clamp(dist, minTravel, 2 × diveReach × T)` over `t11..t12`, parabolic closed-flight height (`D-drop` keeps `position.y` fixed for `clip_drop` records; `D-as-is` applies the height curve).

---

## 4. Ring → outside running dives (`113`: `265/266`, records `1639–1649`)

### 4.1 Proof of solo 2-clip chaining & audit of the `11` `assumed` catalog entries

Every record `1639–1649` has `t11 = t12 = 0` and pairs two clips (`actorFile` run-to-rope launch + `receiverFile` over/through-the-ropes flight and floor landing). In `data/animations/animations.json`, all **11** `receiverFile` entries (`16785, 16787, 16789, 16791, 16793, 16795, 16797, 16799, 16801, 16803, 16805`, directory `moves/ringside/flying-attacks/`) were exported with `role: "target"` and `status: "assumed: target authored in the actor frame ..."` plus `raw` bytes.

Measurements prove all 11 are **the diver's own step 2**, never opponent clips:

| Rec | Name | Files | Pose cont. cm | Yaw diff | Chain mode | Switch world cm (other mode) | Range cm (`0x20`) | Gap(s) crossed | BVH rope ov (trunk) Aust/Aki | Floor land `z` m | Hit envelope m (R) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `1639` | Baseball Slide | `16800+16801` | `3.6` | `−7.3°` | `same-origin` | `9.4` (`9.4`) | `180` | under bottom | `28(25) / 27(24)` | `1.68` (ring) | `0.40–1.55` |
| `1640` | Corkscrew Attack | `16804+16805` | `0.0` | `0.0°` | `same-origin` | `0.0` (`278.0`) | `180` | over top | `0(0) / 0(0)` | `4.13` | `0.50–2.25` |
| `1641` | Diving Body Press | `16792+16793` | `6.6` | `−3.9°` | `rebased` | `25.6` (`115.6`) | `180` | over top | `0(0) / 0(0)` | `4.40` | `1.15–2.45` |
| `1642` | Diving Elbow | `16794+16795` | `4.0` | `−2.4°` | `rebased` | `15.6` (`203.0`) | `180` | mid–top | `7(3) / 6(1)` | `4.52` | `0.80–2.45` |
| `1643` | Dropkick Through Ropes | `16796+16797` | `3.9` | `+3.5°` | `same-origin` | `9.6` (`146.9`) | `180` | bot–mid | `7(5) / 7(6)` | `3.55` | `0.40–2.50` |
| `1644` | Rope Flip | `16784+16785` | `4.1` | `+0.1°` | `rebased` | `5.0` (`110.5`) | `180` | over top | `7(0) / 7(0)` | `4.36` | `0.55–2.60` |
| `1645` | Sideways Corkscrew Attack | `16802+16803` | `0.0` | `0.0°` | `same-origin` | `0.0` (`178.3`) | `180` | over top | `13(4) / 11(5)` | `4.39` | `0.75–2.45` |
| `1646` | Suicide Dive | `16798+16799` | `3.3` | `−0.1°` | `rebased` | `3.6` (`132.1`) | `180` | mid–top | `2(2) / 4(4)` | `4.62` | `0.50–3.15` |
| `1647` | Tumbling Side Flip 01 | `16786+16787` | `8.1` | `+11.8°` | `rebased` | `12.1` (`328.4`) | **`390`** | over top | `0(0) / 0(0)` | `4.74` | `0.60–2.90` |
| `1648` | Tumbling Side Flip 02 | `16788+16789` | `13.8` | `−2.7°` | `rebased` | `12.8` (`328.0`) | **`390`** | over top | `3(1) / 3(1)` | `4.74` | `0.95–2.95` |
| `1649` | 3rd Rope Body Press | `16790+16791` | `1.8` | `0.0°` | `rebased` | `2.3` (`186.0`) | `180` | over top (spring) | `17(0) / 17(0)` | `4.62` | `1.05–3.45` |

- **Two step-2 framing conventions:** four records (`1639, 1640, 1643, 1645`) author step 2 in step 1's origin (`same-origin` → `AnimationPlayer.continueWith`, `0.0–9.6 cm` vs `147–278 cm` rebased), while seven (`1641, 1642, 1644, 1646, 1647, 1648, 1649`) rebase step 2 at step 1's root displacement (`rebased` → fresh `AnimationPlayer`, `2.3–25.6 cm` vs `110–328 cm` same-origin).
- **Baseball Slide (`1639`):** stays in the ring (`lcode = 1`, `land_z = 1.68 m`, `missSp = 0`, `endCode = 2` kneel-rise `12157`), sliding feet under the bottom rope to strike floor opponents `0.40–1.55 m` outside the ropes.
- **Barricade safety:** all 10 floor-landing dives land at `z = 3.55–4.74 m`, cleanly past the `2.80 m` skirt and inside the `5.30 m` barricade. Rope BVH penetration never exceeds `1.7 cm` (shallow grazing of the `1.9 cm` radius B2 tubes during between-rope dives or hands/feet planting on the rope).

![113 running dives part 1](missing-1v1-dives-packet/screenshots/s1_113_running_a.png)

![113 running dives part 2](missing-1v1-dives-packet/screenshots/s2_113_running_b.png)

---

## 5. Diving taunts (`267`: `1650/1651`) & empty-`268` fallback (`12103/12104`)

- **Slot `267` (`1650` Fake Diving Attack `16806`, `1651` Flip Over Fake `16807`):** single-clip pure root-motion animations (`t11 = t12 = 0`, `reach = 0`, `missSp = 0`, `lcode = 0`). Both launch at `180 cm` from the ropes, fake over/into the ropes, and return inside the ring (`land_z = 1.18–1.19 m`, `0/73` floor target contacts). `1650` ends upright (`endCode 1`, `1.5 cm` rebased to `12519`); `1651` ends kneeling (`endCode 2`, `4.5 cm` rebased to `12157` vs `37.7 cm` to `12519`).
- **Empty-`268` fallback engine clips (`12103`, `12104`):** `nm-slot-map.csv` says `114` plays engine clips `12103/12104` when slot `268` is empty (`13/23` playable Singles).
  - `12103` (`walk-forward`, `engine-csv`, `21` updates, `endCode 0`) steps **`0.51 m` backward** from the ropes and ends crouched (`27.7 cm` to stance).
  - `12104` (`assets/animations/unidentified/unnamed/unnamed-12104.glb`, `61` samples, `60` played half-frames) has **`clipGap(12104) === "identity"`** and no engine-CSV row; visually (`s3_267_taunt_268_fallback.png`), the wrestler steps onto the ropes, leans out to look at the outside opponent, and steps back upright (`1.4 cm` from stance `12519`). `12103 → 12104` is NOT a continuous chain (`27.0 cm` pose / `37.2 cm` world jump).

![267 diving taunts and 268 fallback clips](missing-1v1-dives-packet/screenshots/s3_267_taunt_268_fallback.png)

---

## 6. Standing rope dives to outside (`114`: `268`, records `1652–1655`)

All four `268` records (`1652–1655`, `10/23` playable Singles have `1653`) are single-clip `clip_drop = true` dives (`278–298 cm` authored travel, `lcode = 2`, `endCode = 21` face-down on the floor).

| Rec | Name | Clip | Plant root→rope m (`rule − plant`) | Model R land `z` m (rule start `z`) | Model A `c` band m (`default`) | Model A hit m (R / D) | D-as-is floor depth cm | D-drop end jump cm (barricade m) | BVH rope ov (trunk) Aust/Aki |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `1652` | Fake Attack /Dive Attack | `16811` | `1.118` (`−62 cm`) | `4.24` (`4.86`, bar `−0.03`) | `[-0.25, +0.45]` (`0.00`) | `0.40–3.15` (`0.40–2.85` / `1.40–4.00`) | `95.1` | `297.1` (`−0.96`) | `26(22) / 27(19)` |
| `1653` | Vaulting Body Press | `16808` | `1.118` (`−62 cm`) | `4.16` (`4.78`) | `[-0.75, +0.60]` (`0.00`) | `0.40–3.10` (`0.40–2.45` / `1.35–4.00`) | `95.7` | `284.4` (`−0.79`) | `7(0) / 11(0)` |
| `1654` | 3rd Rope 180 Moonsault | `16810` | `1.099` (`−60 cm`) | `4.08` (`4.70`) | `[-0.50, +0.25]` (`0.00`) | `0.40–2.55` (`0.40–2.25` / `1.15–3.85`) | `97.3` | `278.5` (`−0.92`) | `11(2) / 12(1)` |
| `1655` | 3rd Rope Side Body Press | `16809` | `0.933` (`−44 cm`) | `4.43` (`4.87`) | `[-0.40, +0.25]` (`0.00`) | `0.75–3.10` (`1.00–2.85` / `2.00–4.00`) | `98.4` | `298.9` (`−1.10`) | `12(4) / 11(4)` |

- **Why launch offset matters (`s4_114_rope_dive.png` row 3 vs row 5):** At stance rope-wall contact (`root_z = 1.803 m`, `0.50 m` from the ropes), every `114` clip begins with arms/torso already pushed `44–62 cm` past the top rope and lands `1652` through the `5.30 m` barricade (`-0.03 m`). Stepping the launch origin back to the clip's opening top-rope hand plant (`0.93–1.12 m` inside the ropes) aligns the hands/feet to the top rope and keeps every floor landing inside the barricade (`barricade margin +0.43..+0.83 m`).
- **Why Model A beats Model D:** Model D (`D-as-is`) drops the diver `95–98 cm` under the floor (`land_y = -0.70 m`), and even `D-drop` double-counts clip travel (`278–298 cm`) + code travel (`1.0–1.5 m`), punching `0.79–1.10 m` past the barricade and leaving `278–299 cm` end jumps. Model A preserves the clip's authored drop and widens the hit envelope to `0.40–3.15 m` while enforcing the barricade bound.

![114 rope dives to outside](missing-1v1-dives-packet/screenshots/s4_114_rope_dive.png)

---

## 7. Ring springboards & rebound flying attacks (`115`: `269`; `120`: `278`)

- **Clips & authored travel:** `1656` (`Moonsault From 2nd Rope`, `16812`, slot `269`, `2/23` playable) and `1678` (`Springboad Lionsault`, `16880`, slot `278`, `1/23` playable) are **sample-identical** (`41` samples, only **`3.0 cm`** authored travel). `1677` (`Back Elbow`, `16881`, slot `278`, `5/23` playable) has **`41.2 cm`** travel.
- **Rope-wall launch & `reversed` inward travel:** All three plant their feet on the middle rope at `0.39–0.43 m` ahead of the root, within **`7–11 cm`** of `12519` rope-wall contact (`0.497 m`) — no launch-offset shift is needed! The diver faces outward at the ropes while jumping **inward** (`travelYaw = yaw + 180°`, `±20°` clamp per `MOVEMENT §7.3`); `strikes.ts:184` already lists `269` and `278` in `reversed`.
- **Why Model D is recommended (`s5_115_120_springboard.png`):** Under Model R the diver lands right beside the ropes (`z = 1.71–1.79 m`, hitting only `0.30–1.30 m`). Model D (`minTravel = 100 cm`, `maxTravel = 2 × diveReach × T = 100 cm` for `1656` and `150 cm` for `1677/1678` at `T = 1.0`) launches cleanly inward with hit envelopes **`0.30–1.90 m`** (`1656` lying), **`0.30–2.55 m` standing / `0.30–2.35 m` lying** (`1677`), and **`0.30–2.05 m` standing / `0.30–2.00 m` lying** (`1678`), zero excess platform sink, minimal BVH trunk rope overlap (`0–1` update, `≤ 1.5 cm`), and `2.5–3.3 cm` rebased end seams.

![115 and 120 springboards](missing-1v1-dives-packet/screenshots/s5_115_120_springboard.png)

---

## 8. Running dives off the apron (`118`: `272`, records `1665–1668`)

All four `272` records (`1665–1668`, `13/23` playable Singles) launch from the apron (`z = 2.65 m`, `y = 0.90 m`) and carry their own `-0.90 m` drop to the floor (`clip_drop = true`, `lcode = 2`).

| Rec | Name | Clip | Travel cm (`t11–t12`) | Model R plat depth cm (bar m) | Model A `c` band m (`default`) | Model A plat depth cm | Model A hit m (R / D) | D-as-is floor depth cm | D-drop end jump cm |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `1665` | Diving Elbow | `16822` | `203.1` (`89.1`) | `1.4` (`−0.03`) | `[-0.15, -0.15]` (`−0.15`) | `4.7` | `0.80–2.90` (`0.90–3.05` / `1.80–4.00`) | `110.8` | `197.1` |
| `1666` | Dropkick | `16824` | `69.0` (`14.5`) | **`86.7`** (`+1.09`) | `[+0.55, +0.95]` (`+0.55`) | `2.2` | `0.40–3.40` (`0.40–2.45` / `0.40–4.00`) | `93.1` | `85.0` |
| `1667` | Running Flip | `16821` | `117.2` (`11.5`) | **`57.3`** (`+0.61`) | `[+0.05, +0.50]` (`+0.05`) | `0.0` | `0.45–2.55` (`0.40–2.20` / `0.65–4.00`) | `94.9` | `132.2` |
| `1668` | Thump | `16823` | `126.0` (`8.5`) | **`88.8`** (`+1.08`) | `[+0.40, +0.95]` (`+0.40`) | `2.9` | `0.40–2.85` (`0.40–1.90` / `0.40–4.00`) | `97.0` | `135.0` |

- **Why Model A is mandatory:** Pure Model R drops `1666`, `1667`, and `1668` **`57–89 cm` straight through the `2.80 m` ring apron/skirt**, while `1665` touches `-0.03 m` past the `5.30 m` barricade. Clamping Model A's flight correction `c` to each record's band clears the skirt completely (`0.0–2.9 cm` on `1666–1668`; `4.7 cm` on `1665` vs `4.0 cm` self-sink) and pulls `1665` inside the barricade.
- **Heading & corner-post clearance (`analysis.json → measure.apron_118_headings`):** `MOVEMENT §7.3` lists the `272` reference as a point `4.81 m` out along the corner diagonal (`61.8°` from `x = 0`, `52.1°` from `x = +1.78`). Aiming toward that diagonal from the apron sweeps through the corner post (`3–14 cm` to the post axis at `x = +1.78`) and increases platform penetration (`33–103 cm`). Launching straight outward (`0°`, clamped `±20°` toward the floor target as `117` already does) maintains `25–40 cm` post clearance even at `x = ±1.78 m` and matches the `s6_118_apron_running.png` geometry cleanly.
- **Apron running gap:** `src/game/combat/locomotion.ts:515` currently has `if (b.loc.bits === LOCATION.APRON) return false;` inside `startRun`. `MOVEMENT §4.7` documents apron running at `12.0 u/upd` along the side (`MD-D5`).

![118 running dives off the apron](missing-1v1-dives-packet/screenshots/s6_118_apron_running.png)

---

## 9. Apron → ring springboard attacks (`119`: `273/275`, `274`)

All seven `119` records (`1669–1672` standing / Special!, `1674–1676` lying) open cleanly from the inward-facing `11745` apron stance (`0.9–1.6 cm` entry seam!), slingshot over the top rope into the ring (`lcode = 1`), and **6 of 7** end kneeling (`endCode 2`; only `1671` Shoulder Block ends face down `endCode 21`).

| Rec | Slots | Name | Clip | Plant root→rope m (`rule − plant`) | Travel cm | Model A `c` band m (`default`) | Model A hit m (R / D) | D end jump cm | Rebased seam cm (`12157` vs `12519`) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `1669` | `273/275` | Dropkick | `16872` | `0.268` (`+8 cm`) | `42.2` | `[+0.65, +1.00]` (`+0.65`) | `0.30–2.35` (`0.30–1.40` / `0.30–3.35`) | `42.4` | `3.4` (`37.8`) |
| `1670` | `273/275` | Missile Dropkick | `16873` | `0.268` (`+8 cm`) | `97.0` | `[-0.30, +1.00]` (`0.00`) | `0.30–3.10` (`0.30–2.10` / `0.30–4.00`) | `99.0` | `3.8` (`38.4`) |
| `1671` | `273/275` | Shoulder Block | `16875` | `0.255` (`+10 cm`) | `54.9` | `[+0.20, +1.00]` (`+0.20`) | `0.30–2.25` (`0.30–1.30` / `0.30–3.25`) | `48.4` | `1.1` (`12878`) |
| `1672` | `273/275` | Spinning Wheel Kick | `16874` | `0.268` (`+8 cm`) | `207.8` | `[-1.00, +1.00]` (`0.00`) | `0.30–3.20` (`0.30–2.25` / `0.30–4.00`) | `209.7` | `6.0` (`40.0`) |
| `1674` | `274` | Crab Elbow | `16878` | `0.200` (`+15 cm`) | `135.1` | `[-0.50, +0.75]` (`0.00`) | `0.30–2.50` (`0.50–2.05` / `0.75–3.05`) | `135.1` | `4.6` (`39.0`) |
| `1675` | `274` | Slingshot Body Splash | `16877` | `0.240` (`+11 cm`) | `155.0` | `[-0.75, +0.75]` (`0.00`) | `0.30–1.80` (`0.30–1.50` / `0.30–2.50`) | `156.0` | `5.4` (`39.8`) |
| `1676` | `274` | Slingshot Leg Drop | `16879` | `0.259` (`+9 cm`) | `145.1` | `[-0.30, +0.75]` (`0.00`) | `0.30–2.55` (`0.30–1.90` / `0.30–3.30`) | `146.5` | `2.4` (`37.2`) |

- **Plant offset vs apron track (`s7_119_apron_standing.png` row 4 vs row 5):** The opening top-rope grip places the root at `z = 2.50–2.57 m` (`8–15 cm` closer to the rope than the `z = 2.65 m` apron track). Shifting to the plant offset tightens hand contact on the top rope; even from `z = 2.65 m` the slingshot clears cleanly.
- **Model A prevents short-rope landings on `1669`/`1671`:** Under Model R, `1669` (`42.2 cm` travel) lands back at `z = 2.51 m` (still outside the `2.30 m` rope line!) and `1671` (`54.9 cm` travel) lands right against the rope (`z = 2.08 m`). Model A's minimum forward correction (`+0.65 m` for `1669`, `+0.20 m` for `1671`) ensures every `119` slingshot finishes cleanly inside the ring (`≥ 0.40 m` inside `2.30 m`) without Model D's `42–210 cm` end jumps.

![119 apron to ring standing and special](missing-1v1-dives-packet/screenshots/s7_119_apron_standing.png)

![119 apron to ring lying](missing-1v1-dives-packet/screenshots/s8_119_apron_lying.png)

---

## 10. Landing surfaces, recovery seams, `DIVE_OUTCOMES` & preload audit

- **Pelvis rebase (`MD-D7`):** Under the recommended models (`R` for `113`, `A` for `114/118/119`, `D` for `115/120`), un-rebased dive exits produce `0.0–40.0 cm` pelvis jumps (`116.7–129.0 cm` on integrated `117` records `1662/1663`, `analysis.json → measure.reference_117`). Capturing `prevPelvis = b.pelvis` before `setState(endState(endCode))` and calling `b.rebasePelvis(prevPelvis)` reduces `30/31` records to **`0.9–6.0 cm`** (`10.1 cm` on `1643` upright `endCode 13`).
- **Kneel-rise `12157` (`MD-D8`):** Eight records (`1639, 1651, 1669, 1670, 1672, 1674, 1675, 1676`) end kneeling (`endCode 2`). Today `Turnbuckle.diving` sends `endCode 2` to `48` with upright stance `12519`, creating a **`37.2–40.0 cm`** pose pop. Calling `motion.prepareKneelRise(w)` before `setState(w, 48)` (already used by `StrikeCombat` for ground reversals, `strikeCombat.ts:112`) drops every one of those eight seams to **`2.4–6.0 cm`**.
- **Target reactions & `DIVE_OUTCOMES`:** All `29` attacks reuse the integrated `DV-D1..DV-D5` callbacks (`12626/12627` standing `45`, `12105` guard crouch dodge `76/3`, `104` dazed roll, `12107/12108` immediate lying `99` since `DIVE_OUTCOMES.has(actorFile)` is `false` for all 31 records and none carry `0x10` splash or `0x200` pin).
- **Startup preload (`analysis.json → facts.preload`):** The Singles startup union is **`914`** distinct files (`537` in Match Dev), and already includes all `6` dive reaction files (`12105–12108`, `12626–12627`). All `42` played move clips resolve with `clipGap === null` and are staged on-demand via `Turnbuckle.resource()`, adding **`+0`** files at startup.

---

## 11. Contact sheets & verification checks

All eight lossless PNG contact sheets (`206` Workbench tiles, `steve_austin.glb` + `aki_man.glb` + B2 `ring-standard.glb`, Blender `5.0.1`) live in `docs/animations/missing-1v1-dives-packet/screenshots/`:

| Sheet | Rows | Tiles | Contents |
| --- | --- | --- | --- |
| `s1_113_running_a.png` | `6` | `36` | `113` running dives (`1639–1644`) |
| `s2_113_running_b.png` | `5` | `30` | `113` running dives (`1645–1649`) |
| `s3_267_taunt_268_fallback.png` | `4` | `20` | `267` diving taunts (`1650–1651`) and `268` fallback engine clips (`12103–12104`) |
| `s4_114_rope_dive.png` | `5` | `30` | `114` rope dives to outside (`1652–1655`) + `1654` rule-start comparison |
| `s5_115_120_springboard.png` | `3` | `18` | `115` (`1656`) and `120` (`1677–1678`) in-ring springboards |
| `s6_118_apron_running.png` | `4` | `24` | `118` running dives off the apron (`1665–1668`) |
| `s7_119_apron_standing.png` | `5` | `30` | `119` apron → ring standing / Special! (`1669–1672`) + `1672` rule-start comparison |
| `s8_119_apron_lying.png` | `3` | `18` | `119` apron → ring lying (`1674–1676`) |

**Automated self-checks (`analysis.json → checks`):** `10/10` pass — 10 slots / 31 records covered, 42/42 move clips resolve with `clipGap === null` via `move-csv`, 0 `endsInPin` / 0 open-flight records, all 11 `assumed` ringside entries accounted for as `113` step-2 diver clips (`≤ 13.8 cm` continuity), zero `raw` fields in `proposed_data`, Blender `5.0.1` BVH ring checks for all `31 × 2` models, 8/8 contact sheets built, 29/29 attack records connect under their recommended model, all 31 rebased landing seams `≤ 10.1 cm`, and `+0` startup preload.
