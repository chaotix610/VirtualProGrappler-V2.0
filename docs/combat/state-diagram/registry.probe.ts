/**
 * Read-only probe: dump the combat engine's live state registry for the state diagram.
 *
 * Builds the full StrikePreview runtime (the same registry Production Singles and the Match Dev Tool use) and writes
 * every registered leaf state (id, name, HFSM parent, paired flag), the superstate tree and the transition-protected
 * states to $PROBE_OUT. It reads the registry's private maps directly (TypeScript privacy is compile-time only) and
 * changes nothing. Transition protection is evaluated with the live `inTransition` on stub wrestlers for steps 0-7:
 * "full" when every step is protected, "partial" when some are. Clip-dependent rules (states 23/24) need a body and
 * are labelled in build.py.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { clipDefinition } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { COMBAT_MODEL_ROOT_SCALE } from "@/data/combat/skeleton";
import { loadStrikeClips } from "@/data/combat/strikeClips";
import type { StateDef, SuperstateDef } from "@/game/combat/types";
import { inTransition } from "@/game/combat/transitions";
import type { Wrestler } from "@/game/combat/Wrestler";
import { StrikePreview } from "@/ui/combat/strikePreview";

const OUT = process.env.PROBE_OUT ?? join(tmpdir(), "vpg-state-diagram", "registry.json");

it("dumps the live state registry", async () => {
  const roster = combatCatalog.wrestlers.slice(0, 4);
  const bytes = async (path: string) => {
    const data = await readFile(join(process.cwd(), path));
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  };
  const [clips, radii] = await Promise.all([
    loadStrikeClips(roster.map(w => w.moveset), combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: COMBAT_MODEL_ROOT_SCALE }, bytes),
  ]);
  const preview = new StrikePreview(clips, () => radii, file => {
    const placement = clipDefinition(file).placement;
    if (!placement) throw new Error(`Missing catalog placement ${file}`);
    return placement;
  }, clips.load);
  const registry = preview.motion.states as unknown as {
    leaves: Map<number, StateDef>; parents: Map<string, SuperstateDef>;
  };
  const leaves = [...registry.leaves.values()].sort((a, b) => a.id - b.id)
    .map(s => ({ id: s.id, name: s.name, parent: s.parent, paired: Boolean(s.paired),
      hooks: { enter: Boolean(s.enter), exit: Boolean(s.exit) } }));
  const superstates = [...registry.parents.values()].map(p => ({ name: p.name, parent: p.parent }));
  const transitions: Record<number, "full" | "partial"> = {};
  for (const { id } of leaves) {
    const steps = [0, 1, 2, 3, 4, 5, 6, 7].map(step => inTransition({ state: id, step, body: undefined } as unknown as Wrestler));
    if (steps.every(Boolean)) transitions[id] = "full";
    else if (steps.some(Boolean)) transitions[id] = "partial";
  }
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ note: "Live StrikePreview state registry (read-only probe).", leaves, superstates, transitions }, null, 1));
  expect(leaves.length).toBeGreaterThan(50);
});
