/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/referenceExpectations.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import text from "#data/reference/no-mercy/nm-resolved-movesets.csv?raw";
import { csvNumber, researchCsv } from "./researchCsv";
import type { Fill } from "./types";

/** Test oracle only. The production catalog does not import this module. */
export function expectedMovesets() {
  return researchCsv(text).map(row=>({
    wrestler:csvNumber(row,"wrestler_id"),slot:csvNumber(row,"slot"),master:csvNumber(row,"master_id"),
    record:csvNumber(row,"damage_record"),filledBy:row.filled_by as Fill,
  }));
}
