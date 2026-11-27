# Project handoff

Reviewed **2026-10-26** against the current source, catalogs and test suite;
integration status and the test baseline updated **2026-11-27**.
This is the current implementation and next-step guide. The combat specs define
intended behavior; a rule appearing in a spec does not mean it is implemented.
Historical test counts and checkpoints remain in the decision log and placement
review, with their dates. The last full baseline is **573 passing unit tests in
37 files** (2026-11-27): **Packages A, B, C, D, E, G and H (Increments 1 & 2)
are complete**, and the **Package F** development-Chromium target passes **16
real-input combat tests** covering both reviewed counters, front
lock-up/move/reversal, `11907/11908` break-off, miss, strict back-grab gap,
repeatable recovery/two-phase `79` get-up, rollover `54/55`, ground setup
`12168` + verified ground moves/submission escape, 4-approach manual pin
cover/kick-out/release, `C-Up` ring/apron/floor transits, apron `11745` 1D
track/walk, floor slide-in `11853`, running-`L` `11850 → 11851` duck-around,
Irish whip `11/12 → 3 → 4` rebounds/counters (`25/26`), turnbuckle climbs `10`
/ perch `12092` / top-rope & apron taunts (`233/234`) / dives (`256/271`),
tree of woe `62/63 → 52`, and ringside/apron grapple `156/157` (slot `154`).
See [current work](#current-work-and-delegation) and
[decision log §30](combat/IMPLEMENTATION-DECISIONS.md#30-package-h-increment-2-integration-and-full-a-h-plan-completion--2026-11-27).
The [persistence roadmap](#persistence-roadmap) now has **S1–S3 implemented**:
IndexedDB settings/user arenas, recovery drafts, local save management,
imported texture images, `.vpg` backup/restore and explicit Exit reminders.

## Read first

1. [Root README](../README.md): project layout, commands, menus and sandbox.
2. [HFSM blueprint](combat/HFSM-BLUEPRINT.md), especially §§2, 5–8 and **§10's
   build order**; then all five companion specs linked there.
3. [Settled decisions](combat/IMPLEMENTATION-DECISIONS.md#1-settled-decisions)
   and [open questions](combat/IMPLEMENTATION-DECISIONS.md#4-questions-still-open).
   §§5–24 of that log are dated implementation/review checkpoints.
4. [Resource layout](resource-layout.md), [animation guide](animations/README.md)
   and [counter placement review](animations/strike-counter-placement-review.md).
5. [Save-system plan](settings/save-file-plan.md): agreed storage/backup
   behavior, application tasks S1–S5 and feature release gates.
   The [storage contract](settings/save-storage.md) records the implemented v2
   database/workspace/backup details and v1 compatibility.
6. [Agent implementation plan](IMPLEMENTATION-PLAN.md): work packages,
   Sol/Blender-enabled Opus assignments, dependencies and evidence gates.

Use the agreed VPG rules in the specs/decision log over the unchanged No Mercy
input prose in reference data. Ask about behavior that has no source or approved
stand-in. Keep `// UNVERIFIED: <owning spec section>` on approved stand-ins.
The director and CPU specs have not been written; leave their interfaces in
place and do not implement them from research filenames alone.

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
|5 — Grappling/timers|80 → 81/82 → 85/86, numeric chooser, positioning/pick clocks, move endings, stun/get-up timers, front lock-up/break-off (`11905–11908`) and Package E recovery (`49` lying table, `50/51/52` stun chains, two-phase `79` get-up, `end_turn` sign fix) integrated and verified in Chromium|**Not complete:** back/apron/corner lock-ups, `108/109` grab counters, `153` roll entry and remaining positional variants stay explicit hooks|
|6 — Damage/Spirit|Health/max health/joints, damage log/formula, regeneration, bleeding/KO, Spirit/Special!, hurt locomotion/guard and ring taunts (27/28, kneel 12168, mock taunt)|Apron/top-rope/winner taunt triggers follow with 9/director; field-5 bleed Spirit bonus uses an approved UNVERIFIED stand-in|
|7 — Reversals|Lock-up rolls/probability (`type 1`/`8`), `nm-reversal-variants.csv` loader, `t9` front/turnbuckle swaps, back/apron counters (`84/85/162/148/152`), chained grapple links (`73–80`, `108–123`) with automatic giant rolls, standing `L` (`107 -> 108/109`), simultaneous-grab swap and running `R` (`6`, slot `208`); ground Spirit-only reversals now live in the mat module|Whips/carries (`M9`), paired `108/109` selector/placement, dazed-counter animations and unmapped running `L` evade remain explicit hooks|
|8 — Mat|Ground grapples `70/71` (`12168` setup + 4 Blender-verified Austin/Rock ground moves on-demand), 4-approach rollover `54/55` (`12358–12373`), 4-approach pinning `68/69` (`12256–12293` with `entry → hold → kick-out/release`), immediate submission release `72/73`, and approved M8 resolutions C1–C4 integrated and verified in Chromium|**Not complete:** `groundDrag`, `submissionCrawl`, director-owned `refereeCount`, and 142 unreviewed ground-grapple targets stay explicit hooks/gaps|
|9 — Ring positions|Increments 1 & 2 integrated and verified in Chromium: 6 `C-Up` ring/apron/floor transits (`110/111`, re-based via `AnimationPlayer.continueWith`, `UNVERIFIED` surface codes), inward-facing `11745` 1D apron track (`265`, `±178`) + floor walls, running slide-in (`155` → `11853`), running-`L` `11850 → 11851`, corners `23/24`, Irish whips `11/12 → 3 → 4` rebounds & first-rope/corner counters (`25/26`), turnbuckle climbs `10` / perch `12092` / climb-downs / dives / taunts (`233/234`), tree of woe `62/63 → 52`, and apron grapples `134/135` & `156/157` (slot `154`)|**Explicit remaining gaps:** apron grapple kinds `2/4/6` (and selectors for `3/5`), alternate whip clips and `11957`, states `58/59`, `60/61`, `89/90` and `112`, broader dive-hit reactions/auto-pins, whip floor crashes, skirt corner pieces/step heights, and apron corner continuation|
|10 — CPU|Virtual-pad writer interface only|Await the CPU specification; director implementation is also out of scope|

The preview runs milestone 6's live condition and Spirit/Special! models (health
**255**, max health **255**, five joints at **50.0**, Spirit **50**, movement
style **0**), updating hurt locomotion/guard, KO/bleeding and ring taunts.
The debug renderer shows 19-joint skeletons with AKI Man hit bounds. Its real
input/playback path now passes in automated headless Chromium/WebGL; skinned
character rendering, blending and mesh-alignment validation remain pending.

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
  Near a lying opponent, A first tries a ground grapple (`<100` units in the
  same area); C-Left requests a rollover. Both currently pause at their missing
  setup/playback selector. The ground chooser supports Special! moves/steals
  when supplied with setup data; this is not a playable sandbox flow yet.
  Run/focus/stop rules remain those in MOVEMENT. Running L reports `Missing
  running evade` until its numeric state/clip mapping is identified.
- Weak grabs pause at **frame 13**; strong grabs at **frame 20** (after the
  eight-sample strength decision), reporting `Missing grab contact`.
- Other expected stops identify missing counter placement, recovery input,
  lock-up setup/release, mat selectors/referee count, or positional gameplay.
  Available hold continuations play instead of stopping solely on entry to
  72/73/74/75. Reset restarts the probe.
  Fixture alignment/playback in tests is not a production fallback.

The strike preview registers these leaves, verified by constructing its registry:

```text
0, 1, 2, 3, 4, 5, 6, 7, 27, 28, 34, 35, 36, 37, 45, 46, 47, 48, 49, 50,
51, 52, 53, 54, 55, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79,
80, 81, 82, 85, 86, 100, 101, 105, 106, 107, 108, 109, 153
```

These **50 leaves** include the mat module's active handlers. Registration does
not imply a complete playable path: `StrikePreview` supplies `null` for
`refereeCount`, `pinPlayback`, `releasePlayback`, `submissionCrawl`,
`groundSetup`, `groundDrag` and `rollover`. Required inputs report a named gap
and pause the preview. Tests supply fixture plans; these are not recovered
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
|Grapples and chooser|`src/game/combat/{grapples,grappleRules}.ts`|
|Timers/recovery|`src/game/combat/{timerRules,countdown,combatTimers,recovery}.ts`|
|Damage, condition, Spirit and taunts|`src/game/combat/{damageRules,condition,spirit,taunts}.ts`|
|Reversals and running/grapple defenses|`src/game/combat/{reversalRules,reversals}.ts`, `src/data/combat/reversalVariants.ts`|
|Ground grapples, pins, submissions and rollover|`src/game/combat/{matRules,mat}.ts`, `tests/combat/mat.test.ts`; preview clip list in `src/data/combat/strikeClips.ts`|
|Reference loading/normalization|`src/data/combat/`; `referenceExpectations.ts` is a test oracle only|
|Preview composition and UI|`src/ui/combat/strikePreview.ts`, `src/ui/CombatSandbox.vue`|
|Babylon visualization|`src/renderer/CombatDebugScene.ts`|
|Arena persistence|`src/data/{arenas,arenaDraft,arenaStore}.ts`; Vite endpoint retained for explicit developer authoring only|
|Player saves and backups|`src/data/save/` types, schemas/validation, migrations, repository, coordinator, archive and runtime adapters; `src/ui/{SaveData,ExitSession}.vue`; [storage contract](settings/save-storage.md)|
|Imported texture images|`src/data/save/{images,imageCodec}.ts` (references, header checks, import processing, browser codec), `src/data/userImages.ts` (object URL leases), `src/renderer/{ArenaScene,ArenaLoader}.ts` texture resolver; editor slot import in `src/ui/ArenaEditor.vue`|

Keep engine code plain TypeScript, independent of Babylon, devices and CSVs.
Only `src/data/` imports the research inputs. States/slots stay numeric.
Each member runs CPU → input → state → regions in his own turn; pairs run actor
then receiver before solo players, anchored in the rotating order. Paired
playback uses the same `PairedMoves` instance across grapples/counters to retain
per-member tick guards; completion and linked-phase effects apply once.

## Next work, in order

Use the [delegation plan](IMPLEMENTATION-PLAN.md) for owners, parallel work and
acceptance criteria. Package A is closed. Review package C while package B
supplies the source contract required before enabling ordinary grapple behavior.

1. **Persistence S1–S3 is complete.** S4 (created wrestlers) waits for an
   approved Create-a-Wrestler schema/UI and S5 for playable modes and their
   result/director rules; do not add wrestler/progress rules before those
   features. Extend the existing repository, workspace schema (v2) and backup
   format (v2) explicitly when they land. Combat work continues independently
   in the existing source-review order below.
2. **Keep milestone 4's approved counter browser gate green.** The user
   accepted **15021** at `[-0.1, 0, 0.8]` m / 180°, including the recorded
   overlap, and derived **15023** at `[0.28, 0, -0.55]` m / 180°. Both
   placements are in the catalog as `hypothesis`; do not request the same
   decision again. Its headless real-clip gate passed on 2026-10-27, and the
   Blender check's hold overlap was accepted as a known limitation
   ([below](#current-work-and-delegation)). The real-input Chromium/WebGL gate
   passed on 2026-11-04 through 15020/15021 and its 15022/15023 handoff. Keep
   production missing-placement checks strict for other files. This approval
   is specific to the recorded compromise, not a general fallback; skinned
   mesh alignment is still outside the current debug renderer.
3. **Supply milestone 5's contact/setup/release data.** In `GrappleOptions`,
   `contacts` needs exact joint choices, radius/reach definitions and candidate
   order; `null` reports missing data and `[]` means a verified miss. `lockup`
   needs both numeric playbacks and a per-member six-update positioning plan;
   `release` needs both finishing playbacks. Base files **11905/11906** are
   verified identities only, with no gameplay timing/variant/placement rule.
   Do not promote fixture plans or catalog sample counts into source rules.
4. **Wire ordinary grapple resources once those selectors exist.** The current
   `loadStrikeClips` preload covers strikes, counters, ground slots **236–251**
   and **155–158**, their available hold/pin continuations, taunts, evade and
   shared clips including the two grab attempts, not every standing grapple
   slot. Extend the loading boundary for selected grapple playbacks/continuations
   and verify placement before enabling them in the sandbox. Keep 85/86's
   existing ending resolver and shared per-member guards.
5. **Supply recovery selections/context.** `RecoveryOptions` needs waiting/
   recovering/lying/get-up clips, the **79 versus 153** choice, lying-entry
   type-7 success and force-15 semantics, tree-of-woe strength, condition context
   and world blocker queries. Required hooks are already approved; preserve
   their explicit gaps until rules are supplied. Test real selector wiring,
   then run a browser/WebGL walkthrough of strikes, grabs and recovery.
6. **Finish milestone 8's integration and review its rule choices.**
   `MatOptions` needs production ground setup/drag and rollover plans, pin-cover
   playback (including empty continuation families), kick-out/escape/rope-break
   release plans, submission crawl and the director's referee count. Keep
   receiver placement strict. The core exposes pinfall/submission defeat events;
   it does not run a referee or complete a match. Review the current strictly
   below-zero escape/kick-out implementation and ring-rope-contact checks
   against the still-open cross-spec questions. Their presence in code/tests
   does not settle those decisions. Also ask whether a target in **79/153**
   (getting up or rolling away) still counts as "lying": `requestGroundGrapple`
   and `requestRollover` check `posture.lying`, not state 49. The rollover test
   currently succeeds against a target already in 79. Then validate real
   clip/selector wiring and a browser/WebGL walkthrough.
7. **Continue Blueprint §10's remaining milestones.** Milestones 6 (condition,
   Spirit, ring taunts) and 7 (lock-up reversals, `t9` swaps, grapple defense,
   running Roll/Cartwheel) are implemented; milestone 8 has a core with the
   gaps above. Milestone 9 is ring positions (including whips, carries and
   apron/top-rope taunts). Resolve the [recorded cross-spec conflicts](combat/IMPLEMENTATION-DECISIONS.md#4-questions-still-open)
   when they become relevant. CPU/director remain hooks pending their specs.

Do not re-ask settled decisions: front diagonals use Up/Down priority; finisher
steal precedes **Run → L → C-Up → C-Right → A → B**; positioning gets six full
updates before **150/210/90** pick updates; missed grabs provisionally finish
through **48**. Stun/get-up durations floor only the final expression, then
clamp at zero; the special-move −2 adjusts effective K only. Special! zeros
stun types 2/4/5/7/10; type 3 is 60. CSV gameplay timing and actual GLB motion remain the
approved authorities. Full settled movement/placeholder rules are in the log.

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
|`data/animations/animations.json` plus `animation-file-map.json`|3,126 move record/role identities + 319 explicit shared identities = **3,445**; 63 locomotion clips in the shared subset|
|11892/11893|Embedded GLB IDs verified; spec clocks 22/34, contact windows 13–14/20–21; approved miss-to-48 fallback, marked UNVERIFIED|
|11905/11906|Embedded GLB IDs verified; gameplay timing remains missing; loader rejects gameplay loading|
|12168|Embedded GLB IDs verified (`going-down-on-one-knee-12168`); uses `nm-engine-animations.csv` timing (15 updates → 48)|
|11858/11859, 11879–11882|Embedded GLB IDs verified for grapple defense/counter clips; `11859`/`11882` lack static placement; `11878` plays provisionally for `107` (`UNVERIFIED`)|
|20 master-used receiver identity gaps|14793, 14903, 15014, 15019, 15076, 15096, 15099, 15102, 15114, 15127, 15247, 15257, 15286, 15292, 15295, 15311, 15334, 15338, 16871, 17524; **17524 also lacks timing**|
|Shared source coverage|78 of the 393 engine CSV rows still need reconciliation; the catalog has 828 shared clips, beyond that CSV's coverage|
|Counter placements|20/20 preview receiver files placed (60 assignments): 8 likely, 12 hypothesis, plus derived hold 15023; no recovered raw values. User-approved 15021 overlap compromise is in the catalog; its real-clip handoff is validated headlessly and through real input in development Chromium, and the derived hold's overlap is an accepted known limitation|

Do not edit the temporary reference roster/CSVs. The approved adapter lookups
and repairs are explicit data, not runtime name guesses. Availability is keyed
by numeric slot; original packed capability positions are unknown. No-animation
masters 13090/13091 stay assigned in the data but unavailable to attacks.
Remaining conflicts include pin/submission below-zero termination, submission
health wording, rope-break range, runtime end-flag meaning and incomplete engine
damage/chance tables. The dazed 500/200/300 row and type-7 quick-recovery
probability are approved provisional decisions, not outstanding policy choices.
The mat core currently permits negative escape/kick-out expiry, uses the
written submission formula without recalculating it on each wrench, and checks
contact with the ring ropes. Record these as implementation choices awaiting
cross-spec review, not newly approved design rules.

## Current work and delegation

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

Claude's package-C draft now provides the ordinary-grapple resource audit,
explicit gap classification, 238-file initial-roster inventory, placement
preflight and seven passing tests. It remains audit-only: production has no
caller, one selected move must not eagerly load the whole inventory, and C
awaits integration review of ending-resolver parity and error classification.
Package B's source-backed contact/setup/release packet remains the hard blocker
before D enables an ordinary grapple. See the
[implementation plan](IMPLEMENTATION-PLAN.md) for the current assignments.

## Validation and session notes

**Current baseline, 2026-11-04**, at `04765075` plus the current package-C/F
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
npx vitest run tests/combat/animations.test.ts tests/combat/strikeClips.test.ts
npx vitest run tests/combat/recovery.test.ts tests/combat/timers.test.ts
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
