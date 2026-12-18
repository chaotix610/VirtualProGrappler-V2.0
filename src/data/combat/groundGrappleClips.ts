import type { AttackCatalog, AttackMove } from "@/game/combat/attackSelection";
import { attackEnding, ContinuationResolutionError } from "@/game/combat/moveEndings";
import { clipDefinition, clipGap } from "./animations";
import type { ResolvedMoveset } from "./types";

// VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D4. Lift the GG-D6 6-pair CPU freeze: accept every
// Blender-verified `likely` ground pair while keeping `{ cpu: true }` strict on reviewed continuations.
function reviewedPair(attack: AttackMove): readonly [number, number] | null {
  const { actorFile, receiverFile } = attack.master;
  if (clipGap(actorFile) || clipGap(receiverFile)) return null;
  const receiver = clipDefinition(receiverFile);
  if (receiver.placement?.status !== "likely" || receiver.actorPath !== clipDefinition(actorFile).path) return null;
  return [actorFile, receiverFile];
}

export function groundGrappleClips(
  moveset: ResolvedMoveset, attack: AttackMove, catalog: AttackCatalog, options?: { cpu?: boolean },
): readonly number[] | null {
  const cpu = options?.cpu ?? false;
  const pair = reviewedPair(attack);
  if (!pair) return null;
  const [actorFile, receiverFile] = pair;
  try {
    const ending = attackEnding(moveset, attack, clipDefinition(actorFile).endCode, clipDefinition(receiverFile).endCode, catalog);
    if (ending.kind === "release") return pair;
    if (ending.kind !== "hold" && ending.kind !== "pin") return null;
    if (!ending.continuation) return pair;
    // Load a reviewed opener on its own so Mat can report the continuation gap.
    const continuation = reviewedPair(ending.continuation);
    return continuation ? [...pair, ...continuation] : cpu ? null : pair;
  } catch (error) {
    if (error instanceof ContinuationResolutionError) return null;
    throw error;
  }
}
