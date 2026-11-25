// Roster-wide ground spot check (follow-up to the ground placement review, decision log §32: "roster-wide only after a
// spot check"). Every ground record (slots 236–251, 155–158) reachable from any of the 64 reference movesets, with its
// category, users, both files, the receiver's current catalog placement and its hold/pin continuation, from the real
// catalog and moveset pipeline. Writes ../roster/roster_inventory.json.
//   npx vitest run --config docs/animations/ground-placement-review/scripts/roster.vitest.config.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { availableAttack } from "@/game/combat/attackSelection";
import { attackEnding } from "@/game/combat/moveEndings";

const scripts = path.dirname(fileURLToPath(import.meta.url));
const catalogJson = JSON.parse(fs.readFileSync(path.resolve(scripts, "../../../../data/animations/animations.json"), "utf8"));
const byPath = new Map<string, { id: string; path: string; directory: string; placement?: unknown }>(
  catalogJson.animations.map((a: { path: string }) => [a.path, a]),
);
const reviewed = JSON.parse(fs.readFileSync(path.resolve(scripts, "../inventory.json"), "utf8"));
const reviewedRecords = new Set<number>(reviewed.records.map((r: { record: number }) => r.record));

/** Slot → category and role, as in the review (index head*4 + sitting*2 + facedown; reversal = slot + 1). */
const CATEGORY: Record<number, string> = {
  236: "up_head", 238: "down_head", 240: "up_feet", 242: "down_feet",
  244: "sit_head", 246: "kneel_head", 248: "sit_feet", 250: "kneel_feet",
  155: "up_head", 156: "down_head", 157: "up_feet", 158: "down_feet",
};
const GROUND_SLOTS = [...Array.from({ length: 16 }, (_, i) => 236 + i), 155, 156, 157, 158];
const categoryOf = (slot: number) => slot >= 236 && slot % 2 === 1
  ? { category: CATEGORY[slot - 1], role: "reversal" } : { category: CATEGORY[slot], role: slot < 236 ? "special" : "move" };

function clip(file: number) {
  const def = combatCatalog.clip(file);
  const rel = def.path.replace(/^assets\/animations\//, "");
  const entry = byPath.get(rel);
  return { file, id: def.id, path: def.path, directory: entry?.directory ?? null, length: def.length, played: def.playedHalfFrames,
    endCode: def.endCode, endTurn: def.endTurn, timing: def.timingSource, placement: entry?.placement ?? null };
}

test("roster ground inventory", () => {
  const records = new Map<number, Record<string, unknown>>();
  const unavailable: string[] = [];
  for (const w of combatCatalog.wrestlers) for (const slot of GROUND_SLOTS) {
    const move = availableAttack(w.moveset, slot, combatCatalog);
    if (!move) { if (w.moveset.slots.has(slot)) unavailable.push(`${w.profile.id}:${slot}`); continue; }
    const prev = records.get(move.record.id);
    if (prev) {
      (prev.users as string[]).push(`${w.profile.id}:${slot}`);
      if (!(prev.slots as number[]).includes(slot)) (prev.slots as number[]).push(slot);
      continue;
    }
    const a = combatCatalog.clip(move.master.actorFile), b = combatCatalog.clip(move.master.receiverFile);
    const e = attackEnding(w.moveset, move, a.endCode, b.endCode, combatCatalog);
    const contSlot = w.moveset.slots.get(slot)?.continuationSlot ?? null;
    const cont = contSlot ? availableAttack(w.moveset, contSlot, combatCatalog) : null;
    records.set(move.record.id, {
      record: move.record.id, name: move.record.name, master: move.master.id, slot, slots: [slot], ...categoryOf(slot),
      reviewed: reviewedRecords.has(move.record.id), users: [`${w.profile.id}:${slot}`],
      ending: e.kind, submission: move.record.submission, partUsed: move.record.partUsed, partHit: move.record.partHit,
      actor: clip(move.master.actorFile), receiver: clip(move.master.receiverFile),
      continuation: cont ? { slot: contSlot, record: cont.record.id, name: cont.record.name, actor: clip(cont.master.actorFile), receiver: clip(cont.master.receiverFile) } : null,
    });
  }
  const list = [...records.values()].sort((x, y) => String(x.category).localeCompare(String(y.category)) || (x.slot as number) - (y.slot as number) || (x.record as number) - (y.record as number));
  for (const r of list) {
    const cats = new Set((r.slots as number[]).map(s => categoryOf(s).category + "/" + categoryOf(s).role));
    r.categories = [...cats];
  }
  // Scope check for end turns on continued moves (any slot, not only ground): part 1 or its continuation loop with a
  // non-zero end turn. The engine applies part 1's at completion and a loop's at every wrap.
  const turned = new Map<number, Record<string, unknown>>();
  for (const w of combatCatalog.wrestlers) for (const [slot, def] of w.moveset.slots) {
    if (!def?.continuationSlot) continue;
    const move = availableAttack(w.moveset, slot, combatCatalog), cont = availableAttack(w.moveset, def.continuationSlot, combatCatalog);
    if (!move || !cont || turned.has(move.record.id)) continue;
    const files = [move.master.actorFile, move.master.receiverFile, cont.master.actorFile, cont.master.receiverFile];
    const turns = files.map(f => combatCatalog.clip(f).endTurn);
    if (!turns.some(t => t !== 0)) continue;
    const ending = attackEnding(w.moveset, move, combatCatalog.clip(files[0]).endCode, combatCatalog.clip(files[1]).endCode, combatCatalog);
    turned.set(move.record.id, { slot, record: move.record.id, name: move.record.name, continuation: cont.record.id, continuationSlot: def.continuationSlot,
      user: w.profile.id, ending: ending.kind, endingDetail: JSON.parse(JSON.stringify(ending, (k, v) => (k === "continuation" ? v?.record?.id ?? v : v))),
      files, endTurns: turns, endCodes: files.map(f => combatCatalog.clip(f).endCode), timing: files.map(f => combatCatalog.clip(f).timingSource) });
  }
  // End-turn semantics check: every master clip with a sizeable end turn, with its end code, for end_turns.mjs.
  const turnedClips = new Map<number, Record<string, unknown>>();
  for (const m of combatCatalog.masters.values()) if (!m.noAnimation) for (const [role, file] of [["actor", m.actorFile], ["receiver", m.receiverFile]] as const) {
    if (turnedClips.has(file) || !combatCatalog.animationFiles.has(file) || !combatCatalog.timings.has(file)) continue;
    const c = combatCatalog.clip(file);
    if (Math.abs(c.endTurn) >= 20) turnedClips.set(file, { file, role, record: m.record, endTurn: c.endTurn, endCode: c.endCode, path: c.path });
  }
  const out = { generated_by: "docs/animations/ground-placement-review/scripts/roster.check.test.ts", wrestlers: combatCatalog.wrestlers.length,
    unavailable, records: list, turnedContinuations: [...turned.values()], turnedClips: [...turnedClips.values()] };
  fs.mkdirSync(path.resolve(scripts, "../roster"), { recursive: true });
  fs.writeFileSync(path.resolve(scripts, "../roster/roster_inventory.json"), JSON.stringify(out, null, 1) + "\n");
  expect(list.filter(r => r.reviewed).length).toBe(26);
});
