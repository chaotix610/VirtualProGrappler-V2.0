import { BODY_RADIUS } from "./collision";
import { distance, rotate, sideOf } from "./geometry";
import type { Vec2 } from "./geometry";
import { LOCATION } from "./location";
import { GROUND_GRAPPLE_RANGE } from "./matRules";
import { lyingPoseFile } from "./reactionRules";
import { inTransition } from "./transitions";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

export type MatApproach = 1 | 2 | 3 | 4;

/** Cardinal sector around the target's authored lying root. Face-up poses have their head along local -Z. */
export function matApproach(actor: Vec2, target: Vec2, targetYaw: number, faceDown: boolean): MatApproach {
  const local = rotate({ x: actor.x - target.x, y: 0, z: actor.z - target.z }, -targetYaw);
  const direction = faceDown ? -1 : 1;
  const sector = sideOf({ x: local.x * direction, z: local.z * direction });
  return ([3, 2, 1, 4] as const)[sector];
}

/** Use the same mat reach and transition protection for standing grapple and rollover. */
export function isDownedMatContact(actor: Wrestler, target: Wrestler): boolean {
  const a = actor.body, b = target.body;
  if (target === actor || !a?.available || !b?.available || !b.animation || target.engagement ||
    target.state !== STATE.LYING || inTransition(target) || a.loc.bits !== b.loc.bits ||
    (b.loc.bits !== LOCATION.RING && b.loc.bits !== LOCATION.FLOOR) || a.position.y !== b.position.y) return false;
  const pelvis = a.pelvis, joints = b.joints;
  if (distance(pelvis, joints[0]) < GROUND_GRAPPLE_RANGE) return true;
  // A settled, authored mat pose can make direct head or foot contact outside pelvis range.
  // CPU navigation still uses its existing certified pelvis range.
  return actor.control.kind === "human" && b.animation.loop &&
    b.animation.clip.file === lyingPoseFile(target.lastEndCode ?? -1) &&
    [joints[4], joints[7], joints[14]].some(joint => distance(pelvis, joint) <= 2 * BODY_RADIUS);
}
