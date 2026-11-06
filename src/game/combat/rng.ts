/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/rng.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
const MASK_64 = (1n << 64n) - 1n;
const MASK_32 = (1n << 32n) - 1n;
const MULTIPLIER = 6364136223846793005n;
const STREAM = 54n;

/** PCG32 XSH-RR. MOVE-SYSTEM §2; reference seed 42 / stream 54. */
export class SeededRng {
  private state = 0n;
  private readonly increment = (STREAM << 1n) | 1n;

  constructor(readonly seed: bigint) {
    if (seed < 0n || seed > MASK_64) throw new RangeError("Seed must be an unsigned 64-bit integer");
    this.nextUint32();
    this.state = (this.state + seed) & MASK_64;
    this.nextUint32();
  }

  nextUint32(): number {
    const previous = this.state;
    this.state = (previous * MULTIPLIER + this.increment) & MASK_64;
    const value = Number((((previous >> 18n) ^ previous) >> 27n) & MASK_32);
    const rotation = Number(previous >> 59n);
    return ((value >>> rotation) | (value << ((-rotation) & 31))) >>> 0;
  }

  /** Exactly uniform 0..999: reject the incomplete low bucket (2^32 % 1000 = 296). */
  draw(): number {
    let value: number;
    do { value = this.nextUint32(); } while (value < 296);
    return value % 1000;
  }

  /** REVERSALS §2.8: P=0 consumes no draw; all positive P use R <= P. */
  roll(probability: number): boolean {
    if (!Number.isFinite(probability)) throw new RangeError("Probability must be finite");
    const chance = Math.max(0, Math.min(1000, probability));
    return chance > 0 && this.draw() <= chance;
  }

  get stateHex(): string { return this.state.toString(16).padStart(16, "0"); }
}
