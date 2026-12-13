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
    <article v-for="participant in participants" :key="participant.index" :data-mode="participant.attitude.mode">
      <div class="participant-heading">
        <h2><span class="slot-badge">P{{ participant.index + 1 }}<span v-if="participant.writer === 'cpu'"> · CPU</span></span>{{ participant.name }}</h2>
        <span v-if="participant.attitude.mode !== 'normal'" class="mode">{{ modes[participant.attitude.mode] }}</span>
      </div>
      <meter :value="participant.attitude.spirit" min="0" max="100"
        :aria-label="`${participant.name} Spirit / Attitude`"
        :aria-valuetext="`${participant.attitude.spirit} of 100 · ${modes[participant.attitude.mode]}`" />
      <div class="meter-caption"><span>Spirit / Attitude</span><span>{{ participant.attitude.spirit }} / 100</span></div>
      <TestOfStrengthMeter v-if="participant.testOfStrength?.actor === participant.index" :contest="participant.testOfStrength" />
    </article>
  </div>
</template>

<script lang="ts">
export type { HudDirectorSnapshot, HudParticipantSnapshot } from "./matchSession";
</script>

<script setup lang="ts">
import type { HudDirectorSnapshot, HudParticipantSnapshot } from "./matchSession";
import TestOfStrengthMeter from "./TestOfStrengthMeter.vue";
defineProps<{ participants: readonly HudParticipantSnapshot[]; director?: HudDirectorSnapshot | null }>();
const modes = { normal: "Normal", empty: "Empty", full: "Full", special: "Special!" } as const;
</script>

<style scoped>
.match-hud { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr)); gap: .65rem; }
.match-official { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
.official-clock, .official-callout { display: inline-flex; align-items: baseline; gap: .4rem; background: #101217eb; border-top: 2px solid #d09662; padding: .3rem .65rem; font-size: .85rem; font-variant-numeric: tabular-nums; }
.official-label { color: #c4c9d3; text-transform: uppercase; letter-spacing: .06em; font-size: .72rem; }
.official-callout--pin { border-top-color: #ffe197; color: #ffe197; }
.official-callout--outside { border-top-color: #ff8070; color: #ffd4aa; }
article { --meter: #f6b36e; min-width: 0; border-top: 2px solid var(--meter); background: #101217eb; padding: .65rem .85rem; }
article[data-mode="empty"] { --meter: #a0a9b7; }
article[data-mode="full"] { --meter: #ffe197; }
article[data-mode="special"] { --meter: #ff8070; }
.participant-heading, .meter-caption { display: flex; align-items: baseline; justify-content: space-between; gap: .5rem; }
h2 { margin: 0; font-size: 1.1rem; letter-spacing: .07em; }
.slot-badge { display: inline-block; margin-inline-end: .45rem; font-size: .7rem; color: #c4c9d3; }
.mode { color: var(--meter); font-weight: bold; }
meter { width: 100%; height: .7rem; display: block; margin: .4rem 0; }
meter::-webkit-meter-bar { background: #343944; border: none; border-radius: 0; }
meter::-webkit-meter-optimum-value { background: var(--meter); }
.meter-caption { color: #c4c9d3; font-size: .75rem; }
</style>
