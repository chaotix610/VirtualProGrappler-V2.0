import { availableAttack } from "@/game/combat/attackSelection";
import type { AttackCatalog, AttackMove } from "@/game/combat/attackSelection";
import { DIRECT_FRONT_CHAIN_SLOTS } from "@/game/combat/grappleRules";
import { attackEnding, ContinuationResolutionError } from "@/game/combat/moveEndings";
import { clipDefinition, clipGap } from "./animations";
import type { ResolvedMoveset } from "./types";

export type FrontClipGap = "lock-up move" | "lock-up reversal" | "lock-up continuation";
type ClipPlan = { readonly files: ReadonlyMap<number, FrontClipGap> } | { readonly gap: FrontClipGap };
interface FrontGrappleEndingContext {
  readonly actorMoveset: ResolvedMoveset;
  readonly receiverIsGiant: boolean;
}

/** Preflight only the selected attack and the continuations it can actually play. */
export function frontGrappleClips(
  moveset: ResolvedMoveset, attack: AttackMove, catalog: AttackCatalog, role: "lock-up move" | "lock-up reversal",
  ending: FrontGrappleEndingContext | null,
): ClipPlan {
  const files = new Map<number, FrontClipGap>(), seen = new Map<ResolvedMoveset, Set<number>>();
  const hasPair = (move: AttackMove, gap: FrontClipGap) => {
    const { actorFile, receiverFile } = move.master;
    if (clipGap(actorFile) || clipGap(receiverFile) || !clipDefinition(receiverFile).placement) return false;
    files.set(actorFile, gap);
    files.set(receiverFile, gap);
    return true;
  };
  const visit = (owner: ResolvedMoveset, move: AttackMove, gap: FrontClipGap): FrontClipGap | null => {
    const slots = seen.get(owner) ?? new Set<number>();
    if (slots.has(move.slot)) return null;
    slots.add(move.slot);
    seen.set(owner, slots);
    if (!hasPair(move, gap)) return gap;
    const { actorFile, receiverFile } = move.master;
    let end;
    try {
      end = attackEnding(owner, move, clipDefinition(actorFile).endCode, clipDefinition(receiverFile).endCode, catalog);
    } catch (error) {
      if (error instanceof ContinuationResolutionError) return "lock-up continuation";
      throw error;
    }
    switch (end.kind) {
      case "release":
      case "lockup":
        return null;
      case "pin":
        if (!end.continuation) return null; // Shared pin playback is loaded with the preview.
        return hasPair(end.continuation, "lock-up continuation") ? null : "lock-up continuation";
      case "hold":
        return hasPair(end.continuation, "lock-up continuation") ? null : "lock-up continuation";
      case "strike": {
        const strike = availableAttack(owner, end.slot, catalog);
        if (!strike || clipGap(strike.master.actorFile)) return "lock-up continuation";
        files.set(strike.master.actorFile, "lock-up continuation");
        return null;
      }
      case "link": {
        // The in-ring front slice has no back, corner or positional link plans.
        if (!DIRECT_FRONT_CHAIN_SLOTS.includes(end.slot) || !ending?.actorMoveset.capabilities.has(end.slot)) return "lock-up continuation";
        const actor = ending.actorMoveset;
        let linked = availableAttack(actor, end.slot, catalog);
        if (ending.receiverIsGiant && linked && !linked.record.worksOnGiant) {
          linked = actor.capabilities.has(159) ? availableAttack(actor, 159, catalog) : null;
        }
        return linked ? visit(actor, linked, "lock-up continuation") : "lock-up continuation";
      }
      case "counter": {
        const linked = availableAttack(owner, end.slot, catalog);
        return linked ? visit(owner, linked, "lock-up continuation") : "lock-up continuation";
      }
    }
  };
  const gap = ending ? visit(moveset, attack, role) : hasPair(attack, role) ? null : role;
  return gap ? { gap } : { files };
}
