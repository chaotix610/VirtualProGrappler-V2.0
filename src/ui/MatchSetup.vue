<!-- Production Singles pre-match setup in VPG Configuration Menus styling (MODE-D1–MODE-D5 + S4 CAWs). File: src/ui/MatchSetup.vue -->
<template>
  <ConfigScreenShell
    :aria-label="origin === 'exhibition' ? 'Exhibition Setup' : 'Single Match Setup'"
    screen-class="match-setup-shell"
  >
    <template #stage>
      <ConfigPreviewBooth layout="framed-center" />
    </template>

    <div ref="formRoot" class="match-setup" @focusin="onFocusIn" @change="onFieldChange">
      <ConfigBreadcrumbHeader
        :top="origin === 'exhibition' ? 'MULTI PLAY · EXHIBITION' : 'SINGLE PLAY · SINGLE MATCH'"
        :second="origin === 'exhibition' ? 'Exhibition Setup' : 'Single Match Setup'"
        :show-back="false"
      />

      <div class="setup-scroll">
        <form class="setup-form" aria-labelledby="setup-title" novalidate @submit.prevent="start">
          <span id="setup-title" class="sr-only">
            {{ origin === 'exhibition' ? 'Exhibition Setup' : 'Single Match Setup' }}
          </span>

          <section v-if="origin === 'exhibition'" class="setup-section">
            <h2 id="setup-type-title">Match</h2>
            <div class="field">
              <label for="setup-match-type">Match Type</label>
              <select id="setup-match-type" :value="'single'" @change="keepSingleMatch">
                <option value="single">Single Match (1 vs. 1)</option>
                <option v-for="type in plannedTypes" :key="type.name" :value="type.name" disabled>
                  {{ type.name }} ({{ type.format }}) · Planned
                </option>
              </select>
            </div>
            <ul class="planned-list" aria-label="Planned match types">
              <li v-for="type in plannedTypes" :key="type.name">{{ type.name }} <span class="badge">Planned</span></li>
            </ul>
          </section>

          <section class="setup-section">
            <h2 id="setup-wrestlers-title">Wrestlers</h2>
            <div class="wrestlers-layout">
              <div class="participants">
                <fieldset v-for="slot in SLOTS" :key="slot" class="participant" @focusin="previewSlot = slot">
                  <legend>P{{ slot + 1 }}</legend>
                  <div class="field">
                    <label :for="`setup-p${slot + 1}-wrestler`">P{{ slot + 1 }} Wrestler</label>
                    <select :id="`setup-p${slot + 1}-wrestler`" :value="draft.participants[slot].wrestlerId"
                      @change="setWrestler(slot, $event)">
                      <option v-if="!rosterIds.has(draft.participants[slot].wrestlerId)" value="" disabled>Choose a wrestler</option>
                      <option v-for="entry in roster" :key="entry.id" :value="entry.id">
                        {{ wrestlerOptionLabel(entry) }}
                      </option>
                    </select>
                  </div>
                  <div class="field">
                    <label :for="`setup-p${slot + 1}-controller`">P{{ slot + 1 }} Controller</label>
                    <select :id="`setup-p${slot + 1}-controller`" :value="draft.participants[slot].control"
                      @change="setControl(slot, $event)">
                      <template v-if="slot === 0">
                        <option value="human">P1 Human</option>
                        <option value="cpu" :disabled="draft.participants[1].control !== 'cpu'">CPU (watch mode)</option>
                      </template>
                      <template v-else>
                        <option value="cpu">CPU</option>
                        <option value="human" :disabled="!controller2Available">Controller 2</option>
                      </template>
                    </select>
                  </div>
                  <div v-if="draft.participants[slot].control === 'cpu'" class="field">
                    <label :for="`setup-p${slot + 1}-difficulty`">P{{ slot + 1 }} CPU Difficulty</label>
                    <select :id="`setup-p${slot + 1}-difficulty`" :value="draft.participants[slot].difficulty"
                      @change="setDifficulty(slot, $event)">
                      <option v-for="choice in difficulties" :key="choice.value" :value="choice.value">{{ choice.label }}</option>
                    </select>
                  </div>
                  <p class="device-status" :class="{ 'device-status--warning': devices.slots[slot].state !== 'connected' }">
                    P{{ slot + 1 }} · {{ describeSlotDevice(devices.slots[slot]) }}
                  </p>
                  <div class="field">
                    <label :for="`setup-p${slot + 1}-device`">P{{ slot + 1 }} Device</label>
                    <select :id="`setup-p${slot + 1}-device`" :value="assignedDeviceValue(devices, slot)" @change="chooseDevice(slot, $event)">
                      <option v-for="choice in deviceOptions(devices, slot)" :key="choice.value" :value="choice.value"
                        :disabled="choice.disabled">{{ choice.label }}</option>
                    </select>
                  </div>
                  <p v-if="slot === 1 && !controller2Available" class="field-hint">
                    Assign a connected gamepad in P2 Device to enable Controller 2.
                  </p>
                  <p v-if="slot === 0 && draft.participants[0].control === 'cpu'" class="field-hint">
                    Watch mode: P1 still controls the menus and pause.
                  </p>
                </fieldset>
              </div>

              <div class="preview-panel">
                <div class="preview-toggle" role="group" aria-label="Wrestler preview">
                  <button v-for="slot in SLOTS" :key="slot" type="button" class="setup-toggle-btn"
                    :aria-pressed="previewSlot === slot" @click="previewSlot = slot">Preview P{{ slot + 1 }}</button>
                </div>
                <div class="preview-booth-frame">
                  <MatchRosterPreview :wrestler="previewWrestler"
                    :label="`P${previewSlot + 1} preview · ${previewWrestler?.displayName ?? 'No wrestler'}`" />
                </div>
              </div>
            </div>
          </section>

          <section class="setup-section">
            <h2 id="setup-arena-title">Arena</h2>
            <div class="field">
              <label for="setup-arena">Arena</label>
              <select id="setup-arena" :value="arenaValue" @change="setArena">
                <option v-if="!selectedArena" :value="arenaValue" disabled>Unavailable arena · choose another</option>
                <option v-for="arena in arenas" :key="arena.keyString" :value="arena.keyString" :disabled="!arena.supported">
                  {{ arenaLabel(arena) }}
                </option>
              </select>
            </div>
            <article class="arena-card" aria-label="Selected arena" :data-available="selectedArena?.supported ? 'true' : 'false'">
              <img v-if="selectedArena?.previewUrl" class="arena-card__preview" :src="selectedArena.previewUrl" alt="" />
              <div v-else class="arena-card__preview arena-card__preview--empty" aria-hidden="true">No preview</div>
              <div class="arena-card__body">
                <strong class="arena-card__name">{{ selectedArena?.displayName ?? 'No arena selected' }}</strong>
                <span class="badges">
                  <span v-if="selectedArena?.stageName" class="badge">{{ selectedArena.stageName }}</span>
                  <span v-if="selectedArena?.isCustom" class="badge badge--custom">Custom</span>
                </span>
                <span v-if="arenaWarning" class="arena-card__warning">{{ arenaWarning }}</span>
              </div>
            </article>
          </section>

          <section class="setup-section">
            <h2 id="setup-rules-title">Rules</h2>
            <div class="rules-grid">
              <div class="check">
                <input id="setup-pinfall" type="checkbox" :checked="draft.rules.pinfall" @change="setRule('pinfall', $event)" />
                <label for="setup-pinfall">Pinfall</label>
              </div>
              <div class="check">
                <input id="setup-submission" type="checkbox" :checked="draft.rules.submission" @change="setRule('submission', $event)" />
                <label for="setup-submission">Submission</label>
              </div>
              <div class="field">
                <label for="setup-count-out">Count-out</label>
                <select id="setup-count-out" :value="countOutChoice(draft.rules.countOut)" @change="setCountOut">
                  <option v-for="choice in countOuts" :key="choice.value" :value="choice.value">{{ choice.label }}</option>
                </select>
              </div>
              <div class="check">
                <input id="setup-ko" type="checkbox" :checked="draft.rules.ko" @change="setRule('ko', $event)" />
                <label for="setup-ko">KO</label>
              </div>
              <div class="field">
                <label for="setup-time-limit">Time Limit</label>
                <select id="setup-time-limit" :value="timeLimitChoice(draft.rules.timeLimitMinutes) ?? ''" @change="setTimeLimit">
                  <option v-for="choice in timeLimits" :key="choice.value" :value="choice.value">{{ choice.label }}</option>
                </select>
              </div>
              <div class="check">
                <input id="setup-rope-break" type="checkbox" :checked="draft.rules.ropeBreak" @change="setRule('ropeBreak', $event)" />
                <label for="setup-rope-break">Rope Break</label>
              </div>
              <div class="field">
                <label for="setup-pre-bell">Pre-Bell Intro</label>
                <select id="setup-pre-bell" :value="preBellChoice(draft.start.preBellUpdates) ?? ''" @change="setPreBell">
                  <option v-for="choice in preBells" :key="choice.value" :value="choice.value">{{ choice.label }}</option>
                </select>
              </div>
              <div class="check">
                <input id="setup-winner-taunt" type="checkbox" :checked="draft.start.winnerTaunt" @change="setWinnerTaunt" />
                <label for="setup-winner-taunt">Winner Taunt</label>
              </div>
            </div>
          </section>

          <div v-if="issues.length" class="setup-issues" role="alert">
            <p>Fix these to start the match:</p>
            <ul>
              <li v-for="issue in issues" :key="`${issue.code}-${issue.field}`">{{ issue.message }}</li>
            </ul>
          </div>
          <p v-if="deviceNotice" class="device-notice" role="status">{{ deviceNotice }}</p>

          <div class="setup-actions">
            <ConfigMenuBar type="submit" variant="category" accent-left class="setup-start" :disabled="!canStart">Start Match</ConfigMenuBar>
            <ConfigMenuBar type="button" variant="category" @click="goBack">Back</ConfigMenuBar>
          </div>
        </form>
      </div>
    </div>

    <template #footer>
      <ConfigControllerBar :hints="controllerHints" />
    </template>
  </ConfigScreenShell>
</template>

<script setup lang="ts">
/**
 * One native, labeled form in Configuration Menus styling for both entries:
 * bundled & created wrestlers, controllers, CPU difficulty, live device
 * assignment, arena and the eight rule and start controls. P1 navigates it
 * through mapped input (`useMenuForm`) while Tab, Enter/Space and the mouse
 * keep working. Blocking issues stay visible in an alert and keep Start
 * disabled; every field stays editable for correction.
 */
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from "vue";
import { acquireAudioLease } from "@/audio/menuAudio";
import { playableSinglesEntry, playableSinglesRoster, type SinglesRosterSummary } from "@/data/combat/singlesRoster";
import { userWrestlers } from "@/data/wrestlers";
import { inputRouter } from "@/game/InputRouter";
import type { CpuDifficulty } from "@/game/combat/cpu/types";
import {
  cloneSinglesDraft, COUNT_OUT_CHOICES, countOutChoice, countOutRule, createDefaultSinglesDraft, describeSlotDevice,
  DIFFICULTY_CHOICES, listSinglesArenas, arenaKeyString, parseArenaKeyString, PLANNED_MATCH_TYPES, PRE_BELL_CHOICES,
  preBellChoice, preBellUpdates, resolveSinglesLaunch, setSinglesControl, TIME_LIMIT_CHOICES, timeLimitChoice,
  timeLimitMinutes, type CountOutChoice, type PreBellChoice, type SinglesArenaOption, type SinglesOrigin,
  type SinglesSetupDraft, type TimeLimitChoice,
} from "./combat/singlesSetup";
import { assignedDeviceValue, deviceOptions, selectDevice, useMenuForm } from "./menuForm";
import type { ControllerHintItem } from "./controllerIcons";
import {
  ConfigBreadcrumbHeader, ConfigControllerBar, ConfigMenuBar, ConfigPreviewBooth, ConfigScreenShell,
} from "./configuration-menus";

const MatchRosterPreview = defineAsyncComponent(() => import("./combat/MatchRosterPreview.vue"));

const controllerHints: readonly ControllerHintItem[] = [
  { icons: ["dPad"], label: "Move / change" },
  { icons: ["a"], label: "Select" },
  { icons: ["b"], label: "Back" },
];

const props = defineProps<{
  origin: SinglesOrigin;
  /** The draft of the last launch (Match Setup / Exit to Setup), revalidated against live arenas, wrestlers and devices. */
  initialDraft?: SinglesSetupDraft | null;
}>();
const emit = defineEmits<{ start: [draft: SinglesSetupDraft]; back: [] }>();

const SLOTS = [0, 1] as const;
type Slot = typeof SLOTS[number];
type BooleanRule = "pinfall" | "submission" | "ko" | "ropeBreak";

const formRoot = ref<HTMLElement | null>(null);
const customWrestlers = computed(() => userWrestlers());
const roster = computed(() => playableSinglesRoster(customWrestlers.value));
const rosterIds = computed(() => new Set(roster.value.map(entry => entry.id)));
const plannedTypes = PLANNED_MATCH_TYPES;
const difficulties = DIFFICULTY_CHOICES;
const countOuts = COUNT_OUT_CHOICES;
const timeLimits = TIME_LIMIT_CHOICES;
const preBells = PRE_BELL_CHOICES;

const seed = props.initialDraft ? cloneSinglesDraft(props.initialDraft) : createDefaultSinglesDraft(props.origin);
seed.origin = props.origin;
const draft = reactive<SinglesSetupDraft>(seed);
const devices = shallowRef(inputRouter.devices());
const deviceNotice = ref("");
const previewSlot = ref<Slot>(0);
const audio = acquireAudioLease("menu", { musicDepth: 3 });
let stopDevices: (() => void) | undefined;

const arenas = computed(() => listSinglesArenas());
const arenaValue = computed(() => arenaKeyString(draft.arena));
const selectedArena = computed<SinglesArenaOption | null>(() =>
  arenas.value.find(option => option.keyString === arenaValue.value) ?? null);
const resolution = computed(() => resolveSinglesLaunch(draft, { devices: devices.value }));
const issues = computed(() => resolution.value.errors);
const canStart = computed(() => resolution.value.ok);
const arenaWarning = computed(() => {
  if (!selectedArena.value) return "This arena is no longer available. Choose another arena.";
  return selectedArena.value.supported ? "" : `Unavailable: ${selectedArena.value.unsupportedReason}`;
});
const controller2Available = computed(() =>
  devices.value.slots[1].state === "connected" || draft.participants[1].control === "human");
const previewWrestler = computed(() =>
  playableSinglesEntry(draft.participants[previewSlot.value].wrestlerId, customWrestlers.value));

useMenuForm(formRoot, goBack);

function wrestlerOptionLabel(entry: SinglesRosterSummary): string {
  const customTag = entry.wrestlerSource === "user" ? " (Custom)" : "";
  return `${entry.displayName}${customTag} · ${entry.weightLb} lb · Speed ${entry.speed}`;
}

function arenaLabel(arena: SinglesArenaOption): string {
  const parts = [arena.displayName];
  if (arena.isCustom) parts.push("Custom", arena.stageName ?? "No stage");
  if (!arena.supported) parts.push("Unavailable");
  return parts.join(" · ");
}

const valueOf = (event: Event) => (event.target as HTMLSelectElement).value;
const checkedOf = (event: Event) => (event.target as HTMLInputElement).checked;

function keepSingleMatch(event: Event): void {
  (event.target as HTMLSelectElement).value = "single";
}

function setWrestler(slot: Slot, event: Event): void {
  const id = valueOf(event);
  if (rosterIds.value.has(id)) {
    draft.participants[slot].wrestlerId = id;
    previewSlot.value = slot;
  }
}

function setControl(slot: Slot, event: Event): void {
  const control = valueOf(event);
  if (control === "human" || control === "cpu") setSinglesControl(draft, slot, control);
}

function setDifficulty(slot: Slot, event: Event): void {
  const value = valueOf(event);
  if (difficulties.some(choice => choice.value === value)) draft.participants[slot].difficulty = value as CpuDifficulty;
}

function chooseDevice(slot: Slot, event: Event): void {
  deviceNotice.value = selectDevice(devices.value, slot, event.target as HTMLSelectElement);
}

function setArena(event: Event): void {
  const key = parseArenaKeyString(valueOf(event));
  if (key) draft.arena = key;
}

function setRule(rule: BooleanRule, event: Event): void {
  draft.rules[rule] = checkedOf(event);
}

function setCountOut(event: Event): void {
  draft.rules.countOut = countOutRule(valueOf(event) as CountOutChoice);
}

function setTimeLimit(event: Event): void {
  draft.rules.timeLimitMinutes = timeLimitMinutes(valueOf(event) as TimeLimitChoice);
}

function setPreBell(event: Event): void {
  draft.start.preBellUpdates = preBellUpdates(valueOf(event) as PreBellChoice);
}

function setWinnerTaunt(event: Event): void {
  draft.start.winnerTaunt = checkedOf(event);
}

function onFieldChange(): void {
  audio.playMenuCue("toggle");
}

/** Keep a focused picker and its value visible when the form scrolls. */
function onFocusIn(event: FocusEvent): void {
  if (event.target instanceof HTMLElement) event.target.scrollIntoView?.({ block: "nearest" });
}

function start(): void {
  const resolved = resolveSinglesLaunch(draft, { devices: devices.value });
  if (!resolved.ok) {
    audio.playMenuCue("deny");
    return;
  }
  audio.playMenuCue("select");
  emit("start", cloneSinglesDraft(draft));
}

function goBack(): void {
  audio.playMenuCue("back");
  emit("back");
}

function retryAudio(event: Event): void {
  if (event.isTrusted) void audio.retry();
}

onMounted(() => {
  stopDevices = inputRouter.subscribeDevices(snapshot => { devices.value = snapshot; });
  window.addEventListener("keydown", retryAudio, true);
  window.addEventListener("pointerdown", retryAudio, true);
});

onBeforeUnmount(() => {
  stopDevices?.();
  window.removeEventListener("keydown", retryAudio, true);
  window.removeEventListener("pointerdown", retryAudio, true);
  audio.release();
});
</script>

<style scoped>
.match-setup {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.setup-scroll {
  position: absolute;
  inset: var(--vpg-cfg-header-height) 0 calc(var(--vpg-cfg-footer-height) + 0.5rem);
  z-index: 6;
  width: min(64rem, calc(100% - 2rem));
  margin-inline: auto;
  overflow-y: auto;
  padding: 0.2rem 0.55rem 0.75rem;
  pointer-events: auto;
  scrollbar-color: var(--vpg-cfg-frame-border) transparent;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.setup-form {
  display: grid;
  gap: 0.85rem;
}

.setup-section {
  display: grid;
  gap: 0.7rem;
  padding: 0.8rem 0.9rem;
  border: 2px solid var(--vpg-cfg-frame-border);
  background: var(--vpg-cfg-panel-bg);
  box-shadow: 0 0 22px var(--vpg-cfg-frame-glow);
}

.setup-section h2 {
  margin: 0;
  padding: 0.35rem 0.65rem;
  background: var(--vpg-cfg-bar-idle);
  border-left: 3px solid var(--vpg-cfg-accent-lime);
  color: var(--vpg-cfg-accent-lime);
  font-family: var(--vpg-font-cfg-display);
  font-size: 1.05rem;
  font-weight: 400;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.participants {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  gap: 0.7rem;
}

.participant {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0.7rem;
  border: 1px solid rgba(204, 168, 255, 0.45);
  background: rgba(16, 26, 58, 0.78);
}

.participant legend {
  padding: 0 0.45rem;
  font-family: var(--vpg-font-cfg-display);
  font-size: 0.98rem;
  letter-spacing: 0.08em;
  color: var(--vpg-cfg-accent-lime);
}

.field {
  display: grid;
  gap: 0.22rem;
}

.field label {
  font-size: 0.86rem;
  letter-spacing: 0.05em;
  color: #cfe0ff;
}

.check {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.3rem;
  padding: 0.2rem 0.45rem;
  background: rgba(34, 76, 150, 0.45);
  border: 1px solid rgba(204, 168, 255, 0.3);
}

.check input {
  width: 1.15rem;
  height: 1.15rem;
  accent-color: var(--vpg-cfg-accent-lime);
}

.match-setup select {
  width: 100%;
  min-width: 0;
  font: inherit;
  color: var(--vpg-cfg-text);
  background: var(--vpg-cfg-modal-bg);
  border: 1px solid var(--vpg-cfg-frame-border);
  padding: 0.42rem 0.58rem;
}

.match-setup select:not(:disabled),
.setup-toggle-btn {
  cursor: pointer;
}

.match-setup :is(button, select, input):focus-visible {
  outline: 2px solid var(--vpg-cfg-accent-lime);
  outline-offset: 1px;
}

.device-status {
  margin: 0;
  font-size: 0.84rem;
  color: var(--vpg-cfg-accent-lime);
}

.device-status--warning {
  color: var(--vpg-cfg-accent-amber);
}

.field-hint {
  margin: 0;
  font-size: 0.8rem;
  color: #b4c8ea;
}

.wrestlers-layout {
  display: grid;
  gap: 0.75rem;
}

.preview-panel {
  display: grid;
  gap: 0.5rem;
  align-content: start;
  width: min(100%, 15.5rem);
  justify-self: center;
}

.preview-booth-frame {
  border: 3px solid var(--vpg-cfg-frame-border);
  box-shadow: 0 0 18px var(--vpg-cfg-frame-glow);
  background: rgba(24, 10, 48, 0.88);
}

@media (min-width: 52rem) {
  .wrestlers-layout {
    grid-template-columns: minmax(0, 1fr) 15.5rem;
    align-items: start;
  }
}

.preview-toggle {
  display: flex;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.setup-toggle-btn {
  flex: 1;
  font: inherit;
  font-size: 0.85rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 0.38rem 0.55rem;
  color: var(--vpg-cfg-text);
  background: var(--vpg-cfg-bar-idle);
  border: 1px solid rgba(204, 168, 255, 0.45);
}

.setup-toggle-btn[aria-pressed="true"] {
  background: var(--vpg-cfg-bar-active);
  color: var(--vpg-cfg-text-active);
  border-color: #ffffff;
}

.planned-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.9rem;
  margin: 0;
  padding: 0;
  list-style: none;
  color: #b9c9e8;
  font-size: 0.88rem;
}

.badges {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.badge {
  display: inline-block;
  padding: 0.06rem 0.45rem;
  border: 1px solid rgba(204, 168, 255, 0.5);
  background: rgba(16, 24, 54, 0.72);
  font-size: 0.76rem;
  color: #dce8ff;
}

.badge--custom {
  border-color: var(--vpg-cfg-accent-lime);
  color: var(--vpg-cfg-accent-lime);
}

.arena-card {
  display: grid;
  grid-template-columns: minmax(6rem, 10rem) 1fr;
  gap: 0.75rem;
  align-items: center;
  padding: 0.55rem;
  border: 1px solid rgba(204, 168, 255, 0.4);
  background: rgba(16, 26, 58, 0.72);
}

.arena-card__preview {
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  border: 1px solid var(--vpg-cfg-frame-border);
  background: #141a30;
}

.arena-card__preview--empty {
  display: grid;
  place-items: center;
  color: #93a7c8;
  font-size: 0.8rem;
}

.arena-card__body {
  display: grid;
  gap: 0.32rem;
}

.arena-card__name {
  font-family: var(--vpg-font-cfg-display);
  font-size: 1.05rem;
  font-weight: 400;
  letter-spacing: 0.06em;
  color: #ffffff;
}

.arena-card__warning {
  color: var(--vpg-cfg-accent-amber);
  font-size: 0.85rem;
}

.rules-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  gap: 0.5rem 0.9rem;
  align-items: end;
}

.setup-issues {
  padding: 0.75rem 0.95rem;
  border: 2px solid var(--vpg-cfg-accent-danger);
  background: rgba(58, 16, 28, 0.9);
  color: #ffd0d8;
}

.setup-issues p {
  margin: 0 0 0.35rem;
  color: var(--vpg-cfg-accent-amber);
}

.setup-issues ul {
  margin: 0;
  padding-left: 1.2rem;
}

.device-notice {
  margin: 0;
  color: var(--vpg-cfg-accent-amber);
}

.setup-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
  padding-bottom: 0.4rem;
}

.setup-actions :deep(.game-bar) {
  display: inline-flex;
  width: auto;
  min-width: 10.5rem;
  padding: 0.45rem 1.05rem;
}

@media (max-width: 30rem) {
  .setup-scroll {
    width: calc(100% - 0.65rem);
  }
  .arena-card {
    grid-template-columns: 1fr;
  }
}
</style>
