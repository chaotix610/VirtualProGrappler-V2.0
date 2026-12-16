import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { ringGeometry } from "../../src/data/combat/movement";
import { loadStrikeClips, type StrikeClipLibrary } from "../../src/data/combat/strikeClips";
import { grabContacts } from "../../src/game/combat/frontLockup";
import { angleDifference } from "../../src/game/combat/geometry";
import { BUTTON } from "../../src/game/combat/input/buttons";
import { EMPTY_PAD, InputHistory } from "../../src/game/combat/input/inputWords";
import { LOCATION } from "../../src/game/combat/location";
import { Match } from "../../src/game/combat/Match";
import { HIT } from "../../src/game/combat/reactionRules";
import { dazedButton, dazedCounterChance } from "../../src/game/combat/reversalRules";
import { SeededRng } from "../../src/game/combat/rng";
import { strikeCandidates } from "../../src/game/combat/strikeGeometry";
import { inTransition } from "../../src/game/combat/transitions";
import { STATE } from "../../src/game/combat/types";
import { VirtualPad } from "../../src/game/VirtualController";
import { StrikePreview } from "../../src/ui/combat/strikePreview";

const roster = combatCatalog.wrestlers.slice(0, 2);
let clips: StrikeClipLibrary, radii: readonly number[];
beforeAll(async () => {
  const bytes = async (path: string) => {
    const buffer = await readFile(new URL(`../../${path}`, import.meta.url));
    return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  };
  [clips, radii] = await Promise.all([
    loadStrikeClips(roster.map(row => row.moveset), combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: 0.01 }, bytes),
  ]);
});

function setup(separation = 74, targetYaw = 180) {
  const preview = new StrikePreview(clips, () => radii, file => {
    const placement = combatCatalog.clip(file).placement;
    if (!placement) throw new Error(`No catalog placement for ${file}`);
    return placement;
  }, clips.load);
  const match = new Match({ seed: 7n, states: preview.motion.states, animation: preview.motion });
  const attackerPad = new VirtualPad(), targetPad = new VirtualPad();
  const [attacker, target] = [attackerPad, targetPad].map((source, index) => match.addWrestler({
    ...roster[index], source, state: STATE.STANDING, regions: preview.regions,
    body: { position: { x: 0, y: 90, z: index ? 0 : -separation }, yaw: index ? targetYaw : 0, speed: 2, movementStyle: 0 },
  }));
  preview.motion.initializeFocus(match);
  return { match, preview, attacker, target, attackerPad, targetPad };
}

function prepareGrab(state: 50 | 51 = 50, strong = false) {
  const h = setup();
  h.preview.timers.startStun(h.target, { type: 4 });
  h.match.setState(h.target, state);
  h.attackerPad.setInput("a", true);
  if (!strong) h.attackerPad.setInput("a", false);
  for (let i = 0; i < 40 && h.attacker.frame !== (strong ? 19 : 12); i++) h.match.update();
  expect(h.attacker.frame).toBe(strong ? 19 : 12);
  return h;
}

function prepareStrike(behind: boolean) {
  const h = setup(83, behind ? 0 : 180);
  const { preview, attacker, target, match } = h;
  const record = combatCatalog.records.get(1535)!;
  match.reactToStrike(target, {
    attacker, slot: 172, flags: HIT.WEAK, resultFlags: 0, size: "stagger",
    file: behind ? 12543 : 12544, damagePending: false, freshCut: false, quickRecoveryRolled: false, record,
  });
  target.strikeHitCount = 1;
  preview.timers.startStun(target, { type: 4 });
  const strikes = preview.combat.strikes;
  expect(strikes.start(attacker, match, STATE.WEAK_STRIKE, 174)).toBe(true);
  const strike = strikes.instance(attacker);
  const firstContactFrame = strike.timing.windowBegin;
  for (let i = 1; i < firstContactFrame; i++) match.update();
  expect(strike.connected).toBe(false);
  return { ...h, strike };
}

describe("dazed counter input", () => {
  it("uses the approved per-state chances", () => {
    expect(([50, 51, 53] as const).map(dazedCounterChance)).toEqual([700, 600, 500]);
  });

  it.each([BUTTON.R, BUTTON.L, BUTTON.A])("accepts button %i only while held at age 0–2", button => {
    const history = new InputHistory();
    const held = { ...EMPTY_PAD, down: button };
    for (let age = 0; age <= 3; age++) {
      const pad = history.sample(held);
      expect(pad.pressAge(button)).toBe(age);
      expect(dazedButton(pad, button)).toBe(age < 3);
    }
    history.sample(EMPTY_PAD);
    history.sample(held);
    const released = history.sample(EMPTY_PAD);
    expect(released.pressAge(button)).toBe(1);
    expect(dazedButton(released, button)).toBe(false);
    const bOnly = history.sample({ ...EMPTY_PAD, down: BUTTON.B });
    expect(dazedButton(bOnly, button)).toBe(false);
  });
});

describe("dazed grab counters", () => {
  it.each([
    { both: false, success: true },
    { both: true, success: true },
    { both: true, success: false },
  ])("rolls once for L with A held = $both and a successful roll = $success", ({ both, success }) => {
    const { match, preview, attacker, target, targetPad } = prepareGrab();
    const roll = vi.spyOn(match.rng, "roll").mockReturnValue(success);
    targetPad.setInput("l", true);
    if (both) targetPad.setInput("a", true);
    target.sampleInput();
    attacker.rerun = true;
    match.update();
    expect(roll.mock.calls).toEqual([[700]]);
    if (success) {
      expect([target.state, attacker.state]).toEqual([108, 109]);
      expect([target.body!.animation!.clip.file, attacker.body!.animation!.clip.file]).toEqual([11858, 11859]);
      expect(target.engagement?.actor).toBe(target);
      expect(preview.timers.snapshot(target).stun).toBe(0);
    } else {
      expect([attacker.state, target.state]).toEqual([81, 82]);
      expect(attacker.engagement?.actor).toBe(attacker);
      expect(preview.timers.snapshot(target).stun).toBeGreaterThan(0);
    }
    expect(preview.handoffReason).toBeNull();
  });

  it("swaps a strong incoming grab into the target's weak A lock-up with the target's Special! bit", () => {
    const { match, preview, attacker, target, targetPad } = prepareGrab(51, true);
    const roll = vi.spyOn(match.rng, "roll").mockReturnValue(true);
    preview.spirit.set(target, { mode: "special" });
    targetPad.setInput("a", true);
    target.sampleInput();
    match.update();
    expect(roll.mock.calls).toEqual([[600]]);
    expect([target.state, attacker.state]).toEqual([81, 82]);
    expect(target.engagement?.actor).toBe(target);
    expect(target.engagement?.hold).toMatchObject({
      swapped: true, strong: false, back: false, specialAtGrab: true, specialRequested: false, whipMode: false,
    });
    expect(preview.timers.snapshot(target).stun).toBe(0);
  });

  it("tries A if the L plan cannot start", () => {
    const { match, preview, attacker, target, targetPad } = prepareGrab(51);
    const get = clips.get.bind(clips);
    const lookup = vi.spyOn(clips, "get").mockImplementation(file => {
      if (file === 11858) throw new Error("Missing grab counter fixture");
      return get(file);
    });
    try {
      const roll = vi.spyOn(match.rng, "roll").mockReturnValue(true);
      targetPad.setInput("l", true);
      targetPad.setInput("a", true);
      target.sampleInput();
      match.update();
      expect(roll.mock.calls).toEqual([[600]]);
      expect([target.state, attacker.state]).toEqual([81, 82]);
      expect(preview.handoffReason).toBeNull();
    } finally {
      lookup.mockRestore();
    }
  });

  it.each(["R only", "released L", "companion"] as const)("leaves %s to ordinary lock-up without a draw", input => {
    const { match, preview, attacker, target, targetPad } = prepareGrab();
    const roll = vi.spyOn(match.rng, "roll");
    const response = vi.spyOn(preview.reversals, "grabResponse");
    if (input === "companion") vi.spyOn(preview.spirit, "isCompanion").mockImplementation(w => w === target);
    const button = input === "R only" ? "r" : "l";
    targetPad.setInput(button, true);
    if (input === "released L") targetPad.setInput(button, false);
    target.sampleInput();
    const rng = match.rng.stateHex;
    match.update();
    expect(response).toHaveBeenCalledTimes(input === "companion" ? 1 : 0);
    expect(roll).not.toHaveBeenCalled();
    expect(match.rng.stateHex).toBe(rng);
    expect([attacker.state, target.state]).toEqual([81, 82]);
    expect(attacker.engagement?.actor).toBe(attacker);
  });
});

describe("dazed strike counters", () => {
  it("dodges a rear strike without hit effects and consumes the attacker's contact", () => {
    const { match, preview, attacker, target, targetPad, strike } = prepareStrike(true);
    const roll = vi.spyOn(match.rng, "roll").mockReturnValue(true);
    const health = preview.condition.snapshot(target).health, spirit = preview.spirit.snapshot(target).spirit;
    targetPad.setInput("r", true);
    target.sampleInput();
    for (let i = 0; i < 3 && !strike.connected; i++) match.update();
    const body = target.body!;
    expect(roll.mock.calls).toEqual([[500]]);
    expect([target.state, body.animation!.clip.file]).toEqual([104, 11887]);
    expect(preview.timers.snapshot(target).stun).toBe(0);
    expect(target.strikeReaction).toBeNull();
    expect(preview.reversals.pending(target)).toBeNull();
    expect(inTransition(target)).toBe(true);
    expect(strikeCandidates(attacker, match.wrestlers, target)).toEqual([]);
    expect(grabContacts(attacker, match.wrestlers, ringGeometry)).toEqual([]);
    expect(strike.connected).toBe(true);
    targetPad.setInput("r", false);
    for (let i = 0; i < 3; i++) match.update();
    expect(roll).toHaveBeenCalledTimes(1);
    expect(preview.strikeEffects).toBe(0);
    expect(preview.condition.snapshot(target).health).toBe(health);
    expect(preview.spirit.snapshot(target).spirit).toBe(spirit);
    expect(target.strikeHitCount).toBe(1);
  });

  it.each(["front", "released R", "B only", "failed roll"] as const)("uses the ordinary reaction for %s", input => {
    const { match, preview, target, targetPad, strike } = prepareStrike(input !== "front");
    const roll = vi.spyOn(match.rng, "roll");
    const reaction = vi.spyOn(preview.combat.reactions, "receive");
    if (input === "failed roll") roll.mockImplementationOnce(() => false);
    targetPad.setInput(input === "B only" ? "b" : "r", true);
    if (input === "released R") targetPad.setInput("r", false);
    target.sampleInput();
    const baseline = new SeededRng(match.rng.seed);
    expect(match.rng.stateHex).toBe(baseline.stateHex);
    // The ordinary reaction owns its own draw even when the dazed check does not roll.
    baseline.draw();
    for (let i = 0; i < 3 && !strike.connected; i++) match.update();
    expect(strike.connected).toBe(true);
    expect(roll.mock.calls.filter(([chance]) => chance > 0)).toEqual(input === "failed roll" ? [[500]] : []);
    expect(reaction).toHaveBeenCalledTimes(1);
    expect(reaction.mock.calls[0][4]).toBe(input !== "front");
    expect(match.rng.stateHex).toBe(baseline.stateHex);
    expect(target.state).toBe(STATE.STRIKE_REACTION);
    expect(target.strikeHitCount).toBe(2);
    match.update();
    expect(preview.strikeEffects).toBe(1);
  });

  it.each([
    ["apron", LOCATION.APRON], ["turnbuckle", LOCATION.TURNBUCKLE], ["off the ring/floor at the steps", 0],
  ] as const)("does not roll away on %s", (_label, location) => {
    const { match, preview, attacker, target, targetPad } = prepareStrike(true);
    const roll = vi.spyOn(match.rng, "roll");
    target.body!.loc.bits = location;
    // Steps are collision geometry, with no playable surface ID.
    if (location === 0) Object.assign(target.body!.position, { x: 300, y: 45, z: 300 });
    targetPad.setInput("r", true);
    target.sampleInput();
    const rng = match.rng.stateHex;
    expect(preview.reversals.dazedStrike(attacker, target, true, match)).toBe(false);
    expect(roll).not.toHaveBeenCalled();
    expect(match.rng.stateHex).toBe(rng);
  });

  it.each([50, 51] as const)("allows a linked rear strike's target in state %i to dodge on the floor", state => {
    const { match, preview, attacker, target, targetPad } = setup(155, 0);
    const strikes = preview.combat.strikes;
    for (const [index, w] of [attacker, target].entries()) {
      w.body!.loc.applyCode(2, w.body!.position);
      w.body!.position.x = -430;
      w.body!.position.z = index ? 0 : -83;
    }
    preview.timers.startStun(target, { type: 4 });
    const pair = preview.grapples.prepareLockup(attacker, target, {
      strong: false, back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
      specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
    }, match)!();
    strikes.prepareLinked(attacker, attacker, target, pair, match, 35, 174, state)();
    const roll = vi.spyOn(match.rng, "roll").mockReturnValue(true);
    const strike = strikes.instance(attacker);
    for (let i = 0; i < 40 && attacker.frame < strike.timing.windowBegin - 1; i++) match.update();
    expect(strikeCandidates(attacker, match.wrestlers)).not.toContain(target);
    expect(strikeCandidates(attacker, match.wrestlers, target)).toContain(target);
    targetPad.setInput("l", true);
    target.sampleInput();
    for (let i = 0; i < 3 && !strike.connected; i++) match.update();
    expect(roll.mock.calls).toEqual([[dazedCounterChance(state)]]);
    expect([target.state, target.body!.loc.bits]).toEqual([104, LOCATION.FLOOR]);
  });
});

describe("state 104 roll-away playback", () => {
  it.each([[0, 186, 1], [130, 210.4, 2]])("plays 28 updates from (0, %i), applies walls and finishes 104 → 48 → 1", (startZ, endZ, tolerance) => {
    const { match, preview, attacker, target, targetPad } = setup(150, 0);
    const body = target.body!;
    body.position.z = startZ;
    match.setState(target, STATE.DAZED);
    preview.timers.startStun(target, { type: 4 });
    targetPad.setInput("a", true);
    target.sampleInput();
    vi.spyOn(match.rng, "roll").mockReturnValue(true);
    expect(preview.reversals.dazedStrike(attacker, target, true, match)).toBe(true);
    expect([target.state, target.frame, body.yaw, body.position.x, body.position.z]).toEqual([104, 0, 0, 0, startZ]);
    expect(preview.timers.snapshot(target).stun).toBe(0);
    targetPad.setInput("a", false);
    const rollPlayer = body.animation!;
    for (let i = 1; i <= 28; i++) {
      target.rerun = i < 28;
      match.update();
      expect(rollPlayer.frame).toBe(i);
      expect(target.state).toBe(i < 28 ? STATE.ROLL_AWAY : STATE.BACK_TO_STANCE);
      expect(Math.max(...body.joints.map(joint => joint.z))).toBeLessThanOrEqual(230.000001);
    }
    expect(Math.abs(body.position.x - 116)).toBeLessThanOrEqual(tolerance);
    expect(Math.abs(body.position.z - endZ)).toBeLessThanOrEqual(tolerance);
    expect(angleDifference(body.yaw, -149.765625)).toBeCloseTo(0, 6);
    expect([target.lastEndCode, body.animation!.clip.file]).toEqual([2, 12519]);
    match.update();
    expect(target.state).toBe(STATE.STANDING);
  });
});
