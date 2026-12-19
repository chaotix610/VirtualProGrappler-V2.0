import { readFile } from "node:fs/promises";
import { FreeCamera, NullEngine, Scene, Vector3 } from "@babylonjs/core";
import { expect, it, vi } from "vitest";
import analysis from "../../docs/animations/raw-arena-alignment-packet/analysis.json";
import { combatCatalog } from "@/data/combat/catalog";
import { clipDefinition } from "@/data/combat/animations";
import { numericClip } from "@/data/combat/clips";
import { resolveMatchDevFixture } from "@/data/combat/matchDevFixture";
import { jointNames, jointParents } from "@/data/combat/skeleton";
import { availableAttack } from "@/game/combat/attackSelection";
import { AnimationPlayer } from "@/game/combat/animation";
import { Wrestler } from "@/game/combat/Wrestler";
import { disposeArena, loadArena } from "@/renderer/ArenaLoader";
import { loadCharacterContainer } from "@/renderer/CombatCharacterRig";
import { CombatCharacterViews } from "@/renderer/CombatCharacterViews";
import { MatchArenaScene } from "@/renderer/MatchArenaScene";
import { MATCH_STEPS, RAW_MATCH_ARENA_PRESET } from "@/renderer/matchArenaPresets";
import { createWinnerPresentation, WINNER_TAUNT_SLOT } from "@/ui/combat/matchWinnerPresentation";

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
    // STAGE-D4: ceiling glows follow the stage-invariant ceiling group (= RAW's environment wrapper).
    expect(glow?.parent).toBe("match-ceiling");
    expect(glow?.position[0]).toBeCloseTo(6.426, 2);
    expect(data.steps.map(step => Math.sign(step.position[0]))).toEqual([1, -1]);
    for (const step of data.steps) expect(step.bounds.max[1]).toBeCloseTo(0.9, 4);

    const views = dev.inspect();
    const primitives = views.flatMap(view => view.primitiveIds);
    expect(data.lights.map(light => light.name)).toEqual(["arena-fill", "wrestler-fill", "wrestler-key", "wrestler-rim"]);
    const [ambient, fill, key, rim] = data.lights;
    expect(ambient).toMatchObject({ name: "arena-fill", intensity: 1 });
    expect(ambient.includedMeshes.length).toBeGreaterThan(100);
    expect(ambient.includedMeshes.some(id => primitives.includes(id))).toBe(false);
    expect(fill).toMatchObject({ name: "wrestler-fill", intensity: 0.55, groundColor: [0.24, 0.24, 0.26], includedMeshes: primitives });
    expect(key).toMatchObject({ name: "wrestler-key", intensity: 1.6, direction: [0.35, -0.8, 0.6], includedMeshes: primitives });
    // Stage 2B: cool back light toward the -Z match camera, scoped to the wrestlers only.
    expect(rim).toMatchObject({
      name: "wrestler-rim", intensity: 0.52, direction: [-0.35, -0.45, -0.82], diffuse: [0.88, 0.93, 1], includedMeshes: primitives,
    });
    expect(RAW_MATCH_ARENA_PRESET.lighting).toMatchObject({
      id: "D", arenaFill: 1, wrestlerFill: 0.55, wrestlerKey: 1.6, wrestlerGround: [0.24, 0.24, 0.26], wrestlerRim: 0.52,
    });
    for (const { index, status, joints, overlays } of views) {
      expect(status).toBe("ready");
      expect(overlays).toEqual({ skeleton: false, hitBounds: false, focus: false });
      for (const [i, [x, y, z]] of joints.entries()) {
        const committed = wrestlers[index].body!.pose[i];
        expect(Math.hypot(x * 100 - committed.x, y * 100 - committed.y, z * 100 - committed.z)).toBeLessThan(0.001);
      }
    }

    const slot0Radii = Array.from({ length: 19 }, (_, joint) => 15 + joint);
    const slot1Radii = Array.from({ length: 19 }, (_, joint) => 35 + joint);
    arena.setHitRadii(0, slot0Radii);
    arena.setHitRadii(1, slot1Radii);
    arena.overlays = { skeleton: true, hitBounds: true, focus: true, floorWalls: true };
    arena.setCameraPreset("stageWide");
    arena.setOrbitEnabled(true);
    arena.render(wrestlers, 0.5);
    expect(dev.inspectArena()).toMatchObject({ floorWalls: true, camera: { mode: "stageWide", radius: 15.75, orbitEnabled: true } });
    const withBounds = dev.inspect();
    expect(withBounds[0].overlays).toEqual({ skeleton: true, hitBounds: true, focus: true });
    expect(withBounds[1].overlays).toEqual({ skeleton: true, hitBounds: true, focus: true });
    expect(withBounds[0].hitRadii).toEqual(slot0Radii);
    expect(withBounds[1].hitRadii).toEqual(slot1Radii);
    expect(withBounds[0].hitCircles).toHaveLength(19);
    expect(withBounds[1].hitCircles).toHaveLength(19);
    slot0Radii.forEach((radius, joint) => expect(withBounds[0].hitCircles![joint]).toBeCloseTo(radius * 0.01, 5));
    slot1Radii.forEach((radius, joint) => expect(withBounds[1].hitCircles![joint]).toBeCloseTo(radius * 0.01, 5));
    // Updating or clearing slot 0 never disturbs slot 1's overlay vector.
    arena.setHitRadii(0, undefined);
    arena.render(wrestlers, 0.5);
    const isolated = dev.inspect();
    expect(isolated[0].hitRadii).toBeNull();
    expect(isolated[0].hitCircles).toBeNull();
    expect(isolated[0].overlays.hitBounds).toBe(false);
    expect(isolated[1].hitRadii).toEqual(slot1Radii);
    expect(isolated[1].hitCircles![4]).toBeCloseTo(slot1Radii[4] * 0.01, 5);

    arena.setOrbitEnabled(false);
    arena.setCameraPreset("highAngle");
    arena.render(wrestlers, 1);
    expect(dev.inspectArena().camera).toMatchObject({ mode: "highAngle", orbitEnabled: false, beta: 1.16, radius: 10.5 });
  } finally {
    arena.dispose();
  }
}, 20_000);

it("keeps per-slot hit radii independent of an instantiated rig and converts fallback overlays to metres", async () => {
  const { engine, scene } = fixtureScene();
  const definition = clipDefinition(11737);
  const clip = numericClip(Uint8Array.from(await assets(definition.path)).buffer, definition, jointNames);
  const wrestlers = [0, 1].map(index => {
    const w = new Wrestler(index, {
      body: { position: { x: index ? 110 : -110, y: 90, z: 0 }, yaw: index ? -90 : 90, speed: 2, movementStyle: 0 },
    });
    w.body!.animation = new AnimationPlayer(clip, true, true);
    w.body!.commitPose(true);
    return w;
  });
  const path = "assets/characters/models/steve_austin.glb";
  const load = vi.fn(async () => loadCharacterContainer(scene, await assets(path), true));
  const views = new CombatCharacterViews(scene, jointParents, undefined, load);
  try {
    expect(() => views.setHitRadii(0, Array(18).fill(10))).toThrow(RangeError);
    expect(() => views.setHitRadii(0, [-1, ...Array(18).fill(10)])).toThrow(RangeError);
    const p1Radii = Array.from({ length: 19 }, (_, joint) => 12 + joint);
    const p2Radii = Array.from({ length: 19 }, (_, joint) => 40 + joint);
    views.setHitRadii(0, p1Radii);
    views.setHitRadii(1, p2Radii);
    await views.setModel(0, path);
    await scene.whenReadyAsync();
    views.failModel(1, "assets/characters/models/missing.glb", new Error("HTTP 404"));
    views.overlays = { skeleton: false, hitBounds: true, focus: false };
    views.applyPoses(wrestlers, 1);
    const [skinned, fallback] = views.inspect();
    expect(skinned.status).toBe("ready");
    expect(fallback.status).toBe("error");
    expect(fallback.overlays).toEqual({ skeleton: true, hitBounds: true, focus: false });
    expect(skinned.hitRadii).toEqual(p1Radii);
    expect(fallback.hitRadii).toEqual(p2Radii);
    expect(skinned.hitCircles![4]).toBeCloseTo(p1Radii[4] * 0.01, 5);
    expect(fallback.hitCircles![4]).toBeCloseTo(p2Radii[4] * 0.01, 5);
  } finally {
    views.dispose();
    engine.dispose();
  }
});

it("renders a detached slot-235 winner pose override without mutating simulation wrestler bodies", async () => {
  serveGlbs();
  const fixture = { ...resolveMatchDevFixture(), resolveAsset: resolver };
  const arena = new MatchArenaScene(null, fixture, { engine: makeEngine() });
  try {
    const idleDef = clipDefinition(11737);
    const idleClip = numericClip(Uint8Array.from(await assets(idleDef.path)).buffer, idleDef, jointNames);
    const tauntMove = availableAttack(fixture.participants[0].moveset, WINNER_TAUNT_SLOT, combatCatalog)!;
    const tauntDef = clipDefinition(tauntMove.master.actorFile);
    const tauntClip = numericClip(Uint8Array.from(await assets(tauntDef.path)).buffer, tauntDef, jointNames);
    const clipMap = new Map([[idleClip.file, idleClip], [tauntClip.file, tauntClip]]);
    const clips = { get: (file: number) => { const c = clipMap.get(file); if (!c) throw new Error(`missing ${file}`); return c; } };

    const wrestlers = fixture.participants.map(({ index, setup, profile, moveset }) => {
      const w = new Wrestler(index, { body: setup, profile, moveset, state: 1 });
      w.body!.animation = new AnimationPlayer(idleClip, true, true);
      w.body!.commitPose(true);
      return w;
    });
    wrestlers[0].body!.focus = wrestlers[1];
    wrestlers[1].body!.focus = wrestlers[0];
    const simPosBefore = { ...wrestlers[0].body!.position };
    const simYawBefore = wrestlers[0].body!.yaw;
    const simFrameBefore = wrestlers[0].frame;
    const simPoseBefore = wrestlers[0].body!.pose.map(p => ({ ...p }));

    const presentation = createWinnerPresentation(wrestlers[0], clips, combatCatalog);
    expect(presentation).not.toBeNull();
    for (let i = 0; i < Math.min(12, presentation!.duration); i++) presentation!.step();

    await arena.load();
    const dev = arena.developmentReadback()!;
    expect(dev.blendTicks()).toBe(3);
    arena.render(wrestlers, 1, undefined, 10);
    // Switching into a detached slot-235 pose override resets blend on the overridden slot so it renders exact.
    arena.render(wrestlers, 1, presentation!.overrideMap(1), 11);
    const views = dev.inspect();
    const detachedHead = presentation!.detached.body!.pose[4];
    const renderedHead = views[0].joints[4];
    expect(Math.hypot(renderedHead[0] * 100 - detachedHead.x, renderedHead[1] * 100 - detachedHead.y, renderedHead[2] * 100 - detachedHead.z)).toBeLessThan(0.01);
    expect(views[0].blending).toBe(false);
    dev.setBlendTicks(0);
    expect(arena.blendTicks).toBe(0);
    dev.resetBlend();

    // Simulation body remained 100% untouched.
    expect(wrestlers[0].body!.position).toEqual(simPosBefore);
    expect(wrestlers[0].body!.yaw).toBe(simYawBefore);
    expect(wrestlers[0].frame).toBe(simFrameBefore);
    expect(wrestlers[0].body!.pose).toEqual(simPoseBefore);
  } finally {
    arena.dispose();
  }
}, 20_000);
