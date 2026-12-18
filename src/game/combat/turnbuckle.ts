import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import { angleDifference, bearing, distance, heading, rotate, turnToward, unit } from "./geometry";
import type { RingGeometry, Vec2 } from "./geometry";
import { BUTTON } from "./input/buttons";
import { LOCATION, MAT_HEIGHT } from "./location";
import { dpadDirection } from "./locomotion";
import type { Match } from "./Match";
import { endState } from "./reactionRules";
import type { StateRegistry } from "./stateRegistry";
import { diveStrikePoints, hitFromBehind, jointStrikeConnects, strikeDirection } from "./strikeGeometry";
import { inTransition } from "./transitions";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";
import { DIVE_OUTCOMES, diveOutcomeFiles } from "../../data/combat/diveOutcomes";
import type { DiveOutcome } from "../../data/combat/diveOutcomes";
import type { ActiveMoveIdentity, AnimationTiming } from "../../data/combat/types";

const HOLD_PERCH = BUTTON.A | BUTTON.B | BUTTON.C_DOWN;
const FLYING_SLOTS = [256, 257, 261, 262, 263, 264];
const PERCH_FILE = 12092;
const GRAVITY = 0.7; // UNVERIFIED: Package H inc 2 D11, game units per update squared.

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

interface Dive {
  readonly move: AttackMove;
  readonly strikePoints: readonly number[];
  readonly target: Wrestler | null;
  readonly direction: Vec2;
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
  hit: boolean;
  landed: boolean;
  /** DV-D5: a lying target was hit in flight; its effects wait for the landing. */
  lying: boolean;
  /** DV-D2/DV-D3: the target ducked or rolled away; the dive is a miss with no further hit tests. */
  dodged: boolean;
  /** DV-D6: the landing outcome playing in step 1, or null before the landing. */
  outcome: "hit" | "noPin" | "miss" | null;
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
  readonly apronStrike: (w: Wrestler, m: Match) => boolean;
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

  constructor(private readonly options: TurnbuckleOptions) {
    options.states.define({ id: 10, name: "turnbuckle climb and perch", parent: "Moving.Turnbuckle",
      update: (w, m) => this.climbing(w, m), exit: w => this.climbs.delete(w) });
    for (const id of [117, 121, 122, 123]) {
      options.states.define({ id, name: "positional dive", parent: "Attacking.Dives",
        update: (w, m) => this.diving(w, m), exit: w => this.dives.delete(w) });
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
    const input = rotate({ ...dpadDirection(w.pad.down), y: 0 }, -b.loc.baseSide * 90);
    if (!request && input.z > 0.5 && (w.pad.pressed & BUTTON.A) && target?.body?.loc.bits === LOCATION.FLOOR) {
      const move = this.move(w, 271);
      if (move) {
        request = { move, target, revision: w.stateRevision };
        this.apronRequests.set(w, request);
      }
    }
    if (request) {
      if (this.resources(w, request.move.master.actorFile)) {
        this.apronRequests.delete(w);
        this.launch(w, request.target, request.move, match, 117, b.loc.baseSide * 90, 20);
      }
      return true;
    }
    if ((w.pad.down | w.pad.pressed) & BUTTON.B && target?.body?.loc.bits === LOCATION.FLOOR && !inTransition(target)) {
      if (this.options.apronStrike(w, match)) return true;
    }
    return this.options.apronTaunt(w, match);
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
      if (!this.resources(w, move.master.actorFile)) return;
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
  private resources(w: Wrestler, actorFile: number): boolean {
    return [actorFile, ...diveOutcomeFiles(actorFile)].map(file => this.options.resource(w, file)).every(Boolean);
  }

  private move(w: Wrestler, slot: number): AttackMove | null {
    return w.moveset ? availableAttack(w.moveset, slot, this.options.catalog) : null;
  }

  private flyingMove(w: Wrestler, target: Wrestler | null): AttackMove | null {
    if (!target?.body?.available) return null;
    // VPG design: DIVES-AND-PINS-SPEC DV-D10. The source slot map: lying, 68/69 or 72–75 (not the 70/71 ground grapple).
    const down = target.posture.lying || target.state === 68 || target.state === 69 || (target.state >= 72 && target.state <= 75);
    if (target.body.loc.bits !== LOCATION.RING) return this.move(w, down ? 264 : 263);
    const ordinary = down ? 261 : 256;
    return (w.body!.special && this.move(w, ordinary + 1)) || this.move(w, ordinary);
  }

  private launch(w: Wrestler, target: Wrestler, move: AttackMove, match: Match, state: number, reference: number, clamp: number): void {
    const clip = this.options.clips.get(move.master.actorFile), timing = this.options.timings.get(clip.file)!;
    const b = w.body!, aim = target.body!.joints[move.record.diveAimJoint - 1] ?? target.body!.pelvis;
    const yaw = turnToward(reference, bearing({ x: aim.x - b.position.x, z: aim.z - b.position.z }), clamp);
    const factor = [0.70, 0.85, 1.00, 1.15, 1.30][w.profile?.parameters[20] ?? 2] ?? 1;
    const maxTravel = 2 * move.record.diveReach * factor, minTravel = state === 117 ? 60 : state === 122 ? 120 : 100;
    const landingCode = timing.locationCode === 2 || state === 117 || state === 122 && target.body!.loc.bits === LOCATION.FLOOR
      ? 2 : state === 122 ? 3 : 1;
    // VPG design: DIVES-AND-PINS-SPEC DV-D11. Slots 269–271 reverse the strike: the apron dive turns like flag 8.
    const bodyYaw = yaw + (move.record.flags & 8 || state === 117 ? 180 : 0);
    let travelYaw = yaw, travel = Math.min(maxTravel, Math.max(minTravel, distance(b.position, aim)));
    const coverAim = DIVE_OUTCOMES.get(clip.file)?.coverAim;
    const posture = target.posture;
    if (move.record.endsInPin && coverAim && posture.lying && !posture.faceDown && !posture.sitting
      && landingCode === 1 && target.body!.loc.bits === LOCATION.RING) {
      // VPG design: DIVES-AND-PINS-SPEC DV-D7. Steer the travel so the landing root sits where the cover
      // puts the target's aim joint; the body keeps the unsteered yaw.
      const offset = rotate({ x: coverAim.x, y: 0, z: coverAim.z }, bodyYaw);
      const end = { x: aim.x - offset.x, z: aim.z - offset.z };
      travelYaw = turnToward(reference, bearing({ x: end.x - b.position.x, z: end.z - b.position.z }), clamp);
      travel = Math.min(maxTravel, Math.max(minTravel, distance(b.position, end)));
    }
    const flightStart = timing.rawBytes[11], flightEnd = timing.rawBytes[12];
    b.yaw += angleDifference(bodyYaw, b.yaw);
    this.play(w, clip.file, false, false);
    const player = b.animation!;
    this.dives.set(w, {
      move, strikePoints: diveStrikePoints(move.record.strikePoints[0]),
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
    const b = w.body!, dive = this.dives.get(w)!, player = b.animation!;
    b.previousPosition = { ...b.position };
    b.previousYaw = b.yaw;
    if (w.step === 1) { this.outcome(w, dive, match); return; }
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
      const target = dive.target;
      if (!dive.hit && !dive.dodged && target?.body?.available && !target.engagement && !inTransition(target) && jointStrikeConnects(
        dive.strikePoints, b.joints, this.options.radii(w), target.body.joints, this.options.radii(target),
      )) {
        dive.hit = true;
        if (target.posture.lying) {
          // VPG design: DIVES-AND-PINS-SPEC DV-D5. A landing outcome defers the lying hit to the landing.
          if (DIVE_OUTCOMES.has(dive.move.master.actorFile)) dive.lying = true;
          else this.options.diveLyingHit(w, target, dive.move, match);
        } else {
          // VPG design: DIVES-AND-PINS-SPEC DV-D1. The travel heading is the strike direction.
          const behind = hitFromBehind(target.body.yaw, strikeDirection(bearing(dive.direction), b.pelvis, target.body.pelvis));
          if (this.options.diveHit(w, target, dive.move, behind, match) === "dodged") {
            dive.hit = false;
            dive.dodged = true;
          }
        }
      }
      dive.landed = dive.clipDrop || !open ? age >= duration : player.done && height - player.joints[0].y <= dive.surface;
      if (dive.landed && !dive.clipDrop) b.loc.applyCode(dive.landingCode, b.position);
    }
    if (!player.done || !dive.landed) return;
    if (dive.clipDrop) b.loc.applyCode(2, b.position);
    if (DIVE_OUTCOMES.has(dive.move.master.actorFile) && dive.outcome === null) {
      this.land(w, dive, match);
      return;
    }
    // UNVERIFIED: Package H inc 2 D11, hold an open-ended clip's last pose
    // until code-driven descent reaches the landing surface.
    const open = dive.flightEnd === 255;
    const endCode = open ? 20 : player.clip.endCode;
    if (!open || !this.options.synthesizeLying?.(w)) b.yaw += player.clip.endTurn;
    w.setEndPosture(endCode);
    if (!dive.hit) this.options.diveMiss(w, dive.move, w.posture.lying);
    match.setState(w, endState(endCode));
  }

  /**
   * VPG design: DIVES-AND-PINS-SPEC DV-D5–D9. Resolve a dive with a landing outcome: the auto-pin, a lying hit
   * (A+1 hit-and-rise or A+4 no pin) or the A+3 miss, played in step 1 from where the actor clip left the root.
   */
  private land(w: Wrestler, dive: Dive, match: Match): void {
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
  private outcome(w: Wrestler, dive: Dive, match: Match): void {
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
