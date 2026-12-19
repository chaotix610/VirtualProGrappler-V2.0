/**
 * Whip-throw / perch-grab polish packet engine probe (read-only: never edits src/, tests/, data/ or assets/).
 *
 * Runs the real StrikePreview, Match, StandingCounters, PairedMoves, Mat and Turnbuckle code at HEAD with real clips.
 * Four probe-local switches stand in for the proposals; none of them touches a file:
 *   - `vi.mock` wraps `isApprovedWhipThrow` / `isApprovedPerchGrab` so the gated throws and perch grabs can start;
 *   - the standing-counter `ready` preflight is widened (census: every hold/pin ending is let through so the HEAD
 *     completion failure is observed; proposed: holds/pins are accepted only when the continuation files, the
 *     proposed receiver placement and the proposed fitted parent edge resolve, i.e. the WP-D3 rule);
 *   - phase `proposed` adds the proposed `fittedContinuationParents` edges to the in-memory map and serves the
 *     proposed receiver placements through the StrikePreview placement callback;
 *   - perch runs in mode `bypass` replace the private `clearPerchArc` (CT-D6 joint-level rope/post check) by `true`
 *     so the held Rack Em Up / Super Back Drop arcs can be recorded; mode `head` keeps it and logs each verdict.
 *
 *   PROBE_PHASE   census | proposed
 *   PROBE_OUT     output JSON
 *   PROBE_INPUTS  JSON with { placements: {file: {translation_m, yaw_degrees}}, fitted: [{continuation, parent, override}] }
 *
 * Every whip run records the catch contacts seen by `connectCatch` (the exact inputs of CT-D2's entry check), the entry,
 * the ending, any hold/pin hand-off, two loop wraps and an immediate release; full runs also record both bodies' joints
 * every update so the Blender stage can skin steve_austin.glb / aki_man.glb on the engine's own trajectories.
 */
import { readFile, writeFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/data/combat/whipCatches", async importOriginal => {
  const real = await importOriginal<typeof import("@/data/combat/whipCatches")>();
  const flags = () => (globalThis as { __wpProbe?: { throws: boolean; perch: boolean } }).__wpProbe ?? { throws: false, perch: false };
  return {
    ...real,
    isApprovedWhipThrow: (move: import("@/game/combat/attackSelection").AttackMove) => flags().throws || real.isApprovedWhipThrow(move),
    isApprovedPerchGrab: (move: import("@/game/combat/attackSelection").AttackMove) => flags().perch
      ? (move.slot === 141 && (move.master.id === 4230 || move.master.id === 4240)) || (move.slot === 142 && move.master.id === 4250)
      : real.isApprovedPerchGrab(move),
  };
});

import { clipDefinition, clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { ringGeometry } from "@/data/combat/movement";
import { fittedContinuationParents } from "@/data/combat/pairedHandoffs";
import { SINGLES_INVENTORY } from "@/data/combat/singlesRoster";
import { loadStrikeClips, strikeClipFiles } from "@/data/combat/strikeClips";
import type { StrikeClipLibrary } from "@/data/combat/strikeClips";
import type { ResolvedMoveset } from "@/data/combat/types";
import { VirtualPad } from "@/game/VirtualController";
import { availableAttack } from "@/game/combat/attackSelection";
import type { AttackMove } from "@/game/combat/attackSelection";
import { bearing, heading } from "@/game/combat/geometry";
import type { Vec3 } from "@/game/combat/geometry";
import { Match } from "@/game/combat/Match";
import { attackEnding } from "@/game/combat/moveEndings";
import type { PairPlacement } from "@/game/combat/pairedMoves";
import { StandingCounters, sweptGrabContact } from "@/game/combat/standingCounters";
import { inHitWindow } from "@/game/combat/strikeGeometry";
import type { Wrestler } from "@/game/combat/Wrestler";
import { StrikePreview } from "@/ui/combat/strikePreview";

const PHASE = process.env.PROBE_PHASE ?? "census";
const repo = new URL("../../../../", import.meta.url);
const bytes = async (path: string) => {
  const b = await readFile(new URL(path, repo));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const r1 = (v: number) => { const x = Math.round(v * 10) / 10; return x === 0 ? 0 : x; };
const v3 = (p: Vec3) => [r1(p.x), r1(p.y), r1(p.z)];
const flags = { throws: true, perch: true };
(globalThis as { __wpProbe?: typeof flags }).__wpProbe = flags;

const WHIP_SLOTS = [86, 88, 90, 92, 94] as const;
const PERCH_MASTERS = [4240, 4230, 4250] as const;
const TARGET_ID = "edge";
type Inputs = { placements: Record<string, { translation_m: number[]; yaw_degrees: number }>;
  fitted: { continuation: number; parent: number; override: { x: number; z: number; yaw: number } | null }[] };

const singles = SINGLES_INVENTORY.map(entry => ({ id: entry.id, moveset: entry.movesetDonor ?? entry.id }));
const wrestler = (id: string) => combatCatalog.wrestlers.find(w => w.profile.id === id)!;
let clips: StrikeClipLibrary;
let inputs: Inputs = { placements: {}, fitted: [] };
const proposed = new Map<number, PairPlacement>();

beforeAll(async () => {
  if (process.env.PROBE_INPUTS) inputs = JSON.parse(await readFile(process.env.PROBE_INPUTS, "utf8")) as Inputs;
  for (const [file, p] of Object.entries(inputs.placements)) {
    proposed.set(Number(file), { translation: { x: p.translation_m[0] * 100, y: p.translation_m[1] * 100, z: p.translation_m[2] * 100 }, yaw: p.yaw_degrees });
  }
  const ids = [...new Set([...singles.map(s => s.moveset), TARGET_ID])];
  clips = await loadStrikeClips(ids.map(id => wrestler(id).moveset), combatCatalog, bytes);
  await clips.load([12092, 12084, 12085, 12086, 12087]);
});

// ------------------------------------------------------------------------------------------------ recording

interface Frame { t: number; a: Record<string, unknown>; b: Record<string, unknown> }
interface RunRecord {
  id: string; kind: string; master: number; owner: string; slot: number; cfg: Record<string, unknown>;
  head_ready: boolean | null; head_gaps: string[]; contacts: Record<string, unknown>[]; gaps: string[]; errors: string[];
  frames: Frame[]; events: Record<string, unknown>[]; perch_checks: Record<string, unknown>[];
  effects: number; outcome: Record<string, unknown>;
}
let current: RunRecord | null = null;

function snap(w: Wrestler, full: boolean): Record<string, unknown> {
  const b = w.body!, p = b.animation!;
  const out: Record<string, unknown> = {
    s: w.state, st: w.step, f: p.clip.file, fr: p.frame, lp: p.loop, rm: p.rootMotion,
    p: v3(b.position), y: r1(b.yaw), pel: v3(b.pelvis), dp: v3(b.pose[0] ?? b.pelvis), py: r1(b.poseYaw),
  };
  if (full) {
    out.j = b.joints.map(v3);
    out.d = b.pose.map(v3);
  }
  return out;
}

// Exact inputs of CT-D2's contact and entry check, observed around the real connectCatch.
const originalConnect = StandingCounters.prototype.connectCatch;
StandingCounters.prototype.connectCatch = function (this: StandingCounters, actor, attempt, match) {
  const b = actor.body!, o = attempt.target.target.body!;
  const now = { actor: b.joints, runner: o.joints };
  const timing = attempt.timing;
  const window = inHitWindow(actor.frame, timing.windowBegin, timing.windowEnd, timing.length);
  const contact = window && Boolean(o.animation) && sweptGrabContact(attempt.previous ?? now, now, b.yaw, o.run.direction);
  const before = { tick: match.tick, frame: actor.frame, actor_pelvis: v3(b.pelvis), actor_yaw: r1(b.yaw),
    runner_pelvis: v3(o.pelvis), runner_yaw: r1(o.yaw), runner_dir: [r1(o.run.direction.x * 1000) / 1000, r1(o.run.direction.z * 1000) / 1000] };
  const ok = originalConnect.call(this, actor, attempt, match);
  if (current && (contact || ok)) {
    current.contacts.push({ ...before, contact, ok, receiver_pelvis_after: ok ? v3(o.pelvis) : null,
      receiver_yaw_after: ok ? r1(o.yaw) : null, actor_pelvis_after: ok ? v3(b.pelvis) : null });
  }
  return ok;
};

// CT-D6's joint-level arc check: log every verdict; bypass it in perch mode "bypass".
type ArcCheck = (this: unknown, clip: { file: number }, root: Vec3, yaw: number, receiver: boolean) => boolean;
const proto = StandingCounters.prototype as unknown as { clearPerchArc: ArcCheck; perchEntry: (...a: unknown[]) => unknown };
const originalArc = proto.clearPerchArc;
let bypassArc = false;
proto.clearPerchArc = function (clip, root, yaw, receiver) {
  const verdict = originalArc.call(this, clip, root, yaw, receiver);
  current?.perch_checks.push({ file: clip.file, receiver, verdict, root: v3(root), yaw: r1(yaw), bypassed: bypassArc });
  return bypassArc ? true : verdict;
};
const originalEntry = proto.perchEntry;
proto.perchEntry = function (...args: unknown[]) {
  const entry = originalEntry.apply(this, args) as { position: Vec3; yaw: number } | null;
  current?.perch_checks.push({ entry: entry ? { position: v3(entry.position), yaw: r1(entry.yaw) } : null });
  return entry;
};

// ------------------------------------------------------------------------------------------------ rig

function placementFor(file: number): PairPlacement {
  return PHASE === "proposed" && proposed.has(file) ? proposed.get(file)! : clipDefinition(file).placement!;
}

function rig(actorId: string, yaw: number, moveset?: ResolvedMoveset) {
  const gaps: string[] = [];
  const preview = new StrikePreview(clips, () => Array(19).fill(30), placementFor, clips.load, {
    onGap: gap => (muted ?? gaps).push(`${gap.reason}${gap.clip ? ` (${gap.clip})` : ""}`), directed: true, refereeCount: () => 0,
  }, ringGeometry);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pad = new VirtualPad(), targetPad = new VirtualPad();
  const actorRow = wrestler(actorId), targetRow = wrestler(TARGET_ID);
  const actor = match.addWrestler({ ...actorRow, ...(moveset ? { moveset } : {}), state: 1, source: pad, control: { kind: "human" },
    body: { position: { x: 0, y: 90, z: 0 }, yaw, speed: 2, movementStyle: 0 }, regions: preview.regions });
  const target = match.addWrestler({ ...targetRow, state: 1, source: targetPad, control: { kind: "human" },
    body: { position: { x: 0, y: 90, z: 0 }, yaw: yaw + 180, speed: 1, movementStyle: 0 }, regions: preview.regions });
  preview.motion.initializeFocus(match);
  widenReady(preview);
  return { preview, match, pad, targetPad, actor, target, gaps };
}

type Ready = (actor: Wrestler, receiver: Wrestler, move: AttackMove) => boolean;
// Gaps the HEAD `ready` reports while it is evaluated only for the record (head_ready / head_gaps), kept off the
// run's own gap list: the widened preflight, not HEAD's, decides whether the probe run proceeds.
let muted: string[] | null = null;
function widenReady(preview: StrikePreview): void {
  const counters = (preview.grapples as unknown as { options: { standingCounters: { options: { ready: Ready } } } }).options.standingCounters;
  const original = counters.options.ready;
  counters.options = { ...counters.options, ready: (actor, receiver, move) => {
    muted = [];
    let head: boolean;
    try { head = original(actor, receiver, move); } finally {
      if (current) for (const g of muted) if (!current.head_gaps.includes(g)) current.head_gaps.push(g);
      muted = null;
    }
    if (current && current.head_ready === null) current.head_ready = head;
    if (head) return true;
    let end;
    try {
      end = attackEnding(actor.moveset!, move, clipDefinition(move.master.actorFile).endCode, clipDefinition(move.master.receiverFile).endCode, combatCatalog);
    } catch (error) { current?.errors.push(`ready: ${String(error)}`); return false; }
    if (end.kind !== "hold" && end.kind !== "pin") return false;
    if (PHASE === "census") return true;
    // WP-D3 (proposed): a hold/pin ending is ready when its continuation pair, its receiver placement and its
    // reviewed fitted parent edge all resolve.
    const next = end.continuation;
    if (!next) return false;
    try {
      clips.get(next.master.actorFile); clips.get(next.master.receiverFile);
      const p = placementFor(next.master.receiverFile);
      if (![p.translation.x, p.translation.z, p.yaw].every(Number.isFinite)) return false;
    } catch { return false; }
    return Boolean(fittedContinuationParents.get(next.master.actorFile)?.has(move.master.actorFile));
  } };
}

function applyFittedEdges(): void {
  const map = fittedContinuationParents as Map<number, Map<number, PairPlacement | null>>;
  for (const e of inputs.fitted) {
    let inner = map.get(e.continuation);
    if (!inner) map.set(e.continuation, inner = new Map());
    inner.set(e.parent, e.override ? { translation: { x: e.override.x, y: 0, z: e.override.z }, yaw: e.override.yaw } : null);
  }
}

// ------------------------------------------------------------------------------------------------ whip runs

interface ThrowRow { throwMaster: number; catchMaster: number; owners: { id: string; slot: number }[] }
function throwInventory(): ThrowRow[] {
  const rows = new Map<number, ThrowRow>();
  for (const { id, moveset } of singles) {
    const ms = wrestler(moveset).moveset;
    for (const slot of WHIP_SLOTS) {
      const c = availableAttack(ms, slot, combatCatalog), t = availableAttack(ms, slot + 1, combatCatalog);
      if (!c || !t) continue;
      const row = rows.get(t.master.id) ?? { throwMaster: t.master.id, catchMaster: c.master.id, owners: [] };
      row.owners.push({ id, slot });
      rows.set(t.master.id, row);
    }
  }
  return [...rows.values()].sort((a, b) => a.throwMaster - b.throwMaster);
}

function newRecord(id: string, kind: string, master: number, owner: string, slot: number, cfg: Record<string, unknown>): RunRecord {
  return { id, kind, master, owner, slot, cfg, head_ready: null, head_gaps: [], contacts: [], gaps: [], errors: [], frames: [], events: [],
    perch_checks: [], effects: 0, outcome: {} };
}

const FREE = new Set([1, 48, 49, 79, 12, 4, 3]);
function whipRun(row: ThrowRow, owner: { id: string; slot: number }, cfg: { yaw: number; gap: number; lateral: number }, full: boolean): RunRecord {
  const rec = newRecord(`${row.throwMaster}:${owner.id}:${owner.slot}:${cfg.yaw}:${cfg.gap}:${cfg.lateral}`, "whip",
    row.throwMaster, owner.id, owner.slot, cfg);
  current = rec;
  const actorMoveset = singles.find(s => s.id === owner.id)!.moveset;
  const h = rig(actorMoveset, cfg.yaw);
  const { preview, match, pad, actor, target } = h;
  const strong = owner.slot === 90 || owner.slot === 92;
  const held = owner.slot === 88 || owner.slot === 92;
  const dir = heading(cfg.yaw), side = heading(cfg.yaw + 90);
  preview.motion.prepareWhippedRun(target, actor, match, null, strong);
  match.setState(target, 3);
  target.body!.rebasePelvis({ x: cfg.gap * dir.x + cfg.lateral * side.x, z: cfg.gap * dir.z + cfg.lateral * side.z });
  target.body!.commitPose(true);
  // Joints are kept every update in full runs, and on both sides of every state or clip change otherwise.
  let last: Frame | null = null;
  const strip = (f: Frame): Frame => ({ t: f.t, a: { ...f.a, j: undefined, d: undefined }, b: { ...f.b, j: undefined, d: undefined } });
  const record = (keep: boolean) => {
    const now: Frame = { t: match.tick, a: snap(actor, true), b: snap(target, true) };
    const changed = last !== null && (last.a.s !== now.a.s || last.b.s !== now.b.s || last.a.f !== now.a.f || last.b.f !== now.b.f);
    if (changed && !full && rec.frames.length) rec.frames[rec.frames.length - 1] = last!;
    rec.frames.push(keep || changed ? now : strip(now));
    last = now;
  };
  const step = () => {
    try { match.update(); } catch (error) { rec.errors.push(`tick ${match.tick}: ${String(error)}`); throw error; }
  };
  try {
    record(full);
    if (owner.slot === 94) {
      preview.spirit.startSpecial(actor, true);
      pad.setStick(1, 0);
      step(); record(full);
      pad.setStick(0, 0);
    } else if (held) {
      pad.setInput("a", true);
      for (let i = 0; i < 8; i++) { step(); record(full); }
      pad.setInput("a", false);
    } else {
      pad.setInput("a", true);
      pad.setInput("a", false);
    }
    let entered = -1, holdAt = -1, released = -1, hold = "";
    for (let i = 0; i < 520; i++) {
      step();
      const a = actor.state, b = target.state;
      if (entered < 0 && a === 91) { entered = match.tick; rec.events.push({ tick: match.tick, event: "entry" }); }
      if (holdAt < 0 && [68, 72, 74].includes(a)) {
        holdAt = match.tick; hold = `${a}/${b}`;
        rec.events.push({ tick: match.tick, event: "hold", states: hold, actor_file: actor.body!.animation!.clip.file,
          receiver_file: target.body!.animation!.clip.file });
      }
      if (holdAt >= 0 && released < 0) {
        const loop = actor.body!.animation!.clip.length;
        if (match.tick - holdAt === 2 * loop + 2) {
          const mat = preview.mat as unknown as { pins: WeakMap<Wrestler, { pendingRelease?: string }>; submissions: WeakMap<Wrestler, { pendingRelease?: string }> };
          const active = mat.submissions.get(actor) ?? mat.pins.get(actor);
          if (active) { active.pendingRelease = a === 68 ? "kickOut" : "release"; released = match.tick; rec.events.push({ tick: match.tick, event: "release-requested", reason: active.pendingRelease }); }
        }
      }
      record(full);
      const done = entered >= 0 && FREE.has(a) && FREE.has(b) && !actor.engagement;
      const missed = entered < 0 && a === 1 && i > 40;
      if (done || missed) { for (let k = 0; k < 12; k++) { step(); record(full); } break; }
    }
    rec.outcome = { entered: entered >= 0 ? entered : null, hold: hold || null, final: [actor.state, target.state],
      final_files: [actor.body!.animation!.clip.file, target.body!.animation!.clip.file] };
  } catch (error) {
    rec.outcome = { error: String(error) };
  }
  rec.gaps = h.gaps;
  rec.effects = preview.pairedEffects;
  current = null;
  return rec;
}

// ------------------------------------------------------------------------------------------------ perch runs

function perchRun(master: number, corner: number, diag: number, mode: "head" | "bypass", gap: number): RunRecord {
  const slot = master === 4250 ? 142 : 141;
  const rec = newRecord(`${master}:${corner}:${diag}:${mode}:${gap}`, "perch", master, "edited", slot, { corner, diag, mode, gap });
  current = rec;
  bypassArc = mode === "bypass";
  const austin = wrestler("steve-austin").moveset;
  const slots = new Map(austin.slots), capabilities = new Set(austin.capabilities);
  const m = combatCatalog.masters.get(master)!;
  slots.set(slot, { slot, master, record: m.record, continuationSlot: null, parentSlot: null, filledBy: "stored" });
  capabilities.add(slot);
  const moveset: ResolvedMoveset = { ...austin, slots, capabilities };
  const h = rig("steve-austin", 0, moveset);
  const { preview, match, pad, actor, target } = h;
  const point = ringGeometry.corners[corner], dir = heading(bearing(point));
  // VPG's perched pelvis on the corner diagonal: the climb kinds put it 233–242 cm out per axis (corner 0).
  const along = diag * Math.SQRT2 - Math.hypot(point.x, point.z);
  preview.turnbuckle.adoptPerch(target, match, corner, { x: point.x + dir.x * along, z: point.z + dir.z * along });
  actor.body!.yaw = bearing(point);
  actor.body!.rebasePelvis({ x: target.body!.pelvis.x - dir.x * gap, z: target.body!.pelvis.z - dir.z * gap });
  if (slot === 142) target.body!.yaw += 180;
  target.body!.commitPose(true);
  actor.body!.commitPose(true);
  const record = () => rec.frames.push({ t: match.tick, a: snap(actor, true), b: snap(target, true) });
  try {
    for (let i = 0; i < 12; i++) match.update();
    record();
    pad.setInput("a", true); pad.setInput("a", false);
    let entered = -1;
    for (let i = 0; i < 420; i++) {
      match.update();
      record();
      if (entered < 0 && actor.state === 136) { entered = match.tick; rec.events.push({ tick: match.tick, event: "entry" }); }
      const done = entered >= 0 && FREE.has(actor.state) && FREE.has(target.state) && !actor.engagement;
      if ((entered < 0 && actor.state === 1 && i > 30) || done) { for (let k = 0; k < 12; k++) { match.update(); record(); } break; }
    }
    rec.outcome = { entered: entered >= 0 ? entered : null, final: [actor.state, target.state],
      final_files: [actor.body!.animation!.clip.file, target.body!.animation!.clip.file], receiver_loc: target.body!.loc.bits };
  } catch (error) {
    rec.outcome = { error: String(error) };
  }
  rec.gaps = h.gaps;
  rec.effects = preview.pairedEffects;
  bypassArc = false;
  current = null;
  return rec;
}

// ------------------------------------------------------------------------------------------------ probe

describe(`whip-perch polish probe (${PHASE})`, () => {
  it("records whip catches, hold hand-offs, perch grabs and the preload", async () => {
    if (PHASE === "proposed") applyFittedEdges();
    const inventory = throwInventory();
    const runs: RunRecord[] = [];
    const census = [0, 135].flatMap(yaw => [110, 130, 149].flatMap(gap => [0, 18].map(lateral => ({ yaw, gap, lateral }))));
    for (const row of inventory) {
      const owner = row.owners[0];
      const held = owner.slot === 88 || owner.slot === 92;
      for (const cfg of census) {
        if (held && cfg.gap < 140) continue;
        runs.push(whipRun(row, owner, cfg, false));
      }
      if (held) for (const yaw of [0, 135]) for (const lateral of [0, 18]) runs.push(whipRun(row, owner, { yaw, gap: 144, lateral }, false));
      // One full trajectory per throw for the skinned renders: the first configuration that connects.
      const ok = runs.find(r => r.master === row.throwMaster && r.outcome.entered !== null && r.outcome.entered !== undefined);
      const cfg = ok ? (ok.cfg as { yaw: number; gap: number; lateral: number }) : { yaw: 0, gap: held ? 149 : 130, lateral: 0 };
      const full = whipRun(row, owner, { ...cfg, yaw: 0 }, true);
      full.id = `full:${full.id}`;
      runs.push(full);
    }
    const perch: RunRecord[] = [];
    for (const master of PERCH_MASTERS) {
      const diags = master === 4250 ? [233.1, 236.6] : [239.9, 242.3];
      for (const corner of [0, 1, 2, 3]) for (const diag of diags) for (const mode of ["head", "bypass"] as const) {
        perch.push(perchRun(master, corner, diag, mode, 105));
      }
    }
    // Preload: every in-scope file is already in each owner's startup union (CT-D9), and the union count.
    const files = new Set<number>(), perWrestler: Record<string, number> = {};
    const scope = new Set<number>();
    for (const row of inventory) {
      for (const id of [row.catchMaster, row.throwMaster]) { const m = combatCatalog.masters.get(id)!; scope.add(m.actorFile); if (id === row.throwMaster) scope.add(m.receiverFile); }
    }
    for (const id of [3133, 3203, 3243, 3253, 3363, 3483, ...PERCH_MASTERS]) { const m = combatCatalog.masters.get(id)!; scope.add(m.actorFile); scope.add(m.receiverFile); }
    for (const { id, moveset } of singles) {
      const startup = strikeClipFiles([wrestler(moveset).moveset], combatCatalog);
      perWrestler[id] = startup.length;
      startup.forEach(f => files.add(f));
    }
    const missing = [...scope].filter(f => !files.has(f) || clipGap(f) !== null);
    const continuation = inventory.map(row => {
      const owner = row.owners[0], ms = wrestler(singles.find(s => s.id === owner.id)!.moveset).moveset;
      const move = availableAttack(ms, owner.slot + 1, combatCatalog)!;
      let end: Record<string, unknown>;
      try {
        const e = attackEnding(ms, move, clipDefinition(move.master.actorFile).endCode, clipDefinition(move.master.receiverFile).endCode, combatCatalog);
        end = { kind: e.kind, ...("actorState" in e ? { states: [e.actorState, e.receiverState] } : {}),
          ...("continuation" in e && e.continuation ? { continuation: { slot: e.continuation.slot, master: e.continuation.master.id,
            files: [e.continuation.master.actorFile, e.continuation.master.receiverFile] } } : {}), ...("slot" in e ? { slot: e.slot } : {}) };
      } catch (error) { end = { error: String(error) }; }
      return { throw: row.throwMaster, catch: row.catchMaster, owners: row.owners, record: move.record.id,
        continuation_slot: ms.slots.get(owner.slot + 1)?.continuationSlot ?? null, ending: end };
    });
    expect(runs.length).toBeGreaterThan(0);
    await writeFile(process.env.PROBE_OUT!, JSON.stringify({
      phase: PHASE, inventory: continuation, runs, perch,
      preload: { distinct_startup_files: files.size, per_wrestler: perWrestler, scope_files: [...scope].sort((a, b) => a - b), missing_or_gap: missing },
      ring: { corners: ringGeometry.corners.map(v3), posts: ringGeometry.ringside!.posts.map(p => [p.x, p.z, p.collision]),
        rope_walls: ringGeometry.walls.filter(w => w.collision === "ropes").map(w => ({ a: [w.a.x, w.a.z], b: [w.b.x, w.b.z], yMin: w.yMin, yMax: w.yMax, location: w.location })),
        mat: ringGeometry.matHeight },
    }));
  });
});
