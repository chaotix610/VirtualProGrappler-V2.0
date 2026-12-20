# Package J contract and resource audit

Baseline `c4f69366` · M9 Increment 3 · The Rock, Steve Austin, Undertaker and Kane

The sandbox has **32 apron assignments to inspect, 25 assigned pairs and seven empty slots**. All 25 assigned pairs have numeric identities, existing GLBs and move timing. **All 25 lack receiver placement**, across nine distinct receiver files. Each pair resolves to a release. The audit also finds two carry-flagged assignments, both on Undertaker's Rope Drop Clothesline. Production combat remains gated pending the Blender packet and user approval. [Handoff](../HANDOFF.md) · [Implementation plan](../IMPLEMENTATION-PLAN.md#follow-up-backlog-post-aj-skinned-renderer-mp--match-dev-tool)

## 1. Roster inventory

Cells in the roster table are exact `actorFile/receiverFile` pairs. An empty slot has no assignment in the resolved moveset. The two reversal rows list the **defender's** assignment, read from the column of the wrestler who won the reversal roll. [Resolved movesets](../../data/reference/no-mercy/nm-resolved-movesets.csv) · [Reversals §3.1 and §4.2](REVERSALS.md#31-the-attacker-picks-a-move-confirmed)

| Slot | Context and pick | The Rock | Steve Austin | Undertaker | Kane |
|---:|---|---|---|---|---|
| 145 | Defender on apron, weak A/B | 16827/16828 | 16827/16828 | 16827/16828 | 16827/16828 |
| 146 | Defender on apron, strong A/B | 16825/16826 | 16825/16826 | 16825/16826 | 16825/16826 |
| 147 | Defender on apron, Special! | Empty | Empty | Empty | Empty |
| 148 | Reversal of 145/146, apron defender becomes actor | 16831/16832 | 16831/16832 | 16833/16834 | 16833/16834 |
| 149 | Attacker on apron, weak A/B | 16841/16842 | 16839/16840 | 16839/16840 | 16839/16840 |
| 150 | Attacker on apron, strong A/B | 16839/16840 | 16837/16838 | 16837/16838 | 16837/16838 |
| 151 | Attacker on apron, Special! | Empty | Empty | 16853/16854 | Empty |
| 152 | Reversal of 149/150, ring defender becomes actor | 16859/16860 | 16859/16860 | 16859/16860 | 16859/16860 |

### Catalog identities and timing

Each clip ID links to its exact repository GLB. Timing tuples are `length, endCode, endTurn°, t0, t16` in actor/receiver order. Length uses gameplay half-frames. `endTurn` follows the engine yaw convention. `t0` is the location low nibble and `t16=0` is an unmarked frame. Placement is the catalog receiver placement status. [Move timing](../../data/reference/no-mercy/nm-move-timing.csv) · [File map](../../data/animations/animation-file-map.json) · [Animation catalog](../../data/animations/animations.json) · [Timing adapter](../../src/data/combat/timing.ts)

| Files | Master / record | Actor clip ID and GLB | Receiver clip ID and GLB | Actor timing | Receiver timing | Placement | Ending |
|---|---|---|---|---|---|---|---|
| 16825/16826 | 4290 / 720 | [suplex-to-inside-grapple-to-apron](../../assets/animations/moves/ringside/grapple-to-apron/suplex-to-inside-grapple-to-apron.glb) | [suplex-to-inside-grapple-to-apron-target](../../assets/animations/moves/ringside/grapple-to-apron/suplex-to-inside-grapple-to-apron-target.glb) | 74, 20, 0, 1, 0 | 83, 28, 0, 1, 0 | none | Release 48/49 |
| 16827/16828 | 4280 / 719 | [club-to-chest](../../assets/animations/moves/ringside/grapple-to-apron/club-to-chest.glb) | [club-to-chest-target](../../assets/animations/moves/ringside/grapple-to-apron/club-to-chest-target.glb) | 81, 1, 0, 1, 55 | 91, 21, +90, 2, 55 | none | Release 48/49 |
| 16831/16832 | 4310 / 722 | [suplex-reverse](../../assets/animations/moves/apron/grapple-from-apron/suplex-reverse.glb) | [suplex-reverse-target](../../assets/animations/moves/apron/grapple-from-apron/suplex-reverse-target.glb) | 74, 1, +180, 1, 60 | 70, 3, +0.4, 1, 60 | none | Release 48/51 |
| 16833/16834 | 4320 / 723 | [suplex-reverse-to-outside](../../assets/animations/moves/apron/grapple-from-apron/suplex-reverse-to-outside.glb) | [suplex-reverse-to-outside-target](../../assets/animations/moves/apron/grapple-from-apron/suplex-reverse-to-outside-target.glb) | 135, 1, +1.4, 3, 84 | 113, 28, 0, 2, 84 | none | Release 48/49 |
| 16837/16838 | 4350 / 726 | [guillotine-drop](../../assets/animations/moves/apron/grapple-from-apron/guillotine-drop.glb) | [guillotine-drop-target](../../assets/animations/moves/apron/grapple-from-apron/guillotine-drop-target.glb) | 49, 1, −139.9, 2, 0 | 61, 42, +27.8, 1, 0 | none | Release 48/49 |
| 16839/16840 | 4340 / 725 | [guillotine-apron-strong-grapple](../../assets/animations/moves/apron/grapple-from-apron/guillotine-apron-strong-grapple.glb) | [guillotine-apron-strong-grapple-target](../../assets/animations/moves/apron/grapple-from-apron/guillotine-apron-strong-grapple-target.glb) | 50, 1, 0, 2, 0 | 52, 42, −0.4, 0, 0 | none | Release 48/49 |
| 16841/16842 | 4330 / 724 | [arm-breaker-apron-strong-grapple](../../assets/animations/moves/apron/grapple-from-apron/arm-breaker-apron-strong-grapple.glb) | [arm-breaker-apron-strong-grapple-target](../../assets/animations/moves/apron/grapple-from-apron/arm-breaker-apron-strong-grapple-target.glb) | 89, 1, 0, 3, 69 | 89, 20, 0, 1, 69 | none | Release 48/49 |
| 16853/16854 | 4390 / 731 | [chokeslam-to-outside](../../assets/animations/moves/apron/grapple-from-apron/chokeslam-to-outside.glb) | [chokeslam-to-outside-target](../../assets/animations/moves/apron/grapple-from-apron/chokeslam-to-outside-target.glb) | 105, 1, +180, 2, 72 | 108, 38, −89.6, 2, 72 | none | Release 48/49 |
| 16859/16860 | 4420 / 734 | [suplex-reversal-to-inside](../../assets/animations/moves/ringside/grapple-to-apron/suplex-reversal-to-inside.glb) | [suplex-reversal-to-inside-target](../../assets/animations/moves/ringside/grapple-to-apron/suplex-reversal-to-inside-target.glb) | 124, 20, 0, 1, 0 | 133, 28, 0, 1, 0 | none | Release 48/49 |

The `20` actor end codes on `16825` and `16859` set lying posture during completion. Their records still resolve the actor to `48` under the current default return policy. The `16832` receiver is doubled over (`3 → 51`). The other eight unique receiver clips end in `49`. There are **zero** apron links, pins, holds, linked strikes, counter endings, return-to-lock-up endings or allocated continuations. The only apron resource gap is placement. [Ending rules](../../src/game/combat/moveEndings.ts) · [End posture and state](../../src/game/combat/reactionRules.ts)

### Location counts

Counts are across roster assignments and use the starting surfaces **after** roles are swapped for immediate reversals. `0` preserves surface, `1` selects ring, `2` floor and `3` apron. Across the 50 clip uses there are **46 nonzero t0 codes**, **25 actual changes** across **24 assigned rows**, and **20 nonzero t16 markers** across **10 rows**. The latter are on five distinct file pairs. Rock's slot `149` changes neither member's surface. [Location codes](../../src/game/combat/location.ts) · [Deterministic audit tests](../../tests/combat/packageJAudit.test.ts)

| Playback role | Apron → ring | Apron → floor | Ring → floor | Unchanged |
|---|---:|---:|---:|---:|
| Actor | 2 | 8 | 0 | 15 |
| Receiver | 8 | 4 | 3 | 10 |

### Carry flag inventory

`record.flags & 0x1800` finds two slot assignments across the four resolved movesets, including allocations above `291`. Both have mask `0x0800` (`to_the_ropes`). There are zero assignments with `0x1000` and zero carry-flagged apron rows. Both carry records also have `stops_when_the_one_carried_arrives`. [Master moves](../../data/reference/no-mercy/nm-master-moves.csv) · [Move records](../../data/reference/no-mercy/nm-move-data.csv)

| Profile and slot | Master / record / full flags | Files | Actor clip ID and GLB | Receiver clip ID and GLB | Timing for both halves | Receiver placement | Ending / reachability |
|---|---|---|---|---|---|---|---|
| Undertaker 35, Rope Drop Clothesline | 960 / 188 / `0x00C40805` | 13475/13476 | [rope-drop-clothesline](../../assets/animations/moves/grappling/front-grapple/rope-drop-clothesline.glb) | [rope-drop-clothesline-target](../../assets/animations/moves/grappling/front-grapple/rope-drop-clothesline-target.glb) | 48, 0, 0, 0, 0 | likely | Ordinary data ending 48/48. The carry hook intercepts before this ending. Allocates 297. |
| Undertaker 297, part 2 (`N04552-A`) | 961 / 189 / `0x00C42804` | 13477/13478 | [rope-drop-clothesline-part-2](../../assets/animations/moves/grappling/front-grapple/rope-drop-clothesline-part-2.glb) | [rope-drop-clothesline-part-2-target](../../assets/animations/moves/grappling/front-grapple/rope-drop-clothesline-part-2-target.glb) | 30, 0, 0, 0, 0 | inferred from category (front grapple) | Continuation of 35. Handoff and exit need a carry contract. |

`grappleResources.ts` follows normal ending links and hold/pin continuations when present. It also records carry allocations. It reports a `continuation rule` gap for slot 35 because its ordinary ending leaves slot 297 unused. Both carry pairs have identities, timing and receiver placement. [Audit adapter](../../src/data/combat/grappleResources.ts) · [Carry hook](../../src/ui/combat/strikePreview.ts)

## 2. Apron lock-up entry, pick and exit

### Contact and setup

- **There are two contact gates and a separate setup gate.** `grabContacts()` rejects the apron grabber via `!(body.loc.bits & (LOCATION.RING | LOCATION.FLOOR))`. Its non-floor target mask then accepts only ring targets, excluding the apron defender for a ring grabber. The existing hold bits are computed from each member's actual surface. The preview's `lockup` and `release` callbacks both require `inRingHold()`. `Grapples.request()` already accepts an unengaged state-1 wrestler, and apron standing already invokes ordinary standing actions after context-specific apron actions. [Contact and position rules](../../src/game/combat/frontLockup.ts) · [Grab request](../../src/game/combat/grapples.ts) · [Preview wiring](../../src/ui/combat/strikePreview.ts)
- **Proposed entry rule.** Admit exactly one ring member and one apron member for this new route. Take the apron side from its base track, require the ring member and the crossing of the hand-to-target segment to lie on the same reachable rope side, and retain animated reach, facing, target availability and one-contact ownership. Reject across-corner reach and apron↔apron contact. Set precisely one of `defenderOnApron` (ring attacker) and `attackerOnApron` (apron attacker). Reserve the existing floor contact path and its priority ahead of ordinary lock-ups. In particular, a floor actor grabbing a standing apron target continues to use slot `154` / `156/157`. [Grab window and contact rules](HFSM-BLUEPRINT.md#52-grab--lock-up-confirmed) · [Ringside routing](../../src/game/combat/positionPairs.ts)
- **Exceptional contact needs its own surface policy.** The simultaneous-grab response already exchanges the two apron bits when roles swap. The ordinary `107 → 108/109` response is front-only and uses ring clamping. Require same-ring eligibility for that playback until a cross-rope counter is approved. Preserve priority for the existing `Turnbuckle.apron()` floor-target dive/strike and apron taunt actions. [Grab response](../../src/game/combat/reversals.ts) · [Apron actions](../../src/game/combat/turnbuckle.ts)
- **Anchor the pair across the rope plane.** Proposed setup uses the approved pair's translation and yaw, a shared side basis, the apron base at radial `265`, and the ring member inside the `230` rope plane at the corresponding tangential coordinate. Adjust the origin in the direction consistent with the actor/receiver roles. The nominal apron-to-rope distance is `35` units before a ring clearance or placement is applied. Keep both at `y=90` and interpolate from both contact transforms for six member updates. `frontLockupPosition()` and its both-members-inside `clampLockupTravel()` are unsuitable for a mixed-surface pair. Use one anchored setup for each direction once Blender confirms the loop, contact and placement. [Lock-up positioning](../../src/game/combat/frontLockup.ts) · [Track and ropes](../../src/data/combat/movement.ts)

| Hold | Proposed numeric loop | Proposed numeric release | Current resource gate |
|---|---|---|---|
| Defender on apron, kind 8 | 11921/11922 | 11923/11924 | Kind-8 loop GLBs are catalogued. Numeric map, timing and paired placement for this four-file flow await evidence and approval. |
| Attacker on apron, kind 4 | 11925/11926 | 11927/11928 | Kind-4 loop GLBs are catalogued. Numeric map, timing and paired placement for this four-file flow await evidence and approval. |

There are no entries for `11921–11928` in the current numeric map or gameplay timing inputs. Setup must preflight both loop and release halves and any approved placement or rebase contract before committing `81/82`. Source eligibility and pose continuity are independent of the 18 mapped move GLBs in §1. [Current animation adapter](../../src/data/combat/animations.ts) · [Baseline file map](../../data/animations/animation-file-map.json)

### Move selection and the outside-substitution trap

`lockupMoveSlot()` already gives apron flags priority over front, back and turnbuckle tables. A and B share the same apron slot at each strength, with stick Special! selecting `147` or `151` after a strong grab with Special! captured at grab start. Capability lookup must keep the seven empty picks empty. The sandbox's assigned records all carry `works_on_a_giant`. The separate early A+B finisher-steal branch can currently choose ordinary `70/81` if an apron hold is admitted. Gate it on apron holds until approved, and define the outside-roster giant fallback policy before using generic `159/161` across ropes. [Pick rules](../../src/game/combat/grappleRules.ts) · [Grapple preparation](../../src/game/combat/grapples.ts)

**Critical trap.** `Grapples.prepareMove()` checks `if (!(pair.actor.body!.loc.bits & 1))` after capability and giant checks. `LOCATION.APRON` is `2` with bit 0 clear, so an apron actor selecting `149–151` reaches `outsideSlot` before resource preflight or reversal dispatch. The preview returns `null` there, yielding `"outside substitution"`. The future change should exempt just a validated apron table pick at that branch, preserving existing outside substitution for other non-ring picks. [Current branch and hook](../../src/game/combat/grapples.ts) · [Preview wiring](../../src/ui/combat/strikePreview.ts)

```ts
const actorLocation = pair.actor.body!.loc.bits;
const apronTablePick = actorLocation === LOCATION.APRON &&
  pair.receiver.body!.loc.bits === LOCATION.RING &&
  pair.hold.attackerOnApron && !pair.hold.defenderOnApron &&
  !choice.stolen && move.slot >= 149 && move.slot <= 151;
if (!(actorLocation & LOCATION.RING) && !apronTablePick) {
  // Existing outside-slot substitution and gap handling.
}
```

### Reversal and resource preflight

- `checkLockupReversal()` retains a single defender roll and latches success until a pick. `lockupReversal()` forwards that result and the hold bits to `resolveLockupReversal()`. On a reversible non-Special! apron move it selects the defender's own `148` or `152`. `reversedMove()` prepares that move immediately as defender/attacker in `85/86` on the existing engagement, clears pending flags and marks the role swap. Front `t9` timing does not apply on this path. Undertaker's reversible-marked `151` still suppresses reversal because it is Special!. [Resolver](../../src/game/combat/reversalRules.ts) · [Runtime reversal](../../src/game/combat/reversals.ts)
- `preflightMove()` already resolves the same reversal before loading. It skips the original pair for an immediate reversal and looks up the variant in the actual defender's moveset. Generalize the name and call sites of `frontGrappleClips()` when integrating mixed surfaces. Its selected-pair check already validates numeric identities, timing and receiver placement, then walks the ending graph with the appropriate owner and actor context. Preserve strict loading, token/engagement ownership, and the frozen pick timer and RNG while loading or reporting a missing file. The nine placements in §1 gate every currently assigned apron pick, including both reversal slots. [Preflight helper](../../src/data/combat/frontGrappleClips.ts) · [Preview preflight](../../src/ui/combat/strikePreview.ts) · [Ending graph](../../src/game/combat/moveEndings.ts)

### Lock-up options, walking and release

| Input/lifecycle | Current hook | Proposed apron policy pending approval |
|---|---|---|
| D-pad held ≥7 updates | `walkDelta` pins corner holds but otherwise uses ordinary ring-clamped pair travel | Return `{ x: 0, z: 0 }` for both apron holds. Preserve the pick clock and tangential anchor. `null` is a missing-walking gap. |
| C-Down (Run) | `lockupPick` emits `11/12` or `127/128`. `PositionPairs.lockupOption` supports front whips. | Require a reviewed cross-surface whip route. Skip the option as ineligible before the priority decision while gated. |
| L | `lockupPick` emits `62/63` for front/corner contexts. The front hook anchors to the nearest corner. | Same-ring only while gated. Cross-rope tree of woe has no reviewed route. |
| C-Up | Tag/partner or rear shoulder carry intent, with no preview handler | Keep gated on apron holds. Preserve ordinary solo C-Up transit outside the pair. |
| C-Right | Emits an option with unresolved states. `208/209` input mapping is untraced. | Keep gated on apron holds and preserve standalone focus behavior. |
| R alone or timeout | `beginRelease()` installs two one-shots on step 2 and waits for both completions | Select `11923/11924` or `11927/11928` by hold. Apply per-member end metadata and rebase on the reviewed endpoint. Pass through `48` to ring stance or inward-facing apron `11745` in `1` for the member still on the apron. |

`StrikePreview.afterUpdate` already avoids generic physics during looping `81/82` and updates only side observations. Keep the loop guard: generic apron physics would call `alignApron`, forcing inward yaw and the 1D track, while ring physics can break the relative setup. Release clips are one-shots and currently fall through to physics. A reviewed mixed-surface release needs a scoped motion rule until exit, plus a stance rebase and side/pose sync before ordinary clamping resumes. The generic `48` entry currently plays `12519` before state `1` chooses `11745`, so validate that intermediate pose or use an approved surface-aware `48` handoff. Preserve the existing six-update positioning, `150/210/90` pick duration and once-per-member update guard. [Lock-up phases](../../src/game/combat/grapples.ts) · [Loop and release hooks](../../src/ui/combat/strikePreview.ts) · [Stance and track](../../src/game/combat/locomotion.ts)

### Surface and height at completion

`PairedMoves.prepare()` positions the receiver relative to the actor in X/Y/Z. The player extracts authored X/Z root travel while GLB Y remains in the sampled pose. At fewer than two half-frames remaining, **each half** applies `endTurn`, `Location.applyCode(t0)` and end posture, then runs its physics hook. Only the ending, effects and release wait for both halves. For Undertaker/Kane `148`, for example, the receiver applies floor at its frame `112` while the apron actor plays through frame `134`. `t16` is available as an audit byte. There is no runtime mid-clip dispatch for it, and its application to these pairs remains unverified. [Paired playback](../../src/game/combat/pairedMoves.ts) · [Animation sampling](../../src/game/combat/animation.ts) · [Timing convention](HFSM-BLUEPRINT.md#54-playing-a-move-85--86-confirmed)

Two traps require evidence. First, if the old GLB pose already contains approximately `−0.90 m` descent relative to its start, switching base Y from `90` to `0` while retaining that pose can double the descent in a held endpoint. Verify rendered pelvis and floor contact through the first destination pose, applying height once and rebasing the destination stance or lying pose as approved. Second, ordinary rope/skirt push-out can cancel an authored crossing during `85/86` or shove the shorter member when it switches surface while still paired. Exempt only the approved crossing interval and collision boundary, then reconcile on the actual destination surface. Verify shorter-half holds as well as both `t0` and any explicitly approved `t16` handling. [Paired physics binding](../../src/game/combat/strikeCombat.ts) · [Wall and apron alignment](../../src/game/combat/locomotion.ts) · [Prior shared apron approach](../../src/game/combat/positionPairs.ts)

## 3. Whipped floor crash, state 21

`21` is absent from the preview's **78 registered leaves**. Register it as an unpaired `Moving.Whipped` leaf in `Locomotion` when the contract is approved. Keep the selected wall, incoming heading, whipping context and one-shot roll state with the crash so physics and re-entrant updates cannot re-enter or re-roll it. A source-gated route into a whipped floor run is also needed for the browser path. The current standard `11981/11982 → 11983/11984` in-ring whip prepares `3` with `run.bits & 0x20` and retains the run direction and whipper, but this does not itself move a runner to the floor. [Installed leaves](../HANDOFF.md#run-and-inspect) · [Whip run preparation](../../src/game/combat/locomotion.ts) · [Whip release](../../src/game/combat/positionPairs.ts)

`physics()` uses ringside walls for exact `LOCATION.FLOOR`, collects `loc.touched` after `floorWallPush`, and pushes off posts separately. For state `3` with no corner target the floor branch finds an into-facing wall. A voluntary held-Run middle-skirt hit can slide in with `11853`. Otherwise an into-wall hit returns to `1`, which clears the whip context. The corner-targeted run has a separate path before that wall dispatch. Add the crash check after actual solid floor contact and before voluntary slide/stop or ring rebound, including forced runs with a corner target. Use the chosen wall contact and normal to preserve the approved strike point and avoid repeated wall correction during impact or double extraction of the follow-up clips' shared motion. Keep the voluntary stop and climbable skirt flow. Test the distinct post condition (`22` within `55` units), including precedence where a solid face and post are both candidates. The missing skirt corner coordinates and exact step heights remain geometry gaps. [Physics and contact](../../src/game/combat/locomotion.ts) · [Wall geometry](../../data/reference/no-mercy/nm-ring-geometry.csv) · [Crash conditions](MOVEMENT.md#46-collisions-and-crashes-confirmed)

| Phase within 21 | Mapped file | Clock | End code and exit |
|---|---|---:|---|
| Impact | [12005, kind 1](../../assets/animations/shared/running/collisions/running-into-the-ring-steps-kind-1.glb) | 11 | Code 0. Continue to the recovery decision within 21. |
| Counter success | [12004, kind 2](../../assets/animations/shared/running/collisions/running-into-the-ring-steps-kind-2.glb) | 25 | Code 1 → 48 → standing. |
| Failure | [12003, kind 3](../../assets/animations/shared/running/collisions/running-into-the-ring-steps-kind-3.glb) | 49 | Code 4 → 50. Start stun **type 4** with `180 − (Spirit/2 + Health/4)` updates, using the existing floor/clamp rule and the approved zero-duration override in Special!. |

All three have end turn `0°`. They have numeric identities and engine timing but need preflight coverage and approved shared-origin alignment. Apply the type-3 reversal roll to one eligible fresh `A/B/L/R` press at the post-impact decision. The chance table on runner Spirit `100/81/61/31/11/0` is `1000/500/333/250/200/125` with `R ≤ P` on a 0–999 draw. Require runner profile flag `0x2000`. If the whipper is in Special! and the runner is not, suppress the roll. A held or stale key must not consume another roll. The precise input window and no-input decision tick need approval. Start stun type 4 only on the failure exit through the existing timer owner. [Crash source and roll](REVERSALS.md#73-whip-counters-confirmed) · [Engine clocks](../../data/reference/no-mercy/nm-engine-animations.csv) · [Timer rule](../../src/game/combat/timerRules.ts)

## 4. Over the top rope, state 112

`Locomotion` registers `112` under `Moving.RingTransit` with only a named gap callback. It has no prepared route, entry playback or exit. `12143–12146` are mapped and timed in the engine CSV, which supplies no `t0` surface byte for these files. They are absent from the base locomotion preload. [State stub](../../src/game/combat/locomotion.ts) · [Anim loader](../../src/data/combat/animations.ts) · [Source triggers](MOVEMENT.md#63-over-the-top-rope-112-confirmed)

| Trigger | Existing seam and missing work |
|---|---|
| Heavy in-ring strike reaction touches ropes within its first 5 updates, outward travel within ±20° | `Reactions` stores reaction size and advances root motion, then calls the shared physics hook. Detect the early contact using the pre-push travel and appropriate rope normal. Keep damage/KO/cut ownership in the receiver's existing turn. |
| State 53 backs into the ropes and fails the lean test | `Locomotion.physics()` has backward/head-on contact to `23` and a fallback corner check to `24`. Resolver needs the source lean-test failure predicate and precedence. |
| Hit on state 23 wins a type-18 roll | `queuePositionalHit()` supplies the receiver's damage turn and the current `12150` lean hit reaction. Add the roll/handoff there only once, retaining the existing hit on failure. The source notes a per-wrestler value × 100 but the exact field and gate are open. |
| Runner with `0x80/0x100`, run age <20, touches the ropes | Read `run.startedAt` and real rope contact before default rebound. The source setter is untraced and should stay gated. Ordinary running C-Up still takes `110`. |

The four recorded clips have different outcomes and the selector is open. The destination is floor `y=0` from ring `y=90`. Apply engine yaw once at the exit. Use `20/21 → 49` with face-up/face-down posture and `4 → 50` with the approved stun contract. Exact timer type for these two dazed exits is open. Preflight the selected clip and destination recovery, protect the authored rope crossing from generic clamp, and reconcile the landing height and previous pose at the world-space handoff. Engine CSV Y displacements are local measurements and do not settle when to change base height. [Strike reaction ownership](../../src/game/combat/reactions.ts) · [Rope hit and heavy reaction](MOVE-SYSTEM.md#102-on-connect) · [Type-18 notes](REVERSALS.md#8-check-types-of-the-chance-routine-confirmed) · [Engine animation rows](../../data/reference/no-mercy/nm-engine-animations.csv)

| File | Length | End code / state | Engine end yaw | CSV vertical travel (u) |
|---|---:|---|---:|---:|
| [12143, kind 1](../../assets/animations/shared/ropes/falling-over-the-top-rope-kind-1.glb) | 40 | 21 / 49 | +101.25° | −24 |
| [12144, kind 2](../../assets/animations/shared/ropes/falling-over-the-top-rope-kind-2.glb) | 42 | 20 / 49 | −89.6484375° | −18 |
| [12145, kind 3](../../assets/animations/shared/ropes/falling-over-the-top-rope-kind-3.glb) | 75 | 4 / 50 | +180° | +10 |
| [12146, kind 4](../../assets/animations/shared/ropes/falling-over-the-top-rope-kind-4.glb) | 78 | 4 / 50 | 0° | +11 |

## 5. Apron corner continuation

Standing projects world D-pad onto the current side basis and moves along local X at `3` units per update. `alignApron()` derives the side from the dominant world axis, clamps local X to `±178`, sets local Z to `265` and faces inward at `side * 90 + 180`. The apron idle is `11745`. An eligible held Run at a track endpoint already calls `Turnbuckle.climb()` with corner and apron side. It enters `10`, preserves the original surface and can cancel back onto the apron. Without that climb, physics clamps back to the same endpoint every update. [Current movement and alignment](../../src/game/combat/locomotion.ts) · [Climb and cancellation](../../src/game/combat/turnbuckle.ts) · [Approved corner behavior](MOVEMENT.md#64-moving-around-apron-corners-vpg-design)

Proposed continuation keeps state `1` on `LOCATION.APRON`. When the runner is eligible for a held-Run climb, that handoff takes priority. Otherwise, a continued outward tangent selects a connector to the adjacent side and keeps the incoming D-pad intent long enough to cross. For the South apron (side 2, −Z), holding Right moves toward c1 at the SE corner. Current track endpoints are `(+178, −265)` and `(+265, −178)`, with ~123 units between them. Right becomes radial on the East apron (side 1, +X), where the inward yaw is `270°` (West). Re-projecting the still-held input on each tick would stop the turn. Preserve the selected path/side through a continuous approved connector, then commit side 1 and settle the new facing and D-pad interpretation. Exact connector geometry, turn posing, input release/reversal and follow-on held-direction behavior need approval. [Side sectors](MOVEMENT.md#23-facing-and-the-dpad) · [Sector tie rule](../../src/game/combat/geometry.ts)

Test all four corners and both directions. Preserve world orientation across camera angles and use consistent side ownership when base and animated pelvis cross the sector boundary on different ticks. Generic `alignApron` or apron transit checks must not interrupt the connector or snap the position to either straight track early. At the handoff, reconcile `baseSide`, `pelvisSide`, inward facing and previous world pose without hiding the movement in a one-tick interpolation. Keep the first step-transit input and the held-Run cancel return independently testable near c0/c2. [Side updates](../../src/game/combat/location.ts) · [Renderer pose sampling](../../src/game/combat/locomotion.ts)

## 6. Handling pairs and other M9 gaps

`PositionPairs` registers all six handling leaves as paired gap callbacks, without an active playback or completion plan. `Grapples.prepareMove()` calls the carry hook after substitution and before ordinary preflight and reversal dispatch. The preview immediately pairs `89/90` on the mask, so Undertaker slot 35 reaches the gap before selecting a reversal, playing the move, loading part 2 or applying damage. Future carry work must decide reversal priority, the rope/corner destination, who moves and when the carried member arrives, the `35 → 297` phase change and its exit/effect clocks. Slot 297 is an allocated continuation, outside direct lock-up capabilities. Preserve exactly-once effects and keep both rolls and resources transactionally staged before committing a route. [Current carry dispatch](../../src/game/combat/grapples.ts) · [Handling stubs](../../src/game/combat/positionPairs.ts) · [Source state rows](../../data/reference/no-mercy/nm-player-states.csv)

| States | Entry or source evidence | Remaining gate |
|---|---|---|
| 58/59 | Standing R out of the corner. The source state export infers a corner target with distance <120. | Standing input/guard precedence, both clip identities, placement, timer transfer and pair exit. |
| 60/61 | Blueprint assigns C-Left on a stuck corner target within 120. Export marks the states untraced. | Confirm input and posture selection, both clips, placement and exit. Keep it distinct from C-Left rollout of a lying target (54/55) and dazed spin (151/152). |
| 89/90 | Lock-up record mask `0x0800/0x1000`. Two known move-specific phases in §1. | No shared carry clip or reviewed control and continuation contract. The move-specific pairs still need path/rope/phase evidence. |

Shared apron grapple kinds `2/4/6`, the general selectors for `3/5`, state `22`, apron step transit, skirt corner geometry and step heights, alternate whip sources including `11957`, broader dive hit placement/reactions and automatic dive pins remain gated. The kind numbers for shared apron grapples describe a separate family from apron lock-up kinds 8 and 4. Package I's elevated corner moves, spin lock-ups and unresolved dazed counters retain their prior gates. [Package H2 dispositions](../animations/ring-positions-inc2-packet.md) · [Package I dispositions](PACKAGE-I-CONTRACT-AUDIT.md) · [Remaining plan](../IMPLEMENTATION-PLAN.md)

## 7. Integration and Package F gate after approval

1. Review the Blender packet against all nine numeric move pairs and each of the two loop/release flows. Record accepted placement status, local anchor/yaw, input eligibility and pose continuity. Apply only approved mappings, timing stand-ins and placements. Keep explicit gaps for unresolved files, selectors and incompatible placements. Re-run slot, schema, identity and timing checks alongside the Package J audit.
2. Wire ring↔apron contact, same-side anchors, option eligibility and zero pair walk. Exempt the approved apron table from outside substitution. Use the existing shared reversal resolver and selected-file preflight, then handle each approved surface completion and release with a measured rebase. Add headless cases for both orientations, same-side contact and corner rejection, missing resources, empty specials, frozen picks, distinct reversal owners and per-member completion frames.
3. Integrate the approved state-21 and state-112 routes independently. Use prepared phase data, tested geometry and deterministic roll gates. Verify clocks, start/end surfaces, yaw, pose continuity, correct exit and type-4 stun. Keep untraced triggers gated. Integrate corner traversal independently of handling states so unresolved carry/corner pair evidence does not block the track change.
4. Run `npm test -- --maxWorkers=2`, `npm run typecheck` and `npm run test:browser:combat`. Add tests to the current development-only Chromium/WebGL target using `?combat=1` and real virtual-pad input. Use deterministic fixture presets only for setup (surface, poses, seed or condition). Assert the actual state/step, slot, files, ownership, damage, `x/z/y` and yaw through each handoff. Retain the existing 20 browser regression cases, including floor→apron `154`, C-Up transits, in-ring whips/rebounds, climbs and front/back/corner release. [Browser config](../../playwright.combat.config.ts) · [Current real-input cases](../../tests/browser-combat/strike-counter.spec.ts)

| Browser case | Required observations |
|---|---|
| Ring→apron and apron→ring real tap/held grabs | Both `81/82` orientation clips, six positioning updates, anchored D-pad at age 7, unchanged pick timer policy, no outside-substitution gap on apron A/B, slot `145/146` or `149/150`, then correct `85/86` and release. Verify off-side/cross-corner misses and gated options. |
| Real defender reversal, R release and timeout | Test a Rock/Austin `148` and Undertaker/Kane `148` with different destinations, and `152`. Assert immediate defender ownership, one damage dispatch and staging behavior on cold and warm loads. Test both lock-up release sets through `48 → 1`, including apron `11745`. |
| Representative apron endings | Club to Chest receiver floor, Suplex to Inside receiver ring, Rock's Arm Breaker both unchanged, Guillotine actor floor, Undertaker Special! Chokeslam both floor. Check end turns, shorter-half holds, no rope/skirt correction during the approved crossing and no one-frame world-Y jump at destination. The remaining profiles' assignments are covered exhaustively by the data audit. |
| Whipped floor wall hit | Drive the approved floor-whip entry into each solid wall family. Assert `12005 → 12004 → 48` and `12005 → 12003 → 50` with forced rolls in setup and real reversal presses in play. Assert no draw under the Special! gate, no second draw on held input, type-4 duration, ordinary runner stop/slide and the separate post behavior. |
| Over-the-top fall | Exercise each approved real trigger and its negative counterpart. Verify `112` clip selection, ring→floor, end yaw, `49/50` dispatch, one hit/effect and a clean next action. Include rope run/C-Up and failed rope-lean roll regressions. |
| Corner traversal and climb | Trace each side transition and inward yaw, including South + Right → East facing West. Verify continuous coordinates, release/reverse behavior, camera invariance and held-Run climb priority/cancel. |
| Any approved handling pair | Use real standing R/C-Left or Undertaker's strong slot-35 pick. Assert selected phases, carry destination and part-2 handoff, exits and resource/reversal policy. Keep named-gap regression tests for handling paths still gated. |

The audit uses simulated pair origins for ending parity because the live receiver placements are missing. It validates timing, exit states and raw surface changes under the current runtime rules. Visual pose continuity, approved anchors, live input eligibility and the proposed hooks belong to the later integration gate. [Audit tests](../../tests/combat/packageJAudit.test.ts)
