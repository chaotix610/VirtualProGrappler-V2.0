/**
 * Lightweight Persistence S4 wrestler types and structural validation.
 * Kept free of combat catalog and animation data so SaveCoordinator startup
 * never pulls multi-megabyte combat JSON into the Main Menu entry bundle.
 */
import Ajv2020 from "ajv/dist/2020.js";
import wrestlerSchema from "#data/schemas/wrestler-v1.schema.json";
import type { AuthoredProfile, Part } from "../combat/types";

export const WRESTLER_LIMITS = {
  maxCreated: 40,
  maxBundledEdits: 65,
  maxStatBudget: 30,
  maxSlotOverrides: 157,
} as const;

export interface WrestlerLook {
  readonly activeCostume: number;
  readonly costumes: readonly { readonly fields: Readonly<Record<string, number>> }[];
}

export interface CreatedWrestlerCombatProfile {
  readonly baseProfileId: string;
  readonly heightRaw: number;
  readonly weightLb: number;
  readonly speed: 1 | 2 | 3;
  readonly movementStyle: number;
  readonly fightingStyle: number;
  readonly reversalStyle: number;
  readonly attack: Readonly<Record<Part, number>>;
  readonly defence: Readonly<Record<Part, number>>;
  readonly diveReach: 0 | 1 | 2 | 3 | 4;
  readonly bleedTendency: 0 | 1 | 2 | 3;
  readonly bleedingSpiritCode: 0 | 1 | 2 | 3;
  readonly standingRegen: number;
  readonly bleedingRegen: number;
  readonly submissionSkill: 0 | 1 | 2;
  readonly specificWeapon: number;
  readonly finisherSlots: readonly [number, number];
  readonly combatFlags: { readonly counterCapable: boolean; readonly comboStyle: boolean };
  readonly partner?: string | null;
  readonly rivals: readonly string[];
}

export interface CreatedWrestlerMoveset {
  readonly donorId: string;
  /** Assignable stored slot numbers mapped to base masters, or null to clear a slot. */
  readonly slotOverrides: Readonly<Record<string, number | null>>;
}

export interface WrestlerRecordFields {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly displayName: string;
  readonly shortName: string;
  readonly ringName?: string | null;
  readonly updatedAt: string;
  readonly revision: number;
  readonly look: WrestlerLook;
  readonly combatProfile: CreatedWrestlerCombatProfile;
  readonly moveset: CreatedWrestlerMoveset;
}

export interface CreatedWrestlerRecord extends WrestlerRecordFields {
  readonly source: "user";
  readonly createdAt: string;
}

export interface BundledWrestlerEditRecord extends WrestlerRecordFields {
  readonly source: "bundled_edit";
}

/** The movement style is read by BodySetup, outside the 49 legacy parameters. */
export interface CreatedWrestlerProfile extends AuthoredProfile {
  readonly movementStyle: number;
}

export const REFERENCE_PROFILE_IDS: ReadonlySet<string> = new Set([
  "the-rock", "steve-austin", "undertaker", "kane", "steven-richards", "mankind", "cactus-jack", "mick-foley",
  "shawn-michaels", "triple-h", "x-pac", "mr-ass", "road-dogg", "chris-benoit", "dean-malenko", "perry-saturn",
  "eddie-guerrero", "chris-jericho", "kurt-angle", "tazz", "test", "godfather", "d-lo-brown", "val-venis",
  "ken-shamrock", "rikishi", "grand-master-sexay", "scotty-too-hotty", "edge", "christian", "matt-hardy", "jeff-hardy",
  "faarooq", "bradshaw", "d-von-dudley", "buh-buh-ray-dudley", "hardcore-holly", "crash", "big-boss-man", "albert",
  "al-snow", "steve-blackman", "british-bulldog", "mark-henry", "viscera", "andre-the-giant", "bull-buchanan", "essa-rios",
  "taka-michinoku", "chyna", "stephanie-mcmahon", "tori", "terri", "trish-stratus", "lita", "ivory",
  "linda-mcmahon", "the-kat", "mae-young", "ho", "vince-mcmahon", "shane-mcmahon", "earl-hebner", "jim-ross",
]);

export const BUNDLED_WRESTLER_IDS: ReadonlySet<string> = new Set([
  ...REFERENCE_PROFILE_IDS,
  "aki-man",
  "default",
]);

const ajv = new Ajv2020({ allErrors: true, strict: false, ownProperties: true }).addSchema(wrestlerSchema);
export const createdWrestlerSchema = ajv.compile<CreatedWrestlerRecord>({ $ref: `${wrestlerSchema.$id}#/$defs/createdWrestler` });
export const bundledWrestlerEditSchema = ajv.compile<BundledWrestlerEditRecord>({ $ref: `${wrestlerSchema.$id}#/$defs/bundledWrestlerEdit` });
export const wrestlerCombatProfileSchema = ajv.compile({ $ref: `${wrestlerSchema.$id}#/$defs/combatProfile` });
export const wrestlerMovesetSchema = ajv.compile({ $ref: `${wrestlerSchema.$id}#/$defs/moveset` });
export const wrestlerSchemaErrorsText = (errors: typeof createdWrestlerSchema.errors) => ajv.errorsText(errors);

const parts: readonly Part[] = ["head", "body", "arms", "legs", "flying"];

let registeredMovesetValidator: ((moveset: CreatedWrestlerMoveset) => void) | null = null;

/** Registered by `./wrestlers` once combat catalog data is loaded on demand. */
export function registerWrestlerCombatValidator(validator: (moveset: CreatedWrestlerMoveset) => void): void {
  registeredMovesetValidator = validator;
}

export function newWrestlerId(): string {
  return `caw_${crypto.randomUUID()}`;
}

export function statBudgetTotal(profile: Pick<CreatedWrestlerCombatProfile, "attack" | "defence">): number {
  return parts.reduce((sum, part) => sum + profile.attack[part] + profile.defence[part], 0);
}

function validateUtcDateTime(value: string): void {
  const seconds = value.slice(0, 19);
  const date = new Date(`${seconds}Z`);
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 19) !== seconds) {
    throw new Error(`Invalid wrestler date-time: ${value}`);
  }
}

export function validateCombatProfileStructure(profile: CreatedWrestlerCombatProfile): void {
  if (!REFERENCE_PROFILE_IDS.has(profile.baseProfileId)) {
    throw new Error(`Unknown reference combat profile: ${profile.baseProfileId}`);
  }
  if (statBudgetTotal(profile) > WRESTLER_LIMITS.maxStatBudget) {
    throw new Error("Wrestler attack and defence exceed the 30-point budget.");
  }
}

function validateRecordStructure(record: WrestlerRecordFields): void {
  validateUtcDateTime(record.updatedAt);
  if (record.look.activeCostume >= record.look.costumes.length) {
    throw new Error("The active wrestler costume does not exist.");
  }
  validateCombatProfileStructure(record.combatProfile);
  if (!REFERENCE_PROFILE_IDS.has(record.moveset.donorId)) {
    throw new Error(`Unknown reference moveset donor: ${record.moveset.donorId}`);
  }
  registeredMovesetValidator?.(record.moveset);
}

export function validateCreatedWrestlerStructure(record: unknown): asserts record is CreatedWrestlerRecord {
  if (!createdWrestlerSchema(record)) {
    throw new Error(`Created wrestler: ${wrestlerSchemaErrorsText(createdWrestlerSchema.errors)}`);
  }
  if (BUNDLED_WRESTLER_IDS.has(record.id)) {
    throw new Error(`Created wrestler id collides with a bundled wrestler: ${record.id}`);
  }
  validateUtcDateTime(record.createdAt);
  validateRecordStructure(record);
}

export function validateBundledWrestlerEditStructure(record: unknown): asserts record is BundledWrestlerEditRecord {
  if (!bundledWrestlerEditSchema(record)) {
    throw new Error(`Bundled wrestler edit: ${wrestlerSchemaErrorsText(bundledWrestlerEditSchema.errors)}`);
  }
  if (!BUNDLED_WRESTLER_IDS.has(record.id)) {
    throw new Error(`Unknown bundled wrestler: ${record.id}`);
  }
  validateRecordStructure(record);
}
