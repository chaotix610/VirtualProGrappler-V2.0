/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/researchCsv.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
/** The reference formats are temporary. Keep CSV parsing inside src/data/. */
export function researchCsv(text: string): readonly Readonly<Record<string, string>>[] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false, closed = false;
  const finishField = () => { row.push(field); field = ""; closed = false; };
  const finishRow = () => {
    finishField();
    if (row.some(value => value !== "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else field += char;
    } else if (char === '"' && field === "" && !closed) quoted = true;
    else if (char === ",") finishField();
    else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      finishRow();
    } else {
      if (closed || char === '"') throw new Error("Malformed quoted CSV field");
      field += char;
    }
  }
  if (quoted) throw new Error("Unterminated CSV field");
  if (field || row.length || closed) finishRow();
  const headers = rows.shift();
  if (!headers || new Set(headers).size !== headers.length || headers.some(header => !header)) throw new Error("Invalid CSV header");
  return rows.map((cells, index) => {
    if (cells.length !== headers.length) throw new Error(`CSV row ${index + 2} has ${cells.length} fields; expected ${headers.length}`);
    return Object.freeze(Object.fromEntries(headers.map((header, index) => [header, cells[index]])));
  });
}

export function csvNumber(row: Readonly<Record<string, string>>, field: string): number {
  const text = row[field];
  const number = Number(text);
  if (text === undefined || text.trim() === "" || !Number.isFinite(number)) throw new Error(`Missing/invalid numeric CSV field: ${field}`);
  return number;
}
