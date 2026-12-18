import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { MAT_ROLL_OUT_BANDS, MAT_ROLL_OUT_PLANS, MAT_ROLL_PLANS, MAT_ROLL_TRAVEL_12139, MAT_ROLL_TRAVEL_12140 } from "@/data/combat/matRoll";
import { ringGeometry } from "@/data/combat/movement";
import { loadStrikeClips, strikeClipFiles, type StrikeClipLibrary } from "@/data/combat/strikeClips";
import { VirtualPad } from "@/game/VirtualController";
import { AnimationPlayer, reversedClip } from "@/game/combat/animation";
import { MatchDirector } from "@/game/combat/director/MatchDirector";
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

function setup({ geometry = ringGeometry, matRoll = true, matRollAllowed, kind = "human", code = 46 }: {
  geometry?: RingGeometry; matRoll?: boolean; matRollAllowed?: () => boolean; kind?: ControlHooks["kind"]; code?: number;
} = {}) {
  const preview = new StrikePreview(clips, () => Array(19).fill(15), () => {
    throw new Error("No paired clip expected");
  }, undefined, { matRoll, ...(matRollAllowed ? { matRollAllowed } : {}) }, geometry);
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

it("chooses half at ring centre, Stage B roll-out at 100 cm, ordinary get-up outside the band, and full away from the rope", () => {
  const { body, select, match, w } = setup();
  expect(select("left")?.id).toBe("R0");
  body.rebasePelvis({ x: -130, z: 0 }); // 100 cm from -X rope (inside RA-D8 face-up band 100..110 cm).
  expect(select("right")?.id).toBe("L1");
  expect(select("left")?.id).toBe("Rout");
  body.rebasePelvis({ x: -115, z: 0 }); // 115 cm from -X rope (between RA-D8 110 cm and R0 136 cm).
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

it("preloads all nine roll clips and ends every finite plan with the standard standing get-up", () => {
  expect(strikeClipFiles([], combatCatalog)).toEqual(
    expect.arrayContaining([12135, 12136, 12137, 12139, 12140, 12141, 12142, 12153, 12204, 12229]));
  expect(MAT_ROLL_PLANS).toHaveLength(12);
  expect(MAT_ROLL_OUT_PLANS).toHaveLength(4);
  for (const plan of [...MAT_ROLL_PLANS, ...MAT_ROLL_OUT_PLANS]) {
    expect(plan.phases.every(phase => !phase.loop)).toBe(true);
    expect(plan.phases.at(-1)).toEqual({ file: 12157, loop: false, rootMotion: true });
  }
  expect(MAT_ROLL_OUT_BANDS).toEqual({
    faceDown: { depthMin: 60, depthMax: 80, alongMin: -160, alongMax: 140 },
    faceUp: { depthMin: 100, depthMax: 110, alongMin: -180, alongMax: 120 },
  });
});

describe("Stage B rope roll-out (ROLLAWAY-153-SPEC RA-D8)", () => {
  it.each([
    ["faceDown", 47, "right", "Dout", [12136, 12141, 12153, 12157], 60, 80, -160, 140, 1, 1],
    ["faceDown", 47, "left", "DoutL", [12136, 12142, 12153, 12157], 60, 80, -160, 140, -1, 3],
    ["faceUp", 46, "left", "Rout", [12135, 12141, 12153, 12157], 100, 110, -180, 120, -1, 3],
    ["faceUp", 46, "right", "Lout", [12137, 12142, 12153, 12157], 100, 110, -180, 120, 1, 1],
  ] as const)(
    "enforces exact depth and stepped-corner along-rope bands for %s %s (%s)",
    (_label, code, dir, expectedId, files, dMin, dMax, aMin, aMax, xSign, expectedWallId) => {
      const { body, opponent, select } = setup({ code });
      opponent.body!.rebasePelvis({ x: -xSign * 140, z: 0 });
      body.yaw = 0;
      const place = (depth: number, along: number) => {
        // Side 1 (+X, xSign=+1): stepped corner c0 is +Z; Side 3 (-X, xSign=-1): stepped corner c2 is -Z.
        body.rebasePelvis({ x: xSign * (230 - depth), z: xSign * along });
      };
      for (const [depth, along] of [[dMin, aMin], [dMin, aMax], [dMax, aMin], [dMax, aMax]] as const) {
        place(depth, along);
        const chosen = select(dir);
        expect(chosen?.id, `depth=${depth} along=${along}`).toBe(expectedId);
        expect(chosen?.phases.map(p => p.file)).toEqual(files);
        expect(chosen?.phases[0].ignoreWallId).toBe(expectedWallId);
        expect(chosen?.phases[1].ignoreWallId).toBe(expectedWallId);
        expect(chosen?.phases[2].ignoreWallId).toBeUndefined();
      }
      for (const [depth, along] of [
        [dMin - 1, 0], [dMax + 1, 0], [dMin, aMin - 1], [dMin, aMax + 1],
      ] as const) {
        place(depth, along);
        const chosen = select(dir);
        expect(chosen?.kind, `outside depth=${depth} along=${along}`).not.toBe("rollOut");
      }
    },
  );

  it.each([
    [0, { x: 0, z: 1 }, { x: 1, z: 0 }, 90, "up", "DoutL", 12142],     // side 0 (+Z), stepped corner c0 (+X)
    [1, { x: 1, z: 0 }, { x: 0, z: 1 }, 0, "right", "Dout", 12141],    // side 1 (+X), stepped corner c0 (+Z)
    [2, { x: 0, z: -1 }, { x: -1, z: 0 }, -90, "down", "DoutL", 12142],// side 2 (-Z), stepped corner c2 (-X)
    [3, { x: -1, z: 0 }, { x: 0, z: -1 }, 0, "left", "DoutL", 12142],  // side 3 (-X), stepped corner c2 (-Z)
  ] as const)(
    "orients the stepped-corner band and bypass wall id on ring side %i",
    (side, outward, tangent, yaw, dir, expectedId, clipFile) => {
      const { body, opponent, select } = setup({ code: 47 });
      opponent.body!.rebasePelvis({ x: -outward.x * 120, z: -outward.z * 120 });
      body.yaw = yaw;
      const at = (along: number) => ({
        x: outward.x * (230 - 70) + tangent.x * along,
        z: outward.z * (230 - 70) + tangent.z * along,
      });
      body.rebasePelvis(at(140));
      const posEdge = select(dir);
      expect(posEdge?.id).toBe(expectedId);
      expect(posEdge?.phases[1]).toMatchObject({ file: clipFile, ignoreWallId: side });

      body.rebasePelvis(at(-160));
      expect(select(dir)?.id).toBe(expectedId);

      body.rebasePelvis(at(141));
      expect(select(dir)).toBeNull();

      body.rebasePelvis(at(-161));
      expect(select(dir)).toBeNull();
    },
  );

  it("refuses Stage B for sitting/all-fours, multiple obstructing walls, parallel rolls, floor obstacles, posts, and opponents", () => {
    // Non-flat postures (sitting 44 / all-fours 45) never select Stage B roll-out.
    for (const code of [44, 45] as const) {
      const { body, select } = setup({ code });
      body.rebasePelvis({ x: -160, z: 0 });
      expect(select("left")?.kind).not.toBe("rollOut");
      body.rebasePelvis({ x: -125, z: 0 });
      expect(select("left")?.kind).not.toBe("rollOut");
    }

    // Corner: two obstructing walls refuse Stage B.
    {
      const { body, opponent, select } = setup({ code: 47 });
      opponent.body!.rebasePelvis({ x: -120, z: -120 });
      body.yaw = 45; // lateral +X points toward (+X, -Z) / -X toward (-X, +Z)
      body.rebasePelvis({ x: 170, z: -170 });
      expect(select("right")?.kind).not.toBe("rollOut");
    }

    // Parallel to obstructing rope (face-up R1 has +40 Z travel which hits +Z rope, but body rolls -X parallel to it).
    {
      const { body, opponent, select } = setup({ code: 46 });
      opponent.body!.rebasePelvis({ x: 100, z: -100 });
      body.yaw = 0;
      body.rebasePelvis({ x: 40, z: 125 }); // 105 cm from +Z rope, rolling -X parallel to +Z rope
      expect(select("left")?.kind).not.toBe("rollOut");
    }

    // Floor opponent in landing zone refuses Stage B and falls back to 79.
    {
      const { body, opponent, select, match, w } = setup({ code: 47 });
      body.rebasePelvis({ x: -160, z: 0 });
      opponent.body!.loc.applyCode(2, opponent.body!.position);
      opponent.body!.rebasePelvis({ x: -350, z: 0 });
      expect(select("left")).toBeNull();
      match.update();
      expect(w.state).toBe(79);
    }

    // In-ring opponent in corridor refuses Stage B.
    {
      const { body, opponent, select } = setup({ code: 47 });
      body.rebasePelvis({ x: -160, z: 0 });
      opponent.body!.rebasePelvis({ x: -200, z: 0 });
      expect(select("left")).toBeNull();
    }

    // Custom floor obstacle wall at landing refuses Stage B.
    {
      const blockerWall = {
        id: 999, side: -1, location: LOCATION.FLOOR, collision: "fixture" as const,
        a: { x: -340, z: -100 }, b: { x: -340, z: 100 }, normal: { x: 1, z: 0 },
        yMin: 0, yMax: 100, type: 8, flags: 0,
      };
      const blockedGeometry: RingGeometry = {
        ...ringGeometry,
        ringside: { ...ringGeometry.ringside!, walls: [...ringGeometry.ringside!.walls, blockerWall] },
      };
      const { body, opponent, select } = setup({ code: 47, geometry: blockedGeometry });
      opponent.body!.rebasePelvis({ x: 100, z: 0 });
      body.rebasePelvis({ x: -160, z: 0 });
      expect(select("left")).toBeNull();
    }

    // Custom floor post in path refuses Stage B.
    {
      const postGeometry: RingGeometry = {
        ...ringGeometry,
        ringside: { ...ringGeometry.ringside!, posts: [...ringGeometry.ringside!.posts, { x: -320, z: 0, collision: "post" as const }] },
      };
      const { body, opponent, select } = setup({ code: 47, geometry: postGeometry });
      opponent.body!.rebasePelvis({ x: 100, z: 0 });
      body.rebasePelvis({ x: -160, z: 0 });
      expect(select("left")).toBeNull();
    }

    // When floor landing is blocked and a face-up half plan fits (smaller custom lead / extra clearance), falls back to Stage A half plan.
    {
      // Move -X rope outward to -230? Use face-up at 105 cm from a ring rope with a floor opponent blocking Rout,
      // and confirm matRollFits rejects Rout while selectMatRoll returns null (R0 needs 136 cm on standard ring) -> 79.
      const { body, opponent, select, w, match } = setup({ code: 46 });
      body.rebasePelvis({ x: -125, z: 0 });
      const rout = MAT_ROLL_OUT_PLANS.find(p => p.id === "Rout")!;
      expect(matRollFits(w, match, rout, ringGeometry)).toBe(true);
      opponent.body!.loc.applyCode(2, opponent.body!.position);
      opponent.body!.rebasePelvis({ x: -360, z: 0 });
      expect(matRollFits(w, match, rout, ringGeometry)).toBe(false);
      expect(select("left")).toBeNull();
      match.update();
      expect(w.state).toBe(79);
    }
  });

  it.each([
    ["face-down Dout (12141)", 47, "right", 165, 0, [12136, 12141, 12153, 12157], 1, 1],
    ["face-down DoutL (12142)", 47, "left", -160, 0, [12136, 12142, 12153, 12157], -1, 3],
    ["face-up Rout (12141)", 46, "left", -125, 0, [12135, 12141, 12153, 12157], -1, 3],
    ["face-up Lout (12142)", 46, "right", 125, 0, [12137, 12142, 12153, 12157], 1, 1],
  ] as const)(
    "plays the 102-update %s roll-out onto the floor with seamless landing and full protection",
    (_name, code, dir, startX, startZ, files, xSign, ropeWallId) => {
      const { body, match, opponent, pad, preview, w, draw } = setup({ code });
      opponent.body!.rebasePelvis({ x: -xSign * 140, z: 0 });
      body.rebasePelvis({ x: startX, z: startZ });
      draw.mockClear();
      pad.setInput(dir, true);
      match.update();

      let totalUpdates = 0;
      const expectedLengths = [15, 44, 33, 10];
      for (const [step, file] of files.entries()) {
        expect([w.state, w.step, body.animation!.clip.file, w.frame]).toEqual([153, step, file, 0]);
        expect(body.loc.bits).toBe(step < 2 ? LOCATION.RING : LOCATION.FLOOR);
        expect(body.position.y).toBe(step < 2 ? 90 : 0);
        expect(preview.recovery.ignoredWallId(w)).toBe(step < 2 ? ropeWallId : null);
        expect(inTransition(w)).toBe(true);
        expect(strikeCandidates(opponent, match.wrestlers)).not.toContain(w);
        // Batch 4 actions (97/98 ground strikes, 56/57 pick-up, 158/159 step-over/hurdle) never target a roller.
        expect(preview.pickUp.request(opponent, match)).toBe(false);
        expect(preview.stepOver.stepOver(opponent, match)).toBe(false);
        expect(preview.stepOver.hurdle(opponent, w, match)).toBe(false);

        const length = body.animation!.clip.length;
        expect(length).toBe(expectedLengths[step]);
        for (let u = 1; u < length; u++) {
          match.update();
          totalUpdates++;
        }
        const before = body.joints;
        match.update();
        totalUpdates++;

        if (step === 1) {
          // 12141/12142 -> 12153 landing seam: packet measures 2.9..4.6 cm mean joint distance, zero hover/pop.
          expect(body.loc.bits).toBe(LOCATION.FLOOR);
          expect(body.position.y).toBe(0);
          expect(meanJointDistance(before, body.joints)).toBeLessThanOrEqual(5);
          expect(distance(before[0], body.pelvis)).toBeLessThanOrEqual(2);
          expect(Math.abs(body.pelvis.y - before[0].y)).toBeLessThanOrEqual(4);
        }
      }

      expect(totalUpdates).toBe(102);
      expect(w.state).toBe(48);
      expect(inTransition(w)).toBe(true);
      expect(body.loc.bits).toBe(LOCATION.FLOOR);
      expect(body.position.y).toBe(0);
      expect(xSign * body.pelvis.x).toBeGreaterThan(280);
      expect(preview.recovery.ignoredWallId(w)).toBeNull();
      expect(preview.namedGap()).toBeNull();
      expect(draw).not.toHaveBeenCalled();

      // Advance past 48 release into standing state 1 on the floor.
      match.update();
      expect(w.state).toBe(1);
      expect(body.loc.bits).toBe(LOCATION.FLOOR);
    },
  );

  it("keeps Stage B human-only (RA-D11) and lets MatchDirector observe LOCATION.FLOOR immediately on landing", () => {
    // CPU inside Stage B band with D-pad held still chooses 79 by default, and enters 153 when matRollAllowed opts it in (CPU-D1).
    {
      const { body, match, pad, w } = setup({ code: 47, kind: "cpu" });
      body.rebasePelvis({ x: -160, z: 0 });
      pad.setInput("left", true);
      match.update();
      expect(w.state).toBe(79);
    }
    {
      const { body, match, pad, w } = setup({ code: 46, kind: "cpu", matRollAllowed: () => true });
      body.rebasePelvis({ x: 0, z: 0 });
      pad.setInput("left", true);
      match.update();
      expect(w.state).toBe(153);
    }

    // Directed match observes inside -> outside on the exact committed update of 12142 -> 12153.
    const preview = new StrikePreview(clips, () => Array(19).fill(15), () => {
      throw new Error("No paired clip expected");
    }, undefined, { matRoll: true, directed: true }, ringGeometry);
    const director = new MatchDirector({
      start: { preBellUpdates: 0, winnerTaunt: false },
      ports: { ko: w => preview.condition.snapshot(w).ko, namedGap: () => preview.namedGap() },
    });
    const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion, director: director.hooks });
    vi.spyOn(match.rng, "draw").mockReturnValue(999);
    const pad = new VirtualPad();
    const profile = combatCatalog.wrestlers[0].profile;
    const p1 = match.addWrestler({
      source: pad, control: { kind: "human" }, profile, state: 0, regions: preview.regions,
      body: { position: { x: -110, y: 90, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 },
    });
    const p2 = match.addWrestler({
      profile, state: 0, regions: preview.regions,
      body: { position: { x: 110, y: 90, z: 0 }, yaw: 180, speed: 2, movementStyle: 0 },
    });
    director.launch(match);
    match.update();
    director.commit();

    p1.setEndPosture(47);
    match.setState(p1, 49);
    p1.body!.yaw = 0;
    p1.body!.rebasePelvis({ x: -160, z: 0 });
    p2.body!.rebasePelvis({ x: 110, z: 0 });
    pad.setInput("left", true);

    match.update();
    let pub = director.commit();
    expect([p1.state, p1.step, p1.body!.animation!.clip.file]).toEqual([153, 0, 12136]);
    expect(pub.snapshot.countOut.outside).toEqual([false, false]);

    // 15 updates of 12136 + 43 updates of 12142 = 58 updates still in the ring.
    for (let u = 0; u < 58; u++) {
      match.update();
      pub = director.commit();
      expect(p1.body!.loc.bits).toBe(LOCATION.RING);
      expect(pub.snapshot.countOut.outside).toEqual([false, false]);
    }

    // Update 59 finishes 12142, applies locationCode 2 -> LOCATION.FLOOR, starts 12153, and director sees outside immediately.
    match.update();
    pub = director.commit();
    expect([p1.state, p1.step, p1.body!.animation!.clip.file]).toEqual([153, 2, 12153]);
    expect(p1.body!.loc.bits).toBe(LOCATION.FLOOR);
    expect(pub.snapshot.countOut.outside).toEqual([true, false]);
    expect(pub.snapshot.countOut.outsideTicks).toEqual([1, 0]);
    expect(pub.snapshot.halt).toBeNull();
  });
});
