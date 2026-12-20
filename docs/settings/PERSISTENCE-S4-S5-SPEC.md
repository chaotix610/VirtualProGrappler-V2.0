# Persistence S4 (Created Wrestlers) & S5 (Progress, Match History & Unlockables) Specification

Stage 1 architecture and storage contract on base commit `9d116af6` (`chaotix610/coordinate-project-implementation`). This document extends the implemented S1–S3 browser persistence and portable `.vpg` backup system to cover **S4 (Created Wrestlers / Create-a-Wrestler)** and **S5 (Progress, Match Records & Unlockables)** without breaking backward compatibility with existing v1–v3 IndexedDB workspaces or v1/v2 `.vpg` backups.

Wave 4 Stage 1C uses a compact modular AKI look and supports per-save bundled
wrestler edits. The implemented Workspace v5 and Format v4 contract is recorded
with the save coordinator and archive APIs. [Implemented storage contract](save-storage.md#wrestlers)

References: [Save roadmap](save-file-plan.md) · [Implemented storage contract](save-storage.md) · [Multiplayer controls contract](MULTIPLAYER-CONTROLS-CONTRACT.md) · [Match Director spec](../combat/MATCH-DIRECTOR-SPEC.md) · [Parameters spec](../combat/PARAMETERS.md) · [Character cleanup proposal](../characters/character-cleanup-plan.md) · [Project handoff](../HANDOFF.md#persistence-roadmap)

---

> **Current implementation (2026-12-19).** S4 and S5-alpha ship together in
> Workspace v5 and `.vpg` Format v4. The storage contract records the
> implemented schema, restore rules, and active-save roster integration. The
> stage diagrams below describe their design baselines. Full S5 still depends
> on Championship and Survival mode specs. [Storage contract](save-storage.md)

## 1. Current Baseline & Versioning Strategy

### 1.1 Implemented S1–S3 Baseline (`9d116af6`)

All application-owned persistent user data runs through one repository and one serialized coordinator under `src/data/save/`, keeping IndexedDB, archive I/O, and DOM storage completely outside `src/game/combat/`.

| Layer | Implemented value on `9d116af6` | Authoritative source |
| --- | --- | --- |
| IndexedDB database | `vpg-player-data`, `DATABASE_VERSION = 2`, 3 stores: `metadata` (key `"workspace"`), `saves` (`keyPath: "id"`), `images` (`keyPath: "id"`) | [repository.ts](../../src/data/save/repository.ts), [save-storage.md](save-storage.md#local-database-and-ownership) |
| Workspace schema | `WORKSPACE_VERSION = 3` (`save-v3.schema.json`; frozen `save-v1` and `save-v2` retained for ordered migration) | [types.ts](../../src/data/save/types.ts), [save-v3.schema.json](../../data/schemas/save-v3.schema.json) |
| Portable backup format | `FORMAT_VERSION = 2` (`.vpg` ZIP with `application/zip`; `backup-v2-controls-v2.schema.json`, plus frozen `backup-v1` and `backup-v2` for legacy restore) | [archive.ts](../../src/data/save/archive.ts), [backup-v2-controls-v2.schema.json](../../data/schemas/backup-v2-controls-v2.schema.json) |
| Component versions | `COMPONENTS = { controls: 2, audio: 1, preferences: 1, arenas: 1, drafts: 1, images: 1 }` | [types.ts](../../src/data/save/types.ts) |
| Concurrency & writes | Lifetime Web Lock `vpg-player-data-writer` (`ifAvailable: true`), single promise tail in `SaveCoordinator`, 250 ms debounce for settings/drafts, atomic single-transaction commit across all 3 stores with `expectedRevision` check inside the transaction | [coordinator.ts](../../src/data/save/coordinator.ts), [repository.ts](../../src/data/save/repository.ts) |
| Temporary mode & invalidation | Second tab or missing Web Locks/IndexedDB enters labeled temporary session with in-memory image map and working `.vpg` export; connection loss (`onversionchange`/`onclose`) surfaces error without silently downgrading to temporary mode | [coordinator.ts](../../src/data/save/coordinator.ts), [runtime.ts](../../src/data/save/runtime.ts) |
| Staged atomic `.vpg` restore | `inspectZip` validates central & local headers before JSZip normalization, bounded `internalStream` extraction with byte counter & CRC32, manifest schema dispatch, SHA-256 & `sniffImage` check, browser `verifyDecodes`, `ensureSpace` (1 MiB `STORAGE_MARGIN`), then single-transaction atomic commit (new UUID default or explicit replace, opt-in global settings) | [archive.ts](../../src/data/save/archive.ts), [images.ts](../../src/data/save/images.ts), [imageCodec.ts](../../src/data/save/imageCodec.ts) |
| Shared SHA-256 image library | Content-addressed `Blob` storage in `images` store keyed by hex SHA-256 of re-encoded PNG/JPEG bytes; per-save membership (`LibraryImage`); reference counting via `imageUsage` refuses deletion while used by an arena or recovery draft; unreferenced Blobs GC'd atomically on commit; renderers acquire ref-counted object URLs via `acquireImageUrls` | [images.ts](../../src/data/save/images.ts), [userImages.ts](../../src/data/userImages.ts), [save-storage.md](save-storage.md#imported-images) |

Current numeric budgets (`LIMITS` in [types.ts](../../src/data/save/types.ts)):

| Limit | Value | Notes |
| --- | --- | --- |
| `saves` | `20` | Max local saves per workspace |
| `arenas` | `100` | Max custom arenas per save |
| `images` / `libraryBytes` | `64` images / `64 MiB` | Per save, counting unused images |
| `imageBytes` / `imageSide` / `imagePixels` | `4 MiB` / `2048 px` / `4 MP` | Per stored re-encoded PNG/JPEG |
| `importFileBytes` / `importSide` / `importPixels` | `32 MiB` / `16384 px` / `50 MP` | Pre-decode import gate |
| `archiveBytes` / `extractedBytes` | `80 MiB` / `72 MiB` | Portable `.vpg` ZIP limits (JSZip verified in Chromium: +305 MiB export / +197 MiB stage peak) |
| `entries` | `192` (`maxItems: 191` + `save.json`) | Current S3 max populated entries = `173` (1 manifest + 4 controls + 2 settings + 100 arenas + 1 arena draft + 1 library + 64 images) |
| `entryBytes` / `jsonBytes` | `64 KiB` / `8 MiB` | Per JSON file and total JSON bytes in a backup |

### 1.2 Decoupled Version Dimensions for S5 and S4

As established in [save-storage.md](save-storage.md#portable-format) and [MULTIPLAYER-CONTROLS-CONTRACT.md](MULTIPLAYER-CONTROLS-CONTRACT.md#version-and-storage-choice), four version axes evolve independently:

1. **`DATABASE_VERSION` (IndexedDB physical object-store layout):**
   - **Keep `DATABASE_VERSION = 2`** for both S5-alpha and S4 (`SAVE-D1`).
   - Store `progress` (S5) and `wrestlers` + `cawDrafts` (S4) inline on each `SaveRecord` inside the existing `saves` object store—matching `arenas`, `drafts`, and `images` memberships.
   - **Rationale:**
     - Bounded per-save JSON stays compact (`≤ 57 KiB` worst-case for S5-alpha progress + unlockables; typical `80–160 KiB` for 40 sparse created wrestlers), trivial for IndexedDB structured clone.
     - `IndexedDbRepository.commit()` already commits `metadata`, `saves`, and `images` in one atomic transaction with an in-transaction global revision check.
     - Avoiding an IndexedDB object-store upgrade eliminates multi-tab `onupgradeneeded` blocking risk during S5-alpha and S4 rollouts while leaving the DB v1 → v2 (`images` store creation) upgrade path untouched.
     - If a future Full S5 mode or larger catalog ever requires secondary indexes or multi-megabyte per-save records, `DATABASE_VERSION` can advance to `3` independently without altering `.vpg` backups.

2. **`WORKSPACE_VERSION` (IndexedDB logical workspace schema, `save-v*.schema.json`):**
   - Advance by 1 per structural addition to `Workspace` / `SaveRecord`, freezing every historical schema file untouched:
     - **v1 (`save-v1.schema.json`, frozen):** S1–S2 baseline (single-profile controls, arenas, arena recovery draft).
     - **v2 (`save-v2.schema.json`, frozen):** S3 (adds `save.images` library membership).
     - **v3 (`save-v3.schema.json`, frozen):** Multiplayer controls (P1–P4 `PlayerControlMappings`).
     - **v4 (`save-v4.schema.json`, S5-alpha):** Adds `save.progress` (Exhibition Singles stats/history, `unlockables`, and reserved `championship`/`survival`/`currency` buckets).
     - **v5 (`save-v5.schema.json`, S4):** Adds `save.wrestlers` (`CreatedWrestlerRecord[]`) and `save.cawDrafts` (`CawRecovery[]`).
   - *Sequencing note:* Because S5-alpha can land immediately with Wave 3 Production Singles while S4 lands later with Create-a-Wrestler UI (`SAVE-D9`), v4 is assigned to S5-alpha and v5 to S4. If approvals invert the order (S4 first or both together), the two migration steps remain orthogonal and keep the exact same freeze-and-step rule.

3. **`FORMAT_VERSION` (Portable `.vpg` manifest container, `backup-v*.schema.json`):**
   - Bump `FORMAT_VERSION` whenever a new component key enters `manifest.components` or container limits (`entries`) change:
     - **Format 1 (`backup-v1.schema.json`, frozen):** `controls: 1`, `audio: 1`, `preferences: 1`, `arenas: 1`, `drafts: 1` (`maxItems: 128`).
     - **Format 2 / Controls 1 (`backup-v2.schema.json`, frozen):** Adds `images: 1` and `BackupImageEntry` (`maxItems: 191`).
     - **Format 2 / Controls 2 (`backup-v2-controls-v2.schema.json`, frozen):** Advances `controls: 2` (`p1.json`–`p4.json`).
     - **Format 3 (`backup-v3.schema.json`, S5-alpha):** Adds `progress: 1` requiring `state/progress.json` and `state/unlockables.json` (`entries.minItems: 9`, with explicit `contains` rules mirroring `backup-v2-controls-v2.schema.json`); max populated entries = `175 ≤ 192` (`maxItems: 191` unchanged).
     - **Format 4 (`backup-v4.schema.json`, S4):** Adds `wrestlers: 1` (`data/characters/wrestlers/<id>.json`, `drafts/wrestlers/caw.json`); bumps `LIMITS.entries` from `192` to **`256`** (`entries.maxItems: 255`) because 1 manifest + 4 controls + 2 settings + 100 arenas + 1 arena draft + 40 wrestlers + 1 CAW draft + 1 library + 64 images + 2 progress files = `216` max files. Archive byte ceiling stays **80 MiB** (`LIMITS.jsonBytes = 8 MiB`, `LIMITS.libraryBytes = 64 MiB`, `LIMITS.extractedBytes = 72 MiB`), preserving the Chromium JSZip memory envelope measured in [save-storage.md](save-storage.md#measured-memory).

4. **`COMPONENTS` (Per-component payload schema versions):**

| Component | Baseline (`9d116af6`) | S5-alpha (Format 3) | S4 (Format 4) | Archive path(s) |
| --- | :---: | :---: | :---: | --- |
| `controls` | `2` | `2` | `2` | `data/settings/controls/p{1..4}.json` |
| `audio` | `1` | `1` | `1` | `data/settings/audio.json` |
| `preferences` | `1` | `1` | `1` | `data/settings/preferences.json` |
| `arenas` | `1` | `1` | `1` | `data/environments/arenas/<id>.json` |
| `drafts` | `1` | `1` | `1` | `drafts/arenas/editor.json` |
| `images` | `1` | `1` | `1` | `data/images/library.json`, `assets/images/<sha256>.<png\|jpg>` |
| `progress` | — | **`1`** | `1` | `state/progress.json`, `state/unlockables.json` |
| `wrestlers` | — | — | **`1`** | `data/characters/wrestlers/<id>.json`, `drafts/wrestlers/caw.json` |

Keeping `drafts/wrestlers/caw.json` governed by `COMPONENTS.wrestlers` (paralleling how `COMPONENTS.images` owns both `library.json` and `assets/images/*`) leaves `COMPONENTS.drafts = 1` frozen for arena recovery drafts and keeps the CAW record and CAW recovery schemas versioned together.

### 1.3 Forward-Migration & Strict Rejection Guarantees

**IndexedDB migration chain (`src/data/save/migrations.ts`):**

```text
v1 ──(validateWorkspaceV1)──▶ v2 (+images:[])
   ──(validateWorkspaceV2)──▶ v3 (controls → P1–P4)
   ──(validateWorkspaceV3)──▶ v4 (+progress: emptyProgress())
   ──(validateWorkspaceV4)──▶ v5 (+wrestlers:[], +cawDrafts:[])
   ──(validateWorkspace)────▶ live Workspace
```

- Every existing v1, v2, and v3 IndexedDB database validates against its frozen historical schema before each step and migrates in memory with zero data loss: controls, audio, reminders, custom arenas, arena recovery drafts, image libraries, revisions, source provenance, and `lastBackup` remain intact.
- Missing new components receive deterministic empty valid collections (`emptyProgress()`, `wrestlers: []`, `cawDrafts: []`).
- As in S3, loading an older workspace produces a migrated in-memory view; the next committed write persists the current `WORKSPACE_VERSION`.
- Any unknown or future `schemaVersion` (e.g., `schemaVersion > WORKSPACE_VERSION` or non-integer) throws `"Unsupported local save version (<v>). Update the application before opening this local save."` without mutating or overwriting IndexedDB.

**Portable `.vpg` restore compatibility (`src/data/save/archive.ts`):**

| Backup manifest | Decoder dispatch | Defaulted fields on restore |
| --- | --- | --- |
| `formatVersion: 1` (`controls: 1`) | Frozen `backup-v1.schema.json` | P2–P4 Standard Gamepad defaults (if settings opt-in), `images: []`, `progress: emptyProgress()`, `wrestlers: []`, `cawDrafts: []` |
| `formatVersion: 2`, `controls: 1` | Frozen `backup-v2.schema.json` | P2–P4 Standard Gamepad defaults (if settings opt-in), `progress: emptyProgress()`, `wrestlers: []`, `cawDrafts: []` |
| `formatVersion: 2`, `controls: 2` | Frozen `backup-v2-controls-v2.schema.json` | `progress: emptyProgress()`, `wrestlers: []`, `cawDrafts: []` |
| `formatVersion: 3`, `progress: 1` | `backup-v3.schema.json` | `wrestlers: []`, `cawDrafts: []` (once S4 lands) |
| `formatVersion: 4`, `progress: 1`, `wrestlers: 1` | `backup-v4.schema.json` | None (all components populated and validated) |
| Unknown `formatVersion`, extra `components` key, or future component version (e.g. `progress: 2`, `wrestlers: 2`, `controls: 3`) | **Rejected before staging completes** | Explicit diagnostic naming the unsupported `formatVersion` or `component@version`; zero IndexedDB mutation |

Every manifest schema retains `"additionalProperties": false` on root, `components`, and entry objects, preserving S2/S3's refusal to silently drop unrecognized future data.

---

## 2. Persistence S4 — Created Wrestlers (Create-a-Wrestler Data & Storage Contract)

### 2.1 Separation from Bundled & Reference Roster Data

- **Immutable bundled resources:**
  - `data/reference/no-mercy/_all-wrestlers.json` (64 reference profiles × 49 fields and 157 stored moveset slots; [profiles.ts](../../src/data/combat/profiles.ts), [catalog.ts](../../src/data/combat/catalog.ts)) stays unchanged as the read-only combat donor and research catalog.
  - `data/characters/*.json` (currently [steve_austin.json](../../data/characters/steve_austin.json) and [aki_man.json](../../data/characters/aki_man.json), plus future bundled characters adopting [character-cleanup-plan.md](../characters/character-cleanup-plan.md)) remain read-only bundled roster definitions.
  - The 23 Austin-rig 19-joint GLBs under `assets/characters/models/*.glb` (excluding `assets/characters/models/legacy/**`, CHAR-D5, per [assets.ts](../../src/data/assets.ts)) remain bundled assets referenced by repository path, never copied into saves or `.vpg` backups.
- **Player-owned user layer:**
  - Created wrestlers live exclusively in the selected local save (`SaveRecord.wrestlers`) and its optional recovery draft (`SaveRecord.cawDrafts`).
  - Copying/cloning a bundled wrestler as a CAW starting template creates a new `CreatedWrestlerRecord` with a fresh `caw_<uuid>` ID; editing or deleting it never modifies or hides the bundled wrestler.

### 2.2 Canonical Editable Wrestler Schema (`CreatedWrestlerRecord`)

```ts
export type WrestlerSource = "bundled" | "user";

export interface WrestlerMaterialOverride {
  /** Optional CSS color tint (`#rrggbb` or `rgba(...)`, matching arenas.schema.json css_color). */
  readonly color?: string;
  /** Optional texture replacement: `user-image:<sha256>` from this save's library, or an approved bundled character texture path. Never a Blob/data URL. */
  readonly texture?: string;
}

export interface CreatedWrestlerAppearance {
  /** Bundled Austin-rig GLB path (`^assets/characters/models/[a-z0-9_]+\\.glb$`, excluding `legacy/`). */
  readonly baseModelPath: string;
  /** Fixed rig contract for v1, matching `src/data/combat/skeleton.ts` (19 joints) and character-cleanup-plan.md. */
  readonly rigProfile: "aki_19";
  /** Optional custom portrait (`user-image:<sha256>` from this save's library, or approved bundled portrait path). */
  readonly portrait?: string;
  /** Semantic texture slots (future modular CAW / shader hooks): face, torso, tights, boots, logo. */
  readonly textureSlots?: Readonly<Partial<Record<"face" | "torso" | "tights" | "boots" | "logo", string>>>;
  /** Per-material tint and texture overrides keyed by GLB material name (e.g. `Material_0`..`Material_22`), max 32 entries. */
  readonly materialOverrides?: Readonly<Record<string, WrestlerMaterialOverride>>;
}

export interface CreatedWrestlerCombatProfile {
  /** Bundled reference wrestler ID from `combatCatalog.wrestlers` supplying immutable defaults for non-editable legacy parameters. */
  readonly baseProfileId: string;
  /** Literal billed gameplay weight in pounds (`100..600`). Drives `weightFactor` and `weightClass` (`0x400`/`0x800`/`0x1000`). */
  readonly weightLb: number;
  /** Locomotion speed (`parameters[0]`): `1 | 2 | 3` (`Body` throws outside `1..3`). */
  readonly speed: 1 | 2 | 3;
  /** Stance/locomotion style (`BodySetup.movementStyle`): integer `0..6` (`Body` throws outside `0..6`). */
  readonly movementStyle: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** Offense attributes (`parameters[10..14]`): each integer `1..5` (PARAMETERS.md §1.1). */
  readonly attack: Readonly<Record<Part, 1 | 2 | 3 | 4 | 5>>;
  /** Defense attributes (`parameters[15..19]`): each integer `1..5` (PARAMETERS.md §1.1). */
  readonly defence: Readonly<Record<Part, 1 | 2 | 3 | 4 | 5>>;
  /** Submission skill (`parameters[22]`): `0` = Expert, `1` = Normal, `2` = Novice (`damageRules.ts` throws outside `0..2`). */
  readonly submissionSkill: 0 | 1 | 2;
  /** Front reversal variant style (`parameters[1]`): integer `0..5` (`reversalRules.ts` 6-style table). */
  readonly reversalStyle: 0 | 1 | 2 | 3 | 4 | 5;
  /** Dive reach multiplier index (`parameters[20]`): integer `0..4` (`[0.70, 0.85, 1.00, 1.15, 1.30]` in `turnbuckle.ts`). */
  readonly diveReach: 0 | 1 | 2 | 3 | 4;
  /** Bleed tendency (`parameters[2]`): integer `0..3` (`0` = cannot bleed). */
  readonly bleedTendency: 0 | 1 | 2 | 3;
  /** Spirit delta while bleeding (`parameters[5]`): integer `0..3` (`[-1, 0, +1, +1]`; `damageRules.ts` throws outside `0..3`). */
  readonly bleedingSpiritCode: 0 | 1 | 2 | 3;
  /** Standing health regen per 60 updates (`parameters[3]`): integer `1..6`. */
  readonly standingRegen: number;
  /** Bleeding health regen per 90 updates (`parameters[4]`): integer `0..4`. */
  readonly bleedingRegen: number;
  /** Preferred weapon code (`parameters[9]`): integer `0..63`. */
  readonly specificWeapon: number;
  /** Finisher marker slots (`parameters[27]`, `parameters[30]`): each `0` (none) or a valid slot `1..291`. */
  readonly finisherSlots: readonly [number, number];
  /** Explicit combat flags translated into `parameters[45]` (weight-class bits `0x1c00` are always computed from `weightLb`). */
  readonly combatFlags: {
    /** Sets bit `0x2000` (required for whip counters in `locomotion.ts`; default `true`). */
    readonly counterCapable: boolean;
    /** Sets bit `0x2` (combo style; default `false`). */
    readonly comboStyle: boolean;
  };
}

export interface CreatedWrestlerMoveset {
  /** Bundled donor wrestler ID from `combatCatalog.wrestlers` (64 reference wrestlers). */
  readonly donorId: string;
  /**
   * Sparse overrides on top of `donorId`'s 157 stored slots.
   * Key: canonical positive integer string (`"1"`..`"291"`) of a `fill === "stored"` & `assignable: true` slot.
   * Value: base `MoveMaster.id` (`master.id === master.familyBase`) or `null` to leave the slot empty.
   */
  readonly slotOverrides: Readonly<Record<string, number | null>>;
}

export interface CreatedWrestlerRecord {
  readonly schemaVersion: 1;
  readonly source: "user";
  /** Stable collision-free ID: `^caw_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$`. */
  readonly id: string;
  /** Full billing name, trimmed non-empty, 1..40 chars. */
  readonly displayName: string;
  /** HUD / scoreboard short name, trimmed non-empty, 1..16 chars. */
  readonly shortName: string;
  /** Optional ring nickname, 0..40 chars. */
  readonly ringName?: string;
  /** Cosmetic billing height in inches (48..96, default 74 = 6'2"). Does not alter model scale or hit radii. */
  readonly billedHeightIn: number;
  readonly createdAt: string; // ISO-8601 UTC date-time
  readonly updatedAt: string; // ISO-8601 UTC date-time
  readonly revision: number;  // Nonnegative integer, incremented per committed edit
  readonly appearance: CreatedWrestlerAppearance;
  readonly combatProfile: CreatedWrestlerCombatProfile;
  readonly moveset: CreatedWrestlerMoveset;
}
```

#### Identity & Collision Rules (`SAVE-D2`)

- **Namespace:** Every created wrestler uses `caw_<uuid>` (`^caw_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$`) plus `"source": "user"`.
- **Zero collisions:** All bundled and reference IDs (`steve-austin`, `aki-man`, `the-rock`, or future `steve_austin` per [character-cleanup-plan.md](../characters/character-cleanup-plan.md)) are disjoint from `caw_<uuid>` by regex, and `validateSave` additionally asserts `!bundledWrestlerIds().has(wrestler.id)` and uniqueness within `save.wrestlers`.
- **Rename stability:** Changing `displayName` or `shortName` never changes `id`, preserving S5 per-wrestler W-L-D records and match history links across edits.

#### Appearance, Model Binding & Hit-Radius Rules

- `baseModelPath` MUST resolve through `resolveAsset` ([assets.ts](../../src/data/assets.ts)) and appear in a centralized bundled character model allowlist in `src/data/wrestlers.ts` (initially the 23 Austin-rig 19-joint GLBs under `assets/characters/models/*.glb`: `aki_man.glb`, `al_snow.glb`, `albert.glb`, `andre_the_giant.glb`, `big_boss_man.glb`, `bradshaw.glb`, `british_bulldog.glb`, `buh_buh_ray_dudley.glb`, `bull_buchanan.glb`, `cactus_jack.glb`, `chris_benoit.glb`, `chris_jericho.glb`, `christian.glb`, `chyna.glb`, `crash.glb`, `d_lo_brown.glb`, `d_von_dudley.glb`, `dean_malenko.glb`, `eddie_guerrero.glb`, `edge.glb`, `essa_rios.glb`, `faarooq.glb`, `steve_austin.glb`). Paths under `assets/characters/models/legacy/` or with `user-image:` prefixes are strictly rejected.
- If [character-cleanup-plan.md](../characters/character-cleanup-plan.md) later renames `<id>.glb` → `<id>_attire_01.glb`, a single explicit path-alias map in `src/data/wrestlers.ts` (or a `wrestlers: 1 → 2` migration) updates saved `baseModelPath` references transparently without breaking existing saves.
- **Texture references:** `portrait`, `textureSlots[*]`, and `materialOverrides[*].texture` accept ONLY:
  1. `user-image:<sha256>` whose `<sha256>` exists in the owning save's `save.images` library, OR
  2. an approved bundled character texture path resolving via `resolveAsset`.
  - `blob:`, `data:`, `http:`, `https:`, and relative traversal paths are rejected by schema and semantic validation.
- **Color tints:** `materialOverrides[*].color` reuses `arenas.schema.json#/$defs/css_color` (`#rrggbb` or `rgba(...)`).
- **Hit radii:** Never stored in `CreatedWrestlerRecord`. Match setup derives and caches normalized hit radii from `baseModelPath` at `COMBAT_MODEL_ROOT_SCALE = 0.01` via `CombatModelResources` ([hitRadii.ts](../../src/data/combat/hitRadii.ts), `CHAR-D3`).

#### Combat Profile Bounds & Deterministic Conversion (`SAVE-D3`)

Every combat parameter read by `src/game/combat/` is explicitly bounded so a created wrestler can **never** trigger a `RangeError`, out-of-bounds table lookup, or `NaN` during 30 Hz simulation:

| Field | `parameters[i]` / target | Raw `allParams` range | Safe CAW contract | Why enforced (audited source) |
| --- | --- | --- | --- | --- |
| `speed` | `parameters[0]` & `BodySetup.speed` | `0..7` | **`1 \| 2 \| 3`** | [body.ts](../../src/game/combat/body.ts) and [profiles.ts](../../src/data/combat/profiles.ts) throw outside `1..3` |
| `movementStyle` | `BodySetup.movementStyle` | — | **`0..6`** | [body.ts](../../src/game/combat/body.ts) throws `"Unsupported locomotion profile"` outside `0..6` |
| `reversalStyle` | `parameters[1]` | `0..15` | **`0..5`** | [reversalRules.ts](../../src/game/combat/reversalRules.ts) indexes 6-element `styles[0..5]` |
| `bleedTendency` | `parameters[2]` | `0..7` | **`0..3`** | [damageRules.ts](../../src/game/combat/damageRules.ts) requires nonnegative int; `0..3` matches observed roster |
| `standingRegen` / `bleedingRegen` | `parameters[3]` / `parameters[4]` | `0..15` | **`1..6`** / **`0..4`** | [condition.ts](../../src/game/combat/condition.ts) 60/90-update regen ticks; prevents immortal regen |
| `bleedingSpiritCode` | `parameters[5]` | `0..7` | **`0..3`** | **`damageRules.ts:bleedingSpiritBonus` throws `RangeError` if `> 3`** |
| `specificWeapon` | `parameters[9]` | `0..63` | **`0..63`** | Matches `authoredRanges[9]` in [profiles.ts](../../src/data/combat/profiles.ts) |
| `attack.*` / `defence.*` | `parameters[10..14]` / `[15..19]` | `0..15` | **`1..5` each, sum `10..30`** | [PARAMETERS.md](../combat/PARAMETERS.md#11-point-budget-vpg-design-rule); Factor 2 scales `+10% * max(0, A - B)` |
| `diveReach` | `parameters[20]` | `0..7` | **`0..4`** | [turnbuckle.ts](../../src/game/combat/turnbuckle.ts) indexes 5-element `[0.70, 0.85, 1.00, 1.15, 1.30]` |
| `weightLb` → `weightFactor` & `weightClass` | `parameters[21]` & `parameters[45] & 0x1c00` | `weightFactor: 0..31` (`100..1443 lb`) | **`100..600` integer lb** | [profiles.ts](../../src/data/combat/profiles.ts) computes `weightFactor = Math.floor((weightLb - 100) / 42)` (throws if `< 0` or `> 31`); `100..230` → Light `0x400`, `231..399` → Heavy `0x800`, `400..600` → Giant `0x1000` |
| `submissionSkill` | `parameters[22]` | `0..7` | **`0 \| 1 \| 2`** | **`damageRules.ts:submissionSkillBonus` throws `RangeError` if `> 2`** (`0` Expert, `1` Normal, `2` Novice) |
| `finisherSlots` | `parameters[27]`, `parameters[30]` | `0..511` | **`0` or `1..291`** | [condition.ts](../../src/game/combat/condition.ts) compares against active slot number `1..291` |
| `combatFlags` | `parameters[45]` | `0..4294967295` | `counterCapable` (`0x2000`), `comboStyle` (`0x2`) | [locomotion.ts](../../src/game/combat/locomotion.ts) checks `0x2000` for whip counters; `0x1c00` always derived from `weightLb` |

**Conversion pipeline (`createdWrestlerToProfile`):**

1. Clone the 49-element `sourceParameters` from `baseProfileId` in `rosterSource` ([profiles.ts](../../src/data/combat/profiles.ts)), preserving undocumented legacy indices (`6–8`, `23–26`, `28–29`, `31–44`, `46–48`, and non-weight/non-editable bits of `45`).
2. Apply all editable `combatProfile` fields (indices `0..5`, `9..20`, `22`, `27`, `30`, and `0x2000`/`0x2` on `45`).
3. Run the shared `applyWeight(parameters, weightLb)` helper from [profiles.ts](../../src/data/combat/profiles.ts) to compute `weightFactor` (`parameters[21]`) and `weightClass` (`parameters[45] & 0x1c00`), validating all 49 indices against `authoredRanges`.
4. Return a deeply frozen `AuthoredProfile` (`id: record.id`, `name: record.displayName`, `shortName: record.shortName`, `displayName: record.displayName`, deterministic nonnegative `rosterIndex`, `costumeIndices: Object.freeze([0])`, frozen `sourceParameters`, frozen `parameters`, `weightLb`, `weightFactor`, `weightClass`).

#### Moveset Definition & Validation (`SAVE-D4`)

Storing `donorId` + sparse `slotOverrides` keeps records compact (~2–4 KiB vs. ~15+ KiB for a full 157-slot dump) and resilient to future `reference-setup.json` repairs or catalog additions:

1. **Structural & catalog checks (`validateWrestler`):**
   - `donorId` MUST match one of the 64 wrestlers in `combatCatalog.wrestlers` ([catalog.ts](../../src/data/combat/catalog.ts)).
   - `Object.keys(slotOverrides).length <= 157`.
   - Every key MUST be a canonical positive integer string (`^[1-9][0-9]*$`) whose numeric slot exists in `combatCatalog.slots` ([slots.ts](../../src/data/combat/slots.ts)) with `fill === "stored"` and `assignable === true` in [move-slots.json](../../data/combat/move-slots.json). All `fixed`, `derived`, `unused`, and `combo_only` slots (`65`, `284`) are rejected because [movesets.ts](../../src/data/combat/movesets.ts) (`resolveMoveset`) requires exactly the 157 stored slots.
   - Every non-null `masterId` value MUST:
     1. Exist in `combatCatalog.masters` ([masters.ts](../../src/data/combat/masters.ts)).
     2. Be a base family master (`master.id === master.familyBase`), preventing derived variants from corrupting `resolveMoveset`'s `base.master + 2 * definition.variant` derivation.
     3. Not be a no-animation sentinel (`!master.noAnimation`, i.e., reject `13090/13091`; use explicit `null` to clear a stored slot).
     4. Have both `actorFile` and `receiverFile` present in `combatCatalog.animationFiles` and `combatCatalog.timings` (rejecting every master in `combatCatalog.issues`, such as the 19 missing-receiver identity gaps including `17524`).
     5. Pass **slot-category eligibility** against [move-slots.json](../../data/combat/move-slots.json) and [animations.json](../../data/animations/animations.json) (with [moves.json](../../data/combat/moves.json) supplying CAW picker metadata/labels): verify that at least one `category_id` linked to `master.record` in `animations.json`'s `moves[]` belongs to the target slot's `nm_categories` array in `move-slots.json` (verified to match **8,733 / 8,733** unambiguous stored assignments across all 64 reference wrestlers with zero false rejections), or that `moves.json.slot_ids` explicitly includes the target slot's `slot_id`.
2. **Runtime resolution (`resolveCreatedWrestlerMoveset`):**
   - Load `donorId`'s 157 stored slots from `rosterSource` with `reference-setup.json` repairs applied (same repair pass as `resolveReferenceMoveset`).
   - Overlay each `[slotStr, masterId]` from `slotOverrides` (`masterId === null` clears `master` and `animationFile`; non-null sets `{ slot, master: masterId }`).
   - Pass the 157 merged entries to `resolveMoveset(merged)` ([movesets.ts](../../src/data/combat/movesets.ts)), automatically computing all 13 `fixed` slots, all `derived` slots, all `continuation` slots (`292+`), and `capabilities`.

### 2.3 Image Reference Counting & Deletion Safety

S4 reuses S3's content-addressed `images` store and per-save `LibraryImage` membership without introducing any second Blob store:

- Add `referencedWrestlerImages(source: Pick<CreatedWrestlerAppearance, "portrait" | "textureSlots" | "materialOverrides">): Set<string>` in [images.ts](../../src/data/save/images.ts) scanning `portrait`, `textureSlots[*]`, and `materialOverrides[*].texture` for `user-image:<sha256>` tokens.
- Extend `imageUsage(save: SaveRecord, id: string): string[]` in [images.ts](../../src/data/save/images.ts):
  1. Custom arenas in `save.arenas` (existing: pushes `arena.displayName`).
  2. Arena recovery drafts in `save.drafts` (existing: pushes `"the unsaved editor draft"`).
  3. Saved created wrestlers in `save.wrestlers` (pushes `wrestler.displayName`).
  4. Active CAW recovery draft in `save.cawDrafts` (pushes `"the unsaved wrestler draft"`).
- **Deletion safety:** Both [SaveData.vue](../../src/ui/SaveData.vue) and `SaveCoordinator.deleteImage()` already consult `imageUsage(save, id)`. Any image referenced by a saved created wrestler OR an active CAW recovery draft is blocked from deletion with a message naming the referencing wrestler(s)/draft, and no wrestler or draft is silently rewritten.
- **Cross-creation sharing:** Deleting a created wrestler removes its record only; shared image bytes remain in `images` as long as any save lists that `id` in `save.images`. Deleting a save removes its memberships and GCs unreferenced Blobs atomically inside `IndexedDbRepository.commit()`.
- **Runtime URLs:** Both CAW preview and combat character renderers acquire object URLs via `acquireImageUrls(values)` ([userImages.ts](../../src/data/userImages.ts)), holding a lease for scene/thumbnail lifetime and revoking on release.

### 2.4 Draft Recovery, Coordinator Integration & Reactive Roster Adapter

- **CAW Recovery Draft (`CawRecovery`):**
  ```ts
  export interface WrestlerDraft extends Omit<CreatedWrestlerRecord, "createdAt" | "updatedAt" | "revision"> {
    /** May be empty string while creating a new wrestler; validated as `caw_<uuid>` on explicit Save. */
    readonly id: string;
    /** May be blank while typing; required non-empty on explicit Save. */
    readonly displayName: string;
    readonly shortName: string;
  }

  export interface CawRecovery {
    readonly id: "caw";
    /** Existing `CreatedWrestlerRecord.id` being edited, or `null` when creating a new wrestler. */
    readonly editingId: string | null;
    readonly draft: WrestlerDraft;
  }
  ```
  - Stored on `SaveRecord.cawDrafts` (`maxItems: 1`), written to `.vpg` backups at `drafts/wrestlers/caw.json`.
  - If any pre-existing `sessionStorage` draft is present under key **`vpg.caw.draft`**, `migrateCawDraft()` in [runtime.ts](../../src/data/save/runtime.ts) migrates it once using the same safety rules as `LEGACY_DRAFT_KEY = "vpg.arenaEditor.draft"` (validate all renderable/combat resources first; remove `sessionStorage` key only after commit succeeds; preserve original on failure).
  - CAW editor UI calls `saves.cawDraftChanged(saveId, recovery)` (coalesced over the existing 250 ms debounce in `SaveCoordinator`), never creating a separate storage path.
  - A CAW recovery draft **never** appears on the playable roster until explicitly committed via `saves.putWrestler(record)`.
- **Coordinator operations (`src/data/save/coordinator.ts`):**
  - `cawDraftChanged(saveId, value)`: validates recovery draft against `libraryIds(save)` and queues on `pendingCawDrafts` (mirrors `pendingDrafts`; flushed before `switchSave`, `snapshot`, and explicit Exit).
  - `putWrestler(record)`: captures `saveId = this.activeSave.id` up front; validates full `CreatedWrestlerRecord` against `libraryIds(save)`; enforces `LIMITS.wrestlers = 40`; upserts by `id`, increments `record.revision` and `save.revision`, removes any matching `cawDrafts` entry, and commits atomically via `this.change(...)`.
  - `deleteWrestler(id)`: removes from `save.wrestlers` and clears any `cawDrafts` with `editingId === id`. **Never mutates or deletes S5 `progress` history**—historical `MatchRecord` entries carry frozen `displayName` snapshots so deleting a CAW keeps match history valid.
- **Reactive runtime roster adapter (`src/data/wrestlers.ts`):**
  - Mirrors [arenas.ts](../../src/data/arenas.ts) (`publishUserArenas` / `availableArenas` / `arenaById`):
    - `publishUserWrestlers(wrestlers: readonly CreatedWrestlerRecord[]): void` — invoked by `SaveCoordinator`'s `onPublish(workspace)` in [runtime.ts](../../src/data/save/runtime.ts).
    - `playableRoster(): readonly PlayableWrestlerSummary[]` — reactive combination of bundled playable characters (`source: "bundled"`, starting with [steve_austin.json](../../data/characters/steve_austin.json) and [aki_man.json](../../data/characters/aki_man.json)) followed by the active save's committed user wrestlers (`source: "user"`).
    - `resolvePlayableWrestler(id: string): PlayableWrestler | null` — returns `{ id, source, displayName, shortName, modelPath, appearance, profile: AuthoredProfile, moveset: ResolvedMoveset, setup: { speed, movementStyle } }` ready to feed `MatchParticipantSetup` in [matchBootstrap.ts](../../src/ui/combat/matchBootstrap.ts).

### 2.5 S4 Backup & Restore Contract

- **Schemas:**
  - `data/schemas/wrestler-v1.schema.json` — validates each `data/characters/wrestlers/<id>.json`.
  - `data/schemas/caw-draft-v1.schema.json` — validates `drafts/wrestlers/caw.json`.
  - `data/schemas/save-v5.schema.json` — workspace v5 adding `wrestlers` (`maxItems: 40`) and `cawDrafts` (`maxItems: 1`).
  - `data/schemas/backup-v4.schema.json` — format v4 adding `components.wrestlers: 1`, `wrestlerEntry` paths (`^data/characters/wrestlers/caw_[a-f0-9-]{36}\\.json$` and `^drafts/wrestlers/caw\\.json$`), and `entries.maxItems: 255`.
- **Export (`encodeBackup`):** Writes each wrestler to `data/characters/wrestlers/<id>.json` and optional CAW recovery draft to `drafts/wrestlers/caw.json` with `component: "wrestlers", schemaVersion: 1`, enforcing `LIMITS.entryBytes = 64 KiB`, `LIMITS.jsonBytes = 8 MiB`, `LIMITS.entries = 256`, and `LIMITS.archiveBytes = 80 MiB`.
- **Staged restore (`decodeBackup` + `SaveCoordinator.restore`):**
  - Verifies path-to-ID match (`data/characters/wrestlers/${value.id}.json` and `drafts/wrestlers/${value.id}.json`), JSON schema, bundled `baseModelPath` existence, `baseProfileId` & `donorId` existence in `combatCatalog`, `slotOverrides` validity, and every `user-image:<sha256>` reference against the backup's own `save.images` library (with SHA-256 + `sniffImage` + browser `verifyDecodes`).
  - Any error aborts staging before opening a write transaction; any transaction failure rolls back atomically, keeping the prior selected save, roster, and image library unchanged.

---

## 3. Persistence S5 — Progress, Match Records & Unlockables

### 3.1 Strict Persistence Boundary (`MatchDirector` → Save Layer)

- **Engine isolation invariant:** `src/game/combat/` (including [MatchDirector.ts](../../src/game/combat/director/MatchDirector.ts) and [types.ts](../../src/game/combat/director/types.ts)) NEVER imports `src/data/save/`, IndexedDB, or browser storage APIs. The Director publishes immutable `DirectorSnapshot` and `DirectorCue` batches only.
- **No live mid-match serialization:** Consistent with [save-file-plan.md](save-file-plan.md#1-agreed-behavior-and-scope), live 30 Hz match state (wrestler coordinates, RNG streams, active pairs, joint stamina, timers) is NEVER persisted or resumed across page reloads. Only authoritative completed outcomes persist.
- **Commit eligibility gate:** A production match session host may submit a `MatchCompletionCommitRequest` to `SaveCoordinator` **if and only if every predicate below holds**:

| Predicate | Required state for S5 commit | Excluded / non-persisting cases |
| --- | --- | --- |
| Session host | Production game mode host (e.g. Exhibition Singles; later Championship / Survival) | [MatchDevTool.vue](../../src/ui/MatchDevTool.vue) ([matchDevSession.ts](../../src/ui/combat/matchDevSession.ts)) and [CombatSandbox.vue](../../src/ui/CombatSandbox.vue) **never** commit |
| Director terminal phase | `snapshot.phase === "ending" \|\| snapshot.phase === "finished"` with non-null `snapshot.result` | `pre_bell`, `active`, `halted`, or any early Exit / Reset / tab close before a result commits |
| Zero runtime halts | `snapshot.halt === null` | Named gaps (`halt.kind === "gap"`), thrown update errors (`halt.kind === "error"`), unsupported surface halts (`halt.kind === "unsupported_location"`) |
| Valid finish rules | At least one finish rule enabled (`pinfall \|\| submission \|\| ko \|\| countOut.enabled \|\| timeLimitMinutes !== null`) | Practice configurations with all finishes disabled |
| Participant control (`SAVE-D6`) | Both participants active (`"human"` or `"cpu"`), and **at least one `"human"` participant** (`Human vs. CPU` or `Human vs. Human`) | **`CPU vs. CPU` spectated matches** and **`Idle` opponent practice runs** are excluded by default (`SAVE-D6`) |

### 3.2 Idempotent Commit & Retry-Safe Lifecycle (`SAVE-D8`)

To guarantee **zero duplicate awards** across storage retries, result-screen re-renders, or `ending → finished` settlement transitions:

1. **Per-run UUID (`runId`):**
   - When the production match host launches a run—and freshly on every **Rematch**—it generates `runId = crypto.randomUUID()` and captures `saveId = saves.activeSave.id` before the bell.
   - A `runId` belongs to exactly one match execution. Transitioning `ending → finished` (after optional slot-235 winner presentation) or clicking **Retry Saving** reuses the exact same `runId`.
2. **Commit trigger timing:**
   - Emit `saves.recordMatchResult(request)` as soon as `MatchDirector` latches the immutable `MatchResult` (entering `"ending"` or `"finished"` on the decisive update). Do not wait for the optional winner taunt to complete, since `MatchResult` is already immutable and the player can immediately Rematch or Exit ([MATCH-DIRECTOR-SPEC.md §2](../combat/MATCH-DIRECTOR-SPEC.md#2-phases-and-update-order)).
3. **Single-transaction deduplication (`SaveCoordinator.recordMatchResult`):**
   - Runs inside `this.change((next) => ...)` on the serialized coordinator tail:
     1. Locate `save` by the captured `saveId` (throw a clear diagnostic if that save was deleted during the match).
     2. Check `save.progress.exhibition.recentMatches.some((entry) => entry.runId === request.runId)` (and, in Full S5, the mode's `lastCommittedRunId`).
     3. If already present: return `{ committed: false, duplicate: true }` immediately **without** mutating totals, streaks, W-L-D counters, unlockables, or `save.revision`.
     4. Otherwise, inside the same single IndexedDB transaction:
        - Prepend validated `MatchRecord` to `exhibition.recentMatches` and trim to `LIMITS.recentMatches = 50`.
        - Update `exhibition.summary` (`totalMatches`, `decisiveMatches`, `draws`, `totalActiveTicks`, `byFinish`, `byDrawReason`, `vsCpu` or `vsHuman`).
        - Update `exhibition.wrestlerRecords` for both participants (in mirror matches `id0 === id1`, increment both the winning and losing tally cleanly so `sum(wins) === sum(losses)` holds across all decisive matches; if inserting a new key would exceed `LIMITS.wrestlerRecordKeys = 200`, prune the oldest `lastPlayedAt` entry whose `wrestlerId` is neither bundled nor present in `save.wrestlers`).
        - Evaluate deterministic unlockable predicates (empty table in S5-alpha) and append any newly earned `UnlockableGrant` without duplicating existing `unlockedIds`.
        - Call `touch(save)` (`save.revision++`, `save.updatedAt = now`) and commit atomically with the global revision check.
4. **Temporary session mode & failure handling:**
   - **Temporary session (`saves.status.mode === "temporary"`):** `recordMatchResult` updates the in-memory workspace identically (validated and deduplicated by `runId`). The result screen displays a non-blocking temporary-session notice ("Temporary session — stats are kept for this session only; export a `.vpg` backup from Options → Save Data before leaving"). Exporting `.vpg` includes the in-memory `progress` and `unlockables` snapshot.
   - **Write failure in persistent mode (quota exceeded, aborted transaction, connection invalidated):** `SaveCoordinator.change` rejects without mutating the committed workspace. The result screen retains the exact `MatchCompletionCommitRequest` (including its `runId`) and displays a visible `role="alert"` banner with **Retry Saving** (plus a pointer to Options → Save Data for `.vpg` export). **Rematch** and **Exit** are never blocked or deadlocked by a failed write.

### 3.3 S5-alpha Contract (`progress` Component v1 — Immediate Wave 3 Scope)

S5-alpha covers everything needed for **Production Exhibition Singles** right now while reserving clean, typed placeholders for future modes without fabricating unbuilt Championship or Survival rules.

```ts
import type { CpuDifficulty } from "../../game/combat/cpu/types";
import type { DrawReason, MatchFinish, MatchResult, MatchRules } from "../../game/combat/director/types";

export type MatchModeKind = "exhibition_singles";
export type ParticipantControlKind = "human" | "cpu";

export interface MatchParticipantRecord {
  readonly slot: 0 | 1;
  readonly wrestlerId: string;
  readonly wrestlerSource: "bundled" | "user";
  /** Snapshot at match time so deleting or renaming a created wrestler never corrupts history. */
  readonly displayName: string;
  readonly control: ParticipantControlKind;
  /** Non-null iff `control === "cpu"`. */
  readonly cpuDifficulty: CpuDifficulty | null;
}

export interface MatchRecord {
  readonly runId: string; // UUID v4 — idempotency key
  readonly mode: MatchModeKind;
  readonly completedAt: string; // ISO-8601 UTC date-time
  readonly arenaId: string;
  /** Snapshot at match time so deleting a custom arena never corrupts history. */
  readonly arenaDisplayName: string;
  readonly participants: readonly [MatchParticipantRecord, MatchParticipantRecord];
  /** Exact frozen `MatchRules` from MatchDirector (`pinfall`, `submission`, `countOut`, `ko`, `timeLimitMinutes`, `ropeBreak`). */
  readonly rules: MatchRules;
  /** Exact frozen `MatchResult` from MatchDirector (`kind`, `winner`, `loser`, `drawReason`, `tick`, `elapsedActiveTicks`). */
  readonly result: MatchResult;
}

export interface DifficultyRecord {
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
}

export interface WrestlerRecordStats {
  readonly displayName: string; // Most recently observed display name snapshot
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly lastPlayedAt: string;
}

export interface ExhibitionProgress {
  readonly summary: {
    readonly totalMatches: number;
    readonly decisiveMatches: number;
    readonly draws: number;
    readonly totalActiveTicks: number;
    readonly byFinish: Readonly<Record<MatchFinish, number>>;
    readonly byDrawReason: Readonly<Record<DrawReason, number>>;
    readonly vsCpu: {
      readonly wins: number;
      readonly losses: number;
      readonly draws: number;
      readonly currentWinStreak: number;
      readonly bestWinStreak: number;
      readonly byDifficulty: Readonly<Record<CpuDifficulty, DifficultyRecord>>;
    };
    readonly vsHuman: {
      readonly matches: number;
      readonly p1Wins: number;
      readonly p2Wins: number;
      readonly draws: number;
    };
  };
  /** Keyed by wrestlerId; capped at `LIMITS.wrestlerRecordKeys = 200`. */
  readonly wrestlerRecords: Readonly<Record<string, WrestlerRecordStats>>;
  /** Newest-first bounded history; capped at `LIMITS.recentMatches = 50`. */
  readonly recentMatches: readonly MatchRecord[];
}

export interface UnlockableGrant {
  /** Namespaced unlock identifier, e.g. `arena:budokan`, `wrestler:<id>`. */
  readonly id: string;
  readonly unlockedAt: string;
  readonly sourceMode: MatchModeKind | "championship" | "survival" | "manual";
  readonly sourceRunId: string | null;
}

export interface UnlockablesState {
  /** Sorted unique unlocked IDs, capped at `LIMITS.unlockables = 128`. */
  readonly unlockedIds: readonly string[];
  /** 1:1 provenance entries matching `unlockedIds`. */
  readonly grants: readonly UnlockableGrant[];
}

export interface ProgressRecord {
  readonly exhibition: ExhibitionProgress;
  readonly unlockables: UnlockablesState;
  /** Reserved for Full S5 Championship Mode (null in progress v1). */
  readonly championship: null;
  /** Reserved for Full S5 Survival Mode (null in progress v1). */
  readonly survival: null;
  /** Reserved for Full S5 currency/shop (nonnegative integer, always 0 in progress v1). */
  readonly currency: number;
}
```

#### S5-alpha Size Budgets & Semantic Invariants (`SAVE-D7`)

- **Backup split matching [save-file-plan.md §5](save-file-plan.md#5-portable-backup-format):**
  - `state/progress.json` (`component: "progress"`, `schemaVersion: 1`): `{ exhibition, championship, survival, currency }`.
  - `state/unlockables.json` (`component: "progress"`, `schemaVersion: 1`): `{ unlockedIds, grants }`.
- **Worst-case byte safety under `LIMITS.entryBytes = 64 KiB` (`65,536` bytes):**
  - 50 `MatchRecord` entries (~650 bytes max each) = `~32.5 KiB`.
  - 200 `wrestlerRecords` entries (~115 bytes max each) = `~23.0 KiB`.
  - `summary` + reserved keys = `~0.9 KiB`.
  - Total worst-case `state/progress.json` ≈ **`56.4 KiB < 64 KiB`**.
  - Total worst-case `state/unlockables.json` (128 grants × ~130 bytes) ≈ **`16.6 KiB < 64 KiB`**.
- **Semantic validation (`validateProgress`):**
  - `summary.decisiveMatches + summary.draws === summary.totalMatches`.
  - `byFinish.pinfall + byFinish.submission + byFinish.ko + byFinish.count_out + byFinish.time_limit === summary.totalMatches`.
  - `byDrawReason.double_count_out + byDrawReason.double_ko + byDrawReason.time_limit === summary.draws`.
  - `vsCpu.wins + vsCpu.losses + vsCpu.draws + vsHuman.matches === summary.totalMatches`.
  - `vsHuman.p1Wins + vsHuman.p2Wins + vsHuman.draws === vsHuman.matches`.
  - `vsCpu.byDifficulty` sums across `easy`/`normal`/`hard` match `vsCpu.{wins, losses, draws}`, and `vsCpu.bestWinStreak >= vsCpu.currentWinStreak`.
  - Every `MatchRecord` in `recentMatches` has a unique UUID `runId`, valid `MatchRules` (`timeLimitMinutes === null || 1..99`, `countOut.limit === 10 | 20`), valid `MatchResult` (`winner !== null ⇒ loser === 1 - winner && drawReason === null`; `winner === null ⇒ loser === null && drawReason !== null`), `cpuDifficulty !== null ⇔ control === "cpu"`, and at least one `"human"` participant (when `SAVE-D6` excludes `CPU vs. CPU`).
  - `unlockables.unlockedIds` has unique IDs matching `^[a-z][a-z0-9_]*:[a-z0-9_-]+$` (e.g. `arena:budokan`, aligning with hidden [budokan.json](../../data/environments/arenas/budokan.json)), sorted ascending, and matched 1:1 by `unlockables.grants`.

### 3.4 Full S5 Scope (Deferred Until Mode Specs Are Approved)

When Championship Mode and Survival Mode ([main-menu.json](../../data/ui/main-menu.json)) receive their own Stage 1 contracts, `COMPONENTS.progress` advances from `1` → `2` (migrating `championship: null` and `survival: null` to structured initial state without touching S5-alpha Exhibition history or `unlockables`):

- **Championship Mode (`championship`):** Per-title quest progression (active belt ID, wrestler ID, current chapter/branch node, cleared scenarios, title defenses, difficulty tier, and per-node `lastCommittedRunId` for retry-safe branch advancement).
- **Survival Mode (`survival`):** Gauntlet high score (`0..100` defeated opponents per [main-menu.json](../../data/ui/main-menu.json)), best run cash earned, per-wrestler survival bests, lifetime currency accrual into `ProgressRecord.currency`, and idempotent run-completion `runId`.
- **Unlockables (`unlockables`):** Read-only bundled unlock catalog (`data/progression/unlockables.json`) mapping unlock IDs (such as hidden arena `arena:budokan`, bonus attires, or secret characters) to pure deterministic predicates over `ProgressRecord` and/or currency costs. Unlock grants and currency deductions commit atomically inside the same `SaveCoordinator` transaction as the triggering match or shop action; `availableArenas` ([arenas.ts](../../src/data/arenas.ts)) and `playableRoster` read the active save's `unlockedIds` reactively.

---

## 4. Stage 2 Implementation Roadmap & Verification Gate

Stage 2 splits cleanly into **Track A (S5-alpha, immediately ready alongside Wave 3 Production Singles)** and **Track B (S4, ready when Create-a-Wrestler UI is prioritized)**. Neither track edits `src/game/combat/`.

### 4.1 Track A — S5-alpha (Immediate Wave 3 Stage 2 Scope)

#### File Map

| Action | Exact paths | Responsibility |
| --- | --- | --- |
| Add | `data/schemas/progress-v1.schema.json`, `data/schemas/unlockables-v1.schema.json`, `data/schemas/save-v4.schema.json`, `data/schemas/backup-v3.schema.json` | S5-alpha payload schemas, workspace v4, portable manifest v3 |
| Add | `src/data/save/progress.ts` | Pure `emptyProgress()`, `applyMatchResult()`, `validateProgress()`, `runId` deduplication, 50-match trimming, 200-key pruning |
| Update | `src/data/save/types.ts` | `WORKSPACE_VERSION = 4`, `FORMAT_VERSION = 3`, `COMPONENTS.progress = 1`, S5 `LIMITS`, `ProgressRecord` on `SaveRecord` |
| Update | `src/data/save/validation.ts` | Register frozen `save-v3` & `backup-v2-controls-v2`, compile `save-v4` & `backup-v3`, run `validateProgress` inside `validateSave` |
| Update | `src/data/save/migrations.ts` | Add `v3 → v4` migration (`save.progress = emptyProgress()`); keep `v1 → v2 → v3` untouched |
| Update | `src/data/save/coordinator.ts` | Add `recordMatchResult(request)` on serialized tail; preserve `progress` in `restore()` |
| Update | `src/data/save/archive.ts` | Encode/decode `state/progress.json` & `state/unlockables.json`; migrate format v1/v2 restores to `emptyProgress()`; reject future component versions |
| Update | `src/ui/SaveData.vue` | Show Exhibition match count / W-L-D summary on active save and restore confirmation; note progress in delete/replace confirmations |
| Wire | Production Singles host (e.g. `src/ui/combat/singlesSession.ts` + result screen, landed with Production Singles) | Generate `runId` per launch/Rematch, commit when `MatchDirector` latches `result`, render non-blocking retry banner on failure; keep `MatchDevTool` and `CombatSandbox` non-persisting |
| Update | `docs/settings/save-storage.md` | Record implemented workspace v4, format v3, and `progress: 1` contract after verification |
| Add / Update | `tests/save/progress.test.ts`, `tests/save/{persistence,archive,images,imageBackups}.test.ts`, `tests/browser/progress.spec.ts` | Unit, migration, archive, and real-Chromium production persistence/restore coverage |

#### Verification Gate (Track A — S5-alpha)

| Layer | Required assertions |
| --- | --- |
| Pure unit (`tests/save/progress.test.ts`) | Schema & semantic validation for all 5 `MatchFinish` kinds and 3 `DrawReason` values; 1P vs CPU win/loss/draw, streak & difficulty tracking; 2P Human vs Human stats; mirror match W-L consistency; `runId` idempotency (re-submitting same `runId` leaves revision & counters unchanged); 50-entry ring buffer trimming; 200-key deleted-wrestler pruning; rejection of inconsistent totals, invalid rules, missing `cpuDifficulty`, `CPU vs. CPU` (`SAVE-D6`), or `halted` runs |
| Migration & archive (`tests/save/`) | Seed real frozen v1, v2, and v3 IndexedDB workspaces and verify lossless migration to v4 with `emptyProgress()` and unchanged `DATABASE_VERSION = 2`; stage frozen `backup-v1`, `backup-v2` (`controls: 1` and `controls: 2`), and new `backup-v3`; verify `.vpg` round trip of `state/progress.json` + `state/unlockables.json`; reject `formatVersion: 4` (before S4), `progress: 2`, missing/extra state files, or tampered counters without mutating active save |
| Production Chromium (`tests/browser/progress.spec.ts`) | Complete a Production Singles match in real Chromium; verify W-L-D and match record survive full reload; inject transaction failure → verify non-blocking **Retry Saving** succeeds with zero double-counting and Rematch/Exit stay usable; export `.vpg` and restore in a clean browser profile; verify temporary mode updates in-memory stats and exports cleanly; verify `MatchDevTool`, `CombatSandbox`, and Pause → Exit abandoned runs write zero records |
| Full regression gate | `npm run typecheck`, `npm test -- --maxWorkers=2` (preserving the 902-test baseline + new S5-alpha tests), disposable-dir Vite build, `npm run test:browser` (15+ checks), `npm run test:browser:combat` (43+ checks) |

### 4.2 Track B — S4 (Create-a-Wrestler Persistence Scope)

#### File Map

| Action | Exact paths | Responsibility |
| --- | --- | --- |
| Add | `data/schemas/wrestler-v1.schema.json`, `data/schemas/caw-draft-v1.schema.json`, `data/schemas/save-v5.schema.json`, `data/schemas/backup-v4.schema.json` | CAW record, CAW recovery draft, workspace v5, portable manifest v4 (`entries.maxItems: 255`) |
| Add | `src/data/wrestlers.ts`, `src/data/wrestlerDraft.ts` | Reactive `publishUserWrestlers`, `playableRoster()`, `resolvePlayableWrestler()`, `createdWrestlerToProfile()`, `resolveCreatedWrestlerMoveset()`, 23 Austin-rig GLB allowlist, pure draft helpers |
| Update | `src/data/combat/profiles.ts` | Export shared `applyWeight` and parameter range helpers used by both bundled and created wrestlers |
| Update | `src/data/save/types.ts` | `WORKSPACE_VERSION = 5`, `FORMAT_VERSION = 4`, `COMPONENTS.wrestlers = 1`, `LIMITS.wrestlers = 40`, `LIMITS.entries = 256`, `wrestlers` & `cawDrafts` on `SaveRecord` |
| Update | `src/data/save/images.ts` | Add `referencedWrestlerImages()`; extend `imageUsage()` to include `save.wrestlers` and `save.cawDrafts` |
| Update | `src/data/save/validation.ts` | Add `validateWrestler()` and `validateCawRecovery()`; cross-check bundled models, donor catalog, slot overrides, image library membership, ID namespace & capacity limits |
| Update | `src/data/save/migrations.ts` | Add `v4 → v5` migration (`wrestlers: []`, `cawDrafts: []`) |
| Update | `src/data/save/coordinator.ts` | Add `putWrestler`, `deleteWrestler`, `cawDraftChanged`, `pendingCawDrafts` flush/debounce, restore wiring |
| Update | `src/data/save/archive.ts` | Encode/decode `data/characters/wrestlers/<id>.json` and `drafts/wrestlers/caw.json`; enforce `LIMITS.entries = 256` on format v4; keep format v1–v3 restores lossless |
| Update | `src/data/save/runtime.ts` | Publish user wrestlers in `onPublish(workspace)`; add one-time `migrateCawDraft()` for `vpg.caw.draft` |
| Update | `src/ui/SaveData.vue` | List created wrestlers with delete confirmation; show wrestler/CAW-draft counts in restore dialog and image usage labels |
| Update | `docs/settings/save-storage.md` | Record implemented workspace v5, format v4, and `wrestlers: 1` contract after verification |
| Add / Update | `tests/save/wrestlers.test.ts`, `tests/save/{images,imageBackups,archive,persistence}.test.ts`, `tests/browser/wrestlers.spec.ts` | Unit, moveset/profile math safety, image-ref safety, archive, and clean-profile Chromium WebGL verification |

#### Verification Gate (Track B — S4)

| Layer | Required assertions |
| --- | --- |
| Profile & moveset unit (`tests/save/wrestlers.test.ts`) | Validate every safe bound (`speed 1..3`, `movementStyle 0..6`, `weightLb 100..600` → Light/Heavy/Giant `weightFactor` & `weightClass`, `submissionSkill 0..2`, `bleedingSpiritCode 0..3`, `diveReach 0..4`, `reversalStyle 0..5`, 30-point budget); verify `createdWrestlerToProfile` never throws in `Body`, `CombatCondition`, `damageRules`, `reversalRules`, or `turnbuckle`; verify sparse `slotOverrides` rejects fixed/derived/combo_only (`65`/`284`), non-base masters, `noAnimation` (`13090/13091`), `combatCatalog.issues` gaps, and slot-ineligible moves; verify `resolveCreatedWrestlerMoveset` produces a valid frozen `ResolvedMoveset` |
| Identity, images & drafts (`tests/save/wrestlers.test.ts`, `tests/save/images.test.ts`) | Reject non-`caw_<uuid>` IDs, bundled collisions, `legacy/` GLBs, and `blob:`/`data:` URLs; verify `imageUsage` blocks deletion of images used by a saved CAW (`portrait`, `textureSlots`, or `materialOverrides`) OR by `save.cawDrafts`; verify deleting a CAW keeps shared images used elsewhere and keeps S5 match history valid; verify `vpg.caw.draft` migrates once and never enters `playableRoster()` until committed |
| Migration & archive (`tests/save/`) | Verify v1–v4 → v5 workspace migration; round-trip 40 CAWs + CAW draft + textured images inside `.vpg` format v4 (`≤ 256` entries); verify format v1–v3 restores yield empty `wrestlers`/`cawDrafts`; reject missing donor/model/image refs or `wrestlers: 2` with full atomic rollback |
| Production Chromium (`tests/browser/wrestlers.spec.ts`) | Create a custom wrestler with attributes, moveset override, and imported texture; verify reload survival and playable WebGL match launch with derived hit radii; verify `SaveData.vue` refuses deleting the referenced image while used by the CAW or draft; export `.vpg` and restore in a clean browser profile with no source files present |

---

## 5. Decisions for Approval (`SAVE-D1`–`SAVE-D9`)

Confirm or revise these recommendations before Stage 2 implementation begins.

| ID | Decision | Recommended default | Key trade-off |
| --- | --- | --- | --- |
| **SAVE-D1** | IndexedDB store topology & version cadence | Keep `DATABASE_VERSION = 2` (inline `progress`, `wrestlers`, and `cawDrafts` on `SaveRecord` in `saves`); advance `WORKSPACE_VERSION` (`3 → 4` S5-alpha, `4 → 5` S4) and `FORMAT_VERSION` (`2 → 3` S5-alpha, `3 → 4` S4) independently while freezing all historical schemas. | Avoids multi-tab DB upgrade blocking and preserves single-transaction atomic commits; relies on bounded record sizes (`≤ 40` CAWs, `≤ 50` recent matches). Separate stores (`DATABASE_VERSION = 3`) remain an orthogonal future option. |
| **SAVE-D2** | Created wrestler ID namespace | Immutable prefixed UUID `caw_<uuid>` with explicit `source: "user"` discriminator (never user-typed slugs). | Collision-free against all bundled/reference IDs by regex, safe for `.vpg` filenames, and survives `displayName` renames without breaking S5 W-L-D history. User-typed slugs (like arenas) complicate renames and restore deduplication. |
| **SAVE-D3** | CAW attribute budget & combat parameter safety bounds | Enforce `PARAMETERS.md §1.1` (`1..5` per offense/defense stat, total `10..30`) plus hard engine-safe bounds (`speed 1..3`, `movementStyle 0..6`, `weightLb 100..600`, `submissionSkill 0..2`, `bleedingSpiritCode 0..3`, `diveReach 0..4`, `reversalStyle 0..5`) with donor `baseProfileId` for non-editable fields. | Guarantees zero `RangeError`/`NaN` crashes in 30 Hz combat and keeps CAWs balanced for Exhibition and future modes. Uncapped stats (`sum ≤ 50`) can be added later as an explicit sandbox toggle if desired. |
| **SAVE-D4** | CAW moveset override format & slot-eligibility strictness | Store `donorId` + sparse `slotOverrides` (`Record<storedSlot, baseMasterId \| null>`), restricted to the 157 `fill === "stored"` & `assignable: true` slots, base family masters only, excluding `noAnimation` (`13090/13091`) and `combatCatalog.issues`, and enforcing `move-slots.json` `nm_categories` / `moves.json` slot eligibility. | Compact JSON (~2–4 KiB), inherits `reference-setup.json` repairs and `resolveMoveset` derived/continuation slots automatically, and blocks broken/unplayable state-clip pairings (100% compatible with all 8,733 observed reference assignments). Allowing cross-category overrides risks untested state transitions. |
| **SAVE-D5** | CAW capacity, archive entry cap & shared image pool | Cap at `40` created wrestlers per save, raise `LIMITS.entries` `192 → 256` (`maxItems: 255`) in `backup-v4`, and share S3's `64`-image / `64 MiB` per-save image library (`80 MiB` archive ceiling) across arenas and CAWs (`portrait`, `textureSlots`, `materialOverrides`), with unified `imageUsage` deletion protection for saved CAWs and `vpg.caw.draft`. | Preserves S3's verified Chromium JSZip memory envelope (+305 MiB export / +197 MiB stage) without a streaming ZIP rewrite. Raising image storage past 64 MiB / 80 MiB would require replacing whole-archive JSZip buffering first. |
| **SAVE-D6** | CPU vs. CPU spectated match recording (S5) | **Exclude `CPU vs. CPU` (and `Idle` opponent) matches** from persisted S5 stats and unlockables by default; commit only authoritative completed production matches with at least one active `"human"` participant (`Human vs. CPU` or `Human vs. Human`). | Prevents unattended spectate farming and keeps player records accurate. Recording spectated bouts in a separate non-unlock bucket remains easy to add later if players request a promoter/sim tracker. |
| **SAVE-D7** | S5 history retention, per-wrestler stats cap & deleted-CAW integrity | Keep the **50 most recent** `MatchRecord` entries and up to **200** `wrestlerRecords` keys (pruning oldest deleted-CAW keys only past 200), snapshot `displayName` & `arenaDisplayName` on every match record, and split `.vpg` payloads into `state/progress.json` + `state/unlockables.json`. | Mathematically bounds `state/progress.json` under `LIMITS.entryBytes = 64 KiB` (~56.4 KiB worst case) and ensures deleting custom arenas or CAWs never corrupts match history. |
| **SAVE-D8** | Idempotent commit trigger & write-failure UX | Generate a fresh UUID `runId` per launch and per Rematch; trigger `saves.recordMatchResult` as soon as `MatchDirector` latches `result` (`ending` or `finished`); deduplicate by `runId` inside the single IndexedDB transaction; surface write failures via a non-blocking `role="alert"` **Retry Saving** banner without blocking Rematch or Exit. | Guarantees zero duplicate awards across retries/rematches/taunt settlement and prevents deadlocked result screens on quota or storage-disconnection errors. |
| **SAVE-D9** | Wave 3 Stage 2 delivery sequencing | **Implement S5-alpha immediately in Wave 3 Stage 2 alongside Production Singles Mode**; defer S4 code until Create-a-Wrestler UI is prioritized (and Full S5 until Championship/Survival specs are approved). | Delivers immediate persistent Exhibition records, W-L-D tracking, and `.vpg` backup support on Day 1 of Production Singles with zero combat-engine edits and no DB version bump; deferring S5-alpha would ship Production Singles without durable match stats and require revisiting the result-screen commit wiring later. |
