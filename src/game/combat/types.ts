/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/types.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Match } from "./Match";
import type { Wrestler } from "./Wrestler";

/** Leaf identities are No Mercy numbers or explicitly allocated VPG states. */
export type StateId = number;
// State 53 owns both an ordinary strike reaction and the authored corner exit.
export const CORNER_STAGGER_STEP = 2;
export const STATE = {
  PRE_BELL: 0, STANDING: 1, TURNING: 2, RUNNING: 3,
  REBOUND: 4, RUNNER_COLLISION: 5, EVADE_ROLL: 6, RUNNING_STRIKE: 7,
  TURNBUCKLE_CLIMB: 10,
  WHIPPED_WALL_CRASH: 21, WHIPPED_POST_CRASH: 22,
  ROPE_LEAN: 23, CORNER_STUCK: 24, WHIP_CORNER_TURN: 25,
  TAUNT: 27, CORNER_TAUNT: 28,
  // VPG design: MISSING-1V1-PART1-SPEC M1-D5. Apron strikes into the ring (slot 218) and to the floor (slot 219).
  APRON_STRIKE_TO_RING: 31, APRON_STRIKE_TO_FLOOR: 32,
  WEAK_STRIKE: 34, STRONG_STRIKE: 35, STRIKE_AT_RUNNER: 36, RECOVERING_ATTACK: 37,
  STRIKE_REACTION: 45, KNOCKED_FLAT: 46, FRESH_CUT: 47, BACK_TO_STANCE: 48,
  LYING: 49, DAZED: 50, DOUBLED_OVER: 51, TREE_OF_WOE: 52, STAGGERING: 53,
  ROLLOVER_ACTOR: 54, ROLLOVER_RECEIVER: 55,
  // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D15.
  PICK_UP_ACTOR: 56, PICK_UP_RECEIVER: 57,
  PIN_ACTOR: 68, PIN_RECEIVER: 69, GROUND_GRAPPLE_ACTOR: 70, GROUND_GRAPPLE_RECEIVER: 71,
  SUBMISSION_ACTOR: 72, SUBMISSION_RECEIVER: 73, PIN_HOLD_ACTOR: 74, PIN_HOLD_RECEIVER: 75,
  GUARD: 76, BLOCK: 77, QUICK_RECOVERY: 78, GETTING_UP: 79, MAT_ROLL: 153,
  GRAPPLE_ATTEMPT: 80, LOCKUP_ACTOR: 81, LOCKUP_RECEIVER: 82, MOVE_ACTOR: 85, MOVE_RECEIVER: 86,
  // HANDLING-STATES-SPEC HS-D2: the carry loop and arrival finish.
  CARRYING: 89, CARRIED: 90,
  WHIP_CATCH_ACTOR: 91, WHIP_CATCH_RECEIVER: 92,
  PERCH_GRAB_ACTOR: 136, PERCH_GRAB_RECEIVER: 137,
  ROLL_AWAY: 104,
  RUNNING_ROPE_DIVE: 113, STANDING_ROPE_DIVE: 114, ROPE_SPRINGBOARD: 115,
  // VPG design: MISSING-1V1-PART1-SPEC M1-D9. Slot 270, the second-turnbuckle flying attack.
  SECOND_ROPE_DIVE: 116,
  RUNNING_APRON_DIVE: 118, APRON_SLINGSHOT: 119, REBOUND_SPRINGBOARD: 120,
  GRAPPLE_BLOCK: 107, GRAB_COUNTER_ACTOR: 108, GRAB_COUNTER_RECEIVER: 109,
  LEAVE_RING: 110, ENTER_RING: 111, OVER_TOP_ROPE: 112, SLIDE_IN: 155,
  DAZED_SPIN_ACTOR: 151, DAZED_SPIN_RECEIVER: 152,
  // VPG design: TEST-OF-STRENGTH-SPEC TS-D6.
  STRENGTH_ENTRY_ACTOR: 1000, STRENGTH_ENTRY_RECEIVER: 1001,
  STRENGTH_STRUGGLE_ACTOR: 1002, STRENGTH_STRUGGLE_RECEIVER: 1003,
  STRENGTH_EXCHANGE_ACTOR: 1004, STRENGTH_EXCHANGE_RECEIVER: 1005,
  // VPG design: LOCKUP-SPINS-SPEC SP-D7.
  LOCKUP_SPIN_ACTOR: 1006, LOCKUP_SPIN_RECEIVER: 1007,
  // VPG design: GROUND-STRIKES-SPEC GS-D1/D2. HFSM §6.1 / §6.2 ground strike leaves.
  GROUND_STRIKE: 97, RUNNING_GROUND_STRIKE: 98,
  // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D15.
  STEP_OVER: 158, RUN_HURDLE: 159,
} as const;

export interface StateDef {
  readonly id: StateId;
  readonly name: string;
  readonly parent: string;
  readonly paired?: boolean;
  enter?(wrestler: Wrestler, match: Match): void;
  update(wrestler: Wrestler, match: Match): void;
  exit?(wrestler: Wrestler, match: Match): void;
}

export interface SuperstateDef {
  readonly name: string;
  readonly parent: string | null;
  enter?(wrestler: Wrestler, match: Match): void;
  update?(wrestler: Wrestler, match: Match): void;
  exit?(wrestler: Wrestler, match: Match): void;
}
