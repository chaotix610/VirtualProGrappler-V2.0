<template>
  <div
    class="spirit-meter-card"
    :data-hud-color="color.id"
    :data-spirit-level="level.level"
    :data-mode="mode"
    aria-hidden="true"
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      class="spirit-meter-svg"
      :viewBox="SPIRIT_HUD_SVG.viewBox"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <clipPath :id="clipId">
          <path :d="SPIRIT_HUD_SVG.barAreaPath" />
        </clipPath>
      </defs>

      <!-- Spirit Bar Area background (red for Finisher, blue for Danger/Losing It, else player HUD color at 45% opacity) -->
      <path
        class="spirit-bar-area-bg"
        :d="SPIRIT_HUD_SVG.barAreaPath"
        :fill="barAreaBg.fill"
        :fill-opacity="barAreaBg.opacity"
      />

      <!-- Fluctuating Spirit Bar fill (Levels -8..-1 and 1..18) -->
      <g v-if="level.kind === 'bar'" :clip-path="`url(#${clipId})`">
        <rect
          class="spirit-bar-fill"
          :class="{ 'spirit-bar-fill--full': mode === 'full' }"
          :x="SPIRIT_HUD_SVG.barAreaBounds.x"
          :y="SPIRIT_HUD_SVG.barAreaBounds.y"
          :width="SPIRIT_HUD_SVG.barAreaBounds.width"
          :height="SPIRIT_HUD_SVG.barAreaBounds.height"
          :fill="level.hex"
          :style="barStyle"
        />
      </g>

      <!-- Outer HUD frame with notches and cutout -->
      <path
        class="spirit-hud-frame"
        :d="SPIRIT_HUD_SVG.framePath"
        :fill="color.fill"
        fill-rule="evenodd"
      />

      <!-- Character Display Name -->
      <text
        xml:space="preserve"
        class="spirit-hud-name"
        :x="SPIRIT_HUD_SVG.namePosition.x"
        :y="SPIRIT_HUD_SVG.namePosition.y"
        :font-size="nameFontSize"
      ><tspan :x="SPIRIT_HUD_SVG.namePosition.x" :y="SPIRIT_HUD_SVG.namePosition.y">{{ displayName }}</tspan></text>

      <!-- Controller Number (1, 2, 3, 4 or C for CPU) -->
      <text
        xml:space="preserve"
        class="spirit-hud-controller"
        :x="SPIRIT_HUD_SVG.controllerPosition.x"
        :y="SPIRIT_HUD_SVG.controllerPosition.y"
        :font-size="SPIRIT_HUD_SVG.controllerPosition.fontSize"
      ><tspan :x="SPIRIT_HUD_SVG.controllerPosition.x" :y="SPIRIT_HUD_SVG.controllerPosition.y">{{ controllerLabel }}</tspan></text>
    </svg>

    <!-- Flashing status word (FINISHER / DANGER / LOSING IT) from docs/ui/spirit-meter-hud.md -->
    <div v-if="level.kind === 'flash'" class="spirit-flash-overlay">
      <div class="flashing" :class="level.theme" :data-flash="level.theme">
        <span>{{ level.text }}</span>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
let nextClipId = 0;
</script>

<script setup lang="ts">
import { computed } from "vue";
import type { SpiritMode } from "@/game/combat/spirit";
import {
  nameFontSizeFor, SPIRIT_HUD_SVG, spiritBarAreaBackground, type HudColor, type SpiritHudLevel,
} from "./spiritMeterHud";

const props = defineProps<{
  participantIndex: number;
  name: string;
  controllerLabel: string;
  color: HudColor;
  level: SpiritHudLevel;
  mode: SpiritMode;
}>();

const clipId = `spirit-bar-clip-${++nextClipId}`;
const displayName = computed(() => props.name.trim().toUpperCase());
const nameFontSize = computed(() => nameFontSizeFor(displayName.value));
const barAreaBg = computed(() => spiritBarAreaBackground(props.level, props.color));

const barStyle = computed(() => {
  if (props.level.kind !== "bar") return undefined;
  const bottom = props.level.bottomPercent / 100;
  const top = props.level.topPercent / 100;
  const midHigh = bottom + (top - bottom) * 0.72;
  const midLow = bottom + (top - bottom) * 0.34;
  return {
    "--bar-bottom": String(bottom),
    "--bar-top": String(top),
    "--bar-mid-high": String(midHigh),
    "--bar-mid-low": String(midLow),
    animationDelay: `${-((props.participantIndex * 73) % 240)}ms`,
  };
});
</script>

<style scoped>
.spirit-meter-card {
  position: relative;
  width: 100%;
  aspect-ratio: 812 / 244;
  container-type: inline-size;
  user-select: none;
}

.spirit-meter-svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
  filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.7));
}

.spirit-hud-name,
.spirit-hud-controller {
  fill: hsla(0, 0%, 0%, 1);
  font-family: "Press Start 2P", var(--vpg-font-pixel, monospace);
  font-weight: 400;
  text-anchor: middle;
  paint-order: stroke fill markers;
  stroke-linejoin: bevel;
}

.spirit-bar-fill {
  transform-box: fill-box;
  transform-origin: left center;
  transform: scaleX(var(--bar-top));
  animation: spirit-bar-fluctuate 0.24s steps(2, end) infinite;
}

.spirit-bar-fill--full {
  animation:
    spirit-bar-fluctuate 0.18s steps(2, end) infinite,
    spirit-bar-full-pulse 0.45s ease-in-out infinite alternate;
}

@keyframes spirit-bar-fluctuate {
  0%   { transform: scaleX(var(--bar-bottom)); }
  25%  { transform: scaleX(var(--bar-mid-high)); }
  50%  { transform: scaleX(var(--bar-top)); }
  75%  { transform: scaleX(var(--bar-mid-low)); }
  100% { transform: scaleX(var(--bar-bottom)); }
}

@keyframes spirit-bar-full-pulse {
  from { filter: brightness(1); }
  to   { filter: brightness(1.35) saturate(1.15); }
}

/* Spirit Bar Area overlay aligned to x:133..794.56, y:110.91..231.66 inside viewBox="8 6 812 244" */
.spirit-flash-overlay {
  position: absolute;
  left: 15.394%;
  top: 42.996%;
  width: 81.473%;
  height: 49.488%;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  overflow: visible;
  z-index: 2;
}

/* ---------- Shared flashing-title base (docs/ui/spirit-meter-hud.md) ---------- */
.flashing {
  display: inline-block;
  padding: 0.08em 0.14em 0.12em 0.08em;
}

.flashing span {
  display: block;
  font-family: "Bungee", "VPG Impact", Impact, sans-serif;
  font-size: clamp(1.25rem, 21.2cqw, 6rem);
  font-weight: 400;
  line-height: 1;
  letter-spacing: -0.0625em;
  white-space: nowrap;
  transform: scaleX(0.8);
  transform-origin: center;

  background-image: var(--g-main);
  color: transparent;
  background-clip: text;
  -webkit-background-clip: text;

  /* step-end = every keyframe snaps and holds: the flashing, frame-by-frame feel */
  animation: flashing-cycle 3.667s step-end infinite;
}

.danger span {
  transform: scaleX(0.92);
}

.losing-it span {
  font-size: clamp(1.1rem, 18.4cqw, 5.2rem);
  transform: scaleX(0.8);
}

/* One keyframe set drives every theme; each theme supplies its own colours */
@keyframes flashing-cycle {
  0%   { background-image: var(--g-main);   filter: drop-shadow(3px 3px 0 var(--s-alt)) drop-shadow(-2px -2px 0 var(--s-alt)); }
  5%   { background-image: var(--g-main);   filter: drop-shadow(4px 2px 0 var(--s-alt)) drop-shadow(-1px -2px 0 var(--s-alt)); }
  11%  { background-image: var(--g-light);  filter: drop-shadow(2px 2px 0 var(--s-main)); }
  16%  { background-image: var(--g-light);  filter: drop-shadow(3px 3px 0 var(--s-main)) drop-shadow(3px 2px 0 var(--s-main)); }
  21%  { background-image: var(--g-main);   filter: none; }
  26%  { background-image: var(--g-main);   filter: drop-shadow(-4px 0 0 var(--s-split)) drop-shadow(4px 3px 0 var(--s-alt)); }
  32%  { background-image: var(--g-vert);   filter: drop-shadow(3px 4px 0 var(--s-main)); }
  38%  { background-image: var(--g-vert);   filter: drop-shadow(2px 2px 0 var(--s-main)) drop-shadow(3px 2px 0 var(--s-main)); }
  43%  { background-image: var(--g-center); filter: none; }
  47%  { background-image: var(--g-center); filter: drop-shadow(3px 3px 0 var(--s-alt)) drop-shadow(-2px 2px 0 var(--s-mid)); }
  53%  { background-image: var(--g-vert);   filter: none; }
  58%  { background-image: var(--g-vert);   filter: drop-shadow(2px 2px 0 var(--s-main)); }
  66%  { background-image: var(--g-vert);   filter: drop-shadow(3px 3px 0 var(--s-main)) drop-shadow(2px 2px 0 var(--s-main)); }
  74%  { background-image: var(--g-vert);   filter: drop-shadow(4px 2px 0 var(--s-main)); }
  80%  { background-image: var(--g-hot);    filter: drop-shadow(3px 3px 0 var(--s-main)); }
  86%  { background-image: var(--g-light);  filter: drop-shadow(-2px -2px 0 var(--s-mid)) drop-shadow(4px 4px 0 var(--s-main)); }
  93%  { background-image: var(--g-flat);   filter: none; }
  100% { background-image: var(--g-flat);   filter: none; }
}

@media (prefers-reduced-motion: reduce) {
  .spirit-bar-fill,
  .spirit-bar-fill--full {
    animation: none;
    transform: scaleX(var(--bar-top));
  }

  .flashing span {
    animation: none;
    filter: drop-shadow(3px 3px 0 var(--s-alt));
  }
}

/* ---------- Themes ---------- */

/* FINISHER — reds, oranges, gold */
.finisher {
  --g-main:   linear-gradient(90deg, hsl(2, 90%, 54%), hsl(14, 95%, 56%) 50%, hsl(24, 100%, 60%));
  --g-light:  linear-gradient(90deg, hsl(45, 100%, 62%), hsl(34, 100%, 58%) 50%, hsl(18, 95%, 56%));
  --g-vert:   linear-gradient(180deg, hsl(46, 100%, 62%), hsl(30, 100%, 56%));
  --g-center: linear-gradient(90deg, hsl(22, 100%, 58%), hsl(2, 90%, 54%) 50%, hsl(22, 100%, 58%));
  --g-hot:    linear-gradient(90deg, hsl(0, 100%, 50%), hsl(16, 100%, 54%) 50%, hsl(46, 100%, 62%));
  --g-flat:   linear-gradient(90deg, hsl(4, 88%, 55%), hsl(8, 90%, 56%));
  --s-main:  hsl(4, 90%, 60%);
  --s-alt:   hsl(46, 100%, 60%);
  --s-mid:   hsl(24, 100%, 56%);
  --s-split: hsl(180, 100%, 50%);
}

/* DANGER — cool blues and greens */
.danger {
  --g-main:   linear-gradient(90deg, hsl(210, 90%, 48%), hsl(190, 90%, 46%) 50%, hsl(165, 80%, 44%));
  --g-light:  linear-gradient(90deg, hsl(150, 85%, 55%), hsl(170, 85%, 50%) 50%, hsl(195, 90%, 50%));
  --g-vert:   linear-gradient(180deg, hsl(155, 90%, 58%), hsl(185, 90%, 45%));
  --g-center: linear-gradient(90deg, hsl(175, 85%, 46%), hsl(212, 90%, 48%) 50%, hsl(175, 85%, 46%));
  --g-hot:    linear-gradient(90deg, hsl(220, 100%, 45%), hsl(195, 100%, 48%) 50%, hsl(140, 90%, 55%));
  --g-flat:   linear-gradient(90deg, hsl(205, 85%, 46%), hsl(198, 88%, 47%));
  --s-main:  hsl(215, 85%, 38%);
  --s-alt:   hsl(150, 90%, 55%);
  --s-mid:   hsl(180, 90%, 45%);
  --s-split: hsl(195, 100%, 62%);
}
.danger span { animation-delay: -1.2s; }

/* LOSING IT — deep purples and blues */
.losing-it {
  --g-main:   linear-gradient(90deg, hsl(275, 75%, 38%), hsl(255, 70%, 45%) 50%, hsl(230, 80%, 50%));
  --g-light:  linear-gradient(90deg, hsl(285, 70%, 58%), hsl(260, 70%, 55%) 50%, hsl(230, 80%, 52%));
  --g-vert:   linear-gradient(180deg, hsl(280, 70%, 60%), hsl(250, 75%, 40%));
  --g-center: linear-gradient(90deg, hsl(230, 80%, 50%), hsl(280, 80%, 36%) 50%, hsl(230, 80%, 50%));
  --g-hot:    linear-gradient(90deg, hsl(290, 90%, 32%), hsl(260, 85%, 45%) 50%, hsl(215, 90%, 55%));
  --g-flat:   linear-gradient(90deg, hsl(268, 70%, 40%), hsl(262, 72%, 42%));
  --s-main:  hsl(250, 80%, 25%);
  --s-alt:   hsl(220, 90%, 58%);
  --s-mid:   hsl(290, 70%, 50%);
  --s-split: hsl(315, 90%, 60%);
}
.losing-it span { animation-delay: -2.4s; }
</style>
