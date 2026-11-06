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
│   ├── characters/       Character documentation (empty locally; not in Git)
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

Reviewed **2026-10-26**. Start a future session with the
[project handoff](docs/HANDOFF.md): current milestone status, source blockers,
file map, validation baseline and ordered next steps. The
[agent implementation plan](docs/IMPLEMENTATION-PLAN.md) divides upcoming work
between Sol integration and Blender-enabled Opus evidence review. The six combat documents
specify intended behavior; their state lists include handlers not yet built.

What runs today:

- A data-driven main menu built from `data/ui/main-menu.json`.
- A single main menu with Multi Play, Single Play, and Commissioner submenus.
- A Commissioner Controls screen with remappable keyboard, mouse, gamepad button, and stick direction bindings, saved automatically in browser storage.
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
- A development combat sandbox with a fixed 30 Hz tick, seeded PCG32, four
  virtual pads, input histories, HFSM transitions and controllable ring locomotion.
- A combat data inspector for resolved numeric slots, masters, records, timing
  and GLB joint samples, including explicit reports of source-data gaps.
- A strike preview with weak/strong and running attacks, guard, paired counter
  handlers, standing grapple defense (`107`), voluntary running Roll/Cartwheel
  (`6`, slot `208`), live condition/Spirit/ring taunts and effect-dispatch counts;
  missing selectors pause the preview.
- Mat handlers for ground grapples (`70/71`), rollovers (`54/55`), pins
  (`68/69`), submissions (`72/73`) and pin-type holds (`74/75`), including
  escape timers, wrench damage and defeat callbacks. These are wired into the
  preview, but setup/release/crawl selectors and the referee count remain hooks.

Multi Play and Single Play submenus are navigable, but their game modes are not implemented yet. Options currently contains Save Data. There are no playable wrestling matches yet.

The save foundation, arena/backup and imported-texture milestones **S1–S3 are
implemented**. Startup creates a local save and migrates legacy controls/audio
once. Global preferences stay the same when switching saves; custom arenas,
recovery drafts and imported images belong to the selected save. One tab owns
durable writes; other tabs or blocked storage use a labeled temporary session
with backup export available. See the
[storage contract](docs/settings/save-storage.md) and
[save-system plan](docs/settings/save-file-plan.md). Created wrestlers and
progress are integrated with their future features (S4–S5).

Combat implementation starts with [HFSM-BLUEPRINT.md](docs/combat/HFSM-BLUEPRINT.md),
especially its build order (§10). The
[kickoff decisions and open questions](docs/combat/IMPLEMENTATION-DECISIONS.md)
record the agreed input/movement rules, milestones 1–3 file plan and data-loading
gaps. The tick/input foundation, ring locomotion, live condition/Spirit/ring
taunts (milestone 6) and lock-up/grapple reversals and defenses (milestone 7) are
implemented under `src/game/combat/`. Strike, reaction, guard and counter handlers
are wired into the development sandbox. A Blender review supplied visually inferred
placement for 19 of the preview roster's 20 strike-counter receiver files.
The user-approved 15021 overlap compromise and derived 15023 hold placement
are in the catalog, and their real-clip handoff passes headlessly and through
real virtual-pad input in automated development Chromium/WebGL (see the
[placement review](docs/animations/strike-counter-placement-review.md)).
The grappling and reversal modules register the solo attempt (80), lock-up
(81/82), paired move (85/86) with `t9` front-reversal swaps, grapple block (107),
paired grab counter (108/109) and running Roll/Cartwheel (6), with numeric move
selection, pick clocks, reversal rolls/variants and release hooks.
Headless fixtures supply the missing contact, positioning, release and grab-counter
placement rules; the preview reports those gaps before creating a lock-up or grab
counter. Milestone 5 remains incomplete while those source rules and recovery
selectors are missing.
The timer/recovery module implements stun/get-up formulas, sampled-input
mashing and handlers 49–52, 79 and 153. Required hooks report missing animation
and recovery choices, so the sandbox still pauses at those handoffs.
Milestone 8's mat core now implements ground move selection and Spirit-only
reversals, pin kick-out and submission escape timers, 31-update wrench damage,
tap-out checks and rope-contact checks. Its fixture tests exercise these paths;
missing production selectors and unresolved cross-spec questions keep the
milestone incomplete. The director and CPU remain hooks.

Open **Combat sandbox** from its development shortcut or append `?combat=1` to
the development URL. Its seed reset, pause and single-update controls expose
the tick order and virtual pad words. Choose **Load ring locomotion** to walk,
run, cycle focus and rebound off the ropes. **Inspect combat data** opens the
roster/slot inspector and loads selected clip samples on demand. Outside-ring
movement, climbing and dives are reserved for milestone 9.

**Load strike preview** loads the first four roster profiles. Tap/hold B chooses
weak/strong strikes; D-pad/A select variants; R guards while standing; B strikes
while running; tilting the stick taunts (27, or 28 toward a corner; holding down
10 updates kneels via 12168). Tap/hold A starts a weak/strong grab, pausing at its first
contact query until the grab geometry is supplied. A+B during an ordinary grab
follows the strike path; the ground chooser supports Special! steals when
its required setup is supplied.
Switch the Human pad to control another wrestler. Debug skeletons
use AKI Man hit bounds. The preview runs milestone 6's live health, max health,
joint stamina, held-limb hurt locomotion/guard, bleeding/KO, Spirit/Special! and
taunt states, displaying per-wrestler condition values in the pad cards. Automatic linked strikes retain their
selected moveset and use the normal hit test. The preview pauses at state 49/51
after a linked strike resolves, or at a later hold/positional handoff. Mat
recovery selectors still need source data. Available hold continuations now
play through the mat module; pins require a referee count, and ground setup,
rollover, submission crawl and hold-release choices still report missing inputs.
Standing A routes to a ground grapple less than 100 units from the focused
lying opponent in the same area; C-Left requests a rollover there. The preview
pauses at their missing selectors.
Lock-up timing/positioning/release selectors are also required inputs. The pause
message names the missing choice. Reset restarts it.
Counter playback uses the catalog's reviewed
placement; missing receiver placement is reported explicitly. The approved
15021/15023 counter plays into its hold with real clips; its handoff test
checks the clips' authored pose jump exactly. The separate combat browser gate
also checks the reviewed parry and hold transforms, one-time counter effects,
strict missing-grab boundary and absence of runtime/network failures.

Current integrated baseline, **2026-11-04**: **438** passing unit tests in
**35 files**, including the package-C grapple-resource audit. Typecheck and a
temporary-output production build pass. The separate package-F development
Chromium gate also passes; validation details are recorded in the
[handoff](docs/HANDOFF.md#validation-and-session-notes).
Arena save/reload/clean-profile restore,
imported textures and WebGL loading pass in Chromium. The combat renderer gate
proves debug-skeleton playback, not skinned-mesh alignment. Milestones 1–3, 6
and the milestone-7 reversal slice
are implemented; 4, 5 and 8 remain incomplete. Ring-position handlers and
apron/top-rope taunts follow with milestone 9; winner taunts, CPU and director
behavior await their specifications/integration.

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
