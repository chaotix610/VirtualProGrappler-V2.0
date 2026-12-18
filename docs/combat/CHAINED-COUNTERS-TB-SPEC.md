# Whip catches, chained grapples and turnbuckle counters

**Status: integrated (`CT-D1..CT-D9` approved and merged 2026-12-18, `35d77a41` / `e46f3392`, [decision log §54](IMPLEMENTATION-DECISIONS.md#54-item-3-batch-5-combat-slices-integrated-stage-b-153-rope-roll-out-ra-d8-whip-catches-9192--chained-handoffs--perch-grabs-136137-ct-d1d9-and-cpu-ai-opt-in-for-batch-34-moves-cpu-d1d8--2026-12-18)).** The [evidence packet](../animations/chained-counters-tb-packet.md) contains the source selectors, clip identities, measured seams and read-only checks. The [machine-readable evidence](../animations/chained-counters-tb-packet/analysis.json) supplies the exact placement rows.

| Source states | Evidence at the baseline | Proposed Singles treatment |
| --- | --- | --- |
| `91/92` | Standing catches use the even slot's solo actor clip in `80`, then the paired throw from slot +1, master +2. Every playable assignment has clips. No whip catch connects at HEAD. | Add `91/92` for approved throws. Defer the running-grapple block route. |
| `93/94`, `95/96` | The source uses separate IDs. VPG already runs the chain selections and giant handling through `85/86` with engagement kind `chained`. Nine records have measured receiver-placement improvements. | Keep playback, ownership and RNG. Fit nine handoffs. Keep the face-down pick-up back hold. |
| `102/103` | Slot 107 is empty for all 64 reference wrestlers. Slots 108/109 are a front-turnbuckle grapple and its reversal. | Close for Singles. |
| `136/137` | Slots 141/142 are standing grabs on a turnbuckle opponent. Three pairs cover all 23 wrestlers. Their first receiver poses fit VPG's perches. | Add a stable-perch route. Approve arena clearance separately for each pair. |
| `208/209` | The setter is Run in `81` with mode check `0x8011C5AC == 2`. The named receiver sample is “Against the cage wall.” The mode mapping and specific take remain untraced. | Defer the cage-linked route to Item 2. Preserve current lock-up inputs. |

## Decisions awaiting approval

### CT-D1 · Human standing whip catch selection

Use fresh A by a human in standing state `1` with no engagement or weapon. Take the current focus if it is an available, unengaged runner in state `3` on the same ring mat and closing on the actor. Capture the prospective runner at the press within 150 cm horizontally and within 80° from the grabber's forward direction. Keep that target through the tap/hold decision and preserve the existing B diversion. These acquisition limits and the closing check are VPG design.

| Runner at selection | A released before eight updates | A held at least eight updates |
| --- | --- | --- |
| Voluntary, facing the grabber with yaw difference at least `1821 × 360 / 4096°` | 86 → 87 | 88 → 89 |
| Normal whip | 86 → 87 | 88 → 89 |
| Strong whip | 90 → 91 | 92 → 93 |

Revalidate whip category, closing direction, yaw eligibility and the bodies at connection. A voluntary runner outside the source angle remains eligible for the ordinary grab path. In Special!, propose a fresh direction from neutral as the tilt input. With capability 94 and a closing whipped runner it starts `94 → 95`, subject to the same surface, aim and contact checks. Give a simultaneous A/B action its existing priority. The L block of a running grapple via state 107 and slot 90 awaits the running attempt at state `80` step 8, where the ordinary moves use slots 104/105. The ordinary front L block retains `108/109`.

The human gate applies to the new entries in CT-D1 and CT-D4. Existing chained moves can still occur for both control types. M10-08 sampled no scripted-human inputs for the new routes and no chained starts.

### CT-D2 · Catch contact and atomic throw entry

Play only the even slot's actor file in `80`. Use the file's gameplay `t3..t4` window and deterministic update order. Check horizontal hand-to-pelvis, upper-body or head contact with the existing animated hand-radius formula in `frontLockup.ts` and the 96 cm pelvis cap. Also check the swept relative hand and target segment during the contact window, so a fast runner can connect between updates. Take the first valid contact. The packet's best sample is a seam measurement.

Preflight both throw files, receiver placement and selected ending before mutating either body. Preserve the actor's drawn horizontal pelvis across the switch to throw sample 0. Compute the receiver's first pelvis using the approved actor-frame placement. Require at most 45 cm horizontal and 15 cm vertical receiver adjustment, with the initial root adjustment staying on the same side of every ring boundary and clear of the post. These limits are VPG design. Apply the existing render-only entry blend to both members. Clear the captured wrestler's run/whip/rebound transients on successful entry and begin `91/92` together. Use shared paired boundary handling, push exclusion and the existing same-update safeguards.

A target that leaves the check window or fails the placement fit leads to `80 → 48 → 1`, with the runner's route and flags intact. An unavailable or deferred throw is ineligible at selection. The underlying standing-grab or Special direction behavior handles that input.

### CT-D3 · Throw placements and ending readiness

Apply the 25 throw receiver placements as hypotheses. Candidate masters for the first playable group are `3182, 3192, 3212, 3262, 3282, 3312, 3332, 3412, 3462, 3492, 3512`. These have medium placement confidence and an ordinary release or direct link. Check the resolved master and record against the allow-list. A first-group candidate that fails contact at its measured placement or cannot preflight its ending stays gated for review.

Use `PairedMoves` completion and `attackEnding` with the exact timing-row turn and location. Apply effects once on shared completion. Standing releases use `48`. For end code 2, use the existing pelvis-preserving kneel rise through `48/12157`. Lying actors `14897`, `14928` and `15724` go to `49`. Lying receivers use the authored posture and shared knockdown/recovery path. Record 574 links to the performer's own resolved slot 70, with its existing giant fallback if required. Preflight that selected link.

Hold the 13 low-confidence throws for placement review. The Double Handed Choke Lift also waits for its hold seam despite its medium fit. Five continuations need their loader-allocated slot and an approved `Mat.prepareHold` handoff. Four receiver continuations lack placement. Choke Lift already has a placement and still shows a 48.0 cm receiver seam before handoff adjustment. Lou Thesz Press Knuckle, record 504, separately needs an ending or follow-up trace. Both codes are 0, it has no resolved continuation and its gap to standing at the CSV turn is 45.7/64.0 cm (actor/receiver).

### CT-D4 · Standing grab on a stable perch

Use A by a human standing on the ring mat against an available target in state `10` step 3 at a live corner. Offer it within 80° of the actor's forward direction and within 110 cm horizontally of the perch pelvis. Compare the target's yaw with the inward diagonal of that corner. A wrapped difference below 90° selects the standing attacker's slot 141. At 90° or above use 142. This is a direct grab with zero reversal rolls and no lock-up pick window.

Use the ordinary standing attempt clock and window. At contact solve the first receiver pelvis against the live perch. Let `H` be that live pelvis, `qR0` the incoming receiver's pelvis offset, and `t` and `Δψ` the approved placement in engine units. With the live perch yaw `ψR`:

```text
receiverRoot = H − rotate(qR0, ψR)
actorYaw = ψR − Δψ
actorRoot = receiverRoot − rotate(t, actorYaw)
```

Approach that actor root once from contact, at up to 6 cm/update in XZ for at most 10 updates. Require the desired root height to match the mat within 3 cm, the actor's first pelvis inside both rope planes, and at least 43.8 cm horizontal clearance from the rope corner. The receiver stays on its live perch until commit. Recheck perch identity, geometry and availability before activation. A lost perch, interrupted approach or unreachable fit ends in the normal miss. The approach and eligibility bounds are VPG design.

Enter `136/137` in one update and keep the receiver pelvis continuous in all axes. Use render-only entry easing and an anchored paired boundary for the approved arc, then CT-D3 endings. Earlier state-10 steps and protected states retain their existing eligibility. The source's dive windows `121–125` and `149` step 3 need a separate VPG state and fit review.

### CT-D5 · Fit nine existing chained handoffs

Keep `85/86` playback, `chained` engagement, the performer's moveset, weak and strong groups and existing giant rolls. Slots `73–76` and `77–80` use the same draw within their group. Select the override by source record and requested link on the normal, unswapped handoff only, for a measured destination. Giant fallbacks `159/161`, reversals `160/162` and defender-led branches keep their existing placements. Use the same resolution for preflight and activation without extra draws. Keep the four GP-D7 entries for link 183.

Records 574 and 835 keep their slot-70 placements. Record 856 keeps its direct slot-81 route. Keep PS-D7's `56/57 → 81/82` face-down handoff. The state-57 setter hint identifies a possible destination in `95/96`. It supplies no branch, strength, move owner or sampled handoff.

### CT-D6 · Review perch clearance per pair

Apply the three receiver rows verbatim. First enable Throw `15720/15721` on arena corners whose mat entry and landing can pass preflight. Test all four corner rotations in production arena geometries. Permit the perched receiver and Throw's first receiver samples to sit slightly beyond the rope planes within the active corner.

Hold Rack Em Up `15722/15723` and Super Back Drop `15724/15725` for game-mesh review. Rack Em Up's actor reaches 42 cm beyond the rope plane. Super Back Drop's receiver passes 4.6–7.0 cm from the post axis. Joint clearance and body-to-body BVH overlap leave actual post-to-mesh clearance open. Unapproved arena or clip combinations produce a normal miss, including edited arenas. Record the accepted contact and guard when approving more combinations.

### CT-D7 · Close 102/103 for Singles

Keep slots 108/109 in the standing turnbuckle lock-up table. State 107 is the ordinary L block and has a different meaning from moveset slot 107. Leave `102/103` unavailable for standing and perched targets. Reopen on a source selector and verified pair identity.

### CT-D8 · Defer 208/209 to Item 2

The cage option `0x10000` in the match rules and mode value `2` in the Run setter come from separate source rows. The cage export contains multiple matching takes with no verified state-to-file mapping. Keep the existing Singles Run, C-Right/Test of Strength and standing, corner and apron lock-up selectors.

### CT-D9 · Preload and certify the candidates

Resolve candidates from the owner's moveset for roster and edited wrestlers. Load even-slot actors, odd-slot pairs, allocated continuations, immediate direct links and 141/142 pairs at startup. Include the deferred candidates so their catalog resolution can be certified with the same loader. Deduplicate IDs and use synchronous playback lookup. Expect 811 → 910 distinct files, 19–23 added per wrestler, and 557 → 601 for the largest directed pair (Andre vs Benoit). All 137 candidate files currently resolve. See `measured.engine.preload.per_wrestler` for file sets.

## Integration contract

### Data

- Apply `proposed_data["data/animations/animations.json"].set_placement` to its 28 receiver entries. Match file and catalog ID, then copy the placement object verbatim. Keep `status: "hypothesis"`. The sibling confidence field records evidence quality. Keep `raw` absent for inferred placements and verify the embedded ID, role and pairing.
- Use the existing resolved masters, records and timing adapters. Exclude even-slot receiver fields from catch playback and catch-specific preloads. The current catalog resolves the listed clips without file-map backfills. Gameplay clocks come from timing rows.
- Copy the nine chained overrides into the `src/data/combat/pairedHandoffs.ts` pattern, by source record and requested link. Convert translation metres to centimetres once and use the supplied yaw. The quaternion and confidence remain in the JSON evidence.
- Add the three proposed `ACTOR_LYING_FILES` entries. Keep the gameplay allow-list and arena scope explicit and checked against the resolved master. Mark approved source stand-ins with `// UNVERIFIED: CHAINED-COUNTERS-TB-SPEC CT-Dn` at the implementation point.

### Source

- Route A and Special direction through existing standing input wiring (`StrikeInput`, `Grapples`, `StrikePreview`). Use one attempt and contact pass per update. Give runners and perches their own checks. Preserve ordinary grab contact, B diversion, L block, dazed responses, floor/apron rules and human ground grabs.
- Register paired `91/92` and `136/137` using the existing paired-state machinery. Preflight the owner, pair, placements and actual ending. Commit roots, previous transforms, playback and ownership together. Preserve one advance per member per update. Use the existing resource diagnostics. An ordinary fit or eligibility rejection misses without changing the target.
- Scope entry rebase, render blend and anchored corner playback to these routes. Keep gameplay poses authoritative, use paired push exclusion and return to ordinary boundaries and recovery on completion.
- Wire CT-D5 in `Reversals.prepareChainedLink` and `canExecuteChainedCandidate`. Both paths must resolve the same override. Preserve RNG order, giant and direct-link ownership semantics and the existing GP-D7 link handling in `strikeCombat.ts`.
- Dispatch through `attackEnding` and the existing pair completion hooks. Resolve slot 70 and its giant fallback before enabling record 574 for the actual opponent. Deferred endings remain gated at entry. Update `strikeClipFiles` and the current move preflight used by Singles and the Match Dev Tool. Rebuild the state map from implemented states and edges after integration.

### Unit tests

- Exercise the five catch slots, the eight-update and voluntary yaw boundaries, Special direction from neutral and existing priority. Test first contact inside `t3..t4`, a swept crossing, off-axis and exiting runners, and loss of whip eligibility. Assert a miss preserves the runner's timing and a successful human catch clears it. Cover ordinary and CPU behavior.
- Drive real clips into `91/92` with both wrestler orders and multiple headings. Assert synchronized one-turn playback, actor pelvis continuity, bounded receiver adjustment, one paired hit, no reversal roll and the `48`, kneel, `49` and link-70 endings. Cover missing resources, unavailable records and edited movesets. Add specific pin/hold ending cases when those routes are approved.
- Cover both perch yaw branches, four corner rotations, state-10 protection, ring-only entry, lost perch, approach bounds and denied geometry. Assert anchor continuity, paired ownership and authored release postures. Verify that unapproved arena and clip combinations miss.
- For each of the nine chain source records, verify the scoped transform via the real paired handoff. Cover fallback and reversed starts, both strength groups, both slots 70/81, old GP-D7 records and PS-D7's face-down back hold. Assert original RNG usage and the seam bounds in packet §6.
- Update the 529 directed Singles certificates with the preloads and placement coverage. Check real catalog and timing resolution for catch, throw, continuation and perch files, including files withheld from gameplay. Keep negative coverage for `102/103`, `208/209`, the running-grapple block branch and the source-only dive windows.

### Browser tests

Use real inputs in `tests/browser-combat/` and inspect WebGL plus combat snapshots. Show a normal and strong whip catch, a miss followed by continued running, and the Special catch into slot 70. Capture entry, impact, ending and recovery. Assert zero clip gaps, a single effect and legal positions. Include a kneeling or lying attacker ending and both wrestler orders.

Drive A against the stable inward perch for Throw at different corner headings. Capture the perched pelvis, post/rope crossing, finish and recovery. Require a close view of the game mesh at each accepted type of post and rope geometry for Rack Em Up and Super Back Drop before enabling them. Check misses for protected and withheld targets. Cover the existing front L-block counter and standing front C-Right Test of Strength.

### Gate

- Pass `npm run typecheck` and `npx vitest run --maxWorkers=2`. Baseline is 1,717 tests in 84 files, with 110 deterministic M10-08 replays and 529 certificates. Report new totals and account for every changed startup file count.
- Keep the unchanged M10-08 assertions and replay inputs. The baseline sampled 394,150 updates with no scripted-human candidate presses and no chained starts. Require deterministic outcomes and unchanged CPU RNG usage.
- Run `npx vite build --outDir <temporary dir> --emptyOutDir` and serve that output to the production Chromium suite. Run `npm run test:browser:combat` against the dev server. Baselines are 24 production and 79 development combat cases. Preserve strict placement diagnostics, import boundaries, zero production `grappleResources.ts` callers, zero legacy AKI GLB references and the lazy production entry. Check that tracked `dist/` stays clean.
- Reproduce the packet at its evidence commit. Its engine and replay probes describe the audited baseline behavior.

## Open questions

1. **CT-D1/CT-D2.** Approve the human launch gate, fresh Special direction and proposed contact/snap bounds? Should held-A selection restart when a runner changes category during the eight-update decision? The source handler still needs a clock, damage and contact-order trace.
2. **CT-D3.** Which low-confidence throw fits pass an in-play mesh review? Shoulder Back Toss, the two short leg-grip throws and the large Lou Thesz Press Pin and Mountain Bomb entry seams need attention. Trace record 504's finish and fit each deferred continuation from its outgoing world pose.
3. **CT-D4/CT-D6.** Approve the approach and authored rope crossing for Throw? Rack Em Up and Super Back Drop need mesh-level post clearance or an approved overlap. Earlier climb and pre-takeoff grabs need a separate fit.
4. **CT-D5.** Should a later slice rebase the chained actor's pelvis, fit individual slot-70 targets, or replace PS-D7's back hold with an immediate face-down chain? Trace state 57's selector and measure that specific seam first. Separate source handler exits for `93/94` and `95/96` also remain open.
5. **CT-D7/CT-D8.** A `102/103` selector and paired identity can reopen that closure. Item 2 needs the mode trace, cage take, timing, placement, selector and geometry before exposing `208/209`.
