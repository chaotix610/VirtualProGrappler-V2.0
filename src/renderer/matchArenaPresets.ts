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

export const RAW_MATCH_ARENA_PRESET = {
  id: "B2",
  arena: "raw",
  stage: "raw_is_war",
  groups: {
    ring_platform: { position: [-0.087929, -0.546499, 0.231599], scaling: uniform(0.825314), rotationQuaternion: identity },
    ring_turnbuckles: { position: [-0.052373, -0.552425, 0.150632], scaling: uniform(0.828694), rotationQuaternion: identity },
    ring_ropes_x: { position: [-0.052373, -0.552425, 0.138181], scaling: [0.828694, 0.828694, 0.760197], rotationQuaternion: identity },
    ring_ropes_z: { position: [-0.048044, -0.552425, 0.150632], scaling: [0.760197, 0.828694, 0.828694], rotationQuaternion: identity },
    environment: { position: [0, -0.187502, 0], scaling: uniform(0.833333), rotationQuaternion: identity },
  } satisfies Record<string, MatchArenaTransform>,
  steps: MATCH_STEPS,
  detachedBillboardsParent: "environment",
  camera: {
    default: { alpha: -Math.PI / 2, beta: 1.24, radius: 11, target: [0, 1.8, 1.5] },
    stageWide: { alpha: -Math.PI / 2, beta: 1.24, radius: 15.75, target: [0, 2, 4] },
    highAngle: { alpha: -Math.PI / 2, beta: 1.16, radius: 10.5, target: [0, 1.25, 0.6] },
  } satisfies Record<MatchCameraMode, MatchCameraPreset>,
  fov: 0.8,
  framingAspect: 960 / 600,
  minZ: 0.1,
  orbit: { beta: [0.5, 1.45], radius: [4, 25] },
  lighting: {
    id: "D",
    arenaFill: 1,
    wrestlerFill: 0.55,
    wrestlerGround: [0.35, 0.35, 0.35],
    wrestlerKey: 1.6,
    wrestlerKeyDirection: [0.35, -0.8, 0.6],
    exposure: 1,
    contrast: 1,
    bloom: "lightCardBloom",
  },
} as const;

export type MatchArenaGroup = keyof typeof RAW_MATCH_ARENA_PRESET.groups;

export function matchArenaPresetFor(arena: string, stage: string | undefined) {
  const preset = RAW_MATCH_ARENA_PRESET;
  return arena === preset.arena && stage === preset.stage ? preset : null;
}

export function matchRingGroup(mesh: string): Exclude<MatchArenaGroup, "environment"> | null {
  if (mesh === "canvas" || mesh.startsWith("apron-")) return "ring_platform";
  if (mesh.startsWith("turnbuckle-") || mesh.startsWith("ring-post-")) return "ring_turnbuckles";
  if (mesh.startsWith("rope-north-") || mesh.startsWith("rope-south-")) return "ring_ropes_x";
  if (mesh.startsWith("rope-east-") || mesh.startsWith("rope-west-")) return "ring_ropes_z";
  return null;
}
