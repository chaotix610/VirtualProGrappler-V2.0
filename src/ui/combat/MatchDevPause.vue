<template>
  <h1 id="match-dialog-title">{{ titles[view.deck] }}</h1>

  <div v-if="view.deck === 'main'" class="choices">
    <button data-initial @click="session.resume()">Resume match</button>
    <button data-toggle-trigger="sfx" :aria-pressed="view.presentation.sfx"
      @click="openToggle('sfx', 'Sound Effects', view.presentation.sfx, enabled => session.setSwitch('sfx', enabled))">
      Sound Effects <span>{{ view.presentation.sfx ? 'On' : 'Off' }}</span>
    </button>
    <button data-toggle-trigger="bgm" :aria-pressed="view.presentation.bgm"
      @click="openToggle('bgm', 'Background Music', view.presentation.bgm, enabled => session.setSwitch('bgm', enabled))">
      Background Music <span>{{ view.presentation.bgm ? 'On' : 'Off' }}</span>
    </button>
    <button data-toggle-trigger="hud" :aria-pressed="view.presentation.hud"
      @click="openToggle('hud', 'HUD', view.presentation.hud, enabled => session.setSwitch('hud', enabled))">
      HUD <span>{{ view.presentation.hud ? 'On' : 'Off' }}</span>
    </button>
    <button data-open-deck="opponent" @click="session.setDeck('opponent')">Opponent Control <span>{{ opponentSummary }}</span></button>
    <button data-open-deck="outputs" @click="session.setDeck('outputs')">Dev Outputs <span>{{ view.presentation.outputs.length ? `${view.presentation.outputs.length} on` : 'Off' }}</span></button>
    <button data-open-deck="camera" @click="session.setDeck('camera')">Camera &amp; Overlays</button>
    <button @click="session.reset()">Reset match</button>
    <button @click="session.requestExit()">Exit</button>
  </div>

  <div v-else-if="view.deck === 'opponent'" class="choices">
    <button data-initial :aria-pressed="view.opponent === 'idle'" @click="session.setOpponent('idle')">Idle</button>
    <button :aria-pressed="view.opponent === 'controller2'" @click="session.setOpponent('controller2')">Controller 2</button>
    <button :disabled="!view.cpuEnabled" :aria-disabled="!view.cpuEnabled ? 'true' : undefined"
      :aria-pressed="view.opponent === 'cpu'" @click="session.setOpponent('cpu')">CPU</button>
    <template v-if="view.opponent === 'controller2'">
      <p class="device-status" role="status">{{ slotStatus }}</p>
      <button data-open-deck="p2Device" @click="session.setDeck('p2Device')">P2 device <span>{{ currentDeviceLabel }}</span></button>
      <p v-if="deviceNotice" class="device-status" role="status">{{ deviceNotice }}</p>
    </template>
    <template v-else-if="view.opponent === 'cpu'">
      <button data-open-deck="cpuDifficulty" @click="session.setDeck('cpuDifficulty')">
        CPU difficulty <span>{{ difficultyLabels[view.difficulty] }}</span>
      </button>
      <p class="device-status" role="status">Session-only · Reset match restores Idle and Normal</p>
    </template>
    <button @click="session.setDeck('main')">Back</button>
  </div>

  <div v-else-if="view.deck === 'p2Device'" class="choices">
    <button v-for="option in p2DeviceChoices" :key="option.value" type="button"
      :disabled="option.disabled" :aria-disabled="option.disabled ? 'true' : undefined"
      :data-initial="option.value === initialDeviceValue ? '' : undefined"
      :aria-pressed="option.value === currentDeviceValue"
      @click="chooseDevice(option.value)">{{ option.label }}</button>
    <button @click="session.setDeck('opponent')">Back</button>
  </div>

  <div v-else-if="view.deck === 'cpuDifficulty'" class="choices">
    <button v-for="option in difficultyChoices" :key="option.value" type="button"
      :data-initial="option.value === view.difficulty ? '' : undefined"
      :aria-pressed="option.value === view.difficulty"
      @click="chooseDifficulty(option.value)">{{ option.label }}</button>
    <button @click="session.setDeck('opponent')">Back</button>
  </div>

  <div v-else-if="view.deck === 'outputs'" class="choices">
    <button v-for="(panel, index) in OUTPUT_PANELS" :key="panel" :data-initial="index === 0 ? '' : undefined"
      :data-toggle-trigger="`output:${panel}`"
      :aria-pressed="view.presentation.outputs.includes(panel)"
      @click="openToggle(`output:${panel}`, panel, view.presentation.outputs.includes(panel), enabled => session.setPanel(panel, enabled))">
      {{ panel }} <span>{{ view.presentation.outputs.includes(panel) ? 'On' : 'Off' }}</span>
    </button>
    <button @click="session.setDeck('main')">Back</button>
  </div>

  <div v-else-if="view.deck === 'camera'" class="choices">
    <button data-initial data-open-deck="cameraPreset" @click="session.setDeck('cameraPreset')">
      Camera preset <span>{{ cameraLabels[view.presentation.camera] }}</span>
    </button>
    <button data-toggle-trigger="orbit" :aria-pressed="view.presentation.orbit"
      @click="openToggle('orbit', 'Dev orbit', view.presentation.orbit, enabled => session.setSwitch('orbit', enabled))">
      Dev orbit <span>{{ view.presentation.orbit ? 'On' : 'Off' }}</span>
    </button>
    <button v-for="(label, key) in overlayLabels" :key="key"
      :data-toggle-trigger="`overlay:${key}`"
      :aria-pressed="view.presentation.overlays[key]"
      @click="openToggle(`overlay:${key}`, label, view.presentation.overlays[key], enabled => session.setOverlay(key, enabled))">
      {{ label }} <span>{{ view.presentation.overlays[key] ? 'On' : 'Off' }}</span>
    </button>
    <button @click="session.setDeck('main')">Back</button>
  </div>

  <div v-else class="choices">
    <button v-for="option in cameraChoices" :key="option.value" type="button"
      :data-initial="option.value === view.presentation.camera ? '' : undefined"
      :aria-pressed="option.value === view.presentation.camera"
      @click="chooseCamera(option.value)">{{ option.label }}</button>
    <button @click="session.setDeck('camera')">Back</button>
  </div>
</template>

<script lang="ts">
export interface PauseBooleanPromptRequest {
  readonly key: string;
  readonly title: string;
  readonly value: boolean;
  readonly trueLabel?: string;
  readonly falseLabel?: string;
  readonly apply: (enabled: boolean) => void;
}
</script>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { DeviceSnapshot } from "@/game/InputRouter";
import type { CpuDifficulty } from "@/game/combat/cpu/types";
import type { MatchCameraMode } from "@/renderer/matchArenaPresets";
import { assignedDeviceValue, deviceOptions, selectDeviceValue } from "../menuForm";
import { OUTPUT_PANELS } from "./matchDevSnapshots";
import { describeDevice } from "./matchDevInput";
import type { MatchDevSession, MatchDevView, PauseDeck } from "./matchDevSession";

const props = defineProps<{ view: MatchDevView; session: MatchDevSession; devices: DeviceSnapshot }>();
const emit = defineEmits<{ "open-toggle": [request: PauseBooleanPromptRequest] }>();

const titles: Record<PauseDeck, string> = {
  main: "Match paused",
  opponent: "Opponent Control",
  outputs: "Dev Outputs",
  camera: "Camera & Overlays",
  cameraPreset: "Camera preset",
  cpuDifficulty: "CPU difficulty",
  p2Device: "P2 device",
};
const overlayLabels = { skeleton: "Debug skeleton", hitBounds: "Hit bounds", focus: "Focus lines", floorWalls: "Floor walls" };
const difficultyLabels: Record<CpuDifficulty, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
const difficultyChoices: readonly { value: CpuDifficulty; label: string }[] = [
  { value: "easy", label: "Easy" },
  { value: "normal", label: "Normal" },
  { value: "hard", label: "Hard" },
];
const cameraLabels: Record<MatchCameraMode, string> = {
  default: "Match camera",
  stageWide: "Stage wide",
  highAngle: "High angle",
};
const cameraChoices: readonly { value: MatchCameraMode; label: string }[] = [
  { value: "default", label: "Match camera" },
  { value: "stageWide", label: "Stage wide" },
  { value: "highAngle", label: "High angle" },
];

const deviceNotice = ref("");
const slotStatus = computed(() => describeDevice(props.devices.slots[1]));
const currentDeviceValue = computed(() => assignedDeviceValue(props.devices, 1));
const p2DeviceChoices = computed(() => deviceOptions(props.devices, 1));
const currentDeviceLabel = computed(
  () => p2DeviceChoices.value.find(option => option.value === currentDeviceValue.value)?.label ?? slotStatus.value,
);
const initialDeviceValue = computed(
  () => p2DeviceChoices.value.find(option => option.value === currentDeviceValue.value && !option.disabled)?.value
    ?? p2DeviceChoices.value.find(option => !option.disabled)?.value,
);
const opponentSummary = computed(() => {
  if (props.view.opponent === "idle") return "Idle";
  if (props.view.opponent === "controller2") return "Controller 2";
  return `CPU · ${difficultyLabels[props.view.difficulty]}`;
});

function openToggle(key: string, title: string, value: boolean, apply: (enabled: boolean) => void): void {
  emit("open-toggle", { key, title, value, trueLabel: "On", falseLabel: "Off", apply });
}

function chooseDevice(value: string): void {
  deviceNotice.value = selectDeviceValue(props.devices, 1, value);
  props.session.setDeck("opponent");
}

function chooseDifficulty(value: CpuDifficulty): void {
  props.session.setDifficulty(value);
  props.session.setDeck("opponent");
}

function chooseCamera(mode: MatchCameraMode): void {
  props.session.setCamera(mode);
  props.session.setDeck("camera");
}
</script>

<style scoped>
.choices { display: grid; gap: .5rem; }
.choices button { display: flex; justify-content: space-between; align-items: center; gap: .7rem; text-align: left; }
.choices button span { font-size: .85em; color: #fafd71; }
.device-status { margin: .25rem 0; color: #b8ffff; overflow-wrap: anywhere; }
</style>
