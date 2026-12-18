/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/groundStrikes.test.ts
 *
 * GROUND-STRIKES-SPEC GS-D1..GS-D13: states 97 / 98 next to a lying opponent, run inside a real StrikePreview with
 * real clips and VirtualPad input (Steve Austin's normalized hit radii for every wrestler).
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../../src/game/combat/strikeGeometry", async importOriginal => {
  const actual = await importOriginal<typeof import("../../src/game/combat/strikeGeometry")>();
  return { ...actual, jointStrikeConnects: vi.fn(actual.jointStrikeConnects) };
});

import { combatCatalog } from "../../src/data/combat/catalog";
import {
  GROUND_STRIKE_WINDOW, groundReactionFile, groundReactionFiles, groundStrikeNextState, groundStrikeSlot, groundStrikeSlots,
  LYING_GROUND_REACTION, SITTING_FLAT_DAMAGE, SITTING_GROUND_REACTION,
} from "../../src/data/combat/groundStrikes";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { movementData } from "../../src/data/combat/movement";
import { loadStrikeClips } from "../../src/data/combat/strikeClips";
import type { StrikeClipLibrary } from "../../src/data/combat/strikeClips";
import { availableAttack } from "../../src/game/combat/attackSelection";
import type { Engagement } from "../../src/game/combat/Engagement";
import { angleDifference, bearing, distance, heading } from "../../src/game/combat/geometry";
import type { Vec2, Vec3 } from "../../src/game/combat/geometry";
import { GROUND_STRIKE_STEER_CAP, groundStrikeJoints, groundStrikeSteering } from "../../src/game/combat/groundStrikes";
import { LOCATION } from "../../src/game/combat/location";
import { Match } from "../../src/game/combat/Match";
import { jointStrikeConnects } from "../../src/game/combat/strikeGeometry";
import { STATE } from "../../src/game/combat/types";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import { VirtualPad } from "../../src/game/VirtualController";
import { StrikePreview } from "../../src/ui/combat/strikePreview";

const bytes = async (path: string) => {
  const b = await readFile(new URL(`../../${path}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
// The first four roster rows: the-rock, steve-austin, undertaker, kane.
const roster = combatCatalog.wrestlers.slice(0, 4);
const by = (id: string) => roster.find(w => w.profile.id === id)!;
let clips: StrikeClipLibrary, radii: readonly number[];
beforeAll(async () => {
  clips = await loadStrikeClips(roster.map(w => w.moveset), combatCatalog, bytes);
  radii = await loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: 0.01 }, bytes);
}, 120_000);

const UNITS = 360 / 4096;
/** Lying end codes: face up, face down, sitting, all fours. */
const POSTURES = { faceUp: 20, faceDown: 21, sitting: 44, allFours: 45 } as const;

interface SceneOptions {
  readonly attacker?: string;
  readonly code?: number;
  readonly cpu?: boolean;
  readonly groundStrikeAllowed?: (w: import("../../src/game/combat/Wrestler").Wrestler) => boolean;
  readonly health?: number;
  readonly getUp?: number;
  /** The attacker's root, beside the target at the origin; the attacker faces -x. */
  readonly gap?: number;
  readonly targetYaw?: number;
}

function scene(options: SceneOptions = {}) {
  const preview = new StrikePreview(clips, () => radii, file => combatCatalog.clip(file).placement!, clips.load,
    options.groundStrikeAllowed ? { groundStrikeAllowed: options.groundStrikeAllowed } : {});
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const [attacker, target] = [by(options.attacker ?? "steve-austin"), by("kane")].map((who, index) => match.addWrestler({
    source: pads[index], ...who, state: 1, regions: preview.regions,
    ...(index === 0 && options.cpu ? { control: { kind: "cpu" as const } } : {}),
    body: { position: { x: index ? 0 : options.gap ?? 90, y: 90, z: 0 }, yaw: index ? options.targetYaw ?? 0 : -90, speed: 2, movementStyle: 0 },
  }));
  preview.motion.initializeFocus(match);
  preview.spirit.set(attacker, { spirit: 50 }); preview.spirit.set(target, { spirit: 50 });
  if (options.health !== undefined) preview.condition.set(target, { health: options.health });
  target.setEndPosture(options.code ?? POSTURES.faceUp);
  match.setState(target, STATE.LYING);
  // The fresh clock plus a margin that keeps the target down unless a test says otherwise.
  preview.timers.extendGetUp(target, options.getUp ?? 600);
  target.body!.commitPose(true);
  return { preview, match, pads, attacker, target };
}
type Scene = ReturnType<typeof scene>;

/** One update with B held, then released. */
function press(s: Scene): void {
  s.pads[0].setInput("b", true);
  s.match.update();
  s.pads[0].setInput("b", false);
}
function untilLeaves(s: Scene, w: Wrestler, states: readonly number[], limit = 200): number[] {
  const seen = [w.state];
  for (let u = 0; u < limit && states.includes(w.state); u++) {
    s.match.update();
    if (seen.at(-1) !== w.state) seen.push(w.state);
  }
  return seen;
}
function states(s: Scene, w: Wrestler, updates: number): number[] {
  const seen = [w.state];
  for (let u = 0; u < updates; u++) {
    s.match.update();
    if (seen.at(-1) !== w.state) seen.push(w.state);
  }
  return seen;
}
const health = (s: Scene, w: Wrestler) => s.preview.condition.snapshot(w).health;
const file = (w: Wrestler) => w.body!.animation!.clip.file;

/**
 * Put the target so that, after state 1's auto-face (MOVEMENT turnLimit per update), the chooser sees `range` cm and
 * `facing` degrees. `exact` nudges a boundary placement so the computed value is not below the limit.
 */
function place(s: Scene, range: number, facing: number, running = false, exact = false): void {
  const a = s.attacker.body!, t = s.target.body!, yaw = -90;
  a.yaw = yaw;
  const from = a.pelvis, direction = heading(yaw + facing);
  const want = { x: from.x + direction.x * range, z: from.z + direction.z * range };
  const move = () => { const p = t.pelvis; t.position.x += want.x - p.x; t.position.z += want.z - p.z; };
  move();
  if (exact) {
    const seen = () => ({ gap: distance(from, t.pelvis), turn: Math.abs(angleDifference(bearing({ x: t.pelvis.x - from.x, z: t.pelvis.z - from.z }), yaw)) });
    for (let i = 0; i < 8 && (seen().gap < range || seen().turn < Math.abs(facing)); i++) {
      want.x += direction.x * 1e-12 * 2 ** i; want.z += direction.z * 1e-12 * 2 ** i;
      if (seen().turn < Math.abs(facing)) {
        const side = heading(yaw + facing + 90 * Math.sign(facing));
        want.x += side.x * 1e-12 * 2 ** i; want.z += side.z * 1e-12 * 2 ** i;
      }
      move();
    }
    expect(seen().gap).toBeGreaterThanOrEqual(range - (facing ? 1e-6 : 0));
    expect(seen().gap).toBeLessThan(range + 1e-6);
  }
  // State 1 turns toward the focus first; start a full auto-face step away so the chooser sees `facing`.
  if (!running && facing) a.yaw = yaw - Math.sign(facing) * movementData.turnLimit;
  t.commitPose(true); s.attacker.body!.commitPose(true);
}
function startRunning(s: Scene, whipped = false): void {
  const a = s.attacker.body!;
  a.run.direction = { x: -1, z: 0 };
  if (whipped) a.run.bits |= 0x20;
  s.match.setState(s.attacker, STATE.RUNNING);
  a.yaw = -90;
}
function torsoGap(point: Vec2, joints: readonly Vec3[]): number {
  const a = joints[0], b = joints[2], dx = b.x - a.x, dz = b.z - a.z, size = dx * dx + dz * dz;
  const k = size ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / size)) : 0;
  return Math.hypot(point.x - a.x - dx * k, point.z - a.z - dz * k);
}

describe("ground-strike data (GROUND-STRIKES-SPEC GS-D1/D2/D5/D6/D8/D11)", () => {
  it("names the 97 / 98 windows, slots and next states", () => {
    expect(GROUND_STRIKE_WINDOW).toEqual({ 97: { range: 120, facing: 341 }, 98: { range: 130, facing: 512 } });
    expect(groundStrikeSlots).toEqual([209, 210, 211, 212, 213, 214, 215, 216]);
    const posture = (sitting: boolean, faceDown: boolean) => ({ sitting, faceDown });
    expect([posture(false, false), posture(false, true), posture(true, false), posture(true, true)]
      .flatMap(p => [groundStrikeSlot(97, p), groundStrikeSlot(98, p)])).toEqual([209, 211, 210, 212, 213, 215, 214, 216]);
    expect([1, 13, 2, 20, 46].map(groundStrikeNextState)).toEqual([48, 48, 79, 79, 79]);
    expect(new Set(groundReactionFiles).size).toBe(14);
  });

  it.each([
    // [target, attackerStaysUp, behind, baseDamage, health, file]
    ["face up", true, false, 2, 64, 12901], ["face up", true, false, 2, 63, 12902],
    ["face up", true, false, 2, 32, 12902], ["face up", true, false, 2, 31, 12903],
    ["face up", false, false, 3, 31, 12901], ["face up", false, true, 3, 63, 12901],
    ["face down", true, false, 2, 64, 12904], ["face down", true, true, 2, 63, 12905],
    ["face down", true, false, 2, 31, 12906], ["face down", false, false, 6, 20, 12904],
    ["sitting", true, false, 4, 255, 12204], ["sitting", true, true, 4, 255, 12205],
    ["sitting", true, false, 3, 20, 12218], ["sitting", false, true, 3, 255, 12219],
    ["all fours", true, false, 4, 255, 12229], ["all fours", true, true, 5, 10, 12230],
    ["all fours", true, false, 3, 255, 12243], ["all fours", false, true, 2, 255, 12244],
  ] as const)("plays the GS-D5 / GS-D6 reaction for %s (stays up %s, behind %s, base %i, health %i) -> %i",
    (target, staysUp, behind, base, hp, expected) => {
      const posture = { sitting: target === "sitting" || target === "all fours", faceDown: target === "face down" || target === "all fours" };
      expect(groundReactionFile(posture, staysUp, behind, base, hp)).toBe(expected);
    });

  it("keeps the reaction tables in kind and side order", () => {
    expect(LYING_GROUND_REACTION).toEqual({ faceUp: [12901, 12902, 12903], faceDown: [12904, 12905, 12906] });
    expect(SITTING_GROUND_REACTION).toEqual({
      sitting: { flat: [12204, 12205], flinch: [12218, 12219] }, allFours: { flat: [12229, 12230], flinch: [12243, 12244] },
    });
    expect(SITTING_FLAT_DAMAGE).toBe(4);
  });
});

describe("strike joints (GROUND-STRIKES-SPEC GS-D3/D4)", () => {
  it("expands list bytes 20 / 21 through diveStrikePoints and removes duplicates", () => {
    const record = (id: number) => combatCatalog.records.get(id)!;
    expect(record(1172).strikePoints).toEqual([20, 16, 11]);
    expect(groundStrikeJoints(record(1172))).toEqual([9, 11, 12, 17, 16, 19]);
    expect(groundStrikeJoints(record(1217))).toEqual([9, 11, 12, 17, 16, 19]);
    expect(groundStrikeJoints(record(1143))).toEqual([8, 6, 7, 15, 13, 14]);
    expect(groundStrikeJoints(record(1118))).toEqual([16, 19, 17]);
    // The ordinary joint test rejects the list byte, which is why GS-D3 never calls it.
    const pose = clips.get(12519).frames[0];
    expect(() => vi.mocked(jointStrikeConnects).getMockImplementation()!(record(1172).strikePoints, pose, radii, pose, radii)).toThrow(/Invalid strike joint/);
  });
});

describe("choosers (GROUND-STRIKES-SPEC GS-D1/D2/D12)", () => {
  it.each([
    [119.9, 0, true], [120, 0, false], [90, 340.9 * UNITS, true], [90, 341 * UNITS, false], [90, -341 * UNITS, false], [90, 342 * UNITS, false],
  ] as const)("standing B at %f cm and %f degrees after auto-face starts 97: %s", (range, facing, starts) => {
    const s = scene();
    place(s, range, facing, false, !starts);
    press(s);
    expect(s.attacker.state).toBe(starts ? STATE.GROUND_STRIKE : STATE.WEAK_STRIKE);
    if (starts) expect(s.preview.activeMove(s.attacker)).toMatchObject({ slot: 209, record: 1118 });
    else expect(s.preview.combat.strikes.isPending(s.attacker)).toBe(true);
  });

  it.each([
    [129.9, 0, true], [130, 0, false], [90, 511 * UNITS, true], [90, 512 * UNITS, false], [90, -512 * UNITS, false],
  ] as const)("running B at %f cm and %f degrees starts 98: %s", (range, facing, starts) => {
    const s = scene();
    startRunning(s);
    place(s, range, facing, true, !starts);
    press(s);
    // A declined 98 keeps running.
    expect(s.attacker.state).toBe(starts ? STATE.RUNNING_GROUND_STRIKE : STATE.RUNNING);
    if (starts) expect(s.preview.activeMove(s.attacker)).toMatchObject({ slot: 211, record: 1150 });
  });

  it.each(Object.entries(POSTURES))("picks the %s slot for 97 and 98", (_label, code) => {
    const posture = { sitting: code >= 44, faceDown: code % 2 === 1 };
    for (const running of [false, true]) {
      const s = scene({ code });
      if (running) startRunning(s);
      place(s, 90, 0, running);
      press(s);
      const state = running ? STATE.RUNNING_GROUND_STRIKE : STATE.GROUND_STRIKE, slot = groundStrikeSlot(state, posture);
      expect(s.attacker.state).toBe(state);
      expect(s.preview.activeMove(s.attacker)).toMatchObject({
        slot, record: availableAttack(s.attacker.moveset!, slot, combatCatalog)!.record.id, owner: 0, ownerId: "steve-austin",
      });
    }
  });

  it("falls through to 34 on the apron, for a target in 79 / 153, for a paired target and for a CPU attacker", () => {
    const refused = (s: Scene) => { press(s); return s.attacker.state; };
    const apron = scene();
    place(apron, 90, 0);
    apron.attacker.body!.loc.bits = LOCATION.APRON;
    expect(refused(apron)).not.toBe(STATE.GROUND_STRIKE);

    for (const leaf of [STATE.GETTING_UP, STATE.MAT_ROLL]) {
      const s = scene();
      place(s, 90, 0);
      s.match.setState(s.target, leaf);
      expect(s.target.posture.lying).toBe(true);
      expect(refused(s)).toBe(STATE.WEAK_STRIKE);
    }

    const paired = scene();
    place(paired, 90, 0);
    paired.target.engagement = { updateMember: () => {} } as unknown as Engagement;
    expect(refused(paired)).toBe(STATE.WEAK_STRIKE);
    paired.target.engagement = null;

    const cpu = scene({ cpu: true });
    place(cpu, 90, 0);
    expect(cpu.attacker.control.kind).toBe("cpu");
    expect(refused(cpu)).toBe(STATE.WEAK_STRIKE);
    expect(cpu.preview.strikeEffects).toBe(0);
  });

  it("never starts 98 as the whipped runner, and a CPU runner keeps running", () => {
    const whipped = scene();
    startRunning(whipped, true);
    place(whipped, 90, 0, true);
    press(whipped);
    expect(whipped.attacker.state).not.toBe(STATE.RUNNING_GROUND_STRIKE);

    const cpu = scene({ cpu: true });
    startRunning(cpu);
    place(cpu, 90, 0, true);
    press(cpu);
    expect(cpu.attacker.state).toBe(STATE.RUNNING);
  });

  it("permits a CPU attacker into 97 and 98 when groundStrikeAllowed opts it in (CPU-D1)", () => {
    const standingCpu = scene({ cpu: true, groundStrikeAllowed: () => true });
    place(standingCpu, 90, 0);
    expect(standingCpu.attacker.control.kind).toBe("cpu");
    press(standingCpu);
    expect(standingCpu.attacker.state).toBe(STATE.GROUND_STRIKE);

    const runningCpu = scene({ cpu: true, groundStrikeAllowed: () => true });
    startRunning(runningCpu);
    place(runningCpu, 90, 0, true);
    press(runningCpu);
    expect(runningCpu.attacker.state).toBe(STATE.RUNNING_GROUND_STRIKE);
  });
});

describe("steering (GROUND-STRIKES-SPEC GS-D4)", () => {
  it("lands Austin's 1118 from 90 cm beside a face-up target at update 31 within 3 cm of the torso line", () => {
    const s = scene({ code: 46 });
    const record = combatCatalog.records.get(1118)!, joints = groundStrikeJoints(record);
    let hit: number | null = null, gap = Infinity;
    press(s);
    expect(s.attacker.state).toBe(STATE.GROUND_STRIKE);
    for (let u = 2; u <= 40 && hit === null; u++) {
      s.match.update();
      if (s.attacker.step === 2) {
        hit = u;
        const pose = s.attacker.body!.joints, at = joints.map(j => pose[j - 1]);
        gap = torsoGap({ x: at.reduce((v, p) => v + p.x, 0) / at.length, z: at.reduce((v, p) => v + p.z, 0) / at.length }, s.target.body!.joints);
      }
    }
    expect(hit).toBe(31);
    expect(gap).toBeLessThanOrEqual(3);
  });

  it("caps the glide at 6 cm per update and spreads the turn over the approach", () => {
    const s = scene({ code: 46 });
    const move = availableAttack(s.attacker.moveset!, 209, combatCatalog)!, clip = clips.get(move.master.actorFile);
    const timing = combatCatalog.timings.get(clip.file)!;
    const near = groundStrikeSteering(s.attacker.body!.position, -90, s.target.body!.joints, move.record, clip, timing.windowBegin);
    expect(near.begin).toBe(31);
    expect(Math.hypot(near.step.x, near.step.z)).toBeLessThanOrEqual(GROUND_STRIKE_STEER_CAP);
    const far = groundStrikeSteering({ x: 600, z: 300 }, 0, s.target.body!.joints, move.record, clip, timing.windowBegin);
    expect(Math.hypot(far.step.x, far.step.z)).toBeCloseTo(GROUND_STRIKE_STEER_CAP, 9);
    expect(far.turn * far.begin).toBeCloseTo(angleDifference(bearing({ x: far.aim.x - 600, z: far.aim.z - 300 }), 0), 9);
  });
});

describe("hit and miss (GROUND-STRIKES-SPEC GS-D3/D10/D13)", () => {
  it("hits once in the window without the joint test: one receiveLying, step 2, one strike effect and the record's damage", () => {
    const s = scene({ code: 46 });
    const receive = vi.spyOn(s.preview.combat.reactions, "receiveLying");
    const before = health(s, s.target);
    vi.mocked(jointStrikeConnects).mockClear();
    press(s);
    let hitUpdate: number | null = null;
    for (let u = 2; u <= 40; u++) {
      s.match.update();
      if (hitUpdate === null && s.target.state === 99) {
        hitUpdate = u;
        expect(s.attacker.step).toBe(2);
        expect(file(s.target)).toBe(12901);
      }
    }
    expect(hitUpdate).toBe(31);
    expect(receive).toHaveBeenCalledTimes(1);
    expect(receive.mock.calls[0].slice(2, 5)).toEqual([expect.objectContaining({ id: 1118 }), 209, 12901]);
    untilLeaves(s, s.attacker, [STATE.GROUND_STRIKE]);
    expect(s.preview.strikeEffects).toBe(1);
    expect(before - health(s, s.target)).toBe(combatCatalog.records.get(1118)!.baseDamage);
    expect(receive).toHaveBeenCalledTimes(1);
    expect(jointStrikeConnects).not.toHaveBeenCalled();
    expect(s.preview.handoffReason).toBeNull();
  });

  it("misses a target that gets up before t3 and costs the record's missed Spirit (50 -> 47 for 1118)", () => {
    const s = scene({ code: 46, getUp: 6 });
    const before = health(s, s.target);
    press(s);
    expect(s.attacker.state).toBe(STATE.GROUND_STRIKE);
    const seen = untilLeaves(s, s.attacker, [STATE.GROUND_STRIKE]);
    expect(seen.slice(0, 2)).toEqual([STATE.GROUND_STRIKE, STATE.GETTING_UP]);
    expect(s.target.state).not.toBe(99);
    expect(s.preview.strikeEffects).toBe(0);
    expect(health(s, s.target)).toBe(before);
    expect(combatCatalog.records.get(1118)!.diveMissSpirit).toBe(-3);
    expect(s.preview.spirit.snapshot(s.attacker).spirit).toBe(47);
  });
});

describe("reactions (GROUND-STRIKES-SPEC GS-D5/D6)", () => {
  /** Strike once and report the target's 99 file. */
  function reaction(options: SceneOptions & { side?: "front" | "behind" }): number | null {
    const s = scene({ ...options, targetYaw: options.side === "behind" ? 180 : options.side === "front" ? 0 : 0 });
    if (options.side) {
      // The target faces +z at yaw 0: the attacker stands on +z facing -z (front), or the target turns away (behind).
      const a = s.attacker.body!;
      Object.assign(a.position, { x: 0, y: 90, z: 80 });
      a.yaw = 180;
      a.commitPose(true); s.target.body!.commitPose(true);
    }
    press(s);
    if (s.attacker.state !== STATE.GROUND_STRIKE) return null;
    for (let u = 0; u < 120 && s.target.state !== 99; u++) {
      if (options.health !== undefined) s.preview.condition.set(s.target, { health: options.health });
      s.match.update();
    }
    return s.target.state === 99 ? file(s.target) : null;
  }

  it.each([
    [64, 12901], [63, 12902], [32, 12902], [31, 12903],
  ] as const)("Rock's 1142 (end code 1) at health %i plays %i face up", (hp, expected) => {
    expect(combatCatalog.records.get(1142)!.baseDamage).toBe(2);
    expect(reaction({ attacker: "the-rock", code: POSTURES.faceUp, health: hp })).toBe(expected);
    expect(reaction({ attacker: "the-rock", code: POSTURES.faceDown, health: hp })).toBe(expected + 3);
  });

  it.each([63, 31])("Austin's 1118 (end code 2) always plays kind 1 (health %i)", hp => {
    expect(reaction({ attacker: "steve-austin", code: POSTURES.faceUp, health: hp })).toBe(12901);
  });

  it.each([
    // [attacker, code, side, file]: Austin 213 = 1186 (base 4, flat), Undertaker 213 = 1172 (base 3, flinch), Austin 214 = 1217 (base 5).
    ["steve-austin", POSTURES.sitting, "front", 12204], ["steve-austin", POSTURES.sitting, "behind", 12205],
    ["undertaker", POSTURES.sitting, "front", 12218], ["undertaker", POSTURES.sitting, "behind", 12219],
    ["steve-austin", POSTURES.allFours, "front", 12229], ["steve-austin", POSTURES.allFours, "behind", 12230],
  ] as const)("%s at a code-%i target from the %s plays %i", (attacker, code, side, expected) => {
    expect(reaction({ attacker, code, side })).toBe(expected);
  });

  it("sends a flinch back to sitting and a flat hit to lying", () => {
    const flinch = scene({ attacker: "undertaker", code: POSTURES.sitting });
    press(flinch);
    untilLeaves(flinch, flinch.target, [STATE.LYING], 60);
    expect([flinch.target.state, file(flinch.target)]).toEqual([99, 12218]);
    untilLeaves(flinch, flinch.target, [99], 60);
    expect([flinch.target.state, flinch.target.posture.sitting, flinch.target.lastEndCode]).toEqual([STATE.LYING, true, 44]);

    const flat = scene({ attacker: "steve-austin", code: POSTURES.sitting });
    press(flat);
    untilLeaves(flat, flat.target, [STATE.LYING], 60);
    expect(file(flat.target)).toBe(12204);
    untilLeaves(flat, flat.target, [99], 60);
    expect([flat.target.state, flat.target.posture.sitting, flat.target.posture.lying]).toEqual([STATE.LYING, false, true]);
  });
});

describe("attacker endings (GROUND-STRIKES-SPEC GS-D8)", () => {
  function ending(attacker: string) {
    const s = scene({ attacker, code: POSTURES.faceUp });
    press(s);
    expect(s.attacker.state).toBe(STATE.GROUND_STRIKE);
    const seen: string[] = [`${s.attacker.state}`];
    let previous = s.attacker.body!.joints.map(j => ({ ...j })), jump = 0;
    for (let u = 0; u < 200 && s.attacker.state !== STATE.STANDING; u++) {
      const before = s.attacker.state;
      s.match.update();
      const tag = `${s.attacker.state}:${file(s.attacker)}`;
      if (seen.at(-1) !== tag) seen.push(tag);
      if (before === STATE.GROUND_STRIKE && s.attacker.state !== STATE.GROUND_STRIKE) {
        jump = Math.max(...s.attacker.body!.joints.map((j, k) => Math.hypot(j.x - previous[k].x, j.y - previous[k].y, j.z - previous[k].z)));
      }
      previous = s.attacker.body!.joints.map(j => ({ ...j }));
    }
    return { states: seen.slice(1).map(tag => Number(tag.split(":")[0])).filter((v, i, a) => a[i - 1] !== v), files: seen.slice(1), jump, s };
  }

  it("returns Rock's 1142 (end code 1) through 48 to 1", () => {
    const { states: path } = ending("the-rock");
    expect(path).toEqual([STATE.GROUND_STRIKE, STATE.BACK_TO_STANCE, STATE.STANDING]);
  });

  it("rises from Austin's 1118 kneel (end code 2) through 79 on 12157 only, with a joint jump of at most 30 cm", () => {
    const { states: path, files, jump } = ending("steve-austin");
    expect(path).toEqual([STATE.GROUND_STRIKE, STATE.GETTING_UP, STATE.BACK_TO_STANCE, STATE.STANDING]);
    expect(files.filter(tag => tag.startsWith("79:"))).toEqual(["79:12157"]);
    expect(jump).toBeLessThanOrEqual(30);
  });

  it("gets up from Undertaker's 1125 (end code 20) through 79 on 12153 then 12157, with a joint jump of at most 30 cm", () => {
    expect(availableAttack(by("undertaker").moveset, 209, combatCatalog)!.record.id).toBe(1125);
    const { states: path, files, jump } = ending("undertaker");
    expect(path).toEqual([STATE.GROUND_STRIKE, STATE.GETTING_UP, STATE.BACK_TO_STANCE, STATE.STANDING]);
    expect(files.filter(tag => tag.startsWith("79:"))).toEqual(["79:12153", "79:12157"]);
    expect(jump).toBeLessThanOrEqual(30);
  });
});

describe("body push (GROUND-STRIKES-SPEC GS-D9)", () => {
  it("leaves a lying target 40 cm away in place while 97 plays and pushes it again afterward", () => {
    const s = scene({ attacker: "the-rock", code: POSTURES.faceUp });
    place(s, 40, 0);
    const start = { ...s.target.body!.position };
    press(s);
    expect(s.attacker.state).toBe(STATE.GROUND_STRIKE);
    expect(s.preview.combat.groundStrikes.pushExempt(s.attacker, s.target)).toBe(true);
    expect(s.preview.combat.groundStrikes.pushExempt(s.target, s.attacker)).toBe(true);
    let sawHit = false;
    for (let u = 0; u < 200 && s.attacker.state === STATE.GROUND_STRIKE; u++) {
      s.match.update();
      sawHit ||= s.target.state === 99;
      expect(Math.hypot(s.target.body!.position.x - start.x, s.target.body!.position.z - start.z)).toBeLessThan(0.5);
    }
    expect(sawHit).toBe(true);
    expect(s.preview.combat.groundStrikes.pushExempt(s.attacker, s.target)).toBe(false);
    const end = { ...s.target.body!.position };
    expect(distance(s.attacker.body!.pelvis, s.target.body!.pelvis)).toBeLessThan(66);
    states(s, s.attacker, 30);
    expect(Math.hypot(s.target.body!.position.x - end.x, s.target.body!.position.z - end.z)).toBeGreaterThan(1);
  });
});

describe("get-up clock (GROUND-STRIKES-SPEC GS-D7)", () => {
  it("re-enters 49 as knockdown 2 with a clock no shorter than what was left at the hit", () => {
    const s = scene({ code: 46, getUp: 0 });
    s.preview.condition.set(s.target, { health: 255, lastDamage: 40 });
    const fresh = s.preview.timers.snapshot(s.target).getUp;
    s.preview.timers.extendGetUp(s.target, 100 - fresh);
    expect(s.preview.timers.snapshot(s.target)).toMatchObject({ getUp: 100, knockdowns: 1 });
    press(s);
    let elapsed = 1, atHit: number | null = null;
    for (; elapsed < 120 && s.target.state !== 99; elapsed++) s.match.update();
    atHit = s.preview.timers.snapshot(s.target).getUp;
    expect(s.target.state).toBe(99);
    for (; elapsed < 160 && s.target.state === 99; elapsed++) s.match.update();
    expect(s.target.state).toBe(STATE.LYING);
    const after = s.preview.timers.snapshot(s.target);
    expect(after.knockdowns).toBe(2);
    expect(after.getUp).toBeGreaterThanOrEqual(100 - elapsed);
    expect(after.getUp).toBeGreaterThan(0);
    expect(atHit).toBeGreaterThan(0);
    // The target stays down for the rest of that clock.
    for (let u = 0; u < after.getUp - 1; u++) { s.match.update(); expect(s.target.state).toBe(STATE.LYING); }
  });
});
