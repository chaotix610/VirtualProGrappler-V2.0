/**
 * Production Singles roster (MODE-D2) and shared match resources.
 * File: tests/combat/singlesRoster.test.ts
 *
 * Expected values are the audited table in
 * docs/combat/PRODUCTION-SINGLES-CONTRACT.md#playable-roster-audit.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import counterEvidence from "../../docs/animations/chained-counters-tb-packet/analysis.json";
import whipPerchEvidence from "../../docs/animations/whip-perch-polish-packet/analysis.json";
import { clipDefinition, clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { CombatModelResources } from "@/data/combat/hitRadii";
import { loadMatchResources, type MatchResources } from "@/data/combat/matchResources";
import { normalizeAuthoredProfile, profiles } from "@/data/combat/profiles";
import {
  buildSinglesRoster, isSinglesWrestlerId, resolveSinglesWrestler, SINGLES_FACE_OFF, SINGLES_INVENTORY,
  SINGLES_ROSTER_SUMMARY, singlesRosterEntries, singlesRosterEntry, singlesRosterRecord,
  type SinglesRosterSources,
} from "@/data/combat/singlesRoster";
import { strikeClipFiles } from "@/data/combat/strikeClips";
import { perchGrabSlots, whipCatchSlots } from "@/data/combat/whipCatches";
import { resolveAsset } from "@/data/assets";
import type { ClipLibrary } from "@/game/combat/animation";
import { availableAttack } from "@/game/combat/attackSelection";
import { legalActions } from "@/game/combat/cpu/actions";
import type { CapabilityCertificate, CpuAction, MemberFacts, PerceptionFacts } from "@/game/combat/cpu/types";
import { buildHostCapabilityCertificate } from "@/ui/combat/matchBootstrap";
import { WINNER_TAUNT_SLOT } from "@/ui/combat/matchWinnerPresentation";

const bytes = async (path: string) => Uint8Array.from(await readFile(new URL(`../../${path}`, import.meta.url))).buffer;
const text = (path: string) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");

type Source = "A" | "K" | "R";
/** id, display name, short name, profile source, model, pelvis, head, lb, weight class, speed, startup, slot 235, CPU counts. */
type Row = [string, string, string, Source, string, number, number, number, number, 1 | 2 | 3, number, number,
  [number, [number, number], [number, number], number]];
const AUDIT: readonly Row[] = [
  ["aki-man", "AKI MAN", "AKI MAN", "K", "aki_man", 41.60, 18.75, 242, 0x800, 2, 537, 17467, [10, [7, 8], [5, 6], 8]],
  ["al-snow", "AL SNOW", "AL", "R", "al_snow", 41.60, 18.75, 234, 0x800, 2, 540, 17258, [6, [7, 8], [8, 8], 8]],
  ["albert", "ALBERT", "ALBERT", "R", "albert", 46.80, 18.00, 325, 0x800, 2, 539, 17087, [10, [7, 8], [8, 8], 8]],
  ["andre-the-giant", "ANDRE THE GIANT", "ANDRE", "R", "andre_the_giant", 50.70, 18.00, 562, 0x1000, 1, 540, 17057, [10, [8, 8], [7, 7], 8]],
  ["big-boss-man", "BIG BOSS MAN", "BOSS MAN", "R", "big_boss_man", 46.80, 17.25, 315, 0x800, 2, 538, 17087, [10, [7, 8], [6, 6], 8]],
  ["bradshaw", "BRADSHAW", "BRADSHAW", "R", "bradshaw", 46.80, 18.75, 290, 0x800, 2, 532, 17004, [6, [7, 8], [6, 6], 7]],
  ["british-bulldog", "BRITISH BULLDOG", "BULLDOG", "R", "british_bulldog", 41.60, 17.25, 270, 0x800, 2, 541, 17087, [6, [7, 8], [7, 7], 8]],
  ["buh-buh-ray-dudley", "BUH BUH RAY DUDLEY", "BUH BUH", "R", "buh_buh_ray_dudley", 57.20, 17.25, 275, 0x800, 2, 537, 17104, [10, [7, 8], [7, 7], 8]],
  ["bull-buchanan", "BULL BUCHANAN", "BUCHANAN", "R", "bull_buchanan", 41.60, 18.00, 297, 0x800, 2, 540, 17087, [10, [8, 8], [7, 7], 7]],
  ["cactus-jack", "CACTUS JACK", "CACTUS", "R", "cactus_jack", 66.30, 18.75, 287, 0x800, 2, 545, 17428, [10, [7, 8], [6, 6], 8]],
  // VPG design: GROUND-MOVES-REMAINING-SPEC GM-D2. Armbar 01 (155) and the German suplex (158) certify: 6 -> 8.
  ["chris-benoit", "CHRIS BENOIT", "BENOIT", "R", "chris_benoit", 41.60, 17.25, 220, 0x400, 3, 548, 17244, [6, [7, 8], [7, 7], 8]],
  ["chris-jericho", "CHRIS JERICHO", "JERICHO", "R", "chris_jericho", 41.60, 18.75, 225, 0x400, 2, 540, 17087, [6, [8, 8], [8, 8], 8]],
  ["christian", "CHRISTIAN", "CHRISTIAN", "R", "christian", 41.60, 18.75, 215, 0x400, 3, 538, 17462, [9, [7, 8], [8, 8], 8]],
  ["chyna", "CHYNA", "CHYNA", "R", "chyna", 32.50, 17.25, 140, 0x400, 2, 538, 17087, [10, [7, 8], [8, 8], 8]],
  ["crash", "CRASH", "CRASH", "R", "crash", 41.60, 17.25, 120, 0x400, 3, 536, 16990, [9, [7, 8], [7, 7], 8]],
  ["d-lo-brown", "D'LO BROWN", "D'LO", "R", "d_lo_brown", 41.60, 17.25, 286, 0x800, 3, 541, 17416, [10, [7, 8], [7, 7], 8]],
  ["d-von-dudley", "D-VON DUDLEY", "D-VON", "R", "d_von_dudley", 41.60, 17.25, 240, 0x800, 2, 533, 17455, [10, [8, 8], [7, 7], 8]],
  ["dean-malenko", "DEAN MALENKO", "MALENKO", "R", "dean_malenko", 41.60, 17.25, 212, 0x400, 2, 539, 17087, [9, [7, 8], [6, 6], 8]],
  ["eddie-guerrero", "EDDIE GUERRERO", "GUERRERO", "R", "eddie_guerrero", 41.60, 18.75, 220, 0x400, 3, 541, 17225, [10, [7, 8], [8, 8], 8]],
  ["edge", "EDGE", "EDGE", "R", "edge", 41.60, 18.75, 240, 0x800, 3, 537, 17462, [9, [7, 8], [8, 8], 8]],
  ["essa-rios", "ESSA RIOS", "RIOS", "R", "essa_rios", 41.60, 18.75, 195, 0x400, 3, 544, 17087, [10, [7, 8], [7, 7], 8]],
  ["faarooq", "FAAROOQ", "FAAROOQ", "R", "faarooq", 41.60, 17.25, 270, 0x800, 2, 539, 17004, [6, [7, 8], [8, 8], 8]],
  ["steve-austin", "STEVE AUSTIN", "AUSTIN", "A", "steve_austin", 41.60, 17.25, 252, 0x800, 2, 537, 17467, [10, [7, 8], [5, 6], 8]],
];
const IDS = AUDIT.map(row => row[0]);
// GS-D11 (+34 ground-strike actor, +12 shared ground reactions) + PS-D15 (+64 pick-up, +2 step-over/hurdle) + RA-D8 (+2 roll-out).
// CT-D9 adds 99 candidate files (811 → 910 at the packet base) plus British Bulldog's slot-70 giant fallback 159 (17158/17159).
const DISTINCT_STARTUP_FILES = 914;

describe("singles roster registry", () => {
  it("lists exactly the 23 audited IDs in ID order with the audited labels and profile data", () => {
    expect(SINGLES_INVENTORY.map(entry => entry.id)).toEqual(IDS);
    expect(singlesRosterEntries()).toBe(SINGLES_ROSTER_SUMMARY);
    expect(Object.isFrozen(SINGLES_ROSTER_SUMMARY)).toBe(true);
    expect(SINGLES_ROSTER_SUMMARY.map(entry => entry.id)).toEqual(IDS);
    for (const [id, displayName, shortName, source, model, , , weightLb, weightClass, speed] of AUDIT) {
      expect(singlesRosterEntry(id)).toEqual({
        id, displayName, shortName, modelPath: `assets/characters/models/${model}.glb`,
        weightLb, weightClass, speed, profileSource: source === "R" ? "reference" : "authored",
      });
      expect(resolveAsset(`assets/characters/models/${model}.glb`)).toBeTruthy();
      expect(isSinglesWrestlerId(id)).toBe(true);
    }
    // Andre is the sole giant and the sole speed-1 profile; Crash resolves to 120 lb.
    expect(SINGLES_ROSTER_SUMMARY.filter(entry => entry.weightClass === 0x1000).map(entry => entry.id)).toEqual(["andre-the-giant"]);
    expect(SINGLES_ROSTER_SUMMARY.filter(entry => entry.speed === 1).map(entry => entry.id)).toEqual(["andre-the-giant"]);
    expect(singlesRosterEntry("crash")?.weightLb).toBe(120);
    expect(isSinglesWrestlerId("the-rock")).toBe(false);
    expect(isSinglesWrestlerId("legacy/aki_man_2x")).toBe(false);
    expect(singlesRosterEntry("the-rock")).toBeNull();
  });

  it("gives authored profiles precedence and maps AKI Man to the Austin donor moveset", async () => {
    const own = (id: string) => combatCatalog.wrestlers.find(row => row.profile.id === id)!.moveset;
    const austin = singlesRosterRecord("steve-austin");
    const aki = singlesRosterRecord("aki-man");
    expect(austin.profile).toEqual(normalizeAuthoredProfile(JSON.parse(await text("data/characters/steve_austin.json")),
      "data/characters/steve_austin.json"));
    expect(aki.profile).toEqual(normalizeAuthoredProfile(JSON.parse(await text("data/characters/aki_man.json")),
      "data/characters/aki_man.json"));
    // A reference row exists for Austin, but the authored document wins.
    expect(profiles.some(row => row.id === "steve-austin")).toBe(true);
    expect(austin.profile).not.toBe(profiles.find(row => row.id === "steve-austin"));
    expect(austin).toMatchObject({ profileSource: "authored", profilePath: "data/characters/steve_austin.json", movesetSource: "steve-austin" });
    expect(aki).toMatchObject({ profileSource: "authored", profilePath: "data/characters/aki_man.json", movesetSource: "steve-austin" });
    expect(austin.moveset).toBe(own("steve-austin"));
    expect(aki.moveset).toBe(own("steve-austin"));
    for (const id of IDS.filter(id => id !== "aki-man" && id !== "steve-austin")) {
      const record = singlesRosterRecord(id);
      expect(record.profile).toBe(profiles.find(row => row.id === id));
      expect(record).toMatchObject({ profileSource: "reference", movesetSource: id });
      expect(record.moveset).toBe(own(id));
    }
  });

  it("resolves face-off slots, mirrors and unknown IDs", () => {
    const p1 = resolveSinglesWrestler("edge", 0);
    const p2 = resolveSinglesWrestler("edge", 1);
    expect(p1.setup).toEqual({ position: { x: -110, y: 90, z: 0 }, yaw: 90, speed: 3, movementStyle: 0 });
    expect(p2.setup).toEqual({ position: { x: 110, y: 90, z: 0 }, yaw: -90, speed: 3, movementStyle: 0 });
    expect([p1.index, p2.index]).toEqual([0, 1]);
    // Mirrors share immutable data and differ only by slot and setup.
    expect(p2.profile).toBe(p1.profile);
    expect(p2.moveset).toBe(p1.moveset);
    expect(p2.modelPath).toBe(p1.modelPath);
    expect(p2.setup).not.toBe(p1.setup);
    expect(Object.isFrozen(p1) && Object.isFrozen(p1.setup) && Object.isFrozen(p1.setup.position)).toBe(true);
    expect(SINGLES_FACE_OFF.map(slot => slot.position.x)).toEqual([-110, 110]);
    expect(resolveSinglesWrestler("andre-the-giant").setup.speed).toBe(1);
    expect(() => resolveSinglesWrestler("the-rock")).toThrow(/Unknown singles wrestler "the-rock"/);
    expect(() => resolveSinglesWrestler("edge", 2)).toThrow(RangeError);
    expect(() => resolveSinglesWrestler("edge", 0.5)).toThrow(RangeError);
  });

  it("rejects ambiguous, missing, unbundled and mismatched mappings when building", () => {
    const sources: SinglesRosterSources = {
      resolveAsset,
      readProfile: path => path === "data/characters/aki_man.json"
        ? JSON.stringify({ id: "aki-man", rosterIndex: 1, costumeIndices: [1], profile: { fullName: "X", shortName: "X", weight: "200 lb", allParams: [] } })
        : undefined,
      profiles,
      referenceRows: combatCatalog.wrestlers.map(row => ({ id: row.profile.id, profile: { shortName: "S" } })),
      catalogRows: combatCatalog.wrestlers,
    };
    expect(() => buildSinglesRoster([{ id: "edge", model: "edge" }, { id: "edge", model: "christian" }], sources))
      .toThrow(/edge is ambiguous/);
    expect(() => buildSinglesRoster([{ id: "edge", model: "edge" }, { id: "christian", model: "edge" }], sources))
      .toThrow(/model edge is ambiguous/);
    expect(() => buildSinglesRoster([{ id: "nobody", model: "edge" }], sources)).toThrow(/profile nobody is missing/);
    expect(() => buildSinglesRoster([{ id: "edge", model: "missing_model" }], sources))
      .toThrow("assets/characters/models/missing_model.glb: required character model is not bundled");
    expect(() => buildSinglesRoster([{ id: "edge", model: "edge", movesetDonor: "nobody" }], sources))
      .toThrow(/resolved moveset nobody is missing/);
    expect(() => buildSinglesRoster([{ id: "edge", model: "edge" }], { ...sources, profiles: [...profiles, ...profiles] }))
      .toThrow(/profile edge is ambiguous/);
    expect(() => buildSinglesRoster([{ id: "steve-austin", model: "steve_austin", authoredProfile: "data/characters/steve_austin.json" }], sources))
      .toThrow("data/characters/steve_austin.json: required profile is missing");
    expect(() => buildSinglesRoster([{ id: "edge", model: "edge", authoredProfile: "data/characters/aki_man.json" }], {
      ...sources, readProfile: () => "{",
    })).toThrow(/invalid JSON/);
    expect(() => buildSinglesRoster([], sources)).toThrow(/empty/);
  });
});

describe("singles roster resources and CPU certificates", () => {
  let models: CombatModelResources;
  let resources: MatchResources;
  const read = vi.fn(bytes);

  beforeAll(async () => {
    models = new CombatModelResources(path => read(path));
    resources = await loadMatchResources({
      movesets: IDS.map(id => singlesRosterRecord(id).moveset),
      modelPaths: IDS.map(id => singlesRosterRecord(id).modelPath),
      bytes: read, models,
    });
  }, 180_000);

  it("prepares normalized 0.01 hit radii for every model through the shared model resources", () => {
    expect(resources.radii.size).toBe(23);
    for (const [id, , , , , pelvis, head] of AUDIT) {
      const vector = resources.radii.get(singlesRosterRecord(id).modelPath)!;
      expect(vector).toHaveLength(19);
      expect(Object.isFrozen(vector)).toBe(true);
      expect(models.peek(singlesRosterRecord(id).modelPath)).toBe(vector);
      expect([vector[0].toFixed(2), vector[4].toFixed(2)], id).toEqual([pelvis.toFixed(2), head.toFixed(2)]);
    }
    // Chyna and Cactus Jack bound the pelvis range; Andre is the giant.
    expect(resources.radii.get("assets/characters/models/chyna.glb")![0]).toBeCloseTo(32.50, 2);
    expect(resources.radii.get("assets/characters/models/cactus_jack.glb")![0]).toBeCloseTo(66.30, 2);
    expect(resources.radii.get("assets/characters/models/andre_the_giant.glb")![0]).toBeCloseTo(50.70, 2);
    // The shared cache read each GLB once; the scene can reuse those bytes.
    expect(models.counts.reads).toBe(23);
  });

  it("decodes the exact startup union with per-wrestler counts, clip identity and timing", () => {
    const union = new Set<number>();
    for (const [id, , , , , , , , , , startup] of AUDIT) {
      const files = strikeClipFiles([singlesRosterRecord(id).moveset], combatCatalog);
      expect(files.length, id).toBe(startup);
      for (const file of files) {
        expect(clipGap(file), `${id} ${file}`).toBeNull();
        const definition = clipDefinition(file);
        expect(definition.length, `${id} ${file}`).toBeGreaterThan(0);
        expect(definition.path.startsWith("assets/animations/")).toBe(true);
        expect(resolveAsset(definition.path), definition.path).toBeTruthy();
        union.add(file);
      }
    }
    expect(union.size).toBe(DISTINCT_STARTUP_FILES);
    expect(resources.clips.get(11887)).toMatchObject({ id: "roll-away-dodge-11887", length: 28 });
    expect(resources.startupClipFiles).toEqual([...union].sort((a, b) => a - b));
    for (const file of union) expect(resources.clips.get(file).file).toBe(file);
    expect(() => resources.clips.get(1)).toThrow(/not loaded for this match/);
  });

  it("decodes local pose channels for every wrestler's slot-235 winner taunt", () => {
    for (const [id, , , , , , , , , , , slot235] of AUDIT) {
      const move = availableAttack(singlesRosterRecord(id).moveset, WINNER_TAUNT_SLOT, combatCatalog);
      expect(move?.master.actorFile, id).toBe(slot235);
      const clip = resources.clips.get(slot235);
      expect(clip.length).toBeGreaterThan(0);
      expect(clip.frames.length).toBeGreaterThan(0);
      expect(clip.localChannels?.length, id).toBeGreaterThan(0);
    }
  });

  it("preloads every Singles kick-catch follow-up, hold, and Special Back Grapple link", () => {
    let backGrappleOwners = 0;
    for (const id of IDS) {
      const { moveset } = singlesRosterRecord(id);
      const startup = new Set(strikeClipFiles([moveset], combatCatalog));
      const checkPair = (slot: number, placementStatus: string) => {
        const move = availableAttack(moveset, slot, combatCatalog)!;
        const { actorFile, receiverFile } = move.master;
        expect(startup.has(actorFile) && startup.has(receiverFile), `${id} slot ${slot}`).toBe(true);
        expect(clipDefinition(receiverFile).placement?.status, `${id} slot ${slot}`).toBe(placementStatus);
        return move;
      };
      expect(startup.has(11888) && startup.has(11889), id).toBe(true);
      for (const slot of [182, 183, 184, 185]) {
        const move = checkPair(slot, "hypothesis");
        if (move.record.flags & 0x600 || move.record.endsInPin) {
          checkPair(moveset.slots.get(slot)!.continuationSlot!, "hypothesis");
        }
        if (move.record.id === 856) {
          backGrappleOwners++;
          expect(move.record.linkSlot).toBe(81);
          const linked = checkPair(81, "hypothesis");
          if (!linked.record.worksOnGiant) checkPair(161, "likely");
        }
      }
    }
    expect(backGrappleOwners).toBe(20);
  });

  // VPG design: WHIP-PERCH-POLISH-SPEC WP-D1, WP-D4, WP-D8 and WP-D9. The packet's 20 rows supersede 15 of the 28
  // CT rows (11 likely, 4 hypothesis) and add the five continuation receivers; the other 13 CT rows are unchanged.
  it("certifies the staged CT-D9 candidates, the 28 CT and 20 WP catalog placements including withheld moves", () => {
    const rows = counterEvidence.proposed_data["data/animations/animations.json"].set_placement;
    const polished = whipPerchEvidence.proposed_data["data/animations/animations.json"].set_placement;
    expect(rows).toHaveLength(28);
    expect(polished).toHaveLength(20);
    const superseding = new Map(polished.map(row => [row.file, row]));
    expect(rows.filter(row => superseding.has(row.file))).toHaveLength(15);
    for (const row of [...rows.filter(row => !superseding.has(row.file)), ...polished]) {
      const definition = clipDefinition(row.file), master = combatCatalog.masters.get(row.master)!;
      const [x, y, z] = row.placement.translation_m.map(metres => metres * 100);
      expect(master).toMatchObject({ actorFile: row.actor_file, receiverFile: row.file, record: row.record });
      expect(definition, String(row.file)).toMatchObject({ id: row.catalog_id, path: row.path,
        placement: { status: superseding.has(row.file) ? row.placement.status : "hypothesis",
          translation: { x: expect.closeTo(x), y: expect.closeTo(y), z: expect.closeTo(z) }, yaw: row.placement.yaw_degrees } });
    }
    expect(polished.filter(row => row.placement.status === "likely").map(row => row.master).sort((a, b) => a - b))
      .toEqual([3132, 3133, 3152, 3202, 3222, 3302, 3342, 3352, 3362, 3363, 3432, 3482, 3483, 4250]);
    // WP-D4: the Choke Lift's shared hold receiver keeps its ground-grapple row; the whip edge carries an override.
    expect(clipDefinition(13808).placement).toEqual({ translation: { x: 0, y: 0, z: 18 }, yaw: 178.5, status: "likely" });
    expect(clipDefinition(15723).placement?.status).toBe("hypothesis");
    for (const id of IDS) {
      const moveset = singlesRosterRecord(id).moveset;
      const startup = strikeClipFiles([moveset], combatCatalog);
      const sources = counterEvidence.measured.engine.preload.per_wrestler[id as keyof typeof counterEvidence.measured.engine.preload.per_wrestler];
      expect(startup, id).toEqual(expect.arrayContaining([...sources.whip_files, ...sources.link_files, ...sources.turnbuckle_files]));
      const oddSlots = whipCatchSlots.map(slot => slot + 1);
      const addedFiles = new Set<number>();
      for (const slot of [...whipCatchSlots, ...oddSlots, ...perchGrabSlots]) {
        const move = availableAttack(moveset, slot, combatCatalog)!;
        addedFiles.add(move.master.actorFile);
        if (oddSlots.includes(slot) || slot >= 141) addedFiles.add(move.master.receiverFile);
        const continuation = moveset.slots.get(slot)?.continuationSlot;
        if (continuation) {
          const followUp = availableAttack(moveset, continuation, combatCatalog)!;
          addedFiles.add(followUp.master.actorFile);
          addedFiles.add(followUp.master.receiverFile);
        }
      }
      for (const file of addedFiles) {
        expect(startup, `${id} file ${file}`).toContain(file);
        expect(combatCatalog.timings.get(file)?.length).toBe(resources.clips.get(file).length);
      }
      // Direct links (574/835 → 70, 856 → 81) start synchronously, so their giant fallback is staged too.
      const seventy = availableAttack(moveset, 70, combatCatalog);
      expect(startup.includes(17158), id).toBe(Boolean(seventy && !seventy.record.worksOnGiant));
    }
  });

  it("certifies all 529 directed actor/opponent pairs over each pair's startup union", () => {
    const fileSets = new Map(IDS.map(id => [id, strikeClipFiles([singlesRosterRecord(id).moveset], combatCatalog)]));
    const base = (index: number, z: number, yaw: number): MemberFacts => Object.freeze({
      index, available: true, attackable: true, position: { x: 0, y: 90, z }, pelvis: { x: 0, y: 110, z },
      head: { x: 0, y: 170, z }, feet: { x: 0, y: 90, z }, yaw, surface: "ring" as const,
      baseSide: 0, touchedWalls: [], leaf: 1,
      posture: { lying: false, faceDown: false, sitting: false }, cornerPose: false,
      health: 255, maxHealth: 255, bleeding: false, ko: false, spirit: 50, spiritMode: "normal" as const,
      visible: { actionId: 1, phase: "stance" as const, approaching: false, running: null, key: "1:stance" },
    });
    // Facing, standing ring wrestlers 80 game units apart.
    const standing: PerceptionFacts = Object.freeze({
      tick: 1, selfIndex: 0, focusIndex: 1, self: base(0, 0, 0), focus: base(1, 80, 180),
      engagement: null, director: null, affordances: { contacts: [], corner: null, apron: null, committed: false },
    });
    const picking = (strong: boolean): PerceptionFacts => Object.freeze({
      ...standing,
      self: Object.freeze({ ...standing.self, leaf: 81 }),
      focus: Object.freeze({ ...standing.focus!, leaf: 82 }),
      engagement: Object.freeze({
        id: 1, kind: "lockup", actorIndex: 0, receiverIndex: 1, phase: "picking" as const,
        variant: { front: true, back: false, corner: false, apron: false, strong },
        specialAtGrab: false, holdKind: null, noCrawl: null,
      }),
    });
    const frontMovePicks = (actions: readonly CpuAction[]) =>
      actions.filter(action => action.cls === "pick" && action.id !== "pick:front:whip");

    let certified = 0;
    let groundOpeners = 0;
    let runningFront = 0, runningBack = 0;
    const digest = createHash("sha256");
    let largestStartup = 0;
    const essaVsAndre: { weak?: readonly CpuAction[]; strong?: readonly CpuAction[] } = {};
    for (const [actorId, , , , , , , , , , , , [strikes, weakRange, strongRange, ground]] of AUDIT) {
      const actor = singlesRosterRecord(actorId);
      const weakCounts: number[] = [];
      const strongCounts: number[] = [];
      for (const opponentId of IDS) {
        const opponent = singlesRosterRecord(opponentId);
        const loaded = new Set([...fileSets.get(actorId)!, ...fileSets.get(opponentId)!]);
        largestStartup = Math.max(largestStartup, loaded.size);
        const clips: ClipLibrary = {
          get(file) {
            if (!loaded.has(file)) throw new Error(`Animation file ${file} is not in this pair's startup union`);
            return resources.clips.get(file);
          },
        };
        let certificate!: CapabilityCertificate;
        expect(() => {
          certificate = buildHostCapabilityCertificate(actor, [opponent], {
            clips, directed: true, pinSupported: true, pinHoldReleaseSupported: true, submissionCrawlSupported: true,
            runningGrappleSupported: true,
          });
        }, `${actorId} vs ${opponentId}`).not.toThrow();
        const label = `${actorId} vs ${opponentId}`;
        const { front, back } = certificate.runningGrapple;
        if (actorId === "al-snow" || actorId === "essa-rios") expect(front, label).toBeNull();
        else expect(front, label).toMatchObject({ slot: 104, master: actor.moveset.slots.get(104)?.master });
        expect(back, label).toMatchObject({ slot: 105, master: actor.moveset.slots.get(105)?.master });
        runningFront += Number(front !== null);
        runningBack += Number(back !== null);
        digest.update(`${actorId}>${opponentId}:${JSON.stringify(certificate)}\n`);
        const neutral = legalActions(standing, certificate);
        expect(neutral.filter(action => action.cls === "strike").length, label).toBe(strikes);
        expect(neutral.filter(action => action.cls === "grapple").map(action => action.id), label)
          .toEqual(["grab:front:weak", "grab:front:strong"]);
        expect(neutral.filter(action => action.cls === "guard" || action.cls === "grappleBlock").map(action => action.cls), label)
          .toEqual(["guard", "grappleBlock"]);
        expect(certificate.groundOpeners.length, label).toBe(ground);
        groundOpeners += certificate.groundOpeners.length;
        // CPU-BATCH34-OPTIN-SPEC CPU-D1..CPU-D7: Batch 3/4 opt-in capabilities certified across all 529 directed pairs.
        expect(certificate.groundStrike, label).toBe(true);
        expect(certificate.defense.groundRoll, label).toBe(true);
        expect(certificate.pickUp, label).toBe(true);
        expect(certificate.runHurdle, label).toBe(true);
        expect(certificate.stepOver, label).toBe(false);
        expect(certificate.matRoll, label).toBe(false);
        const weak = legalActions(picking(false), certificate);
        const strong = legalActions(picking(true), certificate);
        expect(frontMovePicks(strong).length, label).toBeGreaterThan(0);
        weakCounts.push(frontMovePicks(weak).length);
        strongCounts.push(frontMovePicks(strong).length);
        if (actorId === "essa-rios" && opponentId === "andre-the-giant") Object.assign(essaVsAndre, { weak, strong });
        certified++;
      }
      expect([Math.min(...weakCounts), Math.max(...weakCounts)], actorId).toEqual(weakRange);
      expect([Math.min(...strongCounts), Math.max(...strongCounts)], actorId).toEqual(strongRange);
    }
    expect(certified).toBe(23 * 23);
    expect([runningFront, runningBack]).toEqual([483, 529]);
    console.info(`RGP-D12 529 Singles certificates SHA-256 ${digest.digest("hex")}`);
    // VPG design: GROUND-MOVES-REMAINING-SPEC GM-D10: 4,140 -> 4,186 ground openers (Benoit +2 over 23 opponents).
    expect(groundOpeners).toBe(4186);
    expect(largestStartup).toBe(609);

    // GP-D1/GP-D2 fill the giant fallback for picks that could only release before.
    expect(frontMovePicks(essaVsAndre.weak!)).toHaveLength(8);
    expect(essaVsAndre.weak!.some(action => action.id === "release:front")).toBe(true);
    expect(frontMovePicks(essaVsAndre.strong!)).toHaveLength(7);
  }, 240_000);
});

describe("shared match resources", () => {
  const moveset = () => singlesRosterRecord("steve-austin").moveset;
  const model = "assets/characters/models/steve_austin.glb";

  it("drops a failed clip read so the next load retries it", async () => {
    const startup = strikeClipFiles([moveset()], combatCatalog);
    const failing = clipDefinition(startup[0]).path;
    let failures = 1;
    const read = vi.fn(async (path: string) => {
      if (path === failing && failures-- > 0) throw new Error("connection reset");
      return bytes(path);
    });
    await expect(loadMatchResources({ movesets: [moveset()], modelPaths: [model], bytes: read }))
      .rejects.toThrow(`Animation file ${startup[0]} (${failing}): connection reset`);
    const loaded = await loadMatchResources({ movesets: [moveset()], modelPaths: [model, model], bytes: read });
    expect(loaded.radii.size).toBe(1);
    expect(loaded.clips.get(startup[0]).file).toBe(startup[0]);

    // On-demand loads share the same retry rule.
    const extra = [...combatCatalog.animationFiles.keys()].find(file => !startup.includes(file) && clipGap(file) === null)!;
    const extraPath = clipDefinition(extra).path;
    let extraFailures = 1;
    read.mockImplementation(async (path: string) => {
      if (path === extraPath && extraFailures-- > 0) throw new Error("HTTP 503");
      return bytes(path);
    });
    await expect(loaded.clips.load([extra])).rejects.toThrow(`Animation file ${extra} (${extraPath}): HTTP 503`);
    await loaded.clips.load([extra]);
    expect(loaded.clips.get(extra).file).toBe(extra);
  }, 60_000);

  // HANDLING-STATES-SPEC HS-D4: Production Singles stages every carry pair on demand, outside the startup union.
  it("loads Big Boss Man's carry lift, loop and finish on demand", async () => {
    const boss = singlesRosterRecord("big-boss-man");
    const loaded = await loadMatchResources({ movesets: [boss.moveset], modelPaths: [model], bytes });
    const lift = availableAttack(boss.moveset, 35, combatCatalog)!;
    const loop = availableAttack(boss.moveset, boss.moveset.slots.get(35)!.continuationSlot!, combatCatalog)!;
    const files = [lift.master.actorFile, lift.master.receiverFile, loop.master.actorFile, loop.master.receiverFile, 13479, 13480];
    expect(files).toEqual([13475, 13476, 13477, 13478, 13479, 13480]);
    for (const file of files) {
      expect(clipGap(file)).toBeNull();
      expect(resolveAsset(clipDefinition(file).path), String(file)).toBeTruthy();
      expect(() => loaded.clips.get(file)).toThrow(/not loaded for this match/);
    }
    await loaded.clips.load(files);
    for (const file of files) expect(loaded.clips.get(file).frames).toHaveLength(clipDefinition(file).playedHalfFrames + 1);
  }, 60_000);

  it("rejects with the abort reason and ignores late bytes", async () => {
    const controller = new AbortController();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const read = vi.fn(async (path: string) => {
      await gate;
      return bytes(path);
    });
    const loading = loadMatchResources({ movesets: [moveset()], modelPaths: [model], bytes: read, signal: controller.signal });
    await vi.waitFor(() => expect(read).toHaveBeenCalled());
    const reason = new DOMException("Cancelled", "AbortError");
    controller.abort(reason);
    await expect(loading).rejects.toBe(reason);
    release();
    await expect(loadMatchResources({ movesets: [moveset()], modelPaths: [model], bytes: read, signal: controller.signal }))
      .rejects.toBe(reason);
  });

  it("fetches through the given resolver and names missing assets", async () => {
    await expect(loadMatchResources({ movesets: [moveset()], modelPaths: [model], resolveAsset: () => null }))
      .rejects.toThrow(/required asset is missing/);
    await expect(loadMatchResources({ movesets: [], modelPaths: [model] })).rejects.toThrow(/at least one moveset/);
    await expect(loadMatchResources({ movesets: [moveset()], modelPaths: [""] })).rejects.toThrow(/model path/);
  });
});
