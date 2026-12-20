/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/locomotion.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { HURDLE_EXIT_EASE_CM, HURDLE_TRIGGER_CM } from "../../data/combat/stepOver";
import type { Body, BodySetup } from "./body";
import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import { bodyPush, floorWallPush, solvePairBoundary, wallPush, wallSphere } from "./collision";
import type { PairBoundaryMode } from "./Engagement";
import { angleDifference, bearing, cornerApproach, distance, heading, length, rotate, sideOf, turnToward, unit } from "./geometry";
import type { RingGeometry, SolidCollision, Vec2, Wall } from "./geometry";
import { grabTiming } from "./grappleRules";
import { BUTTON, DPAD } from "./input/buttons";
import { HOLD_UPDATES } from "./input/inputWords";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import { endState } from "./reactionRules";
import { REVERSAL_BUTTON_MASK, whipCounterChance } from "./reversalRules";
import { StateRegistry } from "./stateRegistry";
import { CORNER_STAGGER_STEP, STATE } from "./types";
import type { StateDef } from "./types";
import type { Wrestler } from "./Wrestler";

// A solo handler can create one of these phases mid-turn. Only its new
// paired handler can submit a sample for the shared boundary transaction.
// VPG design: PICKUP-AND-STEPOVER-SPEC PS-D9. Add 56/57 to SHARED_BOUNDARY_STATES.
const SHARED_BOUNDARY_STATES = new Set([54, 55, STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER,
  68, 69, 70, 71, 72, 73, 74, 75, 81, 82, 85, 86, 100, 101, 105, 106, 108, 109,
  STATE.DAZED_SPIN_ACTOR, STATE.DAZED_SPIN_RECEIVER,
  STATE.WHIP_CATCH_ACTOR, STATE.WHIP_CATCH_RECEIVER, STATE.PERCH_GRAB_ACTOR, STATE.PERCH_GRAB_RECEIVER]);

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
  readonly startPositionalStun?: (wrestler: Wrestler, minimumUpdates?: number) => void;
  readonly startWallCrashStun?: (wrestler: Wrestler) => void;
  readonly healthRatio?: (wrestler: Wrestler) => number;
  readonly positionalStunRemaining?: (wrestler: Wrestler) => number;
  readonly missingPosition?: (wrestler: Wrestler, gap: string) => void;
  /** VPG design: GROUND-STRIKES-SPEC GS-D9. Pairs left out of each other's body push (walls and ropes still push). */
  readonly pushExempt?: (wrestler: Wrestler, other: Wrestler) => boolean;
  /** VPG design: ROLLAWAY-153-SPEC RA-D8. Single obstructing rope wall bypassed while rolling out onto the floor. */
  readonly ignoredWall?: (wrestler: Wrestler) => number | null;
}
export interface LocomotionActions {
  standing?(w:Wrestler,match:Match):boolean;
  running?(w:Wrestler,match:Match):boolean;
  blockedCollision?(w:Wrestler):void;
  /** VPG design: PICKUP-AND-STEPOVER-SPEC PS-D10. Standing neutral C-Down step-over (158). */
  stepOver?(w:Wrestler,match:Match):boolean;
  /** VPG design: PICKUP-AND-STEPOVER-SPEC PS-D12. Voluntary runner hurdle (159) over a blocker. */
  hurdle?(w:Wrestler,body:Wrestler,match:Match):boolean;
  /** VPG design: PICKUP-AND-STEPOVER-SPEC PS-D11. Target excluded from collision while `w` crosses it. */
  crossing?(w:Wrestler):Wrestler|null;
}

export interface PositionalActions {
  climb?(w: Wrestler, match: Match, corner: number, apronSide?: number): boolean;
  apron?(w: Wrestler, match: Match): boolean;
  stagingDive?(w: Wrestler): boolean;
  whipSpirit?(w: Wrestler): number;
  whipCornerAttack?(w: Wrestler, match: Match): boolean;
  overTopFromRopeLean?(w: Wrestler, match: Match): boolean;
}

interface WhippedRun {
  readonly whipper: Wrestler;
  readonly directCorner: boolean;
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
  readonly fixture?: FixtureContact;
  readonly cornerImpact?: Vec2;
  hit?: () => boolean;
  stagger: boolean;
}
interface SurfacePlane {
  readonly point: Vec2;
  readonly normal: Vec2;
}
interface FixtureContact extends SurfacePlane {
  push: number;
}
interface ApronCorner {
  readonly side: number;
  readonly direction: number;
  progress: number;
}
/** Read-only copy of one wall for CPU navigation (no live geometry references). */
export interface WallAffordance {
  readonly id: number;
  readonly side: number;
  readonly a: Readonly<Vec2>;
  readonly b: Readonly<Vec2>;
  readonly normal: Readonly<Vec2>;
  readonly location: number;
  readonly type: number;
  readonly flags: number;
  readonly collision: Wall["collision"];
}

/** A wall the body currently contacts and the standing C-Up route it would take. */
export interface WallContactAffordance extends WallAffordance {
  /** `110`/`111` ring transit, `"step"`/`"table"` named gaps, or null when C-Up does nothing. */
  readonly transit: 110 | 111 | "step" | "table" | null;
}

/** CPU-SPEC M10-03/M10-04: copied, per-turn movement affordances for one wrestler. */
export interface LocomotionAffordances {
  readonly surface: number;
  readonly baseSide: number;
  readonly contacts: readonly WallContactAffordance[];
  /** Ring corner index (0..3) whose climb radius contains the pelvis, else null. */
  readonly corner: number | null;
  /** Straight-apron position, or null away from a straight apron segment. */
  readonly apron: {
    readonly side: number;
    readonly along: number;
    readonly limit: number;
    readonly stepTrigger: number;
    /** True beyond the step trigger next to a step corner, where C-Up is a named gap. */
    readonly nearStep: boolean;
  } | null;
  /** An apron corner walk, ring transit, positional stun or perch is in progress. */
  readonly committed: boolean;
}

/** Frozen arena facts shared by every wrestler's navigation. */
export interface NavigationGeometry {
  readonly corners: readonly Readonly<Vec2>[];
  readonly ringWalls: readonly WallAffordance[];
  readonly ringsideWalls: readonly WallAffordance[];
  readonly posts: readonly Readonly<Vec2>[];
  readonly apron: { readonly radial: number; readonly limit: number; readonly stepTrigger: number } | null;
  readonly cornerRadii: readonly number[];
  readonly minimumWallRadius: number;
  readonly runSpeeds: readonly number[];
}

function copyWall(wall: Wall): WallAffordance {
  return Object.freeze({
    id: wall.id, side: wall.side, a: Object.freeze({ x: wall.a.x, z: wall.a.z }), b: Object.freeze({ x: wall.b.x, z: wall.b.z }),
    normal: Object.freeze({ x: wall.normal.x, z: wall.normal.z }), location: wall.location, type: wall.type, flags: wall.flags, collision: wall.collision,
  });
}

export const RUN_DUCK_STEP = 4;
const WALL_CRASH_DECISION = 1;
const WALL_CRASH_RECOVERY = 2;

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
  private readonly orderedRingWalls: readonly Wall[];
  private readonly orderedFloorWalls: readonly Wall[];
  private readonly clips: ClipLibrary;
  private readonly opponents: (wrestler: Wrestler, candidate: Wrestler) => boolean;
  private readonly injury: (wrestler: Wrestler) => { readonly limb: number | null; readonly stamina: number };
  private readonly transits = new WeakMap<Wrestler, Transit>();
  private readonly positionalStuns = new WeakMap<Wrestler, PositionalStun>();
  private readonly whips = new WeakMap<Wrestler, WhippedRun>();
  private readonly finishingWhip = new WeakSet<Wrestler>();
  private readonly kneelRises = new WeakSet<Wrestler>();
  private readonly resuming = new WeakSet<Wrestler>();
  private readonly apronCorners = new WeakMap<Wrestler, ApronCorner>();
  private readonly overTopFiles = new WeakMap<Wrestler, number>();
  private readonly ropeThrowLandings = new WeakSet<Wrestler>();
  private actions:LocomotionActions={};
  private positions: PositionalActions = {};
  // UNVERIFIED: MOVEMENT §5.1: exact minimum-radius states are untraced.
  // Approved milestone-2 stand-in: all six locomotion leaves have minimum 30.
  readonly minimumWallRadius = 30;

  constructor(private readonly options: LocomotionOptions) {
    this.data = options.data;
    this.geometry = options.geometry;
    this.orderedRingWalls = options.geometry.walls.filter(wall => wall.location & LOCATION.RING).sort((a,b) => a.id-b.id);
    this.orderedFloorWalls = (options.geometry.ringside?.walls ?? []).filter(wall => wall.location & LOCATION.FLOOR).sort((a,b) => a.id-b.id);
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
      update: (w, m) => { options.standingUpdate?.(w, m); this.standing(w, m); },
      exit: w => this.apronCorners.delete(w) });
    this.define({ id: 2, name: "turning to face another wrestler", parent: "Control",
      enter: w => {
        const turn = this.body(w).turnDirection;
        if (turn === null) throw new Error("State 2 requires an explicit left/right turn");
        // UNVERIFIED: MOVEMENT §8: approved explicit-entry provisional rule.
        this.play(w, turn < 0 ? 11796 : 11795, false, true, true);
      },
      update: (w, m) => { if (this.advance(w)) { this.endTurn(w); this.body(w).turnDirection = null; m.setState(w, 1); } } });
    this.define({ id: 48, name: "back to stance", parent: "Control",
      // UNVERIFIED: MOVEMENT §8 and apron-lockup-m9-packet §8.3.
      // Use one update of the appropriate surface stance before state 1.
      enter: w => {
        if (this.finishingWhip.has(w)) w.frame = this.body(w).animation!.frame;
        // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D9.
        // UNVERIFIED: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D9.
        else if (this.kneelRises.delete(w)) this.play(w, 12157, false, true, true);
        else this.play(w, this.body(w).loc.bits === LOCATION.APRON ? 11745 : 12519, false, false, true);
      },
      update: (w, m) => {
        if (this.body(w).animation!.clip.file === 11745) { m.setState(w, 1); return; }
        if (!this.advance(w)) return;
        this.endTurn(w);
        if (this.finishingWhip.delete(w)) this.play(w, 12519, false, false, true);
        else m.setState(w, 1);
      }, exit: w => this.finishingWhip.delete(w) });
    this.define({ id: 3, name: "running", parent: "Moving.Running",
      enter: w => {
        const b = this.body(w);
        if (!length(b.run.direction)) throw new Error("Use Locomotion.startRun to enter state 3");
        // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D13. Resume run cycle from sample 0 without run start.
        if (this.resuming.delete(w) || b.loc.bits === LOCATION.APRON) this.play(w, this.runCycle(b), true, false, true);
        else if (b.run.bits & 0x20) this.play(w, 11839, true, false, true);
        else this.play(w, b.movementStyle === 6 ? 11836 : 11835, false, false, true);
      },
      update: (w, m) => this.running(w, m) });
    this.define({ id: 4, name: "rebounding off the ropes", parent: "Moving.Running",
      enter: w => { this.body(w).run.ropes++; this.play(w, 11953, false, false, true); },
      update: (w, m) => this.rebound(w, m) });
    this.define({ id: STATE.WHIPPED_WALL_CRASH, name: "whipped into an outside wall", parent: "Moving.Whipped",
      enter: w => this.play(w, 12005, false, true, true),
      update: (w, m) => this.wallCrash(w, m),
      exit: w => {
        this.body(w).run.bits &= ~0x20;
        this.whips.delete(w);
      } });
    // UNVERIFIED: APRON-AND-POST22-DECISIONS PC-D1/PC-D6. nm-movement "ring post radius" -> 22 [Confirmed];
    // engine row 12625 (45 updates, end 46 -> 49) [Confirmed]; handler 0x8010e9ac untraced.
    this.define({ id: STATE.WHIPPED_POST_CRASH, name: "whipped into a ring post", parent: "Moving.Whipped",
      enter: w => this.play(w, 12625, false, true, true),
      update: (w, m) => this.postCrash(w, m),
      exit: w => { this.body(w).run.bits &= ~0x20; this.whips.delete(w); } });
    this.define({ id: STATE.WHIP_CORNER_TURN, name: "whip corner stop and turn", parent: "Moving.Whipped",
      enter: w => this.play(w, 12055, false, true, true),
      update: (w, m) => {
        if (!this.advance(w)) return;
        this.endTurn(w);
        // SC-D2: Arrival keeps the forced-run bit through the turn. The early counter clears it.
        const arrived = Boolean(this.body(w).run.bits & 0x20);
        if (arrived) w.setEndPosture(7);
        m.setState(w, arrived ? STATE.CORNER_STUCK : STATE.BACK_TO_STANCE);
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
    this.define({ id: STATE.OVER_TOP_ROPE, name: "over-the-top rope fall", parent: "Moving.RingTransit",
      enter: w => {
        const file = this.overTopFiles.get(w);
        if (!file) throw new Error("Over-the-top fall requires a rope contact");
        this.play(w, file, false, true, true);
      },
      update: (w, m) => {
        if (!this.advance(w)) return;
        const b = this.body(w), clip = b.animation!.clip, endpoint = b.pelvis;
        const next = endState(clip.endCode);
        m.states.get(next);
        this.endTurn(w);
        b.loc.applyCode(clip.locationCode ?? 0, b.position);
        b.run.bits &= ~(0x20 | 0x80 | 0x100);
        m.setState(w, next);
        b.rebasePelvis(endpoint);
      },
      exit: w => { this.overTopFiles.delete(w); this.whips.delete(w); } });
  }

  initializeFocus(match: Match): void {
    for (const w of match.wrestlers) if (w.body) { this.focus(w, match, false); w.body.commitPose(true); }
  }

  /**
   * MATCH-DIRECTOR-SPEC §2: seed each state-0 wrestler with the frame-zero
   * standing clip that state 1 will use, so headless snapshots and the renderer
   * can read joints before the bell. State 0 never advances it, and state 1's
   * entry keeps the same player. Wrestlers in any other state are untouched.
   */
  initializeStance(match: Match): void {
    for (const w of match.wrestlers) {
      const b = w.body;
      if (!b || w.state !== STATE.PRE_BELL) continue;
      this.play(w, this.standingIdleFile(w), true, false, true);
      b.previousPosition = { ...b.position };
      b.previousYaw = b.yaw;
      b.commitPose(true);
    }
  }

  /** CPU-SPEC M10-03: copied arena geometry for navigation. */
  navigationGeometry(): NavigationGeometry {
    const ringside = this.geometry.ringside;
    return Object.freeze({
      corners: Object.freeze(this.geometry.corners.map(c => Object.freeze({ x: c.x, z: c.z }))),
      ringWalls: Object.freeze(this.geometry.walls.map(copyWall)),
      ringsideWalls: Object.freeze((ringside?.walls ?? []).map(copyWall)),
      posts: Object.freeze((ringside?.posts ?? []).map(p => Object.freeze({ x: p.x, z: p.z }))),
      apron: ringside ? Object.freeze({ ...ringside.apron }) : null,
      cornerRadii: Object.freeze([...this.data.cornerRadii]),
      minimumWallRadius: this.minimumWallRadius,
      runSpeeds: Object.freeze([...this.data.run]),
    });
  }

  /**
   * CPU-SPEC M10-03/M10-04: a read-only description of where this wrestler can
   * move and which standing C-Up route applies. Never changes body, location
   * or transit state; the same selectors as the live handlers are reused.
   */
  affordances(w: Wrestler): LocomotionAffordances {
    const b = this.body(w);
    const committed = this.apronCorners.has(w) || this.transits.has(w) || this.positionalStuns.has(w)
      || b.loc.bits === LOCATION.TURNBUCKLE;
    const contacts = b.animation ? this.contactWalls(b).map(wall => Object.freeze({
      ...copyWall(wall),
      transit: this.contactTransit(wall, b),
    })) : [];
    let corner: number | null = null;
    if (b.loc.bits & LOCATION.RING && b.animation) {
      const pelvis = b.pelvis;
      this.geometry.corners.forEach((point, index) => {
        if (corner === null && distance(pelvis, point) <= this.data.cornerRadii[2]) corner = index;
      });
    }
    let apron: LocomotionAffordances["apron"] = null;
    const track = this.geometry.ringside?.apron;
    if (b.loc.bits === LOCATION.APRON && track && !this.apronCorners.has(w)) {
      const local = rotate(b.position, -b.loc.baseSide * 90);
      const stepCorner = (b.loc.baseSide + Number(local.x < 0) * 3) % 4;
      apron = Object.freeze({
        side: b.loc.baseSide, along: local.x, limit: track.limit, stepTrigger: track.stepTrigger,
        nearStep: stepCorner % 2 === 0 && Math.abs(local.x) > track.stepTrigger,
      });
    }
    return Object.freeze({
      surface: b.loc.bits, baseSide: b.loc.baseSide, contacts: Object.freeze(contacts), corner, apron, committed,
    });
  }

  private contactTransit(wall: Wall, b: Body): WallContactAffordance["transit"] {
    if (b.loc.bits === LOCATION.RING) return 110;
    if (b.loc.bits !== LOCATION.FLOOR) return null;
    if (this.climbableSkirt(wall, b)) return 111;
    if (wall.type === 0x10) return null;
    if (wall.flags === 0x28) return "step";
    if (wall.flags === 0x1D9) return "table";
    return null;
  }

  setActions(actions:LocomotionActions):void {this.actions=actions;}
  setPositionalActions(actions: PositionalActions): void { this.positions = actions; }

  selectFocus(w: Wrestler, match: Match, cycle: boolean): void { this.focus(w, match, cycle); }

  prepareWhippedRun(w: Wrestler, whipper: Wrestler, match: Match, corner: number | null, strongWhip = false,
    directCorner = false): void {
    const b = this.body(w);
    const destination = directCorner && corner !== null ? this.geometry.corners[corner] : null;
    const from = b.pelvis;
    b.run.direction = destination
      ? unit({ x: destination.x - from.x, z: destination.z - from.z })
      : heading(b.yaw);
    b.run.corner = corner;
    b.run.bits = 0x20 | (corner === null ? 4 : 2 | 8);
    b.run.ropes = 0;
    b.run.strongWhip = strongWhip;
    b.run.whipAMark = false;
    b.run.reboundsLeft = -1;
    b.run.startedAt = match.tick;
    this.whips.set(w, { whipper, directCorner, cornerChecked: false, ropeChecked: false });
  }

  // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D2.
  clearCaughtRun(w: Wrestler): void {
    const b = this.body(w);
    Object.assign(b.run, { direction: { x: 0, z: 0 }, corner: null, bits: 0, ropes: 0, reboundsLeft: -1,
      startedAt: -1, reboundSide: 0, turnFrom: 0, timer: 0, strongWhip: false, whipAMark: false });
    this.whips.delete(w);
    this.resuming.delete(w);
  }

  prepareWhipFollowThrough(w: Wrestler): void { this.finishingWhip.add(w); }

  runStep(w: Wrestler): number {
    const b = this.body(w);
    return this.data.run[speedLevel(b.speed, b.leg, b.special)];
  }

  /** Enter state 48 through the kneel-to-stand clip 12157. */
  prepareKneelRise(w: Wrestler): void { this.kneelRises.add(w); }

  // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D13. Re-enter state 3 on the run cycle from sample 0.
  resumeRun(w: Wrestler, match: Match): void {
    const b = this.body(w);
    const keep = b.pelvis;
    const ease = b.preparePoseStepLimit(HURDLE_EXIT_EASE_CM);
    b.yaw = bearing(b.run.direction);
    this.resuming.add(w);
    match.setState(w, STATE.RUNNING);
    b.rebasePelvis(keep);
    ease();
    b.previousPosition = { ...b.position };
    b.previousYaw = b.yaw;
  }

  prepareRopeThrowLanding(w: Wrestler): void { this.ropeThrowLandings.add(w); }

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
    wrestler.body?.commitPose();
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
    // VPG design: MISSING-1V1-DIVES-SPEC MD-D5/MD-D11.
    if (b.loc.bits === LOCATION.APRON) {
      const yaw = b.loc.baseSide * 90;
      const along = rotate({ ...input, y: 0 }, -yaw).x;
      if (w.control.kind !== "human" || !this.geometry.ringside || this.apronCorners.has(w) || Math.abs(along) <= 0.5) return false;
      b.yaw = yaw + Math.sign(along) * 90;
      b.run.direction = heading(b.yaw);
      b.run.corner = null;
      b.run.bits = 3;
      b.run.reboundsLeft = -1;
      b.run.startedAt = match.tick;
      match.setState(w, STATE.RUNNING);
      return true;
    }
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
      if (w.state !== definition.id && (definition.id === STATE.OVER_TOP_ROPE
        || definition.id === STATE.WHIPPED_WALL_CRASH || definition.id === STATE.WHIPPED_POST_CRASH)) {
        b.loc.updateSides(b.position, b.pelvis);
        return;
      }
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
    if (this.apronCorners.has(w)) {
      if (!this.standingTransit(w, match)) this.walkApron(w, match);
      return;
    }
    this.faceFocus(w,match,Boolean(w.pad.pressed&BUTTON.C_RIGHT));
    if (this.standingTransit(w, match)) return;
    if (b.loc.bits === LOCATION.APRON) {
      if (this.positions.apron?.(w, match)) return;
      if (this.actions.standing?.(w, match)) return;
      if (w.pad.pressed & BUTTON.C_DOWN && this.startRun(w, match)) {
        this.running(w, match);
        return;
      }
      this.walkApron(w, match);
      return;
    }
    const input = dpadDirection(w.pad.down);
    const corner = diagonalCorner(input);
    if ((w.pad.down & BUTTON.C_DOWN) && corner !== null && this.inCorner(w)
      && this.positions.climb?.(w, match, corner)) return;
    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D10. Fresh neutral C-Down checks step-over 158 before starting Run.
    if ((w.pad.pressed & BUTTON.C_DOWN) && !length(input) && this.actions.stepOver?.(w, match)) return;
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

  // UNVERIFIED: apron-lockup-m9-packet §8.12. Keep the incoming tangent
  // through both straight legs, including when it becomes radial on exit.
  private walkApron(w: Wrestler, match: Match): void {
    const b = this.body(w), track = this.geometry.ringside?.apron;
    const corner = this.apronCorners.get(w);
    const side = corner?.side ?? b.loc.baseSide, outward = side * 90;
    const input = rotate({ ...dpadDirection(w.pad.down), y: 0 }, -outward);
    const along = Math.round(input.x);
    if (track && corner) {
      corner.progress += along * corner.direction * this.data.apronWalk;
      this.positionApronCorner(w, corner, track);
    } else if (track && along) {
      const local = rotate(b.position, -outward);
      const next = local.x + along * this.data.apronWalk;
      if (next * along >= track.limit - 1e-8) {
        Object.assign(b.position, rotate({ ...local, x: along * track.limit, z: track.radial }, outward));
        if ((w.pad.down & BUTTON.C_DOWN) &&
            this.positions.climb?.(w, match, (side + (along < 0 ? 3 : 0)) % 4, side)) return;
        const entry = { side, direction: along, progress: next * along - track.limit };
        if (entry.progress > 0) {
          this.apronCorners.set(w, entry);
          this.positionApronCorner(w, entry, track);
        }
      } else Object.assign(b.position, rotate({ ...local, x: next, z: track.radial }, outward));
    }
    const cornerWalking = corner || this.apronCorners.has(w);
    const clip = along && track
      ? cornerWalking ? (along < 0 ? 11754 : 11757) : this.walkingFile(w, along < 0 ? 2 : 5)
      : this.standingIdleFile(w);
    this.play(w, clip, true);
    this.advance(w);
  }

  private positionApronCorner(w: Wrestler, corner: ApronCorner, track: NonNullable<RingGeometry["ringside"]>["apron"]): void {
    const b = this.body(w), leg = track.radial - track.limit;
    const progress = Math.max(0, Math.min(2 * leg, corner.progress));
    const outward = corner.side * 90, turn = corner.direction * 90;
    const nextSide = (corner.side + corner.direction + 4) % 4;
    Object.assign(b.position, rotate({
      x: corner.direction * (track.limit + Math.min(leg, corner.progress)),
      y: b.position.y,
      z: track.radial - Math.max(0, progress - leg),
    }, outward));
    b.yaw = outward + 180 + turn * progress / (2 * leg);
    b.loc.baseSide = progress > leg ? nextSide : corner.side;
    if (progress === 0 || progress === 2 * leg) this.apronCorners.delete(w);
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
      const cornerRoute = this.apronCorners.get(w);
      if (cornerRoute) {
        const { side, direction, progress } = cornerRoute;
        const track = this.geometry.ringside!.apron;
        const corner = (side + (direction < 0 ? 3 : 0)) % 4;
        const tangent = rotate({ ...input, y: 0 }, -side * 90).x;
        if (progress <= track.radial - track.limit && corner % 2 === 0 && tangent * direction > 0) {
          this.missingPosition(w, "apron step transit");
          return true;
        }
        return false;
      }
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
    const fixture = this.positionalStuns.get(w)?.fixture;
    const directArrival = !lean && w.prevState === STATE.RUNNING && this.whips.get(w)?.directCorner;
    const arrivedCorner = !lean && (directArrival || w.prevState === STATE.WHIP_CORNER_TURN) &&
      b.run.corner !== null && (b.run.bits & 0x20) ? this.geometry.corners[b.run.corner] : undefined;
    // UNVERIFIED: Package H inc 1 corner anchor and code-7/code-8 selection.
    const alternate = !lean && w.lastEndCode === 8;
    this.positionalStuns.set(w, { alternate, fixture, cornerImpact: directArrival ? arrivedCorner : undefined, stagger: false });
    const settled = Boolean(arrivedCorner && !directArrival) || alternate;
    this.play(w, lean ? 12147 : settled ? (alternate ? 12057 : 12056) : 12052, settled, lean, true);
    // Leave time for a standing grab to reach its first contact after the impact.
    const minimum = directArrival ? b.animation!.clip.length + HOLD_UPDATES + grabTiming(true).end + 2 : 0;
    this.options.startPositionalStun?.(w, minimum);
    if (lean) {
      const wall = this.geometry.walls.find(wall => wall.side === sideOf(b.position))!;
      const { point, normal } = fixture ?? { point: wall.a, normal: wall.normal };
      b.yaw = fixture ? bearing(normal) : wall.side * 90 + 180;
      const loop = this.clips.get(12148).frames[0];
      const hands = (loop[8].z + loop[16].z) / 2;
      const entry = b.animation!, travel = entry.sample(entry.clip.length)[0].z - entry.sample(0)[0].z;
      const correction = (point.x - b.position.x) * normal.x + (point.z - b.position.z) * normal.z - hands - travel;
      b.position.x += normal.x * correction;
      b.position.z += normal.z * correction;
      if (fixture) this.constrainFixturePose(b, fixture);
    } else {
      const corner = arrivedCorner ?? this.geometry.corners.reduce((nearest, point) => distance(b.position, point) < distance(b.position, nearest) ? point : nearest);
      this.anchorCornerStun(b, corner, alternate);
    }
    if (fixture || arrivedCorner) {
      b.run.bits &= ~0x20;
      b.run.corner = null;
      this.whips.delete(w);
    }
  }

  private anchorCornerStun(body: Body, corner: Vec2, alternate: boolean): void {
    const outward = unit(corner), radius = this.data.cornerRadii[1];
    body.yaw = bearing(outward) + (alternate ? 0 : 180);
    body.position.x = corner.x - outward.x * radius;
    body.position.z = corner.z - outward.z * radius;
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
      // UNVERIFIED: MOVEMENT §6.3. Type-18's profile field is untraced.
      if (lean && !stun.fixture && this.positions.overTopFromRopeLean?.(w, match)) {
        const wall = this.geometry.walls.find(wall => wall.side === b.loc.baseSide);
        if (wall) { this.startOverTop(w, match, wall); return; }
      }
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
    } else {
      if (stun.cornerImpact && b.animation!.clip.file === 12052) this.anchorCornerStun(b, stun.cornerImpact, false);
      this.play(w, loop, true, false, true);
    }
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
    if (b.loc.bits === LOCATION.APRON) {
      this.runApron(w, match, b);
      return;
    }
    b.yaw = bearing(b.run.direction);
    let step = this.runStep(w);
    if (b.run.corner !== null) {
      if (this.whipCornerCounter(w, match, b.run.corner)) return;
      const corner = this.geometry.corners[b.run.corner];
      if (this.whips.get(w)?.directCorner) {
        // Follow the selected center even if an animated wall push shifted the runner off the release line.
        b.run.direction = unit({ x: corner.x - b.position.x, z: corner.z - b.position.z });
        b.yaw = bearing(b.run.direction);
      }
      const fromCorner = distance(b.position, corner);
      const point = cornerApproach(this.geometry.corners[b.run.corner], this.minimumWallRadius);
      const remaining = b.run.bits & 0x20 ? Math.max(0, fromCorner - this.data.cornerRadii[1]) : distance(b.position, point);
      step = Math.min(step, remaining);
      const arrived = b.run.bits & 0x20 ? remaining <= 1e-6 : remaining <= step;
      if (arrived) {
        if (this.arriveAtWhippedCorner(w, match, b.run.corner)) return;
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
      this.play(w, this.runCycle(b), true, false, true);
    }
    b.yaw = bearing(b.run.direction);
  }

  private runCycle(b: Body): number {
    return b.movementStyle <= 3 ? 11839 : 11840 + b.movementStyle - 4;
  }

  private runApron(w: Wrestler, match: Match, b: Body): void {
    const track = this.geometry.ringside!.apron, side = b.loc.baseSide, yaw = side * 90;
    const local = rotate(b.position, -yaw);
    const along = Math.sign(rotate({ ...b.run.direction, y: 0 }, -yaw).x);
    // VPG design: MISSING-1V1-DIVES-SPEC MD-D5. Apron running holds its speed on the straight track (MOVEMENT §4.7).
    const next = Math.min(track.limit, along * local.x + 12);
    Object.assign(b.position, rotate({ ...local, x: next * along, z: track.radial }, yaw));
    if (next === track.limit) {
      const corner = (side + (along < 0 ? 3 : 0)) % 4;
      if (w.pad.down & BUTTON.C_DOWN && this.positions.climb?.(w, match, corner, side)) return;
      match.setState(w, STATE.STANDING);
      return;
    }
    this.advance(w);
    b.yaw = yaw + along * 90;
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
      this.play(w, this.runCycle(b), true, false, true);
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
    match.setState(w, STATE.WHIP_CORNER_TURN);
    return true;
  }

  private arriveAtWhippedCorner(w: Wrestler, match: Match, corner: number): boolean {
    if (!(this.body(w).run.bits & 0x20) || this.geometry.corners[corner].collision !== "turnbuckle") return false;
    if (this.whips.get(w)?.directCorner) {
      w.setEndPosture(7);
      match.setState(w, STATE.CORNER_STUCK);
    } else {
      match.setState(w, STATE.WHIP_CORNER_TURN);
    }
    return true;
  }

  // SC-D3b: One combat RNG sample per brick impact, including zero and full health.
  private wallCrash(w: Wrestler, match: Match): void {
    const b = this.body(w);
    if (w.step === WALL_CRASH_DECISION) {
      const healthRatio = this.options.healthRatio?.(w) ?? 1;
      const stayUp = match.rng.nextUint32() / 0x100000000 < healthRatio;
      const endpoint = b.pelvis;
      this.continuePlayback(w, stayUp ? 12003 : 12603);
      b.rebasePelvis(endpoint);
      match.setState(w, STATE.WHIPPED_WALL_CRASH, WALL_CRASH_RECOVERY);
      return;
    }
    if (!this.advance(w)) return;
    if (w.step === 0) {
      match.setState(w, STATE.WHIPPED_WALL_CRASH, WALL_CRASH_DECISION);
      return;
    }
    const endpoint = b.pelvis, next = endState(b.animation!.clip.endCode);
    match.states.get(next);
    this.endTurn(w);
    if (next === STATE.DAZED) this.options.startWallCrashStun?.(w);
    match.setState(w, next);
    b.rebasePelvis(endpoint);
  }

  private whippedSurfaceContact(w: Wrestler, match: Match, walls: readonly Wall[]): boolean {
    const b = this.body(w), pelvis = b.pelvis, direction = b.run.direction;
    const toward = (point: Vec2) => (point.x - pelvis.x) * direction.x + (point.z - pelvis.z) * direction.z;
    const post = b.loc.bits === LOCATION.FLOOR && this.geometry.ringside?.posts.find(post =>
      distance(post, pelvis) <= (post.collision === "brick" ? 100 : 55) && toward(post) >= 0);
    if (post) {
      if (post.collision === "post") {
        this.startPostCrash(w, match);
        return true;
      }
      const away = { x: pelvis.x - post.x, z: pelvis.z - post.z };
      const normal = length(away) ? unit(away) : { x: -direction.x, z: -direction.z };
      this.startSolidImpact(w, match, post.collision, { point: post, normal });
      return true;
    }
    // UNVERIFIED: apron-lockup-m9-packet §8.9. The authored recoil needs
    // one metre of clearance from the solid face, before normal wall push.
    let contact: Wall | undefined, nearest = 100;
    for (const wall of walls) {
      if (!(wall.location & b.loc.bits) || wall.collision === "ropes") continue;
      const dx = pelvis.x - wall.a.x, dz = pelvis.z - wall.a.z;
      const gap = dx * wall.normal.x + dz * wall.normal.z;
      if (gap < 0 || gap > nearest || direction.x * wall.normal.x + direction.z * wall.normal.z >= 0) continue;
      const sx = wall.b.x - wall.a.x, sz = wall.b.z - wall.a.z;
      const projection = dx * sx + dz * sz;
      if (projection < 0 || projection > sx * sx + sz * sz) continue;
      contact = wall;
      nearest = gap;
    }
    if (!contact || contact.collision === "ropes") return false;
    this.startSolidImpact(w, match, contact.collision, { point: contact.a, normal: contact.normal });
    b.loc.touch(contact.id);
    return true;
  }

  private startPostCrash(w: Wrestler, match: Match): void {
    this.clips.get(12625);
    // PC-D3: The fall retraces the run-up with the runner's existing position and heading.
    match.setState(w, STATE.WHIPPED_POST_CRASH);
  }

  private postCrash(w: Wrestler, match: Match): void {
    if (!this.advance(w)) return;
    const b = this.body(w), endpoint = b.pelvis, next = endState(b.animation!.clip.endCode);
    match.states.get(next);
    this.endTurn(w);
    match.setState(w, next);
    b.rebasePelvis(endpoint);
  }

  private startSolidImpact(w: Wrestler, match: Match, collision: SolidCollision, plane: SurfacePlane): void {
    if (collision === "fixture") {
      this.positionalStuns.set(w, { alternate: false, fixture: { ...plane, push: 0 }, stagger: false });
      match.setState(w, STATE.ROPE_LEAN);
      return;
    }
    // SC-D3: Preserve the face-first clearance and use the authored fall on a lost roll.
    for (const file of [12005, 12003, 12603]) this.clips.get(file);
    const b = this.body(w), { point, normal } = plane, pelvis = b.pelvis;
    const clearance = 100 - (pelvis.x - point.x) * normal.x - (pelvis.z - point.z) * normal.z;
    b.yaw = bearing({ x: -normal.x, z: -normal.z });
    match.setState(w, STATE.WHIPPED_WALL_CRASH);
    b.rebasePelvis({ x: pelvis.x + normal.x * clearance, z: pelvis.z + normal.z * clearance });
  }

  private constrainFixturePose(body: Body, fixture: FixtureContact): void {
    const { point, normal, push } = fixture;
    // Reapply the correction per sample so the solid face does not ratchet the authored path away from its anchor.
    body.position.x -= normal.x * push;
    body.position.z -= normal.z * push;
    fixture.push = Math.max(0, ...body.joints.map(joint => (point.x - joint.x) * normal.x + (point.z - joint.z) * normal.z));
    body.position.x += normal.x * fixture.push;
    body.position.z += normal.z * fixture.push;
  }

  // UNVERIFIED: apron-lockup-m9-packet §8.10. Retain the forward/backward
  // relationship to the triggering plane while aligning travel to its normal.
  private startOverTop(w: Wrestler, match: Match, wall: Wall): void {
    const b = this.body(w), outward = wall.side * 90;
    const backward = Math.abs(angleDifference(outward, b.yaw)) > 90;
    const file = backward ? 12144 : 12143;
    this.clips.get(file);
    this.overTopFiles.set(w, file);
    const normal = wall.normal;
    const gap = (b.position.x - wall.a.x) * normal.x + (b.position.z - wall.a.z) * normal.z;
    const clearance = Math.max(0, this.minimumWallRadius - gap);
    b.position.x += normal.x * clearance;
    b.position.z += normal.z * clearance;
    b.yaw = outward + (backward ? 180 : 0);
    match.setState(w, STATE.OVER_TOP_ROPE);
  }

  private pairedBoundary(w: Wrestler, match: Match, mode: PairBoundaryMode): void {
    const body = this.body(w), pair = w.engagement;
    const other = pair && (pair.actor === w ? pair.receiver : pair.actor);
    const surface = body.loc.bits, floor = surface === LOCATION.FLOOR;
    const valid = (b: Body) => b.available && b.animation && b.loc.bits === surface &&
      [0, floor ? 2 : 1].includes(b.animation.clip.locationCode ?? 0);
    if (body.animation) body.loc.updateSides(body.position, body.pelvis);
    if (mode === "sides" || !match.gate.regions || !pair || !other?.body || (!floor && surface !== LOCATION.RING)
      || !valid(body) || !valid(other.body) || !pair.boundaryReady(w, match.tick)) return;

    const members = w.index < other.index ? [body, other.body] as const : [other.body, body] as const;
    const sample = (b: Body) => ({
      sphere: wallSphere(b.position, b.joints, 0),
      motion: { x: b.position.x - b.previousPosition.x, z: b.position.z - b.previousPosition.z },
      postRadius: this.minimumWallRadius,
    });
    const samples = [sample(members[0]), sample(members[1])] as const;
    if (samples.some(({ sphere: { center, radius } }) => ![center.x, center.y, center.z, radius].every(Number.isFinite))) return;
    const walls = floor ? this.orderedFloorWalls : this.orderedRingWalls;
    const posts = floor ? this.geometry.ringside?.posts ?? [] : [];
    const { delta, remaining, contacts } = solvePairBoundary(samples, walls, floor, posts, mode === "observe" ? 0 : 4);
    pair.boundaryResidual = remaining;
    if (mode === "observe") return;
    members.forEach((member, index) => {
      member.position.x += delta.x;
      member.position.z += delta.z;
      member.previousPosition.x += delta.x;
      member.previousPosition.z += delta.z;
      for (const id of contacts[index]) member.loc.touch(id);
      member.loc.updateSides(member.position, member.pelvis);
    });
  }

  physics(w: Wrestler, match: Match, boundary?: PairBoundaryMode): void {
    const b = this.body(w);
    if (this.positions.stagingDive?.(w)) return;
    b.loc.touched=[];
    if (!boundary && w.engagement && SHARED_BOUNDARY_STATES.has(w.state)) boundary = "sides";
    if (boundary) {
      this.pairedBoundary(w, match, boundary);
      return;
    }
    if (this.apronCorners.has(w)) {
      b.loc.pelvisSide = sideOf(b.pelvis);
      return;
    }
    const positionalStun = this.positionalStuns.get(w);
    if (positionalStun?.fixture) this.constrainFixturePose(b, positionalStun.fixture);
    if (this.transits.has(w) || positionalStun
      || [10, 52, 62, 63, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 134, 135, 156, 157].includes(w.state)
      || w.state === STATE.RUNNING && b.loc.bits === LOCATION.APRON
      || w.state === STATE.OVER_TOP_ROPE || w.state === STATE.WHIPPED_WALL_CRASH || w.engagement?.move?.crossRope
      || b.loc.bits === LOCATION.TURNBUCKLE) {
      b.loc.updateSides(b.position, b.pelvis);
      return;
    }
    const travel = { x: b.position.x - b.previousPosition.x, z: b.position.z - b.previousPosition.z };
    const floor = b.loc.bits === LOCATION.FLOOR;
    const ducking = w.state === STATE.RUNNING && w.step === RUN_DUCK_STEP;
    const walls = this.surfaceWalls(b);
    if (w.state === STATE.RUNNING && (b.run.bits & 0x20) && this.whippedSurfaceContact(w, match, walls)) {
      b.loc.updateSides(b.position, b.pelvis);
      return;
    }
    // MOVE-SYSTEM §6.2: preserve placement within a pair; clear self-overlap after release.
    const others = match.wrestlers.filter(other => other !== w && other.body && (other.body.loc.bits & b.loc.bits)
      && !this.transits.has(other) && !(other.state === STATE.RUNNING && other.step === RUN_DUCK_STEP)
      && (!w.engagement || other.engagement!==w.engagement)
      && (!(b.run.bits & 0x20) || other !== this.whips.get(w)?.whipper)
      && !this.options.pushExempt?.(w, other)
      // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D11. Exclude crossed body from both wrestlers' physics.
      && this.actions.crossing?.(w) !== other && this.actions.crossing?.(other) !== w);
    if (!ducking && (w.state === 3 || w.state === 4 && w.step === 1)) {
      const otherRunner = others.find(other => (other.state === 3 || other.state === 4) && distance(b.pelvis, other.body!.pelvis) <= this.data.runnerCollisionDistance
        && Math.abs(angleDifference(bearing(b.run.direction), bearing(other.body!.run.direction))) >= 60);
      if (otherRunner) match.collideRunners(w, otherRunner);
      else {
        const guard=others.find(other=>[76,77].includes(other.state) && distance(b.pelvis,other.body!.pelvis)<=66);
        if(guard){match.runnerHitsGuard(w,guard);this.actions.blockedCollision?.(guard);}
        else {
          const blocker = others.find(other => distance(b.pelvis, other.body!.pelvis) <= HURDLE_TRIGGER_CM);
          if (blocker) {
            // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D12. Voluntary runner hurdles eligible lying body.
            if (this.actions.hurdle?.(w, blocker, match)) {
              b.loc.updateSides(b.position, b.pelvis);
              return;
            }
            match.setState(w, 1);
          }
        }
      }
    }
    const divisor=[7,34,35,36,37].includes(w.state)?2:4;
    if (!ducking) {
      const push = bodyPush(b.pelvis, others.map(other => ({ center: other.body!.pelvis, radius: 33, tieDirection: w.index < other.index ? -1 : 1 })), divisor);
      b.position.x += push.x; b.position.z += push.z;
    }
    if (b.loc.bits === LOCATION.APRON) this.alignApron(b);
    const landing = this.ropeThrowLandings.has(w) ? { ...b.position } : null;
    const ignoredWall = this.options.ignoredWall?.(w) ?? null;
    for (const wall of walls) {
      if (!(wall.location & b.loc.bits) || wall.id === ignoredWall) continue;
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
    if (landing) {
      // UNVERIFIED: rope-throw-roll-in-packet RT-D3. Settle the existing wall/post correction
      // over several updates when the rebased landing pose overlaps a boundary.
      const correction = { x: b.position.x - landing.x, z: b.position.z - landing.z };
      const depth = Math.hypot(correction.x, correction.z), limit = 4;
      if (depth > limit) {
        b.position.x = landing.x + correction.x * limit / depth;
        b.position.z = landing.z + correction.z * limit / depth;
      } else this.ropeThrowLandings.delete(w);
    }
    if (b.loc.bits === LOCATION.RING && this.overTopContact(w, match, walls, travel)) {
      b.loc.updateSides(b.position, b.pelvis);
      return;
    }
    if (w.state === 3 && b.run.corner !== null) {
      // VPG corner-contact rule (MOVEMENT §§2.4, 5.1): animated bounds can
      // block the nominal approach point. Touching both adjacent ropes ends
      // the diagonal run, without a rebound or a collision animation.
      const sides=new Set(this.geometry.walls.filter(wall=>b.loc.touched.includes(wall.id)).map(wall=>wall.side));
      if (sides.has(b.run.corner) && sides.has((b.run.corner+1)%4)) {
        if (this.arriveAtWhippedCorner(w, match, b.run.corner)) return;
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
      const wall = touched.find(wall => wall.collision === "ropes" && this.headOn(b.run.direction, wall));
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

  private overTopContact(w: Wrestler, match: Match, walls: readonly Wall[], travel: Vec2): boolean {
    const b = this.body(w);
    const heavy = w.state === STATE.STRIKE_REACTION && w.strikeReaction?.size === "heavy" && w.frame <= 5;
    const fastRun = w.state === STATE.RUNNING && Boolean(b.run.bits & (0x80 | 0x100)) && match.tick - b.run.startedAt < 20;
    if (!heavy && !fastRun) return false;
    const direction = heavy ? unit(travel) : b.run.direction;
    const wall = walls.find(wall => b.loc.touched.includes(wall.id) &&
      -(direction.x * wall.normal.x + direction.z * wall.normal.z) >= (heavy ? Math.cos(20 * Math.PI / 180) : Number.EPSILON));
    if (!wall) return false;
    this.startOverTop(w, match, wall);
    return true;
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

  contactWalls(body: Body): readonly Wall[] {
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
