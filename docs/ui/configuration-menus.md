# Configuration Menus

The shared Configuration Menus kit in `src/ui/configuration-menus/` gives the Settings screens the same arena backdrop, pixel typography, preview frame, menu bars and controller hints.

- [Arena Viewer](../../src/ui/ArenaViewer.vue) shows bundled and browser-saved arenas, then opens the selected arena for camera inspection.
- [Arena Editor](../../src/ui/ArenaEditor.vue) lists arenas to edit or clone and hosts the live preview while editing a draft. The Save action writes to the active browser save. A repository save action is available when the Vite development endpoint reports that it can write.
- [Controls](../../src/ui/ControlMapper.vue) pairs an interactive N64 diagram with the selected player’s device and bindings.
- [Character Editor](../../src/ui/CharacterEditor.vue) uses shared menu controls
  for profile, appearance, moves, fighting style, parameters, and relationships.
- [Save Data](../../src/ui/SaveData.vue) uses the same frame and bars for local saves, Exhibition progress, portable backups and the image library.

---

## 1. Visual Design Language

### Atmosphere & Layer Stack
Every Configuration Menu shares a consistent z-ordered composition over a full-viewport (`position: absolute; inset: 0`) canvas:

| Layer | `z-index` | Visual Role |
|---|---|---|
| Arena Backdrop | `0` | Full-bleed blurred crowd artwork (`assets/ui/textures/artwork/arena1.png`, `blur(3.5px)`, `brightness(0.74)`). |
| Radial Vignette | `1` | Atmospheric radial dark gradient focusing eye weight toward the menu bars and preview booth. |
| Preview Booth | `2` | Persistent purple/magenta perspective wireframe corner (`PurpleGridBooth`) behind a WebGL stage or 2D preview, framed in a 10px luminous lavender border on sub-screens. |
| Booth HUD Pills | `3` | Compact single-line status pills pinned clear of overlapping menu rails. |
| Menu Layers | `6–8` | Translucent cobalt-blue menu bars overlapping the booth frame; active bar lifts to `z-index: 4` within its stack and widens via `scaleX(1.045)`. |
| Breadcrumb Header & `BACK` | `12` | Top-left Three-level breadcrumb and optional top-right Back action. |
| Controller Hint Bar | `15` | Persistent dark translucent bottom strip showing N64 controller icons + contextual actions. |
| Modal Picker | `30` | Darkened scrim + lavender-bordered grid picker (`ConfigQuickPicker`). |
| Toast Banner | `40` | Centered transient confirmation/error pill (`cfg-toast`). |

### Typography
Fonts are declared in [src/ui/global.css](../../src/ui/global.css) from bundled offline assets under `assets/ui/fonts/`:

| Role | CSS Token | Font Face | Styling Rules |
|---|---|---|---|
| Screen breadcrumbs & modal titles | `--vpg-font-cfg-display` | `VPG Retropix` (`retropix/retropix.otf.woff2`, `.otf`, `.ttf`) | Uppercase, native pixel weight (`400`), `-webkit-font-smoothing: none`, `letter-spacing: 0.1em`, crisp hard drop shadow (`2px 2px 0 rgba(5, 8, 18, 0.92)`). |
| Menu bars, buttons, values, picker cells, readouts & controller bar | `--vpg-font-pixel` | `VPG Retropix` (`retropix/retropix.otf.woff2`, `.otf`, `.ttf`) | Uppercase, native pixel weight (`400`), `-webkit-font-smoothing: none`, `letter-spacing: 0.06em–0.08em`. Both `400` and `700` map to the regular face to prevent synthetic faux-bold smudging. |

### Colour Palette & CSS Tokens
All tokens live in `:root` inside [src/ui/global.css](../../src/ui/global.css):

| Token | Value | Usage |
|---|---|---|
| `--vpg-cfg-bg` | `#070914` | Root screen fallback behind the blurred arena image. |
| `--vpg-cfg-text` | `#f4f8ff` | Idle button/bar label colour. |
| `--vpg-cfg-text-active` | `#0e071a` | High-contrast dark ink on highlighted lavender bars. |
| `--vpg-cfg-crumb-primary` | `#b6ff74` | Level-1 breadcrumb (neon lime, e.g., `CHARACTER OPTIONS`). |
| `--vpg-cfg-crumb-secondary` | `#46a6ff` | Level-2 breadcrumb (electric blue, indented, e.g., `APPEARANCE`, `MOVES`). |
| `--vpg-cfg-crumb-tertiary` | `#f4f7ff` | Level-3 breadcrumb (white, e.g., `HEAD`, `GRAPPLING`). |
| `--vpg-cfg-bar-idle` | Cobalt gradient (`rgba(34, 76, 150, 0.96)` → `0.62`) | Idle menu bar fading gently on the right edge. |
| `--vpg-cfg-bar-active` | Lavender gradient (`#e0c7ff` → `#cca8ff` → `#b58bff`) | Highlighted D-Pad cursor bar. |
| `--vpg-cfg-bar-typing` | Cyan gradient (`#a8e4ff` → `#7cc8ff`) | Inline text editing highlight. |
| `--vpg-cfg-bar-danger` | Coral-red gradient (`#ffb4be` → `#ff7b8d`) | Destructive confirmation highlight (Delete / Revert). |
| `--vpg-cfg-frame-border` | `#cca8ff` | 10px preview booth frame and 4px modal border. |
| `--vpg-cfg-frame-glow` | `rgba(176, 118, 255, 0.35)` | Outer glow around framed booths. |
| `--vpg-cfg-panel-bg` | `rgba(12, 16, 38, 0.88)` | Telemetry readouts and counter bars. |
| `--vpg-cfg-modal-bg` | `#101634` | Quick Picker and error panel background. |
| `--vpg-cfg-accent-lime` | `#b6ff74` | Active markers, `+ CREATE` stripe, filled stat ticks, success toasts. |
| `--vpg-cfg-accent-amber` | `#ffd089` | `EDITED` status badges. |
| `--vpg-cfg-accent-danger` | `#ff7b8d` | Error toasts and destructive alerts. |

---

## 2. Booth Layout Modes

`ConfigPreviewBooth` repositions the preview host when its `layout` prop changes. Keep the same booth and canvas mounted while switching layouts to preserve the WebGL context.

```
split-right (Roster / Hub)          framed-center (2-Col Hub)          framed-moves / framed-rail
┌───────────────┬──────────┐        ┌──────────────────────────┐       ┌──────────────────────────┐
│ BREADCRUMB    │     BACK │        │ BREADCRUMB          BACK │       │ BREADCRUMB          BACK │
│               │  Purple  │        │  ┌────────────────────┐  │       │  ┌────────────────────┐  │
│  [ MENU BAR ] │  Booth   │        │[BAR]  Purple Booth  [BAR]│       │[BAR]   Purple Booth   │  │
│  [ ACTIVE   ] │  (42%)   │        │[BAR]    (center)    [BAR]│       │[ACTIVE] (viewport     │  │
│  [ MENU BAR ] │          │        │[BAR]                [BAR]│       │[BAR]    shifted right)│  │
│               │          │        │  └────────────────────┘  │       │  └────────────────────┘  │
└───────────────┴──────────┘        └──────────────────────────┘       └──────────────────────────┘
```

| `layout` prop | Host Geometry | Canvas Viewport Offset | Typical Screen |
|---|---|---|---|
| `"split-right"` | `top: 0; bottom: 0; left: 58%; right: 0` | `left: 0; width: 100%` | Roster selection and other menus with a wide left pane |
| `"framed-center"` | `top: 19%; bottom: 11%; left: 8%; right: 8%` | `left: 0; width: 100%` | Two-column menus and Save Data |
| `"framed-moves"` | `top: 21%; bottom: 11%; left: 9%; right: 8%` | `left: 26%; width: 74%` | Narrow Left-Rail List (`MOVES` categories) |
| `"framed-moves-detail"` | `top: 21%; bottom: 11%; left: 9%; right: 8%` | `left: 33%; width: 67%` | Medium Left-Rail Scroll List (`MOVES > GRAPPLING`) |
| `"framed-rail"` | `top: 21%; bottom: 11%; left: 9%; right: 8%` | `left: 36%; width: 64%` | Arena Viewer picker and Arena Editor |
| `"fullscreen"` | `inset: 0; border: 0; box-shadow: none` | `left: 0; width: 100%` | Full-viewport inspection |

---

## 3. Interaction & Controller Contract

Interactive screens register a mapped menu listener through [InputRouter](../../src/game/InputRouter.ts) with `inputRouter.openMenu(listener)`. A listener returns `true` for handled input. Close the scope when the screen unmounts. The router owns keyboard and gamepad mappings plus the active menu or capture scope.

- **Arena Viewer** uses Up and Down to browse the arena list, A to open an arena and B to close the scene or return to the Settings menu. In the scene, the stick controls orbit and the C buttons control zoom. Mouse drag and scroll also control the camera.
- **Arena Editor** adds Z to clone in the picker and save in the editing workspace. In the editor, D-pad inputs navigate controls and change values. The stick and C buttons control the camera. While typing, B leaves the field and ordinary keys go to the input. The picker suppresses pointer hover after a mapped move until the pointer moves.
- **Controls** uses [spatial navigation](../../src/ui/spatialNavigation.ts) across the diagram and binding bars. Up from the first binding row reaches Assigned Device, then Player slot. Left and Right change either picker. Rebinding uses `inputRouter.openCapture(slot, handlers)` for the selected player and a separate menu scope for confirming conflicts.
- **Save Data** uses [useMenuForm](../../src/ui/menuForm.ts) so keyboard, mouse and mapped controller inputs work with native fields. The D-pad moves focus across enabled fields in two dimensions. Press A on a select to enter edit mode, then use the D-pad to step through enabled options. Press A or B to leave select editing. Outside an edit, B goes back or cancels the staged restore.
- **Audio** goes through the Main Menu’s active lease and [menu cues](../../src/audio/menuAudio.ts).

---

## 4. Reusable Component Reference

Import components and types from `@/ui/configuration-menus`:

```ts
import {
  ConfigScreenShell,
  ConfigBreadcrumbHeader,
  ConfigMenuBar,
  ConfigParamMeter,
  ConfigPreviewBooth,
  ConfigQuickPicker,
  ConfigControllerBar,
  PurpleGridBooth,
  type ConfigBarVariant,
  type ConfigBoothLayout,
  type ConfigPickerItem,
} from "@/ui/configuration-menus";
```

### `ConfigScreenShell`
Full-viewport backdrop, vignette, layer slots, and toast notifications.

- **Props**:
  - `ariaLabel?: string` (default `"Configuration menu"`)
  - `screenClass?: string` — optional modifier class for current sub-screen
  - `backdropAsset?: string` — a bundled asset resolved through [the asset registry](../../src/data/assets.ts) (default `"assets/ui/textures/artwork/arena1.png"`)
  - `toastMessage?: string`
  - `toastError?: boolean`
- **Slots**: `stage`, `header`, default (foreground menu sections), `overlay`, `footer`.
- **Events**: `pointermove(event: PointerEvent)`.

### `ConfigBreadcrumbHeader`
Three-tier lime → blue → white breadcrumb header paired with the optional top-right Back bar (`data-nav-back`).

- **Props**:
  - `top: string` — Level-1 lime heading (`<h1>`)
  - `second?: string` — Level-2 electric-blue heading (`<h2>`)
  - `secondClass?: string` — optional class attached to the Level-2 heading (e.g., `"panel__title"`)
  - `third?: string` — Level-3 white heading (`<h3>`)
  - `rootScale?: boolean` — enlarges Level-1 heading on root/hub screens
  - `showBack?: boolean` (default `true`)
  - `backActive?: boolean` — highlights the `BACK` bar in lavender when D-Pad focused
  - `backDisabled?: boolean` — disables the top-right action bar while saving
  - `backLabel?: string` (default `"BACK"`)
- **Events**: `back()`, `backHover()`.

### `ConfigMenuBar`
Core cobalt-blue → luminous-lavender bar button/row rendered in **VPG Retropix**.

- **Props**:
  - `as?: "button" | "div"` (default `"button"`; pass `"div"` when nesting inner arrow `<button>`s or `<input>`s so HTML remains valid)
  - `variant?: "default" | "option" | "category" | "roster" | "clip" | "value" | "param" | "back"`
  - `active?: boolean` — applies luminous lavender highlight, dark ink, and horizontal pop (`scaleX(1.045)`)
  - `typing?: boolean` — electric cyan highlight for active inline text entry
  - `danger?: boolean` — coral-red highlight when active for destructive confirmations
  - `accentLeft?: boolean` — 4px neon-lime left stripe (e.g., `+ CREATE NEW`)
  - `gapBefore?: boolean` — adds vertical group break above the bar
- **Slots**: default slot for label or structured key/value content.

### `ConfigParamSlider`
Two-part retro parameter slider matching the `PARAMETERS` (`OFFENSE` / `DEFENSE`) mockup: a `ConfigMenuBar` category header paired with a white horizontal slider rail and rounded white numeric capsule thumb.

- **Props**:
  - `label: string` — displayed centered in the cobalt → lavender bar
  - `ariaLabel?: string` — accessible slider label (defaults to `label`)
  - `value: number`
  - `min?: number` (default `1`)
  - `max?: number` (default `5`)
  - `active?: boolean` — highlights the header bar in lavender and adds a lavender halo to the pill thumb
- **Events**: `hover()`, `step(delta: number)`, `change(value: number)`.

### `ConfigParamMeter`
Segmented retro progress/stat bar designed for the middle column of `<ConfigMenuBar variant="param">`.

- **Props**:
  - `value: number`
  - `max: number`
  - `active?: boolean` — flips segment colours from lime-green to cobalt-blue for contrast on lavender bars

### `ConfigPreviewBooth` & `PurpleGridBooth`
Purple perspective wireframe booth hosting a WebGL `<canvas class="stage-canvas">` or 2D preview.

- **Props (`ConfigPreviewBooth`)**:
  - `layout: ConfigBoothLayout` (`"split-right" | "framed-center" | "framed-moves" | "framed-moves-detail" | "framed-rail" | "fullscreen"`)
  - `centerX?: number` (default `500`) — vertical V-corner seam in `0..1000` SVG viewBox units
  - `loading?: boolean`
  - `loadingLabel?: string` (default `"LOADING…"`)
- **Slots**: default (typically `<canvas class="stage-canvas">`), `hud-bottom`, `hud-top-left`.
- **Standalone (`PurpleGridBooth`)**: accepts `centerX?: number` to render only the perspective SVG corner walls.

### `ConfigQuickPicker`
Modal grid for long style lists (three columns) or colour palettes (four columns with swatches). The owning screen handles mapped cursor movement and paging.

- **Props**:
  - `title: string`
  - `windowItems: readonly ConfigPickerItem[]` — visible page slice (`{ value, label, colour? }`)
  - `totalCount: number`
  - `offset: number` — slice start index
  - `cursor: number` — active global item index
  - `currentValue: number | string` — marks saved item with a lime border
  - `isColour?: boolean` — switches to 4-column swatch grid
- **Events**: `hover(index: number)`, `choose(index: number)`, `close()`.

### `ConfigControllerBar`
Bottom N64 controller legend strip backed by [src/ui/controllerIcons.ts](../../src/ui/controllerIcons.ts).

- **Props**:
  - `hints: readonly ControllerHintItem[]` — array of `{ icons: ControllerIconKey[], label: string }` where icon keys are `"dPad" | "stick" | "a" | "b" | "c" | "l" | "r" | "z" | "start"`.

---

## 5. Minimal Authoring Example

```vue
<template>
  <ConfigScreenShell aria-label="Match Rules" :toast-message="toast" @pointermove="ignoreHover = false">
    <ConfigPreviewBooth layout="framed-rail" :center-x="340">
      <canvas ref="canvas" class="stage-canvas" />
    </ConfigPreviewBooth>

    <ConfigBreadcrumbHeader
      top="EXHIBITION"
      second="MATCH RULES"
      :back-active="focusBack"
      @back="$emit('back')"
      @back-hover="focusBack = true"
    />

    <section class="rules-rail">
      <ConfigMenuBar
        v-for="(rule, idx) in rules"
        :key="rule.id"
        as="div"
        variant="param"
        :active="!focusBack && cursor === idx"
        @mouseenter="!ignoreHover && (focusBack = false, cursor = idx)"
      >
        <span>{{ rule.label }}</span>
        <ConfigParamMeter :value="rule.value" :max="rule.max" :active="!focusBack && cursor === idx" />
        <strong>{{ rule.value }}</strong>
      </ConfigMenuBar>
    </section>

    <ConfigControllerBar
      :hints="[
        { icons: ['dPad'], label: 'MOVE · ◀▶ CHANGE' },
        { icons: ['a'], label: 'CONFIRM' },
        { icons: ['b'], label: 'BACK' },
      ]"
    />
  </ConfigScreenShell>
</template>
```
