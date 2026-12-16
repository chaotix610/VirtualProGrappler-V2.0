<!-- Vue presentation module. Teaching focus: how reactive screen state calls domain stores and presents results without owning gameplay rules. File: src/ui/ControlMapper.vue -->
<template>
  <ConfigScreenShell aria-label="Controls" screen-class="mapper">
    <ConfigBreadcrumbHeader
      top="COMMISSIONER"
      second="Controls"
      back-label="Back to Commissioner"
      :back-disabled="!!conflict"
      @back="exitMapper"
    />

    <div class="mapper__body">
      <div class="mapper__layout">
        <!-- Left: Fixed lavender-bordered purple perspective showcase booth for the interactive N64 pad -->
        <section class="controller-panel" aria-label="Interactive Nintendo 64 controller">
          <div class="controller-booth">
            <PurpleGridBooth :center-x="500" />
            <div class="controller">
              <img class="controller__body" :src="controllerImage" alt="Nintendo 64 controller" />
              <button
                v-for="target in targets"
                :key="target.control"
                type="button"
                class="controller__target"
                :class="{
                  'controller__target--active': cursor >= 0 && selectedControl === target.control,
                  'controller__target--listening': listeningFor === target.control,
                  'controller__target--rear': target.rear,
                }"
                :style="{ left: target.x + '%', top: target.y + '%', width: target.width + '%', height: target.height + '%' }"
                :aria-label="`${label(target.control)}: ${keyLabel(target.control)}. Click to rebind.`"
                :title="`${label(target.control)} · ${keyLabel(target.control)}`"
                :disabled="!!conflict"
                :data-mapper-nav="`controller:${target.control}`"
                @focus="selectControl(target.control)"
                @click="activateControl(target.control)"
              >
                <img v-if="target.rear" :src="icon(target.control)" alt="" />
                <span v-if="target.rear" class="controller__rear-key">{{ keyLabel(target.control) }}</span>
                <span v-else-if="target.control.startsWith('controlStick')" class="controller__direction" aria-hidden="true">{{ direction(target.control) }}</span>
                <span v-else class="sr-only">{{ label(target.control) }}</span>
              </button>
            </div>
            <p class="controller-panel__caption">L / R SHOULDER BUTTONS &middot; Z REAR TRIGGER</p>
          </div>

          <div class="selection" aria-live="polite">
            <img :src="icon(selectedControl)" alt="" />
            <div>
              <strong>{{ label(selectedControl) }}</strong>
              <p>{{ listeningFor ? "Waiting for input…" : keyLabel(selectedControl) }}</p>
            </div>
          </div>
        </section>

        <!-- Right: Scrollable instructions, 2-column Configuration Menu bars, and status -->
        <div class="mapper__content">
          <div class="slot-controls">
            <label>Player slot
              <select ref="slotPicker" :value="slot" :disabled="!!conflict" @change="changeSlot" @focus="selectRow(-2)" data-capture-cancel>
                <option v-for="player in playerSlots" :key="player" :value="player">P{{ player + 1 }}</option>
              </select>
            </label>
            <label>Assigned Device
              <select ref="devicePicker" :value="assignedDeviceValue(snapshot, slot)" :disabled="!!conflict" @change="changeDevice" @focus="selectRow(-1)" data-capture-cancel>
                <option v-for="option in choices" :key="option.value" :value="option.value" :disabled="option.disabled">{{ option.label }}</option>
              </select>
            </label>
          </div>
          <p v-if="!snapshot.gamepads.length" class="mapper__hint">Press a button on your gamepad to show it here.</p>
          <p v-else-if="nonStandard" class="mapper__hint">The preset targets Standard Gamepads. You can rebind this device using its raw buttons and axes.</p>
          <div class="mapper__banner" :class="{ 'mapper__banner--listening': listeningFor && !conflict }">
            <p class="mapper__hint">
              <template v-if="listeningFor">
                Press or click an input for <strong>{{ label(listeningFor) }}</strong>.
                {{ gamepadAssigned ? 'Use the assigned gamepad. Escape cancels.' : 'Use Keyboard & Mouse or click Cancel rebinding.' }}
              </template>
              <template v-else>Bindings save automatically.</template>
            </p>
            <ConfigMenuBar
              v-if="listeningFor && !conflict"
              data-capture-cancel
              variant="category"
              class="mapper__cancel"
              @click="cancelListening"
            >
              Cancel rebinding
            </ConfigMenuBar>
          </div>

          <p v-if="status" class="mapper__status" role="status">{{ status }}</p>
          <p v-if="saves.status.unsaved" class="mapper__status">Changes waiting to save.</p>
          <p v-if="saves.status.error" class="mapper__status" role="alert">
            {{ saves.status.error }} <ConfigMenuBar variant="category" @click="retrySaving">Retry saving</ConfigMenuBar>
          </p>

          <ul class="rows" aria-label="Controller bindings and actions">
            <li v-for="(row, index) in rows" :key="row.key" :class="{ 'row-item--action': row.kind === 'action' }">
              <ConfigMenuBar
                :variant="row.kind === 'binding' ? 'value' : 'category'"
                class="row"
                :class="{ 'row--active': focusArea === 'bindings' && index === cursor }"
                :active="focusArea === 'bindings' && index === cursor"
                :typing="row.kind === 'binding' && listeningFor === row.control"
                :danger="row.kind === 'action' && (row.action === 'reset' || row.action === 'reset-gamepad')"
                :accent-left="row.kind === 'action' && row.action === 'export'"
                :disabled="!!conflict"
                :data-mapper-nav="`bindings:${row.key}`"
                @focus="selectRow(index)"
                @click="activateRow(index)"
              >
                <img v-if="row.kind === 'binding'" class="row__icon" :src="icon(row.control)" alt="" />
                <span class="row__label">{{ row.label }}</span>
                <span v-if="row.kind === 'binding'" class="row__key">
                  {{ listeningFor === row.control ? "Waiting for input…" : keyLabel(row.control) }}
                </span>
              </ConfigMenuBar>
            </li>
          </ul>
        </div>
      </div>
    </div>

    <ConfigControllerBar :hints="controllerHints" />

    <!-- Conflict confirmation modal (cyber-HUD dialog frame). -->
    <div v-if="conflict" class="modal">
      <div class="modal__box" role="dialog" aria-modal="true" aria-label="Replace existing binding?">
        <MatchHudDialogFrame variant="hud">
          <p class="modal__text">Replace existing binding?</p>
          <p class="modal__detail">
            On P{{ conflict.slot + 1 }}, <strong>{{ friendlyKey(conflict.binding) }}</strong> is bound to
            <strong>{{ label(conflict.owner) }}</strong>. Move it to <strong>{{ label(conflict.control) }}</strong>?
            <template v-if="ownerWouldBeUnbound">{{ label(conflict.owner) }} will become unbound.</template>
          </p>
          <div class="modal__actions">
            <ConfigMenuBar data-replace-binding variant="category" active @click="confirmConflict">
              Replace
            </ConfigMenuBar>
            <ConfigMenuBar variant="category" @click="cancelConflict">
              Cancel
            </ConfigMenuBar>
          </div>
        </MatchHudDialogFrame>
      </div>
    </div>
  </ConfigScreenShell>
</template>

<script lang="ts">
import { defineComponent, markRaw } from "vue";
import {
  PAD_CONTROLS, PAD_CONTROL_LABELS, PLAYER_SLOTS, type PadControl, type PlayerSlot,
  bindInput, conflictForBinding, describeBinding, exportMapping, isGamepadBinding, keysForControl,
  mappingRevision, resetBindings, resetGamepadBindings, subscribeMappings,
} from "@/data/controls";
import { eventCode, menuDirection, type VirtualInput } from "@/game/VirtualController";
import { inputRouter, type CaptureEnd, type DeviceChoice } from "@/game/InputRouter";
import { saves } from "@/data/save/runtime";
import { assignedDeviceValue, deviceOptions, selectDevice, stepSelectOption } from "./menuForm";
import { playMenuCue } from "@/audio/menuAudio";

import { requireAsset } from "@/data/assets";
import { loadControllerIcons, type ControllerHintItem } from "./controllerIcons";
import {
  ConfigBreadcrumbHeader, ConfigControllerBar, ConfigMenuBar, ConfigScreenShell, PurpleGridBooth,
} from "./configuration-menus";
import MatchHudDialogFrame from "./combat/MatchHudDialogFrame.vue";
import { nextSpatialElement, type NavigationDirection } from "./spatialNavigation";

const controllerImage = requireAsset("assets/ui/textures/controller/n64-controller.svg");
const controllerIcons = loadControllerIcons();
const CONTROLLER_HINTS: readonly ControllerHintItem[] = [
  { icons: ["dPad"], label: "Move" },
  { icons: ["a"], label: "Select / edit" },
  { icons: ["b"], label: "Back" },
];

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
  components: { ConfigBreadcrumbHeader, ConfigControllerBar, ConfigMenuBar, ConfigScreenShell, PurpleGridBooth, MatchHudDialogFrame },
  emits: ["back"],

  data() {
    return {
      controllerImage, targets, playerSlots: PLAYER_SLOTS, saves: markRaw(saves),
      slot: 0 as PlayerSlot,
      snapshot: inputRouter.devices(),
      cursor: 0,
      focusArea: "bindings" as "bindings" | "controller",
      controllerHints: CONTROLLER_HINTS,
      listeningFor: null as PadControl | null,
      conflict: null as Conflict | null,
      editingSelect: null as HTMLSelectElement | null,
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
    navigationId(): string {
      return `${this.focusArea}:${this.rows[this.cursor]?.key ?? ""}`;
    },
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
    (this.$el as HTMLElement).addEventListener("pointerdown", this.clearEditingSelect);
  },

  beforeUnmount() {
    this.clearEditingSelect();
    this.closeCapture?.();
    this.closeConflict?.();
    this.closeMenu?.();
    this.stopDevices?.();
    this.stopMappings?.();
    window.removeEventListener("keydown", this.onNativeEscape);
    (this.$el as HTMLElement | undefined)?.removeEventListener("pointerdown", this.clearEditingSelect);
  },

  methods: {
    assignedDeviceValue,

    icon(control: PadControl): string {
      if (control.startsWith("dpad")) return controllerIcons.dPad.src;
      if (control.startsWith("controlStick")) return controllerIcons.stick.src;
      if (control.startsWith("c")) return controllerIcons.c.src;
      return controllerIcons[control as "a" | "b" | "l" | "r" | "z" | "start"].src;
    },

    exitMapper() {
      if (this.conflict) return;
      if (this.listeningFor) return this.cancelListening();
      playMenuCue("back");
      this.$emit("back");
    },

    direction(control: PadControl): string {
      if (control.endsWith("Up")) return "↑";
      if (control.endsWith("Down")) return "↓";
      if (control.endsWith("Left")) return "←";
      return "→";
    },

    clearEditingSelect() {
      if (!this.editingSelect) return;
      delete this.editingSelect.dataset.menuEditing;
      this.editingSelect = null;
    },

    selectRow(index: number) {
      const target = index === -2 ? this.$refs.slotPicker : index === -1 ? this.$refs.devicePicker : null;
      if (this.editingSelect && this.editingSelect !== target) this.clearEditingSelect();
      this.cursor = index;
      this.focusArea = "bindings";
    },

    selectControl(control: PadControl) {
      this.clearEditingSelect();
      this.cursor = this.rows.findIndex(row => row.key === control);
      this.focusArea = "controller";
    },

    activateRow(index: number) {
      this.selectRow(index);
      this.activate(index);
    },

    activateControl(control: PadControl) {
      this.selectControl(control);
      this.activate(this.cursor);
    },

    focusSelection() {
      const root = this.$el as HTMLElement;
      const target = root.querySelector<HTMLElement>(`[data-mapper-nav="${this.navigationId}"]`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest", inline: "nearest" });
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
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (this.editingSelect && this.editingSelect === active) {
        if (input === "a" || input === "b") {
          this.clearEditingSelect();
          playMenuCue(input === "b" ? "back" : "toggle");
          return true;
        }
        const dir = menuDirection(input);
        if (dir) {
          if (stepSelectOption(this.editingSelect, dir === "left" || dir === "up" ? -1 : 1, true)) playMenuCue("move");
          return true;
        }
        return false;
      }
      this.clearEditingSelect();
      if (input === "b") {
        this.exitMapper();
        return true;
      }
      if (input === "a") {
        if (this.cursor < 0) {
          const picker = (this.cursor === -2 ? this.$refs.slotPicker : this.$refs.devicePicker) as HTMLSelectElement | undefined;
          if (!picker) return false;
          picker.focus({ preventScroll: true });
          this.editingSelect = picker;
          picker.dataset.menuEditing = "true";
          playMenuCue("toggle");
          return true;
        }
        this.activate(this.cursor);
        return true;
      }
      const dir = menuDirection(input);
      if (dir) {
        this.move(dir);
        return true;
      }
      return false;
    },

    move(direction: NavigationDirection) {
      const root = this.$el as HTMLElement;
      const vertical = direction === "up" || direction === "down";
      const controllerTargets = Array.from(root.querySelectorAll<HTMLElement>('[data-mapper-nav^="controller:"]'));
      const slotPicker = this.$refs.slotPicker as HTMLElement | undefined;
      const devicePicker = this.$refs.devicePicker as HTMLElement | undefined;
      const bindingTargets = Array.from(root.querySelectorAll<HTMLElement>('[data-mapper-nav^="bindings:"]'));
      const headerTargets = [slotPicker, devicePicker].filter((el): el is HTMLElement => Boolean(el));
      const allTargets = [...controllerTargets, ...headerTargets, ...bindingTargets];

      const current = this.cursor === -2
        ? slotPicker
        : this.cursor === -1
          ? devicePicker
          : root.querySelector<HTMLElement>(`[data-mapper-nav="${this.navigationId}"]`);

      const pool = this.focusArea === "controller"
        ? (vertical ? controllerTargets : allTargets)
        : (vertical ? [...headerTargets, ...bindingTargets] : allTargets);
      const next = nextSpatialElement(pool, current ?? null, direction, { wrapVertical: this.focusArea === "bindings" });
      if (next && next !== current) this.focusTarget(next);
    },

    moveTo(index: number) {
      const target = index === -2 ? this.$refs.slotPicker
        : index === -1 ? this.$refs.devicePicker
        : this.$el.querySelectorAll(".rows .row")[index];
      this.focusTarget(target as HTMLElement | undefined);
    },

    focusTarget(target?: HTMLElement) {
      if (!target) return;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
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
        return this.exitMapper();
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

    cancelListening() {
      this.endCapture("cancel");
      void this.$nextTick(this.focusSelection);
    },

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
      this.clearEditingSelect();
      this.conflict = Object.freeze({ ...candidate, owner });
      this.closeConflict = inputRouter.openMenu(({ input, event }) => {
        if (event instanceof KeyboardEvent && event.repeat) return false;
        if (input === "b" || event instanceof KeyboardEvent && eventCode(event) === "Escape") {
          this.cancelConflict();
          return true;
        }
        const buttons = Array.from((this.$el as HTMLElement).querySelectorAll<HTMLButtonElement>(".modal__actions button"));
        const dir = menuDirection(input);
        if (dir) {
          const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          const next = nextSpatialElement(buttons, active, dir, { wrapVertical: false });
          if (next && next !== active) {
            next.focus({ preventScroll: true });
            playMenuCue("move");
          }
          return true;
        }
        if (input === "a") {
          const active = document.activeElement;
          if (active instanceof HTMLButtonElement && buttons.includes(active)) active.click();
          else this.confirmConflict();
          return true;
        }
        return false;
      });
      void this.$nextTick(() => {
        (this.$el as HTMLElement).querySelector<HTMLButtonElement>("[data-replace-binding]")?.focus();
      });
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
      void this.$nextTick(this.focusSelection);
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
.mapper__body {
  position: absolute;
  top: var(--vpg-cfg-header-height);
  left: 0;
  right: 0;
  bottom: var(--vpg-cfg-footer-height);
  z-index: 6;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0.2rem 2.2rem 1rem;
  overflow: hidden;
  scrollbar-color: var(--vpg-cfg-frame-border) rgba(15, 22, 46, 0.55);
}

.mapper__layout {
  width: min(100%, 76rem);
  display: grid;
  grid-template-columns: minmax(18.5rem, 0.96fr) minmax(24rem, 1.32fr);
  height: 100%;
  gap: 1.55rem;
  align-items: start;
}

.mapper__content {
  min-width: 0;
  max-height: 100%;
  overflow: auto;
  scrollbar-color: var(--vpg-cfg-frame-border) transparent;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0 0.35rem 0.75rem 0.25rem;
}

.mapper__banner {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.mapper__banner--listening {
  position: sticky;
  top: 0;
  z-index: 10;
  padding: 0.2rem 0;
  background: rgba(7, 9, 20, 0.92);
}

.mapper__hint {
  margin: 0;
  padding: 0.32rem 0.68rem;
  background: var(--vpg-cfg-panel-bg);
  border-left: 3px solid var(--vpg-cfg-accent-lime);
  color: #dbe8ff;
  font-family: var(--vpg-font-pixel);
  font-size: 0.84rem;
  letter-spacing: 0.06em;
  line-height: 1.4;
}

.mapper__banner .mapper__hint {
  flex: 1 1 16rem;
}

.mapper__hint strong {
  color: var(--vpg-cfg-accent-lime);
  font-weight: 400;
}

.mapper__cancel {
  width: auto;
  min-width: 11.5rem;
}

/* ----------------------------------------------------------- Left: Fixed purple wireframe N64 showcase */

.controller-panel {
  position: sticky;
  top: 0;
  align-self: start;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.controller-booth {
  position: relative;
  overflow: hidden;
  padding: 0.7rem 0.85rem 0.48rem;
  border: 7px solid var(--vpg-cfg-frame-border);
  box-shadow: 0 0 28px var(--vpg-cfg-frame-glow), inset 0 0 24px rgba(18, 4, 42, 0.55);
}

.controller {
  position: relative;
  z-index: 2;
  width: min(100%, 23.5rem, calc(100vh - 16.5rem));
  margin: 0 auto;
  aspect-ratio: 1;
}

.controller__body {
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
  filter: drop-shadow(0 8px 18px rgba(6, 2, 18, 0.75));
}

.controller__target {
  position: absolute;
  transform: translate(-50%, -50%);
  border: 2px solid transparent;
  border-radius: 30%;
  background: transparent;
  padding: 0;
  cursor: pointer;
  color: var(--vpg-cfg-text);
  font-family: var(--vpg-font-pixel);
  transition: border-color 90ms ease, background 90ms ease, box-shadow 90ms ease;
}

.controller__target--rear {
  border-radius: 0;
  background: var(--vpg-cfg-bar-idle);
  border: 1px solid rgba(204, 168, 255, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  padding: 0 0.25rem;
}

.controller__target:hover,
.controller__target:focus-visible,
.controller__target--active {
  border-color: var(--vpg-cfg-accent-lime);
  background: rgba(204, 168, 255, 0.42);
  box-shadow: 0 0 18px rgba(204, 168, 255, 0.75);
  outline: none;
}

.controller__target--rear.controller__target--active,
.controller__target--rear:hover,
.controller__target--rear:focus-visible {
  background: var(--vpg-cfg-bar-active);
  color: var(--vpg-cfg-text-active);
  border-color: #ffffff;
}

.controller__target--listening,
.controller__target--listening:hover,
.controller__target--listening:focus-visible {
  border-color: #ffffff;
  background: var(--vpg-cfg-bar-typing);
  color: #071324;
  box-shadow: 0 0 20px rgba(124, 200, 255, 0.85);
}

.controller__target--rear img {
  width: 50%;
  height: 80%;
  object-fit: contain;
}

.controller__direction {
  color: var(--vpg-cfg-accent-lime);
  font-size: clamp(0.85rem, 1.8vw, 1.4rem);
  text-shadow: 0 1px 4px #000000;
}

.controller__rear-key {
  font-size: clamp(0.65rem, 0.95vw, 0.88rem);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.controller-panel__caption {
  position: relative;
  z-index: 2;
  margin: 0.4rem 0 0;
  text-align: center;
  color: #dcc8ff;
  font-family: var(--vpg-font-pixel);
  font-size: 0.76rem;
  letter-spacing: 0.08em;
}

.selection {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 0.85rem;
  background: var(--vpg-cfg-panel-bg);
  border: 2px solid var(--vpg-cfg-frame-border);
  box-shadow: 0 0 16px rgba(176, 118, 255, 0.28);
}

.selection img {
  width: 2.25rem;
  height: 2.25rem;
  object-fit: contain;
}

.selection strong {
  display: block;
  color: var(--vpg-cfg-accent-lime);
  font-family: var(--vpg-font-pixel);
  font-size: 0.92rem;
  font-weight: 400;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.selection p {
  margin: 0.14rem 0 0;
  color: var(--vpg-cfg-text);
  font-family: var(--vpg-font-pixel);
  font-size: 0.84rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

/* ----------------------------------------------------------- Right: Configuration Menu Bar grid */

.rows {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.36rem 0.45rem;
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rows li {
  min-width: 0;
}

.rows .row-item--action {
  grid-column: 1 / -1;
}

.row {
  text-align: left;
  font-size: 0.9rem;
}

.row-item--action .row__label {
  text-align: center;
}

.row.game-bar--typing .row__key {
  color: inherit;
}

.row__icon {
  width: 1.6rem;
  height: 1.6rem;
  object-fit: contain;
  flex-shrink: 0;
}

.row__label {
  flex: 1;
  min-width: 0;
}

.row__key {
  max-width: 46%;
  color: #c8dcff;
  text-align: right;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.row--active .row__key,
.row:focus-visible .row__key,
.row--listening .row__key {
  color: inherit;
}

.mapper__status {
  width: 100%;
  margin: 0;
  padding: 0.36rem 0.7rem;
  background: rgba(12, 18, 40, 0.92);
  border-left: 3px solid var(--vpg-cfg-accent-lime);
  color: #d7f8b8;
  font-family: var(--vpg-font-pixel);
  font-size: 0.86rem;
  letter-spacing: 0.06em;
}

/* ----------------------------------------------------------- Conflict Dialog */

.modal {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: grid;
  place-items: center;
  background: rgba(4, 10, 14, 0.78);
  padding: 1rem;
}

.modal__box {
  width: min(94vw, 36rem);
  padding: 0;
  background: transparent;
  border: none;
  box-shadow: none;
}

.modal__detail {
  margin: 0 0 1.15rem;
  color: #d8ffff;
  font-size: 0.72rem;
  line-height: 1.65;
}

.modal__detail strong {
  color: #fafd71;
  font-weight: 400;
}

.modal__actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  padding: 0.25rem;
}

.modal__button {
  min-height: 2.5rem;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.slot-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.8fr);
  gap: 0.5rem;
}

.slot-controls label {
  display: grid;
  gap: 0.2rem;
  min-width: 0;
  padding: 0.4rem 0.6rem;
  background: var(--vpg-cfg-bar-idle);
  letter-spacing: 0.05em;
}

.slot-controls label:focus-within {
  color: var(--vpg-cfg-text-active);
  background: var(--vpg-cfg-bar-active);
}

.slot-controls select {
  width: 100%;
  min-width: 0;
  padding: 0.35rem 0.4rem;
  color: var(--vpg-cfg-text);
  font: inherit;
  border: 1px solid var(--vpg-cfg-frame-border);
  background: var(--vpg-cfg-modal-bg);
}

@media (max-width: 800px), (max-height: 560px) {
  .mapper__body { display: block; overflow: auto; padding: 0.2rem 0.85rem 0.75rem; }
  .mapper__layout { display: flex; flex-direction: column-reverse; height: auto; gap: 0.75rem; }
  .mapper__content, .controller-panel { width: 100%; }
  .mapper__content { overflow: visible; }
  .controller-panel { position: static; }
  .controller { width: min(100%, 21rem); }
}

@media (max-width: 440px) {
  .row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.12rem 0.32rem;
    padding-inline: 0.48rem;
    overflow-wrap: anywhere;
  }
  .row__icon { width: 1rem; height: 1rem; }
  .row__key { grid-column: 2; max-width: none; text-align: left; font-size: 0.78rem; }
  .row-item--action .row__label { grid-column: 1 / -1; }
  .slot-controls { grid-template-columns: 1fr; }
}
</style>
