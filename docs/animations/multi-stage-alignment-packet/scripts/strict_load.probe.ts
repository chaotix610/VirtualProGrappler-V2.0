/**
 * Read-only Babylon NullEngine probe for the multi-stage arena alignment packet.
 *
 * Runs the repository's real `loadArena(scene, arena, resolver, { strict: true, staticLightCards: true })` (exactly the
 * options MatchArenaScene uses) on every bundled arena and on Arena Editor-style user arenas, with real GLB bytes read
 * from disk through a stubbed `fetch`. NullEngine accepts any texture URL, so every texture value is also checked on disk
 * and sniffed with the app's own `sniffImage` (src/data/save/images.ts). For each load it records:
 *   - success / the strict error, mesh counts, warnings, zero-vertex, disabled and invisible meshes;
 *   - right- vs left-handed world bounds of ALL meshes (billboard cards by world translation);
 *   - light cards (kind, billboard, parent after load);
 *   - the proposed stage-keyed wrappers from analysis.json applied exactly like MatchArenaScene.applyAlignment, with
 *     landmark read-back and the drift of every detached card against M · authored.
 * Nothing in the repository is written; the JSON goes to $PROBE_OUT.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { AbstractMesh, FreeCamera, NullEngine, PBRMaterial, Quaternion, Scene, TransformNode, Vector3 } from "@babylonjs/core";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { arenaParts, bundledArenaById, bundledArenaIds, type ArenaData } from "@/data/arenas";
import { resolveAsset } from "@/data/assets";
import { isUserImageRef, sniffImage, userImageId, userImageRef } from "@/data/save/images";
import { stageById } from "@/data/stages";
import { colorTargets, TEXTURE_SLOTS } from "@/data/textureSlots";
import { allArenaMeshes, disposeArena, isLightCard, loadArena, type LoadedArena } from "@/renderer/ArenaLoader";
import { MATCH_STEPS, matchRingGroup, RAW_MATCH_ARENA_PRESET } from "@/renderer/matchArenaPresets";

const REPO = process.cwd();
const OUT = process.env.PROBE_OUT!;
const analysis = JSON.parse(readFileSync(process.env.PROBE_ANALYSIS!, "utf8"));
type V3 = [number, number, number];
type TRS = { position: V3; scaling: V3; rotationQuaternion: [number, number, number, number] };
const round = (v: number, d = 6) => Math.round(v * 10 ** d) / 10 ** d;
const v3 = (v: Vector3): V3 => [round(v.x), round(v.y), round(v.z)];

// ---- asset serving: bundled paths through the app's resolveAsset (+ file must exist), user images through held ids
const urlToPath = new Map<string, string>();
const userImages = new Map<string, Uint8Array>();
const textureChecks = new Map<string, { exists: boolean; bundled: boolean; sniff: ReturnType<typeof sniffImage> }>();
function bundledResolver(path: string): string | null {
  const url = resolveAsset(path);
  const exists = existsSync(join(REPO, path));
  if (!textureChecks.has(path) && !path.endsWith(".glb")) {
    textureChecks.set(path, { exists, bundled: url !== null, sniff: exists ? sniffImage(new Uint8Array(readFileSync(join(REPO, path)))) : null });
  }
  if (!url || !exists) return null;
  urlToPath.set(url, path);
  return url;
}
/** Mirrors acquireImageUrls().resolve (src/data/userImages.ts): bundled paths via the asset map, held imports via blob URLs. */
function userResolver(held: Set<string>) {
  return (value: string): string | null => {
    if (!isUserImageRef(value)) return bundledResolver(value);
    const id = userImageId(value);
    return id && held.has(id) ? `blob:vpg-probe/${id}` : null;
  };
}
// Re-stubbed before each test: the config's unstubGlobals restores globals between tests.
beforeEach(() => {
  vi.stubGlobal("fetch", async (url: string) => {
    const path = urlToPath.get(String(url));
    if (!path) return new Response(null, { status: 404 });
    return new Response(Uint8Array.from(readFileSync(join(REPO, path))));
  });
});

function fresh(rightHanded: boolean) {
  const engine = new NullEngine({ renderWidth: 960, renderHeight: 600, textureSize: 64, deterministicLockstep: false, lockstepMaxSteps: 4 });
  const scene = new Scene(engine);
  scene.useRightHandedSystem = rightHanded;
  const camera = new FreeCamera("probe", new Vector3(0, 5.37, -8.9), scene);
  camera.setTarget(new Vector3(0, 1.8, 1.5));
  scene.activeCamera = camera;
  return { engine, scene };
}

const groupsOf = (l: LoadedArena) => ({ ring: l.ring, steps: l.steps, arena: l.arena, ceiling: l.ceiling });
function meshRows(l: LoadedArena) {
  return Object.entries(groupsOf(l)).flatMap(([group, list]) => list.map((m, index) => {
    m.computeWorldMatrix(true);
    const b = m.getBoundingInfo().boundingBox;
    return { key: `${group}/${index}/${m.name}`, group, name: m.name, vertices: m.getTotalVertices(), billboard: m.billboardMode !== 0,
      lightCard: isLightCard(m), parent: m.parent?.name ?? null, material: m.material?.name ?? null,
      enabled: m.isEnabled(), visible: m.isVisible, visibility: m.visibility,
      min: v3(b.minimumWorld), max: v3(b.maximumWorld), translation: v3(m.getAbsolutePosition()) };
  }));
}

async function load(arena: ArenaData, resolver: (v: string) => string | null, rightHanded = true) {
  const { engine, scene } = fresh(rightHanded);
  const t0 = performance.now();
  try {
    const loaded = await loadArena(scene, arena, resolver, { strict: true, staticLightCards: true });
    return { engine, scene, loaded, ms: Math.round(performance.now() - t0), error: null as string | null };
  } catch (e) {
    engine.dispose();
    return { engine: null, scene: null, loaded: null, ms: Math.round(performance.now() - t0), error: e instanceof Error ? e.message : String(e) };
  }
}

function summary(l: LoadedArena, arena: ArenaData) {
  const rows = meshRows(l);
  const textured: Record<string, string[]> = {};
  const colors: Record<string, string> = {};
  for (const m of allArenaMeshes(l)) {
    const mat = m.material;
    if (!(mat instanceof PBRMaterial) || !mat.name) continue;
    const url = (mat.albedoTexture as { url?: string } | null)?.url ?? null;
    if (url && !url.startsWith("data:")) {
      const path = urlToPath.get(url) ?? url;
      (textured[mat.name] ??= []).includes(path) || textured[mat.name].push(path);
    }
  }
  for (const [key, value] of Object.entries({ ...arena.ringTextures, ...arena.arenaTextures })) {
    if (!key.endsWith("Color")) continue;
    const mats = new Set(allArenaMeshes(l).map(m => m.material).filter((m): m is PBRMaterial => m instanceof PBRMaterial && colorTargets(key).includes(m.name)));
    colors[key] = [...mats].map(m => `${m.name}=(${[m.albedoColor.r, m.albedoColor.g, m.albedoColor.b].map(x => round(x, 4)).join(", ")})`).join("; ") || "no target material";
  }
  return {
    counts: Object.fromEntries(Object.entries(groupsOf(l)).map(([k, v]) => [k, v.length])),
    meshesWithGeometry: rows.filter(r => r.vertices > 0).length,
    warnings: l.warnings,
    zeroVertexNonRoot: rows.filter(r => r.vertices === 0 && r.name !== "__root__").map(r => r.key),
    disabledOrInvisible: rows.filter(r => r.vertices > 0 && (!r.enabled || !r.visible || r.visibility === 0)).map(r => r.key),
    lightCards: Object.fromEntries(["flare_", "glow_", "haze_", "beam_"].map(p => [p, rows.filter(r => r.name.startsWith(p)).length])),
    billboardsDetached: rows.filter(r => r.billboard).every(r => r.parent === null),
    billboards: rows.filter(r => r.billboard).length,
    textureSwaps: textured,
    colors,
    materials: [...new Set(allArenaMeshes(l).map(m => m.material?.name).filter(Boolean))].sort(),
  };
}

function mirror(rh: ReturnType<typeof meshRows>, lh: ReturnType<typeof meshRows>) {
  const L = new Map(lh.map(r => [r.key, r]));
  let err = 0, cardErr = 0, compared = 0, cards = 0, missing = 0;
  for (const r of rh) {
    const l = L.get(r.key);
    if (!l) { missing++; continue; }
    if (r.vertices === 0) continue;
    if (r.billboard) {
      cards++;
      cardErr = Math.max(cardErr, Math.abs(r.translation[0] + l.translation[0]), Math.abs(r.translation[1] - l.translation[1]), Math.abs(r.translation[2] - l.translation[2]));
      continue;
    }
    compared++;
    err = Math.max(err, Math.abs(r.min[0] + l.max[0]), Math.abs(r.max[0] + l.min[0]), Math.abs(r.min[1] - l.min[1]),
      Math.abs(r.max[1] - l.max[1]), Math.abs(r.min[2] - l.min[2]), Math.abs(r.max[2] - l.max[2]));
  }
  return { meshesCompared: compared, maxError_RH_equals_LH_mirroredInX_m: round(err, 9), billboardCardsCompared: cards,
    billboardTranslationMaxError_m: round(cardErr, 9), meshesMissingInLH: missing };
}

// ---- proposed stage-keyed preset (analysis.json) applied like MatchArenaScene.applyAlignment (+ a ceiling group)
const STAGE_PRESETS: Record<string, { environment: TRS; ceiling: TRS }> = Object.fromEntries(
  Object.entries(analysis.presets as Record<string, { environment: TRS; ceiling_option_invariant: TRS }>)
    .map(([sid, p]) => [sid, { environment: p.environment, ceiling: p.ceiling_option_invariant }]));

function applyStagePreset(scene: Scene, l: LoadedArena, stage: string, ceilingGroup: boolean) {
  const preset = STAGE_PRESETS[stage];
  const make = (name: string, t: TRS) => {
    const node = new TransformNode(`match-${name}`, scene);
    node.position.set(...t.position);
    node.scaling.set(...t.scaling);
    node.rotationQuaternion = new Quaternion(...t.rotationQuaternion).normalize();
    return node;
  };
  const groups = new Map<string, TransformNode>();
  for (const [name, t] of Object.entries(RAW_MATCH_ARENA_PRESET.groups)) {
    groups.set(name, make(name, name === "environment" ? preset.environment : t as unknown as TRS));
  }
  groups.set("ceiling", make("ceiling", ceilingGroup ? preset.ceiling : preset.environment));
  // Authored world translation of every card that applyLightCards detached (RH: __root__ is the identity).
  const authored = new Map<AbstractMesh, Vector3>();
  for (const m of [...l.arena, ...l.ceiling]) if (!m.parent) authored.set(m, m.getAbsolutePosition().clone());
  const counts: Record<string, number> = {};
  for (const mesh of l.ring) {
    if (mesh.name === "__root__") continue;
    const g = matchRingGroup(mesh.name);
    if (!g) throw new Error(`no B2 group for ${mesh.name}`);
    mesh.parent = groups.get(g)!;
    counts[g] = (counts[g] ?? 0) + 1;
  }
  const steps = l.steps.filter(m => m.name === "ring-steps");
  MATCH_STEPS.forEach((p, i) => {
    steps[i].position.set(...p.position);
    steps[i].scaling.set(...p.scaling);
    steps[i].rotationQuaternion = new Quaternion(...p.rotationQuaternion).normalize();
  });
  for (const [list, group] of [[l.arena, "environment"], [l.ceiling, "ceiling"]] as const) {
    for (const mesh of list) {
      if (!mesh.parent) { mesh.parent = groups.get(group)!; counts[group] = (counts[group] ?? 0) + 1; }
    }
  }
  scene.render();
  // Drift: world translation after wrapping vs M · authored, for every detached card.
  let drift = 0, cards = 0;
  for (const [mesh, a] of authored) {
    if (!mesh.billboardMode) continue;
    const parent = mesh.parent as TransformNode;
    const expected = Vector3.TransformCoordinates(a, parent.computeWorldMatrix(true));
    mesh.computeWorldMatrix(true);
    drift = Math.max(drift, Vector3.Distance(expected, mesh.getAbsolutePosition()));
    cards++;
  }
  const world = (name: string) => {
    const ms = allArenaMeshes(l).filter(m => m.name === name && m.getTotalVertices() > 0);
    if (!ms.length) return null;
    let min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of ms) {
      m.computeWorldMatrix(true);
      const b = m.getBoundingInfo().boundingBox;
      min = Vector3.Minimize(min, b.minimumWorld); max = Vector3.Maximize(max, b.maximumWorld);
    }
    return { min: v3(min), max: v3(max) };
  };
  const sample = [...authored.keys()].filter(m => m.billboardMode).slice(0, 2).concat([...authored.keys()].filter(m => m.billboardMode && m.name.startsWith("flare_")).slice(0, 2))
    .map(m => ({ name: m.name, parent: m.parent?.name, authored: v3(authored.get(m)!), world: v3(m.getAbsolutePosition()) }));
  return { parentedCounts: counts, detachedBillboards: cards, billboardDriftMax_m: round(drift, 9), billboardSample: sample,
    landmarks: { canvas: world("canvas"), floor_ringside: world("floor_ringside"), ringside_barricade: world("ringside_barricade"),
      steps: steps.map(s => { s.computeWorldMatrix(true); const b = s.getBoundingInfo().boundingBox; return { min: v3(b.minimumWorld), max: v3(b.maximumWorld) }; }),
      ceiling_truss_lower: world("ceiling_truss_lower"), center_screen: world("center_screen"), logo: world("logo"),
      entrance_banners: world("entrance_banners"), walkway: world("walkway"), "plane.001": world("plane.001") } };
}

const result: Record<string, unknown> = { babylon: JSON.parse(readFileSync(join(REPO, "node_modules/@babylonjs/core/package.json"), "utf8")).version };
const bundled: Record<string, unknown> = {};
const user: Record<string, unknown> = {};

it("strict-loads every bundled arena in RH and LH, and applies the proposed stage preset", async () => {
  for (const id of bundledArenaIds().sort()) {
    const arena = bundledArenaById(id)!;
    const rh = await load(arena, bundledResolver, true);
    const row: Record<string, unknown> = { stage: arena.stage, hidden: arena.hidden === true, parts: arenaParts(arena).map(p => p.glb),
      strict: rh.error ? { ok: false, error: rh.error } : { ok: true, ms: rh.ms } };
    if (rh.loaded) {
      row.summary = summary(rh.loaded, arena);
      const rhRows = meshRows(rh.loaded);
      const lh = await load(arena, bundledResolver, false);
      row.leftHanded = lh.error ? { ok: false, error: lh.error } : { ok: true };
      if (lh.loaded) {
        row.mirror = mirror(rhRows, meshRows(lh.loaded));
        disposeArena(lh.loaded); lh.engine!.dispose();
      }
      row.preset = applyStagePreset(rh.scene!, rh.loaded, arena.stage!, true);
      disposeArena(rh.loaded); rh.engine!.dispose();
    }
    bundled[id] = row;
  }
  expect(Object.keys(bundled)).toHaveLength(10);
});

it("loads Arena Editor-style user arenas (custom textures, user-image refs, colours, optional slots, both Nitro outers)", async () => {
  const canvasPng = new Uint8Array(readFileSync(join(REPO, "assets/environments/arenas/shared/ring/textures/canvas/canvas_raw.png")));
  const sha = createHash("sha256").update(canvasPng).digest("hex");
  const banner = new Uint8Array(readFileSync(join(REPO, "assets/environments/arenas/shared/textures/ceiling_banners/raw_is_war_banner.png")));
  const shaBanner = createHash("sha256").update(banner).digest("hex");
  userImages.set(sha, canvasPng);
  userImages.set(shaBanner, banner);
  const missing = "0".repeat(64);
  const base = (id: string, stage: string, extra: Partial<ArenaData>): ArenaData => ({ id, displayName: id, stage, ...extra });
  const variants: { name: string; arena: ArenaData; held: string[]; expect: "ok" | "error"; note: string; ceilingGroup?: boolean }[] = [
    { name: "nitro_with_arena_outer", held: [], expect: "ok", note: "monday_nitro + arena_outer.glb: the stage's first listed outer, i.e. the Arena Editor default",
      arena: base("user-nitro-arena-outer", "monday_nitro", { floor: stageById("monday_nitro")!.floors[0], barricade: stageById("monday_nitro")!.barricades[0],
        outer: stageById("monday_nitro")!.outers[0], ringTextures: { canvasColor: "#ffffff" } }) },
    { name: "nitro_stage_only_defaults", held: [], expect: "ok", note: "only `stage` set: floor / barricade / outer fall back to the stage's first pieces",
      arena: base("user-nitro-stage-only", "monday_nitro", {}) },
    { name: "rr_user_images_and_colours", held: [sha, shaBanner], expect: "ok", note: "royal_rumble with user-image refs on canvas, apron, ringside mats, barricade and ceiling banners, plus every colour control",
      arena: base("user-rr-images", "royal_rumble", { ...piecesOf("royal_rumble"),
        ringTextures: { mat_canvas: userImageRef(sha), mat_apron: userImageRef(sha), canvasColor: "rgba(255, 240, 220, 1)", apronColor: "#203080",
          ropeTopColor: "rgba(255, 0, 0, 1)", ropeMiddleColor: "#ffffff", ropeBottomColor: "rgb(0, 0, 255)", postColor: "#111",
          turnbucklePadColor: "rgba(66, 0, 0, 1)", turnbuckleBoltCoverColor: "rgba(0, 0, 0, 0)", ringStepsColor: "#c0c0c0" },
        arenaTextures: { mat_floor_ringside: userImageRef(sha), mat_ringside_barricade: userImageRef(sha), mat_ceiling_banners: userImageRef(shaBanner),
          floorRingsideColor: "#808080", barricadeColor: "rgba(10, 20, 30, 1)" } }) },
    { name: "nitro_no_banner_slot_custom_bundled", held: [], expect: "ok", note: "monday_nitro + nitro_outer, bundled custom textures, no mat_ceiling_banners key (optional)",
      arena: base("user-nitro-bundled", "monday_nitro", { ...piecesOf("monday_nitro"), outer: stageById("monday_nitro")!.outers[1],
        ringTextures: { mat_canvas: "assets/environments/arenas/shared/ring/textures/canvas/canvas_raw.png", mat_rope_top: "assets/environments/arenas/shared/ring/textures/rope/rope_2.png" },
        arenaTextures: { mat_floor_ringside: "assets/environments/arenas/shared/textures/floor_ringside/floor_mat_1_blue_double.png" } }) },
    { name: "rr_missing_user_image", held: [sha], expect: "error", note: "a user-image ref whose bytes are not held (deleted / unreadable import): strict mode must fail fast with the ref",
      arena: base("user-rr-missing", "royal_rumble", { ...piecesOf("royal_rumble"), ringTextures: { mat_canvas: userImageRef(missing) } }) },
    { name: "rr_invalid_colour", held: [], expect: "error", note: "an unparsable colour",
      arena: base("user-rr-bad-colour", "royal_rumble", { ...piecesOf("royal_rumble"), ringTextures: { canvasColor: "not-a-colour" } }) },
    { name: "rr_named_colour", held: [], expect: "error", note: "a CSS named colour: cssColorToRgb accepts only #rgb / #rrggbb / rgb() / rgba(), which is what the editor writes",
      arena: base("user-rr-named-colour", "royal_rumble", { ...piecesOf("royal_rumble"), ringTextures: { ropeMiddleColor: "white" } }) },
    { name: "rr_raw_only_material", held: [], expect: "error", note: "a texture key whose material exists only in RAW's floor (mat_floor_ringside_corners); the editor never writes it",
      arena: base("user-rr-corners", "royal_rumble", { ...piecesOf("royal_rumble"), arenaTextures: { mat_floor_ringside_corners: "assets/environments/arenas/shared/textures/floor_ringside/floor_mat_1_double.png" } }) },
    { name: "nitro_with_rr_floor_mismatch", held: [], expect: "ok", note: "hand-edited file: monday_nitro naming the Royal Rumble floor (not in the stage's list); loadArena accepts it, so the preset lookup must reject it",
      arena: base("user-nitro-rr-floor", "monday_nitro", { floor: stageById("royal_rumble")!.floors[0], barricade: stageById("monday_nitro")!.barricades[0], outer: stageById("monday_nitro")!.outers[1] }) },
  ];
  for (const v of variants) {
    const res = await load(v.arena, userResolver(new Set(v.held)), true);
    const row: Record<string, unknown> = { note: v.note, stage: v.arena.stage, parts: arenaParts(v.arena).map(p => p.glb), expected: v.expect,
      strict: res.error ? { ok: false, error: res.error } : { ok: true, ms: res.ms } };
    const st = stageById(v.arena.stage!)!;
    const parts = arenaParts(v.arena).map(p => p.glb);
    row.partsListedByStage = { floor: st.floors.includes(parts[0]), barricade: st.barricades.includes(parts[1]), outer: st.outers.includes(parts[2]) };
    if (res.loaded) {
      row.summary = summary(res.loaded, v.arena);
      row.preset = applyStagePreset(res.scene!, res.loaded, v.arena.stage!, true);
      disposeArena(res.loaded); res.engine!.dispose();
    }
    row.asExpected = (v.expect === "ok") === !res.error;
    user[v.name] = row;
  }
  expect(Object.values(user).every(r => (r as { asExpected: boolean }).asExpected)).toBe(true);
});

it("checks every Arena Editor texture slot against each stage's loaded materials", async () => {
  const matrix: Record<string, Record<string, string[]>> = {};
  for (const [sid, outer] of [["raw_is_war", 0], ["royal_rumble", 0], ["monday_nitro", 0], ["monday_nitro", 1]] as const) {
    const st = stageById(sid)!;
    const arena: ArenaData = { id: `slots-${sid}-${outer}`, displayName: sid, stage: sid, floor: st.floors[0], barricade: st.barricades[0], outer: st.outers[outer] };
    const res = await load(arena, bundledResolver, true);
    const names = new Set(allArenaMeshes(res.loaded!).map(m => m.material?.name).filter(Boolean) as string[]);
    const missingFor: Record<string, string[]> = {};
    for (const slot of TEXTURE_SLOTS) {
      const wanted = [...slot.materials, ...slot.colors.flatMap(c => c.materials)];
      const absent = wanted.filter(m => !names.has(m));
      if (absent.length) missingFor[slot.id] = absent;
    }
    matrix[`${sid} + ${st.outers[outer].split("/").pop()}`] = missingFor;
    disposeArena(res.loaded!); res.engine!.dispose();
  }
  result.slotCoverage = { slots: TEXTURE_SLOTS.map(s => s.id), missingMaterialsByStage: matrix };
});

afterAll(() => {
  result.bundled = bundled;
  result.userArenas = user;
  result.textureFiles = Object.fromEntries([...textureChecks].sort().map(([p, c]) => [p, { ...c, sniff: c.sniff && `${c.sniff.mime} ${c.sniff.width}x${c.sniff.height}` }]));
  result.resolver = "bundled: src/data/assets.ts resolveAsset(path) and the file must exist; user-image:<sha256>: held ids -> blob URL (src/data/userImages.ts semantics)";
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(result, null, 1) + "\n");
});

function piecesOf(stage: string) {
  const st = stageById(stage)!;
  return { floor: st.floors[0], barricade: st.barricades[0], outer: st.outers[0] };
}

