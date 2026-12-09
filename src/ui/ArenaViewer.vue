<!--
  Arena Viewer styled with the reusable Configuration Menus design system
  (`docs/ui/configuration-menus.md`). Shows every arena (bundled and saved in
  this browser) with its preview art in the purple wireframe booth; choosing
  one opens it in a full-viewport orbiting Babylon scene. MainMenu loads this
  component on demand so Babylon stays out of the menu's chunk.
-->
<template>
  <ConfigScreenShell
    aria-label="Arena Viewer"
    :screen-class="sceneOpen ? 'viewer viewer--scene' : 'viewer'"
    :toast-message="status"
    :toast-error="Boolean(status)"
    @pointermove="ignoreHover = false"
  >
    <canvas ref="canvas" class="viewer__canvas" :data-active="sceneOpen" />

    <!-- Selection UI, hidden once an arena is on screen. -->
    <template v-if="!sceneOpen">
      <ConfigPreviewBooth class="arena-booth" layout="framed-rail" :center-x="680">
        <div class="stage-canvas preview-stage">
          <div class="preview">
            <img
              v-if="previewUrl"
              class="preview__image"
              :src="previewUrl"
              :alt="`${selected?.displayName} preview`"
            />
            <div v-else class="preview__empty">No preview</div>
          </div>
        </div>

        <template v-if="selected" #hud-bottom>
          <span class="booth-pill booth-pill--name">{{ selected.displayName }}</span>
          <span class="booth-pill">{{ selected.id }}</span>
          <span class="booth-pill booth-pill--dim">{{ isBundledArena(selected.id) ? "Bundled" : "Custom" }}</span>
        </template>
      </ConfigPreviewBooth>

      <ConfigBreadcrumbHeader
        top="COMMISSIONER"
        second="Arena Viewer"
        back-label="Back to Commissioner"
        @back="exitViewer"
      />

      <aside class="arena-rail" aria-label="Arenas">
        <p class="rail-meta">{{ arenas.length }} ARENAS</p>
        <ul class="rows">
          <li v-for="(arena, index) in arenas" :key="arena.id">
            <ConfigMenuBar
              variant="clip"
              class="row"
              :class="{ 'row--active': index === cursor }"
              :active="index === cursor"
              @click="choose(index)"
              @focus="cursor = index"
              @mouseenter="!ignoreHover && (cursor = index)"
            >
              <span class="row__name">{{ arena.displayName }}</span>
            </ConfigMenuBar>
          </li>
          <li>
            <ConfigMenuBar
              variant="clip"
              class="row row--back"
              :class="{ 'row--active': cursor === backIndex }"
              :active="cursor === backIndex"
              @click="choose(backIndex)"
              @focus="cursor = backIndex"
              @mouseenter="!ignoreHover && (cursor = backIndex)"
            >
              Back
            </ConfigMenuBar>
          </li>
        </ul>
      </aside>

      <ConfigControllerBar :hints="selectControllerHints" />
    </template>

    <!-- Overlay while a 3D arena scene is open. -->
    <template v-else>
      <!-- Live camera readout; polled because mouse drags move it too. -->
      <dl v-if="view" class="position">
        <dt>Pos</dt>
        <dd>{{ formatVec(view.position) }}</dd>
        <dt>Target</dt>
        <dd>{{ formatVec(view.target) }}</dd>
        <dt>Orbit</dt>
        <dd>
          &alpha; {{ degrees(view.alpha) }}&deg; &middot; &beta; {{ degrees(view.beta) }}&deg; &middot; r
          {{ view.radius.toFixed(2) }}
        </dd>
      </dl>

      <div class="hud">
        <span class="hud__name">{{ selected?.displayName }}</span>
        <span class="hud__keys">
          <kbd>{{ keyFor("controlStickUp") }}</kbd><kbd>{{ keyFor("controlStickLeft") }}</kbd><kbd>{{ keyFor("controlStickDown") }}</kbd><kbd>{{ keyFor("controlStickRight") }}</kbd>
          rotate &middot; <kbd>{{ keyFor("cUp") }}</kbd>/<kbd>{{ keyFor("cDown") }}</kbd> zoom &middot; mouse drag/scroll &middot;
          <kbd>{{ keyFor("b") }}</kbd> close
        </span>
        <ConfigMenuBar variant="back" class="hud__close" @click="onCloseClick">Close</ConfigMenuBar>
        <span v-if="warnings.length" class="hud__warning">{{ warnings.join(" / ") }}</span>
      </div>

      <ConfigControllerBar :hints="sceneControllerHints" />
    </template>

    <div v-if="loading" class="loading">
      <span class="loading__pill">Loading Arena&hellip;</span>
    </div>
  </ConfigScreenShell>
</template>

<script lang="ts">
import { defineComponent, markRaw } from "vue";
import { type ArenaSummary, arenaById, availableArenas, isBundledArena } from "@/data/arenas";
import { type PadControl, describeBinding, keysForControl } from "@/data/controls";
import { ArenaScene, CameraState } from "@/renderer/ArenaScene";
import { isMenuDown, isMenuUp, type VirtualInput } from "@/game/VirtualController";
import { inputRouter } from "@/game/InputRouter";
import { playMenuCue } from "@/audio/menuAudio";

import type { ControllerHintItem } from "@/ui/controllerIcons";
import {
  ConfigBreadcrumbHeader,
  ConfigControllerBar,
  ConfigMenuBar,
  ConfigPreviewBooth,
  ConfigScreenShell,
} from "@/ui/configuration-menus";

const SELECT_CONTROLLER_HINTS: readonly ControllerHintItem[] = [
  { icons: ["dPad"], label: "MOVE" },
  { icons: ["a"], label: "VIEW" },
  { icons: ["b"], label: "BACK" },
];

const SCENE_CONTROLLER_HINTS: readonly ControllerHintItem[] = [
  { icons: ["stick"], label: "ROTATE" },
  { icons: ["c"], label: "ZOOM" },
  { icons: ["b"], label: "CLOSE" },
];

/** Inputs the camera responds to while a scene is open. */
const CAMERA_INPUTS = [
  "stickUp",
  "stickDown",
  "stickLeft",
  "stickRight",
  "cUp",
  "cDown",
];

export default defineComponent({
  name: "ArenaViewer",
  components: { ConfigBreadcrumbHeader, ConfigControllerBar, ConfigMenuBar, ConfigPreviewBooth, ConfigScreenShell },

  emits: ["back"],

  data() {
    return {
      cursor: 0,
      ignoreHover: false,
      selectControllerHints: SELECT_CONTROLLER_HINTS,
      sceneControllerHints: SCENE_CONTROLLER_HINTS,
      sceneOpen: false,
      loading: false,
      status: "",
      warnings: [] as string[],
      // markRaw keeps Vue from proxying the Babylon scene graph, which would
      // be slow and subtly break engine internals.
      scene: null as ArenaScene | null,
      /** Guards against an older load finishing after a newer one. */
      loadToken: 0,
      /** The camera as of the last readout poll. */
      view: null as CameraState | null,
      viewTimer: 0,
      stopMenuInput: null as (() => void) | null,
    };
  },

  computed: {
    arenas(): ArenaSummary[] { return availableArenas(); },
    /** The Back row sits after the arenas. */
    backIndex(): number {
      return this.arenas.length;
    },

    selected(): ArenaSummary | null {
      return this.arenas[this.cursor] ?? null;
    },

    previewUrl(): string | null {
      return this.selected?.previewUrl ?? null;
    },


  },

  mounted() {
    this.stopMenuInput = inputRouter.openMenu(({ input }) => this.onMappedInput(input));
    // A few updates a second is plenty to read, and keeps Vue out of the
    // render loop.
    this.viewTimer = window.setInterval(this.pollView, 100);
  },

  beforeUnmount() {
    this.stopMenuInput?.();
    window.clearInterval(this.viewTimer);
    this.loadToken++;
    this.scene?.dispose();
    this.scene = null;
  },

  methods: {
    isBundledArena,

    keyFor(control: PadControl): string {
      const keys = keysForControl(control);
      return keys.length ? keys.map(describeBinding).join(", ") : "unbound";
    },

    onMappedInput(input: VirtualInput): boolean {
      if (this.sceneOpen) {
        if (input === "b") {
          this.onCloseClick();
        } else if (CAMERA_INPUTS.includes(input)) this.scene?.moveCamera(input);
        else return false;
      } else if (isMenuUp(input)) this.move(-1);
      else if (isMenuDown(input)) this.move(1);
      else if (input === "a") this.choose(this.cursor);
      else if (input === "b") this.exitViewer();
      else return false;
      return true;
    },

    pollView() {
      this.view = this.sceneOpen ? this.scene?.cameraState() ?? null : null;
    },

    formatVec(v: { x: number; y: number; z: number }): string {
      return [v.x, v.y, v.z].map((n) => n.toFixed(2)).join(", ");
    },

    degrees(radians: number): string {
      return ((radians * 180) / Math.PI).toFixed(1);
    },

    move(delta: number) {
      // The arenas plus the Back row.
      const count = this.arenas.length + 1;
      this.cursor = (this.cursor + delta + count) % count;
      this.status = "";
      this.ignoreHover = true;
      this.$nextTick(() => {
        const active = this.$el.querySelector(".row--active") as HTMLElement | null;
        if (this.$el.contains(document.activeElement)) active?.focus({ preventScroll: true });
        active?.scrollIntoView({ block: "nearest" });
      });
      playMenuCue("move");
    },

    choose(index: number) {
      this.cursor = index;
      if (index === this.backIndex) return this.exitViewer();
      const arena = this.arenas[index];
      if (!arena) return;
      playMenuCue("select");
      void this.open(arena.id);
    },

    async open(arenaId: string) {
      const token = ++this.loadToken;
      this.loading = true;
      this.status = "";
      this.warnings = [];
      // Shown before loading so the canvas has its full size when the engine
      // measures it; a hidden canvas would come back with a zero viewport.
      this.sceneOpen = true;
      await this.$nextTick();
      if (token !== this.loadToken) return;

      try {
        const arena = arenaById(arenaId);
        if (!arena) throw new Error(`No arena data for "${arenaId}"`);
        if (!this.scene) {
          const canvas = this.$refs.canvas as HTMLCanvasElement;
          this.scene = markRaw(new ArenaScene(canvas));
        }
        const report = await this.scene.load(arena);
        if (token !== this.loadToken) return;
        this.warnings = report.warnings;
      } catch (error) {
        if (token !== this.loadToken) return;
        this.closeScene();
        this.status = `Could not load ${arenaId}: ${String(error)}`;
        playMenuCue("deny");
      } finally {
        if (token === this.loadToken) this.loading = false;
      }
    },

    exitViewer() {
      playMenuCue("back");
      this.$emit("back");
    },

    onCloseClick() {
      playMenuCue("back");
      this.closeScene();
    },

    closeScene() {
      // Invalidates any load still in flight.
      this.loadToken += 1;
      this.scene?.dispose();
      this.scene = null;
      this.sceneOpen = false;
      this.ignoreHover = true;
      this.view = null;
      this.loading = false;
      this.warnings = [];
    },
  },
});
</script>

<style scoped>
.viewer__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  outline: none;
  touch-action: none;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  z-index: 0;
  background: #070914;
}

.viewer__canvas[data-active="true"] {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  z-index: 5;
}

.position {
  position: absolute;
  top: 0.85rem;
  left: 0.95rem;
  z-index: 12;
  display: grid;
  grid-template-columns: auto auto;
  gap: 0.18rem 0.65rem;
  margin: 0;
  padding: 0.5rem 0.75rem;
  background: var(--vpg-cfg-panel-bg);
  border: 1px solid rgba(204, 168, 255, 0.45);
  border-left: 3px solid var(--vpg-cfg-accent-lime);
  color: #e6d4ff;
  font-family: var(--vpg-font-pixel);
  font-size: 0.78rem;
  letter-spacing: 0.05em;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.position dt {
  color: var(--vpg-cfg-accent-lime);
  text-transform: uppercase;
}

.position dd {
  margin: 0;
  color: var(--vpg-cfg-text);
}

.hud {
  position: absolute;
  left: 0;
  right: 0;
  bottom: var(--vpg-cfg-footer-height);
  z-index: 12;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  padding: 0.65rem 1.25rem;
  background: linear-gradient(transparent, rgba(7, 9, 20, 0.86));
  font-family: var(--vpg-font-pixel);
  font-size: 0.82rem;
  letter-spacing: 0.05em;
  pointer-events: none;
}

.hud__name {
  padding: 0.22rem 0.62rem;
  background: rgba(12, 8, 30, 0.88);
  border: 1px solid rgba(182, 255, 116, 0.6);
  color: var(--vpg-cfg-accent-lime);
  font-family: var(--vpg-font-cfg-display);
  font-size: 1rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.hud__keys {
  flex: 1;
  color: #d6e4ff;
  text-transform: uppercase;
  text-shadow: 1px 1px 0 rgba(5, 8, 18, 0.92);
}

.hud__close {
  pointer-events: auto;
  width: auto;
  min-width: 7.2rem;
  min-height: 2.25rem;
}

.hud__warning {
  flex-basis: 100%;
  padding: 0.28rem 0.6rem;
  background: rgba(42, 10, 20, 0.88);
  border-left: 3px solid var(--vpg-cfg-accent-amber);
  color: var(--vpg-cfg-accent-amber);
}

.loading {
  position: absolute;
  inset: 0;
  z-index: 25;
  display: grid;
  place-items: center;
  background: rgba(7, 5, 18, 0.62);
  pointer-events: none;
}

.loading__pill {
  padding: 0.55rem 1.15rem;
  background: var(--vpg-cfg-modal-bg);
  border: 3px solid var(--vpg-cfg-frame-border);
  box-shadow: 0 0 24px var(--vpg-cfg-frame-glow);
  color: var(--vpg-cfg-accent-lime);
  font-family: var(--vpg-font-cfg-display);
  font-size: 1.05rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

kbd {
  display: inline-block;
  min-width: 1.3rem;
  margin: 0 0.08rem;
  padding: 0.08rem 0.34rem;
  border: 1px solid rgba(204, 168, 255, 0.55);
  background: rgba(16, 22, 52, 0.88);
  color: #f4f8ff;
  font-family: var(--vpg-font-pixel);
  font-size: 0.74rem;
  text-align: center;
}

@media (max-width: 760px) {
  .hud__keys { flex-basis: 100%; order: 1; }
}
</style>
