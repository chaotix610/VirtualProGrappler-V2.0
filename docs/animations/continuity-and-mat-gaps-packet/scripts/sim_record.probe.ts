/**
 * Read-only 30 Hz simulation recorder for the continuity & mat-gaps packet (DEV-06, Part A).
 *
 * Replicates `CombatSandbox.reset()` with the strike preview loaded (seed 42 unless stated, roster rows 0-3 =
 * The Rock / Steve Austin / Undertaker / Kane at (-110, 110), (110, 110), (-110, -110), (110, -110), yaw 0,
 * speed from profile.parameters[0], legacy aki_man_2x.glb hit radii) through the shared `createMatch` bootstrap
 * (Match + StrikePreview), and replays the same virtual-pad sequences as tests/browser-combat/strike-counter.spec.ts.
 * Each committed tick records, per wrestler: state/step/frame, clip file, AnimationPlayer identity, loop/rootMotion,
 * whether a `commitPose(true)` snap happened inside the tick (previousPose is not last tick's pose array), the
 * world pose (game units), the Form L channels (pelvisRotation incl. yaw, local rotations, local translations in
 * metres), position, yaw and engagement kind. Nothing in the repository is written; JSON goes to $PROBE_OUT.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { loadStrikeClips } from "@/data/combat/strikeClips";
import type { AnimationPlayer } from "@/game/combat/animation";
import type { Vec3 } from "@/game/combat/geometry";
import { MAT_HEIGHT } from "@/game/combat/location";
import { ringGeometry } from "@/data/combat/movement";
import type { Wrestler } from "@/game/combat/Wrestler";
import { VirtualPad, type VirtualInput } from "@/game/VirtualController";
import { createMatch, prepareMatch, type PreparedMatch } from "@/ui/combat/matchBootstrap";

const OUT = process.env.PROBE_OUT ?? join(tmpdir(), "vpg-continuity-probe", "sim_recordings.json");
const HIT_RADII = "assets/characters/models/legacy/aki_man_2x.glb";
const roster = combatCatalog.wrestlers.slice(0, 4);
const bytes = async (path: string) => {
  const data = await readFile(join(process.cwd(), path));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
};

let prepared: PreparedMatch;
beforeAll(async () => {
  prepared = await prepareMatch(roster, async movesets => ({
    clips: await loadStrikeClips(movesets, combatCatalog, bytes),
    radii: await loadModelHitRadii(HIT_RADII, bytes),
  }));
});

const playerIds = new WeakMap<AnimationPlayer, number>();
let nextPlayerId = 1;
const playerId = (p: AnimationPlayer) => {
  let id = playerIds.get(p);
  if (!id) { id = nextPlayerId++; playerIds.set(p, id); }
  return id;
};
const r = (v: number, k = 1e8) => Math.round(v * k) / k;
const v3 = (p: Readonly<Vec3>, k = 1e6) => [r(p.x, k), r(p.y, k), r(p.z, k)];

interface Frame {
  tick: number; state: number; step: number; frame: number; file: number; player: number; loop: boolean; rootMotion: boolean;
  snap: boolean; engagement: string | null; position: number[]; yaw: number; poseYaw: number; previousPoseYaw: number;
  pose: number[][]; channels: { pelvisRotation: number[]; rotations: number[][]; translations: number[][] } | null;
  snapPose?: number[][];
  snapChannels?: { pelvisRotation: number[]; rotations: number[][]; translations: number[][] } | null;
}

function scenario(seed = 42n) {
  const pads = roster.map(() => new VirtualPad());
  const rows = roster.map((row, index) => ({
    profile: row.profile, moveset: row.moveset, source: pads[index],
    setup: {
      position: { ...[{ x: -110, z: 110 }, { x: 110, z: 110 }, { x: -110, z: -110 }, { x: 110, z: -110 }][index], y: MAT_HEIGHT },
      yaw: 0, speed: (row.profile.parameters[0] ?? 2) as 1 | 2 | 3, movementStyle: 0,
    },
  }));
  const { match, runtime } = createMatch(prepared, rows, seed);
  const watched = [0, 1];
  const frames = new Map<number, Frame[]>(watched.map(i => [i, []]));
  const lastPose = new Map<number, readonly Vec3[]>();
  const log: string[] = [];
  const snapshot = (w: Wrestler, snap: boolean): Frame => {
    const b = w.body!, player = b.animation!, ch = b.poseChannels;
    const out: Frame = {
      tick: match.tick, state: w.state, step: w.step, frame: w.frame, file: player.clip.file, player: playerId(player),
      loop: player.loop, rootMotion: player.rootMotion, snap, engagement: w.engagement?.kind ?? null,
      position: v3(b.position), yaw: r(b.yaw), poseYaw: r(b.poseYaw), previousPoseYaw: r(b.previousPoseYaw),
      pose: b.pose.map(p => v3(p)),
      channels: ch ? {
        pelvisRotation: ch.pelvisRotation.map(q => r(q)),
        rotations: ch.rotations.map(q => q.map(c => r(c))),
        translations: ch.translations.map(t => v3(t, 1e9)),
      } : null,
    };
    if (snap) {
      const prev = b.previousPoseChannels;
      out.snapPose = b.previousPose.map(p => v3(p));
      out.snapChannels = prev ? {
        pelvisRotation: prev.pelvisRotation.map(q => r(q)),
        rotations: prev.rotations.map(q => q.map(c => r(c))),
        translations: prev.translations.map(t => v3(t, 1e9)),
      } : null;
    }
    return out;
  };
  const record = (initial = false) => {
    for (const i of watched) {
      const w = match.wrestlers[i];
      const snap = !initial && w.body!.previousPose !== lastPose.get(i);
      frames.get(i)!.push(snapshot(w, snap));
      lastPose.set(i, w.body!.pose);
    }
  };
  const describe = () => watched.map(i => {
    const w = match.wrestlers[i], b = w.body!;
    return `P${i + 1} s${w.state} ${b.animation!.clip.file}/${w.frame}`;
  }).join(" | ");
  record(true);
  const update = async () => {
    match.update();
    for (let guard = 0; runtime.loadingMove && guard < 400; guard++) await new Promise(res => setTimeout(res, 5));
    record();
    log.push(`t${match.tick} ${describe()}${runtime.handoffReason ? ` [gap: ${runtime.handoffReason}]` : ""}`);
  };
  const step = async (n = 1) => { for (let i = 0; i < n; i++) await update(); };
  const tap = async (pad: number, input: VirtualInput) => { pads[pad].setInput(input, true); pads[pad].setInput(input, false); await update(); };
  const hold = async (pad: number, inputs: VirtualInput[], n: number) => {
    for (const k of inputs) pads[pad].setInput(k, true);
    try { await step(n); } finally { for (const k of inputs) pads[pad].setInput(k, false); }
  };
  const state = (i: number) => match.wrestlers[i].state;
  const file = (i: number) => match.wrestlers[i].body!.animation!.clip.file;
  return { match, runtime, pads, frames, log, step, tap, hold, state, file, watched };
}

type Scenario = ReturnType<typeof scenario>;
const recordings: Record<string, unknown> = {};
function save(name: string, note: string, s: Scenario) {
  recordings[name] = { note, log: s.log, frames: Object.fromEntries([...s.frames].map(([i, f]) => [`P${i + 1}`, f])) };
}

async function frontLockup(s: Scenario, { strong = false, reversal = false } = {}) {
  await s.hold(0, ["right"], strong ? 17 : 11);
  const contact = strong ? 20 : 13;
  if (strong) await s.hold(0, ["a"], 8);
  else await s.tap(0, "a");
  expect(s.state(0)).toBe(80);
  await s.step(contact - 1);
  expect([s.state(0), s.state(1), s.file(0), s.file(1)]).toEqual([81, 82, 11905, 11906]);
  for (let f = 1; f <= 6; f++) {
    if (reversal && f === 6) await s.tap(1, "r");
    else await s.step();
  }
}

it("T1 locomotion: idle 11737 -> walk -> idle -> run 11839 -> stop -> walk turn -> idle", async () => {
  const s = scenario();
  await s.step(8);
  await s.hold(0, ["right"], 16);      // walk toward Austin (focus-facing walk clips)
  await s.step(8);                      // stop: walk -> idle
  s.pads[0].setInput("down", true);     // run south (Run = C-Down)
  await s.tap(0, "cDown");
  s.pads[0].setInput("down", false);
  expect(s.state(0)).toBe(3);
  await s.step(14);
  await s.tap(0, "cDown");              // fresh Run press: immediate voluntary stop
  await s.step(10);
  await s.hold(0, ["left"], 10);        // walk away from focus (backward walk clip)
  await s.step(8);
  save("T1_locomotion", "Rock idle -> walk right -> idle -> run south (3) -> Run press stop -> walk left -> idle", s);
});

it("T1b run rebound and runner stop through 48", async () => {
  const s = scenario();
  s.pads[0].setInput("up", true);
  await s.tap(0, "cDown");
  s.pads[0].setInput("up", false);
  for (let i = 0; i < 60 && s.state(0) !== 1; i++) {
    if (s.state(0) === 4 && !s.log.at(-1)!.includes("s4")) { /* first rebound tick */ }
    await s.step();
    if (i === 30) await s.tap(0, "cDown");
  }
  await s.step(6);
  save("T1b_run_rebound", "Rock runs north into the ropes (rebound 4) then a Run press stops him", s);
});

it("T2a weak strike -> hit reaction -> standing stun -> recovery -> 48 -> 1", async () => {
  const s = scenario();
  await s.hold(0, ["right"], 21);
  await s.tap(0, "b");
  for (let i = 0; i < 160 && !(s.state(1) === 1 && i > 20); i++) await s.step();
  await s.step(4);
  save("T2a_strike_stun", "Rock weak strike 172 hits idle Austin: reaction -> stun -> recovery -> 48 -> 1", s);
});

it("T2b parry 180 -> automatic Austin Punch 188 -> Rock doubled over 51 -> 12563 -> 48 -> 1", async () => {
  const s = scenario();
  await s.hold(0, ["right"], 21);
  await s.tap(0, "b");
  await s.step(6);
  s.pads[1].setInput("r", true);
  await s.step(2);
  s.pads[1].setInput("r", false);
  expect([s.state(0), s.state(1)]).toEqual([101, 100]);
  for (let i = 0; i < 200 && !(s.state(0) === 1 && i > 30); i++) await s.step();
  await s.step(4);
  save("T2b_parry_punch_stun51", "Rock 172 -> Austin parry 180 -> automatic slot 188 -> Rock 51 -> recovery -> 48 -> 1", s);
});

it("T2c staged standing stun 50 (12556 loop -> 12557) -> 48 -> 1", async () => {
  const s = scenario();
  await s.step(4);
  // Staged entry: the preview's own type-2 stun timer and state 50; every later update is the real recovery handler.
  (s.runtime as unknown as { timers: { startStun(w: Wrestler, o: { type: number }): void } }).timers.startStun(s.match.wrestlers[1], { type: 2 });
  s.match.setState(s.match.wrestlers[1], 50);
  for (let i = 0; i < 200 && s.state(1) !== 1; i++) await s.step();
  await s.step(4);
  save("T2c_stun50", "staged state 50 on Austin (type-2 stun timer) -> 12556 waiting loop -> 12557 -> 48 12519 -> 1 11737", s);
});

it("T3 knockdown -> 49 lying 12877 -> two-phase 79 (12153 -> 12157) -> 48 -> 1", async () => {
  const s = scenario();
  await frontLockup(s, { strong: true });
  s.pads[0].setInput("down", true);
  await s.tap(0, "b");
  s.pads[0].setInput("down", false);
  await s.step(1);
  expect([s.file(0), s.file(1)]).toEqual([13539, 13540]);
  for (let i = 0; i < 300 && !(s.state(1) === 1); i++) await s.step();
  await s.step(4);
  save("T3_knockdown_getup", "strong front lock-up -> Rock move 13539/13540 -> Austin 49 -> 79 two-phase -> 48 -> 1", s);
});

it("T4a front lock-up -> front grapple 13201/13202 -> 48 / 49 -> 79", async () => {
  const s = scenario();
  await frontLockup(s);
  await s.tap(0, "a");
  await s.step(1);
  expect([s.file(0), s.file(1)]).toEqual([13201, 13202]);
  for (let i = 0; i < 160 && !(s.state(0) === 1 && s.state(1) === 1); i++) await s.step();
  await s.step(4);
  save("T4a_lockup_move", "weak front lock-up 11905/11906 -> A headlock-and-punch 13201/13202 -> releases", s);
});

it("T4b front lock-up -> R break-off 11907/11908 -> 48/48 -> 1/1", async () => {
  const s = scenario();
  await frontLockup(s);
  await s.tap(0, "r");
  expect([s.file(0), s.file(1)]).toEqual([11907, 11908]);
  for (let i = 0; i < 60 && !(s.state(0) === 1 && s.state(1) === 1); i++) await s.step();
  await s.step(4);
  save("T4b_lockup_breakoff", "weak front lock-up 11905/11906 -> R break-off 11907/11908 -> 48/48 -> 1/1", s);
});

it("T4c t9 front reversal role swap 13397/13398 -> 13402/13401", async () => {
  const s = scenario(7n);
  await frontLockup(s, { reversal: true });
  await s.tap(0, "b");
  await s.step(1);
  expect([s.file(0), s.file(1)]).toEqual([13397, 13398]);
  for (let i = 0; i < 200 && !(s.state(0) === 1 && s.state(1) === 1) && !s.runtime.handoffReason; i++) await s.step();
  await s.step(4);
  save("T4c_t9_swap", "seed 7: front lock-up with Austin's R on positioning update 6 -> B move 13397/13398 -> t9 swap", s);
});

it("T5 reviewed clothesline counter 15020/15021 -> 15022/15023 (accepted authored jump, unchanged)", async () => {
  const s = scenario();
  await s.hold(0, ["right"], 21);
  s.pads[0].setInput("b", true);
  await s.step(7);
  s.pads[0].setInput("a", true);
  await s.step(1);
  s.pads[0].setInput("a", false);
  s.pads[0].setInput("b", false);
  expect([s.state(0), s.file(0)]).toEqual([35, 15030]);
  await s.step(14);
  s.pads[1].setInput("r", true);
  await s.step(2);
  s.pads[1].setInput("r", false);
  expect([s.state(0), s.state(1), s.file(0), s.file(1)]).toEqual([101, 100, 15021, 15020]);
  await s.step(34);
  expect([s.file(0), s.file(1)]).toEqual([15023, 15022]);
  for (let i = 0; i < 80 && !(s.state(0) === 1 && s.state(1) === 1) && !s.runtime.handoffReason; i++) await s.step();
  await s.step(4);
  save("T5_counter_15021_15023", "Rock strong A+B 15030 -> Austin R counter 15020/15021 -> hold 15022/15023 -> rope break", s);
});

it("T6 ring -> apron -> floor -> slide-in transit (110/111/155)", async () => {
  const s = scenario();
  s.pads[0].setInput("up", true);
  await s.step(30);
  await s.tap(0, "cUp");
  s.pads[0].setInput("up", false);
  expect([s.state(0), s.file(0)]).toEqual([110, 12109]);
  await s.step(57);
  await s.hold(0, ["right"], 4);
  await s.step(1);
  s.pads[0].setInput("up", true);
  await s.tap(0, "cUp");
  s.pads[0].setInput("up", false);
  expect([s.state(0), s.file(0)]).toEqual([110, 12128]);
  await s.step(27);
  s.pads[0].setInput("down", true);
  s.pads[0].setInput("cDown", true);
  for (let i = 0; i < 9 && s.state(0) !== 155; i++) await s.step();
  s.pads[0].setInput("cDown", false);
  s.pads[0].setInput("down", false);
  expect([s.state(0), s.file(0)]).toEqual([155, 11853]);
  await s.step(40);
  save("T6_ring_transit", "Rock C-Up ring -> apron (12109 -> 12110 continueWith) -> 11745 -> apron -> floor 12128 -> slide-in 11853 -> 48 -> 1", s);
});

it("writes the recordings", () => {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({
    generator: "docs/animations/continuity-and-mat-gaps-packet/scripts/sim_record.probe.ts",
    units: { pose: "game units (cm), world", channels: "pelvisRotation = q_yaw(yaw) x r_clip(pelvis); rotations local; translations metres local" },
    hitRadii: HIT_RADII,
    geometry: {
      matHeight: ringGeometry.matHeight, corners: ringGeometry.corners,
      ropeWalls: ringGeometry.walls.map(w => ({ id: w.id, a: w.a, b: w.b, normal: w.normal, yMin: w.yMin, yMax: w.yMax, location: w.location })),
    },
    recordings,
  }) + "\n");
  for (const [name, rec] of Object.entries(recordings)) console.log(`${name}: ${(rec as { log: string[] }).log.length} ticks`);
});
