/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/recoverySelection.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Match } from "./Match";
import type { GetUpBlockers, RecoveryPlayback, StunPlayback } from "./recovery";
import { runningAt } from "./strikeGeometry";
import { isTaunting } from "./taunts";
import type { Wrestler } from "./Wrestler";

/** MOVE-SYSTEM §6.3: end codes 20–47 put a wrestler in 49. */
export const FIRST_LYING_CODE = 20;
export const LAST_LYING_CODE = 47;

/** Numeric resources and approved stand-in playbacks, supplied by src/data. */
export interface RecoveryClipConfig {
  /** Lying loop for each end code 20–47, in code order: pose = code − 19. */
  readonly lyingPoses: readonly number[];
  /** Lying → kneel, by the posture flags the entry end code set (Blueprint §4.3). */
  readonly getUp: { readonly faceUp: number; readonly faceDown: number; readonly sitting: number; readonly sittingFaceDown: number };
  /** Kneel → standing: the second phase of 79. */
  readonly standUp: number;
  readonly dazed: StunPlayback;
  readonly doubledOver: StunPlayback;
}

/**
 * Approved 2026-11-23 selectors for package E (recovery source packet). Tree of woe (52) and the
 * mat roll (153) return null, so `Recovery` keeps reporting their named gaps.
 */
export class RecoverySelection {
  constructor(private readonly config: RecoveryClipConfig) {
    if (config.lyingPoses.length !== LAST_LYING_CODE - FIRST_LYING_CODE + 1) throw new RangeError("Expected one lying pose per end code 20–47");
    for (const plan of [config.dazed, config.doubledOver]) {
      if (plan.recovering.loop) throw new RangeError("A stun recovery animation must finish");
    }
  }

  /** UNVERIFIED: HFSM-BLUEPRINT §7.1: approved wait/recover pairs for 50 and 51; 52 has no approved clip. */
  stun(w: Wrestler): StunPlayback | null {
    return w.state === 50 ? this.config.dazed : w.state === 51 ? this.config.doubledOver : null;
  }

  /**
   * UNVERIFIED: HFSM-BLUEPRINT §7.2: the lying pose whose own end code is the entry code
   * (engine CSV "end code = pose" for poses 1–24; measured for 25–28). It loops while he stays down.
   */
  lying(entryCode: number | null): RecoveryPlayback | null {
    if (entryCode === null || !Number.isInteger(entryCode) || entryCode < FIRST_LYING_CODE || entryCode > LAST_LYING_CODE) return null;
    return { file: this.config.lyingPoses[entryCode - FIRST_LYING_CODE], loop: true, rootMotion: false };
  }

  /**
   * UNVERIFIED: HFSM-BLUEPRINT §7.2: lying → kneel by posture, then kneel → standing, as two steps of 79.
   * The longer "step 2–4" variants and the travelling stand-up have untraced selectors and are not used.
   * 153's clip family is unresolved, so it has no playback.
   */
  getUp(w: Wrestler, state: 79 | 153): readonly RecoveryPlayback[] | null {
    if (state !== 79 || !w.posture.lying) return null;
    const { faceDown, sitting } = w.posture, files = this.config.getUp;
    const file = sitting ? (faceDown ? files.sittingFaceDown : files.sitting) : faceDown ? files.faceDown : files.faceUp;
    return [{ file, loop: false, rootMotion: true }, { file: this.config.standUp, loop: false, rootMotion: true }];
  }

  /** UNVERIFIED: HFSM-BLUEPRINT §7.2: 153 needs the untraced flag +0x94&1, treated as clear. */
  selectGetUp(): 79 { return 79; }

  /**
   * UNVERIFIED: HFSM-BLUEPRINT §7.2: taunting uses the taunt owner's 27/28 query and running-at the approved
   * approaching half-plane; "something blocks him" is untraced and never holds him down.
   */
  blockers(w: Wrestler, match: Match): GetUpBlockers {
    const others = match.wrestlers.filter(other => other !== w);
    return {
      obstructed: false,
      opponentTaunting: others.some(isTaunting),
      opponentRunningAtYou: others.some(other => runningAt(other, w)),
    };
  }

  /** UNVERIFIED: HFSM-BLUEPRINT §7.2: the untraced force-15 lying flag is never set. */
  forceFifteen(): false { return false; }

  /** UNVERIFIED: HFSM-BLUEPRINT §7.2: a type-7 entry success has no traced action; the roll is still consumed. */
  lyingEntrySuccess(): () => void { return () => {}; }
}
