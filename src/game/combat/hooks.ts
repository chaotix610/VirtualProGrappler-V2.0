/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/hooks.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Match } from "./Match";
import type { Wrestler } from "./Wrestler";

/** Integration contracts only: the director and CPU documents do not exist yet. */
export interface DirectorHooks {
  beforeWrestlers?(match: Match): void;
  afterWrestlers?(match: Match): void;
}

export interface ControlHooks {
  readonly kind: "human" | "cpu";
  writePad?(wrestler: Wrestler, match: Match): void;
}

export interface RegionHooks {
  spirit?(wrestler: Wrestler, match: Match): void;
  condition?(wrestler: Wrestler, match: Match): void;
  timers?(wrestler: Wrestler, match: Match): void;
}

export interface AnimationHooks {
  samplePose?(wrestler: Wrestler, match: Match): void;
}
