<!-- Production Singles match screen (MODE-D6–MODE-D9, STAGE-D6, SAVE-D6, SAVE-D8). File: src/ui/ProductionMatch.vue -->
<template>
  <main class="production-match" @keydown.capture="onKeyboard" @click.capture="onClickCue">
    <canvas ref="canvas" class="match-canvas" :aria-label="canvasLabel" />

    <div v-if="hudVisible" class="match-interface" :inert="view.screen !== 'running'">
      <MatchParticipantHud :participants="view.participants" :director="view.director" :match-key="view.runId ?? ''" />
      <div class="match-tools">
        <button v-if="view.screen === 'running'" ref="pauseButton" type="button" @click="pause">Pause</button>
        <p v-if="view.loadingMove" class="match-status" role="status">Loading selected animation…</p>
      </div>
    </div>

    <div v-if="dialog" v-show="!confirming && !booleanPrompt" class="match-shade" :class="`match-shade--${dialog}`">
      <section ref="dialogPanel" class="match-dialog" :class="`match-dialog--${dialog}`"
        :role="dialog === 'recovery' ? 'alertdialog' : 'dialog'" aria-modal="true" aria-labelledby="production-dialog-title"
        :aria-describedby="dialog === 'recovery' ? 'production-recovery-message' : undefined"
        :aria-busy="dialog === 'loading' ? 'true' : undefined">
        <MatchHudDialogFrame :variant="dialog === 'paused' ? 'pause' : 'hud'" badge="CONTROLLER 1">
          <template v-if="dialog === 'loading'">
            <h1 id="production-dialog-title">Loading match…</h1>
            <p class="loading-detail" role="status">{{ loadingText }}</p>
            <div class="dialog-actions">
              <button type="button" data-initial @click="leave('setup')">Cancel</button>
            </div>
          </template>
          <ProductionMatchPause v-else-if="dialog === 'paused'" ref="pauseRef" :presentation="view.presentation"
            :slots="pauseSlots" :notice="deviceNotice" @resume="resume" @restart="requestConfirm('restart')"
            @setup="requestConfirm('setup')" @main-menu="requestConfirm('main-menu')" @open-audio="openAudioPrompt"
            @camera="setCamera" @assign="assignDevice" @subview="onPauseSubView" />
          <ProductionMatchResult v-else-if="dialog === 'result' && view.result" :result="view.result" :save-state="saveState"
            :save-error="saveError" @rematch="rematch" @setup="leave('setup')" @main-menu="leave('main-menu')"
            @retry-save="retrySave" />
          <template v-else-if="dialog === 'recovery' && recovery">
            <h1 id="production-dialog-title">{{ recovery.title }}</h1>
            <p id="production-recovery-message">{{ recovery.message }}</p>
            <div class="dialog-actions">
              <button type="button" data-initial @click="leave('setup')">Return to Setup</button>
              <button type="button" :disabled="!recovery.canRematch" @click="rematch">Rematch</button>
              <button type="button" @click="leave('main-menu')">Main Menu</button>
            </div>
          </template>
        </MatchHudDialogFrame>
      </section>
    </div>

    <div v-if="booleanPrompt" class="match-shade">
      <section ref="booleanPanel" class="match-dialog match-dialog--boolean" role="dialog" aria-modal="true"
        aria-labelledby="production-toggle-title">
        <MatchHudBooleanDialog
          title-id="production-toggle-title"
          :title="booleanPrompt.title"
          :value="booleanPrompt.value"
          true-label="On"
          false-label="Off"
          @choose="chooseAudioPrompt"
        />
      </section>
    </div>

    <div v-if="confirming" class="match-shade">
      <section ref="confirmPanel" class="match-dialog match-dialog--confirm" role="alertdialog" aria-modal="true"
        aria-labelledby="production-confirm-title" aria-describedby="production-confirm-message">
        <MatchHudDialogFrame variant="hud">
          <h1 id="production-confirm-title">{{ confirmTitles[confirming] }}</h1>
          <p id="production-confirm-message">The current match will be discarded and not recorded.</p>
          <div class="dialog-actions">
            <button type="button" @click="confirmAction">Confirm</button>
            <button type="button" data-initial @click="cancelConfirm">Cancel</button>
          </div>
        </MatchHudDialogFrame>
      </section>
    </div>
  </main>
</template>

<script lang="ts">
import type { MatchCameraMode } from "@/renderer/matchArenaPresets";

/** Camera and audio choices carry over to the next match opened from the same Setup (cleared at Main Menu). */
let retainedPresentation: { camera: MatchCameraMode; sfx: boolean; bgm: boolean } = { camera: "default", sfx: true, bgm: true };
</script>

<script setup lang="ts">
/**
 * Hosts one `MatchSession` over the production `MatchArenaScene`: each Start,
 * Restart and Rematch re-resolves the committed arena, leases its imported
 * images, prepares both models and the startup clip union and verifies the
 * initial skinned pose before the first tick. Results commit once per run to
 * the S5-alpha save layer without ever blocking Rematch or exits. No
 * development outputs, overlays, globals or raw diagnostics reach this view.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { acquireAudioLease } from "@/audio/menuAudio";
import { resolveAsset as resolveBundledAsset } from "@/data/assets";
import type { CombatModelResources } from "@/data/combat/hitRadii";
import { isUserImageRef } from "@/data/save/images";
import { saves } from "@/data/save/runtime";
import type { MatchCompletionCommitRequest } from "@/data/save/progress";
import { acquireImageUrls, type ImageUrls } from "@/data/userImages";
import { inputRouter, type RoutedMenuInput } from "@/game/InputRouter";
import { menuDirection } from "@/game/VirtualController";
import { nextSpatialElement } from "./spatialNavigation";
import type { Wrestler } from "@/game/combat/Wrestler";
import type { MatchArenaScene, MatchPoseOverride } from "@/renderer/MatchArenaScene";
import { prepareMatch } from "./combat/matchBootstrap";
import { ringGeometryForArena } from "@/data/combat/movement";
import {
  MatchSelectionChangedError, MatchSession, type MatchAudioSwitch, type MatchResultCommitEvent,
  type MatchSessionAssets, type MatchSessionDiagnostic, type MatchSessionPresentation, type MatchSessionSnapshot,
} from "./combat/matchSession";
import MatchHudBooleanDialog from "./combat/MatchHudBooleanDialog.vue";
import MatchHudDialogFrame from "./combat/MatchHudDialogFrame.vue";
import MatchParticipantHud from "./combat/MatchParticipantHud.vue";
import ProductionMatchPause, { type PauseSlotDevice, type PauseSubView } from "./combat/ProductionMatchPause.vue";
import ProductionMatchResult from "./combat/ProductionMatchResult.vue";
import {
  buildMatchCommitRequest, matchCommitEligible, recoveryView, saveFailureMessage, type MatchSaveState, type RecoveryView,
} from "./combat/productionMatchView";
import {
  describeSlotDevice, isArenaLaunchError, resolveSinglesLaunch, type ResolvedSinglesLaunch, type SinglesSetupDraft,
} from "./combat/singlesSetup";
import { assignedDeviceValue, deviceOptions, selectDeviceValue } from "./menuForm";

type Dialog = "loading" | "paused" | "result" | "recovery";
type Confirmable = "restart" | "setup" | "main-menu";

const props = defineProps<{ draft: SinglesSetupDraft }>();
const emit = defineEmits<{ setup: []; "main-menu": [] }>();

const canvas = ref<HTMLCanvasElement | null>(null);
const dialogPanel = ref<HTMLElement | null>(null);
const booleanPanel = ref<HTMLElement | null>(null);
const confirmPanel = ref<HTMLElement | null>(null);
const pauseButton = ref<HTMLButtonElement | null>(null);
const pauseRef = ref<InstanceType<typeof ProductionMatchPause> | null>(null);
const pauseSubView = ref<PauseSubView>("main");
const booleanPrompt = ref<{ key: MatchAudioSwitch; title: string; value: boolean } | null>(null);
const devices = shallowRef(inputRouter.devices());
const deviceNotice = ref("");
const confirming = ref<Confirmable | null>(null);
const verifying = ref(false);
const saveState = ref<MatchSaveState>("idle");
const saveError = ref("");
const confirmTitles: Record<Confirmable, string> = {
  restart: "Restart match?", setup: "Exit to Match Setup?", "main-menu": "Exit to Main Menu?",
};

/** Internal only: kept off the page, the URL and browser globals. */
const diagnostics: MatchSessionDiagnostic[] = [];
let disposed = false;
let frameId = 0;
let focused = true;
let stopDevices: (() => void) | undefined;
let stopMenu: (() => void) | undefined;
let focusBeforeConfirm: HTMLElement | null = null;
let focusBeforePrompt: HTMLElement | null = null;
/** The launch whose assets the current run uses. */
let activeLaunch: ResolvedSinglesLaunch | null = null;
/** The exact request Retry Saving resubmits (same `runId`). */
let pendingCommit: MatchCompletionCommitRequest | null = null;
let commitRunId: string | null = null;
/** A retired attempt's image lease, kept until the next attempt holds its own (no Blob URL churn on Rematch). */
let bridgeLease: ImageUrls | null = null;
let verifyingToken: object | null = null;

const initial = resolveSinglesLaunch(props.draft);
const preflight = shallowRef<RecoveryView | null>(initial.ok ? null : Object.freeze({
  title: "Match unavailable" as const,
  message: initial.errors.some(isArenaLaunchError)
    ? "Choose an available arena in Match Setup."
    : "These match settings are no longer valid. Return to Match Setup to correct them.",
  canRematch: false,
}));
const launchLabel = initial.ok ? initial.launch : null;
const canvasLabel = launchLabel ? `${launchLabel.arenaDisplayName} match` : "Match";
const loadingText = launchLabel
  ? `Preparing ${launchLabel.participants[0].displayName} vs. ${launchLabel.participants[1].displayName} in ${launchLabel.arenaDisplayName}…`
  : "Preparing the match…";

const audio = acquireAudioLease("match", { sfx: true, bgm: true });
const idleView: MatchSessionSnapshot = Object.freeze({
  screen: "error", participants: [], director: null, result: null, recovery: null, disconnectedSlots: [],
  loadingMove: false, clock: "00:00", runId: null, seed: null, winnerPresentationActive: false,
  presentation: Object.freeze({ camera: "default", sfx: true, bgm: true }),
});
const view = shallowRef<MatchSessionSnapshot>(idleView);

const session = initial.ok ? new MatchSession({
  router: inputRouter,
  audio,
  load: loadAssets,
  changed: snapshot => { if (!disposed) view.value = snapshot; },
  menuInput: onMenuInput,
  onDiagnostic: diagnose,
}, {
  writers: initial.launch.writers,
  rules: initial.launch.rules,
  start: initial.launch.start,
  onCommitResult: commitResult,
}) : null;
if (session) {
  const { camera, sfx, bgm } = retainedPresentation;
  session.setCamera(camera);
  session.setAudioSwitch("sfx", sfx);
  session.setAudioSwitch("bgm", bgm);
  view.value = session.snapshot();
}

const recovery = computed<RecoveryView | null>(() =>
  preflight.value ?? (view.value.recovery ? recoveryView(view.value.recovery) : null));

const dialog = computed<Dialog | null>(() => {
  if (preflight.value) return "recovery";
  const { screen } = view.value;
  if (screen === "error" || screen === "gap") return "recovery";
  if (screen === "loading" || verifying.value) return "loading";
  if (screen === "paused") return "paused";
  if (screen === "result") return "result";
  return null;
});

const hudVisible = computed(() => !verifying.value && view.value.participants.length > 0
  && ["running", "paused", "result"].includes(view.value.screen));

const pauseSlots = computed<readonly PauseSlotDevice[]>(() => view.value.disconnectedSlots.map(slot => ({
  slot,
  status: describeSlotDevice(devices.value.slots[slot]),
  value: assignedDeviceValue(devices.value, slot),
  options: deviceOptions(devices.value, slot).map(({ value, label, disabled }) => ({ value, label, disabled })),
})));

function diagnose(diagnostic: MatchSessionDiagnostic): void {
  diagnostics.push(diagnostic);
  if (diagnostics.length > 20) diagnostics.shift();
  if (import.meta.env.DEV) console.warn("[ProductionMatch]", diagnostic.kind, diagnostic.cause);
}

function releaseBridge(): void {
  bridgeLease?.release();
  bridgeLease = null;
}

function retireLease(lease: ImageUrls): void {
  if (disposed) {
    lease.release();
    return;
  }
  releaseBridge();
  bridgeLease = lease;
}

/** Re-read the committed arena for this attempt; a changed selection must be repaired in Setup. */
function resolveForLoad(): ResolvedSinglesLaunch {
  const resolved = resolveSinglesLaunch(props.draft);
  if (resolved.ok) return resolved.launch;
  throw new MatchSelectionChangedError(resolved.errors.some(isArenaLaunchError) ? "Arena selection changed" : "Match settings changed");
}

function sameSnapshot(a: ResolvedSinglesLaunch, b: ResolvedSinglesLaunch): boolean {
  return a.arenaKey === b.arenaKey
    && a.originSaveId === b.originSaveId
    && a.participants[0].id === b.participants[0].id
    && a.participants[0].modelPath === b.participants[0].modelPath
    && a.participants[1].id === b.participants[1].id
    && a.participants[1].modelPath === b.participants[1].modelPath
    && JSON.stringify(a.arena) === JSON.stringify(b.arena);
}

/** Resolve, lease and re-check: an edit during acquisition retries with the fresh record. */
async function acquireLaunch(signal: AbortSignal): Promise<{ launch: ResolvedSinglesLaunch; images: ImageUrls }> {
  for (let tries = 0; tries < 3; tries++) {
    const launch = resolveForLoad();
    const images = await acquireImageUrls(launch.textureValues);
    try {
      signal.throwIfAborted();
      if (images.warnings.length) throw new Error("Imported arena images could not be read");
      if (launch.textureValues.some(value => isUserImageRef(value) && !images.resolve(value))) {
        throw new Error("Imported arena images are unavailable");
      }
      const current = resolveForLoad();
      if (sameSnapshot(current, launch)) {
        releaseBridge();
        return { launch, images };
      }
    } catch (error) {
      images.release();
      throw error;
    }
    images.release();
  }
  throw new MatchSelectionChangedError("Arena selection changed");
}

async function loadAssets(signal: AbortSignal): Promise<MatchSessionAssets> {
  let lease: ImageUrls | undefined;
  let models: CombatModelResources | undefined;
  let scene: MatchArenaScene | undefined;
  let stopContextLoss: (() => void) | undefined;
  try {
    const [{ MatchArenaScene: Scene }, { fetchMatchBytes, loadMatchResources }, { CombatModelResources: Models }] =
      await Promise.all([import("@/renderer/MatchArenaScene"), import("@/data/combat/matchResources"), import("@/data/combat/hitRadii")]);
    signal.throwIfAborted();
    const acquired = await acquireLaunch(signal);
    const launch = acquired.launch;
    lease = acquired.images;
    const target = canvas.value;
    if (!target) throw new Error("Match canvas is unavailable");

    const bundledReader = fetchMatchBytes(resolveBundledAsset);
    const cawRecords = new Map(
      launch.participants.flatMap((row) => (row.cawRecord ? [[row.id, row.cawRecord] as const] : [])),
    );
    const modelReader = cawRecords.size > 0
      ? (await import("@/data/characters/cawModelCache")).withCawModelBytes(bundledReader, cawRecords)
      : bundledReader;
    const sharedModels = models = new Models(modelReader);
    const resources = await loadMatchResources({
      movesets: launch.participants.map(row => row.moveset),
      modelPaths: launch.participants.map(row => row.modelPath),
      signal,
      models: sharedModels,
    });
    const prepared = await prepareMatch(launch.participants, async () => resources);
    signal.throwIfAborted();

    type Frame = { wrestlers: readonly Wrestler[]; alpha: number; overrides?: ReadonlyMap<number, MatchPoseOverride>; tick: number };
    let lastFrame: Frame | null = null;
    const draw = (frame: Frame) => {
      lastFrame = frame;
      liveScene.render(frame.wrestlers, frame.alpha, frame.overrides, frame.tick);
    };
    const liveScene: MatchArenaScene = scene = new Scene(target, {
      arena: launch.arena,
      arenaPath: launch.arenaPath,
      participants: launch.participants.map(({ index, modelPath }) => ({ index, modelPath })),
      resolveAsset: resolveBundledAsset,
    }, {
      signal,
      resolveTexture: lease.resolve,
      strictSkins: true,
      modelBytes: path => sharedModels.bytes(path),
      onResize: () => { if (lastFrame) draw(lastFrame); },
    });
    await liveScene.load();
    signal.throwIfAborted();

    const onContextLost = () => { if (!disposed) session?.interrupt(new Error("WebGL context lost")); };
    target.addEventListener("webglcontextlost", onContextLost);
    stopContextLoss = () => target.removeEventListener("webglcontextlost", onContextLost);

    const token = {};
    const heldLease = lease;
    const removeListener = stopContextLoss;
    let renderedMatch: object | undefined;
    let released = false;
    const presentation: MatchSessionPresentation = {
      render(run, alpha, overrides) {
        const { match } = run;
        if (match !== renderedMatch) {
          // A fresh run: clear blend history, then prove both skins show the committed pose while the loading screen covers the canvas.
          renderedMatch = match;
          lastFrame = null;
          liveScene.resetBlend();
          verifyingToken = token;
          verifying.value = true;
          liveScene.verifyInitialPose(match.wrestlers).then(() => {
            if (released || renderedMatch !== match || verifyingToken !== token) return;
            verifyingToken = null;
            verifying.value = false;
            draw({ wrestlers: match.wrestlers, alpha: 1, tick: match.tick });
          }, cause => {
            if (released || renderedMatch !== match || verifyingToken !== token) return;
            verifyingToken = null;
            verifying.value = false;
            session?.interrupt(cause);
          });
          return;
        }
        if (verifyingToken === token) return;
        draw({ wrestlers: match.wrestlers, alpha, overrides, tick: match.tick });
      },
      setCamera(mode) {
        liveScene.setCameraPreset(mode);
        if (lastFrame) draw(lastFrame);
      },
      dispose() {
        if (released) return;
        released = true;
        removeListener();
        if (verifyingToken === token) {
          verifyingToken = null;
          verifying.value = false;
        }
        try {
          liveScene.dispose();
        } finally {
          sharedModels.dispose();
          retireLease(heldLease);
        }
      },
    };
    activeLaunch = launch;
    return {
      prepared,
      participants: launch.participants,
      arenaKey: launch.arenaKey,
      geometry: ringGeometryForArena(launch.arena.collision),
      originSaveId: launch.originSaveId,
      presentation,
    };
  } catch (error) {
    stopContextLoss?.();
    try {
      scene?.dispose();
    } finally {
      models?.dispose();
      lease?.release();
    }
    throw error;
  }
}

function commitResult(event: MatchResultCommitEvent): void {
  const launch = activeLaunch;
  commitRunId = event.runId;
  pendingCommit = null;
  saveError.value = "";
  const request = launch ? buildMatchCommitRequest(launch, event, new Date().toISOString()) : null;
  if (!matchCommitEligible(request)) {
    saveState.value = launch?.writers.every(writer => writer.kind === "cpu") ? "skipped" : "idle";
    return;
  }
  pendingCommit = request;
  void persist(request);
}

async function persist(request: MatchCompletionCommitRequest): Promise<void> {
  saveState.value = "saving";
  saveError.value = "";
  try {
    await saves.recordMatchResult(request);
    if (disposed || pendingCommit !== request) return;
    saveState.value = saves.status.mode === "temporary" ? "temporary" : "saved";
  } catch (error) {
    if (disposed || pendingCommit !== request) return;
    saveState.value = "failed";
    saveError.value = saveFailureMessage(error);
    diagnostics.push(Object.freeze({ kind: "observer", cause: error, tick: request.result.tick, generation: -1, runId: request.runId, seed: null }));
  }
}

function retrySave(): void {
  if (pendingCommit && saveState.value === "failed") void persist(pendingCommit);
}

watch(() => view.value.runId, runId => {
  if (runId === commitRunId) return;
  commitRunId = null;
  pendingCommit = null;
  saveState.value = "idle";
  saveError.value = "";
});

watch(() => view.value.presentation, presentation => {
  retainedPresentation = { camera: presentation.camera, sfx: presentation.sfx, bgm: presentation.bgm };
});

function pause(): void { session?.pause(); }
function resume(): void { session?.resume(); }
function rematch(): void { if (recovery.value?.canRematch !== false) void session?.rematch(); }
function openAudioPrompt(key: MatchAudioSwitch): void {
  focusBeforePrompt = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  booleanPrompt.value = {
    key,
    title: key === "sfx" ? "Sound Effects" : "Background Music",
    value: view.value.presentation[key],
  };
}
function chooseAudioPrompt(enabled: boolean): void {
  const prompt = booleanPrompt.value;
  booleanPrompt.value = null;
  if (prompt) session?.setAudioSwitch(prompt.key, enabled);
}
function setCamera(mode: MatchCameraMode): void { session?.setCamera(mode); }
function onPauseSubView(next: PauseSubView): void { pauseSubView.value = next; }

function assignDevice(slot: 0 | 1, value: string): void {
  deviceNotice.value = selectDeviceValue(devices.value, slot, value);
}

function requestConfirm(action: Confirmable): void {
  booleanPrompt.value = null;
  focusBeforePrompt = null;
  focusBeforeConfirm = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  confirming.value = action;
}

function cancelConfirm(): void {
  confirming.value = null;
}

function confirmAction(): void {
  const action = confirming.value;
  confirming.value = null;
  focusBeforeConfirm = null;
  if (action === "restart") void session?.restart();
  else if (action) leave(action);
}

function leave(target: "setup" | "main-menu"): void {
  if (disposed) return;
  if (target === "main-menu") retainedPresentation = { camera: "default", sfx: true, bgm: true };
  dispose();
  if (target === "setup") emit("setup");
  else emit("main-menu");
}

const modal = () => confirming.value ? confirmPanel.value : booleanPrompt.value ? booleanPanel.value : dialogPanel.value;
const fields = () => [...(modal()?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
const focusInitial = () => (modal()?.querySelector<HTMLElement>("[data-initial]:not(:disabled)") ?? fields()[0])?.focus();

watch(() => [dialog.value, confirming.value, booleanPrompt.value?.key ?? null, pauseSubView.value] as const, async (next, previous) => {
  if (next[0] !== "paused") {
    booleanPrompt.value = null;
    pauseSubView.value = "main";
  }
  await nextTick();
  if (disposed) return;
  if (!next[1] && previous?.[1]) {
    if (focusBeforeConfirm?.isConnected && modal()?.contains(focusBeforeConfirm)) focusBeforeConfirm.focus();
    else focusInitial();
    focusBeforeConfirm = null;
    return;
  }
  if (!next[2] && previous?.[2] && !next[1] && next[0] === "paused") {
    const fallback = dialogPanel.value?.querySelector<HTMLElement>(`[data-audio-trigger="${previous[2]}"]`);
    const target = focusBeforePrompt?.isConnected && dialogPanel.value?.contains(focusBeforePrompt) ? focusBeforePrompt : fallback;
    if (target) { target.focus(); focusBeforePrompt = null; return; }
    focusBeforePrompt = null;
  }
  if (next[0] === "paused" && next[3] === "main" && previous?.[3] && previous[3] !== "main" && !next[1] && !next[2]) {
    const trigger = dialogPanel.value?.querySelector<HTMLElement>(`[data-subview-trigger="${previous[3]}"]`);
    if (trigger) { trigger.focus(); return; }
  }
  if (next[0] === null && !next[1]) {
    if (previous?.[0] === "paused") pauseButton.value?.focus();
    else if (document.activeElement instanceof HTMLElement && !document.activeElement.isConnected) document.activeElement.blur();
    return;
  }
  if (next[0] !== previous?.[0] || next[1] !== previous?.[1] || next[2] !== previous?.[2] || next[3] !== previous?.[3]) {
    focusInitial();
  }
}, { immediate: true });

function keepModalFocus(event: FocusEvent): void {
  const panel = modal();
  if (panel && event.target instanceof Node && !panel.contains(event.target)) focusInitial();
}

/** B / Escape: cancel a confirmation/prompt, exit a pause sub-view, resume a pause or cancel loading. */
function back(): boolean {
  if (confirming.value) cancelConfirm();
  else if (booleanPrompt.value) booleanPrompt.value = null;
  else if (dialog.value === "paused") {
    if (!pauseRef.value?.closeSubView()) resume();
  } else if (dialog.value === "loading") leave("setup");
  else return false;
  return true;
}

function onMenuInput({ input, event }: RoutedMenuInput): boolean {
  if (disposed || (!dialog.value && !confirming.value && !booleanPrompt.value)) return false;
  if (!event) void audio.retry();
  const choices = fields();
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (input === "b") {
    if (back()) audio.playMenuCue("back");
    return true;
  }
  const dir = menuDirection(input);
  if (dir) {
    const next = nextSpatialElement(choices, active, dir, { wrapVertical: true });
    if (next && next !== active) {
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest", inline: "nearest" });
      audio.playMenuCue("move");
    }
    return true;
  }
  if (input === "a" && active instanceof HTMLButtonElement && choices.includes(active)) {
    active.click();
    return true;
  }
  return false;
}

function onKeyboard(event: KeyboardEvent): void {
  if (event.defaultPrevented || (!dialog.value && !confirming.value && !booleanPrompt.value)) return;
  if (event.key === "Escape" && !event.repeat) {
    event.preventDefault();
    event.stopPropagation();
    if (back()) audio.playMenuCue("back");
  } else if (event.key === "Tab" && modal()) {
    event.preventDefault();
    const choices = fields();
    if (!choices.length) return;
    const current = choices.indexOf(document.activeElement as HTMLElement);
    const step = event.shiftKey ? -1 : 1;
    const next = current < 0 ? (step > 0 ? 0 : choices.length - 1) : (current + step + choices.length) % choices.length;
    choices[next]?.focus({ preventScroll: true });
  }
}

function onClickCue(event: MouseEvent): void {
  const button = event.target instanceof Element && event.target.closest("button:not(:disabled)");
  if (!button) return;
  const label = button.textContent?.trim() ?? "";
  audio.playMenuCue(label === "Cancel" || label === "Resume" || label === "Back" ? "back" : "select");
}

function retryAudio(event: Event): void {
  if (event.isTrusted) void audio.retry();
}
function visibility(): void { session?.setForeground(focused && !document.hidden); }
function onBlur(): void { focused = false; visibility(); }
function onFocus(): void { focused = true; visibility(); }

function frame(time: number): void {
  if (disposed) return;
  if (!verifying.value) session?.frame(time);
  frameId = requestAnimationFrame(frame);
}

onMounted(() => {
  stopDevices = inputRouter.subscribeDevices(snapshot => {
    devices.value = snapshot;
    if (!view.value.disconnectedSlots.length) deviceNotice.value = "";
  });
  if (!session) stopMenu = inputRouter.openMenu(onMenuInput);
  window.addEventListener("keydown", retryAudio, true);
  window.addEventListener("pointerdown", retryAudio, true);
  window.addEventListener("focus", onFocus);
  window.addEventListener("blur", onBlur);
  document.addEventListener("visibilitychange", visibility);
  document.addEventListener("focusin", keepModalFocus);
  focused = document.hasFocus();
  visibility();
  frameId = requestAnimationFrame(frame);
  void session?.launch();
});

function dispose(): void {
  if (disposed) return;
  disposed = true;
  booleanPrompt.value = null;
  cancelAnimationFrame(frameId);
  window.removeEventListener("keydown", retryAudio, true);
  window.removeEventListener("pointerdown", retryAudio, true);
  window.removeEventListener("focus", onFocus);
  window.removeEventListener("blur", onBlur);
  document.removeEventListener("visibilitychange", visibility);
  document.removeEventListener("focusin", keepModalFocus);
  stopDevices?.();
  stopMenu?.();
  if (session) session.dispose();
  else audio.release();
  releaseBridge();
  pendingCommit = null;
}

onBeforeUnmount(dispose);
</script>

<style scoped>
.production-match { position: absolute; inset: 0; background: #0d0e13; color: #f8f3ed; color-scheme: dark; font-family: var(--vpg-font-body); }
.match-canvas { display: block; width: 100%; height: 100%; }
.match-interface { position: absolute; inset: max(.85rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-right)) max(.85rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left)); pointer-events: none; }
.match-tools { position: absolute; top: 2.85rem; left: 50%; transform: translateX(-50%); display: flex; flex-wrap: wrap; justify-content: center; gap: .6rem; align-items: center; }
.match-tools button { pointer-events: auto; font-family: "Press Start 2P", var(--vpg-font-pixel, monospace); font-size: .72rem; text-transform: uppercase; color: #ffffff; background: rgba(4, 20, 26, 0.85); border: 2px solid #00fefc; padding: .42rem .75rem; cursor: pointer; }
.match-tools button:hover, .match-tools button:focus-visible { background: rgba(50, 242, 148, 0.45); border-color: #32f294; outline: 2px solid #fafd71; outline-offset: 2px; }
.match-status { background: rgba(4, 20, 26, 0.88); border-top: 2px solid #00fefc; padding: .4rem .65rem; margin: 0; font-family: "Press Start 2P", var(--vpg-font-pixel, monospace); font-size: .68rem; }
.match-shade { position: absolute; inset: 0; display: grid; place-items: center; background: #040a0ead; padding: 1rem; }
.match-shade--loading { background: #080d12; }
.match-shade--result { place-items: end center; background: linear-gradient(to bottom, transparent 35%, #040a0ed0); }
.match-dialog { box-sizing: border-box; width: min(100%, 36rem); max-height: 100%; padding: 0; border: none; background: transparent; box-shadow: none; pointer-events: auto; }
.match-dialog--paused { width: min(100%, 31rem); }
.match-dialog--boolean { width: min(100%, 34rem); }
.loading-detail { margin: 0; color: #d8ffff; }
.dialog-actions { display: flex; flex-wrap: wrap; gap: .7rem; margin-top: 1.15rem; }
</style>
