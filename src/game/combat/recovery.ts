/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/recovery.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import type { CombatTimers } from "./combatTimers";
import { rotate } from "./geometry";
import type { Match } from "./Match";
import { endPosture, endState } from "./reactionRules";
import type { StateRegistry } from "./stateRegistry";
import { lyingEntryChance } from "./timerRules";
import type { TimerCondition } from "./timerRules";
import type { Wrestler } from "./Wrestler";

export interface RecoveryPlayback {
  readonly file: number;
  readonly loop: boolean;
  readonly rootMotion: boolean;
}

export interface StunPlayback {
  readonly waiting: RecoveryPlayback;
  readonly recovering: RecoveryPlayback;
}

/** One finishing clip, or ordered phases played as steps of the same leaf (Blueprint §4.2). */
export type RecoveryPhases = RecoveryPlayback | readonly RecoveryPlayback[];

export interface LyingContext {
  readonly lastDamage: number;
  readonly specialMove: boolean;
  readonly afterSubmission: boolean;
  readonly matchOptions: number;
}

export interface GetUpBlockers {
  readonly obstructed: boolean;
  readonly opponentTaunting: boolean;
  readonly opponentRunningAtYou: boolean;
}

export type RecoveryGap = "stun animation" | "lying animation" | "recovery animation" |
  "get-up selection" | "lying context" | "lying-entry success" | "force-15 flag" |
  "tree-of-woe strength" | "get-up blockers";

export interface RecoveryOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly timers: CombatTimers;
  readonly condition: (w: Wrestler) => TimerCondition;
  /** Null explicitly reports unavailable source/configuration; it never selects a fallback. */
  readonly stunPlayback: (w: Wrestler, match: Match) => StunPlayback | null;
  /**
   * `entryCode` is the end code of the clip that put him in 49 (MOVE-SYSTEM §6.3), captured on real entry
   * before any recovery clip replaces it; null when no clip was playing.
   */
  readonly lyingPlayback: (w: Wrestler, match: Match, entryCode: number | null) => RecoveryPlayback | null;
  /** Every phase must finish. Each phase end applies its end turn, lying flags and location; the last also its end state. */
  readonly recoveryPlayback: (w: Wrestler, state: 79 | 153, match: Match) => RecoveryPhases | null;
  readonly lyingContext: (w: Wrestler, match: Match) => LyingContext | null;
  readonly treeOfWoeStrong: (w: Wrestler, match: Match) => boolean | null;
  readonly selectGetUp: (w: Wrestler, match: Match) => 79 | 153 | null;
  readonly blockers: (w: Wrestler, match: Match) => GetUpBlockers | null;
  // UNVERIFIED: HFSM-BLUEPRINT §7.2: semantic hook, without an invented packed flag.
  readonly forceFifteen: (w: Wrestler, match: Match) => boolean | null;
  // UNVERIFIED: HFSM-BLUEPRINT §7.2: preflight the untraced success action before executing it once.
  readonly prepareLyingEntrySuccess: (w: Wrestler, match: Match) => (() => void) | null;
  readonly gettingUpTaunt?: (w: Wrestler, match: Match) => boolean;
  readonly missing: (w: Wrestler, gap: RecoveryGap, match: Match) => void;
  readonly afterUpdate?: (w: Wrestler, match: Match) => void;
}

interface RecoveryInstance {
  gap: RecoveryGap | null;
  stun: StunPlayback | null;
  animationReady: boolean;
  timerReady: boolean;
  entrySuccessPending: boolean;
  knockedFlat: boolean;
  entryCode: number | null;
  /** Get-up/mat-roll phases still to play after the current one. */
  queue: AnimationPlayer[];
}

/** Blueprint §7: states own transitions; clocks tick later in the wrestler's timer region. */
export class Recovery {
  private readonly active = new WeakMap<Wrestler, RecoveryInstance>();
  private readonly processedAt = new WeakMap<Wrestler, number>();
  private readonly prepared = new WeakMap<Wrestler, { state: 79 | 153; players: readonly AnimationPlayer[] }>();

  constructor(private readonly options: RecoveryOptions) {
    for (const [id, name] of [[50, "dazed"], [51, "doubled over"], [52, "tree of woe"]] as const) {
      options.states.define({ id, name, parent: "Stunned", enter: (w, m) => this.enter(w, m),
        update: (w, m) => { this.stunned(w, m); options.afterUpdate?.(w, m); }, exit: w => { this.active.delete(w); } });
    }
    options.states.define({ id: 49, name: "lying", parent: "Down", enter: (w, m) => this.enter(w, m),
      update: (w, m) => { this.lying(w, m); options.afterUpdate?.(w, m); }, exit: w => { this.active.delete(w); } });
    for (const [id, name] of [[79, "getting up"], [153, "rolling on the mat"]] as const) {
      options.states.define({ id, name, parent: "Down", enter: (w, m) => this.enter(w, m),
        update: (w, m) => { this.recovering(w, m); options.afterUpdate?.(w, m); }, exit: w => { this.active.delete(w); } });
    }
  }

  pending(w: Wrestler): RecoveryGap | null { return this.active.get(w)?.gap ?? null; }

  private enter(w: Wrestler, match: Match): void {
    if (!w.body) throw new Error("Recovery states require a body");
    const instance: RecoveryInstance = {
      gap: null, stun: null, animationReady: false, timerReady: false,
      entrySuccessPending: false, knockedFlat: w.prevState === 46 || w.prevState === 47,
      entryCode: w.body.animation?.clip.endCode ?? null, queue: [],
    };
    this.active.set(w, instance);
    if (w.state === 49) {
      this.options.timers.recordKnockdown(w);
      // Exactly one type-7 roll per real entry. P=0 consumes no RNG draw.
      instance.entrySuccessPending = match.rng.roll(lyingEntryChance(this.options.condition(w)));
      this.initializeLying(w, instance, match);
    } else if (w.state === 79 || w.state === 153) this.initializeRecovery(w, instance, match);
    else this.initializeStun(w, instance, match);
  }

  private initializeStun(w: Wrestler, instance: RecoveryInstance, match: Match): boolean {
    if (w.state === 52 && !instance.timerReady) {
      const strong = this.options.treeOfWoeStrong(w, match);
      if (strong === null) return this.missing(w, instance, "tree-of-woe strength", match);
      this.options.timers.startStun(w, { type: 7, strong });
      instance.timerReady = true;
    }
    if (!instance.animationReady) {
      const plan = this.options.stunPlayback(w, match);
      if (!plan) return this.missing(w, instance, "stun animation", match);
      if (plan.recovering.loop) throw new Error("A stun recovery animation must finish");
      const player = this.player(plan.waiting);
      this.player(plan.recovering); // Validate both phases before replacing the current pose.
      instance.stun = plan;
      this.play(w, player);
      instance.animationReady = true;
    }
    instance.gap = null;
    return true;
  }

  private initializeLying(w: Wrestler, instance: RecoveryInstance, match: Match): boolean {
    if (!instance.timerReady) {
      const context = this.options.lyingContext(w, match);
      if (!context) return this.missing(w, instance, "lying context", match);
      const forceFifteen = this.options.forceFifteen(w, match);
      if (forceFifteen === null) return this.missing(w, instance, "force-15 flag", match);
      this.options.timers.startGetUp(w, {
        lastDamage: instance.knockedFlat || context.afterSubmission ? 180 : context.lastDamage,
        knockdowns: this.options.timers.snapshot(w).knockdowns,
        specialMove: context.specialMove, locationBits: w.body!.loc.bits,
        matchOptions: context.matchOptions, forceFifteen,
      });
      instance.timerReady = true;
    }
    if (!instance.animationReady) {
      const playback = this.options.lyingPlayback(w, match, instance.entryCode);
      if (!playback) return this.missing(w, instance, "lying animation", match);
      this.play(w, this.player(playback));
      instance.animationReady = true;
    }
    if (instance.entrySuccessPending) {
      const action = this.options.prepareLyingEntrySuccess(w, match);
      if (!action) return this.missing(w, instance, "lying-entry success", match);
      instance.entrySuccessPending = false;
      // Run after baseline setup so a supplied action can change the timer, pose or state.
      action();
      if (this.active.get(w) !== instance || w.state !== 49) return false;
    }
    instance.gap = null;
    return true;
  }

  private initializeRecovery(w: Wrestler, instance: RecoveryInstance, match: Match): boolean {
    if (!instance.animationReady) {
      if (w.state !== 79 && w.state !== 153) throw new Error("Invalid recovery destination");
      const prepared = this.prepared.get(w);
      const players = prepared?.state === w.state ? prepared.players : this.recoveryPlayers(w, w.state, instance, match);
      if (!players) return false;
      this.prepared.delete(w);
      instance.queue = players.slice(1);
      this.play(w, players[0]);
      instance.animationReady = true;
    }
    instance.gap = null;
    return true;
  }

  private stunned(w: Wrestler, match: Match): void {
    const instance = this.instance(w);
    if (!this.initializeStun(w, instance, match)) return;
    if (w.step === 0 && this.options.timers.snapshot(w).stun === 0) {
      match.setState(w, w.state, 1);
      this.play(w, this.player(instance.stun!.recovering));
      // A rerun may observe the new phase but must not advance it on its starting update.
      this.processedAt.set(w, match.tick);
      return;
    }
    if (this.advance(w, match) && w.step === 1) this.finish(w, match);
  }

  private lying(w: Wrestler, match: Match): void {
    const instance = this.instance(w);
    if (!this.initializeLying(w, instance, match)) return;
    this.advance(w, match);
    if (this.options.timers.snapshot(w).getUp !== 0 || w.pad.stick.tilted) return;
    const blockers = this.options.blockers(w, match);
    if (!blockers) { this.missing(w, instance, "get-up blockers", match); return; }
    if (blockers.obstructed || blockers.opponentTaunting || blockers.opponentRunningAtYou) return;
    const next = this.options.selectGetUp(w, match);
    if (next === null) { this.missing(w, instance, "get-up selection", match); return; }
    if (next !== 79 && next !== 153) throw new Error("Get-up selection must be numeric state 79 or 153");
    const players = this.recoveryPlayers(w, next, instance, match);
    if (!players) return;
    this.prepared.set(w, { state: next, players });
    match.setState(w, next);
  }

  private recovering(w: Wrestler, match: Match): void {
    const instance = this.instance(w);
    if (!this.initializeRecovery(w, instance, match)) return;
    if (w.state === 79 && this.options.gettingUpTaunt?.(w, match)) return;
    if (!this.advance(w, match)) return;
    const next = instance.queue.shift();
    if (!next) { this.finish(w, match); return; }
    // MOVE-SYSTEM §6.2: the end of every animation applies its end turn, lying flags and location code.
    this.applyEnd(w);
    match.setState(w, w.state, w.step + 1);
    this.play(w, next);
  }

  private recoveryPlayers(w: Wrestler, state: 79 | 153, instance: RecoveryInstance, match: Match): AnimationPlayer[] | null {
    const plan = this.options.recoveryPlayback(w, state, match);
    if (!plan) { this.missing(w, instance, "recovery animation", match); return null; }
    const phases: readonly RecoveryPlayback[] = "file" in plan ? [plan] : plan;
    if (!phases.length) throw new Error("A get-up or mat-roll plan needs at least one phase");
    if (phases.some(phase => phase.loop)) throw new Error("A get-up or mat-roll animation must finish");
    // Validate every phase before replacing the current pose.
    return phases.map(phase => this.player(phase));
  }

  private player(playback: RecoveryPlayback): AnimationPlayer {
    return new AnimationPlayer(this.options.clips.get(playback.file), playback.loop, playback.rootMotion);
  }

  private play(w: Wrestler, player: AnimationPlayer): void { w.body!.animation = player; w.frame = 0; }

  private advance(w: Wrestler, match: Match): boolean {
    if (this.processedAt.get(w) === match.tick) return false;
    this.processedAt.set(w, match.tick);
    const body = w.body!, player = body.animation!;
    body.previousPosition = { ...body.position }; body.previousYaw = body.yaw;
    const delta = rotate(player.advance(), body.yaw);
    body.position.x += delta.x; body.position.z += delta.z;
    w.frame = player.frame;
    return player.done;
  }

  private finish(w: Wrestler, match: Match): void {
    const next = endState(w.body!.animation!.clip.endCode);
    if (next === w.state) throw new Error("A recovery animation must end in another leaf");
    if (match.states.get(next).paired) throw new Error("Recovery completion requires an unpaired destination");
    this.applyEnd(w);
    match.setState(w, next);
  }

  private applyEnd(w: Wrestler): void {
    const body = w.body!, clip = body.animation!.clip;
    body.yaw += clip.endTurn;
    body.loc.applyCode(clip.locationCode ?? 0, body.position);
    w.posture = Object.freeze(endPosture(clip.endCode));
  }

  private instance(w: Wrestler): RecoveryInstance {
    const instance = this.active.get(w);
    if (!instance) throw new Error("Recovery state has not been entered");
    return instance;
  }

  private missing(w: Wrestler, instance: RecoveryInstance, gap: RecoveryGap, match: Match): false {
    if (instance.gap !== gap) {
      instance.gap = gap;
      this.options.missing(w, gap, match);
    }
    return false;
  }
}
