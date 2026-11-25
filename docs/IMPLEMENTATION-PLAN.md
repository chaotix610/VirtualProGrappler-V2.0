# Implementation and agent delegation plan

Prepared **2026-10-26** from the [handoff](HANDOFF.md),
[Blueprint §10](combat/HFSM-BLUEPRINT.md#10-build-order-vpg-design),
[settled decisions](combat/IMPLEMENTATION-DECISIONS.md#1-settled-decisions),
open source contracts and the current uncommitted changes. This is a work
allocation plan; future tasks and proposed rules below are not implemented or
approved merely by appearing here.

**Status 2026-10-27:** package A's integration gate has passed
([decision log §22](combat/IMPLEMENTATION-DECISIONS.md#22-counter-handoff-validation--2026-10-27)).
The handoff jump is authored in the source clips, and the test now checks it
exactly; the full suite (431), typecheck and a temporary build pass. A's
Blender evidence is done
([§23](combat/IMPLEMENTATION-DECISIONS.md#23-blender-handoff-check--2026-10-27)):
the 15023 hold's overlap at P2 is an accepted known limitation. Browser
validation (F) stays open. Next: B (Opus) and C (coding). The starting point
below records the plan's original 2026-10-26 state.

**Status 2026-11-04:** package A remains closed, and its package-F
browser/runtime slice now passes
([decision log §24](combat/IMPLEMENTATION-DECISIONS.md#24-combat-browser-gate--2026-11-04)).
The separate development-server Chromium target drives real virtual-pad input
through the 180 parry into the automatic Austin Punch link, then the reviewed
15020/15021 counter into 15022/15023 states 72/73. It checks WebGL startup,
renderer startup, assets, exact reviewed transforms, one-time effects, network
failures and the strict missing-grab boundary. This is package F's first slice;
F remains open for the ordinary-grapple, break-off and recovery flows after
B–E supply their missing
contracts. The renderer still shows debug skeletons, so skinned-mesh alignment
is not established. The current integrated worktree passes 438 unit tests in
35 files, typecheck, a temporary production build and the hardened combat
Chromium test. Package C's audit/resource draft and seven tests are present in
that baseline; C still needs integration review and has no production caller.
Package B's source-backed contact/setup/release packet remains the blocker for D.

**Status 2026-11-23:** package B's evidence is delivered in the
[grapple source packet](animations/grapple-source-packet.md)
([decision log §25](combat/IMPLEMENTATION-DECISIONS.md#25-grapple-source-packet--2026-11-23)).
The user approved its recommended stand-ins the same day: lock-up placement
`[0, 0, 0.63]` m / 180°, a 30-update loop, the immediate 11907/11908 release,
grabber-turns/receiver-slides positioning and the mesh-calibrated contact band.
**B is closed.** At the user's request, the same session then implemented
**D's first slice**
([decision log §26](combat/IMPLEMENTATION-DECISIONS.md#26-first-ordinary-grapple-slice--2026-11-23)):
real input goes grab → front lock-up → six positioning updates → pick →
ordinary move, or → R/timer release. Unsupported variants keep their named
gaps. The combat Chromium gate (F) covers the new path. Next: **E**. Its
recovery selectors are now the first pause after a lock-up move.

**Status 2026-11-23 (E):** at the user's request the same session produced
the [recovery source packet](animations/recovery-source-packet.md) and
integrated it ([decision log §27](combat/IMPLEMENTATION-DECISIONS.md#27-recovery-integration--2026-11-23)).
The user approved every recommended stand-in (lying pose by entry end code,
two-phase get-up, dazed/doubled-over pairs on the stun timer, always 79,
force-15 off, no-op type-7 success, existing blocker queries) and a
data-boundary fix for the CSV end-turn sign. The E gate passes: repeated
real-input grab → move → lying → get-up → control runs identically across
runs, with real clips and formula-checked get-up clocks; strike staggers
recover through 51. The combat Chromium gate follows the get-up to standing.
**E is closed for in-ring recovery**; tree of woe (52), state 153 and the
get-up variant selectors remain open. Next: the milestone-8 rule review that
gates G, C's integration review and a back-grapple slice. Sol should review
D and E together.

**Status 2026-11-24:** at the user's request this session did both reviews.
**M8 rules** ([decision log §28](combat/IMPLEMENTATION-DECISIONS.md#28-milestone-8-rule-review--2026-11-24)):
the user approved every recommended option. Pin kick-out and submission
escape end strictly below zero; the escape uses the confirmed health formula
once at hold entry (the contrary prose is corrected); rope breaks need contact
with an in-ring rope; only a wrestler in 49 is a ground-grapple or rollover
target (`UNVERIFIED`, a stand-in for the untraced `+0x80` bit 0x1). Only the
last rule changed code. G's rule gate is clear; its selector packets remain.
**C** ([§29](combat/IMPLEMENTATION-DECISIONS.md#29-package-c-integration-review--2026-11-24))
is closed. It stays audit-only, its ending parity is tested against the
runtime resolver, and its catch-all is narrowed to a typed
`MissingContinuationError`. Next: a back-grapple source packet (B-style
evidence for 73–80 and the back lock-up), then its integration slice.

**Status 2026-11-24 (back slice):** the
[back-grapple source packet](animations/back-grapple-source-packet.md) and its
integration are done ([decision log §30](combat/IMPLEMENTATION-DECISIONS.md#30-back-grapple-slice--2026-11-24)).
The user approved all seven recommended choices: the 0.47 m / 0° back-hold
loop 11909/11910, the 11911/11912 release, the front contact band and mirrored
positioning, fitted placements for the eight back counters, enabling chained
links with their handoff pop as a known limitation, the owner's moveset and
95/96 for chained back grapples. The packet also found that the approved t9
swaps pop 22–36 cm, an engine-wide continuity question to settle with
renderer blending or a rule. The combat browser gate does not yet drive a
back hold (an F extension). Next: G's selector packets, the continuity
decision and the turnbuckle/apron packets.

**Status 2026-11-24 (G, part 1):** the
[mat source packet](animations/mat-source-packet.md) is delivered and its
placement-free part integrated ([decision log §31](combat/IMPLEMENTATION-DECISIONS.md#31-mat-source-packet-and-release-slice--2026-11-24)).
The user approved an immediate hold/pin release (receiver posture read from
his pose, amended after finding that 133 of 138 hold loops end on code 0), a
4-unit rope crawl and a preview-only referee count; real-clip tests drive a
back-hold submission to its escape, a pin to its kick-out and a worn-down
opponent to the third count. The packet also found that the catalog's 0/0
ground-move placement is unreliable (the Choke Hold chokes the feet), and
the shared rollover/pin-cover pairs are unplaced. **Next (Opus / Blender):**
G part 2, a mesh placement review of the preview's 26 ground records and the
rollover, pin-cover and pick-up pairs, with the 70 setup motion and the
approach selectors proposed alongside; then integration of ground setup,
rollover and drag (done 2026-11-24 except the drag; see below). The continuity decision and turnbuckle/apron packets
follow.

**Status 2026-11-24 (G, part 2):** the
[ground placement review](animations/ground-placement-review.md) is delivered
([decision log §32](combat/IMPLEMENTATION-DECISIONS.md#32-ground-placement-review--2026-11-24))
and **approved** (all four recommendations): one placement per slot category
for the 26 preview records (the attacker 0.3–0.8 m outside the end he is at), a
pelvis re-anchoring rule at continuation starts (the attacker now jumps 26–195
cm when a hold loop starts), 12168 as the 70 setup with the attacker moved to
the start spot, and the rollover/pin-cover/pick-up placements before
integration (rollover pass preliminary: side approaches fit best). The coding
owner's changes are listed in its `manifest.json`. The shared-pair review
followed the same day (rollover from the 70 spots, cover and pick-up
placements); the user approved decisions 5–7 and the slice was integrated
([decision log §33](combat/IMPLEMENTATION-DECISIONS.md#33-ground-grapple-and-rollover-integration--2026-11-24)):
ground grapples and the rollover play in the sandbox, and continuation starts
re-anchor the attacker. **Next:** extend F to a ground grapple and rollover,
spot-check roster-wide ground placements, then decide the drag and whether
physics may push one member of a paired move.

**Status 2026-11-24 (F, ground slice):** the combat Chromium gate now drives
the ground slice through real input
([decision log §34](combat/IMPLEMENTATION-DECISIONS.md#34-ground-grapple-browser-gate--2026-11-24)).
A second spec stages Rock's Shoulder Breaker in mid-ring, then A plays the
12168 setup, Armbar 02 and its submission loop to the release, and C-Left
plays the rollover to Austin's get-up. Near the +x rope the same moves show
the push-out question again (a lying receiver pushed 6.6 units, the hold
broken on rope contact). F still does not drive a back hold, a crawl or the
referee count. **Next:** the roster-wide ground placement spot check, then
the drag and push-out decisions.

**Status 2026-11-24 (G, roster spot check):** done and applied
([review section](animations/ground-placement-review.md#roster-spot-check),
[decision log §35](combat/IMPLEMENTATION-DECISIONS.md#35-roster-ground-placement-spot-check--2026-11-24)).
All 45 unreviewed roster ground receivers start in exactly their category's
pose; a calibrated capsule screen over all of them and mesh sheets for 24
support the category placements, and no category optimum moves beyond ±0.2 m.
The 45 receivers and 36 continuation receivers carry their placements; the
Goku-Raku Stretch overlap is a known limitation. A new engine question came
up: part-1 and loop end turns are applied at continuation handoffs and loop
wraps, but Ultimate Punching's loop is authored without its −146.6° turn (nine
roster continued moves carry turns, Austin's Knee Strikes 01 among them).
**Next:** the end-turn decision, then the drag and push-out decisions, then
pick-up (56).

**Status 2026-11-24 (end turns):** the user approved the recommended rule
and it is implemented
([decision log §36](combat/IMPLEMENTATION-DECISIONS.md#36-end-turns-on-continued-moves--2026-11-24)):
a part 1 that hands off to its hold or pin loop applies no end turn, loops
apply none on a wrap, and the immediate release applies the loop's turn once.
All nine turned continued moves were checked first. Ultimate Punching's
continuation is placed, so every roster ground placement is now in the catalog.
Unit suite, typecheck and both combat Chromium specs pass. **Next:** the drag
and push-out decisions, then pick-up (56).

**Status 2026-11-25 (G, drag and push-out):** the
[drag source packet](animations/drag-source-packet.md) found the drag clips
(12326–12357) in the unidentified pool by motion, fitted them with the mesh
check, and the user approved all four recommendations
([decision log §37](combat/IMPLEMENTATION-DECISIONS.md#37-ground-drag-and-paired-push-out--2026-11-25)).
The drag plays in the sandbox by posture × end, cycle by cycle while C-Left is
held, and engaged pairs leave walls as a unit. Unit suite (523 / 509, the same
14 unrelated failures), typecheck and all three combat Chromium tests pass;
the gate now drives a real-input drag. **Next (Opus / Blender):** pick-up (56):
review steps 4–5 and the approach selector, then integrate with the recorded
step-1 placements.

**Status 2026-11-25 (G, pick-up):** the
[pick-up source packet](animations/pick-up-source-packet.md) showed the chains
branch (lift → pull or half; pull → stand-up or counter) and the user approved
all four recommendations
([decision log §38](combat/IMPLEMENTATION-DECISIONS.md#38-pick-up-5657--2026-11-25)).
Pick-up plays in the sandbox through the new `pickUp.ts`; unit suite (538 /
524, the same 14 unrelated failures), typecheck and all four combat Chromium
tests pass, the gate now including a real-input pick-up. **G is closed** except
for items owned elsewhere: the generic pin cover (milestone 9's dives), the
pick-up's corner outcomes (24, 52) and the director's referee count. **Next:**
milestone 9 (H), starting with its geometry and transit source review, or the
F extensions still open (back hold, crawl, referee count).

**Status 2026-11-25 (F):** the combat Chromium gate now drives the back hold
and its release, a submission crawl into a rope break and the referee's three
counts ([decision log §39](combat/IMPLEMENTATION-DECISIONS.md#39-combat-browser-gate-back-hold-crawl-and-referee-count--2026-11-25));
seven tests in three specs pass. The sandbox gained a hold/pin clock readout and
a "Debug: wear down" staging aid (user-approved). **F covers every integrated
slice.** Next: milestone 9 (H), or a development practice-match prototype if the
user chooses (skinned rendering, an opponent, gap tolerance, a dev director).

## Recommendation

Use **GPT-6.1 Sol Extra High** for TypeScript integration, source-table joins,
deterministic tests and browser validation. Use **Claude Opus 5.5 Extra High
with Blender MCP** for animation identity, mesh contact, placement and
continuation reviews. This assignment follows the work and tool access; it
does not depend on a comparative model benchmark.

Keep one coding owner and one animation-evidence owner. Run their independent
work in parallel, then integrate one reviewed packet at a time. Preserve
Blueprint order: review C while B produces the missing evidence, then make
ordinary grappling and recovery usable before expanding the mat and ring
positions.

Claude's package-C draft is already in the shared worktree. Continue exchanging
bounded review/evidence packets under the ownership rules below; package B
still requires Blender-enabled animation review.

## Historical starting point (2026-10-26)

This section preserves the baseline from which the packages were assigned.
The live status above and dated decision-log checkpoints supersede it.

- Persistence **S1–S3 is implemented**. Do not restart it. S4 waits for an
  approved Create-a-Wrestler contract; S5 waits for playable modes and their
  result/director rules.
- Combat milestones **1–3, 6 and the existing milestone-7 slice** are
  implemented. Milestones 4, 5 and 8 have working cores with remaining
  integration, source or validation gaps. No complete match runs yet.
- The user has **approved** 15021's reviewed overlap compromise
  `[-0.1, 0, 0.8]` m at 180° and the derived 15023 hold placement
  `[0.28, 0, -0.55]` m at 180°. Both are already in the uncommitted catalog as
  `hypothesis`. All 60 counter assignments for the first four profiles now
  have placement. Do not ask for this approval again.
- That change is **not yet validated as a complete slice**. The new
  `strikeClips.test.ts` continuity test currently fails its blanket <3 cm
  all-joints assumption. At yaw 0, the receiver changes by at most **2.94 cm**
  and the actor by **7.17 cm** at the handoff; the actor body transform does
  not move at the handoff. Both part-1 clips have gameplay length 35 and 34
  baked half-frames, and transition at frame 34. Determine the source of the
  pose difference before choosing the correct regression assertion. This is
  an observation, not a reason to change approved placement or gameplay clocks.
- **427 unit tests / 34 files and 13 production Chromium tests** are the last
  documented full baseline, before this worktree change. They are not a fresh
  pass for the current tree. The production browser tests cover persistence
  and arenas; combat is development-only in `src/ui/App.vue`.

## Work packages and dependencies

|Order / package|Owner|Concrete deliverable|Dependency and completion gate|
|---|---|---|---|
|**A — Finish the approved counter slice**|Complete|Reviewed 15021/15023 catalog/test changes, authored-jump explanation and dated status records|Closed 2026-10-27 by the headless/full-suite/typecheck/build gate; the A-related package-F browser slice passed 2026-11-04|
|**B — Grapple source packet**|Opus / Blender|Review 11892/11893 and 11905/11906 plus evidenced lock-up/release candidates; numeric identity, paired placement, root-motion/pose continuity and confidence report|Closed 2026-11-23: the [grapple source packet](animations/grapple-source-packet.md) and the user-approved stand-ins (decision log §25) supply contacts, lock-up setup and the front release; other variants remain explicit gaps|
|**C — Grapple loading and contract preparation**|Closed 2026-11-24 (this session's integration review; Sol may review with D/E)|Audit selected ordinary grapple, reversal and continuation resources; prepare explicit numeric loading/preflight and a precise missing-rule table|Closed: audit-only scope confirmed, ending parity tested against the runtime resolver, error classification narrowed to `MissingContinuationError` (decision log §29). Do not enable guessed selectors or eagerly load every catalog clip|
|**D — First ordinary grapple flow**|First slice implemented 2026-11-23 (this session; Sol to review)|Wire one supported in-ring front-lock-up slice: weak/strong grab → six positioning updates → pick → ordinary move or break-off; preserve reversals and end dispatch|A + B + C + required source/decision contract. Real resources and actual input path work; unsupported variants still report gaps. Headless fixtures alone do not satisfy this gate|
|**E — Recovery packet and integration**|Closed 2026-11-23 for in-ring recovery (this session; Sol to review)|Waiting/recovering/lying/get-up identities and playbacks; explicit 79/153, force-15, entry-success, context and blocker contracts; actual return to control|Gate passed: repeated real-input grapple and strike → stun/lying → recovery → control with real clips and deterministic timers; every selector is a user-approved `UNVERIFIED` stand-in ([recovery source packet](animations/recovery-source-packet.md)). Tree of woe and 153 keep named gaps|
|**F — Combat browser gate**|Sol; Opus reviews visual evidence|Dev-server browser automation of strike/parry, approved counter/hold, ordinary grabs, break-off and recovery; runtime errors, failed assets/requests, transforms and input checked|Passes for parry/link, counter/hold, the front lock-up's positioning/release/move, recovery to standing (2026-11-23), a ground grapple into its hold plus the rollover (2026-11-24, decision log §34), the drag (2026-11-25, §37), a pick-up (§38), and the back hold, a submission crawl into a rope break and the referee's counts (§39). Debug skeletons do not prove skinned-mesh alignment|
|**G — Mat integration**|Opus source review; Sol implementation|Ground setup/drag/rollover/cover/release/crawl packets, followed by production selectors and input integration|Part 1 done 2026-11-24 ([mat packet](animations/mat-source-packet.md), decision log §31): release, crawl and a preview-only referee count integrated. Part 2: mesh placement review of ground moves and the shared rollover/pin-cover/pick-up pairs, then ground setup, rollover and drag. Part 2 delivered, approved and integrated 2026-11-24 ([review](animations/ground-placement-review.md), decision log §§32–33): ground setup, category placements, rollover and continuation re-anchoring. Roster-wide placements done (§35), the drag and paired push-out integrated 2026-11-25 (§37, [drag packet](animations/drag-source-packet.md)), and pick-up (§38, [pick-up packet](animations/pick-up-source-packet.md)). Remaining: generic cover selector (with M9) and the pick-up's corner outcomes. The engine's referee count stays a hook until the director contract exists|
|**H — Ring positions**|Opus source review; Sol implementation|Explicit geometry and numeric resources for transit/apron/corners, then climbs/dives, then whips/carries and related taunts|After prior usable slices. Break M9 into those separately reviewable increments; settle outside geometry/apron-facing and running-L mapping before their dependent code|

The near-term goal is a **repeatable in-ring combat sandbox**: strike or grab,
resolve the move, recover and act again. A complete wrestling match additionally
needs approved director/result/referee rules. CPU, director implementation,
created wrestlers and progress persistence stay outside these work packages
until their feature contracts exist.

## Current parallel assignment (2026-11-04)

Keep the two active tasks bounded and preserve the package-B/D dependency.

### Sol: review C and keep the F gate green

Review Claude's `grappleResources.ts`, its seven real-resource tests and the
grapple-contract audit as one package. Confirm that the 238-file inventory
remains audit-only, that runtime ending resolution and the extracted data-only
resolver agree across release/link/hold/pin/lock-up cases, and that unexpected
errors are not mislabeled as continuation gaps. C must not gain a production
caller or load the full audit set for one selected move.

The first F slice is implemented in the separate combat Playwright target.
Preserve its fresh-server isolation, per-run temporary caches, renderer-start
check, exact parry/counter/hold transforms, one-time effect assertion, strict
missing-grab stop, screenshots and page/console/HTTP/request failure checks.
Extend it only when B–E make ordinary grapple, break-off and recovery paths
genuinely reachable.

### Opus / Blender: produce B

Read the handoff, animation guide and existing placement evidence before
investigating the ordinary-grapple packet. Begin with 11892/11893 and verified
base identities 11905/11906. Deliver numeric identities, gameplay timing or
explicit timing gaps, contact/placement evidence, root-motion and handoff
measurements, lock-up variants, release candidates and confidence. Do not
substitute GLB sample counts for absent gameplay clocks or promote plausible
names into verified selector rules.

Owned output remains task-specific evidence under `docs/animations/`, with
machine-readable results, contact sheets and reproducible review instructions.
Return proposed catalog changes as a narrow manifest for the coding owner.

## Evidence contract between agents

For each animation packet, deliver:

1. **Identity:** numeric file, catalog ID, repository path, actor/receiver role
   and evidence for the join (`extras.animation_file` and explicit record/file
   mapping). A filename or resemblance alone is insufficient.
2. **Timing and playback:** gameplay timing source and row, GLB sample count,
   end/location/turn data where known, and the evidence for loop/root-motion
   choices. Label missing values rather than filling them from sample counts.
3. **Placement:** translation in metres in the actor frame, yaw about +Y,
   quaternion, confidence, tested range and contact/overlap evidence. Never
   add `raw` for inferred values. State any approved overlap exception.
4. **Transitions:** exact outgoing/incoming samples, extracted root travel,
   world-space continuity measurements and results at multiple headings. A
   clean static pose does not prove a clean move-to-hold handoff.
5. **Rule status:** distinguish recovered source facts, approved VPG design,
   hypotheses and unresolved questions. Every required selector must identify
   its source or the user approval needed before integration.

For B specifically, the missing contract must address `GrappleOptions.contacts`
(joint/radius/reach definitions, candidate order and target eligibility),
`lockup` (numeric playbacks, variants and six-update positioning plan) and
`release` (both playbacks and selection conditions). `null` means missing
geometry; `[]` means a verified search with no contact. Blender contact fits
cannot establish the gameplay search policy.

## Decisions to request at their owning stage

|Stage|Unresolved input|What the agents should present before asking|
|---|---|---|
|M5 grab / lock-up|Contact geometry/order, absent timing/variant selectors, setup and release rules|Exact missing hook fields, available source evidence and a narrowly scoped proposed stand-in only if recovery fails|
|M5 recovery|79 versus 153, force-15 semantics, lying-entry type-7 success, tree-of-woe strength and blocker rules|Known clip facts separated from gameplay conditions; identify what condition/world owners already supply|
|M8 mat|**Settled 2026-11-24** (decision log §28): strictly below-zero termination; the submission formula over its prose; rope contact; only 49 is ground-target eligible|Cross-spec citations, current behavior, concrete examples and test implications. Current implementation/tests are not approval|
|Director / future features|Referee count, match results, mode lifecycle, CPU behavior and creation/progress contracts|Separate feature specification; never derive behavior from research filenames alone|

Batch related questions after source review. The accepted 15021/15023 placement,
six full positioning updates, 150/210/90 pick clocks, input priority, approved
miss-to-48 rule and timer rounding are settled; do not reopen them routinely.

## Integration and ownership

- Use separate branches/worktrees or separate checkouts. Share an agreed base
  and exchange focused patches/evidence packets; do not let independent agents
  edit one live checkout concurrently without file ownership.
- Sol is the **single writer** for `src/`, tests, catalogs and schemas. Opus
  owns task-specific Blender scripts/results/screenshots. Coordinate changes
  to the existing placement review instead of overwriting its historical
  second-pass findings.
- The coordinator publishes `docs/HANDOFF.md`, README status and current
  sections of the decision log after each gate. Preserve dated historical
  checkpoints. Record approvals once and link their evidence.
- Keep the engine plain TypeScript. CSV/asset adapters belong in `src/data/`;
  Babylon stays in the renderer. Persistence APIs stay outside combat.
- Do not edit the reference roster/CSVs, promote fixture selectors into
  production rules, broaden strike eligibility implicitly, or invent missing
  state/slot identities. Keep approved stand-ins marked `UNVERIFIED`.
- `dist/` and `node_modules/` are currently tracked. Build into a temporary
  directory and remove only generated changes attributable to the task.
  Untracking dependencies/build artifacts is a separate repository decision.

## Verification and status reporting

For each implementation packet, run focused meaningful checks, then the
required full unit suite and typecheck before declaring a milestone complete.
Build the integration candidate outside tracked `dist/`. Re-run browser suites
when their runtime paths change; persistence checks and combat checks have
different scope.

For the current C/F integration candidate, run:

```sh
npx vitest run \
  tests/combat/grappleResources.test.ts tests/combat/animations.test.ts \
  tests/combat/catalog.test.ts tests/combat/movesets.test.ts \
  tests/combat/grappleRules.test.ts tests/combat/grapples.test.ts \
  tests/combat/reversals.test.ts tests/combat/counterEndings.test.ts \
  tests/combat/mat.test.ts tests/combat/strikeClips.test.ts
npm test
npm run typecheck
npx vite build --outDir /tmp/vpg-integration-build --emptyOutDir
npm run test:browser:combat
```

Report the exact tested revision/worktree, checks run, evidence files,
remaining named gaps and whether validation used fixtures, real clips, debug
skeletons, skinned meshes or a browser. Keep a milestone incomplete while a
required source or integration gate remains unresolved. Preparation, passing
core tests and a working browser renderer each establish different properties.
