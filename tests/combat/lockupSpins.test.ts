import { readFile } from "node:fs/promises";
import { beforeAll, expect, it, vi } from "vitest";
import { clipDefinition } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { ringGeometry } from "@/data/combat/movement";
import { loadStrikeClips, type StrikeClipLibrary } from "@/data/combat/strikeClips";
import { legalActions } from "@/game/combat/cpu/actions";
import { PerceptionAdapter } from "@/game/combat/cpu/perception";
import { grabContacts } from "@/game/combat/frontLockup";
import { angleDifference, distance, rotate } from "@/game/combat/geometry";
import type { HoldBits } from "@/game/combat/grapples";
import { BUTTON } from "@/game/combat/input/buttons";
import { LOCATION, MAT_HEIGHT } from "@/game/combat/location";
import { Match } from "@/game/combat/Match";
import { strikeCandidates } from "@/game/combat/strikeGeometry";
import { inTransition } from "@/game/combat/transitions";
import { STATE } from "@/game/combat/types";
import { VirtualPad, type VirtualInput } from "@/game/VirtualController";
import { buildHostCapabilityCertificate, createRuntimePerceptionPorts } from "@/ui/combat/matchBootstrap";
import { StrikePreview } from "@/ui/combat/strikePreview";

const roster = combatCatalog.wrestlers.slice(0, 2);
const front: HoldBits = {
  strong: false, back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
  specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
};
let clips: StrikeClipLibrary;
beforeAll(async () => {
  clips = await loadStrikeClips(roster.map(row => row.moveset), combatCatalog, async path => {
    const bytes = await readFile(new URL(`../../${path}`, import.meta.url));
    return Uint8Array.from(bytes).buffer;
  });
});

function setup({ floor = false, x = 0, back = false }: { floor?: boolean; x?: number; back?: boolean } = {}) {
  const load = vi.fn(clips.load);
  const preview = new StrikePreview(clips, () => Array(19).fill(10), file => clipDefinition(file).placement!, load);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const members = roster.map(({ profile, moveset }, index) => {
    const w = match.addWrestler({ state: STATE.STANDING, profile, moveset, regions: preview.regions, source: pads[index],
      body: { position: { x, y: MAT_HEIGHT, z: -37 + 74 * index }, yaw: index && !back ? 180 : 0, speed: 2, movementStyle: 0 } });
    if (floor) w.body!.loc.applyCode(2, w.body!.position);
    w.body!.commitPose(true);
    return w;
  });
  preview.motion.initializeFocus(match);
  const [actor, receiver] = members;
  const tick = (count = 1) => { for (let i = 0; i < count; i++) match.update(); };
  const tap = (...buttons: [number, VirtualInput][]) => {
    for (const [i, button] of buttons) {
      pads[i].setInput(button, true);
      pads[i].setInput(button, false);
    }
    tick();
  };
  const hold = (bits: Partial<HoldBits> = {}) => {
    const pair = preview.grapples.prepareLockup(actor, receiver, { ...front, back, ...bits }, match)!();
    tick(6);
    return pair;
  };
  const finishLoading = async () => { await vi.waitFor(() => expect(preview.loadingMove).toBe(false)); tick(); };
  const spin = async () => { tap([0, "cLeft"]); await finishLoading(); };
  const states = () => members.map(w => w.state);
  const files = () => members.map(w => w.body!.animation!.clip.file);
  return { actor, receiver, members, preview, match, load, tick, tap, hold, finishLoading, spin, states, files };
}

it.each([
  [false, false, 11929, 11930, 20], [false, true, 11937, 11938, 20],
  [true, false, 11933, 11934, 30], [true, true, 11935, 11936, 26],
] as const)("re-enters a fresh lock-up after a back=%s, reversed=%s spin", async (back, reversed, actorFile, receiverFile, length) => {
  const h = setup({ back });
  h.preview.spirit.set(h.actor, { mode: "special", spirit: 100, timer: 180 });
  const pair = h.hold({ strong: true, specialAtGrab: true, specialRequested: true });
  pair.pickTimer = 7;
  pair.reversal.rolled = true;
  pair.reversal.reversed = reversed;
  const rng = h.match.rng.stateHex;
  await h.spin();
  expect(h.preview.handoffReason).toBeNull();
  expect(h.load.mock.calls.flatMap(([files]) => files).sort((a, b) => a - b)).toEqual([11929, 11930, 11933, 11934, 11935, 11936, 11937, 11938]);
  expect(h.states()).toEqual([1006, 1007]);
  expect(h.files()).toEqual([actorFile, receiverFile]);
  expect(h.members.every(inTransition)).toBe(true);
  expect(strikeCandidates(h.actor, h.members)).toEqual([]);
  expect(grabContacts(h.receiver, h.members, ringGeometry)).toEqual([]);
  expect(pair.reversal.swapDone).toBe(reversed);
  h.tap([0, "b"], [1, "l"]);
  h.tick(length - 2);
  expect(h.members.map(w => w.frame)).toEqual([length - 1, length - 1]);
  const endpoints = h.members.map(w => {
    const body = w.body!, animation = body.animation!, pelvis = body.pelvis;
    const from = animation.joints[0], to = animation.sample(length)[0];
    const delta = rotate({ x: to.x - from.x, y: 0, z: to.z - from.z }, body.yaw);
    return { x: pelvis.x + delta.x, z: pelvis.z + delta.z };
  });
  h.tick();
  const leader = reversed ? h.receiver : h.actor;
  const partner = reversed ? h.actor : h.receiver;
  expect([leader.state, partner.state, pair.actor, pair.receiver]).toEqual([81, 82, leader, partner]);
  const nextFiles = back ? [11905, 11906] : [11909, 11910];
  expect([leader, partner].map(w => w.body!.animation!.clip.file)).toEqual(nextFiles);
  expect(pair.hold).toMatchObject({ back: !back, strong: !reversed, specialAtGrab: !reversed, specialRequested: !reversed });
  expect(pair.pickTimer).toBe(reversed ? 150 : 210);
  expect(pair.reversal).toEqual({ rolled: false, reversed: false, frontPending: false, swapDone: false });
  expect(h.preview.grapples.lockupPhase(pair)).toMatchObject({ phase: "positioning", positionAge: 0 });
  expect(h.match.rng.stateHex).toBe(rng);
  endpoints.forEach((pelvis, i) => expect(distance(pelvis, h.members[i].body!.pelvis)).toBeLessThan(1e-8));
  h.tick(6);
  expect(h.preview.grapples.lockupPhase(pair)).toMatchObject({ phase: "picking", positionAge: 6 });
  const a = leader.body!, b = partner.body!, offset = rotate({ x: 0, y: 0, z: back ? 74 : 70 }, a.yaw);
  expect(b.position.x - a.position.x).toBeCloseTo(offset.x);
  expect(b.position.z - a.position.z).toBeCloseTo(offset.z);
  expect(angleDifference(b.yaw, a.yaw + (back ? 180 : 0))).toBeCloseTo(0);
});

it("fits the sampled spin path by the ropes before playback starts", async () => {
  const h = setup({ x: 210 });
  h.hold();
  const midpoint = () => (h.actor.body!.pelvis.x + h.receiver.body!.pelvis.x) / 2;
  const before = midpoint();
  await h.spin();
  expect(midpoint()).toBeLessThan(before);
  for (let i = 0; i < 20; i++) {
    for (const joint of h.members.flatMap(w => w.body!.joints)) {
      expect(Math.abs(joint.x)).toBeLessThanOrEqual(230 + 1e-8);
      expect(Math.abs(joint.z)).toBeLessThanOrEqual(230 + 1e-8);
    }
    h.tick();
  }
  expect(h.states()).toEqual([81, 82]);
});

it("plays a floor spin in open space and falls through to A when the wall blocks the sweep", async () => {
  const open = setup({ floor: true, x: 405 });
  const openPair = open.hold();
  expect(open.preview.lockupSpins.fits(openPair)).toBe(true);
  await open.spin();
  open.tick(20);
  expect(open.states()).toEqual([81, 82]);
  expect(open.members.every(w => w.body!.loc.bits === LOCATION.FLOOR)).toBe(true);
  const blocked = setup({ floor: true, x: 315 });
  const blockedPair = blocked.hold();
  expect(blocked.preview.lockupSpins.fits(blockedPair)).toBe(false);
  blocked.tap([0, "cLeft"]);
  expect(blocked.states()).toEqual([81, 82]);
  expect(blocked.load).not.toHaveBeenCalled();
  blocked.tap([0, "cLeft"], [0, "a"]);
  await blocked.finishLoading();
  expect(blocked.states()).toEqual([85, 86]);
  expect(blockedPair.move?.move.slot).toBe(1);
});

function setDazed(h: ReturnType<typeof setup>): void {
  h.preview.condition.set(h.receiver, { health: 100 });
  h.preview.timers.startStun(h.receiver, { type: 4 });
  h.match.setState(h.receiver, STATE.DAZED);
}

it("uses standing C-Left to spin a dazed opponent and returns him to the same running stun clock", () => {
  const h = setup();
  setDazed(h);
  const stun = h.preview.timers.snapshot(h.receiver).stun;
  const certificate = buildHostCapabilityCertificate(roster[0], [roster[1]], {
    clips, directed: false, pinSupported: false, submissionCrawlSupported: false,
  });
  const adapter = new PerceptionAdapter(), ports = createRuntimePerceptionPorts(h.preview, null);
  const actions = legalActions(adapter.snapshotFacts(h.actor, h.match, ports), certificate);
  expect(actions.some(action => Boolean(action.gesture.button & BUTTON.C_LEFT))).toBe(false);
  h.tap([0, "cLeft"]);
  expect(h.states()).toEqual([151, 152]);
  expect(h.files()).toEqual([11929, 11930]);
  expect(h.load).not.toHaveBeenCalled();
  for (const member of h.members) {
    const facts = adapter.snapshotFacts(member, h.match, ports);
    expect(facts.self.visible.phase).toBe("transit");
    expect(facts.self.attackable).toBe(false);
    expect(legalActions(facts, certificate)).toEqual([]);
  }
  h.tick(20);
  expect(h.states()).toEqual([48, 50]);
  expect(h.preview.timers.snapshot(h.receiver).stun).toBe(stun - 21);
  h.tick();
  expect(h.states()).toEqual([1, 50]);
});

it.each(["out of range", "from behind", "recovering", "standing", "different surfaces"] as const)(
  "rejects a standing spin when the receiver is %s", reason => {
    const h = setup();
    if (reason !== "standing") setDazed(h);
    const a = h.actor.body!, b = h.receiver.body!;
    if (reason === "out of range") b.rebasePelvis({ x: a.pelvis.x, z: a.pelvis.z + 86 });
    if (reason === "from behind") b.yaw = 0;
    if (reason === "recovering") h.match.setState(h.receiver, STATE.DAZED, 1);
    if (reason === "different surfaces") b.loc.applyCode(2, b.position);
    h.tap([0, "cLeft"]);
    expect(h.actor.state).toBe(STATE.STANDING);
    expect(h.match.engagements).toHaveLength(0);
  },
);

it("keeps standing C-Left rollover for a lying opponent", () => {
  const h = setup();
  h.receiver.setEndPosture(46);
  h.match.setState(h.receiver, STATE.LYING);
  h.preview.timers.extendGetUp(h.receiver, 150);
  h.tap([0, "cLeft"]);
  expect(h.states()).toEqual([54, 55]);
});
