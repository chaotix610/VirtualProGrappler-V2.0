# Item 3 Batch 2 pre-integration contract audit

Audited `main` at `bc78bf9d356305ba4ec39ebd629068977b4e87ba` in the `audit-item3-batch2` worktree. The baseline supports the provisional kick catch and a synthetic state-153 path. The production preview still has a dazed-counter gap, no registered state 104, and no state-153 playback selection. This audit records the evidence and integration boundaries for the three slices in [the handoff](../HANDOFF.md#next-work-in-order).

## Baseline gate

Node `v22.22.2`, npm `10.9.7`, Vitest `v5.0.4`, Vite `8.3.4`, and Playwright `1.64.1`.

| Command | Exit | Observed output |
| --- | ---: | --- |
| `[ -d node_modules ] \|\| npm install` | 0 | `node_modules/` already present. |
| `npm run typecheck` | 0 | `vue-tsc --noEmit`, 0 errors. |
| `npx vitest run --maxWorkers=2` | 0 | `Test Files  78 passed (78)` and `Tests  1475 passed (1475)`, duration `137.49s`. |
| `npx vite build --outDir /tmp/vpg-codex-b2-baseline --emptyOutDir --manifest` | 0 | `✓ built in 11.53s`. The Babylon core chunk was `5,528.18 kB` minified and `1,185.07 kB` gzip, above the `4000 kB` chunk warning threshold. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/home/chris/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome npm run test:browser:combat` | 0 | `Running 62 tests using 1 worker`, `62 passed (11.1m)`. Chromium revision 1254, Chrome for Testing `158.0.8127.18`. |

Vitest exceeded the handoff's `1,465` tests in `77` files by ten tests and one file. The suite includes **110 M10-08 runs** with a 3,600-update cap (50 CPU-vs-CPU and 60 scripted-human-vs-CPU, including the repeats) and **529 directed Singles certificates**. The two replay tests loop over seeds, writer assignments, and difficulties. The certificate test loops over `23 × 23` actor/opponent combinations and checks each pair's startup union. These internal cases are included in the 1,475 total. [M10-08 replay loops](../../tests/combat/cpuIntegration.test.ts#L399) · [Singles pair certificates](../../tests/combat/singlesRoster.test.ts#L221)

- Parsed all 63 `src/game/combat/` source files with TypeScript's AST. Checked import and re-export specifiers, literal dynamic imports and `require`, and DOM identifiers. Found **0** `@babylonjs/*`, Vue, `.csv`, `#data`, or save/IndexedDB module references and **0** `window`, `document`, or `indexedDB` identifiers. The broader `src/game/` scan found two DOM adapters, `InputRouter.ts` (`window` and `document`) and `VirtualController.ts` (`window`).
- Searched production source files for `grappleResources` and `legacy/aki_man_2x.glb`. Found **0** production callers of the inventory module and **0** runtime references to the legacy GLB. Inspection and tests retain their audit-only references.
- Parsed `.vite/manifest.json` from the temporary build. It contained **6,203 entries** with one entry point (`index.html`) and **0** `CombatSandbox`, **0** `MatchDevTool`, and **0** `HfsmEditor` matches in keys or manifest records. `ProductionMatch.vue` and `MatchSetup.vue` appear in the entry's dynamic imports. Removed `/tmp/vpg-codex-b2-baseline` after inspection. `git status --short -- dist/` returned no output before and after the build.

## Slice 1 — `dazedCounter` in 50/51/53 and the rear dodge in 104

| Hook | Baseline behavior and integration boundary |
| --- | --- |
| [Grapples contact](../../src/game/combat/grapples.ts#L263) and [Reversals `grabResponse`](../../src/game/combat/reversals.ts#L367) | The step-4 grab contact loop filters unavailable, engaged, and transition-protected targets. Both `exceptional` in `Grapples` and `grabResponse` use `[50, 51, 53]` plus L/A `pressAge < 3`. The `ReversalsOptions.dazedCounter(grabber, contact, match)` hook is optional. For eligible non-companions an omitted hook or `null` reports `dazed counter` and holds contact, `false` falls through to ordinary lock-up, and a closure commits the counter. Keep both entry predicates consistent. `pressAge` reads latched edges, including released buttons. The current gate omits R and a held-button check. [Input history](../../src/game/combat/input/inputWords.ts#L92) |
| [Reversal probabilities](../../src/game/combat/reversalRules.ts#L13) | The module exposes shared input constants, Spirit/whip/giant/lock-up probability helpers and the lock-up resolver. Types 12–15 have no implementation. REVERSALS §7.2 records type 12 (per-wrestler counter, endpoints `120 → 100` and `0 → 666`), 13 (`700`), 14 (`500`) and 15 (`600`), with R/L/A recent and held. The state CSV associates 50 with 12/13, 51 with 15, and 53 with 14 (it specifically names R for 53). The successful plays and the type-12 counter's lifecycle remain untraced. [REVERSALS §7.2](REVERSALS.md#72-dazed-counters-confirmed) · [Reference state table](../../data/reference/no-mercy/nm-player-states.csv#L52) |
| [Strikes `update`/`contact`](../../src/game/combat/strikes.ts#L154) | Hit-window geometry resolves a target, records a connection and computes `behind`. Only 76/77 go through ordinary guard/counter routing. A dazed target reaches `Reactions.receive`, including from behind. The documented 104 branch belongs after valid contact and directional eligibility and before reaction count, damage and reaction RNG. Keep rear guard hits, protected targets, companions and the committed linked-strike route distinct. `awaitsCounterContact` is the existing link that keeps an automatic counter's target in the stun wait. [REVERSALS §6](REVERSALS.md#6-strike-counters-confirmed) |
| [Reactions](../../src/game/combat/reactions.ts#L52) and [Recovery](../../src/game/combat/recovery.ts#L104) | `Reactions` owns 53, including the separate corner stagger at `CORNER_STAGGER_STEP` using `12060`. Ordinary 53 owns a pending damage application, advancing playback, and an ending which can start later stun. `Recovery` owns 50/51 and advances from waiting step 0 to protected recovery step 1 after its stun timer expires, deferring for an already-armed counter strike. A 104 interrupt needs an explicit rule for pending 53 damage, stale `strikeReaction`, and any 50/51 stun-clock cleanup. A missed opportunity must leave the normal owners in control. |
| [Locomotion](../../src/game/combat/locomotion.ts#L714), [Transitions](../../src/game/combat/transitions.ts#L4) and [StateRegistry](../../src/game/combat/stateRegistry.ts#L51) | 104 has no living state definition, constant, physics route or protection rule. It is an allocated reference leaf and can be defined through the ordinary registry. Identify which owner applies travel, wall constraints, endpoint turn, and the transition into 48. `inTransition` currently protects 50/51 only at step 1 and leaves 53 eligible. Keep the 104 transition flag and CPU perception in agreement when a 104 handler exists. |
| [CPU `legalActions`](../../src/game/combat/cpu/actions.ts#L394), [policy `detectThreat`](../../src/game/combat/cpu/policy.ts#L192), and [perception](../../src/game/combat/cpu/perception.ts#L60) | The certificate flag enables L tap `counter:dazed` for 50/51. The CPU threat uses the current focus action token, a visible attack, grab or approaching run, same surface, and at most 170 units. Due mash goes first and resets the tracked threat. Between mash presses, policy can attempt the timed response once per tracked threat observation. Perception calls 50/51 `stunned` and 53 `reaction`. Without an explicit classification 104 would be `other`. `attackable` is derived from `inTransition`. Support for 53 or a recovery classification for 104 requires explicit wiring. |
| [Match bootstrap](../../src/ui/combat/matchBootstrap.ts#L755) and [StrikePreview](../../src/ui/combat/strikePreview.ts#L346) | `HostCertificateOptions.dazedCounterSupported` only sets `defense.dazedRoll = Boolean(...)`. No launch path supplies it, no clip is checked by that option, and the shared preview constructs `Reversals` with no `dazedCounter` callback. A human L/A at grab contact can reach the named gap independently of the CPU flag. Capability gating must reflect the actual runtime paths and resources on both hosts. |
| [State-diagram probe](state-diagram/registry.probe.ts#L36) | The full `StrikePreview` registry supplies 50/51/53. The reference-only 104 row has no probed engine leaf. Once registered, the probe will report its live HFSM parent, paired flag and step-based transition protection. |

**104 clip evidence.** `nm-engine-animations.csv` line 133 identifies `11887` (`Roll #1`), 15 keyframes, 28 updates, end code 2 to 48, turn field `+1704` units (`+149.8°` CSV), and travel fields X `82`, Z-forward `186`, horizontal `203.3` units. REVERSALS §6 describes about 1.9 m and a 150° turn. Verify geometry using the sampled root motion and apply the loader's `−end_turn` convention. The existing `assets/animations/unidentified/named-by-similarity/roll-11887.glb` embeds `11887` in both metadata fields and has 28 played half frames. Its path is outside the 4,002 catalogued GLBs, and `11887` has no runtime identity or preload. The running evade slot 208 and `11850 → 11851` duck-around have their own selectors. [Engine timing source](../../data/reference/no-mercy/nm-engine-animations.csv#L133) · [Animation adapter](../../src/data/combat/animations.ts#L213)

**Existing assertions.** The full test-tree search found no test asserting the literal `dazed counter` gap. `cpuIntegration.test.ts` asserts `directedCert.defense.dazedRoll === false` in “builds reviewed host capability certificates for Austin/AKI Man and rejects unsafe branches.” `cpuPolicy.test.ts` sets `dazedRoll: true` in its shared test certificate fixture, with no direct assertion on that field or `counter:dazed` output. [Integration assertion](../../tests/combat/cpuIntegration.test.ts#L380) · [Policy fixture](../../tests/combat/cpuPolicy.test.ts#L128)

**RNG and replay.** A live `counter:dazed` action creates an eligible CPU chance draw where the disabled capability supplies an empty candidate list. CPU policy uses `draw() < P` at probabilities between 0 and 1000 and adds no selection draw for a single candidate. Combat uses `draw() <= P` for positive P. The CPU L tap changes the match's sampled inputs and can reach the grab gap before any combat roll is added. An implemented counter roll also consumes combat RNG and a successful contact dodge can skip the old reaction draws. Match the generated press duration to the eventual held-button rule. Define the once-per-opportunity key and preflight before mutation or retries. Preserve RNG state for ineligible/zero-P paths and compare repeats with identical seeds, writers, pads, content and capability flags. Test same-tick reruns, resolved and failed attempts, and linked follow-ups using both participant orders. [CPU probability helpers](../../src/game/combat/cpu/policy.ts#L103) · [CPU policy draw](../../src/game/combat/cpu/policy.ts#L357) · [Combat RNG roll](../../src/game/combat/rng.ts#L63) · [RNG isolation test](../../tests/combat/cpuIntegration.test.ts#L1448)

## Slice 2 — State 153 roll-away (`MATREC-D8`)

| Hook | Baseline behavior and integration boundary |
| --- | --- |
| [Recovery `lying`/`selectGetUp`](../../src/game/combat/recovery.ts#L262) | State 49 advances its pose and calls the selector after a zero timer, neutral stick, and obstruction, taunt and incoming-run checks. `null` reports `get-up selection`. A 79 or 153 selection preflights `recoveryPlayback` and all clip players while the wrestler is still lying. Give any optional roll selector an explicit posture, facing, surface and side-clearance policy. The `+0x94 & 1` setter is untraced. |
| [Recovery initialization and playback](../../src/game/combat/recovery.ts#L232) | `initializeRecovery` consumes the prepared players on entry, or calls the selector directly on a forced leaf entry. `recoveryPlayers` reports `recovery animation` for `null` and requires finite phases. `recovering` permits the get-up taunt in 79, advances at most once per match tick, then calls `finish` with the next phase when present. |
| [Recovery `finish`](../../src/game/combat/recovery.ts#L314) | Intermediate phases apply each clip's turn/location/posture and restart the next player at frame 0 in a new step of the same leaf. Final destination comes from `endState(clip.endCode)` and must be unpaired and a different leaf. The raw 153 clips all carry end code `0`, which yields 48 and clears lying posture even during intermediate phases. A designed exit needs explicit destination/posture ownership and continuity. A fresh transition back to 49 increments knockdown count, starts get-up timing and runs the type-7 entry check again (zero P consumes no draw). |
| [Lying fit](../../src/game/combat/lyingFit.ts#L29) and [synthetic lying entry](../../src/game/combat/recovery.ts#L121) | `fitLyingPose` fits pelvis orientation with Y-yaw correction and a posture tie-break, rejecting missing channels and nearly upright source poses. `prepareSyntheticLying` captures outgoing player and pelvis endpoint; state 49 applies the selected pose and rebase only if the outgoing player still matches. This fits orientation and preserves endpoint, while the packet's joint-distance gap remains a separate acceptance question for a 153 exit. |
| [Locomotion `physics`](../../src/game/combat/locomotion.ts#L1100) and [transition flags](../../src/game/combat/transitions.ts#L4) | 153 already takes solo body push, pose-derived wall sphere and side updates through Recovery's physics callback. Current-wall push resolves penetration after movement. A roll needs a separate preflight for its future swept clearance. `MAT_ROLL` (153) is protected throughout, like 79. The ground grapple, rollover and cover gates admit only 49. |
| [CPU perception](../../src/game/combat/cpu/perception.ts#L140) | Perception marks 153 visibly `down`, and `inTransition` sets `attackable: false`. State 49 is also visibly `down` and can be attacked. 153 has no dedicated CPU input selector. Current M10-08 live traces forbid CPU participants entering 153. A design that allows automatic 153 needs a scoped change to that assertion after the live route is covered. |
| [Preview policy](../../src/ui/combat/strikePreview.ts#L235), [startup lists](../../src/data/combat/strikeClips.ts#L19) and [clip adapter](../../src/data/combat/animations.ts#L213) | `selectGetUp` always gives 79. Explicit 153 playback returns `null`, so a forced entry retains the preceding pose and reports `Missing recovery animation`. The six roll clips `12135–12140` have explicit map entries and engine CSV timing today. They are outside `strikeClipFiles`. `12245` is already preloaded as a 24-update state-79 fallback, with end code 2 and zero end turn. Cold clip lookup in `Recovery.player` is synchronous. |

**Source evidence and design gap.** MATREC-D8 presently keeps the 79 stand-in. The measured right chain is `12135 → 12140` and the left chain is `12137 → 12139`. Face-down gather `12136` (identical sampled data to `12138`) can precede either. The first four clips are 15 updates and the cycles are 23. The right entry moves the pelvis −0.49 m in X (opposite the CSV sign), the left +0.51 m, and the cycles have effectively zero lateral root travel. Entry clearance is 1.30 m toward the right-side rope and 1.21 m toward the left. The packet measures a 138–182 cm snap at the raw 48 exit. It reports nearest lying poses at 38.1–39.4 cm and the closest get-up starts (`12247`/`12245`) at 53.9–55.5 cm. Selection, extra code-driven travel, approved exit pose and whether a return to 49 counts as a new knockdown all need an explicit rule before replacing the stand-in. [MATREC packet §4.3 and decision D8](../animations/continuity-and-mat-gaps-packet.md#43-state-153-roll-away-1213512140-confirmed-facts-exit-unresolved) · [Engine rows 207–212](../../data/reference/no-mercy/nm-engine-animations.csv#L207)

**Existing assertions.** `strikeClips.test.ts` asserts the real state-153 `recovery animation` gap and retained pose and explicitly excludes `12135` from startup. `recovery.test.ts` exercises the same generic gap with a missing state-79 clip, plus a `null` get-up selector. Its supplied 153 path uses a synthetic `12204` fixture and expects a 49 exit, two knockdowns, and zero draws in that fixture. `mat.test.ts` rejects ground grapple, rollover and cover against states 79/153. `ringPositions.test.ts` includes 153 among protected transitions. `cpuIntegration.test.ts` includes 153 in `FORBIDDEN_LEAVES`. [Real gap](../../tests/combat/strikeClips.test.ts#L387) · [Startup exclusion](../../tests/combat/strikeClips.test.ts#L268) · [Recovery hooks](../../tests/combat/recovery.test.ts#L176) · [Synthetic roll](../../tests/combat/recovery.test.ts#L218) · [Mat contacts](../../tests/combat/mat.test.ts#L1120) · [Transition coverage](../../tests/combat/ringPositions.test.ts#L109) · [CPU exclusion](../../tests/combat/cpuIntegration.test.ts#L34)

## Slice 3 — Kick catch 105/106 into 100/101

| Hook | Baseline behavior and integration boundary |
| --- | --- |
| [Guard `guardAnswer`](../../src/game/combat/guardRules.ts#L30) and [Strikes `contact`](../../src/game/combat/strikes.ts#L186) | After joint contact, only guard/block routes to the chooser. A front fresh guard (`age < 3`, non-companion) can catch 174/175. Behind, area bit 8, excluded strike states 36/37, and higher-priority no-count/evade handling keep existing behavior. The answer carries 105/106 and immediate slot 185 for a Special! catcher. The catch branch returns without ordinary strike damage or block Spirit. |
| [StrikeCounters](../../src/game/combat/strikeCounters.ts#L24) | 105/106 are paired in `Engaged.Counters`, using the existing contact animation frame. `waiting` captures previous transforms in each turn. Only the catcher's turn consumes input and ages the decision, at most once per tick. Kicker Special! is sampled when the pair starts (30 updates, otherwise 90). Catcher Special! is checked immediately and on later catcher turns. A/B use press edges and A wins ties. Timeout reverses both the actor and move-owner to the kicker's slot 182. Each follow-up reuses the engagement and enters 100/101. The existing tests cover the frozen poses, 30/90 limits, A/B priority, latched edges, immediate Special!, and reruns with fixture clips. [Kick-catch tests](../../tests/combat/strikeCounters.test.ts#L80) |
| [PairedMoves](../../src/game/combat/pairedMoves.ts#L72) | `prepare` resolves the chosen owner's slot, both clips, and finite receiver placement before mutating the pair or placing the receiver. Each member advances in its own turn. Ordinary completion requires both members to reach the penultimate threshold and be processed that tick. `finish` preflights the destination, then applies ending turns/location/posture, damage and the release or handoff once. Missing receiver placement currently throws at follow-up selection. With immediate 185 the catch pair has already entered 105/106 when that selection runs. |
| [Boundary solve](../../src/game/combat/locomotion.ts#L1100) and [transition protection](../../src/game/combat/transitions.ts#L4) | `SHARED_BOUNDARY_STATES` contains 100/101 and 105/106, supplying the `sides` fallback when no mode is passed. The catch update explicitly requests `shared`. For eligible same-surface pairs, `boundaryReady` gates a solve after both turns and applies the same correction to both wrestlers. Pair identity already excludes these wrestlers from new ordinary strike/grab candidates. `inTransition` has no explicit case for these four leaves. Preserve those engagement and wall rules during new catch playback. [Pair boundary set](../../src/game/combat/locomotion.ts#L28) |
| [Strike clip preloads](../../src/data/combat/strikeClips.ts#L15) and [clip identity/timing](../../src/data/combat/animations.ts#L23) | Startup needs only the actor files for 174/175. It loads both halves of 182–185 plus the allocated hold/pin continuation where applicable. Startup byte loading does not require receiver placement. Real shared catch clips require an explicit file-map identity and a playback timing source. The adapter prefers move CSV, then engine CSV, then a reviewed fallback. |
| [Animation schema](../../data/schemas/animations.schema.json) | The shared catch entries currently have `role: null` and omit `pair` and `placement`. Adding paired catalog metadata requires a narrow approved shared-pair schema branch. Existing exceptions use explicit clip IDs and constrain role, reciprocal pair and placement. The move receiver placement branch permits historical omissions, so whole-catalog validation alone cannot certify that each follow-up can execute. |

**Shared identities and timing.** `catching-a-kick.glb` and `kick-caught-by-the-actor.glb` in `assets/animations/shared/guarding/` embed numerical identities **11888/11889** in both `asset.extras.animation_file` and `animations[0].extras.file`. Each reports 8 keyframes, 14 played half frames and 15 samples at 30 Hz. Neither has a `fileMap` entry, a move/engine CSV timing row, or paired placement. Embedded identity and baked length establish which files are available. Entry clock, early A/B handling during the clip, end hold/loop behavior, and relative placement remain contract decisions. The 30-update rows `13577/13578` instead resolve by record 170 (masters 881, 891, 1621) to the Powerbomb Pin 07 continuation and its inferred front-grapple placement. [Shared catch catalog](../../data/animations/animations.json#L3744) · [Record 170 timing rows](../../data/reference/no-mercy/nm-move-timing.csv#L314) · [Placeholder decision](REVERSALS.md#6-strike-counters-confirmed)

**Roster blockers.** The direct inventory covers all 384 reference assignments (64 wrestlers × 6 slots) and all 138 bundled Singles assignments (23 × 6). All 1,536 corresponding costume CSV rows agree with the 64 reference movesets. All **56 direct numeric files** (16 weak kick files including record receiver aliases, plus 40 paired follow-up files) resolve to present GLBs and **72 move timing rows**. Among the 20 direct follow-up receivers, **10 placements are present** (six `likely`, four `hypothesis`) and **10 are missing**. Reference gaps affect 23/64 slot-183 assignments, 9/64 slot-184 assignments and 5/64 slot-185 assignments. Singles gaps affect 7/23 A, 3/23 B and 1/23 Special! assignments. All slot-182 escapes use record 857 with receiver placement `likely`. Weak kick records' receiver file numbers often identify a neighboring solo animation in the source index. Those rows are recorded below, and normal strikes only load and play their actor file. [Clip preload distinction](../../src/data/combat/strikeClips.ts#L34)

- Missing **Singles A (183)** placement affects Albert, Chris Jericho, Christian, Dean Malenko, Edge, Essa Rios and Faarooq. **B (184)** affects Chris Benoit, Christian and Essa Rios. **Special! (185)** affects Dean Malenko. Across Singles these gaps span five distinct missing receiver files (`15405`, `15409`, `15419`, `15425`, `15439`).
- **Standing Ankle Lock** (`854`, master `5570`) also allocates part 2 (`855`, master `5571`, files `15440/15441`). The slot allocations are Dean Malenko `318`, Ken Shamrock `323`, and Steve Blackman `317`. The continuation's receiver placement is missing too. `strikeClipFiles` already preloads the continuation under `flags & 0x600`. A working route requires both placements and the existing `attackEnding` hold handoff.
- **Special Back Grapple** (`856`, master `5580`, 57 reference owners and 20 Singles owners) has a link to slot 81 and both clips end with code 6. `attackEnding` resolves `linkSlot` before interpreting code 6, so the live ending is a slot-81 `link`. `Reversals.prepareChainedLink` accepts 81 and preflights it synchronously through `PairedMoves.prepare`. All 57 reference owners resolve a slot-81 choice with placement (33 unique move records), and **0/3,648** applicable reference pairs and **0/460** applicable Singles pairs have both slot-81 clips in their cold startup union. A headless Austin vs. Al Snow check using the normal startup loader injected the immediate-185 catch answer and reproduced `Missing continuation slot 81` at 100/101. After explicitly loading Al Snow's `14566/14567`, the same check handed off to slot 81 in 85/86 with no gap. An end-to-end Special! route must ensure both chained files are available at the link and still handle the existing giant and placement rules. [Move endings](../../src/game/combat/moveEndings.ts#L46) · [Chain preflight](../../src/game/combat/reversals.ts#L425) · [Preview fallback](../../src/ui/combat/strikePreview.ts#L286)

## Cross-slice integration checks

- **State map.** `run_all.sh` runs the live probe under its own Vitest config and regenerates `docs/combat/state-diagram.html` with `build.py`. The builder joins live IDs against `nm-player-states.csv`, skips unused 83/84/87/88/162 and requires a Python `VPG_STATES` entry for any live ID without a row. The runtime has its own `VPG_STATES` allowlist for 1000–1007. All three slices use existing reference IDs. 153 and 105/106 already appear as implemented because their leaves are registered. The map does not prove that a playback selector or real clip exists. A documented VPG exit/edge missing from source CSV belongs in the builder's optional `VPG_LINKS` during integration, without changing the reference table. [Generator](state-diagram/run_all.sh) · [Builder](state-diagram/build.py#L43) · [Registry](../../src/game/combat/stateRegistry.ts#L13)
- **Clock and replay.** Keep pads sampled once per wrestler per update, effects and RNG attempts once per opportunity, pair mutations atomic, and eligibility unchanged for existing routes. Keep CPU and match RNG separate. Run the existing 110 M10-08 matrix and 529 Singles startup-union certificate checks after integration. The 529 checks certify exposed CPU actions and their resources, and do not play every follow-up. Current M10-08 kick-catch bounds assume the provisional 30/90-update freeze and assert each state+step+clip phase at most 120 updates. New catch playback should keep the decision timer semantics explicit in both protection and bounds. [Match update ownership](../../src/game/combat/Match.ts) · [M10-08 phase bounds](../../tests/combat/cpuIntegration.test.ts#L304)
- **Startup and lazy loading.** `matchDevFixture.ts` resolves Austin/AKI Man with Austin's moveset, requires paths for the startup union, and loads its clips and model radii before play. `singlesRoster.ts` selects the 23 bundled records and their reference movesets (AKI Man borrows Austin). Production Singles loads just the selected participants' union through `matchResources.ts`. `StrikePreview` can request on-demand grapples and positional clips using the injected `loadMoveClips`, with explicit ready/pending/failure handling. Recovery and kick-catch contacts use synchronous lookups. If new assets remain on demand, define a preflight before committing a roll, pair, RNG draw or timer and make load completion independent of advancing the authoritative clock. [Dev fixture](../../src/data/combat/matchDevFixture.ts#L90) · [Singles roster](../../src/data/combat/singlesRoster.ts#L44) · [Production loader](../../src/data/combat/matchResources.ts#L84) · [Preview loading](../../src/ui/combat/strikePreview.ts#L576)
- **Schema and placement.** `tests/catalogs.test.ts` uses Ajv2020 to validate the whole catalog and rejects unapproved shared-pair IDs, required placement omission, wrong authored values/status, and `raw` metadata on reviewed inferred placements. `tests/combat/catalog.test.ts` verifies adapter joins, exact known issue IDs and reviewed placement conversion. Check both if approving new shared catch/roll identities, and retain strict runtime receiver-placement checks for the paired move handoff. [Schema tests](../../tests/catalogs.test.ts#L45) · [Combat adapter tests](../../tests/combat/catalog.test.ts#L26) · [Strict placement at bootstrap](../../src/ui/combat/matchBootstrap.ts#L103)

## Inventory generated from the runtime joins

Each roster cell is `master/record`. Each of the six slots is stored. The record table resolves them to both file numbers. The clip table gives the catalog path, placement status, and every matching source timing row, including rows in which the file is used by an adjacent record. An em dash marks absent placement. For solo or actor clips it is expected. For a follow-up receiver it is a strict runtime gap. Timing rows are physical line numbers in `data/reference/no-mercy/nm-move-timing.csv`, linked to the full source row. Timing values show role, length, end code, unsigned CSV angle, repeat (`0`/`1`), location, effective window and `t9`. The adapter reverses the CSV angle for engine yaw.

### Reference roster (64)

| Wrestler ID | 174 | 175 | 182 | 183 | 184 | 185 |
| --- | --- | --- | --- | --- | --- | --- |
| the-rock | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5530/850 | 5410/838 |
| steve-austin | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5460/843 | 5560/853 |
| undertaker | 4910/786 | 4950/790 | 5590/857 | 5460/843 | 5430/840 | 5580/856 |
| kane | 4910/786 | 4950/790 | 5590/857 | 5430/840 | 5490/846 | 5580/856 |
| steven-richards | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5430/840 | 5580/856 |
| mankind | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| cactus-jack | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| mick-foley | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| shawn-michaels | 4910/786 | 5100/805 | 5590/857 | 5390/836 | 5430/840 | 5580/856 |
| triple-h | 4910/786 | 4950/790 | 5590/857 | 5460/843 | 5430/840 | 5580/856 |
| x-pac | 4960/791 | 5100/805 | 5590/857 | 5390/836 | 5430/840 | 5580/856 |
| mr-ass | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| road-dogg | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| chris-benoit | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5400/837 | 5580/856 |
| dean-malenko | 4910/786 | 4950/790 | 5590/857 | 5480/845 | 5430/840 | 5570/854 |
| perry-saturn | 4940/789 | 5050/800 | 5590/857 | 5480/845 | 5430/840 | 5580/856 |
| eddie-guerrero | 4910/786 | 4950/790 | 5590/857 | 5460/843 | 5430/840 | 5580/856 |
| chris-jericho | 4950/790 | 5050/800 | 5590/857 | 5420/839 | 5430/840 | 5580/856 |
| kurt-angle | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| tazz | 4910/786 | 4950/790 | 5590/857 | 5460/843 | 5480/845 | 5550/852 |
| test | 4950/790 | 4940/789 | 5590/857 | 5440/841 | 5430/840 | 5580/856 |
| godfather | 4950/790 | 4960/791 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| d-lo-brown | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5490/846 | 5580/856 |
| val-venis | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5460/843 | 5580/856 |
| ken-shamrock | 4920/787 | 5050/800 | 5590/857 | 5400/837 | 5430/840 | 5570/854 |
| rikishi | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5430/840 | 5580/856 |
| grand-master-sexay | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5430/840 | 5580/856 |
| scotty-too-hotty | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5430/840 | 5580/856 |
| edge | 4910/786 | 4950/790 | 5590/857 | 5400/837 | 5440/841 | 5580/856 |
| christian | 4910/786 | 4950/790 | 5590/857 | 5400/837 | 5480/845 | 5580/856 |
| matt-hardy | 4910/786 | 4950/790 | 5590/857 | 5390/836 | 5430/840 | 5580/856 |
| jeff-hardy | 4910/786 | 4950/790 | 5590/857 | 5390/836 | 5430/840 | 5580/856 |
| faarooq | 4910/786 | 4950/790 | 5590/857 | 5480/845 | 5490/846 | 5580/856 |
| bradshaw | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5490/846 | 5580/856 |
| d-von-dudley | 4910/786 | 4950/790 | 5590/857 | 5460/843 | 5430/840 | 5580/856 |
| buh-buh-ray-dudley | 4910/786 | 4950/790 | 5590/857 | 5460/843 | 5430/840 | 5580/856 |
| hardcore-holly | 4950/790 | 4940/789 | 5590/857 | 5440/841 | 5430/840 | 5580/856 |
| crash | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| big-boss-man | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5460/843 | 5580/856 |
| albert | 4910/786 | 4950/790 | 5590/857 | 5390/836 | 5430/840 | 5580/856 |
| al-snow | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| steve-blackman | 5100/805 | 4920/787 | 5590/857 | 5470/844 | 5430/840 | 5570/854 |
| british-bulldog | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5490/846 | 5580/856 |
| mark-henry | 4910/786 | 4950/790 | 5590/857 | 5480/845 | 5430/840 | 5580/856 |
| viscera | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5470/844 | 5580/856 |
| andre-the-giant | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5430/840 | 5580/856 |
| bull-buchanan | 4910/786 | 4950/790 | 5590/857 | 5460/843 | 5490/846 | 5580/856 |
| essa-rios | 5100/805 | 5050/800 | 5590/857 | 5390/836 | 5400/837 | 5580/856 |
| taka-michinoku | 4910/786 | 4950/790 | 5590/857 | 5400/837 | 5510/848 | 5580/856 |
| chyna | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| stephanie-mcmahon | 4990/794 | 4990/794 | 5590/857 | 5470/844 | 5510/848 | 5580/856 |
| tori | 4960/791 | 5100/805 | 5590/857 | 5390/836 | 5430/840 | 5580/856 |
| terri | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5510/848 | 5580/856 |
| trish-stratus | 4910/786 | 4950/790 | 5590/857 | 5400/837 | 5430/840 | 5580/856 |
| lita | 4950/790 | 4960/791 | 5590/857 | 5400/837 | 5390/836 | 5580/856 |
| ivory | 4910/786 | 4950/790 | 5590/857 | 5540/851 | 5430/840 | 5580/856 |
| linda-mcmahon | 4930/788 | 4990/794 | 5590/857 | 5450/842 | 5480/845 | 5550/852 |
| the-kat | 5100/805 | 5030/798 | 5590/857 | 5440/841 | 5430/840 | 5580/856 |
| mae-young | 4910/786 | 4950/790 | 5590/857 | 5400/837 | 5430/840 | 5580/856 |
| ho | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| vince-mcmahon | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| shane-mcmahon | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| earl-hebner | 4910/786 | 4950/790 | 5590/857 | 5520/849 | 5430/840 | 5580/856 |
| jim-ross | 4950/790 | 4980/793 | 5590/857 | 5480/845 | 5410/838 | 5580/856 |

### Playable Singles roster (23)

| Wrestler ID | Moveset source | 174 | 175 | 182 | 183 | 184 | 185 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| aki-man | steve-austin | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5460/843 | 5560/853 |
| al-snow | al-snow | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| albert | albert | 4910/786 | 4950/790 | 5590/857 | 5390/836 | 5430/840 | 5580/856 |
| andre-the-giant | andre-the-giant | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5430/840 | 5580/856 |
| big-boss-man | big-boss-man | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5460/843 | 5580/856 |
| bradshaw | bradshaw | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5490/846 | 5580/856 |
| british-bulldog | british-bulldog | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5490/846 | 5580/856 |
| buh-buh-ray-dudley | buh-buh-ray-dudley | 4910/786 | 4950/790 | 5590/857 | 5460/843 | 5430/840 | 5580/856 |
| bull-buchanan | bull-buchanan | 4910/786 | 4950/790 | 5590/857 | 5460/843 | 5490/846 | 5580/856 |
| cactus-jack | cactus-jack | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| chris-benoit | chris-benoit | 4910/786 | 4950/790 | 5590/857 | 5440/841 | 5400/837 | 5580/856 |
| chris-jericho | chris-jericho | 4950/790 | 5050/800 | 5590/857 | 5420/839 | 5430/840 | 5580/856 |
| christian | christian | 4910/786 | 4950/790 | 5590/857 | 5400/837 | 5480/845 | 5580/856 |
| chyna | chyna | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| crash | crash | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5430/840 | 5580/856 |
| d-lo-brown | d-lo-brown | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5490/846 | 5580/856 |
| d-von-dudley | d-von-dudley | 4910/786 | 4950/790 | 5590/857 | 5460/843 | 5430/840 | 5580/856 |
| dean-malenko | dean-malenko | 4910/786 | 4950/790 | 5590/857 | 5480/845 | 5430/840 | 5570/854 |
| eddie-guerrero | eddie-guerrero | 4910/786 | 4950/790 | 5590/857 | 5460/843 | 5430/840 | 5580/856 |
| edge | edge | 4910/786 | 4950/790 | 5590/857 | 5400/837 | 5440/841 | 5580/856 |
| essa-rios | essa-rios | 5100/805 | 5050/800 | 5590/857 | 5390/836 | 5400/837 | 5580/856 |
| faarooq | faarooq | 4910/786 | 4950/790 | 5590/857 | 5480/845 | 5490/846 | 5580/856 |
| steve-austin | steve-austin | 4910/786 | 4950/790 | 5590/857 | 5470/844 | 5460/843 | 5560/853 |

### Referenced move records

Record 855 is included because it is the allocated hold continuation of 854. All current direct records join to one master each.

| Record | AKI key | Name | Master | Slots | Actor file | Record receiver file | Flags | Link slot |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 786 | N0140AA | Front Kick 01 | 4910 | 174 | 13116 | 13117 | 0x2000 | — |
| 787 | N0141AA | Front Kick 02 | 4920 | 174, 175 | 13117 | 13118 | 0x2000 | — |
| 788 | N0142AA | Front Kick 03 | 4930 | 174 | 13118 | 13119 | 0x2000 | — |
| 789 | N0143AA | Front Kick 04 | 4940 | 174, 175 | 13119 | 13120 | 0x2000 | — |
| 790 | N0144AA | Front Kick 05 | 4950 | 174, 175 | 13120 | 13121 | 0x2000 | — |
| 791 | N0130AA | Low Kick 01 | 4960 | 174, 175 | 13106 | 13107 | 0x2000 | — |
| 793 | N0132AA | Low Kick 03 | 4980 | 175 | 13108 | 13109 | 0x2000 | — |
| 794 | N0133AA | Low Kick 04 | 4990 | 174, 175 | 13109 | 13110 | 0x2000 | — |
| 798 | N0139AA | Low Kick 08 | 5030 | 175 | 13115 | 13116 | 0x2000 | — |
| 800 | N0135AA | Middle Kick 01 | 5050 | 175 | 13111 | 13112 | 0x2000 | — |
| 805 | N0147AA | Spinning Crescent Kick | 5100 | 174, 175 | 13122 | 13123 | 0x2000 | — |
| 836 | N1817-A | Back Kick Sweep Counter | 5390 | 183, 184 | 15418 | 15419 | 0x2000 | — |
| 837 | N1808-A | Dragon Screw Counter 01 | 5400 | 183, 184 | 15404 | 15405 | 0x2000 | — |
| 838 | N1809-A | Dragon Screw Counter 02 | 5410 | 184, 185 | 15406 | 15407 | 0x2000 | — |
| 839 | N1810-A | Dragon Screw Counter 03 | 5420 | 183 | 15408 | 15409 | 0x2000 | — |
| 840 | N1813-A | Elbow Crush Counter | 5430 | 183, 184 | 15414 | 15415 | 0x2000 | — |
| 841 | N1818-A | Leg Push Takedown Counter | 5440 | 183, 184 | 15420 | 15421 | 0x2000 | — |
| 842 | N1824-A | Mandara Hineri | 5450 | 183 | 15426 | 15427 | 0x2000 | — |
| 843 | N1819-A | Manhattan Drop Counter | 5460 | 183, 184 | 15422 | 15423 | 0x2000 | — |
| 844 | N1816-A | Pushing Takedown Counter | 5470 | 183, 184 | 15416 | 15417 | 0x2000 | — |
| 845 | N1820-A | Sidewalk Slam Counter | 5480 | 183, 184 | 15424 | 15425 | 0x4002000 | — |
| 846 | N1811-A | Standing Clothesline 01 | 5490 | 184 | 15410 | 15411 | 0x2000 | — |
| 848 | N1830-A | Low Blow Counter 01 | 5510 | 184 | 15428 | 15429 | 0x2000 | — |
| 849 | N1831-A | Low Blow Counter 02 | 5520 | 183 | 15430 | 15431 | 0x2000 | — |
| 850 | N1832-A | Low Blow Counter 03 | 5530 | 184 | 15432 | 15433 | 0x2000 | — |
| 851 | N1833-A | Low Blow Counter 04 | 5540 | 183 | 15434 | 15435 | 0x2000 | — |
| 852 | N1853-A | Capture Suplex Counter | 5550 | 185 | 15436 | 15437 | 0x4002000 | — |
| 853 | N1869-A | Counter Stunner | 5560 | 185 | 15450 | 15451 | 0x2000 | — |
| 854 | N18561A | Standing Ankle Lock | 5570 | 185 | 15438 | 15439 | 0x802580 | — |
| 855 | N18562A | Unnamed N18562A (hold continuation) | 5571 | 185 continuation | 15440 | 15441 | 0x802580 | — |
| 856 | N1870-A | Special Back Grapple | 5580 | 185 | 15452 | 15453 | 0x2000 | 81 |
| 857 | N1871-A | (( no name OK )) | 5590 | 182 | 15454 | 15455 | 0x2000 | — |

### Clip files, timing rows and placements

Paths are relative to `assets/animations/`. For a placed clip the table includes translation in metres and yaw in degrees. Timing entries follow `record role · length/end/angle/repeat/location/window/t9` (`A` = attacker, `R` = receiver). The Powerbomb Pin 07 pair is included to show the conflicting labels on rows 314–315.

| File | Catalog path | GLB samples | Placement status and transform | Move CSV timing rows |
| --- | --- | --- | --- | --- |
| 13106 | `moves/standing/strikes/low-kick-01-weak-leg-strike.glb` | 19 | — | [1507](../../data/reference/no-mercy/nm-move-timing.csv#L1507) 785 R · 18/1/0°/0/0/9–11/1<br>[1518](../../data/reference/no-mercy/nm-move-timing.csv#L1518) 791 A · 18/1/0°/0/0/9–11/1 |
| 13107 | `moves/standing/strikes/low-kick-02-weak-leg-strike.glb` | 27 | — | [1519](../../data/reference/no-mercy/nm-move-timing.csv#L1519) 791 R · 27/1/0°/0/0/12–13/1<br>[1520](../../data/reference/no-mercy/nm-move-timing.csv#L1520) 792 A · 27/1/0°/0/0/12–13/1 |
| 13108 | `moves/standing/strikes/low-kick-03-weak-leg-strike.glb` | 31 | — | [1521](../../data/reference/no-mercy/nm-move-timing.csv#L1521) 792 R · 31/1/0°/0/0/18–19/1<br>[1522](../../data/reference/no-mercy/nm-move-timing.csv#L1522) 793 A · 31/1/0°/0/0/18–19/1 |
| 13109 | `moves/standing/strikes/low-kick-04-weak-leg-strike.glb` | 23 | — | [1523](../../data/reference/no-mercy/nm-move-timing.csv#L1523) 793 R · 22/1/0°/0/0/10–11/1<br>[1524](../../data/reference/no-mercy/nm-move-timing.csv#L1524) 794 A · 22/1/0°/0/0/10–11/1 |
| 13110 | `moves/standing/strikes/low-kick-05-weak-leg-strike.glb` | 23 | — | [1525](../../data/reference/no-mercy/nm-move-timing.csv#L1525) 794 R · 22/1/0°/0/0/9–10/1<br>[1526](../../data/reference/no-mercy/nm-move-timing.csv#L1526) 795 A · 22/1/0°/0/0/9–10/1 |
| 13111 | `moves/standing/strikes/middle-kick-01.glb` | 21 | — | [1527](../../data/reference/no-mercy/nm-move-timing.csv#L1527) 795 R · 21/1/0°/0/0/11–12/1<br>[1536](../../data/reference/no-mercy/nm-move-timing.csv#L1536) 800 A · 21/1/0°/0/0/11–12/1 |
| 13112 | `moves/standing/strikes/middle-kick-04.glb` | 21 | — | [1537](../../data/reference/no-mercy/nm-move-timing.csv#L1537) 800 R · 21/1/0°/0/0/11–12/1<br>[1542](../../data/reference/no-mercy/nm-move-timing.csv#L1542) 803 A · 21/1/0°/0/0/11–12/1 |
| 13115 | `moves/standing/strikes/low-kick-08-weak-leg-strike.glb` | 25 | — | [1532](../../data/reference/no-mercy/nm-move-timing.csv#L1532) 798 A · 25/1/0°/0/0/8–9/1<br>[1541](../../data/reference/no-mercy/nm-move-timing.csv#L1541) 802 R · 25/1/0°/0/0/8–9/1 |
| 13116 | `moves/standing/strikes/front-kick-01-weak-leg-strike.glb` | 23 | — | [1508](../../data/reference/no-mercy/nm-move-timing.csv#L1508) 786 A · 23/1/0°/0/0/9–10/1<br>[1533](../../data/reference/no-mercy/nm-move-timing.csv#L1533) 798 R · 23/1/0°/0/0/9–10/1 |
| 13117 | `moves/standing/strikes/front-kick-02-weak-leg-strike.glb` | 29 | — | [1509](../../data/reference/no-mercy/nm-move-timing.csv#L1509) 786 R · 28/1/0°/0/0/11–13/1<br>[1510](../../data/reference/no-mercy/nm-move-timing.csv#L1510) 787 A · 28/1/0°/0/0/11–13/1 |
| 13118 | `moves/standing/strikes/front-kick-03-weak-leg-strike.glb` | 23 | — | [1511](../../data/reference/no-mercy/nm-move-timing.csv#L1511) 787 R · 23/1/0°/0/0/10–11/1<br>[1512](../../data/reference/no-mercy/nm-move-timing.csv#L1512) 788 A · 23/1/0°/0/0/10–11/1 |
| 13119 | `moves/standing/strikes/front-kick-04-weak-leg-strike.glb` | 25 | — | [1513](../../data/reference/no-mercy/nm-move-timing.csv#L1513) 788 R · 25/1/0°/0/0/12–13/1<br>[1514](../../data/reference/no-mercy/nm-move-timing.csv#L1514) 789 A · 25/1/0°/0/0/12–13/1 |
| 13120 | `moves/standing/strikes/front-kick-05-weak-leg-strike.glb` | 23 | — | [1515](../../data/reference/no-mercy/nm-move-timing.csv#L1515) 789 R · 23/1/0°/0/0/11–12/1<br>[1516](../../data/reference/no-mercy/nm-move-timing.csv#L1516) 790 A · 23/1/0°/0/0/11–12/1 |
| 13121 | `moves/standing/strikes/shin-kick-to-leg.glb` | 19 | — | [1517](../../data/reference/no-mercy/nm-move-timing.csv#L1517) 790 R · 19/1/0°/0/0/8–9/1<br>[1544](../../data/reference/no-mercy/nm-move-timing.csv#L1544) 804 A · 19/1/0°/0/0/8–9/1 |
| 13122 | `moves/standing/strikes/spinning-crescent-kick.glb` | 27 | — | [1545](../../data/reference/no-mercy/nm-move-timing.csv#L1545) 804 R · 26/1/0°/0/0/11–13/1<br>[1546](../../data/reference/no-mercy/nm-move-timing.csv#L1546) 805 A · 26/1/0°/0/0/11–13/1 |
| 13123 | `moves/standing/strikes/low-kick-09-weak-leg-strike.glb` | 25 | — | [1534](../../data/reference/no-mercy/nm-move-timing.csv#L1534) 799 A · 24/1/0°/0/0/10–11/1<br>[1547](../../data/reference/no-mercy/nm-move-timing.csv#L1547) 805 R · 24/1/0°/0/0/10–11/1 |
| 13577 | `moves/grappling/front-grapple/powerbomb-pin-07-part-2.glb` | 31 | — | [314](../../data/reference/no-mercy/nm-move-timing.csv#L314) 170 A · 30/0/0°/1/0/1–1/1 |
| 13578 | `moves/grappling/front-grapple/powerbomb-pin-07-part-2-target.glb` | 31 | inferred from category (front grapple) [0, 0, 0.63], 180° | [315](../../data/reference/no-mercy/nm-move-timing.csv#L315) 170 R · 30/0/0°/1/0/1–1/1 |
| 15404 | `moves/standing/counter-attacks/dragon-screw-counter-01.glb` | 53 | — | [1610](../../data/reference/no-mercy/nm-move-timing.csv#L1610) 837 A · 52/2/0°/0/0/1–1/1 |
| 15405 | `moves/standing/counter-attacks/dragon-screw-counter-01-target.glb` | 51 | — | [1611](../../data/reference/no-mercy/nm-move-timing.csv#L1611) 837 R · 51/32/0°/0/0/1–1/1 |
| 15406 | `moves/standing/counter-attacks/dragon-screw-counter-02.glb` | 65 | — | [1612](../../data/reference/no-mercy/nm-move-timing.csv#L1612) 838 A · 65/2/0°/0/0/1–1/1 |
| 15407 | `moves/standing/counter-attacks/dragon-screw-counter-02-target.glb` | 65 | likely [0.1, 0, 1.2], 180° | [1613](../../data/reference/no-mercy/nm-move-timing.csv#L1613) 838 R · 64/32/0°/0/0/1–1/1 |
| 15408 | `moves/standing/counter-attacks/dragon-screw-counter-03.glb` | 37 | — | [1614](../../data/reference/no-mercy/nm-move-timing.csv#L1614) 839 A · 37/20/269.6°/0/0/1–1/1 |
| 15409 | `moves/standing/counter-attacks/dragon-screw-counter-03-target.glb` | 41 | — | [1615](../../data/reference/no-mercy/nm-move-timing.csv#L1615) 839 R · 41/32/179.6°/0/0/1–1/1 |
| 15410 | `moves/standing/counter-attacks/standing-clothesline-01-counter-kick.glb` | 47 | — | [1628](../../data/reference/no-mercy/nm-move-timing.csv#L1628) 846 A · 46/1/0°/0/0/1–1/1 |
| 15411 | `moves/standing/counter-attacks/standing-clothesline-01-counter-kick-target.glb` | 47 | hypothesis [-0.1, 0, 1.35], 180° | [1629](../../data/reference/no-mercy/nm-move-timing.csv#L1629) 846 R · 46/46/329.8°/0/0/1–1/1 |
| 15414 | `moves/standing/counter-attacks/elbow-crush-counter.glb` | 109 | — | [1616](../../data/reference/no-mercy/nm-move-timing.csv#L1616) 840 A · 108/1/45°/0/0/1–1/1 |
| 15415 | `moves/standing/counter-attacks/elbow-crush-counter-target.glb` | 95 | likely [0.1, 0, 1.15], 190° | [1617](../../data/reference/no-mercy/nm-move-timing.csv#L1617) 840 R · 94/46/0°/0/0/1–1/1 |
| 15416 | `moves/standing/counter-attacks/pushing-takedown-counter.glb` | 31 | — | [1624](../../data/reference/no-mercy/nm-move-timing.csv#L1624) 844 A · 30/1/0°/0/0/1–1/1 |
| 15417 | `moves/standing/counter-attacks/pushing-takedown-counter-target.glb` | 39 | hypothesis [0.35, 0, 1.15], 205° | [1625](../../data/reference/no-mercy/nm-move-timing.csv#L1625) 844 R · 39/46/0°/0/0/1–1/1 |
| 15418 | `moves/standing/counter-attacks/back-kick-sweep-counter-counter-kick.glb` | 51 | — | [1608](../../data/reference/no-mercy/nm-move-timing.csv#L1608) 836 A · 51/1/0°/0/0/1–1/1 |
| 15419 | `moves/standing/counter-attacks/back-kick-sweep-counter-counter-kick-target.glb` | 53 | — | [1609](../../data/reference/no-mercy/nm-move-timing.csv#L1609) 836 R · 52/46/284.8°/0/0/1–1/1 |
| 15420 | `moves/standing/counter-attacks/leg-push-takedown-counter.glb` | 37 | — | [1618](../../data/reference/no-mercy/nm-move-timing.csv#L1618) 841 A · 37/1/0°/0/0/1–1/1 |
| 15421 | `moves/standing/counter-attacks/leg-push-takedown-counter-target.glb` | 37 | hypothesis [-0.15, 0, 1], 180° | [1619](../../data/reference/no-mercy/nm-move-timing.csv#L1619) 841 R · 37/46/0°/0/0/1–1/1 |
| 15422 | `moves/standing/counter-attacks/manhattan-drop-counter.glb` | 63 | — | [1622](../../data/reference/no-mercy/nm-move-timing.csv#L1622) 843 A · 62/2/0°/0/0/1–1/1 |
| 15423 | `moves/standing/counter-attacks/manhattan-drop-counter-target.glb` | 61 | hypothesis [-0.15, 0, 1.3], 180° | [1623](../../data/reference/no-mercy/nm-move-timing.csv#L1623) 843 R · 61/36/0°/0/0/1–1/1 |
| 15424 | `moves/standing/counter-attacks/sidewalk-slam-counter.glb` | 71 | — | [1626](../../data/reference/no-mercy/nm-move-timing.csv#L1626) 845 A · 70/1/0°/0/0/1–1/1 |
| 15425 | `moves/standing/counter-attacks/sidewalk-slam-counter-target.glb` | 69 | — | [1627](../../data/reference/no-mercy/nm-move-timing.csv#L1627) 845 R · 69/20/0°/0/0/1–1/1 |
| 15426 | `moves/standing/counter-attacks/mandara-hineri.glb` | 67 | — | [1620](../../data/reference/no-mercy/nm-move-timing.csv#L1620) 842 A · 66/2/29.9°/0/0/1–1/1 |
| 15427 | `moves/standing/counter-attacks/mandara-hineri-target.glb` | 77 | — | [1621](../../data/reference/no-mercy/nm-move-timing.csv#L1621) 842 R · 76/33/180°/0/0/1–1/1 |
| 15428 | `moves/standing/counter-attacks/low-blow-counter-01.glb` | 105 | — | [1632](../../data/reference/no-mercy/nm-move-timing.csv#L1632) 848 A · 105/1/0°/0/0/1–1/1 |
| 15429 | `moves/standing/counter-attacks/low-blow-counter-01-target.glb` | 105 | — | [1633](../../data/reference/no-mercy/nm-move-timing.csv#L1633) 848 R · 105/21/270°/0/0/1–1/1 |
| 15430 | `moves/standing/counter-attacks/low-blow-counter-02.glb` | 105 | — | [1634](../../data/reference/no-mercy/nm-move-timing.csv#L1634) 849 A · 105/1/0°/0/0/1–1/1 |
| 15431 | `moves/standing/counter-attacks/low-blow-counter-02-target.glb` | 105 | — | [1635](../../data/reference/no-mercy/nm-move-timing.csv#L1635) 849 R · 105/21/270°/0/0/1–1/1 |
| 15432 | `moves/standing/counter-attacks/low-blow-counter-03.glb` | 105 | — | [1636](../../data/reference/no-mercy/nm-move-timing.csv#L1636) 850 A · 105/1/0°/0/0/1–1/1 |
| 15433 | `moves/standing/counter-attacks/low-blow-counter-03-target.glb` | 105 | likely [0, 0, 0.95], 180° | [1637](../../data/reference/no-mercy/nm-move-timing.csv#L1637) 850 R · 105/21/270°/0/0/1–1/1 |
| 15434 | `moves/standing/counter-attacks/low-blow-counter-04.glb` | 105 | — | [1638](../../data/reference/no-mercy/nm-move-timing.csv#L1638) 851 A · 105/1/0°/0/0/1–1/1 |
| 15435 | `moves/standing/counter-attacks/low-blow-counter-04-target.glb` | 105 | — | [1639](../../data/reference/no-mercy/nm-move-timing.csv#L1639) 851 R · 105/21/270°/0/0/1–1/1 |
| 15436 | `moves/standing/counter-attacks/capture-suplex-counter.glb` | 63 | — | [1640](../../data/reference/no-mercy/nm-move-timing.csv#L1640) 852 A · 62/2/214.8°/0/0/1–1/1 |
| 15437 | `moves/standing/counter-attacks/capture-suplex-counter-target.glb` | 61 | — | [1641](../../data/reference/no-mercy/nm-move-timing.csv#L1641) 852 R · 60/38/0°/0/0/1–1/1 |
| 15438 | `moves/standing/counter-attacks/standing-ankle-lock.glb` | 43 | — | [1644](../../data/reference/no-mercy/nm-move-timing.csv#L1644) 854 A · 42/0/0°/0/0/1–1/1 |
| 15439 | `moves/standing/counter-attacks/standing-ankle-lock-target.glb` | 43 | — | [1645](../../data/reference/no-mercy/nm-move-timing.csv#L1645) 854 R · 42/0/0°/0/0/1–1/1 |
| 15440 | `moves/standing/counter-attacks/standing-ankle-lock-part-2.glb` | 31 | — | [1646](../../data/reference/no-mercy/nm-move-timing.csv#L1646) 855 A · 30/0/0°/1/0/1–1/1 |
| 15441 | `moves/standing/counter-attacks/standing-ankle-lock-part-2-target.glb` | 31 | — | [1647](../../data/reference/no-mercy/nm-move-timing.csv#L1647) 855 R · 30/0/0°/1/0/1–1/1 |
| 15450 | `moves/standing/counter-attacks/counter-stunner.glb` | 97 | — | [1642](../../data/reference/no-mercy/nm-move-timing.csv#L1642) 853 A · 96/2/340°/0/0/1–1/1 |
| 15451 | `moves/standing/counter-attacks/counter-stunner-target.glb` | 103 | likely [0.1, 0, 1.1], 180° | [1643](../../data/reference/no-mercy/nm-move-timing.csv#L1643) 853 R · 102/38/277.7°/0/0/1–1/1 |
| 15452 | `moves/standing/counter-attacks/special-back-grapple.glb` | 29 | — | [1648](../../data/reference/no-mercy/nm-move-timing.csv#L1648) 856 A · 29/6/0.4°/0/0/1–1/1 |
| 15453 | `moves/standing/counter-attacks/special-back-grapple-target.glb` | 29 | likely [0, 0, 1.15], 180° | [1649](../../data/reference/no-mercy/nm-move-timing.csv#L1649) 856 R · 29/6/180.4°/0/0/1–1/1 |
| 15454 | `moves/standing/counter-attacks/enzuigiri-kick-reversal.glb` | 57 | — | [1650](../../data/reference/no-mercy/nm-move-timing.csv#L1650) 857 A · 56/2/0°/0/0/1–1/1 |
| 15455 | `moves/standing/counter-attacks/enzuigiri-kick-reversal-target.glb` | 55 | likely [0.15, 0, 0.95], 180° | [1651](../../data/reference/no-mercy/nm-move-timing.csv#L1651) 857 R · 55/23/180.4°/0/0/1–1/1 |

### Reproduce the roster and timing joins

Run the following from the worktree root. Vite's SSR loader resolves the application's `#data` and `?raw` imports so the inventory uses the same resolver and file-ID join as the app. The command writes the inventory to stdout and closes the middleware server.

```sh
node --input-type=module -e 'import {readFileSync as read, existsSync} from "node:fs";
import {createServer} from "vite";
import assert from "node:assert/strict";

const root = "data/reference/no-mercy/";
const wanted = [174,175,182,183,184,185];
const json = path => JSON.parse(read(path, "utf8"));
const v = await createServer({optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,watch:null},appType:"custom"});
try {
  const {combatCatalog:c} = await v.ssrLoadModule("/src/data/combat/catalog.ts");
  const {animationFileIds,clipDefinition} = await v.ssrLoadModule("/src/data/combat/animations.ts");
  const {SINGLES_INVENTORY, singlesRosterRecord} = await v.ssrLoadModule("/src/data/combat/singlesRoster.ts");
  const {researchCsv} = await v.ssrLoadModule("/src/data/combat/researchCsv.ts");
  const loadCsv = file => researchCsv(read(root+file,"utf8"));
  const reference = json(root+"_all-wrestlers.json").wrestlers;
  const catalog = json("data/animations/animations.json").animations;
  const byId = new Map(catalog.map(clip => [clip.id, clip]));
  const resolved = new Map(loadCsv("nm-resolved-movesets.csv").filter(x=>wanted.includes(+x.slot)).map(x=>[`${x.wrestler_id}/${x.slot}`,x]));
  const allTiming = loadCsv("nm-move-timing.csv");
  const engineTiming = loadCsv("nm-engine-animations.csv");
  const moves = new Map();
  const continuationOwners = [];
  const files = new Set([13577,13578,12135,12136,12137,12138,12139,12140,12245]);
  const counts = {reference:{},singles:{}};
  function wrestlerRow(group, id, source, moveset, rosterIndex) {
    return [id, source, ...wanted.map(slot => {
      const row = moveset.slots.get(slot);
      assert.ok(row, `${id}/${slot}`);
      if(group==="reference"){
        const wrestler=reference.find(w=>w.id===id);
        for(const index of wrestler.costumeIndices){
          const expected=resolved.get(`${index}/${slot}`);
          assert.deepEqual([row.master,row.record,row.filledBy],[+expected.master_id,+expected.damage_record,expected.filled_by], `${id}/${index}/${slot}`);
        }
        assert.equal(rosterIndex,wrestler.costumeIndices[0]);
        const stored=wrestler.moveset.slots.find(s=>s.slot===slot);
        assert.equal(c.masters.get(row.master).actorFile,stored.animationFile);
      }
      if(row.record===854){const slotId=row.continuationSlot; const continuation=moveset.slots.get(slotId); continuationOwners.push([group,id,slotId,continuation.master,continuation.record]);}
      const master=c.masters.get(row.master);
      const record=c.records.get(row.record);
      assert.deepEqual([master.record,master.actorFile,master.receiverFile],[record.id,record.actorFile??0,record.receiverFile??0]);
      const prior=moves.get(row.record)??{record:row.record,key:record.key,name:record.name,actor:record.actorFile,receiver:record.receiverFile,flags:"0x"+record.flags.toString(16),link:record.linkSlot,masters:[],slots:[]};
      if(!prior.slots.includes(slot))prior.slots.push(slot);
      if(!prior.masters.includes(master.id))prior.masters.push(master.id);
      moves.set(row.record,prior);
      for(const file of [record.actorFile,record.receiverFile])if(file)files.add(file);
      counts[group][slot]??={};
      counts[group][slot][record.id]=(counts[group][slot][record.id]??0)+1;
      return `${row.master}/${row.record}`;
    })];
  }
  const ref = reference.map(w=>wrestlerRow("reference",w.id,w.id,c.wrestlers.find(row=>row.profile.id===w.id).moveset,w.rosterIndex));
  const singles = SINGLES_INVENTORY.map(({id})=>{
    const row=singlesRosterRecord(id);
    return wrestlerRow("singles",id,row.movesetSource,row.moveset);
  });
  assert.deepEqual([reference.length,resolved.size,ref.length,singles.length],[64,1536,64,23]);
  for(const file of [15440,15441])files.add(file);
  const clipRows=[...files].sort((a,b)=>a-b).map(file=>{
    const id=animationFileIds.get(file);
    const clip=byId.get(id);
    const def=id?clipDefinition(file):null;
    const timing=allTiming.flatMap((row,i)=>+row.anim_file===file?[{csvRow:i+2,record:+row.record_index,role:row.role,label:row.anvil_anim_name,length:+row.length_half_frames,end:+row.end_code,turn:+row.end_angle_deg,repeat:+row.repeat_flag,location:+row.location_after_t0_low,window:[+row.window_begin_effective,+row.window_end_effective],t9:+row.t9_reversal_frame_effective}]:[]);
    const engine=engineTiming.flatMap((row,i)=>+row.anim_id===file?[{csvRow:i+2,label:row.anvil_name,length:+row.length_updates,end:+row.end_code,turn:+row.end_turn_deg}]:[]);
    return {file,id,path:clip?.path??null,exists:clip?existsSync("assets/animations/"+clip.path):false,samples:clip?.samples??null,placement:clip?.placement??null,timingSource:def?.timingSource??null,timing,engine};
  });
  const shared=catalog.filter(clip=>["catching-a-kick","kick-caught-by-the-actor"].includes(clip.id)).map(clip=>{
    const bytes=read("assets/animations/"+clip.path);
    const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
    return {id:clip.id,mapping:[...animationFileIds].filter(([,id])=>id===clip.id),asset:doc.asset.extras,animation:doc.animations.map(row=>row.extras),path:clip.path};
  });
  console.log("INVENTORY="+JSON.stringify({ref,singles,counts,continuationOwners,moves:[...moves.values()].sort((a,b)=>a.record-b.record),clipRows,shared}));
} finally {await v.close();}'
```
