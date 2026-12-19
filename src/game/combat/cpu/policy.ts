/**
 * CPU policy and presets. Teaching focus: deterministic, priority-ordered pad
 * decisions with domain-separated private RNG and zero access to live engine
 * objects or hidden combat state.
 * File: src/game/combat/cpu/policy.ts
 *
 * CPU-SPEC M10-02/M10-05 (CPU-D2, CPU-D5, CPU-D6). All values are VPG design.
 */
import { BUTTON } from "../input/buttons";
import { EMPTY_PAD } from "../input/inputWords";
import type { PadSnapshot } from "../input/inputWords";
import type { NavigationGeometry } from "../locomotion";
import { MAT_MASH_INTERVAL } from "../matRules";
import { SeededRng } from "../rng";
import { GRAB_REACH } from "./actions";
import { INITIAL_NAVIGATION_STATE, stepNavigation } from "./navigation";
import type { NavigationState } from "./navigation";
import type { CapabilityCertificate, CpuAction, CpuDifficulty, CpuPerception, CpuPreset } from "./types";

const MASK_64 = (1n << 64n) - 1n;

/** M10-02: domain separation constants for per-wrestler private PCG32 streams. */
export const CPU_SEED_MIX = 0xd1b54a32d192ed03n;
export const CPU_STREAM_BASE = 0x43505500n;

export const DEFAULT_CPU_DIFFICULTY: CpuDifficulty = "normal";
export const TAUNT_COOLDOWN_UPDATES = 90;
export const SAFE_TAUNT_DISTANCE = 220;
export const THREAT_TIMEOUT_UPDATES = 30;
export const MIN_MASH_INTERVAL = MAT_MASH_INTERVAL;
/** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D3. Cap consecutive standing ground strikes per knockdown. */
export const MAX_CONSECUTIVE_GROUND_STRIKES = 2;
/** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D5. Cooldowns and half-pick-up share to prevent ground loops. */
export const PICK_UP_COOLDOWN_UPDATES = 120;
export const ROLLOVER_COOLDOWN_UPDATES = 90;
export const PICK_UP_HALF_SHARE = 250;
export const ROLLOVER_SECONDARY_CHANCE = 100;

/** M10-05 + Batch 3/4 opt-in policy table: 30 Hz updates or per-thousand probabilities. */
export const CPU_PRESETS: Readonly<Record<CpuDifficulty, CpuPreset>> = Object.freeze({
  easy: Object.freeze({
    difficulty: "easy",
    decisionCadence: 12,
    reactionDelay: 8,
    guardEvade: 220,
    timedCounter: 100,
    strongPreference: 200,
    grapplePreference: 300,
    runPreference: 150,
    mashInterval: 9,
    tauntOpportunity: 130,
    specialPreference: 500,
    runningGrapple: 250,
    runningGroundStrike: 500,
    pickUpOpportunity: 120,
    matRollOpportunity: 150,
  }),
  normal: Object.freeze({
    difficulty: "normal",
    decisionCadence: 8,
    reactionDelay: 5,
    guardEvade: 480,
    timedCounter: 300,
    strongPreference: 400,
    grapplePreference: 450,
    runPreference: 275,
    mashInterval: 6,
    tauntOpportunity: 100,
    specialPreference: 750,
    runningGrapple: 400,
    runningGroundStrike: 650,
    pickUpOpportunity: 200,
    matRollOpportunity: 300,
  }),
  hard: Object.freeze({
    difficulty: "hard",
    decisionCadence: 5,
    reactionDelay: 3,
    guardEvade: 660,
    timedCounter: 520,
    strongPreference: 550,
    grapplePreference: 600,
    runPreference: 400,
    mashInterval: 3,
    tauntOpportunity: 80,
    specialPreference: 900,
    runningGrapple: 550,
    runningGroundStrike: 800,
    pickUpOpportunity: 280,
    matRollOpportunity: 450,
  }),
});

export function isCpuDifficulty(value: unknown): value is CpuDifficulty {
  return value === "easy" || value === "normal" || value === "hard";
}

export function getCpuPreset(difficulty: CpuDifficulty): CpuPreset {
  const preset = CPU_PRESETS[difficulty];
  if (!preset) throw new RangeError(`Unknown CPU difficulty: ${String(difficulty)}`);
  return preset;
}

/** M10-02: derive the private CPU seed from the match seed. */
export function cpuSeed(matchSeed: bigint): bigint {
  return (matchSeed ^ CPU_SEED_MIX) & MASK_64;
}

/** M10-02: derive the unsigned 63-bit PCG32 stream selector for one wrestler index. */
export function cpuStream(wrestlerIndex: number): bigint {
  if (!Number.isInteger(wrestlerIndex) || wrestlerIndex < 0) {
    throw new RangeError(`Invalid wrestler index for CPU stream: ${wrestlerIndex}`);
  }
  return CPU_STREAM_BASE + BigInt(wrestlerIndex);
}

export function createCpuRng(matchSeed: bigint, wrestlerIndex: number): SeededRng {
  return new SeededRng(cpuSeed(matchSeed), cpuStream(wrestlerIndex));
}

/** M10-02: draw only for probabilities strictly between 0 and 1000 (`draw < threshold`). */
export function policyChance(rng: SeededRng, perThousand: number): boolean {
  if (perThousand <= 0) return false;
  if (perThousand >= 1000) return true;
  return rng.draw() < perThousand;
}

/** M10-02: draw only when more than one positive-weight outcome exists. */
export function policyPickUniform<T>(rng: SeededRng, items: readonly T[]): T | null {
  if (items.length === 0) return null;
  if (items.length === 1) return items[0];
  return items[rng.below(items.length)];
}

export interface ThreatObservation {
  readonly key: string;
  readonly firstTick: number;
  readonly attempted: boolean;
}

export interface TokenDecision {
  readonly token: number;
  readonly active: boolean;
}

export interface PolicyState {
  readonly lastDecisionTick: number | null;
  readonly lastTauntTick: number | null;
  readonly lastMashTick: number | null;
  readonly lastPickUpTick: number | null;
  readonly lastRolloverTick: number | null;
  readonly consecutiveGroundStrikes: number;
  readonly runGroundStrike: TokenDecision | null;
  readonly runningGrappleToken: number | null;
  readonly matRoll: TokenDecision | null;
  readonly threat: ThreatObservation | null;
  readonly navigation: NavigationState;
}

export const INITIAL_POLICY_STATE: PolicyState = Object.freeze({
  lastDecisionTick: null,
  lastTauntTick: null,
  lastMashTick: null,
  lastPickUpTick: null,
  lastRolloverTick: null,
  consecutiveGroundStrikes: 0,
  runGroundStrike: null,
  runningGrappleToken: null,
  matRoll: null,
  threat: null,
  navigation: INITIAL_NAVIGATION_STATE,
});

export interface PolicyDecision {
  readonly state: PolicyState;
  readonly action: CpuAction | null;
  readonly pad: PadSnapshot | null;
  readonly decisionTick: number | null;
  readonly withheld: string | null;
}

const CENTER = Object.freeze({ x: 0, y: 0 });
const HOLD_C_DOWN: PadSnapshot = Object.freeze({ down: BUTTON.C_DOWN, pressed: 0, stick: CENTER });

function pickButtonRank(button: number): number {
  if (button === BUTTON.A) return 0;
  if (button === BUTTON.B) return 1;
  if (button === BUTTON.C_DOWN) return 2;
  return 3;
}

function pickDirectionRank(direction: number): number {
  if (direction === 0) return 0;
  if (direction === BUTTON.LEFT) return 1;
  if (direction === BUTTON.UP) return 2;
  if (direction === BUTTON.DOWN) return 3;
  return 4;
}

/** M10-05: fixed lock-up pick order — A, B, C-Down × none, left, up, down. */
export function sortLockupPicks(actions: readonly CpuAction[]): CpuAction[] {
  return [...actions].sort((a, b) =>
    pickButtonRank(a.gesture.button) - pickButtonRank(b.gesture.button)
    || pickDirectionRank(a.gesture.direction) - pickDirectionRank(b.gesture.direction)
    || a.id.localeCompare(b.id));
}

/** M10-05: stable free-action ordering by button word, direction, stick axes, then id. */
export function sortFreeActions(actions: readonly CpuAction[]): CpuAction[] {
  return [...actions].sort((a, b) =>
    a.gesture.button - b.gesture.button
    || a.gesture.direction - b.gesture.direction
    || a.gesture.stick.x - b.gesture.stick.x
    || a.gesture.stick.y - b.gesture.stick.y
    || a.id.localeCompare(b.id));
}

interface DetectedThreat {
  readonly key: string;
  readonly action: CpuAction | null;
  readonly candidates: readonly CpuAction[];
  readonly probability: number;
}

function detectThreat(perception: CpuPerception, preset: CpuPreset): DetectedThreat | null {
  const { self, focus, spacing, engagement, visibleAction, actions } = perception;

  // Paired receiver counter windows (82 positioning/picking, 71 ground setup).
  if (engagement && engagement.role === "receiver") {
    if ((self.leaf === 82 && (engagement.phase === "positioning" || engagement.phase === "picking"))
      || (self.leaf === 71 && engagement.phase === "setup")) {
      const counter = actions.find(a => a.cls === "counter") ?? null;
      return {
        key: `pair:${engagement.id}:${engagement.phase}:${self.leaf}`,
        action: counter,
        candidates: counter ? [counter] : [],
        probability: preset.timedCounter,
      };
    }
    return null;
  }

  const focusVis = visibleAction.focus;
  if (!focus || !focus.available || !spacing || !focusVis || !spacing.sameSurface) return null;

  const isAttack = focusVis.phase === "attack";
  const isGrab = focusVis.phase === "grab";
  const isIncomingRun = focusVis.phase === "run" && focusVis.approaching;
  if (!isAttack && !isGrab && !isIncomingRun) return null;

  // Dazed receiver timed counter (50/51).
  if ((self.leaf === 50 || self.leaf === 51) && spacing.distance <= 170) {
    const counter = actions.find(a => a.id === "counter:dazed") ?? null;
    return {
      key: `dazed:${focus.index}:${focusVis.token}`,
      action: counter,
      candidates: counter ? [counter] : [],
      probability: preset.timedCounter,
    };
  }

  // Voluntary running evade (R / L).
  if (self.leaf === 3 && visibleAction.self.running === "voluntary" && spacing.distance <= 190 && (isAttack || isIncomingRun)) {
    const evades = sortFreeActions(actions.filter(a => a.cls === "evade"));
    return {
      key: `foe:${focus.index}:${focusVis.token}`,
      action: null,
      candidates: evades,
      probability: preset.guardEvade,
    };
  }

  // Standing reactive defense: shield only from a visible front direction and range.
  if (self.leaf === 1 && Math.abs(spacing.facingError) <= 95) {
    if (isGrab && spacing.distance <= GRAB_REACH + 24) {
      const block = actions.find(a => a.cls === "grappleBlock") ?? null;
      return {
        key: `foe:${focus.index}:${focusVis.token}`,
        action: block,
        candidates: block ? [block] : [],
        probability: preset.timedCounter,
      };
    }
    if ((isAttack && spacing.distance <= 160) || (isIncomingRun && spacing.distance <= 220)) {
      const guard = actions.find(a => a.cls === "guard") ?? null;
      return {
        key: `foe:${focus.index}:${focusVis.token}`,
        action: guard,
        candidates: guard ? [guard] : [],
        probability: preset.guardEvade,
      };
    }
  }

  return null;
}

function isSafeTaunt(perception: CpuPerception, state: PolicyState, activeThreat: boolean): boolean {
  const { self, focus, spacing, engagement, affordances, timing, visibleAction } = perception;
  if (engagement || self.leaf !== 1 || affordances?.committed || activeThreat) return false;
  if (timing.director?.countOutActive && self.surface !== "ring") return false;
  if (state.lastTauntTick !== null && perception.tick - state.lastTauntTick < TAUNT_COOLDOWN_UPDATES) return false;
  if (!focus || !focus.available || !spacing) return false;
  const foePhase = visibleAction.focus?.phase;
  if (foePhase === "attack" || foePhase === "grab") return false;
  const foeRecovering = foePhase === "recovery" || foePhase === "down" || foePhase === "stunned";
  return foeRecovering || spacing.distance >= SAFE_TAUNT_DISTANCE;
}

/**
 * Pure per-turn CPU policy (M10-05):
 * 1. Turnbuckle perch sequence (10: hold C-Down -> taunt 233 -> R+C-Down climb-down)
 * 2. Count-out return priority while outside
 * 3. Due mash in 49/50/51/52, 69/75 pins, and supported 73 submissions
 * 4. Delayed single-attempt reactive defense
 * 5. Lock-up pick (skips free cadence; Special! -> canonical uniform pick -> verified R release)
 * 6. Free decision at preset cadence (safe taunt -> ground/rollover -> grapple/strike -> run) or navigation.
 */
export function decidePolicy(
  perception: CpuPerception,
  state: PolicyState,
  preset: CpuPreset,
  rng: SeededRng,
  geometry: NavigationGeometry,
  certificate: CapabilityCertificate,
  options: { readonly outsideFocusTicks: number },
): PolicyDecision {
  const { self, engagement, actions, timing, tick, visibleAction } = perception;
  // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D3. Reset ground-strike streak once focus leaves down/reaction/paired phases.
  const focusPhase = visibleAction.focus?.phase;
  const keepGroundStreak = focusPhase === "down" || focusPhase === "reaction" || focusPhase === "paired";
  const baseGroundStrikes = keepGroundStreak ? state.consecutiveGroundStrikes : 0;
  const make = (
    next: Partial<PolicyState>,
    action: CpuAction | null,
    pad: PadSnapshot | null,
    decisionTick: number | null,
    withheld: string | null,
  ): PolicyDecision => ({
    state: Object.freeze({ ...state, consecutiveGroundStrikes: baseGroundStrikes, ...next }),
    action,
    pad,
    decisionTick,
    withheld,
  });

  if (!self.available) {
    return make({ threat: null }, null, EMPTY_PAD, state.lastDecisionTick, "body-unavailable");
  }

  // 1. Active turnbuckle climb / perch / taunt 233 / climb-down sequence (state 10).
  if (self.leaf === 10) {
    const phase = visibleAction.self.phase;
    if (phase === "climb" || phase === "taunt") {
      return make({ threat: null }, null, HOLD_C_DOWN, state.lastDecisionTick, null);
    }
    if (phase === "perch") {
      const perchTaunt = actions.find(a => a.id === "taunt:perch");
      if (perchTaunt) return make({ threat: null, lastTauntTick: tick }, perchTaunt, null, tick, null);
      const descend = actions.find(a => a.id === "release:perch");
      if (descend) return make({ threat: null }, descend, null, tick, null);
      return make({ threat: null }, null, HOLD_C_DOWN, state.lastDecisionTick, "perch-hold");
    }
    return make({ threat: null }, null, EMPTY_PAD, state.lastDecisionTick, null);
  }

  // 2. Count-out return takes priority at the first public count while outside.
  if (timing.director?.countOutActive && self.surface !== "ring" && !engagement && (self.leaf === 1 || self.leaf === 3)) {
    const nav = stepNavigation(perception, state.navigation, geometry, certificate, options);
    return make({ navigation: nav.state, threat: null }, nav.action, nav.pad, state.lastDecisionTick, null);
  }

  // 3. Due mash in 49/50/51/52, receiver pins (69/75) and supported submissions (73), plus optional 153 roll-away direction in 49.
  const mashAction = actions.find(a => a.cls === "mash") ?? null;
  if (mashAction) {
    let nextMatRoll = self.leaf === 49 ? state.matRoll : null;
    let rollDir = 0;
    if (self.leaf === 49) {
      const matRollAction = actions.find(a => a.cls === "matRoll") ?? null;
      if (matRollAction) {
        if (!nextMatRoll || nextMatRoll.token !== visibleAction.self.token) {
          nextMatRoll = Object.freeze({
            token: visibleAction.self.token,
            active: policyChance(rng, preset.matRollOpportunity),
          });
        }
        if (nextMatRoll.active) rollDir = matRollAction.gesture.direction;
      }
    }
    const interval = Math.max(MIN_MASH_INTERVAL, preset.mashInterval);
    const due = state.lastMashTick === null || tick - state.lastMashTick >= interval;
    if (due) {
      if (rollDir !== 0) {
        return make({ lastMashTick: tick, threat: null, matRoll: nextMatRoll },
          null, Object.freeze({ down: BUTTON.B | rollDir, pressed: BUTTON.B, stick: CENTER }), tick, null);
      }
      return make({ lastMashTick: tick, threat: null, matRoll: nextMatRoll }, mashAction, null, tick, null);
    }
    // Check if a dazed timed counter is also applicable while waiting between mash presses.
    if (self.leaf !== 50 && self.leaf !== 51) {
      const waitPad = rollDir !== 0 ? Object.freeze({ down: rollDir, pressed: 0, stick: CENTER }) : EMPTY_PAD;
      return make({ matRoll: nextMatRoll }, null, waitPad, state.lastDecisionTick,
        rollDir !== 0 ? null : "mash-cadence");
    }
  } else if (engagement && engagement.role === "receiver" && engagement.phase === "hold" && self.leaf === 73) {
    // CPU-D6: stay neutral on crawl-capable submissions without an approved crawl handler.
    const reason = !engagement.noCrawl && !certificate.mash.submissionCrawlSupported
      ? "submission-crawl-unsupported"
      : "mash-unsupported";
    return make({ threat: null }, null, EMPTY_PAD, state.lastDecisionTick, reason);
  }

  // 4. Reactive defense: track unique threat, wait reactionDelay, consume at most one draw.
  const detected = detectThreat(perception, preset);
  let nextThreat: ThreatObservation | null = null;
  if (detected) {
    const existing = state.threat && state.threat.key === detected.key
      ? state.threat
      : Object.freeze({ key: detected.key, firstTick: tick, attempted: false });
    nextThreat = existing;
    const elapsed = tick - existing.firstTick;
    const viable = detected.action ? [detected.action] : detected.candidates;
    if (!existing.attempted && elapsed >= preset.reactionDelay && elapsed < THREAT_TIMEOUT_UPDATES && viable.length > 0) {
      nextThreat = Object.freeze({ ...existing, attempted: true });
      if (policyChance(rng, detected.probability)) {
        const chosen = policyPickUniform(rng, viable);
        if (chosen) {
          return make({ threat: nextThreat }, chosen, null, tick, null);
        }
      }
      // Unsuccessful single roll: do not reroll; fall through to normal behavior.
    }
  }

  // 5. Lock-up actor pick (81, picking phase): skips free decision cadence.
  if (engagement && engagement.role === "actor" && self.leaf === 81) {
    if (engagement.phase !== "picking") {
      return make({ threat: nextThreat }, null, EMPTY_PAD, state.lastDecisionTick,
        engagement.phase === "setup" ? "lockup-setup" : "lockup-positioning");
    }
    const specials = sortFreeActions(actions.filter(a => a.cls === "special"));
    if (specials.length > 0 && policyChance(rng, preset.specialPreference)) {
      const chosen = policyPickUniform(rng, specials);
      if (chosen) return make({ threat: nextThreat }, chosen, null, tick, null);
    }
    const picks = sortLockupPicks(actions.filter(a => a.cls === "pick"));
    if (picks.length > 0) {
      const chosen = policyPickUniform(rng, picks);
      if (chosen) return make({ threat: nextThreat }, chosen, null, tick, null);
    }
    const release = actions.find(a => a.cls === "release") ?? null;
    if (release) return make({ threat: nextThreat }, release, null, tick, null);
    return make({ threat: nextThreat }, null, EMPTY_PAD, state.lastDecisionTick, "no-legal-lockup-pick");
  }

  // Other paired or non-controllable leaves: neutral unless a reaction/mash fired above.
  if (engagement || (self.leaf !== 1 && self.leaf !== 3)) {
    return make({ threat: nextThreat }, null, EMPTY_PAD, state.lastDecisionTick,
      self.leaf === 78 || self.leaf === 79 ? "get-up-finish" : "non-controllable");
  }

  // Voluntary running (state 3): grapple, strike, or continue navigating.
  if (self.leaf === 3) {
    const grapple = actions.find(a => a.cls === "runningGrapple");
    let runningGrappleToken = state.runningGrappleToken;
    if (grapple && runningGrappleToken !== visibleAction.self.token) {
      // The first eligible sample consumes the opportunity, including a declined or aborted hold.
      runningGrappleToken = visibleAction.self.token;
      if (policyChance(rng, preset.runningGrapple)) {
        return make({ threat: nextThreat, runningGrappleToken, lastDecisionTick: tick }, grapple, null, tick, null);
      }
    }
    const runningStrike = actions.find(a => a.cls === "runningStrike") ?? null;
    if (runningStrike) {
      return make({ threat: nextThreat, runningGrappleToken, lastDecisionTick: tick, consecutiveGroundStrikes: baseGroundStrikes },
        runningStrike, null, tick, null);
    }
    const runGroundStrike = actions.find(a => a.cls === "runningGroundStrike") ?? null;
    let nextRunGround = state.runGroundStrike;
    if (runGroundStrike) {
      if (!nextRunGround || nextRunGround.token !== visibleAction.self.token) {
        nextRunGround = Object.freeze({
          token: visibleAction.self.token,
          active: policyChance(rng, preset.runningGroundStrike),
        });
      }
      if (nextRunGround.active) {
        return make({
          threat: nextThreat, lastDecisionTick: tick, runningGrappleToken, runGroundStrike: nextRunGround,
          consecutiveGroundStrikes: baseGroundStrikes + 1,
        }, runGroundStrike, null, tick, null);
      }
    }
    const nav = stepNavigation(perception, state.navigation, geometry, certificate, options);
    return make({ threat: nextThreat, navigation: nav.state, runningGrappleToken, runGroundStrike: nextRunGround,
      consecutiveGroundStrikes: baseGroundStrikes },
      nav.action, nav.pad, state.lastDecisionTick, null);
  }

  // 6. Standing free decision (state 1).
  const cadenceDue = state.lastDecisionTick === null || tick - state.lastDecisionTick >= preset.decisionCadence;
  if (cadenceDue) {
    // 6a. Safe taunt first (M10-05).
    const taunts = sortFreeActions(actions.filter(a => a.cls === "taunt"));
    if (taunts.length > 0 && isSafeTaunt(perception, state, Boolean(detected))) {
      const prob = self.spiritMode === "full" ? preset.specialPreference : preset.tauntOpportunity;
      if (policyChance(rng, prob)) {
        const chosen = policyPickUniform(rng, taunts);
        if (chosen) {
          return make({ threat: nextThreat, lastDecisionTick: tick, lastTauntTick: tick }, chosen, null, tick, null);
        }
      }
    }

    // 6b. Ground offense (pick-up 56/57, ground grapple 70/71, ground strike 97, rollover 54/55, optional step-over 158).
    const groundOpeners = sortFreeActions(actions.filter(a => a.cls === "ground"));
    const groundStrikes = baseGroundStrikes < MAX_CONSECUTIVE_GROUND_STRIKES
      ? sortFreeActions(actions.filter(a => a.cls === "groundStrike"))
      : [];
    const pickUpOffCooldown = state.lastPickUpTick === null || tick - state.lastPickUpTick >= PICK_UP_COOLDOWN_UPDATES;
    const pickUps = pickUpOffCooldown ? sortFreeActions(actions.filter(a => a.cls === "pickUp")) : [];
    const rolloverOffCooldown = state.lastRolloverTick === null || tick - state.lastRolloverTick >= ROLLOVER_COOLDOWN_UPDATES;
    const rollover = rolloverOffCooldown ? (actions.find(a => a.cls === "rollover") ?? null) : null;
    const stepOver = actions.find(a => a.cls === "stepOver") ?? null;

    if (pickUps.length > 0) {
      const pickUpProb = self.spiritMode === "special"
        ? Math.min(750, preset.pickUpOpportunity + Math.floor(preset.specialPreference / 2))
        : preset.pickUpOpportunity;
      if (policyChance(rng, pickUpProb)) {
        const fullPick = pickUps.find(a => a.id === "pickUp:full") ?? pickUps[0];
        const halfPick = pickUps.find(a => a.id === "pickUp:half") ?? null;
        const canFollowSitting = certificate.groundStrike || certificate.groundOpeners.some(g => g.sitting);
        const chosen = self.spiritMode !== "special" && halfPick && canFollowSitting && policyChance(rng, PICK_UP_HALF_SHARE)
          ? halfPick
          : fullPick;
        return make({
          threat: nextThreat, lastDecisionTick: tick, lastPickUpTick: tick, consecutiveGroundStrikes: 0,
        }, chosen, null, tick, null);
      }
    }

    if (groundOpeners.length > 0 && groundStrikes.length > 0) {
      const useGrapple = policyChance(rng, preset.grapplePreference);
      const chosen = policyPickUniform(rng, useGrapple ? groundOpeners : groundStrikes);
      if (chosen) {
        return make({
          threat: nextThreat, lastDecisionTick: tick,
          consecutiveGroundStrikes: useGrapple ? 0 : baseGroundStrikes + 1,
        }, chosen, null, tick, null);
      }
    } else if (groundOpeners.length > 0) {
      if (rollover && policyChance(rng, ROLLOVER_SECONDARY_CHANCE)) {
        return make({ threat: nextThreat, lastDecisionTick: tick, lastRolloverTick: tick, consecutiveGroundStrikes: 0 },
          rollover, null, tick, null);
      }
      const chosen = policyPickUniform(rng, groundOpeners);
      if (chosen) return make({ threat: nextThreat, lastDecisionTick: tick, consecutiveGroundStrikes: 0 }, chosen, null, tick, null);
    } else if (groundStrikes.length > 0) {
      // Between 98..118 cm while closing in, let grapple-preferring presets finish walking into grapple/pick-up range.
      const closingIn = Boolean(perception.spacing && perception.spacing.distance >= 98 && (certificate.groundOpeners.length > 0 || certificate.pickUp));
      if (!closingIn || !policyChance(rng, preset.grapplePreference)) {
        const chosen = policyPickUniform(rng, groundStrikes);
        if (chosen) {
          return make({ threat: nextThreat, lastDecisionTick: tick, consecutiveGroundStrikes: baseGroundStrikes + 1 },
            chosen, null, tick, null);
        }
      }
    } else if (rollover) {
      return make({ threat: nextThreat, lastDecisionTick: tick, lastRolloverTick: tick, consecutiveGroundStrikes: 0 },
        rollover, null, tick, null);
    } else if (stepOver && policyChance(rng, 250)) {
      return make({ threat: nextThreat, lastDecisionTick: tick, consecutiveGroundStrikes: 0 }, stepOver, null, tick, null);
    }

    // 6c. Standing grapple vs. strike, and weak vs. strong (only draw when both choices exist).
    const grapples = sortFreeActions(actions.filter(a => a.cls === "grapple"));
    const strikes = sortFreeActions(actions.filter(a => a.cls === "strike"));
    if (grapples.length > 0 || strikes.length > 0) {
      const useGrapple = grapples.length > 0 && strikes.length > 0
        ? policyChance(rng, preset.grapplePreference)
        : grapples.length > 0;
      const pool = useGrapple ? grapples : strikes;
      const weak = pool.filter(a => a.strength === "weak");
      const strong = pool.filter(a => a.strength === "strong");
      let candidates = pool;
      if (weak.length > 0 && strong.length > 0) {
        candidates = policyChance(rng, preset.strongPreference) ? strong : weak;
      } else if (weak.length > 0) {
        candidates = weak;
      } else if (strong.length > 0) {
        candidates = strong;
      }
      const chosen = policyPickUniform(rng, candidates);
      if (chosen) return make({ threat: nextThreat, lastDecisionTick: tick }, chosen, null, tick, null);
    }

    // 6d. Voluntary open-approach run.
    const runs = sortFreeActions(actions.filter(a => a.cls === "run" && a.id !== "run:stop"));
    if (runs.length > 0 && policyChance(rng, preset.runPreference)) {
      const chosen = policyPickUniform(rng, runs);
      if (chosen) return make({ threat: nextThreat, lastDecisionTick: tick }, chosen, null, tick, null);
    }

    const nav = stepNavigation(perception, state.navigation, geometry, certificate, options);
    const withheld = !nav.action && (!nav.pad || nav.pad.down === 0) ? nav.reason : null;
    return make({ threat: nextThreat, lastDecisionTick: tick, navigation: nav.state }, nav.action, nav.pad, tick, withheld);
  }

  // Between free decision ticks: navigate smoothly.
  const nav = stepNavigation(perception, state.navigation, geometry, certificate, options);
  const withheld = !nav.action && (!nav.pad || nav.pad.down === 0) ? nav.reason : null;
  return make({ threat: nextThreat, navigation: nav.state, consecutiveGroundStrikes: baseGroundStrikes },
    nav.action, nav.pad, state.lastDecisionTick, withheld);
}
