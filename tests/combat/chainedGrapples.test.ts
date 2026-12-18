import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import evidence from "../../docs/animations/chained-counters-tb-packet/analysis.json";
import { clipDefinition } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { frontGrappleClips } from "@/data/combat/frontGrappleClips";
import { chainedLinkPlacement, chainedLinkPlacements, counterLinkPlacements } from "@/data/combat/pairedHandoffs";
import { loadStrikeClips } from "@/data/combat/strikeClips";
import type { StrikeClipLibrary } from "@/data/combat/strikeClips";
import { availableAttack } from "@/game/combat/attackSelection";
import type { AttackMove } from "@/game/combat/attackSelection";
import { chainedCandidates, chainSide } from "@/game/combat/chainedGrapples";
import type { Engagement } from "@/game/combat/Engagement";
import { angleDifference } from "@/game/combat/geometry";
import { Match } from "@/game/combat/Match";
import { pairedReceiverTransform } from "@/game/combat/pairedMoves";
import type { PairPlacement } from "@/game/combat/pairedMoves";
import type { Wrestler } from "@/game/combat/Wrestler";
import { StrikePreview } from "@/ui/combat/strikePreview";

type Row = (typeof combatCatalog.wrestlers)[number];
const row = (id: string) => combatCatalog.wrestlers.find(w => w.profile.id === id)!;
const austin = row("steve-austin");
const bull = row("bull-buchanan");
const andre = row("andre-the-giant");
const evidenceRows = evidence.proposed_data["src link placement overrides (CT-D5, the GP-D7 counterLinkPlacements pattern, keyed by source record)"];
const measured = new Map(evidence.measured.chained_links.map(link => [link.record, link]));
const bytes = async (path: string) => Uint8Array.from(await readFile(new URL(`../../${path}`, import.meta.url))).buffer;
const isDerived = (base: number, slot: number) => combatCatalog.slots.get(slot)?.fill === "derived" &&
  combatCatalog.slots.get(slot)?.base === base;
const side = (wrestler: Row) => chainSide(wrestler.moveset, wrestler.profile);
const plans = (slot: number, actor = austin, receiver = bull) =>
  chainedCandidates(slot, side(actor), side(receiver), combatCatalog, combatCatalog.reversalVariants, isDerived);
let library: StrikeClipLibrary;

/** The roster owner of a fitted record and the derived lock-up reversal slot that holds it. */
function reversalSource(record: number): { owner: Row; performer: Row; move: AttackMove } {
  const link = measured.get(record)!;
  const owner = row(link.source_owner_movesets[0]);
  const move = link.source_slots.map(slot => availableAttack(owner.moveset, slot, combatCatalog))
    .find(candidate => candidate?.record.id === record)!;
  expect(move, `record ${record}`).toBeDefined();
  expect(isDerived(combatCatalog.slots.get(move.slot)!.base!, move.slot), `record ${record} slot ${move.slot}`).toBe(true);
  return { owner, performer: owner === austin ? bull : austin, move };
}

beforeAll(async () => {
  library = await loadStrikeClips([austin.moveset, bull.moveset, andre.moveset], combatCatalog, bytes);
  const files = [...evidenceRows.flatMap(row => row.source_files)];
  for (const plansForLink of [plans(77), plans(85), plans(77, bull, austin), plans(85, bull, austin), plans(77, austin, andre)]) {
    for (const { forward, reversal } of plansForLink!) {
      for (const move of [forward, reversal?.move]) if (move) files.push(move.master.actorFile, move.master.receiverFile);
    }
  }
  await library.load([...new Set(files)]);
});

function parentMove(record: number, actorFile: number): AttackMove {
  const master = [...combatCatalog.masters.values()].find(move => move.record === record && move.actorFile === actorFile)!;
  expect(master).toBeDefined();
  return { slot: 3, record: combatCatalog.records.get(record)!, master } as AttackMove;
}

function rig(first: Row = austin, second: Row = bull) {
  const gaps = vi.fn();
  // Build the match with the same state registry, pose sampler and effect hooks as Singles.
  const preview = new StrikePreview(library, () => Array(19).fill(30), file => clipDefinition(file).placement!,
    library.load, { onGap: gaps });
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const members = [first, second].map((data, i) => match.addWrestler({
    ...data, state: 1, regions: preview.regions,
    body: { position: { x: 0, y: 90, z: 70 * i }, yaw: 90, speed: 2, movementStyle: 0 },
  }));
  return { match, preview, members, gaps };
}

/** Play the parent to completion and return the receiver's last drawn joints before the chained handoff. */
function untilChained(match: Match, pair: Engagement, receiver: Wrestler) {
  let previous = receiver.body!.joints;
  for (let update = 0; pair.kind !== "chained" && update < 180; update++) {
    previous = receiver.body!.joints;
    match.update();
  }
  expect(pair.kind).toBe("chained");
  return previous;
}

function expectPlacement(performer: Wrestler, receiver: Wrestler, placement: PairPlacement) {
  const expected = pairedReceiverTransform(performer.body!.position, performer.body!.yaw, placement);
  expect(receiver.body!.position).toEqual(expected.position);
  expect(angleDifference(receiver.body!.yaw, expected.yaw)).toBeCloseTo(0, 9);
}

describe("CT-D5 fitted chained handoffs", () => {
  it.each(evidenceRows)("copies record $record's override in cm, keyed by record and link", row => {
    const [x, y, z] = row.translation_m.map(value => value * 100);
    const placement = chainedLinkPlacements.get(row.record)!;
    expect(placement.slot).toBe(row.link);
    expect(placement.placement.translation).toEqual({ x: expect.closeTo(x), y: expect.closeTo(y), z: expect.closeTo(z) });
    expect(placement.placement.yaw).toBe(row.yaw_degrees);
    for (const target of measured.get(row.record)!.targets) {
      expect(chainedLinkPlacement(row.record, row.link, target.target_master)).toBe(placement.placement);
      expect(chainedLinkPlacement(row.record, row.link === 77 ? 85 : 77, target.target_master)).toBeUndefined();
    }
    // An edited moveset's unmeasured destination keeps its catalog placement.
    expect(chainedLinkPlacement(row.record, row.link, 161 * 10)).toBeUndefined();
  });

  it.each(evidenceRows.flatMap(row => (["reversal", "forward"] as const).map(arrangement => ({ ...row, arrangement }))))(
    "applies record $record's override on its $arrangement parent and draws the group once", row => {
      // In play each record is a derived lock-up reversal: the defender performs the owner's move after the
      // t9 swap and then draws from their own 77–80 (or 85). The forward case covers edited movesets.
      const source = row.arrangement === "reversal" ? reversalSource(row.record) : null;
      const owner = source?.owner ?? austin, performer = source?.performer ?? austin;
      const other = source ? owner : bull;
      const { match, preview, members, gaps } = rig(performer, other);
      const [actor, receiver] = members;
      const parent = source?.move ?? parentMove(row.record, row.source_files[0]);
      const ownerMember = source ? receiver : actor;
      const pair = preview.combat.counters.moves.prepare(ownerMember, parent, actor, receiver, match, 85, 86, undefined, "move")();
      if (source) pair.hold.swapped = true;
      const rng = vi.spyOn(match.rng, "draw").mockReturnValue(999);
      const previous = untilChained(match, pair, receiver);
      const chain = pair.move!;
      expect(chain).toMatchObject({ owner: actor, actor, receiver, move: { slot: row.link === 77 ? 80 : 85 } });
      expect(actor.engagement).toBe(pair);
      expect(receiver.engagement).toBe(pair);
      expect([actor.state, receiver.state]).toEqual([85, 86]);
      expect(pair.hold.swapped).toBe(Boolean(source));
      expect(measured.get(row.record)!.targets.map(target => target.target_master)).toContain(chain.move.master.id);
      expectPlacement(actor, receiver, chainedLinkPlacements.get(row.record)!.placement);
      // Packet §6: fitted receiver seams reach 12.5 cm (HEAD medians 14.4–68.3 cm). The drawn handoff
      // measures 4.2–11.8 cm here, including the pair clock's penultimate-update completion.
      const seam = receiver.body!.joints.map((p, i) => Math.hypot(p.x - previous[i].x, p.y - previous[i].y, p.z - previous[i].z));
      expect(seam.reduce((sum, gap) => sum + gap, 0) / seam.length).toBeLessThan(12.5);
      expect(rng).toHaveBeenCalledTimes(row.link === 77 ? 1 : 0);
      expect(gaps).not.toHaveBeenCalled();
    });

  it("keeps catalog placements for the giant fallback 161 and the giant's own counter 162", () => {
    const candidates = plans(77, austin, andre)!;
    const index = candidates.findIndex(candidate => candidate.forward.slot === 161);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(candidates[index]).toMatchObject({ rollsAgainstGiant: true, reversal: { move: { slot: 162 }, immediate: true } });
    for (const reversed of [false, true]) {
      const { match, preview, members, gaps } = rig(austin, andre);
      const [actor, giant] = members;
      const pair = preview.combat.counters.moves.prepare(actor, parentMove(2054, 13357), actor, giant, match, 85, 86,
        undefined, "move")();
      // Group draw, then the automatic giant roll (<= 500 reverses at equal Spirit).
      const rng = vi.spyOn(match.rng, "draw").mockReturnValueOnce(index * 250).mockReturnValueOnce(reversed ? 0 : 999);
      untilChained(match, pair, giant);
      expect(rng).toHaveBeenCalledTimes(2);
      const chain = pair.move!;
      const [performer, receiver] = reversed ? [giant, actor] : [actor, giant];
      expect(chain).toMatchObject({ owner: performer, actor: performer, receiver, move: { slot: reversed ? 162 : 161 } });
      expect(pair.hold.swapped).toBe(reversed);
      expectPlacement(performer, receiver, clipDefinition(chain.move.master.receiverFile).placement!);
      expect(gaps).not.toHaveBeenCalled();
    }
  });

  it("stages Bull Buchanan's actual link-77 parent with all candidates and the giant-owned reversal", () => {
    const move = [...bull.moveset.slots.keys()].map(slot => availableAttack(bull.moveset, slot, combatCatalog))
      .find(move => move?.record.id === 213)!;
    expect(move.record.linkSlot).toBe(77);
    const base = frontGrappleClips(bull.moveset, move, combatCatalog, "lock-up move", { actor: side(bull), receiver: side(austin) });
    const giant = frontGrappleClips(bull.moveset, move, combatCatalog, "lock-up move", { actor: side(bull), receiver: side(andre) });
    expect(base).toMatchObject({ selectableChain: true });
    expect("files" in base && [...base.files.keys()]).toEqual(expect.arrayContaining(plans(77, bull, austin)!
      .flatMap(({ forward }) => [forward.master.actorFile, forward.master.receiverFile])));
    expect("files" in giant && [...giant.files.keys()]).toEqual(expect.arrayContaining(plans(77, bull, andre)!
      .flatMap(({ forward, reversal }) => [forward, reversal?.move].flatMap(move => move ? [move.master.actorFile, move.master.receiverFile] : []))));
    const incomplete = { ...bull.moveset, capabilities: new Set([...bull.moveset.capabilities].filter(slot => slot !== 80)) };
    expect(frontGrappleClips(incomplete, move, combatCatalog, "lock-up move", { actor: chainSide(incomplete), receiver: side(austin) }))
      .toEqual({ gap: "lock-up continuation" });
  });

  it("keeps both random groups, their giant fallbacks, and the unrolled back-Special 856 link", () => {
    expect(plans(74)!.map(candidate => candidate.base.slot)).toEqual([73, 74, 75, 76]);
    expect(plans(77)!.map(candidate => candidate.base.slot)).toEqual([77, 78, 79, 80]);
    const linkedParent = (wrestler: Row) =>
      [182, 183, 184, 185].map(slot => availableAttack(wrestler.moveset, slot, combatCatalog)).find(move => move?.record.id === 856);
    const owner = combatCatalog.wrestlers.find(wrestler => linkedParent(wrestler) &&
      !availableAttack(wrestler.moveset, 81, combatCatalog)?.record.worksOnGiant)!;
    const parent = linkedParent(owner)!;
    const backSpecial = plans(81, owner, andre)![0];
    expect(backSpecial).toMatchObject({ forward: { slot: 161 }, rollsAgainstGiant: false, reversal: null });
    const giant = frontGrappleClips(owner.moveset, parent, combatCatalog, "lock-up reversal", { actor: side(owner), receiver: side(andre) });
    expect("files" in giant && [...giant.files.keys()]).toEqual(expect.arrayContaining([17162, 17163]));
    expect("selectableChain" in giant).toBe(false);
    expect(library.get(17162).file).toBe(17162);
    expect([...counterLinkPlacements.values()].map(link => link.slot)).toEqual([183, 183, 183, 183]);
    // Records 574, 835 and 856 keep their catalog link placements.
    for (const record of [574, 835, 856]) expect(chainedLinkPlacements.has(record)).toBe(false);
  });
});
