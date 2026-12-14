import { readFile } from "node:fs/promises";
import { beforeAll, expect, it, vi } from "vitest";
import { clipDefinition } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { ringGeometry } from "@/data/combat/movement";
import { loadStrikeClips, type StrikeClipLibrary } from "@/data/combat/strikeClips";
import { legalActions } from "@/game/combat/cpu/actions";
import { CpuController } from "@/game/combat/cpu/controller";
import { PerceptionAdapter } from "@/game/combat/cpu/perception";
import { grabContacts } from "@/game/combat/frontLockup";
import type { HoldBits } from "@/game/combat/grapples";
import { lockupOptionAvailable } from "@/game/combat/grappleRules";
import { rotate } from "@/game/combat/geometry";
import type { Vec3 } from "@/game/combat/geometry";
import { BUTTON } from "@/game/combat/input/buttons";
import { LOCATION, MAT_HEIGHT } from "@/game/combat/location";
import { Match } from "@/game/combat/Match";
import { strikeCandidates } from "@/game/combat/strikeGeometry";
import { inTransition } from "@/game/combat/transitions";
import { STATE } from "@/game/combat/types";
import { VirtualPad, type VirtualInput } from "@/game/VirtualController";
import { buildHostCapabilityCertificate, createRuntimePerceptionPorts } from "@/ui/combat/matchBootstrap";
import { StrikePreview, type CombatEffect } from "@/ui/combat/strikePreview";

const roster = combatCatalog.wrestlers.slice(0, 2);
const front: HoldBits = { strong: false, back: false, turnbuckle: false, defenderOnApron: false,
  attackerOnApron: false, specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false };
let clips: StrikeClipLibrary;
beforeAll(async () => {
  clips = await loadStrikeClips(roster.map(row => row.moveset), combatCatalog, async path => {
    const bytes = await readFile(new URL(`../../${path}`, import.meta.url));
    return Uint8Array.from(bytes).buffer;
  });
});

function setup({ floor = false, x = floor ? 405 : 0 }: { floor?: boolean; x?: number } = {}) {
  const effects: CombatEffect[] = [];
  const preview = new StrikePreview(clips, () => Array(19).fill(10), file => clipDefinition(file).placement!, clips.load,
    { onEffect: effect => effects.push(effect) });
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const members = roster.map(({ profile, moveset }, i) => {
    const w = match.addWrestler({ state: 1, profile, moveset, regions: preview.regions, source: pads[i],
      body: { position: { x, y: MAT_HEIGHT, z: -37 + 74 * i }, yaw: i * 180, speed: 2, movementStyle: 0 } });
    if (floor) w.body!.loc.applyCode(2, w.body!.position);
    return w;
  });
  const [actor, receiver] = members;
  const tick = (count = 1) => { for (let i = 0; i < count; i++) match.update(); };
  const tap = (...buttons: [index: number, button: VirtualInput][]) => {
    for (const [i, button] of buttons) pads[i].setInput(button, true);
    for (const [i, button] of buttons) pads[i].setInput(button, false);
    tick();
  };
  const pair = preview.grapples.prepareLockup(actor, receiver, front, match)!();
  tick(6);
  const states = () => members.map(w => w.state);
  const files = () => members.map(w => w.body!.animation!.clip.file);
  const pose = () => members.map(w => [...w.body!.joints]);
  const meter = () => preview.testOfStrength.snapshot(actor)?.meter ?? null;
  const enter = async () => {
    tap([0, "cRight"]);
    await vi.waitFor(() => expect(preview.loadingMove).toBe(false));
    tick();
    expect(preview.handoffReason).toBeNull();
    expect(states()).toEqual([STATE.STRENGTH_ENTRY_ACTOR, STATE.STRENGTH_ENTRY_RECEIVER]);
    expect(files()).toEqual([11945, 11946]);
  };
  const struggle = async () => { await enter(); tick(48); };
  return { preview, match, pads, members, actor, receiver, pair, effects, enter, struggle, states, files, pose, meter, tick, tap };
}

function seam(before: readonly Vec3[], after: readonly Vec3[]): number {
  return Math.sqrt(before.reduce((sum, b, i) => {
    const a = after[i];
    return sum + (b.x - a.x) ** 2 + (b.y - a.y) ** 2 + (b.z - a.z) ** 2;
  }, 0) / before.length);
}

it("TS-D1 allows only standing front ring and floor holds", () => {
  const matrix: readonly [Partial<HoldBits>, Parameters<typeof lockupOptionAvailable>[2], boolean][] = [
    [{}, { hasCornerAnchor: false }, true],
    [{}, { hasCornerAnchor: false, floor: true }, true],
    [{ turnbuckle: true }, { hasCornerAnchor: false, hasRopeAnchor: true }, false],
    [{ turnbuckle: true }, { hasCornerAnchor: true }, false],
    [{ attackerOnApron: true }, { hasCornerAnchor: false }, false],
    [{ defenderOnApron: true }, { hasCornerAnchor: false }, false],
    [{ back: true }, { hasCornerAnchor: false }, false],
  ];
  for (const [hold, context, allowed] of matrix) {
    expect(lockupOptionAvailable({ ...front, ...hold }, BUTTON.C_RIGHT, context)).toBe(allowed);
  }
});

it("protects both paired members of the lock-up and dazed spins under SP-D7", () => {
  const h = setup();
  for (const leaf of [STATE.LOCKUP_SPIN_ACTOR, STATE.LOCKUP_SPIN_RECEIVER, STATE.DAZED_SPIN_ACTOR, STATE.DAZED_SPIN_RECEIVER]) {
    h.actor.commitState(leaf, 0);
    expect(inTransition(h.actor)).toBe(true);
    expect(h.match.states.get(leaf).paired).toBe(true);
  }
});

it("plays the entry into a closed struggle loop with the front fit and TP protection", async () => {
  const h = setup(), spot = { ...h.actor.body!.position };
  const from = h.members.map(w => w.body!.pose);
  await h.enter();
  expect(h.actor.body!.position).toEqual(spot);
  expect(h.receiver.body!.position.x).toBeCloseTo(spot.x - 0.7);
  expect(h.receiver.body!.position.z).toBeCloseTo(spot.z + 72.8);
  expect(h.receiver.body!.yaw).toBeCloseTo(-178.1);
  expect(h.members.every(inTransition)).toBe(true);
  from.forEach((pose, i) => {
    expect(h.members[i].body!.previousPose).toEqual(pose);
    expect(seam(pose, h.pose()[i])).toBeLessThan(15);
  });
  h.tap([0, "b"], [1, "a"]);
  h.tick(46);
  const last = h.members.map(w => w.body!.pose);
  h.tick();
  expect(h.states()).toEqual([STATE.STRENGTH_STRUGGLE_ACTOR, STATE.STRENGTH_STRUGGLE_RECEIVER]);
  expect(h.files()).toEqual([11947, 11948]);
  expect(h.members.some(inTransition)).toBe(false);
  // These are live world-space samples around the switch, including the authored root travel.
  last.forEach((pose, i) => {
    expect(h.members[i].body!.previousPose).toBe(pose);
    expect(seam(pose, h.pose()[i])).toBeLessThan(15);
  });
  expect(h.meter()).toBe(0);
  expect(strikeCandidates(h.actor, h.members)).toEqual([]);
  expect(grabContacts(h.receiver, h.members, ringGeometry)).toEqual([]);
  expect(h.match.states.isIn(h.actor.state, "Engaged.LockUp")).toBe(true);
  const first = h.pose();
  h.tick(50);
  first.forEach((pose, i) => expect(seam(pose, h.pose()[i])).toBeLessThan(0.001));
});

it.each([[100, 8], [50, 6], [1, 4.04]])("pushes by health %i and counts a press every three updates", async (health, push) => {
  const h = setup();
  await h.struggle();
  h.preview.condition.set(h.actor, { health, maxHealth: 100 });
  h.tap([0, "a"]);
  expect(h.meter()).toBeCloseTo(push);
  h.tap([0, "b"]);
  h.tap([0, "l"]);
  expect(h.meter()).toBeCloseTo(push);
  h.tap([0, "r"]);
  expect(h.meter()).toBeCloseTo(2 * push);
});

it("applies both wrestlers' presses to one signed meter", async () => {
  const h = setup();
  await h.struggle();
  h.preview.condition.set(h.receiver, { health: 100, maxHealth: 200 });
  h.tap([0, "a"], [0, "l"], [1, "b"]);
  expect(h.preview.testOfStrength.snapshot(h.receiver)).toEqual({ actor: 0, receiver: 1, meter: 2, limit: 60 });
  h.tick(2);
  h.tap([1, "r"]);
  expect(h.meter()).toBe(-4);
});

it.each([
  ["a", 736, 15458, 12, 1, false],
  ["b", 735, 15456, 15, 3, true],
  ["l", 736, 15458, 12, 1, false],
  ["r", 736, 15458, 12, 1, false],
] as const)("finishes with the last accepted %s on exactly 60", async (button, record, file, damage, pinChance, floor) => {
  const h = setup({ floor });
  await h.struggle();
  h.preview.condition.set(h.actor, { health: 100, maxHealth: 200 });
  h.preview.spirit.set(h.actor, { spirit: 40 });
  h.preview.spirit.set(h.receiver, { spirit: 40 });
  const rng = h.match.rng.stateHex;
  for (let press = 1; press <= 9; press++) {
    h.tap([0, "a"]);
    expect(h.meter()).toBe(6 * press);
    h.tick(2);
  }
  const before = h.members.map(w => w.body!.pose);
  h.tap([0, button]);
  expect(h.states()).toEqual([85, 86]);
  expect(h.files()).toEqual([file, file + 1]);
  expect(h.meter()).toBeNull();
  expect(h.pair.move?.move.record).toMatchObject({ id: record, baseDamage: damage, reversible: false, pinChance });
  expect(h.pair.reversal.rolled).toBe(false);
  expect(h.match.rng.stateHex).toBe(rng);
  before.forEach((pose, i) => {
    expect(h.members[i].body!.previousPose).toBe(pose);
    expect(seam(pose, h.pose()[i])).toBeLessThan(20);
  });
  for (let n = 0; n < 200 && h.actor.engagement; n++) h.tick();
  expect(h.states()).toEqual([record === 735 ? 49 : 48, 49]);
  expect(h.members.map(w => w.lastEndCode)).toEqual(record === 735 ? [20, 20] : [2, 28]);
  expect(h.members.map(w => w.body!.loc.bits)).toEqual(Array(2).fill(floor ? LOCATION.FLOOR : LOCATION.RING));
  expect(h.effects).toEqual([expect.objectContaining({ kind: "paired", actor: 0, target: 1, record, slot: 153 })]);
  expect(h.preview.condition.snapshot(h.receiver).health).toBeLessThan(255);
  expect(h.preview.spirit.snapshot(h.actor).spirit).toBe(47);
  expect(h.preview.spirit.snapshot(h.receiver).spirit).toBe(35);
  expect(h.preview.handoffReason).toBeNull();
});

it.each([0, 1])("plays the exchange at exactly 150 and finishes with player index %i leading", async winner => {
  const h = setup();
  await h.struggle();
  if (winner === 1) h.tap([1, "b"]);
  else h.tick();
  h.tick(148);
  expect(h.files()).toEqual([11947, 11948]);
  expect(h.meter()).toBe(winner === 1 ? -8 : 0);
  const winnerSpot = h.members[winner].body!.pelvis;
  const before = h.pose();
  h.tick();
  expect(h.files()).toEqual(winner === 1 ? [11950, 11949] : [11949, 11950]);
  expect(h.pair.actor).toBe(h.members[winner]);
  const winnerAfter = h.pair.actor.body!.pelvis;
  expect(Math.hypot(winnerAfter.x - winnerSpot.x, winnerAfter.z - winnerSpot.z)).toBeLessThan(12);
  expect(h.members.every(inTransition)).toBe(true);
  before.forEach((pose, i) => expect(seam(pose, h.pose()[i])).toBeLessThan(15));
  h.tap([winner, winner === 1 ? "a" : "b"]);
  h.tick(193);
  expect(h.pair.actor).toBe(h.members[winner]);
  expect(h.pair.move?.move.record.id).toBe(winner === 1 ? 735 : 736);
});

it("replays a direct defender win with identical poses, damage and RNG", async () => {
  async function replay() {
    const h = setup();
    await h.struggle();
    const spot = { ...h.receiver.body!.position }, trace: unknown[] = [];
    for (let update = 0; update < 24; update++) {
      if (update % 3 === 0) h.tap([1, "b"]);
      else h.tick();
      trace.push([h.meter(), h.states(), h.files(), h.pose(), h.match.rng.stateHex]);
      if (h.receiver.state === 85) break;
    }
    expect(h.states()).toEqual([86, 85]);
    expect(h.files()).toEqual([15457, 15456]);
    expect(h.receiver.body!.position).toEqual(spot);
    for (let n = 0; n < 110 && h.receiver.engagement; n++) h.tick();
    expect(h.states()).toEqual([49, 49]);
    expect(h.effects).toEqual([expect.objectContaining({ kind: "paired", actor: 1, target: 0, record: 735 })]);
    return { trace, effects: h.effects, rng: h.match.rng.stateHex };
  }
  expect(await replay()).toEqual(await replay());
});

it.each([["easy", 9], ["normal", 6], ["hard", 3]] as const)("CPU %s mashes every %i updates and wins with Footwork", async (difficulty, interval) => {
  const h = setup({ x: 185 });
  const adapter = new PerceptionAdapter(), ports = createRuntimePerceptionPorts(h.preview, null);
  const certificate = buildHostCapabilityCertificate(roster[0], [roster[1]], { clips, directed: true,
    pinSupported: true, submissionCrawlSupported: true });
  const facts = (index: number) => adapter.snapshotFacts(h.members[index], h.match, ports);
  expect(certificate.lockupPicks.every(pick => pick.button !== BUTTON.C_RIGHT)).toBe(true);
  expect(legalActions(facts(0), certificate).every(a => a.gesture.button !== BUTTON.C_RIGHT)).toBe(true);
  await h.enter();
  expect(legalActions(facts(1), certificate)).toEqual([]);
  h.tick(48);
  const cpu = new CpuController({ wrestlerIndex: 1, matchSeed: 42n, difficulty, neutralOnFirstTurn: false });
  const geo = h.preview.motion.navigationGeometry();
  const presses: number[] = [];
  for (let update = 0; update < 150 && h.receiver.state !== 85; update++) {
    const pad = cpu.step(facts(1), certificate, geo);
    expect(pad.pressed & BUTTON.B).toBe(0);
    if (pad.pressed & BUTTON.A) presses.push(update);
    h.pads[1].setInput("a", Boolean(pad.down & BUTTON.A));
    h.tick();
  }
  expect(presses).toEqual(Array.from({ length: 8 }, (_, i) => i * interval));
  expect(h.pair.move?.move.record.id).toBe(736);
  expect(h.pair.actor).toBe(h.receiver);
  expect(h.pair.move?.anchored).toBe(false);
  let sharedWallContact = false;
  for (let n = 0; n < 200 && h.receiver.engagement; n++) {
    const uncorrected = h.members.map(w => {
      const b = w.body!, p = b.animation!;
      const from = p.joints[0], to = p.sample(p.frame + 1)[0];
      const offset = rotate({ x: to.x - from.x, y: 0, z: to.z - from.z }, b.yaw);
      return { x: b.position.x + offset.x, z: b.position.z + offset.z };
    });
    h.tick();
    sharedWallContact ||= h.members.some(w => w.body!.loc.touched.includes(1));
    expect(h.pair.boundaryResidual).toBeLessThan(1e-6);
    if (h.receiver.engagement && !h.pair.move!.complete.includes(true)) {
      const [a, b] = h.members.map((w, i) => ({
        x: w.body!.position.x - uncorrected[i].x, z: w.body!.position.z - uncorrected[i].z,
      }));
      expect(a.x).toBeCloseTo(b.x);
      expect(a.z).toBeCloseTo(b.z);
    }
  }
  expect(sharedWallContact).toBe(true);
  expect(h.states()).toEqual([49, 48]);
  expect(h.preview.handoffReason).toBeNull();
});
