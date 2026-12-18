/**
 * In-memory integration contract for docs/combat/CPU-BATCH34-OPTIN-SPEC.md (CPU-D1..CPU-D8).
 *
 * `cpuBatch34Plugin(repo, options)` applies the proposed edits in memory while Vite loads modules,
 * so the read-only probe exercises the exact proposed CPU opt-in logic against live `StrikePreview`,
 * all 529 directed Singles certificates, and all 110 M10-08 simulations without touching `src/`,
 * `data/`, `tests/`, or `dist/`.
 */
import { relative } from "node:path";

export interface Edit {
  readonly file: string;
  readonly decision: string;
  readonly find: string;
  readonly replace: string;
}

export interface ContractPluginOptions {
  /** Include optional CPU mat roll-away (153, CPU-D7) in the in-memory transform. */
  readonly enableMatRoll?: boolean;
  /** Include optional CPU standing step-over (158, CPU-D6 alt b) in the in-memory transform. */
  readonly enableStepOver?: boolean;
}

export function buildEdits(options: ContractPluginOptions = {}): readonly Edit[] {
  const matRollDefault = options.enableMatRoll ? "true" : "false";
  const stepOverDefault = options.enableStepOver ? "true" : "false";

  return [
    // ---- 1. src/data/combat/groundGrappleClips.ts (CPU-D4) ----
    {
      file: "src/data/combat/groundGrappleClips.ts",
      decision: "CPU-D4",
      find: `/** GG-D6: retain the Package G ground pairs for CPU certificates. */
const cpuGroundPairs = new Map([
  [15910, 15909], [15976, 15975], [15978, 15977],
  [16423, 16422], [16134, 16133], [16136, 16135],
]);

function reviewedPair(attack: AttackMove, cpu: boolean): readonly [number, number] | null {
  const { actorFile, receiverFile } = attack.master;
  if (clipGap(actorFile) || clipGap(receiverFile)
      || (cpu && cpuGroundPairs.get(receiverFile) !== actorFile)) return null;
  const receiver = clipDefinition(receiverFile);
  if (receiver.placement?.status !== "likely" || receiver.actorPath !== clipDefinition(actorFile).path) return null;
  return [actorFile, receiverFile];
}`,
      replace: `// VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D4. Lift the GG-D6 6-pair CPU freeze: accept every
// Blender-verified \`likely\` ground pair while keeping \`{ cpu: true }\` strict on reviewed continuations.
function reviewedPair(attack: AttackMove): readonly [number, number] | null {
  const { actorFile, receiverFile } = attack.master;
  if (clipGap(actorFile) || clipGap(receiverFile)) return null;
  const receiver = clipDefinition(receiverFile);
  if (receiver.placement?.status !== "likely" || receiver.actorPath !== clipDefinition(actorFile).path) return null;
  return [actorFile, receiverFile];
}`,
    },
    {
      file: "src/data/combat/groundGrappleClips.ts",
      decision: "CPU-D4",
      find: `  const pair = reviewedPair(attack, cpu);`,
      replace: `  const pair = reviewedPair(attack);`,
    },
    {
      file: "src/data/combat/groundGrappleClips.ts",
      decision: "CPU-D4",
      find: `    const continuation = reviewedPair(ending.continuation, cpu);`,
      replace: `    const continuation = reviewedPair(ending.continuation);`,
    },

    // ---- 2. src/game/combat/cpu/types.ts (CPU-D1, CPU-D3, CPU-D5, CPU-D6, CPU-D7) ----
    {
      file: "src/game/combat/cpu/types.ts",
      decision: "CPU-D3/D5/D7",
      find: `  /** Full activation / certified Special! pick when eligible (‰). */
  readonly specialPreference: number;
}`,
      replace: `  /** Full activation / certified Special! pick when eligible (‰). */
  readonly specialPreference: number;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D3. Chance (‰) per voluntary run at a lying foe to throw 98 vs run through / hurdle 159. */
  readonly runningGroundStrike: number;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D5. Base chance (‰) to pick up (56/57) a lying foe when off cooldown. */
  readonly pickUpOpportunity: number;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D7. Chance (‰) per knockdown to roll away (153) from a close standing foe when enabled. */
  readonly matRollOpportunity: number;
}`,
    },
    {
      file: "src/game/combat/cpu/types.ts",
      decision: "CPU-D1",
      find: `export type ActionClass =
  | "taunt" | "strike" | "grapple" | "ground" | "rollover" | "run" | "runningStrike" | "evade" | "guard"
  | "grappleBlock" | "counter" | "pick" | "special" | "release" | "mash" | "transit";`,
      replace: `export type ActionClass =
  | "taunt" | "strike" | "grapple" | "ground" | "groundStrike" | "runningGroundStrike" | "pickUp" | "stepOver"
  | "matRoll" | "rollover" | "run" | "runningStrike" | "evade" | "guard"
  | "grappleBlock" | "counter" | "pick" | "special" | "release" | "mash" | "transit";`,
    },
    {
      file: "src/game/combat/cpu/types.ts",
      decision: "CPU-D1",
      find: `  readonly groundOpeners: readonly CertifiedGroundOpener[];
  readonly rollover: boolean;`,
      replace: `  readonly groundOpeners: readonly CertifiedGroundOpener[];
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / GS-D12. Slots 209-216 + 14 ground reactions loaded. */
  readonly groundStrike: boolean;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / PS-D14. 64 pick-up files + 11909/11910 loaded and host hook enabled. */
  readonly pickUp: boolean;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / PS-D14. Hurdle clip 11980 loaded and host hook enabled. */
  readonly runHurdle: boolean;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / CPU-D6. Standing step-over clip 11979 opt-in (default false in 1v1). */
  readonly stepOver: boolean;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / CPU-D7. Mat roll-away 153 opt-in. */
  readonly matRoll: boolean;
  readonly rollover: boolean;`,
    },

    // ---- 3. src/game/combat/cpu/perception.ts (CPU-D2) ----
    {
      file: "src/game/combat/cpu/perception.ts",
      decision: "CPU-D2",
      find: `  readonly groundSnapshot?: (w: Wrestler) => GroundSnapshot | null;`,
      replace: `  readonly groundSnapshot?: (w: Wrestler) => GroundSnapshot | null;
  readonly pickUpPhase?: (w: Wrestler) => "lift" | "pull" | "half" | "standUp" | "counter" | null;`,
    },
    {
      file: "src/game/combat/cpu/perception.ts",
      decision: "CPU-D2",
      find: `const PAIRED_LEAVES = new Set<number>([
  STATE.ROLLOVER_ACTOR, STATE.ROLLOVER_RECEIVER, STATE.PIN_ACTOR, STATE.PIN_RECEIVER,
  STATE.GROUND_GRAPPLE_ACTOR, STATE.GROUND_GRAPPLE_RECEIVER, STATE.SUBMISSION_ACTOR, STATE.SUBMISSION_RECEIVER,
  STATE.PIN_HOLD_ACTOR, STATE.PIN_HOLD_RECEIVER, STATE.LOCKUP_ACTOR, STATE.LOCKUP_RECEIVER,
  STATE.MOVE_ACTOR, STATE.MOVE_RECEIVER, STATE.GRAB_COUNTER_ACTOR, STATE.GRAB_COUNTER_RECEIVER,
]);
const ATTACK_LEAVES = new Set<number>([
  STATE.RUNNING_STRIKE, STATE.WEAK_STRIKE, STATE.STRONG_STRIKE, STATE.STRIKE_AT_RUNNER, STATE.RECOVERING_ATTACK,
  117, 121, 122, 123,
]);
const REACTION_LEAVES = new Set<number>([
  STATE.STRIKE_REACTION, STATE.KNOCKED_FLAT, STATE.FRESH_CUT, STATE.STAGGERING, STATE.WHIPPED_WALL_CRASH,
  STATE.WHIPPED_POST_CRASH, STATE.ROLL_AWAY,
]);`,
      replace: `const PAIRED_LEAVES = new Set<number>([
  STATE.ROLLOVER_ACTOR, STATE.ROLLOVER_RECEIVER, STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER,
  STATE.PIN_ACTOR, STATE.PIN_RECEIVER,
  STATE.GROUND_GRAPPLE_ACTOR, STATE.GROUND_GRAPPLE_RECEIVER, STATE.SUBMISSION_ACTOR, STATE.SUBMISSION_RECEIVER,
  STATE.PIN_HOLD_ACTOR, STATE.PIN_HOLD_RECEIVER, STATE.LOCKUP_ACTOR, STATE.LOCKUP_RECEIVER,
  STATE.MOVE_ACTOR, STATE.MOVE_RECEIVER, STATE.GRAB_COUNTER_ACTOR, STATE.GRAB_COUNTER_RECEIVER,
]);
const ATTACK_LEAVES = new Set<number>([
  STATE.RUNNING_STRIKE, STATE.WEAK_STRIKE, STATE.STRONG_STRIKE, STATE.STRIKE_AT_RUNNER, STATE.RECOVERING_ATTACK,
  STATE.GROUND_STRIKE, STATE.RUNNING_GROUND_STRIKE,
  117, 121, 122, 123,
]);
const REACTION_LEAVES = new Set<number>([
  STATE.STRIKE_REACTION, STATE.KNOCKED_FLAT, STATE.FRESH_CUT, STATE.STAGGERING, STATE.WHIPPED_WALL_CRASH,
  STATE.WHIPPED_POST_CRASH, STATE.ROLL_AWAY, 99,
]);`,
    },
    {
      file: "src/game/combat/cpu/perception.ts",
      decision: "CPU-D2",
      find: `  // VPG design: LOCKUP-SPINS-SPEC SP-D7.
  STATE.LOCKUP_SPIN_ACTOR, STATE.LOCKUP_SPIN_RECEIVER, STATE.DAZED_SPIN_ACTOR, STATE.DAZED_SPIN_RECEIVER,
]);`,
      replace: `  // VPG design: LOCKUP-SPINS-SPEC SP-D7.
  STATE.LOCKUP_SPIN_ACTOR, STATE.LOCKUP_SPIN_RECEIVER, STATE.DAZED_SPIN_ACTOR, STATE.DAZED_SPIN_RECEIVER,
  // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D2.
  STATE.STEP_OVER,
]);`,
    },
    {
      file: "src/game/combat/cpu/perception.ts",
      decision: "CPU-D2",
      find: `  if (s === STATE.RUNNING || s === STATE.REBOUND || s === STATE.RUNNER_COLLISION) return "run";`,
      replace: `  if (s === STATE.RUNNING || s === STATE.REBOUND || s === STATE.RUNNER_COLLISION || s === STATE.RUN_HURDLE) return "run";`,
    },
    {
      file: "src/game/combat/cpu/perception.ts",
      decision: "CPU-D2",
      find: `  if (pair.kind === "move") return "move";
  return "other";`,
      replace: `  if (pair.kind === "handling") return ports.pickUpPhase?.(pair.actor) === "lift" ? "setup" : "move";
  if (pair.kind === "move") return "move";
  return "other";`,
    },
    {
      file: "src/game/combat/cpu/perception.ts",
      decision: "CPU-D2",
      find: `    const running: VisibleFacts["running"] = (actionId === STATE.RUNNING || actionId === STATE.REBOUND)
      ? ((b.run.bits & 0x20) ? "whipped" : "voluntary")
      : null;`,
      replace: `    const running: VisibleFacts["running"] = (actionId === STATE.RUNNING || actionId === STATE.REBOUND || actionId === STATE.RUN_HURDLE)
      ? (actionId === STATE.RUN_HURDLE ? "voluntary" : (b.run.bits & 0x20) ? "whipped" : "voluntary")
      : null;`,
    },

    // ---- 4. src/game/combat/cpu/actions.ts (CPU-D1, CPU-D3, CPU-D5, CPU-D6, CPU-D7) ----
    {
      file: "src/game/combat/cpu/actions.ts",
      decision: "CPU-D3/D5/D7",
      find: `/** M10-04: a guard holds R for at most five samples. */
export const GUARD_SAMPLES = 5;`,
      replace: `/** M10-04: a guard holds R for at most five samples. */
export const GUARD_SAMPLES = 5;
/** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D3 (safety margin inside GS-D1 120 cm / 29.97° and GS-D2 130 cm / 45°). */
export const GROUND_STRIKE_REACH = 118;
export const GROUND_STRIKE_AIM_DEGREES = 28;
export const RUNNING_GROUND_STRIKE_REACH = 128;
export const RUNNING_GROUND_STRIKE_AIM_DEGREES = 42;
/** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D5 (safety margin inside PS-D3 100 cm / 45°; long lifts are 16-18 updates). */
export const PICK_UP_REACH = 98;
export const PICK_UP_AIM_DEGREES = 42;
export const PICK_UP_HOLD_SAMPLES = 20;
/** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D7. Close standing threat range for 153 roll-away. */
export const MAT_ROLL_THREAT_DISTANCE = 150;`,
    },
    {
      file: "src/game/combat/cpu/actions.ts",
      decision: "CPU-D1",
      find: `  readonly groundOpeners?: readonly CertifiedGroundOpener[];
  readonly rollover?: boolean;`,
      replace: `  readonly groundOpeners?: readonly CertifiedGroundOpener[];
  readonly groundStrike?: boolean;
  readonly pickUp?: boolean;
  readonly runHurdle?: boolean;
  readonly stepOver?: boolean;
  readonly matRoll?: boolean;
  readonly rollover?: boolean;`,
    },
    {
      file: "src/game/combat/cpu/actions.ts",
      decision: "CPU-D1",
      find: `    groundOpeners: Object.freeze((input.groundOpeners ?? []).filter(opener => ok(opener.slot)).map(opener => Object.freeze({ ...opener }))),
    rollover: Boolean(input.rollover),`,
      replace: `    groundOpeners: Object.freeze((input.groundOpeners ?? []).filter(opener => ok(opener.slot)).map(opener => Object.freeze({ ...opener }))),
    groundStrike: Boolean(input.groundStrike),
    pickUp: Boolean(input.pickUp),
    runHurdle: Boolean(input.runHurdle),
    stepOver: Boolean(input.stepOver),
    matRoll: Boolean(input.matRoll),
    rollover: Boolean(input.rollover),`,
    },
    {
      file: "src/game/combat/cpu/actions.ts",
      decision: "CPU-D7",
      find: `  if (STUN_LEAVES.includes(leaf)) {
    if (certificate.mash.stun) actions.push(action("mash:stun", "mash", gesture("tap", BUTTON.B), [leaf], "mash:stun", STUN_LEAVES));
    if ((leaf === 50 || leaf === 51) && certificate.defense.dazedRoll) {
      actions.push(action("counter:dazed", "counter", gesture("tap", BUTTON.L), [leaf], "defense:dazedRoll", [leaf]));
    }
    return actions;
  }`,
      replace: `  if (STUN_LEAVES.includes(leaf)) {
    if (certificate.mash.stun) actions.push(action("mash:stun", "mash", gesture("tap", BUTTON.B), [leaf], "mash:stun", STUN_LEAVES));
    if ((leaf === 50 || leaf === 51) && certificate.defense.dazedRoll) {
      actions.push(action("counter:dazed", "counter", gesture("tap", BUTTON.L), [leaf], "defense:dazedRoll", [leaf]));
    }
    // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D7. Roll away laterally from a close standing opponent at 49 expiry.
    if (leaf === 49 && certificate.matRoll && (self.surface === "ring" || self.surface === "floor")
        && focus && focus.available && focus.surface === self.surface && !focus.posture.lying) {
      const sp = spacingOf(self, focus);
      if (sp.distance <= MAT_ROLL_THREAT_DISTANCE) {
        const rad = self.yaw * Math.PI / 180;
        const latX = Math.cos(rad), latZ = -Math.sin(rad);
        const dot = (focus.pelvis.x - self.pelvis.x) * latX + (focus.pelvis.z - self.pelvis.z) * latZ;
        const side = dot >= 0 ? -1 : 1;
        const dir = cardinalOfVector(side * latX, side * latZ);
        if (dir !== "none") {
          actions.push(action(\`matRoll:\${dir}\`, "matRoll",
            gesture("tap", 0, { direction: DIRECTION_BITS[dir] }), [153], "matRoll", [49, 153]));
        }
      }
    }
    return actions;
  }`,
    },
    {
      file: "src/game/combat/cpu/actions.ts",
      decision: "CPU-D3",
      find: `  if (leaf === 3 && self.visible.running === "voluntary") {
    // GROUND-STRIKES-SPEC GS-D12: no running B at a lying focus, so the CPU never reaches the 98 chooser.
    if (focus && spacing && certificate.runningStrike && spacing.sameSurface && !isUnsupportedTarget(focus)
        && spacing.distance <= STRIKE_REACH && Math.abs(spacing.facingError) <= STRIKE_AIM_DEGREES && !focus.posture.lying) {
      actions.push(action("runningStrike:B", "runningStrike", gesture("tap", BUTTON.B), [192], "running:B", [3, 7]));
    }`,
      replace: `  if (leaf === 3 && self.visible.running === "voluntary") {
    if (focus && spacing && spacing.sameSurface && !isUnsupportedTarget(focus)) {
      if (certificate.runningStrike && !focus.posture.lying
          && spacing.distance <= STRIKE_REACH && Math.abs(spacing.facingError) <= STRIKE_AIM_DEGREES) {
        actions.push(action("runningStrike:B", "runningStrike", gesture("tap", BUTTON.B), [192], "running:B", [3, 7]));
      }
      // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D3 / GS-D12. Certified running ground strike (98).
      if (certificate.groundStrike && focus.leaf === 49 && focus.posture.lying
          && (self.surface === "ring" || self.surface === "floor")
          && spacing.distance < RUNNING_GROUND_STRIKE_REACH
          && Math.abs(spacing.facingError) <= RUNNING_GROUND_STRIKE_AIM_DEGREES) {
        actions.push(action("runningGroundStrike:B", "runningGroundStrike", gesture("tap", BUTTON.B),
          [211, 212, 215, 216], "groundStrike:running", [3, 98]));
      }
    }`,
    },
    {
      file: "src/game/combat/cpu/actions.ts",
      decision: "CPU-D3/D5/D6",
      find: `    if (spacing.sameSurface && focus.leaf === 49 && !targetBlocked && spacing.distance < GROUND_GRAPPLE_RANGE) {
      const atHead = resolveAtHead(self, focus);
      const opener = certificate.groundOpeners.find(entry => entry.atHead === atHead
        && entry.faceDown === focus.posture.faceDown && entry.sitting === focus.posture.sitting);
      const otherEndCertified = certificate.groundOpeners.some(entry => entry.atHead === !atHead
        && entry.faceDown === focus.posture.faceDown && entry.sitting === focus.posture.sitting);
      // Same-tick faceFocus rotates self.pelvis slightly before Mat.resolveAtHead runs; when only
      // one end is certified for this posture, require a clear head/feet margin so it cannot flip.
      const clearEndMargin = otherEndCertified || !focus.head || !focus.feet || Math.abs(
        Math.hypot(self.pelvis.x - focus.head.x, self.pelvis.z - focus.head.z)
        - Math.hypot(self.pelvis.x - focus.feet.x, self.pelvis.z - focus.feet.z),
      ) > 12;
      if (opener && clearEndMargin) {
        actions.push(action(\`ground:\${opener.slot}\`, "ground", gesture("tap", BUTTON.A), [opener.slot], "ground:opener", [1, 70]));
      }
      if (certificate.rollover && !focus.posture.sitting) {
        actions.push(action("rollover", "rollover", gesture("tap", BUTTON.C_LEFT), [54], "ground:rollover", [1, 54]));
      }
    } else if (!focus.posture.lying && !targetBlocked) {
      // GROUND-STRIKES-SPEC GS-D12: the CPU never strikes a lying focus, so it never reaches the 97 / 98 chooser.
      // Opting in later needs a \`groundStrike\` certificate flag, a legal \`groundStrike\` action and a relaxed gate.`,
      replace: `    if (spacing.sameSurface && focus.leaf === 49 && focus.posture.lying && !targetBlocked) {
      const ringOrFloor = self.surface === "ring" || self.surface === "floor";
      if (spacing.distance < GROUND_GRAPPLE_RANGE) {
        const atHead = resolveAtHead(self, focus);
        const opener = certificate.groundOpeners.find(entry => entry.atHead === atHead
          && entry.faceDown === focus.posture.faceDown && entry.sitting === focus.posture.sitting);
        const otherEndCertified = certificate.groundOpeners.some(entry => entry.atHead === !atHead
          && entry.faceDown === focus.posture.faceDown && entry.sitting === focus.posture.sitting);
        // Same-tick faceFocus rotates self.pelvis slightly before Mat.resolveAtHead runs; when only
        // one end is certified for this posture, require a clear head/feet margin so it cannot flip.
        const clearEndMargin = otherEndCertified || !focus.head || !focus.feet || Math.abs(
          Math.hypot(self.pelvis.x - focus.head.x, self.pelvis.z - focus.head.z)
          - Math.hypot(self.pelvis.x - focus.feet.x, self.pelvis.z - focus.feet.z),
        ) > 12;
        if (opener && clearEndMargin) {
          actions.push(action(\`ground:\${opener.slot}\`, "ground", gesture("tap", BUTTON.A), [opener.slot], "ground:opener", [1, 70]));
        }
        if (certificate.rollover && !focus.posture.sitting) {
          actions.push(action("rollover", "rollover", gesture("tap", BUTTON.C_LEFT), [54], "ground:rollover", [1, 54]));
        }
      }
      // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D3 / GS-D12. Certified standing ground strike (97).
      if (certificate.groundStrike && ringOrFloor
          && spacing.distance < GROUND_STRIKE_REACH && Math.abs(spacing.facingError) <= GROUND_STRIKE_AIM_DEGREES) {
        actions.push(action("groundStrike:B", "groundStrike", gesture("tap", BUTTON.B),
          [209, 210, 213, 214], "groundStrike:standing", [1, 97]));
      }
      // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D5 / PS-D14. Certified pick-up (56/57).
      if (certificate.pickUp && ringOrFloor
          && spacing.distance > 0 && spacing.distance < PICK_UP_REACH
          && Math.abs(spacing.facingError) <= PICK_UP_AIM_DEGREES) {
        if (focus.posture.sitting) {
          actions.push(action("pickUp:full", "pickUp", gesture("tap", BUTTON.R), [56], "pickUp:short", [1, 56], "strong"));
        } else {
          actions.push(action("pickUp:full", "pickUp", gesture("hold", BUTTON.R, { samples: PICK_UP_HOLD_SAMPLES }),
            [56], "pickUp:full", [1, 56], "strong"));
          actions.push(action("pickUp:half", "pickUp", gesture("tap", BUTTON.R), [56], "pickUp:half", [1, 56], "weak"));
        }
      }
      // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D6. Optional standing step-over (158) when enabled.
      if (certificate.stepOver && ringOrFloor && !focus.posture.sitting
          && spacing.distance >= 62 && spacing.distance < 98
          && Math.abs(spacing.facingError) <= 18
          && Math.abs(Math.abs(spacing.relativeHeading) - 90) <= 25) {
        actions.push(action("stepOver:158", "stepOver", gesture("tap", BUTTON.C_DOWN), [158], "stepOver:standing", [1, 158]));
      }
    } else if (!focus.posture.lying && !targetBlocked) {`,
    },

    // ---- 5. src/game/combat/cpu/controller.ts (CPU-D5) ----
    {
      file: "src/game/combat/cpu/controller.ts",
      decision: "CPU-D5",
      find: `  // Unexpected engagement appearance/change aborts unresolved standing gestures.
  if (active.startedEngagementId === null && engagement !== null) {
    if (active.action.cls !== "grapple" && active.action.cls !== "ground" && active.action.cls !== "rollover") {
      return false;
    }
  } else if (active.startedEngagementId !== null && engagement?.id !== active.startedEngagementId) {
    return false;
  }

  // Unexpected focus loss during an unresolved targeting hold aborts cleanly.
  if ((active.action.cls === "strike" || active.action.cls === "grapple" || active.action.cls === "ground")
      && active.startedFocusIndex !== null && perception.focusIndex !== active.startedFocusIndex) {
    return false;
  }`,
      replace: `  // Unexpected engagement appearance/change aborts unresolved standing gestures.
  if (active.startedEngagementId === null && engagement !== null) {
    if (active.action.cls !== "grapple" && active.action.cls !== "ground" && active.action.cls !== "rollover"
        && active.action.cls !== "pickUp") {
      return false;
    }
  } else if (active.startedEngagementId !== null && engagement?.id !== active.startedEngagementId) {
    return false;
  }

  // Unexpected focus loss during an unresolved targeting hold aborts cleanly.
  if ((active.action.cls === "strike" || active.action.cls === "grapple" || active.action.cls === "ground"
      || active.action.cls === "groundStrike" || active.action.cls === "pickUp")
      && active.startedFocusIndex !== null && perception.focusIndex !== active.startedFocusIndex) {
    return false;
  }`,
    },

    // ---- 6. src/game/combat/cpu/policy.ts (CPU-D3, CPU-D5, CPU-D6, CPU-D7) ----
    {
      file: "src/game/combat/cpu/policy.ts",
      decision: "CPU-D3/D5/D7",
      find: `export const TAUNT_COOLDOWN_UPDATES = 90;
export const SAFE_TAUNT_DISTANCE = 220;
export const THREAT_TIMEOUT_UPDATES = 30;
export const MIN_MASH_INTERVAL = MAT_MASH_INTERVAL;

/** M10-05 policy table: 30 Hz updates or per-thousand probabilities. */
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
  }),
});`,
      replace: `export const TAUNT_COOLDOWN_UPDATES = 90;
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
    runningGroundStrike: 800,
    pickUpOpportunity: 280,
    matRollOpportunity: 450,
  }),
});`,
    },
    {
      file: "src/game/combat/cpu/policy.ts",
      decision: "CPU-D3/D5/D7",
      find: `export interface PolicyState {
  readonly lastDecisionTick: number | null;
  readonly lastTauntTick: number | null;
  readonly lastMashTick: number | null;
  readonly threat: ThreatObservation | null;
  readonly navigation: NavigationState;
}

export const INITIAL_POLICY_STATE: PolicyState = Object.freeze({
  lastDecisionTick: null,
  lastTauntTick: null,
  lastMashTick: null,
  threat: null,
  navigation: INITIAL_NAVIGATION_STATE,
});`,
      replace: `export interface TokenDecision {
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
  matRoll: null,
  threat: null,
  navigation: INITIAL_NAVIGATION_STATE,
});`,
    },
    {
      file: "src/game/combat/cpu/policy.ts",
      decision: "CPU-D3/D7",
      find: `  const { self, engagement, actions, timing, tick, visibleAction } = perception;
  const make = (
    next: Partial<PolicyState>,
    action: CpuAction | null,
    pad: PadSnapshot | null,
    decisionTick: number | null,
    withheld: string | null,
  ): PolicyDecision => ({
    state: Object.freeze({ ...state, ...next }),`,
      replace: `  const { self, engagement, actions, timing, tick, visibleAction } = perception;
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
    state: Object.freeze({ ...state, consecutiveGroundStrikes: baseGroundStrikes, ...next }),`,
    },
    {
      file: "src/game/combat/cpu/policy.ts",
      decision: "CPU-D7",
      find: `  // 3. Due mash in 49/50/51/52, receiver pins (69/75) and supported submissions (73).
  const mashAction = actions.find(a => a.cls === "mash") ?? null;
  if (mashAction) {
    const interval = Math.max(MIN_MASH_INTERVAL, preset.mashInterval);
    const due = state.lastMashTick === null || tick - state.lastMashTick >= interval;
    if (due) {
      return make({ lastMashTick: tick, threat: null }, mashAction, null, tick, null);
    }
    // Check if a dazed timed counter is also applicable while waiting between mash presses.
    if (self.leaf !== 50 && self.leaf !== 51) {
      return make({}, null, EMPTY_PAD, state.lastDecisionTick, "mash-cadence");
    }
  }`,
      replace: `  // 3. Due mash in 49/50/51/52, receiver pins (69/75) and supported submissions (73), plus optional 153 roll-away direction in 49.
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
  }`,
    },
    {
      file: "src/game/combat/cpu/policy.ts",
      decision: "CPU-D3",
      find: `  // Voluntary running (state 3): running strike in range, else navigation (slide-in / stop / continue).
  if (self.leaf === 3) {
    const runningStrike = actions.find(a => a.cls === "runningStrike") ?? null;
    if (runningStrike) {
      return make({ threat: nextThreat, lastDecisionTick: tick }, runningStrike, null, tick, null);
    }
    const nav = stepNavigation(perception, state.navigation, geometry, certificate, options);
    return make({ threat: nextThreat, navigation: nav.state }, nav.action, nav.pad, state.lastDecisionTick, null);
  }`,
      replace: `  // Voluntary running (state 3): running strike (7) or running ground strike (98) vs run-through / hurdle (159).
  if (self.leaf === 3) {
    const runningStrike = actions.find(a => a.cls === "runningStrike") ?? null;
    if (runningStrike) {
      return make({ threat: nextThreat, lastDecisionTick: tick, consecutiveGroundStrikes: baseGroundStrikes },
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
          threat: nextThreat, lastDecisionTick: tick, runGroundStrike: nextRunGround,
          consecutiveGroundStrikes: baseGroundStrikes + 1,
        }, runGroundStrike, null, tick, null);
      }
    }
    const nav = stepNavigation(perception, state.navigation, geometry, certificate, options);
    return make({ threat: nextThreat, navigation: nav.state, runGroundStrike: nextRunGround, consecutiveGroundStrikes: baseGroundStrikes },
      nav.action, nav.pad, state.lastDecisionTick, null);
  }`,
    },
    {
      file: "src/game/combat/cpu/policy.ts",
      decision: "CPU-D3/D5/D6",
      find: `    // 6b. Ground offense (70/71 opener or 54/55 safe rollover).
    const groundOpeners = sortFreeActions(actions.filter(a => a.cls === "ground"));
    if (groundOpeners.length > 0) {
      const chosen = policyPickUniform(rng, groundOpeners);
      if (chosen) return make({ threat: nextThreat, lastDecisionTick: tick }, chosen, null, tick, null);
    }
    const rollover = actions.find(a => a.cls === "rollover") ?? null;
    if (rollover) {
      return make({ threat: nextThreat, lastDecisionTick: tick }, rollover, null, tick, null);
    }`,
      replace: `    // 6b. Ground offense (pick-up 56/57, ground grapple 70/71, ground strike 97, rollover 54/55, optional step-over 158).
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
    }`,
    },
    {
      file: "src/game/combat/cpu/policy.ts",
      decision: "CPU-D3",
      find: `  // Between free decision ticks: navigate smoothly.
  const nav = stepNavigation(perception, state.navigation, geometry, certificate, options);
  const withheld = !nav.action && (!nav.pad || nav.pad.down === 0) ? nav.reason : null;
  return make({ threat: nextThreat, navigation: nav.state }, nav.action, nav.pad, state.lastDecisionTick, withheld);`,
      replace: `  // Between free decision ticks: navigate smoothly.
  const nav = stepNavigation(perception, state.navigation, geometry, certificate, options);
  const withheld = !nav.action && (!nav.pad || nav.pad.down === 0) ? nav.reason : null;
  return make({ threat: nextThreat, navigation: nav.state, consecutiveGroundStrikes: baseGroundStrikes },
    nav.action, nav.pad, state.lastDecisionTick, withheld);`,
    },

    // ---- 7. src/ui/combat/strikePreview.ts (CPU-D1) ----
    {
      file: "src/ui/combat/strikePreview.ts",
      decision: "CPU-D1",
      find: `  readonly matRoll?: boolean; // VPG design: ROLLAWAY-153-SPEC RA-D11.
  readonly pickUp?: boolean; // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D14.
  readonly stepOver?: boolean; // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D14.`,
      replace: `  readonly matRoll?: boolean; // VPG design: ROLLAWAY-153-SPEC RA-D11.
  readonly pickUp?: boolean; // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D14.
  readonly stepOver?: boolean; // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D14.
  // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1. Per-wrestler opt-in gates (default human-only).
  readonly groundStrikeAllowed?: (w: Wrestler) => boolean;
  readonly pickUpAllowed?: (w: Wrestler) => boolean;
  readonly stepOverAllowed?: (w: Wrestler) => boolean;
  readonly hurdleAllowed?: (w: Wrestler) => boolean;
  readonly matRollAllowed?: (w: Wrestler) => boolean;`,
    },
    {
      file: "src/ui/combat/strikePreview.ts",
      decision: "CPU-D1",
      find: `      selectGetUp: (w, m) => {
        if (!hooks.matRoll || w.control.kind !== "human") return 79;`,
      replace: `      selectGetUp: (w, m) => {
        const allowRoll = hooks.matRollAllowed ? hooks.matRollAllowed(w) : w.control.kind === "human";
        if (!hooks.matRoll || !allowRoll) return 79;`,
    },
    {
      file: "src/ui/combat/strikePreview.ts",
      decision: "CPU-D1",
      find: `        // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D14. Human-only pick-up gated by StrikePreviewHooks.pickUp.
        ...(hooks.pickUp ? { pickUp:(w,m)=>w.control.kind==="human" && this.pickUp.request(w,m) } : {}),
      },
      stepOver:{
        crossing:w=>this.stepOver.crossing(w),
        // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D14. Human-only 158/159 gated by StrikePreviewHooks.stepOver.
        ...(hooks.stepOver ? {
          stepOver:(w,m)=>w.control.kind==="human" && this.stepOver.stepOver(w,m),
          hurdle:(w,body,m)=>w.control.kind==="human" && this.stepOver.hurdle(w,body,m),
        } : {}),
      },
      gettingUpTaunt:(w,m)=>this.taunts.requestGettingUp(w,m),
      // VPG design: GROUND-STRIKES-SPEC GS-D7, D10, D12.
      groundStrike:{
        allowed:w=>w.control.kind==="human",`,
      replace: `        // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / PS-D14.
        ...(hooks.pickUp ? { pickUp:(w,m)=>(hooks.pickUpAllowed ? hooks.pickUpAllowed(w) : w.control.kind==="human") && this.pickUp.request(w,m) } : {}),
      },
      stepOver:{
        crossing:w=>this.stepOver.crossing(w),
        // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / PS-D14.
        ...(hooks.stepOver ? {
          stepOver:(w,m)=>(hooks.stepOverAllowed ? hooks.stepOverAllowed(w) : w.control.kind==="human") && this.stepOver.stepOver(w,m),
          hurdle:(w,body,m)=>(hooks.hurdleAllowed ? hooks.hurdleAllowed(w) : w.control.kind==="human") && this.stepOver.hurdle(w,body,m),
        } : {}),
      },
      gettingUpTaunt:(w,m)=>this.taunts.requestGettingUp(w,m),
      // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / GS-D12.
      groundStrike:{
        allowed:w=>hooks.groundStrikeAllowed ? hooks.groundStrikeAllowed(w) : w.control.kind==="human",`,
    },

    // ---- 8. src/ui/combat/matchBootstrap.ts (CPU-D1, CPU-D2, CPU-D3, CPU-D4, CPU-D5, CPU-D6, CPU-D7) ----
    {
      file: "src/ui/combat/matchBootstrap.ts",
      decision: "CPU-D1",
      find: `import { groundGrappleClips } from "@/data/combat/groundGrappleClips";`,
      replace: `import { groundGrappleClips } from "@/data/combat/groundGrappleClips";
import { groundReactionFiles, groundStrikeSlots } from "@/data/combat/groundStrikes";
import { PICK_UP_BACK_HOLD_LOOP, PICK_UP_FILES } from "@/data/combat/pickUp";
import { RUN_HURDLE_FILE, STEP_OVER_FILE } from "@/data/combat/stepOver";`,
    },
    {
      file: "src/ui/combat/matchBootstrap.ts",
      decision: "CPU-D1",
      find: `export interface HostCertificateOptions {
  readonly clips: ClipLibrary;
  readonly directed: boolean;
  readonly pinSupported: boolean;
  readonly pinHoldReleaseSupported?: boolean;
  readonly submissionCrawlSupported: boolean;
  readonly dazedCounterSupported?: boolean;
  readonly groundReversalSupported?: boolean;
}`,
      replace: `export interface HostCertificateOptions {
  readonly clips: ClipLibrary;
  readonly directed: boolean;
  readonly pinSupported: boolean;
  readonly pinHoldReleaseSupported?: boolean;
  readonly submissionCrawlSupported: boolean;
  readonly dazedCounterSupported?: boolean;
  readonly groundReversalSupported?: boolean;
  readonly groundStrikeSupported?: boolean;
  readonly onDemandGroundMoves?: boolean;
  readonly pickUpSupported?: boolean;
  readonly stepOverSupported?: boolean;
  readonly standingStepOverSupported?: boolean;
  readonly matRollSupported?: boolean;
}

/** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1. Shared two-lock gate callbacks for StrikePreviewHooks. */
export function cpuOptInHooks(
  certificateFor: (w: Wrestler) => CapabilityCertificate | null | undefined,
): Pick<StrikePreviewHooks, "groundStrikeAllowed" | "pickUpAllowed" | "stepOverAllowed" | "hurdleAllowed" | "matRollAllowed"> {
  return Object.freeze({
    groundStrikeAllowed: w => w.control.kind === "human" || Boolean(certificateFor(w)?.groundStrike),
    pickUpAllowed: w => w.control.kind === "human" || Boolean(certificateFor(w)?.pickUp),
    stepOverAllowed: w => w.control.kind === "human" || Boolean(certificateFor(w)?.stepOver),
    hurdleAllowed: w => w.control.kind === "human" || Boolean(certificateFor(w)?.runHurdle),
    matRollAllowed: w => w.control.kind === "human" || Boolean(certificateFor(w)?.matRoll),
  });
}`,
    },
    {
      file: "src/ui/combat/matchBootstrap.ts",
      decision: "CPU-D1",
      find: `      clips,
      directed: Boolean(run.director),
      pinSupported: run.director?.rules.pinfall ?? true,
      pinHoldReleaseSupported: Boolean(run.director),
      submissionCrawlSupported: true,
    },`,
      replace: `      clips,
      directed: Boolean(run.director),
      pinSupported: run.director?.rules.pinfall ?? true,
      pinHoldReleaseSupported: Boolean(run.director),
      submissionCrawlSupported: true,
      groundStrikeSupported: true,
      groundReversalSupported: true,
      onDemandGroundMoves: true,
      pickUpSupported: Boolean(run.director),
      stepOverSupported: Boolean(run.director),
      standingStepOverSupported: ${stepOverDefault},
      matRollSupported: ${matRollDefault},
    },`,
    },
    {
      file: "src/ui/combat/matchBootstrap.ts",
      decision: "CPU-D1",
      find: `  const run = createMatch(prepared, rows, seed, options.hooks, {`,
      replace: `  const run = createMatch(prepared, rows, seed, {
    ...cpuOptInHooks(w => cpuWriters[w.index]?.certificate),
    ...options.hooks,
  }, {`,
    },
    {
      file: "src/ui/combat/matchBootstrap.ts",
      decision: "CPU-D2",
      find: `    groundSnapshot: w => runtime.mat.groundSnapshot(w),`,
      replace: `    groundSnapshot: w => runtime.mat.groundSnapshot(w),
    pickUpPhase: w => runtime.pickUp.phase(w),`,
    },
    {
      file: "src/ui/combat/matchBootstrap.ts",
      decision: "CPU-D4",
      find: `  const certifyGroundAttack = (attack: AttackMove): boolean => {
    if (attack.record.flags & 0x1800) return false;
    const files = groundGrappleClips(actor.moveset, attack, combatCatalog, { cpu: true });
    if (!files) return false;`,
      replace: `  const onDemandGround = options.onDemandGroundMoves ?? true;
  const certifyGroundAttack = (attack: AttackMove): boolean => {
    if (attack.record.flags & 0x1800) return false;
    const files = groundGrappleClips(actor.moveset, attack, combatCatalog, { cpu: true });
    if (!files) return false;
    if (!onDemandGround && !allLoaded(files)) return false;`,
    },
    {
      file: "src/ui/combat/matchBootstrap.ts",
      decision: "CPU-D1/D3/D4/D5/D6/D7",
      find: `  const perchTauntOk = FLYING_SLOTS.some(slot => Boolean(availableAttack(actor.moveset, slot, combatCatalog)))
    && hasTaunt(233, false)
    && allLoaded([12084, 12085, 12086, 12087, 12089, 12090, 12092]);

  const key = [`,
      replace: `  const perchTauntOk = FLYING_SLOTS.some(slot => Boolean(availableAttack(actor.moveset, slot, combatCatalog)))
    && hasTaunt(233, false)
    && allLoaded([12084, 12085, 12086, 12087, 12089, 12090, 12092]);

  // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D3 / GS-D12.
  const groundStrikeOk = (options.groundStrikeSupported ?? true)
    && allLoaded(groundReactionFiles)
    && groundStrikeSlots.every(slot => certifySoloStrike(slot));

  // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D4. Certify all 8 fixed ground reversal odd slots (237-251) + 12157 rise.
  const GROUND_REVERSAL_SLOTS = [237, 239, 241, 243, 245, 247, 249, 251] as const;
  const groundRollOk = (options.groundReversalSupported ?? true)
    && hasLoaded(12157)
    && GROUND_REVERSAL_SLOTS.every(slot => {
      const attack = availableAttack(actor.moveset, slot, combatCatalog);
      return Boolean(attack && certifyGroundAttack(attack));
    });

  // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D5 / CPU-D6 / CPU-D7.
  const pickUpOk = (options.pickUpSupported ?? options.directed)
    && allLoaded(PICK_UP_FILES)
    && allLoaded([PICK_UP_BACK_HOLD_LOOP.actor, PICK_UP_BACK_HOLD_LOOP.receiver]);
  const runHurdleOk = (options.stepOverSupported ?? options.directed) && hasLoaded(RUN_HURDLE_FILE);
  const stepOverOk = (options.standingStepOverSupported ?? ${stepOverDefault}) && hasLoaded(STEP_OVER_FILE);
  const matRollOk = (options.matRollSupported ?? ${matRollDefault})
    && allLoaded([12135, 12136, 12137, 12139, 12140, 12204, 12229]);

  const key = [`,
    },
    {
      file: "src/ui/combat/matchBootstrap.ts",
      decision: "CPU-D1",
      find: `    groundOpeners,
    rollover: allLoaded([12358, 12359, 12360, 12361, 12362, 12363, 12364, 12365, 12366, 12367, 12368, 12369, 12370, 12371, 12372, 12373]),`,
      replace: `    groundOpeners,
    groundStrike: groundStrikeOk,
    pickUp: pickUpOk,
    runHurdle: runHurdleOk,
    stepOver: stepOverOk,
    matRoll: matRollOk,
    rollover: allLoaded([12358, 12359, 12360, 12361, 12362, 12363, 12364, 12365, 12366, 12367, 12368, 12369, 12370, 12371, 12372, 12373]),`,
    },
    {
      file: "src/ui/combat/matchBootstrap.ts",
      decision: "CPU-D4",
      find: `      groundRoll: Boolean(options.groundReversalSupported),`,
      replace: `      groundRoll: groundRollOk,`,
    },
  ];
}

/** Vite plugin applying the proposed CPU Batch 3/4 edits in memory without modifying tracked files. */
export function cpuBatch34Plugin(repo: string, options: ContractPluginOptions = {}) {
  const edits = buildEdits(options);
  const byFile = new Map<string, Edit[]>();
  for (const edit of edits) {
    byFile.set(edit.file, [...(byFile.get(edit.file) ?? []), edit]);
  }
  return {
    name: "cpu-batch34-optin-contract",
    enforce: "pre" as const,
    transform(code: string, id: string) {
      const cleanId = id.split("?")[0];
      const rel = relative(repo, cleanId).replaceAll("\\", "/");
      const list = byFile.get(rel);
      if (!list) return null;
      let out = code;
      for (const edit of list) {
        const first = out.indexOf(edit.find);
        if (first === -1) {
          throw new Error(`[cpu-batch34-contract] Missing anchor in ${rel} (${edit.decision}): ${edit.find.slice(0, 80)}`);
        }
        if (out.indexOf(edit.find, first + 1) !== -1) {
          throw new Error(`[cpu-batch34-contract] Ambiguous anchor in ${rel} (${edit.decision}): ${edit.find.slice(0, 80)}`);
        }
        out = out.slice(0, first) + edit.replace + out.slice(first + edit.find.length);
      }
      return { code: out, map: null };
    },
  };
}
