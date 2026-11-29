/**
 * Read-only simulation probe for the RAW arena alignment packet.
 *
 * Runs the real 30 Hz combat simulation (Match + StrikePreview + real clips, exactly as
 * tests/combat/ringPositions.test.ts and apronLockupM9.test.ts set it up) to the five Match Dev Tool
 * fixtures and records every committed Body pose (19 world joints in game units, Form L local
 * channels, position, yaw, location bits). Nothing in the repository is written; the JSON goes to
 * $PROBE_OUT.
 *
 *   PROBE_OUT=/abs/path/sim_fixtures.json \
 *     npx vitest run --config docs/animations/raw-arena-alignment-packet/scripts/vitest.probe.config.mts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeAll, expect, it, vi } from "vitest";
import { clipDefinition } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { ringGeometry } from "@/data/combat/movement";
import { loadStrikeClips, type StrikeClipLibrary } from "@/data/combat/strikeClips";
import { distance, rotate } from "@/game/combat/geometry";
import { LOCATION, MAT_HEIGHT } from "@/game/combat/location";
import { Match } from "@/game/combat/Match";
import type { Wrestler } from "@/game/combat/Wrestler";
import { VirtualPad } from "@/game/VirtualController";
import { StrikePreview } from "@/ui/combat/strikePreview";

const OUT = process.env.PROBE_OUT ?? join(tmpdir(), "vpg-raw-arena-probe", "sim_fixtures.json");
const roster = combatCatalog.wrestlers.slice(0, 2);
let clips: StrikeClipLibrary;
beforeAll(async () => {
  clips = await loadStrikeClips(roster.map(w => w.moveset), combatCatalog, async path => {
    const bytes = await readFile(join(process.cwd(), path));
    return Uint8Array.from(bytes).buffer;
  });
});

function setup(p1: { x: number; z: number; yaw: number }, p2: { x: number; z: number; yaw: number }) {
  const preview = new StrikePreview(clips, Array(19).fill(10), file => clipDefinition(file).placement!, clips.load);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const [a, b] = [p1, p2].map((p, i) => match.addWrestler({
    ...roster[i], source: pads[i], regions: preview.regions, state: 1,
    body: { position: { x: p.x, y: MAT_HEIGHT, z: p.z }, yaw: p.yaw, speed: 2, movementStyle: 0 },
  }));
  preview.motion.initializeFocus(match);
  vi.spyOn(match.rng, "draw").mockReturnValue(999);
  const tick = (n = 1) => { for (let i = 0; i < n; i++) match.update(); };
  return { preview, match, pads, a, b, tick };
}

function place(w: Wrestler, code: number, x: number, z: number, yaw: number) {
  const b = w.body!;
  Object.assign(b.position, { x, z });
  b.loc.applyCode(code, b.position);
  b.yaw = yaw;
  b.previousPosition = { ...b.position };
  b.loc.updateSides(b.position, b.pelvis);
}

const round = (v: number) => Math.round(v * 1e9) / 1e9;
const v3 = (p: { x: number; y: number; z: number }) => [round(p.x), round(p.y), round(p.z)];
function snapshot(w: Wrestler, tick: number) {
  const b = w.body!;
  const ch = b.poseChannels;
  return {
    tick, state: w.state, step: w.step, file: b.animation!.clip.file, frame: w.frame,
    rootMotion: b.animation!.rootMotion, location: b.loc.bits,
    position: v3(b.position), yaw: round(b.yaw), poseYaw: round(b.poseYaw),
    pose: b.pose.map(v3),
    channels: ch && {
      pelvisRotation: ch.pelvisRotation.map(round),
      rotations: ch.rotations.map(q => q.map(round)),
      translations: ch.translations.map(v3),
    },
  };
}

const fixtures: Record<string, unknown> = {};
function record(name: string, note: string, frames: ReturnType<typeof snapshot>[]) {
  fixtures[name] = { note, frames };
}

it("F1 standing face-off: P1 (-110, 90, 0) yaw +90 vs P2 (+110, 90, 0) yaw -90", () => {
  const s = setup({ x: -110, z: 0, yaw: 90 }, { x: 110, z: 0, yaw: -90 });
  const p1: ReturnType<typeof snapshot>[] = [], p2: ReturnType<typeof snapshot>[] = [];
  for (let t = 1; t <= 60; t++) {
    s.tick();
    p1.push(snapshot(s.a, t));
    p2.push(snapshot(s.b, t));
  }
  expect([s.a.state, s.b.state]).toEqual([1, 1]);
  expect(p1[0].file).toBe(11737);
  record("F1_p1", "P1 standing idle, state 1, 60 updates", p1);
  record("F1_p2", "P2 standing idle, state 1, 60 updates", p2);
});

it("F2 apron idle 11745 at side 0 (0, 90, 265) facing inward (yaw 180)", () => {
  const s = setup({ x: 0, z: 0, yaw: 0 }, { x: 0, z: -150, yaw: 0 });
  place(s.a, 3, 0, 265, 180);
  s.preview.motion.initializeFocus(s.match);
  const out: ReturnType<typeof snapshot>[] = [];
  for (let t = 1; t <= 60; t++) { s.tick(); out.push(snapshot(s.a, t)); }
  expect(s.a.body!.loc.bits).toBe(LOCATION.APRON);
  expect(out.at(-1)!.file).toBe(11745);
  record("F2_apron", "apron idle on side 0, 60 updates (the 1D track pins radial 265)", out);
  // Also the track ends and the L-path corner (MOVEMENT §6.4) for ledge-coverage checks.
  const corner: ReturnType<typeof snapshot>[] = [];
  for (const [x, z, yaw] of [[178, 265, 180], [-178, 265, 180], [265, 265, 225]] as const) {
    place(s.a, 3, x, z, yaw);
    s.tick();
    corner.push(snapshot(s.a, 0));
  }
  record("F2_apron_ends", "apron idle re-placed at the track ends (+-178, 265) and the corner (265, 265) facing in", corner);
});

it("F3 turnbuckle climb at c0 to perch 12092", () => {
  const s = setup({ x: 185, z: 185, yaw: 45 }, { x: -60, z: -60, yaw: 225 });
  place(s.a, 1, 185, 185, 45);
  s.pads[0].setInput("up", true);
  s.pads[0].setInput("right", true);
  s.pads[0].setInput("cDown", true);
  s.tick();
  expect(s.a.state).toBe(10);
  expect(distance(s.a.body!.position, ringGeometry.corners[0])).toBeCloseTo(56.6);
  const climbFile = s.a.body!.animation!.clip.file;
  const climb: ReturnType<typeof snapshot>[] = [snapshot(s.a, 0)];
  const length = clipDefinition(climbFile).length;
  for (let t = 1; t <= length; t++) { s.tick(); climb.push(snapshot(s.a, t)); }
  const perch: ReturnType<typeof snapshot>[] = [];
  for (let t = 1; t <= 30; t++) { s.tick(); perch.push(snapshot(s.a, t)); }
  expect(perch[0].file).toBe(12092);
  expect(perch[0].location).toBe(LOCATION.TURNBUCKLE);
  record("F3_climb", `climb ${climbFile} from the d0 = 56.6 anchor at c0`, climb);
  record("F3_perch", "perched 12092 at c0 (Run + C-Down held), 30 updates", perch);
});

it("F4 outside floor standing at (0, 0, 360) facing the ring and at the barricade approach", () => {
  const s = setup({ x: 0, z: 0, yaw: 0 }, { x: 0, z: 0, yaw: 0 });
  place(s.a, 2, 0, 360, 180);
  s.preview.motion.initializeFocus(s.match);
  const out: ReturnType<typeof snapshot>[] = [];
  for (let t = 1; t <= 30; t++) { s.tick(); out.push(snapshot(s.a, t)); }
  expect(s.a.body!.loc.bits).toBe(LOCATION.FLOOR);
  expect(s.a.body!.position.y).toBe(0);
  record("F4_floor", "standing on the outside floor at (0, 0, 360), yaw 180, 30 updates", out);
});

it("F5 whipped floor runner into the +x side barricade: state 21 wall crash 12005", () => {
  const s = setup({ x: 0, z: 0, yaw: 0 }, { x: 300, z: 60, yaw: 270 });
  place(s.b, 2, 330, 0, 90);
  place(s.a, 1, 0, 0, 90);
  s.preview.motion.prepareWhippedRun(s.b, s.a, s.match, null);
  s.match.setState(s.b, 3);
  const run: ReturnType<typeof snapshot>[] = [];
  for (let t = 1; t <= 60 && s.b.state === 3; t++) { s.tick(); run.push(snapshot(s.b, t)); }
  expect(s.b.state).toBe(21);
  const crash: ReturnType<typeof snapshot>[] = [];
  for (let t = 0; t < 40 && s.b.state === 21; t++) { crash.push(snapshot(s.b, t)); s.tick(); }
  expect(crash[0].file).toBe(12005);
  record("F5_run", "whipped run on the floor toward the x = +530 barricade", run.slice(-3));
  record("F5_crash", "state 21 wall crash (12005 then the roll follow-up), from the trigger update", crash);
});

it("writes the fixtures", () => {
  const geometry = {
    matHeight: ringGeometry.matHeight, corners: ringGeometry.corners,
    ropeWalls: ringGeometry.walls.map(w => ({ a: w.a, b: w.b, normal: w.normal, yMin: w.yMin, yMax: w.yMax })),
    floorWalls: ringGeometry.ringside!.walls.map(w => ({ a: w.a, b: w.b, normal: w.normal, yMin: w.yMin, yMax: w.yMax, type: w.type })),
    posts: ringGeometry.ringside!.posts, apron: ringGeometry.ringside!.apron,
    apronTrackCorner: rotate({ x: 265, y: 0, z: 265 }, 0),
  };
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ generator: "sim_fixtures.probe.ts", geometry, fixtures }) + "\n");
});
