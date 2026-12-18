/**
 * Chained-counters / turnbuckle packet engine probe (read-only: never edits src/, tests/ or data/).
 *
 * Runs the real StrikePreview, Match, Locomotion, Grapples and Turnbuckle code at HEAD.
 *   ring        : the ring geometry the runtime uses (corners, posts, rope walls);
 *   runner      : what an A press does today against a voluntary and a whipped runner (91/92 candidates);
 *   perch       : where VPG puts a perched wrestler (climb kinds and adoptPerch), and what an A press does against a
 *                 climbing and a perched opponent (136/137 candidates);
 *   preload     : the Production Singles startup unions (the 529-certificate input) against the files 91/92 and
 *                 136/137 would need, per wrestler and per directed pair, and each file's clipGap.
 *
 * No prototype of the new pairs is installed; this file is evidence for docs/combat/CHAINED-COUNTERS-TB-SPEC.md.
 */
import { readFile, writeFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { ringGeometry } from "@/data/combat/movement";
import { SINGLES_INVENTORY, singlesRosterRecord } from "@/data/combat/singlesRoster";
import { loadStrikeClips, strikeClipFiles } from "@/data/combat/strikeClips";
import type { StrikeClipLibrary } from "@/data/combat/strikeClips";
import type { ResolvedMoveset } from "@/data/combat/types";
import { availableAttack } from "@/game/combat/attackSelection";
import { distance } from "@/game/combat/geometry";
import type { Vec2 } from "@/game/combat/geometry";
import { DIRECT_CHAIN_SLOTS } from "@/game/combat/grappleRules";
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
const CLIMB_FILES = [12084, 12085, 12086, 12087, 12092];
let clips: StrikeClipLibrary, radii: readonly number[];

beforeAll(async () => {
  [clips, radii] = await Promise.all([loadStrikeClips(roster.map(w => w.moveset), combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: 0.01 }, bytes)]);
  await clips.load(CLIMB_FILES);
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

function rig(style = 0, climberMoveset?: ResolvedMoveset): Rig {
  const preview = new StrikePreview(clips, () => radii, file => combatCatalog.clip(file).placement!, clips.load);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads: [Pad, Pad] = [new Pad(), new Pad()];
  const [a, b] = [0, 1].map(i => match.addWrestler({ source: pads[i] as never, ...roster[i],
    ...(i === 0 && climberMoveset ? { moveset: climberMoveset } : {}), state: 1, regions: preview.regions,
    body: { position: { x: 0, y: 90, z: i * 300 }, yaw: i * 180, speed: 2, movementStyle: i ? style : 0 } }));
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
const v3 = (p: { x: number; y: number; z: number }) => [round(p.x), round(p.y), round(p.z)];

describe("chained counters / turnbuckle packet probe", () => {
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

  it("records what an A press does against a running opponent today", () => {
    const rows: unknown[] = [];
    for (const whipped of [false, true]) for (const strong of whipped ? [false, true] : [false]) for (const press of [150, 120, 100, 85, 70]) {
      const r = rig();
      place(r.a, { x: 0, z: 0 }, 0);
      place(r.b, { x: 0, z: 420 }, 180);
      r.pads[1].buttons = BUTTON.C_DOWN;
      let pressedAt: number | null = null, firstPairAt: number | null = null, pair: string | null = null;
      const aStates: number[] = [], bStates: number[] = [], ahead: number[] = [];
      for (let u = 0; u < 90; u++) {
        if (u === 1) r.pads[1].buttons = 0;
        if (u === 2 && whipped && r.b.state === 3) r.preview.motion.prepareWhippedRun(r.b, r.a, r.match, null, strong);
        const gap = distance(r.a.body!.pelvis, r.b.body!.pelvis);
        r.pads[0].buttons = pressedAt === null && r.b.state === 3 && gap <= press ? BUTTON.A : 0;
        if (r.pads[0].buttons) pressedAt = u;
        r.match.update();
        aStates.push(r.a.state); bStates.push(r.b.state);
        // the runner's pelvis ahead of the attacker's (attacker faces +Z), for the 20 updates after the press
        if (pressedAt !== null && u - pressedAt < 20) ahead.push(round(r.b.body!.pelvis.z - r.a.body!.pelvis.z, 0));
        if (firstPairAt === null && r.a.engagement) { firstPairAt = u; pair = pairOf(r.a); }
      }
      const runs = (s: number[]) => s.filter((v, i) => i === 0 || v !== s[i - 1]);
      rows.push({ runner: whipped ? (strong ? "whipped, strong (+0x86 & 0x40)" : "whipped") : "voluntary", press_within_cm: press,
        pressed_at_update: pressedAt, runner_ahead_cm_after_press: ahead, runner_bits_at_end: r.b.body!.run.bits, first_engagement: pair, first_engagement_at: firstPairAt,
        attacker_states: runs(aStates), runner_states: runs(bStates) });
    }
    out.runner = rows;
  });

  it("records the perch pose and what an A press does against a climbing or perched opponent", () => {
    const climbs: unknown[] = [], grabs: unknown[] = [];
    // The climber uses steve-austin's moveset: slot 256 (standing target) faces in, slot 261 (lying target, Back Elbow
    // Drop, record flag 8) faces out, so both perch kinds appear (Turnbuckle.climb: facesIn = !(flags & 8)).
    const austin = singlesRosterRecord("steve-austin").moveset;
    for (const corner of [0, 2]) for (const style of [0, 1]) for (const lying of [false, true]) {
      const r = rig(style, austin);
      const climber = r.a, other = r.b;
      climber.body!.movementStyle = style;
      place(other, { x: 0, z: 0 }, 0);
      if (lying) { other.setEndPosture(46); r.match.setState(other, 49); r.preview.timers.extendGetUp(other, 900); }
      const ok = r.preview.turnbuckle.climb(climber, r.match, corner);
      const start = { position: v3(climber.body!.position), yaw: round(climber.body!.yaw), file: climber.body!.animation?.clip.file ?? null };
      let perch: unknown = null;
      for (let u = 0; u < 120 && ok; u++) {
        r.match.update();
        if (climber.state === 10 && climber.step === 3 && perch === null) {
          const b = climber.body!;
          perch = { after_updates: u + 1, position: v3(b.position), yaw: round(b.yaw), pelvis: v3(b.pelvis), head: v3(b.joints[4]),
            feet: [v3(b.joints[7]), v3(b.joints[14])], loc_bits: b.loc.bits, clip: b.animation?.clip.file ?? null };
          break;
        }
      }
      climbs.push({ corner, movement_style: style, target: lying ? "lying (slot 261)" : "standing (slot 256)", ok, start, perch });
    }
    const adopt = rig();
    place(adopt.b, { x: 0, z: 0 }, 0);
    adopt.preview.turnbuckle.adoptPerch(adopt.a, adopt.match, 0, { x: 230 - 40, z: 230 - 40 });
    const ab = adopt.a.body!;
    climbs.push({ corner: 0, adopt_perch: true, endpoint: [190, 190], position: v3(ab.position), yaw: round(ab.yaw), pelvis: v3(ab.pelvis), state: adopt.a.state, step: adopt.a.step });

    for (const phase of ["climbing", "perched"]) for (const ahead of [60, 80, 100]) {
      const r = rig();
      place(r.a, { x: 0, z: 0 }, 0);
      r.preview.turnbuckle.climb(r.b, r.match, 0);
      let u = 0;
      if (phase === "perched") for (; u < 120 && !(r.b.state === 10 && r.b.step === 3); u++) r.match.update();
      else for (; u < 3; u++) r.match.update();
      const target = r.b.body!.pelvis, dir = Math.hypot(target.x, target.z);
      // the attacker stands `ahead` cm in from the climber's pelvis, on the line to the ring centre, facing the corner
      place(r.a, { x: target.x - target.x / dir * ahead, z: target.z - target.z / dir * ahead }, 45);
      const states: number[] = [], climber: number[] = [];
      let pair: string | null = null;
      for (let k = 0; k < 40; k++) {
        r.pads[0].buttons = k === 0 ? BUTTON.A : 0;
        r.match.update();
        states.push(r.a.state); climber.push(r.b.state * 10 + r.b.step);
        pair ??= pairOf(r.a);
      }
      const runs = (s: number[]) => s.filter((v, i) => i === 0 || v !== s[i - 1]);
      grabs.push({ phase, attacker_in_from_climber_pelvis_cm: ahead, climber_state_step_at_press: runs(climber)[0],
        engagement: pair, attacker_states: runs(states), climber_state_steps: runs(climber) });
    }
    out.perch = { climbs, grabs };
  });

  it("measures the startup-union impact of 91/92 and 136/137 preloads", () => {
    const ids = SINGLES_INVENTORY.map(e => e.id);
    const files = (ms: ResolvedMoveset) => {
      const extra = { whip: new Set<number>(), turnbuckle: new Set<number>(), links: new Set<number>() };
      const addPair = (slot: number, set: Set<number>) => {
        const move = availableAttack(ms, slot, combatCatalog);
        if (!move) return null;
        set.add(move.master.actorFile); set.add(move.master.receiverFile);
        if (move.record.flags & 0x600 || move.record.endsInPin) {
          const cont = ms.slots.get(slot)?.continuationSlot;
          const c = cont ? availableAttack(ms, cont, combatCatalog) : null;
          if (c) { set.add(c.master.actorFile); set.add(c.master.receiverFile); }
        }
        return move;
      };
      for (const s of [86, 88, 90, 92, 94]) {
        const c = availableAttack(ms, s, combatCatalog);
        if (c) extra.whip.add(c.master.actorFile);
        const t = addPair(s + 1, extra.whip);
        if (t && DIRECT_CHAIN_SLOTS.has(t.record.linkSlot)) addPair(t.record.linkSlot, extra.links);
      }
      for (const s of [141, 142]) addPair(s, extra.turnbuckle);
      return extra;
    };
    const per: Record<string, unknown> = {};
    const startup = new Map<string, Set<number>>(), extras = new Map<string, ReturnType<typeof files>>();
    const union = new Set<number>(), unionAll = new Set<number>(), gaps = new Map<number, string>();
    for (const id of ids) {
      const ms = singlesRosterRecord(id).moveset;
      const s = new Set(strikeClipFiles([ms], combatCatalog)), e = files(ms);
      startup.set(id, s); extras.set(id, e);
      s.forEach(f => { union.add(f); unionAll.add(f); });
      const missing = (set: Set<number>) => [...set].filter(f => !s.has(f)).sort((x, y) => x - y);
      for (const set of [e.whip, e.turnbuckle, e.links]) for (const f of set) { unionAll.add(f); gaps.set(f, clipGap(f) ?? "none"); }
      const all = new Set([...e.whip, ...e.turnbuckle, ...e.links]);
      per[id] = { startup: s.size, added_total: missing(all).length, whip_missing: missing(e.whip).length, links_missing: missing(e.links).length,
        turnbuckle_missing: missing(e.turnbuckle).length, whip_files: [...e.whip].sort((x, y) => x - y),
        link_files: [...e.links].sort((x, y) => x - y), turnbuckle_files: [...e.turnbuckle].sort((x, y) => x - y) };
    }
    let worst = { pair: "", base: 0, added: 0 }, pairs = 0;
    for (const x of ids) for (const y of ids) {
      pairs++;
      const base = new Set([...startup.get(x)!, ...startup.get(y)!]);
      const all = new Set(base);
      for (const id of [x, y]) for (const set of Object.values(extras.get(id)!)) set.forEach(f => all.add(f));
      if (all.size - base.size > worst.added) worst = { pair: `${x} vs ${y}`, base: base.size, added: all.size - base.size };
    }
    const byGap: Record<string, number[]> = {};
    for (const [f, g] of [...gaps].sort((p, q) => p[0] - q[0])) (byGap[g] ??= []).push(f);
    out.preload = { wrestlers: ids.length, directed_pairs: pairs, distinct_startup_files: union.size,
      distinct_with_91_92_136_137: unionAll.size, added_distinct: unionAll.size - union.size, worst_pair: worst,
      clip_gap_of_added_files: byGap, per_wrestler: per };
    expect(union.size).toBe(811);
  });

  it("writes the results", async () => { await writeFile(process.env.PROBE_OUT!, JSON.stringify(out, null, 1) + "\n"); });
});
