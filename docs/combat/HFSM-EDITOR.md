# Interactive HFSM Editor & Runtime

Virtual Pro Grappler V2 includes a development-only visual **Hierarchical Finite State Machine (HFSM) Editor** backed directly by structured JSON assets, static validation, a deterministic runtime interpreter, and a compiler bridge into the game's `StateRegistry`.

The editor opens the declarative sample and user-authored machines. The
existing combat runtime uses its TypeScript handlers. The generated
[live combat state map](state-diagram.html) shows that registry and includes
110 implemented states. To regenerate it, run
`bash docs/combat/state-diagram/run_all.sh`.

## Structured HFSM model

The structured JSON model (`data/hfsm/<id>.hfsm.json`, validated by `data/schemas/hfsm.schema.json`) is the single source of truth shared by:

1. **The visual editor** (`src/ui/HfsmEditor.vue` and `src/ui/hfsm/`), which edits the structured model directly and saves it through a dev-only Vite middleware (`tools/vite-hfsm-editor.mjs`, `apply: "serve"`).
2. **The static validator** (`src/game/hfsm/validate.ts`), which checks structural integrity, hierarchy invariants, reachability, VPG `numericId` bindings, and behavior-registry references.
3. **The deterministic runtime** (`src/game/hfsm/runtime.ts`), which executes hierarchical initial descent, LCA `onExit`/`onEnter` ordering, parent-to-leaf `onUpdate`, event bubbling, guard evaluation, and transition priority—also powering the editor's live **Simulate** debugger.
4. **The combat `StateRegistry` bridge** (`src/game/hfsm/combatBridge.ts`), which compiles a validated HFSM model + `HfsmBehaviorRegistry` directly into VPG's `StateRegistry` so the same JSON asset drives deterministic 30 Hz `Match` execution.

Graph assets never embed executable code. States and transitions reference **stable string IDs** for events, guards, and actions, resolved at runtime against a typed `HfsmBehaviorRegistry` (see `src/game/hfsm/sampleRegistry.ts`). Renaming a state's display `label` never breaks references.

## Running the Editor

Start the Vite dev server and open the editor directly or from the Main Menu's dev shortcut:

```sh
npm run dev
# Open http://localhost:8080/?hfsm=1
# (or click "HFSM editor" in the bottom-right corner on the Main Menu)
```

> **Production isolation:** `HfsmEditor` is lazy-loaded behind `import.meta.env.DEV` in `src/ui/App.vue`, and `tools/vite-hfsm-editor.mjs` uses `apply: "serve"`, so neither ships in production builds. If opened without the dev write endpoint, **Export JSON** and **Import JSON** remain available as a client-side fallback.

## Sample Wrestling Machine

`data/hfsm/wrestler-core.hfsm.json` provides an illustrative wrestling HFSM bound to `sampleWrestlerRegistry`:

- `Standing` (compound group, initial `Neutral`)
  - `Neutral` (`numericId: 1`)
  - `Moving` (`numericId: 3`)
  - `Attacking` (`numericId: 34`)
- `Grappled` (`numericId: 81`, `paired: true`)
- `ExecutingMove` (`numericId: 85`, `paired: true`)
- `Stunned` (`numericId: 50`)
- `Downed` (`numericId: 49`)
- `Recovering` (`numericId: 79`)

Gameplay events (`MOVE_INPUT`, `ATTACK_INPUT`, `GRAPPLE_CONNECTED`, `MOVE_SELECTED`, `TAKE_HEAVY_HIT`, `KNOCKDOWN`, `GET_UP_INPUT`), timer events (`STUN_RECOVERED`), and animation notifies (`ANIM_ATTACK_END`, `ANIM_MOVE_END`, `ANIM_RECOVER_END`) are explicitly distinguished in the registry rather than assuming animation timing drives every transition.

## Validation Diagnostics

`validateHfsm(doc, registry?)` reports actionable `error` and `warning` diagnostics with offending `stateId`, `transitionId`, and `refId`:

- **Errors:** missing machine/state/transition IDs, duplicate IDs, missing/non-group parent references, parent cycles, missing/invalid root or group `initialStateId`, leaf states with `initialStateId`, empty compound groups, missing transition source/target/event, unknown registry events/guards/actions, invalid or duplicate VPG `numericId` bindings.
- **Warnings:** unreachable states from root `initialStateId`, empty state labels.

Invalid models cannot silently start in `HfsmRuntime` or `compileHfsmToStateRegistry`; both throw `HfsmValidationError` with full diagnostics.

## Running Tests

```sh
# HFSM unit tests (schema, model ops, validation, runtime, StateRegistry bridge, dev persistence)
npx vitest run tests/hfsm/

# Full project unit suite and typecheck
npm run typecheck
npx vitest run --maxWorkers=2

# End-to-end Chromium verification of the HFSM Editor
npx playwright test --config playwright.combat.config.ts tests/browser-combat/hfsm-editor.spec.ts
```

## Current Limits & Future Work

- **Imperative combat handlers preserved:** Existing combat states in `src/game/combat/` (and the read-only reference map in `docs/combat/state-diagram.html`) remain unchanged for backward compatibility. Adopting the declarative HFSM for existing combat slices is incremental and opt-in via `combatBridge.ts`.
- **Paired two-wrestler engagements:** `StateNode.paired` metadata is preserved in the schema and `StateRegistry` bridge, while multi-wrestler atomic `Match.pair()` / `Match.release()` orchestration remains owned by combat engagement modules (solo compilation defaults `honorPairedFlags: false` so single-wrestler machines run through `Match.setState()`).
- **Multi-registry authoring UI:** The MVP ships with the built-in `wrestler-core` registry; additional game-subsystem registries (e.g. Spirit or Match Director sub-machines) can be registered in `BUILTIN_HFSM_REGISTRIES` (`src/game/hfsm/sampleRegistry.ts`).
- **Undo/redo & auto-layout:** Editing operations in `src/game/hfsm/model.ts` are pure and immutable, making an undo/redo stack and automatic layout straightforward follow-ups.
