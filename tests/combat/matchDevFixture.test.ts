import { readFile } from "node:fs/promises";
import { beforeAll, expect, it, vi } from "vitest";
import austin from "../../data/characters/steve_austin.json";
import { arenaById, bundledArenaById, publishUserArenas } from "@/data/arenas";
import { clipDefinition } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { CombatModelResources } from "@/data/combat/hitRadii";
import { loadMatchDevResources, resolveMatchDevFixture } from "@/data/combat/matchDevFixture";
import { ringGeometry } from "@/data/combat/movement";
import { normalizeAuthoredProfile, profiles } from "@/data/combat/profiles";
import { strikeClipFiles } from "@/data/combat/strikeClips";
import { VirtualPad } from "@/game/VirtualController";
import { availableAttack } from "@/game/combat/attackSelection";
import { CombatCondition, type ConfirmedHitEvent } from "@/game/combat/condition";
import { LOCATION } from "@/game/combat/location";
import { Mat, type MatOptions } from "@/game/combat/mat";
import { Match } from "@/game/combat/Match";
import { PairedMoves } from "@/game/combat/pairedMoves";
import { CombatSpirit } from "@/game/combat/spirit";
import { StateRegistry } from "@/game/combat/stateRegistry";
import { StrikePreview } from "@/ui/combat/strikePreview";

const bytes = async (path: string) => Uint8Array.from(await readFile(new URL(`../../${path}`, import.meta.url))).buffer;
const placement = (file: number) => {
  const result = clipDefinition(file).placement;
  if (!result) throw new Error(`Missing placement for ${file}`);
  return result;
};
const austinPath = "data/characters/steve_austin.json";
let fixture: ReturnType<typeof resolveMatchDevFixture>;
let resources: Awaited<ReturnType<typeof loadMatchDevResources>>;

beforeAll(async () => {
  fixture = resolveMatchDevFixture();
  resources = await loadMatchDevResources(fixture, { bytes });
}, 30_000);

it("resolves the authored players, their shared donor, and exactly 537 distinct startup clips", () => {
  const [a, b] = fixture.participants;
  expect(fixture.seed).toBe(42n);
  expect(fixture.participants.map(row => [row.id, row.index, row.profile.rosterIndex, row.costume, row.setup])).toEqual([
    ["steve-austin", 0, 4, 1, { position: { x: -110, y: 90, z: 0 }, yaw: 90, speed: 2, movementStyle: 0 }],
    ["aki-man", 1, 1, 1, { position: { x: 110, y: 90, z: 0 }, yaw: -90, speed: 2, movementStyle: 0 }],
  ]);
  expect(a.profile.parameters.slice(10, 20)).toEqual([2, 3, 4, 2, 4, 3, 4, 2, 2, 2]);
  expect(b.profile.parameters.slice(10, 20)).toEqual([1, 3, 4, 1, 3, 1, 4, 2, 3, 3]);
  for (const [profile, pounds] of [[a.profile, 252], [b.profile, 242]] as const) {
    expect(profile).toMatchObject({ weightLb: pounds, weightFactor: 3, weightClass: 0x800 });
    expect(profile.sourceParameters[21]).toBe(7);
    expect(profile.parameters[45]).toBe(0x02a02809);
    expect(Object.isFrozen(profile.parameters)).toBe(true);
  }
  expect(a.movesetProvenance.recipient).toBe("steve-austin");
  expect(b.movesetProvenance).toEqual({
    recipient: "aki-man", donor: "steve-austin", dataset: "data/reference/no-mercy/_all-wrestlers.json", storedSlots: 157,
  });
  expect(a.moveset).toBe(combatCatalog.wrestlers.find(row => row.profile.id === "steve-austin")?.moveset);
  expect(b.moveset).toBe(a.moveset);
  expect(a.moveset.continuations.get(191)).toBe(310);
  // GS-D11 (+12 shared, +6 Austin) + PS-D15 (+64 pick-up, +2 step-over/hurdle = +66 shared) + RA-D8 (+2 roll-out).
  expect(strikeClipFiles([], combatCatalog)).toHaveLength(459);
  expect(new Set(fixture.startupClipFiles).size).toBe(537);
  expect(fixture.startupClipFiles).toHaveLength(537);
  expect(fixture.startupClipFiles).toEqual(expect.arrayContaining([11887, 11888, 11889, 12141, 12142, 12625, 13074, 13075]));
  expect(fixture.startupClipFiles.every(file => resources.clips.get(file).localChannels?.length)).toBe(true);
});

// HANDLING-STATES-SPEC HS-D4: the Match Dev Tool stages a carry's lift, loop and finish pairs on demand.
it("loads the carry lift, loop and finish clips on demand", async () => {
  const files = [13475, 13476, 13477, 13478, 13479, 13480, 13465, 13466, 13467, 13468, 13469, 13470,
    13485, 13486, 13487, 13488, 13489, 13490];
  for (const file of files) expect(fixture.startupClipFiles).not.toContain(file);
  await resources.clips.load(files);
  for (const file of files) {
    const clip = resources.clips.get(file);
    expect(clip.frames, String(file)).toHaveLength(clipDefinition(file).playedHalfFrames + 1);
    expect(clip.localChannels?.length, String(file)).toBe(clip.frames.length);
  }
});

it("prepares one frozen normalized hit-radius vector per authored model path (CHAR-D3)", () => {
  const [austinRow, akiRow] = fixture.participants;
  expect(fixture.hitRadii).toEqual({ mode: "normalized", rootScale: 0.01 });
  expect([austinRow.modelPath, akiRow.modelPath]).toEqual([
    "assets/characters/models/steve_austin.glb", "assets/characters/models/aki_man.glb",
  ]);
  expect([...resources.radii.keys()]).toEqual([austinRow.modelPath, akiRow.modelPath]);
  const [austinRadii, akiRadii] = [austinRow, akiRow].map(row => resources.radii.get(row.modelPath)!);
  for (const radii of [austinRadii, akiRadii]) {
    expect(radii).toHaveLength(19);
    expect(Object.isFrozen(radii)).toBe(true);
    expect(radii[0]).toBeCloseTo(41.6, 4);
    expect(radii[3]).toBeCloseTo(5, 4);
  }
  expect(austinRadii[4]).toBeCloseTo(17.25, 4);
  expect(akiRadii[4]).toBeCloseTo(18.75, 4);
  expect(austinRadii).not.toBe(akiRadii);
});

it("shares one byte read per model with a supplied tool-session resource set", async () => {
  const reads: string[] = [];
  const models = new CombatModelResources(async path => { reads.push(path); return bytes(path); });
  const loaded = await loadMatchDevResources({ ...fixture, startupClipFiles: fixture.startupClipFiles.slice(0, 1) }, { bytes, models });
  await Promise.all(fixture.participants.map(row => models.bytes(row.modelPath)));
  expect(reads).toEqual(fixture.participants.map(row => row.modelPath));
  expect(fixture.participants.map(row => loaded.radii.get(row.modelPath))).toEqual(
    fixture.participants.map(row => models.peek(row.modelPath)));
  models.dispose();
});

it.each([
  ["missing", () => Promise.reject(new Error("HTTP 404")), "HTTP 404"],
  ["malformed", () => Promise.resolve(new ArrayBuffer(24)), "Invalid model GLB"],
] as const)("names the path of a %s character model", async (_, read, message) => {
  const model = fixture.participants[1].modelPath;
  await expect(loadMatchDevResources({ ...fixture, startupClipFiles: fixture.startupClipFiles.slice(0, 1) }, {
    bytes: input => input === model ? read() : bytes(input),
  })).rejects.toThrow(`${model}: ${message}`);
});

it("stops a pending character model read on abort", async () => {
  const controller = new AbortController();
  const model = fixture.participants[0].modelPath;
  let requested = false;
  const loading = loadMatchDevResources({ ...fixture, startupClipFiles: [] }, {
    signal: controller.signal,
    bytes: input => {
      if (input !== model) return bytes(input);
      requested = true;
      return new Promise<ArrayBuffer>(() => {});
    },
  });
  await vi.waitFor(() => expect(requested).toBe(true));
  controller.abort(new Error("Exit during load"));
  await expect(loading).rejects.toThrow("Exit during load");
});

it("honors zero overrides and uses literal billed pounds without altering reference weights", () => {
  const authored = structuredClone(austin);
  Object.assign(authored.profile, { displayName: "  Custom Austin  ", weight: "500 lb" });
  authored.profile.attributes.attack.head = 0;
  authored.profile.attributes.defence.flying = 0;
  authored.profile.allParams[9].value = 12;
  authored.profile.allParams.reverse();
  const profile = normalizeAuthoredProfile(authored, austinPath);
  expect(profile).toMatchObject({ shortName: "AUSTIN", displayName: "  Custom Austin  ", weightLb: 500, weightClass: 0x1000 });
  expect(profile.sourceParameters[9]).toBe(12);
  expect([9, 10, 19].map(index => profile.parameters[index])).toEqual([0, 0, 0]);
  expect(profiles.find(row => row.id === "steve-austin")).toMatchObject({ weightLb: 252, weightClass: 0x800 });
  expect(profiles.some(row => row.weightLb === 120)).toBe(true);
  authored.profile.attributes.speed = 0;
  expect(() => normalizeAuthoredProfile(authored, austinPath)).toThrow(/body speed.*steve_austin/);
  authored.profile.allParams[1] = { ...authored.profile.allParams[0] };
  expect(() => normalizeAuthoredProfile(authored, austinPath)).toThrow(/duplicate profile index/);
});

it.each([undefined, " ", "{", "{}"])("names the path of a missing, empty or invalid profile (%#)", document => {
  expect(() => resolveMatchDevFixture(() => document)).toThrow(austinPath);
});

it("names the numeric clip and repository path if decoding fails", async () => {
  const file = fixture.startupClipFiles[0];
  const path = clipDefinition(file).path;
  await expect(loadMatchDevResources({ ...fixture, startupClipFiles: [file] }, {
    bytes: input => input === path ? Promise.resolve(new ArrayBuffer(0)) : bytes(input),
  })).rejects.toThrow(`Animation file ${file} (${path})`);
});

it("isolates RAW from a user with an arena of the same ID", () => {
  publishUserArenas([{ id: "raw", displayName: "Save Override", stage: "custom" }]);
  try {
    expect(arenaById("raw")?.displayName).toBe("Save Override");
    expect(resolveMatchDevFixture().arena).toBe(bundledArenaById("raw"));
    expect(fixture.stage.id).toBe("raw_is_war");
  } finally {
    publishUserArenas([]);
  }
});

function makeMatch(states: StateRegistry) {
  const match = new Match({ seed: fixture.seed, states });
  const players = fixture.participants.map(({ profile, moveset, setup }) =>
    match.addWrestler({ profile, moveset, body: setup, state: 1 }));
  return { match, players };
}

function standingStates() {
  const states = new StateRegistry();
  for (const id of [1, 48, 49]) states.define({ id, name: String(id), parent: "Match", update() {} });
  return states;
}

function withMat(refereeCount: MatOptions["refereeCount"], ropeBreak = false) {
  const states = standingStates();
  const { match, players } = makeMatch(states);
  const spirit = new CombatSpirit();
  const condition = new CombatCondition({ spirit });
  const moves = new PairedMoves({
    catalog: combatCatalog, clips: resources.clips, placement, damage() {}, receiverEnd() {},
    prepareEnd: () => null, afterUpdate() {},
  });
  const cycle = { file: 11737, loop: true, rootMotion: false };
  const entry = { ...cycle, loop: false };
  const mat = new Mat({
    states, clips: resources.clips, catalog: combatCatalog, moves, placement, spirit, condition, refereeCount,
    walls: ringGeometry.walls, ropeBreakEnabled: () => ropeBreak,
    pinPlayback: () => ({ actor: cycle, receiver: cycle, entry: { actor: entry, receiver: entry } }),
    releasePlayback: () => ({ kind: "immediate", actorState: 1, receiverState: 49 }),
    groundSetup: () => null,
  });
  return { match, players, mat, condition };
}

it("reports confirmed damage after the health changes and both rolls", () => {
  const { match, players: [actor, target] } = makeMatch(standingStates());
  const move = availableAttack(actor.moveset!, 174, combatCatalog)!;
  const observed: ConfirmedHitEvent[] = [];
  const roll = vi.spyOn(match.rng, "roll");
  const condition = new CombatCondition({ spirit: new CombatSpirit(), onDamage(event) {
    expect(roll).toHaveBeenCalledTimes(2);
    expect(condition.snapshot(target).health).toBe(255 + event.healthDelta);
    expect(condition.snapshot(target).maxHealth).toBe(255 + event.maxHealthDelta);
    observed.push(event);
  } });
  const outcome = condition.applyRecordHit(actor, target, target, move.record, move.slot, match);
  expect(observed).toEqual([expect.objectContaining({
    ...outcome, actor: 0, owner: 1, target: 1, tick: 0, slot: 174, record: move.record.id,
  })]);
  expect(observed[0].healthDelta).toBeLessThan(0);
  expect(Object.isFrozen(observed[0].jointDeltas)).toBe(true);
});

it("starts the referee ordinal after entry, reaches 30/60/90 and resets per pin", () => {
  const counts: number[] = [];
  const h = withMat((actor, receiver, _match, ordinal = 0) => {
    expect([actor.index, receiver.index]).toEqual([0, 1]);
    counts.push(ordinal);
    return ordinal >= 90 ? 3 : ordinal >= 60 ? 2 : ordinal >= 30 ? 1 : 0;
  });
  const [actor, receiver] = h.players;
  h.condition.set(receiver, { health: 0, lastDamage: 60 });
  h.match.setState(receiver, 49);
  expect(h.mat.startPin(actor, receiver, h.match)).toBeTruthy();
  expect(h.mat.pinSnapshot(receiver)).toMatchObject({ phase: "entry", holdOrdinal: 0, lastRefereeCount: null });
  for (let i = 0; i < 200 && h.mat.pinSnapshot(receiver)?.phase === "entry"; i++) h.match.update();
  expect(h.mat.pinSnapshot(receiver)).toMatchObject({ phase: "hold", holdOrdinal: 0 });
  for (let ordinal = 1; ordinal <= 90; ordinal++) {
    h.match.update();
    expect(h.mat.pinSnapshot(receiver)?.holdOrdinal).toBe(ordinal);
    expect(h.mat.pinSnapshot(receiver)?.lastRefereeCount).toBe(Math.floor(ordinal / 30));
  }
  expect(counts).toEqual(Array.from({ length: 90 }, (_, i) => i + 1));
  expect(h.mat.pinSnapshot(actor)).toMatchObject({ phase: "defeat", defeated: true, updatesAtTwo: 30 });
  h.match.release(actor.engagement!, 1, 49);
  h.mat.startPin(actor, receiver, h.match);
  expect(h.mat.pinSnapshot(receiver)?.holdOrdinal).toBe(0);
});

it("reports the mat continuation and release without counting release updates", async () => {
  const referee = vi.fn(() => 0 as const);
  const h = withMat(referee);
  const [actor, receiver] = h.players;
  const move = availableAttack(actor.moveset!, 78, combatCatalog)!;
  await resources.clips.load([move.master.actorFile, move.master.receiverFile]);
  expect(h.mat.startPin(actor, receiver, h.match, move)).toBeTruthy();
  expect(h.mat.activeMove(actor)).toMatchObject({ slot: 78, record: move.record.id, master: move.master.id, ownerId: "steve-austin" });
  h.match.update();
  expect(referee).toHaveBeenCalledTimes(1);
  expect(h.mat.requestPinRelease(actor)).toBe(true);
  expect(h.mat.pinSnapshot(actor)).toMatchObject({ phase: "release", releaseReason: "release", holdOrdinal: 1 });
  h.match.update();
  expect(h.mat.pinSnapshot(actor)).toBeNull();
  expect(h.mat.activeMove(receiver)).toBeNull();
  expect(referee).toHaveBeenCalledTimes(1);
});

it("checks a rope break before an eligible referee update", () => {
  const referee = vi.fn(() => 0 as const);
  const h = withMat(referee, true);
  const [actor, receiver] = h.players;
  h.match.setState(receiver, 49);
  h.mat.startPin(actor, receiver, h.match);
  for (let i = 0; i < 200 && h.mat.pinSnapshot(receiver)?.phase === "entry"; i++) h.match.update();
  expect(h.mat.pinSnapshot(receiver)?.phase).toBe("hold");
  const shift = ringGeometry.walls[0].a.z - receiver.body!.position.z;
  actor.body!.position.z += shift;
  receiver.body!.position.z += shift;
  h.match.update();
  expect(referee).not.toHaveBeenCalled();
  expect(h.mat.pinSnapshot(receiver)).toBeNull();
});

it("reads active strike, taunt and positional dive move identities", async () => {
  const radii = fixture.participants.map(row => resources.radii.get(row.modelPath)!);
  const preview = new StrikePreview(resources.clips, w => radii[w.index], placement, resources.clips.load);
  const match = new Match({ seed: fixture.seed, states: preview.motion.states, animation: preview.motion });
  const source = new VirtualPad();
  const [actor, target] = fixture.participants.map(({ profile, moveset, setup }, index) =>
    match.addWrestler({ profile, moveset, body: setup, state: 1, source: index === 0 ? source : undefined, regions: preview.regions }));
  preview.motion.initializeFocus(match);
  expect(preview.motion.states.get(0).name).toBe("pre-bell");
  expect(match.tick).toBe(0);
  expect(actor.body?.focus).toBe(target);
  const strikes = preview.combat.strikes;
  expect(strikes.activeMove(actor)).toBeNull();
  expect(strikes.start(actor, match, 34, 174)).toBe(true);
  expect(strikes.activeMove(actor)).toMatchObject({ slot: 174, ownerId: "steve-austin" });
  match.setState(actor, 1);
  expect(strikes.activeMove(actor)).toBeNull();
  expect(preview.taunts.startSlot(actor, match, 27, 227)).toBe(true);
  expect(preview.taunts.activeMove(actor)).toMatchObject({ slot: 227, master: expect.any(Number), owner: 0 });
  match.setState(actor, 1);
  expect(preview.taunts.activeMove(actor)).toBeNull();

  const dive = availableAttack(actor.moveset!, 271, combatCatalog)!;
  await resources.clips.load([dive.master.actorFile]);
  Object.assign(actor.body!.position, { x: 0, y: 90, z: 265 });
  actor.body!.loc.applyCode(3, actor.body!.position);
  Object.assign(target.body!.position, { x: 0, y: 0, z: 360 });
  target.body!.loc.bits = LOCATION.FLOOR;
  source.setInput("up", true);
  source.setInput("a", true);
  actor.sampleInput();
  expect(preview.turnbuckle.activeMove(actor)).toBeNull();
  expect(preview.turnbuckle.apron(actor, match)).toBe(true);
  expect(preview.turnbuckle.activeMove(actor)).toBeNull();
  await vi.waitFor(() => expect(preview.loadingMove).toBe(false));
  expect(preview.turnbuckle.apron(actor, match)).toBe(true);
  expect(preview.turnbuckle.activeMove(actor)).toMatchObject({ slot: 271, owner: 0 });
  match.setState(actor, 1);
  expect(preview.turnbuckle.activeMove(actor)).toBeNull();
});
