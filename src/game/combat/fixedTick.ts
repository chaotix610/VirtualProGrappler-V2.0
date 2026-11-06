/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/fixedTick.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
export const UPDATES_PER_SECOND = 30;
export const UPDATE_MS = 1000 / UPDATES_PER_SECOND;

/** Display-time adapter. Match.update itself never reads the clock. */
export class FixedTick {
  private pending = 0;

  constructor(private readonly update: () => void) {}

  advance(elapsedMs: number): number {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
      throw new RangeError("Elapsed time must be finite and nonnegative");
    }
    this.pending += elapsedMs * UPDATES_PER_SECOND;
    let updates = 0;
    // Tolerance only covers floating point addition at an exact tick boundary.
    while (this.pending + 1e-7 >= 1000) {
      this.pending = Math.max(0, this.pending - 1000);
      this.update();
      updates++;
    }
    return updates;
  }

  get alpha(): number { return this.pending / 1000; }
  reset(): void { this.pending = 0; }
}
