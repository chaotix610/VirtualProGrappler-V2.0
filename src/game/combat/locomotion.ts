/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/locomotion.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Body, BodySetup } from "./body";
import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import { bodyPush, wallPush, wallSphere } from "./collision";
import { angleDifference, bearing, cornerApproach, distance, heading, length, rotate, turnToward, unit } from "./geometry";
import type { RingGeometry, Vec2, Wall } from "./geometry";
import { BUTTON, DPAD } from "./input/buttons";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import { StateRegistry } from "./stateRegistry";
import { STATE } from "./types";
import type { StateDef } from "./types";
import type { Wrestler } from "./Wrestler";

export interface MovementData {
  readonly toward: readonly number[];
  readonly away: readonly number[];
  readonly run: readonly number[];
  readonly turnLimit: number;
  readonly reboundIn: number;
  readonly reboundOut: number;
  readonly reboundAngle: number;
  readonly ropeStartTurn: number;
  readonly runnerCollisionDistance: number;
  readonly cornerRadii: readonly number[];
}
export interface LocomotionOptions {
  readonly data: MovementData;
  readonly geometry: RingGeometry;
  readonly clips: ClipLibrary;
  readonly opponents?: (wrestler: Wrestler, candidate: Wrestler) => boolean;
  readonly injury?: (wrestler: Wrestler) => { readonly limb: number | null; readonly stamina: number };
  /** Condition/timer integration, before state-1 input can start another action. */
  readonly standingUpdate?: (wrestler: Wrestler, match: Match) => void;
}
export interface LocomotionActions {
  standing?(w:Wrestler,match:Match):boolean;
  running?(w:Wrestler,match:Match):boolean;
  blockedCollision?(w:Wrestler):void;
}

export function speedLevel(speed: BodySetup["speed"], leg: number, special: boolean): number {
  const joint = special ? 50 : leg;
  if (speed === 1) return joint >= 10 ? 1 : 0;
  if (speed === 2) return joint >= 30 ? 2 : joint >= 10 ? 1 : 0;
  return joint >= 30 ? 3 : joint >= 10 ? 2 : 1;
}

export function dpadDirection(word: number): Vec2 {
  return { x: Number(Boolean(word & BUTTON.RIGHT)) - Number(Boolean(word & BUTTON.LEFT)),
    z: Number(Boolean(word & BUTTON.UP)) - Number(Boolean(word & BUTTON.DOWN)) };
}

export function diagonalCorner(direction: Vec2): number | null {
  if (!direction.x || !direction.z) return null;
  return direction.x > 0 ? (direction.z > 0 ? 0 : 1) : (direction.z < 0 ? 2 : 3);
}

/** MOVEMENT §3.3: preserve the direction; weight each axis speed by direction². */
export function walkingSpeed(direction: Vec2, gap: Vec2, toward: number, away: number): number {
  // UNVERIFIED: MOVEMENT §3.3: approved away-speed stand-in when an axis has no gap.
  const x = direction.x * gap.x > 0 ? toward : away;
  const z = direction.z * gap.z > 0 ? toward : away;
  return direction.x * direction.x * x + direction.z * direction.z * z;
}

/** Six locomotion leaves, with data injected rather than imported from research. */
export class Locomotion {
  readonly states = new StateRegistry();
  private readonly data: MovementData;
  private readonly geometry: RingGeometry;
  private readonly clips: ClipLibrary;
  private readonly opponents: (wrestler: Wrestler, candidate: Wrestler) => boolean;
  private readonly injury: (wrestler: Wrestler) => { readonly limb: number | null; readonly stamina: number };
  private actions:LocomotionActions={};
  // UNVERIFIED: MOVEMENT §5.1: exact minimum-radius states are untraced.
  // Approved milestone-2 stand-in: all six locomotion leaves have minimum 30.
  readonly minimumWallRadius = 30;

  constructor(options: LocomotionOptions) {
    this.data = options.data;
    this.geometry = options.geometry;
    this.clips = options.clips;
    this.opponents = options.opponents ?? ((w, candidate) => w !== candidate);
    this.injury = options.injury ?? (() => ({ limb: null, stamina: 50 }));
    this.define({ id: 1, name: "standing / walking", parent: "Control",
      enter: w => { const b = this.body(w); b.run.ropes = 0; this.play(w, this.standingIdleFile(w), true); },
      update: (w, m) => { options.standingUpdate?.(w, m); this.standing(w, m); } });
    this.define({ id: 2, name: "turning to face another wrestler", parent: "Control",
      enter: w => {
        const turn = this.body(w).turnDirection;
        if (turn === null) throw new Error("State 2 requires an explicit left/right turn");
        // UNVERIFIED: MOVEMENT §8: approved explicit-entry provisional rule. In engine yaw 11796 turns −90° and
        // 11795 +90° (the CSV lists them as +90°/−90°; see engineYaw), so a negative turn plays 11796.
        this.play(w, turn < 0 ? 11796 : 11795, false, true, true);
      },
      update: (w, m) => { if (this.advance(w)) { this.endTurn(w); this.body(w).turnDirection = null; m.setState(w, 1); } } });
    this.define({ id: 48, name: "back to stance", parent: "Control",
      // UNVERIFIED: MOVEMENT §8: provisional one-update 12519, then state 1.
      enter: w => this.play(w, 12519, false, false, true),
      update: (w, m) => { if (this.advance(w)) { this.endTurn(w); m.setState(w, 1); } } });
    this.define({ id: 3, name: "running", parent: "Moving.Running",
      enter: w => { if (!length(this.body(w).run.direction)) throw new Error("Use Locomotion.startRun to enter state 3"); this.play(w, this.body(w).movementStyle === 6 ? 11836 : 11835, false, false, true); },
      update: (w, m) => this.running(w, m) });
    this.define({ id: 4, name: "rebounding off the ropes", parent: "Moving.Running",
      enter: w => { this.body(w).run.ropes++; this.play(w, 11953, false, false, true); },
      update: (w, m) => this.rebound(w, m) });
    this.define({ id: 5, name: "running into each other", parent: "Moving.Running",
      // UNVERIFIED: MOVEMENT §4.6: approved first-variant collision clip.
      enter: w => this.play(w, 11860, false, true, true),
      update: (w, m) => {
        // UNVERIFIED: MOVEMENT §4.6: approved 45 updates -> 1, not the untraced 53 branch.
        if (this.advance(w)) { this.endTurn(w); m.setState(w, 1); }
      } });
  }

  initializeFocus(match: Match): void {
    for (const w of match.wrestlers) if (w.body) { this.focus(w, match, false); this.samplePose(w); }
  }

  setActions(actions:LocomotionActions):void {this.actions=actions;}

  // UNVERIFIED: MOVEMENT §3.7: shared pair translation using the attacker's existing walk rules.
  lockupWalkDelta(actor:Wrestler,receiver:Wrestler):Vec2 {
    const b=this.body(actor),direction=this.direction(b,dpadDirection(actor.pad.down));
    const level=speedLevel(b.speed,b.leg,b.special),target=this.body(receiver).pelvis,origin=b.pelvis;
    const speed=walkingSpeed(direction,{x:target.x-origin.x,z:target.z-origin.z},this.data.toward[level],this.data.away[level]);
    return {x:direction.x*speed,z:direction.z*speed};
  }

  faceFocus(w:Wrestler,match:Match,cycle=false):void {
    this.focus(w,match,cycle);
    const b=this.body(w);
    if(b.focus?.body)b.yaw=turnToward(b.yaw,bearing({x:b.focus.body.pelvis.x-b.pelvis.x,z:b.focus.body.pelvis.z-b.pelvis.z}),this.data.turnLimit);
  }

  /** Blueprint §2 step 4: immutable numeric poses for renderer interpolation. */
  samplePose(wrestler: Wrestler): void {
    const b = wrestler.body;
    if (!b?.animation) return;
    const pose = b.joints;
    b.previousPose = b.pose.length ? b.pose : pose;
    b.pose = pose;
  }

  turn(w: Wrestler, match: Match, direction: -1 | 1): void {
    this.body(w).turnDirection = direction;
    match.setState(w, STATE.TURNING);
  }

  inCorner(w: Wrestler): boolean {
    const b = this.body(w), corner = diagonalCorner(dpadDirection(w.pad.down));
    return corner !== null && Boolean(b.loc.bits & LOCATION.RING)
      && distance(b.pelvis, this.geometry.corners[corner]) <= this.data.cornerRadii[2];
  }

  startRun(w: Wrestler, match: Match): boolean {
    const b = this.body(w), input = dpadDirection(w.pad.down);
    const corner = diagonalCorner(input);
    if (corner !== null && distance(b.pelvis, this.geometry.corners[corner]) <= this.data.cornerRadii[2]) return false;
    const direction = length(input) ? this.direction(b, input) : b.focus?.body
      ? unit({ x: b.focus.body.pelvis.x - b.pelvis.x, z: b.focus.body.pelvis.z - b.pelvis.z }) : heading(b.yaw);
    if (!length(direction)) return false;
    b.run.direction = direction;
    b.run.corner = corner;
    b.run.bits = corner !== null ? 2 | 8 : length(input) ? 1 | 2 : 4;
    b.run.reboundsLeft = -1;
    b.run.startedAt = match.tick;
    const into = this.contactWalls(b).find(wall => this.headOn(direction, wall));
    const oldYaw = b.yaw;
    match.setState(w, STATE.RUNNING);
    if (into && corner === null) {
      b.run.reboundSide = into.side;
      b.run.turnFrom = oldYaw;
      b.run.timer = 0;
      match.setState(w, STATE.REBOUND, 5);
    } else b.yaw = bearing(direction);
    return true;
  }

  private define(definition: StateDef): void {
    const update = definition.update;
    this.states.define({ ...definition, update: (w, m) => {
      const b = this.body(w);
      if (b.loc.bits !== LOCATION.RING) throw new Error("Milestone 2 has complete geometry only for the ring; outside/apron movement is milestone 9");
      b.previousPosition = { ...b.position }; b.previousYaw = b.yaw;
      b.loc.touched = [];
      update(w, m);
      this.physics(w, m);
    } });
  }

  private body(w: Wrestler): Body {
    if (!w.body) throw new Error("Locomotion requires BodySetup");
    return w.body;
  }

  private standingIdleFile(w: Wrestler): number {
    const b = this.body(w), injury = this.injury(w);
    return injury.limb !== null && injury.stamina < 15 ? 11746 + injury.limb : 11737 + b.movementStyle;
  }

  private walkingFile(w: Wrestler, selected: number): number {
    const b = this.body(w), injury = this.injury(w);
    return injury.limb !== null && injury.stamina < 15 ? 11797 + 6 * injury.limb + selected : 11752 + 6 * b.movementStyle + selected;
  }

  private focus(w: Wrestler, match: Match, cycle: boolean): void {
    const b = this.body(w);
    const candidates = match.wrestlers.filter(candidate => candidate.body?.available && this.opponents(w, candidate))
      .sort((a, c) => distance(b.pelvis, a.body!.pelvis) - distance(b.pelvis, c.body!.pelvis) || a.index - c.index);
    const index = b.focus ? candidates.indexOf(b.focus) : -1;
    if (cycle || index < 0) b.focus = candidates[cycle && index >= 0 ? (index + 1) % candidates.length : 0] ?? null;
  }

  private direction(body: Body, input: Vec2): Vec2 {
    const corner = diagonalCorner(input);
    if (corner !== null && body.loc.bits & LOCATION.RING) {
      const point = cornerApproach(this.geometry.corners[corner], this.minimumWallRadius);
      return unit({ x: point.x - body.position.x, z: point.z - body.position.z });
    }
    return unit(input);
  }

  private standing(w: Wrestler, match: Match): void {
    const b = this.body(w);
    this.faceFocus(w,match,Boolean(w.pad.pressed&BUTTON.C_RIGHT));
    if (w.pad.pressed & BUTTON.C_DOWN && this.startRun(w, match)) {
      if (w.state === STATE.REBOUND) this.rebound(w, match);
      else this.running(w, match);
      return;
    }
    if(this.actions.standing?.(w,match))return;
    const direction = this.direction(b, dpadDirection(w.pad.down));
    if (!length(direction)) this.play(w, this.standingIdleFile(w), true);
    else {
      const gap = b.focus?.body ? { x: b.focus.body.pelvis.x - b.pelvis.x, z: b.focus.body.pelvis.z - b.pelvis.z } : { x: 0, z: 0 };
      const level = speedLevel(b.speed, b.leg, b.special);
      const speed = walkingSpeed(direction, gap, this.data.toward[level], this.data.away[level]);
      let step = speed;
      const corner = diagonalCorner(dpadDirection(w.pad.down));
      if (corner !== null) step = Math.min(step, distance(b.position, cornerApproach(this.geometry.corners[corner], this.minimumWallRadius)));
      b.position.x += direction.x * step; b.position.z += direction.z * step;
      // UNVERIFIED: MOVEMENT §3.4: approved nearest-angle clip selector and provisional side ordering.
      const angles = [0, 45, 90, 180, -45, -90];
      const delta = angleDifference(bearing(direction), b.yaw);
      const selected = angles.reduce((best, angle, index) => Math.abs(angleDifference(delta, angle)) < Math.abs(angleDifference(delta, angles[best])) ? index : best, 0);
      this.play(w, this.walkingFile(w, selected), true);
    }
    this.advance(w);
  }

  private stopPressed(w: Wrestler, match: Match): boolean {
    const b = this.body(w);
    if (!(b.run.bits & 0x20) && match.tick > b.run.startedAt && (w.pad.pressed & (DPAD | BUTTON.C_DOWN))) {
      match.setState(w, STATE.STANDING);
      return true;
    }
    return false;
  }

  private running(w: Wrestler, match: Match): void {
    if (this.stopPressed(w, match)) return;
    if(this.actions.running?.(w,match))return;
    const b = this.body(w);
    b.yaw = bearing(b.run.direction);
    const level = speedLevel(b.speed, b.leg, b.special);
    let step = this.data.run[level];
    if (b.run.corner !== null) {
      const point = cornerApproach(this.geometry.corners[b.run.corner], this.minimumWallRadius);
      const remaining = distance(b.position, point);
      step = Math.min(step, remaining);
      if (remaining <= this.data.run[level]) {
        b.position.x = point.x; b.position.z = point.z;
        // Corner climbing is installed in milestone 9; arrival itself is a plain stop.
        match.setState(w, STATE.STANDING);
        return;
      }
    }
    b.position.x += b.run.direction.x * step; b.position.z += b.run.direction.z * step;
    if (this.advance(w)) {
      this.endTurn(w);
      this.play(w, b.movementStyle <= 3 ? 11839 : 11840 + b.movementStyle - 4, true, false, true);
    }
    b.yaw = bearing(b.run.direction);
  }

  private rebound(w: Wrestler, match: Match): void {
    if (this.stopPressed(w, match)) return;
    const b = this.body(w), run = b.run;
    const outward = run.reboundSide * 90;
    if (w.step === 5) {
      run.timer++;
      b.yaw = run.turnFrom + angleDifference(outward, run.turnFrom) * run.timer / this.data.ropeStartTurn;
      if (run.timer >= this.data.ropeStartTurn) { b.yaw = outward; match.setState(w, 4, 0); this.play(w, 11953, false, false, true); }
      return;
    }
    if (w.step === 0) {
      b.yaw = outward;
      if (this.advance(w)) {
        match.setState(w, 4, 1);
        run.direction = heading(outward + 180);
        run.corner = null;
        run.bits = (run.bits & ~(4 | 0x20 | 0x80)) | 3;
        b.yaw = outward + 180;
        this.play(w, 11954, false, false, true);
      }
      return;
    }
    b.yaw = outward + 180;
    const speed = this.data.run[speedLevel(b.speed, b.leg, b.special)];
    b.position.x += run.direction.x * speed; b.position.z += run.direction.z * speed;
    if (this.advance(w)) {
      this.endTurn(w);
      match.setState(w, 3, 1);
      this.play(w, b.movementStyle <= 3 ? 11839 : 11840 + b.movementStyle - 4, true, false, true);
    }
    b.yaw = bearing(run.direction);
  }

  physics(w: Wrestler, match: Match): void {
    const b = this.body(w);
    b.loc.touched=[];
    // MOVE-SYSTEM §6.2: preserve placement within a pair; clear self-overlap after release.
    const others = match.wrestlers.filter(other => other !== w && other.body && (other.body.loc.bits & b.loc.bits) && (!w.engagement || other.engagement!==w.engagement));
    if (w.state === 3 || w.state === 4 && w.step === 1) {
      const otherRunner = others.find(other => (other.state === 3 || other.state === 4) && distance(b.pelvis, other.body!.pelvis) <= this.data.runnerCollisionDistance
        && Math.abs(angleDifference(bearing(b.run.direction), bearing(other.body!.run.direction))) >= 60);
      if (otherRunner) match.collideRunners(w, otherRunner);
      else {
        const guard=others.find(other=>[76,77].includes(other.state) && distance(b.pelvis,other.body!.pelvis)<=66);
        if(guard){match.runnerHitsGuard(w,guard);this.actions.blockedCollision?.(guard);}
        else if(others.some(other=>distance(b.pelvis,other.body!.pelvis)<=66))match.setState(w,1);
      }
    }
    const divisor=[7,34,35,36,37].includes(w.state)?2:4;
    const push = bodyPush(b.pelvis, others.map(other => ({ center: other.body!.pelvis, radius: 33, tieDirection: w.index < other.index ? -1 : 1 })), divisor);
    b.position.x += push.x; b.position.z += push.z;
    const partner = this.pairPartner(w);
    if (partner) this.pairWallPush(w, partner);
    else for (const wall of this.geometry.walls) {
      if (!(wall.location & b.loc.bits)) continue;
      const correction = wallPush(wallSphere(b.position, b.joints, this.wallRadius(w)), wall);
      if (correction) {
        b.position.x += correction.x; b.position.z += correction.z;
        b.loc.touch(wall.id);
      }
    }
    if (w.state === 3 && b.run.corner !== null) {
      // VPG corner-contact rule (MOVEMENT §§2.4, 5.1): animated bounds can
      // block the nominal approach point. Touching both adjacent ropes ends
      // the diagonal run, without a rebound or a collision animation.
      const sides=new Set(this.geometry.walls.filter(wall=>b.loc.touched.includes(wall.id)).map(wall=>wall.side));
      if (sides.has(b.run.corner) && sides.has((b.run.corner+1)%4)) {
        match.setState(w,1);
        // The new stance can have different bounds; keep that pose inside too.
        for (const wall of this.geometry.walls) {
          if (!(wall.location & b.loc.bits)) continue;
          const correction=wallPush(wallSphere(b.position,b.joints,this.minimumWallRadius),wall);
          if (correction) { b.position.x+=correction.x; b.position.z+=correction.z; b.loc.touch(wall.id); }
        }
      }
    }
    if (w.state === 3 && b.run.corner === null) {
      const wall = this.geometry.walls.find(wall => b.loc.touched.includes(wall.id) && this.headOn(b.run.direction, wall));
      if (wall) { b.run.reboundSide = wall.side; match.setState(w, 4); }
    }
    b.loc.updateSides(b.position, b.pelvis);
  }

  private wallRadius(w: Wrestler): number { return [1,2,3,4,5,48].includes(w.state) ? this.minimumWallRadius : 0; }

  /** The other member of w's engagement, if he is engaged with w and has a sampled body. */
  private pairPartner(w: Wrestler): Wrestler | null {
    const pair = w.engagement;
    if (!pair) return null;
    const other = pair.actor === w ? pair.receiver : pair.actor;
    return other !== w && other.engagement === pair && other.body?.animation ? other : null;
  }

  /**
   * An engaged pair leaves walls as a unit: each wall moves both members by the larger of their two corrections, so
   * the pair keeps its placement and both stay inside. Each member records the walls his own sphere touched, which rope
   * breaks and transits read.
   * UNVERIFIED: MOVEMENT §5.1 (drag source packet, decision 4, approved 2026-11-25).
   */
  private pairWallPush(w: Wrestler, partner: Wrestler): void {
    const members = [w, partner].map(m => ({ body: this.body(m), minimum: this.wallRadius(m) }));
    let moved = false;
    for (const wall of this.geometry.walls) {
      let push: Vec2 | null = null, size = 0;
      for (const { body, minimum } of members) {
        if (!(wall.location & body.loc.bits)) continue;
        const correction = wallPush(wallSphere(body.position, body.joints, minimum), wall);
        if (!correction) continue;
        body.loc.touch(wall.id);
        const amount = Math.hypot(correction.x, correction.z);
        if (!push || amount > size) { push = correction; size = amount; }
      }
      if (!push) continue;
      for (const { body } of members) { body.position.x += push.x; body.position.z += push.z; }
      moved = true;
    }
    if (moved) { const p = this.body(partner); p.loc.updateSides(p.position, p.pelvis); }
  }

  private contactWalls(body: Body): readonly Wall[] {
    const sphere = wallSphere(body.position, body.joints, this.minimumWallRadius);
    return this.geometry.walls.filter(wall => (wall.location & body.loc.bits) && wallPush(sphere, wall));
  }

  private headOn(direction: Vec2, wall: Wall): boolean {
    return -(direction.x * wall.normal.x + direction.z * wall.normal.z) >= Math.cos(this.data.reboundAngle * Math.PI / 180);
  }

  private play(w: Wrestler, file: number, loop: boolean, rootMotion = false, force = false): void {
    const b = this.body(w);
    if (force || !b.animation || b.animation.clip.file !== file || b.animation.loop !== loop || b.animation.rootMotion !== rootMotion) {
      b.animation = new AnimationPlayer(this.clips.get(file), loop, rootMotion);
      w.frame = 0;
    }
  }

  private advance(w: Wrestler): boolean {
    const b = this.body(w), animation = b.animation!;
    const delta = rotate(animation.advance(), b.yaw);
    b.position.x += delta.x; b.position.z += delta.z;
    w.frame = animation.frame;
    if (animation.loop && animation.frame === 0) b.yaw += animation.clip.endTurn;
    return animation.done;
  }

  private endTurn(w: Wrestler): void { this.body(w).yaw += this.body(w).animation!.clip.endTurn; }
}
