import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import animationCatalog from "../../data/animations/animations.json";
import manifest from "../../docs/animations/apron-lockup-m9-packet/proposed-catalog-manifest.json";
import { combatCatalog } from "../../src/data/combat/catalog";
import { packageJGrappleResourceAudit } from "../../src/data/combat/grappleResources";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { LOCATION, MAT_HEIGHT } from "../../src/game/combat/location";
import { Match } from "../../src/game/combat/Match";
import { attackEnding, moveEnding } from "../../src/game/combat/moveEndings";
import { PairedMoves } from "../../src/game/combat/pairedMoves";
import { resolveLockupReversal } from "../../src/game/combat/reversalRules";

const roster = combatCatalog.wrestlers.slice(0, 4);
const audit = packageJGrappleResourceAudit(roster.map(w => w.moveset), combatCatalog);
const apron = audit.filter(row => row.slot >= 145 && row.slot <= 152);
const assigned = apron.filter(row => row.status !== "empty");
const root = fileURLToPath(new URL("../../", import.meta.url));
type AuditRow = typeof audit[number];

const rowKey = (row: AuditRow) => `${roster[row.moveset].profile.id}:${row.slot}`;
const startingLocations = (slot: number) => slot >= 148 && slot <= 151
  ? [LOCATION.APRON, LOCATION.RING] as const
  : [LOCATION.RING, LOCATION.APRON] as const;

describe("Package J grapple resource audit", () => {
  it("inventories all 32 apron slots and the exact 25 assigned pairs", () => {
    expect(roster.map(w => w.profile.id)).toEqual(["the-rock", "steve-austin", "undertaker", "kane"]);
    const expectedActors = [
      [16827, 16825, null, 16831, 16841, 16839, null, 16859],
      [16827, 16825, null, 16831, 16839, 16837, null, 16859],
      [16827, 16825, null, 16833, 16839, 16837, 16853, 16859],
      [16827, 16825, null, 16833, 16839, 16837, null, 16859],
    ];
    for (const [index, actors] of expectedActors.entries()) {
      const rows = apron.filter(row => row.moveset === index);
      expect(rows.map(row => row.slot)).toEqual([145, 146, 147, 148, 149, 150, 151, 152]);
      expect(rows.map(row => row.actorFile)).toEqual(actors);
      expect(rows.map(row => row.receiverFile)).toEqual(actors.map(file => file === null ? null : file + 1));
    }
    expect(assigned).toHaveLength(25);
    expect(apron.filter(row => row.status === "empty")).toHaveLength(7);
    expect(apron.filter(row => row.status === "no animation")).toEqual([]);
    for (const row of assigned) {
      expect(row.status, rowKey(row)).toBe("ready");
      expect(row.placement, rowKey(row)).toBe("hypothesis");
      expect(row.gaps, rowKey(row)).toEqual([]);
      expect([row.ending, row.next, row.allocatedContinuation], rowKey(row)).toEqual(["release", null, null]);
    }
    expect([...new Set(assigned.map(row => row.receiverFile))].sort((a, b) => a! - b!))
      .toEqual([16826, 16828, 16832, 16834, 16838, 16840, 16842, 16854, 16860]);
    for (const row of audit.filter(row => row.actorFile !== null)) {
      for (const [file, clip] of [[row.actorFile!, row.actorClip], [row.receiverFile!, row.receiverClip]] as const) {
        const definition = combatCatalog.clip(file);
        expect(clip).toEqual({ id: definition.id, path: definition.path, timing: "move-csv" });
        expect(existsSync(join(root, definition.path)), definition.path).toBe(true);
      }
    }
  });

  it("pins the exact timing rows and counts t0 transitions separately from nonzero codes and t16 markers", () => {
    // Length, end code, engine yaw, t0, t16, actor then receiver.
    const timingByActor = new Map([
      [16825, [[74, 20, 0, 1, 0], [83, 28, 0, 1, 0]]],
      [16827, [[81, 1, 0, 1, 55], [91, 21, 90, 2, 55]]],
      [16831, [[74, 1, 180, 1, 60], [70, 3, 0.4, 1, 60]]],
      [16833, [[135, 1, 1.4, 3, 84], [113, 28, 0, 2, 84]]],
      [16837, [[49, 1, -139.9, 2, 0], [61, 42, 27.8, 1, 0]]],
      [16839, [[50, 1, 0, 2, 0], [52, 42, -0.4, 0, 0]]],
      [16841, [[89, 1, 0, 3, 69], [89, 20, 0, 1, 69]]],
      [16853, [[105, 1, 180, 2, 72], [108, 38, -89.6, 2, 72]]],
      [16859, [[124, 20, 0, 1, 0], [133, 28, 0, 1, 0]]],
    ]);
    const transitionCounts: Record<string, number> = {};
    let nonzeroT0 = 0;
    let markedT16 = 0;
    let rowsWithTransition = 0;
    for (const row of assigned) {
      let changed = false;
      for (const [index, timing] of [row.actorTiming!, row.receiverTiming!].entries()) {
        const [length, endCode, endTurn, locationCode, t16] = timingByActor.get(row.actorFile!)![index];
        expect(timing, rowKey(row)).toMatchObject({ length, endCode, locationCode, t16 });
        expect(timing.endTurn, rowKey(row)).toBeCloseTo(endTurn, 8);
        if (locationCode !== 0) nonzeroT0++;
        if (t16 !== 0) markedT16++;
        const start = startingLocations(row.slot)[index];
        const finish = [start, LOCATION.RING, LOCATION.FLOOR, LOCATION.APRON][locationCode];
        if (start === finish) continue;
        changed = true;
        const key = `${index === 0 ? "actor" : "receiver"}:${start}>${finish}`;
        transitionCounts[key] = (transitionCounts[key] ?? 0) + 1;
      }
      if (changed) rowsWithTransition++;
    }
    expect(nonzeroT0).toBe(46);
    expect(markedT16).toBe(20);
    expect(rowsWithTransition).toBe(24);
    expect(transitionCounts).toEqual({
      "actor:2>1": 2, "actor:2>4": 8,
      "receiver:1>4": 3, "receiver:2>1": 8, "receiver:2>4": 4,
    });
  });

  it("preserves the sandbox placements and receiver anchors alongside the GP-D5 apron additions", () => {
    const byId = new Map(animationCatalog.animations.map(clip => [clip.id, clip]));
    const sandbox = manifest.move_placements.filter(move => move.apply === "now (sandbox movesets)");
    const approvedApronAdditions = new Set([
      "sunset-flip-over-ropes-target",
      "suplex-to-outside-target",
      "powerbomb-to-outside-target",
    ]);
    expect(sandbox).toHaveLength(9);
    for (const move of manifest.move_placements) {
      const clip = byId.get(move.target_clip)!;
      if (sandbox.includes(move)) expect(clip.placement).toEqual(move.placement);
      else if (approvedApronAdditions.has(move.target_clip)) expect(clip.placement?.status).toBe("likely");
      else expect(clip.placement).toBeUndefined();
    }
    for (const pair of manifest.catalog_shared_pairs) {
      expect(byId.get(pair.id)).toMatchObject(pair.set);
      const placement = byId.get(pair.id)?.placement;
      if (placement) expect(placement).not.toHaveProperty("raw");
    }
  });

  it("finds both carry-flagged assignments, including the allocated part 2", () => {
    const carry = audit.filter(row => row.carryFlags !== 0);
    expect(audit).toHaveLength(34);
    expect(carry.map(row => [rowKey(row), row.master, row.record, row.carryFlags, row.actorFile, row.receiverFile,
      row.allocatedContinuation, row.parentSlot, row.placement, row.ending, row.gaps])).toEqual([
      ["undertaker:35", 960, 188, 0x800, 13475, 13476, 297, null, "likely", "release", ["continuation rule"]],
      // HANDLING-STATES-SPEC HS-D5: the fitted loop placement replaced the category default.
      ["undertaker:297", 961, 189, 0x800, 13477, 13478, null, 35, "likely", null, []],
    ]);
    for (const row of carry) {
      const timing = { length: row.slot === 35 ? 48 : 30, endCode: 0, endTurn: 0, locationCode: 0, t16: 0 };
      expect([row.actorTiming, row.receiverTiming]).toEqual([timing, timing]);
    }
  });

  it("resolves reversible weak and strong picks to each defender's own immediate apron counter", () => {
    for (const row of assigned.filter(row => [145, 146, 149, 150, 151].includes(row.slot))) {
      const attacker = roster[row.moveset];
      const move = availableAttack(attacker.moveset, row.slot, combatCatalog)!;
      const defenderOnApron = row.slot <= 147;
      const reversalSlot = defenderOnApron ? 148 : 152;
      for (const [index, defender] of roster.entries()) {
        if (index === row.moveset) continue;
        const hold = {
          defenderOnApron, attackerOnApron: !defenderOnApron, strong: row.slot !== 145 && row.slot !== 149,
          back: false, turnbuckle: false, specialAtGrab: row.slot === 151, specialRequested: row.slot === 151,
          swapped: false, whipMode: false,
        };
        const resolution = resolveLockupReversal({
          reversed: true, hold, slot: row.slot, specialChoice: row.slot === 151,
          recordId: move.record.id, reversible: move.record.reversible, defenderStyle: defender.profile.parameters[1],
          defenderWeightClass: defender.profile.weightClass, reversalFrame: 9, variants: combatCatalog.reversalVariants,
        });
        expect(resolution, rowKey(row)).toEqual(row.slot === 151 ? null
          : { kind: "immediate", owner: "defender", slot: reversalSlot });
        const counter = availableAttack(defender.moveset, reversalSlot, combatCatalog)!;
        const expectedActorFile = reversalSlot === 152 ? 16859 : index < 2 ? 16831 : 16833;
        expect(counter.master.actorFile).toBe(expectedActorFile);
      }
    }
  });

  it("matches runtime moveEnding and data-only attackEnding for every assigned apron pair", () => {
    const match = new Match({ seed: 1n });
    const runtimeEndings: ReturnType<typeof moveEnding>[] = [];
    const moves = new PairedMoves({
      catalog: combatCatalog,
      clips: { get: file => {
        const clip = combatCatalog.clip(file);
        const origin = [{ x: 0, y: 0, z: 0 }];
        return { ...clip, frames: Array.from({ length: clip.playedHalfFrames + 1 }, () => origin) };
      } },
      // Fixture origins isolate timing and ending dispatch from the unverified placement.
      placement: () => ({ translation: { x: 0, y: 0, z: 0 }, yaw: 0 }),
      damage: () => {}, receiverEnd: () => {}, afterUpdate: () => {},
      prepareEnd: (move, ending) => {
        runtimeEndings.push(moveEnding(move, combatCatalog));
        if (ending.kind !== "release") throw new Error("Expected an apron release ending");
        return () => match.release(move.actor.engagement!, ending.actorState, ending.receiverState);
      },
    });
    for (const id of [85, 86]) match.states.define({
      id, name: "audit move", parent: "Engaged.Move", paired: true,
      enter: w => moves.enter(w), update: w => moves.update(w, match),
    });
    for (const id of [48, 49, 51]) match.states.define({ id, name: "audit exit", parent: "Control", update: () => {} });
    const wrestlers = roster.map(wrestler => match.addWrestler({ ...wrestler,
      body: { position: { x: 0, y: MAT_HEIGHT, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 },
    }));
    for (const row of assigned) {
      const actor = wrestlers[row.moveset], receiver = wrestlers[(row.moveset + 1) % wrestlers.length];
      const starts = startingLocations(row.slot);
      for (const [index, wrestler] of [actor, receiver].entries()) {
        wrestler.body!.loc.bits = starts[index];
        wrestler.body!.position.y = MAT_HEIGHT;
      }
      const attack = availableAttack(actor.moveset!, row.slot, combatCatalog)!;
      const timings = [row.actorTiming!, row.receiverTiming!] as const;
      const expected = attackEnding(actor.moveset!, attack, timings[0].endCode, timings[1].endCode, combatCatalog);
      const priorEndCount = runtimeEndings.length;
      moves.start(actor, row.slot, actor, receiver, match, 85, 86);
      const updates = Math.max(...timings.map(timing => timing.length));
      for (let tick = 0; tick < updates && actor.engagement; tick++) match.update();
      expect(runtimeEndings.slice(priorEndCount), rowKey(row)).toEqual([expected]);
      expect(expected, rowKey(row)).toEqual({
        kind: row.ending, actorState: [146, 152].includes(row.slot) ? 49 : 48,
        receiverState: row.receiverFile === 16832 ? 51 : 49,
      });
      expect(actor.engagement, rowKey(row)).toBeNull();
      for (const [index, wrestler] of [actor, receiver].entries()) {
        const end = [starts[index], LOCATION.RING, LOCATION.FLOOR, LOCATION.APRON][timings[index].locationCode!];
        expect(wrestler.body!.loc.bits, rowKey(row)).toBe(end);
        expect(wrestler.body!.position.y, rowKey(row)).toBe(end === LOCATION.FLOOR ? 0 : MAT_HEIGHT);
      }
    }
    expect(runtimeEndings).toHaveLength(25);
  });

  it("has zero production callers", () => {
    const source = join(root, "src");
    const inventory = join("data", "combat", "grappleResources.ts");
    const callers = readdirSync(source, { recursive: true, encoding: "utf8" })
      .filter(path => path !== inventory && /\.(?:[cm]?[jt]sx?|vue)$/.test(path))
      .filter(path => /\bgrappleResources\b/.test(readFileSync(join(source, path), "utf8")));
    expect(callers).toEqual([]);
  });
});
