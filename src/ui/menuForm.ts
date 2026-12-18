import { onMounted, onBeforeUnmount, type Ref } from "vue";
import { menuDirection } from "@/game/VirtualController";
import { inputRouter, type DeviceChoice, type DeviceSnapshot, type MenuListener } from "@/game/InputRouter";
import type { PlayerSlot } from "@/data/controls";
import { nextSpatialElement } from "./spatialNavigation";

export function assignedDeviceValue(snapshot: DeviceSnapshot, slot: PlayerSlot): string {
  const status = snapshot.slots[slot];
  if (status.state !== "connected") return status.state;
  return status.device.kind === "keyboard-mouse" ? "keyboard-mouse" : String(status.device.generation);
}

export function deviceOptions(snapshot: DeviceSnapshot, slot: PlayerSlot) {
  const status = snapshot.slots[slot];
  const options: { value: string; label: string; device: DeviceChoice | null; disabled?: boolean }[] = [
    slot === 0
      ? { value: "keyboard-mouse", label: "Keyboard & Mouse", device: { kind: "keyboard-mouse" } }
      : { value: "unassigned", label: "Unassigned", device: null },
  ];
  if (status.state === "disconnected") {
    options.push({ value: "disconnected", label: `Disconnected · ${status.label}`, device: null, disabled: true });
  }
  for (const { device, label, owner, standard } of snapshot.gamepads) {
    const rejoin = status.state === "disconnected" && owner === slot;
    const assigned = owner !== null && owner !== slot ? ` · assigned to P${owner + 1}` : "";
    const layout = standard ? "" : " · non-standard layout";
    options.push({ value: String(device.generation), label: `${rejoin ? "Rejoin · " : ""}${label}${assigned}${layout}`, device });
  }
  return options;
}

export function selectDeviceValue(snapshot: DeviceSnapshot, slot: PlayerSlot, value: string): string {
  const option = deviceOptions(snapshot, slot).find(choice => choice.value === value);
  if (option && !option.disabled) {
    const result = inputRouter.assignDevice(slot, option.device);
    if (result.ok) return "";
    return result.message;
  }
  return "That device is unavailable.";
}

export function selectDevice(snapshot: DeviceSnapshot, slot: PlayerSlot, select: HTMLSelectElement): string {
  const message = selectDeviceValue(snapshot, slot, select.value);
  if (message) select.value = assignedDeviceValue(snapshot, slot);
  return message;
}

/** Step one enabled `<option>` in a `<select>` element and emit a change event when updated. */
export function stepSelectOption(select: HTMLSelectElement, delta: -1 | 1, wrap = false): boolean {
  const options = Array.from(select.options);
  const available = (option: HTMLOptionElement) => !option.disabled && !option.closest("optgroup:disabled");
  const selected = select.selectedIndex;
  let next = delta > 0 || selected === -1
    ? options.findIndex((option, index) => index > selected && available(option))
    : options.findLastIndex((option, index) => index < selected && available(option));
  if (next < 0 && wrap) {
    next = delta > 0 ? options.findIndex(available) : options.findLastIndex(available);
  }
  if (next >= 0) {
    if (next === selected) return false;
    select.selectedIndex = next;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  if (!options[selected] || !available(options[selected])) return false;
  return false;
}

/** Native forms retain mouse/Tab support while using the game's mapped pad inputs. */
export function useMenuForm(root: Ref<HTMLElement | null>, back: () => void): void {
  let typing = false;
  let mappedFocus = false;
  let cursor: HTMLElement | undefined;
  let editingSelect: HTMLSelectElement | null = null;
  let stop: (() => void) | undefined;
  const fields = () => [...(root.value?.querySelectorAll<HTMLElement>("button, input:not([type=file]), select") ?? [])]
    .filter(element => element.offsetParent !== null);
  const textField = (element: EventTarget | null): element is HTMLInputElement =>
    element instanceof HTMLInputElement && element.type === "text";
  const stopSelectEditing = () => {
    if (!editingSelect) return;
    delete editingSelect.dataset.menuEditing;
    editingSelect = null;
  };
  const focus = (event: Event) => {
    const field = event.target as HTMLElement;
    if (fields().includes(field)) cursor = field;
    if (editingSelect && field !== editingSelect) stopSelectEditing();
    if (!mappedFocus) typing = textField(event.target);
  };
  const pointer = (event: Event) => {
    typing = textField(event.target);
    if (editingSelect) stopSelectEditing();
  };
  const focusFromMenu = (field?: HTMLElement) => {
    if (!field) return;
    cursor = field;
    mappedFocus = true;
    field.focus({ preventScroll: true });
    mappedFocus = false;
  };
  const input: MenuListener = ({ input: value }) => {
    const all = fields();
    const enabled = all.filter(field => !field.matches(":disabled"));
    const focused = document.activeElement as HTMLElement;
    if (all.includes(focused)) cursor = focused;
    if (typing && textField(focused) && enabled.includes(focused)) {
      if (value !== "b") return false;
      typing = false;
      focused.blur();
      return true;
    }
    if (editingSelect && editingSelect === focused && enabled.includes(editingSelect)) {
      if (value === "a" || value === "b") {
        stopSelectEditing();
        return true;
      }
      const dir = menuDirection(value);
      if (dir) {
        stepSelectOption(editingSelect, dir === "left" || dir === "up" ? -1 : 1);
        return true;
      }
      return false;
    }
    if (editingSelect) stopSelectEditing();
    if (value === "b") { back(); return true; }
    const dir = menuDirection(value);
    if (dir && enabled.length) {
      const current = cursor && enabled.includes(cursor) ? cursor : null;
      const next = nextSpatialElement(enabled, current, dir, { wrapVertical: true });
      if (next) {
        focusFromMenu(next);
        next.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      return true;
    }
    const field = cursor && all.includes(cursor) ? cursor : enabled[0];
    if (!field || !enabled.includes(field)) return false;
    if (value === "a") {
      focusFromMenu(field);
      if (field instanceof HTMLSelectElement) {
        editingSelect = field;
        field.dataset.menuEditing = "true";
      } else if (field instanceof HTMLInputElement && field.type === "text") {
        typing = true;
        field.select();
      } else if (field instanceof HTMLButtonElement || (field instanceof HTMLInputElement && field.type === "checkbox")) {
        field.click();
      } else {
        return false;
      }
      return true;
    }
    return false;
  };
  onMounted(() => {
    root.value?.addEventListener("focusin", focus);
    root.value?.addEventListener("pointerdown", pointer);
    stop = inputRouter.openMenu(input);
    focusFromMenu(fields().find(field => !field.matches(":disabled")));
  });
  onBeforeUnmount(() => {
    stopSelectEditing();
    root.value?.removeEventListener("focusin", focus);
    root.value?.removeEventListener("pointerdown", pointer);
    stop?.();
  });
}
