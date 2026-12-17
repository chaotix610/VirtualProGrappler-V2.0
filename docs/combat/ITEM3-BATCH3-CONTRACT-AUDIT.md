# Item 3 Batch 3 pre-integration contract audit

Baseline `main` at `157fa638689c95c542f1d1ae1beb01b2ea41ed6a` in `audit-item3-batch3`. The data has gameplay timing for all 71 ground and 57 dive master/record pairs surveyed across the reference roster. Four ground opening receivers have `likely` placement. The dive handler uses a generic hit while the source calls for distinct downed-target reactions and automatic covers. [Handoff item 3](../HANDOFF.md#next-work-in-order)

## Baseline gate

Node v22.22.2, npm 10.9.7, Vitest 5.0.4, Vite 8.3.4, and Chromium revision 1254 (Chrome for Testing 158.0.8127.18).

| Command | Exit | Observed result |
| --- | ---: | --- |
| `[ -d node_modules ] \|\| npm install` | 0 | Dependencies were already present. |
| `npm run typecheck` | 0 | `vue-tsc --noEmit`, 0 errors. |
| `npx vitest run --maxWorkers=2` | 0 | 80/80 files, 1,532/1,532 tests, 182.58 s. This includes the 110 M10-08 runs and the 529 directed Singles certificates. |
| `npx vite build --outDir /tmp/vpg-codex-b3-baseline --emptyOutDir --manifest` | 0 | Built in 11.48 s. The 6,204 manifest entries have one entry point, `index.html`, with lazy `MatchSetup.vue` and `ProductionMatch.vue` imports. Zero matches for each of `CombatSandbox`, `MatchDevTool` or `HfsmEditor` in keys, sources, names or file names. Babylon core was 5,528.18 kB minified and 1,185.07 kB gzip, above the configured 4,000 kB warning threshold. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/home/chris/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome npm run test:browser:combat` | 0 | 65/65 passed using one worker (12.6 min). |

The 110 runs are the two M10-08 matrix tests' 50 CPU-vs-CPU and 60 scripted-human-vs-CPU executions, including deterministic repeats. The 529 certificates are the 23 × 23 directed actor/opponent startup-union checks inside one test. [Replay matrix](../../tests/combat/cpuIntegration.test.ts#L409) · [Singles certificates](../../tests/combat/singlesRoster.test.ts#L251)

- A TypeScript AST walk of all 64 files in `src/game/combat/` found zero Babylon, Vue, CSV, `#data`, save or IndexedDB module references across imports, re-exports, import types, literal dynamic imports and `require`. It found zero `window`, `document` or `indexedDB` identifiers there. The broader `src/game/` scan found DOM identifiers in the two input adapters, `InputRouter.ts` (`window`, `document`) and `VirtualController.ts` (`window`).
- `rg -n 'grappleResources|legacy/aki_man_2x\.glb' src` returned no matches for production callers or runtime references. `git status --short -- dist/` was empty before and after the build. The temporary production output was removed after manifest inspection.

## Inventory method

Inline `node --input-type=module -e` queries loaded the existing adapters through Vite SSR with the repo's `@` and `#data` aliases. This uses the same stored-slot repairs, fixed slots, derived masters and continuation allocation as the runtime. The Singles population is the 23 IDs from `SINGLES_INVENTORY`, including both Steve Austin and AKI Man as separate assignments of Austin's moveset. The 64-reference population comes from `combatCatalog.wrestlers`. Counts are parallel populations with overlapping members. A slot assignment means `availableAttack` returned an animation-bearing record. Receiver placement comes from the numeric identity's catalog row, independently of timing. Only the exact status strings `likely` and `hypothesis` qualify as reviewed for the cross-slice inventory. `Assumed` abbreviates the authored-in-actor-frame spot-check status. `Front inferred` and `back inferred` abbreviate the two category statuses. `Missing` means the clip has an identity and no placement. `No identity` means there is no resolved catalog row. [Singles inventory](../../src/data/combat/singlesRoster.ts#L42) · [Moveset resolution](../../src/data/combat/movesets.ts#L25) · [Catalog](../../src/data/combat/catalog.ts#L18) · [Identity and timing](../../src/data/combat/animations.ts#L25) · [Attack availability](../../src/game/combat/attackSelection.ts#L22)

In the ground and dive tables, `slot (S/R)` gives the Singles and reference assignment counts for each slot of the record/master. Clip numbers are numeric animation files. A pair is written actor / receiver. Timing lengths are updates. Location and end codes are the parsed gameplay codes.

## Slice 1. Broader ground-grapple placement (70/71)

The **375/460** populated Singles root slots contain **49 records, 49 masters and 49 receiver files**. The reference sample fills **1,053/1,280** with **71 records, 71 masters and 71 receiver files**. All sixteen ordinary slots fill for every wrestler. The four Special! slots 155/156/157/158 fill 2/1/3/1 times in Singles and 15/6/6/2 times in reference.

- Every root actor and receiver has move-CSV timing. By unique receiver file, placement is **4 likely / 45 assumed** in Singles and **4 likely / 67 assumed** in reference. By assignment this is **24 / 351** Singles and **69 / 984** reference. All eight fixed reversal receiver files (184 Singles and 512 reference assignments) are assumed. Ground placement is authored on the receiver, and the corresponding actor files have no placement rows.
- End resolution gives **255 releases, 113 holds and 7 pins** in Singles and **706 releases, 317 holds and 30 pins** in reference. All hold and pin assignments resolve their allocated continuation. Their **120 Singles / 347 reference** continuation assignments reduce to **31 / 51** unique pairs, all timed by move CSV. Of those, **2 / 2** receiver placements are likely, and **29 / 49** are assumed. No root record links to another ordinary slot.
- `groundGrappleClips` accepts 24 Singles and 69 reference root assignments. Head Pound (1504) contributes 3 and 14 starts, respectively, and stalls at the existing `hold continuation` gap. Sitting Reverse Armbar (1526), Groin Knee Drop (1536) and Mahistrol Cradle (1586) have complete plans. In the table, `Opening` means the loader returns two files, `Full path` means it returns four, and `Blocked` means it returns null. Groin Knee Drop releases after its two-file opening. The selector and CPU gate also depend on posture, approach and ending. [Ground evidence review](../animations/ground-placement-review.md)

| Record | Master | Move | Slot (S/R) | Files | Updates A/R | End A/R | Ending and continuation (record/master · files · timing · receiver status) | Receiver | Live root preflight |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1490 | 11500 | Armbar 01 | 155 (1/4), 236 (0/1) | 15737 / 15738 | 56/56 | 0/0 | Hold 72/73 · 68/11501 · 15739 / 15740 · 23/23 updates · Assumed | Assumed | Blocked |
| 1491 | 11510 | Armbar 02 | 236 (0/1) | 15747 / 15748 | 75/75 | 0/0 | Hold 72/73 · 68/11511 · 15739 / 15740 · 23/23 updates · Assumed | Assumed | Blocked |
| 1492 | 11520 | Choke Hold | 236 (4/7) | 15859 / 15860 | 28/28 | 0/0 | Hold 72/73 · 1493/11521 · 15861 / 15862 · 22/22 updates · Assumed | Assumed | Blocked |
| 1494 | 11530 | Clutching Punch | 236 (10/30) | 15889 / 15890 | 27/27 | 0/0 | Hold 72/73 · 1495/11531 · 15891 / 15892 · 13/13 updates · Assumed | Assumed | Blocked |
| 1500 | 11560 | Eye Gouge | 236 (2/3) | 15899 / 15900 | 48/48 | 0/0 | Hold 72/73 · 1501/11561 · 15901 / 15902 · 30/30 updates · Assumed | Assumed | Blocked |
| 1502 | 11570 | Face Stretch | 236 (1/1) | 15919 / 15920 | 43/41 | 13/40 | Release 48/49 | Assumed | Blocked |
| 1503 | 11580 | Face Twist | 236 (1/1) | 15921 / 15922 | 53/51 | 13/40 | Release 48/49 | Assumed | Blocked |
| 1504 | 11590 | Head Pound | 236 (3/14) | 15909 / 15910 | 27/27 | 0/0 | Hold 72/73 · 1505/11591 · 15911 / 15912 · 13/13 updates · Assumed | likely | Opening |
| 1506 | 11600 | Mounted Position Punching | 236 (2/5) | 15869 / 15870 | 51/51 | 0/0 | Hold 72/73 · 1507/11601 · 15871 / 15872 · 21/21 updates · Assumed | Assumed | Blocked |
| 1512 | 11630 | Strangle Hold | 155 (0/1) | 15799 / 15800 | 71/71 | 0/0 | Hold 72/73 · 1513/11631 · 15801 / 15802 · 30/30 updates · Assumed | Assumed | Blocked |
| 1518 | 11660 | Venis Grind and Punch | 236 (0/1) | 15935 / 15936 | 254/254 | 0/0 | Hold 72/73 · 1507/11661 · 15871 / 15872 · 21/21 updates · Assumed | Assumed | Blocked |
| 1519 | 11670 | Camel Clutch | 238 (3/11) | 15965 / 15966 | 54/54 | 0/0 | Hold 72/73 · 1520/11671 · 15967 / 15968 · 37/37 updates · Assumed | Assumed | Blocked |
| 1521 | 11680 | Mahistrol Cradle | 238 (5/14) | 15955 / 15956 | 69/69 | 0/0 | Pin 68/69 · 1522/11681 · 15957 / 15958 · 12/12 updates · Assumed | Assumed | Blocked |
| 1523 | 11690 | Rear Naked Choke | 156 (0/1), 238 (2/9) | 15985 / 15986 | 60/60 | 0/0 | Hold 72/73 · 1524/11691 · 15987 / 15988 · 30/30 updates · Assumed | Assumed | Blocked |
| 1526 | 11710 | Sitting Reverse Armbar | 238 (13/30) | 15975 / 15976 | 54/54 | 0/0 | Hold 72/73 · 1527/11711 · 15977 / 15978 · 30/30 updates · likely | likely | Full path |
| 1528 | 11720 | 頂点キックして起き上がり | 237 (23/64) | 16037 / 16038 | 42/42 | 2/20 | Release 48/49 | Assumed | Blocked |
| 1529 | 11730 | 足払い倒し | 239 (23/64) | 16039 / 16040 | 47/35 | 2/20 | Release 48/49 | Assumed | Blocked |
| 1534 | 11760 | Figure 4 Leg Lock | 157 (0/1), 240 (0/3) | 16380 / 16381 | 117/117 | 0/0 | Hold 72/73 · 1535/11761 · 16382 / 16383 · 29/29 updates · Assumed | Assumed | Blocked |
| 1536 | 11770 | Groin Knee Drop | 240 (7/19) | 16422 / 16423 | 83/89 | 1/36 | Release 48/49 | likely | Opening |
| 1537 | 11780 | Headbutt to Groin | 240 (2/4) | 16424 / 16425 | 135/108 | 1/36 | Release 48/49 | Assumed | Blocked |
| 1538 | 11790 | Knee Smash | 240 (6/13) | 16426 / 16427 | 108/97 | 1/34 | Release 48/49 | Assumed | Blocked |
| 1539 | 11800 | Leg Lock | 240 (1/3) | 16310 / 16311 | 89/89 | 0/0 | Hold 72/73 · 1540/11801 · 16312 / 16313 · 30/30 updates · Assumed | Assumed | Blocked |
| 1541 | 11810 | Reverse Figure 4 Leg Lock | 240 (0/1) | 16320 / 16321 | 75/75 | 0/0 | Hold 72/73 · 1542/11811 · 16322 / 16323 · 35/35 updates · Assumed | Assumed | Blocked |
| 1543 | 11820 | Side Leg Lock | 240 (1/6) | 16290 / 16291 | 45/45 | 0/0 | Hold 72/73 · 1544/11821 · 16292 / 16293 · 30/30 updates · Assumed | Assumed | Blocked |
| 1545 | 11830 | Single Leg Crab | 240 (3/7) | 16340 / 16341 | 84/84 | 0/0 | Hold 72/73 · 1546/11831 · 16342 / 16343 · 30/30 updates · Assumed | Assumed | Blocked |
| 1547 | 11840 | Spinning Leg Crush | 240 (1/3) | 16390 / 16391 | 129/129 | 1/34 | Release 48/49 | Assumed | Blocked |
| 1548 | 11850 | STF | 240 (1/3) | 16370 / 16371 | 112/112 | 0/0 | Hold 72/73 · 1549/11851 · 16372 / 16373 · 30/30 updates · Assumed | Assumed | Blocked |
| 1550 | 11860 | Wishbone | 240 (1/2) | 16412 / 16413 | 90/90 | 0/0 | Hold 72/73 · 1551/11861 · 16414 / 16415 · 30/30 updates · Assumed | Assumed | Blocked |
| 1552 | 11870 | Boston Crab | 242 (1/2) | 16450 / 16451 | 86/86 | 0/0 | Hold 72/73 · 1553/11871 · 16452 / 16453 · 30/30 updates · Assumed | Assumed | Blocked |
| 1554 | 11880 | Bow and Arrow Lock | 242 (2/6) | 16480 / 16481 | 90/90 | 0/0 | Hold 72/73 · 1555/11881 · 16482 / 16483 · 30/30 updates · Assumed | Assumed | Blocked |
| 1556 | 11890 | Indian Deathlock | 242 (0/1) | 16470 / 16471 | 150/150 | 0/0 | Hold 72/73 · 1557/11891 · 16472 / 16473 · 75/75 updates · Assumed | Assumed | Blocked |
| 1558 | 11900 | Knee Stomp | 242 (6/22) | 16502 / 16503 | 87/85 | 1/35 | Release 48/49 | Assumed | Blocked |
| 1559 | 11910 | Mexican Surfboard Stretch | 242 (1/2) | 16490 / 16491 | 138/138 | 0/0 | Hold 72/73 · 1560/11911 · 16492 / 16493 · 30/30 updates · Assumed | Assumed | Blocked |
| 1561 | 11920 | Release German Suplex | 158 (1/1) | 16500 / 16501 | 75/75 | 20/21 | Release 48/49 | Assumed | Blocked |
| 1562 | 11930 | Reverse Achilles Lock | 242 (2/6) | 16440 / 16441 | 38/38 | 0/0 | Hold 72/73 · 1563/11931 · 16442 / 16443 · 30/30 updates · Assumed | Assumed | Blocked |
| 1564 | 11940 | Single Crab | 242 (11/25) | 16460 / 16461 | 59/59 | 0/0 | Hold 72/73 · 1565/11941 · 16462 / 16463 · 30/30 updates · Assumed | Assumed | Blocked |
| 1566 | 11950 | (( no name OK )) | 241 (23/64) | 16514 / 16515 | 70/65 | 2/20 | Release 48/49 | Assumed | Blocked |
| 1567 | 11960 | (( no name OK )) | 243 (23/64) | 16516 / 16517 | 134/130 | 2/20 | Release 48/49 | Assumed | Blocked |
| 1568 | 11970 | Buffalo Sleeper Hold | 244 (0/2) | 16083 / 16084 | 42/42 | 0/0 | Hold 72/73 · 1569/11971 · 16085 / 16086 · 36/36 updates · Assumed | Assumed | Blocked |
| 1570 | 11980 | Dragon Sleeper Hold | 244 (0/1) | 16093 / 16094 | 29/29 | 0/0 | Hold 72/73 · 1571/11981 · 16095 / 16096 · 39/39 updates · Assumed | Assumed | Blocked |
| 1572 | 11990 | Eastern Stretch | 244 (0/1) | 16073 / 16074 | 27/27 | 0/0 | Hold 72/73 · 1573/11991 · 16075 / 16076 · 30/30 updates · Assumed | Assumed | Blocked |
| 1574 | 12000 | Front Headlock | 244 (0/1) | 16063 / 16064 | 24/24 | 0/0 | Hold 72/73 · 1575/12001 · 16065 / 16066 · 30/30 updates · Assumed | Assumed | Blocked |
| 1576 | 12010 | Neck Wrench | 244 (1/1) | 16103 / 16104 | 22/22 | 0/0 | Hold 72/73 · 1577/12011 · 16105 / 16106 · 39/39 updates · Assumed | Assumed | Blocked |
| 1578 | 12020 | Ne-han | 244 (0/1) | 16123 / 16124 | 105/105 | 0/0 | Hold 72/73 · 1579/12021 · 16125 / 16126 · 30/30 updates · Assumed | Assumed | Blocked |
| 1580 | 12030 | Sleeper Hold | 244 (20/55) | 16053 / 16054 | 17/17 | 0/0 | Hold 72/73 · 1581/12031 · 16055 / 16056 · 30/30 updates · Assumed | Assumed | Blocked |
| 1582 | 12040 | Surfboard Stretch | 244 (2/2) | 16113 / 16114 | 20/20 | 0/0 | Hold 72/73 · 1583/12041 · 16115 / 16116 · 39/39 updates · Assumed | Assumed | Blocked |
| 1584 | 12050 | Camel Clutch | 246 (20/51) | 16143 / 16144 | 61/61 | 0/0 | Hold 72/73 · 1585/12051 · 16145 / 16146 · 33/33 updates · Assumed | Assumed | Blocked |
| 1586 | 12060 | Mahistrol Cradle | 246 (1/6) | 16133 / 16134 | 59/59 | 0/0 | Pin 68/69 · 1587/12061 · 16135 / 16136 · 12/12 updates · likely | likely | Full path |
| 1588 | 12070 | Rear Naked Choke | 246 (2/7) | 16153 / 16154 | 47/47 | 0/0 | Hold 72/73 · 1589/12071 · 16155 / 16156 · 30/30 updates · Assumed | Assumed | Blocked |
| 1590 | 12080 | 返し | 245 (23/64) | 16163 / 16164 | 41/41 | 2/20 | Release 48/49 | Assumed | Blocked |
| 1591 | 12090 | 返し | 247 (23/64) | 16165 / 16166 | 30/30 | 2/20 | Release 48/49 | Assumed | Blocked |
| 2006 | 16160 | (( no name OK )) | 248 (23/64) | 17314 / 17315 | 84/79 | 2/32 | Release 48/49 | Assumed | Blocked |
| 2007 | 16170 | (( no name OK )) | 249 (23/64) | 17316 / 17317 | 59/67 | 2/20 | Release 48/49 | Assumed | Blocked |
| 2008 | 16180 | (( no name OK )) | 250 (23/64) | 17318 / 17319 | 89/103 | 1/34 | Release 48/49 | Assumed | Blocked |
| 2009 | 16190 | (( no name OK )) | 251 (23/64) | 17320 / 17321 | 81/75 | 2/20 | Release 48/49 | Assumed | Blocked |
| 2102 | 16640 | Bow Pin | 155 (0/2) | 15829 / 15830 | 111/111 | 0/0 | Pin 68/69 · 2103/16641 · 15831 / 15832 · 30/30 updates · Assumed | Assumed | Blocked |
| 2104 | 16650 | Cocky Pin | 155 (1/3) | 15839 / 15840 | 50/50 | 0/38 | Pin 68/69 · 2105/16651 · 15841 / 15842 · 30/30 updates · Assumed | Assumed | Blocked |
| 2110 | 16680 | Goku-Raku Stretch | 155 (0/1) | 15849 / 15850 | 118/118 | 0/0 | Hold 72/73 · 2111/16681 · 15851 / 15852 · 30/30 updates · Assumed | Assumed | Blocked |
| 2112 | 16690 | People's Elbow | 155 (0/1) | 15933 / 15934 | 223/225 | 12/20 | Release 48/49 | Assumed | Blocked |
| 2113 | 16700 | Ultimate Punching | 155 (0/1) | 15879 / 15880 | 32/32 | 1/0 | Hold 72/73 · 2114/16701 · 15881 / 15882 · 45/45 updates · Assumed | Assumed | Blocked |
| 2115 | 16710 | Undertaker's Pin | 155 (0/2) | 15945 / 15946 | 57/57 | 0/0 | Pin 68/69 · 2116/16711 · 15947 / 15948 · 30/30 updates · Assumed | Assumed | Blocked |
| 2117 | 16720 | Crippler Crossface | 156 (1/1) | 16005 / 16006 | 50/50 | 0/0 | Hold 72/73 · 2118/16721 · 16007 / 16008 · 30/30 updates · Assumed | Assumed | Blocked |
| 2119 | 16730 | Recliner Pin | 156 (0/2) | 16025 / 16026 | 59/59 | 0/0 | Pin 68/69 · 2120/16731 · 16027 / 16028 · 31/31 updates · Assumed | Assumed | Blocked |
| 2121 | 16740 | Rings of Saturn | 156 (0/1) | 16015 / 16016 | 54/54 | 0/0 | Hold 72/73 · 2122/16741 · 16017 / 16018 · 30/30 updates · Assumed | Assumed | Blocked |
| 2123 | 16750 | Russian Neck Drop | 156 (0/1) | 16035 / 16036 | 101/96 | 2/39 | Release 48/49 | Assumed | Blocked |
| 2124 | 16760 | Figure 4 Pin | 157 (0/1) | 16360 / 16361 | 43/43 | 0/0 | Pin 68/69 · 2125/16761 · 16362 / 16363 · 30/30 updates · Assumed | Assumed | Blocked |
| 2126 | 16770 | Sharpshooter | 157 (1/1) | 16350 / 16351 | 115/115 | 0/0 | Hold 72/73 · 2127/16771 · 16352 / 16353 · 23/23 updates · Assumed | Assumed | Blocked |
| 2128 | 16780 | Spinning Toe Hold | 157 (0/1) | 16392 / 16393 | 111/111 | 0/0 | Hold 72/73 · 2129/16781 · 16394 / 16395 · 99/99 updates · Assumed | Assumed | Blocked |
| 2130 | 16790 | Texas Cloverleaf | 157 (1/1) | 16402 / 16403 | 81/81 | 0/0 | Hold 72/73 · 2131/16791 · 16404 / 16405 · 24/24 updates · Assumed | Assumed | Blocked |
| 2132 | 16800 | Walls of Jericho | 157 (1/1) | 16428 / 16429 | 75/75 | 0/0 | Hold 72/73 · 2133/16801 · 16430 / 16431 · 30/30 updates · Assumed | Assumed | Blocked |
| 2134 | 16810 | Ankle Lock | 158 (0/1) | 16504 / 16505 | 52/52 | 0/0 | Hold 72/73 · 2135/16811 · 16506 / 16507 · 36/36 updates · Assumed | Assumed | Blocked |

<details>
<summary>Singles ground assignments by wrestler</summary>

| Wrestler | Slot=record |
| --- | --- |
| aki-man | 236=1504, 237=1528, 238=1526, 239=1529, 240=1536, 241=1566, 242=1558, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| al-snow | 236=1494, 237=1528, 238=1521, 239=1529, 240=1538, 241=1566, 242=1564, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| albert | 236=1492, 237=1528, 238=1526, 239=1529, 240=1536, 241=1566, 242=1564, 243=1567, 244=1582, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| andre-the-giant | 236=1492, 237=1528, 238=1519, 239=1529, 240=1550, 241=1566, 242=1554, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| big-boss-man | 236=1502, 237=1528, 238=1526, 239=1529, 240=1536, 241=1566, 242=1564, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| bradshaw | 236=1500, 237=1528, 238=1526, 239=1529, 240=1545, 241=1566, 242=1562, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| british-bulldog | 236=1494, 237=1528, 238=1526, 239=1529, 240=1538, 241=1566, 242=1564, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| buh-buh-ray-dudley | 236=1506, 237=1528, 238=1526, 239=1529, 240=1536, 241=1566, 242=1564, 243=1567, 244=1576, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| bull-buchanan | 236=1500, 237=1528, 238=1526, 239=1529, 240=1538, 241=1566, 242=1564, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| cactus-jack | 236=1504, 237=1528, 238=1523, 239=1529, 240=1545, 241=1566, 242=1558, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| chris-benoit | 155=1490, 156=2117, 157=2126, 158=1561, 236=1494, 237=1528, 238=1526, 239=1529, 240=1548, 241=1566, 242=1558, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| chris-jericho | 155=2104, 157=2132, 236=1494, 237=1528, 238=1521, 239=1529, 240=1538, 241=1566, 242=1564, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| christian | 236=1494, 237=1528, 238=1521, 239=1529, 240=1536, 241=1566, 242=1564, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| chyna | 236=1506, 237=1528, 238=1526, 239=1529, 240=1536, 241=1566, 242=1552, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| crash | 236=1494, 237=1528, 238=1521, 239=1529, 240=1538, 241=1566, 242=1562, 243=1567, 244=1580, 245=1590, 246=1588, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| d-lo-brown | 236=1494, 237=1528, 238=1526, 239=1529, 240=1537, 241=1566, 242=1558, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| d-von-dudley | 236=1492, 237=1528, 238=1526, 239=1529, 240=1537, 241=1566, 242=1564, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| dean-malenko | 157=2130, 236=1494, 237=1528, 238=1519, 239=1529, 240=1539, 241=1566, 242=1554, 243=1567, 244=1582, 245=1590, 246=1588, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| eddie-guerrero | 236=1503, 237=1528, 238=1521, 239=1529, 240=1538, 241=1566, 242=1564, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| edge | 236=1492, 237=1528, 238=1523, 239=1529, 240=1543, 241=1566, 242=1564, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| essa-rios | 236=1494, 237=1528, 238=1519, 239=1529, 240=1547, 241=1566, 242=1559, 243=1567, 244=1580, 245=1590, 246=1586, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| faarooq | 236=1494, 237=1528, 238=1526, 239=1529, 240=1545, 241=1566, 242=1558, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |
| steve-austin | 236=1504, 237=1528, 238=1526, 239=1529, 240=1536, 241=1566, 242=1558, 243=1567, 244=1580, 245=1590, 246=1584, 247=1591, 248=2006, 249=2007, 250=2008, 251=2009 |

</details>

### Runtime hooks and coverage

| Hook | Contract |
| --- | --- |
| [`matRules.ts` slot selection](../../src/game/combat/matRules.ts#L236) | Base slot comes from head/feet, face up/down and sitting/kneeling. Reversal is the posture's fixed base + 1, owned by the defender. Regular Special! can replace nonsitting base slots with 155–158. A+B steal uses the opponent's Special! moveset and preserves the actual actor/receiver roles. |
| [`mat.ts` ground entry](../../src/game/combat/mat.ts#L798), [update](../../src/game/combat/mat.ts#L1276) and [decision](../../src/game/combat/mat.ts#L1536) | Requires an unpaired target in 49, same surface and less than 100 units away. Entry latches approach, posture, steal and Special! before the 12168 kneeling setup. The decision separates drag, sampled reversal and ordinary selection. The reversal prepares the fixed defender pair directly at line 1551 using the resident clip cache and the general paired placement port. The ordinary path stages resources via `groundMoveResources` before 85/86 and uses receiver-anchored alignment at line 1825. Paired completion preflights the continuation in `prepareHold` and `tryContinuationPlacement`, applying the existing rope, hold and pin rules. |
| [`groundGrappleClips.ts`](../../src/data/combat/groundGrappleClips.ts#L6), [preview preflight](../../src/ui/combat/strikePreview.ts#L668) and [Mat placement adapter](../../src/ui/combat/strikePreview.ts#L332) | Six hard-coded numeric pairs plus verified timing and exact receiver status `likely` control admission. A reviewed opener may return only its two files when its hold lacks review. The preview freezes its per-pair request while loading. The separate path-prefix guard at lines **332–336** rejects ground catalog placements unless `likely`. Line 318 is perch release at this commit. The normal `PairedMoves` placement port from line 277 has a presence check from bootstrap, and does not apply the Mat prefix check itself. Changing a single guard leaves the whitelist, continuation logic or CPU filter in place. |
| [`matchBootstrap.ts` certification](../../src/ui/combat/matchBootstrap.ts#L617) and [`cpu/actions.ts` ground actions](../../src/game/combat/cpu/actions.ts#L435) | The host certifies base slots against safe end/location codes, the selected Special! where present, reviewed continuation resources and director capabilities. A certified opener makes a ground A tap or repositioning available for that posture and approach. `counter:ground` requires the separate `defense.groundRoll` flag (line 366), off in the M10-08 fixture. Staged human expansion can preserve CPU behavior by holding the certified opener set fixed. If any CPU selection becomes available, compare the certificate matrix and paired replay traces under the same seeds and writers, since a new candidate can change both pad inputs and RNG draws. |

The selector, own Special!/steal, last-kneel reversal sample, protected 79/153 rejection and drag-to-decision are covered in `mat.test.ts`. Its synthetic clips support mechanics independently of catalog evidence. The real-clip checks in `strikeClips.test.ts` assert the four reviewed slots and a resident-but-unreviewed Head Pound continuation gap. `singlesRoster.test.ts` pins the expected `groundOpeners.length` for each wrestler across all 23 opponents, while the M10-08 integration test excludes Head Pound and forbids CPU C-Left during state 70. A broadened selector needs explicit evidence for both members' starts, location/end behavior, and the full resolved hold or pin chain. [Mat selectors](../../tests/combat/mat.test.ts#L912) · [Ground reversal](../../tests/combat/mat.test.ts#L1071) · [Real on-demand pairs](../../tests/combat/strikeClips.test.ts#L198) · [Certificate assertion](../../tests/combat/singlesRoster.test.ts#L307) · [Replay guard](../../tests/combat/cpuIntegration.test.ts#L283)

## Slice 2. Dive-hit reactions, automatic covers and targets (117, 121–125)

Slots 256–271 resolve to **205/368** populated Singles assignments (**37 unique records/masters**) and **543/1,024** reference assignments (**57 unique records/masters**), with move-CSV timing on each file. Receiver placement is **20 assumed / 17 missing** among Singles and **29 assumed / 28 missing** among reference clips. There are zero `likely` or `hypothesis` receivers. The seven live selector slots account for 133 Singles / 349 reference assignments and 25 / 36 unique records. The five Singles `endsInPin` records contribute 27 assignments (8 at 261, 4 at 262, 15 at 264). The eight reference records contribute 67 assignments (14, 18, 35). All `linkSlot` values in this range are zero.

The record's numeric receiver is an inventory field. Eight of the Singles receiver files and 23 reference receiver files also appear as dive actors elsewhere in slots 256–271. For example, Big Chop's reference-only receiver 16566 is the live Double Axe Handle actor. Verify the role and playback evidence before using these numeric receiver fields as hit reactions. The source's tag-only 124/125 slots (279/280) each resolve record 1679, master 12940, pair 16940/16941 for 22 Singles and 63 reference owners. Those slots are included in the broad placement inventory below.

The timings column for each member shows `length · t11/t12 · endCode/locationCode`. T12=255 is the open-flight sentinel when on the actor. The table preserves the raw t11/t12 values for receiver clips and for records whose slots have no current launch route.

| Slot | Definition | Singles assignments | Reference assignments | Live state |
| --- | --- | --- | --- | --- |
| 256 | flying_top_turnbuckle_standing_opponent | 22 | 54 | 121 |
| 257 | flying_top_turnbuckle_standing_opponent_special | 13 | 33 | 121 |
| 258 | unused_258 | 0 | 0 | — |
| 259 | unused_259 | 0 | 0 | — |
| 260 | unused_260 | 0 | 0 | — |
| 261 | flying_top_turnbuckle_laying_opponent | 22 | 54 | 123 |
| 262 | flying_top_turnbuckle_laying_opponent_special | 9 | 30 | 123 |
| 263 | flying_top_turnbuckle_standing_opponent_to_outside | 22 | 56 | 122 |
| 264 | flying_top_turnbuckle_laying_opponent_to_outside | 22 | 58 | 122 |
| 265 | running_diving_attack_1 | 22 | 59 | — |
| 266 | running_diving_attack_2 | 22 | 59 | — |
| 267 | running_diving_taunt | 1 | 9 | — |
| 268 | flying_attack_to_outside | 10 | 31 | — |
| 269 | springboard_attack_to_inside | 2 | 4 | — |
| 270 | flying_second_turnbuckle_laying_opponent | 15 | 32 | — |
| 271 | flying_attack_from_apron | 23 | 64 | 117 |

| Record | Master | Move | Slot (S/R) | Actor | Actor timing | Receiver | Receiver timing | Pin | Flags | Strike points | Aim joint | Reach | Link | Receiver placement |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1599 | 12140 | Big Chop | 257 (0/1) | 16565 | 42 · 13/27 · 1/0 | 16566 | 42 · 12/26 · 1/0 | no | 0x00002000 | 17/18/16 | 3 | 110 | 0 | Missing |
| 1600 | 12150 | Elbow Strike | 263 (1/2) | 16575 | 42 · 12/29 · 20/0 | 16576 | 42 · 7/27 · 20/0 | no | 0x00002040 | 16/19/3 | 3 | 110 | 0 | Missing |
| 1601 | 12160 | Diving Moonsault | 257 (2/6), 263 (2/4) | 16579 | 44 · 13/30 · 21/0 | 16580 | 66 · 12/22 · 2/0 | no | 0x00002048 | 3/14/7 | 3 | 110 | 0 | Missing |
| 1602 | 12170 | Double Axe Handle | 256 (9/26), 257 (0/4), 263 (14/31) | 16566 | 42 · 12/26 · 1/0 | 16567 | 42 · 11/25 · 1/0 | no | 0x00002000 | 20/3/2 | 3 | 110 | 0 | Missing |
| 1603 | 12180 | Front Dropkick | 256 (1/2), 263 (1/1) | 16571 | 44 · 12/29 · 20/0 | 16572 | 42 · 15/25 · 21/0 | no | 0x00002040 | 21/1/2 | 3 | 110 | 0 | Missing |
| 1604 | 12190 | Flying Body Press | 256 (3/5), 257 (4/6), 263 (3/9) | 16573 | 42 · 12/24 · 21/0 | 16574 | 52 · 13/29 · 21/0 | no | 0x00002000 | 3/2/1 | 3 | 110 | 0 | Missing |
| 1605 | 12200 | Flying Clothesline | 256 (2/4), 257 (5/5), 263 (1/1) | 16572 | 42 · 15/25 · 21/0 | 16573 | 42 · 12/24 · 21/0 | no | 0x00002040 | 16/19/3 | 3 | 125 | 0 | Missing |
| 1606 | 12210 | Kane Diving Lariat | 256 (0/1), 263 (0/1) | 16581 | 50 · 11/28 · 20/0 | 16582 | 32 · 11/255 · 0/0 | no | 0x00002040 | 3/16/19 | 3 | 110 | 0 | Missing |
| 1607 | 12220 | Missile Dropkick | 256 (5/12), 257 (2/7), 263 (0/2) | 16574 | 52 · 13/29 · 21/0 | 16575 | 42 · 12/29 · 20/0 | no | 0x00002040 | 21/1/2 | 3 | 110 | 0 | Missing |
| 1609 | 12240 | Flip Attack 01 | 257 (0/1), 263 (0/2) | 16577 | 42 · 13/29 · 20/0 | 16578 | 42 · 13/30 · 20/0 | no | 0x00002040 | 3/2/21 | 3 | 110 | 0 | Missing |
| 1610 | 12250 | Flip Attack 02 | 263 (0/1) | 16578 | 42 · 13/30 · 20/0 | 16579 | 44 · 13/30 · 21/0 | no | 0x00002040 | 3/2/1 | 3 | 110 | 0 | Missing |
| 1612 | 12270 | Shoulder Block | 256 (1/1) | 16570 | 42 · 12/24 · 21/0 | 16571 | 44 · 12/29 · 20/0 | no | 0x00002040 | 19/3/12 | 3 | 125 | 0 | Missing |
| 1613 | 12280 | Spinning Wheel Kick | 256 (1/1), 257 (0/2) | 16576 | 42 · 7/27 · 20/0 | 16577 | 42 · 13/29 · 20/0 | no | 0x00002040 | 13/14/15 | 3 | 110 | 0 | Missing |
| 1614 | 12290 | Thump | 256 (0/2), 263 (0/2) | 16569 | 42 · 14/27 · 1/0 | 16570 | 42 · 12/24 · 21/0 | no | 0x00002000 | 1/2/14 | 3 | 110 | 0 | Missing |
| 1615 | 12300 | Twisting Body Attack | 257 (0/1) | 16580 | 66 · 12/22 · 2/0 | 16581 | 50 · 11/28 · 20/0 | no | 0x00002048 | 3/14/7 | 3 | 110 | 0 | Missing |
| 1616 | 12310 | Back Elbow Drop | 261 (8/15), 262 (0/2), 264 (4/11) | 16635 | 28 · 8/28 · 0/0 | 16636 | 37 · 0/0 · 2/0 | no | 0x00002028 | 16/19/3 | 1 | 125 | 0 | Assumed |
| 1617 | 12320 | Body Splash | 261 (4/9), 262 (1/8), 264 (9/26) | 16602 | 25 · 8/255 · 0/0 | 16603 | 12 · 0/0 · 0/0 | yes | 0x00002230 | 2/2/3 | 2 | 125 | 0 | Assumed |
| 1618 | 12330 | Diving Headbutt | 261 (2/2), 262 (1/1), 264 (2/2) | 16631 | 31 · 13/255 · 0/0 | 16632 | 33 · 0/0 · 2/0 | no | 0x00002020 | 5/4/3 | 1 | 125 | 0 | Assumed |
| 1619 | 12340 | Double Knee Drop | 262 (1/3) | 16647 | 29 · 7/255 · 0/0 | 16648 | 30 · 0/0 · 2/0 | no | 0x00002020 | 13/6/15 | 1 | 125 | 0 | Assumed |
| 1620 | 12350 | Double Stomp | 261 (0/4), 264 (0/2) | 16639 | 28 · 13/255 · 0/0 | 16640 | 25 · 0/0 · 1/0 | no | 0x00002020 | 8/15/13 | 1 | 125 | 0 | Assumed |
| 1621 | 12360 | Elbow Drop | 261 (0/2), 262 (1/2), 264 (0/2) | 16672 | 38 · 13/255 · 0/0 | 16673 | 25 · 0/0 · 2/0 | no | 0x00002020 | 16/19/3 | 1 | 125 | 0 | Assumed |
| 1622 | 12370 | Guillotine Leg Drop | 261 (2/8), 264 (1/2) | 16651 | 29 · 9/255 · 0/0 | 16652 | 43 · 0/0 · 2/0 | no | 0x00002020 | 13/14/15 | 4 | 125 | 0 | Assumed |
| 1623 | 12380 | Knee Drop | 261 (1/8), 262 (0/1), 264 (0/3) | 16643 | 26 · 8/255 · 0/0 | 16644 | 33 · 0/0 · 2/0 | no | 0x00002020 | 21/1/2 | 1 | 125 | 0 | Assumed |
| 1625 | 12400 | Senton Splash | 261 (1/1) | 16655 | 24 · 6/255 · 0/0 | 16656 | 38 · 0/0 · 2/0 | no | 0x00002020 | 1/2/3 | 1 | 125 | 0 | Assumed |
| 1626 | 12410 | Twisting Senton Splash | 262 (1/1) | 16659 | 25 · 12/255 · 0/0 | 16660 | 40 · 0/0 · 2/0 | no | 0x00002028 | 1/2/3 | 1 | 125 | 0 | Assumed |
| 1627 | 12420 | Back Flip Splash 01 | 261 (1/1), 262 (2/5), 264 (2/3) | 16592 | 26 · 14/255 · 0/0 | 16593 | 30 · 0/0 · 0/0 | yes | 0x00002238 | 2/2/3 | 2 | 125 | 0 | Assumed |
| 1629 | 12440 | Back Flip Splash 03 | 262 (0/2), 264 (0/1) | 16612 | 25 · 9/255 · 0/0 | 16613 | 20 · 0/0 · 0/0 | yes | 0x00002238 | 2/2/3 | 2 | 125 | 0 | Assumed |
| 1630 | 12450 | Benoit Diving Headbutt | 262 (1/1) | 16676 | 33 · 27/255 · 0/0 | 16677 | 21 · 0/0 · 2/0 | no | 0x00002020 | 5/5/5 | 4 | 125 | 0 | Assumed |
| 1632 | 12470 | Frog Splash | 261 (2/2), 262 (0/1), 264 (2/3) | 16607 | 28 · 10/255 · 0/0 | 16608 | 12 · 0/0 · 0/0 | yes | 0x00002230 | 2/2/3 | 2 | 125 | 0 | Assumed |
| 1633 | 12480 | Phoenix Splash | 261 (0/1) | 16617 | 32 · 14/255 · 0/0 | 16618 | 21 · 0/0 · 0/0 | yes | 0x00102238 | 2/2/3 | 2 | 125 | 0 | Assumed |
| 1634 | 12490 | Rios Back Flip Splash | 261 (1/1), 264 (1/1) | 16663 | 38 · 17/255 · 0/0 | 16664 | 19 · 0/0 · 0/0 | yes | 0x00002238 | 2/2/3 | 2 | 125 | 0 | Assumed |
| 1636 | 12510 | Swanton Bomb | 262 (0/1), 264 (0/1) | 16668 | 41 · 25/255 · 0/0 | 16669 | 29 · 0/0 · 2/0 | no | 0x00002020 | 1/2/3 | 3 | 125 | 0 | Assumed |
| 1637 | 12520 | Low Down | 262 (1/1), 264 (1/1) | 16582 | 32 · 11/255 · 0/0 | 16583 | 23 · 0/0 · 0/0 | yes | 0x00002230 | 2/2/3 | 2 | 125 | 0 | Assumed |
| 1638 | 12530 | 450 Splash | 262 (0/1) | 16622 | 34 · 18/255 · 0/0 | 16623 | 13 · 0/0 · 0/0 | yes | 0x00002230 | 2/2/3 | 2 | 125 | 0 | Assumed |
| 1639 | 12540 | Baseball Slide | 265 (21/50), 266 (12/33) | 16800 | 1 · 0/0 · 52/1 | 16801 | 51 · 0/0 · 2/1 | no | 0x00002100 | 15/8/13 | 3 | 100 | 0 | Assumed |
| 1640 | 12550 | Corkscrew Attack | 266 (1/1) | 16804 | 20 · 0/0 · 0/2 | 16805 | 19 · 0/0 · 20/2 | no | 0x00002000 | 3/2/1 | 3 | 100 | 0 | Assumed |
| 1641 | 12560 | Diving Body Press | 266 (2/5) | 16792 | 11 · 0/0 · 0/2 | 16793 | 34 · 0/0 · 21/2 | no | 0x00002000 | 3/2/1 | 3 | 100 | 0 | Assumed |
| 1642 | 12570 | Diving Elbow | 266 (2/2) | 16794 | 15 · 0/0 · 0/2 | 16795 | 28 · 0/0 · 21/2 | no | 0x00002000 | 16/19/3 | 3 | 100 | 0 | Assumed |
| 1643 | 12580 | Dropkick Through Ropes | 265 (0/2), 266 (0/2) | 16796 | 9 · 0/0 · 0/2 | 16797 | 28 · 0/0 · 13/2 | no | 0x00002100 | 21/21/21 | 3 | 100 | 0 | Assumed |
| 1644 | 12590 | Rope Flip | 265 (1/2), 266 (1/4) | 16784 | 11 · 0/0 · 0/2 | 16785 | 34 · 0/0 · 20/2 | no | 0x00002000 | 3/2/1 | 3 | 100 | 0 | Assumed |
| 1645 | 12600 | Sideways Corkscrew Attack | 265 (0/2), 266 (0/2) | 16802 | 14 · 0/0 · 0/2 | 16803 | 31 · 0/0 · 20/2 | no | 0x00002000 | 5/4/3 | 3 | 100 | 0 | Assumed |
| 1646 | 12610 | Suicide Dive | 265 (0/3), 266 (4/8) | 16798 | 11 · 0/0 · 0/2 | 16799 | 31 · 0/0 · 21/2 | no | 0x00002000 | 5/4/3 | 3 | 100 | 0 | Assumed |
| 1648 | 12630 | Tumbling Side Flip 02 | 266 (0/1) | 16788 | 34 · 0/0 · 0/2 | 16789 | 32 · 0/0 · 21/2 | no | 0x00002020 | 3/2/1 | 3 | 100 | 0 | Assumed |
| 1649 | 12640 | 3rd Rope Body Press | 266 (0/1) | 16790 | 20 · 0/0 · 0/2 | 16791 | 31 · 0/0 · 21/2 | no | 0x00002000 | 3/2/1 | 3 | 100 | 0 | Assumed |
| 1650 | 12650 | Fake Diving Attack | 267 (1/6) | 16806 | 48 · 0/0 · 1/0 | 16807 | 80 · 0/0 · 2/0 | no | 0x00002000 | 3/2/1 | 1 | 0 | 0 | Missing |
| 1651 | 12660 | Flip Over Fake | 267 (0/3) | 16807 | 80 · 0/0 · 2/0 | 16808 | 45 · 18/29 · 21/2 | no | 0x00002000 | 3/2/1 | 1 | 0 | 0 | Missing |
| 1652 | 12670 | Fake Attack /Dive Attack | 268 (0/2) | 16811 | 77 · 60/67 · 21/2 | 16812 | 40 · 16/27 · 21/0 | no | 0x00002000 | 3/2/1 | 3 | 75 | 0 | Missing |
| 1653 | 12680 | Vaulting Body Press | 268 (10/27) | 16808 | 45 · 18/29 · 21/2 | 16809 | 50 · 24/38 · 21/2 | no | 0x00002000 | 3/2/1 | 3 | 75 | 0 | Missing |
| 1654 | 12690 | 3rd Rope 180 Moonsault | 268 (0/1) | 16810 | 54 · 18/29 · 21/2 | 16811 | 77 · 60/67 · 21/2 | no | 0x00002000 | 3/2/1 | 3 | 75 | 0 | Missing |
| 1655 | 12700 | 3rd Rope Side Body Press | 268 (0/1) | 16809 | 50 · 24/38 · 21/2 | 16810 | 54 · 18/29 · 21/2 | no | 0x00002000 | 3/2/1 | 3 | 75 | 0 | Missing |
| 1656 | 12710 | Moonsault From 2nd Rope | 269 (2/4) | 16812 | 40 · 16/27 · 21/0 | 16813 | 141 · 104/120 · 13/0 | no | 0x00002000 | 1/2/3 | 3 | 50 | 0 | Missing |
| 1658 | 12730 | Corner Sling Body Splash | 270 (4/8) | 16814 | 79 · 46/55 · 2/0 | 16815 | 113 · 79/89 · 2/0 | no | 0x00002000 | 1/2/3 | 3 | 75 | 0 | Missing |
| 1659 | 12740 | Diving Elbow | 270 (5/8) | 16817 | 111 · 70/83 · 21/0 | 16818 | 52 · 25/40 · 21/2 | no | 0x00002000 | 16/19/14 | 3 | 75 | 0 | Missing |
| 1660 | 12750 | Jumping Leg Drop | 270 (6/15) | 16816 | 107 · 70/86 · 20/0 | 16817 | 111 · 70/83 · 21/0 | no | 0x00002000 | 13/6/1 | 4 | 75 | 0 | Missing |
| 1661 | 12760 | Rikishi Banzai Drop | 270 (0/1) | 16813 | 141 · 104/120 · 13/0 | 16814 | 79 · 46/55 · 2/0 | no | 0x00002000 | 1/1/1 | 5 | 50 | 0 | Missing |
| 1662 | 12770 | Asai Moonsault | 271 (1/7) | 16818 | 52 · 25/40 · 21/2 | 16819 | 52 · 25/40 · 21/2 | no | 0x00002000 | 5/2/15 | 3 | 50 | 0 | Missing |
| 1663 | 12780 | Dropping Elbow | 271 (22/57) | 16820 | 39 · 12/28 · 20/2 | 16821 | 37 · 9/21 · 20/2 | no | 0x00002000 | 16/19/3 | 3 | 50 | 0 | Missing |

<details>
<summary>Singles dive assignments by wrestler</summary>

| Wrestler | Slot=record |
| --- | --- |
| aki-man | 256=1602, 257=1605, 261=1616, 263=1602, 264=1617, 265=1639, 266=1639, 270=1659, 271=1663 |
| al-snow | 256=1604, 261=1622, 262=1627, 263=1602, 264=1627, 265=1639, 266=1644, 268=1653, 270=1660, 271=1663 |
| albert | 256=1602, 261=1616, 263=1602, 264=1616, 265=1639, 266=1639, 270=1660, 271=1663 |
| andre-the-giant | 257=1604, 262=1617, 271=1663 |
| big-boss-man | 256=1602, 261=1617, 263=1602, 264=1617, 265=1639, 266=1639, 271=1663 |
| bradshaw | 256=1612, 257=1605, 261=1616, 263=1602, 264=1616, 265=1639, 266=1639, 270=1659, 271=1663 |
| british-bulldog | 256=1602, 261=1616, 262=1619, 263=1600, 264=1617, 265=1639, 266=1639, 271=1663 |
| buh-buh-ray-dudley | 256=1605, 257=1607, 261=1625, 263=1602, 264=1617, 265=1639, 266=1639, 270=1660, 271=1663 |
| bull-buchanan | 256=1602, 257=1605, 261=1622, 263=1602, 264=1622, 265=1639, 266=1639, 270=1660, 271=1663 |
| cactus-jack | 256=1602, 261=1616, 263=1602, 264=1616, 265=1639, 266=1639, 271=1663 |
| chris-benoit | 256=1603, 261=1618, 262=1630, 263=1603, 264=1618, 265=1639, 266=1646, 268=1653, 271=1663 |
| chris-jericho | 256=1607, 257=1601, 261=1617, 262=1627, 263=1601, 264=1627, 265=1639, 266=1646, 268=1653, 269=1656, 270=1658, 271=1663 |
| christian | 256=1607, 257=1604, 261=1632, 262=1621, 263=1602, 264=1632, 265=1639, 266=1641, 268=1653, 270=1658, 271=1663 |
| chyna | 256=1602, 261=1616, 263=1604, 264=1617, 265=1639, 266=1639, 271=1663 |
| crash | 256=1604, 257=1607, 261=1617, 263=1602, 264=1617, 265=1639, 266=1646, 271=1663 |
| d-lo-brown | 256=1607, 257=1604, 261=1627, 262=1637, 263=1602, 264=1637, 265=1639, 266=1646, 268=1653, 270=1659, 271=1663 |
| d-von-dudley | 256=1602, 257=1605, 261=1618, 263=1602, 264=1618, 265=1639, 266=1642, 268=1653, 270=1660, 271=1663 |
| dean-malenko | 256=1604, 261=1617, 263=1602, 264=1617, 265=1639, 266=1639, 268=1653, 270=1658, 271=1663 |
| eddie-guerrero | 256=1607, 261=1632, 263=1604, 264=1632, 265=1639, 266=1642, 268=1653, 270=1659, 271=1663 |
| edge | 256=1607, 257=1604, 261=1623, 262=1618, 263=1604, 264=1617, 265=1639, 266=1641, 268=1653, 270=1658, 271=1663 |
| essa-rios | 256=1613, 257=1601, 261=1634, 262=1626, 263=1601, 264=1634, 265=1644, 266=1640, 267=1650, 268=1653, 269=1656, 270=1660, 271=1662 |
| faarooq | 256=1605, 261=1616, 263=1605, 264=1616, 265=1639, 266=1639, 271=1663 |
| steve-austin | 256=1602, 257=1605, 261=1616, 263=1602, 264=1617, 265=1639, 266=1639, 270=1659, 271=1663 |

</details>

### Runtime hooks and coverage

| Hook | Contract |
| --- | --- |
| [`turnbuckle.ts` entry and perch](../../src/game/combat/turnbuckle.ts#L66), [apron](../../src/game/combat/turnbuckle.ts#L132), [launch and flight](../../src/game/combat/turnbuckle.ts#L260) | Registers 117/121/122/123. State 10 selects 256/257 (ring standing), 261/262 (ring down), or 263/264 (outside, standing/down). The down predicate includes lying and states 68–75. Apron slot 271 targets a floor opponent. Release, timeout and the adopted-perch input logic can launch. It stages only the actor file, captures focus and `diveAimJoint` at launch, computes travel from `diveReach` and profile parameter 20, and applies flag 8, t11/t12 and landing location. State 113–116 slots 265–270 are data-only here. Source 124/125 use slots 279/280 and partner-shoulder targets in tag, outside the 256–271 inventory and absent from the current Singles registry. [Movement §7](MOVEMENT.md#73-flight-confirmed) |
| [Flight contact](../../src/game/combat/turnbuckle.ts#L294), [joint lists](../../src/game/combat/strikeGeometry.ts#L61) and [transition rules](../../src/game/combat/transitions.ts#L5) | `diveStrikePoints` expands only `strikePoints[0]`. Per update the hit test uses both models' radii and suppresses unavailable, engaged and transition-protected targets. A protected target at launch becomes null. A target becoming protected after launch is skipped during flight. The `hit` latch permits one connection, and `landed` plus clip completion own the miss and release. Engaged targets can select the down slot yet fail contact, so hold breaking needs a transaction for the old pair and both members' states. State 10 step 3 is attackable, while other state-10 steps and get-up/roll-away/transit phases are protected. |
| [`strikePreview.ts` dive effects](../../src/ui/combat/strikePreview.ts#L549) and [`reactions.ts` ordinary entry](../../src/game/combat/reactions.ts#L79) | `diveHit` applies one record hit and puts an unpaired target in 49 with end posture 20 unless already in 49. It does not play the receiver file, inspect `endsInPin`, or enter 99. `diveMiss` changes Spirit and sets `lastDamage: 25` for a lying diver. This is bookkeeping, whereas the movement spec names a self-hit by engine record 25. Ordinary reactions require an unpaired member, choose their own clip and reaction RNG, and defer damage to the receiver's turn. A dive-specific reaction needs an explicit timing/effect owner so it cannot apply the dive's damage twice. |
| [`mat.ts` paired hold and direct pin](../../src/game/combat/mat.ts#L594), [cover selector](../../src/data/combat/matPlayback.ts#L103) and [director](../../src/game/combat/director/MatchDirector.ts#L159) | A paired pin ending can use an authored continuation or a shared cover with `manual=false`. `startPin` with no continuation uses the manual approach and requires a lying target. An auto-cover therefore needs its own validated approach/facing, landing-surface and clip-preflight decision. The director's pinfall permission and release policies still apply. Test blocked covers, the outside slot 264 pin-flag cases, and the order between flight completion and pair creation so a later dive update cannot overwrite pin state. |
| [CPU certificate](../../src/ui/combat/matchBootstrap.ts#L710) and [perch actions](../../src/game/combat/cpu/actions.ts#L380) | The current capability is perch taunt/climb, with taunt then R descent in the action set. No explicit dive gesture or dive certificate is issued. Default climb release, adopted perch or timeout can still drive the engine route if reachable. A dive-specific policy needs its own certified target, resource and ending coverage, plus replay comparison. |

`ringPositions.test.ts` already tests protected vs attackable targets on both perch and apron routes, a post-launch transition to get-up, on-demand launch, t12=255 descent, and model-radii hit/miss boundaries. The Chromium gate confirmed the controlled perch dive hits at 370 cm and misses at 371 cm. `mat.test.ts` tests a synthetic empty-continuation pin and the directed pin gate. The dive-to-cover handoff has no test because no such route currently plays. [Transition tests](../../tests/combat/ringPositions.test.ts#L179) · [Launch and landing tests](../../tests/combat/ringPositions.test.ts#L850) · [Radii tests](../../tests/combat/ringPositions.test.ts#L1027) · [Pin tests](../../tests/combat/mat.test.ts#L682) · [Chromium dive case](../../tests/browser-combat/strike-counter.spec.ts#L1964)

### M10-08 dive trace

| Replay matrix | Runs | Match updates | Samples in 10 or 117/121–125 | Launches | Contacts | Completed misses |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| CPU vs CPU | 50 | 180,000 | 0 | 0 | 0 | 0 |
| Scripted human vs CPU | 60 | 213,706 | 0 | 0 | 0 | 0 |
| Total | **110** | **393,706** | **0** | **0** | **0** | **0** |

The replay check used a Vite transform supplied inline to Vitest, with no fixture or tracked source edits. It counted the completed launch in `Turnbuckle.launch`, the once-only `diveHit` call and the completed `diveMiss` call, and scanned both sampled state columns for 10/117/121–125. It ran the two existing 3,600-update matrix tests with their equality assertions. The match fixture uses Austin and AKI Man. This trace measures the current workload, so use directed dive cases for regression coverage when expanding targeting, reactions or covers. [Trace sampling](../../tests/combat/cpuIntegration.test.ts#L135) · [Replay test loops](../../tests/combat/cpuIntegration.test.ts#L409)

## Slice 3. Giant fallback, kick-catch seams and the remaining non-ground catalog

**Giant slot 159.** Fixed record **747**, master **4550**, pair **17158/17159**, flags `0x04002001`, link 0. All **23 Singles and 64 reference** movesets own it. The mover/receiver timing is **141/131** updates, end codes **20/20**, location codes **0/0**, and turns **−70°/−144.8°**. The receiver identity exists with no placement. André the Giant is the only bundled Singles giant (`0x1000`). A non-giant-compatible front pick such as carry lift record 188 substitutes 159 before the carry lookup and then reports `Missing lock-up move`. All 23 Singles slot-159 resource plans returned that gap. The back fallback is slot 161. Reversal slot 160, record 748 / master 4552 / files 17160–17161, also lacks receiver placement. The existing carry test pins 17159's null placement and the gap. [Carry assertion](../../tests/combat/carries.test.ts#L448) · [Handling integration and tests](HANDLING-STATES-SPEC.md#integration-contract-for-the-typescript-worker)

### KC-D4 five-move BVH follow-up

All five current receiver placements are `hypothesis` at `[-0.03, 0, 1.08]` m / 191°. The packet measured torso triangle intersections at this family transform using Austin's mesh. Capture Suplex has two reference owners and zero Singles owners. The packet records the prior placements for Manhattan Drop, Pushing Takedown and Counter Stunner. The spec's cost table calls those entries unplaced. [KC-D4 spec](KICK-CATCH-SPEC.md#decisions-awaiting-approval) · [Packet measurements](../animations/kick-catch-packet.md#7-exit-seams)

| Record | Master | Move | Slot (S/R) | Files | Updates A/R | Peak torso triangle pairs (sample) |
| --- | --- | --- | --- | --- | --- | --- |
| 843 | 5460 | Manhattan Drop Counter | 183 (4/7), 184 (3/3) | 15422 / 15423 | 62/61 | 12 at s14 (13 samples) |
| 844 | 5470 | Pushing Takedown Counter | 183 (8/19), 184 (0/1) | 15416 / 15417 | 30/39 | 2 at s12 (1 sample) |
| 845 | 5480 | Sidewalk Slam Counter | 183 (2/5), 184 (1/3) | 15424 / 15425 | 70/69 | 63 at s16 (19 samples) |
| 852 | 5550 | Capture Suplex Counter | 185 (0/2) | 15436 / 15437 | 62/60 | 81 at s44 (8 samples) |
| 853 | 5560 | Counter Stunner | 185 (2/1) | 15450 / 15451 | 96/102 | 32 at s66 (1 sample) |

### Slot-183 links

The five source records all carry `0x00002000` and link to slot 183. There are 14 Singles and 57 reference assignments spanning four of the five source records. Record 1688 resolves to catalog master 12986 and two timed clips, with zero roster assignments and no placement on 17311. For every assigned link, the query verified both destination clips in the source move owner's startup plan and the exact KC-D4 placement on the destination receiver. Measured link seams are still open. The source packet identifies `15102/15103` as a duplicate of `15047/15048`. The resolved assignments for record 861 use `15047/15048`. [Packet source survey](../animations/kick-catch-packet.md#4-exhaustive-scan) · [Record CSV](../../data/reference/no-mercy/nm-move-data.csv)

| Source record | Incoming files | Length/end/turn A · R | Incoming receiver placement | Assignments S/R | Source slot (S/R) | Catalog masters for source | Singles 183 receiver (count) | Reference 183 receiver (count) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 861 | 15047 / 15048 | 6/0/0.0° · 6/0/0.0° | [0, 0, 1.45] m / 180° · hypothesis | 11/44 | 187 (3/6), 189 (1/4), 191 (4/9), 195 (0/2), 197 (1/5), 199 (0/8), 201 (1/2), 203 (1/8) | 5612, 5622, 5632, 5692, 5702, 5992, 6022, 6042, 6052, 6062, 6072, 6162, 6352, 6362, 6372, 6452, 6462, 6532, 6542, 6552, 6562, 6652, 6702, 6792, 7112, 7172, 7182, 7192, 7202, 7362, 7372, 7422, 7432 | 15409 (1), 15419 (1), 15421 (4), 15423 (5) | 15405 (4), 15409 (1), 15415 (2), 15417 (9), 15419 (4), 15421 (12), 15423 (9), 15425 (2), 15435 (1) |
| 1688 | 17310 / 17311 | 17/0/0.0° · 17/4/-20.7° | Missing | 0/0 | — | 12986 | — | — |
| 2061 | 13331 / 13332 | 40/4/-20.7° · 40/0/0.0° | [0, 0, 0.63] m / 180° · Front inferred | 3/6 | 21 (1/2), 46 (2/2), 61 (0/2) | 16422, 16442 | 15409 (1), 15417 (2) | 15409 (1), 15417 (2), 15419 (2), 15423 (1) |
| 2064 | 13343 / 13344 | 43/4/-20.7° · 43/0/0.0° | [0, 0, 0.63] m / 180° · Front inferred | 0/5 | 6 (0/2), 21 (0/3) | 16432 | — | 15405 (1), 15417 (1), 15421 (1), 15425 (1), 15427 (1) |
| 2095 | 13749 / 13750 | 35/4/-13.7° · 35/0/0.0° | [0, 0, 0.63] m / 180° · Front inferred | 0/2 | 21 (0/1), 41 (0/1) | 16592 | — | 15417 (1), 15427 (1) |

### Runtime hooks and placement assertions

| Hook | Contract |
| --- | --- |
| [`grapples.ts` prepareMove](../../src/game/combat/grapples.ts#L416) and [`reversals.ts` chained links](../../src/game/combat/reversals.ts#L494) | Standing choice resolves through its owner, giant substitution (159 front, 161 back), then outside substitution, carry lookup, selected-resource preflight, and reversal or paired move start. Chained links have their own candidate preflight and giant fallback; direct back special link 81 takes 161, and direct links skip the automatic giant roll. Link 183 is a counter ending and does not use this chained-grapple branch. |
| [`frontGrappleClips.ts` selected path](../../src/data/combat/frontGrappleClips.ts#L24) and [host preflight](../../src/ui/combat/strikePreview.ts#L681) | Requires timing/identity and any receiver placement, rejects location code 5 and unsupported secondary Specials 129/139, and follows the selected ending, owner and role. Ground's exact `likely` rule does not apply here. An inferred placement may pass this gate. A missing row stops preflight. The counter-ending visitor takes the same move owner's linked slot. The host separately plans original versus t9 reversal so recovery of slot 159 should also check the corresponding reversal and certified giant branches. |
| [`strikeClips.ts` startup](../../src/data/combat/strikeClips.ts#L33) and [`strikeCounters.ts` waiting/follow-up](../../src/game/combat/strikeCounters.ts#L92) | Eager strike-counter pairs include 182–185 and qualifying continuations. Solo strikes and taunts have an actor-only loading rule. The direct-link preload case covers 856 → 81 (plus 161 for giant fallback), while 183 is already a strike-counter preload. Catch 105/106 maps A/B to 183/184, Special! to 185 and timeout to the kicker's 182. All follow-ups go to 100/101. |
| [`strikeCombat.ts` prepareEnd](../../src/game/combat/strikeCombat.ts#L85) and [`pairedMoves.ts` prepare/finish](../../src/game/combat/pairedMoves.ts#L78) | `attackEnding` dispatches 183 as `counter`; the hook prepares 100/101 using the existing pair and `move.owner`. `PairedMoves.prepare` reads two clips and finite placement before mutation, then rotates the offset from the actor and anchors receiver yaw. `blendEntry` covers a catch handoff from 105/106. A link from an ordinary reversal can use the same receiver transform with a different incoming pose and snap. `finish` preflights before applying both endings and damage, then commits the replacement once. To evaluate a mid-move fit, measure the seam with the actual charged endpoint turn and with both update orders. |

`singlesRoster.test.ts` requires `hypothesis` on all 182–185 receivers, their active continuations and the preload branches 81/161. Cold-start `strikeClips.test.ts` covers catch 105/106 into follow-up, the record-856 route for its 20 owners, and rejects absent receiver placement before pairing. The historical integration reports two seed-1 Easy-vs-Hard executions diverging from Batch 2's previous baseline at record 2061 → 183, tick 2720, with their repeat still matching. A change to the family placement can affect this non-catch link even if the catch starts blend smoothly. [Roster placement assertions](../../tests/combat/singlesRoster.test.ts#L222) · [Cold catch tests](../../tests/combat/strikeClips.test.ts#L427) · [Strict missing-placement test](../../tests/combat/strikeClips.test.ts#L562) · [Batch 2 observed parity](IMPLEMENTATION-DECISIONS.md#51-item-3-batch-2-combat-slices-integrated-dazed-counters-505153--104-state-153-roll-away-stage-a-and-kick-catch-clips-105106--100101--2026-12-16)

### Non-ground receiver placement inventory

The broad scan walks every resolved Singles slot, including generated continuations classified by their parent slot. It accepts any animated master with a numeric receiver and a distinct actor file. It includes slots 1–168, 180–203, 287 and its derived variants, and the other occupied slots with receiver metadata. It excludes ground 155–158 and 236–251 and their continuations. Across this full scan there are **5,005 assignments / 730 unique receiver files**, of which **3,044 assignments / 487 receivers** have missing or unreviewed placement. The 37 dive receiver files in the preceding inventory leave **4,800 assignments / 693 unique receivers**, with **2,839 assignments / 450 receiver gaps** below.

Of the 450, **343** have a catalog identity but no placement, **5** have no catalog identity, **87** are front-category inferred, **11** are back-category inferred, and **4** are assumed. Some slots encode receiver metadata even when only the actor plays, including ordinary strike, taunt and evasion rows, and some populated routes remain reference-only under current Singles rules. Listing those entries makes the scan complete without equating each catalog gap with a live gameplay blocker. Inside the actual 15-slot strike-counter preload family, **18 unique receivers across 68 assignments** are missing or unreviewed. Tables list each remaining receiver once and give all observed slots, master and record IDs, and assignment counts. A continuation slot is described by its generating parent, because the allocated numeric slot varies by moveset.

#### Grapple, counter and other authored pair slots

The 219 receivers below occur in slots 1–168 after the ground exclusion, the 15 strike-counter slots, 252–255, 287–291 or their continuations. All slot uses of each receiver are included in its row.

| Receiver file | Catalog placement | Singles slots or continuation parents | Record IDs | Master IDs | Assignments | Owners |
| --- | --- | --- | --- | --- | --- | --- |
| 13166 | Missing | cont. of 191, cont. of 197, cont. of 199, cont. of 201 | 870 | 6483, 7073 | 9 | 8 |
| 13238 | Front inferred | 16 | 2089 | 16582 | 15 | 15 |
| 13240 | Front inferred | 17 | 2090 | 16584 | 15 | 15 |
| 13242 | Front inferred | 18 | 2091 | 16586 | 15 | 15 |
| 13244 | Front inferred | 19 | 2092 | 16588 | 15 | 15 |
| 13248 | Front inferred | 16 | 2085 | 16562 | 6 | 6 |
| 13252 | Front inferred | 16, 56 | 55 | 412, 942, 1112, 16272, 16572 | 11 | 10 |
| 13254 | Front inferred | 17, 57 | 56 | 414, 944, 1114, 16274, 16574 | 11 | 10 |
| 13256 | Front inferred | 18, 58 | 57 | 416, 946, 1116, 16276, 16576 | 11 | 10 |
| 13258 | Front inferred | 19, 59 | 58 | 418, 948, 1118, 16278, 16578 | 11 | 10 |
| 13266 | Front inferred | cont. of 55 | 2087 | 16571 | 3 | 3 |
| 13276 | Front inferred | 21, 61, 288 | 117 | 672, 1122, 16492, 16502, 16512 | 39 | 23 |
| 13284 | Front inferred | 21, 61 | 2073 | 16482 | 2 | 2 |
| 13294 | Front inferred | 6, 11, 21, 26, 31, 36, 41, 51, 56 | 47 | 602, 792, 922, 962, 16302, 16322, 16522, 16542 | 25 | 16 |
| 13296 | Front inferred | 7, 12, 22, 27, 32, 37, 42, 52, 57 | 49 | 604, 794, 924, 964, 16304, 16324, 16524, 16544 | 25 | 16 |
| 13302 | Front inferred | 46, 61 | 123 | 682 | 2 | 2 |
| 13312 | Front inferred | 11 | 2036 | 16462 | 3 | 3 |
| 13320 | Front inferred | 31 | 2040 | 16342, 16352 | 2 | 2 |
| 13326 | Front inferred | 11, 31, 41, 51, 61 | 225 | 1162, 1242, 16292 | 7 | 5 |
| 13332 | Front inferred | 21, 46 | 2061 | 16422 | 3 | 3 |
| 13336 | Front inferred | cont. of 20, cont. of 45 | 2060 | 16421 | 3 | 3 |
| 13358 | Front inferred | 31 | 2054 | 16392 | 2 | 2 |
| 13366 | Front inferred | 26, 31, 36, 46, 51, 61 | 146 | 772, 16252 | 13 | 11 |
| 13368 | Front inferred | 27, 32, 37, 47, 52, 62 | 147 | 774, 16254 | 13 | 11 |
| 13374 | Front inferred | 6, 26, 31 | 2079 | 16532 | 5 | 5 |
| 13378 | Front inferred | 46 | 2051 | 16382 | 1 | 1 |
| 13380 | Front inferred | 47 | 2052 | 16384 | 1 | 1 |
| 13384 | Front inferred | 51 | 213 | 1102 | 6 | 6 |
| 13400 | Front inferred | 6, 11 | 2021 | 16232 | 17 | 17 |
| 13402 | Front inferred | 9, 14 | 2024 | 16238 | 17 | 17 |
| 13440 | Front inferred | 46 | 86 | 502 | 2 | 2 |
| 13442 | Missing | 36 | 133 | 722, 732 | 3 | 3 |
| 13446 | Front inferred | 6 | 2044 | 16362 | 16 | 16 |
| 13448 | Front inferred | 9 | 2047 | 16368 | 16 | 16 |
| 13462 | Front inferred | 31, 36 | 192 | 972, 1072 | 2 | 2 |
| 13464 | Front inferred | 32, 37 | 193 | 974, 1074 | 2 | 2 |
| 13504 | Front inferred | 11 | 2071 | 16472 | 3 | 3 |
| 13508 | Front inferred | 36 | 93 | 632 | 1 | 1 |
| 13512 | Front inferred | 21, 41 | 2058 | 16412 | 5 | 5 |
| 13530 | Front inferred | 51 | 95 | 552 | 1 | 1 |
| 13536 | Front inferred | 26 | 2019 | 16222 | 1 | 1 |
| 13558 | Front inferred | 36, 56, 61 | 61 | 422, 862, 982, 1052, 1062 | 11 | 10 |
| 13560 | Front inferred | 38, 58, 63 | 64 | 426, 866, 986, 1056, 1066 | 11 | 10 |
| 13562 | Front inferred | 39, 59, 64 | 65 | 428, 868, 988, 1058, 1068 | 11 | 10 |
| 13566 | Front inferred | 37, 57, 62 | 62 | 424, 864, 984, 1054, 1064 | 11 | 10 |
| 13590 | Front inferred | cont. of 72 | 163 | 841 | 1 | 1 |
| 13600 | Front inferred | cont. of 55, cont. of 70, cont. of 72, cont. of 109, cont. of 114, cont. of 119, cont. of 124, cont. of 150 | 165 | 851, 861, 1171, 3743, 3753, 3763, 3773, 3783, 3793, 3813, 3823, 3843, 3853, 3933, 4003, 4371 | 85 | 23 |
| 13610 | Front inferred | cont. of 35, cont. of 57, cont. of 60, cont. of 62, cont. of 119, cont. of 124 | 135 | 731, 745, 981, 3883, 3893, 3943, 3953, 3963, 3983 | 33 | 18 |
| 13634 | Front inferred | 34, 39, 64 | 156 | 808, 818 | 5 | 5 |
| 13638 | Front inferred | cont. of 60 | 152 | 801 | 3 | 3 |
| 13650 | Front inferred | cont. of 70, cont. of 72 | 115 | 661 | 2 | 1 |
| 13658 | Front inferred | 41 | 202 | 1032 | 16 | 16 |
| 13662 | Front inferred | cont. of 7, cont. of 12, cont. of 22, cont. of 27, cont. of 32, cont. of 37, cont. of 40, cont. of 42, cont. of 52, cont. of 57 | 50 | 605, 795, 925, 965, 1031, 16305, 16325, 16525, 16545 | 41 | 20 |
| 13682 | Front inferred | 56, 61 | 137 | 742 | 6 | 6 |
| 13684 | Front inferred | 57, 62 | 138 | 744 | 6 | 6 |
| 13688 | Front inferred | cont. of 37, cont. of 55, cont. of 57, cont. of 60, cont. of 62 | 63 | 425, 741, 865, 985, 1055, 1065 | 17 | 14 |
| 13730 | Front inferred | cont. of 8, cont. of 13, cont. of 23, cont. of 28, cont. of 33, cont. of 35, cont. of 38, cont. of 43, cont. of 53, cont. of 58 | 52 | 607, 721, 797, 927, 967, 16307, 16327, 16527, 16547 | 26 | 17 |
| 13762 | Front inferred | 41 | 37 | 332 | 2 | 2 |
| 13766 | Front inferred | 51 | 181 | 932 | 1 | 1 |
| 13770 | Front inferred | cont. of 6, cont. of 11, cont. of 19, cont. of 21, cont. of 26, cont. of 31, cont. of 36, cont. of 41, cont. of 46, cont. of 50, cont. of 51, cont. of 56, cont. of 59, cont. of 197, cont. of 199, cont. of 203 | 48 | 419, 513, 523, 533, 603, 793, 923, 931, 949, 963, 1119, 6853, 6903, 16279, 16303, 16323, 16523, 16543, 16579, 16589 | 65 | 23 |
| 13778 | Front inferred | 26, 31, 46 | 131 | 712, 1082 | 18 | 18 |
| 13782 | Front inferred | cont. of 25, cont. of 30 | 130 | 711 | 16 | 16 |
| 13794 | Front inferred | cont. of 35 | 60 | 421 | 1 | 1 |
| 13802 | Front inferred | 56 | 97 | 1212 | 1 | 1 |
| 13804 | Front inferred | 57 | 98 | 1214 | 1 | 1 |
| 13808 | Front inferred | cont. of 55, cont. of 93 | 235 | 1211, 3203 | 2 | 2 |
| 13816 | Front inferred | 56 | 82 | 482 | 1 | 1 |
| 13820 | Front inferred | cont. of 55 | 81 | 481 | 1 | 1 |
| 13856 | Front inferred | 31, 51, 56 | 196 | 992 | 3 | 3 |
| 13860 | Front inferred | 61 | 219 | 1132 | 1 | 1 |
| 13870 | Front inferred | cont. of 55 | 215 | 1111 | 1 | 1 |
| 13880 | Front inferred | 47, 52 | 89 | 514, 524, 534 | 10 | 10 |
| 13882 | Front inferred | 46, 51 | 88 | 512, 522, 532 | 10 | 10 |
| 13890 | Front inferred | 56 | 108 | 622 | 1 | 1 |
| 13894 | Front inferred | 36, 46 | 45 | 382 | 3 | 3 |
| 13898 | Front inferred | 31 | 39 | 362 | 1 | 1 |
| 13904 | Front inferred | 26, 51 | 231 | 1192, 1262 | 2 | 2 |
| 13916 | Front inferred | cont. of 33, cont. of 38, cont. of 63, cont. of 199, cont. of 203 | 127 | 807, 817, 7273 | 7 | 5 |
| 13938 | Front inferred | 61 | 144 | 762 | 1 | 1 |
| 13942 | Front inferred | 46 | 125 | 692 | 1 | 1 |
| 13946 | Front inferred | 36, 51, 56 | 199 | 1012 | 4 | 4 |
| 13960 | Front inferred | 51 | 84 | 492 | 2 | 2 |
| 13964 | Front inferred | 11, 31 | 2083 | 16552 | 9 | 9 |
| 13968 | Front inferred | cont. of 10, cont. of 30 | 2082 | 16551 | 9 | 9 |
| 13978 | Front inferred | cont. of 60 | 217 | 1121 | 1 | 1 |
| 14000 | Front inferred | 46, 51, 56 | 34 | 322 | 7 | 7 |
| 14004 | Front inferred | cont. of 45, cont. of 50, cont. of 55 | 33 | 321 | 7 | 7 |
| 14112 | Missing | cont. of 23, cont. of 32, cont. of 63, cont. of 290 | 120 | 677, 1127, 16345, 16355, 16497, 16507, 16517 | 41 | 23 |
| 14323 | Front inferred | cont. of 70, cont. of 72 | 293 | 1671 | 2 | 1 |
| 14341 | Front inferred | cont. of 70, cont. of 72 | 323 | 1901 | 2 | 1 |
| 14387 | Back inferred | cont. of 73, cont. of 74, cont. of 77, cont. of 78 | 404 | 2651 | 4 | 2 |
| 14397 | Back inferred | cont. of 77, cont. of 78 | 386 | 2491 | 2 | 1 |
| 14407 | Back inferred | cont. of 77, cont. of 78 | 407 | 2671 | 2 | 1 |
| 14417 | Back inferred | cont. of 73, cont. of 74, cont. of 77, cont. of 78 | 398 | 2601 | 24 | 12 |
| 14509 | Back inferred | cont. of 79, cont. of 80, cont. of 81, cont. of 83 | 433 | 2851 | 6 | 3 |
| 14549 | Back inferred | cont. of 168 | 440 | 4711 | 5 | 5 |
| 14569 | Back inferred | cont. of 81, cont. of 83 | 1092 | 7611 | 4 | 2 |
| 14579 | Back inferred | cont. of 81, cont. of 83 | 435 | 2861, 3011 | 4 | 2 |
| 14621 | Back inferred | cont. of 81, cont. of 83 | 450 | 2961 | 4 | 2 |
| 14661 | Back inferred | cont. of 77, cont. of 78 | 409 | 2681 | 2 | 1 |
| 14742 | Back inferred | cont. of 81, cont. of 83 | 1085 | 7551 | 2 | 1 |
| 14766 | Missing | 85 | 470 | 3120 | 3 | 3 |
| 14772 | Missing | 84, 85 | 464 | 3060 | 4 | 4 |
| 14776 | Missing | 90 | 508 | 3250 | 1 | 1 |
| 14781 | Missing | 91 | 509 | 3252 | 1 | 1 |
| 14783 | Missing | cont. of 91 | 510 | 3253 | 1 | 1 |
| 14838 | Missing | 90 | 471 | 3130 | 2 | 2 |
| 14839 | Missing | 91 | 472 | 3132 | 2 | 2 |
| 14841 | Missing | cont. of 91 | 473 | 3133 | 2 | 2 |
| 14849 | Missing | 90, 92 | 534 | 3360 | 5 | 5 |
| 14854 | Missing | 91, 93 | 535 | 3362 | 5 | 5 |
| 14856 | Missing | cont. of 91, cont. of 93 | 536 | 3363 | 5 | 5 |
| 14867 | Missing | 92 | 492 | 3200 | 1 | 1 |
| 14870 | Missing | 93 | 493 | 3202 | 1 | 1 |
| 14872 | Missing | 87, 89 | 479 | 3152 | 6 | 6 |
| 14874 | Missing | 86, 88 | 478 | 3150 | 6 | 6 |
| 14875 | Missing | 87, 89 | 481 | 3162 | 11 | 11 |
| 14877 | Missing | 86, 88 | 480 | 3160 | 11 | 11 |
| 14882 | Missing | 87, 89 | 533 | 3352 | 10 | 10 |
| 14884 | Missing | 86, 88 | 532 | 3350 | 10 | 10 |
| 14885 | Missing | 87, 89 | 516 | 3282 | 9 | 9 |
| 14887 | Missing | 86, 88 | 515 | 3280 | 9 | 9 |
| 14892 | Missing | 89, 91, 93 | 522 | 3302 | 13 | 13 |
| 14894 | Missing | 88, 90, 92 | 521 | 3300 | 13 | 13 |
| 14895 | Missing | 91, 93 | 524 | 3312 | 3 | 3 |
| 14897 | Missing | 90, 92 | 523 | 3310 | 3 | 3 |
| 14898 | Missing | 89 | 529 | 3332 | 3 | 3 |
| 14900 | Missing | 88 | 528 | 3330 | 3 | 3 |
| 14919 | Missing | 89, 91 | 487 | 3182 | 6 | 6 |
| 14921 | Missing | 88, 90 | 486 | 3180 | 6 | 6 |
| 14929 | Missing | 91 | 531 | 3342 | 1 | 1 |
| 14931 | Missing | 90 | 530 | 3340 | 1 | 1 |
| 14938 | Missing | 91 | 491 | 3192 | 2 | 2 |
| 14940 | Missing | 90 | 490 | 3190 | 2 | 2 |
| 14944 | Missing | 89, 93 | 497 | 3222 | 3 | 3 |
| 14946 | Missing | 88, 92 | 496 | 3220 | 3 | 3 |
| 14947 | Missing | 91 | 512 | 3262 | 3 | 3 |
| 14949 | Missing | 90 | 511 | 3260 | 3 | 3 |
| 14950 | Missing | 91, 93 | 544 | 3392 | 2 | 2 |
| 14952 | Missing | 90, 92 | 543 | 3390 | 2 | 2 |
| 14956 | Missing | 91, 93 | 548 | 3412 | 6 | 6 |
| 14958 | Missing | 90, 92 | 547 | 3410 | 6 | 6 |
| 14966 | Missing | 93 | 556 | 3432 | 2 | 2 |
| 14968 | Missing | 92 | 555 | 3430 | 2 | 2 |
| 14977 | Missing | 93 | 495 | 3212 | 1 | 1 |
| 14979 | Missing | 92 | 494 | 3210 | 1 | 1 |
| 14980 | Missing | 95 | 570 | 3492 | 1 | 1 |
| 14982 | Missing | 94 | 569 | 3490 | 1 | 1 |
| 14983 | Missing | 92 | 503 | 3240 | 2 | 2 |
| 14984 | Missing | 93 | 504 | 3242 | 2 | 2 |
| 14986 | Missing | cont. of 93 | 505 | 3243 | 2 | 2 |
| 14994 | Missing | 95 | 574 | 3512 | 20 | 20 |
| 14996 | Missing | 94 | 573 | 3510 | 20 | 20 |
| 14997 | Missing | 94 | 566 | 3480 | 1 | 1 |
| 14998 | Missing | 95 | 567 | 3482 | 1 | 1 |
| 15000 | Missing | cont. of 95 | 568 | 3483 | 1 | 1 |
| 15008 | Missing | 95 | 563 | 3462 | 1 | 1 |
| 15010 | Missing | 94 | 562 | 3460 | 1 | 1 |
| 15011 | Missing | 97 | 2099 | 16622 | 3 | 3 |
| 15014 | No identity | 96 | 2098 | 16620 | 3 | 3 |
| 15016 | Missing | 97 | 2101 | 16632 | 20 | 20 |
| 15019 | No identity | 96 | 2100 | 16630 | 20 | 20 |
| 15058 | Missing | 189, 191, 195, 199, 201, 203 | 890 | 5802, 5812, 5872, 6012, 7092, 7102 | 15 | 11 |
| 15063 | Missing | 187, 191 | 893 | 5822, 5842 | 6 | 6 |
| 15090 | Missing | 191, 197, 203 | 909 | 5952, 7142 | 4 | 3 |
| 15119 | Missing | 187 | 867 | 6772 | 1 | 1 |
| 15220 | Missing | 197, 199, 203 | 1004 | 6852, 6902 | 3 | 2 |
| 15239 | Missing | 197, 199, 203 | 1053 | 7292 | 6 | 4 |
| 15261 | Missing | 201 | 1068 | 7442 | 1 | 1 |
| 15289 | Missing | 199, 203 | 1049 | 7272 | 2 | 1 |
| 15345 | Missing | 180 | 827 | 5320 | 7 | 7 |
| 15357 | Missing | 180 | 829 | 5340 | 2 | 2 |
| 15363 | Missing | 180 | 825 | 5300 | 1 | 1 |
| 15365 | Missing | 181 | 830 | 5350 | 2 | 2 |
| 15367 | Missing | cont. of 40, cont. of 181 | 36 | 331, 5351 | 4 | 3 |
| 15375 | Missing | 181 | 831 | 5360 | 1 | 1 |
| 15377 | Missing | cont. of 181 | 832 | 5361 | 1 | 1 |
| 15471 | Missing | cont. of 113, cont. of 129 | 644 | 3761 | 2 | 1 |
| 15491 | Missing | cont. of 123, cont. of 129 | 653 | 3811 | 4 | 2 |
| 15513 | Missing | cont. of 118, cont. of 123 | 646 | 3771 | 5 | 5 |
| 15523 | Missing | cont. of 113 | 661 | 3851 | 15 | 15 |
| 15539 | Missing | cont. of 123, cont. of 129 | 659 | 3841 | 2 | 1 |
| 15565 | Missing | cont. of 113, cont. of 118, cont. of 123, cont. of 129 | 649 | 3791 | 10 | 8 |
| 15575 | Missing | cont. of 108, cont. of 113 | 655 | 3821 | 20 | 20 |
| 15637 | Missing | cont. of 128 | 700 | 4111 | 1 | 1 |
| 15689 | Missing | cont. of 128 | 692 | 4051 | 1 | 1 |
| 15721 | Missing | 141 | 715 | 4240 | 13 | 13 |
| 15723 | Missing | 141 | 714 | 4230 | 10 | 10 |
| 15725 | Missing | 142 | 716 | 4250 | 23 | 23 |
| 15740 | Assumed | cont. of 58 | 68 | 1217 | 1 | 1 |
| 16269 | Assumed | 253 | 1594 | 12110 | 23 | 23 |
| 16271 | Assumed | cont. of 253 | 1595 | 12111 | 23 | 23 |
| 16289 | Assumed | 255 | 1598 | 12130 | 23 | 23 |
| 16685 | Missing | 104 | 596 | 3590 | 5 | 5 |
| 16690 | Missing | 104 | 581 | 3540 | 4 | 4 |
| 16715 | Missing | 104 | 593 | 3580 | 3 | 3 |
| 16725 | Missing | 104 | 611 | 3640 | 9 | 9 |
| 16730 | Missing | 104 | 584 | 3550 | 1 | 1 |
| 16735 | Missing | 104 | 590 | 3570 | 1 | 1 |
| 16755 | Missing | 105 | 617 | 3660 | 15 | 15 |
| 16760 | Missing | 105 | 620 | 3670 | 4 | 4 |
| 16780 | Missing | 105 | 629 | 3700 | 4 | 4 |
| 16836 | Missing | 150 | 729 | 4370 | 12 | 12 |
| 16844 | Missing | 150, 151 | 730 | 4380 | 7 | 7 |
| 16856 | Missing | 151 | 732 | 4400 | 1 | 1 |
| 16883 | Missing | 163 | 752 | 4580 | 14 | 14 |
| 16886 | Missing | 163 | 755 | 4610 | 7 | 7 |
| 16895 | Missing | 163 | 751 | 4570 | 2 | 2 |
| 16898 | Missing | 164 | 758 | 4640 | 5 | 5 |
| 16901 | Missing | 164 | 756 | 4620 | 12 | 12 |
| 16904 | Missing | 164 | 757 | 4630 | 6 | 6 |
| 16907 | Missing | 165 | 760 | 4660 | 13 | 13 |
| 16910 | Missing | 165 | 759 | 4650 | 10 | 10 |
| 16919 | Missing | 168 | 765 | 4700 | 14 | 14 |
| 16921 | Missing | 168 | 763 | 4690 | 4 | 4 |
| 16923 | Missing | cont. of 168 | 764 | 4691 | 4 | 4 |
| 16931 | Missing | 168 | 766 | 4710 | 5 | 5 |
| 17159 | Missing | 159 | 747 | 4550 | 23 | 23 |
| 17161 | Missing | 160 | 748 | 4552 | 23 | 23 |

<details>
<summary>Additional receiver fields on 231 unique files (solo strikes, taunts, evasion and other positional slots)</summary>

| Receiver file | Catalog placement | Singles slots or continuation parents | Record IDs | Master IDs | Assignments | Owners |
| --- | --- | --- | --- | --- | --- | --- |
| 13092 | Missing | 173, 177 | 772 | 4770 | 3 | 2 |
| 13093 | Missing | 173, 176 | 776 | 4810 | 2 | 1 |
| 13094 | Missing | 172, 173 | 774 | 4790 | 16 | 16 |
| 13095 | Missing | 172 | 775 | 4800 | 4 | 4 |
| 13096 | Missing | 172, 173, 176, 177, 178 | 770 | 4750 | 8 | 6 |
| 13097 | Missing | 172 | 779 | 4840 | 1 | 1 |
| 13099 | Missing | 173 | 773 | 4780 | 1 | 1 |
| 13101 | Missing | 172 | 782 | 4870 | 4 | 4 |
| 13102 | Missing | 172 | 778 | 4830 | 1 | 1 |
| 13106 | Missing | 172 | 785 | 4900 | 1 | 1 |
| 13112 | Missing | 175, 176, 177, 179 | 800 | 5050 | 6 | 2 |
| 13117 | Missing | 174 | 786 | 4910 | 21 | 21 |
| 13121 | Missing | 174, 175, 176, 177, 178, 179 | 790 | 4950 | 78 | 23 |
| 13123 | Missing | 174 | 805 | 5100 | 1 | 1 |
| 15031 | Missing | 186, 188, 190 | 979 | 6620 | 6 | 6 |
| 15037 | Missing | 190 | 942 | 6260 | 1 | 1 |
| 15044 | Missing | 186 | 937 | 6210 | 1 | 1 |
| 15045 | Missing | 176, 177, 186, 188 | 936 | 6200 | 25 | 18 |
| 15046 | Missing | 186, 205 | 873 | 5690 | 3 | 2 |
| 15052 | Missing | 186, 190 | 962 | 6460 | 2 | 2 |
| 15053 | Missing | 190, 205 | 874 | 5700 | 2 | 1 |
| 15060 | Missing | 188 | 915 | 6010 | 1 | 1 |
| 15061 | Missing | 190 | 889 | 5800 | 1 | 1 |
| 15062 | Missing | 190 | 891 | 5810 | 2 | 2 |
| 15065 | Missing | 178, 186, 190, 205 | 892 | 5820 | 8 | 6 |
| 15066 | Missing | 188, 190, 205 | 900 | 5870 | 9 | 7 |
| 15068 | Missing | 186 | 969 | 6530 | 1 | 1 |
| 15092 | Missing | 190 | 908 | 5950 | 1 | 1 |
| 15093 | Missing | 186 | 938 | 6220 | 1 | 1 |
| 15105 | Missing | 188, 190 | 916 | 6020 | 2 | 2 |
| 15107 | Missing | 186, 188 | 903 | 5900 | 2 | 2 |
| 15135 | Missing | 186 | 984 | 6670 | 1 | 1 |
| 15136 | Missing | 177, 179 | 875 | 5710 | 2 | 1 |
| 15151 | Missing | 190 | 964 | 6480 | 1 | 1 |
| 15152 | Missing | 190 | 919 | 6050 | 1 | 1 |
| 15154 | Missing | 186 | 901 | 5880 | 1 | 1 |
| 15155 | Missing | 186, 190 | 883 | 5770 | 5 | 5 |
| 15160 | Missing | 205 | 963 | 6470 | 2 | 2 |
| 15166 | Missing | 190 | 896 | 5840 | 1 | 1 |
| 15167 | Missing | 205 | 866 | 5660 | 13 | 13 |
| 15175 | Missing | 186 | 994 | 6770 | 1 | 1 |
| 15194 | Missing | 177, 179, 188 | 877 | 5730 | 3 | 1 |
| 15197 | Missing | 190, 205 | 881 | 5760 | 2 | 1 |
| 15198 | Missing | 177, 188 | 988 | 6710 | 3 | 2 |
| 15199 | Missing | 177, 188 | 858 | 5600 | 4 | 2 |
| 15202 | Missing | 190 | 880 | 5750 | 1 | 1 |
| 15203 | Missing | 190 | 876 | 5720 | 1 | 1 |
| 15207 | Missing | 196, 198, 200, 202 | 1010 | 6910 | 22 | 14 |
| 15208 | Missing | 198, 200, 202 | 1011 | 6920 | 5 | 3 |
| 15210 | Missing | 198, 202 | 1007 | 6880 | 2 | 1 |
| 15215 | Missing | 196, 198, 200 | 1027 | 7070 | 8 | 7 |
| 15216 | Missing | 200 | 1038 | 7180 | 1 | 1 |
| 15218 | Missing | 196 | 1031 | 7110 | 1 | 1 |
| 15222 | Missing | 196 | 1009 | 6900 | 1 | 1 |
| 15227 | Missing | 194, 196, 198, 200, 202 | 1020 | 7000 | 5 | 3 |
| 15228 | Missing | 194, 198, 202, 204 | 1029 | 7090 | 4 | 3 |
| 15231 | Missing | 196 | 1017 | 6980 | 1 | 1 |
| 15234 | Missing | 194, 196 | 1016 | 6970 | 4 | 4 |
| 15241 | Missing | 196, 198, 202 | 1052 | 7290 | 6 | 4 |
| 15257 | No identity | 192, 204 | 1047 | 7260 | 30 | 22 |
| 15260 | Missing | 196, 200, 202 | 1006 | 6870 | 6 | 5 |
| 15266 | Missing | 192, 194, 200, 202 | 1001 | 6830 | 20 | 14 |
| 15270 | Missing | 192, 194, 198 | 1005 | 6860 | 6 | 6 |
| 15272 | Missing | 194, 200 | 1030 | 7100 | 2 | 2 |
| 15276 | Missing | 194, 196, 198, 202 | 1035 | 7150 | 7 | 5 |
| 15277 | Missing | 202 | 1037 | 7170 | 1 | 1 |
| 15280 | Missing | 198 | 1025 | 7050 | 1 | 1 |
| 15282 | Missing | 196, 198, 200 | 1033 | 7130 | 4 | 3 |
| 15283 | Missing | 198, 202 | 1003 | 6850 | 2 | 1 |
| 15286 | No identity | 196, 202 | 1034 | 7140 | 3 | 2 |
| 15291 | Missing | 198, 202 | 1048 | 7270 | 2 | 1 |
| 15306 | Missing | 196 | 1032 | 7120 | 1 | 1 |
| 15320 | Missing | 204 | 1018 | 6990 | 13 | 13 |
| 15321 | Missing | 208 | 1117 | 7770 | 22 | 22 |
| 15322 | Missing | 208 | 1116 | 7760 | 1 | 1 |
| 15338 | No identity | 200 | 1072 | 7440 | 1 | 1 |
| 15341 | Missing | 200 | 1074 | 7460 | 2 | 2 |
| 15342 | Missing | 207 | 1113 | 7730 | 14 | 14 |
| 15343 | Missing | 207 | 1115 | 7750 | 8 | 8 |
| 15344 | Missing | 207 | 1114 | 7740 | 1 | 1 |
| 15727 | Missing | 217 | 1256 | 9160 | 1 | 1 |
| 15728 | Missing | 217 | 1262 | 9220 | 4 | 4 |
| 15730 | Missing | 217 | 1259 | 9190 | 4 | 4 |
| 15732 | Missing | 217 | 1258 | 9180 | 3 | 3 |
| 15734 | Missing | 217 | 1261 | 9210 | 10 | 10 |
| 15735 | Missing | 217 | 1260 | 9200 | 1 | 1 |
| 16170 | Missing | 213 | 1171 | 8310 | 8 | 8 |
| 16172 | Missing | 213 | 1186 | 8460 | 13 | 13 |
| 16173 | Missing | 213 | 1172 | 8320 | 2 | 2 |
| 16213 | Missing | 214 | 1232 | 8920 | 1 | 1 |
| 16215 | Missing | 214 | 1217 | 8770 | 18 | 18 |
| 16217 | Missing | 214 | 1235 | 8950 | 2 | 2 |
| 16218 | Missing | 214 | 1248 | 9080 | 1 | 1 |
| 16246 | Missing | 214 | 1214 | 8740 | 1 | 1 |
| 16520 | Missing | 209 | 1126 | 7860 | 2 | 2 |
| 16521 | Missing | 209 | 1128 | 7880 | 1 | 1 |
| 16522 | Missing | 209, 210 | 1125 | 7850 | 3 | 3 |
| 16523 | Missing | 209, 210 | 1148 | 8080 | 11 | 11 |
| 16524 | Missing | 209, 210 | 1149 | 8090 | 3 | 3 |
| 16525 | Missing | 210 | 1146 | 8060 | 1 | 1 |
| 16529 | Missing | 210 | 1130 | 7900 | 1 | 1 |
| 16530 | Missing | 210 | 1138 | 7980 | 2 | 2 |
| 16531 | Missing | 209, 210 | 1129 | 7890 | 2 | 2 |
| 16533 | Missing | 209, 210 | 1135 | 7950 | 2 | 2 |
| 16534 | Missing | 210 | 1136 | 7960 | 1 | 1 |
| 16535 | Missing | 209, 210 | 1120 | 7800 | 2 | 2 |
| 16536 | Missing | 209, 210 | 1124 | 7840 | 8 | 8 |
| 16537 | Missing | 209 | 1121 | 7810 | 1 | 1 |
| 16540 | Missing | 209 | 1119 | 7790 | 1 | 1 |
| 16545 | Missing | 209 | 1137 | 7970 | 1 | 1 |
| 16546 | Missing | 209 | 1118 | 7780 | 2 | 2 |
| 16547 | Missing | 209 | 1132 | 7920 | 2 | 2 |
| 16551 | Missing | 211, 212 | 1152 | 8120 | 17 | 17 |
| 16553 | Missing | 211 | 1161 | 8210 | 1 | 1 |
| 16555 | Missing | 212, 215, 216 | 1163 | 8230 | 64 | 23 |
| 16557 | Missing | 211, 212 | 1156 | 8160 | 3 | 3 |
| 16560 | Missing | 211 | 1154 | 8140 | 1 | 1 |
| 16561 | Missing | 212 | 1151 | 8110 | 1 | 1 |
| 16562 | Missing | 211, 212 | 1150 | 8100 | 4 | 2 |
| 16563 | Missing | 211 | 1159 | 8190 | 1 | 1 |
| 16822 | Missing | 272 | 1667 | 12820 | 2 | 2 |
| 16823 | Missing | 272 | 1665 | 12800 | 5 | 5 |
| 16825 | Missing | 272 | 1666 | 12810 | 6 | 6 |
| 16862 | Missing | 218 | 738 | 4460 | 22 | 22 |
| 16864 | Missing | 218 | 737 | 4450 | 1 | 1 |
| 16865 | Missing | 219 | 740 | 4480 | 18 | 18 |
| 16866 | Missing | 219 | 741 | 4490 | 5 | 5 |
| 16867 | Missing | 222 | 743 | 4510 | 23 | 23 |
| 16869 | Missing | 223 | 745 | 4530 | 23 | 23 |
| 16874 | Missing | 273, 275 | 1670 | 12850 | 6 | 6 |
| 16875 | Missing | 275 | 1672 | 12870 | 1 | 1 |
| 16876 | Missing | 273 | 1671 | 12860 | 1 | 1 |
| 16877 | Missing | 281 | 1673 | 12880 | 5 | 5 |
| 16878 | Missing | 274 | 1675 | 12900 | 3 | 3 |
| 16880 | Missing | 274 | 1676 | 12910 | 3 | 3 |
| 16881 | Missing | 278 | 1678 | 12930 | 1 | 1 |
| 16882 | Missing | 278 | 1677 | 12920 | 5 | 5 |
| 16941 | Missing | 279, 280 | 1679 | 12940 | 44 | 22 |
| 16991 | Missing | 228, 230, 235 | 1369 | 10290 | 3 | 2 |
| 16995 | Missing | 229 | 1316 | 9760 | 1 | 1 |
| 17005 | Missing | 227, 228, 229, 235 | 1896 | 15060 | 10 | 5 |
| 17007 | Missing | 230 | 1373 | 10330 | 1 | 1 |
| 17016 | Missing | 227, 230 | 1317 | 9770 | 2 | 2 |
| 17019 | Missing | 227, 228, 229, 230 | 1892 | 15020 | 5 | 3 |
| 17033 | Missing | 230 | 1318 | 9780 | 1 | 1 |
| 17041 | Missing | 227, 228, 229 | 1355 | 10150 | 4 | 2 |
| 17058 | Missing | 228, 229, 230, 235 | 1331 | 9910 | 4 | 2 |
| 17068 | Missing | 227, 228, 229 | 1446 | 11060 | 3 | 1 |
| 17072 | Missing | 227 | 1367 | 10270 | 1 | 1 |
| 17088 | Missing | 235 | 1406 | 10660 | 8 | 8 |
| 17104 | Missing | 227, 228, 229, 230 | 1336 | 9960 | 5 | 4 |
| 17105 | Missing | 227, 228, 229, 235 | 1397 | 10570 | 10 | 6 |
| 17106 | Missing | 230 | 1424 | 10840 | 1 | 1 |
| 17118 | Missing | 230 | 1341 | 10010 | 1 | 1 |
| 17126 | Missing | 231 | 1449 | 11090 | 10 | 10 |
| 17129 | Missing | 231 | 1961 | 15710 | 4 | 4 |
| 17132 | Missing | 231 | 1451 | 11110 | 1 | 1 |
| 17133 | Missing | 231 | 1452 | 11120 | 1 | 1 |
| 17138 | Missing | 231 | 1462 | 11220 | 1 | 1 |
| 17141 | Missing | 232 | 1464 | 11240 | 10 | 10 |
| 17142 | Missing | 232 | 1465 | 11250 | 5 | 5 |
| 17144 | Missing | 233 | 1473 | 11330 | 6 | 6 |
| 17147 | Missing | 233 | 1476 | 11360 | 2 | 2 |
| 17148 | Missing | 233 | 1475 | 11350 | 7 | 7 |
| 17151 | Missing | 233 | 1472 | 11320 | 7 | 7 |
| 17152 | Missing | 233 | 1471 | 11310 | 1 | 1 |
| 17154 | Missing | 234 | 1484 | 11440 | 21 | 21 |
| 17186 | Missing | 224 | 1698 | 13080 | 1 | 1 |
| 17208 | Missing | 227 | 1340 | 10000 | 1 | 1 |
| 17226 | Missing | 230, 235 | 1829 | 14390 | 2 | 1 |
| 17228 | Missing | 230 | 1832 | 14420 | 1 | 1 |
| 17239 | Missing | 227, 228, 229 | 1818 | 14280 | 3 | 1 |
| 17244 | Missing | 228, 229 | 1890 | 15000 | 2 | 1 |
| 17245 | Missing | 230, 235 | 1812 | 14220 | 2 | 1 |
| 17250 | Missing | 230 | 1931 | 15410 | 1 | 1 |
| 17252 | Missing | 230 | 1836 | 14460 | 1 | 1 |
| 17259 | Missing | 229, 230, 235 | 1891 | 15010 | 4 | 3 |
| 17268 | Missing | 231 | 1950 | 15600 | 1 | 1 |
| 17275 | Missing | 231 | 1949 | 15590 | 1 | 1 |
| 17284 | Missing | 232 | 1469 | 11290 | 2 | 2 |
| 17291 | Missing | 232 | 1468 | 11280 | 1 | 1 |
| 17298 | Missing | 234 | 1488 | 11480 | 1 | 1 |
| 17302 | Missing | 234 | 1991 | 16010 | 1 | 1 |
| 17303 | Missing | 220 | 1683 | 12960 | 23 | 23 |
| 17304 | Missing | 221 | 1684 | 12970 | 23 | 23 |
| 17323 | Missing | 224 | 1689 | 12990 | 9 | 9 |
| 17327 | Missing | 224 | 1693 | 13030 | 1 | 1 |
| 17328 | Missing | 224 | 1719 | 13290 | 2 | 2 |
| 17330 | Missing | 224 | 1720 | 13300 | 3 | 3 |
| 17336 | Missing | 224 | 1695 | 13050 | 2 | 2 |
| 17339 | Missing | 224 | 1708 | 13180 | 1 | 1 |
| 17346 | Missing | 224 | 1697 | 13070 | 1 | 1 |
| 17348 | Missing | 224 | 1703 | 13130 | 1 | 1 |
| 17352 | Missing | 224 | 1690 | 13000 | 1 | 1 |
| 17353 | Missing | 224 | 1724 | 13340 | 1 | 1 |
| 17359 | Missing | 226 | 1759 | 13690 | 2 | 2 |
| 17364 | Missing | 226 | 1761 | 13710 | 1 | 1 |
| 17367 | Missing | 226 | 1785 | 13950 | 9 | 9 |
| 17378 | Missing | 226 | 1760 | 13700 | 1 | 1 |
| 17385 | Missing | 226 | 1795 | 14050 | 1 | 1 |
| 17386 | Missing | 226 | 1765 | 13750 | 1 | 1 |
| 17388 | Missing | 226 | 1772 | 13820 | 1 | 1 |
| 17389 | Missing | 226 | 1794 | 14040 | 4 | 4 |
| 17391 | Missing | 226 | 1766 | 13760 | 2 | 2 |
| 17393 | Missing | 226 | 1757 | 13670 | 1 | 1 |
| 17401 | Missing | 227, 228, 229 | 1809 | 14190 | 6 | 2 |
| 17402 | Missing | 230 | 1810 | 14200 | 2 | 2 |
| 17408 | Missing | 227, 228, 229 | 1816 | 14260 | 3 | 1 |
| 17417 | Missing | 227, 228, 229, 235 | 1825 | 14350 | 4 | 1 |
| 17429 | Missing | 227, 228, 229, 235 | 1814 | 14240 | 4 | 1 |
| 17430 | Missing | 230 | 1817 | 14270 | 1 | 1 |
| 17432 | Missing | 227 | 1843 | 14530 | 1 | 1 |
| 17437 | Missing | 227 | 1815 | 14250 | 1 | 1 |
| 17449 | Missing | 230 | 1813 | 14230 | 1 | 1 |
| 17454 | Missing | 228 | 1840 | 14500 | 1 | 1 |
| 17456 | Missing | 230, 235 | 1824 | 14340 | 2 | 1 |
| 17462 | Missing | 227, 228, 229 | 1831 | 14410 | 3 | 1 |
| 17463 | Missing | 227, 228, 229, 235 | 1826 | 14360 | 7 | 2 |
| 17468 | Missing | 235 | 1811 | 14210 | 2 | 2 |
| 17498 | Missing | 231 | 1948 | 15580 | 2 | 2 |
| 17499 | Missing | 231 | 1954 | 15640 | 1 | 1 |
| 17500 | Missing | 231 | 1953 | 15630 | 1 | 1 |
| 17504 | Missing | 232 | 1972 | 15820 | 1 | 1 |
| 17505 | Missing | 232 | 1969 | 15790 | 2 | 2 |
| 17509 | Missing | 232 | 1976 | 15860 | 1 | 1 |
| 17510 | Missing | 232 | 1970 | 15800 | 1 | 1 |
| 17513 | Missing | 225 | 1992 | 16020 | 18 | 18 |
| 17514 | Missing | 225 | 1996 | 16060 | 2 | 2 |
| 17515 | Missing | 225 | 1997 | 16070 | 1 | 1 |
| 17516 | Missing | 225 | 1995 | 16050 | 1 | 1 |
| 17518 | Missing | 225 | 2000 | 16100 | 1 | 1 |

</details>

## Integration boundary

Ground broadening relies on approved placements for the opening and its resolved continuation, consistent Mat admission, and explicit CPU capability changes if exposed. Dive broadening needs a decision on state 99, receiver selection, eligible auto-cover surfaces/facing and how a dive interrupts an active pair. The giant fallback needs placement evidence for 17159 and its reversal path, while KC-D4 still needs the five BVH reviews and an endpoint seam check for the five distinct incoming source records. The inventory is ready for those evidence and implementation passes.
