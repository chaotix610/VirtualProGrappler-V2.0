// Package G (mat): numeric inventory of the ground-grapple slots, the moves that end in a plain pin and the
// holds that can crawl or break at the ropes, for the preview roster and the whole roster, from the real
// catalog and moveset pipeline. Writes ../inventory.json.
// Run with packet.vitest.config.mjs (see that file).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { availableAttack } from "@/game/combat/attackSelection";
import { attackEnding } from "@/game/combat/moveEndings";

const scripts = path.dirname(fileURLToPath(import.meta.url));
const catalogJson = JSON.parse(fs.readFileSync(path.resolve(scripts, "../../../../data/animations/animations.json"), "utf8"));
const byPath = new Map<string, { id: string; directory: string; placement?: { raw?: unknown; status: string; translation_m: number[]; yaw_degrees: number } }>(
  catalogJson.animations.map((a: { path: string }) => [a.path, a]),
);
const GROUND_SLOTS = [236, 237, 238, 239, 240, 241, 242, 243, 244, 245, 246, 247, 248, 249, 250, 251, 155, 156, 157, 158];

function clipInfo(file: number | null) {
  if (file === null) return null;
  const gap = clipGap(file);
  if (gap) return { file, gap };
  const def = combatCatalog.clip(file);
  const entry = byPath.get(def.path.replace(/^assets\/animations\//, ""));
  return {
    file, id: def.id, directory: entry?.directory ?? null, length: def.length, played: def.playedHalfFrames,
    endCode: def.endCode, endTurn: def.endTurn, timing: def.timingSource,
    placement: entry?.placement ? { translation_m: entry.placement.translation_m, yaw: entry.placement.yaw_degrees, status: entry.placement.status, raw: entry.placement.raw ?? null } : null,
  };
}

test("mat inventory", () => {
  const roster = combatCatalog.wrestlers;
  const preview = roster.slice(0, 4);
  const slotRow = (w: (typeof roster)[number], slot: number) => {
    const entry = w.moveset.slots.get(slot);
    if (!entry) return { slot, status: "empty" };
    const move = availableAttack(w.moveset, slot, combatCatalog);
    if (!move) return { slot, status: "no animation", master: entry.master };
    const r = move.record;
    let ending: string;
    try {
      const a = combatCatalog.clip(move.master.actorFile), b = combatCatalog.clip(move.master.receiverFile);
      const e = attackEnding(w.moveset, move, a.endCode, b.endCode, combatCatalog);
      ending = e.kind === "release" ? `release ${e.actorState}/${e.receiverState}` : e.kind === "pin" ? `pin${e.continuation ? " +" + e.continuation.slot : " (plain)"}` : e.kind === "hold" ? `hold ${e.actorState} +${e.continuation.slot}` : e.kind;
    } catch (error) { ending = `error: ${(error as Error).message}`; }
    return {
      slot, master: move.master.id, record: r.id, name: r.name, flags: `0x${r.flags.toString(16)}`, endsInPin: r.endsInPin,
      submission: r.submission, noCrawl: r.noCrawlToTheRopes, continuation: entry.continuationSlot, ending,
      actor: clipInfo(move.master.actorFile), receiver: clipInfo(move.master.receiverFile),
    };
  };
  const previewRows = preview.map(w => ({ profile: w.profile.id, slots: GROUND_SLOTS.map(s => slotRow(w, s)) }));

  // Whole roster: ground-slot files and their placement constants; plain-pin and hold endings.
  const groundFiles = new Map<number, { slots: Set<number>; role: string; info: ReturnType<typeof clipInfo> }>();
  const plainPins = new Map<number, { record: number; name: string; slots: Set<number>; profiles: number; actor: number; receiver: number }>();
  const holds = { records: new Set<number>(), noCrawl: new Set<number>(), submission: new Set<number>() };
  for (const w of roster) {
    for (const slot of GROUND_SLOTS) {
      const move = availableAttack(w.moveset, slot, combatCatalog);
      if (!move) continue;
      for (const [file, role] of [[move.master.actorFile, "actor"], [move.master.receiverFile, "receiver"]] as const) {
        const row = groundFiles.get(file) ?? { slots: new Set<number>(), role, info: clipInfo(file) };
        row.slots.add(slot); groundFiles.set(file, row);
      }
    }
    for (const [slot] of w.moveset.slots) {
      const move = availableAttack(w.moveset, slot, combatCatalog);
      if (!move) continue;
      const r = move.record;
      if (r.flags & 0x400) {
        holds.records.add(r.id);
        if (r.noCrawlToTheRopes) holds.noCrawl.add(r.id);
        if (r.submission) holds.submission.add(r.id);
        continue;
      }
      if (!(r.endsInPin || r.flags & 0x200)) continue;
      const cont = w.moveset.slots.get(slot)?.continuationSlot ?? null;
      if (cont !== null && w.moveset.slots.get(cont) !== null) continue;
      const row = plainPins.get(r.id) ?? { record: r.id, name: r.name, slots: new Set<number>(), profiles: 0, actor: move.master.actorFile, receiver: move.master.receiverFile };
      row.slots.add(slot); row.profiles++; plainPins.set(r.id, row);
    }
  }
  const groundRoster = [...groundFiles].sort((a, b) => a[0] - b[0]).map(([file, v]) => ({ file, role: v.role, slots: [...v.slots].sort((a, b) => a - b), ...v.info }));
  const summary = (role: string) => {
    const rows = groundRoster.filter(f => f.role === role);
    const placed = rows.filter(f => "placement" in f && f.placement);
    return { files: rows.length, placed: placed.length, rawConstants: [...new Set(placed.map(f => JSON.stringify((f as { placement: { raw: unknown } }).placement.raw)))], unplaced: rows.filter(f => !("placement" in f) || !f.placement).map(f => f.file) };
  };
  const plain = [...plainPins.values()].sort((a, b) => a.record - b.record).map(p => ({
    ...p, slots: [...p.slots].sort((a, b) => a - b), actorInfo: clipInfo(p.actor), receiverInfo: clipInfo(p.receiver),
  }));
  const out = {
    generated_by: "docs/animations/mat-source-packet/scripts/inventory.check.test.ts",
    ground_slots: GROUND_SLOTS,
    preview: previewRows,
    roster: {
      profiles: roster.length,
      ground_moves: { actor: summary("actor"), receiver: summary("receiver") },
      plain_pin_records: plain.length,
      hold_records: holds.records.size,
      hold_records_no_crawl: holds.noCrawl.size,
      hold_records_submission: holds.submission.size,
    },
    plain_pins: plain,
    ground_files: groundRoster,
  };
  fs.writeFileSync(path.resolve(scripts, "../inventory.json"), JSON.stringify(out, null, 1) + "\n");
  expect(previewRows).toHaveLength(4);
});
