# Implementation plan

Updated **2026-11-27**. This is the project's ordered work queue. Each step is
one session, and the steps are listed in the order to follow. The dated package
history at [the end](#historical-package-checkpoints) records completed work,
not active assignments.

The user requested the **MP** controller/player milestone, the **DEV** match
dev tool and the **M10** CPU milestone on 2026-11-25. Every step is **planned,
not implemented** until its row says **Done**. Existing source-backed rules and
approved stand-ins stay in force.

## Start of every session

Every agent, whatever its model, does this before any other work. `CLAUDE.md`,
`AGENTS.md` (GPT/Codex) and `GEMINI.md` point each tool here.

1. **Find the next step.** It is the first row in [the queue](#the-queue) whose
   status is not **Done**: the row marked **Next**, or an **In progress** row
   at its recorded session key. Do not skip ahead. If the row's "Needs" steps
   are not Done, stop and tell the user.
2. **Check the model recommendation, then tell the user.** Each row recommends
   a model and tools ([labels below](#model-and-tool-recommendations)). These
   are recommendations, not assignments. In your first message, name the step
   and its recommended model, then:
   - if the step needs Blender and you are Claude or Gemini, first try to
     connect to Blender through MCP on port 9876
     ([Blender connection](#blender-connection)). Blender counts as not
     connected only if that attempt fails;
   - if you are a different model from the recommended one, or a tool the step
     needs (for example Blender) is still not connected, say which
     model is recommended and why, and **ask the user whether to continue or
     stop** so a different model can do this step. Wait for the answer. If the
     user says continue, do the step;
   - if you are the recommended model and have its tools, say so in one line
     and continue.
3. **Read before working.** Read the [handoff](HANDOFF.md), the
   [settled decisions](combat/IMPLEMENTATION-DECISIONS.md#1-settled-decisions),
   the step's phase introduction, entry files and owning spec, and any
   prerequisite evidence. Run `git status` and preserve unrelated changes.
4. **Stay inside the step.** Finish only that row, or one batch of a repeated
   row named by a session key such as `H-07/corner` or `R-13/17524`. If
   evidence exposes a new rule, finish the evidence and a recommendation;
   integrate it in its separate implementation step once the rule is sourced
   or the user settles it. Do not bundle an unknown selector with unrelated UI
   or gameplay work.

At the end of the session:

- Set the row's status to **Done**, or to **In progress** with the next session
  key and input files, and mark the following row **Next**.
- Update the handoff's next step and add a dated decision-log checkpoint with
  changed files, exact checks, known failures and the next step ID. A fresh
  session must not have to infer the next action from chat history.
- Tell the user the next step and its recommended model, so they can choose
  which model starts it.

For implementation, run meaningful focused checks, the unit suite
(`--maxWorkers=2`) and typecheck. Run the relevant browser path when runtime
behavior changes, and build into a temporary directory. Documentation and
evidence-only steps check their links, inventories or scripts; they do not
claim a new test baseline.

## Model and tool recommendations

|Label|Recommended model and effort|Recommended for|
|---|---|---|
|**Claude or Gemini (Blender)**|**Claude Opus 5.5, Extra High effort**, or the **latest Gemini Pro, high thinking**, each with Blender MCP|Every step that uses Blender: rig and mesh conversion, animation identity, placement and contact fits, pose/continuity reviews and Blender contact sheets. These models have Blender access in this project's setup, through the Blender MCP server on `localhost:9876`.|
|**Astra**|**GPT-6.2 Astra, Extra High**|Contracts and specs, cross-spec reconciliation, deterministic-control design and readiness reviews that do not need Blender|
|**Sol**|**GPT-6.2 Sol, High**|Bounded TypeScript/Vue changes, adapters and regression tests|
|**Terra**|**GPT-6.1 Terra, High**|Visual inspection and acceptance in the running browser, alongside numeric measurements|

These are task-fit judgments, not benchmark claims. If a recommended model is
unavailable, the closest model with the needed tools can do the step after the
user agrees (step 2 above).

**Shell** means repository search, TypeScript/Python/Node scripts, Vitest and
`vue-tsc`. **Browser** means the running Vite app, Playwright and browser
console/network tools (a browser MCP when connected). **Blender** means Blender
through MCP; the established headless Blender Python review scripts with
inspected contact sheets are the fallback. A model recommendation does not
provide a tool connection, so check tools at session start.

### Blender connection

When a step or task needs Blender, Claude and Gemini try to connect to it
through the Blender MCP server before reporting it as not connected. The
server reaches the Blender add-on at `localhost:9876`.

1. Call the Blender MCP's `get_scene_info` (load the tool first if your client
   defers MCP tools). A reply means Blender is connected. `get_addon_status`
   can report a failed protocol handshake while the other tools work, so do
   not judge the connection by it alone.
2. If the call fails, check the port with `ss -ltn 'sport = :9876'`. If no
   `LISTEN` line appears, ask the user to open Blender and start the MCP
   add-on's server on port 9876, then try again.
3. If it still fails, Blender is not connected: tell the user and ask whether
   to continue or stop ([step 2](#start-of-every-session)).

Do not run `uvx mcp-for-blender install-addon` or otherwise change the user's
Blender setup without asking. `CLAUDE.md`, `AGENTS.md` and `GEMINI.md` carry
the same steps.

## Current baseline

Packages **A–C are closed**; D's front/back grapples, E's in-ring recovery and
G's ground/rollover/drag/pick-up slices are integrated. The development-Chromium
gate covers them and CHAR-02's strike reach in eight tests (decision log §§39,
47). The combat renderer shows debug skeletons. CPU and director remain
hooks, and Multi Play and Single Play still await match launch.

The **2026-11-27** BASE-01 run passed **539 unit tests in 42 files**. Save and
backup validation accepts the legacy bolt-cover tint and pad texture key, and
the move-slot schema accepts an omitted `source`.
[Decision log §42](combat/IMPLEMENTATION-DECISIONS.md#42-green-baseline--2026-11-27)
records the original failures. The CHAR-02 unit suite passed **541 tests
in 42 files** on the same day.

Facts about the dev-tool fixture, rechecked 2026-11-27:

- **CHAR-01 (2026-11-27):** `assets/characters/models/aki_man.glb` is now
  built on Austin's rig: Austin's nodes, skin, inverse binds and 119 animations,
  with AKI's mesh scaled 0.4984869 and turned 180° about +Y, and textures baked
  into 0–1 UVs. [Evidence](characters/aki-man-rebuild.md); the converter is
  `tools/rebuild-character-on-austin-rig.mjs`.
- **DEV-04 (2026-11-27):** the [skin-binding packet](animations/skin-binding-packet.md)
  maps simulation state onto both models exactly. The models' authored root
  scale 0.0109667 is 9.67% larger than the clips' skeleton (0.01 per raw
  unit), on which every placement was fitted. Rendering at 0.01 is
  approved for the DEV renderer and CHAR-02 hit sizes.
- **CHAR-02:** the sandbox loads hit bounds at 0.01 via the
  engine's `radii(w)` callback. Austin uses his own model. The Rock,
  Undertaker and Kane use the rebuilt AKI Man model as a stand-in. Both
  models have a 41.6 cm pelvis radius and a 5 cm Neck radius with the approved
  hidden quad. Grab contact has its own distance band. The old 2× export
  (91.52 cm pelvis radius) is available from Git for the historical
  [rebuild](characters/aki-man-rebuild.md).
- AKI Man is not in the reference roster. The user's uncommitted
  `data/characters/aki_man.json` (2026-11-25) holds his profile (full and short
  name **AKI MAN**, attributes, style and the 49 parameters) but **no moveset**,
  and its costume path now resolves to `assets/characters/models/aki_man.glb`.
- Character data has `fullName` and `shortName` (Austin also has `ringName`);
  no field holds a display name.
- The match has no sound effects. The only audio is `src/audio/menuAudio.ts`'s
  synthesized menu cues and three menu-music tracks in `assets/ui/audio/music/`,
  sharing one mute/volume setting.
- The [character cleanup plan](characters/character-cleanup-plan.md) (planning
  draft, 2026-10-27) already proposes a character loader and per-wrestler hit
  bounds; DEV-01 and CHAR-02 build on it.

## Why this order

1. **Baseline first.** The failing save/backup tests guard the settings and
   backup changes in MP-02 and DEV-09, and a red suite hides new failures.
2. **AKI Man on Austin's rig, then per-wrestler hit sizes.** One rig means one
   skinned-rendering path, and AKI Man's 2× model is the source of today's
   oversized hit sizes. CHAR-01 swaps the model while a legacy copy keeps
   today's sizes, so the combat change happens alone in CHAR-02, with the
   user's approval.
3. **Dev tool before local multiplayer.** With AKI Man on Idle, only Player 1
   needs input, which works today. Controller 2 arrives with MP-03 and DEV-08.
4. **A complete in-ring match next:** the remaining in-ring gaps (including the
   manual pin cover), the CPU's in-ring scope and the real director. The CPU
   option is enabled when its in-ring readiness gate (M10-08) passes.
5. **Ring positions after that, each family followed by its CPU policy.** This
   deliberately moves the CPU's in-ring scope and the director ahead of combat
   milestone 9. Blueprint §10's milestone numbers do not change.

## The queue

Status is **Done**, **Next**, **In progress** (with its session key) or — (not
started). "Needs" lists hard prerequisites; the row order is the work order.

|Milestone|Purpose|Completion boundary|
|---|---|---|
|BASE / CHAR|Green baseline; AKI Man on Austin's rig; per-wrestler hit sizes|Suite passes; both fixture models share Austin's rig; each wrestler uses their own sizes|
|DEV — Match dev tool|Player 1 Steve Austin vs. initially idle AKI Man in RAW is WAR|Skinned characters, live combat, pause/options/HUD/diagnostics and repeatable browser evidence|
|MP — Additional local players and controller mapping|Independent player slots, device assignment and saved mappings|Two controllers operate independently; the recommended first release also proves four local slots|
|R — Remaining combat gaps|The unfinished parts of M4/M5/M7/M8, including the manual pin cover|Each named gap closes separately; approved provisional rules remain labeled|
|M10 — CPU logic|A deterministic controller writing the existing virtual pad|In-ring readiness enables the pause-menu CPU option; positional policies follow each H family|
|DIR — Real match director|Authoritative counts, results and lifecycle|Specified behavior replaces development-only count/result handling|
|H / M9 — Ring positions|Geometry, transit, apron/corners, climb/dive, whips/carries and positional taunts|Each source packet is integrated and exercised through real input|

### Phase 0 — Green baseline

|#|Step|Status|Needs|Session output and completion check|Recommended model · tools|
|---|---|---|---|---|---|
|1|**BASE-01 — Fix the 14 failing tests**|**Done**|—|Preserved the old bolt-cover tint in saves and backups and accepted the old pad texture key. Made `source` optional in the move-slot schema. The full suite and typecheck pass, and Chromium saved, backed up and restored a RAW copy. See decision log §42.|Sol · Shell, Vitest|

### Phase 1 — Match dev tool: Austin vs. AKI Man

Entry files: `src/ui/{App,CombatSandbox}.vue`, `src/ui/combat/strikePreview.ts`,
`src/renderer/{ArenaLoader,ArenaScene,CombatDebugScene}.ts`,
`src/data/{arenas,assets}.ts`, `src/data/combat/{catalog,profiles,clips,hitRadii}.ts`,
`src/audio/menuAudio.ts` and `tests/browser-combat/`.

Required fixture: **Steve Austin / Player 1**, **AKI Man / opponent**, bundled
**RAW is WAR** arena and ring: `assets/characters/models/{steve_austin,aki_man}.glb`
and `data/environments/arenas/raw.json` (`id: raw`, `stage: raw_is_war`).
Austin's character ID is `steve-austin`; select by ID, never by roster order.

AKI Man defaults to **Idle**, meaning neutral pad words, like an untouched P2
controller. His simulation still advances: hits, damage, Spirit, recovery,
automatic reactions and existing automatic rolls continue normally. Idle does
not mean invincible, frozen or an automatically attacking CPU.

The pause menu must provide these controls:

|Menu item|Required behavior / acceptance|
|---|---|
|Exit|Selecting it opens **Yes / No**. No returns to pause with the match intact. Yes disposes the match scene/input/audio and returns to the tool's launch/menu screen; follow the existing explicit-exit/save-reminder flow where applicable. Defaulting confirmation to No is recommended.|
|Sound Effects|Selecting it offers **On / Off**, affecting sound effects independently of music. Verify actual audio routing, not just the label.|
|Background Music|Selecting it offers **On / Off**, independently of sound effects. Verify an available music source and blocked-autoplay handling.|
|HUD|Selecting it offers **On / Off** for the participant HUD boxes. Each box contains the character's display name, falling back to **Short Name** when the display name is missing/blank, and the live **Spirit / Attitude meter**, including its current Full/Special! presentation.|
|Opponent Control|**Idle / Controller 2 / CPU**. Idle is the default; Controller 2 uses MP's assigned P2 controller. CPU is visible, greyed out and unselectable until M10-08 passes. Show when Controller 2 is unassigned/disconnected; keep its input neutral.|
|Dev Outputs|Independently selectable on-screen diagnostics (DEV-11). Hiding the normal HUD must not hide enabled diagnostics.|

Recommended pause semantics: P1 opens/closes pause using the mapped pause/menu
input; freeze simulation updates and gameplay clocks while navigating it. Clear
pending gameplay inputs/edges on pause/resume and opponent-mode changes so a
menu selection cannot execute a move. Maintain exactly one input writer for
AKI Man, and require fresh gameplay input after resuming. The full production
director's counts/results are a separate milestone (DIR).

[DEV-01's fixture and lifecycle contract](combat/match-dev-tool.md) specifies
the two profiles, Austin as the development moveset donor, the HUD name
fallback, placeholder audio, input ownership, reset and exit. DEV-02 and
the later runtime steps implement that contract.

|#|Step|Status|Needs|Session output and completion check|Recommended model · tools|
|---|---|---|---|---|---|
|2|**DEV-01 — Fixture and lifecycle contract**|**Done**|—|[Contract](combat/match-dev-tool.md) specifies the fixture, development moveset provenance, HUD names, audio and option lifetimes, pause/input ownership, confirmed exit and deterministic reset after a fall or gap. Fixture inventory and clip checks are recorded in decision log §43.|Astra · Shell, GLB/JSON inspection, specs|
|3|**CHAR-01 — Rebuild AKI Man on Austin's rig**|**Done**|—|`aki_man.glb` rebuilt on Austin's rig by the committed `tools/rebuild-character-on-austin-rig.mjs` (deterministic). Austin's rig and 119 animations are byte-identical, and the mesh maps (−x, y, −z) × 0.4984869. The textures are baked 8× into 0–1 UVs with Austin's material and sampler, and the generator text is VPG's own. The old file is kept byte-for-byte at `assets/characters/models/legacy/aki_man_2x.glb`; the sandbox and the ten tests load it, so no combat result changed. Bind error was 0.00015 mm and pose error 0.00033 mm across 5,077 keyframe poses. Hit sizes are near Austin's (Neck 0, flagged for CHAR-02). The Blender contact sheet covers rest, strike, grapple and get-up. 541 unit tests passed. See [evidence](characters/aki-man-rebuild.md) and decision log §44.|Claude or Gemini (Blender) · Blender MCP, Shell GLB scripts, contact sheets|
|4|**DEV-04 — Skeleton/mesh binding evidence**|**Done**|CHAR-01|[Packet](animations/skin-binding-packet.md): a node-by-node mapping from `body.position`/`yaw` and the clip sample to Austin's rig, as pure functions in its `skin_mapping.mjs`. Through the real simulation modules it reproduces `Body.joints` within 2.1×10⁻⁵ units over 203,652 updates (all 477 fixture clips, six headings, root motion on and off). Austin's skinned mesh equals each clip's embedded mesh (max 0.0006 mm, every vertex on the same bone). Blender's own import put 608 posed joints within 0.007 mm. Contact sheets cover a strike, lock-up, suplex, get-up and root-motion release at 0°/90°/225°, plus scale and axes. **Finding for the user:** the models' authored root scale (0.0109667) is 9.67% larger than the simulation's skeleton, putting joints up to 15 cm (lock-up) to 32 cm off; DEV-04 recommended 0.01 and CHAR-02 approved it. Interface gaps for DEV-05: local rotations and six bone translations per sample, a render snapshot at `samplePose`, and the Babylon loader's autoplay. No `src/` change. See decision log §45.|Claude or Gemini (Blender) · Blender MCP/Python, GLB analysis|
|5|**CHAR-02 — Per-wrestler hit sizes**|**Done**|CHAR-01, DEV-04|The sandbox caches model radii by path and supplies them through `radii(w)` at the approved [0.01 root scale](animations/skin-binding-packet.md#scale-a-decision-for-the-user). Austin uses his own model and the three wrestlers without bundled models use rebuilt AKI Man as their sandbox stand-in. AKI Man's hidden quad gives him a 5 cm Neck radius. Chromium verified that The Rock's Front Kick 01 misses at 148 cm and hits at 142 cm. Removed the duplicate legacy GLB. All 541 unit tests, eight Chromium tests, typecheck and the scratch build passed. See decision log §§46–47.|Sol · Shell, Vitest, Browser|
|6|**DEV-02 — Shared match bootstrap**|**Next**|DEV-01, CHAR-02|Extract a reusable setup that accepts selected participants, without duplicating combat handlers. Boot Austin P1 and AKI P2/Idle with DEV-01's data, approved recovery/mat selectors, per-wrestler hit sizes and real assets; load only their clips. Headless checks prove Austin input, neutral AKI input, damage/recovery and deterministic reset.|Sol · Shell, real-clip Vitest|
|7|**DEV-03 — Tool launch and arena shell**|—|DEV-02|Add a development entry and render the bundled RAW arena/ring with the fixture, a useful match camera and explicit loading/errors. Reuse the arena loader and align its ring coordinates with simulation units. Browser startup has no failed assets/requests; an interim skeleton view does not close the skinned-rendering steps.|Sol · Shell, Browser, Babylon inspector|
|8|**DEV-05 — Skinned character renderer**|—|DEV-03, DEV-04|Bind the numeric simulation poses to the Austin and AKI meshes in the match scene. Prove standing, walking, one strike, one paired move and recovery at multiple headings, with correct root/world placement. Keep Babylon out of combat and root motion authoritative in the simulation. Port the [DEV-04 mapping](animations/skin-binding-packet.md#the-mapping) at the render scale the user settles; keep clip rotations and the six animated translations in `src/data`; snapshot clip/sample at `samplePose` for interpolation; load GLBs without autoplaying their embedded animations and never show the bind pose.|Sol · Shell, Browser, Babylon inspector, DEV-04 packet|
|9|**DEV-06 — Animation continuity review**|—|DEV-05|Compare those skinned paths and the known t9/link/hold handoffs in Blender and the browser. Recommend a render-only blend policy or identify a required engine-rule decision from measured pose/root deltas. Record the accepted 15023 overlap unchanged. A proposed continuity fix must not change timing, collision or damage.|Claude or Gemini (Blender) · Blender, Browser, contact sheets, numeric pose scripts|
|10|**DEV-07 — Pause and confirmed exit**|—|DEV-03|Implement pause navigation/resume and Exit → Yes/No. All simulation clocks stop, No preserves the match and Yes cleans up render loops, scene resources and input listeners. Verify no catch-up ticks or menu-derived attack on resume, and repeated enter/exit without leaks.|Sol · Shell, Browser, Playwright|
|11|**DEV-09 — Independent sound/music controls**|—|DEV-07|Add separate effects/music switches using the audio/settings boundary (today it has one mute/volume) and DEV-01's chosen sources. Verify each channel audibly and via routing state. If persisted, migrate/validate/back up the settings; otherwise document session-only scope. Avoid duplicate tracks across reset/exit.|Sol · Shell, audio mocks, Browser audio inspection|
|12|**DEV-10 — Participant HUD**|—|DEV-05, DEV-07|Render one small box per participant, with display name → Short Name fallback and the live Spirit/Attitude meter. Test missing/blank and set display names, meter changes and Full/Special!, 2/4 participants and HUD On/Off without hiding diagnostics.|Sol · Shell, component checks, Browser screenshots|
|13|**DEV-11 — On-screen development outputs**|—|DEV-07|Add selectable read-only panels for tick/seed/pause; player/device/mode and pad held/pressed; state/frame/clip and move slot/master/record; position/yaw/location/focus and pair roles; health/joints/Spirit/Special!; damage/effect events; stun/get-up/pin/escape/referee/wrench clocks; and named missing-rule/asset gaps. Verify each against a scripted sequence. Optional wear-down/reset/step controls must be visibly dev actions.|Sol · Shell, sandbox snapshots, Browser|

After step 13 the tool runs Austin vs. an idle AKI Man with skinned models,
pause, audio, HUD and diagnostics. Controller 2 (DEV-08) and acceptance
(DEV-12) follow in Phase 2.

### Phase 2 — Additional local players and controller mapping

Entry files: `src/game/VirtualController.ts`, `src/data/controls.ts`,
`src/ui/ControlMapper.vue`, `src/ui/CombatSandbox.vue`,
`src/game/combat/{Match,Wrestler,hooks}.ts`, `src/data/save/` and
[save storage](settings/save-storage.md). Four sandbox pads already exist, but
one human adapter follows the selected pad and gamepad index 0. Bindings
describe buttons/axes without owning a physical controller.

**Recommended first target:** P1–P4 local slots, with keyboard/mouse assigned
to P1 by default and one assigned physical controller per other human slot.
Assign player slots independently of browser device indices. The Gamepad API
reports devices and connection changes; applications must define their own
player assignment ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API)).
Team/tag match rules belong to their own future contracts.

|#|Step|Status|Needs|Session output and completion check|Recommended model · tools|
|---|---|---|---|---|---|
|14|**MP-01 — Player/device contract**|—|—|Specify slot IDs vs. wrestler IDs vs. gamepad indices, human/idle/CPU ownership, join/reassign/disconnect behavior, keyboard ownership, menu/pause ownership and mapping conflicts. Record the four-slot target and the schema/migration plan; every input source has exactly one intended owner.|Astra · Shell, browser API docs|
|15|**MP-02 — Per-player saved mappings**|—|MP-01, BASE-01|Add versioned per-slot mappings using the existing settings repository. Migrate today's single mapping to P1; give new slots explicit defaults. Verify old saves/backups restore, new settings round-trip and unrelated arena/image data survives.|Sol · Shell, Vitest, IndexedDB/backup fixtures|
|16|**MP-03 — Independent device routing**|—|MP-01–02|Route each assigned device to its pad without broadcasting keyboard/mouse events. Handle sparse gamepad arrays, identical devices, disconnect/reconnect, reassignment and blur. Clear held inputs/press edges on ownership changes. Two simultaneous devices never move the wrong wrestler.|Sol · Shell, mocked Gamepad API, Browser|
|17|**MP-04 — Mapper and assignment UI**|—|MP-02–03|Add player-slot/device selection, assignment status and per-player capture/reset. Capture only from the selected assigned device; reject duplicate assignment clearly. Rebinding P2 leaves P1 intact and survives reload.|Sol · Shell, Browser, two physical controllers|
|18|**DEV-08 — Opponent control modes**|—|DEV-07, MP-03|Wire Idle and Controller 2 to AKI Man with a single writer; a held P2 button cannot leak through a mode change. Render CPU disabled and reject programmatic selection while unready. Test unplugged P2, return to Idle, repeated switching and Austin retaining P1.|Sol · Shell, pad-isolation tests, Browser, two controllers|
|19|**MP-05 — Additional participants**|—|MP-03, DEV-02|Connect the shared participant setup to the local sandbox, loading only selected profiles/movesets/clips. Exercise two and four participants through the same pad routing; verify focus, candidate ordering and pair scheduling with a third/fourth wrestler present. No new tag rules are implied.|Sol · Shell, real-resource Vitest, Browser|
|20|**MP-06 — Multiplayer acceptance**|—|MP-04–05|Record browser checks for independent mapping/control, disconnect/rejoin, reassignment and pause ownership, including the four-slot case. Keep mocked automation and a real-controller smoke checklist; report which hardware was actually tested.|Terra · Browser, Playwright, physical controllers|
|21|**DEV-12 — Practice-tool acceptance**|—|DEV-05–11, MP-06|Automate the fixed fixture, Austin strike/grapple/ground move/recovery, AKI neutral-input behavior, both active opponent modes, the CPU-disabled state, all pause toggles, HUD fallback/meter, diagnostics and both Exit choices. Include repeatable reset and safe reset after a named unsupported-action gap. Capture skinned screenshots and console/network checks; keep all seven existing combat tests passing.|Terra · Browser, Playwright, real-controller smoke checks|

DEV is complete only with both skinned characters in the correct arena and the
required controls working. DEV-03 alone is a shell. Missing source rules keep a
named gap and a safe reset path; this tool does not authorize guessed moves,
fixture selectors in production or a blanket missing-placement fallback. A
development pinfall/submission may use the existing preview count and an
explicit development outcome/reset until DIR supplies real match rules.

### Phase 3 — Finish the in-ring game

Entry point: the decision log's [open-question table](combat/IMPLEMENTATION-DECISIONS.md#4-questions-still-open).
These steps close the unfinished parts of M4/M5/M7/M8 that an in-ring match
uses. Each evidence step produces the packet described in the
[evidence contract](#evidence-contract-and-implementation-boundaries); its
coding step depends on a sourced or settled contract. Approved in-ring stand-ins
do not need re-approval. The manual pin cover comes first because the director
(Phase 5) needs it.

|#|Step|Status|Needs|Session output and completion check|Recommended model · tools|
|---|---|---|---|---|---|
|22|**R-15 — Manual pin cover evidence**|—|—|Identify the manual cover of a downed opponent: its input, approach selector, cover/kick-out/release pairs and clocks. Reuse the approved pin-cover placements in `src/data/combat/ground.ts`; the below-zero kick-out rule is settled. Specify how dives will later hand into the same cover (H-13/H-15). Deliver identities, selectors and exact gaps.|Claude or Gemini (Blender) · Blender, Shell, ground-placement review|
|23|**R-16 — Manual pin cover integration**|—|R-15 resolved|Wire the reviewed manual cover through real input. Verify kick-out, rope break and the defeat callback; the sandbox referee count remains until DIR-02.|Sol · Shell, mat tests, Browser|
|24|**R-09 — Recovery 153/variant evidence**|—|—|Review one missing recovery rule/clip family per session: state 153 and its flag, then unsupported get-up variants. Keep the force-15/type-7 approved stand-ins until better evidence replaces them. Tree of woe stays in H-09–10.|Claude or Gemini (Blender) · Blender, Shell, recovery packet|
|25|**R-10 — Recovery integration**|—|Matching R-09 packet resolved|Implement that selector and verify its posture entry, interruption and return to control.|Sol · Shell, real-clip tests, Browser|
|26|**R-01 — Standing counter/kick-catch evidence**|—|—|Review one family per session: paired 108/109 variant/placement, then verified kick-catch numeric/timing joins, then dazed-counter selectors. Do not alias 13577/13578 from their names. List the exact next family/IDs.|Claude or Gemini (Blender) · Blender, Shell, GLB metadata|
|27|**R-02 — Integrate one counter family**|—|Matching R-01 packet resolved|Replace only that family's hook/placeholder with its reviewed selector/placement; test real-input hit/hold/release and one-time effects. Preserve the approved 15021/15023 exception.|Sol · Shell, real-clip tests, Browser|
|28|**R-05 — Strike posture evidence**|—|—|Recover eligibility/reaction rules for one excluded posture at a time, with numeric clips and the exact hit-count reset policy if touched. State how each new posture differs from the current linked-strike exception.|Astra · Shell, source tables; Claude or Gemini instead if clips need Blender review|
|29|**R-06 — Strike posture integration**|—|Matching R-05 packet resolved|Expand only that posture's eligibility and reactions; verify hit/miss/guard/interrupt and return to control. Registration alone never makes a posture strike-eligible.|Sol · Shell, combat tests, Browser|
|30|**R-03 — Running L evidence**|—|—|Identify the separate duck-around state's numeric slot/clip, timing, displacement and counter window; document gaps instead of reusing R's roll/cartwheel.|Claude or Gemini (Blender) · Blender, Shell, source references|
|31|**R-04 — Running L integration**|—|R-03 resolved|Implement the reviewed input/handler/selector with boundary tests and real input. Running R stays independently mapped and tested.|Sol · Shell, Browser|
|32|**R-11 — Sitting/kneeling drag evidence**|—|—|Review the unused short variants and the missing sitting/kneeling start/loop/release and steering/timing rules; deliver at most one posture's complete packet per session.|Claude or Gemini (Blender) · Blender, Shell|
|33|**R-12 — Drag extension**|—|Matching R-11 packet resolved|Add only the reviewed posture/variant; verify input-release boundaries, wall look-ahead and paired push-out. Keep the four approved lying approaches unchanged.|Sol · Shell, real-clip tests, Browser|

The known t9/link discontinuity belongs to DEV-06's measured continuity
decision. An engine-wide fix, if chosen, is a separate session with
unchanged-timing/collision regressions; a renderer-only fix is validated on
skinned meshes. Tag/partner options still require a match-type specification;
do not invent them to mark M5 complete.

### Phase 4 — CPU, in-ring scope

Entry files: `src/game/combat/{hooks,Match,rng}.ts`,
`src/game/VirtualController.ts`, input-word/sampling code and the action/chooser
specs. M10-01 writes a dedicated CPU spec under `docs/combat/`. The CPU is an
in-game controller: it writes the same virtual pad as humans, with ordinary
input sampling, hold thresholds and state legality. It must not set wrestler
states, damage, hit results or reversal outcomes directly.

Recommended design: a deterministic policy/state machine, seeded decisions,
explicit reaction/decision cadence and difficulty parameters, not a runtime
language-model/API dependency. Define the RNG-stream relationship in the spec
so adding a CPU cannot consume unrelated combat rolls.

|#|Step|Status|Needs|Session output and completion check|Recommended model · tools|
|---|---|---|---|---|---|
|34|**M10-01 — CPU behavior contract**|—|DEV-01|Write perception/targeting, action legality, decision/reaction cadence, RNG ownership, button hold/release, difficulty and fair-information rules. Recommended initial readiness scope: the in-ring contexts finished in Phases 1–3; positional families join through M10-07 and M10-09. Define how the CPU waits when the opponent is somewhere unsupported, without hiding a real engine gap. Mark proposed gameplay values before implementation.|Astra · Shell, spec/source review|
|35|**M10-02 — Perception and legal actions**|—|M10-01 resolved|Expose read-only snapshots of distance/facing/location, focus, posture/state, available moves and condition. Derive valid action sets only for implemented contexts; test unavailable assets/moves and paired ownership.|Sol · Shell, Vitest, real catalog fixtures|
|36|**M10-03 — CPU pad writer/scheduler**|—|M10-01–02, MP-03|Write press/hold/release plans through one CPU-owned virtual pad at the agreed cadence. Verify 8-sample holds, edge handling, pause/mode changes, per-player independence and deterministic replay of seed+inputs.|Sol · Shell, fixed-tick/input tests|
|37|**M10-04 — In-ring navigation and offense**|—|M10-02–03|Implement approach/face/reposition and a small legal strike/grab policy. Run Austin vs. CPU AKI without direct state mutation; repeated seeded scenarios reproduce movement and decisions.|Sol · Shell, headless scenario runner, DEV Browser|
|38|**M10-05 — Grapple/mat decisions**|—|M10-04|Add lock-up pick/release, grounded attacks, pick-up, pins/holds, manual cover and defense/crawl using ordinary pad actions. Test one context family per session and never choose a known unsupported resource.|Sol · Shell, real-clip scenarios, DEV Browser|
|39|**M10-06 — Defense and difficulty**|—|M10-05|Add guard/counter attempts, recovery choices and spec-defined reaction/accuracy/aggression parameters. Verify difficulty changes decision behavior, not combat probabilities or hidden instantaneous knowledge; test neutral and disabled CPU modes.|Astra · Shell, seeded scenario comparisons, Browser|
|40|**M10-08 — In-ring readiness and pause-menu enablement**|—|M10-04–06, DEV-08, DEV-12|Run documented seeded human-vs-CPU and CPU-vs-CPU in-ring scenarios: legal actions, no stuck states, independent pads and a finite repeatable end/reset. Record bounded run lengths and tested seeds. Only after this gate enable **CPU** in Opponent Control; verify Idle↔Controller 2↔CPU switches clear old inputs and never have two writers.|Astra · Shell, scenario runner, Browser/Playwright|

The disabled CPU option stays present until M10-08 passes, and incomplete
policies never silently enable it. M10-08 cannot call the CPU ready simply
because the writer interface exists.

### Phase 5 — Real match director, in-ring

DEV's practice lifecycle is deliberately bounded. The production director needs
its own specification; keep the existing hook boundary until these steps supply
it.

|#|Step|Status|Needs|Session output and completion check|Recommended model · tools|
|---|---|---|---|---|---|
|41|**DIR-01 — Director contract**|—|DEV-12, R-16, M8 hooks|Specify one initial match type's start/pause/count/rope-break/pinfall/submission/result/exit rules and event ownership, separate from development counts and future match types. Also specify its ring-out/count-out rules now, for DIR-04 to implement once wrestlers can leave the ring.|Astra · Shell, combat/mode specs|
|42|**DIR-02 — Authoritative referee count**|—|DIR-01 resolved|Implement the specified count, cancellation and break handling; replace the preview stand-in only in director-owned matches. Verify boundaries and exactly one defeat event.|Sol · Shell, fixed-tick tests, Browser|
|43|**DIR-03 — Match result/lifecycle**|—|DIR-02|Implement the match type's end/result/restart/exit flow and the winner-taunt (235) trigger. Verify repeated matches and no duplicate result commits.|Sol · Shell, Browser, lifecycle tests|

After step 43 a complete one-on-one match runs in the ring: Austin vs.
Controller 2 or the CPU, with real counts and results.

### Phase 6 — Ring positions (combat milestone 9), each family followed by its CPU policy

Entry specs: [MOVEMENT](combat/MOVEMENT.md), [Blueprint §§4–7, 10](combat/HFSM-BLUEPRINT.md),
[REVERSALS](combat/REVERSALS.md), [move system](combat/MOVE-SYSTEM.md),
[open questions](combat/IMPLEMENTATION-DECISIONS.md#4-questions-still-open).
Entry code: `src/game/combat/{geometry,location,locomotion,grapples,frontLockup,pickUp,mat}.ts`,
`src/data/combat/{movement,animations,ground,lockup}.ts` and the existing
animation source packets. Take one geometry region, state family or move family
per session; repeat a row for the next family when the packet is larger than one
session. Each `M10-07/<family>` row adds that family's CPU decisions with
ordinary pad actions, exercises boundaries and interrupted actions, and re-runs
M10-08's scenarios.

|#|Step|Status|Needs|Session output and completion check|Recommended model · tools|
|---|---|---|---|---|---|
|44|**H-01 — Outside/apron geometry packet**|—|Existing M2 bounds|Reconcile ring, apron and floor coordinates with RAW meshes and research quads; list missing flags/height bands/corner faces. Produce measured bounds and explicit proposals for the absent pieces, without inferring gameplay flags from appearance.|Claude or Gemini (Blender) · Blender, Shell, geometry CSVs|
|45|**H-02 — Geometry integration**|—|H-01 resolved|Implement the reviewed outside/apron regions and collision/location queries. Verify boundary heights/corners and paired push-out without changing in-ring approved dimensions.|Sol · Shell, geometry Vitest, Browser debug overlay|
|46|**H-03 — Transit clip packet**|—|H-01|Identify numeric ring↔apron↔floor and slide-in resources, clocks/endings/root motion for tap/hold C-Up and held-Run paths. Deliver identities, source-backed selectors and exact gaps.|Claude or Gemini (Blender) · Blender, Shell, animation evidence scripts|
|47|**H-04 — Transit handlers**|—|H-02–03 resolved|Wire the reviewed transit leaves, stopping at the apron on tap and continuing on hold; keep diagonal Run continuation. Verify all four sides through actual input and return to control.|Sol · Shell, real-clip tests, Browser|
|48|**M10-07/transit — CPU transit policy**|—|M10-08, H-04|CPU follows or waits for an opponent leaving/entering the ring through the reviewed transits.|Sol · Shell, headless scenarios, Browser|
|49|**DIR-04 — Ring-out rules**|—|DIR-03, H-04|Implement DIR-01's ring-out/count-out rules, or record that the match type has none. Verify count boundaries and one result.|Sol · Shell, fixed-tick tests, Browser|
|50|**H-05 — Apron travel packet**|—|H-01, H-03|Resolve facing, tangential input and corner traversal with per-side transforms and clip evidence. Specify the corner handoff and climb entry before coding.|Claude or Gemini (Blender) · Blender, Shell, movement spec|
|51|**H-06 — Apron movement**|—|H-02, H-04–05 resolved|Implement continuous adjacent-apron travel and focus/facing behavior. Verify each corner in both directions and the held-Run climb request, keeping unknown climb resources gated.|Sol · Shell, Browser, boundary tests|
|52|**M10-07/apron — CPU apron policy**|—|M10-08, H-06|CPU apron travel and decisions within the reviewed apron states.|Sol · Shell, headless scenarios, Browser|
|53|**H-07 — Corner/apron lock-up packet**|—|Existing front/back packets, H-02|Identify one lock-up family at a time: setup, positioning, release, reversals and required move resources. Measure actor/receiver placements and classify unresolved selectors.|Claude or Gemini (Blender) · Blender, Shell, source-packet template|
|54|**H-08 — Corner/apron lock-up integration**|—|H-07 resolved|Integrate only the reviewed family, preserving input priority, clocks, paired guards and end dispatch. Verify grab→move/release→control in its real location; repeat for the second family.|Sol · Shell, real clips, Browser|
|55|**M10-07/corner — CPU corner/apron lock-up policy**|—|M10-08, H-08|CPU uses the integrated corner/apron lock-up families.|Sol · Shell, headless scenarios, Browser|
|56|**H-09 — Tree-of-woe and corner pick-up packet**|—|H-07|Resolve state 52's strength/timing/recovery and the pick-up's 24/52 corner outcomes. Deliver numeric playbacks, placement and context/branch conditions.|Claude or Gemini (Blender) · Blender, Shell, recovery/pick-up packets|
|57|**H-10 — Corner recovery integration**|—|H-08–09 resolved|Complete `H-10/tree-of-woe` for state-52 recovery, then `H-10/pick-up-corner` for the corner pick-up endings in a fresh session. Each returns to valid control without unregistered leaves.|Sol · Shell, real-clip tests, Browser|
|58|**H-11 — Climb/perch packet**|—|H-05, H-02|Verify climb/cancel/perch resources, origin-dependent return placements, target snapshots and maximum-perch timing. Preserve the agreed A/B/Run handoff and R cancellation semantics.|Claude or Gemini (Blender) · Blender, Shell|
|59|**H-12 — Climb/perch handlers**|—|H-06, H-11 resolved|Implement one origin at a time (ring, then apron). Test release-to-jump, button handoff, the 150-update limit and R cancel to the origin before an aerial begins.|Sol · Shell, boundary-timing tests, Browser|
|60|**H-13 — Dive packet**|—|H-11, R-15|Resolve one dive family at a time: aim, landing, miss and the handoff into R-15's cover. Identify actual gameplay clocks and release/kick-out selection.|Claude or Gemini (Blender) · Blender, Shell, ground-placement evidence|
|61|**H-14 — Dive integration**|—|H-12–13 resolved|Implement the reviewed focused-target dive family with launch-time target/aim snapshot, landing, miss and recovery. Verify real input and location/end-code transitions; repeat for other supported origins.|Sol · Shell, real-clip tests, Browser|
|62|**H-15 — Dive-to-cover handoffs**|—|H-14, R-16|Wire supported dive→cover handoffs into R-16's cover with the reviewed approaches. Verify kick-out, rope break and defeat callbacks under DIR-02's count.|Sol · Shell, mat tests, Browser|
|63|**M10-07/climb-dive — CPU climb and dive policy**|—|M10-08, H-15|CPU climbs, perches, dives and covers within the reviewed families.|Sol · Shell, headless scenarios, Browser|
|64|**H-16 — Whip/rebound packet**|—|H-02, existing lock-up contracts|Trace throw/reversal/catch/crash resources and decide when a whipped runner regains voluntary stopping controls. Define the lock-up whip option and document whipper/runner flags and RNG/input timing.|Claude or Gemini (Blender) · Blender, Shell, MOVEMENT/REVERSALS|
|65|**H-17 — Whip throw/reversal**|—|H-16 resolved|Implement only initiation and the reversal into forced running, with numeric resources and paired scheduling checks. Stop at explicit unimplemented catch/crash boundaries until H-18.|Sol · Shell, deterministic real-clip tests|
|66|**H-18 — Whip rebound/catch/crash**|—|H-17, reviewed H-16 outcomes|Integrate one outcome per session, including 21/22 crashes and agreed control restoration. Exercise rope and corner outcomes with input and check return to control.|Sol · Shell, Browser, deterministic sequences|
|67|**M10-07/whip — CPU whip policy**|—|M10-08, H-18|CPU whips, reverses and follows up within the reviewed outcomes.|Sol · Shell, headless scenarios, Browser|
|68|**H-19 — Carry packet**|—|Existing lock-up contracts, H-02|Identify one carry family: setup/loop/movement/release/counter resources and location constraints. Deliver paired root/placement evidence and exact missing rules.|Claude or Gemini (Blender) · Blender, Shell|
|69|**H-20 — Carry integration**|—|H-19 resolved|Wire the reviewed carry family without separate partner movement or duplicate turns. Verify release/counter/rope behavior; repeat only for another reviewed family.|Sol · Shell, real-clip tests, Browser|
|70|**M10-07/carry — CPU carry policy**|—|M10-08, H-20|CPU uses the integrated carry families.|Sol · Shell, headless scenarios, Browser|
|71|**H-21 — Positional taunts**|—|H-06, H-12, existing M6|Wire apron slot 234, then top-rope slot 233 using reviewed location/chooser triggers and interruption/effect rules (winner 235 is DIR-03's). Test Full→Special! and one-time effect dispatch.|Sol · Shell, Browser, taunt tests|
|72|**H-22 — Positional browser gate**|—|Each completed H family, DEV-12|Extend F/DEV coverage one family per session, with real input, exact transforms, clock/effect assertions, screenshots and request/error checks. Close M9 only when the chosen scope has no missing required region/state/selector.|Terra · Browser, Playwright; Claude or Gemini instead when a family needs Blender comparison|
|73|**M10-09 — Full-scope CPU readiness**|—|H-22, every M10-07 row|Re-run the seeded human-vs-CPU and CPU-vs-CPU scenarios across every supported location: legal actions, no stuck states, repeatable ends. Record the CPU's final supported scope.|Astra · Shell, scenario runner, Browser/Playwright|

### Phase 7 — Roster-wide completion

Pull an R-13 batch forward when an earlier step is blocked by a missing file or
source table.

|#|Step|Status|Needs|Session output and completion check|Recommended model · tools|
|---|---|---|---|---|---|
|74|**R-07 — Giant substitutions packet**|—|Existing ordinary/chained grapples|Review one giant substitution family and its 159–162 resources/receiver placements per session; specify availability, chooser and reversal behavior without guessing capability bits.|Claude or Gemini (Blender) · Blender, Shell|
|75|**R-08 — Giant integration**|—|Matching R-07 packet resolved|Load and wire only the reviewed family; test ordinary vs. giant paths, shared scheduling and recovery with real resources.|Sol · Shell, real-resource tests, Browser|
|76|**R-13 — Remaining numeric/source batch**|—|Current identity/timing/source inventories|Resolve at most five missing files or one source-table contract per session (including 17524's timing, movement-style decoding, end-flag semantics or engine damage tables). Record provenance and unresolved IDs; an absent source is a documented result, not permission to invent it.|Astra · Shell, GLB/CSV scripts, primary-source research; Claude or Gemini instead when the batch needs Blender|
|77|**R-14 — Integrate reviewed data batch**|—|Matching R-13 contract resolved|Apply the narrow adapter/catalog/rule change and test actual consumers. Preserve reference exports, no-animation sentinels, empty continuation slots and strict missing-data errors.|Sol · Shell, inventory/schema and consumer tests|

### Phase 8 — Feature-gated persistence

Persistence S1–S3 is implemented and must be preserved. These steps wait for
their features; a session that reaches one with its gate unmet stops and asks
the user.

|#|Step|Status|Needs|Session output and completion check|Recommended model · tools|
|---|---|---|---|---|---|
|78|**S4-01 — Created-wrestler contract**|—|A Create-a-Wrestler feature|Define editable identity/profile/moveset/image data and versioning. DEV's AKI fixture is not a full creation system.|Astra · Shell, existing schemas/storage contract|
|79|**S4-02 — Created-wrestler persistence**|—|S4-01 plus actual creation UI|Extend the existing repository/schema/archive for that contract, one data family per session; verify save/reload and clean-profile backup restore.|Sol · Shell, IndexedDB/archive tests, Browser|
|80|**S5-01 — Mode progress contract**|—|DIR-03 plus an implemented mode|Define that mode's progress/unlock events, IDs, commit and retry rules; do not invent unlock conditions before the mode exists.|Astra · Shell, mode/director/storage specs|
|81|**S5-02 — Mode progress persistence**|—|S5-01 resolved|Implement one mode's versioned progress and idempotent result commit in the existing repository; verify retry and backup/restore.|Sol · Shell, repository tests, Browser|

## Evidence contract and implementation boundaries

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

For an ordinary-grapple packet specifically, the missing contract must address `GrappleOptions.contacts`
(joint/radius/reach definitions, candidate order and target eligibility),
`lockup` (numeric playbacks, variants and six-update positioning plan) and
`release` (both playbacks and selection conditions). `null` means missing
geometry; `[]` means a verified search with no contact. Blender contact fits
cannot establish the gameplay search policy.

Use a single implementation owner for a step. If the user requests parallel
work, assign separate evidence/code files or worktrees and integrate one reviewed
packet at a time. Keep the simulation plain TypeScript, CSV/asset adapters in
`src/data/`, Babylon in the renderer and persistence outside combat.

Do not edit reference roster/CSVs, promote fixture selectors into production,
broaden strike eligibility from state registration, or fabricate state/slot/
clip identities. Preserve `UNVERIFIED` markers on approved stand-ins. Record
new approvals once and link them; do not re-ask the already settled rules.

`dist/` and `node_modules/` are tracked. Build outside them, for example:

```sh
npm run typecheck
npx vitest run --maxWorkers=2
npx vite build --outDir /tmp/vpg-integration-build --emptyOutDir
npm run test:browser:combat
```

A command list is not a pass report. Compare failures with the handoff's dated
baseline, record exact tested worktree/revision, and distinguish mocked pads,
physical hardware, real clips, skeletons, skinned meshes and browser evidence.
Run persistence/browser suites when mappings/audio/settings formats change;
avoid the `test:browser` wrapper's default tracked-`dist` build by building to
a temporary directory and pointing the production browser server there.

## Historical package checkpoints

These dated notes preserve the old package sequence and model assignments.
The current queue above supersedes their **Next** recommendations. Full
implementation/evidence checkpoints remain in decision-log §§22–39.

**Status 2026-10-27:** package A's integration gate has passed
([decision log §22](combat/IMPLEMENTATION-DECISIONS.md#22-counter-handoff-validation--2026-10-27)).
The handoff jump is authored in the source clips, and the test now checks it
exactly; the full suite (431), typecheck and a temporary build pass. A's
Blender evidence is done
([§23](combat/IMPLEMENTATION-DECISIONS.md#23-blender-handoff-check--2026-10-27)):
the 15023 hold's overlap at P2 is an accepted known limitation. Browser
validation (F) stays open. Next: B (Opus) and C (coding). The original
2026-10-26 starting point is recorded in decision-log §21.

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
