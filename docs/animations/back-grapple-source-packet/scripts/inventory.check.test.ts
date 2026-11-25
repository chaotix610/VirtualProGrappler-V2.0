// Package back-grapple: numeric inventory of the back-hold slots for the preview roster and the whole
// roster, from the real catalog and moveset pipeline. Writes ../inventory.json.
// Run with packet.vitest.config.mjs (see that file).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { grappleResourceAudit } from "@/data/combat/grappleResources";
import { availableAttack } from "@/game/combat/attackSelection";

const scripts = path.dirname(fileURLToPath(import.meta.url));
const catalogJson = JSON.parse(fs.readFileSync(path.resolve(scripts, "../../../../data/animations/animations.json"), "utf8"));
const byPath = new Map<string, { id: string; directory: string; placement?: { raw?: unknown; status: string; translation_m: number[]; yaw_degrees: number } }>(
  catalogJson.animations.map((a: { path: string }) => [a.path, a]),
);
const BACK_SLOTS = [73, 74, 75, 76, 77, 78, 79, 80, 81, 84, 85, 161, 162];

function clipInfo(file: number | null) {
  if (file === null) return null;
  const gap = clipGap(file);
  if (gap) return { file, gap };
  const def = combatCatalog.clip(file);
  const entry = byPath.get(def.path.replace(/^assets\/animations\//, ""));
  return {
    file, id: def.id, directory: entry?.directory ?? null, length: def.length, played: def.playedHalfFrames,
    endCode: def.endCode, endTurn: def.endTurn, timing: def.timingSource, reversalFrame: def.events?.reversalFrame ?? null,
    placement: entry?.placement ? { translation_m: entry.placement.translation_m, yaw: entry.placement.yaw_degrees, status: entry.placement.status, raw: entry.placement.raw ?? null } : null,
  };
}

test("back-grapple inventory", () => {
  const roster = combatCatalog.wrestlers;
  const preview = roster.slice(0, 4);
  const slotRow = (w: (typeof roster)[number], slot: number) => {
    const entry = w.moveset.slots.get(slot);
    if (!entry) return { slot, status: "empty" };
    const move = availableAttack(w.moveset, slot, combatCatalog);
    if (!move) return { slot, status: "no animation", master: entry.master };
    const r = move.record;
    return {
      slot, master: move.master.id, record: r.id, name: r.name, reversible: r.reversible, worksOnGiant: r.worksOnGiant,
      link: r.linkSlot, flags: `0x${r.flags.toString(16)}`, endsInPin: r.endsInPin, noReturnToStance: r.noReturnToStance,
      continuation: entry.continuationSlot, actor: clipInfo(move.master.actorFile), receiver: clipInfo(move.master.receiverFile),
    };
  };
  const previewRows = preview.map(w => ({ profile: w.profile.id, reversalStyle: w.profile.parameters[1], weightClass: w.profile.weightClass, slots: BACK_SLOTS.map(s => slotRow(w, s)) }));
  // Front-table moves (and their reversal variants) that link into the back chain.
  const audit = grappleResourceAudit(preview.map(w => w.moveset), combatCatalog);
  const links = audit.filter(r => r.ending === "link" && r.next !== null && r.next >= 73 && r.next <= 80).map(r => ({
    profile: preview[r.moveset].profile.id, slot: r.slot, role: r.role, record: r.record, link: r.next,
    name: availableAttack(preview[r.moveset].moveset, r.slot, combatCatalog)!.record.name,
    actor: clipInfo(r.actorFile), receiver: clipInfo(r.receiverFile),
  }));
  // Whole roster: which files fill the back slots, and whether they carry placement.
  const files = new Map<number, { slots: Set<number>; role: string; info: ReturnType<typeof clipInfo> }>();
  let linkRows = 0;
  for (const w of roster) {
    for (const slot of BACK_SLOTS) {
      const move = availableAttack(w.moveset, slot, combatCatalog);
      if (!move) continue;
      for (const [file, role] of [[move.master.actorFile, "actor"], [move.master.receiverFile, "receiver"]] as const) {
        const row = files.get(file) ?? { slots: new Set<number>(), role, info: clipInfo(file) };
        row.slots.add(slot); files.set(file, row);
      }
    }
    for (const [slot] of w.moveset.slots) {
      const move = availableAttack(w.moveset, slot, combatCatalog);
      if (move && move.record.linkSlot >= 73 && move.record.linkSlot <= 80) linkRows++;
    }
  }
  const rosterFiles = [...files].sort((a, b) => a[0] - b[0]).map(([file, v]) => ({ file, role: v.role, slots: [...v.slots].sort((a, b) => a - b), ...v.info }));
  const summary = (slots: number[], role: string) => {
    const rows = rosterFiles.filter(f => f.role === role && f.slots.some(s => slots.includes(s)));
    const placed = rows.filter(f => "placement" in f && f.placement);
    return { files: rows.length, placed: placed.length, rawConstants: [...new Set(placed.map(f => JSON.stringify((f as { placement: { raw: unknown } }).placement.raw)))], unplaced: rows.filter(f => !("placement" in f) || !f.placement).map(f => f.file) };
  };
  const out = {
    generated_by: "docs/animations/back-grapple-source-packet/scripts/inventory.check.test.ts",
    back_slots: BACK_SLOTS,
    preview: previewRows,
    links_into_back_chain_preview: links,
    roster: {
      profiles: roster.length,
      records_linking_to_73_80_in_movesets: linkRows,
      back_moves_73_81: { actor: summary([73, 74, 75, 76, 77, 78, 79, 80, 81], "actor"), receiver: summary([73, 74, 75, 76, 77, 78, 79, 80, 81], "receiver") },
      back_counters_84_85: { actor: summary([84, 85], "actor"), receiver: summary([84, 85], "receiver") },
      giant_161_162: { actor: summary([161, 162], "actor"), receiver: summary([161, 162], "receiver") },
    },
    roster_files: rosterFiles,
  };
  fs.writeFileSync(path.resolve(scripts, "../inventory.json"), JSON.stringify(out, null, 1) + "\n");
  expect(links.length).toBe(12);
});
