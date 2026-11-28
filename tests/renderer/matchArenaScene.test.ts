import { readFile } from "node:fs/promises";
import { FreeCamera, NullEngine, Scene, Vector3 } from "@babylonjs/core";
import { expect, it, vi } from "vitest";
import analysis from "../../docs/animations/raw-arena-alignment-packet/analysis.json";
import { clipDefinition } from "@/data/combat/animations";
import { numericClip } from "@/data/combat/clips";
import { resolveMatchDevFixture } from "@/data/combat/matchDevFixture";
import { jointNames, jointParents } from "@/data/combat/skeleton";
import { AnimationPlayer } from "@/game/combat/animation";
import { Wrestler } from "@/game/combat/Wrestler";
import { disposeArena, loadArena } from "@/renderer/ArenaLoader";
import { loadCharacterContainer } from "@/renderer/CombatCharacterRig";
import { CombatCharacterViews } from "@/renderer/CombatCharacterViews";
import { MatchArenaScene } from "@/renderer/MatchArenaScene";
import { MATCH_STEPS, RAW_MATCH_ARENA_PRESET } from "@/renderer/matchArenaPresets";

const assets = (path: string) => readFile(new URL(`../../${path}`, import.meta.url));
const resolver = (path: string) => `https://arena.test/${path}`;
const stepsTexture = "assets/environments/arenas/shared/textures/ring_steps.png";
const strict = { strict: true, staticLightCards: true };
const makeEngine = () => new NullEngine({
  renderWidth: 960, renderHeight: 600, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 4,
});

function serveGlbs() {
  const fetcher = vi.fn(async (url: string) => {
    const path = new URL(url).pathname.slice(1);
    return new Response(Uint8Array.from(await assets(path)));
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

function fixtureScene(engine = makeEngine()) {
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  new FreeCamera("inspect", new Vector3(0, 2, 5), scene);
  return { scene, engine };
}

function assertEmpty(scene: Scene) {
  expect(scene.meshes).toHaveLength(0);
  expect(scene.materials).toHaveLength(0);
  // Babylon's shared PBR lookup belongs to the scene for as long as it lives.
  expect(scene.textures.filter(texture => texture !== scene.environmentBRDFTexture)).toHaveLength(0);
  expect(scene.getGlowLayerByName("lightCardBloom")).toBeNull();
}

it("uses the measured B2 transforms, including the uniform platform and step quaternions", () => {
  for (const [name, value] of Object.entries(analysis.candidates.B2.groups)) {
    const { position, scaling, rotationQuaternion_xyzw } = value.babylon_transform_node;
    expect(RAW_MATCH_ARENA_PRESET.groups[name as keyof typeof RAW_MATCH_ARENA_PRESET.groups]).toEqual({
      position, scaling, rotationQuaternion: rotationQuaternion_xyzw,
    });
  }
  expect(MATCH_STEPS).toEqual(analysis.candidates.B2.steps.map(row => ({
    corner: row.corner, position: row.position, scaling: row.scaling, rotationQuaternion: row.quaternion,
  })));
});

it("cleans partial strict imports and names the missing environment piece", async () => {
  const fetcher = serveGlbs();
  const { arena } = resolveMatchDevFixture();
  const { engine, scene } = fixtureScene();
  try {
    await expect(loadArena(scene, arena, path => path === arena.barricade ? null : resolver(path), strict))
      .rejects.toThrow(arena.barricade!);
    expect(fetcher).toHaveBeenCalledWith(resolver(arena.floor!), expect.any(Object));
    assertEmpty(scene);
  } finally {
    engine.dispose();
  }
});

it("attaches the required path to an invalid GLB error", async () => {
  const { arena } = resolveMatchDevFixture();
  const fetcher = serveGlbs();
  const localFetch = fetcher.getMockImplementation()!;
  fetcher.mockImplementation(url => url.endsWith(arena.floor!)
    ? Promise.resolve(new Response(Uint8Array.from([37, 27, 21])))
    : localFetch(url));
  const { engine, scene } = fixtureScene();
  try {
    await expect(loadArena(scene, arena, resolver, strict)).rejects.toThrow(arena.floor!);
    assertEmpty(scene);
  } finally {
    engine.dispose();
  }
});

it("aborts a pending GLB request, disposes earlier imports and ignores late bytes", async () => {
  const { arena } = resolveMatchDevFixture();
  const fetcher = serveGlbs();
  const localFetch = fetcher.getMockImplementation()!;
  let finish!: (response: Response) => void;
  const held = new Promise<Response>(resolve => { finish = resolve; });
  fetcher.mockImplementation(url => url.endsWith(arena.floor!) ? held : localFetch(url));
  const { engine, scene } = fixtureScene();
  const controller = new AbortController();
  try {
    const loading = loadArena(scene, arena, resolver, { ...strict, signal: controller.signal });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledWith(resolver(arena.floor!), { signal: controller.signal }));
    expect(scene.meshes.length).toBeGreaterThan(0);
    const rejected = expect(loading).rejects.toThrow(arena.floor!);
    controller.abort();
    await rejected;
    finish(new Response(Uint8Array.from(await assets(arena.floor!))));
    assertEmpty(scene);
  } finally {
    engine.dispose();
  }
});

it.each(["success", "failure", "abort"] as const)("awaits a strict steps texture through %s", async outcome => {
  serveGlbs();
  const { arena } = resolveMatchDevFixture();
  const { engine, scene } = fixtureScene();
  const controller = new AbortController();
  const create = engine.createTexture.bind(engine);
  let complete: (() => void) | undefined;
  let fail: (() => void) | undefined;
  vi.spyOn(engine, "createTexture").mockImplementation((...args) => {
    if (args[0] !== resolver(stepsTexture)) return create(...args);
    const [, , , , , onLoad, onError] = args;
    args[5] = null;
    const texture = create(...args);
    texture.isReady = false;
    complete = () => { texture.isReady = true; onLoad?.(texture); };
    fail = () => { onError?.("decode failed", null); };
    return texture;
  });
  try {
    const loading = loadArena(scene, arena, resolver, { ...strict, signal: controller.signal });
    const settled = vi.fn();
    void loading.then(settled, settled);
    await vi.waitFor(() => expect(complete).toBeDefined());
    expect(settled).not.toHaveBeenCalled();
    if (outcome === "success") {
      complete!();
      const loaded = await loading;
      expect(loaded.warnings).toEqual([]);
      expect(scene.getGlowLayerByName("lightCardBloom")).toBeTruthy();
      disposeArena(loaded);
    } else {
      const rejected = expect(loading).rejects.toThrow(stepsTexture);
      if (outcome === "abort") controller.abort();
      else fail!();
      await rejected;
    }
    assertEmpty(scene);
  } finally {
    engine.dispose();
  }
}, 20_000);

it("shares one scene-local character container but owns independent slot rigs", async () => {
  const { engine, scene } = fixtureScene();
  const path = "assets/characters/models/steve_austin.glb";
  const load = vi.fn(async () => loadCharacterContainer(scene, await assets(path), true));
  const views = new CombatCharacterViews(scene, jointParents, undefined, load);
  try {
    await Promise.all([views.setModel(0, path), views.setModel(1, path)]);
    expect(load).toHaveBeenCalledTimes(1);
    const [a, b] = views.inspect();
    expect(a.skeletonId).not.toBe(b.skeletonId);
    expect(new Set([...a.jointIds, ...b.jointIds]).size).toBe(38);
    expect(a.animationGroupCount).toBe(0);
    expect(b.animationGroupCount).toBe(0);
  } finally {
    views.dispose();
    engine.dispose();
  }
});

it("loads the actual RAW assets, positions both wrestlers, and splits lighting and overlays", async () => {
  serveGlbs();
  const fixture = { ...resolveMatchDevFixture(), resolveAsset: resolver };
  const arena = new MatchArenaScene(null, fixture, { engine: makeEngine() });
  try {
    const definition = clipDefinition(11737);
    const clip = numericClip(Uint8Array.from(await assets(definition.path)).buffer, definition, jointNames);
    const wrestlers = fixture.participants.map(({ index, setup }) => {
      const w = new Wrestler(index, { body: setup });
      w.body!.animation = new AnimationPlayer(clip, true, true);
      w.body!.commitPose(true);
      return w;
    });
    wrestlers[0].body!.focus = wrestlers[1];
    wrestlers[1].body!.focus = wrestlers[0];
    expect(arena.load()).toBe(arena.load());
    await arena.load();
    arena.render(wrestlers, 1);
    const dev = arena.developmentReadback()!;
    const data = dev.inspectArena();
    expect(data).toMatchObject({ ready: true, rightHanded: true, preset: "B2", lightingPreset: "D", bloom: true, floorWalls: false });
    expect(data.counts).toEqual({ ring: 70, steps: 4, arena: 32, ceiling: 57 });
    expect(data.wrappers).toEqual(RAW_MATCH_ARENA_PRESET.groups);
    expect(data.camera).toMatchObject({ mode: "default", orbitEnabled: false, ...RAW_MATCH_ARENA_PRESET.camera.default, fov: 0.8, minZ: 0.1 });
    expect(data.landmarks.find(mesh => mesh.name === "canvas")?.bounds.max[1]).toBeCloseTo(0.9, 5);
    const glow = data.landmarks.find(mesh => mesh.name === "glow_01");
    expect(glow?.parent).toBe("match-environment");
    expect(glow?.position[0]).toBeCloseTo(6.426, 2);
    expect(data.steps.map(step => Math.sign(step.position[0]))).toEqual([1, -1]);
    for (const step of data.steps) expect(step.bounds.max[1]).toBeCloseTo(0.9, 4);

    const views = dev.inspect();
    const primitives = views.flatMap(view => view.primitiveIds);
    const [ambient, fill, key] = data.lights;
    expect(ambient).toMatchObject({ name: "arena-fill", intensity: 1 });
    expect(ambient.includedMeshes.length).toBeGreaterThan(100);
    expect(ambient.includedMeshes.some(id => primitives.includes(id))).toBe(false);
    expect(fill).toMatchObject({ name: "wrestler-fill", intensity: 0.55, includedMeshes: primitives });
    expect(key).toMatchObject({ name: "wrestler-key", intensity: 1.6, direction: [0.35, -0.8, 0.6], includedMeshes: primitives });
    for (const { index, status, joints, overlays } of views) {
      expect(status).toBe("ready");
      expect(overlays).toEqual({ skeleton: false, hitBounds: false, focus: false });
      for (const [i, [x, y, z]] of joints.entries()) {
        const committed = wrestlers[index].body!.pose[i];
        expect(Math.hypot(x * 100 - committed.x, y * 100 - committed.y, z * 100 - committed.z)).toBeLessThan(0.001);
      }
    }

    arena.setHitRadii(Array(19).fill(30));
    arena.overlays = { skeleton: true, hitBounds: true, focus: true, floorWalls: true };
    arena.setCameraPreset("stageWide");
    arena.setOrbitEnabled(true);
    arena.render(wrestlers, 0.5);
    expect(dev.inspectArena()).toMatchObject({ floorWalls: true, camera: { mode: "stageWide", radius: 15.75, orbitEnabled: true } });
    expect(dev.inspect()[0].overlays).toEqual({ skeleton: true, hitBounds: true, focus: true });
    arena.setOrbitEnabled(false);
    arena.setCameraPreset("highAngle");
    arena.render(wrestlers, 1);
    expect(dev.inspectArena().camera).toMatchObject({ mode: "highAngle", orbitEnabled: false, beta: 1.16, radius: 10.5 });
  } finally {
    arena.dispose();
  }
}, 20_000);
