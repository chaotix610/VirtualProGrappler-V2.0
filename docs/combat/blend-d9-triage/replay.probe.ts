// T3/T5 from the continuity packet recorder, adapted to the current per-model radii bootstrap.
import { mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { loadStrikeClips } from "@/data/combat/strikeClips";
import type { AnimationPlayer } from "@/game/combat/animation";
import type { Vec3 } from "@/game/combat/geometry";
import { MAT_HEIGHT } from "@/game/combat/location";
import { ringGeometry } from "@/data/combat/movement";
import { wallPush, wallSphere } from "@/game/combat/collision";
import { Engagement, type EngagementKind } from "@/game/combat/Engagement";
import { LOCATION } from "@/game/combat/location";
import { AnimationPlayer as Player } from "@/game/combat/animation";
import { Locomotion } from "@/game/combat/locomotion";
import type { Wrestler } from "@/game/combat/Wrestler";
import { VirtualPad, type VirtualInput } from "@/game/VirtualController";
import { createMatch, prepareMatch, type PreparedMatch } from "@/ui/combat/matchBootstrap";

const OUT = process.env.D9_REPLAY_OUT ?? join(tmpdir(), "vpg-d9-replay.json");
const HIT_RADII = "assets/characters/models/legacy/aki_man_2x.glb";
const roster = combatCatalog.wrestlers.slice(0, 4).map(row => ({...row, modelPath: HIT_RADII}));
const bytes = async (path: string) => {
  const data = await readFile(join(process.cwd(), path));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
};

let prepared: PreparedMatch;
beforeAll(async () => {
  prepared = await prepareMatch(roster, async movesets => ({
    clips: await loadStrikeClips(movesets, combatCatalog, bytes),
    radii: new Map([[HIT_RADII, await loadModelHitRadii(HIT_RADII, bytes)]]),
  }));
});

const playerIds = new WeakMap<AnimationPlayer, number>();
let nextPlayerId = 1;
const playerId = (p: AnimationPlayer) => {
  let id = playerIds.get(p);
  if (!id) { id = nextPlayerId++; playerIds.set(p, id); }
  return id;
};
const r = (v: number, k = 1e8) => Math.round(v * k) / k;
const v3 = (p: Readonly<Vec3>, k = 1e6) => [r(p.x, k), r(p.y, k), r(p.z, k)];

interface Frame {
  tick: number; state: number; step: number; frame: number; file: number; player: number; loop: boolean; rootMotion: boolean;
  snap: boolean; engagement: string | null; position: number[]; yaw: number; poseYaw: number; previousPoseYaw: number;
  pose: number[][]; channels: { pelvisRotation: number[]; rotations: number[][]; translations: number[][] } | null;
  snapPose?: number[][];
  snapChannels?: { pelvisRotation: number[]; rotations: number[][]; translations: number[][] } | null;
}

function scenario(seed = 42n, commonT5Delta = false) {
  const pads = roster.map(() => new VirtualPad());
  const rows = roster.map((row, index) => ({
    profile: row.profile, moveset: row.moveset, source: pads[index], modelPath: row.modelPath,
    setup: {
      position: { ...[{ x: -110, z: 110 }, { x: 110, z: 110 }, { x: -110, z: -110 }, { x: 110, z: -110 }][index], y: MAT_HEIGHT },
      yaw: 0, speed: (row.profile.parameters[0] ?? 2) as 1 | 2 | 3, movementStyle: 0,
    },
  }));
  const corrections: unknown[] = [];
  // Replay experiment for 100/101 only. In this fixture Austin never needs his
  // own wall push, so mirroring the receiver's result yields the common offset.
  const physics = Locomotion.prototype.physics;
  Locomotion.prototype.physics = function(w, m) {
    const b = w.body!, file = b.animation?.clip.file;
    if (file !== 15020 && file !== 15021) return physics.call(this,w,m);
    const x = b.position.x, z = b.position.z;
    physics.call(this,w,m);
    const delta = { x:b.position.x-x, z:b.position.z-z };
    if (Math.hypot(delta.x,delta.z) < 1e-9) return;
    corrections.push({tick:m.tick+1, file, frame:w.frame, delta, touched:[...b.loc.touched]});
    if (commonT5Delta && w.engagement) {
      const partner = w.engagement.actor === w ? w.engagement.receiver : w.engagement.actor;
      partner.body!.position.x += delta.x;
      partner.body!.position.z += delta.z;
    }
  };
  // StrikeCombat binds physics in its constructor. Restore the prototype
  // once the run has captured the scoped instrumentation.
  const { match, runtime } = (() => {
    try { return createMatch(prepared, rows, seed); }
    finally { Locomotion.prototype.physics = physics; }
  })();
  const seams: unknown[] = [];
  const prepareHold = runtime.mat.prepareHold.bind(runtime.mat);
  runtime.mat.prepareHold = (move,end,m) => {
    const begin = prepareHold(move,end,m);
    if (!begin || move.receiverClip.file !== 15021) return begin;
    return () => {
      const pair = [move.actor,move.receiver];
      const before = pair.map(w => ({position:v3(w.body!.position), frame:w.frame,
        joints:w.body!.joints}));
      begin();
      seams.push({tick:m.tick+1, members:pair.map((w,i) => {
        const body = w.body!, joints = body.joints;
        return {before:{position:before[i].position,frame:before[i].frame}, after:v3(body.position),
          maxJump:Math.max(...joints.map((j,k) => Math.hypot(j.x-before[i].joints[k].x,j.y-before[i].joints[k].y,j.z-before[i].joints[k].z))),
          ropeContact:ringGeometry.walls.filter(wall => wallPush(wallSphere(body.position,joints,0),wall)).map(wall=>wall.id)};
      })});
    };
  };
  const watched = [0, 1];
  const frames = new Map<number, Frame[]>(watched.map(i => [i, []]));
  const lastPose = new Map<number, readonly Vec3[]>();
  const log: string[] = [];
  const snapshot = (w: Wrestler, snap: boolean): Frame => {
    const b = w.body!, player = b.animation!, ch = b.poseChannels;
    const out: Frame = {
      tick: match.tick, state: w.state, step: w.step, frame: w.frame, file: player.clip.file, player: playerId(player),
      loop: player.loop, rootMotion: player.rootMotion, snap, engagement: w.engagement?.kind ?? null,
      position: v3(b.position), yaw: r(b.yaw), poseYaw: r(b.poseYaw), previousPoseYaw: r(b.previousPoseYaw),
      pose: b.pose.map(p => v3(p)),
      channels: ch ? {
        pelvisRotation: ch.pelvisRotation.map(q => r(q)),
        rotations: ch.rotations.map(q => q.map(c => r(c))),
        translations: ch.translations.map(t => v3(t, 1e9)),
      } : null,
    };
    if (snap) {
      const prev = b.previousPoseChannels;
      out.snapPose = b.previousPose.map(p => v3(p));
      out.snapChannels = prev ? {
        pelvisRotation: prev.pelvisRotation.map(q => r(q)),
        rotations: prev.rotations.map(q => q.map(c => r(c))),
        translations: prev.translations.map(t => v3(t, 1e9)),
      } : null;
    }
    return out;
  };
  const record = (initial = false) => {
    for (const i of watched) {
      const w = match.wrestlers[i];
      const snap = !initial && w.body!.previousPose !== lastPose.get(i);
      frames.get(i)!.push(snapshot(w, snap));
      lastPose.set(i, w.body!.pose);
    }
  };
  const describe = () => watched.map(i => {
    const w = match.wrestlers[i], b = w.body!;
    return `P${i + 1} s${w.state} ${b.animation!.clip.file}/${w.frame}`;
  }).join(" | ");
  record(true);
  const update = async () => {
    match.update();
    for (let guard = 0; runtime.loadingMove && guard < 400; guard++) await new Promise(res => setTimeout(res, 5));
    record();
    log.push(`t${match.tick} ${describe()}${runtime.handoffReason ? ` [gap: ${runtime.handoffReason}]` : ""}`);
  };
  const step = async (n = 1) => { for (let i = 0; i < n; i++) await update(); };
  const tap = async (pad: number, input: VirtualInput) => { pads[pad].setInput(input, true); pads[pad].setInput(input, false); await update(); };
  const hold = async (pad: number, inputs: VirtualInput[], n: number) => {
    for (const k of inputs) pads[pad].setInput(k, true);
    try { await step(n); } finally { for (const k of inputs) pads[pad].setInput(k, false); }
  };
  const state = (i: number) => match.wrestlers[i].state;
  const file = (i: number) => match.wrestlers[i].body!.animation!.clip.file;
  return { match, runtime, pads, frames, log, step, tap, hold, state, file, watched, corrections,seams };
}

type Scenario = ReturnType<typeof scenario>;
const recordings: Record<string, unknown> = {};
function save(name: string, note: string, s: Scenario) {
  recordings[name] = { note, log: s.log, corrections:s.corrections,seams:s.seams,
    frames: Object.fromEntries([...s.frames].map(([i, f]) => [`P${i + 1}`, f])) };
}

async function frontLockup(s: Scenario, { strong = false, reversal = false } = {}) {
  await s.hold(0, ["right"], strong ? 17 : 11);
  const contact = strong ? 20 : 13;
  if (strong) await s.hold(0, ["a"], 8);
  else await s.tap(0, "a");
  expect(s.state(0)).toBe(80);
  await s.step(contact - 1);
  expect([s.state(0), s.state(1), s.file(0), s.file(1)]).toEqual([81, 82, 11905, 11906]);
  for (let f = 1; f <= 6; f++) {
    if (reversal && f === 6) await s.tap(1, "r");
    else await s.step();
  }
}

it("T3 knockdown -> 49 lying 12877 -> two-phase 79 (12153 -> 12157) -> 48 -> 1", async () => {
  const s = scenario();
  await frontLockup(s, { strong: true });
  s.pads[0].setInput("down", true);
  await s.tap(0, "b");
  s.pads[0].setInput("down", false);
  await s.step(1);
  expect([s.file(0), s.file(1)]).toEqual([13539, 13540]);
  for (let i = 0; i < 300 && !(s.state(1) === 1); i++) await s.step();
  await s.step(4);
  save("T3_knockdown_getup", "strong front lock-up -> Rock move 13539/13540 -> Austin 49 -> 79 two-phase -> 48 -> 1", s);
});

it.each([false,true])("T5 reviewed clothesline counter, mirrored correction %s", async (commonT5Delta) => {
  const s = scenario(42n,commonT5Delta);
  await s.hold(0, ["right"], 21);
  s.pads[0].setInput("b", true);
  await s.step(7);
  s.pads[0].setInput("a", true);
  await s.step(1);
  s.pads[0].setInput("a", false);
  s.pads[0].setInput("b", false);
  expect([s.state(0), s.file(0)]).toEqual([35, 15030]);
  await s.step(14);
  s.pads[1].setInput("r", true);
  await s.step(2);
  s.pads[1].setInput("r", false);
  expect([s.state(0), s.state(1), s.file(0), s.file(1)]).toEqual([101, 100, 15021, 15020]);
  await s.step(34);
  expect([s.file(0), s.file(1)]).toEqual([15023, 15022]);
  for (let i = 0; i < 80 && !(s.state(0) === 1 && s.state(1) === 1) && !s.runtime.handoffReason; i++) await s.step();
  await s.step(4);
  save(commonT5Delta ? "T5_common_delta_experiment" : "T5_counter_15021_15023",
    "Rock strong A+B 15030 -> Austin R counter 15020/15021 -> hold 15022/15023", s);
});

const survey: unknown[] = [];
it("samples the current per-member collision primitive at paired poses", async () => {
  const cases: readonly [string, EngagementKind, number, number, number, number][] = [
    ["lock-up loop","lockup",81,82,11905,11906], ["lock-up release","lockup",81,82,11907,11908],
    ["corner loop","lockup",81,82,11913,11914], ["front move","move",85,86,13539,13540],
    ["strike counter","counter",100,101,15020,15021], ["grab counter","counter",108,109,11858,11859],
    ["ground setup","ground",70,71,12168,12520], ["ground drag","ground",70,71,12328,12329],
    ["submission","submission",72,73,15022,15023], ["pin hold shape","pin",74,75,12258,12259],
    ["pin cover","pin",68,69,12258,12259], ["pin release","pin",68,69,12262,12263],
    ["rollover","handling",54,55,12366,12367], ["whip","whip",11,12,11981,11982],
    ["tree of woe","option",62,63,12074,12075], ["shared apron","apron",134,135,13072,13073],
    ["ringside apron","apron",156,157,12912,12913], ["apron pair shape","move",85,86,11923,11924],
  ];
  await prepared.clips.load([...new Set(cases.flatMap(c => [c[4], c[5]]))]);
  const floorWall = ringGeometry.ringside!.walls.find(w => w.type !== 0x10)!;
  const floorX = (floorWall.a.x + floorWall.b.x) / 2;
  const floorZ = (floorWall.a.z + floorWall.b.z) / 2;
  const sites = [
    {id:"center", surface:LOCATION.RING,x:0,z:0,y:90},
    {id:"east rope",surface:LOCATION.RING,x:251,z:0,y:90},
    {id:"southeast corner",surface:LOCATION.RING,x:245,z:245,y:90},
    {id:"floor barrier",surface:LOCATION.FLOOR,x:floorX+floorWall.normal.x*12,z:floorZ+floorWall.normal.z*12,y:0},
    {id:"floor skirt",surface:LOCATION.FLOOR,x:275,z:0,y:0},
    {id:"apron",surface:LOCATION.APRON,x:281,z:0,y:90},
  ];
  for (const [name,kind,as,rs,af,rf] of cases) for (const site of sites) {
    const {match,runtime} = scenario();
    const [a,b,c,d] = match.wrestlers;
    c.body!.position.x = d.body!.position.x = -600;
    const pair = new Engagement(kind,a,b);
    const placement = combatCatalog.clip(rf).placement;
    for (const [index,w,state,file] of [[0,a,as,af],[1,b,rs,rf]] as const) {
      w.commitState(state,0);
      w.engagement = pair;
      const body = w.body!, clip = prepared.clips.get(file);
      body.animation = new Player(clip,false,true);
      body.animation.elapsed = Math.floor(clip.length/2);
      body.yaw = index ? placement?.yaw ?? 180 : 0;
      body.position = {x:site.x+(index ? placement?.translation.x ?? 0:0),
        z:site.z+(index ? placement?.translation.z ?? 55:0),y:site.y};
      body.previousPosition = {...body.position};
      body.loc.bits = site.surface;
    }
    const walls = site.surface === LOCATION.FLOOR ? ringGeometry.ringside!.walls : ringGeometry.walls;
    const members = [a,b].map(w => {
      const body = w.body!, before = {...body.position};
      const sphere = wallSphere(before,body.joints,0);
      const preContact = walls.filter(wall => (wall.location & body.loc.bits) && wallPush(sphere,wall)).map(wall=>wall.id);
      runtime.motion.physics(w,match);
      return {preContact,push:[r(body.position.x-before.x),r(body.position.z-before.z)],touched:[...body.loc.touched]};
    });
    survey.push({name,kind,states:[as,rs],site:site.id,members});
  }
});

it("writes the recordings", () => {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({
    generator: "docs/combat/blend-d9-triage/replay.probe.ts",
    units: { pose: "game units (cm), world", channels: "pelvisRotation = q_yaw(yaw) x r_clip(pelvis); rotations local; translations metres local" },
    hitRadii: HIT_RADII,
    geometry: {
      matHeight: ringGeometry.matHeight, corners: ringGeometry.corners,
      ropeWalls: ringGeometry.walls.map(w => ({ id: w.id, a: w.a, b: w.b, normal: w.normal, yMin: w.yMin, yMax: w.yMax, location: w.location })),
    },
    recordings,survey,
  }) + "\n");
  for (const [name, rec] of Object.entries(recordings)) console.log(`${name}: ${(rec as { log: string[] }).log.length} ticks`);
});
