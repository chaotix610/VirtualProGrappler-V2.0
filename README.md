# Virtual Pro Grappler

![Virtual Pro Grappler](assets/ui/textures/artwork/vpg-box-art.png)

![Babylon.js](https://img.shields.io/badge/Babylon.js-9.x-gray?logo=babylondotjs)
![Vue](https://img.shields.io/badge/Vue-3.x-4FC08D?logo=vuedotjs&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)

Virtual Pro Grappler is a professional wrestling game and engine inspired by the AKI-era N64 wrestling games: WWF No Mercy, Virtual Pro Wrestling 2, WCW/nWo Revenge, and related titles.

The project is early in development. One-on-one singles matches, the
Character Editor, menus, controller setup, arena tools and local saves are
playable in the browser. Multi-man matches and the career modes are not built
yet.

## Contents

1. [Getting Started](#getting-started)
2. [Project Structure](#project-structure)
3. [Adding Assets](#adding-assets)
4. [Current State](#current-state)
5. [Menus and Tools](#menus-and-tools)
   1. [Game Menus](#game-menus)
   2. [Control Mapper](#control-mapper)
   3. [Arena Viewer](#arena-viewer)
   4. [Arena Editor](#arena-editor)
   5. [Character Editor](#character-editor)
   6. [Save Data](#save-data)
   7. [Development Tools](#development-tools)
6. [Development Commands](#development-commands)
7. [Further Reading](#further-reading)
8. [External Tools and Projects](#external-tools-and-projects)

If you are reading the project to learn game development, start with the
[code tour](docs/CODE-TOUR.md). It links the source comments to the input,
fixed-tick combat, animation, rendering, UI, persistence, and testing flows.

## Getting Started

Use Node.js 22.12 or newer and npm.

```sh
npm install
npm run dev
```

Open `http://localhost:8080` (Vite reports an alternate port if 8080 is
occupied). To play a match, choose **Multi Play → Exhibition** or
**Single Play → Single Match**. **Settings** opens Options, Arena Viewer,
Arena Editor, Character Editor and Controls.

## Project Structure

The project is organized by responsibility. Domain-specific resources use the
same categories across the `data/`, `assets/`, and `docs/` trees where
possible.

```text
.
├── src/                  Application and game-engine source code
│   ├── audio/            Menu and match music and sound cues
│   ├── data/             Data loading, catalogs, asset registry and save storage
│   │   ├── characters/   Authored character definitions and creator data
│   │   ├── combat/       Catalogs, moveset resolution, carries and hit radii
│   │   └── save/         IndexedDB repository, migrations, images and .vpg backups
│   ├── game/             Input routing, virtual controllers, combat engine and HFSM
│   │   ├── combat/       Plain-TS 30 Hz combat simulation
│   │   │   ├── cpu/      Milestone 10 CPU perception, certificates and policy
│   │   │   ├── director/ Match Director officiating (clock, counts, rules)
│   │   │   └── input/    Button bitmasks and virtual pad input words
│   │   └── hfsm/         Declarative HFSM model, validator, runtime and bridge
│   ├── renderer/         Babylon.js arena, character and match scenes
│   │   └── character/    Modular 19-bone AKI character composer and rig builder
│   └── ui/               Vue screens: menus, match setup, matches and tools
│       ├── combat/       Match bootstrap, HUD, pause, Dev Outputs and Sandbox
│       ├── configuration-menus/  Shared Retropix menu components
│       └── hfsm/         Visual HFSM editor UI components (dev-only)
├── data/                 JSON definitions and schemas used by the application
│   ├── animations/       Animation catalog and file map
│   ├── characters/       Authored wrestler profiles
│   ├── combat/           Moves, move slots, and combat configuration
│   ├── environments/     Stages, arenas, and props
│   │   ├── arenas/       Bundled arena JSON definitions
│   │   └── props/        Shared prop definitions
│   ├── hfsm/             Declarative HFSM JSON models for editor and bridge
│   ├── reference/        Temporary No Mercy research inputs (do not edit)
│   │   └── no-mercy/     Reference roster JSON and exported CSV tables
│   ├── schemas/          JSON Schema files for validating data
│   ├── settings/         Default controls and application settings
│   └── ui/               Menu and interface definitions
├── assets/               Runtime media: models, textures, audio, fonts and clips
│   ├── animations/       Animation clips (GLB)
│   │   ├── moves/        Move-record clips by category
│   │   ├── shared/       Shared engine locomotion, lock-up and transit clips
│   │   └── unidentified/ Unclassified source GLBs
│   ├── characters/       Character models and modular parts
│   │   ├── creator/      19-bone AKI modular creator library
│   │   └── models/       23 playable roster GLBs (plus legacy/ test fixtures)
│   ├── combat/           Reserved for combat resources (.gitkeep)
│   ├── environments/     Arena, ring, stage, and prop resources
│   │   ├── arenas/       Arena models, textures and stage assets
│   │   └── props/        3D prop models and textures
│   ├── settings/         Reserved for settings resources (.gitkeep)
│   └── ui/               UI fonts, audio and textures
│       ├── audio/        Menu and match music and sound effects
│       ├── fonts/        Bundled UI fonts
│       └── textures/     Menu artwork and controller diagrams
├── docs/                 Design notes and implementation documentation
│   ├── animations/       Animation guide and Blender source-evidence packets
│   ├── characters/       Character rig rebuild and skinned-renderer packets
│   ├── combat/           Combat specifications, contracts and decision log
│   ├── settings/         Save-system plan, storage contract and controls contract
│   ├── ui/               Shared configuration menu kit
│   ├── CODE-TOUR.md      Guided reading of the source
│   ├── HANDOFF.md        Current status and next steps
│   ├── IMPLEMENTATION-PLAN.md  Work packages, waves and backlog
│   └── resource-layout.md      Where data and asset files go
├── tests/                Vitest and Playwright test suites
│   ├── audio/            Menu and match audio cue unit tests
│   ├── browser/          Playwright production-build browser tests
│   ├── browser-combat/   Playwright development combat/WebGL gate
│   ├── characters/       Character look, creator and rig tests
│   ├── combat/           Combat engine, CPU, director and catalog tests
│   ├── hfsm/             Declarative HFSM model, runtime and bridge tests
│   ├── renderer/         Babylon scene, alignment and pose-blending tests
│   ├── save/             Save repository, backups and image import tests
│   └── ui/               Menu, Match Setup and production UI unit tests
├── tools/                Developer tooling and Vite dev plugins
│   ├── rebuild-character-on-austin-rig.mjs  0.022-scale to Austin-rig rebuild tool
│   ├── vite-arena-editor.mjs   Dev-only /__arena-editor persistence plugin
│   ├── vite-creator-assets.mjs Creator asset serving and build copy plugin
│   └── vite-hfsm-editor.mjs    Dev-only HFSM JSON persistence plugin
├── dist/                 Generated production build (do not edit)
├── AGENTS.md             Agent session, Blender and toolchain instructions
├── CLAUDE.md             Claude session instructions (kept in sync)
├── GEMINI.md             Gemini session instructions (kept in sync)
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
The live **Character Editor** is implemented in
`src/ui/CharacterEditor.vue`, `src/data/characters/`, and
`src/renderer/character/`. The combat engine under `src/game/combat/` is plain
TypeScript with no Babylon.js, Vue, browser or CSV dependencies.

`dist/` is the generated production build and `node_modules/` contains npm
dependencies; neither is source code that should be edited directly.
`node_modules/` is not in Git, so run `npm install` after cloning. `dist/` is
committed, so builds change tracked files; see
[Development Commands](#development-commands).

## Adding Assets

Add new files under `assets/`. Do not put them in `dist/assets/`.

`dist/` is build output. `npm run build` clears it and writes it again, and
Vite gives every file a content hash, so
`assets/ui/textures/artwork/vpg-box-art.png` becomes something like
`dist/assets/vpg-box-art-<hash>.png`. A file added to `dist/assets/` by hand is
deleted by the next build, and the game never looks for it there.

To add an asset:

1. Put the file in the matching folder under `assets/`.
2. Refer to it from the JSON in `data/` by its repository path, starting with
   `assets/`, for example `"assets/environments/arenas/shared/textures/ring_steps.png"`.
3. In code, turn that path into a URL with `resolveAsset()` or
   `requireAsset()` from [src/data/assets.ts](src/data/assets.ts).
4. Run `npx vitest run --maxWorkers=2`. The catalog tests check that referenced
   assets exist.

| Asset | Folder |
| --- | --- |
| Arena models and textures used by several arenas | `assets/environments/arenas/shared/{models,textures}/` |
| Resources for one arena only | `assets/environments/arenas/<arena-id>/{models,textures,audio}/` |
| Ring models and textures | `assets/environments/arenas/shared/ring/` |
| Props | `assets/environments/props/` |
| Wrestler models (GLB) | `assets/characters/models/` |
| Animation clips (GLB) | `assets/animations/`, listed in `data/animations/animations.json` |
| Menu artwork and controller textures | `assets/ui/textures/` |
| Fonts | `assets/ui/fonts/` |
| Music and sound | `assets/ui/audio/` |

Things to know:

- The build includes `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`, `.ico`,
  `.ttf`, `.otf`, `.woff`, `.woff2`, `.glb`, `.mp3`, `.ogg` and `.wav` files.
  Every such file under `assets/` is bundled, whether or not anything uses it.
- Keep working files such as `.blend` or layered image sources in a `source/`
  folder inside the domain, for example `assets/environments/source/`. The
  build skips `source/` folders.
- Filenames must not contain `#`.
- Wrestler models must match `assets/characters/models/steve_austin.glb`: the
  same armature, scale and animation set (see the
  [skinned-renderer rig packet](docs/characters/skinned-renderer-rig-packet.md)).
  [tools/rebuild-character-on-austin-rig.mjs](tools/rebuild-character-on-austin-rig.mjs)
  moves a model from the older 0.022-scale AKI rig onto it (documented in the
  [AKI Man rig rebuild guide](docs/characters/aki-man-rebuild.md)). A model file
  alone does not add a wrestler to Singles; the roster is the
  `SINGLES_INVENTORY` list in
  [src/data/combat/singlesRoster.ts](src/data/combat/singlesRoster.ts).
- Animation clips follow the [animation guide](docs/animations/README.md) and
  catalog schemas under `data/schemas/`.
- New arena definitions saved as `data/environments/arenas/<id>.json` are found
  automatically.
- `assets/characters/creator/` holds the modular creator library. A Vite plugin
  ([tools/vite-creator-assets.mjs](tools/vite-creator-assets.mjs)) serves it on
  demand and copies it into the build.
- `assets/characters/models/legacy/` is kept for tests only and is not bundled.
- Images imported in the game with Arena Editor's **Import image…** are stored
  in the browser save, not in `assets/`.

The [resource layout guide](docs/resource-layout.md) has the full conventions.

## Current State

Reviewed **2026-12-20**. Production Singles, the Character Editor, and
local saves are integrated on `main`. The Singles runtime covers every playable
one-on-one combat move type in the move-slot audit. Each wrestler's moveset,
position, and approved animation routes determine which moves are available.
[Latest integration checkpoint](docs/combat/IMPLEMENTATION-DECISIONS.md#57-remaining-1v1-move-types-closed-out-movesxlsx-audit-slots-217-218-225-265270-272275-278-m1-d1m1-d15--md-d1md-d11--2026-12-19) ·
[Project handoff](docs/HANDOFF.md)

### Playable

- **Production Singles** (`Multi Play → Exhibition` and
  `Single Play → Single Match`, [contract](docs/combat/PRODUCTION-SINGLES-CONTRACT.md)):
  1 vs. 1 matches with all **23 bundled skinned wrestlers** plus created and
  edited wrestlers from the Character Editor, including mirror matches, with a
  3D roster preview.
- P1 human against a CPU (`Easy / Normal / Hard`, [CPU spec](docs/combat/CPU-SPEC.md)),
  a second controller, or **CPU vs. CPU** watch mode.
- All **9 bundled arenas** across the `RAW is WAR`, `Royal Rumble` and
  `Monday Nitro` stages, plus custom arenas saved from Arena Editor.
- Match rules: Pinfall, Submission, Count-out (`10 / 20 / Off`), KO, Time
  Limit, Rope Break, Pre-Bell Intro and Winner Taunt.
- An authoritative [Match Director](docs/combat/MATCH-DIRECTOR-SPEC.md) referee
  that runs the match clock, pin counts, count-outs, and KO, time-limit and
  draw results, with bell and count audio.
- Pause, controller rejoin, camera and audio controls during matches.

### Combat engine

The engine advances at 30 Hz using seeded randomness and a hierarchical state
machine. The [state map](docs/combat/state-diagram.html) shows **110 implemented
states** out of **214**, with **846 edges** and **32 pairs**.

- Wrestlers can move between the ring, apron and floor, climb turnbuckles,
  slide in, and fall over the top rope. Human players can perform rope,
  second-turnbuckle, apron and springboard dives as their movesets allow.
  [Rope and apron dive spec](docs/combat/MISSING-1V1-DIVES-SPEC.md) ·
  [Second-turnbuckle and apron attack spec](docs/combat/MISSING-1V1-PART1-SPEC.md)
- Combat includes weak, strong, running and ground strikes, timed counters,
  kick catches, and protection during get-ups and transits.
  [Combat guide](docs/combat/COMBAT.md) ·
  [Transition protection audit](docs/combat/TRANSITION-PROTECTION-AUDIT.md)
- Front, rear, corner, floor, and apron lock-ups can lead into moves, reversals,
  Irish whips, carries, throws through the ropes, and the Test of Strength.
  Voluntary running grapples support approved front and rear routes, including
  certified CPU routes. Human players can tap A at contact.
  [Running grapple spec](docs/combat/RUNNING-GRAPPLE-SPEC.md) ·
  [CPU opt-in and promotion spec](docs/combat/RUNNING-GRAPPLE-PROMOTION-SPEC.md) ·
  [Test of Strength spec](docs/combat/TEST-OF-STRENGTH-SPEC.md)
- Mat play includes ground grapples and rollovers from all four downed poses,
  plus reversals, drag, pick-up, rope roll-out, pins, and submissions. Move
  preflight checks clip placement, available space, and continuations.
  [Ground move spec](docs/combat/GROUND-MOVES-REMAINING-SPEC.md) ·
  [Handoff milestone table](docs/HANDOFF.md#what-runs)

### Menus, tools and saves

- Menus built from `data/ui/main-menu.json`, with shared Retropix-styled
  configuration screens for Arena Viewer, Arena Editor, Character Editor,
  Match Setup, Controls and Save Data.
  [Configuration Menus](docs/ui/configuration-menus.md)
- Character Editor on the 19-bone AKI modular rig with live ring previews,
  30-point profile stats, full moveset editing and per-save custom/edited
  wrestler persistence playable in Singles matches.
- Controls for four players (P1–P4), each with its own device.
- Arena Viewer and Arena Editor, including imported PNG/JPEG textures.
- Several local saves in the browser (IndexedDB), with `.vpg` backup and
  restore, custom arenas, created/edited wrestlers, Exhibition win-loss-draw
  records and the last 50 match results.
- Layered menu music and menu sound cues.

### Planned modes and rules

- Multi-man matches, including Tag, Triple Threat and Handicap.
- Championship and Survival progression, with live unlockables.
- Weapons, disqualifications, Cage and Ladder rules. The menus also list
  Royal Rumble, Pay-Per-View, King of the Ring, Guest Referee and Ironman Match.
- Remaining animation and arena polish is tracked in the
  [handoff backlog](docs/HANDOFF.md#next-work-in-order).

### Last verified

The December 20 Singles combat checkpoint passed typecheck, a temporary Vite
build, **2,050 Vitest tests in 92 files**, and **24 production Chromium/WebGL
tests**. All **105 development combat Chromium/WebGL cases** passed across
the full run and one isolated rerun. The Vitest suite includes 110
deterministic M10-08 replay runs and 529 directed Singles capability
certificates.
[Validation notes](docs/HANDOFF.md#validation-and-session-notes)

## Menus and Tools

### Game Menus

The main menu is data-driven from `data/ui/main-menu.json` and styled with the
shared Retropix menu system ([Configuration Menus](docs/ui/configuration-menus.md)).
It has four entries:

- **Multi Play**: **Exhibition** opens Match Setup, where Single Match is
  playable ([Production Singles contract](docs/combat/PRODUCTION-SINGLES-CONTRACT.md))
  and Tag, Triple Threat, Handicap and Cage are marked Planned. The other Multi
  Play events are listed but not built.
- **Single Play**: **Single Match** is playable. Championship and Survival are
  marked Planned.
- **Settings**: Options (Save Data), Arena Viewer, Arena Editor, Character
  Editor and Controls.
- **Exit**: finishes pending saves and can offer a backup download before the
  session ends.

Use the D-pad or keyboard to move through a menu, A to select, and the mapped
B input to go back. Press Z to open the information panel for the selected
item; press Z or B again to close it. Menus also work with a configured
gamepad, and the mouse can select visible items.

### Control Mapper

Settings > Controls opens an interactive Nintendo 64-style controller
layout and a list of every bindable control for players P1–P4
([Local Multiplayer contract](docs/settings/MULTIPLAYER-CONTROLS-CONTRACT.md)).
P1 uses keyboard and mouse by default; P2–P4 use gamepads. Select a controller
button from the diagram or list, then press the key, mouse input, gamepad
button, or control-stick direction that should activate it.

The mapper detects conflicts before replacing an existing binding. Bindings
save automatically in the browser, so they remain when the app is reopened.
Use **Reset Defaults** to restore the default mapping, **Export JSON** to
download the current mapping, and **Back** to return to Settings.

### Arena Viewer

Settings > Arena Viewer lists the bundled arenas from
`data/environments/arenas` together with the selected save's custom arenas,
and shows a preview image for the selected arena
([RAW alignment packet](docs/animations/raw-arena-alignment-packet.md) ·
[multi-stage alignment packet](docs/animations/multi-stage-alignment-packet.md)).
Choose an arena to load its Babylon.js scene. Once loaded, use W/A/S/D or the
mapped stick and C-button directions to orbit the camera, and I/K or the mapped
camera controls to zoom. Press the mapped B input to close the 3D view and
return to the arena list.

The viewer loads the Babylon.js scene only after an arena is opened. If an
arena has incomplete or incompatible resources, warnings are shown in the
viewer overlay while the rest of the scene is still available for inspection.

### Arena Editor

Settings > Arena Editor lets you edit an existing arena or clone it into a
new arena definition. The editor provides controls for:

- arena identity, display name, and preview image;
- stage selection and compatible floor, barricade, and outer-arena parts;
- arena texture selections;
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

The development-only `/__arena-editor` endpoint remains available for explicit
repository authoring through `saveRepositoryArena` in `src/data/arenaStore.ts`.
Saving in the game never writes source files. Repository authors must avoid
introducing bundled IDs that collide with existing user records.

### Character Editor

Settings > Character Editor builds and customizes playable wrestlers on the
**19-bone AKI modular rig** (`assets/characters/creator/`,
[skinned-renderer rig packet](docs/characters/skinned-renderer-rig-packet.md)). It
provides six editor sections (`Profile`, `Appearance`, `Moves`,
`Fighting Style`, `Parameter`, `Ally / Enemy`), including:

- wrestler identity, `Profile` fields, `Fighting Style`, `Ally / Enemy`
  relationships, and a 30-point `Parameter` stat budget;
- modular `Appearance` customization (body, head, face, hair, attire and gear);
- a full `Moves` slot editor backed by a live 3D Form L preview stage;
- `.glb` export for edited/created character geometry; and
- per-save custom wrestler and bundled-wrestler edit storage (Workspace v5 /
  `.vpg` Format v4, [S4/S5 persistence spec](docs/settings/PERSISTENCE-S4-S5-SPEC.md)),
  making created and edited wrestlers selectable in Production Singles.

### Save Data

Settings > Options > Save Data manages the local saves stored in the
browser. Use it to create, switch, rename and delete saves; delete custom
arenas and custom wrestlers; import and delete imported images; view Exhibition
W-L-D summaries and the last 50 match results; and download or restore `.vpg`
backups.

An image cannot be deleted while an arena or the recovery draft uses it.
Backups carry the whole image library, created/edited wrestlers and Exhibition
progress, so a restore needs none of the original files. Restore creates a new
local save by default and leaves global controls and audio alone unless you
choose to apply them. Only one browser tab writes to storage at a time; other
tabs, or a browser with storage blocked, run a labeled temporary session that
can still export a backup. See the
[storage contract](docs/settings/save-storage.md),
[save-system plan](docs/settings/save-file-plan.md), and
[S4/S5 persistence spec](docs/settings/PERSISTENCE-S4-S5-SPEC.md).

### Development Tools

Three tools run only under `npm run dev` and are left out of production builds:

- **Match Dev Tool** (the extra main-menu entry, or `?match=1`): Steve Austin
  (P1) against AKI Man (P2) in the RAW is WAR arena. The opponent can be idle,
  a second controller or the CPU. It includes the referee, a participant HUD,
  nine read-only output panels, Reset and Exit.
  [Match Dev Tool contract](docs/combat/MATCH-DEV-TOOL-CONTRACT.md)
- **Combat sandbox** (the **Combat sandbox** button on the main menu, or
  `?combat=1`): up to four virtual pads in single-pad,
  two-player and four-player modes. Choose **Load ring locomotion** to test
  movement, ring transits and rebounds; **Inspect combat data** to check
  resolved move slots and sample clips; or **Load strike preview** for the
  full combat state machine with The Rock, Steve Austin, Undertaker and Kane.
  Seed reset, pause and single-step controls show the tick order and pad
  inputs, and overlays draw the skeleton, hit bounds and focus lines.
- **Interactive HFSM Editor** (the **HFSM editor** shortcut on the dev main
  menu, or `?hfsm=1`): visual editor, static validator, deterministic simulator,
  and `StateRegistry` compiler bridge backed by structured JSON assets in
  `data/hfsm/*.hfsm.json` (with dev Vite write persistence via
  `tools/vite-hfsm-editor.mjs` and client-side Export/Import JSON fallback).
  [HFSM Editor guide](docs/combat/HFSM-EDITOR.md)

## Development Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` / `npm run serve` | Start the local Vite dev server. |
| `npm run preview` | Serve the production build locally. |
| `npm run typecheck` | Check Vue and TypeScript types. |
| `npm run build` | Check types and build the app into `dist/`. |
| `npm test` | Run the Vitest suite once. |
| `npx vitest run tests/controls.test.ts` | Run selected test files. |
| `npm run test:watch` | Run Vitest in watch mode during development. |
| `npm run test:browser` | Build and run the production tests in Chromium. Install the browser first with `npx playwright install chromium`. |
| `npm run test:browser:combat` | Run the development-only combat input/WebGL tests in Chromium. |

`dist/` is tracked in Git, so `npm run build` and `npm run test:browser`
write there by default. To check a build without touching `dist/`, run
`npx vite build --outDir <temporary folder> --emptyOutDir`. On machines with
limited memory, run the full unit suite with `npx vitest run --maxWorkers=2`.
To isolate the production build and browser suite, set `VPG_BUILD_DIR` to a
temporary directory and make sure Playwright's preview port (4173) is free.
`node_modules/` is ignored by Git, so test and dev-server caches there never
show up as changes.

Vitest runs in Node and covers controls, catalogs, the combat engine, the
declarative HFSM runtime/bridge (`npx vitest run tests/hfsm/`), CPU and referee
rules, character rigs, save storage and migration, image import and backup
validation. The production Playwright tests check real browser storage, menus,
saves, imported textures, backup and restore, Singles matches and Exhibition
records. The combat Playwright tests serve the development runtime (`?combat=1`,
`?match=1`, `?hfsm=1`) and check real input, paired move placement,
skinned-character alignment, HFSM Editor workflows and stops on missing data.

## Further Reading

### Start Here & Architecture

- [Code tour](docs/CODE-TOUR.md): guided reading of the source tree, tick flow,
  rendering, UI and persistence.
- [Project handoff](docs/HANDOFF.md): current state, verified gate, file map,
  and next steps in order.
- [Implementation plan](docs/IMPLEMENTATION-PLAN.md): work packages, waves and
  remaining backlog.
- [Resource layout](docs/resource-layout.md): where `data/` definitions, schemas
  and `assets/` media files go, and how to add new assets.

### Combat Engine & Gameplay Specs

- [Combat guide](docs/combat/COMBAT.md): plain-language overview of how VPG
  combat works and why.
- [HFSM blueprint](docs/combat/HFSM-BLUEPRINT.md) and
  [State map](docs/combat/state-diagram.html) (open in a browser; rebuild with
  `docs/combat/state-diagram/run_all.sh`): the 30 Hz state architecture and an
  interactive map of all 214 engine states (110 implemented).
- [Implementation decisions](docs/combat/IMPLEMENTATION-DECISIONS.md): settled
  design rules, open questions, and dated checkpoints §§5–58.
- Core subsystem specs: [Move system](docs/combat/MOVE-SYSTEM.md),
  [Move-slot overview](docs/combat/move-slot-overview.md),
  [Movement](docs/combat/MOVEMENT.md),
  [Damage system](docs/combat/DAMAGE-SYSTEM.md),
  [Parameters](docs/combat/PARAMETERS.md), and
  [Reversals](docs/combat/REVERSALS.md).
- Director & AI: [CPU spec](docs/combat/CPU-SPEC.md) (M10 perception,
  legality certificates and policy),
  [CPU ground-move opt-in](docs/combat/CPU-BATCH34-OPTIN-SPEC.md), and
  [Match Director spec](docs/combat/MATCH-DIRECTOR-SPEC.md) (1v1 referee,
  clock, counts and win conditions).
- Integrated Item-3 & safety specs:
  [Transition protection audit](docs/combat/TRANSITION-PROTECTION-AUDIT.md)
  ([integration report](docs/combat/transition-protection/integration-report.md)),
  [Surface collision spec](docs/combat/SURFACE-COLLISION-SPEC.md),
  [Test of Strength spec](docs/combat/TEST-OF-STRENGTH-SPEC.md),
  [Lock-up spins spec](docs/combat/LOCKUP-SPINS-SPEC.md),
  [Handling states spec](docs/combat/HANDLING-STATES-SPEC.md), and
  [Apron grapple & post-22 decisions](docs/combat/APRON-AND-POST22-DECISIONS.md).

### Modes, Menus, Controls, Saves & Dev Tools

- [Production Singles contract](docs/combat/PRODUCTION-SINGLES-CONTRACT.md):
  match setup, rules UI, pause/rejoin/recovery, and roster/arena loading.
- [Configuration menus](docs/ui/configuration-menus.md): shared Retropix menu
  architecture and screen conventions.
- Match UI: [Spirit Meter HUD](docs/ui/spirit-meter-hud.md) and
  [HUD dialogs](docs/ui/hud-menus.md).
- [Multiplayer controls contract](docs/settings/MULTIPLAYER-CONTROLS-CONTRACT.md):
  P1–P4 `InputRouter`, device routing, conflict checks and Control Mapper.
- Persistence & backups: [Save-system plan](docs/settings/save-file-plan.md),
  [Storage contract](docs/settings/save-storage.md), and
  [Persistence S4/S5 spec](docs/settings/PERSISTENCE-S4-S5-SPEC.md).
- Developer tools: [Match Dev Tool contract](docs/combat/MATCH-DEV-TOOL-CONTRACT.md)
  and [Interactive HFSM Editor guide](docs/combat/HFSM-EDITOR.md).

### Characters, Rigging, Arenas & Animation Evidence

- [Animation guide](docs/animations/README.md): animation catalog, schemas,
  paired move structure and index of Blender evidence packets.
- Characters & rendering:
  [Skinned-renderer audit](docs/combat/SKINNED-RENDERER-AUDIT.md),
  [Skinned-renderer rig packet](docs/characters/skinned-renderer-rig-packet.md),
  [AKI Man rig rebuild](docs/characters/aki-man-rebuild.md),
  [Character cleanup plan](docs/characters/character-cleanup-plan.md),
  [CHAR-02 hit radii audit](docs/combat/CHAR02-HIT-RADII-AUDIT.md), and
  [BLEND-D9 continuity triage](docs/combat/BLEND-D9-CONTINUITY-TRIAGE.md).
- [Wrestler shading and lighting](docs/characters/wrestler-shading-pilot/BABYLON-POLISH-REPORT.md):
  Character Editor normal processing and match/preview lighting.
- Arena and placement evidence:
  [RAW arena alignment](docs/animations/raw-arena-alignment-packet.md),
  [Multi-stage alignment](docs/animations/multi-stage-alignment-packet.md), and
  the [animation evidence index](docs/animations/README.md#blender-501-source-evidence-packets).

## External Tools and Projects

These tools and resources have helped with Virtual Pro Grappler's development.

- BVH motion-capture datasets for studying locomotion and stylized movement.
  [Bandai Namco Research Motion Dataset](https://github.com/BandaiNamcoResearchInc/Bandai-Namco-Research-Motiondataset)
- A workbench for inspecting wrestlers, move data, and animations in AKI's
  Nintendo 64 wrestling games. [AKI Anvil](https://martymonero.com/tools/aki-anvil)
- Free 3D game assets, including rigged characters and animation packs.
  [Quaternius](https://quaternius.com/)
- A browser-based tool for previewing, editing, and exporting character
  animations. [ActionForge](https://actionforge.app/)
- The 3D creation suite used to build and rig assets, review animation
  poses, and export glTF files. [Blender](https://www.blender.org/)
- The web 3D engine that renders matches, arenas, and character previews.
  [Babylon.js](https://www.babylonjs.com/)
