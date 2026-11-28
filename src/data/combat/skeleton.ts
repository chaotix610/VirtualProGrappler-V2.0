import catalog from "#data/animations/animations.json";

export const jointNames: readonly string[] = Object.freeze(catalog.skeleton.map(joint => joint.node));
export const jointParents: readonly number[] = Object.freeze(catalog.skeleton.map(
  joint => joint.parent === null ? -1 : jointNames.indexOf(joint.parent),
));

/** Roster GLB aliases in animation-catalog order (independent of skin index). */
export const modelBoneNames = Object.freeze([
  "Pelvis", "LowerAbdomen", "UpperBody", "Neck", "Head", "LeftLowerLeg", "LeftUpperLeg",
  "LeftFoot", "LeftHand", "LeftFingers", "LeftForearm", "LeftUpperArm", "RightLowerLeg",
  "RightUpperLeg", "RightFoot", "RightForearm", "RightHand", "RightFingers", "RightUpperArm",
]);
