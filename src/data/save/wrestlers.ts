import moveSlots from "#data/combat/move-slots.json";
import { isEligibleMasterForSlot } from "../characters/movesetEditor";
import { combatCatalog } from "../combat/catalog";
import { resolveMoveset } from "../combat/movesets";
import { applyWeight, authoredRanges, profiles, validatedValue } from "../combat/profiles";
import type { Part, ResolvedMoveset } from "../combat/types";
import {
  BUNDLED_WRESTLER_IDS,
  validateBundledWrestlerEditStructure,
  validateCombatProfileStructure,
  validateCreatedWrestlerStructure,
  wrestlerCombatProfileSchema,
  wrestlerMovesetSchema,
  wrestlerSchemaErrorsText,
  type BundledWrestlerEditRecord,
  type CreatedWrestlerCombatProfile,
  type CreatedWrestlerMoveset,
  type CreatedWrestlerProfile,
  type CreatedWrestlerRecord,
} from "./wrestlerSchema";

export {
  BUNDLED_WRESTLER_IDS,
  REFERENCE_PROFILE_IDS,
  WRESTLER_LIMITS,
  newWrestlerId,
  statBudgetTotal,
  type BundledWrestlerEditRecord,
  type CreatedWrestlerCombatProfile,
  type CreatedWrestlerMoveset,
  type CreatedWrestlerProfile,
  type CreatedWrestlerRecord,
  type WrestlerLook,
} from "./wrestlerSchema";

const referenceProfiles = new Map(profiles.map(profile => [profile.id, profile]));
const donorMovesets = new Map(combatCatalog.wrestlers.map(({ profile, moveset }) => [profile.id, moveset]));
const storedSlots = new Map(moveSlots.slots.filter(slot => slot.fill === "stored" && slot.assignable).map(slot => [slot.slot, slot]));
const parts: readonly Part[] = ["head", "body", "arms", "legs", "flying"];

function validateCombatProfile(profile: CreatedWrestlerCombatProfile) {
  validateCombatProfileStructure(profile);
  const base = referenceProfiles.get(profile.baseProfileId);
  if (!base) throw new Error(`Unknown reference combat profile: ${profile.baseProfileId}`);
  return base;
}

function validateMoveset(moveset: CreatedWrestlerMoveset): ResolvedMoveset {
  const donor = donorMovesets.get(moveset.donorId);
  if (!donor) throw new Error(`Unknown reference moveset donor: ${moveset.donorId}`);
  for (const [slotNumber, masterId] of Object.entries(moveset.slotOverrides)) {
    const slot = storedSlots.get(Number(slotNumber));
    if (!slot) throw new Error(`Wrestler slot ${slotNumber} is not an assignable stored slot.`);
    if (masterId === null) continue;
    const master = combatCatalog.masters.get(masterId);
    if (!master || master.id !== master.familyBase) throw new Error(`Wrestler master ${masterId} must be a base family master.`);
    if (master.noAnimation || [master.actorFile, master.receiverFile].some(file =>
      !combatCatalog.animationFiles.has(file) || !combatCatalog.timings.has(file))) {
      throw new Error(`Wrestler master ${masterId} is missing usable animation data.`);
    }
    if (!isEligibleMasterForSlot(slot.slot, masterId)) {
      throw new Error(`Wrestler master ${masterId} is ineligible for slot ${slotNumber}.`);
    }
  }
  return donor;
}

/** Check structural records against the current catalog when committing, restoring or selecting for play. */
export function validateWrestlerCatalog(record: CreatedWrestlerRecord | BundledWrestlerEditRecord): void {
  if (record.source === "bundled_edit" && !BUNDLED_WRESTLER_IDS.has(record.id)) {
    throw new Error(`Unknown bundled wrestler: ${record.id}`);
  }
  validateCombatProfile(record.combatProfile);
  validateMoveset(record.moveset);
}

export function validateCreatedWrestler(record: unknown): asserts record is CreatedWrestlerRecord {
  validateCreatedWrestlerStructure(record);
  validateWrestlerCatalog(record);
}

export function validateBundledWrestlerEdit(record: unknown): asserts record is BundledWrestlerEditRecord {
  validateBundledWrestlerEditStructure(record);
  validateWrestlerCatalog(record);
}

/** Both creations and bundled edits can supply the same combat inputs. */
export function createdWrestlerToProfile(
  record: Pick<CreatedWrestlerRecord, "id" | "displayName" | "shortName" | "combatProfile">,
): CreatedWrestlerProfile {
  const { id, displayName, shortName, combatProfile: profile } = record;
  if (!wrestlerCombatProfileSchema(profile)) {
    throw new Error(`Wrestler combat profile: ${wrestlerSchemaErrorsText(wrestlerCombatProfileSchema.errors)}`);
  }
  const base = validateCombatProfile(profile);
  const sourceParameters = [...base.sourceParameters];
  const parameters = [...sourceParameters];
  parameters[0] = profile.speed;
  parameters[1] = profile.reversalStyle;
  parameters[2] = profile.bleedTendency;
  parameters[3] = profile.standingRegen;
  parameters[4] = profile.bleedingRegen;
  parameters[5] = profile.bleedingSpiritCode;
  parameters[9] = profile.specificWeapon;
  parts.forEach((part, index) => {
    parameters[10 + index] = profile.attack[part];
    parameters[15 + index] = profile.defence[part];
  });
  parameters[20] = profile.diveReach;
  parameters[22] = profile.submissionSkill;
  [parameters[27], parameters[30]] = profile.finisherSlots;
  parameters[45] = ((parameters[45] & ~(0x2000 | 0x2)) |
    (profile.combatFlags.counterCapable ? 0x2000 : 0) |
    (profile.combatFlags.comboStyle ? 0x2 : 0)) >>> 0;
  const weight = applyWeight(parameters, profile.weightLb);
  parameters.forEach((value, index) => validatedValue(value, authoredRanges[index], `${id}/${index}`));
  return Object.freeze({
    id, name: displayName, displayName, shortName,
    rosterIndex: base.rosterIndex, costumeIndices: Object.freeze([0]), movementStyle: profile.movementStyle,
    sourceParameters: Object.freeze(sourceParameters), parameters: Object.freeze(parameters), ...weight,
  });
}

export function resolveCreatedWrestlerMoveset(moveset: CreatedWrestlerMoveset): ResolvedMoveset {
  if (!wrestlerMovesetSchema(moveset)) {
    throw new Error(`Wrestler moveset: ${wrestlerSchemaErrorsText(wrestlerMovesetSchema.errors)}`);
  }
  const donor = validateMoveset(moveset);
  // Catalog donors have received the reference repairs. Reuse only their stored
  // assignments and let the resolver rebuild fixed slots, variants and holds.
  const merged = [...storedSlots.keys()].map(slot => {
    const key = String(slot);
    const master = Object.hasOwn(moveset.slotOverrides, key) ? moveset.slotOverrides[key] : donor.slots.get(slot)?.master;
    return master == null ? { slot } : { slot, master };
  });
  return resolveMoveset(merged);
}
