import { combatCatalog } from "@/data/combat/catalog";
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
}

type LoadedCombat = { readonly clips: StrikeClipLibrary; readonly radii: readonly number[] };

export interface PreparedMatch extends LoadedCombat {
  readonly placement: PairedMoveOptions["placement"];
}

/** Keep the decoded library and placement lookup reusable across fresh runs. */
export async function prepareMatch(
  participants: readonly Pick<MatchParticipantSetup, "moveset">[],
  load: (movesets: readonly ResolvedMoveset[]) => Promise<LoadedCombat>,
): Promise<PreparedMatch> {
  const { clips, radii } = await load(participants.map(row => row.moveset));
  return Object.freeze({
    clips,
    radii: Object.freeze([...radii]),
    placement(file: number) {
      const placement = combatCatalog.clip(file).placement;
      if (!placement) {
        throw new Error(`Animation file ${file} lacks paired placement (MOVE-SYSTEM §6.2). Reset to restart the preview.`);
      }
      return placement;
    },
  });
}

export async function loadSandboxCombat(movesets: readonly ResolvedMoveset[], hitRadii: Promise<readonly number[]>) {
  const [clips, radii] = await Promise.all([loadStrikeClips(movesets, combatCatalog), hitRadii]);
  return { clips, radii };
}

/** Match, handlers, body poses and scheduler all belong to this run. */
export function createMatch(
  prepared: PreparedMatch,
  participants: readonly MatchParticipantSetup[],
  seed: bigint,
  hooks?: StrikePreviewHooks,
) {
  const runtime = new StrikePreview(prepared.clips, prepared.radii, prepared.placement, files => prepared.clips.load(files), hooks);
  const match = new Match({ seed, states: runtime.motion.states, animation: runtime.motion });
  for (const { profile, moveset, source, setup } of participants) {
    match.addWrestler({ profile, moveset, source, body: setup, state: STATE.STANDING, regions: runtime.regions });
  }
  runtime.motion.initializeFocus(match);
  return { match, runtime };
}

export type MatchRun = ReturnType<typeof createMatch>;
