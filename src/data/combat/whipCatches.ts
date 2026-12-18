import type { AttackMove } from "@/game/combat/attackSelection";

export const whipCatchSlots = [86, 88, 90, 92, 94] as const;
export const perchGrabSlots = [141, 142] as const;

// VPG design: CHAINED-COUNTERS-TB-SPEC CT-D3.
const approvedThrowRecords: ReadonlyMap<number, number> = new Map([
  [3182, 487], [3192, 491], [3212, 495], [3262, 512], [3282, 516], [3312, 524],
  [3332, 529], [3412, 548], [3462, 563], [3492, 570], [3512, 574],
]);

export function isApprovedWhipThrow(move: AttackMove): boolean {
  return approvedThrowRecords.get(move.master.id) === move.record.id;
}

// VPG design: CHAINED-COUNTERS-TB-SPEC CT-D6.
export function isApprovedPerchGrab(move: AttackMove): boolean {
  return move.slot === 141 && move.master.id === 4240 && move.record.id === 715 &&
    move.master.actorFile === 15720 && move.master.receiverFile === 15721;
}
