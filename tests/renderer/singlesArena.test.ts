/**
 * Stage-keyed match arenas (STAGE-D1–D8) through the strict MatchArenaScene.
 * File: tests/renderer/singlesArena.test.ts
 *
 * Expected transforms and counts come from
 * docs/animations/multi-stage-alignment-packet/analysis.json.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { FreeCamera, NullEngine, Scene, Vector3, type AssetContainer } from "@babylonjs/core";
import { describe, expect, it, vi } from "vitest";
import analysis from "../../docs/animations/multi-stage-alignment-packet/analysis.json";
import { bundledArenaById, bundledArenaIds, type ArenaData } from "@/data/arenas";
import { clipDefinition } from "@/data/combat/animations";
import { numericClip } from "@/data/combat/clips";
import { CombatModelResources } from "@/data/combat/hitRadii";
import { resolveMatchDevFixture } from "@/data/combat/matchDevFixture";
import { jointNames, jointParents } from "@/data/combat/skeleton";
import { resolveSinglesWrestler } from "@/data/combat/singlesRoster";
import { userImageId, userImageRef, isUserImageRef } from "@/data/save/images";
import { stageById } from "@/data/stages";
import { AnimationPlayer, type AnimationClip } from "@/game/combat/animation";
import { Wrestler } from "@/game/combat/Wrestler";
import { loadCharacterContainer } from "@/renderer/CombatCharacterRig";
import { CombatCharacterViews } from "@/renderer/CombatCharacterViews";
import { MatchArenaScene, type MatchArenaSceneInput, type MatchArenaSceneOptions } from "@/renderer/MatchArenaScene";
import { createRosterPreviewScene } from "@/ui/combat/rosterPreviewScene";
import {
  MATCH_CEILING, MATCH_STAGE_ENVIRONMENTS, MATCH_STAGE_IDS, matchArenaPresetFor, matchArenaPresetForStage,
  matchArenaUnsupportedReason, RAW_MATCH_ARENA_PRESET, supportsMatchArena,
} from "@/renderer/matchArenaPresets";

const file = (path: string) => readFile(new URL(`../../${path}`, import.meta.url));
const resolver = (path: string) => `https://arena.test/${path}`;
const AUSTIN = "assets/characters/models/steve_austin.glb";
const AKI = "assets/characters/models/aki_man.glb";
const proposed = analysis.proposed_matchArenaPresets;
const strictLoad = analysis.strict_load.bundled as Record<string, {
  stage: string; summary: { counts: Record<string, number> }; preset: { parentedCounts: Record<string, number> };
}>;
const makeEngine = () => new NullEngine({
  renderWidth: 960, renderHeight: 600, textureSize: 64, deterministicLockstep: false, lockstepMaxSteps: 4,
});

function serveFiles() {
  const fetcher = vi.fn(async (url: string) => {
    const path = new URL(url).pathname.slice(1);
    return new Response(Uint8Array.from(await file(path)));
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

/** Fast headless characters: real GLB bytes, materials skipped. */
const loadCharacter = vi.fn(async (scene: Scene, path: string): Promise<AssetContainer> =>
  loadCharacterContainer(scene, await file(path), true));

function sceneInput(arena: ArenaData, participants = [{ index: 0, modelPath: AUSTIN }, { index: 1, modelPath: AKI }]): MatchArenaSceneInput {
  return { arena, arenaPath: `data/environments/arenas/${arena.id}.json`, participants, resolveAsset: resolver };
}

let idleClip: AnimationClip | undefined;
async function faceOff(models: readonly string[]): Promise<Wrestler[]> {
  if (!idleClip) {
    const definition = clipDefinition(11737);
    idleClip = numericClip(Uint8Array.from(await file(definition.path)).buffer, definition, jointNames);
  }
  return models.map((_, index) => {
    const { setup } = resolveSinglesWrestler("edge", index);
    const wrestler = new Wrestler(index, { body: setup });
    wrestler.body!.animation = new AnimationPlayer(idleClip!, true, true);
    wrestler.body!.commitPose(true);
    return wrestler;
  });
}

const piecesOf = (stage: string) => {
  const data = stageById(stage)!;
  return { floor: data.floors[0], barricade: data.barricades[0], outer: data.outers[0] };
};
const userArena = (id: string, stage: string, extra: Partial<ArenaData> = {}): ArenaData =>
  ({ id, displayName: id, stage, ...extra });

it("keeps the BRDF texture conversion disabled only on the roster preview engine", () => {
  const preview = makeEngine(), match = makeEngine();
  const floatRenderTargets = { textureHalfFloatRender: true, textureFloatRender: true };
  Object.assign(preview.getCaps(), floatRenderTargets);
  Object.assign(match.getCaps(), floatRenderTargets);
  try {
    const scene = createRosterPreviewScene(preview);
    expect(scene.useRightHandedSystem).toBe(true);
    expect(scene.getEngine().getCaps()).toMatchObject({ textureHalfFloatRender: false, textureFloatRender: false });
    expect(match.getCaps()).toMatchObject(floatRenderTargets);
  } finally {
    preview.dispose();
    match.dispose();
  }
});

describe("stage-keyed presets", () => {
  it("matches the approved packet: shared ring groups, stage environments, the ceiling group and orbit caps", () => {
    expect(MATCH_STAGE_IDS).toEqual(["raw_is_war", "royal_rumble", "monday_nitro"]);
    expect(MATCH_CEILING).toEqual(proposed.ceiling_stage_invariant);
    for (const stage of MATCH_STAGE_IDS) {
      const preset = matchArenaPresetForStage(stage)!;
      const { preset_id: id, ...environment } = proposed.environment_by_stage[stage];
      expect(preset).toMatchObject({ id, stage, fov: 0.8, minZ: 0.1, lighting: { id: "D" } });
      expect(MATCH_STAGE_ENVIRONMENTS[stage]).toEqual({ id, environment, orbitRadius: proposed.orbit_radius_by_stage[stage] });
      expect(preset.groups).toEqual({ ...proposed.ring_groups_stage_invariant, environment, ceiling: proposed.ceiling_stage_invariant });
      expect(preset.orbit.radius).toEqual(proposed.orbit_radius_by_stage[stage]);
      // STAGE-D5: cameras, steps and lighting are shared objects.
      expect(preset.steps).toBe(RAW_MATCH_ARENA_PRESET.steps);
      expect(preset.camera).toBe(RAW_MATCH_ARENA_PRESET.camera);
      expect(preset.camera.stageWide.target).toEqual([0, 2, 4]);
      expect(preset.lighting).toBe(RAW_MATCH_ARENA_PRESET.lighting);
      expect(preset.detachedBillboards).toEqual({ arena: "environment", ceiling: "ceiling" });
    }
    expect(matchArenaPresetForStage("royal_rumble")!.orbit.radius).toEqual([4, 24.3]);
    expect(RAW_MATCH_ARENA_PRESET.orbit.radius).toEqual([4, 25]);
    expect(matchArenaPresetForStage("monday_nitro")!.orbit.radius).toEqual([4, 25]);
    expect(matchArenaPresetForStage("unknown")).toBeNull();
    expect(matchArenaPresetForStage(undefined)).toBeNull();
    expect(matchArenaPresetForStage("toString")).toBeNull();
  });

  it("supports every bundled arena, including hidden Budokan, by stage and pieces", () => {
    expect(bundledArenaIds().sort()).toEqual(Object.keys(strictLoad).sort());
    for (const id of bundledArenaIds()) {
      const arena = bundledArenaById(id)!;
      const expected = proposed.environment_by_stage[arena.stage as keyof typeof proposed.environment_by_stage].preset_id;
      expect(supportsMatchArena(arena), id).toBe(true);
      expect(matchArenaUnsupportedReason(arena)).toBeNull();
      expect(matchArenaPresetFor(arena)?.id, id).toBe(expected);
      // The legacy (id, stage) form now covers every bundled arena on its own stage.
      expect(matchArenaPresetFor(id, arena.stage)?.id).toBe(expected);
    }
    expect(bundledArenaById("budokan")?.hidden).toBe(true);
    expect(matchArenaPresetFor("raw", "raw_is_war")).toBe(RAW_MATCH_ARENA_PRESET);
    expect(matchArenaPresetFor("raw", "royal_rumble")).toBeNull();
    expect(matchArenaPresetFor("raw", undefined)).toBeNull();
    expect(matchArenaPresetFor("no-such-arena", "raw_is_war")).toBeNull();
  });

  it("accepts either Nitro outer and stage defaults but refuses mismatched, unknown and legacy arenas", () => {
    const nitro = stageById("monday_nitro")!;
    expect(nitro.outers.map(path => path.split("/").pop())).toEqual(["arena_outer.glb", "nitro_outer.glb"]);
    for (const outer of nitro.outers) {
      expect(matchArenaPresetFor(userArena("nitro", "monday_nitro", { ...piecesOf("monday_nitro"), outer }))?.id).toBe("B2-NITRO");
    }
    expect(matchArenaPresetFor(userArena("nitro-defaults", "monday_nitro"))?.id).toBe("B2-NITRO");
    expect(matchArenaPresetFor(userArena("rr-defaults", "royal_rumble"))?.id).toBe("B2-RR");

    const handEdited = userArena("nitro-rr-floor", "monday_nitro", {
      floor: stageById("royal_rumble")!.floors[0], barricade: nitro.barricades[0], outer: nitro.outers[1],
    });
    expect(supportsMatchArena(handEdited)).toBe(false);
    expect(matchArenaPresetFor(handEdited)).toBeNull();
    expect(matchArenaUnsupportedReason(handEdited)).toMatch(/floor piece does not belong to stage "monday_nitro"/);
    expect(supportsMatchArena(userArena("rr-raw-barricade", "royal_rumble", {
      ...piecesOf("royal_rumble"), barricade: stageById("raw_is_war")!.barricades[0],
    }))).toBe(false);
    expect(supportsMatchArena(userArena("raw-nitro-outer", "raw_is_war", { ...piecesOf("raw_is_war"), outer: nitro.outers[1] }))).toBe(false);
    expect(matchArenaUnsupportedReason(userArena("odd", "budokan_stage"))).toMatch(/no approved match alignment/);
    expect(matchArenaUnsupportedReason({ id: "legacy", displayName: "Legacy", arenaGlb: "assets/legacy.glb" }))
      .toMatch(/does not use a stage/);
    expect(supportsMatchArena(null)).toBe(false);
    expect(() => new MatchArenaScene(null, sceneInput(handEdited), { engine: makeEngine() }))
      .toThrow("data/environments/arenas/nitro-rr-floor.json: no approved match arena preset");
  });
});

describe("strict MatchArenaScene across stages", () => {
  it("loads all 10 bundled arenas with stage-keyed environments, a stage-invariant ceiling and shared ring groups", async () => {
    serveFiles();
    const glows = new Map<string, number[]>();
    for (const id of bundledArenaIds().sort()) {
      const arena = bundledArenaById(id)!;
      const expected = strictLoad[id];
      const scene = new MatchArenaScene(null, sceneInput(arena), { engine: makeEngine(), loadCharacter, strictSkins: true });
      try {
        await scene.load();
        const wrestlers = await faceOff([AUSTIN, AKI]);
        await scene.verifyInitialPose(wrestlers);
        scene.render(wrestlers, 1, undefined, 1);
        const dev = scene.developmentReadback()!;
        const data = dev.inspectArena();
        const stage = arena.stage as keyof typeof proposed.environment_by_stage;
        const { preset_id: presetId, ...environment } = proposed.environment_by_stage[stage];
        expect(scene.presetId).toBe(presetId);
        expect(scene.stage).toBe(stage);
        expect(data).toMatchObject({ ready: true, rightHanded: true, preset: presetId, stage, lightingPreset: "D", bloom: true });
        expect(data.counts, id).toEqual(expected.summary.counts);
        expect(data.groupChildren, id).toEqual(expected.preset.parentedCounts);
        expect(data.wrappers).toEqual({ ...proposed.ring_groups_stage_invariant, environment, ceiling: proposed.ceiling_stage_invariant });
        expect(data.camera).toMatchObject({ mode: "default", fov: 0.8, minZ: 0.1, orbitRadius: proposed.orbit_radius_by_stage[stage] });

        // The ring and steps are invariant: canvas and step tops at 0.90 m in every stage.
        expect(data.landmarks.find(mesh => mesh.name === "canvas")?.bounds.max[1]).toBeCloseTo(0.9, 5);
        for (const step of data.steps) expect(step.bounds.max[1]).toBeCloseTo(0.9, 4);
        // Every stage floor lands on the sim floor.
        const floor = data.landmarks.find(mesh => mesh.name === "floor_ringside")!;
        expect(floor.parent).toBe("__root__");
        expect(Math.abs(floor.bounds.min[1])).toBeLessThan(1e-5);
        expect(Math.abs(floor.bounds.max[1])).toBeLessThan(1e-5);

        // STAGE-D4: ceiling glows go to the ceiling group; stage flares to the environment.
        const cards = data.landmarks.filter(mesh => mesh.name.startsWith("glow_"));
        expect(cards).toHaveLength(44);
        expect(new Set(cards.map(mesh => mesh.parent))).toEqual(new Set(["match-ceiling"]));
        glows.set(id, data.landmarks.find(mesh => mesh.name === "glow_01")!.position);
        const flares = data.landmarks.filter(mesh => mesh.name.startsWith("flare_"));
        expect(flares, id).toHaveLength(id === "mondaynitro" ? 21 : 0);
        for (const flare of flares) expect(flare.parent).toBe("match-environment");

        const views = dev.inspect();
        expect(views.map(view => view.status)).toEqual(["ready", "ready"]);
        expect(views.map(view => view.overlays.skeleton)).toEqual([false, false]);
      } finally {
        scene.dispose();
      }
    }
    // glow_01 lands at 0.833333 × authored + the ceiling offset in every stage, Royal Rumble included.
    const [x, y, z] = glows.get("raw")!;
    expect(x).toBeCloseTo(6.426231, 5);
    expect(y).toBeCloseTo(10.066394, 5);
    expect(z).toBeCloseTo(1.917499, 5);
    for (const [id, position] of glows) {
      position.forEach((value, axis) => expect(Math.abs(value - glows.get("raw")![axis]), id).toBeLessThan(1e-6));
    }
  }, 120_000);

  it("wraps both Nitro outers with the shared environment and grows the Royal Rumble camera only to 24.3 m", async () => {
    serveFiles();
    const nitro = stageById("monday_nitro")!;
    for (const outer of nitro.outers) {
      const arena = userArena(`nitro-${outer.split("/").pop()}`, "monday_nitro", { ...piecesOf("monday_nitro"), outer });
      const scene = new MatchArenaScene(null, sceneInput(arena), { engine: makeEngine(), loadCharacter });
      try {
        await scene.load();
        const data = scene.developmentReadback()!.inspectArena();
        expect(data.preset).toBe("B2-NITRO");
        expect(data.wrappers.environment).toEqual(MATCH_STAGE_ENVIRONMENTS.monday_nitro.environment);
        expect(data.groupChildren).toMatchObject({ environment: 25, ceiling: 45 });
        expect(data.counts).toEqual({ ring: 70, steps: 4, arena: 47, ceiling: 57 });
      } finally {
        scene.dispose();
      }
    }

    // A wrestler at the sim aisle end drives the stageWide radius to the stage's orbit cap.
    for (const [id, cap] of [["royalrumble", 24.3], ["raw", 25]] as const) {
      const scene = new MatchArenaScene(null, sceneInput(bundledArenaById(id)!), { engine: makeEngine(), loadCharacter });
      try {
        await scene.load();
        const wrestlers = await faceOff([AUSTIN, AKI]);
        wrestlers[0].body!.position.z = 800;
        wrestlers[0].body!.commitPose(true);
        scene.setCameraPreset("stageWide");
        scene.render(wrestlers, 1);
        expect(scene.developmentReadback()!.inspectArena().camera).toMatchObject({ mode: "stageWide", radius: cap });
      } finally {
        scene.dispose();
      }
    }
  }, 60_000);

  it("hands user-image textures to the strict loader and fails fast when the bytes are not held", async () => {
    const fetcher = serveFiles();
    const canvas = await file("assets/environments/arenas/shared/ring/textures/canvas/canvas_raw.png");
    const banner = await file("assets/environments/arenas/shared/textures/ceiling_banners/raw_is_war_banner.png");
    const sha = createHash("sha256").update(canvas).digest("hex");
    const bannerSha = createHash("sha256").update(banner).digest("hex");
    const missing = "0".repeat(64);
    // Mirrors acquireImageUrls(...).resolve: bundled paths through the asset map, held imports as blob URLs.
    const lease = (held: readonly string[]) => vi.fn((value: string) => {
      if (!isUserImageRef(value)) return resolver(value);
      const id = userImageId(value);
      return id && held.includes(id) ? `blob:vpg-test/${id}` : null;
    });
    const custom = userArena("user-rr-images", "royal_rumble", {
      ...piecesOf("royal_rumble"),
      ringTextures: { mat_canvas: userImageRef(sha), mat_apron: userImageRef(sha), canvasColor: "#ffeedd" },
      arenaTextures: { mat_floor_ringside: userImageRef(sha), mat_ceiling_banners: userImageRef(bannerSha), barricadeColor: "rgb(10, 20, 30)" },
    });

    const resolveTexture = lease([sha, bannerSha]);
    const scene = new MatchArenaScene(null, sceneInput(custom), { engine: makeEngine(), resolveTexture, strictSkins: true });
    try {
      await scene.load();
      expect(scene.presetId).toBe("B2-RR");
      expect(resolveTexture).toHaveBeenCalledWith(userImageRef(sha));
      expect(resolveTexture).toHaveBeenCalledWith(userImageRef(bannerSha));
      expect(resolveTexture).toHaveBeenCalledWith(custom.floor);
      // Character models still come from the input's bundled resolver.
      expect(resolveTexture).not.toHaveBeenCalledWith(AUSTIN);
      expect(fetcher).toHaveBeenCalledWith(resolver(AUSTIN), expect.any(Object));
      expect(fetcher.mock.calls.some(([url]) => String(url).startsWith("blob:"))).toBe(false);
      await scene.verifyInitialPose(await faceOff([AUSTIN, AKI]));
      expect(scene.developmentReadback()!.inspect().map(view => view.status)).toEqual(["ready", "ready"]);
    } finally {
      scene.dispose();
    }

    const unheld = userArena("user-rr-missing", "royal_rumble", { ringTextures: { mat_canvas: userImageRef(missing) } });
    const failing = new MatchArenaScene(null, sceneInput(unheld), { engine: makeEngine(), resolveTexture: lease([sha]), loadCharacter });
    await expect(failing.load()).rejects.toThrow(`${userImageRef(missing)}: required asset is missing`);
    // A failed load disposes the scene; rendering afterwards is a no-op.
    expect(() => failing.render([], 1)).not.toThrow();
  }, 60_000);

  it("instantiates independent per-slot rigs for a same-model mirror from one shared byte read", async () => {
    serveFiles();
    const read = vi.fn(async (path: string) => Uint8Array.from(await file(path)).buffer);
    const models = new CombatModelResources(path => read(path));
    const edge = resolveSinglesWrestler("edge", 0);
    const mirror = resolveSinglesWrestler("edge", 1);
    const participants = [edge, mirror].map(({ index, modelPath }) => ({ index, modelPath }));
    const scene = new MatchArenaScene(null, sceneInput(bundledArenaById("royalrumble")!, participants), {
      engine: makeEngine(), modelBytes: path => models.bytes(path), strictSkins: true,
    });
    try {
      await scene.load();
      expect(read).toHaveBeenCalledTimes(1);
      const wrestlers = await faceOff([edge.modelPath, mirror.modelPath]);
      await scene.verifyInitialPose(wrestlers);
      scene.render(wrestlers, 1, undefined, 1);
      const [a, b] = scene.developmentReadback()!.inspect();
      expect([a.index, b.index]).toEqual([0, 1]);
      expect(a.path).toBe(b.path);
      expect(a.skeletonId).not.toBe(b.skeletonId);
      expect(new Set([...a.jointIds, ...b.jointIds]).size).toBe(38);
      expect(new Set([...a.primitiveIds, ...b.primitiveIds]).size).toBe(a.primitiveIds.length + b.primitiveIds.length);
      for (const view of [a, b]) {
        expect(view.status).toBe("ready");
        for (const [joint, [x, y, z]] of view.joints.entries()) {
          const committed = wrestlers[view.index].body!.pose[joint];
          expect(Math.hypot(x * 100 - committed.x, y * 100 - committed.y, z * 100 - committed.z)).toBeLessThan(0.001);
        }
      }
      // Mirrors stand on opposite sides of the ring.
      expect(Math.sign(a.joints[0][0])).toBe(-1);
      expect(Math.sign(b.joints[0][0])).toBe(1);
    } finally {
      scene.dispose();
      models.dispose();
    }
  }, 60_000);

  it("validates the participant list", () => {
    const arena = bundledArenaById("raw")!;
    const engine = makeEngine();
    try {
      expect(() => new MatchArenaScene(null, sceneInput(arena, [{ index: 0, modelPath: AUSTIN }, { index: 0, modelPath: AKI }]), { engine }))
        .toThrow(/distinct non-negative slot indices/);
      expect(() => new MatchArenaScene(null, sceneInput(arena, []), { engine })).toThrow(/distinct non-negative slot indices/);
      expect(() => new MatchArenaScene(null, sceneInput(arena, [{ index: 0, modelPath: "" }]), { engine })).toThrow(/model path/);
    } finally {
      engine.dispose();
    }
  });
});

describe("strict skins", () => {
  it("rejects a production load whose model fails instead of falling back to the skeleton", async () => {
    serveFiles();
    const failingLoad = vi.fn(async (scene: Scene, path: string) => {
      if (path === AKI) throw new Error("HTTP 404");
      return loadCharacterContainer(scene, await file(path), true);
    });
    const options: MatchArenaSceneOptions = { engine: makeEngine(), loadCharacter: failingLoad, strictSkins: true };
    const scene = new MatchArenaScene(null, sceneInput(bundledArenaById("raw")!), options);
    await expect(scene.load()).rejects.toThrow(`${AKI}: HTTP 404`);
  }, 30_000);

  it("rejects missing pose channels in production and keeps the dev skeleton fallback", async () => {
    serveFiles();
    const scene = new MatchArenaScene(null, sceneInput(bundledArenaById("raw")!), { engine: makeEngine(), loadCharacter, strictSkins: true });
    try {
      await scene.load();
      const wrestlers = await faceOff([AUSTIN, AKI]);
      wrestlers[1].body!.poseChannels = undefined;
      await expect(scene.verifyInitialPose(wrestlers)).rejects.toThrow(`P2 ${AKI}: skinned pose channels are missing`);
      await expect(scene.verifyInitialPose(wrestlers.slice(0, 1))).rejects.toThrow(`P2 ${AKI}: no committed pose to render`);
    } finally {
      scene.dispose();
    }

    const engine = makeEngine();
    const viewsScene = new Scene(engine);
    viewsScene.useRightHandedSystem = true;
    new FreeCamera("inspect", new Vector3(0, 2, 5), viewsScene);
    const load = async (path: string) => loadCharacterContainer(viewsScene, await file(path), true);
    const strict = new CombatCharacterViews(viewsScene, jointParents, undefined, load, { allowSkeletonFallback: false });
    const dev = new CombatCharacterViews(viewsScene, jointParents, undefined, load);
    try {
      expect(strict.allowSkeletonFallback).toBe(false);
      expect(dev.allowSkeletonFallback).toBe(true);
      const wrestlers = await faceOff([AUSTIN, AKI]);
      for (const views of [strict, dev]) {
        await views.setModel(0, AUSTIN);
        views.failModel(1, "assets/characters/models/missing.glb", new Error("HTTP 404"));
        expect(views.hasRig(0)).toBe(true);
        expect(views.hasRig(1)).toBe(false);
        expect(views.status(1)).toBe("error");
      }
      await viewsScene.whenReadyAsync();
      expect(() => strict.applyPoses(wrestlers, 1)).toThrow("assets/characters/models/missing.glb: HTTP 404");
      dev.applyPoses(wrestlers, 1);
      expect(dev.inspect()[1].overlays.skeleton).toBe(true);
      // The strict view never draws the fallback skeleton for the failed slot.
      expect(strict.inspect()[1].overlays.skeleton).toBe(false);
    } finally {
      strict.dispose();
      dev.dispose();
      engine.dispose();
    }
  }, 30_000);

  it("keeps the Match Dev fixture satisfying the narrow input", () => {
    const fixture = resolveMatchDevFixture();
    const input: MatchArenaSceneInput = fixture;
    expect(matchArenaPresetFor(input.arena)).toBe(RAW_MATCH_ARENA_PRESET);
  });
});
