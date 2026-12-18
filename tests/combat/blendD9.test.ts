import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { canonicalLyingCandidates, directedMatReleasePlayback, matReleasePlayback } from "@/data/combat/matPlayback";
import { ringGeometry } from "@/data/combat/movement";
import { loadStrikeClips } from "@/data/combat/strikeClips";
import { availableAttack } from "@/game/combat/attackSelection";
import { multiplyQuaternion } from "@/game/combat/animation";
import type { PoseQuaternion } from "@/game/combat/animation";
import { solvePairBoundary, wallPush, wallSphere } from "@/game/combat/collision";
import { DEGREES, angleDifference, rotate } from "@/game/combat/geometry";
import type { Vec3, Wall } from "@/game/combat/geometry";
import { fitLyingPose } from "@/game/combat/lyingFit";
import { LOCATION, MAT_HEIGHT } from "@/game/combat/location";
import { matApproach } from "@/game/combat/matSelectors";
import { endPosture } from "@/game/combat/reactionRules";
import { VirtualPad } from "@/game/VirtualController";
import type { VirtualInput } from "@/game/VirtualController";
import { createMatch, prepareMatch } from "@/ui/combat/matchBootstrap";
import type { PreparedMatch } from "@/ui/combat/matchBootstrap";
import type { StrikePreviewHooks } from "@/ui/combat/strikePreview";

const modelPath = "assets/characters/models/legacy/aki_man_2x.glb";
const roster = combatCatalog.wrestlers.slice(0, 4).map(row => ({ ...row, modelPath }));
const readBytes = async (path: string) => {
  const bytes = await readFile(new URL(`../../${path}`, import.meta.url));
  return Uint8Array.from(bytes).buffer;
};
const openFlightFiles = [16582, 16592, 16602, 16607, 16631, 16643, 16647, 16659, 16663, 16672, 16676];
let prepared: PreparedMatch;

beforeAll(async () => {
  prepared = await prepareMatch(roster, async movesets => ({
    clips: await loadStrikeClips(movesets, combatCatalog, readBytes),
    radii: new Map([[modelPath, await loadModelHitRadii(modelPath, readBytes)]]),
  }));
  await prepared.clips.load([13539, 13540, ...openFlightFiles]);
});

function replay(hooks?: StrikePreviewHooks) {
  const pads = roster.map(() => new VirtualPad());
  const rows = roster.map((row, index) => ({
    ...row, source: pads[index],
    setup: {
      position: { x: index % 2 ? 110 : -110, z: index < 2 ? 110 : -110, y: MAT_HEIGHT },
      yaw: 0, speed: (row.profile.parameters[0] ?? 2) as 1 | 2 | 3, movementStyle: 0,
    },
  }));
  const { match, runtime } = createMatch(prepared, rows, 42n, hooks);
  const [rock, austin] = match.wrestlers;
  const step = (count = 1) => {
    for (let update = 0; update < count; update++) match.update();
    expect(runtime.handoffReason).toBeNull();
  };
  const hold = (index: number, input: VirtualInput, count: number) => {
    pads[index].setInput(input, true);
    try { step(count); } finally { pads[index].setInput(input, false); }
  };
  return { match, runtime, pads, rock, austin, step, hold };
}

const yawQuaternion = (degrees: number): PoseQuaternion => [
  0, Math.sin(degrees * DEGREES / 2), 0, Math.cos(degrees * DEGREES / 2),
];

function quaternionDistance(a: PoseQuaternion, b: PoseQuaternion): number {
  const dot = a.reduce((total, component, index) => total + component * b[index], 0);
  return 2 * Math.acos(Math.min(1, Math.abs(dot) / (Math.hypot(...a) * Math.hypot(...b)))) / DEGREES;
}

const maxJointStep = (before: readonly Vec3[], after: readonly Vec3[]) => Math.max(
  ...before.map((joint, i) => Math.hypot(joint.x - after[i].x, joint.y - after[i].y, joint.z - after[i].z)),
);

const pelvisRelative = (joints: readonly Vec3[]) => joints.map(joint => ({
  x: joint.x - joints[0].x, y: joint.y - joints[0].y, z: joint.z - joints[0].z,
}));

describe("BLEND-D9 paired seams", () => {
  it("holds T3's shorter 13540 at frame 72, then applies its authored turn on entry to 12877", async () => {
    const { match, runtime, pads, rock, austin, step, hold } = replay();
    hold(0, "right", 17);
    hold(0, "a", 8);
    step(19 + 6);
    expect([rock.state, austin.state]).toEqual([81, 82]);
    pads[0].setInput("down", true);
    pads[0].setInput("b", true);
    pads[0].setInput("b", false);
    step();
    pads[0].setInput("down", false);
    await vi.waitFor(() => expect(runtime.loadingMove).toBe(false), { interval: 2 });
    step();

    const body = austin.body!;
    expect(body.animation!.clip.file).toBe(13540);
    const moveYaw = body.yaw;
    const frozen: PoseQuaternion[] = [];
    while (body.animation!.clip.file === 13540 && match.tick < 126) {
      expect(body.poseYaw).toBe(moveYaw);
      if (austin.frame === 72) frozen.push(body.poseChannels!.pelvisRotation);
      step();
    }
    expect(match.tick).toBe(126);
    expect(frozen).toHaveLength(3);
    expect(frozen.every(q => quaternionDistance(frozen[0], q) < 1e-5)).toBe(true);
    expect([austin.state, body.animation!.clip.file, austin.lastEndCode]).toEqual([49, 12877, 20]);
    expect(angleDifference(body.yaw, moveYaw)).toBeCloseTo(-164.9, 6);
    const seam = quaternionDistance(body.previousPoseChannels!.pelvisRotation, body.poseChannels!.pelvisRotation);
    expect(seam).toBeCloseTo(0.352, 2);
    expect(maxJointStep(pelvisRelative(body.previousPose), pelvisRelative(body.pose))).toBeCloseTo(1.64, 1);
    expect(maxJointStep(body.previousPose, body.pose)).toBeCloseTo(12.20, 1);
    expect(runtime.pairedEffects).toBe(1);
    expect(runtime.timers.snapshot(austin)).toMatchObject({ knockdowns: 1, getUp: expect.any(Number) });
    expect(runtime.timers.snapshot(austin).getUp).toBeGreaterThan(0);

    const getUp = new Set<number>();
    while (austin.state !== 1 && match.tick < 350) {
      if (austin.state === 79) getUp.add(body.animation!.clip.file);
      step();
    }
    expect([...getUp]).toEqual([12153, 12157]);
    expect(austin.state).toBe(1);
  });

  it("translates both T5 counter halves and breaks from the new hold pose at tick 80", () => {
    const { match, runtime, pads, rock, austin, step, hold } = replay();
    hold(0, "right", 21);
    pads[0].setInput("b", true);
    step(7);
    hold(0, "a", 1);
    pads[0].setInput("b", false);
    step(14);
    hold(1, "r", 2);
    expect(match.tick).toBe(45);
    const bodies = [austin.body!, rock.body!];
    expect(bodies.map(b => b.animation!.clip.file)).toEqual([15020, 15021]);

    const prepareHold = runtime.mat.prepareHold.bind(runtime.mat);
    vi.spyOn(runtime.mat, "prepareHold").mockImplementation((move, end, m) => {
      const begin = prepareHold(move, end, m);
      return begin && (() => {
        const before = bodies.map(body => body.joints);
        expect([austin.frame, rock.frame]).toEqual([34, 34]);
        begin();
        expect(maxJointStep(before[0], bodies[0].joints)).toBeCloseTo(7.17, 2);
        expect(maxJointStep(before[1], bodies[1].joints)).toBeCloseTo(2.94, 2);
      });
    });
    let corrections = 0;
    while (match.tick < 78) {
      const authored = bodies.map(body => {
        const player = body.animation!;
        const prev = player.sample(player.frame)[0], next = player.sample(Math.min(player.frame + 1, 34))[0];
        const motion = rotate({ x: next.x - prev.x, y: 0, z: next.z - prev.z }, body.yaw);
        return { x: body.position.x + motion.x, z: body.position.z + motion.z };
      });
      step();
      const [a, b] = bodies.map((body, i) => ({
        x: body.position.x - authored[i].x, z: body.position.z - authored[i].z,
      }));
      expect(a.x).toBeCloseTo(b.x, 7);
      expect(a.z).toBeCloseTo(b.z, 7);
      if (Math.hypot(a.x, a.z) > 0.001) corrections++;
    }
    expect(corrections).toBeGreaterThan(1);
    step();
    expect([austin.state, rock.state, austin.frame, rock.frame]).toEqual([72, 73, 0, 0]);
    expect(bodies.map(b => b.animation!.clip.file)).toEqual([15022, 15023]);
    expect(bodies[0].position.x).toBeCloseTo(69.35645, 4);
    expect(bodies[0].position.z).toBeCloseTo(110.77122, 4);
    expect(bodies[1].position.x).toBeCloseTo(106.15588, 4);
    expect(bodies[1].position.z).toBeCloseTo(160.31719, 4);

    const [, receiver] = bodies;
    const holdPose = receiver.animation!;
    const outgoingJoints = receiver.joints;
    const outgoingPosition = { ...receiver.position };
    const south = ringGeometry.walls.find(wall => wall.id === 0)!;
    expect(wallPush(wallSphere(receiver.position, outgoingJoints, 0), south)).not.toBeNull();
    const startGetUp = vi.spyOn(runtime.timers, "startGetUp");
    const prepareLying = runtime.recovery.prepareSyntheticLying.bind(runtime.recovery);
    let outgoingPelvis: Vec3 | undefined;
    vi.spyOn(runtime.recovery, "prepareSyntheticLying").mockImplementation(w => {
      expect(holdPose.frame).toBe(1);
      outgoingPelvis = receiver.pelvis;
      expect(receiver.position).toEqual(outgoingPosition);
      return prepareLying(w);
    });
    const oldRotation = receiver.poseChannels!.pelvisRotation;
    const oldYaw = receiver.yaw;
    step();
    expect(match.tick).toBe(80);
    expect([rock.state, austin.state, rock.lastEndCode, receiver.animation!.clip.file]).toEqual([49, 48, 47, 12521]);
    expect(rock.posture).toEqual({ lying: true, faceDown: true, sitting: false });
    expect(angleDifference(receiver.yaw, oldYaw)).toBeCloseTo(-150.11, 1);
    // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D4: every hold release eases the drawn pose (20 cm step limit).
    expect(quaternionDistance(oldRotation, receiver.poseChannels!.pelvisRotation)).toBeCloseTo(1.72, 2);
    expect(receiver.pelvis.x).toBeCloseTo(outgoingPelvis!.x, 7);
    expect(receiver.pelvis.z).toBeCloseTo(outgoingPelvis!.z, 7);
    expect(receiver.position.y).toBe(MAT_HEIGHT);
    expect(startGetUp).toHaveBeenCalledTimes(1);
    expect(startGetUp).toHaveBeenCalledWith(rock, expect.objectContaining({ lastDamage: 180 }));
    expect(runtime.pairedEffects).toBe(1);
    expect(runtime.wrenchEffects).toBe(0);
    const feet = { x: (receiver.joints[7].x + receiver.joints[14].x) / 2, z: (receiver.joints[7].z + receiver.joints[14].z) / 2 };
    expect(matApproach(feet, receiver.pelvis, receiver.yaw, rock.posture.faceDown)).toBe(3);
    expect(matApproach(receiver.joints[4], receiver.pelvis, receiver.yaw, rock.posture.faceDown)).toBe(1);
  });
});

describe("BLEND-D9 pre-projection hold contact", () => {
  it("ignores the actor and stale wall history, then releases from later receiver contact", () => {
    let releaseReady = false;
    const selectRelease: NonNullable<StrikePreviewHooks["releasePlayback"]> = vi.fn((pair, reason) =>
      releaseReady ? matReleasePlayback(pair, reason) : null);
    const { match, runtime, rock, austin, step } = replay({ releasePlayback: selectRelease });
    const hold = availableAttack(rock.moveset!, 312, combatCatalog)!;
    const actor = austin.body!, receiver = rock.body!;
    expect(runtime.mat.startSubmission(rock, hold, austin, rock, match)).not.toBeNull();
    Object.assign(actor.position, { x: 240, z: 0 });
    Object.assign(receiver.position, { x: 0, z: 0 });
    const east = ringGeometry.walls.find(wall => wall.id === 1)!;
    expect(wallPush(wallSphere(actor.position, actor.joints, 0), east)).not.toBeNull();
    receiver.loc.touch(0);
    const relativeX = actor.position.x - receiver.position.x;
    step();
    expect(selectRelease).not.toHaveBeenCalled();
    expect(austin.state).toBe(72);
    expect(actor.position.x).toBeLessThan(240);
    expect(actor.position.x - receiver.position.x).toBeCloseTo(relativeX);
    expect(actor.loc.touched).toContain(1);
    expect(receiver.loc.touched).toEqual([]);

    actor.position.x = 240;
    Object.assign(receiver.position, { x: 0, z: 240 });
    match.update();
    expect(selectRelease).toHaveBeenCalledWith(rock.engagement, "ropeBreak", match);
    expect(runtime.mat.submissionSnapshot(rock)?.releaseReason).toBe("ropeBreak");
    expect(runtime.mat.pending(rock)).toBe("rope break");
    expect(actor.position.x).toBe(240);
    expect(receiver.position.z).toBe(240);
    expect([austin.frame, rock.frame]).toEqual([2, 2]);
    releaseReady = true;
    match.update();
    expect(selectRelease).toHaveBeenCalledTimes(2);
    expect([austin.state, rock.state]).toEqual([48, 49]);
    expect(receiver.animation!.clip.file).toBe(12521);
  });

  it("uses the same synthetic fit for a directed 74/75 immediate release", () => {
    const refereeCount = vi.fn(() => 3 as const);
    const { match, runtime, rock, austin, step } = replay({
      directed: true, pinAllowed: () => false, releasePlayback: directedMatReleasePlayback, refereeCount,
    });
    const hold = availableAttack(rock.moveset!, 312, combatCatalog)!;
    Object.assign(austin.body!.position, { x: 0, z: 0 });
    expect(runtime.mat.startPinHold(rock, hold, austin, rock, match)).not.toBeNull();
    expect([austin.state, rock.state]).toEqual([74, 75]);
    const before = rock.body!.poseChannels!.pelvisRotation;
    step();
    expect([austin.state, rock.state]).toEqual([48, 49]);
    expect(rock.lastEndCode).toBe(47);
    expect(rock.body!.animation!.clip.file).toBe(12521);
    expect(quaternionDistance(before, rock.body!.poseChannels!.pelvisRotation)).toBeCloseTo(1.72, 2);
    expect(refereeCount).not.toHaveBeenCalled();
    expect(runtime.mat.defeat).toBeNull();
  });
});

describe("BLEND-D9 synthetic pelvis fitting", () => {
  it("uses the current posture for ties, keeps file order, and treats q and -q identically", () => {
    const prone = [Math.SQRT1_2, 0, 0, Math.SQRT1_2] as const;
    const outgoing = multiplyQuaternion(yawQuaternion(-155), prone);
    const candidates = [
      { file: 1, endCode: 46, pelvis: prone },
      { file: 2, endCode: 47, pelvis: prone },
      { file: 3, endCode: 47, pelvis: prone },
    ];
    expect(fitLyingPose(outgoing, candidates, endPosture(47))).toMatchObject({ candidate: { file: 2 }, yaw: -155 });
    const [x, y, z, w] = outgoing;
    expect(fitLyingPose([-x, -y, -z, -w], candidates, endPosture(47))).toMatchObject({ candidate: { file: 2 }, yaw: -155 });
    expect(fitLyingPose(outgoing, candidates, endPosture(46))).toMatchObject({ candidate: { file: 1 } });
    expect(fitLyingPose(undefined, candidates, endPosture(47))).toEqual({ fallback: "source channels" });
    expect(fitLyingPose([0, 0, 0, 1], candidates, endPosture(47))).toEqual({ fallback: "upright source" });
    expect(fitLyingPose(outgoing, [], endPosture(47))).toEqual({ fallback: "candidate channels" });
  });

  it.each(openFlightFiles)("keeps open-flight landing %i within the pose guard's threshold", file => {
    const clip = prepared.clips.get(file);
    const outgoing = clip.localChannels![Math.min(clip.playedHalfFrames, clip.length)].rotations[0];
    const candidates = canonicalLyingCandidates.map(candidate => ({
      ...candidate, pelvis: prepared.clips.get(candidate.file).localChannels![0].rotations[0],
    }));
    const fit = fitLyingPose(outgoing, candidates, endPosture(0));
    if ("fallback" in fit) throw new Error(`Landing ${file}: ${fit.fallback} (pelvis ${JSON.stringify(clip.frames.at(-1)![0])})`);
    const incoming = prepared.clips.get(fit.candidate.file).localChannels![0].rotations[0];
    expect(quaternionDistance(outgoing, multiplyQuaternion(yawQuaternion(fit.yaw), incoming))).toBeLessThan(90);
  });
});

describe("BLEND-D9 common boundary solve", () => {
  const wall = (id: number, a: Wall["a"], b: Wall["b"], normal: Wall["normal"]): Wall =>
    ({ id, a, b, normal, side: id, yMin: 0, yMax: 200, location: LOCATION.RING, type: 0, flags: 0, collision: "ropes" });
  const east = wall(1, { x: 10, z: -20 }, { x: 10, z: 20 }, { x: -1, z: 0 });
  const south = wall(0, { x: -20, z: 10 }, { x: 20, z: 10 }, { x: 0, z: -1 });
  const member = (x: number, z: number, radius: number, dx = 0) => ({
    sphere: { center: { x, y: 90, z }, radius }, motion: { x: dx, z: 0 }, postRadius: radius,
  });

  it("resolves different ropes together and records a zero-depth contact on the appropriate member", () => {
    const result = solvePairBoundary([member(12, 0, 3), member(0, 9, 3)], [south, east], false, []);
    expect(result.delta).toEqual({ x: -5, z: -2 });
    expect(result.remaining).toBe(0);
    expect(result.contacts).toEqual([new Set([1]), new Set([0])]);
    expect(solvePairBoundary([member(7, 0, 3), member(0, 0, 3)], [east], false, []).contacts)
      .toEqual([new Set([1]), new Set()]);
  });

  it("retains the least penetration and shortest visited displacement when the pair cannot fit", () => {
    const west = wall(2, { x: -10, z: -20 }, { x: -10, z: 20 }, { x: 1, z: 0 });
    const result = solvePairBoundary([member(12, 0, 3), member(-13, 0, 3)], [east, west], false, []);
    expect(result.delta).toEqual({ x: 0, z: 0 });
    expect(result.remaining).toBe(11);
  });

  it("uses authored motion for floor faces and reevaluates finite wall endpoints and posts", () => {
    const endpoint = wall(1, { x: 8, z: -10 }, { x: 8, z: 0 }, { x: -1, z: 0 });
    const result = solvePairBoundary([member(10, 3, 5, 5), member(0, 0, 2)], [endpoint], true, [{ x: 0, z: 1 }]);
    expect(result.remaining).toBe(0);
    expect(result.contacts[0]).toContain(1);
    expect(result.delta.x).toBeGreaterThan(0);
    expect(result.delta.z).not.toBeCloseTo(solvePairBoundary([member(10, 3, 5, 5), member(0, 0, 2)], [endpoint], true, []).delta.z);
    const farSide = solvePairBoundary([member(30, 0, 3), member(0, 0, 3)], [east], true, []);
    expect(farSide.delta).toEqual({ x: 0, z: 0 });
    expect(farSide.contacts[0].size).toBe(0);
  });
});
