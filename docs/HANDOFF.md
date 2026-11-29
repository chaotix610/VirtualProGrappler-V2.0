# Project handoff

> **Every session starts with the
> [session-start steps](IMPLEMENTATION-PLAN.md#start-of-every-session):** find
> the next step in [the queue](IMPLEMENTATION-PLAN.md#the-queue), tell the user
> which model it recommends and why, and if you are a different model or lack a
> tool it needs (such as Blender), ask whether to continue or stop before doing
> the work. If the step needs Blender, Claude and Gemini first try to connect
> through the Blender MCP on port 9876
> ([connection steps](IMPLEMENTATION-PLAN.md#blender-connection)); Blender is
> missing only if that attempt fails. The next step is **DEV-02** (shared
> match bootstrap).

Reviewed **2026-10-26** against the current source, catalogs and test suite;
integration status and the test baseline updated **2026-11-23** (packages B
and D: the [grapple source packet](animations/grapple-source-packet.md) and
the first ordinary grapple slice; package E: the
[recovery source packet](animations/recovery-source-packet.md) and recovery
integration). On **2026-11-24** the milestone-8 rule review settled its four
cross-spec questions and package C passed its integration review
(decision log §§28–29). The same day the
[back-grapple source packet](animations/back-grapple-source-packet.md) and the
back-hold slice with its chained links were integrated (decision log §30).
Later that day package G's first [mat source packet](animations/mat-source-packet.md)
was delivered and its release, crawl and sandbox referee-count stand-ins
integrated (decision log §31); the ground moves need a placement review first.
That [ground placement review](animations/ground-placement-review.md) was
delivered later on 2026-11-24 (decision log §32): one placement per slot
category, a continuation-handoff rule and 12168 as the 70 setup, then the
rollover, pin-cover and pick-up pairs. The user approved all seven
recommendations, and the **ground grapple and rollover slice was integrated**
the same day (decision log §33). The combat browser gate (package F) then
gained a second spec that drives that slice through real input: a ground
grapple into its submission hold and release, and the rollover through the
receiver's get-up (decision log §34). The roster-wide ground placement spot
check followed: the category placements hold for the rest of the roster and
now sit on all 71 ground records and their continuations (decision log §35).
The end-turn rule for continued moves followed: no turn at a hold or pin
handoff or on loop wraps, the loop's turn at the release (decision log §36).
On **2026-11-25** the [drag source packet](animations/drag-source-packet.md)
found the drag clips in the unidentified pool (12326–12357). The user approved
its four recommendations, and the **drag** and the **paired push-out** (an
engaged pair leaves walls as a unit) were integrated the same day (decision
log §37). The [pick-up source packet](animations/pick-up-source-packet.md)
followed: the pick-up chains branch (lift, then pull or a half pick-up, then
stand-up or a counter), and the user approved all four recommendations;
**pick-up (56/57)** was integrated the same day (decision log §38).
This is the current implementation and next-step guide. The combat specs define
intended behavior; a rule appearing in a spec does not mean it is implemented.
Historical test counts and checkpoints remain in the decision log and placement
review, with their dates. BASE-01 resolved all 14 arena/data failures from
`d6cdd0a2`. The latest full run on **2026-11-27**, after CHAR-02 put
per-model hit bounds into the sandbox, passed **541 unit tests in 42 files**.
DEV-04 (the same day) added the [skin-binding packet](animations/skin-binding-packet.md)
and changed no code.
[Validation and session notes](#validation-and-session-notes)
The package-F development-Chromium target passes, now including the front
lock-up slice, the receiver's get-up back to standing, a ground grapple into
its hold, the rollover, the drag, a pick-up, the back hold, a submission crawl
into a rope break and the referee's three counts. With CHAR-02's Front Kick 01
reach regression it passes **eight tests** (decision log §§39, 47). The approved counter slice
has passed its headless, Blender and automated browser gates (see
[current work](#current-work-and-delegation)).
The [persistence roadmap](#persistence-roadmap) now has **S1–S3 implemented**:
IndexedDB settings/user arenas, recovery drafts, local save management,
imported texture images, `.vpg` backup/restore and explicit Exit reminders.

**Planning update 2026-11-25:** the [implementation plan](IMPLEMENTATION-PLAN.md)
is one ordered queue of 81 session-sized steps (decision log §41). It adds
**MP** (additional local players/controller mapping), **DEV** (Steve Austin vs.
idle AKI Man in RAW is WAR, with pause options/HUD/diagnostics) and **M10** (CPU
logic). These are planned features, not new working modes. After BASE-01, the
queue settles the dev tool's fixture and lifecycle contract (**DEV-01**),
rebuilds AKI Man on Austin's rig (**CHAR-01**) and gives each wrestler their
own hit sizes (**CHAR-02**) before building the tool. The CPU option stays
greyed out until **M10-08** passes. Model
recommendations are recommendations, not assignments; Blender steps recommend
Claude or Gemini.

## Read first

1. [Root README](../README.md): project layout, commands, menus and sandbox.
2. [HFSM blueprint](combat/HFSM-BLUEPRINT.md), especially §§2, 5–8 and **§10's
   build order**; then all five companion specs linked there.
3. [Settled decisions](combat/IMPLEMENTATION-DECISIONS.md#1-settled-decisions)
   and [open questions](combat/IMPLEMENTATION-DECISIONS.md#4-questions-still-open).
   §§5–47 of that log are dated implementation/review/planning checkpoints.
4. [Resource layout](resource-layout.md), [animation guide](animations/README.md)
   and [counter placement review](animations/strike-counter-placement-review.md).
5. [Save-system plan](settings/save-file-plan.md): agreed storage/backup
   behavior, application tasks S1–S5 and feature release gates.
   The [storage contract](settings/save-storage.md) records the implemented v2
   database/workspace/backup details and v1 compatibility.
6. [Implementation plan](IMPLEMENTATION-PLAN.md): the session-start steps and
   the ordered queue, with each step's prerequisites, deliverable, completion
   check and recommended model/tools. Its historical package checkpoints
   preserve the earlier Sol/Opus work.

Use the agreed VPG rules in the specs/decision log over the unchanged No Mercy
input prose in reference data. Ask about behavior that has no source or approved
stand-in. Keep `// UNVERIFIED: <owning spec section>` on approved stand-ins.
The director and CPU specs have not been written. **DIR-01** and **M10-01**
create those contracts before their dependent implementation steps; preserve
the interfaces and do not derive behavior from research filenames alone.

## What runs

The app has data-driven menus, a saved control mapper, arena viewer/editor and
menu audio. Options → Save Data manages local saves and backups. Arena Editor
saves custom copies into the selected browser save in development and production;
recovery drafts remain separate from playable records. Texture slots accept
imported PNG/JPEG images, re-encoded into the selected save's library; Save Data
lists, imports and deletes unused images. Settings hydrate before
menus open. A second tab or unavailable storage uses labeled temporary mode
with export access. Multi Play/Single Play do not launch matches. There are
**no complete playable wrestling matches**.

|Blueprint milestone|Current implementation|Remaining work|
|---|---|---|
|1 — Tick/input|Complete: fixed 30 Hz, PCG32, rotating/pairs-first turns, virtual input and HFSM ownership|Preserve determinism and the approved rerun stand-in|
|2 — Locomotion|Complete for ring states 1/2/48/3/4/5, focus, walls and push-out|Full outside/apron geometry, transits, climbing and dives belong to 9; style decoding remains a source gap|
|3 — Data|Complete reference adapters, moveset construction, numeric clip join and inspector|Known source holes remain explicit; migration off research exports is future work|
|4 — Strikes|Handlers, hit/reaction tables, guard, counter/kick-catch playback and automatic links implemented; parry 180 plays into Austin Punch; approved 15021 and derived 15023 placements are in the catalog, and their real-clip 100/101 → 72/73 handoff passes headlessly and through automated real input in development Chromium/WebGL|**Not complete:** other placeholders and the restricted target filter remain, and the debug renderer does not prove skinned-mesh alignment. The 15023 overlap is an accepted documented limitation, not an open approval|
|5 — Grappling/timers|80 → 81/82 → 85/86, numeric chooser, positioning/pick clocks, move endings, stun/get-up timers and recovery handlers implemented with hooks. **In-ring front lock-up playable** (2026-11-23) with approved `UNVERIFIED` contact band, 11905/11906 loop at 0.63 m / 180°, six-update positioning and 11907/11908 release. **In-ring recovery playable** (2026-11-23): dazed/doubled-over stuns, lying poses by end code and two-phase get-ups on approved `UNVERIFIED` stand-ins. **In-ring back hold playable** (2026-11-24): 11909/11910 at 0.47 m / 0°, 11911/11912 release, the defender's 84/85 counters and chained back grapples (owner's 73–80 in 95/96)|**Not complete:** turnbuckle/apron lock-ups, options (whip, carry, corner, tag), giant substitutions, the reversal/link handoff pops, tree of woe (52), state 153 and the untraced recovery source rules|
|6 — Damage/Spirit|Health/max health/joints, damage log/formula, regeneration, bleeding/KO, Spirit/Special!, hurt locomotion/guard and ring taunts (27/28, kneel 12168, mock taunt)|Apron/top-rope/winner taunt triggers follow with 9/director; field-5 bleed Spirit bonus uses an approved UNVERIFIED stand-in|
|7 — Reversals|Lock-up rolls/probability (`type 1`/`8`), `nm-reversal-variants.csv` loader, `t9` front/turnbuckle swaps, back/apron counters (`84/85/162/148/152`), chained grapple links (`73–80`, `108–123`) with automatic giant rolls, standing `L` (`107 -> 108/109`), simultaneous-grab swap and running `R` (`6`, slot `208`); ground Spirit-only reversals now live in the mat module|Whips/carries (`M9`), paired `108/109` selector/placement, dazed-counter animations and unmapped running `L` evade remain explicit hooks|
|8 — Mat|Ground grapples `70/71`, rollover `54/55`, pins `68/69`, submissions `72/73` and pin-type holds `74/75`; ground chooser/Special! steal/reversal, pin/escape timers, 31-update wrenches, tap-out/defeat callbacks and rope-contact checks. **Rules settled 2026-11-24:** below-zero kick-out/escape, the submission health formula, rope contact, and only a wrestler in 49 as a ground/rollover target (`UNVERIFIED`). **Holds and pins playable to their end** (2026-11-24): immediate release by pose, 4-unit rope crawl and a preview-only referee count (`UNVERIFIED`). **Ground grapples and the rollover playable** (2026-11-24): one placement per slot category, the 12168 setup moving the attacker to the start spot, the rollover from there and pelvis re-anchoring at every continuation start (`UNVERIFIED`); the combat Chromium gate drives both through real input (§34). **Roster-wide placements** (2026-11-24): after a spot check, all 71 roster ground records and their continuations carry fitted placements (§35). **End turns on continued moves** (2026-11-24): none at a hold or pin handoff or a loop wrap; the loop's turn at the release (§36). **Drag playable** (2026-11-25): C-Left held through the setup drags by posture × end (12326–12357), cycle by cycle until C-Left is released or the ropes are near, then 48/49; engaged pairs leave walls as a unit (§37). **Pick-up playable** (2026-11-25): R near a downed opponent lifts him; R held picks him up fully, released sits him up; the opponent's type-11 roll (health ≤ 128) picks the stand-up, his counter (face up) or escape (face down); the face-down pick-up otherwise ends in the back hold (§38)|**Not complete:** the generic pin cover (approach selector with M9 dives), the sitting/kneeling drag and the pick-up's corner outcomes; the director owns the real referee count|
|9 — Ring positions|Agreed movement/transit/climb/dive rules documented|**H-01–22** split geometry, transit, apron/corners, recovery, climb/dive, whips/carries and taunts into evidence and integration steps, after the in-ring match is complete; the manual pin cover moved to **R-15–16**, running L is **R-03–04**|
|10 — CPU|Virtual-pad writer interface only|**M10-01–06, M10-08**: behavior spec, perception/legal actions, deterministic pad writer, offense, grapple/mat, defense/difficulty and the in-ring readiness gate; then **M10-07** policies after each H family and **M10-09** full-scope readiness|
|BASE / CHAR (application)|**BASE-01** restored the green unit baseline. **CHAR-01** rebuilt `aki_man.glb` on Austin's rig ([evidence](characters/aki-man-rebuild.md)). **CHAR-02** wired hit sizes at 0.01 and added AKI Man's hidden Neck quad. The unit and Chromium gates pass (decision log §§46–47).|Use the cached model radii in DEV-02 and the same scale for visible meshes in DEV-05.|
|MP — Additional local players/controllers (application)|Planned; four virtual pads exist, one human input adapter follows the selected pad|**MP-01–06**: slot/device contract, per-player saved mappings, isolated routing, mapper UI, additional participants and hardware/browser acceptance; four local slots are the recommended first target|
|DEV — Match dev tool (application)|[Fixture and lifecycle contract](combat/match-dev-tool.md) complete. AKI Man has his own profile and will use Austin’s moveset in this tool. The [skin-binding packet](animations/skin-binding-packet.md) (DEV-04) maps simulation poses onto both models at the approved 0.01 render scale.|**DEV-02–12**: shared setup, arena, skinned playback, continuity review, pause/exit, opponent modes, separate audio toggles, HUD, outputs and acceptance|
|DIR — Match director (application)|Hooks and a sandbox-only referee count|**DIR-01–03** (in-ring match contract, authoritative count, result/lifecycle) after the in-ring CPU; **DIR-04** ring-out rules after H's transits. DEV uses an explicitly development-only outcome/reset until then|

The preview runs milestone 6's live condition and Spirit/Special! models (health
**255**, max health **255**, five joints at **50.0**, Spirit **50**, movement
style **0**), updating hurt locomotion/guard, KO/bleeding and ring taunts.
The debug renderer shows 19-joint skeletons. Sandbox strikes use Austin's
model for Austin and rebuilt AKI Man as the stand-in for The Rock,
Undertaker and Kane. DEV-04 mapped the simulation poses onto the skinned
models offline. Skinned rendering and blending in the app remain pending.

## Run and inspect

Use Node.js 22.12+ and the existing npm scripts from the repo root:

```sh
npm install
npm run dev
npm test
npm run typecheck
npm run build
npm run test:browser:combat
```

The dev server defaults to `http://localhost:8080`. Open the **Combat sandbox**
development shortcut or `http://localhost:8080/?combat=1`.

- Input-only mode registers **0**. **Load ring locomotion** adds **1, 2, 3, 4,
  5, 48**. **Inspect combat data** loads the inspector and on-demand sample
  scrubber; it does not install the full combat system.
- **Load strike preview** uses The Rock, Steve Austin, Undertaker and Kane.
  Choose the Human pad; tap/hold B strikes, R guards standing, L defends against
  grabs (107), B strikes running, R rolls/cartwheels while running in the ring
  area (6, slot 208), stick taunts (27, or 28 toward a corner; holding down 10
  updates kneels), and tap/hold A grabs. A+B during an ordinary grab follows
  the strike pipeline.
  Near an opponent lying in 49, A enters the ground grapple (`<100` units in
  the same area): the attacker plays 12168 for 10 updates while sliding to the
  start spot for that end and posture, then the slot's move plays (Special!
  ground moves and A+B steals included). C-Left enters the same setup; still
  held at its end it drags (face up or down, head or feet; at the head face up
  the attacker first steps back to 1.3 m): one 26-update cycle of about 62 cm
  after another while C-Left stays held; on release the cycle finishes, the
  let-go plays and the attacker stands while the opponent stays down. A cycle
  that would reach the ropes lets go instead; a sitting opponent pauses at
  `Missing ground drag`. Released before the setup ends, the rollover plays
  (approach 3 at the feet, 1/2/4 at the head) and leaves the opponent in the
  other lying posture. The opponent's first A/B/L/R press rolls the
  Spirit-only reversal. Against a wrestler already getting up (79) or rolling
  away (153), A is an ordinary grab attempt. Holds reached from a ground move
  run as below.
  Run/focus/stop rules remain those in MOVEMENT. Running L reports `Missing
  running evade` until its numeric state/clip mapping is identified.
- Press R near an opponent lying in 49 (`<100` units, same area) to pick him
  up instead of guarding: the attacker walks round to the opponent's side over
  the lift (approach by posture and side). R still held when the lift ends
  pulls him up fully; released, he is left sitting up or on all fours (49) and
  the attacker stands. After the pull, a face-up opponent is stood up (both
  48), or, if his health is at most 128 and his type-11 roll succeeds, hits
  back and leaves the attacker doubled over (51). A face-down one goes into the
  back hold, or on a successful roll gets free with his back turned (both 48).
  A sitting or kneeling opponent gets the short form.
- Tap A near a standing opponent facing you: the weak attempt (11892) or,
  held for eight samples, the strong one (11893) searches the approved contact
  band on window frames 13–14 / 20–21. A connection forms the front lock-up
  (81/82, 11905/11906 looping). After six positioning updates, A/B ± D-pad
  picks the front-table move, R breaks off into 11907/11908, and the pick
  clock (150/210/90) releases automatically. A miss returns through 48.
  Grabbing a wrestler with his back turned forms the back hold (11909/11910 at
  0.47 m / 0°): A/B ± D-pad picks 73–80, R or the clock plays 11911/11912, and
  a won reversal plays the defender's own 84/85. A front reversal that links
  to 77 plays a random 77–80 from the attacker's moveset in 95/96, performed
  by the reverser; that handoff visibly pops (a known limitation, as do the t9
  swaps). Corner and apron holds pause at `Missing lock-up setup`; Run, L,
  C-Up and C-Right pause at `Missing lock-up option`.
- A hold or pin reached from a move (for example a strong back hold's 77:
  Rock's Surfboard Stretch, Austin's School Boy) now runs to its end. The held
  wrestler's A/B/L/R presses run down the escape clock and crawl the pair 4
  units toward the nearest rope (at most one press every 3 updates); rope
  contact breaks the hold. Escape, kick-out or rope break release at once: the
  attacker to 48, the held wrestler to 49 if his pose is on the mat (then he
  gets up), otherwise 48. The preview's referee counts 1/2/3 every 30 updates
  of a pin; the third count, or a tap-out, pauses the preview with "Pinfall"
  or "Submission (match end needs the director)". Holds formed near the ropes
  break on their first update.
- After a move or reaction, a doubled-over (51) or dazed (50) wrestler waits
  out the type-2 stun and straightens up; a lying one (49) loops the pose for
  the end code that put him down, holds while his stick is tilted or the
  opponent taunts or runs at him, then gets up through 79 (posture's get-up
  to the kneel, then 12157) and returns to 48/1 able to act. Stick while
  getting up starts the 231 taunt.
- While a wrestler is in a pin or submission, his card shows its clocks
  (kick-out or escape, the referee's last count, accepted presses, wrenches).
  Each card's **Debug: wear down** button sets HP 40 and Spirit 0, a staging aid
  (for example for pins that outlast the referee's counts), not a game rule.
- Other expected stops identify missing counter placement, tree of woe (52),
  lock-up setup/release, mat selectors/referee count, or positional gameplay.
  Available hold continuations play instead of stopping solely on entry to
  72/73/74/75. Reset restarts the probe.
  Fixture alignment/playback in tests is not a production fallback.

The strike preview registers these leaves, verified by constructing its registry:

```text
0, 1, 2, 3, 4, 5, 6, 7, 27, 28, 34, 35, 36, 37, 45, 46, 47, 48, 49, 50,
51, 52, 53, 54, 55, 56, 57, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78,
79, 80, 81, 82, 85, 86, 95, 96, 100, 101, 105, 106, 107, 108, 109, 153
```

These **54 leaves** include the mat module's active handlers and pick-up
(56/57, `pickUp.ts`). Registration does
not imply a complete playable path: `StrikePreview` supplies `null` for
`pinPlayback`; ground setup, rollover, drag, release, crawl and the
sandbox-only referee count use the approved `matSelection.ts` stand-ins.
Required inputs report a named gap and pause the preview. Tests supply fixture plans; these are not recovered
source rules. Unregistered leaves fail explicitly; the blueprint's full state
tree is a spec.

Ordinary strike eligibility remains the explicitly restricted set in
`strikeGeometry.ts`; newly registered recovery/grapple states are not implicitly
added. Only an automatic linked strike gets its former receiver's standing-stun
50/51 exception. Expanding this filter still requires the missing posture rules.

## Where to change things

|Responsibility|Files|
|---|---|
|Virtual devices and sampled words|`src/game/VirtualController.ts`, `src/game/combat/input/`|
|Scheduling, HFSM and pair ownership|`src/game/combat/{fixedTick,Match,Wrestler,Engagement,stateRegistry,hooks}.ts`|
|Locomotion, bounds, location, samples|`src/game/combat/{locomotion,body,collision,geometry,location,animation}.ts`|
|Strike composition/execution|`src/game/combat/{strikeCombat,strikeInput,strikes,attackSelection,strikeGeometry,reactions,reactionRules,guard,guardRules,strikeCounters}.ts`|
|Shared paired playback/end dispatch|`src/game/combat/{pairedMoves,moveEndings}.ts`|
|Grapples and chooser|`src/game/combat/{grapples,grappleRules,frontLockup}.ts`; approved front and back hold data in `src/data/combat/lockup.ts`; chained back grapples in `reversals.ts` (`prepareChainedLink`); tests in `tests/combat/{frontLockup,backLockup}.test.ts`|
|Timers/recovery|`src/game/combat/{timerRules,countdown,combatTimers,recovery,recoverySelection}.ts`; approved recovery clips in `src/data/combat/recovery.ts`; tests in `tests/combat/{recovery,recoverySelection}.test.ts`|
|Damage, condition, Spirit and taunts|`src/game/combat/{damageRules,condition,spirit,taunts}.ts`|
|Reversals and running/grapple defenses|`src/game/combat/{reversalRules,reversals}.ts`, `src/data/combat/reversalVariants.ts`|
|Pick-up (56/57)|`src/game/combat/pickUp.ts`; selectors `pickUpApproach`/`pickUpPlan` in `matSelection.ts`, data `pickUpConfig` in `src/data/combat/ground.ts`, type-11 chance in `reversalRules.ts`; tests in `tests/combat/pickUp.test.ts`|
|Ground grapples, pins, submissions, rollover and drag|`src/game/combat/{matRules,mat}.ts`, `tests/combat/mat.test.ts`; approved release/crawl/referee and ground setup/rollover/drag stand-ins in `src/game/combat/matSelection.ts` with data in `src/data/combat/ground.ts`; paired push-out in `Locomotion.physics`; tests in `tests/combat/{matSelection,groundSelection}.test.ts`; preview clip list in `src/data/combat/strikeClips.ts`|
|Reference loading/normalization|`src/data/combat/`; `referenceExpectations.ts` is a test oracle only|
|Preview composition and UI|`src/ui/combat/strikePreview.ts`, `src/ui/CombatSandbox.vue`|
|Babylon visualization|`src/renderer/CombatDebugScene.ts`|
|Arena persistence|`src/data/{arenas,arenaDraft,arenaStore}.ts`; Vite endpoint retained for explicit developer authoring only|
|Player saves and backups|`src/data/save/` types, schemas/validation, migrations, repository, coordinator, archive and runtime adapters; `src/ui/{SaveData,ExitSession}.vue`; [storage contract](settings/save-storage.md)|
|Imported texture images|`src/data/save/{images,imageCodec}.ts` (references, header checks, import processing, browser codec), `src/data/userImages.ts` (object URL leases), `src/renderer/{ArenaScene,ArenaLoader}.ts` texture resolver; editor slot import in `src/ui/ArenaEditor.vue`|
|Character models|`assets/characters/models/<id>.glb`, all on Steve Austin's rig. Rebuild an old-rig export with `tools/rebuild-character-on-austin-rig.mjs` ([CHAR-01 evidence](characters/aki-man-rebuild.md)). `src/data/combat/hitRadii.ts` uses the approved root scale 0.01. See [DEV-04's pose mapping](animations/skin-binding-packet.md#the-mapping) for skinned rendering.|

Keep engine code plain TypeScript, independent of Babylon, devices and CSVs.
Only `src/data/` imports the research inputs. States/slots stay numeric.
Each member runs CPU → input → state → regions in his own turn; pairs run actor
then receiver before solo players, anchored in the rotating order. Paired
playback uses the same `PairedMoves` instance across grapples/counters to retain
per-member tick guards; completion and linked-phase effects apply once.

## Next work, in order

[The queue in the implementation plan](IMPLEMENTATION-PLAN.md#the-queue) is the
task list, in the order to follow. Start every session with its
[session-start steps](IMPLEMENTATION-PLAN.md#start-of-every-session): take the
first step that is not Done, tell the user its recommended model and why, and
ask whether to continue or stop if you are a different model or lack a tool it
needs. Packages A–C are closed, the front/back grapple and in-ring
recovery/mat slices are integrated, and F covers them. The history below is
evidence, not a request to restart completed packages.

**DEV-02 — Shared match bootstrap** is next. It recommends **GPT-6.2 Sol,
High** with shell and real-clip Vitest. Extract the shared combat setup from
`src/ui/combat/strikePreview.ts` and `src/ui/CombatSandbox.vue` for selected
participants. Use the approved fixture in `data/characters/{steve_austin,aki_man}.json`
and model radii from `src/data/combat/hitRadii.ts`. The headless checks cover
Austin's input, neutral AKI Man input, damage, recovery and deterministic
reset. [DEV-01 fixture contract](combat/match-dev-tool.md)

1. **Phase 1 — Match dev tool (steps 2–13).** DEV-01 settled the fixture and
   lifecycle contract. CHAR-01 rebuilt AKI Man on Austin's rig, keeping a
   legacy copy for the old hit bounds. DEV-04 mapped the skin binding.
   CHAR-02 installed model-derived hit bounds and retired the legacy copy.
   DEV-02/03/05–07/09–11 then build the tool: Austin
   (P1) vs. idle AKI Man in RAW is WAR with skinned models, pause with
   **Exit → Yes/No**, separate **Sound Effects** and **Background Music**
   switches, **HUD** boxes (display name, else Short Name, and the live
   Spirit / Attitude meter) and selectable dev outputs.
2. **Phase 2 — Local players and controllers (steps 14–21).** MP-01–06 add
   player slots, per-player saved mappings and isolated device routing;
   DEV-08 adds **Opponent Control → Idle / Controller 2 / CPU** (CPU greyed out);
   DEV-12 is the tool's acceptance gate.
3. **Phase 3 — Finish the in-ring game (steps 22–33).** Manual pin cover
   (R-15–16), recovery 153/variants, counters/kick-catch, strike postures,
   running L and the sitting/kneeling drag, each as evidence then integration.
4. **Phase 4 — In-ring CPU (steps 34–40).** M10-08 enables CPU in the pause
   menu after its readiness checks.
5. **Phase 5 — Real match director (steps 41–43).** After this, a complete
   one-on-one match runs in the ring.
6. **Phase 6 — Ring positions (steps 44–73).** Each H family is followed by its
   CPU policy (M10-07); DIR-04 adds ring-out rules after the transits.
7. **Phases 7–8 — Giants and remaining data batches (74–77), then
   feature-gated persistence S4/S5 (78–81).**

Model recommendations are recommendations, not assignments. Steps that use
Blender recommend Claude (Opus 5.5) or Gemini, which have Blender access in
this project's setup through the Blender MCP on port 9876
([connection steps](IMPLEMENTATION-PLAN.md#blender-connection)); contract steps recommend GPT-6.2 Astra, coding steps
GPT-6.2 Sol and browser acceptance GPT-6.1 Terra. Preserve the strict
missing-data boundary and accepted overlap while building the tool.

Do not re-ask settled decisions: front diagonals use Up/Down priority; finisher
steal precedes **Run → L → C-Up → C-Right → A → B**; positioning gets six full
updates before **150/210/90** pick updates; missed grabs provisionally finish
through **48**. Stun/get-up durations floor only the final expression, then
clamp at zero; the special-move −2 adjusts effective K only. Special! zeros
stun types 2/4/5/7/10; type 3 is 60. The recovery stand-ins and the end-turn
negation at the data boundary are approved (decision log §27). Pins and
submissions end strictly below zero; the submission escape uses the written
health formula once at hold entry; rope breaks need rope contact; only a
wrestler in 49 is a ground/rollover target (decision log §28). Holds and pins
release at once with the receiver's posture read from his pose; the crawl is
4 units per accepted press; the preview's referee counts every 30 updates;
ground placements get a mesh review before ground grapples (§31); that review's
category placements, continuation re-anchoring, 12168 setup and review order
are approved (§32), then rollover from the 70 spots, cover and pick-up
placements, integrated with the attacker-only re-anchoring (§33). The spot
check cleared the category placements for the whole roster, applied with the
derived continuations (§35); the Goku-Raku Stretch overlap is a known
limitation. A part 1 that hands off to its hold or pin loop applies no end
turn, loops apply none on a wrap, and the immediate release applies the loop's
turn once (§36). The drag uses 12326–12357 by posture × end, the 70 spots
except face up at the head (1.3 m, reached over the entry), baked clocks,
release at the end of the cycle, a wall look-ahead and no steering, then
48/49; engaged pairs leave walls as a unit (§37). Pick-up: R near a downed
opponent, R held for the full pick-up, the type-11 roll at health ≤ 128 on
banded values picking the ending, the face-down counter into the back hold
(§38). CSV gameplay timing and actual GLB motion remain the approved
authorities. Full settled movement/placeholder rules are in the log.

## Persistence roadmap

IndexedDB now stores global controls/audio/reminders and save-owned custom
arenas/recovery drafts/imported-image libraries, with image bytes shared by
SHA-256 across saves. `.vpg` downloads back up one selected save; restore
defaults to a new UUID and optionally applies global settings. Writes serialize
behind a lifetime Web Lock and an atomic revision check. Legacy settings migrate
once without overwriting newer database data. Failed writes remain visible;
temporary sessions and retry/export remain usable. The production save/reload/
clean-profile restore path, with and without imported textures, is verified in
Chromium. See the
[full plan](settings/save-file-plan.md) and [storage contract](settings/save-storage.md).

|Stage|When to do it|Release gate|
|---|---|---|
|S1 — Save foundation|Implemented and verified|Transactional repository, startup hydration, settings migration, ordered writes, tab ownership and visible failures|
|S2 — Arenas and backups|Implemented and verified in Chromium|Reactive user-arena catalog, production save/reload, staged atomic `.vpg` restore and Save Data/exit-reminder UI|
|S3 — Imported textures|Implemented and verified in Chromium|Actual image Blobs, stable references, deduplication, limits and clean-browser backup restore|
|S4 — Created wrestlers|With Create-a-Wrestler, after its editable data contract is defined|Persistence and backups for creation data, movesets and image references; no separate save system|
|S5 — Progress/unlockables|With implemented game modes and their result/director rules|Versioned progress records and tested commit/retry/restore behavior|

S1–S3 serve the existing settings and arena tools. Preserve the relative combat
build order while working through its source inputs; persistence does not
resolve or bypass missing combat rules. S3–S5 extend the same repository as
their features land, without introducing separate save mechanisms.

Backups include all image bytes in the selected save's library, including
unused images. An explicit in-game Exit action can offer a backup after local writes
complete; browser-tab closure cannot guarantee this prompt/download. Global
preferences live separately from save contents and can be applied optionally
on restore. Keep persistence APIs outside the deterministic combat engine.

## Data inventory and unresolved sources

|Resource|Current count or behavior|
|---|---|
|`data/combat/move-slots.json`, `moves.json`|v3 slots/move catalog; matching schemas in `data/schemas/`|
|`data/reference/no-mercy/_all-wrestlers.json`|64 profiles × 49 fields and 157 stored slots; costume indices cover 256 reference entries; replaces the missing minimized roster|
|Normalized reference tables|2,136 records; 2,875 masters; 3,145 move timing files|
|`data/combat/reference-setup.json`|13 fixed masters, 273 filled continuation-parent lookups, 8 empty continuation families and 53 explicit Chop 01 repairs; reference inputs unchanged|
|`data/animations/animations.json` plus `animation-file-map.json`|3,126 move record/role identities + 435 explicit shared identities = **3,561** (24 drag and 64 pick-up files added 2026-11-25); 63 locomotion clips in the shared subset|
|11892/11893|Embedded GLB IDs verified; spec clocks 22/34, contact windows 13–14/20–21; approved miss-to-48 fallback, marked UNVERIFIED|
|11905/11906, 11907/11908|Embedded GLB IDs verified; no source timing. Approved `UNVERIFIED` `lockup-fallback` clocks: loop 30, release 26 (end code 1, end turn 0)|
|11909/11910, 11911/11912|Back hold and release (2026-11-24): embedded GLB IDs verified; no source timing. Approved `UNVERIFIED` `lockup-fallback` clocks: loop 30, release 38 (end code 1, end turns +9 / −167 in the CSV convention)|
|Back moves and counters|All 103 placed back-grapple clips carry `raw` 16/0. The eight back-counter receivers (84/85, 14752–14774) have fitted `hypothesis` placements, yaw 0, 0.49–0.63 m behind the defender; giant 159–162 (17159–17165) remain unplaced|
|Recovery clips|Lying poses 12877–12900 and get-ups/stuns 12153, 12157, 12158, 12558/12559, 12562/12563 use engine-CSV timing. Lying poses 25–28 (12202, 12227, 12520, 12521) and sitting get-ups 12220/12245 are embedded-GLB-verified with approved `UNVERIFIED` `recovery-fallback` clocks (baked half-frames; 12220 end turn +110° in CSV convention). All 37 are preloaded|
|End turns|Research CSV end turns are negated once by `engineYaw` (approved 2026-11-23, decision log §27); stand-in values are stated in the CSV convention. A turn equals the clip's final facing; hold/pin loops continue their move's frame, so the handoff and loop wraps apply none and the release applies the loop's (§36)|
|12168|Embedded GLB IDs verified (`going-down-on-one-knee-12168`); uses `nm-engine-animations.csv` timing (10 updates → 48; earlier versions of this table said 15). Kneel taunt and, since 2026-11-24, the 70 setup (standing → the bent ground-grapple pose)|
|12358–12373|Rollover pairs (2026-11-24): embedded GLB IDs verified; no source timing. Approved `UNVERIFIED` `mat-fallback` clocks: baked lengths 32/24, actor end code 1, opponent 20 (rolled face up) or 21 (face down) with a 180° end turn|
|12326–12357|Drag (2026-11-25): found by motion in `unidentified/`; the entry, loop and let-go pairs (24 files) moved to `shared/ground/dragging/`, embedded GLB IDs verified; no source timing. Approved `UNVERIFIED` `mat-fallback` clocks: 22 / 26 per cycle / 10; let-go actor code 1, receivers 20 (face up) or 21 (face down). The short variants (+6/+7 per approach) stay in the pool, unused|
|Pick-up chains|2026-11-25: long steps 1–5 (12174–12201, 12223–12226, 12248–12255) and short-form steps 1–3 (12206–12217, 12231–12242) of four approaches, 64 embedded-GLB-verified identities; no source timing. Approved `UNVERIFIED` `mat-fallback` clocks (baked lengths) with the next state's end code (1, 3 → 51, 44/45) and fitted end turns. 11951/11952 are unpaired and unused|
|Ground placements|All 71 roster ground-move receivers carry their category placement and all 49 continuation receiver files their derived placement (`hypothesis`): the preview's 26 + 12 from the review, the other 45 + 37 from the roster spot check (§§35–36; 51 moves continue, two loop files serve two moves each). Pin-cover placements are recorded in `src/data/combat/ground.ts`, unwired; pick-up is wired since §38|
|11858/11859, 11879–11882|Embedded GLB IDs verified for grapple defense/counter clips; `11859`/`11882` lack static placement; `11878` plays provisionally for `107` (`UNVERIFIED`)|
|20 master-used receiver identity gaps|14793, 14903, 15014, 15019, 15076, 15096, 15099, 15102, 15114, 15127, 15247, 15257, 15286, 15292, 15295, 15311, 15334, 15338, 16871, 17524; **17524 also lacks timing**|
|Shared source coverage|78 of the 393 engine CSV rows still need reconciliation; the catalog has 828 shared clips, beyond that CSV's coverage|
|Counter placements|20/20 preview receiver files placed (60 assignments): 8 likely, 12 hypothesis, plus derived hold 15023; no recovered raw values. User-approved 15021 overlap compromise is in the catalog; its real-clip handoff is validated headlessly and through real input in development Chromium, and the derived hold's overlap is an accepted known limitation|

Do not edit the temporary reference roster/CSVs. The approved adapter lookups
and repairs are explicit data, not runtime name guesses. Availability is keyed
by numeric slot; original packed capability positions are unknown. No-animation
masters 13090/13091 stay assigned in the data but unavailable to attacks.
Remaining conflicts include the runtime end-flag meaning and incomplete engine
damage/chance tables. Pin/submission termination, submission health and rope
break were settled on 2026-11-24 (decision log §28). The dazed 500/200/300 row and type-7 quick-recovery
probability are approved provisional decisions, not outstanding policy choices.
The mat core's negative escape/kick-out expiry, written submission formula
(computed once at hold entry) and ring-rope contact check are now approved
rules, not provisional implementation choices.

## Current work and delegation

This section preserves the completed package history. For active work, use
[the queue](IMPLEMENTATION-PLAN.md#the-queue); its steps supersede older
next-step suggestions below.

The user approved the reviewed 15021 compromise and derived 15023 placement
on **2026-10-26**; the catalog, `placements.json`, review and test changes are
committed (`d3ddbbf5`). On **2026-10-27** the approved counter slice passed
its headless gate (plan package A;
[decision log §22](combat/IMPLEMENTATION-DECISIONS.md#22-counter-handoff-validation--2026-10-27)).
No engine source changed.

The handoff jump is **authored in the source clips**; it is not a placement
or engine error. Decoding the four GLBs shows:

- **Receiver:** at the derived P2, 15023's root continues 15021's final root
  horizontally to 0.00 cm. The 2.94 cm maximum is a 2-unit authored drop plus
  pose differences up to 3.05 cm.
- **Actor:** the body is not re-placed. The 7.17 cm maximum is a
  `(2, −1, −3)`-unit root offset under MOVEMENT §5.3's pelvis-into-base rule
  (part 2's raw frame 0 sits `(−30, −1, 0)` from part 1's last frame, while
  the pelvis travels `(32, 0, −3)`), plus an authored pose change of up to
  5.44 cm.
- **Not timing or root motion:** CSV length 35 completes on the last of 34
  baked half-frames; no other part-2 frame matches better, and playing the
  hold with root motion gives the same frame-0 pose. Each jump is smaller than
  that member's final in-clip step (10.25 / 6.28 cm).

With the user's choice, `strikeClips.test.ts` now asserts that every joint
moves by exactly the authored difference plus its body's re-placement, the
actor body stays put and the receiver root lands within 0.1 cm horizontally,
at yaws 0/90/180/275. Moving P2 by 1 cm or starting the hold one frame late
makes all four cases fail. The application script reproduces the catalog
unchanged.

The same day's Blender check
([decision log §23](combat/IMPLEMENTATION-DECISIONS.md#23-blender-handoff-check--2026-10-27))
built both parts in the engine's world frame. 15021 at P1 reproduces the second
pass (up to 36 core face pairs). The looping 15023 hold at P2 overlaps core on
all 30 updates (actor upper body/pelvis into target upper body) and never
shows the arm grip. A clean, gripping hold needs P2 moved 18–23 cm, which would
pop the receiver at the handoff. The user kept the approved placement and
accepted the hold overlap as a known limitation. Evidence and sheets are in the
[placement review](animations/strike-counter-placement-review.md#blender-handoff-check--2026-10-27).

On **2026-11-04** the separate package-F development-browser target passed
the A-related browser/runtime slice
([decision log §24](combat/IMPLEMENTATION-DECISIONS.md#24-combat-browser-gate--2026-11-04)).
Real virtual-pad input reaches both the 180 parry/Austin Punch link and the
15020/15021 → 15022/15023 handoff; WebGL startup, assets, transforms and
one-time effects pass with no page/console errors, HTTP error responses or
failed requests. A weak grab also stops
strictly at `Missing grab contact`. Package F remains open for ordinary
grapple, break-off and recovery flows after B–E; the current renderer proves
debug-skeleton placement, not skinned-mesh alignment.

Claude's package-C draft provides the ordinary-grapple resource audit,
explicit gap classification, 238-file initial-roster inventory, placement
preflight and its tests. It remains audit-only: production has no caller, and
one selected move must not eagerly load the whole inventory. It passed its
integration review on 2026-11-24 (decision log §29): ending parity is tested
against the runtime resolver, and only a typed missing continuation counts as
a gap.
Package B's source-backed contact/setup/release packet remains the hard blocker
before D enables an ordinary grapple. See the
[implementation plan](IMPLEMENTATION-PLAN.md) for the current assignments.

On **2026-11-23** package B delivered its evidence: the
[grapple source packet](animations/grapple-source-packet.md)
([decision log §25](combat/IMPLEMENTATION-DECISIONS.md#25-grapple-source-packet--2026-11-23)).
The 241 source-placed moves that start in the lock-up pose put the lock-up at
`[0, 0, 0.63]` m / 180°. 11905/11906 loop seamlessly every 30 updates, and
11907/11908 is the only start-in-lock-up, end-apart release pair. Contact and
six-update positioning have measured bands but no source policy. The user
approved all four recommended stand-ins the same day (placement, loop/release,
positioning, contact band; see the decision log). Package D then wired the
first ordinary grapple slice with them
([decision log §26](combat/IMPLEMENTATION-DECISIONS.md#26-first-ordinary-grapple-slice--2026-11-23)).
Real input now goes grab → front lock-up → positioning → pick → move, or
→ R/timer release, in headless real-clip tests and the combat Chromium gate.

Package E followed the same day: the
[recovery source packet](animations/recovery-source-packet.md) and its
integration ([decision log §27](combat/IMPLEMENTATION-DECISIONS.md#27-recovery-integration--2026-11-23)).
The user approved every recommended stand-in: lying poses by entry end code,
the posture-selected get-up plus 12157 as two phases of 79, the dazed and
doubled-over pairs (stun timer decides), always 79 / force-15 off / no-op
type-7 success, and the existing taunting/running blocker queries. Measuring
the get-up handoffs also exposed a system-wide sign error: CSV end turns
rotate opposite to the GLBs and engine yaw (12154: 148.8 cm jump as applied,
12.6 cm negated). The user approved negating every end turn once in
`src/data/combat/animations.ts`; state 2's provisional files swapped
accordingly. A real-input sandbox round now runs grab → move → stun or lying →
get-up → control, repeatably and deterministically.

On **2026-11-24** the milestone-8 rule review and C's integration review
were done ([decision log §28](combat/IMPLEMENTATION-DECISIONS.md#28-milestone-8-rule-review--2026-11-24),
[§29](combat/IMPLEMENTATION-DECISIONS.md#29-package-c-integration-review--2026-11-24)).
The user approved all four recommended mat rules; only the ground-target
rule changed code. C's catch-all error handling was narrowed to a typed
`MissingContinuationError`.

The **back-grapple slice** followed the same day
([packet](animations/back-grapple-source-packet.md),
[decision log §30](combat/IMPLEMENTATION-DECISIONS.md#30-back-grapple-slice--2026-11-24)).
All 103 placed back moves carry the recovered 16/0; the back-hold loop
11909/11910 needs 0.47 m / 0° because the lock-up clips are exported from a
different origin. The user approved all seven recommended choices, including
the owner's moveset and 95/96 for chained back grapples. Measuring the links
showed an engine-wide limitation: reversal clips are exported 15–35 cm from
their origins, so the approved t9 swaps already pop 22–36 cm and the new links
20–70 cm. Next in order: G's mat selector packets (ground setup/drag,
rollover, pin cover, release, crawl), a choice between renderer blending and
an engine-wide continuity rule for those handoff pops, and the turnbuckle and
apron hold packets.

G's first [mat source packet](animations/mat-source-packet.md) followed
([decision log §31](combat/IMPLEMENTATION-DECISIONS.md#31-mat-source-packet-and-release-slice--2026-11-24)).
Ground moves start with the actor bent over and the receiver in his lying
pose at his own root, but the catalog's 0/0 placement is only an assumption:
in Blender the Choke Hold chokes the feet at 0/0 and the neck at 180°, and
most moves fit neither. The user chose a mesh placement review before
enabling ground grapples. The shared rollover and pin-cover clips are
identified but unplaced. No release clips exist, so the user approved an
immediate release (posture read from the pose, since 133 of 138 hold loops
end on code 0), a 4-unit rope crawl and a preview-only referee count; all
three are integrated and tested with real clips.

The [ground placement review](animations/ground-placement-review.md) followed
([decision log §32](combat/IMPLEMENTATION-DECISIONS.md#32-ground-placement-review--2026-11-24)).
70 picks the move after the pair is placed, so placements can only depend on
the end (head or feet) and the posture. One placement per category fits every
reviewed move and that category's reversal: the attacker starts 0.3–0.8 m
outside the end he is at, facing along the body (face up, head: 1.0 m / 0°;
face down, head: 1.3 m / 180°; face up, feet: 1.5 m / 180°; face down, feet:
1.4 m / 0°; sitting and kneeling in the packet). It also found that hold and
pin loops are mostly authored to continue part 1 in its clip frame while the
engine re-bases the attacker first, and that 12168 goes from standing to the
bent ground-grapple pose. The rollover, pin-cover and pick-up review followed
(rollover approach 3 from the feet spot, 1/2/4 from the head spot; cover and
pick-up placements). The user approved all seven recommendations the same day.

The slice was then integrated
([decision log §33](combat/IMPLEMENTATION-DECISIONS.md#33-ground-grapple-and-rollover-integration--2026-11-24)).
A near a downed opponent plays 12168 while the attacker slides to the
category start spot, then the move; C-Left takes the same setup into the
rollover. The continuation rule was implemented as "re-anchor the attacker,
place the receiver by the continuation's placement": identical to re-anchoring
both unless the receiver was displaced, which the combat browser gate showed
(a 48 cm rope push near a corner would otherwise have misaligned the 15023
hold). The gate's expected 15022/15023 transforms changed by Austin's 3.6 cm
root-offset correction. 12168's timing is 10 updates (its CSV row), not 15.

The combat browser gate then gained a second spec,
`tests/browser-combat/ground-grapple.spec.ts`
([decision log §34](combat/IMPLEMENTATION-DECISIONS.md#34-ground-grapple-browser-gate--2026-11-24)).
Nothing holds Austin down artificially: after Austin walks to mid-ring, Rock's
weak grab, then B + D-pad Down (Shoulder Breaker), leaves him face up in reach
with a 14-update get-up clock. A then plays the 12168 setup, Rock's Armbar 02
from the face-up head spot, its 72/73 loop with one 31-update wrench and the
immediate release on Austin's escape. C-Left plays the same setup, then the
rollover from the head, and Austin's face-down get-up back to standing. Austin's
root never moves while paired. Staged where the existing helper walks Rock,
the same moves reach the +x rope: the wall push-out moves the lying receiver
6.6 units at the move start, and the hold breaks on rope contact on its third
update. That is the open push-out question, so the gate stages mid-ring. The
shared driver moved to `tests/browser-combat/sandbox.ts`; the first spec's
assertions are unchanged. No engine, data or UI source changed.

The **roster spot check** followed
([review section](animations/ground-placement-review.md#roster-spot-check),
[decision log §35](combat/IMPLEMENTATION-DECISIONS.md#35-roster-ground-placement-spot-check--2026-11-24)).
The 64 movesets reach 71 ground records; the 26 reviewed ones include all eight
shared reversals, leaving 45 move receivers. All 45 start in exactly their
category's reviewed lying pose. A capsule screen (calibrated against the mesh
review) and mesh sheets for 24 of them show every sampled move working its end;
adding them shifts no category's optimum beyond the review's ±0.2 m. The
Goku-Raku Stretch overlaps during its lift at 1.0 m, and 70 cannot know the
move, so it keeps the category placement. The 45 receivers and 36 continuation
receivers took their placements. One continuation was held back: Ultimate
Punching's loop is authored without the −146.6° turn the engine applied at its
handoff and at every wrap. No engine or UI source changed in that step.

The user then approved the recommended **end-turn rule**
([review section](animations/ground-placement-review.md#end-turns-on-continued-moves),
[decision log §36](combat/IMPLEMENTATION-DECISIONS.md#36-end-turns-on-continued-moves--2026-11-24)).
An end turn equals the clip's final facing (checked on 299 stance-ending clips)
and re-aligns the base for a next clip authored facing forward. In all six
roster continued moves with a real turn, the loop continues part 1 and closes
its seam unturned (0.3–4.6 cm; 17–67 cm turned), and applying the loop's turn at
the release cuts the facing change into stance (Ultimate Punching 149° → 31°).
So a part 1 that hands off to its hold or pin loop no longer turns
(`continuesInLoop` in `pairedMoves.ts`), loops no longer turn on a wrap, and
the immediate release applies each loop's turn once (`Mat.applyLoopEndTurns`).
Links, strikes and other new moves are unchanged. Ultimate Punching's
continuation then took its derived placement. A real-input test drives Austin's
Knee Strikes 01 (front slot 45, −270.7°) through all three points.

The **drag and the paired push-out** followed on 2026-11-25
([drag source packet](animations/drag-source-packet.md),
[decision log §37](combat/IMPLEMENTATION-DECISIONS.md#37-ground-drag-and-paired-push-out--2026-11-25)).
The mat packet had searched only the catalog. A motion scan of the 1,835
unidentified GLBs found three receivers that stay lying while they travel
62–63 cm per seamless cycle, and their block 12326–12357 holds four drag
approaches (face up / down × head / feet: entry, loop, let-go, short variant).
Each loop grips one limb rigidly, and the mesh check put three approaches
exactly at the 70 spots; face up at the head needs 1.3 m. The user approved
all four recommendations: the clips and selection, the placements (the
attacker walks to 1.3 m over that entry), the flow (release at the end of a
cycle, a wall look-ahead, no steering, then 48/49), and pushing an engaged
pair out of walls as a unit. In integration the look-ahead also covers the
let-go that would follow a cycle, and the release keeps both pelvises in
place (feet-end let-gos are authored a cycle from their origin). The browser
gate drives a real-input drag; its counter spec's 15022/15023 handoff now sits
48.7 cm further from the corner, both members pushed together.

**Pick-up** followed the same day
([pick-up source packet](animations/pick-up-source-packet.md),
[decision log §38](combat/IMPLEMENTATION-DECISIONS.md#38-pick-up-5657--2026-11-25)).
The review's "steps 4–5 do not continue" was a branching tree: step 1, then
step 2 or 5; after step 2, step 3 or 4, every join in one frame. Face up,
step 4 is the opponent hitting back (the attacker ends doubled over); face down
it ends in the back-hold poses; step 5 leaves him sitting or kneeling, the
poses the short form picks up from. The user approved all four
recommendations (entry and approach; R held for the full pick-up; the type-11
roll at health ≤ 128 on banded values; the face-down counter into the back
hold), integrated in the new `pickUp.ts`. The face-down short form needed a
mesh-fitted placement. The browser gate drives a real-input pick-up.

## Validation and session notes

**DEV-04, 2026-11-27 (§45)** delivered the [skin-binding packet](animations/skin-binding-packet.md)
with Claude Opus 5.5 and Blender 5.0.1 over MCP. No `src/`, data or asset file
changed, so no unit or browser baseline was claimed. `verify_binding.mjs` ran
the real simulation modules through Vite SSR: model joints matched
`Body.joints` within 2.1×10⁻⁵ units over 203,652 updates (477 clips, six
headings, root motion on and off). Austin's skinned mesh matched each clip's
embedded mesh within 0.0006 mm. Blender's import put 608 posed joints within
0.007 mm. The committed Blender script reproduced the contact sheets over MCP,
and its temporary scene was removed. Besides the packet's own `results.json`
and screenshots, the scripts write only scratch output to a directory you name.

**CHAR-01, 2026-11-27 (§44)** rebuilt `aki_man.glb` on Austin's rig with the
new `tools/rebuild-character-on-austin-rig.mjs`. The tool's own checks passed:
rig byte identity, bind error 0.00015 mm, and pose error 0.00033 mm over 5,077
keyframe poses. A second run gave the same bytes. Ten focused files passed **114
tests**. `npx vitest run --maxWorkers=2` passed **541 tests in 42 files**, and
`npm run typecheck` and a temporary-output Vite build passed. `npm run
test:browser:combat` (Chromium 1254 via `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`)
passed all **7** tests, with the sandbox loading the legacy hit-bounds file.
The Blender contact sheet is in the [evidence](characters/aki-man-rebuild.md).
The tracked Vitest cache was restored.

**BASE-01, 2026-11-27 (§42)** restored the green baseline. All **539 unit
tests in 42 files** passed with `npx vitest run --maxWorkers=2`. Typecheck and a
temporary-output Vite build passed, with the existing chunk-size warning.
All **13 production Chromium tests** passed, including saving a RAW is WAR
copy, reloading it, downloading a `.vpg` backup and restoring it in a clean
browser. The tracked Vitest cache was restored and generated entries cleared.

**Ordered queue and baseline rerun, 2026-11-25 (§41):** the implementation
plan became one ordered queue with session-start steps and model
recommendations (Blender steps recommend Claude or Gemini). `npx vitest run
--maxWorkers=2` at `d6cdd0a2`, with only documentation changed, ran **538
tests in 42 files: 524 passed**. The same 14 failures remain, now committed on
`main`: 13 save/backup tests reject `ringTextures.turnbuckleBoltCoverColor`
(`src/data/save/validation.ts:87`) and one data test finds `move-slots.json`
without its required `source`. The tracked Vitest cache was restored afterwards.
`aki_man.glb`'s hit sizes measured exactly 2× Austin's (pelvis 91.5 vs. 45.6).
No game, data or asset files changed.

**Roadmap documentation, 2026-11-25 (§40):** the implementation plan, this
handoff, README and decision log now cross-reference the smaller steps and
the requested controller/dev-tool/CPU milestones. No game, data or asset code
changed. Documentation links and requirement coverage were checked; the dated
implementation test baseline below was not rerun for this documentation pass.

**Combat browser gate, 2026-11-25 (§39):** `npm run test:browser:combat`
passes seven tests in three specs, the new `holds.spec.ts` adding the back hold
and release, a submission crawl into a rope break and the referee's three
counts. Only `CombatSandbox.vue` (the hold readout and debug control), the
browser driver and the new spec changed; typecheck passed and the unit baseline
below stands.

**Previous baseline, 2026-11-25 (pick-up)**, after decision log §38. Engine:
new `pickUp.ts`, selectors in `matSelection.ts`, the type-11 chance in
`reversalRules.ts`, R's press in `strikeInput.ts`; data: 64 pick-up
identities, clocks and `pickUpConfig`; tests: new `pickUp.test.ts` (15
cases) and updated identity counts. `npx vitest run --maxWorkers=2` ran **538
tests in 42 files: 524 passed**, with the same 14 unrelated failures. `npm run
typecheck` passed. `npm run test:browser:combat` (Chromium 1254 via
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`) passed all four tests, including the new
real-input pick-up. Generated Vitest caches were removed; tracked `dist/` was
not written.

**Previous baseline, 2026-11-25 (drag and paired push-out)**, after decision
log §37. Engine: `mat.ts` (the drag) and `locomotion.ts` (paired push-out);
data: the drag files' catalog and file-map entries, clocks and approaches;
tests: one new `mat.test.ts` case, six `groundSelection.test.ts` cases, one
`locomotion.test.ts` case and the updated identity counts. `npx vitest run
--maxWorkers=2` ran **523 tests in 41 files: 509 passed**, with the same 14
unrelated failures. `npm run typecheck` passed. `npm run test:browser:combat`
(Chromium 1254 via `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`) passed all three
tests: the new real-input drag and the counter spec's handoff transforms
moved 48.7 cm by the paired push-out. No build was needed. Generated Vitest
caches were removed; tracked `dist/` was not written.

**Previous baseline, 2026-11-24 (end turns on continued moves)**, after the
end-turn rule (decision log §36) on top of the roster spot check below. Engine:
`pairedMoves.ts` and `mat.ts`; data: Ultimate Punching's continuation
placement; tests: two new `frontLockup.test.ts` cases and the roster
continuation case. `npx vitest run --maxWorkers=2` ran **515 tests in 41 files:
501 passed**, with the same 14 unrelated failures. `npm run typecheck` passed.
`npm run test:browser:combat` (Chromium 1254 via
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`) passed both specs unchanged (31 s and
24 s). No build was needed. Generated Vitest caches were removed; tracked
`dist/` was not written.

**Previous baseline, 2026-11-24 (roster spot check)**, after the roster-wide
ground placements (decision log §35). Only catalog data (81 `moves/ground`
receiver placements), `groundSelection.test.ts` (two new cases) and the review's
scripts changed. `npx vitest run --maxWorkers=2` ran **513 tests in 41 files:
499 passed**, with the same 14 unrelated failures; the two new cases fail on the
previous catalog. `npm run typecheck` passed. The combat Chromium gate was not
rerun: none of the 81 changed files is loaded by the preview roster (checked
against the review inventory). No build was needed. Generated Vitest caches were
removed. The Blender session used Blender 5.0.1 with MCP add-on 1.8 (protocol 15;
the server expects 16, the update was not applied).

**Previous baseline, 2026-11-24 (ground grapple browser gate)**, after the
combat Chromium gate's second spec (decision log §34). No engine, data, UI or
unit-test file changed. `npm run test:browser:combat` (Chromium 1254 via
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`) passed both specs twice: the new
`ground-grapple.spec.ts` (about 32 s) and the unchanged-assertion
`strike-counter.spec.ts` (about 24 s). `npm run typecheck` passed. `npx vitest
run --maxWorkers=2` ran **511 tests in 41 files: 497 passed**, with the same 14
unrelated failures. No build was needed (no application source changed).
Generated Vitest caches were removed afterwards.

**Previous baseline, 2026-11-24 (ground grapple and rollover slice)**, after
the ground placement review's integration on top of the mat release slice.
`npx vitest run --maxWorkers=2` ran **511 tests in 41 files: 497 passed**, with
the same 14 unrelated failures. All 34 combat files passed, including the new
`groundSelection.test.ts` (9 cases), the reworked C-Left rollover and new drag
case in `mat.test.ts`, and the updated 15022/15023 handoff in
`strikeClips.test.ts`. `npm run typecheck`, a scratch-directory build and `npm
run test:browser:combat` (Chromium 1254, with the updated handoff transforms)
passed; the gate does not drive a ground grapple. The review's packet scripts
ran with Vitest's root and caches in a temporary directory, and generated caches
were removed. Its Blender session used Blender 5.0.1 with MCP add-on 1.8, which
reports protocol 15 while the server expects 16 (the add-on update was not
applied).

**Previous baseline, 2026-11-24 (mat release slice)**, after the mat packet's
release/crawl/referee stand-ins on top of the back slice below. `npx vitest
run --maxWorkers=2` ran **501 tests in 40 files: 487 passed**, with the same
14 unrelated failures. All 33 combat files passed, including the new
`matSelection.test.ts` (9 cases). `npm run typecheck`, a scratch-directory
build and `npm run test:browser:combat` (Chromium 1254) passed; the browser
gate does not drive a hold. Generated caches were removed.

**Previous baseline, 2026-11-24 (back slice)**, after the back-grapple slice
on top of the M8/C changes below. `npx vitest run --maxWorkers=2` ran **492
tests in 39 files: 478 passed**, with the same 14 unrelated failures. All 32
combat files passed, including the new `backLockup.test.ts` (10 cases).
`npm run typecheck`, a scratch-directory build and `npm run
test:browser:combat` (Chromium 1254) passed; the browser gate still covers
the front slice only. Generated caches were removed.

**Previous baseline, 2026-11-24 (M8/C)**, at `95b3ae3b` plus the package-B/D/E
changes and this session's M8 rule and C review changes. `npx vitest run
--maxWorkers=2` ran **482 tests in 38 files: 468 passed**; the same 14
failures (the `move-slots.json` schema case and 13 save tests rejecting
`ringTextures.turnbuckleBoltCoverColor`) come from the user's uncommitted
arena/data edits. All 31 combat test files passed, including three new
`mat.test.ts` cases, the new ending-parity case in `grappleResources.test.ts`
and the new `grappleResourceErrors.test.ts` (three cases). `npm run
typecheck`, a scratch-directory `npx vite build` (known chunk warning) and
`npm run test:browser:combat` (Chromium 1254 via
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`) passed. Generated Vitest cache changes
were removed afterwards. The 13 production persistence/arena Chromium tests
were not rerun.

**Previous baseline, 2026-11-23 (E)**, at `95b3ae3b` plus the package-B/D/E
changes. `npx vitest run --maxWorkers=2` ran **475 tests in 37 files: 461
passed**; the same 14 failures listed below come from the user's uncommitted
arena/data edits. All combat tests passed, including 14 new
`recoverySelection.test.ts` cases, three new `recovery.test.ts` cases and the
end-turn sign test in `animations.test.ts`. `npm run typecheck`, a
scratch-directory `npx vite build` (known chunk warning) and `npm run
test:browser:combat` (Chromium 1254 via `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`)
passed. Generated Vitest cache changes were removed afterwards. The 13
production persistence/arena Chromium tests were not rerun.

**Previous baseline, 2026-11-23 (B/D)**, at `95b3ae3b` plus the package-B/D changes.
The user's uncommitted arena/data edits were also present (`move-slots.json`,
`textureSlots.ts`, `ringConfig.ts`, `ArenaLoader.ts`, `COMBAT.md`,
`MOVE-SYSTEM.md`, new ring/stage GLBs). `npx vitest run --maxWorkers=2` ran
**457 tests in 36 files: 443 passed**. All 14 failures come from those edits:
the `move-slots.json` schema case (its `source` block was removed) and 13 save
tests rejecting `ringTextures.turnbuckleBoltCoverColor` (the bolt-cover texture
slot was removed). All combat tests passed, including 19 new
`frontLockup.test.ts` cases. `npm run typecheck` passed. `npx vite build
--outDir <scratch dir> --emptyOutDir` passed with the known chunk warning. `npm
run test:browser:combat` passed. Chromium revision 1248 was no longer
installed, so the run used revision 1254 via
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=~/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome`.
Generated `node_modules/.vite/vitest` and `node_modules/.vitest-cache` changes
were removed after each run. The 13 production persistence/arena Chromium
tests were not rerun.

**Historical baseline, 2026-11-04**, at `04765075` plus the then package-C/F
integration diff (unrelated pre-existing dirty files excluded): the Node
22.12.0 full run passed **438 tests in 35
files**; `npm run typecheck` passed; and Vite 8.3.4 built into
`/tmp/vpg-combat-integration-build`, leaving tracked `dist/` unchanged. The
hardened headless development Chromium test passed with Playwright 1.64.1 and
Chromium revision 1248. It always starts a fresh strict-port server and
validates renderer startup/WebGL2, real input, exact parry/counter/hold
transforms, one-time effects, strict missing-grab reporting, five screenshots,
and absence of page/console errors, HTTP error responses and failed requests.
Its browser artifacts and Vite cache use per-process operating-system temporary
paths. Generated Vitest cache residue was removed from the worktree after the
full run. The 13 production persistence/arena Chromium tests were not rerun.

**Historical baseline, 2026-10-27**, at `d3ddbbf5` plus the package-A test change:
`npm test -- --maxWorkers=2` passed **431 tests in 34 files**; `npm run
typecheck` passed; `npx vite build --outDir <temporary dir> --emptyOutDir`
passed, with the same 5.53 MB Babylon core chunk warning. The default worker
count can be OOM-killed on this machine; use `--maxWorkers=2`. The Chromium
suites were not rerun: their persistence/arena paths did not change, and they
do not cover combat. The 2026-10-26 runs below remain the browser baseline.

Runtime validation was rerun on **2026-10-26** for persistence S3, after S1–S2
and the earlier mat-test fix ([decision log §19](combat/IMPLEMENTATION-DECISIONS.md#19-mat-test-baseline-repair--2026-10-26)).
Combat source/data are unchanged by the save implementation; the arena renderer
gained only a texture-URL resolver. The later counter-placement second pass
([decision log §20](combat/IMPLEMENTATION-DECISIONS.md#20-counter-placement-second-pass--2026-10-26))
changed catalog data and tests only, with no engine source change.

- `npm test`: **427 passed across 34 files** on 2026-10-26: the original 367
  combat tests, 29 S1–S2 save tests, 29 S3 image tests (headers, import
  processing, library rules, sharing/deletion, quota, database upgrade, image
  backups) and 2 real-clip counter-placement cases from the second pass. The
  2026-10-27 count of 431 replaces the single 15021 rejection case with four
  approved-handoff headings plus a strict missing-placement rejection.
- Typecheck and production build: passed (`vue-tsc --noEmit`, then
  `vite build` into a temporary `--outDir` so the committed `dist/` stays
  unchanged; see the Git note below). No build optimization was attempted; the
  Babylon core chunk is about 5.53 MB before gzip, above the configured
  4000 kB warning threshold.
- Production Chromium checks: **13 passed**. The 9 S1–S2 checks cover real
  IndexedDB, tab ownership, temporary export, aborted writes, draft recovery,
  corrupt/cancelled import, restore rollback, mapped menu navigation and Exit.
  Image checks render an imported texture in WebGL after reload and after a
  clean-profile restore without the source file; verify orientation, metadata
  removal, downscaling, duplicates, invalid files and deletion rules; upgrade a
  real version 1 database; and measure a 64-image, 61 MiB backup (peak
  Chromium memory over two runs: export about +305 MiB, staged restore
  +190–197 MiB, commit +5–116 MiB).
- The installed `@playwright/test` 1.64.1 expects Chromium revision 1248, which
  was not in `~/.cache/ms-playwright`. These runs used the installed revision
  1234 through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=~/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`;
  `npx playwright install chromium` would fetch the expected one.
- Sandbox SSR smoke and the 50-leaf preview registry check passed in the prior
  combat source review. Save implementation did not change the combat modules.
- Markdown links/anchors, fences and trailing whitespace are checked. Design
  equations and dated decision-log checkpoints §§5–24 are preserved; §24 is
  the 2026-11-04 combat-browser checkpoint.
- Other browser engines and skinned-mesh alignment remain unverified. The
  package-F target establishes combat input and WebGL debug-skeleton playback;
  arena/menu persistence checks do not establish those properties.

**Test-harness note:** a fresh wrestler (Health 255, Spirit 50, no damage)
entering 49 gets `B4 = 180 − 152.5 − 80 < 0`, so the get-up timer is **0** and
it moves to 79 on its first update. Tests that need a target to stay in 49
must hold it down explicitly, for example `timers.extendGetUp(target, n)`
right after `setState(target, 49)`. Without that, a test runs against a
wrestler who is already getting up.

Focused checks for implementation work:

```sh
npx vitest run tests/save
npx vitest run tests/save/images.test.ts tests/save/imageBackups.test.ts
npm run test:browser
npm run test:browser:combat
npx vitest run tests/combat/mat.test.ts tests/combat/counterEndings.test.ts
npx vitest run tests/combat/grappleRules.test.ts tests/combat/grapples.test.ts
npx vitest run tests/combat/frontLockup.test.ts tests/combat/strikeClips.test.ts
npx vitest run tests/combat/animations.test.ts tests/combat/strikeClips.test.ts
npx vitest run tests/combat/recovery.test.ts tests/combat/timers.test.ts
npx vitest run tests/combat/recoverySelection.test.ts tests/combat/animations.test.ts
npx vitest run tests/combat/matSelection.test.ts tests/combat/mat.test.ts
npx vitest run tests/combat/groundSelection.test.ts tests/combat/mat.test.ts
npx playwright test --config playwright.combat.config.ts tests/browser-combat/ground-grapple.spec.ts
npx playwright test --config playwright.combat.config.ts tests/browser-combat/holds.spec.ts
npx vitest run tests/combat/groundSelection.test.ts -t "roster-wide"
npx vitest run tests/combat/frontLockup.test.ts -t "end turns"
npx vitest run tests/combat/groundSelection.test.ts -t "drag"
npx vitest run tests/combat/pickUp.test.ts
node docs/animations/pick-up-source-packet/scripts/analyze.mjs
npx vitest run tests/combat/locomotion.test.ts -t "unit"
node docs/animations/drag-source-packet/scripts/analyze.mjs
node docs/animations/ground-placement-review/scripts/end_turns.mjs
npx vitest run --config docs/animations/ground-placement-review/scripts/roster.vitest.config.mjs
node docs/animations/ground-placement-review/scripts/roster_screen.mjs
npx vitest run --config docs/animations/mat-source-packet/scripts/packet.vitest.config.mjs
node docs/animations/mat-source-packet/scripts/analyze.mjs
node docs/animations/recovery-source-packet/scripts/analyze.mjs
npx vitest run tests/combat/counterEndings.test.ts tests/combat/strikeCounters.test.ts
```

The supplied videos live at `/home/chris/Videos/counters-1a.mp4` and
`/home/chris/Videos/counters-1b.mp4`, outside the repo. Both were available and
reviewed for the 2026-10-26 counter-placement second pass. Future sessions
must check availability.
Blender review artifacts and scripts are repo-local files under
`docs/animations/strike-counter-placement-review/`; no open Blender session is
assumed, and the review `.blend` reflects the first pass only (`placements.json`
is authoritative). The 2026-10-26 pass used Blender 5.0.1 with MCP addon 1.8
(protocol 14). The MCP server expects protocol 15 and suggests
`uvx mcp-for-blender install-addon`; that update was not applied, and the
review's calls worked on protocol 14.

**Blender connection (2026-11-27):** when a step needs Blender, Claude and
Gemini first try the Blender MCP server, which reaches the Blender add-on at
`localhost:9876`; Blender counts as not connected only if that fails
([connection steps](IMPLEMENTATION-PLAN.md#blender-connection)). On
2026-11-27 `get_addon_status` reported a failed handshake (add-on 1.8, server
expecting protocol 16) while `get_scene_info`, `execute_blender_code` and
`look` worked on that port, so test the connection with `get_scene_info`.

**Git:** the app root is a Git checkout (`main`, origin
`github.com/chaotix610/VirtualProGrappler-V2.0`). Work through the 15021/15023
approval and the delegation plan is committed (`d3ddbbf5`, 2026-10-26); check
`git status` and `git log` for later commits. The nested `VirtualProGrappler-V2/`
checkout mentioned in earlier notes is no longer present. The initial commit
also tracks `dist/` (about 6,150 files) and `node_modules/` (about 20,150);
`.gitignore` is currently empty (commit `0725ef11` removed its `node_modules`
entry, which had not untracked them anyway). So
`npm test` rewrites the tracked
`node_modules/.vite/vitest/<hash>/results.json`, the dev server can rewrite
`node_modules/.vite/deps/`, and `npm run build` / `npm run test:browser`
regenerate `dist/`. Restore those with `git checkout --` (and remove new
untracked `dist/` files) unless the change is intended, or check the build
with `npx vite build --outDir <temporary dir> --emptyOutDir`. Whether to
untrack them is a repository decision that has not been made.
