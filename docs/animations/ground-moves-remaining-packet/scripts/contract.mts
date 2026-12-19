/**
 * The integration contract of docs/combat/GROUND-MOVES-REMAINING-SPEC.md, applied in memory while Vite loads modules.
 *
 * `contractPlugin(repo, proposedPath)` reads a proposed.json (measure.py read) or the packet's analysis.json
 * (`proposed_data`) and
 *   - replaces the `placement` of every listed catalog row of data/animations/animations.json (matched by `id`, checked
 *     against `path`), never writing `raw`;
 *   - appends the listed masters to data/combat/reference-setup.json `continuationParents` (GM-D4);
 *   - adds the listed edges to `fittedContinuationParents` in src/data/combat/pairedHandoffs.ts (GM-D3);
 *   - applies every `source_edits` text replacement (each `find` must occur exactly once).
 * Nothing is written to src/, data/ or tests/.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface Edit { readonly file: string; readonly decision: string; readonly find: string; readonly replace: string }
interface Row { readonly id: string; readonly path: string; readonly file: number; readonly placement: object }
interface Fitted { readonly continuation: number; readonly parent: number; readonly placement: readonly [number, number, number] | null }
export interface Proposed {
  readonly rows: readonly Row[];
  readonly fitted: readonly Fitted[];
  readonly continuation_parents: readonly number[];
  readonly source_edits: readonly Edit[];
}

const SPEC = "GROUND-MOVES-REMAINING-SPEC";

export function readProposed(path: string): Proposed {
  const data = JSON.parse(readFileSync(path, "utf8")) as Proposed | { proposed_data: Record<string, unknown> };
  if (!("proposed_data" in data)) return data;
  const p = data.proposed_data as {
    catalog_placements: Row[];
    fitted_continuation_parents: { continuation_actor_file: number; parent_actor_file: number;
      receiver_placement_cm_deg: { translation: { x: number; z: number }; yaw: number } | null }[];
    continuation_parents: number[];
    source_edits: Edit[];
  };
  return {
    rows: p.catalog_placements,
    fitted: p.fitted_continuation_parents.map(f => ({
      continuation: f.continuation_actor_file, parent: f.parent_actor_file,
      placement: f.receiver_placement_cm_deg && [f.receiver_placement_cm_deg.translation.x,
        f.receiver_placement_cm_deg.translation.z, f.receiver_placement_cm_deg.yaw] as const,
    })),
    continuation_parents: p.continuation_parents,
    source_edits: p.source_edits,
  };
}

/** GM-D3: the rows added at the top of `fittedContinuationParents` (translations in cm, yaw in degrees). */
export function fittedRowsSource(fitted: readonly Fitted[]): string {
  const by = new Map<number, string[]>();
  for (const { continuation, parent, placement } of fitted) {
    const value = placement ? `{ translation: { x: ${placement[0]}, y: 0, z: ${placement[1]} }, yaw: ${placement[2]} }` : "null";
    by.set(continuation, [...(by.get(continuation) ?? []), `[${parent}, ${value}]`]);
  }
  return [...by].map(([file, parents]) =>
    `  // UNVERIFIED: ${SPEC} GM-D3.\n  [${file}, new Map<number, PairPlacement | null>([\n${parents.map(p => `    ${p},`).join("\n")}\n  ])],\n`).join("");
}

const FITTED_HEAD = "export const fittedContinuationParents: ReadonlyMap<number, ReadonlyMap<number, PairPlacement | null>> = new Map([\n";

export function applySource(code: string, file: string, proposed: Proposed): string {
  for (const edit of proposed.source_edits.filter(e => e.file === file)) {
    if (code.split(edit.find).length !== 2) throw new Error(`${edit.decision}: text to replace is not unique in ${file}`);
    code = code.replace(edit.find, () => edit.replace);
  }
  if (file === "src/data/combat/pairedHandoffs.ts" && proposed.fitted.length) {
    if (code.split(FITTED_HEAD).length !== 2) throw new Error("GM-D3: fittedContinuationParents head not found");
    code = code.replace(FITTED_HEAD, () => FITTED_HEAD.replace("new Map([", "new Map<number, ReadonlyMap<number, PairPlacement | null>>([") + fittedRowsSource(proposed.fitted));
  }
  return code;
}

export function contractPlugin(repo: string, proposedPath: string) {
  const proposed = readProposed(proposedPath);
  const catalogPath = join(repo, "data/animations/animations.json");
  const setupPath = join(repo, "data/combat/reference-setup.json");
  const files = new Set([...proposed.source_edits.map(e => e.file), "src/data/combat/pairedHandoffs.ts"]);
  return {
    name: "ground-moves-remaining-contract",
    enforce: "pre" as const,
    transform(code: string, id: string) {
      const path = id.split("?")[0];
      if (path === catalogPath) {
        const catalog = JSON.parse(code) as { animations: { id: string; path: string; placement?: object }[] };
        const byId = new Map(catalog.animations.map(a => [a.id, a]));
        for (const row of proposed.rows) {
          const entry = byId.get(row.id);
          if (!entry || entry.path !== row.path) throw new Error(`Unknown catalog row ${row.id} / ${row.path}`);
          if ("raw" in row.placement) throw new Error(`Row ${row.id} carries raw`);
          entry.placement = row.placement;
        }
        // Keep the catalog's -0.0 values: JSON.stringify writes them as 0, and tests compare with Object.is.
        return JSON.stringify(catalog, (_, v) => Object.is(v, -0) ? "__negative_zero__" : v).replaceAll('"__negative_zero__"', "-0.0");
      }
      if (path === setupPath && proposed.continuation_parents.length) {
        const setup = JSON.parse(code) as { continuationParents: number[] };
        for (const m of proposed.continuation_parents) {
          if (setup.continuationParents.includes(m)) throw new Error(`Master ${m} is already a continuation parent`);
          setup.continuationParents.push(m);
        }
        return JSON.stringify(setup);
      }
      const file = path.startsWith(repo) ? path.slice(repo.length).replace(/^\//, "") : "";
      return files.has(file) ? applySource(code, file, proposed) : null;
    },
  };
}
