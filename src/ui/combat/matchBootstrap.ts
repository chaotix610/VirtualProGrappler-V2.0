import { combatCatalog } from "@/data/combat/catalog";
import type { CombatModelResources } from "@/data/combat/hitRadii";
import { loadStrikeClips, type StrikeClipLibrary } from "@/data/combat/strikeClips";
import type { Profile, ResolvedMoveset } from "@/data/combat/types";
import { Match } from "@/game/combat/Match";
import type { BodySetup } from "@/game/combat/body";
import type { PadSource } from "@/game/combat/input/inputWords";
import type { PairedMoveOptions } from "@/game/combat/pairedMoves";
import { STATE } from "@/game/combat/types";
import { StrikePreview, type StrikePreviewHooks } from "./strikePreview";

export interface MatchParticipantSetup {
  readonly profile: Profile;
  readonly moveset: ResolvedMoveset;
  readonly source: PadSource;
  readonly setup: BodySetup;
  /** Repository GLB whose normalized hit radii this slot uses (CHAR-D2). */
  readonly modelPath: string;
}

/** Frozen normalized hit-radius vectors keyed by repository model path. */
export type ModelRadii = ReadonlyMap<string, readonly number[]>;
type LoadedCombat = { readonly clips: StrikeClipLibrary; readonly radii: ModelRadii };

export interface PreparedMatch extends LoadedCombat {
  readonly placement: PairedMoveOptions["placement"];
}

/** A successful in-run model change, replayable with the same seed, starting models and inputs. */
export interface ModelSwap {
  readonly slot: number;
  readonly path: string;
  readonly tick: number;
}

function preparedRadii(radii: ModelRadii, index: number, path: string): readonly number[] {
  const vector = radii.get(path);
  if (!vector) throw new Error(`P${index + 1} model ${path}: hit radii were not prepared`);
  return vector;
}

/**
 * Keep the decoded library, model radii and placement lookup reusable across
 * fresh runs. Every starting participant's vector resolves before any run.
 */
export async function prepareMatch(
  participants: readonly Pick<MatchParticipantSetup, "moveset" | "modelPath">[],
  load: (movesets: readonly ResolvedMoveset[], modelPaths: readonly string[]) => Promise<LoadedCombat>,
): Promise<PreparedMatch> {
  const paths = participants.map(row => row.modelPath);
  const { clips, radii } = await load(participants.map(row => row.moveset), paths);
  paths.forEach((path, index) => preparedRadii(radii, index, path));
  return Object.freeze({
    clips,
    radii,
    placement(file: number) {
      const placement = combatCatalog.clip(file).placement;
      if (!placement) {
        throw new Error(`Animation file ${file} lacks paired placement (MOVE-SYSTEM §6.2). Reset to restart the preview.`);
      }
      return placement;
    },
  });
}

/** The Sandbox shares its tool-session cache, so later committed models stay available to resets. */
export async function loadSandboxCombat(
  movesets: readonly ResolvedMoveset[], modelPaths: readonly string[],
  models: Pick<CombatModelResources, "radii" | "vectors">,
): Promise<LoadedCombat> {
  const [clips] = await Promise.all([
    loadStrikeClips(movesets, combatCatalog), ...[...new Set(modelPaths)].map(path => models.radii(path)),
  ]);
  return { clips, radii: models.vectors };
}

/**
 * Each slot's effective model path and hit radii for one run. Vectors change
 * only through `commit`, between simulation updates, so collision never
 * depends on asset latency (CHAR-D4).
 */
export class MatchModels {
  private readonly slots: { path: string; radii: readonly number[] }[];
  private readonly log: ModelSwap[] = [];

  constructor(private readonly prepared: PreparedMatch, paths: readonly string[]) {
    this.slots = paths.map((path, index) => ({ path, radii: preparedRadii(prepared.radii, index, path) }));
  }

  get count(): number { return this.slots.length; }
  get swaps(): readonly ModelSwap[] { return this.log; }

  path(index: number): string { return this.slot(index).path; }
  radii(index: number): readonly number[] { return this.slot(index).radii; }

  /** Applies a prepared model at a completed tick and records the swap. */
  commit(index: number, path: string, tick: number): readonly number[] {
    const slot = this.slot(index);
    const radii = preparedRadii(this.prepared.radii, index, path);
    slot.path = path;
    slot.radii = radii;
    this.log.push(Object.freeze({ slot: index, path, tick }));
    return radii;
  }

  private slot(index: number) {
    const slot = this.slots[index];
    if (!slot) throw new Error(`P${index + 1} has no prepared model slot`);
    return slot;
  }
}

/** Match, handlers, body poses and scheduler all belong to this run. */
export function createMatch(
  prepared: PreparedMatch,
  participants: readonly MatchParticipantSetup[],
  seed: bigint,
  hooks?: StrikePreviewHooks,
) {
  const models = new MatchModels(prepared, participants.map(row => row.modelPath));
  const runtime = new StrikePreview(prepared.clips, w => models.radii(w.index), prepared.placement,
    files => prepared.clips.load(files), hooks);
  const match = new Match({ seed, states: runtime.motion.states, animation: runtime.motion });
  for (const { profile, moveset, source, setup } of participants) {
    match.addWrestler({ profile, moveset, source, body: setup, state: STATE.STANDING, regions: runtime.regions });
  }
  runtime.motion.initializeFocus(match);
  return { match, runtime, models };
}

export type MatchRun = ReturnType<typeof createMatch>;
