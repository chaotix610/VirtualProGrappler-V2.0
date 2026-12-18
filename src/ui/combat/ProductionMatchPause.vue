<!-- Production Singles pause and controller-rejoin dialog body (MODE-D9). File: src/ui/combat/ProductionMatchPause.vue -->
<template>
  <template v-if="subview === 'main'">
    <h1 id="production-dialog-title">{{ disconnected ? 'Controller disconnected' : 'Match paused' }}</h1>

    <div v-if="disconnected" class="rejoin">
      <p role="alert">
        {{ slotList }} {{ slots.length > 1 ? 'are' : 'is' }} disconnected. Reconnect or choose a device below, release and
        center every stick and button, then choose Resume.
      </p>
      <div v-for="slot in slots" :key="slot.slot" class="rejoin-slot">
        <p class="device-status" role="status">P{{ slot.slot + 1 }} · {{ slot.status }}</p>
        <button type="button" :data-subview-trigger="`device-${slot.slot}`" @click="openSubView(`device-${slot.slot}`)">
          P{{ slot.slot + 1 }} Device <span>{{ currentDeviceLabel(slot) }}</span>
        </button>
      </div>
      <p v-if="notice" class="device-status" role="status">{{ notice }}</p>
    </div>

    <div class="choices">
      <button type="button" data-initial :disabled="disconnected" :aria-disabled="disconnected ? 'true' : undefined"
        @click="emit('resume')">Resume</button>
      <button type="button" @click="emit('restart')">Restart</button>
      <button type="button" data-audio-trigger="sfx" :aria-pressed="presentation.sfx" @click="emit('open-audio', 'sfx')">
        Sound Effects <span>{{ presentation.sfx ? 'On' : 'Off' }}</span>
      </button>
      <button type="button" data-audio-trigger="bgm" :aria-pressed="presentation.bgm" @click="emit('open-audio', 'bgm')">
        Background Music <span>{{ presentation.bgm ? 'On' : 'Off' }}</span>
      </button>
      <button type="button" data-subview-trigger="camera" @click="openSubView('camera')">
        Camera Angle <span>{{ currentCameraLabel }}</span>
      </button>
      <button type="button" @click="emit('setup')">Exit to Setup</button>
      <button type="button" @click="emit('main-menu')">Exit to Main Menu</button>
    </div>
  </template>

  <template v-else-if="subview === 'camera'">
    <h1 id="production-dialog-title">Camera Angle</h1>
    <div class="choices">
      <button v-for="choice in cameras" :key="choice.value" type="button"
        :data-initial="choice.value === presentation.camera ? '' : undefined"
        :aria-pressed="choice.value === presentation.camera"
        @click="chooseCamera(choice.value)">{{ choice.label }}</button>
      <button type="button" @click="closeSubView">Back</button>
    </div>
  </template>

  <template v-else-if="activeSlot">
    <h1 id="production-dialog-title">P{{ activeSlot.slot + 1 }} Device</h1>
    <div class="choices">
      <button v-for="choice in activeSlot.options" :key="choice.value" type="button"
        :disabled="choice.disabled" :aria-disabled="choice.disabled ? 'true' : undefined"
        :data-initial="choice.value === initialDeviceValue ? '' : undefined"
        :aria-pressed="choice.value === activeSlot.value"
        @click="chooseDevice(activeSlot.slot, choice.value)">{{ choice.label }}</button>
      <button type="button" @click="closeSubView">Back</button>
    </div>
  </template>
</template>

<script lang="ts">
export interface PauseSlotDevice {
  readonly slot: 0 | 1;
  /** `Connected · Pad`, `Disconnected · Pad` or `Unassigned`. */
  readonly status: string;
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string; readonly disabled?: boolean }[];
}

export type PauseSubView = "main" | "camera" | "device-0" | "device-1";
</script>

<script setup lang="ts">
/**
 * Player-facing pause: Resume (disabled while a required slot is
 * disconnected), Restart, independent audio switches (opened in hud-dialog),
 * the three approved camera angles (opened in match-dialog) and both exits.
 * No development outputs, overlays or diagnostics appear here.
 */
import { computed, ref, watch } from "vue";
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
  "open-audio": [key: MatchAudioSwitch];
  camera: [mode: MatchCameraMode];
  assign: [slot: 0 | 1, value: string];
  subview: [view: PauseSubView];
}>();

const cameras = CAMERA_CHOICES;
const subview = ref<PauseSubView>("main");
const disconnected = computed(() => props.slots.length > 0);
const slotList = computed(() => props.slots.map(slot => `P${slot.slot + 1}`).join(' and '));
const currentCameraLabel = computed(
  () => cameras.find(choice => choice.value === props.presentation.camera)?.label ?? props.presentation.camera,
);
const activeSlot = computed<PauseSlotDevice | null>(() => {
  if (subview.value === "device-0") return props.slots.find(slot => slot.slot === 0) ?? null;
  if (subview.value === "device-1") return props.slots.find(slot => slot.slot === 1) ?? null;
  return null;
});
const initialDeviceValue = computed(
  () => activeSlot.value?.options.find(choice => choice.value === activeSlot.value?.value && !choice.disabled)?.value
    ?? activeSlot.value?.options.find(choice => !choice.disabled)?.value,
);

function currentDeviceLabel(slot: PauseSlotDevice): string {
  return slot.options.find(choice => choice.value === slot.value)?.label ?? slot.status;
}

function openSubView(next: PauseSubView): void {
  if (subview.value === next) return;
  subview.value = next;
  emit("subview", next);
}

function closeSubView(): boolean {
  if (subview.value === "main") return false;
  subview.value = "main";
  emit("subview", "main");
  return true;
}

function chooseCamera(mode: MatchCameraMode): void {
  emit("camera", mode);
  closeSubView();
}

function chooseDevice(slot: 0 | 1, value: string): void {
  emit("assign", slot, value);
  closeSubView();
}

watch(() => props.slots, () => {
  if ((subview.value === "device-0" || subview.value === "device-1") && !activeSlot.value) {
    closeSubView();
  }
});

defineExpose({
  closeSubView,
  inSubView: () => subview.value !== "main",
});
</script>

<style scoped>
.choices { display: grid; gap: .55rem; }
.choices button { display: flex; justify-content: space-between; align-items: center; gap: 1rem; text-align: left; }
.rejoin { margin-bottom: .9rem; display: grid; gap: .55rem; }
.rejoin p { margin: 0; }
.rejoin-slot { display: grid; gap: .4rem; padding: .6rem; border: 2px solid rgba(1, 253, 255, 0.55); background: rgba(0, 62, 70, 0.35); }
.rejoin-slot button { display: flex; justify-content: space-between; align-items: center; gap: .75rem; width: 100%; text-align: left; }
.device-status { color: #b8ffff; }
</style>
