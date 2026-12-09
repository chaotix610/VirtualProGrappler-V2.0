# Package K contract and roster audit

Baseline `6d934a0f` · Wave 5 Stage 1 · Combat #5 elevated corners, front-corner break-off and corner whips

The full join finds **765 animated assignments in 806 slot cells**, with 41 distinct base/reversal file pairs. Package I placement covers all 503 mat-level assignments. **262 elevated-family assignments lack receiver placement**, across 17 distinct pairs. Of those assignments, 26 are stored in the unplayed slot `139`. Separately, **62 active pin or submission continuations lack placement**, across nine more receiver files. Four elevated actor clips expose a second issue after placement: the record can finish with `t0=4`, but the existing `85/86` exit cannot transfer the wrestler to a live perch. Direct GLB decoding shows that two of those endings finish at perch height and two other actors tagged `t0=4` finish near standing mat height. [Handoff item 5](../HANDOFF.md#next-work-in-order) · [Package I audit](PACKAGE-I-CONTRACT-AUDIT.md) · [Package J evidence §5.3](../animations/apron-lockup-m9-packet.md#53-carried-forward-findings-outside-package-js-scope) · [Reproduction script](package-k-audit/inventory.mjs)

Package J identified the front and back climb pairs from the source poses. The corner whip assets both start from the front-corner lock-up. Their gameplay selectors, role swap and exit chains remain evidence questions. Front-corner R and timeout can be closed independently with a deterministic `48/48` break-off. Stage 2 should enable elevated and whip routes individually once their forward and counter paths, landing, and clip dependencies are approved. [Package J evidence §5.3](../animations/apron-lockup-m9-packet.md#53-carried-forward-findings-outside-package-js-scope) · [Runtime composition](../../src/ui/combat/strikePreview.ts#L345)

## 1. Roster, files and timing

The dispatch’s “remaining 19” assumes all four Sandbox wrestlers are playable in Production Singles. The shipped registry overlaps only on **Steve Austin**. The Rock, Undertaker and Kane are Sandbox profiles, and the other **22** Production profiles include AKI Man, who joins to Austin’s moveset under his own authored profile. The audit uses all 23 Production profiles and all four Sandbox profiles, counting Austin once in the union. The exact tables are split in [Appendix A](#appendix-a-exact-roster-slot-assignments), with Austin’s Sandbox row also standing for his Singles row. [Production registry](../../src/data/combat/singlesRoster.ts#L40) · [Sandbox witness](../../tests/combat/packageIAudit.test.ts#L16)

| Cohort | Profiles | Slot cells | Animated | Pkg I mat placement | Elevated starts, unplaced | Elevated swaps, unplaced | Sentinel | Empty | Distinct animated pairs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Production Singles | 23 | 713 | 674 | 440 | 131 | 103 | 38 | 1 | 40 |
| Sandbox | 4 | 124 | 122 | 88 | 20 | 14 | 2 | 0 | 21 |
| Singles only | 22 | 682 | 643 | 415 | 127 | 101 | 38 | 1 | 40 |
| Distinct union | 26 | 806 | 765 | 503 | 147 | 115 | 40 | 1 | 41 |

- **Slots.** Front `108–128`, back `130–139`, including every derived slot. `139` is a stored `not_played` second Special slot. It contributes 23 Super Back Drop, one Reverse Frankensteiner and two Super German Suplex assignments. `129` is the analogous front `not_played` slot outside the requested range. Neither enters the live pick table. Chris Benoit `127` is the single empty cell. The 40 sentinel cells have assigned masters with `13090/13091` but neither clip identity nor timing. Rock and Kane’s `124` is master `3982`, record `665`, with unused allocations `310` and `321`, respectively. Other sentinel masters and each cell are labeled in Appendices A–B. Assignment in `capabilities` alone is insufficient. All six style columns for every reversible base resolve to animated variants, including families with a sentinel in an unselected slot. [Slot definitions](../../data/combat/move-slots.json#L3192) · [Master adapter](../../src/data/combat/masters.ts#L11) · [Assignment adapter](../../src/data/combat/movesets.ts#L47) · [Package I exact slots](PACKAGE-I-CONTRACT-AUDIT.md#turnbuckle-front-and-derived-variants)
- **Timing and placement.** The script cross-checks numeric master and record against the donor’s resolved CSV for all 806 cells, reads the runtime clip join, checks every GLB path on disk, and retains raw flags and timing. An animated assignment has a resource identity, even when a missing receiver placement or a runtime rule keeps it gated. The 41 table pairs use 100 distinct animated masters because multiple derived masters resolve to the same files and record. Appendix B also covers 11 distinct continuation pairs. The timing index includes the full t0 byte alongside the interpreted low nibble. All 104 clip timing tuples in that index have `t16=0`. `endTurn` uses the engine sign and the move CSV’s degree precision. [Resolved movesets](../../data/reference/no-mercy/nm-resolved-movesets.csv) · [Master table](../../data/reference/no-mercy/nm-master-moves.csv) · [Move records](../../data/reference/no-mercy/nm-move-data.csv) · [Timing adapter](../../src/data/combat/timing.ts#L16)
- **Scope of the missing placements.** The 12 starts are Super DDT `15598/15599`, Superplex `15600/15601`, Frankensteiner `15614/15615`, Frankensteiner with Kiss `15620/15621`, Double Underhook Suplex `15626/15627`, Samoan Drop `15628/15629`, Super RB `15630/15631`, Super Belly to Belly `15632/15633`, Super Powerbomb `15678/15679`, Super Back Drop `15698/15699`, Reverse Frankensteiner `15702/15703` and Super German Suplex `15718/15719`. The five swaps are `15602/15603`, `15604/15605`, `15606/15607`, `15616/15617` and `15704/15705`. The remaining 24 unique table pairs have Package I `hypothesis` placements and are mat-level. That count includes the four flurry swaps and `15700/15701` as well as legal move starts. [Category survey](../animations/back-corner-counter-packet.md#43-corner-moves-of-the-four-sandbox-wrestlers) · [Appendix B](#appendix-b-files-timing-placement-and-exits)

The union’s animated table assignments decode to 573 releases, 52 links, 79 pins and 61 holds, including data-only slot `139`. Remove `139` and the elevated family contributes **121 starts plus 115 derived swaps**, all ordinary release endings under the current decoder. `131/133` are the 52 links and advance to the **new actor’s** slot `85`, after the swap itself plays the original attacker’s assignment. A direct standing back reversal uses the defender’s own `84/85/162` immediately instead. The Rock’s slot `85` can return to lock-up via end code `6`. [Ending rules](../../src/game/combat/moveEndings.ts#L37) · [Chained links](../../src/game/combat/reversals.ts) · [Package I link evidence](PACKAGE-I-CONTRACT-AUDIT.md#back-lock-up-contract)

## 2. Elevated corner route

### 2.1 Identify the move after selection

`hold.turnbuckle` denotes a mat-side corner lock-up. `grabContacts` can get it from receiver `23` or `24` with both wrestlers on the ring surface. A code-8 `24` produces the back hold. On entry `cornerLockupPosition` retains the receiver’s anchor and yaw and positions the actor over six updates. Front `11913/11914` uses `[0,0,0.70]` m and `180°`, back `11917/11918` `[0,0,0.38]` m and `0°`. Corner walking returns `{x:0,z:0}`. The chooser’s five front cells are `108/113/118/123/128` and five back cells `130/132/134/136/138`. Front `128` is mat-level on nine assignments across the union, including Austin and AKI Man. The CPU’s `ELEVATED_CORNER_SLOTS` is a conservative exclusion table. A blanket route by slot would send those mat moves onto the ropes. Slot `123` also includes mat starts in the full table. [Contact and setup](../../src/game/combat/frontLockup.ts) · [Chooser](../../src/game/combat/grappleRules.ts#L142) · [Current CPU guard](../../src/game/combat/cpu/actions.ts#L34) · [Appendix A](#appendix-a-exact-roster-slot-assignments)

The raw move flag `0x00100000` (`leaps_onto_the_opponent`) separates **12/12 distinct surveyed elevated starts** from **24/24 distinct mat-level pairs** in this union. None of the five distinct swap records carries it. The separate `0x04000000` bit is present on only some elevated starts, so it cannot classify the route. The flag also appears outside these selected corner records in the full move CSV. The animation catalog has placement and category, with no dedicated climb flag. Use the flag as a cross-check and introduce an explicit approved numeric start-route table keyed by the selected actor file, guarded by corner hold family and valid placement. Resolve owner, unavailable slot, giant fallback (`159` front or `161` back), and any applicable substitution before route classification. A finisher steal selects `70/81` from the defender’s moveset and retains the established pick path. A reversal inherits the pending route and its own swap transform. The normal solo `Turnbuckle.climb` and state `10` solve voluntary movement, focus, perch, dives and top-rope taunts. The paired setup has a different input owner and clock. [Raw move records](../../data/reference/no-mercy/nm-move-data.csv) · [Selection and substitutions](../../src/game/combat/grapples.ts#L323) · [Solo climb](../../src/game/combat/turnbuckle.ts#L92)

### 2.2 Climb assets, order and position

The `asset.extras.animation_file` and `animation.extras.file` values agree in all four binaries. Neither timing CSV lists any of the four animation numbers in its animation-file column, and none is in `animation-file-map.json` or the runtime fallback maps. `12099` and `12101` already have catalog entries. Both receiver GLBs are presently unidentified and lack catalog rows and placements. Two numerically similar values occur as **master IDs** elsewhere in the CSV and refer to unrelated files. Register each verified identity explicitly and propose the baked duration as `UNVERIFIED` gameplay timing. [Catalog](../../data/animations/animations.json) · [File map](../../data/animations/animation-file-map.json) · [Timing fallback adapter](../../src/data/combat/animations.ts#L35) · [Engine animation CSV](../../data/reference/no-mercy/nm-engine-animations.csv)

| Family | Source GLBs | Baked updates per member | Pelvis Y above clip base, actor / receiver | Package J evidence |
| --- | --- | ---: | --- | --- |
| Front | [12099](../../assets/animations/shared/grappling/lock-up/leaping-onto-the-target-from-the-lock-up-kind-1.glb) / [12100](../../assets/animations/unidentified/unnamed/unnamed-12100.glb) | 80 (81 samples) | `87→172 / 77→140` cm | Lock-up start within 4.4/1.8 cm and Superplex frame 0 within 4.1/2.3 cm pelvis-relative. |
| Back | [12101](../../assets/animations/shared/grappling/lock-up/leaping-onto-the-target-from-the-lock-up-kind-2.glb) / [12102](../../assets/animations/unidentified/unnamed/unnamed-12102.glb) | 112 (113 samples) | `88→179 / 94→139` cm | Exact lock-up start and Super Back Drop frame 0 within 4.0/3.0 cm pelvis-relative. |

The following is a proposed VPG integration contract, conditional on the world-space handoff in the Blender packet. [Package J evidence §5.3](../animations/apron-lockup-m9-packet.md#53-carried-forward-findings-outside-package-js-scope) · [Package I elevated anchor solve](../animations/back-corner-counter-packet.md#44-elevated-corner-moves-superplex-family-super-back-drop)

1. Keep the `81/82` engagement through a visible, committed setup phase after the legal pick and resource preflight. Retain the selected owner and move, applied substitution, reversal outcome, chosen variant and corner for the life of the route. Use the receiver’s mat anchor and front/back facing from the lock-up. Freeze the pick clock and defender roll after selection. Additional recent buttons, R or stick have no late effect. Enter both climb halves on one transition, start at frame `0`, advance each at most once per update, and wait for **both terminal authored samples** before entering `85/86`. Use the normal six full positioning updates and `150/210/90` pick clocks before commitment. A warm or cold resource cache must produce the same logical timeline. [Lock-up clocks](../../src/game/combat/grapples.ts#L253) · [Paired ordering](../../src/game/combat/Match.ts#L182)
2. Capture the actual corner `c0(+,+) / c1(+,-) / c2(-,-) / c3(-,+)` at selection, in ring coordinates `(±230,±230)` game units. Rotate reviewed c0 positions and yaws by `0/90/180/270°` respectively. Test which front `23` anchors are physically in a corner versus only against a rope. Require the approved corner eligibility band before an elevated move or outward whip. Begin with the approved corner relative transform, and use a separate reviewed transform at the climb-to-move handoff. The Package I Superplex/ RB/ DDT/back-drop placements are hypotheses for already-elevated frame 0, with receiver elevations and local origins in the GLBs. The c0 study’s receiver root shift from the stuck anchor was 0.70–0.88 m and Super Back Drop’s receiver passed within 0.2 cm of the post axis. Matching a local pose alone does not approve a world anchor. [Corner geometry](MOVEMENT.md#24-corners-confirmed) · [Lock-up anchor](../../src/game/combat/frontLockup.ts#L162) · [Package I elevated geometry](../animations/back-corner-counter-packet.md#44-elevated-corner-moves-superplex-family-super-back-drop)
3. Preserve root travel through the handoff. `AnimationPlayer.advance()` extracts only horizontal deltas, and clip-local Y remains in the pose. `continueWith` rebases extraction across shared origins. `Body.rebasePelvis` preserves horizontal world pelvis only. Use a measured per-role origin or a reviewed world-pelvis rebase with the new relative transform, including snap metadata where the authored pose requires it. Keep base Y at `MAT_HEIGHT=90` for ring-authored clips and avoid adding the elevation from the pelvis again to the base or pair placement. Use a dedicated paired phase for off-mat collision handling. A bare `LOCATION.TURNBUCKLE` assignment during the climb would alter other contact and perception predicates. [Animation player](../../src/game/combat/animation.ts#L46) · [World rebase](../../src/game/combat/body.ts#L108) · [Move placement](../../src/game/combat/pairedMoves.ts#L75) · [Surface model](MOVEMENT.md#25-location-confirmed)

### 2.3 Lock-up reversal, swap and landing

The defender can press A/B/L/R in `82` before the pick. `checkLockupReversal` uses one roll, with a live Special! mismatch as a no-draw gate. A giant runs the check without a button. A companion consumes an ordinary check without marking a success. The ordinary roll uses defender Spirit `31/62/125/250/333/500` across the documented bands, weight multiplier `×2` when the bucket difference is positive, strong health `×1/2/4`, and the documented giant replacement probability. The pick reads current and previous presses, and the pair’s actor turn precedes the receiver’s. An actor pick wins against an as-yet-unprocessed defender press on that same update. Separate this gate from `128/138`: picked Special! and stolen finishers suppress move reversal regardless of a stored success. [Reversal roll rules](REVERSALS.md#2-the-lock-up-reversal-roll) · [Runtime check and suppression](../../src/game/combat/reversals.ts#L256) · [Variant math](../../src/game/combat/reversalRules.ts#L98)

**Variant matrix.** Appendix C gives the full style `0–5` row by base slot and record, including the selected file per derived slot, raw CSV offsets, raw/effective `t9` and exact owners. Production and Sandbox union styles are 17 style 0, eight style 2 and one style 3. Styles 1/4/5 still belong to the contract. Superplex rev 3/3 `15606/15607` and flurry rev 4/4 `15464/15465` are populated in derived slots. Across the audited base records no style selects either pair. The important elevated families reduce to the following playback choices, multiplying the aliases by the actual base slot from Appendix C. [Variant CSV](../../data/reference/no-mercy/nm-reversal-variants.csv) · [Appendix C](#appendix-c-style-selection-and-continuations)

| Pick | Style handling | Gameplay rule |
| --- | --- | --- |
| Front reversible | `base+1+n`, with `n` from the chosen record’s row and defender style. E.g. Superplex `15600` at `123` selects `125/125/125/125/125/126` (rev 1/3 for 0–4, 2/3 for 5). | Original attacker remains moveset owner. The saved defender becomes actor at `t9`. |
| Back reversible `130/132/134/136` | `131/133/135/137`, fixed across styles. The audited strong swap uses `15704/15705`. | `frontSwap` even in a back-corner hold. Frame `1` is visually immediate, while a regular back reversal skips original playback entirely. |
| Corner Special! `128/138` | None. `139` is data-only. | Consume any saved success without a swap. |

After the climb, start the original selected pair and its own move clock at frame `0`; raw `t9=0` also means effective `1`. `t9` is counted on the original **actor’s move**, never from the climb or pick. At the marked sample cancel the original move before damage or ending fields apply, retain the original owner, swap actor/receiver atomically and place the original attacker as the reversal receiver. The current generic swap keeps the new actor’s base and snaps to its new clip frame 0. It can advance the new actor when that wrestler’s turn is still pending in the current `Match` snapshot. Stage 2 must verify the exact visible boundary and per-member clocks in both index orders. Use the elevated swap transform for the new actor and receiver where the generic origin introduces a jump. The canceled forward move gives neither damage nor Spirit; the replacement record supplies one application at its own end. [Swap and completion](../../src/game/combat/pairedMoves.ts#L101) · [Reversal preparation](../../src/game/combat/reversals.ts#L315) · [Confirmed damage rule](REVERSALS.md#34-damage-and-spirit-confirmed)

| Landing class | Data and current behavior | Required Stage 2 outcome |
| --- | --- | --- |
| Most elevated releases | `t0=1` resets base to ring Y=90. `t0=0` preserves the valid ring base, e.g. Super Powerbomb `15678/15679`. Most receivers use a lying code `20–47 → 49`, odd for face down. The ordinary actor uses `48` unless the record suppresses return to stance. E.g. Superplex actor/receiver codes `20/38` currently exit `48/49`. | Land each member at its authored endpoint. Preserve the decoded posture, turn and code. Measure abrupt actor rise when a lying actor defaults directly to `48` and require a reviewed route-specific override before changing shared ending rules. |
| Mat-height actor tagged `4` | Superplex/Frankensteiner swaps `15602/15603` and `15616/15617`: reversal actor ends `1/4`, receiver `20/1`. Decoded actor endpoint pelvis is **85 cm** above base. `Location.applyCode(4)` would set `TURNBUCKLE` and freeze the surface, and actor `48` has no turnbuckle exit. | Gate pending world-space proof. If the endpoint is standing on the mat, approve a file/role-local `t0=4→ring` interpretation. Keep the receiver lying on the ring. |
| Perch-height actor tagged `4` | Back swap `15704/15705` and Super German Suplex `15718/15719`: actor ends `9/4`, receiver `20/1` or `38/1`. Decoded actor end pelvis is **177 cm**, matching `12092`; the CSV’s state hint for code `9` is standing `1`, and runtime’s default actor exit is `48`. | Gate until an intentional perch landing exists. Transfer atomically into a prepared perch or reviewed automatic dismount, with usable follow-up control and eventual ring base reset. Keep the receiver on the ring at Y=90 with a lying posture. `Turnbuckle` needs an explicit adoption path with corner, facing, state step and animation; calling `setState(10)` alone lacks its private climb context. |
| Mat flurry t0 gap | `15460/15461` has `t0=5` on both members, end codes `1/7`, and a Package I placement. Style `4` can select it. `Location.applyCode(5)` throws and host CPU preflight rejects it. | Keep explicit in a synthetic style-4 check and gate before start until code `5` is traced or a reviewed route-local fallback is approved. Production styles currently avoid it. |

Non-cross-rope `PairedMoves` applies each member’s ending after its penultimate update (`length−frame < 2`). CSV timing controls gameplay even where the sample clock clamps to the GLB endpoint. `t16` adds no event for any pair in this audit. The current ordinary `85/86` update invokes `Locomotion.physics`, excluding the partner from body push but applying wall correction to each wrestler independently using height-band joints. This can displace the elevated pair or reversal while the partners are still constrained by the clip. Use an explicit approved phase/route exemption for the climb and off-mat sections. Re-enable ordinary ring walls and body push after landing, with a reviewed shared horizontal correction for the pair before release where needed. Preserve the established mat/clinch physics, external collision policy and the documented `BLEND-D9` continuity backlog. Test proximity to the post and both adjacent walls at all corners, with no duplicate horizontal root motion, actor stranded off-surface, or push-out into the post. [Location implementation](../../src/game/combat/location.ts#L31) · [Ending decoder](../../src/game/combat/reactionRules.ts#L95) · [Paired completion](../../src/game/combat/pairedMoves.ts#L120) · [Wall and push policy](../../src/game/combat/locomotion.ts#L971)

### 2.4 Continuations

The table allocates **166 continuations** in the union, including 26 attached to unavailable sentinels. All 140 active allocations are listed by exact profile and parent in Appendix C. The 61 `72/73` submission allocations all lack receiver placement. Of the 79 `68/69` pin allocations, 78 have category-inferred placement and one is missing it. The nine missing receiver files and use counts are `15471 (1), 15491 (2), 15513 (8), 15523 (15), 15539 (1), 15565 (11), 15575 (22), 15637 (1), 15689 (1)`. The last is a pin continuation. There are no elevated-base or elevated-swap hold/pin continuations. Do not apply an initial lock-up offset to a continuation. Its own clip pair opens from the ending pose, then the existing `Mat`/director contract owns hold loop, escape, rope break, referee count and release. Keep missing continuation routes gated before the initial move. [Continuation allocation](../../src/data/combat/movesets.ts#L56) · [Ending dispatch](../../src/game/combat/moveEndings.ts#L49) · [Production preflight](../../src/data/combat/frontGrappleClips.ts#L38) · [Appendix C](#appendix-c-style-selection-and-continuations)

## 3. Front-corner break-off

Package I’s identity and motion comparison ties `11915` to `15465` and `11916` to `15464`, i.e. the **swapped halves of flurry reversal 4/4**, with byte-identical source animation streams. The two files have 52 baked updates each. They are absent from both animation timing CSVs, the current catalog, and the explicit map. The physical files are [11915](../../assets/animations/unidentified/named-by-similarity/reversal-11915-target.glb) and [11916](../../assets/animations/unidentified/identical-to-known/reversal-11916.glb). Front-corner `lockupFiles` returns only the loop. `Grapples.beginRelease` asks the host for a pair of finishing clips, gets `null`, reports `lock-up release`, and the preview stops. The ordinary release waits for both finite clips, optional follow-through and the receiver’s completion turn, then hard-codes `48/48`. [Identity comparison](../animations/back-corner-counter-packet.md#21-lock-up-release-and-spin-clips) · [Current selector](../../src/ui/combat/strikePreview.ts#L49) · [Release implementation](../../src/game/combat/grapples.ts#L355)

| Option | Exit and ownership | Consequence |
| --- | --- | --- |
| **Immediate `48/48`** | Actor and receiver detach in one `Match.release` after actor R alone or timeout. Both remain on the ring at Y=90, upright. Preserve current yaw and horizontal world pelvis through stance, then let normal ring physics clamp to fit. | Small posture change at a receiver who was leaning against the corner. Predictable exit even for a hold entered from state `23`, and no extra timer or damage. |
| **Immediate `48/24`** | Explicitly set receiver code `7` with inward facing and install the corner-stuck position/clip. Restore a saved finite timer or define a documented exit duration. | Changes receiver state, exposure and timing. State `24` restarts its anchor and stun entry. Front corner can originate in `23`, and the original stun was cleared on lock-up entry. Unconditional `24` can teleport from a rope lean, grant extra offense, or continually permit re-grabs. |
| **Reviewed paired step-back** | Measured clips with both halves finite, valid placement and authored handoff. End with a deterministic clear actor/receiver exit. | Gives the best opportunity for visual continuity when a source candidate exists. Generic `11907/11908` and back-corner `11919/11920` already have different postures or turns and require separate corner evidence before reuse. |

**Recommended `48/48`** as an explicit release-plan variant, marked `UNVERIFIED` against the Blueprint’s neutral exit. Share the R and timeout path. Check R as an exact `recent === R`, so `R+`another choice follows the chooser. Enter only after all six positioning updates. On the last usable pick update a valid choice beats the decrement from `1` to `0`; when the clock already reads `0`, release takes precedence. Reset pick/reversal/latch lifetime with the released engagement and clear stale stun context, without healing or reusing the receiver’s former `23/24` clock. Clear both ownership pointers before either unpaired state advances. Since turns are snapshotted, explicitly defer a new `48` advance to the next logical update or complete release at the same scheduling boundary as existing paired releases. This keeps the receiver from taking an extra stance update when the actor triggered the break-off. Confirm collision correction leaves both on the mat and gives the receiver a legal next input. [Blueprint §5.3](HFSM-BLUEPRINT.md#53-lock-up-81--82-confirmed) · [Positioning and timeout](../../src/game/combat/grapples.ts#L253) · [Match release](../../src/game/combat/Match.ts#L126) · [State 24 entry](../../src/game/combat/locomotion.ts#L711)

## 4. Corner whip starts and forced-run transfer

### 4.1 What the files establish

| Pair | Catalog paths | GLB clock | CSV and map status | Evidence of start and exit |
| --- | --- | --- | --- | --- |
| `11991/11992`, start kind 2 | [actor](../../assets/animations/shared/irish-whip/irish-whip-actor-start-kind-2.glb) / [receiver](../../assets/animations/shared/irish-whip/irish-whip-target-11992.glb) | 34 per half (35 samples) | Both cataloged, no placements, explicit map or runtime identity, no row in either timing CSV, no fallback. Embedded file fields agree. | Package J matches the front corner loop, core-free at `[0,0,0.70]` m / `180°`, hands 30/35 frames. The receiver pelvis travels from local `z=-4` to `+58` cm, with 8.5 cm in the last update, and ends at Y=90 cm above clip base. |
| `11993/11994`, start kind 4 | [actor](../../assets/animations/shared/irish-whip/irish-whip-actor-start-kind-4.glb) / [receiver](../../assets/animations/shared/irish-whip/irish-whip-target-11994.glb) | 98 per half (99 samples) | Same four absences and two verified embedded file IDs as kind 2. | Package J matches the same front corner start, core-free, hands 50/99 frames. Receiver ends at local `z=+42` cm and is stationary horizontally over the final update. The older H2 review matched both endings to stance. |

Both starts were a poorer match to the **ordinary** `11905/11906` loop in H2, which explains why the earlier standard whip used `11981/11982`. The numeric master IDs `11991` etc. are a different namespace. The names “start kind 2” and “start kind 4” plus similar first poses establish neither roles at exit nor input, strength or reversal selectors. Delivery into `11839` requires a matched exit pose and a field-tested heading/anchor. Kind 2’s terminal travel supports trying a direct run transfer. Kind 4’s settled ending suggests a distinct outcome and should remain unclassified until the authored actions and both endings are examined. [Prior H2 whip analysis](../animations/ring-positions-inc2-packet.md#31-whip-identities-and-pairing-irish_whippairs-end_poses) · [Package J corner poses](../animations/apron-lockup-m9-packet.md#53-carried-forward-findings-outside-package-js-scope) · [Catalog](../../data/animations/animations.json) · [File map](../../data/animations/animation-file-map.json) · [Engine timing](../../data/reference/no-mercy/nm-engine-animations.csv) · [Move timing](../../data/reference/no-mercy/nm-move-timing.csv)

### 4.2 Entry, priority and reversal

At `81` in the pick phase, `projectLockupPick` gives exact R-alone release, then eligible A+B steal, then **C-Down (Run) → L → C-Up → C-Right → A → B**. `recent` spans the current and preceding update. A and B select fixed corner-table slots by hold strength, with no D-pad branch for the move itself. Current code admits `L` as an option projection when `hold.turnbuckle` is true even if back, while the Blueprint’s L option is front-only. The preview currently blocks **all** corner options, and its callback discards the projected state IDs. Live code emits **`11/12` for every front hold, including front corner, and `127/128` for every back hold, including back corner**. `PositionPairs` registers `11/12`, rejects any back hold at entry, and does not register `127/128`. Blueprint §5.3 names those IDs the back-hold Run option, and MOVEMENT lists `1.5` units/update for state `127`. Neither source identifies which action or clip completes that option. Preserve the ordinary front `11/12` route, gate the unrelated ordinary back option, and route an approved front-corner start through the captured `hold.turnbuckle` plus `hold.back` context. Register a distinct back-corner route using `127/128` only when the back-corner clip/selector and state handoff are approved. Apron’s restricted chooser stays separate. A known unsupported option in the released scope should fall through to the next eligible pick or let the timer continue, with a named diagnostic in the development harness when explicitly probing the gap. [Chooser](../../src/game/combat/grappleRules.ts#L98) · [Blueprint §5.3](HFSM-BLUEPRINT.md#53-lock-up-81--82-confirmed) · [Movement rates](MOVEMENT.md#3-walking) · [Pair handlers](../../src/game/combat/positionPairs.ts#L42) · [Preview option gate](../../src/ui/combat/strikePreview.ts#L385)

The ordinary whip starts after the same defender lock-up check, with no `record.reversible` requirement. REVERSALS §3.5 specifies a role swap at the **whipped wrestler’s** reversal mark and mentions engine record `4`. Package H uses a frame-1 stand-in and restarts `11981/11982` with exchanged roles. `PositionPairs.updateWhip` checks on the receiver turn, clears the stored mark, toggles swap bookkeeping, restarts the clip pair once and keeps the saved destination. This is separate from the elevated `85/86` actor-`t9` swap and from the independent later first-rope/corner counters. Neither candidate corner pair has `t9` or traced reversal timing. A won lock-up roll should pick an approved corner reversal or approved role-swapped continuation exactly once; do not assign `11993/11994` based on its variant number. If the packet cannot establish a sound mirrored path and one-update fallback cannot be reviewed, leave the corner route gated for both ordinary and CPU selection. Use no new RNG draw or record-4 effects at commitment without traced support. Strong grabs retain their run strength. A live attacker-only Special! gate affects the lock-up roll; normal C-Down can otherwise run even if a stick request was latched. [Whip reversal](REVERSALS.md#35-irish-whip-reversal-confirmed) · [Current role swap](../../src/game/combat/positionPairs.ts#L190) · [Existing force flag](MOVEMENT.md#45-whipped-runners)

### 4.3 World anchor, heading and handoff

The ordinary whip reads a diagonal D-pad direction at commitment and saves `diagonalCorner`. With a target, it turns the actor opposite the bearing from actor to that corner before pair placement so the receiver faces along the release. Without a diagonal, it uses receiver yaw as the release heading. The corner start already has a receiver and clip trajectory anchored against the source pad. Turning before playback to point at an arbitrary D-pad corner would move the hands or receiver off that anchor. The proposed corner-specific default is the **opposite corner** `c((source+2)%4)` with the actor/receiver source transforms preserved, and a release bearing from the actual receiver endpoint toward the destination. Treat that direction as a VPG stand-in. A reviewed aimed alternative can accept an eligible D-pad destination that points into the ring, chosen once and applied at release only. A wallward or same-corner direction is ineligible. Execute the same anchor validation against each c0–c3 pad and keep a confirmed opposite-corner destination on a role swap. [Ordinary whip heading](../../src/game/combat/positionPairs.ts#L65) · [D-pad and ring corners](MOVEMENT.md#23-facing-and-the-dpad)

Load both approved corner halves before committing. Extract authored horizontal root motion once and leave base Y on the ring. Advance through the reviewed release event with both schedules explicit. The existing standard start is `11981/11982 → 11983/11984`, with `continueWith` for shared-origin clips; receiver exits on its shorter release half and actor enters `48` while finishing follow-through. For a reviewed direct corner `start → 11839`, capture the terminal receiver world pelvis, consume the start clip’s displacement once, set the release yaw/run fields, enter `3`, and horizontally rebase the run frame 0 to the endpoint. The existing standard handoff keeps its cycle origin, so the proposed pelvis rebase is specific to the measured corner chain. If an intermediate corner release is needed, select and preflight that pair separately. Set receiver posture code `12`, ring surface and intact focus, and enter the actor in `48` with its preflighted follow-through or stance. `Match.release` performs the transfer atomically. [Standard chain](../../src/game/combat/positionPairs.ts#L190) · [States 48 and 3](../../src/game/combat/locomotion.ts#L220)

`prepareWhippedRun` sets direction from the launch yaw, corner target, `0x20` plus mode bits (`4` straight, `2|8` aimed), zero ropes, `strongWhip`, clear A-mark, `reboundsLeft=-1`, and records launch tick/whipper with separate counter latches. Forced running uses file `11839`, state `3`, with state `4` on rebound. It bypasses normal voluntary stop, run attacks/evasions and whipper body collision while the forced flag is set. The existing rebound clears `0x20` in its out phase. The first rope counter is available for its first three rebound updates, and an aimed corner counter uses the `75–175` band and a single A/B/L/R press under the profile `0x2000` and Special! gates. A successful A corner counter plays slot `207`/state `26`; B/L/R uses `25`. Preserve the existing rebound and corner contact exemptions, including current partner exclusion during paired playback, the completed whipper exclusion during the forced launch, and post-launch walls. End the source-anchor exemption at handoff so the runner can reach the opposite corner and counters normally. Keep solid-outside crashes `21`, missing post crash `22` and voluntary climb untouched. [Forced-run init](../../src/game/combat/locomotion.ts#L385) · [Whip counters](../../src/game/combat/locomotion.ts#L844) · [Source counter windows](REVERSALS.md#73-whip-counters-confirmed)

## 5. CPU, resource preflight and verification

### 5.1 Production integration points

- **The runtime and certificate share the route decision.** `strikePreview.preflightMove` loads only the chosen active branch. For a `frontSwap` it loads the base clips without their unused endings, then resolves and loads the chosen swap and its actual ending. Immediate reversals load only the defender’s route. Add the selected climb, approved anchor and exit checks, and any perch transition resources to preflight. Preserve `frontGrappleClips` for pair/ending dependencies, including `131/133 →` actual new-actor `85`. Named strict failures must identify the failed dependency before anyone enters a climb or effects apply. Keep the staged one-update boundary for ready and cold caches, with stale-request invalidation on release or match stop. Use installed route metadata plus lazy-load availability, rather than loading every roster’s elevated clips at startup. [Preview preflight](../../src/ui/combat/strikePreview.ts#L555) · [Selected-route planner](../../src/data/combat/frontGrappleClips.ts) · [Startup loader](../../src/data/combat/strikeClips.ts)
- **Close both CPU exclusions deliberately.** `actions.buildCapabilityCertificate` and `matchBootstrap.certifyLockupSlot` each exclude `ELEVATED_CORNER_SLOTS`. Replace the two slot blanket bans with the shared actual route eligibility check when reviewed routes land. `holdForLockupSlot` currently omits `128` and `138`; add the exact strong, corner, front/back and Special! flags before certifying those choices. `slotCertified` must still account for assignment, `availableAttack`, giant fallback, location applicability and safe destinations, rendered placement, the actual opponent’s reversal style and every reachable continuation. `isSafeLocationCode(4)` currently accepts the integer and the generic ending validator can accept `48` even with a stranded perch exit. Certify the location/exit pair together. The host currently checks both forward and reversal branches, and its recursive ending validator uses `ownerMoveset` for links while `frontGrappleClips` also receives the playback actor’s moveset. Align these for `131/133 → 85` with different wrestlers. Maintain the 23 immutable registry records, model/profile provenance and Austin donor mapping. [Certificate inputs](../../src/game/combat/cpu/actions.ts#L86) · [Host certification](../../src/ui/combat/matchBootstrap.ts#L413) · [Registry](../../src/data/combat/singlesRoster.ts#L139)
- **Represent release and whip by corner variant.** `actions` hard-codes `corner` release false, the host supplies false, and `frontWhip` advertises `[11,12]` only for ordinary front. Wire an approved `corner` release in both layers. Build each whip gesture from the same projected variant as humans (front corner `11/12`, approved rear corner `127/128`) and require a present anchor, allowed direction, mirrors/reversal and loaded or loadable release assets. A grab is advertised only when each possible strength/variant has a non-Special! pick or verified release. Keep that invariant even if Special! expires or a counter wins. Stage 2 can ship human support with CPU whip or elevated selection individually gated until those directed certificates pass. [Action projection and grab coverage](../../src/game/combat/cpu/actions.ts#L130) · [Legal picks](../../src/game/combat/cpu/actions.ts#L313) · [Current host release/whip flags](../../src/ui/combat/matchBootstrap.ts#L697)
- **Expose phase and surface, keep pad-only control.** `perception` exposes immutable role/phase, visible corner and surface, plus the owning actor’s captured Special! bit. A climb held in `81/82` needs a public non-picking phase, such as `setup`, so `legalActions` offers neither another pick/release nor a late lock-up roll. Forward true perch adoption as the existing observable state `10`/turnbuckle surface. Policy acts on its first eligible pick decision, tries a certified Special!, chooses a normal pick, then falls back to verified R release. Changes in eligible pick pool can alter deterministic draws, so compare repeated runs and leave policy cadence and RNG domain ordering intact. Pad inputs remain the only CPU output. No hidden clock, RNG, reversal outcome or pending move is needed in perception. [Perception adapter](../../src/game/combat/cpu/perception.ts#L155) · [Policy](../../src/game/combat/cpu/policy.ts#L374)
- **Audit-only remains audit-only.** `grappleResources.ts` enumerates back and Package I corner rows, computes derived variants and follows links and continuations for offline checks. It skips the unplayed `139` and does not inventory all sentinels’ unused allocations. The local script fills those audit-only gaps directly from the live data join. Keep zero imports/callers in `src/`. The production decision uses reviewed route data and selects concrete dependencies through `frontGrappleClips` and the existing runtime loaders. [Inventory module](../../src/data/combat/grappleResources.ts) · [Existing zero-caller check](../../tests/combat/packageIAudit.test.ts#L220)

### 5.2 Stage 2 test plan

1. **Resource and resolver checks.** Verify all 806 cells and the 52 unique timing/placement rows with the audit script. Test `123/128` picks with mat and elevated records, sentinel and empty handling, a second stored Special at `139` remaining unplayed, the flag versus explicit route table, giant fallback, both strength and Special! variants, and exact six-style output including `15460/15461` gating and non-default style `5`. Verify no production call sites for `grappleResources.ts` and no production eager animation or renderer imports. [Inventory script](package-k-audit/inventory.mjs) · [Prior resource audit tests](../../tests/combat/packageIAudit.test.ts)
2. **Clock, ownership and landing.** Drive `80→81/82→climb→85/86` with actual pad histories. Assert six positioning updates, all pick-clock lengths, loaded/cold parity, both terminal setup samples, saved `t9`/owner/style and a single confirmed damage/Spirit effect. Cover Superplex rev 1/3 and the full three-variant family, strong rear `135/137`, mat variant `131/133→85`, Special! suppression, and a missing future dependency before state or damage changes. Assert base and pelvis Y, code, yaw and next controls after mat and perch exits in mirrored roles and rotated c0–c3. Exercise pose samples and post clearance in Chromium/WebGL, including both-body wall squeeze and the first ordinary update after an exemption. [Paired tests](../../tests/combat/grapples.test.ts) · [Existing real-input suite](../../playwright.combat.config.ts)
3. **Break-off and whip inputs.** From true corner and front rope lean where legal, test actor R, R+Run/A, expiry with last-moment pick, early R during positioning, stale async selection and interval without new input. Check both members’ `48` frame-0 boundary, inward facing receiver, correct ring surface and immediate legal re-grab/movement after release. Verify priority including finisher steal, approved C-Down routes and fall-through of a gated option, plus no changes to ordinary back/apron behavior. Whip each reachable corner from both role orders, weak/strong, winning/losing stored roll, and Special! gates. Assert `11839` origin and `0x20`, launch heading, no collision with whipper, corner counter success/failure `25/26`, ordinary rebound `4` with first-rope counter boundary, and no premature voluntary stop. [Chooser tests](../../tests/combat/grappleRules.test.ts) · [Release and whip implementation](../../src/game/combat/positionPairs.ts)
4. **CPU, browser and production gates.** Retain all **529 directed Production Singles certificates** (`23×23`, including mirrors), extending coverage to corner phases, forward/reverse move/resource coverage, regular and Special! gates, safe release, and legal rear/front whips or their exclusion. Run all **110 full 3,600-update M10-08 replays** and targeted 240-update pad-only corner scenarios with repeatable state, ownership, input and outcome traces. Then run `npx vitest run --maxWorkers=2`, `npm run typecheck`, a temporary-outDir Vite build, the 43-case dev Chromium combat baseline and 22-case production Chromium baseline plus the new cases. The audit script and read-only diff checks are the Stage 1 validation. [Roster certificate test](../../tests/combat/singlesRoster.test.ts#L237) · [M10-08 replay suite](../../tests/combat/cpuIntegration.test.ts#L392) · [Handoff regression gates](../HANDOFF.md#next-work-in-order)

## 6. Blender questions and contract decisions

The following requests are for the companion `docs/animations/elevated-corner-whip-packet.md`. Package J provides the pose-match baseline. Catalog approval and exact runtime selectors require evidence for each proposed route. [Package J follow-up §8.15](../animations/apron-lockup-m9-packet.md)

1. Report the world origin and yaw from both corner lock-up phases through `12099/12100` and `12101/12102` to each of the 12 elevated frame-0 pairs. Measure first and last pelvis, both feet, hand contact and core intersections, rope and post clearance, and any required partial yaw or rebase. Include code-7 corner versus rope-only state `23`, code-8 rear corner, and c0–c3 rotations. Identify authored overlap that requires a conscious acceptance.
2. Measure all five elevated reversal pairs at the saved actor `t9` handoff, both old and new role origins. Confirm where `15602/15616` actually stand and whether `15704/15718` share the exact `12092` perch basis or need a separately tested exit clip. Include receiver mat landings, final facing, and safe common wall correction before regular physics resumes. If a trace explains `t0=4`, code `9`, or flurry `t0=5`, document its authority and conditions.
3. Look for a front-corner neutral step-back pair, including ordinary release candidates transformed against `11913/11914`. Compare to direct `48/48` and a deliberate `48/24` with code `7`. Report first/last pose jumps, knee/head or rope overlap, facing and whether the actor can clear the receiver without changing the latter’s pad.
4. Compare `11991/11992` and `11993/11994` against front `11913/11914` **and** back `11917/11918`, with unchanged and exchanged role anchors. Identify the launch/stop and swap samples, endpoint root/yaw/velocity and pose distances into `11839`, `11983/11984`, `12519` or another identified exit. Check whether either pair genuinely exchanges roles, distinguishes strength, or implements `127/128`. Validate which heading and target the throw supports, including all rotations and D-pad redirection limits. Keep gameplay selector evidence distinct from what the motion alone can support.

| Decision | Recommended | Concrete alternatives |
| --- | --- | --- |
| **PK-C1 · Roster and route identity** | Use per-selected numeric actor-file eligibility with corner family, corroborated by `0x00100000` and reviewed placement. Preserve unplayed slots/sentinels in the audit only. | Slot list would misroute mat starts. Raw flag alone overgeneralizes outside the approved set. A catalog-only tag is viable if constrained and validated against the same IDs. |
| **PK-C2 · Paired climb** | Enter one committed phase of `81/82`, play the matched setup at `80/112` baked updates as an `UNVERIFIED` clock, and validate world-anchor handoff before `85/86`. | Reject individual pairs pending evidence. A snapped start would need specific approval of the Package I discontinuity. Solo `10` has incompatible ownership and input. |
| **PK-C3 · Reversal ownership and clock** | Keep the original owner’s style-derived variant, apply its measured placement on the first effective base sample, and gate unresolved variants/landings before either setup clip begins. | Playing a defender’s ordinary `84/85` would change the corner contract. Skipping the base sample would change swap timing and needs independent trace and user decision. |
| **PK-C4 · Elevation, exit and physics** | Keep mat base through authored Y, exempt the reviewed paired window, then honor ring exits and explicitly transfer true perch actors. Review mat-height `t0=4` as a route-local mapping and keep `t0=5` gated. | Use reviewed automatic dismount. Gate perch-retaining routes entirely if adoption remains unresolved. A blanket code remap loses perch behavior and changes unrelated routes. |
| **PK-C5 · Front break-off** | Immediate `48/48` with ring base, existing yaw, world horizontal pelvis preservation and deterministic shared exit for R/timeout. | `48/24` only with a justified restored stun contract. Use an authored paired step-back if the packet validates its placement, clocks and next states. |
| **PK-C6 · Whip selectors and counters** | Evaluate `11991/11992` as the normal front-corner candidate. Enable role exchange only after reviewed evidence or an approved explicit frame-1 fallback on that route. Gate kind 4 and back corner until their meaning is resolved. | Confirm and register `11993/11994` as a separate normal, reversed or terminating route if evidence establishes which. `127/128` may have a different follow-through and selector from an ordinary whip. |
| **PK-C7 · Whip direction and handoff** | Keep the source anchor and launch toward the diagonally opposite corner with verified endpoint into `11839`/`48`, or via a separately verified release. | An inward D-pad target at release is viable after clearance review. Reusing ordinary pre-rotation would change the anchored start and needs measured support. |
| **PK-C8 · Legal CPU rollout** | Share route checks, derive variant-specific option certificates, expose committed phase and keep unevidenced human and CPU paths gated. Enable reviewed features in increments while retaining the 529 certificate and 110 replay gates. | Ship approved human routes with CPU activation deferred. Broad activation using catalog presence alone can reach missing placements, reversals or off-surface exits. |

Stage 1 validation ran the audit against the shipped registry, movesets, timing adapters and local GLBs. Appendix B totals include data-only and derived alternatives. A production route still requires the approved world-space packet, live scheduling and browser verification above.

## Appendix A. Exact roster slot assignments

Cells are actor/receiver animation file numbers. Appendix B gives master and record, linked GLB paths, timing and placement. `S` followed by a master ID means sentinel `13090/13091`. `—` is empty. Slot `139` is inventoried despite its `not_played` trigger. Austin appears once and belongs to both modes. AKI Man uses Austin’s moveset with his own profile. IDs below are the profile keys used by the audit.

### Sandbox four, slots 108–117

| Profile | Style | 108 | 109 | 110 | 111 | 112 | 113 | 114 | 115 | 116 | 117 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| the-rock | 0 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15562/15563 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| steve-austin | 0 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| undertaker | 0 | 15532/15533 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15562/15563 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| kane | 0 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15562/15563 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |

### Sandbox four, slots 118–128

| Profile | Style | 118 | 119 | 120 | 121 | 122 | 123 | 124 | 125 | 126 | 127 | 128 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| the-rock | 0 | 15510/15511 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15600/15601 | S3982 | 15602/15603 | 15604/15605 | 15606/15607 | 15630/15631 |
| steve-austin | 0 | 15562/15563 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15558/15559 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15558/15559 |
| undertaker | 0 | 15510/15511 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15560/15561 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15560/15561 |
| kane | 0 | 15510/15511 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15600/15601 | S3982 | 15602/15603 | 15604/15605 | 15606/15607 | 15598/15599 |

### Sandbox four, slots 130–139

| Profile | Style | 130 | 131 | 132 | 133 | 134 | 135 | 136 | 137 | 138 | 139 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| the-rock | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| steve-austin | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| undertaker | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| kane | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |

### Singles-only 22, slots 108–117

| Profile | Style | 108 | 109 | 110 | 111 | 112 | 113 | 114 | 115 | 116 | 117 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| aki-man | 0 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| al-snow | 0 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15532/15533 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| albert | 0 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| andre-the-giant | 0 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15562/15563 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| big-boss-man | 0 | 15532/15533 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| bradshaw | 0 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15562/15563 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| british-bulldog | 0 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| buh-buh-ray-dudley | 0 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| bull-buchanan | 0 | 15532/15533 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| cactus-jack | 0 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15466/15467 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| chris-benoit | 2 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| chris-jericho | 2 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15508/15509 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| christian | 2 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15530/15531 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| chyna | 0 | 15532/15533 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| crash | 2 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15532/15533 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| d-lo-brown | 2 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| d-von-dudley | 0 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| dean-malenko | 2 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| eddie-guerrero | 2 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| edge | 2 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| essa-rios | 3 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15520/15521 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |
| faarooq | 0 | 15532/15533 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15572/15573 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 |

### Singles-only 22, slots 118–128

| Profile | Style | 118 | 119 | 120 | 121 | 122 | 123 | 124 | 125 | 126 | 127 | 128 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| aki-man | 0 | 15562/15563 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15558/15559 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15558/15559 |
| al-snow | 0 | 15600/15601 | S3982 | 15602/15603 | 15604/15605 | 15606/15607 | 15614/15615 | S3892 | S3894 | S3896 | 15616/15617 | 15598/15599 |
| albert | 0 | 15510/15511 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15488/15489 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15628/15629 |
| andre-the-giant | 0 | 15510/15511 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15536/15537 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15634/15635 |
| big-boss-man | 0 | 15600/15601 | S3982 | 15602/15603 | 15604/15605 | 15606/15607 | 15562/15563 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15628/15629 |
| bradshaw | 0 | 15600/15601 | S3982 | 15602/15603 | 15604/15605 | 15606/15607 | 15488/15489 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15598/15599 |
| british-bulldog | 0 | 15600/15601 | S3982 | 15602/15603 | 15604/15605 | 15606/15607 | 15628/15629 | S3942 | 15602/15603 | 15604/15605 | 15606/15607 | 15632/15633 |
| buh-buh-ray-dudley | 0 | 15598/15599 | S3962 | 15602/15603 | 15604/15605 | 15606/15607 | 15628/15629 | S3942 | 15602/15603 | 15604/15605 | 15606/15607 | 15658/15659 |
| bull-buchanan | 0 | 15510/15511 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15562/15563 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15658/15659 |
| cactus-jack | 0 | 15532/15533 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15510/15511 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15600/15601 |
| chris-benoit | 2 | 15600/15601 | S3982 | 15602/15603 | 15604/15605 | 15606/15607 | 15632/15633 | S3952 | 15602/15603 | 15604/15605 | — | 15678/15679 |
| chris-jericho | 2 | 15614/15615 | S3892 | S3894 | S3896 | 15616/15617 | 15656/15657 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15622/15623 |
| christian | 2 | 15598/15599 | S3962 | 15602/15603 | 15604/15605 | 15606/15607 | 15656/15657 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15614/15615 |
| chyna | 0 | 15562/15563 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15600/15601 | S3982 | 15602/15603 | 15604/15605 | 15606/15607 | 15614/15615 |
| crash | 2 | 15510/15511 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15614/15615 | S3892 | S3894 | S3896 | 15616/15617 | 15620/15621 |
| d-lo-brown | 2 | 15600/15601 | S3982 | 15602/15603 | 15604/15605 | 15606/15607 | 15614/15615 | S3892 | S3894 | S3896 | 15616/15617 | 15630/15631 |
| d-von-dudley | 0 | 15600/15601 | S3982 | 15602/15603 | 15604/15605 | 15606/15607 | 15628/15629 | S3942 | 15602/15603 | 15604/15605 | 15606/15607 | 15598/15599 |
| dean-malenko | 2 | 15600/15601 | S3982 | 15602/15603 | 15604/15605 | 15606/15607 | 15626/15627 | S3882 | 15602/15603 | 15604/15605 | 15606/15607 | 15628/15629 |
| eddie-guerrero | 2 | 15614/15615 | S3892 | S3894 | S3896 | 15616/15617 | 15656/15657 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15676/15677 |
| edge | 2 | 15614/15615 | S3892 | S3894 | S3896 | 15616/15617 | 15656/15657 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15630/15631 |
| essa-rios | 3 | 15614/15615 | S3892 | S3894 | S3896 | 15616/15617 | 15656/15657 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15686/15687 |
| faarooq | 0 | 15600/15601 | S3982 | 15602/15603 | 15604/15605 | 15606/15607 | 15562/15563 | 15468/15469 | 15460/15461 | 15462/15463 | 15464/15465 | 15628/15629 |

### Singles-only 22, slots 130–139

| Profile | Style | 130 | 131 | 132 | 133 | 134 | 135 | 136 | 137 | 138 | 139 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| aki-man | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| al-snow | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| albert | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| andre-the-giant | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| big-boss-man | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| bradshaw | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| british-bulldog | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| buh-buh-ray-dudley | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| bull-buchanan | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| cactus-jack | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| chris-benoit | 2 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15718/15719 | 15718/15719 |
| chris-jericho | 2 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| christian | 2 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| chyna | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| crash | 2 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| d-lo-brown | 2 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| d-von-dudley | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| dean-malenko | 2 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| eddie-guerrero | 2 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15702/15703 | 15702/15703 |
| edge | 2 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |
| essa-rios | 3 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15718/15719 | 15718/15719 |
| faarooq | 0 | 15706/15707 | 15700/15701 | 15706/15707 | 15700/15701 | 15698/15699 | 15704/15705 | 15698/15699 | 15704/15705 | 15698/15699 | 15698/15699 |

## Appendix B. Files, timing, placement and exits

Each timing tuple is `length/endCode/endTurn°/t0 low/t16/raw t9/raw t0 hex`, in that order. The flags belong to the master’s damage record and apply to the pair. Placement is the receiver’s catalog status plus `[x,y,z]` in metres and yaw in degrees. `Mat` describes the Package I frame-0 classification, including reversal-only mat entries. `Elevated swap` marks derived reversal clips in the elevated family. Exits use current ending dispatch. The timing tuples retain each member’s own code even when the actor defaults to state `48`.

| Files | Move / master / record | Actor GLB | Receiver GLB | Level | Actor timing | Receiver timing | Flags | Placement | Exit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 13599/13600 | Unnamed N05062-A / 3743, 3753, 3763, 3773, 3783, 3793, 3813, 3823, 3843, 3853, 3933, 4003, 4023 / 165 | [powerbomb-pin-04-part-2](../../assets/animations/moves/grappling/front-grapple/powerbomb-pin-04-part-2.glb) | [powerbomb-pin-04-part-2-target](../../assets/animations/moves/grappling/front-grapple/powerbomb-pin-04-part-2-target.glb) | continuation | 30/0/0/0/0/0/0xC0 | 30/0/0/0/0/0/0x00 | `0x00002300` | inferred from category (front grapple) [0,0,0.63] / 180° | loop (clip codes map to 48/48) |
| 13609/13610 | Unnamed N05072-A / 3883, 3893, 3943, 3953, 3963, 3983 / 135 | [powerbomb-pin-05-part-2](../../assets/animations/moves/grappling/front-grapple/powerbomb-pin-05-part-2.glb) | [powerbomb-pin-05-part-2-target](../../assets/animations/moves/grappling/front-grapple/powerbomb-pin-05-part-2-target.glb) | continuation | 30/0/0/0/0/0/0xC0 | 30/0/0/0/0/0/0x00 | `0x00002300` | inferred from category (front grapple) [0,0,0.63] / 180° | loop (clip codes map to 48/48) |
| 15460/15461 | rev 2/4 / 3744, 3754, 3764, 3774, 3784, 3794, 3814, 3824, 3844, 3854, 3934, 4004, 4024 / 639 | [flury-reversal-2-of-4](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-2-of-4.glb) | [flury-reversal-2-of-4-target](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-2-of-4-target.glb) | mat | 39/1/180/5/0/0/0x05 | 42/7/-179.6/5/0/0/0x45 | `0x00402000` | hypothesis [0,0,0.76] / -178° | 48/24 |
| 15462/15463 | rev 3/4 / 3746, 3756, 3766, 3776, 3786, 3796, 3816, 3826, 3846, 3856, 3936, 4006, 4026 / 640 | [flury-reversal-3-of-4](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-3-of-4.glb) | [flury-reversal-3-of-4-target](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-3-of-4-target.glb) | mat | 123/2/-154.7/0/0/0/0x00 | 137/3/75.2/0/0/0/0x00 | `0x00402000` | hypothesis [0.01,0,0.76] / -175° | 48/51 |
| 15464/15465 | rev 4/4 / 3748, 3758, 3768, 3778, 3788, 3798, 3818, 3828, 3848, 3858, 3938, 4008, 4028 / 641 | [flury-reversal-4-of-4](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-4-of-4.glb) | [flury-reversal-4-of-4-target](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-4-of-4-target.glb) | mat | 52/1/0/0/0/0/0x00 | 52/1/0/0/0/0/0x40 | `0x00402000` | hypothesis [0,0,0.75] / -176° | 48/48 |
| 15466/15467 | Flury / 3760 / 643 | [flury](../../assets/animations/moves/turnbuckle/front-grapple/flury.glb) | [flury-target](../../assets/animations/moves/turnbuckle/front-grapple/flury-target.glb) | mat | 75/0/0/0/0/1/0x00 | 75/0/0/0/0/1/0x00 | `0x00E0240D` | hypothesis [0,0,0.7] / 180° | hold 72/73 |
| 15468/15469 | rev 1/4 HH / 3742, 3752, 3762, 3772, 3782, 3792, 3812, 3822, 3842, 3852, 3932, 4002, 4022 / 638 | [flury-reversal-1-of-4-hh](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-1-of-4-hh.glb) | [flury-reversal-1-of-4-hh-target](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-1-of-4-hh-target.glb) | mat | 66/0/0/0/0/0/0x00 | 66/0/0/0/0/0/0x40 | `0x00402300` | hypothesis [0,0,0.74] / -177° | pin 68/69 |
| 15470/15471 | Unnamed N20012-A / 3761 / 644 | [flury-part-2](../../assets/animations/moves/turnbuckle/front-grapple/flury-part-2.glb) | [flury-part-2-target](../../assets/animations/moves/turnbuckle/front-grapple/flury-part-2-target.glb) | continuation | 11/0/0/0/0/0/0xC0 | 11/0/0/0/0/0/0x00 | `0x00E0240C` | **missing** | loop (clip codes map to 48/48) |
| 15488/15489 | Multiple Clothesline / 3810 / 652 | [multiple-clothesline-turnbuckle-front-weak](../../assets/animations/moves/turnbuckle/front-grapple/multiple-clothesline-turnbuckle-front-weak.glb) | [multiple-clothesline-turnbuckle-front-weak-target](../../assets/animations/moves/turnbuckle/front-grapple/multiple-clothesline-turnbuckle-front-weak-target.glb) | mat | 23/0/0/0/0/1/0xC0 | 23/0/0/0/0/1/0x00 | `0x00E0240D` | hypothesis [0,0,0.7] / 180° | hold 72/73 |
| 15490/15491 | Unnamed N20032-A / 3811 / 653 | [multiple-clothesline-turnbuckle-front-weak-part-2](../../assets/animations/moves/turnbuckle/front-grapple/multiple-clothesline-turnbuckle-front-weak-part-2.glb) | [multiple-clothesline-turnbuckle-front-weak-part-2-target](../../assets/animations/moves/turnbuckle/front-grapple/multiple-clothesline-turnbuckle-front-weak-part-2-target.glb) | continuation | 25/0/0/0/0/0/0xC0 | 25/0/0/0/0/0/0x00 | `0x00E0240C` | **missing** | loop (clip codes map to 48/48) |
| 15508/15509 | Big Chop / 3740 / 637 | [big-chop-turnbuckle-front-weak](../../assets/animations/moves/turnbuckle/front-grapple/big-chop-turnbuckle-front-weak.glb) | [big-chop-turnbuckle-front-weak-target](../../assets/animations/moves/turnbuckle/front-grapple/big-chop-turnbuckle-front-weak-target.glb) | mat | 63/1/0/0/0/1/0x40 | 63/21/0/0/0/1/0x00 | `0x00402001` | hypothesis [0,0,0.7] / 180° | 48/49 |
| 15510/15511 | Foot Choke / 3770 / 645 | [foot-choke](../../assets/animations/moves/turnbuckle/front-grapple/foot-choke.glb) | [foot-choke-target](../../assets/animations/moves/turnbuckle/front-grapple/foot-choke-target.glb) | mat | 45/0/0/0/0/1/0xC0 | 45/0/0/0/0/1/0x00 | `0x00E0240D` | hypothesis [0,0,0.7] / 180° | hold 72/73 |
| 15512/15513 | Unnamed N20072-A / 3771 / 646 | [foot-choke-part-2](../../assets/animations/moves/turnbuckle/front-grapple/foot-choke-part-2.glb) | [foot-choke-part-2-target](../../assets/animations/moves/turnbuckle/front-grapple/foot-choke-part-2-target.glb) | continuation | 30/0/0/0/0/0/0xC0 | 30/0/0/0/0/0/0x00 | `0x00E0240C` | **missing** | loop (clip codes map to 48/48) |
| 15520/15521 | 10 Punch / 3850 / 660 | [10-punch](../../assets/animations/moves/turnbuckle/front-grapple/10-punch.glb) | [10-punch-target](../../assets/animations/moves/turnbuckle/front-grapple/10-punch-target.glb) | mat | 60/0/0/0/0/1/0xC0 | 60/0/0/0/0/1/0x00 | `0x00E0240D` | hypothesis [0,0,0.7] / 180° | hold 72/73 |
| 15522/15523 | Unnamed N20082-A / 3851 / 661 | [10-punch-part-2](../../assets/animations/moves/turnbuckle/front-grapple/10-punch-part-2.glb) | [10-punch-part-2-target](../../assets/animations/moves/turnbuckle/front-grapple/10-punch-part-2-target.glb) | continuation | 20/0/0/0/0/0/0xC0 | 20/0/0/0/0/0/0x00 | `0x00E0240C` | **missing** | loop (clip codes map to 48/48) |
| 15530/15531 | High Kick / 3780 / 647 | [high-kick](../../assets/animations/moves/turnbuckle/front-grapple/high-kick.glb) | [high-kick-target](../../assets/animations/moves/turnbuckle/front-grapple/high-kick-target.glb) | mat | 67/1/-23.9/0/0/1/0x40 | 78/41/30.2/0/0/1/0x00 | `0x00402001` | hypothesis [0,0,0.7] / 180° | 48/49 |
| 15532/15533 | Eye Rake on Ropes / 3750 / 642 | [eye-rake-on-ropes](../../assets/animations/moves/turnbuckle/front-grapple/eye-rake-on-ropes.glb) | [eye-rake-on-ropes-target](../../assets/animations/moves/turnbuckle/front-grapple/eye-rake-on-ropes-target.glb) | mat | 85/1/0/0/0/1/0x40 | 66/41/30.2/0/0/1/0x00 | `0x00C02005` | hypothesis [0,0,0.7] / 180° | 48/49 |
| 15536/15537 | Thump / 3840 / 658 | [thump-turnbuckle-front-weak](../../assets/animations/moves/turnbuckle/front-grapple/thump-turnbuckle-front-weak.glb) | [thump-turnbuckle-front-weak-target](../../assets/animations/moves/turnbuckle/front-grapple/thump-turnbuckle-front-weak-target.glb) | mat | 90/0/0/0/0/1/0xC0 | 90/1/0/0/0/1/0x00 | `0x00E0240D` | hypothesis [0,0,0.7] / 180° | hold 72/73 |
| 15538/15539 | Unnamed N20212-A / 3841 / 659 | [thump-turnbuckle-front-weak-part-2](../../assets/animations/moves/turnbuckle/front-grapple/thump-turnbuckle-front-weak-part-2.glb) | [thump-turnbuckle-front-weak-part-2-target](../../assets/animations/moves/turnbuckle/front-grapple/thump-turnbuckle-front-weak-part-2-target.glb) | continuation | 56/0/0/0/0/0/0xC0 | 56/1/0/0/0/0/0x00 | `0x00E0240C` | **missing** | loop (clip codes map to 48/48) |
| 15558/15559 | Mudhole Stomping / 3930 / 678 | [mudhole-stomping](../../assets/animations/moves/turnbuckle/front-grapple/mudhole-stomping.glb) | [mudhole-stomping-target](../../assets/animations/moves/turnbuckle/front-grapple/mudhole-stomping-target.glb) | mat | 152/1/0/0/0/1/0x40 | 152/44/0/0/0/1/0x00 | `0x00C0200D` | hypothesis [0,0,0.7] / 180° | 48/49 |
| 15560/15561 | Walk on The Rope / 4020 / 687 | [walk-on-the-rope](../../assets/animations/moves/turnbuckle/front-grapple/walk-on-the-rope.glb) | [walk-on-the-rope-target](../../assets/animations/moves/turnbuckle/front-grapple/walk-on-the-rope-target.glb) | mat | 250/1/-119.9/0/0/1/0x60 | 250/39/90/0/0/1/0x00 | `0x00C72001` | hypothesis [0,0,0.7] / 180° | 48/49 |
| 15562/15563 | Knee Strikes / 3790 / 648 | [knee-strikes](../../assets/animations/moves/turnbuckle/front-grapple/knee-strikes.glb) | [knee-strikes-target](../../assets/animations/moves/turnbuckle/front-grapple/knee-strikes-target.glb) | mat | 51/0/0/0/0/0/0xC0 | 51/7/0/0/0/0/0x00 | `0x00E0240D` | hypothesis [0,0,0.7] / 180° | hold 72/73 |
| 15564/15565 | Unnamed N20292-A / 3791 / 649 | [knee-strikes-part-2](../../assets/animations/moves/turnbuckle/front-grapple/knee-strikes-part-2.glb) | [knee-strikes-part-2-target](../../assets/animations/moves/turnbuckle/front-grapple/knee-strikes-part-2-target.glb) | continuation | 42/0/0/0/0/0/0xC0 | 42/7/0/0/0/0/0x00 | `0x00E0240C` | **missing** | loop (clip codes map to 48/24) |
| 15572/15573 | Shoulder Thrusts / 3820 / 654 | [shoulder-thrusts-turnbuckle-front-weak](../../assets/animations/moves/turnbuckle/front-grapple/shoulder-thrusts-turnbuckle-front-weak.glb) | [shoulder-thrusts-turnbuckle-front-weak-target](../../assets/animations/moves/turnbuckle/front-grapple/shoulder-thrusts-turnbuckle-front-weak-target.glb) | mat | 36/0/0/0/0/0/0xC0 | 36/7/0/0/0/0/0x00 | `0x00E0240D` | hypothesis [0,0,0.7] / 180° | hold 72/73 |
| 15574/15575 | Unnamed N20302-A / 3821 / 655 | [shoulder-thrusts-turnbuckle-front-weak-part-2](../../assets/animations/moves/turnbuckle/front-grapple/shoulder-thrusts-turnbuckle-front-weak-part-2.glb) | [shoulder-thrusts-turnbuckle-front-weak-part-2-target](../../assets/animations/moves/turnbuckle/front-grapple/shoulder-thrusts-turnbuckle-front-weak-part-2-target.glb) | continuation | 23/0/0/0/0/0/0xC0 | 23/7/0/0/0/0/0x00 | `0x00E0240C` | **missing** | loop (clip codes map to 48/24) |
| 15598/15599 | Super DDT / 3960 / 681 | [super-ddt](../../assets/animations/moves/turnbuckle/front-grapple/super-ddt.glb) | [super-ddt-target](../../assets/animations/moves/turnbuckle/front-grapple/super-ddt-target.glb) | elevated | 87/20/2.8/1/0/1/0x01 | 95/22/23.9/1/0/1/0x91 | `0x00502001` | **missing** | 48/49 |
| 15600/15601 | Superplex / 3980 / 683 | [superplex](../../assets/animations/moves/turnbuckle/front-grapple/superplex.glb) | [superplex-target](../../assets/animations/moves/turnbuckle/front-grapple/superplex-target.glb) | elevated | 78/20/0.4/1/0/1/0x01 | 88/38/0.4/1/0/1/0x91 | `0x04502001` | **missing** | 48/49 |
| 15602/15603 | rev 1/3 / 3884, 3944, 3954, 3964, 3984 / 666 | [superplex-reversal-1-of-3](../../assets/animations/moves/turnbuckle/front-grapple/superplex-reversal-1-of-3.glb) | [superplex-reversal-1-of-3-target](../../assets/animations/moves/turnbuckle/front-grapple/superplex-reversal-1-of-3-target.glb) | elevated swap | 41/1/8.4/4/0/0/0x44 | 43/20/0/1/0/0/0x01 | `0x00402000` | **missing** | 48/49 |
| 15604/15605 | rev 2/3 / 3886, 3946, 3956, 3966, 3986 / 667 | [superplex-reversal-2-of-3](../../assets/animations/moves/turnbuckle/front-grapple/superplex-reversal-2-of-3.glb) | [superplex-reversal-2-of-3-target](../../assets/animations/moves/turnbuckle/front-grapple/superplex-reversal-2-of-3-target.glb) | elevated swap | 45/1/0/1/0/0/0x41 | 45/46/0/1/0/0/0x01 | `0x00402000` | **missing** | 48/49 |
| 15606/15607 | rev 3/3 / 3888, 3948, 3968, 3988 / 668 | [superplex-reversal-3-of-3](../../assets/animations/moves/turnbuckle/front-grapple/superplex-reversal-3-of-3.glb) | [superplex-reversal-3-of-3-target](../../assets/animations/moves/turnbuckle/front-grapple/superplex-reversal-3-of-3-target.glb) | elevated swap | 108/20/-179.6/1/0/0/0x41 | 108/22/-178.9/1/0/0/0x01 | `0x00402000` | **missing** | 48/49 |
| 15614/15615 | Frankensteiner / 3890 / 670 | [frankensteiner](../../assets/animations/moves/turnbuckle/front-grapple/frankensteiner.glb) | [frankensteiner-target](../../assets/animations/moves/turnbuckle/front-grapple/frankensteiner-target.glb) | elevated | 81/1/180/1/0/1/0x01 | 69/38/0.4/1/0/1/0x91 | `0x04502001` | **missing** | 48/49 |
| 15616/15617 | rev 1/1 / 3898 / 674 | [frankensteiner-reversal](../../assets/animations/moves/turnbuckle/front-grapple/frankensteiner-reversal.glb) | [frankensteiner-reversal-target](../../assets/animations/moves/turnbuckle/front-grapple/frankensteiner-reversal-target.glb) | elevated swap | 41/1/8.4/4/0/0/0x44 | 43/20/0/1/0/0/0x01 | `0x00402000` | **missing** | 48/49 |
| 15620/15621 | Frankensteiner with Kiss / 3900 / 675 | [frankensteiner-with-kiss](../../assets/animations/moves/turnbuckle/front-grapple/frankensteiner-with-kiss.glb) | [frankensteiner-with-kiss-target](../../assets/animations/moves/turnbuckle/front-grapple/frankensteiner-with-kiss-target.glb) | elevated | 99/1/180/1/0/1/0x01 | 87/38/0.4/1/0/1/0x91 | `0x04502001` | **missing** | 48/49 |
| 15622/15623 | Dragonsteiner / 4060 / 693 | [dragonsteiner](../../assets/animations/moves/turnbuckle/front-grapple/dragonsteiner.glb) | [dragonsteiner-target](../../assets/animations/moves/turnbuckle/front-grapple/dragonsteiner-target.glb) | mat | 255/1/180/1/0/1/0x01 | 246/38/0/1/0/1/0xC1 | `0x04402001` | hypothesis [0,0,0.7] / 180° | 48/49 |
| 15626/15627 | Double Underhook Suplex / 3880 / 669 | [double-underhook-suplex-turnbuckle-front-strong](../../assets/animations/moves/turnbuckle/front-grapple/double-underhook-suplex-turnbuckle-front-strong.glb) | [double-underhook-suplex-turnbuckle-front-strong-target](../../assets/animations/moves/turnbuckle/front-grapple/double-underhook-suplex-turnbuckle-front-strong-target.glb) | elevated | 102/1/180/1/0/1/0x01 | 88/28/0/1/0/1/0x91 | `0x04502001` | **missing** | 48/49 |
| 15628/15629 | Samoan Drop / 3940 / 679 | [samoan-drop-turnbuckle-front-strong](../../assets/animations/moves/turnbuckle/front-grapple/samoan-drop-turnbuckle-front-strong.glb) | [samoan-drop-turnbuckle-front-strong-target](../../assets/animations/moves/turnbuckle/front-grapple/samoan-drop-turnbuckle-front-strong-target.glb) | elevated | 115/2/-92.5/1/0/1/0x01 | 105/20/90.4/1/0/1/0x91 | `0x04502001` | **missing** | 48/49 |
| 15630/15631 | Super RB / 3990 / 684 | [super-rb-turnbuckle-front-strong](../../assets/animations/moves/turnbuckle/front-grapple/super-rb-turnbuckle-front-strong.glb) | [super-rb-turnbuckle-front-strong-target](../../assets/animations/moves/turnbuckle/front-grapple/super-rb-turnbuckle-front-strong-target.glb) | elevated | 90/1/180/1/0/1/0x01 | 70/20/-119.9/1/0/1/0x91 | `0x04502001` | **missing** | 48/49 |
| 15632/15633 | Super Belly to Belly / 3950 / 680 | [super-belly-to-belly](../../assets/animations/moves/turnbuckle/front-grapple/super-belly-to-belly.glb) | [super-belly-to-belly-target](../../assets/animations/moves/turnbuckle/front-grapple/super-belly-to-belly-target.glb) | elevated | 89/1/180/1/0/1/0x01 | 68/38/0.4/1/0/1/0x91 | `0x04502001` | **missing** | 48/49 |
| 15634/15635 | Stink Face / 4110 / 699 | [stink-face](../../assets/animations/moves/turnbuckle/front-grapple/stink-face.glb) | [stink-face-target](../../assets/animations/moves/turnbuckle/front-grapple/stink-face-target.glb) | mat | 149/0/0/0/0/1/0xC0 | 149/0/0/0/0/1/0x00 | `0x00E0240D` | hypothesis [0,0,0.7] / 180° | hold 72/73 |
| 15636/15637 | Unnamed N22212-A / 4111 / 700 | [stink-face-part-2](../../assets/animations/moves/turnbuckle/front-grapple/stink-face-part-2.glb) | [stink-face-part-2-target](../../assets/animations/moves/turnbuckle/front-grapple/stink-face-part-2-target.glb) | continuation | 25/0/0/0/0/0/0xC0 | 25/0/0/0/0/0/0x00 | `0x00E0240C` | **missing** | loop (clip codes map to 48/48) |
| 15656/15657 | Tornado DDT / 4000 / 685 | [tornado-ddt](../../assets/animations/moves/turnbuckle/front-grapple/tornado-ddt.glb) | [tornado-ddt-target](../../assets/animations/moves/turnbuckle/front-grapple/tornado-ddt-target.glb) | mat | 159/2/180/0/0/1/0x00 | 150/38/0/0/0/1/0xC0 | `0x00402001` | hypothesis [0,0,0.7] / 180° | 48/49 |
| 15658/15659 | 3/4 Turn Neck Breaker / 4170 / 706 | [3-4-turn-neck-breaker-turnbuckle-front-special](../../assets/animations/moves/turnbuckle/front-grapple/3-4-turn-neck-breaker-turnbuckle-front-special.glb) | [3-4-turn-neck-breaker-turnbuckle-front-special-target](../../assets/animations/moves/turnbuckle/front-grapple/3-4-turn-neck-breaker-turnbuckle-front-special-target.glb) | mat | 125/1/-90/1/0/1/0x01 | 117/38/-179.6/1/0/1/0xC1 | `0x00402001` | hypothesis [0,0,0.7] / 180° | 48/49 |
| 15676/15677 | Super Hurricane Rana / 4140 / 703 | [super-hurricane-rana](../../assets/animations/moves/turnbuckle/front-grapple/super-hurricane-rana.glb) | [super-hurricane-rana-target](../../assets/animations/moves/turnbuckle/front-grapple/super-hurricane-rana-target.glb) | mat | 171/2/170.2/0/0/1/0xC0 | 181/38/90.4/0/0/1/0x00 | `0x00402001` | hypothesis [0,0,0.7] / 180° | 48/49 |
| 15678/15679 | Super Powerbomb / 4150 / 704 | [super-powerbomb](../../assets/animations/moves/turnbuckle/front-grapple/super-powerbomb.glb) | [super-powerbomb-target](../../assets/animations/moves/turnbuckle/front-grapple/super-powerbomb-target.glb) | elevated | 96/47/180/0/0/1/0x00 | 96/46/-179.6/0/0/1/0x90 | `0x04502001` | **missing** | 48/49 |
| 15686/15687 | Dragon Rana / 4050 / 691 | [dragon-rana](../../assets/animations/moves/turnbuckle/front-grapple/dragon-rana.glb) | [dragon-rana-target](../../assets/animations/moves/turnbuckle/front-grapple/dragon-rana-target.glb) | mat | 139/0/0/0/0/1/0xC0 | 139/0/0/0/0/1/0x00 | `0x04402301` | hypothesis [0,0,0.7] / 180° | pin 68/69 |
| 15688/15689 | Unnamed N22442-A / 4051 / 692 | [dragon-rana-part-2](../../assets/animations/moves/turnbuckle/front-grapple/dragon-rana-part-2.glb) | [dragon-rana-part-2-target](../../assets/animations/moves/turnbuckle/front-grapple/dragon-rana-part-2-target.glb) | continuation | 23/0/0/0/0/0/0xC0 | 23/0/0/0/0/0/0x00 | `0x00002300` | **missing** | loop (clip codes map to 48/48) |
| 15698/15699 | Super Back Drop / 4190 / 709 | [super-back-drop-turnbuckle-back](../../assets/animations/moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back.glb) | [super-back-drop-turnbuckle-back-target](../../assets/animations/moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back-target.glb) | elevated | 123/2/-119.9/1/0/1/0x61 | 97/39/-19.7/1/0/1/0x01 | `0x04102001` | **missing** | 48/49 |
| 15700/15701 | rev 1/1 only / 4182 / 708 | [super-back-drop-turnbuckle-back-reversal](../../assets/animations/moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back-reversal.glb) | [super-back-drop-turnbuckle-back-reversal-target](../../assets/animations/moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back-reversal-target.glb) | mat | 27/6/-0.4/1/0/0/0x01 | 27/6/-0.4/1/0/0/0x01 | `0x00002000` | hypothesis [0.01,0,-0.43] / -1° | link 85 |
| 15702/15703 | Reverse Frankensteiner / 4200 / 711 | [reverse-frankensteiner](../../assets/animations/moves/turnbuckle/back-grapple/reverse-frankensteiner.glb) | [reverse-frankensteiner-target](../../assets/animations/moves/turnbuckle/back-grapple/reverse-frankensteiner-target.glb) | elevated | 130/1/0/1/0/1/0x61 | 130/38/0/1/0/1/0x01 | `0x04102001` | **missing** | 48/49 |
| 15704/15705 | rev 1/1 only / 4192 / 710 | [reverse-frankensteiner-reversal](../../assets/animations/moves/turnbuckle/back-grapple/reverse-frankensteiner-reversal.glb) | [reverse-frankensteiner-reversal-target](../../assets/animations/moves/turnbuckle/back-grapple/reverse-frankensteiner-reversal-target.glb) | elevated swap | 52/9/-0.7/4/0/0/0x04 | 52/20/-19.7/1/0/0/0x01 | `0x00002000` | **missing** | 48/49 |
| 15706/15707 | Forearm Smash / 4180 / 707 | [forearm-smash-turnbuckle-back](../../assets/animations/moves/turnbuckle/back-grapple/forearm-smash-turnbuckle-back.glb) | [forearm-smash-turnbuckle-back-target](../../assets/animations/moves/turnbuckle/back-grapple/forearm-smash-turnbuckle-back-target.glb) | mat | 53/1/-45/1/0/1/0x61 | 70/28/30.2/1/0/1/0x01 | `0x00002001` | hypothesis [0,0,0.38] / 0° | 48/49 |
| 15718/15719 | Super German Suplex / 4210 / 712 | [super-german-suplex](../../assets/animations/moves/turnbuckle/back-grapple/super-german-suplex.glb) | [super-german-suplex-target](../../assets/animations/moves/turnbuckle/back-grapple/super-german-suplex-target.glb) | elevated | 149/9/-0.7/4/0/1/0x64 | 117/38/-74.9/1/0/1/0x01 | `0x04102001` | **missing** | 48/49 |

The sentinel has no joined move timing or GLB identity for either file. Flags are the raw record flags and never make these assignments playable.

| Sentinel master | Record | Flags | Assignments |
| --- | --- | --- | --- |
| 3882 | 665 | `0x00402300` | 1 |
| 3892 | 671 | `0x00402300` | 7 |
| 3894 | 672 | `0x00402000` | 7 |
| 3896 | 673 | `0x00402000` | 7 |
| 3942 | 665 | `0x00402300` | 3 |
| 3952 | 665 | `0x00402300` | 1 |
| 3962 | 665 | `0x00402300` | 2 |
| 3982 | 665 | `0x00402300` | 12 |

## Appendix C. Style selection and continuations

Style columns show `derived slot / actor file`. The receiver file and the selected record’s own ending are in Appendix B. The raw offsets are the six CSV values read from the chosen base record. Blank style columns mean no live swap (including Special!). Separate rows share a base only when their selected result differs.

| Base | Actor file / record | Raw offsets | Raw / effective t9 | Style 0 | Style 1 | Style 2 | Style 3 | Style 4 | Style 5 | Owners |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 108 | 15532 / 642 | 2/2/0/0/1/0 | 1 / 1 | 111 / 15462 | 111 / 15462 | 109 / 15468 | 109 / 15468 | 110 / 15460 | 109 / 15468 | undertaker, big-boss-man, bull-buchanan, chyna, faarooq |
| 108 | 15572 / 654 | 2/2/0/0/1/0 | 0 / 1 | 111 / 15462 | 111 / 15462 | 109 / 15468 | 109 / 15468 | 110 / 15460 | 109 / 15468 | the-rock, steve-austin, kane, aki-man, al-snow, albert, andre-the-giant, bradshaw, british-bulldog, buh-buh-ray-dudley, cactus-jack, chris-benoit, chris-jericho, christian, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios |
| 113 | 15466 / 643 | 2/2/0/0/1/0 | 1 / 1 | 116 / 15462 | 116 / 15462 | 114 / 15468 | 114 / 15468 | 115 / 15460 | 114 / 15468 | cactus-jack |
| 113 | 15508 / 637 | 2/2/0/0/1/0 | 1 / 1 | 116 / 15462 | 116 / 15462 | 114 / 15468 | 114 / 15468 | 115 / 15460 | 114 / 15468 | chris-jericho |
| 113 | 15520 / 660 | 2/2/0/0/1/0 | 1 / 1 | 116 / 15462 | 116 / 15462 | 114 / 15468 | 114 / 15468 | 115 / 15460 | 114 / 15468 | steve-austin, aki-man, albert, big-boss-man, british-bulldog, buh-buh-ray-dudley, bull-buchanan, chris-benoit, chyna, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios |
| 113 | 15530 / 647 | 2/2/0/0/1/0 | 1 / 1 | 116 / 15462 | 116 / 15462 | 114 / 15468 | 114 / 15468 | 115 / 15460 | 114 / 15468 | christian |
| 113 | 15532 / 642 | 2/2/0/0/1/0 | 1 / 1 | 116 / 15462 | 116 / 15462 | 114 / 15468 | 114 / 15468 | 115 / 15460 | 114 / 15468 | al-snow, crash |
| 113 | 15562 / 648 | 2/2/0/0/1/0 | 0 / 1 | 116 / 15462 | 116 / 15462 | 114 / 15468 | 114 / 15468 | 115 / 15460 | 114 / 15468 | the-rock, undertaker, kane, andre-the-giant, bradshaw |
| 113 | 15572 / 654 | 2/2/0/0/1/0 | 0 / 1 | 116 / 15462 | 116 / 15462 | 114 / 15468 | 114 / 15468 | 115 / 15460 | 114 / 15468 | faarooq |
| 118 | 15510 / 645 | 2/2/0/0/1/0 | 1 / 1 | 121 / 15462 | 121 / 15462 | 119 / 15468 | 119 / 15468 | 120 / 15460 | 119 / 15468 | the-rock, undertaker, kane, albert, andre-the-giant, bull-buchanan, crash |
| 118 | 15532 / 642 | 2/2/0/0/1/0 | 1 / 1 | 121 / 15462 | 121 / 15462 | 119 / 15468 | 119 / 15468 | 120 / 15460 | 119 / 15468 | cactus-jack |
| 118 | 15562 / 648 | 2/2/0/0/1/0 | 0 / 1 | 121 / 15462 | 121 / 15462 | 119 / 15468 | 119 / 15468 | 120 / 15460 | 119 / 15468 | steve-austin, aki-man, chyna |
| 118 | 15598 / 681 | 1/1/1/1/1/2 | 1 / 1 | 120 / 15602 | 120 / 15602 | 120 / 15602 | 120 / 15602 | 120 / 15602 | 121 / 15604 | buh-buh-ray-dudley, christian |
| 118 | 15600 / 683 | 1/1/1/1/1/2 | 1 / 1 | 120 / 15602 | 120 / 15602 | 120 / 15602 | 120 / 15602 | 120 / 15602 | 121 / 15604 | al-snow, big-boss-man, bradshaw, british-bulldog, chris-benoit, d-lo-brown, d-von-dudley, dean-malenko, faarooq |
| 118 | 15614 / 670 | 3/3/3/3/3/3 | 1 / 1 | 122 / 15616 | 122 / 15616 | 122 / 15616 | 122 / 15616 | 122 / 15616 | 122 / 15616 | chris-jericho, eddie-guerrero, edge, essa-rios |
| 123 | 15488 / 652 | 2/2/0/0/1/0 | 1 / 1 | 126 / 15462 | 126 / 15462 | 124 / 15468 | 124 / 15468 | 125 / 15460 | 124 / 15468 | albert, bradshaw |
| 123 | 15510 / 645 | 2/2/0/0/1/0 | 1 / 1 | 126 / 15462 | 126 / 15462 | 124 / 15468 | 124 / 15468 | 125 / 15460 | 124 / 15468 | cactus-jack |
| 123 | 15536 / 658 | 2/2/0/0/1/0 | 1 / 1 | 126 / 15462 | 126 / 15462 | 124 / 15468 | 124 / 15468 | 125 / 15460 | 124 / 15468 | andre-the-giant |
| 123 | 15558 / 678 | 2/2/0/0/1/0 | 1 / 1 | 126 / 15462 | 126 / 15462 | 124 / 15468 | 124 / 15468 | 125 / 15460 | 124 / 15468 | steve-austin, aki-man |
| 123 | 15560 / 687 | 2/2/0/0/1/0 | 1 / 1 | 126 / 15462 | 126 / 15462 | 124 / 15468 | 124 / 15468 | 125 / 15460 | 124 / 15468 | undertaker |
| 123 | 15562 / 648 | 2/2/0/0/1/0 | 0 / 1 | 126 / 15462 | 126 / 15462 | 124 / 15468 | 124 / 15468 | 125 / 15460 | 124 / 15468 | big-boss-man, bull-buchanan, faarooq |
| 123 | 15600 / 683 | 1/1/1/1/1/2 | 1 / 1 | 125 / 15602 | 125 / 15602 | 125 / 15602 | 125 / 15602 | 125 / 15602 | 126 / 15604 | the-rock, kane, chyna |
| 123 | 15614 / 670 | 3/3/3/3/3/3 | 1 / 1 | 127 / 15616 | 127 / 15616 | 127 / 15616 | 127 / 15616 | 127 / 15616 | 127 / 15616 | al-snow, crash, d-lo-brown |
| 123 | 15626 / 669 | 1/1/1/1/1/2 | 1 / 1 | 125 / 15602 | 125 / 15602 | 125 / 15602 | 125 / 15602 | 125 / 15602 | 126 / 15604 | dean-malenko |
| 123 | 15628 / 679 | 1/1/1/1/1/2 | 1 / 1 | 125 / 15602 | 125 / 15602 | 125 / 15602 | 125 / 15602 | 125 / 15602 | 126 / 15604 | british-bulldog, buh-buh-ray-dudley, d-von-dudley |
| 123 | 15632 / 680 | 1/1/1/1/1/2 | 1 / 1 | 125 / 15602 | 125 / 15602 | 125 / 15602 | 125 / 15602 | 125 / 15602 | 126 / 15604 | chris-benoit |
| 123 | 15656 / 685 | 2/2/0/0/1/0 | 1 / 1 | 126 / 15462 | 126 / 15462 | 124 / 15468 | 124 / 15468 | 125 / 15460 | 124 / 15468 | chris-jericho, christian, eddie-guerrero, edge, essa-rios |
| 128 | 15558 / 678 | 2/2/0/0/1/0 | 1 / — | — | — | — | — | — | — | steve-austin, aki-man |
| 128 | 15560 / 687 | 2/2/0/0/1/0 | 1 / — | — | — | — | — | — | — | undertaker |
| 128 | 15598 / 681 | 1/1/1/1/1/2 | 1 / — | — | — | — | — | — | — | kane, al-snow, bradshaw, d-von-dudley |
| 128 | 15600 / 683 | 1/1/1/1/1/2 | 1 / — | — | — | — | — | — | — | cactus-jack |
| 128 | 15614 / 670 | 3/3/3/3/3/3 | 1 / — | — | — | — | — | — | — | christian, chyna |
| 128 | 15620 / 675 | 3/3/3/3/3/3 | 1 / — | — | — | — | — | — | — | crash |
| 128 | 15622 / 693 | 2/2/0/0/1/0 | 1 / — | — | — | — | — | — | — | chris-jericho |
| 128 | 15628 / 679 | 1/1/1/1/1/2 | 1 / — | — | — | — | — | — | — | albert, big-boss-man, dean-malenko, faarooq |
| 128 | 15630 / 684 | 1/1/1/1/1/2 | 1 / — | — | — | — | — | — | — | the-rock, d-lo-brown, edge |
| 128 | 15632 / 680 | 1/1/1/1/1/2 | 1 / — | — | — | — | — | — | — | british-bulldog |
| 128 | 15634 / 699 | 2/2/0/0/1/0 | 1 / — | — | — | — | — | — | — | andre-the-giant |
| 128 | 15658 / 706 | 2/2/0/0/1/0 | 1 / — | — | — | — | — | — | — | buh-buh-ray-dudley, bull-buchanan |
| 128 | 15676 / 703 | 2/2/0/0/1/0 | 1 / — | — | — | — | — | — | — | eddie-guerrero |
| 128 | 15678 / 704 | 1/1/1/1/1/2 | 1 / — | — | — | — | — | — | — | chris-benoit |
| 128 | 15686 / 691 | 2/2/0/0/1/0 | 1 / — | — | — | — | — | — | — | essa-rios |
| 130 | 15706 / 707 | 0/0/0/0/0/0 | 1 / 1 | 131 / 15700 | 131 / 15700 | 131 / 15700 | 131 / 15700 | 131 / 15700 | 131 / 15700 | the-rock, steve-austin, undertaker, kane, aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq |
| 132 | 15706 / 707 | 0/0/0/0/0/0 | 1 / 1 | 133 / 15700 | 133 / 15700 | 133 / 15700 | 133 / 15700 | 133 / 15700 | 133 / 15700 | the-rock, steve-austin, undertaker, kane, aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq |
| 134 | 15698 / 709 | 0/0/0/0/0/0 | 1 / 1 | 135 / 15704 | 135 / 15704 | 135 / 15704 | 135 / 15704 | 135 / 15704 | 135 / 15704 | the-rock, steve-austin, undertaker, kane, aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq |
| 136 | 15698 / 709 | 0/0/0/0/0/0 | 1 / 1 | 137 / 15704 | 137 / 15704 | 137 / 15704 | 137 / 15704 | 137 / 15704 | 137 / 15704 | the-rock, steve-austin, undertaker, kane, aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-benoit, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, eddie-guerrero, edge, essa-rios, faarooq |
| 138 | 15698 / 709 | 0/0/0/0/0/0 | 1 / — | — | — | — | — | — | — | the-rock, steve-austin, undertaker, kane, aki-man, al-snow, albert, andre-the-giant, big-boss-man, bradshaw, british-bulldog, buh-buh-ray-dudley, bull-buchanan, cactus-jack, chris-jericho, christian, chyna, crash, d-lo-brown, d-von-dudley, dean-malenko, edge, faarooq |
| 138 | 15702 / 711 | 0/0/0/0/0/0 | 1 / — | — | — | — | — | — | — | eddie-guerrero |
| 138 | 15718 / 712 | 0/0/0/0/0/0 | 1 / — | — | — | — | — | — | — | chris-benoit, essa-rios |

All parent-to-continuation allocations, including unavailable parents. Active continuations use the ending’s owner moveset. Files and placement are in Appendix B.

| Profile | Parent | Ending | Allocated slot | Continuation master / record | Files |
| --- | --- | --- | --- | --- | --- |
| the-rock | 108 | hold 72/73 | 304 | 3821 / 655 | 15574/15575 |
| the-rock | 109 | pin 68/69 | 305 | 3823 / 165 | 13599/13600 |
| the-rock | 113 | hold 72/73 | 306 | 3791 / 649 | 15564/15565 |
| the-rock | 114 | pin 68/69 | 307 | 3793 / 165 | 13599/13600 |
| the-rock | 118 | hold 72/73 | 308 | 3771 / 646 | 15512/15513 |
| the-rock | 119 | pin 68/69 | 309 | 3773 / 165 | 13599/13600 |
| the-rock | 124 | unused sentinel | 310 | 3983 / 135 | 13609/13610 |
| steve-austin | 108 | hold 72/73 | 303 | 3821 / 655 | 15574/15575 |
| steve-austin | 109 | pin 68/69 | 304 | 3823 / 165 | 13599/13600 |
| steve-austin | 113 | hold 72/73 | 305 | 3851 / 661 | 15522/15523 |
| steve-austin | 114 | pin 68/69 | 306 | 3853 / 165 | 13599/13600 |
| steve-austin | 118 | hold 72/73 | 307 | 3791 / 649 | 15564/15565 |
| steve-austin | 119 | pin 68/69 | 308 | 3793 / 165 | 13599/13600 |
| steve-austin | 124 | pin 68/69 | 309 | 3933 / 165 | 13599/13600 |
| undertaker | 109 | pin 68/69 | 307 | 3753 / 165 | 13599/13600 |
| undertaker | 113 | hold 72/73 | 308 | 3791 / 649 | 15564/15565 |
| undertaker | 114 | pin 68/69 | 309 | 3793 / 165 | 13599/13600 |
| undertaker | 118 | hold 72/73 | 310 | 3771 / 646 | 15512/15513 |
| undertaker | 119 | pin 68/69 | 311 | 3773 / 165 | 13599/13600 |
| undertaker | 124 | pin 68/69 | 312 | 4023 / 165 | 13599/13600 |
| kane | 108 | hold 72/73 | 315 | 3821 / 655 | 15574/15575 |
| kane | 109 | pin 68/69 | 316 | 3823 / 165 | 13599/13600 |
| kane | 113 | hold 72/73 | 317 | 3791 / 649 | 15564/15565 |
| kane | 114 | pin 68/69 | 318 | 3793 / 165 | 13599/13600 |
| kane | 118 | hold 72/73 | 319 | 3771 / 646 | 15512/15513 |
| kane | 119 | pin 68/69 | 320 | 3773 / 165 | 13599/13600 |
| kane | 124 | unused sentinel | 321 | 3983 / 135 | 13609/13610 |
| aki-man | 108 | hold 72/73 | 303 | 3821 / 655 | 15574/15575 |
| aki-man | 109 | pin 68/69 | 304 | 3823 / 165 | 13599/13600 |
| aki-man | 113 | hold 72/73 | 305 | 3851 / 661 | 15522/15523 |
| aki-man | 114 | pin 68/69 | 306 | 3853 / 165 | 13599/13600 |
| aki-man | 118 | hold 72/73 | 307 | 3791 / 649 | 15564/15565 |
| aki-man | 119 | pin 68/69 | 308 | 3793 / 165 | 13599/13600 |
| aki-man | 124 | pin 68/69 | 309 | 3933 / 165 | 13599/13600 |
| al-snow | 108 | hold 72/73 | 305 | 3821 / 655 | 15574/15575 |
| al-snow | 109 | pin 68/69 | 306 | 3823 / 165 | 13599/13600 |
| al-snow | 114 | pin 68/69 | 307 | 3753 / 165 | 13599/13600 |
| al-snow | 119 | unused sentinel | 308 | 3983 / 135 | 13609/13610 |
| al-snow | 124 | unused sentinel | 309 | 3893 / 135 | 13609/13610 |
| albert | 108 | hold 72/73 | 300 | 3821 / 655 | 15574/15575 |
| albert | 109 | pin 68/69 | 301 | 3823 / 165 | 13599/13600 |
| albert | 113 | hold 72/73 | 302 | 3851 / 661 | 15522/15523 |
| albert | 114 | pin 68/69 | 303 | 3853 / 165 | 13599/13600 |
| albert | 118 | hold 72/73 | 304 | 3771 / 646 | 15512/15513 |
| albert | 119 | pin 68/69 | 305 | 3773 / 165 | 13599/13600 |
| albert | 123 | hold 72/73 | 306 | 3811 / 653 | 15490/15491 |
| albert | 124 | pin 68/69 | 307 | 3813 / 165 | 13599/13600 |
| andre-the-giant | 108 | hold 72/73 | 306 | 3821 / 655 | 15574/15575 |
| andre-the-giant | 109 | pin 68/69 | 307 | 3823 / 165 | 13599/13600 |
| andre-the-giant | 113 | hold 72/73 | 308 | 3791 / 649 | 15564/15565 |
| andre-the-giant | 114 | pin 68/69 | 309 | 3793 / 165 | 13599/13600 |
| andre-the-giant | 118 | hold 72/73 | 310 | 3771 / 646 | 15512/15513 |
| andre-the-giant | 119 | pin 68/69 | 311 | 3773 / 165 | 13599/13600 |
| andre-the-giant | 123 | hold 72/73 | 312 | 3841 / 659 | 15538/15539 |
| andre-the-giant | 124 | pin 68/69 | 313 | 3843 / 165 | 13599/13600 |
| andre-the-giant | 128 | hold 72/73 | 314 | 4111 / 700 | 15636/15637 |
| big-boss-man | 109 | pin 68/69 | 306 | 3753 / 165 | 13599/13600 |
| big-boss-man | 113 | hold 72/73 | 307 | 3851 / 661 | 15522/15523 |
| big-boss-man | 114 | pin 68/69 | 308 | 3853 / 165 | 13599/13600 |
| big-boss-man | 119 | unused sentinel | 309 | 3983 / 135 | 13609/13610 |
| big-boss-man | 123 | hold 72/73 | 310 | 3791 / 649 | 15564/15565 |
| big-boss-man | 124 | pin 68/69 | 311 | 3793 / 165 | 13599/13600 |
| bradshaw | 108 | hold 72/73 | 302 | 3821 / 655 | 15574/15575 |
| bradshaw | 109 | pin 68/69 | 303 | 3823 / 165 | 13599/13600 |
| bradshaw | 113 | hold 72/73 | 304 | 3791 / 649 | 15564/15565 |
| bradshaw | 114 | pin 68/69 | 305 | 3793 / 165 | 13599/13600 |
| bradshaw | 119 | unused sentinel | 306 | 3983 / 135 | 13609/13610 |
| bradshaw | 123 | hold 72/73 | 307 | 3811 / 653 | 15490/15491 |
| bradshaw | 124 | pin 68/69 | 308 | 3813 / 165 | 13599/13600 |
| british-bulldog | 108 | hold 72/73 | 307 | 3821 / 655 | 15574/15575 |
| british-bulldog | 109 | pin 68/69 | 308 | 3823 / 165 | 13599/13600 |
| british-bulldog | 113 | hold 72/73 | 309 | 3851 / 661 | 15522/15523 |
| british-bulldog | 114 | pin 68/69 | 310 | 3853 / 165 | 13599/13600 |
| british-bulldog | 119 | unused sentinel | 311 | 3983 / 135 | 13609/13610 |
| british-bulldog | 124 | unused sentinel | 312 | 3943 / 135 | 13609/13610 |
| buh-buh-ray-dudley | 108 | hold 72/73 | 306 | 3821 / 655 | 15574/15575 |
| buh-buh-ray-dudley | 109 | pin 68/69 | 307 | 3823 / 165 | 13599/13600 |
| buh-buh-ray-dudley | 113 | hold 72/73 | 308 | 3851 / 661 | 15522/15523 |
| buh-buh-ray-dudley | 114 | pin 68/69 | 309 | 3853 / 165 | 13599/13600 |
| buh-buh-ray-dudley | 119 | unused sentinel | 310 | 3963 / 135 | 13609/13610 |
| buh-buh-ray-dudley | 124 | unused sentinel | 311 | 3943 / 135 | 13609/13610 |
| bull-buchanan | 109 | pin 68/69 | 307 | 3753 / 165 | 13599/13600 |
| bull-buchanan | 113 | hold 72/73 | 308 | 3851 / 661 | 15522/15523 |
| bull-buchanan | 114 | pin 68/69 | 309 | 3853 / 165 | 13599/13600 |
| bull-buchanan | 118 | hold 72/73 | 310 | 3771 / 646 | 15512/15513 |
| bull-buchanan | 119 | pin 68/69 | 311 | 3773 / 165 | 13599/13600 |
| bull-buchanan | 123 | hold 72/73 | 312 | 3791 / 649 | 15564/15565 |
| bull-buchanan | 124 | pin 68/69 | 313 | 3793 / 165 | 13599/13600 |
| cactus-jack | 108 | hold 72/73 | 305 | 3821 / 655 | 15574/15575 |
| cactus-jack | 109 | pin 68/69 | 306 | 3823 / 165 | 13599/13600 |
| cactus-jack | 113 | hold 72/73 | 307 | 3761 / 644 | 15470/15471 |
| cactus-jack | 114 | pin 68/69 | 308 | 3763 / 165 | 13599/13600 |
| cactus-jack | 119 | pin 68/69 | 309 | 3753 / 165 | 13599/13600 |
| cactus-jack | 123 | hold 72/73 | 310 | 3771 / 646 | 15512/15513 |
| cactus-jack | 124 | pin 68/69 | 311 | 3773 / 165 | 13599/13600 |
| chris-benoit | 108 | hold 72/73 | 314 | 3821 / 655 | 15574/15575 |
| chris-benoit | 109 | pin 68/69 | 315 | 3823 / 165 | 13599/13600 |
| chris-benoit | 113 | hold 72/73 | 316 | 3851 / 661 | 15522/15523 |
| chris-benoit | 114 | pin 68/69 | 317 | 3853 / 165 | 13599/13600 |
| chris-benoit | 119 | unused sentinel | 318 | 3983 / 135 | 13609/13610 |
| chris-benoit | 124 | unused sentinel | 319 | 3953 / 135 | 13609/13610 |
| chris-jericho | 108 | hold 72/73 | 302 | 3821 / 655 | 15574/15575 |
| chris-jericho | 109 | pin 68/69 | 303 | 3823 / 165 | 13599/13600 |
| chris-jericho | 114 | pin 68/69 | 304 | 3743 / 165 | 13599/13600 |
| chris-jericho | 119 | unused sentinel | 305 | 3893 / 135 | 13609/13610 |
| chris-jericho | 124 | pin 68/69 | 306 | 4003 / 165 | 13599/13600 |
| christian | 108 | hold 72/73 | 304 | 3821 / 655 | 15574/15575 |
| christian | 109 | pin 68/69 | 305 | 3823 / 165 | 13599/13600 |
| christian | 114 | pin 68/69 | 306 | 3783 / 165 | 13599/13600 |
| christian | 119 | unused sentinel | 307 | 3963 / 135 | 13609/13610 |
| christian | 124 | pin 68/69 | 308 | 4003 / 165 | 13599/13600 |
| chyna | 109 | pin 68/69 | 311 | 3753 / 165 | 13599/13600 |
| chyna | 113 | hold 72/73 | 312 | 3851 / 661 | 15522/15523 |
| chyna | 114 | pin 68/69 | 313 | 3853 / 165 | 13599/13600 |
| chyna | 118 | hold 72/73 | 314 | 3791 / 649 | 15564/15565 |
| chyna | 119 | pin 68/69 | 315 | 3793 / 165 | 13599/13600 |
| chyna | 124 | unused sentinel | 316 | 3983 / 135 | 13609/13610 |
| crash | 108 | hold 72/73 | 304 | 3821 / 655 | 15574/15575 |
| crash | 109 | pin 68/69 | 305 | 3823 / 165 | 13599/13600 |
| crash | 114 | pin 68/69 | 306 | 3753 / 165 | 13599/13600 |
| crash | 118 | hold 72/73 | 307 | 3771 / 646 | 15512/15513 |
| crash | 119 | pin 68/69 | 308 | 3773 / 165 | 13599/13600 |
| crash | 124 | unused sentinel | 309 | 3893 / 135 | 13609/13610 |
| d-lo-brown | 108 | hold 72/73 | 312 | 3821 / 655 | 15574/15575 |
| d-lo-brown | 109 | pin 68/69 | 313 | 3823 / 165 | 13599/13600 |
| d-lo-brown | 113 | hold 72/73 | 314 | 3851 / 661 | 15522/15523 |
| d-lo-brown | 114 | pin 68/69 | 315 | 3853 / 165 | 13599/13600 |
| d-lo-brown | 119 | unused sentinel | 316 | 3983 / 135 | 13609/13610 |
| d-lo-brown | 124 | unused sentinel | 317 | 3893 / 135 | 13609/13610 |
| d-von-dudley | 108 | hold 72/73 | 304 | 3821 / 655 | 15574/15575 |
| d-von-dudley | 109 | pin 68/69 | 305 | 3823 / 165 | 13599/13600 |
| d-von-dudley | 113 | hold 72/73 | 306 | 3851 / 661 | 15522/15523 |
| d-von-dudley | 114 | pin 68/69 | 307 | 3853 / 165 | 13599/13600 |
| d-von-dudley | 119 | unused sentinel | 308 | 3983 / 135 | 13609/13610 |
| d-von-dudley | 124 | unused sentinel | 309 | 3943 / 135 | 13609/13610 |
| dean-malenko | 108 | hold 72/73 | 308 | 3821 / 655 | 15574/15575 |
| dean-malenko | 109 | pin 68/69 | 309 | 3823 / 165 | 13599/13600 |
| dean-malenko | 113 | hold 72/73 | 310 | 3851 / 661 | 15522/15523 |
| dean-malenko | 114 | pin 68/69 | 311 | 3853 / 165 | 13599/13600 |
| dean-malenko | 119 | unused sentinel | 312 | 3983 / 135 | 13609/13610 |
| dean-malenko | 124 | unused sentinel | 313 | 3883 / 135 | 13609/13610 |
| eddie-guerrero | 108 | hold 72/73 | 306 | 3821 / 655 | 15574/15575 |
| eddie-guerrero | 109 | pin 68/69 | 307 | 3823 / 165 | 13599/13600 |
| eddie-guerrero | 113 | hold 72/73 | 308 | 3851 / 661 | 15522/15523 |
| eddie-guerrero | 114 | pin 68/69 | 309 | 3853 / 165 | 13599/13600 |
| eddie-guerrero | 119 | unused sentinel | 310 | 3893 / 135 | 13609/13610 |
| eddie-guerrero | 124 | pin 68/69 | 311 | 4003 / 165 | 13599/13600 |
| edge | 108 | hold 72/73 | 303 | 3821 / 655 | 15574/15575 |
| edge | 109 | pin 68/69 | 304 | 3823 / 165 | 13599/13600 |
| edge | 113 | hold 72/73 | 305 | 3851 / 661 | 15522/15523 |
| edge | 114 | pin 68/69 | 306 | 3853 / 165 | 13599/13600 |
| edge | 119 | unused sentinel | 307 | 3893 / 135 | 13609/13610 |
| edge | 124 | pin 68/69 | 308 | 4003 / 165 | 13599/13600 |
| essa-rios | 108 | hold 72/73 | 305 | 3821 / 655 | 15574/15575 |
| essa-rios | 109 | pin 68/69 | 306 | 3823 / 165 | 13599/13600 |
| essa-rios | 113 | hold 72/73 | 307 | 3851 / 661 | 15522/15523 |
| essa-rios | 114 | pin 68/69 | 308 | 3853 / 165 | 13599/13600 |
| essa-rios | 119 | unused sentinel | 309 | 3893 / 135 | 13609/13610 |
| essa-rios | 124 | pin 68/69 | 310 | 4003 / 165 | 13599/13600 |
| essa-rios | 128 | pin 68/69 | 311 | 4051 / 692 | 15688/15689 |
| faarooq | 109 | pin 68/69 | 306 | 3753 / 165 | 13599/13600 |
| faarooq | 113 | hold 72/73 | 307 | 3821 / 655 | 15574/15575 |
| faarooq | 114 | pin 68/69 | 308 | 3823 / 165 | 13599/13600 |
| faarooq | 119 | unused sentinel | 309 | 3983 / 135 | 13609/13610 |
| faarooq | 123 | hold 72/73 | 310 | 3791 / 649 | 15564/15565 |
| faarooq | 124 | pin 68/69 | 311 | 3793 / 165 | 13599/13600 |
