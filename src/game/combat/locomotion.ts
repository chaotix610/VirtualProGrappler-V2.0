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
import { bodyPush, floorWallPush, wallPush, wallSphere } from "./collision";
import { angleDifference, bearing, cornerApproach, distance, heading, length, rotate, sideOf, turnToward, unit } from "./geometry";
import type { RingGeometry, Vec2, Wall } from "./geometry";
import { BUTTON, DPAD } from "./input/buttons";
import { HOLD_UPDATES } from "./input/inputWords";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import { REVERSAL_BUTTON_MASK, whipCounterChance } from "./reversalRules";
import { StateRegistry } from "./stateRegistry";
import { CORNER_STAGGER_STEP, STATE } from "./types";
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
  readonly apronWalk: number;
}
export interface LocomotionOptions {
  readonly data: MovementData;
  readonly geometry: RingGeometry;
  readonly clips: ClipLibrary;
  readonly opponents?: (wrestler: Wrestler, candidate: Wrestler) => boolean;
  readonly injury?: (wrestler: Wrestler) => { readonly limb: number | null; readonly stamina: number };
  /** Condition/timer integration, before state-1 input can start another action. */
  readonly standingUpdate?: (wrestler: Wrestler, match: Match) => void;
  readonly startPositionalStun?: (wrestler: Wrestler) => void;
  readonly positionalStunRemaining?: (wrestler: Wrestler) => number;
  readonly missingPosition?: (wrestler: Wrestler, gap: string) => void;
}
export interface LocomotionActions {
  standing?(w:Wrestler,match:Match):boolean;
  running?(w:Wrestler,match:Match):boolean;
  blockedCollision?(w:Wrestler):void;
}

export interface PositionalActions {
  climb?(w: Wrestler, match: Match, corner: number, apronSide?: number): boolean;
  apron?(w: Wrestler, match: Match): boolean;
  whipSpirit?(w: Wrestler): number;
  whipCornerAttack?(w: Wrestler, match: Match): boolean;
}

interface WhippedRun {
  readonly whipper: Wrestler;
  cornerChecked: boolean;
  ropeChecked: boolean;
}

interface Transit {
  readonly first: number;
  readonly tap?: number;
  readonly hold?: number;
  readonly pressTick: number;
  held: boolean;
}
interface PositionalStun {
  readonly alternate: boolean;
  hit?: () => boolean;
  stagger: boolean;
}
const RUN_DUCK_STEP = 4;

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

/** Locomotion and ring transit leaves, with geometry and playbacks injected. */
export class Locomotion {
  readonly states = new StateRegistry();
  private readonly data: MovementData;
  private readonly geometry: RingGeometry;
  private readonly clips: ClipLibrary;
  private readonly opponents: (wrestler: Wrestler, candidate: Wrestler) => boolean;
  private readonly injury: (wrestler: Wrestler) => { readonly limb: number | null; readonly stamina: number };
  private readonly transits = new WeakMap<Wrestler, Transit>();
  private readonly positionalStuns = new WeakMap<Wrestler, PositionalStun>();
  private readonly whips = new WeakMap<Wrestler, WhippedRun>();
  private readonly finishingWhip = new WeakSet<Wrestler>();
  private actions:LocomotionActions={};
  private positions: PositionalActions = {};
  // UNVERIFIED: MOVEMENT §5.1: exact minimum-radius states are untraced.
  // Approved milestone-2 stand-in: all six locomotion leaves have minimum 30.
  readonly minimumWallRadius = 30;

  constructor(private readonly options: LocomotionOptions) {
    this.data = options.data;
    this.geometry = options.geometry;
    this.clips = options.clips;
    this.opponents = options.opponents ?? ((w, candidate) => w !== candidate);
    this.injury = options.injury ?? (() => ({ limb: null, stamina: 50 }));
    this.define({ id: 1, name: "standing / walking", parent: "Control",
      enter: w => {
        const b = this.body(w);
        b.run.ropes = 0;
        b.run.bits &= ~0x20;
        b.run.strongWhip = b.run.whipAMark = false;
        this.whips.delete(w);
        this.alignApron(b);
        this.play(w, this.standingIdleFile(w), true);
      },
      update: (w, m) => { options.standingUpdate?.(w, m); this.standing(w, m); } });
    this.define({ id: 2, name: "turning to face another wrestler", parent: "Control",
      enter: w => {
        const turn = this.body(w).turnDirection;
        if (turn === null) throw new Error("State 2 requires an explicit left/right turn");
        // UNVERIFIED: MOVEMENT §8: approved explicit-entry provisional rule.
        this.play(w, turn < 0 ? 11796 : 11795, false, true, true);
      },
      update: (w, m) => { if (this.advance(w)) { this.endTurn(w); this.body(w).turnDirection = null; m.setState(w, 1); } } });
    this.define({ id: 48, name: "back to stance", parent: "Control",
      // UNVERIFIED: MOVEMENT §8: provisional one-update 12519, then state 1.
      enter: w => {
        if (this.finishingWhip.has(w)) w.frame = this.body(w).animation!.frame;
        else this.play(w, 12519, false, false, true);
      },
      update: (w, m) => {
        if (!this.advance(w)) return;
        this.endTurn(w);
        if (this.finishingWhip.delete(w)) this.play(w, 12519, false, false, true);
        else m.setState(w, 1);
      }, exit: w => this.finishingWhip.delete(w) });
    this.define({ id: 3, name: "running", parent: "Moving.Running",
      enter: w => {
        const b = this.body(w);
        if (!length(b.run.direction)) throw new Error("Use Locomotion.startRun to enter state 3");
        if (b.run.bits & 0x20) this.play(w, 11839, true, false, true);
        else this.play(w, b.movementStyle === 6 ? 11836 : 11835, false, false, true);
      },
      update: (w, m) => this.running(w, m) });
    this.define({ id: 4, name: "rebounding off the ropes", parent: "Moving.Running",
      enter: w => { this.body(w).run.ropes++; this.play(w, 11953, false, false, true); },
      update: (w, m) => this.rebound(w, m) });
    this.define({ id: 25, name: "whip corner stop and turn", parent: "Moving.Whipped",
      enter: w => this.play(w, 12055, false, true, true),
      update: (w, m) => {
        if (this.advance(w)) { this.endTurn(w); m.setState(w, STATE.BACK_TO_STANCE); }
      } });
    this.define({ id: 5, name: "running into each other", parent: "Moving.Running",
      // UNVERIFIED: MOVEMENT §4.6: approved first-variant collision clip.
      enter: w => this.play(w, 11860, false, true, true),
      update: (w, m) => {
        // UNVERIFIED: MOVEMENT §4.6: approved 45 updates -> 1, not the untraced 53 branch.
        if (this.advance(w)) { this.endTurn(w); m.setState(w, 1); }
      } });
    for (const [id, name] of [[STATE.LEAVE_RING, "leave the ring"], [STATE.ENTER_RING, "enter the ring"], [STATE.SLIDE_IN, "slide into the ring"]] as const) {
      this.define({ id, name, parent: "Moving.RingTransit",
        enter: w => {
          const plan = this.transits.get(w);
          if (!plan) throw new Error("Ring transit requires a contact route");
          this.play(w, plan.first, false, true, true);
        },
        update: (w, m) => this.transit(w, m),
        exit: w => this.transits.delete(w),
      });
    }
    for (const [id, name] of [[STATE.ROPE_LEAN, "leaning on the ropes"], [STATE.CORNER_STUCK, "stuck in the corner"]] as const) {
      this.define({ id, name, parent: "Stunned", enter: w => this.enterPositionalStun(w),
        update: (w, m) => this.positionalStun(w, m), exit: w => this.positionalStuns.delete(w) });
    }
    const gap = "over-the-top rope fall";
    this.states.define({ id: 112, name: gap, parent: "Moving.RingTransit", update: w => this.missingPosition(w, gap) });
  }

  initializeFocus(match: Match): void {
    for (const w of match.wrestlers) if (w.body) { this.focus(w, match, false); this.samplePose(w); }
  }

  setActions(actions:LocomotionActions):void {this.actions=actions;}
  setPositionalActions(actions: PositionalActions): void { this.positions = actions; }

  selectFocus(w: Wrestler, match: Match, cycle: boolean): void { this.focus(w, match, cycle); }

  prepareWhippedRun(w: Wrestler, whipper: Wrestler, match: Match, corner: number | null, strongWhip = false): void {
    const b = this.body(w);
    // The release hands off at the cycle origin with its existing heading.
    b.run.direction = heading(b.yaw);
    b.run.corner = corner;
    b.run.bits = 0x20 | (corner === null ? 4 : 2 | 8);
    b.run.ropes = 0;
    b.run.strongWhip = strongWhip;
    b.run.whipAMark = false;
    b.run.reboundsLeft = -1;
    b.run.startedAt = match.tick;
    this.whips.set(w, { whipper, cornerChecked: false, ropeChecked: false });
  }

  prepareWhipFollowThrough(w: Wrestler): void { this.finishingWhip.add(w); }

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
    if(b.loc.bits===LOCATION.APRON)return;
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
    if (b.loc.bits === LOCATION.APRON) return false;
    const corner = b.loc.bits === LOCATION.RING ? diagonalCorner(input) : null;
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
    if (into && corner === null && b.loc.bits === LOCATION.RING && !(w.pad.pressed & BUTTON.C_UP)) {
      b.run.reboundSide = into.side;
      b.run.turnFrom = oldYaw;
      b.run.timer = 0;
      match.setState(w, STATE.REBOUND, 5);
      this.play(w, 11958, false, false, true);
    } else b.yaw = bearing(direction);
    return true;
  }

  private define(definition: StateDef): void {
    const update = definition.update;
    this.states.define({ ...definition, update: (w, m) => {
      const b = this.body(w);
      b.previousPosition = { ...b.position }; b.previousYaw = b.yaw;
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
    // UNVERIFIED: Package H inc 1 apron stance.
    if (b.loc.bits === LOCATION.APRON) return 11745;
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
    if (this.standingTransit(w, match)) return;
    if (b.loc.bits === LOCATION.APRON) {
      if (this.positions.apron?.(w, match)) return;
      if (this.actions.standing?.(w, match)) return;
      const input = rotate({ ...dpadDirection(w.pad.down), y: 0 }, -b.loc.baseSide * 90);
      const along = Math.round(input.x);
      const delta = rotate({ x: along * this.data.apronWalk, y: 0, z: 0 }, b.loc.baseSide * 90);
      b.position.x += delta.x;
      b.position.z += delta.z;
      const track = this.geometry.ringside?.apron;
      const side = b.loc.baseSide;
      const local = rotate(b.position, -side * 90);
      if (track && along && Math.abs(local.x) >= track.limit && (w.pad.down & BUTTON.C_DOWN)
        && this.positions.climb?.(w, match, (side + (along < 0 ? 3 : 0)) % 4, side)) return;
      this.play(w, along ? this.walkingFile(w, along < 0 ? 2 : 5) : this.standingIdleFile(w), true);
      this.advance(w);
      return;
    }
    const corner = diagonalCorner(dpadDirection(w.pad.down));
    if ((w.pad.down & BUTTON.C_DOWN) && corner !== null && this.inCorner(w)
      && this.positions.climb?.(w, match, corner)) return;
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
      if (corner !== null && b.loc.bits === LOCATION.RING) step = Math.min(step, distance(b.position, cornerApproach(this.geometry.corners[corner], this.minimumWallRadius)));
      b.position.x += direction.x * step; b.position.z += direction.z * step;
      // UNVERIFIED: MOVEMENT §3.4: approved nearest-angle clip selector and provisional side ordering.
      const angles = [0, 45, 90, 180, -45, -90];
      const delta = angleDifference(bearing(direction), b.yaw);
      const selected = angles.reduce((best, angle, index) => Math.abs(angleDifference(delta, angle)) < Math.abs(angleDifference(delta, angles[best])) ? index : best, 0);
      this.play(w, this.walkingFile(w, selected), true);
    }
    this.advance(w);
  }

  private alignApron(b: Body): void {
    const track = this.geometry.ringside?.apron;
    if (b.loc.bits !== LOCATION.APRON || !track) return;
    const side = sideOf(b.position), yaw = side * 90;
    const local = rotate(b.position, -yaw);
    const point = rotate({ ...local, x: Math.max(-track.limit, Math.min(track.limit, local.x)), z: track.radial }, yaw);
    Object.assign(b.position, point);
    b.yaw = yaw + 180;
    b.loc.baseSide = side;
  }

  private standingTransit(w: Wrestler, match: Match): boolean {
    if (!(w.pad.pressed & BUTTON.C_UP)) return false;
    const b = this.body(w), input = dpadDirection(w.pad.down);
    if (b.loc.bits === LOCATION.APRON) {
      this.alignApron(b);
      const yaw = b.loc.baseSide * 90, track = this.geometry.ringside?.apron;
      if (!track) return false;
      const local = rotate(b.position, -yaw);
      const direction = rotate({ ...input, y: 0 }, -yaw);
      const corner = (b.loc.baseSide + Number(local.x < 0) * 3) % 4;
      if (corner % 2 === 0 && Math.abs(local.x) > track.stepTrigger && local.x * direction.x > 0) {
        this.missingPosition(w, "apron step transit");
        return true;
      }
      const radial = Math.round(direction.z);
      if (radial) this.startTransit(w, match, radial > 0 ? STATE.LEAVE_RING : STATE.ENTER_RING, yaw + 180, radial > 0 ? 12128 : 12122);
      return radial !== 0;
    }
    const wall = this.contactWalls(b).find(wall => input.x * wall.normal.x + input.z * wall.normal.z < 0);
    if (!wall) return false;
    if (b.loc.bits === LOCATION.RING) this.startTransit(w, match, STATE.LEAVE_RING, wall.side * 90, 12109, 12110, 12111);
    else if (this.climbableSkirt(wall, b)) this.startTransit(w, match, STATE.ENTER_RING, wall.side * 90 + 180, 12119, 12120, 12121);
    else if (wall.type === 0x10) return false;
    else if (wall.flags === 0x28 || wall.flags === 0x1D9) this.missingPosition(w, wall.flags === 0x28 ? "floor step transit" : "announce-table transit");
    else return false;
    return true;
  }

  // UNVERIFIED: MOVEMENT §6.2. The source selector for the 121xx kinds is open.
  private startTransit(w: Wrestler, match: Match, state: number, yaw: number, first: number, tap?: number, hold?: number): void {
    this.transits.set(w, { first, tap, hold, pressTick: match.tick, held: false });
    this.body(w).yaw = yaw;
    match.setState(w, state);
  }

  private transit(w: Wrestler, match: Match): void {
    const b = this.body(w), plan = this.transits.get(w)!;
    if (plan.hold && match.tick === plan.pressTick + HOLD_UPDATES - 1) {
      plan.held = w.pad.heldUpdates(BUTTON.C_UP) >= HOLD_UPDATES;
    }
    if (!this.advance(w)) return;
    if (w.step === 0 && plan.tap !== undefined) {
      this.continuePlayback(w, plan.held ? plan.hold! : plan.tap);
      match.setState(w, w.state, 1);
      return;
    }
    this.endTurn(w);
    b.loc.applyCode(b.animation!.clip.locationCode ?? 0, b.position);
    const corner = diagonalCorner(b.run.direction);
    if (w.state === STATE.SLIDE_IN && (w.pad.down & BUTTON.C_DOWN) && corner !== null) {
      const aim = cornerApproach(this.geometry.corners[corner], this.minimumWallRadius);
      b.run.corner = corner;
      b.run.bits = 2 | 8;
      b.run.direction = unit({ x: aim.x - b.position.x, z: aim.z - b.position.z });
      b.yaw = bearing(b.run.direction);
      match.setState(w, STATE.RUNNING);
    } else {
      match.setState(w, b.loc.bits === LOCATION.APRON ? STATE.STANDING : STATE.BACK_TO_STANCE);
    }
  }

  private continuePlayback(w: Wrestler, file: number): void {
    const b = this.body(w);
    b.animation = b.animation!.continueWith(this.clips.get(file));
    w.frame = 0;
  }

  // UNVERIFIED: Package H inc 1 running-L stand-in.
  prepareRunningDuck(w: Wrestler, match: Match): (() => void) | null {
    const b = this.body(w);
    if (w.state !== STATE.RUNNING || w.step === RUN_DUCK_STEP || b.run.bits & 0x20) return null;
    this.clips.get(11850);
    this.clips.get(11851);
    return () => {
      b.yaw = bearing(b.run.direction);
      match.setState(w, STATE.RUNNING, RUN_DUCK_STEP);
      this.play(w, 11850, false, true, true);
    };
  }

  private runningDuck(w: Wrestler, match: Match): void {
    const done = this.advance(w);
    if (this.body(w).animation!.clip.file === 11850 && w.frame === 10) this.continuePlayback(w, 11851);
    else if (done) {
      this.endTurn(w);
      match.setState(w, STATE.BACK_TO_STANCE);
    }
  }

  private missingPosition(w: Wrestler, gap: string): void {
    this.options.missingPosition?.(w, gap);
  }

  private enterPositionalStun(w: Wrestler): void {
    const b = this.body(w), lean = w.state === STATE.ROPE_LEAN;
    // UNVERIFIED: Package H inc 1 corner anchor and code-7/code-8 selection.
    const alternate = !lean && w.lastEndCode === 8;
    this.positionalStuns.set(w, { alternate, stagger: false });
    this.options.startPositionalStun?.(w);
    this.play(w, lean ? 12147 : alternate ? 12057 : 12052, alternate, lean, true);
    if (lean) {
      const side = sideOf(b.position);
      const wall = this.geometry.walls.find(wall => wall.side === side)!;
      b.yaw = side * 90 + 180;
      const loop = this.clips.get(12148).frames[0];
      const hands = (loop[8].z + loop[16].z) / 2;
      const entry = b.animation!, travel = entry.sample(entry.clip.length)[0].z - entry.sample(0)[0].z;
      const normal = wall.normal;
      const correction = (wall.a.x - b.position.x) * normal.x + (wall.a.z - b.position.z) * normal.z - hands - travel;
      b.position.x += normal.x * correction;
      b.position.z += normal.z * correction;
    } else {
      const corner = this.geometry.corners.reduce((nearest, point) => distance(b.position, point) < distance(b.position, nearest) ? point : nearest);
      const outward = unit(corner), radius = this.data.cornerRadii[1];
      b.yaw = bearing(outward) + (alternate ? 0 : 180);
      b.position.x = corner.x - outward.x * radius;
      b.position.z = corner.z - outward.z * radius;
    }
  }

  /** Damage is dispatched in the receiver's own turn, just like an ordinary strike reaction. */
  queuePositionalHit(w: Wrestler, stagger: boolean, applyDamage: () => boolean): boolean {
    const stun = this.positionalStuns.get(w);
    if (!stun) return false;
    stun.hit = applyDamage;
    stun.stagger = w.state === STATE.CORNER_STUCK && (stun.stagger || stagger);
    return true;
  }

  private positionalStun(w: Wrestler, match: Match): void {
    const stun = this.positionalStuns.get(w)!, lean = w.state === STATE.ROPE_LEAN;
    const b = this.body(w), loop = lean ? 12148 : stun.alternate ? 12057 : 12056;
    const exit = lean ? 12149 : stun.alternate ? 12059 : 12058;
    if (stun.hit) {
      const hit = stun.hit;
      stun.hit = undefined;
      if (hit()) return;
      this.play(w, lean ? 12150 : 12050, false, false, true);
    }
    if (b.animation!.loop && (this.options.positionalStunRemaining?.(w) ?? 0) === 0) {
      this.play(w, exit, false, true, true);
    }
    if (!this.advance(w)) return;
    if (b.animation!.clip.file === exit) {
      this.endTurn(w);
      match.setState(w, STATE.BACK_TO_STANCE);
    } else if (stun.stagger) {
      // UNVERIFIED: Package H inc 1 uses a stagger-class hit for the 12060 branch.
      if (stun.alternate) b.yaw += 180;
      match.setState(w, STATE.STAGGERING, CORNER_STAGGER_STEP);
    } else this.play(w, loop, true, false, true);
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
    if (w.step === RUN_DUCK_STEP) {
      this.runningDuck(w, match);
      return;
    }
    if (this.stopPressed(w, match)) return;
    if(this.actions.running?.(w,match))return;
    const b = this.body(w);
    b.yaw = bearing(b.run.direction);
    const level = speedLevel(b.speed, b.leg, b.special);
    let step = this.data.run[level];
    if (b.run.corner !== null) {
      if (this.whipCornerCounter(w, match, b.run.corner)) return;
      const corner = this.geometry.corners[b.run.corner];
      const fromCorner = distance(b.position, corner);
      const point = cornerApproach(this.geometry.corners[b.run.corner], this.minimumWallRadius);
      const remaining = b.run.bits & 0x20 ? Math.max(0, fromCorner - this.data.cornerRadii[1]) : distance(b.position, point);
      step = Math.min(step, remaining);
      const arrived = b.run.bits & 0x20 ? fromCorner <= this.data.cornerRadii[1] : remaining <= this.data.run[level];
      if (arrived) {
        if (!(b.run.bits & 0x20)) {
          b.position.x = point.x; b.position.z = point.z;
          if ((w.pad.down & BUTTON.C_DOWN) && this.positions.climb?.(w, match, b.run.corner)) return;
        }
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
    const b = this.body(w), run = b.run;
    if (w.step === 2) {
      if (this.advance(w)) {
        this.endTurn(w);
        match.setState(w, STATE.BACK_TO_STANCE);
      }
      return;
    }
    if (this.stopPressed(w, match)) return;
    const outward = run.reboundSide * 90;
    if ((w.step === 0 || w.step === 5) && w.pad.pressed & BUTTON.C_UP && !(run.bits & 0x20)) {
      this.startTransit(w, match, STATE.LEAVE_RING, outward, 12109, 12110);
      return;
    }
    if (w.step === 5) {
      run.timer++;
      b.yaw = run.turnFrom + angleDifference(outward, run.turnFrom) * run.timer / this.data.ropeStartTurn;
      this.advance(w);
      if (run.timer >= this.data.ropeStartTurn) { b.yaw = outward; match.setState(w, 4, 0); this.play(w, 11953, false, false, true); }
      return;
    }
    if (w.step === 0) {
      b.yaw = outward;
      const whip = this.whips.get(w);
      const buttons = w.pad.pressed & REVERSAL_BUTTON_MASK;
      if (whip && run.bits & 0x20 && run.ropes === 1 && w.frame < 3 && buttons && !whip.ropeChecked) {
        whip.ropeChecked = true;
        if (this.rollWhipCounter(w, match, whip)) {
          if (buttons & BUTTON.A) run.whipAMark = true;
          else {
            const elapsed = w.frame;
            this.play(w, 11955, false, false, true);
            b.animation!.elapsed = w.frame = elapsed;
          }
        }
      }
      if (this.advance(w)) {
        const hold = b.animation!.clip.file === 11955;
        match.setState(w, 4, hold ? 2 : 1);
        run.direction = heading(outward + 180);
        run.corner = null;
        run.bits = (run.bits & ~(4 | 0x20 | 0x80)) | 3;
        this.whips.delete(w);
        b.yaw = outward + 180;
        this.play(w, hold ? 11956 : 11954, false, false, true);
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

  private rollWhipCounter(w: Wrestler, match: Match, whip: WhippedRun): boolean {
    if (!((w.profile?.parameters[45] ?? 0) & 0x2000) || (whip.whipper.body!.special && !w.body!.special)) return false;
    return match.rng.roll(whipCounterChance(this.positions.whipSpirit?.(w) ?? 0));
  }

  private whipCornerCounter(w: Wrestler, match: Match, corner: number): boolean {
    const whip = this.whips.get(w);
    const buttons = w.pad.pressed & REVERSAL_BUTTON_MASK;
    if (!whip || whip.cornerChecked || !buttons) return false;
    const gap = distance(this.body(w).position, this.geometry.corners[corner]);
    if (gap < 75 || gap > 175) return false;
    whip.cornerChecked = true;
    if (!this.rollWhipCounter(w, match, whip)) return false;
    if (buttons & BUTTON.A) return this.positions.whipCornerAttack?.(w, match) ?? false;
    this.body(w).run.bits &= ~0x20;
    match.setState(w, 25);
    return true;
  }

  physics(w: Wrestler, match: Match): void {
    const b = this.body(w);
    b.loc.touched=[];
    if (this.transits.has(w) || this.positionalStuns.has(w) || [10, 52, 62, 63, 117, 121, 122, 123, 134, 135, 156, 157].includes(w.state)
      || b.loc.bits === LOCATION.TURNBUCKLE) {
      b.loc.updateSides(b.position, b.pelvis);
      return;
    }
    const travel = { x: b.position.x - b.previousPosition.x, z: b.position.z - b.previousPosition.z };
    const floor = b.loc.bits === LOCATION.FLOOR;
    const ducking = w.state === STATE.RUNNING && w.step === RUN_DUCK_STEP;
    const walls = this.surfaceWalls(b);
    // MOVE-SYSTEM §6.2: preserve placement within a pair; clear self-overlap after release.
    const others = match.wrestlers.filter(other => other !== w && other.body && (other.body.loc.bits & b.loc.bits)
      && !this.transits.has(other) && !(other.state === STATE.RUNNING && other.step === RUN_DUCK_STEP)
      && (!w.engagement || other.engagement!==w.engagement)
      && (!(b.run.bits & 0x20) || other !== this.whips.get(w)?.whipper));
    if (!ducking && (w.state === 3 || w.state === 4 && w.step === 1)) {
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
    if (!ducking) {
      const push = bodyPush(b.pelvis, others.map(other => ({ center: other.body!.pelvis, radius: 33, tieDirection: w.index < other.index ? -1 : 1 })), divisor);
      b.position.x += push.x; b.position.z += push.z;
    }
    if (b.loc.bits === LOCATION.APRON) this.alignApron(b);
    for (const wall of walls) {
      if (!(wall.location & b.loc.bits)) continue;
      const minimum=[1,2,3,4,5,48].includes(w.state)?this.minimumWallRadius:0;
      const sphere = wallSphere(b.position, b.joints, minimum);
      const motion = { x: b.position.x - b.previousPosition.x, z: b.position.z - b.previousPosition.z };
      const correction = floor ? floorWallPush(sphere, wall, motion) : wallPush(sphere, wall);
      if (correction) {
        b.position.x += correction.x; b.position.z += correction.z;
        b.loc.touch(wall.id);
      }
    }
    if (floor) this.pushOffPosts(b);
    if (w.state === 3 && b.run.corner !== null) {
      // VPG corner-contact rule (MOVEMENT §§2.4, 5.1): animated bounds can
      // block the nominal approach point. Touching both adjacent ropes ends
      // the diagonal run, without a rebound or a collision animation.
      const sides=new Set(this.geometry.walls.filter(wall=>b.loc.touched.includes(wall.id)).map(wall=>wall.side));
      if (sides.has(b.run.corner) && sides.has((b.run.corner+1)%4)) {
        if (!(b.run.bits & 0x20) && (w.pad.down & BUTTON.C_DOWN)
          && this.positions.climb?.(w, match, b.run.corner)) return;
        match.setState(w,1);
        // The new stance can have different bounds; keep that pose inside too.
        for (const wall of this.geometry.walls) {
          if (!(wall.location & b.loc.bits)) continue;
          const correction=wallPush(wallSphere(b.position,b.joints,this.minimumWallRadius),wall);
          if (correction) { b.position.x+=correction.x; b.position.z+=correction.z; b.loc.touch(wall.id); }
        }
      }
    }
    if (w.state === STATE.RUNNING && !ducking && b.run.corner === null) {
      const touched = walls.filter(wall => b.loc.touched.includes(wall.id));
      const wall = touched.find(wall => this.headOn(b.run.direction, wall));
      const voluntary = !(b.run.bits & 0x20);
      if (floor && touched.length) {
        const into = touched.find(wall => b.run.direction.x * wall.normal.x + b.run.direction.z * wall.normal.z < 0);
        if (into && this.climbableSkirt(into, b) && voluntary && w.pad.down & BUTTON.C_DOWN) {
          this.startTransit(w, match, STATE.SLIDE_IN, into.side * 90 + 180, 11853);
        } else if (into) match.setState(w, STATE.STANDING);
      } else if (wall) {
        if (voluntary && w.pad.pressed & BUTTON.C_UP) this.startTransit(w, match, STATE.LEAVE_RING, wall.side * 90, 12109, 12110);
        else { b.run.reboundSide = wall.side; match.setState(w, STATE.REBOUND); }
      }
    }
    if (w.state === STATE.STAGGERING && w.step !== CORNER_STAGGER_STEP && b.loc.bits === LOCATION.RING) {
      const forward = heading(b.yaw);
      const backing = travel.x * forward.x + travel.z * forward.z < 0;
      const contacts = walls.filter(wall => b.loc.touched.includes(wall.id));
      if (backing && contacts.some(wall => this.headOn(unit(travel), wall))) match.setState(w, STATE.ROPE_LEAN);
      else if (contacts.length && this.geometry.corners.some((corner, index) =>
        distance(b.position, corner) <= this.data.cornerRadii[1] ||
        (contacts.some(wall => wall.side === index) && contacts.some(wall => wall.side === (index + 1) % 4)))) {
        match.setState(w, STATE.CORNER_STUCK);
      }
    }
    b.loc.updateSides(b.position, b.pelvis);
  }

  private pushOffPosts(b: Body): void {
    for (const post of this.geometry.ringside?.posts ?? []) {
      const { center, radius } = wallSphere(b.position, b.joints, this.minimumWallRadius);
      const gap = distance(center, post);
      if (gap < radius) {
        const away = unit(gap ? { x: center.x - post.x, z: center.z - post.z } : post);
        b.position.x += away.x * (radius - gap);
        b.position.z += away.z * (radius - gap);
      }
    }
  }

  private surfaceWalls(body: Body): readonly Wall[] {
    return body.loc.bits === LOCATION.FLOOR ? this.geometry.ringside?.walls ?? [] : this.geometry.walls;
  }

  private climbableSkirt(wall: Wall, body: Body): boolean {
    if (wall.type !== 0x10 || !(wall.flags & 8)) return false;
    const { center, radius } = wallSphere(body.position, body.joints, this.minimumWallRadius);
    const span = distance(wall.a, wall.b);
    const along = ((center.x - wall.a.x) * (wall.b.x - wall.a.x) + (center.z - wall.a.z) * (wall.b.z - wall.a.z)) / span;
    // Only the exposed middle faces are climbable. The CSV omits the separate corner pieces.
    return along > radius && along < span - radius;
  }

  private contactWalls(body: Body): readonly Wall[] {
    const sphere = wallSphere(body.position, body.joints, this.minimumWallRadius + 0.01);
    return this.surfaceWalls(body).filter(wall => (wall.location & body.loc.bits) &&
      (body.loc.touched.includes(wall.id) || (body.loc.bits === LOCATION.FLOOR ? floorWallPush(sphere, wall, { x: 0, z: 0 }) : wallPush(sphere, wall))));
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

  private endTurn(w: Wrestler): void {
    const body = this.body(w), clip = body.animation!.clip;
    body.yaw += clip.endTurn;
    w.setEndPosture(clip.endCode);
  }
}
