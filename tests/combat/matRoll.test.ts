import { readFile } from "node:fs/promises";
import { beforeAll, expect, it, vi } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { MAT_ROLL_PLANS, MAT_ROLL_TRAVEL_12139, MAT_ROLL_TRAVEL_12140 } from "@/data/combat/matRoll";
import { ringGeometry } from "@/data/combat/movement";
import { loadStrikeClips, strikeClipFiles, type StrikeClipLibrary } from "@/data/combat/strikeClips";
import { VirtualPad } from "@/game/VirtualController";
import { AnimationPlayer, reversedClip } from "@/game/combat/animation";
import { distance, type RingGeometry, type Vec3 } from "@/game/combat/geometry";
import { LOCATION } from "@/game/combat/location";
import { Match } from "@/game/combat/Match";
import { matRollFits, matRollSide, selectMatRoll } from "@/game/combat/matRoll";
import { strikeCandidates } from "@/game/combat/strikeGeometry";
import { inTransition } from "@/game/combat/transitions";
import type { ControlHooks } from "@/game/combat/hooks";
import { StrikePreview } from "@/ui/combat/strikePreview";

const openRing: RingGeometry = { ...ringGeometry, walls: [] };
let clips: StrikeClipLibrary;

beforeAll(async () => {
  clips = await loadStrikeClips([], combatCatalog, async path => {
    const buffer = await readFile(new URL(`../../${path}`, import.meta.url));
    return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  });
});

function setup({ geometry = ringGeometry, matRoll = true, kind = "human", code = 46 }: {
  geometry?: RingGeometry; matRoll?: boolean; kind?: ControlHooks["kind"]; code?: number;
} = {}) {
  const preview = new StrikePreview(clips, () => Array(19).fill(15), () => {
    throw new Error("No paired clip expected");
  }, undefined, { matRoll }, geometry);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const draw = vi.spyOn(match.rng, "draw").mockReturnValue(999);
  const pad = new VirtualPad();
  const profile = combatCatalog.wrestlers[0].profile;
  const w = match.addWrestler({ source: pad, control: { kind }, profile, state: 1, regions: preview.regions,
    body: { position: { x: 0, y: 90, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 } });
  const opponent = match.addWrestler({ profile, state: 1, regions: preview.regions,
    body: { position: { x: 160, y: 90, z: 160 }, yaw: 0, speed: 2, movementStyle: 0 } });
  const body = w.body!;
  w.setEndPosture(code);
  match.setState(w, 49);
  body.rebasePelvis({ x: 0, z: 0 });
  const select = (direction: "left" | "right" | "up" | "down") => {
    pad.clear();
    pad.setInput(direction, true);
    w.sampleInput();
    return selectMatRoll(w, match, geometry);
  };
  return { preview, match, w, body, pad, opponent, select, draw };
}

it.each([[0, "left", "R1"], [0, "right", "L1"], [90, "down", "L1"], [90, "up", "R1"]] as const)(
  "projects world D-pad input at yaw %i with %s to %s", (yaw, direction, id) => {
    const { body, select } = setup({ geometry: openRing });
    body.yaw = yaw;
    expect(select(direction)?.id).toBe(id);
  });

it("uses the focused opponent and then the nearest same-surface opponent for along-body input", () => {
  const { body, opponent, select, w, match } = setup({ geometry: openRing });
  opponent.body!.rebasePelvis({ x: 110, z: 0 });
  body.focus = opponent;
  expect(select("up")?.id).toBe("R1");
  body.focus = null;
  expect(matRollSide(w, match)).toBe(-1);
  opponent.body!.rebasePelvis({ x: 0, z: 110 });
  expect(matRollSide(w, match)).toBe(0);
  opponent.body!.rebasePelvis({ x: 110, z: 0 });
  opponent.body!.loc.bits = LOCATION.FLOOR;
  expect(matRollSide(w, match)).toBe(0);
});

it.each([
  [47, "right", "D1", [12136, 12139, 12136, 12158, 12157]],
  [47, "left", "D1L", [12136, 12140, 12136, 12158, 12157]],
  [44, "left", "S1", [12204, 12135, 12139, 12136, 12158, 12157]],
  [45, "right", "F1", [12229, 12136, 12139, 12136, 12158, 12157]],
] as const)("builds the %s posture's %s roll", (code, direction, id, files) => {
  const { select, w } = setup({ geometry: openRing, code });
  expect(w.lastEndCode).toBe(code);
  const plan = select(direction)!;
  expect(plan.id).toBe(id);
  expect(plan.phases.map(phase => phase.file)).toEqual(files);
  expect(plan.phases.at(-3)).toMatchObject({ file: 12136, reverse: true, rebase: true, rootMotion: false });
  if (code !== 47) expect(plan.phases[1].rebase).toBe(true);
});

it("chooses half at ring centre, ordinary get-up 100 cm from an approaching rope, and full away from it", () => {
  const { body, select, match, w } = setup();
  expect(select("left")?.id).toBe("R0");
  body.rebasePelvis({ x: -130, z: 0 });
  expect(select("right")?.id).toBe("L1");
  expect(select("left")).toBeNull();
  match.update();
  expect(w.state).toBe(79);
});

it("refuses a floor roll toward the skirt and ignores apron input", () => {
  const { body, select } = setup();
  body.loc.applyCode(2, body.position);
  const skirt = ringGeometry.ringside!.walls.find(wall => wall.normal.x === 1 && wall.type === 0x10)!;
  body.rebasePelvis({ x: skirt.a.x + 80, z: 0 });
  expect(select("left")).toBeNull();
  body.loc.applyCode(3, body.position);
  expect(select("left")).toBeNull();
});

it("checks floor posts and same-surface opponents along the travel segment", () => {
  const { body, opponent, select, w, match } = setup({ geometry: openRing });
  const full = MAT_ROLL_PLANS.find(plan => plan.id === "R1")!;
  opponent.body!.rebasePelvis({ x: -125, z: 33 });
  expect(matRollFits(w, match, full, openRing)).toBe(false);
  expect(select("left")?.id).toBe("R0");
  opponent.body!.rebasePelvis({ x: -50, z: 15 });
  expect(select("left")).toBeNull();
  body.loc.applyCode(2, body.position);
  const postGeometry = { ...openRing, ringside: { ...openRing.ringside!, walls: [],
    posts: [{ x: -120, z: 40, collision: "post" as const }] } };
  expect(matRollFits(w, match, full, { ...openRing, ringside: undefined })).toBe(true);
  expect(matRollFits(w, match, full, postGeometry)).toBe(false);
});

it.each([
  { direction: false, kind: "human", enabled: true },
  { direction: true, kind: "cpu", enabled: true },
  { direction: true, kind: "human", enabled: false },
] as const)("uses get-up 79 for input=$direction control=$kind enabled=$enabled", ({ direction, kind, enabled }) => {
  const { match, pad, w } = setup({ geometry: openRing, kind, matRoll: enabled });
  pad.setInput("left", direction);
  match.update();
  expect(w.state).toBe(79);
});

it("holds the expired countdown while the stick is tilted and selects the held D-pad direction on release", () => {
  const { match, pad, w, preview } = setup({ geometry: openRing });
  pad.setInput("left", true);
  pad.setStick(1, 0);
  match.update();
  expect(w.state).toBe(49);
  expect(preview.timers.snapshot(w).getUp).toBe(0);
  pad.setStick(0, 0);
  match.update();
  expect(w.state).toBe(153);
});

const meanJointDistance = (a: readonly Vec3[], b: readonly Vec3[]) =>
  a.reduce((sum, point, i) => sum + Math.hypot(point.x - b[i].x, point.y - b[i].y, point.z - b[i].z), 0) / a.length;

it("plays the full R1 sequence with continuous handoffs, one turn, and protection through the exit", () => {
  const { body, match, opponent, pad, preview, w, draw } = setup();
  body.rebasePelvis({ x: 70, z: 0 });
  const start = body.pelvis;
  draw.mockClear();
  pad.setInput("left", true);
  match.update();
  for (const [step, file] of [12135, 12139, 12136, 12158, 12157].entries()) {
    expect([w.state, w.step, body.animation!.clip.file, w.frame]).toEqual([153, step, file, 0]);
    expect(body.yaw).toBe(step === 0 ? 0 : 180);
    expect(inTransition(w)).toBe(true);
    expect(strikeCandidates(opponent, match.wrestlers)).not.toContain(w);
    const length = body.animation!.clip.length;
    for (let update = 1; update < length; update++) match.update();
    const before = body.joints;
    match.update();
    if (step <= 3) expect(meanJointDistance(before, body.joints)).toBeLessThanOrEqual(step === 3 ? 11 : 5);
    if (step <= 2) expect(distance(before[0], body.pelvis)).toBeLessThanOrEqual(2);
  }
  expect(w.state).toBe(48);
  expect(Math.abs(body.pelvis.x - start.x + 152.5)).toBeLessThanOrEqual(5);
  expect(preview.namedGap()).toBeNull();
  expect(draw).not.toHaveBeenCalled();
});

it.each([[MAT_ROLL_TRAVEL_12139, 101.5], [MAT_ROLL_TRAVEL_12140, -100.5]] as const)(
  "keeps 23 calibrated travel samples ending at rest (%#)", (travel, total) => {
    expect(travel).toHaveLength(23);
    expect(travel.at(-1)).toBe(0);
    expect(Math.abs(travel.reduce((sum, cm) => sum + cm, 0) - total)).toBeLessThanOrEqual(0.1);
  });

it("reverses the 15 real gather samples and their local channels for the cycle exit", () => {
  const gather = clips.get(12136);
  const reversed = reversedClip(gather);
  expect(reversed).toMatchObject({ ...gather, id: `${gather.id}:reversed`, frames: [...gather.frames].reverse(),
    localChannels: [...gather.localChannels!].reverse() });
  expect(Object.isFrozen(reversed.frames)).toBe(true);
  const player = new AnimationPlayer(reversed, false, false);
  const cycleEnd = clips.get(12139).frames.at(-1)!;
  const entry = player.joints.map(joint => ({
    x: joint.x + cycleEnd[0].x - player.joints[0].x, y: joint.y, z: joint.z + cycleEnd[0].z - player.joints[0].z,
  }));
  expect(meanJointDistance(cycleEnd, entry)).toBeLessThanOrEqual(3);
});

it("preloads all seven roll clips and ends every finite plan with the standard standing get-up", () => {
  expect(strikeClipFiles([], combatCatalog)).toEqual(expect.arrayContaining([12135, 12136, 12137, 12139, 12140, 12204, 12229]));
  expect(MAT_ROLL_PLANS).toHaveLength(12);
  for (const plan of MAT_ROLL_PLANS) {
    expect(plan.phases.every(phase => !phase.loop)).toBe(true);
    expect(plan.phases.at(-1)).toEqual({ file: 12157, loop: false, rootMotion: true });
  }
});
