// VPG design: ROLLAWAY-153-SPEC RA-D4/RA-D6.
import type { Vec2 } from "@/game/combat/geometry";
import type { RecoveryPlayback, RecoverySequence } from "@/game/combat/recovery";

export const MAT_ROLL_TRAVEL_12139 = Object.freeze([
  5.03, 5.03, 5.01, 5.17, 5.09, 5.13, 5.64, 5.57, 5.59, 5.60, 6.43,
  6.58, 6.18, 5.87, 4.89, 5.18, 2.38, 2.32, 2.20, 2.24, 2.15, 2.16, 0,
]);
export const MAT_ROLL_TRAVEL_12140 = Object.freeze([
  -4.52, -4.63, -4.73, -4.76, -4.30, -4.77, -4.45, -4.19, -3.97, -3.85, -4.61,
  -4.69, -6.27, -6.16, -6.18, -6.07, -4.55, -4.70, -3.24, -3.27, -3.37, -3.25, 0,
]);

export interface MatRollPlan {
  readonly id: string;
  readonly posture: "faceUp" | "faceDown" | "sitting" | "allFours";
  readonly side: -1 | 1;
  readonly kind: "full" | "half" | "rollOut";
  readonly phases: RecoverySequence;
  readonly travel: Readonly<Vec2>;
  readonly lead: number;
}

// VPG design: ROLLAWAY-153-SPEC RA-D8. Pelvis depth from the obstructing rope plane and signed offset toward the stepped corner (cm).
export const MAT_ROLL_OUT_BANDS = Object.freeze({
  faceDown: Object.freeze({ depthMin: 60, depthMax: 80, alongMin: -160, alongMax: 140 }),
  faceUp: Object.freeze({ depthMin: 100, depthMax: 110, alongMin: -180, alongMax: 120 }),
});

function phase(file: number, rootMotion: boolean, options: Omit<RecoveryPlayback, "file" | "loop" | "rootMotion"> = {}): RecoveryPlayback {
  return Object.freeze({ file, loop: false, rootMotion, ...options });
}

const rightEntry = phase(12135, true);
const leftEntry = phase(12137, true);
const gather = phase(12136, false);
const cyclePositive = phase(12139, false, { travel: MAT_ROLL_TRAVEL_12139 });
const cycleNegative = phase(12140, false, { travel: MAT_ROLL_TRAVEL_12140 });
const ungather = phase(12136, false, { reverse: true, rebase: true });
const turnedUngather = Object.freeze({ ...ungather, turn: 180 });
const getUp = [phase(12158, true, { rebase: true }), phase(12157, true)] as const;
const floorGetUp = [phase(12153, true, { turn: 180, rebase: true }), phase(12157, true)] as const;
const rollOutPositive = phase(12141, true, { rebase: true });
const rollOutNegative = phase(12142, true, { rebase: true });
const turnedRollOutPositive = phase(12141, true, { turn: 180, rebase: true });
const turnedRollOutNegative = phase(12142, true, { turn: 180, rebase: true });

function plan(id: string, posture: "faceUp" | "faceDown", side: -1 | 1, kind: "full" | "half",
  x: number, z: number, lead: number, [first, ...rest]: RecoverySequence): MatRollPlan {
  const phases: RecoverySequence = Object.freeze([first, ...rest, ...getUp]);
  return Object.freeze({ id, posture, side, kind, phases, travel: Object.freeze({ x, z }), lead });
}

function rollOutPlan(id: string, posture: "faceUp" | "faceDown", side: -1 | 1,
  x: number, lead: number, [first, ...rest]: RecoverySequence): MatRollPlan {
  const phases: RecoverySequence = Object.freeze([first, ...rest, ...floorGetUp]);
  return Object.freeze({ id, posture, side, kind: "rollOut", phases, travel: Object.freeze({ x, z: 0 }), lead });
}

function bridgedPlan(id: string, posture: "sitting" | "allFours", base: MatRollPlan, bridge: RecoveryPlayback, z: number): MatRollPlan {
  const [entry, ...rest] = base.phases;
  const phases: RecoverySequence = Object.freeze([bridge, Object.freeze({ ...entry, rebase: true }), ...rest]);
  return Object.freeze({ ...base, id, posture, phases, travel: Object.freeze({ x: base.travel.x, z: base.travel.z + z }) });
}

const r1 = plan("R1", "faceUp", -1, "full", -152.5, 40, 84,
  [rightEntry, Object.freeze({ ...cyclePositive, turn: 180, rebase: true }), ungather]);
const r0 = plan("R0", "faceUp", -1, "half", -51, 40, 85, [rightEntry, turnedUngather]);
const l1 = plan("L1", "faceUp", 1, "full", 149.5, 40, 76,
  [leftEntry, Object.freeze({ ...cycleNegative, turn: 180, rebase: true }), ungather]);
const l0 = plan("L0", "faceUp", 1, "half", 49, 40, 76, [leftEntry, turnedUngather]);
const d1 = plan("D1", "faceDown", 1, "full", 103.5, -40, 84, [gather, cyclePositive, ungather]);
const d1l = plan("D1L", "faceDown", -1, "full", -98.5, -40, 76, [gather, cycleNegative, ungather]);
const sittingBridge = phase(12204, true);
const allFoursBridge = phase(12229, true);

// Within a posture and side, consider the full plan before the half plan.
export const MAT_ROLL_PLANS = Object.freeze([
  r1, r0, l1, l0, d1, d1l,
  bridgedPlan("S1", "sitting", r1, sittingBridge, -13),
  bridgedPlan("S0", "sitting", r0, sittingBridge, -13),
  bridgedPlan("S1L", "sitting", l1, sittingBridge, -13),
  bridgedPlan("S0L", "sitting", l0, sittingBridge, -13),
  bridgedPlan("F1", "allFours", d1, allFoursBridge, 10),
  bridgedPlan("F1L", "allFours", d1l, allFoursBridge, 10),
]);

// VPG design: ROLLAWAY-153-SPEC RA-D8. Stage B ring-to-floor roll-outs (15 + 44 + 33 + 10 = 102 updates).
// Face-up entries turn 180 into 12141/12142 so clip +X (-188) continues 12135 (-49) and clip -X (+196) continues 12137 (+51).
export const MAT_ROLL_OUT_PLANS = Object.freeze([
  rollOutPlan("Rout", "faceUp", -1, -237, 72, [rightEntry, turnedRollOutPositive]),
  rollOutPlan("Lout", "faceUp", 1, 247, 72, [leftEntry, turnedRollOutNegative]),
  rollOutPlan("Dout", "faceDown", 1, 188, 72, [gather, rollOutPositive]),
  rollOutPlan("DoutL", "faceDown", -1, -196, 72, [gather, rollOutNegative]),
]);
