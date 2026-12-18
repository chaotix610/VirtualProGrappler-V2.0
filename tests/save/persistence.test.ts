/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/save/persistence.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { IDBFactory, IDBDatabase } from "fake-indexeddb";
import creatorRoster from "../../assets/characters/creator/roster.json";
import { IndexedDbRepository, type SaveRepository } from "../../src/data/save/repository";
import { SaveCoordinator } from "../../src/data/save/coordinator";
import { firstWorkspace, defaultSettings } from "../../src/data/save/migrations";
import { DATABASE_VERSION, LIMITS, backupFileCount, copy, type StoredImage, type Workspace } from "../../src/data/save/types";
import { validateArena, validateSettings, validateRecovery, validateWorkspace } from "../../src/data/save/validation";
import { arenaById, availableArenas, publishUserArenas } from "../../src/data/arenas";
import { cloneArena, draftToJson } from "../../src/data/arenaDraft";
import { ringGeometry, ringGeometryForArena } from "../../src/data/combat/movement";
import { bundledWrestlerEdit, createdWrestler } from "../wrestlerFixture";

const custom = () => draftToJson(cloneArena(arenaById("raw")!, "my_arena", "My Arena"));
const draft = () => ({ id: "editor" as const, editingId: null, draft: cloneArena(arenaById("raw")!, "unfinished", "Unfinished") });
const coordinators: SaveCoordinator[] = [];
const repositories: SaveRepository[] = [];
afterEach(() => { coordinators.forEach((c) => c.dispose()); repositories.forEach((r) => r.close()); publishUserArenas([]); });

class MemoryRepository implements SaveRepository {
  value: Workspace | null = null;
  images = new Map<string, Blob>();
  fail = false;
  gate: Promise<void> | null = null;
  writes = 0;
  async load() { return copy(this.value); }
  async commit(value: Workspace, revision: number | null, images: readonly StoredImage[] = []) {
    if (this.gate) await this.gate;
    if (this.fail) throw new Error("Quota exceeded");
    if ((this.value?.revision ?? null) !== revision) throw new Error("Stale revision");
    this.value = copy(value); this.writes++;
    for (const image of images) this.images.set(image.id, image.blob);
  }
  async readImages(ids: readonly string[]) { return new Map(ids.map((id) => [id, this.images.get(id)!])); }
  close() {}
}
function coordinator(repository = new MemoryRepository(), writer = true, legacy?: Map<string, string>) {
  const c = new SaveCoordinator({ openRepository: async () => repository, acquireWriter: async () => writer ? { release() {} } : null, legacyStorage: () => ({ getItem: (key) => legacy?.get(key) ?? null }), debounceMs: 60_000 });
  coordinators.push(c);
  return { c, repository };
}

describe("IndexedDB save transactions", () => {
  it.each(["fixture", "brick", "post"] as const)("loads legacy arenas and round-trips a %s post override", async posts => {
    const repository = await IndexedDbRepository.open({ factory: new IDBFactory() }); repositories.push(repository);
    const { workspace } = firstWorkspace();
    const legacy = custom();
    const staged = { ...cloneArena(legacy, "brick_arena", "Brick Arena"),
      collision: { barricade: "brick", posts } as const };
    workspace.saves[0].arenas.push(legacy, draftToJson(staged));
    workspace.saves[0].drafts.push({ ...draft(), draft: staged });
    validateWorkspace(workspace);
    await repository.commit(workspace, null);
    const loaded = (await repository.load())!;
    expect(loaded.schemaVersion).toBe(workspace.schemaVersion);
    const [old, arena] = loaded.saves[0].arenas;
    expect(ringGeometryForArena(old.collision)).toBe(ringGeometry);
    expect(ringGeometryForArena(old.collision).ringside!.posts.every(post => post.collision === "post")).toBe(true);
    expect(arena.collision).toEqual(staged.collision);
    expect(loaded.saves[0].drafts[0].draft.collision).toEqual(staged.collision);
    const geometry = ringGeometryForArena(arena.collision);
    expect(geometry.ringside!.walls.filter(wall => wall.collision === "brick").length).toBeGreaterThan(0);
    expect(geometry.ringside!.walls.filter(wall => wall.collision === "brick").every(wall => wall.type === 8 && wall.flags !== 0x1d9)).toBe(true);
    expect(geometry.ringside!.posts.every(post => post.collision === posts)).toBe(true);
    expect(geometry.walls).toBe(ringGeometry.walls);
    expect(() => validateArena({ ...arena, collision: { barricade: "invalid" } })).toThrow("Arena");
    expect(() => validateArena({ ...arena, collision: { barricade: "post" } })).toThrow("Arena");
  });

  it("creates a workspace, reloads it and rejects stale writes", async () => {
    const factory = new IDBFactory();
    const repository = await IndexedDbRepository.open({ factory }); repositories.push(repository);
    expect(await repository.load()).toBeNull();
    const { workspace } = firstWorkspace();
    await repository.commit(workspace, null);
    const other = await IndexedDbRepository.open({ factory }); repositories.push(other);
    const loaded = await other.load();
    expect(loaded).toEqual(workspace);
    expect(loaded).toMatchObject({ schemaVersion: 5, saves: [{ wrestlers: [], bundledWrestlerEdits: [] }] });
    const updated = copy(workspace); updated.revision++;
    await repository.commit(updated, workspace.revision);
    await expect(other.commit(updated, workspace.revision)).rejects.toThrow("Another tab");
    expect(await other.load()).toEqual(updated);
  });

  it("retains the last committed state after an aborted transaction", async () => {
    const repository = await IndexedDbRepository.open({ factory: new IDBFactory() }); repositories.push(repository);
    const { workspace } = firstWorkspace(); await repository.commit(workspace, null);
    const real = IDBDatabase.prototype.transaction;
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementationOnce(function (this: IDBDatabase, ...args: Parameters<typeof real>) {
      const tx = real.apply(this, args);
      queueMicrotask(() => tx.abort());
      return tx;
    });
    const changed = copy(workspace); changed.revision++; changed.settings.audio.volume = .9;
    await expect(repository.commit(changed, workspace.revision)).rejects.toThrow("aborted");
    expect(await repository.load()).toEqual(workspace);
  });

  it("reports blocked upgrades and does not create stores after the blocker closes", async () => {
    const factory = new IDBFactory();
    const blocker = await new Promise<IDBDatabase>((resolve) => { const req = factory.open("blocked", 1); req.onsuccess = () => resolve(req.result); });
    const upgradedFactory = Object.create(factory) as IDBFactory;
    upgradedFactory.open = (name, version) => factory.open(name, (version ?? 1) + 1);
    await expect(IndexedDbRepository.open({ factory: upgradedFactory, name: "blocked" })).rejects.toThrow("blocked");
    blocker.close();
    const unchanged = await new Promise<IDBDatabase>((resolve) => { const req = factory.open("blocked", 1); req.onsuccess = () => resolve(req.result); });
    expect(unchanged.objectStoreNames.length).toBe(0); unchanged.close();
    const old = await new Promise<IDBDatabase>((resolve) => { const req = factory.open("future", DATABASE_VERSION + 1); req.onsuccess = () => resolve(req.result); });
    old.close();
    await expect(IndexedDbRepository.open({ factory, name: "future" })).rejects.toThrow();
  });
});

describe("settings migration and save validation", () => {
  it("keeps intentional unbindings, gives overrides ownership and removes duplicate inputs", () => {
    const legacy = new Map([
      ["vpg-control-mappings", JSON.stringify({ bindings: { a: ["ArrowUp", "ArrowUp", 42], b: [] } })],
      ["vpg-audio", JSON.stringify({ muted: true, volume: 2 })],
    ]);
    const { workspace } = firstWorkspace({ getItem: (key) => legacy.get(key) ?? null });
    expect(workspace.settings.controls[0].bindings.a).toEqual(["ArrowUp"]);
    expect(workspace.settings.controls[0].bindings.b).toEqual([]);
    expect(workspace.settings.controls[0].bindings.controlStickUp).toEqual(["gamepad:axis:1:negative"]);
    expect(workspace.settings.audio).toEqual({ muted: true, volume: 1 });
    expect(legacy.size).toBe(2);
    validateWorkspace(workspace);
  });

  it("recovers defaults without deleting corrupt legacy JSON", () => {
    const first = firstWorkspace({ getItem: () => "{invalid" });
    expect(first.warnings).toHaveLength(2);
    expect(first.workspace.settings).toEqual(defaultSettings());
  });

  it("rejects conflicting settings and unsupported components", () => {
    const settings = defaultSettings(); settings.controls[0].bindings.a = ["ArrowUp"];
    expect(() => validateSettings(settings)).toThrow("more than once");
    const { workspace } = firstWorkspace();
    expect(() => validateWorkspace({ ...workspace, futureWrestlers: [] })).toThrow();
  });

  it("recovers incomplete identities but rejects invalid draft resources", () => {
    const recovery = draft(); recovery.draft.id = "INVALID ID"; recovery.draft.displayName = "";
    expect(() => validateRecovery(recovery)).not.toThrow();
    recovery.draft.stage = "missing";
    expect(() => validateRecovery(recovery)).toThrow("Unknown stage");
  });
});

describe("ordered save coordinator", () => {
  it.each(["free space", "delete the save", "replace the save"] as const)("handles a late recovery draft at capacity when you %s", async action => {
    const { c, repository } = coordinator();
    const { workspace } = firstWorkspace();
    const save = workspace.saves[0];
    const base = arenaById("raw")!;
    save.arenas = Array.from({ length: LIMITS.arenas - 1 }, (_, i) =>
      draftToJson(cloneArena(base, `arena_${i}`, `Arena ${i}`)));
    save.wrestlers = Array.from({ length: LIMITS.wrestlers }, () => createdWrestler());
    save.bundledWrestlerEdits = creatorRoster.wrestlers.map(bundledWrestlerEdit);
    save.drafts = [draft()];
    const imageCount = LIMITS.entries - backupFileCount(save);
    for (let i = 0; i < imageCount; i++) {
      const id = i.toString(16).padStart(64, "0");
      save.images.push({ id, name: `Image ${i}`, importedAt: save.createdAt, mime: "image/png", width: 1, height: 1, byteLength: 1 });
      repository.images.set(id, new Blob(["x"], { type: "image/png" }));
    }
    repository.value = workspace;
    await c.start();
    expect(backupFileCount(c.activeSave)).toBe(LIMITS.entries);

    const gate = Promise.withResolvers<void>();
    repository.gate = gate.promise;
    const commits = vi.spyOn(repository, "commit");
    const saving = c.putArena(draftToJson(save.drafts[0].draft));
    await vi.waitFor(() => expect(commits).toHaveBeenCalledTimes(1));
    const late = draft();
    late.draft.displayName = "Latest draft";
    c.draftChanged(save.id, late);
    gate.resolve();
    await saving;

    await expect(c.flush()).rejects.toThrow("Arena draft recovery is waiting for space");
    await expect(c.renameSave("Still writable")).resolves.toBeUndefined();
    expect(c.activeSave.name).toBe("Still writable");
    expect(c.status.unsaved).toBe(true);
    expect(c.status.error).toContain("Arena draft recovery is waiting for space");
    const snapshot = await c.snapshot(true);
    expect(backupFileCount(snapshot.save)).toBe(LIMITS.entries);
    expect(snapshot.save.drafts).toEqual([]);

    if (action === "free space") {
      await c.deleteArena(save.arenas[0].id);
    } else if (action === "delete the save") {
      await c.createSave("Another save");
      await c.deleteSave(save.id);
    } else {
      const spare = firstWorkspace().workspace;
      await c.restore({ save: spare.saves[0], settings: spare.settings, settingsRevision: 0, images: new Map() }, {
        replace: true, settings: false, exportedAt: spare.saves[0].updatedAt,
      });
    }
    await c.flush();
    expect(c.activeSave.drafts).toEqual(action === "free space" ? [late] : []);
    expect(backupFileCount(c.activeSave)).toBe(action === "free space" ? LIMITS.entries : 10);
    expect(c.status.unsaved).toBe(false);
  });

  it("initializes once and does not reapply legacy settings over database values", async () => {
    const legacy = new Map([["vpg-audio", '{"volume":0.8}']]);
    const { c, repository } = coordinator(undefined, true, legacy);
    await Promise.all([c.start(), c.start()]);
    expect(repository.writes).toBe(1);
    expect(c.activeSave.name).toBe("My Save");
    c.settingsChanged({ ...c.effectiveSettings, audio: { muted: false, volume: .2 } }); await c.flush();
    const reload = coordinator(repository, true, legacy).c; await reload.start();
    expect(reload.effectiveSettings.audio.volume).toBe(.2);
  });

  it("retries a failed first migration and preserves legacy input", async () => {
    const { c, repository } = coordinator(); repository.fail = true; await c.start();
    expect(c.status.mode).toBe("temporary"); expect(repository.value).toBeNull();
    repository.fail = false; const next = coordinator(repository).c; await next.start();
    expect(next.status.mode).toBe("persistent");
  });

  it("coalesces edits and saves a pending draft to its original save before switching", async () => {
    const { c, repository } = coordinator(); await c.start();
    const original = c.activeSave.id;
    c.settingsChanged({ ...c.effectiveSettings, audio: { muted: true, volume: .1 } });
    c.settingsChanged({ ...c.effectiveSettings, audio: { muted: false, volume: .7 } });
    c.draftChanged(original, draft());
    await c.createSave("Other"); const other = c.activeSave.id;
    expect(repository.writes).toBe(2);
    expect(c.workspace.value!.saves.find((save) => save.id === original)!.drafts).toHaveLength(1);
    expect(c.activeSave.drafts).toHaveLength(0);
    await c.switchSave(original);
    expect(c.effectiveSettings.audio.volume).toBe(.7);
    expect(c.activeSave.id).not.toBe(other);
  });

  it("serializes queued writes and retains a newer settings edit arriving during a commit", async () => {
    const { c, repository } = coordinator(); await c.start();
    let release!: () => void; repository.gate = new Promise<void>((resolve) => { release = resolve; });
    const initial = c.effectiveSettings.controls;
    const p2 = copy(initial);
    p2[1].bindings.a = ["gamepad:button:3"];
    c.settingsChanged({ ...c.effectiveSettings, controls: p2, audio: { muted: false, volume: .2 } });
    const flush = c.flush();
    await vi.waitFor(() => expect(c.status.pending).toBe(1));
    const p1AndP2 = copy(c.effectiveSettings.controls);
    p1AndP2[0].bindings.a = ["KeyU", "gamepad:button:0"];
    c.settingsChanged({ ...c.effectiveSettings, controls: p1AndP2 });
    c.settingsChanged({ ...c.effectiveSettings, audio: { muted: false, volume: .9 } });
    const create = c.createSave("Queued");
    release(); await Promise.all([flush, create]); await c.flush();
    expect(repository.value!.settings.audio.volume).toBe(.9);
    expect(repository.value!.settings.controls).toEqual(p1AndP2);
    const reloaded = coordinator(repository).c;
    await reloaded.start();
    expect(reloaded.effectiveSettings.controls[1].bindings.a).toEqual(["gamepad:button:3"]);
    expect(reloaded.effectiveSettings.controls[2]).toEqual(initial[2]);
    expect(c.status.unsaved).toBe(false);
    expect(c.activeSave.name).toBe("Queued");
  });

  it("keeps failed autosaves for retry and offers a valid export of current memory", async () => {
    const { c, repository } = coordinator(); await c.start();
    repository.fail = true;
    c.settingsChanged({ ...c.effectiveSettings, audio: { muted: true, volume: .4 } });
    await expect(c.flush()).rejects.toThrow("Quota");
    expect(repository.value!.settings.audio.muted).toBe(false);
    expect(c.status.unsaved).toBe(true);
    expect((await c.snapshot(true)).settings.audio.muted).toBe(true);
    repository.fail = false; await c.flush();
    expect(repository.value!.settings.audio.muted).toBe(true);
    expect(c.status.error).toBe("");
  });

  it("does not publish an arena when its transaction fails", async () => {
    const { c, repository } = coordinator(); await c.start(); repository.fail = true;
    await expect(c.putArena(custom())).rejects.toThrow("Quota");
    expect(c.activeSave.arenas).toHaveLength(0);
  });

  it("deletes a custom arena and its recovery draft atomically while leaving bundled content intact", async () => {
    const { c, repository } = coordinator(); await c.start(); await c.putArena(custom());
    publishUserArenas(c.activeSave.arenas);
    expect(availableArenas().some((arena) => arena.id === "my_arena")).toBe(true);
    expect(arenaById("raw")).not.toBeNull();

    const editing = draft();
    c.draftChanged(c.activeSave.id, { ...editing, editingId: "my_arena", draft: { ...editing.draft, id: "my_arena" } });
    await c.flush();
    const before = copy(c.activeSave);
    expect(before.drafts).toHaveLength(1);
    repository.fail = true;
    await expect(c.deleteArena("my_arena")).rejects.toThrow("Quota");
    expect(c.activeSave).toEqual(before);

    repository.fail = false;
    await c.deleteArena("my_arena"); publishUserArenas(c.activeSave.arenas);
    expect(c.activeSave.drafts).toEqual([]);
    expect(arenaById("my_arena")).toBeNull(); expect(arenaById("raw")).not.toBeNull();
  });

  it("restores atomically with optional settings and preserves replacement creation time and progress", async () => {
    const { c, repository } = coordinator(); await c.start(); await c.putArena(custom());
    await c.recordMatchResult({
      saveId: c.activeSave.id,
      runId: "22222222-2222-4222-8222-222222222222",
      mode: "exhibition_singles",
      completedAt: "2026-11-28T12:00:00.000Z",
      arenaId: "my_arena",
      arenaDisplayName: "My Arena",
      participants: [
        { slot: 0, wrestlerId: "steve-austin", wrestlerSource: "bundled", displayName: "STEVE AUSTIN", control: "human", cpuDifficulty: null },
        { slot: 1, wrestlerId: "aki-man", wrestlerSource: "bundled", displayName: "AKI MAN", control: "cpu", cpuDifficulty: "normal" },
      ],
      rules: { pinfall: true, submission: true, countOut: { enabled: true, limit: 10 }, ko: false, timeLimitMinutes: null, ropeBreak: true },
      result: { kind: "pinfall", winner: 0, loser: 1, drawReason: null, tick: 420, elapsedActiveTicks: 390 },
    });
    const snapshot = await c.snapshot();
    const created = c.activeSave.createdAt;
    await c.createSave("Destination"); const destination = c.activeSave.id;
    const localControls = copy(c.effectiveSettings.controls);
    localControls[1].bindings.a = ["gamepad:button:2"];
    c.settingsChanged({ ...c.effectiveSettings, controls: localControls, audio: { muted: true, volume: .6 } }); await c.flush();
    repository.fail = true;
    await expect(c.restore(snapshot, { replace: true, settings: true, exportedAt: created })).rejects.toThrow();
    expect(c.activeSave.id).toBe(destination); expect(c.activeSave.arenas).toHaveLength(0); expect(c.activeSave.progress.exhibition.summary.totalMatches).toBe(0); expect(c.effectiveSettings.audio.muted).toBe(true);
    repository.fail = false;
    await c.restore(snapshot, { replace: true, settings: false, exportedAt: created });
    expect(c.activeSave.id).toBe(destination); expect(c.activeSave.arenas).toHaveLength(1); expect(c.activeSave.progress.exhibition.summary.totalMatches).toBe(1); expect(c.effectiveSettings.audio.muted).toBe(true);
    expect(c.effectiveSettings.controls).toEqual(localControls);
    const replacementCreated = c.activeSave.createdAt;
    await c.restore(snapshot, { replace: true, settings: true, exportedAt: created });
    expect(c.activeSave.createdAt).toBe(replacementCreated); expect(c.activeSave.progress.exhibition.summary.totalMatches).toBe(1); expect(c.effectiveSettings.audio.muted).toBe(false);
    expect(c.effectiveSettings.controls).toEqual(snapshot.settings.controls);
    await c.restore(snapshot, { replace: false, settings: false, exportedAt: created });
    expect(c.activeSave.id).not.toBe(snapshot.save.id); expect(c.activeSave.source?.id).toBe(snapshot.save.id);
    expect(c.activeSave.progress).toEqual(snapshot.save.progress);
  });

  it("records export attempts without changing content revisions and tracks global changes", async () => {
    const { c } = coordinator(); await c.start();
    const snapshot = await c.snapshot(); await c.recordBackupAttempt(snapshot, new Date().toISOString());
    expect(c.activeSave.revision).toBe(snapshot.save.revision); expect(c.needsBackup).toBe(false);
    c.settingsChanged({ ...c.effectiveSettings, audio: { muted: true, volume: .5 } });
    expect(c.needsBackup).toBe(true); await c.flush(); expect(c.needsBackup).toBe(true);
  });

  it("uses an exportable temporary session when another tab holds the writer lock", async () => {
    const { c, repository } = coordinator(undefined, false); await c.start(); await c.putArena(custom());
    expect(c.status.mode).toBe("temporary"); expect(repository.writes).toBe(0);
    expect((await c.snapshot()).save.arenas).toHaveLength(1);
  });
});
