/**
 * CPU actions. Teaching focus: every CPU choice is a certified gesture made of
 * ordinary pad words; legality is decided before any pad attempt.
 * File: src/game/combat/cpu/actions.ts
 *
 * CPU-SPEC M10-03/M10-04 (CPU-D3, CPU-D4, CPU-D6). Pure functions over frozen
 * facts and a normalized capability certificate.
 */
import { isGrabTargetState } from "../frontLockup";
import { lockupOptionAvailable, projectLockupPick } from "../grappleRules";
import type { LockupHold } from "../grappleRules";
import { BUTTON, STICK_LIMIT } from "../input/buttons";
import { EMPTY_PAD, HOLD_UPDATES } from "../input/inputWords";
import type { PadSnapshot } from "../input/inputWords";
import { GROUND_GRAPPLE_RANGE } from "../matRules";
import { runningGrappleSlotFor } from "../runningGrapples";
import { STATE } from "../types";
import type {
  CapabilityCertificate, CardinalDirection, CertifiedGroundOpener, CertifiedLockupPick, CertifiedRunningGrapple, CertifiedStrike, CpuAction,
  GestureSpec, LockupVariant, MemberFacts, MemberView, PerceptionFacts, Point3, SpacingView,
} from "./types";

/** M10-04: standing grab reach and aim (the runtime's contact gates). */
export const GRAB_REACH = 96;
export const GRAB_AIM_DEGREES = 80;
/** VPG policy: approach stop distance and facing corridor for standing strikes. */
export const STRIKE_REACH = 120;
export const STRIKE_AIM_DEGREES = 80;
/** M10-04: open-approach run window and corridor. */
export const RUN_MIN = 160;
export const RUN_MAX = 320;
export const RUN_AIM_DEGREES = 20;
export const RUN_CORRIDOR = 40;
/** M10-04: a guard holds R for at most five samples. */
export const GUARD_SAMPLES = 5;
/** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D3 (safety margin inside GS-D1 120 cm / 29.97° and GS-D2 130 cm / 45°). */
export const GROUND_STRIKE_REACH = 118;
export const GROUND_STRIKE_AIM_DEGREES = 28;
export const RUNNING_GROUND_STRIKE_REACH = 128;
export const RUNNING_GROUND_STRIKE_AIM_DEGREES = 42;
/** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D5 (safety margin inside PS-D3 100 cm / 45°; long lifts are 16-18 updates). */
export const PICK_UP_REACH = 98;
export const PICK_UP_AIM_DEGREES = 42;
export const PICK_UP_HOLD_SAMPLES = 20;
/** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D7. Close standing threat range for 153 roll-away. */
export const MAT_ROLL_THREAT_DISTANCE = 150;

const NEUTRAL: PadSnapshot = EMPTY_PAD;
const CENTER = Object.freeze({ x: 0, y: 0 });
const DIRECTION_BITS: Readonly<Record<CardinalDirection, number>> = Object.freeze({
  none: 0, up: BUTTON.UP, down: BUTTON.DOWN, left: BUTTON.LEFT, right: BUTTON.RIGHT,
});
const PICK_DIRECTIONS = ["none", "left", "up", "down"] as const;
const VARIANTS: readonly LockupVariant[] = ["front", "back", "corner", "backCorner", "apron"];

function word(down: number, pressed: number, stick: { readonly x: number; readonly y: number } = CENTER): PadSnapshot {
  return Object.freeze({ down, pressed, stick: Object.freeze({ x: stick.x, y: stick.y }) });
}

export function directionBits(direction: CardinalDirection): number { return DIRECTION_BITS[direction]; }

/** Gesture constructor with the defaults filled in. */
export function gesture(kind: GestureSpec["kind"], button: number, options: Partial<Omit<GestureSpec, "kind" | "button">> = {}): GestureSpec {
  return Object.freeze({
    kind, button,
    direction: options.direction ?? 0,
    extra: options.extra ?? 0,
    stick: Object.freeze({ ...(options.stick ?? CENTER) }),
    samples: options.samples ?? (kind === "hold" ? HOLD_UPDATES : 1),
    lead: options.lead ?? 0,
  });
}

/**
 * M10-04 pad recipes. A tap emits `down = pressed = bit` once, then a release
 * that keeps the direction. A hold emits eight down samples with the edge on
 * the first only, then releases everything. A tilt (taunt/Special! pick) ends
 * centered. `lead` neutral samples flush `recent` before a pick.
 */
export function gestureSamples(spec: GestureSpec): PadSnapshot[] {
  const lead = Array.from({ length: spec.lead }, () => NEUTRAL);
  const held = spec.button | spec.direction | spec.extra;
  switch (spec.kind) {
    case "tap":
      return [...lead, word(held, spec.button), word(spec.direction | spec.extra, 0)];
    case "hold":
      return [...lead, ...Array.from({ length: spec.samples }, (_, i) => word(held, i === 0 ? spec.button : 0)), NEUTRAL];
    case "stick":
      return [...lead, word(spec.direction | spec.extra, 0, spec.stick), word(spec.extra, 0)];
    case "combo":
      return [...lead, word(held, spec.button, spec.stick), word(spec.extra, 0)];
    case "rTap":
      return [NEUTRAL, ...lead, word(BUTTON.R, BUTTON.R), NEUTRAL];
  }
}

// ---- Capability certificate ----------------------------------------------

/** Raw, host-resolved inputs; the builder normalizes them outside the policy. */
export interface CertificateInput {
  readonly key: string;
  /** Slots actually assigned in the moveset. */
  readonly capabilities: ReadonlySet<number>;
  /**
   * The live handlers' full review for one slot: catalog/clip validity,
   * placement, normal and reversal endings, giant/substitution paths and every
   * continuation. Unknown or unreviewed slots must return false.
   */
  readonly slotCertified: (slot: number) => boolean;
  readonly strikes?: readonly CertifiedStrike[];
  readonly runningStrike?: boolean;
  readonly runningGrapple?: Partial<CapabilityCertificate["runningGrapple"]>;
  readonly runningEvade?: Partial<CapabilityCertificate["runningEvade"]>;
  readonly grabs?: Partial<Record<LockupVariant, boolean>>;
  readonly lockupRelease?: Partial<Record<LockupVariant, boolean>>;
  /** Standard front lock-up C-Down Irish whip (11/12) verified. */
  readonly frontWhip?: boolean;
  /** Front-corner lock-up C-Down Irish whip (11991/11992 + 11993/11994) verified. */
  readonly cornerWhip?: boolean;
  /** True when a corner move slot requires a true corner anchor c0..c3 (elevated climbs). */
  readonly requiresCornerAnchor?: (slot: number) => boolean;
  readonly groundOpeners?: readonly CertifiedGroundOpener[];
  readonly groundStrike?: boolean;
  readonly pickUp?: boolean;
  readonly runHurdle?: boolean;
  readonly stepOver?: boolean;
  readonly matRoll?: boolean;
  readonly rollover?: boolean;
  readonly taunts?: Partial<CapabilityCertificate["taunts"]>;
  readonly transits?: Partial<CapabilityCertificate["transits"]>;
  readonly defense?: Partial<CapabilityCertificate["defense"]>;
  readonly mash: Partial<Omit<CapabilityCertificate["mash"], "submissionCrawlSupported">> & { readonly submissionCrawlSupported: boolean };
}

function variantHold(variant: LockupVariant, strong: boolean, special: boolean, apronActor: boolean): LockupHold {
  return {
    strong,
    back: variant === "back" || variant === "backCorner",
    turnbuckle: variant === "corner" || variant === "backCorner",
    defenderOnApron: variant === "apron" && !apronActor,
    attackerOnApron: variant === "apron" && apronActor,
    specialAtGrab: special,
    specialRequested: false,
  };
}

const RAW_SPECIAL: Readonly<Record<LockupVariant, readonly number[]>> = Object.freeze({
  front: [70], back: [81], corner: [128], backCorner: [138], apron: [147, 151],
});

/**
 * Build the frozen certificate. Lock-up picks are resolved through the same
 * pure table projection as the live chooser. Uncertified routes, an unassigned
 * apron Special! fallback and back-corner whip are never advertised. A grab is
 * offered only when each lock it can create has a certified pick for that
 * strength or a verified release.
 */
export function buildCapabilityCertificate(input: CertificateInput): CapabilityCertificate {
  const ok = (slot: number): boolean => input.capabilities.has(slot) && input.slotCertified(slot);
  const strikes = (input.strikes ?? [])
    .filter(strike => strike.branches.length > 0 && strike.branches.every(ok))
    .map(strike => Object.freeze({ ...strike, branches: Object.freeze([...strike.branches]) }));
  const picks: CertifiedLockupPick[] = [];
  for (const variant of VARIANTS) {
    const hasCornerAnchor = variant === "corner" || variant === "backCorner";
    const whipCertified = variant === "front" ? input.frontWhip : variant === "corner" && input.cornerWhip;
    for (const apronActor of variant === "apron" ? [false, true] : [false]) {
      for (const strong of [false, true]) {
        const hold = variantHold(variant, strong, false, apronActor);
        const seen = new Set<number>();
        for (const button of [BUTTON.A, BUTTON.B]) {
          for (const direction of PICK_DIRECTIONS) {
            const projection = projectLockupPick({
              hold, hasCornerAnchor, recent: button, down: DIRECTION_BITS[direction],
              tilted: false, defenderCompanion: false, actorCapabilities: input.capabilities,
            });
            if (projection.kind !== "move" || projection.owner !== "actor" || seen.has(projection.slot) || !ok(projection.slot)) continue;
            seen.add(projection.slot);
            const cornerAnchorOnly = (variant === "corner" || variant === "backCorner")
              && Boolean(input.requiresCornerAnchor?.(projection.slot));
            picks.push(Object.freeze({
              variant, strong, special: false, apronActor, button, direction,
              slot: projection.slot, option: null, ...(cornerAnchorOnly ? { cornerAnchorOnly: true } : {}),
            }));
          }
        }
        if (whipCertified && lockupOptionAvailable(hold, BUTTON.C_DOWN, { hasCornerAnchor })) {
          picks.push(Object.freeze({ variant, strong, special: false, apronActor, button: BUTTON.C_DOWN, direction: "none" as const,
            slot: null, option: Object.freeze([11, 12] as const), ...(hasCornerAnchor ? { cornerAnchorOnly: true } : {}) }));
        }
        if (!strong) continue;
        const special = projectLockupPick({
          hold: variantHold(variant, true, true, apronActor), hasCornerAnchor, recent: BUTTON.A, down: 0, tilted: true,
          defenderCompanion: false, actorCapabilities: input.capabilities,
        });
        if (special.kind === "move" && special.owner === "actor" && RAW_SPECIAL[variant].includes(special.slot) && ok(special.slot)) {
          const cornerAnchorOnly = (variant === "corner" || variant === "backCorner")
            && Boolean(input.requiresCornerAnchor?.(special.slot));
          picks.push(Object.freeze({
            variant, strong, special: true, apronActor, button: BUTTON.A, direction: "none" as const,
            slot: special.slot, option: null, ...(cornerAnchorOnly ? { cornerAnchorOnly: true } : {}),
          }));
        }
      }
    }
  }
  const release = Object.fromEntries(VARIANTS.map(variant =>
    [variant, Boolean(input.lockupRelease?.[variant])])) as Record<LockupVariant, boolean>;
  const grabs = Object.fromEntries(VARIANTS.map(variant => {
    const covered = [false, true].every(strong => release[variant]
      || picks.some(pick => pick.variant === variant && pick.strong === strong && !pick.special));
    return [variant, Boolean(input.grabs?.[variant]) && covered];
  })) as Record<LockupVariant, boolean>;
  const certifyRunning = (entry: CertifiedRunningGrapple | null | undefined, slot: 104 | 105) => {
    if (entry?.slot !== slot || !input.capabilities.has(slot)) return null;
    return Object.freeze({ ...entry, holdCm: Object.freeze([...entry.holdCm] as const) });
  };
  return Object.freeze({
    key: input.key,
    strikes: Object.freeze(strikes),
    runningStrike: Boolean(input.runningStrike),
    runningGrapple: Object.freeze({
      front: certifyRunning(input.runningGrapple?.front, 104),
      back: certifyRunning(input.runningGrapple?.back, 105),
    }),
    runningEvade: Object.freeze({ r: Boolean(input.runningEvade?.r), l: Boolean(input.runningEvade?.l) }),
    grabs: Object.freeze(grabs),
    lockupPicks: Object.freeze(picks),
    lockupRelease: Object.freeze(release),
    groundOpeners: Object.freeze((input.groundOpeners ?? []).filter(opener => ok(opener.slot)).map(opener => Object.freeze({ ...opener }))),
    groundStrike: Boolean(input.groundStrike),
    pickUp: Boolean(input.pickUp),
    runHurdle: Boolean(input.runHurdle),
    stepOver: Boolean(input.stepOver),
    matRoll: Boolean(input.matRoll),
    rollover: Boolean(input.rollover),
    taunts: Object.freeze({
      standing: Boolean(input.taunts?.standing),
      corner: Boolean(input.taunts?.corner),
      apron: Boolean(input.taunts?.apron),
      perch: Boolean(input.taunts?.perch),
    }),
    transits: Object.freeze({
      leaveRing: Boolean(input.transits?.leaveRing), enterRing: Boolean(input.transits?.enterRing), slideIn: Boolean(input.transits?.slideIn),
    }),
    defense: Object.freeze({
      guard: Boolean(input.defense?.guard), grappleBlock: Boolean(input.defense?.grappleBlock),
      lockupRoll: Boolean(input.defense?.lockupRoll), groundRoll: Boolean(input.defense?.groundRoll),
      dazedRoll: Boolean(input.defense?.dazedRoll),
    }),
    mash: Object.freeze({
      stun: Boolean(input.mash.stun), pin: Boolean(input.mash.pin), pinHold: Boolean(input.mash.pinHold),
      submissionNoCrawl: Boolean(input.mash.submissionNoCrawl), submissionCrawlSupported: input.mash.submissionCrawlSupported,
    }),
  });
}

/** A certificate with nothing certified (unsupported roster or arena). */
export function emptyCertificate(key = "none"): CapabilityCertificate {
  return buildCapabilityCertificate({ key, capabilities: new Set(), slotCertified: () => false, mash: { submissionCrawlSupported: false } });
}

// ---- Geometry helpers ----------------------------------------------------

function signedAngle(degrees: number): number { return ((degrees + 180) % 360 + 360) % 360 - 180; }
function bearingOf(dx: number, dz: number): number { return Math.atan2(dx, dz) * 180 / Math.PI; }

/** M10-03 `spacing`, derived from copied poses only. */
export function spacingOf(self: MemberFacts, focus: MemberFacts): SpacingView {
  const dx = focus.pelvis.x - self.pelvis.x, dz = focus.pelvis.z - self.pelvis.z;
  const bearing = bearingOf(dx, dz);
  const fromFocus = signedAngle(bearingOf(-dx, -dz) - focus.yaw);
  const abs = Math.abs(fromFocus);
  return Object.freeze({
    distance: Math.hypot(dx, dz),
    bearing,
    facingError: signedAngle(bearing - self.yaw),
    relativeHeading: signedAngle(focus.yaw - self.yaw),
    facingSide: abs <= 45 ? "front" : abs >= 135 ? "back" : fromFocus > 0 ? "right" : "left",
    sameSurface: self.surface === focus.surface,
    sameRopeSector: self.baseSide === focus.baseSide,
  });
}

/** Mat's head/feet rule for a lying target (closest of head or feet, ties by the target's forward side). */
export function resolveAtHead(self: MemberFacts, target: MemberFacts): boolean {
  const pelvis = self.pelvis, head = target.head, feet = target.feet;
  if (head && feet) {
    const dHead = Math.hypot(pelvis.x - head.x, pelvis.z - head.z), dFeet = Math.hypot(pelvis.x - feet.x, pelvis.z - feet.z);
    if (Math.abs(dHead - dFeet) > 1e-6) return dHead < dFeet;
  }
  const forward = { x: Math.sin(target.yaw * Math.PI / 180), z: Math.cos(target.yaw * Math.PI / 180) };
  return (pelvis.x - target.pelvis.x) * forward.x + (pelvis.z - target.pelvis.z) * forward.z >= 0;
}

/** M10-04: a cardinal D-pad step on the largest error component, x winning ties. */
export function cardinalToward(from: Point3 | { readonly x: number; readonly z: number }, to: { readonly x: number; readonly z: number }): CardinalDirection {
  const dx = to.x - from.x, dz = to.z - from.z;
  if (Math.abs(dx) < 1e-9 && Math.abs(dz) < 1e-9) return "none";
  if (Math.abs(dx) >= Math.abs(dz)) return dx > 0 ? "right" : "left";
  return dz > 0 ? "up" : "down";
}

function cardinalOfVector(x: number, z: number): CardinalDirection {
  return cardinalToward({ x: 0, z: 0 }, { x, z });
}

// ---- Legal actions -------------------------------------------------------

function action(id: string, cls: CpuAction["cls"], spec: GestureSpec, branches: readonly number[], certificate: string,
  progress: readonly number[], strength: CpuAction["strength"] = null): CpuAction {
  return Object.freeze({ id, cls, strength, gesture: spec, branches: Object.freeze([...branches]), certificate,
    progress: Object.freeze([...progress]) });
}

const STRIKE_PROGRESS = [1, 34, 35, 36, 37];
const GRAB_PROGRESS = [1, 80, 81];
const STUN_LEAVES = [49, 50, 51, 52];
const CORNER_DIAGONALS: readonly number[] = Object.freeze([
  BUTTON.RIGHT | BUTTON.UP,
  BUTTON.RIGHT | BUTTON.DOWN,
  BUTTON.LEFT | BUTTON.DOWN,
  BUTTON.LEFT | BUTTON.UP,
]);

/** Ring corner diagonal D-pad bits matching `Locomotion.diagonalCorner`. */
export function cornerDiagonalBits(corner: number): number {
  return CORNER_DIAGONALS[((corner % 4) + 4) % 4];
}

function lockupVariantOf(variant: NonNullable<PerceptionFacts["engagement"]>["variant"]): LockupVariant {
  if (variant.apron) return "apron";
  if (variant.corner) return variant.back ? "backCorner" : "corner";
  return variant.back ? "back" : "front";
}

function isUnsupportedTarget(focus: MemberFacts): boolean {
  return !focus.attackable
    || focus.visible.phase === "paired"
    || focus.visible.phase === "transit"
    || focus.visible.phase === "climb"
    || focus.visible.phase === "perch"
    || focus.visible.phase === "other";
}

export function isCpuRunningGrappleTargetState(leaf: number): boolean {
  return isGrabTargetState(leaf) && leaf !== STATE.RUNNING && leaf !== STATE.REBOUND && leaf !== STATE.GRAPPLE_ATTEMPT &&
    leaf !== STATE.GRAPPLE_BLOCK && leaf !== STATE.CORNER_STUCK;
}

/** Matches the engine's surface and facing gates using the committed poses. */
export function cpuRunningGrappleSlot(self: MemberView, focus: MemberView, spacing: SpacingView): 104 | 105 | null {
  if (!spacing.sameSurface || (self.surface !== "ring" && self.surface !== "floor") ||
      (self.surface === "floor" && (self.position.y !== 0 || focus.position.y !== 0)) ||
      !focus.attackable || focus.posture.lying || focus.runningGrappleTarget === false || !isCpuRunningGrappleTargetState(focus.leaf)) return null;
  return runningGrappleSlotFor(self.pelvis, focus.pelvis, focus.yaw);
}

function apronGrabCovered(certificate: CapabilityCertificate, apronActor: boolean, strong: boolean): boolean {
  return certificate.grabs.apron && (certificate.lockupRelease.apron
    || certificate.lockupPicks.some(pick => pick.variant === "apron" && pick.apronActor === apronActor && pick.strong === strong && !pick.special));
}

export interface ActionContext {
  readonly perchTauntDone?: boolean;
}

/**
 * M10-04: the legal, certified gestures for this turn in a stable order.
 * Empty for unsupported contexts (the policy then repositions, defends or
 * waits). Nothing here reads a hidden flag, pad word or timer.
 */
export function legalActions(facts: PerceptionFacts, certificate: CapabilityCertificate, context: ActionContext = {}): CpuAction[] {
  const { self, focus, engagement, affordances } = facts;
  const actions: CpuAction[] = [];
  if (!self.available) return actions;
  const leaf = self.leaf;

  if (engagement) {
    const role = engagement.actorIndex === self.index ? "actor" : "receiver";
    // VPG design: TEST-OF-STRENGTH-SPEC TS-D5. Mash A for Footwork; no entry action is certified.
    if (engagement.kind === "testOfStrength" && engagement.phase === "hold") {
      actions.push(action("mash:testOfStrength", "mash", gesture("tap", BUTTON.A), [leaf], "mash:testOfStrength", [leaf]));
    } else if (role === "actor" && leaf === 81 && engagement.phase === "picking") {
      const variant = lockupVariantOf(engagement.variant);
      const strong = engagement.variant.strong;
      const apronActor = variant === "apron" && self.surface === "apron";
      const hasCornerAnchor = engagement.corner !== null && engagement.corner !== undefined;
      const hold = variantHold(variant, strong, Boolean(engagement.specialAtGrab), apronActor);
      // FL-D6: A CPU that takes ownership after a floor reversal can release the hold.
      for (const pick of self.surface === "floor" ? [] : certificate.lockupPicks) {
        if (pick.variant !== variant || pick.strong !== strong || pick.apronActor !== apronActor) continue;
        if (pick.cornerAnchorOnly && !hasCornerAnchor) continue;
        if (pick.option && !lockupOptionAvailable(hold, pick.button, { hasCornerAnchor })) continue;
        if (pick.special) {
          if (!engagement.specialAtGrab) continue;
          actions.push(action(`special:${variant}:${pick.slot}`, "special",
            gesture("combo", pick.button, { stick: { x: 0, y: STICK_LIMIT }, lead: 1 }), [pick.slot!], `lockup:${variant}:special`, [81]));
        } else {
          const id = pick.option ? `pick:${variant}:whip` : `pick:${variant}:${pick.slot}`;
          actions.push(action(id, "pick", gesture("tap", pick.button, { direction: DIRECTION_BITS[pick.direction], lead: 1 }),
            pick.option ?? [pick.slot!], `lockup:${variant}:${strong ? "strong" : "weak"}`, [81]));
        }
      }
      if (certificate.lockupRelease[variant]) {
        actions.push(action(`release:${variant}`, "release", gesture("rTap", BUTTON.R), [48], `lockup:${variant}:release`, [81]));
      }
    } else if (role === "receiver" && leaf === 82
      && (engagement.phase === "positioning" || engagement.phase === "picking")
      && certificate.defense.lockupRoll) {
      actions.push(action("counter:lockup", "counter", gesture("tap", BUTTON.L), [82], "defense:lockupRoll", [82]));
    } else if (role === "receiver" && leaf === 71 && engagement.phase === "setup" && certificate.defense.groundRoll) {
      actions.push(action("counter:ground", "counter", gesture("tap", BUTTON.L), [71], "defense:groundRoll", [71]));
    } else if (role === "receiver" && engagement.phase === "hold") {
      const mash = (cert: boolean, id: string) => {
        if (cert) actions.push(action(`mash:${id}`, "mash", gesture("tap", BUTTON.B), [leaf], `mash:${id}`, [leaf]));
      };
      if (leaf === 69) mash(certificate.mash.pin, "pin");
      else if (leaf === 75) mash(certificate.mash.pinHold, "pinHold");
      // CPU-D6: crawl-capable presses call the crawl adapter; without one the CPU stays neutral.
      else if (leaf === 73) mash(engagement.noCrawl ? certificate.mash.submissionNoCrawl : certificate.mash.submissionCrawlSupported,
        engagement.noCrawl ? "submissionNoCrawl" : "submissionCrawl");
    }
    return actions;
  }

  if (leaf === 10) {
    if (self.visible.phase === "perch") {
      if (certificate.taunts.perch && !context.perchTauntDone) {
        actions.push(action("taunt:perch", "taunt",
          gesture("stick", 0, { extra: BUTTON.C_DOWN, stick: { x: 0, y: STICK_LIMIT } }), [233], "taunt:perch", [10]));
      } else {
        actions.push(action("release:perch", "release",
          gesture("tap", BUTTON.R, { extra: BUTTON.C_DOWN }), [48], "taunt:perch:descend", [10, 48, 1]));
      }
    }
    return actions;
  }

  if (STUN_LEAVES.includes(leaf)) {
    if (certificate.mash.stun) actions.push(action("mash:stun", "mash", gesture("tap", BUTTON.B), [leaf], "mash:stun", STUN_LEAVES));
    if ((leaf === 50 || leaf === 51) && certificate.defense.dazedRoll) {
      actions.push(action("counter:dazed", "counter", gesture("tap", BUTTON.L), [leaf], "defense:dazedRoll", [leaf]));
    }
    // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D7. Roll away laterally from a close standing opponent at 49 expiry.
    if (leaf === 49 && certificate.matRoll && (self.surface === "ring" || self.surface === "floor")
        && focus && focus.available && focus.surface === self.surface && !focus.posture.lying) {
      const sp = spacingOf(self, focus);
      if (sp.distance <= MAT_ROLL_THREAT_DISTANCE) {
        const rad = self.yaw * Math.PI / 180;
        const latX = Math.cos(rad), latZ = -Math.sin(rad);
        const dot = (focus.pelvis.x - self.pelvis.x) * latX + (focus.pelvis.z - self.pelvis.z) * latZ;
        const side = dot >= 0 ? -1 : 1;
        const dir = cardinalOfVector(side * latX, side * latZ);
        if (dir !== "none") {
          actions.push(action(`matRoll:${dir}`, "matRoll",
            gesture("tap", 0, { direction: DIRECTION_BITS[dir] }), [153], "matRoll", [49, 153]));
        }
      }
    }
    return actions;
  }

  const spacing = focus && focus.available ? spacingOf(self, focus) : null;

  if (leaf === 3 && self.visible.running === "voluntary") {
    if (focus && spacing && Math.abs(spacing.facingError) <= 1) {
      const slot = cpuRunningGrappleSlot(self, focus, spacing);
      const running = slot === 104 ? certificate.runningGrapple.front : slot === 105 ? certificate.runningGrapple.back : null;
      if (running && spacing.distance >= running.holdCm[0] && spacing.distance <= running.holdCm[1]) {
        actions.push(action("runningGrapple:A", "runningGrapple", gesture("hold", BUTTON.A, { samples: 2 }),
          [running.slot], "runningGrapple", [3, 80, 85]));
      }
    }
    if (focus && spacing && spacing.sameSurface && !isUnsupportedTarget(focus)) {
      if (certificate.runningStrike && !focus.posture.lying
          && spacing.distance <= STRIKE_REACH && Math.abs(spacing.facingError) <= STRIKE_AIM_DEGREES) {
        actions.push(action("runningStrike:B", "runningStrike", gesture("tap", BUTTON.B), [192], "running:B", [3, 7]));
      }
      // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D3 / GS-D12. Certified running ground strike (98).
      if (certificate.groundStrike && focus.leaf === 49 && focus.posture.lying
          && (self.surface === "ring" || self.surface === "floor")
          && spacing.distance < RUNNING_GROUND_STRIKE_REACH
          && Math.abs(spacing.facingError) <= RUNNING_GROUND_STRIKE_AIM_DEGREES) {
        actions.push(action("runningGroundStrike:B", "runningGroundStrike", gesture("tap", BUTTON.B),
          [211, 212, 215, 216], "groundStrike:running", [3, 98]));
      }
    }
    if (certificate.runningEvade.r) actions.push(action("evade:R", "evade", gesture("tap", BUTTON.R), [6], "running:R", [3, 6]));
    if (certificate.runningEvade.l) actions.push(action("evade:L", "evade", gesture("tap", BUTTON.L), [3], "running:L", [3]));
    actions.push(action("run:stop", "run", gesture("tap", BUTTON.C_DOWN), [1], "locomotion:stop", [3, 1]));
    return actions;
  }

  if (leaf !== 1) return actions;

  if (self.surface === "apron") {
    if (focus && spacing && focus.surface === "ring" && !isUnsupportedTarget(focus) && !focus.posture.lying
        && !affordances?.committed && spacing.sameRopeSector
        && spacing.distance <= GRAB_REACH && Math.abs(spacing.facingError) <= GRAB_AIM_DEGREES) {
      if (apronGrabCovered(certificate, true, false)) {
        actions.push(action("grab:apron:weak", "grapple", gesture("tap", BUTTON.A), [80], "grab:apron", GRAB_PROGRESS, "weak"));
      }
      if (apronGrabCovered(certificate, true, true)) {
        actions.push(action("grab:apron:strong", "grapple", gesture("hold", BUTTON.A), [80], "grab:apron", GRAB_PROGRESS, "strong"));
      }
    }
    if (certificate.taunts.apron && !affordances?.committed) {
      actions.push(action("taunt:apron", "taunt", gesture("stick", 0, { stick: { x: 0, y: STICK_LIMIT } }), [234], "taunt:apron", [1, 27]));
    }
    const apron = affordances?.apron;
    if (apron && !apron.nearStep && !affordances!.committed) {
      const outward = { x: Math.sin(apron.side * Math.PI / 2), z: Math.cos(apron.side * Math.PI / 2) };
      if (certificate.transits.enterRing) {
        actions.push(action("transit:apron:111", "transit", gesture("tap", BUTTON.C_UP, { direction: DIRECTION_BITS[cardinalOfVector(-outward.x, -outward.z)] }),
          [111], "transit:enterRing", [1, 111]));
      }
      if (certificate.transits.leaveRing) {
        actions.push(action("transit:apron:110", "transit", gesture("tap", BUTTON.C_UP, { direction: DIRECTION_BITS[cardinalOfVector(outward.x, outward.z)] }),
          [110], "transit:leaveRing", [1, 110]));
      }
    }
    return actions;
  }

  if (focus && spacing && focus.available) {
    const targetBlocked = isUnsupportedTarget(focus);
    if (spacing.sameSurface && focus.leaf === 49 && focus.posture.lying && !targetBlocked) {
      const ringOrFloor = self.surface === "ring" || self.surface === "floor";
      if (spacing.distance < GROUND_GRAPPLE_RANGE) {
        const atHead = resolveAtHead(self, focus);
        const opener = certificate.groundOpeners.find(entry => entry.atHead === atHead
          && entry.faceDown === focus.posture.faceDown && entry.sitting === focus.posture.sitting);
        const otherEndCertified = certificate.groundOpeners.some(entry => entry.atHead === !atHead
          && entry.faceDown === focus.posture.faceDown && entry.sitting === focus.posture.sitting);
        // Same-tick faceFocus rotates self.pelvis slightly before Mat.resolveAtHead runs; when only
        // one end is certified for this posture, require a clear head/feet margin so it cannot flip.
        const clearEndMargin = otherEndCertified || !focus.head || !focus.feet || Math.abs(
          Math.hypot(self.pelvis.x - focus.head.x, self.pelvis.z - focus.head.z)
          - Math.hypot(self.pelvis.x - focus.feet.x, self.pelvis.z - focus.feet.z),
        ) > 12;
        if (opener && clearEndMargin) {
          actions.push(action(`ground:${opener.slot}`, "ground", gesture("tap", BUTTON.A), [opener.slot], "ground:opener", [1, 70]));
        }
        if (certificate.rollover && !focus.posture.sitting) {
          actions.push(action("rollover", "rollover", gesture("tap", BUTTON.C_LEFT), [54], "ground:rollover", [1, 54]));
        }
      }
      // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D3 / GS-D12. Certified standing ground strike (97).
      if (certificate.groundStrike && ringOrFloor
          && spacing.distance < GROUND_STRIKE_REACH && Math.abs(spacing.facingError) <= GROUND_STRIKE_AIM_DEGREES) {
        actions.push(action("groundStrike:B", "groundStrike", gesture("tap", BUTTON.B),
          [209, 210, 213, 214], "groundStrike:standing", [1, 97]));
      }
      // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D5 / PS-D14. Certified pick-up (56/57).
      if (certificate.pickUp && ringOrFloor
          && spacing.distance > 0 && spacing.distance < PICK_UP_REACH
          && Math.abs(spacing.facingError) <= PICK_UP_AIM_DEGREES) {
        if (focus.posture.sitting) {
          actions.push(action("pickUp:full", "pickUp", gesture("tap", BUTTON.R), [56], "pickUp:short", [1, 56], "strong"));
        } else {
          actions.push(action("pickUp:full", "pickUp", gesture("hold", BUTTON.R, { samples: PICK_UP_HOLD_SAMPLES }),
            [56], "pickUp:full", [1, 56], "strong"));
          actions.push(action("pickUp:half", "pickUp", gesture("tap", BUTTON.R), [56], "pickUp:half", [1, 56], "weak"));
        }
      }
      // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D6. Optional standing step-over (158) when enabled.
      if (certificate.stepOver && ringOrFloor && !focus.posture.sitting
          && spacing.distance >= 62 && spacing.distance < 98
          && Math.abs(spacing.facingError) <= 18
          && Math.abs(Math.abs(spacing.relativeHeading) - 90) <= 25) {
        actions.push(action("stepOver:158", "stepOver", gesture("tap", BUTTON.C_DOWN), [158], "stepOver:standing", [1, 158]));
      }
    } else if (!focus.posture.lying && !targetBlocked) {
      if (spacing.distance <= GRAB_REACH && Math.abs(spacing.facingError) <= GRAB_AIM_DEGREES) {
        if (self.surface === "ring" && focus.surface === "ring") {
          // frontLockup.ts enters front corner lock-up (11913/11914) for both ROPE_LEAN (23)
          // and front CORNER_STUCK (24); STAGGERING (53) can also land in 23/24 during state 80.
          const variant: LockupVariant = focus.leaf === 23 ? "corner"
            : focus.leaf === 24 ? (spacing.facingSide === "back" ? "backCorner" : "corner")
              : spacing.facingSide === "back" ? "back" : "front";
          if (certificate.grabs[variant] && (focus.leaf !== 53 || certificate.grabs.corner)) {
            actions.push(action(`grab:${variant}:weak`, "grapple", gesture("tap", BUTTON.A), [80], `grab:${variant}`, GRAB_PROGRESS, "weak"));
            actions.push(action(`grab:${variant}:strong`, "grapple", gesture("hold", BUTTON.A), [80], `grab:${variant}`, GRAB_PROGRESS, "strong"));
          }
        } else if (self.surface === "ring" && focus.surface === "apron" && spacing.sameRopeSector) {
          if (apronGrabCovered(certificate, false, false)) {
            actions.push(action("grab:apron:weak", "grapple", gesture("tap", BUTTON.A), [80], "grab:apron", GRAB_PROGRESS, "weak"));
          }
          if (apronGrabCovered(certificate, false, true)) {
            actions.push(action("grab:apron:strong", "grapple", gesture("hold", BUTTON.A), [80], "grab:apron", GRAB_PROGRESS, "strong"));
          }
        }
      }
      if (spacing.sameSurface && spacing.distance <= STRIKE_REACH && Math.abs(spacing.facingError) <= STRIKE_AIM_DEGREES) {
        for (const strike of certificate.strikes) {
          const spec = strike.strength === "weak"
            ? gesture("tap", BUTTON.B, { direction: DIRECTION_BITS[strike.direction] })
            : gesture("hold", BUTTON.B, { direction: DIRECTION_BITS[strike.direction] });
          actions.push(action(`strike:${strike.strength}:${strike.direction}`, "strike", spec, strike.branches, `strike:${strike.strength}`,
            STRIKE_PROGRESS, strike.strength));
        }
      }
    }
    if (spacing.sameSurface && (self.surface === "ring" || self.surface === "floor") && !targetBlocked) {
      const lateral = Math.abs(spacing.distance * Math.sin(spacing.facingError * Math.PI / 180));
      const direction = cardinalToward(self.pelvis, focus.pelvis);
      const along = direction === "left" || direction === "right"
        ? Math.abs(focus.pelvis.z - self.pelvis.z) : Math.abs(focus.pelvis.x - self.pelvis.x);
      if (spacing.distance >= RUN_MIN && spacing.distance <= RUN_MAX && Math.abs(spacing.facingError) <= RUN_AIM_DEGREES
          && lateral <= RUN_CORRIDOR && along <= RUN_CORRIDOR) {
        actions.push(action(`run:${direction}`, "run", gesture("tap", BUTTON.C_DOWN, { direction: DIRECTION_BITS[direction] }),
          [3], "locomotion:run", [1, 3]));
      }
    }
  }

  if (affordances?.corner !== null && affordances?.corner !== undefined && self.surface === "ring") {
    if (certificate.taunts.corner) {
      actions.push(action("taunt:corner", "taunt", gesture("stick", 0, { stick: { x: 0, y: STICK_LIMIT } }), [232], "taunt:corner", [1, 28]));
    }
    if (certificate.taunts.perch && !affordances.committed) {
      actions.push(action(`taunt:perchClimb:${affordances.corner}`, "taunt",
        gesture("tap", BUTTON.C_DOWN, { direction: cornerDiagonalBits(affordances.corner), extra: BUTTON.C_DOWN }),
        [233], "taunt:perch", [1, 10]));
    }
  } else if (certificate.taunts.standing) {
    actions.push(action("taunt:standing", "taunt", gesture("stick", 0, { stick: { x: 0, y: STICK_LIMIT } }), [227], "taunt:standing", [1, 27]));
  }

  for (const contact of affordances?.committed ? [] : affordances?.contacts ?? []) {
    const into = DIRECTION_BITS[cardinalOfVector(-contact.normal.x, -contact.normal.z)];
    if (contact.transit === 110 && certificate.transits.leaveRing) {
      actions.push(action(`transit:${contact.id}:110:tap`, "transit", gesture("tap", BUTTON.C_UP, { direction: into }), [110], "transit:leaveRing", [1, 110]));
      actions.push(action(`transit:${contact.id}:110:hold`, "transit", gesture("hold", BUTTON.C_UP, { direction: into }), [110], "transit:leaveRing", [1, 110]));
    } else if (contact.transit === 111 && certificate.transits.enterRing) {
      actions.push(action(`transit:${contact.id}:111:tap`, "transit", gesture("tap", BUTTON.C_UP, { direction: into }), [111], "transit:enterRing", [1, 111]));
      actions.push(action(`transit:${contact.id}:111:hold`, "transit", gesture("hold", BUTTON.C_UP, { direction: into }), [111], "transit:enterRing", [1, 111]));
    }
  }

  if (certificate.defense.guard) {
    actions.push(action("guard", "guard", gesture("hold", BUTTON.R, { samples: GUARD_SAMPLES }), [76], "defense:guard", [1, 76, 77]));
  }
  if (certificate.defense.grappleBlock) {
    actions.push(action("grappleBlock", "grappleBlock", gesture("tap", BUTTON.L), [107], "defense:grappleBlock", [1, 107]));
  }
  return actions;
}
