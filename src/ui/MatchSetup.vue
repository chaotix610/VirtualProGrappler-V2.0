<!-- Production Singles pre-match setup (MODE-D1–MODE-D5). File: src/ui/MatchSetup.vue -->
<template>
  <main ref="formRoot" class="match-setup" @focusin="onFocusIn" @change="onFieldChange">
    <form class="setup-form" aria-labelledby="setup-title" novalidate @submit.prevent="start">
      <header class="setup-header">
        <h1 id="setup-title">{{ origin === 'exhibition' ? 'Exhibition Setup' : 'Single Match Setup' }}</h1>
        <p class="setup-subtitle">{{ origin === 'exhibition' ? 'Multi Play · Exhibition' : 'Single Play · Single Match' }}</p>
      </header>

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
                    {{ entry.displayName }} · {{ entry.weightLb }} lb · Speed {{ entry.speed }}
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
              <button v-for="slot in SLOTS" :key="slot" type="button" :aria-pressed="previewSlot === slot"
                @click="previewSlot = slot">Preview P{{ slot + 1 }}</button>
            </div>
            <MatchRosterPreview :wrestler="previewWrestler"
              :label="`P${previewSlot + 1} preview · ${previewWrestler?.displayName ?? 'No wrestler'}`" />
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
        <button type="submit" class="setup-start" :disabled="!canStart">Start Match</button>
        <button type="button" @click="goBack">Back</button>
      </div>
    </form>
  </main>
</template>

<script setup lang="ts">
/**
 * One native, labeled form for both entries: wrestlers, controllers, CPU
 * difficulty, live device assignment, arena and the eight rule and start
 * controls. P1 navigates it through mapped input (`useMenuForm`) while Tab,
 * Enter/Space and the mouse keep working. Blocking issues stay visible in an
 * alert and keep Start disabled; every field stays editable for correction.
 * The match runtime and Babylon stay out of this chunk; the preview loads its
 * own renderer lazily.
 */
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from "vue";
import { acquireAudioLease } from "@/audio/menuAudio";
import { SINGLES_ROSTER_SUMMARY, singlesRosterEntry } from "@/data/combat/singlesRoster";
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

const MatchRosterPreview = defineAsyncComponent(() => import("./combat/MatchRosterPreview.vue"));

const props = defineProps<{
  origin: SinglesOrigin;
  /** The draft of the last launch (Match Setup / Exit to Setup), revalidated against live arenas and devices. */
  initialDraft?: SinglesSetupDraft | null;
}>();
const emit = defineEmits<{ start: [draft: SinglesSetupDraft]; back: [] }>();

const SLOTS = [0, 1] as const;
type Slot = typeof SLOTS[number];
type BooleanRule = "pinfall" | "submission" | "ko" | "ropeBreak";

const formRoot = ref<HTMLElement | null>(null);
const roster = SINGLES_ROSTER_SUMMARY;
const rosterIds = new Set(roster.map(entry => entry.id));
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
const previewWrestler = computed(() => singlesRosterEntry(draft.participants[previewSlot.value].wrestlerId));

useMenuForm(formRoot, goBack);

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
  if (rosterIds.has(id)) {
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
  position: absolute; inset: 0; overflow-y: auto; box-sizing: border-box;
  padding: max(1rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-right)) 2rem max(1rem, env(safe-area-inset-left));
  background: radial-gradient(circle at top, #1b2232, #0b0e14 70%); color: #f2f5f8; color-scheme: dark;
  font-family: var(--vpg-font-body);
}
.setup-form { width: min(100%, 60rem); margin: 0 auto; display: grid; gap: 1rem; }
.setup-header h1 { margin: 0; font-family: var(--vpg-font-display); font-size: clamp(1.5rem, 4vw, 2.3rem); letter-spacing: .08em; text-transform: uppercase; }
.setup-subtitle { margin: .2rem 0 0; color: #b9c2cf; font-size: .9rem; }
.setup-section { display: grid; gap: .75rem; padding: 1rem; border: 1px solid #2c3546; border-radius: .4rem; background: #121823d9; }
.setup-section h2 { margin: 0; font-size: 1.05rem; letter-spacing: .06em; text-transform: uppercase; color: #e4c28f; }
.participants { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: .75rem; }
.participant { display: grid; gap: .55rem; margin: 0; padding: .75rem; border: 1px solid #364156; border-radius: .35rem; }
.participant legend { padding: 0 .35rem; font-weight: 700; color: #ffd28a; }
.field { display: grid; gap: .25rem; }
.field label { font-size: .85rem; color: #c8d0dc; }
.check { display: flex; align-items: center; gap: .5rem; min-height: 2.4rem; }
.check input { width: 1.15rem; height: 1.15rem; accent-color: #e4c28f; }
.match-setup select, .match-setup button { font: inherit; color: inherit; background: #1d2533; border: 1px solid #4a5568; border-radius: .25rem; padding: .45rem .6rem; }
.match-setup select { width: 100%; min-width: 0; }
.match-setup button:not(:disabled), .match-setup select:not(:disabled) { cursor: pointer; }
.match-setup button:disabled { opacity: .55; cursor: not-allowed; }
.match-setup :is(button, select, input):focus-visible { outline: 2px solid #ffc184; outline-offset: 1px; }
.device-status { margin: 0; font-size: .85rem; color: #b9e3c6; }
.device-status--warning { color: #ffcf8a; }
.field-hint { margin: 0; font-size: .8rem; color: #aab4c2; }
.wrestlers-layout { display: grid; gap: .75rem; }
.preview-panel { display: grid; gap: .5rem; align-content: start; width: min(100%, 15rem); justify-self: center; }
@media (min-width: 52rem) {
  .wrestlers-layout { grid-template-columns: minmax(0, 1fr) 15rem; align-items: start; }
}
.preview-toggle { display: flex; gap: .5rem; flex-wrap: wrap; }
.preview-toggle button[aria-pressed="true"] { border-color: #e4c28f; background: #2b2a24; }
.planned-list { display: flex; flex-wrap: wrap; gap: .4rem .9rem; margin: 0; padding: 0; list-style: none; color: #b9c2cf; font-size: .9rem; }
.badges { display: flex; gap: .35rem; flex-wrap: wrap; }
.badge { display: inline-block; padding: .05rem .45rem; border: 1px solid #586274; border-radius: 1rem; font-size: .75rem; color: #d7dde6; }
.badge--custom { border-color: #e4c28f; color: #ffd28a; }
.arena-card { display: grid; grid-template-columns: minmax(6rem, 10rem) 1fr; gap: .75rem; align-items: center; }
.arena-card__preview { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: .25rem; background: #1a2130; }
.arena-card__preview--empty { display: grid; place-items: center; color: #7f8a9b; font-size: .8rem; }
.arena-card__body { display: grid; gap: .35rem; }
.arena-card__name { font-size: 1.05rem; }
.arena-card__warning { color: #ffcf8a; font-size: .85rem; }
.rules-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: .5rem 1rem; align-items: end; }
.setup-issues { padding: .75rem 1rem; border: 1px solid #b0643c; border-radius: .35rem; background: #2c1a14; color: #ffd4aa; }
.setup-issues p { margin: 0 0 .35rem; font-weight: 600; }
.setup-issues ul { margin: 0; padding-left: 1.2rem; }
.device-notice { margin: 0; color: #ffcf8a; }
.setup-actions { display: flex; flex-wrap: wrap; gap: .6rem; }
.setup-start { border-color: #e4c28f !important; font-weight: 700; }
@media (max-width: 30rem) {
  .arena-card { grid-template-columns: 1fr; }
}
</style>
