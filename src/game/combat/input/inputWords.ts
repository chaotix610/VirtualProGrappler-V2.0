/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/input/inputWords.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { BUTTON_BITS, STICK_LIMIT, STICK_TILT, assertButtonWord } from "./buttons";

export const INPUT_HISTORY_LENGTH = 10;
export const HOLD_UPDATES = 8;
export type TapHold = "pending" | "tap" | "hold";

/** A virtual pad snapshot. `pressed` includes edges latched between logic ticks. */
export interface PadSnapshot {
  readonly down: number;
  readonly pressed: number;
  readonly stick: Readonly<{ x: number; y: number }>;
}

export interface PadSource {
  sample(): PadSnapshot;
}

export interface InputWords extends PadSnapshot {
  readonly downLast: number;
  readonly recent: number;
  readonly stick: Readonly<{ x: number; y: number; tilted: boolean }>;
  tapHold(button: number): TapHold;
  heldUpdates(button: number): number;
  /** Zero is this update; Infinity means absent from the ten-sample history. */
  pressAge(button: number): number;
}

export const EMPTY_PAD: PadSnapshot = Object.freeze({
  down: 0, pressed: 0, stick: Object.freeze({ x: 0, y: 0 }),
});
export const UNCONNECTED_PAD: PadSource = Object.freeze({ sample: () => EMPTY_PAD });

/** One history advance per wrestler per 30 Hz update. No devices or wall-clock time. */
export class InputHistory {
  private samples: readonly PadSnapshot[] = Array.from({ length: INPUT_HISTORY_LENGTH }, () => EMPTY_PAD);
  private held = new Map<number, number>();
  private decisions = new Map<number, TapHold>();
  private count = 0;

  get sampleCount(): number { return this.count; }
  /** Newest first, including initial neutral samples. */
  get history(): readonly PadSnapshot[] { return this.samples; }

  reset(): void {
    this.samples = Object.freeze(Array.from({ length: INPUT_HISTORY_LENGTH }, () => EMPTY_PAD));
    this.held.clear();
    this.decisions.clear();
  }

  sample(snapshot: PadSnapshot): InputWords {
    assertButtonWord(snapshot.down);
    assertButtonWord(snapshot.pressed);
    for (const axis of [snapshot.stick.x, snapshot.stick.y]) {
      if (!Number.isInteger(axis) || Math.abs(axis) > STICK_LIMIT) {
        throw new RangeError("Virtual stick axes must be integers in -80..80");
      }
    }
    // Device adapters may report a held button without reporting an edge. The
    // history repairs that missing edge by comparing consecutive down words,
    // while `pressed` still preserves an explicitly latched edge from a pad.
    const previous = this.samples[0];
    const pressed = snapshot.pressed | (snapshot.down & ~previous.down);
    const current: PadSnapshot = Object.freeze({
      down: snapshot.down,
      pressed,
      stick: Object.freeze({ x: snapshot.stick.x, y: snapshot.stick.y }),
    });

    for (const bit of BUTTON_BITS) {
      const isDown = (current.down & bit) !== 0;
      const wasDown = (previous.down & bit) !== 0;
      const isPress = (pressed & bit) !== 0;
      // `held` counts simulation updates, not milliseconds. That keeps tap /
      // hold behavior identical on a fast and slow display as long as both
      // use the same fixed 30 Hz update stream.
      const held = isDown ? (isPress ? 1 : (this.held.get(bit) ?? 0) + 1) : 0;
      this.held.set(bit, held);
      if (isPress) this.decisions.set(bit, isDown ? "pending" : "tap");
      if (held >= HOLD_UPDATES) this.decisions.set(bit, "hold");
      else if (!isDown && wasDown && this.decisions.get(bit) === "pending") {
        this.decisions.set(bit, "tap");
      }
    }

    // Store newest first so pressAge(0) means “pressed this update”. The
    // bounded array is also why a missing press is reported as Infinity.
    this.samples = Object.freeze([current, ...this.samples.slice(0, INPUT_HISTORY_LENGTH - 1)]);
    this.count++;
    // Capture values so retaining old InputWords never exposes a later tick's data.
    const held = new Map(this.held);
    const decisions = new Map(this.decisions);
    const samples = this.samples;
    return Object.freeze({
      ...current,
      downLast: previous.down,
      recent: current.down | current.pressed | previous.down | previous.pressed,
      stick: Object.freeze({
        ...current.stick,
        tilted: Math.abs(current.stick.x) > STICK_TILT || Math.abs(current.stick.y) > STICK_TILT,
      }),
      tapHold: (button: number): TapHold => decisions.get(button) ?? "pending",
      heldUpdates: (button: number): number => held.get(button) ?? 0,
      pressAge: (button: number): number => {
        const age = samples.findIndex(sample => (sample.pressed & button) !== 0);
        return age < 0 ? Infinity : age;
      },
    });
  }
}

export function neutralInputWords(): InputWords {
  return new InputHistory().sample(EMPTY_PAD);
}
