<!-- Property inspector for the HFSM machine, selected state, or selected transition. File: src/ui/hfsm/HfsmInspector.vue -->
<template>
  <div class="hfsm-inspector" data-testid="hfsm-inspector">
    <!-- Selected State Inspector -->
    <template v-if="selectedState">
      <div class="section-head">
        <h3>State: {{ selectedState.label || "(unnamed)" }}</h3>
        <span class="id-pill">{{ selectedState.id }}</span>
      </div>

      <label class="field">
        <span>Label</span>
        <input
          data-testid="inspector-state-label"
          type="text"
          :value="selectedState.label"
          @input="emit('rename-state', { stateId: selectedState.id, label: ($event.target as HTMLInputElement).value })"
        />
      </label>

      <div class="row-2">
        <label class="field">
          <span>Kind</span>
          <select
            data-testid="inspector-state-kind"
            :value="selectedState.kind"
            @change="emit('update-state', { stateId: selectedState.id, patch: { kind: ($event.target as HTMLSelectElement).value as 'leaf' | 'group' } })"
          >
            <option value="leaf">Leaf state</option>
            <option value="group">Compound group</option>
          </select>
        </label>

        <label class="field">
          <span>Parent group</span>
          <select
            data-testid="inspector-state-parent"
            :value="selectedState.parentId ?? ''"
            @change="emit('reparent-state', { stateId: selectedState.id, parentId: ($event.target as HTMLSelectElement).value || null })"
          >
            <option value="">(Top level)</option>
            <option v-for="group in validParentGroups" :key="group.id" :value="group.id">
              {{ group.label }} ({{ group.id }})
            </option>
          </select>
        </label>
      </div>

      <div v-if="selectedState.kind === 'group'" class="field">
        <span>Initial child state</span>
        <select
          data-testid="inspector-group-initial"
          :value="selectedState.initialStateId ?? ''"
          @change="emit('set-initial', { parentId: selectedState.id, childId: ($event.target as HTMLSelectElement).value })"
        >
          <option value="" disabled>Select initial child…</option>
          <option v-for="child in directChildren" :key="child.id" :value="child.id">
            {{ child.label }} ({{ child.id }})
          </option>
        </select>
      </div>

      <div class="inline-actions">
        <button
          type="button"
          :disabled="isCurrentInitial"
          @click="emit('set-initial', { parentId: selectedState.parentId, childId: selectedState.id })"
        >
          {{ isCurrentInitial ? "Initial state ✓" : "Set as initial" }}
        </button>
        <button
          v-if="selectedState.kind === 'group'"
          type="button"
          data-testid="inspector-add-child"
          @click="emit('add-child-state', selectedState.id)"
        >
          + Child state
        </button>
        <button
          type="button"
          data-testid="inspector-start-transition"
          @click="emit('start-transition-from', selectedState.id)"
        >
          + Transition from
        </button>
      </div>

      <div v-if="selectedState.kind === 'leaf'" class="row-2">
        <label class="field">
          <span>VPG numericId (optional)</span>
          <input
            type="number"
            min="0"
            placeholder="e.g. 1"
            :value="selectedState.numericId ?? ''"
            @change="onNumericIdChange"
          />
        </label>
        <label class="field checkbox-field">
          <input
            type="checkbox"
            :checked="Boolean(selectedState.paired)"
            @change="emit('update-state', { stateId: selectedState.id, patch: { paired: ($event.target as HTMLInputElement).checked || undefined } })"
          />
          <span>Paired engagement leaf</span>
        </label>
      </div>

      <label class="field">
        <span>Description</span>
        <textarea
          rows="2"
          :value="selectedState.description ?? ''"
          @input="emit('update-state', { stateId: selectedState.id, patch: { description: ($event.target as HTMLTextAreaElement).value || undefined } })"
        />
      </label>

      <!-- Action Hooks (onEnter / onExit / onUpdate) -->
      <div v-for="hook in HOOK_FIELDS" :key="hook.key" class="hook-section">
        <div class="hook-label">{{ hook.label }}</div>
        <div class="chip-list">
          <span v-for="(actionId, idx) in selectedState[hook.key] ?? []" :key="`${actionId}-${idx}`" class="action-chip">
            <code>{{ actionId }}</code>
            <button type="button" title="Remove action" @click="removeStateAction(hook.key, idx)">×</button>
          </span>
          <span v-if="!(selectedState[hook.key]?.length)" class="muted">None</span>
        </div>
        <div class="add-ref-row">
          <select v-model="pendingAction[hook.key]">
            <option value="">Add action ref…</option>
            <option v-for="act in registryActions" :key="act.id" :value="act.id">
              {{ act.id }} — {{ act.label }}
            </option>
          </select>
          <button type="button" :disabled="!pendingAction[hook.key]" @click="addStateAction(hook.key)">Add</button>
        </div>
      </div>

      <div class="danger-zone">
        <button type="button" class="danger-btn" data-testid="inspector-delete-state" @click="emit('delete-state', selectedState.id)">
          Delete state
        </button>
      </div>
    </template>

    <!-- Selected Transition Inspector -->
    <template v-else-if="selectedTransition">
      <div class="section-head">
        <h3>Transition</h3>
        <span class="id-pill">{{ selectedTransition.id }}</span>
      </div>

      <div class="row-2">
        <label class="field">
          <span>Source state</span>
          <select
            data-testid="inspector-tr-source"
            :value="selectedTransition.sourceId"
            @change="emit('update-transition', { transitionId: selectedTransition.id, patch: { sourceId: ($event.target as HTMLSelectElement).value } })"
          >
            <option v-for="s in doc.states" :key="s.id" :value="s.id">{{ s.label }} ({{ s.id }})</option>
          </select>
        </label>

        <label class="field">
          <span>Target state</span>
          <select
            data-testid="inspector-tr-target"
            :value="selectedTransition.targetId"
            @change="emit('update-transition', { transitionId: selectedTransition.id, patch: { targetId: ($event.target as HTMLSelectElement).value } })"
          >
            <option v-for="s in doc.states" :key="s.id" :value="s.id">{{ s.label }} ({{ s.id }})</option>
          </select>
        </label>
      </div>

      <label class="field">
        <span>Event / Trigger ID</span>
        <select
          v-if="registryEvents.length > 0 && isKnownOrEmptyEvent"
          data-testid="inspector-tr-event"
          :value="selectedTransition.event"
          @change="emit('update-transition', { transitionId: selectedTransition.id, patch: { event: ($event.target as HTMLSelectElement).value } })"
        >
          <option v-for="ev in registryEvents" :key="ev.id" :value="ev.id">
            {{ ev.id }} ({{ ev.source }}) — {{ ev.label }}
          </option>
        </select>
        <input
          data-testid="inspector-tr-event-input"
          type="text"
          :value="selectedTransition.event"
          placeholder="Event identifier"
          @input="emit('update-transition', { transitionId: selectedTransition.id, patch: { event: ($event.target as HTMLInputElement).value } })"
        />
      </label>

      <div class="row-2">
        <label class="field">
          <span>Display label (optional)</span>
          <input
            data-testid="inspector-tr-label"
            type="text"
            :value="selectedTransition.label ?? ''"
            placeholder="Defaults to event ID"
            @input="emit('update-transition', { transitionId: selectedTransition.id, patch: { label: ($event.target as HTMLInputElement).value || undefined } })"
          />
        </label>

        <label class="field">
          <span>Priority</span>
          <input
            type="number"
            step="1"
            :value="selectedTransition.priority ?? 0"
            @change="emit('update-transition', { transitionId: selectedTransition.id, patch: { priority: Number(($event.target as HTMLInputElement).value) || 0 } })"
          />
        </label>
      </div>

      <label class="field">
        <span>Guard condition</span>
        <select
          data-testid="inspector-tr-guard"
          :value="selectedTransition.guard ?? ''"
          @change="emit('update-transition', { transitionId: selectedTransition.id, patch: { guard: ($event.target as HTMLSelectElement).value || null } })"
        >
          <option value="">(None — always allowed)</option>
          <option v-for="g in registryGuards" :key="g.id" :value="g.id">
            {{ g.id }} — {{ g.label }}
          </option>
        </select>
      </label>

      <div class="hook-section">
        <div class="hook-label">Transition actions</div>
        <div class="chip-list">
          <span v-for="(actionId, idx) in selectedTransition.actions ?? []" :key="`${actionId}-${idx}`" class="action-chip">
            <code>{{ actionId }}</code>
            <button type="button" title="Remove action" @click="removeTransitionAction(idx)">×</button>
          </span>
          <span v-if="!(selectedTransition.actions?.length)" class="muted">None</span>
        </div>
        <div class="add-ref-row">
          <select v-model="pendingTransitionAction">
            <option value="">Add action ref…</option>
            <option v-for="act in registryActions" :key="act.id" :value="act.id">
              {{ act.id }} — {{ act.label }}
            </option>
          </select>
          <button type="button" :disabled="!pendingTransitionAction" @click="addTransitionAction">Add</button>
        </div>
      </div>

      <div class="danger-zone">
        <button
          type="button"
          class="danger-btn"
          data-testid="inspector-delete-transition"
          @click="emit('delete-transition', selectedTransition.id)"
        >
          Delete transition
        </button>
      </div>
    </template>

    <!-- Machine Root Properties -->
    <template v-else>
      <div class="section-head">
        <h3>Machine Settings</h3>
        <span class="id-pill">{{ doc.id }}</span>
      </div>

      <label class="field">
        <span>Machine Name</span>
        <input
          type="text"
          :value="doc.name"
          @input="emit('update-machine', { name: ($event.target as HTMLInputElement).value })"
        />
      </label>

      <label class="field">
        <span>Machine ID (filename slug)</span>
        <input
          type="text"
          :value="doc.id"
          @input="emit('update-machine', { id: ($event.target as HTMLInputElement).value })"
        />
      </label>

      <label class="field">
        <span>Root Initial State</span>
        <select
          :value="doc.initialStateId"
          @change="emit('set-initial', { parentId: null, childId: ($event.target as HTMLSelectElement).value })"
        >
          <option v-for="s in topLevelStates" :key="s.id" :value="s.id">{{ s.label }} ({{ s.id }})</option>
        </select>
      </label>

      <label class="field">
        <span>Description</span>
        <textarea
          rows="3"
          :value="doc.description ?? ''"
          @input="emit('update-machine', { description: ($event.target as HTMLTextAreaElement).value || undefined })"
        />
      </label>

      <p class="hint">
        Click any state or transition on the canvas to edit it. Drag states to reposition them (dragging a group moves
        its nested children together).
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { isDescendantOf } from "@/game/hfsm/model";
import type { HfsmBehaviorRegistry, HfsmDocument, HfsmStateNode, HfsmTransition } from "@/game/hfsm/types";

const HOOK_FIELDS = [
  { key: "onEnter" as const, label: "Entry actions (onEnter)" },
  { key: "onExit" as const, label: "Exit actions (onExit)" },
  { key: "onUpdate" as const, label: "Tick actions (onUpdate)" },
];

const props = defineProps<{
  doc: HfsmDocument;
  registry?: HfsmBehaviorRegistry<any>;
  selectedStateId: string | null;
  selectedTransitionId: string | null;
}>();

const emit = defineEmits<{
  (e: "update-machine", patch: Partial<Pick<HfsmDocument, "id" | "name" | "description">>): void;
  (e: "rename-state", payload: { stateId: string; label: string }): void;
  (e: "update-state", payload: { stateId: string; patch: Partial<Omit<HfsmStateNode, "id" | "parentId">> }): void;
  (e: "reparent-state", payload: { stateId: string; parentId: string | null }): void;
  (e: "set-initial", payload: { parentId: string | null; childId: string }): void;
  (e: "add-child-state", parentId: string): void;
  (e: "start-transition-from", stateId: string): void;
  (e: "delete-state", stateId: string): void;
  (e: "update-transition", payload: { transitionId: string; patch: Partial<Omit<HfsmTransition, "id">> }): void;
  (e: "delete-transition", transitionId: string): void;
}>();

const pendingAction = reactive({ onEnter: "", onExit: "", onUpdate: "" });
const pendingTransitionAction = ref("");

const selectedState = computed(() =>
  props.selectedStateId ? props.doc.states.find((s) => s.id === props.selectedStateId) ?? null : null,
);
const selectedTransition = computed(() =>
  props.selectedTransitionId ? props.doc.transitions.find((t) => t.id === props.selectedTransitionId) ?? null : null,
);

const topLevelStates = computed(() => props.doc.states.filter((s) => s.parentId === null));

const validParentGroups = computed(() => {
  const s = selectedState.value;
  if (!s) return [];
  return props.doc.states.filter(
    (candidate) => candidate.kind === "group" && candidate.id !== s.id && !isDescendantOf(props.doc, candidate.id, s.id),
  );
});

const directChildren = computed(() => {
  const s = selectedState.value;
  if (!s) return [];
  return props.doc.states.filter((c) => c.parentId === s.id);
});

const isCurrentInitial = computed(() => {
  const s = selectedState.value;
  if (!s) return false;
  if (s.parentId === null) return props.doc.initialStateId === s.id;
  const parent = props.doc.states.find((p) => p.id === s.parentId);
  return parent?.initialStateId === s.id;
});

const registryEvents = computed(() => (props.registry ? Object.values(props.registry.events) : []));
const registryGuards = computed(() => (props.registry ? Object.values(props.registry.guards) : []));
const registryActions = computed(() => (props.registry ? Object.values(props.registry.actions) : []));

const isKnownOrEmptyEvent = computed(() => {
  if (!selectedTransition.value || !props.registry) return false;
  return !selectedTransition.value.event || selectedTransition.value.event in props.registry.events;
});

function onNumericIdChange(event: Event) {
  if (!selectedState.value) return;
  const raw = (event.target as HTMLInputElement).value.trim();
  const numericId = raw === "" ? undefined : Number.parseInt(raw, 10);
  emit("update-state", {
    stateId: selectedState.value.id,
    patch: { numericId: Number.isNaN(numericId as number) ? undefined : numericId },
  });
}

function addStateAction(key: "onEnter" | "onExit" | "onUpdate") {
  if (!selectedState.value || !pendingAction[key]) return;
  const current = [...(selectedState.value[key] ?? []), pendingAction[key]];
  pendingAction[key] = "";
  emit("update-state", { stateId: selectedState.value.id, patch: { [key]: current } });
}

function removeStateAction(key: "onEnter" | "onExit" | "onUpdate", index: number) {
  if (!selectedState.value) return;
  const next = [...(selectedState.value[key] ?? [])];
  next.splice(index, 1);
  emit("update-state", { stateId: selectedState.value.id, patch: { [key]: next } });
}

function addTransitionAction() {
  if (!selectedTransition.value || !pendingTransitionAction.value) return;
  const next = [...(selectedTransition.value.actions ?? []), pendingTransitionAction.value];
  pendingTransitionAction.value = "";
  emit("update-transition", { transitionId: selectedTransition.value.id, patch: { actions: next } });
}

function removeTransitionAction(index: number) {
  if (!selectedTransition.value) return;
  const next = [...(selectedTransition.value.actions ?? [])];
  next.splice(index, 1);
  emit("update-transition", { transitionId: selectedTransition.value.id, patch: { actions: next } });
}
</script>

<style scoped>
.hfsm-inspector {
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.section-head h3 { margin: 0; font-size: 14px; color: #f8fafc; }
.id-pill {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 4px;
  background: #1e293b;
  color: #93c5fd;
  border: 1px solid #334155;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.field > span { font-size: 11.5px; color: #94a3b8; }
.field input[type="text"],
.field input[type="number"],
.field select,
.field textarea {
  background: #0f172a;
  color: #f1f5f9;
  border: 1px solid #334155;
  border-radius: 5px;
  padding: 6px 8px;
  font: inherit;
  font-size: 12.5px;
}
.checkbox-field {
  flex-direction: row;
  align-items: center;
  gap: 6px;
  padding-top: 18px;
}
.row-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.inline-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.inline-actions button,
.add-ref-row button {
  background: #1e293b;
  color: #e2e8f0;
  border: 1px solid #475569;
  border-radius: 5px;
  padding: 5px 8px;
  font-size: 12px;
  cursor: pointer;
}
.inline-actions button:disabled,
.add-ref-row button:disabled { opacity: 0.45; cursor: default; }
.hook-section {
  border-top: 1px solid #1e293b;
  padding-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.hook-label { font-size: 11.5px; color: #94a3b8; }
.chip-list { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.action-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border-radius: 4px;
  background: #172554;
  border: 1px solid #3b82f6;
  color: #dbeafe;
  font-size: 11.5px;
}
.action-chip button {
  background: transparent;
  border: none;
  color: #93c5fd;
  cursor: pointer;
  padding: 0 2px;
}
.add-ref-row { display: grid; grid-template-columns: 1fr auto; gap: 6px; }
.add-ref-row select {
  background: #0f172a;
  color: #f1f5f9;
  border: 1px solid #334155;
  border-radius: 5px;
  padding: 4px 6px;
  font-size: 12px;
}
.muted { color: #64748b; font-size: 12px; }
.hint { color: #94a3b8; font-size: 12px; line-height: 1.45; margin: 4px 0 0; }
.danger-zone {
  border-top: 1px solid #1e293b;
  padding-top: 10px;
}
.danger-btn {
  background: #3b1219;
  color: #fecdd3;
  border: 1px solid #ef4444;
  border-radius: 5px;
  padding: 6px 10px;
  font-size: 12px;
  cursor: pointer;
}
.danger-btn:hover { background: #5b1824; }
</style>
