# Running grapples and remaining catalog ground moves pre-integration contract audit

**Base.** `edded9b82fa8d33af4566ae2b0bc9d8c66a01d15` on `chaotix610/audit-running-ground` (`run_61dad3957048`, Phase A1, 2026-12-19). The handoff assigns Codex gpt-6.2-sol to regression gates and TypeScript integration. Claude owns the Blender evidence and specs for this Run. This audit compares the reference tables, GLB metadata, live data adapters and current state machine.

**Integration status.** Slots `104/105` resolve for all 23 Production Singles participants, but the running-grapple input and pair handoff are absent. The stored master identifies a lead-in and a file used as the actor for the normal throw. Treating that master as the throw would select the wrong pair. The remaining `moves/ground/` receivers include playable-slot openers, hold loops, and seven exports from reversal families outside the live `237–251` route. Placement changes alone leave reachable ground holds with missing continuation allocations and leave the four untraced slots without a gameplay selector.

## 1. Baseline gate

| Check | Result on `edded9b8` |
| --- | --- |
| `npm run typecheck` | Exit 0, **0 errors** from `vue-tsc --noEmit`, wall time **17.24 s**. |
| `npx vitest run --maxWorkers=2` | Exit 0, **1,811/1,811 tests in 86/86 files**, reported **209.77 s**, wall time **210.23 s** (Vitest 5.0.4, Node 22.22.2). `+2` tests and `+0` files against the Batch 5 handoff. The current head has the D-pad inversion fix and its Match Dev/session assertions. The 529 directed certificates and 110 M10-08 runs are cases inside the suite. |
| `src/game/combat/` boundary | **0** `@babylonjs/*`, Vue, `.csv`, `#data`, IndexedDB/save imports or DOM/browser globals in the static scan. Pure TypeScript data types and value imports remain part of the existing adapter boundary. |
| Production references in `src/` | **0** callers of `grappleResources.ts`, **0** `legacy/aki_man_2x.glb` refs. |
| `npx vite build --outDir /tmp/vpg-rg-gm-audit-build --emptyOutDir --manifest` | Exit 0, **9,589** modules, Vite 8.3.4, **18.45 s** reported and **18.99 s** wall time. **6,204** manifest keys, **1** entry, **65** dynamic entries, **5,829** GLBs, **293** JS files and **82** other assets. Case-insensitive scan of the whole manifest found **0** `CombatSandbox`, `MatchDevTool` or `HfsmEditor` matches. Manifest SHA-256 `62557ddc861af5ba90aa8acbee61fd1ec725f0c46e5f14a6fee1143aae12eda2`. Temporary output removed. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/home/chris/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome npm run test:browser:combat` | Exit 0, **87/87 passed**, **17.0 min** reported and **1,020.64 s** wall time, **1** worker (Chromium revision 1254, Chrome for Testing `158.0.8127.18`). |
| `git diff --stat -- dist/` | Empty. |
| Catalog and startup | **4,035** catalog clips = **903** shared + **3,132** moves. **592** explicit file-map rows, **130** locomotion files, **537** Match Dev startup clips and **914** distinct files in the union of the 23 Singles startup sets. Match Dev’s Austin and AKI Man use the same Austin donor. The 914 count is a roster union. |

### M10-08 and Singles certificate digests

The unchanged Batch 5 analysis probe ran with `CPU_B34_MODE=baseline` so it loaded the live runtime without the proposal’s Vite transforms. Only its certificate, replay and report tests ran. Exit 0, **3 passed**, **1** unrelated opt-in scenario test deselected, **85.94 s** reported and **86.79 s** wall time. Both ordered digests match the final Batch 5 handoff byte for byte. Each input row is `JSON.stringify` of the full certificate or full replay trace. Hash it as UTF-8, join the lowercase hexadecimal hashes in order with a single LF after every digest, including the last, then SHA-256 the resulting bytes. [Batch 5 probe](cpu-batch34-probe/probe.test.ts) · [Probe config](cpu-batch34-probe/vitest.probe.config.mts) · [Batch 4 ordered replay convention](ITEM3-BATCH4-CONTRACT-AUDIT.md#m10-08-ordered-replay-digest-and-coverage) · [Batch 5 handoff](../HANDOFF.md#validation-and-session-notes)

| Gate | Result | Ordered SHA-256 |
| --- | --- | --- |
| **529** directed Singles certificates | Actor then opponent in `SINGLES_INVENTORY` order, including mirrors. **4,140** ground openers across certificates. **529** certify each of ground strike, ground roll, pick-up and run hurdle. **0** certify standing step-over or mat roll. | `b644dc5ed3f694fd0e29e5f4f775b4e4c4baa053d001cb240cebef7e9a52ae75` |
| **110** M10-08 replays | First 50 CPU-vs-CPU, then 60 scripted-human-vs-CPU, seed → matchup or difficulty/index → first run and immediate repeat. **55/55** identical pairs, **396,000** committed updates (110 × 3,600), **0** named gaps, stalls, NaNs or pending stretches over 9. | `4fe3acbc9d77e917bf0c30641e3d648a1e9684ae28ce3b9ab2b1b1a148058eb9` |

The replay records virtual pads, state and role ownership, transforms rounded to two decimals, health, Spirit, timers, combat and per-writer RNG states and the result. The certificate probe exercises host options and loaded pair unions, while the production test also checks the enumerated legal actions. M10-08 uses the Match Dev donor, so keeping its digest cannot certify all roster-specific or Creator-only moves. [Replay assertions](../../tests/combat/cpuIntegration.test.ts) · [Certificate assertions](../../tests/combat/singlesRoster.test.ts)

## 2. Slice 1 — Running grapple moves

### Source, assets and clocks

| Source | Finding |
| --- | --- |
| `nm-player-states.csv` / `nm-slot-map.csv` | State `3` permits A during voluntary running. Slots `104/105` trace `3 → 80` step `8`, set `+0x78 = 0x840`, then search and enter `85/86` without `81/82`. Addresses `0x80110410` and `0x80125CA4` are recorded. `104` requires `params+0x38&0x800000`. `105` requires `&0x1000000` and the behind result `0x8012E2D8&8`. A must be down this update and the previous update. Forced runner `+0x86&0x20` sends inputs to the whip rules. `160` (`0x80129f04`) and `161` (`0x8012a034`) are unverified, and only `161` lists static targets `81/82`. The Blueprint running diagram names `160/161`. §5.2 and both CSVs favor `85/86`. Slot `161` for a giant fallback is a different namespace from state `161`. |
| `11904` / `grapple-attempt-kind-4` | Both `asset.extras.animation_file` and `animations[0].extras.file` are **11904**. The 105,504-byte GLB has **28 keyframes**, **54 played half-frames/30 Hz updates**, **55 samples**, **1.8 s**. All match the `group: shared` entry. There is **no explicit row**, move-role join, engine timing row or move-timing row for 11904. Live `clipGap(11904)` is **`identity`**. An explicit row alone would expose a **`timing`** gap. |
| `nm-move-timing.csv` / `animations.json` | Fourteen lead-ins are catalogued as identical to `11904`, and their animation sampler payloads match all 26 channels. All fourteen have `54` updates, inclusive hit window `20–21`, end code `1`, 0° turn and location `0`. These corroborate an authored fallback for the shared GLB. The remaining six lead-ins have distinct family timings. Neck Breaker and Bulldog use `56`, `15–16`. Rock Spinning DDT and Face Crushers 01/02 use `55`, `19–20`, source turn 340° (engine +20°). Two Handed Facebuster uses `47`, `20–21`. All six have end code `1` and location `0`. The source needs a decision on family-specific lead-in clocks when the final front/rear slot is chosen only on contact. |
| Contact and miss | Blueprint §5.2 gives the generic hand/body test `radius × 0.8 + reach / 2` with about **160°** total aim. The running slot rows give no separate numeric geometry. Live ordinary `grabContacts` evaluates zero-based hands `8/16` against `0/2/4`, **96 cm** pelvis cap, **±80°** actor aim, horizontal reach, stable target/rope conditions, and target-yaw error **>90°** to classify behind (cross-rope and corner exceptions). This is a VPG stand-in for a running search pending evidence on reach, sweep and legal surfaces. The lead-in rows point to `48` on miss. Live `Grapples.miss` applies the outbound animation turn/location/posture once and sets `48`. A miss must leave the target unpaired and avoid effects. |

Sources for the route and counts. [Player states](../../data/reference/no-mercy/nm-player-states.csv) · [Slots](../../data/reference/no-mercy/nm-slot-map.csv) · [Engine timings](../../data/reference/no-mercy/nm-engine-animations.csv) · [Move timings](../../data/reference/no-mercy/nm-move-timing.csv) · [GLB](../../assets/animations/shared/running/running-grapple/grapple-attempt-kind-4.glb) · [Blueprint](HFSM-BLUEPRINT.md#52-grab--lock-up-confirmed) · [Contact solver](../../src/game/combat/frontLockup.ts#L36)

The shared GLB’s whole-file SHA-256 is `03666397a993787023f50210d2d9afc71365de6b579c209279eedf709ac6e5a5`. Its local pelvis +Z is **0.06 m** at sample `0`, **1.75/1.80 m** at samples `20/21` and **2.90 m** at `54`. The authored forward displacement is therefore **1.69–1.74 m** at the proposed contact window and **2.84 m** over the full attempt, before wall handling. Entry must account for that motion when deciding whether to consume ongoing run speed, how to rebase to the drawn pelvis, and which single advancement owns the contact update.

### Roster, move families and endings

- The **23 × 2 Production Singles assignments** use **6** front and **3** rear masters. The **64 × 2 reference defaults** use **12** front and **6** rear masters. First-costume CSV rows matched live resolved defaults in both slots and in `90/91`. All three additional costume rows per wrestler agree for these four slots. Character Creator exposes **14** front and **6** rear candidates, including otherwise unassigned Chokeslam `3530` and Hurracanrana `3560`. [Roster](../../src/data/combat/singlesRoster.ts) · [Resolved CSV](../../data/reference/no-mercy/nm-resolved-movesets.csv) · [Editor candidates](../../src/data/characters/movesetEditor.ts)
- Appendix A enumerates all **100** entries (`16684–16783`), comprising **60** actor files and **40** receivers with `assumed` placement. The **60** masters cover **60** damage records `575–634`. Each base `M` holds lead-in and the normal throw’s actor file. `M+2` pairs that actor with the normal throw’s target. `M+4` supplies the two `*-reversal*` files. All **100** files resolve by the catalog record-role join and have move-timing rows. Their identities need no explicit file-map rows. There are **0** `clipGap`s and **0** hits on the handoff’s 19 identity gaps in this directory. For all **20** stored masters, treating the second file as a receiver fails `actor_path` equality, because its catalog role is `actor`. The **20** normal and **20** alternate pairs have matching `actor_path`. [Master CSV](../../data/reference/no-mercy/nm-master-moves.csv) · [Damage records](../../data/reference/no-mercy/nm-move-data.csv) · [Catalog](../../data/animations/animations.json) · [File map](../../data/animations/animation-file-map.json) · [Identity adapter](../../src/data/combat/animations.ts#L20)
- All **60** reversal rows are `reversible=0`, all six style offsets are `0`, and both effective `t9` values are `1` (raw zero/default). `104/105` have no derived successor. Slot `105` is a separately authored back move. The alternate takes are exported, and the available tables and VPG have no running reversal selector. The combat reference identifies timed L as the running-grapple defense. In `85/86`, ordinary front reversal uses the selected owner’s derived move at `t9`, and ordinary back reversal swaps roles immediately to the defender’s `84/85` or giant `162`. Those lock-up rules need a traced running trigger before use here. [Reversal CSV](../../data/reference/no-mercy/nm-reversal-variants.csv) · [Combat reference](COMBAT.md#64-reversals) · [Live resolver](../../src/game/combat/reversalRules.ts#L152)
- All 60 rows are `works_on_a_giant` with zero `link_slot` and no pin/hold flags. Each stored row has **15** base and chain damage, **+3** actor Spirit and **−2** receiver Spirit. All 40 `+2/+4` records have zero base damage. A direct `+2` selection with its own record would lose impact effects. Resolve original ownership and contact/damage bookkeeping before applying any effects. Giant slots **159/161** and giant back counter **162** are present in existing grapple/chain logic. None of the inspected running records triggers those fallbacks. The raw endings are all releases. Completed `+2` receivers end in `49` (flat end codes `20/21/22/38`). Some `+2` actors also have lying codes `20/38`. Generic `attackEnding` routes actors to `48` unless an explicit exception or the record’s no-return flag applies. Confirm that recovery against the draw. Pin, submission, chained links and same-take handoffs are existing pair machinery, with **0** running family branches currently eligible. [Attack endings](../../src/game/combat/moveEndings.ts) · [Giant and chained candidates](../../src/game/combat/chainedGrapples.ts)

### State routing and `107` block

| Path | Source and live behavior |
| --- | --- |
| Running `3 → 80` step `8` → move | Locomotion services the state-3 action hook before travel. `StrikeInput.running` vetoes whipped runs. B, including A+B strike combinations, can start `7` or ground strike `98`, and fresh R/L can start the running evasions. It has no A-only request. `Grapples.request` requires standing state `1`. Its `80` handler resolves the ordinary 8-update tap/hold or Batch 5 catch path. A running step `8` entry is absent. Use current and prior pad words, selection and miss routing inside the deterministic turn. Define A versus B/R/L and duck/hurdle/body-contact precedence, including entry and retry boundaries. [Locomotion](../../src/game/combat/locomotion.ts#L878) · [Strike input](../../src/game/combat/strikeInput.ts#L91) · [Grapple state](../../src/game/combat/grapples.ts#L278) · [Grab clocks](../../src/game/combat/grappleRules.ts#L169) |
| `85/86` versus `160/161` | `85/86` are registered paired move states with per-member advance, guarded role swap, atomic two-body endings and once-only effects. `160/161` have no live registration, transition protection, shared boundary behavior or CPU perception. Prefer the traced direct `85/86` route unless a source or evidence packet establishes distinct state semantics. Confirm whether `160/161` ever run with these slots and which inputs enter them. [Paired playback](../../src/game/combat/pairedMoves.ts) · [State registration](../../src/game/combat/strikeCounters.ts) · [Protection](../../src/game/combat/transitions.ts) |
| Standing A/whip catch → `91/92` | `StandingCounters.capture` is human-only from `1`, in-ring, within 150 cm, and requires an approaching state-3 runner. Voluntary targets need ≈160° heading difference. `86/88` handles voluntary/normal targets, `90/92` strong whipped targets, `94` the eligible Special stick catch. Even slot uses the catch actor clock, then throws using its derived odd slot (`M+2`). `connectCatch` revalidates run, aim, swept hand contact, frame-0 placement, wall/post fit and the throw’s ending, commits `91/92` with `whipCatch` ownership and clears the caught runner. Its capture/geometry path cannot consume a blocker already in `107` and a grabber in `80` step `8`. [Standing counters](../../src/game/combat/standingCounters.ts#L120) · [Whip approvals](../../src/data/combat/whipCatches.ts) |
| Standing L → `107` → `108/109` | Fresh L in standing starts `107` with `11878`. `Reversals.isInCounterWindow` bounds both the block’s age and elapsed match updates at **≤4**. `grabResponse` requires in-ring front contact, bypasses rear grabs, asks for the fixed `11858/11859` plan and switches roles into ordinary `108/109`. Other response branches include dazed L/A and simultaneous grabs. The hook does not receive a running-attempt kind and the fixed response cannot select a defender-owned slot. [Reversals](../../src/game/combat/reversals.ts#L206) · [Grab response](../../src/game/combat/reversals.ts#L405) · [Host wiring](../../src/ui/combat/strikePreview.ts#L556) |
| `107` blocks the running attempt → defender’s own `90` → `91/92` | The slot table traces this path at `0x801269DC` for incoming `+0x78&0x40`, distinct from target `+0x86&0x40` for a strong whip. The existing `91` recipe is `master(90)+2`, which makes the blocker the move owner and actor on the derived throw. The source does not provide the precise block-to-catch sample, rear eligibility or behavior on an unavailable/unreviewed slot 90. Share approval, throw placement and ending preflight with Batch 5. Route the successful `107` block before ordinary running connection, and decide whether a rejected throw yields a defensive miss, ordinary counter or some traced fallback. Falling through to the normal throw can erase a successful defense. [Slot notes](../../data/reference/no-mercy/nm-slot-map.csv) · [Batch 5 packet](../animations/chained-counters-tb-packet.md#21-whip-catches-and-throws-whip_slots-whip_catch_receiver_fields) · [Batch 5 spec](CHAINED-COUNTERS-TB-SPEC.md) |

**Slot 90 coverage.** The **64** reference owners use **22** masters, of which **25/64** owners (8 distinct throw masters) pass the live allow-list. The **23** Singles use **11** masters, of which **10/23** owners pass (throw masters `3182, 3192, 3262, 3312, 3412`). The **13/23** gated owners map to **six** throws (`3132, 3252, 3302, 3342, 3362, 3392`). CT-D3’s separate **13 low-confidence throws** refer to the evaluated whip families across **86/88/90/92/94**, with the medium-confidence choke-lift hold also gated. For slot 90, `3132 → 3133` is a submission, `3252 → 3253` a pin, and `3362 → 3363` a submission. Those three loop receivers (`14841`, `14783`, `14856`) still lack a reviewed placement. Reference-only slot-90 `3202 → 3203` also needs seam review despite `13808` having a placement. Across the **31** editor slot-90 choices and the reference roster, catch second fields need special treatment. The slot-90 reference includes `3380` (`14792/14793`), which the editor excludes because `14793` is a known identity gap. The other whip family with this issue, `3270` (`14902/14903`), is absent from slot-90 defaults and editor choices. These fields are unused by the live actor-only catch lead-in. Apply the established throw preflight to the defender’s derived `91` and keep its approved owner and ending. [Slot-90 owner inventory](../animations/chained-counters-tb-packet.md) · [CT-D3 gates](CHAINED-COUNTERS-TB-SPEC.md)

### Load and certification contract

`strikeClipFiles` currently includes the Batch 5 catch lead-ins, throw/hold pairs and direct links, but none of `11904` or `16684–16783`. The union below is raw GLB bytes by file ID, before compression or browser caching. It prices candidate sets only. These files have no accepted running placement or selector yet. [Startup collector](../../src/data/combat/strikeClips.ts) · [Shared resources in Match Dev](../../src/data/combat/matchDevFixture.ts)

| Proposed union | Match Dev delta | All 23 Singles delta |
| --- | --- | --- |
| Load shared `11904` and fetch the normal throw pair on demand | **+1 file / 105,504 bytes** | **+1 / 105,504 bytes** |
| Shared `11904` and both assigned normal throw pairs at startup | **+5 / 523,620 bytes** | **+19 / 2,026,040 bytes** |
| Same plus all currently assigned source lead-ins, to bound family-specific clocks | **+7 / 735,424 bytes** | **+28 / 2,977,284 bytes** |
| Same plus all currently assigned `+4` alternates | **+11 / 1,159,892 bytes** | **+46 / 4,918,596 bytes** |

If all editor families were resident, shared attempt plus normal throws cost **41 files / 4,374,308 bytes**. All 100 catalog files plus the shared attempt cost **101 files / 10,791,368 bytes**. Under a Strategy A style split, the host can resolve the actual edited participant’s reachable closures and load them before play or before an attempt is armed, or stage a documented pending phase to load pairs. `StrikePreview.stageClips` has pair-keyed cancellation/diagnostics and is currently used during locked or ground engagements. The running solo attempt has no existing `Engagement` key, so lazy loading at contact needs an explicit lifecycle, two-turn revalidation, and an input/motion clock contract. The CPU state-3 policy currently offers running B, evasions and navigation/stop. Host certificates have no running-grapple bit and CPU actions have no two-update A gesture for this branch. Human-first still requires testing CPU as the defender if its existing L gesture can redirect. Later CPU opt-in needs pad-only policy, progress leaves, run-versus-grab threat classification and both resource and execution gates. [Preview loader](../../src/ui/combat/strikePreview.ts#L817) · [Host certificates](../../src/ui/combat/matchBootstrap.ts#L539) · [CPU actions](../../src/game/combat/cpu/actions.ts#L439) · [CPU policy](../../src/game/combat/cpu/policy.ts#L458) · [Perception](../../src/game/combat/cpu/perception.ts#L49)

### Open running-grapple decisions and acceptance

| Decision | Evidence needed before integration |
| --- | --- |
| **RG-D1 State and selection** | Confirm `85/86` versus `160/161`, solo `80` step/clock and connection role, capability and rear selection, and priority over B/R/L, rebound, run-stop and hurdle. Establish whether `104/105` works on only ring/same floor or any rope/corner targets. |
| **RG-D2 Attempt file and clock** | Approve explicit identity and timing for `11904`, inclusive hit bounds, retry/whiff end, authored motion and whether to preserve each of the six distinct lead-ins. Resolve selection timing if the contact that determines the slot comes after the lead-in started. |
| **RG-D3 Contact and mesh fit** | Measure supported normal pairs (all 20, including the 11 outside Singles) and, if selected, alternates. Approve reach and yaw edges, which bodies are eligible, sweep vs point search, deterministic contact order and frame-0 pelvis/rope/post limits. Choose on-rope/floor refusal behavior plus actor facing and run/collision cleanup. |
| **RG-D4 Reversal and giant behavior** | Resolve whether `+4` ever plays, through what trigger, clock and owner. Test a timed L block, possible front `t9` or immediate rear/giant swap only where source evidence establishes it, and use the actual `works_on_a_giant` decisions for Andre and a custom giant. |
| **RG-D5 Running-block slot 90** | Decide whether rear incoming attempts can be blocked, exact contact-to-counter timing, which slot-90 phase starts at the block and what the 13 gated Singles owners do. Require mesh and continuation approval to widen the whitelist. Retest ordinary `108/109`, dazed responses and voluntary/normal/strong/Special standing catches. |
| **RG-D6 Effects and releases** | Keep the stored damage row separate from the chosen paired files, define damage/Spirit exactly once after valid entry, preserve built-in end turns and posture, and settle actor-lying exits and maximum paired snap. Existing pin, submission, chained and rope effects need their own validation if any new route selects them. |
| **RG-D7 Load and CPU gate** | Choose eager closure or a bounded staged fetch for each host and edited moveset. Verify cold and failed fetch, cancel/rejoin/reset and no resource mutation during the match turn. Prove human and pad-only CPU interactions, front/back, run-start/whip exclusion, exact contact and L window edges, both index orders, replay/certificate deltas and real-input Chromium. |

## 3. Slice 2 — Remaining catalog ground moves

### Scope, identity and ownership

Appendix B enumerates **71** receiver placements below `likely`: **3 `hypothesis`** (2 upper-body, 1 lower-body) and **68 `assumed`** (45 upper-body, 16 lower-body, 7 ground reversals). The 71 receivers join to **71** actors, **77** masters and **71** damage records. Every selected receiver/actor and actual playable parent or continuation dependency has a matching catalog identity, gameplay timing and `actor_path`. None intersect the handoff’s 19 gaps and these files have **0** live `clipGap`s. All **142** selected files resolve by move record/role without an explicit file-map row. The `assumed` placements all publish `[0,0,0]` roots and yaw `0`, which still require evidence of fit. The standing parent aliases of record `68` allocate data-only continuations off `13090/13091`, the no-animation sentinel pair excluded by `availableAttack`. [Catalog](../../data/animations/animations.json) · [Clip identity rules](../../src/data/combat/animations.ts#L20) · [Paired preload predicate](../../src/data/combat/groundGrappleClips.ts) · [Attack selection](../../src/game/combat/attackSelection.ts#L21)

- **Production resolution.** There are **22** distinct reference profiles in the 23-person roster plus AKI Man borrowing Steve Austin. The remaining reference set contains **42** actual profiles. Counting 23 against 64 as if AKI Man were a separate No Mercy wrestler would give 41 and omit a reference profile. `nm-resolved-movesets.csv` first-costume IDs were joined to `rosterIndex`. All relevant live assignments matched those rows. `moves.json` is category/editor metadata. Live save/moveset validation is in `src/data/save/wrestlers.ts`, catalog donor/roster resolution is in `src/data/combat/`, and selected user records are published through `src/data/wrestlers.ts`. [Reference profiles](../../data/reference/no-mercy/_all-wrestlers.json) · [Roster](../../src/data/combat/singlesRoster.ts) · [Move catalog](../../data/combat/moves.json) · [Save validation](../../src/data/save/wrestlers.ts) · [User wrestler store](../../src/data/wrestlers.ts)
- **Ownership by actual selection.** Default reference movesets reference **46/71** receivers (**51** distinct masters, **265** assignments including loops and untraced slots). Singles reference **6/71** (**7** masters, **74** assignments), including one direct opener assignment, three mat-loop assignments and one inert standing Armbar continuation assigned to Andre. The remaining Singles assignments belong to untraced `253/255` and slot `253` loops. The 64 reference defaults use **23** different direct masters in `155–158`/`236–251` across **30** assignments. The editor accepts **38** base masters across **54** stored slot/master choices (including aliases and untraced slots), and those picks plus their resolved loops touch **59/71** receivers. These are tested options on a synthetic Austin-donor edit. [Editor options](../../src/data/characters/movesetEditor.ts) · [Live resolver](../../src/data/combat/movesets.ts)
- **Slots and posture.** Live `Mat.requestGroundGrapple` enters `70/71` from standing against unpaired attackable state `49`, on the same surface at **<100 cm**. Head-first slots are `236/237` (face up), `238/239` (face down), `244/245` (sitting up) and `246/247` (all-fours). Feet-first slots are `240/241` (face up), `242/243` (face down), `248/249` (sitting up) and `250/251` (all-fours). Flat Special slots `155–158` replace the corresponding even slots and use the defender’s copy for eligible A+B steal. Posture and approach are captured at entry. The first qualifying A/B/L/R during `71` setup can consume one Spirit roll, subject to Special and companion gates, with the defender owning the fixed odd slot for that posture. Its wall check can decline the reversal and use the original opener with the roll consumed. [Slot map](../../data/reference/no-mercy/nm-slot-map.csv) · [Mat selector](../../src/game/combat/matRules.ts#L249) · [Mat request and reversal](../../src/game/combat/mat.ts#L900)
- **Seven reversal-family clips.** The Appendix B reversal rows are families `12100/12101`, `12110/12111`, `12120/12121`, and `12130`, intended by category for `252`, `253`, `254`, and `255` respectively. `253` Triangle Hold/Armbar Double Reversal and `255` Ebi are present for **64/64** reference or **23/23** Singles owners each. `252/254` have **0** bundled owners. The slot CSV explicitly has no match selector for any of these. The editor presents the base choices through category metadata. Current fixed `237–251` masters are `11720, 11730, 11950, 11960, 12080, 12090, 16170, 16190`. All eight already pass reviewed-placement loading and the CPU ground-roll fixture. Two of these handle all-fours and two handle sitting-up. None is one of the seven residual reversal-family files. No verified head/feet/face-up/down input class exists for `252–255`. [Ground reversal source and release](CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC.md) · [Source slot selectors](../../data/reference/no-mercy/nm-slot-map.csv)

### Three `hypothesis` gates

| Receiver | Current failure and promotion requirements |
| --- | --- |
| **`15740` Armbar 01 part 2** (`15739/15740`, record `68`) | Ground opener `11500/1490` (`15737/15738`) at `155` for Chris Benoit and at `155/236` in the broader ownership/editor catalog. `11510/1491` Armbar 02 (`15747/15748`) reuses the loop via `11511/68`, and its own opener remains `assumed`. Several other families reuse the same record, including non-ground parents (Appendix B). The likely Armbar 01 opener runs, but human completion reports **missing hold continuation** and `{cpu:true}` refuses the branch. The CS-D7 mesh pass found **13–14 cm** interpenetration and no valid hand contact at the 1.00 m class kneel. At **1.25 m** the proposed receiver loop `[0.21, 0, 0.50] m` gives one hand contact through the sampled loop. Fit the opener and handoff for each approved parent, preserve loading for aliases and confirm rope/tap-out/kick-out semantics under the existing submission route. |
| **`15902` Eye Gouge part 2** (`15901/15902`, record `1501`, master `11561`) | Bradshaw and Bull Buchanan use `11560/1500` (`15899/15900`) at `236`. The opener is `likely` and the loop blocks human completion and CPU certification. Evidence proposes **1.25 m** kneel and `[-0.01, 0, 1.27] m` continuation fit. Verify per-move kneel and the measured handoff, defensive roll, rope behavior and escape. `0x400` enters `72/73`. The continuation’s own submission flag controls tap-out. |
| **`16501` Release German Suplex** (`16500/16501`, `11920/1561`) | Chris Benoit slot `158` is the only direct Singles pick. Reference defaults assign it at `158`. The editor also exposes `242`. **Missing ground move** occurs before paired playback under the `likely` requirement. The provisional `[0,0,1.40] m / 0°` fit still showed **13.9–14.6 cm** torso penetration at 1.30–1.40 m and a **3.31 m** footprint. Both authoring end codes are lying (`20/21`), but live `attackEnding` would release the actor to `48` and the receiver to `49`. Verify mesh fit, legal ring/floor space and the actor’s exit before promoting. Promotion also changes certification of Benoit’s regular `242` posture because `158` can replace it. |

The selected 1.25 m values are measurements from the existing evidence packet. The current `Mat.alignKneel` uses posture-only `groundClassPlacement`. The move, potential reversal and any Special steal are resolved after the interpolation. An approved per-move approach needs deterministic planning with the final posture, correct owner and a defined fallback if the choice changes during the ground setup. [CS-D7/D8 and open questions](CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC.md#11-open-questions) · [Kneel interpolation](../../src/game/combat/mat.ts#L1485) · [Class distances](../../src/game/combat/matRules.ts#L23)

### Completion, continuations and live loading

| Touchpoint | Audit and integration consequence |
| --- | --- |
| `groundGrappleClips.ts` and `strikePreview.ts` | Numeric identity, timing, exact `actorPath` and `likely` are required for ground pairs. `groundGrappleClips` preflights `attackEnding` and supports release, hold and pin. CPU mode requires a reviewed loop when one is needed. Human mode may return the reviewed opener alone when its allocated continuation has unreviewed clips. This produces a named Mat continuation gap at completion. `ContinuationResolutionError` fails both modes before starting a paired throw. Preview’s generic paired placement hook also refuses non-`likely` under `moves/ground/`, including an alias used in a standing move. Promotion alone works only for a known route, correct roots, fit and valid ending data. [Ground resolver](../../src/data/combat/groundGrappleClips.ts) · [Preview guard](../../src/ui/combat/strikePreview.ts#L307) |
| `pairedHandoffs.ts`, `Mat.prepareHold`, `PairedMoves` | The game consumes clip end turns, damage and receiver outcomes only after the ending is ready. Mat handles `68/69` pin, `72/73` submission and `74/75` pin-hold with director rule/rope authority. Same-take continuation consumes the outgoing pelvis delta. Fitted parent mappings select an override or matched receiver placement. Assumed loops need a fit from the actual parent and an exit/rope check. A continuation record’s `0x400` can correctly describe a live loop. Calling `attackEnding` on that loop in isolation often yields “Hold at slot … has no allocated continuation.” The Mat loop uses its own completion handler. Treat a real parent that throws as a data gap. [Handoffs](../../src/data/combat/pairedHandoffs.ts) · [Hold commit](../../src/game/combat/mat.ts#L629) · [Pair ending](../../src/game/combat/pairedMoves.ts#L240) |
| Real missing allocations | The editor accepts **13** base masters that fail `attackEnding` with “Hold at slot … has no allocated continuation” in the affected candidate/parent closure: `11540, 11550, 11610, 11620, 11640, 11650, 11700, 11740, 11750, 12100, 12120, 16660, 16670`. All thirteen have an exported `M+1` candidate. Twelve of those loops are in scope. `11700` has the already `likely` loop `11701/1524` (`15987/15988`) as a potential reuse. The resolver allocates only approved families, in ascending parent-slot order. Keep slot numbers dynamic and prove the `master`/record relationship for each parent (including moveset duplicates and editor picks). [Allocation logic](../../src/data/combat/movesets.ts#L57) · [Ending resolver](../../src/game/combat/moveEndings.ts#L42) |
| Current ending types | The scoped pairs and parent/loop closure have zero nonzero `link_slot` and zero nonzero location codes. Ordinary release, explicit pins and holds are the applicable paths. End codes in Appendix B preserve the source distinctions, including lying/sitting, stance, and hold flags. Code `0` alone gives generic stance on a release. Code `2` generally gives `48`. The special kneel-to-`12157` rebase is currently restricted to existing odd-slot ground reversals (plus adjacent non-ground pair routes). A code-2 ground opener, an actor-lying clip, and any future linkage require their own exit checks. [Posture and state](../../src/game/combat/reactionRules.ts#L96) · [Paired release rules](../../src/game/combat/strikeCombat.ts#L98) |
| Edited wrestlers and preload | An edited/custom wrestler rebuilds stored, fixed and derived slots and continuation allocations from the validated donor and overrides. Bootstrap loads the actual participant startup sets. The existing `groundLoads`/`stageClips` mechanism fetches approved ground combat closure on demand and exposes missing clips by file and phase. Strategy A leaves the `537/914` startup counts unchanged for a data-only eligible promotion. Preloading the currently selected in-scope ground dependencies and their parents/loops would add **0** files for Match Dev and **10 files / 1,023,688 bytes** across all 23 Singles (`15737–15740`, `15899–15902`, `16500–16501`), excluding untraced slots and non-ground parents. A playable alternate selector for `252–255` needs a separate load contract. Test a cold custom donor/override launch and matching humans/CPU controllers. [Custom roster launch](../../src/data/combat/singlesRoster.ts#L306) · [Host startup](../../src/ui/combat/matchBootstrap.ts#L129) · [Ground staging](../../src/ui/combat/strikePreview.ts#L817) |
| CPU and replay | Legal ground actions use the geometry facts and certified posture openers. The host requires safe location and ending, pin rules/loop resources, and certification of an available Special replacement before allowing the base posture. `groundRoll` certifies all eight fixed reversal pairs plus loaded `12157`. Slots `252–255` are outside this set. Preserve per-update input/RNG ownership and explicit held/edge semantics. Recompute the 529 certificates and rerun the 110 M10-08 fixture with the same ordered hash algorithm. Add cases for edited donors, human/CPU roles, wall-refused reversal followed by opener, and the newly approved loops. [Host certificates](../../src/ui/combat/matchBootstrap.ts#L701) · [CPU action enumeration](../../src/game/combat/cpu/actions.ts#L387) · [CPU observation](../../src/game/combat/cpu/perception.ts#L49) |

A disposable in-memory probe changed placement **status only** and rebuilt all 529 certificates. It reproduced the baseline digest before testing the increments below. The probe isolates the automatic effect of the current gate and keeps the existing geometry, clocks and allocations. It supplies no visual or runtime approval for these branches. All runs retained **529** ground-roll certifications.

| Status promoted in the probe | Newly certified regular posture | Changed certificates | Total certified ground openers |
| --- | --- | --- | --- |
| `15740` | Benoit `236` through possible Special `155` | 23 | 4,163 |
| `15902` | Bradshaw and Bull Buchanan `236` | 46 | 4,186 |
| `16501` | Benoit `242` through possible Special `158` | 23 | 4,163 |
| All 71 | These same four actor/slot combinations | 69 | 4,232 |

### Open ground-move decisions and acceptance

| Decision | Evidence needed before integration |
| --- | --- |
| **GM-D1 Placement coverage** | Mesh-fit each assessed actor/receiver in its approach class and actual paired render pose. Prioritize 23-player reachable picks, then reference-only/editor-only families. Keep each unresolved placement below `likely`, including the shared receiver alias cases. |
| **GM-D2 Per-move kneel and Release German** | Decide preselection and interpolation for Armbar 01, Eye Gouge and alternative openers. Confirm measured distance/transform/seam for each parent and interrupted/canceled setup. Resolve Release German torso overlap and 3.31 m travel on ring, rope-side and floor geometry. |
| **GM-D3 Continuation allocation and endings** | Trace the 13 unallocated parent branches, prove whether they need `M+1`, another source loop, or a different ending. For allocated loops review same-take or fitted rebases, error handling before effects, hold wrench cadence, escape and director pin/rope outcomes. Preserve other uses of record `68`. |
| **GM-D4 Untraced reversal families** | Establish an actual selector, input window, role, initial posture and ownership for `252–255` or leave the routes closed. Do not widen the effective `237–251` reversal table on a matching name. Verify head/feet × sitting/all-fours for the existing fixed routes and both ring and floor refusal paths. |
| **GM-D5 Safe release and fit** | Approve actor kneel/lying recovery against raw and rendered endpoints, wall checks, ring/floor permissions and any additional protected transitions. Measure the maximum legal snap, pin after landing, and kind-specific release before adding broad code-2 behavior. |
| **GM-D6 Host loader and CPU policy** | Specify Strategy A for edited and default routes, preflighting missing/canceled loads and matching human and CPU eligibility. Measure roster certificate deltas, replay first divergences and reproducibility, and add focused browser and pad cases for each newly reachable opener, loop, pin and reversal, including Special steals. |

## Handoff status

Phase A1 records the current baseline and the full source/catalog contract. Running integration awaits agreement on the actual pair states, shared versus family lead-ins, stored damage versus paired playback, and the defender-owned slot-90 fallback. Ground integration awaits per-move fits, continuation allocation and the route decision for `252–255`. Blender review and changes to gameplay are separate Run tasks. This status lives in this audit under the assigned one-file scope.

### Appendix A. Running families and every stored assignment

Each phase lists `master/record · actor/second file · actor/second endCode`. In the stored row the second file is the drawing used as the normal throw’s **actor**. The last column gives actual slot using `104` or `105`, followed by Production Singles / reference-owner counts and the editor move ID. A zero roster count marks a Creator-only family. The two roster columns overlap.

| Family | Stored lead-in | Normal candidate (+2) | Alternate export (+4) | Lead-in length · window | Slot · Singles/ref | Creator ID |
| --- | --- | --- | --- | --- | --- | --- |
| Chin Breaker | 3520/575 · 16744/16745 · 1/1 | 3522/576 · 16745/16746 · 1/20 | 3524/577 · 16747/16748 · 2/21 | 54 · 20–21 | 104 · 0/1 | `chin_breaker` |
| Chokeslam | 3530/578 · 16704/16705 · 1/2 | 3532/579 · 16705/16706 · 2/38 | 3534/580 · 16707/16708 · 2/21 | 54 · 20–21 | 104 · 0/0 | `chokeslam` |
| Head Scissor Takedown 01 | 3540/581 · 16689/16690 · 1/38 | 3542/582 · 16690/16691 · 38/20 | 3544/583 · 16692/16693 · 2/21 | 54 · 20–21 | 104 · 4/10 | `head_scissor_takedown_01_running_front_grapple` |
| Head Scissor Takedown 02 | 3550/584 · 16729/16730 · 1/2 | 3552/585 · 16730/16731 · 2/20 | 3554/586 · 16732/16733 · 2/21 | 54 · 20–21 | 104 · 1/3 | `head_scissor_takedown_02_running_front_grapple` |
| Hurracanrana | 3560/587 · 16709/16710 · 1/2 | 3562/588 · 16710/16711 · 2/20 | 3564/589 · 16712/16713 · 2/21 | 54 · 20–21 | 104 · 0/0 | `hurracanrana_running_front_grapple` |
| Jump Swinging DDT | 3570/590 · 16734/16735 · 1/2 | 3572/591 · 16735/16736 · 2/38 | 3574/592 · 16737/16738 · 2/21 | 54 · 20–21 | 104 · 1/2 | `jump_swinging_ddt_running_front_grapple` |
| Monkey Flip | 3580/593 · 16714/16715 · 1/20 | 3582/594 · 16715/16716 · 20/20 | 3584/595 · 16717/16718 · 2/21 | 54 · 20–21 | 104 · 3/5 | `monkey_flip_running_front_grapple` |
| Neck Breaker | 3590/596 · 16684/16685 · 1/2 | 3592/597 · 16685/16686 · 2/20 | 3594/598 · 16687/16688 · 2/21 | 56 · 15–16 | 104 · 5/15 | `neck_breaker` |
| Rock Spinning DDT | 3600/599 · 16749/16750 · 1/20 | 3602/600 · 16750/16751 · 20/20 | 3604/601 · 16752/16753 · 1/21 | 55 · 19–20 | 104 · 0/2 | `rock_spinning_ddt` |
| Running DDT 01 | 3610/602 · 16739/16740 · 1/20 | 3612/603 · 16740/16741 · 20/22 | 3614/604 · 16742/16743 · 2/21 | 54 · 20–21 | 104 · 0/3 | `running_ddt_01` |
| Running DDT 02 | 3620/605 · 16719/16720 · 1/20 | 3622/606 · 16720/16721 · 20/22 | 3624/607 · 16722/16723 · 2/21 | 54 · 20–21 | 104 · 0/2 | `running_ddt_02` |
| Sambo Suplex | 3630/608 · 16699/16700 · 1/2 | 3632/609 · 16700/16701 · 2/38 | 3634/610 · 16702/16703 · 2/21 | 54 · 20–21 | 104 · 0/1 | `sambo_suplex_running_front_grapple` |
| Swinging Neck Breaker | 3640/611 · 16724/16725 · 1/2 | 3642/612 · 16725/16726 · 2/20 | 3644/613 · 16727/16728 · 2/21 | 54 · 20–21 | 104 · 9/17 | `swinging_neck_breaker` |
| T-Bone Suplex | 3650/614 · 16694/16695 · 1/2 | 3652/615 · 16695/16696 · 2/38 | 3654/616 · 16697/16698 · 2/21 | 54 · 20–21 | 104 · 0/3 | `t_bone_suplex` |
| Bulldog | 3660/617 · 16754/16755 · 1/2 | 3662/618 · 16755/16756 · 2/21 | 3664/619 · 16757/16758 · 2/20 | 56 · 15–16 | 105 · 15/38 | `bulldog_running_back_grapple` |
| Face Crusher 01 | 3670/620 · 16759/16760 · 1/1 | 3672/621 · 16760/16761 · 1/21 | 3674/622 · 16762/16763 · 1/20 | 55 · 19–20 | 105 · 4/12 | `face_crusher_01` |
| Face Crusher 02 | 3680/623 · 16764/16765 · 1/1 | 3682/624 · 16765/16766 · 1/21 | 3684/625 · 16767/16768 · 1/20 | 55 · 19–20 | 105 · 0/2 | `face_crusher_02` |
| Half Nelson Suplex | 3690/626 · 16774/16775 · 1/2 | 3692/627 · 16775/16776 · 2/20 | 3694/628 · 16777/16778 · 2/20 | 54 · 20–21 | 105 · 0/2 | `half_nelson_suplex_running_back_grapple` |
| Release German Suplex | 3700/629 · 16779/16780 · 1/2 | 3702/630 · 16780/16781 · 2/21 | 3704/631 · 16782/16783 · 2/20 | 54 · 20–21 | 105 · 4/8 | `release_german_suplex_running_back_grapple` |
| Two Handed Facebuster | 3710/632 · 16769/16770 · 1/13 | 3712/633 · 16770/16771 · 13/20 | 3714/634 · 16772/16773 · 1/20 | 47 · 20–21 | 105 · 0/2 | `two_handed_facebuster` |

Reference numbers are original CSV `wrestler_id` values for the first costume. The other three costume rows repeat slots 104/105. The Singles column marks the actual Production roster. AKI Man inherits Austin’s complete moveset. Column 90→91 lists the defensive catch master and its derived throw. It is useful for both the incoming-run block and the ordinary strong-whip route.

| Wrestler ID | Reference ID | Singles | 104 | 105 | 90→91 |
| --- | --- | --- | --- | --- | --- |
| the-rock | 0 | — | 3600 | 3680 | 3300→3302 |
| steve-austin | 4 | yes | 3640 | 3660 | 3360→3362 |
| undertaker | 8 | — | 3610 | 3660 | 3200→3202 |
| kane | 12 | — | 3610 | 3660 | 3200→3202 |
| steven-richards | 16 | — | 3590 | 3670 | 3140→3142 |
| mankind | 20 | — | 3640 | 3660 | 3130→3132 |
| cactus-jack | 24 | yes | 3640 | 3660 | 3130→3132 |
| mick-foley | 28 | — | 3640 | 3660 | 3130→3132 |
| shawn-michaels | 32 | — | 3640 | 3670 | 3230→3232 |
| triple-h | 36 | — | 3520 | 3660 | 3360→3362 |
| x-pac | 40 | — | 3540 | 3670 | 3360→3362 |
| mr-ass | 44 | — | 3540 | 3660 | 3190→3192 |
| road-dogg | 48 | — | 3640 | 3660 | 3280→3282 |
| chris-benoit | 52 | yes | 3580 | 3700 | 3130→3132 |
| dean-malenko | 56 | yes | 3540 | 3660 | 3300→3302 |
| perry-saturn | 60 | — | 3650 | 3670 | 3190→3192 |
| eddie-guerrero | 64 | yes | 3540 | 3700 | 3410→3412 |
| chris-jericho | 68 | yes | 3580 | 3670 | 3300→3302 |
| kurt-angle | 72 | — | 3590 | 3660 | 3360→3362 |
| tazz | 76 | — | 3650 | 3700 | 3300→3302 |
| test | 80 | — | 3590 | 3660 | 3360→3362 |
| godfather | 84 | — | 3640 | 3660 | 3260→3262 |
| d-lo-brown | 88 | yes | 3540 | 3660 | 3300→3302 |
| val-venis | 92 | — | 3590 | 3660 | 3390→3392 |
| ken-shamrock | 96 | — | 3620 | 3700 | 3220→3222 |
| rikishi | 100 | — | 3590 | 3660 | 3310→3312 |
| grand-master-sexay | 104 | — | 3620 | 3660 | 3260→3262 |
| scotty-too-hotty | 108 | — | 3640 | 3710 | 3300→3302 |
| edge | 112 | yes | 3540 | 3670 | 3260→3262 |
| christian | 116 | yes | 3580 | 3670 | 3260→3262 |
| matt-hardy | 120 | — | 3570 | 3670 | 3220→3222 |
| jeff-hardy | 124 | — | 3540 | 3670 | 3220→3222 |
| faarooq | 128 | yes | 3640 | 3660 | 3310→3312 |
| bradshaw | 132 | yes | 3590 | 3700 | 3300→3302 |
| d-von-dudley | 136 | yes | 3640 | 3660 | 3180→3182 |
| buh-buh-ray-dudley | 140 | yes | 3640 | 3660 | 3190→3192 |
| hardcore-holly | 144 | — | 3640 | 3660 | 3260→3262 |
| crash | 148 | yes | 3640 | 3660 | 3260→3262 |
| big-boss-man | 152 | yes | 3590 | 3660 | 3390→3392 |
| albert | 156 | yes | 3640 | 3660 | 3340→3342 |
| al-snow | 160 | yes | 3550 | 3700 | 3410→3412 |
| steve-blackman | 164 | — | 3590 | 3660 | 3300→3302 |
| british-bulldog | 168 | yes | 3640 | 3660 | 3190→3192 |
| mark-henry | 172 | — | 3590 | 3660 | 3300→3302 |
| viscera | 176 | — | 3590 | 3660 | 3330→3332 |
| andre-the-giant | 180 | yes | 3590 | 3660 | 3250→3252 |
| bull-buchanan | 184 | yes | 3590 | 3660 | 3180→3182 |
| essa-rios | 188 | yes | 3570 | 3670 | 3300→3302 |
| taka-michinoku | 192 | — | 3540 | 3660 | 3260→3262 |
| chyna | 196 | yes | 3590 | 3660 | 3360→3362 |
| stephanie-mcmahon | 200 | — | 3610 | 3690 | 3400→3402 |
| tori | 204 | — | 3540 | 3670 | 3360→3362 |
| terri | 208 | — | 3580 | 3660 | 3260→3262 |
| trish-stratus | 212 | — | 3550 | 3700 | 3410→3412 |
| lita | 216 | — | 3540 | 3670 | 3410→3412 |
| ivory | 220 | — | 3580 | 3660 | 3260→3262 |
| linda-mcmahon | 224 | — | 3630 | 3690 | 3380→3382 |
| the-kat | 228 | — | 3650 | 3680 | 3320→3322 |
| mae-young | 232 | — | 3640 | 3660 | 3360→3362 |
| ho | 236 | — | 3590 | 3700 | 3260→3262 |
| vince-mcmahon | 240 | — | 3600 | 3710 | 3210→3212 |
| shane-mcmahon | 244 | — | 3640 | 3660 | 3250→3252 |
| earl-hebner | 248 | — | 3590 | 3660 | 3290→3292 |
| jim-ross | 252 | — | 3550 | 3660 | 3130→3132 |
| aki-man | Austin donor | yes | 3640 | 3660 | 3360→3362 |

<details>
<summary>Running catalog GLB names and authored clocks</summary>

All paths below are under `assets/animations/moves/running/running-grapple/` and add `.glb`. Parentheses give numeric file and gameplay updates. The catalog’s `reversal` stems appear here as exported.

| Stored master | Lead-in | Normal actor / receiver | Alternate actor / receiver |
| --- | --- | --- | --- |
| 3520 | `chin-breaker-start` (16744, 54) | `chin-breaker` (16745, 53)<br>`chin-breaker-target` (16746, 57) | `chin-breaker-reversal` (16747, 75)<br>`chin-breaker-reversal-target` (16748, 55) |
| 3530 | `chokeslam-start` (16704, 54) | `chokeslam` (16705, 75)<br>`chokeslam-target` (16706, 72) | `chokeslam-reversal` (16707, 75)<br>`chokeslam-reversal-target` (16708, 55) |
| 3540 | `head-scissor-takedown-01-running-front-grapple-start` (16689, 54) | `head-scissor-takedown-01-running-front-grapple` (16690, 52)<br>`head-scissor-takedown-01-running-front-grapple-target` (16691, 59) | `head-scissor-takedown-01-running-front-grapple-reversal` (16692, 75)<br>`head-scissor-takedown-01-running-front-grapple-reversal-target` (16693, 55) |
| 3550 | `head-scissor-takedown-02-running-front-grapple-start` (16729, 54) | `head-scissor-takedown-02-running-front-grapple` (16730, 69)<br>`head-scissor-takedown-02-running-front-grapple-target` (16731, 69) | `head-scissor-takedown-02-running-front-grapple-reversal` (16732, 75)<br>`head-scissor-takedown-02-running-front-grapple-reversal-target` (16733, 55) |
| 3560 | `hurracanrana-running-front-grapple-start` (16709, 54) | `hurracanrana-running-front-grapple` (16710, 63)<br>`hurracanrana-running-front-grapple-target` (16711, 69) | `hurracanrana-running-front-grapple-reversal` (16712, 75)<br>`hurracanrana-running-front-grapple-reversal-target` (16713, 55) |
| 3570 | `jump-swinging-ddt-running-front-grapple-start` (16734, 54) | `jump-swinging-ddt-running-front-grapple` (16735, 91)<br>`jump-swinging-ddt-running-front-grapple-target` (16736, 95) | `jump-swinging-ddt-running-front-grapple-reversal` (16737, 75)<br>`jump-swinging-ddt-running-front-grapple-reversal-target` (16738, 55) |
| 3580 | `monkey-flip-running-front-grapple-start` (16714, 54) | `monkey-flip-running-front-grapple` (16715, 43)<br>`monkey-flip-running-front-grapple-target` (16716, 51) | `monkey-flip-running-front-grapple-reversal` (16717, 75)<br>`monkey-flip-running-front-grapple-reversal-target` (16718, 55) |
| 3590 | `neck-breaker-start` (16684, 56) | `neck-breaker` (16685, 49)<br>`neck-breaker-target` (16686, 46) | `neck-breaker-reversal` (16687, 65)<br>`neck-breaker-reversal-target` (16688, 51) |
| 3600 | `rock-spinning-ddt-start` (16749, 55) | `rock-spinning-ddt` (16750, 52)<br>`rock-spinning-ddt-target` (16751, 57) | `rock-spinning-ddt-reversal` (16752, 50)<br>`rock-spinning-ddt-reversal-target` (16753, 35) |
| 3610 | `running-ddt-01-start` (16739, 54) | `running-ddt-01` (16740, 41)<br>`running-ddt-01-target` (16741, 51) | `running-ddt-01-reversal` (16742, 75)<br>`running-ddt-01-reversal-target` (16743, 55) |
| 3620 | `running-ddt-02-start` (16719, 54) | `running-ddt-02` (16720, 41)<br>`running-ddt-02-target` (16721, 47) | `running-ddt-02-reversal` (16722, 75)<br>`running-ddt-02-reversal-target` (16723, 55) |
| 3630 | `sambo-suplex-running-front-grapple-start` (16699, 54) | `sambo-suplex-running-front-grapple` (16700, 73)<br>`sambo-suplex-running-front-grapple-target` (16701, 73) | `sambo-suplex-running-front-grapple-reversal` (16702, 75)<br>`sambo-suplex-running-front-grapple-reversal-target` (16703, 55) |
| 3640 | `swinging-neck-breaker-start` (16724, 54) | `swinging-neck-breaker` (16725, 55)<br>`swinging-neck-breaker-target` (16726, 38) | `swinging-neck-breaker-reversal` (16727, 75)<br>`swinging-neck-breaker-reversal-target` (16728, 55) |
| 3650 | `t-bone-suplex-start` (16694, 54) | `t-bone-suplex` (16695, 74)<br>`t-bone-suplex-target` (16696, 66) | `t-bone-suplex-reversal` (16697, 75)<br>`t-bone-suplex-reversal-target` (16698, 55) |
| 3660 | `bulldog-running-back-grapple-start` (16754, 56) | `bulldog-running-back-grapple` (16755, 65)<br>`bulldog-running-back-grapple-target` (16756, 51) | `bulldog-running-back-grapple-reversal` (16757, 49)<br>`bulldog-running-back-grapple-reversal-target` (16758, 46) |
| 3670 | `face-crusher-01-start` (16759, 55) | `face-crusher-01` (16760, 50)<br>`face-crusher-01-target` (16761, 35) | `face-crusher-01-reversal` (16762, 49)<br>`face-crusher-01-reversal-target` (16763, 46) |
| 3680 | `face-crusher-02-start` (16764, 55) | `face-crusher-02` (16765, 33)<br>`face-crusher-02-target` (16766, 35) | `face-crusher-02-reversal` (16767, 49)<br>`face-crusher-02-reversal-target` (16768, 46) |
| 3690 | `half-nelson-suplex-running-back-grapple-start` (16774, 54) | `half-nelson-suplex-running-back-grapple` (16775, 67)<br>`half-nelson-suplex-running-back-grapple-target` (16776, 82) | `half-nelson-suplex-running-back-grapple-reversal` (16777, 69)<br>`half-nelson-suplex-running-back-grapple-reversal-target` (16778, 69) |
| 3700 | `release-german-suplex-running-back-grapple-start` (16779, 54) | `release-german-suplex-running-back-grapple` (16780, 71)<br>`release-german-suplex-running-back-grapple-target` (16781, 51) | `release-german-suplex-running-back-grapple-reversal` (16782, 69)<br>`release-german-suplex-running-back-grapple-reversal-target` (16783, 69) |
| 3710 | `two-handed-facebuster-start` (16769, 47) | `two-handed-facebuster` (16770, 43)<br>`two-handed-facebuster-target` (16771, 49) | `two-handed-facebuster-reversal` (16772, 49)<br>`two-handed-facebuster-reversal-target` (16773, 46) |

</details>

### Appendix B. All 71 ground receivers

`actor/receiver` are embedded source file IDs, followed by runtime end codes. The actor path is the receiver’s catalog `pair.actor_path` in every row. `slot (master)` identifies each owned assignment. `→loop` identifies the parent’s runtime-allocated continuation. The same receiver can be a continuation of different families in different slots, including standing/apron parents. `CAW` lists tested editor assignments as `slot (master)`, or `slot→loop (child)` where choosing the parent on an Austin donor resolves that loop. A parent marked `!` is accepted by the editor but fails `attackEnding` with no allocated continuation. `Catalog slots` come from `moves.json` and can describe the parent or category rather than a live assignment. Posture labels describe the destination family’s starting target or the parent posture for a loop. The seven special reversal-family exports have no verified contact posture.

#### `moves/ground/lower-body/facing-down` (5)

| Receiver ID / actor ID | Files · end codes | Master/record | Posture | Catalog slots | Singles owners | Other reference owners | CAW |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `indian-deathlock-target`<br>`indian-deathlock` | 16470/16471 · 0/0 | 11890/1556 | Feet, down | 242 | — | 242 (11890) the-kat | 158 (11890), 242 (11890) |
| `indian-deathlock-part-2-target`<br>`indian-deathlock-part-2` | 16472/16473 · 0/0 | 11891/1557<br>parent 11890 | Feet, down | 242 | — | 242→loop (11891) the-kat | 158→loop (11891), 242→loop (11891) |
| `release-german-suplex-lower-body-facing-down-target`<br>`release-german-suplex-lower-body-facing-down` | 16500/16501 · 20/21 | 11920/1561 | Feet, down | 242 | 158 (11920) chris-benoit | — | 158 (11920), 242 (11920) |
| `ankle-lock-special-lower-body-facing-down-target`<br>`ankle-lock-special-lower-body-facing-down` | 16504/16505 · 0/0 | 16810/2134 | Feet, down | 158 | — | 158 (16810) ken-shamrock | 158 (16810) |
| `ankle-lock-special-lower-body-facing-down-part-2-target`<br>`ankle-lock-special-lower-body-facing-down-part-2` | 16506/16507 · 0/0 | 16811/2135<br>parent 16810 | Feet, down | 158 | — | 158→loop (16811) ken-shamrock | 158→loop (16811) |

#### `moves/ground/lower-body/facing-up` (12)

| Receiver ID / actor ID | Files · end codes | Master/record | Posture | Catalog slots | Singles owners | Other reference owners | CAW |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ankle-lock-lower-body-facing-up-target`<br>`ankle-lock-lower-body-facing-up` | 16300/16301 · 0/0 | 11740/1530 | Feet, up | 240 | — | — | 157 (11740)!, 240 (11740)! |
| `ankle-lock-lower-body-facing-up-part-2-target`<br>`ankle-lock-lower-body-facing-up-part-2` | 16302/16303 · 0/0 | 11741/1531<br>parent 11740 | Feet, up | 240 | — | — | — |
| `reverse-figure-4-leg-lock-target`<br>`reverse-figure-4-leg-lock` | 16320/16321 · 0/0 | 11810/1541 | Feet, up | 240 | — | 240 (11810) mae-young | 157 (11810), 240 (11810) |
| `reverse-figure-4-leg-lock-part-2-target`<br>`reverse-figure-4-leg-lock-part-2` | 16322/16323 · 0/0 | 11811/1542<br>parent 11810 | Feet, up | 240 | — | 240→loop (11811) mae-young | 157→loop (11811), 240→loop (11811) |
| `boston-crab-lower-body-facing-up-target`<br>`boston-crab-lower-body-facing-up` | 16330/16331 · 0/0 | 11750/1532 | Feet, up | 240 | — | — | 157 (11750)!, 240 (11750)! |
| `boston-crab-lower-body-facing-up-part-2-target`<br>`boston-crab-lower-body-facing-up-part-2` | 16332/16333 · 0/0 | 11751/1533<br>parent 11750 | Feet, up | 240 | — | — | — |
| `figure-4-pin-target`<br>`figure-4-pin` | 16360/16361 · 0/0 | 16760/2124 | Feet, up | 157 | — | 157 (16760) taka-michinoku | 157 (16760) |
| `figure-4-pin-part-2-target`<br>`figure-4-pin-part-2` | 16362/16363 · 0/0 | 16761/2125<br>parent 16760 | Feet, up | 157 | — | 157→loop (16761) taka-michinoku | 157→loop (16761) |
| `figure-4-leg-lock-target`<br>`figure-4-leg-lock` | 16380/16381 · 0/0 | 11760/1534 | Feet, up | 240 | — | 157 (11760) the-rock<br>240 (11760) jim-ross, shawn-michaels, trish-stratus | 157 (11760), 240 (11760) |
| `figure-4-leg-lock-part-2-target`<br>`figure-4-leg-lock-part-2` | 16382/16383 · 0/0 | 11761/1535<br>parent 11760 | Feet, up | 240 | — | 157→loop (11761) the-rock<br>240→loop (11761) jim-ross, shawn-michaels, trish-stratus | 157→loop (11761), 240→loop (11761) |
| `spinning-toe-hold-target`<br>`spinning-toe-hold` | 16392/16393 · 0/0 | 16780/2128 | Feet, up | 157 | — | 157 (16780) linda-mcmahon | 157 (16780) |
| `spinning-toe-hold-part-2-target`<br>`spinning-toe-hold-part-2` | 16394/16395 · 0/0 | 16781/2129<br>parent 16780 | Feet, up | 157 | — | 157→loop (16781) linda-mcmahon | 157→loop (16781) |

#### `moves/ground/reversals` (7)

| Receiver ID / actor ID | Files · end codes | Master/record | Posture | Catalog slots | Singles owners | Other reference owners | CAW |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `armbar-target`<br>`armbar` | 16258/16259 · 0/0 | 12100/1592 | Untraced | — | — | — | 252 (12100)! |
| `armbar-part-2-target`<br>`armbar-part-2` | 16260/16261 · 0/0 | 12101/1593<br>parent 12100 | Untraced | — | — | — | — |
| `triangle-hold-armbar-double-reversal-target`<br>`triangle-hold-armbar-double-reversal` | 16268/16269 · 0/0 | 12110/1594 | Untraced | — | 253 (12110) all 23 | 253 (12110) all 42 | 253 (12110) |
| `triangle-hold-armbar-double-reversal-part-2-target`<br>`triangle-hold-armbar-double-reversal-part-2` | 16270/16271 · 0/0 | 12111/1595<br>parent 12110 | Untraced | — | 253→loop (12111) all 23 | 253→loop (12111) all 42 | 253→loop (12111) |
| `rear-naked-choke-ground-reversals-target`<br>`rear-naked-choke-ground-reversals` | 16278/16279 · 0/0 | 12120/1596 | Untraced | — | — | — | 254 (12120)! |
| `rear-naked-choke-ground-reversals-part-2-target`<br>`rear-naked-choke-ground-reversals-part-2` | 16280/16281 · 0/0 | 12121/1597<br>parent 12120 | Untraced | — | — | — | — |
| `ebi-target`<br>`ebi` | 16288/16289 · 2/34 | 12130/1598 | Untraced | — | 255 (12130) all 23 | 255 (12130) all 42 | 255 (12130) |

#### `moves/ground/upper-body/facing-down` (6)

| Receiver ID / actor ID | Files · end codes | Master/record | Posture | Catalog slots | Singles owners | Other reference owners | CAW |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `rear-naked-choke-delay-target`<br>`rear-naked-choke-delay` | 15995/15996 · 0/0 | 11700/1525 | Head, down | 238 | — | — | 156 (11700)!, 238 (11700)! |
| `rings-of-saturn-target`<br>`rings-of-saturn` | 16015/16016 · 0/0 | 16740/2121 | Head, down | 156 | — | 156 (16740) perry-saturn | 156 (16740) |
| `rings-of-saturn-part-2-target`<br>`rings-of-saturn-part-2` | 16017/16018 · 0/0 | 16741/2122<br>parent 16740 | Head, down | 156 | — | 156→loop (16741) perry-saturn | 156→loop (16741) |
| `recliner-pin-target`<br>`recliner-pin` | 16025/16026 · 0/0 | 16730/2119 | Head, down | 156 | — | 156 (16730) taka-michinoku, the-kat | 156 (16730) |
| `recliner-pin-part-2-target`<br>`recliner-pin-part-2` | 16027/16028 · 0/0 | 16731/2120<br>parent 16730 | Head, down | 156 | — | 156→loop (16731) taka-michinoku, the-kat | 156→loop (16731) |
| `russian-neck-drop-special-upper-body-facing-down-target`<br>`russian-neck-drop-special-upper-body-facing-down` | 16035/16036 · 2/39 | 16750/2123 | Head, down | 156 | — | 156 (16750) linda-mcmahon | 156 (16750) |

#### `moves/ground/upper-body/facing-up` (31)

| Receiver ID / actor ID | Files · end codes | Master/record | Posture | Catalog slots | Singles owners | Other reference owners | CAW |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `armbar-01-part-2-target`<br>`armbar-01-part-2` | 15739/15740 · 0/0 | 433/68, 567/68, 573/68, 583/68, 1217/68, 11501/68, 11511/68<br>parent 11500, 11510<br>other family base 430, 560, 570, 580, 1210 | Head, up | 236 | 155→loop (11501) chris-benoit<br>58→loop (1217) andre-the-giant | 155→loop (11501) ken-shamrock, kurt-angle, steve-blackman<br>236→loop (11501) perry-saturn<br>236→loop (11511) the-rock<br>48→loop (1217) kane<br>51→loop (573) ho<br>56→loop (433) earl-hebner<br>58→loop (1217) viscera<br>61→loop (573) stephanie-mcmahon, taka-michinoku<br>61→loop (583) jim-ross, mae-young | 155→loop (11501), 155→loop (11511), 236→loop (11501), 236→loop (11511) |
| `armbar-02-target`<br>`armbar-02` | 15747/15748 · 0/0 | 11510/1491 | Head, up | 236 | — | 236 (11510) the-rock | 155 (11510), 236 (11510) |
| `sleeper-hold-upper-body-facing-up-target`<br>`sleeper-hold-upper-body-facing-up` | 15749/15750 · 0/0 | 11620/1510 | Head, up | 236 | — | — | 155 (11620)!, 236 (11620)! |
| `sleeper-hold-upper-body-facing-up-part-2-target`<br>`sleeper-hold-upper-body-facing-up-part-2` | 15751/15752 · 0/0 | 11621/1511<br>parent 11620 | Head, up | 236 | — | — | — |
| `triangle-hold-upper-body-facing-up-target`<br>`triangle-hold-upper-body-facing-up` | 15759/15760 · 0/0 | 11650/1516 | Head, up | 236 | — | — | 155 (11650)!, 236 (11650)! |
| `triangle-hold-upper-body-facing-up-part-2-target`<br>`triangle-hold-upper-body-facing-up-part-2` | 15761/15762 · 0/0 | 11651/1517<br>parent 11650 | Head, up | 236 | — | — | — |
| `surfboard-stretch-upper-body-facing-up-target`<br>`surfboard-stretch-upper-body-facing-up` | 15769/15770 · 0/0 | 11640/1514 | Head, up | 236 | — | — | 155 (11640)!, 236 (11640)! |
| `surfboard-stretch-upper-body-facing-up-part-2-target`<br>`surfboard-stretch-upper-body-facing-up-part-2` | 15771/15772 · 0/0 | 11641/1515<br>parent 11640 | Head, up | 236 | — | — | — |
| `eastern-stretch-upper-body-facing-up-target`<br>`eastern-stretch-upper-body-facing-up` | 15779/15780 · 0/0 | 11550/1498 | Head, up | 236 | — | — | 155 (11550)!, 236 (11550)! |
| `eastern-stretch-upper-body-facing-up-part-2-target`<br>`eastern-stretch-upper-body-facing-up-part-2` | 15781/15782 · 0/0 | 11551/1499<br>parent 11550 | Head, up | 236 | — | — | — |
| `front-headlock-special-upper-body-facing-up-target`<br>`front-headlock-special-upper-body-facing-up` | 15789/15790 · 0/0 | 16660/2106 | Head, up | 155 | — | — | 155 (16660)! |
| `front-headlock-special-upper-body-facing-up-part-2-target`<br>`front-headlock-special-upper-body-facing-up-part-2` | 15791/15792 · 0/0 | 16661/2107<br>parent 16660 | Head, up | 155 | — | — | — |
| `strangle-hold-target`<br>`strangle-hold` | 15799/15800 · 0/0 | 11630/1512 | Head, up | 236 | — | 155 (11630) perry-saturn | 155 (11630), 236 (11630) |
| `strangle-hold-part-2-target`<br>`strangle-hold-part-2` | 15801/15802 · 0/0 | 11631/1513<br>parent 11630 | Head, up | 236 | — | 155→loop (11631) perry-saturn | 155→loop (11631), 236→loop (11631) |
| `dragon-sleeper-target`<br>`dragon-sleeper` | 15809/15810 · 0/0 | 11540/1496 | Head, up | 236 | — | — | 155 (11540)!, 236 (11540)! |
| `dragon-sleeper-part-2-target`<br>`dragon-sleeper-part-2` | 15811/15812 · 0/0 | 11541/1497<br>parent 11540 | Head, up | 236 | — | — | — |
| `neck-wrench-upper-body-facing-up-target`<br>`neck-wrench-upper-body-facing-up` | 15819/15820 · 0/0 | 11610/1508 | Head, up | 236 | — | — | 155 (11610)!, 236 (11610)! |
| `neck-wrench-upper-body-facing-up-part-2-target`<br>`neck-wrench-upper-body-facing-up-part-2` | 15821/15822 · 0/0 | 11611/1509<br>parent 11610 | Head, up | 236 | — | — | — |
| `bow-pin-target`<br>`bow-pin` | 15829/15830 · 0/0 | 16640/2102 | Head, up | 155 | — | 155 (16640) ho, taka-michinoku | 155 (16640) |
| `bow-pin-part-2-target`<br>`bow-pin-part-2` | 15831/15832 · 0/0 | 16641/2103<br>parent 16640 | Head, up | 155 | — | 155→loop (16641) ho, taka-michinoku | 155→loop (16641) |
| `goku-raku-stretch-target`<br>`goku-raku-stretch` | 15849/15850 · 0/0 | 16680/2110 | Head, up | 155 | — | 155 (16680) mae-young | 155 (16680) |
| `goku-raku-stretch-part-2-target`<br>`goku-raku-stretch-part-2` | 15851/15852 · 0/0 | 16681/2111<br>parent 16680 | Head, up | 155 | — | 155→loop (16681) mae-young | 155→loop (16681) |
| `ultimate-punching-target`<br>`ultimate-punching` | 15879/15880 · 1/0 | 16700/2113 | Head, up | 155 | — | 155 (16700) earl-hebner | 155 (16700) |
| `ultimate-punching-part-2-target`<br>`ultimate-punching-part-2` | 15881/15882 · 1/0 | 16701/2114<br>parent 16700 | Head, up | 155 | — | 155→loop (16701) earl-hebner | 155→loop (16701) |
| `eye-gouge-part-2-target`<br>`eye-gouge-part-2` | 15901/15902 · 0/0 | 11561/1501<br>parent 11560 | Head, up | 236 | 236→loop (11561) bradshaw, bull-buchanan | 236→loop (11561) steven-richards | 155→loop (11561), 236→loop (11561) |
| `gangsta-stretch-target`<br>`gangsta-stretch` | 15923/15924 · 0/0 | 16670/2108 | Head, up | 155 | — | — | 155 (16670)! |
| `gangsta-stretch-part-2-target`<br>`gangsta-stretch-part-2` | 15925/15926 · 0/0 | 16671/2109<br>parent 16670 | Head, up | 155 | — | — | — |
| `peoples-elbow-special-upper-body-facing-up-target`<br>`peoples-elbow-special-upper-body-facing-up` | 15933/15934 · 12/20 | 16690/2112 | Head, up | 155 | — | 155 (16690) the-rock | 155 (16690) |
| `venis-grind-and-punch-upper-body-facing-up-target`<br>`venis-grind-and-punch-upper-body-facing-up` | 15935/15936 · 0/0 | 11660/1518 | Head, up | 236 | — | 236 (11660) val-venis | 155 (11660), 236 (11660) |
| `undertakers-pin-target`<br>`undertakers-pin` | 15945/15946 · 0/0 | 16710/2115 | Head, up | 155 | — | 155 (16710) kane, undertaker | 155 (16710) |
| `undertakers-pin-part-2-target`<br>`undertakers-pin-part-2` | 15947/15948 · 0/0 | 16711/2116<br>parent 16710 | Head, up | 155 | — | 155→loop (16711) kane, undertaker | 155→loop (16711) |

#### `moves/ground/upper-body/sitting-up` (10)

| Receiver ID / actor ID | Files · end codes | Master/record | Posture | Catalog slots | Singles owners | Other reference owners | CAW |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `front-headlock-upper-body-sitting-up-target`<br>`front-headlock-upper-body-sitting-up` | 16063/16064 · 0/0 | 12000/1574 | Head, sitting up | 244 | — | 244 (12000) jim-ross | 244 (12000) |
| `front-headlock-upper-body-sitting-up-part-2-target`<br>`front-headlock-upper-body-sitting-up-part-2` | 16065/16066 · 0/0 | 12001/1575<br>parent 12000 | Head, sitting up | 244 | — | 244→loop (12001) jim-ross | 244→loop (12001) |
| `eastern-stretch-upper-body-sitting-up-target`<br>`eastern-stretch-upper-body-sitting-up` | 16073/16074 · 0/0 | 11990/1572 | Head, sitting up | 244 | — | 244 (11990) the-kat | 244 (11990) |
| `eastern-stretch-upper-body-sitting-up-part-2-target`<br>`eastern-stretch-upper-body-sitting-up-part-2` | 16075/16076 · 0/0 | 11991/1573<br>parent 11990 | Head, sitting up | 244 | — | 244→loop (11991) the-kat | 244→loop (11991) |
| `buffalo-sleeper-hold-target`<br>`buffalo-sleeper-hold` | 16083/16084 · 0/0 | 11970/1568 | Head, sitting up | 244 | — | 244 (11970) linda-mcmahon, stephanie-mcmahon | 244 (11970) |
| `buffalo-sleeper-hold-part-2-target`<br>`buffalo-sleeper-hold-part-2` | 16085/16086 · 0/0 | 11971/1569<br>parent 11970 | Head, sitting up | 244 | — | 244→loop (11971) linda-mcmahon, stephanie-mcmahon | 244→loop (11971) |
| `dragon-sleeper-hold-target`<br>`dragon-sleeper-hold` | 16093/16094 · 0/0 | 11980/1570 | Head, sitting up | 244 | — | 244 (11980) vince-mcmahon | 244 (11980) |
| `dragon-sleeper-hold-part-2-target`<br>`dragon-sleeper-hold-part-2` | 16095/16096 · 0/0 | 11981/1571<br>parent 11980 | Head, sitting up | 244 | — | 244→loop (11981) vince-mcmahon | 244→loop (11981) |
| `ne-han-target`<br>`ne-han` | 16123/16124 · 0/0 | 12020/1578 | Head, sitting up | 244 | — | 244 (12020) mae-young | 244 (12020) |
| `ne-han-part-2-target`<br>`ne-han-part-2` | 16125/16126 · 0/0 | 12021/1579<br>parent 12020 | Head, sitting up | 244 | — | 244→loop (12021) mae-young | 244→loop (12021) |

### Appendix C. Hold and pin dependencies

These rows cover a selected ground opener or loop and its partner across known parents. A child marked `unallocated` is an exported candidate. Parent slot values come from resolved references and tested editor assignments. For reused standing holds the selected parent master can be a different member of its source family.

| Parent master/record | Parent files | Child master/record | Child files | Child placement | Parent ending | Parent slots |
| --- | --- | --- | --- | --- | --- | --- |
| 432/67 | 13090/13091 | 433/68 | 15739/15740 | hypothesis | submission hold | 56 |
| 572/67 | 13090/13091 | 573/68 | 15739/15740 | hypothesis | submission hold | 51, 61 |
| 582/67 | 13090/13091 | 583/68 | 15739/15740 | hypothesis | submission hold | 61 |
| 1216/99 | 13090/13091 | 1217/68 | 15739/15740 | hypothesis | submission hold | 48, 58 |
| 11500/1490 | 15737/15738 | 11501/68 | 15739/15740 | hypothesis | submission hold | 155, 236 |
| 11510/1491 | 15747/15748 | 11511/68 | 15739/15740 | hypothesis | submission hold | 155, 236 |
| 11540/1496 | 15809/15810 | 11541/1497 | 15811/15812 | assumed | submission hold | unallocated |
| 11550/1498 | 15779/15780 | 11551/1499 | 15781/15782 | assumed | submission hold | unallocated |
| 11560/1500 | 15899/15900 | 11561/1501 | 15901/15902 | hypothesis | submission hold | 155, 236 |
| 11610/1508 | 15819/15820 | 11611/1509 | 15821/15822 | assumed | submission hold | unallocated |
| 11620/1510 | 15749/15750 | 11621/1511 | 15751/15752 | assumed | submission hold | unallocated |
| 11630/1512 | 15799/15800 | 11631/1513 | 15801/15802 | assumed | submission hold | 155, 236 |
| 11640/1514 | 15769/15770 | 11641/1515 | 15771/15772 | assumed | submission hold | unallocated |
| 11650/1516 | 15759/15760 | 11651/1517 | 15761/15762 | assumed | submission hold | unallocated |
| 11660/1518 | 15935/15936 | 11661/1507 | 15871/15872 | likely | submission hold | 155, 236 |
| 11700/1525 | 15995/15996 | 11701/1524 | 15987/15988 | likely | submission hold | unallocated |
| 11740/1530 | 16300/16301 | 11741/1531 | 16302/16303 | assumed | submission hold | unallocated |
| 11750/1532 | 16330/16331 | 11751/1533 | 16332/16333 | assumed | submission hold | unallocated |
| 11760/1534 | 16380/16381 | 11761/1535 | 16382/16383 | assumed | submission hold | 157, 240 |
| 11810/1541 | 16320/16321 | 11811/1542 | 16322/16323 | assumed | submission hold | 157, 240 |
| 11890/1556 | 16470/16471 | 11891/1557 | 16472/16473 | assumed | submission hold | 158, 242 |
| 11970/1568 | 16083/16084 | 11971/1569 | 16085/16086 | assumed | submission hold | 244 |
| 11980/1570 | 16093/16094 | 11981/1571 | 16095/16096 | assumed | submission hold | 244 |
| 11990/1572 | 16073/16074 | 11991/1573 | 16075/16076 | assumed | submission hold | 244 |
| 12000/1574 | 16063/16064 | 12001/1575 | 16065/16066 | assumed | submission hold | 244 |
| 12020/1578 | 16123/16124 | 12021/1579 | 16125/16126 | assumed | submission hold | 244 |
| 12100/1592 | 16258/16259 | 12101/1593 | 16260/16261 | assumed | submission hold | unallocated |
| 12110/1594 | 16268/16269 | 12111/1595 | 16270/16271 | assumed | submission hold | 253 |
| 12120/1596 | 16278/16279 | 12121/1597 | 16280/16281 | assumed | submission hold | unallocated |
| 16640/2102 | 15829/15830 | 16641/2103 | 15831/15832 | assumed | pin | 155 |
| 16660/2106 | 15789/15790 | 16661/2107 | 15791/15792 | assumed | submission hold | unallocated |
| 16670/2108 | 15923/15924 | 16671/2109 | 15925/15926 | assumed | submission hold | unallocated |
| 16680/2110 | 15849/15850 | 16681/2111 | 15851/15852 | assumed | submission hold | 155 |
| 16700/2113 | 15879/15880 | 16701/2114 | 15881/15882 | assumed | submission hold | 155 |
| 16710/2115 | 15945/15946 | 16711/2116 | 15947/15948 | assumed | pin | 155 |
| 16730/2119 | 16025/16026 | 16731/2120 | 16027/16028 | assumed | pin | 156 |
| 16740/2121 | 16015/16016 | 16741/2122 | 16017/16018 | assumed | submission hold | 156 |
| 16760/2124 | 16360/16361 | 16761/2125 | 16362/16363 | assumed | pin | 157 |
| 16780/2128 | 16392/16393 | 16781/2129 | 16394/16395 | assumed | submission hold | 157 |
| 16810/2134 | 16504/16505 | 16811/2135 | 16506/16507 | assumed | submission hold | 158 |
