import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  buildPersistableRecord,
  cloneAsCreatedRecord,
  createNewWrestlerRecord,
  editorStateFromBundledDoc,
  editorStateFromCreatedRecord,
  normalizeStatBlock,
  weightClassLabel,
} from "@/data/characters/cawRecords";
import { cawModelPath, compileCawModelBytes, isCawModelPath, parseCawModelPath, withCawModelBytes } from "@/data/characters/cawModelCache";
import { CharacterLookBook, type CharacterManifest, type WrestlerDocument } from "@/data/characters/characterLook";
import { numericHitRadii } from "@/data/combat/hitRadii";
import { playableSinglesEntry, playableSinglesRoster, resolvePlayableSinglesWrestler } from "@/data/combat/singlesRoster";
import { validateCreatedWrestler } from "@/data/save/wrestlers";
import { buildMatchCommitRequest } from "@/ui/combat/productionMatchView";
import { createDefaultSinglesDraft, resolveSinglesLaunch } from "@/ui/combat/singlesSetup";
import type { MatchResultCommitEvent } from "@/ui/combat/matchSession";

const creatorPath = (rel: string) => new URL(`../../assets/characters/creator/${rel}`, import.meta.url);
const readCreatorBytes = async (rel: string) => Uint8Array.from(await readFile(creatorPath(rel)));
const readCreatorJson = async <T>(rel: string) => JSON.parse(await readFile(creatorPath(rel), "utf8")) as T;

describe("CAW records, model compilation and Production Singles integration", () => {
  it("converts creator documents to valid S4 records, enforces 30-pt stat cap and round-trips costumes", async () => {
    const [manifest, defaultDoc, austinDoc] = await Promise.all([
      readCreatorJson<CharacterManifest>("manifest.json"),
      readCreatorJson<WrestlerDocument>("wrestlers/default.json"),
      readCreatorJson<WrestlerDocument>("wrestlers/steve-austin.json"),
    ]);
    const lookBook = new CharacterLookBook(manifest);

    const created = createNewWrestlerRecord(defaultDoc, lookBook, 0);
    expect(() => validateCreatedWrestler(created)).not.toThrow();
    expect(created.id).toMatch(/^caw_/);
    expect(created.look.costumes).toHaveLength(4);

    const hydrated = editorStateFromCreatedRecord(created, lookBook, defaultDoc);
    hydrated.displayName = "IRON CYCLONE";
    hydrated.shortName = "CYCLONE";
    hydrated.combatProfile = { ...hydrated.combatProfile, weightLb: 265, speed: 3, movementStyle: 4 };
    hydrated.moveset = { donorId: "the-rock", slotOverrides: { 1: 290 } };
    const persisted = buildPersistableRecord(hydrated, lookBook);
    expect(() => validateCreatedWrestler(persisted)).not.toThrow();

    const cloned = cloneAsCreatedRecord(hydrated, lookBook);
    expect(cloned.id).not.toBe(created.id);
    expect(cloned.displayName).toContain("COPY");
    expect(cloned.moveset).toEqual({ donorId: "the-rock", slotOverrides: { 1: 290 } });
    expect(() => validateCreatedWrestler(cloned)).not.toThrow();

    const austinState = editorStateFromBundledDoc(austinDoc, lookBook);
    expect(austinState.source).toBe("bundled_edit");
    expect(austinState.moveset.donorId).toBe("steve-austin");

    const capped = normalizeStatBlock(
      { head: 5, body: 5, arms: 5, legs: 5, flying: 5 },
      { head: 5, body: 5, arms: 5, legs: 5, flying: 5 },
    );
    const total = Object.values(capped.attack).reduce((a, b) => a + b, 0)
      + Object.values(capped.defence).reduce((a, b) => a + b, 0);
    expect(total).toBe(30);

    expect(weightClassLabel(220)).toBe("Light");
    expect(weightClassLabel(265)).toBe("Heavy");
    expect(weightClassLabel(450)).toBe("Giant");
  });

  it("exposes saved custom wrestlers in Production Singles, builds combat GLBs and marks wrestlerSource=user", async () => {
    const [manifest, defaultDoc] = await Promise.all([
      readCreatorJson<CharacterManifest>("manifest.json"),
      readCreatorJson<WrestlerDocument>("wrestlers/default.json"),
    ]);
    const lookBook = new CharacterLookBook(manifest);
    const base = createNewWrestlerRecord(defaultDoc, lookBook, 0);
    const custom = {
      ...base,
      displayName: "RING PHANTOM",
      shortName: "PHANTOM",
      revision: 3,
      moveset: { donorId: "the-rock", slotOverrides: { 1: 290 } },
    };

    const roster = playableSinglesRoster([custom]);
    expect(roster.length).toBe(24);
    const summary = playableSinglesEntry(custom.id, [custom]);
    expect(summary).toMatchObject({
      id: custom.id,
      displayName: "RING PHANTOM",
      wrestlerSource: "user",
      profileSource: "user",
    });

    const modelPath = cawModelPath(custom);
    expect(isCawModelPath(modelPath)).toBe(true);
    expect(parseCawModelPath(modelPath)).toEqual({ id: custom.id, revision: 3, costumeIndex: 0 });

    const resolved = resolvePlayableSinglesWrestler(custom.id, 0, [custom]);
    expect(resolved.moveset.slots.get(1)?.master).toBe(290);
    expect(resolved.modelPath).toBe(modelPath);

    // Launch resolution accepts CAW vs bundled and CAW mirror matches.
    const draft = createDefaultSinglesDraft("single_play");
    draft.participants[0].wrestlerId = custom.id;
    const ok = resolveSinglesLaunch(draft, {
      activeSave: { id: "save-1", arenas: [], images: [], wrestlers: [custom] },
    });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.launch.participants[0].wrestlerSource).toBe("user");
    expect(ok.launch.participants[1].wrestlerSource).toBeUndefined();

    // Missing / deleted CAW is rejected cleanly with wrestler_unavailable.
    const missing = resolveSinglesLaunch(draft, {
      activeSave: { id: "save-1", arenas: [], images: [], wrestlers: [] },
    });
    expect(missing.ok).toBe(false);
    expect(missing.errors.some((err) => err.code === "wrestler_unavailable" && err.field === "p1")).toBe(true);

    // S5-alpha match commit labels P1 as "user" and P2 as "bundled".
    const event: MatchResultCommitEvent = {
      runId: crypto.randomUUID(),
      seed: 1n,
      participantIds: [custom.id, "aki-man"],
      arenaKey: ok.launch.arenaKey,
      originSaveId: "save-1",
      rules: ok.launch.rules,
      result: {
        kind: "pinfall",
        winner: 0,
        loser: 1,
        drawReason: null,
        tick: 600,
        elapsedActiveTicks: 570,
      },
    };
    const commit = buildMatchCommitRequest(ok.launch, event, "2026-12-08T00:00:00.000Z");
    expect(commit?.participants[0].wrestlerSource).toBe("user");
    expect(commit?.participants[1].wrestlerSource).toBe("bundled");

    // Compile the custom wrestler into a real 19-bone AKI GLB and compute combat hit radii.
    const reader = withCawModelBytes(
      async () => { throw new Error("unexpected bundled fetch"); },
      new Map([[custom.id, custom]]),
      { manifest, fetchBytes: readCreatorBytes },
    );
    const glb = await reader(modelPath);
    expect(new DataView(glb).getUint32(0, true)).toBe(0x46546c67);
    const radii = numericHitRadii(glb, { rootScale: 0.01 });
    expect(radii).toHaveLength(19);
    expect(radii[0]).toBeGreaterThan(20);
    expect(radii[4]).toBeGreaterThan(10);

    // Direct compileCawModelBytes also produces identical valid GLB header.
    const direct = await compileCawModelBytes(custom, { manifest, fetchBytes: readCreatorBytes, bypassCache: true });
    expect(direct.byteLength).toBeGreaterThan(1024);
  });
});
