import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { movementData, ringGeometry } from "@/data/combat/movement";
import { singlesRosterRecord } from "@/data/combat/singlesRoster";
import { COMBAT_MODEL_ROOT_SCALE } from "@/data/combat/skeleton";
import { loadStrikeClips, type StrikeClipLibrary } from "@/data/combat/strikeClips";
import { availableAttack } from "@/game/combat/attackSelection";
import { legalActions } from "@/game/combat/cpu/actions";
import { CpuController } from "@/game/combat/cpu/controller";
import { PerceptionAdapter } from "@/game/combat/cpu/perception";
import { grabContacts } from "@/game/combat/frontLockup";
import { angleDifference, bearing, distance, heading, rotate, unit } from "@/game/combat/geometry";
import type { Vec2, Wall } from "@/game/combat/geometry";
import { LOCATION, MAT_HEIGHT } from "@/game/combat/location";
import { Match } from "@/game/combat/Match";
import { moveEnding } from "@/game/combat/moveEndings";
import { strikeCandidates } from "@/game/combat/strikeGeometry";
import { stunDuration } from "@/game/combat/timerRules";
import { inTransition } from "@/game/combat/transitions";
import { STATE } from "@/game/combat/types";
import type { Wrestler } from "@/game/combat/Wrestler";
import { VirtualPad, type VirtualInput } from "@/game/VirtualController";
import { buildHostCapabilityCertificate, createRuntimePerceptionPorts } from "@/ui/combat/matchBootstrap";
import { StrikePreview } from "@/ui/combat/strikePreview";

const bytes = async (path: string) => {
  const data = await readFile(new URL(`../../${path}`, import.meta.url));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
};

type Entry = {
  readonly profile: (typeof combatCatalog.wrestlers)[number]["profile"];
  readonly moveset: (typeof combatCatalog.wrestlers)[number]["moveset"];
};

function wrestlerEntry(id: string): Entry {
  const sandbox = combatCatalog.wrestlers.find(w => w.profile.id === id);
  if (sandbox) return sandbox;
  const singles = singlesRosterRecord(id);
  return { profile: singles.profile, moveset: singles.moveset };
}

const CAST_IDS = ["the-rock", "steve-austin", "undertaker", "kane", "chris-benoit", "chris-jericho"] as const;
let clips: StrikeClipLibrary;
let radii: readonly number[];

beforeAll(async () => {
  const movesets = CAST_IDS.map(id => wrestlerEntry(id).moveset);
  [clips, radii] = await Promise.all([
    loadStrikeClips(movesets, combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: COMBAT_MODEL_ROOT_SCALE }, bytes),
  ]);
}, 30_000);

interface SetupOptions {
  readonly actorId?: string;
  readonly targetId?: string;
  readonly targetStyle?: number;
  readonly seed?: bigint;
  readonly load?: StrikeClipLibrary["load"];
}

function createHarness(options: SetupOptions = {}) {
  const {
    actorId = "the-rock",
    targetId = "steve-austin",
    targetStyle,
    seed = 7n,
    load = clips.load,
  } = options;
  const requests = vi.fn(load);
  const preview = new StrikePreview(clips, () => radii, file => {
    const placement = clipDefinition(file).placement;
    if (!placement) throw new Error(`Missing catalog placement ${file}`);
    return placement;
  }, requests);
  const match = new Match({ seed, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const aEntry = wrestlerEntry(actorId);
  const tEntry = wrestlerEntry(targetId);
  const tProfile = targetStyle === undefined
    ? tEntry.profile
    : {
      ...tEntry.profile,
      parameters: tEntry.profile.parameters.map((value, idx) => idx === 1 ? targetStyle : value),
    };
  const actor = match.addWrestler({
    profile: aEntry.profile, moveset: aEntry.moveset, state: 1, source: pads[0], regions: preview.regions,
    body: { position: { x: 0, y: MAT_HEIGHT, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 },
  });
  const target = match.addWrestler({
    profile: tProfile, moveset: tEntry.moveset, state: 1, source: pads[1], regions: preview.regions,
    body: { position: { x: 0, y: MAT_HEIGHT, z: 145 }, yaw: 180, speed: 2, movementStyle: 0 },
  });
  preview.motion.initializeFocus(match);
  vi.spyOn(match.rng, "draw").mockReturnValue(999);

  const tick = (updates = 1) => { for (let i = 0; i < updates; i++) match.update(); };
  const tap = (index: 0 | 1, key: VirtualInput) => {
    pads[index].setInput(key, true);
    pads[index].setInput(key, false);
    tick();
  };
  const until = (ready: () => boolean, limit: number) => {
    for (let i = 0; i < limit && !ready(); i++) tick();
    expect(ready(), `tick ${match.tick}, states ${actor.state}/${target.state}, files ${file(actor)}/${file(target)}, gap=${preview.handoffReason}`).toBe(true);
  };
  const waitLoad = async () => {
    await vi.waitFor(() => expect(preview.loadingMove).toBe(false));
  };

  /** Stage target in positional state 24 (true corner c0..c3) or 23 (mid-rope lean) and grab into corner lock-up. */
  const enterCornerLockup = ({
    state = 24 as 23 | 24,
    back = false,
    corner = 0,
    strong = true,
    special = false,
    ropeSide = 1,
    along = 0,
  } = {}) => {
    const code: 7 | 8 = back ? 8 : 7;
    const point = ringGeometry.corners[corner];
    Object.assign(target.body!.position, state === 23
      ? rotate({ x: along, y: MAT_HEIGHT, z: Math.abs(point.z) }, ropeSide * 90)
      : { ...point, y: MAT_HEIGHT });
    preview.condition.set(target, { health: 100 });
    target.setEndPosture(code);
    match.setState(target, state);
    const loop = state === 23 ? 12148 : back ? 12057 : 12056;
    until(() => file(target) === loop, 40);
    const yaw = target.body!.yaw - (back ? 0 : 180);
    const sep = strong ? 118 : 142;
    const offset = rotate({ x: 0, y: 0, z: sep }, yaw);
    const anchor = { ...target.body!.position };
    Object.assign(actor.body!.position, { x: anchor.x - offset.x, y: MAT_HEIGHT, z: anchor.z - offset.z });
    actor.body!.yaw = yaw;
    actor.body!.previousPosition = { ...actor.body!.position };
    actor.body!.commitPose(true);
    if (special) {
      preview.spirit.set(actor, { mode: "special", spirit: 100 });
      actor.body!.special = true;
    }
    if (strong) {
      pads[0].setInput("a", true);
      tick(9);
      pads[0].setInput("a", false);
      until(() => actor.state === 81, 20);
    } else {
      tap(0, "a");
      until(() => actor.state === 81, 16);
    }
    const pair = actor.engagement!;
    expect(pair.hold).toMatchObject({ turnbuckle: true, back, strong, specialAtGrab: special });
    expect(pair.corner).toBe(state === 24 ? corner : null);
    tick(6);
    expect(preview.grapples.lockupPhase(pair)?.phase).toBe("picking");
    return pair;
  };

  const pick = async (key: "a" | "b", tilt = false) => {
    if (tilt) pads[0].setStick(0, 1);
    pads[0].setInput(key, true);
    pads[0].setInput(key, false);
    tick();
    if (tilt) pads[0].setStick(0, 0);
    expect(preview.loadingMove, `expected loadingMove; gap=${preview.handoffReason}`).toBe(true);
    await waitLoad();
    tick();
  };

  return { preview, match, pads, actor, target, requests, tick, tap, until, waitLoad, enterCornerLockup, pick };
}

const file = (w: Wrestler) => w.body!.animation!.clip.file;

function assertPlacement(actor: Wrestler, receiver: Wrestler, z: number, yaw: number) {
  const a = actor.body!, b = receiver.body!;
  const offset = rotate({ x: 0, y: 0, z }, a.yaw);
  expect(b.position.x - a.position.x).toBeCloseTo(offset.x, 4);
  expect(b.position.z - a.position.z).toBeCloseTo(offset.z, 4);
  expect(angleDifference(b.yaw, a.yaw + yaw)).toBeCloseTo(0, 4);
}

describe("Package K elevated corner climbs, moves, reversals and landings", () => {
  it.each([0, 1, 2, 3])("climbs 12099/12100 and executes Superplex 15600/15601 into actor-lying 49/49 at corner c%i", async corner => {
    const h = createHarness({ actorId: "the-rock", targetId: "steve-austin" });
    const pair = h.enterCornerLockup({ corner, strong: true, back: false });
    const savedTimer = pair.pickTimer;

    await h.pick("b");
    expect([h.actor.state, h.target.state]).toEqual([81, 82]);
    expect([file(h.actor), file(h.target)]).toEqual([12099, 12100]);
    expect([h.actor.frame, h.target.frame]).toEqual([0, 0]);
    expect(h.preview.grapples.lockupPhase(pair)?.phase).toBe("setup");
    expect(h.actor.body!.animation!.rootMotion).toBe(true);
    expect(h.target.body!.animation!.rootMotion).toBe(true);
    expect([h.actor.body!.position.y, h.target.body!.position.y]).toEqual([MAT_HEIGHT, MAT_HEIGHT]);

    // Freeze pick timer & defender reversal roll and ignore late buttons/R/stick during climb.
    h.pads[0].setInput("r", true);
    h.pads[1].setInput("l", true);
    h.tick(5);
    h.pads[0].setInput("r", false);
    h.pads[1].setInput("l", false);
    expect([h.actor.state, h.target.state]).toEqual([81, 82]);
    expect([file(h.actor), file(h.target)]).toEqual([12099, 12100]);
    expect(pair.pickTimer).toBe(savedTimer);
    expect(pair.reversal.rolled).toBe(false);

    // Wait for both terminal authored climb samples (80/80) -> enters 85/86 at frame 0 with [0,0,64]/180°.
    h.tick(74);
    expect([h.actor.state, h.target.state, h.actor.frame, h.target.frame]).toEqual([81, 82, 79, 79]);
    h.tick(1);
    expect([h.actor.state, h.target.state]).toEqual([85, 86]);
    expect([file(h.actor), file(h.target)]).toEqual([15600, 15601]);
    expect([h.actor.frame, h.target.frame]).toEqual([0, 0]);
    expect([h.actor.body!.position.y, h.target.body!.position.y]).toEqual([MAT_HEIGHT, MAT_HEIGHT]);
    assertPlacement(h.actor, h.target, 64, 180);

    // Run to completion: actor lands lying (49, endCode 20) and receiver lands lying (49, endCode 38) on the ring.
    h.until(() => h.match.engagements.length === 0, 110);
    expect([h.actor.state, h.target.state]).toEqual([49, 49]);
    expect([h.actor.lastEndCode, h.target.lastEndCode]).toEqual([20, 38]);
    expect([h.actor.body!.loc.bits, h.target.body!.loc.bits]).toEqual([LOCATION.RING, LOCATION.RING]);
    expect([h.actor.body!.position.y, h.target.body!.position.y]).toEqual([MAT_HEIGHT, MAT_HEIGHT]);
    expect(h.preview.pairedEffects).toBe(1);
    expect(h.preview.handoff).toBeNull();
  });

  it("lands actor lying in 49 for Super DDT 15598 and Super Powerbomb 15678, and standing in 48 for Frankensteiner 15614", async () => {
    for (const [actorId, key, tilt, expectedActorFile, expectedActorState] of [
      ["kane", "a", true, 15598, 49],
      ["chris-benoit", "a", true, 15678, 49],
      ["chris-jericho", "a", false, 15614, 48],
    ] as const) {
      const h = createHarness({ actorId, targetId: "steve-austin" });
      h.enterCornerLockup({ corner: 0, strong: true, back: false, special: tilt });
      await h.pick(key, tilt);
      expect([file(h.actor), file(h.target)]).toEqual([12099, 12100]);
      h.tick(80);
      expect([h.actor.state, h.target.state, file(h.actor)]).toEqual([85, 86, expectedActorFile]);
      h.until(() => h.match.engagements.length === 0, 130);
      expect([h.actor.state, h.target.state]).toEqual([expectedActorState, 49]);
      expect([h.actor.body!.loc.bits, h.target.body!.loc.bits]).toEqual([LOCATION.RING, LOCATION.RING]);
      expect([h.actor.body!.position.y, h.target.body!.position.y]).toEqual([MAT_HEIGHT, MAT_HEIGHT]);
      expect(h.preview.pairedEffects).toBe(1);
      expect(h.preview.handoff).toBeNull();
    }
  });

  it.each([0, 1, 2, 3])("climbs 12101/12102 without root motion and hands off Super Back Drop 15698/15699 at corner c%i", async corner => {
    const h = createHarness({ actorId: "the-rock", targetId: "steve-austin" });
    const pair = h.enterCornerLockup({ corner, strong: true, back: true });
    const lockupActorPos = { ...h.actor.body!.position };
    const lockupTargetPos = { ...h.target.body!.position };

    await h.pick("a");
    expect([h.actor.state, h.target.state]).toEqual([81, 82]);
    expect([file(h.actor), file(h.target)]).toEqual([12101, 12102]);
    expect(h.actor.body!.animation!.rootMotion).toBe(false);
    expect(h.target.body!.animation!.rootMotion).toBe(false);

    h.tick(111);
    const climbEndPelvis = [h.actor.body!.pelvis, h.target.body!.pelvis];
    h.tick(1);
    expect([h.actor.state, h.target.state]).toEqual([85, 86]);
    expect([file(h.actor), file(h.target)]).toEqual([15698, 15699]);
    // PK-D2: no-RM back climb preserves exact shared-origin base so handoff error stays <= 7 cm (not 34-39 cm!).
    expect(h.actor.body!.position).toEqual(lockupActorPos);
    expect(distance(h.target.body!.position, lockupTargetPos)).toBeLessThan(1e-4);
    expect(distance(h.actor.body!.pelvis, climbEndPelvis[0])).toBeLessThan(7);
    expect(distance(h.target.body!.pelvis, climbEndPelvis[1])).toBeLessThan(5);
    assertPlacement(h.actor, h.target, 38, 0);
    expect(pair.corner).toBe(corner);

    h.until(() => h.match.engagements.length === 0, 140);
    expect([h.actor.state, h.target.state]).toEqual([48, 49]);
    expect([h.actor.body!.loc.bits, h.target.body!.loc.bits]).toEqual([LOCATION.RING, LOCATION.RING]);
    expect(h.preview.pairedEffects).toBe(1);
    expect(h.preview.handoff).toBeNull();
  });

  it("adopts a live top-rope perch after Super German Suplex 15718 with taunt 233, dive, and climb-down", async () => {
    for (const followUp of ["climbDown", "tauntThenDive"] as const) {
      const h = createHarness({ actorId: "chris-benoit", targetId: "steve-austin" });
      h.enterCornerLockup({ corner: 2, strong: true, back: true, special: true });
      await h.pick("a", true);
      expect([file(h.actor), file(h.target)]).toEqual([12101, 12102]);
      h.tick(112);
      expect([h.actor.state, h.target.state, file(h.actor)]).toEqual([85, 86, 15718]);
      h.until(() => h.match.engagements.length === 0, 170);

      // Actor adopts live top-rope perch (state 10, step 3, 12092, LOCATION.TURNBUCKLE, y = 90 base + 177 clip Y).
      expect([h.actor.state, h.actor.step, file(h.actor), h.actor.body!.loc.bits]).toEqual([
        STATE.TURNBUCKLE_CLIMB, 3, 12092, LOCATION.TURNBUCKLE,
      ]);
      expect(h.actor.body!.position.y).toBe(MAT_HEIGHT);
      expect(h.actor.body!.pelvis.y).toBeCloseTo(MAT_HEIGHT + 177, 0);
      expect(angleDifference(h.actor.body!.yaw, bearing(ringGeometry.corners[2]) + 180)).toBeCloseTo(0, 4);
      expect([h.target.state, h.target.body!.loc.bits, h.target.body!.position.y]).toEqual([49, LOCATION.RING, MAT_HEIGHT]);

      // Neutral pad stays perched while perchAge counts.
      h.tick(5);
      expect([h.actor.state, h.actor.step, file(h.actor)]).toEqual([STATE.TURNBUCKLE_CLIMB, 3, 12092]);

      if (followUp === "climbDown") {
        h.tap(0, "r");
        expect([h.actor.state, h.actor.step, file(h.actor)]).toEqual([STATE.TURNBUCKLE_CLIMB, 4, 12089]);
        h.until(() => h.actor.state === 48, 50);
        expect([h.actor.body!.loc.bits, h.actor.body!.position.y]).toEqual([LOCATION.RING, MAT_HEIGHT]);
        h.tick();
        expect(h.actor.state).toBe(1);
      } else {
        // Top-rope taunt 233 -> returns to perched 12092 -> A launches dive onto opponent.
        h.pads[0].setStick(0, 1);
        h.tick();
        h.pads[0].setStick(0, 0);
        await h.waitLoad();
        h.tick();
        expect([h.actor.state, h.actor.step]).toEqual([STATE.TURNBUCKLE_CLIMB, 5]);
        h.until(() => h.actor.step === 3, 140);
        expect([h.actor.state, file(h.actor), h.actor.body!.loc.bits]).toEqual([STATE.TURNBUCKLE_CLIMB, 12092, LOCATION.TURNBUCKLE]);
        h.tap(0, "a");
        await h.waitLoad();
        h.tick();
        expect([121, 122, 123]).toContain(h.actor.state);
        h.until(() => h.actor.state === 48 || h.actor.state === 49, 100);
        expect(h.actor.body!.loc.bits).toBe(LOCATION.RING);
      }
      expect(h.preview.handoff).toBeNull();
    }
  });

  it("keeps mat-level 123/128 moves (Austin 15558, Undertaker 15560) mat-level with NO climb", async () => {
    for (const [actorId, expectedFile] of [["steve-austin", 15558], ["undertaker", 15560]] as const) {
      for (const special of [false, true]) {
        const h = createHarness({ actorId, targetId: "the-rock" });
        h.enterCornerLockup({ corner: 1, strong: true, back: false, special });
        await h.pick(special ? "a" : "b", special);
        expect([h.actor.state, h.target.state]).toEqual([85, 86]);
        expect(file(h.actor)).toBe(expectedFile);
        expect(h.preview.handoff).toBeNull();
      }
    }
  });

  it("gates elevated moves from non-corner ROPE_LEAN (state 23) without launching a climb on thin air", () => {
    const h = createHarness({ actorId: "the-rock", targetId: "steve-austin" });
    const pair = h.enterCornerLockup({ state: 23, corner: 0, strong: true, back: false });
    expect(pair.corner).toBeNull();
    h.tap(0, "b");
    expect(h.preview.handoffReason).toBe("Missing lock-up move");
    expect(h.requests).not.toHaveBeenCalled();
    expect([h.actor.state, h.target.state]).toEqual([81, 82]);
    expect([file(h.actor), file(h.target)]).toEqual([11913, 11914]);
  });

  it("re-bases defender pelvis at t9 for 15602/15616 (ring standing 48 override), runs style-5 15604, and verifies 15606 actor lying", async () => {
    for (const [actorId, key, targetStyle, expectedRevFile, expectedPlacementZ, checkRebase] of [
      ["the-rock", "b", 0, 15602, 115, true],
      ["chris-jericho", "a", 0, 15616, 115, true],
      ["the-rock", "b", 5, 15604, 74, false],
    ] as const) {
      const h = createHarness({ actorId, targetId: "steve-austin", targetStyle });
      const pair = h.enterCornerLockup({ corner: 0, strong: true, back: false });
      pair.reversal.reversed = true;
      await h.pick(key);
      // Climb runs first; reversal swap is NOT triggered during climb.
      expect([h.actor.state, h.target.state, file(h.actor)]).toEqual([81, 82, 12099]);
      h.tick(80);
      expect([h.actor.state, h.target.state]).toEqual([85, 86]);
      expect(pair.reversal.frontPending).toBe(true);
      const defenderPreSwapPelvis = h.target.body!.pelvis;

      // t9 = 1 fires on the first move update!
      h.tick(1);
      expect([h.actor.state, h.target.state]).toEqual([86, 85]);
      expect([file(h.target), file(h.actor)]).toEqual([expectedRevFile, expectedRevFile + 1]);
      expect(pair.reversal).toMatchObject({ frontPending: false, swapDone: true });
      if (checkRebase) {
        // PK-D5 (User A4): defender root re-based onto pre-swap world pelvis before placing attacker!
        const defFrame0Pelvis = h.target.body!.position;
        const firstSample = rotate(h.target.body!.animation!.clip.frames[0][0], h.target.body!.yaw);
        const frame0WorldPelvis = {
          x: defFrame0Pelvis.x + firstSample.x - rotate(h.target.body!.animation!.joints[0], h.target.body!.yaw).x + firstSample.x,
          z: defFrame0Pelvis.z + firstSample.z - rotate(h.target.body!.animation!.joints[0], h.target.body!.yaw).z + firstSample.z,
        };
        // Direct check: after frame 1 advance, horizontal pelvis differs from pre-swap pelvis only by frame 0->1 motion (< 10 cm, vs +43 cm jump!).
        expect(distance(h.target.body!.pelvis, defenderPreSwapPelvis)).toBeLessThan(10);
        expect(Number.isFinite(frame0WorldPelvis.x)).toBe(true);
      }
      // Core-free placement [0, 0, expectedPlacementZ] / 180° preserved at swap!
      const travel = rotate({
        x: h.target.body!.animation!.joints[0].x - h.target.body!.animation!.sample(0)[0].x,
        y: 0,
        z: h.target.body!.animation!.joints[0].z - h.target.body!.animation!.sample(0)[0].z,
      }, h.target.body!.yaw);
      const offset = rotate({ x: 0, y: 0, z: expectedPlacementZ }, h.target.body!.yaw);
      expect(h.actor.body!.position.x - (h.target.body!.position.x - travel.x)).toBeCloseTo(offset.x, 4);
      expect(h.actor.body!.position.z - (h.target.body!.position.z - travel.z)).toBeCloseTo(offset.z, 4);

      h.until(() => h.match.engagements.length === 0, 80);
      // PK-D7: 15602/15616 end standing in 48 on LOCATION.RING (NOT stranded in TURNBUCKLE!).
      expect([h.target.state, h.actor.state]).toEqual([48, 49]);
      expect([h.target.body!.loc.bits, h.actor.body!.loc.bits]).toEqual([LOCATION.RING, LOCATION.RING]);
      expect([h.target.body!.position.y, h.actor.body!.position.y]).toEqual([MAT_HEIGHT, MAT_HEIGHT]);
      expect(h.preview.pairedEffects).toBe(1);
      expect(h.preview.handoff).toBeNull();
    }

    // 15606/15607 (Superplex rev 3/3) finishes with reversing actor lying in 49.
    const h3 = createHarness({ actorId: "the-rock", targetId: "steve-austin" });
    await clips.load([15606, 15607]);
    const pair3 = h3.preview.combat.counters.moves.start(h3.actor, 127, h3.target, h3.actor, h3.match, 85, 86);
    expect(moveEnding(pair3.move!, combatCatalog)).toEqual({ kind: "release", actorState: 49, receiverState: 49 });
    h3.until(() => h3.match.engagements.length === 0, 120);
    expect([h3.target.state, h3.actor.state]).toEqual([49, 49]);
  });

  it("re-bases defender pelvis at t9 for back reversal 15704/15705 and lands reversing defender in live top-rope perch 10/12092", async () => {
    const h = createHarness({ actorId: "the-rock", targetId: "steve-austin" });
    const pair = h.enterCornerLockup({ corner: 3, strong: true, back: true });
    pair.reversal.reversed = true;
    await h.pick("a");
    expect([file(h.actor), file(h.target)]).toEqual([12101, 12102]);
    h.tick(112);
    expect([h.actor.state, h.target.state, file(h.actor)]).toEqual([85, 86, 15698]);
    const defenderPreSwapPelvis = h.target.body!.pelvis;

    h.tick(1);
    expect([h.actor.state, h.target.state]).toEqual([86, 85]);
    expect([file(h.target), file(h.actor)]).toEqual([15704, 15705]);
    // PK-D5 (User A4): defender re-based onto pre-swap world pelvis (< 10 cm vs -29 cm jump!).
    expect(distance(h.target.body!.pelvis, defenderPreSwapPelvis)).toBeLessThan(10);

    h.until(() => h.match.engagements.length === 0, 70);
    expect([h.target.state, h.target.step, file(h.target), h.target.body!.loc.bits]).toEqual([
      STATE.TURNBUCKLE_CLIMB, 3, 12092, LOCATION.TURNBUCKLE,
    ]);
    expect(h.target.body!.position.y).toBe(MAT_HEIGHT);
    expect(h.target.body!.pelvis.y).toBeCloseTo(MAT_HEIGHT + 177, 0);
    expect([h.actor.state, h.actor.body!.loc.bits, h.actor.body!.position.y]).toEqual([49, LOCATION.RING, MAT_HEIGHT]);
    expect(h.preview.pairedEffects).toBe(1);

    // Reversing defender has full perch climb-down control.
    h.tap(1, "r");
    expect([h.target.state, h.target.step, file(h.target)]).toEqual([STATE.TURNBUCKLE_CLIMB, 4, 12089]);
    h.until(() => h.target.state === 1, 50);
    expect(h.target.body!.loc.bits).toBe(LOCATION.RING);
  });

  it("suppresses reversal on corner Special! 128/138", async () => {
    // 128 (front elevated Special!) suppresses won lock-up roll.
    const hFront = createHarness({ actorId: "kane", targetId: "steve-austin" });
    const pFront = hFront.enterCornerLockup({ corner: 0, strong: true, back: false, special: true });
    pFront.reversal.reversed = true;
    await hFront.pick("a", true);
    hFront.tick(80);
    expect([hFront.actor.state, hFront.target.state, file(hFront.actor)]).toEqual([85, 86, 15598]);
    expect(pFront.reversal.frontPending).toBe(false);
    hFront.tick(2);
    expect([hFront.actor.state, hFront.target.state, file(hFront.actor)]).toEqual([85, 86, 15598]);

    // 138 (back elevated Special!) suppresses won lock-up roll.
    const hBack = createHarness({ actorId: "chris-benoit", targetId: "steve-austin" });
    const pBack = hBack.enterCornerLockup({ corner: 1, strong: true, back: true, special: true });
    pBack.reversal.reversed = true;
    await hBack.pick("a", true);
    hBack.tick(112);
    expect([hBack.actor.state, hBack.target.state, file(hBack.actor)]).toEqual([85, 86, 15718]);
    expect(pBack.reversal.frontPending).toBe(false);
  });

  it.each([0, 1, 2, 3])("lands the style-4 flurry reversal in 48/24 at corner %i (FX-D1)", async corner => {
    const h = createHarness({ actorId: "steve-austin", targetId: "the-rock", targetStyle: 4 });
    const pair = h.enterCornerLockup({ corner, strong: false, back: false });
    pair.reversal.reversed = true;
    await h.pick("a");
    expect(h.requests.mock.calls.flatMap(([files]) => files)).toEqual(expect.arrayContaining([15460, 15461]));
    h.until(() => file(h.target) === 15460, 4);
    expect([h.target.state, h.actor.state, file(h.actor)]).toEqual([85, 86, 15461]);
    expect(pair.reversal.swapDone).toBe(true);
    const reversalYaw = h.target.body!.yaw;

    h.until(() => h.match.engagements.length === 0, 45);
    expect([h.target.state, file(h.target), h.actor.state, h.actor.lastEndCode]).toEqual([48, 12519, 24, 7]);
    expect([h.target.body!.loc.bits, h.actor.body!.loc.bits]).toEqual([LOCATION.RING, LOCATION.RING]);
    expect([h.target.body!.position.y, h.actor.body!.position.y]).toEqual([MAT_HEIGHT, MAT_HEIGHT]);
    expect(angleDifference(h.target.body!.yaw, reversalYaw + 180)).toBeCloseTo(0, 6);
    const point = ringGeometry.corners[corner], outward = unit(point);
    const radial = movementData.cornerRadii[1];
    expect(distance(h.actor.body!.position, { x: point.x - outward.x * radial, z: point.z - outward.z * radial })).toBeLessThan(1e-6);
    expect(angleDifference(h.actor.body!.yaw, bearing(outward) + 180)).toBeCloseTo(0, 6);
    expect(h.preview.namedGap()).toBeNull();
  });
});

describe("Package K front-corner break-off release (PK-C5 direct 48/48)", () => {
  it.each([24, 23] as const)("releases front-corner lock-up from state %i on R alone with no extra receiver 48 advance", state => {
    const h = createHarness();
    const pair = h.enterCornerLockup({ state, corner: 0, strong: false, back: false });
    const beforePos = [h.actor.body!.pelvis, h.target.body!.pelvis];
    const beforeYaw = [h.actor.body!.yaw, h.target.body!.yaw];

    h.tap(0, "r");
    // Both enter 48 at frame 0 on the exact release tick (no extra receiver advance).
    expect([h.actor.state, h.target.state]).toEqual([48, 48]);
    expect([h.actor.frame, h.target.frame]).toEqual([0, 0]);
    expect([file(h.actor), file(h.target)]).toEqual([12519, 12519]);
    expect(h.match.engagements).toHaveLength(0);
    expect(pair.pickTimer).toBe(0);
    expect(pair.reversal).toEqual({ rolled: false, reversed: false, frontPending: false, swapDone: false });
    expect([h.actor.body!.position.y, h.target.body!.position.y]).toEqual([MAT_HEIGHT, MAT_HEIGHT]);
    expect([h.actor.body!.yaw, h.target.body!.yaw]).toEqual(beforeYaw);
    expect(distance(h.actor.body!.pelvis, beforePos[0])).toBeLessThan(1e-4);
    expect(distance(h.target.body!.pelvis, beforePos[1])).toBeLessThan(1e-4);

    // Next update transitions both together to standing (1/1), immediately controllable.
    h.tick();
    expect([h.actor.state, h.target.state]).toEqual([1, 1]);
    expect(h.preview.handoff).toBeNull();
    // Immediate re-grab works cleanly.
    h.tap(0, "a");
    expect(h.actor.state).toBe(80);
  });

  it("ignores early R during positioning, routes R+A through chooser, releases on expiry, and lets last-tick pick beat expiry", async () => {
    const h = createHarness();
    // Stage true corner and tap R during positioning updates.
    const point = ringGeometry.corners[0];
    Object.assign(h.target.body!.position, { ...point, y: MAT_HEIGHT });
    h.preview.condition.set(h.target, { health: 100 });
    h.target.setEndPosture(7);
    h.match.setState(h.target, 24);
    h.until(() => file(h.target) === 12056, 40);
    const yaw = h.target.body!.yaw - 180;
    const offset = rotate({ x: 0, y: 0, z: 142 }, yaw);
    Object.assign(h.actor.body!.position, { x: h.target.body!.position.x - offset.x, y: MAT_HEIGHT, z: h.target.body!.position.z - offset.z });
    h.actor.body!.yaw = yaw;
    h.tap(0, "a");
    h.until(() => h.actor.state === 81, 16);
    expect(h.actor.engagement?.hold.turnbuckle).toBe(true);
    h.tap(0, "r");
    expect([h.actor.state, h.target.state]).toEqual([81, 82]);
    h.tick(5);
    expect(h.preview.grapples.lockupPhase(h.actor.engagement!)?.phase).toBe("picking");

    // Pick-clock expiry releases to 48/48.
    const pair = h.actor.engagement!;
    h.tick(pair.pickTimer - 1);
    expect([h.actor.state, h.target.state, pair.pickTimer]).toEqual([81, 82, 1]);
    h.tick(1);
    expect([h.actor.state, h.target.state]).toEqual([48, 48]);
    expect(h.match.engagements).toHaveLength(0);

    // Last usable update (pickTimer === 1): valid pick (including R+B) beats expiry!
    const h2 = createHarness({ actorId: "steve-austin", targetId: "the-rock" });
    const pair2 = h2.enterCornerLockup({ corner: 0, strong: true, back: false });
    h2.tick(pair2.pickTimer - 1);
    expect(pair2.pickTimer).toBe(1);
    h2.pads[0].setInput("r", true);
    h2.pads[0].setInput("b", true);
    h2.pads[0].setInput("r", false);
    h2.pads[0].setInput("b", false);
    h2.tick();
    expect(h2.preview.loadingMove, `gap=${h2.preview.handoffReason}`).toBe(true);
    await h2.waitLoad();
    h2.tick();
    expect([h2.actor.state, h2.target.state, file(h2.actor)]).toEqual([85, 86, 15558]);
  });
});

describe("Package K front-corner whip 11991/11992 and blocked/resisted 11993/11994 (PK-C6..C7, PK-D8..D9)", () => {
  it.each([0, 1, 2, 3])("chains 11991/11992 -> continueWith 11983/11984 -> 11839 toward opposite corner from c%i", corner => {
    const h = createHarness();
    const strong = corner % 2 === 1;
    h.enterCornerLockup({ corner, strong, back: false });
    const opposite = (corner + 2) % 4;

    h.tap(0, "cDown");
    expect([h.actor.state, h.target.state]).toEqual([11, 12]);
    expect([file(h.actor), file(h.target)]).toEqual([11991, 11992]);
    expect([h.actor.body!.position.y, h.target.body!.position.y]).toEqual([MAT_HEIGHT, MAT_HEIGHT]);

    // 34 updates of 11991/11992 -> seamless continueWith into 11983/11984!
    h.tick(33);
    const beforeChain = [h.actor.body!.pelvis, h.target.body!.pelvis];
    h.tick(1);
    expect([file(h.actor), file(h.target), h.actor.frame, h.target.frame]).toEqual([11983, 11984, 0, 0]);
    expect(distance(h.actor.body!.pelvis, beforeChain[0])).toBeLessThan(15);
    expect(distance(h.target.body!.pelvis, beforeChain[1])).toBeLessThan(15);

    // 17 updates of 11984 -> receiver enters 3 (11839, 0x20, opposite corner, exact inward diagonal), whipper enters 48.
    h.tick(16);
    const beforeLaunch = h.target.body!.pelvis;
    h.tick(1);
    expect([h.actor.state, h.target.state]).toEqual([48, 3]);
    expect([file(h.actor), file(h.target)]).toEqual([11983, 11839]);
    expect(distance(h.target.body!.pelvis, beforeLaunch)).toBeLessThan(15);
    expect(h.target.body!.run.bits & 0x20).toBe(0x20);
    expect(h.target.body!.run.corner).toBe(opposite);
    expect(h.target.body!.run.strongWhip).toBe(strong);
    const expectedBearing = bearing(ringGeometry.corners[opposite]);
    expect(angleDifference(h.target.body!.yaw, expectedBearing)).toBeCloseTo(0, 3);
    expect(angleDifference(bearing(h.target.body!.run.direction), expectedBearing)).toBeCloseTo(0, 3);

    h.until(() => h.target.state === 25, 80);
    expect([file(h.target), inTransition(h.target)]).toEqual([12055, true]);
    h.tick(clipDefinition(12055).length);
    const target = h.target.body!;
    expect([h.target.state, file(h.target), h.target.lastEndCode, target.animation!.loop, inTransition(h.target)]).toEqual([24, 12056, 7, true, false]);
    expect([target.loc.bits, target.position.y]).toEqual([LOCATION.RING, MAT_HEIGHT]);
    expect(distance(target.position, ringGeometry.corners[opposite])).toBeCloseTo(movementData.cornerRadii[1]);
    expect(angleDifference(target.yaw, expectedBearing + 180)).toBeCloseTo(0);
    const stun = stunDuration({ type: 2 }, h.preview.condition.timerCondition(h.target));
    expect(h.preview.timers.snapshot(h.target).stun).toBe(stun - 1);
    h.tick(stun);
    expect([h.target.state, file(h.target), inTransition(h.target)]).toEqual([24, 12058, true]);
    h.tick(clipDefinition(12058).length - 1);
    expect([h.target.state, file(h.target), inTransition(h.target)]).toEqual([48, 12519, true]);
    expect(h.actor.state).toBe(1);
    expect(h.preview.handoff).toBeNull();
  });

  it("plays blocked/resisted corner whip 11993/11994 -> 48/48 on won defender roll and keeps back-corner whip gated", () => {
    const h = createHarness();
    const pair = h.enterCornerLockup({ corner: 0, strong: true, back: false });
    pair.reversal.reversed = true;

    h.tap(0, "cDown");
    expect([h.actor.state, h.target.state]).toEqual([11, 12]);
    expect([file(h.actor), file(h.target)]).toEqual([11993, 11994]);

    h.tick(97);
    expect([h.actor.state, h.target.state]).toEqual([11, 12]);
    h.tick(1);
    expect([h.actor.state, h.target.state]).toEqual([48, 48]);
    expect([file(h.actor), file(h.target)]).toEqual([12519, 12519]);
    expect(h.match.engagements).toHaveLength(0);
    expect([h.actor.body!.position.y, h.target.body!.position.y]).toEqual([MAT_HEIGHT, MAT_HEIGHT]);
    h.tick();
    expect([h.actor.state, h.target.state]).toEqual([1, 1]);
    expect(h.preview.handoff).toBeNull();

    const hBack = createHarness();
    const backPair = hBack.enterCornerLockup({ corner: 1, strong: true, back: true });
    hBack.tap(0, "cDown");
    expect(hBack.preview.handoff).toBeNull();
    expect(hBack.preview.namedGap()).toBeNull();
    expect([hBack.actor.state, hBack.target.state]).toEqual([81, 82]);
    expect([file(hBack.actor), file(hBack.target)]).toEqual([11917, 11918]);
    expect(backPair.pickTimer).toBe(209);
  });
});

describe("MR-D1 mid-rope whip", () => {
  function select(h: ReturnType<typeof createHarness>, direction: Vec2 | undefined) {
    if (direction) {
      if (Math.abs(direction.x) > 0.5) h.pads[0].setInput(direction.x > 0 ? "right" : "left", true);
      if (Math.abs(direction.z) > 0.5) h.pads[0].setInput(direction.z > 0 ? "up" : "down", true);
    }
    h.tap(0, "cDown");
    h.pads[0].clear();
  }

  function assertProtected(h: ReturnType<typeof createHarness>) {
    expect(grabContacts(h.actor, h.match.wrestlers, ringGeometry)).toEqual([]);
    expect(strikeCandidates(h.actor, h.match.wrestlers)).toEqual([]);
    expect(grabContacts(h.target, h.match.wrestlers, ringGeometry)).toEqual([]);
    expect(strikeCandidates(h.target, h.match.wrestlers)).toEqual([]);
  }

  function launch(h: ReturnType<typeof createHarness>, wall: Wall) {
    const { actor, target, tick } = h;
    const bodies = [actor.body!, target.body!];
    const depth = () => Math.max(...bodies.flatMap(body => body.joints.map(joint =>
      (wall.a.x - joint.x) * wall.normal.x + (wall.a.z - joint.z) * wall.normal.z)));
    expect([actor.state, target.state, file(actor), file(target)]).toEqual([11, 12, 11991, 11992]);
    assertPlacement(actor, target, 70, 180);
    assertProtected(h);
    for (let frame = 0; frame < 34; frame++) {
      expect(depth(), `start frame ${frame}`).toBeLessThanOrEqual(17 + 1e-8);
      tick();
    }
    expect([file(actor), file(target), actor.frame, target.frame]).toEqual([11983, 11984, 0, 0]);
    assertProtected(h);
    for (let frame = 0; frame < 17; frame++) {
      expect(depth(), `release frame ${frame}`).toBeLessThanOrEqual(0);
      tick();
    }
    expect([actor.state, target.state, file(actor), file(target)]).toEqual([48, 3, 11983, 11839]);
    expect(target.body!.run.bits & 0x20).toBe(0x20);
  }

  it.each(ringGeometry.walls)("launches straight across rope $side for no input, cardinals, or a near diagonal", wall => {
    const { side, normal } = wall;
    const tangent = { x: normal.z, z: -normal.x };
    for (const direction of [
      undefined, normal, tangent, { x: -tangent.x, z: -tangent.z },
      { x: tangent.x - normal.x, z: tangent.z - normal.z },
      { x: -tangent.x - normal.x, z: -tangent.z - normal.z },
    ]) {
      const h = createHarness();
      const pair = h.enterCornerLockup({ state: 23, ropeSide: side, strong: false });
      expect(pair.ropeLeanSide).toBe(side);
      select(h, direction);
      launch(h, wall);
      const target = h.target.body!;
      expect(target.run.corner).toBeNull();
      expect(angleDifference(bearing(target.run.direction), bearing(normal))).toBeCloseTo(0);
      h.until(() => h.target.state === 4, 80);
      expect([file(h.target), target.run.reboundSide, h.preview.namedGap()]).toEqual([11953, (side + 2) % 4, null]);
    }
  });

  it.each(ringGeometry.walls)("aims at both far corners at five rope $side offsets and lands in the dazed loop", wall => {
    const { side, normal } = wall;
    for (const along of [0, 50, 100, 150, 200]) {
      for (const corner of [(side + 2) % 4, (side + 1) % 4]) {
        const h = createHarness();
        h.enterCornerLockup({ state: 23, ropeSide: side, along, strong: false });
        const body = h.target.body!, pivot = body.pelvis, point = ringGeometry.corners[corner];
        select(h, point);
        expect(distance(pivot, body.pelvis)).toBeLessThan(1e-6);
        expect(Math.abs(angleDifference(body.yaw, bearing(normal)))).toBeLessThanOrEqual(45);
        launch(h, wall);
        expect(body.run.corner).toBe(corner);
        const towardCorner = bearing({ x: point.x - body.pelvis.x, z: point.z - body.pelvis.z });
        expect(Math.abs(angleDifference(bearing(body.run.direction), towardCorner))).toBeLessThan(1);
        h.until(() => h.target.state === 25, 100);
        expect([file(h.target), inTransition(h.target)]).toEqual([12055, true]);
        h.tick(clipDefinition(12055).length);
        expect([h.target.state, file(h.target), inTransition(h.target)]).toEqual([24, 12056, false]);
        expect(distance(body.position, point)).toBeCloseTo(movementData.cornerRadii[1]);
        expect(h.preview.namedGap()).toBeNull();
      }
    }
  });

  it("caps a near-post turn at 45 degrees and respects the rope plane throughout playback", () => {
    const h = createHarness();
    h.enterCornerLockup({ state: 23, ropeSide: 0, along: 229, strong: false });
    const body = h.target.body!, pivot = body.pelvis, point = ringGeometry.corners[2];
    const aim = bearing({ x: point.x - pivot.x, z: point.z - pivot.z });
    expect(Math.abs(angleDifference(aim, 180))).toBeGreaterThan(45);
    select(h, point);
    expect(Math.abs(angleDifference(body.yaw, 180))).toBeCloseTo(45);
    launch(h, ringGeometry.walls[0]);
  });

  it("plays both resisted clips through 48/48 on a won defender roll", () => {
    const h = createHarness();
    const pair = h.enterCornerLockup({ state: 23, ropeSide: 0 });
    pair.reversal.reversed = true;
    select(h, ringGeometry.corners[1]);
    expect([h.actor.state, h.target.state, file(h.actor), file(h.target)]).toEqual([11, 12, 11993, 11994]);
    assertProtected(h);
    h.tick(98);
    expect([h.actor.state, h.target.state, file(h.actor), file(h.target)]).toEqual([48, 48, 12519, 12519]);
    expect(h.match.engagements).toHaveLength(0);
    expect(h.preview.namedGap()).toBeNull();
  });
});

describe("Package K CPU perception, certification and pad-only corner execution (PK-C8)", () => {
  it("certifies playable front-corner moves against a defender with reversal style 4 (FX-D1)", () => {
    const austin = wrestlerEntry("steve-austin");
    const style4Opponent = {
      ...austin,
      profile: { ...austin.profile, parameters: austin.profile.parameters.map((v, i) => i === 1 ? 4 : v) },
    };
    const options = { clips, directed: true, pinSupported: true, submissionCrawlSupported: true };
    const austinCert = buildHostCapabilityCertificate(austin, [style4Opponent], options);
    const faarooqCert = buildHostCapabilityCertificate(wrestlerEntry("faarooq"), [style4Opponent], options);
    expect(austinCert.lockupPicks.some(p => p.variant === "corner" && p.slot === 123)).toBe(true);
    expect(faarooqCert.lockupPicks.some(p => p.variant === "corner" && p.slot === 108)).toBe(true);
    // GP-D5 supplies Austin's slot-108 continuation placement when the defender loses the reversal.
    expect(austinCert.lockupPicks.some(p => p.variant === "corner" && p.slot === 108)).toBe(true);
  });

  it("exposes setup phase in CpuPerception with zero picks/releases/rolls while climbing, and certifies elevated + whip + release routes", async () => {
    const h = createHarness({ actorId: "chris-benoit", targetId: "steve-austin" });
    const adapter = new PerceptionAdapter();
    const ports = createRuntimePerceptionPorts(h.preview, null);
    const certActor = buildHostCapabilityCertificate(
      wrestlerEntry("chris-benoit"),
      [wrestlerEntry("steve-austin")],
      { clips, directed: true, pinSupported: true, submissionCrawlSupported: true },
    );
    const certDef = buildHostCapabilityCertificate(
      wrestlerEntry("steve-austin"),
      [wrestlerEntry("chris-benoit")],
      { clips, directed: true, pinSupported: true, submissionCrawlSupported: true },
    );
    expect(certActor.lockupRelease.corner).toBe(true);
    expect(certActor.grabs.corner).toBe(true);
    expect(certActor.lockupPicks.some(p => p.variant === "corner" && p.option !== null && p.cornerAnchorOnly)).toBe(true);
    expect(certActor.lockupPicks.some(p => p.variant === "corner" && p.slot === 128 && p.special && p.cornerAnchorOnly)).toBe(true);
    expect(certActor.lockupPicks.some(p => p.variant === "backCorner" && p.slot === 138 && p.special && p.cornerAnchorOnly)).toBe(true);

    // Enter back-corner lock-up -> picking emits elevated picks; once climbing ("setup"), neither actor nor defender gets actions.
    h.enterCornerLockup({ corner: 0, strong: true, back: true, special: true });
    const pickingFacts = adapter.snapshotFacts(h.actor, h.match, ports);
    expect(pickingFacts.engagement?.phase).toBe("picking");
    expect(pickingFacts.engagement?.corner).toBe(0);
    expect(legalActions(pickingFacts, certActor).some(a => a.id === "special:backCorner:138")).toBe(true);

    await h.pick("a", true);
    const climbActorFacts = adapter.snapshotFacts(h.actor, h.match, ports);
    const climbDefFacts = adapter.snapshotFacts(h.target, h.match, ports);
    expect(climbActorFacts.engagement?.phase).toBe("setup");
    expect(climbDefFacts.engagement?.phase).toBe("setup");
    expect(legalActions(climbActorFacts, certActor)).toEqual([]);
    expect(legalActions(climbDefFacts, certDef)).toEqual([]);

    // After Super German Suplex adopts perch, pad-only CPU cleanly taunts/descends back to standing with zero gaps!
    h.tick(112);
    h.until(() => h.match.engagements.length === 0, 170);
    expect(h.actor.state).toBe(STATE.TURNBUCKLE_CLIMB);
    const cpu = new CpuController({ wrestlerIndex: 0, matchSeed: 123n, difficulty: "normal" });
    const geo = h.preview.motion.navigationGeometry();
    for (let i = 0; i < 200 && h.actor.state !== 1; i++) {
      const pad = cpu.step(adapter.snapshotFacts(h.actor, h.match, ports), certActor, geo);
      h.pads[0].setInput("r", Boolean(pad.down & 0x0010));
      h.pads[0].setInput("cDown", Boolean(pad.down & 0x0004));
      h.pads[0].setStick(pad.stick.x / 64, pad.stick.y / 64);
      h.tick();
      if (h.preview.loadingMove) await h.waitLoad();
    }
    expect(h.actor.state).toBe(1);
    expect(h.actor.body!.loc.bits).toBe(LOCATION.RING);
    expect(h.preview.handoff).toBeNull();
  });

  it("drives a pad-only CPU front-corner lock-up cleanly to completion with zero gaps", async () => {
    const h = createHarness({ actorId: "the-rock", targetId: "steve-austin" });
    const adapter = new PerceptionAdapter();
    const ports = createRuntimePerceptionPorts(h.preview, null);
    const cert = buildHostCapabilityCertificate(
      wrestlerEntry("the-rock"),
      [wrestlerEntry("steve-austin")],
      { clips, directed: true, pinSupported: true, submissionCrawlSupported: true },
    );
    const cpu = new CpuController({ wrestlerIndex: 0, matchSeed: 55n, difficulty: "hard" });
    const geo = h.preview.motion.navigationGeometry();

    h.enterCornerLockup({ corner: 0, strong: true, back: false });
    const buttonMap: readonly [VirtualInput, number][] = [
      ["a", 0x8000], ["b", 0x4000], ["r", 0x0010], ["l", 0x0020],
      ["cDown", 0x0004], ["up", 0x0800], ["down", 0x0400], ["left", 0x0200], ["right", 0x0100],
    ];
    let leftLockup = false;
    for (let i = 0; i < 240; i++) {
      const pad = cpu.step(adapter.snapshotFacts(h.actor, h.match, ports), cert, geo);
      for (const [key, bit] of buttonMap) h.pads[0].setInput(key, Boolean(pad.down & bit));
      h.pads[0].setStick(pad.stick.x / 64, pad.stick.y / 64);
      h.tick();
      if (h.preview.loadingMove) await h.waitLoad();
      if (h.actor.state !== 81) leftLockup = true;
      if (leftLockup && h.match.engagements.length === 0 && h.actor.state === 1) break;
    }
    expect(leftLockup).toBe(true);
    expect(h.preview.handoff).toBeNull();
    expect(h.preview.namedGap()).toBeNull();
  });
});
