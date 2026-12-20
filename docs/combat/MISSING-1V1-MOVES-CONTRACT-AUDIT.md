# Missing 1v1 move types pre-integration contract audit

**Phase A3 · 2026-12-19 · Orca Run `run_ffac29e809b9`.** Base `cb5da70ca7fddecd7f82022d602671d2b2531251`, child branch `chaotix610/audit-missing-1v1-moves`. The [handoff](../HANDOFF.md#next-work-in-order) recommends Codex gpt-6.2-sol for TypeScript integration and regression gates, and a Blender-enabled model for animation evidence. This is the Phase A3 handoff under the audit-only edit scope.

Slots `217` and `218` are solo strikes. `217` already has a playback state and startup clips. `218` needs its own apron strike state. Slot `225` has no in-match consumer and belongs with entrance work. The 11 aerial slots need source-specific launch contracts. Slot `272` additionally depends on apron running. Slot `265` has two `assumed` receiver placements on the Singles roster, and `266` raises the combined Singles count to six. No audited dive has a live outcome row.

## 1. Baseline gate

| Check | Base `cb5da70c` |
| --- | --- |
| Catalog | **4,035 clips**, **903 shared** and **3,132 moves**. **592** explicit file identities and **130** locomotion files. |
| Startup | **537** Match Dev, **914** distinct numeric files in the union across the **23** bundled Singles wrestlers. Match Dev's Austin and AKI Man share the Austin donor moveset. |
| Singles | **529** directed certificates, **483** front and **529** rear running-grapple entries, **4,186** ground openers. SHA-256 `eeba7eba18a275d1956034ce39304e1aa6dae734512725a53c638c80562e242c`. |
| M10-08 | **110** replays, **55/55** pair-identical, **396,000** updates. SHA-256 `4fe3acbc9d77e917bf0c30641e3d648a1e9684ae28ce3b9ab2b1b1a148058eb9`. |
| Recorded release gate | **1,949/1,949** Vitest, **98/98** development combat Chromium and **24/24** production Chromium. The Chromium results are inherited from the verified base. |

The live catalog probe reproduced both startup counts. A focused Vitest run of the directed Singles certificate and the two 3,600-update replay tests passed **3/3** and reproduced both full digests. The replay aggregate writes each ordered per-trace SHA-256 followed by LF. The certificate aggregate writes each ordered `actorId>opponentId:JSON.stringify(certificate)` followed by LF.

[Handoff validation](../HANDOFF.md#validation-and-session-notes) · [Catalog and startup assertions](../../tests/combat/catalog.test.ts) · [Directed certificate digest](../../tests/combat/singlesRoster.test.ts#L308) · [M10-08 digest](../../tests/combat/cpuIntegration.test.ts#L357)

## 2. Source entry contracts

`+0x82` is the source location field and `+0x86` the source run flags. In the table, `38:x` and `3C:x` mean a bitmask `x` in `params+0x38` and `params+0x3C` respectively. A dash means the resolved source tables provide no additional requirement or fallback. Confirmed slot-selector rows and static handler/setter rows have different evidence strength. The handler addresses below are source addresses.

| Slot and catalog key | Source state and handler | Input, capability and predicates |
| --- | --- | --- |
| **217** `ducking_strike` | `79` `0x8013FBB8` → `37` `0x80123A78`. `78` `0x8013F9DC` shares the getting-up family and the `231` taunt route. | Hold R and press B while the `+0xB2` recovery window is live. R+A instead branches to grapple attempt `80` step 7. The direct strike trace is from 79. The 78 static targets include 27/70/71/81/82. No capability bit or specific launch-range prerequisite is listed. |
| **218** `apron_kick_to_inside` | `1` `0x800E5EB8` → apron selector `0x8013E6C0` → `31` `0x80123058`, shared handler with `32/33`. | B with actor `+0x82&2`, D-pad matches side-indexed `0x8014D220[edge]` (Down/Left/Up/Right for edges 0–3), or direction fails the test and the opponent is in the ring. The opposite `219` uses `0x8014D218[edge]` (Up/Right/Down/Left) or opponent `+0x82&0x3C4`. No dedicated capability bit, distance or posture check is listed for `218`. |
| **225** `walking_style` | No traced match state or handler. | Stored, category 122, with no match trigger, capability bit, or combat fallback. It is grouped with entrance cosmetics in the editor. |
| **265** `running_diving_attack_1` | `3` `0x8010EFB0` → selector `0x80110410` → `113` `0x8013BB78`, picked file in `+0x308`. | A **held**, ring runner toward ropes, first leg with `+0x86&2` clear (no-D-pad run), outside opponent `+0x82&0x44`, no whipped bit `0x20`. `38:0x200`; record flag `0x20` sets `38:0x4` for 390 instead of 180. |
| **266** `running_diving_attack_2` | Same `3 → 113` selector and handler. | A **held**, ring runner, outside opponent, `+0x86&2` set in the source selector, no whipped bit. `38:0x400`; `38:0x8` gives 390 instead of 180 when the assigned record has `0x20`. Directed runs already set bit 2 at entry, before the first physical bounce. |
| **267** `running_diving_taunt` | Same `3 → 113` selector and handler. | A held or stick tilted, `(+0x86&0xA)==2`, outside opponent, no whipped bit. `38:0x800`, 180 reach gate, and the selected 265/266 attack has priority on A when available. |
| **268** `flying_attack_to_outside` | Ring-side `1 → 114` `0x8013B0B4`, selector `0x8013D630`. | A **pressed** at the ropes, opponent outside, `38:0x1000` selects the stored attack. Without the bit the selector plays engine `12103/12104`. No numeric rope-distance cutoff is pinned by the slot row. |
| **269** `springboard_attack_to_inside` | `1 → 115` `0x8013B34C`. | At the ropes, D-pad toward them + A **pressed**, `38:0x2000`, opponent in ring and lying. Aim around inward rope-side yaw ±20°. |
| **270** `flying_second_turnbuckle_laying_opponent` | `1 → 116` `0x8013B34C`, chooser `0x8013E280`. | A **pressed** + D-pad into the corner, `38:0x4000`, opponent in ring and lying. Aim corner inward ±20°. The state CSV has constant `269` for both 115 and 116. The slot CSV explicitly selects `270` on this entry and governs the proposed selection. |
| **272** `running_flying_attack_from_apron` | Apron `3 → 118` `0x8013B538`, shares the `117` handler. | A **held** while running along the apron, `38:0x10000`, opponent outside `+0x82&0x44`. Source aim point is 480.8 cm out from the corner. |
| **273** `flying_attack_to_ring_standing` | Apron `1 → 119` `0x8013B704`, `0x8013B884` sets `+0x308`. | Inward D-pad + A **pressed**, `38:0x20000`, standing target in ring. Aim around own facing ±30°. |
| **274** `flying_attack_to_ring_laying` | Same `1 → 119` chooser and handler. | Inward D-pad + A **pressed**, `38:0x40000`, ring target lying, pinning, pinned or in a hold whose record lacks `0x800000`. Own facing ±30°. |
| **275** `flying_attack_to_ring_special` | Same `1 → 119` chooser and handler. | Inward D-pad + A **pressed**, Special! with `3C:0x800`, ring target other than lying, own facing ±30°. |
| **278** `rebound_flying_attack` | Ring `3 → 120` `0x8013B9E0` after rebound `4` `0x8010F624`. | A **pressed**, `38:0x80000`, `(+0x86&0xA)==2`, no whip bit, plus source check `0x80111918` whose predicate is unresolved here. Aim side inward ±20°. The slot row supplies no stronger target posture or surface constraint. |

For `265–267`, `0x80110520` measures the **distance along the run line to the ropes** in the inclusive `[R−12,R]` launch window. This is 168–180 or 378–390 cm. Keep target surface eligibility, launch distance and post-launch target reach separate. The movement source puts the ordinary apron run at **12 cm/update** and sends held Run at its corner to the climb. The only aerial Creator candidates with `0x20` are records 1647/1648 (Tumbling Side Flip 01/02). No assigned 265 record has the bit. Four costume rows of one reference wrestler use 1648 in 266, and neither variant is on the Singles roster. [Stored slot catalog](../../data/combat/move-slots.json) · [Slot selectors](../../data/reference/no-mercy/nm-slot-map.csv#L218) · [Player state handlers](../../data/reference/no-mercy/nm-player-states.csv#L115) · [Source motion constants](../../data/reference/no-mercy/nm-movement.csv#L40) · [Apron side tables](../../data/reference/no-mercy/nm-ring-geometry.csv#L26) · [Movement §§4.8, 7.3–7.5](MOVEMENT.md)

The source state table exposes static setter targets, without proving which are reachable on an ordinary 1v1 launch. **113** lists 48/112. **114** lists 1/24/48/52/76/81/82/99/104/112/178. **115/116** share 1/24/48/52. **117/118** share 48. **119** lists 1/24/48/52/76/99/104/178. **120** lists 1/3/4/5/10/21/22/24/28/45/48/52/76/99/104/112/140/178/190/193. **121–123** share 76/99/104/178 via `0x8013C164`. These lists leave route-specific landing, defense and state-resume choices open. [Static setter targets](../../data/reference/no-mercy/nm-player-states.csv#L115)

### Slot 225 and the entrance boundary

The source slot row explicitly marks 225 unread by the match overlay. Slots 224/226 are the neighboring entryway and in-ring entrance taunts, and 225's category-122 records are named walking moves. The source notes mark direct entrance decoding **unverified**. The conclusion for this audit is definitive for matches: there is no source match selector and no live VPG locomotion read. Treat 225 as entrance inventory, with original entrance playback still inferred from the supplied tables. The match engine selects idle `11737 + movementStyle`, directional walk `11752 + 6 × movementStyle + directionIndex`, or shared injury alternatives `11746+` / `11797+`. Those are engine animation tables and body/profile parameters, independent of slot 225. Match Dev and bundled Singles supply style 0. Created wrestlers supply `profile.movementStyle`. The moveset resolver and Character Creator preserve the 225 assignment and editor preview without feeding the match walk tables. [Source slot and neighboring taunts](../../data/reference/no-mercy/nm-slot-map.csv#L225) · [Engine walk rows](../../data/reference/no-mercy/nm-engine-animations.csv#L17) · [Live locomotion](../../src/game/combat/locomotion.ts#L563) · [Bundled and custom setup](../../src/data/combat/singlesRoster.ts#L248) · [Editor categorization](../../src/data/characters/movesetEditor.ts#L61)

## 3. Catalog and ownership

Each cell in the three inventory columns counts **unique master IDs / damage records / actor files / union of actor and raw receiver file numbers**. The last count reports the exact master-table inventory. Playback uses the matching pair association or the actor alone, as described below. All 256 reference costume IDs were reduced to 64 wrestlers after comparing the four costume assignments, including absences, against the live resolved movesets. Singles counts use the actual 23 participant IDs, so AKI Man counts separately on Austin's donor assignments. Creator counts call `eligibleMastersForSlot` and exclude the empty choice. It requires base masters, identity plus move timing for both file fields, and exact slot metadata or an allowed category. [Reference assignments](../../data/reference/no-mercy/nm-resolved-movesets.csv) · [Master table](../../data/reference/no-mercy/nm-master-moves.csv) · [Move data](../../data/reference/no-mercy/nm-move-data.csv) · [Creator candidate predicate](../../src/data/characters/movesetEditor.ts#L117)

| Slot | Reference owners / 64 | Reference inventory | Singles owners / 23 | Singles inventory | Creator candidates | Creator inventory |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 217 | 64 | 9/9/9/12 | 23 | 6/6/6/10 | 11 | 11/11/11/12 |
| 218 | 64 | 3/3/3/4 | 23 | 2/2/2/4 | 3 | 3/3/3/4 |
| 225 | 64 | 9/9/9/11 | 23 | 5/5/5/7 | 11 | 11/11/11/12 |
| 265 | 59 | 5/5/5/10 | 22 | 2/2/2/4 | 11 | 11/11/11/22 |
| 266 | 59 | 10/10/10/20 | 22 | 6/6/6/12 | 11 | 11/11/11/22 |
| 267 | 9 | 2/2/2/3 | 1 | 1/1/1/2 | 2 | 2/2/2/3 |
| 268 | 31 | 4/4/4/5 | 10 | 1/1/1/2 | 4 | 4/4/4/5 |
| 269 | 4 | 1/1/1/2 | 2 | 1/1/1/2 | 1 | 1/1/1/2 |
| 270 | 32 | 4/4/4/6 | 15 | 3/3/3/5 | 5 | 5/5/5/6 |
| 272 | 28 | 4/4/4/5 | 13 | 3/3/3/5 | 4 | 4/4/4/5 |
| 273 | 13 | 3/3/3/5 | 6 | 2/2/2/4 | 4 | 4/4/4/5 |
| 274 | 13 | 2/2/2/4 | 6 | 2/2/2/4 | 3 | 3/3/3/4 |
| 275 | 6 | 2/2/2/3 | 2 | 2/2/2/3 | 4 | 4/4/4/5 |
| 278 | 16 | 2/2/2/3 | 6 | 2/2/2/3 | 2 | 2/2/2/3 |

### Placement, hit, miss and pin evidence

The 11 audited aerial slots resolve to **36 distinct Creator actor files**, including both diving taunts. No key is present in the 19-row `DIVE_OUTCOMES` map. Every scoped record has `endsInPin=false`, including the dives that target a lying opponent. There are no dedicated cover, hit-and-rise, miss or no-pin assets identified for these families. The predecessor packet's embedded-file scan identifies only the adjacent raw receiver for the assigned cases. For Creator-only variants the same move-data, timing and catalog join identifies their companion or the next distinct move. Each exact actor/receiver and clip gap appears in [Appendix A](#appendix-a-exact-master-and-animation-rows). The shared, already-loaded `12105` dodge, `12106/12107/12108` lying reactions and `12626/12627` standing reactions are defender-side resources. A dive may reuse a reviewed reaction and its own actor clip for exit. That would be a Phase B policy decision, with no catalog evidence for a per-move alternative ending. [Dive outcome map](../../src/data/combat/diveOutcomes.ts) · [Embedded-file scan](../animations/dives-and-pins-packet/analysis.json) · [DV-D1–D9](DIVES-AND-PINS-SPEC.md)

| Slots | Companion and outcome evidence |
| --- | --- |
| **265/266** | All category-99 families are **catalog pairs**. The receiver links back to the matching actor and is marked `assumed` at **[0,0,0] m / 0°**. Slot 265 has two such Singles receivers, **16801** Baseball Slide and **16785** Rope Flip. Slot 266 shares both and adds **16793** Diving Body Press, **16795** Diving Elbow, **16799** Suicide Dive and **16805** Corkscrew Attack. There are **10** distinct reference pairs across both slots and **11** permitted by the Creator, including the unassigned Tumbling Side Flip 01 **16786/16787**. The A+1 files are separate animations labeled “(opponent)” in the CSV and explicitly paired in the catalog. Their actual gameplay ownership needs motion and source review. Neighboring A+3/A+4 files are other move actors or companions, sometimes outside the category. They do not establish miss or pin exits. |
| **267** | **16806** Fake Diving Attack and **16807** Flip Over Fake are distinct solo actors, both zero damage and zero reach. The first names 16807 as its raw receiver. The second names **16808** Vaulting Body Press. Both links are adjacent file aliases. There is no paired export or outcome row. Records 1650 and 1651 list actor/target Spirit deltas **+5/−2** and **+7/−5** respectively. Essa Rios owns 1650, the only Singles assignment. The deltas and completion timing need an explicit taunt policy. |
| **268** | Four solo attacks **16808–16811**, each with its own in-clip flight and floor exit. The raw receiver field reads the next actor **16809–16812**. The last is slot 269's Moonsault. **12103/12104** are source no-assignment fallback files, separate from hit and miss outcomes. |
| **269/270** | **16812** Moonsault From 2nd Rope and **16813–16817** second-rope corner actors are solo. **16813** is Rikishi Banzai Drop and **16818** is Asai Moonsault from slot 271. Neither is an outcome for the preceding record. Multiple second-rope actors finish flat or kneeling within their own clips. Each requires a flight and release fit. |
| **272** | Solo **16821–16824**. **16825** in Dropkick's raw receiver field is the actor of unrelated Suplex to Inside (record 720). Its own catalog pair must not be imported into the dive. Exit is in the actor clip and its explicit floor code. |
| **273/274/275** | **16872–16875** are shared solo standing/Special Creator candidates, with separate 273/275 assignments. Their raw partner fields are neighboring actors, including tag-only **16876**. The solo lying actors **16877–16879** end within their own clips. **16880** in the Slingshot Leg Drop receiver field is the slot 278 Lionsault actor. |
| **278** | Solo **16880** Springboad Lionsault (source spelling) and **16881** Back Elbow. Their own end codes are 21 and 20. The raw receiver fields lead to **16881** (another rebound attack) and **16882** (the actor of Double Suplex, record 752). The latter is an unrelated paired export. There is no dedicated rebound hit, miss, cover or no-pin clip. |

All **79 distinct numeric master file fields** matched both embedded GLB ID fields. The same alias pattern occurs on the non-dives. For example, the raw receiver of Chop `9170/1257` is **15737**, the actor of Armbar 01. No 217, 218 or 225 row has an in-family paired receiver. `clipGap=null` establishes identity and timing. Pair role, placement fit and continuity need separate evidence. [Catalog pair links and placements](../../data/animations/animations.json) · [Live gap predicate](../../src/data/combat/animations.ts#L278)

### Running-dive companion seams

A read-only probe decoded the real GLBs through `clipLoader`. It compared the 19 actor joints at the last sample to the 19 companion joints at frame 0. The second distance subtracts the two pelvis positions before comparing the joints, with yaw unchanged. This gives a direct test of the catalog's assumed zero-offset pair and of sequential same-actor pose continuity.

| Record · actor → companion | Mean joint separation, authored origin | Mean pose difference, pelvis aligned |
| --- | ---: | ---: |
| 1639 · 16800 → 16801 Baseball Slide | 9.43 cm | 4.29 cm |
| 1640 · 16804 → 16805 Corkscrew Attack | 0.00 cm | 0.00 cm |
| 1641 · 16792 → 16793 Diving Body Press | 125.70 cm | 6.88 cm |
| 1642 · 16794 → 16795 Diving Elbow | 198.29 cm | 4.65 cm |
| 1643 · 16796 → 16797 Dropkick Through Ropes | 9.56 cm | 4.14 cm |
| 1644 · 16784 → 16785 Rope Flip | 111.33 cm | 4.14 cm |
| 1645 · 16802 → 16803 Sideways Corkscrew Attack | 0.00 cm | 0.00 cm |
| 1646 · 16798 → 16799 Suicide Dive | 130.31 cm | 3.28 cm |
| 1647 · 16786 → 16787 Tumbling Side Flip 01 | 336.49 cm | 10.12 cm |
| 1648 · 16788 → 16789 Tumbling Side Flip 02 | 329.71 cm | 13.87 cm |
| 1649 · 16790 → 16791 3rd Rope Body Press | 185.81 cm | 1.83 cm |

The exact seams for Corkscrew and Sideways Corkscrew and the low relative errors across the other families support **diver continuation** as the leading interpretation of A+1, particularly where the authored origin jumps by more than a metre. Comparison aliases gave pelvis-aligned differences of **20.58 cm** for Fake Diving Attack → Flip Over Fake, **26.21 cm** for Flip Over Fake → Vaulting Body Press, **67.15 cm** for Vaulting Body Press → 3rd Rope Side Body Press, **54.79 cm** for Moonsault From 2nd Rope → Banzai Drop, and **48.60/56.38 cm** for the two 278 actor/alias edges. These give a stronger basis for planning a 113 continuation than simply following A+1 across the other slots. That is animation evidence for ownership, while the source's use of the clip on hit or miss still needs a trace. Until reviewed, these files are provisional continuation dependencies. A large origin jump needs an explicit rebase. `AnimationPlayer.continueWith` assumes a shared authored origin. `PairedMoves` currently flags cross-rope playback only for slots 145–152 with ring/apron actors. Its generic placement and shared boundary logic are unsafe defaults for these cross-surface launches. [Clip sampling and continuation](../../src/game/combat/animation.ts#L63) · [Paired cross-rope rule](../../src/game/combat/pairedMoves.ts#L133) · [Pair boundary](../../src/game/combat/locomotion.ts#L1118)

### Slot 268's unassigned fallback

**12103** resolves to `shared/standing/walking/walk-forward.glb` via the explicit file map. The engine CSV supplies **21 updates**, end code **0**, yaw **0°** and no live locationCode. The on-demand loader can resolve it, and both startup sets omit it. **12104** exists as `assets/animations/unidentified/unnamed/unnamed-12104.glb` with matching embedded IDs and **61 samples / 60 played half-frames**. It has no live catalog identity, no file-map entry and no gameplay timing row. `clipGap(12104)` reports **identity** first. Adding an identity alone would expose **timing**. The prior animation packet measured 0.90 m standing pelvis at both ends and −0.44 m travel in Z, without identifying its exact role. Phase B needs the fallback ordering, root motion and safe exit for the **33/64** reference wrestlers and **13/23** Singles wrestlers without a 268 assignment, including the Austin donor in Match Dev. [Engine CSV](../../data/reference/no-mercy/nm-engine-animations.csv#L176) · [File map](../../data/animations/animation-file-map.json) · [Fallback clip evidence](../animations/elevated-corner-whip-packet.md#21-embedded-id-index--1209912102--nearby-cornerlock-up-scan)

## 4. Live integration touchpoints

### 217. Recovering attack and taunt precedence

- **Recovery and clock.** `Recovery.recovering` runs 79 and 153. It initializes the outstanding phase, offers the get-up taunt before advancing 79, and resumes through the posture-to-kneel clip then **12157**. Quick recovery 78 is actually registered in `reactions.ts`. It plays **12153** with the same taunt callback before its next animation advance. `StrikePreview` wires the callback to `Taunts.requestGettingUp` at both sites. `CombatTimers.getUp` counts down time in lying state 49 (the source B4 path), reaches zero before normal 79 selection, and can be extended by dives. A test of `getUp > 0` on 79 would therefore lose normal recovering attacks. The source `+0xB2` entry window needs a recovery-phase predicate independent of that countdown. Exclude 153 and decide whether direct 12157 rises and the live 78 shortcut get an approved variant. [Recovery](../../src/game/combat/recovery.ts#L281) · [Quick recovery](../../src/game/combat/reactions.ts#L81) · [Timer ownership](../../src/game/combat/combatTimers.ts#L47) · [Host recovery plan](../../src/ui/combat/strikePreview.ts#L268)
- **Sample order and precedence.** `StrikeInput` installs only standing and running selectors. Standing R already enters guard or pickup, so 217 needs selection from the get-up handler with the turn's sampled R+B and the qualified recovery phase. The stick currently commits **231 → 27 step 2** on 78/79 with the seven-update mock path. Decide the order for R+B plus stick, and for R+A+B, before changing that callback. A qualified 217-first rule with existing taunt fallback is a workable candidate. Keep the source R+A step-7 grapple as a separate decision if approved. Do not start both effects or advance the outgoing rise after commit. [Input ownership](../../src/game/combat/strikeInput.ts#L36) · [Get-up taunt and mock rules](../../src/game/combat/taunts.ts#L132)
- **Strike and defense.** `Strikes.start` already admits **37** with `HIT.RECOVERING=0x100`, uses move timing and actor root motion, and plays the normalized-model joint contact window. A standing, facing guard in **76/77** blocks even at age 0–2. `guardAnswer` expressly excludes 37 from fresh-counter eligibility, so `StrikeCounters` **100/101** and the kick catch do not start. A hit from behind reaches the reaction path, and other existing reactions remain in force. All audited 217 records clear `noReturnToStance`, so current strike code sends them through 48 after applying clip posture and yaw. Jumping Wheel Kick `9190/1259` carries end code 46 and an approximately +90.4° turn. Its lying posture followed by 48 needs a directed exit check. **217 is already in `soloStrikeSlots` and adds zero startup files**, including creator overrides eligible for that slot. [Strike state and dispatcher](../../src/game/combat/strikes.ts#L23) · [Guard answer](../../src/game/combat/guardRules.ts#L30) · [Paired counter registration](../../src/game/combat/strikeCounters.ts#L31) · [Startup list](../../src/data/combat/strikeClips.ts#L20)

### 218. Apron strike to inside

- **Entry.** `Locomotion.standing` runs C-Up transit first, then invokes `Turnbuckle.apron` for a straight apron segment. The apron handler stages outward A/271, attempts outward B against a floor focus through **32/219**, then tries apron taunt 234. If it declines, generic standing input can still see B. A valid 218 must select **31** at this positional entry, settle which edge-relative direction beats target-location fallback, and retain the current 219 and taunt paths on decline. Locomotion runs `alignApron` at radial track distance and inward yaw, uses **11745** at idle, walks tangent with state-1 clips and bypasses the positional selector during committed corner walking. [Apron entry](../../src/game/combat/locomotion.ts#L588) · [Track alignment](../../src/game/combat/locomotion.ts#L634) · [Apron input](../../src/game/combat/turnbuckle.ts#L174)
- **Playback, contact and defense.** `Strikes` has 32 but lacks 31 in its state list, start/select types and special guard branch. All 218 actors are solo, location code 0 and end code 1. Keep the actor anchored on the apron with inward body/strike yaw. For **219** the live contact calculation first adds 180° to body yaw and then averages toward the target. For **218** the normal inward yaw is the candidate. Actual cross-plane reach is governed by sampled elbows/feet and normalized hit radii. The `strikeCandidates` filter admits targets across the rope when the actor is on the apron and does not require the other side of the same rope. For 218 add a scoped, validated ring-side target, same edge and measured rope-plane contact envelope. Preserve arena wall constraints, with separate hit and movement tests. Current 219 accepts a front guard age <3 via `PositionPairs.sharedApron(1)`, which can enter **134/135**, then blocks other front guards. Source state 31 is absent from the fresh-counter whitelist. A Phase B 31 handler can use front block / rear hit and must route before generic `guardAnswer`, which rejects 31. Its source automatic hit type 2 also needs review against the live strong-strike default used by 32. [Strike contact](../../src/game/combat/strikes.ts#L182) · [Target and joint tests](../../src/game/combat/strikeGeometry.ts#L13) · [Guard source](REVERSALS.md#5-the-guard-confirmed) · [Host apron hook](../../src/ui/combat/strikePreview.ts#L370)

The straight apron base is **265 cm** radially from ring center, **35 cm** outside the **230 cm** rope plane. A decoded-clip probe at side 0, y=90 and inward yaw 180° sampled the effective contact windows. It uses the current order of an anchored apron base plus the strike's current-update root delta before post-update alignment.

| 218 actor | Farthest inside the plane by tested joint center | Max sample |
| --- | ---: | --- |
| 16861 Middle Kick | **4.2 cm** | update 8, joint 13, world y 192.6 cm |
| 16862 Roundhouse Kick | **28.6 cm** | update 10, joint 15, world y 252.1 cm |
| 16863 Elbow Smash | **20.2 cm** | update 12, joint 17, world y 228.6 cm |

These values define the clip's reach evidence with no target or radii in the fixture. Middle Kick owns **22/23** Singles assignments and has the smallest margin. Its directed acceptance case needs an actual overlap at the closest legal ring target position and on all four rotations. Use the existing hit radii to test reach. [Arena geometry adapter](../../src/data/combat/movement.ts#L125) · [Runtime strike update](../../src/game/combat/strikes.ts#L156) · [Joint collision and vertical band](../../src/game/combat/strikeGeometry.ts#L45)

### 265–270 and 272–278. Launch selectors and common flight

| Slot | Live integration work |
| --- | --- |
| **265/266** | Hook **3** after the stop decision at a verified run-line/rope window. Run start, **4** and the 3 re-entry set run flags. A no-direction voluntary run starts with bit 4, directed with bits 1+2, and corner run with bits 2+8. The ordinary rebound uses **11953 → 11954 → 3** (and **11958** on rope start), and rewrites run bits to 1+2. It does not call the ordinary running action hook in state 4. Preserve the whipped runner, post collision, stop and rebound branches. Choose priority with running B / ground strike 98, R/L evades, and the two-sample A running grapples 104/105. Clear or revalidate a pending running-grapple request when an aerial route claims A. The current aerial launcher derives a one-update flight from all these `t11=t12=0` rows. Baseball Slide's actor **16800** is one gameplay update with one GLB sample and code 52. A guessed solo projectile would exhaust the clip without a sourced completion or cross-rope effect. Review `PairedMoves` and/or separate solo continuation choreography with the 113 source exits **48/112** before admission. |
| **267** | Uses **3 → 113** source arbitration, with genuine attack precedence on A and a stick-only route. **16806/16807** have 48/80 updates, zero base damage, zero reach, 0/0 flight bytes and no linked match receiver. Route the taunt's Spirit/completion through `Taunts` / `CombatCondition.completeTaunt` or an explicitly approved positional variant. `Taunts` currently registers 27/28 and mock eligibility is 227/228/229/231 only. Review interruption, count-out, aim, traversal and end posture per actor. Generic dive contact and `diveMiss` (including the 25-point last-damage marker) would change the taunt semantics. |
| **268** | New standing rope selector/state **114**, ordered against C-Up transit, ordinary A grapples and **269**. Decide wall touch and rope approach input requirements. Use recorded `t11/t12`, floor code 2 and the individual post-landing yaw. Add a separately timed fallback sequence for 12103/12104 once complete. None of the four live attacker files needs a cover or follow-up file for a solo proof of concept. |
| **269** | New rope-side **115** with inward ±20°, lying-focused target and reversed direction source. **16812** flies on 16–27 and has effective contact window **32–35**, after the current launcher would stop checking. It ends ring-side (code 0), face down (21). Choose the actual contact/end predicate and measure the attack clearance from the rope. |
| **270** | New ground-side corner **116**. Current `inCorner` qualifies D-pad into the corner by proximity, but the locomotion branch sends held C-Down to **10**. **10** owns climb and perch (12092 at stable step 3), R climb-down and held A/B/Run versus release or timeout after 150 updates. It chooses **121** for standing inside, **123** for down inside and **122** for outside, with ±40° inward or ±110° outward. Give 116 an A-edge selector from 1 with source corner aim ±20°, and decide explicit ordering when A and C-Down are sampled together. A Phase B second-rope path should establish its own root and descent seam. All five 270 actors have no dive outcome row and two candidate endings are kneeling code 2. Check that the new route preserves the standard top climb/dive workflow and existing perch grabs. |
| **272** | New straight-apron run locomotion and **118**. `startRun` returns false on `LOCATION.APRON`, and state 1's apron branch returns before normal C-Down start-run input. `walkApron` moves along one axis at the apron walking speed and only invokes a climb when held Run arrives at a corner. There is **no live apron running**. Use a tangent/run token, clear invalidated requests on a corner or transit, and review 12 cm/update, tangential yaw, corner-climb precedence, and the source 480.8 cm aim point. Simply aliasing **117** because it shares the source handler would apply its clip-carried drop rule to authored 118 clips that have distinct flight windows. All four 272 actors use end location 2. |
| **273/274/275** | Extend `Turnbuckle.apron` with inward radial **A edge → 119** before floor B/219 and taunt, preserving outward 271/A and C-Up transits. Snapshot a surviving ring focus and use the live Special state for 275. Establish selection precedence, fallback on missing slots and posture changes during staging. Source 274 considers an engaged target. Live `Turnbuckle.diving` requires `!target.engagement` on contact and its deferred landing requires unpaired state 49, so blanket reuse would launch at pairs and silently miss. Review the allowed pin/hold interruption, releasing both members safely and keeping existing protection for excluded hold flags. **273/275** have possible record bit `0x40` and `StrikePreview.diveHit` currently forces a dedicated heavy reaction instead of applying ordinary reaction tables. |
| **278** | New rebound **120**, route from verified state-3 rebound context and ±20° side inward. The same source bit 2 can mean a directed initial run at live entry. Phase B needs a positive rebound witness, a decision on predicate `0x80111918`, and precedence against 266/267 and 104/105. **16880/16881** have closed flights and ring endings, and no separate outcome. |

[Locomotion run start](../../src/game/combat/locomotion.ts#L519) · [Run and rebound handlers](../../src/game/combat/locomotion.ts#L906) · [StrikeInput arbitration](../../src/game/combat/strikeInput.ts#L82) · [Climb and perch](../../src/game/combat/turnbuckle.ts#L119) · [Live top-rope selection](../../src/game/combat/turnbuckle.ts#L293) · [Dive source spec](MOVEMENT.md#73-flight-confirmed)

**Flight and reaction ownership.** `Turnbuckle` currently registers 117 and 121–123, stores the flight and target in a per-wrestler request, uses the record's one-based `diveAimJoint` and profile factor for `2 × diveReach × factor`, and uses t11/t12 to move the root. The launcher only flips body yaw for record flag 8 or state 117. `Strikes.contact` already lists **269, 270, 271 and 278** as reversed at line 184, but the positional dive handler bypasses it. Its defender hit direction comes from the travel heading, not body yaw. Specify the launch yaw and front/rear test together, and calibrate hit windows against joint geometry. The current 117/121–123 profile and floor/ring minimum reach clamps are state-based. More states require explicit profiles. Without an outcome row, a lying hit fires immediately through 99 and the closed actor clip supplies the end. For new routes, decide whether to hit during flight, use effective strike windows, defer damage to landing, or classify a separate playback path. The host handles guard dodge **76 step 3 / 12105**, dazed evasion **104**, heavy standing hit **45 / 12626/12627** and lying hit **99 / 12106–12108**. Do not reach `Mat.startDivePin` without a reviewed cover plan and host pin permission. [Live flight, contact and landing](../../src/game/combat/turnbuckle.ts#L302) · [Solo-strike yaw list](../../src/game/combat/strikes.ts#L184) · [Host reaction and pin hooks](../../src/ui/combat/strikePreview.ts#L675) · [Mat pin entry](../../src/game/combat/mat.ts#L798)

**Surfaces, collision and transition protection.** `Location.applyCode` commits **1 ring y=90**, **2 floor y=0**, **3 apron y=90** and **4 perched**. Zero retains the prior surface. CSV location alone therefore cannot move a second-rope actor down to the mat. The current dive launcher infers 117 landing at floor, 122 at floor or apron, and the rest at ring unless the timing explicitly says floor. Closed dives commit the location at flight completion while the animation may still be playing, and 117 holds its apron base until clip completion. `Locomotion.physics` bypasses ordinary wall/body push for **117/121–123**, among other established transits. None of the proposed numerical dive states appears in that exclusion. Adding registrations alone would permit ring wall push during 113/114 and apron snapping during 118/119. Use scoped flight crossing and post/rail validity, re-enable floor or apron collision at the approved landing, and test both actor/target update orders and all four sides. `inTransition` already protects state 79, committed turns and early climb, and leaves stable step-3 perch open. Current dive states are absent there. Decide new windup/flight/landing vulnerability and the separate target predicate. Preserve pose interpolation, match regions and `countOut` semantics at each committed surface switch. [Location codes](../../src/game/combat/location.ts#L37) · [Physics exclusions](../../src/game/combat/locomotion.ts#L1150) · [Transition filter](../../src/game/combat/transitions.ts#L5) · [Director surface classification](../../src/game/combat/director/countOut.ts#L17)

## 5. Resource strategy, startup counts and determinism

**Strategy A** adds **0 files / 0 startup bytes** in Match Dev, for each of the 23 Singles wrestler sets, and in their union. Keep 217 synchronous through current startup. Stage 218 and each newly approved family on demand. The live `Turnbuckle.resources` starts each requested actor and mapped `diveOutcomeFiles` load on the same call, and `StrikePreview.positionalResource` deduplicates those requests by file and delegates to `stageClips`. A mapped actor without an outcome row currently stages one file. The engine waits through the host's `loadingMove` pause between match updates. A cold request must record the selection, leave the action uncommitted, and on resume revalidate writer, state/revision, approach, focus, posture and surface before playback. Reuse the loader's named failures and retry/cancel contract without drawing RNG or applying effects on failed staging. The current 271 apron request checks state revision before reuse, but does not re-check the original target surface after its resources load. Use a stronger request scope for new routes. [Turnbuckle resource closure](../../src/game/combat/turnbuckle.ts#L282) · [Positional resource cache](../../src/ui/combat/strikePreview.ts#L821) · [Clip staging](../../src/ui/combat/strikePreview.ts#L964) · [Production wait](../../src/ui/combat/matchSession.ts#L642) · [Match Dev wait](../../src/ui/combat/matchDevSession.ts#L506)

The eager comparisons below are exact set differences from the live `strikeClipFiles`. **Actors** adds the assigned new combat starters, excluding 225 and the unresolved 268 fallback. **Actors + paired files** also adds the associated 265/266 files identified by the catalog pair link. This measures the available asset cost prior to placement/ownership approval. The eager sets contain no adjacent-file aliases and no speculative landing dependencies. Deduplicate 265/266 and 273/275 jointly. Any additional continuation policy must price its approved files independently. [Startup set collector](../../src/data/combat/strikeClips.ts#L47) · [Match Dev fixture and donor](../../src/data/combat/matchDevFixture.ts#L49) · [Singles roster](../../src/data/combat/singlesRoster.ts#L44)

| Scope | Strategy A | Eager actors | Eager actors + catalog pairs |
| --- | ---: | ---: | ---: |
| Match Dev | **537** (+0 / 0 B) | **541** (+4 / 402,024 B) | **542** (+5 / 506,372 B) |
| 23-wrestler Singles union | **914** (+0 / 0 B) | **938** (+24 / 2,424,748 B) | **944** (+30 / 3,007,620 B) |

| Slot | Eager actor files added in Match Dev | Eager actor files added in Singles union | Additional paired files, Match Dev / Singles union |
| --- | --- | --- | --- |
| 217 | — | — | — |
| 218 | 16861 | 16861, 16863 | — |
| 225 | — | — | — |
| 265 | 16800 | 16784, 16800 | 16801 / 16785, 16801 |
| 266 | 16800 | 16784, 16792, 16794, 16798, 16800, 16804 | 16801 / 16785, 16793, 16795, 16799, 16801, 16805 |
| 267 | — | 16806 | — |
| 268 | — | 16808 | — |
| 269 | — | 16812 | — |
| 270 | 16817 | 16814, 16816, 16817 | — |
| 272 | 16822 | 16821, 16822, 16824 | — |
| 273 | — | 16873, 16875 | — |
| 274 | — | 16877, 16879 | — |
| 275 | — | 16873, 16874 | — |
| 278 | — | 16880, 16881 | — |

For eager **218** alone, actor preload moves Match Dev **537 → 538** (+92,948 B) and Singles **914 → 916** (+188,228 B). For a future reviewed eager **268** fallback, add two files to any set serving a wrestler without 268. That is **+199,960 B** from 12103 (92,148 B) and 12104 (107,812 B). With actors and paired files, the totals including both fallbacks would be **544** Match Dev and **946** Singles union. At this base only 12103 can load. Appendix B identifies the individual sets that would add the two fallback files. For **267**, treat use of 16807 after 16806 as an open choreography decision. Eager addition of that file for the only assigned Singles taunt adds one file and **115,696 B** if the continuation is approved. None of these optional additions changes Strategy A's preload.

The verified baseline hashes are the Phase B byte-equality acceptance gate. A human-first entry gate uses `w.control.kind === "human"` before new action or resource selection and keeps CPU certificates and action enumeration unchanged. Writer checks alone do not prove all replay bytes will match. M10-08 includes a **scripted human** writer, and shared physics, target masks, or input-priority changes can affect existing runs even when CPU entry is gated. The scripted human emits only B in states 49/50/51/69/73/75, A in 81, and directional movement, isolated B or isolated R in 1. It supplies neither the recovering R+B chord nor a running, diving or stick action. Its standing B could select 218 on the apron, so verify its live contexts and the final digest. Preserve existing behavior for all other sampled words and rerun both digests after integration. A replay overlay that intentionally uses a new human action needs a separate fixture from the preserved gate. [Existing capability locks](../../src/ui/combat/matchBootstrap.ts#L110) · [Scripted human pads](../../tests/combat/cpuIntegration.test.ts#L202) · [M10-08 mixed-writer cases](../../tests/combat/cpuIntegration.test.ts#L496)

## 6. Phase B decision gates

The identifiers below are proposed decision labels for Phase B.

| Decision | Resolve before implementation |
| --- | --- |
| **M1-D1** Recovering attack | Source 79 trigger vs optional 78, phase clock and first/last eligible update, kneel-only rise, R+A and stick precedence, and no state or clock change on ineligible input. Preserve block 77 and absence of 100/101 on 37. |
| **M1-D2** Inward apron strike | Edge-relative input and focus fallback, B tap/hold semantics, target envelope across the selected rope, automatic hit-type mapping, front guard and counter exclusions, 219 precedence, and actor stance at finish. |
| **M1-D3** Entrance walk | Place 225 in the entrance playback scope and preserve storage and Creator preview. An actual entrance player needs source or separately approved ordering of 224/225/226 and cycle/exit clocks. |
| **MD-D1** Selector precedence | Set same-turn ownership for transit, voluntary and whipped runs, B/R/L, A-running grapples, dive taunts, corner climb and standing grapples. Keep held and edge A distinct. Map source bit 2 and verified rebound history separately, especially for 266/278. |
| **MD-D2** Run and takeoff geometry | Set 113 launch-window crossing tests at live run speeds, near-rope/edge tolerances for 114/115, ground-to-second-rope origin for 116, and full tangent apron-run entry/exit for 118. Resolve the 278 check and the 272 aim point in every arena and rotation. |
| **MD-D3** Missing slot and resource fallback | Approve reliable 12103/12104 order, embedded identity, 12104 timing and finishing location, and behavior if the asset/slot is unavailable. Decide fallback from 275 and from the 265/266 attack toward 267. |
| **MD-D4** Ringside choreography | Establish whether A+1 is a target participant or diver continuation for every 265/266 pair. Review all approved placements, Baseball Slide's one-sample starter and code 52, the 113→48/112 exits, role-dependent end locations, and the 16797 code-13 exit. Choose a safe miss/whiff, effects and registration if paired work is necessary. |
| **MD-D5** Diving taunt | Review 16806 and 16807 travel and finish, stick and A ordering, Spirit gain and target drain, mock/Special eligibility, and interruption through nearby strikes or count-out. |
| **MD-D6** Flight and outcomes | Calibrate actor versus target facing, open/closed travel and reach per state, land-before-contact versus in-flight windows, damage and miss Spirit exactly once, generic reactions versus per-move outcomes, and reliable ring/floor/apron release. Review 269's non-overlapping ranges and feet/root at the long 270/274 starts. |
| **MD-D7** Contact with occupied targets | Define 273/274/275 posture and Special precedence from committed input to hit. Approve hold/pin breaks from 274 or gate pair targets. Review `0x800000`, dazed/guard dodge and fresh state protection before offering a target. |
| **MD-D8** Boundary and director | Register each phase with its collision and protection rules, world surface and location commit, count-out classification, post/rope clearance, body push and draw interpolation. Keep one update per participant and atomic pair changes. |
| **MD-D9** Loading and CPU | Approve zero-increase startup, complete selected dependency preflight, cancellation on writer/pause/reset/position changes, retry without duplicate effects, and named gaps. Preserve the 529 and 110 baseline digest gates before any separately certified CPU opt-in. |

Phase B acceptance should cover cold and warm playback equality, missing slots and assets, both player orders, all relevant ring sides and surfaces, front/behind blocks, near/far contact limits, whip and count-out gates, simultaneous inputs, lost staged targets, and creator-only masters admitted after the asset review. Use directed pad tests through `StrikePreview`, preserve the existing `ringPositions`, `ringTransit`, `strikeClips`, `strike-counter`, roster and CPU cases, then re-run the production and development browser gates with the approved routes.

## Appendix A. Exact master and animation rows

Owner counts are **Singles / reference** by slot. `A` and `R` show **file / catalog ID**. The two sets of clip values are **length in updates, locationCode, endCode, endTurn in degrees**. Turns are normalized to live yaw. Flags are hexadecimal. `reach/aim` is the raw record's `fly_target/attack_to_joint` (the aim index is one-based). `t11–t12` is the actor flight/motion range and `hit` is the effective CSV strike window. For every row both file fields have `clipGap=null` and move-CSV timing, `endsInPin=false`, `reversible=false` and all six reversal style offsets equal zero. `Pair` means the catalog's R points back to the exact A and has an `assumed` placement. [Timing CSV](../../data/reference/no-mercy/nm-move-timing.csv) · [Reversal variants](../../data/reference/no-mercy/nm-reversal-variants.csv) · [Timing adapter](../../src/data/combat/timing.ts) · [Identity and placement adapters](../../src/data/combat/animations.ts#L23)

#### 217

| Master / record · move | Owners (Singles / ref.) | A | R (raw field) | A / R timing | Flags · reach/aim | t11–t12 · hit | Clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `9160/1256` Body Tackle | 1/8 | `15726` `body-tackle` | `15727` `rising-clothesline` | `32,0,2,0` / `41,0,2,0` | `0x2000` · `0/1` | `0–0` · `10–12` | Solo |
| `9170/1257` Chop | 0/1 | `15736` `chop-recovering-attack` | `15737` `armbar-01` | `39,0,1,-59.8` / `56,0,0,0` | `0x2000` · `0/1` | `0–0` · `8–10` | Solo |
| `9180/1258` High Flipping Dropkick | 3/8 | `15731` `high-flipping-dropkick` | `15732` `rolling-wheel-kick` | `53,0,2,-3.9` / `57,0,2,179.3` | `0x2000` · `0/1` | `0–0` · `19–22` | Solo |
| `9190/1259` Jumping Wheel Kick | 4/5 | `15729` `jumping-wheel-kick` | `15730` `side-sweep` | `36,0,46,90.4` / `100,0,2,0` | `0x2000` · `0/1` | `0–0` · `16–19` | Solo |
| `9200/1260` Jumping Side Hook Kick | 1/1 | `15734` `jumping-side-hook-kick` | `15735` `side-haymaker` | `34,0,1,75.2` / `37,0,1,0` | `0x2000` · `0/1` | `0–0` · `19–21` | Solo |
| `9210/1261` Low Blow | 10/29 | `15733` `low-blow` | `15734` `jumping-side-hook-kick` | `35,0,2,0` / `34,0,1,75.2` | `0x2000` · `0/1` | `0–0` · `10–12` | Solo |
| `9220/1262` Rising Clothesline | 4/9 | `15727` `rising-clothesline` | `15728` `sweep` | `41,0,2,0` / `40,0,1,180` | `0x2000` · `0/1` | `0–0` · `8–10` | Solo |
| `9230/1263` Rolling Wheel Kick | 0/0 | `15732` `rolling-wheel-kick` | `15733` `low-blow` | `57,0,2,179.3` / `35,0,2,0` | `0x2000` · `0/1` | `0–0` · `18–21` | Solo |
| `9240/1264` Side Haymaker | 0/0 | `15735` `side-haymaker` | `15736` `chop-recovering-attack` | `37,0,1,0` / `39,0,1,-59.8` | `0x2000` · `0/1` | `0–0` · `10–12` | Solo |
| `9250/1265` Side Sweep | 0/1 | `15730` `side-sweep` | `15731` `high-flipping-dropkick` | `100,0,2,0` / `53,0,2,-3.9` | `0x2000` · `0/1` | `0–0` · `14–16` | Solo |
| `9260/1266` Sweep | 0/2 | `15728` `sweep` | `15729` `jumping-wheel-kick` | `40,0,1,180` / `36,0,46,90.4` | `0x2000` · `0/1` | `0–0` · `10–13` | Solo |

#### 218

| Master / record · move | Owners (Singles / ref.) | A | R (raw field) | A / R timing | Flags · reach/aim | t11–t12 · hit | Clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `4450/737` Elbow Smash | 1/5 | `16863` `elbow-smash` | `16864` `strong-kick-apron-attack-to-outside` | `29,0,1,0` / `26,0,1,0` | `0x2000` · `0/1` | `0–0` · `12–14` | Solo |
| `4460/738` Middle Kick | 22/57 | `16861` `middle-kick-apron-attack-to-inside` | `16862` `roundhouse-kick` | `22,0,1,0` / `36,0,1,0` | `0x2000` · `0/1` | `0–0` · `7–8` | Solo |
| `4470/739` Roundhouse Kick | 0/2 | `16862` `roundhouse-kick` | `16863` `elbow-smash` | `36,0,1,0` / `29,0,1,0` | `0x2000` · `0/1` | `0–0` · `8–10` | Solo |

#### 225

| Master / record · move | Owners (Singles / ref.) | A | R (raw field) | A / R timing | Flags · reach/aim | t11–t12 · hit | Clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `16020/1992` GENERIC 01 | 18/45 | `17512` `generic-01` | `17513` `austin-walking-style` | `39,0,50,4.9` / `31,0,0,0` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |
| `16030/1993` GENERIC 02 | 0/0 | `17522` `generic-02` | `17523` `run` | `32,0,0,0` / `18,0,12,0.4` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |
| `16050/1995` Al | 1/1 | `17515` `al-walking-style` | `17516` `godfather-walking-style` | `28,0,0,0` / `36,0,52,0` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |
| `16060/1996` Austin | 2/1 | `17513` `austin-walking-style` | `17514` `dlo-walking-style` | `31,0,0,0` / `31,0,52,0.4` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |
| `16070/1997` D'lo | 1/1 | `17514` `dlo-walking-style` | `17515` `al-walking-style` | `31,0,52,0.4` / `28,0,0,0` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |
| `16080/1998` Gangrel | 0/0 | `17518` `gangrel-walking-style` | `17519` `women-walking-style` | `39,0,54,4.9` / `36,0,50,-6` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |
| `16090/1999` Godfather | 0/1 | `17516` `godfather-walking-style` | `17517` `mankind-walking-style` | `36,0,52,0` / `28,0,51,0` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |
| `16100/2000` Mankind | 1/3 | `17517` `mankind-walking-style` | `17518` `gangrel-walking-style` | `28,0,51,0` / `39,0,54,4.9` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |
| `16110/2001` Tazz | 0/1 | `17521` `tazz-walking-style` | `17522` `generic-02` | `32,0,0,0` / `32,0,0,0` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |
| `16120/2002` Too Cool | 0/2 | `17520` `too-cool-walking-style` | `17521` `tazz-walking-style` | `32,0,0,0` / `32,0,0,0` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |
| `16130/2003` Women | 0/9 | `17519` `women-walking-style` | `17520` `too-cool-walking-style` | `36,0,50,-6` / `32,0,0,0` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |

#### 265 and 266

| Master / record · move | Owners (Singles / ref.) | A | R (raw field) | A / R timing | Flags · reach/aim | t11–t12 · hit | Clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `12540/1639` Baseball Slide | 265 21/50, 266 12/33 | `16800` `baseball-slide-running-diving-attack` | `16801` `baseball-slide-running-diving-attack-target` | `1,1,52,-3.5` / `51,1,2,180` | `0x2100` · `100/3` | `0–0` · `1–1` | Pair |
| `12550/1640` Corkscrew Attack | 265 0/0, 266 1/1 | `16804` `corkscrew-attack` | `16805` `corkscrew-attack-target` | `20,2,0,0` / `19,2,20,-47.8` | `0x2000` · `100/3` | `0–0` · `1–1` | Pair |
| `12560/1641` Diving Body Press | 265 0/0, 266 2/5 | `16792` `diving-body-press` | `16793` `diving-body-press-target` | `11,2,0,0` / `34,2,21,99.1` | `0x2000` · `100/3` | `0–0` · `1–1` | Pair |
| `12570/1642` Diving Elbow | 265 0/0, 266 2/2 | `16794` `diving-elbow-running-diving-attack` | `16795` `diving-elbow-running-diving-attack-target` | `15,2,0,0` / `28,2,21,75.2` | `0x2000` · `100/3` | `0–0` · `1–1` | Pair |
| `12580/1643` Dropkick Through Ropes | 265 0/2, 266 0/2 | `16796` `dropkick-through-ropes` | `16797` `dropkick-through-ropes-target` | `9,2,0,0` / `28,2,13,180` | `0x2100` · `100/3` | `0–0` · `1–1` | Pair |
| `12590/1644` Rope Flip | 265 1/2, 266 1/4 | `16784` `rope-flip` | `16785` `rope-flip-target` | `11,2,0,0` / `34,2,20,0` | `0x2000` · `100/3` | `0–0` · `1–1` | Pair |
| `12600/1645` Sideways Corkscrew Attack | 265 0/2, 266 0/2 | `16802` `sideways-corkscrew-attack` | `16803` `sideways-corkscrew-attack-target` | `14,2,0,0` / `31,2,20,80.2` | `0x2000` · `100/3` | `0–0` · `1–1` | Pair |
| `12610/1646` Suicide Dive | 265 0/3, 266 4/8 | `16798` `suicide-dive` | `16799` `suicide-dive-target` | `11,2,0,0` / `31,2,21,0` | `0x2000` · `100/3` | `0–0` · `1–1` | Pair |
| `12620/1647` Tumbling Side Flip 01 | 265 0/0, 266 0/0 | `16786` `tumbling-side-flip-01` | `16787` `tumbling-side-flip-01-target` | `34,2,0,0` / `38,2,20,0` | `0x2020` · `100/3` | `0–0` · `1–1` | Pair |
| `12630/1648` Tumbling Side Flip 02 | 265 0/0, 266 0/1 | `16788` `tumbling-side-flip-02` | `16789` `tumbling-side-flip-02-target` | `34,2,0,0` / `32,2,21,180` | `0x2020` · `100/3` | `0–0` · `1–1` | Pair |
| `12640/1649` 3rd Rope Body Press | 265 0/0, 266 0/1 | `16790` `3rd-rope-body-press` | `16791` `3rd-rope-body-press-target` | `20,2,0,0` / `31,2,21,0` | `0x2000` · `100/3` | `0–0` · `1–1` | Pair |

#### 267

| Master / record · move | Owners (Singles / ref.) | A | R (raw field) | A / R timing | Flags · reach/aim | t11–t12 · hit | Clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `12650/1650` Fake Diving Attack | 1/6 | `16806` `fake-diving-attack` | `16807` `flip-over-fake` | `48,0,1,0` / `80,0,2,0` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |
| `12660/1651` Flip Over Fake | 0/3 | `16807` `flip-over-fake` | `16808` `vaulting-body-press` | `80,0,2,0` / `45,2,21,90` | `0x2000` · `0/1` | `0–0` · `1–1` | Solo |

#### 268

| Master / record · move | Owners (Singles / ref.) | A | R (raw field) | A / R timing | Flags · reach/aim | t11–t12 · hit | Clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `12670/1652` Fake Attack /Dive Attack | 0/2 | `16811` `fake-attack-dive-attack` | `16812` `moonsault-from-2nd-rope` | `77,2,21,45` / `40,0,21,0` | `0x2000` · `75/3` | `60–67` · `59–70` | Solo |
| `12680/1653` Vaulting Body Press | 10/27 | `16808` `vaulting-body-press` | `16809` `3rd-rope-side-body-press` | `45,2,21,90` / `50,2,21,45` | `0x2000` · `75/3` | `18–29` · `14–26` | Solo |
| `12690/1654` 3rd Rope 180 Moonsault | 0/1 | `16810` `3rd-rope-180-moonsault` | `16811` `fake-attack-dive-attack` | `54,2,21,180` / `77,2,21,45` | `0x2000` · `75/3` | `18–29` · `33–41` | Solo |
| `12700/1655` 3rd Rope Side Body Press | 0/1 | `16809` `3rd-rope-side-body-press` | `16810` `3rd-rope-180-moonsault` | `50,2,21,45` / `54,2,21,180` | `0x2000` · `75/3` | `24–38` · `30–43` | Solo |

#### 269

| Master / record · move | Owners (Singles / ref.) | A | R (raw field) | A / R timing | Flags · reach/aim | t11–t12 · hit | Clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `12710/1656` Moonsault From 2nd Rope | 2/4 | `16812` `moonsault-from-2nd-rope` | `16813` `rikishi-banzai-drop` | `40,0,21,0` / `141,0,13,60.1` | `0x2000` · `50/3` | `16–27` · `32–35` | Solo |

#### 270

| Master / record · move | Owners (Singles / ref.) | A | R (raw field) | A / R timing | Flags · reach/aim | t11–t12 · hit | Clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `12720/1657` Bounce Sling Splash | 0/0 | `16815` `bounce-sling-splash` | `16816` `jumping-leg-drop-turnbuckle-inside-attack` | `113,0,2,0` / `107,0,20,-179.6` | `0x2000` · `75/3` | `79–89` · `89–91` | Solo |
| `12730/1658` Corner Sling Body Splash | 4/8 | `16814` `corner-sling-body-splash` | `16815` `bounce-sling-splash` | `79,0,2,0` / `113,0,2,0` | `0x2000` · `75/3` | `46–55` · `55–56` | Solo |
| `12740/1659` Diving Elbow | 5/8 | `16817` `diving-elbow-turnbuckle-inside-attack` | `16818` `asai-moonsault` | `111,0,21,-179.6` / `52,2,21,0` | `0x2000` · `75/3` | `70–83` · `82–84` | Solo |
| `12750/1660` Jumping Leg Drop | 6/15 | `16816` `jumping-leg-drop-turnbuckle-inside-attack` | `16817` `diving-elbow-turnbuckle-inside-attack` | `107,0,20,-179.6` / `111,0,21,-179.6` | `0x2000` · `75/4` | `70–86` · `86–87` | Solo |
| `12760/1661` Rikishi Banzai Drop | 0/1 | `16813` `rikishi-banzai-drop` | `16814` `corner-sling-body-splash` | `141,0,13,60.1` / `79,0,2,0` | `0x2000` · `50/5` | `104–120` · `119–121` | Solo |

#### 272

| Master / record · move | Owners (Singles / ref.) | A | R (raw field) | A / R timing | Flags · reach/aim | t11–t12 · hit | Clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `12800/1665` Diving Elbow | 5/8 | `16822` `diving-elbow-running-flying-attack-from-apron` | `16823` `thump-running-flying-attack-from-apron` | `33,2,21,0` / `33,2,1,180` | `0x2100` · `110/3` | `6–24` · `17–22` | Solo |
| `12810/1666` Dropkick | 6/12 | `16824` `dropkick-running-flying-attack-from-apron` | `16825` `suplex-to-inside-grapple-to-apron` | `32,2,21,180` / `74,1,20,0` | `0x2100` · `125/3` | `5–23` · `13–20` | Solo |
| `12820/1667` Running Flip | 2/6 | `16821` `running-flip` | `16822` `diving-elbow-running-flying-attack-from-apron` | `37,2,20,0` / `33,2,21,0` | `0x2100` · `110/3` | `9–21` · `14–18` | Solo |
| `12830/1668` Thump | 0/2 | `16823` `thump-running-flying-attack-from-apron` | `16824` `dropkick-running-flying-attack-from-apron` | `33,2,1,180` / `32,2,21,180` | `0x2100` · `110/3` | `5–22` · `15–19` | Solo |

#### 273 and 275

| Master / record · move | Owners (Singles / ref.) | A | R (raw field) | A / R timing | Flags · reach/aim | t11–t12 · hit | Clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `12840/1669` Dropkick | 273 0/2, 275 0/0 | `16872` `dropkick-apron-flying-to-standing` | `16873` `missile-dropkick-apron-flying-to-standing` | `90,1,2,180` / `69,1,2,180` | `0x2040` · `100/3` | `27–43` · `40–43` | Solo |
| `12850/1670` Missile Dropkick | 273 5/9, 275 1/3 | `16873` `missile-dropkick-apron-flying-to-standing` | `16874` `spinning-wheel-kick-apron-flying-to-standing` | `69,1,2,180` / `70,1,2,180` | `0x2040` · `100/3` | `30–41` · `38–41` | Solo |
| `12860/1671` Shoulder Block | 273 1/2, 275 0/0 | `16875` `shoulder-block-apron-flying-to-standing` | `16876` `missile-dropkick-doomsday-device-to-ring` | `42,1,21,0` / `72,1,2,180` | `0x2000` · `100/3` | `19–30` · `23–26` | Solo |
| `12870/1672` Spinning Wheel Kick | 273 0/0, 275 1/3 | `16874` `spinning-wheel-kick-apron-flying-to-standing` | `16875` `shoulder-block-apron-flying-to-standing` | `70,1,2,180` / `42,1,21,0` | `0x2040` · `100/3` | `28–44` · `39–42` | Solo |

#### 274

| Master / record · move | Owners (Singles / ref.) | A | R (raw field) | A / R timing | Flags · reach/aim | t11–t12 · hit | Clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `12890/1674` Crab Elbow | 0/0 | `16878` `crab-elbow` | `16879` `slingshot-leg-drop` | `230,1,2,90` / `73,1,2,-90` | `0x2000` · `75/2` | `181–200` · `194–201` | Solo |
| `12900/1675` Slingshot Body Splash | 3/3 | `16877` `slingshot-body-splash` | `16878` `crab-elbow` | `47,1,2,-144.8` / `230,1,2,90` | `0x2000` · `75/2` | `22–34` · `32–35` | Solo |
| `12910/1676` Slingshot Leg Drop | 3/10 | `16879` `slingshot-leg-drop` | `16880` `springboad-lionsault` | `73,1,2,-90` / `40,1,21,0` | `0x2000` · `75/3` | `25–39` · `38–40` | Solo |

#### 278

| Master / record · move | Owners (Singles / ref.) | A | R (raw field) | A / R timing | Flags · reach/aim | t11–t12 · hit | Clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `12920/1677` Back Elbow | 5/14 | `16881` `back-elbow-rebound-flying-attack` | `16882` `double-suplex` | `42,1,20,0` / `95,0,1,-149.8` | `0x2100` · `75/4` | `16–28` · `20–25` | Solo |
| `12930/1678` Springboad Lionsault | 1/2 | `16880` `springboad-lionsault` | `16881` `back-elbow-rebound-flying-attack` | `40,1,21,0` / `42,1,20,0` | `0x2000` · `75/3` | `16–31` · `25–32` | Solo |

## Appendix B. Startup sets by Singles wrestler

| Singles wrestler | Current and Strategy A | Eager actors Δ | Eager actors + matching paired files Δ | Future 268 fallback Δ |
| --- | ---: | ---: | ---: | ---: |
| `aki-man` | 537 | +4 → 541 | +5 → 542 | +2 |
| `al-snow` | 540 | +8 → 548 | +10 → 550 | — |
| `albert` | 539 | +3 → 542 | +4 → 543 | +2 |
| `andre-the-giant` | 540 | +1 → 541 | +1 → 541 | +2 |
| `big-boss-man` | 538 | +2 → 540 | +3 → 541 | +2 |
| `bradshaw` | 532 | +3 → 535 | +4 → 536 | +2 |
| `british-bulldog` | 541 | +2 → 543 | +3 → 544 | +2 |
| `buh-buh-ray-dudley` | 537 | +3 → 540 | +4 → 541 | +2 |
| `bull-buchanan` | 540 | +3 → 543 | +4 → 544 | +2 |
| `cactus-jack` | 545 | +3 → 548 | +4 → 549 | +2 |
| `chris-benoit` | 548 | +5 → 553 | +7 → 555 | — |
| `chris-jericho` | 540 | +10 → 550 | +12 → 552 | — |
| `christian` | 538 | +9 → 547 | +11 → 549 | — |
| `chyna` | 538 | +2 → 540 | +3 → 541 | +2 |
| `crash` | 536 | +5 → 541 | +7 → 543 | +2 |
| `d-lo-brown` | 541 | +6 → 547 | +8 → 549 | — |
| `d-von-dudley` | 533 | +6 → 539 | +8 → 541 | — |
| `dean-malenko` | 539 | +5 → 544 | +6 → 545 | — |
| `eddie-guerrero` | 541 | +9 → 550 | +11 → 552 | — |
| `edge` | 537 | +9 → 546 | +11 → 548 | — |
| `essa-rios` | 544 | +12 → 556 | +14 → 558 | — |
| `faarooq` | 539 | +2 → 541 | +3 → 542 | +2 |
| `steve-austin` | 537 | +4 → 541 | +5 → 542 | +2 |
