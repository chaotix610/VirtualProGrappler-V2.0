import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

/** TP-D1–D3: protect committed transitions while leaving settled postures attackable. */
export function inTransition(w: Wrestler): boolean {
  switch (w.state) {
    case STATE.GETTING_UP:
    case STATE.MAT_ROLL:
    case STATE.BACK_TO_STANCE:
    case STATE.TREE_OF_WOE:
    case STATE.LEAVE_RING:
    case STATE.ENTER_RING:
    case STATE.SLIDE_IN:
    case STATE.OVER_TOP_ROPE:
    case STATE.WHIP_CORNER_TURN:
    case STATE.WHIPPED_WALL_CRASH:
    case STATE.WHIPPED_POST_CRASH:
    case STATE.ROLL_AWAY:
    // VPG design: LOCKUP-SPINS-SPEC SP-D7.
    case STATE.LOCKUP_SPIN_ACTOR:
    case STATE.LOCKUP_SPIN_RECEIVER:
    case STATE.DAZED_SPIN_ACTOR:
    case STATE.DAZED_SPIN_RECEIVER:
    // VPG design: HANDLING-STATES-SPEC HS-D12
    case STATE.CARRYING:
    case STATE.CARRIED:
    // VPG design: TEST-OF-STRENGTH-SPEC TS-D6.
    case STATE.STRENGTH_ENTRY_ACTOR:
    case STATE.STRENGTH_ENTRY_RECEIVER:
    case STATE.STRENGTH_EXCHANGE_ACTOR:
    case STATE.STRENGTH_EXCHANGE_RECEIVER:
    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D15.
    case STATE.PICK_UP_ACTOR:
    case STATE.PICK_UP_RECEIVER:
    case STATE.STEP_OVER:
    case STATE.RUN_HURDLE:
    // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D2.
    case STATE.WHIP_CATCH_ACTOR:
    case STATE.WHIP_CATCH_RECEIVER:
    // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D4.
    case STATE.PERCH_GRAB_ACTOR:
    case STATE.PERCH_GRAB_RECEIVER:
      return true;
    case STATE.TURNBUCKLE_CLIMB:
      return w.step !== 3;
    case STATE.DAZED:
    case STATE.DOUBLED_OVER:
      return w.step === 1;
    case STATE.ROPE_LEAN: {
      const file = w.body?.animation?.clip.file;
      return file === 12147 || file === 12149;
    }
    case STATE.CORNER_STUCK: {
      const player = w.body?.animation;
      const file = player?.clip.file;
      // The alternate corner clip is also used as the settled dazed loop.
      return file === 12052 || file === 12058 || file === 12059 || (file === 12057 && !player?.loop);
    }
    default:
      return false;
  }
}
