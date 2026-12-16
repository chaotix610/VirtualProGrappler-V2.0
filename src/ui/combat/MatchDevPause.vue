<template>
  <h1 id="match-dialog-title">{{ titles[view.deck] }}</h1>

  <div v-if="view.deck === 'main'" class="choices">
    <button data-initial @click="session.resume()">Resume match</button>
    <button :aria-pressed="view.presentation.sfx" @click="session.setSwitch('sfx', !view.presentation.sfx)">
      Sound Effects <span>{{ view.presentation.sfx ? 'On' : 'Off' }}</span>
    </button>
    <button :aria-pressed="view.presentation.bgm" @click="session.setSwitch('bgm', !view.presentation.bgm)">
      Background Music <span>{{ view.presentation.bgm ? 'On' : 'Off' }}</span>
    </button>
    <button :aria-pressed="view.presentation.hud" @click="session.setSwitch('hud', !view.presentation.hud)">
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
      <label class="device-select">P2 device
        <select :value="assignedDeviceValue(devices, 1)" @change="chooseDevice">
          <option v-for="option in deviceOptions(devices, 1)" :key="option.value"
            :value="option.value" :disabled="option.disabled">{{ option.label }}</option>
        </select>
      </label>
      <p v-if="deviceNotice" class="device-status" role="status">{{ deviceNotice }}</p>
    </template>
    <template v-else-if="view.opponent === 'cpu'">
      <label class="device-select">CPU difficulty
        <select :value="view.difficulty" @change="chooseDifficulty">
          <option value="easy">Easy</option>
          <option value="normal">Normal</option>
          <option value="hard">Hard</option>
        </select>
      </label>
      <p class="device-status" role="status">Session-only · Reset match restores Idle and Normal</p>
    </template>
    <button @click="session.setDeck('main')">Back</button>
  </div>

  <div v-else-if="view.deck === 'outputs'" class="choices">
    <button v-for="(panel, index) in OUTPUT_PANELS" :key="panel" :data-initial="index === 0 ? '' : undefined"
      :aria-pressed="view.presentation.outputs.includes(panel)"
      @click="session.setPanel(panel, !view.presentation.outputs.includes(panel))">
      {{ panel }} <span>{{ view.presentation.outputs.includes(panel) ? 'On' : 'Off' }}</span>
    </button>
    <button @click="session.setDeck('main')">Back</button>
  </div>

  <div v-else class="choices">
    <label class="device-select">Camera preset
      <select data-initial :value="view.presentation.camera" @change="chooseCamera">
        <option value="default">Match camera</option>
        <option value="stageWide">Stage wide</option>
        <option value="highAngle">High angle</option>
      </select>
    </label>
    <button :aria-pressed="view.presentation.orbit" @click="session.setSwitch('orbit', !view.presentation.orbit)">
      Dev orbit <span>{{ view.presentation.orbit ? 'On' : 'Off' }}</span>
    </button>
    <button v-for="(label, key) in overlayLabels" :key="key"
      :aria-pressed="view.presentation.overlays[key]" @click="session.setOverlay(key, !view.presentation.overlays[key])">
      {{ label }} <span>{{ view.presentation.overlays[key] ? 'On' : 'Off' }}</span>
    </button>
    <button @click="session.setDeck('main')">Back</button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { DeviceSnapshot } from "@/game/InputRouter";
import type { CpuDifficulty } from "@/game/combat/cpu/types";
import type { MatchCameraMode } from "@/renderer/matchArenaPresets";
import { assignedDeviceValue, deviceOptions, selectDevice } from "../menuForm";
import { OUTPUT_PANELS } from "./matchDevSnapshots";
import { describeDevice } from "./matchDevInput";
import type { MatchDevSession, MatchDevView } from "./matchDevSession";

const props = defineProps<{ view: MatchDevView; session: MatchDevSession; devices: DeviceSnapshot }>();
const titles = { main: "Match paused", opponent: "Opponent Control", outputs: "Dev Outputs", camera: "Camera & Overlays" };
const overlayLabels = { skeleton: "Debug skeleton", hitBounds: "Hit bounds", focus: "Focus lines", floorWalls: "Floor walls" };
const difficultyLabels: Record<CpuDifficulty, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
const deviceNotice = ref("");
const slotStatus = computed(() => describeDevice(props.devices.slots[1]));
const opponentSummary = computed(() => {
  if (props.view.opponent === "idle") return "Idle";
  if (props.view.opponent === "controller2") return "Controller 2";
  return `CPU · ${difficultyLabels[props.view.difficulty]}`;
});

function chooseDevice(event: Event) {
  deviceNotice.value = selectDevice(props.devices, 1, event.target as HTMLSelectElement);
}

function chooseDifficulty(event: Event) {
  props.session.setDifficulty((event.target as HTMLSelectElement).value);
}

function chooseCamera(event: Event) {
  props.session.setCamera((event.target as HTMLSelectElement).value as MatchCameraMode);
}
</script>

<style scoped>
.choices { display: grid; gap: .5rem; }
.choices button { display: flex; justify-content: space-between; align-items: center; gap: .7rem; text-align: left; }
.choices button span { font-size: .85em; color: #fafd71; }
.device-status { margin: .25rem 0; color: #b8ffff; overflow-wrap: anywhere; }
.device-select { display: grid; gap: .4rem; padding: .35rem .75rem; }
.device-select select { max-width: 100%; }
</style>
