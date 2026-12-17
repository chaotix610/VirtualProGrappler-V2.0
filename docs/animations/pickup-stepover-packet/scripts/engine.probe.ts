/**
 * Pick-up / step-over packet engine probe (read-only: never edits src/, tests/ or data/).
 *
 * Runs the real StrikePreview, Match, Locomotion, Recovery, Grapples and Guard code.
 *   baseline : what R and Run do today near a downed opponent (no prototype installed);
 *   pickup   : a prototype of 56/57 with the packet's placements, lengths, end turns and end states;
 *   boundary : the same prototype beside the ropes, in a corner and on the floor, through the shared pair boundary;
 *   stepover : a prototype of 158 and 159 with root motion, with and without the downed wrestler's body push, at the
 *              ropes and back into 3 or 48.
 *
 * The prototype exists only in this file. It is evidence for docs/combat/PICKUP-AND-STEPOVER-SPEC.md, not engine code.
 */
import { readFile, writeFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { numericClip } from "@/data/combat/clips";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { loadStrikeClips } from "@/data/combat/strikeClips";
import type { StrikeClipLibrary } from "@/data/combat/strikeClips";
import { AnimationPlayer } from "@/game/combat/animation";
import type { AnimationClip } from "@/game/combat/animation";
import { angleDifference, bearing, distance, heading, rotate } from "@/game/combat/geometry";
import type { Vec2, Vec3 } from "@/game/combat/geometry";
import { BUTTON } from "@/game/combat/input/buttons";
import { Match } from "@/game/combat/Match";
import type { Wrestler } from "@/game/combat/Wrestler";
import { floorWallPush, wallPush, wallSphere } from "@/game/combat/collision";
import { ringGeometry } from "@/data/combat/movement";
import { StrikePreview } from "@/ui/combat/strikePreview";
import type { PadSnapshot } from "@/game/combat/input/inputWords";
import catalogJson from "#data/animations/animations.json";

interface Form { placement: [number[], number]; recorded_placement: [number[], number]; steps: Record<string, number> }
interface Measure {
  tree: Record<string, { face_down: boolean; long: Form; short: Form }>;
  pickup: Record<string, { endings: { form: string; ending: string; lengths: number[]; files: number[];
    actor: { fitted_end_turn_deg_engine: number }; receiver: { fitted_end_turn_deg_engine: number } }[] }>;
}

const repo = new URL("../../../../", import.meta.url);
const bytes = async (path: string) => {
  const b = await readFile(new URL(path, repo));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const roster = combatCatalog.wrestlers.slice(0, 2);
const round = (v: number, n = 1) => { const k = 10 ** n, x = Math.round(v * k) / k; return x === 0 ? 0 : x; };
const STANDING = Object.freeze({ lying: false, faceDown: false, sitting: false });
const LYING_FILE: Record<number, number> = { 44: 12202, 45: 12227, 46: 12520, 47: 12521 };
const jointNames = (catalogJson as unknown as { skeleton: { index: number; node: string }[] }).skeleton.map(j => j.node);
const byId = new Map((catalogJson as unknown as { animations: { id: string; path: string; samples: number }[] }).animations.map(a => [a.path, a]));

let clips: StrikeClipLibrary, radii: readonly number[], measure: Measure;
const local = new Map<number, AnimationClip>();

/** The proposed clock, end turn and end code of every pick-up file (PICKUP-AND-STEPOVER-SPEC §9). */
async function pickUpClips(): Promise<void> {
  const want = new Map<number, { length: number; endTurn: number; endCode: number }>();
  for (const [ap, row] of Object.entries(measure.tree)) for (const form of [row.long, row.short]) for (const [step, file] of Object.entries(form.steps)) {
    const ending = measure.pickup[ap].endings.find(e => e.files[0] === file);
    for (const o of [0, 1]) want.set(file + o, {
      length: -1, endTurn: ending ? (o ? ending.receiver : ending.actor).fitted_end_turn_deg_engine : 0,
      endCode: !ending ? 0 : step === "stand" ? (o ? 4 : 1) : step === "half" ? (o ? (row.face_down ? 45 : 44) : 1) : row.face_down ? 0 : o ? 1 : 3,
    });
  }
  const folder = "shared/ground/picking-up/";
  const { readdir } = await import("node:fs/promises");
  for (const name of (await readdir(new URL(`assets/animations/${folder}`, repo))).sort()) {
    const buffer = await bytes(`assets/animations/${folder}${name}`);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, new DataView(buffer).getUint32(12, true))));
    const file = Number(head.asset.extras.animation_file), meta = want.get(file);
    if (!meta) continue;
    const entry = byId.get(folder + name)!;
    local.set(file, numericClip(buffer, { file, id: entry.id, playedHalfFrames: entry.samples - 1, length: entry.samples - 1,
      endTurn: meta.endTurn, endCode: meta.endCode }, jointNames));
  }
}

beforeAll(async () => {
  measure = JSON.parse(await readFile(process.env.PROBE_MEASURE!, "utf8"));
  [clips, radii] = await Promise.all([loadStrikeClips(roster.map(w => w.moveset), combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: 0.01 }, bytes)]);
  await clips.load([11979, 11980]);
  await pickUpClips();
  expect(local.size).toBe(64);
});

const clipOf = (file: number) => local.get(file) ?? clips.get(file);

/** A pad whose buttons a test sets directly. */
class Pad {
  buttons = 0;
  private last = 0;
  sample(): PadSnapshot {
    const pressed = this.buttons & ~this.last;
    this.last = this.buttons;
    return { down: this.buttons, pressed, stick: { x: 0, y: 0 } };
  }
}

interface Rig { preview: StrikePreview; match: Match; a: Wrestler; b: Wrestler; pad: Pad }

function rig(options: { style?: number; speed?: 1 | 2 | 3; actor?: Vec2; target?: Vec2; yaw?: number; targetYaw?: number; code?: number; pose?: number; floor?: boolean } = {}): Rig {
  const preview = new StrikePreview(clips, () => radii, file => combatCatalog.clip(file).placement!, clips.load);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = [new Pad(), new Pad()], y = options.floor ? 0 : 90;
  const [a, b] = [0, 1].map(i => match.addWrestler({ source: pads[i] as never, ...roster[i], state: 1, regions: preview.regions,
    body: { position: { x: 0, y, z: i * 66 }, yaw: i * 180, speed: options.speed ?? 2, movementStyle: i ? 0 : options.style ?? 0 } }));
  preview.motion.initializeFocus(match);
  if (options.floor) for (const w of [a, b]) { w.body!.loc.applyCode(2, w.body!.position); }
  Object.assign(a.body!.position, options.actor ?? { x: 0, z: -90 });
  a.body!.yaw = options.yaw ?? 0;
  Object.assign(b.body!.position, options.target ?? { x: 0, z: 0 });
  b.body!.yaw = options.targetYaw ?? 0;
  b.setEndPosture(options.code ?? 46);
  match.setState(b, 49);
  if (options.pose) b.body!.animation = new AnimationPlayer(clips.get(options.pose), true, false);
  preview.timers.extendGetUp(b, 900);
  for (const w of [a, b]) { w.body!.previousPosition = { ...w.body!.position }; w.body!.previousYaw = w.body!.yaw; w.body!.commitPose(true); }
  return { preview, match, a, b, pad: pads[0] };
}

/** Moves a body so its pelvis, not its clip origin, stands at `to`. */
function pelvisAt(w: Wrestler, to: Vec2): void {
  w.body!.rebasePelvis(to);
  w.body!.previousPosition = { ...w.body!.position };
  w.body!.commitPose(true);
}

const maxStep = (from: readonly Vec3[], to: readonly Vec3[]) => Math.max(...to.map((j, i) => Math.hypot(j.x - from[i].x, j.y - from[i].y, j.z - from[i].z)));

// ------------------------------------------------------------------------------------------------- prototype 56/57

type Outcome = "stand" | "counter" | "half";
interface Steps { seams: { at: string; actor: number; receiver: number }[]; inside: [number, number] }

/** 56/57 as the spec describes them: an attacker who glides in the downed opponent's frame, three joined clips on one
 * clip origin, the shared pair boundary, and an ending that keeps both drawn pelvises. */
class PickUpProbe {
  readonly log: Steps = { seams: [], inside: [0, 0] };
  readonly push = { total: 0, max: 0, residual: 0 };
  finished: string | null = null;
  finishedAt = 0;
  getUp: number | null = null;
  updates = 0;
  private index = 0;
  private readonly files: number[];
  private readonly done: [boolean, boolean] = [false, false];
  private readonly ticks: [number, number] = [-1, -1];
  private readonly from: { x: number; z: number; yaw: number };
  private readonly to: { x: number; z: number; yaw: number };
  private readonly glide: number;
  private age = 0;
  private last: [readonly Vec3[], readonly Vec3[]];
  private event: string | null = null;

  constructor(private readonly r: Rig, ap: number, form: "long" | "short", readonly outcome: Outcome,
    private readonly options: { ease?: number; placement?: "recorded_placement"; noBoundary?: boolean; glide?: number } = {}) {
    const row = measure.tree[String(ap)], f = row[form], { a, b, match } = r;
    const [t, yaw] = options.placement ? f.recorded_placement : f.placement;
    this.files = (form === "short" ? ["lift", outcome] : outcome === "half" ? ["lift", "half"] : ["lift", "pull", outcome]).map(s => f.steps[s]);
    this.last = [a.body!.pose, b.body!.pose];
    const eases = options.ease ? [a, b].map(w => w.body!.preparePoseStepLimit(options.ease!)) : [];
    [a, b].forEach((w, i) => {
      const keep = w.body!.pelvis;
      w.body!.animation = new AnimationPlayer(clipOf(this.files[0] + i), false, false);
      w.body!.rebasePelvis(keep);
    });
    const A = a.body!, B = b.body!, ay = B.yaw - yaw, o = rotate({ x: t[0] * 100, y: 0, z: t[2] * 100 }, ay);
    this.from = { x: A.position.x - B.position.x, z: A.position.z - B.position.z, yaw: A.yaw };
    this.to = { x: -o.x, z: -o.z, yaw: ay };
    const move = Math.hypot(this.to.x - this.from.x, this.to.z - this.from.z);
    this.glide = options.glide ?? Math.max(4, Math.min(10, Math.ceil(move / 9)));
    for (const [id, name] of [[56, "picking up"], [57, "picked up"]] as const) {
      r.preview.motion.states.define({ id, name, parent: "Engaged.Handling", paired: true, update: (w, m) => this.update(w, m) });
    }
    match.pair("handling", a, 56, b, 57).move = null;
    eases.forEach(start => start());
    this.move = move;
  }
  readonly move: number;
  get glideUpdates(): number { return this.glide; }

  private update(w: Wrestler, match: Match): void {
    const { a, b, preview } = this.r, i = w === a ? 0 : 1, body = w.body!;
    if (this.finished || this.ticks[i] === match.tick) return;
    this.ticks[i] = match.tick;
    body.previousPosition = { ...body.position };
    body.previousYaw = body.yaw;
    if (!this.done[i]) {
      const player = body.animation!, d = rotate(player.advance(), body.yaw);
      body.position.x += d.x; body.position.z += d.z;
      w.frame = player.frame;
      this.done[i] = player.done;
    }
    if (i === 0 && this.age < this.glide) {
      const k = ++this.age / this.glide, B = b.body!.position;
      body.position.x = B.x + this.from.x + (this.to.x - this.from.x) * k;
      body.position.z = B.z + this.from.z + (this.to.z - this.from.z) * k;
      body.yaw = this.from.yaw + angleDifference(this.to.yaw, this.from.yaw) * k;
    }
    if (!this.options.noBoundary) {
      const before = { ...body.position };
      preview.motion.physics(w, match, "shared");
      if (i === 1) {
        const shift = Math.hypot(body.position.x - before.x, body.position.z - before.z);
        this.push.total += shift; this.push.max = Math.max(this.push.max, shift);
        this.push.residual = Math.max(this.push.residual, w.engagement!.boundaryResidual);
      }
    }
    if (!(this.done[0] && this.done[1] && this.ticks[0] === match.tick && this.ticks[1] === match.tick)) return;
    if (++this.index < this.files.length) {
      const first = this.index === 1;
      [a, b].forEach((m, k) => {
        const clip = clipOf(this.files[this.index] + k);
        // The lift plays in place, so its successor starts on the same origin; later steps carry the root already walked.
        m.body!.animation = first ? new AnimationPlayer(clip, false, true) : m.body!.animation!.continueWith(clip);
        m.frame = 0;
        this.done[k] = false;
      });
      this.event = this.index === 1 && this.files.length === 3 ? "lift -> pull" : `-> ${this.outcome}`;
      return;
    }
    this.finish(match);
  }

  private finish(match: Match): void {
    const { a, b, preview } = this.r, pair = a.engagement!;
    const ends = [a, b].map(w => w.body!.pelvis), codes = [a, b].map(w => w.body!.animation!.clip.endCode);
    for (const w of [a, b]) w.body!.yaw += w.body!.animation!.clip.endTurn;
    const down = codes[0] === 0;
    this.event = "end";
    if (down) {
      [a, b].forEach((w, i) => { w.body!.animation = new AnimationPlayer(clips.get(11909 + i), true, false); w.body!.rebasePelvis(ends[i]); w.posture = STANDING; });
      const start = preview.grapples.prepareLockup(a, b, { ...pair.hold, strong: false, back: true }, match, pair);
      if (start) start();
      this.finished = start ? "back hold 81/82" : "back hold refused";
    } else {
      const next = this.outcome === "stand" ? [48, 50] : this.outcome === "half" ? [48, 49] : [51, 48];
      a.posture = STANDING;
      if (this.outcome === "half") b.setEndPosture(codes[1]); else b.posture = STANDING;
      [a, b].forEach((w, i) => { if (next[i] === 50 || next[i] === 51) preview.timers.startStun(w, { type: 2 }); });
      match.release(pair, next[0], next[1]);
      this.finished = next.join("/");
      [a, b].forEach((w, i) => w.body!.rebasePelvis(ends[i]));
    }
    this.finishedAt = match.tick;
    this.getUp = preview.timers.snapshot(b).getUp;
    for (const w of [a, b]) { w.body!.previousPosition = { ...w.body!.position }; w.body!.previousYaw = w.body!.yaw; }
  }

  /** One match update plus the drawn joint step of both wrestlers, filed under the join it crosses (if any). */
  tick(): void {
    const { a, b, match } = this.r, first = this.updates === 0, running = !this.finished;
    this.event = null;
    match.update();
    this.updates++;
    const steps = [a, b].map((w, i) => round(maxStep(this.last[i], w.body!.pose)));
    this.last = [a.body!.pose, b.body!.pose];
    const at = first ? "start" : this.event;
    if (at) this.log.seams.push({ at, actor: steps[0], receiver: steps[1] });
    else if (running) this.log.inside = [Math.max(this.log.inside[0], steps[0]), Math.max(this.log.inside[1], steps[1])];
  }
}

/** Puts the attacker `gap` cm from the opponent's pelvis, at `bearingDeg` in the opponent's own frame, facing them. */
function besideTarget(r: Rig, gap: number, bearingDeg: number): void {
  const p = r.b.body!.pelvis, o = rotate({ x: 0, y: 0, z: gap }, r.b.body!.yaw + bearingDeg);
  r.a.body!.yaw = bearing({ x: -o.x, z: -o.z });
  pelvisAt(r.a, { x: p.x + o.x, z: p.z + o.z });
  r.a.body!.previousYaw = r.a.body!.yaw;
  r.a.body!.commitPose(true);
}

const after = (r: Rig) => {
  const A = r.a.body!, B = r.b.body!, d = { x: B.pelvis.x - A.pelvis.x, y: 0, z: B.pelvis.z - A.pelvis.z }, l = rotate(d, -A.yaw);
  return { pelvis_distance_cm: round(Math.hypot(d.x, d.z)), receiver_right_cm: round(l.x), receiver_ahead_cm: round(l.z),
    receiver_facing_relative_deg: round(angleDifference(B.yaw, A.yaw)) };
};

interface Shift { total: number; max: number; residual: number; jump: number }

/** How deep either body already sits inside a wall, a skirt, a barricade or a post (cm, summed). */
function startOverlap(r: Rig): number {
  let depth = 0;
  for (const w of [r.a, r.b]) {
    const b = w.body!, floor = b.loc.bits === 4, sphere = wallSphere(b.position, b.joints, 0);
    for (const wall of floor ? ringGeometry.ringside!.walls : ringGeometry.walls) {
      if (!(wall.location & b.loc.bits)) continue;
      const push = wallPush(sphere, wall);
      if (push) depth += Math.hypot(push.x, push.z);
    }
    if (floor) for (const post of ringGeometry.ringside!.posts) depth += Math.max(0, Math.max(sphere.radius, 30) - distance(sphere.center, post));
  }
  return depth;
}

// ------------------------------------------------------------------------------------------------- prototype 158/159

/** How the two wrestlers' body circles act on each other while one crosses the other. */
type Push = "none" | "runner only" | "both";
const free = (match: Match, w: Wrestler) => Object.create(match, { wrestlers: { value: [w] } }) as Match;

class CrossingProbe {
  wall = 0;
  startGap = 0;
  ended = false;
  updates = 0;
  readonly file: number;
  private readonly physics: StrikePreview["motion"]["physics"];
  private readonly push: Push;
  private glide: Vec2 | null = null;
  constructor(private readonly r: Rig, private readonly state: 158 | 159, private readonly options: { push?: Push; glideTo?: number; exit?: "loop" | "start"; ease?: number; exitEase?: number; auto?: boolean } = {}) {
    const { a, b, preview } = r, motion = preview.motion;
    this.file = state === 158 ? 11979 : 11980;
    this.push = options.push ?? "none";
    this.physics = motion.physics.bind(motion);
    motion.physics = (w, m, boundary) => {
      // The hook the spec asks for: a voluntary run that would be stopped at 66 by a downed wrestler hurdles instead.
      if (options.auto && w === a && a.state === 3 && !this.updates && distance(a.body!.pelvis, b.body!.pelvis) <= 66) { this.start(); return; }
      const crossing = a.state === state && !this.ended;
      const alone = crossing && (this.push === "none" || (this.push === "runner only" && w === b));
      this.physics(w, alone ? free(m, w) : m, boundary);
    };
    motion.states.define({ id: state, name: "over a downed wrestler", parent: state === 158 ? "Control.Approach" : "Moving.Running", update: (w, m) => this.update(w, m) });
  }
  start(): void {
    const { a, b, match } = this.r, body = a.body!, keep = body.pelvis;
    const ease = this.options.ease ? body.preparePoseStepLimit(this.options.ease) : null;
    match.setState(a, this.state);
    body.animation = new AnimationPlayer(clips.get(this.file), false, true);
    a.frame = 0;
    if (this.state === 159) body.yaw = bearing(body.run.direction);
    body.rebasePelvis(keep);
    ease?.();
    this.startGap = distance(keep, b.body!.pelvis);
    if (this.options.glideTo) {
      const f = heading(body.yaw), gap = this.options.glideTo - this.startGap;
      this.glide = { x: -f.x * gap / 5, z: -f.z * gap / 5 };
    }
    this.r.preview.timers.extendGetUp(b, clips.get(this.file).length);
  }
  private update(w: Wrestler, match: Match): void {
    const body = w.body!, player = body.animation!;
    body.previousPosition = { ...body.position }; body.previousYaw = body.yaw;
    const d = rotate(player.advance(), body.yaw);
    body.position.x += d.x; body.position.z += d.z;
    w.frame = player.frame;
    if (this.glide && this.updates < 5) { body.position.x += this.glide.x; body.position.z += this.glide.z; }
    this.updates++;
    const before = { ...body.position };
    this.r.preview.motion.physics(w, match);
    this.wall += Math.hypot(body.position.x - before.x, body.position.z - before.z);
    if (!player.done) return;
    const keep = body.pelvis, ease = this.options.exitEase ? body.preparePoseStepLimit(this.options.exitEase) : null;
    this.ended = true;
    if (this.state === 158) {
      body.yaw += player.clip.endTurn;
      w.setEndPosture(player.clip.endCode);
      match.setState(w, 48);
    } else {
      match.setState(w, 3);
      if (this.options.exit !== "start") body.animation = new AnimationPlayer(clips.get(body.movementStyle <= 3 ? 11839 : 11840 + body.movementStyle - 4), true, false);
    }
    body.rebasePelvis(keep);
    ease?.();
  }
}

/** The exact landing rule the spec proposes: would any sample of the clip, played from here, touch a wall or a post? */
function touchesAWall(w: Wrestler, file: number, yaw: number, from: Vec2): boolean {
  const clip = clips.get(file), first = rotate(clip.frames[0][0], yaw), floor = w.body!.loc.bits === 4;
  const walls = floor ? ringGeometry.ringside!.walls : ringGeometry.walls;
  let previous = first;
  return clip.frames.some(frame => {
    const root = rotate(frame[0], yaw);
    const travel = { x: root.x - previous.x, z: root.z - previous.z };
    previous = root;
    const joints = frame.map(j => { const v = rotate(j, yaw); return { x: from.x - first.x + v.x, y: w.body!.position.y + v.y, z: from.z - first.z + v.z }; });
    const sphere = wallSphere({ x: 0, y: w.body!.position.y, z: 0 }, joints, 0);
    return walls.some(wall => (wall.location & w.body!.loc.bits) && (floor ? floorWallPush(sphere, wall, travel) : wallPush(sphere, wall))) ||
      (floor && ringGeometry.ringside!.posts.some(post => distance(sphere.center, post) < Math.max(sphere.radius, 30)));
  });
}

// ------------------------------------------------------------------------------------------------- baseline

describe("pick-up and step-over packet probe", () => {
  const out: Record<string, unknown> = {};

  it("records the largest per-update joint step of ordinary play", () => {
    const rows: unknown[] = [];
    for (const style of [0, 4, 6]) {
      const steps: Record<string, number> = {};
      const r = rig({ style, target: { x: 0, z: 400 } });
      r.b.body!.available = false;
      let last = r.a.body!.pose;
      const step = (name: string, n: number, buttons: number) => {
        for (let i = 0; i < n; i++) {
          r.pad.buttons = buttons;
          r.match.update();
          steps[name] = Math.max(steps[name] ?? 0, round(maxStep(last, r.a.body!.pose)));
          last = r.a.body!.pose;
        }
      };
      step("idle", 20, 0);
      step("walk (D-pad up)", 20, BUTTON.UP);
      step("idle again", 10, 0);
      step("guard (R held)", 12, BUTTON.R);
      step("guard release", 14, 0);
      pelvisAt(r.a, { x: 0, z: -200 }); r.a.body!.yaw = 0; last = r.a.body!.pose;
      step("run start and run", 1, BUTTON.C_DOWN);
      step("run start and run", 24, 0);
      rows.push({ style, largest_joint_step_cm: steps, states_seen: r.a.state });
    }
    out.reference = rows;
  });

  it("records what R and Run do today near a downed opponent", () => {
    const guard: unknown[] = [], runs: unknown[] = [];
    for (const code of [44, 45, 46, 47]) for (const gap of [70, 85, 99, 130]) {
      const r = rig({ code });
      pelvisAt(r.b, { x: 0, z: 0 });
      pelvisAt(r.a, { x: 0, z: -gap });
      r.pad.buttons = BUTTON.R;
      const states: number[] = [];
      for (let u = 0; u < 30; u++) { if (u === 1) r.pad.buttons = 0; r.match.update(); states.push(r.a.state); }
      guard.push({ code, pelvis_gap_cm: gap, state_after_one_update: states[0], updates_in_76_after_a_one_update_tap: states.filter(s => s === 76).length, target_state: r.b.state });
    }
    for (const held of [true, false]) for (const gap of [60, 80, 95, 120, 160, 220]) {
      const r = rig({ actor: { x: 0, z: -gap } });
      pelvisAt(r.b, { x: 0, z: 0 });
      pelvisAt(r.a, { x: 0, z: -gap });
      r.pad.buttons = BUTTON.C_DOWN;
      const states: number[] = [];
      let stop: number | null = null;
      for (let u = 0; u < 40; u++) {
        if (u === 1 && !held) r.pad.buttons = 0;
        r.match.update();
        states.push(r.a.state);
        if (stop === null && states.includes(3) && r.a.state !== 3) stop = distance(r.a.body!.pelvis, r.b.body!.pelvis);
      }
      runs.push({ c_down: held ? "held" : "one update", pelvis_gap_cm: gap, first_state: states[0], updates_in_3: states.filter(s => s === 3).length,
        stop_distance_cm: stop === null ? null : round(stop), final_state: states.at(-1) });
    }
    out.baseline = { r_near_a_downed_opponent: guard, run_at_a_downed_opponent: runs };
  });

  it("plays the proposed pick-up through the real match", () => {
    const rows: unknown[] = [], entry: unknown[] = [], damage: unknown[] = [];
    const run = (code: number, side: 1 | -1, form: "long" | "short", outcome: Outcome, extra: { ease?: number; placement?: "recorded_placement"; pose?: number; gap?: number; bearing?: number; style?: number; glide?: number } = {}) => {
      const down = code === 45 || code === 47 || (extra.pose !== undefined && (extra.pose - 12877) % 2 === 1);
      const ap = down ? (side > 0 ? 3 : 4) : side > 0 ? 1 : 2;
      const r = rig({ code, pose: extra.pose, style: extra.style });
      besideTarget(r, extra.gap ?? 85, extra.bearing ?? side * 90);
      const p = new PickUpProbe(r, ap, form, outcome, { ease: 20, ...extra });
      while (!p.finished && p.updates < 120) p.tick();
      const states: number[][] = [];
      const at = after(r);
      const pose = [r.a.body!.animation!.clip.file, r.b.body!.animation!.clip.file];
      for (let i = 0; i < 12; i++) { states.push([r.a.state, r.b.state]); r.match.update(); }
      return { r, p, ap, row: { approach: ap, form, ending: outcome, finished: p.finished, updates: p.updates, glide_updates: p.glideUpdates, glide_cm: round(p.move),
        seams_max_joint_step_cm: p.log.seams, largest_step_inside_a_clip_cm: p.log.inside, next_files: pose, after: at, receiver_get_up_timer_at_the_end: p.getUp, states_12_updates_later: states.at(-1), gap: r.preview.handoffReason } };
    };
    for (const code of [46, 47, 44, 45]) for (const side of [1, -1] as const) {
      const form = code >= 46 ? "long" : "short";
      for (const outcome of (form === "long" ? ["stand", "counter", "half"] : ["stand", "counter"]) as Outcome[]) {
        rows.push(run(code, side, form, outcome).row);
        if (code === 45 || code === 47) if (outcome === "counter") rows.push({ ...run(code, side, form, outcome, { placement: "recorded_placement" }).row, placement: "recorded 2026-11-25" });
      }
    }
    for (const ease of [0, 20]) for (const style of [0, 4, 5, 6]) for (const gap of [66, 85, 99]) for (const b of [0, 30, 60, 90, 120, 150, 180]) {
      const { p } = run(46, 1, "long", "stand", { style, gap, bearing: b, ease });
      const start = p.log.seams[0];
      entry.push({ ease_limit_cm: ease || null, style, gap_cm: gap, bearing_from_head_to_feet_deg: b, glide_cm: round(p.move), glide_updates: p.glideUpdates, per_update_cm: round(p.move / p.glideUpdates), start_step_cm: start.actor,
        largest_attacker_step_in_lift_cm: p.log.inside[0] });
    }
    for (const ease of [0, 20]) for (let i = 0; i < 24; i++) {
      const { p } = run(i % 2 ? 47 : 46, 1, "long", "stand", { pose: 12877 + i, ease });
      damage.push({ end_code: 20 + i, pose_file: 12877 + i, ease_limit_cm: ease || null, start_step_cm: p.log.seams[0].receiver, finished: p.finished });
    }
    out.pickup = { endings: rows, entry, damage_pose_start: damage };
    expect(rows.every(row => (row as { finished: string | null }).finished)).toBe(true);
  });

  it("plays the pick-up beside ropes, corners, skirts and barricades", () => {
    const cases: { where: string; floor: boolean; at: Vec2[] }[] = [
      { where: "ring", floor: false, at: [-140, -70, 0, 70, 140].flatMap(x => [-140, -70, 0, 70, 140].map(z => ({ x, z }))) },
      { where: "floor", floor: true, at: [340, 380, 420, 460].flatMap(x => [-300, -200, -100, 0, 100, 200, 300].map(z => ({ x, z }))).concat([-300, -100, 0, 100, 300].flatMap(x => [350, 420, 470].map(z => ({ x, z })))) },
    ];
    const rows: Record<string, unknown>[] = [], worst: Record<string, unknown>[] = [];
    const touchedFreely = new Map<string, boolean>();
    for (const { where, floor, at } of cases) for (const boundary of [false, true]) {
      let runs = 0, pushed = 0, unfinished = 0, holdRefused = 0;
      const clear: Shift[] = [], overlapped: Shift[] = [];
      let startedInside = 0;
      const totals: number[] = [], steps: number[] = [], residuals: number[] = [], gaps: number[] = [];
      for (const spot of at) for (let yaw = 0; yaw < 360; yaw += 45) for (const side of [90, -90]) for (const [code, outcome] of [[46, "stand"], [46, "counter"], [47, "stand"], [47, "counter"]] as const) {
        const r = rig({ floor, target: spot, targetYaw: yaw, actor: { x: spot.x, z: spot.z }, code });
        besideTarget(r, 85, side);
        for (let i = 0; i < 12; i++) r.match.update(); // Let the ordinary boundaries settle both bodies first.
        const gap = distance(r.a.body!.pelvis, r.b.body!.pelvis);
        if (gap >= 100 || r.a.state !== 1 || r.b.state !== 49 || r.a.body!.loc.bits !== r.b.body!.loc.bits) continue;
        if (startOverlap(r) > 0.5) startedInside++;
        const key = `${where} ${spot.x} ${spot.z} ${yaw} ${side} ${code} ${outcome}`;
        const local = rotate({ x: r.a.body!.pelvis.x - r.b.body!.pelvis.x, y: 0, z: r.a.body!.pelvis.z - r.b.body!.pelvis.z }, -r.b.body!.yaw);
        const ap = code === 47 ? (local.x >= 0 ? 3 : 4) : local.x >= 0 ? 1 : 2;
        const p = new PickUpProbe(r, ap, "long", outcome, { noBoundary: !boundary });
        let touched = false;
        while (!p.finished && p.updates < 120) { p.tick(); if (!boundary && startOverlap(r) > 0.5) touched = true; }
        if (!boundary) touchedFreely.set(key, touched);
        const pathTouches = touchedFreely.get(key)!;
        // What the ordinary solo boundaries do on the first free updates (nothing, when the pair ended inside).
        const ends = [r.a, r.b].map(w => ({ ...w.body!.position }));
        for (let i = 0; i < 3; i++) r.match.update();
        const jump = p.finished === "48/50" || p.finished === "51/48" ? Math.max(...[r.a, r.b].map((w, i) => Math.hypot(w.body!.position.x - ends[i].x, w.body!.position.z - ends[i].z))) : 0;
        runs++;
        if (!p.finished) unfinished++;
        if (p.finished === "back hold refused") holdRefused++;
        if (p.push.total > 0.1) pushed++;
        totals.push(p.push.total); steps.push(p.push.max); residuals.push(p.push.residual); gaps.push(jump);
        (pathTouches ? overlapped : clear).push({ total: p.push.total, max: p.push.max, residual: p.push.residual, jump });
        if (boundary && pathTouches) worst.push({ where, spot: [spot.x, spot.z], target_yaw: yaw, approach: ap, outcome, finished: p.finished, pair_shift_cm: round(p.push.total), largest_shift_in_one_update_cm: round(p.push.max), residual_cm: round(p.push.residual) });
      }
      const stat = (v: number[]) => { const q = [...v].sort((x, y) => x - y); return { median: round(q[q.length >> 1]), p95: round(q[Math.floor(q.length * 0.95)]), max: round(q.at(-1)!) }; };
      const group = (v: Shift[]) => v.length ? { runs: v.length, runs_with_a_push: v.filter(x => x.total > 0.1).length, total_pair_shift_cm: stat(v.map(x => x.total)),
        largest_shift_in_one_update_cm: stat(v.map(x => x.max)), residual_penetration_cm: stat(v.map(x => x.residual)), solo_push_in_the_first_3_free_updates_cm: stat(v.map(x => x.jump)) } : null;
      rows.push({ where, pair_boundary: boundary ? "shared" : "none", runs, unfinished, back_hold_refused: holdRefused, runs_with_a_push: pushed,
        runs_starting_within_a_body_radius_of_a_solid: startedInside, free_path_clear: group(clear), free_path_touches_a_solid: group(overlapped) });
    }
    worst.sort((x, y) => (y.largest_shift_in_one_update_cm as number) - (x.largest_shift_in_one_update_cm as number) || JSON.stringify(x).localeCompare(JSON.stringify(y)));
    out.pickup_boundary = { summary: rows, worst: worst.slice(0, 12) };
  });

  it("steps over and hurdles through the real match", () => {
    const over: unknown[] = [], hurdle: unknown[] = [], ropes: unknown[] = [], floor: unknown[] = [];
    const stat = (v: number[]) => v.length ? [round(Math.min(...v)), round([...v].sort((x, y) => x - y)[v.length >> 1]), round(Math.max(...v))] : null;
    /** The opponent lies across the attacker's path (+z), pelvis at (0, z). */
    const across = (z: number, options: Parameters<typeof rig>[0] = {}) => {
      const r = rig({ code: 46, targetYaw: 90, ...options });
      pelvisAt(r.b, { x: 0, z });
      return r;
    };
    for (const [push, ease] of [["none", 0], ["none", 20], ["runner only", 0], ["both", 0]] as const) for (const gap of [67, 80, 95, 99]) {
      const r = across(0);
      pelvisAt(r.a, { x: 0, z: -gap });
      const h = new CrossingProbe(r, 158, { push, glideTo: 95, ease });
      let last = r.a.body!.pose, first = 0, endStep = 0, inside = 0;
      const states: number[] = [];
      h.start();
      for (let u = 0; u < 40; u++) {
        const was = h.ended;
        r.match.update();
        const step = maxStep(last, r.a.body!.pose); last = r.a.body!.pose;
        if (u === 0) first = step; else if (h.ended && !was) endStep = step; else if (!h.ended) inside = Math.max(inside, step);
        if (states.at(-1) !== r.a.state) states.push(r.a.state);
      }
      over.push({ body_push: push, pose_ease_limit_cm: ease || null, start_gap_cm: gap, updates_in_158: h.updates, start_step_cm: round(first), end_step_cm: round(endStep), largest_step_inside_cm: round(inside),
        lands_cm: { sideways: round(r.a.body!.pelvis.x), past_the_start_of_the_target: round(r.a.body!.pelvis.z) }, target_was_pushed_cm: round(Math.hypot(r.b.body!.pelvis.x, r.b.body!.pelvis.z)),
        facing_the_target_within_deg: round(Math.abs(angleDifference(r.a.body!.yaw, bearing({ x: r.b.body!.pelvis.x - r.a.body!.pelvis.x, z: r.b.body!.pelvis.z - r.a.body!.pelvis.z })))), states, target_state: r.b.state });
    }
    interface Case { style: number; speed: 1 | 2 | 3; push: Push; offset: number; exit: "loop" | "start"; ease?: number; exitEase?: number }
    const cases: Case[] = [];
    for (const style of [0, 4, 5, 6]) for (const speed of [1, 2, 3] as const) cases.push({ style, speed, push: "none", offset: 0, exit: "loop" });
    for (const push of ["runner only", "both"] as const) cases.push({ style: 0, speed: 2, push, offset: 0, exit: "loop" }, { style: 0, speed: 2, push, offset: 25, exit: "loop" });
    cases.push({ style: 0, speed: 2, push: "none", offset: 25, exit: "loop" }, { style: 0, speed: 2, push: "none", offset: 0, exit: "start" });
    for (const ease of [20, 30, 40, 50]) cases.push({ style: 0, speed: 2, push: "none", offset: 0, exit: "loop", ease });
    for (const style of [0, 6]) for (const speed of [1, 2, 3] as const) cases.push({ style, speed, push: "none", offset: 0, exit: "loop", ease: 30, exitEase: 30 });
    for (const c of cases) {
      const gaps: number[] = [], starts: number[] = [], inside: number[] = [], ends: number[] = [], next: number[] = [], past: number[] = [], drift: number[] = [], moved: number[] = [];
      const finals: Record<string, number> = {};
      for (let d = 130; d < 230; d += 5) {
        const r = across(0, { style: c.style, speed: c.speed });
        pelvisAt(r.a, { x: c.offset, z: -d });
        const h = new CrossingProbe(r, 159, { push: c.push, exit: c.exit, ease: c.ease, exitEase: c.exitEase, auto: true }), run = r.a.body!.run;
        Object.assign(run, { direction: { x: 0, z: 1 }, corner: null, bits: 4, startedAt: 0 });
        r.match.setState(r.a, 3);
        r.a.body!.commitPose(true);
        let last = r.a.body!.pose, endedAt = -1;
        const states: number[] = [];
        for (let u = 0; u < 70 && (endedAt < 0 || u < endedAt + 4); u++) {
          const before = h.updates, started = h.startGap > 0, ended = h.ended;
          r.match.update();
          const step = maxStep(last, r.a.body!.pose); last = r.a.body!.pose;
          if (!started && h.startGap > 0) { gaps.push(h.startGap); starts.push(step); }
          else if (h.ended && !ended) { ends.push(step); endedAt = u; past.push(r.a.body!.pelvis.z - r.b.body!.pelvis.z); drift.push(r.a.body!.pelvis.x - c.offset); moved.push(Math.hypot(r.b.body!.pelvis.x, r.b.body!.pelvis.z)); }
          else if (h.ended) next.push(step);
          else if (started && h.updates > before) inside.push(step);
          if (states.at(-1) !== r.a.state) states.push(r.a.state);
        }
        const key = states.join(" > ");
        finals[key] = (finals[key] ?? 0) + 1;
      }
      hurdle.push({ style: c.style, speed: c.speed, body_push: c.push, sideways_offset_cm: c.offset, back_to_running_with: c.exit === "loop" ? "run cycle, sample 0" : "state 3's one-shot run start", pose_ease_limit_cm: c.ease ?? null, exit_ease_limit_cm: c.exitEase ?? null,
        runs: starts.length, start_gap_cm: stat(gaps), start_step_cm: stat(starts), step_inside_cm: stat(inside), end_step_cm: stat(ends), next_3_updates_step_cm: stat(next), lands_past_target_cm: stat(past), drift_cm: stat(drift),
        target_pushed_cm: stat(moved), state_sequences: Object.fromEntries(Object.entries(finals).sort(([x], [y]) => x.localeCompare(y))) });
    }
    for (const state of [158, 159] as const) for (let room = 90; room <= 220; room += 5) {
      // The opponent lies along the +z ropes; the attacker crosses towards them. `room` = opponent's pelvis to the ropes.
      const gap = state === 158 ? 95 : 60, r = across(230 - room);
      pelvisAt(r.a, { x: 0, z: 230 - room - gap });
      const h = new CrossingProbe(r, state), z0 = r.b.body!.pelvis.z;
      const blocked = touchesAWall(r.a, h.file, 0, r.a.body!.pelvis);
      if (state === 159) { Object.assign(r.a.body!.run, { direction: { x: 0, z: 1 }, corner: null, bits: 4, startedAt: 0 }); r.match.setState(r.a, 3); }
      h.start();
      const states: number[] = [];
      let landing = 0;
      for (let u = 0; u < 50; u++) { const was = h.ended; r.match.update(); if (h.ended && !was) landing = r.a.body!.pelvis.z; if (states.at(-1) !== r.a.state) states.push(r.a.state); }
      ropes.push({ state, target_pelvis_to_ropes_cm: room, path_touches_a_wall: blocked, wall_push_during_the_clip_cm: round(h.wall), lands_past_target_cm: round(landing - z0), landing_to_ropes_cm: round(230 - landing), states });
    }
    expect((ropes as { path_touches_a_wall: boolean; wall_push_during_the_clip_cm: number }[]).every(row => row.path_touches_a_wall === row.wall_push_during_the_clip_cm > 0)).toBe(true);
    const floorSpots = [
      { name: "open side lane", x: 425, z: 0, yaw: 0 },
      { name: "entrance aisle", x: 0, z: 660, yaw: 0 },
      { name: "toward barricade", x: 440, z: 0, yaw: 90 },
      { name: "toward skirt", x: 360, z: 0, yaw: 270 },
      { name: "toward post", x: -337, z: 337, yaw: 135 },
      { name: "toward steps", x: 400, z: 400, yaw: 225 },
    ];
    for (const state of [158, 159] as const) for (const code of [46, 47]) for (const { name, x, z, yaw } of floorSpots) {
      const gap = state === 158 ? 95 : 60, dir = heading(yaw);
      const r = rig({ floor: true, yaw, targetYaw: yaw + 90, code });
      if (state === 159) {
        Object.assign(r.a.body!.run, { direction: dir, corner: null, bits: 4, startedAt: 0 });
        r.match.setState(r.a, 3);
      }
      pelvisAt(r.a, { x: x - gap * dir.x, z: z - gap * dir.z });
      pelvisAt(r.b, { x, z });
      const h = new CrossingProbe(r, state);
      const blocked = touchesAWall(r.a, h.file, yaw, r.a.body!.pelvis);
      h.start();
      while (!h.ended && h.updates < 30) r.match.update();
      expect(h.ended).toBe(true);
      floor.push({ name, state, code, start_gap_cm: gap, yaw, target_pelvis_cm: [x, z],
        path_touches_solid: blocked, wall_push_during_clip_cm: round(h.wall),
        target_moved_cm: round(distance(r.b.body!.pelvis, { x, z })) });
    }
    out.stepover = { over, hurdle, ropes, floor };
  });

  it("writes the results", async () => { await writeFile(process.env.PROBE_OUT!, JSON.stringify(out, null, 1) + "\n"); });
});
