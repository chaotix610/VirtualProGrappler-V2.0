# Match Director · Initial singles rules

Stage 1 contract at `9c299baa`. The Director is the authority for a singles match's bell, officiating, clock and result. It uses the existing combat and Mat rules. The ruleset defaults, referee approach, count-out and adjudication policy here are **VPG design**. This contract adopts the documented 30-update pin cadence and the existing Mat count-three behavior. [Project handoff](../HANDOFF.md) · [Implementation plan](../IMPLEMENTATION-PLAN.md) · [HFSM scheduling](HFSM-BLUEPRINT.md#2-one-update) · [Pin rules](MOVE-SYSTEM.md#9-pins-confirmed)

> **Runtime status.** Production Singles and Match Dev Tool use the Director.
> The Director publishes results to the host. Exhibition results from eligible
> human-participating matches use the save coordinator's idempotent write path.
> [Production Singles](PRODUCTION-SINGLES-CONTRACT.md) ·
> [Progress storage](../settings/save-storage.md#exhibition-progress-and-unlockables-s5-alpha)

## 1. Rules and ownership

The Director module is plain TypeScript. A host creates one Director per run and wires `DirectorHooks`, the Mat rule and outcome hooks, read-only location/condition queries, and a named-gap query. The Director owns phase, counters, cues and results. Mat owns cover validity, animation, kick-out, wrench damage, escapes, tap-out and rope-break resolution. The host owns input leases, fixed-update delivery, resource waits, rendering, audio and navigation. CombatSandbox continues to use its manual probes and existing defaults; the shared bootstrap's Director wiring is opt-in. [Match hooks](../../src/game/combat/hooks.ts) · [Mat](../../src/game/combat/mat.ts) · [Match bootstrap](../../src/ui/combat/matchBootstrap.ts) · [Sandbox](../../src/ui/CombatSandbox.vue)

```ts
interface MatchRules {
  readonly pinfall: boolean;
  readonly submission: boolean;
  readonly countOut: { readonly enabled: boolean; readonly limit: 10 | 20 };
  readonly ko: boolean;
  readonly timeLimitMinutes: number | null;
  readonly ropeBreak: boolean;
}

const STANDARD_SINGLES: MatchRules = {
  pinfall: true,
  submission: true,
  countOut: { enabled: true, limit: 10 },
  ko: false,
  timeLimitMinutes: null,
  ropeBreak: true,
};

interface MatchStartOptions {
  readonly preBellUpdates: number;
  readonly winnerTaunt: boolean;
}
```

Require two distinct indexed participants in eligible single-ring starts and a body for each. Validate before starting, deep copy/freeze the rules, and hold them fixed for the run. A finite limit is an integer number of minutes from `1` to `99`, yielding `minutes * 60 * 30` eligible active updates. `null` is unlimited. Validate `preBellUpdates` as an integer from `0` to `90`. Rules may disable each finish independently. Practice configurations can leave all finishes disabled.

An eligible fall requires both wrestlers in the ring area at the relevant Mat check. Use the ring-area classification in §4, including the installed ring-side `AREA_7` placements. With pinfall disabled or when either wrestler is outside, Mat releases a cover or pin-type hold on the first otherwise eligible receiver hold update after its usual rope-break test. Use the existing cover release selector for `68/69`. The existing selector has no `74/75` release plan. For directed matches only, approve a VPG immediate `74/75 → 48/49` release on kick-out, rope break or rules-disabled release, using Mat's paired release path and no new clip. The Director's count callback returns `0` defensively for an ineligible cover. With submissions disabled or an outside member, ordinary submission damage and escape still apply. Where a wrench would normally cause submission defeat, Mat requests the existing immediate submission release instead, with the usual exit recovery. Add narrow Mat eligibility hooks for this purpose, with current defaults for callers outside a directed session. For allowed finishes, retain current Mat ordering. Pass `ropeBreak` through the existing `ropeBreakEnabled` hook, preserving cover `ignoresTheRopes` and submission `ropeBreakApplies`/`ignoresTheRopes` checks. A KO rule toggle changes official adjudication. Combat continues to own the KO flag, rolls and reactions. [Mat rule predicates](../../src/game/combat/matRules.ts) · [Release playback](../../src/data/combat/matPlayback.ts) · [KO condition](../../src/game/combat/condition.ts) · [Damage rules](DAMAGE-SYSTEM.md)

This milestone covers a 1v1 singles run in a supported ring and floor. Multi-man elimination, tag, Royal Rumble, DQ, weapons, referee characters and 3D meshes, entrance cutscenes and career/progress persistence (S5) stay outside this contract. Ground drag, submission crawl and unaudited combat placements remain governed by their existing named gaps. [Combat decisions](IMPLEMENTATION-DECISIONS.md) · [Persistence roadmap](../HANDOFF.md#persistence-roadmap)

## 2. Phases and update order

| Phase | Contract |
| --- | --- |
| `pre_bell` | Start both wrestlers in `STATE.PRE_BELL` (`0`) with an initialized, stationary stance pose and ordinary focus. Neutralize gameplay pads during the optional hold and skip Spirit/condition/timer region advancement for the directed hold. Keep P1's host pause control. Count only successful fixed updates. After exactly `preBellUpdates`, the next `beforeWrestlers` sets both wrestlers to `1`, stages one bell cue and opens `active`. Clear pre-bell gameplay buffers and rearm devices for a delayed bell. Immediate bell (`0`, the Match Dev and test default) releases both into `1` at launch, before exposing the tick-0 snapshot or admitting the first turn. Use the existing launch rearm and stage the bell cue for publication with the first completed active update. A visible hold can use `30`. |
| `active` | Run the normal wrestler order, Mat hooks and regions. `afterWrestlers` runs after the reruns and before final pose sampling. It reconciles live pin state and reads committed condition and location. Evaluate this update's finish candidates and elapsed clock in the same update. Stage results and cue events here, and publish them only after `Match.update()` returns successfully. |
| `ending` | Atomically latch one immutable result on the decisive active update. The host blocks the next combat update, pauses/rearms input and renders the decisive pose at `alpha = 1`. The result screen is available immediately. If a winner presentation is eligible, it advances on a separate bounded presentation clock. |
| `finished` | Without a winner presentation, settle `ending` immediately after committing the final pose and snapshot. Otherwise settle when its one-shot clip ends. Retain the same result and elapsed time until confirmed Exit, Rematch or Reset. |

The Director uses 30 successful `active` updates per second. Increment `elapsedActiveTicks` once per completed active update, including the bell update and the decisive update. Display `floor(elapsedActiveTicks / 30)` as `mm:ss`. In an immediate-bell match, an outcome at source `Match.tick === 89` has 90 elapsed updates. In a delayed match, source tick also includes the pre-bell updates. A named gap freezes at the completed diagnostic tick with no result. Pause, exit confirmation, hidden/inactive state, resource waits and terminal screens deliver no match updates. Resume discards accumulated wall time and preserves the official clocks at their last completed update. RAF, render reads, replay inspection and audio do not advance rules. [Scheduler](../../src/game/combat/Match.ts) · [State 0](../../src/game/combat/stateRegistry.ts) · [Fixed tick](../../src/game/combat/fixedTick.ts) · [Current host clocks](../../src/ui/combat/matchDevSession.ts)

For host integration, allow a read-only `willRingBell` query at the update boundary to prepare the delayed-bell input rearm. Seed state `0` poses with the same frame-zero standing clip used by locomotion so headless snapshots and render can read joints before the bell. Keep the pre-bell region/input gate scoped to the directed setup. Route `Mat.onDefeat` and the named-gap query to the Director inside the headless coordinator port. The host publishes the Director's successful completed update with the combat batch. Check for a named gap again at publication so later callbacks in the same update can still suppress a staged result or cue. Publish the existing diagnostic when a named gap wins arbitration. On an exception, discard the staged result and cues, preserve the last published successful snapshot, and freeze with the existing failure diagnostic. Do not retry the partially executed combat tick. [Locomotion](../../src/game/combat/locomotion.ts) · [Gap handling](../../src/ui/combat/strikePreview.ts) · [Match Dev terminal behavior](MATCH-DEV-TOOL-CONTRACT.md)

## 3. Official pin count

Install the Director's `MatOptions.refereeCount(actor, receiver, match, holdOrdinal)` adapter for `68/69` covers and `74/75` pin-type holds. Use its current eligible receiver hold call site, after rope-break checks. The Director expects a 1-based `holdOrdinal`. Entry, the creation tick where Mat skips it, release, rope break and duplicate/rerun calls do not advance the count. Track one active pin incarnation keyed by engagement identity, actor and receiver indices, and the first eligible tick. Treat ordinal `1` on a later tick as a fresh incarnation, including a reused engagement object. Duplicate calls for the same incarnation/tick return the same count without staging another cue. Fall data comes only from Mat's subsequent `onDefeat`, so the count cannot award a fall on its own. [Mat referee port and pin snapshot](../../src/game/combat/mat.ts)

| Eligible receiver ordinal | Phase | Count |
| --- | --- | ---: |
| Before ordinal `1`, including entry | `idle` | 0 |
| `1–12` | `approach` | 0 |
| `13–29` | `counting` | 0 |
| `30–59` | `counting` | 1 |
| `60–89` | `counting` | 2 |
| `90` or later in a duplicate read | `decisive` | 3 |

The 12-update approach and the follow-up 18 updates to count one are VPG timings. Subsequent counts are every 30 eligible updates. A count increase stages one cue carrying its number, pair incarnation and source tick. Reconcile after both wrestler turns against actual pair identity and Mat phase. Clear the official timer on kick-out, explicit or rules-disabled release, rope break, interruption, role change or pair end. Discard a count increment on a tick where that cover is cancelled, so the HUD/audio never announce a cancelled count. A count-three defeat is latched for the terminal snapshot if it wins adjudication. A count of three takes precedence over a kick-out input on that same eligible receiver update, as in the existing Mat handler. A rope break evaluated before the count prevents reaching three.

Expose a frozen snapshot with `count: 0 | 1 | 2 | 3`, `phase: 'idle' | 'approach' | 'counting' | 'decisive'`, `ticksInCount` (total eligible receiver updates in the current sequence, `0` when idle), and `targetIndex: 0 | 1 | null` (currently covered receiver, `null` when idle). Optional `actorIndex` and numeric `sequence` support tracing. Keep the count and combat `PinSnapshot` in distinct read-only fields. Publish them after the complete tick, including the final three for a pinfall. [Pin cadence and escape](MOVE-SYSTEM.md#9-pins-confirmed) · [Current dev cadence](MATCH-DEV-TOOL-CONTRACT.md)

## 4. Official count-out

Use committed `Body.loc.bits`, plus perch origin, at the end of each active update. `RING` and the installed ring-anchored `AREA_7` corner-grapple positions count inside. `APRON` and `FLOOR` are outside. A turnbuckle perch inherits the wrestler's last stable ring/apron side until an authored landing commits a new location. A transition retains its current classification until the animation changes committed location. Classify by surface rather than pelvis projection or transient rope contact. Any other surface is outside this ruleset's supported arena contract. If such a surface enters a directed run, halt with a named unsupported-singles-location diagnostic before awarding a result. [Location codes](../../src/game/combat/location.ts) · [Ring transit](MOVEMENT.md#6-ring-transit) · [Corner and apron cases](IMPLEMENTATION-DECISIONS.md)

Use an **AKI-style shared referee count** as a VPG rules choice. Keep `outsideTicks[0|1]` for individual continuous outside duration, incrementing affected members and resetting each inside member to zero on that update. The first committed outside update with either member outside increments shared `sequenceTicks` to `1`. Keep increasing it while at least one wrestler is outside. A late exit joins the current count, and any re-entry removes that wrestler from the risk of count-out for that update. Reset the shared count to `0` only when both are inside on a completed update. If one enters while the other leaves in the same update, continue the shared count. Disabling count-out keeps its snapshot inactive with all counters zero.

At each multiple of 30 (`30`, `60`, …, `limit * 30`), stage one numbered warning. This gives both 10 and 20 variants a one-second call interval. At the limit, one outside wrestler loses to the inside wrestler. If both are outside, the result is a double count-out draw. If both enter on the limit tick, reset and award no count-out. The deciding classification is the final committed classification of that update. Publish a frozen `CountOutSnapshot` with `enabled`, `limit`, `sequenceTicks`, `count`, `outside: readonly [boolean, boolean]` and `outsideTicks: readonly [number, number]`. Freeze the terminal count at the decisive number when count-out wins adjudication.

Recommend **10** in standard singles, giving 300 updates (10 seconds) to recover and return, with apron time part of that budget. **20** gives 600 updates (20 seconds) at the same cadence. It accommodates longer ringside sequences and transit retries, at the cost of letting a wrestler stay outside for longer before the match can finish. Offer 20 as a rules option. The shared count makes late exits deliberately risky. These choices specify VPG's officiating and do not assert a traced No Mercy count-out implementation.

## 5. Result arbitration and post-match

```ts
type MatchFinish = 'pinfall' | 'submission' | 'ko' | 'count_out' | 'time_limit';

interface MatchResult {
  readonly kind: MatchFinish;
  readonly winner: 0 | 1 | null;
  readonly loser: 0 | 1 | null;
  readonly drawReason: 'double_count_out' | 'double_ko' | 'time_limit' | null;
  readonly tick: number;
  readonly elapsedActiveTicks: number;
}
```

At each completed active update, the first eligible finish commits. Within the same source tick use this ordering. Once a result commits, later events cannot replace it.

1. **Named gap.** Show the first runtime diagnostic and stop without a result, even when a fall was reported that tick. A thrown update error also commits no result.
2. **Pinfall, then submission.** Consume the first valid, rule-enabled `Mat.onDefeat` of each kind from the current active tick, with pair members validated. Keep collection order for duplicate same-kind events. A finish wins even if the time limit expires on that update.
3. **KO.** If enabled, detect a new `false → true` `CombatCondition.ko` flag on the completed active update, using a pre-turn baseline and a post-turn snapshot. Check both indices, including wins from paired hits without state `46`. Ignore zero health alone and previously latched KO flags. One new flag awards the other wrestler the win. Two new flags in one update are a `double_ko` draw.
4. **Count-out.** Apply §4 when the limit is reached. A double count-out has null winner/loser with `drawReason: 'double_count_out'`.
5. **Time limit.** At exactly the configured active tick limit, if no earlier candidate wins, commit `time_limit` with null winner/loser and `drawReason: 'time_limit'`. No score or health tiebreaker.

Deduplicate official cues by run generation, source tick, event kind and count sequence/number. Stage the bell, pin count, outside count and result cue in a single ordered, read-only batch. Emit the decisive rule's count at `3` or `limit` only if its finish commits. HUD and audio consume these events once. Results contain stable participant indices and no mutable wrestler or pair references. UI maps indices to participant labels and formats elapsed time. Finish summaries give kind, winner and loser or draw reason, elapsed `mm:ss` and source tick in Dev Outputs.

If `winnerTaunt` is enabled, a winner with a body, no engagement and committed state `1` on the ring surface may play preloaded slot `235` once. Resolve the winner's slot and verify the clip and pose channels before starting. Capture the final pose and create a detached animation player for the renderer's winner pose override. Use the final position/yaw as the anchor and play the clip to its authored duration, without applying root travel to combat geometry. No `Match.update`, gameplay taunt effects, Spirit gain, RNG, pair release or location changes during `ending`. If a fall leaves the winner paired or in recovery, or the slot is unavailable, settle `finished` immediately. Draws also settle immediately. Keep the option off in the Match Dev default fixture to preserve the decisive-pose and no-next-tick contract. [Preloaded `235`](../../src/data/combat/strikeClips.ts) · [Animation player](../../src/game/combat/animation.ts) · [Match renderer](../../src/renderer/MatchArenaScene.ts)

**Reset match** rebuilds the run from its original launch seed and fixture, with the current immutable launch rules and start options. Retire callbacks/cues, create fresh Director/engine/controller state, restore Idle P2 in Match Dev and rearm human controls. Keep presentation options and prepared assets. **Rematch** in a singles launcher repeats the same launch configuration, including selected controller layout/difficulty, starting from the seed and fresh streams. If offered from the Match Dev result, its **Reset match** action is the deterministic fixture rematch with Idle P2. **Exit** stays behind the existing Yes/No confirmation. Cancel returns to the exact prior pause/result/gap screen. Confirm discards outstanding work and releases input, audio and rendering resources. Generation guards discard late load completions or cue batches from retired runs. No persistence write occurs. [Reset and confirm behavior](MATCH-DEV-TOOL-CONTRACT.md) · [CPU reset and rearm](CPU-SPEC.md#m10-01--one-writer-one-sample)

## 6. Match Dev Tool and singles readiness

Create the Director in `matchBootstrap` for directed runs and return it alongside `match` and `runtime`. Inject its referee and Mat eligibility callbacks into `StrikePreview`, retain `onDefeat` observation/test hooks where needed, and replace Match Dev's `developmentRefereeCount` lambda and its local result collector with the Director. Keep a temporary `developmentRefereeCount` compatibility export delegating to the pure cadence mapping if the current unit import remains. The actual session always uses the stateful official adapter. The baseline runner's `createMatch` and runtime inspection interfaces remain usable. The Sandbox continues to call the shared factory without a Director, preserving its constant/null referee hook and manual probes.

Publish deep-frozen Director snapshots alongside existing gameplay outputs after each update. Add a HUD clock and compact `1 / 2 / 3` referee and ringside warnings, with separate labels for cover and outside counts. Follow the HUD toggle for these callouts, while the Dev Outputs retain diagnostics. Add a diagnostic row for phase, elapsed active ticks, active pin receiver and clock, count-out sequence and durations, and finish arbitration. Keep `winnerName` and `loserName` in the Match Dev view projection for a winner/loser result. With a draw, show its reason and omit those labels. Keep Match Dev's **Development result** heading and **Reset match** and **Exit** controls for its existing fixture. A production singles result uses the ordinary match-result heading. Keep animation/resource wait, camera modes, focus restoration, P1 Start and router behavior in the existing UI. No new manual cover binding. [Dev session](../../src/ui/combat/matchDevSession.ts) · [Existing snapshots](../../src/ui/combat/matchDevSnapshots.ts) · [Browser fixture](../../tests/browser-combat/match-dev-tool.spec.ts)

Bell and count cues are typed Director events consumed by the host through the match audio lease. Reuse existing SFX toggles and audio visibility/cleanup behavior, leaving BGM independent. Wire cue tones or configured assets on the audio side. Mute, hidden state, rendering frequency and missing optional audio leave the official tick and event log intact. On pause or retirement clear queued audio without replaying past counts on resume. Replay from the same seed and input should yield identical official cue payloads independently of actual audio playback. [Audio lease](../../src/audio/menuAudio.ts)

Recommend using standard rules in Match Dev first, with rules passed at launch by developer fixtures and host config. A later rules selector may choose pinfall, submission, count-out 10/20/off, KO, rope break and time limit before a run starts. If displayed in pause, label changes for the next run, and apply them only through a fresh launch/reset with the selected rules. CPU enablement remains governed by M10-08. [Match Dev UI contract](MATCH-DEV-TOOL-CONTRACT.md) · [CPU enablement](CPU-SPEC.md#m10-08--cpu-enablement-gate)

## 7. Stage 2 file map

| Path | Work |
| --- | --- |
| `src/game/combat/director/types.ts`, `src/game/combat/director/rules.ts` | Validated singles configuration, events and immutable outcomes. |
| `src/game/combat/director/referee.ts`, `src/game/combat/director/countOut.ts` | Pin incarnation/cadence and location-based outside count. |
| `src/game/combat/director/MatchDirector.ts` | Phase, clock, runnable hooks, per-update adjudication and publication. |
| `src/game/combat/Match.ts`, `src/game/combat/locomotion.ts`, `src/game/combat/mat.ts` | Directed pre-bell integration, stance initialization and rule-enabled Mat finishes using existing release selectors. Preserve undirected defaults. |
| `src/ui/combat/strikePreview.ts`, `src/ui/combat/matchBootstrap.ts`, `src/ui/combat/matchDevSession.ts`, `src/ui/combat/matchDevInput.ts` | Wire official ports, rearm inputs, gate updates and keep terminal lifecycle. |
| `src/ui/combat/matchDevSnapshots.ts`, `src/ui/combat/MatchDevOutputs.vue`, `src/ui/combat/MatchParticipantHud.vue`, `src/ui/MatchDevTool.vue` | Snapshot projection, clock/count HUD, diagnostics and result display. |
| `src/ui/combat/matchWinnerPresentation.ts`, `src/renderer/MatchArenaScene.ts` | Optional detached slot-235 pose playback and winner pose override. |
| `src/audio/menuAudio.ts` | Match audio lease support for bell/count/result cue events. |
| `tests/combat/matchDirector.test.ts`, `tests/combat/matchDevSession.test.ts`, `tests/combat/matchBootstrap.test.ts`, `tests/audio/matchAudio.test.ts`, `tests/browser-combat/match-dev-tool.spec.ts` | Director and host acceptance, event/audio lifecycle and regression checks. |

All new authoritative rules live under `src/game/combat/director/`. Pass decoded data and numeric snapshots through interfaces. Browser, Babylon, catalog fetches and audio APIs sit in their host modules.

## 8. Verification gate

| Case | Assertion |
| --- | --- |
| Bell and time | `0` and `30` pre-bell holds, source ticks and exact bell/standing transition, rearm on delayed bell, one bell cue, one elapsed second per 30 active updates. With a one-minute limit, no result at 1799 active updates and a draw at 1800 unless a higher-priority finish occurs. Unlimited does not expire. Pause at a countdown boundary plus background/resource waiting must leave all published state unchanged. |
| Pin | Through real Mat callbacks, check eligible ordinals `0/1`, `12/13`, `29/30`, `59/60` and `89/90`. Test `68/69`, `74/75`, duplicate calls, reused pairs, interruption, pin release, kick-out and rope break at a count boundary. A legal count three wins before same-tick mash; legal rope break prevents it. At the same source tick, a named gap suppresses both fall and cue. Test a disabled and an out-of-ring pin releases normally, and enabled/disabled submissions with existing damage/escape/release and rope flags. |
| Count-out | Test limits `10` and `20`, threshold `29/30`, `299/300` and `599/600`, apron and ring-anchored perched/corner cases, single re-entry and full reset, a late second exit and both inside exactly at the terminal threshold. Assert one warning per number, single loss and double draw, inactive counters when disabled and freeze under pause. |
| KO and precedence | Trigger a condition KO through strike and paired hit, plus KO disabled, and test previously latched flags and simultaneous new flags. Collide the limit tick with a fall, KO and count-out. Test staged same-tick gap/error after a finish candidate, duplicate defeat events and no final pose advance from RAF catch-up. |
| Replay and presentation | Run at seed `42n` twice with the same scripted pads and compare state, combat RNG, clock, cue events and result. Test fresh input on Reset, retire old load/cue callbacks, cancel/confirm Exit, no writes to saves, one eligible `235` playback and deterministic skip for paired/no-slot winners and draws. CPU and device switching preserve referee and match clocks apart from normal effects of the different sampled inputs. |
| Integration | Keep the recorded 794-unit / 40-combat / 15-production checks passing, extend Match Dev fixture coverage for authoritative HUD/count/audio/result and verify CombatSandbox's existing manual probe behavior. Run `npm run typecheck`, `npm test -- --maxWorkers=2` and both Chromium suites using disposable production build output. |

## User decisions

| ID | Recommendation for Stage 2 |
| --- | --- |
| DIR-D1 | Use standard singles with pinfall, submission, rope break and count-out enabled, KO off and unlimited time. Require in-ring falls and use immediate `48/49` release for a directed `74/75` hold on kick-out, rope break or rules-disabled release. |
| DIR-D2 | Use an immediate Dev/test bell and allow an optional 30-update pre-bell presentation. Advance the official clock only on completed active updates. |
| DIR-D3 | Use a 12-update referee approach, then show counts at eligible hold ordinals `30/60/90`, with Mat-owned rope/escape priority and live cancellation. |
| DIR-D4 | Use a shared count, one call per second, default 10 and optional 20. Count apron as outside, reset shared count when both are inside, and draw on double count-out. |
| DIR-D5 | Arbitrate by named gap, pinfall, submission, KO, count-out and time limit. Draw on simultaneous new KOs or on time expiry without a higher-priority finish. |
| DIR-D6 | Offer one detached `235` winner presentation when the committed winner is free and standing, off in the Match Dev fixture. |
| DIR-D7 | Replace the Match Dev stand-in and retain fixture selectors/manual Sandbox hooks. Pass immutable rules from launch, with any future pause changes applied to a fresh run. |
| DIR-D8 | Publish read-only HUD, Dev Output and audio events after successful updates, keep deterministic Reset/Rematch and confirmed Exit, and gate singles readiness on §8. |
