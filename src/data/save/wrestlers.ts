import moveSlots from "#data/combat/move-slots.json";
import moves from "#data/combat/moves.json";
import animations from "#data/animations/animations.json";
import { combatCatalog } from "../combat/catalog";
import { resolveMoveset } from "../combat/movesets";
import { applyWeight, authoredRanges, profiles } from "../combat/profiles";
import type { Part, ResolvedMoveset } from "../combat/types";
import {
  registerWrestlerCombatValidator,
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

const slotIdsByMove = new Map(moves.moves.map(move => [move.move_id, move.slot_ids.split(",")]));
const eligibility = new Map<number, { categories: Set<number>; slotIds: Set<string> }>();
for (const clip of animations.animations) for (const use of clip.moves ?? []) {
  let allowed = eligibility.get(use.record);
  if (!allowed) {
    allowed = { categories: new Set(), slotIds: new Set() };
    eligibility.set(use.record, allowed);
  }
  allowed.categories.add(use.category_id);
  for (const id of use.move_ids ?? []) {
    for (const slotId of slotIdsByMove.get(id) ?? []) allowed.slotIds.add(slotId);
  }
}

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
    const allowed = eligibility.get(master.record);
    if (!allowed || (!slot.nm_categories?.some(category => allowed.categories.has(category)) && !allowed.slotIds.has(slot.slot_id))) {
      throw new Error(`Wrestler master ${masterId} is ineligible for slot ${slotNumber}.`);
    }
  }
  return donor;
}

registerWrestlerCombatValidator(validateMoveset);

export function validateCreatedWrestler(record: unknown): asserts record is CreatedWrestlerRecord {
  validateCreatedWrestlerStructure(record);
  validateCombatProfile(record.combatProfile);
  validateMoveset(record.moveset);
}

export function validateBundledWrestlerEdit(record: unknown): asserts record is BundledWrestlerEditRecord {
  validateBundledWrestlerEditStructure(record);
  validateCombatProfile(record.combatProfile);
  validateMoveset(record.moveset);
}

export function checkCreatedWrestler(record: unknown): void {
  validateCreatedWrestler(record);
}

export function checkBundledWrestlerEdit(record: unknown): void {
  validateBundledWrestlerEdit(record);
}

export function checkSaveWrestlers(save: {
  readonly wrestlers: readonly unknown[];
  readonly bundledWrestlerEdits: readonly unknown[];
}): void {
  for (const wrestler of save.wrestlers) validateCreatedWrestler(wrestler);
  for (const edit of save.bundledWrestlerEdits) validateBundledWrestlerEdit(edit);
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
  authoredRanges.forEach(({ min, max }, index) => {
    const value = parameters[index];
    if (!Number.isInteger(value) || value < min || value > max) throw new Error(`Invalid wrestler parameter ${id}/${index}.`);
  });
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
