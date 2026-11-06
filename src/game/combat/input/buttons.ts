/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/input/buttons.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
/** Numeric N64 pad bits. State handlers use these words, never device bindings. */
export const BUTTON = {
  A: 0x8000,
  B: 0x4000,
  Z: 0x2000,
  START: 0x1000,
  UP: 0x0800,
  DOWN: 0x0400,
  LEFT: 0x0200,
  RIGHT: 0x0100,
  L: 0x0020,
  R: 0x0010,
  C_UP: 0x0008,
  C_DOWN: 0x0004,
  C_LEFT: 0x0002,
  C_RIGHT: 0x0001,
} as const;

export const BUTTON_BITS: readonly number[] = Object.values(BUTTON);
export const ALL_BUTTONS = BUTTON_BITS.reduce((mask, bit) => mask | bit, 0);
export const DPAD = BUTTON.UP | BUTTON.DOWN | BUTTON.LEFT | BUTTON.RIGHT;
export const STICK_LIMIT = 80;
export const STICK_TILT = 41;

export function assertButtonWord(word: number): void {
  if (!Number.isInteger(word) || word < 0 || word > 0xffff || (word & ALL_BUTTONS) !== word) {
    throw new RangeError(`Invalid virtual pad word: ${word}`);
  }
}

/** Symmetric quantization, including negative half-way values. MOVE-SYSTEM §3.2. */
export function stickAxis(normalized: number): number {
  if (!Number.isFinite(normalized)) throw new RangeError("Stick axis must be finite");
  const scaled = Math.min(1, Math.max(-1, normalized)) * STICK_LIMIT;
  const rounded = Math.sign(scaled) * Math.floor(Math.abs(scaled) + 0.5);
  return rounded === 0 ? 0 : rounded;
}
