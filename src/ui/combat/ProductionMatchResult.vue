<!-- Production Singles result dialog body (MODE-D8, SAVE-D8). File: src/ui/combat/ProductionMatchResult.vue -->
<template>
  <h1 id="production-dialog-title">Match Result</h1>
  <dl class="result-summary">
    <template v-if="summary.decisive">
      <dt>Winner</dt><dd data-result="winner">{{ summary.winner }}</dd>
      <dt>Loser</dt><dd data-result="loser">{{ summary.loser }}</dd>
    </template>
    <template v-else>
      <dt>Draw</dt><dd data-result="draw">{{ summary.drawReason }}</dd>
    </template>
    <dt>Finish Kind</dt><dd data-result="finish">{{ summary.finish }}</dd>
    <dt>Elapsed Time</dt><dd data-result="elapsed">{{ summary.elapsed }}</dd>
  </dl>

  <p v-if="saveState === 'saving'" class="save-note" role="status">{{ messages.saving }}</p>
  <p v-else-if="saveState === 'saved'" class="save-note" role="status">{{ messages.saved }}</p>
  <p v-else-if="saveState === 'temporary'" class="save-note" role="status">{{ messages.temporary }}</p>
  <p v-else-if="saveState === 'skipped'" class="save-note">{{ messages.skipped }}</p>
  <div v-else-if="saveState === 'failed'" class="save-failure" role="alert">
    <p>{{ saveError || 'The match result could not be saved.' }}</p>
    <button type="button" @click="emit('retry-save')">Retry Saving</button>
  </div>

  <div class="dialog-actions">
    <button type="button" data-initial @click="emit('rematch')">Rematch</button>
    <button type="button" @click="emit('setup')">Match Setup</button>
    <button type="button" @click="emit('main-menu')">Main Menu</button>
  </div>
</template>

<script setup lang="ts">
/**
 * The committed result with slot-prefixed names, Finish Kind and Elapsed
 * Time, plus non-blocking S5-alpha save feedback. Every action stays enabled
 * during the winner taunt and after a failed write.
 */
import { computed } from "vue";
import type { MatchResult } from "./matchSession";
import { projectResultView, SAVE_MESSAGES, type MatchSaveState } from "./productionMatchView";

const props = defineProps<{
  result: MatchResult;
  saveState: MatchSaveState;
  saveError?: string;
}>();
const emit = defineEmits<{ rematch: []; setup: []; "main-menu": []; "retry-save": [] }>();

const summary = computed(() => projectResultView(props.result));
const messages = SAVE_MESSAGES;
</script>

<style scoped>
.result-summary { display: grid; grid-template-columns: max-content 1fr; gap: .4rem .85rem; margin: 0 0 .9rem; }
.result-summary dt { color: #c9bcc1; }
.result-summary dd { margin: 0; overflow-wrap: anywhere; font-weight: 600; }
.save-note { margin: .4rem 0; color: #d9cfd3; font-size: .9rem; }
.save-failure { margin: .5rem 0; padding: .6rem .75rem; border: 1px solid #b0643c; background: #2c1a14; color: #ffd4aa; }
.save-failure p { margin: 0 0 .5rem; }
.dialog-actions { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: 1rem; }
</style>
