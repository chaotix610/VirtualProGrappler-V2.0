/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/location.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Vec3 } from "./geometry";
import { sideOf } from "./geometry";

export const LOCATION = Object.freeze({
  RING: 1, APRON: 2, FLOOR: 4, AREA_7: 0x20, TABLE: 0x40,
  BOX_2: 0x80, BOX_3: 0x100, CAGE_LADDER: 0x400, TURNBUCKLE: 0x800,
});

// CSV wall bands and body positions use arena-floor coordinates.
export const MAT_HEIGHT = 90;

export class Location {
  bits: number = LOCATION.RING;
  baseSide = 0;
  pelvisSide = 0;
  touched: number[] = [];
  lastWalls: number[] = [];

  updateSides(base: Vec3, pelvis: Vec3): void {
    this.baseSide = sideOf(base);
    this.pelvisSide = sideOf(pelvis);
  }

  touch(id: number): void {
    if (!this.touched.includes(id)) this.touched.push(id);
    this.lastWalls = [id, ...this.lastWalls.filter(previous => previous !== id)].slice(0, 2);
  }

  /** MOVEMENT §§2.5, 5.4. Code 0 leaves the location unchanged. */
  applyCode(code: number, base: Vec3): void {
    switch (code) {
      case 0: return;
      case 1: this.bits = LOCATION.RING; base.y = MAT_HEIGHT; return;
      case 2: this.bits = LOCATION.FLOOR; base.y = 0; return;
      case 3: this.bits = LOCATION.APRON; base.y = MAT_HEIGHT; return;
      // UNVERIFIED: Package H inc 2 D11, top-rope taunts stay perched.
      case 4: this.bits = LOCATION.TURNBUCKLE; return;
      case 6: this.bits = LOCATION.CAGE_LADDER; return;
      case 7: this.bits = LOCATION.AREA_7; base.y = MAT_HEIGHT; return;
      default: throw new Error(`Unspecified animation location code: ${code}`);
    }
  }
}
