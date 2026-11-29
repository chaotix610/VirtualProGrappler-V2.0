/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/taunts.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { COMBAT_MODEL_ROOT_SCALE } from "../../src/data/combat/skeleton";
import { loadStrikeClips } from "../../src/data/combat/strikeClips";
import { VirtualPad } from "../../src/game/VirtualController";
import type { ClipLibrary } from "../../src/game/combat/animation";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { Match } from "../../src/game/combat/Match";
import { KNEEL_FILE, isOppositeStickSwing, isTaunting, stickTauntQuadrant } from "../../src/game/combat/taunts";
import { StrikePreview } from "../../src/ui/combat/strikePreview";

const roster = combatCatalog.wrestlers.slice(0, 2);
const bytes = async (path: string) => {
  const buffer = await readFile(new URL(`../../${path}`, import.meta.url));
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
};

let clips: ClipLibrary;
let radii: readonly number[];
beforeAll(async () => {
  [clips, radii] = await Promise.all([
    loadStrikeClips(roster.map(w => w.moveset), combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: COMBAT_MODEL_ROOT_SCALE }, bytes),
  ]);
});

function createArena(positions: readonly [{ x: number; z: number }, { x: number; z: number }] = [{ x: -60, z: 0 }, { x: 60, z: 0 }]) {
  const preview = new StrikePreview(clips, () => radii, () => ({ translation: { x: 0, y: 0, z: 60 }, yaw: 180 }));
  const pads = [new VirtualPad(), new VirtualPad()];
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const players = pads.map((source, index) => match.addWrestler({
    source,
    ...roster[index],
    state: 1,
    regions: preview.regions,
    body: {
      position: { x: positions[index].x, y: 90, z: positions[index].z },
      yaw: index === 0 ? 90 : -90,
      speed: (roster[index].profile.parameters[0] ?? 2) as 1 | 2 | 3,
      movementStyle: 0,
    },
  }));
  preview.motion.initializeFocus(match);
  return { preview, pads, match, players };
}

describe("Milestone 6 taunts (states 27 and 28), kneel 12168 and mock taunts", () => {
  it("computes stick quadrants and the exact 135-degree opposite-stick boundary", () => {
    expect(stickTauntQuadrant(0, 80)).toBe(0);
    expect(stickTauntQuadrant(80, 0)).toBe(1);
    expect(stickTauntQuadrant(0, -80)).toBe(2);
    expect(stickTauntQuadrant(-80, 0)).toBe(3);

    expect(isOppositeStickSwing({ x: 0, y: 80 }, { x: 0, y: -80 })).toBe(true);
    expect(isOppositeStickSwing({ x: 0, y: 80 }, { x: -60, y: -60 })).toBe(true); // Exact 135 deg
    expect(isOppositeStickSwing({ x: 0, y: 80 }, { x: -61, y: -60 })).toBe(false); // < 135 deg
    expect(isOppositeStickSwing({ x: 0, y: 80 }, { x: 80, y: 0 })).toBe(false); // 90 deg
  });

  it("plays standing taunts 227/228/229 and applies Spirit only on completion, or kneels on stick down (12168)", () => {
    for (const [input, slot] of [["stickUp", 227], ["stickLeft", 228], ["stickRight", 229]] as const) {
      const { preview, pads, match, players } = createArena();
      const move = availableAttack(players[0].moveset!, slot, combatCatalog)!;
      pads[0].setInput(input, true);
      match.update();
      pads[0].setInput(input, false);

      expect(players[0].state).toBe(27);
      expect(isTaunting(players[0])).toBe(true);
      expect(preview.taunts.instance(players[0])?.slot).toBe(slot);
      expect(players[0].body!.animation!.clip.file).toBe(move.master.actorFile);
      // Spirit does not change on entry.
      expect(preview.spirit.snapshot(players[0]).spirit).toBe(50);

      let safety = 0;
      while (players[0].state === 27 && safety++ < 250) match.update();
      expect(players[0].state).toBe(48);
      expect(preview.spirit.snapshot(players[0]).spirit).toBe(Math.min(100, Math.max(0, 50 + move.record.ownSpiritGain)));
      expect(preview.spirit.snapshot(players[1]).spirit).toBe(Math.min(100, Math.max(0, 50 + move.record.theirSpiritChange)));
      expect(preview.condition.snapshot(players[0]).previousRecord).toBe(move.record.id);
      match.update();
      expect(players[0].state).toBe(1);
    }

    // Stick down -> kneel 12168 for 10 updates -> 48 -> 1, no slot or Spirit change.
    const { preview, pads, match, players } = createArena();
    pads[0].setInput("stickDown", true);
    match.update();
    pads[0].setInput("stickDown", false);
    expect(players[0].state).toBe(27);
    expect(preview.taunts.instance(players[0])).toMatchObject({ slot: null, file: KNEEL_FILE, record: null });
    expect(players[0].frame).toBe(1);
    for (let i = 0; i < 9; i++) match.update();
    expect(players[0].state).toBe(48);
    expect(preview.spirit.snapshot(players[0]).spirit).toBe(50);
    expect(preview.condition.snapshot(players[0]).previousRecord).toBeNull();
  });

  it("activates Special! on entry for slot 230 and corner taunt 232 when Full, and triggers 231 from 78/79", () => {
    const { preview, pads, match, players } = createArena();
    preview.spirit.set(players[0], { mode: "full" });
    const specialTaunt = availableAttack(players[0].moveset!, 230, combatCatalog)!;

    pads[0].setInput("stickDown", true); // Any stick direction selects 230 when Full!
    match.update();
    pads[0].setInput("stickDown", false);
    expect(players[0].state).toBe(27);
    expect(preview.taunts.instance(players[0])?.slot).toBe(230);
    expect(players[0].body!.animation!.clip.file).toBe(specialTaunt.master.actorFile);
    expect(preview.spirit.snapshot(players[0])).toMatchObject({ mode: "special", special: true });

    // Corner taunt 232: inside corner radius 73.5 of NE corner (230, 230) with D-pad up+right + stick.
    const cornerArena = createArena([{ x: 195, z: 195 }, { x: 0, z: 0 }]);
    cornerArena.preview.spirit.set(cornerArena.players[0], { mode: "full" });
    const cornerMove = availableAttack(cornerArena.players[0].moveset!, 232, combatCatalog)!;
    cornerArena.pads[0].setInput("up", true);
    cornerArena.pads[0].setInput("right", true);
    cornerArena.pads[0].setInput("stickUp", true);
    cornerArena.match.update();
    cornerArena.pads[0].clear();
    expect(cornerArena.players[0].state).toBe(28);
    expect(isTaunting(cornerArena.players[0])).toBe(true);
    expect(cornerArena.players[0].body!.animation!.clip.file).toBe(cornerMove.master.actorFile);
    expect(cornerArena.preview.spirit.snapshot(cornerArena.players[0]).special).toBe(true);
    let safety = 0;
    while (cornerArena.players[0].state === 28 && safety++ < 250) cornerArena.match.update();
    expect(cornerArena.players[0].state).toBe(48);

    // Getting-up taunt 231 from state 78 -> state 27 step 2.
    const getUpArena = createArena();
    const duckingMove = availableAttack(getUpArena.players[0].moveset!, 231, combatCatalog)!;
    getUpArena.players[0].strikeReaction = {
      attacker: getUpArena.players[1],
      flags: 1,
      resultFlags: 0,
      record: duckingMove.record,
      size: "heavy",
      file: 12603,
      damagePending: false,
      quickRecoveryRolled: true,
      freshCut: false,
    };
    getUpArena.match.setState(getUpArena.players[0], 78);
    getUpArena.pads[0].setInput("stickLeft", true);
    getUpArena.match.update();
    expect(getUpArena.players[0].state).toBe(27);
    expect(getUpArena.players[0].step).toBe(2);
    expect(getUpArena.players[0].body!.animation!.clip.file).toBe(duckingMove.master.actorFile);
  });

  it("switches to the focused opponent's taunt on a >=135-degree stick swing within 7 updates", () => {
    const { preview, pads, match, players } = createArena();
    vi.spyOn(match.rng, "draw").mockReturnValue(3); // 3 % 4 -> MOCK_TAUNT_SLOTS[3] = 231
    const opponentDucking = availableAttack(players[1].moveset!, 231, combatCatalog)!;

    pads[0].setInput("stickUp", true);
    match.update(); // frame becomes 1
    pads[0].setInput("stickUp", false);
    for (let i = 0; i < 5; i++) match.update(); // frames 2..6 (6th update; next update has w.frame === 6 < 7)
    expect(players[0].frame).toBe(6);

    pads[0].setInput("stickDown", true);
    match.update();
    pads[0].setInput("stickDown", false);
    expect(preview.taunts.instance(players[0])).toMatchObject({
      owner: players[1], slot: 231, mocked: true, file: opponentDucking.master.actorFile,
    });
    expect(players[0].frame).toBe(1);

    // If focused opponent is in Special!, mock taunt plays opponent's 230 instead.
    const specialMock = createArena();
    specialMock.preview.spirit.set(specialMock.players[1], { mode: "special" });
    const opponentSpecial = availableAttack(specialMock.players[1].moveset!, 230, combatCatalog)!;
    specialMock.pads[0].setInput("stickLeft", true);
    specialMock.match.update();
    specialMock.pads[0].setInput("stickLeft", false);
    specialMock.pads[0].setInput("stickRight", true);
    specialMock.match.update();
    expect(specialMock.preview.taunts.instance(specialMock.players[0])).toMatchObject({
      owner: specialMock.players[1], slot: 230, mocked: true, file: opponentSpecial.master.actorFile,
    });

    // Swinging at or after frame 7 does not mock.
    const lateSwing = createArena();
    const ownTaunt = availableAttack(lateSwing.players[0].moveset!, 227, combatCatalog)!;
    lateSwing.pads[0].setInput("stickUp", true);
    lateSwing.match.update();
    lateSwing.pads[0].setInput("stickUp", false);
    for (let i = 0; i < 6; i++) lateSwing.match.update(); // w.frame === 7
    expect(lateSwing.players[0].frame).toBe(7);
    lateSwing.pads[0].setInput("stickDown", true);
    lateSwing.match.update();
    expect(lateSwing.preview.taunts.instance(lateSwing.players[0])).toMatchObject({
      owner: lateSwing.players[0], slot: 227, mocked: false, file: ownTaunt.master.actorFile,
    });
  });

  it("deducts 10 Spirit and cancels completion rewards when a strike interrupts state 27", () => {
    const { preview, pads, match, players } = createArena([{ x: 0, z: 0 }, { x: 0, z: 66 }]);
    // Make player 0 face +Z (yaw 0) and player 1 face -Z (yaw 180) within weak-strike range.
    players[0].body!.yaw = 0;
    players[1].body!.yaw = 180;
    pads[1].setInput("stickUp", true);
    match.update();
    pads[1].setInput("stickUp", false);
    expect(players[1].state).toBe(27);
    expect(preview.spirit.snapshot(players[1]).spirit).toBe(50);

    // Player 0 taps B to strike taunting Player 1.
    pads[0].setInput("b", true);
    pads[0].setInput("b", false);
    let hitObserved = false;
    let spiritAtConnect = -1;
    for (let i = 0; i < 30; i++) {
      match.update();
      if ([45, 53].includes(players[1].state)) {
        hitObserved = true;
        spiritAtConnect = preview.spirit.snapshot(players[1]).spirit;
        break;
      }
    }
    expect(hitObserved).toBe(true);
    expect(preview.taunts.instance(players[1])).toBeNull();
    // On connect (or after reaction step 0 if player 1 ran second), Spirit includes the -10 taunt penalty
    // and never receives the cancelled taunt's ownSpiritGain.
    expect(spiritAtConnect).toBeLessThanOrEqual(40);
    expect(preview.condition.snapshot(players[1]).previousRecord).toBeNull();
  });
});

