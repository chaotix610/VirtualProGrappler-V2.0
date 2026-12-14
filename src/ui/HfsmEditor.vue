<!-- Interactive dev-only Visual HFSM Editor backed directly by structured HFSM JSON and HfsmRuntime. File: src/ui/HfsmEditor.vue -->
<template>
  <div class="hfsm-editor" data-testid="hfsm-editor">
    <header class="editor-toolbar">
      <div class="toolbar-group">
        <button type="button" class="btn-subtle" data-testid="hfsm-back-btn" @click="emit('back')">← Menu</button>
        <h1 class="editor-title">HFSM Editor</h1>
        <span v-if="dirty" class="dirty-badge" data-testid="hfsm-dirty-badge">Unsaved</span>
      </div>

      <div class="toolbar-group">
        <select
          class="model-select"
          data-testid="hfsm-model-select"
          :value="activeModelId"
          @change="onSelectModel(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="m in modelList" :key="m.id" :value="m.id">
            {{ m.name }} ({{ m.id }})
          </option>
        </select>
        <button type="button" data-testid="hfsm-reopen-btn" @click="reopenCurrent">Reopen</button>
        <button type="button" data-testid="hfsm-new-btn" @click="createNewModel">New</button>
      </div>

      <div class="toolbar-group">
        <button type="button" data-testid="hfsm-add-leaf-btn" @click="addState('leaf')">+ Leaf State</button>
        <button type="button" data-testid="hfsm-add-group-btn" @click="addState('group')">+ Group</button>
        <button
          type="button"
          :class="{ 'is-active': connectMode }"
          data-testid="hfsm-connect-btn"
          @click="toggleConnectMode"
        >
          {{ connectMode ? "Cancel Connect" : "+ Transition" }}
        </button>
      </div>

      <div class="toolbar-group toolbar-right">
        <button
          type="button"
          class="btn-primary"
          data-testid="hfsm-save-btn"
          :disabled="!serverWritable || saving"
          :title="serverWritable ? 'Save to data/hfsm/<id>.hfsm.json' : 'Dev server write endpoint unavailable — use Export JSON'"
          @click="saveCurrent"
        >
          {{ saving ? "Saving…" : "Save" }}
        </button>
        <button type="button" data-testid="hfsm-export-btn" @click="exportJson">Export JSON</button>
        <button type="button" data-testid="hfsm-import-btn" @click="triggerImport">Import JSON</button>
        <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="onFileImport" />
      </div>
    </header>

    <div v-if="statusBanner" class="status-banner" :class="`tone-${statusBanner.tone}`" data-testid="hfsm-status">
      {{ statusBanner.text }}
    </div>

    <div class="editor-body">
      <main class="editor-stage">
        <HfsmCanvas
          ref="canvasRef"
          :doc="doc"
          :selected-state-id="selectedStateId"
          :selected-transition-id="selectedTransitionId"
          :connect-mode="connectMode"
          :connect-source-id="connectSourceId"
          :diagnostics="validation.diagnostics"
          :active-path="simState.activePath"
          :active-leaf-id="simState.activeLeafId"
          :last-transition-id="simState.lastTransitionId"
          @select-state="selectState"
          @select-transition="selectTransition"
          @clear-selection="clearSelection"
          @move-state="onMoveState"
          @resize-state="onResizeState"
          @connect-click="onConnectClick"
          @cancel-connect="cancelConnect"
        />
      </main>

      <aside class="editor-sidebar">
        <nav class="sidebar-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'inspector'"
            :class="{ 'is-active': activeTab === 'inspector' }"
            data-testid="tab-inspector"
            @click="activeTab = 'inspector'"
          >
            Inspector
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'diagnostics'"
            :class="{ 'is-active': activeTab === 'diagnostics', 'has-errors': !validation.valid }"
            data-testid="tab-diagnostics"
            @click="activeTab = 'diagnostics'"
          >
            Validation ({{ validation.errors.length }}/{{ validation.warnings.length }})
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'simulate'"
            :class="{ 'is-active': activeTab === 'simulate' }"
            data-testid="tab-simulate"
            @click="activeTab = 'simulate'"
          >
            Simulate
          </button>
        </nav>

        <div class="sidebar-content">
          <HfsmInspector
            v-if="activeTab === 'inspector'"
            :doc="doc"
            :registry="registry"
            :selected-state-id="selectedStateId"
            :selected-transition-id="selectedTransitionId"
            @update-machine="onUpdateMachine"
            @rename-state="onRenameState"
            @update-state="onUpdateState"
            @reparent-state="onReparentState"
            @set-initial="onSetInitial"
            @add-child-state="onAddChildState"
            @start-transition-from="onStartTransitionFrom"
            @delete-state="onDeleteState"
            @update-transition="onUpdateTransition"
            @delete-transition="onDeleteTransition"
          />

          <HfsmDiagnostics
            v-else-if="activeTab === 'diagnostics'"
            :validation="validation"
            @select-state="focusStateFromDiag"
            @select-transition="focusTransitionFromDiag"
          />

          <HfsmSimulator
            v-else
            :doc="doc"
            :registry="registry"
            :validation="validation"
            @sim-state="onSimState"
          />
        </div>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import {
  canonicalizeHfsmDocument,
  createState,
  createTransition,
  deleteState,
  deleteTransition,
  moveStateLayout,
  renameState,
  reparentState,
  setInitialState,
  updateState,
  updateTransition,
} from "@/game/hfsm/model";
import { getBehaviorRegistry, sampleWrestlerRegistry } from "@/game/hfsm/sampleRegistry";
import type { HfsmDocument, HfsmStateKind, HfsmStateNode, HfsmTransition } from "@/game/hfsm/types";
import { validateHfsm } from "@/game/hfsm/validate";
import HfsmCanvas from "./hfsm/HfsmCanvas.vue";
import HfsmDiagnostics from "./hfsm/HfsmDiagnostics.vue";
import HfsmInspector from "./hfsm/HfsmInspector.vue";
import HfsmSimulator from "./hfsm/HfsmSimulator.vue";
import {
  bundledSampleHfsm,
  checkHfsmServerWritable,
  createBlankHfsmDocument,
  downloadHfsmJson,
  listHfsmModels,
  loadHfsmModel,
  readHfsmFile,
  saveHfsmModel,
  type HfsmModelSummary,
} from "./hfsm/hfsmStorage";

const emit = defineEmits<{
  (e: "back"): void;
}>();

const doc = ref<HfsmDocument>(bundledSampleHfsm());
const activeModelId = ref<string>(doc.value.id);
const modelList = ref<HfsmModelSummary[]>([]);
const serverWritable = ref(false);
const dirty = ref(false);
const saving = ref(false);
const activeTab = ref<"inspector" | "diagnostics" | "simulate">("inspector");

const selectedStateId = ref<string | null>(null);
const selectedTransitionId = ref<string | null>(null);
const connectMode = ref(false);
const connectSourceId = ref<string | null>(null);

const statusBanner = ref<{ tone: "ok" | "error" | "info"; text: string } | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const canvasRef = ref<InstanceType<typeof HfsmCanvas> | null>(null);

const simState = ref<{
  activePath: readonly string[];
  activeLeafId: string | null;
  lastTransitionId: string | null;
}>({
  activePath: [],
  activeLeafId: null,
  lastTransitionId: null,
});

const registry = computed(() => getBehaviorRegistry(doc.value.registryId) ?? sampleWrestlerRegistry);
const validation = computed(() => validateHfsm(doc.value, registry.value));

function setStatus(tone: "ok" | "error" | "info", text: string) {
  statusBanner.value = { tone, text };
}

function mutate(next: HfsmDocument) {
  doc.value = next;
  dirty.value = true;
}

function selectState(stateId: string) {
  selectedStateId.value = stateId;
  selectedTransitionId.value = null;
}

function selectTransition(transitionId: string) {
  selectedTransitionId.value = transitionId;
  selectedStateId.value = null;
}

function clearSelection() {
  selectedStateId.value = null;
  selectedTransitionId.value = null;
}

function focusStateFromDiag(stateId: string) {
  selectState(stateId);
  activeTab.value = "inspector";
}

function focusTransitionFromDiag(transitionId: string) {
  selectTransition(transitionId);
  activeTab.value = "inspector";
}

function addState(kind: HfsmStateKind, parentId: string | null = null) {
  const offset = (doc.value.states.length % 6) * 28;
  const parent = parentId ? doc.value.states.find((s) => s.id === parentId) : null;
  const x = parent ? parent.layout.x + 24 + (offset % 120) : 120 + offset;
  const y = parent ? parent.layout.y + 48 + (offset % 80) : 440 + (offset % 90);
  const label = kind === "group" ? "New Group" : "New State";
  const created = createState(doc.value, { label, kind, parentId, layout: { x, y } });
  mutate(created.doc);
  selectState(created.state.id);
  activeTab.value = "inspector";
}

function onAddChildState(parentId: string) {
  addState("leaf", parentId);
}

function toggleConnectMode() {
  connectMode.value = !connectMode.value;
  connectSourceId.value = null;
}

function cancelConnect() {
  connectMode.value = false;
  connectSourceId.value = null;
}

function onStartTransitionFrom(stateId: string) {
  connectMode.value = true;
  connectSourceId.value = stateId;
}

function onConnectClick(stateId: string) {
  if (!connectSourceId.value) {
    connectSourceId.value = stateId;
    return;
  }
  const defaultEvent = Object.keys(registry.value.events)[0] ?? "EVENT";
  const res = createTransition(doc.value, {
    sourceId: connectSourceId.value,
    targetId: stateId,
    event: defaultEvent,
  });
  mutate(res.doc);
  connectMode.value = false;
  connectSourceId.value = null;
  selectTransition(res.transition.id);
  activeTab.value = "inspector";
}

function onUpdateMachine(patch: Partial<Pick<HfsmDocument, "id" | "name" | "description">>) {
  mutate({ ...doc.value, ...patch });
  if (patch.id) activeModelId.value = patch.id;
}

function onRenameState(payload: { stateId: string; label: string }) {
  mutate(renameState(doc.value, payload.stateId, payload.label));
}

function onUpdateState(payload: { stateId: string; patch: Partial<Omit<HfsmStateNode, "id" | "parentId">> }) {
  mutate(updateState(doc.value, payload.stateId, payload.patch));
}

function onReparentState(payload: { stateId: string; parentId: string | null }) {
  mutate(reparentState(doc.value, payload.stateId, payload.parentId));
}

function onSetInitial(payload: { parentId: string | null; childId: string }) {
  mutate(setInitialState(doc.value, payload.parentId, payload.childId));
}

function onMoveState(payload: { stateId: string; x: number; y: number; includeDescendants: boolean }) {
  mutate(
    moveStateLayout(doc.value, payload.stateId, payload.x, payload.y, {
      includeDescendants: payload.includeDescendants,
    }),
  );
}

function onResizeState(payload: { stateId: string; width: number; height: number }) {
  const existing = doc.value.states.find((s) => s.id === payload.stateId);
  if (!existing) return;
  mutate(
    updateState(doc.value, payload.stateId, {
      layout: { ...existing.layout, width: payload.width, height: payload.height },
    }),
  );
}

function onDeleteState(stateId: string) {
  mutate(deleteState(doc.value, stateId));
  clearSelection();
}

function onUpdateTransition(payload: { transitionId: string; patch: Partial<Omit<HfsmTransition, "id">> }) {
  mutate(updateTransition(doc.value, payload.transitionId, payload.patch));
}

function onDeleteTransition(transitionId: string) {
  mutate(deleteTransition(doc.value, transitionId));
  clearSelection();
}

function onSimState(payload: { activePath: readonly string[]; activeLeafId: string | null; lastTransitionId: string | null }) {
  simState.value = payload;
}

async function refreshList() {
  modelList.value = await listHfsmModels();
  if (!modelList.value.some((m) => m.id === activeModelId.value)) {
    modelList.value = [
      ...modelList.value,
      {
        id: doc.value.id,
        name: doc.value.name,
        path: `data/hfsm/${doc.value.id}.hfsm.json`,
        stateCount: doc.value.states.length,
        transitionCount: doc.value.transitions.length,
      },
    ];
  }
}

async function onSelectModel(id: string) {
  try {
    const loaded = await loadHfsmModel(id);
    doc.value = loaded;
    activeModelId.value = loaded.id;
    dirty.value = false;
    clearSelection();
    setStatus("info", `Loaded "${loaded.name}" (${loaded.id}).`);
    canvasRef.value?.fitView();
  } catch (error) {
    setStatus("error", error instanceof Error ? error.message : String(error));
  }
}

async function reopenCurrent() {
  await onSelectModel(activeModelId.value);
}

function createNewModel() {
  const existing = new Set(modelList.value.map((m) => m.id));
  let idx = 1;
  let id = "custom_machine";
  while (existing.has(id)) {
    idx++;
    id = `custom_machine_${idx}`;
  }
  const blank = createBlankHfsmDocument(id, `Custom Machine ${idx}`);
  doc.value = blank;
  activeModelId.value = blank.id;
  dirty.value = true;
  clearSelection();
  void refreshList();
  setStatus("info", `Created new unsaved model "${blank.id}".`);
  canvasRef.value?.fitView();
}

async function saveCurrent() {
  saving.value = true;
  try {
    const canonical = canonicalizeHfsmDocument(doc.value);
    const result = await saveHfsmModel(canonical);
    doc.value = canonical;
    activeModelId.value = canonical.id;
    dirty.value = false;
    await refreshList();
    setStatus(
      validation.value.valid ? "ok" : "info",
      `Saved to ${result.path}${validation.value.valid ? "" : " (note: semantic warnings/errors remain)"}.`,
    );
  } catch (error) {
    setStatus("error", error instanceof Error ? error.message : String(error));
  } finally {
    saving.value = false;
  }
}

function exportJson() {
  downloadHfsmJson(doc.value);
  setStatus("info", `Exported ${doc.value.id}.hfsm.json.`);
}

function triggerImport() {
  fileInput.value?.click();
}

async function onFileImport(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  try {
    const imported = await readHfsmFile(file);
    doc.value = imported;
    activeModelId.value = imported.id;
    dirty.value = true;
    clearSelection();
    await refreshList();
    setStatus("ok", `Imported "${imported.name}" from ${file.name}.`);
    canvasRef.value?.fitView();
  } catch (error) {
    setStatus("error", error instanceof Error ? error.message : String(error));
  }
}

onMounted(async () => {
  serverWritable.value = await checkHfsmServerWritable();
  await refreshList();
  if (serverWritable.value && modelList.value.some((m) => m.id === "wrestler-core")) {
    await onSelectModel("wrestler-core");
  }
});
</script>

<style scoped>
.hfsm-editor {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  background: #0b1019;
  color: #e2e8f0;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
.editor-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
  padding: 8px 12px;
  background: #111827;
  border-bottom: 1px solid #1f2937;
}
.toolbar-group {
  display: flex;
  align-items: center;
  gap: 6px;
}
.toolbar-right { margin-left: auto; }
.editor-title {
  margin: 0 4px;
  font-size: 15px;
  font-weight: 700;
  color: #f8fafc;
}
.dirty-badge {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 4px;
  background: #713f12;
  color: #fef08a;
}
.model-select {
  background: #0f172a;
  color: #f1f5f9;
  border: 1px solid #334155;
  border-radius: 5px;
  padding: 5px 8px;
  font-size: 12.5px;
}
.editor-toolbar button {
  background: #1e293b;
  color: #e2e8f0;
  border: 1px solid #475569;
  border-radius: 5px;
  padding: 5px 10px;
  font-size: 12.5px;
  cursor: pointer;
}
.editor-toolbar button:hover:not(:disabled) { border-color: #f59e0b; }
.editor-toolbar button:disabled { opacity: 0.45; cursor: default; }
.editor-toolbar button.btn-primary {
  background: #1d4ed8;
  border-color: #3b82f6;
  color: #eff6ff;
}
.editor-toolbar button.is-active {
  background: #0e7490;
  border-color: #38bdf8;
  color: #f0f9ff;
}
.status-banner {
  padding: 5px 14px;
  font-size: 12.5px;
  border-bottom: 1px solid #1f2937;
}
.status-banner.tone-ok { background: #0c2920; color: #a7f3d0; }
.status-banner.tone-info { background: #172554; color: #bfdbfe; }
.status-banner.tone-error { background: #3b1219; color: #fecaca; }

.editor-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 1fr 370px;
}
.editor-stage { min-width: 0; min-height: 0; }
.editor-sidebar {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: #111827;
  border-left: 1px solid #1f2937;
}
.sidebar-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  border-bottom: 1px solid #1f2937;
}
.sidebar-tabs button {
  background: #0f172a;
  color: #94a3b8;
  border: none;
  border-bottom: 2px solid transparent;
  padding: 9px 6px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.sidebar-tabs button.is-active {
  background: #111827;
  color: #f8fafc;
  border-bottom-color: #f59e0b;
}
.sidebar-tabs button.has-errors { color: #fca5a5; }
.sidebar-content {
  flex: 1;
  overflow: auto;
  padding: 12px;
}
</style>
