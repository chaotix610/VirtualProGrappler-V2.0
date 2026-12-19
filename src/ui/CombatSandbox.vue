<!-- Vue presentation module. Teaching focus: how reactive screen state calls domain stores and presents results without owning gameplay rules. File: src/ui/CombatSandbox.vue -->
<template>
  <main class="sandbox">
    <header>
      <div><p class="eyebrow">Virtual Pro Grappler · Development</p><h1>Combat state machine</h1></div>
      <button @click="$emit('back')">Back to menus</button>
    </header>
    <p class="intro">{{ strikePreview ? 'Combat preview · Strikes, counters, lock-ups, condition, Spirit and taunts.' : movement ? 'Milestone 2 · Ring locomotion, focus, rebounds and body collision.' : 'Milestone 1 · Fixed tick and virtual input. Wrestlers remain in pre-bell state 0.' }}</p>

    <section class="toolbar" aria-label="Simulation controls">
      <label>Match input mode
        <select aria-label="Match input mode" :value="mode" :disabled="loading" @change="changeMode">
          <option value="single">Single pad</option>
          <option value="two">Local multiplayer (2)</option>
          <option value="four">Local multiplayer (4)</option>
        </select>
      </label>
      <label>64-bit seed <input v-model="seed" spellcheck="false" aria-label="Match seed" /></label>
      <button @click="reset">Reset</button>
      <button :disabled="handoff !== null || simulationFailed || swapping" @click="toggleRunning">{{ running ? 'Pause' : 'Run' }}</button>
      <button :disabled="phase !== 'stepping' || handoff !== null || simulationFailed || loadingMove || swapping" @click="step">Step one update</button>
      <button v-if="!movement" :disabled="loading" @click="loadMovement">{{ loading ? 'Loading locomotion…' : 'Load ring locomotion' }}</button>
      <button v-else @click="showInputOnly">Input only</button>
      <button v-if="!strikePreview" :disabled="loading" @click="loadStrikes">{{ loading ? 'Loading…' : 'Load strike preview' }}</button>
      <button v-if="!catalog" :disabled="catalogLoading" @click="loadCatalog">{{ catalogLoading ? 'Loading data…' : 'Inspect combat data' }}</button>
      <span class="tick">Tick <strong>{{ tick }}</strong> · 30 Hz</span>
    </section>
    <p v-if="phase === 'paused' && !simulationFailed && handoff === null" role="status">Match paused. Press P1 Start or Run to resume.</p>
    <section v-if="mode !== 'single'" class="toolbar" aria-label="Player devices">
      <div v-for="slot in activeSlots" :key="slot" class="player-device">
        <label>P{{ slot + 1 }} Assigned Device
          <select :value="assignedDeviceValue(devices, slot)" @change="assign(slot, $event)">
            <option v-for="option in deviceOptions(devices, slot)" :key="option.value" :value="option.value" :disabled="option.disabled">{{ option.label }}</option>
          </select>
        </label>
      </div>
      <p v-if="!devices.gamepads.length">Press a button on your gamepad to show it here.</p>
      <p v-if="deviceNotice" class="error" role="status">{{ deviceNotice }}</p>
    </section>
    <section v-if="strikePreview" class="toolbar" aria-label="Sandbox pin probe">
      <label><input v-model="sandboxCount" type="checkbox" @change="setSandboxCount" /> Sandbox referee count 0</label>
      <button :disabled="phase !== 'stepping' || handoff !== null || loadingMove || simulationFailed || swapping || !rows[selected]?.canCover" @click="sandboxPin">Sandbox cover focused opponent</button>
      <button :disabled="phase !== 'stepping' || handoff !== null || loadingMove || simulationFailed || swapping || !rows[selected]?.canReleaseCover" @click="sandboxRelease">Sandbox release cover</button>
    </section>
    <section v-if="mode === 'two' && strikePreview" class="toolbar" aria-label="Sandbox P2 control">
      <label>P2 Control
        <select aria-label="P2 control" :value="p2Control" :disabled="swapping" @change="changeP2Control">
          <option value="controller2">Controller 2</option>
          <option value="idle">Idle</option>
          <option value="cpu" :disabled="!cpuGateEnabled">CPU</option>
        </select>
      </label>
      <label v-if="p2Control === 'cpu'">P2 Difficulty
        <select aria-label="P2 difficulty" :value="p2Difficulty" :disabled="swapping" @change="changeP2Difficulty">
          <option value="easy">Easy</option>
          <option value="normal">Normal</option>
          <option value="hard">Hard</option>
        </select>
      </label>
      <span v-if="p2CpuDiag" class="motion" role="status" aria-label="P2 CPU diagnostic">
        CPU · writer {{ p2CpuDiag.writer }} · preset {{ p2CpuDiag.preset ?? '—' }} · gesture {{ p2CpuDiag.gesture ?? '—' }} · decision {{ p2CpuDiag.decisionTick ?? '—' }} · withheld {{ p2CpuDiag.withheld ?? '—' }}
      </span>
    </section>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="handoff !== null" role="status">Player {{ handoff + 1 }} reached state {{ strikePreview?.handoffState }}<template v-if="strikePreview?.nextSlot">, next slot {{ strikePreview.nextSlot }}</template>. Preview paused: {{ strikePreview?.handoffReason ?? 'hold or positional gameplay is not implemented yet' }}. Reset to restart.</p>
    <p v-else-if="loadingMove" role="status">Loading selected grapple animations…</p>
    <p v-else-if="runningGrappleGap" role="status">{{ runningGrappleGap }}</p>
    <p v-if="swapping" role="status">Preparing the selected model · paused at tick {{ tick }}.</p>
    <p v-if="strikePreview" class="motion">Effect dispatches: strikes {{ effects.strikes }} · counters {{ effects.counters }} · blocks {{ effects.blocks }} · cuts {{ effects.cuts }}.</p>
    <section v-if="movement" class="ring-view" aria-label="Locomotion preview">
      <div class="ring-canvas">
        <canvas ref="sceneCanvas" aria-label="Ring and animated wrestler skeletons"></canvas>
        <span v-for="(_, index) in activeModels" :key="index" :ref="element => setBadge(index, element)" class="ring-badge" hidden>P{{ index + 1 }}</span>
      </div>
      <p v-if="rendererError" class="error" role="status">{{ rendererError }}</p>
      <div class="overlay-controls" role="group" aria-label="Ring overlays">
        <label><input v-model="overlays.skeleton" type="checkbox" /> Debug skeleton</label>
        <label><input v-model="overlays.hitBounds" type="checkbox" /> Hit bounds</label>
        <label><input v-model="overlays.focus" type="checkbox" /> Focus lines</label>
      </div>
      <div class="model-controls" role="group" aria-label="Wrestler models">
        <div v-for="(path, index) in activeModels" :key="index" class="model-control">
          <label>P{{ index + 1 }} model
            <select v-model="models[index]" :aria-describedby="`model-status-${index + 1}`" @change="changeModel(index)">
              <option v-for="model in rosterModels" :key="model.path" :value="model.path">{{ model.name }}</option>
            </select>
          </label>
          <span :id="`model-status-${index + 1}`" class="model-status" aria-live="polite">{{ swapPending[index] ? 'Preparing model · previous model active' : rendererStatus[modelStatus[index]] }}</span>
          <span class="model-status model-radii">P{{ index + 1 }} hit radii · {{ modelName(committedModels[index]) }} · normalized 0.01 m/unit</span>
          <button v-if="modelStatus[index] === 'error' && !swapPending[index]" :aria-label="`Retry P${index + 1} model`" @click="changeModel(index)">Retry</button>
        </div>
      </div>
      <p>D-pad walks · C-Down starts a run · fresh D-pad/C-Down stops it · C-Right cycles focus. C-Up with a direction at the ropes or skirt switches surfaces. Hold C-Up for 8 updates to cross both edges. L ducks around while running in the strike preview.</p>
      <p v-if="strikePreview">Tap B for a weak strike or hold for 8 updates for a strong strike. Tap or hold A for a weak or strong grab. In a lock-up, A or B with the D-pad selects a move. R breaks off ordinary and back corner lock-ups. While standing, time L against a front grab or use R to guard against strikes. A fresh guard counters. B strikes while running. Hold A while running to attempt an available running grapple. Stick ↑/←/→ taunts (or mocks on an opposite swing within 7 updates), Stick ↓ kneels, D-pad into a corner + Stick taunts in 28, and Stick when Full starts Special!. Switch Human pad to control a defender.</p>
    </section>
    <section class="trace" aria-label="Tick ordering">
      <span>Last player pass <strong>{{ turnOrder }}</strong></span>
      <span>Next starting player <strong>{{ nextStart }}</strong></span>
      <span>Interpolation <strong>{{ alpha }}</strong></span>
    </section>

    <section class="players" aria-label="Wrestlers">
      <article v-for="row in rows" :key="row.index" :class="{ selected: selected === row.index }">
        <div class="player-heading"><h2>Player {{ row.index + 1 }}<span v-if="row.name"> · {{ row.name }}</span></h2><button :aria-pressed="selected === row.index" @click="selected = row.index">{{ mode === 'single' ? (selected === row.index ? 'Human pad' : 'Control') : (selected === row.index ? 'Selected' : 'Inspect') }}</button></div>
        <p class="state">State <strong>{{ row.state }}</strong> · step {{ row.step }}</p>
        <p v-if="row.position" class="motion">{{ row.position }} · focus {{ row.focus }}<br />animation {{ row.animation }} · {{ row.location }}</p>
        <p v-if="row.condition" class="motion">{{ row.condition }}<br />{{ row.joints }}</p>
        <p v-if="row.recoveryTimer" class="motion">{{ row.recoveryTimer }}</p>
        <p v-if="row.matTimer" class="motion">{{ row.matTimer }}</p>
        <TestOfStrengthMeter v-if="row.testOfStrength?.actor === row.index" :contest="row.testOfStrength" />
        <dl>
          <dt>Down</dt><dd>{{ row.down }}</dd>
          <dt>Pressed</dt><dd>{{ row.pressed }}</dd>
          <dt>Recent</dt><dd>{{ row.recent }}</dd>
          <dt>Stick</dt><dd>{{ row.stick }}</dd>
        </dl>
        <div class="decisions"><span>A: {{ row.a }}</span><span>B: {{ row.b }}</span><span>C-Up: {{ row.cUp }}</span></div>
        <p class="history-label">10 samples · newest first</p>
        <div class="history"><code v-for="(sample, index) in row.history" :key="index">{{ sample }}</code></div>
      </article>
    </section>

    <section v-if="catalog" class="data-panel" aria-label="Combat data inspector">
      <h2>Milestone 3 · Resolved combat data</h2>
      <p>{{ catalog.wrestlers.length }} wrestlers · {{ catalog.records.size }} records · {{ catalog.masters.size }} masters · {{ catalog.animationFiles.size }} verified animation identities.</p>
      <div class="data-controls">
        <label>Wrestler <select v-model.number="inspectRoster"><option v-for="(w,index) in catalog.wrestlers" :key="w.profile.id" :value="index">{{ w.profile.name }}</option></select></label>
        <label>Slot <input v-model.number="inspectSlot" type="number" min="1" :max="inspectedWrestler?.moveset.slots.size ?? 291" /></label>
      </div>
      <p v-if="inspectedWrestler">Speed {{ inspectedWrestler.profile.parameters[0] }} · {{ inspectedWrestler.profile.weightLb }} lb · weight factor {{ inspectedWrestler.profile.weightFactor }} · {{ inspectedWrestler.moveset.continuations.size }} allocated continuations.</p>
      <template v-if="inspectedEntry && inspectedMaster && inspectedRecord">
        <p>Slot {{ inspectedEntry.slot }} → master {{ inspectedMaster.id }} → record {{ inspectedRecord.id }} · {{ inspectedRecord.name }} · {{ inspectedEntry.filledBy }}<span v-if="inspectedEntry.continuationSlot"> · continuation {{ inspectedEntry.continuationSlot }}</span></p>
        <p v-if="inspectedMaster.noAnimation">No-animation sentinel 13090/13091.</p>
        <div v-else class="clip-list">
          <div v-for="clip in inspectedClips" :key="clip.role">
            <strong>{{ clip.role }}</strong> · file {{ clip.file }}
            <template v-if="clip.definition"> · {{ clip.definition.id }} · {{ clip.definition.length }} updates<template v-if="clip.definition.timingSource.endsWith('-fallback')"> · provisional timing</template> <button :disabled="previewLoading" @click="loadPreview(clip.file)">Load samples</button></template>
            <span v-else class="error"> · {{ clip.error }}</span>
          </div>
        </div>
      </template>
      <p v-else>This slot is empty.</p>
      <div v-if="previewClip" class="clip-preview">
        <label>{{ previewClip.id }} · update {{ previewFrame }}/{{ previewClip.length }} <input v-model.number="previewFrame" type="range" min="0" :max="previewClip.length" step="1" /></label>
        <p>Pelvis: {{ previewPelvis }} game units · {{ previewClip.frames.length }} GLB samples, 19 joints each. Extra CSV updates hold the final sample.</p>
      </div>
      <p class="data-gaps">{{ catalog.rosterRepairs.length }} explicit reference-roster repairs applied. Source gaps: {{ catalog.issues.length }} master-used files have no verified GLB identity; file 17524 also lacks gameplay timing. {{ catalog.continuationGaps.length }} pin-ending masters reserve empty continuation slots. Missing data is reported when requested.</p>
    </section>

    <section class="pad-panel" aria-label="Virtual input controls">
      <h2>Player {{ selected + 1 }} virtual pad</h2>
      <p>Use the assigned device or hold the buttons below to send input to the selected wrestler.</p>
      <div class="virtual-buttons">
        <button v-for="control in controls" :key="control.input"
          @pointerdown.prevent="press($event, control.input)" @pointerup="release"
          @pointercancel="release" @lostpointercapture="release">{{ control.label }}</button>
      </div>
      <p class="rng">Independent PCG32 preview for this seed: <code>{{ preview }}</code></p>
    </section>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from "vue";
import type { ComponentPublicInstance } from "vue";
import { knownAssetPaths } from "@/data/assets";
import { PLAYER_SLOTS, type PlayerSlot } from "@/data/controls";
import { inputRouter, type MatchInputPhase, type MatchInputSession, type RoutedMenuInput, type WrestlerIndex, type WrestlerWriter, type WriterLayout } from "@/game/InputRouter";
import { assignedDeviceValue, deviceOptions, selectDevice } from "./menuForm";
import type { VirtualInput } from "@/game/VirtualController";
import { Match } from "@/game/combat/Match";
import { FixedTick } from "@/game/combat/fixedTick";
import { BUTTON } from "@/game/combat/input/buttons";
import { SeededRng } from "@/game/combat/rng";
import type { Locomotion, NavigationGeometry } from "@/game/combat/locomotion";
import { CpuController } from "@/game/combat/cpu/controller";
import { PerceptionAdapter, type RuntimePerceptionPorts } from "@/game/combat/cpu/perception";
import { DEFAULT_CPU_DIFFICULTY, isCpuDifficulty } from "@/game/combat/cpu/policy";
import type { CapabilityCertificate, CpuDifficulty } from "@/game/combat/cpu/types";
import { toRouterLayout, WriterCoordinator, type EffectiveWriter } from "@/game/combat/cpu/writers";
import { EMPTY_PAD } from "@/game/combat/input/inputWords";
import type { CharacterStatus, CombatDebugScene, CombatOverlays } from "@/renderer/CombatDebugScene";
import type { AnimationClip } from "@/game/combat/animation";
import type { RingGeometry } from "@/game/combat/geometry";
import type { combatCatalog as CombatCatalog } from "@/data/combat/catalog";
import type { StrikePreview } from "./combat/strikePreview";
import TestOfStrengthMeter from "./combat/TestOfStrengthMeter.vue";
import {
  buildHostCapabilityCertificate, cpuOptInHooks, createRuntimePerceptionPorts,
  type createMatch, type MatchModels, type ModelSwap, type PreparedMatch,
} from "./combat/matchBootstrap";
import { MATCH_DEV_CPU_ENABLED, type HostCpuDiagnostic } from "./combat/matchDevSession";
import type { OpponentControl } from "./combat/matchDevInput";
import type { CombatModelResources } from "@/data/combat/hitRadii";
import { MAT_HEIGHT } from "@/game/combat/location";

defineEmits<{ back: [] }>();
const seed = ref("42");
type Mode = "single" | "two" | "four";
const mode = ref<Mode>("single");
const selected = ref<WrestlerIndex>(0);
const phase = ref<MatchInputPhase>("running");
const running = computed(() => phase.value === "running");
const devices = shallowRef(inputRouter.devices());
const deviceNotice = ref("");
const activeSlots = computed(() => PLAYER_SLOTS.slice(0, mode.value === "two" ? 2 : 4));
const error = ref("");
const tick = ref(0);
const nextStart = ref(1);
const turnOrder = ref("—");
const alpha = ref("0.00");
const preview = ref("");
const movement = ref(false);
const loading = ref(false);
const sceneCanvas = ref<HTMLCanvasElement>();
let motion: Locomotion | undefined;
let strikeSetup: { create: typeof createMatch; prepared: PreparedMatch } | undefined;
const strikePreview = shallowRef<StrikePreview | null>(null);
const handoff = ref<number|null>(null);
const simulationFailed = ref(false);
const loadingMove = ref(false);
const runningGrappleGap = ref("");
const sandboxCount = ref(false);
const effects = shallowRef({strikes:0,counters:0,blocks:0,cuts:0});
const cpuGateEnabled = computed(() => MATCH_DEV_CPU_ENABLED);
const p2Control = ref<OpponentControl>("controller2");
const p2Difficulty = ref<CpuDifficulty>(DEFAULT_CPU_DIFFICULTY);
const p2CpuDiag = shallowRef<HostCpuDiagnostic | null>(null);
let cpuCoordinator: WriterCoordinator | undefined;
let cpuController: CpuController | undefined;
let cpuPerception: PerceptionAdapter | undefined;
let cpuPorts: RuntimePerceptionPorts | undefined;
let cpuCertificate: CapabilityCertificate | undefined;
let cpuGeometry: NavigationGeometry | undefined;
let debugScene: CombatDebugScene | undefined;
let rendererSetup: [typeof CombatDebugScene, RingGeometry, readonly number[]] | undefined;
const rendererError = ref("");
// §33 D4 / CHAR-D3: four Austin stand-ins by default; every roster GLB stays selectable.
const DEFAULT_MODEL = "assets/characters/models/steve_austin.glb";
/** Requested model per slot (the selectors). */
const models = ref(Array<string>(4).fill(DEFAULT_MODEL));
/** Effective model per slot: its rig, overlay and collision radii agree (CHAR-D4). */
const committedModels = ref(Array<string>(4).fill(DEFAULT_MODEL));
const swapPending = ref(Array<boolean>(4).fill(false));
const swapping = computed(() => swapPending.value.some(Boolean));
const swapGenerations = Array<number>(4).fill(0);
let swapLog: ModelSwap[] = [];
let runModels: MatchModels | undefined;
const activeModels = computed(() => models.value.slice(0, activeSlots.value.length));
const modelName = (path: string) =>
  path.slice(path.lastIndexOf("/") + 1, -4).replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());
const rosterModels = knownAssetPaths().filter(path => /^assets\/characters\/models\/[^/]+\.glb$/.test(path)).map(path => ({
  path, name: modelName(path),
}));
const overlays = reactive<CombatOverlays>({ skeleton: false, hitBounds: false, focus: true });
const modelStatus = ref<CharacterStatus[]>(models.value.map(() => "loading"));
const rendererStatus: Record<CharacterStatus, string> = {
  loading: "Loading model · showing skeleton",
  ready: "Skinned model",
  "missing-channels": "Clip has no rig channels · showing skeleton",
  error: "Model unavailable · showing skeleton",
};
const badges: (HTMLElement | undefined)[] = [];
/** Tool-session GLB bytes and normalized radii shared by the numeric reader and every scene (CHAR-D2). */
let modelResources: Promise<CombatModelResources> | undefined;
let resources: CombatModelResources | undefined;
let disposed = false;
const catalog = shallowRef<typeof CombatCatalog | null>(null);
const catalogLoading = ref(false);
const inspectRoster = ref(0);
const inspectSlot = ref(1);
const previewLoading = ref(false);
const previewClip = shallowRef<AnimationClip | null>(null);
const previewFrame = ref(0);
let loadClip: ((file:number) => Promise<AnimationClip>) | undefined;
let previewRequest = 0;
const inspectedWrestler = computed(() => catalog.value?.wrestlers[inspectRoster.value]);
const inspectedEntry = computed(() => inspectedWrestler.value?.moveset.slots.get(inspectSlot.value));
const inspectedMaster = computed(() => inspectedEntry.value ? catalog.value?.masters.get(inspectedEntry.value.master) : undefined);
const inspectedRecord = computed(() => inspectedEntry.value ? catalog.value?.records.get(inspectedEntry.value.record) : undefined);
const inspectedClips = computed(() => {
  const master = inspectedMaster.value;
  if (!master || !catalog.value || master.noAnimation) return [];
  return [{role:'actor',file:master.actorFile},{role:'receiver',file:master.receiverFile}].map(entry => {
    try { return {...entry,definition:catalog.value!.clip(entry.file),error:''}; }
    catch (reason) { return {...entry,definition:null,error:reason instanceof Error ? reason.message : String(reason)}; }
  });
});
const previewPelvis = computed(() => {
  const clip=previewClip.value;
  if (!clip) return '—';
  const joint=clip.frames[Math.min(previewFrame.value,clip.playedHalfFrames)][0];
  return `(${joint.x.toFixed(2)}, ${joint.y.toFixed(2)}, ${joint.z.toFixed(2)})`;
});
let inputSession: MatchInputSession;
let participantCount = 0;
let focused = true;
let match: Match;
let clock: FixedTick;
let frame = 0;
let lastTime: number | null = null;
let stopDevices: (() => void) | undefined;

const hex = (word: number) => word.toString(16).padStart(4, "0").toUpperCase();
const limbNames = ["head", "body", "arms", "legs"] as const;
function snapshot() {
  const probe = strikePreview.value;
  return match.wrestlers.map(w => {
    const cond = probe?.condition.snapshot(w);
    const sp = probe?.spirit.snapshot(w);
    const timers = probe?.timers.snapshot(w);
    const pin = probe?.mat.pinSnapshot(w);
    const submission = probe?.mat.submissionSnapshot(w);
    const flags = cond ? [
      cond.heldLimb !== null ? `hold ${limbNames[cond.heldLimb]}` : null,
      cond.bleeding ? 'bleeding' : null,
      cond.ko ? 'KO' : null,
    ].filter(Boolean).join(' · ') : '';
    return {
      index: w.index as WrestlerIndex, state: w.state, step: w.step,
      name: w.profile?.name ?? '',
      position: w.body ? `x ${w.body.position.x.toFixed(1)} · z ${w.body.position.z.toFixed(1)} · yaw ${w.body.yaw.toFixed(1)}° · y ${((w.body.position.y - MAT_HEIGHT) / 100).toFixed(2)} m` : null,
      focus: w.body?.focus ? `P${w.body.focus.index + 1}` : '—',
      animation: w.body?.animation ? `${w.body.animation.clip.file} / ${w.frame}` : '—',
      location: w.body ? `location ${w.body.loc.bits}` : '',
      condition: cond && sp
        ? `HP ${cond.health}/${cond.maxHealth} · Spirit ${sp.spirit} (${sp.mode}${sp.timer ? ` ${sp.timer}` : ''}) · last ${cond.lastDamage}`
        : null,
      joints: cond
        ? `joints [${cond.joints.map(j => j.toFixed(1)).join(', ')}]${flags ? ` · ${flags}` : ''}`
        : '',
      recoveryTimer: timers && w.state === 49 ? `Get-up timer ${timers.getUp}`
        : timers && (w.state === 50 || w.state === 51) ? `Stun timer ${timers.stun}` : '',
      matTimer: w.state === 69 && pin ? `Pin ${pin.phase} · timer ${pin.remaining}`
        : w.state === 73 && submission ? `Submission timer ${submission.remaining}` : '',
      testOfStrength: probe?.testOfStrength.snapshot(w) ?? null,
      canCover: probe?.canStartSandboxPin(w) ?? false,
      canReleaseCover: w.state === 68 && pin?.phase === "hold",
      down: hex(w.pad.down), pressed: hex(w.pad.pressed), recent: hex(w.pad.recent),
      stick: `${w.pad.stick.x}, ${w.pad.stick.y}${w.pad.stick.tilted ? ' · tilted' : ''}`,
      a: w.pad.tapHold(BUTTON.A), b: w.pad.tapHold(BUTTON.B), cUp: w.pad.tapHold(BUTTON.C_UP),
      history: w.input.history.map(sample => hex(sample.down)),
    };
  });
}
const rows = shallowRef<ReturnType<typeof snapshot>>([]);

defineExpose(import.meta.env.DEV ? {
  getCombatRenderer: () => debugScene?.developmentReadback(),
  /** Requested/effective paths, pending swaps and the replayable swap log for this run. */
  getModelState: () => ({
    requested: [...models.value], committed: [...committedModels.value], pending: [...swapPending.value],
    swaps: [...swapLog], runSwaps: [...runModels?.swaps ?? []],
    radii: match.wrestlers.map(w => runModels?.radii(w.index) ?? null),
    counts: resources ? { ...resources.counts } : null,
  }),
  getCpuDiagnostic: () => p2CpuDiag.value,
  setP2Control: (value: string) => applyP2Control(value),
  setP2Difficulty: (value: string) => applyP2Difficulty(value),
} : {});

function setBadge(index: number, element: Element | ComponentPublicInstance | null) {
  badges[index] = element instanceof HTMLElement ? element : undefined;
}

function loadModelResources(): Promise<CombatModelResources> {
  return modelResources ??= import("@/data/combat/hitRadii").then(({ CombatModelResources }) => {
    resources = new CombatModelResources();
    if (disposed) resources.dispose();
    return resources;
  }).catch(error => { modelResources = undefined; throw error; });
}

/**
 * CHAR-D4: a model request pauses at the current completed tick and gates
 * Step/Resume while the numeric radii resolve and the rig import stages. The
 * vector, rig and overlay then commit together at that tick and playback stays
 * paused for an explicit Resume. Stale completions are ignored per slot.
 */
function changeModel(index: number) {
  const scene = debugScene;
  const shared = resources;
  if (!scene || !shared) return;
  const path = models.value[index];
  const generation = ++swapGenerations[index];
  if (phase.value === "running") setPhase("stepping");
  else { clock.reset(); lastTime = null; }
  swapPending.value[index] = true;
  void commitModel(scene, shared, index, path, generation);
}

async function commitModel(scene: CombatDebugScene, shared: CombatModelResources, index: number, path: string, generation: number) {
  const current = () => !disposed && debugScene === scene && swapGenerations[index] === generation;
  try {
    const [radii] = await Promise.all([shared.radii(path), scene.stageModel(path)]);
    if (!current()) return;
    const tick = match.tick;
    scene.commitStagedModel(index, path, radii, badges[index]);
    runModels?.commit(index, path, tick);
    committedModels.value[index] = path;
    swapLog.push(Object.freeze({ slot: index, path, tick }));
  } catch (reason) {
    // The previous effective vector stays in the simulation and the overlay.
    if (current()) scene.failModel(index, path, reason);
  } finally {
    if (current()) swapPending.value[index] = false;
  }
}

/** Shows a slot's committed model and vector without a swap transaction. */
function showCommitted(scene: CombatDebugScene, shared: CombatModelResources, index: number) {
  const path = committedModels.value[index];
  const ready = shared.peek(path);
  if (ready) scene.setHitRadii(index, ready);
  else {
    void shared.radii(path).then(radii => {
      if (!disposed && debugScene === scene && committedModels.value[index] === path) scene.setHitRadii(index, radii);
    }).catch(() => {
      if (!disposed && debugScene === scene) rendererError.value = "Hit bounds unavailable";
    });
  }
  modelStatus.value[index] = "loading";
  void scene.setModel(index, path, badges[index]);
}

function mountRenderer(Scene: typeof CombatDebugScene, geometry: RingGeometry, parents: readonly number[]) {
  const shared = resources;
  if (disposed || !sceneCanvas.value || debugScene || !shared) return;
  rendererSetup = [Scene, geometry, parents];
  rendererError.value = "";
  try {
    const scene = new Scene(sceneCanvas.value, geometry, parents, () => match, (index, status) => {
      if (debugScene === scene) modelStatus.value[index] = status;
    }, path => shared.bytes(path));
    debugScene = scene;
    scene.overlays = overlays;
    // A new or resized scene starts from the committed slots.
    activeModels.value.forEach((_, index) => {
      models.value[index] = committedModels.value[index];
      showCommitted(scene, shared, index);
    });
  } catch (reason) {
    rendererError.value = `Ring renderer unavailable · ${reason instanceof Error ? reason.message : String(reason)}`;
  }
}

const controls: { input: VirtualInput; label: string }[] = [
  { input: "up", label: "↑" }, { input: "down", label: "↓" },
  { input: "left", label: "←" }, { input: "right", label: "→" },
  { input: "a", label: "A" }, { input: "b", label: "B" },
  { input: "l", label: "L" }, { input: "r", label: "R" },
  { input: "cUp", label: "C-Up" }, { input: "cDown", label: "C-Down" },
  { input: "cLeft", label: "C-Left" }, { input: "cRight", label: "C-Right" },
  { input: "stickUp", label: "Stick ↑" }, { input: "stickDown", label: "Stick ↓" },
  { input: "stickLeft", label: "Stick ←" }, { input: "stickRight", label: "Stick →" },
  { input: "z", label: "Z" }, { input: "start", label: "Start" },
];

function refresh() {
  const strike=strikePreview.value;
  handoff.value=strike?.handoff ?? null;
  loadingMove.value=strike?.loadingMove ?? false;
  const gap = strike?.runningGrappleGap;
  runningGrappleGap.value = gap ? `${gap.reason} · file ${gap.clip} · ${gap.error}` : "";
  effects.value={strikes:strike?.strikeEffects ?? 0,counters:strike?.pairedEffects ?? 0,blocks:strike?.blockEffects ?? 0,cuts:strike?.freshCuts ?? 0};
  tick.value = match.tick;
  nextStart.value = match.start + 1;
  turnOrder.value = match.lastTurnOrder.map(index => index + 1).join(" → ") || "—";
  alpha.value = clock.alpha.toFixed(2);
  rows.value = snapshot();
  refreshP2CpuDiag();
}

function effectiveTwoLayout(): readonly [EffectiveWriter, EffectiveWriter] {
  const second: EffectiveWriter = p2Control.value === "cpu" && cpuGateEnabled.value
    ? Object.freeze({ kind: "cpu", difficulty: p2Difficulty.value })
    : p2Control.value === "idle"
      ? Object.freeze({ kind: "idle" })
      : Object.freeze({ kind: "human", slot: 1 });
  return [Object.freeze({ kind: "human", slot: 0 }), second];
}

function refreshP2CpuDiag() {
  if (mode.value !== "two" || !strikePreview.value || !cpuCoordinator) {
    p2CpuDiag.value = null;
    return;
  }
  if (p2Control.value === "cpu" && cpuController) {
    p2CpuDiag.value = cpuController.diagnostic();
  } else {
    p2CpuDiag.value = Object.freeze({
      writer: p2Control.value === "idle" ? "idle" : "human",
      preset: null, gesture: null, decisionTick: null, withheld: null, lastPad: EMPTY_PAD,
    });
  }
}

function retireCpu(resetSelection = true) {
  cpuCoordinator = undefined;
  cpuController = undefined;
  cpuPerception = undefined;
  cpuPorts = undefined;
  cpuCertificate = undefined;
  cpuGeometry = undefined;
  if (resetSelection) {
    p2Control.value = "controller2";
    p2Difficulty.value = DEFAULT_CPU_DIFFICULTY;
  }
  p2CpuDiag.value = null;
}

function rebuildCpuCertificate() {
  const probe = strikePreview.value;
  if (!probe || !strikeSetup || !catalog.value || match.wrestlers.length !== 2) {
    cpuCertificate = undefined;
    return;
  }
  const [p1, p2] = match.wrestlers;
  cpuCertificate = buildHostCapabilityCertificate(
    { profile: p2.profile!, moveset: p2.moveset! },
    [{ profile: p1.profile!, moveset: p1.moveset! }],
    {
      clips: strikeSetup.prepared.clips,
      directed: false,
      pinSupported: sandboxCount.value,
      pinHoldReleaseSupported: false,
      submissionCrawlSupported: true,
      runningGrappleSupported: true,
    },
  );
}

function applyP2Control(value: string): boolean {
  if (mode.value !== "two" || !strikePreview.value || !cpuCoordinator || swapping.value) return false;
  if (value !== "controller2" && value !== "idle" && value !== "cpu") return false;
  if (value === "cpu" && !cpuGateEnabled.value) return false;
  const previous = p2Control.value;
  p2Control.value = value;
  try {
    cpuCoordinator.setWriters(effectiveTwoLayout());
  } catch {
    p2Control.value = previous;
    return false;
  }
  refreshP2CpuDiag();
  return true;
}

function applyP2Difficulty(value: string): boolean {
  if (mode.value !== "two" || !strikePreview.value || !cpuCoordinator || swapping.value) return false;
  if (!isCpuDifficulty(value)) return false;
  const previous = p2Difficulty.value;
  p2Difficulty.value = value;
  if (p2Control.value === "cpu") {
    try {
      cpuCoordinator.setWriters(effectiveTwoLayout());
    } catch {
      p2Difficulty.value = previous;
      return false;
    }
    cpuController?.setDifficulty(value);
  }
  refreshP2CpuDiag();
  return true;
}

function changeP2Control(event: Event) {
  const select = event.target as HTMLSelectElement;
  if (!applyP2Control(select.value)) select.value = p2Control.value;
}

function changeP2Difficulty(event: Event) {
  const select = event.target as HTMLSelectElement;
  if (!applyP2Difficulty(select.value)) select.value = p2Difficulty.value;
}

function layout(): WriterLayout {
  if (mode.value === "two" && movement.value && strikeSetup) {
    const mapped = toRouterLayout(effectiveTwoLayout());
    return [mapped[0] as WrestlerWriter, mapped[1] as WrestlerWriter];
  }
  const writer = (slot: PlayerSlot) => mode.value === "single" && slot !== selected.value
    ? { kind: "idle" as const }
    : { kind: "human" as const, slot: mode.value === "single" ? 0 as const : slot };
  return mode.value === "two"
    ? [writer(0), writer(1)]
    : [writer(0), writer(1), writer(2), writer(3)];
}

function assign(slot: PlayerSlot, event: Event) {
  deviceNotice.value = selectDevice(devices.value, slot, event.target as HTMLSelectElement);
}

async function changeMode(event: Event) {
  const select = event.target as HTMLSelectElement;
  const previous = mode.value;
  const previousSelected = selected.value;
  const next = select.value as Mode;
  if (next === previous) return;
  mode.value = next;
  select.blur();
  deviceNotice.value = "";
  if (next !== "two") retireCpu(true);
  if (layout().length === participantCount) {
    inputSession.setWriters(layout());
    return;
  }
  if (next === "two" && selected.value > 1) selected.value = 1;
  if (!reset()) {
    mode.value = previous;
    selected.value = previousSelected;
    select.value = previous;
    return;
  }
  debugScene?.dispose();
  debugScene = undefined;
  badges.length = participantCount;
  await nextTick();
  if (movement.value && rendererSetup) mountRenderer(...rendererSetup);
}

/** Reset during a swap invalidates it; the run keeps the last committed models. */
function cancelSwaps() {
  swapPending.value.forEach((pending, index) => {
    if (!pending) return;
    swapGenerations[index]++;
    swapPending.value[index] = false;
    models.value[index] = committedModels.value[index];
  });
}

function reset(): boolean {
  try {
    const value = seed.value.trim();
    if (!value) throw new Error("Enter an unsigned 64-bit seed.");
    const matchSeed = BigInt(value);
    const probe = new SeededRng(matchSeed); // Validate before changing the current input route.
    const activeMotion = movement.value ? motion : undefined;
    const positions = [{ x:-110,z:110 },{ x:110,z:110 },{ x:-110,z:-110 },{ x:110,z:-110 }];
    const useTwoCpu = mode.value === "two" && movement.value && Boolean(strikeSetup);
    if (!useTwoCpu) retireCpu(true);
    else if (p2Control.value === "cpu" && !cpuGateEnabled.value) p2Control.value = "controller2";
    const writers = layout();
    if (participantCount !== writers.length) {
      inputSession?.dispose();
      inputSession = inputRouter.beginMatch(writers, pauseInput);
      participantCount = writers.length;
    } else {
      inputSession.setWriters(writers);
    }
    inputSession.setPhase(phase.value);
    inputSession.reset();
    let coordinator: WriterCoordinator | undefined;
    if (useTwoCpu) {
      cpuController = new CpuController({
        wrestlerIndex: 1,
        matchSeed,
        difficulty: p2Difficulty.value,
      });
      coordinator = new WriterCoordinator(effectiveTwoLayout(), {
        router: inputSession,
        validHumanSlots: [0, 1],
        cpuSupported: index => cpuGateEnabled.value && index === 1,
        onInvalidate: (index, newlyAcquiredCpu, next) => {
          if (index !== 1 || !cpuController) return;
          if (next.kind === "cpu") {
            cpuController.setDifficulty(next.difficulty);
            cpuController.invalidate(newlyAcquiredCpu);
          } else {
            cpuController.invalidate(false);
          }
        },
        onCpuTurn: (wrestler, activeMatch, difficulty) => {
          if (!cpuController || !cpuPerception || !cpuPorts || !cpuCertificate || !cpuGeometry) return EMPTY_PAD;
          cpuController.setDifficulty(difficulty);
          const facts = cpuPerception.snapshotFacts(wrestler, activeMatch, cpuPorts);
          return cpuController.step(facts, cpuCertificate, cpuGeometry);
        },
      });
      cpuCoordinator = coordinator;
    }
    const rows = writers.map((_, index) => {
      const data = catalog.value?.wrestlers[index];
      return {
        profile: data?.profile, moveset: data?.moveset, modelPath: committedModels.value[index],
        source: coordinator ? coordinator.sourceFor(index) : inputSession.sourceFor(index as WrestlerIndex),
        control: coordinator ? coordinator.controlFor(index) : undefined,
        setup: { position: { ...positions[index], y: MAT_HEIGHT }, yaw: 0,
          speed: (data?.profile.parameters[0] ?? 2) as 1 | 2 | 3, movementStyle: 0 },
      };
    });
    if (movement.value && strikeSetup) {
      const run = strikeSetup.create(strikeSetup.prepared, rows.map(row => ({
        ...row, profile: row.profile!, moveset: row.moveset!,
      })), matchSeed, useTwoCpu ? cpuOptInHooks(w => (w.index === 1 ? cpuCertificate : null)) : undefined);
      strikePreview.value?.reset();
      strikePreview.value = run.runtime;
      runModels = run.models;
      match = run.match;
      if (useTwoCpu) {
        cpuPerception = new PerceptionAdapter();
        cpuPorts = createRuntimePerceptionPorts(run.runtime, null);
        cpuGeometry = run.runtime.motion.navigationGeometry();
        rebuildCpuCertificate();
      }
    } else {
      const next = new Match({ seed: matchSeed, states: activeMotion?.states, animation: activeMotion });
      for (const { setup, ...row } of rows) {
        next.addWrestler({ ...row, state: activeMotion ? 1 : 0, body: activeMotion ? setup : undefined });
      }
      activeMotion?.initializeFocus(next);
      strikePreview.value?.reset();
      strikePreview.value = null;
      runModels = undefined;
      match = next;
    }
    cancelSwaps();
    swapLog = [];
    simulationFailed.value=false;sandboxCount.value=false;
    clock = new FixedTick(updateSimulation);
    preview.value = Array.from({ length: 6 }, () => probe.draw()).join(", ");
    lastTime = null;
    error.value = "";
    refresh();
    return true;
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : String(reason);
    return false;
  }
}

async function loadMovement() {
  loading.value = true;
  const previousMotion=motion,previousSetup=strikeSetup,previousMovement=movement.value;
  try {
    const [{ loadLocomotionClips, jointParents }, { movementData, ringGeometry }, { Locomotion }, { CombatDebugScene }] = await Promise.all([
      import("@/data/combat/animations"), import("@/data/combat/movement"), import("@/game/combat/locomotion"), import("@/renderer/CombatDebugScene"),
      loadModelResources(),
    ]);
    const clips = await loadLocomotionClips();
    if (disposed) return;
    motion = new Locomotion({ data:movementData, geometry:ringGeometry, clips });
    strikeSetup=undefined;
    movement.value = true;
    if (!reset()) { motion=previousMotion;strikeSetup=previousSetup;movement.value=previousMovement;return; }
    await nextTick();
    mountRenderer(CombatDebugScene, ringGeometry, jointParents);
  } catch (reason) {
    debugScene?.dispose(); debugScene = undefined;
    movement.value = false;
    reset();
    error.value = reason instanceof Error ? reason.message : String(reason);
  } finally { loading.value = false; }
}

function showInputOnly() {
  movement.value = false;
  if (!reset()) { movement.value=true;return; }
  strikeSetup=undefined;
  debugScene?.dispose(); debugScene = undefined;
}

async function loadStrikes() {
  loading.value=true;
  const previousSetup=strikeSetup,previousMovement=movement.value;
  try {
    const [{combatCatalog},bootstrap,{jointParents,clipLoader},{ringGeometry},{CombatDebugScene},shared]=await Promise.all([
      import("@/data/combat/catalog"),import("./combat/matchBootstrap"),
      import("@/data/combat/animations"),import("@/data/combat/movement"),import("@/renderer/CombatDebugScene"),
      loadModelResources(),
    ]);
    // Every slot's committed vector resolves before any combat run starts.
    const prepared = await bootstrap.prepareMatch(
      combatCatalog.wrestlers.slice(0,4).map((row,index)=>({ ...row, modelPath: committedModels.value[index] })),
      (movesets, paths) => bootstrap.loadSandboxCombat(movesets, paths, shared));
    if(disposed)return;
    catalog.value=combatCatalog;
    loadClip=clipLoader();
    strikeSetup={ create: bootstrap.createMatch, prepared };movement.value=true;
    if(!reset()){strikeSetup=previousSetup;movement.value=previousMovement;return;}
    await nextTick();
    mountRenderer(CombatDebugScene, ringGeometry, jointParents);
  } catch(reason) {error.value=reason instanceof Error?reason.message:String(reason);}
  finally {loading.value=false;}
}

async function loadCatalog() {
  catalogLoading.value=true;
  try {
    const [{combatCatalog},{clipLoader}]=await Promise.all([import("@/data/combat/catalog"),import("@/data/combat/animations")]);
    if (disposed) return;
    catalog.value=combatCatalog; loadClip=clipLoader(); reset();
  } catch (reason) { error.value=reason instanceof Error ? reason.message : String(reason); }
  finally { catalogLoading.value=false; }
}

async function loadPreview(file:number) {
  if (!loadClip) return;
  const request=++previewRequest;
  previewLoading.value=true;
  try {
    const clip=await loadClip(file);
    if (!disposed && request===previewRequest) { previewClip.value=clip; previewFrame.value=0; }
  } catch (reason) { if (!disposed && request===previewRequest) error.value=reason instanceof Error ? reason.message : String(reason); }
  finally { if (request===previewRequest) previewLoading.value=false; }
}
watch([inspectRoster,inspectSlot],()=>{ previewRequest++; previewLoading.value=false; previewClip.value=null; });

function setPhase(next: MatchInputPhase) {
  phase.value = next;
  inputSession.setPhase(next);
  if (next === "paused") cpuCoordinator?.invalidate();
  clock.reset();
  lastTime = null;
}

function toggleRunning() { if (!swapping.value) setPhase(running.value ? "stepping" : "running"); }

function pauseInput({ input }: RoutedMenuInput): boolean {
  if (input !== "start" || strikePreview.value?.loadingMove || handoff.value !== null || simulationFailed.value || swapping.value) return false;
  if (phase.value === "running") setPhase("paused");
  else if (phase.value === "paused") setPhase("running");
  else return false;
  return true;
}

function updateSimulation() {
  if (phase.value === "paused" || swapping.value || !focused || document.hidden ||
    strikePreview.value?.loadingMove || (strikePreview.value && strikePreview.value.handoff !== null) || simulationFailed.value) return;
  try {
    if (cpuCoordinator) {
      cpuCoordinator.setUpdating(true);
      try {
        cpuCoordinator.prepareUpdate(match, (wrestler, activeMatch) => {
          strikePreview.value?.cancelPendingDecision(wrestler, activeMatch);
        });
        match.update();
      } finally {
        cpuCoordinator.setUpdating(false);
      }
    } else {
      const invalidated = inputSession.prepareUpdate();
      for (const index of invalidated) match.wrestlers[index].resetInput();
      for (const index of invalidated) strikePreview.value?.cancelPendingDecision(match.wrestlers[index], match);
      match.update();
    }
    if (strikePreview.value?.loadingMove) clock.reset();
    if (strikePreview.value && strikePreview.value.handoff !== null) setPhase("stepping");
  } catch (reason) {
    setPhase("stepping");
    simulationFailed.value = true;
    error.value = reason instanceof Error ? reason.message : String(reason);
  }
}

function step() { if (phase.value === "stepping" && !swapping.value) { updateSimulation(); refresh(); } }
function setSandboxCount() {
  if (strikePreview.value) strikePreview.value.sandboxRefereeCount = sandboxCount.value ? 0 : null;
  rebuildCpuCertificate();
}
function sandboxPin() {
  strikePreview.value?.startSandboxPin(match.wrestlers[selected.value], match);
  refresh();
}
function sandboxRelease() {
  strikePreview.value?.mat.requestPinRelease(match.wrestlers[selected.value]);
  refresh();
}
function press(event: PointerEvent, input: VirtualInput) {
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  inputSession.setDebugInput(selected.value, input, true, event.pointerId);
}
function release(event: PointerEvent) {
  inputSession.releaseDebugPointer(event.pointerId);
}
function visibility() {
  clock.reset();
  lastTime = null;
}
function blur() { focused = false; visibility(); }
function focus() { focused = true; visibility(); }

reset();
watch(selected, () => {
  if (mode.value === "single") inputSession.setWriters(layout());
}, { flush: "sync" });
onMounted(() => {
  stopDevices = inputRouter.subscribeDevices(snapshot => { devices.value = snapshot; });
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("blur", blur);
  window.addEventListener("focus", focus);
  const render = (time: number) => {
    if (lastTime !== null && running.value && !swapping.value && !strikePreview.value?.loadingMove && !document.hidden && focused) clock.advance(time - lastTime);
    else clock.reset();
    lastTime = time;
    refresh();
    debugScene?.render(running.value ? clock.alpha : 1);
    frame = requestAnimationFrame(render);
  };
  frame = requestAnimationFrame(render);
});
onBeforeUnmount(() => {
  disposed = true;
  debugScene?.dispose();
  resources?.dispose();
  cancelAnimationFrame(frame);
  stopDevices?.();
  inputSession.dispose();
  document.removeEventListener("visibilitychange", visibility);
  window.removeEventListener("blur", blur);
  window.removeEventListener("focus", focus);
});
</script>

<style scoped>
.player-device select { max-width: min(75vw, 26rem); }
.sandbox { height: 100%; overflow: auto; box-sizing: border-box; padding: clamp(1rem, 3vw, 2.5rem); background: #11151c; color: #e9edf5; font-family: system-ui, sans-serif; }
header, .toolbar, .trace, .player-heading { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
h1 { margin: 0; font-size: clamp(1.5rem, 4vw, 2.3rem); } h2 { font-size: 1rem; margin: 0; }
.eyebrow { color: #d0aa72; text-transform: uppercase; letter-spacing: .13em; font-size: .7rem; }
.intro, .pad-panel p, .history-label { color: #a5b1c3; line-height: 1.6; }
.ring-view { margin: 1rem 0; border: 1px solid #303b49; border-radius: .5rem; overflow: hidden; }
.ring-canvas { position: relative; }
.ring-view canvas { display: block; width: 100%; height: clamp(20rem, 48vh, 34rem); touch-action: none; }
.ring-badge { position: absolute; padding: .12rem .42rem; border: 1px solid var(--player-color); border-radius: .3rem; background: #101720; color: var(--player-color); transform: translate(-50%, -50%); font-size: .85rem; font-weight: 700; pointer-events: none; }
.overlay-controls, .model-controls { display: flex; flex-wrap: wrap; gap: .6rem 1rem; margin: .8rem 1rem; }
.overlay-controls input { width: auto; margin: 0 .2rem 0 0; }
.model-controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); }
.model-control select { display: block; width: 100%; margin: .2rem 0; }
.model-status { color: #a5b1c3; font-size: .8rem; }
.model-control button { margin-left: .4rem; font-size: .8rem; }
.ring-view p { margin: .7rem 1rem; color: #a5b1c3; font-size: .85rem; line-height: 1.5; }
.motion { color: #a5b1c3; font: .75rem/1.6 ui-monospace, monospace; }
.data-panel { margin: 1.5rem 0; padding: 1rem; border: 1px solid #405168; border-radius: .5rem; font-size: .85rem; line-height: 1.6; }
.data-controls { display: flex; gap: 1rem; flex-wrap: wrap; }
.data-controls input { width: 5rem; }
select { font: inherit; color: inherit; background: #202936; padding: .5rem; border: 1px solid #405168; border-radius: .4rem; }
.clip-list > div { margin: .5rem 0; overflow-wrap: anywhere; }
.clip-preview input { display: block; width: min(100%,40rem); margin: .7rem 0; }
.data-gaps { color: #a5b1c3; }
button, input { font: inherit; color: inherit; background: #202936; border: 1px solid #405168; border-radius: .4rem; padding: .55rem .85rem; }
button { cursor: pointer; } button:hover { border-color: #d0aa72; } button:disabled { opacity: .45; cursor: default; } button:focus-visible, input:focus-visible { outline: 2px solid #d0aa72; outline-offset: 3px; }
input { width: 11rem; margin-left: .4rem; } .toolbar { justify-content: flex-start; margin: 1.5rem 0; } .tick { margin-left: auto; }
.trace { justify-content: flex-start; gap: 2rem; font-size: .85rem; border-block: 1px solid #303b49; padding: 1rem 0; }
.trace strong { margin-left: .4rem; font-variant-numeric: tabular-nums; }
.players { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); gap: 1rem; margin: 1.5rem 0; }
article { background: #19212c; border: 1px solid #303b49; border-radius: .65rem; padding: 1rem; min-width: 0; } article.selected { border-color: #d0aa72; }
.player-heading button { font-size: .75rem; } .state { color: #d0aa72; } dl { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; font-size: .85rem; } dd { margin: 0; font-family: monospace; text-align: right; }
.decisions { display: flex; justify-content: space-between; gap: .4rem; font-size: .7rem; color: #b3c2d5; } .history-label { margin-bottom: .4rem; font-size: .65rem; }
.history { display: flex; flex-wrap: wrap; gap: .35rem; } .history code { font-size: .65rem; background: #101720; padding: .2rem; border-radius: .2rem; }
.pad-panel { border-top: 1px solid #303b49; padding-top: 1rem; } .pad-panel p { font-size: .8rem; } .virtual-buttons { display: flex; flex-wrap: wrap; gap: .5rem; } .virtual-buttons button { touch-action: none; user-select: none; min-width: 3rem; } .virtual-buttons button:active { background: #665036; }
.error { color: #ffb7ae; } .rng { margin-top: 1.5rem; } .rng code { color: #e9edf5; }
</style>
