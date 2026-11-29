# Resource layout

Reviewed **2026-10-26**. [Project handoff](HANDOFF.md) records the current engine
modules, data gaps and next implementation steps.

`data/` and `assets/` share game domains. JSON describes resources; assets hold
runtime media. Resource IDs and filenames remain unchanged during this migration.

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
Empty domains use `.gitkeep` placeholders. The animation catalog lives
at `data/animations/animations.json`; VPG character definitions remain future work.

Arena models and textures currently serve multiple arena definitions, so they
live under `assets/environments/arenas/shared/`. For exclusive arena resources,
use `assets/environments/arenas/<arena-id>/{models,textures,audio}/`. Keep reusable
ring resources under `shared/ring/`. Existing model component directories such
as `models/stage/` and `models/floor/` retain their names.

For future wrestlers, use matching IDs in
`data/characters/wrestlers/<id>.json` and
`assets/characters/wrestlers/<id>/{models,textures}/`. Props follow the same
pattern within `environments/props/`. Animation clips belong in
`assets/animations/`, with their catalog at `data/animations/animations.json`.

Today's character models live flat in `assets/characters/models/<id>.glb`,
all on Steve Austin's rig. Combat hit bounds use the selected model at the
effective 0.01 root scale. The pre-CHAR-01 AKI Man export is available in
Git for reproducing the model rebuild.
[AKI Man rebuild instructions](characters/aki-man-rebuild.md)

For the combat kickoff, the existing roster input is
`data/reference/no-mercy/_all-wrestlers.json`: 64 wrestlers with 157 stored slots
and 49 profile fields each, plus costume indices covering 256 reference entries.
It replaces the missing minimized roster. Only `src/data/` may read this roster
or the research CSVs; game systems receive normalized typed data. Keep the
research inputs unchanged during milestones 1–3. Future migration/removal is
defined in [HFSM-BLUEPRINT.md §9](combat/HFSM-BLUEPRINT.md#9-data-the-machine-reads).

Milestones 1–3 are implemented. The current adapters still read these research
inputs, which remain unchanged; no migration/removal has taken place. The
`data/characters/` domain is not the runtime source for the imported roster.

Milestone 3 uses `data/animations/animation-file-map.json` and
`data/schemas/animation-file-map.schema.json` for No Mercy file numbers → GLB ids.
The explicit shared map now contains 321 file identities, including 63
locomotion clips and thirteen identities verified from embedded GLB source
metadata: grabs 11892/11893, lock-up loop 11905/11906, lock-up release
11907/11908, kneel 12168 and grapple defense/counter clips 11858/11859 and
11879–11882. The lock-up files have no source timing; they load with the
user-approved `UNVERIFIED` clocks (loop 30, release 26). Move record/role joins
supply 3,126 more identities.
`data/combat/reference-setup.json` holds the approved temporary fixed-master
and continuation-parent lookups, with schema
`data/schemas/reference-setup.schema.json`. The join, known gaps and implementation file plan
are in [the combat implementation decisions](combat/IMPLEMENTATION-DECISIONS.md).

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
Created wrestlers follow with Create-a-Wrestler. See the
[handoff roadmap](HANDOFF.md#persistence-roadmap) for when each slice lands.

Run `npm test` for all catalog schemas, arena discovery and asset resolution,
combat/animation references, animation GLB existence, and timing metadata checks. Run `npm run build` to check types and production asset bundling.
It regenerates the committed `dist/`; see the
[handoff's Git note](HANDOFF.md#validation-and-session-notes) before committing.
