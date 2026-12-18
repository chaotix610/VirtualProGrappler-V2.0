import type { Profile, ResolvedMoveset, ReversalVariantRow } from "../../data/combat/types";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import { DIRECT_CHAIN_SLOTS } from "./grappleRules";
import { GIANT_WEIGHT_CLASS, isSpecialGrappleChoice, reversalVariantOffset } from "./reversalRules";

const WEAK_BACK = [73, 74, 75, 76];
const STRONG_BACK = [77, 78, 79, 80];
const FRONT_CORNER: ReadonlySet<number> = new Set([108, 113, 118, 123]);

export interface ChainSide {
  readonly moveset: ResolvedMoveset;
  readonly isGiant: boolean;
  readonly style: number;
}

export function chainSide(moveset: ResolvedMoveset, profile?: Profile | null): ChainSide {
  return { moveset, isGiant: profile?.weightClass === GIANT_WEIGHT_CLASS, style: profile?.parameters[1] ?? 0 };
}

export interface ChainCandidate {
  readonly base: AttackMove;
  readonly forward: AttackMove;
  readonly rollsAgainstGiant: boolean;
  readonly reversal: { readonly move: AttackMove; readonly immediate: boolean } | null;
}

// VPG design: CHAINED-COUNTERS-TB-SPEC CT-D5.
// Preview every selectable outcome without consuming the group's pick or the giant roll.
export function chainedCandidates(
  slot: number, actor: ChainSide, receiver: ChainSide, catalog: AttackCatalog,
  variants: ReadonlyMap<number, ReversalVariantRow>, isDerived?: (base: number, reversal: number) => boolean,
): readonly ChainCandidate[] | null {
  const back = WEAK_BACK.includes(slot) ? WEAK_BACK : STRONG_BACK.includes(slot) ? STRONG_BACK : null;
  const front = FRONT_CORNER.has(slot);
  if (!back && !front && !DIRECT_CHAIN_SLOTS.has(slot)) return null;
  const assigned = (side: ChainSide, slot: number) =>
    side.moveset.capabilities.has(slot) ? availableAttack(side.moveset, slot, catalog) : null;
  const results: ChainCandidate[] = [];
  for (const candidate of back ?? [slot]) {
    const base = assigned(actor, candidate);
    if (!base) return null;
    const forward = receiver.isGiant && !base.record.worksOnGiant ? assigned(actor, back || slot === 81 ? 161 : 159) : base;
    if (!forward) return null;
    const rollsAgainstGiant = Boolean((back || front) && receiver.isGiant && forward.record.reversible &&
      !isSpecialGrappleChoice(forward.slot, false));
    let reversal: ChainCandidate["reversal"] = null;
    if (rollsAgainstGiant) {
      const reversalSlot = back
        ? forward.slot === 161 ? 162 : back === STRONG_BACK ? 85 : 84
        : forward.slot + 1 + reversalVariantOffset(forward.slot, forward.record.id, receiver.style, variants);
      if (back || !isDerived || isDerived(forward.slot, reversalSlot)) {
        const move = assigned(back ? receiver : actor, reversalSlot);
        if (!move) return null;
        reversal = { move, immediate: Boolean(back) };
      }
    }
    results.push({ base, forward, rollsAgainstGiant, reversal });
  }
  return results;
}
