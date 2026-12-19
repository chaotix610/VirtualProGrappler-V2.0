/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/condition.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { MoveRecord } from "../../data/combat/types";
import {
  applyHealthDamage, applyJointDamage, bleedingSpiritBonus, bleedChance, DamageLog,
  damageMode, effectiveBaseDamage, koChance, mainHealthDamage, partIndex,
} from "./damageRules";
import type { DamageLogSummary, HeldLimb, Joints } from "./damageRules";
import type { RegionHooks } from "./hooks";
import type { Match } from "./Match";
import type { PairedMove } from "./pairedMoves";
import type { StrikeReaction } from "./reactions";
import type { LyingContext } from "./recovery";
import type { CombatSpirit, SpiritMode } from "./spirit";
import type { TimerCondition } from "./timerRules";
import type { Wrestler } from "./Wrestler";

export interface ConditionSnapshot {
  readonly health: number;
  readonly maxHealth: number;
  readonly joints: Joints;
  readonly heldLimb: HeldLimb | null;
  readonly bleeding: boolean;
  readonly ko: boolean;
  readonly lastDamage: number;
  readonly lastMoveSpecial: boolean;
  readonly afterSubmission: boolean;
  readonly timesPinned: number;
  readonly previousRecord: number | null;
  readonly regenUpdates: number;
  readonly spirit: number;
  readonly spiritMode: SpiritMode;
  readonly special: boolean;
}

export interface ConditionOptions {
  readonly spirit: CombatSpirit;
  readonly bleedEnabled?: () => boolean;
  readonly partners?: (a: Wrestler, b: Wrestler) => boolean;
  readonly matchOptions?: () => number;
  readonly isSpecialSlot?: (slot: number) => boolean;
  readonly onDamage?: (event: ConfirmedHitEvent) => void;
}

export interface HitOutcome {
  readonly mainDamage: number;
  readonly maxHealthDamage: number;
  readonly ko: boolean;
  readonly freshCut: boolean;
}

/** One committed hit, with simulation indices and the tick at dispatch. */
export interface ConfirmedHitEvent extends HitOutcome {
  readonly tick: number;
  readonly actor: number;
  readonly owner: number;
  readonly target: number;
  readonly slot: number | null;
  readonly master: number | null;
  readonly record: number;
  readonly healthDelta: number;
  readonly maxHealthDelta: number;
  readonly jointDeltas: Joints;
}

interface PlayerCondition {
  health: number;
  maxHealth: number;
  joints: [number, number, number, number, number];
  heldLimb: HeldLimb | null;
  bleeding: boolean;
  ko: boolean;
  lastDamage: number;
  lastMoveSpecial: boolean;
  afterSubmission: boolean;
  timesPinned: number;
  previousRecord: number | null;
  regenUpdates: number;
  readonly damageLog: DamageLog;
  processedAt: number;
}

export const INITIAL_HEALTH = 255;
export const MIN_MAX_HEALTH = 64;
export const INITIAL_JOINT_STAMINA = 50;
export const NORMAL_REGEN_INTERVAL = 60;
export const BLEEDING_REGEN_INTERVAL = 90;

/** DAMAGE-SYSTEM §§1–6, 8: per-wrestler health, joints, held limb, bleeding, KO, last damage and 30s log. */
export class CombatCondition {
  private players = new WeakMap<Wrestler, PlayerCondition>();
  private readonly spirit: CombatSpirit;
  private readonly bleedEnabled: () => boolean;
  private readonly partners: (a: Wrestler, b: Wrestler) => boolean;
  private readonly matchOptions: () => number;
  private readonly isSpecialSlot: (slot: number) => boolean;
  private readonly onDamage?: ConditionOptions["onDamage"];
  readonly region: NonNullable<RegionHooks["condition"]> = (w, match) => this.update(w, match);

  constructor(options: ConditionOptions) {
    this.spirit = options.spirit;
    this.bleedEnabled = options.bleedEnabled ?? (() => true);
    this.partners = options.partners ?? (() => false);
    this.matchOptions = options.matchOptions ?? (() => 0);
    this.isSpecialSlot = options.isSpecialSlot ?? (() => false);
    this.onDamage = options.onDamage;
    this.spirit.setBleedingBonus(w => this.bleedingBonus(w));
  }

  snapshot(w: Wrestler): ConditionSnapshot {
    const state = this.for(w), spirit = this.spirit.snapshot(w);
    return Object.freeze({
      health: state.health,
      maxHealth: state.maxHealth,
      joints: Object.freeze([...state.joints]) as unknown as Joints,
      heldLimb: state.heldLimb,
      bleeding: state.bleeding,
      ko: state.ko,
      lastDamage: state.lastDamage,
      lastMoveSpecial: state.lastMoveSpecial,
      afterSubmission: state.afterSubmission,
      timesPinned: state.timesPinned,
      previousRecord: state.previousRecord,
      regenUpdates: state.regenUpdates,
      spirit: spirit.spirit,
      spiritMode: spirit.mode,
      special: spirit.special,
    });
  }

  timerCondition(w: Wrestler): TimerCondition {
    const state = this.for(w), spirit = this.spirit.snapshot(w);
    return { health: state.health, spirit: spirit.spirit, special: spirit.special };
  }

  healthRatio(w: Wrestler): number {
    const { health, maxHealth } = this.for(w);
    return health / maxHealth;
  }

  injury(w: Wrestler): { readonly limb: number | null; readonly stamina: number } {
    const state = this.for(w);
    if (state.heldLimb === null) return { limb: null, stamina: INITIAL_JOINT_STAMINA };
    return { limb: state.heldLimb, stamina: state.joints[state.heldLimb] };
  }

  lyingContext(w: Wrestler): LyingContext {
    const state = this.for(w);
    return {
      lastDamage: state.lastDamage,
      specialMove: state.lastMoveSpecial,
      afterSubmission: state.afterSubmission,
      matchOptions: this.matchOptions(),
    };
  }

  damageLog(w: Wrestler, tick: number): DamageLogSummary {
    return this.for(w).damageLog.summary(tick);
  }

  timesPinned(w: Wrestler): number {
    return this.for(w).timesPinned;
  }

  /** MOVE-SYSTEM §9.1: returns TimesPinnedBefore for the starting pin, then increments the counter. */
  recordPinAttempt(w: Wrestler): number {
    const state = this.for(w), before = state.timesPinned;
    state.timesPinned++;
    return before;
  }

  /** HFSM-BLUEPRINT §7.2: submission exit sets the 180 LastDamage override for the next state-49 get-up. */
  markAfterSubmission(w: Wrestler): void {
    this.for(w).afterSubmission = true;
  }

  bleedingBonus(w: Wrestler): -1 | 0 | 1 {
    const state = this.for(w);
    if (!state.bleeding) return 0;
    if (!w.profile) throw new Error("Bleeding Spirit bonus requires a wrestler profile");
    return bleedingSpiritBonus(w.profile.parameters[5]);
  }

  markBleeding(w: Wrestler): void {
    const state = this.for(w);
    if (!state.bleeding) {
      state.bleeding = true;
      state.regenUpdates = 0;
    }
  }

  /** DAMAGE-SYSTEM §5.2: called in the receiver's step 0 of 45/53; KO (46) takes state precedence over cut (47). */
  applyStrikeHit(target: Wrestler, hit: StrikeReaction, match: Match): 46 | 47 | void {
    const outcome = this.applyRecordHit(hit.attacker, hit.attacker, target, hit.record, hit.slot ?? null, match);
    if (outcome.ko) return 46;
    if (outcome.freshCut) return 47;
  }

  /** DAMAGE-SYSTEM §5.2: called once at paired-move completion; sets KO/bleeding condition flags without 46/47. */
  applyPairedHit(move: PairedMove, match: Match): HitOutcome {
    return this.applyRecordHit(move.actor, move.owner, move.receiver, move.effectRecord ?? move.move.record, move.move.slot, match);
  }

  applyRecordHit(
    attacker: Wrestler,
    slotOwner: Wrestler,
    defender: Wrestler,
    record: MoveRecord,
    slot: number | null,
    match: Match,
  ): HitOutcome {
    if (!attacker.profile || !defender.profile) {
      throw new Error("Damage calculation requires attacker and defender profiles");
    }
    const att = this.for(attacker), def = this.for(defender);
    const attSpirit = this.spirit.snapshot(attacker), defSpirit = this.spirit.snapshot(defender);
    const usedIdx = partIndex(record.partUsed), hitIdx = partIndex(record.partHit);
    const baseDamage = effectiveBaseDamage(record, att.previousRecord);
    const damage = mainHealthDamage({
      baseDamage,
      attackerJoint: att.joints[usedIdx],
      attackerOffense: attacker.profile.parameters[10 + usedIdx],
      defenderDefense: defender.profile.parameters[15 + hitIdx],
      attackerSpirit: attSpirit.spirit,
      defenderSpirit: defSpirit.spirit,
      attackerSpecial: attSpirit.special,
    });
    const mode = damageMode(defender.state, record.technicalNoHealthLoss);
    att.previousRecord = record.id;

    const { health, maxHealth, joints } = def;
    const nextHealth = applyHealthDamage(health, maxHealth, damage.total, damage.maxHealthDamage, mode);
    def.health = nextHealth.health;
    def.maxHealth = nextHealth.maxHealth;
    if (mode === 0) def.damageLog.record(match.tick, damage.total);
    if (mode !== 1) {
      def.lastDamage = damage.total;
      def.lastMoveSpecial = slot !== null && (
        this.isSpecialSlot(slot)
        || slotOwner.profile?.parameters[27] === slot
        || slotOwner.profile?.parameters[30] === slot
      );
      def.afterSubmission = false;
    }

    const nextJoints = applyJointDamage({
      joints: def.joints,
      recordDamage: record.jointDamage,
      partHit: record.partHit,
      heldLimb: def.heldLimb,
      defenderState: defender.state,
      attackerSubmissionSkill: attacker.profile.parameters[22],
      defenderSubmissionSkill: defender.profile.parameters[22],
      recordSubmission: record.submission,
    });
    def.joints = [...nextJoints.joints];
    def.heldLimb = nextJoints.heldLimb;
    this.syncBody(defender, def);

    const attackerGain = record.ownSpiritGain + (att.health <= 48 ? 3 : 0);
    this.spirit.change(attacker, attackerGain);
    if (defSpirit.special) this.spirit.takeHitInSpecial(defender);
    else this.spirit.change(defender, record.theirSpiritChange);

    const postDefenderSpirit = this.spirit.snapshot(defender);
    const koRoll = match.rng.roll(koChance({
      knockoutChance: record.knockoutChance,
      health: def.health,
      locationBits: defender.body?.loc.bits ?? 0,
      special: defSpirit.special || postDefenderSpirit.special,
    }));
    const bleedRoll = match.rng.roll(bleedChance({
      bleedEnabled: this.bleedEnabled(),
      alreadyBleeding: def.bleeding,
      recordBleed: record.bleedChance,
      bleedTendency: defender.profile.parameters[2],
      spirit: postDefenderSpirit.spirit,
      partners: this.partners(attacker, defender),
    }));
    if (koRoll) def.ko = true;
    if (bleedRoll) this.markBleeding(defender);

    const outcome = Object.freeze({
      mainDamage: damage.total,
      maxHealthDamage: damage.maxHealthDamage,
      ko: koRoll,
      freshCut: bleedRoll,
    });
    if (this.onDamage) {
      const assignment = slot === null ? null : slotOwner.moveset?.slots.get(slot);
      this.onDamage(Object.freeze({
        ...outcome,
        tick: match.tick, actor: attacker.index, owner: slotOwner.index, target: defender.index,
        slot, master: assignment?.record === record.id ? assignment.master : null, record: record.id,
        healthDelta: def.health - health,
        maxHealthDelta: def.maxHealth - maxHealth,
        jointDeltas: Object.freeze(def.joints.map((value, index) => value - joints[index])) as unknown as Joints,
      }));
    }
    return outcome;
  }

  /** MOVE-SYSTEM §8.4: taunt Spirit gain/drain and previousRecord apply on completion. */
  completeTaunt(actor: Wrestler, target: Wrestler | null, record: MoveRecord): void {
    this.for(actor).previousRecord = record.id;
    this.spirit.change(actor, record.ownSpiritGain);
    if (target && target !== actor) this.spirit.change(target, record.theirSpiritChange);
  }

  /** REVERSALS §7.5: running Roll/Cartwheel (state 6, slot 208) applies its own Spirit gain and record. */
  completeEvade(actor: Wrestler, record: MoveRecord): void {
    this.for(actor).previousRecord = record.id;
    this.spirit.change(actor, record.ownSpiritGain);
  }

  /** MOVE-SYSTEM §10.2: a strike connecting on a wrestler in state 27 subtracts 10 Spirit. */
  tauntInterrupted(target: Wrestler): void {
    this.spirit.change(target, -10);
  }

  /** DAMAGE-SYSTEM §5.2 & REVERSALS §5: engine record 3 grants +1 Spirit on a finished block. */
  blockSpirit(blocker: Wrestler): void {
    this.spirit.change(blocker, 1);
  }

  set(w: Wrestler, values: {
    readonly health?: number;
    readonly maxHealth?: number;
    readonly joints?: readonly number[];
    readonly heldLimb?: HeldLimb | null;
    readonly bleeding?: boolean;
    readonly ko?: boolean;
    readonly lastDamage?: number;
    readonly lastMoveSpecial?: boolean;
    readonly afterSubmission?: boolean;
    readonly timesPinned?: number;
    readonly previousRecord?: number | null;
    readonly regenUpdates?: number;
  }): void {
    const state = this.for(w);
    if (values.maxHealth !== undefined) {
      if (!Number.isFinite(values.maxHealth) || values.maxHealth < MIN_MAX_HEALTH || values.maxHealth > INITIAL_HEALTH) {
        throw new RangeError(`Max health must be ${MIN_MAX_HEALTH}..${INITIAL_HEALTH}`);
      }
      state.maxHealth = values.maxHealth;
      state.health = Math.min(state.health, state.maxHealth);
    }
    if (values.health !== undefined) {
      if (!Number.isFinite(values.health) || values.health < 0 || values.health > state.maxHealth) {
        throw new RangeError(`Health must be 0..${state.maxHealth}`);
      }
      state.health = values.health;
    }
    if (values.joints !== undefined) {
      if (values.joints.length !== 5 || values.joints.some(v => !Number.isFinite(v) || v < 0 || v > INITIAL_JOINT_STAMINA)) {
        throw new RangeError("Expected five joint values in 0..50");
      }
      state.joints = [...values.joints] as [number, number, number, number, number];
    }
    if (values.heldLimb !== undefined) state.heldLimb = values.heldLimb;
    if (values.bleeding !== undefined) state.bleeding = values.bleeding;
    if (values.ko !== undefined) state.ko = values.ko;
    if (values.lastDamage !== undefined) state.lastDamage = values.lastDamage;
    if (values.lastMoveSpecial !== undefined) state.lastMoveSpecial = values.lastMoveSpecial;
    if (values.afterSubmission !== undefined) state.afterSubmission = values.afterSubmission;
    if (values.timesPinned !== undefined) {
      if (!Number.isInteger(values.timesPinned) || values.timesPinned < 0) {
        throw new RangeError("timesPinned must be a nonnegative integer");
      }
      state.timesPinned = values.timesPinned;
    }
    if (values.previousRecord !== undefined) state.previousRecord = values.previousRecord;
    if (values.regenUpdates !== undefined) state.regenUpdates = values.regenUpdates;
    this.syncBody(w, state);
  }

  reset(): void { this.players = new WeakMap(); }

  private update(w: Wrestler, match: Match): void {
    const state = this.for(w);
    if (state.processedAt === match.tick) return;
    state.processedAt = match.tick;
    state.damageLog.advance(match.tick);

    if (w.state !== 1) {
      state.regenUpdates = 0;
    } else {
      state.afterSubmission = false;
      state.regenUpdates++;
      const interval = state.bleeding ? BLEEDING_REGEN_INTERVAL : NORMAL_REGEN_INTERVAL;
      if (state.regenUpdates >= interval) {
        state.regenUpdates = 0;
        if (!w.profile) throw new Error("Health regeneration requires a wrestler profile");
        const gain = w.profile.parameters[state.bleeding ? 4 : 3];
        state.health = Math.min(state.maxHealth, state.health + gain);
      }
    }
    this.syncBody(w, state);
  }

  private syncBody(w: Wrestler, state: PlayerCondition): void {
    if (w.body) w.body.leg = state.joints[3];
  }

  private for(w: Wrestler): PlayerCondition {
    let state = this.players.get(w);
    if (!state) {
      state = {
        health: INITIAL_HEALTH,
        maxHealth: INITIAL_HEALTH,
        joints: [50, 50, 50, 50, 50],
        heldLimb: null,
        bleeding: false,
        ko: false,
        lastDamage: 0,
        lastMoveSpecial: false,
        afterSubmission: false,
        timesPinned: 0,
        previousRecord: null,
        regenUpdates: 0,
        damageLog: new DamageLog(),
        processedAt: -1,
      };
      this.players.set(w, state);
      this.syncBody(w, state);
    }
    return state;
  }
}
