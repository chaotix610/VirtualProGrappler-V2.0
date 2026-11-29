import creatorRoster from "../../../assets/characters/creator/roster.json";
import { isEligibleMasterForSlot } from "../characters/movesetEditor";
import { combatCatalog } from "../combat/catalog";
import { resolveMoveset } from "../combat/movesets";
import { applyWeight, authoredRanges, validatedValue } from "../combat/profiles";
import type { AuthoredProfile, Part, ResolvedMoveset } from "../combat/types";
import type { BundledWrestlerEditRecord, CreatedWrestlerMoveset, CreatedWrestlerRecord } from "./types";
import { validateWrestlerCombatProfile, validateWrestlerMovesetShape, validateWrestlerShape } from "./validation";

export { newWrestlerId, WRESTLER_LIMITS } from "./types";
export type { BundledWrestlerEditRecord, CreatedWrestlerCombatProfile, CreatedWrestlerMoveset, CreatedWrestlerRecord, WrestlerLook } from "./types";

const reference = new Map(combatCatalog.wrestlers.map(entry => [entry.profile.id, entry]));
const bundledIds = new Set(creatorRoster.wrestlers);
const storedSlots = [...combatCatalog.slots.values()].filter(slot => slot.fill === "stored");
const parts: readonly Part[] = ["head", "body", "arms", "legs", "flying"];

function movesetDonor(moveset: CreatedWrestlerMoveset) {
  const donor = reference.get(moveset.donorId);
  if (!donor) throw new Error(`Unknown moveset donor: ${moveset.donorId}`);
  for (const [slot, master] of Object.entries(moveset.slotOverrides)) {
    if (!isEligibleMasterForSlot(Number(slot), master)) throw new Error(`Ineligible move ${master} for slot ${slot}.`);
  }
  return donor;
}

/** Catalog checks for records whose schema and local fields have already been checked. */
export function validateWrestlerCatalog(record: CreatedWrestlerRecord | BundledWrestlerEditRecord): void {
  if (record.source === "bundled_edit" && !bundledIds.has(record.id)) throw new Error(`Unknown bundled wrestler: ${record.id}`);
  if (record.source === "user" && (bundledIds.has(record.id) || reference.has(record.id))) throw new Error(`Wrestler id collision: ${record.id}`);
  if (!reference.has(record.combatProfile.baseProfileId)) throw new Error(`Unknown base combat profile: ${record.combatProfile.baseProfileId}`);
  movesetDonor(record.moveset);
}

export function validateCreatedWrestler(value: unknown): asserts value is CreatedWrestlerRecord {
  validateWrestlerShape(value);
  if (value.source !== "user") throw new Error("Expected a created wrestler.");
  validateWrestlerCatalog(value);
}

export function validateBundledWrestlerEdit(value: unknown): asserts value is BundledWrestlerEditRecord {
  validateWrestlerShape(value);
  if (value.source !== "bundled_edit") throw new Error("Expected a bundled wrestler edit.");
  validateWrestlerCatalog(value);
}

export interface CreatedWrestlerAuthoredProfile extends AuthoredProfile {
  readonly movementStyle: number;
}

export function createdWrestlerToProfile(
  record: Pick<CreatedWrestlerRecord, "id" | "displayName" | "shortName" | "combatProfile">,
): CreatedWrestlerAuthoredProfile {
  const input = record.combatProfile;
  validateWrestlerCombatProfile(input);
  const donor = reference.get(input.baseProfileId)?.profile;
  if (!donor) throw new Error(`Unknown base combat profile: ${input.baseProfileId}`);

  const parameters = [...donor.sourceParameters];
  parameters[0] = input.speed;
  parameters[1] = input.reversalStyle;
  parameters[2] = input.bleedTendency;
  parameters[3] = input.standingRegen;
  parameters[4] = input.bleedingRegen;
  parameters[5] = input.bleedingSpiritCode;
  parameters[9] = input.specificWeapon;
  parts.forEach((part, i) => {
    parameters[10 + i] = input.attack[part];
    parameters[15 + i] = input.defence[part];
  });
  parameters[20] = input.diveReach;
  parameters[22] = input.submissionSkill;
  [parameters[27], parameters[30]] = input.finisherSlots;
  const { counterCapable, comboStyle } = input.combatFlags;
  parameters[45] = ((parameters[45] & ~(0x2000 | 0x2)) | (counterCapable ? 0x2000 : 0) | (comboStyle ? 0x2 : 0)) >>> 0;
  const weight = applyWeight(parameters, input.weightLb);
  parameters.forEach((value, index) => validatedValue(value, authoredRanges[index], `${record.id}/${index}`));

  return Object.freeze({
    id: record.id, name: record.displayName, shortName: record.shortName, displayName: record.displayName,
    rosterIndex: donor.rosterIndex, costumeIndices: Object.freeze([0]), movementStyle: input.movementStyle,
    sourceParameters: donor.sourceParameters, parameters: Object.freeze(parameters), ...weight,
  });
}

export function resolveCreatedWrestlerMoveset(moveset: CreatedWrestlerMoveset): ResolvedMoveset {
  validateWrestlerMovesetShape(moveset);
  const donor = movesetDonor(moveset);
  // The catalog already applies the reference repairs. Recompute fixed, derived and
  // continuation slots from the donor's repaired stored assignments and the edits.
  return resolveMoveset(storedSlots.map(({ slot }) => {
    const master = Object.hasOwn(moveset.slotOverrides, slot)
      ? moveset.slotOverrides[slot]
      : donor.moveset.slots.get(slot)?.master;
    return { slot, master: master ?? undefined };
  }));
}
