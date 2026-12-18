import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { ringGeometry, ringGeometryForArena } from "@/data/combat/movement";
import { loadStrikeClips } from "@/data/combat/strikeClips";
import type { StrikeClipLibrary } from "@/data/combat/strikeClips";
import type { ResolvedMoveset } from "@/data/combat/types";
import { VirtualPad } from "@/game/VirtualController";
import { bearing, distance, heading, rotate } from "@/game/combat/geometry";
import type { RingGeometry, Vec2 } from "@/game/combat/geometry";
import { LOCATION } from "@/game/combat/location";
import { Match } from "@/game/combat/Match";
import type { PairPlacement } from "@/game/combat/pairedMoves";
import { perchGrabSlot, sweptGrabContact, whipCatchSlot } from "@/game/combat/standingCounters";
import { STATE } from "@/game/combat/types";
import { StrikePreview } from "@/ui/combat/strikePreview";

const austin = combatCatalog.wrestlers.find(w => w.profile.id === "steve-austin")!;
const bytes = async (path: string) => Uint8Array.from(await readFile(new URL(`../../${path}`, import.meta.url))).buffer;
const roster = [austin, combatCatalog.wrestlers.find(w => w.profile.id === "the-rock")!];
// CT-D3's first playable group of throw masters (catch master = throw master − 2).
const approvedThrows = [3182, 3192, 3212, 3262, 3282, 3312, 3332, 3412, 3462, 3492, 3512];
const testMasters = [...approvedThrows.flatMap(id => [id - 2, id]), 3360, 3362, 4230, 4240, 4250];
let clips: StrikeClipLibrary;

beforeAll(async () => {
  clips = await loadStrikeClips(roster.map(row => row.moveset), combatCatalog, bytes);
  await clips.load([...new Set(testMasters.flatMap((id) => {
    const master = combatCatalog.masters.get(id)!;
    return id < 4000 && id % 10 === 0 ? [master.actorFile] : [master.actorFile, master.receiverFile];
  }))]);
});

function editMoveset(overrides: Readonly<Record<number, number>>): ResolvedMoveset {
  const original = austin.moveset, slots = new Map(original.slots), capabilities = new Set(original.capabilities);
  for (const [key, id] of Object.entries(overrides)) {
    const slot = Number(key), master = combatCatalog.masters.get(id)!;
    slots.set(slot, { slot, master: id, record: master.record, continuationSlot: null, parentSlot: null, filledBy: "stored" });
    capabilities.add(slot);
  }
  return { ...original, slots, capabilities };
}

function rig({
  heading: yaw = 0, reverse = false, cpu = false, geometry = ringGeometry, overrides = {}, placement = file => clipDefinition(file).placement!,
}: {
  heading?: number; reverse?: boolean; cpu?: boolean; geometry?: RingGeometry; overrides?: Readonly<Record<number, number>>;
  placement?: (file: number) => PairPlacement;
} = {}) {
  const gaps = vi.fn();
  const preview = new StrikePreview(clips, () => Array(19).fill(30), placement, clips.load, { onGap: gaps }, geometry);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pad = new VirtualPad(), targetPad = new VirtualPad();
  const members = [0, 1].map((index) => {
    const actor = index === Number(reverse);
    return match.addWrestler({
      ...roster[actor ? 0 : 1], moveset: actor ? editMoveset(overrides) : roster[1].moveset,
      state: 1, source: actor ? pad : targetPad, control: cpu && actor ? { kind: "cpu" } : { kind: "human" },
      body: { position: { x: 0, y: 90, z: 0 }, yaw: actor ? yaw : yaw + 180, speed: actor ? 2 : 1, movementStyle: 0 },
      regions: preview.regions,
    });
  });
  const actor = members[Number(reverse)], target = members[1 - Number(reverse)];
  preview.motion.initializeFocus(match);
  const update = (count = 1) => { for (let i = 0; i < count; i++) match.update(); };
  const until = (condition: () => boolean, bound: number) => {
    for (let i = 0; i < bound && !condition(); i++) update();
    expect(condition(), `tick ${match.tick}: ${actor.state}/${target.state}, files ${actor.body!.animation!.clip.file}/${target.body!.animation!.clip.file}`).toBe(true);
  };
  const runner = (gap: number, strong = false, lateral = 0) => {
    const dir = heading(yaw), side = heading(yaw + 90);
    const point = { x: gap * dir.x + lateral * side.x, z: gap * dir.z + lateral * side.z };
    preview.motion.prepareWhippedRun(target, actor, match, null, strong);
    match.setState(target, 3);
    target.body!.rebasePelvis(point);
    target.body!.commitPose(true);
  };
  return { preview, match, pad, targetPad, actor, target, gaps, update, until, runner };
}

function tap(pad: VirtualPad, button: "a" | "b" | "up"): void {
  pad.setInput(button, true);
  pad.setInput(button, false);
}

describe("standing whip catch (CT-D1–D3)", () => {
  it("selects the five catch slots and hits a swept relative crossing inside the pelvis cap", () => {
    expect([whipCatchSlot("voluntary", false, false), whipCatchSlot("normal", true, false),
      whipCatchSlot("strong", false, false), whipCatchSlot("strong", true, false), whipCatchSlot("strong", true, true)])
      .toEqual([86, 88, 90, 92, 94]);
    const points = (at: Vec2) => Array.from({ length: 19 }, () => ({ ...at, y: 180 }));
    const actor = points({ x: 0, z: 0 });
    actor[8].z = actor[16].z = 60;
    const prior = { actor, runner: points({ x: -100, z: 60 }) };
    const next = { actor, runner: points({ x: 100, z: 60 }) };
    expect(sweptGrabContact(prior, prior, 0, { x: 0, z: -1 })).toBe(false);
    expect(sweptGrabContact(next, next, 0, { x: 0, z: -1 })).toBe(false);
    expect(sweptGrabContact(prior, next, 0, { x: 0, z: -1 })).toBe(true);
    expect(sweptGrabContact(prior, next, 0, { x: 0, z: 1 })).toBe(false);
  });

  it.each([
    { slot: 86, master: 3280, strong: false, held: 0, yaw: 0, reverse: false, ending: 48, recovery: 12519, gap: 120 },
    { slot: 88, master: 3180, strong: false, held: 8, yaw: 90, reverse: true, ending: 48, recovery: 12519, gap: 149 },
    { slot: 90, master: 3310, strong: true, held: 7, yaw: 180, reverse: false, ending: 48, recovery: 12157, gap: 149 },
    { slot: 92, master: 3280, strong: true, held: 8, yaw: 270, reverse: true, ending: 48, recovery: 12519, gap: 149 },
  ])("plays catch $slot from real tap/hold input and reaches the authored release", ({ slot, master, strong, held, yaw, reverse, ending, recovery, gap }) => {
    const h = rig({ heading: yaw, reverse, overrides: { [slot]: master, [slot + 1]: master + 2 } });
    const draw = vi.spyOn(h.match.rng, "draw");
    h.runner(gap, strong);
    if (held) {
      h.pad.setInput("a", true);
      h.update(held);
      expect(h.preview.grapples.grabAttempt(h.actor)?.strong).toBe(held === 8 ? true : null);
      h.pad.setInput("a", false);
    } else tap(h.pad, "a");
    h.update();
    expect(h.actor.state).toBe(80);
    expect(h.actor.body!.animation!.clip.file).toBe(combatCatalog.masters.get(master)?.actorFile);
    for (let update = 0; update < 24 && h.actor.state === 80; update++) {
      const body = h.actor.body!, player = body.animation!, before = body.pelvis;
      const from = player.joints[0], to = player.sample(player.frame + 1)[0];
      const travel = rotate({ x: to.x - from.x, y: 0, z: to.z - from.z }, body.yaw);
      h.update();
      if (Number(h.actor.state) === STATE.WHIP_CATCH_ACTOR) {
        expect(body.pelvis.x).toBeCloseTo(before.x + travel.x, 5);
        expect(body.pelvis.z).toBeCloseTo(before.z + travel.z, 5);
      }
    }
    expect(h.actor.state).toBe(STATE.WHIP_CATCH_ACTOR);
    expect(draw).not.toHaveBeenCalled();
    expect([h.actor.frame, h.target.frame]).toEqual([0, 0]);
    expect(h.target.state).toBe(STATE.WHIP_CATCH_RECEIVER);
    expect(h.actor.engagement?.move?.move.slot).toBe(slot + 1);
    expect(h.target.body!.run).toMatchObject({ bits: 0, ropes: 0, corner: null, strongWhip: false });
    h.update();
    expect([h.actor.frame, h.target.frame]).toEqual([1, 1]);
    h.until(() => h.actor.state === ending, 120);
    expect(h.actor.body!.animation!.clip.file).toBe(recovery);
    expect(h.target.state).toBe(49);
    expect(h.preview.pairedEffects).toBe(1);
    expect(h.gaps).not.toHaveBeenCalled();
  });

  it("uses a fresh Special direction for 94 and continues into the actor's slot 70", () => {
    const h = rig({ heading: -36, overrides: { 94: 3510, 95: 3512 } });
    h.preview.spirit.startSpecial(h.actor, true);
    // Late t3 allows a glancing return that is still closing on the catching hand.
    h.runner(149);
    h.target.body!.yaw = -90;
    h.target.body!.run.direction = heading(-90);
    h.target.body!.rebasePelvis({ x: 115, z: 93 });
    h.pad.setStick(1, 0);
    h.update();
    expect(h.actor.body!.animation!.clip.file).toBe(14995);
    h.pad.setStick(0, 0);
    h.until(() => h.actor.state === STATE.WHIP_CATCH_ACTOR, 24);
    h.until(() => h.actor.state === STATE.MOVE_ACTOR, 20);
    expect(h.actor.engagement?.move?.move.slot).toBe(70);
    expect(h.preview.pairedEffects).toBe(1);
    expect(h.gaps).not.toHaveBeenCalled();
  });

  it("misses a passing runner without clearing its whip markers or doing damage", () => {
    const h = rig({ overrides: { 86: 3280, 87: 3282 } });
    h.runner(106, false, 90);
    h.target.body!.run.whipAMark = true;
    tap(h.pad, "a");
    h.update();
    expect(h.actor.body!.animation!.clip.file).toBe(combatCatalog.masters.get(3280)!.actorFile);
    h.until(() => h.actor.state === 48, 60);
    expect(h.target.body!.run.bits & 0x20).toBe(0x20);
    expect(h.target.body!.run.whipAMark).toBe(true);
    expect(h.target.engagement).toBeNull();
    expect(h.preview.pairedEffects).toBe(0);
  });

  it.each([1820, 1821])("applies the voluntary runner yaw threshold at %i/4096 turns", units => {
    const h = rig({ overrides: { 86: 3280, 87: 3282 } });
    h.runner(120);
    h.target.body!.run.bits &= ~0x20;
    h.target.body!.yaw = units * 360 / 4096;
    const actorPelvis = h.actor.body!.pelvis;
    h.target.body!.rebasePelvis({ x: actorPelvis.x, z: actorPelvis.z + 120 });
    tap(h.pad, "a");
    h.update();
    expect(h.actor.body!.animation!.clip.file).toBe(units === 1820 ? 11892 : 14886);
  });

  it("uses the lying actor ending for the approved Samoan Drop", () => {
    const h = rig({ overrides: { 88: 3330, 89: 3332 } });
    h.runner(149);
    h.pad.setInput("a", true);
    h.update(8);
    h.pad.setInput("a", false);
    h.until(() => h.actor.state === 91, 18);
    h.until(() => h.actor.state === 49, 70);
    expect(h.actor.lastEndCode).toBe(20);
    expect(h.preview.pairedEffects).toBe(1);
  });

  it.each(approvedThrows.filter(id => id !== 3512))("connects approved throw %i from a straight normal return", master => {
    const h = rig({ overrides: { 86: master - 2, 87: master } });
    const draw = vi.spyOn(h.match.rng, "draw");
    const throwMove = combatCatalog.masters.get(master)!;
    h.runner(130);
    tap(h.pad, "a");
    h.until(() => h.actor.state === STATE.WHIP_CATCH_ACTOR, 24);
    expect(h.target.state).toBe(STATE.WHIP_CATCH_RECEIVER);
    expect([h.actor.body!.animation!.clip.file, h.target.body!.animation!.clip.file])
      .toEqual([throwMove.actorFile, throwMove.receiverFile]);
    // One synchronized playback with no reversal roll; the lying knockdown may draw at the release.
    const shorter = Math.min(h.actor.body!.animation!.clip.length, h.target.body!.animation!.clip.length) - 1;
    for (let update = 0; update < 160 && h.actor.state === STATE.WHIP_CATCH_ACTOR; update++) {
      expect(draw).not.toHaveBeenCalled();
      if (update < shorter) expect([h.actor.frame, h.target.frame]).toEqual([update, update]);
      h.update();
    }
    // UNVERIFIED: CT-D3 endings. Standing and kneeling (code 2 → 12157) release to 48; Samoan Drop lies in 49.
    const actorCode = clipDefinition(throwMove.actorFile).endCode;
    expect(h.actor.state).toBe(actorCode === 20 ? 49 : 48);
    if (actorCode !== 20) expect(h.actor.body!.animation!.clip.file).toBe(actorCode === 2 ? 12157 : 12519);
    expect(h.target.state).toBe(49);
    expect(h.preview.pairedEffects).toBe(1);
    expect(h.gaps).not.toHaveBeenCalled();
  });

  it("misses when the throw's receiver would snap more than 45 cm, keeping the runner's route", () => {
    const receiver = combatCatalog.masters.get(3282)!.receiverFile;
    const h = rig({ overrides: { 86: 3280, 87: 3282 }, placement: file => {
      const placement = clipDefinition(file).placement!;
      return file === receiver ? { ...placement, translation: { ...placement.translation, z: placement.translation.z + 60 } } : placement;
    } });
    h.runner(130);
    h.target.body!.run.whipAMark = true;
    tap(h.pad, "a");
    h.update();
    expect(h.actor.body!.animation!.clip.file).toBe(combatCatalog.masters.get(3280)!.actorFile);
    h.until(() => h.actor.state === 48, 40);
    expect(h.target.engagement).toBeNull();
    expect([3, 4]).toContain(h.target.state);
    expect(h.target.body!.run.bits & 0x20).toBe(0x20);
    expect(h.target.body!.run.whipAMark).toBe(true);
    expect(h.preview.pairedEffects).toBe(0);
  });

  it("gives a fresh A its tap/hold route while a held direction stays latched", () => {
    const h = rig({ overrides: { 86: 3280, 87: 3282, 94: 3510, 95: 3512 } });
    h.pad.setInput("up", true);
    h.update();
    h.preview.spirit.startSpecial(h.actor, true);
    h.runner(138);
    h.update();
    expect(h.actor.state).toBe(1);
    tap(h.pad, "a");
    h.update();
    expect(h.actor.body!.animation!.clip.file).toBe(14886);
  });

  it.each(["gated", "cpu", "B priority"] as const)("keeps ordinary input for %s", mode => {
    const base = mode === "gated" ? 3360 : 3280;
    const h = rig({ cpu: mode === "cpu", overrides: { 86: base, 87: base + 2 } });
    h.runner(120);
    tap(h.pad, "a");
    if (mode === "B priority") tap(h.pad, "b");
    h.update();
    expect(h.actor.state).toBe(mode === "B priority" ? 36 : 80);
    expect(h.actor.body!.animation!.clip.file).not.toBe(combatCatalog.masters.get(base)!.actorFile);
  });
});

describe("stable-perch grab (CT-D4, CT-D6–D8)", () => {
  function perch(h: ReturnType<typeof rig>, corner: number, gap: number, outward = false) {
    const point = ringGeometry.corners[corner], dir = heading(bearing(point));
    h.preview.turnbuckle.adoptPerch(h.target, h.match, corner, { x: point.x + dir.x * 14, z: point.z + dir.z * 14 });
    h.actor.body!.yaw = bearing(point);
    h.actor.body!.rebasePelvis({ x: h.target.body!.pelvis.x - dir.x * gap, z: h.target.body!.pelvis.z - dir.z * gap });
    if (outward) h.target.body!.yaw += 180;
    h.target.body!.commitPose(true);
    h.actor.body!.commitPose(true);
  }

  it.each([0, 1, 2, 3])("runs Throw at corner %i without moving the live perch at entry", corner => {
    const h = rig({ overrides: { 141: 4240 } });
    perch(h, corner, 105);
    h.update(12);
    tap(h.pad, "a");
    let previous = h.target.body!.pelvis;
    const path: Vec2[] = [];
    for (let update = 0; update < 35 && h.actor.state !== 136; update++) {
      previous = h.target.body!.pelvis;
      if (h.actor.step === 4) path.push({ ...h.actor.body!.position });
      h.update();
    }
    expect([h.actor.state, h.target.state]).toEqual([136, 137]);
    expect(distance(h.target.body!.pelvis, previous)).toBeLessThan(1);
    expect(h.target.body!.pelvis.y).toBeCloseTo(previous.y, 1);
    expect(path.length).toBeLessThanOrEqual(10);
    for (let i = 1; i < path.length; i++) expect(distance(path[i], path[i - 1])).toBeLessThanOrEqual(6.0001);
    expect(h.actor.engagement?.corner).toBe(corner);
    h.until(() => h.actor.state === 48, 60);
    expect(h.target.state).toBe(49);
    expect(h.target.body!.loc.bits).toBe(LOCATION.RING);
    expect(h.preview.pairedEffects).toBe(1);
    expect(h.gaps).not.toHaveBeenCalled();
  });

  it("misses when the perch is lost after the window opens", () => {
    const h = rig({ overrides: { 141: 4240 } });
    perch(h, 1, 105);
    h.update(12);
    tap(h.pad, "a");
    h.until(() => h.actor.step === 4, 30);
    h.match.setState(h.target, 10, 4);
    h.until(() => h.actor.state === 48, 20);
    expect(h.target.engagement).toBeNull();
    expect(h.preview.pairedEffects).toBe(0);
  });

  it.each(["rack", "outward", "geometry", "earlier step"] as const)("misses a %s perch", mode => {
    const h = rig({ overrides: { 141: mode === "rack" ? 4230 : 4240, 142: 4250 },
      geometry: mode === "geometry" ? ringGeometryForArena({ posts: "brick" }) : ringGeometry });
    perch(h, 0, 105, mode === "outward");
    if (mode === "earlier step") {
      h.match.setState(h.target, 10, 4);
      h.target.body!.animation!.elapsed = 0;
    }
    tap(h.pad, "a");
    h.until(() => h.actor.state === 48, 65);
    expect(h.target.engagement).toBeNull();
    expect(h.preview.pairedEffects).toBe(0);
  });

  it("uses the wrapped 90° split and leaves Singles source-only leaves closed", () => {
    expect(perchGrabSlot(359, 270)).toBe(141);
    expect(perchGrabSlot(0, 270)).toBe(142);
    const { match } = rig();
    for (const state of [93, 94, 95, 96, 102, 103, 208, 209]) expect(() => match.states.get(state)).toThrow();
  });
});
