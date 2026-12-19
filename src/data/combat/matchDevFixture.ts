import { bundledArenaById } from "../arenas";
import { requireAsset, resolveAsset } from "../assets";
import { stageById } from "../stages";
import type { AnimationClip } from "@/game/combat/animation";
import type { BodySetup } from "@/game/combat/body";
import { runningGrappleFiles, runningGrappleSelection } from "@/game/combat/runningGrapples";
import { clipDefinition, clipLoader, type ClipBytes } from "./animations";
import { combatCatalog } from "./catalog";
import { CombatModelResources } from "./hitRadii";
import { normalizeAuthoredProfile, rosterSource } from "./profiles";
import { COMBAT_MODEL_ROOT_SCALE } from "./skeleton";
import { strikeClipFiles, type StrikeClipLibrary } from "./strikeClips";
import type { AuthoredProfile, ResolvedMoveset } from "./types";

const documents = import.meta.glob<string>([
  "../../../data/characters/steve_austin.json",
  "../../../data/characters/aki_man.json",
], { eager: true, query: "?raw", import: "default" });

const donorId = "steve-austin";
const dataset = "data/reference/no-mercy/_all-wrestlers.json";
const arenaPath = "data/environments/arenas/raw.json";
/** CHAR-D3: each participant's own GLB supplies its hit radii, normalized to the renderer scale. */
export const MATCH_DEV_HIT_RADII = Object.freeze({ mode: "normalized", rootScale: COMBAT_MODEL_ROOT_SCALE } as const);

const participants = [
  { id: "steve-austin", file: "steve_austin", x: -110, yaw: 90, initialControl: "player1" },
  { id: "aki-man", file: "aki_man", x: 110, yaw: -90, initialControl: "idle" },
] as const;

export interface MatchDevParticipant {
  readonly index: number;
  readonly id: typeof participants[number]["id"];
  readonly profile: AuthoredProfile;
  readonly profilePath: string;
  readonly costume: 1;
  readonly modelPath: string;
  readonly moveset: ResolvedMoveset;
  readonly movesetProvenance: {
    readonly recipient: string;
    readonly donor: string;
    readonly dataset: string;
    readonly storedSlots: number;
  };
  readonly setup: BodySetup;
  readonly initialControl: typeof participants[number]["initialControl"];
}

/** Reads the two fixed authored documents while retaining the failing path for the launch UI. */
export function resolveMatchDevFixture(
  readProfile: (path: string) => string | undefined = path => documents[`../../../${path}`],
) {
  const donor = combatCatalog.wrestlers.find(row => row.profile.id === donorId);
  const storedSlots = rosterSource.find(row => row.id === donorId)?.moveset.slots.length;
  if (!donor || !storedSlots) throw new Error(`${dataset}: missing resolved moveset for ${donorId}`);
  const players = participants.map((spec, index): MatchDevParticipant => {
    const profilePath = `data/characters/${spec.file}.json`;
    const modelPath = `assets/characters/models/${spec.file}.glb`;
    const text = readProfile(profilePath);
    if (text === undefined) throw new Error(`${profilePath}: required profile is missing`);
    if (!text.trim()) throw new Error(`${profilePath}: required profile is empty`);

    let document: unknown;
    try {
      document = JSON.parse(text);
    } catch (cause) {
      throw new Error(`${profilePath}: invalid JSON (${errorMessage(cause)})`, { cause });
    }
    const profile = normalizeAuthoredProfile(document, profilePath);
    if (profile.id !== spec.id) throw new Error(`${profilePath}: expected character ID ${spec.id}`);
    if (spec.id === "aki-man") {
      const { costumes } = document as { costumes?: { costume: number; glb: string; posable: boolean; parts: number }[] };
      const costume = Array.isArray(costumes) && costumes.find(entry => entry?.costume === 1);
      if (!costume || costume.glb !== modelPath || !costume.posable || costume.parts !== 20) {
        throw new Error(`${profilePath}: invalid costume 1 for ${modelPath}`);
      }
    }
    requireAsset(modelPath);
    return Object.freeze({
      index, id: spec.id, profile, profilePath, modelPath, costume: 1,
      moveset: donor.moveset,
      movesetProvenance: Object.freeze({ recipient: spec.id, donor: donorId, dataset, storedSlots }),
      setup: Object.freeze({
        position: Object.freeze({ x: spec.x, y: 90, z: 0 }), yaw: spec.yaw,
        speed: profile.parameters[0] as BodySetup["speed"], movementStyle: 0,
      }),
      initialControl: spec.initialControl,
    });
  });

  const arena = bundledArenaById("raw");
  if (!arena || arena.stage !== "raw_is_war") throw new Error(`${arenaPath}: required RAW is WAR definition is missing or invalid`);
  const stage = stageById(arena.stage);
  if (!stage) throw new Error(`data/environments/stages.json: missing stage ${arena.stage}`);
  const startupClipFiles = strikeClipFiles(players.map(player => player.moveset), combatCatalog);
  for (const file of startupClipFiles) requireAsset(clipDefinition(file).path);
  const runningGrapples = ([104, 105] as const).flatMap(slot => {
    const selection = runningGrappleSelection(donor.moveset, slot, combatCatalog);
    if (!selection) return [];
    const files = runningGrappleFiles(selection);
    const receiver = clipDefinition(files[2]);
    return [Object.freeze({
      slot, name: selection.start.record.name, files,
      placement: receiver.placement?.status ?? null,
      actorEnd: clipDefinition(files[1]).endCode,
    })];
  });
  return Object.freeze({
    seed: 42n,
    participants: Object.freeze(players),
    arena, arenaPath, stage, resolveAsset,
    startupClipFiles,
    runningGrapples: Object.freeze(runningGrapples),
    hitRadii: MATCH_DEV_HIT_RADII,
  });
}

export type MatchDevFixture = ReturnType<typeof resolveMatchDevFixture>;

/**
 * Prepares data shared by both wrestlers and retained across match resets:
 * the startup clips and one frozen normalized hit-radius vector per model
 * path. Pass the tool's `models` so the renderer reuses the same GLB bytes.
 */
export async function loadMatchDevResources(
  fixture: MatchDevFixture,
  { signal, bytes, models }: { signal?: AbortSignal; bytes?: ClipBytes; models?: CombatModelResources } = {},
): Promise<{ clips: StrikeClipLibrary; radii: ReadonlyMap<string, readonly number[]> }> {
  const read: ClipBytes = async path => {
    signal?.throwIfAborted();
    const buffer = await (bytes ? bytes(path) : fetchBytes(path, signal));
    signal?.throwIfAborted();
    return buffer;
  };
  const decode = clipLoader(read);
  const decoded = new Map<number, AnimationClip>();
  const load = async (files: readonly number[]) => {
    await Promise.all(files.filter(file => !decoded.has(file)).map(async file => {
      const { path } = clipDefinition(file);
      try {
        const clip = await decode(file);
        signal?.throwIfAborted();
        decoded.set(file, clip);
      } catch (cause) {
        throw new Error(`Animation file ${file} (${path}): ${errorMessage(cause)}`, { cause });
      }
    }));
  };
  const resources = models ?? new CombatModelResources(path => read(path), signal);
  const paths = fixture.participants.map(row => row.modelPath);
  let vectors: (readonly number[])[];
  try {
    [vectors] = await Promise.all([
      Promise.all(paths.map(async path => {
        const vector = await resources.radii(path);
        signal?.throwIfAborted();
        return vector;
      })),
      load(fixture.startupClipFiles),
    ]);
  } finally {
    if (!models) resources.dispose();
  }
  const radii = new Map(paths.map((path, index) => [path, vectors[index]]));
  return {
    clips: {
      load,
      get(file) {
        const clip = decoded.get(file);
        if (!clip) throw new Error(`Animation file ${file} is not loaded for the match fixture`);
        return clip;
      },
    },
    radii,
  };
}

async function fetchBytes(path: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(requireAsset(path), { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.arrayBuffer();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
