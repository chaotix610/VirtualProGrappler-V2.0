<!-- Vue presentation module. Teaching focus: how reactive screen state calls domain stores and presents results without owning gameplay rules. File: src/ui/ControlMapper.vue -->
<template>
  <div class="mapper">
    <h1 class="mapper__title">Controls</h1>
    <div class="slot-controls">
      <label>Player slot
        <select ref="slotPicker" :value="slot" @change="changeSlot" @focus="cursor = -2" data-capture-cancel>
          <option v-for="player in playerSlots" :key="player" :value="player">P{{ player + 1 }}</option>
        </select>
      </label>
      <label>Assigned Device
        <select ref="devicePicker" :value="assignedDeviceValue(snapshot, slot)" @change="changeDevice" @focus="cursor = -1" data-capture-cancel>
          <option v-for="option in choices" :key="option.value" :value="option.value" :disabled="option.disabled">{{ option.label }}</option>
        </select>
      </label>
    </div>
    <p v-if="!snapshot.gamepads.length" class="mapper__hint">Press a button on your gamepad to show it here.</p>
    <p v-else-if="nonStandard" class="mapper__hint">The preset targets Standard Gamepads. You can rebind this device using its raw buttons and axes.</p>
    <p class="mapper__hint">
      <template v-if="listeningFor">
        Press or click an input for <strong>{{ label(listeningFor) }}</strong>.
        {{ gamepadAssigned ? 'Use the assigned gamepad. Escape cancels.' : 'Use Keyboard & Mouse or click Cancel rebinding.' }}
      </template>
      <template v-else>
        D-pad moves · A selects · Left/right changes a choice · B goes back.
      </template>
    </p>
    <button
      v-if="listeningFor && !conflict"
      data-capture-cancel
      class="mapper__cancel"
      type="button"
      @click="cancelListening"
    >
      Cancel rebinding
    </button>

    <div class="mapper__layout">
      <section class="controller-panel" aria-label="Interactive Nintendo 64 controller">
        <div class="controller">
          <img class="controller__body" :src="controllerImage" alt="Nintendo 64 controller" />
          <button
            v-for="target in targets"
            :key="target.control"
            type="button"
            class="controller__target"
            :class="{
              'controller__target--active': rows[cursor]?.key === target.control,
              'controller__target--listening': listeningFor === target.control,
              'controller__target--rear': target.rear,
            }"
            :style="{ left: target.x + '%', top: target.y + '%', width: target.width + '%', height: target.height + '%' }"
            :aria-label="`${label(target.control)}: ${keyLabel(target.control)}. Click to rebind.`"
            :title="`${label(target.control)} · ${keyLabel(target.control)}`"
            :disabled="!!conflict"
            @click="activateControl(target.control)"
          >
            <img v-if="target.rear" :src="icon(target.control)" alt="" />
            <span v-if="target.rear" class="controller__rear-key">{{ keyLabel(target.control) }}</span>
            <span v-else-if="target.control.startsWith('controlStick')" class="controller__direction" aria-hidden="true">{{ direction(target.control) }}</span>
            <span v-else class="sr-only">{{ label(target.control) }}</span>
          </button>
        </div>
        <p class="controller-panel__caption">L / R shoulder buttons · Z rear trigger</p>
        <div class="selection" aria-live="polite">
          <img :src="icon(selectedControl)" alt="" />
          <div>
            <strong>{{ label(selectedControl) }}</strong>
            <p>{{ listeningFor ? 'Waiting for input…' : keyLabel(selectedControl) }}</p>
          </div>
        </div>
        <p class="controller-panel__save">Bindings save automatically.</p>
      </section>
    <ul class="rows" aria-label="Controller bindings and actions">
      <li v-for="(row, index) in rows" :key="row.key">
      <button
        type="button"
        class="row"
        :class="{
          'row--active': index === cursor,
          'row--action': row.kind === 'action',
          'row--listening': row.kind === 'binding' && listeningFor === row.control,
        }"
        :disabled="!!conflict"
        @focus="cursor = index"
        @click="activate(index)"
      >
        <img v-if="row.kind === 'binding'" class="row__icon" :src="icon(row.control)" alt="" />
        <span class="row__label">{{ row.label }}</span>
        <span v-if="row.kind === 'binding'" class="row__key">
          {{
            listeningFor === row.control
              ? "Waiting for input…"
              : keyLabel(row.control)
          }}
        </span>
      </button>
      </li>
    </ul>
    </div>

    <p class="mapper__status" role="status">{{ status }}</p>

    <p v-if="saves.status.unsaved" class="mapper__status">Changes waiting to save.</p>
    <p v-if="saves.status.error" class="mapper__status" role="alert">
      {{ saves.status.error }} <button type="button" @click="retrySaving">Retry saving</button>
    </p>

    <!-- Conflict confirmation. -->
    <div v-if="conflict" class="modal">
      <div class="modal__box" role="dialog" aria-modal="true" aria-label="Replace existing binding?">
        <p class="modal__text">Replace existing binding?</p>
        <p class="modal__detail">
          On P{{ conflict.slot + 1 }}, <strong>{{ friendlyKey(conflict.binding) }}</strong> is bound to
          <strong>{{ label(conflict.owner) }}</strong>. Move it to <strong>{{ label(conflict.control) }}</strong>?
          <template v-if="ownerWouldBeUnbound">{{ label(conflict.owner) }} will become unbound.</template>
        </p>
        <div class="modal__actions">
          <button ref="replaceBinding" class="modal__button" @click="confirmConflict">
            Replace
          </button>
          <button class="modal__button" @click="cancelConflict">
            Cancel
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, markRaw } from "vue";
import {
  PAD_CONTROLS, PAD_CONTROL_LABELS, PLAYER_SLOTS, type PadControl, type PlayerSlot,
  bindInput, conflictForBinding, describeBinding, exportMapping, isGamepadBinding, keysForControl,
  mappingRevision, resetBindings, resetGamepadBindings, subscribeMappings,
} from "@/data/controls";
import { eventCode, isMenuDown, isMenuUp, type VirtualInput } from "@/game/VirtualController";
import { inputRouter, type CaptureEnd, type DeviceChoice } from "@/game/InputRouter";
import { saves } from "@/data/save/runtime";
import { assignedDeviceValue, deviceOptions, selectDevice } from "./menuForm";
import { playMenuCue } from "@/audio/menuAudio";

import controllerImage from "../../assets/ui/textures/controller/n64-controller.svg";

const controllerIcons = import.meta.glob<string>(
  "../../assets/ui/textures/controller/ButtonIcon-N64-*.svg",
  { eager: true, query: "?url", import: "default" }
);

interface Target {
  control: PadControl;
  x: number;
  y: number;
  width: number;
  height: number;
  rear?: boolean;
}

const targets: Target[] = [
  { control: "dpadUp", x: 23.35, y: 28.5, width: 6, height: 7 },
  { control: "dpadDown", x: 23.35, y: 38.5, width: 6, height: 7 },
  { control: "dpadLeft", x: 18.35, y: 33.5, width: 7, height: 6 },
  { control: "dpadRight", x: 28.35, y: 33.5, width: 7, height: 6 },
  { control: "controlStickUp", x: 51.35, y: 48, width: 9, height: 8 },
  { control: "controlStickDown", x: 51.35, y: 59, width: 9, height: 8 },
  { control: "controlStickLeft", x: 45.85, y: 53.5, width: 8, height: 9 },
  { control: "controlStickRight", x: 56.85, y: 53.5, width: 8, height: 9 },
  { control: "cUp", x: 81.7, y: 24.9, width: 6, height: 6 },
  { control: "cDown", x: 81.7, y: 35.6, width: 6, height: 6 },
  { control: "cLeft", x: 76.35, y: 30.25, width: 6, height: 6 },
  { control: "cRight", x: 87.05, y: 30.25, width: 6, height: 6 },
  { control: "a", x: 75.05, y: 41.4, width: 9, height: 9 },
  { control: "b", x: 68.62, y: 34.9, width: 9, height: 9 },
  { control: "start", x: 51.35, y: 34, width: 10, height: 10 },
  { control: "l", x: 20, y: 8, width: 18, height: 13, rear: true },
  { control: "r", x: 82, y: 8, width: 18, height: 13, rear: true },
  { control: "z", x: 77, y: 75, width: 18, height: 15, rear: true },
];

type Row =
  | { kind: "binding"; key: string; label: string; control: PadControl }
  | { kind: "action"; key: string; label: string; action: "reset" | "reset-gamepad" | "export" | "back" };

interface Candidate {
  readonly slot: PlayerSlot;
  readonly control: PadControl;
  readonly binding: string;
  readonly revision: number;
  readonly device: DeviceChoice;
}
interface Conflict extends Candidate { readonly owner: PadControl }

export default defineComponent({
  name: "ControlMapper",
  emits: ["back"],

  data() {
    return {
      controllerImage, targets, playerSlots: PLAYER_SLOTS, saves: markRaw(saves),
      slot: 0 as PlayerSlot,
      snapshot: inputRouter.devices(),
      cursor: 0,
      listeningFor: null as PadControl | null,
      conflict: null as Conflict | null,
      status: "",
      revision: 0,
      closeMenu: null as (() => void) | null,
      closeConflict: null as (() => void) | null,
      closeCapture: null as (() => void) | null,
      stopDevices: null as (() => void) | null,
      stopMappings: null as (() => void) | null,
    };
  },

  computed: {
    choices() { return deviceOptions(this.snapshot, this.slot); },
    gamepadAssigned(): boolean {
      const status = this.snapshot.slots[this.slot];
      return status.state !== "unassigned" && status.device.kind === "gamepad";
    },
    nonStandard(): boolean {
      const status = this.snapshot.slots[this.slot];
      return status.state === "connected" && this.snapshot.gamepads.some(pad => pad.device === status.device && !pad.standard);
    },
    selectedControl(): PadControl {
      const row = this.rows[this.cursor];
      return this.listeningFor ?? (row?.kind === "binding" ? row.control : "a");
    },
    ownerWouldBeUnbound(): boolean {
      const conflict = this.conflict;
      return !!conflict && keysForControl(conflict.slot, conflict.owner).length === 1;
    },
    rows(): Row[] {
      const bindings: Row[] = PAD_CONTROLS.map(control => ({
        kind: "binding", key: control, label: PAD_CONTROL_LABELS[control], control,
      }));
      bindings.push({ kind: "action", key: "reset", label: "Reset Defaults", action: "reset" });
      if (this.slot === 0 && this.gamepadAssigned) {
        bindings.push({ kind: "action", key: "reset-gamepad", label: "Reset Gamepad Bindings", action: "reset-gamepad" });
      }
      bindings.push(
        { kind: "action", key: "export", label: "Export JSON", action: "export" },
        { kind: "action", key: "back", label: "Back", action: "back" },
      );
      return bindings;
    },
  },

  watch: {
    cursor() {
      this.$nextTick(() => {
        this.$el?.querySelector?.(".row--active")?.scrollIntoView({ block: "nearest" });
      });
    },
  },

  mounted() {
    this.closeMenu = inputRouter.openMenu(({ input, event }) =>
      event instanceof KeyboardEvent && event.repeat ? false : this.navigate(input));
    this.stopDevices = inputRouter.subscribeDevices(snapshot => {
      this.snapshot = snapshot;
      this.cursor = Math.min(this.cursor, this.rows.length - 1);
      if (this.conflict && !this.isCurrent(this.conflict)) this.cancelConflict();
    });
    this.stopMappings = subscribeMappings(changed => {
      if (changed.includes(this.slot)) this.revision++;
      if (this.conflict && !this.isCurrent(this.conflict)) this.cancelConflict();
    });
    window.addEventListener("keydown", this.onNativeEscape);
  },

  beforeUnmount() {
    this.closeCapture?.();
    this.closeConflict?.();
    this.closeMenu?.();
    this.stopDevices?.();
    this.stopMappings?.();
    window.removeEventListener("keydown", this.onNativeEscape);
  },

  methods: {
    assignedDeviceValue,

    icon(control: PadControl): string {
      const name = control.startsWith("dpad") ? "D-Pad"
        : control.startsWith("controlStick") ? "Control_Stick"
        : control.startsWith("c") ? "C"
        : control === "start" ? "Start" : control.toUpperCase();
      return controllerIcons[`../../assets/ui/textures/controller/ButtonIcon-N64-${name}.svg`];
    },

    direction(control: PadControl): string {
      if (control.endsWith("Up")) return "↑";
      if (control.endsWith("Down")) return "↓";
      if (control.endsWith("Left")) return "←";
      return "→";
    },

    activateControl(control: PadControl) {
      this.activate(this.rows.findIndex(row => row.key === control));
    },

    label(control: PadControl): string { return PAD_CONTROL_LABELS[control]; },
    friendlyKey: describeBinding,

    keyLabel(control: PadControl): string {
      void this.revision;
      const keys = keysForControl(this.slot, control);
      return keys.length ? [...keys].sort((a, b) =>
        Number(isGamepadBinding(b) === this.gamepadAssigned) - Number(isGamepadBinding(a) === this.gamepadAssigned),
      ).map(describeBinding).join(", ") : "unbound";
    },

    changeSlot(event: Event) {
      const slot = Number((event.target as HTMLSelectElement).value) as PlayerSlot;
      if (slot === this.slot || !PLAYER_SLOTS.includes(slot)) return;
      if (this.listeningFor) this.cancelListening();
      if (this.conflict) this.cancelConflict();
      this.slot = slot;
      this.status = "";
    },

    changeDevice(event: Event) {
      this.status = selectDevice(this.snapshot, this.slot, event.target as HTMLSelectElement);
      if (this.status) playMenuCue("deny");
    },

    navigate(input: VirtualInput): boolean {
      if (isMenuUp(input)) this.move(-1);
      else if (isMenuDown(input)) this.move(1);
      else if (input === "a" && this.cursor >= 0) this.activate(this.cursor);
      else if (input === "b") {
        playMenuCue("back");
        this.$emit("back");
      } else if (this.cursor < 0 && ["a", "left", "right", "stickLeft", "stickRight"].includes(input)) {
        const picker = (this.cursor === -2 ? this.$refs.slotPicker : this.$refs.devicePicker) as HTMLSelectElement;
        const options = Array.from(picker.options).filter(option => !option.disabled);
        const current = options.findIndex(option => option.selected);
        const delta = input === "left" || input === "stickLeft" ? -1 : 1;
        picker.value = options[(current + delta + options.length) % options.length].value;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      } else return false;
      return true;
    },

    move(delta: number) {
      const count = this.rows.length + 2;
      this.cursor = (this.cursor + 2 + delta + count) % count - 2;
      const target = this.cursor === -2 ? this.$refs.slotPicker
        : this.cursor === -1 ? this.$refs.devicePicker
        : this.$el.querySelectorAll(".row")[this.cursor];
      (target as HTMLElement | undefined)?.focus({ preventScroll: true });
      this.status = "";
      playMenuCue("move");
    },

    activate(index: number) {
      const row = this.rows[index];
      if (!row || this.listeningFor || this.conflict) return;
      this.cursor = index;
      if (row.kind === "binding") {
        this.arm(row.control);
        return;
      }
      if (row.action === "back") {
        playMenuCue("back");
        this.$emit("back");
        return;
      }
      if (row.action === "export") this.exportJson();
      else this.reset(row.action === "reset-gamepad");
    },

    arm(control: PadControl) {
      const slot = this.slot;
      const revision = mappingRevision(slot);
      this.closeCapture = inputRouter.openCapture(slot, {
        onBinding: (binding, device) => this.capture({ slot, revision, control, binding, device }),
        onCancel: reason => this.endCapture(reason),
      });
      if (!this.closeCapture) {
        this.status = `Assign a connected device to P${slot + 1} to rebind.`;
        playMenuCue("deny");
        return;
      }
      this.listeningFor = control;
      this.status = "";
      playMenuCue("select");
    },

    endCapture(reason: CaptureEnd) {
      this.closeCapture?.();
      this.closeCapture = null;
      this.listeningFor = null;
      this.status = reason === "device-changed" ? "The assigned device changed. Rebinding cancelled."
        : reason === "mapping-changed" ? "The saved bindings changed. Rebinding cancelled."
        : "Rebinding cancelled.";
      playMenuCue("back");
    },

    cancelListening() { this.endCapture("cancel"); },

    isCurrent(candidate: Candidate): boolean {
      const status = this.snapshot.slots[candidate.slot];
      return this.slot === candidate.slot && mappingRevision(candidate.slot) === candidate.revision &&
        status.state === "connected" && status.device === candidate.device;
    },

    capture(candidate: Candidate) {
      this.closeCapture = null;
      this.listeningFor = null;
      if (!this.isCurrent(candidate)) return this.endCapture("cancel");
      const { slot, control, binding } = candidate;
      const owner = conflictForBinding(slot, control, binding);
      if (!owner) return this.apply(candidate);
      this.conflict = Object.freeze({ ...candidate, owner });
      this.closeConflict = inputRouter.openMenu(({ input, event }) => {
        if (event instanceof KeyboardEvent && event.repeat) return false;
        if (input === "b" || event instanceof KeyboardEvent && eventCode(event) === "Escape") this.cancelConflict();
        else if (input === "a") this.confirmConflict();
        else return false;
        return true;
      });
      void this.$nextTick(() => (this.$refs.replaceBinding as HTMLButtonElement | undefined)?.focus());
      playMenuCue("deny");
    },

    onNativeEscape(event: KeyboardEvent) {
      if (!this.conflict || eventCode(event) !== "Escape") return;
      event.preventDefault();
      this.cancelConflict();
    },

    apply(candidate: Candidate) {
      const { slot, control, binding } = candidate;
      try {
        const { displaced } = bindInput(slot, control, binding);
        this.status = `${describeBinding(binding)} bound to ${this.label(control)}${displaced ? `, taken from ${this.label(displaced)}` : ""}.`;
        playMenuCue("confirm");
      } catch (error) {
        this.status = error instanceof Error ? error.message : String(error);
        playMenuCue("deny");
      }
    },

    dismissConflict() {
      this.closeConflict?.();
      this.closeConflict = null;
      this.conflict = null;
    },

    confirmConflict() {
      const pending = this.conflict;
      if (!pending || !this.isCurrent(pending) ||
        conflictForBinding(pending.slot, pending.control, pending.binding) !== pending.owner) return this.cancelConflict();
      this.dismissConflict();
      this.apply(pending);
    },

    cancelConflict() {
      this.dismissConflict();
      this.status = "Rebinding cancelled.";
      playMenuCue("back");
    },

    reset(gamepadOnly: boolean) {
      try {
        if (gamepadOnly) resetGamepadBindings();
        else resetBindings(this.slot);
        this.status = gamepadOnly ? "Gamepad bindings restored to defaults." : "Bindings restored to defaults.";
        playMenuCue("confirm");
      } catch (error) {
        this.status = error instanceof Error ? error.message : String(error);
        playMenuCue("deny");
      }
    },

    async retrySaving() {
      try { await saves.flush(); } catch { /* Shown by save status. */ }
    },

    exportJson() {
      const filename = `control-mappings-p${this.slot + 1}.json`;
      const json = JSON.stringify(exportMapping(this.slot), null, 2);
      const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.status = `Exported ${filename}.`;
      playMenuCue("confirm");
    },
  },
});
</script>

<style scoped>
.slot-controls { display: flex; flex-wrap: wrap; gap: .8rem; color: #f2f5f8; }
.slot-controls label { display: flex; align-items: center; gap: .45rem; }
.slot-controls select { max-width: min(60vw, 28rem); }
.mapper {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 1.25rem 1rem;
  box-sizing: border-box;
  overflow-y: auto;
  background-color: #0b0e14;
  background-image: linear-gradient(rgba(11, 14, 20, 0.65), rgba(11, 14, 20, 0.8)),
    url("../../assets/ui/textures/artwork/crowd-1.png");
  background-size: cover;
  background-position: center;
  color: #f2f5f8;
  font-family: var(--vpg-font-body);
}

.mapper__title {
  margin: 0 0 0.35rem;
  font-family: var(--vpg-font-display);
  font-size: clamp(1.6rem, 4vw, 2.4rem);
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.mapper__hint {
  margin: 0 0 1.25rem;
  font-size: 0.82rem;
  opacity: 0.7;
}

.rows {
  width: min(100%, 34rem);
  margin: 0;
  padding: 0;
  list-style: none;
}

/*
 * The rows share the menu's type and highlight, but not its 34px scale: this
 * is a 21-row table with a second column, so it is sized to stay readable
 * rather than to match the menu item size token.
 */
.row {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.5rem 0.9rem;
  border-left: 3px solid transparent;
  color: var(--vpg-item-color-idle);
  font-family: var(--vpg-font-menu-item);
  font-weight: 700;
  letter-spacing: 0.02em;
  -webkit-text-stroke-width: 0.5px;
  -webkit-text-stroke-color: var(--vpg-item-stroke);
  text-transform: uppercase;
  cursor: pointer;
  transition: -webkit-text-fill-color var(--vpg-state-transition),
    -webkit-text-stroke-width var(--vpg-state-transition);
}

.row--action {
  margin-top: 0.2rem;
  opacity: 0.85;
}

.row--active,
.row:hover {
  border-left-color: var(--vpg-item-color-active);
  background: rgba(242, 143, 61, 0.12);
  -webkit-text-fill-color: var(--vpg-item-color-active);
  -webkit-text-stroke-width: 1px;
  animation: glowPulse 1s ease-in-out infinite;
}

/* Listening beats active: the row is waiting on a keypress, not merely
   selected, and must not read the same as the rest. */
.row--listening,
.row--listening:hover {
  border-left-color: #6ea8ff;
  background: rgba(110, 168, 255, 0.16);
  -webkit-text-fill-color: #cfe0ff;
  animation: none;
}

.row__key {
  opacity: 0.75;
  font-variant-numeric: tabular-nums;
}

.mapper__status {
  margin-top: 1rem;
  font-size: 0.82rem;
  color: var(--vpg-item-color-active);
}

.modal {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(6, 8, 12, 0.8);
}

.modal__box {
  width: min(90%, 26rem);
  padding: 1.5rem;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 0.5rem;
  background: #141a24;
}

.modal__text {
  margin: 0 0 0.6rem;
  font-family: var(--vpg-font-body);
  font-size: 1.15rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.modal__detail {
  margin: 0 0 1.2rem;
  font-size: 0.85rem;
  line-height: 1.5;
  opacity: 0.8;
}

.modal__actions {
  display: flex;
  gap: 0.75rem;
}

.modal__button {
  flex: 1;
  padding: 0.5rem;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 0.3rem;
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.modal__button:hover {
  background: rgba(255, 255, 255, 0.18);
}

.mapper__layout { width: min(100%, 76rem); display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(20rem, 1fr); gap: 2rem; align-items: start; }
.controller-panel { min-width: 0; }
.controller { position: relative; width: min(100%, 32rem); margin: auto; aspect-ratio: 1; }
.controller__body { width: 100%; height: 100%; display: block; pointer-events: none; }
.controller__target { position: absolute; transform: translate(-50%, -50%); border: 2px solid transparent; border-radius: 30%; background: transparent; padding: 0; cursor: pointer; }
.controller__target:hover, .controller__target:focus-visible, .controller__target--active { border-color: #ffc83d; background: #ffc83d33; box-shadow: 0 0 16px #ffc83d66; outline: none; }
.controller__target--listening { border-color: #6ea8ff; background: #6ea8ff55; box-shadow: 0 0 18px #6ea8ff88; }
.controller__target--rear { background: #141a24; border-color: #ffffff30; display: flex; align-items: center; justify-content: center; gap: .25rem; color: inherit; }
.controller__target--rear img { width: 55%; height: 90%; object-fit: contain; }
.controller__direction { color: #ffc83d; font-size: clamp(.8rem, 2vw, 1.5rem); text-shadow: 0 1px 3px #000; }
.controller__rear-key { font-size: clamp(.6rem, 1vw, .9rem); }
.controller-panel__caption, .controller-panel__save { text-align: center; color: #aab4c4; font-size: .75rem; }
.selection { display: flex; align-items: center; gap: 1rem; padding: .75rem 1rem; border: 1px solid #6ea8ff44; border-radius: .5rem; background: #141a24; }
.selection img { width: 3rem; height: 3rem; }
.selection strong { color: #ffc83d; }
.selection p { margin: .3rem 0 0; }
.rows { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .35rem; width: 100%; }
.rows li { min-width: 0; }
.rows li:nth-last-child(-n+3) { grid-column: 1 / -1; }
.row { width: 100%; min-height: 2.6rem; align-items: center; gap: .4rem; padding: .35rem .45rem; border: 1px solid #ffffff18; border-left: 3px solid transparent; border-radius: .3rem; background: #141a24; text-align: left; font-size: .72rem; }
.row__icon { width: 2rem; height: 2rem; object-fit: contain; flex-shrink: 0; }
.row__label { flex: 1; }
.row__key { max-width: 45%; color: #cfdaea; text-align: right; overflow-wrap: anywhere; }
.row:focus-visible { outline: 2px solid #ffc83d; outline-offset: 2px; }
.row--action { justify-content: center; min-height: 2.3rem; }
.mapper__hint { text-align: center; line-height: 1.8; }
.mapper__status { min-height: 1.2rem; text-align: center; }
.modal { z-index: 2; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (max-width: 760px) {
  .mapper__layout { grid-template-columns: 1fr; gap: 1rem; max-width: 36rem; }
  .mapper { padding: 1rem; }
  .row { font-size: .8rem; }
  .controller__rear-key { font-size: .7rem; }
}

kbd {
  display: inline-block;
  min-width: 1.3rem;
  padding: 0.05rem 0.3rem;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-bottom-width: 2px;
  border-radius: 0.25rem;
  background: rgba(255, 255, 255, 0.1);
  font-size: 0.75rem;
  text-align: center;
}
</style>
