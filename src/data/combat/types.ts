/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/types.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
export type Part = "head" | "body" | "arms" | "legs" | "flying";
export interface MoveRecord {
  readonly id: number;
  readonly key: string;
  readonly name: string;
  readonly actorFile: number | null;
  readonly receiverFile: number | null;
  readonly baseDamage: number;
  readonly specialDamage: number;
  readonly specialDamageIfPreviousRecord: number;
  readonly knockoutChance: number;
  readonly bleedChance: number;
  readonly ownSpiritGain: number;
  readonly theirSpiritChange: number;
  readonly diveMissSpirit: number;
  readonly pinChance: number;
  readonly linkSlot: number;
  readonly technicalNoHealthLoss: boolean;
  readonly noReturnToStance: boolean;
  readonly worksOnGiant: boolean;
  readonly reversible: boolean;
  readonly submission: boolean;
  readonly ropeBreakApplies: boolean;
  readonly endsInPin: boolean;
  readonly noCrawlToTheRopes: boolean;
  readonly ignoresTheRopes: boolean;
  readonly partUsed: Part;
  readonly partHit: Part;
  readonly jointDamage: readonly number[];
  readonly strikePoints: readonly number[];
  readonly reactionClass: number;
  readonly specialReactionIndex: number;
  readonly diveAimJoint: number;
  readonly diveReach: number;
  readonly flags: number;
}
export interface MoveMaster {
  readonly id: number;
  readonly record: number;
  readonly actorFile: number;
  readonly receiverFile: number;
  readonly familyBase: number;
  readonly noAnimation: boolean;
}
export type Fill = "stored" | "fixed" | "derived" | "continuation";
export interface ResolvedSlot {
  readonly slot: number;
  readonly master: number;
  readonly record: number;
  readonly filledBy: Fill;
  readonly continuationSlot: number | null;
  readonly parentSlot: number | null;
}
export interface ResolvedMoveset {
  readonly slots: ReadonlyMap<number, ResolvedSlot | null>;
  /** VPG design: numeric availability, with no invented legacy bit positions. */
  readonly capabilities: ReadonlySet<number>;
  readonly continuations: ReadonlyMap<number, number>;
}
export interface Profile {
  readonly id: string;
  readonly name: string;
  readonly shortName?: string;
  readonly displayName?: string;
  readonly rosterIndex: number;
  readonly costumeIndices: readonly number[];
  readonly sourceParameters: readonly number[];
  readonly parameters: readonly number[];
  readonly weightLb: number;
  readonly weightFactor: number;
  readonly weightClass: number;
}
export interface AuthoredProfile extends Profile {
  readonly shortName: string;
}
/** Scalar readback from the handler that selected the move. */
export interface ActiveMoveIdentity {
  readonly slot: number | null;
  readonly master: number | null;
  readonly record: number | null;
  readonly owner: number;
  readonly ownerId: string | null;
  readonly nextSlot: number | null;
}
export interface AnimationTiming {
  readonly file: number;
  readonly length: number;
  readonly endCode: number;
  readonly endTurn: number;
  readonly repeat: boolean;
  readonly locationCode: number;
  readonly windowBegin: number;
  readonly windowEnd: number;
  readonly reversalFrame: number;
  readonly rawBytes: readonly number[];
}
export interface ReversalVariantRow {
  readonly record: number;
  readonly reversible: boolean;
  /** Variant offsets n (0..3) indexed by defender reversal style 0..5. */
  readonly styles: readonly [number, number, number, number, number, number];
}
