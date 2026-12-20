import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import { angleDifference, bearing, distance, heading, rotate, turnToward, unit } from "./geometry";
import type { RingGeometry, Vec2, Wall } from "./geometry";
import { BUTTON } from "./input/buttons";
import { LOCATION, MAT_HEIGHT } from "./location";
import { diagonalCorner, dpadDirection } from "./locomotion";
import type { Match } from "./Match";
import { endState } from "./reactionRules";
import type { StateRegistry } from "./stateRegistry";
import { diveStrikePoints, hitFromBehind, inHitWindow, jointStrikeConnects, strikeDirection } from "./strikeGeometry";
import { inTransition } from "./transitions";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";
import { DIVE_OUTCOMES } from "../../data/combat/diveOutcomes";
import type { DiveOutcome } from "../../data/combat/diveOutcomes";
import { diveRequiredFiles, MODEL_A_DIVE_PARAMS, RUNNING_DIVE_CHAINS_113 } from "../../data/combat/ropeApronDives";
import type { RunningDiveChain } from "../../data/combat/ropeApronDives";
import type { ActiveMoveIdentity, AnimationTiming } from "../../data/combat/types";

const HOLD_PERCH = BUTTON.A | BUTTON.B | BUTTON.C_DOWN;
const FLYING_SLOTS = [256, 257, 261, 262, 263, 264];
const PERCH_FILE = 12092;
const GRAVITY = 0.7; // UNVERIFIED: Package H inc 2 D11, game units per update squared.
// UNVERIFIED: MISSING-1V1-DIVES-SPEC MD-D4. Stance root clearance at rope contact.
const SPRINGBOARD_CLEARANCE = 49.7;
// UNVERIFIED: MISSING-1V1-PART1-SPEC M1-D10. The second-rope diver stands 66 cm in from the corner point.
const SECOND_ROPE_STAND = 66.0;
// UNVERIFIED: MISSING-1V1-PART1-SPEC M1-D11. Clip-frame strike-point centroid at each slot-270 file's first
// hit-window sample.
const SECOND_ROPE_AIM: ReadonlyMap<number, { readonly x: number; readonly z: number }> = new Map([
  [16813, { x: 0.1, z: -48.8 }], [16814, { x: 0.1, z: -84.2 }], [16815, { x: -0.1, z: -30.6 }],
  [16816, { x: 9.7, z: -35.1 }], [16817, { x: 15.8, z: -68.1 }],
]);

interface Climb {
  readonly corner: number;
  readonly apronSide: number | undefined;
  readonly facesIn: boolean;
  readonly adopted?: boolean;
  holdSeen?: boolean;
  cancelled: boolean;
  jump: boolean;
  taunt: AttackMove | null;
  stickLatched: boolean;
  perchAge: number;
}

interface DiveContact {
  readonly move: AttackMove;
  readonly strikePoints: readonly number[];
  readonly target: Wrestler | null;
  readonly direction: Vec2;
  hit: boolean;
  /** DV-D5: a lying target was hit in flight; its effects wait for the landing. */
  lying: boolean;
  /** DV-D2/DV-D3: the target ducked or rolled away; the dive is a miss with no further hit tests. */
  dodged: boolean;
}

interface CodeDive extends DiveContact {
  readonly mode: "D";
  readonly travel: number;
  readonly landingCode: 1 | 2 | 3;
  readonly startHeight: number;
  readonly endHeight: number;
  readonly flightStart: number;
  readonly flightEnd: number;
  /** DV-D6: the landing surface height for an open flight's root. */
  readonly surface: number;
  /** DV-D11: the clip carries the drop (apron 117); the root stays put until the clip ends. */
  readonly clipDrop: boolean;
  age: number;
  landed: boolean;
  /** DV-D6: the landing outcome playing in step 1, or null before the landing. */
  outcome: "hit" | "noPin" | "miss" | null;
}

interface RootDive extends DiveContact {
  readonly mode: "R" | "A";
  readonly chain: RunningDiveChain | undefined;
  readonly clipDrop: boolean;
  readonly correctionStride: number;
}

type Dive = CodeDive | RootDive;
type RopeApronDiveState = 113 | 114 | 115 | 118 | 119 | 120;

interface DiveRequest {
  readonly move: AttackMove;
  readonly target: Wrestler;
  readonly state: RopeApronDiveState;
  readonly side: number;
  readonly revision: number;
}

interface TurnbuckleOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly catalog: AttackCatalog;
  readonly timings: ReadonlyMap<number, AnimationTiming>;
  readonly geometry: RingGeometry;
  readonly focus: (w: Wrestler, m: Match, cycle: boolean) => void;
  readonly extendGetUp: (w: Wrestler, length: number) => void;
  readonly synthesizeLying?: (w: Wrestler) => boolean;
  readonly resource: (w: Wrestler, file: number) => boolean;
  readonly startSpecial: (w: Wrestler) => void;
  readonly completeTaunt: (w: Wrestler, move: AttackMove) => void;
  readonly apronTaunt: (w: Wrestler, m: Match) => boolean;
  /** MISSING-1V1-PART1-SPEC M1-D5: start apron strike 31 (slot 218, into the ring) or 32 (slot 219, to the floor). */
  readonly apronStrike: (w: Wrestler, m: Match, state: 31 | 32, slot: 218 | 219) => boolean;
  /** MISSING-1V1-PART1-SPEC M1-D9: D-pad diagonal into a corner within the corner radius (Locomotion.inCorner). */
  readonly inCorner?: (w: Wrestler) => boolean;
  readonly contactWalls: (w: Wrestler) => readonly Wall[];
  /** CS-D9: enter state 48 through the kneel-to-stand clip 12157. */
  readonly prepareKneelRise: (w: Wrestler) => void;
  /** DV-D1–D3: a standing target was hit. "dodged" turns the dive into a miss. */
  readonly diveHit: (w: Wrestler, target: Wrestler, move: AttackMove, behind: boolean, m: Match) => "hit" | "dodged";
  /** DV-D4/D5/D8: the lying hit (99 + damage), at the diver's landing when the record has an outcome row. */
  readonly diveLyingHit: (w: Wrestler, target: Wrestler, move: AttackMove, m: Match) => void;
  /** DV-D7: start the auto-pin; true when the pin pair started. */
  readonly divePin: (w: Wrestler, target: Wrestler, move: AttackMove, outcome: DiveOutcome, m: Match) => boolean;
  readonly diveMiss: (w: Wrestler, move: AttackMove, lying: boolean) => void;
  /** Each participant's fixed model hit radii for this update (CHAR-D2). */
  readonly radii: (w: Wrestler) => readonly number[];
}

export class Turnbuckle {
  private readonly climbs = new WeakMap<Wrestler, Climb>();
  private readonly dives = new WeakMap<Wrestler, Dive>();
  private readonly apronRequests = new WeakMap<Wrestler, { move: AttackMove; target: Wrestler; revision: number }>();
  private readonly diveRequests = new WeakMap<Wrestler, DiveRequest>();
  private readonly apronStrikes = new WeakMap<Wrestler, { move: AttackMove; revision: number }>();
  private readonly secondRopeRequests = new WeakMap<Wrestler, {
    move: AttackMove; target: Wrestler; corner: number; revision: number;
  }>();

  constructor(private readonly options: TurnbuckleOptions) {
    options.states.define({ id: 10, name: "turnbuckle climb and perch", parent: "Moving.Turnbuckle",
      update: (w, m) => this.climbing(w, m), exit: w => this.climbs.delete(w) });
    // VPG design: MISSING-1V1-DIVES-SPEC MD-D1.
    for (const id of [STATE.RUNNING_ROPE_DIVE, STATE.STANDING_ROPE_DIVE, STATE.ROPE_SPRINGBOARD,
      STATE.SECOND_ROPE_DIVE, 117, STATE.RUNNING_APRON_DIVE, STATE.APRON_SLINGSHOT, STATE.REBOUND_SPRINGBOARD, 121, 122, 123]) {
      options.states.define({ id, name: id === STATE.SECOND_ROPE_DIVE ? "second-rope dive" : "positional dive",
        parent: "Attacking.Dives", update: (w, m) => this.diving(w, m), exit: w => this.dives.delete(w) });
    }
  }

  stablePerch(w: Wrestler): number | null {
    if (w.state !== STATE.TURNBUCKLE_CLIMB || w.step !== 3 || w.body?.loc.bits !== LOCATION.TURNBUCKLE) return null;
    return this.climbs.get(w)?.corner ?? null;
  }

  activeMove(w: Wrestler): ActiveMoveIdentity | null {
    const move = this.dives.get(w)?.move ?? this.climbs.get(w)?.taunt;
    if (!move) return null;
    return Object.freeze({
      slot: move.slot, master: move.master.id, record: move.record.id,
      owner: w.index, ownerId: w.profile?.id ?? null,
      nextSlot: w.moveset?.continuations.get(move.slot) ?? null,
    });
  }

  stagingDive(w: Wrestler): boolean {
    return this.diveRequests.get(w)?.revision === w.stateRevision;
  }

  discardDiveRequest(w: Wrestler): void {
    this.diveRequests.delete(w);
  }

  climb(w: Wrestler, match: Match, corner: number, apronSide?: number): boolean {
    const b = w.body!, point = this.options.geometry.corners[corner];
    const selected = this.flyingMove(w, b.focus);
    if (!selected && !FLYING_SLOTS.some(slot => this.move(w, slot))) return false;
    const facesIn = Boolean(selected && !(selected.record.flags & 8));
    // UNVERIFIED: Package H inc 2 D9, movement-style parity stands in for the
    // untraced profile bit. Post overlap is accepted for these climbs.
    const alternate = b.movementStyle % 2;
    const left = apronSide !== undefined && apronSide !== corner;
    const file = apronSide === undefined ? (facesIn ? 12086 : 12084) + alternate
      : facesIn ? (left ? 12094 : 12093) : (left ? 12095 : 12096);
    const clip = this.options.clips.get(file);
    if (apronSide === undefined) {
      const outward = unit(point);
      b.position.x = point.x - outward.x * 56.6;
      b.position.z = point.z - outward.z * 56.6;
      b.yaw = bearing(outward);
    } else {
      const track = this.options.geometry.ringside!.apron;
      Object.assign(b.position, rotate({ x: (left ? -1 : 1) * track.limit, y: MAT_HEIGHT, z: track.radial }, apronSide * 90));
      b.yaw = apronSide * 90 + 180;
    }
    this.climbs.set(w, { corner, apronSide, facesIn, cancelled: Boolean(w.pad.pressed & BUTTON.R),
      jump: false, taunt: null, stickLatched: false, perchAge: 0 });
    this.play(w, clip.file);
    match.setState(w, 10);
    if (b.focus?.posture.lying) this.options.extendGetUp(b.focus, clip.length);
    return true;
  }

  /**
   * Package K (PK-C4 / PK-D7): adopt a live top-turnbuckle perch (state 10, step 3,
   * clip 12092) directly after an elevated corner move/reversal that finishes perched.
   */
  adoptPerch(w: Wrestler, match: Match, corner: number, endpoint?: Vec2): void {
    const b = w.body!, point = this.options.geometry.corners[corner];
    if (!point) throw new RangeError(`Invalid turnbuckle corner ${corner}`);
    const outward = unit(point);
    const anchor = endpoint ?? b.pelvis;
    b.position.y = MAT_HEIGHT;
    b.loc.applyCode(4, b.position);
    b.yaw = bearing(outward) + 180;
    this.climbs.set(w, {
      corner, apronSide: undefined, facesIn: true, adopted: true, holdSeen: false,
      cancelled: false, jump: false, taunt: null, stickLatched: false, perchAge: 0,
    });
    this.play(w, PERCH_FILE, true);
    b.rebasePelvis(anchor);
    b.previousPosition = { ...b.position };
    b.previousYaw = b.yaw;
    b.commitPose(true);
    w.setEndPosture(9);
    match.setState(w, 10, 3);
  }

  apron(w: Wrestler, match: Match): boolean {
    const b = w.body!, target = b.focus;
    let request = this.apronRequests.get(w);
    if (request && request.revision !== w.stateRevision) {
      this.apronRequests.delete(w);
      request = undefined;
    }
    let strike = this.apronStrikes.get(w);
    if (strike && strike.revision !== w.stateRevision) {
      this.apronStrikes.delete(w);
      strike = undefined;
    }
    const input = rotate({ ...dpadDirection(w.pad.down), y: 0 }, -b.loc.baseSide * 90);
    if (!request && !strike && input.z > 0.5 && (w.pad.pressed & BUTTON.A) && target?.body?.loc.bits === LOCATION.FLOOR) {
      const move = this.move(w, 271);
      if (move) {
        request = { move, target, revision: w.stateRevision };
        this.apronRequests.set(w, request);
      }
    }
    if (request) {
      if (this.resources(w, request.move)) {
        this.apronRequests.delete(w);
        this.launch(w, request.target, request.move, match, 117, b.loc.baseSide * 90, 20);
      }
      return true;
    }
    if (!strike && this.apronSlingshot(w, match, input.z)) return true;
    if (!strike && (w.pad.down | w.pad.pressed) & BUTTON.B) {
      if (w.control.kind === "human") {
        const slot = this.apronStrikeSlot(input.z, target);
        if (slot === 219 && this.options.apronStrike(w, match, STATE.APRON_STRIKE_TO_FLOOR, 219)) return true;
        const move = slot === 218 ? this.move(w, 218) : null;
        if (move) {
          strike = { move, revision: w.stateRevision };
          this.apronStrikes.set(w, strike);
        }
      } else if (target?.body?.loc.bits === LOCATION.FLOOR && !inTransition(target)) {
        if (this.options.apronStrike(w, match, STATE.APRON_STRIKE_TO_FLOOR, 219)) return true;
      }
    }
    if (strike) {
      // VPG design: MISSING-1V1-PART1-SPEC M1-D7. Slot 218 stages its actor file on demand, as 271 and 234 do.
      if (this.options.resource(w, strike.move.master.actorFile)) {
        this.apronStrikes.delete(w);
        this.options.apronStrike(w, match, STATE.APRON_STRIKE_TO_RING, 218);
      }
      return true;
    }
    return this.options.apronTaunt(w, match);
  }

  /**
   * VPG design: MISSING-1V1-PART1-SPEC M1-D5. A human's apron B: D-pad inward kicks into the ring (218), outward
   * to the floor (219); a neutral or along-apron D-pad follows the focus. A focus in transition on the chosen side,
   * or on the apron (220/221 stay deferred), declines.
   */
  private apronStrikeSlot(inward: number, target: Wrestler | null): 218 | 219 | null {
    const bits = target?.body?.loc.bits, busy = Boolean(target && inTransition(target));
    const ring = bits === LOCATION.RING, floor = bits === LOCATION.FLOOR;
    if (inward < -0.5) return ring && busy ? null : 218;
    if (inward > 0.5) return floor && busy ? null : 219;
    if (ring && !busy) return 218;
    return floor && !busy ? 219 : null;
  }

  // VPG design: MISSING-1V1-DIVES-SPEC MD-D2/MD-D11. Dives take priority over the running grab.
  runningDive(w: Wrestler, match: Match): boolean {
    const b = w.body!;
    if (w.control.kind !== "human" || w.state !== STATE.RUNNING || w.engagement || b.run.bits & 0x20) return false;
    if (this.resumeDive(w, match)) return true;
    const target = b.focus;
    if (!this.eligibleDiveTarget(target)) return false;
    const held = Boolean(w.pad.down & BUTTON.A), pressed = Boolean(w.pad.pressed & BUTTON.A);
    if (!held && !pressed && !w.pad.stick.tilted) return false;
    const surface = target.body!.loc.bits;
    if (b.loc.bits === LOCATION.APRON && surface === LOCATION.FLOOR && held) {
      return this.stageDive(w, match, target, STATE.RUNNING_APRON_DIVE, b.loc.baseSide, this.move(w, 272));
    }
    if (b.loc.bits !== LOCATION.RING || b.run.bits & 8) return false;
    let side = -1, gap = Infinity;
    for (const wall of this.options.geometry.walls) {
      const approach = -(b.run.direction.x * wall.normal.x + b.run.direction.z * wall.normal.z);
      if (wall.collision !== "ropes" || approach <= 0) continue;
      const forward = ((b.position.x - wall.a.x) * wall.normal.x + (b.position.z - wall.a.z) * wall.normal.z) / approach;
      if (forward < gap) { side = wall.side; gap = forward; }
    }
    if (side < 0) return false;
    const rebounded = (b.run.bits & 0xA) === 2;
    if (surface === LOCATION.RING && rebounded && pressed
      && (gap >= 0 && gap <= 120 || this.options.contactWalls(w).some(wall => wall.collision === "ropes" && wall.side === side))) {
      return this.stageDive(w, match, target, STATE.REBOUND_SPRINGBOARD, side, this.move(w, 278));
    }
    if (surface !== LOCATION.FLOOR && surface !== LOCATION.APRON) return false;
    const move = (held ? this.move(w, rebounded ? 266 : 265) : null)
      ?? (rebounded && (held || w.pad.stick.tilted) ? this.move(w, 267) : null);
    if (!move) return false;
    const range = move.slot !== 267 && move.record.flags & 0x20 ? 390 : 180;
    if (gap < range - (pressed ? 24 : 12) || gap > range) return false;
    return this.stageDive(w, match, target, STATE.RUNNING_ROPE_DIVE, side, move);
  }

  // VPG design: MISSING-1V1-DIVES-SPEC MD-D2/MD-D6. Empty 268 falls through to ordinary A handling.
  ropeDive(w: Wrestler, match: Match): boolean {
    const b = w.body!;
    if (w.control.kind !== "human" || w.state !== STATE.STANDING || w.engagement || b.loc.bits !== LOCATION.RING) return false;
    if (this.resumeDive(w, match)) return true;
    const target = b.focus;
    if (!(w.pad.pressed & BUTTON.A) || !this.eligibleDiveTarget(target)) return false;
    const outside = target.body!.loc.bits === LOCATION.FLOOR || target.body!.loc.bits === LOCATION.APRON;
    if (!outside && !(target.body!.loc.bits === LOCATION.RING && target.posture.lying)) return false;
    const input = dpadDirection(w.pad.down);
    const wall = this.options.contactWalls(w).find(wall => wall.collision === "ropes" && (
      input.x * wall.normal.x + input.z * wall.normal.z < -0.5
      || outside && Math.abs(angleDifference(b.yaw, wall.side * 90)) <= 45
    ));
    if (!wall) return false;
    return this.stageDive(w, match, target, outside ? STATE.STANDING_ROPE_DIVE : STATE.ROPE_SPRINGBOARD,
      wall.side, this.move(w, outside ? 268 : 269));
  }

  private apronSlingshot(w: Wrestler, match: Match, inward: number): boolean {
    if (w.control.kind !== "human" || w.state !== STATE.STANDING || w.engagement) return false;
    if (this.resumeDive(w, match)) return true;
    const b = w.body!, target = b.focus;
    if (inward >= -0.5 || !(w.pad.pressed & BUTTON.A) || !this.eligibleDiveTarget(target)
      || target.body!.loc.bits !== LOCATION.RING) return false;
    const move = this.downedDiveTarget(target) ? this.move(w, 274)
      : (b.special ? this.move(w, 275) : null) ?? this.move(w, 273);
    return this.stageDive(w, match, target, STATE.APRON_SLINGSHOT, b.loc.baseSide, move);
  }

  private eligibleDiveTarget(target: Wrestler | null): target is Wrestler {
    return Boolean(target?.body?.available && !inTransition(target));
  }

  private stageDive(w: Wrestler, match: Match, target: Wrestler, state: RopeApronDiveState, side: number, move: AttackMove | null): boolean {
    if (!move) return false;
    this.diveRequests.set(w, { move, target, state, side, revision: w.stateRevision });
    return this.resumeDive(w, match);
  }

  // VPG design: MISSING-1V1-DIVES-SPEC MD-D10. Retain the input during on-demand loading for this live state entry.
  private resumeDive(w: Wrestler, match: Match): boolean {
    const request = this.diveRequests.get(w);
    if (!request) return false;
    const { target, state, side, move, revision } = request, b = w.body!;
    const fromApron = state === STATE.RUNNING_APRON_DIVE || state === STATE.APRON_SLINGSHOT;
    const outside = state === STATE.RUNNING_ROPE_DIVE || state === STATE.STANDING_ROPE_DIVE;
    const targetSurface = target.body?.loc.bits;
    const targetOnSurface = outside ? targetSurface === LOCATION.FLOOR || targetSurface === LOCATION.APRON
      : targetSurface === (state === STATE.RUNNING_APRON_DIVE ? LOCATION.FLOOR : LOCATION.RING);
    const needsContact = state === STATE.STANDING_ROPE_DIVE || state === STATE.ROPE_SPRINGBOARD;
    if (revision !== w.stateRevision || b.focus !== target || !this.eligibleDiveTarget(target) || !targetOnSurface
      || b.loc.bits !== (fromApron ? LOCATION.APRON : LOCATION.RING)
      || fromApron && b.loc.baseSide !== side
      || needsContact && !this.options.contactWalls(w).some(wall => wall.collision === "ropes" && wall.side === side)
      || state === STATE.ROPE_SPRINGBOARD && !target.posture.lying
      || state === STATE.APRON_SLINGSHOT && (move.slot === 274) !== this.downedDiveTarget(target)) {
      this.diveRequests.delete(w);
      return false;
    }
    if (!this.resources(w, move)) return true;
    this.diveRequests.delete(w);
    this.launchRopeApronDive(w, match, request);
    return true;
  }

  /**
   * VPG design: MISSING-1V1-PART1-SPEC M1-D9/M1-D13. A human's A in a ring corner (D-pad into it) at a lying ring
   * focus starts the slot-270 second-rope dive. The request is latched for this state entry while its actor file
   * loads on demand. True while staging or once 116 started; false lets A fall through to the grab.
   */
  secondRope(w: Wrestler, match: Match): boolean {
    const b = w.body;
    if (!b) return false;
    let request = this.secondRopeRequests.get(w);
    if (request && request.revision !== w.stateRevision) {
      this.secondRopeRequests.delete(w);
      request = undefined;
    }
    if (!request) {
      if (w.control.kind !== "human" || w.state !== STATE.STANDING || w.engagement || b.loc.bits !== LOCATION.RING
        || !(w.pad.pressed & BUTTON.A) || !this.options.inCorner?.(w)) return false;
      const corner = diagonalCorner(dpadDirection(w.pad.down)), target = b.focus;
      if (corner === null || !target || !this.secondRopeTarget(target)) return false;
      const move = this.move(w, 270);
      if (!move) return false;
      request = { move, target, corner, revision: w.stateRevision };
      this.secondRopeRequests.set(w, request);
    }
    if (!this.resources(w, request.move)) return true;
    this.secondRopeRequests.delete(w);
    if (!this.secondRopeTarget(request.target)) return false;
    const { move, target, corner } = request;
    const point = this.options.geometry.corners[corner], outward = unit(point);
    b.position.x = point.x - outward.x * SECOND_ROPE_STAND;
    b.position.z = point.z - outward.z * SECOND_ROPE_STAND;
    b.yaw = bearing(outward);
    // UNVERIFIED: MISSING-1V1-PART1-SPEC M1-D9. Keep the target down until the flight ends, as climb() does.
    this.options.extendGetUp(target, this.options.timings.get(move.master.actorFile)!.rawBytes[12]);
    this.launch(w, target, move, match, STATE.SECOND_ROPE_DIVE, bearing(outward) + 180, 20);
    return true;
  }

  private secondRopeTarget(target: Wrestler): boolean {
    return Boolean(target.body?.available && !target.engagement && target.body.loc.bits === LOCATION.RING
      && target.posture.lying && !inTransition(target));
  }

  private climbing(w: Wrestler, match: Match): void {
    const climb = this.climbs.get(w)!;
    const b = w.body!;
    b.previousPosition = { ...b.position };
    b.previousYaw = b.yaw;
    this.options.focus(w, match, Boolean(w.pad.pressed & BUTTON.C_RIGHT));
    if (w.step !== 4 && w.pad.pressed & BUTTON.R) climb.cancelled = true;
    if (w.step === 0) {
      if (!(w.pad.down & HOLD_PERCH)) climb.jump = true;
      if (!this.advance(w)) return;
      b.yaw += b.animation!.clip.endTurn;
      b.loc.applyCode(4, b.position);
      this.play(w, PERCH_FILE, true);
      match.setState(w, 10, 3);
      if (!climb.cancelled && !climb.jump) return;
    }
    if (w.step === 4) {
      if (!this.advance(w)) return;
      b.yaw += b.animation!.clip.endTurn;
      b.loc.applyCode(climb.apronSide === undefined ? 1 : 3, b.position);
      w.setEndPosture(1);
      match.setState(w, climb.apronSide === undefined ? 48 : 1);
      return;
    }
    if (climb.cancelled) { this.climbDown(w, match, climb); return; }
    if (w.step === 5) {
      climb.perchAge++;
      if (this.advance(w)) {
        const clip = b.animation!.clip;
        this.options.completeTaunt(w, climb.taunt!);
        // UNVERIFIED: Package H inc 2 D11. Code 4 holds the same perch base.
        b.loc.applyCode(clip.locationCode ?? 4, b.position);
        climb.taunt = null;
        this.play(w, PERCH_FILE, true);
        match.setState(w, 10, 3);
      }
      return;
    }
    if (!w.pad.stick.tilted) climb.stickLatched = false;
    if (w.pad.stick.tilted && !climb.stickLatched && climb.perchAge < 150) climb.taunt ??= this.move(w, 233);
    if (climb.taunt) {
      if (!this.options.resource(w, climb.taunt.master.actorFile)) return;
      climb.stickLatched = true;
      this.options.startSpecial(w);
      this.play(w, climb.taunt.master.actorFile, false, false);
      match.setState(w, 10, 5);
      return;
    }
    if (climb.adopted && (w.pad.down & BUTTON.C_DOWN)) climb.holdSeen = true;
    const diveTriggered = climb.adopted
      ? Boolean(w.pad.pressed & (BUTTON.A | BUTTON.B)) || Boolean(climb.holdSeen && !(w.pad.down & HOLD_PERCH))
      : !(w.pad.down & HOLD_PERCH);
    if (climb.jump || diveTriggered || climb.perchAge >= 150) {
      climb.jump = true;
      const target = b.focus, move = this.flyingMove(w, target);
      if (!target || !move) { this.climbDown(w, match, climb); return; }
      if (!this.resources(w, move)) return;
      const outside = move.slot >= 263;
      const outward = bearing(this.options.geometry.corners[climb.corner]);
      this.launch(w, target, move, match, outside ? 122 : move.slot >= 261 ? 123 : 121,
        outward + (outside ? 0 : 180), outside ? 110 : 40);
      return;
    }
    climb.perchAge++;
    this.advance(w);
  }

  private climbDown(w: Wrestler, match: Match, climb: Climb): void {
    const b = w.body!;
    let file = climb.facesIn ? 12089 : 12090;
    if (climb.apronSide !== undefined) {
      // UNVERIFIED: Package H inc 2 D10, face inward before an outside descent.
      if (!climb.facesIn) b.yaw += 180;
      file = climb.apronSide === climb.corner ? 12098 : 12097;
    }
    this.play(w, file);
    match.setState(w, 10, 4);
  }

  /**
   * VPG design: DIVES-AND-PINS-SPEC DV-D12. Request the actor file and the diver's landing outcomes together;
   * every load starts on the first call.
   */
  private resources(w: Wrestler, move: AttackMove): boolean {
    return diveRequiredFiles(move.record.id, move.master.actorFile).map(file => this.options.resource(w, file)).every(Boolean);
  }

  private move(w: Wrestler, slot: number): AttackMove | null {
    return w.moveset ? availableAttack(w.moveset, slot, this.options.catalog) : null;
  }

  private flyingMove(w: Wrestler, target: Wrestler | null): AttackMove | null {
    if (!target?.body?.available) return null;
    // VPG design: DIVES-AND-PINS-SPEC DV-D10. The source slot map: lying, 68/69 or 72–75 (not the 70/71 ground grapple).
    const down = this.downedDiveTarget(target);
    if (target.body.loc.bits !== LOCATION.RING) return this.move(w, down ? 264 : 263);
    const ordinary = down ? 261 : 256;
    return (w.body!.special && this.move(w, ordinary + 1)) || this.move(w, ordinary);
  }

  private downedDiveTarget(target: Wrestler): boolean {
    return target.posture.lying || target.state === 68 || target.state === 69 || (target.state >= 72 && target.state <= 75);
  }

  private diveFactor(w: Wrestler): number {
    return [0.70, 0.85, 1.00, 1.15, 1.30][w.profile?.parameters[20] ?? 2] ?? 1;
  }

  // VPG design: MISSING-1V1-DIVES-SPEC MD-D3/MD-D4. Plant against the approached side, then aim within its cone.
  private launchRopeApronDive(w: Wrestler, match: Match, { move, target, state, side }: DiveRequest): void {
    const b = w.body!, outward = side * 90;
    const springboard = state === STATE.ROPE_SPRINGBOARD || state === STATE.REBOUND_SPRINGBOARD;
    const slingshot = state === STATE.APRON_SLINGSHOT;
    const params = MODEL_A_DIVE_PARAMS.get(move.record.id);
    const plant = params?.plantRootToRopeCm;
    if (springboard || plant != null) {
      const wall = this.options.geometry.walls.find(wall => wall.collision === "ropes" && wall.side === side)!;
      const rope = rotate({ ...wall.a, y: 0 }, -outward).z;
      const local = rotate(b.position, -outward);
      if (springboard) local.z = rope - SPRINGBOARD_CLEARANCE;
      else if (slingshot) local.z = rope + plant!;
      else local.z = Math.min(local.z, rope - plant!);
      Object.assign(b.position, rotate(local, outward));
    }
    if (springboard) {
      this.launch(w, target, move, match, state, outward + 180, 20, outward);
      return;
    }
    const reference = outward + (slingshot ? 180 : 0);
    const aim = target.body?.joints[move.record.diveAimJoint - 1] ?? target.body?.pelvis;
    const offset = aim && { x: aim.x - b.position.x, z: aim.z - b.position.z };
    const yaw = params && offset ? turnToward(reference, bearing(offset), slingshot ? 30 : 20) : reference;
    const direction = heading(yaw);
    let correctionStride = 0;
    if (params) {
      const limit = move.record.diveReach * this.diveFactor(w);
      const correction = offset ? offset.x * direction.x + offset.z * direction.z - params.naturalAimCm
        : params.defaultCorrectionCm;
      const bounded = Math.max(params.correctionMinCm, Math.min(params.correctionMaxCm, Math.max(-limit, Math.min(limit, correction))));
      const { rawBytes } = this.options.timings.get(move.master.actorFile)!;
      correctionStride = bounded / (rawBytes[12] - rawBytes[11] + 1);
    }
    const chain = RUNNING_DIVE_CHAINS_113.get(move.record.id);
    b.yaw += angleDifference(yaw, b.yaw);
    this.play(w, move.master.actorFile);
    this.dives.set(w, {
      mode: params ? "A" : "R", move, target, chain, direction, correctionStride,
      clipDrop: chain?.clipDrop ?? params?.clipDrop ?? false,
      strikePoints: diveStrikePoints(move.record.strikePoints[0]),
      hit: false, lying: false, dodged: false,
    });
    match.setState(w, state);
  }

  private launch(w: Wrestler, target: Wrestler, move: AttackMove, match: Match, state: number,
    reference: number, clamp: number, fixedBodyYaw?: number): void {
    const clip = this.options.clips.get(move.master.actorFile), timing = this.options.timings.get(clip.file)!;
    const b = w.body!, aim = target.body!.joints[move.record.diveAimJoint - 1] ?? target.body!.pelvis;
    const yaw = turnToward(reference, bearing({ x: aim.x - b.position.x, z: aim.z - b.position.z }), clamp);
    const factor = this.diveFactor(w);
    // UNVERIFIED: MISSING-1V1-PART1-SPEC M1-D11. The second-rope dive has no minimum travel.
    const maxTravel = 2 * move.record.diveReach * factor, minTravel = state === STATE.SECOND_ROPE_DIVE ? 0
      : state === 117 ? 60 : state === 122 ? 120 : 100;
    const landingCode = timing.locationCode === 2 || state === 117 || state === 122 && target.body!.loc.bits === LOCATION.FLOOR
      ? 2 : state === 122 ? 3 : 1;
    // VPG design: DIVES-AND-PINS-SPEC DV-D11. Slots 269–271 reverse the strike: the apron dive turns like flag 8.
    // VPG design: MISSING-1V1-PART1-SPEC M1-D10. The second-rope clips face the corner and dive back into the ring.
    const bodyYaw = fixedBodyYaw ?? (yaw + (move.record.flags & 8 || state === 117 || state === STATE.SECOND_ROPE_DIVE ? 180 : 0));
    let travelYaw = yaw, travel = Math.min(maxTravel, Math.max(minTravel, distance(b.position, aim)));
    const coverAim = DIVE_OUTCOMES.get(clip.file)?.coverAim;
    const secondRopeAim = state === STATE.SECOND_ROPE_DIVE ? SECOND_ROPE_AIM.get(clip.file) : undefined;
    const posture = target.posture;
    const steer = secondRopeAim ?? (move.record.endsInPin && coverAim && posture.lying && !posture.faceDown && !posture.sitting
      && landingCode === 1 && target.body!.loc.bits === LOCATION.RING ? coverAim : undefined);
    if (steer) {
      // VPG design: DIVES-AND-PINS-SPEC DV-D7. Steer the travel so the landing root sits where the cover
      // puts the target's aim joint; the body keeps the unsteered yaw. MISSING-1V1-PART1-SPEC M1-D11 steers
      // the second-rope dive the same way, so its strike point meets the aim joint.
      const offset = rotate({ x: steer.x, y: 0, z: steer.z }, bodyYaw);
      const end = { x: aim.x - offset.x, z: aim.z - offset.z };
      travelYaw = turnToward(reference, bearing({ x: end.x - b.position.x, z: end.z - b.position.z }), clamp);
      travel = Math.min(maxTravel, Math.max(minTravel, distance(b.position, end)));
    }
    const flightStart = timing.rawBytes[11], flightEnd = timing.rawBytes[12];
    b.yaw += angleDifference(bodyYaw, b.yaw);
    this.play(w, clip.file, false, false);
    const player = b.animation!;
    this.dives.set(w, {
      mode: "D", move, strikePoints: diveStrikePoints(move.record.strikePoints[0]),
      target: inTransition(target) ? null : target, direction: heading(travelYaw), travel, landingCode,
      startHeight: b.position.y + player.sample(flightStart)[0].y,
      endHeight: (landingCode === 2 ? 0 : MAT_HEIGHT) + (flightEnd === 255 ? 20 : player.sample(flightEnd)[0].y),
      flightStart, flightEnd,
      surface: landingCode === 2 ? 0 : MAT_HEIGHT,
      clipDrop: state === 117,
      age: 0, hit: false, landed: false, lying: false, dodged: false, outcome: null,
    });
    match.setState(w, state);
  }

  private diving(w: Wrestler, match: Match): void {
    const b = w.body!, dive = this.dives.get(w)!;
    b.previousPosition = { ...b.position };
    b.previousYaw = b.yaw;
    if (dive.mode !== "D") { this.rootDive(w, dive, match); return; }
    if (w.step === 1) { this.outcome(w, dive, match); return; }
    const player = b.animation!;
    this.advance(w);
    if (!dive.landed && player.elapsed >= dive.flightStart) {
      const open = dive.flightEnd === 255, duration = dive.flightEnd - dive.flightStart + 1;
      const age = ++dive.age;
      const height = open ? dive.startHeight + 3 * age - GRAVITY * age * age / 2
        : dive.startHeight + (dive.endHeight - dive.startHeight) * age / duration + 0.08 * age * (duration - age);
      const travelUpdates = open ? Math.max(1, player.clip.length - dive.flightStart + 1) : duration;
      if (age <= travelUpdates) {
        const stride = dive.travel / travelUpdates;
        b.position.x += dive.direction.x * stride;
        b.position.z += dive.direction.z * stride;
      }
      // VPG design: DIVES-AND-PINS-SPEC DV-D6 / DV-D11. An open flight's root rests on the surface; the apron
      // dive's clip carries its own drop.
      if (open && !dive.clipDrop) b.position.y = Math.max(height - player.joints[0].y, dive.surface);
      else if (!dive.clipDrop) b.position.y = Math.max(height, dive.endHeight) - player.joints[0].y;
      this.testDiveContact(w, dive, match);
      dive.landed = dive.clipDrop || !open ? age >= duration : player.done && height - player.joints[0].y <= dive.surface;
      if (dive.landed && !dive.clipDrop) b.loc.applyCode(dive.landingCode, b.position);
    }
    if (!player.done || !dive.landed) return;
    if (w.state === 117 || w.state === STATE.ROPE_SPRINGBOARD || w.state === STATE.REBOUND_SPRINGBOARD) {
      this.finishRopeApronDive(w, dive, match, dive.clipDrop);
      return;
    }
    if (DIVE_OUTCOMES.has(dive.move.master.actorFile) && dive.outcome === null) {
      this.land(w, dive, match);
      return;
    }
    // UNVERIFIED: Package H inc 2 D11, hold an open-ended clip's last pose
    // until code-driven descent reaches the landing surface.
    const open = dive.flightEnd === 255;
    const endCode = open ? 20 : player.clip.endCode;
    // VPG design: MISSING-1V1-PART1-SPEC M1-D12. The second-rope diver's clip carries 0.19–1.12 m of travel
    // without root motion; the next clip starts at its landed pelvis (and rises from the kneel for code 2).
    const endpoint = w.state === STATE.SECOND_ROPE_DIVE ? b.pelvis : null;
    if (!open || !this.options.synthesizeLying?.(w)) b.yaw += player.clip.endTurn;
    w.setEndPosture(endCode);
    if (!dive.hit) this.options.diveMiss(w, dive.move, w.posture.lying);
    if (endpoint && endCode === 2) this.options.prepareKneelRise(w);
    match.setState(w, endState(endCode));
    if (endpoint) b.rebasePelvis(endpoint);
  }

  private rootDive(w: Wrestler, dive: RootDive, match: Match): void {
    const b = w.body!, player = b.animation!;
    this.advance(w);
    // VPG design: MISSING-1V1-DIVES-SPEC MD-D3/MD-D8. Only step two of a running attack can hit.
    if (dive.mode === "A" || dive.chain && w.step === 1) {
      const timing = this.options.timings.get(player.clip.file)!;
      const { elapsed } = player;
      let begin = timing.windowBegin, end = timing.windowEnd;
      if (dive.mode === "A") {
        const start = timing.rawBytes[11], finish = timing.rawBytes[12];
        if (elapsed >= start && elapsed <= finish) {
          b.position.x += dive.direction.x * dive.correctionStride;
          b.position.z += dive.direction.z * dive.correctionStride;
        }
        begin = Math.min(begin, start);
        end = Math.max(end, finish);
      }
      if (inHitWindow(elapsed, begin, end, player.clip.length)) this.testDiveContact(w, dive, match);
    }
    if (!player.done) return;
    if (dive.chain && w.step === 0) {
      const clip = this.options.clips.get(dive.chain.step2);
      b.animation = dive.chain.chainMode === "same-origin" ? player.continueWith(clip) : new AnimationPlayer(clip, false, true);
      w.frame = 0;
      match.setState(w, w.state, 1);
      return;
    }
    this.finishRopeApronDive(w, dive, match, dive.clipDrop);
  }

  private testDiveContact(w: Wrestler, dive: DiveContact, match: Match): void {
    const b = w.body!, target = dive.target;
    if (dive.hit || dive.dodged || !target?.body?.available || target.engagement || inTransition(target)
      || !jointStrikeConnects(dive.strikePoints, b.joints, this.options.radii(w), target.body.joints, this.options.radii(target))) return;
    dive.hit = true;
    if (target.posture.lying) {
      // VPG design: DIVES-AND-PINS-SPEC DV-D5. A landing outcome defers the lying hit to the landing.
      if (DIVE_OUTCOMES.has(dive.move.master.actorFile)) dive.lying = true;
      else this.options.diveLyingHit(w, target, dive.move, match);
    } else {
      const behind = hitFromBehind(target.body.yaw, strikeDirection(bearing(dive.direction), b.pelvis, target.body.pelvis));
      if (this.options.diveHit(w, target, dive.move, behind, match) === "dodged") {
        dive.hit = false;
        dive.dodged = true;
      }
    }
  }

  // VPG design: MISSING-1V1-DIVES-SPEC MD-D6/MD-D7/MD-D8. Land on the final clip's surface and keep its drawn pelvis.
  private finishRopeApronDive(w: Wrestler, dive: DiveContact, match: Match, clipDrop: boolean): void {
    const b = w.body!, clip = b.animation!.clip, prevPelvis = { ...b.pelvis };
    b.loc.applyCode(clip.locationCode ?? (clipDrop ? 2 : 0), b.position);
    b.yaw += clip.endTurn;
    w.setEndPosture(clip.endCode);
    if (dive.move.slot === 267) this.options.completeTaunt(w, dive.move);
    else if (!dive.hit) this.options.diveMiss(w, dive.move, w.posture.lying);
    const next = endState(clip.endCode);
    if (next === STATE.BACK_TO_STANCE && clip.endCode === 2) this.options.prepareKneelRise(w);
    match.setState(w, next);
    b.rebasePelvis(prevPelvis);
  }

  /**
   * VPG design: DIVES-AND-PINS-SPEC DV-D5–D9. Resolve a dive with a landing outcome: the auto-pin, a lying hit
   * (A+1 hit-and-rise or A+4 no pin) or the A+3 miss, played in step 1 from where the actor clip left the root.
   */
  private land(w: Wrestler, dive: CodeDive, match: Match): void {
    const outcome = DIVE_OUTCOMES.get(dive.move.master.actorFile)!, target = dive.target;
    const valid = Boolean(dive.hit && dive.lying && target?.body?.available && target.state === 49
      && target.posture.lying && !target.engagement && !inTransition(target));
    const pinRecord = dive.move.record.endsInPin;
    if (valid && pinRecord && outcome.cover && !target!.posture.faceDown && !target!.posture.sitting
      && w.body!.loc.bits === LOCATION.RING && target!.body!.loc.bits === LOCATION.RING
      && this.options.divePin(w, target!, dive.move, outcome, match)) return;
    let kind: "hit" | "noPin" | "miss" = "miss";
    if (valid) {
      this.options.diveLyingHit(w, target!, dive.move, match);
      kind = pinRecord && outcome.noPin !== null ? "noPin" : "hit";
    }
    this.play(w, kind === "hit" ? outcome.hit : kind === "noPin" ? outcome.noPin! : outcome.miss, false, true);
    dive.outcome = kind;
    match.setState(w, w.state, 1);
  }

  /** DV-D6/DV-D9: the outcome clip's end applies its turn and end posture, the miss Spirit for a miss, then its end state. */
  private outcome(w: Wrestler, dive: CodeDive, match: Match): void {
    if (!this.advance(w)) return;
    const b = w.body!, clip = b.animation!.clip;
    b.yaw += clip.endTurn;
    w.setEndPosture(clip.endCode);
    // A standing target hit by a lying-target record already took its reaction (DV-D1): no miss Spirit then.
    if (dive.outcome === "miss" && !(dive.hit && !dive.lying)) this.options.diveMiss(w, dive.move, w.posture.lying);
    match.setState(w, endState(clip.endCode));
  }

  private play(w: Wrestler, file: number, loop = false, rootMotion = true): void {
    w.body!.animation = new AnimationPlayer(this.options.clips.get(file), loop, loop ? false : rootMotion);
    w.frame = 0;
  }

  private advance(w: Wrestler): boolean {
    const b = w.body!, player = b.animation!, delta = rotate(player.advance(), b.yaw);
    b.position.x += delta.x;
    b.position.z += delta.z;
    w.frame = player.frame;
    return player.done;
  }
}
