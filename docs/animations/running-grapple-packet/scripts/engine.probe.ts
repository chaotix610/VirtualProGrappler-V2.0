/**
 * Running-grapple packet engine probe (read-only: never edits src/, tests/ or data/).
 *
 * Runs the real StrikePreview, Match, Locomotion and catalog code at HEAD.
 *   ring     : the ring geometry the runtime uses (corners, posts, rope walls);
 *   runner   : what an A press does today while the attacker runs voluntarily at a standing target that faces him or
 *              faces away (the 104 / 105 candidates), and the runner's per-update speed;
 *   moves    : availableAttack(moveset, 104 / 105) for the 23 playable wrestlers, the master + 2 (-1A) and + 4 (-2A)
 *              records the catalog resolves, each file's identity / timing gap and the receiver's catalog placement;
 *   preload  : the Production Singles startup union (the 529-certificate input) against what 104/105 would add under
 *              each loading option, per wrestler and for the worst directed pair (build_outputs.py sizes the files).
 *
 * No prototype is installed; this file is evidence for docs/combat/RUNNING-GRAPPLE-SPEC.md.
 */
import { readFile, writeFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { animationFileIds, clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { ringGeometry } from "@/data/combat/movement";
import { SINGLES_INVENTORY, singlesRosterRecord } from "@/data/combat/singlesRoster";
import { loadStrikeClips, strikeClipFiles } from "@/data/combat/strikeClips";
import type { StrikeClipLibrary } from "@/data/combat/strikeClips";
import { availableAttack } from "@/game/combat/attackSelection";
import { distance } from "@/game/combat/geometry";
import type { Vec2 } from "@/game/combat/geometry";
import { BUTTON } from "@/game/combat/input/buttons";
import type { PadSnapshot } from "@/game/combat/input/inputWords";
import { Match } from "@/game/combat/Match";
import type { Wrestler } from "@/game/combat/Wrestler";
import { StrikePreview } from "@/ui/combat/strikePreview";

const repo = new URL("../../../../", import.meta.url);
const bytes = async (path: string) => {
  const b = await readFile(new URL(path, repo));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const roster = combatCatalog.wrestlers.slice(0, 2);
const round = (v: number, n = 1) => { const k = 10 ** n, x = Math.round(v * k) / k; return x === 0 ? 0 : x; };
const ATTEMPT = 11904;
let clips: StrikeClipLibrary, radii: readonly number[];

beforeAll(async () => {
  [clips, radii] = await Promise.all([loadStrikeClips(roster.map(w => w.moveset), combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: 0.01 }, bytes)]);
});

class Pad {
  buttons = 0;
  private last = 0;
  sample(): PadSnapshot {
    const pressed = this.buttons & ~this.last;
    this.last = this.buttons;
    return { down: this.buttons, pressed, stick: { x: 0, y: 0 } };
  }
}

interface Rig { preview: StrikePreview; match: Match; a: Wrestler; b: Wrestler; pads: [Pad, Pad] }

function rig(): Rig {
  const preview = new StrikePreview(clips, () => radii, file => combatCatalog.clip(file).placement!, clips.load);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads: [Pad, Pad] = [new Pad(), new Pad()];
  const [a, b] = [0, 1].map(i => match.addWrestler({ source: pads[i] as never, ...roster[i], state: 1, regions: preview.regions,
    body: { position: { x: 0, y: 90, z: i * 300 }, yaw: i * 180, speed: 2, movementStyle: 0 } }));
  preview.motion.initializeFocus(match);
  for (const w of [a, b]) { w.body!.previousPosition = { ...w.body!.position }; w.body!.previousYaw = w.body!.yaw; w.body!.commitPose(true); }
  return { preview, match, a, b, pads };
}

function place(w: Wrestler, at: Vec2, yaw: number): void {
  w.body!.yaw = yaw;
  w.body!.rebasePelvis(at);
  w.body!.previousPosition = { ...w.body!.position };
  w.body!.previousYaw = yaw;
  w.body!.commitPose(true);
}

const pairOf = (w: Wrestler) => w.engagement ? `${w.engagement.kind}:${w.engagement.actor.index}->${w.engagement.receiver.index}` : null;
const runs = (s: number[]) => s.filter((v, i) => i === 0 || v !== s[i - 1]);

describe("running grapple packet probe", () => {
  const out: Record<string, unknown> = {};

  it("records the ring geometry", () => {
    out.ring = {
      corners: ringGeometry.corners.map(c => [c.x, c.y, c.z]),
      posts: ringGeometry.ringside?.posts.map(p => [p.x, p.z]) ?? null,
      rope_walls: ringGeometry.walls.map(w => ({ a: [w.a.x, w.a.z], b: [w.b.x, w.b.z], side: w.side })),
      mat_height: ringGeometry.matHeight,
    };
    expect(ringGeometry.corners.length).toBe(4);
  });

  it("records what an A press does while running voluntarily at a standing target today", () => {
    const rows: unknown[] = [];
    for (const facing of ["toward the runner", "away from the runner"]) for (const press of [200, 150, 110, 90, 70]) {
      const r = rig();
      place(r.a, { x: 0, z: -300 }, 0);
      place(r.b, { x: 0, z: 300 }, facing === "toward the runner" ? 180 : 0);
      r.pads[0].buttons = BUTTON.C_DOWN;
      let pressedAt: number | null = null, firstPairAt: number | null = null, pair: string | null = null;
      const aStates: number[] = [], bStates: number[] = [], speeds: number[] = [];
      let prev = { ...r.a.body!.pelvis }, gapAtPress: number | null = null, minGap = Infinity, held = 0;
      for (let u = 0; u < 90; u++) {
        if (u === 1) r.pads[0].buttons = 0;
        const gap = distance(r.a.body!.pelvis, r.b.body!.pelvis);
        // hold A for three updates (A down this and the last update: the slot-map 104 rule) once inside `press`
        if (pressedAt === null && r.a.state === 3 && gap <= press) { pressedAt = u; gapAtPress = round(gap, 0); }
        held = pressedAt !== null && u - pressedAt < 3 ? BUTTON.A : 0;
        if (u >= 1) r.pads[0].buttons = held;
        r.match.update();
        aStates.push(r.a.state); bStates.push(r.b.state);
        const p = r.a.body!.pelvis;
        if (r.a.state === 3 && u > 2 && speeds.length < 12) speeds.push(round(Math.hypot(p.x - prev.x, p.z - prev.z), 2));
        prev = { ...p };
        minGap = Math.min(minGap, distance(r.a.body!.pelvis, r.b.body!.pelvis));
        if (firstPairAt === null && r.a.engagement) { firstPairAt = u; pair = pairOf(r.a); }
      }
      rows.push({ target: facing, press_within_cm: press, pressed_at_update: pressedAt, pelvis_gap_at_press_cm: gapAtPress,
        min_pelvis_gap_cm: round(minGap, 0), first_engagement: pair, first_engagement_at: firstPairAt,
        runner_bits_at_end: r.a.body!.run.bits, runner_states: runs(aStates), target_states: runs(bStates),
        run_speed_cm_per_update: speeds });
    }
    out.runner = rows;
  });

  it("resolves slots 104 / 105 for the playable roster", () => {
    const masters = combatCatalog.masters, records = combatCatalog.records;
    const file = (f: number | null | undefined) => f == null ? null : {
      file: f, identity: animationFileIds.get(f) ?? null, gap: clipGap(f),
      timing: (() => { const t = combatCatalog.timings.get(f); return t ? { length: t.length, endCode: t.endCode, endTurn: round(t.endTurn, 2), windowBegin: t.windowBegin, windowEnd: t.windowEnd, reversalFrame: t.reversalFrame } : null; })(),
      placement: (() => { try { const p = combatCatalog.clip(f).placement; return p ? { translation: p.translation, yaw: p.yaw, status: (p as { status?: string }).status ?? null } : null; } catch (e) { return `clip() throws: ${(e as Error).message}`; } })(),
    };
    const rows: unknown[] = [];
    for (const id of SINGLES_INVENTORY.map(e => e.id)) {
      const ms = singlesRosterRecord(id).moveset;
      for (const slot of [104, 105]) {
        const move = availableAttack(ms, slot, combatCatalog);
        if (!move) { rows.push({ wrestler: id, slot, move: null }); continue; }
        const plus = (k: number) => {
          const m = masters.get(move.master.id + k);
          if (!m) return null;
          const rec = records.get(m.record);
          return { master: m.id, record: m.record, key: rec?.key ?? null, name: rec?.name ?? null, worksOnGiant: rec?.worksOnGiant ?? null,
            reversible: rec?.reversible ?? null, actor: file(m.actorFile), receiver: file(m.receiverFile) };
        };
        rows.push({ wrestler: id, slot, master: move.master.id, record: move.record.id, key: move.record.key, name: move.record.name,
          worksOnGiant: move.record.worksOnGiant, reversible: move.record.reversible, linkSlot: move.record.linkSlot,
          start: file(move.master.actorFile), start_receiver_field: move.master.receiverFile, connect: plus(2), alternate: plus(4) });
      }
    }
    out.moves = { rows, attempt_11904: { identity: animationFileIds.get(ATTEMPT) ?? null, gap: clipGap(ATTEMPT), timing: combatCatalog.timings.has(ATTEMPT) } };
  });

  it("measures the startup-union impact of 104/105 loading options", () => {
    const ids = SINGLES_INVENTORY.map(e => e.id);
    const need = (id: string) => {
      const ms = singlesRosterRecord(id).moveset;
      const sets = { start: new Set<number>(), connect: new Set<number>(), alternate: new Set<number>() };
      for (const slot of [104, 105]) {
        const move = availableAttack(ms, slot, combatCatalog);
        if (!move) continue;
        sets.start.add(move.master.actorFile);
        for (const [k, set] of [[2, sets.connect], [4, sets.alternate]] as const) {
          const m = combatCatalog.masters.get(move.master.id + k);
          if (m) { set.add(m.actorFile); set.add(m.receiverFile); }
        }
      }
      return sets;
    };
    const startup = new Map<string, Set<number>>(), extra = new Map<string, ReturnType<typeof need>>();
    const union = new Set<number>();
    for (const id of ids) {
      const s = new Set(strikeClipFiles([singlesRosterRecord(id).moveset], combatCatalog));
      startup.set(id, s); extra.set(id, need(id));
      s.forEach(f => union.add(f));
    }
    const options: Record<string, (e: ReturnType<typeof need>) => number[]> = {
      "A on demand": () => [],
      "A' start files at startup": e => [...e.start],
      "B start + connect pair at startup": e => [...e.start, ...e.connect],
      "C start + connect + alternate at startup": e => [...e.start, ...e.connect, ...e.alternate],
    };
    const result: Record<string, unknown> = {};
    for (const [name, pick] of Object.entries(options)) {
      const all = new Set(union);
      for (const id of ids) pick(extra.get(id)!).forEach(f => all.add(f));
      const added = [...all].filter(f => !union.has(f)).sort((x, y) => x - y);
      let worst = { pair: "", base: 0, added: 0, files: [] as number[] };
      for (const x of ids) for (const y of ids) {
        const base = new Set([...startup.get(x)!, ...startup.get(y)!]);
        const add = new Set<number>();
        for (const id of [x, y]) pick(extra.get(id)!).forEach(f => { if (!base.has(f)) add.add(f); });
        if (add.size > worst.added) worst = { pair: `${x} vs ${y}`, base: base.size, added: add.size, files: [...add].sort((p, q) => p - q) };
      }
      result[name] = { distinct_startup: all.size, added_distinct: added.length, added_files: added,
        identity_gaps: added.filter(f => clipGap(f) === "identity"), timing_gaps: added.filter(f => clipGap(f) === "timing"), worst_directed_pair: worst };
    }
    const perWrestler: Record<string, unknown> = {};
    for (const id of ids) {
      const e = extra.get(id)!;
      perWrestler[id] = { start: [...e.start].sort((x, y) => x - y), connect: [...e.connect].sort((x, y) => x - y), alternate: [...e.alternate].sort((x, y) => x - y),
        startup: startup.get(id)!.size };
    }
    out.preload = { wrestlers: ids.length, directed_pairs: ids.length ** 2, distinct_startup_files: union.size, options: result, per_wrestler: perWrestler };
    expect(union.size).toBe(914);
  });

  it("writes the results", async () => { await writeFile(process.env.PROBE_OUT!, JSON.stringify(out, null, 1) + "\n"); });
});
