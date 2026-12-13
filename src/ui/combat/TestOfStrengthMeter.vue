<template>
  <div class="strength">
    <span>Test of Strength</span>
    <meter :value="contest.meter" :min="-contest.limit" :max="contest.limit" aria-label="Test of Strength"
      :aria-valuetext="score" />
    <div class="strength-labels"><span>P{{ contest.receiver + 1 }}</span><span>{{ score }}</span><span>P{{ contest.actor + 1 }}</span></div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { StrengthSnapshot } from "@/game/combat/testOfStrength";

const props = defineProps<{ contest: StrengthSnapshot }>();
const score = computed(() => {
  const { actor, receiver, meter } = props.contest;
  return meter === 0 ? "Even" : `P${(meter > 0 ? actor : receiver) + 1} +${Math.abs(meter).toFixed(1)}`;
});
</script>

<style scoped>
.strength { margin-top: .65rem; color: #f6d0aa; font-size: .8rem; }
.strength meter { display: block; width: 100%; margin: .3rem 0; accent-color: #f6b36e; }
.strength-labels { display: flex; justify-content: space-between; color: #c4c9d3; font-variant-numeric: tabular-nums; }
</style>
