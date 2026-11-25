/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/frontLockup.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Engagement } from "./Engagement";
import { angleDifference, bearing, distance, heading } from "./geometry";
import type { Vec2 } from "./geometry";
import type { ContactHold, GrabContact, HoldBits, LockupRelease, LockupSetup } from "./grapples";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import type { Wrestler } from "./Wrestler";

/** One in-ring hold kind's loop, release and placement. Distances are game units. */
export interface LockupKindConfig {
  readonly lockup: { readonly actor: number; readonly receiver: number };
  readonly release: { readonly actor: number; readonly receiver: number };
  /** Receiver root relative to the actor root: straight ahead by `distance`, turned by `yaw`. */
  readonly placement: { readonly distance: number; readonly yaw: number };
}

/** Numeric resources and approved stand-in values, supplied by src/data. The front kind sits at the top level. */
export interface FrontLockupConfig extends LockupKindConfig {
  /** The in-ring back hold (grabber behind the target); absent means back holds keep their named gaps. */
  readonly back?: LockupKindConfig;
  /** Candidate pelvis band, measured from the grabber's pelvis along and across his facing. */
  readonly contact: { readonly minAhead: number; readonly maxAhead: number; readonly maxLateral: number };
  readonly corners: readonly Vec2[];
  /** MOVEMENT §2.4's "standing in a corner" radius. */
  readonly cornerRadius: number;
}

/** Blueprint §5.3: positioning lasts six updates; progress runs 1..6. */
const POSITIONING_UPDATES = 6;

/** True when the hold is the in-ring front lock-up. */
export function isPlainFrontHold(hold: Readonly<ContactHold>): boolean {
  return !hold.back && !hold.turnbuckle && !hold.defenderOnApron && !hold.attackerOnApron;
}

/** True when the hold is the in-ring back hold: the grabber behind the target, away from corners and the apron. */
export function isPlainBackHold(hold: Readonly<ContactHold>): boolean {
  return hold.back && !hold.turnbuckle && !hold.defenderOnApron && !hold.attackerOnApron;
}

/**
 * Approved selectors for the in-ring front lock-up (2026-11-23, grapple source packet) and back hold
 * (2026-11-24, back-grapple source packet). Turnbuckle and apron holds return null so `Grapples` keeps
 * reporting their named gaps.
 */
export class FrontLockup {
  constructor(private readonly config: FrontLockupConfig) {
    const { contact, placement, back } = config;
    if (![contact.minAhead, contact.maxAhead, contact.maxLateral, placement.distance, placement.yaw, config.cornerRadius].every(Number.isFinite)
      || contact.minAhead < 0 || contact.maxAhead < contact.minAhead || contact.maxLateral < 0
      || (back && ![back.placement.distance, back.placement.yaw].every(Number.isFinite))) {
      throw new RangeError("Invalid lock-up configuration");
    }
  }

  /**
   * UNVERIFIED: HFSM-BLUEPRINT §5.2: user-approved mesh-calibrated band in place of the untraced
   * `radius × 0.8 + reach / 2` search. Candidates are ordered by player index, as strikes are.
   */
  contacts(grabber: Wrestler, match: Match): readonly GrabContact[] {
    const g = grabber.body;
    if (!g) throw new Error("Grab contacts require a body");
    const origin = g.pelvis, facing = heading(g.yaw);
    const { minAhead, maxAhead, maxLateral } = this.config.contact;
    const found: GrabContact[] = [];
    for (const target of [...match.wrestlers].sort((a, b) => a.index - b.index)) {
      const t = target.body;
      // A standing grab never takes a lying body; that is the ground grapple (Blueprint §6.4).
      if (target === grabber || !t?.available || target.posture.lying || !(t.loc.bits & g.loc.bits)) continue;
      const pelvis = t.pelvis, dx = pelvis.x - origin.x, dz = pelvis.z - origin.z;
      const ahead = dx * facing.x + dz * facing.z, lateral = Math.abs(dx * facing.z - dz * facing.x);
      if (ahead < minAhead || ahead > maxAhead || lateral > maxLateral) continue;
      found.push({ target, hold: this.contactHold(grabber, target) });
    }
    return Object.freeze(found);
  }

  /** Lock-up playbacks and the approved six-update positioning, captured at the moment the pair forms. */
  setup(actor: Wrestler, receiver: Wrestler, hold: Readonly<HoldBits>): LockupSetup | null {
    const kind = this.kind(hold);
    if (!kind) return null;
    const a = actor.body, r = receiver.body;
    if (!a || !r) throw new Error("Lock-up positioning requires two bodies");
    const actorYaw = a.yaw, receiverYaw = r.yaw, start = { x: r.position.x, z: r.position.z };
    const offset = { x: start.x - a.position.x, z: start.z - a.position.z };
    // UNVERIFIED: HFSM-BLUEPRINT §5.3: approved VPG positioning. The grabber turns to face the receiver,
    // who slides along the line between them into the placement and turns by its yaw: to face back (front
    // hold, 180°) or the same way as the grabber (back hold, 0°).
    const face = distance(offset, { x: 0, z: 0 }) > 0 ? bearing(offset) : actorYaw;
    const toward = heading(face), { distance: gap, yaw } = kind.placement;
    const end = { x: a.position.x + toward.x * gap, z: a.position.z + toward.z * gap };
    const actorTurn = angleDifference(face, actorYaw), receiverTurn = angleDifference(face + yaw, receiverYaw);
    const { lockup } = kind;
    return Object.freeze({
      actor: { file: lockup.actor, loop: true, rootMotion: false },
      receiver: { file: lockup.receiver, loop: true, rootMotion: false },
      position: (member: Wrestler, _pair: Engagement, progress: number) => {
        if (!Number.isInteger(progress) || progress < 1 || progress > POSITIONING_UPDATES) throw new RangeError("Lock-up positioning progress is 1..6");
        const share = progress / POSITIONING_UPDATES;
        if (member === actor) { a.yaw = actorYaw + actorTurn * share; return; }
        if (member !== receiver) throw new Error("Lock-up positioning belongs to another pair");
        r.position.x = start.x + (end.x - start.x) * share;
        r.position.z = start.z + (end.z - start.z) * share;
        r.yaw = receiverYaw + receiverTurn * share;
      },
    });
  }

  /** UNVERIFIED: HFSM-BLUEPRINT §5.3: approved front or back release, started from the current loop phase. */
  release(pair: Engagement): LockupRelease | null {
    const kind = this.kind(pair.hold);
    if (!kind) return null;
    const { release } = kind;
    return Object.freeze({
      actor: { file: release.actor, loop: false, rootMotion: true },
      receiver: { file: release.receiver, loop: false, rootMotion: true },
    });
  }

  private kind(hold: Readonly<ContactHold>): LockupKindConfig | null {
    if (isPlainFrontHold(hold)) return this.config;
    return isPlainBackHold(hold) ? this.config.back ?? null : null;
  }

  private contactHold(grabber: Wrestler, target: Wrestler): ContactHold {
    const g = grabber.body!, t = target.body!;
    const toGrabber = { x: g.pelvis.x - t.pelvis.x, z: g.pelvis.z - t.pelvis.z };
    // UNVERIFIED: HFSM-BLUEPRINT §5.2: "grabber is behind the target" read as outside the target's front half-plane.
    const back = Math.abs(angleDifference(bearing(toGrabber), t.yaw)) > 90;
    // UNVERIFIED: HFSM-BLUEPRINT §6.3: a target standing in a corner marks the turnbuckle family, which this
    // slice reports as a missing setup instead of playing a front lock-up there.
    const turnbuckle = Boolean(t.loc.bits & LOCATION.RING)
      && this.config.corners.some(corner => distance(t.pelvis, corner) <= this.config.cornerRadius);
    return {
      back, turnbuckle,
      defenderOnApron: Boolean(t.loc.bits & LOCATION.APRON),
      attackerOnApron: Boolean(g.loc.bits & LOCATION.APRON),
    };
  }
}
