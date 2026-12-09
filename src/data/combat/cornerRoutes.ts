/** Package K route metadata keyed by the selected numeric actor file. */
export type CornerSide = "front" | "back";

export interface ElevatedCornerRoute {
  readonly side: CornerSide;
  readonly climbFiles: readonly [actor: number, receiver: number];
  readonly climbRootMotion: boolean;
}

const frontClimb: ElevatedCornerRoute = {
  side: "front", climbFiles: [12099, 12100], climbRootMotion: true,
};
const backClimb: ElevatedCornerRoute = {
  side: "back", climbFiles: [12101, 12102], climbRootMotion: false,
};

export const elevatedCornerStarts: ReadonlyMap<number, ElevatedCornerRoute> = new Map([
  [15598, frontClimb], [15600, frontClimb], [15614, frontClimb],
  [15620, frontClimb], [15626, frontClimb], [15628, frontClimb],
  [15630, frontClimb], [15632, frontClimb], [15678, frontClimb],
  [15698, backClimb], [15702, backClimb], [15718, backClimb],
]);

export function elevatedCornerStart(actorFile: number, flags: number): ElevatedCornerRoute | undefined {
  // PK-C1 / PK-D1: the source lift flag corroborates the reviewed starts.
  return flags & 0x00100000 ? elevatedCornerStarts.get(actorFile) : undefined;
}

export const elevatedCornerReversals: ReadonlyMap<number, ElevatedCornerRoute> = new Map([
  [15602, frontClimb], [15604, frontClimb], [15606, frontClimb], [15616, frontClimb],
  [15704, backClimb],
]);

export const elevatedCornerActorLyingFiles: ReadonlySet<number> = new Set([15598, 15600, 15678, 15606]);
const perchEnding = { endCode: 9, locationCode: 4 } as const;
export const elevatedCornerActorPerchEndings: ReadonlyMap<number, typeof perchEnding> = new Map([
  [15718, perchEnding], [15704, perchEnding],
]);
// UNVERIFIED: elevated-corner-whip-packet §6 PK-D7. Both actors end standing at mat height.
export const elevatedCornerActorLocationOverrides: ReadonlyMap<number, 1> = new Map([[15602, 1], [15616, 1]]);
export const elevatedCornerDefenderRootRebaseFiles: ReadonlySet<number> = new Set([15602, 15616, 15704]);
