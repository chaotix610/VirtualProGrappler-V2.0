import animations from "#data/animations/animations.json";
import moveSource from "#data/combat/moves.json";
import slotSource from "#data/combat/move-slots.json";
import { clipGap } from "../combat/animations";
import { combatCatalog } from "../combat/catalog";
import { resolveMoveset } from "../combat/movesets";
import type { MoveMaster } from "../combat/types";

export interface EditableMoveSlot {
  readonly slot: number;
  readonly slotId: string;
  readonly label: string;
  readonly requiresSpecial: boolean;
}

export interface MoveSlotCategory {
  readonly id: string;
  readonly label: string;
  readonly slots: readonly EditableMoveSlot[];
}

export interface MoveCandidate {
  readonly masterId: number;
  readonly name: string;
  readonly actorFile: number;
  readonly receiverFile: number;
  readonly recordId: number;
}

export interface EditableSlotAssignment extends EditableMoveSlot {
  readonly masterId: number | null;
  readonly donorMasterId: number | null;
  readonly overridden: boolean;
  readonly name: string;
  readonly actorFile: number | null;
}

export const EMPTY_MOVE_LABEL = "NONE / EMPTY";

const storedSlots = slotSource.slots.filter(slot => slot.fill === "stored" && slot.assignable);
type StoredSlot = (typeof storedSlots)[number];

const categoryLabels = {
  standing: "STANDING STRIKES",
  front: "FRONT GRAPPLES",
  back: "BACK GRAPPLES",
  running: "RUNNING",
  ground: "GROUND / MAT",
  corner: "CORNER / TURNBUCKLE",
  ropes: "APRON & ROPES",
  whip: "IRISH WHIP",
  counters: "COUNTERS & SPECIALS",
  taunts: "ENTRANCE & TAUNTS",
  doubleTeam: "DOUBLE TEAM",
} as const;

type CategoryId = keyof typeof categoryLabels;

function categoryOf(slot: StoredSlot): CategoryId {
  const id = slot.slot_id;
  if (id.includes("taunt") || id === "walking_style") return "taunts";
  if (/counter|reversal|escape|^evasion$|^test_of_strength$/.test(id)) return "counters";
  switch (slot.position) {
    case "grappling": return id.startsWith("back_") || id === "combo_strike_overhand_slap" ? "back" :
      id === "outside_rope_move_substitute" ? "ropes" : "front";
    case "irish_whip": return "whip";
    case "double_team": return "doubleTeam";
    case "running": return "running";
    case "turnbuckle": return "corner";
    case "ringside":
    case "apron": return "ropes";
    case "ground": return "ground";
    case "standing": return "standing";
    default: throw new Error(`Uncategorized stored combat slot ${slot.slot}: ${slot.position}`);
  }
}

const editableByNumber = new Map(storedSlots.map(slot => [slot.slot, Object.freeze({
  slot: slot.slot, slotId: slot.slot_id, label: slot.slot_display_name, requiresSpecial: slot.requires_special,
})]));
const categoryByNumber = new Map(storedSlots.map(slot => [slot.slot, categoryOf(slot)]));

export const MOVE_SLOT_CATEGORIES: readonly MoveSlotCategory[] = Object.freeze(
  (Object.keys(categoryLabels) as CategoryId[]).map(id => Object.freeze({
    id, label: categoryLabels[id],
    slots: Object.freeze([...editableByNumber.values()].filter(slot => categoryByNumber.get(slot.slot) === id)),
  })),
);

type MoveUse = NonNullable<(typeof animations.animations)[number]["moves"]>[number];
const recordUses = new Map<number, MoveUse[]>();
for (const clip of animations.animations) {
  for (const use of clip.moves ?? []) {
    const uses = recordUses.get(use.record) ?? [];
    uses.push(use);
    recordUses.set(use.record, uses);
  }
}

const metadataById = new Map(moveSource.moves.map(move => [move.move_id, {
  name: move.name,
  slots: move.slot_ids.split(",").map(value => value.trim()),
}]));

const records = new Map([...recordUses].map(([id, uses]) => {
  const actor = uses.find(use => use.role === "actor") ?? uses[0];
  const metadata = [...new Set(uses.flatMap(use => use.move_ids))]
    .flatMap(moveId => {
      const move = metadataById.get(moveId);
      return move ? [move] : [];
    });
  return [id, {
    categories: new Set(uses.map(use => use.category_id)),
    slots: new Set(metadata.flatMap(move => move.slots)),
    name: actor.name || actor.rom_move_name,
    metadata,
  }] as const;
}));

function moveName(master: MoveMaster, slot: EditableMoveSlot): string {
  const record = records.get(master.record);
  if (master.noAnimation) return EMPTY_MOVE_LABEL;
  return record?.metadata.find(move => move.slots.includes(slot.slotId))?.name ??
    record?.name ?? record?.metadata[0]?.name ?? `Move ${master.id}`;
}

function hasClip(file: number): boolean {
  return combatCatalog.animationFiles.has(file) && combatCatalog.timings.has(file);
}

const playableMasters = [...combatCatalog.masters.values()].filter(master =>
  master.id === master.familyBase && !master.noAnimation &&
  hasClip(master.actorFile) && hasClip(master.receiverFile),
);

const candidatesBySlot = new Map(storedSlots.map(slot => {
  const editable = editableByNumber.get(slot.slot)!;
  const candidates = playableMasters.flatMap(master => {
    const record = records.get(master.record);
    if (!record || (!record.slots.has(slot.slot_id) &&
        !slot.nm_categories?.some(category => record.categories.has(category)))) return [];
    return [Object.freeze({
      masterId: master.id, name: moveName(master, editable), actorFile: master.actorFile,
      receiverFile: master.receiverFile, recordId: master.record,
    })];
  });
  candidates.sort((a, b) => a.name.localeCompare(b.name, "en") || a.masterId - b.masterId);
  return [slot.slot, { candidates: Object.freeze(candidates), ids: new Set(candidates.map(move => move.masterId)) }];
}));

const NO_CANDIDATES: readonly never[] = Object.freeze([]);

export function eligibleMastersForSlot(slotNumber: number): readonly MoveCandidate[] {
  return candidatesBySlot.get(slotNumber)?.candidates ?? NO_CANDIDATES;
}

export function isEligibleMasterForSlot(slotNumber: number, masterId: number | null): boolean {
  const slot = candidatesBySlot.get(slotNumber);
  return slot !== undefined && (masterId === null || slot.ids.has(masterId));
}

export function moveChoicesForSlot(slotNumber: number): readonly (MoveCandidate | null)[] {
  return candidatesBySlot.has(slotNumber) ? [null, ...eligibleMastersForSlot(slotNumber)] : NO_CANDIDATES;
}

const donors = new Map(combatCatalog.wrestlers.map(entry => [entry.profile.id, entry]));
export const MOVESET_DONOR_OPTIONS = Object.freeze([...donors.values()]
  .map(({ profile: { id, displayName, name } }) => Object.freeze({ id, displayName: displayName ?? name }))
  .sort((a, b) => a.displayName.localeCompare(b.displayName, "en") || a.id.localeCompare(b.id, "en")));

export function resolveEditableSlots(
  donorId: string,
  slotOverrides: Readonly<Record<string, number | null>>,
): readonly EditableSlotAssignment[] {
  const donor = donors.get(donorId);
  if (!donor) throw new Error(`Unknown moveset donor: ${donorId}`);
  for (const [key, master] of Object.entries(slotOverrides)) {
    if (!/^[1-9][0-9]*$/.test(key) || !isEligibleMasterForSlot(Number(key), master)) {
      throw new Error(`Ineligible move ${master} for slot ${key}`);
    }
  }
  const entries = [...editableByNumber.values()].map(({ slot }) => {
    const master = Object.hasOwn(slotOverrides, slot) ? slotOverrides[slot] : donor.moveset.slots.get(slot)?.master;
    return { slot, master: master ?? undefined };
  });
  const resolved = resolveMoveset(entries);
  return Object.freeze([...editableByNumber.values()].map(slot => {
    const masterId = resolved.slots.get(slot.slot)?.master ?? null;
    const master = masterId === null ? undefined : combatCatalog.masters.get(masterId);
    return Object.freeze({
      ...slot,
      masterId,
      donorMasterId: donor.moveset.slots.get(slot.slot)?.master ?? null,
      overridden: Object.hasOwn(slotOverrides, slot.slot),
      name: master ? moveName(master, slot) : EMPTY_MOVE_LABEL,
      actorFile: master && !master.noAnimation && clipGap(master.actorFile) === null ? master.actorFile : null,
    });
  }));
}
