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

/**
 * Combat model root scale (metres per authored skeleton unit) after normalization.
 * The renderer maps 1 game unit (cm) to this many metres, and normalized hit radii
 * rescale each GLB's authored root scale to it (§33 D1, CHAR-D1).
 */
export const COMBAT_MODEL_ROOT_SCALE = 0.01;
