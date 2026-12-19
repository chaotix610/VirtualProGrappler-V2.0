/**
 * Stage-keyed match arena presets (Wave 3, STAGE-D1–STAGE-D8).
 *
 * The B2 ring groups, `MATCH_STEPS`, cameras and split lighting D are shared by
 * every approved stage; only the `environment` wrapper and the orbit radius cap
 * depend on the stage. The shared ceiling GLB gets its own stage-invariant
 * `ceiling` group. Values come from
 * docs/animations/multi-stage-alignment-packet/analysis.json
 * (`proposed_matchArenaPresets`), whose ring groups and steps reproduce the
 * approved RAW B2 packet exactly.
 *
 * This module stays free of Babylon imports so Setup can ask
 * `supportsMatchArena` without loading the renderer.
 */
import { bundledArenaById, type ArenaData } from "@/data/arenas";
import { defaultPiece, pieceFitsStage, stageById, type PieceKind } from "@/data/stages";

type Triple = readonly [number, number, number];
type QuaternionXyzw = readonly [number, number, number, number];

/** Local glTF coordinates to right-handed match metres, with +Y up. */
export interface MatchArenaTransform {
  readonly position: Triple;
  readonly scaling: Triple;
  readonly rotationQuaternion: QuaternionXyzw;
}

const identity = [0, 0, 0, 1] as const;
const uniform = (scale: number): Triple => [scale, scale, scale];

// B2, docs/animations/raw-arena-alignment-packet/analysis.json.
export const MATCH_STEPS = [
  { corner: "c0", position: [2.895939, 0.472763, 3.004894], scaling: uniform(0.700389),
    rotationQuaternion: [0.65328158, 0.270598, -0.27059809, 0.65328136] },
  { corner: "c2", position: [-2.895939, 0.472763, -3.004894], scaling: uniform(0.700389),
    rotationQuaternion: [-0.27059809, 0.65328136, -0.65328158, -0.270598] },
] as const satisfies readonly (MatchArenaTransform & { corner: string })[];

export type MatchCameraMode = "default" | "stageWide" | "highAngle";

interface MatchCameraPreset {
  readonly alpha: number;
  readonly beta: number;
  readonly radius: number;
  readonly target: Triple;
}

/** The approved RAW B2 environment: floor surface to y 0, ±6.36 m barricade to the ±5.30 m sim walls. */
const RAW_ENVIRONMENT = Object.freeze({
  position: [0, -0.187502, 0], scaling: uniform(0.833333), rotationQuaternion: identity,
} as const satisfies MatchArenaTransform);

/**
 * STAGE-D2/D3/D5: the stage-dependent part of each preset. Royal Rumble's floor
 * and barricade are authored around (0.0739, -0.248) at y 0.1563, so its
 * environment is centred; Monday Nitro reuses RAW's floor and barricade.
 */
export const MATCH_STAGE_ENVIRONMENTS = Object.freeze({
  raw_is_war: Object.freeze({ id: "B2", environment: RAW_ENVIRONMENT, orbitRadius: [4, 25] } as const),
  royal_rumble: Object.freeze({
    id: "B2-RR",
    environment: Object.freeze({
      position: [-0.061583, -0.130252, 0.206667], scaling: uniform(0.833333), rotationQuaternion: identity,
    } as const satisfies MatchArenaTransform),
    // At 25 m the stageWide camera sits behind the Royal Rumble crowd (>= 0.5 m clearance at 24.3).
    orbitRadius: [4, 24.3],
  } as const),
  monday_nitro: Object.freeze({ id: "B2-NITRO", environment: RAW_ENVIRONMENT, orbitRadius: [4, 25] } as const),
});

export type MatchStageId = keyof typeof MATCH_STAGE_ENVIRONMENTS;
export type MatchArenaPresetId = typeof MATCH_STAGE_ENVIRONMENTS[MatchStageId]["id"];

/** Approved stages, in data/environments/stages.json order. */
export const MATCH_STAGE_IDS: readonly MatchStageId[] = Object.freeze(["raw_is_war", "royal_rumble", "monday_nitro"]);

/** STAGE-D4: the shared ceiling is authored about the ring origin, so every stage keeps RAW's wrapper. */
export const MATCH_CEILING: MatchArenaTransform = RAW_ENVIRONMENT;

const RING_GROUPS = Object.freeze({
  ring_platform: { position: [-0.087929, -0.546499, 0.231599], scaling: uniform(0.825314), rotationQuaternion: identity },
  ring_turnbuckles: { position: [-0.052373, -0.552425, 0.150632], scaling: uniform(0.828694), rotationQuaternion: identity },
  ring_ropes_x: { position: [-0.052373, -0.552425, 0.138181], scaling: [0.828694, 0.828694, 0.760197], rotationQuaternion: identity },
  ring_ropes_z: { position: [-0.048044, -0.552425, 0.150632], scaling: [0.760197, 0.828694, 0.828694], rotationQuaternion: identity },
} as const satisfies Record<string, MatchArenaTransform>);

const CAMERA = Object.freeze({
  default: { alpha: -Math.PI / 2, beta: 1.24, radius: 11, target: [0, 1.8, 1.5] },
  stageWide: { alpha: -Math.PI / 2, beta: 1.24, radius: 15.75, target: [0, 2, 4] },
  highAngle: { alpha: -Math.PI / 2, beta: 1.16, radius: 10.5, target: [0, 1.25, 0.6] },
} as const satisfies Record<MatchCameraMode, MatchCameraPreset>);

const LIGHTING = Object.freeze({
  id: "D",
  arenaFill: 1,
  wrestlerFill: 0.55,
  // Stage 2B: a darker underside lets the Preset-A normals model the body.
  wrestlerGround: [0.24, 0.24, 0.26],
  wrestlerKey: 1.6,
  wrestlerKeyDirection: [0.35, -0.8, 0.6],
  // Cool back light from behind the wrestlers toward the -Z match camera, so
  // silhouettes separate from the dark arena. Lights wrestler primitives only.
  wrestlerRim: 0.52,
  wrestlerRimDirection: [-0.35, -0.45, -0.82],
  wrestlerRimColor: [0.88, 0.93, 1],
  exposure: 1,
  contrast: 1,
  bloom: "lightCardBloom",
} as const);

export type MatchArenaGroup = keyof typeof RING_GROUPS | "environment" | "ceiling";

/** Where `applyLightCards`' detached billboards go: each load's cards follow its own wrapper (STAGE-D4). */
const DETACHED_BILLBOARDS = Object.freeze({ arena: "environment", ceiling: "ceiling" } as const);

export interface MatchArenaPreset {
  readonly id: MatchArenaPresetId;
  readonly stage: MatchStageId;
  readonly groups: Readonly<Record<MatchArenaGroup, MatchArenaTransform>>;
  readonly steps: typeof MATCH_STEPS;
  readonly detachedBillboards: typeof DETACHED_BILLBOARDS;
  readonly camera: typeof CAMERA;
  readonly fov: 0.8;
  readonly framingAspect: number;
  readonly minZ: 0.1;
  readonly orbit: { readonly beta: readonly [number, number]; readonly radius: readonly [number, number] };
  readonly lighting: typeof LIGHTING;
}

function stagePreset(stage: MatchStageId): MatchArenaPreset {
  const { id, environment, orbitRadius } = MATCH_STAGE_ENVIRONMENTS[stage];
  return Object.freeze({
    id,
    stage,
    groups: Object.freeze({ ...RING_GROUPS, environment, ceiling: MATCH_CEILING }),
    steps: MATCH_STEPS,
    detachedBillboards: DETACHED_BILLBOARDS,
    camera: CAMERA,
    fov: 0.8,
    framingAspect: 960 / 600,
    minZ: 0.1,
    orbit: Object.freeze({ beta: [0.5, 1.45] as const, radius: orbitRadius }),
    lighting: LIGHTING,
  });
}

const PRESETS: Readonly<Record<MatchStageId, MatchArenaPreset>> = Object.freeze({
  raw_is_war: stagePreset("raw_is_war"),
  royal_rumble: stagePreset("royal_rumble"),
  monday_nitro: stagePreset("monday_nitro"),
});

/** The approved RAW is WAR B2 preset, shared by every `raw_is_war` arena. */
export const RAW_MATCH_ARENA_PRESET = PRESETS.raw_is_war;

export function isMatchStage(stage: string | undefined | null): stage is MatchStageId {
  return typeof stage === "string" && Object.hasOwn(MATCH_STAGE_ENVIRONMENTS, stage);
}

/** The preset for an approved stage, or null. It does not check an arena's pieces; use `matchArenaPresetFor`. */
export function matchArenaPresetForStage(stage: string | undefined | null): MatchArenaPreset | null {
  return isMatchStage(stage) ? PRESETS[stage] : null;
}

const PIECES: readonly PieceKind[] = ["floor", "barricade", "outer"];

/** The floor, barricade and outer an arena resolves to, with `arenaParts`' stage-default fallback. */
export function matchArenaPieces(arena: Pick<ArenaData, "stage" | PieceKind>): Record<PieceKind, string> | null {
  if (!arena.stage) return null;
  const stage = arena.stage;
  const resolved = Object.fromEntries(PIECES.map(kind => [kind, arena[kind] || defaultPiece(stage, kind)]));
  return resolved as Record<PieceKind, string>;
}

/**
 * Why an arena cannot use a match preset, or null when it can (STAGE-D1).
 *
 * The environment wrapper is derived from the stage's floor and barricade, so
 * both must be pieces that stage lists; either listed outer is fine (both Nitro
 * outers share the wrapper, STAGE-D3). Legacy stage-less arenas, unknown stages
 * and hand-edited piece mismatches are refused rather than mis-wrapped.
 */
export function matchArenaUnsupportedReason(arena: ArenaData | null | undefined): string | null {
  if (!arena) return "Arena definition is missing.";
  if (!arena.stage) return "This arena does not use a stage, so it has no approved match alignment.";
  if (!isMatchStage(arena.stage) || !stageById(arena.stage)) {
    return `Stage "${arena.stage}" has no approved match alignment.`;
  }
  const pieces = matchArenaPieces(arena)!;
  for (const kind of PIECES) {
    if (!pieces[kind]) return `Stage "${arena.stage}" lists no ${kind}.`;
    if (!pieceFitsStage(arena.stage, kind, pieces[kind])) {
      return `The ${kind} piece does not belong to stage "${arena.stage}".`;
    }
  }
  return null;
}

/** True when `matchArenaPresetFor(arena)` would return a preset. */
export function supportsMatchArena(arena: ArenaData | null | undefined): boolean {
  return matchArenaUnsupportedReason(arena) === null;
}

/**
 * The match preset for an arena definition, keyed by its stage and checked
 * against that stage's pieces, or null.
 *
 * The legacy two-argument form looks up a bundled arena by id and requires the
 * given stage; user arenas must pass their definition.
 */
export function matchArenaPresetFor(arena: ArenaData | null | undefined): MatchArenaPreset | null;
export function matchArenaPresetFor(arenaId: string, stage: string | undefined): MatchArenaPreset | null;
export function matchArenaPresetFor(
  arena: ArenaData | string | null | undefined, stage?: string,
): MatchArenaPreset | null {
  let definition: ArenaData | null | undefined;
  if (typeof arena === "string") {
    definition = bundledArenaById(arena);
    if (!definition || definition.stage !== stage) return null;
  } else {
    definition = arena;
  }
  return supportsMatchArena(definition) ? PRESETS[definition!.stage as MatchStageId] : null;
}

export function matchRingGroup(mesh: string): keyof typeof RING_GROUPS | null {
  if (mesh === "canvas" || mesh.startsWith("apron-")) return "ring_platform";
  if (mesh.startsWith("turnbuckle-") || mesh.startsWith("ring-post-")) return "ring_turnbuckles";
  if (mesh.startsWith("rope-north-") || mesh.startsWith("rope-south-")) return "ring_ropes_x";
  if (mesh.startsWith("rope-east-") || mesh.startsWith("rope-west-")) return "ring_ropes_z";
  return null;
}
