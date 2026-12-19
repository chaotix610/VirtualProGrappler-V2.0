/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/movesets.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it } from "vitest";
import Ajv from "ajv";
import setup from "../../data/combat/reference-setup.json";
import schema from "../../data/schemas/reference-setup.schema.json";
import { combatCatalog } from "../../src/data/combat/catalog";
import { expectedMovesets } from "../../src/data/combat/referenceExpectations";
import { resolveMoveset, resolveReferenceMoveset } from "../../src/data/combat/movesets";
import { rosterSource } from "../../src/data/combat/profiles";
import { storedMaster } from "../../src/data/combat/masters";

describe("moveset setup (MOVE-SYSTEM §4.2)", () => {
  it("validates 13 fixed masters and 284 explicit continuation parents", () => {
    expect(new Ajv().validate(schema,setup)).toBe(true);
    expect(new Set(setup.fixedSlots.map(entry=>entry.slot)).size).toBe(13);
    // VPG design: GROUND-MOVES-REMAINING-SPEC GM-D4 appends 11 played hold masters (273 → 284).
    expect(setup.continuationParents).toHaveLength(284);
    expect(new Set(setup.continuationParents).size).toBe(284);
    expect(setup.continuationParents.slice(-11)).toEqual([11540,11550,11610,11620,11640,11650,11700,11740,11750,16660,16670]);
    expect(setup.emptyContinuationParents).toEqual([12320,12420,12440,12470,12480,12490,12520,12530]);
    const counts=new Map<string,number>();
    for (const slot of combatCatalog.slots.values()) counts.set(slot.fill,(counts.get(slot.fill) ?? 0)+1);
    expect(Object.fromEntries(counts)).toEqual({stored:157,derived:95,unused:24,fixed:13,combo_only:2});
  });

  it("reproduces every filled and empty slot for all 64 wrestlers and 256 costumes", () => {
    const expected=new Map<number,{slot:number;master:number;record:number;filledBy:string}[]>();
    for (const row of expectedMovesets()) {
      const rows=expected.get(row.wrestler) ?? [];
      rows.push({slot:row.slot,master:row.master,record:row.record,filledBy:row.filledBy}); expected.set(row.wrestler,rows);
    }
    const costumes=new Set<number>();
    for (const wrestler of combatCatalog.wrestlers) {
      const actual=[...wrestler.moveset.slots.values()].flatMap(entry=>entry ? [{slot:entry.slot,master:entry.master,record:entry.record,filledBy:entry.filledBy}] : []);
      for (const costume of wrestler.profile.costumeIndices) {
        costumes.add(costume);
        expect(actual,`${wrestler.profile.id}, costume ${costume}`).toEqual(expected.get(costume));
        const filled=new Set(expected.get(costume)!.map(row=>row.slot));
        for (let slot=1;slot<=291;slot++) expect(wrestler.moveset.slots.get(slot)===null).toBe(!filled.has(slot));
      }
    }
    expect(combatCatalog.wrestlers).toHaveLength(64); expect(costumes.size).toBe(256);
  });

  it("allocates each hold's own continuation in ascending slot order, including duplicate masters", () => {
    const rock=combatCatalog.wrestlers[0].moveset;
    expect(rock.continuations.get(19)).toBe(292);
    expect(rock.slots.get(292)).toMatchObject({master:16589,record:48,parentSlot:19,filledBy:"continuation"});
    expect(rock.continuations.get(77)).toBe(301); expect(rock.continuations.get(78)).toBe(302);
    expect(rock.slots.get(301)?.master).toBe(2671); expect(rock.slots.get(302)?.master).toBe(2671);
    for (const wrestler of combatCatalog.wrestlers) for (const [parentSlot,continuation] of wrestler.moveset.continuations) {
      const entry=wrestler.moveset.slots.get(continuation);
      if (entry) expect(entry.master).toBe(wrestler.moveset.slots.get(parentSlot)!.master+1);
      else expect(setup.emptyContinuationParents).toContain(wrestler.moveset.slots.get(parentSlot)!.master);
    }
    const austin=combatCatalog.wrestlers.find(w=>w.profile.id==="steve-austin")!.moveset;
    expect(austin.slots.get(321)).toBeNull(); expect(austin.slots.get(322)?.master).toBe(16517);
  });

  it("keeps master identity and recognizes no-animation sentinels before resolving GLBs", () => {
    expect(combatCatalog.masters.get(16589)?.record).toBe(48); expect(combatCatalog.masters.get(513)?.record).toBe(48);
    expect(combatCatalog.masters.get(954)).toMatchObject({actorFile:13090,receiverFile:13091,noAnimation:true});
    expect(storedMaster(13201).id).toBe(180);
    expect(() => storedMaster(13090)).toThrow("base masters");
    expect(() => storedMaster(-1)).toThrow("base masters");
  });

  it("uses numeric availability and rejects malformed stored input without accepting derived slots", () => {
    const rock=combatCatalog.wrestlers[0].moveset;
    for (let slot=1;slot<=291;slot++) expect(rock.capabilities.has(slot)).toBe(rock.slots.get(slot)!==null);
    expect(rock.capabilities.has(292)).toBe(false);
    expect(() => resolveMoveset([])).toThrow("157");
    const entries=rosterSource[0].moveset.slots;
    expect(() => resolveMoveset([...entries.slice(1),entries[1]])).toThrow("157");
    expect(() => resolveMoveset([{...entries[0],slot:6},...entries.slice(1)])).toThrow("not stored");
  });

  it("repairs 53 null Chop 01 assignments explicitly while keeping the original roster unchanged", () => {
    expect(combatCatalog.rosterRepairs).toHaveLength(53);
    const kane=rosterSource.find(w=>w.id==="kane")!;
    expect(kane.moveset.slots.find(slot=>slot.slot===172)?.animationFile).toBeNull();
    expect(combatCatalog.wrestlers.find(w=>w.profile.id==="kane")!.moveset.slots.get(172)).toMatchObject({master:4760,record:771,filledBy:"stored"});
    expect(resolveMoveset(kane.moveset.slots).slots.get(172)).toBeNull();
    const conflicting=kane.moveset.slots.map(slot=>slot.slot===172 ? {...slot,animationFile:13201} : slot);
    expect(()=>resolveReferenceMoveset(kane.id,conflicting)).toThrow("conflicts");
  });
});
