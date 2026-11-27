import { rotate, sideOf } from "./geometry";
import type { Vec2 } from "./geometry";

export type MatApproach = 1 | 2 | 3 | 4;

/** Cardinal sector around the target's authored lying root. Face-up poses have their head along local -Z. */
export function matApproach(actor: Vec2, target: Vec2, targetYaw: number, faceDown: boolean): MatApproach {
  const local = rotate({ x: actor.x - target.x, y: 0, z: actor.z - target.z }, -targetYaw);
  const direction = faceDown ? -1 : 1;
  const sector = sideOf({ x: local.x * direction, z: local.z * direction });
  return ([3, 2, 1, 4] as const)[sector];
}
