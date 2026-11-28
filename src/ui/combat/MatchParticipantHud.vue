<template>
  <div class="match-hud" aria-label="Participant HUD">
    <article v-for="participant in participants" :key="participant.index" :data-mode="participant.attitude.mode">
      <div class="participant-heading">
        <h2>{{ participant.name }}</h2>
        <span v-if="participant.attitude.mode !== 'normal'" class="mode">{{ modes[participant.attitude.mode] }}</span>
      </div>
      <meter :value="participant.attitude.spirit" min="0" max="100"
        :aria-label="`${participant.name} Spirit / Attitude`"
        :aria-valuetext="`${participant.attitude.spirit} of 100 · ${modes[participant.attitude.mode]}`" />
      <div class="meter-caption"><span>Spirit / Attitude</span><span>{{ participant.attitude.spirit }} / 100</span></div>
    </article>
  </div>
</template>

<script setup lang="ts">
import type { ParticipantSnapshot } from "./matchDevSnapshots";

defineProps<{ participants: readonly ParticipantSnapshot[] }>();
const modes = { normal: "Normal", empty: "Empty", full: "Full", special: "Special!" } as const;
</script>

<style scoped>
.match-hud { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr)); gap: .65rem; }
article { --meter: #f6b36e; min-width: 0; border-top: 2px solid var(--meter); background: #101217eb; padding: .65rem .85rem; }
article[data-mode="empty"] { --meter: #a0a9b7; }
article[data-mode="full"] { --meter: #ffe197; }
article[data-mode="special"] { --meter: #ff8070; }
.participant-heading, .meter-caption { display: flex; align-items: baseline; justify-content: space-between; gap: .5rem; }
h2 { margin: 0; font-size: 1.1rem; letter-spacing: .07em; }
.mode { color: var(--meter); font-weight: bold; }
meter { width: 100%; height: .7rem; display: block; margin: .4rem 0; }
meter::-webkit-meter-bar { background: #343944; border: none; border-radius: 0; }
meter::-webkit-meter-optimum-value { background: var(--meter); }
.meter-caption { color: #c4c9d3; font-size: .75rem; }
</style>
