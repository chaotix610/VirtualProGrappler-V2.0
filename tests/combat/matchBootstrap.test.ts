import { readdir, readFile } from "node:fs/promises";
import { beforeAll, expect, it, vi } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { strikeClipFiles } from "@/data/combat/strikeClips";
import { availableAttack } from "@/game/combat/attackSelection";
import { createCpuRng } from "@/game/combat/cpu/policy";
import { UNCONNECTED_PAD } from "@/game/combat/input/inputWords";
import {
  buildHostCapabilityCertificate, createMatch, createSinglesMatch, prepareMatch,
  type PreparedMatch, type SinglesParticipants,
} from "@/ui/combat/matchBootstrap";
import { developmentRefereeCount } from "@/ui/combat/matchDevSession";
import { participantLabel, readGameplay } from "@/ui/combat/matchDevSnapshots";
import { StrikePreview } from "@/ui/combat/strikePreview";
import { bytes, loadFixture } from "./matchDevHarness";
import { CombatModelResources } from "@/data/combat/hitRadii";
import { singlesRosterRecord } from "@/data/combat/singlesRoster";
import { VirtualPad } from "@/game/VirtualController";

const austinModel = "assets/characters/models/steve_austin.glb";
const akiModel = "assets/characters/models/aki_man.glb";

let loaded: Awaited<ReturnType<typeof loadFixture>>;
beforeAll(async () => { loaded = await loadFixture(); }, 30_000);

it.each([false, true])("builds two actual-pair CPU writers with isolated streams in directed singles (mirror=%s)", mirror => {
  const { fixture, prepared } = loaded;
  const [first, second] = fixture.participants;
  const participants: SinglesParticipants = [first, mirror ? { ...first, setup: second.setup } : second];
  const run = createSinglesMatch(prepared, participants, [
    { kind: "cpu", difficulty: "easy" }, { kind: "cpu", difficulty: "hard" },
  ], 99n, {
    router: { sourceFor: () => UNCONNECTED_PAD, prepareUpdate: () => [] },
    director: { rules: { pinfall: false }, generation: 3 },
  });
  expect(run.match.wrestlers.map(w => [w.profile?.id, w.control.kind, w.body?.focus?.index]))
    .toEqual([[first.profile.id, "cpu", 1], [participants[1].profile.id, "cpu", 0]]);
  expect(run.match.wrestlers[0].body).not.toBe(run.match.wrestlers[1].body);
  expect(run.models.radii(0) === run.models.radii(1)).toBe(mirror);
  const [left, right] = run.cpuWriters;
  expect(left!.controller.difficulty).toBe("easy");
  expect(right!.controller.difficulty).toBe("hard");
  expect(left!.controller.rng.stateHex).toBe(createCpuRng(99n, 0).stateHex);
  expect(right!.controller.rng.stateHex).toBe(createCpuRng(99n, 1).stateHex);
  expect(new Set([left!.controller.rng.stream, right!.controller.rng.stream, run.match.rng.stream]).size).toBe(3);
  const otherRng = right!.controller.rng.stateHex;
  const combatRng = run.match.rng.stateHex;
  left!.controller.rng.nextUint32();
  expect(right!.controller.rng.stateHex).toBe(otherRng);
  expect(run.match.rng.stateHex).toBe(combatRng);
  for (const index of [0, 1] as const) {
    const expected = buildHostCapabilityCertificate(participants[index], [participants[1 - index]], {
      clips: prepared.clips, directed: true, pinSupported: false, submissionCrawlSupported: true, runningGrappleSupported: true,
    });
    const actual = run.cpuWriters[index]!.certificate;
    expect(actual).toEqual(expected);
  }
});

it("uses the same 104 leaves and clip selection as the preview with separate mutable matches", () => {
  const { fixture, prepared } = loaded;
  const rows = fixture.participants.map(row => ({ ...row, source: UNCONNECTED_PAD }));
  const first = createMatch(prepared, rows, 42n);
  const second = createMatch(prepared, rows, 42n);
  expect(readGameplay(first)).toEqual(readGameplay(second));
  expect(first.runtime).not.toBe(second.runtime);
  expect(first.match.wrestlers[0].body!.pose).not.toBe(second.match.wrestlers[0].body!.pose);
  expect(first.match.wrestlers.map(w => w.body?.focus?.index)).toEqual([1, 0]);
  expect(first.match.wrestlers.map(w => w.body?.position)).toEqual([{ x: -110, y: 90, z: 0 }, { x: 110, y: 90, z: 0 }]);
  first.match.update();
  expect(second.match.tick).toBe(0);

  const sandbox = new StrikePreview(prepared.clips, w => first.models.radii(w.index), prepared.placement, prepared.clips.load);
  const registered = (run: StrikePreview) => [...Array.from({ length: 211 }, (_, id) => id), ...Array.from({ length: 8 }, (_, offset) => 1000 + offset)].map(id => {
    try { return run.motion.states.get(id).name; }
    catch { return ""; }
  });
  expect(registered(first.runtime)).toEqual(registered(sandbox));
  // GROUND-STRIKES-SPEC (97, 98) + PICKUP-AND-STEPOVER-SPEC (56, 57, 158, 159) joined the 92 registered leaves. CT-D2/D4 add four more.
  // MISSING-1V1-PART1-SPEC M1-D5/M1-D9 add apron strike 31 and second-rope dive 116.
  expect(registered(sandbox).filter(Boolean)).toHaveLength(104);
  expect(sandbox.sandboxRefereeCount).toBeNull();
  const referenceRows = combatCatalog.wrestlers.slice(0, 4);
  const four = createMatch(prepared, referenceRows.map((row, index) => ({
    ...row, source: UNCONNECTED_PAD, modelPath: rows[index % 2].modelPath, setup: { ...rows[index % 2].setup,
      position: { x: index % 2 ? 110 : -110, y: 90, z: index < 2 ? 110 : -110 }, yaw: 0 },
  })), 42n);
  expect(four.match.wrestlers.map(w => w.profile)).toEqual(referenceRows.map(row => row.profile));
  expect(fixture.startupClipFiles).toEqual(strikeClipFiles(rows.map(row => row.moveset), combatCatalog));
  // GS-D11 (+12 shared, +6 Austin) + PS-D15 (+64 pick-up, +2 step-over/hurdle = +66 shared) + RA-D8 (+2 roll-out).
  expect(fixture.startupClipFiles).toHaveLength(537);
  expect(strikeClipFiles(referenceRows.map(row => row.moveset), combatCatalog)).toHaveLength(631);
  expect(first.director).toBeNull();
  expect(four.director).toBeNull();
});

// HANDLING-STATES-SPEC §6: the host runtime (Match Dev Tool and Production Singles) loads and plays a carry.
it("stages Big Boss Man's carry on demand and plays it to 48/49 with one paired effect", async () => {
  const { fixture, prepared } = loaded;
  const boss = singlesRosterRecord("big-boss-man");
  const pads = [new VirtualPad(), new VirtualPad()];
  const rows = fixture.participants.map((row, index) => ({
    ...row, ...(index === 0 ? { profile: boss.profile, moveset: boss.moveset } : {}), source: pads[index],
    setup: { ...row.setup, position: { x: 0, y: 90, z: index * 74 }, yaw: index * 180 },
  }));
  const run = createMatch(prepared, rows, 42n);
  const [actor, receiver] = run.match.wrestlers;
  vi.spyOn(run.match.rng, "draw").mockReturnValue(999);
  const strong = { strong: true, back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
    specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false };
  run.runtime.grapples.prepareLockup(actor, receiver, strong, run.match)!();
  for (let i = 0; i < 6; i++) run.match.update();
  pads[0].setInput("up", true);
  pads[0].setInput("a", true);
  pads[0].setInput("a", false);
  run.match.update();
  pads[0].setInput("up", false);
  expect(run.runtime.loadingMove).toBe(true);
  for (let i = 0; i < 500 && run.runtime.loadingMove; i++) await new Promise(resolve => setTimeout(resolve, 2));
  expect(run.runtime.loadingMove).toBe(false);
  const seen = new Set<string>();
  for (let i = 0; i < 400 && actor.state !== 48; i++) {
    run.match.update();
    seen.add(`${actor.state}/${receiver.state}`);
  }
  expect([...seen]).toEqual(["85/86", "89/90", "48/49"]);
  expect(run.runtime.pairedEffects).toBe(1);
  expect(run.runtime.namedGap()).toBeNull();
});

it("wires opt-in MatchDirector with pre-bell holds, directed 74/75 release, and MATREC-D7 no-gap submission crawl", async () => {
  const { fixture, prepared } = loaded;
  const rows = fixture.participants.map(row => ({ ...row, source: UNCONNECTED_PAD }));

  const immediate = createMatch(prepared, rows, 42n, undefined, { director: { start: { preBellUpdates: 0, winnerTaunt: false }, generation: 1 } });
  expect(immediate.director).not.toBeNull();
  expect(immediate.director!.phase).toBe("active");
  expect(immediate.match.wrestlers.map(w => w.state)).toEqual([1, 1]);
  immediate.match.update();
  const immPub = immediate.director!.commit();
  expect(immPub.snapshot.elapsedActiveTicks).toBe(1);
  expect(immPub.cues).toEqual([expect.objectContaining({ kind: "bell", generation: 1, tick: 0 })]);

  const delayed = createMatch(prepared, rows, 42n, undefined, { director: { start: { preBellUpdates: 30, winnerTaunt: false }, generation: 2 } });
  expect(delayed.director!.phase).toBe("pre_bell");
  expect(delayed.match.wrestlers.map(w => w.state)).toEqual([0, 0]);
  for (let i = 0; i < 30; i++) {
    expect(delayed.director!.willRingBell()).toBe(false);
    delayed.match.update();
    const pub = delayed.director!.commit();
    expect(pub.snapshot.phase).toBe("pre_bell");
    expect(pub.snapshot.elapsedActiveTicks).toBe(0);
    expect(pub.cues).toEqual([]);
  }
  expect(delayed.director!.willRingBell()).toBe(true);
  delayed.match.update();
  const bellPub = delayed.director!.commit();
  expect(bellPub.snapshot.phase).toBe("active");
  expect(bellPub.snapshot.elapsedActiveTicks).toBe(1);
  expect(bellPub.cues).toEqual([expect.objectContaining({ kind: "bell", generation: 2, tick: 30 })]);
  expect(delayed.match.wrestlers.map(w => w.state)).toEqual([1, 1]);

  // Directed rules-disabled pin-type hold (74/75) releases cleanly via directedMatReleasePlayback -> 48/49.
  const noPin = createMatch(prepared, rows, 42n, undefined, { director: { rules: { pinfall: false }, generation: 3 } });
  const [actor, receiver] = noPin.match.wrestlers;
  const contSlot = actor.moveset!.continuations.get(191)!;
  const pinCont = availableAttack(actor.moveset!, contSlot, combatCatalog)!;
  await prepared.clips.load([pinCont.master.actorFile, pinCont.master.receiverFile]);
  expect(noPin.runtime.mat.startPinHold(actor, pinCont, actor, receiver, noPin.match)).toBeTruthy();
  expect([actor.state, receiver.state]).toEqual([74, 75]);
  noPin.match.update();
  const relPub = noPin.director!.commit();
  expect(noPin.runtime.namedGap()).toBeNull();
  expect(relPub.snapshot.halt).toBeNull();
  expect(relPub.snapshot.result).toBeNull();
  expect([actor.state, receiver.state]).toEqual([48, 49]);
});

it("looks up each slot's own cached vector and keeps live commits inside one run (CHAR-D2)", () => {
  const { fixture, prepared } = loaded;
  const rows = fixture.participants.map(row => ({ ...row, source: UNCONNECTED_PAD }));
  const [austin, aki] = [austinModel, akiModel].map(path => prepared.radii.get(path)!);
  expect(austin[4]).toBeCloseTo(17.25, 4);
  expect(aki[4]).toBeCloseTo(18.75, 4);
  const first = createMatch(prepared, rows, 42n);
  const second = createMatch(prepared, rows, 42n);
  // A reset reuses the same immutable cached vectors.
  for (const run of [first, second]) {
    expect([run.models.path(0), run.models.path(1)]).toEqual([austinModel, akiModel]);
    expect(run.models.radii(0)).toBe(austin);
    expect(run.models.radii(1)).toBe(aki);
  }
  expect(Object.isFrozen(austin) && Object.isFrozen(aki)).toBe(true);
  expect(first.models.commit(1, austinModel, 7)).toBe(austin);
  expect(first.models.radii(1)).toBe(austin);
  expect(first.models.swaps).toEqual([{ slot: 1, path: austinModel, tick: 7 }]);
  expect(second.models.radii(1)).toBe(aki);
  expect(second.models.swaps).toEqual([]);
  expect(() => first.models.commit(0, "assets/characters/models/edge.glb", 8))
    .toThrow("P1 model assets/characters/models/edge.glb: hit radii were not prepared");
  expect(first.models.radii(0)).toBe(austin);
  expect(() => createMatch(prepared, [rows[0], { ...rows[1], modelPath: "assets/characters/models/edge.glb" }], 42n))
    .toThrow("P2 model assets/characters/models/edge.glb");
});

it("reads both the attacker's and the target's slot vector at strike contact", async () => {
  const { fixture, prepared } = loaded;
  const { match, runtime, models } = createMatch(prepared, fixture.participants.map(row => ({ ...row, source: UNCONNECTED_PAD })), 42n);
  const [actor, target] = match.wrestlers;
  Object.assign(actor.body!.position, { x: 0, z: -206 });
  Object.assign(target.body!.position, { x: 0, z: -96 });
  actor.body!.yaw = 0;
  target.body!.yaw = 180;
  for (const w of [actor, target]) w.body!.commitPose(true);
  const radii = vi.spyOn(models, "radii");
  expect(runtime.combat.strikes.start(actor, match, 34, 174)).toBe(true);
  for (let i = 0; i < 20 && !runtime.strikeEffects; i++) match.update();
  expect(runtime.strikeEffects).toBe(1);
  expect(new Set(radii.mock.calls.map(([index]) => index))).toEqual(new Set([0, 1]));
});

it("prepares every two- or four-player model before a run and names a missing vector", async () => {
  const shared = new CombatModelResources(path => bytes(path));
  const rows = combatCatalog.wrestlers.slice(0, 4).map((row, index) => ({ ...row, modelPath: index === 2 ? akiModel : austinModel }));
  const requested: (readonly string[])[] = [];
  const quiet = { load: async () => {}, get: loaded.prepared.clips.get } as PreparedMatch["clips"];
  const load = async (_: unknown, paths: readonly string[]) => {
    requested.push(paths);
    await Promise.all(paths.map(path => shared.radii(path)));
    return { clips: quiet, radii: shared.vectors };
  };
  const two = await prepareMatch(rows.slice(0, 2), load);
  expect(shared.counts).toEqual({ reads: 1, decodes: 1 });
  const four = await prepareMatch(rows, load);
  expect(requested).toEqual([[austinModel, austinModel], [austinModel, austinModel, akiModel, austinModel]]);
  expect(shared.counts).toEqual({ reads: 2, decodes: 2 });
  expect(two.radii.get(akiModel)).toBe(four.radii.get(akiModel));
  await expect(prepareMatch(rows, async () => ({ clips: quiet, radii: new Map([[austinModel, shared.peek(austinModel)!]]) })))
    .rejects.toThrow(`P3 model ${akiModel}: hit radii were not prepared`);
  shared.dispose();
});

it("prefers a trimmed authored display name and falls back to the short name", () => {
  const { profile } = loaded.fixture.participants[0];
  expect(participantLabel({ ...profile, displayName: "  Stone Cold  " })).toBe("Stone Cold");
  expect(participantLabel({ ...profile, displayName: " " })).toBe("AUSTIN");
  expect(participantLabel({ ...profile, displayName: undefined })).toBe("AUSTIN");
});

it.each([[29, 0], [30, 1], [59, 1], [60, 2], [89, 2], [90, 3]])(
  "uses the development count at eligible pin-hold update %i",
  (ordinal, count) => expect(developmentRefereeCount(ordinal)).toBe(count),
);

it("emits one confirmed strike with its fresh-cut annotation after the reaction commits damage", () => {
  const { fixture, prepared } = loaded;
  const effect = vi.fn();
  const { match, runtime } = createMatch(prepared, fixture.participants.map(row => ({ ...row, source: UNCONNECTED_PAD })), 42n,
    { onEffect: effect });
  const [actor, target] = match.wrestlers;
  const move = availableAttack(actor.moveset!, 174, combatCatalog)!;
  runtime.combat.reactions.receive(actor, target, 0, move.record, false, match, 0, move.slot);
  vi.spyOn(match.rng, "roll").mockReturnValueOnce(false).mockReturnValueOnce(true);
  match.update();
  expect(runtime.strikeEffects).toBe(1);
  expect(runtime.freshCuts).toBe(1);
  expect(effect).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    kind: "strike", tick: 0, actor: 0, target: 1, owner: 0, slot: 174, freshCut: true, healthDelta: expect.any(Number),
  }));
  expect(runtime.condition.snapshot(target).bleeding).toBe(true);
});

it("keeps the grapple resource inventory audit-only", async () => {
  const root = new URL("../../src/", import.meta.url);
  const files = await readdir(root, { recursive: true });
  const source = files.filter(path => /\.(?:ts|vue)$/.test(path) && path !== "data/combat/grappleResources.ts");
  const uses = await Promise.all(source.map(async path => /grappleResources/.test(await readFile(new URL(path, root), "utf8")) ? path : null));
  expect(uses.filter(Boolean)).toEqual([]);
});
