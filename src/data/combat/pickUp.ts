/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/pickUp.ts
 *
 * Pick-up (56/57) chain tables, placements, and geometry constants
 * (PICKUP-AND-STEPOVER-SPEC PS-D3..PS-D6).
 */
import type { Vec3 } from "@/game/combat/geometry";

export interface PickUpChain {
  readonly approach: 1 | 2 | 3 | 4;
  readonly form: "long" | "short";
  readonly faceDown: boolean;
  readonly lift: number;
  readonly pull: number | null;
  readonly stand: number;
  readonly counter: number;
  readonly half: number | null; // actor files; receiver = file + 1
  readonly placement: { readonly translation: Vec3; readonly yaw: number }; // cm, degrees
}

const at = (x: number, z: number, yaw: number) =>
  Object.freeze({ translation: Object.freeze({ x, y: 0, z }), yaw });

// UNVERIFIED: PICKUP-AND-STEPOVER-SPEC PS-D4, PS-D6.
// Approaches 1/2 keep the reviewed 2026-11-25 placements (status: likely);
// approaches 3/4 use the PS-D6 compromise placements (status: hypothesis).
export const PICK_UP_CHAINS: readonly PickUpChain[] = Object.freeze([
  Object.freeze({
    approach: 1, form: "long", faceDown: false,
    lift: 12248, pull: 12174, stand: 12178, counter: 12182, half: 12198,
    placement: at(6, 76, 90),
  }),
  Object.freeze({
    approach: 1, form: "short", faceDown: false,
    lift: 12206, pull: null, stand: 12210, counter: 12214, half: null,
    placement: at(6, 76, 90),
  }),
  Object.freeze({
    approach: 2, form: "long", faceDown: false,
    lift: 12250, pull: 12176, stand: 12180, counter: 12184, half: 12200,
    placement: at(-6, 76, 270),
  }),
  Object.freeze({
    approach: 2, form: "short", faceDown: false,
    lift: 12208, pull: null, stand: 12212, counter: 12216, half: null,
    placement: at(-6, 76, 270),
  }),
  Object.freeze({
    approach: 3, form: "long", faceDown: true,
    lift: 12254, pull: 12188, stand: 12192, counter: 12196, half: 12225,
    placement: at(14, 79, 90),
  }),
  Object.freeze({
    approach: 3, form: "short", faceDown: true,
    lift: 12233, pull: null, stand: 12237, counter: 12241, half: null,
    placement: at(-2, 81, 90),
  }),
  Object.freeze({
    approach: 4, form: "long", faceDown: true,
    lift: 12252, pull: 12186, stand: 12190, counter: 12194, half: 12223,
    placement: at(-14, 79, 270),
  }),
  Object.freeze({
    approach: 4, form: "short", faceDown: true,
    lift: 12231, pull: null, stand: 12235, counter: 12239, half: null,
    placement: at(2, 81, 270),
  }),
]);

// VPG design: PICKUP-AND-STEPOVER-SPEC PS-D1, PS-D15. The 64 pick-up tree files, ascending.
export const PICK_UP_FILES: readonly number[] = Object.freeze(
  PICK_UP_CHAINS.flatMap(chain =>
    [chain.lift, chain.pull, chain.stand, chain.counter, chain.half]
      .filter((file): file is number => file !== null)
      .flatMap(actor => [actor, actor + 1]),
  ).sort((a, b) => a - b),
);

export const PICK_UP_BACK_HOLD_LOOP = Object.freeze({ actor: 11909, receiver: 11910 } as const);

// VPG design: PICKUP-AND-STEPOVER-SPEC PS-D3, PS-D5.
export const PICK_UP_RANGE_CM = 100;
export const PICK_UP_MAX_FACING_DEG = 45;
export const PICK_UP_GLIDE_CM_PER_UPDATE = 9;
export const PICK_UP_GLIDE_UPDATES_MIN = 4;
export const PICK_UP_GLIDE_UPDATES_MAX = 10;
export const PICK_UP_POSE_EASE_CM = 20;

export function pickUpChain(approach: 1 | 2 | 3 | 4, form: "long" | "short"): PickUpChain {
  const chain = PICK_UP_CHAINS.find(c => c.approach === approach && c.form === form);
  if (!chain) throw new RangeError(`Unknown pick-up chain: approach ${approach}, form ${form}`);
  return chain;
}
