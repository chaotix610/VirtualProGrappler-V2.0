<template>
  <main class="match-tool" @keydown.capture="onKeyboard" @click.capture="onClickCue">
    <canvas ref="canvas" class="match-canvas" aria-label="RAW is WAR match" />

    <div v-if="view.gameplay" class="match-interface" :inert="view.screen !== 'running'">
      <MatchParticipantHud v-if="view.presentation.hud" :participants="hudParticipants" :director="view.director" :match-key="view.generation" />
      <div class="match-tools">
        <button v-if="view.screen === 'running'" ref="pauseButton" @click="session.pause()">Pause</button>
        <p v-if="view.blockReason === 'Loading selected animation'" role="status">Loading selected animation…</p>
        <p v-if="view.opponent === 'controller2'" class="controller-status">P2 · {{ describeDevice(devices.slots[1]) }}</p>
        <p v-else-if="view.opponent === 'cpu'" class="controller-status">P2 · CPU · {{ difficultyLabel(view.difficulty) }}</p>
      </div>
    </div>
    <div v-if="view.gameplay && view.presentation.outputs.length" class="outputs-position" :inert="view.screen !== 'running'">
      <MatchDevOutputs :view="view" :fixture="fixtureDetails" :devices="devices" />
    </div>

    <div v-if="view.screen !== 'running'" v-show="!view.confirmingExit && !booleanPrompt" class="match-shade"
      :class="{ 'match-shade--orbit': view.deck === 'camera' && view.presentation.orbit }">
      <section ref="underlying" class="match-dialog" :class="`match-dialog--${view.screen}`"
        role="dialog" aria-modal="true" aria-labelledby="match-dialog-title">
        <MatchHudDialogFrame :variant="view.screen === 'paused' ? 'pause' : 'hud'" badge="CONTROLLER 1">
          <MatchDevPause v-if="view.screen === 'paused'" :view="view" :session="session" :devices="devices"
            @open-toggle="openBooleanPrompt" />
          <template v-else>
            <h1 id="match-dialog-title" :role="view.screen === 'loading' ? 'status' : undefined">{{ screenTitle }}</h1>
            <p v-if="view.screen === 'error'" role="alert" class="diagnostic">{{ view.error }}</p>
            <dl v-if="view.result">
              <dt>Kind</dt><dd>{{ finishKindLabel(view.result.kind) }}</dd>
              <template v-if="view.result.winnerName !== null && view.result.loserName !== null">
                <dt>Winner</dt><dd>{{ view.result.winnerName }}</dd>
                <dt>Loser</dt><dd>{{ view.result.loserName }}</dd>
              </template>
              <template v-else>
                <dt>Draw</dt><dd>{{ drawReasonLabel(view.result.drawReason) }}</dd>
              </template>
              <dt>Time</dt><dd>{{ view.result.clock }}</dd>
              <dt>Tick</dt><dd>{{ view.result.tick }}</dd>
            </dl>
            <template v-if="view.diagnostic">
              <p role="alert" class="diagnostic">{{ view.diagnostic.reason }}</p>
              <dl>
                <dt>Tick</dt><dd>{{ view.diagnostic.tick }}</dd>
                <dt>Participant</dt><dd>{{ diagnosticParticipant }}</dd>
                <dt>State / Frame</dt><dd>{{ view.diagnostic.state ?? 'Unavailable' }} / {{ view.diagnostic.frame ?? 'Unavailable' }}</dd>
                <dt>Slot / Master / Record</dt><dd>{{ diagnosticMove }}</dd>
                <dt>Clip</dt><dd>{{ view.diagnostic.clip ?? 'Unavailable' }}</dd>
                <template v-if="view.diagnostic.path"><dt>File</dt><dd>{{ view.diagnostic.path }}</dd></template>
                <template v-if="view.diagnostic.dependency"><dt>Dependency</dt><dd>{{ view.diagnostic.dependency }}</dd></template>
              </dl>
              <p v-if="view.diagnostic.error" class="diagnostic">{{ view.diagnostic.error }}</p>
            </template>
            <div class="dialog-actions">
              <button v-if="view.screen === 'result' || view.screen === 'gap'" data-initial @click="session.reset()">Reset match</button>
              <button :data-initial="view.screen === 'loading' || view.screen === 'error' ? '' : undefined" @click="session.requestExit()">Exit</button>
            </div>
          </template>
        </MatchHudDialogFrame>
      </section>
    </div>

    <div v-if="booleanPrompt" class="match-shade">
      <section ref="booleanPanel" class="match-dialog match-dialog--boolean" role="dialog" aria-modal="true" aria-labelledby="match-toggle-title">
        <MatchHudBooleanDialog
          title-id="match-toggle-title"
          :title="booleanPrompt.title"
          :value="booleanPrompt.value"
          :true-label="booleanPrompt.trueLabel"
          :false-label="booleanPrompt.falseLabel"
          @choose="chooseBooleanPrompt"
        />
      </section>
    </div>

    <div v-if="view.confirmingExit" class="match-shade">
      <section ref="confirmation" class="match-dialog match-dialog--confirm match-dialog--boolean" role="alertdialog" aria-modal="true" aria-labelledby="match-exit-title">
        <MatchHudBooleanDialog
          title-id="match-exit-title"
          title="Exit match?"
          :value="false"
          true-label="Yes"
          false-label="No"
          @choose="yes => yes ? confirmExit() : session.cancelExit()"
        />
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { acquireAudioLease } from "@/audio/menuAudio";
import { inputRouter, type RoutedMenuInput } from "@/game/InputRouter";
import { menuDirection } from "@/game/VirtualController";
import { nextSpatialElement } from "./spatialNavigation";
import type { CpuDifficulty } from "@/game/combat/cpu/types";
import type { DrawReason, MatchFinish } from "@/game/combat/director/types";
import type { CombatModelResources } from "@/data/combat/hitRadii";
import type { MatchArenaScene } from "@/renderer/MatchArenaScene";
import MatchDevPause, { type PauseBooleanPromptRequest } from "./combat/MatchDevPause.vue";
import MatchHudBooleanDialog from "./combat/MatchHudBooleanDialog.vue";
import MatchHudDialogFrame from "./combat/MatchHudDialogFrame.vue";
import MatchParticipantHud from "./combat/MatchParticipantHud.vue";
import MatchDevOutputs from "./combat/MatchDevOutputs.vue";
import { describeDevice } from "./combat/matchDevInput";
import { MatchDevSession } from "./combat/matchDevSession";
import { readFixture, type FixtureSnapshot } from "./combat/matchDevSnapshots";

type RendererReadback = ReturnType<MatchArenaScene["developmentReadback"]>;
declare global {
  interface Window {
    __matchDevTool?: {
      snapshot: MatchDevSession["snapshot"];
      fixture: () => FixtureSnapshot | null;
      renderer: () => RendererReadback;
      setOpponent: (mode: string) => boolean;
      setDifficulty: (difficulty: string) => boolean;
    };
  }
}

const emit = defineEmits<{ exit: [] }>();
const canvas = ref<HTMLCanvasElement | null>(null);
const underlying = ref<HTMLElement | null>(null);
const booleanPanel = ref<HTMLElement | null>(null);
const confirmation = ref<HTMLElement | null>(null);
const pauseButton = ref<HTMLButtonElement | null>(null);
const booleanPrompt = ref<PauseBooleanPromptRequest | null>(null);
const fixtureDetails = shallowRef<FixtureSnapshot | null>(null);
const devices = shallowRef(inputRouter.devices());
const signalController = new AbortController();
const assetController = new AbortController();
const audio = acquireAudioLease("match", { sfx: true, bgm: true });
let renderer: MatchArenaScene | undefined;
let renderedMatch: object | undefined;
/** Tool-session GLB bytes and normalized radii, shared by the numeric reader and the scene (CHAR-D2). */
let models: CombatModelResources | undefined;
let appliedPresentation: ReturnType<MatchDevSession["snapshot"]>["presentation"] | undefined;
let stopDevices: (() => void) | undefined;
let frameId = 0;
let focusBeforeExit: HTMLElement | null = null;
let focusBeforePrompt: HTMLElement | null = null;
let focused = true;

const session = new MatchDevSession({
  router: inputRouter, audio, changed: () => { view.value = session.snapshot(); },
  render: ({ match }, alpha, poseOverrides) => {
    if (renderedMatch && renderedMatch !== match) renderer?.resetBlend();
    renderedMatch = match;
    renderer?.render(match.wrestlers, alpha, poseOverrides, match.tick);
  },
  menuInput: onMenuInput,
});
const view = shallowRef(session.snapshot());

const finishLabels: Record<MatchFinish, string> = {
  pinfall: "Pinfall",
  submission: "Submission",
  ko: "KO",
  count_out: "Count-out",
  time_limit: "Time limit",
};
const drawLabels: Record<DrawReason, string> = {
  double_ko: "Double KO",
  double_count_out: "Double count-out",
  time_limit: "Time limit draw",
};
const difficultyLabels: Record<CpuDifficulty, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
const finishKindLabel = (kind: MatchFinish) => finishLabels[kind];
const drawReasonLabel = (reason: DrawReason | null) => (reason ? drawLabels[reason] : "Draw");
const difficultyLabel = (difficulty: CpuDifficulty) => difficultyLabels[difficulty];

const screenTitle = computed(() => ({
  loading: "Loading match…", error: "Match unavailable", result: "Development result", gap: "Named gap",
  paused: "Match paused", running: "",
})[view.value.screen]);

const diagnosticParticipant = computed(() => {
  const index = view.value.diagnostic?.participant;
  return index == null ? "Unavailable" : view.value.gameplay?.participants[index]?.name ?? `P${index + 1}`;
});
const diagnosticMove = computed(() => {
  const move = view.value.diagnostic?.move;
  return [move?.slot, move?.master, move?.record].map(value => value ?? "Unavailable").join(" / ");
});
const hudParticipants = computed(() =>
  (view.value.gameplay?.participants ?? []).map((participant) => {
    const isCpu = participant.index > 0 && view.value.opponent === "cpu";
    return {
      ...participant,
      writer: isCpu ? ("cpu" as const) : ("human" as const),
      ...(isCpu ? {} : { controllerSlot: participant.index }),
      health: participant.condition.health,
    };
  }),
);

const modal = () => view.value.confirmingExit ? confirmation.value : booleanPrompt.value ? booleanPanel.value : underlying.value;
const fields = () => [...(modal()?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
const focusInitial = () => (modal()?.querySelector<HTMLElement>("[data-initial]:not(:disabled)") ?? fields()[0])?.focus();

function openBooleanPrompt(request: PauseBooleanPromptRequest) {
  focusBeforePrompt = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  booleanPrompt.value = request;
}

function chooseBooleanPrompt(enabled: boolean) {
  const prompt = booleanPrompt.value;
  booleanPrompt.value = null;
  prompt?.apply(enabled);
}

watch(() => [view.value.screen, view.value.deck, view.value.confirmingExit, booleanPrompt.value?.key ?? null] as const, async (next, previous) => {
  if (next[0] !== "paused" || next[2]) {
    booleanPrompt.value = null;
  }
  if (next.every((value, index) => value === previous?.[index])) return;
  if (next[2] && !previous?.[2]) focusBeforeExit = document.activeElement as HTMLElement;
  await nextTick();
  if (signalController.signal.aborted) return;
  if (!next[2] && previous?.[2] && focusBeforeExit?.offsetParent) {
    focusBeforeExit.focus();
    focusBeforeExit = null;
    return;
  }
  if (!next[3] && previous?.[3] && next[0] === "paused" && !next[2]) {
    const fallback = underlying.value?.querySelector<HTMLElement>(`[data-toggle-trigger="${previous[3]}"]`);
    const target = focusBeforePrompt?.offsetParent && underlying.value?.contains(focusBeforePrompt) ? focusBeforePrompt : fallback;
    if (target) {
      target.focus();
      focusBeforePrompt = null;
      return;
    }
    focusBeforePrompt = null;
  }
  if (next[0] === "running" && pauseButton.value) {
    if (previous?.[0] !== "loading") pauseButton.value.focus();
    return;
  }
  if (next[0] === "paused" && previous?.[1] && next[1] !== previous[1] && !next[2] && !next[3]) {
    const action = underlying.value?.querySelector<HTMLElement>(`[data-open-deck="${previous[1]}"]`);
    if (action) { action.focus(); return; }
  }
  focusInitial();
});

function keepModalFocus(event: FocusEvent) {
  const dialog = modal();
  if (dialog?.offsetParent && event.target instanceof Node && !dialog.contains(event.target)) focusInitial();
}

function parentDeckFor(deck: typeof view.value.deck) {
  if (deck === "cameraPreset") return "camera";
  if (deck === "cpuDifficulty" || deck === "p2Device") return "opponent";
  return "main";
}

function back() {
  if (view.value.confirmingExit) session.cancelExit();
  else if (booleanPrompt.value) booleanPrompt.value = null;
  else if (view.value.screen === "paused") {
    if (view.value.deck === "main") session.resume();
    else session.setDeck(parentDeckFor(view.value.deck));
  } else if (view.value.screen === "running") session.pause();
  else session.requestExit();
}

function onMenuInput({ input, event }: RoutedMenuInput): boolean {
  if (view.value.screen === "running") return false;
  if (!event) void audio.retry();
  const choices = fields();
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (input === "b") {
    audio.playMenuCue("back");
    back();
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

function onKeyboard(event: KeyboardEvent) {
  if (event.defaultPrevented || view.value.screen === "running") return;
  if (event.key === "Escape" && !event.repeat) {
    event.preventDefault();
    event.stopPropagation();
    audio.playMenuCue("back");
    back();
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

function onClickCue(event: MouseEvent) {
  const button = event.target instanceof Element && event.target.closest("button:not(:disabled)");
  if (button) audio.playMenuCue(button.textContent?.trim() === "Back" || button.textContent?.trim() === "No" ? "back" : "select");
}

function retryAudio(event: Event) {
  if (event.isTrusted) void audio.retry();
}

function visibility() { session.setForeground(focused && !document.hidden); }
function blur() { focused = false; visibility(); }
function focus() { focused = true; visibility(); }

function frame(time: number) {
  if (signalController.signal.aborted) return;
  const presentation = view.value.presentation;
  if (renderer && presentation !== appliedPresentation) {
    renderer.overlays = { ...presentation.overlays };
    if (presentation.camera !== appliedPresentation?.camera) renderer.setCameraPreset(presentation.camera);
    if (presentation.orbit !== appliedPresentation?.orbit) renderer.setOrbitEnabled(presentation.orbit);
    appliedPresentation = presentation;
  }
  session.frame(time);
  frameId = requestAnimationFrame(frame);
}

async function load() {
  const { signal } = signalController;
  try {
    const [{ resolveMatchDevFixture, loadMatchDevResources }, { prepareMatch, createMatch },
      { MatchArenaScene }, { RAW_MATCH_ARENA_PRESET }, { CombatModelResources }] = await Promise.all([
      import("@/data/combat/matchDevFixture"), import("./combat/matchBootstrap"),
      import("@/renderer/MatchArenaScene"), import("@/renderer/matchArenaPresets"), import("@/data/combat/hitRadii"),
    ]);
    signal.throwIfAborted();
    const fixture = resolveMatchDevFixture();
    const resources = models = new CombatModelResources(async (path, modelSignal) => {
      const url = fixture.resolveAsset(path);
      if (!url) throw new Error("required character model is missing");
      const response = await fetch(url, { signal: modelSignal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    }, assetController.signal);
    renderer = new MatchArenaScene(canvas.value, fixture, {
      signal: assetController.signal, onResize: () => session.invalidateRender(), modelBytes: path => resources.bytes(path),
    });
    const [prepared] = await Promise.all([
      prepareMatch(fixture.participants, () => loadMatchDevResources(fixture, { signal: assetController.signal, models: resources })),
      renderer.load(),
    ]);
    signal.throwIfAborted();
    for (const { index, modelPath } of fixture.participants) renderer.setHitRadii(index, prepared.radii.get(modelPath));
    fixtureDetails.value = readFixture(fixture, RAW_MATCH_ARENA_PRESET.id, RAW_MATCH_ARENA_PRESET.lighting.id);
    session.ready(fixture, prepared, createMatch);
  } catch (error) {
    if (signal.aborted) return;
    assetController.abort();
    renderer?.dispose();
    renderer = undefined;
    models?.dispose();
    session.fail(error instanceof Error ? error.message : String(error));
  }
}

const readback = {
  snapshot: () => session.snapshot(), fixture: () => fixtureDetails.value,
  renderer: () => renderer?.developmentReadback(),
  setOpponent: (mode: string) => session.setOpponent(mode),
  setDifficulty: (difficulty: string) => session.setDifficulty(difficulty),
};

onMounted(() => {
  stopDevices = inputRouter.subscribeDevices(snapshot => { devices.value = snapshot; });
  window.addEventListener("keydown", retryAudio, true);
  window.addEventListener("pointerdown", retryAudio, true);
  window.addEventListener("focus", focus);
  window.addEventListener("blur", blur);
  document.addEventListener("visibilitychange", visibility);
  document.addEventListener("focusin", keepModalFocus);
  visibility();
  focusInitial();
  if (import.meta.env.DEV) window.__matchDevTool = readback;
  frameId = requestAnimationFrame(frame);
  void load();
});

function dispose() {
  if (signalController.signal.aborted) return;
  booleanPrompt.value = null;
  cancelAnimationFrame(frameId);
  window.removeEventListener("keydown", retryAudio, true);
  window.removeEventListener("pointerdown", retryAudio, true);
  window.removeEventListener("focus", focus);
  window.removeEventListener("blur", blur);
  document.removeEventListener("visibilitychange", visibility);
  document.removeEventListener("focusin", keepModalFocus);
  stopDevices?.();
  session.dispose();
  signalController.abort();
  assetController.abort();
  renderer?.dispose();
  renderer = undefined;
  models?.dispose();
  models = undefined;
  if (import.meta.env.DEV && window.__matchDevTool === readback) delete window.__matchDevTool;
}

function confirmExit() {
  dispose();
  emit("exit");
}

onBeforeUnmount(dispose);
</script>

<style scoped>
.match-tool { position: absolute; inset: 0; background: #0d0e13; color: #f8f3ed; color-scheme: dark; }
.match-canvas { display: block; width: 100%; height: 100%; }
.match-interface { position: absolute; inset: max(.85rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-right)) max(.85rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left)); pointer-events: none; }
.match-tools { position: absolute; top: 2.85rem; left: 50%; transform: translateX(-50%); display: flex; flex-wrap: wrap; justify-content: center; gap: .6rem; align-items: center; }
.match-tools button { pointer-events: auto; font-family: "Press Start 2P", var(--vpg-font-pixel, monospace); font-size: .72rem; text-transform: uppercase; color: #ffffff; background: rgba(4, 20, 26, 0.85); border: 2px solid #00fefc; padding: .42rem .75rem; cursor: pointer; }
.match-tools button:hover, .match-tools button:focus-visible { background: rgba(50, 242, 148, 0.45); border-color: #32f294; outline: 2px solid #fafd71; outline-offset: 2px; }
.match-tools p { background: rgba(4, 20, 26, 0.88); border-top: 2px solid #00fefc; padding: .4rem .65rem; margin: 0; font-family: "Press Start 2P", var(--vpg-font-pixel, monospace); font-size: .65rem; }
.outputs-position { position: absolute; right: max(1rem, env(safe-area-inset-right)); top: 9rem; bottom: max(1rem, env(safe-area-inset-bottom)); max-width: calc(100% - 2rem); pointer-events: none; }
.match-shade { position: absolute; inset: 0; display: grid; place-items: center; background: #040a0ead; padding: 1rem; }
.match-shade--orbit { pointer-events: none; }
.match-dialog { box-sizing: border-box; width: min(100%, 36rem); max-height: 100%; padding: 0; border: none; background: transparent; box-shadow: none; pointer-events: auto; }
.match-dialog--paused { width: min(100%, 31rem); }
.match-dialog--boolean { width: min(100%, 34rem); }
.dialog-actions { display: flex; flex-wrap: wrap; gap: .7rem; margin-top: 1.15rem; }
.diagnostic { color: #fafd71; overflow-wrap: anywhere; }
</style>
