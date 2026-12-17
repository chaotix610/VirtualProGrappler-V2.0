import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { singlesRosterRecord } from "@/data/combat/singlesRoster";
import { loadStrikeClips, type StrikeClipLibrary } from "@/data/combat/strikeClips";
import { VirtualPad } from "@/game/VirtualController";
import { angleDifference, rotate } from "@/game/combat/geometry";
import { Match } from "@/game/combat/Match";
import type { Wrestler } from "@/game/combat/Wrestler";
import { StrikePreview } from "@/ui/combat/strikePreview";
import { bytes } from "./matchDevHarness";

const cast = [singlesRosterRecord("steve-austin"), singlesRosterRecord("andre-the-giant")];
let clips: StrikeClipLibrary;
beforeAll(async () => {
  clips = await loadStrikeClips(cast.map(wrestler => wrestler.moveset), combatCatalog, bytes);
});

function lockup(back: boolean, reversed: boolean) {
  const preview = new StrikePreview(clips, () => Array(19).fill(30), file => clipDefinition(file).placement!, clips.load);
  const match = new Match({ seed: 7n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const [austin, andre] = cast.map((wrestler, index) => match.addWrestler({
    ...wrestler, state: 1, source: pads[index], regions: preview.regions,
    body: { position: { x: 0, y: 90, z: index * 74 }, yaw: index === 1 && !back ? 180 : 0, speed: 2, movementStyle: 0 },
  }));
  preview.motion.initializeFocus(match);
  const pair = preview.grapples.prepareLockup(austin, andre, {
    back, strong: !back, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
    specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
  }, match)!();
  for (let update = 0; update < 6; update++) match.update();
  pair.reversal.reversed = reversed;
  const pick = async () => {
    if (!back) pads[0].setInput("up", true);
    pads[0].setInput("a", true);
    pads[0].setInput("a", false);
    match.update();
    if (!back) pads[0].setInput("up", false);
    await vi.waitFor(() => expect(preview.loadingMove).toBe(false));
    match.update();
    expect(preview.handoffReason).toBeNull();
  };
  return { preview, match, pair, austin, andre, pick };
}

function expectPlacement(actor: Wrestler, receiver: Wrestler, x: number, z: number, yaw: number) {
  const a = actor.body!, b = receiver.body!;
  const offset = rotate({ x, y: 0, z }, a.yaw);
  const entry = receiver.frame === 1 ? b.previousPosition : b.position;
  expect(entry.x - a.position.x).toBeCloseTo(offset.x, 2);
  expect(entry.z - a.position.z).toBeCloseTo(offset.z, 2);
  expect(angleDifference(b.yaw, a.yaw + yaw)).toBeCloseTo(0, 2);
}

describe("giant fallback handoffs", () => {
  it("rebases Andre's pelvis at the frame-52 swap from 159 to 160", async () => {
    const { match, pair, austin, andre, pick } = lockup(false, true);
    await pick();
    const move = pair.move!;
    expect(move.move).toMatchObject({ slot: 159, record: { id: 747 } });
    expect([move.actorClip.file, move.receiverClip.file]).toEqual([17158, 17159]);
    const swap = move.swap!;
    const activate = swap.activate;
    const commit = vi.spyOn(swap, "activate").mockImplementation(() => {
      expect(austin.frame).toBe(52);
      const before = andre.body!.pelvis;
      const result = activate();
      expect(andre.body!.pelvis.x).toBeCloseTo(before.x, 2);
      expect(andre.body!.pelvis.z).toBeCloseTo(before.z, 2);
      expectPlacement(andre, austin, 2, 75, -177);
      return result;
    });
    for (let update = 0; update < 52 && pair.move === move; update++) match.update();
    expect(commit).toHaveBeenCalledTimes(1);
    expect(pair.move).toMatchObject({ actor: andre, move: { slot: 160 }, actorClip: { file: 17160 }, receiverClip: { file: 17161 } });
  });

  it("keeps the back-lock-up pelvis on Andre's immediate 162 reversal", async () => {
    const { pair, austin, andre, pick, preview } = lockup(true, true);
    const moves = preview.combat.counters.moves;
    const prepare = moves.prepare.bind(moves);
    const checkEntry = vi.fn(() => {
      expect(andre.body!.animation!.clip.file).toBe(17164);
      expectPlacement(andre, austin, 1, -40, 0);
    });
    vi.spyOn(moves, "prepare").mockImplementation((...args) => {
      const activate = prepare(...args);
      return () => {
        expect(andre.body!.animation!.clip.file).toBe(11910);
        const before = andre.body!.pelvis;
        const result = activate();
        expect(andre.body!.pelvis.x).toBeCloseTo(before.x, 2);
        expect(andre.body!.pelvis.z).toBeCloseTo(before.z, 2);
        checkEntry();
        return result;
      };
    });
    await pick();
    expect(checkEntry).toHaveBeenCalledTimes(1);
    expect(pair.move).toMatchObject({ actor: andre, move: { slot: 162 }, receiverClip: { file: 17165 } });
  });

  it("plays 161 at the existing back-drop placement", async () => {
    const { pair, austin, andre, pick } = lockup(true, false);
    await pick();
    expect(pair.move).toMatchObject({ actor: austin, move: { slot: 161 }, actorClip: { file: 17162 }, receiverClip: { file: 17163 } });
    expect([austin.frame, andre.frame]).toEqual([0, 1]);
    expectPlacement(austin, andre, 0, 39, 0);
  });
});
