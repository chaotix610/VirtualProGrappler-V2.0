/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/reversalVariants.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import text from "#data/reference/no-mercy/nm-reversal-variants.csv?raw";
import { moveRecords } from "./records";
import { csvNumber, researchCsv } from "./researchCsv";
import type { ReversalVariantRow } from "./types";

const rows = new Map<number, ReversalVariantRow>();
for (const row of researchCsv(text)) {
  const record = csvNumber(row, "record");
  const reversible = Boolean(csvNumber(row, "reversible"));
  const moveRecord = moveRecords.get(record);
  if (!moveRecord) throw new Error(`Reversal variant row ${record} refers to missing move record`);
  if (moveRecord.reversible !== reversible) {
    throw new Error(`Reversal variant row ${record} disagrees with move record reversible=${moveRecord.reversible}`);
  }
  const styles = [0, 1, 2, 3, 4, 5].map(style => {
    const value = csvNumber(row, `style${style}`);
    if (!Number.isInteger(value) || value < 0 || value > 3) {
      throw new RangeError(`Invalid reversal variant offset ${value} on record ${record} style ${style}`);
    }
    return value;
  }) as [number, number, number, number, number, number];
  if (rows.has(record)) throw new Error(`Duplicate reversal variant row ${record}`);
  rows.set(record, Object.freeze({ record, reversible, styles: Object.freeze(styles) }));
}
if (rows.size !== moveRecords.size) {
  throw new Error(`Expected ${moveRecords.size} reversal variant rows, loaded ${rows.size}`);
}

export const reversalVariants: ReadonlyMap<number, ReversalVariantRow> = rows;

