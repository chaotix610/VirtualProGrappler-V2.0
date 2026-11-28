/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/rng.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
const MASK_64 = (1n << 64n) - 1n;
const MASK_63 = (1n << 63n) - 1n;
const MASK_32 = (1n << 32n) - 1n;
const MULTIPLIER = 6364136223846793005n;
/** MOVE-SYSTEM §2: the combat stream. Existing callers keep this default exactly. */
export const DEFAULT_RNG_STREAM = 54n;

/** PCG32 XSH-RR. MOVE-SYSTEM §2; reference seed 42 / stream 54. */
export class SeededRng {
  private state = 0n;
  private readonly increment: bigint;

  /**
   * `stream` selects an independent PCG32 sequence (CPU-SPEC M10-02). It is an
   * unsigned 63-bit selector; omitting it keeps stream 54 and the original
   * two-step initialization, so every existing combat sequence is unchanged.
   */
  constructor(readonly seed: bigint, readonly stream: bigint = DEFAULT_RNG_STREAM) {
    if (seed < 0n || seed > MASK_64) throw new RangeError("Seed must be an unsigned 64-bit integer");
    if (stream < 0n || stream > MASK_63) throw new RangeError("Stream must be an unsigned 63-bit integer");
    this.increment = (stream << 1n) | 1n;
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

  /**
   * Exactly uniform 0..bound-1 for any positive integer bound below 2^32. Like
   * `draw()`, it rejects the incomplete low bucket; `below(1000)` consumes and
   * returns exactly what `draw()` would.
   */
  below(bound: number): number {
    if (!Number.isInteger(bound) || bound < 1 || bound > 0xffffffff) throw new RangeError("Bound must be an integer in 1..2^32-1");
    const threshold = 0x100000000 % bound;
    let value: number;
    do { value = this.nextUint32(); } while (value < threshold);
    return value % bound;
  }

  /** REVERSALS §2.8: P=0 consumes no draw; all positive P use R <= P. */
  roll(probability: number): boolean {
    if (!Number.isFinite(probability)) throw new RangeError("Probability must be finite");
    const chance = Math.max(0, Math.min(1000, probability));
    return chance > 0 && this.draw() <= chance;
  }

  get stateHex(): string { return this.state.toString(16).padStart(16, "0"); }
}
