import { onMounted, onBeforeUnmount, type Ref } from "vue";
import { isMenuDown, isMenuUp } from "@/game/VirtualController";
import { inputRouter, type DeviceChoice, type DeviceSnapshot, type MenuListener } from "@/game/InputRouter";
import type { PlayerSlot } from "@/data/controls";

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

export function selectDevice(snapshot: DeviceSnapshot, slot: PlayerSlot, select: HTMLSelectElement): string {
  const option = deviceOptions(snapshot, slot).find(choice => choice.value === select.value);
  if (option && !option.disabled) {
    const result = inputRouter.assignDevice(slot, option.device);
    if (result.ok) return "";
    select.value = assignedDeviceValue(snapshot, slot);
    return result.message;
  }
  select.value = assignedDeviceValue(snapshot, slot);
  return "That device is unavailable.";
}

/** Native forms retain mouse/Tab support while using the game's mapped pad inputs. */
export function useMenuForm(root: Ref<HTMLElement | null>, back: () => void): void {
  let typing = false;
  let mappedFocus = false;
  let index = 0;
  let stop: (() => void) | undefined;
  const fields = () => [...(root.value?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled):not([type=file]), select:not(:disabled)") ?? [])].filter(element => element.offsetParent !== null);
  const textField = (element: EventTarget | null): element is HTMLInputElement =>
    element instanceof HTMLInputElement && element.type === "text";
  const focus = (event: Event) => {
    const i = fields().indexOf(event.target as HTMLElement);
    if (i >= 0) index = i;
    if (!mappedFocus) typing = textField(event.target);
  };
  const pointer = (event: Event) => { typing = textField(event.target); };
  const focusFromMenu = (field?: HTMLElement) => {
    mappedFocus = true;
    field?.focus();
    mappedFocus = false;
  };
  const input: MenuListener = ({ input: value }) => {
    const all = fields();
    const focused = document.activeElement as HTMLElement;
    const i = all.indexOf(focused);
    if (i >= 0) index = i;
    if (typing && textField(focused)) {
      if (value !== "b") return false;
      typing = false;
      focused.blur();
      return true;
    }
    if (value === "b") { back(); return true; }
    if ((isMenuUp(value) || isMenuDown(value)) && all.length) {
      index = (index + (isMenuDown(value) ? 1 : -1) + all.length) % all.length;
      focusFromMenu(all[index]);
      return true;
    }
    const field = all[index];
    if (!field) return false;
    if (value === "a") {
      focusFromMenu(field);
      if (field instanceof HTMLInputElement && field.type === "text") { typing = true; field.select(); }
      else if (field instanceof HTMLButtonElement || field instanceof HTMLInputElement && field.type === "checkbox") field.click();
      else return false;
      return true;
    }
    const left = value === "left" || value === "stickLeft";
    const right = value === "right" || value === "stickRight";
    if ((left || right) && field instanceof HTMLSelectElement) {
      field.selectedIndex = Math.max(0, Math.min(field.options.length - 1, field.selectedIndex + (right ? 1 : -1)));
      field.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }
    return false;
  };
  onMounted(() => {
    root.value?.addEventListener("focusin", focus);
    root.value?.addEventListener("pointerdown", pointer);
    stop = inputRouter.openMenu(input);
    focusFromMenu(fields()[0]);
  });
  onBeforeUnmount(() => {
    root.value?.removeEventListener("focusin", focus);
    root.value?.removeEventListener("pointerdown", pointer);
    stop?.();
  });
}
