/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/grappleResourceErrors.test.ts
 *
 * Package C's audit may classify only a missing continuation as a data gap.
 * Any other failure while resolving an ending is a defect and must surface.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { clipDefinition } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { grappleResourceAudit } from "../../src/data/combat/grappleResources";
import type { ResolvedMoveset } from "../../src/data/combat/types";
import { availableAttack } from "../../src/game/combat/attackSelection";
import * as endings from "../../src/game/combat/moveEndings";

vi.mock("../../src/game/combat/moveEndings", async importOriginal => {
  const actual = await importOriginal<typeof import("../../src/game/combat/moveEndings")>();
  return { ...actual, attackEnding: vi.fn(actual.attackEnding) };
});

const { MissingContinuationError } = endings;
const attackEnding = vi.mocked(endings.attackEnding);
const rock = combatCatalog.wrestlers[0].moveset;

/** A copy of the moveset whose slot has no allocated continuation. */
function withoutContinuation(moveset: ResolvedMoveset, slot: number): ResolvedMoveset {
  const slots = new Map(moveset.slots);
  slots.set(slot, { ...moveset.slots.get(slot)!, continuationSlot: null });
  return { ...moveset, slots };
}

afterEach(() => { attackEnding.mockRestore(); attackEnding.mockClear(); });

describe("grapple audit error classification", () => {
  it("throws MissingContinuationError for a hold without an allocated continuation", async () => {
    const actual = await vi.importActual<typeof import("../../src/game/combat/moveEndings")>("../../src/game/combat/moveEndings");
    const hold = grappleResourceAudit([rock], combatCatalog).find(row => row.ending === "hold")!;
    const move = availableAttack(rock, hold.slot, combatCatalog)!;
    const broken = withoutContinuation(rock, hold.slot);
    const resolve = () => actual.attackEnding(
      broken, move, clipDefinition(hold.actorFile!).endCode, clipDefinition(hold.receiverFile!).endCode, combatCatalog,
    );
    expect(resolve).toThrow(MissingContinuationError);
    try { resolve(); } catch (error) {
      expect(error).toMatchObject({ name: "MissingContinuationError", slot: hold.slot, continuationSlot: null });
    }
  });

  it("reports a missing continuation as a blocked 'continuation' gap", () => {
    attackEnding.mockImplementation((_moveset, attack) => {
      throw new MissingContinuationError(attack.slot, null, "fixture: no continuation");
    });
    const rows = grappleResourceAudit([rock], combatCatalog).filter(row => row.gaps.includes("continuation"));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.status).toBe("blocked");
  });

  it("rethrows any other failure instead of labeling it a continuation gap", () => {
    const defect = new TypeError("fixture: resolver defect");
    attackEnding.mockImplementation(() => { throw defect; });
    expect(() => grappleResourceAudit([rock], combatCatalog)).toThrow(defect);
  });
});
