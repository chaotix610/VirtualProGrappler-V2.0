import { readFile } from "node:fs/promises";
import { IDBFactory } from "fake-indexeddb";
import JSZip from "jszip";
import { afterEach, describe, expect, it } from "vitest";
import creatorRoster from "../../assets/characters/creator/roster.json";
import { arenaById } from "@/data/arenas";
import { cloneArena, draftToJson } from "@/data/arenaDraft";
import { eligibleMastersForSlot, isEligibleMasterForSlot } from "@/data/characters/movesetEditor";
import { clipLoader } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { ringGeometry } from "@/data/combat/movement";
import { decodeBackup, encodeBackup } from "@/data/save/archive";
import { SaveCoordinator } from "@/data/save/coordinator";
import { sha256Hex } from "@/data/save/images";
import { firstWorkspace, migrateWorkspace } from "@/data/save/migrations";
import { IndexedDbRepository } from "@/data/save/repository";
import { DATABASE_VERSION, LIMITS, backupFileCount, newSave, type BackupSnapshot, type CreatedWrestlerCombatProfile } from "@/data/save/types";
import { validateSave } from "@/data/save/validation";
import { createdWrestlerToProfile, newWrestlerId, resolveCreatedWrestlerMoveset, validateBundledWrestlerEdit, validateCreatedWrestler } from "@/data/save/wrestlers";
import { bundledWrestlerEditById, publishUserWrestlers, userWrestlerById, userWrestlers } from "@/data/wrestlers";
import { VirtualPad } from "@/game/VirtualController";
import { AnimationPlayer } from "@/game/combat/animation";
import { CombatCondition } from "@/game/combat/condition";
import { bleedingSpiritBonus, submissionSkillBonus } from "@/game/combat/damageRules";
import { Match } from "@/game/combat/Match";
import { reversalVariantOffset } from "@/game/combat/reversalRules";
import { CombatSpirit } from "@/game/combat/spirit";
import { StateRegistry } from "@/game/combat/stateRegistry";
import { Turnbuckle } from "@/game/combat/turnbuckle";
import { bundledWrestlerEdit, createdWrestler } from "../wrestlerFixture";

const coordinators: SaveCoordinator[] = [];
afterEach(() => {
  for (const coordinator of coordinators.splice(0)) coordinator.dispose();
  publishUserWrestlers([], []);
});

function localSaves(factory = new IDBFactory()) {
  const coordinator = new SaveCoordinator({
    openRepository: () => IndexedDbRepository.open({ factory }),
    acquireWriter: async () => ({ release() {} }),
    legacyStorage: () => null,
    onPublish(workspace) {
      const active = workspace.saves.find(save => save.id === workspace.activeSaveId)!;
      publishUserWrestlers(active.wrestlers, active.bundledWrestlerEdits);
    },
  });
  coordinators.push(coordinator);
  return coordinator;
}

function backupSnapshot(): BackupSnapshot {
  const { workspace } = firstWorkspace();
  return { save: workspace.saves[0], settings: workspace.settings, settingsRevision: 0, images: new Map() };
}

const donor = combatCatalog.wrestlers.find(entry => entry.profile.id === "steve-austin")!;

describe("saved wrestler validation", () => {
  it("enforces the ID namespaces, the costume bounds and trimmed names", () => {
    const record = createdWrestler(newWrestlerId());
    expect(() => validateCreatedWrestler(record)).not.toThrow();
    expect(() => validateBundledWrestlerEdit(bundledWrestlerEdit())).not.toThrow();
    expect(() => validateBundledWrestlerEdit(bundledWrestlerEdit("invented"))).toThrow("Unknown bundled wrestler");
    expect(() => validateBundledWrestlerEdit(bundledWrestlerEdit(record.id))).toThrow("Wrestler");
    expect(() => validateCreatedWrestler({ ...record, id: "steve-austin" })).toThrow("Wrestler");
    for (const changes of [
      { displayName: " Extra space" }, { shortName: " " }, { displayName: "x".repeat(41) }, { shortName: "x".repeat(17) },
      { look: { ...record.look, activeCostume: 1 } },
      { look: { activeCostume: 0, costumes: [{ fields: { face_number: 512 } }] } },
      { look: { activeCostume: 0, costumes: [{ fields: Object.fromEntries(Array.from({ length: 49 }, (_, i) => [`field_${i}`, 0])) }] } },
    ]) expect(() => validateCreatedWrestler({ ...record, ...changes })).toThrow(/Wrestler|wrestler/);
    const save = backupSnapshot().save;
    expect(() => validateSave({ ...save, wrestlers: [record, record] })).toThrow("Duplicate wrestler");
    expect(() => validateSave({ ...save, bundledWrestlerEdits: [record] })).toThrow("Save");
  });

  it("checks the profile bounds, independent attributes and the total budget", () => {
    const record = createdWrestler();
    const invalid: Partial<CreatedWrestlerCombatProfile>[] = [
      { baseProfileId: "missing" }, { heightRaw: 41 }, { weightLb: 99 }, { weightLb: 601 },
      { movementStyle: 7 }, { fightingStyle: 16 }, { reversalStyle: 6 }, { diveReach: 5 },
      { bleedTendency: 4 }, { bleedingSpiritCode: 4 }, { standingRegen: 0 }, { standingRegen: 7 },
      { bleedingRegen: 5 }, { submissionSkill: 3 }, { specificWeapon: 64 }, { finisherSlots: [0, 292] },
      { attack: { ...record.combatProfile.attack, flying: 4 } },
      { attack: { ...record.combatProfile.attack, flying: 0 } },
      { defence: { ...record.combatProfile.defence, flying: 6 } },
    ];
    for (const changes of [...invalid, { speed: 0 }, { speed: 4 }]) {
      expect(() => validateCreatedWrestler({ ...record, combatProfile: { ...record.combatProfile, ...changes } })).toThrow();
    }
  });

  it("uses the editor's eligibility rules and rebuilds the donor's moveset", () => {
    const record = createdWrestler();
    const swap = eligibleMastersForSlot(1).find(move => move.masterId !== donor.moveset.slots.get(1)?.master)!;
    const resolved = resolveCreatedWrestlerMoveset({ ...record.moveset, slotOverrides: { 1: swap.masterId, 2: null } });
    expect(Object.isFrozen(resolved)).toBe(true);
    expect(resolved.slots.get(1)?.master).toBe(swap.masterId);
    expect(resolved.slots.get(2)).toBeNull();
    expect(resolveCreatedWrestlerMoveset({ donorId: donor.profile.id, slotOverrides: {} })).toEqual(donor.moveset);
    expect(isEligibleMasterForSlot(172, swap.masterId)).toBe(false);
    const masters = [...combatCatalog.masters.values()];
    const variant = masters.find(master => master.id !== master.familyBase)!;
    const sentinel = masters.find(master => master.actorFile === 13090)!;
    const gap = combatCatalog.issues.find(issue => issue.file === 17524)!.masterIds[0];
    const invalidOverrides: Record<string, number | null>[] = [
      { 65: null }, { 284: null }, { "01": swap.masterId }, { 172: swap.masterId },
      { 1: 0 }, { 1: variant.id }, { 1: sentinel.id }, { 1: gap },
    ];
    for (const overrides of invalidOverrides) {
      expect(() => resolveCreatedWrestlerMoveset({ ...record.moveset, slotOverrides: overrides })).toThrow();
    }
    expect(() => validateCreatedWrestler({ ...record, moveset: { ...record.moveset, donorId: "missing" } })).toThrow("Unknown moveset donor");
  });

  it.each([
    { weight: 100, weightClass: 0x400, factor: 0, edge: 0 },
    { weight: 231, weightClass: 0x800, factor: 3, edge: 0 },
    { weight: 600, weightClass: 0x1000, factor: 11, edge: 1 },
  ])("converts $weight lb and supplies safe values to the combat systems", async ({ weight, weightClass, factor, edge }) => {
    const record = createdWrestler();
    const profile = createdWrestlerToProfile({
      ...record,
      combatProfile: {
        ...record.combatProfile, speed: edge ? 3 : 1, movementStyle: edge ? 6 : 0, weightLb: weight,
        reversalStyle: edge ? 5 : 0, diveReach: edge ? 4 : 0, bleedTendency: edge ? 3 : 0,
        bleedingSpiritCode: edge ? 3 : 0, standingRegen: edge ? 6 : 1, bleedingRegen: edge ? 4 : 0,
        submissionSkill: edge ? 2 : 0, combatFlags: { counterCapable: !edge, comboStyle: !!edge },
      },
    });
    expect(profile).toMatchObject({ id: record.id, weightClass, weightFactor: factor, movementStyle: edge ? 6 : 0 });
    expect(profile.parameters[45] & 0x3c02).toBe(weightClass | (edge ? 0x2 : 0x2000));
    expect(profile.sourceParameters).toEqual(donor.profile.sourceParameters);
    expect(Object.isFrozen(profile.parameters) && Object.isFrozen(profile.costumeIndices)).toBe(true);
    expect(Number.isFinite(bleedingSpiritBonus(profile.parameters[5]))).toBe(true);
    expect(Number.isFinite(submissionSkillBonus(profile.parameters[22], 1))).toBe(true);
    const reversal = combatCatalog.reversalVariants.keys().next().value!;
    expect(Number.isFinite(reversalVariantOffset(1, reversal, profile.parameters[1], combatCatalog.reversalVariants))).toBe(true);

    const moveset = resolveCreatedWrestlerMoveset(record.moveset);
    const dive = combatCatalog.masters.get(moveset.slots.get(271)!.master)!;
    const loadClip = clipLoader(async path => Uint8Array.from(await readFile(path)).buffer);
    const [idle, flying] = await Promise.all([loadClip(11737), loadClip(dive.actorFile)]);
    const states = new StateRegistry();
    states.define({ id: 1, name: "stance", parent: "Control", update() {} });
    const turnbuckle = new Turnbuckle({
      states, clips: { get: id => id === flying.file ? flying : idle }, catalog: combatCatalog,
      timings: combatCatalog.timings, geometry: ringGeometry, focus() {}, extendGetUp() {}, resource: () => true,
      startSpecial() {}, completeTaunt() {}, apronTaunt: () => false, apronStrike: () => false,
      diveHit() {}, diveMiss() {}, radii: () => Array(19).fill(1),
    });
    const pad = new VirtualPad();
    const match = new Match({ seed: 42n, states });
    const body = { position: { x: 0, y: 90, z: 265 }, yaw: 0, speed: edge ? 3 as const : 1 as const, movementStyle: profile.movementStyle };
    const actor = match.addWrestler({ body, profile, moveset, state: 1, source: pad });
    const target = match.addWrestler({ body: { ...body, position: { x: 0, y: 0, z: 360 } }, state: 1 });
    actor.body!.loc.applyCode(3, actor.body!.position);
    target.body!.loc.applyCode(2, target.body!.position);
    target.body!.animation = new AnimationPlayer(idle, true, false);
    actor.body!.focus = target;
    const condition = new CombatCondition({ spirit: new CombatSpirit() });
    expect(condition.snapshot(actor).health).toBe(255);
    pad.setInput("up", true);
    pad.setInput("a", true);
    actor.sampleInput();
    expect(turnbuckle.apron(actor, match)).toBe(true);
    expect(turnbuckle.activeMove(actor)).toMatchObject({ slot: 271, ownerId: record.id });
    match.update();
    expect(actor.body!.joints.every(point => [point.x, point.y, point.z].every(Number.isFinite))).toBe(true);
  });
});

describe("wrestler storage and archives", () => {
  it("serializes upserts, reloads both record types, and preserves deleted wrestlers' match history", async () => {
    const factory = new IDBFactory();
    const saves = localSaves(factory);
    await saves.start();
    const saveId = saves.activeSave.id;
    const first = createdWrestler();
    const edit = bundledWrestlerEdit();
    const [created, updated, edited] = await Promise.all([
      saves.saveWrestler(first),
      saves.saveWrestler({ ...first, displayName: "Updated", createdAt: "2026-01-01T00:00:00.000Z" }),
      saves.saveBundledWrestlerEdit(edit),
    ]);
    expect([created.revision, updated.revision, edited.revision]).toEqual([1, 2, 1]);
    expect(updated.createdAt).toBe(first.createdAt);
    expect(userWrestlerById(first.id)).toEqual(updated);
    expect(bundledWrestlerEditById(edit.id)).toEqual(edited);
    await saves.recordMatchResult({
      saveId, runId: crypto.randomUUID(), mode: "exhibition_singles", completedAt: first.updatedAt,
      arenaId: "raw", arenaDisplayName: "Raw is War",
      participants: [
        { slot: 0, wrestlerId: first.id, wrestlerSource: "user", displayName: updated.displayName, control: "human", cpuDifficulty: null },
        { slot: 1, wrestlerId: edit.id, wrestlerSource: "bundled", displayName: "Austin", control: "cpu", cpuDifficulty: "normal" },
      ],
      rules: { pinfall: true, submission: true, countOut: { enabled: true, limit: 10 }, ko: false, timeLimitMinutes: null, ropeBreak: true },
      result: { kind: "pinfall", winner: 0, loser: 1, drawReason: null, tick: 360, elapsedActiveTicks: 330 },
    });
    await saves.createSave("Other");
    expect(userWrestlers()).toEqual([]);
    await saves.switchSave(saveId);
    saves.dispose();

    const reload = localSaves(factory);
    await reload.start();
    expect(reload.activeSave.wrestlers).toEqual([updated]);
    expect(reload.activeSave.bundledWrestlerEdits).toEqual([edited]);
    await reload.deleteWrestler(first.id);
    await reload.revertBundledWrestlerEdit(edit.id);
    expect(reload.activeSave.wrestlers).toEqual([]);
    expect(reload.activeSave.bundledWrestlerEdits).toEqual([]);
    expect(reload.activeSave.progress.exhibition.wrestlerRecords[first.id].wins).toBe(1);
    expect(reload.activeSave.progress.exhibition.recentMatches[0].participants[0].wrestlerId).toBe(first.id);
  });

  it("migrates both saves from frozen Workspace v4 without changing the database version", () => {
    const { workspace } = firstWorkspace();
    workspace.saves.push({ ...workspace.saves[0], id: crypto.randomUUID(), name: "Second" });
    const v4 = {
      ...workspace, schemaVersion: 4, revision: 4,
      saves: workspace.saves.map(({ wrestlers: _wrestlers, bundledWrestlerEdits: _edits, ...save }) => save),
    };
    expect(migrateWorkspace(v4)).toEqual({ ...workspace, revision: 4 });
    expect(DATABASE_VERSION).toBe(2);
    expect(() => migrateWorkspace({ ...v4, saves: workspace.saves })).toThrow("v4");
  });

  it("keeps a workspace usable when a persisted override no longer fits the catalog", async () => {
    const factory = new IDBFactory();
    const { workspace } = firstWorkspace();
    const affected = newSave("Older wrestler catalog");
    const record = createdWrestler();
    const obsolete = { ...record, moveset: { ...record.moveset, slotOverrides: { 65: null } } };
    affected.wrestlers.push(obsolete);
    workspace.saves.push(affected);
    const repository = await IndexedDbRepository.open({ factory });
    try { await repository.commit(workspace, null); } finally { repository.close(); }

    const saves = localSaves(factory);
    await saves.start();
    expect(saves.status.mode).toBe("persistent");
    expect(saves.activeSave.id).toBe(workspace.activeSaveId);
    expect(saves.workspace.value!.saves).toHaveLength(2);
    expect(saves.workspace.value!.saves).toEqual(expect.arrayContaining(workspace.saves));
    await saves.renameSave("Healthy save");
    await saves.switchSave(affected.id);
    await saves.renameSave("Recovered wrestler save");
    const snapshot = await saves.snapshot();
    const archive = await encodeBackup(snapshot);
    await expect(decodeBackup(archive)).rejects.toThrow("Ineligible move");
    await expect(saves.saveWrestler(obsolete)).rejects.toThrow("Ineligible move");
    await expect(saves.restore(snapshot, { replace: true, settings: true, exportedAt: affected.updatedAt })).rejects.toThrow("Ineligible move");
    expect(saves.activeSave.wrestlers).toEqual([obsolete]);
    const repaired = await saves.saveWrestler(record);
    const exported = await encodeBackup(await saves.snapshot());
    expect((await decodeBackup(exported)).snapshot.save.wrestlers).toEqual([repaired]);
  });

  it("round-trips both wrestler lists and images at the Format v4 entry cap, and enforces the creation limit", async () => {
    const source = backupSnapshot();
    source.save.wrestlers = Array.from({ length: LIMITS.wrestlers }, () => createdWrestler());
    source.save.bundledWrestlerEdits = creatorRoster.wrestlers.map(bundledWrestlerEdit);
    for (let i = 0; i < LIMITS.images; i++) {
      const png = Uint8Array.of(137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,64,0,0,0,32,0,0,0,0,0,0,0,0,i);
      const id = await sha256Hex(png);
      const mime = "image/png";
      source.save.images.push({ id, mime, name: `Image ${i}`, width: 64, height: 32, byteLength: png.length, importedAt: source.save.createdAt });
      source.images.set(id, new Blob([png], { type: mime }));
    }
    const arenaCount = LIMITS.entries - backupFileCount(source.save);
    const arena = arenaById("raw")!;
    for (let i = 0; i <= arenaCount; i++) source.save.arenas.push(draftToJson(cloneArena(arena, `arena_${i}`, `Arena ${i}`)));
    await expect(encodeBackup(source)).rejects.toThrow("backup entry limits");
    source.save.arenas.pop();

    const { snapshot, manifest } = await decodeBackup(await encodeBackup(source));
    expect(manifest.formatVersion).toBe(4);
    expect(manifest.entries).toHaveLength(LIMITS.entries - 1);
    expect(manifest.entries.filter(entry => entry.component === "wrestlers")).toHaveLength(105);
    expect(snapshot.save).toEqual(source.save);
    expect([...snapshot.images.keys()]).toEqual([...source.images.keys()]);
    const saves = localSaves();
    await saves.start();
    await saves.restore(snapshot, { replace: false, settings: false, exportedAt: manifest.exportedAt });
    await expect(saves.saveWrestler(createdWrestler())).rejects.toThrow("40 wrestler records");
    expect(saves.activeSave.wrestlers).toHaveLength(40);
    expect(saves.activeSave.bundledWrestlerEdits).toHaveLength(65);

    const extra = draftToJson(cloneArena(arena, "extra_arena", "Extra arena"));
    const cap = /256-file backup limit/;
    await expect(saves.putArena(extra)).rejects.toThrow(cap);
    expect(() => saves.draftChanged(saves.activeSave.id, {
      id: "editor", editingId: null, draft: cloneArena(extra, extra.id, extra.displayName),
    })).toThrow(cap);
    await saves.deleteWrestler(source.save.wrestlers[0].id);
    await saves.putArena(extra);
    await expect(saves.saveWrestler(createdWrestler())).rejects.toThrow(cap);
    const { name: imageName, importedAt: _importedAt, ...info } = source.save.images[0];
    await saves.deleteImage(info.id);
    await saves.putArena({ ...extra, id: "another_arena", displayName: "Another arena" });
    await expect(saves.importImage({ info, blob: source.images.get(info.id)! }, imageName)).rejects.toThrow(cap);
    expect(backupFileCount(saves.activeSave)).toBe(LIMITS.entries);
    expect((await decodeBackup(await encodeBackup(await saves.snapshot()))).manifest.entries).toHaveLength(LIMITS.entries - 1);
  });

  it.each(["id", "donor", "directory", "overrides"] as const)("rejects a backup with invalid wrestler %s before applying it", async change => {
    const source = backupSnapshot();
    const record = createdWrestler();
    source.save.wrestlers.push(record);
    const zip = await JSZip.loadAsync(await encodeBackup(source));
    const manifest = JSON.parse(await zip.file("save.json")!.async("string"));
    const entry = manifest.entries.find((row: { component: string }) => row.component === "wrestlers");
    const value = JSON.parse(await zip.file(entry.path)!.async("string"));
    if (change === "id") value.id = newWrestlerId();
    if (change === "donor") value.moveset.donorId = "missing";
    if (change === "overrides") value.moveset.slotOverrides = { 65: null };
    if (change === "directory") {
      zip.remove(entry.path);
      entry.path = `data/characters/unknown/${record.id}.json`;
    }
    const json = JSON.stringify(value);
    entry.byteLength = new TextEncoder().encode(json).byteLength;
    zip.file(entry.path, json, { createFolders: false });
    zip.file("save.json", JSON.stringify(manifest), { createFolders: false });
    const archive = await zip.generateAsync({ type: "uint8array" });
    const saves = localSaves();
    await saves.start();
    const before = saves.workspace.value;
    await expect(decodeBackup(archive).then(staged => saves.restore(staged.snapshot, {
      replace: true, settings: true, exportedAt: staged.manifest.exportedAt,
    }))).rejects.toThrow({ id: /path\/record id mismatch/, donor: /Unknown moveset donor/, directory: /manifest/, overrides: /Ineligible move/ }[change]);
    expect(saves.workspace.value).toBe(before);
  });
});
