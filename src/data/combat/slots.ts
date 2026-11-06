/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/slots.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import source from "#data/combat/move-slots.json";

export interface SlotDefinition {
  readonly slot: number;
  readonly name: string;
  readonly fill: "stored" | "fixed" | "derived" | "unused" | "combo_only";
  readonly base: number | null;
  readonly variant: number | null;
  readonly special: boolean;
}

export const slotDefinitions: ReadonlyMap<number, SlotDefinition> = new Map(source.slots.map(slot => [slot.slot,Object.freeze({
  slot:slot.slot, name:slot.slot_id, fill:slot.fill as SlotDefinition["fill"],
  base:slot.derived_from?.base_slot ?? null, variant:slot.derived_from?.variant ?? null, special:slot.requires_special,
})]));
if (slotDefinitions.size !== 291 || !Array.from({length:291},(_,i)=>slotDefinitions.has(i+1)).every(Boolean)) throw new Error("Expected numeric slots 1–291");
