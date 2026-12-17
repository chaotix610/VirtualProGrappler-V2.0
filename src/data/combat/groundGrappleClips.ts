import type { AttackCatalog, AttackMove } from "@/game/combat/attackSelection";
import { attackEnding, ContinuationResolutionError } from "@/game/combat/moveEndings";
import { clipDefinition, clipGap } from "./animations";
import type { ResolvedMoveset } from "./types";

/** GG-D6: retain the Package G ground pairs for CPU certificates. */
const cpuGroundPairs = new Map([
  [15910, 15909], [15976, 15975], [15978, 15977],
  [16423, 16422], [16134, 16133], [16136, 16135],
]);

function reviewedPair(attack: AttackMove, cpu: boolean): readonly [number, number] | null {
  const { actorFile, receiverFile } = attack.master;
  if (clipGap(actorFile) || clipGap(receiverFile)
      || (cpu && cpuGroundPairs.get(receiverFile) !== actorFile)) return null;
  const receiver = clipDefinition(receiverFile);
  if (receiver.placement?.status !== "likely" || receiver.actorPath !== clipDefinition(actorFile).path) return null;
  return [actorFile, receiverFile];
}

export function groundGrappleClips(
  moveset: ResolvedMoveset, attack: AttackMove, catalog: AttackCatalog, options?: { cpu?: boolean },
): readonly number[] | null {
  const cpu = options?.cpu ?? false;
  const pair = reviewedPair(attack, cpu);
  if (!pair) return null;
  const [actorFile, receiverFile] = pair;
  try {
    const ending = attackEnding(moveset, attack, clipDefinition(actorFile).endCode, clipDefinition(receiverFile).endCode, catalog);
    if (ending.kind === "release") return pair;
    if (ending.kind !== "hold" && ending.kind !== "pin") return null;
    if (!ending.continuation) return pair;
    // Load a reviewed opener on its own so Mat can report the continuation gap.
    const continuation = reviewedPair(ending.continuation, cpu);
    return continuation ? [...pair, ...continuation] : cpu ? null : pair;
  } catch (error) {
    if (error instanceof ContinuationResolutionError) return null;
    throw error;
  }
}
