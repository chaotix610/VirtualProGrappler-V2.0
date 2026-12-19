/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/Wrestler.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Engagement } from "./Engagement";
import type { ControlHooks, RegionHooks } from "./hooks";
import { InputHistory, UNCONNECTED_PAD, neutralInputWords } from "./input/inputWords";
import type { InputWords, PadSource } from "./input/inputWords";
import { STATE } from "./types";
import type { StateId } from "./types";
import { Body } from "./body";
import type { BodySetup } from "./body";
import type { Profile, ResolvedMoveset } from "../../data/combat/types";
import type { StrikeReaction } from "./reactions";
import { endPosture } from "./reactionRules";
import type { EndPosture } from "./reactionRules";

export interface WrestlerOptions {
  readonly source?: PadSource;
  readonly control?: ControlHooks;
  readonly regions?: RegionHooks;
  readonly state?: StateId;
  readonly body?: BodySetup;
  readonly profile?: Profile;
  readonly moveset?: ResolvedMoveset;
}

export class Wrestler {
  private currentState: StateId;
  private currentStep = 0;
  private currentPad = neutralInputWords();
  private revision = 0;
  prevState: StateId;
  prevStep = 0;
  frame = 0;
  engagement: Engagement | null = null;
  ranThisUpdate = false;
  rerun = false;
  strikeReaction: StrikeReaction | null = null;
  hasWeapon = false;
  runningGrappleAttempt = false;
  // UNVERIFIED: MOVE-SYSTEM §10.2: the hit-count reset is untraced; retain the capped count.
  strikeHitCount = 0;
  private currentPosture: EndPosture = Object.freeze({lying:false,faceDown:false,sitting:false});
  lastEndCode: number | null = null;
  readonly input = new InputHistory();
  readonly source: PadSource;
  readonly control: ControlHooks;
  readonly regions: RegionHooks;
  readonly body: Body | null;
  readonly profile: Profile | null;
  readonly moveset: ResolvedMoveset | null;

  constructor(readonly index: number, options: WrestlerOptions = {}) {
    this.currentState = options.state ?? STATE.PRE_BELL;
    this.prevState = this.currentState;
    this.source = options.source ?? UNCONNECTED_PAD;
    this.control = options.control ?? { kind: "human" };
    this.regions = options.regions ?? {};
    this.body = options.body ? new Body(options.body) : null;
    this.profile = options.profile ?? null;
    this.moveset = options.moveset ?? null;
  }

  get state(): StateId { return this.currentState; }
  get step(): number { return this.currentStep; }
  get pad(): InputWords { return this.currentPad; }
  get stateRevision(): number { return this.revision; }
  get posture(): EndPosture { return this.currentPosture; }
  set posture(posture: EndPosture) {
    this.currentPosture = posture;
    this.lastEndCode = null; // An explicit posture override has no authored end code.
  }

  setEndPosture(code: number): void {
    this.posture = Object.freeze(endPosture(code));
    this.lastEndCode = code;
  }

  /** @internal Match is the transition owner. Same-leaf changes are steps, not re-entry. */
  commitState(state: StateId, step: number): void {
    if (state !== this.currentState) {
      this.prevState = this.currentState;
      this.prevStep = this.currentStep;
      this.currentState = state;
      this.frame = 0;
      this.revision++;
    }
    this.currentStep = step;
  }

  resetInput(): void {
    this.input.reset();
    this.currentPad = neutralInputWords();
  }

  /** @internal Only the normal player turn samples input; reruns reuse it. */
  sampleInput(): void { this.currentPad = this.input.sample(this.source.sample()); }
}
