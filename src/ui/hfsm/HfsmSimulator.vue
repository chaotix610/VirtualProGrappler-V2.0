<!-- Live interactive HFSM simulator/debugger backed directly by HfsmRuntime. File: src/ui/hfsm/HfsmSimulator.vue -->
<template>
  <div class="hfsm-simulator" data-testid="hfsm-simulator">
    <div v-if="!validation.valid" class="sim-blocked">
      Fix {{ validation.errors.length }} validation error{{ validation.errors.length === 1 ? "" : "s" }} before running
      the live simulator.
    </div>

    <template v-else-if="runtime">
      <div class="sim-status">
        <div>
          <div class="sim-label">Active path</div>
          <div class="sim-path" data-testid="sim-active-path">
            {{ activePathLabels.join(" › ") }}
          </div>
        </div>
        <div class="sim-tick">Tick {{ tickCount }}</div>
      </div>

      <div class="sim-actions-bar">
        <button type="button" data-testid="sim-tick-btn" @click="stepTick">Step Tick (update)</button>
        <button type="button" data-testid="sim-reset-btn" @click="resetRuntime">Reset</button>
      </div>

      <!-- Editable Sample Context (tests guards live) -->
      <div class="sim-section">
        <div class="sim-label">Mock Wrestler Context (Guard Inputs)</div>
        <div class="ctx-grid">
          <label class="ctx-slider">
            <span>Stamina: <strong>{{ ctx.stamina }}</strong></span>
            <input v-model.number="ctx.stamina" type="range" min="0" max="100" step="5" />
          </label>
          <label class="ctx-check">
            <input v-model="ctx.hasMoveSelected" type="checkbox" />
            <span>hasMoveSelected</span>
          </label>
          <label class="ctx-check">
            <input v-model="ctx.protectedTransition" type="checkbox" />
            <span>protectedTransition</span>
          </label>
          <label class="ctx-check">
            <input v-model="ctx.groundedReady" type="checkbox" />
            <span>groundedReady</span>
          </label>
        </div>
        <div class="ctx-meta">
          stunTicks: <code>{{ ctx.stunTicksRemaining }}</code> · moving: <code>{{ ctx.isMoving }}</code> · grapple:
          <code>{{ ctx.inGrapple }}</code>
        </div>
      </div>

      <!-- Available Transitions from Active Path -->
      <div class="sim-section">
        <div class="sim-label">Available Events from Active Path</div>
        <div class="event-list">
          <button
            v-for="item in available"
            :key="item.transition.id"
            type="button"
            class="event-btn"
            :class="{ 'is-blocked': !item.guardPassed }"
            :data-testid="`sim-event-${item.transition.event}`"
            @click="dispatchEvent(item.transition.event)"
          >
            <span class="ev-top">
              <strong>{{ item.transition.event }}</strong>
              <span class="ev-source" :class="`src-${item.eventSource}`">{{ item.eventSource }}</span>
            </span>
            <span class="ev-sub">
              {{ stateLabel(item.sourceStateId) }} → {{ stateLabel(item.transition.targetId) }}
              <span v-if="item.transition.guard" class="ev-guard">
                [{{ item.transition.guard }}: {{ item.guardPassed ? "PASS" : "BLOCKED" }}]
              </span>
            </span>
          </button>
          <div v-if="available.length === 0" class="muted">No outgoing transitions from active path.</div>
        </div>
      </div>

      <!-- Trace Log -->
      <div class="sim-section">
        <div class="sim-label">Execution Trace (newest first)</div>
        <ul class="trace-list" data-testid="sim-trace">
          <li v-for="entry in recentTrace" :key="entry.step" class="trace-item" :class="`kind-${entry.kind}`">
            <div class="trace-head">
              <span>#{{ entry.step }} ({{ entry.kind }})</span>
              <code v-if="entry.event">{{ entry.event.id }}</code>
            </div>
            <div v-if="entry.kind === 'transition'" class="trace-detail">
              {{ stateLabel(entry.fromLeafId ?? "") }} → {{ stateLabel(entry.toLeafId ?? "") }}
            </div>
            <div v-if="entry.executedActions.length > 0" class="trace-actions">
              actions: {{ entry.executedActions.join(", ") }}
            </div>
            <div v-if="entry.blockedGuards.length > 0" class="trace-blocked">
              blocked by: {{ entry.blockedGuards.map((g) => g.guard).join(", ") }}
            </div>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch } from "vue";
import { HfsmRuntime, type HfsmTraceEntry } from "@/game/hfsm/runtime";
import { createSampleWrestlerContext, sampleWrestlerRegistry, type SampleWrestlerContext } from "@/game/hfsm/sampleRegistry";
import type { HfsmBehaviorRegistry, HfsmDocument, HfsmValidationResult } from "@/game/hfsm/types";

const props = defineProps<{
  doc: HfsmDocument;
  registry?: HfsmBehaviorRegistry<any>;
  validation: HfsmValidationResult;
}>();

const emit = defineEmits<{
  (e: "sim-state", payload: { activePath: readonly string[]; activeLeafId: string | null; lastTransitionId: string | null }): void;
}>();

const ctx = reactive<SampleWrestlerContext>(createSampleWrestlerContext());
const runtime = shallowRef<HfsmRuntime<SampleWrestlerContext> | null>(null);
const revision = ref(0);
const lastTransitionId = ref<string | null>(null);

function stateLabel(id: string): string {
  return props.doc.states.find((s) => s.id === id)?.label ?? id;
}

function emitState() {
  if (!runtime.value) {
    emit("sim-state", { activePath: [], activeLeafId: null, lastTransitionId: null });
    return;
  }
  emit("sim-state", {
    activePath: [...runtime.value.activePath],
    activeLeafId: runtime.value.activeLeafId,
    lastTransitionId: lastTransitionId.value,
  });
}

function rebuildRuntime() {
  Object.assign(ctx, createSampleWrestlerContext());
  lastTransitionId.value = null;
  if (!props.validation.valid) {
    runtime.value = null;
    revision.value++;
    emitState();
    return;
  }
  try {
    runtime.value = new HfsmRuntime(props.doc, (props.registry ?? sampleWrestlerRegistry) as HfsmBehaviorRegistry<SampleWrestlerContext>, ctx);
  } catch {
    runtime.value = null;
  }
  revision.value++;
  emitState();
}

watch(
  () => [props.doc, props.validation.valid],
  () => rebuildRuntime(),
  { immediate: true },
);

const tickCount = computed(() => {
  void revision.value;
  return runtime.value?.tick ?? 0;
});

const activePathLabels = computed(() => {
  void revision.value;
  return (runtime.value?.activePath ?? []).map(stateLabel);
});

const available = computed(() => {
  void revision.value;
  // Touch reactive ctx properties so guard badges update live as sliders/checkboxes change
  void ctx.stamina;
  void ctx.hasMoveSelected;
  void ctx.protectedTransition;
  void ctx.groundedReady;
  return runtime.value?.availableTransitions() ?? [];
});

const recentTrace = computed<HfsmTraceEntry[]>(() => {
  void revision.value;
  return [...(runtime.value?.trace ?? [])].reverse().slice(0, 20);
});

function dispatchEvent(eventId: string) {
  if (!runtime.value) return;
  const res = runtime.value.dispatch(eventId);
  lastTransitionId.value = res.transitionId;
  revision.value++;
  emitState();
}

function stepTick() {
  if (!runtime.value) return;
  runtime.value.update();
  revision.value++;
  emitState();
}

function resetRuntime() {
  rebuildRuntime();
}
</script>

<style scoped>
.hfsm-simulator { display: flex; flex-direction: column; gap: 10px; font-size: 12.5px; }
.sim-blocked {
  padding: 8px 10px;
  border-radius: 6px;
  background: #311219;
  border: 1px solid #ef4444;
  color: #fecaca;
}
.sim-status {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 10px;
  border-radius: 6px;
  background: #0c2920;
  border: 1px solid #10b981;
}
.sim-label { font-size: 11px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 4px; }
.sim-path { font-weight: 700; color: #a7f3d0; font-size: 13.5px; }
.sim-tick {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  color: #6ee7b7;
}
.sim-actions-bar { display: flex; gap: 6px; }
.sim-actions-bar button {
  flex: 1;
  background: #1e293b;
  color: #e2e8f0;
  border: 1px solid #475569;
  border-radius: 5px;
  padding: 5px 8px;
  font-size: 12px;
  cursor: pointer;
}
.sim-actions-bar button:hover { border-color: #34d399; }
.sim-section { border-top: 1px solid #1e293b; padding-top: 8px; }
.ctx-grid { display: flex; flex-direction: column; gap: 5px; }
.ctx-slider { display: flex; flex-direction: column; gap: 2px; font-size: 12px; }
.ctx-check { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.ctx-meta { margin-top: 6px; color: #94a3b8; font-size: 11.5px; }
.event-list { display: flex; flex-direction: column; gap: 5px; }
.event-btn {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 2px;
  text-align: left;
  padding: 6px 8px;
  border-radius: 5px;
  background: #162235;
  border: 1px solid #334155;
  color: #e2e8f0;
  cursor: pointer;
}
.event-btn:hover { border-color: #38bdf8; }
.event-btn.is-blocked { opacity: 0.65; border-style: dashed; border-color: #ef4444; }
.ev-top { display: flex; justify-content: space-between; align-items: center; font-size: 12px; }
.ev-sub { font-size: 11px; color: #94a3b8; }
.ev-guard { color: #fbbf24; }
.ev-source {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 3px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.src-gameplay { background: #1e3a8a; color: #bfdbfe; }
.src-animationNotify { background: #4c1d95; color: #ddd6fe; }
.src-timer { background: #713f12; color: #fef08a; }
.src-system { background: #334155; color: #e2e8f0; }

.trace-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; max-height: 220px; overflow: auto; }
.trace-item {
  padding: 6px 8px;
  border-radius: 5px;
  background: #0f172a;
  border: 1px solid #1e293b;
  font-size: 11.5px;
}
.trace-item.kind-transition { border-left: 3px solid #10b981; }
.trace-item.kind-ignored { border-left: 3px solid #f59e0b; }
.trace-item.kind-init { border-left: 3px solid #38bdf8; }
.trace-head { display: flex; justify-content: space-between; color: #94a3b8; margin-bottom: 2px; }
.trace-detail { color: #f1f5f9; font-weight: 600; }
.trace-actions { color: #93c5fd; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; }
.trace-blocked { color: #fca5a5; font-size: 11px; }
.muted { color: #64748b; font-size: 12px; }
</style>
