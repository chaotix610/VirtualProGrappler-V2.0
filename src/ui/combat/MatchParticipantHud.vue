<template>
  <div class="match-hud" aria-label="Participant HUD">
    <div v-if="director" class="match-official" aria-label="Match officiating">
      <span class="official-clock" aria-label="Match clock">
        <span class="official-label">{{ director.phase === 'pre_bell' ? 'Pre-bell' : 'Time' }}</span>
        <strong>{{ director.clock }}</strong>
      </span>
      <span v-if="director.referee.count > 0" class="official-callout official-callout--pin" role="status" data-callout="pin">
        Pin count · <strong>{{ director.referee.count }}</strong>
      </span>
      <span v-if="director.countOut.enabled && director.countOut.count > 0" class="official-callout official-callout--outside" role="status" data-callout="count-out">
        Count-out · <strong>{{ director.countOut.count }}</strong> / {{ director.countOut.limit }}
        <span>{{ director.countOut.outside.map((outside, index) => outside ? `P${index + 1}` : '').filter(Boolean).join(' & ') }}</span>
      </span>
    </div>

    <article
      v-for="entry in hudEntries"
      :key="entry.participant.index"
      class="spirit-hud-slot"
      :class="`spirit-hud-slot--${entry.corner}`"
      :data-corner="entry.corner"
      :data-mode="entry.participant.attitude.mode"
      :data-spirit-level="entry.level.level"
      :data-hud-color="entry.color.id"
    >
      <h2 class="sr-only">
        <span>P{{ entry.participant.index + 1 }}<span v-if="entry.participant.writer === 'cpu'"> · CPU</span></span> {{ entry.participant.name }}
      </h2>
      <meter
        class="sr-only"
        :value="entry.participant.attitude.spirit"
        min="0"
        max="100"
        :aria-label="`${entry.participant.name} Spirit / Attitude`"
        :aria-valuetext="entry.meterValueText"
      />
      <SpiritMeterCard
        :participant-index="entry.participant.index"
        :name="entry.participant.name"
        :controller-label="entry.controllerLabel"
        :color="entry.color"
        :level="entry.level"
        :mode="entry.participant.attitude.mode"
      />
      <TestOfStrengthMeter
        v-if="entry.participant.testOfStrength?.actor === entry.participant.index"
        class="hud-strength"
        :contest="entry.participant.testOfStrength"
      />
    </article>
  </div>
</template>

<script lang="ts">
import { assignHudColors, type HudColor } from "./spiritMeterHud";

export type { HudDirectorSnapshot, HudParticipantSnapshot } from "./matchSession";

const MAX_CACHED_KEYS = 8;
const matchColorCache = new Map<string, readonly HudColor[]>();

function colorsForMatch(key: string, count: number): readonly HudColor[] {
  const existing = matchColorCache.get(key);
  if (existing && existing.length >= count) return existing;
  const assigned = assignHudColors(Math.max(count, 4));
  matchColorCache.set(key, assigned);
  while (matchColorCache.size > MAX_CACHED_KEYS) {
    const oldest = matchColorCache.keys().next().value;
    if (oldest === undefined) break;
    matchColorCache.delete(oldest);
  }
  return assigned;
}
</script>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { HudDirectorSnapshot, HudParticipantSnapshot } from "./matchSession";
import SpiritMeterCard from "./SpiritMeterCard.vue";
import TestOfStrengthMeter from "./TestOfStrengthMeter.vue";
import {
  controllerBadge, hudCornerForIndex, resolveSpiritHudLevel,
} from "./spiritMeterHud";

const props = defineProps<{
  participants: readonly HudParticipantSnapshot[];
  director?: HudDirectorSnapshot | null;
  matchKey?: string | number;
}>();

const fallbackKey = ref(`hud-${Math.random().toString(36).slice(2)}`);
const modes = { normal: "Normal", empty: "Empty", full: "Full", special: "Special!" } as const;

const palette = computed(() => {
  const key = props.matchKey !== undefined && props.matchKey !== ""
    ? String(props.matchKey)
    : fallbackKey.value;
  return colorsForMatch(key, props.participants.length);
});

const hudEntries = computed(() =>
  props.participants.map((participant, position) => {
    const level = resolveSpiritHudLevel(
      participant.attitude.spirit,
      participant.attitude.mode,
      participant.health,
    );
    const color = palette.value[position] ?? palette.value[position % palette.value.length];
    const corner = hudCornerForIndex(participant.index);
    const controllerLabel = controllerBadge(participant);
    const statusLabel = level.kind === "flash" ? level.text : modes[participant.attitude.mode];
    const meterValueText = `${participant.attitude.spirit} of 100 · ${statusLabel}`;
    return { participant, level, color, corner, controllerLabel, meterValueText };
  }),
);
</script>

<style scoped>
.match-hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.match-official {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 0.5rem;
  max-width: min(100%, 34rem);
}

.official-clock,
.official-callout {
  display: inline-flex;
  align-items: baseline;
  gap: 0.4rem;
  background: rgba(4, 20, 26, 0.88);
  border-top: 2px solid #00fefc;
  padding: 0.3rem 0.65rem;
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
}

.official-label {
  color: #c4c9d3;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  font-size: 0.72rem;
}

.official-callout--pin {
  border-top-color: #ffe197;
  color: #ffe197;
}

.official-callout--outside {
  border-top-color: #ff8070;
  color: #ffd4aa;
}

.spirit-hud-slot {
  position: absolute;
  width: clamp(8.1rem, 15.6vw, 14.4rem);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.spirit-hud-slot--bottom-left {
  bottom: 0;
  left: 0;
  flex-direction: column-reverse;
}

.spirit-hud-slot--bottom-right {
  bottom: 0;
  right: 0;
  flex-direction: column-reverse;
}

.spirit-hud-slot--top-left {
  top: 0;
  left: 0;
}

.spirit-hud-slot--top-right {
  top: 0;
  right: 0;
}

.hud-strength {
  margin-top: 0;
  background: #101217eb;
  border-top: 2px solid #f6b36e;
  padding: 0.45rem 0.65rem;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 640px) {
  .spirit-hud-slot {
    width: clamp(7.2rem, 28vw, 8.4rem);
  }
}
</style>
