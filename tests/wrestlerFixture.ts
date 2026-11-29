import type { BundledWrestlerEditRecord, CreatedWrestlerRecord } from "../src/data/save/types";

export function createdWrestler(id = `caw_${crypto.randomUUID()}`): CreatedWrestlerRecord {
  return {
    schemaVersion: 1, source: "user", id, displayName: "Test Wrestler", shortName: "Test",
    ringName: null, revision: 0, createdAt: "2026-11-29T00:00:00.000Z", updatedAt: "2026-11-29T00:00:00.000Z",
    look: { activeCostume: 0, costumes: [{ fields: { body_type: 0, face_number: 1 } }] },
    combatProfile: {
      baseProfileId: "steve-austin", heightRaw: 13, weightLb: 245, speed: 2, movementStyle: 0, fightingStyle: 0,
      reversalStyle: 0, attack: { head: 3, body: 3, arms: 3, legs: 3, flying: 3 },
      defence: { head: 3, body: 3, arms: 3, legs: 3, flying: 3 },
      diveReach: 2, bleedTendency: 1, bleedingSpiritCode: 1, standingRegen: 3, bleedingRegen: 2,
      submissionSkill: 1, specificWeapon: 0, finisherSlots: [28, 0],
      combatFlags: { counterCapable: true, comboStyle: false }, partner: null, rivals: [],
    },
    moveset: { donorId: "steve-austin", slotOverrides: { 2: null } },
  };
}

export function bundledWrestlerEdit(id = "steve-austin"): BundledWrestlerEditRecord {
  const { createdAt: _createdAt, ...record } = createdWrestler();
  return { ...record, source: "bundled_edit", id };
}
