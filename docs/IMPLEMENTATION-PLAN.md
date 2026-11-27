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

**Status 2026-11-27 (All Packages A–H Complete):** **Packages A, B, C, D, E, G and H (Increments 1 & 2) are all complete**, and the **Package F** combat browser gate passes **16 real-input Chromium/WebGL tests** (**573/573** Vitest tests passing in 37 files)
([decision log §30](combat/IMPLEMENTATION-DECISIONS.md#30-package-h-increment-2-integration-and-full-a-h-plan-completion--2026-11-27)).
- **Package H Increment 2 (+ F climbs/whips/apron-grapple gate, Sol `b8cb07e7`):** integrated all 14 approved D1–D14 decisions: narrow `shared_increment_2_pair` schema exception strictly for the 13 approved paired IDs (forbidding `raw`), new plain-TS `positionPairs.ts` and `turnbuckle.ts`, Irish whips `11/12` (`11981/11982 → 11983/11984` re-based into `11839` run), rope rebounds (`11953–11956`, `11958`), whip corner counters `25/26` (`12055`, slot `207`), turnbuckle climbs `10` (`d0 = 56.6` ring, `(178, 265)` apron) / perch `12092` / climb-downs (`12089/12090/12097/12098`) / dives (`256/257/261/263/264/271` including `t12 = 255` airborne descent) / taunts (`233/234` with `locationCode = 4` stay perched), tree of woe `62/63` (`12074/12075 → 52` `12076 → 12081`), and apron grapples `134/135` & `156/157` (slot `154` `16870/16871`, kinds `1/3/5`), preserving `grappleResources.ts` strictly audit-only with zero production callers and keeping `2/4/6`, `58/59`, `60/61`, `89/90`, `112`, and unreviewed variants explicitly gated. Next follow-up slices beyond A–H are back/corner lock-ups (`11909–11912`), `108/109` grab counters, broader ground/dive move placements, or director/CPU/persistence S4–S5 once their feature specifications exist.

**Status 2026-11-27 (Package H Increment 1 integrated + Increment 2 evidence packet ready):** **Packages A, B, C, D, E, G and H (Increment 1) are complete**, the expanded **Package F** combat browser gate passes **12 real-input Chromium/WebGL tests**, and **Package H (Increment 2)'s Blender evidence packet is ready for user decision**
([decision log §29](combat/IMPLEMENTATION-DECISIONS.md#29-package-h-increment-1-integration-and-increment-2-evidence-packet--2026-11-27)).
- **Package H Increment 1 (+ F ring-transit & running-L gate, Sol `5d7f08db`):** integrated all 11 approved D1–D11 decisions: 6 `C-Up` ring/apron/floor transit routes (`110/111`) with `AnimationPlayer.continueWith(...)` root re-basing and `UNVERIFIED` `engineLocationCodes` (`±0.90 m` surface transitions with zero pop), inward-facing `11745` 1D apron track (`265`, `±178`) and outside floor walls (`nm-ring-geometry.csv`), running slide-in `155` (`11853`), running-`L` `11850 → 11851` duck-around (`state 3 step 4`), corners `23/24` (`12147–12150`, `12050`, `12052`, `12056–12060`), and `MOVEMENT.md §6.2` label fixes. Verified **536/536** unit tests in 36 files and **12/12** Chromium tests.
- **Package H Increment 2 evidence packet (Opus 5.5 + Blender 5.0.1):** [ring-positions-inc2-packet.md](animations/ring-positions-inc2-packet.md) audited 116 GLBs (`0` embedded ID mismatches; `end_turn` sign fix re-confirmed on 9 more clips), ran 25,200-placement BVH + surface-role sweeps for shared apron grapples (resolving `hypothesis` placements for kinds `1`, `154`, `3`, `5`; proving kinds `2`, `4`, `6` remain non-unique gaps), proved Irish whip `11981/11982 → 11983/11984` inherits the `[0, 0, 0.74] m / 180°` lock-up placement (`0/29` core faces, `29/29` hand contact, re-based release into `11839` run at `5.4 cm`), mapped rope rebounds (`11953–11956`, `11958`), `25/26` (`12055`, slot `207`), tree of woe `62/63` (`12074/12075` at `180°`, `(-0.20, 0, 0.80)`), and verified turnbuckle climbs/perch/climb-downs/dives/taunts (`10`, `12084–12098`, `233/234`, `256–272`) at exact world corner geometry. Fourteen numbered decisions in `ring-positions-inc2-packet.md` §6 await user approval before Sol integrates Increment 2.

**Status 2026-11-27 (Package G integrated + Package H Increment 1 packet ready):** **Packages A, B, C, D, E and G are complete**, the expanded **Package F** combat browser gate passes **10 real-input Chromium/WebGL tests**, and **Package H (Increment 1)'s Blender ring-positions evidence packet is ready for user decision**
([decision log §28](combat/IMPLEMENTATION-DECISIONS.md#28-package-g-mat-integration-and-package-h-increment-1-ring-positions-packet--2026-11-27)).
- **Package G (+ F mat browser gate, Sol `51531602`):** added narrow `shared_mat_pair` schema exception for the 48 shared pinning/rollover clips, mapped `12358–12373` (4-approach rollover with `endTurn = π`), `12256–12293` (4-approach pin `entry → hold → kick-out (49/49) / release (48/49)`), and 4 Blender-verified Austin/Rock ground moves on-demand (`groundGrappleClips.ts`, keeping `grappleResources.ts` strictly audit-only and rejecting unreviewed `assumed` ground targets), wired `12168` ground setup and immediate submission release, resolved M8 conflicts C1–C4 (restricting ground/rollover/pin targets to `STATE.LYING` `49` and updating `DAMAGE-SYSTEM.md`, `MOVE-SYSTEM.md`, `HFSM-BLUEPRINT.md`), and extended Chromium coverage to **10/10** tests (**482/482** Vitest tests passing in 35 files).
- **Package H Increment 1 evidence packet (Opus 5.5 + Blender 5.0.1, `2bd92289`):** [ring-positions-packet.md](animations/ring-positions-packet.md) audited 126 GLBs (`0` embedded ID mismatches), mapped all `C-Up` transit routes (`12109→12110/12111`, `12128`, `12122`, `12119→12120/12121`, `11853`), flagged missing engine-clip `location_code`s (`±0.90 m` pop hazard), shared-origin step-2 double-counting (`44–65 cm` pop hazard vs `3.5–10.3 cm` re-based), apron stance `11745` inward-facing convention and 60u apron-track geometry, confirmed the `end_turn` sign fix on 24 more turned clips, audited corners `23/24`, climbs `10`, and shared apron grapples (needing a dedicated placement study), and confirmed running-`L` is a source gap with `11850 → 11851` duck-around as the only authored candidate. Eleven numbered decisions in `ring-positions-packet.md` §9 await user approval before Sol integrates Package H Increment 1.

**Status 2026-11-27 (Package E integrated + Package G evidence packet ready):** **Packages A, B, C, D and E are complete**, the expanded **Package F** combat browser gate passes **6 real-input Chromium/WebGL tests** (repeatable in-ring combat loop verified), and **Package G's Blender mat evidence packet is ready for user decision**
([decision log §27](combat/IMPLEMENTATION-DECISIONS.md#27-package-e-recovery-integration-and-package-g-mat-source-packet--2026-11-27)).
- **Package E (+ F repeatable combat + `end_turn` sign fix, `cc155344`):** integrated the 645-clip numeric `endCode -> 49` lying pose table (`20–43 -> 12877+(code-20)`, `44/45/46/47 -> 12202/12227/12520/12521`), 50/51/52 stun chains, two-phase `79` get-up chains (`posture -> kneel -> 12157`), `end_turn` sign negation matching GLB facing (fixing state-2 `11795/11796` and turned get-ups), and extended `tests/browser-combat/strike-counter.spec.ts` to **6 real-input Chromium/WebGL tests** (**461/461** Vitest tests passing in 35 files).
- **Package G evidence packet (Blender 5.0.1 `VPG Mat Source Review`):** [mat-source-packet.md](animations/mat-source-packet.md) verified all 157 mat-related GLBs (`0` embedded ID mismatches), confirmed `12168` (`going-down-on-one-knee`, CSV `len=10`) is the shared kneeling entry for ground grapples, rollovers and pins, recovered the 4-cardinal-approach placement system for rollover `54/55` (`12358–12373`, requiring `endTurn = 180°` on `55 -> 49`) and pinning `68/69` (`12256–12293`, 4 approaches × 4 steps with `0.0 cm` hold loops), disproved the catalog's `"assumed"` `[0, 0, 0] / 0°` placement on all 4 spot-checked Austin/Rock ground moves (`Head Pound`, `Sitting Reverse Armbar` + p2, `Groin Knee Drop`, `Mahistrol Cradle` + p2), explicitly audited missing hooks (`groundDrag`, `submissionCrawl`, submission release clips, director-owned `refereeCount`), and documented the 4 M8 cross-spec conflicts with 9 numbered decisions in `mat-source-packet.md` §8 awaiting user approval before Sol integrates Package G.

**Status 2026-11-27 (integrated):** **Packages A, B, C and D are complete**, the expanded **Package F** combat browser gate passes **4 real-input Chromium/WebGL tests**, and **Package E's Blender recovery evidence packet is ready for user decision**
([decision log §26](combat/IMPLEMENTATION-DECISIONS.md#26-package-d-front-lock-up-integration-and-package-e-recovery-packet--2026-11-27)).
- **Package D (+ F extension, Sol `981ad5f2`):** applied Package B's narrow manifest (`11907/11908` map entries, narrow `animations.schema.json` exception for `11905–11908`, `[0, 0, 0.74]` m / `180°` `likely` placement on `11906/11908`, explicit `UNVERIFIED` timing stand-ins `30/26`), wired plain-TS `frontLockup.ts` (grab contacts, 6-update positioning, ring-clamped lock-up travel) and on-demand `frontGrappleClips.ts` (keeping `grappleResources.ts` strictly audit-only), verified real-clip weak/strong grabs, authored `t9` front reversals, `11907/11908` break-off through `48`, misses, and strict gaps for back/apron/corner lock-ups, `108/109` grab counters and recovery.
- **Package E evidence packet (Opus 5.5 + Blender 5.0.1, `43f57724`):** [recovery-source-packet.md](animations/recovery-source-packet.md) verified all 275 candidate GLB identities, recovered the 645-clip numeric `endCode -> 49` lying pose table, mapped 50/51/52 stun chains, proved `79` requires a two-phase chain (`lying -> kneel -> 12157`), catalogued the `153` sideways roll family, and flagged a cross-cutting CSV `end_turn` sign inversion (`295:75` votes, including state-2 `11795/11796`) for Sol triage. Nine numbered decisions in `recovery-source-packet.md` §7 await user approval before Sol integrates Package E.

**Status 2026-11-27:** **Package C is closed** and **Package B's Blender evidence packet is ready for user decision**
([decision log §25](combat/IMPLEMENTATION-DECISIONS.md#25-package-c-closure-and-package-b-evidence-packet--2026-11-27)).
Package C (`grappleResources.ts` + `moveEndings.ts` + 9 unit tests) passed integration review: `ContinuationResolutionError` now separates missing/unavailable continuations from unexpected runtime errors, runtime `moveEnding` and data-only `attackEnding` are tested for exact parity across every `MoveEnding` kind (`release`, `strike`, `counter`, `pin` filled/empty, `hold` 72/73 & 74/75, `lockup`, `link`), and the 238-file audit remains audit-only with zero production callers.
Package B's Blender 5.0.1 review ([ordinary-grapple-source-packet.md](animations/ordinary-grapple-source-packet.md)) verified numeric identities, BVH mesh-contact placement, grab-window kinematics, multi-heading handoff continuity and visual classification of `11892–11940`: front lock-up `11905/11906` and visually confirmed front release `11907/11908` are both 100% core-free (`0/31` and `0/27` core frames) at `[0, 0, 0.74]` m / `180°` (`likely`), while matching `[0, 0, 0.63]` m introduces 66-pair forehead/chest overlap. Gameplay timing for `11905–11908` is confirmed absent from all reference CSVs. Five narrow contract decisions (placement tradeoff, timing stand-ins, grab contact search policy, 6-update positioning interpolation and front-only slice scope) await user approval before Package D enables ordinary grabs.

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
|**B — Grapple source packet**|Opus / Blender|Review 11892/11893 and 11905/11906 plus evidenced lock-up/release candidates; numeric identity, paired placement, root-motion/pose continuity and confidence report|A is complete; B is now the source-evidence blocker. Missing gameplay timing, contacts, variants or release selection remain explicit. A source-backed or user-approved contract must exist before D enables ordinary grabs|
|**C — Grapple loading and contract preparation**|Claude draft; Sol integration review|Audit selected ordinary grapple, reversal and continuation resources; prepare explicit numeric loading/preflight and a precise missing-rule table|Draft plus seven tests pass in the 438-test baseline. Before closure, confirm audit-only scope, ending-resolver parity and narrow error classification; do not enable guessed selectors or eagerly load every catalog clip|
|**D — First ordinary grapple flow**|Sol|Wire one supported in-ring front-lock-up slice: weak/strong grab → six positioning updates → pick → ordinary move or break-off; preserve reversals and end dispatch|A + B + C + required source/decision contract. Real resources and actual input path work; unsupported variants still report gaps. Headless fixtures alone do not satisfy this gate|
|**E — Recovery packet and integration**|Opus reviews clips; Sol integrates|Waiting/recovering/lying/get-up identities and playbacks; explicit 79/153, force-15, entry-success, context and blocker contracts; actual return to control|Opus evidence can overlap C/D. Sol integrates after D, except source-backed shared preparation. Gate: repeated strike/grapple → stun/lying → recovery → control with real clips, deterministic timers and no invented selection rules|
|**F — Combat browser gate**|Sol; Opus reviews visual evidence|Dev-server browser automation of strike/parry, approved counter/hold, ordinary grabs, break-off and recovery; runtime errors, failed assets/requests, transforms and input checked|First slice passes for parry/link, counter/hold and strict missing-grab reporting. Broader F waits for B–E. Debug skeletons do not prove skinned-mesh alignment|
|**G — Mat integration**|Opus source review; Sol implementation|Ground setup/drag/rollover/cover/release/crawl packets, followed by production selectors and input integration|After D/E for implementation. First settle timer termination, submission-health wording, rope-break semantics and 79/153 target eligibility. Referee count stays a hook until the director contract exists; M8 remains incomplete without its release gates|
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
|M8 mat|Strictly below-zero versus zero termination; submission-health wording versus formula; rope contact versus stated range; whether 79/153 remains ground-target eligible|Cross-spec citations, current behavior, concrete examples and test implications. Current implementation/tests are not approval|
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
