import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { loadStrikeClips, type StrikeClipLibrary } from "@/data/combat/strikeClips";
import type { ResolvedMoveset } from "@/data/combat/types";
import { AnimationPlayer } from "@/game/combat/animation";
import { grabContacts, isGrabTarget } from "@/game/combat/frontLockup";
import { distance, heading, rotate } from "@/game/combat/geometry";
import { LOCATION } from "@/game/combat/location";
import { Match } from "@/game/combat/Match";
import { pairedReceiverTransform } from "@/game/combat/pairedMoves";
import { runningGrappleFiles, runningGrappleRecoveryFiles, runningGrappleSelection, runningGrappleSlot } from "@/game/combat/runningGrapples";
import { sweptGrabContact } from "@/game/combat/standingCounters";
import { STATE } from "@/game/combat/types";
import type { Wrestler } from "@/game/combat/Wrestler";
import { VirtualPad } from "@/game/VirtualController";
import { StrikePreview, type CombatEffect, type CombatGap } from "@/ui/combat/strikePreview";

const wrestler = (id: string) => combatCatalog.wrestlers.find(row => row.profile.id === id)!;
const austin = wrestler("steve-austin"), andre = wrestler("andre-the-giant");
function withMaster(slot: number, masterId: number): ResolvedMoveset {
  const slots = new Map(austin.moveset.slots);
  const { record } = combatCatalog.masters.get(masterId)!;
  slots.set(slot, { ...slots.get(slot)!, master: masterId, record });
  return { ...austin.moveset, slots };
}
const placement = (file: number) => clipDefinition(file).placement!;
const frontFiles = [16724, 16725, 16726] as const;
const faceFiles = [16759, 16760, 16761] as const;
const germanFiles = [16779, 16780, 16781] as const;
const promoted = [
  { master: 3660, slot: 105, actorState: 48, startGap: 200 },
  { master: 3590, slot: 104, actorState: 48, startGap: 215 },
  { master: 3540, slot: 104, actorState: 49, startGap: 260 },
  { master: 3580, slot: 104, actorState: 49, startGap: 260 },
  { master: 3600, slot: 104, actorState: 49, startGap: 220 },
  { master: 3710, slot: 105, actorState: 48, startGap: 260 },
] as const;
let clips: StrikeClipLibrary;
beforeAll(async () => {
  clips = await loadStrikeClips([austin.moveset], combatCatalog, async path =>
    Uint8Array.from(await readFile(new URL(`../../${path}`, import.meta.url))).buffer);
}, 60_000);

function host({ slot = 104, master = slot === 104 ? 3640 : 3670, index = 0, yaw = 0, gap = false,
  cpu = false, floor = false, startGap = 260 }: {
  slot?: 104 | 105; master?: number; index?: number; yaw?: number; gap?: boolean; cpu?: boolean; floor?: boolean; startGap?: number;
} = {}) {
  const effects: CombatEffect[] = [], gaps: CombatGap[] = [];
  const stage = vi.fn(async (files: readonly number[]) => {
    if (gap) throw new Error("fixture clip unavailable");
    return clips.load(files);
  });
  const preview = new StrikePreview(clips, () => Array(19).fill(15), placement, stage, {
    onEffect: effect => effects.push(effect), onGap: failure => gaps.push(failure),
  });
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pad = new VirtualPad(), blockPad = new VirtualPad();
  const runnerProfile = { ...austin, moveset: withMaster(slot, master) };
  const y = floor ? 0 : 90;
  const origin = floor ? { x: 430, z: -130 } : { x: 0, z: -startGap / 2 };
  const targetPosition = { x: origin.x, z: origin.z + startGap };
  const players = [0, 1].map(i => {
    const isActor = i === index;
    const w = match.addWrestler({
      ...(isActor ? runnerProfile : andre), source: isActor ? pad : blockPad,
      control: { kind: isActor && cpu ? "cpu" : "human" },
      body: {
        position: rotate({ ...(isActor ? origin : targetPosition), y }, yaw),
        yaw: isActor || slot === 105 ? yaw : yaw + 180, speed: 2, movementStyle: 0,
      },
      state: STATE.STANDING, regions: preview.regions,
    });
    if (floor) w.body!.loc.bits = LOCATION.FLOOR;
    return w;
  });
  const actor = players[index], target = players[1 - index];
  preview.motion.initializeFocus(match);
  expect(preview.motion.startRun(actor, match)).toBe(true);
  actor.body!.yaw = yaw;
  actor.body!.run.direction = heading(yaw);
  return { preview, match, actor, target, pad, blockPad, stage, effects, gaps };
}

type Host = ReturnType<typeof host>;
async function begin(h: Host, files: readonly number[] = frontFiles) {
  h.pad.setInput("a", true);
  h.match.update();
  expect(h.actor.state).toBe(STATE.RUNNING);
  expect(h.stage).not.toHaveBeenCalled();
  h.match.update();
  expect(h.actor.state).toBe(STATE.RUNNING);
  expect(h.preview.loadingMove).toBe(true);
  expect(h.stage.mock.calls.flatMap(([group]) => group)).toEqual(files);
  await vi.waitFor(() => expect(h.preview.loadingMove).toBe(false), { interval: 1 });
  h.pad.setInput("a", false);
  h.match.update();
  expect(h.actor).toMatchObject({ state: STATE.GRAPPLE_ATTEMPT, step: 3, frame: 0 });
  expect(h.actor.body!.animation!.clip.file).toBe(files[0]);
  expect(h.actor.body!.run.bits).toBe(0);
}

function advance(h: Host, updates: number) {
  for (let i = 0; i < updates; i++) h.match.update();
}

function advanceUntil(h: Host, condition: () => boolean, limit: number) {
  for (let i = 0; i < limit && !condition(); i++) h.match.update();
  expect(condition()).toBe(true);
}

function placePelvis(w: Wrestler, to: { x: number; z: number }) {
  const body = w.body!, from = body.pelvis;
  body.position.x += to.x - from.x;
  body.position.z += to.z - from.z;
  body.commitPose(true);
}

/** The next sampled pelvis before the attempt's normal post-update collision pass. */
function nextPelvis(w: Wrestler) {
  const body = w.body!, player = body.animation!, current = body.pelvis;
  const from = player.joints[0], to = player.sample(player.frame + 1)[0];
  const delta = rotate({ x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }, body.yaw);
  return { x: current.x + delta.x, y: current.y + delta.y, z: current.z + delta.z };
}

describe("running grapple input", () => {
  it("rejects a single fresh A press and stages once after A is held on two updates", async () => {
    const fresh = host();
    fresh.pad.setInput("a", true);
    fresh.match.update();
    fresh.pad.setInput("a", false);
    fresh.match.update();
    expect(fresh.actor.state).toBe(STATE.RUNNING);
    expect(fresh.stage).not.toHaveBeenCalled();

    const h = host();
    await begin(h);
    expect(h.preview.activeMove(h.actor)).toMatchObject({ slot: 104, master: 3640, record: 611 });
    expect(isGrabTarget(h.actor)).toBe(false);
    expect(h.preview.grapples.catchTarget(h.actor)).toBeNull();
  });

  it.each([
    "CPU", "whipped", "weapon", "lying", "cornered", "stuck runner", "apron", "other surface", "transition", "unavailable",
    "running attempt", "stairs", "Head Scissor Takedown 02", "Jump Swinging DDT", "Half Nelson Suplex",
  ])("keeps running with %s", kind => {
    const gated: Record<string, number> = { "Head Scissor Takedown 02": 3550, "Jump Swinging DDT": 3570, "Half Nelson Suplex": 3690 };
    const h = host({ cpu: kind === "CPU", floor: kind === "stairs",
      slot: kind === "Half Nelson Suplex" ? 105 : 104, master: gated[kind] });
    if (kind === "whipped") h.actor.body!.run.bits |= 0x20;
    if (kind === "weapon") h.actor.hasWeapon = true;
    if (kind === "lying") h.target.setEndPosture(20);
    if (kind === "cornered") h.target.commitState(STATE.CORNER_STUCK, 0);
    if (kind === "stuck runner") {
      h.target.commitState(STATE.RUNNING, 0);
      h.target.body!.run.bits = 0x28;
    }
    if (kind === "apron") h.target.body!.loc.bits = LOCATION.APRON;
    if (kind === "other surface") h.target.body!.loc.bits = LOCATION.FLOOR;
    if (kind === "stairs") h.target.body!.position.y = 40;
    if (kind === "transition") h.target.commitState(STATE.TURNBUCKLE_CLIMB, 0);
    if (kind === "unavailable") h.target.body!.available = false;
    if (kind === "running attempt") h.target.runningGrappleAttempt = true;
    // Dispatch just the runner while exercising target states that require their own entry setup.
    h.pad.setInput("a", true);
    for (let update = 0; update < 2; update++) {
      h.actor.sampleInput();
      h.preview.motion.states.get(STATE.RUNNING).update?.(h.actor, h.match);
    }
    expect(h.actor.state).toBe(STATE.RUNNING);
    expect(h.stage).not.toHaveBeenCalled();
  });

  it.each([90, -90, 90.001, -90.001])("uses the inclusive 90° facing boundary at %s°", angle => {
    const { actor, target } = host();
    target.body!.yaw = angle;
    placePelvis(target, { x: actor.body!.pelvis.x, z: actor.body!.pelvis.z - 100 });
    expect(runningGrappleSlot(actor, target)).toBe(Math.abs(angle) <= 90 ? 104 : 105);
  });

  it("reports a failed staging fetch and keeps the runner active without repeated loads on the same held A", async () => {
    const h = host({ gap: true });
    h.pad.setInput("a", true);
    advance(h, 2);
    expect(h.preview.loadingMove).toBe(true);
    await vi.waitFor(() => expect(h.preview.loadingMove).toBe(false));
    advance(h, 2);
    expect(h.actor.state).toBe(STATE.RUNNING);
    expect(h.stage).toHaveBeenCalledTimes(3);
    expect(h.gaps).toEqual([expect.objectContaining({
      clip: 16724, state: STATE.RUNNING, dependency: "running grapple playback", error: "fixture clip unavailable",
    })]);
    expect(h.preview.namedGap()).toBeNull();
  });
});

describe("running grapple contact and recovery", () => {
  it.each(promoted)("checks master $master across 62–95 cm contact and its approved release", async config => {
    const moveset = withMaster(config.slot, config.master);
    const selection = runningGrappleSelection(moveset, config.slot, combatCatalog)!;
    const files = runningGrappleFiles(selection);
    const timing = combatCatalog.timings.get(files[0])!;
    for (let gap = 62; gap <= 95; gap++) {
      const h = host(config);
      await begin(h, files);
      const lineX = h.actor.body!.position.x;
      placePelvis(h.target, { x: lineX, z: 200 });
      advance(h, timing.windowBegin - 1);
      const contact = nextPelvis(h.actor);
      for (let frame = timing.windowBegin; frame <= timing.windowEnd && h.actor.state === 80; frame++) {
        // The evidence's V3 fixture uses the first sample of stance with a fixed facing and pelvis.
        h.target.body!.yaw = config.slot === 104 ? 180 : 0;
        h.target.body!.animation = new AnimationPlayer(clips.get(12519), false, false);
        placePelvis(h.target, { x: lineX, z: contact.z + gap });
        h.match.update();
      }
      if (config.master === 3660 && gap >= 89) {
        expect(h.actor.state, `Bulldog at ${gap} cm`).toBe(80);
        placePelvis(h.target, { x: contact.x - 150, z: contact.z + gap });
        advanceUntil(h, () => h.actor.state === 48, timing.length);
        expect(h.effects).toEqual([]);
        continue;
      }
      expect([h.actor.state, h.target.state], `master ${config.master}, ${gap} cm`).toEqual([85, 86]);
      if (gap !== 62) continue;
      advanceUntil(h, () => h.actor.state === config.actorState, 100);
      expect(h.target.state).toBe(49);
      expect(h.preview.pairedEffects).toBe(1);
      if (config.actorState === 49) {
        advanceUntil(h, () => h.actor.state === 79, 180);
      } else if (config.master === 3710) {
        expect(h.actor.lastEndCode).toBe(13);
        expect(h.actor.body!.animation!.clip.file).toBe(12519);
      }
      advanceUntil(h, () => h.actor.state === 1, 70);
      expect(h.gaps).toEqual([]);
    }
  });

  it.each([3610, 3620])("rejects a lying actor ending outside the reviewed files for master %i", master => {
    const moveset = withMaster(104, master);
    const { move } = runningGrappleSelection(moveset, 104, combatCatalog)!;
    const code = combatCatalog.timings.get(move.master.actorFile)!.endCode;
    expect(code).toBeGreaterThanOrEqual(20);
    expect(runningGrappleRecoveryFiles(moveset, move, code, 20, combatCatalog)).toBeNull();
  });

  it.each([
    [16724, 54, 20, 21, 169, 174], [16684, 56, 15, 16, 135, 142],
    [16759, 55, 19, 20, 157, 164], [16769, 47, 20, 21, 171, 178],
  ])("uses file %i's clock, window and authored root travel", async (file, length, begin, end, first, last) => {
    await clips.load([file]);
    const player = new AnimationPlayer(clips.get(file), false, true);
    expect(player.clip.length).toBe(length);
    expect(combatCatalog.timings.get(file)).toMatchObject({ windowBegin: begin, windowEnd: end, endCode: 1 });
    let travel = 0;
    for (let frame = 1; frame <= length; frame++) {
      const delta = player.advance();
      travel += Math.hypot(delta.x, delta.z);
      if (frame === begin || frame === end) {
        expect(Math.abs(travel - (frame === begin ? first : last))).toBeLessThan(2);
      }
    }
    expect(player.done).toBe(true);
  });

  it("plays a wall-constrained miss all the way through 80 → 48 → 1 with no effects or rebound", async () => {
    const h = host({ yaw: 32 });
    await begin(h);
    const { actor, target } = h;
    actor.body!.position.z = 223;
    placePelvis(target, { x: -150, z: -200 });
    let wallContact = false;
    for (let frame = 1; frame < 54; frame++) {
      h.match.update();
      expect(actor).toMatchObject({ state: 80, frame, step: frame === 20 || frame === 21 ? 4 : 3 });
      wallContact ||= actor.body!.loc.touched.length > 0;
    }
    expect(wallContact).toBe(true);
    h.match.update();
    expect(actor).toMatchObject({ state: 48, lastEndCode: 1 });
    expect(actor.body!.yaw).toBeCloseTo(32);
    advanceUntil(h, () => actor.state === 1, 10);
    expect(h.effects).toEqual([]);
    expect(h.preview.condition.snapshot(target).health).toBe(255);
    expect(h.preview.spirit.snapshot(target).spirit).toBe(50);
    expect(h.preview.timers.snapshot(target).stun).toBe(0);
  });

  it.each([62, 63, 64, 65, 66, 80, 95])("connects Swinging Neck Breaker at %i cm on t3", async gap => {
    const h = host();
    await begin(h);
    advance(h, 19);
    expect(h.actor).toMatchObject({ state: 80, step: 3, frame: 19 });
    const expected = nextPelvis(h.actor);
    placePelvis(h.target, { x: expected.x, z: expected.z + gap });
    h.match.update();
    expect(h.actor.engagement?.kind).toBe("running");
    expect(h.actor).toMatchObject({ state: 85, frame: 0 });
    expect(h.target).toMatchObject({ state: 86, frame: 0 });
    expect(distance(h.actor.body!.pelvis, expected)).toBeLessThan(1e-6);
  });

  it("misses atomically when a point contact would require over 50 cm of receiver snap", async () => {
    const h = host();
    await begin(h);
    advance(h, 19);
    const expected = nextPelvis(h.actor);
    const firstActor = clips.get(16725).frames[0][0];
    const placed = pairedReceiverTransform({
      x: expected.x - firstActor.x, y: 90, z: expected.z - firstActor.z,
    }, 0, placement(16726));
    const firstReceiver = rotate(clips.get(16726).frames[0][0], placed.yaw);
    placePelvis(h.target, { x: placed.position.x + firstReceiver.x, z: placed.position.z + firstReceiver.z - 50.1 });
    h.match.update();
    // The regular push can move the actor slightly after the failed preflight.
    expect(grabContacts(h.actor, [h.target])?.[0]?.target.index).toBe(h.target.index);
    expect(h.target.engagement).toBeNull();
    expect(h.actor).toMatchObject({ state: 80, step: 4, frame: 20 });
    expect(h.effects).toEqual([]);
    advanceUntil(h, () => h.actor.state === 48, 34);
  });

  it("uses inclusive 80° aim and 96 cm pelvis limits even when a hand reaches further", () => {
    const { actor, target } = host();
    const joint = (x: number) => ({ x, y: 180, z: 0 });
    vi.spyOn(actor.body!, "joints", "get").mockReturnValue(Array.from({ length: 19 }, (_, i) => joint(i === 8 ? 96 : 0)));
    const targetPose = vi.spyOn(target.body!, "joints", "get").mockReturnValue(Array(19).fill(joint(96)));
    actor.body!.yaw = 10;
    expect(grabContacts(actor, [target])).toHaveLength(1);
    actor.body!.yaw = 9.999;
    expect(grabContacts(actor, [target])).toHaveLength(0);
    actor.body!.yaw = 10;
    targetPose.mockReturnValue(Array(19).fill(joint(96.001)));
    expect(grabContacts(actor, [target])).toHaveLength(0);
  });

  it("connects on t4 when an oncoming target only intersects a grab hand between window samples", async () => {
    const h = host({ slot: 105 });
    await begin(h, faceFiles);
    advance(h, 18);
    let pelvis = nextPelvis(h.actor);
    placePelvis(h.target, { x: pelvis.x + 80, z: pelvis.z + 78 });
    h.match.update();
    expect(h.actor).toMatchObject({ state: 80, frame: 19, step: 4 });
    const previous = { actor: h.actor.body!.joints, runner: h.target.body!.joints };
    expect(grabContacts(h.actor, [h.target])).toHaveLength(0);

    pelvis = nextPelvis(h.actor);
    placePelvis(h.target, { x: pelvis.x - 75, z: pelvis.z + 31 });
    expect(h.preview.motion.startRun(h.target, h.match)).toBe(true);
    h.target.body!.yaw = -108;
    h.target.body!.run.direction = heading(-108);
    const b = h.actor.body!, actor = b.animation!;
    actor.elapsed++;
    const livePelvis = b.pelvis;
    const offset = { x: pelvis.x - livePelvis.x, z: pelvis.z - livePelvis.z };
    b.position.x += offset.x;
    b.position.z += offset.z;
    expect(grabContacts(h.actor, [h.target])).toHaveLength(0);
    expect(sweptGrabContact(previous, { actor: b.joints, runner: h.target.body!.joints }, b.yaw, heading(b.yaw + 180))).toBe(true);
    actor.elapsed--;
    b.position.x -= offset.x;
    b.position.z -= offset.z;
    h.match.update();
    expect([h.actor.state, h.target.state]).toEqual([85, 86]);
  });

  it.each([
    { files: frontFiles, master: 3640, slot: 104 as const, index: 0, yaw: 0, end: 12157 },
    { files: frontFiles, master: 3640, slot: 104 as const, index: 1, yaw: 72, end: 12157 },
    { files: faceFiles, master: 3670, slot: 105 as const, index: 0, yaw: -45, end: 12519 },
    { files: faceFiles, master: 3670, slot: 105 as const, index: 1, yaw: 180, end: 12519 },
    { files: germanFiles, master: 3700, slot: 105 as const, index: 0, yaw: 35, end: 12157 },
    { files: germanFiles, master: 3700, slot: 105 as const, index: 1, yaw: -105, end: 12157 },
    { files: frontFiles, master: 3640, slot: 104 as const, index: 0, yaw: 0, end: 12157, floor: true },
  ])("plays master $master in wrestler order $index at heading $yaw (floor=$floor)", async config => {
    const h = host(config), { actor, target, preview } = h;
    await begin(h, config.files);
    const rng = h.match.rng.stateHex;
    advanceUntil(h, () => actor.state === 85, 21);
    const pair = actor.engagement!;
    expect(pair).toBe(target.engagement);
    expect(pair.kind).toBe("running");
    expect(pair.reversal).toEqual({ rolled: false, reversed: false, frontPending: false, swapDone: false });
    expect(h.match.rng.stateHex).toBe(rng);
    expect(actor.body!.animation!.clip.file).toBe(config.files[1]);
    expect(target.body!.animation!.clip.file).toBe(config.files[2]);
    for (const { body } of [actor, target]) {
      const { pose, previousPose } = body!;
      expect(Math.max(...pose.map((joint, i) => Math.hypot(
        joint.x - previousPose[i].x, joint.y - previousPose[i].y, joint.z - previousPose[i].z,
      )))).toBeLessThanOrEqual(20.001);
    }
    expect(preview.activeMove(actor)).toMatchObject({ master: config.master + 2, slot: config.slot });
    expect(pair.move?.effectRecord).toMatchObject({ baseDamage: 15, ownSpiritGain: 3, theirSpiritChange: -2 });
    expect(h.effects).toEqual([]);
    advanceUntil(h, () => actor.state === 48, 100);
    expect(actor.body!.animation!.clip.file).toBe(config.end);
    expect(target.state).toBe(49);
    expect(target.posture.lying).toBe(true);
    expect(preview.pairedEffects).toBe(1);
    expect(h.effects).toEqual([expect.objectContaining({ kind: "paired", slot: config.slot, actor: actor.index, target: target.index })]);
    expect(preview.condition.snapshot(target).health).toBeLessThan(255);
    expect(preview.spirit.snapshot(actor).spirit).toBe(53);
    expect(preview.spirit.snapshot(target).spirit).toBe(48);
    advanceUntil(h, () => actor.state === 1, 50);
    expect(preview.pairedEffects).toBe(1);
    expect(h.gaps).toEqual([]);
  });

  it.each([{ age: 0, rear: false }, { age: 4, rear: false }, { age: 5, rear: false }, { age: 0, rear: true }])(
    "routes the block counter by age $age and rear=$rear", async ({ age, rear }) => {
      const h = host({ index: 1, ...(rear && { slot: 105 as const }) });
      const files = rear ? faceFiles : frontFiles;
      await begin(h, files);
      const first = combatCatalog.timings.get(files[0])!.windowBegin;
      // The target has the first player turn, so fresh L can block at age zero in the same update.
      advance(h, first - 1 - age);
      h.blockPad.setInput("l", true);
      if (age) {
        h.match.update();
        h.blockPad.setInput("l", false);
        expect(h.target.state).toBe(107);
        advance(h, age - 1);
      }
      const pelvis = nextPelvis(h.actor), targetPelvis = h.target.body!.pelvis;
      const expectedTarget = age ? nextPelvis(h.target) : targetPelvis;
      placePelvis(h.target, {
        x: pelvis.x + (rear ? -32 : 0) + targetPelvis.x - expectedTarget.x,
        z: pelvis.z + 70 + targetPelvis.z - expectedTarget.z,
      });
      h.match.update();
      h.blockPad.setInput("l", false);
      if (!rear && age <= 4) {
        expect([h.target.state, h.actor.state]).toEqual([108, 109]);
        expect(h.target.engagement?.actor).toBe(h.target);
        expect(h.actor.engagement?.receiver).toBe(h.actor);
      } else {
        expect([h.actor.state, h.target.state]).toEqual([85, 86]);
        expect(h.actor.engagement?.kind).toBe("running");
      }
    },
  );
});
