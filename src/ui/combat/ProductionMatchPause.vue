<!-- Production Singles pause and controller-rejoin dialog body (MODE-D9). File: src/ui/combat/ProductionMatchPause.vue -->
<template>
  <h1 id="production-dialog-title">{{ disconnected ? 'Controller disconnected' : 'Match paused' }}</h1>

  <div v-if="disconnected" class="rejoin">
    <p role="alert">
      {{ slotList }} {{ slots.length > 1 ? 'are' : 'is' }} disconnected. Reconnect or choose a device below, release and
      center every stick and button, then choose Resume.
    </p>
    <div v-for="slot in slots" :key="slot.slot" class="rejoin-slot">
      <p class="device-status" role="status">P{{ slot.slot + 1 }} · {{ slot.status }}</p>
      <label class="field">P{{ slot.slot + 1 }} Device
        <select :value="slot.value" @change="emit('assign', slot.slot, $event.target as HTMLSelectElement)">
          <option v-for="choice in slot.options" :key="choice.value" :value="choice.value" :disabled="choice.disabled">
            {{ choice.label }}
          </option>
        </select>
      </label>
    </div>
    <p v-if="notice" class="device-status" role="status">{{ notice }}</p>
  </div>

  <div class="choices">
    <button type="button" data-initial :disabled="disconnected" :aria-disabled="disconnected ? 'true' : undefined"
      @click="emit('resume')">Resume</button>
    <button type="button" @click="emit('restart')">Restart</button>
    <button type="button" :aria-pressed="presentation.sfx" @click="emit('audio', 'sfx', !presentation.sfx)">
      Sound Effects <span>{{ presentation.sfx ? 'On' : 'Off' }}</span>
    </button>
    <button type="button" :aria-pressed="presentation.bgm" @click="emit('audio', 'bgm', !presentation.bgm)">
      Background Music <span>{{ presentation.bgm ? 'On' : 'Off' }}</span>
    </button>
    <label class="field">Camera Angle
      <select :value="presentation.camera" @change="emit('camera', ($event.target as HTMLSelectElement).value as MatchCameraMode)">
        <option v-for="choice in cameras" :key="choice.value" :value="choice.value">{{ choice.label }}</option>
      </select>
    </label>
    <button type="button" @click="emit('setup')">Exit to Setup</button>
    <button type="button" @click="emit('main-menu')">Exit to Main Menu</button>
  </div>
</template>

<script lang="ts">
export interface PauseSlotDevice {
  readonly slot: 0 | 1;
  /** `Connected · Pad`, `Disconnected · Pad` or `Unassigned`. */
  readonly status: string;
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string; readonly disabled?: boolean }[];
}
</script>

<script setup lang="ts">
/**
 * Player-facing pause: Resume (disabled while a required slot is
 * disconnected), Restart, independent audio switches, the three approved
 * camera angles and both exits. The parent confirms actions that discard a
 * live run. No development outputs, overlays or diagnostics appear here.
 */
import { computed } from "vue";
import type { MatchCameraMode } from "@/renderer/matchArenaPresets";
import type { MatchAudioSwitch } from "./matchSession";
import { CAMERA_CHOICES } from "./productionMatchView";

const props = defineProps<{
  presentation: { readonly camera: MatchCameraMode; readonly sfx: boolean; readonly bgm: boolean };
  /** One entry per disconnected required slot; empty for an ordinary pause. */
  slots: readonly PauseSlotDevice[];
  notice?: string;
}>();
const emit = defineEmits<{
  resume: []; restart: []; setup: []; "main-menu": [];
  audio: [key: MatchAudioSwitch, enabled: boolean];
  camera: [mode: MatchCameraMode];
  assign: [slot: 0 | 1, select: HTMLSelectElement];
}>();

const cameras = CAMERA_CHOICES;
const disconnected = computed(() => props.slots.length > 0);
const slotList = computed(() => props.slots.map(slot => `P${slot.slot + 1}`).join(' and '));
</script>

<style scoped>
.choices { display: grid; gap: .55rem; }
.choices button { display: flex; justify-content: space-between; align-items: center; gap: 1rem; text-align: left; }
.field { display: grid; gap: .4rem; }
.rejoin { margin-bottom: .9rem; display: grid; gap: .55rem; }
.rejoin p { margin: 0; }
.rejoin-slot { display: grid; gap: .4rem; padding: .6rem; border: 2px solid rgba(1, 253, 255, 0.55); background: rgba(0, 62, 70, 0.35); }
.device-status { color: #b8ffff; }
</style>
