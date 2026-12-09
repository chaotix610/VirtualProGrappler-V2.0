import { availableAttack } from "@/game/combat/attackSelection";
import type { AttackCatalog, AttackMove } from "@/game/combat/attackSelection";
import { DIRECT_CHAIN_SLOTS } from "@/game/combat/grappleRules";
import { attackEnding, ContinuationResolutionError } from "@/game/combat/moveEndings";
import { clipDefinition, clipGap } from "./animations";
import {
  elevatedCornerActorLocationOverrides, elevatedCornerActorPerchEndings,
  elevatedCornerReversals, elevatedCornerStart, elevatedCornerStarts,
} from "./cornerRoutes";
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
  const { actorFile, receiverFile } = attack.master;
  // The second stored Specials have no selector. The base and the chosen
  // t9 swap are planned separately by the host and share one climb dependency.
  if (attack.master.noAnimation || attack.slot === 129 || attack.slot === 139) return { gap: role };
  const isStart = elevatedCornerStarts.has(actorFile);
  const reversalRoute = elevatedCornerReversals.get(actorFile);
  const route = isStart ? elevatedCornerStart(actorFile, attack.record.flags) : reversalRoute;
  if (isStart || reversalRoute) {
    if (!route || role !== (isStart ? "lock-up move" : "lock-up reversal") || receiverFile !== actorFile + 1) {
      return { gap: role };
    }
    const firstSlot = route.side === "front" ? 108 : 130;
    const lastSlot = route.side === "front" ? 128 : 138;
    if (attack.slot < firstSlot || attack.slot > lastSlot) return { gap: role };
    const [climbActor, climbReceiver] = route.climbFiles;
    if (clipGap(climbActor) || clipGap(climbReceiver) || !clipDefinition(climbReceiver).placement) return { gap: role };
    files.set(climbActor, role);
    files.set(climbReceiver, role);
  }

  const hasPair = (move: AttackMove, gap: FrontClipGap) => {
    const { actorFile, receiverFile } = move.master;
    if (clipGap(actorFile) || clipGap(receiverFile)) return false;
    const actor = clipDefinition(actorFile), receiver = clipDefinition(receiverFile);
    if (!receiver.placement || actor.locationCode === 5 || receiver.locationCode === 5) return false;
    if (route && move === attack) {
      if (receiver.locationCode !== 0 && receiver.locationCode !== 1) return false;
      const perch = elevatedCornerActorPerchEndings.get(actorFile);
      if (perch) {
        if (actor.locationCode !== perch.locationCode || actor.endCode !== perch.endCode) return false;
        if (ending) {
          if (clipGap(12092)) return false;
          files.set(12092, gap);
        }
      } else {
        const location = elevatedCornerActorLocationOverrides.get(actorFile) ?? actor.locationCode;
        if (location !== 0 && location !== 1) return false;
      }
    }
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
        if (!DIRECT_CHAIN_SLOTS.has(end.slot) || !ending?.actorMoveset.capabilities.has(end.slot)) return "lock-up continuation";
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
