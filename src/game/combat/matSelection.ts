/**
 * Deterministic combat rule module. Teaching focus: how the mat's missing source selectors are filled by small,
 * explicit, user-approved stand-ins instead of guesses hidden inside the engine.
 * File: src/game/combat/matSelection.ts
 *
 * User-approved 2026-11-24 from the mat source packet (docs/animations/mat-source-packet.md, decision log §31) and the
 * ground placement review (docs/animations/ground-placement-review.md, §32). Each function is a hook value for
 * `MatOptions`; none is a recovered source rule.
 */
import type { Engagement } from "./Engagement";
import { rotate } from "./geometry";
import type { Vec2, Vec3, Wall } from "./geometry";
import { LOCATION } from "./location";
import type { GroundDragPlan, GroundGrappleSetup, MatReleasePlan, RolloverPlan } from "./mat";
import type { PickUpPlan } from "./pickUp";
import type { Match } from "./Match";
import type { RefereeCount } from "./matRules";
import type { PairPlacement } from "./pairedMoves";
import type { EndPosture } from "./reactionRules";
import { FIRST_LYING_CODE, LAST_LYING_CODE } from "./recoverySelection";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

/** Units a held wrestler crawls toward the ropes per accepted press. */
export const MAT_CRAWL_STEP = 4;
/** Updates per referee count in the sandbox stand-in (`nm-match-rules.csv`, Pinfall). */
export const REFEREE_COUNT_INTERVAL = 30;
/** A released wrestler whose pelvis is lower than this above his base is on the mat (cm). */
export const LYING_PELVIS_HEIGHT = 40;
/** ...and sitting when his head is at least this much higher than his pelvis (cm). */
export const SITTING_HEAD_RISE = 40;

/**
 * Posture read from a pose (clip samples: heights above the base). Hold and pin loops almost all carry end code 0,
 * so their end codes cannot say whether the held wrestler is down. The torso faces down when
 * (left upper arm − right upper arm) × (neck − pelvis) points down.
 * UNVERIFIED: HFSM-BLUEPRINT §5.5 (mat source packet, decision 2 as amended 2026-11-24).
 */
export function releasePosture(joints: readonly Vec3[]): EndPosture {
  const pelvis = joints[0], neck = joints[3], head = joints[4], left = joints[11], right = joints[18];
  if (pelvis.y >= LYING_PELVIS_HEIGHT) return Object.freeze({ lying: false, faceDown: false, sitting: false });
  const ax = left.x - right.x, az = left.z - right.z, bx = neck.x - pelvis.x, bz = neck.z - pelvis.z;
  return Object.freeze({ lying: true, faceDown: az * bx - ax * bz < 0, sitting: head.y - pelvis.y >= SITTING_HEAD_RISE });
}

/** The lying pose code for a posture: face up 20, face down 21, sitting 44, sitting face-down 45 (lying poses 1, 2, 25, 26). */
export function postureLyingCode(posture: EndPosture): number | null {
  if (!posture.lying) return null;
  return posture.sitting ? (posture.faceDown ? 45 : 44) : (posture.faceDown ? 21 : 20);
}

/**
 * The code that picks a lying pose on entering 49: the entering clip's own end code when it is a lying code,
 * otherwise the pose for the wrestler's posture (a hold released by `immediateMatRelease` enters with code 0).
 * UNVERIFIED: HFSM-BLUEPRINT §7.2 (mat source packet, decision 2 as amended 2026-11-24).
 */
export function lyingEntryCode(code: number | null, posture: EndPosture): number | null {
  if (code !== null && code >= FIRST_LYING_CODE && code <= LAST_LYING_CODE) return code;
  return postureLyingCode(posture) ?? code;
}

/**
 * Escape, kick-out and rope break end the hold at once: the source handlers only set states (68, 69, 73 → 48) and
 * no release clip exists. The attacker goes to 48. The receiver keeps the posture his current pose shows: on the
 * mat he goes to 49 and gets up through 79, otherwise to 48.
 * UNVERIFIED: HFSM-BLUEPRINT §5.5 (mat source packet, decision 2 as amended 2026-11-24).
 */
export function immediateMatRelease(pair: Engagement): MatReleasePlan {
  const joints = pair.receiver.body?.animation?.joints;
  const posture = joints ? releasePosture(joints) : Object.freeze({ ...pair.receiver.posture });
  return Object.freeze({
    kind: "immediate",
    actorState: STATE.BACK_TO_STANCE,
    receiverState: posture.lying ? STATE.LYING : STATE.BACK_TO_STANCE,
    receiverPosture: posture,
  });
}

/**
 * Submission crawl: each accepted press moves the pair `step` units straight toward the in-ring rope nearest the held
 * wrestler's pelvis (first rope side wins a tie). The rope break then fires on contact as usual.
 * UNVERIFIED: DAMAGE-SYSTEM §7 (mat source packet, decision 3).
 */
export function ropeCrawl(walls: readonly Wall[], step = MAT_CRAWL_STEP): (pair: Engagement) => Vec2 | false {
  const ropes = walls.filter(wall => wall.location & LOCATION.RING);
  return pair => {
    const b = pair.receiver.body;
    if (!b || !(b.loc.bits & LOCATION.RING) || !ropes.length) return false;
    const p = b.pelvis;
    let nearest: Wall | null = null, best = Infinity;
    for (const rope of ropes) {
      const inside = (p.x - rope.a.x) * rope.normal.x + (p.z - rope.a.z) * rope.normal.z;
      if (inside < best) { best = inside; nearest = rope; }
    }
    // `|| 0` keeps a zero component +0.
    return Object.freeze({ x: -nearest!.normal.x * step || 0, z: -nearest!.normal.z * step || 0 });
  };
}

/**
 * Combat-sandbox referee: counts 1, 2 and 3 after 30, 60 and 90 updates of the pin; 3 is the fall. The director
 * owns the real count (its contract is not written), so only the development preview uses this.
 * UNVERIFIED: MOVE-SYSTEM §9 / nm-match-rules.csv "Pinfall" (mat source packet, decision 4).
 */
export function sandboxRefereeCount(pin: { readonly updates: number }): RefereeCount {
  return Math.min(3, Math.floor(pin.updates / REFEREE_COUNT_INTERVAL)) as RefereeCount;
}

/* Ground placement review, user-approved 2026-11-24 (docs/animations/ground-placement-review.md, decision log §32). */

/** A ground slot category: the opponent's posture (sitting face-down is kneeling on all fours) and the attacker's end. */
export type GroundCategory =
  | "faceUpHead" | "faceDownHead" | "faceUpFeet" | "faceDownFeet"
  | "sittingHead" | "sittingFeet" | "kneelingHead" | "kneelingFeet";

/** Receiver relative to the attacker, as every paired placement: cm in the attacker's frame, degrees about +Y. */
export type GroundPlacement = PairPlacement;

export interface RolloverPair { readonly actor: number; readonly receiver: number }

/** One drag approach: entry, travelling loop cycle and let-go pairs, sharing one placement. */
export interface GroundDragConfig {
  readonly entry: RolloverPair;
  readonly loop: RolloverPair;
  readonly letGo: RolloverPair;
  readonly placement: GroundPlacement;
}

export interface GroundClipConfig {
  readonly placements: Readonly<Record<GroundCategory, GroundPlacement>>;
  /** Attacker clip from standing to the bent ground-grapple pose. */
  readonly setup: number;
  readonly rollover: {
    /** Approaches 1–4 for an opponent lying face down (rolled face up), and face up (rolled face down). */
    readonly faceDown: readonly RolloverPair[];
    readonly faceUp: readonly RolloverPair[];
    /** Approach numbers usable from each end. */
    readonly feet: readonly number[];
    readonly head: readonly number[];
  };
  /** Drag approaches by category; categories without clips (sitting, kneeling) keep the drag gap. */
  readonly drag: Readonly<Partial<Record<GroundCategory, GroundDragConfig>>>;
}

/** The slot category (matRules.groundGrappleBaseSlot's index: head*4 + sitting*2 + facedown). */
export function groundCategory(atHead: boolean, posture: EndPosture): GroundCategory {
  const end = atHead ? "Head" : "Feet";
  if (posture.sitting) return posture.faceDown ? `kneeling${end}` : `sitting${end}`;
  return posture.faceDown ? `faceDown${end}` : `faceUp${end}`;
}

/** The inverse placement: the attacker relative to the opponent (how a ground reversal's bent attacker is placed). */
export function inversePlacement(p: PairPlacement): PairPlacement {
  const back = rotate(p.translation, -p.yaw);
  // `|| 0` keeps zero components +0; yaw normalized to [0, 360).
  return Object.freeze({
    translation: Object.freeze({ x: -back.x || 0, y: -back.y || 0, z: -back.z || 0 }),
    yaw: ((-p.yaw % 360) + 360) % 360,
  });
}

/**
 * Ground setup (70/71): the attacker plays the setup clip while the engine moves him to the category's start spot;
 * the opponent keeps his lying loop and does not move.
 * UNVERIFIED: HFSM-BLUEPRINT §6.4 (ground placement review, decision 3).
 */
export function groundSetupPlan(config: GroundClipConfig): (actor: Wrestler, receiver: Wrestler, atHead: boolean) => GroundGrappleSetup {
  return (_actor, receiver, atHead) => Object.freeze({
    actor: Object.freeze({ file: config.setup, loop: false, rootMotion: false }),
    approach: config.placements[groundCategory(atHead, receiver.posture)],
  });
}

/**
 * Rollover from 70 (54/55): the pair stays at its category placement. The opponent's posture picks the direction;
 * approach 3 at the feet, and at the head one of 1, 2 or 4 by the match RNG. Sitting opponents have no rollover clip.
 * UNVERIFIED: HFSM-BLUEPRINT §6.1 (ground placement review, decision 5).
 */
export function rolloverPlan(config: GroundClipConfig): (actor: Wrestler, receiver: Wrestler, match: Match, atHead: boolean) => RolloverPlan | null {
  return (_actor, receiver, match, atHead) => {
    if (receiver.posture.sitting) return null;
    const approaches = atHead ? config.rollover.head : config.rollover.feet;
    const approach = approaches.length > 1 ? approaches[match.rng.draw() % approaches.length] : approaches[0];
    const pair = (receiver.posture.faceDown ? config.rollover.faceDown : config.rollover.faceUp)[approach - 1];
    if (!pair) return null;
    return Object.freeze({
      actor: Object.freeze({ file: pair.actor, loop: false, rootMotion: true }),
      receiver: Object.freeze({ file: pair.receiver, loop: false, rootMotion: true }),
      placement: config.placements[groundCategory(atHead, receiver.posture)],
    });
  };
}

/**
 * Drag from 70 (C-Left still held at the end of the setup): the approach for the opponent's posture and the attacker's
 * end. Sitting and kneeling opponents have no drag clips (null keeps the gap).
 * UNVERIFIED: HFSM-BLUEPRINT §6.4 (drag source packet, decisions 1–2).
 */
export function groundDragPlan(config: GroundClipConfig): (actor: Wrestler, receiver: Wrestler, atHead: boolean) => GroundDragPlan | null {
  return (_actor, receiver, atHead) => {
    const drag = config.drag[groundCategory(atHead, receiver.posture)];
    return drag ? Object.freeze({ entry: drag.entry, loop: drag.loop, letGo: drag.letGo, placement: drag.placement }) : null;
  };
}

/* Pick-up source packet, user-approved 2026-11-25 (docs/animations/pick-up-source-packet.md, decision log §38). */

/** One pick-up approach: actor files of long steps 1–5 and short-form steps 1–3 (receiver = actor + 1). */
export interface PickUpApproachConfig {
  readonly long: readonly [number, number, number, number, number];
  readonly short: readonly [number, number, number];
  readonly placement: GroundPlacement;
  readonly shortPlacement: GroundPlacement;
}

/** Approaches 1–4: face up on the opponent's +X / −X side (head on the attacker's left / right), face down +X / −X. */
export interface PickUpConfig {
  readonly approaches: Readonly<Record<1 | 2 | 3 | 4, PickUpApproachConfig>>;
}

/**
 * The approach: the opponent's posture and the side of him the attacker stands on, in the opponent's own frame (where
 * the placements put him). Face up: +X 1, −X 2; face down (and kneeling): +X 3, −X 4. A tie takes +X.
 * UNVERIFIED: HFSM-BLUEPRINT §6.1 (pick-up source packet, decision 1).
 */
export function pickUpApproach(actor: Wrestler, receiver: Wrestler): 1 | 2 | 3 | 4 {
  const a = actor.body!.pelvis, r = receiver.body!;
  const local = rotate({ x: a.x - r.position.x, y: 0, z: a.z - r.position.z }, -r.yaw);
  const plusX = local.x >= 0;
  if (receiver.posture.faceDown) return plusX ? 3 : 4;
  return plusX ? 1 : 2;
}

/**
 * Pick-up from 56: a lying opponent gets the long form (lift, then pull or half, then stand-up or counter), a sitting or
 * kneeling one the short form. Every step of an approach shares its placement.
 * UNVERIFIED: HFSM-BLUEPRINT §6.1 (pick-up source packet, decisions 1–4).
 */
export function pickUpPlan(config: PickUpConfig): (actor: Wrestler, receiver: Wrestler) => PickUpPlan | null {
  const pair = (actor: number) => Object.freeze({ actor, receiver: actor + 1 });
  return (actor, receiver) => {
    if (!receiver.posture.lying) return null;
    const approach = config.approaches[pickUpApproach(actor, receiver)];
    const faceDown = receiver.posture.faceDown;
    if (receiver.posture.sitting) {
      const [lift, standUp, counter] = approach.short;
      return Object.freeze({ placement: approach.shortPlacement, faceDown, lift: pair(lift), pull: null, half: null, standUp: pair(standUp), counter: pair(counter) });
    }
    const [lift, pull, standUp, counter, half] = approach.long;
    return Object.freeze({ placement: approach.placement, faceDown, lift: pair(lift), pull: pair(pull), half: pair(half), standUp: pair(standUp), counter: pair(counter) });
  };
}
