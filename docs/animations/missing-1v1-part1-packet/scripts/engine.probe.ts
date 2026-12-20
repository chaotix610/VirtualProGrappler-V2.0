/**
 * Missing 1v1 moves (part 1) packet engine probe (read-only: never edits src/, tests/, data/ or assets/).
 *
 * Runs the real StrikePreview, Match, Recovery, Strikes and Turnbuckle code at HEAD with real clips and the two
 * canonical models' normalized hit radii (numericHitRadii at COMBAT_MODEL_ROOT_SCALE). Probe-local stand-ins for the
 * proposals, none of which touches a file:
 *   - slot 217: the actor is put lying face up (end code 20) and entered into 79 (the real get-up sequence 12153 ->
 *     12157); at the chosen get-up update the probe calls the existing `strikes.start(actor, match, 37, 217)` (state 37
 *     "recovering attack" is already registered at HEAD; only its trigger is missing);
 *   - slot 218: the actor stands on the apron (location code 3, apron track radial 265 cm, facing the ring) and the
 *     probe calls `strikes.start(actor, match, 32, 218)`: state 32 is HEAD's apron-strike leaf, which in the source
 *     shares its handler (0x80123058) with state 31, the slot-218 state; slot 219 runs the same way as the control;
 *   - slot 270: the actor stands at corner 0's in-corner point (56.6 cm in from the corner, facing it); the probe calls
 *     the private `Turnbuckle.launch` with the positional-dive leaf 123 (same minimum travel 100 and landing code 1
 *     as a 116 launch), the corner-inward reference and the +-20 deg clamp of MOVEMENT §7.3, and a copy of the record
 *     with flag 8 set, which is exactly the proposed "116 turns the body 180 deg" rule (the record flag is read only
 *     by that line of `launch`).
 * Movesets are the reference Steve Austin's with the probed slot overridden by each master in scope.
 *
 *   PROBE_OUT     output JSON
 */
import { readFile, writeFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";

import { clipDefinition, clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { DIVE_OUTCOMES } from "@/data/combat/diveOutcomes";
import { numericHitRadii } from "@/data/combat/hitRadii";
import { resolveMatchDevFixture } from "@/data/combat/matchDevFixture";
import { ringGeometry } from "@/data/combat/movement";
import { COMBAT_MODEL_ROOT_SCALE } from "@/data/combat/skeleton";
import { singlesRosterEntries, singlesRosterRecord } from "@/data/combat/singlesRoster";
import { loadStrikeClips, strikeClipFiles } from "@/data/combat/strikeClips";
import type { StrikeClipLibrary } from "@/data/combat/strikeClips";
import type { ResolvedMoveset } from "@/data/combat/types";
import { VirtualPad } from "@/game/VirtualController";
import { availableAttack } from "@/game/combat/attackSelection";
import type { AttackMove } from "@/game/combat/attackSelection";
import { rotate } from "@/game/combat/geometry";
import type { Vec3 } from "@/game/combat/geometry";
import { Match } from "@/game/combat/Match";
import type { Wrestler } from "@/game/combat/Wrestler";
import { StrikePreview } from "@/ui/combat/strikePreview";

const repo = new URL("../../../../", import.meta.url);
const bytes = async (path: string) => {
  const b = await readFile(new URL(path, repo));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const r1 = (v: number) => { const x = Math.round(v * 10) / 10; return x === 0 ? 0 : x; };
const v3 = (p: Vec3) => [r1(p.x), r1(p.y), r1(p.z)];
const ACTOR_ID = "steve-austin", TARGET_ID = "edge";
const SLOTS = [217, 218, 219, 220, 221, 225, 270] as const;
const wrestler = (id: string) => combatCatalog.wrestlers.find(w => w.profile.id === id)!;

let clips: StrikeClipLibrary;
const radii: Record<string, readonly number[]> = {};
const out: Record<string, unknown> = { probe: "missing-1v1-part1", generated_by: "engine.probe.ts" };

function mastersOfRecords(records: readonly number[]): number[] {
  return [...combatCatalog.masters.values()].filter(m => records.includes(m.record) && !m.noAnimation).map(m => m.id).sort((a, b) => a - b);
}
const MASTERS: Record<number, number[]> = {
  217: mastersOfRecords([1256, 1257, 1258, 1259, 1260, 1261, 1262, 1263, 1264, 1265, 1266]),
  218: mastersOfRecords([737, 738, 739]),
  219: mastersOfRecords([740, 741]),
  270: mastersOfRecords([1657, 1658, 1659, 1660, 1661]),
};

function override(slot: number, master: number): ResolvedMoveset {
  const base = wrestler(ACTOR_ID).moveset;
  const m = combatCatalog.masters.get(master)!;
  const slots = new Map(base.slots);
  const prior = base.slots.get(slot);
  slots.set(slot, { slot, master, record: m.record, filledBy: prior?.filledBy ?? "stored", continuationSlot: null, parentSlot: null });
  return { ...base, slots };
}

beforeAll(async () => {
  radii.steve_austin = numericHitRadii(await bytes("assets/characters/models/steve_austin.glb"), { rootScale: COMBAT_MODEL_ROOT_SCALE });
  radii.aki_man = numericHitRadii(await bytes("assets/characters/models/aki_man.glb"), { rootScale: COMBAT_MODEL_ROOT_SCALE });
  clips = await loadStrikeClips([wrestler(ACTOR_ID).moveset, wrestler(TARGET_ID).moveset], combatCatalog, bytes);
  const files = new Set<number>([11890, 11891, 16870, 16871]);
  for (const list of Object.values(MASTERS)) for (const id of list) files.add(combatCatalog.masters.get(id)!.actorFile);
  await clips.load([...files]);
});

// ------------------------------------------------------------------------------------------------ rig

function snap(w: Wrestler, full = false): Record<string, unknown> {
  const b = w.body!, p = b.animation!;
  const o: Record<string, unknown> = { s: w.state, st: w.step, f: p.clip.file, fr: p.frame, p: v3(b.position), y: r1(b.yaw), pel: v3(b.pelvis),
    loc: b.loc.bits };
  if (full) { o.j = b.joints.map(v3); o.d = b.pose.map(v3); }
  return o;
}

function rig(moveset: ResolvedMoveset) {
  const gaps: string[] = [];
  const preview = new StrikePreview(clips, w => (w.index === 0 ? radii.steve_austin : radii.aki_man), file => clipDefinition(file).placement!,
    clips.load, { onGap: gap => gaps.push(`${gap.reason}${gap.clip ? ` (${gap.clip})` : ""}`), directed: true, refereeCount: () => 0 }, ringGeometry);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pad = new VirtualPad(), targetPad = new VirtualPad();
  const actor = match.addWrestler({ ...wrestler(ACTOR_ID), moveset, state: 1, source: pad, control: { kind: "human" },
    body: { position: { x: 0, y: 90, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 }, regions: preview.regions });
  const target = match.addWrestler({ ...wrestler(TARGET_ID), state: 1, source: targetPad, control: { kind: "human" },
    body: { position: { x: 0, y: 90, z: 200 }, yaw: 180, speed: 2, movementStyle: 0 }, regions: preview.regions });
  return { preview, match, pad, targetPad, actor, target, gaps };
}

function place(w: Wrestler, code: number, x: number, z: number, yaw: number): void {
  const b = w.body!;
  Object.assign(b.position, { x, y: b.position.y, z });
  b.loc.applyCode(code, b.position);
  b.yaw = b.previousYaw = yaw;
  b.previousPosition = { ...b.position };
  b.loc.updateSides(b.position, b.pelvis);
  b.commitPose(true);
}

const strikeConnected = (preview: StrikePreview, w: Wrestler) => {
  try { return preview.combat.strikes.instance(w).connected; } catch { return null; }
};
function step(a: Record<string, unknown> | null, b: Record<string, unknown> | null): [number, number] | null {
  if (!a || !b) return null;
  const ja = a.j as number[][], jb = b.j as number[][];
  const d = ja.map((p, i) => Math.hypot(p[0] - jb[i][0], p[1] - jb[i][1], p[2] - jb[i][2]));
  return [r1(d.reduce((s, x) => s + x, 0) / d.length), r1(Math.max(...d))];
}

// ------------------------------------------------------------------------------------------------ 217

type Entry = "kneel" | "standing" | "phase1";
function run217(master: number, distance: number, entry: Entry, facing: "toward" | "away") {
  const { preview, match, actor, target, gaps } = rig(override(217, master));
  // Start 170 cm behind the centre so every target distance stays inside the ring walls (|z| <= 200).
  place(actor, 1, 0, -170, 0);
  place(target, 1, 0, -170 + distance, facing === "toward" ? 180 : 0);
  preview.motion.initializeFocus(match);
  actor.setEndPosture(20);
  match.setState(actor, 79);
  const errors: string[] = [];
  let pre: Record<string, unknown> | null = null, start: Record<string, unknown> | null = null;
  let targetPre: Record<string, unknown> | null = null;
  const targetInit = snap(target, false);
  let entryTick = -1;
  for (let t = 0; t < 80; t++) {
    const p = actor.body!.animation!;
    const ready = entry === "phase1" ? p.clip.file !== 12157 && p.frame >= 16
      : entry === "kneel" ? p.clip.file === 12157 && p.frame === 0 : p.clip.file === 12157 && p.frame >= 9;
    if (actor.state === 79 && ready) {
      pre = snap(actor, true);
      targetPre = snap(target, false);
      try {
        if (!preview.combat.strikes.start(actor, match, 37, 217)) errors.push("start returned false");
      } catch (error) { errors.push(String(error)); }
      start = snap(actor, true);
      entryTick = match.tick;
      break;
    }
    match.update();
  }
  if (entryTick < 0) errors.push("no entry");
  let contact: Record<string, unknown> | null = null, last37: Record<string, unknown> | null = null, after: Record<string, unknown> | null = null;
  const targetStates = new Set<number>();
  let ticks = 0;
  for (; ticks < 220 && entryTick >= 0; ticks++) {
    const was = strikeConnected(preview, actor);
    if (actor.state === 37) last37 = snap(actor, true);
    try { match.update(); } catch (error) { errors.push(String(error)); break; }
    targetStates.add(target.state);
    if (!contact && was === false && (actor.state !== 37 || strikeConnected(preview, actor))) {
      if (strikeConnected(preview, actor) || [45, 46, 47, 76, 77].includes(target.state)) {
        contact = { tick: match.tick - entryTick, actor: snap(actor, true), target: snap(target, true), target_state: target.state,
          dist: r1(Math.hypot(actor.body!.pelvis.x - target.body!.pelvis.x, actor.body!.pelvis.z - target.body!.pelvis.z)) };
      }
    }
    if (actor.state !== 37 && !after) after = snap(actor, true);
    if (actor.state === 1 || actor.state === 49) break;
  }
  return {
    kind: "217", master, distance, entry, facing, entry_tick: entryTick, gaps, errors,
    pre, start, entry_step: step(pre, start), contact, target_init: targetInit, target_pre: targetPre, target_end: snap(target, false), hit: Boolean(contact && strikeConnected(preview, actor) !== false),
    target_states: [...targetStates], last37, after, exit_step: step(last37, after),
    end: { state: actor.state, posture: actor.posture, end_code: actor.lastEndCode, ticks },
  };
}

// ------------------------------------------------------------------------------------------------ 218 / 219

function runApron(slot: 218 | 219, master: number, depth: number, facing: "toward" | "away", guard: boolean, lateral = 0) {
  const { preview, match, actor, target, targetPad, gaps } = rig(override(slot, master));
  place(actor, 3, 0, 265, 180);
  const ring = slot === 218;
  place(target, ring ? 1 : 2, lateral, depth, facing === "toward" ? (ring ? 0 : 180) : (ring ? 180 : 0));
  preview.motion.initializeFocus(match);
  const errors: string[] = [];
  if (guard) { targetPad.setInput("r", true); match.update(); }
  let started = false;
  try { started = preview.combat.strikes.start(actor, match, 32, slot); } catch (error) { errors.push(String(error)); }
  const start = snap(actor, true);
  let contact: Record<string, unknown> | null = null, closest = Infinity, closestAt: Record<string, unknown> | null = null;
  const targetStates = new Set<number>(), actorStates = new Set<number>();
  let ticks = 0;
  for (; ticks < 120 && started; ticks++) {
    const was = strikeConnected(preview, actor);
    try { match.update(); } catch (error) { errors.push(String(error)); break; }
    targetStates.add(target.state); actorStates.add(actor.state);
    const now = strikeConnected(preview, actor);
    if (!contact && (now === true && was === false || [77, 134, 135].includes(target.state) && was === false)) {
      contact = { tick: ticks + 1, actor: snap(actor, true), target: snap(target, true), target_state: target.state, actor_state: actor.state };
    }
    if (actor.state === 32) {
      const d = Math.min(...actor.body!.joints.map(j => Math.hypot(j.x - target.body!.pelvis.x, j.z - target.body!.pelvis.z)));
      if (d < closest) { closest = d; closestAt = { tick: ticks + 1, actor: snap(actor, true), target: snap(target, true) }; }
    }
    if (actor.state === 1 && ticks > 2) break;
  }
  return { kind: String(slot), slot, master, depth, facing, guard, lateral, started, gaps, errors, start, contact,
    hit: Boolean(contact), target_states: [...targetStates], actor_states: [...actorStates], closest: r1(closest), closest_at: closestAt,
    end: { state: actor.state, target_state: target.state, ticks } };
}

// ------------------------------------------------------------------------------------------------ 270

type Lie = "head_in" | "feet_in" | "across";
function run270(master: number, along: number, lie: Lie, side = 0) {
  const { preview, match, actor, target, targetPad, gaps } = rig(override(270, master));
  const corner = ringGeometry.corners[0];
  const out = Math.SQRT1_2, outward = 45, inward = 225;
  place(actor, 1, corner.x - 56.6 * out, corner.z - 56.6 * out, outward);
  // Target pelvis `along` cm in from the corner point on the diagonal, `side` cm across it.
  const px = corner.x - along * out + side * out, pz = corner.z - along * out - side * out;
  place(target, 1, px, pz, lie === "head_in" ? 45 : lie === "feet_in" ? 225 : 135);
  target.setEndPosture(20);
  targetPad.setStick(1, 0);
  match.setState(target, 49);
  target.body!.rebasePelvis({ x: px, z: pz });
  target.body!.commitPose(true);
  preview.motion.initializeFocus(match);
  const errors: string[] = [];
  const move = availableAttack(actor.moveset!, 270, combatCatalog)!;
  const flagged: AttackMove = { ...move, record: { ...move.record, flags: move.record.flags | 8 } };
  const targetStart = snap(target, true);
  // Capture both bodies when Turnbuckle applies the lying hit (the joints its jointStrikeConnects call just read).
  let atHit: Record<string, unknown> | null = null;
  const options = (preview.turnbuckle as unknown as { options: { diveLyingHit: (...a: unknown[]) => void } }).options;
  const lyingHit = options.diveLyingHit;
  options.diveLyingHit = (w: unknown, t: unknown, ...rest: unknown[]) => {
    atHit ??= { actor: snap(w as Wrestler, true), target: snap(t as Wrestler, true) };
    lyingHit(w, t, ...rest);
  };
  try {
    (preview.turnbuckle as unknown as { launch: (...a: unknown[]) => void }).launch(actor, target, flagged, match, 123, inward, 20);
  } catch (error) { errors.push(String(error)); }
  const start = snap(actor, true);
  const frames: Record<string, unknown>[] = [];
  let hitTick = -1, targetHit: Record<string, unknown> | null = null;
  const targetStates = new Set<number>();
  let ticks = 0;
  for (; ticks < 200 && actor.state === 123; ticks++) {
    try { match.update(); } catch (error) { errors.push(String(error)); break; }
    targetStates.add(target.state);
    const dive = (preview.turnbuckle as unknown as { dives: WeakMap<Wrestler, { hit: boolean; travel: number; direction: { x: number; z: number } }> }).dives.get(actor);
    // Target joints after each update: the next update's hit test reads them (the actor updates first).
    frames.push({ t: ticks + 1, s: actor.state, fr: actor.body!.animation!.frame, p: v3(actor.body!.position), pel: v3(actor.body!.pelvis),
      hit: dive?.hit ?? null, ts: target.state, tj: target.body!.joints.map(v3) });
    if (hitTick < 0 && dive?.hit) { hitTick = ticks + 1; targetHit = { actor: snap(actor, true), target: snap(target, true) }; }
  }
  const dive = { yaw: r1(actor.body!.yaw) };
  return { kind: "270", master, along, lie, side, gaps, errors, start, target_start: targetStart, frames, hit_tick: hitTick, hit_at: targetHit,
    at_lying_hit: atHit,
    hit: hitTick >= 0, target_states: [...targetStates], final: snap(actor, true), dive,
    end: { state: actor.state, posture: actor.posture, end_code: actor.lastEndCode, target_state: target.state, ticks } };
}

// ------------------------------------------------------------------------------------------------ tests

describe("missing 1v1 part 1 engine probe", () => {
  it("records startup preload, roster slots, clip definitions and radii", () => {
    const singles = singlesRosterEntries().map(({ id }) => ({ id, moveset: singlesRosterRecord(id).moveset }));
    const startup = new Set(strikeClipFiles(singles.map(s => s.moveset), combatCatalog));
    const fixture = resolveMatchDevFixture();
    const devStartup = new Set(fixture.startupClipFiles);
    const devMovesets = fixture.participants.map(p => p.moveset);
    const slotFiles = (sets: readonly ResolvedMoveset[], slot: number) =>
      [...new Set(sets.map(m => availableAttack(m, slot, combatCatalog)?.master.actorFile).filter((f): f is number => f !== undefined))].sort((a, b) => a - b);
    const delta: Record<string, unknown> = {};
    for (const slot of SLOTS) {
      const s = slotFiles(singles.map(x => x.moveset), slot), d = slotFiles(devMovesets, slot);
      delta[slot] = { singles_files: s, singles_new: s.filter(f => !startup.has(f)), dev_files: d, dev_new: d.filter(f => !devStartup.has(f)) };
    }
    const roster = singles.map(({ id, moveset }) => ({ id, slots: Object.fromEntries(SLOTS.map(slot => {
      const m = availableAttack(moveset, slot, combatCatalog);
      return [slot, m ? { master: m.master.id, record: m.record.id, file: m.master.actorFile, name: m.record.name } : null];
    })) }));
    const files = new Set<number>();
    for (const list of Object.values(MASTERS)) for (const id of list) files.add(combatCatalog.masters.get(id)!.actorFile);
    for (const f of [17512, 17513, 17514, 17515, 17516, 17517, 17518, 17519, 17520, 17521, 17522, 17523, 17302, 17303]) files.add(f);
    const definitions = Object.fromEntries([...files].sort((a, b) => a - b).map(f => {
      const d = clipDefinition(f), t = combatCatalog.timings.get(f);
      return [f, { id: d.id, path: d.path, length: d.length, end_code: d.endCode, end_turn: d.endTurn, timing_source: d.timingSource,
        gap: clipGap(f) ?? null, window: t ? [t.windowBegin, t.windowEnd] : null, repeat: t?.repeat ?? null,
        t11: t?.rawBytes[11] ?? null, t12: t?.rawBytes[12] ?? null, location: t?.locationCode ?? null, dive_outcome: DIVE_OUTCOMES.has(f) }];
    }));
    const records = Object.fromEntries([...new Set(Object.values(MASTERS).flat().map(id => combatCatalog.masters.get(id)!.record))].map(id => {
      const r = combatCatalog.records.get(id)!;
      return [id, { name: r.name, flags: r.flags, strikePoints: r.strikePoints, diveAimJoint: r.diveAimJoint, diveReach: r.diveReach,
        reactionClass: r.reactionClass, noReturnToStance: r.noReturnToStance, endsInPin: r.endsInPin, baseDamage: r.baseDamage,
        diveMissSpirit: r.diveMissSpirit, worksOnGiant: r.worksOnGiant }];
    }));
    Object.assign(out, {
      radii, masters: MASTERS, records, definitions, roster,
      startup: { singles: startup.size, dev: devStartup.size, delta },
      states_registered: (() => {
        const { preview } = rig(wrestler(ACTOR_ID).moveset);
        return Object.fromEntries([31, 32, 33, 37, 115, 116, 117, 121, 123].map(id => {
          try { return [id, preview.motion.states.get(id).name]; } catch { return [id, null]; }
        }));
      })(),
    });
    expect(startup.size).toBeGreaterThan(0);
  });

  it("runs the recovering attack (217) from the real 79 get-up", () => {
    const runs = [];
    for (const master of MASTERS[217]) {
      for (const entry of ["phase1", "kneel", "standing"] as const) {
        for (let d = 40; d <= 340; d += 10) runs.push(run217(master, d, entry, "toward"));
      }
      for (let d = 40; d <= 340; d += 20) runs.push(run217(master, d, "kneel", "away"));
    }
    out.runs217 = runs;
    expect(runs.length).toBeGreaterThan(0);
  });

  it("runs the apron strikes (218 into the ring, 219 control) on the real apron", () => {
    const runs = [];
    for (const master of MASTERS[218]) {
      for (let depth = 140; depth <= 230; depth += 5) {
        runs.push(runApron(218, master, depth, "toward", false));
        runs.push(runApron(218, master, depth, "away", false));
      }
      for (const lateral of [-60, -30, 30, 60]) runs.push(runApron(218, master, 195, "toward", false, lateral));
      for (const depth of [190, 200, 210]) runs.push(runApron(218, master, depth, "toward", true));
    }
    for (const master of MASTERS[219]) {
      for (let depth = 290; depth <= 380; depth += 5) runs.push(runApron(219, master, depth, "toward", false));
      for (const depth of [320, 330, 340]) runs.push(runApron(219, master, depth, "toward", true));
    }
    out.runsApron = runs;
    expect(runs.length).toBeGreaterThan(0);
  });

  it("launches the second-rope attack (270) from corner 0 with the proposed 116 turn", () => {
    const runs = [];
    for (const master of MASTERS[270]) {
      for (const lie of ["head_in", "feet_in", "across"] as const) {
        for (let along = 60; along <= 300; along += 10) runs.push(run270(master, along, lie));
      }
      for (const side of [-60, -30, 30, 60]) runs.push(run270(master, 150, "across", side));
    }
    out.runs270 = runs;
    expect(runs.length).toBeGreaterThan(0);
  });

  it("writes the probe output", async () => {
    await writeFile(process.env.PROBE_OUT ?? "/dev/null", JSON.stringify(out));
    expect(Object.keys(out)).toContain("runs270");
  });
});

void rotate;
