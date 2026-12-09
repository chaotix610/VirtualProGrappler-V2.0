# Virtual Pro Grappler

![Virtual Pro Grappler](assets/ui/textures/artwork/vpg-box-art.png)

![Babylon.js](https://img.shields.io/badge/Babylon.js-9.x-gray?logo=babylondotjs)
![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?logo=vite&logoColor=white)

Virtual Pro Grappler is a professional wrestling game and engine inspired by the AKI-era N64 wrestling games: WWF No Mercy, Virtual Pro Wrestling 2, WCW/nWo Revenge, and related titles.

The project is currently in an early engine and tooling phase.

## Contents

1. [Code Tour](docs/CODE-TOUR.md)
2. [Project Structure](#project-structure)
3. [Current State](#current-state)
4. [Menus and Tools](#menus-and-tools)
   1. [Game Menus](#game-menus)
   2. [Control Mapper](#control-mapper)
   3. [Arena Viewer](#arena-viewer)
   4. [Arena Editor](#arena-editor)
5. [Getting Started](#getting-started)
6. [Development Commands](#development-commands)

If you are reading the project to learn game development, start with the
[code tour](docs/CODE-TOUR.md). It links the source comments to the input,
fixed-tick combat, animation, rendering, UI, persistence, and testing flows.

## Project Structure

The project is organized by responsibility. Domain-specific resources use the
same categories across the `data/`, `assets/`, and `docs/` trees where
possible.

```text
.
├── src/                  Application and game-engine source code
│   ├── audio/            Menu music and sound playback
│   ├── data/             Data loading, catalogs, stores, and asset paths
│   ├── game/             Runtime game systems and virtual controller logic
│   ├── renderer/         Babylon.js scenes, arena loading, and rendering helpers
│   └── ui/               Vue components for menus, controls, and arena tools
├── data/                 JSON definitions and schemas used by the application
│   ├── animations/       Animation metadata
│   ├── characters/       Character definitions
│   ├── combat/           Moves, move slots, and combat configuration
│   ├── environments/     Stages, arenas, and props
│   ├── reference/        Temporary No Mercy research inputs (roster and CSVs; do not edit)
│   ├── schemas/          JSON Schema files for validating data
│   ├── settings/         User-facing and application settings
│   └── ui/               Menu and interface definitions
├── assets/               Models, textures, audio, and other runtime resources
│   ├── animations/       Move, shared, and unidentified animation assets
│   ├── characters/       Character models and related resources
│   ├── combat/           Combat-related resources
│   ├── environments/     Arena, stage, and prop resources
│   ├── settings/         Settings-related resources
│   └── ui/               Fonts, audio, controller textures, and artwork
├── docs/                 Design notes and implementation documentation
│   ├── animations/       Animation catalog and workflow notes
│   ├── characters/       Character cleanup plan and skinned-renderer rig packet
│   ├── combat/           Combat, movement, moves, and reversal specifications
│   ├── settings/         Save-system plan and storage contract
│   ├── HANDOFF.md        Current status and next steps
│   └── resource-layout.md
├── tests/                Vitest tests for data, controls, catalogs, and systems
│   ├── combat/           Combat engine, data adapters, and preview tests
│   ├── save/             Save repository, migration, image, and backup tests
│   ├── browser/          Playwright production-build persistence checks
│   └── browser-combat/   Playwright development combat/WebGL gate
├── tools/                Vite development-server extensions and tooling
├── index.html            Vite application entry HTML
├── package.json          npm scripts and dependencies
├── vite.config.ts        Vite configuration
├── vite.combat.config.ts Isolated development config for the combat gate
├── vitest.config.ts      Vitest configuration
├── playwright.config.ts  Playwright browser-test configuration
├── playwright.combat.config.ts  Development combat-test configuration
└── tsconfig.json         TypeScript configuration
```

`data/` contains structured definitions that can be validated and edited as
JSON. `assets/` contains the files those definitions reference, such as
textures, audio, models, and animations. The app is built from `src/`, while
`docs/` records the conventions and design work behind the data and systems.

`dist/` is the generated production build and `node_modules/` contains npm
dependencies; neither is source code that should be edited directly. Both are
currently committed to Git, so builds and test runs change tracked files; see
the [handoff's Git note](docs/HANDOFF.md#validation-and-session-notes).

## Current State

Reviewed **2026-11-29**. Start a future session with the
[project handoff](docs/HANDOFF.md): current milestone status, verified baseline,
file map, remaining explicit gaps and next directions. All ten combat work
packages (**A–J**) plus **Wave 1–3** milestones in the
[agent implementation plan](docs/IMPLEMENTATION-PLAN.md) are complete. The six
combat documents specify intended behavior; their state lists still include
unimplemented or hook-gated handlers beyond the completed vertical slices.

Wave 4 Stage 1 adds shared configuration menus, the native 19-bone character
creation and moveset editing core, and per-save wrestler persistence. Stage 2
connects Character Editor and Production Singles to that foundation.
[Wave 4 checkpoint](docs/combat/IMPLEMENTATION-DECISIONS.md#38-wave-4-stage-1c-wrestler-persistence--2026-11-29)

What runs today:

- **Production Singles Mode (`Multi Play → Exhibition` & `Single Play → Single Match`):**
  playable 1 vs. 1 matches with all **23 audited skinned wrestlers** (legal
  mirrors, lazy 3D roster preview), P1 Human / P2 CPU (`Easy / Normal / Hard`)
  or explicitly assigned **Controller 2** + optional **CPU vs. CPU** watch mode,
  all **9 visible bundled arenas** across all 3 approved stage alignments (`RAW is
  WAR` `B2`, `Royal Rumble` `B2-RR`, `Monday Nitro` `B2-NITRO`) plus **saved
  custom arenas** with leased imported textures, full rules/start configuration
  (Pinfall, Submission, Count-out `10/20/Off`, KO, Time Limit, Rope Break,
  Pre-Bell Intro, Winner Taunt), live pause/rejoin/camera/audio controls,
  sanitized asset/gap recovery, and compile-time removal of dev launchers from
  production builds.
- A data-driven main menu built from `data/ui/main-menu.json`.
- A single main menu with Multi Play, Single Play, and Commissioner submenus.
- Arena Viewer, Arena Editor, Controls and Save Data share Retropix typography,
  controller hints and preview styling. [Configuration Menus](docs/ui/configuration-menus.md)
- A Commissioner Controls screen supporting **P1–P4 independent player slots**,
  per-slot device assignment (`P1` Keyboard & Mouse default; `P2–P4` gamepad-only
  with explicit disconnect rejoin and Standard Gamepad defaults), isolated device
  capture, per-slot JSON export, and automatic browser persistence (**Workspace v5
  / Format v4** with v1–v4 save and v1–v3 `.vpg` backup compatibility).
- UI button texture support for D-pad, control stick, C-buttons, A, B, Z, Start, L, and R.
- An Arena Viewer selection screen with arena preview images.
- Babylon.js arena loading only after an arena is selected/opened.
- Arena Viewer camera controls for rotate and zoom.
- Arena definitions under `data/environments/arenas`.
- An Arena Editor with stage and compatible arena-part selection, texture and color editing, and a live 3D preview.
- Arena Editor saves custom copies into the selected local save in IndexedDB,
  including production builds, and retains unfinished recovery drafts.
- Arena texture slots accept imported PNG/JPEG images, re-encoded into the
  selected save's image library and included in backups.
- Commissioner → Options → Save Data manages local saves and imported images,
  downloads/restores `.vpg` backups and configures reminders on the explicit
  Exit action.
- Layered menu music and menu sound cues.
- Vite build/dev tooling and Vitest test setup.
- A development **Match Dev Tool** (root Main Menu action or `?match=1` in dev)
  running **Steve Austin (P1) vs. AKI Man (P2)** inside the B2-aligned bundled
  **RAW is WAR** arena with skinned 3D meshes, render-only N=3 cross-clip pose
  blending, `0.01`-normalized per-model hit radii, split character/arena
  lighting, elevated hard-cam presets + dev orbit toggle, P1 Start pause freeze,
  Opponent Control (`Idle` / `Controller 2` / enabled `CPU` with session-only
  `Easy / Normal / Hard` difficulty), authoritative **Match Director** singles
  officiating (match clock, 12-update referee approach + `1/2/3` pin counts,
  AKI shared 10/20 count-out warnings, KO/time-limit/draw arbitration, official
  bell/count/result audio cues, and optional detached slot-`235` winner
  presentation), independent Sound Effects & Background Music controls with
  token-scoped audio ownership, Participant HUD, 9 selectable read-only Dev
  Outputs panels, named-gap diagnostics, deterministic Reset, and confirmed Exit.
- A development combat sandbox (`?combat=1` in dev) with a fixed 30 Hz tick,
  seeded PCG32, four virtual pads, Single-pad plus **Local multiplayer (2)**
  (with P2 `Idle / Controller 2 / CPU` + `Difficulty` in full strike preview)
  and **Local multiplayer (4)** modes, input histories, HFSM transitions (**79
  registered leaves**), controllable ring/apron/floor locomotion, and a
  **Babylon.js skinned-mesh combat renderer** driving all 23 Austin-rig
  character GLBs (including rebuilt `aki_man.glb`) via skeleton-exact
  `0.01 m/unit` Form L local-channel retargeting, render-only N=3 cross-clip
  pose blending, normalized per-model hit radii with deterministic pause-and-commit
  live model swaps, key+fill PBR lighting, P1–P4 badges, per-player skeleton
  fallback, and `Body.pose`-truth `Debug skeleton` / `Hit bounds` / `Focus lines`
  overlay toggles (verified to **0.562 µm** max joint error in Chromium/WebGL
  across **43/43** combat WebGL tests, **15/15** production Chromium
  persistence/multiplayer tests, and **902/902** unit tests across 55 files).
- A combat data inspector for resolved numeric slots, masters, records, timing
  and GLB joint samples, including explicit reports of source-data gaps.
- A strike/combat preview supporting weak/strong/running strikes, guard,
  reviewed paired strike counters (`180` parry → Austin Punch; `15020/15021 → 15022/15023`
  submission hold), front, back (`11909–11912`), and mat-side corner
  (`11913/11914` front, `11917–11920` back) lock-ups with on-demand moves,
  immediate defender-owned back reversals (`84/85/162`), `t9` front/corner
  reversals (including `131/133` → new actor's slot `85`), and re-based
  break-offs, standing grapple defense (`107`) and front-only paired grab
  counters (`108/109`, `11858/11859` → `48/51`), voluntary running
  Roll/Cartwheel (`6`, slot `208`) and running-`L` duck-around (`11850 → 11851`),
  live condition/Spirit/ring, apron & top-rope taunts, and full repeatable
  recovery (`49` lying table, `50/51/52` stun chains, two-phase `79` get-up).
- Integrated mat gameplay: `12168` ground setup (`70/71`) into 4 Blender-verified
  Austin/Rock ground moves on-demand (`236`, `238+319`, `240`, `246+322`),
  4-approach `groundDrag` (`12326–12355`, `C-Left` entry → `continueWith` loop →
  look-ahead rope stop & let-go returning to `70/71` kneel), 4-approach rollovers
  (`54/55`), 4-approach manual pins (`68/69` with `entry → hold → kick-out/release`),
  authoritative `MatchDirector` pin/submission officiating (including directed
  immediate `74/75 → 48/49` release), immediate submission release (`72/73`),
  `UNVERIFIED` `submissionCrawl = () => false` escape-mash stand-in, and approved
  M8 conflict rules C1–C4. State `153` roll-away and unreviewed ground moves stay
  explicitly gated.
- Integrated ring-position gameplay (Milestone 9 Increments 1–3): six `C-Up`
  ring/apron/floor transits (`110/111`, re-based via `AnimationPlayer.continueWith`),
  inward-facing `11745` 1D apron track with L-path corner continuation and
  outside floor walls, running slide-in (`155` → `11853`), whipped floor wall
  crashes (`21`, `12005 → 12004/12003` with type-3 roll & type-4 stun),
  over-the-top-rope falls (`112`, `12143/12144` ring → floor), corners
  (`23/24`), Irish whips (`11/12 → 3 → 4` rebounds & counters `25/26`),
  turnbuckle climbs (`10`) / perch (`12092`) / climb-downs / dives (`256–271`) /
  taunts (`233/234`), tree of woe (`62/63 → 52`), apron lock-ups (`kind-8`
  `11921–11924` & `kind-4` `11925–11928`, apron attempts `11902/11903`, slots
  `145–152` & immediate `148/152` counters), and shared apron grapples
  (`134/135`, `156/157` slot `154`).

- Multi Play → **Exhibition** (`Single Match` live; Tag/Triple Threat/Handicap/Cage Planned) and Single Play → **Single Match** launch playable production 1 vs. 1 matches (Championship and Survival stay clearly signaled as Planned). Options contains Save Data with Exhibition W-L-D & match-history summaries.

The save foundation, arena backups, imported textures, wrestler persistence and
**S5-alpha Exhibition progress** (**S1–S4 + S5-alpha**, **Workspace v5 / `.vpg` Format v4**)
are implemented and verified in Chromium. Startup creates a local save and
migrates legacy workspaces cleanly (`v1–v4 → v5` on `DATABASE_VERSION = 2`).
Global preferences stay the same when switching saves; custom arenas, recovery
drafts, imported images, wrestlers, bundled wrestler edits and Exhibition W-L-D / bounded 50-match history belong
to the selected save (with non-blocking `Retry Saving` on write failure,
excluding `CPU vs. CPU`, dev tools, and abandoned runs). One tab owns durable
writes; other tabs or blocked storage use a labeled temporary session with
backup export available. See the
[storage contract](docs/settings/save-storage.md),
[save-system plan](docs/settings/save-file-plan.md), and
[Persistence S4/S5 specification](docs/settings/PERSISTENCE-S4-S5-SPEC.md).
Character Editor and the custom wrestler roster in Singles are Stage 2 work.
Championship and Survival progression are Full S5 work.

Combat implementation follows [HFSM-BLUEPRINT.md](docs/combat/HFSM-BLUEPRINT.md)
(§10 build order) and the
[implementation decisions](docs/combat/IMPLEMENTATION-DECISIONS.md) (§1 settled
rules, §4 open gaps, §§5–36 dated checkpoints). Blender 5.0.1 source-evidence
packets under `docs/animations/` and `docs/characters/` document the reviewed
placements, timing stand-ins, multi-stage arena alignments (`RAW is WAR`,
`Royal Rumble`, `Monday Nitro`), Austin-rig retargeting, cross-clip blending,
and ground-drag/mat-gap continuity measurements.

Open **Match Dev Tool** (`?match=1` in dev) or **Combat sandbox** (`?combat=1`
in dev) from the development root menu shortcuts (both are compiled out of
production builds via `import.meta.env.DEV`). The sandbox's seed reset,
pause, and single-update controls expose the tick order and virtual pad words.
Choose **Load ring locomotion** to test ring/apron/floor movement, transits,
focus and rebounds, **Inspect combat data** to inspect resolved slots and sample
clips, or **Load strike preview** to drive the full 79-leaf combat sandbox
(The Rock, Steve Austin, Undertaker, Kane). Unsupported variants and unreviewed
placements stop with an explicit named gap instead of guessing; Reset restarts
the probe.

Wave 3 baseline, **2026-11-29** (`chaotix610/coordinate-project-implementation`):
**1,052** passing unit tests in **61 files**, `npm run typecheck`, a temporary
production Vite build outside tracked `dist/` (verified zero dev chunks and zero
eager Babylon/combat/roster modules in the entry graph), **22/22** passing
production Chromium/WebGL tests (all 15 S1–S3/multiplayer + 4 Production Singles
+ 3 S5-alpha progress tests), and **43/43** passing real-input development
Chromium/WebGL combat tests (`npm run test:browser:combat`; recorded in the
[handoff](docs/HANDOFF.md#validation-and-session-notes)). Character Editor,
Championship/Survival + Full S5, multi-man/tag rules, `BLEND-D9`
posture-flip / paired push-out triage, and remaining source-evidence combat
slices remain future work.

## Menus and Tools

### Game Menus

The main menu is data-driven from `data/ui/main-menu.json`. It currently
contains three branches:

- **Multi Play** contains the planned multiplayer match and event modes.
- **Single Play** contains the planned single-player modes.
- **Commissioner** contains Options, Arena Viewer, Arena Editor, and Controls.

Use the D-pad or keyboard to move through a menu, A to select, and the mapped
B input to go back. Press Z to open the information panel for the selected
item; press Z or B again to close it. Menu input also works with a configured
gamepad, and mouse selection is supported where a menu item is visible. The
Multi Play and Single Play destinations currently display their menu entries
but do not launch playable modes.

### Control Mapper

Commissioner > Controls opens an interactive Nintendo 64-style controller
layout and a list of every bindable control. Select a controller button from
the diagram or list, then press the keyboard key, mouse input, gamepad button,
or control-stick direction that should activate it.

The mapper detects conflicts before replacing an existing binding. Bindings
are saved automatically in IndexedDB, so they remain available when the
app is reopened in the same browser. Use **Reset Defaults** to restore the
default mapping, **Export JSON** to download the current mapping, and **Back**
to return to Commissioner.

### Arena Viewer

Commissioner > Arena Viewer lists the arena definitions available under
`data/environments/arenas` and shows a preview image for the selected arena.
The list combines bundled arenas with the selected save's custom arenas.
Choose an arena to load its Babylon.js scene. Once loaded, use W/A/S/D or the
mapped stick and C-button directions to orbit the camera, and I/K or the
mapped camera controls to zoom. Press the mapped B input to close the 3D view and
return to the arena list.

The viewer loads the Babylon.js scene only after an arena is opened. If an
arena has incomplete or incompatible resources, warnings are shown in the
viewer overlay while the rest of the scene is still available for inspection.

### Arena Editor

Commissioner > Arena Editor lets you edit an existing arena or clone it into a
new arena definition. The editor provides controls for:

- arena identity, display name, and preview image;
- stage selection and compatible floor, barricade, and outer-arena parts;
- arena texture selections; and
- color tints and tint strength for supported material slots; and
- **Import image…** on each texture slot, which adds a PNG or JPEG to the
  selected save's library and applies it to that slot.

A Babylon.js preview updates as the draft changes. Use the camera controls to
inspect the result, **Refresh** to rebuild the preview, and **Save** to commit
the arena to the selected local save. Selecting a bundled arena creates a copy
with a distinct editable ID. Existing custom IDs stay fixed; clone an arena to
use a different ID. Unfinished drafts recover after reload and stay separate
from playable arena definitions. **Discard draft** explicitly removes recovery.

Imported images are decoded and re-encoded: orientation is applied, metadata
such as location is removed and anything over 2048 px per side or 4 MiB is
scaled down. A save holds up to 64 images and 64 MiB. Any imported image can be
used on any texture slot, and the same image can dress several arenas.

Saving works in development and production. Use **Commissioner → Options →
Save Data** to download a portable backup, restore one, switch/rename/delete
saves, delete custom arenas, or import and delete imported images. An image
cannot be deleted while an arena or the recovery draft uses it. Backups carry
the whole image library, so a restore needs none of the original files.
Restore defaults to a new local save and leaves global controls/audio alone
unless selected. Use **Exit** on the main menu to flush changes and optionally
download a backup before ending the session.

The development-only `/__arena-editor` endpoint remains available for explicit
repository authoring through `saveRepositoryArena` in `src/data/arenaStore.ts`.
Player Save never writes source files. Repository authors must avoid introducing
bundled IDs that collide with existing user records.

## Getting Started

Use Node.js 22.12 or newer and npm.

```sh
npm install
npm run dev
```

Open `http://localhost:8080` (Vite reports an alternate port if 8080 is occupied). Open Commissioner to access Controls, Arena Viewer, or Arena Editor.

## Development Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` / `npm run serve` | Start the local Vite dev server. |
| `npm run preview` | Serve the production build locally. |
| `npm run typecheck` | Check Vue and TypeScript types. |
| `npm run build` | Check types and build the app into `dist/`. |
| `npm test` | Run the Vitest suite once. |
| `npx vitest run tests/controls.test.ts` | Run only the controller and menu-input tests. |
| `npm run test:watch` | Run Vitest in watch mode during development. |
| `npm run test:browser` | Build and run production persistence tests in Chromium. Install its browser first with `npx playwright install chromium`. |
| `npm run test:browser:combat` | Run the development-only combat input/WebGL gate in Chromium. |

Vitest runs in Node and covers controller rebinding, catalogs, combat, save
transactions/queues/migration, image import/library rules and archive
validation. Playwright separately checks real IndexedDB, menu input, arena
save/reload, imported textures, backup/restore and arena WebGL loading in a
production build. Its combat target serves the development sandbox separately
and exercises real input, reviewed paired transforms and strict missing-data
stops. Neither target validates skinned-character alignment.

Resource folders are organized by game domain in parallel `data/` and `assets/`
trees. See [the resource layout guide](docs/resource-layout.md) for paths,
shared arena resources, and conventions for future characters and animations.
