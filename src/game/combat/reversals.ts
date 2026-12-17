/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/reversals.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { AnimationTiming, MoveRecord, ReversalVariantRow } from "../../data/combat/types";
import { AnimationPlayer } from "./animation";
import type { AnimationClip, ClipLibrary } from "./animation";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import type { Engagement, EngagementKind } from "./Engagement";
import { clampLockupTravel, inRingHold } from "./frontLockup";
import { bearing, distance, rotate } from "./geometry";
import type { RingGeometry, Vec2 } from "./geometry";
import { DIRECT_CHAIN_SLOTS } from "./grappleRules";
import type { LockupMoveChoice } from "./grappleRules";
import type { GrabContact, Grapples, HoldBits } from "./grapples";
import { BUTTON } from "./input/buttons";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import type { PairedMove, PairedMoves, PairPlacement, PendingMoveSwap } from "./pairedMoves";
import { endState } from "./reactionRules";
import {
  dazedButton,
  dazedCounterChance,
  effectiveReversalFrame,
  GIANT_WEIGHT_CLASS,
  giantReversalChance,
  GRAPPLE_BLOCK_WINDOW_MAX_AGE,
  isSpecialGrappleChoice,
  lockupReversalChance,
  REVERSAL_BUTTON_MASK,
  reversalVariantOffset,
  RING_AREA_EVADE_MASK,
  resolveLockupReversal,
} from "./reversalRules";
import type { StateRegistry } from "./stateRegistry";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";
import type { MotionUpdate } from "./Engagement";

export type ReversalGap =
  | "grapple block"
  | "grab counter"
  | "running evade"
  | "lock-up reversal"
  | "chained grapple";

export interface ReversalCondition {
  readonly health: number;
  readonly maxHealth: number;
  readonly spirit: number;
  readonly special: boolean;
}

export interface GrabCounterPlan {
  readonly actorFile: number;
  readonly receiverFile: number;
  readonly placement: PairPlacement;
  readonly geometry: RingGeometry;
}

export interface ReversalsOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly catalog: AttackCatalog;
  readonly timings: ReadonlyMap<number, AnimationTiming>;
  readonly variants: ReadonlyMap<number, ReversalVariantRow>;
  readonly moves: PairedMoves;
  readonly grapples: () => Grapples;
  readonly condition: (w: Wrestler) => ReversalCondition;
  readonly companion: (w: Wrestler) => boolean;
  readonly isDerivedReversalSlot?: (baseSlot: number, reversalSlot: number) => boolean;
  readonly blockPlayback: (w: Wrestler, match: Match) => { readonly file: number } | null;
  readonly grabCounter: (grabber: Wrestler, contact: GrabContact, match: Match) => GrabCounterPlan | null;
  readonly grabCounterEnd?: (actor: Wrestler, receiver: Wrestler, receiverNext: number, match: Match) => void;
  readonly dazedCounterStart?: (target: Wrestler, match: Match) => void;
  readonly runningEvadeL?: (w: Wrestler, match: Match) => (() => void) | null;
  readonly evadeComplete?: (w: Wrestler, record: MoveRecord, match: Match) => void;
  readonly missing?: (w: Wrestler, gap: ReversalGap, match: Match) => void;
  readonly afterUpdate?: MotionUpdate;
}

interface GrappleBlockState {
  readonly file: number;
  readonly startedAt: number;
  age: number;
}

interface ActiveGrabCounter {
  readonly actor: Wrestler;
  readonly receiver: Wrestler;
  readonly actorClip: AnimationClip;
  readonly receiverClip: AnimationClip;
  readonly lastTick: [number, number];
  readonly complete: [boolean, boolean];
  finished: boolean;
}

const CHAINED_WEAK_BACK: readonly number[] = Object.freeze([73, 74, 75, 76]);
const CHAINED_STRONG_BACK: readonly number[] = Object.freeze([77, 78, 79, 80]);
const CHAINED_TURNBUCKLE_FRONT: ReadonlySet<number> = new Set([108, 113, 118, 123]);

/** REVERSALS §§2–4, 6, 7.2, 7.5: lock-up reversals, grapple defense, role swaps, chained giant rolls and evasion. */
export class Reversals {
  private readonly evades = new WeakMap<Wrestler, AttackMove>();
  private readonly rollAways = new WeakSet<Wrestler>();
  private readonly blocks = new WeakMap<Wrestler, GrappleBlockState>();
  private readonly preparedBlocks = new WeakMap<Wrestler, GrappleBlockState>();
  private readonly counters = new WeakMap<Wrestler, ActiveGrabCounter>();
  private readonly processedAt = new WeakMap<Wrestler, number>();
  private readonly rollCheckedAt = new WeakMap<Engagement, number>();
  private readonly gaps = new WeakMap<Wrestler, ReversalGap>();

  constructor(private readonly options: ReversalsOptions) {
    options.states.define({
      id: STATE.EVADE_ROLL,
      name: "evasion",
      parent: "Moving.Running",
      enter: w => {
        const move = this.evades.get(w);
        if (!move || !w.body) throw new Error("Enter state 6 through Reversals.requestRunningEvadeR");
        w.body.animation = new AnimationPlayer(options.clips.get(move.master.actorFile), false, true);
        w.frame = 0;
      },
      update: (w, m) => {
        this.updateEvade(w, m);
        options.afterUpdate?.(w, m);
      },
      exit: w => {
        this.evades.delete(w);
        this.gaps.delete(w);
      },
    });

    options.states.define({
      id: STATE.ROLL_AWAY,
      name: "roll-away dodge",
      parent: "Reacting",
      enter: w => {
        if (!this.rollAways.has(w) || !w.body) throw new Error("Enter state 104 through Reversals.dazedStrike");
        w.body.animation = new AnimationPlayer(options.clips.get(11887), false, true);
        w.frame = 0;
      },
      update: (w, m) => {
        this.updateRollAway(w, m);
        options.afterUpdate?.(w, m);
      },
      exit: w => {
        this.rollAways.delete(w);
        this.gaps.delete(w);
      },
    });

    options.states.define({
      id: STATE.GRAPPLE_BLOCK,
      name: "blocking a grapple attempt",
      parent: "Control.Defending",
      enter: w => {
        const prepared = this.preparedBlocks.get(w);
        if (!prepared || !w.body) throw new Error("Enter state 107 through Reversals.requestGrappleBlock");
        this.preparedBlocks.delete(w);
        this.blocks.set(w, prepared);
        w.body.animation = new AnimationPlayer(options.clips.get(prepared.file), false, true);
        w.frame = 0;
      },
      update: (w, m) => {
        this.updateGrappleBlock(w, m);
        options.afterUpdate?.(w, m);
      },
      exit: w => {
        this.blocks.delete(w);
        this.gaps.delete(w);
      },
    });

    for (const [id, name] of [
      [STATE.GRAB_COUNTER_ACTOR, "countering a grapple attempt"],
      [STATE.GRAB_COUNTER_RECEIVER, "grapple attempt countered"],
    ] as const) {
      options.states.define({
        id,
        name,
        parent: "Engaged.Grab",
        paired: true,
        enter: w => {
          const active = this.counters.get(w);
          if (!active || !w.body) throw new Error("Enter states 108/109 through Reversals grab-counter response");
          const clip = w === active.actor ? active.actorClip : active.receiverClip;
          w.body.animation = new AnimationPlayer(clip, false, true);
          w.frame = 0;
        },
        update: (w, m) => {
          this.updateGrabCounter(w, m);
        },
        exit: w => {
          this.counters.delete(w);
          this.gaps.delete(w);
        },
      });
    }
  }

  pending(w: Wrestler): ReversalGap | null {
    return this.gaps.get(w) ?? null;
  }

  blockAge(w: Wrestler): number | null {
    return this.blocks.get(w)?.age ?? null;
  }

  isInCounterWindow(w: Wrestler, match: Match): boolean {
    if (w.state !== STATE.GRAPPLE_BLOCK) return false;
    const block = this.blocks.get(w);
    if (!block) return false;
    return block.age <= GRAPPLE_BLOCK_WINDOW_MAX_AGE && match.tick - block.startedAt <= GRAPPLE_BLOCK_WINDOW_MAX_AGE;
  }

  /** REVERSALS §4.1: timed L press while standing enters state 107. */
  requestGrappleBlock(w: Wrestler, match: Match): boolean {
    if (w.state !== STATE.STANDING || w.engagement || !w.body || !(w.pad.pressed & BUTTON.L)) return false;
    const playback = this.options.blockPlayback(w, match);
    if (!playback) {
      this.reportGap(w, "grapple block", match);
      return true;
    }
    this.options.clips.get(playback.file);
    this.gaps.delete(w);
    this.preparedBlocks.set(w, { file: playback.file, startedAt: match.tick, age: 0 });
    match.setState(w, STATE.GRAPPLE_BLOCK);
    this.updateGrappleBlock(w, match);
    return true;
  }

  /** REVERSALS §7.5: R pressed during a voluntary run in the ring area (+0x82 & 0x3C5) plays slot 208 in state 6. */
  requestRunningEvadeR(w: Wrestler, match: Match): boolean {
    const body = w.body;
    if (
      w.state !== STATE.RUNNING
      || w.engagement
      || !body
      || !w.moveset
      || Boolean(body.run.bits & 0x20)
      || !(body.loc.bits & RING_AREA_EVADE_MASK)
      || !(w.pad.pressed & BUTTON.R)
      || !w.moveset.capabilities.has(208)
    ) {
      return false;
    }
    const move = availableAttack(w.moveset, 208, this.options.catalog);
    if (!move) return false;
    this.options.clips.get(move.master.actorFile);
    this.gaps.delete(w);
    this.evades.set(w, move);
    match.setState(w, STATE.EVADE_ROLL);
    this.updateEvade(w, match);
    return true;
  }

  /** REVERSALS §7.5: L running evade is distinct from 6/208; never substitute Roll/Cartwheel for it. */
  requestRunningEvadeL(w: Wrestler, match: Match): boolean {
    const body = w.body;
    if (w.state !== STATE.RUNNING || w.engagement || !body || Boolean(body.run.bits & 0x20) || !(w.pad.pressed & BUTTON.L)) {
      return false;
    }
    const action = this.options.runningEvadeL?.(w, match) ?? null;
    if (!action) {
      this.reportGap(w, "running evade", match);
      return true;
    }
    this.gaps.delete(w);
    action();
    return true;
  }

  /** REVERSALS §2: defender lock-up reversal roll, executed at most once per update during state 82. */
  checkLockupReversal(defender: Wrestler, pair: Engagement, match: Match): void {
    if (this.rollCheckedAt.get(pair) === match.tick) return;
    this.rollCheckedAt.set(pair, match.tick);
    if (pair.reversal.rolled) return;

    const actor = pair.actor;
    const attCond = this.options.condition(actor);
    const defCond = this.options.condition(defender);
    if (attCond.special && !defCond.special) return;

    const isGiant = defender.profile?.weightClass === GIANT_WEIGHT_CLASS;
    if (!isGiant && !(defender.pad.pressed & REVERSAL_BUTTON_MASK)) return;

    const chance = lockupReversalChance({
      attackerSpirit: attCond.spirit,
      defenderSpirit: defCond.spirit,
      attackerSpecial: attCond.special,
      defenderSpecial: defCond.special,
      attackerWeightFactor: actor.profile?.weightFactor ?? 0,
      defenderWeightFactor: defender.profile?.weightFactor ?? 0,
      defenderWeightClass: defender.profile?.weightClass ?? 0,
      defenderHealth: defCond.health,
      defenderMaxHealth: defCond.maxHealth,
      strongGrab: pair.hold.strong,
    });
    const success = match.rng.roll(chance);
    pair.reversal.rolled = true;
    if (success && (isGiant || !this.options.companion(defender))) {
      pair.reversal.reversed = true;
    }
  }

  /** Share the exact selected reversal with resource preflight before starting the move. */
  lockupReversal(pair: Engagement, choice: LockupMoveChoice, move: AttackMove) {
    const defender = pair.receiver;
    return resolveLockupReversal({
      reversed: pair.reversal.reversed,
      hold: pair.hold,
      slot: move.slot,
      specialChoice: choice.stolen || Boolean(pair.hold.strong && pair.hold.specialAtGrab && pair.hold.specialRequested),
      recordId: move.record.id,
      reversible: move.record.reversible,
      defenderStyle: defender.profile?.parameters[1] ?? 0,
      defenderWeightClass: defender.profile?.weightClass ?? 0,
      reversalFrame: this.options.timings.get(move.master.actorFile)?.reversalFrame,
      variants: this.options.variants,
      isDerivedReversalSlot: this.options.isDerivedReversalSlot,
    });
  }

  /** REVERSALS §3.1–3.3: immediate back/apron counters or pending front/turnbuckle swaps at t9. */
  reversedMove(pair: Engagement, choice: LockupMoveChoice, match: Match): (() => void) | false | null {
    const ownerMoveset = choice.owner.moveset;
    if (!ownerMoveset) return false;
    const move = availableAttack(ownerMoveset, choice.slot, this.options.catalog);
    if (!move) return false;

    const defender = pair.receiver;
    const attacker = pair.actor;
    const resolution = this.lockupReversal(pair, choice, move);
    if (!resolution) return false;

    if (resolution.kind === "immediate") {
      if (!defender.moveset?.capabilities.has(resolution.slot)) return null;
      const start = this.tryPreparePairedMove(defender, resolution.slot, defender, attacker, match, 85, 86, pair, "move");
      if (!start) {
        this.reportGap(attacker, "lock-up reversal", match);
        return null;
      }
      return () => {
        this.gaps.delete(attacker);
        const updated = start();
        updated.reversal.reversed = false;
        updated.reversal.frontPending = false;
        updated.reversal.swapDone = true;
        updated.hold.swapped = !updated.hold.swapped;
      };
    }

    if (!ownerMoveset.capabilities.has(resolution.slot)) return null;
    const swapActivate = this.tryPreparePairedMove(
      choice.owner,
      resolution.slot,
      defender,
      attacker,
      match,
      85,
      86,
      pair,
      "move",
    );
    const startAttacker = swapActivate
      ? this.tryPreparePairedMove(choice.owner, move.slot, attacker, defender, match, 85, 86, pair, "move", {
        swapFrame: resolution.swapFrame,
        activate: swapActivate,
      })
      : null;
    if (!startAttacker) {
      this.reportGap(attacker, "lock-up reversal", match);
      return null;
    }
    return () => {
      this.gaps.delete(attacker);
      const updated = startAttacker();
      updated.reversal.reversed = false;
      updated.reversal.frontPending = true;
      updated.reversal.swapDone = false;
    };
  }

  dazedStrike(_attacker: Wrestler, target: Wrestler, behind: boolean, match: Match): boolean {
    const { state, body, pad } = target;
    if ((state !== STATE.DAZED && state !== STATE.DOUBLED_OVER && state !== STATE.STAGGERING) || !body?.available) return false;
    if (!behind) return false;
    // VPG design: DAZED-COUNTER-SPEC DC-D6.
    if (body.loc.bits !== LOCATION.RING && body.loc.bits !== LOCATION.FLOOR) return false;
    if (this.options.companion(target)) return false;
    if (!dazedButton(pad, BUTTON.R) && !dazedButton(pad, BUTTON.L) && !dazedButton(pad, BUTTON.A)) return false;
    if (!match.rng.roll(dazedCounterChance(state))) return false;

    // VPG design: DAZED-COUNTER-SPEC DC-D7.
    this.options.dazedCounterStart?.(target, match);
    // UNVERIFIED: DAZED-COUNTER-SPEC DC-D5. The dodge interrupts the outgoing stagger.
    target.strikeReaction = null;
    this.gaps.delete(target);
    this.rollAways.add(target);
    match.setState(target, STATE.ROLL_AWAY);
    return true;
  }

  /** Blueprint §5.2 & REVERSALS §§3.6, 4.1, 7.2: exceptional grab responses in priority order. */
  grabResponse(grabber: Wrestler, contact: GrabContact, match: Match): (() => void) | false | null {
    const { target } = contact;
    const state = target.state;

    if (state === STATE.GRAPPLE_BLOCK) {
      if (!inRingHold(grabber, target, contact.hold)) return false;
      // UNVERIFIED: back-corner-counter-packet §7.13. Rear contact bypasses a standing block.
      if (contact.hold.back || !this.isInCounterWindow(target, match)) return false;
      const plan = this.options.grabCounter(grabber, contact, match);
      if (!plan || !this.canStartGrabCounter(plan)) {
        this.reportGap(grabber, "grab counter", match);
        return null;
      }
      return () => {
        this.gaps.delete(grabber);
        this.gaps.delete(target);
        this.startGrabCounter(target, grabber, plan, match);
      };
    }

    if (state === STATE.DAZED || state === STATE.DOUBLED_OVER || state === STATE.STAGGERING) {
      if (this.options.companion(target)) return false;
      if (dazedButton(target.pad, BUTTON.L)) {
        const plan = this.options.grabCounter(grabber, contact, match);
        if (plan && this.canStartGrabCounter(plan)) {
          if (!match.rng.roll(dazedCounterChance(state))) return false;
          return () => {
            this.options.dazedCounterStart?.(target, match);
            this.gaps.delete(grabber);
            this.gaps.delete(target);
            this.startGrabCounter(target, grabber, plan, match);
          };
        }
      }
      if (!dazedButton(target.pad, BUTTON.A)) return false;
      // UNVERIFIED: DAZED-COUNTER-SPEC DC-D4.
      if (!match.rng.roll(dazedCounterChance(state))) return false;
      const swappedHold: HoldBits = {
        strong: false,
        back: false,
        turnbuckle: contact.hold.turnbuckle,
        defenderOnApron: contact.hold.attackerOnApron,
        attackerOnApron: contact.hold.defenderOnApron,
        specialAtGrab: this.options.condition(target).special,
        specialRequested: false,
        swapped: true,
        whipMode: false,
      };
      const start = this.options.grapples().prepareLockup(target, grabber, swappedHold, match);
      return start ? () => {
        this.options.dazedCounterStart?.(target, match);
        this.gaps.delete(grabber);
        this.gaps.delete(target);
        start();
      } : null;
    }

    const grapples = this.options.grapples();
    const other = grapples.grabAttempt(target);
    if (
      target.state === STATE.GRAPPLE_ATTEMPT
      && target.step === 4
      && other?.windowAt !== null
      && other?.windowAt !== undefined
      && match.tick - other.windowAt < 3
    ) {
      const hold: HoldBits = {
        strong: Boolean(other.strong),
        back: false,
        turnbuckle: contact.hold.turnbuckle,
        defenderOnApron: contact.hold.attackerOnApron,
        attackerOnApron: contact.hold.defenderOnApron,
        specialAtGrab: other.specialAtGrab,
        specialRequested: false,
        swapped: true,
        whipMode: false,
      };
      const start = grapples.prepareLockup(target, grabber, hold, match);
      return start ? () => { start(); } : null;
    }

    return false;
  }

  /** REVERSALS §2.6: chained grapples (73–80, 108–123, and direct paired links) with automatic giant rolls. */
  prepareChainedLink(move: PairedMove, linkSlot: number, match: Match): (() => void) | null {
    const actor = move.actor;
    const receiver = move.receiver;
    const pair = actor.engagement;
    if (!pair || !actor.moveset || !receiver.moveset) return null;

    const isWeakBack = linkSlot >= 73 && linkSlot <= 76;
    const isStrongBack = linkSlot >= 77 && linkSlot <= 80;
    const isBackChain = isWeakBack || isStrongBack;
    const isTurnbuckleChain = CHAINED_TURNBUCKLE_FRONT.has(linkSlot);
    const isDirect = DIRECT_CHAIN_SLOTS.has(linkSlot);
    if (!isBackChain && !isTurnbuckleChain && !isDirect) return null;

    const candidates = isWeakBack ? CHAINED_WEAK_BACK : isStrongBack ? CHAINED_STRONG_BACK : [linkSlot];
    const strong = isStrongBack || (isTurnbuckleChain && linkSlot >= 118);
    const giantCheck = (isBackChain || isTurnbuckleChain) && receiver.profile?.weightClass === GIANT_WEIGHT_CLASS;
    // REVERSALS §2.6: a pick that can't lift a giant becomes 159 (front) or 161 (back). Slot 81 is the
    // back special (hold.back, as in Grapples.prepareMove), so it takes 161; direct links still skip the giant roll.
    const giantFallbackSlot = isBackChain || linkSlot === 81 ? 161 : 159;

    for (const candidateSlot of candidates) {
      if (!this.canExecuteChainedCandidate(actor, receiver, candidateSlot, isBackChain, strong, giantCheck, giantFallbackSlot, pair, match)) {
        return null;
      }
    }

    return () => {
      const chosenSlot = candidates.length === 4 ? candidates[Math.floor(match.rng.draw() / 250)] : candidates[0];
      let chosen = availableAttack(actor.moveset!, chosenSlot, this.options.catalog)!;
      if (receiver.profile?.weightClass === GIANT_WEIGHT_CLASS && !chosen.record.worksOnGiant) {
        chosen = availableAttack(actor.moveset!, giantFallbackSlot, this.options.catalog)!;
      }

      if (giantCheck && chosen.record.reversible && !isSpecialGrappleChoice(chosen.slot, false)) {
        const attCond = this.options.condition(actor);
        const defCond = this.options.condition(receiver);
        if (!(attCond.special && !defCond.special)) {
          const chance = giantReversalChance(attCond.spirit, defCond.spirit);
          if (match.rng.roll(chance)) {
            if (isBackChain) {
              const counterSlot = chosen.slot === 161 ? 162 : strong ? 85 : 84;
              const startCounter = this.options.moves.prepare(
                receiver,
                counterSlot,
                receiver,
                actor,
                match,
                85,
                86,
                pair,
                "chained",
              );
              const updated = startCounter();
              updated.reversal.frontPending = false;
              updated.reversal.swapDone = true;
              updated.hold.swapped = !updated.hold.swapped;
              return;
            }
            const style = receiver.profile?.parameters[1] ?? 0;
            const n = reversalVariantOffset(chosen.slot, chosen.record.id, style, this.options.variants);
            const revSlot = chosen.slot + 1 + n;
            if (!this.options.isDerivedReversalSlot || this.options.isDerivedReversalSlot(chosen.slot, revSlot)) {
              const swapFrame = effectiveReversalFrame(this.options.timings.get(chosen.master.actorFile)?.reversalFrame);
              const swapActivate = this.options.moves.prepare(actor, revSlot, receiver, actor, match, 85, 86, pair, "chained");
              const startAttacker = this.options.moves.prepare(actor, chosen.slot, actor, receiver, match, 85, 86, pair, "chained", {
                swapFrame,
                activate: swapActivate,
              });
              const updated = startAttacker();
              updated.reversal.frontPending = true;
              updated.reversal.swapDone = false;
              return;
            }
          }
        }
      }

      const startNormal = this.options.moves.prepare(actor, chosen.slot, actor, receiver, match, 85, 86, pair, "chained");
      const updated = startNormal();
      updated.reversal.frontPending = false;
      updated.reversal.swapDone = false;
    };
  }

  reset(): void {
    // WeakMaps clear naturally when wrestlers/engagements are replaced; clear any lingering gap entries on reuse.
  }

  private canExecuteChainedCandidate(
    actor: Wrestler,
    receiver: Wrestler,
    candidateSlot: number,
    isBackChain: boolean,
    strong: boolean,
    giantCheck: boolean,
    giantFallbackSlot: number,
    pair: Engagement,
    match: Match,
  ): boolean {
    if (!actor.moveset?.capabilities.has(candidateSlot)) return false;
    let chosen = availableAttack(actor.moveset, candidateSlot, this.options.catalog);
    if (!chosen) return false;
    if (receiver.profile?.weightClass === GIANT_WEIGHT_CLASS && !chosen.record.worksOnGiant) {
      if (!actor.moveset.capabilities.has(giantFallbackSlot)) return false;
      chosen = availableAttack(actor.moveset, giantFallbackSlot, this.options.catalog);
      if (!chosen) return false;
    }
    if (!this.tryPreparePairedMove(actor, chosen.slot, actor, receiver, match, 85, 86, pair, "chained")) {
      return false;
    }
    if (giantCheck && chosen.record.reversible && !isSpecialGrappleChoice(chosen.slot, false)) {
      if (isBackChain) {
        const counterSlot = chosen.slot === 161 ? 162 : strong ? 85 : 84;
        if (!receiver.moveset?.capabilities.has(counterSlot)) return false;
        if (!this.tryPreparePairedMove(receiver, counterSlot, receiver, actor, match, 85, 86, pair, "chained")) {
          return false;
        }
      } else {
        const style = receiver.profile?.parameters[1] ?? 0;
        const n = reversalVariantOffset(chosen.slot, chosen.record.id, style, this.options.variants);
        const revSlot = chosen.slot + 1 + n;
        if (!this.options.isDerivedReversalSlot || this.options.isDerivedReversalSlot(chosen.slot, revSlot)) {
          if (!actor.moveset.capabilities.has(revSlot)) return false;
          if (!this.tryPreparePairedMove(actor, revSlot, receiver, actor, match, 85, 86, pair, "chained")) {
            return false;
          }
        }
      }
    }
    return true;
  }

  private tryPreparePairedMove(
    owner: Wrestler,
    slot: number,
    actor: Wrestler,
    receiver: Wrestler,
    match: Match,
    actorState: number,
    receiverState: number,
    existing?: Engagement,
    kind: EngagementKind = "move",
    swap: PendingMoveSwap | null = null,
  ): (() => Engagement) | null {
    try {
      return this.options.moves.prepare(owner, slot, actor, receiver, match, actorState, receiverState, existing, kind, swap);
    } catch {
      return null;
    }
  }

  private canStartGrabCounter(plan: GrabCounterPlan): boolean {
    try {
      this.options.clips.get(plan.actorFile);
      this.options.clips.get(plan.receiverFile);
      const { translation, yaw } = plan.placement;
      return [translation.x, translation.y, translation.z, yaw].every(Number.isFinite);
    } catch {
      return false;
    }
  }

  private startGrabCounter(actor: Wrestler, receiver: Wrestler, plan: GrabCounterPlan, match: Match): void {
    const actorClip = this.options.clips.get(plan.actorFile);
    const receiverClip = this.options.clips.get(plan.receiverFile);
    const active: ActiveGrabCounter = {
      actor,
      receiver,
      actorClip,
      receiverClip,
      lastTick: [this.processedAt.get(actor) ?? -1, this.processedAt.get(receiver) ?? -1],
      complete: [false, false],
      finished: false,
    };
    const blocker = actor.body!, grabber = receiver.body!;
    const from = blocker.pelvis, toward = grabber.pelvis;
    // UNVERIFIED: back-corner-counter-packet §7.13. Face the contact and
    // use its pelvis separation above the catalog's core-free floor.
    blocker.yaw = bearing({ x: toward.x - from.x, z: toward.z - from.z });
    const offset = rotate({
      ...plan.placement.translation,
      z: Math.max(plan.placement.translation.z, distance(from, toward) - 3),
    }, blocker.yaw);
    const endpoint = { x: blocker.position.x + offset.x, z: blocker.position.z + offset.z };
    const receiverYaw = blocker.yaw + plan.placement.yaw;
    const startingJoints = (clip: AnimationClip, origin: Vec2, yaw: number) =>
      clip.frames[0].map(joint => {
        const local = rotate(joint, yaw);
        return { x: origin.x + local.x, z: origin.z + local.z };
      });
    const posed = [...startingJoints(actorClip, blocker.position, blocker.yaw), ...startingJoints(receiverClip, endpoint, receiverYaw)];
    const shift = clampLockupTravel(plan.geometry, blocker.position, endpoint, { x: 0, z: 0 }, posed);
    blocker.position.x += shift.x;
    blocker.position.z += shift.z;
    grabber.position.x = endpoint.x + shift.x;
    grabber.position.y = blocker.position.y + offset.y;
    grabber.position.z = endpoint.z + shift.z;
    grabber.yaw = receiverYaw;
    this.counters.set(actor, active);
    this.counters.set(receiver, active);
    match.pair("counter", actor, STATE.GRAB_COUNTER_ACTOR, receiver, STATE.GRAB_COUNTER_RECEIVER);
    for (const body of [blocker, grabber]) {
      body.previousPosition = { ...body.position };
      body.previousYaw = body.yaw;
      body.commitPose(true);
    }
  }

  private updateGrabCounter(w: Wrestler, match: Match): void {
    const active = this.counters.get(w);
    if (!active) throw new Error("No active grab counter");
    const index = w === active.actor ? 0 : 1;
    if (active.finished || active.lastTick[index] === match.tick) return;
    active.lastTick[index] = match.tick;
    this.processedAt.set(w, match.tick);

    const b = w.body!, animation = b.animation!;
    b.previousPosition = { ...b.position };
    b.previousYaw = b.yaw;
    if (!active.complete[index]) {
      const delta = rotate(animation.advance(), b.yaw);
      b.position.x += delta.x;
      b.position.z += delta.z;
      w.frame = animation.frame;
      if (animation.clip.length - animation.frame < 2) {
        active.complete[index] = true;
      }
    }
    this.options.afterUpdate?.(w, match, "shared");
    if (active.complete[0] && active.complete[1] && active.lastTick.every(tick => tick === match.tick)) {
      const pair = active.actor.engagement;
      if (!pair || pair !== active.receiver.engagement) throw new Error("Grab counter ownership changed during playback");
      active.finished = true;
      for (const [member, clip] of [[active.actor, active.actorClip], [active.receiver, active.receiverClip]] as const) {
        const body = member.body!;
        body.yaw += clip.endTurn;
        body.loc.applyCode(clip.locationCode ?? 0, body.position);
        member.setEndPosture(clip.endCode);
      }
      const actorNext = endState(active.actorClip.endCode);
      const receiverNext = endState(active.receiverClip.endCode);
      this.options.grabCounterEnd?.(active.actor, active.receiver, receiverNext, match);
      match.release(pair, actorNext, receiverNext);
    }
  }

  private updateGrappleBlock(w: Wrestler, match: Match): void {
    if (!this.once(w, match)) return;
    const block = this.blocks.get(w);
    if (!block) throw new Error("Missing grapple-block state");
    if (match.tick > block.startedAt) block.age++;
    if (this.advanceSolo(w)) {
      const clip = w.body!.animation!.clip;
      w.body!.yaw += clip.endTurn;
      w.body!.loc.applyCode(clip.locationCode ?? 0, w.body!.position);
      w.setEndPosture(clip.endCode);
      match.setState(w, endState(clip.endCode));
    }
  }

  private updateEvade(w: Wrestler, match: Match): void {
    if (!this.once(w, match)) return;
    const move = this.evades.get(w);
    if (!move) throw new Error("Missing evasion move");
    if (this.advanceSolo(w)) {
      const clip = w.body!.animation!.clip;
      w.body!.yaw += clip.endTurn;
      w.body!.loc.applyCode(clip.locationCode ?? 0, w.body!.position);
      w.setEndPosture(clip.endCode);
      this.options.evadeComplete?.(w, move.record, match);
      match.setState(w, endState(clip.endCode));
    }
  }

  private updateRollAway(w: Wrestler, match: Match): void {
    if (!this.once(w, match) || !this.advanceSolo(w)) return;
    const body = w.body!, clip = body.animation!.clip;
    body.yaw += clip.endTurn;
    body.loc.applyCode(clip.locationCode ?? 0, body.position);
    w.setEndPosture(clip.endCode);
    match.setState(w, endState(clip.endCode));
  }

  private advanceSolo(w: Wrestler): boolean {
    const body = w.body!, player = body.animation!;
    body.previousPosition = { ...body.position };
    body.previousYaw = body.yaw;
    const delta = rotate(player.advance(), body.yaw);
    body.position.x += delta.x;
    body.position.z += delta.z;
    w.frame = player.frame;
    return player.done;
  }

  private once(w: Wrestler, match: Match): boolean {
    if (this.processedAt.get(w) === match.tick) return false;
    this.processedAt.set(w, match.tick);
    return true;
  }

  private reportGap(w: Wrestler, gap: ReversalGap, match: Match): void {
    if (this.gaps.get(w) !== gap) {
      this.gaps.set(w, gap);
      this.options.missing?.(w, gap, match);
    }
  }
}
