/**
 * Deterministic combat rule module. Teaching focus: how locomotion obstacle rules dispatch cleanly into
 * step-over (158) and running hurdle (159) with collision exclusion and path validation.
 * File: src/game/combat/stepOver.ts
 *
 * Step-over (158) and running hurdle (159) over a lying opponent
 * (PICKUP-AND-STEPOVER-SPEC PS-D10..PS-D15).
 */
import {
  CROSSING_MAX_LATERAL_CM,
  CROSSING_MAX_OFF_PERPENDICULAR_DEG,
  HURDLE_CROSSABLE_END_CODES,
  HURDLE_EXIT_EASE_CM,
  HURDLE_MIN_AHEAD_CM,
  HURDLE_POSE_EASE_CM,
  HURDLE_TRIGGER_CM,
  RUN_HURDLE_FILE,
  STEP_OVER_CROSSABLE_END_CODES,
  STEP_OVER_FILE,
  STEP_OVER_GLIDE_UPDATES,
  STEP_OVER_MIN_AHEAD_CM,
  STEP_OVER_POSE_EASE_CM,
  STEP_OVER_RANGE_CM,
  STEP_OVER_START_GAP_CM,
} from "../../data/combat/stepOver";
import { AnimationPlayer } from "./animation";
import type { AnimationClip, ClipLibrary } from "./animation";
import { floorWallPush, wallPush, wallSphere } from "./collision";
import { angleDifference, bearing, distance, heading, length, rotate } from "./geometry";
import type { RingGeometry, Vec2 } from "./geometry";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import type { StateRegistry } from "./stateRegistry";
import { inTransition } from "./transitions";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

export interface StepOverOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly geometry: RingGeometry;
  readonly minimumWallRadius: number;
  readonly getUpRemaining: (w: Wrestler) => number;
  readonly resumeRun: (w: Wrestler, match: Match) => void;
  readonly afterUpdate?: (w: Wrestler, match: Match) => void;
}

interface ActiveCrossing {
  readonly state: typeof STATE.STEP_OVER | typeof STATE.RUN_HURDLE;
  readonly target: Wrestler;
  readonly surface: number;
  readonly glide: Vec2 | null;
  updates: number;
}

/** VPG design: PICKUP-AND-STEPOVER-SPEC PS-D10. Null lastEndCode maps to canonical 46 (face up) / 47 (face down). */
export function lyingCode(w: Wrestler): number {
  return w.lastEndCode ?? (w.posture.faceDown ? 47 : 46);
}

/** VPG design: PICKUP-AND-STEPOVER-SPEC PS-D11. Remaining get-up floor accounting for max mash and entry tick. */
export function crossingMinGetUp(clipLength: number): number {
  return clipLength + Math.ceil(clipLength / 12) + 1;
}

function isPerpendicular(actorYaw: number, targetYaw: number): boolean {
  return Math.abs(Math.abs(angleDifference(targetYaw, actorYaw)) - 90) <= CROSSING_MAX_OFF_PERPENDICULAR_DEG;
}

function isCrossableBody(target: Wrestler, surface: number): boolean {
  return Boolean(
    target.body?.available
    && !target.engagement
    && target.state === STATE.LYING
    && target.posture.lying
    && !target.posture.sitting
    && !inTransition(target)
    && target.body.loc.bits === surface,
  );
}

export class StepOver {
  private readonly active = new WeakMap<Wrestler, ActiveCrossing>();

  constructor(private readonly options: StepOverOptions) {
    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D15.
    options.states.define({
      id: STATE.STEP_OVER,
      name: "stepping over a wrestler on the mat",
      parent: "Control.Approach",
      enter: w => {
        if (!this.active.get(w)) throw new Error("Enter state 158 through StepOver.stepOver");
      },
      update: (w, m) => this.update(w, m),
      exit: w => {
        this.active.delete(w);
      },
    });
    options.states.define({
      id: STATE.RUN_HURDLE,
      name: "running up to a wrestler on the mat",
      parent: "Moving.Running",
      enter: w => {
        if (!this.active.get(w)) throw new Error("Enter state 159 through StepOver.hurdle");
      },
      update: (w, m) => this.update(w, m),
      exit: w => {
        this.active.delete(w);
      },
    });
  }

  /** VPG design: PICKUP-AND-STEPOVER-SPEC PS-D11. The body excluded from collision while `w` crosses it. */
  crossing(w: Wrestler): Wrestler | null {
    return this.active.get(w)?.target ?? null;
  }

  /**
   * VPG design: PICKUP-AND-STEPOVER-SPEC PS-D11.
   * Returns true iff no sample of `file` played from `from` along `yaw` (including any 5-update glide)
   * touches an active arena wall or floor post.
   */
  pathClear(w: Wrestler, file: number, yaw: number, from: Vec2, glidePerUpdate?: Vec2): boolean {
    const b = w.body;
    if (!b) return false;
    let clip: AnimationClip;
    try {
      clip = this.options.clips.get(file);
    } catch {
      return false;
    }
    const first = rotate(clip.frames[0][0], yaw);
    const floor = b.loc.bits === LOCATION.FLOOR;
    const walls = floor ? (this.options.geometry.ringside?.walls ?? []) : this.options.geometry.walls;
    const posts = floor ? (this.options.geometry.ringside?.posts ?? []) : [];
    const glideUpdates = glidePerUpdate ? STEP_OVER_GLIDE_UPDATES : 0;
    let previous = { x: first.x, z: first.z };

    for (let k = 0; k < clip.frames.length; k++) {
      const frame = clip.frames[k];
      const applied = Math.min(k, glideUpdates);
      const shiftX = glidePerUpdate ? glidePerUpdate.x * applied : 0;
      const shiftZ = glidePerUpdate ? glidePerUpdate.z * applied : 0;
      const root = rotate(frame[0], yaw);
      const rootX = root.x + shiftX;
      const rootZ = root.z + shiftZ;
      const travel = { x: rootX - previous.x, z: rootZ - previous.z };
      previous = { x: rootX, z: rootZ };
      const joints = frame.map(joint => {
        const v = rotate(joint, yaw);
        return {
          x: from.x - first.x + shiftX + v.x,
          y: b.position.y + v.y,
          z: from.z - first.z + shiftZ + v.z,
        };
      });
      const sphere = wallSphere({ x: 0, y: b.position.y, z: 0 }, joints, 0);
      if (walls.some(wall => (wall.location & b.loc.bits) && (floor ? floorWallPush(sphere, wall, travel) : wallPush(sphere, wall)))) {
        return false;
      }
      if (floor) {
        const postSphere = wallSphere({ x: 0, y: b.position.y, z: 0 }, joints, this.options.minimumWallRadius);
        if (posts.some(post => distance(postSphere.center, post) < postSphere.radius)) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * VPG design: PICKUP-AND-STEPOVER-SPEC PS-D10, PS-D11.
   * Fresh neutral C-Down from standing enters 158 over an eligible lying body.
   */
  stepOver(w: Wrestler, match: Match): boolean {
    if (w.state !== STATE.STANDING || w.engagement || !w.body) return false;
    const a = w.body;
    const surface = a.loc.bits;
    if (surface !== LOCATION.RING && surface !== LOCATION.FLOOR) return false;

    const clip = this.tryClip(STEP_OVER_FILE);
    if (!clip) return false;
    const minGetUp = crossingMinGetUp(clip.length);

    const check = (candidate: Wrestler): { readonly target: Wrestler; readonly glide: Vec2 } | null => {
      if (candidate === w || !isCrossableBody(candidate, surface)) return null;
      if (!STEP_OVER_CROSSABLE_END_CODES.has(lyingCode(candidate))) return null;
      if (this.options.getUpRemaining(candidate) < minGetUp) return null;
      const t = candidate.body!;
      const gap = distance(a.pelvis, t.pelvis);
      if (!(gap < STEP_OVER_RANGE_CM)) return null;
      const local = rotate({ x: t.pelvis.x - a.pelvis.x, y: 0, z: t.pelvis.z - a.pelvis.z }, -a.yaw);
      if (local.z < STEP_OVER_MIN_AHEAD_CM || Math.abs(local.x) > CROSSING_MAX_LATERAL_CM) return null;
      if (!isPerpendicular(a.yaw, t.yaw)) return null;
      const forward = heading(a.yaw);
      const shiftPerUpdate = (local.z - STEP_OVER_START_GAP_CM) / STEP_OVER_GLIDE_UPDATES;
      const glide: Vec2 = { x: forward.x * shiftPerUpdate, z: forward.z * shiftPerUpdate };
      if (!this.pathClear(w, STEP_OVER_FILE, a.yaw, a.pelvis, glide)) return null;
      return { target: candidate, glide };
    };

    let chosen = a.focus ? check(a.focus) : null;
    if (!chosen) {
      const candidates = match.wrestlers
        .filter(candidate => candidate !== w && candidate !== a.focus && candidate.body?.available)
        .sort((x, y) => distance(a.pelvis, x.body!.pelvis) - distance(a.pelvis, y.body!.pelvis) || x.index - y.index);
      for (const candidate of candidates) {
        chosen = check(candidate);
        if (chosen) break;
      }
    }
    if (!chosen) return false;

    const keep = a.pelvis;
    const ease = a.preparePoseStepLimit(STEP_OVER_POSE_EASE_CM);
    this.active.set(w, {
      state: STATE.STEP_OVER,
      target: chosen.target,
      surface,
      glide: chosen.glide,
      updates: 0,
    });
    match.setState(w, STATE.STEP_OVER);
    a.animation = new AnimationPlayer(clip, false, true);
    w.frame = 0;
    a.rebasePelvis(keep);
    ease();
    return true;
  }

  /**
   * VPG design: PICKUP-AND-STEPOVER-SPEC PS-D12.
   * Voluntary running blocker within 66 cm enters 159 (hurdle) when eligible.
   */
  hurdle(w: Wrestler, body: Wrestler, match: Match): boolean {
    if (w.state !== STATE.RUNNING || w.step === 4 || w.engagement || !w.body) return false;
    const a = w.body;
    if ((a.run.bits & 0x20) || a.run.corner !== null || !length(a.run.direction)) return false;
    const surface = a.loc.bits;
    if (surface !== LOCATION.RING && surface !== LOCATION.FLOOR) return false;

    const clip = this.tryClip(RUN_HURDLE_FILE);
    if (!clip) return false;
    if (body === w || !isCrossableBody(body, surface)) return false;
    if (!HURDLE_CROSSABLE_END_CODES.has(lyingCode(body))) return false;
    if (this.options.getUpRemaining(body) < crossingMinGetUp(clip.length)) return false;

    const t = body.body!;
    const runYaw = bearing(a.run.direction);
    if (distance(a.pelvis, t.pelvis) > HURDLE_TRIGGER_CM) return false;
    const local = rotate({ x: t.pelvis.x - a.pelvis.x, y: 0, z: t.pelvis.z - a.pelvis.z }, -runYaw);
    if (local.z < HURDLE_MIN_AHEAD_CM || Math.abs(local.x) > CROSSING_MAX_LATERAL_CM) return false;
    if (!isPerpendicular(runYaw, t.yaw)) return false;
    if (!this.pathClear(w, RUN_HURDLE_FILE, runYaw, a.pelvis)) return false;

    const keep = a.pelvis;
    const ease = a.preparePoseStepLimit(HURDLE_POSE_EASE_CM);
    this.active.set(w, {
      state: STATE.RUN_HURDLE,
      target: body,
      surface,
      glide: null,
      updates: 0,
    });
    match.setState(w, STATE.RUN_HURDLE);
    a.yaw = runYaw;
    a.animation = new AnimationPlayer(clip, false, true);
    w.frame = 0;
    a.rebasePelvis(keep);
    ease();
    return true;
  }

  private update(w: Wrestler, match: Match): void {
    const active = this.active.get(w);
    if (!active) throw new Error("Missing crossing");
    const body = w.body!, player = body.animation!;

    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D11. Abort to eased 48 if target ceases to be crossable.
    if (!isCrossableBody(active.target, active.surface)) {
      const keep = body.pelvis;
      const ease = body.preparePoseStepLimit(
        active.state === STATE.STEP_OVER ? STEP_OVER_POSE_EASE_CM : HURDLE_EXIT_EASE_CM,
      );
      this.active.delete(w);
      match.setState(w, STATE.BACK_TO_STANCE);
      body.rebasePelvis(keep);
      ease();
      body.previousPosition = { ...body.position };
      body.previousYaw = body.yaw;
      this.options.afterUpdate?.(w, match);
      return;
    }

    body.previousPosition = { ...body.position };
    body.previousYaw = body.yaw;
    const delta = rotate(player.advance(), body.yaw);
    body.position.x += delta.x;
    body.position.z += delta.z;
    w.frame = player.frame;

    if (active.glide && active.updates < STEP_OVER_GLIDE_UPDATES) {
      body.position.x += active.glide.x;
      body.position.z += active.glide.z;
    }
    active.updates++;
    this.options.afterUpdate?.(w, match);

    if (!player.done) return;

    if (active.state === STATE.STEP_OVER) {
      const keep = body.pelvis;
      const ease = body.preparePoseStepLimit(STEP_OVER_POSE_EASE_CM);
      body.yaw += player.clip.endTurn;
      w.setEndPosture(player.clip.endCode);
      match.setState(w, STATE.BACK_TO_STANCE);
      body.rebasePelvis(keep);
      ease();
      body.previousPosition = { ...body.position };
      body.previousYaw = body.yaw;
    } else {
      // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D13. Resume state 3 on the run cycle from sample 0.
      this.options.resumeRun(w, match);
    }
  }

  private tryClip(file: number): AnimationClip | null {
    try {
      return this.options.clips.get(file);
    } catch {
      return null;
    }
  }
}
