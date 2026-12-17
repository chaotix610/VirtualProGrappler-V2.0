/**
 * Ground-strike prototype for the packet's engine probe and replay comparison (never imported by src/ or tests/).
 *
 * `installGroundStrikes(preview, options)` adds states 97/98 to one live StrikePreview at run time, the way
 * GROUND-STRIKES-SPEC's integration contract would: the B chooser (GS-D1/D2), the automatic window hit on the stored
 * target (GS-D3), the steered contact (GS-D4), the 12901-12906 and sitting reactions through the existing
 * Reactions.receiveLying / state 99 (GS-D5/D6), and the get-up ending through state 79 (GS-D8). `patchBodyPush()`
 * swaps Locomotion.prototype.physics for a version that leaves an attacker and the target under the strike out of
 * each other's body push (GS-D9). Nothing in src/ is edited; each piece reads the same public classes.
 */
import { availableAttack } from "../../../../src/game/combat/attackSelection";
import type { AttackMove } from "../../../../src/game/combat/attackSelection";
import { AnimationPlayer } from "../../../../src/game/combat/animation";
import type { AnimationClip, ClipLibrary } from "../../../../src/game/combat/animation";
import { combatCatalog } from "../../../../src/data/combat/catalog";
import { clipDefinition } from "../../../../src/data/combat/animations";
import { numericClip } from "../../../../src/data/combat/clips";
import { jointNames } from "../../../../src/data/combat/skeleton";
import type { StrikeClipLibrary } from "../../../../src/data/combat/strikeClips";
import type { AnimationTiming, MoveRecord } from "../../../../src/data/combat/types";
import { angleDifference, bearing, distance, rotate } from "../../../../src/game/combat/geometry";
import type { Vec2, Vec3 } from "../../../../src/game/combat/geometry";
import { BUTTON } from "../../../../src/game/combat/input/buttons";
import { LOCATION } from "../../../../src/game/combat/location";
import { Locomotion } from "../../../../src/game/combat/locomotion";
import type { Match } from "../../../../src/game/combat/Match";
import { hitFromBehind, inHitWindow, strikeDirection } from "../../../../src/game/combat/strikeGeometry";
import type { Wrestler } from "../../../../src/game/combat/Wrestler";
import type { StrikePreview } from "../../../../src/ui/combat/strikePreview";

export const STEER_CAP = 6;                                     // GS-D4, cm per update
const RANGE = { 97: 120, 98: 130 } as const;                    // nm-slot-map.csv 209-216
const FACING = { 97: 341 * 360 / 4096, 98: 512 * 360 / 4096 } as const;

export interface GroundTrigger {
  readonly tick: number;
  readonly wrestler: number;
  readonly control: string;
  readonly state: 97 | 98;
  readonly slot: number;
  readonly record: number;
  readonly distance: number;
  readonly facing: number;
  readonly targetState: number;
}
export interface GroundOutcome {
  readonly tick: number;
  readonly wrestler: number;
  readonly record: number;
  readonly hit: boolean;
  readonly file: number | null;
  readonly shift: number;
  readonly next: number;
}
export interface PrototypeOptions {
  /** "observe" records what would trigger and leaves the engine alone. */
  readonly mode: "observe" | "human" | "all";
  readonly steer?: boolean;
  readonly getUp?: boolean;
  readonly clips: ClipLibrary;
  /** Probe only: play this record instead of the moveset's. */
  readonly pick?: (slot: number) => AttackMove | null;
  readonly onTrigger?: (trigger: GroundTrigger) => void;
  readonly onOutcome?: (outcome: GroundOutcome) => void;
}

const LISTS: Readonly<Record<number, readonly number[]>> = { 20: [9, 11, 12, 17, 16, 19], 21: [8, 6, 7, 15, 13, 14] };
export function groundStrikeJoints(record: MoveRecord): readonly number[] {
  return [...new Set(record.strikePoints.flatMap(point => LISTS[point] ?? (point >= 1 && point <= 19 ? [point] : [])))];
}

/** GS-D5 / GS-D6. `standing`: the attacker's clip ends on his feet (end code 1 or 13). */
export function groundReactionFile(target: { faceDown: boolean; sitting: boolean }, standing: boolean, behind: boolean,
  baseDamage: number, health: number): number {
  if (target.sitting) {
    const flat = baseDamage >= 4;
    if (target.faceDown) return flat ? (behind ? 12230 : 12229) : (behind ? 12244 : 12243);
    return flat ? (behind ? 12205 : 12204) : (behind ? 12219 : 12218);
  }
  const kind = !standing || health >= 64 ? 0 : health >= 32 ? 1 : 2;
  return (target.faceDown ? 12904 : 12901) + kind;
}

export function groundStrikeSlot(state: 97 | 98, posture: { faceDown: boolean; sitting: boolean }): number {
  return (state === 97 ? (posture.sitting ? 213 : 209) : (posture.sitting ? 215 : 211)) + (posture.faceDown ? 1 : 0);
}

function nearestOnSegment(a: Vec2, b: Vec2, p: Vec2): Vec2 {
  const dx = b.x - a.x, dz = b.z - a.z, size = dx * dx + dz * dz;
  const k = size ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / size)) : 0;
  return { x: a.x + dx * k, z: a.z + dz * k };
}

/** The ten reactions VPG's catalog can already load, and the four that need proposed_data's rows. */
export const REACTIONS = [12901, 12902, 12903, 12904, 12905, 12906, 12204, 12218, 12229, 12243];
export const UNNAMED: Readonly<Record<number, { length: number; endCode: number }>> = {
  12205: { length: 26, endCode: 20 }, 12219: { length: 16, endCode: 44 },
  12230: { length: 18, endCode: 21 }, 12244: { length: 16, endCode: 45 },
};

/** Load the attack clips and all fourteen reactions into `base`; the four unnamed ones are read by path (facts.json). */
export async function withGroundClips(base: StrikeClipLibrary, facts: any, bytes: (path: string) => Promise<ArrayBuffer>): Promise<StrikeClipLibrary> {
  await base.load([...REACTIONS, ...Object.values<any>(facts.records).filter(r => r.reference_uses > 0).map(r => r.actor_file)]);
  const extra = new Map<number, AnimationClip>();
  for (const [file, timing] of Object.entries(UNNAMED)) {
    const entry = facts.unnamed_sitting_reactions[file];
    const definition = { ...clipDefinition(12204), file: Number(file), id: `unnamed-${file}`, path: `assets/animations/${entry.path}`,
      actorPath: null, playedHalfFrames: entry.played_half_frames, endTurn: 0, events: null, placement: null, ...timing };
    extra.set(Number(file), numericClip(await bytes(definition.path), definition as never, jointNames));
  }
  return { load: base.load, get: file => extra.get(file) ?? base.get(file) };
}

interface Instance {
  readonly target: Wrestler;
  readonly move: AttackMove;
  readonly timing: AnimationTiming;
  readonly turn: number;
  readonly step: Vec2;
  readonly shift: number;
  readonly begin: number;
  connected: boolean;
  file: number | null;
}

const exempt = new WeakMap<Wrestler, Wrestler>();   // attacker -> target while 97/98 plays

export function installGroundStrikes(preview: StrikePreview, options: PrototypeOptions) {
  const active = new WeakMap<Wrestler, Instance>(), { clips } = options, steer = options.steer ?? true;
  const motion = preview.motion as any, states = preview.motion.states, physics = (w: Wrestler, m: Match) => motion.physics(w, m);
  const valid = (w: Wrestler, t: Wrestler | null | undefined): t is Wrestler => Boolean(t?.body?.available && t.state === 49
    && t.posture.lying && !t.engagement && (t.body.loc.bits & w.body!.loc.bits));

  const choose = (w: Wrestler, match: Match, state: 97 | 98): { target: Wrestler; move: AttackMove } | null => {
    const b = w.body!, target = b.focus;
    if (w.engagement || !valid(w, target) || ![LOCATION.RING, LOCATION.FLOOR].includes(b.loc.bits as never)) return null;
    const to = target.body!.pelvis, gap = distance(b.pelvis, to);
    const facing = angleDifference(bearing({ x: to.x - b.pelvis.x, z: to.z - b.pelvis.z }), b.yaw);
    if (gap >= RANGE[state] || Math.abs(facing) >= FACING[state]) return null;
    const slot = groundStrikeSlot(state, target.posture);
    const move = options.pick?.(slot) ?? availableAttack(w.moveset!, slot, combatCatalog);
    if (!move) return null;
    options.onTrigger?.({ tick: match.tick, wrestler: w.index, control: w.control.kind, state, slot: move.slot, record: move.record.id,
      distance: gap, facing, targetState: target.state });
    return { target, move };
  };

  const start = (w: Wrestler, match: Match, state: 97 | 98): boolean => {
    const choice = choose(w, match, state);
    if (!choice || options.mode === "observe" || options.mode === "human" && w.control.kind !== "human") return false;
    const { target, move } = choice, b = w.body!, clip = clips.get(move.master.actorFile);
    const timing = combatCatalog.timings.get(clip.file)!, begin = Math.max(1, timing.windowBegin);
    const frame = (u: number) => clip.frames[Math.min(u, clip.playedHalfFrames)];
    const joints = target.body!.joints, aim = nearestOnSegment(joints[0], joints[2], b.position);
    const turn = steer ? angleDifference(bearing({ x: aim.x - b.position.x, z: aim.z - b.position.z }), b.yaw) / begin : 0;
    // Where the clip alone would put the strike at the first window update, with the turn spread over the approach.
    let x = b.position.x, z = b.position.z;
    for (let u = 1; u <= begin; u++) {
      const from = frame(u - 1)[0], to = frame(u)[0], d = rotate({ x: to.x - from.x, y: 0, z: to.z - from.z }, b.yaw + turn * u);
      x += d.x; z += d.z;
    }
    const at = frame(begin), first = frame(0)[0], points = groundStrikeJoints(move.record).map(j => at[j - 1]);
    const mean: Vec3 = { x: points.reduce((s, p) => s + p.x, 0) / points.length - at[0].x + first.x, y: 0,
      z: points.reduce((s, p) => s + p.z, 0) / points.length - at[0].z + first.z };
    const local = rotate(mean, b.yaw + turn * begin);
    let dx = aim.x - x - local.x, dz = aim.z - z - local.z;
    const size = Math.hypot(dx, dz), cap = STEER_CAP * begin;
    if (!steer) dx = dz = 0; else if (size > cap) { dx *= cap / size; dz *= cap / size; }
    active.set(w, { target, move, timing, turn, step: { x: dx / begin, z: dz / begin }, shift: steer ? Math.min(size, cap) : 0, begin, connected: false, file: null });
    exempt.set(w, target);
    match.setState(w, state);
    update(w, match, false);
    return true;
  };

  const update = (w: Wrestler, match: Match, capture = true): void => {
    const b = w.body!, s = active.get(w)!, player = b.animation!;
    if (capture) { b.previousPosition = { ...b.position }; b.previousYaw = b.yaw; }
    if (player.elapsed < s.begin) { b.yaw += s.turn; b.position.x += s.step.x; b.position.z += s.step.z; }
    const delta = rotate(player.advance(), b.yaw);
    b.position.x += delta.x; b.position.z += delta.z; w.frame = player.frame;
    if (!s.connected && inHitWindow(w.frame, s.timing.windowBegin, s.timing.windowEnd, player.clip.length) && valid(w, s.target)) {
      s.connected = true;
      const t = s.target, behind = hitFromBehind(t.body!.yaw, strikeDirection(b.yaw, b.pelvis, t.body!.pelvis, false));
      s.file = groundReactionFile(t.posture, [1, 13].includes(player.clip.endCode), behind, s.move.record.baseDamage,
        preview.condition.snapshot(t).health);
      preview.combat.reactions.receiveLying(w, t, s.move.record, s.move.slot, s.file, match);
      match.setState(w, w.state, 2);
    }
    if (!player.done) return;
    const code = player.clip.endCode;
    b.yaw += player.clip.endTurn;
    b.loc.applyCode(player.clip.locationCode ?? 0, b.position);
    w.setEndPosture(code);
    if (!s.connected) preview.spirit.change(w, s.move.record.diveMissSpirit);
    const next = (options.getUp ?? true) && (code === 2 || code >= 20 && code <= 47) ? 79 : 48;
    options.onOutcome?.({ tick: match.tick, wrestler: w.index, record: s.move.record.id, hit: s.connected, file: s.file, shift: s.shift, next });
    match.setState(w, next);
  };

  for (const [id, name] of [[97, "ground strike"], [98, "running ground strike"]] as const) {
    states.define({ id, name, parent: "Attacking.GroundStrikes",
      enter: w => { w.body!.animation = new AnimationPlayer(clips.get(active.get(w)!.move.master.actorFile), false, true); w.frame = 0; },
      update: (w, m) => { update(w, m); physics(w, m); },
      exit: w => { active.delete(w); exempt.delete(w); } });
  }
  const recovery = preview.recovery as any, original = recovery.options;
  recovery.options = { ...original, recoveryPlayback: (w: Wrestler, state: 79 | 153, m: Match) =>
    state === 79 && !w.posture.lying ? { file: 12157, loop: false, rootMotion: true } : original.recoveryPlayback(w, state, m) };

  const actions = motion.actions, B = (w: Wrestler) => Boolean((w.pad.down | w.pad.pressed) & BUTTON.B);
  preview.motion.setActions({ ...actions,
    standing: (w, m) => {
      // Same order as StrikeInput.standing: the corner taunt, guard (R) and grab (A) keep their priority.
      if (w.state === 1 && B(w) && !(w.pad.down & BUTTON.R) && !(w.pad.pressed & BUTTON.A) && start(w, m, 97)) return true;
      return actions.standing(w, m);
    },
    running: (w, m) => {
      if (w.state === 3 && B(w) && !(w.body!.run.bits & 0x20) && start(w, m, 98)) return true;
      return actions.running(w, m);
    } });
  return { active };
}

/** GS-D9: leave the other member of a live ground strike out of `others` in Locomotion.physics. Returns an undo. */
export function patchBodyPush(): () => void {
  const prototype = Locomotion.prototype as any, physics = prototype.physics;
  prototype.physics = function (w: Wrestler, match: Match, boundary?: unknown) {
    const partner = exempt.get(w) ?? match.wrestlers.find(other => exempt.get(other) === w);
    if (!partner) return physics.call(this, w, match, boundary);
    const view = Object.create(match, { wrestlers: { value: match.wrestlers.filter(other => other !== partner) } });
    return physics.call(this, w, view, boundary);
  };
  return () => { prototype.physics = physics; };
}
