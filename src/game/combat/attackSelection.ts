import type { MoveMaster, MoveRecord, ResolvedMoveset } from "../../data/combat/types";
import type { InputWords } from "./input/inputWords";
import { BUTTON, DPAD } from "./input/buttons";

export interface AttackMove {
  readonly slot: number;
  readonly master: MoveMaster;
  readonly record: MoveRecord;
}
export interface AttackCatalog {
  readonly masters: ReadonlyMap<number, MoveMaster>;
  readonly records: ReadonlyMap<number, MoveRecord>;
}

/** MOVE-SYSTEM §4.3: preserve sentinel assignments in data, but never start them. */
export function availableAttack(moveset: ResolvedMoveset, slot: number, catalog: AttackCatalog): AttackMove | null {
  const entry = moveset.slots.get(slot);
  if (!entry) return null;
  const master = catalog.masters.get(entry.master), record = catalog.records.get(entry.record);
  if (!master || !record || master.record !== entry.record) throw new Error(`Broken move assignment at slot ${slot}`);
  if (master.noAnimation) return null;
  return {slot,master,record};
}

/** Blueprint §6.1: the ordinary standing/runner branches; position overrides precede these. */
export function standingStrikeChoice(pad: InputWords, range: number, opponentRunningAtYou: boolean): {state:number;slot:number} | null {
  const strength = pad.tapHold(BUTTON.B);
  if (strength === "pending") return null;
  const direction = Boolean(pad.down & DPAD);
  if (strength === "hold" && (opponentRunningAtYou || range < 100)) {
    return {state:35,slot:pad.down & BUTTON.A ? 190 : direction ? 188 : 186};
  }
  if (opponentRunningAtYou) return {state:36,slot:205};
  return {state:34,slot:range < 100 ? direction ? 173 : 172 : direction ? 175 : 174};
}

export function runningStrikeSlot(pad: InputWords, runBits: number, cornerTarget: boolean, treeOfWoe: boolean): number {
  if (treeOfWoe) return 204;
  const combined = Boolean(pad.down & BUTTON.A);
  return (cornerTarget ? 200 : runBits & 2 ? 196 : 192) + (combined ? 2 : 0);
}
