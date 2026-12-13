import type { AttackMove } from "@/game/combat/attackSelection";
import { combatCatalog } from "./catalog";

// VPG design: TEST-OF-STRENGTH-SPEC TS-D4. The source moves have no moveset assignment.
function finish(masterId: number, recordId: number): AttackMove {
  const master = combatCatalog.masters.get(masterId), record = combatCatalog.records.get(recordId);
  if (!master || !record || master.record !== recordId || master.noAnimation || record.reversible) {
    throw new Error(`Invalid Test of Strength finish ${masterId}/${recordId}`);
  }
  return { slot: 153, master, record };
}

export const strengthFinishes = Object.freeze({ footwork: finish(4440, 736), salto: finish(4430, 735) });
