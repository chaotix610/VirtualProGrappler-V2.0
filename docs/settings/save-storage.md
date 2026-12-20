# Implemented save storage contract

Implemented for [save-plan](save-file-plan.md) stages S1–S4 and S5-alpha
([PERSISTENCE-S4-S5-SPEC.md](PERSISTENCE-S4-S5-SPEC.md)): settings, custom
arenas, recovery drafts, imported texture images, Exhibition Singles match
progress and unlockables (`progress: 1`), created wrestlers and bundled wrestler
edits (`wrestlers: 1`), and `.vpg` backups. Championship, Survival and live
mid-match storage are later features.

## Local database and ownership

Database `vpg-player-data`, IndexedDB upgrade version **2**, has three stores:

|Store|Key|Contents|
|---|---|---|
|`metadata`|`workspace`|Workspace schema version, global revision, active save ID, controls/audio/reminder settings, settings revision and legacy-migration marker|
|`saves`|Inline `id`|UUID, name, timestamps, content revision, custom arenas, arena editor recovery draft, imported-image library, Exhibition progress and unlockables, created wrestlers, bundled wrestler edits, restore provenance and last backup download request|
|`images`|Inline `id`|Image bytes as a `Blob` plus MIME type, dimensions and byte length; added by upgrade version 2|

Records group content by save. There are no secondary indexes; at most 20
saves, 100 custom arenas, 64 imported images, 40 created wrestlers, 65 bundled
wrestler edits, 50 recent Exhibition matches, 200 Exhibition wrestler record
keys and 128 unlockables per save are supported.
Upgrading from version 1 creates only the `images` store and keeps existing
records. Workspace schema **5** stores progress and both wrestler lists inline
on each `SaveRecord` in database version **2**. Loading a legacy v1–v4
workspace produces a migrated view. The next successful commit writes version 5.

Startup obtains the origin's `vpg-player-data-writer` Web Lock for the page's
lifetime, opens/validates the database and creates the first save if needed.
Editable screens wait for initialization. The second tab uses a labeled
temporary copy; closing the owner and reloading reacquires durable ownership.
Browsers without Web Locks or IndexedDB also get temporary mode and export.

The coordinator serializes operations and coalesces settings/draft edits over
250 ms. All three stores commit in one transaction, with a global revision
check inside that transaction. Stale writers fail before mutation. The workspace
is published only after transaction completion. Settings apply immediately in
memory; failed settings/draft writes stay pending for Retry Saving or export.
An explicit arena Save or image import publishes only on commit. Failed/blocked
startup never overwrites an existing database; connection invalidation requires
reload.

Switching saves flushes pending writes. Draft writes and image imports capture
the save selected when they began; controls/audio/reminders remain global.
Custom arena IDs cannot collide with bundled definitions. Selecting a bundled
arena in the editor explicitly copies it into the selected save. Deletion only
removes the custom record.

### Imported images

An image's ID is the lowercase hex **SHA-256 of its stored bytes**. One
`images` record serves every save that lists that ID; each save's `images`
array holds its own membership (name and import time) with the content-derived
MIME type, dimensions and byte length. Saves must agree on those fields for a
shared ID. Every commit stores bytes for newly listed IDs, deletes bytes that no
save lists any more and aborts if a listed ID would have no bytes. Loading
refuses a workspace whose listed images are missing from the store.

Arena texture slots name an imported image as `user-image:<sha256>` in the
existing `arenaTextures`/`ringTextures` values; bundled values stay repository
paths. Any slot with a texture picker accepts an imported image (the slot
folders only organize bundled art). Preview images, models and colour keys
cannot be imported images. Validation resolves references against the owning
save's library, so bundled files and the developer authoring endpoint reject
them. A recovery draft's references count as uses.

Deleting an image is refused while any of the save's arenas or its recovery
draft uses it; the refusal names them, and no arena is rewritten. Unused images
delete after confirmation. Deleting a save or replacing it on restore removes
its memberships; the bytes go once no save lists them.

Renderers ask `acquireImageUrls` for object URLs. URLs are reference-counted,
created from the stored `Blob` for the lifetime of the scene or thumbnail that
holds them and revoked on release; they are never persisted. Temporary sessions
keep newly imported bytes in memory and read existing ones from the database.

### Import processing and limits

|Limit|Value|
|---|---|
|Formats|PNG and JPEG, identified from the bytes (signature and frame header), never from extension or reported type|
|Chosen file|≤ 32 MiB, ≤ 16384 px per side and ≤ 50 megapixels before decoding|
|Stored image|≤ 2048 px per side, ≤ 4 MP (2048 × 2048) and ≤ 4 MiB|
|Per save|≤ 64 images and ≤ 64 MiB of stored image bytes, counting unused images|

Every import decodes the file with its EXIF orientation applied
(`createImageBitmap`) and re-encodes it on a canvas: PNG stays lossless PNG,
JPEG becomes JPEG at quality 0.92. This drops all metadata, including location
data. Images over the side/pixel limit are scaled down; an encoding over 4 MiB
is shrunk again, up to three times, before the import is refused. The stored
bytes' header must match the requested format and size, and their hash becomes
the ID. Importing bytes already in the save returns the existing entry. Before
committing, an import or restore whose bytes would not fit the browser's
reported free quota (with 1 MiB headroom) is refused; a quota failure during
the transaction leaves the library unchanged.

### Exhibition progress and unlockables (S5-alpha)

Authoritative completed production Exhibition Singles results commit through
`saves.recordMatchResult(request)` on the serialized coordinator tail. Live 30
Hz combat state is never persisted, and `src/game/` never imports save code.
Only completed production matches with at least one enabled finish rule, zero
halts, active participants and at least one `"human"` participant are accepted;
`CPU vs. CPU` spectated matches and `Idle` practice runs are excluded by
default (`SAVE-D6`).

Every launch and Rematch generates a fresh lowercase UUID `runId` and captures
`saveId` before the bell. `recordMatchResult` deduplicates by `runId` inside the
single commit transaction: re-submitting an already committed `runId` returns
`{ committed: false, duplicate: true }` without changing counters, streaks,
unlockables or revisions. Temporary sessions apply and deduplicate results in
memory so `.vpg` export includes them; persistent write failures reject without
mutating committed state so Retry Saving can resubmit the exact request.

`exhibition.recentMatches` keeps at most **50** newest-first `MatchRecord`
entries with snapshotted `displayName` and `arenaDisplayName` values.
`exhibition.wrestlerRecords` keeps at most **200** keys, pruning the oldest
`lastPlayedAt` non-bundled key when inserting past 200; mirror matches increment
both wins and losses on the shared key. `unlockables` stores up to **128**
sorted unique namespaced IDs (`^[a-z][a-z0-9_]*:[a-z0-9_-]+$`) matched 1:1 by
provenance grants. `championship` (`null`), `survival` (`null`) and `currency`
(`0`) are reserved for Full S5 (`progress: 2`).

## Migration and validation

`save-v5.schema.json`, `backup-v4.schema.json`, `wrestler-v1.schema.json`,
`progress-v1.schema.json`, `unlockables-v1.schema.json`, and arena/control
schemas are enforced with runtime Ajv 2020. Frozen `save-v1` through `save-v4`,
`backup-v1` through `backup-v3`, and `backup-v2-controls-v2` validate historical data before ordered
migration. Semantic validation checks control ownership, stage/piece
compatibility, texture-slot membership, asset existence, save/arena IDs,
recovery references, library limits, imported-image references, Exhibition
progress counter consistency, match rule/result invariants and unlockable
provenance. Unsupported fields, future workspace versions (`> 5`) and future
backup/component versions fail without mutating local data.

Workspace version 1 migrates to version 2 by adding an empty image library to
each save. Version 2 migrates to version 3 by preserving the saved control
profile as P1 and initializing P2–P4 with Standard Gamepad bindings. Version 3
migrates to version 4 by adding `emptyProgress()` to each save. Version 4
migrates to version 5 by adding empty `wrestlers` and `bundledWrestlerEdits` lists. Fresh workspaces
give P1 both Keyboard & Mouse and Standard Gamepad bindings. Device assignments
belong to the current session and are absent from IndexedDB and portable
backups.

Legacy `vpg-control-mappings` and `vpg-audio` are read only when no database
workspace exists. Partial control mappings use the keyboard defaults as their
P1 baseline. Explicit assignments and empty arrays take precedence over the
defaults for omitted controls.
Legacy keys remain available, but are never reapplied over committed settings.
Invalid legacy JSON falls back to defaults and reports a migration message.

A validated `vpg.arenaEditor.draft` session record migrates separately. Bundled
editing IDs become new copies. The original key is removed only after its
recovery record commits. Recovery allows incomplete names/IDs while validating
all renderable resources. It never registers the draft as a playable arena.

### Wrestlers

The Character Editor stores one compact modular AKI look per wrestler with up to four
costumes. Created records use a `caw_<uuid>` ID. Bundled edits use the creator
roster slug and can be reverted to the bundled definition. Both record types
carry an editable combat profile and a donor moveset with sparse overrides.
Costume fields hold numeric creator selections, and the compiled model and
hit radii are derived at runtime. [Wave 4 checkpoint](../combat/IMPLEMENTATION-DECISIONS.md#38-wave-4-stage-1c-wrestler-persistence--2026-11-29)

Wrestler writes use the same serialized coordinator as arenas. The coordinator
keeps creation identity stable, increments the record revision with each
committed edit and publishes only the active save’s records. Deletion leaves
Exhibition history intact. Active created wrestlers retain their individual
records ahead of deleted wrestlers when the history index reaches its limit.
Startup, unrelated edits and backup export validate the stored record shape.
Wrestler edits and restores also load the combat catalog to check profile IDs,
bundled edit IDs and slot eligibility. If a catalog update invalidates a stored
override, the save and its records remain accessible. The override needs to be
repaired before it can be committed, restored or used in a match. A `null`
override clears the slot. Donor assignments retain reference repairs, and the
resolver rebuilds fixed, derived and continuation slots after applying overrides.

## Portable format

The `.vpg` download is a ZIP with transport type `application/zip`. `save.json`
contains format `virtual-pro-grappler`, `formatVersion: 4`, package
`gameVersion`, save identity/timestamps/revision, export time, settings revision,
component versions and an inventory. Database upgrade version, workspace
version, portable version and component versions are independent.

The controls component uses version **2** and stores one profile per slot at
`data/settings/controls/p1.json` through `data/settings/controls/p4.json`.
Audio, preferences, arenas, drafts, images, progress and wrestlers use version **1**. Audio
and preferences live in `data/settings/{audio,preferences}.json`. Custom arenas
use `data/environments/arenas/<id>.json`; the optional recovery record uses
`drafts/arenas/editor.json`. The whole library, including unused images, is in
`data/images/library.json` with each image's bytes at
`assets/images/<sha256>.<png|jpg>`, stored uncompressed. Exhibition progress and
reserved mode fields live in `state/progress.json` (`progress-v1.schema.json`),
and unlockables live in `state/unlockables.json` (`unlockables-v1.schema.json`),
both under `component: "progress"`, `schemaVersion: 1`. The `wrestlers` component
stores created records under `data/characters/wrestlers/<id>.json` and bundled
edits under `data/characters/edits/<id>.json`. Image inventory entries
also record ID, MIME type and dimensions. Only the selected save is exported.
Bundled assets are referenced by their stable resource paths, never copied.

Limits are **80 MiB archive** and **256 files**, including the manifest. The
file count applies across all components. The coordinator checks the combined
count before adding content, including a new recovery draft. If an arena
commit takes the last file while a draft update is queued, the draft stays
pending and other writes can proceed. Free a file to save the pending draft.
Deleting content or editing existing entries can bring an oversized local
save back within the limit. JSON entries are at most **128 KiB**
each and **8 MiB** together. Historical formats retain their 192-file and
64 KiB JSON entry limits. Current and historical formats allow
image entries at most **4 MiB** each and **64 MiB** together (**72 MiB**
extracted in all). The format accepts single-disk STORE/DEFLATE ZIPs with ASCII
JSON paths or content-named image paths, and matching local/central headers.
Directory records, ZIP64, encryption, data descriptors, symlinks,
traversal/duplicate names and unlisted entries are rejected. The exporter
produces this supported layout and re-hashes each image's bytes before writing
it.

The decoder inspects original headers before JSZip can normalize or merge names.
Each entry is streamed with an actual byte counter, then checked against its
declared length and CRC32. It never invokes whole-archive CRC extraction.
Entries extract sequentially. Each image's SHA-256 must equal its name and
inventory ID, and its header must match the recorded format and dimensions; the
library and the image files must describe the same bytes one for one. Staging
then decodes every image in the browser and compares its decoded size before
offering the restore. Historical format 1, format 2 (`controls: 1`) and format 2
(`controls: 2`) backups use their frozen manifest schemas (`backup-v1`,
`backup-v2`, `backup-v2-controls-v2`). Format 3 uses its frozen `backup-v3`
manifest. All three restore with empty wrestler lists. Format 1 restores with
an empty image library, and formats 1 and 2 restore with `emptyProgress()`. An opt-in
global settings restore from format 1 or format 2 (`controls: 1`) keeps the
archived P1 profile and sets P2–P4 to the Standard Gamepad defaults. Unknown
format versions such as `formatVersion: 5` and unsupported component versions
such as `progress: 2` or `wrestlers: 2` fail during staging.

Restore stages all extraction, hashing, decoding, schemas and references before
opening a write transaction. The default creates and activates a new UUID with
source provenance; replacement requires an explicit destination choice and
preserves the existing local ID/creation time. Global settings restore is
opt-in. Image bytes and records commit in the same transaction, deduplicated
against bytes already stored. A failed transaction keeps the previous selected
save/settings/catalog active.

Backup status means a **download request**, not confirmation that a file was
retained. It captures content and settings revisions without incrementing the
content revision. Later edits remain marked as needing backup. If autosave
fails, export can include the current valid in-memory settings/recovery draft
without claiming that revision is committed. Image bytes are read from the
database or temporary memory, so a disconnected database cannot export images.
Exit flushes before offering the reminder; actual uncommitted writes can trigger
a native unload warning.

### Measured memory

The archive path keeps JSZip: whole-archive buffering is acceptable at these
limits. Two Chromium runs at the limit (64 incompressible images, 61.3 MiB
library and archive) measured, as Chromium resident memory above its starting
level:

|Step|Time|Peak increase|
|---|---|---|
|Export|0.75–0.78 s|+304–305 MiB|
|Stage restore (extract, hash, decode)|0.9 s|+190–197 MiB|
|Commit restore|0.11–0.61 s|+5–116 MiB|

In Node, a 64 MiB archive encoded in about 0.3 s and decoded in about 0.4 s.
Raising the limits substantially would need a bounded (`File.slice`) reader
instead of buffering the archive.

## Verification

`tests/save/` covers transactions, migration (v1→v2→v3→v4→v5), revisions/queue
order, ownership, failed writes/restores, temporary sessions, hostile/corrupt
archives, image headers, import processing, library rules,
sharing/deduplication, deletion, quota failure, database upgrade, image backups,
and S5-alpha Exhibition progress/unlockables validation, idempotent commits,
ring-buffer/key pruning, wrestler records and Format v3/v4 round trips.
`tests/browser/` uses a
production build and real Chromium IndexedDB/Web Locks/WebGL. Run
`npm run test:browser` after installing Chromium with
`npx playwright install chromium`. Set `VPG_BUILD_DIR` to a temporary directory
to avoid rebuilding tracked `dist/`. Select an existing Chromium binary with
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

Browser coverage includes arena save/reload and clean-profile restore, global
settings hydration, draft recovery, multiple tabs, unavailable storage, aborted
transactions, cancelled/invalid imports, restore rollback, mapped menu input
and explicit Exit. Image coverage renders an imported texture in WebGL after
reload and after a clean-profile restore with no source file; checks orientation,
metadata removal, downscaling, duplicates, invalid files and deletion rules;
upgrades a real version 1 database; and records the near-limit memory above.
The production suite also exercises created/edited wrestler saves through
Singles launch, reload and backup/restore. See the
[handoff gate](../HANDOFF.md#validation-and-session-notes) for current
development combat/WebGL and production results.
