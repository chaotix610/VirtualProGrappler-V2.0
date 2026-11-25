/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/pickUp.test.ts
 *
 * Picking up a downed opponent (56/57), user-approved 2026-11-25 (docs/animations/pick-up-source-packet.md, decision log
 * §38): R from standing near an opponent in 49; R still held at the end of the lift picks him up fully, released sits
 * him up; the opponent's type-11 roll (health ≤ 128) picks the ending; the face-down counter hands off to the back hold.
 * Pure rules and data first, then real clips through the combat preview and the virtual pad.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { clipDefinition } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { groundFiles, pickUpConfig } from "../../src/data/combat/ground";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { loadStrikeClips } from "../../src/data/combat/strikeClips";
import fileMap from "../../data/animations/animation-file-map.json";
import type { ClipLibrary } from "../../src/game/combat/animation";
import type { Vec3 } from "../../src/game/combat/geometry";
import { Match } from "../../src/game/combat/Match";
import { pickUpApproach, pickUpPlan } from "../../src/game/combat/matSelection";
import { PICK_UP_ROLL_MAX_HEALTH, pickUpReversalChance } from "../../src/game/combat/reversalRules";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import { StrikePreview } from "../../src/ui/combat/strikePreview";
import { VirtualPad } from "../../src/game/VirtualController";

const roster = combatCatalog.wrestlers.slice(0, 4), movesets = roster.map(w => w.moveset);
const [ROCK, AUSTIN] = [0, 1];
const bytes = async (path: string) => {
  const buffer = await readFile(new URL(`../../${path}`, import.meta.url));
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
};
const catalogPlacement = (file: number) => {
  const placement = combatCatalog.clip(file).placement;
  if (!placement) throw new Error(`Counter file ${file} lacks paired placement`);
  return placement;
};
let clips: ClipLibrary, radii: readonly number[];
beforeAll(async () => {
  [clips, radii] = await Promise.all([loadStrikeClips(movesets, combatCatalog, bytes), loadModelHitRadii("assets/characters/models/aki_man.glb", bytes)]);
});
/** Mean joint distance between two world poses (cm). */
const poseJump = (a: readonly Vec3[], b: readonly Vec3[]) => a.reduce((sum, p, i) => sum + Math.hypot(p.x - b[i].x, p.y - b[i].y, p.z - b[i].z), 0) / a.length;
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe("pick-up rules and data (pick-up source packet, decisions 1–4)", () => {
  it("rolls type 11 on the six Spirit bands, filled evenly between the recorded ends, only at health 128 or less", () => {
    expect([100, 99, 81, 80, 61, 60, 31, 30, 11, 10, 0].map(pickUpReversalChance)).toEqual([600, 500, 500, 400, 400, 300, 300, 200, 200, 100, 100]);
    expect(PICK_UP_ROLL_MAX_HEALTH).toBe(128);
  });

  it("holds the four approaches with verified identities, baked clocks and the endings' codes", () => {
    const mapped = new Map(fileMap.animations.map(entry => [entry.file, entry.clipId]));
    for (const [ap, approach] of Object.entries(pickUpConfig.approaches)) {
      const faceUp = ap === "1" || ap === "2";
      for (const actor of [...approach.long, ...approach.short]) for (const file of [actor, actor + 1]) {
        expect(mapped.get(file)).toMatch(/^(picking-up-a-downed-target|being-picked-up-off-the-mat)-/);
        const clip = clipDefinition(file);
        expect([clip.timingSource, clip.length]).toEqual(["mat-fallback", clip.playedHalfFrames]);
        expect(groundFiles).toContain(file);
      }
      const [, , standUp, counter, half] = approach.long;
      expect(clipDefinition(standUp).endCode).toBe(1);
      expect(clipDefinition(counter).endCode).toBe(faceUp ? 3 : 1);
      expect(clipDefinition(half + 1).endCode).toBe(faceUp ? 44 : 45);
      expect(clipDefinition(approach.short[2]).endCode).toBe(faceUp ? 3 : 1);
    }
    // The face-up short form shares the long placement; the face-down one is the mesh fit.
    expect(pickUpConfig.approaches[1].shortPlacement).toEqual(pickUpConfig.approaches[1].placement);
    expect(pickUpConfig.approaches[3].shortPlacement.translation).toEqual({ x: -31, y: 0, z: 99 });
    expect(pickUpConfig.approaches[4].shortPlacement.translation).toEqual({ x: 31, y: 0, z: 99 });
  });

  it("picks the approach by posture and the side of the opponent, and the long or short form by posture", () => {
    const at = (x: number, z: number) => ({ body: { pelvis: { x, y: 90, z } } }) as unknown as Wrestler;
    const lying = (faceDown: boolean, sitting = false, yaw = 0) =>
      ({ posture: { lying: true, faceDown, sitting }, body: { position: { x: 0, y: 90, z: 0 }, yaw } }) as unknown as Wrestler;
    expect([pickUpApproach(at(50, 0), lying(false)), pickUpApproach(at(-50, 0), lying(false))]).toEqual([1, 2]);
    expect([pickUpApproach(at(50, 0), lying(true)), pickUpApproach(at(-50, 0), lying(true))]).toEqual([3, 4]);
    // In the opponent's own frame: turned 90°, his +X side points to world −Z.
    expect(pickUpApproach(at(0, -50), lying(false, false, 90))).toBe(1);
    const plan = pickUpPlan(pickUpConfig);
    expect(plan(at(50, 0), lying(false))).toMatchObject({ lift: { actor: 12248 }, pull: { actor: 12174 }, half: { actor: 12198 }, standUp: { actor: 12178 }, counter: { actor: 12182 } });
    expect(plan(at(-50, 0), lying(true, true))).toMatchObject({ lift: { actor: 12231 }, pull: null, half: null, standUp: { actor: 12235 }, counter: { actor: 12239 }, faceDown: true });
    expect(plan(at(50, 0), { posture: { lying: false, faceDown: false, sitting: false } } as unknown as Wrestler)).toBeNull();
  });
});

/** Rock standing at (`side` × 60, 10) facing +Z; Austin lying (posture given) at the origin, held down. */
function downed(faceDown: boolean, sitting: boolean, side: 1 | -1, health = 255, seed = 1n) {
  const preview = new StrikePreview(clips, radii, catalogPlacement);
  const match = new Match({ seed, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const [a, t] = [ROCK, AUSTIN].map((profile, index) => match.addWrestler({ source: pads[index], ...roster[profile], state: 1,
    regions: preview.regions, body: { position: { x: index ? 0 : side * 60, y: 90, z: index ? 0 : 10 }, yaw: 0, speed: 2, movementStyle: 0 } }));
  preview.motion.initializeFocus(match);
  t.posture = { lying: true, faceDown, sitting };
  match.setState(t, 49);
  preview.timers.extendGetUp(t, 400);
  if (health < 255) preview.condition.set(t, { health });
  preview.spirit.set(t, { spirit: 100 });
  return { preview, match, pads, a, t };
}

/** Presses R (held or released after the press), then records every update until the pick-up ends. */
function pickUp(s: ReturnType<typeof downed>, holdR: boolean) {
  const frames: { a: readonly Vec3[]; t: readonly Vec3[]; files: [number, number]; states: [number, number]; phase: string | null }[] = [];
  const record = () => frames.push({ a: s.a.body!.joints, t: s.t.body!.joints, files: [s.a.body!.animation!.clip.file, s.t.body!.animation!.clip.file],
    states: [s.a.state, s.t.state], phase: s.preview.pickUp.phase(s.a) });
  s.pads[0].setInput("r", true);
  s.match.update();
  if (!holdR) s.pads[0].setInput("r", false);
  record();
  for (let i = 0; i < 120 && s.preview.handoff === null && s.a.state === 56; i++) {
    s.match.update();
    record();
  }
  s.pads[0].setInput("r", false);
  return frames;
}
const phases = (frames: ReturnType<typeof pickUp>) => frames.map(f => f.phase).filter((p, i, all) => p !== null && p !== all[i - 1]);
/** The largest mean joint jump at a change of either member's clip, before the pick-up ends (in-chain steps). */
function stepJumps(frames: ReturnType<typeof pickUp>) {
  let actor = 0, receiver = 0;
  for (let i = 1; i < frames.length; i++) {
    if (frames[i].states[0] !== 56 || frames[i].files[0] === frames[i - 1].files[0]) continue;
    actor = Math.max(actor, poseJump(frames[i - 1].a, frames[i].a));
    receiver = Math.max(receiver, poseJump(frames[i - 1].t, frames[i].t));
  }
  return { actor, receiver };
}
const end = (frames: ReturnType<typeof pickUp>) => {
  const last = frames.length - 1;
  return { actor: poseJump(frames[last - 1].a, frames[last].a), receiver: poseJump(frames[last - 1].t, frames[last].t) };
};

describe("real pick-ups through the preview", () => {
  it.each([
    ["face up, +X", false, 1, 12248, 12178],
    ["face up, −X", false, -1, 12250, 12180],
  ] as const)("picks a %s opponent up fully with R held: lift, pull, stand-up, both to 48 (no roll at full health)", (_label, faceDown, side, lift, standUp) => {
    const s = downed(faceDown, false, side);
    const austinBase = { ...s.t.body!.position };
    const frames = pickUp(s, true);
    expect(s.preview.handoff).toBeNull();
    expect(phases(frames)).toEqual(["lift", "pull", "standUp"]);
    expect(frames[0].files).toEqual([lift, lift + 1]);
    // Over the lift Rock walks to the approach's start spot; Austin does not move until the pull.
    const pull = frames.findIndex(f => f.phase === "pull");
    expect(flat(frames[pull - 1].t[0], frames[0].t[0])).toBeLessThan(1e-6);
    expect(s.t.body!.position).not.toEqual(austinBase);
    expect(frames.some(f => f.files[0] === standUp)).toBe(true);
    expect(frames.at(-1)!.states).toEqual([48, 48]);
    expect(s.t.posture).toEqual({ lying: false, faceDown: false, sitting: false });
    const steps = stepJumps(frames), last = end(frames);
    expect(steps.actor).toBeLessThan(8);
    expect(steps.receiver).toBeLessThan(8);
    expect(last.actor).toBeLessThan(8);
    // Step 3 leaves him hunched, 14 cm from any standing pose (a known limitation).
    expect(last.receiver).toBeLessThan(22);
  });

  it.each([
    ["face up", false, 12198, 44, 12202],
    ["face down", true, 12225, 45, 12227],
  ] as const)("sits a %s opponent up when R is released before the lift ends (attacker 48, opponent 49 on his pose)", (_label, faceDown, half, code, pose) => {
    const s = downed(faceDown, false, 1);
    const frames = pickUp(s, false);
    expect(phases(frames)).toEqual(["lift", "half"]);
    expect(frames.some(f => f.files[0] === half)).toBe(true);
    expect(frames.at(-1)!.states).toEqual([48, 49]);
    expect(s.t.posture).toEqual({ lying: true, faceDown, sitting: true });
    expect(clipDefinition(half + 1).endCode).toBe(code);
    expect(frames.at(-1)!.files[1]).toBe(pose);
    expect(stepJumps(frames).actor).toBeLessThan(8);
    expect(end(frames).actor).toBeLessThan(8);
    expect(end(frames).receiver).toBeLessThan(5);
  });

  it.each([1, -1] as const)("takes a face-down opponent (side %i) at full health into the back hold, sliding him to its placement", side => {
    const s = downed(true, false, side);
    const frames = pickUp(s, true);
    expect(phases(frames)).toEqual(["lift", "pull", "counter"]);
    expect(frames.at(-1)!.states).toEqual([81, 82]);
    expect(s.a.engagement!.hold.back).toBe(true);
    expect(frames.at(-1)!.files).toEqual([11909, 11910]);
    expect(stepJumps(frames).actor).toBeLessThan(8);
    expect(end(frames).actor).toBeLessThan(9);
    expect(end(frames).receiver).toBeLessThan(6);
    // The back hold's six positioning updates slide him to 0.47 m ahead of Rock's base.
    for (let i = 0; i < 6; i++) s.match.update();
    expect(flat(s.t.body!.position, s.a.body!.position)).toBeCloseTo(47, 0);
    expect(s.preview.handoff).toBeNull();
  });

  it("lets a weakened face-up opponent hit back on a successful roll: the attacker ends doubled over (51) on his stun", () => {
    const s = downed(false, false, 1, 100, 1n);
    const frames = pickUp(s, true);
    expect(phases(frames)).toEqual(["lift", "pull", "counter"]);
    expect(frames.at(-1)!.states[0]).toBe(51);
    expect(s.a.body!.animation!.clip.file).toBe(12562);
    expect(s.preview.timers.snapshot(s.a).stun).toBeGreaterThan(0);
    expect(end(frames).actor).toBeLessThan(6);
  });

  it("lets a weakened face-down opponent get free on a successful roll; a failed roll still takes him into the back hold", () => {
    const free = downed(true, false, 1, 100, 1n);
    expect(phases(pickUp(free, true))).toEqual(["lift", "pull", "standUp"]);
    expect([free.a.state, free.t.state]).toEqual([48, 48]);
    const held = downed(true, false, 1, 100, 4n);
    expect(phases(pickUp(held, true))).toEqual(["lift", "pull", "counter"]);
    expect([held.a.state, held.t.state]).toEqual([81, 82]);
  });

  it("never rolls above 128 health: a face-up opponent is always stood up", () => {
    for (const seed of [1n, 2n, 3n, 4n, 5n, 6n]) {
      const s = downed(false, false, 1, 255, seed);
      expect(phases(pickUp(s, true))).toEqual(["lift", "pull", "standUp"]);
    }
  });

  it.each([
    ["sitting", false, 12206, 12210, [48, 48]],
    ["kneeling", true, 12233, 12241, [81, 82]],
  ] as const)("picks a %s opponent up with the short form", (_label, faceDown, lift, last, states) => {
    const s = downed(faceDown, true, 1);
    const frames = pickUp(s, false);
    expect(frames[0].files).toEqual([lift, lift + 1]);
    expect(frames.some(f => f.files[0] === last)).toBe(true);
    expect(frames.at(-1)!.states).toEqual(states);
    expect(stepJumps(frames).actor).toBeLessThan(8);
    expect(stepJumps(frames).receiver).toBeLessThan(8);
  });

  it("still guards with R when no downed opponent is in range", () => {
    const s = downed(false, false, 1);
    s.match.setState(s.t, 1);
    s.pads[0].setInput("r", true);
    s.match.update();
    expect(s.a.state).toBe(76);
  });
});
