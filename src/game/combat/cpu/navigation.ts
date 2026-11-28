/**
 * CPU navigation. Teaching focus: safe cardinal walking, certified mid-side
 * ring/apron/floor routes, count-out return priority and stuck-tangent recovery
 * derived strictly from copied geometry and frozen perception.
 * File: src/game/combat/cpu/navigation.ts
 *
 * CPU-SPEC M10-04 (CPU-D4). Pure functions over immutable values: no live body,
 * wall or locomotion reference ever enters navigation.
 */
import { BUTTON } from "../input/buttons";
import { EMPTY_PAD } from "../input/inputWords";
import type { PadSnapshot } from "../input/inputWords";
import type { NavigationGeometry, WallAffordance } from "../locomotion";
import { GROUND_GRAPPLE_RANGE } from "../matRules";
import { cardinalToward, directionBits } from "./actions";
import type { CapabilityCertificate, CardinalDirection, CpuAction, CpuPerception } from "./types";

/** M10-04 stuck recovery & chase thresholds (30 Hz updates / game units). */
export const STUCK_WINDOW_UPDATES = 12;
export const STUCK_MIN_DISPLACEMENT = 8;
export const TANGENT_UPDATES = 12;
export const MAX_BLOCKED_TANGENTS = 2;
export const RETRY_DELAY_UPDATES = 8;
export const CHASE_OUTSIDE_UPDATES = 30;
export const APPROACH_STOP_DISTANCE = 84;
export const GROUND_APPROACH_STOP_DISTANCE = GROUND_GRAPPLE_RANGE - 18;
export const SLIDE_IN_MIN_DISTANCE = 110;
export const SLIDE_IN_CORRIDOR = 36;

export interface NavigationState {
  readonly mode: "route" | "release" | "tangent" | "delay";
  readonly windowStart: { readonly x: number; readonly z: number } | null;
  readonly windowTicks: number;
  readonly tangentDir: CardinalDirection;
  readonly tangentTicks: number;
  readonly blockedTangents: number;
  readonly delayTicks: number;
  readonly laneOffset: number;
}

export const INITIAL_NAVIGATION_STATE: NavigationState = Object.freeze({
  mode: "route",
  windowStart: null,
  windowTicks: 0,
  tangentDir: "none",
  tangentTicks: 0,
  blockedTangents: 0,
  delayTicks: 0,
  laneOffset: 0,
});

export interface NavigationOutput {
  readonly state: NavigationState;
  readonly pad: PadSnapshot | null;
  readonly action: CpuAction | null;
  readonly reason: string;
}

interface Point2 { readonly x: number; readonly z: number }

const CENTER = Object.freeze({ x: 0, y: 0 });
const CARDINAL_CW: Readonly<Record<Exclude<CardinalDirection, "none">, Exclude<CardinalDirection, "none">>> = Object.freeze({
  up: "right", right: "down", down: "left", left: "up",
});
const CARDINAL_CCW: Readonly<Record<Exclude<CardinalDirection, "none">, Exclude<CardinalDirection, "none">>> = Object.freeze({
  up: "left", left: "down", down: "right", right: "up",
});

function walkPad(dir: CardinalDirection, extra = 0, pressed = 0): PadSnapshot {
  const down = directionBits(dir) | extra;
  return down === 0 && pressed === 0 ? EMPTY_PAD : Object.freeze({ down, pressed, stick: CENTER });
}

function dist2(a: Point2, b: Point2): number {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

function wallMidpoint(wall: WallAffordance): Point2 {
  return { x: (wall.a.x + wall.b.x) / 2, z: (wall.a.z + wall.b.z) / 2 };
}

function wallWaypoint(wall: WallAffordance, offset: number): Point2 {
  const mid = wallMidpoint(wall);
  return { x: mid.x + wall.normal.x * offset, z: mid.z + wall.normal.z * offset };
}

function isClimbableSkirt(wall: WallAffordance): boolean {
  return wall.type === 0x10 && (wall.flags & 8) !== 0;
}

/**
 * M10-04: choose certified mid-side by shortest waypoint distance, breaking
 * ties by ascending arena side index. `laneOffset` rotates to the next valid
 * return lane after repeated blocked tangents.
 */
export function chooseCertifiedMidSide(
  origin: Point2,
  walls: readonly WallAffordance[],
  offset: number,
  laneOffset = 0,
): { readonly wall: WallAffordance; readonly waypoint: Point2 } | null {
  if (!walls.length) return null;
  const ranked = walls
    .map(wall => {
      const waypoint = wallWaypoint(wall, offset);
      return { wall, waypoint, d: dist2(origin, waypoint) };
    })
    .sort((a, b) => (Math.abs(a.d - b.d) > 1e-6 ? a.d - b.d : a.wall.side - b.wall.side));
  const pick = ranked[laneOffset % ranked.length];
  return { wall: pick.wall, waypoint: pick.waypoint };
}

/** Point-to-segment distance for ring-post / ring-interior clearance checks on the floor. */
function pointSegmentDistance(p: Point2, a: Point2, b: Point2): number {
  const sx = b.x - a.x, sz = b.z - a.z;
  const lenSq = sx * sx + sz * sz;
  if (lenSq < 1e-9) return dist2(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * sx + (p.z - a.z) * sz) / lenSq));
  return Math.hypot(p.x - (a.x + sx * t), p.z - (a.z + sz * t));
}

/**
 * Floor lane waypoint around ring posts and the ring apron perimeter when a
 * straight floor segment would clip a ring post or cross through the ring.
 */
function floorWaypoint(origin: Point2, target: Point2, geometry: NavigationGeometry): Point2 {
  const clearance = geometry.minimumWallRadius + 30;
  const blockingPost = geometry.posts
    .filter(post => pointSegmentDistance(post, origin, target) < clearance && dist2(origin, post) > 5)
    .sort((a, b) => dist2(origin, a) - dist2(origin, b))[0];
  if (!blockingPost) return target;
  const norm = Math.hypot(blockingPost.x, blockingPost.z) || 1;
  const push = geometry.minimumWallRadius + 55;
  const outsidePost = {
    x: blockingPost.x + (blockingPost.x / norm) * push,
    z: blockingPost.z + (blockingPost.z / norm) * push,
  };
  return dist2(origin, outsidePost) > 20 ? outsidePost : target;
}

function resetStuck(state: NavigationState, keepLane = true): NavigationState {
  if (state.mode === "route" && state.windowStart === null && state.windowTicks === 0 && state.blockedTangents === 0 && (keepLane || state.laneOffset === 0)) {
    return state;
  }
  return Object.freeze({
    ...INITIAL_NAVIGATION_STATE,
    laneOffset: keepLane ? state.laneOffset : 0,
  });
}

function apronTangentDirection(side: number, sign: -1 | 1): CardinalDirection {
  // Local +x rotated by side * 90° matches Locomotion.walkApron.
  const rad = side * Math.PI / 2;
  const vx = Math.cos(rad) * sign;
  const vz = -Math.sin(rad) * sign;
  return cardinalToward({ x: 0, z: 0 }, { x: vx, z: vz });
}

function isUnsupportedLeaf(perception: CpuPerception): boolean {
  const f = perception.focus;
  if (!f || !f.available) return false;
  const phase = perception.visibleAction.focus?.phase;
  return phase === "transit" || phase === "climb" || phase === "perch" || phase === "other";
}

function chooseReturnToRing(
  perception: CpuPerception,
  state: NavigationState,
  geometry: NavigationGeometry,
  certificate: CapabilityCertificate,
  reason: string,
): NavigationOutput {
  const { self, affordances, actions } = perception;
  if (self.surface === "apron") {
    const apron = affordances?.apron;
    if (!apron) return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: `${reason}:apron-wait` };
    if (apron.nearStep || Math.abs(apron.along) > apron.limit * 0.55) {
      const sign: -1 | 1 = apron.along > 0 ? -1 : 1;
      const dir = apronTangentDirection(apron.side, sign);
      return applyFreeMovement(perception, state, dir, `${reason}:apron-align`, true);
    }
    const enter = actions.find(a => a.id === "transit:apron:111");
    if (enter) return { state: resetStuck(state, false), pad: null, action: enter, reason: `${reason}:apron-111` };
    return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: `${reason}:apron-no-cert` };
  }

  if (self.surface === "floor") {
    const holdEnter = actions.find(a => a.cls === "transit" && a.branches.includes(111) && a.id.endsWith(":hold"));
    if (holdEnter) return { state: resetStuck(state, false), pad: null, action: holdEnter, reason: `${reason}:floor-111-hold` };
    const tapEnter = actions.find(a => a.cls === "transit" && a.branches.includes(111));
    if (tapEnter) return { state: resetStuck(state, false), pad: null, action: tapEnter, reason: `${reason}:floor-111-tap` };

    const skirts = geometry.ringsideWalls.filter(isClimbableSkirt);
    const chosen = chooseCertifiedMidSide(self.pelvis, skirts, geometry.minimumWallRadius + 6, state.laneOffset);
    if (!chosen) return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: `${reason}:no-skirt` };

    // M10-04: voluntary cardinal floor run with C-Down held slides in via 155 when aligned with a skirt.
    if (certificate.transits.slideIn && state.mode === "route") {
      const mid = wallMidpoint(chosen.wall);
      const d = dist2(self.pelvis, mid);
      const dir = cardinalToward(self.pelvis, mid);
      const aligned = dir === "left" || dir === "right"
        ? Math.abs(self.pelvis.z - mid.z) <= SLIDE_IN_CORRIDOR
        : Math.abs(self.pelvis.x - mid.x) <= SLIDE_IN_CORRIDOR;
      const intoSkirt = (dir === "up" && chosen.wall.normal.z < -0.5)
        || (dir === "down" && chosen.wall.normal.z > 0.5)
        || (dir === "right" && chosen.wall.normal.x < -0.5)
        || (dir === "left" && chosen.wall.normal.x > 0.5);
      const clearOfPosts = geometry.posts.every(p => pointSegmentDistance(p, self.pelvis, mid) >= geometry.minimumWallRadius + 20);
      if (d >= SLIDE_IN_MIN_DISTANCE && aligned && intoSkirt && clearOfPosts) {
        return {
          state: resetStuck(state),
          pad: walkPad(dir, BUTTON.C_DOWN, BUTTON.C_DOWN),
          action: null,
          reason: `${reason}:slide-in-start`,
        };
      }
    }

    const waypoint = floorWaypoint(self.pelvis, chosen.waypoint, geometry);
    const dir = cardinalToward(self.pelvis, waypoint);
    return applyFreeMovement(perception, state, dir, `${reason}:floor-route`, true);
  }

  return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: `${reason}:in-ring` };
}

/**
 * M10-04 stuck recovery:
 * - Over 12 updates of free movement, if committed displacement < 8 units:
 *   1) Release for 1 sample
 *   2) Move along the next certified tangent for up to 12 updates
 *   3) Recompute route
 * - After 2 blocked tangents: prefer next verified return lane (when returning)
 *   or take an 8-update neutral retry delay.
 */
function applyFreeMovement(
  perception: CpuPerception,
  state: NavigationState,
  desiredDir: CardinalDirection,
  reason: string,
  preferReturnLane: boolean,
): NavigationOutput {
  const pelvis = perception.self.pelvis;
  const here = { x: pelvis.x, z: pelvis.z };

  if (state.mode === "release") {
    if (state.blockedTangents >= MAX_BLOCKED_TANGENTS) {
      const next: NavigationState = Object.freeze({
        ...state,
        mode: "delay",
        delayTicks: 0,
        windowStart: null,
        windowTicks: 0,
        laneOffset: preferReturnLane ? state.laneOffset + 1 : state.laneOffset,
      });
      return { state: next, pad: EMPTY_PAD, action: null, reason: `${reason}:stuck-release-to-delay` };
    }
    const baseDir: Exclude<CardinalDirection, "none"> = desiredDir === "none" ? "right" : desiredDir;
    const tangentDir = state.blockedTangents % 2 === 0 ? CARDINAL_CW[baseDir] : CARDINAL_CCW[baseDir];
    const next: NavigationState = Object.freeze({
      ...state,
      mode: "tangent",
      tangentDir,
      tangentTicks: 0,
      windowStart: Object.freeze(here),
      windowTicks: 0,
    });
    return { state: next, pad: EMPTY_PAD, action: null, reason: `${reason}:stuck-release` };
  }

  if (state.mode === "delay") {
    const nextTicks = state.delayTicks + 1;
    if (nextTicks >= RETRY_DELAY_UPDATES) {
      return {
        state: Object.freeze({ ...INITIAL_NAVIGATION_STATE, laneOffset: state.laneOffset }),
        pad: EMPTY_PAD,
        action: null,
        reason: `${reason}:stuck-delay-done`,
      };
    }
    return {
      state: Object.freeze({ ...state, delayTicks: nextTicks }),
      pad: EMPTY_PAD,
      action: null,
      reason: `${reason}:stuck-delay`,
    };
  }

  if (state.mode === "tangent") {
    const ticks = state.tangentTicks + 1;
    const pad = walkPad(state.tangentDir);
    if (ticks >= TANGENT_UPDATES) {
      const moved = state.windowStart ? dist2(state.windowStart, here) : 0;
      if (moved < STUCK_MIN_DISPLACEMENT) {
        return {
          state: Object.freeze({
            ...state,
            mode: "release",
            tangentTicks: ticks,
            blockedTangents: state.blockedTangents + 1,
          }),
          pad,
          action: null,
          reason: `${reason}:stuck-tangent-blocked`,
        };
      }
      return {
        state: Object.freeze({ ...INITIAL_NAVIGATION_STATE, laneOffset: state.laneOffset }),
        pad,
        action: null,
        reason: `${reason}:stuck-tangent-clear`,
      };
    }
    return {
      state: Object.freeze({ ...state, tangentTicks: ticks }),
      pad,
      action: null,
      reason: `${reason}:stuck-tangent`,
    };
  }

  if (desiredDir === "none") {
    return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: `${reason}:arrived` };
  }

  if (!state.windowStart) {
    return {
      state: Object.freeze({ ...state, windowStart: Object.freeze(here), windowTicks: 1 }),
      pad: walkPad(desiredDir),
      action: null,
      reason,
    };
  }

  const nextTicks = state.windowTicks + 1;
  if (nextTicks >= STUCK_WINDOW_UPDATES) {
    const moved = dist2(state.windowStart, here);
    if (moved < STUCK_MIN_DISPLACEMENT) {
      return {
        state: Object.freeze({
          ...state,
          mode: "release",
          windowStart: Object.freeze(here),
          windowTicks: 0,
        }),
        pad: walkPad(desiredDir),
        action: null,
        reason: `${reason}:stuck-detected`,
      };
    }
    return {
      state: Object.freeze({
        ...state,
        windowStart: Object.freeze(here),
        windowTicks: 0,
        blockedTangents: 0,
      }),
      pad: walkPad(desiredDir),
      action: null,
      reason,
    };
  }

  return {
    state: Object.freeze({ ...state, windowTicks: nextTicks }),
    pad: walkPad(desiredDir),
    action: null,
    reason,
  };
}

/**
 * Compute one navigation update for a free-moving CPU (state 1 or voluntary 3).
 * Never emits retry inputs while a crossing, transit or authored animation is
 * progressing.
 */
export function stepNavigation(
  perception: CpuPerception,
  state: NavigationState,
  geometry: NavigationGeometry,
  certificate: CapabilityCertificate,
  options: { readonly outsideFocusTicks: number },
): NavigationOutput {
  const { self, focus, spacing, affordances, timing, actions } = perception;

  if (!self.available || perception.engagement || affordances?.committed) {
    return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: "committed" };
  }

  const countOutActive = Boolean(timing.director?.countOutActive);

  // Voluntary running (state 3): hold C-Down for floor slide-in, or stop if out of line / past target.
  if (self.leaf === 3) {
    if (perception.visibleAction.self.running !== "voluntary") {
      return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: "whipped-run" };
    }
    if (self.surface === "floor" && certificate.transits.slideIn && (countOutActive || !focus || focus.surface === "ring")) {
      return { state: resetStuck(state), pad: walkPad("none", BUTTON.C_DOWN), action: null, reason: "slide-in-hold" };
    }
    const stopAction = actions.find(a => a.id === "run:stop") ?? null;
    const pastStartup = timing.selfAge >= 1;
    const outOfLine = !focus || !spacing || !spacing.sameSurface
      || Math.abs(spacing.facingError) > 45
      || (spacing.distance < 60 && Math.abs(spacing.facingError) > 30);
    if (pastStartup && outOfLine && stopAction) {
      return { state: resetStuck(state), pad: null, action: stopAction, reason: "run-stop-out-of-line" };
    }
    return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: "run-continue" };
  }

  if (self.leaf !== 1) {
    return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: "non-free-leaf" };
  }

  // Priority 1: count-out return (works even without a focus!).
  if (countOutActive && self.surface !== "ring") {
    return chooseReturnToRing(perception, state, geometry, certificate, "return-count-out");
  }

  // Missing focus with no count-out: return to ring if outside, else hold neutral.
  if (!focus || !focus.available || !spacing) {
    if (self.surface !== "ring") {
      return chooseReturnToRing(perception, state, geometry, certificate, "return-no-focus");
    }
    return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: "no-focus" };
  }

  // Focus waiting in an unsupported leaf: stay safe, return to ring if outside, never launch.
  if (isUnsupportedLeaf(perception)) {
    if (self.surface !== "ring") {
      return chooseReturnToRing(perception, state, geometry, certificate, "return-unsupported-foe");
    }
    if (Math.hypot(self.pelvis.x, self.pelvis.z) > 80) {
      return applyFreeMovement(perception, state, cardinalToward(self.pelvis, { x: 0, z: 0 }), "center-unsupported-foe", false);
    }
    return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: "wait-unsupported-foe" };
  }

  // Cross-surface navigation.
  if (!spacing.sameSurface) {
    if (self.surface === "apron") {
      if (focus.surface === "floor" && !countOutActive && options.outsideFocusTicks >= CHASE_OUTSIDE_UPDATES) {
        const apron = affordances?.apron;
        if (apron && (apron.nearStep || Math.abs(apron.along) > apron.limit * 0.55)) {
          return applyFreeMovement(perception, state, apronTangentDirection(apron.side, apron.along > 0 ? -1 : 1), "chase-apron-align", false);
        }
        const leave = actions.find(a => a.id === "transit:apron:110");
        if (leave) return { state: resetStuck(state, false), pad: null, action: leave, reason: "chase-apron-110" };
      }
      return chooseReturnToRing(perception, state, geometry, certificate, "apron-return");
    }

    if (self.surface === "floor") {
      return chooseReturnToRing(perception, state, geometry, certificate, "floor-return");
    }

    // Self is in the ring while focus is outside (floor or apron).
    if (self.surface === "ring") {
      // M10-04: once returned during a running count, stay in-ring until it resets.
      if (countOutActive || options.outsideFocusTicks < CHASE_OUTSIDE_UPDATES || !certificate.transits.leaveRing) {
        if (Math.hypot(self.pelvis.x, self.pelvis.z) > 90) {
          return applyFreeMovement(perception, state, cardinalToward(self.pelvis, { x: 0, z: 0 }), "hold-ring-center", false);
        }
        return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: countOutActive ? "hold-ring-count-out" : "wait-outside-foe" };
      }
      // Chase outside via certified ring mid-side!
      const chosen = chooseCertifiedMidSide(focus.pelvis, geometry.ringWalls, geometry.minimumWallRadius + 4, state.laneOffset);
      if (chosen) {
        const contactMatch = affordances?.contacts.find(c => c.side === chosen.wall.side && c.transit === 110);
        if (contactMatch) {
          const wantHold = focus.surface === "floor";
          const transit = actions.find(a => a.id === `transit:${contactMatch.id}:110:${wantHold ? "hold" : "tap"}`)
            ?? actions.find(a => a.cls === "transit" && a.branches.includes(110));
          if (transit) return { state: resetStuck(state, false), pad: null, action: transit, reason: "chase-ring-110" };
        }
        const targetPoint = wallMidpoint(chosen.wall);
        return applyFreeMovement(perception, state, cardinalToward(self.pelvis, targetPoint), "chase-to-rope", false);
      }
      return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: "chase-no-wall" };
    }
  }

  // Same surface (ring or floor): approach into chosen move reach and stop to let engine face.
  const stopDistance = focus.leaf === 49 ? GROUND_APPROACH_STOP_DISTANCE : APPROACH_STOP_DISTANCE;
  if (spacing.distance <= stopDistance) {
    return { state: resetStuck(state), pad: EMPTY_PAD, action: null, reason: "in-reach" };
  }

  const target = self.surface === "floor"
    ? floorWaypoint(self.pelvis, focus.pelvis, geometry)
    : focus.pelvis;
  const dir = cardinalToward(self.pelvis, target);
  return applyFreeMovement(perception, state, dir, "approach", false);
}
