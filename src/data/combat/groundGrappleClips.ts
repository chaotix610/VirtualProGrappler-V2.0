import type { AttackCatalog, AttackMove } from "@/game/combat/attackSelection";
import { attackEnding, ContinuationResolutionError } from "@/game/combat/moveEndings";
import { clipDefinition, clipGap } from "./animations";
import type { ResolvedMoveset } from "./types";

/** Files with placement reviewed in the Package G source packet, including continuations. */
const reviewedPairs = new Map([
  [15910, 15909], [15976, 15975], [15978, 15977],
  [16423, 16422], [16134, 16133], [16136, 16135],
]);

function reviewedPair(attack: AttackMove): readonly [number, number] | null {
  const { actorFile, receiverFile } = attack.master;
  if (reviewedPairs.get(receiverFile) !== actorFile || clipGap(actorFile) || clipGap(receiverFile)
      || clipDefinition(receiverFile).placement?.status !== "likely") return null;
  return [actorFile, receiverFile];
}

export function groundGrappleClips(
  moveset: ResolvedMoveset, attack: AttackMove, catalog: AttackCatalog,
): readonly number[] | null {
  const pair = reviewedPair(attack);
  if (!pair) return null;
  const [actorFile, receiverFile] = pair;
  try {
    const ending = attackEnding(moveset, attack, clipDefinition(actorFile).endCode, clipDefinition(receiverFile).endCode, catalog);
    if (ending.kind === "release") return pair;
    if (ending.kind !== "hold" && ending.kind !== "pin") return null;
    if (!ending.continuation) return pair;
    // Head Pound has a reviewed opening pair. Its unreviewed hold continuation
    // stays unloaded and hits Mat's continuation gate at the end of playback.
    const continuation = reviewedPair(ending.continuation);
    return continuation ? [...pair, ...continuation] : pair;
  } catch (error) {
    if (error instanceof ContinuationResolutionError) return null;
    throw error;
  }
}
