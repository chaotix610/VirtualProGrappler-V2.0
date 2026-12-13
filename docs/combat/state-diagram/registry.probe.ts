/**
 * Read-only probe: dump the combat engine's live state registry for the state diagram.
 *
 * Builds the full StrikePreview runtime (the same registry Production Singles and the Match Dev Tool use) and writes
 * every registered leaf state (id, name, HFSM parent, paired flag) and the superstate tree to $PROBE_OUT. It reads the
 * registry's private maps directly (TypeScript privacy is compile-time only) and changes nothing.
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
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ note: "Live StrikePreview state registry (read-only probe).", leaves, superstates }, null, 1));
  expect(leaves.length).toBeGreaterThan(50);
});
