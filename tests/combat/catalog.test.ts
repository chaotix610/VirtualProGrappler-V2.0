/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/catalog.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFile } from "node:fs/promises";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import animationCatalog from "../../data/animations/animations.json";
import animationSchema from "../../data/schemas/animations.schema.json";
import continuationSeamsPacket from "../../docs/animations/continuation-seams-packet/analysis.json";
import groundGrapplePacket from "../../docs/animations/ground-grapples-packet/analysis.json";
import groundMovesRemainingPacket from "../../docs/animations/ground-moves-remaining-packet/analysis.json";
import runningGrapplePacket from "../../docs/animations/running-grapple-packet/analysis.json";
import runningGrapplePromotionPacket from "../../docs/animations/running-grapple-promotion-packet/analysis.json";
import { combatCatalog } from "../../src/data/combat/catalog";
import { animationFileIds, clipDefinition, clipGap, clipLoader, moveFileMappingCount } from "../../src/data/combat/animations";
import { groundGrappleClips } from "../../src/data/combat/groundGrappleClips";
import { resolveMatchDevFixture } from "../../src/data/combat/matchDevFixture";
import { singlesRosterEntries, singlesRosterRecord } from "../../src/data/combat/singlesRoster";
import { strikeClipFiles } from "../../src/data/combat/strikeClips";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { runningGrappleFiles, runningGrappleSelection } from "../../src/game/combat/runningGrapples";

describe("RUNNING-GRAPPLE-SPEC catalog rows", () => {
  it("applies all 40 paired placements verbatim with validated identities and no raw fields", () => {
    const validate = new Ajv2020({ allErrors: true, strict: false })
      .compile({ ...animationSchema.$defs.placement, $defs: animationSchema.$defs });
    const entries = new Map(animationCatalog.animations.map(clip => [clip.id, clip]));
    const promotedRows = runningGrapplePromotionPacket.proposed_data.placements;
    const promotions = new Map(promotedRows.map(row => [row.file, row.placement]));
    expect(promotions.size).toBe(6);
    const rows = runningGrapplePacket.proposed_data.placements.map(row => ({
      ...row, placement: promotions.get(row.file) ?? row.placement,
    }));
    expect(rows).toHaveLength(40);
    expect(rows.filter(row => row.placement.status === "likely")).toHaveLength(12);
    expect(rows.filter(row => row.placement.status === "hypothesis")).toHaveLength(28);
    for (const row of rows) {
      const id = animationFileIds.get(row.file)!;
      const clip = entries.get(id)!;
      expect(clip).toMatchObject({ path: row.path, role: "target", moves: expect.arrayContaining([
        expect.objectContaining({ record: row.record, role: "target" }),
      ]) });
      expect(combatCatalog.masters.get(row.master)).toMatchObject({
        record: row.record, actorFile: row.actor_file, receiverFile: row.file, familyBase: row.family,
      });
      expect(clip.pair && "actor_path" in clip.pair && clip.pair.actor_path).toBe(clipDefinition(row.actor_file).path.replace("assets/animations/", ""));
      expect(clip.placement, id).toEqual(row.placement);
      expect(clip.placement, id).not.toHaveProperty("raw");
      expect(validate(clip.placement), `${id}: ${JSON.stringify(validate.errors)}`).toBe(true);
    }
  });

  it("resolves all 46 playable starters and their -1A pairs with zero startup preload", () => {
    const movesets = singlesRosterEntries().map(({ id }) => singlesRosterRecord(id).moveset);
    const startup = strikeClipFiles(movesets, combatCatalog);
    expect(startup).toHaveLength(914);
    expect(resolveMatchDevFixture().startupClipFiles).toHaveLength(537);
    let playable = 0, reviewed = 0;
    for (const moveset of movesets) {
      for (const slot of [104, 105] as const) {
        const selection = runningGrappleSelection(moveset, slot, combatCatalog)!;
        expect(selection.move.master.id).toBe(selection.start.master.id + 2);
        expect(selection.start.record).toMatchObject({ baseDamage: 15, ownSpiritGain: 3, theirSpiritChange: -2 });
        expect(selection.move.record).toMatchObject({ baseDamage: 0, reversible: false, worksOnGiant: true });
        for (const file of runningGrappleFiles(selection)) {
          expect(clipDefinition(file)).toMatchObject({ timingSource: "move-csv", path: expect.stringContaining("/running-grapple/") });
          expect(startup).not.toContain(file);
        }
        if (clipDefinition(selection.move.master.receiverFile).placement?.status === "likely") reviewed++;
        playable++;
      }
    }
    expect({ playable, reviewed }).toEqual({ playable: 46, reviewed: 44 });
    expect(clipGap(11904)).toBe("identity");
    expect(combatCatalog.timings.has(11904)).toBe(false);
  });
});

describe("normalized combat data", () => {
  it("uses the 80 ground receiver placements from the evidence packet", () => {
    const entries = new Map(animationCatalog.animations.map(clip => [clip.id, clip]));
    expect(groundGrapplePacket.proposed_data).toHaveLength(80);
    // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D5/CS-D8 replace 33 of these rows.
    // VPG design: GROUND-MOVES-REMAINING-SPEC GM-D2 replaces three more (15740, 15902, 16501).
    const superseded = new Map<string, object>([
      ...continuationSeamsPacket.proposed_data.catalog_placements.map(row => [row.id, row.placement] as const),
      ...groundMovesRemainingPacket.proposed_data.catalog_placements.map(row => [row.id, row.placement] as const),
    ]);
    for (const proposal of groundGrapplePacket.proposed_data) {
      const clip = entries.get(proposal.catalog_id)!;
      expect(clip.path).toBe(proposal.path);
      expect(animationFileIds.get(proposal.file)).toBe(clip.id);
      const placement = clip.placement!;
      expect(placement).toEqual(superseded.get(proposal.catalog_id) ?? proposal.placement);
      expect(["likely", "hypothesis"]).toContain(placement.status);
      expect(placement.translation_m[1]).toBe(0);
      expect(placement.yaw_degrees).not.toBe(-180);
      const halfYaw = placement.yaw_degrees * Math.PI / 360;
      [0, Math.sin(halfYaw), 0, Math.cos(halfYaw)].forEach((value, index) => {
        expect(Math.abs(placement.rotation_xyzw[index] - value)).toBeLessThanOrEqual(1e-6);
      });
    }
    expect(entries.get(animationFileIds.get(16136)!)?.placement).toMatchObject({
      translation_m: [0, 0, 1.1], yaw_degrees: 180, status: "likely",
    });
  });

  it("preflights reviewed ground pairs and keeps CPU strict on reviewed continuations (CPU-D4)", () => {
    const austin = combatCatalog.wrestlers.find(w => w.profile.id === "steve-austin")!.moveset;
    const chyna = combatCatalog.wrestlers.find(w => w.profile.id === "chyna")!.moveset;
    const bradshaw = combatCatalog.wrestlers.find(w => w.profile.id === "bradshaw")!.moveset;
    const benoit = combatCatalog.wrestlers.find(w => w.profile.id === "chris-benoit")!.moveset;
    const headPound = availableAttack(austin, 236, combatCatalog)!;
    const bostonCrab = availableAttack(chyna, 242, combatCatalog)!;
    const eyeGouge = availableAttack(bradshaw, 236, combatCatalog)!;
    const armbar01 = availableAttack(benoit, 155, combatCatalog)!;
    expect(groundGrappleClips(austin, headPound, combatCatalog)).toEqual([15909, 15910, 15911, 15912]);
    expect(groundGrappleClips(austin, headPound, combatCatalog, { cpu: true })).toEqual([15909, 15910, 15911, 15912]);
    expect(groundGrappleClips(chyna, bostonCrab, combatCatalog)).toEqual([16450, 16451, 16452, 16453]);
    expect(groundGrappleClips(chyna, bostonCrab, combatCatalog, { cpu: true })).toEqual([16450, 16451, 16452, 16453]);
    // Unreviewed continuations stay opener-only for humans and rejected for CPU.
    expect(groundGrappleClips(bradshaw, eyeGouge, combatCatalog)).toEqual([15899, 15900]);
    expect(groundGrappleClips(bradshaw, eyeGouge, combatCatalog, { cpu: true })).toBeNull();
    // VPG design: GROUND-MOVES-REMAINING-SPEC GM-D2. Armbar 01 part 2 is reviewed, so both paths load the hold.
    expect(groundGrappleClips(benoit, armbar01, combatCatalog)).toEqual([15737, 15738, 15739, 15740]);
    expect(groundGrappleClips(benoit, armbar01, combatCatalog, { cpu: true })).toEqual([15737, 15738, 15739, 15740]);
    const mismatched = { ...headPound, master: { ...headPound.master, actorFile: 15975 } };
    expect(groundGrappleClips(austin, mismatched, combatCatalog)).toBeNull();
  });

  it("loads all records, masters and timings with numeric keys", () => {
    expect(combatCatalog.records.size).toBe(2136); expect(combatCatalog.masters.size).toBe(2875); expect(combatCatalog.timings.size).toBe(3145);
    for (const master of combatCatalog.masters.values()) expect(combatCatalog.records.has(master.record)).toBe(true);
    expect(combatCatalog.records.get(18)).toMatchObject({name:"Headlock and Punch",actorFile:13201,receiverFile:13202,baseDamage:8});
  });

  it("exposes named giant/reversal flags and all 2136 reversal variant rows without inventing capability bit positions",()=>{
    expect(combatCatalog.reversalVariants.size).toBe(2136);
    expect(combatCatalog.records.get(1)).toMatchObject({name:"Arm Drag",worksOnGiant:false,reversible:false});
    expect(combatCatalog.records.get(18)).toMatchObject({worksOnGiant:true,reversible:false});
    expect(combatCatalog.records.get(32)).toMatchObject({name:"Bearhug",reversible:true});
    expect(combatCatalog.reversalVariants.get(54)).toEqual({record:54,reversible:true,styles:[1,0,0,2,3,0]});
    expect(combatCatalog.reversalVariants.get(87)).toEqual({record:87,reversible:true,styles:[1,0,1,0,0,0]});
  });

  it("joins 3113 move files by record and role alongside the 592 explicit identities", () => {
    expect(moveFileMappingCount).toBe(3113); expect(animationFileIds.size).toBe(3113+592);
    expect(animationFileIds.get(11887)).toBe("roll-away-dodge-11887");
    expect(clipDefinition(11887)).toMatchObject({
      id: "roll-away-dodge-11887", length: 28, endCode: 2, endTurn: -149.765625,
      playedHalfFrames: 28, timingSource: "engine-csv",
    });
    // HANDLING-STATES-SPEC HS-D9: the six carry arrival finishes are explicit identities.
    expect([13469,13470,13479,13480,13489,13490].map(file=>clipDefinition(file).id)).toEqual([
      "running-knee-strike-part-3","running-knee-strike-part-3-target",
      "rope-drop-clothesline-part-3","rope-drop-clothesline-part-3-target",
      "somersault-kick-front-strong-part-3","somersault-kick-front-strong-part-3-target",
    ]);
    expect(clipDefinition(13201)).toMatchObject({id:"headlock-and-punch",path:"assets/animations/moves/grappling/front-grapple/headlock-and-punch.glb"});
    expect(clipDefinition(13202).id).toBe("headlock-and-punch-target");
    const target=clipDefinition(13202);
    expect(target.placement).not.toBeNull(); expect(target.placement!.translation.z).toBe(63);
    for (const file of animationFileIds.keys()) expect(clipDefinition(file).length).toBeGreaterThan(0);
  });

  it("resolves kick-catch timing and both reviewed placement families", () => {
    for (const file of [11888, 11889]) {
      expect(clipGap(file)).toBeNull();
      expect(clipDefinition(file)).toMatchObject({
        length: 14, playedHalfFrames: 14, endCode: 0, endTurn: 0, locationCode: null, timingSource: "kick-catch-fallback",
      });
    }
    expect(clipDefinition(11888).placement).toBeNull();
    const entries = new Map(animationCatalog.animations.map(clip => [clip.id, clip]));
    const receiverFiles = [11889, 15405, 15407, 15409, 15411, 15415, 15417, 15419, 15421,
      15425, 15427, 15429, 15431, 15433, 15435, 15437, 15439, 15441, 15453, 15455];
    for (const file of receiverFiles) {
      const definition = clipDefinition(file);
      const inverse = file === 15455;
      expect(entries.get(definition.id)!.placement, String(file)).toEqual({
        translation_m: inverse ? [-0.24, 0, 1.05] : [-0.03, 0, 1.08],
        yaw_degrees: inverse ? 169 : 191,
        rotation_xyzw: [0, 0.995396, 0, inverse ? 0.095846 : -0.095846],
        status: "hypothesis",
      });
      expect(definition.placement, String(file)).toEqual({
        translation: inverse ? { x: -24, y: 0, z: 105 } : { x: -3, y: 0, z: 108 },
        yaw: inverse ? 169 : 191, status: "hypothesis",
      });
    }
    for (const [file, x] of [[15423, 1], [15451, -3]]) {
      expect(clipDefinition(file).placement).toEqual({
        translation: { x, y: 0, z: expect.closeTo(112, 8) }, yaw: -174, status: "hypothesis",
      });
    }
  });

  it("resolves giant fallback placements", () => {
    for (const [file, x, z, yaw] of [[17159, -2, 75, 177], [17161, 2, 75, -177], [17163, 0, 39, 0], [17165, 1, -40, 0]]) {
      expect(clipDefinition(file).placement).toEqual({ translation: { x, y: 0, z }, yaw, status: "likely" });
    }
  });

  it("uses all 48 approved GP-D1 through GP-D7 catalog placements", () => {
    const entries = new Map(animationCatalog.animations.map(clip => [clip.id, clip]));
    const placements = [
      [17159, [-0.02, 0, 0.75], 177, [0, 0.999657, 0, 0.026177], "likely"],
      [17161, [0.02, 0, 0.75], -177, [0, -0.999657, 0, 0.026177], "likely"],
      [17163, [0, 0, 0.39], 0, [0, 0, 0, 1], "likely"],
      [17165, [0.01, 0, -0.4], 0, [0, 0, 0, 1], "likely"],
      [15423, [0.01, 0, 1.12], -174, [0, -0.99863, 0, 0.052336], "hypothesis"],
      [15451, [-0.03, 0, 1.12], -174, [0, -0.99863, 0, 0.052336], "hypothesis"],
      [13166, [0.24, 0, 0.57], -179.5, [0, -0.99999, 0, 0.004363], "likely"],
      [13442, [0.03, 0, 0.73], -177.5, [0, -0.999762, 0, 0.021815], "likely"],
      [14766, [-0.05, 0, -0.79], -2, [0, -0.017452, 0, 0.999848], "hypothesis"],
      [14772, [-0.02, 0, -0.77], 3.5, [0, 0.030539, 0, 0.999534], "hypothesis"],
      [15058, [0, 0, 1.02], 180, [0, 1, 0, 0], "hypothesis"],
      [15063, [0, 0, 0.76], 180, [0, 1, 0, 0], "hypothesis"],
      [15090, [0, 0, 1], 180, [0, 1, 0, 0], "hypothesis"],
      [15119, [0, 0, 0.88], 180, [0, 1, 0, 0], "hypothesis"],
      [15220, [0, 0, 0.95], 180, [0, 1, 0, 0], "hypothesis"], // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D2 (was 1.42).
      [15239, [0, 0, 0.94], 180, [0, 1, 0, 0], "hypothesis"],
      [15261, [0, 0, 0.86], 180, [0, 1, 0, 0], "hypothesis"],
      [15289, [0, 0, 1.06], 180, [0, 1, 0, 0], "hypothesis"],
      [15345, [0, 0, 1.1], 180, [0, 1, 0, 0], "hypothesis"],
      [15357, [0, 0, 1.1], 180, [0, 1, 0, 0], "hypothesis"],
      [15363, [0.28, 0, 1.07], -165, [0, -0.991445, 0, 0.130526], "hypothesis"],
      [15365, [-0.03, 0, 0.85], 179.5, [0, 0.99999, 0, 0.004363], "hypothesis"],
      [15367, [-0.03, 0, 0.85], 179.5, [0, 0.99999, 0, 0.004363], "hypothesis"],
      [15375, [0, 0, 0.7], 180, [0, 1, 0, 0], "hypothesis"],
      [15377, [-0.24, 0, -0.6], -179.5, [0, -0.99999, 0, 0.004363], "hypothesis"],
      [15471, [0, 0, 0.7], 180, [0, 1, 0, 0], "hypothesis"],
      [15491, [0, 0, 0.7], 180, [0, 1, 0, 0], "hypothesis"],
      [15513, [0, 0, 0.7], 180, [0, 1, 0, 0], "hypothesis"],
      [15523, [0, 0, 0.7], 180, [0, 1, 0, 0], "hypothesis"],
      [15539, [0, 0, 0.7], 180, [0, 1, 0, 0], "hypothesis"],
      [15565, [0, 0, 0.7], 180, [0, 1, 0, 0], "hypothesis"],
      [15575, [0, 0, 0.7], 180, [0, 1, 0, 0], "hypothesis"],
      [15637, [0, 0, 0.7], 180, [0, 1, 0, 0], "hypothesis"],
      [15689, [0, 0, 0.7], 180, [0, 1, 0, 0], "hypothesis"],
      [16836, [0.04, 0, 0.85], -173, [0, -0.998135, 0, 0.061049], "likely"],
      [16844, [0.03, 0, 0.75], 176.5, [0, 0.999534, 0, 0.030539], "likely"],
      [16856, [-0.02, 0, 0.7], -171.5, [0, -0.99725, 0, 0.074108], "likely"],
      [14387, [0, 0, 0.39], 0, [0, 0, 0, 1], "hypothesis"],
      [14397, [0, 0, 0.39], 0, [0, 0, 0, 1], "hypothesis"],
      [14407, [0, 0, 0.39], 0, [0, 0, 0, 1], "hypothesis"],
      [14417, [0, 0, 0.39], 0, [0, 0, 0, 1], "hypothesis"],
      [14509, [0, 0, 0.39], 0, [0, 0, 0, 1], "hypothesis"],
      [14579, [0, 0, 0.39], 0, [0, 0, 0, 1], "hypothesis"],
      [14621, [0, 0, 0.39], 0, [0, 0, 0, 1], "hypothesis"],
      [14661, [0, 0, 0.39], 0, [0, 0, 0, 1], "hypothesis"],
      [14742, [0, 0, 0.39], 0, [0, 0, 0, 1], "hypothesis"],
      [13332, [0, 0, 0.63], 180, [0, 1, 0, 0], "likely"],
      [13344, [0, 0, 0.63], 180, [0, 1, 0, 0], "likely"],
    ] as const;
    expect(placements).toHaveLength(48);
    for (const [file, translation_m, yaw_degrees, rotation_xyzw, status] of placements) {
      const placement = entries.get(animationFileIds.get(file)!)?.placement;
      expect(placement, String(file)).toEqual({ translation_m, yaw_degrees, rotation_xyzw, status });
      expect(placement).not.toHaveProperty("raw");
    }
  });

  it("preserves effective timing windows, raw bytes and one-update endpoint holds", () => {
    const timing=combatCatalog.timings.get(13225)!;
    expect(timing).toMatchObject({length:36,windowBegin:1,windowEnd:1,reversalFrame:1,endTurn:180});
    expect(timing.rawBytes).toHaveLength(20);
    expect(clipDefinition(11752)).toMatchObject({length:25,playedHalfFrames:24,events:null});
    expect(combatCatalog.records.get(1534)).toMatchObject({baseDamage:5,jointDamage:[0,0,0,3,3]});
    expect(combatCatalog.records.get(1535)).toMatchObject({baseDamage:2,jointDamage:[0,0,0,2,2]});
  });

  it("reports every unmapped master file and the missing 17524 timing without guessing aliases", () => {
    expect(combatCatalog.issues.map(issue=>issue.file)).toEqual([14793,14903,15014,15019,15076,15096,15099,15102,15114,15127,15247,15257,15286,15292,15295,15311,15334,15338,17524]);
    expect(combatCatalog.issues.every(issue=>!issue.hasIdentity)).toBe(true);
    expect(combatCatalog.issues.filter(issue=>!issue.hasTiming).map(issue=>issue.file)).toEqual([17524]);
    expect(() => clipDefinition(14793)).toThrow("no verified GLB identity");
    expect(() => clipDefinition(13090)).toThrow("no verified GLB identity");
  });

  it("normalizes only record 639's location code and preserves its authored timing bytes", () => {
    const record=combatCatalog.records.get(639)!;
    expect(record).toMatchObject({ actorFile:15460,receiverFile:15461 });
    const overrides=[...combatCatalog.timings.values()].filter(timing=>timing.locationCode!==(timing.rawBytes[0]&0xf));
    expect(overrides.map(({ file, locationCode, rawBytes })=>[file,locationCode,rawBytes[0]])).toEqual([
      [15460,1,0x05],
      [15461,1,0x45],
    ]);
    expect(clipDefinition(15460)).toMatchObject({ locationCode:1,endCode:1,endTurn:180 });
    expect(clipDefinition(15461)).toMatchObject({ locationCode:1,endCode:7,endTurn:-179.6 });
  });

  it("loads an actual move clip on demand and shares its cached numeric samples", async () => {
    let calls=0;
    const load=clipLoader(async path=>{
      calls++; const bytes=await readFile(new URL(`../../${path}`,import.meta.url));
      return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
    });
    const [a,b]=await Promise.all([load(13201),load(13201)]);
    expect(a).toBe(b); expect(calls).toBe(1); expect(a.frames[0]).toHaveLength(19); expect(a.id).toBe("headlock-and-punch");
  });

  it("loads all 49 profile fields and computes integer weight factor and class at setup", () => {
    const profiles=combatCatalog.wrestlers.map(w=>w.profile);
    for (const profile of profiles) {
      expect(profile.parameters).toHaveLength(49); expect(profile.sourceParameters).toHaveLength(49);
      expect(profile.parameters[21]).toBe(Math.floor((profile.weightLb-100)/42));
      expect(profile.parameters[45]&0x1c00).toBe(profile.weightClass);
    }
    expect(profiles[0]).toMatchObject({weightLb:275,weightFactor:4,weightClass:0x800});
    expect(profiles.filter(profile=>profile.weightClass===0x1000).map(profile=>profile.id).sort()).toEqual(["andre-the-giant","mark-henry","rikishi","viscera"]);
  });
});

describe("CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC catalog rows", () => {
  it("applies every proposed row, never raw, keyed by id and file", () => {
    const entries = new Map(animationCatalog.animations.map(clip => [clip.id, clip]));
    const rows = continuationSeamsPacket.proposed_data.catalog_placements;
    expect(rows).toHaveLength(47);
    // VPG design: GROUND-MOVES-REMAINING-SPEC GM-D2 re-measures the German suplex receiver (16501).
    const superseded = new Map(groundMovesRemainingPacket.proposed_data.catalog_placements.map(row => [row.id, row.placement]));
    expect(rows.filter(row => superseded.has(row.id)).map(row => row.file)).toEqual([16501]);
    for (const row of rows) {
      expect(animationFileIds.get(row.file), String(row.file)).toBe(row.id);
      expect(entries.get(row.id)?.placement, row.id).toEqual(superseded.get(row.id) ?? row.placement);
    }
  });
});

describe("GROUND-MOVES-REMAINING-SPEC catalog rows", () => {
  const entries = new Map(animationCatalog.animations.map(clip => [clip.id, clip]));
  const rows = groundMovesRemainingPacket.proposed_data.catalog_placements;

  it("applies the 71 measured rows (GM-D1/GM-D2/GM-D5/GM-D8), keyed by id, path and file, never raw", () => {
    const validate = new Ajv2020({ allErrors: true, strict: false })
      .compile({ ...animationSchema.$defs.placement, $defs: animationSchema.$defs });
    expect(rows).toHaveLength(71);
    expect(new Set(rows.map(row => row.id)).size).toBe(71);
    expect(rows.filter(row => row.placement.status === "likely")).toHaveLength(60);
    expect(rows.filter(row => row.placement.status === "hypothesis").map(row => row.file)).toEqual([
      15750, 15752, 15902, 16036, 16259, 16261, 16269, 16271, 16279, 16281, 16289,
    ]);
    for (const row of rows) {
      const clip = entries.get(row.id)!;
      expect(clip.path, row.id).toBe(row.path);
      expect(animationFileIds.get(row.file), row.id).toBe(row.id);
      const placement = clip.placement!;
      expect(placement, row.id).toEqual(row.placement);
      expect(placement, row.id).not.toHaveProperty("raw");
      expect(validate(placement), `${row.id}: ${JSON.stringify(validate.errors)}`).toBe(true);
      expect(placement.translation_m[1]).toBe(0);
      // 0.01 m / 0.5° grid, rotation_xyzw to 6 dp and consistent with the yaw.
      const onGrid = (value: number) => Math.abs(value - Math.round(value)) < 1e-9;
      expect(placement.translation_m.every((value: number) => onGrid(value * 100)), row.id).toBe(true);
      expect(onGrid(placement.yaw_degrees * 2), row.id).toBe(true);
      const halfYaw = placement.yaw_degrees * Math.PI / 360;
      [0, Math.sin(halfYaw), 0, Math.cos(halfYaw)].forEach((value, index) => {
        expect(Math.abs(placement.rotation_xyzw[index] - value), row.id).toBeLessThanOrEqual(1e-6);
        expect(onGrid(placement.rotation_xyzw[index] * 1e6), row.id).toBe(true);
      });
    }
  });

  it("leaves every moves/ground/ receiver reviewed (likely or hypothesis) without raw", () => {
    const receivers = animationCatalog.animations.filter(clip => clip.path.startsWith("moves/ground/") && clip.role === "target");
    expect(receivers).toHaveLength(148);
    for (const clip of receivers) {
      expect(["likely", "hypothesis"], clip.id).toContain(clip.placement?.status);
      expect(clip.placement, clip.id).not.toHaveProperty("raw");
    }
  });

  it("writes the three Singles receivers as GM-D2 approves", () => {
    const at = (file: number) => clipDefinition(file).placement;
    expect(entries.get(animationFileIds.get(15740)!)?.placement).toMatchObject({
      translation_m: [0.21, 0, 0.25], yaw_degrees: -2.5, status: "likely",
    });
    expect(entries.get(animationFileIds.get(16501)!)?.placement).toMatchObject({
      translation_m: [0, 0, 1.5], yaw_degrees: 0, status: "likely",
    });
    // Strict O1: Eye Gouge part 2 stays hypothesis.
    expect(entries.get(animationFileIds.get(15902)!)?.placement).toMatchObject({
      translation_m: [-0.01, 0, 1.02], yaw_degrees: -0.5, status: "hypothesis",
    });
    expect(at(16501)?.translation).toMatchObject({ x: 0, z: 150 });
  });
});
