/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/groundDragData.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { clipDefinition, clipLoader, groundDragFiles, sharedMatFiles } from "../../src/data/combat/animations";
import { directedMatReleasePlayback, groundDragPlayback, matReleasePlayback } from "../../src/data/combat/matPlayback";
import { AnimationPlayer } from "../../src/game/combat/animation";
import type { AnimationClip } from "../../src/game/combat/animation";
import { Engagement } from "../../src/game/combat/Engagement";
import type { EngagementKind } from "../../src/game/combat/Engagement";
import { rotate } from "../../src/game/combat/geometry";
import type { MatReleaseReason } from "../../src/game/combat/mat";
import { STATE } from "../../src/game/combat/types";
import type { StateId } from "../../src/game/combat/types";
import { Wrestler } from "../../src/game/combat/Wrestler";

const readClip = async (path: string): Promise<ArrayBuffer> => {
  const bytes = await readFile(new URL(`../../${path}`, import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
};
const loadClip = clipLoader(readClip);
const clips = new Map<number, AnimationClip>();
beforeAll(async () => {
  for (const file of groundDragFiles) clips.set(file, await loadClip(file));
});

// continuity-and-mat-gaps-packet ground_drag_plan, clearances converted from metres to game units.
const groups = [
  { faceDown: false, atHead: true, entry: 12326, entryClearance: 16.4, lookAheadClearance: 78.4, lateralHalfWidth: 92.8 },
  { faceDown: false, atHead: false, entry: 12334, entryClearance: 14.9, lookAheadClearance: 65.4, lateralHalfWidth: 89.9 },
  { faceDown: true, atHead: true, entry: 12342, entryClearance: 16.4, lookAheadClearance: 79.4, lateralHalfWidth: 87.8 },
  { faceDown: true, atHead: false, entry: 12350, entryClearance: 14.9, lookAheadClearance: 76.4, lateralHalfWidth: 86.5 },
] as const;
const packageGFiles = [
  ...Array.from({ length: 16 }, (_, i) => 12358 + i),
  ...[12256, 12266, 12276, 12286].flatMap(start => Array.from({ length: 8 }, (_, i) => start + i)),
];
const shortVariants = [12332, 12333, 12340, 12341, 12348, 12349, 12356, 12357];

function wrestler(index: number, state: StateId, x: number, z: number, yaw = 0): Wrestler {
  return new Wrestler(index, { state, body: { position: { x, y: 0, z }, yaw, speed: 2, movementStyle: 0 } });
}

function engagement(kind: EngagementKind, actorState: StateId, receiverState: StateId): Engagement {
  const actor = wrestler(0, actorState, 0, -60);
  const receiver = wrestler(1, receiverState, 0, 0);
  receiver.setEndPosture(20);
  return new Engagement(kind, actor, receiver);
}

const reasons: readonly MatReleaseReason[] = ["kickOut", "escape", "ropeBreak", "release"];
const immediate = { kind: "immediate", actorState: STATE.BACK_TO_STANCE, receiverState: STATE.LYING };

describe("ground drag catalog data", () => {
  it("lists the 24 entry, loop and let-go files apart from the 48 rollover and pin files", () => {
    expect(Object.isFrozen(groundDragFiles)).toBe(true);
    expect(groundDragFiles).toEqual(groups.flatMap(group => Array.from({ length: 6 }, (_, i) => group.entry + i)));
    expect(groundDragFiles).toEqual([...groundDragFiles].sort((a, b) => a - b));
    expect(new Set(groundDragFiles).size).toBe(24);
    for (const file of shortVariants) expect(groundDragFiles).not.toContain(file);
    // strikeClips.ts preloads sharedMatFiles; it stays the Package G set until the drag is wired in.
    expect(Object.isFrozen(sharedMatFiles)).toBe(true);
    expect([...sharedMatFiles].sort((a, b) => a - b)).toEqual([...packageGFiles].sort((a, b) => a - b));
    expect(sharedMatFiles.some(file => groundDragFiles.includes(file))).toBe(false);
  });

  it("decodes all 24 real GLBs as 19-joint Form L numeric clips with a kneeling actor and a lying receiver", () => {
    for (const file of groundDragFiles) {
      const clip = clips.get(file)!, definition = clipDefinition(file);
      expect(clip).toMatchObject({ file, id: definition.id, length: definition.length, playedHalfFrames: definition.length,
        endCode: definition.endCode, endTurn: 0 });
      expect(clip.frames).toHaveLength(clip.playedHalfFrames + 1);
      expect(clip.localChannels).toHaveLength(clip.playedHalfFrames + 1);
      expect(clip.frames.every(frame => frame.length === 19 && frame.every(j => [j.x, j.y, j.z].every(Number.isFinite)))).toBe(true);
      // Roles (packet §4.1, Confirmed): even files kneel or crouch, odd files lie on every sample.
      const pelvis = clip.frames.map(frame => frame[0].y);
      if (file % 2 === 0) expect(Math.min(...pelvis)).toBeGreaterThanOrEqual(55);
      if (file % 2 === 0) expect(Math.max(...pelvis)).toBeLessThanOrEqual(85);
      if (file % 2 === 1) expect(Math.max(...pelvis)).toBeLessThan(40);
    }
  });

  it("moves both loop members about 62 cm straight back in the actor frame at their placement", () => {
    for (const group of groups) {
      const travel = (file: number) => {
        const player = new AnimationPlayer(clips.get(file)!, false, true);
        let x = 0, z = 0;
        for (let i = 0; i < player.clip.length; i++) { const delta = player.advance(); x += delta.x; z += delta.z; }
        return { x, y: 0, z };
      };
      const actor = travel(group.entry + 2);
      const receiver = rotate(travel(group.entry + 3), clipDefinition(group.entry + 3).placement!.yaw);
      expect(Math.hypot(actor.x, actor.z)).toBeGreaterThan(60);
      expect(Math.hypot(actor.x, actor.z)).toBeLessThan(65);
      expect(actor.z).toBeLessThan(-60);
      expect(Math.hypot(receiver.x - actor.x, receiver.z - actor.z)).toBeLessThan(2);
    }
  });
});

describe("groundDragPlayback", () => {
  it.each(groups)("selects faceDown=$faceDown atHead=$atHead from the receiver's posture", group => {
    const actor = wrestler(0, STATE.GROUND_GRAPPLE_ACTOR, 40, -70, 30);
    const receiver = wrestler(1, STATE.GROUND_GRAPPLE_RECEIVER, 0, 0, 90);
    receiver.setEndPosture(group.faceDown ? 21 : 20);
    const plan = groundDragPlayback(actor, receiver, group.atHead);
    const pair = (file: number) => ({
      actor: { file, loop: false, rootMotion: true },
      receiver: { file: file + 1, loop: false, rootMotion: true },
    });
    expect(plan).toEqual({
      entry: pair(group.entry),
      loop: pair(group.entry + 2),
      letGo: pair(group.entry + 4),
      placement: clipDefinition(group.entry + 1).placement,
      anchorReceiver: true,
      entryClearance: group.entryClearance,
      lookAheadClearance: group.lookAheadClearance,
      lateralHalfWidth: group.lateralHalfWidth,
    });
    expect(plan.placement).toMatchObject({ status: "hypothesis" });
    // One placement per group (MATREC-D2): the loop and let-go receivers share the entry's.
    expect(clipDefinition(group.entry + 3).placement).toEqual(plan.placement);
    expect(clipDefinition(group.entry + 5).placement).toEqual(plan.placement);
    // Selection uses only (faceDown, atHead), never the approach side.
    const other = wrestler(2, STATE.GROUND_GRAPPLE_ACTOR, -90, 50, 200);
    expect(groundDragPlayback(other, receiver, group.atHead)).toEqual(plan);
    for (const file of [plan.entry, plan.loop, plan.letGo].flatMap(step => [step.actor.file, step.receiver.file])) {
      expect(groundDragFiles).toContain(file);
    }
  });
});

describe("directed mat release playback", () => {
  it("keeps the undirected selector's defaults for submissions and 74/75 holds", () => {
    const submission = engagement("submission", STATE.SUBMISSION_ACTOR, STATE.SUBMISSION_RECEIVER);
    expect(matReleasePlayback(submission, "escape")).toEqual(immediate);
    expect(matReleasePlayback(submission, "ropeBreak")).toEqual(immediate);
    expect(matReleasePlayback(submission, "release")).toBeNull();
    expect(matReleasePlayback(submission, "kickOut")).toBeNull();
    const pinHold = engagement("pin", STATE.PIN_HOLD_ACTOR, STATE.PIN_HOLD_RECEIVER);
    for (const reason of reasons) expect(matReleasePlayback(pinHold, reason)).toBeNull();
  });

  it("releases a directed 74/75 hold immediately to 48/49 on kick-out, rope break or release", () => {
    const pinHold = engagement("pin", STATE.PIN_HOLD_ACTOR, STATE.PIN_HOLD_RECEIVER);
    for (const reason of ["kickOut", "ropeBreak", "release"] as const) {
      expect(directedMatReleasePlayback(pinHold, reason)).toEqual(immediate);
    }
    expect(directedMatReleasePlayback(pinHold, "escape")).toBeNull();
  });

  it("releases a directed submission immediately on release as well as escape and rope break", () => {
    const submission = engagement("submission", STATE.SUBMISSION_ACTOR, STATE.SUBMISSION_RECEIVER);
    for (const reason of ["escape", "ropeBreak", "release"] as const) {
      expect(directedMatReleasePlayback(submission, reason)).toEqual(immediate);
    }
    expect(directedMatReleasePlayback(submission, "kickOut")).toBeNull();
  });

  it("matches the undirected 68/69 cover release clips", async () => {
    // 12258 is the approach-1 manual cover hold; 12520 stands in for a move-continuation hold,
    // which re-places the pair by the approach-selected release placement.
    for (const holdFile of [12258, 12520]) {
      const cover = engagement("pin", STATE.PIN_ACTOR, STATE.PIN_RECEIVER);
      cover.actor.body!.animation = new AnimationPlayer(await loadClip(holdFile), true, false);
      for (const reason of reasons) {
        expect(directedMatReleasePlayback(cover, reason)).toEqual(matReleasePlayback(cover, reason));
      }
      expect(matReleasePlayback(cover, "kickOut")).toMatchObject({ kind: "clips", actorState: STATE.LYING, receiverState: STATE.LYING });
      expect(matReleasePlayback(cover, "release")).toMatchObject({ kind: "clips", actorState: STATE.BACK_TO_STANCE, receiverState: STATE.LYING });
      expect(matReleasePlayback(cover, "escape")).toBeNull();
      expect(directedMatReleasePlayback(cover, "escape")).toBeNull();
      if (holdFile === 12258) {
        expect(matReleasePlayback(cover, "kickOut")).toEqual({ kind: "clips", actor: { file: 12260, loop: false, rootMotion: true },
          receiver: { file: 12261, loop: false, rootMotion: true }, actorState: STATE.LYING, receiverState: STATE.LYING });
        expect(matReleasePlayback(cover, "release")).toMatchObject({ actor: { file: 12262 }, receiver: { file: 12263 } });
      } else {
        expect(matReleasePlayback(cover, "release")).toMatchObject({ anchorReceiver: true, placement: { status: "likely" } });
      }
    }
  });
});
