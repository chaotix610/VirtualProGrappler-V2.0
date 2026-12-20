/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/recovery.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { AnimationPlayer, reversedClip } from "./animation";
import type { AnimationClip, ClipLibrary } from "./animation";
import type { CombatTimers } from "./combatTimers";
import { rotate } from "./geometry";
import type { Vec2 } from "./geometry";
import { fitLyingPose } from "./lyingFit";
import type { LyingCandidate, LyingFit } from "./lyingFit";
import type { Match } from "./Match";
import { endState } from "./reactionRules";
import type { StateRegistry } from "./stateRegistry";
import { lyingEntryChance } from "./timerRules";
import type { TimerCondition } from "./timerRules";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

export interface RecoveryPlayback {
  readonly file: number;
  readonly loop: boolean;
  readonly rootMotion: boolean;
  readonly turn?: number;
  readonly rebase?: boolean;
  readonly travel?: readonly number[];
  readonly reverse?: boolean;
  /** VPG design: ROLLAWAY-153-SPEC RA-D8. Single obstructing rope wall bypassed during ring-to-floor roll-out. */
  readonly ignoreWallId?: number;
}

export type RecoverySequence = readonly [RecoveryPlayback, ...RecoveryPlayback[]];

export interface StunPlayback {
  readonly waiting: RecoveryPlayback;
  readonly recovering: RecoveryPlayback;
}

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
  readonly lyingPlayback: (w: Wrestler, match: Match) => RecoveryPlayback | null;
  readonly syntheticLyingCandidates?: () => readonly LyingCandidate[];
  readonly recoveryPlayback: (w: Wrestler, state: 79 | 153, match: Match) => RecoveryPlayback | RecoverySequence | null;
  readonly lyingContext: (w: Wrestler, match: Match) => LyingContext | null;
  readonly treeOfWoeStrong: (w: Wrestler, match: Match) => boolean | null;
  readonly selectGetUp: (w: Wrestler, match: Match) => 79 | 153 | null;
  readonly blockers: (w: Wrestler, match: Match) => GetUpBlockers | null;
  // UNVERIFIED: HFSM-BLUEPRINT §7.2: semantic hook, without an invented packed flag.
  readonly forceFifteen: (w: Wrestler, match: Match) => boolean | null;
  // UNVERIFIED: HFSM-BLUEPRINT §7.2: preflight the untraced success action before executing it once.
  readonly prepareLyingEntrySuccess: (w: Wrestler, match: Match) => (() => void) | null;
  /**
   * VPG design: MISSING-1V1-PART1-SPEC M1-D1. Checked in 79 before the getting-up taunt; true when the recovering
   * attack (37) started. A latched press keeps the get-up advancing until the entry sample.
   */
  readonly recoveringAttack?: (w: Wrestler, match: Match) => boolean;
  readonly gettingUpTaunt?: (w: Wrestler, match: Match) => boolean;
  readonly awaitsCounterContact?: (w: Wrestler, match: Match) => boolean;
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
  playback: RecoveryPlayback | null;
  remainingPhases: RecoveryPhase[];
  syntheticLying: SyntheticLying | null;
}

interface RecoveryPhase {
  readonly player: AnimationPlayer;
  readonly playback: RecoveryPlayback;
}

type RecoveryPhases = [RecoveryPhase, ...RecoveryPhase[]];

interface SyntheticLying {
  readonly outgoing: AnimationPlayer;
  readonly player: AnimationPlayer;
  readonly endCode: number;
  readonly yaw: number;
  readonly endpoint: Vec2;
}

/** Blueprint §7: states own transitions; clocks tick later in the wrestler's timer region. */
export class Recovery {
  private readonly active = new WeakMap<Wrestler, RecoveryInstance>();
  private readonly processedAt = new WeakMap<Wrestler, number>();
  private readonly prepared = new WeakMap<Wrestler, { state: 79 | 153; players: RecoveryPhases }>();
  private readonly reversedClips = new Map<number, AnimationClip>();
  private readonly syntheticLying = new WeakMap<Wrestler, SyntheticLying>();
  private readonly syntheticFallback = new WeakMap<Wrestler, Extract<LyingFit, { fallback: string }>["fallback"]>();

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

  ignoredWallId(w: Wrestler): number | null { return this.active.get(w)?.playback?.ignoreWallId ?? null; }

  syntheticLyingFallback(w: Wrestler) { return this.syntheticFallback.get(w) ?? null; }

  /** Sample the outgoing player once. The next actual lying entry owns the correction. */
  prepareSyntheticLying(w: Wrestler): boolean {
    this.syntheticLying.delete(w);
    this.syntheticFallback.delete(w);
    const body = w.body, outgoing = body?.animation;
    const definitions = this.options.syntheticLyingCandidates?.();
    if (!definitions) return false;
    const pelvis = outgoing?.localChannels()?.rotations[0];
    if (!body || !outgoing || !pelvis) {
      this.syntheticFallback.set(w, "source channels");
      return false;
    }
    const candidates = definitions.flatMap(candidate => {
      try {
        const clip = this.options.clips.get(candidate.file);
        return [{ ...candidate, pelvis: clip.localChannels?.[0]?.rotations[0] }];
      } catch {
        return [];
      }
    });
    const fit = fitLyingPose(pelvis, candidates, w.posture);
    if ("fallback" in fit) {
      this.syntheticFallback.set(w, fit.fallback);
      return false;
    }
    const player = this.player({ file: fit.candidate.file, loop: true, rootMotion: false });
    this.syntheticLying.set(w, { outgoing, player, endCode: fit.candidate.endCode, yaw: fit.yaw, endpoint: body.pelvis });
    return true;
  }

  private enter(w: Wrestler, match: Match): void {
    if (!w.body) throw new Error("Recovery states require a body");
    const synthetic = this.syntheticLying.get(w);
    this.syntheticLying.delete(w);
    const instance: RecoveryInstance = {
      gap: null, stun: null, animationReady: false, timerReady: false,
      entrySuccessPending: false, knockedFlat: w.prevState === 46 || w.prevState === 47,
      playback: null, remainingPhases: [],
      syntheticLying: w.state === 49 && synthetic?.outgoing === w.body.animation ? synthetic : null,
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
      const synthetic = instance.syntheticLying;
      if (synthetic) {
        w.body!.yaw += synthetic.yaw;
        w.setEndPosture(synthetic.endCode);
        this.play(w, synthetic.player);
        w.body!.rebasePelvis(synthetic.endpoint);
        instance.syntheticLying = null;
      } else {
        const playback = this.options.lyingPlayback(w, match);
        if (!playback) return this.missing(w, instance, "lying animation", match);
        this.play(w, this.player(playback));
      }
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
      const [first, ...remaining] = players;
      this.play(w, first.player);
      instance.playback = first.playback;
      instance.remainingPhases = remaining;
      instance.animationReady = true;
    }
    instance.gap = null;
    return true;
  }

  private stunned(w: Wrestler, match: Match): void {
    const instance = this.instance(w);
    if (!this.initializeStun(w, instance, match)) return;
    if (w.step === 0 && this.options.timers.snapshot(w).stun === 0
      && (w.state === STATE.TREE_OF_WOE || !this.options.awaitsCounterContact?.(w, match))) {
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
    if (w.state === 79 && this.options.recoveringAttack?.(w, match)) return;
    if (w.state === 79 && this.options.gettingUpTaunt?.(w, match)) return;
    if (this.advance(w, match, instance.playback)) this.finish(w, match, instance.remainingPhases.shift());
  }

  private recoveryPlayers(w: Wrestler, state: 79 | 153, instance: RecoveryInstance, match: Match): RecoveryPhases | null {
    const playback = this.options.recoveryPlayback(w, state, match);
    if (!playback) { this.missing(w, instance, "recovery animation", match); return null; }
    const [first, ...remaining] = "file" in playback ? [playback] : playback;
    // Preflight the whole sequence before leaving the current pose.
    const prepare = (phase: RecoveryPlayback): RecoveryPhase => {
      if (phase.loop) throw new Error("A get-up or mat-roll animation must finish");
      return { player: this.player(phase), playback: phase };
    };
    const players: RecoveryPhases = [prepare(first), ...remaining.map(prepare)];
    if (state === 153 && players.at(-1)!.player.clip.endCode === 0) {
      throw new Error("A mat-roll sequence cannot end directly with animation end code 0");
    }
    return players;
  }

  private player(playback: RecoveryPlayback): AnimationPlayer {
    let clip = this.options.clips.get(playback.file);
    if (playback.reverse) {
      const cached = this.reversedClips.get(playback.file);
      clip = cached ?? reversedClip(clip);
      if (!cached) this.reversedClips.set(playback.file, clip);
    }
    return new AnimationPlayer(clip, playback.loop, playback.rootMotion);
  }

  private play(w: Wrestler, player: AnimationPlayer): void { w.body!.animation = player; w.frame = 0; }

  private advance(w: Wrestler, match: Match, playback?: RecoveryPlayback | null): boolean {
    if (this.processedAt.get(w) === match.tick) return false;
    this.processedAt.set(w, match.tick);
    const body = w.body!, player = body.animation!;
    body.previousPosition = { ...body.position }; body.previousYaw = body.yaw;
    const delta = rotate(player.advance(), body.yaw);
    body.position.x += delta.x; body.position.z += delta.z;
    if (playback?.travel) {
      const travel = rotate({ x: playback.travel[player.elapsed - 1] ?? 0, y: 0, z: 0 }, body.yaw);
      body.position.x += travel.x; body.position.z += travel.z;
    }
    w.frame = player.frame;
    return player.done;
  }

  private finish(w: Wrestler, match: Match, following?: RecoveryPhase): void {
    const body = w.body!, clip = body.animation!.clip;
    const next = following ? w.state : endState(clip.endCode);
    if (!following) {
      if (next === w.state) throw new Error("A recovery animation must end in another leaf");
      if (match.states.get(next).paired) throw new Error("Recovery completion requires an unpaired destination");
    }
    const pelvis = following ? body.pelvis : null;
    body.yaw += clip.endTurn;
    body.loc.applyCode(clip.locationCode ?? 0, body.position);
    w.setEndPosture(clip.endCode);
    if (following) {
      body.yaw += following.playback.turn ?? 0;
      match.setState(w, next, w.step + 1);
      this.play(w, following.player);
      this.instance(w).playback = following.playback;
      if (pelvis && (following.playback.turn || following.playback.rebase)) body.rebasePelvis(pelvis);
    } else match.setState(w, next);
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
