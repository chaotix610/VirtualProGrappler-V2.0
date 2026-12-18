/**
 * Application data module. Teaching focus: how authored configuration is normalized into a small runtime API used by screens and game systems.
 * File: src/data/controls.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import gamepadJson from "#data/settings/gamepad-control-mappings.json";
import mappingJson from "#data/settings/control-mappings.json";

/**
 * Controller bindings.
 *
 * The move slots are written against an N64 pad, so the engine reasons in
 * those terms and this is the only place that knows about keyboard codes.
 *
 * Defaults come from data/settings/control-mappings.json. The player may
 * rebind on top of them in the control mapper. The save coordinator receives
 * snapshots; localStorage is retained only for legacy/standalone callers.
 * Saved bindings are merged *over* the defaults rather than
 * replacing them, so a control added to the JSON later still arrives bound
 * for players who already have a save.
 */

/** Every control the slot definitions can reference. */
export type PadButton =
  | "a"
  | "b"
  | "z"
  | "l"
  | "r"
  | "start"
  | "cUp"
  | "cDown"
  | "cLeft"
  | "cRight";

export type PadDirection =
  | "dpadUp"
  | "dpadDown"
  | "dpadLeft"
  | "dpadRight"
  | "controlStickUp"
  | "controlStickDown"
  | "controlStickLeft"
  | "controlStickRight";

export type PadControl = PadButton | PadDirection;

export type InputBinding = string;

export type PlayerSlot = 0 | 1 | 2 | 3;
export const PLAYER_SLOTS = [0, 1, 2, 3] as const;
export type PlayerControlMappings = Record<PlayerSlot, ControlMapping>;

export interface ControlMapping {
  $schema?: string;
  version: string;
  profile: string;
  bindings: Record<PadControl, InputBinding[]>;
}

/** Canonical control order, used by the mapper UI and by `unboundControls`. */
export const PAD_CONTROLS: readonly PadControl[] = [
  "dpadUp",
  "dpadDown",
  "dpadLeft",
  "dpadRight",
  "controlStickUp",
  "controlStickDown",
  "controlStickLeft",
  "controlStickRight",
  "cUp",
  "cDown",
  "cLeft",
  "cRight",
  "a",
  "b",
  "z",
  "start",
  "l",
  "r",
] as const;

/** Labels for the mapper rows. */
export const PAD_CONTROL_LABELS: Record<PadControl, string> = {
  dpadUp: "D-Pad Up",
  dpadDown: "D-Pad Down",
  dpadLeft: "D-Pad Left",
  dpadRight: "D-Pad Right",
  controlStickUp: "Control Stick Up",
  controlStickDown: "Control Stick Down",
  controlStickLeft: "Control Stick Left",
  controlStickRight: "Control Stick Right",
  cUp: "C-Up",
  cDown: "C-Down",
  cLeft: "C-Left",
  cRight: "C-Right",
  a: "A",
  b: "B",
  z: "Z",
  start: "Start",
  l: "L",
  r: "R",
};

export const STORAGE_KEY = "vpg-control-mappings";

const keyboard = mappingJson as ControlMapping;
const gamepad = gamepadJson as ControlMapping;
let persistLegacy: ((mapping: ControlMapping) => void) | null = null;
let persistPlayers: ((mappings: PlayerControlMappings) => void) | null = null;

export function isGamepadBinding(binding: InputBinding): boolean {
  return binding.startsWith("gamepad:");
}

function cloneMapping(mapping: ControlMapping): ControlMapping {
  const bindings = {} as ControlMapping["bindings"];
  for (const control of PAD_CONTROLS) bindings[control] = [...(mapping.bindings[control] ?? [])];
  return { ...mapping, bindings };
}

export function defaultMapping(slot?: PlayerSlot): ControlMapping {
  if (slot === undefined) {
    return cloneMapping({ version: keyboard.version, profile: keyboard.profile, bindings: keyboard.bindings });
  }
  if (slot !== 0) return cloneMapping(gamepad);
  const mapping = defaultMapping();
  for (const control of PAD_CONTROLS) {
    for (const binding of gamepad.bindings[control]) {
      if (!mapping.bindings[control].includes(binding)) mapping.bindings[control].push(binding);
    }
  }
  return mapping;
}

/** An optional historical P1 is preserved exactly when a workspace is migrated. */
export function defaultPlayerMappings(p1?: ControlMapping): PlayerControlMappings {
  return { 0: p1 ? cloneMapping(p1) : defaultMapping(0), 1: defaultMapping(1), 2: defaultMapping(2), 3: defaultMapping(3) };
}

const profiles = defaultPlayerMappings(defaultMapping());
export const CONTROL_MAPPING = profiles[0];

function index(mapping: ControlMapping): Map<InputBinding, PadControl> {
  const bindings = new Map<InputBinding, PadControl>();
  for (const control of PAD_CONTROLS) for (const binding of mapping.bindings[control]) bindings.set(binding, control);
  return bindings;
}

const indexes = PLAYER_SLOTS.map(slot => index(profiles[slot]));
const revisions = PLAYER_SLOTS.map(() => 0);
const listeners = new Set<(changed: readonly PlayerSlot[]) => void>();

export function mappingRevision(slot: PlayerSlot): number {
  return revisions[slot];
}

export function subscribeMappings(listener: (changed: readonly PlayerSlot[]) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(updates: Partial<PlayerControlMappings>): void {
  const changed = PLAYER_SLOTS.filter(slot => {
    const next = updates[slot];
    const current = profiles[slot];
    if (!next || (next.version === current.version && next.profile === current.profile && next.$schema === current.$schema &&
      PAD_CONTROLS.every(control => {
        const before = current.bindings[control];
        const after = next.bindings[control];
        return before.length === after.length && before.every((binding, i) => binding === after[i]);
      }))) return false;
    delete current.$schema;
    Object.assign(current, cloneMapping(next));
    indexes[slot] = index(current);
    revisions[slot]++;
    return true;
  });
  if (changed.length) for (const listener of listeners) listener(changed);
}

/** Startup hydration never enqueues another save. */
export function applyMapping(mapping: ControlMapping): void {
  publish({ 0: mapping });
}

export function applyPlayerMappings(mappings: PlayerControlMappings): void {
  publish(mappings);
}

export function setMappingPersistence(callback: ((mapping: ControlMapping) => void) | null): void {
  persistLegacy = callback;
}

export function setPlayerMappingsPersistence(callback: ((mappings: PlayerControlMappings) => void) | null): void {
  persistPlayers = callback;
}

export function controlForBinding(binding: InputBinding): PadControl | null;
export function controlForBinding(slot: PlayerSlot, binding: InputBinding): PadControl | null;
export function controlForBinding(slot: PlayerSlot | InputBinding, binding?: InputBinding): PadControl | null {
  return (typeof slot === "string" ? indexes[0].get(slot) : indexes[slot].get(binding!)) ?? null;
}

export function controlForKey(code: string): PadControl | null {
  return controlForBinding(code);
}

export function keysForControl(control: PadControl): readonly InputBinding[];
export function keysForControl(slot: PlayerSlot, control: PadControl): readonly InputBinding[];
export function keysForControl(slot: PlayerSlot | PadControl, control?: PadControl): readonly InputBinding[] {
  return (typeof slot === "string" ? profiles[0].bindings[slot] : profiles[slot].bindings[control!]) ?? [];
}

/** Turns a KeyboardEvent.code into something readable on screen. */
export function describeKey(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Arrow")) return `${code.slice(5)} Arrow`;
  return code;
}

/** Human-readable label for keyboard, mouse, and gamepad bindings. */
export function describeBinding(binding: InputBinding): string {
  const mouse = binding.match(/^mouse:(\d+)$/);
  if (mouse) {
    const names = ["Left Mouse", "Middle Mouse", "Right Mouse", "Mouse Back", "Mouse Forward"];
    return names[Number(mouse[1])] ?? `Mouse Button ${Number(mouse[1]) + 1}`;
  }

  const gamepadButton = binding.match(/^gamepad:button:(\d+)$/);
  if (gamepadButton) return `Gamepad Button ${Number(gamepadButton[1]) + 1}`;

  const gamepadAxis = binding.match(/^gamepad:axis:(\d+):(positive|negative)$/);
  if (gamepadAxis) {
    const direction = gamepadAxis[2] === "positive" ? "+" : "-";
    return `Gamepad Stick ${Number(gamepadAxis[1]) + 1} ${direction}`;
  }

  return describeKey(binding);
}

/** The bindings for a control as on-screen text. */
export function describeControl(control: PadControl): string;
export function describeControl(slot: PlayerSlot, control: PadControl): string;
export function describeControl(slot: PlayerSlot | PadControl, control?: PadControl): string {
  const bindings = typeof slot === "string" ? keysForControl(slot) : keysForControl(slot, control!);
  return bindings.length ? bindings.map(typeof slot === "string" ? describeKey : describeBinding).join(", ") : "unbound";
}

export function unboundControls(slot: PlayerSlot = 0): PadControl[] {
  return PAD_CONTROLS.filter(control => keysForControl(slot, control).length === 0);
}

export function exportMapping(slot: PlayerSlot = 0): ControlMapping {
  return cloneMapping(profiles[slot]);
}

export function exportPlayerMappings(): PlayerControlMappings {
  return { 0: exportMapping(0), 1: exportMapping(1), 2: exportMapping(2), 3: exportMapping(3) };
}

export interface RebindResult {
  displaced: PadControl | null;
}

export function bindInput(control: PadControl, binding: InputBinding): RebindResult;
export function bindInput(slot: PlayerSlot, control: PadControl, binding: InputBinding): RebindResult;
export function bindInput(slot: PlayerSlot | PadControl, control: PadControl | InputBinding, binding?: InputBinding): RebindResult {
  const legacy = typeof slot === "string";
  const player = legacy ? 0 : slot;
  const target = legacy ? slot : control as PadControl;
  const input = legacy ? control : binding!;
  const displaced = conflictForBinding(player, target, input);
  const next = exportMapping(player);
  if (displaced) next.bindings[displaced] = next.bindings[displaced].filter(value => value !== input);
  next.bindings[target] = legacy
    ? [input]
    : [...next.bindings[target].filter(value => isGamepadBinding(value) !== isGamepadBinding(input)), input];
  save(player, next, legacy);
  return { displaced };
}

export function bindKey(control: PadControl, code: string): RebindResult {
  return bindInput(control, code);
}

export function conflictForBinding(control: PadControl, binding: InputBinding): PadControl | null;
export function conflictForBinding(slot: PlayerSlot, control: PadControl, binding: InputBinding): PadControl | null;
export function conflictForBinding(slot: PlayerSlot | PadControl, control: PadControl | InputBinding, binding?: InputBinding): PadControl | null {
  const owner = typeof slot === "string" ? controlForBinding(control) : controlForBinding(slot, binding!);
  return owner === (typeof slot === "string" ? slot : control) ? null : owner;
}

export function conflictFor(control: PadControl, code: string): PadControl | null {
  return conflictForBinding(control, code);
}

export function resetBindings(slot?: PlayerSlot): void {
  save(slot ?? 0, defaultMapping(slot), slot === undefined, true);
}

export function resetGamepadBindings(): void {
  const next = exportMapping(0);
  for (const control of PAD_CONTROLS) {
    next.bindings[control] = next.bindings[control].filter(binding => !isGamepadBinding(binding));
    next.bindings[control].push(...gamepad.bindings[control]);
  }
  save(0, next);
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function save(slot: PlayerSlot, mapping: ControlMapping, legacy = false, reset = false): void {
  if (persistPlayers) {
    const snapshot = exportPlayerMappings();
    snapshot[slot] = cloneMapping(mapping);
    persistPlayers(snapshot);
  }
  publish({ [slot]: mapping });
  if (persistPlayers || !legacy) return;
  if (persistLegacy) return persistLegacy(exportMapping());
  try {
    if (reset) storage()?.removeItem(STORAGE_KEY);
    else storage()?.setItem(STORAGE_KEY, JSON.stringify(exportMapping()));
  } catch {
    // Standalone legacy storage can be unavailable or full.
  }
}

/** Standalone readers can still load partial bindings from the legacy key. */
export function loadSavedBindings(): void {
  let saved: Partial<ControlMapping> | null;
  try {
    const raw = storage()?.getItem(STORAGE_KEY);
    if (!raw) return;
    saved = JSON.parse(raw);
  } catch {
    return;
  }
  if (!saved?.bindings || typeof saved.bindings !== "object") return;
  const mapping = exportMapping();
  for (const control of PAD_CONTROLS) {
    const inputs = saved.bindings[control];
    if (Array.isArray(inputs)) mapping.bindings[control] = inputs.filter(input => typeof input === "string");
  }
  applyMapping(mapping);
}
