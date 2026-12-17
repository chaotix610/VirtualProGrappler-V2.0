import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { clipGap } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { packageIGrappleResourceAudit } from "../../src/data/combat/grappleResources";
import { strikeClipFiles } from "../../src/data/combat/strikeClips";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { Match } from "../../src/game/combat/Match";
import { attackEnding, moveEnding } from "../../src/game/combat/moveEndings";
import { PairedMoves } from "../../src/game/combat/pairedMoves";
import { GIANT_WEIGHT_CLASS, resolveLockupReversal } from "../../src/game/combat/reversalRules";
import animationCatalog from "../../data/animations/animations.json";
import manifest from "../../docs/animations/back-corner-counter-packet/proposed-catalog-manifest.json";

const roster = combatCatalog.wrestlers.slice(0, 4);
const audit = packageIGrappleResourceAudit(roster.map(w => w.moveset), combatCatalog);
const back = audit.filter(row => [73,74,75,76,77,78,79,80,81,84,85,161,162].includes(row.slot));
const frontCorner = audit.filter(row => row.slot >= 108 && row.slot <= 128);
const backCorner = audit.filter(row => row.slot >= 130 && row.slot <= 138);
const continuations = audit.filter(row => row.role === "continuation");
const rowKey = (row: typeof audit[number]) => `${roster[row.moveset].profile.id}:${row.slot}`;
const auditRow = (moveset: number, slot: number) => audit.find(row => row.moveset === moveset && row.slot === slot)!;
const root = fileURLToPath(new URL("../../", import.meta.url));

describe("Package I grapple resource audit", () => {
  it("inventories each sandbox profile's table, continuations and catalog-backed numeric files", () => {
    expect(roster.map(w => [w.profile.id, w.profile.parameters[1]])).toEqual([
      ["the-rock", 0], ["steve-austin", 0], ["undertaker", 0], ["kane", 0],
    ]);
    const tableSlots = [73,74,75,76,77,78,79,80,81,84,85,108,109,110,111,112,113,114,115,116,117,
      118,119,120,121,122,123,124,125,126,127,128,130,131,132,133,134,135,136,137,138,161,162];
    for (const [index, wrestler] of roster.entries()) {
      const rows = audit.filter(row => row.moveset === index);
      expect(rows.filter(row => row.role !== "continuation").map(row => row.slot).sort((a,b) => a-b)).toEqual(tableSlots);
      const slots = rows.filter(row => row.role === "continuation").map(row => row.slot).sort((a,b) => a-b);
      expect(slots).toEqual(rows.filter(row => row.ending === "hold" || row.ending === "pin")
        .map(row => wrestler.moveset.continuations.get(row.slot)!).sort((a,b) => a-b));
    }
    expect(audit).toHaveLength(206);
    expect(audit.filter(row => row.status === "no animation").map(rowKey)).toEqual(["the-rock:124", "kane:124"]);
    expect(audit.filter(row => row.status === "empty")).toEqual([]);
    expect(audit.filter(row => row.status === "no animation").map(row => [row.master, row.record, row.actorFile, row.receiverFile]))
      .toEqual([[3982,665,null,null], [3982,665,null,null]]);
    expect(combatCatalog.masters.get(3982)).toMatchObject({ actorFile: 13090, receiverFile: 13091, noAnimation: true });
    const files = new Set<number>();
    for (const row of audit.filter(row => row.status !== "no animation")) {
      for (const [file, clip] of [[row.actorFile, row.actorClip], [row.receiverFile, row.receiverClip]] as const) {
        const def = combatCatalog.clip(file!);
        expect(clip).toEqual({ id: def.id, path: def.path, timing: "move-csv" });
        if (!files.has(file!)) expect(existsSync(join(root, def.path)), def.path).toBe(true);
        files.add(file!);
      }
    }
    expect(files.size).toBe(100);
    expect(audit.flatMap(row => row.gaps)).toEqual([]);
  });

  it("counts absent placement separately from each authored evidence status and unavailable rows", () => {
    const counts = (rows: typeof audit) => rows.reduce<Record<string, number>>((counts, row) => {
      const status = row.receiverFile === null ? row.status : row.placement ?? "none";
      counts[status] = (counts[status] ?? 0) + 1;
      return counts;
    }, {});
    expect(counts(back)).toEqual({ hypothesis: 44, likely: 8 });
    expect(counts(frontCorner)).toEqual({ hypothesis: 82, "no animation": 2 });
    expect(counts(backCorner)).toEqual({ hypothesis: 36 });
    // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D2 replaces the 14 category-inferred rows.
    expect(counts(continuations)).toEqual({ hypothesis: 34 });
    const missingFiles = (rows: typeof audit) => [...new Set(rows.filter(row => row.gaps.includes("receiver placement"))
      .map(row => row.receiverFile!))].sort((a,b) => a-b);
    expect(missingFiles(back)).toEqual([]);
    expect(missingFiles(frontCorner)).toEqual([]);
    expect(missingFiles(backCorner)).toEqual([]);
    expect(missingFiles(continuations)).toEqual([]);
  });

  it("resolves all sandbox corner swaps at t9 using the attacker's derived slot and the defender's style", () => {
    const baseSlots = [108,113,118,123,130,132,134,136];
    const commonFrontVariants = [[111,111,109,109,110,109], [116,116,114,114,115,114], [121,121,119,119,120,119]];
    const front123Variants = {
      "the-rock": [125,125,125,125,125,126],
      "steve-austin": [126,126,124,124,125,124],
      "undertaker": [126,126,124,124,125,124],
      "kane": [125,125,125,125,125,126],
    };
    const isDerivedReversalSlot = (base: number, slot: number) => combatCatalog.slots.get(slot)?.base === base
      && combatCatalog.slots.get(slot)?.fill === "derived";
    for (const [index, owner] of roster.entries()) {
      const variants = [...commonFrontVariants, front123Variants[owner.profile.id as keyof typeof front123Variants],
        ...[131,133,135,137].map(slot => Array<number>(6).fill(slot))];
      for (const [i, slot] of baseSlots.entries()) {
        const row = auditRow(index, slot);
        const attack = availableAttack(owner.moveset, slot, combatCatalog)!;
        expect(row.variants).toEqual(variants[i]);
        expect(row.swapFrame).toBe(1);
        for (const defender of roster) {
          const defenderStyle = defender.profile.parameters[1];
          const expected = variants[i][defenderStyle];
          expect(resolveLockupReversal({
            reversed: true, hold: { turnbuckle: true, back: slot >= 130, defenderOnApron: false, attackerOnApron: false,
              strong: [118,123,134,136].includes(slot), specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false },
            slot, specialChoice: false, recordId: attack.record.id, reversible: attack.record.reversible, defenderStyle,
            defenderWeightClass: defender.profile.weightClass, reversalFrame: combatCatalog.timings.get(row.actorFile!)?.reversalFrame,
            variants: combatCatalog.reversalVariants, isDerivedReversalSlot,
          })).toEqual({ kind: "frontSwap", owner: "choice", slot: expected, swapFrame: 1 });
          expect(availableAttack(owner.moveset, expected, combatCatalog)).not.toBeNull();
          const variant = auditRow(index, expected);
          expect(variant.gaps).toEqual([]);
        }
      }
      for (const slot of [128,138]) {
        expect(auditRow(index, slot).variants).toBeNull();
        expect(auditRow(index, slot).swapFrame).toBeNull();
      }
    }
  });

  it("records immediate back reversals in the defender's moveset and both weak corner-back links", () => {
    for (const [index, defender] of roster.entries()) {
      const choice = auditRow(index, 73);
      for (const [strong, giant, counter] of [[false,false,84], [true,false,85], [false,true,162]] as const) {
        const resolution = resolveLockupReversal({
          reversed: true, hold: { back: true, turnbuckle: false, strong, defenderOnApron: false, attackerOnApron: false,
            specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false },
          slot: giant ? 161 : choice.slot, specialChoice: false, recordId: (giant ? auditRow(index,161) : choice).record!,
          reversible: true, defenderStyle: defender.profile.parameters[1],
          defenderWeightClass: giant ? GIANT_WEIGHT_CLASS : defender.profile.weightClass,
          reversalFrame: null, variants: combatCatalog.reversalVariants,
        });
        expect(resolution).toEqual({ kind: "immediate", owner: "defender", slot: counter });
        expect(availableAttack(defender.moveset, counter, combatCatalog)?.master.receiverFile).toBe(auditRow(index, counter).receiverFile);
      }
      for (const slot of [131,133]) expect(auditRow(index,slot)).toMatchObject({ ending: "link", next: 85 });
    }
    expect(audit.filter(row => row.ending === "lockup").map(rowKey)).toEqual(["the-rock:85"]);
  });

  it("preloads the approved in-ring and corner lock-ups and mapped grab-counter clips", () => {
    const preloaded = new Set(strikeClipFiles(roster.map(w => w.moveset), combatCatalog));
    for (const file of [11909,11910,11911,11912,11913,11914,11917,11918,11919,11920]) {
      expect(clipGap(file)).toBeNull();
      expect(preloaded.has(file)).toBe(true);
    }
    for (const [file, length, endCode] of [
      [11877,19,1], [11878,19,1], [11879,15,1], [11880,15,1],
      [11858,17,1], [11859,17,3], [11881,17,1], [11882,17,3],
    ]) {
      expect(preloaded.has(file)).toBe(true);
      expect(combatCatalog.clip(file)).toMatchObject({ length, endCode, timingSource: "engine-csv" });
    }
    for (const file of [11859,11882]) expect(combatCatalog.clip(file)).toMatchObject({
      placement: { translation: { x: 0, y: 0, z: 62 }, yaw: 180, status: "hypothesis" },
      endTurn: 0.3515625,
    });
  });

  it("preserves surveyed placements, former source bytes and the GP-D6 back-hold updates", () => {
    const catalog = new Map(animationCatalog.animations.map(entry => [entry.id, entry]));
    const survey = JSON.parse(readFileSync(join(root,"docs/animations/back-corner-counter-packet/analysis.json"),"utf8")).category_alignment;
    const matches = (targetId: string, { note: _note, ...placement }: typeof manifest.back_grapple_move_placements.category_proposal) =>
      expect(catalog.get(targetId)?.placement, targetId).toEqual(placement);
    const backStarts = survey["back grapple"].pairs.filter((pair: { target_id: string }) => !pair.target_id.includes("part-2"));
    expect(backStarts).toHaveLength(76);
    for (const { target_id } of backStarts) {
      matches(target_id, manifest.back_grapple_move_placements.category_proposal);
      expect(catalog.get(target_id)?.notes).toContain('Original source placement bytes: {"turn_units":0,"distance_units":16}.');
    }
    const continuations = survey["back grapple"].pairs.filter((pair: { target_id: string }) => pair.target_id.includes("part-2"));
    expect(continuations).toHaveLength(27);
    const sameTakeIds = new Set([14387, 14397, 14407, 14417, 14509, 14579, 14621, 14661, 14742]
      .map(file => combatCatalog.clip(file).id));
    // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D2 refits the Spinning Hurracanrana pin.
    const refit = combatCatalog.clip(14569).id;
    expect(catalog.get(refit)?.placement).toEqual({ translation_m: [0, 0, -0.65], yaw_degrees: 0,
      rotation_xyzw: [0, 0, 0, 1], status: "hypothesis" });
    for (const { target_id } of continuations.filter((pair: { target_id: string }) => pair.target_id !== refit)) {
      const sameTake = sameTakeIds.has(target_id);
      expect(catalog.get(target_id)?.placement, target_id).toMatchObject({
        status: sameTake ? "hypothesis" : "inferred from category (back grapple)",
        translation_m: [0, 0, sameTake ? 0.39 : 0.16],
        yaw_degrees: 0,
      });
    }
    const front = survey["turnbuckle front"];
    const frontStarts = front.pairs.filter((pair: { target_id: string; elevated: boolean }) =>
      !pair.elevated && !pair.target_id.includes("part-2") && !front.starting_pairs.ground_not_entered_from_the_lockup.includes(pair.target_id));
    expect(frontStarts).toHaveLength(29);
    for (const { target_id } of frontStarts) matches(target_id, manifest.turnbuckle_move_placements.entries[0].proposed);
    for (const entry of [
      ...manifest.back_grapple_move_placements.entries,
      ...manifest.back_reversal_placements.entries,
      ...manifest.turnbuckle_move_placements.entries.filter(entry => entry.decision === 10 ||
        [15469,15461,15463,15465,15701].includes(entry.file)),
    ]) {
      if (entry.file === 17163 || entry.file === 17165) continue; // GP-D3 values are pinned in catalog.test.ts.
      matches(entry.id, entry.proposed);
    }
    for (const entry of manifest.shared_pair_placements.entries) matches(entry.id, entry.placement);
    for (const file of [15599,15601,15603,15605,15607,15631,15699,15705]) {
      expect(combatCatalog.clip(file).placement?.status, String(file)).toBe("hypothesis");
    }
  });

  it("matches the full data and runtime ending for all 170 playable table moves", () => {
    const match = new Match({ seed: 1n });
    const moves = new PairedMoves({
      catalog: combatCatalog,
      clips: { get: file => {
        const clip = combatCatalog.clip(file);
        return { ...clip, frames: Array.from({ length: clip.playedHalfFrames + 1 }, () => []) };
      } },
      // Fixture pose isolates ending dispatch across both placed and gated pairs.
      placement: () => ({ translation: { x: 0, y: 0, z: 0 }, yaw: 0 }),
      damage: () => {}, receiverEnd: () => {}, prepareEnd: () => null, afterUpdate: () => {},
    });
    for (const id of [85,86]) match.states.define({
      id, name: "audit move", parent: "Engaged.Move", paired: true, enter: w => moves.enter(w), update: () => {},
    });
    const players = roster.map(wrestler => match.addWrestler({ ...wrestler,
      body: { position: { x: 0, y: 90, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 },
    }));
    const playable = audit.filter(row => row.ending !== null);
    expect(playable).toHaveLength(170);
    for (const row of playable) {
      const owner = players[row.moveset], opponent = players[(row.moveset + 1) % players.length];
      const swapped = row.role === "turnbuckle front reversal" || row.role === "turnbuckle back reversal";
      const [actor, receiver] = swapped ? [opponent, owner] : [owner, opponent];
      const pair = moves.start(owner, row.slot, actor, receiver, match, 85, 86);
      const attack = availableAttack(owner.moveset!,row.slot,combatCatalog)!;
      const expected = attackEnding(owner.moveset!, attack, combatCatalog.clip(row.actorFile!).endCode,
        combatCatalog.clip(row.receiverFile!).endCode, combatCatalog);
      expect(moveEnding(pair.move!, combatCatalog), rowKey(row)).toEqual(expected);
      expect(expected.kind).toBe(row.ending);
      match.release(pair, 0, 0);
    }
  });

  it("keeps the inventory module out of the production source tree's callers", () => {
    const sourceRoot = join(root, "src");
    const inventory = join("data", "combat", "grappleResources.ts");
    const sourceFiles = readdirSync(sourceRoot, { recursive: true, encoding: "utf8" })
      .filter(path => /\.(?:[cm]?[jt]sx?|vue)$/.test(path) && path !== inventory);
    const callers = sourceFiles.filter(path => /\bgrappleResources\b/.test(readFileSync(join(sourceRoot, path), "utf8")));
    expect(callers).toEqual([]);
  });
});
