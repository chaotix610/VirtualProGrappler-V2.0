/**
 * Missing 1v1 dives packet engine probe (read-only: imports src/ and data/, never edits them; writes only $PROBE_OUT).
 *
 * Records, from the real HEAD data adapters:
 *   - every in-scope record (slots 265-269, 272-275, 278) as the runtime types it: flags, diveReach, diveAimJoint,
 *     endsInPin, strikePoints and diveStrikePoints, Spirit values;
 *   - every in-scope file (both files of each record, the 268 fallback engine files 12103/12104, the dive reactions):
 *     clipGap, and when it resolves clipDefinition (length, end code, end turn, location code, timing source, window,
 *     timing bytes t11/t12) and the catalog placement it carries;
 *   - the playable Singles roster's fills of each slot (availableAttack on the resolved moveset);
 *   - the Singles startup preload union (strikeClipFiles per owner, as CT-D9 / WP-D9 count it) and which in-scope files
 *     are already in it;
 *   - the ring geometry (rope walls, apron track, posts) and the run / apron walk speeds the triggers use.
 */
import { writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { clipDefinition, clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { DIVE_OUTCOMES } from "@/data/combat/diveOutcomes";
import { movementData, ringGeometry } from "@/data/combat/movement";
import { SINGLES_INVENTORY } from "@/data/combat/singlesRoster";
import { strikeClipFiles } from "@/data/combat/strikeClips";
import { animationTimings } from "@/data/combat/timing";
import { availableAttack } from "@/game/combat/attackSelection";
import { diveStrikePoints } from "@/game/combat/strikeGeometry";

const SLOTS = [265, 266, 267, 268, 269, 272, 273, 274, 275, 278] as const;
const RECORDS = [...Array.from({ length: 18 }, (_, i) => 1639 + i), ...Array.from({ length: 14 }, (_, i) => 1665 + i)]
  .filter(r => r !== 1673);                       // 1673 belongs to slot 281 (doomsday device, tag only)
const EXTRA_FILES = [12103, 12104, 12105, 12106, 12107, 12108, 12626, 12627];

const singles = SINGLES_INVENTORY.map(entry => ({ id: entry.id, moveset: entry.movesetDonor ?? entry.id }));
const wrestler = (id: string) => combatCatalog.wrestlers.find(w => w.profile.id === id)!;

function fileRow(file: number) {
  const gap = clipGap(file);
  if (gap) return { file, gap };
  const d = clipDefinition(file), t = animationTimings.get(file);
  return {
    file, gap: null, id: d.id, length: d.length, endCode: d.endCode, endTurn: Math.round(d.endTurn * 10) / 10,
    locationCode: d.locationCode, timingSource: d.timingSource, playedHalfFrames: d.playedHalfFrames,
    window: t ? [t.windowBegin, t.windowEnd] : null, t11: t ? t.rawBytes[11] : null, t12: t ? t.rawBytes[12] : null,
    placement: d.placement, actorPath: d.actorPath,
  };
}

describe("missing 1v1 dives probe", () => {
  it("records the in-scope records, files, roster fills and preload", async () => {
    const records = RECORDS.map(id => {
      const r = combatCatalog.records.get(id)!;
      const masters = [...combatCatalog.masters.values()].filter(m => m.record === id).map(m => m.id);
      return {
        id, name: r.name, masters, actorFile: r.actorFile, receiverFile: r.receiverFile, flags: r.flags,
        diveReach: r.diveReach, diveAimJoint: r.diveAimJoint, endsInPin: r.endsInPin, strikePoints: r.strikePoints,
        diveStrikePoints: diveStrikePoints(r.strikePoints[0]), diveMissSpirit: r.diveMissSpirit,
        ownSpiritGain: r.ownSpiritGain, theirSpiritChange: r.theirSpiritChange, baseDamage: r.baseDamage,
        reactionClass: r.reactionClass, specialReactionIndex: r.specialReactionIndex, linkSlot: r.linkSlot,
        noReturnToStance: r.noReturnToStance, ropeBreakApplies: r.ropeBreakApplies, worksOnGiant: r.worksOnGiant,
        diveOutcomeRow: r.actorFile !== null && DIVE_OUTCOMES.has(r.actorFile),
      };
    });
    const files = [...new Set([...records.flatMap(r => [r.actorFile!, r.receiverFile!]), ...EXTRA_FILES])].sort((a, b) => a - b);
    const fills: Record<string, Record<string, { master: number; record: number; actor: number; receiver: number } | null>> = {};
    for (const { id, moveset } of singles) {
      const ms = wrestler(moveset).moveset;
      fills[id] = Object.fromEntries(SLOTS.map(slot => {
        const move = availableAttack(ms, slot, combatCatalog);
        return [slot, move ? { master: move.master.id, record: move.record.id, actor: move.master.actorFile, receiver: move.master.receiverFile } : null];
      }));
    }
    const union = new Set<number>(), perWrestler: Record<string, number> = {};
    for (const { id, moveset } of singles) {
      const startup = strikeClipFiles([wrestler(moveset).moveset], combatCatalog);
      perWrestler[id] = startup.length;
      startup.forEach(f => union.add(f));
    }
    const params = Object.fromEntries(singles.map(({ id, moveset }) => [id, wrestler(moveset).profile.parameters?.[20] ?? null]));
    expect(records.length).toBe(31);
    await writeFile(process.env.PROBE_OUT!, JSON.stringify({
      slots: SLOTS, records, files: files.map(fileRow), fills, dive_reach_factor_index: params,
      preload: { distinct_startup_files: union.size, per_wrestler: perWrestler,
        in_scope_already_in_startup: files.filter(f => union.has(f)) },
      ring: {
        mat: ringGeometry.matHeight, corners: ringGeometry.corners.map(c => [c.x, c.y, c.z]),
        rope_walls: ringGeometry.walls.filter(w => w.collision === "ropes").map(w => ({ side: w.side, a: [w.a.x, w.a.z], b: [w.b.x, w.b.z], yMin: w.yMin, yMax: w.yMax })),
        apron: ringGeometry.ringside!.apron, posts: ringGeometry.ringside!.posts.map(p => [p.x, p.z, p.collision]),
      },
      movement: { run: movementData.run, apronWalk: movementData.apronWalk, reboundIn: movementData.reboundIn,
        reboundOut: movementData.reboundOut, ropeStartTurn: movementData.ropeStartTurn },
    }, null, 1));
  });
});
