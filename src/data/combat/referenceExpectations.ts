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
