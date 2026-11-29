# Package I contract and resource audit

Audited against base commit `0804eb00`. Back and corner lock-ups and the paired
grab counter remain gated on the Blender evidence and explicit user approval.
The audit reads the shipped catalog, movesets and timing. The runtime keeps its
existing setup, move preflight and strict handoff behavior.

The move slots `108/109` are entries in the turnbuckle-front moveset table.
The states `108/109` are the standing grab-counter pair with shared clips.
They have independent selectors and resource contracts.

[Exact slot assignments](#exact-slot-assignments) ·
[Pin and hold continuations](#pin-and-hold-continuations) ·
[Catalog pair index](#catalog-pair-index)

## Roster inventory

The Rock, Steve Austin, Undertaker and Kane all use reversal style **0** and
weight class `0x800`. The audit includes fixed slots `161/162` for a future
giant opponent and all defined corner reversal slots for wider roster coverage.
It accounts for **172** table assignments, **170** playable paired moves,
**34** additional pin/hold continuation assignments and **100** distinct
numeric files. Every playable actor and receiver has a catalog identity, an
existing GLB and authored move timing in
[nm-move-timing.csv](../../data/reference/no-mercy/nm-move-timing.csv).
The two unavailable rows are Rock and Kane's slot `124`, sentinel master
`3982` / record `665` with source file values `13090/13091` and an unused
allocated continuation slot. No style selects that sentinel for either
wrestler.

| Scope | Assignments | Likely | Hypothesis | Inferred | Assumed | No placement | No animation | Distinct unplaced receivers |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Back `73–81`, `84/85`, `161/162` | 52 | 0 | 36 | 0 | 0 | 16 | 0 | 6 |
| Turnbuckle front `108–128`, all defined variants | 84 | 0 | 0 | 0 | 0 | 82 | 2 | 17 |
| Turnbuckle back `130–138`, all defined variants | 36 | 0 | 0 | 0 | 0 | 36 | 0 | 4 |
| Additional pin/hold continuations | 34 | 0 | 0 | 23 | 0 | 11 | 0 | 4 |
| **Total** | **206** | **0** | **36** | **23** | **0** | **145** | **2** | **31** |

All nine back picks per wrestler have hypothesis placement. All four
counter/fallback picks per wrestler lack placement. Every one of the **36**
front-corner assignments selectable by these four profiles (20 base/Special!
picks and 16 derived swaps) lacks placement. The corner-back group uses all 36
assignments with these profiles. The 23 inferred rows are nine back hold/pin
continuations and fourteen pin continuations from alternate front-corner
variants. The eleven unplaced continuations are all reached from base corner
front moves. No playable row has a missing continuation assignment, identity
or timing. No row in this scope ends in a direct solo strike or a `counter`
ending. The eight `link` endings all go to `85`, already in the table.
The Rock's `85` has receiver end code `6` and goes back to lock-up.

The executable inventory and tests verify the full dispatch object from
`moveEnding` against `attackEnding` for all 170 playable moves, including
alternate variants and their original moveset ownership. The 34 continuation
pairs loop under the hold/pin handler. They have no independent move ending.
The inventory walks their allocated slots, keeping repeated allocations
distinct. [Audit module](../../src/data/combat/grappleResources.ts),
[audit tests](../../tests/combat/packageIAudit.test.ts),
[ending resolver](../../src/game/combat/moveEndings.ts)

### Corner reversal selectors

`t9` is **1** for every reversible corner base in this roster. The runtime
selects a front reversal from the attacker's moveset at `base + 1 + n`. It
looks up `n` by the selected attacker's record and the defender's profile
`parameters[1]`. The table shows the derived slot for each of the six style
values. Style 0 is the common sandbox selection. Back variants use
`base + 1` for every style. Special choices `128` and `138` suppress
reversal even when the record has its reversible flag set.

| Base | Moveset owner | 0 | 1 | 2 | 3 | 4 | 5 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 108 | All four | 111 | 111 | 109 | 109 | 110 | 109 |
| 113 | All four | 116 | 116 | 114 | 114 | 115 | 114 |
| 118 | All four | 121 | 121 | 119 | 119 | 120 | 119 |
| 123 | Rock, Kane | 125 | 125 | 125 | 125 | 125 | 126 |
| 123 | Austin, Undertaker | 126 | 126 | 124 | 124 | 125 | 124 |
| 130 / 132 / 134 / 136 | All four | 131 / 133 / 135 / 137 | Same | Same | Same | Same | Same |

[REVERSALS §§3–4](REVERSALS.md),
[reversal variant CSV](../../data/reference/no-mercy/nm-reversal-variants.csv),
[reversal rules](../../src/game/combat/reversalRules.ts)

## Back lock-up contract

1. `Grapples.request` enters `80` from standing. Weak `11892` connects
   on frames 13–14 of 22, strong `11893` on 20–21 of 34. `grabContacts`
   orders candidates by wrestler index. It requires an available unpaired
   target with an eligible state and pose, uses both animated hand joints
   against pelvis/chest/head with the radius/reach rule, caps horizontal
   pelvis distance at 96 units and rejects aims outside ±80°. A facing
   difference greater than 90° between the target and the bearing back to the
   grabber sets `hold.back`. Exact contact reach remains a source stand-in.
   An empty list completes the search for that update. A null list reports
   missing grab geometry without advancing past the pending contact sample.
   [Blueprint §5.2](HFSM-BLUEPRINT.md),
   [contact hook](../../src/game/combat/frontLockup.ts)
2. The current setup hook requires `inRingFrontHold` (both locations exactly
   `RING`, with the back/corner/apron flags clear) and preload of
   `11905–11908`. It reports `lock-up setup` before mutation when this fails,
   including for a recognized back grab. `Grapples.prepareLockup` validates
   both players and both loop clips before entering `81/82` atomically. It
   preserves hold bits and clears reversal state. Positioning takes six paired
   updates. Pick time is 150/210 for weak/strong or 90 if the defender is in
   Special!, and decreases after positioning. `frontLockupPosition` snapshots
   both transforms, turns the actor toward the receiver, rotates the receiver
   offset by actor yaw, fits both base endpoints with one ring-bound shift,
   and interpolates each member through the six updates. Its use for a back
   pair depends on evidence for same-facing yaw, reach and the back entry
   offset. The prior Blender packet proposes `[0, 0, 0.70] m / 0°` for
   `11909/11910` and `11911/11912`. The back category move offset and the
   back lock-up offset describe different clips.
   [Grapples](../../src/game/combat/grapples.ts),
   [front setup](../../src/game/combat/frontLockup.ts),
   [back contact and release evidence](../animations/ordinary-grapple-source-packet.md)
3. `beginRelease` selects both clips when R alone breaks off or the timer
   expires. It validates finite non-looping playback and starts both at
   `81/82` step 2. In the release update, each member advances root motion
   and, **when its own player is done**, adds `clip.endTurn` to its body yaw
   once, applies location and writes end posture. The receiver's turn
   releases both to `48` once both are done. A `11912` endpoint rotation
   around 180° is visible in the prior packet. Current runtime has no mapped
   `11912` timing or end-turn. Supply an approved engine-yaw turn on that
   receiver clip so its final facing persists into stance. The actor and
   receiver may finish on different updates. Test yaw at the last release
   frame and after `48 → 1` to catch a double turn or snap. The current
   `StrikePreview.afterUpdate` loop guard recognizes only `11905/11906`.
   Include `11909/11910` and any approved corner hold loops in the
   side-bookkeeping-only path, preferably by hold phase. Use the approved
   bounds behavior on the release halves.
   [Grapples](../../src/game/combat/grapples.ts),
   [preview hooks](../../src/ui/combat/strikePreview.ts),
   [MOVEMENT §§5.3–5.4](MOVEMENT.md)
4. `Grapples.prepareMove` resolves the chosen owner's slot, checks capability
   and `worksOnGiant`, substitutes `161` for a back move when necessary,
   runs resource preflight, then uses `Reversals.reversedMove` or starts
   `85/86`. An in-ring back reversal is immediate: defender's own `84`
   (weak), `85` (strong), or `162` (giant defender). The immediate path runs
   with the defender as the moveset owner and actor. Current preview preflight
   explicitly returns a reversal gap for every immediate path. Generalizing
   `frontGrappleClips` must load the counter and its endings from the defender
   without requiring the unused original pair's placement. Test the
   distinction between a direct back hold, where a giant reversal always
   selects `162`, and a back chain into a giant, where the engine selects
   `162` only after substitution to `161`.
   [Grapples](../../src/game/combat/grapples.ts),
   [Reversals](../../src/game/combat/reversals.ts),
   [production preflight](../../src/data/combat/frontGrappleClips.ts)
5. Runtime `DIRECT_FRONT_CHAIN_SLOTS` is `45, 50, 55, 60, 70`. There is no
   `DIRECT_BACK_CHAIN_SLOTS` declaration. `Reversals.prepareChainedLink`
   includes `81/85` as direct links, randomly picks among `73–76` or
   `77–80` when linked to that group, and accepts the four corner-front
   bases. The clip planner currently allows only direct front links. Share the
   production chain classification when broadening preflight and resolve the
   moveset for each leg. A derived corner swap retains the original attacker's
   owner for the swap itself. Its slot-`85` link is picked from the **new
   actor's** moveset by `prepareChainedLink`. The Rock's `85` needs another
   setup plan for its end-code-6 return to `81/82`. The existing preview copies
   the prior hold bits verbatim across that return. Verify the orientation and
   corner anchor after a reversal before reusing those bits.
   If a chain cannot start, `prepareOtherLink` currently returns a handoff
   callback. `PairedMoves` applies the completed move's damage before that
   callback stops the preview. Preflight the whole selected route if a missing
   successor must leave both the move and its effects pending.
   [Chain rules](../../src/game/combat/reversals.ts),
   [move chooser](../../src/game/combat/grappleRules.ts),
   [preview ending hooks](../../src/ui/combat/strikePreview.ts)

Back-hold options are already represented by `lockupPick`. C-Down yields
`127/128`, C-Up yields `129/130`, and L is ineligible. The preview forwards
only the button to `PositionPairs.lockupOption`, which returns null for back
holds. C-Down and C-Up therefore remain explicit `lock-up option` gaps when
the setup is eventually enabled. Test that L leaves the pick available and
that the front tree-of-woe and whip paths still behave as before.
[Move chooser](../../src/game/combat/grappleRules.ts),
[positional options](../../src/game/combat/positionPairs.ts)

## Corner lock-up contract

- **Entry and surface.** The current state `24` is an in-ring positional
  stun. `Locomotion.enterPositionalStun` picks the nearest corner, anchors the
  body inside the pad at the corner-stun radius and sets its yaw. The state
  plays `12056` facing center (end code 7) or `12057` facing pad (end code
  8). `TARGET_STATES` omits `24`, so those targets are skipped and the grab
  can miss. An ordinary standing target at the mat-side corner stays on
  `LOCATION.RING`, so it can currently produce an ordinary front/back contact.
  A target with only `LOCATION.TURNBUCKLE` is filtered out by the ring target
  mask. That bit means perched at elevated height. REVERSALS §7.4 assigns the
  separate `141/142` branch to climbing, perched or pre-takeoff opponents
  and specifies a 90° facing test. An approved mat-side corner selector should
  use corner context independently of that bit and specify whether ordinary
  standing targets inside the corner radius qualify. Setting both members to
  the pure turnbuckle bit would also route the actor into `outsideSlot` in
  `Grapples.prepareMove`, whose preview hook returns null.
  [MOVEMENT §§2.4–2.5, 7](MOVEMENT.md),
  [REVERSALS §7.4](REVERSALS.md#74-grapple-on-a-turnbuckle-opponent-confirmed),
  [locomotion](../../src/game/combat/locomotion.ts),
  [contact eligibility](../../src/game/combat/frontLockup.ts)
- **Orientation and positioning.** From the ring-center approach, a receiver
  in `12056` faces the grabber (front) and a receiver in `12057` faces the
  pad (back). That is an inference from the Package H yaw and bearing logic.
  Test angled contact and all four pads at the 90° cutoff, plus the `12052`
  entry and `12050` hit pose. Store the corner identity at contact for six
  positioning updates. Rotate the approved receiver offset around that pad's
  diagonal and keep both root paths inside the adjacent ropes. Check authored
  clip samples against animated body bounds. `frontLockupPosition` fits
  base endpoints and free facing, which alone cannot keep the receiver
  aligned with the pad. Specify when the old `24` stun timer is canceled or
  carried forward on successful setup.
  [Corner playback evidence](../animations/ring-positions-packet.md),
  [front positioning](../../src/game/combat/frontLockup.ts),
  [Blueprint §§5.2–5.4](HFSM-BLUEPRINT.md)
- **Inputs and release.** MOVEMENT §3.7's free pair travel is an approved
  stand-in for the current ring lock-up. Recommend zero travel with normal
  pick-clock progress while a corner hold is anchored, pending approval.
  Returning null from `walkDelta` would instead raise a walking gap and
  stall the clock. Front C-Down and L currently call generic whip and
  tree-of-woe paths without checking `hold.turnbuckle`. Trace their corner
  eligibility alongside the start/release selectors. The existing release
  completion hardcodes `48/48` even if a clip ends with code `7` or `8`.
  If evidence calls for `48/24`, add a per-member destination to the plan and
  verify the state-`24` entry uses the approved corner anchor and stun
  clock. Preserve `48/48` for the existing front path.
  [MOVEMENT §3.7](MOVEMENT.md#37-walking-the-opponent-in-a-lock-up-unverified),
  [Grapples](../../src/game/combat/grapples.ts),
  [positional options](../../src/game/combat/positionPairs.ts)
- **Move and t9 swap.** `lockupMoveSlot` already selects the corner tables.
  `Reversals.lockupReversal` can resolve corner front/back with the shared
  `frontSwap` result. `isDerivedReversalSlot` checks the slot's fill and
  base. `reversedMove` prepares the derived pair using the original moveset
  owner and exchanged actors, then `PairedMoves` activates it on the actor's
  `t9` before completion. Existing preflight stages original and derived
  files, checks `t9 < length`, and stages only the ending of the move
  that finishes. A malformed derived relation currently yields no swap and
  normal play. A listed relation with no available animation yields a preflight
  gap. Giant substitution runs before reversal resolution. It can send
  corner picks to the ordinary fallback pairs `159/160` (front) or
  `161/162` (back). Both derived relations pass the guard. With the corner
  flag still set, `161 → 162` becomes a timed swap sourced from the choice
  owner's moveset, while the direct in-ring back branch uses the defender's
  moveset and skips the original clip. Confirm that priority and which
  anchor to use before enabling the giant edge. A simultaneous Special!
  A+B steal currently takes the receiver's ordinary `70` or `81` before
  the corner-specific picks. Route those through the approved finisher
  preflight or preserve the gap if the corner setup cannot support them.
  `PairedMoves` reanchors the swapped receiver at activation, and ordinary
  move physics applies walls per member. Exercise swaps next to the pad and
  verify the resulting offset and both location codes.
  [Grapple selection](../../src/game/combat/grappleRules.ts),
  [reversal rules](../../src/game/combat/reversalRules.ts),
  [paired move runtime](../../src/game/combat/pairedMoves.ts),
  [preview preflight](../../src/ui/combat/strikePreview.ts)

## Standing grapple block and paired counter

The current standing L action reaches `Reversals.requestGrappleBlock` via
`StrikeInput`. It requires a fresh L press, a standing body and no
engagement. It starts `107` and advances its first sample immediately. The
counter window is tick age **0 through 4** inclusive measured from that
press. `isInCounterWindow` checks both block age and the match tick delta.
An expired `107` falls through to ordinary grab handling. Holding L does
not extend the window. Which wrestler has sampled L when the grabber
reaches contact can matter at the boundary because Match rotates the first
turn. Test both player orders with L at ages 0, 4 and 5.
[REVERSALS §4.1](REVERSALS.md#41-making-the-grab-confirmed),
[strike input](../../src/game/combat/strikeInput.ts),
[Reversals](../../src/game/combat/reversals.ts),
[Match](../../src/game/combat/Match.ts)

`Grapples.grab` checks exceptional responses before ordinary setup. The
first branch is an eligible `107`. The current `grabResponse` does not
test `contact.hold.back` or location in that branch, and `grabCounter`
receives only blocker, grabber and match. A rear contact therefore reaches
the same missing counter path. Approve a front/rear policy and pass contact
context to any selector that needs it. The two counter pairs have identical
exported timing/end codes. Matching timing and the `#1/#2` names leave the
pair and block-variant selection open.
[Blueprint §5.2](HFSM-BLUEPRINT.md),
[Reversals](../../src/game/combat/reversals.ts),
[engine timing CSV](../../data/reference/no-mercy/nm-engine-animations.csv)

For `50/51/53`, the current branch checks L **or** A press age under
three, rejects companions and delegates to optional `dazedCounter`.
`StrikePreview` supplies no hook, so there is no production roll or
playback. The Blueprint distinguishes L plus a won roll from a fresh A
role swap. REVERSALS §7.2 lists held R/L/A and types `12–15`, with untraced
outputs. Current code neither checks held input here nor handles R or the
dazed A swap directly. Disambiguate that contract before wiring the hook.
The separate simultaneous `80` step-4 path works when the target entered
its contact window fewer than three updates earlier. It makes the target
actor with that grab attempt's strength and Special! snapshot, swaps apron
flags, retains the corner flag, and forces `back: false`. Recompute or
explicitly gate corner orientation when adding this edge.
[Blueprint §5.2](HFSM-BLUEPRINT.md),
[REVERSALS §§3.6, 7.2](REVERSALS.md),
[exceptional grab response](../../src/game/combat/reversals.ts)

`startGrabCounter` makes the blocker actor `108` and the grabber receiver
`109`. The plan contains exact clips and a finite receiver translation/yaw.
The start places the receiver in the blocker's frame before creating the
engagement. Each half advances root motion in its own turn, with a tick
guard local to `Reversals`. A grab attempt can already have advanced in
`Grapples` during that tick, so explicitly check counter-entry frame age in
both turn orders. `updateGrabCounter` marks each half complete once fewer
than two frames remain, applies its normalized end turn by addition once,
sets posture/location, and releases both via `endState`. This matches
`Grapples` and `PairedMoves` yaw application. Engine CSV turns already
negate source units in `clipDefinition`. The receiver's `-4` units in
both pairs decode to **+0.3515625°**. No second negation belongs in the
counter. With the current CSV rows the states are `48/51` and the
`grabCounterEnd` hook starts type-2 stun for receiver `50` or `51`.
Wall physics runs per member after root advance. A wall can separate the
pair or disrupt its contact offset, so evaluate a shared bounds correction
or a named refusal using evidence before activating close to a rope.
`startGrabCounter` also sets the current receiver transform before any
previous-transform rebasing. Check first-frame interpolation for a visible
snap.
[Reversals](../../src/game/combat/reversals.ts),
[animation metadata](../../src/data/combat/animations.ts),
[preview wiring](../../src/ui/combat/strikePreview.ts)

### Shared setup, release and defense clips

`blockPlayback` currently picks `11878` provisionally. `grabCounter`
returns null and reports a named gap on a valid counter attempt.
`strikeClipFiles` already preloads the mapped defense family, including
both candidate counter pairs. Approval is needed for the selector and the
two receiver placements. The back candidates below have GLB metadata
identities in the prior packet and catalog entries, with no numeric runtime
map or gameplay timing at the audited base. The packet's 30/38 half-frames
are sample counts. Corner stun clips describe the starting pose. Corner
lock-up loops and break-offs still need the Package I selection evidence.
[File map](../../data/animations/animation-file-map.json),
[engine timing](../../data/reference/no-mercy/nm-engine-animations.csv),
[preload list](../../src/data/combat/strikeClips.ts)

| File | Catalog ID and asset | Updates / end code | Placement | Role |
| --- | --- | --- | --- | --- |
| 11905 | [`lock-up-actor`](../../assets/animations/shared/grappling/lock-up/lock-up-actor.glb) | 30 / 0 fallback | — | Front loop |
| 11906 | [`lock-up-target`](../../assets/animations/shared/grappling/lock-up/lock-up-target.glb) | 30 / 0 fallback | likely | Front loop receiver |
| 11907 | [`lock-up-actor-kind-2`](../../assets/animations/shared/grappling/lock-up/lock-up-actor-kind-2.glb) | 26 / 1 fallback | — | Front release |
| 11908 | [`lock-up-target-kind-2`](../../assets/animations/shared/grappling/lock-up/lock-up-target-kind-2.glb) | 26 / 1 fallback | likely | Front release receiver |
| 11909 | [`lock-up-actor-kind-3`](../../assets/animations/shared/grappling/lock-up/lock-up-actor-kind-3.glb) | missing | — | Back loop candidate |
| 11910 | [`lock-up-target-kind-3`](../../assets/animations/shared/grappling/lock-up/lock-up-target-kind-3.glb) | missing | none | Back loop receiver candidate |
| 11911 | [`lock-up-actor-kind-9`](../../assets/animations/shared/grappling/lock-up/lock-up-actor-kind-9.glb) | missing | — | Back release candidate |
| 11912 | [`lock-up-target-kind-9`](../../assets/animations/shared/grappling/lock-up/lock-up-target-kind-9.glb) | missing | none | Back release receiver candidate |
| 12056 | [`stuck-in-the-corner-kind-2`](../../assets/animations/shared/turnbuckle/corner/stuck-in-the-corner-kind-2.glb) | 30 / 7 CSV | — | State 24, faces center |
| 12057 | [`stuck-in-the-corner-kind-2-other-side`](../../assets/animations/shared/turnbuckle/corner/stuck-in-the-corner-kind-2-other-side.glb) | 32 / 8 CSV | — | State 24, faces pad |
| 11877 | [`blocking-a-grapple-attempt-kind-2`](../../assets/animations/shared/grappling/lock-up/blocking-a-grapple-attempt-kind-2.glb) | 19 / 1 CSV | — | Block kind 2 |
| 11878 | [`blocking-a-grapple-attempt-kind-1`](../../assets/animations/shared/grappling/lock-up/blocking-a-grapple-attempt-kind-1.glb) | 19 / 1 CSV | — | Block kind 1, current 107 |
| 11879 | [`blocking-a-grapple-attempt-11879`](../../assets/animations/shared/grappling/lock-up/blocking-a-grapple-attempt-11879.glb) | 15 / 1 CSV | — | Block #1 |
| 11880 | [`blocking-a-grapple-attempt-11880`](../../assets/animations/shared/grappling/lock-up/blocking-a-grapple-attempt-11880.glb) | 15 / 1 CSV | — | Block #2 |
| 11858 | [`countering-a-grapple-attempt-11858`](../../assets/animations/shared/grappling/lock-up/countering-a-grapple-attempt-11858.glb) | 17 / 1 CSV | — | Counter #1 actor |
| 11859 | [`grapple-attempt-countered-11859`](../../assets/animations/shared/grappling/lock-up/grapple-attempt-countered-11859.glb) | 17 / 3 CSV | none | Counter #1 receiver |
| 11881 | [`countering-a-grapple-attempt-11881`](../../assets/animations/shared/grappling/lock-up/countering-a-grapple-attempt-11881.glb) | 17 / 1 CSV | — | Counter #2 actor |
| 11882 | [`grapple-attempt-countered-11882`](../../assets/animations/shared/grappling/lock-up/grapple-attempt-countered-11882.glb) | 17 / 3 CSV | none | Counter #2 receiver |

CSV means `nm-engine-animations.csv` in the shared table. A dash denotes a
clip that does not require a paired receiver placement.

## Approved-integration and Package F test plan

1. Review the Blender packet for the exact selected setup/release families,
   contact and orientation, hold offsets, end turns, receiver placements and
   bounds, the `107` and `108/109` selector, and the corner/neutral return.
   Seek explicit decisions for each untraced selector or timing stand-in.
   Enter only the approved IDs, timing and placement with their provenance
   in the catalog. Preserve named gaps for unresolved options and resource
   rows. Scope any future shared-pair schema change to the approved IDs.
2. Stage back entry and release together before pairing. Extend the selected
   move planner for the approved back/corner families, their reachable
   continuations, immediate defender-owned reversals and corner variants.
   Include actual post-swap links and their resulting lock-up setup in
   preflight. Keep the roster inventory out of the production loader. Check
   missing placements and fetch failures before engaging or applying effects,
   and warm-cache/cold-cache picking with frozen simulation time.
3. Add real virtual-pad tests to the existing Chromium/WebGL suite. Use the
   exposed sandbox state, motion and handoff traces with keyboard/pad input
   and wait for loaded resources. Use an approved setup fixture only when
   the condition cannot be reached with real sandbox input, such as a giant
   roster opponent. Keep precise picker/open-roll coverage in Vitest.

| Chromium slice | Real-input scenario | Assertions |
| --- | --- | --- |
| Back entry, move and break-off | Use the running-L duck-around to get behind, then weak and strong A. Repeat with an R break-off and a timer-expiry release. | `80 → 81/82`, six positioning updates and correct hold clocks, `11909/11910` at approved offset, correct selected slot/files, `11911/11912` root separation, receiver yaw and `48 → 1`. Hold A from the wrong heading or outside reach to verify a miss. |
| Back reversal and endings | Draw a reversal with real defender input on weak and strong holds. Use a deterministic seed. Exercise an approved submission or pin and Rock's slot-`85` return if approved. | Immediate defender ownership and slot `84/85`; no cancelled move effects. Correct continuation, release or re-lock plan. Missing counter or continuation resources produce a named gap and preserve the pair. |
| Corner front/back and swap | Drive the target to state 24 through existing corner play, test both facings and rotate around all four pads. Include ordinary mat-side standing, a perched target and held D-pad. | Correct orientation/table, no false perched lock-up, pair stays inside ropes, correct handling of approved walking/options. On defender reversal, derived slot and swap at `t9`, no double advance or wrong slot-`85` owner, approved release into neutral/corner. |
| Block and grab counter | Time L against weak and strong grabs at ages 0, 4 and 5, from front and rear. Rotate player order, try near each wall and exercise each approved variant. | State `107` and exact approved block file, `108/109` ownership and clips only on an eligible contact, correct root/turn and one release to `48/51` with stun. No unexpected snap, out-of-bounds position or missing handoff. |
| Exceptional and denied paths | Simultaneous step-4 grabs inside/outside the three-update window, a dazed grab, back C-Down/C-Up/L, and a blocked asset fetch. | Correct role swap or named gap for unresolved playback, unchanged front tree/whip and no partial pair creation, stale loading state or effects on failure. |

Run `npm test -- --maxWorkers=2`, `npm run typecheck` and
`npm run test:browser:combat` after integration. Preserve the existing 16
Package F browser cases, updating the explicit back-gap scenario when back
setup is approved and keeping a corresponding denied-resource regression.
The audit itself uses TypeScript tests. The new browser scenarios are
proposed for the approved runtime slice.
[Current browser suite](../../tests/browser-combat/strike-counter.spec.ts),
[Chromium configuration](../../playwright.combat.config.ts)

## Exact slot assignments

Each cell gives the record, numeric actor/receiver files and ending. A move
ending gives the next states or linked slot. A pin or hold ending gives the
wrestler-specific continuation slot. Exact catalog IDs, asset paths,
animation clocks and receiver placement are in the
[catalog pair index](#catalog-pair-index).

### Back, immediate counters and giant fallback

| Slot | The Rock | Steve Austin | Undertaker | Kane |
| ---: | --- | --- | --- | --- |
| 73 | 392 · 14380/14381 · release 48/49 | 392 · 14380/14381 · release 48/49 | 392 · 14380/14381 · release 48/49 | 401 · 14434/14435 · release 48/49 |
| 74 | 392 · 14380/14381 · release 48/49 | 392 · 14380/14381 · release 48/49 | 392 · 14380/14381 · release 48/49 | 401 · 14434/14435 · release 48/49 |
| 75 | 399 · 14442/14443 · release 48/49 | 393 · 14440/14441 · release 48/49 | 393 · 14440/14441 · release 48/49 | 399 · 14442/14443 · release 48/49 |
| 76 | 399 · 14442/14443 · release 48/49 | 393 · 14440/14441 · release 48/49 | 393 · 14440/14441 · release 48/49 | 399 · 14442/14443 · release 48/49 |
| 77 | 406 · 14404/14405 · hold 72/73 → 301 | 397 · 14414/14415 · pin 68/69 → 297 | 385 · 14394/14395 · hold 72/73 → 304 | 403 · 14384/14385 · hold 72/73 → 312 |
| 78 | 406 · 14404/14405 · hold 72/73 → 302 | 397 · 14414/14415 · pin 68/69 → 298 | 385 · 14394/14395 · hold 72/73 → 305 | 403 · 14384/14385 · hold 72/73 → 313 |
| 79 | 387 · 14382/14383 · release 48/49 | 417 · 14482/14483 · release 48/49 | 399 · 14442/14443 · release 48/49 | 417 · 14482/14483 · release 48/49 |
| 80 | 387 · 14382/14383 · release 48/49 | 417 · 14482/14483 · release 48/49 | 399 · 14442/14443 · release 48/49 | 417 · 14482/14483 · release 48/49 |
| 81 | 454 · 14480/14481 · release 48/49 | 449 · 14618/14619 · hold 72/73 → 299 | 454 · 14480/14481 · release 48/49 | 455 · 14432/14433 · release 48/49 |
| 84 | 465 · 14763/14764 · release 48/49 | 465 · 14763/14764 · release 48/49 | 465 · 14763/14764 · release 48/49 | 465 · 14763/14764 · release 48/49 |
| 85 | 466 · 14767/14768 · lockup 81/82 | 467 · 14761/14762 · release 48/49 | 469 · 14769/14770 · release 48/49 | 469 · 14769/14770 · release 48/49 |
| 161 | 749 · 17162/17163 · release 48/49 | 749 · 17162/17163 · release 48/49 | 749 · 17162/17163 · release 48/49 | 749 · 17162/17163 · release 48/49 |
| 162 | 750 · 17164/17165 · release 48/48 | 750 · 17164/17165 · release 48/48 | 750 · 17164/17165 · release 48/48 | 750 · 17164/17165 · release 48/48 |

### Turnbuckle front and derived variants

| Slot | The Rock | Steve Austin | Undertaker | Kane |
| ---: | --- | --- | --- | --- |
| 108 | 654 · 15572/15573 · hold 72/73 → 304 | 654 · 15572/15573 · hold 72/73 → 303 | 642 · 15532/15533 · release 48/49 | 654 · 15572/15573 · hold 72/73 → 315 |
| 109 | 638 · 15468/15469 · pin 68/69 → 305 | 638 · 15468/15469 · pin 68/69 → 304 | 638 · 15468/15469 · pin 68/69 → 307 | 638 · 15468/15469 · pin 68/69 → 316 |
| 110 | 639 · 15460/15461 · release 48/24 | 639 · 15460/15461 · release 48/24 | 639 · 15460/15461 · release 48/24 | 639 · 15460/15461 · release 48/24 |
| 111 | 640 · 15462/15463 · release 48/51 | 640 · 15462/15463 · release 48/51 | 640 · 15462/15463 · release 48/51 | 640 · 15462/15463 · release 48/51 |
| 112 | 641 · 15464/15465 · release 48/48 | 641 · 15464/15465 · release 48/48 | 641 · 15464/15465 · release 48/48 | 641 · 15464/15465 · release 48/48 |
| 113 | 648 · 15562/15563 · hold 72/73 → 306 | 660 · 15520/15521 · hold 72/73 → 305 | 648 · 15562/15563 · hold 72/73 → 308 | 648 · 15562/15563 · hold 72/73 → 317 |
| 114 | 638 · 15468/15469 · pin 68/69 → 307 | 638 · 15468/15469 · pin 68/69 → 306 | 638 · 15468/15469 · pin 68/69 → 309 | 638 · 15468/15469 · pin 68/69 → 318 |
| 115 | 639 · 15460/15461 · release 48/24 | 639 · 15460/15461 · release 48/24 | 639 · 15460/15461 · release 48/24 | 639 · 15460/15461 · release 48/24 |
| 116 | 640 · 15462/15463 · release 48/51 | 640 · 15462/15463 · release 48/51 | 640 · 15462/15463 · release 48/51 | 640 · 15462/15463 · release 48/51 |
| 117 | 641 · 15464/15465 · release 48/48 | 641 · 15464/15465 · release 48/48 | 641 · 15464/15465 · release 48/48 | 641 · 15464/15465 · release 48/48 |
| 118 | 645 · 15510/15511 · hold 72/73 → 308 | 648 · 15562/15563 · hold 72/73 → 307 | 645 · 15510/15511 · hold 72/73 → 310 | 645 · 15510/15511 · hold 72/73 → 319 |
| 119 | 638 · 15468/15469 · pin 68/69 → 309 | 638 · 15468/15469 · pin 68/69 → 308 | 638 · 15468/15469 · pin 68/69 → 311 | 638 · 15468/15469 · pin 68/69 → 320 |
| 120 | 639 · 15460/15461 · release 48/24 | 639 · 15460/15461 · release 48/24 | 639 · 15460/15461 · release 48/24 | 639 · 15460/15461 · release 48/24 |
| 121 | 640 · 15462/15463 · release 48/51 | 640 · 15462/15463 · release 48/51 | 640 · 15462/15463 · release 48/51 | 640 · 15462/15463 · release 48/51 |
| 122 | 641 · 15464/15465 · release 48/48 | 641 · 15464/15465 · release 48/48 | 641 · 15464/15465 · release 48/48 | 641 · 15464/15465 · release 48/48 |
| 123 | 683 · 15600/15601 · release 48/49 | 678 · 15558/15559 · release 48/49 | 687 · 15560/15561 · release 48/49 | 683 · 15600/15601 · release 48/49 |
| 124 | 665 · no animation (unused allocation 310) | 638 · 15468/15469 · pin 68/69 → 309 | 638 · 15468/15469 · pin 68/69 → 312 | 665 · no animation (unused allocation 321) |
| 125 | 666 · 15602/15603 · release 48/49 | 639 · 15460/15461 · release 48/24 | 639 · 15460/15461 · release 48/24 | 666 · 15602/15603 · release 48/49 |
| 126 | 667 · 15604/15605 · release 48/49 | 640 · 15462/15463 · release 48/51 | 640 · 15462/15463 · release 48/51 | 667 · 15604/15605 · release 48/49 |
| 127 | 668 · 15606/15607 · release 48/49 | 641 · 15464/15465 · release 48/48 | 641 · 15464/15465 · release 48/48 | 668 · 15606/15607 · release 48/49 |
| 128 | 684 · 15630/15631 · release 48/49 | 678 · 15558/15559 · release 48/49 | 687 · 15560/15561 · release 48/49 | 681 · 15598/15599 · release 48/49 |

### Turnbuckle back and derived variants

| Slot | The Rock | Steve Austin | Undertaker | Kane |
| ---: | --- | --- | --- | --- |
| 130 | 707 · 15706/15707 · release 48/49 | 707 · 15706/15707 · release 48/49 | 707 · 15706/15707 · release 48/49 | 707 · 15706/15707 · release 48/49 |
| 131 | 708 · 15700/15701 · link → 85 | 708 · 15700/15701 · link → 85 | 708 · 15700/15701 · link → 85 | 708 · 15700/15701 · link → 85 |
| 132 | 707 · 15706/15707 · release 48/49 | 707 · 15706/15707 · release 48/49 | 707 · 15706/15707 · release 48/49 | 707 · 15706/15707 · release 48/49 |
| 133 | 708 · 15700/15701 · link → 85 | 708 · 15700/15701 · link → 85 | 708 · 15700/15701 · link → 85 | 708 · 15700/15701 · link → 85 |
| 134 | 709 · 15698/15699 · release 48/49 | 709 · 15698/15699 · release 48/49 | 709 · 15698/15699 · release 48/49 | 709 · 15698/15699 · release 48/49 |
| 135 | 710 · 15704/15705 · release 48/49 | 710 · 15704/15705 · release 48/49 | 710 · 15704/15705 · release 48/49 | 710 · 15704/15705 · release 48/49 |
| 136 | 709 · 15698/15699 · release 48/49 | 709 · 15698/15699 · release 48/49 | 709 · 15698/15699 · release 48/49 | 709 · 15698/15699 · release 48/49 |
| 137 | 710 · 15704/15705 · release 48/49 | 710 · 15704/15705 · release 48/49 | 710 · 15704/15705 · release 48/49 | 710 · 15704/15705 · release 48/49 |
| 138 | 709 · 15698/15699 · release 48/49 | 709 · 15698/15699 · release 48/49 | 709 · 15698/15699 · release 48/49 | 709 · 15698/15699 · release 48/49 |

### Pin and hold continuations

These pairs loop once the parent reaches its pin or hold ending.

| Wrestler | Parent slot → continuation | Record | Actor / receiver |
| --- | --- | ---: | --- |
| The Rock | 77 → 301 | 407 | 14406/14407 |
| The Rock | 78 → 302 | 407 | 14406/14407 |
| The Rock | 108 → 304 | 655 | 15574/15575 |
| The Rock | 109 → 305 | 165 | 13599/13600 |
| The Rock | 113 → 306 | 649 | 15564/15565 |
| The Rock | 114 → 307 | 165 | 13599/13600 |
| The Rock | 118 → 308 | 646 | 15512/15513 |
| The Rock | 119 → 309 | 165 | 13599/13600 |
| Steve Austin | 77 → 297 | 398 | 14416/14417 |
| Steve Austin | 78 → 298 | 398 | 14416/14417 |
| Steve Austin | 81 → 299 | 450 | 14620/14621 |
| Steve Austin | 108 → 303 | 655 | 15574/15575 |
| Steve Austin | 109 → 304 | 165 | 13599/13600 |
| Steve Austin | 113 → 305 | 661 | 15522/15523 |
| Steve Austin | 114 → 306 | 165 | 13599/13600 |
| Steve Austin | 118 → 307 | 649 | 15564/15565 |
| Steve Austin | 119 → 308 | 165 | 13599/13600 |
| Steve Austin | 124 → 309 | 165 | 13599/13600 |
| Undertaker | 77 → 304 | 386 | 14396/14397 |
| Undertaker | 78 → 305 | 386 | 14396/14397 |
| Undertaker | 109 → 307 | 165 | 13599/13600 |
| Undertaker | 113 → 308 | 649 | 15564/15565 |
| Undertaker | 114 → 309 | 165 | 13599/13600 |
| Undertaker | 118 → 310 | 646 | 15512/15513 |
| Undertaker | 119 → 311 | 165 | 13599/13600 |
| Undertaker | 124 → 312 | 165 | 13599/13600 |
| Kane | 77 → 312 | 404 | 14386/14387 |
| Kane | 78 → 313 | 404 | 14386/14387 |
| Kane | 108 → 315 | 655 | 15574/15575 |
| Kane | 109 → 316 | 165 | 13599/13600 |
| Kane | 113 → 317 | 649 | 15564/15565 |
| Kane | 114 → 318 | 165 | 13599/13600 |
| Kane | 118 → 319 | 646 | 15512/15513 |
| Kane | 119 → 320 | 165 | 13599/13600 |

### Catalog pair index

Every listed duration is in 30 Hz updates from the move timing CSV. Each
asset link gives the exact path for its catalog ID. Receiver placement
uses the catalog evidence label, with “none” for a missing entry.

| Files | Actor catalog ID and asset | Receiver catalog ID and asset | Actor / receiver updates | Placement |
| --- | --- | --- | ---: | --- |
| 13599/13600 | [`powerbomb-pin-04-part-2`](../../assets/animations/moves/grappling/front-grapple/powerbomb-pin-04-part-2.glb) | [`powerbomb-pin-04-part-2-target`](../../assets/animations/moves/grappling/front-grapple/powerbomb-pin-04-part-2-target.glb) | 30 / 30 | inferred from category (front grapple) |
| 14380/14381 | [`falling-back-drop`](../../assets/animations/moves/grappling/back-grapple/falling-back-drop.glb) | [`falling-back-drop-target`](../../assets/animations/moves/grappling/back-grapple/falling-back-drop-target.glb) | 66 / 74 | hypothesis |
| 14382/14383 | [`atomic-drop`](../../assets/animations/moves/grappling/back-grapple/atomic-drop.glb) | [`atomic-drop-target`](../../assets/animations/moves/grappling/back-grapple/atomic-drop-target.glb) | 121 / 119 | hypothesis |
| 14384/14385 | [`sleeper-hold-back-weak`](../../assets/animations/moves/grappling/back-grapple/sleeper-hold-back-weak.glb) | [`sleeper-hold-back-weak-target`](../../assets/animations/moves/grappling/back-grapple/sleeper-hold-back-weak-target.glb) | 26 / 26 | hypothesis |
| 14386/14387 | [`sleeper-hold-back-weak-part-2`](../../assets/animations/moves/grappling/back-grapple/sleeper-hold-back-weak-part-2.glb) | [`sleeper-hold-back-weak-part-2-target`](../../assets/animations/moves/grappling/back-grapple/sleeper-hold-back-weak-part-2-target.glb) | 29 / 29 | inferred from category (back grapple) |
| 14394/14395 | [`abdominal-stretch-back-weak`](../../assets/animations/moves/grappling/back-grapple/abdominal-stretch-back-weak.glb) | [`abdominal-stretch-back-weak-target`](../../assets/animations/moves/grappling/back-grapple/abdominal-stretch-back-weak-target.glb) | 44 / 44 | hypothesis |
| 14396/14397 | [`abdominal-stretch-back-weak-part-2`](../../assets/animations/moves/grappling/back-grapple/abdominal-stretch-back-weak-part-2.glb) | [`abdominal-stretch-back-weak-part-2-target`](../../assets/animations/moves/grappling/back-grapple/abdominal-stretch-back-weak-part-2-target.glb) | 29 / 29 | inferred from category (back grapple) |
| 14404/14405 | [`surfboard-stretch-back-weak`](../../assets/animations/moves/grappling/back-grapple/surfboard-stretch-back-weak.glb) | [`surfboard-stretch-back-weak-target`](../../assets/animations/moves/grappling/back-grapple/surfboard-stretch-back-weak-target.glb) | 29 / 29 | hypothesis |
| 14406/14407 | [`surfboard-stretch-back-weak-part-2`](../../assets/animations/moves/grappling/back-grapple/surfboard-stretch-back-weak-part-2.glb) | [`surfboard-stretch-back-weak-part-2-target`](../../assets/animations/moves/grappling/back-grapple/surfboard-stretch-back-weak-part-2-target.glb) | 29 / 29 | inferred from category (back grapple) |
| 14414/14415 | [`school-boy`](../../assets/animations/moves/grappling/back-grapple/school-boy.glb) | [`school-boy-target`](../../assets/animations/moves/grappling/back-grapple/school-boy-target.glb) | 43 / 43 | hypothesis |
| 14416/14417 | [`school-boy-part-2`](../../assets/animations/moves/grappling/back-grapple/school-boy-part-2.glb) | [`school-boy-part-2-target`](../../assets/animations/moves/grappling/back-grapple/school-boy-part-2-target.glb) | 15 / 15 | inferred from category (back grapple) |
| 14432/14433 | [`reverse-suplex-back-strong`](../../assets/animations/moves/grappling/back-grapple/reverse-suplex-back-strong.glb) | [`reverse-suplex-back-strong-target`](../../assets/animations/moves/grappling/back-grapple/reverse-suplex-back-strong-target.glb) | 73 / 73 | hypothesis |
| 14434/14435 | [`sideslam`](../../assets/animations/moves/grappling/back-grapple/sideslam.glb) | [`sideslam-target`](../../assets/animations/moves/grappling/back-grapple/sideslam-target.glb) | 85 / 78 | hypothesis |
| 14440/14441 | [`forearm-smash-back-weak`](../../assets/animations/moves/grappling/back-grapple/forearm-smash-back-weak.glb) | [`forearm-smash-back-weak-target`](../../assets/animations/moves/grappling/back-grapple/forearm-smash-back-weak-target.glb) | 34 / 46 | hypothesis |
| 14442/14443 | [`shin-breaker-01`](../../assets/animations/moves/grappling/back-grapple/shin-breaker-01.glb) | [`shin-breaker-01-target`](../../assets/animations/moves/grappling/back-grapple/shin-breaker-01-target.glb) | 101 / 93 | hypothesis |
| 14480/14481 | [`reverse-ddt-02`](../../assets/animations/moves/grappling/back-grapple/reverse-ddt-02.glb) | [`reverse-ddt-02-target`](../../assets/animations/moves/grappling/back-grapple/reverse-ddt-02-target.glb) | 65 / 57 | hypothesis |
| 14482/14483 | [`big-clothesline`](../../assets/animations/moves/grappling/back-grapple/big-clothesline.glb) | [`big-clothesline-target`](../../assets/animations/moves/grappling/back-grapple/big-clothesline-target.glb) | 33 / 35 | hypothesis |
| 14618/14619 | [`rear-naked-choke-back-strong`](../../assets/animations/moves/grappling/back-grapple/rear-naked-choke-back-strong.glb) | [`rear-naked-choke-back-strong-target`](../../assets/animations/moves/grappling/back-grapple/rear-naked-choke-back-strong-target.glb) | 66 / 66 | hypothesis |
| 14620/14621 | [`rear-naked-choke-back-strong-part-2`](../../assets/animations/moves/grappling/back-grapple/rear-naked-choke-back-strong-part-2.glb) | [`rear-naked-choke-back-strong-part-2-target`](../../assets/animations/moves/grappling/back-grapple/rear-naked-choke-back-strong-part-2-target.glb) | 30 / 30 | inferred from category (back grapple) |
| 14761/14762 | [`counter-groin-kick`](../../assets/animations/moves/grappling/counters/counter-groin-kick.glb) | [`counter-groin-kick-target`](../../assets/animations/moves/grappling/counters/counter-groin-kick-target.glb) | 54 / 49 | none |
| 14763/14764 | [`counter-elbow-strike`](../../assets/animations/moves/grappling/counters/counter-elbow-strike.glb) | [`counter-elbow-strike-target`](../../assets/animations/moves/grappling/counters/counter-elbow-strike-target.glb) | 40 / 45 | none |
| 14767/14768 | [`counter-grapple`](../../assets/animations/moves/grappling/counters/counter-grapple.glb) | [`counter-grapple-target`](../../assets/animations/moves/grappling/counters/counter-grapple-target.glb) | 35 / 35 | none |
| 14769/14770 | [`counter-russian-leg-sweep`](../../assets/animations/moves/grappling/counters/counter-russian-leg-sweep.glb) | [`counter-russian-leg-sweep-target`](../../assets/animations/moves/grappling/counters/counter-russian-leg-sweep-target.glb) | 67 / 67 | none |
| 15460/15461 | [`flury-reversal-2-of-4`](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-2-of-4.glb) | [`flury-reversal-2-of-4-target`](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-2-of-4-target.glb) | 39 / 42 | none |
| 15462/15463 | [`flury-reversal-3-of-4`](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-3-of-4.glb) | [`flury-reversal-3-of-4-target`](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-3-of-4-target.glb) | 123 / 137 | none |
| 15464/15465 | [`flury-reversal-4-of-4`](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-4-of-4.glb) | [`flury-reversal-4-of-4-target`](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-4-of-4-target.glb) | 52 / 52 | none |
| 15468/15469 | [`flury-reversal-1-of-4-hh`](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-1-of-4-hh.glb) | [`flury-reversal-1-of-4-hh-target`](../../assets/animations/moves/turnbuckle/front-grapple/flury-reversal-1-of-4-hh-target.glb) | 66 / 66 | none |
| 15510/15511 | [`foot-choke`](../../assets/animations/moves/turnbuckle/front-grapple/foot-choke.glb) | [`foot-choke-target`](../../assets/animations/moves/turnbuckle/front-grapple/foot-choke-target.glb) | 45 / 45 | none |
| 15512/15513 | [`foot-choke-part-2`](../../assets/animations/moves/turnbuckle/front-grapple/foot-choke-part-2.glb) | [`foot-choke-part-2-target`](../../assets/animations/moves/turnbuckle/front-grapple/foot-choke-part-2-target.glb) | 30 / 30 | none |
| 15520/15521 | [`10-punch`](../../assets/animations/moves/turnbuckle/front-grapple/10-punch.glb) | [`10-punch-target`](../../assets/animations/moves/turnbuckle/front-grapple/10-punch-target.glb) | 60 / 60 | none |
| 15522/15523 | [`10-punch-part-2`](../../assets/animations/moves/turnbuckle/front-grapple/10-punch-part-2.glb) | [`10-punch-part-2-target`](../../assets/animations/moves/turnbuckle/front-grapple/10-punch-part-2-target.glb) | 20 / 20 | none |
| 15532/15533 | [`eye-rake-on-ropes`](../../assets/animations/moves/turnbuckle/front-grapple/eye-rake-on-ropes.glb) | [`eye-rake-on-ropes-target`](../../assets/animations/moves/turnbuckle/front-grapple/eye-rake-on-ropes-target.glb) | 85 / 66 | none |
| 15558/15559 | [`mudhole-stomping`](../../assets/animations/moves/turnbuckle/front-grapple/mudhole-stomping.glb) | [`mudhole-stomping-target`](../../assets/animations/moves/turnbuckle/front-grapple/mudhole-stomping-target.glb) | 152 / 152 | none |
| 15560/15561 | [`walk-on-the-rope`](../../assets/animations/moves/turnbuckle/front-grapple/walk-on-the-rope.glb) | [`walk-on-the-rope-target`](../../assets/animations/moves/turnbuckle/front-grapple/walk-on-the-rope-target.glb) | 250 / 250 | none |
| 15562/15563 | [`knee-strikes`](../../assets/animations/moves/turnbuckle/front-grapple/knee-strikes.glb) | [`knee-strikes-target`](../../assets/animations/moves/turnbuckle/front-grapple/knee-strikes-target.glb) | 51 / 51 | none |
| 15564/15565 | [`knee-strikes-part-2`](../../assets/animations/moves/turnbuckle/front-grapple/knee-strikes-part-2.glb) | [`knee-strikes-part-2-target`](../../assets/animations/moves/turnbuckle/front-grapple/knee-strikes-part-2-target.glb) | 42 / 42 | none |
| 15572/15573 | [`shoulder-thrusts-turnbuckle-front-weak`](../../assets/animations/moves/turnbuckle/front-grapple/shoulder-thrusts-turnbuckle-front-weak.glb) | [`shoulder-thrusts-turnbuckle-front-weak-target`](../../assets/animations/moves/turnbuckle/front-grapple/shoulder-thrusts-turnbuckle-front-weak-target.glb) | 36 / 36 | none |
| 15574/15575 | [`shoulder-thrusts-turnbuckle-front-weak-part-2`](../../assets/animations/moves/turnbuckle/front-grapple/shoulder-thrusts-turnbuckle-front-weak-part-2.glb) | [`shoulder-thrusts-turnbuckle-front-weak-part-2-target`](../../assets/animations/moves/turnbuckle/front-grapple/shoulder-thrusts-turnbuckle-front-weak-part-2-target.glb) | 23 / 23 | none |
| 15598/15599 | [`super-ddt`](../../assets/animations/moves/turnbuckle/front-grapple/super-ddt.glb) | [`super-ddt-target`](../../assets/animations/moves/turnbuckle/front-grapple/super-ddt-target.glb) | 87 / 95 | none |
| 15600/15601 | [`superplex`](../../assets/animations/moves/turnbuckle/front-grapple/superplex.glb) | [`superplex-target`](../../assets/animations/moves/turnbuckle/front-grapple/superplex-target.glb) | 78 / 88 | none |
| 15602/15603 | [`superplex-reversal-1-of-3`](../../assets/animations/moves/turnbuckle/front-grapple/superplex-reversal-1-of-3.glb) | [`superplex-reversal-1-of-3-target`](../../assets/animations/moves/turnbuckle/front-grapple/superplex-reversal-1-of-3-target.glb) | 41 / 43 | none |
| 15604/15605 | [`superplex-reversal-2-of-3`](../../assets/animations/moves/turnbuckle/front-grapple/superplex-reversal-2-of-3.glb) | [`superplex-reversal-2-of-3-target`](../../assets/animations/moves/turnbuckle/front-grapple/superplex-reversal-2-of-3-target.glb) | 45 / 45 | none |
| 15606/15607 | [`superplex-reversal-3-of-3`](../../assets/animations/moves/turnbuckle/front-grapple/superplex-reversal-3-of-3.glb) | [`superplex-reversal-3-of-3-target`](../../assets/animations/moves/turnbuckle/front-grapple/superplex-reversal-3-of-3-target.glb) | 108 / 108 | none |
| 15630/15631 | [`super-rb-turnbuckle-front-strong`](../../assets/animations/moves/turnbuckle/front-grapple/super-rb-turnbuckle-front-strong.glb) | [`super-rb-turnbuckle-front-strong-target`](../../assets/animations/moves/turnbuckle/front-grapple/super-rb-turnbuckle-front-strong-target.glb) | 90 / 70 | none |
| 15698/15699 | [`super-back-drop-turnbuckle-back`](../../assets/animations/moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back.glb) | [`super-back-drop-turnbuckle-back-target`](../../assets/animations/moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back-target.glb) | 123 / 97 | none |
| 15700/15701 | [`super-back-drop-turnbuckle-back-reversal`](../../assets/animations/moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back-reversal.glb) | [`super-back-drop-turnbuckle-back-reversal-target`](../../assets/animations/moves/turnbuckle/back-grapple/super-back-drop-turnbuckle-back-reversal-target.glb) | 27 / 27 | none |
| 15704/15705 | [`reverse-frankensteiner-reversal`](../../assets/animations/moves/turnbuckle/back-grapple/reverse-frankensteiner-reversal.glb) | [`reverse-frankensteiner-reversal-target`](../../assets/animations/moves/turnbuckle/back-grapple/reverse-frankensteiner-reversal-target.glb) | 52 / 52 | none |
| 15706/15707 | [`forearm-smash-turnbuckle-back`](../../assets/animations/moves/turnbuckle/back-grapple/forearm-smash-turnbuckle-back.glb) | [`forearm-smash-turnbuckle-back-target`](../../assets/animations/moves/turnbuckle/back-grapple/forearm-smash-turnbuckle-back-target.glb) | 53 / 70 | none |
| 17162/17163 | [`historic-back-drop`](../../assets/animations/moves/special/historic-back-drop.glb) | [`historic-back-drop-target`](../../assets/animations/moves/special/historic-back-drop-target.glb) | 109 / 113 | none |
| 17164/17165 | [`hip-push-escape-from-a-throw`](../../assets/animations/moves/special/hip-push-escape-from-a-throw.glb) | [`hip-push-escape-from-a-throw-target`](../../assets/animations/moves/special/hip-push-escape-from-a-throw-target.glb) | 103 / 103 | none |
