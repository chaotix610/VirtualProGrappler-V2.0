# CPU AI Opt-In Spec for Batch 3 & Batch 4 Combat Moves (`CPU-D1..CPU-D8`)

**Status: integrated (`CPU-D1..CPU-D8` Strategy A + floor `groundReversalFits` hardening approved and merged 2026-12-18, `6060db76` / `fd60bb1f`, [decision log §54](IMPLEMENTATION-DECISIONS.md#54-item-3-batch-5-combat-slices-integrated-stage-b-153-rope-roll-out-ra-d8-whip-catches-9192--chained-handoffs--perch-grabs-136137-ct-d1d9-and-cpu-ai-opt-in-for-batch-34-moves-cpu-d1d8--2026-12-18)).**
Evidence: [read-only probe suite](cpu-batch34-probe/run_all.sh) ([`analysis.json`](cpu-batch34-probe/analysis.json), [`contract.mts`](cpu-batch34-probe/contract.mts), [`probe.test.ts`](cpu-batch34-probe/probe.test.ts), [`vitest.probe.config.mts`](cpu-batch34-probe/vitest.probe.config.mts)). Every number, digest, preload size, certificate count, and 110-match simulation metric in this spec is measured directly from live `StrikePreview`, `Match`, `MatchDirector`, and all **23** playable Singles wrestlers (**529** directed pairs) without modifying `src/`, `data/`, `tests/`, or `dist/`.

> **Scope & numbering note:** This document defines the Batch 3 & Batch 4 CPU opt-in decisions **`CPU-D1..CPU-D8`** extending the Milestone 10 CPU architecture in [`CPU-SPEC.md`](CPU-SPEC.md) (M10-01..M10-08). All M10 invariants remain strictly enforced: **pad-only** CPU control (virtual N64 `PadSnapshot` words only), frozen public [`CpuPerception`](../../src/game/combat/cpu/types.ts), plain TypeScript inside [`src/game/combat/cpu/`](../../src/game/combat/cpu/) (zero Babylon/Vue/DOM/CSV/`#data` imports), domain-separated per-index PCG32 RNG streams, and **100% deterministic replay identity**.

**Referenced combat specs (all integrated on `main` with CPU frozen):**
- [Ground Strikes (`97`/`98`, `GS-D12`)](GROUND-STRIKES-SPEC.md)
- [Ground Grapples (`70`/`71`, `GG-D6`)](GROUND-GRAPPLES-SPEC.md)
- [Continuation Seams & Ground Reversals (`237–251`, `CS-D6`/`CS-D10`/`§11 Q3`)](CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC.md)
- [Pick-Up & Step-Over / Hurdle (`56`/`57`, `158`, `159`, `PS-D14`)](PICKUP-AND-STEPOVER-SPEC.md)
- [Mat Roll-Away (`153`, `RA-D11`)](ROLLAWAY-153-SPEC.md)

---

## 1. Executive summary & measured evidence (`analysis.json`)

### 1.1 Capability coverage across all 529 directed Singles pairs (`23 × 23`)

| Capability | States / Slots | Baseline (`fcf8703a`) | Proposed Opt-In (`CPU-D1..D6`) | Opt-In + `153` (`CPU-D7` alt b) | Preload delta (recommended) |
| --- | --- | ---: | ---: | ---: | ---: |
| Ground strikes (`GS-D12`) | `97`/`98`, slots `209–216` + 14 reactions | `0 / 529` (0%) | **`529 / 529` (100%)** | `529 / 529` (100%) | **0 files / 0.0 KiB** (GS-D11 preloaded) |
| Ground openers (`70`/`71`) | Even `236–250` + special `155–158` | `460` total (`0.87` mean; 0–2/wrestler) | **`4,140` total (`7.83` mean; 6–8/wrestler)** | `4,140` total (`7.83` mean) | **0 files / 0.0 KiB** (on-demand `preflightGroundMove`) |
| Ground reversals (`CS-D6`) | `71` → `85`/`86`, odd `237–251` + `12157` | `0 / 529` (0%) | **`529 / 529` (100%)** | `529 / 529` (100%) | **0 files / 0.0 KiB** (on-demand `preflightGroundMove`) |
| Pick-up (`PS-D14`) | `56`/`57`, 64 files + `11909`/`11910` | `0 / 529` (0%) | **`529 / 529` (100%)** | `529 / 529` (100%) | **0 files / 0.0 KiB** (PS-D15 preloaded) |
| Run hurdle (`PS-D14`) | `159`, file `11980` | `0 / 529` (0%) | **`529 / 529` (100%)** | `529 / 529` (100%) | **0 files / 0.0 KiB** (PS-D15 preloaded) |
| Standing step-over (`PS-D14`) | `158`, file `11979` | `0 / 529` (0%) | `0 / 529` (deferred in 1v1, `CPU-D6`) | `0 / 529` (deferred) | **0 files / 0.0 KiB** (PS-D15 preloaded) |
| Mat roll-away (`RA-D11`) | `153`, 7 recovery files | `0 / 529` (0%) | `0 / 529` (deferred by default, `CPU-D7`) | **`529 / 529` (100%)** | **0 files / 0.0 KiB** (RA-D14 preloaded) |

**Per-wrestler expanded ground opener breakdown (`23` playable Singles wrestlers):**
- **20 / 23 wrestlers (`8 / 8` postures certified):** `aki-man`, `al-snow`, `albert`, `andre-the-giant`, `big-boss-man`, `british-bulldog`, `buh-buh-ray-dudley`, `cactus-jack`, `chris-jericho`, `christian`, `chyna`, `crash`, `d-lo-brown`, `d-von-dudley`, `dean-malenko`, `eddie-guerrero`, `edge`, `essa-rios`, `faarooq`, `steve-austin`.
- **2 / 23 wrestlers (`7 / 8` postures certified):** `bradshaw`, `bull-buchanan` — slot `236` (*Eye Gouge*) cleanly withheld because its continuation `15902` remains `hypothesis` (`CS-D8`).
- **1 / 23 wrestler (`6 / 8` postures certified):** `chris-benoit` — slot `236` cleanly withheld because Special! slot `155` (*Armbar 01*) continuation `15742` remains `hypothesis`, and slot `242` cleanly withheld because Special! slot `158` (*Release German Suplex*) `16501` remains `hypothesis` (`CS-D8`).
- **Zero unreviewed or gap-producing edges** are admitted anywhere across all 529 directed pairs.

### 1.2 Startup preload cost comparison (`analysis.json → preload`)

Baseline startup union (`strikeClipFiles`): Austin/AKI Man = **512 files / 47,801.1 KiB** (`46.68 MiB`); worst Singles pair (`cactus-jack` vs `essa-rios`) = **569 files / 53,412.1 KiB** (`52.16 MiB`).

| Loading option | Files added (Austin) | KiB added (Austin) | Files added (worst pair) | KiB added (worst pair) | All-23 union delta | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| **Strategy A (Recommended): On-demand ground openers & reversals** (`preflightGroundMove`) | **0** | **0.0 KiB** | **0** | **0.0 KiB** | **0 files / 0.0 KiB** | Matches existing CPU lock-up moves, lock-up reversals, and Package G ground openers. `97/98`, `56/57`, `158/159`, `153` are already preloaded. |
| Strategy B: Preload 16 shared ground reversals (`237–251`), keep openers on-demand | +16 | +1,693.9 KiB (+3.5%) | +16 | +1,693.9 KiB (+3.2%) | +16 files / +1,693.9 KiB | Eliminates 1-frame async pause on first ground reversal in a browser session. |
| Strategy C: Preload expanded ground openers + 16 ground reversals | +40 | +4,135.3 KiB (+8.7%) | +74 (`chris-benoit` vs `dean-malenko`) | +7,578.4 KiB (+14.2%) | +150 files / +15,307.8 KiB | Heavy startup memory tax (+7.4 MiB worst pair) for moves that already load cleanly on demand. |

### 1.3 110 M10-08 simulation benchmark (`analysis.json → comparison` & `m10_08`)

50 CPU-vs-CPU runs (`easy-vs-easy`, `normal-vs-normal`, `hard-vs-hard`, `easy-vs-hard`, `hard-vs-easy` × 5 seeds × 2) + 60 scripted-human-vs-CPU runs (`easy`/`normal`/`hard` × index 0/1 × 5 seeds × 2) = **110 runs (55 unique matchups)**, up to 3,600 updates each:

| Metric (across 55 unique matchups / 110 runs) | Baseline (`fcf8703a`) | Proposed Opt-In (`CPU-D1..D6`) | Opt-In + `153` (`CPU-D7` alt b) |
| --- | ---: | ---: | ---: |
| Pair determinism (55 pairs identical on repeat) | **55 / 55 (100%)** | **55 / 55 (100%)** | **55 / 55 (100%)** |
| Named gaps / NaNs / ≥180-tick stalls / pending > 9 | **0 / 0 / 0 / 0** | **0 / 0 / 0 / 0** | **0 / 0 / 0 / 0** |
| Match finish rate / avg duration (updates, 3600 cap) | 1.8% (1 sub) / 3,583.2 | 0.0% / 3,600.0 | 0.0% / 3,600.0 |
| Avg remaining health per wrestler at match end (255 start) | 123.1 | **120.8** (more damage dealt) | 124.9 |
| Total strike / paired / wrench effects | 654 / 941 / 506 | **737 / 908 / 694** | 710 / 901 / 605 |
| Pin entries (`68`/`74`) / Submission entries (`72`) | 1 / 187 | 0 / **280** (+49.7%) | 0 / 263 |
| Standing ground strikes `97` (E / N / H) | 0 (0 / 0 / 0) | **188** (64 / 45 / 79) | 171 (63 / 48 / 60) |
| Max consecutive `97` strikes per knockdown | 0 | **2** (cap enforced, 0 loops) | **2** |
| Running ground strikes `98` (E / N / H) | 0 (0 / 0 / 0) | **1** (0 / 1 / 0) | **4** (1 / 2 / 1) |
| Pick-ups `56`/`57` total (E / N / H; Full / Half) | 0 | **115** (18 / 30 / 67; 99 full / 15 half) | 106 (16 / 24 / 66; 95 full / 9 half) |
| Ground grapples `70`/`71` (distinct slots used) | 300 (2 slots: `238`, `240`) | **248** (6 slots: `236`, `238`, `240`, `242`, `244`, `248`) | 234 (5 slots: `236`, `240`, `242`, `244`, `248`) |
| Ground reversal `71` attempts / rolled / won / success | 0 / 0 / 0 / 0 | **36** (2 / 11 / 23) / 33 / 1 / 1 (`237`) | 24 (2 / 7 / 15) / 20 / 0 / 0 |
| Rollovers `54`/`55` | 145 | **9** (redundant spam eliminated) | 4 |
| Voluntary runs stopped dead at lying foe (≤ 68 cm) | 1 | **0** | **0** |
| Mat roll-aways `153` (E / N / H) | 0 | 0 | **41** (12 / 8 / 21) |

*(Note: Austin and AKI Man both use Austin's moveset, which has no pin-ending ground opener and starts at 255 health under a 2-minute / 3,600-update cap; higher strike effects +12.7%, wrench effects +37.2%, submission entries +49.7%, and lower final health 120.8 vs 123.1 confirm stronger, non-stalling offense with zero stomp/pick-up loops. All 5 directed scenarios — `97` on all 4 postures, `98`, `159` hurdle + `3` resume, `56`/`57` full & half, `236` Head Pound opener → hold, `237–251` center reversal → `12157` rise + `§11 Q3` rope wall-fit fallback, and `153` roll-away — pass in `directedCases`.)*

---

## 2. Decisions awaiting approval (`CPU-D1..CPU-D8`)

### `CPU-D1` · Two-lock host opt-in gates & `CapabilityCertificate` extension
- **Recommended:**
  1. Extend `CapabilityCertificate` (`src/game/combat/cpu/types.ts`) with five explicit, default-`false` boolean fields: `groundStrike`, `pickUp`, `runHurdle`, `stepOver`, `matRoll` (alongside existing `defense.groundRoll` and `groundOpeners`).
  2. Extend `StrikePreviewHooks` (`src/ui/combat/strikePreview.ts`) with five optional per-wrestler gate predicates, each defaulting strictly to `w => w.control.kind === "human"` when omitted (so undirected / legacy callers remain 100% frozen):
     - `groundStrikeAllowed?: (w: Wrestler) => boolean`
     - `pickUpAllowed?: (w: Wrestler) => boolean`
     - `stepOverAllowed?: (w: Wrestler) => boolean`
     - `hurdleAllowed?: (w: Wrestler) => boolean`
     - `matRollAllowed?: (w: Wrestler) => boolean`
  3. Export a single shared helper `cpuOptInHooks(certificateFor)` from `src/ui/combat/matchBootstrap.ts` that maps each predicate to `w => w.control.kind === "human" || Boolean(certificateFor(w)?.<cap>)` and wire it in `createSinglesMatch`, `MatchDevSession`, `CombatSandbox.vue`, and `cpuIntegration.test.ts`.
  4. Extend `HostCertificateOptions` with optional flags (`groundStrikeSupported`, `onDemandGroundMoves`, `pickUpSupported`, `stepOverSupported`, `standingStepOverSupported`, `matRollSupported`), keeping `createHostCpuWriter` aligned with the active host hooks (`directed`, `pickUp`, `stepOver`, `matRoll`).
- **Alternatives:**
  - *(b)* Remove `w.control.kind === "human"` globally in `StrikePreview` without per-wrestler predicates: weakens the two-lock invariant (`GS-D12`) and allows an uncertified CPU (e.g. a custom test certificate with `groundStrike: false` or `runHurdle: false`) to trigger engine hooks passively.
  - *(c)* Pass `CapabilityCertificate` directly into `StrikePreview`: couples the engine preview to CPU policy types (`M10-01` keeps `cpu/` strictly behind the adapter boundary).
- **Evidence:** All 529 certificates and all 330 probe runs enforce both locks with 0 gaps.
- **Open:** none.

### `CPU-D2` · Public perception classification for Batch 3/4 states
- **Recommended:** Update [`src/game/combat/cpu/perception.ts`](../../src/game/combat/cpu/perception.ts) so observing CPUs classify every Batch 3/4 leaf accurately instead of falling through to `"other"` (which causes `isUnsupportedTarget` / `isUnsupportedLeaf` false positives):
  - `ATTACK_LEAVES`: add `STATE.GROUND_STRIKE` (`97`), `STATE.RUNNING_GROUND_STRIKE` (`98`).
  - `REACTION_LEAVES`: add `99` (ground-strike lying reaction).
  - `PAIRED_LEAVES`: add `STATE.PICK_UP_ACTOR` (`56`), `STATE.PICK_UP_RECEIVER` (`57`).
  - `TRANSIT_LEAVES`: add `STATE.STEP_OVER` (`158`).
  - `visiblePhaseOf` & `running`: include `STATE.RUN_HURDLE` (`159`) in the `"run"` branch with `running: "voluntary"` (since `159` only occurs during voluntary runs and resumes `3`).
  - `engagementPhaseOf`: add optional read-only `pickUpPhase?: (w: Wrestler) => PickUpPhase | null` to `RuntimePerceptionPorts` (wired to `runtime.pickUp.phase(w)` in `matchBootstrap.ts`) and map `pair.kind === "handling"` to `"setup"` during `"lift"` and `"move"` otherwise.
- **Alternatives:** *(b)* Leave Batch 3/4 leaves as `"other"`: forces observing CPUs to misclassify active `97`/`98` attacks, `56`/`57` pairs, and `159` hurdles as unsupported leaves and breaks ground-strike streak tracking.
- **Open:** none.

### `CPU-D3` · Ground Strikes (`97`/`98`, `GS-D12`) policy & anti-stomp-loop cap
- **Recommended:**
  1. **Certification (`matchBootstrap.ts`):** `groundStrike = (options.groundStrikeSupported ?? true) && allLoaded(groundReactionFiles) && groundStrikeSlots.every(certifySoloStrike)`. All **23/23** playable Singles wrestlers (`529/529` pairs) qualify with **0 new preload files / 0.0 KiB**.
  2. **Legal actions (`actions.ts`):**
     - Standing `1` (`focus.leaf === 49`, `focus.posture.lying`, same ring/floor surface, `!targetBlocked`, `distance < 118` cm, `|facingError| ≤ 28°`): emit `groundStrike:B` (`tap` `BUTTON.B`, `progress: [1, 97]`). The 2 cm / ~2° safety margin inside `GS-D1` (`120` cm / `29.97°`) prevents float/push micro-drift from falling through to standing `34`.
     - Voluntary run `3` (`focus.leaf === 49`, `focus.posture.lying`, same ring/floor surface, `!targetBlocked`, `distance < 128` cm, `|facingError| ≤ 42°`): emit `runningGroundStrike:B` (`tap` `BUTTON.B`, `progress: [3, 98]`), 2 cm / 3° inside `GS-D2` (`130` cm / `45°`).
  3. **Standing weighting & anti-loop cap (`policy.ts`):**
     - Track `consecutiveGroundStrikes` in `PolicyState`, reset automatically whenever `focus` leaves `"down" | "reaction" | "paired"` or CPU selects a non-`groundStrike` action. Suppress standing `groundStrike` when `consecutiveGroundStrikes >= MAX_CONSECUTIVE_GROUND_STRIKES` (**2**).
     - When both `ground` (`70/71`) and `groundStrike` (`97`) are legal, choose `ground` with `preset.grapplePreference` (**Easy `300‰` / Normal `450‰` / Hard `600‰`**) and `groundStrike` otherwise (`700‰ / 550‰ / 400‰`).
     - When walking in between `98..118 cm` (where `groundStrike` is legal before `ground`/`pickUp` at `< 98 cm`), suppress early `groundStrike` with `preset.grapplePreference` so grapple-favoring presets finish walking into `< 98 cm` instead of always stomping at 115 cm.
  4. **Running `98` vs Hurdle `159`:** Once per voluntary run (keyed on `visibleAction.self.token`, at most 1 RNG draw per run), roll `preset.runningGroundStrike` (**Easy `500‰` / Normal `650‰` / Hard `800‰`**). If true, emit `runningGroundStrike:B` (`98`); if false, let locomotion continue to `66 cm` so perpendicular crossable targets trigger `159` hurdle (or stop cleanly in `1`).
- **Alternatives:**
  - *(b)* Cap at 1 consecutive ground strike instead of 2: reduces variety for Easy brawlers.
  - *(c)* Always throw `98` whenever `runningGroundStrike` is legal: prevents voluntary CPU runs from ever reaching `66 cm` to trigger `159` hurdle.
- **Evidence:** 188 `97` entries (E: 64 / N: 45 / H: 79), `maxConsecutive97 = 2`, 1–4 `98` entries, directed `97` verified on all 4 postures (`20`/`21`/`44`/`45`), 0 stomp loops.
- **Open:** none.

### `CPU-D4` · Broader Ground Grapples (`70`/`71`) & Ground Reversals (`237–251`)
- **Recommended:**
  1. **Lift `cpuGroundPairs` freeze (`src/data/combat/groundGrappleClips.ts`):** Remove the 6-pair `cpuGroundPairs` allow-list (`GG-D6`), accepting every Blender-verified `likely` ground pair (`reviewedPair` checks `clipGap`, `placement.status === "likely"`, and matching `actorPath`). Keep `{ cpu: true }` strictly as the continuation completeness guard: when `cpu === true`, return `null` whenever a hold/pin continuation is missing or not `likely` (so Bradshaw/Bull Buchanan's *Eye Gouge* `236`, and Chris Benoit's Special *Armbar 01* `155` and *Release German Suplex* `158` remain strictly excluded).
  2. **Enable certified `defense.groundRoll` (`matchBootstrap.ts`):** Set `groundRoll` when `(options.groundReversalSupported ?? true) && hasLoaded(12157)` and all 8 fixed odd reversal slots (`237, 239, 241, 243, 245, 247, 249, 251`) pass `certifyGroundAttack` (`availableAttack`, `likely` placement, supported `"release"` end states, safe location codes). All **23/23** wrestlers (`529/529` pairs) qualify. Existing `actions.ts` (`counter:ground` tap `L`) and `policy.ts` (`detectThreat` with `reactionDelay` 8/5/3 and `timedCounter` 100/300/520‰) fit inside the 10-update `12168` kneel setup window with 2–7 ticks of margin.
  3. **Resource loading — Strategy A (On-demand via `preflightGroundMove`, `+0 files / +0.0 KiB` startup):** Keep both expanded ground openers and the 16 reversal files on the existing on-demand `preflightGroundMove` → `stageClips` → `loadMoveClips` path — identical to how CPU already loads all lock-up moves, lock-up reversals, and the 6 existing Package G ground openers. Add `onDemandGroundMoves?: boolean` (default `true` in hosts with `prepared.clips.load`; set `false` only for preload-only harnesses so `certifyGroundAttack` and `groundRoll` require `allLoaded(files)` and never emit a missing-clip gap).
  4. **`§11 Q3` wall-fit fallback & floor audit note:** In the ring, `Mat.groundReversalFits` automatically falls back to the certified opener (consuming the roll, 0 gaps) when a rope-side reversal would push a wall — verified in directed Case E. *(Audit finding: `src/game/combat/mat.ts:1701` currently filters `this.options.walls` by `LOCATION.RING` only; floor ground reversals do not check `this.options.floorWalls`. We recommend a 1-line hardening in `mat.ts` during integration — see Open Question 2.)*
- **Alternatives:**
  - *(b)* Preload the 16 shared reversal files in `strikeClipFiles` (`+16 files / +1,693.9 KiB`, +3.5%) while keeping openers on-demand (`+0 KiB`).
  - *(c)* Preload both expanded ground openers and 16 reversals in `strikeClipFiles` (`+40 files / +4,135.3 KiB` Austin; `+74 files / +7,578.4 KiB` worst pair `chris-benoit` vs `dean-malenko`).
  - *(d)* Keep `groundRoll` off for CPU until floor `groundReversalFits` is hardened.
- **Evidence:** Ground opener coverage jumps `460 → 4,140` across 529 pairs (`0.87 → 7.83` mean); 248 CPU ground grapples across 6 distinct slots (`236` Head Pound ×78, `244` ×43, etc.); 36 CPU `71` reversal attempts (`E:2 / N:11 / H:23`), 33 rolls, 1 live match reversal (`237`), plus directed center reversal → `12157` rise and rope-side `§11 Q3` fallback with 0 gaps.
- **Open:** Strategy A (0 KiB on-demand) vs Strategy B (+1.65 MiB preloaded reversals); floor `groundReversalFits` hardening.

### `CPU-D5` · Pick-Up (`56`/`57`, `PS-D14`), Rollover Cooldown & Manual Pin (`68`/`69`) Boundary
- **Recommended:**
  1. **Certification (`matchBootstrap.ts`):** `pickUp = (options.pickUpSupported ?? options.directed) && allLoaded(PICK_UP_FILES) && allLoaded([11909, 11910])`. All **23/23** wrestlers (`529/529` pairs) qualify with **0 new preload files / 0.0 KiB**.
  2. **Legal actions (`actions.ts`):** In standing `1` when `focus.leaf === 49`, `focus.posture.lying`, same ring/floor surface, `!targetBlocked`, `0 < distance < 98` cm, `|facingError| ≤ 42°` (2 cm / 3° margin inside `PS-D3` `100` cm / `45°`):
     - Flat target (`!focus.posture.sitting`, long-form lifts are 16–18 updates): emit `pickUp:full` (`hold` `BUTTON.R`, `samples: 20`, `progress: [1, 56]`, `strength: "strong"`) and `pickUp:half` (`tap` `BUTTON.R`, `progress: [1, 56]`, `strength: "weak"`).
     - Sitting / all-fours target (`focus.posture.sitting`, short form has no half): emit `pickUp:full` (`tap` `BUTTON.R`, `progress: [1, 56]`, `strength: "strong"`).
  3. **Controller gesture validity (`controller.ts`):** Add `active.action.cls !== "pickUp"` to the `startedEngagementId === null && engagement !== null` exemption in `gestureStillValid` so the 20-sample `R` hold survives `1 → 56/57` pairing (and immediately aborts on tick 2 if `PickUp.request` declined into `76`, which is not in `progress: [1, 56]`).
  4. **Purposeful pick-up & anti-loop policy (`policy.ts`):**
     - Enforce `PICK_UP_COOLDOWN_UPDATES = 120` (4.0 s) via `lastPickUpTick` in `PolicyState`.
     - Base trigger probability `preset.pickUpOpportunity` (**Easy `120‰` / Normal `200‰` / Hard `280‰`**).
     - **Tactical Special! finisher setup:** When `self.spiritMode === "special"`, boost trigger probability to `min(750, pickUpOpportunity + floor(specialPreference / 2))` (**Easy `370‰` / Normal `575‰` / Hard `730‰`**) and always choose `pickUp:full` to stand the opponent into `50` dazed for a standing Special! grapple (`70`/`81`).
     - Outside `special` mode, choose `pickUp:half` with `PICK_UP_HALF_SHARE = 250‰` **only** when CPU has at least one sitting follow-up (`certificate.groundStrike || certificate.groundOpeners.some(g => g.sitting)`).
  5. **Rollover (`54`/`55`) anti-loop:** Add `ROLLOVER_COOLDOWN_UPDATES = 90` (`lastRolloverTick`). When a certified ground opener or ground strike already exists, only choose `rollover` with `ROLLOVER_SECONDARY_CHANCE = 100‰`; when neither exists (e.g. Bradshaw/Benoit on withheld slot `236`), `rollover` retains full priority.
  6. **Manual pins (`68`/`69`):** Keep `M10-04`'s **"No CPU-only manual-cover input"** rule unchanged. Because `StrikeInput` has no human N64 pad binding for manual pin (`startSandboxPin` is a Sandbox UI probe only), CPU enters `68`/`69` and `74`/`75` strictly through certified pin-ending moves (standing lock-up pins and newly unlocked ground pins such as *Cocky Pin* `15839/15840`).
- **Alternatives:** *(b)* Always use full pick-up (`PICK_UP_HALF_SHARE = 0`): never sets up sitting/all-fours ground offense. *(c)* Shorter cooldown (60 updates): increases repeated pick-up chatter.
- **Evidence:** 115 pick-ups across 55 matchups (`E: 18` [15F/3H], `N: 30` [26F/4H], `H: 67` [58F/8H]), feeding 48 sitting ground grapples (`244`: 43, `248`: 5), 0 pick-up loops, 0 gaps.
- **Open:** none.

### `CPU-D6` · Run Hurdle (`159`) Enabled; Standing Step-Over (`158`) Deferred for 1v1 Singles
- **Recommended:**
  1. **Enable Run Hurdle (`159`):** Certify `runHurdle = (options.stepOverSupported ?? options.directed) && hasLoaded(RUN_HURDLE_FILE)` (`529/529` pairs, **0 files / 0.0 KiB** preload delta) and wire `hurdleAllowed: w => human || cert.runHurdle`. Voluntary CPU runs (`state 3`) encountering a perpendicular crossable lying opponent at `≤ 66 cm` now smoothly hurdle (`3 → 159 → 3`) instead of dead-stopping in `1` (reducing `voluntaryRunsStoppedAtLying` to `0`). Zero hidden-timer reads, zero extra pad actions, zero extra RNG draws.
  2. **Defer Standing Step-Over (`158`) in 1v1 Singles (`stepOver: false`):** Keep `certificate.stepOver` and `stepOverAllowed` plumbed (ready for future tag/multi-man matches to cross a downed third wrestler toward the active focus), but default `standingStepOverSupported = false` in 1v1 Singles.
     - **Why:** `StepOver.stepOver` requires hidden `getUp ≥ 27`, exact `lastEndCode ∈ STEP_OVER_CROSSABLE_END_CODES`, and 24-frame `pathClear`. Because a pad-only CPU cannot read `getUp` (`M10-03`), any speculative neutral `C-Down` when `getUp < 27` falls through into `startRun` straight into the lying body; and in 1v1 Singles spending 24 updates for 0 damage to stand 113 cm behind your sole lying opponent offers no tactical benefit over `97`, `70`/`71`, or `56`/`57`.
- **Alternatives:** *(b)* Enable `158` as a low-probability (`250‰`) fallback when standing perpendicular at `62–98 cm` with no ground opener/strike/pick-up available (or when trapped against ropes facing inward). Already wired behind `standingStepOverSupported: true` in `contract.mts`.
- **Evidence:** Directed Case B2 verifies `3 → 159 → 3` cleanly; `voluntaryRunsStoppedAtLying` drops `1 → 0` across all 110 runs.
- **Open:** Confirm deferring `158` in 1v1 Singles vs enabling Alternative (b).

### `CPU-D7` · Mat Roll-Away (`153`, `RA-D11`) — Defer by Default (One-Flag Opt-In Ready)
- **Recommended:** **Defer** CPU `153` roll-away by default (`matRollSupported: false`, keeping `153` human-only per `RA-D11`), while keeping the clean `certificate.matRoll` + `matRollAllowed` hook ready so enabling it is a single boolean if desired.
- **Empirical A/B comparison (`analysis.json → optin` vs `optinWithMatRoll153`):**
  - Both modes pass **110/110** runs with **100% pair determinism**, **0 named gaps**, **0 stalls**, **0 NaNs**, and **0 KiB** preload delta.
  - With `153` ON (`Easy 150‰ / Normal 300‰ / Hard 450‰` per knockdown when a standing opponent is within `150 cm`, holding the lateral away-from-foe D-pad direction alongside normal `B` mashing in `49`): CPU executes **41** roll-aways (`E: 12 / N: 8 / H: 21`), increases running ground strikes `98` (`1 → 4`), and slightly reduces offense/pacing (`avgFinalHealthPerWrestler` rises `120.8 → 124.9`, wrench effects drop `694 → 605`, submission entries `280 → 263`) because each full `153` roll is `inTransition`-protected for `68–91` updates vs `38` for `79`.
  - Keeping `153` deferred preserves the higher offensive pace (`120.8` final health, faster than `123.1` baseline) and keeps `STATE.MAT_ROLL` in `cpuIntegration.test.ts`'s `FORBIDDEN_LEAVES` until the user explicitly opts CPU into `153`'s 3-second protected wake-up roll.
- **Alternatives:** *(b)* Enable `matRollSupported: true` now (requires removing `153` from `FORBIDDEN_LEAVES` and the `not.toBe(STATE.MAT_ROLL)` assertion in `cpuIntegration.test.ts`; fully probe-verified in `optinWithMatRoll153`).
- **Open:** Defer `153` (recommended) vs enable Alternative (b) now?

### `CPU-D8` · M10-08 Replay Re-Baselining Contract
- **Recommended:** Acknowledge by design (`GS-D12`, `GG-D6`, `CS-D10`, `PS-D14`) that enabling Batch 3/4 CPU moves changes the M10-08 simulation traces relative to the frozen `fcf8703a` baseline digest (`49f7c426...` in `probe.test.ts` / `22da325d...` in the Batch 4 audit). Re-baseline M10-08 by:
  1. Preserving **100% pair determinism** (all 55 pairs byte-identical on repeat), **0 named gaps**, **0 crashes/stalls/NaNs**, **0 pending `34/80` > 9**, and **0 clip-bound overruns**.
  2. Recording the new ordered SHA-256 aggregate digests from `analysis.json`:
     - **529 directed certificates SHA-256 (`optin`):** `b644dc5ed3f694fd0e29e5f4f775b4e4c4baa053d001cb240cebef7e9a52ae75`
     - **110 M10-08 trace aggregate SHA-256 (`optin`):** `4fe3acbc9d77e917bf0c30641e3d648a1e9684ae28ce3b9ab2b1b1a148058eb9`
     - *(If `CPU-D7` alt b `153` is approved: certs `61d931eef550975db1648768529ef4d253bce76ed5381c9cffc4f7df8f7a128f`, 110 traces `b1c9348a09a8dda6b0aecd544be3dac604f70d04b5e462728a65cf2c8f26b27a`.)*
  3. Replacing the obsolete frozen-CPU unit tests with positive opt-in tests (enumerated in §5).
- **Open:** none.

---

## 3. Updated M10-05 Policy Table (`src/game/combat/cpu/policy.ts`)

All 10 existing M10-05 parameters are preserved verbatim; 3 new per-thousand parameters and 5 pure constants govern Batch 3/4 decisions:

| Parameter | Easy | Normal | Hard | Role |
| --- | ---: | ---: | ---: | --- |
| *(Existing 10 M10-05 parameters)* | *unchanged* | *unchanged* | *unchanged* | `decisionCadence`, `reactionDelay`, `guardEvade`, `timedCounter`, `strongPreference`, `grapplePreference`, `runPreference`, `mashInterval`, `tauntOpportunity`, `specialPreference` |
| `runningGroundStrike` (`CPU-D3`) | `500` | `650` | `800` | Once-per-run chance (‰) to throw `98` vs run through / hurdle `159` |
| `pickUpOpportunity` (`CPU-D5`) | `120` | `200` | `280` | Base standing pick-up (`56`/`57`) chance (‰) when off cooldown (boosted to `370`/`575`/`730‰` in `special` mode) |
| `matRollOpportunity` (`CPU-D7`) | `150` | `300` | `450` | Per-knockdown chance (‰) to hold lateral away D-pad for `153` (only drawn when `certificate.matRoll === true`) |

**Fixed anti-loop & margin constants (VPG design):**
- `MAX_CONSECUTIVE_GROUND_STRIKES = 2` (caps consecutive standing `97` per knockdown; resets when focus leaves `"down" | "reaction" | "paired"` or CPU takes another offense class)
- `PICK_UP_COOLDOWN_UPDATES = 120` (4.0 s), `PICK_UP_HALF_SHARE = 250` (25% half pick-up when sitting follow-up is certified and not in `special`)
- `ROLLOVER_COOLDOWN_UPDATES = 90` (3.0 s), `ROLLOVER_SECONDARY_CHANCE = 100` (10% when ground opener already exists)
- `GROUND_STRIKE_REACH = 118` cm / `GROUND_STRIKE_AIM_DEGREES = 28°`; `RUNNING_GROUND_STRIKE_REACH = 128` cm / `RUNNING_GROUND_STRIKE_AIM_DEGREES = 42°`
- `PICK_UP_REACH = 98` cm / `PICK_UP_AIM_DEGREES = 42°` / `PICK_UP_HOLD_SAMPLES = 20`; `MAT_ROLL_THREAT_DISTANCE = 150` cm

---

## 4. Integration Contract (for the TypeScript worker, after approval)

Mark every new VPG policy rule with `// VPG design: CPU-BATCH34-OPTIN-SPEC CPU-Dn.` Every exact text anchor is already machine-verified at `fcf8703a` in [`docs/combat/cpu-batch34-probe/contract.mts`](cpu-batch34-probe/contract.mts). Keep [`src/game/combat/cpu/`](../../src/game/combat/cpu/) **strictly plain TypeScript** (no Babylon, Vue, DOM, CSV, or `#data` imports).

### 4.1 Data adapter
1. **[`src/data/combat/groundGrappleClips.ts`](../../src/data/combat/groundGrappleClips.ts)** (`CPU-D4`):
   - Remove `cpuGroundPairs` and the `cpu && cpuGroundPairs.get(...) !== actorFile` check from `reviewedPair`.
   - Keep `{ cpu?: boolean }` solely on line 35 (`return continuation ? [...pair, ...continuation] : cpu ? null : pair;`) so human callers still load reviewed openers with unreviewed continuations (letting `Mat` report `"Missing hold continuation"`), while CPU certification rejects them cleanly.

### 4.2 Pure CPU modules (`src/game/combat/cpu/*`)
2. **[`src/game/combat/cpu/types.ts`](../../src/game/combat/cpu/types.ts)** (`CPU-D1`, `CPU-D3`, `CPU-D5`, `CPU-D6`, `CPU-D7`):
   - Add `runningGroundStrike`, `pickUpOpportunity`, `matRollOpportunity` to `CpuPreset`.
   - Add `"groundStrike" | "runningGroundStrike" | "pickUp" | "stepOver" | "matRoll"` to `ActionClass`.
   - Add `groundStrike`, `pickUp`, `runHurdle`, `stepOver`, `matRoll` booleans to `CapabilityCertificate`.
3. **[`src/game/combat/cpu/perception.ts`](../../src/game/combat/cpu/perception.ts)** (`CPU-D2`):
   - Add `readonly pickUpPhase?: (w: Wrestler) => "lift" | "pull" | "half" | "standUp" | "counter" | null;` to `RuntimePerceptionPorts`.
   - Classify `STATE.PICK_UP_ACTOR` / `STATE.PICK_UP_RECEIVER` in `PAIRED_LEAVES`, `STATE.GROUND_STRIKE` / `STATE.RUNNING_GROUND_STRIKE` in `ATTACK_LEAVES`, `99` in `REACTION_LEAVES`, `STATE.STEP_OVER` in `TRANSIT_LEAVES`, and `STATE.RUN_HURDLE` as `"run"` with `running: "voluntary"`.
   - Map `pair.kind === "handling"` in `engagementPhaseOf` via `ports.pickUpPhase?.(pair.actor) === "lift" ? "setup" : "move"`.
4. **[`src/game/combat/cpu/actions.ts`](../../src/game/combat/cpu/actions.ts)** (`CPU-D1`, `CPU-D3`, `CPU-D5`, `CPU-D6`, `CPU-D7`):
   - Export the pure reach/angle/sample constants listed in §3.
   - Add `groundStrike`, `pickUp`, `runHurdle`, `stepOver`, `matRoll` to `CertificateInput` and `buildCapabilityCertificate` (all defaulting `false`).
   - In `legalActions`:
     - State `49` (`STUN_LEAVES`): when `certificate.matRoll` and standing `focus` is on the same ring/floor surface within `150 cm`, emit `matRoll:<dir>` using lateral projection away from `focus`.
     - Voluntary state `3`: when `certificate.groundStrike` and `focus.leaf === 49 && focus.posture.lying` within `< 128 cm` and `≤ 42°`, emit `runningGroundStrike:B`.
     - Standing state `1` against `focus.leaf === 49 && focus.posture.lying`: keep `< GROUND_GRAPPLE_RANGE` (`ground` + `rollover`), and add `groundStrike:B` (`< 118 cm`, `≤ 28°`), `pickUp:full` / `pickUp:half` (`< 98 cm`, `≤ 42°`, 20-sample `R` hold for flat full vs 1-sample `R` tap for flat half or sitting short), and optional `stepOver:158` (`certificate.stepOver`).
5. **[`src/game/combat/cpu/controller.ts`](../../src/game/combat/cpu/controller.ts)** (`CPU-D5`):
   - In `gestureStillValid`, exempt `active.action.cls === "pickUp"` from the `startedEngagementId === null && engagement !== null` abort check and include `"groundStrike"` and `"pickUp"` in the focus-loss check.
6. **[`src/game/combat/cpu/policy.ts`](../../src/game/combat/cpu/policy.ts)** (`CPU-D3`, `CPU-D5`, `CPU-D6`, `CPU-D7`):
   - Add the new preset values and constants from §3.
   - Extend `PolicyState` with `lastPickUpTick`, `lastRolloverTick`, `consecutiveGroundStrikes`, `runGroundStrike: TokenDecision | null`, `matRoll: TokenDecision | null` (all reset by `INITIAL_POLICY_STATE` on `clearPlan()`).
   - Auto-reset `consecutiveGroundStrikes` inside `make(...)` whenever `focus` leaves `"down" | "reaction" | "paired"`.
   - Wire state-`49` optional `matRoll` lateral direction merge, state-`3` once-per-run `runningGroundStrike` decision, and state-`1` step `6b` weighted ground offense (`pickUp` → `ground` vs `groundStrike` with `grapplePreference` + closing-in guard → `rollover` with cooldown → optional `stepOver`).

### 4.3 Host runtime & UI integration
7. **[`src/ui/combat/strikePreview.ts`](../../src/ui/combat/strikePreview.ts)** (`CPU-D1`):
   - Add `groundStrikeAllowed`, `pickUpAllowed`, `stepOverAllowed`, `hurdleAllowed`, `matRollAllowed` to `StrikePreviewHooks` (each defaulting to `w => w.control.kind === "human"`).
   - Wire them in `selectGetUp`, `handling.pickUp`, `stepOver.stepOver`, `stepOver.hurdle`, and `groundStrike.allowed`.
8. **[`src/ui/combat/matchBootstrap.ts`](../../src/ui/combat/matchBootstrap.ts)** (`CPU-D1..CPU-D7`):
   - Import `groundReactionFiles`, `groundStrikeSlots`, `PICK_UP_FILES`, `PICK_UP_BACK_HOLD_LOOP`, `RUN_HURDLE_FILE`, `STEP_OVER_FILE`.
   - Export `cpuOptInHooks(certificateFor)` and pass it into `createSinglesMatch`'s `createMatch(...)` call.
   - Wire `pickUpPhase: w => runtime.pickUp.phase(w)` in `createRuntimePerceptionPorts`.
   - Extend `HostCertificateOptions` and `buildHostCapabilityCertificate` with `groundStrikeOk`, certified `groundRollOk` (all 8 odd slots `237–251` + `12157`), `onDemandGroundMoves` guard, `pickUpOk`, `runHurdleOk`, `stepOverOk`, `matRollOk`.
   - Pass explicit opt-in flags from `createHostCpuWriter`.
9. **[`src/ui/combat/matchDevSession.ts`](../../src/ui/combat/matchDevSession.ts)** (`CPU-D1`):
   - Spread `...cpuOptInHooks(w => (w.index === 1 ? this.cpuWriter?.certificate : null))` into `createRun(...)` hooks so Match Dev Tool P2 CPU uses the exact same two-lock gates as Production Singles.
10. **[`src/ui/CombatSandbox.vue`](../../src/ui/CombatSandbox.vue)** (`CPU-D1`):
    - Pass `...cpuOptInHooks(w => (w.index === 1 ? cpuCertificate : null))` when constructing two-wrestler `StrikePreview` (leaving Sandbox's undirected `pickUp`/`stepOver`/`matRoll` defaults off so Sandbox preserves its undirected behavior unless hooks are enabled; `groundStrike`, expanded `70`/`71`, and `groundRoll` activate automatically for Sandbox P2 CPU when loaded!).

---

## 5. Unit Test & M10-08 Re-Baselining Plan

Every existing test that pinned the temporary Batch 3/4 CPU freezes must be updated as follows:

1. **[`tests/combat/catalog.test.ts`](../../tests/combat/catalog.test.ts)** (`CPU-D4`):
   - Update lines 51 & 54: `groundGrappleClips(austin, headPound, combatCatalog, { cpu: true })` now returns `[15909, 15910, 15911, 15912]` and Chyna's Boston Crab returns `[16450, 16451, 16452, 16453]`.
   - Add regression assertion: Bradshaw's `Eye Gouge` (`236`) and Benoit's `Armbar 01` (`155`) still return `null` with `{ cpu: true }` (unreviewed continuation), while returning opener-only `[15899, 15900]` for humans (`{ cpu: false }`).
2. **[`tests/combat/strikeClips.test.ts`](../../tests/combat/strikeClips.test.ts)** (`CPU-D4`):
   - Update lines 392–393 ("keeps the fixed ground reversals out of CPU certificates and the startup files"): reversal files stay out of startup `strikeClipFiles` (under Strategy A), while `groundGrappleClips(moveset, reversal, combatCatalog, { cpu: true })` now returns `pair` (same as human).
3. **[`tests/combat/singlesRoster.test.ts`](../../tests/combat/singlesRoster.test.ts)** (`CPU-D1`, `CPU-D4`):
   - Update `AUDIT` tuple's 4th metric (`ground` opener count) for all 23 wrestlers: `8` for 20 wrestlers, `7` for `bradshaw` & `bull-buchanan`, `6` for `chris-benoit` (`4,140` total across 529 pairs).
   - Assert `certificate.groundStrike === true`, `certificate.defense.groundRoll === true`, `certificate.pickUp === true`, `certificate.runHurdle === true`, `certificate.stepOver === false`, and `certificate.matRoll === false` (or `true` if `CPU-D7` alt b is approved) across all 529 directed pairs!
4. **[`tests/combat/cpuPolicy.test.ts`](../../tests/combat/cpuPolicy.test.ts)** (`CPU-D2`, `CPU-D3`, `CPU-D5`, `CPU-D6`, `CPU-D7`):
   - Assert updated `CPU_PRESETS` fields (`runningGroundStrike`, `pickUpOpportunity`, `matRollOpportunity`).
   - Add pure unit tests for:
     - `consecutiveGroundStrikes` capping at `2` and resetting on focus stand-up or grapple/pick-up;
     - `pickUp:full` 20-sample `R` hold surviving `1 → 56` engagement entry and aborting if `56` declines to `76`;
     - `pickUp:half` withheld when no sitting follow-up exists and during `special` mode;
     - `PICK_UP_COOLDOWN_UPDATES = 120` and `ROLLOVER_COOLDOWN_UPDATES = 90`;
     - Once-per-run `runningGroundStrike` token decision;
     - `PerceptionObserver` classification of `97`, `98`, `99`, `56`, `57`, `158`, `159`.
5. **[`tests/combat/cpuIntegration.test.ts`](../../tests/combat/cpuIntegration.test.ts)** (`CPU-D8`):
   - Wire `...cpuOptInHooks(w => certificates[w.index])` in `createCpuMatchRig`.
   - Line 382: `expect(directedCert.defense.groundRoll).toBe(true);` plus assert `directedCert.groundStrike`, `directedCert.pickUp`, `directedCert.runHurdle` are `true`.
   - Lines 393–397 & 1113–1128 (Head Pound rejection): switch unreviewed-opener assertion from Austin's now-reviewed Head Pound to **Bradshaw** (`236` Eye Gouge) or **Chris Benoit** (`236` / `242`), and update line 878 rollover fixture to use a certificate with `groundOpeners: []` / `groundStrike: false` / `pickUp: false` so rollover isolation stays explicit.
   - Line 1130 (unreviewed ground reversal): test with `groundReversalSupported: false` to verify uncertified `71` still emits `[]`, and add a positive directed `71` CPU reversal test (center `16037` → `12157` rise + rope-side `§11 Q3` fallback to opener, 0 gaps).
   - Lines 1606–1635 (`GS-D12 CPU parity`): replace the "never enters 97/98" block with:
     - Positive opt-in cases: Hard CPU executes `97` on all 4 postures, `98` on voluntary run, `159` hurdle + `3` resume, `56`/`57` full & half, and `236` Head Pound;
     - Negative gate check: with `groundStrikeSupported: false`, CPU still never enters `97`/`98` (proving Lock 1 + Lock 2 still hold when disabled).
   - 110 M10-08 simulations: keep ALL 55 pair replay-equality assertions, 0-gap, 0-stall, 0-NaN, and clip-bound assertions intact!
6. **[`tests/combat/groundStrikes.test.ts`](../../tests/combat/groundStrikes.test.ts), [`tests/combat/pickUp.test.ts`](../../tests/combat/pickUp.test.ts), [`tests/combat/stepOver.test.ts`](../../tests/combat/stepOver.test.ts), [`tests/combat/matRoll.test.ts`](../../tests/combat/matRoll.test.ts)**:
   - Keep existing default-off / human-only tests passing (since `StrikePreview` defaults `*Allowed` to `w.control.kind === "human"` when omitted!).
   - Add one opt-in test per file verifying that passing `groundStrikeAllowed` / `pickUpAllowed` / `hurdleAllowed` (and `matRollAllowed` if enabled) permits a CPU writer cleanly.

---

## 6. Browser Test Plan (`tests/browser-combat/`)

Run against the Vite dev server (`npm run test:browser:combat`, with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` exported) once the TypeScript contract is integrated:

1. **[`tests/browser-combat/match-dev-tool.spec.ts`](../../tests/browser-combat/match-dev-tool.spec.ts):**
   - **New — "Match Dev P2 CPU executes ground strike 97, pick-up 56/57, and expanded ground opener 236 with zero gaps":**
     - Launch Match Dev Tool, switch P2 to **CPU (Hard)** on the paused Opponent Control deck, resume.
     - Seat P1 lying face-up (code `46`) at center with `extendGetUp(P1, 300)` and P2 85 cm away; step deterministically through `advanceMatch` and verify P2 enters `97` (`16545`), `70`/`85` (e.g. `236` Head Pound `15909`/`15910` → `15911`/`15912`), or `56`/`57` (`12248`/`12249`) with `diagnostic` / `blockReason` null and `checkErrors()` clean.
   - **New — "Match Dev P2 CPU reverses a P1 ground grapple in 71 and rises via 12157":**
     - Set P2 to CPU (Hard) with `spirit: 100`, seat P2 lying face-up at ring center, P1 taps `A` (`KeyS`/`KeyZ` per bindings) to enter `70`/`71`, step with verified seed: assert P2 triggers `16037`/`16038` on demand without pausing permanently and rises in `48` on `12157`, `checkErrors()` clean.
   - **New — "Match Dev P2 CPU voluntary run hurdles a perpendicular lying P1 (159 → 3)":**
     - Seat P1 perpendicular face-up at center, start P2 voluntary run toward P1 with verified non-`98` seed (or test `98` running elbow drop as well): verify `3 → 159 (11980) → 3` with zero gaps.
2. **[`tests/browser-combat/strike-counter.spec.ts`](../../tests/browser-combat/strike-counter.spec.ts):**
   - Verify existing Sandbox two-wrestler preview P2 CPU toggle still respects undirected Sandbox hooks (`pickUp`/`stepOver`/`matRoll` off by default, `groundStrike` and `groundRoll` cleanly enabled without gaps).

---

## 7. Verification Gate

```sh
# 1. Reproduce read-only probe & verify byte-identical analysis.json
bash docs/combat/cpu-batch34-probe/run_all.sh

# 2. After TypeScript integration:
npm run typecheck
npx vitest run --maxWorkers=2
npx vite build --outDir /tmp/vpg-cpu-b34-build --emptyOutDir
npm run test:browser:combat
# Leave `npm run test:browser` (rebuilds tracked dist/) to the coordinator or restore dist/ afterward.
```

---

## 8. Open Questions

1. **`CPU-D4` Preload strategy:** Approve **Strategy A** (`+0 files / +0.0 KiB` startup, keeping expanded ground openers and the 16 ground reversals on the existing on-demand `preflightGroundMove` path with `onDemandGroundMoves` guard), or prefer **Strategy B** (`+16 files / +1,693.9 KiB` startup to preload the 16 shared ground reversals while keeping openers on-demand)?
2. **`CPU-D4` Floor `groundReversalFits` hardening:** `src/game/combat/mat.ts:1701` currently tests only `LOCATION.RING` walls in `groundReversalFits`. Should the integration worker include a small 3-line hardening in `mat.ts` so floor ground reversals also check `this.options.floorWalls` (barricades/skirt/steps) via `floorWallPush`, or keep `mat.ts` untouched?
3. **`CPU-D6` Standing Step-Over (`158`):** Approve deferring `158` in 1v1 Singles (`runHurdle` `159` enabled, `stepOver` `158` off until multi-man), or enable Alternative (b) (low-chance `158` when standing perpendicular with no other ground action)?
4. **`CPU-D7` Mat Roll-Away (`153`):** Approve deferring `153` by default (`matRollSupported: false`, stronger offensive pace: `120.8` avg final health vs `124.9` with `153`), or approve Alternative (b) (`matRollSupported: true`, adding ~41 defensive roll-aways per 55 matchups at `0 KiB` preload)?
5. **`CPU-D3` Ground-strike cap:** Confirm `MAX_CONSECUTIVE_GROUND_STRIKES = 2` (allows a 1–2 stomp combo per knockdown without looping), or tighten to `1`?
