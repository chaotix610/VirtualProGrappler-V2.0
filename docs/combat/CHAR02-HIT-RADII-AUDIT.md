# CHAR-02 – Normalized per-model hit radii audit

This Stage 1 audit uses `9c299baa` of `chaotix610/coordinate-project-implementation`. The handoff records a baseline of 794 Vitest tests in 50 files, 40 development Chromium/WebGL tests and 15 production Chromium tests. §33 D1 sets the renderer’s skeleton-exact `0.01 m/unit` scale. D2 preserves the legacy AKI Man export, and D3 and DEV-D2 keep its authored radii active pending CHAR-02. This audit recommends applying the renderer’s scale to each participant’s selected GLB and keeping the legacy export as regression evidence. [Handoff](../HANDOFF.md) · [Combat decisions §§1, 33–34](IMPLEMENTATION-DECISIONS.md) · [Renderer audit](SKINNED-RENDERER-AUDIT.md) · [Blender rig packet](../characters/skinned-renderer-rig-packet.md) · [Match Dev Tool contract](MATCH-DEV-TOOL-CONTRACT.md)

## Model measurements

I ran the branch’s `numericHitRadii` on the 23 top-level roster GLBs and the preserved legacy GLB in Node. The measurement reads the immediate parent of the skin-mapped pelvis and multiplies the raw radius by `0.01 / authoredRootScale`. The model’s bind-pose vertices and inverse binds are included in the raw measurement. The adapter takes each joint’s larger X/Z extent in centimetres and applies the existing joint-specific multiplier. All 23 roster roots use yaw 180° and the legacy root uses yaw 0°, so undoing the root yaw preserves the X/Z extents for all measured assets. [Radius adapter](../../src/data/combat/hitRadii.ts) · [Joint multipliers](../../src/game/combat/strikeGeometry.ts) · [Renderer wrapper](../../src/renderer/CombatCharacterRig.ts)

| Export group | Uniform authored root scale | Wrapper factor | Rigid vertices | Joints with zero radius |
| --- | ---: | ---: | ---: | --- |
| 23 roster GLBs | 0.010966712608933449 | 0.9118502833614909 | 16,194 | None |
| `legacy/aki_man_2x.glb` | 0.02199999988079071 | 0.45454545700845644 | 652 | Neck |

The packed `JOINTS_0` and `WEIGHTS_0` scan found exactly one nonnegative unit influence per vertex and zero secondary influence sets. Each roster Neck has four weighted vertices. The rebuilt AKI Man’s quad has about 10.00000 cm of normalized horizontal extent, yielding **5.00000 cm** of radius, compared with **5.48336 cm** raw and zero for the legacy Neck. Normalized AKI Man and Austin each have a **41.60000 cm** pelvis radius. Their head radii are **18.75000 cm** and **17.25000 cm** respectively. AKI Man also differs at the upper legs (25 versus 24 cm), hands (11 versus 12 cm) and forearms (21 versus 19.5 cm). [Rebuilt AKI Man](../../assets/characters/models/aki_man.glb) · [Austin](../../assets/characters/models/steve_austin.glb) · [Legacy export](../../assets/characters/models/legacy/aki_man_2x.glb) · [Existing rig audit](../../tests/combat/rigAudit.test.ts)

The legacy raw pelvis measures 91.52001 cm, so the 41.60000 cm normalized Austin/AKI pelvis is 49.92 cm smaller (54.55% reduction). The normalized roster pelvis spans 32.49999 cm (Chyna) to 66.29998 cm (Cactus Jack, 59.4% above Austin), with Buh Buh Ray Dudley at 57.19998 cm and André at 50.69999 cm. Chyna also has the narrowest upper body (22.50 cm), forearms (13.50 cm) and upper arms (13.00 cm). Cactus Jack has the widest lower abdomen (33.00 cm) and upper body (32.50 cm). These are actual mesh-width differences on a common rig. No additional scale or weight anomaly appeared, and the extremes belong in model-dependent reach tests.

Both tables are in game centimetres, rounded to five decimal places. The small differences around nominal quarter-centimetre sizes are from GLB float transforms. Columns follow the animation catalogue’s 1-based joint numbering. The row names are relative to [the roster directory](../../assets/characters/models).

| Joint numbers | Joint names in order |
| --- | --- |
| 1–5 | Pelvis, LowerAbdomen, UpperBody, Neck, Head |
| 6–12 | LeftLowerLeg, LeftUpperLeg, LeftFoot, LeftHand, LeftFingers, LeftForearm, LeftUpperArm |
| 13–19 | RightLowerLeg, RightUpperLeg, RightFoot, RightForearm, RightHand, RightFingers, RightUpperArm |

### Embedded scale

<details>
<summary>Joints 1–9</summary>

| Model GLB | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| aki_man.glb | 45.62153 | 27.96512 | 31.52930 | 5.48336 | 20.56259 | 24.12677 | 27.41678 | 31.80347 | 12.06339 |
| al_snow.glb | 45.62151 | 27.96511 | 31.52929 | 5.48335 | 20.56258 | 24.12676 | 26.32010 | 31.80346 | 13.16005 |
| albert.glb | 51.32420 | 29.61011 | 31.52929 | 5.48335 | 19.74008 | 25.22343 | 26.32010 | 31.80346 | 13.16005 |
| andre_the_giant.glb | 55.60122 | 31.25512 | 32.90013 | 5.48335 | 19.74008 | 25.22343 | 31.80346 | 31.80346 | 15.35339 |
| big_boss_man.glb | 51.32420 | 31.25512 | 31.52929 | 5.48335 | 18.91757 | 27.41677 | 26.32010 | 31.80346 | 13.16005 |
| bradshaw.glb | 51.32420 | 31.25512 | 31.52929 | 5.48335 | 20.56258 | 25.22343 | 26.32010 | 31.80346 | 13.16005 |
| british_bulldog.glb | 45.62151 | 27.96511 | 31.52929 | 5.48335 | 18.91757 | 24.12676 | 26.32010 | 31.80346 | 13.16005 |
| buh_buh_ray_dudley.glb | 62.72958 | 32.90013 | 31.52929 | 5.48335 | 18.91757 | 24.12676 | 26.32010 | 31.80346 | 13.16005 |
| bull_buchanan.glb | 45.62151 | 27.96511 | 31.52929 | 5.48335 | 19.74008 | 27.41677 | 27.41678 | 31.80346 | 13.16005 |
| cactus_jack.glb | 72.70929 | 36.19014 | 35.64180 | 5.48335 | 20.56258 | 25.22343 | 31.80346 | 31.80346 | 15.35339 |
| chris_benoit.glb | 45.62151 | 27.96511 | 31.52929 | 5.48335 | 18.91757 | 24.12676 | 26.32010 | 31.80346 | 13.16005 |
| chris_jericho.glb | 45.62151 | 27.96511 | 31.52929 | 5.48335 | 20.56258 | 24.12676 | 26.32010 | 31.80346 | 13.16005 |
| christian.glb | 45.62151 | 24.67510 | 31.52929 | 5.48335 | 20.56258 | 19.74008 | 26.32010 | 30.70679 | 13.16005 |
| chyna.glb | 35.64181 | 18.09507 | 24.67510 | 5.48335 | 18.91757 | 19.74008 | 21.93342 | 26.32010 | 10.96671 |
| crash.glb | 45.62151 | 24.67510 | 31.52929 | 5.48335 | 18.91757 | 19.74008 | 26.32010 | 30.70679 | 13.16005 |
| d_lo_brown.glb | 45.62151 | 27.96511 | 31.52929 | 5.48335 | 18.91757 | 24.12676 | 26.32010 | 31.80346 | 13.16005 |
| d_von_dudley.glb | 45.62151 | 31.25512 | 31.52929 | 5.48335 | 18.91757 | 24.12676 | 26.32010 | 31.80346 | 13.16005 |
| dean_malenko.glb | 45.62151 | 27.96511 | 31.52929 | 5.48335 | 18.91757 | 24.12676 | 26.32010 | 31.80346 | 13.16005 |
| eddie_guerrero.glb | 45.62151 | 24.67510 | 31.52929 | 5.48335 | 20.56258 | 19.74008 | 26.32010 | 30.70679 | 13.16005 |
| edge.glb | 45.62151 | 24.67510 | 31.52929 | 5.48335 | 20.56258 | 19.74008 | 26.32010 | 30.70679 | 13.16005 |
| essa_rios.glb | 45.62151 | 24.67510 | 31.52929 | 5.48335 | 20.56258 | 19.74008 | 26.32010 | 30.70679 | 13.16005 |
| faarooq.glb | 45.62151 | 31.25512 | 31.52929 | 5.48335 | 18.91757 | 25.22343 | 26.32010 | 31.80346 | 13.16005 |
| steve_austin.glb | 45.62152 | 27.96512 | 31.52930 | 5.48336 | 18.91758 | 24.12677 | 26.32011 | 31.80347 | 13.16006 |
| legacy/aki_man_2x.glb | 91.52001 | 56.10001 | 63.25000 | 0.00000 | 41.25000 | 48.40001 | 55.00001 | 63.80001 | 24.20001 |

</details>

<details>
<summary>Joints 10–19</summary>

| Model GLB | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| aki_man.glb | 10.96671 | 23.03010 | 21.93343 | 24.12677 | 27.41678 | 23.85260 | 23.03010 | 12.06339 | 10.96671 | 21.93343 |
| al_snow.glb | 10.96671 | 21.38508 | 21.93342 | 24.12676 | 26.32010 | 23.85259 | 21.38508 | 13.16005 | 10.96671 | 21.93342 |
| albert.glb | 10.96671 | 23.03009 | 24.12676 | 25.22343 | 26.32010 | 23.85259 | 23.03009 | 13.16005 | 10.96671 | 24.12676 |
| andre_the_giant.glb | 10.96671 | 24.67510 | 24.12676 | 25.22343 | 31.80346 | 23.85259 | 24.67510 | 15.35339 | 10.96671 | 24.12676 |
| big_boss_man.glb | 10.96671 | 23.03009 | 24.12676 | 27.41677 | 26.32010 | 23.85259 | 23.03009 | 13.16005 | 10.96671 | 24.12676 |
| bradshaw.glb | 10.96671 | 23.03009 | 24.12676 | 25.22343 | 26.32010 | 23.85259 | 23.03009 | 13.16005 | 10.96671 | 24.12676 |
| british_bulldog.glb | 10.96671 | 21.38508 | 21.93342 | 24.12676 | 26.32010 | 23.85259 | 21.38508 | 13.16005 | 10.96671 | 21.93342 |
| buh_buh_ray_dudley.glb | 10.96671 | 23.03009 | 24.12676 | 24.12676 | 26.32010 | 23.85259 | 23.03009 | 13.16005 | 10.96671 | 24.12676 |
| bull_buchanan.glb | 10.96671 | 21.38508 | 21.93342 | 27.41677 | 27.41678 | 23.85259 | 21.38508 | 13.16005 | 10.96671 | 21.93342 |
| cactus_jack.glb | 10.96671 | 24.67510 | 24.12676 | 25.22343 | 31.80346 | 23.85259 | 24.67510 | 15.35339 | 10.96671 | 24.12676 |
| chris_benoit.glb | 10.96671 | 21.38508 | 21.93342 | 24.12676 | 26.32010 | 23.85259 | 21.38508 | 13.16005 | 10.96671 | 21.93342 |
| chris_jericho.glb | 10.96671 | 21.38508 | 21.93342 | 24.12676 | 26.32010 | 23.85259 | 21.38508 | 13.16005 | 10.96671 | 21.93342 |
| christian.glb | 13.16005 | 21.38508 | 17.54674 | 19.74008 | 26.32010 | 23.03009 | 21.38508 | 13.16005 | 13.16005 | 17.54674 |
| chyna.glb | 12.06338 | 14.80506 | 14.25672 | 19.74008 | 21.93342 | 19.74008 | 14.80506 | 10.96671 | 12.06338 | 14.25672 |
| crash.glb | 13.16005 | 21.38508 | 17.54674 | 19.74008 | 26.32010 | 23.03009 | 21.38508 | 13.16005 | 13.16005 | 17.54674 |
| d_lo_brown.glb | 10.96671 | 21.38508 | 21.93342 | 24.12676 | 26.32010 | 23.85259 | 21.38508 | 13.16005 | 10.96671 | 21.93342 |
| d_von_dudley.glb | 10.96671 | 21.38508 | 21.93342 | 24.12676 | 26.32010 | 23.85259 | 21.38508 | 13.16005 | 10.96671 | 21.93342 |
| dean_malenko.glb | 10.96671 | 21.38508 | 21.93342 | 24.12676 | 26.32010 | 23.85259 | 21.38508 | 13.16005 | 10.96671 | 21.93342 |
| eddie_guerrero.glb | 13.16005 | 21.38508 | 17.54674 | 19.74008 | 26.32010 | 23.03009 | 21.38508 | 13.16005 | 13.16005 | 17.54674 |
| edge.glb | 13.16005 | 21.38508 | 17.54674 | 19.74008 | 26.32010 | 23.03009 | 21.38508 | 13.16005 | 13.16005 | 17.54674 |
| essa_rios.glb | 13.16005 | 21.38508 | 17.54674 | 19.74008 | 26.32010 | 23.03009 | 21.38508 | 13.16005 | 13.16005 | 17.54674 |
| faarooq.glb | 10.96671 | 21.38508 | 21.93342 | 25.22343 | 26.32010 | 23.85259 | 21.38508 | 13.16005 | 10.96671 | 21.93342 |
| steve_austin.glb | 10.96671 | 21.38509 | 21.93343 | 24.12677 | 26.32011 | 23.85260 | 21.38509 | 13.16006 | 10.96671 | 21.93343 |
| legacy/aki_man_2x.glb | 22.00001 | 46.20001 | 44.00001 | 48.40001 | 55.00001 | 47.85001 | 46.20001 | 24.20001 | 22.00001 | 44.00001 |

</details>

### Normalized to 0.01 m/unit

<details>
<summary>Joints 1–9</summary>

| Model GLB | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| aki_man.glb | 41.60000 | 25.50000 | 28.75000 | 5.00000 | 18.75000 | 22.00000 | 25.00000 | 29.00000 | 11.00000 |
| al_snow.glb | 41.59999 | 25.49999 | 28.74999 | 5.00000 | 18.74999 | 21.99999 | 23.99999 | 28.99999 | 12.00000 |
| albert.glb | 46.79999 | 26.99999 | 28.74999 | 5.00000 | 18.00000 | 22.99999 | 23.99999 | 28.99999 | 12.00000 |
| andre_the_giant.glb | 50.69999 | 28.49999 | 29.99999 | 5.00000 | 18.00000 | 22.99999 | 28.99999 | 28.99999 | 14.00000 |
| big_boss_man.glb | 46.79999 | 28.49999 | 28.74999 | 5.00000 | 17.25000 | 24.99999 | 23.99999 | 28.99999 | 12.00000 |
| bradshaw.glb | 46.79999 | 28.49999 | 28.74999 | 5.00000 | 18.74999 | 22.99999 | 23.99999 | 28.99999 | 12.00000 |
| british_bulldog.glb | 41.59999 | 25.49999 | 28.74999 | 5.00000 | 17.25000 | 21.99999 | 23.99999 | 28.99999 | 12.00000 |
| buh_buh_ray_dudley.glb | 57.19998 | 29.99999 | 28.74999 | 5.00000 | 17.25000 | 21.99999 | 23.99999 | 28.99999 | 12.00000 |
| bull_buchanan.glb | 41.59999 | 25.49999 | 28.74999 | 5.00000 | 18.00000 | 24.99999 | 24.99999 | 28.99999 | 12.00000 |
| cactus_jack.glb | 66.29998 | 32.99999 | 32.49999 | 5.00000 | 18.74999 | 22.99999 | 28.99999 | 28.99999 | 14.00000 |
| chris_benoit.glb | 41.59999 | 25.49999 | 28.74999 | 5.00000 | 17.25000 | 21.99999 | 23.99999 | 28.99999 | 12.00000 |
| chris_jericho.glb | 41.59999 | 25.49999 | 28.74999 | 5.00000 | 18.74999 | 21.99999 | 23.99999 | 28.99999 | 12.00000 |
| christian.glb | 41.59999 | 22.49999 | 28.74999 | 5.00000 | 18.74999 | 18.00000 | 23.99999 | 27.99999 | 12.00000 |
| chyna.glb | 32.49999 | 16.50000 | 22.49999 | 5.00000 | 17.24999 | 17.99999 | 20.00000 | 23.99999 | 10.00000 |
| crash.glb | 41.59999 | 22.49999 | 28.74999 | 5.00000 | 17.25000 | 18.00000 | 23.99999 | 27.99999 | 12.00000 |
| d_lo_brown.glb | 41.59999 | 25.49999 | 28.74999 | 5.00000 | 17.25000 | 21.99999 | 23.99999 | 28.99999 | 12.00000 |
| d_von_dudley.glb | 41.59999 | 28.49999 | 28.74999 | 5.00000 | 17.25000 | 21.99999 | 23.99999 | 28.99999 | 12.00000 |
| dean_malenko.glb | 41.59999 | 25.49999 | 28.74999 | 5.00000 | 17.25000 | 21.99999 | 23.99999 | 28.99999 | 12.00000 |
| eddie_guerrero.glb | 41.59999 | 22.49999 | 28.74999 | 5.00000 | 18.74999 | 18.00000 | 23.99999 | 27.99999 | 12.00000 |
| edge.glb | 41.59999 | 22.49999 | 28.74999 | 5.00000 | 18.74999 | 18.00000 | 23.99999 | 27.99999 | 12.00000 |
| essa_rios.glb | 41.59999 | 22.49999 | 28.74999 | 5.00000 | 18.74999 | 18.00000 | 23.99999 | 27.99999 | 12.00000 |
| faarooq.glb | 41.59999 | 28.49999 | 28.74999 | 5.00000 | 17.25000 | 22.99999 | 23.99999 | 28.99999 | 12.00000 |
| steve_austin.glb | 41.60000 | 25.50000 | 28.75000 | 5.00000 | 17.25000 | 22.00000 | 24.00000 | 29.00000 | 12.00000 |
| legacy/aki_man_2x.glb | 41.60001 | 25.50000 | 28.75000 | 0.00000 | 18.75000 | 22.00000 | 25.00000 | 29.00000 | 11.00000 |

</details>

<details>
<summary>Joints 10–19</summary>

| Model GLB | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| aki_man.glb | 10.00000 | 21.00000 | 20.00000 | 22.00000 | 25.00000 | 21.75000 | 21.00000 | 11.00000 | 10.00000 | 20.00000 |
| al_snow.glb | 10.00000 | 19.50000 | 19.99999 | 21.99999 | 23.99999 | 21.75000 | 19.50000 | 12.00000 | 10.00000 | 19.99999 |
| albert.glb | 10.00000 | 20.99999 | 21.99999 | 22.99999 | 23.99999 | 21.75000 | 20.99999 | 12.00000 | 10.00000 | 21.99999 |
| andre_the_giant.glb | 10.00000 | 22.49999 | 21.99999 | 22.99999 | 28.99999 | 21.75000 | 22.49999 | 14.00000 | 10.00000 | 21.99999 |
| big_boss_man.glb | 10.00000 | 20.99999 | 21.99999 | 24.99999 | 23.99999 | 21.75000 | 20.99999 | 12.00000 | 10.00000 | 21.99999 |
| bradshaw.glb | 10.00000 | 20.99999 | 21.99999 | 22.99999 | 23.99999 | 21.75000 | 20.99999 | 12.00000 | 10.00000 | 21.99999 |
| british_bulldog.glb | 10.00000 | 19.50000 | 19.99999 | 21.99999 | 23.99999 | 21.75000 | 19.50000 | 12.00000 | 10.00000 | 19.99999 |
| buh_buh_ray_dudley.glb | 10.00000 | 20.99999 | 21.99999 | 21.99999 | 23.99999 | 21.75000 | 20.99999 | 12.00000 | 10.00000 | 21.99999 |
| bull_buchanan.glb | 10.00000 | 19.50000 | 19.99999 | 24.99999 | 24.99999 | 21.75000 | 19.50000 | 12.00000 | 10.00000 | 19.99999 |
| cactus_jack.glb | 10.00000 | 22.49999 | 21.99999 | 22.99999 | 28.99999 | 21.75000 | 22.49999 | 14.00000 | 10.00000 | 21.99999 |
| chris_benoit.glb | 10.00000 | 19.50000 | 19.99999 | 21.99999 | 23.99999 | 21.75000 | 19.50000 | 12.00000 | 10.00000 | 19.99999 |
| chris_jericho.glb | 10.00000 | 19.50000 | 19.99999 | 21.99999 | 23.99999 | 21.75000 | 19.50000 | 12.00000 | 10.00000 | 19.99999 |
| christian.glb | 12.00000 | 19.49999 | 16.00000 | 18.00000 | 23.99999 | 20.99999 | 19.49999 | 12.00000 | 12.00000 | 16.00000 |
| chyna.glb | 11.00000 | 13.50000 | 13.00000 | 17.99999 | 20.00000 | 18.00000 | 13.50000 | 10.00000 | 11.00000 | 13.00000 |
| crash.glb | 12.00000 | 19.49999 | 16.00000 | 18.00000 | 23.99999 | 20.99999 | 19.49999 | 12.00000 | 12.00000 | 16.00000 |
| d_lo_brown.glb | 10.00000 | 19.50000 | 19.99999 | 21.99999 | 23.99999 | 21.75000 | 19.50000 | 12.00000 | 10.00000 | 19.99999 |
| d_von_dudley.glb | 10.00000 | 19.50000 | 19.99999 | 21.99999 | 23.99999 | 21.75000 | 19.50000 | 12.00000 | 10.00000 | 19.99999 |
| dean_malenko.glb | 10.00000 | 19.50000 | 19.99999 | 21.99999 | 23.99999 | 21.75000 | 19.50000 | 12.00000 | 10.00000 | 19.99999 |
| eddie_guerrero.glb | 12.00000 | 19.49999 | 16.00000 | 18.00000 | 23.99999 | 20.99999 | 19.49999 | 12.00000 | 12.00000 | 16.00000 |
| edge.glb | 12.00000 | 19.49999 | 16.00000 | 18.00000 | 23.99999 | 20.99999 | 19.49999 | 12.00000 | 12.00000 | 16.00000 |
| essa_rios.glb | 12.00000 | 19.49999 | 16.00000 | 18.00000 | 23.99999 | 20.99999 | 19.49999 | 12.00000 | 12.00000 | 16.00000 |
| faarooq.glb | 10.00000 | 19.50000 | 19.99999 | 22.99999 | 23.99999 | 21.75000 | 19.50000 | 12.00000 | 10.00000 | 19.99999 |
| steve_austin.glb | 10.00000 | 19.50000 | 20.00000 | 22.00000 | 24.00000 | 21.75000 | 19.50000 | 12.00000 | 10.00000 | 20.00000 |
| legacy/aki_man_2x.glb | 10.00000 | 21.00001 | 20.00000 | 22.00000 | 25.00000 | 21.75000 | 21.00001 | 11.00000 | 10.00000 | 20.00000 |

</details>

## Radius API and ownership

```ts
interface HitRadiiOptions {
  readonly rootScale?: number
}

numericHitRadii(buffer: ArrayBuffer, options?: HitRadiiOptions): readonly number[]
loadModelHitRadii(path: string, options?: HitRadiiOptions, bytes?: ClipBytes): Promise<readonly number[]>
loadModelHitRadii(path: string, bytes: ClipBytes): Promise<readonly number[]>
```

- The old one-argument numeric call and the existing `(path, bytes)` loader overload read authored space. Both development entry points explicitly request `{ rootScale: COMBAT_MODEL_ROOT_SCALE }`. Export the shared `0.01` constant from the plain TypeScript skeleton module and use it for the renderer’s current metres-per-game-unit constant. No dependency on Babylon enters the model reader or game modules.
- In normalized mode, identify one pelvis from the joints of the skins actually used by meshes through `jointNames[0]` / `modelBoneNames[0]`. Follow the parent map to the same authored scene root used by `CombatCharacterRig`. Reject missing or ambiguous roots, invalid target scale, negative or nonuniform scales, tilted roots and sheared matrices. Accept TRS or a decomposable matrix that meets the renderer’s uniform-scale/yaw criteria. Use the detected positive uniform scale with the renderer’s `1e-9` component tolerance and yaw-only convention. For arbitrary supported yaw, preapply the inverse root yaw to each world-space skinned vertex before reducing X/Z bounds. Apply the scale factor once to the extents or to the coordinates. For this inventory, multiplying the raw vector by the factor gives the same result. The existing rigid skin rule, joint multipliers and frozen 19-value return shape still apply. [Skeleton order](../../src/data/combat/skeleton.ts) · [Numeric reader](../../src/data/combat/hitRadii.ts) · [Renderer root validation](../../src/renderer/CombatCharacterRig.ts)
- Cache successful normalized vectors by repository model path in a `Map<string, readonly number[]>` at the tool-session resource boundary. Coalesce pending loads with a separate path-to-promise map, drop rejected entries for retry, and bind shared work to the tool lifecycle rather than any one slot’s superseded request. Keep raw diagnostic reads outside that normalized cache. Share a lazy, in-flight GLB byte read across the numeric decoder and each scene’s `loadCharacterContainer(scene, new Uint8Array(buffer))`. Babylon still caches parsed containers per scene and clones bones per slot. Use a per-tool abort controller, and release caches on exit. This avoids duplicate cold downloads while allowing a 2P/4P scene rebuild to reuse model bytes. [Current renderer cache](../../src/renderer/CombatCharacterViews.ts) · [Strict match resource loader](../../src/data/combat/matchDevFixture.ts) · [Match scene byte loader](../../src/renderer/MatchArenaScene.ts)
- Make `StrikePreview` accept the same `(w: Wrestler) => readonly number[]` provider that `StrikeCombatOptions` and `Strikes` already accept. Migrate `TurnbuckleOptions.radii` to the same callback and pass `radii(w)` and `radii(target)` at dive contact. Keep arrays read-only and fixed for each simulation update. Numeric preparation must resolve all starting participant arrays before any combat run starts. Build the lookup from slot index to effective model path and cache vector. A missing slot/vector indicates a preparation error and should name the slot/path. [StrikePreview](../../src/ui/combat/strikePreview.ts) · [StrikeCombat](../../src/game/combat/strikeCombat.ts) · [Strikes](../../src/game/combat/strikes.ts) · [Turnbuckle](../../src/game/combat/turnbuckle.ts) · [Match bootstrap](../../src/ui/combat/matchBootstrap.ts)
- Use `setHitRadii(index, radii)` on `CombatCharacterViews`, `CombatDebugScene` and `MatchArenaScene`. Keep the slot vector available independently of an instantiated rig so the skeleton fallback can draw the same circles. Multiply radii by 0.01 at the presentation boundary. Put radius readback in existing dev inspection for both skinned and fallback joints and verify one circle’s actual world-space size. Change Fixture & Movesets provenance to list the normalization mode and each participant’s source path. [Shared character views](../../src/renderer/CombatCharacterViews.ts) · [Debug scene](../../src/renderer/CombatDebugScene.ts) · [Arena scene](../../src/renderer/MatchArenaScene.ts) · [Fixture snapshots](../../src/ui/combat/matchDevSnapshots.ts)

| Entry point | Participant profiles | Default GLB / radius assignment |
| --- | --- | --- |
| CombatSandbox | P1 The Rock, P2 Steve Austin, P3 Undertaker, P4 Kane | P1/P3/P4 have no bundled counterpart. Retain approved §33 D4’s Austin stand-in for all slots. P2 uses his own Austin GLB. `aki_man.glb` is an explicit selector choice, including for the three stand-ins. |
| Match Dev Tool | P1 Steve Austin, P2 AKI Man | Strict `steve_austin.glb` and rebuilt `aki_man.glb`, respectively. Both still use Austin’s donor slot assignments and each has its own profile, rig and radii. Missing bytes or normalization failures produce a named launch error. |

Historical local-main §§44–47 used rebuilt AKI Man for the three Sandbox stand-ins, and removed the duplicate legacy export once its tests moved off it. Those earlier results established the two head sizes, the 5 cm Neck and the 142/148 cm kick pair. This branch has four Austin defaults, all 23 selectable meshes, two development entry points and additional Packages A–J coverage. The current approvals and measured setup take precedence here. [Sandbox defaults](../../src/ui/CombatSandbox.vue) · [Match participants](../../src/data/combat/matchDevFixture.ts) · [Roster availability test](../../tests/combat/rigAudit.test.ts)

### Live model selection

Retain live swaps without a match reset. Record requested and committed model paths per slot. A Sandbox model request made during play pauses at the current completed tick and resets the real-time clock accumulator. Resolve the numeric vector and stage the rig import while Step and Resume are gated, then commit the effective path/vector and matching rig/overlay at that tick. Leave playback paused for explicit Resume. Reset during a load invalidates the pending request and uses the last committed paths. During a pending swap the previous model remains effective, or the slot shows the skeleton with the previous effective vector while the renderer is staging. Ignore stale completions with per-slot generations plus the scene identity. Failed numeric reads or Babylon imports retain the previous effective vector, expose the failed requested path for retry and show the per-slot skeleton fallback. Step and Resume become available with the previous collision geometry. No partial swap can influence a hit on wall-clock timing. Record each successful swap’s slot, path and completed tick for deterministic replay with the same seed, starting models and inputs. The same transaction serves movement-only preview overlays. Reinitialize a resized scene from committed active slots, reuse prepared resources on Reset and clean up on Exit or unmount. [Model controls and resets](../../src/ui/CombatSandbox.vue) · [Existing renderer generations](../../src/renderer/CombatCharacterViews.ts) · [Match launch and disposal](../../src/ui/MatchDevTool.vue)

A reset-only change would keep one vector per slot for an entire run, but the selected mesh and gameplay overlay could disagree until reset. Applying a new vector on whichever live tick a fetch completes would make the change depend on IO latency. A paused commit makes the tick explicit and permits live in-place swaps.

### Legacy export

Retain the 94,792-byte file as a test-only fixture. It provides byte-accurate evidence for the `91.52001` cm raw pelvis, zero Neck, legacy/new hit regressions and the approved renderer rebuild. Remove the live paths in both development tools and their provenance. Exclude the historical fixture from the runtime asset glob, which currently includes the legacy directory. Dropping the file would save roughly 95 kB in the checkout and avoid accidental reuse, but would make comparisons require recovering an external historical Git object or synthesizing an approximation. The branch already has the fixture and a hash gate. [Fixture hash test](../../tests/combat/rigAudit.test.ts) · [Asset registry](../../src/data/assets.ts) · [Historical export](../../assets/characters/models/legacy/aki_man_2x.glb)

## Reach and regression measurements

I replayed the original state handlers with real clips at 30 Hz, changing only the vectors reaching the two contact call sites. In the Node sweeps, distances are initial horizontal body-origin separation in game centimetres. Unless noted, P1 starts at `(0, 90, -206)` facing +Z, P2 stands opposite at `z = -206 + d` facing P1, both start in ring stance, seed is 42, and the RNG draw is pinned to 999 for stable reactions. I bracketed endpoints via 1 cm position sampling and bisection. The labels “legacy” and “normalized” below mean shared raw legacy radii and per-model normalized Austin radii respectively, with mixed Austin/AKI samples specified separately. Endpoints are for these fixtures. Off-axis poses, guard updates, target motion and ring constraints can all change them.

### Contact and move selection

`jointStrikeConnects` compares the horizontal X/Z distance between an eligible 1-based strike joint and receiver pelvis (1) or head (5) with the sum of their radii. It includes equality and separately requires attacker joint Y between the lowest target joint and 180 cm above it. For example, an Austin right forearm against a pelvis has a 61.10 cm sum versus the legacy 137.72 cm. A right lower leg against a pelvis has 63.60 cm versus 139.92 cm. These sums are distances between joints at the sampled frame. Origin reach includes animated offsets and root motion. Candidate state/location, engagement, the 460 cm strike-candidate filter, move selection, active windows and the 30 Hz ordering all precede contact. Normalization changes the final joint comparison. In particular, the standing tap’s 100 cm initial pelvis range split stays in place. [Joint contact](../../src/game/combat/strikeGeometry.ts) · [Strike resolution](../../src/game/combat/strikes.ts) · [Move selection](../../src/game/combat/attackSelection.ts) · [Running input](../../src/game/combat/strikeInput.ts)

| Scenario and numeric clip | Legacy last hit | Normalized last hit | Last-hit frame (legacy / normalized) | Integer hit / miss pair for normalized |
| --- | ---: | ---: | --- | --- |
| Rock Front Kick 01, weak tap or forced 174 / 13116 | 224.4221 | 147.6074 | 9 / 9 | 147 / 148 |
| Rock Elbow Strike, forced 172 / 13093 | 235.6210 | 157.0339 | 10 / 10 | 157 / 158 |
| Rock Standing Clothesline 01, forced 190 / 15030 | 269.1080 | 204.7639 | 18 / 18 | 204 / 205 |
| Austin Punch, forced 188 / 15198 | 232.5435 | 167.4658 | 17 / 17 | 167 / 168 |
| Running Shoulder Block, forced 192 / 15256 | 300.6381 | 225.7445 | 14 / 14 | 225 / 226 |
| Running Back Elbow Smash 01, forced 194 / 15265 | 292.2616 | 211.5959 | 10 / 10 | 211 / 212 |
| Austin Body Punch, forced 172 / 13095 against AKI Man | 220.9750 | 158.9734 | 9 / 9 | 158 / 159 |
| Rock Clothesline from real run, 196 / 15306 | 431.5594 | 354.9710 | 12 / 12 | 354 / 355 |

The running 196 row uses a northeast diagonal. Start P1 at `(-190, 90, -190)` yaw 45°, P2 at distance `d` on that ray facing 225°, hold Up+Right, tap C-Down, advance eight further updates, tap B, then release directions. A cardinal run produced the same normalized limit and hit through 436 cm with legacy near the far rope, illustrating why the test fixes the approach.

The forced slots hold the move family fixed beyond its ordinary input-selection limit. For example, a neutral weak B tap from 157 cm selects 174, so 157.0339 cm is the geometry limit for an already selected 172, not its input range. The standing 190 selection also uses the near branch. Try both the real selection and direct geometry calibration in Stage 2. With normalized AKI Man attacking Austin, the measured 172 and 190 maxima are 158.6218 and 203.7507 cm. The other way around gives 157.0339 and 204.7639 cm at displayed precision. For Austin attacking AKI Man, forced 188 and neutral B 174 round to the same maxima as Austin against Austin. Rock’s forced 190 at 204 cm is an asymmetric calibration point. It hits with Austin as the attacker model and misses with AKI Man as the attacker model against Austin.

I confirmed the Front Kick with real Chromium keyboard input (`Escape`). Seed the same face-to-face poses at 142 cm and 148 cm, with the other Sandbox wrestlers out of contact range. Both inputs select 174 / 13116. At **142 cm**, both modes hit once on clip frame 9 and Austin’s health becomes **252**. At **148 cm**, legacy hits on frame 9 for 3 health and normalized runs through the window with **zero dispatches and 255 health**. The initial origin separation is exactly 142 or 148 cm. At 142, the pelvis-to-pelvis distance on contact is 126.7474 cm. [Existing keyboard and combat fixture helpers](../../tests/browser-combat/strike-counter.spec.ts)

### Reviewed counters and paired playback

For an isolated forced-slot sweep, start P1 at `z = -100` and P2 at `z = -100 + d`. Hold R from the update after attack frame 7 for Elbow Strike or frame 15 for Standing Clothesline. With these same ready states, the last initial separations that still dispatch a counter are **246.5714 → 167.8307 cm** for 172 → 180 and **279.0523 → 214.4713 cm** for 190 → the clothesline counter. At each upper endpoint contact occurs on frame 10 or 18 respectively. These are guard-and-contact sweep limits for a forced slot and this opponent facing. The browser input has its own near-slot selection gate.

| Existing Chromium fixture | Actual result with either radius set |
| --- | --- |
| Parry, 21 ArrowRight updates before weak B, then R at 13093 frame 7 | Rock is at `(16, 90, 110)` and Austin at `(110, 90, 110)` immediately before B (94.0000 cm origin separation, 93.4953 cm pelvis). R enters 76 on frame 8. Contact comes on frame 9 at 56.8765 cm between pelvises, completed tick 30 enters 101/100 with 15347/15346. Guard input and existing position assertions stay as written. |
| Austin Punch follow-up after slot 180 | The paired release arms slot 188 / 15198 at the same endpoint. Its separate contact comes at clip frame 16, 107.5022 cm pelvis separation, and Rock goes from 255 to 249 health. It adds one strike dispatch after the one paired dispatch. The real-clip unit starting at 66 cm also hits once on frame 16 after the counter. |
| Standing Clothesline 01, same 21-update walk, hold B for seven updates then A for one, R at 15030 frame 15 | Contact comes on frame 17 at 51.2973 cm pelvis separation. At completed tick 45 the pair plays 15021 frame 0 / 15020 frame 1 in 101/100. At completed tick 79 it reaches 73/72, 15023/15022 frame 0, with one paired effect. Original rope-break and open-mat hold advance checks still pass. |
| Heavy strike rope-fall branch | The setup from Rock `(-34, 90, 124)` at 25° and Austin `(0, 90, 199)` at 205° still produces slot 186 / 15154 **Diving Clothesline**, an ordinary strong strike. It hits on clip frame 13 at 41.4938 cm pelvis separation and enters the backward fall 112 / 12144 at completed tick 23. The forward fall from run bits is independent of strike radii. |

The radius gate decides whether a guard ever sees contact and on which frame. After dispatch, the paired placements, damage, release, submission hold and rope break use their existing state and placement rules. The automatic Punch is a fresh single-strike test with both current participant vectors, so preserve its separate hit assertion. [Guard and contact](../../src/game/combat/strikes.ts) · [Counter pairing](../../src/game/combat/strikeCounters.ts) · [Reviewed browser counter and rope cases](../../tests/browser-combat/strike-counter.spec.ts) · [Open-mat renderer counter case](../../tests/browser-combat/skinned-renderer.spec.ts) · [Real-clip unit cases](../../tests/combat/strikeClips.test.ts)

### Positional dives

States 121, 123, 122 and 117 share the `Turnbuckle.diving` hit test. The first strike byte selects the joint list. The branches currently select slots 256/257 for standing in-ring, 261/262 for downed in-ring, 263/264 for ringside and 271 for the apron. The four preview profiles have no playable 262 assignment, so the 261 fallback applies even in Special! where 262 is unavailable. Other slots in 256–271 have no route to `Turnbuckle.diving` today. For example, 265/266 are assigned on the roster but the launch selector never picks them. The Match Dev Tool uses Austin’s same slot assignments for both players. Radii affect whether and when the first flight contact dispatches. Aim joint, yaw clamp, profile jump factor, travel cap, flight samples, landing and miss effects come from the existing handlers. The open-ended flight may check the last animation sample several times as the player descends. [Launch and flight](../../src/game/combat/turnbuckle.ts) · [Strike-list mapping](../../src/game/combat/strikeGeometry.ts)

The following sweep calls the real launch and update handlers with slot selection fixed. For reproducibility, the turnbuckle base is `(193, 90, 193)` before applying perch location code 4. The receiver origin lies on ray 225° for in-ring or 45° for outside, at yaw 180° relative to that ray, with floor height for outside and posture code 20 for downed targets. Apron base is `(0, 90, 265)`, target on ray 0° facing in from floor height. Flight yaw clamps are 40°, 110° and 20° respectively. Sweep limits are 20–460 cm in-ring, 70–340 cm outside and 51–235 cm apron. The table gives contact bands inside those limits, using 2 cm sampling and bisection around flips. An interval touching the scan limit may extend beyond it. Reported transitions bracket sampled flips to within 0.00004 cm. The profile still determines travel even on the same Austin model.

| Profile | Slot | Clip | Legacy hit band | Normalized hit band |
| --- | ---: | ---: | --- | --- |
| The Rock | 256 | 16566 | 20.0000–443.3982 | 44.3921–370.9990 |
| The Rock | 261 | 16643 | 20.0000–460.0000 | 20.0000–383.1415 |
| The Rock | 263 | 16566 | 70.0000–340.0000 | 122.3912–340.0000 |
| The Rock | 264 | 16643 | 70.0000–340.0000 | 70.0000–127.1627, 133.2860–340.0000 |
| The Rock | 271 | 16820 | None | None |
| Steve Austin | 256 | 16566 | 20.0000–443.3982 | 44.3921–370.9990 |
| Steve Austin | 257 | 16572 | 20.0000–460.0000 | 95.5988–447.5161 |
| Steve Austin | 261 | 16635 | 20.0000–455.9215 | 20.0000–372.9146 |
| Steve Austin | 263 | 16566 | 70.0000–340.0000 | 122.3912–340.0000 |
| Steve Austin | 264 | 16602 | 70.0000–340.0000 | 70.0000–115.6765, 133.3158–340.0000 |
| Steve Austin | 271 | 16820 | None | None |
| Undertaker | 256 | 16572 | 20.0000–460.0000 | 95.5988–410.0161 |
| Undertaker | 261 | 16643 | 20.0000–431.1022 | 20.0000–345.6415 |
| Undertaker | 263 | 16566 | 70.0000–340.0000 | 122.3912–337.9990 |
| Undertaker | 264 | 16635 | 70.0000–340.0000 | 70.0000–335.4146 |
| Undertaker | 271 | 16820 | None | None |
| Kane | 256 | 16581 | 20.0000–460.0000 | 44.6777–378.5082 |
| Kane | 261 | 16635 | 20.0000–455.9215 | 20.0000–372.9146 |
| Kane | 263 | 16581 | 70.0000–340.0000 | 122.8822–340.0000 |
| Kane | 264 | 16602 | 70.0000–340.0000 | 70.0000–115.6765, 133.3158–340.0000 |
| Kane | 271 | 16820 | None | None |

The same launch sweep with both strict Match Dev profiles uses their donor slots and distinct model arrays.

| Attacker → receiver | Slot | Clip | Legacy hit band | Normalized hit band |
| --- | ---: | ---: | --- | --- |
| Austin → AKI Man | 256 | 16566 | 20.0000–443.3982 | 44.3921–370.9990 |
| Austin → AKI Man | 257 | 16572 | 20.0000–460.0000 | 95.5988–447.5161 |
| Austin → AKI Man | 261 | 16635 | 20.0000–455.9215 | 20.0000–372.9146 |
| Austin → AKI Man | 263 | 16566 | 70.0000–340.0000 | 122.3912–340.0000 |
| Austin → AKI Man | 264 | 16602 | 70.0000–340.0000 | 70.0000–117.2614, 133.3158–340.0000 |
| Austin → AKI Man | 271 | 16820 | None | None |
| AKI Man → Austin | 256 | 16566 | 20.0000–443.3982 | 44.3921–369.9963 |
| AKI Man → Austin | 257 | 16572 | 20.0000–460.0000 | 95.5988–447.5161 |
| AKI Man → Austin | 261 | 16635 | 20.0000–455.9215 | 20.0000–371.6377 |
| AKI Man → Austin | 263 | 16566 | 70.0000–340.0000 | 122.3912–340.0000 |
| AKI Man → Austin | 264 | 16602 | 70.0000–340.0000 | 70.0000–115.6765, 133.3158–340.0000 |
| AKI Man → Austin | 271 | 16820 | None | None |

Use these points to anchor the dive regression cases.

- Rock slot 256 / 16566 at 40 cm hits with legacy and misses with normalized, and at 45 cm hits with normalized. At the far edge, 370 / 371 cm is a normalized hit/miss pair, and legacy still hits at 371 cm. At 235 cm the normalized contact is one frame later (20 versus 19), with travel capped at 220 cm and the same landing. This demonstrates both the short overshoot and the far reach changes.
- Rock slot 261 / 16643 at 383 / 384 cm hits/misses normalized while legacy hits both. Austin slot 264 / 16602 has a normalized miss pocket between about 115.6765 and 133.3158 cm. At 125 cm it misses normalized and hits legacy, and at 134 cm it hits with either set.
- Slot 271 / 16820 produced no hit in the tested apron band for either vector, including Rock against upright and lying targets at offsets −40, 0 and +40 cm off the aim ray. Keep the existing apron launch and landing test and add a separate asymmetric-vector dive hit test under 256. The table does not set a global reach cap for 271 outside those poses.
- In Chromium, the existing real corner climb/taunt/dive case asserts slot 256 launch and return to stance. Add an explicit receiver state, health and exact-once effect assertion in a controlled dive contact configuration. The current `ringPositions.test.ts` uses zero bounds for its dive launch/land cases. Preserve those as trajectory controls.

### Grab contact and indirect coupling

`grabContacts` uses horizontal pelvis separation at most **96 cm**, facing within **80°**, and animated hands against the target pelvis, upper body and head. Each hand’s acceptance radius is `33 × 0.8 + distanceXZ(pelvis, hand) / 2`, where 33 is the push-out body radius. It has its own state, rope-sector and surface filters and reads no model radii. Front, back, corner, apron and standing-L grab-counter setup therefore keep their existing contact bands. An earlier strike or dive can still change a target’s location, eligibility or posture before a later grab. The grab decision can also divert to a standing strike when B interrupts its tap/hold choice. That branch subsequently uses the strike radius gate. [Grab contacts and lock-up setup](../../src/game/combat/frontLockup.ts) · [Body collision constant](../../src/game/combat/collision.ts) · [Grab input branch](../../src/game/combat/grapples.ts) · [Current grab boundary tests](../../tests/combat/grapples.test.ts)

## Existing test impact and Stage 2 verification

The differential run substituted normalized arrays only where the initial runtime used the raw legacy vector. It exercised the existing test bodies through Vite transforms held outside the worktree. It kept raw-loader assertions as controls and let synthetic fixtures supply their own numbers. This isolates the balance change from the Stage 2 API, UI and asset lifecycle work.

### Unit tests

The full differential Vitest suite passed **794/794 across 50 files**. No existing unit case needs a new starting distance or hit outcome. Stage 2 updates the hit-radius reader and prepared-fixture contracts and migrates their callers.

| Existing file and cases | Stage 2 edit and expected result |
| --- | --- |
| [hitRadii.test.ts](../../tests/combat/hitRadii.test.ts), “loads rebuilt AKI Man, Steve Austin, and the legacy hit-size fixture with model-specific radii” | Preserve raw diagnostics, the current synthetic scale and blended-weight cases, and the old loader overload. Add both normalized roster assertions (41.6 pelvis, 5 Neck, 18.75 vs 17.25 head) and the legacy normalized assertion (41.6 pelvis, Neck 0). Exercise invalid/nonuniform/missing roots, a yaw-plus-scale synthetic asset, immutable vectors, two distinct model cache entries, concurrent same-path reuse and retry after rejection. |
| [rigAudit.test.ts](../../tests/combat/rigAudit.test.ts), 23-model parameterized rig check and legacy 2× hash check | Require finite positive normalized values for every joint across the roster, Neck `~5` individually and plausible pelvis bounds with Chyna and Cactus Jack extrema. Rename the legacy fixture description to historical regression evidence and retain its byte/hash check. |
| [matchDevFixture.test.ts](../../tests/combat/matchDevFixture.test.ts), “resolves the authored players, their shared donor, and exactly 367 distinct Form L clips” and “reads active strike, taunt and positional dive move identities” | Replace the shared 19-element/91.52 cm contract with two frozen per-model vectors indexed by path. Assert Austin's 17.25 cm and AKI Man's 18.75 cm head bounds from their actual paths and preserve 367 startup clips. Add malformed/missing model and abort checks with named paths. The active move identity behavior requires only the constructor migration. |
| [matchBootstrap.test.ts](../../tests/combat/matchBootstrap.test.ts), “uses the same 79 leaves and clip selection as the preview with separate mutable matches” | Compare per-slot lookup, two-vs-four preparation, bounds independence between runs and reuse of immutable cached vectors on reset. Keep both `±110` Match Dev origins, the 79-leaf assertion and effect-hook test. |
| [strikeClips.test.ts](../../tests/combat/strikeClips.test.ts), real parry 180 → 188, four yaw cases of 190’s counter, rejected missing placement, and actual standing A+B input | Move its preview fixtures to normalized Austin radii. Keep parry test’s 66 cm start, existing follow-up damage and paired assertions. The yaw cases inject the pair directly and still make one paired effect and one wrench. Add the 142/148 cm Front Kick and running thresholds above with real clips. Add 190 at 204/205 cm with the slot fixed and 188 at 167/168 cm as direct reach checks. |
| [taunts.test.ts](../../tests/combat/taunts.test.ts), “deducts 10 Spirit and cancels completion rewards when a strike interrupts state 27” | Use normalized radii and keep the interrupt and Spirit assertions at their existing fixture spacing. |
| [backCornerCounter.test.ts](../../tests/combat/backCornerCounter.test.ts) and [grappleResources.test.ts](../../tests/combat/grappleResources.test.ts) | Change legacy-backed preview setup to normalized Austin. Keep all grapple distances, missing-resource checks and placement assertions. |
| [ringPositions.test.ts](../../tests/combat/ringPositions.test.ts) | Wrap existing 0/60-radius controls in providers. Keep the floor/apron 219 fresh guard case and original 16566, 16643, 16602 and 16820 launch and landing tests. Add 256 at 370/371 cm, 261 at 383/384 cm, 264 at 125/134 cm and verify contact frame/state, damage once, unchanged flight/landing on hit vs miss and that both actors’ radii callbacks are used. Add an asymmetric attacker/target check with Chyna and Cactus Jack (or deliberately distinct synthetic vectors) that fails when the same vector is passed for both. |
| [apronLockupM9.test.ts](../../tests/combat/apronLockupM9.test.ts), [counterEndings.test.ts](../../tests/combat/counterEndings.test.ts), [matchArenaScene.test.ts](../../tests/renderer/matchArenaScene.test.ts) | Update constructor/setter call shapes with their existing synthetic numbers. In the renderer test give both slots different lists and assert the 0.01 world conversion and isolation. |
| [strikeExecution.test.ts](../../tests/combat/strikeExecution.test.ts), [strikeCounters.test.ts](../../tests/combat/strikeCounters.test.ts), [strikes.test.ts](../../tests/combat/strikes.test.ts), [strikeInput.test.ts](../../tests/combat/strikeInput.test.ts), [reversals.test.ts](../../tests/combat/reversals.test.ts), [mat.test.ts](../../tests/combat/mat.test.ts) | Keep the synthetic strike options, position and hit expectations. Their callbacks or directly invoked rules already isolate behavior from authored model sizes. |

### Chromium/WebGL tests

All **40/40** existing development tests passed the contact-only substitution under Chromium 1254/SwiftShader. None requires a spawn or approach change for the Austin default. I separately replayed the existing counter and rope-fall inputs with both vectors and confirmed the identical contact frames in the table above. The proposed provenance and lifecycle tests below exercise changes beyond the differential run.

| Existing test / group | Exact Stage 2 delta |
| --- | --- |
| [strike-counter.spec.ts](../../tests/browser-combat/strike-counter.spec.ts), “real combat input reaches both reviewed counters and their links” and “real weak grab plays the selected front grapple and a distant grab misses” | Keep the 21-update walk and both guard timings. Remove the obsolete “Debug skeletons use AKI Man hit bounds.” suffix from the two counter assertions and the front-grapple effect assertion, and assert the visible per-slot model/radius provenance separately. Add the independent real-B 142 cm hit / 148 cm miss case, with P1 `(0, 90, -206)`, receiver `(0, 90, -64/-58)`, opposite yaws, other slots out of range and exact health/dispatch checks. |
| [strike-counter.spec.ts](../../tests/browser-combat/strike-counter.spec.ts), “real grapple input knocks a wrestler down, runs both get-up phases and allows another attack”, “running with over-the-top bits and a heavy strike produce both rope falls in WebGL”, and “real corner Run climbs to a perch, taunts, dives and can cancel back into the ring” | Keep the post-get-up strike, both rope-fall setups and the climb/taunt/launch fixture. The damaged receiver, backward-fall clip and return to stance already pass with normalized radii. Add a separate controlled near/far dive case with health and dispatch checks, keeping the existing trajectory case intact. |
| [skinned-renderer.spec.ts](../../tests/browser-combat/skinned-renderer.spec.ts), “Form L aligns at the 15020/15021 counter snap and through the 15022/15023 hold” | Keep the original 21-step approach translated −100 cm in Z, guard timing, four pose checkpoints and original tolerances. |
| [skinned-renderer.spec.ts](../../tests/browser-combat/skinned-renderer.spec.ts), “four independent Austin rigs render from one GLB request”, “model selection hot-swaps and reuses cached GLBs without a match reset”, and “overlay toggles and a failed model request fall back per player and allow retry” | Keep one cold Austin request and independent rig IDs. At tick 7 swap P1 to AKI Man and assert the P1 head circle grows from 0.1725 to 0.1875 m while the other three remain Austin. Add a rapid P1 choice race and a failed P3 request exercising retained effective collision and fallback. Assert same-path reuse in another slot, fixed commit tick while paused, retry, no stale completion, correct state after Reset and no extra decode/fetch on a warm switch. At 204 cm on the straight reach fixture, force Rock’s 190 once per model to prove the swap changes collision as well as circle size. Assert Austin hits and AKI Man misses against a static Austin model. |
| [match-dev-tool.spec.ts](../../tests/browser-combat/match-dev-tool.spec.ts), “runs real P1 combat, preserves neutral Idle turns and gates Controller 2 through explicit rejoin”, and “commits authored pinfall and submission results, prefers named gaps and replays a reset identically” | Keep the `x > 12` approach predicate and deterministic 21-update walk respectively. Both still hit AKI Man. Keep the reset’s exact comparison and all terminal-result assertions. |
| [match-dev-tool.spec.ts](../../tests/browser-combat/match-dev-tool.spec.ts), “loads strict RAW assets with two skinned rigs and the approved alignment, lighting and camera”, “allows Exit while a strict asset waits and names a failed RAW asset”, and “freezes gameplay at Start and keeps HUD, all developer panels and both audio switches independent” | Check both independent radius circles with Hit Bounds on, one request per character GLB, both effective paths in Fixture & Movesets, and a named model failure with an operable Exit. Existing RAW failure, overlays, stage/camera and pause checks stay. |
| [multiplayer-input.spec.ts](../../tests/browser-combat/multiplayer-input.spec.ts), “a rendered mode rebuilds for participant changes and a disconnect cancels an unresolved strike” | Preserve current positions and cancellation expectation. Add a 2P→4P→2P cycle with distinct committed model choices and per-slot overlays to catch stale radius mapping. Other multiplayer inputs do not depend on hit geometry. |

The other Chromium cases are lock-ups, pins, recovery/locomotion, input routing, scene placement and lifecycle cases. Their existing distance and effect assertions passed the differential run. Stage 1 used the recorded 15-test production baseline. Run the production gate against the Stage 2 build.

### Stage 2 file map

| Area | Files and changes |
| --- | --- |
| Numeric model resources | [hitRadii.ts](../../src/data/combat/hitRadii.ts) for options, validation, normalized model/byte caching and backward-compatible reads. [skeleton.ts](../../src/data/combat/skeleton.ts) for the shared scale. [assets.ts](../../src/data/assets.ts) to exclude the legacy fixture from the runtime URL glob. |
| Simulation composition | [turnbuckle.ts](../../src/game/combat/turnbuckle.ts) for the per-wrestler callback. [strikePreview.ts](../../src/ui/combat/strikePreview.ts) and [matchBootstrap.ts](../../src/ui/combat/matchBootstrap.ts) for path-to-vector dispatch and fresh per-run slot associations. Existing `StrikeCombat` and `Strikes` already take that provider. |
| Sandbox and Match Dev Tool | [CombatSandbox.vue](../../src/ui/CombatSandbox.vue) for default, selected and committed paths, shared resources, fixed-tick swap and status. [matchDevFixture.ts](../../src/data/combat/matchDevFixture.ts) for strict per-model preparation. [MatchDevTool.vue](../../src/ui/MatchDevTool.vue) to share lifecycle, install per-slot overlays and keep named load failures. [matchDevSnapshots.ts](../../src/ui/combat/matchDevSnapshots.ts) for per-participant provenance. |
| Viewer plumbing | [CombatCharacterRig.ts](../../src/renderer/CombatCharacterRig.ts) to share the scale constant. [CombatCharacterViews.ts](../../src/renderer/CombatCharacterViews.ts), [CombatDebugScene.ts](../../src/renderer/CombatDebugScene.ts) and [MatchArenaScene.ts](../../src/renderer/MatchArenaScene.ts) for per-slot arrays, shared byte input and numeric overlay readback. |
| Verification files | The unit and browser rows above list the edited or extended test files. Synthetic direct-rule controls in the final unit row require no edits. |
| Handoff | Record the approved change and final checks in [IMPLEMENTATION-DECISIONS.md](IMPLEMENTATION-DECISIONS.md) and [HANDOFF.md](../HANDOFF.md). Update the current fixture/radii contract in [MATCH-DEV-TOOL-CONTRACT.md](MATCH-DEV-TOOL-CONTRACT.md). |

Run the Stage 2 checks in this order.

1. Run focused Vitest around the numeric reader, fixture/bootstrap, real-clip strike and positional cases and renderer. Confirm legacy/new boundaries, cache load counts, correct attacker/target slot lookup and receiver health/state. Re-run all unit suites with `npm test -- --maxWorkers=2 --no-cache --no-fsModuleCache`.
2. Run `npm run typecheck` and a production build with `node node_modules/vite/bin/vite.js build --configLoader runner --outDir <temp-build-dir> --emptyOutDir`. Direct the production Playwright preview to that directory using a temporary external config. Expect the existing 15 production cases to pass.
3. Run `npm run test:browser:combat` with the installed Chromium executable and SwiftShader config. Require the 40 baseline scenarios plus the added reach cases, one character GLB request per distinct model on cold load, no unexpected page/console/HTTP/WebGL errors, and the existing pose and alignment gates. Deliberate failures get scoped assertions.
4. Check that both dev tools have zero legacy URL consumers, the fixture hash still matches, `src/game/` has no Babylon import, the grapple resource inventory remains audit-only and placement failures remain explicit. Compare source and test diffs to this file map. [Combat browser config](../../playwright.combat.config.ts) · [Production browser config](../../playwright.config.ts) · [Vitest config](../../vitest.config.ts)

## Decisions for approval

| Decision | Recommended default | Trade-off |
| --- | --- | --- |
| **CHAR-D1** | Explicit `{ rootScale: 0.01 }` with scale factor `0.01 / detectedAuthoredRootScale` and canonical yaw. Preserve raw reads and the two-argument bytes overload. | Raw remains available for auditing the old asset. Explicit normalized mode prevents a silent balance change for other callers. |
| **CHAR-D2** | Use one normalized path-keyed resource cache and a `radii(w)` provider for single strikes and all dives. Feed each slot’s same vector to `setHitRadii(index, radii)`. | Shared bytes avoid extra requests. Two different rigs can now change first contact time even with the same moveset and seed. |
| **CHAR-D3** | Keep the four Austin defaults from §33 D4 and use authored Austin/AKI in Match Dev Tool. Keep all 23 Sandbox choices. | Rebuilt AKI Man is available as an explicit alternative stand-in. Defaulting three slots to AKI Man would depart from the reviewed Austin presentation and change some reach margins. |
| **CHAR-D4** | Commit Sandbox swaps in-place at an explicit paused tick after validated resources. Persist selected paths across reset within the session, retain the effective vector on failure and record successful path changes. | This adds a pause when selecting during play. It keeps rendered bounds and collision in agreement and excludes asset load latency from simulation timing. |
| **CHAR-D5** | Keep the legacy file as historical regression evidence, outside the live bundle and production fixture paths. | About 95 kB stays in Git and provides a direct before/after control. Removing it would simplify the inventory but require external historical recovery for exact comparisons. |
| **CHAR-D6** | Keep existing approaches and guard schedules. Add Front Kick 142/148 keyboard and unit regressions plus the running, 190, 188 and dive hit/miss cases above. | Intended misses at farther distance become explicit. The recorded existing combos, counter transitions and lock-up timing remain useful controls. |
| **CHAR-D7** | Accept measured per-mesh shape including Cactus Jack and Chyna extremes. Preserve the 96 cm grab contact, BODY_RADIUS, joint rules, slot windows, placements and dive selectors. | Shape variation becomes meaningful after contact normalization. A separate balance or source investigation would be needed to cap shapes or add dive routing. |

## Reproducing the measurements

Run Node 22 from the repository root. Create a Vite middleware server with `configFile: false`, an external `cacheDir`, and aliases `@` → `src`, `#data` → `data`. Import `/src/data/combat/hitRadii.ts` through `ssrLoadModule`. For each GLB pass `Uint8Array.from(await readFile(path)).buffer` to the actual numeric adapter. Read the JSON chunk at byte 20 with length `DataView.getUint32(12, true)`. Find the mapped pelvis and the node whose `children` includes it. Validate the three root scales, log the raw and factor-scaled vectors, and count positive weights in each used primitive’s packed accessor respecting offsets and strides.

For the contact replay, load the authentic clips with the filesystem `ClipBytes` delegate. Use in-memory module transforms to replace `StrikePreview`’s shared strike closure and to make both Turnbuckle contact arguments take the respective participant vector. Feed an unmodified `Match` with `VirtualPad` inputs or a forced slot as specified in each row. Record the first `Strikes.contact` or `TurnbuckleOptions.diveHit` on each fresh run and scan the initial target position. After a boundary flip, bisect the bracket 16 times. To reproduce the suite comparison, apply the substitution only when the supplied vector is the raw 91.52 cm-pelvis legacy array. Choose normalized Austin by default and normalized AKI Man for the fixed AKI Man Match Dev profile. Keep result directories, caches and the transform script outside the checkout. The browser replay uses the real selectors, inputs and step button to confirm the guard and Front Kick points.
