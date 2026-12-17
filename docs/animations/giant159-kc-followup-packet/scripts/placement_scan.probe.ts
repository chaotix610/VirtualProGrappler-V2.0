/**
 * Read-only probe: every non-ground paired-move assignment of the 23 playable Production Singles wrestlers, with the
 * runtime's own identity, timing, placement and ending dispatch.
 *
 * For each playable wrestler (src/data/combat/singlesRoster.ts, AKI Man borrows Austin's moveset) and each slot
 * 1–291 except the ground grapples 155–158 and 236–251, the probe resolves `availableAttack`, the actor/receiver
 * files (solo strikes and taunts play only the actor file), `clipGap`, the receiver's catalog placement (status and
 * whether it still carries `raw`), and `attackEnding`. It then follows every link, counter link and hold/pin
 * continuation the ending reaches (MOVE-SYSTEM §6.4), including continuation slots 288+. Reachability is decided
 * later from the slot family (build_outputs.py); this file only reports facts. Writes $PROBE_OUT only.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import animationCatalog from "#data/animations/animations.json";
import { animationFileIds, clipDefinition, clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { SINGLES_INVENTORY, singlesRosterRecord } from "@/data/combat/singlesRoster";
import { soloStrikeSlots, tauntSlots, evasionSlots } from "@/data/combat/strikeClips";
import { slotDefinitions } from "@/data/combat/slots";
import { availableAttack } from "@/game/combat/attackSelection";
import { reversalVariantOffset } from "@/game/combat/reversalRules";
import { attackEnding, ContinuationResolutionError } from "@/game/combat/moveEndings";

const OUT = process.env.PROBE_OUT ?? join(tmpdir(), "vpg-giant159-kc-probe", "placement_scan.json");
const GROUND = new Set([155, 156, 157, 158, ...Array.from({ length: 16 }, (_, i) => 236 + i)]);
// Slots the runtime plays with the actor file only: strikeClipFiles (solo strikes, taunts, evasion, 207, 219) and the
// turnbuckle/apron dives of turnbuckle.ts (FLYING_SLOTS 256/257/261–264, 271), plus the other dive, entrance and taunt
// slots that have no paired state.
const SOLO = new Set([...soloStrikeSlots, ...tauntSlots, ...evasionSlots, 207, 219, 224, 225, 226, 233, 234,
  256, 257, 261, 262, 263, 264, 265, 267, 268, 269, 270, 271, 272, 273, 274, 275, 278]);
// REVERSALS §4.2 / grappleResources.ts: tables whose reversible base swaps into a derived variant (+1..+4).
const SWAP_BASES = new Set([5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 108, 113, 118, 123, 130, 132, 134, 136, 159]);
const byId = new Map(animationCatalog.animations.map(clip => [clip.id, clip as { placement?: Record<string, unknown> }]));

function placementOf(file: number) {
  const id = animationFileIds.get(file);
  const p = id ? byId.get(id)?.placement : undefined;
  if (!p) return null;
  return { status: p.status, translation_m: p.translation_m, yaw_degrees: p.yaw_degrees, raw: "raw" in p };
}

it("inventories the playable paired-move placements", () => {
  const wrestlers: unknown[] = [];
  for (const entry of SINGLES_INVENTORY) {
    const record = singlesRosterRecord(entry.id);
    const moveset = record.moveset;
    const rows: unknown[] = [];
    const queue: [number, string, number | null][] = [];
    for (let slot = 1; slot <= 291; slot++) if (!GROUND.has(slot)) queue.push([slot, "slot", null]);
    const seen = new Set<number>();
    const edges: [number, number, string][] = [];
    for (let item = queue.shift(); item; item = queue.shift()) {
      const [slot, via, from] = item;
      if (seen.has(slot)) continue;
      seen.add(slot);
      const assigned = moveset.slots.get(slot);
      if (!assigned) continue;
      const move = availableAttack(moveset, slot, combatCatalog);
      if (!move) { rows.push({ slot, via, from, master: assigned.master, record: assigned.record, noAnimation: true }); continue; }
      const solo = SOLO.has(slot);
      const actorFile = move.master.actorFile, receiverFile = solo ? null : move.master.receiverFile;
      const actorGap = clipGap(actorFile), receiverGap = receiverFile === null ? null : clipGap(receiverFile);
      let ending: Record<string, unknown> | null = null, endingError: string | null = null;
      // A hold/pin continuation loops inside its hold and has no move ending of its own (grappleResources.ts).
      if (!solo && !actorGap && !receiverGap && via !== "hold" && via !== "pin") {
        try {
          const end = attackEnding(moveset, move, clipDefinition(actorFile).endCode, clipDefinition(receiverFile!).endCode, combatCatalog);
          const next = end.kind === "hold" || end.kind === "pin" ? end.continuation?.slot ?? null : "slot" in end ? end.slot : null;
          ending = { kind: end.kind, next };
          if (next !== null) edges.push([slot, next, end.kind]);
          if (next !== null && !GROUND.has(next)) queue.push([next, end.kind, slot]);
        } catch (error) {
          if (!(error instanceof ContinuationResolutionError)) throw error;
          endingError = error.message;
        }
      }
      rows.push({
        slot, via, from, master: move.master.id, record: move.record.id, name: move.record.name,
        actorFile, receiverFile, solo, actorGap, receiverGap,
        receiverPlacement: receiverFile === null || receiverGap === "identity" ? null : placementOf(receiverFile),
        continuationSlot: assigned.continuationSlot, worksOnGiant: move.record.worksOnGiant, reversible: move.record.reversible,
        linkSlot: move.record.linkSlot, flags: move.record.flags, ending, endingError,
        variantsByStyle: SWAP_BASES.has(slot) && move.record.reversible
          ? [0, 1, 2, 3, 4, 5].map(style => slot + 1 + reversalVariantOffset(slot, move.record.id, style, combatCatalog.reversalVariants))
          : null,
        derivedFrom: slotDefinitions.get(slot)?.fill === "derived" ? slotDefinitions.get(slot)?.base ?? null : null,
      });
    }
    wrestlers.push({ id: entry.id, movesetSource: record.movesetSource, weightClass: record.weightClass,
      reversalStyle: record.profile.parameters[1] ?? 0, rows, edges });
  }
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ note: "Playable paired-move inventory (read-only probe).", wrestlers }, null, 1));
  expect(wrestlers).toHaveLength(23);
});
