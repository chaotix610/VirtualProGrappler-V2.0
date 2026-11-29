/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/profiles.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import source from "#data/reference/no-mercy/_all-wrestlers.json";
import type { AuthoredProfile, Part, Profile } from "./types";

export const rosterSource=source.wrestlers;

interface IndexedField {
  readonly index: number;
  readonly min: number;
  readonly max: number;
  readonly value: number;
}

const fieldCount = 49;
export const authoredRanges: readonly Readonly<Pick<IndexedField, "min" | "max">>[] =
  Object.freeze(rosterSource[0].profile.allParams.map(({ min, max }) => Object.freeze({ min, max })));
const parts: readonly Part[] = ["head", "body", "arms", "legs", "flying"];

export function validatedValue(value: number, { min, max }: Pick<IndexedField, "min" | "max">, label: string): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Invalid profile field ${label}: expected an integer in ${min}..${max}`);
  }
  return value;
}

function indexedParameters(fields: readonly IndexedField[], label: string, authored = false): number[] {
  if (!Array.isArray(fields) || fields.length !== fieldCount) throw new Error(`Invalid profile fields for ${label}: expected 49 indexed fields`);
  const raw = Array<number>(fieldCount);
  const seen = new Set<number>();
  for (const field of fields) {
    if (!field || !Number.isInteger(field.index) || field.index < 0 || field.index >= fieldCount || seen.has(field.index)) {
      throw new Error(`Invalid or duplicate profile index ${label}/${field?.index}`);
    }
    const range = authored ? authoredRanges[field.index] : field;
    if (field.min !== range.min || field.max !== range.max) {
      throw new Error(`Invalid profile field range ${label}/${field.index}`);
    }
    raw[field.index] = validatedValue(field.value, range, `${label}/${field.index}`);
    seen.add(field.index);
  }
  return raw;
}

export function applyWeight(parameters: number[], weightLb: number) {
  const weightFactor=Math.floor((weightLb-100)/42);
  const effectiveCode=weightLb-100;
  const weightClass=effectiveCode<131 ? 0x400 : effectiveCode<300 ? 0x800 : 0x1000;
  parameters[21]=weightFactor;
  parameters[45]=((parameters[45]&~0x1c00)|weightClass)>>>0;
  return { weightLb, weightFactor, weightClass };
}

// REVERSALS §2.5: reserved codes are effective weights, not literal pounds.
const reserved:Readonly<Record<number,number>>={500:120,501:140,502:300,503:120};
export const profiles:readonly Profile[]=Object.freeze(rosterSource.map(wrestler=>{
  const raw = indexedParameters(wrestler.profile.allParams, wrestler.id);
  const parameters = [...raw];
  const weightCode = wrestler.profile.weightRaw;
  const weight = applyWeight(parameters, reserved[weightCode] ?? weightCode + 100);
  return Object.freeze({id:wrestler.id,name:wrestler.profile.fullName,rosterIndex:wrestler.rosterIndex,
    costumeIndices:Object.freeze([...wrestler.costumeIndices]),sourceParameters:Object.freeze(raw),parameters:Object.freeze(parameters),...weight});
}));

interface AuthoredCharacter {
  readonly id: string;
  readonly rosterIndex: number;
  readonly costumeIndices?: readonly number[];
  readonly costumes?: readonly { readonly costume: number }[];
  readonly profile: {
    readonly fullName: string;
    readonly shortName: string;
    readonly displayName?: string;
    readonly weight: string;
    readonly allParams: readonly IndexedField[];
    readonly attributes?: {
      readonly speed?: number;
      readonly specificWeapon?: number;
      readonly attack?: Partial<Record<Part, number>>;
      readonly defence?: Partial<Record<Part, number>>;
    };
  };
}

/** Reads an authored character document. The label is its repository path for launch diagnostics. */
export function normalizeAuthoredProfile(document: unknown, label: string): AuthoredProfile {
  const data = document as AuthoredCharacter | null;
  const profile = data?.profile;
  if (!data || typeof data.id !== "string" || !data.id.trim() ||
      !Number.isInteger(data.rosterIndex) || data.rosterIndex < 0 ||
      !profile || typeof profile.fullName !== "string" || !profile.fullName.trim() ||
      typeof profile.shortName !== "string" || !profile.shortName.trim() ||
      (profile.displayName !== undefined && typeof profile.displayName !== "string")) {
    throw new Error(`Invalid authored profile identity in ${label}`);
  }
  const costumeIndices = data.costumeIndices ?? (Array.isArray(data.costumes) ? data.costumes.map(entry => entry?.costume) : []);
  if (!Array.isArray(costumeIndices) || !costumeIndices.length ||
      costumeIndices.some(index => !Number.isInteger(index) || index < 0) ||
      new Set(costumeIndices).size !== costumeIndices.length) {
    throw new Error(`Invalid authored costume indexes in ${label}`);
  }
  const raw = indexedParameters(profile.allParams, label, true);
  const parameters = [...raw];
  const attributes = profile.attributes;
  for (const group of [attributes, attributes?.attack, attributes?.defence]) {
    if (group !== undefined && (group === null || typeof group !== "object" || Array.isArray(group))) {
      throw new Error(`Invalid attributes in ${label}`);
    }
  }
  const override = (index: number, value: number | undefined) => {
    if (value !== undefined) parameters[index] = validatedValue(value, authoredRanges[index], `${label}/${index}`);
  };
  override(0, attributes?.speed);
  override(9, attributes?.specificWeapon);
  parts.forEach((part, index) => {
    override(10 + index, attributes?.attack?.[part]);
    override(15 + index, attributes?.defence?.[part]);
  });
  if (parameters[0] < 1 || parameters[0] > 3) throw new Error(`Invalid body speed in ${label}: expected 1..3`);

  const billed = typeof profile.weight === "string" && /^(\d+(?:\.\d+)?)\s*lb\.?$/i.exec(profile.weight.trim());
  const pounds = billed ? Number(billed[1]) : NaN;
  if (!Number.isFinite(pounds) || pounds <= 0) throw new Error(`Invalid billed pound weight in ${label}`);
  const weight = applyWeight(parameters, pounds);
  validatedValue(weight.weightFactor, authoredRanges[21], `${label}/21`);
  return Object.freeze({
    id: data.id, name: profile.fullName, shortName: profile.shortName,
    ...(profile.displayName === undefined ? {} : { displayName: profile.displayName }),
    rosterIndex: data.rosterIndex, costumeIndices: Object.freeze([...costumeIndices]),
    sourceParameters: Object.freeze(raw), parameters: Object.freeze(parameters), ...weight,
  });
}
