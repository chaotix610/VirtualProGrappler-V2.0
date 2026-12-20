/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/strikeInput.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { runningStrikeSlot } from "./attackSelection";
import { BUTTON, DPAD, STICK_TILT } from "./input/buttons";
import type { Guard } from "./guard";
import type { Locomotion, LocomotionActions } from "./locomotion";
import type { Match } from "./Match";
import { humanRunningGrappleOnly, runningGrappleSlot } from "./runningGrapples";
import type { RunningGrappleAllowed } from "./runningGrapples";
import type { Strikes } from "./strikes";
import { inTransition } from "./transitions";
import type { Wrestler } from "./Wrestler";

export interface StandingTauntActions {
  readonly corner?: (w: Wrestler, match: Match) => boolean;
  readonly standing?: (w: Wrestler, match: Match) => boolean;
}

export interface DefenseActions {
  readonly grappleBlock?: (w: Wrestler, match: Match) => boolean;
  readonly runningEvadeR?: (w: Wrestler, match: Match) => boolean;
  readonly runningEvadeL?: (w: Wrestler, match: Match) => boolean;
}

export interface MatInputActions {
  readonly rollover?: (w: Wrestler, match: Match) => boolean;
}

export interface HandlingInputActions {
  readonly dazedSpin?: (w: Wrestler, match: Match) => boolean;
  /** VPG design: PICKUP-AND-STEPOVER-SPEC PS-D2. Fresh R picks up an eligible lying focus. */
  readonly pickUp?: (w: Wrestler, match: Match) => boolean;
}

export type StepOverInputActions = Pick<LocomotionActions, "stepOver" | "hurdle" | "crossing">;

/** GROUND-STRIKES-SPEC GS-D1/D2: true when B started 97 / 98. */
export interface GroundStrikeInputActions {
  standing(w: Wrestler, match: Match): boolean;
  running(w: Wrestler, match: Match): boolean;
}

export interface RopeApronDiveActions {
  readonly running: (w: Wrestler, match: Match) => boolean;
  readonly standing: (w: Wrestler, match: Match) => boolean;
}

/** Blueprint §6: a milestone-4 extension of the existing locomotion handlers. */
export class StrikeInput {
  constructor(
    motion:Locomotion,
    private readonly strikes:Strikes,
    private readonly guard:Guard,
    private readonly grab?:(w:Wrestler,match:Match)=>boolean,
    private readonly taunt?:StandingTauntActions,
    private readonly defense?:DefenseActions,
    private readonly mat?:MatInputActions,
    private readonly handling?:HandlingInputActions,
    private readonly ground?:GroundStrikeInputActions,
    stepOver?:StepOverInputActions,
    private readonly specialCatch?:(w:Wrestler,match:Match)=>boolean,
    private readonly runningGrab?:(w:Wrestler,match:Match,held:boolean)=>boolean,
    private readonly runningGrappleAllowed: RunningGrappleAllowed = humanRunningGrappleOnly,
    /** MISSING-1V1-PART1-SPEC M1-D9: true when a corner A started (or is staging) the second-rope dive 116. */
    private readonly secondRope?:(w:Wrestler,match:Match)=>boolean,
    private readonly ropeApronDives?:RopeApronDiveActions,
  ) {
    motion.setActions({
      standing:(w,m)=>this.standing(w,m),
      running:(w,m)=>this.running(w,m),
      blockedCollision:w=>guard.restartBlock(w),
      stepOver:stepOver?.stepOver,
      hurdle:stepOver?.hurdle,
      crossing:stepOver?.crossing,
    });
  }
  private standing(w:Wrestler,match:Match):boolean {
    if(this.taunt?.corner?.(w,match))return true;
    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D2. Fresh R picks up eligible lying focus; otherwise R guards.
    if((w.pad.pressed&BUTTON.R) && this.handling?.pickUp?.(w,match))return true;
    if(w.pad.down&BUTTON.R){this.guard.start(w,match);return true;}
    // VPG design: MISSING-1V1-PART1-SPEC M1-D9. Corner A at a lying opponent dives before any grab claims A.
    if(this.secondRope?.(w,match))return true;
    if(this.ropeApronDives?.standing(w,match))return true;
    if(w.pad.pressed&BUTTON.A && this.grab?.(w,match))return true;
    // VPG design: GROUND-STRIKES-SPEC GS-D1. B next to a lying focus starts 97 on the press, with no tap/hold wait.
    if((w.pad.down|w.pad.pressed)&BUTTON.B && this.ground?.standing(w,match))return true;
    if((w.pad.down|w.pad.pressed)&BUTTON.B)return this.strikes.requestStanding(w,match);
    if(w.pad.pressed&BUTTON.L && this.defense?.grappleBlock?.(w,match))return true;
    // VPG design: LOCKUP-SPINS-SPEC SP-D5.
    if(w.pad.pressed&BUTTON.C_LEFT && (this.handling?.dazedSpin?.(w,match) || this.mat?.rollover?.(w,match)))return true;
    // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D1.
    if(w.control.kind==="human" && this.specialCatch && !(w.pad.downLast&DPAD) &&
      ((w.pad.down|w.pad.pressed)&DPAD || w.pad.stick.tilted)) {
      const previous=w.input.history[1].stick;
      if(Math.abs(previous.x)<=STICK_TILT && Math.abs(previous.y)<=STICK_TILT && this.specialCatch(w,match))return true;
    }
    if(this.taunt?.standing?.(w,match))return true;
    return false;
  }
  private running(w:Wrestler,match:Match):boolean {
    const body=w.body!;
    if(body.run.bits&0x20)return false;
    if((w.pad.down|w.pad.pressed)&BUTTON.B) {
      const target=body.focus;
      if(!target?.body)return false;
      // VPG design: GROUND-STRIKES-SPEC GS-D2. A declined 98 keeps running; body contact at 66 cm stops the run.
      if(target.posture.lying)return this.ground?.running(w,match) ?? false;
      const corner=!inTransition(target) && (target.state===24 || [3,4].includes(target.state) && (target.body.run.bits&0x28)===0x28);
      // TP-D1 protects the tree-of-woe state. An untargeted running swing can still play.
      const slot=runningStrikeSlot(w.pad,body.run.bits,corner,false);
      if(!this.strikes.start(w,match,7,slot))return false;
      this.strikes.advanceStarted(w,match);
      return true;
    }
    if(w.pad.pressed&BUTTON.R && this.defense?.runningEvadeR?.(w,match))return true;
    if(w.pad.pressed&BUTTON.L && this.defense?.runningEvadeL?.(w,match))return true;
    if(this.ropeApronDives?.running(w,match))return true;
    // RUNNING-GRAPPLE-SPEC RG-D2/RG-D11. A staged selection survives release of A.
    if (w.hasWeapon || !this.runningGrab) return false;
    const target = body.focus;
    if (target?.body && !this.runningGrappleAllowed(w, runningGrappleSlot(w, target))) return false;
    return this.runningGrab(w, match, Boolean(w.pad.down & w.pad.downLast & BUTTON.A));
  }
}
