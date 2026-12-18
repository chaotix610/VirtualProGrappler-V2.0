<!-- Binary YES/NO or ON/OFF hud-dialog prompt matching Image #2 cyber-HUD chrome. File: src/ui/combat/MatchHudBooleanDialog.vue -->
<template>
  <MatchHudDialogFrame variant="hud">
    <h1 :id="titleId"><span aria-hidden="true">&lt;&lt; </span>{{ title }}<span aria-hidden="true"> &gt;&gt;</span></h1>
    <p v-if="message" :id="messageId" class="hud-toggle-message">{{ message }}</p>
    <div class="hud-toggle-choices" role="group" :aria-labelledby="titleId">
      <button
        type="button"
        :data-initial="value ? '' : undefined"
        :aria-pressed="value"
        @click="emit('choose', true)"
      >{{ trueLabel }}</button>
      <span class="hud-toggle-slash" aria-hidden="true">/</span>
      <button
        type="button"
        :data-initial="!value ? '' : undefined"
        :aria-pressed="!value"
        @click="emit('choose', false)"
      >{{ falseLabel }}</button>
    </div>
  </MatchHudDialogFrame>
</template>

<script setup lang="ts">
import MatchHudDialogFrame from "./MatchHudDialogFrame.vue";

withDefaults(defineProps<{
  titleId: string;
  title: string;
  value: boolean;
  trueLabel?: string;
  falseLabel?: string;
  message?: string;
  messageId?: string;
}>(), {
  trueLabel: "On",
  falseLabel: "Off",
});

const emit = defineEmits<{ choose: [value: boolean] }>();
</script>
