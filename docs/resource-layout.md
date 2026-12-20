# Resource layout

Reviewed **2026-12-19**. [Project handoff](HANDOFF.md) records the current engine
modules, data gaps and next implementation steps.

`data/` and `assets/` share game domains. JSON describes resources; assets hold
runtime media. Keep established resource IDs stable across moves and renames.

```text
data/                            assets/
  animations/                      animations/
    animations.json
  characters/                      characters/
  combat/                          combat/
    moves.json
    move-slots.json
  environments/                    environments/
    stages.json                      arenas/
    arenas/<id>.json                   shared/
    props/                              models/
                                        textures/
                                        ring/
                                          models/
                                          textures/
                                     props/
  settings/                        settings/
    control-mappings.json
  ui/                              ui/
    main-menu.json                   fonts/
                                     textures/
                                       artwork/
                                       controller/
                                     audio/music/
                                     favicon.ico
  schemas/
  reference/no-mercy/               Temporary research inputs (no matching asset domain)
    _all-wrestlers.json
    nm-*.csv
```

Schemas stay centralized because they describe file types across domains.
Empty domains use `.gitkeep` placeholders. The animation catalog is
`data/animations/animations.json`. Authored wrestler profiles and their
models use `data/characters/<id>.json` and `assets/characters/models/<id>.glb`.
Singles roster membership is defined by
[`singlesRoster.ts`](../src/data/combat/singlesRoster.ts).

Arena models and textures currently serve multiple arena definitions, so they
live under `assets/environments/arenas/shared/`. For exclusive arena resources,
use `assets/environments/arenas/<arena-id>/{models,textures,audio}/`. Keep reusable
ring resources under `shared/ring/`. Existing model component directories such
as `models/stage/` and `models/floor/` retain their names.

Match wrestler models use the Austin-compatible rig. Modular Character Editor
parts live under `assets/characters/creator/`. Animation clips and their
metadata belong in `assets/animations/` and `data/animations/`.
[Animation guide](animations/README.md) ·
[Skinned-renderer rig packet](characters/skinned-renderer-rig-packet.md)

The 64-profile reference roster and research CSVs live in
`data/reference/no-mercy/`. Runtime adapters under `src/data/combat/` normalize
those inputs and compose them with authored and saved wrestler data. The
simulation receives typed values. Keep source exports intact and record
approved overrides in runtime data or adapters.

The numeric clip loader joins move records to the catalog by record and role.
It also reads **592** checked mappings from
[`animation-file-map.json`](../data/animations/animation-file-map.json).
[`reference-setup.json`](../data/combat/reference-setup.json) holds fixed
master and continuation-parent lookups. The loader reports missing source
data by identity. [Animation identities](animations/README.md#numeric-animation-file-identities)

Current session status and next steps live in `docs/HANDOFF.md`; numeric runtime
code is under `src/game/combat/`, reference adapters under `src/data/combat/`,
sandbox composition under `src/ui/combat/` and Babylon debug rendering under
`src/renderer/`. Do not add CSV imports to the simulation when supplying missing
selectors or expanding clip loading.

JSON asset paths are repository-relative strings beginning with `assets/`.
Use `resolveAsset()` or `requireAsset()` from `src/data/assets.ts` before giving
one to the browser. The registry discovers supported media throughout all domains
and Vite emits their build URLs. Raw authoring files can live in a domain's
`source/` directory, which the registry excludes. Files whose names contain `#`
are also excluded. Vite's public directory is disabled; models, fonts, audio,
and the favicon are bundled.

The Arena Editor discovers bundled definitions in `data/environments/arenas/`;
player Save writes custom copies to the selected browser save, and only the
explicit development authoring endpoint writes that directory. Stage
compatibility data lives in `data/environments/stages.json`. Default controls
remain in `data/settings/`.

Player data lives in IndexedDB with portable `.vpg` backups, as described in
the [save-system plan](settings/save-file-plan.md) and
[storage contract](settings/save-storage.md); adapters live under
`src/data/save/`. Custom arenas, recovery drafts and imported texture images
are separate from bundled repository resources: an imported image is named
`user-image:<sha256>` in a save's arena and never appears under `assets/`.
Created and edited wrestlers from **Character Editor** are stored per save in
IndexedDB and portable `.vpg` Format v4 backups (Workspace v5,
[PERSISTENCE-S4-S5-SPEC.md](settings/PERSISTENCE-S4-S5-SPEC.md)), while bundled
modular creator assets live under `assets/characters/creator/`. See
[HANDOFF.md](HANDOFF.md#what-runs) for the current feature status.

Run `npx vitest run --maxWorkers=2` to validate catalog schemas, arena discovery,
asset paths, and animation references and timing. Run `npm run typecheck` and
`npx vite build --outDir <temporary-dir> --emptyOutDir` for production checks
with isolated output. [Handoff validation](HANDOFF.md#validation-and-session-notes)
