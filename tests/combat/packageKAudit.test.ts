import { readdirSync, readFileSync } from "node:fs";
import Ajv from "ajv/dist/2020";
import { describe, expect, it } from "vitest";
import catalog from "../../data/animations/animations.json";
import schema from "../../data/schemas/animations.schema.json";
import { clipDefinition, clipLoader, packageKFiles } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import {
  elevatedCornerActorLocationOverrides, elevatedCornerActorLyingFiles, elevatedCornerActorPerchEndings,
  elevatedCornerDefenderRootRebaseFiles, elevatedCornerReversals, elevatedCornerStart, elevatedCornerStarts,
} from "../../src/data/combat/cornerRoutes";
import { frontGrappleClips } from "../../src/data/combat/frontGrappleClips";
import { singlesRosterEntries, singlesRosterRecord } from "../../src/data/combat/singlesRoster";
import { strikeClipFiles } from "../../src/data/combat/strikeClips";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { endPosture } from "../../src/game/combat/reactionRules";
import { resolveLockupReversal } from "../../src/game/combat/reversalRules";

const frontStarts = [15598, 15600, 15614, 15620, 15626, 15628, 15630, 15632, 15678];
const backStarts = [15698, 15702, 15718];
const swaps = [15602, 15604, 15606, 15616, 15704];
const sharedPairs = [
  [11991, 11992, "irish-whip-actor-start-kind-2", "irish-whip-target-11992", 34, 0],
  [11993, 11994, "irish-whip-actor-start-kind-4", "irish-whip-target-11994", 98, 1],
  [12099, 12100, "leaping-onto-the-target-from-the-lock-up-kind-1", "elevated-corner-climb-front-target-12100", 80, 0],
  [12101, 12102, "leaping-onto-the-target-from-the-lock-up-kind-2", "elevated-corner-climb-back-target-12102", 112, 0],
] as const;
const sharedFiles = sharedPairs.flatMap(([actor, receiver]) => [actor, receiver]);
const roster = new Map(combatCatalog.wrestlers.slice(0, 4).map(({ profile, moveset }) => [profile.id, moveset]));
for (const { id } of singlesRosterEntries()) roster.set(id, singlesRosterRecord(id).moveset);
const slots = Array.from({ length: 32 }, (_, i) => i + 108).filter(slot => slot !== 129);
const cells = [...roster].flatMap(([id, moveset]) => slots.map(slot => ({
  id, slot, moveset, assigned: Boolean(moveset.slots.get(slot)), attack: availableAttack(moveset, slot, combatCatalog),
})));
const clipsById = new Map(catalog.animations.map(clip => [clip.id, clip]));
const asset = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url));

describe("Package K catalog and selected-route preflight", () => {
  it.each(sharedPairs)("maps shared %i/%i to embedded GLB identities and the approved fallback clock", (
    actor, receiver, actorId, receiverId, length, endCode,
  ) => {
    for (const [file, id] of [[actor, actorId], [receiver, receiverId]] as const) {
      const def = clipDefinition(file);
      expect(def).toMatchObject({ id, length, playedHalfFrames: length, endCode, endTurn: 0, timingSource: "ring-position-fallback" });
      const bytes = asset(def.path);
      const glb = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
      expect(glb.asset.extras.animation_file).toBe(file);
      expect(glb.animations[0].extras).toMatchObject({ file, played_half_frames: length });
    }
    const actorEntry = clipsById.get(actorId)!;
    const receiverEntry = clipsById.get(receiverId)!;
    expect(actorEntry.pair).toEqual({ target_id: receiverId, target_path: receiverEntry.path });
    expect(receiverEntry.pair).toEqual({ actor_id: actorId, actor_path: actorEntry.path });
  });

  it("applies all 21 placements without raw evidence fields and limits the shared receiver exception to four IDs", () => {
    const placements = [
      [11992, 0.7, 180, "likely"], [11994, 0.7, 180, "hypothesis"],
      [12100, 0.7, 180, "likely"], [12102, 0.38, 0, "likely"],
      ...frontStarts.map(file => [file + 1, 0.64, 180, "hypothesis"] as const),
      ...backStarts.map(file => [file + 1, 0.38, 0, "hypothesis"] as const),
      [15603, 1.15, 180, "hypothesis"], [15605, 0.74, 180, "hypothesis"],
      [15607, 0.64, 180, "hypothesis"], [15617, 1.15, 180, "hypothesis"], [15705, -0.32, 0, "hypothesis"],
    ] as const;
    const ajv = new Ajv({ strict: false }).addSchema(schema);
    const validate = ajv.getSchema(`${schema.$id}#/$defs/animation`)!;
    expect(new Set(schema.$defs.shared_package_k_pair.properties.id.enum)).toEqual(new Set(sharedPairs.map(pair => pair[3])));
    for (const [file, z, yaw, status] of placements) {
      const entry = clipsById.get(clipDefinition(file).id)!;
      expect(entry.placement, entry.id).toEqual({
        translation_m: [0, 0, z], yaw_degrees: yaw, rotation_xyzw: yaw ? [0, 1, 0, 0] : [0, 0, 0, 1], status,
      });
      expect(clipDefinition(file).placement).toEqual({ translation: { x: 0, y: 0, z: z * 100 }, yaw, status });
      if (entry.group === "shared") {
        expect(validate({ ...entry, placement: { ...entry.placement, raw: { turn_units: 0, distance_units: 0 } } }), entry.id).toBe(false);
      }
    }
    const whipReceiver = clipsById.get("irish-whip-target-11992")!;
    const unusedReceiver = clipsById.get("irish-whip-target-12000")!;
    expect(validate({ ...unusedReceiver, role: "target", pair: whipReceiver.pair, placement: whipReceiver.placement })).toBe(false);
  });

  it("inventories 806 corner slots in the 26-profile union", () => {
    expect(roster.size).toBe(26);
    expect(cells).toHaveLength(806);
    expect(cells.filter(cell => !cell.assigned)).toMatchObject([{ id: "chris-benoit", slot: 127 }]);
    expect(cells.filter(cell => cell.assigned && !cell.attack)).toHaveLength(40);
    const animated = cells.flatMap(cell => cell.attack ? [cell.attack] : []);
    expect(animated).toHaveLength(765);
    expect(new Set(animated.map(({ master }) => master.actorFile)).size).toBe(41);
    expect(animated.filter(({ master }) => elevatedCornerStarts.has(master.actorFile))).toHaveLength(147);
    expect(animated.filter(({ master }) => elevatedCornerReversals.has(master.actorFile))).toHaveLength(115);
    for (const { master, record } of animated) {
      expect(Boolean(record.flags & 0x00100000)).toBe(elevatedCornerStarts.has(master.actorFile));
      for (const file of [master.actorFile, master.receiverFile]) {
        expect(combatCatalog.clip(file).timingSource).toBe("move-csv");
      }
      expect(combatCatalog.clip(master.receiverFile).placement?.status).toBe("hypothesis");
    }
  });

  it("stages exactly the selected climb and elevated pair with the audited landing resources", async () => {
    expect([...elevatedCornerStarts.keys()]).toEqual([...frontStarts, ...backStarts]);
    expect([...elevatedCornerReversals.keys()]).toEqual(swaps);
    expect([...elevatedCornerActorLyingFiles]).toEqual([15598, 15600, 15678, 15606]);
    expect([...elevatedCornerDefenderRootRebaseFiles]).toEqual([15602, 15616, 15704]);
    expect([...elevatedCornerActorLocationOverrides]).toEqual([[15602, 1], [15616, 1]]);
    expect([...elevatedCornerActorPerchEndings]).toEqual([
      [15718, { endCode: 9, locationCode: 4 }], [15704, { endCode: 9, locationCode: 4 }],
    ]);
    const requested = new Set<number>();
    for (const { id, slot, moveset, attack } of cells) {
      if (!attack) continue;
      const { actorFile, receiverFile } = attack.master;
      const start = elevatedCornerStart(actorFile, attack.record.flags);
      const reversal = elevatedCornerReversals.get(actorFile);
      const route = start ?? reversal;
      if (!route) continue;
      const label = `${id} slot ${slot} file ${actorFile}`;
      const back = slot >= 130;
      expect(route).toEqual({
        side: back ? "back" : "front", climbFiles: back ? [12101, 12102] : [12099, 12100], climbRootMotion: !back,
      });
      const role = reversal ? "lock-up reversal" : "lock-up move";
      const ending = { actorMoveset: moveset, receiverIsGiant: false };
      const plan = frontGrappleClips(moveset, attack, combatCatalog, role, ending);
      if (slot === 139) {
        expect(plan, label).toEqual({ gap: role });
        continue;
      }

      const actor = clipDefinition(actorFile);
      if (elevatedCornerActorLyingFiles.has(actorFile)) expect(endPosture(actor.endCode).lying).toBe(true);
      const perch = elevatedCornerActorPerchEndings.get(actorFile);
      if (perch) expect(actor).toMatchObject(perch);
      if (elevatedCornerActorLocationOverrides.has(actorFile)) expect(actor).toMatchObject({ locationCode: 4, endCode: 1 });
      const dependencies = [...route.climbFiles, ...(perch ? [12092] : []), actorFile, receiverFile];
      expect(plan, label).toEqual({ files: new Map(dependencies.map(file => [file, role])) });
      for (const file of dependencies) requested.add(file);
    }
    const load = clipLoader(async path => {
      const bytes = asset(path);
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    });
    for (const file of requested) expect((await load(file)).localChannels?.length, String(file)).toBeGreaterThan(0);
    expect(requested.size).toBe(39);
  });

  it("keeps six-style t9 selection, the unsupported flurry location, and the explicit lift flag strict", () => {
    const rock = roster.get("the-rock")!;
    const austin = roster.get("steve-austin")!;
    const elevated = availableAttack(rock, 123, combatCatalog)!;
    const flurry = availableAttack(austin, 108, combatCatalog)!;
    const context = { actorMoveset: rock, receiverIsGiant: false };
    for (const [moveset, attack, expected] of [
      [rock, elevated, [15602, 15602, 15602, 15602, 15602, 15604]],
      [austin, flurry, [15462, 15462, 15468, 15468, 15460, 15468]],
    ] as const) {
      for (const [defenderStyle, file] of expected.entries()) {
        const swap = resolveLockupReversal({
          reversed: true, hold: { turnbuckle: true, back: false, strong: attack.slot === 123, defenderOnApron: false,
            attackerOnApron: false, specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false },
          slot: attack.slot, specialChoice: false, recordId: attack.record.id, reversible: attack.record.reversible,
          defenderStyle, defenderWeightClass: 0x800,
          reversalFrame: combatCatalog.timings.get(attack.master.actorFile)?.reversalFrame,
          variants: combatCatalog.reversalVariants,
        });
        expect(swap).toMatchObject({ kind: "frontSwap", owner: "choice", swapFrame: 1 });
        const variant = availableAttack(moveset, swap!.slot, combatCatalog)!;
        expect(variant.master.actorFile).toBe(file);
        const plan = frontGrappleClips(moveset, variant, combatCatalog, "lock-up reversal", {
          actorMoveset: moveset, receiverIsGiant: false,
        });
        if (file === 15460) {
          expect([clipDefinition(file).locationCode, clipDefinition(file + 1).locationCode]).toEqual([5, 5]);
          expect(plan).toEqual({ gap: "lock-up reversal" });
          expect(frontGrappleClips(moveset, variant, combatCatalog, "lock-up reversal", null)).toEqual(plan);
        } else {
          const climb = attack === elevated ? [12099, 12100] : [];
          const files = new Map([...climb, file, file + 1].map(id => [id, "lock-up reversal"]));
          if (file === 15468) {
            files.set(13599, "lock-up continuation");
            files.set(13600, "lock-up continuation");
          }
          expect(plan).toEqual({ files });
        }
      }
    }
    const noLift = { ...elevated, record: { ...elevated.record, flags: elevated.record.flags & ~0x00100000 } };
    expect(frontGrappleClips(rock, noLift, combatCatalog, "lock-up move", context)).toEqual({ gap: "lock-up move" });
    expect(elevatedCornerStart(flurry.master.actorFile, 0x00100000)).toBeUndefined();
  });

  it("preloads all eight shared clips and keeps all 17 elevated pairs on demand", () => {
    expect(packageKFiles).toEqual(sharedFiles);
    const startup = new Set(strikeClipFiles([...roster.values()], combatCatalog));
    for (const file of sharedFiles) expect(startup.has(file), String(file)).toBe(true);
    for (const file of [...frontStarts, ...backStarts, ...swaps]) {
      expect(startup.has(file), String(file)).toBe(false);
      expect(startup.has(file + 1), String(file + 1)).toBe(false);
    }
  });

  it("keeps grappleResources out of all production callers", () => {
    const src = new URL("../../src/", import.meta.url);
    const callers = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter(path => /\.(?:[cm]?[jt]sx?|vue)$/.test(path) && path !== "data/combat/grappleResources.ts")
      .filter(path => readFileSync(new URL(path, src), "utf8").includes("grappleResources"));
    expect(callers).toEqual([]);
  });
});
