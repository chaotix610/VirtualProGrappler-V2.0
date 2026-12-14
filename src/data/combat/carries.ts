/**
 * Carry families for the 89/90 handling states.
 * File: src/data/combat/carries.ts
 *
 * VPG design + UNVERIFIED measurements: HANDLING-STATES-SPEC HS-D5..HS-D10. The values come from the
 * handling-states packet (`docs/animations/handling-states-packet/analysis.json`, §3.1–§3.5).
 */
import type { CarryDefinition } from "@/game/combat/carries";

export type { CarryDefinition } from "@/game/combat/carries";

const carry = (definition: CarryDefinition): readonly [number, CarryDefinition] =>
  [definition.record, Object.freeze(definition)];

/** Keyed by the main (lift) record. */
export const CARRIES: ReadonlyMap<number, CarryDefinition> = new Map([
  // Rope Drop Clothesline: to_the_ropes, walks there.
  carry({
    record: 188, continuationRecord: 189, destination: "ropes", loop: [13477, 13478], finish: [13479, 13480],
    // UNVERIFIED: HANDLING-STATES-SPEC HS-D5 and HS-D7 (fitted placement, trigger at the top-rope neck contact).
    placement: { translation: { x: -25.2, y: 0, z: -22.0 }, yaw: 176.48 }, triggerCm: 58.7,
    // VPG design: HANDLING-STATES-SPEC HS-D6. Measured loop facing −1.6° in the clip frame.
    speed: "walk", facing: -1.6,
    // UNVERIFIED: HANDLING-STATES-SPEC HS-D10.
    endCodes: { actor: 0, receiver: 24 },
  }),
  // Running Knee Strike: to_the_ropes, runs there.
  carry({
    record: 190, continuationRecord: 191, destination: "ropes", loop: [13467, 13468], finish: [13469, 13470],
    // UNVERIFIED: HANDLING-STATES-SPEC HS-D5 and HS-D7.
    placement: { translation: { x: 25.8, y: 0, z: -58.4 }, yaw: -176.26 }, triggerCm: 123.1,
    // VPG design: HANDLING-STATES-SPEC HS-D6. Measured loop facing 177.9° in the clip frame.
    speed: "run", facing: 177.9,
    // UNVERIFIED: HANDLING-STATES-SPEC HS-D10.
    endCodes: { actor: 0, receiver: 46 },
  }),
  // Somersault Kick (front, strong): to_a_corner, runs there.
  carry({
    record: 206, continuationRecord: 207, destination: "corner", loop: [13487, 13488], finish: [13489, 13490],
    // UNVERIFIED: HANDLING-STATES-SPEC HS-D5 and HS-D7 (the corner 56.6 cm behind the receiver at finish sample 15).
    placement: { translation: { x: -2.2, y: 0, z: -161.3 }, yaw: -170.36 }, triggerCm: 217.7,
    // VPG design: HANDLING-STATES-SPEC HS-D6. Measured loop facing 175.0° in the clip frame.
    speed: "run", facing: 175.0,
    // UNVERIFIED: HANDLING-STATES-SPEC HS-D10.
    endCodes: { actor: 0, receiver: 3 },
  }),
]);

/** VPG design: HANDLING-STATES-SPEC HS-D8. 10 s at 30 Hz. */
export const CARRY_TIMEOUT_UPDATES = 300;
