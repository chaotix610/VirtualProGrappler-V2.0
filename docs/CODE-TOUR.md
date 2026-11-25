# Virtual Pro Grappler: a code tour

This document maps the project for readers learning how the game is made.

The fastest way to understand the game is to follow one input from a physical
device to a rendered frame:

```text
browser device → control mapping → N64 input word → Match.update() at 30 Hz
    → state handlers and combat rules → Wrestler/Engagement state
    → animation samples and renderer adapters → Babylon scene and Vue UI
```

The central design boundary is between rules and presentation. The combat
engine does not read the browser clock, DOM, Babylon meshes, or Vue refs. It
receives a snapshot of input and advances by exactly one update. This makes a
match reproducible in tests and leaves room for future replay or network code.

## Start here

Read these files in order:

1. [`src/main.ts`](../src/main.ts) — application entry point and save guard.
2. [`src/ui/App.vue`](../src/ui/App.vue) — top-level screen router.
3. [`src/game/VirtualController.ts`](../src/game/VirtualController.ts) — maps
   keyboards, mice, and gamepads to the internal controller vocabulary.
4. [`src/game/combat/Match.ts`](../src/game/combat/Match.ts) and
   [`src/game/combat/Wrestler.ts`](../src/game/combat/Wrestler.ts) — runtime
   owners of the match and its participants.
5. [`src/game/combat/fixedTick.ts`](../src/game/combat/fixedTick.ts) — the
   fixed 30-updates-per-second simulation boundary.
6. [`src/game/combat/stateRegistry.ts`](../src/game/combat/stateRegistry.ts) and
   [`src/game/combat/types.ts`](../src/game/combat/types.ts) — the hierarchical
   finite-state-machine vocabulary.
7. [`src/game/combat/locomotion.ts`](../src/game/combat/locomotion.ts),
   [`src/game/combat/strikes.ts`](../src/game/combat/strikes.ts),
   [`src/game/combat/grapples.ts`](../src/game/combat/grapples.ts), and
   [`src/game/combat/mat.ts`](../src/game/combat/mat.ts) — gameplay families.
8. [`src/data/combat/catalog.ts`](../src/data/combat/catalog.ts) — how source
   research becomes typed lookup tables.
9. [`src/renderer/CombatDebugScene.ts`](../src/renderer/CombatDebugScene.ts) —
   the deliberately simple visual adapter used by the combat sandbox.

## Source tree by responsibility

### Data adapters

The [`src/data/`](../src/data/) modules are not the match itself. They turn
authored JSON, research CSV, and asset paths into stable runtime values.

- [`src/data/assets.ts`](../src/data/assets.ts) resolves repository asset paths
  through Vite, so gameplay code does not need to know bundler details.
- [`src/data/combat/researchCsv.ts`](../src/data/combat/researchCsv.ts) keeps
  temporary CSV parsing at the edge. The engine consumes typed records rather
  than parsing text during play.
- [`records.ts`](../src/data/combat/records.ts),
  [`masters.ts`](../src/data/combat/masters.ts),
  [`timing.ts`](../src/data/combat/timing.ts), and
  [`reversalVariants.ts`](../src/data/combat/reversalVariants.ts) each model a
  different source table. This makes missing research visible.
- [`animations.ts`](../src/data/combat/animations.ts) maps numeric animation
  identities to files and sampled clip data.
- [`movesets.ts`](../src/data/combat/movesets.ts) resolves wrestler-specific
  slots without mutating the shared catalog.
- [`catalog.ts`](../src/data/combat/catalog.ts) is the composition point: the
  runtime depends on its interface, not on CSV or JSON formats.
- [`arenas.ts`](../src/data/arenas.ts), [`stages.ts`](../src/data/stages.ts),
  and [`textureSlots.ts`](../src/data/textureSlots.ts) apply the same adapter
  idea to arena composition.

### Deterministic combat

The [`src/game/combat/`](../src/game/combat/) folder is split into small rules
modules. Most functions accept explicit runtime objects and return a decision
or mutate a clearly owned object.

#### Input and time

- [`input/buttons.ts`](../src/game/combat/input/buttons.ts) defines the N64
  button bit words, the stable language of the simulation.
- [`input/inputWords.ts`](../src/game/combat/input/inputWords.ts) keeps recent
  samples and derives press/release edges, tap/hold phases, and stick direction.
  A press edge is not the same as a held button: attacks consume edges while a
  guard generally consumes a held bit.
- [`fixedTick.ts`](../src/game/combat/fixedTick.ts) converts irregular display
  time into discrete updates. `Match.update()` remains clock-free.
- [`rng.ts`](../src/game/combat/rng.ts) supplies seeded PCG32 randomness, so
  reversals, damage, and recovery are reproducible in tests.

#### Position and collision

- [`geometry.ts`](../src/game/combat/geometry.ts) defines world axes and vector
  helpers.
- [`location.ts`](../src/game/combat/location.ts) uses a bit mask for ring,
  apron, floor, and special-area membership.
- [`body.ts`](../src/game/combat/body.ts) converts facing, stance, animation
  pose, and hit-region dimensions into world-space joints.
- [`collision.ts`](../src/game/combat/collision.ts) resolves body/wall overlap;
  it is a geometric constraint, not an attack.
- [`locomotion.ts`](../src/game/combat/locomotion.ts) consumes stick intent,
  facing, walls, and rebound rules to update movement.

#### Combat families

- [`attackSelection.ts`](../src/game/combat/attackSelection.ts) answers “what
  move did this input request?” and remains mostly a pure decision layer.
- [`strikeInput.ts`](../src/game/combat/strikeInput.ts) starts an attack;
  [`strikes.ts`](../src/game/combat/strikes.ts) runs it;
  [`strikeGeometry.ts`](../src/game/combat/strikeGeometry.ts) performs spatial
  hit tests; and [`reactionRules.ts`](../src/game/combat/reactionRules.ts)
  chooses the receiver response.
- [`guard.ts`](../src/game/combat/guard.ts) and
  [`guardRules.ts`](../src/game/combat/guardRules.ts) keep defense separate
  from attack selection.
- [`grapples.ts`](../src/game/combat/grapples.ts),
  [`grappleRules.ts`](../src/game/combat/grappleRules.ts), and
  [`pairedMoves.ts`](../src/game/combat/pairedMoves.ts) model two-person
  engagements. One [`Engagement`](../src/game/combat/Engagement.ts) coordinates
  the actor and receiver even though they have separate states.
  [`frontLockup.ts`](../src/game/combat/frontLockup.ts) supplies the approved
  contact, positioning and release choices for an in-ring front lock-up; its
  numbers come from [`src/data/combat/lockup.ts`](../src/data/combat/lockup.ts).
- [`reversals.ts`](../src/game/combat/reversals.ts) and
  [`reversalRules.ts`](../src/game/combat/reversalRules.ts) make reversals a
  timed, seeded decision rather than a branch duplicated inside every move.
- [`condition.ts`](../src/game/combat/condition.ts),
  [`damageRules.ts`](../src/game/combat/damageRules.ts),
  [`recovery.ts`](../src/game/combat/recovery.ts), and
  [`combatTimers.ts`](../src/game/combat/combatTimers.ts) own health, joint
  damage, bleeding, stun, getting up, and mash-based recovery.
  [`recoverySelection.ts`](../src/game/combat/recoverySelection.ts) supplies the
  approved stun, lying and get-up clip choices; its numbers come from
  [`src/data/combat/recovery.ts`](../src/data/combat/recovery.ts).
- [`mat.ts`](../src/game/combat/mat.ts) is separate because grounded moves have
  different legal locations, escape clocks, rope rules, and outcomes.
- [`taunts.ts`](../src/game/combat/taunts.ts) shows that even a presentation-
  facing action belongs in the rules engine before a renderer sees it.

### Presentation adapters

[`src/ui/App.vue`](../src/ui/App.vue) chooses screens and owns application-level
session state. The menus and tools are Vue components, but they call data
stores instead of reaching into Babylon internals.

[`src/renderer/ArenaLoader.ts`](../src/renderer/ArenaLoader.ts) loads a GLB and
applies arena texture/color choices. [`ArenaScene.ts`](../src/renderer/ArenaScene.ts)
owns the Babylon engine, camera, and scene lifecycle. [`CombatDebugScene.ts`](../src/renderer/CombatDebugScene.ts)
is a teaching renderer: it draws deterministic combat state as skeletons and
labels so the simulation can be inspected without final character assets.

The Arena Editor follows a draft → validate → save flow. Its draft is local UI
state; [`src/data/arenaStore.ts`](../src/data/arenaStore.ts) is the persistence
boundary. Cancelling an edit therefore does not partially write an arena.

### Persistence boundary

The save system has four layers:

1. [`src/data/save/types.ts`](../src/data/save/types.ts) defines persisted
   shapes and limits.
2. [`src/data/save/validation.ts`](../src/data/save/validation.ts) validates
   untrusted JSON at the boundary with schemas.
3. [`src/data/save/repository.ts`](../src/data/save/repository.ts) abstracts
   IndexedDB.
4. [`src/data/save/coordinator.ts`](../src/data/save/coordinator.ts) serializes
   writes, tracks pending/unsaved state, and handles temporary sessions.

[`src/data/save/archive.ts`](../src/data/save/archive.ts) imports and exports a
versioned ZIP containing a manifest, JSON components, and image bytes.
[`migrations.ts`](../src/data/save/migrations.ts) upgrades old shapes before
the rest of the app sees them. [`runtime.ts`](../src/data/save/runtime.ts)
connects saves to controls, audio, and arena publication.

The persistence lesson is that data at the edge may be old, incomplete,
duplicated, or user-edited. Validation and migration belong at the edge;
gameplay code should receive a known-good workspace.

## The combat state machine

The state IDs in [`src/game/combat/types.ts`](../src/game/combat/types.ts) are
historical No Mercy identities. [`stateRegistry.ts`](../src/game/combat/stateRegistry.ts)
registers leaf states and named superstates. A normal update is conceptually:

1. sample each pad into an input word;
2. update input history and tap/hold phases;
3. run timers and the current state handler;
4. resolve paired engagements and collision constraints;
5. advance animation players by one simulation update; and
6. publish a snapshot for UI and renderer adapters.

Entering a state initializes a new action. Updating advances it. Exiting
releases paired references and temporary resources. Keeping those phases
separate prevents a one-shot animation or effect from restarting every frame.

States that represent two wrestlers are marked `paired`. The actor and receiver
must transition compatibly. [`Engagement.ts`](../src/game/combat/Engagement.ts)
is the shared record that makes this relationship explicit instead of relying
on two unrelated state numbers.

## How to read one move

Use a standing strike as the smallest complete example:

1. A pad produces a B press in `inputWords`.
2. `strikeInput` checks whether the wrestler is allowed to attack.
3. `attackSelection` chooses weak/strong, direction, and running context.
4. `strikes` starts an `AnimationPlayer` from the catalog clip.
5. `strikeGeometry` transforms authored joint samples into world-space hit
   tests.
6. `reactionRules` selects the receiver state.
7. `condition` applies damage and condition changes.
8. `Match` exposes the result to the debug renderer and Vue cards.

Grapples add a contact window and a paired engagement. Mat moves add legal
location checks, setup selectors, escape timers, and defeat callbacks. When a
selector is not known from source research, the engine reports a hook/gap and
the sandbox pauses. An explicit missing rule is safer for learning and data
validation than silently inventing gameplay.

## How to read the tests

The tests are executable design notes. Test names identify the rule promise;
fixture setup demonstrates the minimum state required to exercise it.

- `tests/combat/input.test.ts` starts with device-independent input words.
- `location`, `collision`, and `locomotion` build the spatial foundation.
- `strikes`, `strikeInput`, and `strikeExecution` walk through attack flow.
- `grapples`, `reversals`, and `mat` cover paired and grounded state machines.
- `damage`, `recovery`, `recoverySelection`, `timers`, `spirit`, and `taunts`
  cover slower condition systems.
- `tests/save/` demonstrates validation, migration, IndexedDB, images, and
  backup round trips.
- `tests/browser/` proves build, WebGL, file-input, reload, and storage edges
  that unit tests cannot observe.

When adding a rule, add a focused unit test before wiring it into a larger
state. When adding a browser-facing save or renderer path, add a browser test
for the boundary behavior too.

## The reference Create-A-Wrestler tool

[`reference/create-a-wrestler-poc/js/main.js`](../reference/create-a-wrestler-poc/js/main.js)
is a self-contained reference implementation, not the live Vue application.
It demonstrates a future wrestler composer:

- `data.js` owns roster records and browser storage;
- `look.js` and `rom-look.js` turn a wrestler into an asset recipe;
- `compose-core.js` performs texture/palette math without DOM dependencies;
- `composer.js` loads images and paints the recipe into canvases;
- `stage.js` builds the Babylon scene;
- `views.js` renders editor panes; and
- `main.js` coordinates the workflow.

The same architectural pattern appears in combat: keep pure domain
transformation separate from browser and renderer side effects.

## Commenting conventions

Comments should teach a reason, contract, invariant, or data boundary. Good
comments answer questions such as:

- What does this value mean in game units?
- Why is this update ordered before another update?
- Which source document or asset format does this field mirror?
- What must be true before a paired state can transition?
- Why is a missing selector reported instead of guessed?

Comments should not narrate obvious syntax. Prefer a short module overview and
focused comments beside invariants, formulas, coordinate conversions, state
transitions, persistence boundaries, and browser workarounds.

## Practical learning path

1. Run `npm install`, then `npm run test` and `npm run typecheck`.
2. Open the Combat Sandbox and use “single update” while watching the state
   cards.
3. Follow one B press through the standing-strike files above.
4. Change the test seed and observe which outcomes remain reproducible.
5. Read the mat tests to see how a multi-update interaction is modeled.
6. Open the Arena Editor and follow a draft through validation and IndexedDB.
7. Inspect the browser tests to see how the same contracts survive a build and
   reload.

