/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/groundStrikes.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import {
  GROUND_STRIKE_WINDOW, groundReactionFile, groundStrikeNextState, groundStrikeSlot,
} from "../../data/combat/groundStrikes";
import type { ActiveMoveIdentity, AnimationTiming, MoveRecord } from "../../data/combat/types";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import { AnimationPlayer } from "./animation";
import type { AnimationClip, ClipLibrary } from "./animation";
import { angleDifference, bearing, distance, rotate } from "./geometry";
import type { Vec2, Vec3 } from "./geometry";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import type { Reactions } from "./reactions";
import type { StateRegistry } from "./stateRegistry";
import { diveStrikePoints, hitFromBehind, inHitWindow, strikeDirection } from "./strikeGeometry";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

// VPG design: GROUND-STRIKES-SPEC GS-D4. The glide toward the aim point is capped per approach update (cm).
export const GROUND_STRIKE_STEER_CAP = 6;
// MOVE-SYSTEM §10.1: hit types 2 / 4 look for candidates within 460 cm.
const GROUND_STRIKE_REACH = 460;
const groundStrikeStates = [[STATE.GROUND_STRIKE, "ground strike"], [STATE.RUNNING_GROUND_STRIKE, "running ground strike"]] as const;
type GroundStrikeState = typeof STATE.GROUND_STRIKE | typeof STATE.RUNNING_GROUND_STRIKE;

export interface GroundStrikeOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly catalog: AttackCatalog;
  readonly timings: ReadonlyMap<number, AnimationTiming>;
  readonly reactions: Reactions;
  /** Locomotion.physics. */
  readonly afterUpdate: (w: Wrestler, match: Match) => void;
  /** GS-D12: only these attackers may start 97 / 98. */
  readonly allowed: (w: Wrestler) => boolean;
  /** The target's health when the hit lands (GS-D5). */
  readonly health: (w: Wrestler) => number;
  /** GS-D7: the target's get-up clock when the hit lands. */
  readonly getUpRemaining: (w: Wrestler) => number;
  /** GS-D10: the record's missed-Spirit change. */
  readonly missSpirit: (w: Wrestler, amount: number) => void;
}

interface GroundStrikeInstance {
  readonly target: Wrestler;
  readonly move: AttackMove;
  readonly timing: AnimationTiming;
  /** GS-D4: updates 1..begin turn and glide toward the aim point. */
  readonly begin: number;
  readonly turn: number;
  readonly step: Vec2;
  connected: boolean;
}

/** GS-D4: the record's strike joints, with list bytes 20 / 21 expanded through diveStrikePoints and duplicates removed. */
export function groundStrikeJoints(record: MoveRecord): readonly number[] {
  const joints = record.strikePoints.flatMap(point => point === 20 || point === 21 ? diveStrikePoints(point)
    : Number.isInteger(point) && point >= 1 && point <= 19 ? [point] : []);
  return Object.freeze([...new Set(joints)]);
}

function nearestOnSegment(a: Vec2, b: Vec2, p: Vec2): Vec2 {
  const dx = b.x - a.x, dz = b.z - a.z, size = dx * dx + dz * dz;
  const k = size ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / size)) : 0;
  return { x: a.x + dx * k, z: a.z + dz * k };
}

export interface GroundStrikeSteering {
  /** Updates 1..begin turn and glide. */
  readonly begin: number;
  /** Degrees added to the yaw on each of those updates. */
  readonly turn: number;
  /** Centimetres added to the position on each of those updates (at most GROUND_STRIKE_STEER_CAP long). */
  readonly step: Readonly<Vec2>;
  /** The aim point A. */
  readonly aim: Readonly<Vec2>;
}

/**
 * VPG design: GROUND-STRIKES-SPEC GS-D4. Turn toward the aim point A (the point of the target's pelvis to upper-body
 * segment, joints 1 -> 3, nearest the attacker's position) over updates 1..begin, and glide so the strike joints'
 * centroid reaches A at update begin = max(1, t3), capped at GROUND_STRIKE_STEER_CAP per update.
 */
export function groundStrikeSteering(position: Vec2, yaw: number, target: readonly Vec3[], record: MoveRecord,
  clip: AnimationClip, windowBegin: number): GroundStrikeSteering {
  const begin = Math.max(1, windowBegin), aim = nearestOnSegment(target[0], target[2], position);
  const turn = angleDifference(bearing({ x: aim.x - position.x, z: aim.z - position.z }), yaw) / begin;
  const sample = (update: number) => clip.frames[Math.min(update, clip.playedHalfFrames)];
  // Where the clip alone puts the root at update begin, with the turn spread over the approach.
  let x = position.x, z = position.z;
  for (let update = 1; update <= begin; update++) {
    const from = sample(update - 1)[0], to = sample(update)[0];
    const delta = rotate({ x: to.x - from.x, y: 0, z: to.z - from.z }, yaw + turn * update);
    x += delta.x; z += delta.z;
  }
  const points = groundStrikeJoints(record);
  if (!points.length) return Object.freeze({ begin, turn, step: Object.freeze({ x: 0, z: 0 }), aim: Object.freeze(aim) });
  const at = sample(begin), first = sample(0)[0];
  const local = rotate({
    x: points.reduce((sum, joint) => sum + at[joint - 1].x, 0) / points.length - at[0].x + first.x, y: 0,
    z: points.reduce((sum, joint) => sum + at[joint - 1].z, 0) / points.length - at[0].z + first.z,
  }, yaw + turn * begin);
  let dx = aim.x - x - local.x, dz = aim.z - z - local.z;
  const size = Math.hypot(dx, dz), cap = GROUND_STRIKE_STEER_CAP * begin;
  if (size > cap) { dx *= cap / size; dz *= cap / size; }
  return Object.freeze({ begin, turn, step: Object.freeze({ x: dx / begin, z: dz / begin }), aim: Object.freeze(aim) });
}

/**
 * HFSM §6.1 / §6.2 ground strikes 97 / 98 (GROUND-STRIKES-SPEC GS-D1..D5, D8..D10, D12): a solo attack clip that
 * steers toward a lying opponent, hits automatically in its window and hands the target to state 99.
 */
export class GroundStrikes {
  private readonly active = new WeakMap<Wrestler, GroundStrikeInstance>();

  constructor(private readonly options: GroundStrikeOptions) {
    for (const [id, name] of groundStrikeStates) {
      options.states.define({ id, name, parent: "Attacking.GroundStrikes",
        enter: w => this.play(w),
        update: (w, m) => { this.update(w, m); options.afterUpdate(w, m); },
        // GS-D9: leaving 97 / 98 also ends the push exemption.
        exit: w => { this.active.delete(w); } });
    }
  }

  /** GS-D1: B in state 1 next to a lying focus. True when 97 started. */
  standing(w: Wrestler, match: Match): boolean { return this.start(w, match, STATE.GROUND_STRIKE); }

  /** GS-D2: B while running (never as the whipped runner) at a lying focus. True when 98 started. */
  running(w: Wrestler, match: Match): boolean { return this.start(w, match, STATE.RUNNING_GROUND_STRIKE); }

  /** GS-D9: true while either wrestler is the other's live 97 / 98 partner. */
  pushExempt(w: Wrestler, other: Wrestler): boolean {
    return this.partner(w) === other || this.partner(other) === w;
  }

  activeMove(w: Wrestler): ActiveMoveIdentity | null {
    const instance = this.active.get(w);
    if (!instance || !this.inGroundStrike(w)) return null;
    const { move } = instance;
    return Object.freeze({
      slot: move.slot, master: move.master.id, record: move.record.id,
      owner: w.index, ownerId: w.profile?.id ?? null,
      nextSlot: w.moveset?.continuations.get(move.slot) ?? null,
    });
  }

  private inGroundStrike(w: Wrestler): boolean {
    return w.state === STATE.GROUND_STRIKE || w.state === STATE.RUNNING_GROUND_STRIKE;
  }

  private partner(w: Wrestler): Wrestler | null {
    return this.inGroundStrike(w) ? this.active.get(w)?.target ?? null : null;
  }

  /** GS-D1 / GS-D3: a lying, unpaired wrestler in 49 or 99 that shares a location with the attacker. */
  private lyingTarget(w: Wrestler, target: Wrestler | null | undefined): target is Wrestler {
    return Boolean(target && target !== w && target.body?.available && (target.state === STATE.LYING || target.state === 99)
      && target.posture.lying && !target.engagement && (target.body.loc.bits & w.body!.loc.bits));
  }

  private choose(w: Wrestler, match: Match, state: GroundStrikeState): { target: Wrestler; move: AttackMove } | null {
    const b = w.body;
    if (!b || !w.moveset || w.engagement || match.wrestlers[w.index] !== w) return null;
    // VPG design: GROUND-STRIKES-SPEC GS-D12. The CPU stays frozen until its opt-in certificate exists.
    if (!this.options.allowed(w)) return null;
    if (w.state !== (state === STATE.GROUND_STRIKE ? STATE.STANDING : STATE.RUNNING)) return null;
    // VPG design: GROUND-STRIKES-SPEC GS-D2. Never as the whipped runner.
    if (state === STATE.RUNNING_GROUND_STRIKE && (b.run.bits & 0x20)) return null;
    // VPG design: GROUND-STRIKES-SPEC GS-D1. Not from the apron.
    if (b.loc.bits !== LOCATION.RING && b.loc.bits !== LOCATION.FLOOR) return null;
    const target = b.focus;
    if (!this.lyingTarget(w, target)) return null;
    // VPG design: GROUND-STRIKES-SPEC GS-D1/D2. nm-slot-map.csv range and facing limit.
    const limits = GROUND_STRIKE_WINDOW[state], to = target.body!.pelvis, from = b.pelvis;
    if (distance(from, to) >= limits.range) return null;
    const facing = angleDifference(bearing({ x: to.x - from.x, z: to.z - from.z }), b.yaw);
    if (Math.abs(facing) >= limits.facing * 360 / 4096) return null;
    const move = availableAttack(w.moveset, groundStrikeSlot(state, target.posture), this.options.catalog);
    return move ? { target, move } : null;
  }

  private start(w: Wrestler, match: Match, state: GroundStrikeState): boolean {
    const choice = this.choose(w, match, state);
    if (!choice) return false;
    const { target, move } = choice, file = move.master.actorFile;
    const timing = this.options.timings.get(file);
    if (!timing) throw new Error(`No ground strike timing for file ${file}`);
    // VPG design: GROUND-STRIKES-SPEC GS-D11. The clip is preloaded; a missing one is a code error, not a gap.
    const clip = this.options.clips.get(file);
    const { begin, turn, step } = groundStrikeSteering(w.body!.position, w.body!.yaw, target.body!.joints, move.record, clip, timing.windowBegin);
    this.active.set(w, { target, move, timing, begin, turn, step, connected: false });
    match.setState(w, state);
    this.update(w, match, false);
    return true;
  }

  private instance(w: Wrestler): GroundStrikeInstance {
    const instance = this.active.get(w);
    if (!instance) throw new Error(`State ${w.state} requires a selected ground strike`);
    return instance;
  }

  private play(w: Wrestler): void {
    w.body!.animation = new AnimationPlayer(this.options.clips.get(this.instance(w).move.master.actorFile), false, true);
    w.frame = 0;
  }

  /** VPG design: GROUND-STRIKES-SPEC GS-D3. Candidates in ascending player index; Singles has only the focus. */
  private candidate(w: Wrestler, match: Match): Wrestler | null {
    const from = w.body!.pelvis;
    return match.wrestlers.find(target => this.lyingTarget(w, target)
      && distance(from, target.body!.pelvis) <= GROUND_STRIKE_REACH) ?? null;
  }

  private update(w: Wrestler, match: Match, capturePrevious = true): void {
    const b = w.body!, instance = this.instance(w), player = b.animation!;
    if (capturePrevious) { b.previousPosition = { ...b.position }; b.previousYaw = b.yaw; }
    // VPG design: GROUND-STRIKES-SPEC GS-D4.
    if (player.elapsed < instance.begin) {
      b.yaw += instance.turn; b.position.x += instance.step.x; b.position.z += instance.step.z;
    }
    const delta = rotate(player.advance(), b.yaw);
    b.position.x += delta.x; b.position.z += delta.z; w.frame = player.frame;
    // VPG design: GROUND-STRIKES-SPEC GS-D3. Hit types 2 / 4 connect automatically in the window, without a joint test.
    if (!instance.connected && inHitWindow(w.frame, instance.timing.windowBegin, instance.timing.windowEnd, player.clip.length)) {
      const target = this.candidate(w, match);
      if (target) {
        instance.connected = true;
        const { record, slot } = instance.move, t = target.body!;
        const behind = hitFromBehind(t.yaw, strikeDirection(b.yaw, b.pelvis, t.pelvis));
        // VPG design: GROUND-STRIKES-SPEC GS-D5/D6.
        const file = groundReactionFile(target.posture, player.clip.endCode === 1 || player.clip.endCode === 13, behind,
          record.baseDamage, this.options.health(target));
        // VPG design: GROUND-STRIKES-SPEC GS-D7 (get-up floor) and GS-D13 (record effects through receiveLying; no pin,
        // guard or hit-count change).
        this.options.reactions.receiveLying(w, target, record, slot, file, match, { keepGetUp: this.options.getUpRemaining(target) });
        match.setState(w, w.state, 2);
      }
    }
    if (!player.done) return;
    const clip = player.clip, next = groundStrikeNextState(clip.endCode);
    match.states.get(next);
    b.yaw += clip.endTurn;
    b.loc.applyCode(clip.locationCode ?? 0, b.position);
    w.setEndPosture(clip.endCode);
    // VPG design: GROUND-STRIKES-SPEC GS-D10. A miss costs the record's missed-Spirit change; no self-damage, no miss clip.
    if (!instance.connected) this.options.missSpirit(w, instance.move.record.diveMissSpirit);
    // VPG design: GROUND-STRIKES-SPEC GS-D8.
    match.setState(w, next);
  }
}
