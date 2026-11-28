/**
 * Singles Match Director. Teaching focus: one authority for the bell, official
 * counts, clock and result, fed only by committed engine facts and published
 * after each successful 30 Hz update.
 * File: src/game/combat/director/MatchDirector.ts
 *
 * MATCH-DIRECTOR-SPEC §§1–5 (DIR-D1–D8). Mat owns cover validity, animation,
 * kick-out, wrench damage, escapes, tap-out and rope breaks; the host owns
 * input leases, fixed-update delivery, rendering and audio.
 *
 * Host loop for one update:
 *   const bell = director.willRingBell();   // rearm devices before a delayed bell
 *   try { match.update(); publish(director.commit()); }
 *   catch (error) { publish(director.fail(error)); }
 */
import type { Engagement } from "../Engagement";
import type { DirectedMatchHooks, Match, MatchGate } from "../Match";
import { OPEN_MATCH_GATE } from "../Match";
import type { MatDefeat } from "../mat";
import type { RefereeCount } from "../matRules";
import { LOCATION } from "../location";
import { STATE } from "../types";
import type { Wrestler } from "../Wrestler";
import { classifySurface, countOutSnapshot, countOutStep, INITIAL_COUNT_OUT, stableSurface } from "./countOut";
import type { CountOutState, StableSurface, SurfaceClass } from "./countOut";
import { INITIAL_REFEREE, refereeCall, refereeReconcile, refereeSnapshot } from "./referee";
import type { LivePin, PinCountCue, RefereeState } from "./referee";
import { DEFAULT_START, formatClock, STANDARD_SINGLES, timeLimitTicks, validateRules, validateStartOptions } from "./rules";
import type {
  DirectorCue, DirectorHalt, DirectorPhase, DirectorPublication, DirectorSnapshot, MatchResult, MatchRules,
  MatchStartOptions, ParticipantIndex,
} from "./types";

/** Read-only queries the host wires from its runtime. */
export interface DirectorPorts {
  /** Committed `CombatCondition.snapshot(w).ko`. */
  readonly ko: (w: Wrestler) => boolean;
  /** The runtime's first named gap this update (e.g. `StrikePreview.namedGap()`), or null. */
  readonly namedGap?: () => unknown;
  /** Mat's public pin phase (`Mat.pinSnapshot(receiver)?.phase`). Defaults to "hold". */
  readonly pinPhase?: (receiver: Wrestler) => LivePin["phase"] | null;
  /** Slot 235 resolved and its clip/pose channels verified for this winner. */
  readonly winnerTauntReady?: (winner: Wrestler) => boolean;
}

export interface MatchDirectorOptions {
  readonly rules?: MatchRules;
  readonly start?: MatchStartOptions;
  /** Run generation stamped on every cue (Reset/Rematch creates a new Director). */
  readonly generation?: number;
  readonly ports: DirectorPorts;
}

interface DirectorState {
  readonly phase: DirectorPhase;
  readonly preBellCompleted: number;
  readonly elapsed: number;
  readonly referee: RefereeState;
  readonly countOut: CountOutState;
  readonly perch: readonly [StableSurface | null, StableSurface | null];
  readonly result: MatchResult | null;
  readonly halt: DirectorHalt | null;
  readonly lastTick: number | null;
  /** The immediate bell rang at launch and is published with the first update. */
  readonly bellPending: boolean;
}

interface StagedCue {
  readonly cue: DirectorCue;
  /** Emitted only when its finish commits (count 3, count-out limit). */
  readonly decisiveFor: MatchResult["kind"] | null;
}

interface Staging {
  readonly tick: number;
  readonly koBefore: readonly [boolean, boolean];
  readonly defeats: MatDefeat[];
  readonly cues: StagedCue[];
  halt: DirectorHalt | null;
}

const CLOSED_GATE: MatchGate = Object.freeze({ input: false, regions: false });
const CUE_ORDER: Readonly<Record<DirectorCue["kind"], number>> = Object.freeze({ bell: 0, pin_count: 1, outside_count: 2, result: 3 });

function cueKey(cue: DirectorCue): string {
  const sequence = "sequence" in cue ? cue.sequence : 0;
  const count = "count" in cue ? cue.count : 0;
  return `${cue.generation}|${cue.tick}|${cue.kind}|${sequence}|${count}`;
}

function publication(snapshot: DirectorSnapshot, cues: readonly DirectorCue[]): DirectorPublication {
  return Object.freeze({ snapshot, cues: Object.freeze([...cues]) });
}

/**
 * One Director per run. Install `hooks` as `MatchOptions.director`, and the
 * Mat adapters (`refereeCount`, `onDefeat`, `pinAllowed`, `submissionAllowed`,
 * `ropeBreakEnabled`) as the matching `MatOptions` fields.
 */
export class MatchDirector {
  readonly rules: MatchRules;
  readonly start: MatchStartOptions;
  readonly generation: number;
  readonly hooks: DirectedMatchHooks;
  private readonly ports: DirectorPorts;
  private readonly limitTicks: number | null;
  private readonly engagementIds = new WeakMap<Engagement, number>();
  private readonly emitted = new Set<string>();
  private nextEngagementId = 1;
  private match: Match | null = null;
  private participants: readonly [Wrestler, Wrestler] | null = null;
  private committed: DirectorState;
  private work: { -readonly [K in keyof DirectorState]: DirectorState[K] } | null = null;
  private staging: Staging | null = null;
  private published: DirectorPublication;

  constructor(options: MatchDirectorOptions) {
    this.rules = validateRules(options.rules ?? STANDARD_SINGLES);
    this.start = validateStartOptions(options.start ?? DEFAULT_START);
    this.generation = options.generation ?? 0;
    if (!Number.isInteger(this.generation) || this.generation < 0) throw new RangeError("Generation must be a nonnegative integer");
    this.ports = options.ports;
    this.limitTicks = timeLimitTicks(this.rules);
    this.committed = Object.freeze({
      phase: "pre_bell", preBellCompleted: 0, elapsed: 0, referee: INITIAL_REFEREE, countOut: INITIAL_COUNT_OUT,
      perch: Object.freeze([null, null] as const), result: null, halt: null, lastTick: null, bellPending: false,
    });
    this.published = publication(this.snapshotOf(this.committed), []);
    this.hooks = Object.freeze({
      beforeWrestlers: (match: Match) => this.beforeWrestlers(match),
      afterWrestlers: (match: Match) => this.afterWrestlers(match),
      gate: (match: Match) => this.gate(match),
    });
  }

  // ---- Mat adapters -------------------------------------------------------

  /** `MatOptions.refereeCount`: the official count for an eligible receiver hold update. */
  readonly refereeCount = (actor: Wrestler, receiver: Wrestler, match: Match, holdOrdinal?: number): RefereeCount => {
    const work = this.work, staging = this.staging;
    if (!work || !staging || work.phase !== "active" || match !== this.match) return 0;
    const engagement = receiver.engagement;
    if (!engagement || !this.isParticipant(actor) || !this.isParticipant(receiver) || !this.fallEligible(actor, receiver, "pinfall")) return 0;
    const result = refereeCall(work.referee, {
      engagementId: this.engagementId(engagement), actor: actor.index as ParticipantIndex,
      receiver: receiver.index as ParticipantIndex, tick: match.tick, ordinal: holdOrdinal ?? 0,
    });
    work.referee = result.state;
    if (result.cue) this.stagePinCue(result.cue);
    return result.count;
  };

  /** `MatOptions.onDefeat`: collected in order; arbitration happens after both turns. */
  readonly onDefeat = (outcome: MatDefeat, match: Match): void => {
    if (!this.staging || this.work?.phase !== "active" || match !== this.match) return;
    this.staging.defeats.push(outcome);
  };

  /** `MatOptions.pinAllowed`: pinfall enabled and both wrestlers in the ring area. */
  readonly pinAllowed = (actor: Wrestler, receiver: Wrestler, _match: Match): boolean => this.fallEligible(actor, receiver, "pinfall");

  /** `MatOptions.submissionAllowed`: submission enabled and both wrestlers in the ring area. */
  readonly submissionAllowed = (actor: Wrestler, receiver: Wrestler, _match: Match): boolean =>
    this.fallEligible(actor, receiver, "submission");

  /** `MatOptions.ropeBreakEnabled`. */
  readonly ropeBreakEnabled = (): boolean => this.rules.ropeBreak;

  // ---- Host lifecycle -----------------------------------------------------

  /**
   * Validate the singles start and, for an immediate bell, release both
   * wrestlers into state 1 before the first turn. The bell cue publishes with
   * the first completed active update.
   */
  launch(match: Match): void {
    if (this.match) throw new Error("A Match Director runs one match");
    const wrestlers = match.wrestlers;
    if (wrestlers.length !== 2 || wrestlers[0].index !== 0 || wrestlers[1].index !== 1) {
      throw new Error("A singles run requires exactly two indexed participants");
    }
    for (const w of wrestlers) {
      if (!w.body) throw new Error(`Participant ${w.index} has no body`);
      if (w.engagement || w.state !== STATE.PRE_BELL) throw new Error(`Participant ${w.index} must start unpaired in state 0`);
      if (classifySurface(w.body.loc.bits, null) === "unsupported") throw new Error(`Participant ${w.index} starts on an unsupported surface`);
    }
    if (match.tick !== 0) throw new Error("Launch the Director before the first update");
    this.match = match;
    this.participants = [wrestlers[0], wrestlers[1]];
    const perch = Object.freeze([stableSurface(wrestlers[0].body!.loc.bits), stableSurface(wrestlers[1].body!.loc.bits)] as const);
    if (this.start.preBellUpdates === 0) {
      for (const w of this.participants) match.setState(w, STATE.STANDING);
      this.committed = Object.freeze({ ...this.committed, phase: "active", perch, bellPending: true });
    } else {
      this.committed = Object.freeze({ ...this.committed, perch });
    }
    this.published = publication(this.snapshotOf(this.committed), []);
  }

  /** True when the next update's `beforeWrestlers` rings a delayed bell (host rearms input first). */
  willRingBell(): boolean {
    return this.match !== null && this.committed.phase === "pre_bell" && this.committed.preBellCompleted >= this.start.preBellUpdates;
  }

  /**
   * Publish the update that just returned successfully. A named gap found now
   * still suppresses this update's result and cues.
   */
  commit(): DirectorPublication {
    const work = this.work, staging = this.staging;
    if (!work || !staging) return publication(this.published.snapshot, []);
    this.work = null;
    this.staging = null;
    if (!staging.halt) {
      const gap = this.ports.namedGap?.() ?? null;
      if (gap !== null && gap !== undefined) staging.halt = Object.freeze({ kind: "gap", tick: staging.tick, gap });
    }
    let cues: DirectorCue[] = [];
    if (staging.halt) {
      work.phase = "halted";
      work.halt = staging.halt;
      work.result = null;
    } else {
      cues = staging.cues
        .filter(entry => entry.decisiveFor === null || entry.decisiveFor === work.result?.kind)
        .map(entry => entry.cue);
      if (work.result) work.phase = this.presentationEligible(work.result) ? "ending" : "finished";
      work.bellPending = false;
    }
    cues = cues
      .map((cue, order) => ({ cue, order }))
      .sort((a, b) => CUE_ORDER[a.cue.kind] - CUE_ORDER[b.cue.kind] || a.order - b.order)
      .map(entry => entry.cue)
      .filter(cue => {
        const key = cueKey(cue);
        if (this.emitted.has(key)) return false;
        this.emitted.add(key);
        return true;
      });
    this.committed = Object.freeze({ ...work });
    this.published = publication(this.snapshotOf(this.committed), cues);
    return this.published;
  }

  /**
   * The update threw. Discard its staged work and cues, keep the last
   * published counters and freeze with the failure diagnostic. The partially
   * executed tick is never retried.
   */
  fail(error: unknown): DirectorPublication {
    const tick = this.staging?.tick ?? this.match?.tick ?? 0;
    this.work = null;
    this.staging = null;
    const halt: DirectorHalt = Object.freeze({ kind: "error", tick, error: error instanceof Error ? error.message : String(error) });
    this.committed = Object.freeze({ ...this.committed, phase: "halted", halt, result: null });
    this.published = publication(this.snapshotOf(this.committed), []);
    return this.published;
  }

  /** `ending` → `finished` once the detached winner presentation ends. */
  settle(): void {
    if (this.committed.phase !== "ending") return;
    this.committed = Object.freeze({ ...this.committed, phase: "finished" });
    this.published = publication(this.snapshotOf(this.committed), []);
  }

  /** The winner index for a pending slot-235 presentation, or null. */
  winnerPresentation(): ParticipantIndex | null {
    return this.committed.phase === "ending" ? this.committed.result?.winner ?? null : null;
  }

  get phase(): DirectorPhase { return this.committed.phase; }
  get result(): MatchResult | null { return this.committed.result; }

  /** The last published, deep-frozen snapshot. */
  snapshot(): DirectorSnapshot { return this.published.snapshot; }
  /** The last publication (snapshot and that update's cues). */
  publication(): DirectorPublication { return this.published; }

  // ---- Match hooks --------------------------------------------------------

  private beforeWrestlers(match: Match): void {
    if (match !== this.match || !this.participants) throw new Error("Launch the Match Director before updating its match");
    if (this.committed.phase !== "pre_bell" && this.committed.phase !== "active") {
      throw new Error(`A directed match accepts no update in phase ${this.committed.phase}`);
    }
    const work = { ...this.committed };
    const staging: Staging = {
      tick: match.tick,
      koBefore: [this.ports.ko(this.participants[0]), this.ports.ko(this.participants[1])],
      defeats: [],
      cues: [],
      halt: null,
    };
    this.work = work;
    this.staging = staging;
    if (work.phase === "pre_bell" && work.preBellCompleted >= this.start.preBellUpdates) {
      // Delayed bell: clear the pre-bell buffers, open the match this update.
      for (const w of this.participants) {
        match.setState(w, STATE.STANDING);
        w.resetInput();
      }
      work.phase = "active";
      this.stageCue({ kind: "bell", generation: this.generation, tick: match.tick }, null);
    } else if (work.bellPending) {
      this.stageCue({ kind: "bell", generation: this.generation, tick: match.tick }, null);
    }
  }

  private gate(match: Match): MatchGate {
    return match === this.match && this.work?.phase === "pre_bell" ? CLOSED_GATE : OPEN_MATCH_GATE;
  }

  private afterWrestlers(match: Match): void {
    const work = this.work, staging = this.staging, participants = this.participants;
    if (!work || !staging || !participants || match !== this.match) return;
    work.lastTick = staging.tick;
    if (work.phase === "pre_bell") {
      work.preBellCompleted++;
      return;
    }
    const tick = staging.tick;

    // §3: live cancellation discards a same-tick increment.
    const reconcile = refereeReconcile(work.referee, this.livePin(match), tick);
    work.referee = reconcile.state;
    if (reconcile.cancelled && reconcile.discardCountOnTick) {
      const { sequence } = reconcile.cancelled;
      staging.cues.splice(0, staging.cues.length, ...staging.cues.filter(entry =>
        !(entry.cue.kind === "pin_count" && entry.cue.sequence === sequence && entry.cue.tick === tick)));
    }

    // §4: committed surfaces at the end of the update, perch inheriting its origin.
    const perch: [StableSurface | null, StableSurface | null] = [work.perch[0], work.perch[1]];
    const classes = participants.map((w, i) => {
      const bits = w.body!.loc.bits;
      const stable = stableSurface(bits);
      if (stable) perch[i] = stable;
      return classifySurface(bits, perch[i]);
    }) as [SurfaceClass, SurfaceClass];
    work.perch = Object.freeze(perch);
    const unsupported = classes.indexOf("unsupported");
    const countOut = unsupported >= 0
      ? { state: work.countOut, warning: null, decision: null }
      : countOutStep(work.countOut, [classes[0] === "outside", classes[1] === "outside"], this.rules.countOut);
    work.countOut = countOut.state;
    if (countOut.warning !== null) {
      this.stageCue({
        kind: "outside_count", generation: this.generation, tick, count: countOut.warning, sequence: countOut.state.sequence,
      }, countOut.warning >= this.rules.countOut.limit ? "count_out" : null);
    }

    const koAfter = [this.ports.ko(participants[0]), this.ports.ko(participants[1])];
    work.elapsed++;

    // §5 precedence: named gap, unsupported surface, pinfall, submission, KO, count-out, time limit.
    const gap = this.ports.namedGap?.() ?? null;
    if (gap !== null && gap !== undefined) {
      staging.halt = Object.freeze({ kind: "gap", tick, gap });
      return;
    }
    if (unsupported >= 0) {
      staging.halt = Object.freeze({
        kind: "unsupported_location", tick, index: unsupported as ParticipantIndex, bits: participants[unsupported].body!.loc.bits,
      });
      return;
    }
    const result = this.arbitrate(tick, work.elapsed, koAfter, staging, countOut.decision);
    if (result) {
      work.result = result;
      this.stageCue({ kind: "result", generation: this.generation, tick, result }, null);
    }
  }

  private arbitrate(tick: number, elapsed: number, koAfter: readonly boolean[], staging: Staging,
    countOut: ReturnType<typeof countOutStep>["decision"]): MatchResult | null {
    const finish = (kind: MatchResult["kind"], winner: ParticipantIndex | null, drawReason: MatchResult["drawReason"]): MatchResult =>
      Object.freeze({ kind, winner, loser: winner === null ? null : (1 - winner) as ParticipantIndex, drawReason, tick, elapsedActiveTicks: elapsed });
    for (const kind of ["pinfall", "submission"] as const) {
      if (!this.rules[kind]) continue;
      const defeat = staging.defeats.find(event => event.kind === kind && this.validDefeat(event, tick));
      if (defeat) return finish(kind, defeat.winner.index as ParticipantIndex, null);
    }
    if (this.rules.ko) {
      const fresh = [0, 1].filter(i => koAfter[i] && !staging.koBefore[i]);
      if (fresh.length === 2) return finish("ko", null, "double_ko");
      if (fresh.length === 1) return finish("ko", (1 - fresh[0]) as ParticipantIndex, null);
    }
    if (countOut) return countOut.kind === "double" ? finish("count_out", null, "double_count_out") : finish("count_out", countOut.winner, null);
    if (this.limitTicks !== null && elapsed === this.limitTicks) return finish("time_limit", null, "time_limit");
    return null;
  }

  // ---- Helpers ------------------------------------------------------------

  private validDefeat(event: MatDefeat, tick: number): boolean {
    const [a, b] = this.participants!;
    const pair = event.engagement;
    return event.tick === tick && event.winner !== event.loser
      && (event.winner === a || event.winner === b) && (event.loser === a || event.loser === b)
      && (pair.a === event.winner || pair.b === event.winner) && (pair.a === event.loser || pair.b === event.loser);
  }

  private fallEligible(actor: Wrestler, receiver: Wrestler, kind: "pinfall" | "submission"): boolean {
    return this.rules[kind] && this.inRingArea(actor) && this.inRingArea(receiver);
  }

  /** §1/§4: the eligible-fall surface test (ring and installed AREA_7 placements). */
  private inRingArea(w: Wrestler): boolean {
    if (!w.body || !this.isParticipant(w)) return false;
    const origin = (this.work ?? this.committed).perch[w.index];
    return classifySurface(w.body.loc.bits, origin) === "inside" && w.body.loc.bits !== LOCATION.TURNBUCKLE;
  }

  private isParticipant(w: Wrestler): boolean {
    return this.participants !== null && this.participants[w.index] === w;
  }

  private livePin(match: Match): LivePin | null {
    for (const pair of match.engagements) {
      const { actor, receiver } = pair;
      const cover = (actor.state === STATE.PIN_ACTOR && receiver.state === STATE.PIN_RECEIVER)
        || (actor.state === STATE.PIN_HOLD_ACTOR && receiver.state === STATE.PIN_HOLD_RECEIVER);
      if (!cover || !this.isParticipant(actor) || !this.isParticipant(receiver)) continue;
      const phase = this.ports.pinPhase ? this.ports.pinPhase(receiver) : "hold";
      if (!phase) continue;
      return { engagementId: this.engagementId(pair), actor: actor.index as ParticipantIndex, receiver: receiver.index as ParticipantIndex, phase };
    }
    return null;
  }

  private engagementId(pair: Engagement): number {
    let id = this.engagementIds.get(pair);
    if (id === undefined) {
      id = this.nextEngagementId++;
      this.engagementIds.set(pair, id);
    }
    return id;
  }

  private stagePinCue(cue: PinCountCue): void {
    this.stageCue({
      kind: "pin_count", generation: this.generation, tick: cue.tick, count: cue.count, sequence: cue.sequence,
      actorIndex: cue.actorIndex, targetIndex: cue.targetIndex,
    }, cue.count === 3 ? "pinfall" : null);
  }

  private stageCue(cue: DirectorCue, decisiveFor: MatchResult["kind"] | null): void {
    const staging = this.staging;
    if (!staging) return;
    const key = cueKey(cue);
    if (staging.cues.some(entry => cueKey(entry.cue) === key)) return;
    staging.cues.push({ cue: Object.freeze(cue), decisiveFor });
  }

  private presentationEligible(result: MatchResult): boolean {
    if (!this.start.winnerTaunt || result.winner === null || !this.participants) return false;
    const winner = this.participants[result.winner];
    return Boolean(winner.body && !winner.engagement && winner.state === STATE.STANDING
      && winner.body.loc.bits === LOCATION.RING && this.ports.winnerTauntReady?.(winner));
  }

  /** Every nested value is already frozen (rules, start, referee, count-out, result, halt). */
  private snapshotOf(state: DirectorState): DirectorSnapshot {
    return Object.freeze({
      generation: this.generation,
      phase: state.phase,
      rules: this.rules,
      start: this.start,
      preBellCompleted: state.preBellCompleted,
      elapsedActiveTicks: state.elapsed,
      clock: formatClock(state.elapsed),
      remainingActiveTicks: this.limitTicks === null ? null : Math.max(0, this.limitTicks - state.elapsed),
      referee: refereeSnapshot(state.referee),
      countOut: countOutSnapshot(state.countOut, this.rules.countOut),
      result: state.result,
      halt: state.halt,
      lastTick: state.lastTick,
    });
  }
}
