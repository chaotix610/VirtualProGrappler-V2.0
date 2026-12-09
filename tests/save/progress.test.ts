/**
 * Executable design note. Teaching focus: the smallest fixtures and assertions
 * that document S5-alpha Exhibition progress, unlockables, idempotency, pruning,
 * and schema validation invariants.
 * File: tests/save/progress.test.ts
 */
import Ajv2020 from "ajv/dist/2020.js";
import { afterEach, describe, expect, it } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import arenaSchema from "#data/schemas/arenas.schema.json";
import controlsSchema from "#data/schemas/control-mappings.schema.json";
import playerControlsSchema from "#data/schemas/player-control-mappings.schema.json";
import progressV1Schema from "#data/schemas/progress-v1.schema.json";
import unlockablesV1Schema from "#data/schemas/unlockables-v1.schema.json";
import saveV2Schema from "#data/schemas/save-v2.schema.json";
import saveV3Schema from "#data/schemas/save-v3.schema.json";
import saveV4Schema from "#data/schemas/save-v4.schema.json";
import saveV5Schema from "#data/schemas/save-v5.schema.json";
import wrestlerV1Schema from "#data/schemas/wrestler-v1.schema.json";
import backupV2Schema from "#data/schemas/backup-v2.schema.json";
import backupV2ControlsV2Schema from "#data/schemas/backup-v2-controls-v2.schema.json";
import backupV4Schema from "#data/schemas/backup-v4.schema.json";
import type { CpuDifficulty } from "../../src/game/combat/cpu/types";
import type { MatchResult, MatchRules } from "../../src/game/combat/director/types";
import {
  PROGRESS_LIMITS,
  applyMatchResult,
  emptyProgress,
  isMatchCommitEligible,
  validateMatchCompletionRequest,
  validateProgress,
  validateUnlockables,
  type MatchCompletionCommitRequest,
  type MatchParticipantRecord,
  type MatchRecord,
  type ProgressRecord,
} from "../../src/data/save/progress";
import { decodeBackup, encodeBackup } from "../../src/data/save/archive";
import { SaveCoordinator } from "../../src/data/save/coordinator";
import { firstWorkspace } from "../../src/data/save/migrations";
import { IndexedDbRepository, type SaveRepository } from "../../src/data/save/repository";
import { COMPONENTS, FORMAT_VERSION, LIMITS, WORKSPACE_VERSION, copy, type StoredImage, type Workspace } from "../../src/data/save/types";
import { createdWrestler } from "../wrestlerFixture";

const BASE_RULES: MatchRules = {
  pinfall: true,
  submission: true,
  countOut: { enabled: true, limit: 10 },
  ko: true,
  timeLimitMinutes: 15,
  ropeBreak: true,
};

function participant(
  slot: 0 | 1,
  overrides: Partial<MatchParticipantRecord> = {},
): MatchParticipantRecord {
  const isCpu = (overrides.control ?? (slot === 0 ? "human" : "cpu")) === "cpu";
  return {
    slot,
    wrestlerId: slot === 0 ? "steve-austin" : "aki-man",
    wrestlerSource: "bundled",
    displayName: slot === 0 ? "STEVE AUSTIN" : "AKI MAN",
    control: isCpu ? "cpu" : "human",
    cpuDifficulty: isCpu ? "normal" : null,
    ...overrides,
  };
}

function makeMatch(overrides: Partial<MatchRecord> = {}): MatchRecord {
  return {
    runId: crypto.randomUUID(),
    mode: "exhibition_singles",
    completedAt: "2026-11-28T12:00:00.000Z",
    arenaId: "raw",
    arenaDisplayName: "RAW is WAR",
    participants: [participant(0), participant(1)],
    rules: copy(BASE_RULES),
    result: {
      kind: "pinfall",
      winner: 0,
      loser: 1,
      drawReason: null,
      tick: 930,
      elapsedActiveTicks: 900,
    },
    ...overrides,
  };
}

function makeRequest(saveId: string, overrides: Partial<MatchCompletionCommitRequest> = {}): MatchCompletionCommitRequest {
  const base = makeMatch(overrides);
  return {
    saveId,
    ...base,
    ...(overrides.phase !== undefined ? { phase: overrides.phase } : {}),
    ...(overrides.halt !== undefined ? { halt: overrides.halt } : {}),
  };
}

function isoAtSecond(offsetSeconds: number): string {
  return new Date(Date.UTC(2026, 0, 1, 0, 0, offsetSeconds)).toISOString();
}

function cawId(index: number): string {
  const hex = index.toString(16).padStart(12, "0");
  return `caw_00000000-0000-4000-8000-${hex}`;
}

class MemoryRepository implements SaveRepository {
  value: Workspace | null = null;
  images = new Map<string, Blob>();
  fail = false;
  writes = 0;
  async load() { return copy(this.value); }
  async commit(value: Workspace, revision: number | null, images: readonly StoredImage[] = []) {
    if (this.fail) throw new Error("Quota exceeded");
    if ((this.value?.revision ?? null) !== revision) throw new Error("Stale revision");
    this.value = copy(value);
    this.writes++;
    for (const image of images) this.images.set(image.id, image.blob);
  }
  async readImages(ids: readonly string[]) { return new Map(ids.map((id) => [id, this.images.get(id)!])); }
  close() {}
}

const coordinators: SaveCoordinator[] = [];
const repositories: SaveRepository[] = [];
afterEach(() => {
  coordinators.forEach((c) => c.dispose());
  repositories.forEach((r) => r.close());
  coordinators.length = 0;
  repositories.length = 0;
});

function createCoordinator(repository: SaveRepository = new MemoryRepository(), writer = true) {
  const c = new SaveCoordinator({
    openRepository: async () => repository,
    acquireWriter: async () => (writer ? { release() {} } : null),
    legacyStorage: () => null,
    debounceMs: 60_000,
  });
  coordinators.push(c);
  return c;
}

describe("S5-alpha JSON schemas (Ajv 2020)", () => {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  ajv.addFormat("date-time", {
    type: "string",
    validate: (v: string) =>
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v,
  });
  ajv
    .addSchema(arenaSchema)
    .addSchema(controlsSchema)
    .addSchema(playerControlsSchema)
    .addSchema(progressV1Schema)
    .addSchema(unlockablesV1Schema)
    .addSchema(saveV2Schema)
    .addSchema(saveV3Schema)
    .addSchema(saveV4Schema)
    .addSchema(wrestlerV1Schema)
    .addSchema(saveV5Schema)
    .addSchema(backupV2Schema)
    .addSchema(backupV2ControlsV2Schema)
    .addSchema(backupV4Schema);

  it("compiles and validates progress-v1, unlockables-v1, save-v5, and backup-v4 schemas", async () => {
    const checkProgress = ajv.getSchema(progressV1Schema.$id)!;
    const checkUnlockables = ajv.getSchema(unlockablesV1Schema.$id)!;
    const checkSaveV5 = ajv.getSchema(saveV5Schema.$id)!;
    const checkBackupV4 = ajv.getSchema(backupV4Schema.$id)!;

    const { workspace } = firstWorkspace();
    expect(workspace.schemaVersion).toBe(WORKSPACE_VERSION);
    expect(checkSaveV5(workspace), JSON.stringify(checkSaveV5.errors)).toBe(true);

    const applied = applyMatchResult(emptyProgress(), makeMatch()).progress;
    const { unlockables, ...progressPayload } = applied;
    expect(checkProgress(progressPayload), JSON.stringify(checkProgress.errors)).toBe(true);
    expect(checkUnlockables(unlockables), JSON.stringify(checkUnlockables.errors)).toBe(true);

    const populatedUnlockables = {
      unlockedIds: ["arena:budokan", "wrestler:secret_boss"],
      grants: [
        { id: "arena:budokan", unlockedAt: "2026-11-28T12:00:00.000Z", sourceMode: "exhibition_singles" as const, sourceRunId: applied.exhibition.recentMatches[0].runId },
        { id: "wrestler:secret_boss", unlockedAt: "2026-11-28T12:05:00.000Z", sourceMode: "manual" as const, sourceRunId: null },
      ],
    };
    expect(checkUnlockables(populatedUnlockables), JSON.stringify(checkUnlockables.errors)).toBe(true);

    workspace.saves[0].progress = { ...applied, unlockables: populatedUnlockables };
    expect(checkSaveV5(workspace), JSON.stringify(checkSaveV5.errors)).toBe(true);

    const encoded = await encodeBackup({ save: workspace.saves[0], settings: workspace.settings, settingsRevision: 0, images: new Map() });
    const { manifest } = await decodeBackup(encoded);
    expect(manifest.formatVersion).toBe(FORMAT_VERSION);
    expect(manifest.components).toEqual(COMPONENTS);
    expect(checkBackupV4(manifest), JSON.stringify(checkBackupV4.errors)).toBe(true);

    // Reject additional properties & invalid reserved versions across all four schemas.
    expect(checkProgress({ ...progressPayload, currency: 5 })).toBe(false);
    expect(checkProgress({ ...progressPayload, extra: true })).toBe(false);
    expect(checkUnlockables({ ...populatedUnlockables, unlockedIds: ["bad-no-namespace"] })).toBe(false);
    expect(checkSaveV5({ ...workspace, schemaVersion: 3 })).toBe(false);
    expect(checkSaveV5({ ...workspace, schemaVersion: 6 })).toBe(false);
    expect(checkBackupV4({ ...manifest, formatVersion: 5 })).toBe(false);
    expect(checkBackupV4({ ...manifest, components: { ...manifest.components, progress: 2 } })).toBe(false);
  });
});

describe("Exhibition progress accounting (applyMatchResult)", () => {
  it("tracks all 5 MatchFinish kinds and all 3 DrawReason values", () => {
    const cases: { name: string; result: MatchResult }[] = [
      { name: "pinfall", result: { kind: "pinfall", winner: 0, loser: 1, drawReason: null, tick: 100, elapsedActiveTicks: 100 } },
      { name: "submission", result: { kind: "submission", winner: 1, loser: 0, drawReason: null, tick: 200, elapsedActiveTicks: 150 } },
      { name: "ko win", result: { kind: "ko", winner: 0, loser: 1, drawReason: null, tick: 300, elapsedActiveTicks: 250 } },
      { name: "double ko draw", result: { kind: "ko", winner: null, loser: null, drawReason: "double_ko", tick: 400, elapsedActiveTicks: 300 } },
      { name: "count_out win", result: { kind: "count_out", winner: 1, loser: 0, drawReason: null, tick: 500, elapsedActiveTicks: 350 } },
      { name: "double count_out draw", result: { kind: "count_out", winner: null, loser: null, drawReason: "double_count_out", tick: 600, elapsedActiveTicks: 400 } },
      { name: "time_limit draw", result: { kind: "time_limit", winner: null, loser: null, drawReason: "time_limit", tick: 27000, elapsedActiveTicks: 27000 } },
    ];

    let progress = emptyProgress();
    cases.forEach((entry, index) => {
      const outcome = applyMatchResult(progress, makeMatch({
        completedAt: isoAtSecond(index + 1),
        result: entry.result,
      }));
      expect(outcome.applied).toBe(true);
      expect(outcome.duplicate).toBe(false);
      progress = outcome.progress;
    });

    const { summary } = progress.exhibition;
    expect(summary.totalMatches).toBe(7);
    expect(summary.decisiveMatches).toBe(4);
    expect(summary.draws).toBe(3);
    expect(summary.totalActiveTicks).toBe(100 + 150 + 250 + 300 + 350 + 400 + 27000);
    expect(summary.byFinish).toEqual({ pinfall: 1, submission: 1, ko: 2, count_out: 2, time_limit: 1 });
    expect(summary.byDrawReason).toEqual({ double_count_out: 1, double_ko: 1, time_limit: 1 });
    validateProgress(progress);
  });

  it("tracks 1P vs CPU wins/losses/draws, win streaks, and all 3 difficulties (including human in slot 1)", () => {
    let progress = emptyProgress();
    const sequence: Array<{ difficulty: CpuDifficulty; humanSlot: 0 | 1; outcome: "win" | "loss" | "draw" }> = [
      { difficulty: "easy", humanSlot: 0, outcome: "win" },
      { difficulty: "normal", humanSlot: 0, outcome: "win" },
      { difficulty: "hard", humanSlot: 1, outcome: "win" }, // streak -> 3, best -> 3
      { difficulty: "hard", humanSlot: 0, outcome: "loss" }, // streak -> 0
      { difficulty: "normal", humanSlot: 0, outcome: "win" }, // streak -> 1
      { difficulty: "easy", humanSlot: 0, outcome: "draw" }, // streak -> 0
      { difficulty: "hard", humanSlot: 1, outcome: "win" }, // streak -> 1, best stays 3
    ];

    sequence.forEach((step, idx) => {
      const cpuSlot: 0 | 1 = step.humanSlot === 0 ? 1 : 0;
      const participants: [MatchParticipantRecord, MatchParticipantRecord] = [
        participant(0, step.humanSlot === 0 ? { control: "human", cpuDifficulty: null } : { control: "cpu", cpuDifficulty: step.difficulty }),
        participant(1, step.humanSlot === 1 ? { control: "human", cpuDifficulty: null } : { control: "cpu", cpuDifficulty: step.difficulty }),
      ];
      const result: MatchResult = step.outcome === "draw"
        ? { kind: "time_limit", winner: null, loser: null, drawReason: "time_limit", tick: 9000, elapsedActiveTicks: 9000 }
        : {
          kind: "pinfall",
          winner: step.outcome === "win" ? step.humanSlot : cpuSlot,
          loser: step.outcome === "win" ? cpuSlot : step.humanSlot,
          drawReason: null,
          tick: 600,
          elapsedActiveTicks: 600,
        };
      progress = applyMatchResult(progress, makeMatch({
        completedAt: isoAtSecond(idx + 10),
        participants,
        result,
      })).progress;
    });

    expect(progress.exhibition.summary.vsCpu).toEqual({
      wins: 5,
      losses: 1,
      draws: 1,
      currentWinStreak: 1,
      bestWinStreak: 3,
      byDifficulty: {
        easy: { wins: 1, losses: 0, draws: 1 },
        normal: { wins: 2, losses: 0, draws: 0 },
        hard: { wins: 2, losses: 1, draws: 0 },
      },
    });
    expect(progress.exhibition.summary.vsHuman).toEqual({ matches: 0, p1Wins: 0, p2Wins: 0, draws: 0 });
  });

  it("tracks 2P Human vs Human outcomes without altering vsCpu stats", () => {
    let progress = emptyProgress();
    const pvpParticipants: [MatchParticipantRecord, MatchParticipantRecord] = [
      participant(0, { control: "human", cpuDifficulty: null }),
      participant(1, { control: "human", cpuDifficulty: null }),
    ];
    progress = applyMatchResult(progress, makeMatch({
      completedAt: isoAtSecond(1),
      participants: pvpParticipants,
      result: { kind: "pinfall", winner: 0, loser: 1, drawReason: null, tick: 500, elapsedActiveTicks: 500 },
    })).progress;
    progress = applyMatchResult(progress, makeMatch({
      completedAt: isoAtSecond(2),
      participants: pvpParticipants,
      result: { kind: "submission", winner: 1, loser: 0, drawReason: null, tick: 700, elapsedActiveTicks: 700 },
    })).progress;
    progress = applyMatchResult(progress, makeMatch({
      completedAt: isoAtSecond(3),
      participants: pvpParticipants,
      result: { kind: "count_out", winner: null, loser: null, drawReason: "double_count_out", tick: 800, elapsedActiveTicks: 800 },
    })).progress;

    expect(progress.exhibition.summary.vsHuman).toEqual({ matches: 3, p1Wins: 1, p2Wins: 1, draws: 1 });
    expect(progress.exhibition.summary.vsCpu.wins).toBe(0);
    expect(progress.exhibition.summary.vsCpu.losses).toBe(0);
    expect(progress.exhibition.summary.vsCpu.draws).toBe(0);
    expect(progress.exhibition.wrestlerRecords["steve-austin"]).toMatchObject({ wins: 1, losses: 1, draws: 1 });
    expect(progress.exhibition.wrestlerRecords["aki-man"]).toMatchObject({ wins: 1, losses: 1, draws: 1 });
  });

  it("maintains mirror-match W-L consistency and updates displayName snapshots", () => {
    let progress = emptyProgress();
    const mirrorParticipants: [MatchParticipantRecord, MatchParticipantRecord] = [
      participant(0, { wrestlerId: "steve-austin", displayName: "STEVE AUSTIN", control: "human", cpuDifficulty: null }),
      participant(1, { wrestlerId: "steve-austin", displayName: "STONE COLD", control: "cpu", cpuDifficulty: "hard" }),
    ];

    progress = applyMatchResult(progress, makeMatch({
      completedAt: isoAtSecond(10),
      participants: mirrorParticipants,
      result: { kind: "pinfall", winner: 0, loser: 1, drawReason: null, tick: 400, elapsedActiveTicks: 400 },
    })).progress;

    expect(progress.exhibition.wrestlerRecords["steve-austin"]).toEqual({
      displayName: "STONE COLD",
      wins: 1,
      losses: 1,
      draws: 0,
      lastPlayedAt: isoAtSecond(10),
    });

    // Mirror draw increments both participant appearances cleanly.
    progress = applyMatchResult(progress, makeMatch({
      completedAt: isoAtSecond(20),
      participants: mirrorParticipants,
      result: { kind: "ko", winner: null, loser: null, drawReason: "double_ko", tick: 500, elapsedActiveTicks: 500 },
    })).progress;

    expect(progress.exhibition.wrestlerRecords["steve-austin"]).toEqual({
      displayName: "STONE COLD",
      wins: 1,
      losses: 1,
      draws: 2,
      lastPlayedAt: isoAtSecond(20),
    });
    const records = Object.values(progress.exhibition.wrestlerRecords);
    expect(records.reduce((s, r) => s + r.wins, 0)).toBe(records.reduce((s, r) => s + r.losses, 0));
    validateProgress(progress);
  });

  it("is idempotent by runId in pure applyMatchResult", () => {
    const match = makeMatch();
    const first = applyMatchResult(emptyProgress(), match);
    expect(first.applied).toBe(true);
    expect(first.duplicate).toBe(false);

    const second = applyMatchResult(first.progress, match);
    expect(second.applied).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(second.progress).toEqual(first.progress);
  });

  it("trims recentMatches to 50 newest-first while preserving lifetime summary totals", () => {
    let progress = emptyProgress();
    const runIds: string[] = [];
    for (let i = 0; i < 60; i++) {
      const match = makeMatch({
        completedAt: isoAtSecond(i + 1),
        result: { kind: "pinfall", winner: 0, loser: 1, drawReason: null, tick: 100, elapsedActiveTicks: 100 },
      });
      runIds.push(match.runId);
      progress = applyMatchResult(progress, match).progress;
    }

    expect(progress.exhibition.summary.totalMatches).toBe(60);
    expect(progress.exhibition.summary.totalActiveTicks).toBe(6000);
    expect(progress.exhibition.recentMatches).toHaveLength(PROGRESS_LIMITS.recentMatches);
    expect(progress.exhibition.recentMatches[0].runId).toBe(runIds[59]);
    expect(progress.exhibition.recentMatches[49].runId).toBe(runIds[10]);
    validateProgress(progress);
  });

  it("prunes oldest lastPlayedAt non-bundled wrestlerRecords past 200 while protecting bundled and active CAWs", () => {
    let progress = emptyProgress();
    // Match 0: bundled steve-austin (oldest timestamp!) vs active CAW
    const activeCaw = cawId(9999);
    progress = applyMatchResult(progress, makeMatch({
      completedAt: isoAtSecond(1),
      participants: [
        participant(0, { wrestlerId: "steve-austin", wrestlerSource: "bundled", displayName: "STEVE AUSTIN" }),
        participant(1, { wrestlerId: activeCaw, wrestlerSource: "user", displayName: "Active CAW", control: "cpu", cpuDifficulty: "normal" }),
      ],
    }), { activeUserWrestlerIds: new Set([activeCaw]) }).progress;

    // Add 205 deleted CAW opponents (total 207 distinct keys -> must cap at 200 and prune the 7 oldest deleted CAWs).
    for (let i = 1; i <= 205; i++) {
      const id = cawId(i);
      progress = applyMatchResult(progress, makeMatch({
        completedAt: isoAtSecond(i + 10),
        participants: [
          participant(0, { wrestlerId: "steve-austin", wrestlerSource: "bundled", displayName: "STEVE AUSTIN" }),
          participant(1, { wrestlerId: id, wrestlerSource: "user", displayName: `Deleted CAW ${i}`, control: "cpu", cpuDifficulty: "easy" }),
        ],
      }), { activeUserWrestlerIds: new Set([activeCaw]) }).progress;
    }

    const keys = Object.keys(progress.exhibition.wrestlerRecords);
    expect(keys).toHaveLength(PROGRESS_LIMITS.wrestlerRecordKeys);
    // Bundled wrestler and active CAW MUST survive even though they had the oldest lastPlayedAt.
    expect(progress.exhibition.wrestlerRecords["steve-austin"]).toBeDefined();
    expect(progress.exhibition.wrestlerRecords[activeCaw]).toBeDefined();
    // Deleted CAWs 1..7 (oldest timestamps) were pruned; 8..205 remain.
    for (let i = 1; i <= 7; i++) expect(progress.exhibition.wrestlerRecords[cawId(i)]).toBeUndefined();
    for (let i = 8; i <= 205; i++) expect(progress.exhibition.wrestlerRecords[cawId(i)]).toBeDefined();
    validateProgress(progress);
  });

  it("keeps bounded 50-match / 200-wrestler / 128-unlockable backup entries under 128 KiB each", async () => {
    let progress = emptyProgress();
    for (let i = 0; i < 100; i++) {
      progress = applyMatchResult(progress, makeMatch({
        completedAt: isoAtSecond(i),
        arenaId: "a".repeat(80),
        arenaDisplayName: "場".repeat(160),
        participants: [
          participant(0, { wrestlerId: cawId(i * 2), wrestlerSource: "user", displayName: "龍".repeat(40) }),
          participant(1, { wrestlerId: cawId(i * 2 + 1), wrestlerSource: "user", displayName: "虎".repeat(40), control: "cpu", cpuDifficulty: "hard" }),
        ],
      })).progress;
    }
    expect(Object.keys(progress.exhibition.wrestlerRecords)).toHaveLength(PROGRESS_LIMITS.wrestlerRecordKeys);
    expect(progress.exhibition.recentMatches).toHaveLength(PROGRESS_LIMITS.recentMatches);
    const unlockedIds = Array.from({ length: PROGRESS_LIMITS.unlockables }, (_, i) => `arena:unlock_${String(i).padStart(3, "0")}`);
    const grants = unlockedIds.map((id, i) => ({
      id,
      unlockedAt: isoAtSecond(500 + i),
      sourceMode: "exhibition_singles" as const,
      sourceRunId: progress.exhibition.recentMatches[i % 50].runId,
    }));
    const full: ProgressRecord = { ...progress, unlockables: { unlockedIds, grants } };
    validateProgress(full);

    const { unlockables, ...progressPayload } = full;
    const encoder = new TextEncoder();
    const progressBytes = encoder.encode(JSON.stringify(progressPayload)).byteLength;
    expect(progressBytes).toBeGreaterThan(64 * 1024);
    expect(progressBytes).toBeLessThan(LIMITS.entryBytes);
    expect(encoder.encode(JSON.stringify(unlockables)).byteLength).toBeLessThan(LIMITS.entryBytes);

    const { workspace } = firstWorkspace();
    workspace.saves[0].progress = full;
    const archive = await encodeBackup({ save: workspace.saves[0], settings: workspace.settings, settingsRevision: 0, images: new Map() });
    const restored = await decodeBackup(archive);
    expect(restored.snapshot.save.progress).toEqual(full);
  });
});

describe("S5-alpha semantic validation & rejection rules", () => {
  it("rejects CPU vs. CPU, idle control, halted runs, and invalid rules/results (SAVE-D6)", () => {
    const saveId = crypto.randomUUID();
    const cpuVsCpu = makeRequest(saveId, {
      participants: [
        participant(0, { control: "cpu", cpuDifficulty: "normal" }),
        participant(1, { control: "cpu", cpuDifficulty: "hard" }),
      ],
    });
    expect(isMatchCommitEligible(cpuVsCpu)).toBe(false);
    expect(() => validateMatchCompletionRequest(cpuVsCpu)).toThrow(/CPU vs\. CPU/);
    expect(() => applyMatchResult(emptyProgress(), cpuVsCpu)).toThrow(/CPU vs\. CPU/);

    const idleOpponent = makeRequest(saveId, {
      participants: [
        participant(0),
        { ...participant(1), control: "idle" as unknown as "cpu" },
      ],
    });
    expect(isMatchCommitEligible(idleOpponent)).toBe(false);
    expect(() => validateMatchCompletionRequest(idleOpponent)).toThrow(/control/);

    // Halted and non-terminal Director phases are rejected.
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, { phase: "halted", halt: { kind: "error", tick: 10, error: "boom" } }))).toThrow(/phase/);
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, { phase: "active", halt: null }))).toThrow(/phase/);
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, { phase: "pre_bell", halt: null }))).toThrow(/phase/);
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, { phase: "finished", halt: { kind: "gap", tick: 12, gap: {} } }))).toThrow(/halted/i);
    expect(isMatchCommitEligible(makeRequest(saveId, { phase: "ending", halt: null }))).toBe(true);
    expect(isMatchCommitEligible(makeRequest(saveId, { phase: "finished", halt: null }))).toBe(true);
    expect(isMatchCommitEligible(makeRequest(saveId, { phase: "halted", halt: { kind: "gap", tick: 1, gap: "x" } }))).toBe(false);

    // Missing or spurious cpuDifficulty is rejected.
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, {
      participants: [participant(0), participant(1, { control: "cpu", cpuDifficulty: null })],
    }))).toThrow(/cpuDifficulty/);
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, {
      participants: [participant(0, { control: "human", cpuDifficulty: "easy" }), participant(1)],
    }))).toThrow(/cpuDifficulty/);

    // All finish rules disabled or invalid limits are rejected.
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, {
      rules: { pinfall: false, submission: false, ko: false, countOut: { enabled: false, limit: 10 }, timeLimitMinutes: null, ropeBreak: true },
    }))).toThrow(/at least one finish/);
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, {
      rules: { ...BASE_RULES, countOut: { enabled: true, limit: 15 as unknown as 10 } },
    }))).toThrow(/10 or 20/);
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, {
      rules: { ...BASE_RULES, timeLimitMinutes: 0 },
    }))).toThrow(/1 to 99/);
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, {
      rules: { ...BASE_RULES, pinfall: false },
      result: { kind: "pinfall", winner: 0, loser: 1, drawReason: null, tick: 100, elapsedActiveTicks: 100 },
    }))).toThrow(/pinfall rule/);

    // Inconsistent MatchResult fields are rejected.
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, {
      result: { kind: "pinfall", winner: 0, loser: 0, drawReason: null, tick: 100, elapsedActiveTicks: 100 },
    }))).toThrow(/loser/);
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, {
      result: { kind: "pinfall", winner: 0, loser: 1, drawReason: "time_limit", tick: 100, elapsedActiveTicks: 100 },
    }))).toThrow(/drawReason/);
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, {
      result: { kind: "pinfall", winner: null, loser: null, drawReason: "double_ko", tick: 100, elapsedActiveTicks: 100 },
    }))).toThrow(/cannot be draws/);
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, {
      result: { kind: "ko", winner: null, loser: null, drawReason: "double_count_out", tick: 100, elapsedActiveTicks: 100 },
    }))).toThrow(/double_ko/);
    expect(() => validateMatchCompletionRequest(makeRequest(saveId, {
      result: { kind: "time_limit", winner: 0, loser: 1, drawReason: null, tick: 100, elapsedActiveTicks: 100 },
    }))).toThrow(/must be draws/);
  });

  it("rejects inconsistent summary totals, duplicate runIds, and invalid unlockables", () => {
    const valid = applyMatchResult(emptyProgress(), makeMatch()).progress;
    const mutate = (fn: (p: Record<string, any>) => void) => {
      const cloned = copy(valid) as Record<string, any>;
      fn(cloned);
      return cloned;
    };

    expect(() => validateProgress(mutate((p) => { p.exhibition.summary.totalMatches = 2; }))).toThrow(/decisiveMatches \+ draws/);
    expect(() => validateProgress(mutate((p) => { p.exhibition.summary.byFinish.pinfall = 0; }))).toThrow(/byFinish/);
    expect(() => validateProgress(mutate((p) => { p.exhibition.summary.byDrawReason.time_limit = 1; }))).toThrow(/byDrawReason/);
    expect(() => validateProgress(mutate((p) => { p.exhibition.summary.vsCpu.byDifficulty.normal.wins = 0; }))).toThrow(/byDifficulty/);
    expect(() => validateProgress(mutate((p) => { p.exhibition.summary.vsCpu.currentWinStreak = 2; p.exhibition.summary.vsCpu.bestWinStreak = 1; }))).toThrow(/bestWinStreak/);
    expect(() => validateProgress(mutate((p) => { p.exhibition.summary.vsCpu.bestWinStreak = 5; }))).toThrow(/exceed vsCpu\.wins/);
    expect(() => validateProgress(mutate((p) => { p.exhibition.summary.vsHuman.matches = 1; p.exhibition.summary.vsHuman.p1Wins = 0; }))).toThrow(/vsHuman/);
    expect(() => validateProgress(mutate((p) => { p.exhibition.summary.totalActiveTicks = 10; }))).toThrow(/elapsedActiveTicks/);
    expect(() => validateProgress(mutate((p) => { p.exhibition.wrestlerRecords["steve-austin"].wins = 9; }))).toThrow(/exceed exhibition summary/);
    expect(() => validateProgress(mutate((p) => { p.currency = 100; }))).toThrow(/currency/);
    expect(() => validateProgress(mutate((p) => { p.championship = {}; }))).toThrow(/championship/);
    expect(() => validateProgress(mutate((p) => {
      p.exhibition.summary.totalMatches = 2;
      p.exhibition.summary.decisiveMatches = 2;
      p.exhibition.summary.byFinish.pinfall = 2;
      p.exhibition.summary.vsCpu.wins = 2;
      p.exhibition.summary.vsCpu.byDifficulty.normal.wins = 2;
      p.exhibition.summary.totalActiveTicks = 1800;
      p.exhibition.recentMatches.push(copy(p.exhibition.recentMatches[0]));
    }))).toThrow(/duplicate runId/);

    // Unlockables invariants
    expect(() => validateUnlockables({
      unlockedIds: ["wrestler:b", "arena:a"],
      grants: [
        { id: "wrestler:b", unlockedAt: "2026-11-28T12:00:00.000Z", sourceMode: "manual", sourceRunId: null },
        { id: "arena:a", unlockedAt: "2026-11-28T12:00:00.000Z", sourceMode: "manual", sourceRunId: null },
      ],
    })).toThrow(/sorted ascending/);
    expect(() => validateUnlockables({
      unlockedIds: ["arena:budokan"],
      grants: [],
    })).toThrow(/1:1/);
    expect(() => validateUnlockables({
      unlockedIds: ["arena:budokan"],
      grants: [{ id: "arena:other", unlockedAt: "2026-11-28T12:00:00.000Z", sourceMode: "manual", sourceRunId: null }],
    })).toThrow(/correspond/);
  });
});

describe("SaveCoordinator.recordMatchResult lifecycle (SAVE-D8)", () => {
  it("prunes deleted wrestler records before an older record for a wrestler still in the save", async () => {
    const repository = new MemoryRepository();
    const { workspace } = firstWorkspace();
    const save = workspace.saves[0];
    const activeId = cawId(1);
    save.wrestlers.push(createdWrestler(activeId));
    const participants = (id: number) => [
      participant(0, { wrestlerId: cawId(id), wrestlerSource: "user" }),
      participant(1, { wrestlerId: cawId(id + 1), wrestlerSource: "user" }),
    ] as const;
    for (let i = 1; i < 200; i += 2) {
      save.progress = applyMatchResult(save.progress, makeMatch({ participants: participants(i), completedAt: isoAtSecond(i) })).progress;
    }
    repository.value = workspace;
    const c = createCoordinator(repository);
    await c.start();
    await c.recordMatchResult(makeRequest(save.id, { participants: participants(201), completedAt: isoAtSecond(201) }));
    const records = c.activeSave.progress.exhibition.wrestlerRecords;
    expect(Object.keys(records)).toHaveLength(PROGRESS_LIMITS.wrestlerRecordKeys);
    expect(records[activeId]).toBeDefined();
    expect(records[cawId(2)]).toBeUndefined();
    expect(records[cawId(3)]).toBeUndefined();
  });

  it("commits once, deduplicates repeated or concurrent runId submissions, and survives IndexedDB reload", async () => {
    const factory = new IDBFactory();
    const repo1 = await IndexedDbRepository.open({ factory });
    repositories.push(repo1);
    const c = createCoordinator(repo1);
    await c.start();

    const saveId = c.activeSave.id;
    const req = makeRequest(saveId, { phase: "ending", halt: null });
    const [first, second] = await Promise.all([c.recordMatchResult(req), c.recordMatchResult(req)]);
    expect(first).toEqual({ committed: true, duplicate: false });
    expect(second).toEqual({ committed: false, duplicate: true });

    const revAfterFirst = c.activeSave.revision;
    const workspaceRevAfterFirst = c.workspace.value!.revision;
    const third = await c.recordMatchResult({ ...req, phase: "finished" });
    expect(third).toEqual({ committed: false, duplicate: true });
    expect(c.activeSave.revision).toBe(revAfterFirst);
    expect(c.workspace.value!.revision).toBe(workspaceRevAfterFirst);
    expect(c.activeSave.progress.exhibition.summary.totalMatches).toBe(1);

    // Reload from IndexedDB and verify persistence.
    c.dispose();
    const repo2 = await IndexedDbRepository.open({ factory });
    repositories.push(repo2);
    const reloaded = createCoordinator(repo2);
    await reloaded.start();
    expect(reloaded.activeSave.progress.exhibition.summary.totalMatches).toBe(1);
    expect(reloaded.activeSave.progress.exhibition.recentMatches[0].runId).toBe(req.runId);
    expect(await reloaded.recordMatchResult(req)).toEqual({ committed: false, duplicate: true });
  });

  it("rejects cleanly on persistent write failure without mutating state, and retries safely with the same runId", async () => {
    const repo = new MemoryRepository();
    const c = createCoordinator(repo);
    await c.start();

    const req = makeRequest(c.activeSave.id, { phase: "finished", halt: null });
    repo.fail = true;
    await expect(c.recordMatchResult(req)).rejects.toThrow("Quota exceeded");
    expect(c.activeSave.progress.exhibition.summary.totalMatches).toBe(0);
    expect(c.activeSave.revision).toBe(0);
    expect(c.status.error).toContain("Quota exceeded");

    // Retry exact same request (same runId) succeeds once with zero double-counting.
    repo.fail = false;
    expect(await c.recordMatchResult(req)).toEqual({ committed: true, duplicate: false });
    expect(c.activeSave.progress.exhibition.summary.totalMatches).toBe(1);
    expect(c.status.error).toBe("");
    const writesAfterCommit = repo.writes;

    // Subsequent duplicate does not increment writes or revisions.
    expect(await c.recordMatchResult(req)).toEqual({ committed: false, duplicate: true });
    expect(repo.writes).toBe(writesAfterCommit);
  });

  it("records in memory in temporary session mode and exports progress via .vpg", async () => {
    const repo = new MemoryRepository();
    const c = createCoordinator(repo, false);
    await c.start();
    expect(c.status.mode).toBe("temporary");

    const req = makeRequest(c.activeSave.id);
    expect(await c.recordMatchResult(req)).toEqual({ committed: true, duplicate: false });
    expect(await c.recordMatchResult(req)).toEqual({ committed: false, duplicate: true });
    expect(repo.writes).toBe(0);
    expect(c.activeSave.progress.exhibition.summary.totalMatches).toBe(1);

    const snapshot = await c.snapshot();
    const bytes = await encodeBackup(snapshot);
    const decoded = await decodeBackup(bytes);
    expect(decoded.snapshot.save.progress.exhibition.summary.totalMatches).toBe(1);
    expect(decoded.snapshot.save.progress.exhibition.recentMatches[0].runId).toBe(req.runId);
  });

  it("writes to the captured saveId across save switches and reports clearly if that save was deleted", async () => {
    const c = createCoordinator();
    await c.start();
    const originalId = c.activeSave.id;
    await c.createSave("Second Save");
    const req = makeRequest(originalId);
    expect(await c.recordMatchResult(req)).toEqual({ committed: true, duplicate: false });
    expect(c.workspace.value!.saves.find((s) => s.id === originalId)!.progress.exhibition.summary.totalMatches).toBe(1);
    expect(c.activeSave.progress.exhibition.summary.totalMatches).toBe(0);

    await c.deleteSave(originalId);
    await expect(c.recordMatchResult(makeRequest(originalId))).rejects.toThrow(/no longer exists/);
  });
});
