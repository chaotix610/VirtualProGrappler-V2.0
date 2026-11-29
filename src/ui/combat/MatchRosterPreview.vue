<template>
  <figure class="roster-preview" :data-state="state" :aria-label="label">
    <div class="roster-preview__viewport">
      <canvas ref="canvas" class="roster-preview__canvas" aria-hidden="true" />
      <p v-if="state !== 'ready'" class="roster-preview__notice" :role="state === 'loading' ? 'status' : undefined">
        {{ notice }}
      </p>
    </div>
    <figcaption class="roster-preview__stats">
      <template v-if="wrestler">
        <strong class="roster-preview__name">{{ wrestler.displayName }}</strong>
        <dl>
          <div><dt>Weight</dt><dd>{{ wrestler.weightLb }} lb</dd></div>
          <div><dt>Speed</dt><dd>{{ wrestler.speed }}</dd></div>
        </dl>
      </template>
      <span v-else>No wrestler selected</span>
    </figcaption>
  </figure>
</template>

<script lang="ts">
/** Preview lifecycle: `loading` and `unavailable` keep the textual stats as the fallback. */
export type RosterPreviewState = "idle" | "loading" | "ready" | "unavailable";
</script>

<script setup lang="ts">
/**
 * Lazy single-viewport roster preview for Match Setup (MODE-D10).
 *
 * Shows the selected wrestler's skinned model in the standing stance (`11737`)
 * with a textual stats fallback while loading or when WebGL is unavailable.
 * Babylon, the rig and the clip data load only when the preview first needs
 * them. One engine and scene serve every selection; a few recent model
 * containers are kept for quick toggling. Everything is disposed on unmount,
 * so Setup can unmount the preview before a match loads.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { AbstractEngine, AssetContainer, Scene } from "@babylonjs/core";
import { resolveAsset as bundledResolveAsset } from "@/data/assets";
import type { SinglesRosterSummary } from "@/data/combat/singlesRoster";
import type { AnimationClip } from "@/game/combat/animation";
import type { Body } from "@/game/combat/body";
import type { CombatCharacterRig } from "@/renderer/CombatCharacterRig";

const props = defineProps<{
  /** The selected wrestler's label data; null shows the empty state. */
  wrestler: SinglesRosterSummary | null;
  /** Accessible name of the preview figure. */
  label?: string;
  /** Asset resolver for the model and stance clip. Defaults to the bundled asset map. */
  resolveAsset?: (path: string) => string | null;
}>();
const emit = defineEmits<{ state: [state: RosterPreviewState] }>();

const STANCE_FILE = 11737;
/** Containers kept for re-selection, including the one on screen. */
const CACHED_MODELS = 3;

const canvas = ref<HTMLCanvasElement | null>(null);
const state = ref<RosterPreviewState>("idle");
const label = computed(() => props.label ?? "Wrestler preview");
const notice = computed(() => {
  if (!props.wrestler) return "Select a wrestler";
  return state.value === "loading" ? "Loading preview…" : state.value === "unavailable" ? "3D preview unavailable" : "";
});

interface PreviewRuntime {
  show(path: string, signal: AbortSignal): Promise<void>;
  clear(): void;
  dispose(): void;
}

let runtime: Promise<PreviewRuntime | null> | undefined;
let controller: AbortController | undefined;
let selection = 0;
let disposed = false;

function setState(next: RosterPreviewState): void {
  if (state.value === next) return;
  state.value = next;
  emit("state", next);
}

const resolve = (path: string) => (props.resolveAsset ?? bundledResolveAsset)(path);

async function readBytes(path: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const url = resolve(path);
  if (!url) throw new Error(`${path}: required asset is missing`);
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.arrayBuffer();
}

/** Creates the shared engine and scene, or resolves null when WebGL is unavailable. */
async function createRuntime(target: HTMLCanvasElement): Promise<PreviewRuntime | null> {
  const [core, rigModule, animations, wrestlerModule, animationModule] = await Promise.all([
    import("@babylonjs/core"), import("@/renderer/CombatCharacterRig"), import("@/data/combat/animations"),
    import("@/game/combat/Wrestler"), import("@/game/combat/animation"),
  ]);
  if (disposed) return null;
  let engine: AbstractEngine;
  try {
    engine = new core.Engine(target, true, { preserveDrawingBuffer: false, stencil: false }, true);
  } catch {
    return null;
  }
  const scene: Scene = new core.Scene(engine);
  scene.useRightHandedSystem = true;
  scene.clearColor = new core.Color4(0.06, 0.065, 0.08, 1);
  // The wrestler faces +Z (simulation yaw 0); the camera looks back at them from +Z.
  const camera = new core.ArcRotateCamera("roster-preview-camera", Math.PI / 2, 1.38, 3.6, new core.Vector3(0, 0.95, 0), scene);
  camera.minZ = 0.05;
  camera.fov = 0.7;
  const fill = new core.HemisphericLight("roster-preview-fill", core.Vector3.Up(), scene);
  fill.intensity = 0.75;
  fill.groundColor = new core.Color3(0.3, 0.3, 0.32);
  const key = new core.DirectionalLight("roster-preview-key", new core.Vector3(-0.35, -0.8, -0.6), scene);
  key.intensity = 1.4;

  const containers = new Map<string, Promise<AssetContainer>>();
  let rig: CombatCharacterRig | undefined;
  let rigPath: string | undefined;
  let stance: Promise<AnimationClip> | undefined;
  let body: Body | undefined;
  let alive = true;
  const draw = () => { if (alive) scene.render(); };
  const resize = new ResizeObserver(() => {
    if (!alive) return;
    engine.resize();
    draw();
  });
  resize.observe(target);
  engine.onContextLostObservable.add(() => {
    if (alive) setState("unavailable");
  });

  const container = (path: string, signal: AbortSignal): Promise<AssetContainer> => {
    let pending = containers.get(path);
    if (!pending) {
      pending = readBytes(path, signal).then(buffer => rigModule.loadCharacterContainer(scene, new Uint8Array(buffer)));
      pending.catch(() => { if (containers.get(path) === pending) containers.delete(path); });
      containers.set(path, pending);
    }
    // Most recently requested last, so trimming drops the oldest.
    containers.delete(path);
    containers.set(path, pending);
    return pending;
  };
  const trim = () => {
    for (const [path, pending] of containers) {
      if (containers.size <= CACHED_MODELS) break;
      if (path === rigPath) continue;
      containers.delete(path);
      void pending.then(loaded => loaded.dispose(), () => {});
    }
  };
  const standingBody = async (signal: AbortSignal): Promise<Body> => {
    if (body) return body;
    stance ??= animations.clipLoader(path => readBytes(path, signal))(STANCE_FILE);
    stance.catch(() => { stance = undefined; });
    const clip = await stance;
    const wrestler = new wrestlerModule.Wrestler(0, {
      body: { position: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 },
    });
    wrestler.body!.animation = new animationModule.AnimationPlayer(clip, true, true);
    wrestler.body!.commitPose(true);
    return body = wrestler.body!;
  };

  return {
    async show(path, signal) {
      const [loaded, pose] = await Promise.all([container(path, signal), standingBody(signal)]);
      signal.throwIfAborted();
      if (!alive) throw new Error("Roster preview disposed");
      const next = rigModule.CombatCharacterRig.instantiate(loaded, 0);
      next.setBlendTicks(0);
      if (!next.applyPose(pose, 1)) {
        next.dispose();
        throw new Error(`${path}: stance pose channels are missing`);
      }
      rig?.dispose();
      rig = next;
      rigPath = path;
      trim();
      await scene.whenReadyAsync();
      signal.throwIfAborted();
      rig.setVisible(true);
      draw();
    },
    clear() {
      rig?.dispose();
      rig = undefined;
      rigPath = undefined;
      draw();
    },
    dispose() {
      if (!alive) return;
      alive = false;
      resize.disconnect();
      rig?.dispose();
      rig = undefined;
      for (const pending of containers.values()) void pending.then(loaded => loaded.dispose(), () => {});
      containers.clear();
      scene.dispose();
      engine.dispose();
    },
  };
}

async function show(path: string | undefined): Promise<void> {
  const generation = ++selection;
  controller?.abort();
  const current = controller = new AbortController();
  if (!path) {
    setState("idle");
    void runtime?.then(preview => preview?.clear(), () => {});
    return;
  }
  setState("loading");
  try {
    if (!canvas.value) throw new Error("Roster preview canvas is missing");
    const pending = runtime ??= createRuntime(canvas.value);
    pending.catch(() => { if (runtime === pending) runtime = undefined; });
    const preview = await pending;
    if (generation !== selection || disposed) return;
    if (!preview) {
      setState("unavailable");
      return;
    }
    await preview.show(path, current.signal);
    if (generation === selection && !disposed) setState("ready");
  } catch {
    // The textual stats stay visible; a later selection retries.
    if (generation === selection && !disposed && !current.signal.aborted) setState("unavailable");
  }
}

watch(() => props.wrestler?.modelPath, path => { void show(path); });
onMounted(() => { void show(props.wrestler?.modelPath); });
onBeforeUnmount(() => {
  disposed = true;
  selection++;
  controller?.abort();
  void runtime?.then(preview => preview?.dispose(), () => {});
  runtime = undefined;
});
</script>

<style scoped>
.roster-preview { margin: 0; display: grid; gap: .5rem; min-width: 0; }
.roster-preview__viewport { position: relative; aspect-ratio: 3 / 4; background: #0f1014; border-top: 2px solid #d09662; overflow: hidden; }
.roster-preview__canvas { display: block; width: 100%; height: 100%; opacity: 0; transition: opacity .15s ease-out; touch-action: none; }
.roster-preview[data-state="ready"] .roster-preview__canvas { opacity: 1; }
.roster-preview__notice { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; padding: 1rem; color: #c4c9d3; font-size: .85rem; text-align: center; }
.roster-preview__stats { display: grid; gap: .25rem; background: #101217eb; padding: .5rem .75rem; }
.roster-preview__name { font-size: 1rem; letter-spacing: .07em; }
.roster-preview__stats dl { display: flex; flex-wrap: wrap; gap: .25rem 1rem; margin: 0; font-size: .8rem; color: #c4c9d3; }
.roster-preview__stats dl div { display: flex; gap: .35rem; }
.roster-preview__stats dt { text-transform: uppercase; letter-spacing: .06em; }
.roster-preview__stats dd { margin: 0; color: #fff; font-variant-numeric: tabular-nums; }
</style>
