import { describe, expect, it } from "vitest";
import slotSource from "#data/combat/move-slots.json";
import { clipDefinition, clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import {
  eligibleMastersForSlot, EMPTY_MOVE_LABEL, isEligibleMasterForSlot, MOVE_SLOT_CATEGORIES,
  MOVESET_DONOR_OPTIONS, moveChoicesForSlot, resolveEditableSlots,
} from "@/data/characters/movesetEditor";

describe("SAVE-D4 moveset editor", () => {
  it("groups all 157 assignable stored slots exactly once", () => {
    const all = MOVE_SLOT_CATEGORIES.flatMap(category => category.slots);
    const expected = slotSource.slots.filter(slot => slot.fill === "stored" && slot.assignable).map(slot => slot.slot);
    expect(all).toHaveLength(157);
    expect(all.map(slot => slot.slot).sort((a, b) => a - b)).toEqual(expected);
    expect(MOVE_SLOT_CATEGORIES.every(category => category.slots.length > 0)).toBe(true);
    for (const slot of slotSource.slots.filter(slot => !expected.includes(slot.slot))) {
      expect(isEligibleMasterForSlot(slot.slot, null)).toBe(false);
      expect(eligibleMastersForSlot(slot.slot)).toEqual([]);
    }
  });

  it("accepts each playable donor assignment and preserves any legacy catalog gaps as inherited values", () => {
    expect(MOVESET_DONOR_OPTIONS).toHaveLength(64);
    const gaps = new Set(combatCatalog.issues.map(issue => issue.file));
    const failures: string[] = [];
    let assigned = 0;
    let playable = 0;
    let sentinels = 0;
    let receiverGaps = 0;
    for (const donor of combatCatalog.wrestlers) {
      for (const slot of resolveEditableSlots(donor.profile.id, {})) {
        const master = slot.masterId === null ? undefined : combatCatalog.masters.get(slot.masterId);
        const inherited = donor.moveset.slots.get(slot.slot)?.master ?? null;
        expect(slot.masterId).toBe(inherited);
        expect(slot.overridden).toBe(false);
        if (!master) continue;
        assigned++;
        const eligible = isEligibleMasterForSlot(slot.slot, master.id);
        if (master.noAnimation) {
          sentinels++;
          expect(eligible).toBe(false);
        } else if (gaps.has(master.actorFile) || gaps.has(master.receiverFile)) {
          receiverGaps++;
          expect(eligible).toBe(false);
        } else {
          playable++;
          if (!eligible) failures.push(`${donor.profile.id}/${slot.slot}/${master.id}`);
        }
      }
    }
    expect(failures).toEqual([]);
    expect(assigned - sentinels).toBe(8733);
    expect({ playable, sentinels, receiverGaps }).toEqual({ playable: 8580, sentinels: 53, receiverGaps: 153 });
  });

  it("filters sentinels, variants, receiver gaps, and mismatched categories", () => {
    const all = MOVE_SLOT_CATEGORIES.flatMap(category => category.slots);
    const invalid = [...combatCatalog.masters.values()].filter(move => move.noAnimation || move.id !== move.familyBase ||
      !combatCatalog.animationFiles.has(move.actorFile) || !combatCatalog.animationFiles.has(move.receiverFile) ||
      !combatCatalog.timings.has(move.actorFile) || !combatCatalog.timings.has(move.receiverFile));
    expect(invalid.some(move => move.actorFile === 13090 && move.receiverFile === 13091)).toBe(true);
    expect(invalid.some(move => move.receiverFile === 17524 || move.actorFile === 17524 || move.id === 17524)).toBe(true);
    expect(all.every(({ slot }) => invalid.every(move => !isEligibleMasterForSlot(slot, move.id)))).toBe(true);
    const master = eligibleMastersForSlot(1).find(move => !isEligibleMasterForSlot(172, move.masterId));
    expect(master).toBeDefined();
    for (const { slot } of all) {
      for (const candidate of eligibleMastersForSlot(slot)) {
        expect(clipDefinition(candidate.actorFile).file).toBe(candidate.actorFile);
        expect(clipGap(candidate.receiverFile)).toBeNull();
      }
    }
  });

  it("resolves explicit clears and picks while marking inherited assignments", () => {
    const donor = MOVESET_DONOR_OPTIONS[0].id;
    const before = resolveEditableSlots(donor, {});
    const move = eligibleMastersForSlot(1).find(move => move.masterId !== before[0].masterId)!;
    expect(moveChoicesForSlot(2)[0]).toBeNull();
    expect(isEligibleMasterForSlot(2, null)).toBe(true);
    const after = resolveEditableSlots(donor, { "1": move.masterId, "2": null });
    expect(after[0]).toMatchObject({
      slot: 1, masterId: move.masterId, name: move.name, actorFile: move.actorFile,
      overridden: true, donorMasterId: before[0].masterId,
    });
    expect(after[1]).toMatchObject({ slot: 2, masterId: null, name: EMPTY_MOVE_LABEL, actorFile: null, overridden: true });
    expect(after[2]).toEqual(before[2]);
    expect(() => resolveEditableSlots(donor, { "01": move.masterId })).toThrow(/Ineligible/);
  });
});
