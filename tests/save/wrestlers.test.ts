import { readFile } from "node:fs/promises";
import { IDBFactory } from "fake-indexeddb";
import JSZip from "jszip";
import { afterEach, describe, expect, it, vi } from "vitest";
import { watch } from "vue";
import creatorRoster from "../../assets/characters/creator/roster.json";
import { arenaById } from "../../src/data/arenas";
import { cloneArena, draftToJson } from "../../src/data/arenaDraft";
import { eligibleMastersForSlot, isEligibleMasterForSlot } from "../../src/data/characters/movesetEditor";
import { clipDefinition } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { profiles } from "../../src/data/combat/profiles";
import { loadStrikeClips } from "../../src/data/combat/strikeClips";
import { defaultMapping, defaultPlayerMappings } from "../../src/data/controls";
import { decodeBackup, encodeBackup } from "../../src/data/save/archive";
import { SaveCoordinator } from "../../src/data/save/coordinator";
import { sha256Hex } from "../../src/data/save/images";
import { firstWorkspace, migrateWorkspace } from "../../src/data/save/migrations";
import { applyMatchResult, type MatchRecord } from "../../src/data/save/progress";
import { IndexedDbRepository } from "../../src/data/save/repository";
import { DATABASE_VERSION, LIMITS, backupFileCount, copy, newSave, type BackupManifest, type BackupSnapshot, type Workspace } from "../../src/data/save/types";
import { validateSave } from "../../src/data/save/validation";
import {
  BUNDLED_WRESTLER_IDS, REFERENCE_PROFILE_IDS, WRESTLER_LIMITS, createdWrestlerToProfile, newWrestlerId, resolveCreatedWrestlerMoveset,
  validateBundledWrestlerEdit, validateCreatedWrestler,
  type BundledWrestlerEditRecord, type CreatedWrestlerCombatProfile, type CreatedWrestlerRecord,
} from "../../src/data/save/wrestlers";
import { bundledWrestlerEditById, bundledWrestlerEdits, publishUserWrestlers, userWrestlerById, userWrestlers } from "../../src/data/wrestlers";
import { Match } from "../../src/game/combat/Match";
import { mainHealthDamage, submissionSkillBonus } from "../../src/game/combat/damageRules";
import { MAT_HEIGHT } from "../../src/game/combat/location";
import { reversalVariantOffset, weightReversalMultiplier } from "../../src/game/combat/reversalRules";
import { VirtualPad } from "../../src/game/VirtualController";
import { StrikePreview } from "../../src/ui/combat/strikePreview";
import { bundledWrestlerEdit, createdWrestler } from "../wrestlerFixture";

const now = "2026-11-28T12:00:00.000Z";
const stats = { head: 2, body: 2, arms: 2, legs: 2, flying: 2 } as const;

function creation(overrides: Partial<CreatedWrestlerRecord> = {}): CreatedWrestlerRecord {
  return {
    schemaVersion: 1, source: "user", id: newWrestlerId(), displayName: "Custom Wrestler", shortName: "Custom",
    ringName: null, createdAt: now, updatedAt: now, revision: 0,
    look: { activeCostume: 0, costumes: [{ fields: { ring_attire: 30, boots: 16 } }] },
    combatProfile: {
      baseProfileId: "steve-austin", weightLb: 240, heightRaw: 13, speed: 2, movementStyle: 0, fightingStyle: 0,
      reversalStyle: 3, attack: stats, defence: stats, diveReach: 2, bleedTendency: 1, bleedingSpiritCode: 1,
      standingRegen: 2, bleedingRegen: 1, submissionSkill: 1, specificWeapon: 0, finisherSlots: [70, 0],
      combatFlags: { counterCapable: true, comboStyle: false }, partner: null, rivals: [],
    },
    moveset: { donorId: "the-rock", slotOverrides: {} },
    ...overrides,
  };
}

function edit(id = "steve-austin"): BundledWrestlerEditRecord {
  const { createdAt: _createdAt, ...record } = creation();
  return { ...record, id, source: "bundled_edit", displayName: "Edited Wrestler" };
}

function withProfile(overrides: Partial<CreatedWrestlerCombatProfile>): CreatedWrestlerRecord {
  const record = creation();
  return { ...record, combatProfile: { ...record.combatProfile, ...overrides } };
}

function match(wrestler = creation()): MatchRecord {
  return {
    runId: crypto.randomUUID(), mode: "exhibition_singles", completedAt: now,
    arenaId: "raw", arenaDisplayName: "RAW is WAR",
    participants: [
      { slot: 0, wrestlerId: wrestler.id, wrestlerSource: "user", displayName: wrestler.displayName, control: "human", cpuDifficulty: null },
      { slot: 1, wrestlerId: "steve-austin", wrestlerSource: "bundled", displayName: "Steve Austin", control: "cpu", cpuDifficulty: "normal" },
    ],
    rules: { pinfall: true, submission: true, countOut: { enabled: true, limit: 10 }, ko: true, timeLimitMinutes: 15, ropeBreak: true },
    result: { kind: "pinfall", winner: 0, loser: 1, drawReason: null, tick: 930, elapsedActiveTicks: 900 },
  };
}

function snapshot(): BackupSnapshot {
  const { workspace } = firstWorkspace();
  return { save: workspace.saves[0], settings: workspace.settings, settingsRevision: 0, images: new Map() };
}

const coordinators: SaveCoordinator[] = [];
afterEach(() => {
  for (const coordinator of coordinators.splice(0)) coordinator.dispose();
  publishUserWrestlers([], []);
});

async function start(factory = new IDBFactory()) {
  const coordinator = new SaveCoordinator({
    acquireWriter: async () => ({ release() {} }),
    openRepository: () => IndexedDbRepository.open({ factory }),
    legacyStorage: () => null,
    onPublish: workspace => {
      const active = workspace.saves.find(save => save.id === workspace.activeSaveId)!;
      publishUserWrestlers(active.wrestlers, active.bundledWrestlerEdits);
    },
  });
  coordinators.push(coordinator);
  await coordinator.start();
  return coordinator;
}

describe("wrestler schema and catalog validation", () => {
  it("validates the ID namespaces, billing names, dates, and record shape", () => {
    const record = creation({ ringName: "x".repeat(40), displayName: "x".repeat(40), shortName: "x".repeat(16) });
    expect(() => validateCreatedWrestler(record)).not.toThrow();
    expect(new Set(Array.from({ length: 40 }, newWrestlerId)).size).toBe(40);
    expect(() => validateCreatedWrestler({ ...record, updatedAt: "2026-11-28T12:00:00Z" })).not.toThrow();
    for (const invalid of [
      { id: "steve-austin" }, { id: record.id.toUpperCase() }, { id: `${record.id}-extra` }, { source: "bundled_edit" },
      { displayName: "" }, { displayName: " " }, { displayName: "x".repeat(41) }, { displayName: " Foreman" },
      { shortName: "" }, { shortName: "Finisher " }, { shortName: "x".repeat(17) }, { ringName: "x".repeat(41) },
      { createdAt: "2026-02-31T12:00:00.000Z" }, { updatedAt: "2026-11-28T12:00:00+01:00" },
      { revision: -1 }, { revision: 1.5 }, { schemaVersion: 2 }, { extra: true },
    ]) expect(() => validateCreatedWrestler({ ...record, ...invalid })).toThrow();
    expect(() => validateBundledWrestlerEdit(edit())).not.toThrow();
    expect(() => validateBundledWrestlerEdit(edit("the-rock"))).not.toThrow();
    expect(() => validateBundledWrestlerEdit(edit("default"))).not.toThrow();
    expect([...REFERENCE_PROFILE_IDS].sort()).toEqual(profiles.map(p => p.id).sort());
    expect(BUNDLED_WRESTLER_IDS.has("aki-man")).toBe(true);
    expect(BUNDLED_WRESTLER_IDS.has("default")).toBe(true);
    expect(() => validateBundledWrestlerEdit(edit(record.id))).toThrow();
    expect(() => validateBundledWrestlerEdit(edit("unknown-wrestler"))).toThrow("Unknown bundled wrestler");
    expect(() => validateBundledWrestlerEdit({ ...edit(), createdAt: now })).toThrow();
  });

  it("bounds compact costumes and checks the selected costume exists", () => {
    const fields = Object.fromEntries(Array.from({ length: 48 }, (_, i) => [`field_${i}`, i % 2 ? 511 : 0]));
    const costumes = Array.from({ length: 4 }, () => ({ fields }));
    expect(() => validateCreatedWrestler(creation({ look: { activeCostume: 3, costumes } }))).not.toThrow();
    for (const look of [
      { activeCostume: -1, costumes }, { activeCostume: 4, costumes }, { activeCostume: 0.5, costumes },
      { activeCostume: 1, costumes: [{ fields }] }, { activeCostume: 0, costumes: [] },
      { activeCostume: 0, costumes: [...costumes, { fields }] },
      ...[-1, 512, 1.5, NaN].map(value => ({ activeCostume: 0, costumes: [{ fields: { boots: value } }] })),
      { activeCostume: 0, costumes: [{ fields: { ...fields, extra: 0 } }] },
    ]) expect(() => validateCreatedWrestler(creation({ look }))).toThrow();
  });

  it.each([
    ["heightRaw", 0, 40], ["weightLb", 100, 600], ["speed", 1, 3], ["movementStyle", 0, 6],
    ["fightingStyle", 0, 15], ["reversalStyle", 0, 5], ["diveReach", 0, 4], ["bleedTendency", 0, 3],
    ["bleedingSpiritCode", 0, 3], ["standingRegen", 1, 6], ["bleedingRegen", 0, 4],
    ["submissionSkill", 0, 2], ["specificWeapon", 0, 63],
  ] as const)("bounds %s to integers from %i to %i", (key, min, max) => {
    for (const bound of [min, max]) expect(() => validateCreatedWrestler(withProfile({ [key]: bound }))).not.toThrow();
    for (const invalid of [min - 1, max + 1, min + 0.5]) expect(() => validateCreatedWrestler(withProfile({ [key]: invalid }))).toThrow();
  });

  it("enforces the stat budget, field bounds and reference profile existence", () => {
    const attack = { head: 5, body: 5, arms: 5, legs: 3, flying: 2 };
    expect(() => validateCreatedWrestler(withProfile({ attack }))).not.toThrow(); // 20 offense + 10 defence.
    expect(() => validateCreatedWrestler(withProfile({ attack: { ...attack, flying: 3 } }))).toThrow("30-point");
    for (const stat of [0, 6, 2.5]) {
      expect(() => validateCreatedWrestler(withProfile({ attack: { ...stats, arms: stat } }))).toThrow();
      expect(() => validateCreatedWrestler(withProfile({ defence: { ...stats, head: stat } }))).toThrow();
    }
    expect(() => validateCreatedWrestler(withProfile({ baseProfileId: "aki-man" }))).toThrow("Unknown reference combat profile");
    expect(() => validateCreatedWrestler(withProfile({ finisherSlots: [0, 291], partner: "x".repeat(40), rivals: ["A", "B", "x".repeat(40)] }))).not.toThrow();
    for (const combat of [
      { finisherSlots: [-1, 291] }, { finisherSlots: [0, 292] }, { finisherSlots: [0] }, { finisherSlots: [0, 0, 0] },
      { partner: "x".repeat(41) }, { rivals: ["A", "B", "C", "D"] }, { rivals: ["x".repeat(41)] },
      { combatFlags: { counterCapable: 1, comboStyle: false } },
    ]) expect(() => validateCreatedWrestler(withProfile(combat as Partial<CreatedWrestlerCombatProfile>))).toThrow();
  });

  it.each([
    ["154", null, /assignable/], ["6", null, /assignable/], ["65", null, /assignable/], ["284", null, /assignable/],
    ["01", null, /property name/], ["292", null, /assignable/],
    ["1", 0, /base family/], ["1", 392, /base family/], ["1", 99999, /base family/],
    ["1", 2350, /usable animation/], // Base master with the 13090/13091 no-animation pair.
    ["1", 16040, /usable animation/], // Receiver file 17524 has no catalog identity.
    ["5", 180, /ineligible/], // Headlock and Punch is a weak grapple, not a strong grapple.
  ] as const)("rejects slot %s set to %s", (slot, master, reason) => {
    const record = creation({ moveset: { donorId: "the-rock", slotOverrides: { [slot]: master } } });
    expect(() => validateCreatedWrestler(record)).toThrow(reason);
    expect(() => resolveCreatedWrestlerMoveset(record.moveset)).toThrow(reason);
  });

  it("uses the editor's eligibility rules for moveset overrides", () => {
    const donor = combatCatalog.wrestlers.find(entry => entry.profile.id === "steve-austin")!;
    const swap = eligibleMastersForSlot(1).find(move => move.masterId !== donor.moveset.slots.get(1)?.master)!;
    const resolved = resolveCreatedWrestlerMoveset({ donorId: "steve-austin", slotOverrides: { 1: swap.masterId, 2: null } });
    expect(Object.isFrozen(resolved)).toBe(true);
    expect(resolved.slots.get(1)?.master).toBe(swap.masterId);
    expect(resolved.slots.get(2)).toBeNull();
    expect(isEligibleMasterForSlot(172, swap.masterId)).toBe(false);
    expect(() => resolveCreatedWrestlerMoveset({ donorId: "steve-austin", slotOverrides: { 172: swap.masterId } })).toThrow(/ineligible/);
  });

  it("enforces the donor ID and override count", () => {
    expect(() => resolveCreatedWrestlerMoveset({ donorId: "aki-man", slotOverrides: {} })).toThrow("Unknown reference moveset donor");
    const slotOverrides = Object.fromEntries(Array.from({ length: WRESTLER_LIMITS.maxSlotOverrides + 1 }, (_, i) => [i + 1, null]));
    expect(() => resolveCreatedWrestlerMoveset({ donorId: "the-rock", slotOverrides })).toThrow("157");
  });

  it("checks uniqueness and both wrestler collection sizes", () => {
    const { save } = snapshot();
    const record = creation();
    expect(() => validateSave({ ...save, wrestlers: [record, record] })).toThrow("Duplicate created wrestler id");
    expect(() => validateSave({ ...save, bundledWrestlerEdits: [edit(), edit()] })).toThrow("Duplicate bundled wrestler edit id");
    expect(() => validateSave({ ...save, bundledWrestlerEdits: [record] })).toThrow("Save");
    expect(() => validateSave({ ...save, wrestlers: Array.from({ length: 41 }, () => creation()) })).toThrow(/wrestlers.*40/);
    expect(() => validateSave({ ...save, bundledWrestlerEdits: Array.from({ length: 66 }, () => edit()) })).toThrow(/bundledWrestlerEdits.*65/);
  });
});

describe("wrestler combat conversion", () => {
  it.each([[100, 0x400], [230, 0x400], [231, 0x800], [399, 0x800], [400, 0x1000], [600, 0x1000]])(
    "converts %i lb into a frozen profile with the expected weight class", (weightLb, weightClass) => {
      const record = withProfile({
        weightLb, speed: 3, movementStyle: 5, reversalStyle: 5, bleedTendency: 3, standingRegen: 6, bleedingRegen: 4,
        bleedingSpiritCode: 3, specificWeapon: 63, diveReach: 4, submissionSkill: 2, finisherSlots: [0, 291],
        attack: { head: 5, body: 4, arms: 3, legs: 2, flying: 1 }, defence: { head: 1, body: 2, arms: 3, legs: 4, flying: 5 },
        combatFlags: { counterCapable: false, comboStyle: true },
      });
      const profile = createdWrestlerToProfile(record);
      const base = profiles.find(w => w.id === record.combatProfile.baseProfileId)!;
      expect(profile).toMatchObject({ id: record.id, name: record.displayName, shortName: record.shortName, weightLb, weightClass, movementStyle: 5 });
      expect(profile.weightFactor).toBe(Math.floor((weightLb - 100) / 42));
      expect(profile.parameters.slice(0, 6)).toEqual([3, 5, 3, 6, 4, 3]);
      expect(profile.parameters.slice(9, 23)).toEqual([63, 5, 4, 3, 2, 1, 1, 2, 3, 4, 5, 4, profile.weightFactor, 2]);
      expect([profile.parameters[27], profile.parameters[30]]).toEqual([0, 291]);
      const bits = 0x1c00 | 0x2000 | 0x2;
      expect(profile.parameters[45] & bits).toBe(weightClass | 0x2);
      expect(profile.parameters[45] & ~bits).toBe(base.sourceParameters[45] & ~bits);
      expect(profile.sourceParameters).toEqual(base.sourceParameters);
      expect(profile.parameters[48]).toBe(base.sourceParameters[48]);
      expect(Object.isFrozen(profile) && Object.isFrozen(profile.parameters) && Object.isFrozen(profile.sourceParameters) && Object.isFrozen(profile.costumeIndices)).toBe(true);
      expect(createdWrestlerToProfile(record)).toEqual(profile);
    },
  );

  it("retains repaired donor movesets and recomputes capabilities after clear and swap overrides", () => {
    for (const { profile, moveset } of combatCatalog.wrestlers) {
      expect(resolveCreatedWrestlerMoveset({ donorId: profile.id, slotOverrides: {} })).toEqual(moveset);
    }
    const record = creation({ moveset: { donorId: "the-rock", slotOverrides: { 1: 290, 2: null } } });
    validateCreatedWrestler(record);
    const resolved = resolveCreatedWrestlerMoveset(record.moveset);
    expect(resolved.slots.get(1)).toMatchObject({ master: 290, filledBy: "stored" });
    expect(resolved.slots.get(2)).toBeNull();
    expect(resolved.slots.get(154)).toMatchObject({ filledBy: "fixed" });
    expect(resolved.capabilities.has(1)).toBe(true);
    expect(resolved.capabilities.has(2)).toBe(false);
    expect(resolved.continuations.size).toBeGreaterThan(0);
    expect(Object.isFrozen(resolved) && Object.isFrozen(resolved.slots.get(1))).toBe(true);
  });

  it("accepts a move whose picker metadata explicitly lists an otherwise unmatched slot", () => {
    const moveset = { donorId: "the-rock", slotOverrides: { 25: 2190 } };
    expect(resolveCreatedWrestlerMoveset(moveset).slots.get(25)?.master).toBe(2190);
  });

  it("runs light and giant boundary profiles through a real turnbuckle dive, health and damage rules", async () => {
    const fighters = [
      withProfile({ weightLb: 100, speed: 1, movementStyle: 0, reversalStyle: 0, diveReach: 0,
        standingRegen: 1, bleedingRegen: 0, bleedTendency: 0, bleedingSpiritCode: 0, submissionSkill: 0 }),
      withProfile({ weightLb: 600, speed: 3, movementStyle: 6, reversalStyle: 5, diveReach: 4,
        standingRegen: 6, bleedingRegen: 4, bleedTendency: 3, bleedingSpiritCode: 3, submissionSkill: 2 }),
    ].map(record => ({ profile: createdWrestlerToProfile(record), moveset: resolveCreatedWrestlerMoveset(record.moveset) }));
    const clips = await loadStrikeClips(fighters.map(w => w.moveset), combatCatalog, async path => {
      const data = await readFile(new URL(`../../${path}`, import.meta.url));
      return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
    });
    for (const first of [0, 1]) {
      const preview = new StrikePreview(clips, () => Array(19).fill(0), file => clipDefinition(file).placement!, clips.load);
      const bout = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
      const pads = [new VirtualPad(), new VirtualPad()];
      const [actor, target] = [fighters[first], fighters[1 - first]].map((fighter, i) => bout.addWrestler({
        ...fighter, source: pads[i], regions: preview.regions, state: 1,
        body: { position: { x: 0, y: MAT_HEIGHT, z: i * 74 }, yaw: i * 180,
          speed: fighter.profile.parameters[0] as 1 | 2 | 3, movementStyle: fighter.profile.movementStyle },
      }));
      preview.motion.initializeFocus(bout);
      const attack = actor.profile!, defence = target.profile!;
      const damage = mainHealthDamage({ baseDamage: 20, attackerJoint: 50, attackerOffense: attack.parameters[10],
        defenderDefense: defence.parameters[15], attackerSpirit: 50, defenderSpirit: 50, attackerSpecial: false });
      expect(damage.total).toBe(20);
      expect(Number.isFinite(submissionSkillBonus(attack.parameters[22], defence.parameters[22]))).toBe(true);
      expect(Number.isFinite(weightReversalMultiplier(defence.weightFactor, attack.weightFactor))).toBe(true);
      const [recordId] = combatCatalog.reversalVariants.keys();
      expect(Number.isFinite(reversalVariantOffset(5, recordId, defence.parameters[1], combatCatalog.reversalVariants))).toBe(true);
      preview.condition.applyRecordHit(target, target, actor, combatCatalog.records.get(18)!, 1, bout);
      for (let i = 0; i < 61; i++) bout.update();
      preview.condition.markBleeding(actor);
      expect(preview.condition.bleedingBonus(actor)).toBe(first === 0 ? -1 : 1);
      for (let i = 0; i < 91; i++) bout.update();
      expect(Number.isFinite(preview.condition.snapshot(actor).health)).toBe(true);
      pads[0].setInput("cDown", true);
      expect(preview.turnbuckle.climb(actor, bout, 0)).toBe(true);
      const climbLength = actor.body!.animation!.clip.length;
      for (let i = 0; i < climbLength; i++) bout.update();
      pads[0].setInput("cDown", false);
      bout.update();
      await vi.waitFor(() => expect(preview.loadingMove).toBe(false));
      bout.update();
      expect(actor.state).toBe(121);
      expect(preview.turnbuckle.activeMove(actor)?.slot).toBe(256);
      for (let i = 0; i < 60 && actor.state === 121; i++) {
        bout.update();
        expect(Object.values(actor.body!.position).every(Number.isFinite)).toBe(true);
      }
      expect(actor.state).not.toBe(121);
    }
  });
});

describe("per-save wrestler persistence", () => {
  it("serializes edits, publishes the active save reactively and keeps CAW match history after deletion", async () => {
    const factory = new IDBFactory();
    const saves = await start(factory);
    expect(saves.status.mode).toBe("persistent");
    const saveId = saves.activeSave.id;
    const record = creation();
    const published: string[] = [];
    const stop = watch(() => userWrestlerById(record.id)?.displayName, value => published.push(value ?? ""), { flush: "sync" });
    try {
      const [original, updated] = await Promise.all([
        saves.saveWrestler(record),
        saves.saveWrestler({ ...record, displayName: "Renamed", createdAt: "2025-01-01T00:00:00.000Z" }),
      ]);
      expect(original.revision).toBe(record.revision + 1);
      expect(updated).toMatchObject({ revision: original.revision + 1, updatedAt: saves.activeSave.updatedAt, createdAt: now });
      expect(published).toEqual([record.displayName, updated.displayName]);
      const bundled = await saves.saveBundledWrestlerEdit(edit());
      const updatedEdit = await saves.saveBundledWrestlerEdit({ ...bundled, displayName: "Edited Again" });
      expect(updatedEdit.revision).toBe(bundled.revision + 1);
      expect(bundledWrestlerEditById(bundled.id)).toEqual(updatedEdit);
      await saves.recordMatchResult({ ...match(updated), saveId });
      await saves.createSave("Separate roster");
      expect(userWrestlers()).toEqual([]);
      expect(bundledWrestlerEdits()).toEqual([]);
      await saves.switchSave(saveId);
      expect(userWrestlers()).toEqual([updated]);
      expect(bundledWrestlerEdits()).toEqual([updatedEdit]);
      saves.dispose();
      const reloaded = await start(factory);
      expect(reloaded.activeSave.wrestlers).toEqual([updated]);
      expect(reloaded.activeSave.bundledWrestlerEdits).toEqual([updatedEdit]);
      await reloaded.deleteWrestler(record.id);
      await reloaded.revertBundledWrestlerEdit(bundled.id);
      expect(userWrestlerById(record.id)).toBeNull();
      expect(bundledWrestlerEditById(bundled.id)).toBeNull();
      expect(reloaded.activeSave.progress.exhibition.recentMatches[0].participants[0]).toMatchObject({
        wrestlerId: record.id, displayName: updated.displayName,
      });
      expect(reloaded.activeSave.progress.exhibition.wrestlerRecords[record.id].wins).toBe(1);
      validateSave(reloaded.activeSave);
    } finally {
      stop();
    }
  });

  it("enforces the created wrestler limit inside the queue and permits updates at capacity", async () => {
    const saves = await start();
    const records = Array.from({ length: 41 }, () => creation());
    const outcomes = await Promise.allSettled(records.map(record => saves.saveWrestler(record)));
    expect(outcomes.filter(result => result.status === "fulfilled")).toHaveLength(40);
    expect(outcomes[40]).toMatchObject({ status: "rejected", reason: expect.objectContaining({ message: expect.stringContaining("40") }) });
    const revision = saves.activeSave.revision;
    await saves.saveWrestler({ ...records[0], shortName: "Updated" });
    expect(saves.activeSave.revision).toBe(revision + 1);
    expect(saves.activeSave.wrestlers).toHaveLength(40);
  });

  it.each([1, 2, 3, 4])("migrates workspace v%i to v5 while keeping database schema v2", version => {
    const { workspace } = firstWorkspace();
    const save = workspace.saves[0];
    if (version === 4) save.progress = applyMatchResult(save.progress, match()).progress;
    workspace.settings.controls = defaultPlayerMappings(defaultMapping());
    const legacy = copy(workspace) as unknown as Omit<Workspace, "schemaVersion"> & { schemaVersion: number };
    legacy.schemaVersion = version;
    const legacySave: Partial<Workspace["saves"][number]> = legacy.saves[0];
    delete legacySave.wrestlers;
    delete legacySave.bundledWrestlerEdits;
    if (version <= 3) delete legacySave.progress;
    if (version === 1) delete legacySave.images;
    const settings = version <= 2 ? { ...legacy.settings, controls: legacy.settings.controls[0] } : legacy.settings;
    expect(migrateWorkspace({ ...legacy, settings })).toEqual(workspace);
    expect(workspace.schemaVersion).toBe(5);
    expect(DATABASE_VERSION).toBe(2);
    if (version === 4) {
      expect(() => migrateWorkspace({ ...legacy, saves: workspace.saves })).toThrow("v4");
    }
  });

  it("opens a v4 workspace with an existing database connection and persists v5 on the next commit", async () => {
    const factory = new IDBFactory();
    const repository = await IndexedDbRepository.open({ factory });
    const { workspace } = firstWorkspace();
    await repository.commit(workspace, null);
    repository.close();
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open("vpg-player-data");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const { saves, ...metadata } = workspace;
      const { wrestlers: _wrestlers, bundledWrestlerEdits: _bundledEdits, ...legacySave } = saves[0];
      const progress = applyMatchResult(legacySave.progress, match()).progress;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(["metadata", "saves"], "readwrite");
        tx.objectStore("metadata").put({ ...metadata, schemaVersion: 4 }, "workspace");
        tx.objectStore("saves").put({ ...legacySave, progress });
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
      const coordinator = await start(factory);
      expect(coordinator.status.mode).toBe("persistent");
      expect(coordinator.activeSave).toMatchObject({ progress, wrestlers: [], bundledWrestlerEdits: [] });
      await coordinator.saveWrestler(creation());
      const persisted = await new Promise<Workspace>((resolve, reject) => {
        const request = db.transaction("metadata").objectStore("metadata").get("workspace");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      expect(db.version).toBe(2);
      expect(persisted.schemaVersion).toBe(5);
    } finally {
      db.close();
    }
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

    const saves = await start(factory);
    expect(saves.status.mode).toBe("persistent");
    expect(saves.activeSave.id).toBe(workspace.activeSaveId);
    expect(saves.workspace.value!.saves).toHaveLength(2);
    expect(saves.workspace.value!.saves).toEqual(expect.arrayContaining(workspace.saves));
    await saves.renameSave("Healthy save");
    await saves.switchSave(affected.id);
    await saves.renameSave("Recovered wrestler save");
    const current = await saves.snapshot();
    const archive = await encodeBackup(current);
    await expect(decodeBackup(archive)).rejects.toThrow("assignable");
    await expect(saves.saveWrestler(obsolete)).rejects.toThrow("assignable");
    await expect(saves.restore(current, { replace: true, settings: true, exportedAt: affected.updatedAt })).rejects.toThrow("assignable");
    expect(saves.activeSave.wrestlers).toEqual([obsolete]);
    const repaired = await saves.saveWrestler(record);
    const exported = await encodeBackup(await saves.snapshot());
    expect((await decodeBackup(exported)).snapshot.save.wrestlers).toEqual([repaired]);
  });
});

describe("wrestler backups", () => {
  it("restores 40 creations, 65 edits, arenas, progress and images at the Format 4 file limit and enforces capacity across mutations", async () => {
    const source = snapshot();
    source.save.wrestlers = Array.from({ length: LIMITS.wrestlers }, () => creation());
    source.save.bundledWrestlerEdits = creatorRoster.wrestlers.map(bundledWrestlerEdit);
    source.save.progress = applyMatchResult(source.save.progress, match(source.save.wrestlers[0])).progress;
    const baseArena = arenaById("raw")!;
    source.save.drafts = [{ id: "editor", editingId: null, draft: cloneArena(baseArena, "recovery", "Recovery") }];
    for (let i = 0; i < LIMITS.images; i++) {
      const bytes = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 0, 0, 0, i);
      const id = await sha256Hex(bytes);
      source.save.images.push({ id, name: `Image ${i}`, mime: "image/png", width: 1, height: 1, byteLength: bytes.length, importedAt: now });
      source.images.set(id, new Blob([bytes], { type: "image/png" }));
    }
    const arenaCount = LIMITS.entries - backupFileCount(source.save);
    for (let i = 0; i <= arenaCount; i++) {
      source.save.arenas.push(draftToJson(cloneArena(baseArena, `arena_${i}`, `Arena ${i}`)));
    }
    await expect(encodeBackup(source)).rejects.toThrow("backup entry limits");
    source.save.arenas.pop();

    const staged = await decodeBackup(await encodeBackup(source));
    expect(staged.manifest).toMatchObject({ formatVersion: 4, components: { wrestlers: 1, progress: 1, images: 1 } });
    expect(staged.manifest.entries).toHaveLength(LIMITS.entries - 1);
    const inventory = staged.manifest.entries.filter(entry => entry.component === "wrestlers");
    expect(inventory).toHaveLength(105);
    expect(inventory).toContainEqual(expect.objectContaining({ path: `data/characters/wrestlers/${source.save.wrestlers[0].id}.json`, schemaVersion: 1 }));
    expect(inventory).toContainEqual(expect.objectContaining({ path: "data/characters/edits/steve-austin.json", schemaVersion: 1 }));
    expect(staged.snapshot.save).toEqual(source.save);

    const saves = await start();
    await saves.restore(staged.snapshot, { replace: false, settings: true, exportedAt: staged.manifest.exportedAt });
    expect(userWrestlers()).toEqual(source.save.wrestlers);
    expect(bundledWrestlerEdits()).toEqual(source.save.bundledWrestlerEdits);
    expect(saves.activeSave.progress).toEqual(source.save.progress);
    expect(await saves.readImages(source.save.images.map(image => image.id))).toEqual(source.images);

    const originalId = saves.activeSave.id;
    await saves.restore(staged.snapshot, { replace: true, settings: false, exportedAt: staged.manifest.exportedAt });
    expect(saves.activeSave.id).toBe(originalId);
    expect(saves.activeSave.wrestlers).toEqual(source.save.wrestlers);
    expect(saves.activeSave.bundledWrestlerEdits).toEqual(source.save.bundledWrestlerEdits);

    await expect(saves.saveWrestler(createdWrestler())).rejects.toThrow("40 wrestler records");
    const extra = draftToJson(cloneArena(baseArena, "extra_arena", "Extra arena"));
    const cap = /256-file backup limit/;
    await expect(saves.putArena(extra)).rejects.toThrow(cap);
    saves.draftChanged(saves.activeSave.id, null);
    await saves.flush();
    await saves.putArena(extra);
    expect(() => saves.draftChanged(saves.activeSave.id, {
      id: "editor", editingId: null, draft: cloneArena(extra, extra.id, extra.displayName),
    })).toThrow(cap);
    await saves.deleteWrestler(source.save.wrestlers[0].id);
    await saves.putArena({ ...extra, id: "extra_arena_2", displayName: "Extra arena 2" });
    await expect(saves.saveWrestler(createdWrestler())).rejects.toThrow(cap);
    const { name: imageName, importedAt: _importedAt, ...info } = source.save.images[0];
    await saves.deleteImage(info.id);
    await saves.putArena({ ...extra, id: "another_arena", displayName: "Another arena" });
    await expect(saves.importImage({ info, blob: source.images.get(info.id)! }, imageName)).rejects.toThrow(cap);
    expect(backupFileCount(saves.activeSave)).toBe(LIMITS.entries);
    expect((await decodeBackup(await encodeBackup(await saves.snapshot()))).manifest.entries).toHaveLength(LIMITS.entries - 1);
  });

  it.each(["path", "id", "source", "donor", "combatProfile", "moveset"] as const)(
    "rejects a tampered wrestler %s before changing the active save", async field => {
      const source = snapshot();
      const wrestler = creation();
      source.save.wrestlers = [wrestler];
      const zip = await JSZip.loadAsync(await encodeBackup(source));
      const manifest = JSON.parse(await zip.file("save.json")!.async("string")) as BackupManifest;
      const entry = manifest.entries.find(entry => entry.component === "wrestlers")!;
      const invalid = {
        ...wrestler,
        ...(field === "id" ? { id: newWrestlerId() } : {}),
        ...(field === "source" ? { source: "bundled_edit" } : {}),
        ...(field === "donor" ? { moveset: { ...wrestler.moveset, donorId: "missing" } } : {}),
        ...(field === "combatProfile" ? { combatProfile: { ...wrestler.combatProfile, weightLb: 99 } } : {}),
        ...(field === "moveset" ? { moveset: { ...wrestler.moveset, slotOverrides: { 65: null } } } : {}),
      };
      if (field === "path") {
        zip.remove(entry.path);
        entry.path = entry.path.replace("/wrestlers/", "/unknown/");
      }
      const payload = new TextEncoder().encode(JSON.stringify(invalid));
      entry.byteLength = payload.length;
      zip.file(entry.path, payload, { createFolders: false });
      zip.file("save.json", JSON.stringify(manifest), { createFolders: false });
      const saves = await start();
      const existing = await saves.saveWrestler(creation());
      const before = await saves.snapshot();
      await expect(decodeBackup(await zip.generateAsync({ type: "uint8array" }))).rejects.toThrow(
        field === "path" ? /manifest/ : field === "donor" ? /Unknown reference moveset donor/ : /mismatch|wrestler|weightLb|assignable/i,
      );
      if (field === "moveset") {
        await expect(saves.restore({ ...source, save: { ...source.save, wrestlers: [invalid as CreatedWrestlerRecord] } },
          { replace: true, settings: true, exportedAt: now })).rejects.toThrow("assignable");
      }
      expect(await saves.snapshot()).toEqual(before);
      expect(userWrestlers()).toEqual([existing]);
    },
  );
});
