/**
 * Production Singles playable roster (MODE-D2).
 * File: src/data/combat/singlesRoster.ts
 *
 * An explicit model-to-ID inventory of the 23 audited skinned wrestlers, joined
 * to the authored overrides (Steve Austin, AKI Man) and the reference roster.
 * Building the registry rejects duplicate or missing mappings, unbundled
 * models and invalid authored documents, so a broken roster fails at load
 * rather than at match launch.
 *
 * Setup reads the lightweight summaries; the launch resolves full records with
 * `resolveSinglesWrestler`. This module imports the combat dataset but no
 * renderer or match runtime, so load it behind Setup's async boundary.
 * [Contract](../../../docs/combat/PRODUCTION-SINGLES-CONTRACT.md#playable-roster-audit)
 */
import { resolveAsset } from "../assets";
import { cawModelPath } from "../characters/cawModelCache";
import { createdWrestlerToProfile, resolveCreatedWrestlerMoveset, type CreatedWrestlerRecord } from "../save/wrestlers";
import type { BodySetup } from "@/game/combat/body";
import { combatCatalog } from "./catalog";
import { normalizeAuthoredProfile, profiles, rosterSource } from "./profiles";
import type { Profile, ResolvedMoveset } from "./types";

const authoredDocuments = import.meta.glob<string>([
  "../../../data/characters/steve_austin.json",
  "../../../data/characters/aki_man.json",
], { eager: true, query: "?raw", import: "default" });

const MODEL_ROOT = "assets/characters/models";
const DATASET = "data/reference/no-mercy/_all-wrestlers.json";

/** One audited model and how its profile and moveset resolve. */
export interface SinglesInventoryEntry {
  readonly id: string;
  /** GLB basename under `assets/characters/models/`. */
  readonly model: string;
  /** Authored profile document (repository path); omitted for reference profiles. */
  readonly authoredProfile?: string;
  /** Reference ID whose resolved moveset this wrestler borrows; omitted for its own. */
  readonly movesetDonor?: string;
}

/** MODE-D2: the 23 top-level skinned models, joined by exact ID. AKI Man borrows Austin's moveset. */
export const SINGLES_INVENTORY: readonly SinglesInventoryEntry[] = Object.freeze([
  { id: "aki-man", model: "aki_man", authoredProfile: "data/characters/aki_man.json", movesetDonor: "steve-austin" },
  { id: "al-snow", model: "al_snow" },
  { id: "albert", model: "albert" },
  { id: "andre-the-giant", model: "andre_the_giant" },
  { id: "big-boss-man", model: "big_boss_man" },
  { id: "bradshaw", model: "bradshaw" },
  { id: "british-bulldog", model: "british_bulldog" },
  { id: "buh-buh-ray-dudley", model: "buh_buh_ray_dudley" },
  { id: "bull-buchanan", model: "bull_buchanan" },
  { id: "cactus-jack", model: "cactus_jack" },
  { id: "chris-benoit", model: "chris_benoit" },
  { id: "chris-jericho", model: "chris_jericho" },
  { id: "christian", model: "christian" },
  { id: "chyna", model: "chyna" },
  { id: "crash", model: "crash" },
  { id: "d-lo-brown", model: "d_lo_brown" },
  { id: "d-von-dudley", model: "d_von_dudley" },
  { id: "dean-malenko", model: "dean_malenko" },
  { id: "eddie-guerrero", model: "eddie_guerrero" },
  { id: "edge", model: "edge" },
  { id: "essa-rios", model: "essa_rios" },
  { id: "faarooq", model: "faarooq" },
  { id: "steve-austin", model: "steve_austin", authoredProfile: "data/characters/steve_austin.json" },
].map(entry => Object.freeze(entry)));

export type SinglesProfileSource = "authored" | "reference" | "user";

/** Label data for Setup and previews: no moveset or runtime objects. */
export interface SinglesRosterSummary {
  readonly id: string;
  readonly displayName: string;
  readonly shortName: string;
  readonly modelPath: string;
  readonly weightLb: number;
  /** `0x400`, `0x800` or `0x1000` (giant). */
  readonly weightClass: number;
  readonly speed: BodySetup["speed"];
  readonly profileSource: SinglesProfileSource;
  readonly wrestlerSource?: "bundled" | "user";
  readonly cawRecord?: CreatedWrestlerRecord;
}

export interface SinglesRosterRecord extends SinglesRosterSummary {
  readonly profile: Profile;
  /** Repository path of the authored profile, or the reference dataset. */
  readonly profilePath: string;
  readonly moveset: ResolvedMoveset;
  /** The reference ID whose resolved moveset this wrestler uses (its own unless a donor is named). */
  readonly movesetSource: string;
}

/** A launch participant: the shared immutable record plus this slot's face-off setup. */
export interface SinglesWrestler extends SinglesRosterRecord {
  readonly index: number;
  readonly setup: BodySetup;
}

/** The existing face-off: slot 0 on the west side facing east, slot 1 opposite. */
export const SINGLES_FACE_OFF = Object.freeze([
  Object.freeze({ position: Object.freeze({ x: -110, y: 90, z: 0 }), yaw: 90 }),
  Object.freeze({ position: Object.freeze({ x: 110, y: 90, z: 0 }), yaw: -90 }),
] as const);

interface ReferenceRow { readonly id: string; readonly profile: { readonly shortName?: unknown } }
interface CatalogRow { readonly profile: { readonly id: string }; readonly moveset: ResolvedMoveset }

export interface SinglesRosterSources {
  readonly resolveAsset: (path: string) => string | null;
  readonly readProfile: (path: string) => string | undefined;
  readonly profiles: readonly Profile[];
  readonly referenceRows: readonly ReferenceRow[];
  readonly catalogRows: readonly CatalogRow[];
}

const defaultSources: SinglesRosterSources = {
  resolveAsset,
  readProfile: path => authoredDocuments[`../../../${path}`],
  profiles,
  referenceRows: rosterSource,
  catalogRows: combatCatalog.wrestlers,
};

function only<T>(rows: readonly T[], match: (row: T) => boolean, label: string): T {
  const found = rows.filter(match);
  if (found.length === 0) throw new Error(`${label} is missing`);
  if (found.length > 1) throw new Error(`${label} is ambiguous (${found.length} rows)`);
  return found[0];
}

function readAuthored(path: string, id: string, modelPath: string, read: SinglesRosterSources["readProfile"]): Profile {
  const text = read(path);
  if (text === undefined) throw new Error(`${path}: required profile is missing`);
  if (!text.trim()) throw new Error(`${path}: required profile is empty`);
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch (cause) {
    throw new Error(`${path}: invalid JSON (${cause instanceof Error ? cause.message : String(cause)})`, { cause });
  }
  const profile = normalizeAuthoredProfile(document, path);
  if (profile.id !== id) throw new Error(`${path}: expected character ID ${id}`);
  const { costumes } = document as { costumes?: unknown };
  if (costumes !== undefined) {
    const costume = Array.isArray(costumes)
      ? costumes.find((entry: { costume?: unknown } | null) => entry?.costume === 1) as
        { glb?: unknown; posable?: unknown } | undefined
      : undefined;
    if (!costume || costume.glb !== modelPath || costume.posable !== true) {
      throw new Error(`${path}: invalid costume 1 for ${modelPath}`);
    }
  }
  return profile;
}

/**
 * Joins an inventory to authored and reference data. Exported so tests can
 * check the rejection paths; the app uses the bundled registry below.
 */
export function buildSinglesRoster(
  inventory: readonly SinglesInventoryEntry[] = SINGLES_INVENTORY,
  sources: SinglesRosterSources = defaultSources,
): ReadonlyMap<string, SinglesRosterRecord> {
  if (!inventory.length) throw new Error("Singles roster inventory is empty");
  const records = new Map<string, SinglesRosterRecord>();
  const models = new Set<string>();
  for (const entry of inventory) {
    const { id, model } = entry;
    if (typeof id !== "string" || !id.trim()) throw new Error("Singles roster entry needs an ID");
    if (records.has(id)) throw new Error(`Singles roster ID ${id} is ambiguous (listed twice)`);
    if (typeof model !== "string" || !model.trim()) throw new Error(`Singles roster ${id}: model is missing`);
    if (models.has(model)) throw new Error(`Singles roster model ${model} is ambiguous (listed twice)`);
    models.add(model);

    const modelPath = `${MODEL_ROOT}/${model}.glb`;
    if (!sources.resolveAsset(modelPath)) throw new Error(`${modelPath}: required character model is not bundled`);

    const authored = entry.authoredProfile;
    const profile = authored
      ? readAuthored(authored, id, modelPath, sources.readProfile)
      : only(sources.profiles, row => row.id === id, `${DATASET}: profile ${id}`);
    const shortName = authored
      ? profile.shortName
      : only(sources.referenceRows, row => row.id === id, `${DATASET}: roster row ${id}`).profile.shortName;
    if (typeof shortName !== "string" || !shortName.trim()) throw new Error(`Singles roster ${id}: short name is missing`);

    const movesetSource = entry.movesetDonor ?? id;
    const { moveset } = only(sources.catalogRows, row => row.profile.id === movesetSource,
      `${DATASET}: resolved moveset ${movesetSource}`);
    const speed = profile.parameters[0];
    if (speed !== 1 && speed !== 2 && speed !== 3) throw new Error(`Singles roster ${id}: invalid body speed ${speed}`);

    records.set(id, Object.freeze({
      id,
      displayName: profile.displayName ?? profile.name,
      shortName,
      modelPath,
      weightLb: profile.weightLb,
      weightClass: profile.weightClass,
      speed,
      profileSource: authored ? "authored" : "reference",
      profile,
      profilePath: authored ?? DATASET,
      moveset,
      movesetSource,
    }));
  }
  return records;
}

const registry = buildSinglesRoster();

/** Every playable wrestler's label data, in inventory (ID) order. */
export const SINGLES_ROSTER_SUMMARY: readonly SinglesRosterSummary[] = Object.freeze([...registry.values()].map(record =>
  Object.freeze({
    id: record.id, displayName: record.displayName, shortName: record.shortName, modelPath: record.modelPath,
    weightLb: record.weightLb, weightClass: record.weightClass, speed: record.speed, profileSource: record.profileSource,
  })));

const summaries = new Map(SINGLES_ROSTER_SUMMARY.map(summary => [summary.id, summary]));

export function singlesRosterEntries(): readonly SinglesRosterSummary[] { return SINGLES_ROSTER_SUMMARY; }

export function isSinglesWrestlerId(id: unknown): id is string {
  return typeof id === "string" && registry.has(id);
}

/** Label data for one ID, or null for an unknown ID. */
export function singlesRosterEntry(id: string): SinglesRosterSummary | null {
  return summaries.get(id) ?? null;
}

/** The slot-independent immutable record, shared by mirrors. Throws for an unknown ID. */
export function singlesRosterRecord(id: string): SinglesRosterRecord {
  const record = registry.get(id);
  if (!record) throw new Error(`Unknown singles wrestler "${id}"`);
  return record;
}

/**
 * The full launch record for one slot: profile, moveset, model path and the
 * face-off body setup with profile-derived speed. Mirrors share the profile,
 * moveset and model path and differ only in slot and setup.
 */
export function resolveSinglesWrestler(id: string, index = 0): SinglesWrestler {
  const record = singlesRosterRecord(id);
  const faceOff = SINGLES_FACE_OFF[index];
  if (!Number.isInteger(index) || !faceOff) throw new RangeError(`Singles slot ${index} is not 0 or 1`);
  return Object.freeze({
    ...record,
    index,
    setup: Object.freeze({
      position: Object.freeze({ ...faceOff.position }), yaw: faceOff.yaw, speed: record.speed, movementStyle: 0,
    }),
  });
}

/** Label data for a Persistence S4 created wrestler playing on the 19-bone AKI rig. */
export function userWrestlerSummary(record: CreatedWrestlerRecord): SinglesRosterSummary {
  const effectiveCode = record.combatProfile.weightLb - 100;
  const weightClass = effectiveCode < 131 ? 0x400 : effectiveCode < 300 ? 0x800 : 0x1000;
  return Object.freeze({
    id: record.id,
    displayName: record.displayName,
    shortName: record.shortName,
    modelPath: cawModelPath(record),
    weightLb: record.combatProfile.weightLb,
    weightClass,
    speed: record.combatProfile.speed,
    profileSource: "user",
    wrestlerSource: "user",
    cawRecord: record,
  });
}

/** All playable wrestlers for Match Setup: the 23 bundled wrestlers plus the active save's created wrestlers. */
export function playableSinglesRoster(
  customWrestlers: readonly CreatedWrestlerRecord[] = [],
): readonly SinglesRosterSummary[] {
  if (!customWrestlers.length) return SINGLES_ROSTER_SUMMARY;
  const custom = [...customWrestlers]
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "en") || a.id.localeCompare(b.id, "en"))
    .map(userWrestlerSummary);
  return Object.freeze([...SINGLES_ROSTER_SUMMARY, ...custom]);
}

export function playableSinglesEntry(
  id: string,
  customWrestlers: readonly CreatedWrestlerRecord[] = [],
): SinglesRosterSummary | null {
  const bundled = singlesRosterEntry(id);
  if (bundled) return bundled;
  const found = customWrestlers.find((wrestler) => wrestler.id === id);
  return found ? userWrestlerSummary(found) : null;
}

/** Resolves either a bundled wrestler or a saved custom wrestler for a Production Singles match slot. */
export function resolvePlayableSinglesWrestler(
  id: string,
  index = 0,
  customWrestlers: readonly CreatedWrestlerRecord[] = [],
): SinglesWrestler {
  if (registry.has(id)) return resolveSinglesWrestler(id, index);
  const record = customWrestlers.find((wrestler) => wrestler.id === id);
  if (!record) throw new Error(`Unknown singles wrestler "${id}"`);
  const faceOff = SINGLES_FACE_OFF[index];
  if (!Number.isInteger(index) || !faceOff) throw new RangeError(`Singles slot ${index} is not 0 or 1`);
  const profile = createdWrestlerToProfile(record);
  const moveset = resolveCreatedWrestlerMoveset(record.moveset);
  const summary = userWrestlerSummary(record);
  return Object.freeze({
    ...summary,
    profile,
    profilePath: `save/wrestlers/${record.id}.json`,
    moveset,
    movesetSource: record.moveset.donorId,
    index,
    setup: Object.freeze({
      position: Object.freeze({ ...faceOff.position }),
      yaw: faceOff.yaw,
      speed: record.combatProfile.speed,
      movementStyle: profile.movementStyle,
    }),
  });
}
