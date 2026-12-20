/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/missing1v1Part1.test.ts
 *
 * MISSING-1V1-PART1-SPEC M1-D1..M1-D15: the slot-217 recovering attack (79 → 37), the slot-218 apron strike into
 * the ring (31), the slot-270 second-rope dive (116), CPU perception of 31 / 32 / 116 and the +0 startup preload.
 * Every scenario runs the real StrikePreview with real clips and the canonical models' normalized hit radii.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";

// M1-D6: prove the apron strikes never reach the milestone-4 guard chooser (it throws for state 31).
vi.mock("../../src/game/combat/guardRules", async importOriginal => {
  const actual = await importOriginal<typeof import("../../src/game/combat/guardRules")>();
  return { ...actual, guardAnswer: vi.fn(actual.guardAnswer) };
});
import { clipDefinition } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { resolveMatchDevFixture } from "../../src/data/combat/matchDevFixture";
import { ringGeometry } from "../../src/data/combat/movement";
import { singlesRosterEntries, singlesRosterRecord } from "../../src/data/combat/singlesRoster";
import { COMBAT_MODEL_ROOT_SCALE } from "../../src/data/combat/skeleton";
import { loadStrikeClips, strikeClipFiles } from "../../src/data/combat/strikeClips";
import type { StrikeClipLibrary } from "../../src/data/combat/strikeClips";
import type { ResolvedMoveset } from "../../src/data/combat/types";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { PerceptionAdapter } from "../../src/game/combat/cpu/perception";
import { angleDifference, bearing, distance, rotate, unit } from "../../src/game/combat/geometry";
import { guardAnswer } from "../../src/game/combat/guardRules";
import { LOCATION, MAT_HEIGHT } from "../../src/game/combat/location";
import { Match } from "../../src/game/combat/Match";
import { lyingPoseFile } from "../../src/game/combat/reactionRules";
import { diveStrikePoints } from "../../src/game/combat/strikeGeometry";
import { RECOVERING_ATTACK_ENTRY } from "../../src/game/combat/strikes";
import { STATE } from "../../src/game/combat/types";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import { VirtualPad } from "../../src/game/VirtualController";
import type { VirtualInput } from "../../src/game/VirtualController";
import { createRuntimePerceptionPorts } from "../../src/ui/combat/matchBootstrap";
import { StrikePreview } from "../../src/ui/combat/strikePreview";
import type { CombatGap } from "../../src/ui/combat/strikePreview";

const bytes = async (path: string) => {
  const data = await readFile(new URL(`../../${path}`, import.meta.url));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
};
const entry = (id: string) => combatCatalog.wrestlers.find(w => w.profile.id === id)!;
const masterOf = (file: number) => [...combatCatalog.masters.values()].find(m => m.actorFile === file && !m.noAnimation)!;
const RECOVERING_FILES = [15726, 15727, 15728, 15729, 15730, 15731, 15732, 15733, 15734, 15735, 15736] as const;
const APRON_FILES = [16861, 16862, 16863] as const;
const SECOND_ROPE_FILES = [16813, 16814, 16815, 16816, 16817] as const;
const KNEEL_RISE = 12157;

let clips: StrikeClipLibrary;
let austinRadii: readonly number[];
let akiRadii: readonly number[];
beforeAll(async () => {
  const normalized = { rootScale: COMBAT_MODEL_ROOT_SCALE };
  [clips, austinRadii, akiRadii] = await Promise.all([
    loadStrikeClips([entry("steve-austin").moveset, entry("edge").moveset], combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", normalized, bytes),
    loadModelHitRadii("assets/characters/models/aki_man.glb", normalized, bytes),
  ]);
  // Every 217 file stays preloaded (soloStrikeSlots); 218 / 270 files are only cached here so a test can assert the
  // on-demand request (positionalResource stages them through `load` on first use).
  await clips.load([...RECOVERING_FILES, ...APRON_FILES, ...SECOND_ROPE_FILES]);
});

/** Austin's moveset with `slot` taken by the master that plays `file`, or removed. */
function withSlot(slot: number, file: number | null, base: ResolvedMoveset = entry("steve-austin").moveset): ResolvedMoveset {
  const slots = new Map(base.slots);
  if (file === null) {
    slots.delete(slot);
    return { ...base, slots };
  }
  const master = masterOf(file), prior = base.slots.get(slot);
  slots.set(slot, { slot, master: master.id, record: master.record, filledBy: prior?.filledBy ?? "stored", continuationSlot: null, parentSlot: null });
  return { ...base, slots };
}

interface RigOptions {
  readonly moveset?: ResolvedMoveset;
  readonly cpu?: boolean;
}

function rig({ moveset = entry("steve-austin").moveset, cpu = false }: RigOptions = {}) {
  const load = vi.fn(clips.load);
  const gaps: CombatGap[] = [];
  const preview = new StrikePreview(clips, w => (w.index === 0 ? austinRadii : akiRadii), file => clipDefinition(file).placement!,
    load, { onGap: gap => gaps.push(gap) }, ringGeometry);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const actor = match.addWrestler({ ...entry("steve-austin"), moveset, state: 1, source: pads[0], regions: preview.regions,
    control: { kind: cpu ? "cpu" : "human" }, body: { position: { x: 0, y: MAT_HEIGHT, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 } });
  const target = match.addWrestler({ ...entry("edge"), state: 1, source: pads[1], regions: preview.regions,
    body: { position: { x: 0, y: MAT_HEIGHT, z: 200 }, yaw: 180, speed: 2, movementStyle: 0 } });
  preview.motion.initializeFocus(match);
  const draw = vi.spyOn(match.rng, "draw").mockReturnValue(999);
  const tick = (n = 1) => { for (let i = 0; i < n; i++) match.update(); };
  const wait = async () => {
    for (let i = 0; i < 200 && preview.loadingMove; i++) await new Promise(resolve => setTimeout(resolve, 2));
    expect(preview.loadingMove).toBe(false);
  };
  const press = (input: VirtualInput, index = 0) => {
    pads[index].setInput(input, true);
    pads[index].setInput(input, false);
  };
  return { preview, match, pads, actor, target, tick, wait, press, load, gaps, draw };
}
type Rig = ReturnType<typeof rig>;

const file = (w: Wrestler) => w.body!.animation!.clip.file;

function place(w: Wrestler, code: number, x: number, z: number, yaw: number): void {
  const b = w.body!;
  Object.assign(b.position, { x, z });
  b.loc.applyCode(code, b.position);
  b.yaw = b.previousYaw = yaw;
  b.previousPosition = { ...b.position };
  b.loc.updateSides(b.position, b.pelvis);
  b.commitPose(true);
}

/** Lay `w` face up (end code 20) in 49 with a long get-up clock and its drawn pelvis at (x, z). */
function layDown(s: Rig, w: Wrestler, x: number, z: number, yaw: number): void {
  place(w, 1, x, z, yaw);
  w.setEndPosture(20);
  s.match.setState(w, STATE.LYING);
  s.preview.timers.extendGetUp(w, 600);
  w.body!.rebasePelvis({ x, z });
  w.body!.commitPose(true);
}

// ------------------------------------------------------------------------------------------------ slot 217

describe("slot 217 recovering attack: 79 → 37 (M1-D1..M1-D4)", () => {
  /** The actor rises face up from 79 at (0, -170); the target stands `d` cm ahead. */
  function rising(recoveringFile: number | null, d = 100, { cpu = false, targetFacing = 180 }: { cpu?: boolean; targetFacing?: number } = {}) {
    const s = rig({ moveset: withSlot(217, recoveringFile), cpu });
    place(s.actor, 1, 0, -170, 0);
    place(s.target, 1, 0, -170 + d, targetFacing);
    s.preview.motion.initializeFocus(s.match);
    s.actor.setEndPosture(20);
    s.match.setState(s.actor, STATE.GETTING_UP);
    return s;
  }
  interface Trace { readonly state: number; readonly file: number; readonly elapsed: number; readonly length: number }
  const trace = (w: Wrestler): Trace => {
    const player = w.body!.animation!;
    return { state: w.state, file: player.clip.file, elapsed: player.elapsed, length: player.clip.length };
  };
  /** Tick until `w` leaves 79, pressing R + B at `pressAt` (ticks from now); returns the last 79 sample and the first after. */
  function runGetUp(s: Rig, pressAt: (t: Trace, tick: number) => boolean) {
    let pressed = false, last: Trace | null = null, pressTrace: Trace | null = null;
    for (let i = 0; i < 80 && s.actor.state === STATE.GETTING_UP; i++) {
      last = trace(s.actor);
      if (!pressed && pressAt(last, i)) {
        s.pads[0].setInput("r", true);
        s.press("b");
        pressed = true;
        pressTrace = last;
      }
      s.tick();
      s.pads[0].setInput("r", false);
    }
    return { last: last!, after: trace(s.actor), pressTrace };
  }

  it.each(RECOVERING_FILES.map(f => [f, RECOVERING_ATTACK_ENTRY.get(f)!] as const))(
    "file %i latches a phase-1 R + B and enters 37 exactly where 12157 reaches sample %i", (recoveringFile, sample) => {
      const s = rising(recoveringFile);
      const { last, after, pressTrace } = runGetUp(s, t => t.file !== KNEEL_RISE && t.elapsed === 5);
      expect(pressTrace!.file).toBe(12153);
      expect([after.state, after.file, s.actor.frame, after.elapsed]).toEqual([STATE.RECOVERING_ATTACK, recoveringFile, 0, 0]);
      // The update that started 37 was the one whose advance would have drawn 12157 `sample` (or handed phase 1
      // over to 12157 sample 0): strike sample 0 takes that sample's place.
      if (sample === 0) expect([last.file, last.elapsed + 1]).toEqual([12153, last.length]);
      else expect([last.file, last.elapsed + 1]).toEqual([KNEEL_RISE, sample]);
      expect(s.preview.combat.strikes.activeMove(s.actor)?.slot).toBe(217);
      expect(s.gaps).toEqual([]);
    });

  it("a press during 12157 before the sample latches too; at the sample it starts at once; after it, 79 finishes", () => {
    // Body Tackle (15726) enters at 12157 sample 9.
    const early = rising(15726);
    const a = runGetUp(early, t => t.file === KNEEL_RISE && t.elapsed === 3);
    expect([a.last.file, a.last.elapsed + 1, a.after.state]).toEqual([KNEEL_RISE, 9, STATE.RECOVERING_ATTACK]);
    const at = rising(15726);
    const b = runGetUp(at, t => t.file === KNEEL_RISE && t.elapsed === 8);
    expect([b.pressTrace!.elapsed, b.last.elapsed, b.after.state]).toEqual([8, 8, STATE.RECOVERING_ATTACK]);
    // Rising Clothesline (15727) enters at sample 0: a press at 12157 sample 3 is late and declined.
    const late = rising(15727);
    const c = runGetUp(late, t => t.file === KNEEL_RISE && t.elapsed === 3);
    expect(c.pressTrace!.elapsed).toBe(3);
    expect(c.after.state).toBe(STATE.BACK_TO_STANCE);
    late.tick(30);
    expect(late.actor.state).toBe(STATE.STANDING);
    expect(late.preview.combat.strikes.activeMove(late.actor)).toBeNull();
  });

  it("the latch suppresses the getting-up taunt; a declined late press leaves the taunt available", () => {
    const s = rising(15726);
    const taunt = vi.spyOn(s.preview.taunts, "requestGettingUp");
    let latchedCalls = 0;
    for (let i = 0; i < 80 && s.actor.state === STATE.GETTING_UP; i++) {
      if (i === 2) {
        s.pads[0].setInput("r", true);
        s.press("b");
      }
      const before = taunt.mock.calls.length;
      s.tick();
      s.pads[0].setInput("r", false);
      if (i >= 2 && s.preview.combat.strikes.recoveringLatched(s.actor)) latchedCalls += taunt.mock.calls.length - before;
    }
    expect(s.actor.state).toBe(STATE.RECOVERING_ATTACK);
    expect(latchedCalls).toBe(0);
    expect(taunt.mock.calls.length).toBe(2);
  });

  it("quick recovery 78 never starts 37, and neither does a CPU or a press without R", () => {
    const quick = rig({ moveset: withSlot(217, 15727) });
    quick.actor.setEndPosture(20);
    quick.match.setState(quick.actor, STATE.QUICK_RECOVERY);
    const seen = new Set<number>();
    for (let i = 0; i < 60 && quick.actor.state === STATE.QUICK_RECOVERY; i++) {
      quick.pads[0].setInput("r", true);
      quick.press("b");
      quick.tick();
      seen.add(quick.actor.state);
    }
    expect(seen.has(STATE.RECOVERING_ATTACK)).toBe(false);

    const cpu = rising(15727, 100, { cpu: true });
    expect(runGetUp(cpu, t => t.elapsed === 5).after.state).toBe(STATE.BACK_TO_STANCE);
    const noR = rising(15727);
    let latched = false;
    for (let i = 0; i < 80 && noR.actor.state === STATE.GETTING_UP; i++) {
      if (i === 5) noR.press("b");
      noR.tick();
      latched ||= noR.preview.combat.strikes.recoveringLatched(noR.actor);
    }
    expect([latched, noR.actor.state]).toEqual([false, STATE.BACK_TO_STANCE]);
    // A wrestler without slot 217 is never latched.
    const none = rising(null);
    expect(runGetUp(none, t => t.elapsed === 5).after.state).toBe(STATE.BACK_TO_STANCE);
  });
  /** Per-joint mean and pelvis distance between two drawn poses. */
  const poseStep = (a: readonly { x: number; y: number; z: number }[], b: readonly { x: number; y: number; z: number }[]) => ({
    mean: a.reduce((sum, p, k) => sum + Math.hypot(p.x - b[k].x, p.y - b[k].y, p.z - b[k].z), 0) / a.length,
    pelvis: Math.hypot(a[0].x - b[0].x, a[0].y - b[0].y, a[0].z - b[0].z),
  });
  /** Run 37 to its exit; the drawn step between its last pose and the next state's first pose. */
  function finish(s: Rig) {
    const targetStates = new Set<number>();
    let last = s.actor.body!.joints;
    for (let i = 0; i < 120 && s.actor.state === STATE.RECOVERING_ATTACK; i++) {
      last = s.actor.body!.joints;
      s.tick();
      targetStates.add(s.target.state);
    }
    return { targetStates, exit: poseStep(last, s.actor.body!.joints) };
  }

  it.each(RECOVERING_FILES.map(f => [f, clipDefinition(f).endCode] as const))(
    "file %i (end code %i) connects at 100 cm and leaves 37 without a pose pop", (recoveringFile, code) => {
      const s = rising(recoveringFile);
      runGetUp(s, t => t.file !== KNEEL_RISE && t.elapsed === 5);
      expect(s.actor.state).toBe(STATE.RECOVERING_ATTACK);
      const { targetStates, exit } = finish(s);
      expect(s.preview.strikeEffects).toBe(1);
      expect([...targetStates].some(state => state === STATE.STRIKE_REACTION || state === STATE.STAGGERING)).toBe(true);
      if (code === 46) {
        // M1-D3: Jumping Wheel Kick lies down in 49 on lyingPoseFile(46) = 12520 with a fresh get-up clock.
        expect([s.actor.state, file(s.actor), s.actor.posture.lying, lyingPoseFile(46)]).toEqual([STATE.LYING, 12520, true, 12520]);
        // lastDamage 0 after contact: the get-up clock allows an immediate rise through 79.
        expect(s.preview.condition.snapshot(s.actor).lastDamage).toBe(0);
        const seen = new Set<number>();
        for (let i = 0; i < 60 && s.actor.state !== STATE.STANDING; i++) { s.tick(); seen.add(s.actor.state); }
        expect(seen.has(STATE.GETTING_UP)).toBe(true);
      } else {
        // M1-D3: code 2 rises from the kneel through 12157 (CS-D9); code 1 keeps the 12519 stance.
        expect([s.actor.state, file(s.actor)]).toEqual([STATE.BACK_TO_STANCE, code === 2 ? KNEEL_RISE : 12519]);
      }
      // Without the M1-D3 exits, the code-2 clips popped 37–41 cm and Jumping Wheel Kick about 1 m.
      expect(exit.mean).toBeLessThan(12);
      expect(exit.pelvis).toBeLessThan(code === 46 ? 15 : 12);
      for (let i = 0; i < 400 && s.actor.state !== STATE.STANDING; i++) s.tick();
      expect(s.actor.state).toBe(STATE.STANDING);
      expect(s.gaps).toEqual([]);
    });

  it("a whiffed Jumping Wheel Kick (15729) lies down with lastDamage 25, as a missed dive", () => {
    const s = rising(15729, 600);
    runGetUp(s, t => t.file !== KNEEL_RISE && t.elapsed === 5);
    finish(s);
    expect([s.preview.strikeEffects, s.actor.state, file(s.actor)]).toEqual([0, STATE.LYING, 12520]);
    expect(s.preview.condition.snapshot(s.actor).lastDamage).toBe(25);
    expect(s.preview.timers.snapshot(s.actor).getUp).toBeGreaterThan(0);
  });

  it("a front guard blocks 37 into 77 with no counter; turned away it takes 45 (M1-D4)", () => {
    const guarded = (facing: number) => {
      const s = rising(15727, 100, { targetFacing: facing });
      s.draw.mockReturnValue(1);
      s.pads[1].setInput("r", true);
      s.preview.combat.guard.start(s.target, s.match);
      const counter = vi.spyOn(s.preview.combat.counters, "counter");
      runGetUp(s, t => t.file !== KNEEL_RISE && t.elapsed === 5);
      expect(s.actor.state).toBe(STATE.RECOVERING_ATTACK);
      // The guard turns toward its focus every update; hold the facing for the strike.
      const targetStates = new Set<number>();
      for (let i = 0; i < 60 && s.actor.state === STATE.RECOVERING_ATTACK; i++) {
        s.target.body!.yaw = facing;
        s.tick();
        targetStates.add(s.target.state);
      }
      return { s, targetStates, counter };
    };
    const front = guarded(180);
    expect(front.targetStates.has(STATE.BLOCK)).toBe(true);
    expect([...front.targetStates].some(state => [45, 53, 100, 101, 105, 106, 144].includes(state))).toBe(false);
    expect(front.counter).not.toHaveBeenCalled();
    expect([front.s.preview.strikeEffects, front.s.preview.blockEffects]).toEqual([0, 1]);
    const back = guarded(0);
    expect(back.targetStates.has(STATE.STRIKE_REACTION)).toBe(true);
    expect(back.targetStates.has(STATE.BLOCK)).toBe(false);
    expect(back.s.preview.strikeEffects).toBe(1);
  });

});


// ------------------------------------------------------------------------------------------------ slot 218

describe("slot 218 apron strike into the ring: 31 (M1-D5..M1-D7)", () => {
  /** The actor stands on the south apron (side 0, facing the ring); D-pad down is inward, up is outward. */
  function apron({ file: apronFile = 16861, cpu = false, moveset }: { file?: number; cpu?: boolean; moveset?: ResolvedMoveset } = {}) {
    const s = rig({ moveset: moveset ?? withSlot(218, apronFile), cpu });
    place(s.actor, 3, 0, 265, 180);
    return s;
  }
  function seat(s: Rig, code: number, z: number, yaw: number, x = 0) {
    place(s.target, code, x, z, yaw);
    s.preview.motion.initializeFocus(s.match);
  }
  /** Press B (optionally with a held D-pad direction); returns the state after the press update. */
  function strikeB(s: Rig, direction?: VirtualInput) {
    if (direction) s.pads[0].setInput(direction, true);
    s.press("b");
    s.tick();
    if (direction) s.pads[0].setInput(direction, false);
    return s.actor.state;
  }
  /** Run the apron strike to its stance return; the actor's states and files in order. */
  function settle(s: Rig) {
    const path: string[] = [], targetStates = new Set<number>();
    for (let i = 0; i < 80 && (s.actor.state !== STATE.STANDING || !path.length); i++) {
      const step = `${s.actor.state}:${file(s.actor)}`;
      if (path.at(-1) !== step) path.push(step);
      s.tick();
      targetStates.add(s.target.state);
    }
    path.push(`${s.actor.state}:${file(s.actor)}`);
    return { path, targetStates };
  }

  it.each([["inward D-pad", "down" as const], ["neutral D-pad with a ring focus", undefined]])(
    "%s stages 16861 on demand, then starts 31 facing the ring and kicks the ring target", async (_label, direction) => {
      const s = apron();
      seat(s, 1, 190, 0);
      // M1-D7: Strategy A. The first press stages the actor file (+0 startup preload) and waits one update.
      expect(strikeB(s, direction)).toBe(STATE.STANDING);
      expect(s.load.mock.calls).toEqual([[[16861]]]);
      expect(s.preview.loadingMove).toBe(true);
      await s.wait();
      s.tick();
      // M1-D6: no +180° flip; the apron stance already faces into the ring (baseSide 0 → yaw 180).
      expect([s.actor.state, file(s.actor), s.actor.body!.yaw, s.actor.body!.loc.bits]).toEqual([STATE.APRON_STRIKE_TO_RING, 16861, 180, LOCATION.APRON]);
      expect(s.preview.combat.strikes.activeMove(s.actor)?.slot).toBe(218);
      const { path, targetStates } = settle(s);
      // M1-D6: 31 → 48 (one update of apron stance 11745) → 1, still on the apron.
      expect(path).toEqual(["31:16861", "48:11745", "1:11745"]);
      expect(s.actor.body!.loc.bits).toBe(LOCATION.APRON);
      expect([...targetStates].some(state => state === STATE.STRIKE_REACTION || state === STATE.STAGGERING)).toBe(true);
      expect(s.preview.strikeEffects).toBe(1);
      // A second strike reuses the staged file and starts on the press update.
      expect(strikeB(s)).toBe(STATE.APRON_STRIKE_TO_RING);
      expect(s.load).toHaveBeenCalledTimes(1);
      expect(s.gaps).toEqual([]);
    });

  it.each([[16862, 150], [16863, 190]] as const)("Austin with file %i hits a ring target at %i cm radial with a strong (HIT.STRONG) strike", async (apronFile, z) => {
    const s = apron({ file: apronFile });
    seat(s, 1, z, 0);
    const receive = vi.spyOn(s.preview.combat.reactions, "receive");
    strikeB(s);
    await s.wait();
    s.tick();
    expect([s.actor.state, file(s.actor)]).toEqual([STATE.APRON_STRIKE_TO_RING, apronFile]);
    const { path, targetStates } = settle(s);
    expect(path[0]).toBe(`31:${apronFile}`);
    expect(path.slice(1)).toEqual(["48:11745", "1:11745"]);
    expect(receive).toHaveBeenCalledTimes(1);
    expect(receive.mock.calls[0][2]).toBe(0x2);
    expect([...targetStates].some(state => state === STATE.STRIKE_REACTION || state === STATE.STAGGERING)).toBe(true);
  });

  it("a front guard in the ring blocks 31 into 77 without the guard chooser or an apron counter; turned away it is hit", async () => {
    const guarded = async (facing: number) => {
      const s = apron();
      seat(s, 1, 190, facing);
      s.pads[1].setInput("r", true);
      s.preview.combat.guard.start(s.target, s.match);
      const counter = vi.spyOn(s.preview.combat.counters, "counter");
      const sharedApron = vi.spyOn(s.preview.positionPairs, "sharedApron");
      vi.mocked(guardAnswer).mockClear();
      strikeB(s);
      await s.wait();
      const targetStates = new Set<number>();
      for (let i = 0; i < 40 && (s.actor.state !== STATE.STANDING || i < 2); i++) {
        s.target.body!.yaw = facing;
        // Before M1-D6 this threw "This guard chooser requires an ordinary milestone-4 strike".
        expect(() => s.tick()).not.toThrow();
        targetStates.add(s.target.state);
      }
      return { s, targetStates, counter, sharedApron };
    };
    const front = await guarded(0);
    expect(front.targetStates.has(STATE.BLOCK)).toBe(true);
    expect(vi.mocked(guardAnswer)).not.toHaveBeenCalled();
    expect(front.counter).not.toHaveBeenCalled();
    expect(front.sharedApron).not.toHaveBeenCalled();
    expect([front.s.preview.strikeEffects, front.s.preview.blockEffects]).toEqual([0, 1]);
    expect(front.s.actor.state).toBe(STATE.STANDING);
    const back = await guarded(180);
    expect(back.targetStates.has(STATE.BLOCK)).toBe(false);
    expect(vi.mocked(guardAnswer)).not.toHaveBeenCalled();
    expect(back.s.preview.strikeEffects).toBe(1);
  });

  it("219 regression: neutral B at a floor focus and outward B at a ring focus kick to the floor in 32", () => {
    const floor = apron();
    seat(floor, 2, 330, 180);
    expect(strikeB(floor)).toBe(STATE.APRON_STRIKE_TO_FLOOR);
    expect(file(floor.actor)).toBe(16864);
    const floorRun = settle(floor);
    expect(floorRun.targetStates.has(STATE.STAGGERING) || floorRun.targetStates.has(STATE.STRIKE_REACTION)).toBe(true);
    expect(floorRun.path.slice(-2)).toEqual(["48:11745", "1:11745"]);
    // M1-D5: the D-pad overrides the focus side.
    const outward = apron();
    seat(outward, 1, 190, 0);
    expect(strikeB(outward, "up")).toBe(STATE.APRON_STRIKE_TO_FLOOR);
    const inward = apron();
    seat(inward, 2, 330, 180);
    expect(strikeB(inward, "down")).toBe(STATE.STANDING);
    expect(inward.load.mock.calls).toEqual([[[16861]]]);
    for (const s of [floor, outward, inward]) expect(s.gaps).toEqual([]);
  });

  it("declines an apron focus (220/221 deferred), a ring focus in transition, a CPU and a wrestler without 218", () => {
    const declined = (s: Rig) => {
      s.tick();
      expect([STATE.APRON_STRIKE_TO_RING, STATE.APRON_STRIKE_TO_FLOOR]).not.toContain(s.actor.state);
      expect(s.load).not.toHaveBeenCalled();
    };
    const apronFocus = apron();
    seat(apronFocus, 3, 265, 180, 150);
    apronFocus.press("b");
    declined(apronFocus);
    const busy = apron();
    seat(busy, 1, 190, 0);
    busy.target.setEndPosture(2);
    busy.preview.motion.prepareKneelRise(busy.target);
    busy.match.setState(busy.target, STATE.BACK_TO_STANCE);
    busy.press("b");
    declined(busy);
    const cpu = apron({ cpu: true });
    seat(cpu, 1, 190, 0);
    cpu.press("b");
    declined(cpu);
    const none = apron({ moveset: withSlot(218, null) });
    seat(none, 1, 190, 0);
    none.press("b");
    declined(none);
  });
});

// ------------------------------------------------------------------------------------------------ slot 270

describe("slot 270 second-rope dive: real state 116 end to end (M1-D9..M1-D13)", () => {
  const corner = ringGeometry.corners[0], outward = unit(corner), outwardYaw = bearing(outward);
  const diagonal = (along: number) => ({ x: corner.x - outward.x * along, z: corner.z - outward.z * along });
  /**
   * The actor stands 50 cm in from corner 0 (inside the 73.5 cm corner radius); the target lies face up with its
   * drawn pelvis `along` cm in from the corner on the diagonal, at yaw `lie`.
   */
  function cornered({ diveFile = 16817 as number | null, along = 240, lie = 225, moveset }: {
    diveFile?: number | null; along?: number; lie?: number; moveset?: ResolvedMoveset;
  } = {}) {
    const s = rig({ moveset: moveset ?? withSlot(270, diveFile) });
    const stand = diagonal(50);
    place(s.actor, 1, stand.x, stand.z, outwardYaw);
    const lying = diagonal(along);
    layDown(s, s.target, lying.x, lying.z, lie);
    s.preview.motion.initializeFocus(s.match);
    return s;
  }
  /** Press A with the D-pad held into corner 0 (Up + Right), or without it. */
  function cornerA(s: Rig, intoCorner = true) {
    if (intoCorner) for (const input of ["up", "right"] as const) s.pads[0].setInput(input, true);
    s.press("a");
    s.tick();
    for (const input of ["up", "right"] as const) s.pads[0].setInput(input, false);
    return s.actor.state;
  }
  /** Stage the dive (first press loads its file on demand) and launch it on the next update. */
  async function launch(s: Rig) {
    expect(cornerA(s)).toBe(STATE.STANDING);
    expect(s.preview.loadingMove).toBe(true);
    await s.wait();
    s.tick();
    expect(s.actor.state).toBe(STATE.SECOND_ROPE_DIVE);
  }
  /** Fly the dive to its end; the target's aim joint at launch and the strike-point centroid at the hit window. */
  function fly(s: Rig) {
    const move = availableAttack(s.actor.moveset!, 270, combatCatalog)!;
    const aim = { ...s.target.body!.joints[move.record.diveAimJoint - 1] };
    const window = combatCatalog.timings.get(move.master.actorFile)!.windowBegin;
    const points = diveStrikePoints(move.record.strikePoints[0]);
    let windowError = Infinity, last = s.actor.body!.pelvis, endpoint = last;
    const targetStates = new Set<number>();
    for (let i = 0; i < 200 && s.actor.state === STATE.SECOND_ROPE_DIVE; i++) {
      last = s.actor.body!.pelvis;
      s.tick();
      targetStates.add(s.target.state);
      const joints = s.actor.body!.joints;
      if (s.actor.state === STATE.SECOND_ROPE_DIVE && s.actor.body!.animation!.frame === window) {
        const centroid = { x: points.reduce((sum, k) => sum + joints[k - 1].x, 0) / points.length,
          z: points.reduce((sum, k) => sum + joints[k - 1].z, 0) / points.length };
        windowError = distance(centroid, aim);
      }
      endpoint = s.actor.body!.pelvis;
    }
    return { move, windowError, exitStep: distance(last, endpoint), targetStates };
  }

  it.each(SECOND_ROPE_FILES.map(f => [f, clipDefinition(f).endCode] as const))(
    "file %i (end code %i): corner A stands 66 cm out facing the corner, steers onto the lying target and lands cleanly", async (diveFile, code) => {
      const s = cornered({ diveFile });
      const getUp = s.preview.timers.snapshot(s.target).getUp;
      const spirit = vi.spyOn(s.preview.spirit, "change");
      // M1-D13: Strategy A. Only the actor file is staged, on the first press.
      await launch(s);
      expect(s.load.mock.calls).toEqual([[[diveFile]]]);
      const b = s.actor.body!, timing = combatCatalog.timings.get(diveFile)!;
      // M1-D10: 66 cm from the corner point; the body faces the corner (flag-8 turn) within the ±20° inward clamp.
      expect(distance(b.position, corner)).toBeCloseTo(66, 6);
      expect(Math.abs(angleDifference(b.yaw, outwardYaw))).toBeLessThanOrEqual(20 + 1e-9);
      expect(s.preview.turnbuckle.activeMove(s.actor)?.slot).toBe(270);
      // M1-D9: the lying target's get-up clock is extended by the flight end (one update has since elapsed).
      expect(s.preview.timers.snapshot(s.target).getUp).toBe(getUp + timing.rawBytes[12] - 2);
      const { windowError, exitStep, targetStates } = fly(s);
      // M1-D11: the steered strike point arrives within 10 cm of the target's aim joint (minTravel 0).
      expect(windowError).toBeLessThanOrEqual(10);
      expect(targetStates.has(99)).toBe(true);
      // M1-D12: no landing outcome, no auto-pin; the next clip starts at the landed pelvis. The step spans the exit
      // update, so it includes the dive clip's own last-frame motion (1 cm for Leg Drop); unrebased it was 43–112 cm.
      expect(targetStates.has(STATE.PIN_RECEIVER)).toBe(false);
      expect(exitStep).toBeLessThan(2);
      if (code === 2) expect([s.actor.state, file(s.actor)]).toEqual([STATE.BACK_TO_STANCE, KNEEL_RISE]);
      else if (code === 13) expect([s.actor.state, file(s.actor)]).toEqual([STATE.BACK_TO_STANCE, 12519]);
      else expect([s.actor.state, file(s.actor), s.actor.posture.lying]).toEqual([STATE.LYING, lyingPoseFile(code), true]);
      expect(spirit.mock.calls.some(([w, amount]) => w === s.actor && amount === -10)).toBe(false);
      expect(s.gaps).toEqual([]);
    });

  it("Banzai Drop (16813) uses minTravel 0: a near target lands within 10 cm on 23 cm of travel instead of a forced 100 cm", async () => {
    const s = cornered({ diveFile: 16813, along: 200 });
    await launch(s);
    const dive = (s.preview.turnbuckle as unknown as { dives: WeakMap<Wrestler, { travel: number }> }).dives.get(s.actor)!;
    expect(dive.travel).toBeLessThan(30);
    const { windowError } = fly(s);
    expect(windowError).toBeLessThanOrEqual(10);
    expect(s.actor.state).toBe(STATE.BACK_TO_STANCE);
  });

  it("a miss costs the diver 10 Spirit and still rebases the landing", async () => {
    const s = cornered({ diveFile: 16817 });
    await launch(s);
    // The target rolls clear across the ring before the flight.
    const clear = diagonal(520);
    s.target.body!.position.x += clear.x - s.target.body!.pelvis.x;
    s.target.body!.position.z += clear.z - s.target.body!.pelvis.z;
    const spirit = vi.spyOn(s.preview.spirit, "change");
    const { exitStep, targetStates } = fly(s);
    expect(targetStates.has(99)).toBe(false);
    expect(spirit.mock.calls.filter(([w, amount]) => w === s.actor && amount === -10)).toHaveLength(1);
    expect([s.actor.state, file(s.actor)]).toEqual([STATE.LYING, lyingPoseFile(21)]);
    expect(s.preview.condition.snapshot(s.actor).lastDamage).toBe(25);
    expect(exitStep).toBeLessThan(2);
  });

  it("corner A takes priority over the ground grapple; off the corner, without 270 or at a standing focus, A grabs", async () => {
    // A lying focus 74 cm away: plain A starts the ground grapple (70) ...
    const plain = cornered({ along: 124 });
    cornerA(plain, false);
    expect(plain.actor.state).toBe(STATE.GROUND_GRAPPLE_ACTOR);
    // ... and corner A dives instead.
    const dive = cornered({ along: 124 });
    await launch(dive);
    // Rock-style movesets without 270 (8/23 Singles wrestlers) fall through to the grab.
    const without = cornered({ diveFile: null, along: 124 });
    cornerA(without);
    expect(without.actor.state).toBe(STATE.GROUND_GRAPPLE_ACTOR);
    expect(without.load).not.toHaveBeenCalled();
    // A standing focus is no second-rope target: A is a grapple attempt (80).
    const standing = cornered({ along: 160 });
    standing.target.setEndPosture(1);
    standing.match.setState(standing.target, STATE.STANDING);
    cornerA(standing);
    expect(standing.actor.state).toBe(STATE.GRAPPLE_ATTEMPT);
    // A focus getting up (79) is in transition.
    const rising = cornered({ along: 240 });
    rising.match.setState(rising.target, STATE.GETTING_UP);
    cornerA(rising);
    expect(rising.actor.state).not.toBe(STATE.SECOND_ROPE_DIVE);
    expect(rising.load).not.toHaveBeenCalled();
    // A CPU never starts 116.
    const cpu = rig({ moveset: withSlot(270, 16817), cpu: true });
    place(cpu.actor, 1, diagonal(50).x, diagonal(50).z, outwardYaw);
    layDown(cpu, cpu.target, diagonal(240).x, diagonal(240).z, 225);
    cpu.preview.motion.initializeFocus(cpu.match);
    cornerA(cpu);
    expect(cpu.actor.state).not.toBe(STATE.SECOND_ROPE_DIVE);
    expect(cpu.load).not.toHaveBeenCalled();
  });

  it("the staged request is dropped when the diver leaves state 1 before the file arrives", async () => {
    const s = cornered();
    expect(cornerA(s)).toBe(STATE.STANDING);
    s.pads[0].setInput("r", true);
    s.tick();
    expect(s.actor.state).toBe(STATE.GUARD);
    s.pads[0].setInput("r", false);
    await s.wait();
    for (let i = 0; i < 20 && s.actor.state !== STATE.STANDING; i++) s.tick();
    s.tick(2);
    expect(s.actor.state).toBe(STATE.STANDING);
  });
});

// ------------------------------------------------------------------------------------------------ cross-cutting

describe("CPU perception and the +0 startup preload (M1-D14)", () => {
  it.each([[STATE.APRON_STRIKE_TO_RING, 31], [STATE.APRON_STRIKE_TO_FLOOR, 32], [STATE.SECOND_ROPE_DIVE, 116], [STATE.RECOVERING_ATTACK, 37]])(
    "state %i reads as an attack", (state, id) => {
      expect(state).toBe(id);
      const s = rig();
      // Commit the leaf without its enter hook: perception reads only the numeric leaf.
      s.actor.commitState(state, 0);
      const facts = new PerceptionAdapter().snapshotFacts(s.target, s.match, createRuntimePerceptionPorts(s.preview, null));
      expect([facts.focusIndex, facts.focus?.visible.actionId, facts.focus?.visible.phase]).toEqual([s.actor.index, id, "attack"]);
    });

  it("slots 218 and 270 stay on demand: 537 Match Dev / 914 Singles startup files", () => {
    const singles = singlesRosterEntries().map(({ id }) => singlesRosterRecord(id).moveset);
    const startup = strikeClipFiles(singles, combatCatalog);
    expect(startup).toHaveLength(914);
    expect(resolveMatchDevFixture().startupClipFiles).toHaveLength(537);
    for (const f of [...APRON_FILES, ...SECOND_ROPE_FILES]) expect(startup).not.toContain(f);
    // Slot 217 is preloaded with the solo strikes for every Singles owner.
    for (const moveset of singles) {
      const recovering = availableAttack(moveset, 217, combatCatalog);
      if (recovering) expect(startup).toContain(recovering.master.actorFile);
    }
  });
});
