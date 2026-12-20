/**
 * CPU perception. Teaching focus: copy and freeze only public, committed engine
 * facts once per CPU turn, and track visible action ages without touching any
 * hidden timer, buffered pad word, RNG or reversal flag.
 * File: src/game/combat/cpu/perception.ts
 *
 * CPU-SPEC M10-01/M10-03 (CPU-D3). Only `PerceptionAdapter` touches live engine
 * objects; `PerceptionObserver` and the policy operate solely on frozen values.
 */
import type { Engagement } from "../Engagement";
import { isGrabTarget } from "../frontLockup";
import { LOCATION } from "../location";
import type { LocomotionAffordances } from "../locomotion";
import type { LockupPhaseSnapshot } from "../grapples";
import type { GroundSnapshot, PinSnapshot, SubmissionSnapshot } from "../mat";
import type { Match } from "../Match";
import { inTransition } from "../transitions";
import { STATE } from "../types";
import type { Wrestler } from "../Wrestler";
import { isCpuRunningGrappleTargetState, legalActions, spacingOf } from "./actions";
import type {
  AffordanceFacts, CapabilityCertificate, CpuPerception, DirectorTimingView, EngagementFacts, EngagementPhase,
  EngagementView, MemberFacts, MemberView, PerceptionFacts, Point3, SpiritModeView, SurfaceView, VisibleActionView,
  VisibleFacts, VisiblePhase,
} from "./types";

/** Public, read-only runtime queries injected by the host or test harness. */
export interface RuntimePerceptionPorts {
  readonly condition: (w: Wrestler) => {
    readonly health: number;
    readonly maxHealth: number;
    readonly bleeding: boolean;
    readonly ko: boolean;
    readonly spirit: number;
    readonly spiritMode: SpiritModeView;
  };
  readonly affordances?: (w: Wrestler) => LocomotionAffordances | null;
  readonly lockupPhase?: (pair: Engagement) => LockupPhaseSnapshot | null;
  readonly pinSnapshot?: (w: Wrestler) => Pick<PinSnapshot, "phase" | "pinHold"> | null;
  readonly submissionSnapshot?: (w: Wrestler) => Pick<SubmissionSnapshot, "phase"> | null;
  readonly submissionNoCrawl?: (pair: Engagement) => boolean | null;
  readonly groundSnapshot?: (w: Wrestler) => GroundSnapshot | null;
  readonly pickUpPhase?: (w: Wrestler) => "lift" | "pull" | "half" | "standUp" | "counter" | null;
  readonly directorTiming?: () => DirectorTimingView | null;
  /** True while a standing 34/80 tap-or-hold decision is still unresolved. */
  readonly selectionPending?: (w: Wrestler) => boolean;
}

const ZERO_POINT: Point3 = Object.freeze({ x: 0, y: 0, z: 0 });
const STANCE_PENDING_LEAVES = new Set<number>([STATE.WEAK_STRIKE, STATE.STRONG_STRIKE, STATE.STRIKE_AT_RUNNER, STATE.GRAPPLE_ATTEMPT]);
const PAIRED_LEAVES = new Set<number>([
  STATE.ROLLOVER_ACTOR, STATE.ROLLOVER_RECEIVER, STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER,
  STATE.PIN_ACTOR, STATE.PIN_RECEIVER,
  STATE.GROUND_GRAPPLE_ACTOR, STATE.GROUND_GRAPPLE_RECEIVER, STATE.SUBMISSION_ACTOR, STATE.SUBMISSION_RECEIVER,
  STATE.PIN_HOLD_ACTOR, STATE.PIN_HOLD_RECEIVER, STATE.LOCKUP_ACTOR, STATE.LOCKUP_RECEIVER,
  STATE.MOVE_ACTOR, STATE.MOVE_RECEIVER, STATE.GRAB_COUNTER_ACTOR, STATE.GRAB_COUNTER_RECEIVER,
  // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D2/CT-D7 / CPU-BATCH34-OPTIN-SPEC CPU-D2.
  STATE.WHIP_CATCH_ACTOR, STATE.WHIP_CATCH_RECEIVER, STATE.PERCH_GRAB_ACTOR, STATE.PERCH_GRAB_RECEIVER,
]);
const ATTACK_LEAVES = new Set<number>([
  STATE.RUNNING_STRIKE, STATE.WEAK_STRIKE, STATE.STRONG_STRIKE, STATE.STRIKE_AT_RUNNER, STATE.RECOVERING_ATTACK,
  STATE.GROUND_STRIKE, STATE.RUNNING_GROUND_STRIKE,
  // VPG design: MISSING-1V1-PART1-SPEC M1-D14. Apron strikes and the second-rope dive read as attacks.
  STATE.APRON_STRIKE_TO_RING, STATE.APRON_STRIKE_TO_FLOOR, STATE.SECOND_ROPE_DIVE,
  // VPG design: MISSING-1V1-DIVES-SPEC MD-D11.
  STATE.RUNNING_ROPE_DIVE, STATE.STANDING_ROPE_DIVE, STATE.ROPE_SPRINGBOARD,
  STATE.RUNNING_APRON_DIVE, STATE.APRON_SLINGSHOT, STATE.REBOUND_SPRINGBOARD,
  117, 121, 122, 123,
]);
const REACTION_LEAVES = new Set<number>([
  STATE.STRIKE_REACTION, STATE.KNOCKED_FLAT, STATE.FRESH_CUT, STATE.STAGGERING, STATE.WHIPPED_WALL_CRASH,
  STATE.WHIPPED_POST_CRASH, STATE.ROLL_AWAY, 99,
]);
const STUNNED_LEAVES = new Set<number>([
  STATE.DAZED, STATE.DOUBLED_OVER, STATE.TREE_OF_WOE, STATE.ROPE_LEAN, STATE.CORNER_STUCK,
]);
const RECOVERY_LEAVES = new Set<number>([
  STATE.EVADE_ROLL, STATE.BACK_TO_STANCE, STATE.QUICK_RECOVERY, STATE.GETTING_UP, 25,
]);
const TRANSIT_LEAVES = new Set<number>([
  STATE.LEAVE_RING, STATE.ENTER_RING, STATE.OVER_TOP_ROPE, STATE.SLIDE_IN,
  // VPG design: LOCKUP-SPINS-SPEC SP-D7.
  STATE.LOCKUP_SPIN_ACTOR, STATE.LOCKUP_SPIN_RECEIVER, STATE.DAZED_SPIN_ACTOR, STATE.DAZED_SPIN_RECEIVER,
  // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D2.
  STATE.STEP_OVER,
]);

export function surfaceOfLocationBits(bits: number): SurfaceView {
  if (bits === LOCATION.TURNBUCKLE) return "turnbuckle";
  if (bits & LOCATION.APRON) return "apron";
  if (bits & LOCATION.FLOOR) return "floor";
  if (bits & (LOCATION.RING | LOCATION.AREA_7)) return "ring";
  return "other";
}

function copyPoint(p: { readonly x: number; readonly y: number; readonly z: number }): Point3 {
  return Object.freeze({ x: p.x, y: p.y, z: p.z });
}

function copyMemberView(m: MemberFacts): MemberView {
  return Object.freeze({
    index: m.index,
    available: m.available,
    attackable: m.attackable,
    runningGrappleTarget: m.runningGrappleTarget,
    position: copyPoint(m.position),
    pelvis: copyPoint(m.pelvis),
    head: m.head ? copyPoint(m.head) : null,
    feet: m.feet ? copyPoint(m.feet) : null,
    yaw: m.yaw,
    surface: m.surface,
    baseSide: m.baseSide,
    touchedWalls: Object.freeze([...m.touchedWalls]),
    leaf: m.leaf,
    posture: Object.freeze({ lying: m.posture.lying, faceDown: m.posture.faceDown, sitting: m.posture.sitting }),
    cornerPose: m.cornerPose,
    health: m.health,
    maxHealth: m.maxHealth,
    bleeding: m.bleeding,
    ko: m.ko,
    spirit: m.spirit,
    spiritMode: m.spiritMode,
  });
}

function copyAffordances(a: AffordanceFacts | null): AffordanceFacts | null {
  if (!a) return null;
  return Object.freeze({
    contacts: Object.freeze(a.contacts.map(c => Object.freeze({
      id: c.id,
      side: c.side,
      normal: Object.freeze({ x: c.normal.x, z: c.normal.z }),
      transit: c.transit,
    }))),
    corner: a.corner,
    apron: a.apron ? Object.freeze({
      side: a.apron.side, along: a.apron.along, limit: a.apron.limit, nearStep: a.apron.nearStep,
    }) : null,
    committed: a.committed,
  });
}

function copyDirectorTiming(d: DirectorTimingView | null): DirectorTimingView | null {
  if (!d) return null;
  return Object.freeze({
    clockTicks: d.clockTicks,
    pinCount: d.pinCount,
    countOutActive: d.countOutActive,
    countOutCount: d.countOutCount,
    outside: Object.freeze([d.outside[0], d.outside[1]] as const),
  });
}

function visiblePhaseOf(w: Wrestler, moved: boolean): VisiblePhase {
  const s = w.state;
  if (s === STATE.PRE_BELL) return "stance";
  if (s === STATE.STANDING) return moved ? "walk" : "stance";
  if (s === STATE.TURNING) return "walk";
  if (s === STATE.RUNNING || s === STATE.REBOUND || s === STATE.RUNNER_COLLISION || s === STATE.RUN_HURDLE) return "run";
  if (s === 10) return w.step === 0 ? "climb" : w.step === 3 ? "perch" : w.step === 5 ? "taunt" : "recovery";
  if (s === STATE.TAUNT || s === STATE.CORNER_TAUNT) return "taunt";
  if (s === STATE.GUARD || s === STATE.BLOCK || s === STATE.GRAPPLE_BLOCK) return "guard";
  if (s === STATE.GRAPPLE_ATTEMPT) return "grab";
  if (s === STATE.LYING || s === STATE.MAT_ROLL) return "down";
  if (PAIRED_LEAVES.has(s)) return "paired";
  if (ATTACK_LEAVES.has(s)) return "attack";
  if (REACTION_LEAVES.has(s)) return "reaction";
  if (STUNNED_LEAVES.has(s)) return "stunned";
  if (RECOVERY_LEAVES.has(s)) return "recovery";
  if (TRANSIT_LEAVES.has(s)) return "transit";
  return "other";
}

function engagementPhaseOf(pair: Engagement, ports: RuntimePerceptionPorts): EngagementPhase {
  if (pair.kind === "lockup") return ports.lockupPhase?.(pair)?.phase ?? "positioning";
  if (pair.kind === "testOfStrength" && pair.actor.state === STATE.STRENGTH_STRUGGLE_ACTOR) return "hold";
  if (pair.kind === "ground") return ports.groundSnapshot?.(pair.actor)?.phase ?? "setup";
  if (pair.kind === "pin") return ports.pinSnapshot?.(pair.receiver)?.phase ?? "hold";
  if (pair.kind === "submission") return ports.submissionSnapshot?.(pair.receiver)?.phase ?? "hold";
  if (pair.kind === "handling") return ports.pickUpPhase?.(pair.actor) === "lift" ? "setup" : "move";
  if (pair.kind === "move") return "move";
  return "other";
}

/**
 * Lives inside the host/runtime adapter boundary (M10-01/M10-03). Extracts only
 * committed, publicly observable scalars and opaque pair IDs — never leaking
 * wrestler references, opponent pad words, pending moves, timers, RNG or
 * reversal flags (`rolled`, `reversed`, `frontPending`).
 */
export class PerceptionAdapter {
  private readonly engagementIds = new WeakMap<Engagement, number>();
  private nextEngagementId = 1;

  reset(): void {
    this.nextEngagementId = 1;
  }

  snapshotFacts(self: Wrestler, match: Match, ports: RuntimePerceptionPorts): PerceptionFacts {
    const focus = self.body?.focus ?? null;
    const selfPos = self.body ? this.pelvisOf(self) : ZERO_POINT;
    const selfFacts = this.memberFacts(self, true, selfPos, ports);
    const focusFacts = focus ? this.memberFacts(focus, false, selfPos, ports) : null;
    const engagement = self.engagement ? this.engagementFacts(self, self.engagement, ports) : null;
    const rawAffordances = self.body ? (ports.affordances?.(self) ?? null) : null;
    const affordances: AffordanceFacts | null = rawAffordances ? Object.freeze({
      contacts: Object.freeze(rawAffordances.contacts.map(c => Object.freeze({
        id: c.id, side: c.side, normal: Object.freeze({ x: c.normal.x, z: c.normal.z }), transit: c.transit,
      }))),
      corner: rawAffordances.corner,
      apron: rawAffordances.apron ? Object.freeze({
        side: rawAffordances.apron.side, along: rawAffordances.apron.along,
        limit: rawAffordances.apron.limit, nearStep: rawAffordances.apron.nearStep,
      }) : null,
      committed: rawAffordances.committed,
    }) : null;

    return Object.freeze({
      tick: match.tick,
      selfIndex: self.index,
      focusIndex: focus ? focus.index : null,
      self: selfFacts,
      focus: focusFacts,
      engagement,
      director: copyDirectorTiming(ports.directorTiming?.() ?? null),
      affordances,
    });
  }

  private engagementId(pair: Engagement): number {
    let id = this.engagementIds.get(pair);
    if (id === undefined) {
      id = this.nextEngagementId++;
      this.engagementIds.set(pair, id);
    }
    return id;
  }

  private pelvisOf(w: Wrestler): Point3 {
    const b = w.body;
    if (!b) return ZERO_POINT;
    if (b.animation) return copyPoint(b.pelvis);
    if (b.pose.length > 0) return copyPoint(b.pose[0]);
    return copyPoint(b.position);
  }

  private memberFacts(w: Wrestler, isSelf: boolean, observerPelvis: Point3, ports: RuntimePerceptionPorts): MemberFacts {
    const b = w.body;
    const cond = ports.condition(w);
    if (!b) {
      return Object.freeze({
        index: w.index, available: false, attackable: false, position: ZERO_POINT, pelvis: ZERO_POINT, head: null, feet: null, yaw: 0,
        surface: "other" as SurfaceView, baseSide: 0, touchedWalls: Object.freeze([]), leaf: w.state,
        posture: Object.freeze({ lying: false, faceDown: false, sitting: false }), cornerPose: false,
        health: cond.health, maxHealth: cond.maxHealth, bleeding: cond.bleeding, ko: cond.ko,
        spirit: cond.spirit, spiritMode: cond.spiritMode,
        visible: Object.freeze({ actionId: w.state, phase: "other" as VisiblePhase, approaching: false, running: null, key: `${w.state}:other` }),
      });
    }
    const joints = b.animation ? b.joints : b.pose.length >= 15 ? b.pose : null;
    const pelvis = joints ? copyPoint(joints[0]) : copyPoint(b.position);
    const head = joints ? copyPoint(joints[4]) : null;
    const feet = joints ? Object.freeze({
      x: (joints[7].x + joints[14].x) / 2,
      y: (joints[7].y + joints[14].y) / 2,
      z: (joints[7].z + joints[14].z) / 2,
    }) : null;
    const dx = b.position.x - b.previousPosition.x, dz = b.position.z - b.previousPosition.z;
    const moved = Math.hypot(dx, dz) > 0.1;
    let approaching = false;
    if (!isSelf && moved) {
      const prevDist = Math.hypot(b.previousPosition.x - observerPelvis.x, b.previousPosition.z - observerPelvis.z);
      const currDist = Math.hypot(b.position.x - observerPelvis.x, b.position.z - observerPelvis.z);
      approaching = currDist < prevDist - 0.5;
    }

    // M10-03: at frame 0 or while a 34/80 tap-or-hold decision is pending,
    // describe the visible stance only — no future strength, slot or startup leak.
    const pendingDecision = (w.state === STATE.WEAK_STRIKE || w.state === STATE.GRAPPLE_ATTEMPT)
      && (Boolean(ports.selectionPending?.(w)) || w.frame === 0);
    const hiddenFrameZero = !isSelf && STANCE_PENDING_LEAVES.has(w.state) && w.frame === 0;
    const maskAsStance = pendingDecision || hiddenFrameZero;

    const actionId = maskAsStance ? STATE.STANDING : w.state;
    const phase: VisiblePhase = maskAsStance ? "stance" : visiblePhaseOf(w, moved);
    const running: VisibleFacts["running"] = (actionId === STATE.RUNNING || actionId === STATE.REBOUND || actionId === STATE.RUN_HURDLE)
      ? (actionId === STATE.RUN_HURDLE ? "voluntary" : (b.run.bits & 0x20) ? "whipped" : "voluntary")
      : null;
    const pairTag = w.engagement ? `:p${this.engagementId(w.engagement)}:${w.engagement.kind}:${engagementPhaseOf(w.engagement, ports)}` : "";
    const stepTag = actionId === 10 ? `:s${w.step}` : "";
    const runTag = running ? `:${running}` : "";
    const key = `${actionId}:${phase}${stepTag}${runTag}${pairTag}`;
    const publicLeaf = !isSelf && maskAsStance ? STATE.STANDING : w.state;

    return Object.freeze({
      index: w.index,
      available: b.available,
      attackable: b.available && !inTransition(w),
      runningGrappleTarget: isCpuRunningGrappleTargetState(w.state) && isGrabTarget(w),
      position: copyPoint(b.position),
      pelvis,
      head,
      feet,
      yaw: b.yaw,
      surface: surfaceOfLocationBits(b.loc.bits),
      baseSide: b.loc.baseSide,
      touchedWalls: Object.freeze([...b.loc.touched]),
      leaf: publicLeaf,
      posture: Object.freeze({ lying: w.posture.lying, faceDown: w.posture.faceDown, sitting: w.posture.sitting }),
      cornerPose: publicLeaf === STATE.CORNER_STUCK || publicLeaf === STATE.ROPE_LEAN || Boolean(w.engagement?.hold.turnbuckle),
      health: cond.health,
      maxHealth: cond.maxHealth,
      bleeding: cond.bleeding,
      ko: cond.ko,
      spirit: cond.spirit,
      spiritMode: cond.spiritMode,
      visible: Object.freeze({ actionId, phase, approaching, running, key }),
    });
  }

  private engagementFacts(self: Wrestler, pair: Engagement, ports: RuntimePerceptionPorts): EngagementFacts {
    const lock = pair.kind === "lockup" ? ports.lockupPhase?.(pair) ?? null : null;
    const v = lock ? lock.variant : pair.hold;
    const apron = Boolean(v.defenderOnApron || v.attackerOnApron);
    const corner = Boolean(v.turnbuckle);
    const back = Boolean(v.back);
    const front = !back && !corner && !apron;
    const holdKind: EngagementFacts["holdKind"] = pair.receiver.state === STATE.PIN_RECEIVER
      ? "cover"
      : pair.receiver.state === STATE.PIN_HOLD_RECEIVER
        ? "pinHold"
        : pair.receiver.state === STATE.SUBMISSION_RECEIVER
          ? "submission"
          : null;
    return Object.freeze({
      id: this.engagementId(pair),
      kind: pair.kind,
      actorIndex: pair.actor.index,
      receiverIndex: pair.receiver.index,
      phase: engagementPhaseOf(pair, ports),
      corner: lock?.corner ?? pair.corner ?? null,
      variant: Object.freeze({ front, back, corner, apron, strong: Boolean(v.strong) }),
      // M10-03: own actor pairs may use recorded public Special! at grab entry.
      specialAtGrab: pair.actor === self ? Boolean(pair.hold.specialAtGrab) : null,
      holdKind,
      noCrawl: holdKind === "submission" ? (ports.submissionNoCrawl?.(pair) ?? null) : null,
    });
  }
}

interface ActionTracker {
  token: number;
  key: string | null;
  firstTick: number;
  memberIndex: number | null;
}

/**
 * Pure per-wrestler observer (M10-03). Turns `PerceptionFacts` + a capability
 * certificate into a deeply frozen `CpuPerception` whose timing ages come
 * exclusively from observed transitions — never hidden timers.
 */
export class PerceptionObserver {
  private selfTrack: ActionTracker = { token: 0, key: null, firstTick: 0, memberIndex: null };
  private focusTrack: ActionTracker = { token: 0, key: null, firstTick: 0, memberIndex: null };
  private pairKey: string | null = null;
  private pairFirstTick = 0;
  private outsideTicks = 0;
  private perchTauntObserved = false;

  get outsideFocusTicks(): number { return this.outsideTicks; }
  get perchTauntDone(): boolean { return this.perchTauntObserved; }

  reset(): void {
    this.selfTrack = { token: 0, key: null, firstTick: 0, memberIndex: null };
    this.focusTrack = { token: 0, key: null, firstTick: 0, memberIndex: null };
    this.pairKey = null;
    this.pairFirstTick = 0;
    this.outsideTicks = 0;
    this.perchTauntObserved = false;
  }

  perceive(facts: PerceptionFacts, certificate: CapabilityCertificate): CpuPerception {
    const tick = facts.tick;
    const selfAction = this.trackAction(this.selfTrack, facts.self, tick);
    const focusAction = facts.focus ? this.trackAction(this.focusTrack, facts.focus, tick) : this.clearFocusTrack();

    // Track perch taunt completion solely from visible state 10 phase changes.
    if (facts.self.leaf !== 10) this.perchTauntObserved = false;
    else if (facts.self.visible.phase === "taunt") this.perchTauntObserved = true;

    // Track sustained outside focus duration (M10-04: 30 observed updates for chase).
    if (facts.focus && facts.focus.available && (facts.focus.surface === "floor" || facts.focus.surface === "apron")) {
      this.outsideTicks++;
    } else {
      this.outsideTicks = 0;
    }

    let engagement: EngagementView | null = null;
    let pairAge: number | null = null;
    if (facts.engagement) {
      const e = facts.engagement;
      const role = e.actorIndex === facts.selfIndex ? "actor" : "receiver";
      const nextPairKey = `${e.id}:${e.kind}:${e.actorIndex}:${e.receiverIndex}:${e.phase}`;
      if (nextPairKey !== this.pairKey) {
        this.pairKey = nextPairKey;
        this.pairFirstTick = tick;
      }
      pairAge = Math.max(0, tick - this.pairFirstTick);
      engagement = Object.freeze({
        id: e.id,
        kind: e.kind,
        actorIndex: e.actorIndex,
        receiverIndex: e.receiverIndex,
        role,
        phase: e.phase,
        corner: e.corner ?? null,
        variant: Object.freeze({ ...e.variant }),
        specialAtGrab: role === "actor" ? e.specialAtGrab : null,
        holdKind: e.holdKind,
        noCrawl: e.noCrawl,
      });
    } else {
      this.pairKey = null;
      this.pairFirstTick = 0;
    }

    const spacing = facts.focus && facts.focus.available && facts.self.available
      ? spacingOf(facts.self, facts.focus)
      : null;

    const actions = Object.freeze(legalActions(facts, certificate, { perchTauntDone: this.perchTauntObserved }));

    return Object.freeze({
      tick,
      selfIndex: facts.selfIndex,
      focusIndex: facts.focusIndex,
      self: copyMemberView(facts.self),
      focus: facts.focus ? copyMemberView(facts.focus) : null,
      spacing,
      visibleAction: Object.freeze({ self: selfAction, focus: focusAction }),
      engagement,
      timing: Object.freeze({
        selfAge: selfAction.age,
        focusAge: focusAction ? focusAction.age : null,
        pairAge,
        director: copyDirectorTiming(facts.director),
      }),
      affordances: copyAffordances(facts.affordances),
      actions,
    });
  }

  private trackAction(tracker: ActionTracker, member: MemberFacts, tick: number): VisibleActionView {
    const v = member.visible;
    if (tracker.key !== v.key || tracker.memberIndex !== member.index) {
      tracker.token++;
      tracker.key = v.key;
      tracker.firstTick = tick;
      tracker.memberIndex = member.index;
    }
    return Object.freeze({
      index: member.index,
      actionId: v.actionId,
      phase: v.phase,
      age: Math.max(0, tick - tracker.firstTick),
      approaching: v.approaching,
      running: v.running,
      token: tracker.token,
      firstVisibleTick: tracker.firstTick,
    });
  }

  private clearFocusTrack(): null {
    this.focusTrack.key = null;
    this.focusTrack.memberIndex = null;
    return null;
  }
}
