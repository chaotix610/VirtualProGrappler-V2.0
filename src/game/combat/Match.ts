/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/Match.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { Engagement } from "./Engagement";
import type { EngagementKind } from "./Engagement";
import type { AnimationHooks, DirectorHooks } from "./hooks";
import { EMPTY_PAD } from "./input/inputWords";
import { SeededRng } from "./rng";
import { StateRegistry } from "./stateRegistry";
import type { StateId } from "./types";
import { Wrestler } from "./Wrestler";
import type { WrestlerOptions } from "./Wrestler";
import type { StrikeReaction } from "./reactions";

/**
 * MATCH-DIRECTOR-SPEC §2: what one update admits. Undirected matches always
 * run with both open; a directed pre-bell hold closes both.
 */
export interface MatchGate {
  /** False: skip CPU writers and sample one neutral pad word per wrestler. */
  readonly input: boolean;
  /** False: skip the Spirit, condition and timer regions. */
  readonly regions: boolean;
}

export const OPEN_MATCH_GATE: MatchGate = Object.freeze({ input: true, regions: true });

/**
 * Director hooks plus the optional directed gate. `gate` is read once per
 * update, immediately after `beforeWrestlers`, so a bell rung there opens the
 * same update. Omitting it keeps the undirected behavior exactly.
 */
export interface DirectedMatchHooks extends DirectorHooks {
  gate?(match: Match): MatchGate;
}

export interface MatchOptions {
  seed: bigint;
  states?: StateRegistry;
  director?: DirectedMatchHooks;
  animation?: AnimationHooks;
}

/** One update = one 30 Hz logic tick. No renderer, devices, CSVs or wall-clock reads. */
export class Match {
  readonly rng: SeededRng;
  readonly states: StateRegistry;
  private players: Wrestler[] = [];
  private pairs: Engagement[] = [];
  private readonly director: DirectedMatchHooks;
  private readonly animation: AnimationHooks;
  private currentGate: MatchGate = OPEN_MATCH_GATE;
  private updating = false;
  private inPlayerPass = false;
  private startingPlayer = 0;
  private completedUpdates = 0;
  private turns: number[] = [];

  constructor(options: MatchOptions) {
    this.rng = new SeededRng(options.seed);
    this.states = options.states ?? new StateRegistry();
    this.director = options.director ?? {};
    this.animation = options.animation ?? {};
  }

  get wrestlers(): readonly Wrestler[] { return this.players; }
  get engagements(): readonly Engagement[] { return this.pairs; }
  get tick(): number { return this.completedUpdates; }
  get start(): number { return this.startingPlayer; }
  get lastTurnOrder(): readonly number[] { return this.turns; }
  /** The gate admitted by the current (or last) update. */
  get gate(): MatchGate { return this.currentGate; }

  addWrestler(options: WrestlerOptions = {}): Wrestler {
    if (this.inPlayerPass) throw new Error("Roster changes belong to setup/director hooks, not a player turn");
    const wrestler = new Wrestler(this.players.length, options);
    if (this.states.get(wrestler.state).paired) throw new Error("Enter paired leaves through pair()");
    this.players.push(wrestler);
    this.states.enterInitial(wrestler, this);
    return wrestler;
  }

  setState(wrestler: Wrestler, next: StateId, step = 0): void {
    this.assertMember(wrestler);
    this.assertStep(step);
    const definition = this.states.get(next);
    if (wrestler.engagement && next !== wrestler.state) throw new Error("Only the engagement may change a paired leaf");
    if (!wrestler.engagement && definition.paired) throw new Error("Enter paired leaves through pair()");
    const transition = this.states.prepare(wrestler, next);
    transition.exit(this);
    wrestler.commitState(next, step);
    transition.enter(this);
  }

  pair(kind: EngagementKind, a: Wrestler, stateA: StateId, b: Wrestler, stateB: StateId, existing?: Engagement): Engagement {
    this.assertMember(a);
    this.assertMember(b);
    if (a === b) throw new Error("An engagement requires two distinct wrestlers");
    if (!this.states.get(stateA).paired || !this.states.get(stateB).paired) throw new Error("Pair destinations must be paired leaves");
    if (existing && (!this.pairs.includes(existing) || ![existing.a, existing.b].includes(a) || ![existing.a, existing.b].includes(b))) {
      throw new Error("Cannot reuse another engagement");
    }
    if ((a.engagement && a.engagement !== existing) || (b.engagement && b.engagement !== existing)) {
      throw new Error("Release an existing engagement before creating another");
    }
    const engagement = existing ?? new Engagement(kind, a, b);
    const transitions = [this.states.prepare(a, stateA), this.states.prepare(b, stateB)];
    for (const transition of transitions) transition.exit(this);
    engagement.kind = kind;
    engagement.attacker = a;
    engagement.defender = b;
    engagement.resetBoundary(this.inPlayerPass ? this.tick : -1);
    a.engagement = b.engagement = engagement;
    a.commitState(stateA, 0);
    b.commitState(stateB, 0);
    if (!existing) this.pairs.push(engagement);
    // Both ids and ownership are visible to either enter hook: no half-created pair.
    for (const transition of transitions) transition.enter(this);
    return engagement;
  }

  release(engagement: Engagement, actorNext: StateId, receiverNext: StateId): void {
    if (!this.pairs.includes(engagement)) throw new Error("Engagement is not active");
    if (this.states.get(actorNext).paired || this.states.get(receiverNext).paired) throw new Error("Release destinations must be unpaired");
    const members = [engagement.actor, engagement.receiver];
    const states = [actorNext, receiverNext];
    const transitions = members.map((member, index) => this.states.prepare(member, states[index]));
    for (const transition of transitions) transition.exit(this);
    engagement.resetBoundary();
    this.pairs = this.pairs.filter(pair => pair !== engagement);
    members.forEach((member, index) => {
      member.engagement = null;
      member.commitState(states[index], 0);
    });
    for (const transition of transitions) transition.enter(this);
  }

  /** MOVEMENT §4.6; approved collision exception to Blueprint §1.7 ownership. */
  collideRunners(a: Wrestler, b: Wrestler): void {
    this.assertMember(a); this.assertMember(b);
    if (a === b || a.engagement || b.engagement) throw new Error("Runner collisions require two unpaired wrestlers");
    if (![3,4].includes(a.state) || ![3,4].includes(b.state)) throw new Error("Both wrestlers must be running");
    const target = this.states.get(5);
    if (target.paired) throw new Error("Runner collision state 5 must be unpaired");
    const transitions = [this.states.prepare(a, 5), this.states.prepare(b, 5)];
    for (const transition of transitions) transition.exit(this);
    a.commitState(5, 0); b.commitState(5, 0);
    for (const transition of transitions) transition.enter(this);
  }

  /** MOVE-SYSTEM §10: approved reaction exception; damage waits for the target's turn. */
  reactToStrike(target: Wrestler, reaction: StrikeReaction, state?: 45 | 53 | 99): void {
    this.assertMember(target); this.assertMember(reaction.attacker);
    if(target===reaction.attacker || target.engagement)throw new Error("Initial strike reactions require a distinct unpaired target");
    // VPG design: DIVES-AND-PINS-SPEC DV-D4. A lying dive hit names state 99 explicitly.
    const next=state ?? (reaction.size==="stagger" ? 53 : 45);
    if(this.states.get(next).paired)throw new Error("Strike reactions must be unpaired");
    target.strikeReaction=reaction;
    this.setState(target,next,0);
  }

  /** The match owns a strike/collision's transition from guard into the block reaction. */
  blockStrike(target: Wrestler): void {
    this.assertMember(target);
    if(target.engagement || ![76,77].includes(target.state))throw new Error("A block reaction requires an unpaired guard");
    if(this.states.get(77).paired)throw new Error("Block state 77 must be unpaired");
    this.setState(target,77,0);
  }

  /** REVERSALS §5: runner collision and guard reaction share the match-owned exception. */
  runnerHitsGuard(runner:Wrestler,guard:Wrestler):void {
    this.assertMember(runner);this.assertMember(guard);
    if(runner===guard || runner.engagement || guard.engagement || ![3,4].includes(runner.state) || ![76,77].includes(guard.state))throw new Error("Expected an unpaired runner and guard");
    if(this.states.get(5).paired || this.states.get(77).paired)throw new Error("Runner/block reactions must be unpaired");
    const transitions=[this.states.prepare(runner,5),this.states.prepare(guard,77)];
    for(const transition of transitions)transition.exit(this);
    runner.commitState(5,0);guard.commitState(77,0);
    for(const transition of transitions)transition.enter(this);
  }

  /** Existing engagements first, actor then receiver; otherwise rotating index order. */
  turnOrder(): readonly Wrestler[] {
    // Rotating the first player prevents index zero from receiving every
    // tie-breaker. Pair actors anchor their engagement in that rotation, then
    // the receiver follows immediately so paired state updates stay adjacent.
    const rotated = [...this.players.slice(this.start), ...this.players.slice(0, this.start)];
    // UNVERIFIED: HFSM-BLUEPRINT §2: No Mercy's within-pair order is untraced;
    // VPG chooses actor first, with engagements anchored in the rotating actor order.
    const pairs = rotated.filter(w => w.engagement?.actor === w).map(w => w.engagement!);
    const paired = new Set(pairs.flatMap(pair => [pair.actor, pair.receiver]));
    return [...pairs.flatMap(pair => [pair.actor, pair.receiver]), ...rotated.filter(w => !paired.has(w))];
  }

  update(): void {
    if (this.updating) throw new Error("Match.update cannot run recursively");
    this.updating = true;
    this.turns = [];
    try {
      // The director gets the first and last word around wrestler turns. A
      // future CPU or match-official system can use these hooks without
      // smuggling a second update loop into individual state handlers.
      this.director.beforeWrestlers?.(this);
      this.currentGate = this.director.gate?.(this) ?? OPEN_MATCH_GATE;
      this.inPlayerPass = true;
      for (const wrestler of this.players) wrestler.ranThisUpdate = false;
      // Snapshot ordering is important: a wrestler may pair another wrestler
      // while acting, but the new pair must not give an already-run player a
      // second turn in this same tick. This is the simulation's turn-order
      // equivalent of iterating over a stable event queue.
      for (const wrestler of this.turnOrder()) this.turn(wrestler);
      const reruns = this.players.filter(wrestler => wrestler.rerun);
      for (const wrestler of reruns) wrestler.rerun = false;
      for (const wrestler of reruns) {
        // UNVERIFIED: HFSM-BLUEPRINT §2: setter/semantics untraced. One extra state
        // pass reuses this tick's words; histories and per-update timers tick once.
        this.turns.push(wrestler.index);
        this.updateState(wrestler);
      }
      this.inPlayerPass = false;
      this.director.afterWrestlers?.(this);
      // Animation sampling is deliberately after rules. A state handler can
      // change pose, position, or engagement during the tick; the renderer
      // should receive one coherent post-rule sample rather than an
      // intermediate pose from halfway through the player pass.
      for (const wrestler of this.players) this.animation.samplePose?.(wrestler, this);
      this.completedUpdates++;
      if (this.players.length) this.startingPlayer = (this.startingPlayer + 1) % this.players.length;
    } finally {
      this.inPlayerPass = false;
      this.updating = false;
    }
  }

  private turn(wrestler: Wrestler): void {
    if (wrestler.ranThisUpdate) return;
    wrestler.ranThisUpdate = true;
    this.turns.push(wrestler.index);
    if (this.currentGate.input) {
      if (wrestler.control.kind === "cpu" && wrestler.state !== 163) wrestler.control.writePad?.(wrestler, this);
      wrestler.sampleInput();
    } else {
      // Directed pre-bell hold: no writer runs and the routed device is not
      // read. One neutral sample keeps the one-sample-per-update history.
      wrestler.resetInput();
      wrestler.input.sample(EMPTY_PAD);
    }
    this.updateState(wrestler);
    if (!this.currentGate.regions) return;
    wrestler.regions.spirit?.(wrestler, this);
    wrestler.regions.condition?.(wrestler, this);
    wrestler.regions.timers?.(wrestler, this);
  }

  private updateState(wrestler: Wrestler): void {
    if (wrestler.engagement) wrestler.engagement.updateMember(wrestler, this);
    else this.states.update(wrestler, this);
  }

  private assertMember(wrestler: Wrestler): void {
    if (this.players[wrestler.index] !== wrestler) throw new Error("Wrestler belongs to another match");
  }

  private assertStep(step: number): void {
    if (!Number.isInteger(step) || step < 0) throw new RangeError("Steps must be nonnegative integers");
  }
}
