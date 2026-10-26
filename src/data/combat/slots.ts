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
