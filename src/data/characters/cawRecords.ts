/**
 * Pure conversion helpers between the Character Editor's working
 * `WrestlerDocument` and Persistence S4's compact `CreatedWrestlerRecord` /
 * `BundledWrestlerEditRecord`.
 */
import {
  applyCostumeFieldValues,
  clamp,
  extractCostumeFieldValues,
  heightText,
  weightPounds,
  type CharacterLookBook,
  type WrestlerCostume,
  type WrestlerDocument,
  type WrestlerSummary,
} from "./characterLook";
import { FIGHTING_STYLE_NAMES } from "./characterMenus";
import {
  REFERENCE_PROFILE_IDS,
  WRESTLER_LIMITS,
  newWrestlerId,
  statBudgetTotal,
  type BundledWrestlerEditRecord,
  type CreatedWrestlerCombatProfile,
  type CreatedWrestlerMoveset,
  type CreatedWrestlerRecord,
  type WrestlerLook,
} from "@/data/save/wrestlerSchema";
import type { Part } from "@/data/combat/types";

export const DEFAULT_BASE_PROFILE_ID = "steve-austin";
const PARTS: readonly Part[] = ["head", "body", "arms", "legs", "flying"];

function intClamp(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function cleanName(value: unknown, maxLen: number, fallback: string): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  const clipped = trimmed.slice(0, maxLen).trim();
  return clipped || fallback.slice(0, maxLen);
}

function cleanOptionalText(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, maxLen).trim();
  return trimmed || null;
}

function paramValue(doc: WrestlerDocument, index: number, fallback: number): number {
  const entry = doc.profile.allParams?.find((p) => p.index === index);
  return typeof entry?.value === "number" && Number.isFinite(entry.value) ? entry.value : fallback;
}

/** Ensures 10 offense/defence attributes stay inside 1..5 and within the 30-point SAVE-D3 budget. */
export function normalizeStatBlock(
  attackIn: Partial<Record<Part, number>> | undefined,
  defenceIn: Partial<Record<Part, number>> | undefined,
): { attack: Record<Part, number>; defence: Record<Part, number> } {
  const attack = Object.fromEntries(
    PARTS.map((part) => [part, intClamp(attackIn?.[part], 1, 5, 2)]),
  ) as Record<Part, number>;
  const defence = Object.fromEntries(
    PARTS.map((part) => [part, intClamp(defenceIn?.[part], 1, 5, 2)]),
  ) as Record<Part, number>;

  let total = statBudgetTotal({ attack, defence });
  while (total > WRESTLER_LIMITS.maxStatBudget) {
    let reduced = false;
    for (const group of [defence, attack]) {
      for (let i = PARTS.length - 1; i >= 0 && total > WRESTLER_LIMITS.maxStatBudget; i -= 1) {
        const part = PARTS[i];
        if (group[part] > 1) {
          group[part] -= 1;
          total -= 1;
          reduced = true;
        }
      }
    }
    if (!reduced) break;
  }
  return { attack, defence };
}

export function weightClassLabel(weightLb: number): "Light" | "Heavy" | "Giant" {
  const effectiveCode = weightLb - 100;
  return effectiveCode < 131 ? "Light" : effectiveCode < 300 ? "Heavy" : "Giant";
}

export function compactLookFromCostumes(
  costumes: readonly WrestlerCostume[],
  lookBook: CharacterLookBook,
  activeCostume: number,
): WrestlerLook {
  const source = costumes.length ? costumes.slice(0, 4) : [{ fields: {} }];
  const compacted = source.map((costume) => {
    const raw = extractCostumeFieldValues(lookBook.normalise({ ...costume, fields: { ...costume.fields } }));
    const fields: Record<string, number> = {};
    for (const spec of lookBook.fields) {
      fields[spec.name] = intClamp(raw[spec.name], 0, 511, 0);
    }
    return { fields };
  });
  return {
    activeCostume: intClamp(activeCostume, 0, compacted.length - 1, 0),
    costumes: compacted,
  };
}

export function expandLookToCostumes(
  look: WrestlerLook,
  lookBook: CharacterLookBook,
  templateCostumes?: readonly WrestlerCostume[],
): WrestlerCostume[] {
  const fallbackBase: WrestlerCostume = templateCostumes?.[0] ?? { costume: 0, fields: {} };
  const targetCount = Math.max(look.costumes.length, Math.min(4, templateCostumes?.length ?? look.costumes.length));
  const out: WrestlerCostume[] = [];
  for (let i = 0; i < targetCount; i += 1) {
    const base = templateCostumes?.[i] ?? fallbackBase;
    const saved = look.costumes[i] ?? look.costumes[0];
    const expanded = applyCostumeFieldValues(lookBook, base, saved?.fields ?? {});
    expanded.costume = i;
    out.push(expanded);
  }
  return out;
}

export function combatProfileFromDocument(
  doc: WrestlerDocument,
  fallbackBaseId = DEFAULT_BASE_PROFILE_ID,
): CreatedWrestlerCombatProfile {
  const baseProfileId = REFERENCE_PROFILE_IDS.has(doc.id)
    ? doc.id
    : REFERENCE_PROFILE_IDS.has(fallbackBaseId)
      ? fallbackBaseId
      : DEFAULT_BASE_PROFILE_ID;
  const { attack, defence } = normalizeStatBlock(doc.profile.attributes?.attack, doc.profile.attributes?.defence);
  const weightLb = intClamp(weightPounds(doc.profile.weightRaw ?? 140), 100, 600, 240);
  const heightRaw = intClamp(doc.profile.heightRaw ?? 13, 0, 40, 13);
  const speed = intClamp(doc.profile.attributes?.speed ?? paramValue(doc, 0, 2), 1, 3, 2) as 1 | 2 | 3;
  const flags = paramValue(doc, 45, 0x2000);
  const rivals = (doc.profile.rivals ?? [])
    .map((entry) => cleanOptionalText(entry, 40))
    .filter((entry): entry is string => Boolean(entry))
    .slice(0, 3);

  return {
    baseProfileId,
    heightRaw,
    weightLb,
    speed,
    movementStyle: intClamp(paramValue(doc, 6, 0), 0, 6, 0),
    fightingStyle: intClamp(doc.profile.style?.index ?? 0, 0, 15, 0),
    reversalStyle: intClamp(paramValue(doc, 1, 0), 0, 5, 0),
    attack,
    defence,
    diveReach: intClamp(paramValue(doc, 20, 2), 0, 4, 2) as 0 | 1 | 2 | 3 | 4,
    bleedTendency: intClamp(paramValue(doc, 2, 1), 0, 3, 1) as 0 | 1 | 2 | 3,
    bleedingSpiritCode: intClamp(paramValue(doc, 5, 1), 0, 3, 1) as 0 | 1 | 2 | 3,
    standingRegen: intClamp(paramValue(doc, 3, 2), 1, 6, 2),
    bleedingRegen: intClamp(paramValue(doc, 4, 1), 0, 4, 1),
    submissionSkill: intClamp(paramValue(doc, 22, 1), 0, 2, 1) as 0 | 1 | 2,
    specificWeapon: intClamp(doc.profile.attributes?.specificWeapon ?? paramValue(doc, 9, 0), 0, 63, 0),
    finisherSlots: [
      intClamp(paramValue(doc, 27, 70), 0, 291, 70),
      intClamp(paramValue(doc, 30, 0), 0, 291, 0),
    ],
    combatFlags: {
      counterCapable: Boolean(flags & 0x2000),
      comboStyle: Boolean(flags & 0x2),
    },
    partner: cleanOptionalText(doc.profile.partner, 40),
    rivals,
  };
}

export function defaultMovesetFor(wrestlerId: string, fallbackDonor = DEFAULT_BASE_PROFILE_ID): CreatedWrestlerMoveset {
  const donorId = REFERENCE_PROFILE_IDS.has(wrestlerId)
    ? wrestlerId
    : REFERENCE_PROFILE_IDS.has(fallbackDonor)
      ? fallbackDonor
      : DEFAULT_BASE_PROFILE_ID;
  return { donorId, slotOverrides: {} };
}

export interface EditorWrestlerState {
  id: string;
  source: "user" | "bundled_edit";
  createdAt?: string;
  updatedAt: string;
  revision: number;
  displayName: string;
  shortName: string;
  ringName: string | null;
  costumes: WrestlerCostume[];
  activeCostume: number;
  combatProfile: CreatedWrestlerCombatProfile;
  moveset: CreatedWrestlerMoveset;
}

export function editorStateFromBundledDoc(
  doc: WrestlerDocument,
  lookBook: CharacterLookBook,
  savedEdit?: BundledWrestlerEditRecord | null,
): EditorWrestlerState {
  const baseCostumes = doc.look.costumes.map((costume, i) => {
    const clone = JSON.parse(JSON.stringify(costume)) as WrestlerCostume;
    clone.costume = i;
    return lookBook.normalise(clone);
  });
  if (savedEdit) {
    return {
      id: savedEdit.id,
      source: "bundled_edit",
      updatedAt: savedEdit.updatedAt,
      revision: savedEdit.revision,
      displayName: savedEdit.displayName,
      shortName: savedEdit.shortName,
      ringName: savedEdit.ringName ?? null,
      costumes: expandLookToCostumes(savedEdit.look, lookBook, baseCostumes),
      activeCostume: savedEdit.look.activeCostume,
      combatProfile: JSON.parse(JSON.stringify(savedEdit.combatProfile)) as CreatedWrestlerCombatProfile,
      moveset: JSON.parse(JSON.stringify(savedEdit.moveset)) as CreatedWrestlerMoveset,
    };
  }
  return {
    id: doc.id,
    source: "bundled_edit",
    updatedAt: new Date().toISOString(),
    revision: 0,
    displayName: cleanName(doc.profile.fullName, 40, doc.id),
    shortName: cleanName(doc.profile.shortName, 16, doc.id),
    ringName: cleanOptionalText(doc.profile.ringName, 40),
    costumes: baseCostumes,
    activeCostume: 0,
    combatProfile: combatProfileFromDocument(doc),
    moveset: defaultMovesetFor(doc.id),
  };
}

export function editorStateFromCreatedRecord(
  record: CreatedWrestlerRecord,
  lookBook: CharacterLookBook,
  template?: WrestlerDocument | null,
): EditorWrestlerState {
  return {
    id: record.id,
    source: "user",
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    revision: record.revision,
    displayName: record.displayName,
    shortName: record.shortName,
    ringName: record.ringName ?? null,
    costumes: expandLookToCostumes(record.look, lookBook, template?.look.costumes),
    activeCostume: record.look.activeCostume,
    combatProfile: JSON.parse(JSON.stringify(record.combatProfile)) as CreatedWrestlerCombatProfile,
    moveset: JSON.parse(JSON.stringify(record.moveset)) as CreatedWrestlerMoveset,
  };
}

export function buildPersistableRecord(
  state: EditorWrestlerState,
  lookBook: CharacterLookBook,
  now = new Date().toISOString(),
): CreatedWrestlerRecord | BundledWrestlerEditRecord {
  const displayName = cleanName(state.displayName, 40, "Custom Wrestler");
  const shortName = cleanName(state.shortName, 16, displayName.slice(0, 16));
  const ringName = cleanOptionalText(state.ringName, 40);
  const { attack, defence } = normalizeStatBlock(state.combatProfile.attack, state.combatProfile.defence);
  const look = compactLookFromCostumes(state.costumes, lookBook, state.activeCostume);
  const combatProfile: CreatedWrestlerCombatProfile = {
    baseProfileId: REFERENCE_PROFILE_IDS.has(state.combatProfile.baseProfileId)
      ? state.combatProfile.baseProfileId
      : DEFAULT_BASE_PROFILE_ID,
    heightRaw: intClamp(state.combatProfile.heightRaw, 0, 40, 13),
    weightLb: intClamp(state.combatProfile.weightLb, 100, 600, 240),
    speed: intClamp(state.combatProfile.speed, 1, 3, 2) as 1 | 2 | 3,
    movementStyle: intClamp(state.combatProfile.movementStyle, 0, 6, 0),
    fightingStyle: intClamp(state.combatProfile.fightingStyle, 0, 15, 0),
    reversalStyle: intClamp(state.combatProfile.reversalStyle, 0, 5, 0),
    attack,
    defence,
    diveReach: intClamp(state.combatProfile.diveReach, 0, 4, 2) as 0 | 1 | 2 | 3 | 4,
    bleedTendency: intClamp(state.combatProfile.bleedTendency, 0, 3, 1) as 0 | 1 | 2 | 3,
    bleedingSpiritCode: intClamp(state.combatProfile.bleedingSpiritCode, 0, 3, 1) as 0 | 1 | 2 | 3,
    standingRegen: intClamp(state.combatProfile.standingRegen, 1, 6, 2),
    bleedingRegen: intClamp(state.combatProfile.bleedingRegen, 0, 4, 1),
    submissionSkill: intClamp(state.combatProfile.submissionSkill, 0, 2, 1) as 0 | 1 | 2,
    specificWeapon: intClamp(state.combatProfile.specificWeapon, 0, 63, 0),
    finisherSlots: [
      intClamp(state.combatProfile.finisherSlots[0], 0, 291, 70),
      intClamp(state.combatProfile.finisherSlots[1], 0, 291, 0),
    ],
    combatFlags: {
      counterCapable: Boolean(state.combatProfile.combatFlags.counterCapable),
      comboStyle: Boolean(state.combatProfile.combatFlags.comboStyle),
    },
    partner: cleanOptionalText(state.combatProfile.partner, 40),
    rivals: state.combatProfile.rivals
      .map((entry) => cleanOptionalText(entry, 40))
      .filter((entry): entry is string => Boolean(entry))
      .slice(0, 3),
  };
  const moveset: CreatedWrestlerMoveset = {
    donorId: REFERENCE_PROFILE_IDS.has(state.moveset.donorId) ? state.moveset.donorId : DEFAULT_BASE_PROFILE_ID,
    slotOverrides: { ...state.moveset.slotOverrides },
  };
  const base = {
    schemaVersion: 1 as const,
    id: state.id,
    displayName,
    shortName,
    ringName,
    updatedAt: now,
    revision: Math.max(0, Math.floor(state.revision)),
    look,
    combatProfile,
    moveset,
  };
  if (state.source === "user") {
    return {
      ...base,
      source: "user",
      createdAt: state.createdAt ?? now,
    };
  }
  return {
    ...base,
    source: "bundled_edit",
  };
}

export function createNewWrestlerRecord(
  template: WrestlerDocument,
  lookBook: CharacterLookBook,
  existingCount: number,
  now = new Date().toISOString(),
): CreatedWrestlerRecord {
  const num = existingCount + 1;
  const state = editorStateFromBundledDoc(template, lookBook);
  state.id = newWrestlerId();
  state.source = "user";
  state.createdAt = now;
  state.updatedAt = now;
  state.revision = 0;
  state.displayName = cleanName(`NEW WRESTLER ${num}`, 40, "NEW WRESTLER");
  state.shortName = cleanName(`NEW ${num}`, 16, "NEW");
  state.ringName = null;
  return buildPersistableRecord(state, lookBook, now) as CreatedWrestlerRecord;
}

export function cloneAsCreatedRecord(
  state: EditorWrestlerState,
  lookBook: CharacterLookBook,
  now = new Date().toISOString(),
): CreatedWrestlerRecord {
  const cloned: EditorWrestlerState = JSON.parse(JSON.stringify(state)) as EditorWrestlerState;
  cloned.id = newWrestlerId();
  cloned.source = "user";
  cloned.createdAt = now;
  cloned.updatedAt = now;
  cloned.revision = 0;
  const baseName = state.displayName.replace(/\s+COPY$/i, "").trim();
  cloned.displayName = cleanName(`${baseName.slice(0, 35)} COPY`, 40, "CUSTOM COPY");
  cloned.shortName = cleanName(state.shortName, 16, "COPY");
  return buildPersistableRecord(cloned, lookBook, now) as CreatedWrestlerRecord;
}

export function summaryFromSavedRecord(record: CreatedWrestlerRecord): WrestlerSummary {
  const bodyTypes = [...new Set(record.look.costumes.map((costume) => Number(costume.fields.body_type ?? 0)))];
  return {
    id: record.id,
    rosterIndex: null,
    fullName: record.displayName,
    shortName: record.shortName,
    ringName: record.ringName ?? null,
    heightRaw: record.combatProfile.heightRaw,
    weightRaw: clamp(record.combatProfile.weightLb - 100, 0, 500),
    costumeCount: record.look.costumes.length,
    bodyTypes,
    custom: true,
  };
}

/** Portable JSON representation exported/imported by Character Editor Profile actions. */
export function exportableWrestlerJson(state: EditorWrestlerState, lookBook: CharacterLookBook): Record<string, unknown> {
  const record = buildPersistableRecord(state, lookBook);
  return {
    ...record,
    exportMeta: {
      rig: "AKI Rig (19-Bone)",
      height: heightText(record.combatProfile.heightRaw),
      weight: `${record.combatProfile.weightLb} lb`,
      styleName: FIGHTING_STYLE_NAMES[record.combatProfile.fightingStyle] ?? "Wrestling",
    },
  };
}
