import type { AttackMove } from "@/game/combat/attackSelection";

export const whipCatchSlots = [86, 88, 90, 92, 94] as const;
export const perchGrabSlots = [141, 142] as const;

// VPG design: CHAINED-COUNTERS-TB-SPEC CT-D3.
const approvedThrowRecords: ReadonlyMap<number, number> = new Map([
  [3182, 487], [3192, 491], [3212, 495], [3262, 512], [3282, 516], [3312, 524],
  [3332, 529], [3412, 548], [3462, 563], [3492, 570], [3512, 574],
  // VPG design: WHIP-PERCH-POLISH-SPEC WP-D2. Shoulder Back Toss 3162, Lou Thesz Presses 3242/3252 and
  // Spinebuster 3392 stay gated (WP-D5, WP-D6).
  [3132, 472], [3152, 479], [3202, 493], [3222, 497], [3302, 522],
  [3342, 531], [3352, 533], [3362, 535], [3432, 556], [3482, 567],
]);

export function isApprovedWhipThrow(move: AttackMove): boolean {
  return approvedThrowRecords.get(move.master.id) === move.record.id;
}

// VPG design: CHAINED-COUNTERS-TB-SPEC CT-D6. Throw 4240 (slot 141).
// VPG design: WHIP-PERCH-POLISH-SPEC WP-D8. Super Back Drop 4250 (slot 142). Rack Em Up 4230 stays gated (WP-D7).
const approvedPerchGrabs: readonly (readonly [slot: number, master: number, record: number, actorFile: number, receiverFile: number])[] = [
  [141, 4240, 715, 15720, 15721],
  [142, 4250, 716, 15724, 15725],
];

export function isApprovedPerchGrab(move: AttackMove): boolean {
  return approvedPerchGrabs.some(([slot, master, record, actorFile, receiverFile]) =>
    move.slot === slot && move.master.id === master && move.record.id === record &&
    move.master.actorFile === actorFile && move.master.receiverFile === receiverFile);
}
