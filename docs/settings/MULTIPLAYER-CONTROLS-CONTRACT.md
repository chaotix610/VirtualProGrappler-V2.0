# Local multiplayer and controller mapping contract

Stage 1 architecture audit at `910c58a7`. The recorded baseline is 720 Vitest tests in 43 files and 31 Chromium/WebGL combat tests. The Stage 2A specification below uses the recommendations in [User decisions](#user-decisions). Stage 2A owns input routing, mapping and save compatibility, and the Combat Sandbox integration. Stage 2B/2C use the same router for the Match Dev Tool. CPU behavior, match rules, production Multi Play and renderer changes are outside this milestone. [Project handoff](../HANDOFF.md)

> **Runtime status.** Settings → Controls configures four slots and keeps
> each slot's mappings across save switches. Production Singles uses two
> participants, including optional CPU writers. Two- and four-player device
> routing is available in the development combat sandbox.
> [Production Singles contract](../combat/PRODUCTION-SINGLES-CONTRACT.md) ·
> [Control Mapper](../../src/ui/ControlMapper.vue)

## 1. Slots, wrestlers and devices

| Entity | Identity and responsibility |
| --- | --- |
| Player slot | `PlayerSlot = 0 \| 1 \| 2 \| 3`, displayed `P1` through `P4`. Owns one global saved `ControlMapping` and one session device assignment. Lives across screen changes and local save switches. |
| Wrestler | `WrestlerIndex = 0 \| 1 \| 2 \| 3` in the current `Match`. Each participating index has exactly one writer, `human(slot)` or `idle` in Stage 2A, with `cpu` reserved. Idle and human slots without a connected device supply `EMPTY_PAD`. One human slot may drive at most one wrestler. |
| Browser device | `keyboard-mouse` is a single shared resource. Each exposed gamepad is a separate connection, tracked by `Gamepad.index`, `Gamepad.id` and a router-issued connection generation. A gamepad's binding strings describe buttons and axes on that device and carry no device identity. |

P1 starts assigned to Keyboard & Mouse and may explicitly switch to any free, connected gamepad. One active device per slot keeps capture and gameplay ownership predictable. P2–P4 start unassigned and can select only gamepads. Plugging in a controller adds a choice without assigning it. The router validates every assignment centrally, including stale selections and devices reserved by another slot. On conflict it reports, for example, “Gamepad #4 is assigned to P2. Release it from P2 first.” Both slots keep their prior state. Selecting the same current device for its owner is a no-op. Reassign by releasing P2–P4 or replacing P1's device, then selecting the now-free device in the destination slot.

Build the inventory from non-null, connected gamepads, keyed by the browser's `gamepad.index`. For `[null, gp, null, gp2]`, indices 1 and 3 display as Gamepad #2 and Gamepad #4. Equal IDs at different indices remain distinct. Compare `(index, id, generation)` on live routes. `getGamepads()` returns fresh snapshots and the browser can reuse an index. A connect/disconnect event or foreground poll updates the inventory. On an observed disconnect, immediately clear the slot and retire that generation. A stale snapshot from the disconnect event's task cannot resurrect it. A changed ID at the same index is also loss of the previous connection. Preserve the slot's disconnected label and `(index, id)` reservation until the user releases, reselects or replaces it. If the same pair reappears, offer it to its prior owner for explicit rejoin. If a pad returns at a different index or a different ID occupies the old index, treat that connection as a new choice. Browser IDs can describe the same model, so even a matching pair after a disconnect cannot prove hardware continuity. A browser that exposes neither a disconnect nor a changed snapshot gives the app no reliable way to detect an identical replacement. [W3C Gamepad contract](https://www.w3.org/TR/gamepad/#dom-navigator-getgamepads)

Missing or denied Gamepad API access yields an empty inventory and a keyboard-usable UI. Some browsers expose devices only after interaction. The selector can prompt “Press a button on your gamepad to show it here.” This first input never binds or moves a wrestler. Blur and hidden documents suspend delivery without treating a background empty poll as disappearance. Reconcile inventory on focus, then require fresh input.

| Surface | Mapped input owner |
| --- | --- |
| Main Menu and its subviews | P1's assigned device, with only the foreground screen handling mapped commands. DOM clicks, Tab and native form editing remain available, including to recover a lost P1 gamepad. |
| Control Mapper | P1 navigates regardless of the slot being edited. While capturing a binding, the selected slot's assigned device supplies raw inputs and the mapped navigation scope is suspended. Escape/Cancel rules are in §4. |
| Match Pause | Only the P1 slot can request Match Pause with a fresh mapped Start, even in a layout where P1 pilots a different wrestler index. While paused, only P1 provides mapped pause-menu input. P2–P4 Start remains an ordinary pad bit. The host owns explicit onscreen pause commands and clock suspension. |

## 2. Saved controls and archive compatibility

### Current boundaries

- `DATABASE_VERSION`, `WORKSPACE_VERSION` and `FORMAT_VERSION` are all `2`. `COMPONENTS` gives controls, audio, preferences, arenas, drafts and images version `1`. IndexedDB's `metadata/workspace` holds global settings and revisions. `saves` holds records, arenas, recovery drafts and image memberships. `images` holds content-addressed Blobs. Database upgrade 1 → 2 adds the image store. `load()` joins metadata and saves, migrates, validates and checks that referenced image keys exist. [Types](../../src/data/save/types.ts), [repository](../../src/data/save/repository.ts), [storage contract](save-storage.md)
- Workspace v1 and v2 schemas both reference the strict single-profile control schema. Key syntax, required controls and uniqueness within a row are schema rules. Cross-row ownership is a semantic check. Workspace v1 migrates to an empty image library per save. Current v2 is copied and validated by the caller. [Workspace v1](../../data/schemas/save-v1.schema.json), [workspace v2](../../data/schemas/save-v2.schema.json), [control profile schema](../../data/schemas/control-mappings.schema.json), [validation](../../src/data/save/validation.ts), [migrations](../../src/data/save/migrations.ts)
- The archive inventories a single `data/settings/controls.json` with entry version `1`. Both original manifest schemas pin the controls component and entry to version `1`. The current v1 decoder promotes the manifest after validation and supplies an empty image library. The encoder hardcodes JSON entries to version `1`. Both assumptions need to change together for multiplayer controls. [Archive](../../src/data/save/archive.ts), [backup v1](../../data/schemas/backup-v1.schema.json), [backup v2](../../data/schemas/backup-v2.schema.json)
- `SaveCoordinator` owns the writer lease, 250 ms debounce, write order, revision check, temporary mode and atomic restore. Runtime hydration applies `effectiveSettings` including newer pending changes, and the existing callback exports one live profile. Settings are global and restoration is opt-in. [Coordinator](../../src/data/save/coordinator.ts), [runtime](../../src/data/save/runtime.ts), [save roadmap](save-file-plan.md)

### Version and storage choice

| Option | Consequence |
| --- | --- |
| Add a field or union to existing v2 shapes and keep component v1 | Historical schemas are closed and existing builds reject the new payload. A single v2 workspace or controls-v1 marker would describe two different payloads. Editing `control-mappings.schema.json` also changes both historical workspace validators. |
| Workspace v3 and archive format v3 | Clear version boundary for both. This would also fork the portable format even though ZIP rules and every component besides controls use the format-2 contract. |
| Workspace v3 and format 2 with controls component v2 (recommended) | One honest metadata shape per workspace version and one explicit version for the changed portable payload. Database version stays `2`. Preserve both original workspace schemas, both original manifest schemas and the single-profile schema. Add narrow validators for the new shapes. |

Set `WORKSPACE_VERSION = 3`, keep `DATABASE_VERSION = FORMAT_VERSION = 2`, and write `COMPONENTS.controls = 2`. The in-memory and IndexedDB `GlobalSettings.controls` shape is a record with four full profiles. The archive stores each profile as its own bounded entry.

```ts
export type PlayerSlot = 0 | 1 | 2 | 3;
export type PlayerControlMappings = Record<PlayerSlot, ControlMapping>;

// JSON serialization of workspace settings.controls
// { "0": { ... }, "1": { ... }, "2": { ... }, "3": { ... } }
```

Require exactly the four numeric-string keys in `player-control-mappings.schema.json` and `$ref` the existing single-profile schema for each value. Use the new schema in `save-v3.schema.json` with the v2 save/recovery definitions referenced by `$id`. Validate conflicts separately inside each slot and include the slot in failures. The same binding (including `gamepad:button:0`) may be present in all four profiles. Profile `version` remains independent of workspace and backup component versions. Assignment, device ID/index/generation and match writers are absent from workspace and archive data. Each slot gets an independent copy of every bindings array, including arrays that start empty.

Session-only assignment makes imported mappings useful on another machine without carrying an incorrect hardware claim. An alternative is a machine-local preferred device type/model or Standard Gamepad layout, outside `.vpg`, with confirm-to-claim on startup. Neither persisted index nor persisted ID offers unique cross-session identity. Persisting a preference would need stale-preference UI plus a separate local schema and no automatic matching when two identical devices exist. Defer those preferences. A reload resets device assignments to their defaults and hydrates saved profiles. Restoring settings in the same session updates mappings and retains the current device leases.

### Defaults and migration order

Stage 2A adds one explicit Standard Gamepad preset in `data/settings/gamepad-control-mappings.json` (the existing authored keyboard JSON stays the legacy source). Binding values below use `gamepad:button:<n>` and `gamepad:axis:<n>:<positive|negative>`.

| Virtual controls | Standard Gamepad default |
| --- | --- |
| D-pad Up, Down, Left, Right | Buttons 12, 13, 14, 15 respectively |
| Control Stick Up, Down, Left, Right | Axes 1 negative, 1 positive, 0 negative, 0 positive |
| C-Up, C-Down, C-Left, C-Right | Axes 3 negative, 3 positive, 2 negative, 2 positive |
| A, B, Z, L, R, Start | Buttons 0, 1, 6, 4, 5, 9 respectively |

Fresh P1 and P1 Reset Defaults use the existing keyboard bindings plus the Standard Gamepad preset in one profile. The active assignment selects which binding family can act. P2–P4 defaults and resets use only the gamepad preset. Non-standard devices use their raw indices and can be rebound, with a label explaining that the preset targets Standard Gamepads. Provide an explicit P1 “Reset Gamepad Bindings” action while a gamepad is assigned. It restores only P1's gamepad family, so a migrated keyboard profile can become gamepad-ready while retaining all its keyboard and mouse edits. [Shipped keyboard mapping](../../data/settings/control-mappings.json), [W3C Standard Gamepad indices](https://www.w3.org/TR/gamepad/#remapping)

| Input at load or stage | Validate and normalize | Durable result |
| --- | --- | --- |
| IndexedDB workspace v1, including a real DB v1 | Add the `images` store through the existing DB v2 upgrade if needed. Validate the frozen v1 shape and P1 semantics. Copy to the v2 shape with empty libraries, validate the v2 shape, then use the same v2 → v3 step below. | Publish a detached v3 view with the same save IDs, revisions, arenas and drafts. The next normal repository commit writes v3. The DB version remains 2. |
| IndexedDB workspace v2 | Validate the frozen v2 shape plus the single mapping's ownership, then wrap an exact copy in slot `0` and add fresh defaults in slots `1`…`3`. Validate the full v3 workspace and use the existing image-key check. | Preserve all save records, library metadata, bytes, provenance and backup markers. Normal writes retain the existing revision check and single transaction. Structural migration alone leaves content and settings revisions as loaded. |
| No committed workspace | Start with fresh slot defaults. For a legacy `vpg-control-mappings` bindings object, apply the existing normalization against the keyboard-only P1 baseline before wrapping. Keep explicit empty arrays, filter invalid/duplicate values in canonical control order, and give explicit inputs precedence over omitted rows' defaults. Keep the existing audio migration and malformed-JSON warning. | First durable workspace is v3. Leave legacy keys in place. A later load uses committed settings and never overlays them with legacy data. A failed first commit keeps the legacy data available for retry. |
| `.vpg` format 1, controls 1 | Validate the original v1 manifest and single mapping before wrapping P1. Use the present v1 arena/draft rules and empty library. | Produce a detached current snapshot. Restore without the settings checkbox retains local mappings. With settings enabled, apply all four normalized slots atomically with the restored save. |
| `.vpg` format 2, controls 1 | Validate the original v2 manifest and single mapping before wrapping P1. Require and validate the original image library and bytes. | Same settings behavior. Preserve bundled references, custom arenas, recovery records, shared image identity and unused imported images. |
| `.vpg` format 2, controls 2 | Validate the new manifest variant and exact set of four profile entries. Assemble the four-slot payload and validate it. Verify the same image paths, content hashes, sizes and decoded dimensions. | Exact mapping round trip, including intentional unbindings and identical binding strings across slots. |

For v1/v2 wrapped data preserve P1's profile name, version, binding array order, explicit unbindings and optional `$schema` string where present. Type and clone that optional property in `ControlMapping` so hydration and subsequent autosaves retain it. Legacy partial input still follows its existing normalization. A v1/v2 restore with settings enabled deliberately replaces P2–P4 with defaults because the archive contains a global settings snapshot of an earlier shape. Current readers check unknown workspace versions, format versions and component versions before committing. Builds at the audited base reject the new workspace and archive payload instead of partially applying them. If local storage fails to open, the existing temporary-mode fallback can still consult legacy keys in memory. It cannot overwrite existing metadata.

### Export, staging and live updates

- New exports use `data/settings/controls/p1.json` through `data/settings/controls/p4.json`, with the slot identified by path and each payload validated by the single-profile schema. Every entry has `component: "controls"` and `schemaVersion: 2`, matching `save.json.components.controls`. The new manifest schema `backup-v2-controls-v2.schema.json` specifies these paths and versions and keeps all other entry, component and format rules. Splitting the profiles preserves the 64 KiB per-entry budget for each player. A near-limit legacy P1 profile can be re-exported without sharing its byte allowance with three defaults. With 100 arenas, 64 images, one draft, six settings entries, the image library and manifest, the maximum is 173 entries out of 192 and at most 109 JSON entries under the 8 MiB total.
- Model writer and supported reader manifests separately in TypeScript. Read the version pair before choosing the frozen v1, frozen v2 or new v2 validator. Retain the original validated manifest in the staged result and normalize only the detached snapshot. Format 1 has no `images` component. Both format 2 variants require the image component and library. Before extracting component payloads, check each inventory entry's schema version against its component and require each expected controls path exactly once. Controls v1 requires `data/settings/controls.json` only. Controls v2 requires the four named paths only. Reject mixed declarations, payload/version disagreement, missing/extra slots and within-slot conflicts even when restore settings is unchecked.
- Keep ZIP inspection, counts, entry/aggregate limits, sequential bounded extraction, CRC, MIME and hash validation, browser image decode, quota and failure rollback. Writes remain three-store atomic. Backup snapshots flush pending settings and capture a revision through the existing boundary. An unsaved valid export in temporary/failure mode retains its current behavior. Staged settings apply only if chosen and only after successful restore publication.
- Give `controls.ts` one live profile and reverse index per slot. Keep no-slot helpers as P1 compatibility overloads, including `CONTROL_MAPPING`, `controlForKey`, `bindKey`, `loadSavedBindings` and standalone legacy persistence/reset semantics. Make `defaultMapping()` the original keyboard baseline for legacy inputs and add `defaultMapping(slot)` for current presets. Add slot overloads for lookup, rows, export, conflict checks, bind and reset, plus `applyPlayerMappings`, `subscribeMappings(listener: (changed: readonly PlayerSlot[]) => void): () => void` and `setPlayerMappingsPersistence`. Hydration clones and emits only changed slots without enqueueing a write. Standalone no-slot use retains the legacy key. App rebinding uses the coordinator alone.
- The runtime callback queues a validated complete detached controls snapshot with `saves.settingsChanged({ ...saves.effectiveSettings, controls })`, then publishes the edited slot locally after validation succeeds. The audio callback patches audio on the latest effective settings. `onPublish` applies the latest effective controls, so a queued P2 edit survives an in-flight commit or P1/audio edit. Unchanged slots keep the same index and mapping revision. Edits to assignment do not trigger settings saves. P2 rebind → pending full settings → commit → reload → `.vpg` export → opt-in restore yields the same P2 mapping, with P1 identical throughout.

## 3. Router and fresh-input boundaries

`VirtualPad` already latches short digital edges, tracks multiple sources per same logical control, resolves opposed D-pad/stick inputs by newest source, and quantizes gameplay axes through `stickAxis`. `sample()` drains only that pad's edges. Existing `connectVirtualController` listens globally for keyboard/mouse and polls a single index (default 0). A second instance would duplicate keyboard/mouse listeners. `pollGamepadBindings` scans all devices and tracks prior activity by binding string, which means two Gamepads using the same button can hide each other's edges. `virtualInputFor` and `virtualInputForBinding` resolve the one global mapping without device context. [Virtual controller](../../src/game/VirtualController.ts), [button encoding](../../src/game/combat/input/buttons.ts), [input words](../../src/game/combat/input/inputWords.ts)

- Add `InputRouter.ts`, mounted once by App and disposed on unmount. One browser listener set and one gamepad poll per display frame maintain inventory, track raw controls and write only the assigned slot's pad via `controlForBinding(slot, binding)`. Key, mouse, gamepad generation and debug pointer source namespaces stay distinct. Use the existing editing and interactive pointer guards for gameplay and retain native input focus behavior for menus. Track releases even if the target has moved into a form. Browser integration should accept a fake environment (event targets, gamepad provider, foreground state, frame scheduler) for unit tests.
- Keep legacy API call signatures and standalone behavior for `virtualInputFor`, `virtualInputForBinding`, `pollGamepadBindings`, `connectVirtualController` and `VirtualPad` operations. Add a slot-aware lookup and a resolved-strength write path in `VirtualPad` so the router and compatibility adapter share normalization and source handling. Migrate real screens to router scopes. Keep the old polling and single-pad connector for direct callers and existing tests. A routed screen never starts either poller alongside the router.
- Use one foreground scope. A child menu or capture temporarily takes the lease from its parent. Closing or disposing it resumes the previous valid scope with fresh input, and queued callbacks from closed scopes are ignored. For each raw device, use a delivery generation so a handler that opens a modal or changes mode cannot redirect the remaining inputs in that same scan. Scope transitions and focus changes still track releases. Menu callbacks receive logical edge input with its optional original event to preserve native handling and existing keyboard repeat where used. Repeat cannot start a new hold across a boundary. Gamepad navigation/capture edges are per connection and per physical binding.
- Keep the current gamepad button threshold (`pressed` or `value >= 0.5`) and digital axis threshold (`abs(value) >= 0.55`). For virtual stick controls forward finite clamped magnitudes with a router rest band `abs(value) <= 0.125`; scale above the band with the existing quantizer so e.g. `0.525` remains `42`. Treat non-finite axis data as unavailable for rearming. For an axis that is suppressed, quarantine the whole physical axis until it has a finite centered sample in the rest band. Crossing directly from positive to negative without a centered sample supplies neither direction. Gamepad buttons, including triggers, must first report released. A newly assigned or reconnected gamepad's first full sample is a baseline and produces no edges.
- For each invalidation below, clear affected pads' sources, analog values and pending edges immediately. Quarantine the tracked held keyboard keys and mouse buttons until release, and ignore `keydown.repeat` as a substitute for a release. A release outside the window may be invisible to the page. A focused physical non-repeat keydown or new pointerdown can establish a new press after a missed release, since the browser delivers it as a new gesture. In-page changes with a known held source require the usual release first. Never rebuild a pointer down from `event.buttons`. Cancel/lost pointer capture releases its source and blur clears all screen/debug pointer sources. A new in-focus press after a blur is the first eligible gesture. For gamepads, continue tracking neutral state in paused/idle contexts and take a new baseline on resume/activation so a control newly held during suspension also requires release or center.

| Boundary | Slots cleared and rearmed |
| --- | --- |
| Disconnect, explicit rejoin, replacement, assignment, release, changed mapping | The affected slot, and any wrestler it drives. Ignore stale event/release data from previous connections. Cancel mapper capture if that slot is the target. |
| `Idle` ↔ `Controller 2` or wrestler retarget | Old and new writers of changed wrestlers. P2's session device and mapping remain selectable while idle. Resetting writes neutral until a fresh eligible input. Other players continue. |
| Match pause/resume, reset, focus loss or foreground owner change | All pads active in that scope, pause/menu edges and debug pointers. Preserve assignments and rearm on enter/return. A hold through pause cannot trigger on resume. |

Clearing a `VirtualPad` does not clear `InputHistory.downLast`, `recent`, `pressAge` or tap/hold decisions. An ordinary neutral sample after a held A/B can also turn the interrupted hold into a tap. Before the first affected update, reset *all* invalidated wrestlers' histories and current `InputWords` in one pre-update pass. Another wrestler can read a target's current `pad` before that target's turn. `InputHistory.reset()` restores ten neutral samples and clears hold/decision tables while preserving `sampleCount`. `Wrestler.resetInput()` also exposes neutral current words immediately, without sampling or advancing a tick. Apply invalidation before any wrestler turn, then let the existing 30 Hz loop sample each `PadSource` once. Reruns keep the same tick's words. [Match](../../src/game/combat/Match.ts), [Wrestler](../../src/game/combat/Wrestler.ts), [input history](../../src/game/combat/input/inputWords.ts)

A state waiting for pre-animation tap/hold selection also needs cancellation. In the current strike preview, return the affected pending state 34 (`strikes.isPending(w)`) or unresolved state 80 (`grapples.grabAttempt(w)?.strong === null`) to `STATE.STANDING` through `Match.setState` before the next update. Existing exit handlers clear those attempts. Leave already-selected strikes and grabs, paired moves, animation links and combat timers on their established update paths. Put this hook on `StrikePreview`, where both subsystems are visible. An Input-only or Locomotion-only host uses the history reset without the preview hook. This avoids both a phantom tap and an attempt that waits indefinitely for a cleared decision. [Strike selection](../../src/game/combat/strikes.ts), [grab selection](../../src/game/combat/grapples.ts), [preview composition](../../src/ui/combat/strikePreview.ts)

## 4. Control Mapper

1. Add P1–P4 selection, Assigned Device, and live status within the existing mapper. Show Keyboard & Mouse, connected Gamepad #N with its reported label, Disconnected with its last label and a rejoin option when available, or Unassigned. Expose slot and device selectors to native Tab/pointer and P1 mapped Up/Down, Left/Right and A. Stay on the prior choice when assignment fails and announce the owning slot in the status region. A disconnected or unassigned slot can still inspect, reset and export its bindings.
2. Scope rows, diagram labels, conflicts and changes to the selected slot. Show active device family's bindings first. Start a raw capture only while that device is connected. Read the capture slot, connection generation and mapping revision when arming. Only that device's first fresh input after arming is eligible. Start with all currently held controls suppressed, so activation A/Enter or a stick left held from navigation cannot bind itself. Keep the visual Cancel button clickable, even during mouse capture. Ignore unassigned devices and P1 input during P2–P4 capture, except literal Escape/Cancel. Escape cancels any gamepad capture independently of the saved B binding. For P1 Keyboard & Mouse capture Escape remains bindable and Cancel stays available via the native button. Ignore captured key repeats. Cancel on slot/device change, disconnect, blur, or unmount, and reject a late callback from a stale capture.
3. Check `conflictForBinding(slot, control, binding)` in the capture slot. If needed, stop raw capture and reuse the conflict confirmation modal with the slot and both affected controls. Confirmation uses native dialog controls or P1 mapped A/B, with literal Escape always cancelling the modal. Keep an immutable `{slot, control, binding, owner, mappingRevision, device}` candidate. Revalidate before applying and cancel a stale prompt. Capturing a new input replaces the destination row's bindings in that device family and keeps the other family's inputs. Remove only the conflicting binding from its former row. The modal says the old row becomes unbound only when no other inputs remain. Legacy no-slot `bindInput` keeps its single-binding replacement behavior.
4. Reset Defaults changes only the selected slot, leaves its device assigned and autosaves. P1's gamepad-only reset leaves P1's other family intact. Export JSON emits the selected original-format profile as `control-mappings-p1.json` through `control-mappings-p4.json`. Save status stays connected to the existing coordinator's retry/export path. A cancelled capture or failed assignment creates no settings edit.

The current mapper uses one revision counter to refresh labels, captures keyboard and pointer globally and polls all gamepads, and writes through `controls.ts`. Replace its event feed and state reads with the router and mapping subscription while keeping its conflict, row, sound and autosave interactions. [Control Mapper](../../src/ui/ControlMapper.vue), [mapping data API](../../src/data/controls.ts)

## 5. TypeScript interfaces and integration

`PlayerSlot` and control types come from `src/data/controls.ts`. `WrestlerIndex` and the following interfaces are exported from the new `src/game/InputRouter.ts`, which exposes one App-owned `inputRouter` instance. `PadSource` and `VirtualInput` use their existing definitions. The router's match API takes writer assignments and returns stable `PadSource`s using only those contracts. The host owns its match, wrestler lifecycle, rules and clock.

```ts
export type WrestlerIndex = 0 | 1 | 2 | 3;

export interface GamepadChoice {
  readonly kind: "gamepad";
  readonly index: number;
  readonly id: string;
  readonly generation: number;
}
export type DeviceChoice = { readonly kind: "keyboard-mouse" } | GamepadChoice;

export type DeviceStatus =
  | { readonly state: "unassigned"; readonly label: string }
  | { readonly state: "connected"; readonly device: DeviceChoice; readonly label: string }
  | { readonly state: "disconnected"; readonly device: GamepadChoice; readonly label: string };

export interface DeviceSnapshot {
  readonly slots: Readonly<Record<PlayerSlot, DeviceStatus>>;
  readonly gamepads: readonly {
    readonly device: GamepadChoice;
    readonly label: string;
    readonly owner: PlayerSlot | null;
    readonly standard: boolean;
  }[];
}

export type AssignmentResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "owned"; readonly owner: PlayerSlot; readonly message: string }
  | { readonly ok: false; readonly reason: "unavailable" | "unsupported"; readonly message: string };

export interface RoutedMenuInput {
  readonly input: VirtualInput;
  readonly event?: KeyboardEvent | PointerEvent;
}
export type MenuListener = (input: RoutedMenuInput) => boolean;
export type CaptureEnd = "cancel" | "device-changed" | "mapping-changed" | "blur";

export type WrestlerWriter =
  | { readonly kind: "idle" }
  | { readonly kind: "human"; readonly slot: PlayerSlot };
export type WriterLayout =
  | readonly [WrestlerWriter, WrestlerWriter]
  | readonly [WrestlerWriter, WrestlerWriter, WrestlerWriter, WrestlerWriter];
export type MatchInputPhase = "running" | "paused" | "stepping";

export interface MatchInputSession {
  sourceFor(index: WrestlerIndex): PadSource;
  setWriters(layout: WriterLayout): void;
  setPhase(phase: MatchInputPhase): void;
  reset(): void;
  prepareUpdate(): readonly WrestlerIndex[];
  setDebugInput(index: WrestlerIndex, input: VirtualInput, down: boolean, pointerId: number): void;
  releaseDebugPointer(pointerId: number): void;
  dispose(): void;
}

// Public surface of InputRouter
export interface InputRouterApi {
  start(): void;
  dispose(): void;
  devices(): DeviceSnapshot;
  subscribeDevices(listener: (snapshot: DeviceSnapshot) => void): () => void;
  assignDevice(slot: PlayerSlot, device: DeviceChoice | null): AssignmentResult;
  openMenu(listener: MenuListener): () => void;
  openCapture(slot: PlayerSlot, handlers: {
    onBinding(binding: InputBinding, device: DeviceChoice): void;
    onCancel(reason: CaptureEnd): void;
  }): (() => void) | null;
  beginMatch(layout: WriterLayout, onPauseInput: MenuListener): MatchInputSession;
}
```

- Device subscriptions emit the current immutable snapshot immediately and then only on status/inventory/assignment changes. `owner` includes any matching disconnected reservation. `assignDevice` accepts a current inventory token, including for explicit rejoin. `null` releases P2–P4. P1 releases a gamepad by replacing it with Keyboard & Mouse or another eligible device. `openCapture` returns `null` if the target device is unavailable, otherwise closes after the first eligible input or cancellation. It consumes accepted native capture events, while `MenuListener` returns whether the event was handled so the router can preserve native editing and Tab behavior.
- Validate layout arity, indices and unique human slots before applying a change. `sourceFor` rejects an out-of-layout index and returns the same wrapper for the life of the session. `setWriters` accepts the same arity as the session and queues an atomic layout for the next update. Clear and rearm involved pads when a change is requested, so fresh input after that change can reach the new writer's first tick. Hosts request layout and phase changes outside `Match.update()`. `prepareUpdate()` installs the layout, freezes the writer choice for that update and returns unique invalidated indices in index order. The host calls it immediately before each `Match.update()` and applies the cancellation and reset described in §3. Resolve wrappers to `UNCONNECTED_PAD` for idle, disconnected, unassigned, paused or disposed routes. A routed slot's `VirtualPad.sample()` is called only by its wrestler's established sampling path. Renderer, menus and diagnostics read published words or events without draining a pad. `reset()` clears/rearms for a new match with the same layout. `dispose()` releases its lease and neutralizes sources.
- P1 Start uses a logical edge side channel in the running/paused phases, ahead of the next fixed update. The router consumes that mapped Start and does not synthesize a gameplay edge for it. In `paused`, only P1 mapped menu commands (including a fresh Start to resume) go to `onPauseInput`. P2–P4 presses update raw release baselines only. The host freezes/resets the clock and suppresses updates while paused. On resume, discard elapsed wall time and wait for the next normal fixed update. In developer `stepping`, fresh inputs may reach pads for explicitly requested ticks. The toolbar owns stepping. Debug pointer writes can only target a connected human writer, use that writer's pad and release by the recorded pointer owner on up/cancel/lost capture. A debug pointer Start is a probe input in `stepping` and does not issue a host pause command.

### Match Dev Tool, Stage 2B/2C

Start the two-wrestler tool with `[{ kind: "human", slot: 0 }, { kind: "idle" }]`. Construct each wrestler with `{ ...wrestlerOptions, source: session.sourceFor(index) }`. P1 stays human. The Opponent Control picker translates **Idle** to `{ kind: "idle" }` and **Controller 2** to `{ kind: "human", slot: 1 }`, then calls `setWriters` with the full layout. Show **CPU** disabled without adding a CPU writer to the router union. The existing engine `ControlHooks` CPU entry can later supply its own writer on the normal CPU turn, with the human route removed for that wrestler. Keep CPU work in its own milestone. [Existing control hooks](../../src/game/combat/hooks.ts)

Read `devices().slots[1]` and subscribe to changes for Opponent Control. In Controller 2 mode, status for an absent device says “Unassigned” or “Disconnected” and the wrestler remains neutral. Offer the shared choice/assignment contract in that surface, including explicit rejoin, or link to the Controls screen while preserving session assignment. Returning to Idle drops P2 gameplay delivery immediately. A P2 reconnect never changes P1 or changes Idle into Controller 2. Feed the one P1 pause listener into the tool's existing clock and pause UI. Stage 2B/2C calls this contract and uses the existing combat modules without importing Combat Sandbox or `VirtualController` browser adapters.

### Combat Sandbox, Stage 2A

The Sandbox currently creates four pads and wrestlers, attaches `connectVirtualController` to `selected`, and replaces that connection when the user clicks “Control.” Its screen pad and pin probe also use `selected`. The browser combat tests use those exact buttons, four participants, real keyboard events and paused Step updates. The detailed renderer tests also read the current `match` and render diagnostics. Preserve these entry points. [Sandbox](../../src/ui/CombatSandbox.vue), [gameplay browser tests](../../tests/browser-combat/strike-counter.spec.ts), [skinned renderer browser tests](../../tests/browser-combat/skinned-renderer.spec.ts)

1. Default to the current four-wrestler single-pad debug mode. Route P1 to exactly one `selected` wrestler (initially index 0), with idle writers elsewhere. Preserve “Human pad”, “Control”, “Pause”, “Run”, “Step one update”, the original route `/?combat=1`, seed/reset, preview load and pin-probe selectors. Clicking “Control” retargets the P1 writer and keeps its device assignment. Stage 2A can verify the original browser specs untouched.
2. Add explicit **Local multiplayer (2)** and **Local multiplayer (4)** alongside the existing Single pad mode. In multiplayer, wrestler index `i` uses `human(slot: i)`. A slot without a connected device supplies neutral input. The card selection targets only diagnostics and eligible screen-pad writes. Show each slot's status and shared assignment and rejoin choices in the Sandbox so a disconnect can recover without discarding the match. A participant count change rebuilds the match and session using the current seed and preview, with the first two or all four of the existing positions and roster entries. Clamp `selected` and size the model badges, options and model initialization to the active count. In rendered modes, dispose and remount the existing scene on a count change so meshes and in-flight model loads from removed wrestlers are retired. Keep the user's model selections for each index. Reset/preview reload clears and rearms pads and debug pointer sources. [Scene lifetime](../../src/renderer/CombatDebugScene.ts)
3. Replace the `selected` watcher that reconnects a browser adapter with a layout update used only in single-pad mode. Bind all `Match.addWrestler` sources once to the router wrappers. `updateSimulation()` first respects load/handoff/error/phase gates, then calls `prepareUpdate()`, applies invalidations and calls `match.update()`. This path serves both `FixedTick` and Step. Preserve region hooks, turn order and animation interpolation. Keep router lifetime app-scoped and the match lease Sandbox-scoped.
4. Keep the developer toolbar's **Pause** as entry to `stepping` so the existing tests can feed input between Step clicks. P1 Start in running mode enters actual `paused`, where ticks and Step stop. P1's fresh Start resumes. Native Sandbox **Run** is an explicit developer override. Discard pending input across both kinds of phase transition and reset the clock and display time. Blur/visibility also clears input and resets elapsed time. Preview handoff/failed simulation and asynchronous move loading retain their existing guards. Teardown disposes the match lease, renderer and frame callbacks.

## 6. Stage 2A file map

Paths marked Add are planned Stage 2A files. All other paths below already exist at the audited commit.

| Action | Exact paths | Responsibility |
| --- | --- | --- |
| Add | `src/game/InputRouter.ts` | Inventory, ownership, status, scopes, fresh input and match session adapters |
| Update | `src/game/VirtualController.ts` | Slot-aware binding resolution and shared strength writes with unchanged legacy interfaces |
| Update | `src/game/combat/input/inputWords.ts`, `src/game/combat/Wrestler.ts`, `src/ui/combat/strikePreview.ts` | Clear consumed input state and cancel unresolved strike/grab selection at a handoff |
| Add | `data/settings/gamepad-control-mappings.json` | Explicit Standard Gamepad profile |
| Update | `src/data/controls.ts` | Slot mappings, presets, reverse lookup, export and persistence callback |
| Add | `data/schemas/player-control-mappings.schema.json`, `data/schemas/save-v3.schema.json`, `data/schemas/backup-v2-controls-v2.schema.json` | Four-slot payload, workspace version and new portable manifest variant |
| Update | `src/data/save/types.ts`, `src/data/save/validation.ts`, `src/data/save/migrations.ts`, `src/data/save/archive.ts`, `src/data/save/runtime.ts` | Strict old/new validation and migration, encoding/staging, hydration and autosave |
| Update | `src/ui/App.vue`, `src/ui/MainMenu.vue`, `src/ui/ControlMapper.vue`, `src/ui/ArenaEditor.vue`, `src/ui/ArenaViewer.vue`, `src/ui/menuForm.ts` | App lifetime and foreground input scopes, P1 menu ownership and isolated mapper UI |
| Update | `src/ui/SaveData.vue`, `src/ui/CombatSandbox.vue` | Explain old backup settings defaults at restore, attach multiplayer layout and pause controls |
| Add | `tests/inputRouter.test.ts`, `tests/gamepadMock.ts`, `tests/browser/multiplayer-controls.spec.ts`, `tests/browser-combat/multiplayer-input.spec.ts` | Router tests, shared browser mock, real persistence and combat integration |
| Update | `tests/controls.test.ts`, `tests/combat/input.test.ts`, `tests/save/persistence.test.ts`, `tests/save/archive.test.ts`, `tests/save/images.test.ts`, `tests/save/imageBackups.test.ts`, `tests/browser/saves.spec.ts`, `tests/browser/images.spec.ts` | Extend regressions. Adjust stored-shape assertions and author legacy fixtures in their original shape. Keep all original behavior checks. |
| Update | `docs/settings/save-storage.md` | Record the implemented workspace and component versions after verification |

`src/data/save/repository.ts` and `src/data/save/coordinator.ts` already consume the workspace and settings boundaries that Stage 2A extends. Reuse the existing writer, transaction and restore flow. Historical schemas, `src/game/combat/Match.ts`, `src/game/combat/input/buttons.ts`, renderer code and the two existing combat browser specs need no edits under this design.

## 7. Verification matrix

| Layer | Required checks |
| --- | --- |
| Mapping unit | Run every legacy `tests/controls.test.ts` case, including P1 menu rebind and standalone localStorage. Validate explicit defaults across all 18 controls, independent array copies, same raw binding in all profiles, conflict displacement only inside one slot, separate device families, per-slot reset/export, unchanged P1 after P2 mutation and one persistence notification. |
| Router unit | Fake `[null, gp1, null, gp3]` with same IDs. Exercise each index, equal physical bindings with different virtual actions, single keyboard/mouse owner, duplicate and stale-token rejection without mutation, observed loss, new ID at retired index, same-ID rejoin, changed index, hidden empty poll, unsupported/denied API and disposal. Verify fresh key, mouse, trigger and axis after all invalidations, two-axis sign crossing, non-finite axes, sub-digital analog magnitude and no duplicate press edge. Test no active route during capture/settings and no sibling routing on disconnect or mode change. Check short press/release survives to one tick and a render read cannot drain it. |
| Combat input unit | Run existing bit, edge, analog, tap/hold, tick, rotation and rerun checks. Check reset retires `recent`, `downLast`, `pressAge`, stick tilt and tap/hold without changing sample count, and all affected wrestlers are neutral before the first turn. With pending A/B once sampled, boundary cancellation returns to standing without a phantom weak strike/grab or a stuck pending state. A selected attack and an existing pair continue after clearing the physical control. |
| Repository and migration | Seed actual v1 and v2 layouts using frozen single-profile fixtures, including deliberate P1 empties/rebind and a partial legacy key. V1 store creation still succeeds. V2 keeps arenas, recovery drafts, image memberships/bytes, existing revisions and metadata. Inspect first next commit as schema 3 and physical database as version 2. Verify corrupt old data, unknown versions, writer lease, stale/aborted commits, simultaneous settings/draft writes, settings pending during another commit, retry and temporary mode. Rebind P2, interleave P1/audio edits, reload and compare each independent slot. |
| Archive unit | Stage historical `1/1` and `2/1`, encode and stage new `2/2`. V1 fixture retains draft + arena and starts empty library. V2/1 fixture retains a textured arena, image-backed draft, shared and unused image bytes. Assert settings opt-in/out for restore-as-new and replace, whole-settings replacement, identical P1/others and rollback. Re-export a legacy P1 profile near 64 KiB beside three additional profiles. Reject unsupported or mismatched versions, missing/duplicate/extra slot paths and mapping conflicts, unsafe/unlisted paths, wrong image hash, dimension/library discrepancy and over-limit entries. Keep the near-limit library round trip. |
| Production Chromium | Use `addInitScript` to supply controllable Gamepad snapshots and hot-plug events without production instrumentation. In the Mapper select P2, prevent P1 and unassigned devices from capturing, capture P2 raw button/stick, move a same-slot duplicate through modal, verify assigned labels, Cancel, per-slot export and Reset Defaults. Rebind again, flush/reload in real IndexedDB, observe P2 unassigned with the saved edit, and reassign a pad. Export `.vpg`, stage in a clean browser and verify opt-in round trip. Exercise opt-out and old controls plus imported texture/draft recovery through the existing S1–S3 suite, preserving P1 mapped menu/Arena/Save Data controls. |
| Chromium combat/WebGL | Run all 31 original tests and the new multiplayer spec. In 2-player mode observe keyboard P1 and a sparse-index P2 Gamepad move and press different actions on the same logic tick. In 4-player mode use three mock gamepads (two with identical IDs) plus P1 and verify independent word/position traces. Test unassigned/idle neutrality, assignment transfer, disconnect mid-hold, explicit rejoin while held, release/center and fresh activation, blur/resume and P2 opt-out. Test P2 Start only affects P2 words. P1 Start freezes ticks, pause/menu honors only P1, and a held input or stale edge cannot act on resume. Repeat anchored state/pin probes and renderer status with no page or WebGL errors. |

Stage 2A acceptance runs `npm run typecheck`, `npm test -- --maxWorkers=2`, `npm run test:browser` and `npm run test:browser:combat`. Use the existing Chromium executable override if needed. Run the standard production build/browser command in disposable output or a disposable checkout if the build would overwrite tracked `dist/`. Require all cases in both original combat specs to pass alongside the new tests. The compatibility arguments above are based on the audited source. Stage 1 verified the document and its links. The recorded test counts come from the handoff. [Package scripts](../../package.json), [production Playwright config](../../playwright.config.ts), [combat Playwright config](../../playwright.combat.config.ts), [persistence verification](save-storage.md#verification)

### Physical-controller smoke test

1. Start with Keyboard & Mouse on P1 and three unassigned slots. Connect one pad and expose it with a button press. Assign it to P2, verify the standard directions, face buttons, shoulders, triggers and both sticks, and rebind a P2 button. Verify native Controls selection and P1 menu navigation remain usable.
2. Connect two identical controllers. Verify the same model labels can be distinguished by gamepad number, that duplicate assignment names its owner, and that either controller can hold the same button while its wrestler moves independently. Run the 2- and 4-participant layouts when the hardware is available.
3. Unplug P2 with a trigger held and stick deflected. Confirm P2 is neutral, P1 continues, and the status names P2's disconnected device. Replug with the same index and also with a changed enumeration order. Confirm explicit rejoin/reassignment, center/release, then verify a new gesture moves only its assigned wrestler. Switch Controller 2 → Idle → Controller 2 mid-hold in the Match Dev Tool when Stage 2B/2C is wired.
4. Alt-Tab out with a key and gamepad control held, then release outside the window and return. Verify no ghost tap or stuck input. Repeat using Match Pause. Test that P2 cannot pause/resume and P1 can resume with fresh Start. Switch P1 to a gamepad and test all P1 menu/pause functions and native recovery by reselecting Keyboard & Mouse.
5. Reload and restore a backup with settings enabled. Verify P2's customized mapping returns, existing arenas/drafts/imported textures load, and device assignments come from the new session defaults. Repeat restore with settings unchecked to verify local P1–P4 mappings persist.

## User decisions

These recommendations define the Stage 2A examples. Confirm or revise them before implementation.

| ID | Choice to confirm | Recommended contract |
| --- | --- | --- |
| D1 | One device per slot or concurrent Keyboard & Mouse plus a gamepad for P1 | One active device per slot. P1 defaults to Keyboard & Mouse and can explicitly switch to a gamepad. P2–P4 start unassigned and are gamepad-only. |
| D2 | Standard Gamepad preset and P1 default treatment | Approve the full §2 preset for P2–P4. Fresh/reset P1 carries both binding families. Migrated P1 is copied as saved. P1 can explicitly reset just the gamepad family. |
| D3 | Persist device preferences or use session assignments | Session-only, no hardware identity in IndexedDB or backups. Keep assignments across screens and save changes within the session. |
| D4 | Automatically resume a disconnected gamepad or require explicit rejoin | Keep its reservation, require explicit rejoin even at matching index and ID, and require release/center before input. A new index or ID requires selection. |
| D5 | Where to version the storage change | DB remains 2, workspace advances to 3, archive format stays 2 with controls component version 2 and four bounded profile entries. Accept both historical formats. An opt-in old-settings restore populates P2–P4 from defaults. |
| D6 | Rebind replacement, Escape and portable per-slot export | Replace the captured device family on the target row, keep the other family, retain the conflict dialog, reserve Escape for gamepad capture cancel and allow Escape as a keyboard binding. Export one slot's profile per JSON. |
| D7 | Menu and pause ownership, including native recovery | P1 alone supplies mapped navigation and Match Pause. The active capture temporarily listens to the selected slot. Explicit native UI actions remain usable, including device recovery. |
| D8 | Sandbox entry and Match Dev Tool opponent default | Start the Sandbox in running four-wrestler Single pad mode with the existing Pause → Step workflow and explicit 2/4-participant multiplayer choices. In the Match Dev Tool default P2 to Idle, offer Controller 2, and show CPU disabled. |
| D9 | Combat behavior when an input writer changes or is suspended mid-gesture | Clear buffered input and cancel unselected tap/hold attempts. Continue already-selected actions and existing pairs. |
