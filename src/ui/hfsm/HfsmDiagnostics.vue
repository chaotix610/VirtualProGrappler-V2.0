<!-- Actionable validation diagnostics panel for the HFSM Editor. File: src/ui/hfsm/HfsmDiagnostics.vue -->
<template>
  <div class="hfsm-diagnostics" data-testid="hfsm-diagnostics">
    <div class="diag-summary" :class="validation.valid ? 'is-ok' : 'is-error'">
      <strong v-if="validation.valid && validation.warnings.length === 0">Valid HFSM — no errors or warnings</strong>
      <strong v-else-if="validation.valid">Valid HFSM ({{ validation.warnings.length }} warning{{ validation.warnings.length === 1 ? "" : "s" }})</strong>
      <strong v-else>
        {{ validation.errors.length }} error{{ validation.errors.length === 1 ? "" : "s" }},
        {{ validation.warnings.length }} warning{{ validation.warnings.length === 1 ? "" : "s" }}
      </strong>
    </div>

    <ul v-if="validation.diagnostics.length > 0" class="diag-list">
      <li
        v-for="(diag, index) in validation.diagnostics"
        :key="`${diag.code}-${index}`"
        class="diag-item"
        :class="`sev-${diag.severity}`"
        @click="focusDiagnostic(diag)"
      >
        <div class="diag-head">
          <span class="diag-badge">{{ diag.severity.toUpperCase() }}</span>
          <code class="diag-code">{{ diag.code }}</code>
        </div>
        <div class="diag-msg">{{ diag.message }}</div>
      </li>
    </ul>

    <p v-else class="diag-empty">
      All state IDs, hierarchy links, initial states, transition endpoints, reachability paths, and registry references
      verified cleanly.
    </p>
  </div>
</template>

<script setup lang="ts">
import type { HfsmDiagnostic, HfsmValidationResult } from "@/game/hfsm/types";

defineProps<{
  validation: HfsmValidationResult;
}>();

const emit = defineEmits<{
  (e: "select-state", stateId: string): void;
  (e: "select-transition", transitionId: string): void;
}>();

function focusDiagnostic(diag: HfsmDiagnostic) {
  if (diag.stateId) emit("select-state", diag.stateId);
  else if (diag.transitionId) emit("select-transition", diag.transitionId);
}
</script>

<style scoped>
.hfsm-diagnostics { display: flex; flex-direction: column; gap: 10px; font-size: 12.5px; }
.diag-summary {
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid;
}
.diag-summary.is-ok { background: #0c2920; border-color: #10b981; color: #a7f3d0; }
.diag-summary.is-error { background: #311219; border-color: #ef4444; color: #fecaca; }
.diag-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.diag-item {
  padding: 8px;
  border-radius: 6px;
  border: 1px solid #334155;
  background: #0f172a;
  cursor: pointer;
}
.diag-item:hover { border-color: #f59e0b; }
.diag-item.sev-error { border-left: 3px solid #ef4444; }
.diag-item.sev-warning { border-left: 3px solid #eab308; }
.diag-head { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }
.diag-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 3px;
}
.sev-error .diag-badge { background: #7f1d1d; color: #fecaca; }
.sev-warning .diag-badge { background: #713f12; color: #fef08a; }
.diag-code { font-size: 11px; color: #94a3b8; }
.diag-msg { color: #e2e8f0; line-height: 1.4; }
.diag-empty { color: #94a3b8; margin: 0; line-height: 1.45; }
</style>
