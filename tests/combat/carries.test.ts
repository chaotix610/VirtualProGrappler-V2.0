import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition, clipGap } from "../../src/data/combat/animations";
import { CARRIES, CARRY_TIMEOUT_UPDATES } from "../../src/data/combat/carries";
import { combatCatalog } from "../../src/data/combat/catalog";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import { singlesRosterRecord } from "../../src/data/combat/singlesRoster";
import { loadStrikeClips, strikeClipFiles } from "../../src/data/combat/strikeClips";
import type { StrikeClipLibrary } from "../../src/data/combat/strikeClips";
import type { ClipLibrary } from "../../src/game/combat/animation";
import { availableAttack } from "../../src/game/combat/attackSelection";
import type { CarryDefinition } from "../../src/game/combat/carries";
import { legalActions } from "../../src/game/combat/cpu/actions";
import type { MemberFacts, PerceptionFacts } from "../../src/game/combat/cpu/types";
import { angleDifference, bearing, distance, heading, rotate } from "../../src/game/combat/geometry";
import type { Vec2 } from "../../src/game/combat/geometry";
import { MAT_HEIGHT } from "../../src/game/combat/location";
import { speedLevel } from "../../src/game/combat/locomotion";
import { Match } from "../../src/game/combat/Match";
import { inTransition } from "../../src/game/combat/transitions";
import { STATE } from "../../src/game/combat/types";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import type { ResolvedMoveset } from "../../src/data/combat/types";
import { VirtualPad } from "../../src/game/VirtualController";
import { buildHostCapabilityCertificate } from "../../src/ui/combat/matchBootstrap";
import { StrikePreview } from "../../src/ui/combat/strikePreview";

// HANDLING-STATES-SPEC §9: the 89/90 carry loop and arrival finish for records 188, 190 and 206.
const OWNERS = [
  ["andre-the-giant", 30, 293, 188], ["big-boss-man", 35, 297, 188], ["buh-buh-ray-dudley", 35, 296, 188],
  ["cactus-jack", 35, 295, 188], ["d-lo-brown", 35, 298, 188], ["d-von-dudley", 35, 295, 188],
  ["bradshaw", 35, 297, 190], ["essa-rios", 30, 295, 206],
] as const;
/** The record → [owner, slot, D-pad] used for the flow tests. */
const PICKS = {
  188: ["big-boss-man", 35, "up"],
  190: ["bradshaw", 35, "up"],
  206: ["essa-rios", 30, "left"],
} as const;
type CarryRecord = keyof typeof PICKS;
const OPPONENT = "steve-austin";
const CARRY_FILES = [...CARRIES.values()].flatMap(c => [...c.loop, ...c.finish]);

const bytes = async (path: string) => {
  const data = await readFile(new URL(`../../${path}`, import.meta.url));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
};
let clips: StrikeClipLibrary;
beforeAll(async () => {
  const ids = [...new Set([...OWNERS.map(([id]) => id), OPPONENT])];
  clips = await loadStrikeClips(ids.map(id => singlesRosterRecord(id).moveset), combatCatalog, bytes);
}, 60_000);

interface Start { readonly x?: number; readonly z?: number; readonly yaw?: number }
function setup(actorId: string, { x = 0, z = 0, yaw = 0 }: Start = {}, options: {
  receiverId?: string; load?: (files: readonly number[]) => Promise<void>; moveset?: ResolvedMoveset;
  /** The defender's style (profile parameter 1), which selects the reversal variant. */
  receiverStyle?: number;
} = {}) {
  const preview = new StrikePreview(clips, () => Array(19).fill(0), file => clipDefinition(file).placement!, options.load ?? clips.load);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const opponent = singlesRosterRecord(options.receiverId ?? OPPONENT);
  const parameters = [...opponent.profile.parameters];
  if (options.receiverStyle !== undefined) parameters[1] = options.receiverStyle;
  const entries = [singlesRosterRecord(actorId), { ...opponent, profile: { ...opponent.profile, parameters } }];
  const aim = heading(yaw);
  const [actor, receiver] = entries.map((entry, i) => match.addWrestler({
    ...entry, ...(i === 0 && options.moveset ? { moveset: options.moveset } : {}),
    source: pads[i], regions: preview.regions, state: 1,
    body: { position: { x: x + aim.x * i * 74, y: MAT_HEIGHT, z: z + aim.z * i * 74 }, yaw: yaw + i * 180, speed: 2, movementStyle: 0 },
  }));
  preview.motion.initializeFocus(match);
  const draw = vi.spyOn(match.rng, "draw").mockReturnValue(999);
  const tick = (n = 1) => { for (let i = 0; i < n; i++) match.update(); };
  const wait = async () => {
    for (let i = 0; i < 200 && preview.loadingMove; i++) await new Promise(resolve => setTimeout(resolve, 2));
    expect(preview.loadingMove).toBe(false);
  };
  return { preview, match, pads, actor, receiver, tick, wait, draw };
}
type Fixture = ReturnType<typeof setup>;
const file = (w: Wrestler) => w.body!.animation!.clip.file;

/** A real strong front grab: hold A until the lock-up connects. */
function grab(s: Fixture) {
  s.pads[0].setInput("a", true);
  s.tick(9);
  s.pads[0].setInput("a", false);
  for (let i = 0; i < 24 && s.actor.state === 80; i++) s.tick();
  expect([s.actor.state, s.receiver.state], s.preview.handoffReason ?? "grab did not connect").toEqual([81, 82]);
  s.tick(6);
  return s.actor.engagement!;
}

/** D-pad + A in the strong front lock-up. */
function pick(s: Fixture, direction: "up" | "left") {
  s.pads[0].setInput(direction, true);
  s.pads[0].setInput("a", true);
  s.pads[0].setInput("a", false);
  s.tick();
  s.pads[0].setInput(direction, false);
}

interface Sample {
  readonly tick: number;
  readonly states: readonly [number, number];
  readonly files: readonly [number, number];
  readonly frames: readonly [number, number];
  readonly phase: "loop" | "finish" | null;
  readonly updates: number | null;
  readonly trigger: number | null;
  readonly corner: number | null;
  readonly position: { readonly x: number; readonly z: number };
  readonly yaw: number;
  readonly receiver: { readonly x: number; readonly z: number };
  readonly receiverYaw: number;
  readonly pelvis: readonly [Vec2, Vec2];
  readonly protected: readonly [boolean, boolean];
}
function sample(s: Fixture): Sample {
  const a = s.actor.body!, b = s.receiver.body!, snap = s.preview.carries.snapshot(s.actor);
  return {
    tick: s.match.tick, states: [s.actor.state, s.receiver.state], files: [file(s.actor), file(s.receiver)],
    frames: [s.actor.frame, s.receiver.frame], phase: snap?.phase ?? null, updates: snap?.updates ?? null,
    trigger: snap?.triggerDistanceCm ?? null, corner: snap?.corner ?? null,
    position: { x: a.position.x, z: a.position.z }, yaw: a.yaw, receiver: { x: b.position.x, z: b.position.z }, receiverYaw: b.yaw,
    pelvis: [{ x: a.pelvis.x, z: a.pelvis.z }, { x: b.pelvis.x, z: b.pelvis.z }],
    protected: [inTransition(s.actor), inTransition(s.receiver)],
  };
}
/** Play until the actor leaves the carry (or the update budget runs out). */
function play(s: Fixture, limit = 600): Sample[] {
  const trace = [sample(s)];
  for (let i = 0; i < limit && !(trace.length > 1 && ![85, STATE.CARRYING].includes(s.actor.state)); i++) {
    s.tick();
    trace.push(sample(s));
  }
  return trace;
}
async function carry(record: CarryRecord, start: Start = {}, options: Parameters<typeof setup>[2] = {}) {
  const [id, , direction] = PICKS[record];
  const s = setup(id, start, options);
  const pair = grab(s);
  pick(s, direction);
  await s.wait();
  return { s, pair };
}
const phases = (trace: readonly Sample[]) => trace.map(row => `${row.states[0]}/${row.states[1]}${row.phase ? ` ${row.phase}` : ""}`)
  .filter((row, i, rows) => i === 0 || rows[i - 1] !== row);
/** The independent HS-D7 ray: actor pelvis along its loop facing to the first ring wall. */
function rayToWall(from: Vec2, direction: number): number {
  const along = heading(direction);
  return Math.min(...ringGeometry.walls.map(wall => {
    const approach = -(along.x * wall.normal.x + along.z * wall.normal.z);
    const clearance = (from.x - wall.a.x) * wall.normal.x + (from.z - wall.a.z) * wall.normal.z;
    return approach > 0 ? Math.max(0, clearance) / approach : Infinity;
  }));
}

describe("HS data", () => {
  it("defines exactly the three playable carries with the spec table values", () => {
    const row = (c: CarryDefinition) => [c.record, c.continuationRecord, c.destination, c.loop, c.finish,
      [c.placement.translation.x, c.placement.translation.y, c.placement.translation.z, c.placement.yaw],
      c.triggerCm, c.speed, [c.endCodes.actor, c.endCodes.receiver]];
    expect([...CARRIES.keys()]).toEqual([188, 190, 206]);
    expect([...CARRIES.values()].map(row)).toEqual([
      [188, 189, "ropes", [13477, 13478], [13479, 13480], [-25.2, 0, -22.0, 176.48], 58.7, "walk", [0, 24]],
      [190, 191, "ropes", [13467, 13468], [13469, 13470], [25.8, 0, -58.4, -176.26], 123.1, "run", [0, 46]],
      [206, 207, "corner", [13487, 13488], [13489, 13490], [-2.2, 0, -161.3, -170.36], 217.7, "run", [0, 3]],
    ]);
    expect(CARRY_TIMEOUT_UPDATES).toBe(300);
    for (const c of CARRIES.values()) {
      const record = combatCatalog.records.get(c.record)!;
      expect(record.flags & 0x1800).toBe(c.destination === "ropes" ? 0x800 : 0x1000);
      expect(Boolean(record.flags & 0x10000)).toBe(c.speed === "run");
    }
  });

  it("resolves every loop and finish file in the catalog with the fitted placement", () => {
    for (const c of CARRIES.values()) {
      for (const file of [...c.loop, ...c.finish]) {
        expect(clipGap(file), String(file)).toBeNull();
        expect(clipDefinition(file).length).toBeGreaterThan(0);
      }
      for (const receiver of [c.loop[1], c.finish[1]]) {
        const placement = clipDefinition(receiver).placement!;
        expect([placement.status, placement.yaw]).toEqual(["likely", c.placement.yaw]);
        for (const axis of ["x", "y", "z"] as const) expect(placement.translation[axis]).toBeCloseTo(c.placement.translation[axis], 9);
      }
    }
  });

  it.each(OWNERS)("resolves %s slot %i to continuation slot %i (record %i)", (id, slot, continuation, record) => {
    const { moveset } = singlesRosterRecord(id);
    const lift = availableAttack(moveset, slot, combatCatalog)!;
    expect(lift.record.id).toBe(record);
    expect(moveset.slots.get(slot)?.continuationSlot).toBe(continuation);
    const loop = availableAttack(moveset, continuation, combatCatalog)!;
    const definition = CARRIES.get(record)!;
    expect([loop.record.id, loop.master.actorFile, loop.master.receiverFile])
      .toEqual([definition.continuationRecord, ...definition.loop]);
  });
});

describe("HS flow", () => {
  it("plays Big Boss Man's slot 35 as 81/82 → 85/86 → 89/90 loop → 89/90 finish → 48/49", async () => {
    const s = setup("big-boss-man");
    const pair = grab(s);
    pick(s, "up");
    await s.wait();
    const trace = play(s);
    expect(phases(trace)).toEqual(["81/82", "85/86", "89/90 loop", "89/90 finish", "48/49"]);
    expect(trace.find(row => row.states[0] === 85)?.files).toEqual([13475, 13476]);
    expect(trace.find(row => row.phase === "loop")?.files).toEqual([13477, 13478]);
    expect(trace.find(row => row.phase === "finish")?.files).toEqual([13479, 13480]);
    expect(s.preview.handoffReason).toBeNull();
    expect(s.preview.namedGap()).toBeNull();
    expect(pair.kind).toBe("carry");
    // HS-D5: the PK-D5 re-base keeps the pelvis continuous across the lift → loop handoff.
    const handoff = trace.findIndex(row => row.states[0] === STATE.CARRYING);
    expect(distance(trace[handoff].pelvis[0], trace[handoff - 1].pelvis[0])).toBeLessThanOrEqual(5);
    expect(distance(trace[handoff].pelvis[1], trace[handoff - 1].pelvis[1])).toBeLessThanOrEqual(5);
    // HS-D12: committed for the whole loop and finish.
    for (const row of trace.filter(row => row.states[0] === STATE.CARRYING)) expect(row.protected).toEqual([true, true]);
  });

  it.each([188, 190, 206] as const)("travels %i at the actor's MOVEMENT speed with the receiver held in placement", async record => {
    const { s } = await carry(record);
    const definition = CARRIES.get(record)!, body = s.actor.body!;
    const level = speedLevel(body.speed, body.leg, body.special);
    const speed = (definition.speed === "run" ? movementData.run : movementData.toward)[level];
    expect(s.preview.carries.speed(s.actor, definition)).toBe(speed);
    const trace = play(s);
    const loop = trace.filter(row => row.phase === "loop");
    expect(loop.length).toBeGreaterThan(3);
    for (const row of loop) {
      // HS-D5/HS-D6: the receiver is re-placed from the actor every update.
      const offset = rotate(definition.placement.translation, row.yaw);
      expect(Math.hypot(row.receiver.x - row.position.x - offset.x, row.receiver.z - row.position.z - offset.z)).toBeLessThanOrEqual(1);
      expect(Math.abs(angleDifference(row.receiverYaw, row.yaw + definition.placement.yaw))).toBeLessThan(1e-6);
    }
    for (let i = 1; i < loop.length; i++) {
      const [previous, row] = [loop[i - 1], loop[i]];
      expect(row.updates).toBe(previous.updates! + 1);
      // HS-D7: the corner carry steers by at most the MOVEMENT turn limit, about the actor's pelvis.
      if (record === 206) expect(Math.abs(angleDifference(row.yaw, previous.yaw))).toBeLessThanOrEqual(movementData.turnLimit + 1e-9);
      else expect(row.yaw).toBe(previous.yaw);
      const pelvis = clips.get(definition.loop[0]).frames[row.frames[0]][0];
      const [before, after] = [rotate(pelvis, previous.yaw), rotate(pelvis, row.yaw)];
      const along = heading(row.yaw + definition.facing);
      // HS-D12: near the corner the shared rope solver slides the pair; the drive itself is exact before that.
      if (record === 206 && distance(row.pelvis[1], ringGeometry.corners[row.corner!]) < 100) continue;
      expect(row.position.x - previous.position.x).toBeCloseTo(before.x - after.x + along.x * speed, 6);
      expect(row.position.z - previous.position.z).toBeCloseTo(before.z - after.z + along.z * speed, 6);
    }
  });

  it.each([[188, 58.7], [190, 123.1]] as const)("starts the %i finish when the rope ray falls to ≤ %f cm", async (record, trigger) => {
    const { s } = await carry(record);
    const trace = play(s), definition = CARRIES.get(record)!;
    const first = trace.findIndex(row => row.phase === "finish");
    const [last, finish] = [trace[first - 1], trace[first]];
    expect(last.phase).toBe("loop");
    expect(last.trigger!).toBeGreaterThan(trigger);
    expect(finish.trigger!).toBeLessThanOrEqual(trigger);
    expect(finish.files).toEqual(definition.finish);
    // The snapshot distance is the HS-D7 ray from the actor's pelvis along its loop facing.
    expect(rayToWall(last.pelvis[0], last.yaw + definition.facing)).toBeCloseTo(last.trigger!, 6);
  });

  it("starts the 206 finish ≤ 217.7 cm from the corner closest to its facing", async () => {
    const { s } = await carry(206);
    const trace = play(s), definition = CARRIES.get(206)!;
    const start = trace.find(row => row.phase === "loop")!;
    const facing = start.yaw + definition.facing;
    const angles = ringGeometry.corners.map(corner =>
      Math.abs(angleDifference(bearing({ x: corner.x - start.pelvis[0].x, z: corner.z - start.pelvis[0].z }), facing)));
    expect(start.corner).toBe(angles.indexOf(Math.min(...angles)));
    const corner = ringGeometry.corners[start.corner!];
    const first = trace.findIndex(row => row.phase === "finish");
    expect(trace[first - 1].trigger!).toBeGreaterThan(217.7);
    expect(trace[first].trigger!).toBeLessThanOrEqual(217.7);
    // Measured on the actor's turn; the shared rope solver may still nudge the pair on the receiver's turn.
    expect(Math.abs(distance(trace[first - 1].pelvis[0], corner) - trace[first - 1].trigger!)).toBeLessThanOrEqual(5);
    // HS-D7: at finish sample 15 the receiver has its back to the post, 56.6 cm from the corner.
    const sample15 = trace.find(row => row.phase === "finish" && row.frames[1] === 15)!;
    expect(Math.abs(distance(sample15.pelvis[1], corner) - 56.6)).toBeLessThanOrEqual(5);
  });
});

describe("HS fallbacks", () => {
  it("skips the loop when the lift already ends inside the trigger (HS-D8)", async () => {
    const { s } = await carry(188, { z: 100 });
    const trace = play(s);
    const first = trace.find(row => row.states[0] === STATE.CARRYING)!;
    expect([first.phase, first.updates, first.files]).toEqual(["finish", 0, [13479, 13480]]);
    expect(first.trigger!).toBeLessThanOrEqual(58.7);
    expect(phases(trace)).toEqual(["81/82", "85/86", "89/90 finish", "48/49"]);
  });

  it("starts the finish where the pair is after 300 loop updates (HS-D8)", async () => {
    const { s } = await carry(188);
    vi.spyOn(s.preview.carries, "speed").mockReturnValue(0);
    const trace = play(s, 800);
    const loop = trace.filter(row => row.phase === "loop");
    expect(loop.at(-1)!.updates).toBe(CARRY_TIMEOUT_UPDATES - 1);
    const finish = trace.find(row => row.phase === "finish")!;
    expect(finish.updates).toBe(CARRY_TIMEOUT_UPDATES);
    expect(finish.trigger!).toBeGreaterThan(58.7);
    expect(phases(trace)).toEqual(["81/82", "85/86", "89/90 loop", "89/90 finish", "48/49"]);
  });
});

describe("HS exits", () => {
  it.each([
    [188, 49, 24], [190, 49, 46], [206, 51, 3],
  ] as const)("ends %i in 48 / %i (receiver code %i)", async (record, receiverState, receiverCode) => {
    const { s } = await carry(record);
    const stun = vi.spyOn(s.preview.timers, "startStun");
    play(s);
    expect([s.actor.state, s.receiver.state, s.actor.lastEndCode, s.receiver.lastEndCode]).toEqual([48, receiverState, 0, receiverCode]);
    expect(s.actor.engagement).toBeNull();
    expect(s.preview.carries.snapshot(s.actor)).toBeNull();
    expect(s.preview.namedGap()).toBeNull();
    // HS-D10: the ordinary paired-move receiver clock; 206 leaves the receiver doubled over in 51.
    expect(stun.mock.calls.filter(([w]) => w === s.receiver)).toEqual([[s.receiver, { type: 2 }]]);
    expect(s.preview.timers.snapshot(s.receiver).stun).toBeGreaterThan(0);
  });
});

describe("HS reversal", () => {
  it.each([
    // HS-D3: the defender's style selects slot + 1 + n; record 188 has n = 0 only for style 4.
    [188, 4, 14, [13293, 13294]], [188, 0, 14, [13295, 13296]],
    [190, 2, 21, [13461, 13462]], [190, 0, 21, [13463, 13464]],
    [206, 2, 21, [13461, 13462]], [206, 0, 21, [13463, 13464]],
  ] as const)("reverses %i (defender style %i) at t9 = %i into %j and never enters 89/90", async (record, style, t9, files) => {
    const [id, , direction] = PICKS[record];
    const s = setup(id, {}, { receiverStyle: style });
    const pair = grab(s);
    Object.assign(pair.reversal, { rolled: true, reversed: true });
    const damage = vi.spyOn(s.preview.condition, "applyPairedHit");
    pick(s, direction);
    await s.wait();
    const trace = [sample(s)];
    for (let i = 0; i < 300 && (i < 2 || pair.move); i++) {
      s.tick();
      trace.push(sample(s));
    }
    const liftFile = CARRIES.get(record)!.loop[0] - 2;
    const swap = trace.findIndex(row => row.files.includes(files[0]));
    expect(swap).toBeGreaterThan(0);
    // The lift plays to t9 (frame t9 - 1 is its last sample), then the pair swaps roles.
    expect([trace[swap - 1].files[0], trace[swap - 1].frames[0]]).toEqual([liftFile, t9 - 1]);
    expect(trace[swap].files).toEqual([files[1], files[0]]);
    expect(pair.actor).toBe(s.receiver);
    for (const row of trace) expect(row.states.some(state => state === STATE.CARRYING || state === STATE.CARRIED)).toBe(false);
    expect(s.preview.carries.snapshot(s.actor)).toBeNull();
    // HS-D11: only the reversal record's effects apply.
    expect(damage).toHaveBeenCalledTimes(1);
    const reversal = damage.mock.calls[0][0];
    expect(reversal.move.record.id).not.toBe(record);
    expect(reversal.continuation).toBeUndefined();
    expect(s.preview.handoffReason).toBeNull();
  });
});

describe("HS preflight", () => {
  it("keeps the pick latched while a finish file loads, then starts the lift", async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const load = vi.fn(async (files: readonly number[]) => {
      if (files.includes(13480)) await gate;
      return clips.load(files);
    });
    const s = setup("big-boss-man", {}, { load });
    const pair = grab(s);
    pick(s, "up");
    for (const file of [13475, 13476, ...CARRIES.get(188)!.loop, ...CARRIES.get(188)!.finish]) expect(load).toHaveBeenCalledWith([file]);
    const timer = pair.pickTimer;
    for (let i = 0; i < 10; i++) {
      await new Promise(resolve => setTimeout(resolve, 2));
      s.tick();
      expect([s.actor.state, s.receiver.state, pair.kind, pair.move, pair.pickTimer]).toEqual([81, 82, "lockup", null, timer]);
    }
    expect(s.preview.loadingMove).toBe(true);
    release();
    await s.wait();
    s.tick();
    expect([s.actor.state, s.receiver.state, pair.move?.move.slot, pair.move?.continuation?.definition.record]).toEqual([85, 86, 35, 188]);
    expect(s.preview.handoffReason).toBeNull();
  });

  it("reports the carry gap before 85/86 when the owner has no continuation slot", async () => {
    const { moveset } = singlesRosterRecord("big-boss-man");
    const slots = new Map(moveset.slots);
    slots.set(35, Object.freeze({ ...moveset.slots.get(35)!, continuationSlot: null }));
    const s = setup("big-boss-man", {}, { moveset: Object.freeze({ ...moveset, slots }) });
    const pair = grab(s);
    pick(s, "up");
    expect(s.preview.handoffReason).toBe("Missing lock-up carry playback");
    expect([s.actor.state, s.receiver.state, pair.kind, pair.move]).toEqual([81, 82, "lockup", null]);
    expect(s.preview.loadingMove).toBe(false);
  });
});

describe("HS effects", () => {
  it("applies the lift record's effects exactly once when the finish completes", async () => {
    const { s } = await carry(188);
    const damage = vi.spyOn(s.preview.condition, "applyPairedHit");
    const hp = s.preview.condition.snapshot(s.receiver).health;
    const spirit = [s.preview.spirit.snapshot(s.actor).spirit, s.preview.spirit.snapshot(s.receiver).spirit];
    // The reference: the same record applied once by an identical, fresh runtime.
    const reference = setup("big-boss-man");
    const lift = availableAttack(reference.actor.moveset!, 35, combatCatalog)!;
    reference.preview.condition.applyRecordHit(reference.actor, reference.actor, reference.receiver, lift.record, 35, reference.match);
    const expected = s.preview.condition.snapshot(s.receiver).maxHealth - reference.preview.condition.snapshot(reference.receiver).health;
    const trace = play(s);
    for (const row of trace.filter(row => row.states[0] !== 48)) expect(row.states).not.toEqual([48, 49]);
    expect(damage).toHaveBeenCalledTimes(1);
    expect(damage.mock.calls[0][0].move.record.id).toBe(188);
    expect(s.preview.pairedEffects).toBe(1);
    expect(hp - s.preview.condition.snapshot(s.receiver).health).toBe(expected);
    expect(expected).toBeGreaterThan(0);
    expect([s.preview.spirit.snapshot(s.actor).spirit - spirit[0], s.preview.spirit.snapshot(s.receiver).spirit - spirit[1]]).toEqual([5, -7]);
    // The guard: a second completion of the same carry is refused.
    expect(() => s.preview.combat.counters.moves.completeCarry(damage.mock.calls[0][0], [clips.get(13479), clips.get(13480)],
      { actor: 0, receiver: 24 }, s.match)).toThrow();
    expect(damage).toHaveBeenCalledTimes(1);
  });

  it("applies nothing when the match resets mid-loop", async () => {
    const { s } = await carry(188);
    const damage = vi.spyOn(s.preview.condition, "applyPairedHit");
    const hp = s.preview.condition.snapshot(s.receiver).health;
    for (let i = 0; i < 200 && (s.preview.carries.snapshot(s.actor)?.updates ?? 0) < 3; i++) s.tick();
    expect(s.preview.carries.snapshot(s.actor)).toMatchObject({ phase: "loop", updates: 3 });
    s.preview.reset();
    expect([damage.mock.calls.length, s.preview.pairedEffects, s.preview.condition.snapshot(s.receiver).health]).toEqual([0, 0, 255]);
    expect(hp).toBe(255);
  });
});

describe("HS substitutions", () => {
  it("substitutes Big Boss Man's slot 159 against a giant and never carries", async () => {
    const s = setup("big-boss-man", {}, { receiverId: "andre-the-giant" });
    expect(availableAttack(s.actor.moveset!, 35, combatCatalog)!.record.worksOnGiant).toBe(false);
    const pair = s.preview.grapples.prepareLockup(s.actor, s.receiver, {
      strong: true, back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
      specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
    }, s.match)!();
    s.tick(6);
    pick(s, "up");
    await s.wait();
    s.tick();
    expect(s.preview.activeMove(s.actor)).toMatchObject({ slot: 159, record: 747 });
    expect(s.preview.handoffReason).toBeNull();
    expect([s.actor.state, s.receiver.state, pair.kind]).toEqual([85, 86, "move"]);
    expect([file(s.actor), file(s.receiver), s.actor.frame, s.receiver.frame]).toEqual([17158, 17159, 0, 1]);
    const a = s.actor.body!, b = s.receiver.body!;
    const offset = rotate({ x: -2, y: 0, z: 75 }, a.yaw);
    // The receiver has already advanced once, so its previous position is the entry placement.
    expect(b.previousPosition.x - a.position.x).toBeCloseTo(offset.x, 2);
    expect(b.previousPosition.z - a.position.z).toBeCloseTo(offset.z, 2);
    expect(angleDifference(b.yaw, a.yaw + 177)).toBeCloseTo(0, 2);
    expect(pair.move?.continuation).toBeUndefined();
    expect(s.preview.carries.snapshot(s.actor)).toBeNull();
  });

  it("substitutes slot 287 for the carry when both are on the floor (FL-D3)", async () => {
    const s = setup("big-boss-man");
    // Ringside, along the aisle outside side 0, as in the FL floor lock-up tests.
    const outward = 0, yaw = 90, position = rotate({ x: -33, y: 0, z: 400 }, outward), aim = heading(yaw);
    for (const [w, offset, facing] of [[s.actor, 0, yaw], [s.receiver, 118, yaw + 180]] as const) {
      Object.assign(w.body!.position, { x: position.x + aim.x * offset, z: position.z + aim.z * offset });
      w.body!.loc.applyCode(2, w.body!.position);
      w.body!.yaw = facing;
      w.body!.loc.updateSides(w.body!.position, w.body!.pelvis);
      w.body!.commitPose(true);
    }
    const pair = grab(s);
    pick(s, "up");
    await s.wait();
    s.tick();
    expect([pair.move?.move.slot, pair.move?.continuation]).toEqual([287, undefined]);
    expect(s.preview.handoffReason).toBeNull();
  });
});

describe("HS CPU", () => {
  it("never certifies Big Boss Man's slot-35 carry, even with all six clips loaded (HS-D13)", async () => {
    const actor = singlesRosterRecord("big-boss-man"), opponent = singlesRosterRecord(OPPONENT);
    await clips.load([13475, 13476, ...CARRY_FILES]);
    const loaded = new Set([...strikeClipFiles([actor.moveset, opponent.moveset], combatCatalog), 13475, 13476, ...CARRY_FILES]);
    const library: ClipLibrary = { get: file => {
      if (!loaded.has(file)) throw new Error(`Animation file ${file} is not loaded`);
      return clips.get(file);
    } };
    const certificate = buildHostCapabilityCertificate(actor, [opponent], {
      clips: library, directed: true, pinSupported: true, pinHoldReleaseSupported: true, submissionCrawlSupported: true,
    });
    expect(certificate.lockupPicks.length).toBeGreaterThan(0);
    expect(certificate.lockupPicks.map(pick => pick.slot)).not.toContain(35);
    for (const { slot } of certificate.lockupPicks) {
      if (slot !== null) expect((availableAttack(actor.moveset, slot, combatCatalog)?.record.flags ?? 0) & 0x1800, String(slot)).toBe(0);
    }
    const member = (index: number, z: number, yaw: number, leaf: number): MemberFacts => Object.freeze({
      index, available: true, attackable: true, position: { x: 0, y: 90, z }, pelvis: { x: 0, y: 110, z },
      head: { x: 0, y: 170, z }, feet: { x: 0, y: 90, z }, yaw, surface: "ring" as const,
      baseSide: 0, touchedWalls: [], leaf,
      posture: { lying: false, faceDown: false, sitting: false }, cornerPose: false,
      health: 255, maxHealth: 255, bleeding: false, ko: false, spirit: 50, spiritMode: "normal" as const,
      visible: { actionId: 1, phase: "stance" as const, approaching: false, running: null, key: "1:stance" },
    });
    const picking: PerceptionFacts = Object.freeze({
      tick: 1, selfIndex: 0, focusIndex: 1, self: member(0, 0, 0, 81), focus: member(1, 80, 180, 82),
      engagement: Object.freeze({
        id: 1, kind: "lockup", actorIndex: 0, receiverIndex: 1, phase: "picking" as const,
        variant: { front: true, back: false, corner: false, apron: false, strong: true },
        specialAtGrab: false, holdKind: null, noCrawl: null,
      }),
      director: null, affordances: { contacts: [], corner: null, apron: null, committed: false },
    });
    const ids = legalActions(picking, certificate).map(action => action.id);
    expect(ids.some(id => id.startsWith("pick:front:"))).toBe(true);
    expect(ids).not.toContain("pick:front:35");
  });
});

describe("HS robustness", () => {
  it.each([188, 190, 206] as const)("reaches the %i finish before the safety cap from any ring start", async record => {
    for (const [x, z] of [[0, 0], [-120, 90], [120, -90]]) {
      for (let yaw = 0; yaw < 360; yaw += 45) {
        const { s } = await carry(record, { x, z, yaw });
        const trace = play(s);
        const label = `${record} at (${x}, ${z}) yaw ${yaw}`;
        const finish = trace.find(row => row.phase === "finish");
        expect(finish?.updates, label).toBeLessThan(60);
        expect([s.actor.state, s.preview.handoffReason], label).toEqual([48, null]);
      }
    }
  }, 60_000);
});
