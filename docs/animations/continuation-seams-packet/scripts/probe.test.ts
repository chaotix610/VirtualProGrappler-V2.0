/**
 * Continuation-seams packet engine probe (read-only; never edits src/, tests/ or data/).
 *
 *   CS_OUT=<work>/probe.json [CS_CONTRACT=<work>/proposed.json] \
 *     npx vitest run --config docs/animations/continuation-seams-packet/scripts/vitest.probe.config.mts
 *
 * Plays the real StrikePreview / StrikeCombat / PairedMoves / Mat code and records, at every state or clip change and
 * at the first hold-loop wraps, how far the drawn joints of both wrestlers step in one update (cm):
 *   edges         every hold/pin continuation the 23 playable wrestlers can reach, from the opener to the release;
 *   reversals     the eight fixed ground reversals, from the 70/71 kneel of a human attacker to 48/49;
 *   openers       every ground opener of the 23 wrestlers (236..250, 155..158) and how it ends;
 *   certificates  a hash of the CPU certificates of all 23 x 23 pairs.
 * With CS_CONTRACT the same code runs with the spec's edits applied in memory (contract.mts).
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, it } from "vitest";
import { clipDefinition, clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { ringGeometry } from "@/data/combat/movement";
import { SINGLES_INVENTORY, singlesRosterRecord } from "@/data/combat/singlesRoster";
import { slotDefinitions } from "@/data/combat/slots";
import { loadStrikeClips, strikeClipFiles } from "@/data/combat/strikeClips";
import type { StrikeClipLibrary } from "@/data/combat/strikeClips";
import { availableAttack } from "@/game/combat/attackSelection";
import { wallPush, wallSphere } from "@/game/combat/collision";
import { rotate } from "@/game/combat/geometry";
import type { Vec3 } from "@/game/combat/geometry";
import { Match } from "@/game/combat/Match";
import { attackEnding, ContinuationResolutionError } from "@/game/combat/moveEndings";
import { reversalVariantOffset } from "@/game/combat/reversalRules";
import type { CombatSpirit } from "@/game/combat/spirit";
import type { Wrestler } from "@/game/combat/Wrestler";
import { VirtualPad } from "@/game/VirtualController";
import { buildHostCapabilityCertificate } from "@/ui/combat/matchBootstrap";
import { StrikePreview } from "@/ui/combat/strikePreview";

const bytes = async (path: string) => {
  const b = await readFile(new URL(`../../../../${path}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const range = (a: number, b: number, by = 1) => Array.from({ length: Math.floor((b - a) / by) + 1 }, (_, i) => a + i * by);
// Reachable paired slots (giant159-kc-followup-packet §4 families): lock-up, back, turnbuckle and apron tables, the
// back/apron counters, giant fallbacks, strike counters and the outside substitutions.
const REACHABLE = [...range(1, 64), 70, ...range(73, 81), 84, 85, ...range(108, 128), ...range(130, 138), ...range(145, 152),
  154, ...range(159, 162), ...range(180, 185), ...range(187, 203, 2), ...range(287, 291)];
// REVERSALS §4.2: tables whose reversible base swaps into a derived variant (+1..+4).
const SWAP_BASES = new Set([...range(5, 60, 5), 108, 113, 118, 123, 130, 132, 134, 136, 159]);
let clips: StrikeClipLibrary, radii: readonly number[];
const record = new Map(SINGLES_INVENTORY.map(e => [e.id, singlesRosterRecord(e.id)]));
interface Edge { parent: [number, number]; files: [number, number]; kind: string; name: string; owners: string[]; slots: [number, number][] }
const edges = new Map<string, Edge>();
beforeAll(async () => {
  const styles = [...new Set([...record.values()].map(w => w.profile.parameters[1] ?? 0))];
  for (const { id } of SINGLES_INVENTORY) {
    const { moveset } = record.get(id)!;
    const selected = new Set(range(1, 162).filter(slot => SWAP_BASES.has(slot)).flatMap(slot => {
      const move = availableAttack(moveset, slot, combatCatalog);
      return move?.record.reversible ? styles.map(style => slot + 1 + reversalVariantOffset(slot, move.record.id, style, combatCatalog.reversalVariants)) : [];
    }));
    const derived = (slot: number) => slotDefinitions.get(slot)?.fill === "derived" && slot <= 162;
    const queue = REACHABLE.filter(slot => !derived(slot) || selected.has(slot) || [84, 85, 148, 152, 162].includes(slot)), seen = new Set<number>();
    for (let slot = queue.shift(); slot !== undefined; slot = queue.shift()) {
      if (seen.has(slot)) continue;
      seen.add(slot);
      const move = availableAttack(moveset, slot, combatCatalog);
      if (!move || clipGap(move.master.actorFile) || clipGap(move.master.receiverFile)) continue;
      let end;
      try { end = attackEnding(moveset, move, clipDefinition(move.master.actorFile).endCode, clipDefinition(move.master.receiverFile).endCode, combatCatalog); }
      catch (error) { if (error instanceof ContinuationResolutionError) continue; throw error; }
      // A counter or record link keeps the paired route; a link into 236..251 takes the ground path (GG-D2).
      if ("slot" in end && end.slot <= 291) queue.push(end.slot);
      if ((end.kind !== "hold" && end.kind !== "pin") || !end.continuation) continue;
      const c = end.continuation.master, key = `${move.master.actorFile}-${c.actorFile}`;
      const row = edges.get(key) ?? { parent: [move.master.actorFile, move.master.receiverFile], files: [c.actorFile, c.receiverFile],
        kind: end.kind === "pin" ? "pin" : end.actorState === 74 ? "pinHold" : "hold", name: move.record.name, owners: [], slots: [] } as Edge;
      if (!row.owners.includes(id)) row.owners.push(id);
      if (!row.slots.some(([a, b]) => a === slot && b === end.continuation!.slot)) row.slots.push([slot, end.continuation.slot]);
      edges.set(key, row);
    }
  }
  const cast = [...record.values()].map(w => w.moveset);
  [clips, radii] = await Promise.all([loadStrikeClips(cast, combatCatalog, bytes), loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: 0.01 }, bytes)]);
  await clips.load([...edges.values()].flatMap(e => [...e.parent, ...e.files]));
});
const placement = (file: number) => {
  const p = combatCatalog.clip(file).placement;
  if (!p) throw new Error(`File ${file} lacks paired placement`);
  return p;
};
const r = (v: number) => Math.round(v * 100) / 100;
const step = (a: readonly Vec3[], b: readonly Vec3[]) => {
  const d = a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y, p.z - b[i].z));
  return { mean: r(d.reduce((s, v) => s + v, 0) / d.length), max: r(Math.max(...d)), pelvis: r(Math.hypot(a[0].x - b[0].x, a[0].z - b[0].z)) };
};

function ringClearance(wrestler: Wrestler) {
  const body = wrestler.body!;
  const sphere = wallSphere(body.position, body.joints, 0);
  const walls = ringGeometry.walls.map(wall => {
    const clearance = Math.min(...body.pose.map(joint =>
      (joint.x - wall.a.x) * wall.normal.x + (joint.z - wall.a.z) * wall.normal.z));
    const push = wallPush(sphere, wall);
    return { wall: wall.id, joint_clearance_cm: r(clearance), sphere_push_cm: r(push ? Math.hypot(push.x, push.z) : 0) };
  });
  return {
    pelvis_xz_cm: [r(body.pelvis.x), r(body.pelvis.z)],
    joint_clearance_cm: Math.min(...walls.map(wall => wall.joint_clearance_cm)),
    sphere_push_cm: Math.max(...walls.map(wall => wall.sphere_push_cm)),
  };
}
const out: Record<string, unknown> = {};
afterAll(async () => {
  if (process.env.CS_CONTRACT) {
    const { edits, testEdits } = await import("./contract.mts");
    out.contract = { edits, testEdits };
  }
  if (process.env.CS_OUT) await writeFile(process.env.CS_OUT, JSON.stringify(out, null, 1));
});

const the = (id: string) => record.get(id) ?? combatCatalog.wrestlers.find(w => w.profile.id === id)!;
function host(members: readonly { profile: unknown; moveset: unknown }[], load = clips.load) {
  const preview = new StrikePreview(clips, () => radii, placement, load, { directed: true, refereeCount: () => 0 });
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = members.map(() => new VirtualPad());
  const players = members.map((w, i) => match.addWrestler({ source: pads[i], profile: w.profile as never, moveset: w.moveset as never, state: 1,
    regions: preview.regions, body: { position: { x: 0, y: 90, z: i * 66 }, yaw: i * 180, speed: 2, movementStyle: 0 } }));
  preview.motion.initializeFocus(match);
  return { preview, match, pads, players };
}

/** Play until both leave the pair (or the preview stops), logging changes and optionally tracing every update. */
async function play(h: ReturnType<typeof host>, limit: number, until: (u: number) => boolean, before?: (u: number) => void, trace = false) {
  const { preview, match, players } = h, log: unknown[] = [];
  const frames: unknown[] = [];
  const traceFrame = (update: number, previous: readonly (readonly Vec3[])[]) => ({
    update,
    members: players.map((wrestler, i) => ({
      state: wrestler.state, file: wrestler.body!.animation!.clip.file, frame: wrestler.body!.animation!.frame,
      step_cm: step(previous[i], wrestler.body!.pose), ...ringClearance(wrestler),
    })),
  });
  const look = () => ({ pose: players.map(w => w.body!.pose), st: players.map(w => w.state), fl: players.map(w => w.body!.animation!.clip.file), yaw: players.map(w => w.body!.yaw) });
  let was = look(), wraps = 0, far = 0;
  if (trace) frames.push(traceFrame(-1, was.pose));
  for (let u = 0; u < limit; u++) {
    for (let spin = 0; preview.loadingMove && spin < 2000; spin++) await new Promise(resolve => setTimeout(resolve, 1));
    before?.(u);
    match.update();
    const now = look();
    if (trace) frames.push(traceFrame(u, was.pose));
    const changed = now.fl.some((f, i) => f !== was.fl[i]) || now.st.some((v, i) => v !== was.st[i]);
    const looped = !changed && now.st[0] >= 68 && now.st[0] <= 75 && players[0].frame === 0 && wraps++ < 2;
    if (changed || looped || preview.handoff !== null) {
      log.push({ u, event: changed ? "change" : looped ? "wrap" : "stop", from: [was.st, was.fl], to: [now.st, now.fl],
        step: now.pose.map((p, i) => step(was.pose[i], p)), turn: now.yaw.map((v, i) => r(v - was.yaw[i])) });
    }
    far = Math.max(far, ...now.pose.flat().map(p => Math.max(Math.abs(p.x), Math.abs(p.z))));
    was = now;
    if (preview.handoff !== null || until(u)) break;
  }
  return { log, reason: preview.handoffReason, far: r(far), ...(trace && { frames }) };
}

it("plays every reachable continuation edge", async () => {
  const rows: unknown[] = [];
  for (const e of edges.values()) {
    const owner = record.get(e.owners[0])!, slot = e.slots.find(([s]) => availableAttack(owner.moveset, s, combatCatalog)?.master.actorFile === e.parent[0])![0];
    const h = host([owner, the("the-rock")]), [a, b] = h.players, counter = slot >= 180 && slot <= 203;
    h.preview.combat.counters.moves.start(a, slot, a, b, h.match, counter ? 100 : 85, counter ? 101 : 86, undefined, counter ? "counter" : "move");
    rows.push({ ...e, slot, ...await play(h, 700, () => a.state < 60 && a.state !== 1) });
  }
  out.edges = rows;
  // 57 edges outside the ground path (GP-D6) and one link into slot 236.
  expect(rows).toHaveLength(58);
});

// End code of the lying pose (46 face up, 47 face down, 44 sitting, 45 all fours) and the attacker's side.
const GROUND: readonly (readonly [slot: number, code: number, z: number])[] = [
  [236, 46, -70], [238, 47, 70], [240, 46, 70], [242, 47, -70], [244, 44, -70], [246, 45, 70], [248, 44, 70], [250, 45, -70]];
function kneel(h: ReturnType<typeof host>, code: number, z: number, yaw: number, at = { x: 0, z: 0 }) {
  const [a, b] = h.players;
  const offset = rotate({ x: 0, y: 0, z }, yaw);
  Object.assign(a.body!.position, { x: at.x + offset.x, y: 90, z: at.z + offset.z });
  a.body!.yaw = yaw + (z < 0 ? 0 : 180);
  Object.assign(b.body!.position, { x: at.x, y: 90, z: at.z });
  b.body!.yaw = yaw;
  b.setEndPosture(code);
  h.match.setState(b, 49);
  h.preview.timers.extendGetUp(b, 4000);
  return h.preview.mat.requestGroundGrapple(a, b, h.match);
}
const free = (w: Wrestler) => w.engagement === null && w.state < 60;

it("plays every fixed ground reversal from the kneel", async () => {
  const rows: unknown[] = [];
  for (const [slot, code, z] of GROUND) for (const [yaw, at] of [[0, { x: 0, z: 0 }], [90, { x: 0, z: 0 }], [0, { x: 0, z: 150 }], [180, { x: 0, z: 150 }]] as const) {
    const load = async (files: readonly number[]) => { fetched.push(...files); await clips.load(files); };
    const fetched: number[] = [];
    const h = host([the("steve-austin"), the("the-rock")], load as typeof clips.load), [a, b] = h.players;
    const started = kneel(h, code, z, yaw, at), roll = h.match.rng.roll;
    const anchor = { x: b.body!.pelvis.x, z: b.body!.pelvis.z };
    let travel = 0;
    // The defender taps L on the ninth update of the kneel and wins the roll.
    const row = await play(h, 400, u => { travel = Math.max(travel, ...[a, b].flatMap(w => w.body!.pose.map(p => Math.hypot(p.x - anchor.x, p.z - anchor.z)))); return u > 12 && free(a) && free(b); },
      u => { h.pads[1].setInput("l", u === 8); h.match.rng.roll = u === 8 ? () => true : roll; }, true);
    rows.push({ slot: slot + 1, yaw, at: [at.x, at.z], started, fetched, travel: r(travel), end: [a.state, b.state], ...row });
  }
  out.reversals = rows;
  expect(rows).toHaveLength(32);
});

it("plays every ground opener of the 23 wrestlers", async () => {
  const rows: unknown[] = [], seen = new Map<string, { owners: string[] }>();
  for (const [id, owner] of record) for (const [slot, code, z] of GROUND) for (const special of slot < 244 ? [false, true] : [false]) {
    const used = special ? 155 + (slot - 236) / 2 : slot, move = availableAttack(owner.moveset, used, combatCatalog);
    if (!move) continue;
    const key = `${move.master.actorFile}`, row = seen.get(key);
    if (row) { if (!row.owners.includes(id)) row.owners.push(id); continue; }
    const h = host([owner, the("the-rock")]), [a, b] = h.players;
    const entry = { files: [move.master.actorFile, move.master.receiverFile], name: move.record.name, slot: used, owners: [id] };
    seen.set(key, entry);
    if (special) (h.preview as unknown as { spirit: CombatSpirit }).spirit.startSpecial(a, true);
    kneel(h, code, z, 0);
    rows.push(Object.assign(entry, await play(h, 900, u => u > 12 && free(a) && free(b))));
  }
  out.openers = rows;
  expect(rows.length).toBeGreaterThan(30);
});

it("hashes the 529 CPU certificates", () => {
  const ids = [...record.keys()], files = new Map(ids.map(id => [id, strikeClipFiles([record.get(id)!.moveset], combatCatalog)]));
  const hash = createHash("sha256"), ground: Record<string, number[]> = {};
  for (const actor of ids) for (const opponent of ids) {
    const loaded = new Set([...files.get(actor)!, ...files.get(opponent)!]);
    const get = (file: number) => { if (!loaded.has(file)) throw new Error(`Animation file ${file} is not in this pair's startup union`); return clips.get(file); };
    const certificate = buildHostCapabilityCertificate(record.get(actor)!, [record.get(opponent)!], {
      clips: { get }, directed: true, pinSupported: true, pinHoldReleaseSupported: true, submissionCrawlSupported: true });
    ground[actor] = certificate.groundOpeners.map(o => o.slot).sort((x, y) => x - y);
    expect(certificate.defense.groundRoll).toBe(false);
    hash.update(`${actor}>${opponent}:${JSON.stringify(certificate, (_, v) => v instanceof Map ? [...v] : v instanceof Set ? [...v] : v)}\n`);
  }
  const startup = [...new Set([...files.values()].flat())].sort((x, y) => x - y);
  const reversals = new Set([16037, 16039, 16163, 16165, 16514, 16516, 17316, 17320].flatMap(file => [file, file + 1]));
  out.certificates = { pairs: ids.length ** 2, sha256: hash.digest("hex"), ground, startup_files: startup.length,
    reversal_files_at_startup: startup.filter(file => reversals.has(file)) };
});
