<!-- Vue presentation module. Teaching focus: how reactive screen state calls domain stores and presents results without owning gameplay rules. File: src/ui/ArenaEditor.vue -->
<template>
  <div class="editor">
    <!-- Pick what to work on (Configuration Menus design language). -->
    <ConfigScreenShell
      v-if="!draft"
      aria-label="Arena Editor"
      screen-class="start"
      @pointermove="ignoreHover = false"
    >
      <ConfigPreviewBooth class="arena-booth" layout="framed-rail" :center-x="680">
        <div class="stage-canvas preview-stage">
          <div class="preview">
            <img
              v-if="startPreviewUrl"
              class="preview__image"
              :src="startPreviewUrl"
              :alt="`${startSelected?.displayName} preview`"
            />
            <div v-else class="preview__empty">No preview</div>
          </div>
        </div>

        <template v-if="startSelected" #hud-bottom>
          <span class="booth-pill booth-pill--name">{{ startSelected.displayName }}</span>
          <span class="booth-pill">{{ startSelected.id }}</span>
          <span class="booth-pill booth-pill--dim">
            {{ isBundledArena(startSelected.id) ? "Bundled · clones on edit" : "Custom" }}
          </span>
        </template>
      </ConfigPreviewBooth>

      <ConfigBreadcrumbHeader
        top="COMMISSIONER"
        second="Arena Editor"
        back-label="Back to Commissioner"
        @back="chooseStart(backIndex)"
      />

      <aside class="arena-rail" aria-label="Arenas">
        <p class="rail-meta start__warning">
          Selecting a bundled arena creates a custom copy in the selected save.
        </p>

        <ul class="rows">
          <li
            v-for="(arena, index) in arenas"
            :key="arena.id"
            class="arena-entry"
            @mouseenter="!ignoreHover && (startCursor = index)"
          >
            <ConfigMenuBar
              variant="clip"
              class="row"
              :class="{ 'row--active': index === startCursor && !startFocusClone }"
              :active="index === startCursor && !startFocusClone"
              @click="chooseStart(index)"
              @focus="startCursor = index; startFocusClone = false"
            >
              <span class="row__name">{{ arena.displayName }}</span>
            </ConfigMenuBar>
            <ConfigMenuBar
              v-if="index === startCursor"
              variant="clip"
              class="row__clone"
              :class="{ 'row__clone--active': index === startCursor && startFocusClone }"
              :active="index === startCursor && startFocusClone"
              @click="startClone(arena.id)"
              @focus="startCursor = index; startFocusClone = true"
            >
              Clone
            </ConfigMenuBar>
          </li>
          <li>
            <ConfigMenuBar
              variant="clip"
              class="row row--back"
              :class="{ 'row--active': startCursor === backIndex }"
              :active="startCursor === backIndex"
              @click="chooseStart(backIndex)"
              @focus="startCursor = backIndex"
              @mouseenter="!ignoreHover && (startCursor = backIndex)"
            >
              <span class="row__name">Back</span>
            </ConfigMenuBar>
          </li>
        </ul>
      </aside>

      <ConfigControllerBar :hints="startControllerHints" />
    </ConfigScreenShell>

    <!-- Editing (Configuration Menus design language: docs/ui/configuration-menus.md). -->
    <ConfigScreenShell
      v-else
      aria-label="Arena Editor"
      screen-class="work"
      @focusin="onPanelFocusIn"
    >
      <ConfigPreviewBooth
        class="arena-booth"
        layout="framed-rail"
        :center-x="360"
      >
        <canvas ref="canvas" class="stage-canvas work__canvas" :data-active="previewReady" />

        <template v-if="loading" #hud-top-left>
          <span class="booth-pill work__loading">Rendering&hellip;</span>
        </template>

        <template #hud-bottom>
          <span class="booth-pill booth-pill--name">{{ draft.displayName || draft.id }}</span>
          <span class="booth-pill">{{ draft.id }}</span>
          <span class="booth-pill booth-pill--dim">STAGE: {{ stageDisplayName }}</span>
          <span class="booth-pill booth-pill--dim">{{ autoPreview ? "LIVE PREVIEW" : "MANUAL PREVIEW" }}</span>
        </template>
      </ConfigPreviewBooth>

      <ConfigBreadcrumbHeader
        top="ARENA OPTIONS"
        :back-active="focusIndex === 0 && !fieldEditing"
        :second="creating ? 'New arena' : draft.displayName || draft.id"
        second-class="panel__title"
        back-label="Discard draft"
        :back-disabled="saving"
        @back="closeDraft"
      />

      <aside
        ref="panel"
        class="panel"
        :class="{ 'panel--typing': fieldEditing }"
        @pointerdown="onPanelPointerDown"
      >
        <fieldset class="panel__body" :disabled="saving">
          <!-- Identity -->
          <section class="group">
            <h3 class="group__title">Identity</h3>

            <label class="field cfg-field">
              <span class="field__label">Arena ID</span>
              <input
                v-model.trim="draft.id"
                class="field__input"
                :disabled="!creating"
                spellcheck="false"
              />
            </label>
            <p v-if="idError" class="field__error">{{ idError }}</p>
            <p v-if="!creating" class="field__note">
              Clone this arena to create one with a different ID.
            </p>

            <label class="field cfg-field">
              <span class="field__label">Display name</span>
              <input v-model="draft.displayName" class="field__input" />
            </label>

            <label class="field cfg-field">
              <span class="field__label">Preview image</span>
              <select v-model="draft.previewImage" class="field__input">
                <option value="">(none)</option>
                <option v-for="p in previews" :key="p" :value="p">
                  {{ shortPath(p) }}
                </option>
              </select>
            </label>
          </section>

          <!-- Environment. The stage decides which pieces fit. -->
          <section class="group">
            <h3 class="group__title">Stage</h3>

            <label class="field cfg-field">
              <span class="field__label">Stage</span>
              <select
                class="field__input"
                :value="draft.stage"
                @change="onStageChange($event)"
              >
                <option v-for="s in stages" :key="s.id" :value="s.id">
                  {{ s.displayName }}
                </option>
              </select>
            </label>

            <label v-for="piece in pieceFields" :key="piece.kind" class="field cfg-field">
              <span class="field__label">{{ piece.label }}</span>
              <select
                v-model="draft[piece.kind]"
                class="field__input"
                :disabled="piece.options.length < 2"
              >
                <option v-for="g in piece.options" :key="g" :value="g">
                  {{ shortPath(g) }}
                </option>
              </select>
            </label>

            <p class="field__note">
              The floor, barricade and outer bowl are modelled to meet this
              stage, so only the pieces that fit it are offered. Changing the
              stage re-picks all three.
            </p>
          </section>

          <!-- One row per slot: its texture and the colours that tint it. -->
          <section
            v-for="section in slotSections"
            :key="section.title"
            class="group"
          >
            <h3 class="group__title">{{ section.title }}</h3>

            <div v-for="slot in section.slots" :key="slot.id" class="slot">
              <label v-if="slot.folders.length" class="field cfg-field">
                <span class="field__label">{{ slot.label }}</span>
                <select
                  :value="textureValue(slot)"
                  class="field__input"
                  @change="setTexture(slot, $event)"
                >
                  <option value="">(from the model)</option>
                  <option v-for="t in textureOptions[slot.id]" :key="t" :value="t">
                    {{ fileLabel(t) }}
                  </option>
                  <!-- Any imported image fits any texture slot; folders only sort the bundled art. -->
                  <optgroup v-if="library.length" label="Imported images">
                    <option v-for="image in library" :key="image.id" :value="imageRef(image.id)">
                      {{ image.name }} ({{ image.width }}&times;{{ image.height }})
                    </option>
                  </optgroup>
                </select>
              </label>
              <button
                v-if="slot.folders.length"
                class="btn slot__import"
                :disabled="importing"
                @click="chooseImport(slot)"
              >
                {{ importing && importSlot === slot ? "Importing…" : "Import image…" }}
              </button>
              <span v-else class="field__label slot__label">
                {{ slot.label }}
              </span>

              <div v-if="slot.colors.length" class="tints">
                <label
                  v-for="color in slot.colors"
                  :key="color.key"
                  class="tint"
                  :title="color.key"
                >
                  <span v-if="color.label" class="tint__label">
                    {{ color.label }}
                  </span>
                  <input
                    type="color"
                    class="tint__swatch"
                    :value="swatchValue(slot, color.key)"
                    @input="setColor(slot, color.key, $event)"
                  />
                  <input
                    type="range"
                    class="tint__alpha"
                    min="0"
                    max="100"
                    :value="alphaValue(slot, color.key)"
                    :title="`Strength ${alphaValue(slot, color.key)}%`"
                    @input="setAlpha(slot, color.key, $event)"
                  />
                  <button
                    class="btn btn--icon"
                    title="Clear this tint"
                    :disabled="!hasColor(slot, color.key)"
                    @click="clearColor(slot, color.key)"
                  >
                    &times;
                  </button>
                </label>
              </div>
            </div>
          </section>

          <input
            ref="imagePicker"
            type="file"
            accept="image/png,image/jpeg"
            hidden
            @change="onImageChosen"
          />

          <p v-if="strayKeys.length" class="field__error">
            This file sets keys the editor has no control for:
            {{ strayKeys.join(", ") }}. Stage materials are baked into the
            stage GLB now, so saving will drop them.
          </p>
        </fieldset>

        <p v-if="fieldEditing" class="field__note">Typing · {{ keyFor("b") }} to stop</p>

        <footer class="panel__foot">
          <label class="toggle cfg-field">
            <input v-model="autoPreview" type="checkbox" />
            <span>Live preview</span>
          </label>
          <div class="panel__actions">
            <ConfigMenuBar variant="category" :disabled="loading" @click="refreshPreview">Refresh</ConfigMenuBar>
            <ConfigMenuBar v-if="canDelete" variant="category" danger :disabled="saving || importing" @click="confirmDelete = true">
              Delete Arena…
            </ConfigMenuBar>
            <ConfigMenuBar
              variant="category"
              accent-left
              title="Save to browser"
              :disabled="!canSave || !!idError || saving"
              @click="save"
            >
              {{ saving ? "Saving…" : "Save" }}
            </ConfigMenuBar>
            <ConfigMenuBar
              v-if="repositoryWritable"
              variant="category"
              :disabled="!!idError || saving"
              @click="saveToRepository"
            >
              Save to repository
            </ConfigMenuBar>
          </div>
        </footer>

        <div v-if="confirmDelete" class="panel__status panel__confirm" role="group" aria-label="Confirm arena deletion">
          <p>Delete the saved arena “{{ savedArenaName }}”?</p>
          <div class="panel__actions">
            <ConfigMenuBar variant="category" danger :disabled="saving" @click="deleteArena">Delete Arena</ConfigMenuBar>
            <ConfigMenuBar variant="category" :disabled="saving" @click="confirmDelete = false">Cancel</ConfigMenuBar>
          </div>
        </div>

        <p v-if="status" class="panel__status" :class="{ 'panel__status--bad': statusBad }">
          {{ status }}
        </p>
        <p v-if="warnings.length" class="panel__status panel__status--bad">
          {{ warnings.join(" / ") }}
        </p>
      </aside>

      <ConfigControllerBar :hints="editControllerHints" />
    </ConfigScreenShell>
  </div>
</template>

<script lang="ts">
import { defineComponent, markRaw } from "vue";
import { ArenaSummary, arenaById, availableArenas, isBundledArena } from "@/data/arenas";
import {
  ArenaDraft,
  PIECE_KINDS,
  TextureSlot,
  availablePreviews,
  cloneArena,
  draftFromArena,
  draftToArenaData,
  draftToJson,
  existingIds,
  idProblem,
  pieceOptions,
  selectStage,
  slotTextureOptions,
  unknownKeys,
} from "@/data/arenaDraft";
import { slotSections } from "@/data/textureSlots";
import { PieceKind, availableStages } from "@/data/stages";
import { repositorySaveAvailable, saveArena, saveAvailable, saveRepositoryArena } from "@/data/arenaStore";
import { importImageFile, saves } from "@/data/save/runtime";
import { copy, type LibraryImage } from "@/data/save/types";
import { describeImage, userImageRef } from "@/data/save/images";
import { ArenaScene } from "@/renderer/ArenaScene";
import { isMenuDown, isMenuLeft, isMenuRight, isMenuUp, menuDirection, type VirtualInput } from "@/game/VirtualController";
import { inputRouter } from "@/game/InputRouter";
import { PadControl, describeBinding, keysForControl } from "@/data/controls";
import { playMenuCue } from "@/audio/menuAudio";
import { stepSelectOption } from "./menuForm";
import { nextSpatialElement } from "./spatialNavigation";
import type { ControllerHintItem } from "./controllerIcons";
import {
  ConfigBreadcrumbHeader, ConfigControllerBar, ConfigMenuBar, ConfigPreviewBooth, ConfigScreenShell,
} from "./configuration-menus";

const START_HINTS: readonly ControllerHintItem[] = [
  { icons: ["dPad"], label: "Move" },
  { icons: ["a"], label: "Edit" },
  { icons: ["z"], label: "Clone" },
  { icons: ["b"], label: "Back" },
];

const EDIT_HINTS: readonly ControllerHintItem[] = [
  { icons: ["dPad"], label: "Move / change" },
  { icons: ["a"], label: "Use" },
  { icons: ["stick", "c"], label: "Camera" },
  { icons: ["z"], label: "Save" },
  { icons: ["b"], label: "Discard draft" },
];

/** Inputs the camera responds to while the preview is up. */
const CAMERA_INPUTS = [
  "stickUp",
  "stickDown",
  "stickLeft",
  "stickRight",
  "cUp",
  "cDown",
];

/**
 * How long to wait after the last edit before re-rendering.
 *
 * A reload re-imports every GLB, and the largest arena part is over 10MB, so
 * rebuilding on each keystroke would make typing unusable. Long enough to let
 * a number be typed out, short enough to still feel like a live preview.
 */
const PREVIEW_DEBOUNCE_MS = 600;

/** How the three piece dropdowns are labelled. */
const PIECE_LABELS: Record<PieceKind, string> = {
  floor: "Floor",
  barricade: "Barricade",
  outer: "Arena outer",
};

/**
 * A tint the arena files write as `rgba(r, g, b, a)`.
 *
 * The panel edits it as a colour swatch plus a strength slider, because that is
 * what the value means in practice - the overlay is multiplied over the
 * texture, so alpha reads as "how much of this colour" rather than opacity.
 */
interface Tint {
  hex: string;
  /** 0-100, as the slider carries it. */
  alpha: number;
}

const NO_TINT: Tint = { hex: "#ffffff", alpha: 0 };

function parseTint(value: string | undefined): Tint {
  if (!value) return NO_TINT;

  const hex = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const digits =
      hex[1].length === 3
        ? [...hex[1]].map((c) => c + c).join("")
        : hex[1];
    return { hex: `#${digits.toLowerCase()}`, alpha: 100 };
  }

  const rgb = value
    .trim()
    .match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
  if (!rgb) return NO_TINT;

  const channel = (n: string) =>
    Math.min(255, Number(n)).toString(16).padStart(2, "0");
  return {
    hex: `#${channel(rgb[1])}${channel(rgb[2])}${channel(rgb[3])}`,
    alpha: Math.round((rgb[4] === undefined ? 1 : Number(rgb[4])) * 100),
  };
}

/**
 * A tint back as the schema spells it.
 *
 * Alpha is written as `0`, `1` or a leading-zero decimal, which is the only
 * form `css_color` in the arena schema accepts - `1.0` would be rejected on
 * save by the dev server's validator.
 */
function formatTint(tint: Tint): string {
  const n = parseInt(tint.hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const a = Math.round(tint.alpha) / 100;
  const alpha = a === 0 ? "0" : a === 1 ? "1" : String(a);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default defineComponent({
  name: "ArenaEditor",
  components: { ConfigBreadcrumbHeader, ConfigControllerBar, ConfigMenuBar, ConfigPreviewBooth, ConfigScreenShell },

  emits: ["back"],

  data() {
    return {
      draft: null as ArenaDraft | null,
      /** The id being edited, or null while creating a new arena. */
      editingId: null as string | null,
      previews: availablePreviews(),
      stages: availableStages(),
      slotSections: slotSections(),
      textureOptions: slotTextureOptions() as Record<string, string[]>,
      canSave: false,
      repositoryWritable: false,
      startControllerHints: START_HINTS,
      editControllerHints: EDIT_HINTS,
      saving: false,
      confirmDelete: false,
      importing: false,
      /** The slot an import in progress will dress. */
      importSlot: null as TextureSlot | null,
      loading: false,
      previewReady: false,
      autoPreview: true,
      status: "",
      statusBad: false,
      warnings: [] as string[],
      scene: null as ArenaScene | null,
      loadToken: 0,
      previewTimer: 0,
      /** Cursor on the arena list. */
      startCursor: 0,
      startFocusClone: false,
      ignoreHover: false,
      /** Which of the panel's controls the d-pad is on. */
      focusIndex: 0,
      /** True while a text field has the keyboard to itself. */
      fieldEditing: false,
      focusingFromMenu: false,
      stopMenuInput: null as (() => void) | null,
    };
  },

  computed: {
    arenas(): ArenaSummary[] { return availableArenas(); },

    creating(): boolean {
      return this.editingId === null;
    },

    savedArenaName(): string | undefined {
      return saves.activeSave.arenas.find(arena => arena.id === this.editingId)?.displayName;
    },

    canDelete(): boolean {
      return this.savedArenaName !== undefined;
    },

    /** The Back row sits after the arenas. */
    backIndex(): number {
      return this.arenas.length;
    },

    startSelected(): ArenaSummary | null {
      return this.arenas[this.startCursor] ?? null;
    },

    startPreviewUrl(): string | null {
      return this.startSelected?.previewUrl ?? null;
    },

    stageDisplayName(): string {
      return this.stages.find(stage => stage.id === this.draft?.stage)?.displayName ?? this.draft?.stage ?? "";
    },

    /** Ids that would collide with this draft's. */
    takenIds(): string[] {
      const ids = existingIds();
      return this.creating ? ids : ids.filter((id) => id !== this.editingId);
    },

    idError(): string | null {
      if (!this.draft) return null;
      return idProblem(this.draft.id, this.takenIds);
    },

    /** The three piece dropdowns, with the options this stage allows. */
    pieceFields(): { kind: PieceKind; label: string; options: string[] }[] {
      const draft = this.draft;
      if (!draft) return [];
      return PIECE_KINDS.map((kind) => ({
        kind,
        label: PIECE_LABELS[kind],
        options: pieceOptions(draft, kind),
      }));
    },

    /** The selected save's imported images, offered on every texture slot. */
    library(): LibraryImage[] {
      return saves.workspace.value ? saves.activeSave.images : [];
    },

    /** Texture keys in the file that no slot owns. */
    strayKeys(): string[] {
      return this.draft ? unknownKeys(this.draft) : [];
    },
  },

  watch: {
    startCursor() {
      this.$nextTick(() => {
        this.$el?.querySelector?.(".row--active")?.scrollIntoView({
          block: "nearest",
        });
      });
    },

    // Deep: the panel edits nested parts and texture maps in place.
    draft: {
      deep: true,
      handler() {
        if (!this.draft) return;
        this.persistDraft();
        if (this.autoPreview) this.schedulePreview();
      },
    },
  },

  async mounted() {
    this.stopMenuInput = inputRouter.openMenu(({ input }) => this.onMappedInput(input));
    this.restoreDraft();
    this.canSave = await saveAvailable();
    if (import.meta.env.DEV) this.repositoryWritable = await repositorySaveAvailable();
  },

  beforeUnmount() {
    this.stopMenuInput?.();
    window.clearTimeout(this.previewTimer);
    this.loadToken++;
    this.scene?.dispose();
    this.scene = null;
  },

  methods: {
    isBundledArena,

    onMappedInput(input: VirtualInput): boolean {
      // While editing a field, let it receive native characters / D-pad steps and use A or B to leave select/range mode.
      if (this.fieldEditing) {
        const el = this.panelFocusables()[this.focusIndex];
        if (el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && el.type === "range")) {
          if (input === "a" || input === "b") {
            this.stopFieldEditing();
            playMenuCue(input === "b" ? "back" : "toggle");
            return true;
          }
          const dir = menuDirection(input);
          if (dir) {
            this.adjustFocused(dir === "left" || dir === "up" ? -1 : 1);
            return true;
          }
          return false;
        }
        if (input !== "b") return false;
        this.stopFieldEditing();
        playMenuCue("toggle");
        return true;
      }
      if (!this.draft) return this.onStartKey(input);
      return this.onEditKey(input);
    },

    onStartKey(input: VirtualInput): boolean {
      if (isMenuUp(input)) this.moveStartCursor(-1);
      else if (isMenuDown(input)) this.moveStartCursor(1);
      else if (isMenuRight(input) && this.startCursor < this.backIndex && !this.startFocusClone) {
        this.startFocusClone = true;
        this.$nextTick(() => this.$el?.querySelector?.(".row__clone")?.focus({ preventScroll: true }));
        playMenuCue("move");
      } else if (isMenuLeft(input) && this.startFocusClone) {
        this.startFocusClone = false;
        this.$nextTick(() => this.$el?.querySelector?.(".row--active")?.focus({ preventScroll: true }));
        playMenuCue("move");
      } else if (input === "a") {
        if (this.startFocusClone && this.arenas[this.startCursor]) this.startClone(this.arenas[this.startCursor].id);
        else this.chooseStart(this.startCursor);
      } else if (input === "z" && this.arenas[this.startCursor]) this.startClone(this.arenas[this.startCursor].id);
      else if (input === "b") {
        playMenuCue("back");
        this.$emit("back");
      } else return false;
      return true;
    },

    /** The D-pad moves spatially across panel controls and the control stick drives the camera. */
    onEditKey(input: VirtualInput): boolean {
      if (input === "b") {
        if (this.confirmDelete && !this.saving) this.confirmDelete = false;
        else this.closeDraft();
      }
      else if (CAMERA_INPUTS.includes(input)) this.scene?.moveCamera(input);
      else if (input === "up" || input === "down" || input === "left" || input === "right") this.moveSpatialFocus(input);
      else if (input === "a") this.activateFocused();
      else if (input === "z") void this.save();
      else return false;
      return true;
    },

    /** The key currently bound to a pad control, for the on-screen hints. */
    keyFor(control: PadControl): string {
      const [binding] = keysForControl(control);
      return binding ? describeBinding(binding) : "unbound";
    },

    /**
     * Puts the d-pad on the panel's first editable control as a draft opens.
     *
     * The header's Close button is focusable and comes first in the DOM, but
     * opening the editor with the cursor on Close would be a strange place to
     * start, so the body's first control gets it instead.
     */
    beginEditing() {
      this.fieldEditing = false;
      this.focusIndex = 0;
      this.$nextTick(() => {
        const items = this.panelFocusables();
        const body = this.$el?.querySelector?.(".panel__body");
        const first = items.findIndex((el) => body?.contains(el));
        this.focusAt(first >= 0 ? first : 0, items);
      });
    },

    moveStartCursor(delta: number) {
      // The arenas plus the Back row.
      const count = this.arenas.length + 1;
      this.ignoreHover = true;
      this.startFocusClone = false;
      this.startCursor = (this.startCursor + delta + count) % count;
      playMenuCue("move");
    },

    chooseStart(index: number) {
      this.startCursor = index;
      if (index === this.backIndex) {
        playMenuCue("back");
        return this.$emit("back");
      }
      const arena = this.arenas[index];
      if (arena) this.editArena(arena.id);
    },

    /**
     * The panel's controls, in the order they appear.
     *
     * Read from the DOM rather than mirrored in a list here: the panel grows
     * and shrinks as parts and materials come and go, and a parallel list
     * would drift out of step with the template that actually renders them.
     */
    panelFocusables(): HTMLElement[] {
      const panel = this.$refs.panel as HTMLElement | undefined;
      if (!panel) return [];
      const back = this.$el.querySelector("[data-nav-back]") as HTMLElement | null;
      const controls = [...panel.querySelectorAll<HTMLElement>("input, select, button")];
      if (back) controls.unshift(back);
      return controls.filter(el => !el.matches(":disabled") && el.offsetParent !== null);
    },

    moveSpatialFocus(direction: "up" | "down" | "left" | "right") {
      const items = this.panelFocusables();
      if (!items.length) return;
      const current = items[this.focusIndex] ?? null;
      const next = nextSpatialElement(items, current, direction, { wrapVertical: true });
      if (next && next !== current) {
        this.focusAt(items.indexOf(next), items);
        playMenuCue("move");
      }
    },

    focusAt(index: number, items?: HTMLElement[]) {
      const list = items ?? this.panelFocusables();
      const el = list[index];
      if (!el) return;
      this.focusIndex = index;
      this.focusFromMenu(el);
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    },

    /** Adjust `<select>`, checkbox, or numeric/range inputs while editing. */
    adjustFocused(delta: number) {
      const el = this.panelFocusables()[this.focusIndex];
      if (!el) return;

      if (el instanceof HTMLSelectElement) {
        if (!stepSelectOption(el, delta < 0 ? -1 : 1)) return playMenuCue("deny");
        playMenuCue("move");
        return;
      }

      if (el instanceof HTMLInputElement) {
        if (el.type === "checkbox") {
          el.checked = !el.checked;
          el.dispatchEvent(new Event("change", { bubbles: true }));
          playMenuCue("toggle");
          return;
        }
        if (el.type === "range") {
          const cur = Number(el.value) || 0;
          const next = Math.max(0, Math.min(100, cur + delta * 5));
          if (next === cur) return playMenuCue("deny");
          el.value = String(next);
          el.dispatchEvent(new Event("input", { bubbles: true }));
          playMenuCue("move");
          return;
        }
        if (el.type === "number") {
          const step = Number(el.step) || 1;
          const value = (Number(el.value) || 0) + step * delta;
          // Trimmed to the step's own precision, so repeated presses do not
          // accumulate floating-point noise into the saved file.
          el.value = String(Number(value.toFixed(4)));
          el.dispatchEvent(new Event("input", { bubbles: true }));
          playMenuCue("move");
          return;
        }
      }
    },

    /** A on the focused control: press it, or start editing/typing into it. */
    activateFocused() {
      const el = this.panelFocusables()[this.focusIndex];
      if (!el) return;

      if (el instanceof HTMLButtonElement) {
        playMenuCue("select");
        return el.click();
      }

      if (el instanceof HTMLSelectElement) {
        this.fieldEditing = true;
        el.dataset.menuEditing = "true";
        playMenuCue("toggle");
        return;
      }

      if (el instanceof HTMLInputElement) {
        if (el.type === "checkbox") {
          el.checked = !el.checked;
          el.dispatchEvent(new Event("change", { bubbles: true }));
          playMenuCue("toggle");
          return;
        }
        if (el.type === "range") {
          this.fieldEditing = true;
          el.dataset.menuEditing = "true";
          playMenuCue("toggle");
          return;
        }
        // Text and number fields need real characters, so hand the keyboard
        // over until Back gives it back.
        this.startFieldEditing(el);
        return;
      }

      playMenuCue("deny");
    },

    startFieldEditing(el: HTMLInputElement) {
      this.fieldEditing = true;
      playMenuCue("toggle");
      el.focus({ preventScroll: true });
      el.select();
    },

    stopFieldEditing() {
      const cur = this.panelFocusables()[this.focusIndex];
      if (cur) delete cur.dataset.menuEditing;
      this.fieldEditing = false;
      this.focusFromMenu(cur);
    },

    focusFromMenu(el?: HTMLElement) {
      this.focusingFromMenu = true;
      el?.focus({ preventScroll: true });
      this.focusingFromMenu = false;
    },

    /**
     * Keeps the cursor wherever focus lands, so the pad and the mouse agree.
     *
     * Mapped focus moves the cursor. Tab and pointer focus enter native editing.
     */
    onPanelFocusIn(event: FocusEvent) {
      const el = event.target as HTMLElement | null;
      if (!el) return;
      const items = this.panelFocusables();
      const index = items.indexOf(el);
      if (index >= 0) this.focusIndex = index;
      if (!this.focusingFromMenu) {
        for (const item of items) {
          if (item !== el) delete item.dataset.menuEditing;
        }
        this.fieldEditing = el instanceof HTMLInputElement && (el.type === "text" || el.type === "number");
      }
    },

    /** A click into a text field is an intent to type, unlike arriving there. */
    onPanelPointerDown(event: PointerEvent) {
      const el = event.target as HTMLElement | null;
      for (const item of this.panelFocusables()) delete item.dataset.menuEditing;
      if (
        el instanceof HTMLInputElement &&
        (el.type === "text" || el.type === "number")
      ) {
        this.fieldEditing = true;
      } else {
        this.fieldEditing = false;
      }
    },

    shortPath(path: string): string {
      return path.replace(/^assets\/(glb|textures)\//, "");
    },

    /**
     * A texture's filename alone, without its folder or extension.
     *
     * The folder is already implied by the row the dropdown sits on - every
     * option under "Canvas" comes from the canvas folder - so repeating it
     * would only make the names harder to tell apart.
     */
    fileLabel(path: string): string {
      return path.split("/").pop()?.replace(/\.[^.]+$/, "") ?? path;
    },

    editArena(id: string) {
      if (isBundledArena(id)) return this.startClone(id);
      const arena = arenaById(id);
      if (!arena) return playMenuCue("deny");
      playMenuCue("select");
      this.editingId = id;
      this.draft = draftFromArena(arena);
      this.beginEditing();
      this.openPreview();
    },

    startClone(id: string) {
      const source = arenaById(id);
      if (!source) return playMenuCue("deny");
      playMenuCue("select");
      // Suggested rather than final - the id field is editable while creating,
      // and the save is blocked until it is both valid and free.
      let suggested = `${id}_copy`;
      let suffix = 2;
      while (existingIds().includes(suggested)) suggested = `${id}_copy_${suffix++}`;
      this.editingId = null;
      this.draft = cloneArena(source, suggested, `${source.displayName} copy`);
      this.beginEditing();
      this.openPreview();
    },

    closeDraft() {
      if (this.saving) return;
      playMenuCue("back");
      this.clearPersistedDraft();
      window.clearTimeout(this.previewTimer);
      this.loadToken += 1;
      this.scene?.dispose();
      this.scene = null;
      this.draft = null;
      this.editingId = null;
      this.confirmDelete = false;
      this.ignoreHover = true;
      this.fieldEditing = false;
      this.previewReady = false;
      this.loading = false;
      this.status = "";
      this.warnings = [];
    },

    onStageChange(event: Event) {
      const draft = this.draft;
      if (!draft) return;
      const stage = (event.target as HTMLSelectElement).value;
      // Pieces are per-stage, so this re-picks the floor, barricade and outer
      // rather than leaving three fields pointing at parts that no longer fit.
      selectStage(draft, stage);
    },

    /** The texture a slot currently shows, read from its first material. */
    textureValue(slot: TextureSlot): string {
      const draft = this.draft;
      if (!draft || !slot.materials.length) return "";
      return draft[slot.map][slot.materials[0]] ?? "";
    },

    setTexture(slot: TextureSlot, event: Event) {
      const draft = this.draft;
      if (!draft) return;
      const value = (event.target as HTMLSelectElement).value;
      for (const material of slot.materials) {
        if (value) {
          // One choice covers every material the slot names, which is what
          // makes the three ropes a single control.
          draft[slot.map][material] = value;
        } else {
          // Removing the key leaves the GLB's own texture in place, which is a
          // different outcome from setting it to an empty string.
          delete draft[slot.map][material];
        }
      }
    },

    imageRef(id: string): string {
      return userImageRef(id);
    },

    chooseImport(slot: TextureSlot) {
      if (this.importing) return playMenuCue("deny");
      this.importSlot = slot;
      (this.$refs.imagePicker as HTMLInputElement | undefined)?.click();
    },

    /**
     * Stores the chosen file in the selected save's library, then dresses the
     * slot with it. The image stays in the library even if the draft is
     * discarded; Save Data lists and deletes unused ones.
     */
    async onImageChosen(event: Event) {
      const input = event.target as HTMLInputElement;
      const file = input.files?.[0];
      input.value = "";
      const slot = this.importSlot;
      if (!file || !slot || !this.draft) {
        this.importSlot = null;
        return;
      }
      this.importing = true;
      try {
        const { image, duplicate } = await importImageFile(file);
        const draft = this.draft;
        if (draft) {
          for (const material of slot.materials) draft[slot.map][material] = userImageRef(image.id);
        }
        this.setStatus(
          duplicate
            ? `“${image.name}” is already in ${saves.activeSave.name}; using it for ${slot.label}.`
            : `Imported “${image.name}” (${describeImage(image)}) into ${saves.activeSave.name}.`,
          false
        );
        playMenuCue("confirm");
      } catch (error) {
        this.setStatus(`Import failed: ${error instanceof Error ? error.message : String(error)}`, true);
        playMenuCue("deny");
      } finally {
        this.importing = false;
        this.importSlot = null;
      }
    },

    hasColor(slot: TextureSlot, key: string): boolean {
      return !!this.draft && key in this.draft[slot.map];
    },

    tint(slot: TextureSlot, key: string): { hex: string; alpha: number } {
      const draft = this.draft;
      return parseTint(draft ? draft[slot.map][key] : undefined);
    },

    swatchValue(slot: TextureSlot, key: string): string {
      return this.tint(slot, key).hex;
    },

    alphaValue(slot: TextureSlot, key: string): number {
      return this.tint(slot, key).alpha;
    },

    setColor(slot: TextureSlot, key: string, event: Event) {
      const hex = (event.target as HTMLInputElement).value;
      const current = this.tint(slot, key);
      // Picking a colour on an untinted slot would otherwise write a fully
      // transparent overlay and appear to do nothing, so it takes effect.
      const alpha = this.hasColor(slot, key) ? current.alpha : 100;
      this.writeColor(slot, key, { hex, alpha });
    },

    setAlpha(slot: TextureSlot, key: string, event: Event) {
      const alpha = Number((event.target as HTMLInputElement).value);
      this.writeColor(slot, key, { hex: this.tint(slot, key).hex, alpha });
    },

    writeColor(slot: TextureSlot, key: string, tint: { hex: string; alpha: number }) {
      const draft = this.draft;
      if (!draft) return;
      draft[slot.map][key] = formatTint(tint);
    },

    clearColor(slot: TextureSlot, key: string) {
      const draft = this.draft;
      if (!draft) return;
      delete draft[slot.map][key];
    },

    schedulePreview() {
      window.clearTimeout(this.previewTimer);
      this.previewTimer = window.setTimeout(
        () => void this.openPreview(),
        PREVIEW_DEBOUNCE_MS
      );
    },

    refreshPreview() {
      window.clearTimeout(this.previewTimer);
      void this.openPreview();
    },

    async openPreview() {
      const draft = this.draft;
      if (!draft) return;

      const token = ++this.loadToken;
      this.loading = true;
      this.warnings = [];
      await this.$nextTick();
      if (token !== this.loadToken) return;

      try {
        if (!this.scene) {
          const canvas = this.$refs.canvas as HTMLCanvasElement | undefined;
          if (!canvas) return;
          this.scene = markRaw(new ArenaScene(canvas));
        }

        const report = await this.scene.load(draftToArenaData(draft));
        if (token !== this.loadToken) return;

        this.warnings = report.warnings;
        this.previewReady = true;
      } catch (error) {
        if (token !== this.loadToken) return;
        this.previewReady = false;
        this.setStatus(`Preview failed: ${String(error)}`, true);
        playMenuCue("deny");
      } finally {
        if (token === this.loadToken) this.loading = false;
      }
    },

    async save() {
      const draft = this.draft;
      // A save blocked by a bad id is silent on screen, so it says so here.
      if (!draft || this.idError || this.saving) return playMenuCue("deny");

      this.saving = true;
      try {
        const result = await saveArena(draftToJson(draft));
        this.setStatus(`${result.created ? "Created" : "Saved"} ${result.path}`, false);
        playMenuCue("confirm");
        if (result.created) this.editingId = draft.id;
      } catch (error) {
        this.setStatus(String(error instanceof Error ? error.message : error), true);
        playMenuCue("deny");
      } finally {
        this.saving = false;
      }
    },

    async saveToRepository() {
      if (import.meta.env.DEV) {
        const draft = this.draft;
        if (!draft || !this.repositoryWritable || this.idError || this.saving) return playMenuCue("deny");
        this.saving = true;
        try {
          const result = await saveRepositoryArena(draftToJson(draft));
          this.setStatus(`${result.created ? "Created" : "Saved"} ${result.path}`, false);
          playMenuCue("confirm");
        } catch (error) {
          this.setStatus(error instanceof Error ? error.message : String(error), true);
          playMenuCue("deny");
        } finally {
          this.saving = false;
        }
      }
    },

    async deleteArena() {
      const id = this.editingId;
      if (!id || !this.canDelete || !this.confirmDelete || this.saving || this.importing) return;
      this.saving = true;
      try {
        await saves.deleteArena(id);
      } catch (error) {
        this.setStatus(error instanceof Error ? error.message : String(error), true);
        playMenuCue("deny");
        return;
      } finally {
        this.saving = false;
      }
      this.closeDraft();
    },

    setStatus(message: string, bad: boolean) {
      this.status = message;
      this.statusBad = bad;
    },


    /** Parks the draft so a hot update does not lose it. */
    persistDraft() {
      if (!this.draft) return;
      try {
        saves.draftChanged(saves.activeSave.id, { id: "editor", editingId: this.editingId, draft: copy(this.draft) });
      } catch (error) { this.status = `Draft recovery unavailable: ${String(error)}`; this.statusBad = true; }
    },

    clearPersistedDraft() {
      saves.draftChanged(saves.activeSave.id, null);
    },

    /** Picks a parked draft back up, if this mount followed a hot update. */
    restoreDraft() {
      const recovery = saves.activeSave.drafts[0];
      if (!recovery) return;
      this.draft = copy(recovery.draft);
      this.editingId = recovery.editingId;
      this.status = "Recovered your unfinished arena draft.";
      this.beginEditing();
      void this.openPreview();
    },
  },
});
</script>

<style scoped>
fieldset.panel__body { border: 0; margin: 0; min-width: 0; }
.editor {
  position: absolute;
  inset: 0;
  background: #0b0e14;
  color: #f2f5f8;
  overflow: hidden;
}


.arena-entry {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.55rem;
}

.row__clone {
  min-height: 0;
  padding-inline: 0.65rem;
  border: 1px solid var(--vpg-cfg-frame-border);
}

.start__warning {
  border-color: var(--vpg-cfg-accent-amber);
  color: var(--vpg-cfg-accent-amber);
}

.work__canvas:not([data-active="true"]) {
  opacity: 0;
  pointer-events: none;
}
.panel {
  position: absolute;
  top: max(var(--vpg-cfg-header-height), 20.5%);
  bottom: calc(var(--vpg-cfg-footer-height) + 1rem);
  left: 3.4%;
  width: clamp(19rem, 35vw, 29.5rem);
  display: flex;
  flex-direction: column;
  min-height: 0;
  gap: 0.38rem;
  z-index: 8;
  font-family: var(--vpg-font-pixel);
}

.panel__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0.25rem 0.55rem 0.35rem 0.2rem;
  scrollbar-color: var(--vpg-cfg-frame-border) rgba(15, 22, 46, 0.55);
}

.panel__foot {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.25rem 0.55rem 0 0.2rem;
}

.panel__actions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(6.2rem, 1fr));
  gap: 0.38rem;
}

.panel__status {
  margin: 0 0.55rem 0 0.2rem;
  padding: 0.36rem 0.65rem;
  background: rgba(12, 18, 40, 0.92);
  border-left: 3px solid var(--vpg-cfg-accent-lime);
  color: #d7f8b8;
  font-family: var(--vpg-font-pixel);
  font-size: 0.82rem;
  letter-spacing: 0.04em;
}

.panel__status--bad {
  border-left-color: var(--vpg-cfg-accent-danger);
  color: #ffb4be;
}

.group {
  margin-bottom: 0.9rem;
}

.group__title {
  margin: 0 0 0.35rem;
  padding: 0.2rem 0.55rem;
  background: var(--vpg-cfg-panel-bg);
  border-left: 3px solid var(--vpg-cfg-accent-lime);
  color: var(--vpg-cfg-accent-lime);
  font-family: var(--vpg-font-cfg-display);
  font-size: 0.85rem;
  text-transform: uppercase;
  letter-spacing: 0.12em;
}

.field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.55rem;
  margin-bottom: 0.32rem;
}

.cfg-field {
  min-height: 2.35rem;
  padding: 0.26rem 0.72rem;
  background: var(--vpg-cfg-bar-idle);
  color: var(--vpg-cfg-text);
  font-family: var(--vpg-font-pixel);
  font-size: 0.88rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  text-shadow: 1px 1px 0 rgba(7, 14, 34, 0.85);
  transition: transform 90ms ease, background 90ms ease, color 90ms ease;
}

.cfg-field:focus-within {
  background: var(--vpg-cfg-bar-active);
  color: var(--vpg-cfg-text-active);
  text-shadow: none;
  transform: scaleX(1.025);
  box-shadow: 0 0 16px rgba(204, 168, 255, 0.5);
  position: relative;
  z-index: 4;
}

.panel--typing .cfg-field:focus-within {
  background: var(--vpg-cfg-bar-typing);
  color: #071324;
}

.cfg-field--disabled {
  opacity: 0.58;
}

.field__label {
  flex: 0 0 auto;
  max-width: 44%;
  font-family: var(--vpg-font-pixel);
  font-size: 0.86rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.field__input {
  flex: 1 1 auto;
  min-width: 0;
  max-width: 58%;
  box-sizing: border-box;
  padding: 0.22rem 0.45rem;
  font-family: var(--vpg-font-pixel);
  font-size: 0.86rem;
  letter-spacing: 0.04em;
  color: var(--vpg-cfg-text);
  background: rgba(8, 12, 30, 0.86);
  border: 1px solid rgba(204, 168, 255, 0.42);
  border-radius: 0;
  outline: none;
}

.cfg-field:focus-within .field__input {
  background: #ffffff;
  color: var(--vpg-cfg-text-active);
  border-color: var(--vpg-cfg-text-active);
}

.field__input option,
.field__input optgroup {
  background: #101634;
  color: #f4f8ff;
}

.field__input:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.field__error {
  margin: 0.15rem 0 0.4rem;
  padding: 0.28rem 0.55rem;
  background: rgba(42, 10, 20, 0.88);
  border-left: 3px solid var(--vpg-cfg-accent-danger);
  font-family: var(--vpg-font-pixel);
  font-size: 0.8rem;
  color: #ffb4be;
}

.field__note {
  margin: 0.15rem 0 0.45rem;
  padding: 0.28rem 0.55rem;
  background: rgba(11, 16, 36, 0.78);
  border-left: 2px solid rgba(204, 168, 255, 0.45);
  font-family: var(--vpg-font-pixel);
  font-size: 0.78rem;
  color: #c2d4f6;
}

.btn {
  padding: 0.22rem 0.5rem;
  font-family: var(--vpg-font-pixel);
  font-size: 0.82rem;
  color: var(--vpg-cfg-text);
  background: rgba(34, 76, 150, 0.88);
  border: 1px solid rgba(204, 168, 255, 0.45);
  border-radius: 0;
  cursor: pointer;
}

.btn:hover:not(:disabled),
.btn:focus-visible:not(:disabled) {
  outline: none;
  background: var(--vpg-cfg-frame-border);
  color: var(--vpg-cfg-text-active);
  border-color: #ffffff;
}

.btn:disabled {
  opacity: 0.38;
  cursor: default;
}

.btn--icon {
  padding: 0.16rem 0.45rem;
  line-height: 1;
}

.slot {
  margin-bottom: 0.4rem;
}

.slot__import {
  min-height: 1.95rem;
  margin: 0 0 0.28rem;
  padding: 0.18rem 0.72rem;
  font-size: 0.82rem;
}

.slot__label {
  display: block;
  max-width: none;
  padding: 0.25rem 0.6rem;
  margin-bottom: 0.2rem;
  background: rgba(22, 42, 88, 0.85);
  color: var(--vpg-cfg-text);
}

/* The tints sit under the texture they modify in a dark translucent retro strip. */
.tints {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 0.7rem;
  padding: 0.3rem 0.65rem;
  background: var(--vpg-cfg-panel-bg);
  border-left: 2px solid rgba(204, 168, 255, 0.45);
}

.tint {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.tint__label {
  font-family: var(--vpg-font-pixel);
  font-size: 0.78rem;
  color: #c8d8f8;
  min-width: 2.8rem;
  text-transform: uppercase;
}

.tint__swatch {
  width: 1.75rem;
  height: 1.3rem;
  padding: 0;
  background: none;
  border: 1px solid rgba(204, 168, 255, 0.65);
  border-radius: 0;
  cursor: pointer;
}

.tint__swatch:focus-visible {
  outline: 2px solid var(--vpg-cfg-accent-lime);
  outline-offset: 1px;
}

.tint__alpha {
  width: 4.4rem;
  accent-color: var(--vpg-cfg-frame-border);
}

.tint__alpha:focus-visible {
  outline: 2px solid var(--vpg-cfg-accent-lime);
  outline-offset: 2px;
}

.toggle {
  justify-content: flex-start;
  gap: 0.55rem;
  min-height: 2.05rem;
  cursor: pointer;
}

.toggle input[type="checkbox"] {
  accent-color: var(--vpg-cfg-accent-lime);
  width: 0.95rem;
  height: 0.95rem;
}


.panel__confirm {
  border: 2px solid var(--vpg-cfg-frame-border);
  background: var(--vpg-cfg-modal-bg);
}

.panel__confirm p { margin-bottom: 0.45rem; }

@media (max-width: 760px) {
  .panel {
    top: 47%;
    left: 1rem;
    right: 1rem;
    width: auto;
  }
}
</style>
