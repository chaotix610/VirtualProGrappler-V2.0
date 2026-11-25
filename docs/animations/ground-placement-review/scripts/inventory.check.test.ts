// Package G part 2 (ground placement review): the preview roster's ground records (slots 236–251, 155–158)
// with their continuation pairs (hold loops and pin continuations), from the real catalog and moveset
// pipeline. Writes ../inventory.json.
//   npx vitest run --config docs/animations/ground-placement-review/scripts/review.vitest.config.mjs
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
const GROUND_SLOTS = [236, 237, 238, 239, 240, 241, 242, 243, 244, 245, 246, 247, 248, 249, 250, 251, 155, 156, 157, 158];

function clip(file: number) {
  const def = combatCatalog.clip(file);
  const rel = def.path.replace(/^assets\/animations\//, "");
  const entry = byPath.get(rel);
  return { file, id: def.id, path: def.path, directory: entry?.directory ?? null, length: def.length, played: def.playedHalfFrames,
    endCode: def.endCode, endTurn: def.endTurn, locationCode: def.locationCode ?? null, timing: def.timingSource, placement: entry?.placement ?? null };
}

test("ground placement inventory", () => {
  const preview = combatCatalog.wrestlers.slice(0, 4);
  const records = new Map<number, Record<string, unknown>>();
  for (const w of preview) for (const slot of GROUND_SLOTS) {
    const move = availableAttack(w.moveset, slot, combatCatalog);
    if (!move) continue;
    const prev = records.get(move.record.id);
    if (prev) { (prev.users as string[]).push(`${w.profile.id}:${slot}`); continue; }
    const a = combatCatalog.clip(move.master.actorFile), b = combatCatalog.clip(move.master.receiverFile);
    const e = attackEnding(w.moveset, move, a.endCode, b.endCode, combatCatalog);
    const contSlot = w.moveset.slots.get(slot)?.continuationSlot ?? null;
    const cont = contSlot ? availableAttack(w.moveset, contSlot, combatCatalog) : null;
    records.set(move.record.id, {
      slot, record: move.record.id, name: move.record.name, master: move.master.id, users: [`${w.profile.id}:${slot}`],
      ending: e.kind, submission: move.record.submission, noCrawl: move.record.noCrawlToTheRopes,
      actor: clip(move.master.actorFile), receiver: clip(move.master.receiverFile),
      continuation: cont ? { slot: contSlot, record: cont.record.id, name: cont.record.name, actor: clip(cont.master.actorFile), receiver: clip(cont.master.receiverFile) } : null,
    });
  }
  // Other preview moves that continue into a hold or pin (front and back lock-up slots), for the continuation handoff check.
  const others = new Map<number, Record<string, unknown>>();
  for (const w of preview) for (const [slot] of w.moveset.slots) {
    if (GROUND_SLOTS.includes(slot)) continue;
    const move = availableAttack(w.moveset, slot, combatCatalog);
    const contSlot = w.moveset.slots.get(slot)?.continuationSlot ?? null;
    const cont = move && contSlot ? availableAttack(w.moveset, contSlot, combatCatalog) : null;
    if (!move || !cont || others.has(move.record.id) || records.has(move.record.id)) continue;
    others.set(move.record.id, { slot, record: move.record.id, name: move.record.name, user: `${w.profile.id}:${slot}`,
      actor: clip(move.master.actorFile), receiver: clip(move.master.receiverFile),
      continuation: { slot: contSlot, record: cont.record.id, name: cont.record.name, actor: clip(cont.master.actorFile), receiver: clip(cont.master.receiverFile) } });
  }
  const out = { generated_by: "docs/animations/ground-placement-review/scripts/inventory.check.test.ts", records: [...records.values()], otherContinuations: [...others.values()] };
  fs.writeFileSync(path.resolve(scripts, "../inventory.json"), JSON.stringify(out, null, 1) + "\n");
  expect(records.size).toBe(26);
});
