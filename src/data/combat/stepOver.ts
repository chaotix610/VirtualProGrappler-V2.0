/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/stepOver.ts
 *
 * Step-over (158) and running hurdle (159) constants and pose allow-lists
 * (PICKUP-AND-STEPOVER-SPEC PS-D10..PS-D13).
 */

export const STEP_OVER_FILE = 11979;
export const RUN_HURDLE_FILE = 11980;

// VPG design: PICKUP-AND-STEPOVER-SPEC PS-D10.
export const STEP_OVER_RANGE_CM = 100;
export const STEP_OVER_MIN_AHEAD_CM = 60;
export const STEP_OVER_START_GAP_CM = 95;
export const STEP_OVER_GLIDE_UPDATES = 5;

// VPG design: PICKUP-AND-STEPOVER-SPEC PS-D12, PS-D13.
export const HURDLE_TRIGGER_CM = 66;
export const HURDLE_MIN_AHEAD_CM = 50;
export const STEP_OVER_POSE_EASE_CM = 20;
export const HURDLE_POSE_EASE_CM = 30;
export const HURDLE_EXIT_EASE_CM = 30;

// VPG design: PICKUP-AND-STEPOVER-SPEC PS-D10, PS-D12.
export const CROSSING_MAX_OFF_PERPENDICULAR_DEG = 30;
export const CROSSING_MAX_LATERAL_CM = 20;

// VPG design: PICKUP-AND-STEPOVER-SPEC PS-D10.
export const STEP_OVER_CROSSABLE_END_CODES: ReadonlySet<number> = new Set([
  20, 21, 25, 29, 31, 38, 39, 46, 47,
]);

// VPG design: PICKUP-AND-STEPOVER-SPEC PS-D12.
export const HURDLE_CROSSABLE_END_CODES: ReadonlySet<number> = new Set([
  20, 21, 25, 27, 29, 31, 38, 39, 41, 42, 43, 46, 47,
]);
