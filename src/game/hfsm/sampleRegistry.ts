/**
 * Harmless, deterministic sample behavior registry for the illustrative
 * wrestling HFSM (`data/hfsm/wrestler-core.hfsm.json`).
 * Keeps executable logic cleanly separated from the JSON graph model.
 * File: src/game/hfsm/sampleRegistry.ts
 */
import type { HfsmBehaviorRegistry } from "./types";

export interface SampleWrestlerContext {
  stamina: number;
  hasMoveSelected: boolean;
  protectedTransition: boolean;
  groundedReady: boolean;
  isMoving: boolean;
  activeAttack: boolean;
  inGrapple: boolean;
  stunTicksRemaining: number;
  log: string[];
}

export function createSampleWrestlerContext(
  overrides: Partial<SampleWrestlerContext> = {},
): SampleWrestlerContext {
  return {
    stamina: 100,
    hasMoveSelected: true,
    protectedTransition: false,
    groundedReady: true,
    isMoving: false,
    activeAttack: false,
    inGrapple: false,
    stunTicksRemaining: 0,
    log: [],
    ...overrides,
  };
}

export const WRESTLER_CORE_REGISTRY_ID = "wrestler-core";

export const sampleWrestlerRegistry: HfsmBehaviorRegistry<SampleWrestlerContext> = {
  id: WRESTLER_CORE_REGISTRY_ID,
  name: "Wrestler Core (Sample)",
  events: {
    MOVE_INPUT: {
      id: "MOVE_INPUT",
      label: "Move Input",
      source: "gameplay",
      description: "Directional locomotion input detected from pad or CPU.",
    },
    STOP_INPUT: {
      id: "STOP_INPUT",
      label: "Stop Input",
      source: "gameplay",
      description: "Directional stick returned to neutral.",
    },
    ATTACK_INPUT: {
      id: "ATTACK_INPUT",
      label: "Attack Input",
      source: "gameplay",
      description: "Strike button pressed while in standing control.",
    },
    ANIM_ATTACK_END: {
      id: "ANIM_ATTACK_END",
      label: "Anim: Attack End",
      source: "animationNotify",
      description: "Animation notify emitted when the strike clip finishes.",
    },
    GRAPPLE_CONNECTED: {
      id: "GRAPPLE_CONNECTED",
      label: "Grapple Connected",
      source: "gameplay",
      description: "Engagement established with an opponent.",
    },
    MOVE_SELECTED: {
      id: "MOVE_SELECTED",
      label: "Move Selected",
      source: "gameplay",
      description: "Grapple chooser resolved a move slot.",
    },
    GRAPPLE_BROKEN: {
      id: "GRAPPLE_BROKEN",
      label: "Grapple Broken",
      source: "gameplay",
      description: "Lock-up broken or reversed cleanly back to standing.",
    },
    ANIM_MOVE_END: {
      id: "ANIM_MOVE_END",
      label: "Anim: Move End",
      source: "animationNotify",
      description: "Animation notify emitted when paired move playback completes.",
    },
    TAKE_HEAVY_HIT: {
      id: "TAKE_HEAVY_HIT",
      label: "Take Heavy Hit",
      source: "gameplay",
      description: "High-impact hit reaction placing the wrestler into stun.",
    },
    KNOCKDOWN: {
      id: "KNOCKDOWN",
      label: "Knockdown",
      source: "gameplay",
      description: "Knockdown reaction sending the wrestler to the mat.",
    },
    STUN_RECOVERED: {
      id: "STUN_RECOVERED",
      label: "Stun Timer Expired",
      source: "timer",
      description: "Stun recovery countdown reached zero.",
    },
    GET_UP_INPUT: {
      id: "GET_UP_INPUT",
      label: "Get-Up Trigger",
      source: "gameplay",
      description: "Downed recovery timer elapsed or input triggered get-up.",
    },
    ANIM_RECOVER_END: {
      id: "ANIM_RECOVER_END",
      label: "Anim: Recover End",
      source: "animationNotify",
      description: "Get-up animation completed and returned to standing.",
    },
  },
  guards: {
    hasStamina: {
      id: "hasStamina",
      label: "Has Stamina (>= 10)",
      description: "Requires at least 10 stamina to initiate an attack.",
      evaluate: (ctx) => ctx.stamina >= 10,
    },
    hasMoveSelected: {
      id: "hasMoveSelected",
      label: "Move Selected",
      description: "True when a valid grapple move choice is ready.",
      evaluate: (ctx) => ctx.hasMoveSelected,
    },
    isNotProtected: {
      id: "isNotProtected",
      label: "Not Transition-Protected",
      description: "Blocks incoming hits/grabs during protected transitions.",
      evaluate: (ctx) => !ctx.protectedTransition,
    },
    isGroundedReady: {
      id: "isGroundedReady",
      label: "Ready To Recover",
      description: "True once the downed wrestler is eligible to get up.",
      evaluate: (ctx) => ctx.groundedReady,
    },
  },
  actions: {
    enterStanding: {
      id: "enterStanding",
      label: "Enter Standing",
      description: "Clears grapple/protection flags when entering Standing control.",
      execute: (ctx) => {
        ctx.inGrapple = false;
        ctx.protectedTransition = false;
        ctx.log.push("enterStanding");
      },
    },
    clearVelocity: {
      id: "clearVelocity",
      label: "Clear Velocity",
      description: "Stops horizontal walk motion in Neutral.",
      execute: (ctx) => {
        ctx.isMoving = false;
        ctx.activeAttack = false;
        ctx.log.push("clearVelocity");
      },
    },
    startMovement: {
      id: "startMovement",
      label: "Start Movement",
      description: "Marks locomotion active while in Moving.",
      execute: (ctx) => {
        ctx.isMoving = true;
        ctx.log.push("startMovement");
      },
    },
    stopMovement: {
      id: "stopMovement",
      label: "Stop Movement",
      description: "Clears locomotion flag on exit from Moving.",
      execute: (ctx) => {
        ctx.isMoving = false;
        ctx.log.push("stopMovement");
      },
    },
    startAttack: {
      id: "startAttack",
      label: "Start Attack",
      description: "Consumes stamina and marks strike playback active.",
      execute: (ctx) => {
        ctx.stamina = Math.max(0, ctx.stamina - 10);
        ctx.activeAttack = true;
        ctx.log.push("startAttack");
      },
    },
    finishAttack: {
      id: "finishAttack",
      label: "Finish Attack",
      description: "Clears active strike state on exit from Attacking.",
      execute: (ctx) => {
        ctx.activeAttack = false;
        ctx.log.push("finishAttack");
      },
    },
    enterGrapple: {
      id: "enterGrapple",
      label: "Enter Grapple",
      description: "Marks the wrestler engaged in a grapple lock-up.",
      execute: (ctx) => {
        ctx.inGrapple = true;
        ctx.isMoving = false;
        ctx.activeAttack = false;
        ctx.log.push("enterGrapple");
      },
    },
    exitGrapple: {
      id: "exitGrapple",
      label: "Exit Grapple",
      description: "Cleans up lock-up state when leaving Grappled.",
      execute: (ctx) => {
        ctx.log.push("exitGrapple");
      },
    },
    startMoveExecution: {
      id: "startMoveExecution",
      label: "Start Move Execution",
      description: "Begins paired move playback.",
      execute: (ctx) => {
        ctx.protectedTransition = true;
        ctx.log.push("startMoveExecution");
      },
    },
    endMoveExecution: {
      id: "endMoveExecution",
      label: "End Move Execution",
      description: "Releases move engagement flags after execution.",
      execute: (ctx) => {
        ctx.inGrapple = false;
        ctx.protectedTransition = false;
        ctx.log.push("endMoveExecution");
      },
    },
    applyStun: {
      id: "applyStun",
      label: "Apply Stun",
      description: "Initializes stun countdown ticks.",
      execute: (ctx) => {
        ctx.inGrapple = false;
        ctx.activeAttack = false;
        ctx.stunTicksRemaining = 60;
        ctx.log.push("applyStun");
      },
    },
    tickStun: {
      id: "tickStun",
      label: "Tick Stun",
      description: "Decrements stun recovery counter by one update.",
      execute: (ctx) => {
        if (ctx.stunTicksRemaining > 0) ctx.stunTicksRemaining--;
        ctx.log.push("tickStun");
      },
    },
    enterDowned: {
      id: "enterDowned",
      label: "Enter Downed",
      description: "Places wrestler onto the mat and clears attack/grapple flags.",
      execute: (ctx) => {
        ctx.inGrapple = false;
        ctx.activeAttack = false;
        ctx.isMoving = false;
        ctx.log.push("enterDowned");
      },
    },
    startRecovery: {
      id: "startRecovery",
      label: "Start Recovery",
      description: "Begins protected get-up recovery animation.",
      execute: (ctx) => {
        ctx.protectedTransition = true;
        ctx.log.push("startRecovery");
      },
    },
    finishRecovery: {
      id: "finishRecovery",
      label: "Finish Recovery",
      description: "Restores stamina slightly and clears transition protection.",
      execute: (ctx) => {
        ctx.protectedTransition = false;
        ctx.stamina = Math.min(100, ctx.stamina + 20);
        ctx.log.push("finishRecovery");
      },
    },
  },
};

export const BUILTIN_HFSM_REGISTRIES: Readonly<Record<string, HfsmBehaviorRegistry<any>>> = {
  [WRESTLER_CORE_REGISTRY_ID]: sampleWrestlerRegistry,
};

export function getBehaviorRegistry(registryId?: string): HfsmBehaviorRegistry<any> | undefined {
  if (!registryId) return undefined;
  return BUILTIN_HFSM_REGISTRIES[registryId];
}
