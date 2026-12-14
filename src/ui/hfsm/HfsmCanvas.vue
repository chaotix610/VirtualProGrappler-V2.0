<!-- Interactive SVG HFSM graph canvas: displays nested compound states, initial markers, transitions, drag-to-move, pan/zoom, and click-to-connect transitions. File: src/ui/hfsm/HfsmCanvas.vue -->
<template>
  <div
    ref="stageEl"
    class="hfsm-canvas"
    :class="{ 'is-connecting': connectMode, 'is-panning': panState !== null }"
    data-testid="hfsm-canvas"
    @pointerdown="onStagePointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @wheel.prevent="onWheel"
  >
    <svg class="hfsm-svg" :viewBox="viewBox" role="img" aria-label="HFSM State Graph">
      <defs>
        <pattern id="hfsm-grid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(148,163,184,0.1)" stroke-width="1" />
        </pattern>
        <marker id="hfsm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 1.5 L 9.5 5 L 0 8.5 z" fill="#94a3b8" />
        </marker>
        <marker id="hfsm-arrow-selected" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto-start-reverse">
          <path d="M 0 1.5 L 9.5 5 L 0 8.5 z" fill="#f59e0b" />
        </marker>
        <marker id="hfsm-arrow-error" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto-start-reverse">
          <path d="M 0 1.5 L 9.5 5 L 0 8.5 z" fill="#ef4444" />
        </marker>
        <marker id="hfsm-arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto-start-reverse">
          <path d="M 0 1.5 L 9.5 5 L 0 8.5 z" fill="#34d399" />
        </marker>
      </defs>

      <rect :x="pan.x - 4000" :y="pan.y - 4000" width="9000" height="9000" fill="url(#hfsm-grid)" />

      <!-- 1. Compound group containers (outermost first) -->
      <g v-for="node in orderedGroups" :key="node.id"
        class="hfsm-node hfsm-group"
        :class="{
          'is-selected': selectedStateId === node.id,
          'is-connect-source': connectSourceId === node.id,
          'is-active': activePathSet.has(node.id),
          'has-error': errorStateIds.has(node.id),
          'has-warning': !errorStateIds.has(node.id) && warningStateIds.has(node.id),
        }"
        :data-testid="`hfsm-state-${node.id}`"
        @pointerdown.stop="onNodePointerDown($event, node)"
      >
        <rect
          class="group-box"
          :x="node.layout.x"
          :y="node.layout.y"
          :width="nodeWidth(node)"
          :height="nodeHeight(node)"
          rx="10"
        />
        <rect
          class="group-header"
          :data-testid="`hfsm-group-header-${node.id}`"
          :x="node.layout.x"
          :y="node.layout.y"
          :width="nodeWidth(node)"
          height="30"
          rx="10"
        />
        <text class="group-title" :x="node.layout.x + 12" :y="node.layout.y + 20">
          {{ node.label || "(unnamed)" }}
        </text>
        <text class="group-badge" :x="node.layout.x + nodeWidth(node) - 10" :y="node.layout.y + 19" text-anchor="end">
          GROUP · {{ node.id }}
        </text>
        <!-- Root initial indicator -->
        <g v-if="doc.initialStateId === node.id" class="initial-marker">
          <circle :cx="node.layout.x - 18" :cy="node.layout.y + 16" r="6" />
          <line :x1="node.layout.x - 12" :y1="node.layout.y + 16" :x2="node.layout.x - 1" :y2="node.layout.y + 16" />
        </g>
        <!-- Resize handle (bottom-right) -->
        <rect
          class="resize-handle"
          :x="node.layout.x + nodeWidth(node) - 12"
          :y="node.layout.y + nodeHeight(node) - 12"
          width="10"
          height="10"
          rx="2"
          @pointerdown.stop="onResizePointerDown($event, node)"
        />
      </g>

      <!-- 2. Leaf state cards -->
      <g v-for="node in leafNodes" :key="node.id"
        class="hfsm-node hfsm-leaf"
        :class="{
          'is-selected': selectedStateId === node.id,
          'is-connect-source': connectSourceId === node.id,
          'is-active': activePathSet.has(node.id),
          'is-active-leaf': activeLeafId === node.id,
          'has-error': errorStateIds.has(node.id),
          'has-warning': !errorStateIds.has(node.id) && warningStateIds.has(node.id),
        }"
        :data-testid="`hfsm-state-${node.id}`"
        @pointerdown.stop="onNodePointerDown($event, node)"
      >
        <rect
          class="leaf-box"
          :x="node.layout.x"
          :y="node.layout.y"
          :width="nodeWidth(node)"
          :height="nodeHeight(node)"
          rx="8"
        />
        <!-- Initial state dot (root or parent's initial child) -->
        <g v-if="isInitialNode(node)" class="initial-marker">
          <circle :cx="node.layout.x - 14" :cy="node.layout.y + nodeHeight(node) / 2" r="5" />
          <line
            :x1="node.layout.x - 9"
            :y1="node.layout.y + nodeHeight(node) / 2"
            :x2="node.layout.x - 1"
            :y2="node.layout.y + nodeHeight(node) / 2"
          />
        </g>
        <text class="leaf-title" :x="node.layout.x + 12" :y="node.layout.y + 22">
          {{ node.label || "(unnamed)" }}
        </text>
        <text class="leaf-meta" :x="node.layout.x + 12" :y="node.layout.y + 39">
          {{ node.id }}
          <tspan v-if="node.numericId !== undefined"> · #{{ node.numericId }}</tspan>
          <tspan v-if="node.paired"> · ⇄</tspan>
        </text>
        <!-- Hook presence dots (enter / exit / update) -->
        <g v-if="node.onEnter?.length || node.onExit?.length || node.onUpdate?.length">
          <circle
            v-if="node.onEnter?.length"
            class="hook-dot hook-enter"
            :cx="node.layout.x + nodeWidth(node) - 28"
            :cy="node.layout.y + 12"
            r="3.2"
          >
            <title>onEnter: {{ node.onEnter.join(", ") }}</title>
          </circle>
          <circle
            v-if="node.onUpdate?.length"
            class="hook-dot hook-update"
            :cx="node.layout.x + nodeWidth(node) - 19"
            :cy="node.layout.y + 12"
            r="3.2"
          >
            <title>onUpdate: {{ node.onUpdate.join(", ") }}</title>
          </circle>
          <circle
            v-if="node.onExit?.length"
            class="hook-dot hook-exit"
            :cx="node.layout.x + nodeWidth(node) - 10"
            :cy="node.layout.y + 12"
            r="3.2"
          >
            <title>onExit: {{ node.onExit.join(", ") }}</title>
          </circle>
        </g>
      </g>

      <!-- 3. Transition edges -->
      <g v-for="edge in renderedEdges" :key="edge.transition.id"
        class="hfsm-edge"
        :class="{
          'is-selected': selectedTransitionId === edge.transition.id,
          'is-last-fired': lastTransitionId === edge.transition.id,
          'has-error': errorTransitionIds.has(edge.transition.id),
        }"
        :data-testid="`hfsm-transition-${edge.transition.id}`"
        @pointerdown.stop="emit('select-transition', edge.transition.id)"
      >
        <path class="edge-hit" :d="edge.path" />
        <path
          class="edge-line"
          :d="edge.path"
          :marker-end="edgeMarker(edge.transition.id)"
        />
        <g :transform="`translate(${edge.labelX}, ${edge.labelY})`">
          <rect
            class="edge-pill"
            :x="-edge.pillWidth / 2"
            y="-10"
            :width="edge.pillWidth"
            height="20"
            rx="5"
          />
          <text class="edge-label" x="0" y="3.5" text-anchor="middle">
            {{ edge.labelText }}
          </text>
        </g>
      </g>
    </svg>

    <!-- Floating canvas HUD controls -->
    <div class="canvas-controls">
      <button type="button" title="Zoom out" @click="zoomBy(1.15)">−</button>
      <span class="zoom-readout">{{ Math.round((1 / zoom) * 100) }}%</span>
      <button type="button" title="Zoom in" @click="zoomBy(1 / 1.15)">+</button>
      <button type="button" title="Fit graph to view" @click="fitView">Fit</button>
    </div>

    <div v-if="connectMode" class="connect-banner">
      <span v-if="!connectSourceId">Connect mode: click a <strong>source</strong> state</span>
      <span v-else>Connect from <code>{{ connectSourceId }}</code>: click a <strong>target</strong> state</span>
      <button type="button" @click="emit('cancel-connect')">Cancel</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { DEFAULT_GROUP_HEIGHT, DEFAULT_GROUP_WIDTH, DEFAULT_LEAF_HEIGHT, DEFAULT_LEAF_WIDTH } from "@/game/hfsm/model";
import type { HfsmDiagnostic, HfsmDocument, HfsmStateNode, HfsmTransition } from "@/game/hfsm/types";

const props = defineProps<{
  doc: HfsmDocument;
  selectedStateId: string | null;
  selectedTransitionId: string | null;
  connectMode: boolean;
  connectSourceId: string | null;
  diagnostics: readonly HfsmDiagnostic[];
  activePath: readonly string[];
  activeLeafId: string | null;
  lastTransitionId: string | null;
}>();

const emit = defineEmits<{
  (e: "select-state", stateId: string): void;
  (e: "select-transition", transitionId: string): void;
  (e: "clear-selection"): void;
  (e: "move-state", payload: { stateId: string; x: number; y: number; includeDescendants: boolean }): void;
  (e: "resize-state", payload: { stateId: string; width: number; height: number }): void;
  (e: "connect-click", stateId: string): void;
  (e: "cancel-connect"): void;
}>();

const stageEl = ref<HTMLElement | null>(null);
const pan = ref({ x: -20, y: -20 });
const zoom = ref(1);
const viewport = ref({ width: 960, height: 600 });

interface DragState {
  mode: "move" | "resize";
  stateId: string;
  startClientX: number;
  startClientY: number;
  originX: number;
  originY: number;
  originW: number;
  originH: number;
  isGroup: boolean;
  moved: boolean;
}

const dragState = ref<DragState | null>(null);
const panState = ref<{ startX: number; startY: number; originPanX: number; originPanY: number } | null>(null);

const viewBox = computed(() => {
  const w = viewport.value.width * zoom.value;
  const h = viewport.value.height * zoom.value;
  return `${pan.value.x} ${pan.value.y} ${w} ${h}`;
});

const statesById = computed(() => new Map(props.doc.states.map((s) => [s.id, s])));

const activePathSet = computed(() => new Set(props.activePath));

const errorStateIds = computed(() => {
  const set = new Set<string>();
  for (const d of props.diagnostics) {
    if (d.severity === "error" && d.stateId) set.add(d.stateId);
  }
  return set;
});

const warningStateIds = computed(() => {
  const set = new Set<string>();
  for (const d of props.diagnostics) {
    if (d.severity === "warning" && d.stateId) set.add(d.stateId);
  }
  return set;
});

const errorTransitionIds = computed(() => {
  const set = new Set<string>();
  for (const d of props.diagnostics) {
    if (d.severity === "error" && d.transitionId) set.add(d.transitionId);
  }
  return set;
});

function nodeWidth(node: HfsmStateNode): number {
  return node.layout.width ?? (node.kind === "group" ? DEFAULT_GROUP_WIDTH : DEFAULT_LEAF_WIDTH);
}

function nodeHeight(node: HfsmStateNode): number {
  return node.layout.height ?? (node.kind === "group" ? DEFAULT_GROUP_HEIGHT : DEFAULT_LEAF_HEIGHT);
}

function depthOf(node: HfsmStateNode): number {
  let depth = 0;
  let current = node.parentId ? statesById.value.get(node.parentId) : undefined;
  const seen = new Set<string>([node.id]);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    depth++;
    current = current.parentId ? statesById.value.get(current.parentId) : undefined;
  }
  return depth;
}

const orderedGroups = computed(() =>
  props.doc.states
    .filter((s) => s.kind === "group")
    .sort((a, b) => depthOf(a) - depthOf(b)),
);

const leafNodes = computed(() => props.doc.states.filter((s) => s.kind === "leaf"));

function isInitialNode(node: HfsmStateNode): boolean {
  if (props.doc.initialStateId === node.id) return true;
  if (!node.parentId) return false;
  const parent = statesById.value.get(node.parentId);
  return parent?.initialStateId === node.id;
}

interface RenderedEdge {
  transition: HfsmTransition;
  path: string;
  labelX: number;
  labelY: number;
  labelText: string;
  pillWidth: number;
}

function boxAnchor(node: HfsmStateNode, targetX: number, targetY: number): { x: number; y: number } {
  const w = nodeWidth(node);
  const h = nodeHeight(node);
  const cx = node.layout.x + w / 2;
  const cy = node.layout.y + h / 2;
  const dx = targetX - cx;
  const dy = targetY - cy;
  if (Math.abs(dx) < 1e-3 && Math.abs(dy) < 1e-3) return { x: cx, y: node.layout.y };
  const scaleX = Math.abs(dx) > 1e-3 ? (w / 2) / Math.abs(dx) : Infinity;
  const scaleY = Math.abs(dy) > 1e-3 ? (h / 2) / Math.abs(dy) : Infinity;
  const t = Math.min(scaleX, scaleY);
  return { x: cx + dx * t, y: cy + dy * t };
}

const renderedEdges = computed<RenderedEdge[]>(() => {
  // Count parallel edges between the same unordered pair so curves separate cleanly.
  const pairGroups = new Map<string, HfsmTransition[]>();
  for (const tr of props.doc.transitions) {
    const key = tr.sourceId < tr.targetId ? `${tr.sourceId}|${tr.targetId}` : `${tr.targetId}|${tr.sourceId}`;
    const list = pairGroups.get(key) ?? [];
    list.push(tr);
    pairGroups.set(key, list);
  }

  const out: RenderedEdge[] = [];
  for (const tr of props.doc.transitions) {
    const src = statesById.value.get(tr.sourceId);
    const dst = statesById.value.get(tr.targetId);
    if (!src || !dst) continue;

    const baseText = tr.label || tr.event;
    const labelText = tr.guard ? `${baseText} [${tr.guard}]` : baseText;
    const pillWidth = Math.max(54, Math.min(220, labelText.length * 6.5 + 16));

    if (src.id === dst.id) {
      // Self-loop arc above the top edge
      const x1 = src.layout.x + nodeWidth(src) * 0.35;
      const x2 = src.layout.x + nodeWidth(src) * 0.65;
      const y = src.layout.y;
      const path = `M ${x1} ${y} C ${x1 - 20} ${y - 52}, ${x2 + 20} ${y - 52}, ${x2} ${y}`;
      out.push({ transition: tr, path, labelX: (x1 + x2) / 2, labelY: y - 42, labelText, pillWidth });
      continue;
    }

    const srcCx = src.layout.x + nodeWidth(src) / 2;
    const srcCy = src.layout.y + nodeHeight(src) / 2;
    const dstCx = dst.layout.x + nodeWidth(dst) / 2;
    const dstCy = dst.layout.y + nodeHeight(dst) / 2;

    const key = tr.sourceId < tr.targetId ? `${tr.sourceId}|${tr.targetId}` : `${tr.targetId}|${tr.sourceId}`;
    const siblings = pairGroups.get(key) ?? [tr];
    const index = siblings.indexOf(tr);
    const offsetSign = siblings.length === 1 ? 0 : (index - (siblings.length - 1) / 2) * 34;

    const dx = dstCx - srcCx;
    const dy = dstCy - srcCy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const midX = (srcCx + dstCx) / 2 + nx * offsetSign;
    const midY = (srcCy + dstCy) / 2 + ny * offsetSign;

    const start = boxAnchor(src, midX, midY);
    const end = boxAnchor(dst, midX, midY);

    const ctrlX = (start.x + end.x) / 2 + nx * (offsetSign === 0 ? 14 : offsetSign * 1.15);
    const ctrlY = (start.y + end.y) / 2 + ny * (offsetSign === 0 ? 14 : offsetSign * 1.15);

    const path = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
    // Midpoint of quadratic bezier at t=0.5
    const labelX = 0.25 * start.x + 0.5 * ctrlX + 0.25 * end.x;
    const labelY = 0.25 * start.y + 0.5 * ctrlY + 0.25 * end.y;
    out.push({ transition: tr, path, labelX, labelY, labelText, pillWidth });
  }
  return out;
});

function edgeMarker(transitionId: string): string {
  if (errorTransitionIds.value.has(transitionId)) return "url(#hfsm-arrow-error)";
  if (props.selectedTransitionId === transitionId) return "url(#hfsm-arrow-selected)";
  if (props.lastTransitionId === transitionId) return "url(#hfsm-arrow-active)";
  return "url(#hfsm-arrow)";
}

function updateViewport() {
  if (!stageEl.value) return;
  const rect = stageEl.value.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    viewport.value = { width: rect.width, height: rect.height };
  }
}

function fitView() {
  updateViewport();
  if (props.doc.states.length === 0) {
    pan.value = { x: 0, y: 0 };
    zoom.value = 1;
    return;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of props.doc.states) {
    minX = Math.min(minX, s.layout.x - 24);
    minY = Math.min(minY, s.layout.y - 24);
    maxX = Math.max(maxX, s.layout.x + nodeWidth(s) + 24);
    maxY = Math.max(maxY, s.layout.y + nodeHeight(s) + 24);
  }
  const graphW = Math.max(200, maxX - minX);
  const graphH = Math.max(160, maxY - minY);
  const scaleX = graphW / Math.max(200, viewport.value.width - 40);
  const scaleY = graphH / Math.max(160, viewport.value.height - 40);
  const nextZoom = Math.max(0.4, Math.min(2.5, Math.max(scaleX, scaleY, 0.85)));
  zoom.value = nextZoom;
  pan.value = {
    x: minX - (viewport.value.width * nextZoom - graphW) / 2,
    y: minY - (viewport.value.height * nextZoom - graphH) / 2,
  };
}

function zoomBy(factor: number) {
  const nextZoom = Math.max(0.35, Math.min(3, zoom.value * factor));
  const cx = pan.value.x + (viewport.value.width * zoom.value) / 2;
  const cy = pan.value.y + (viewport.value.height * zoom.value) / 2;
  zoom.value = nextZoom;
  pan.value = {
    x: cx - (viewport.value.width * nextZoom) / 2,
    y: cy - (viewport.value.height * nextZoom) / 2,
  };
}

function onWheel(event: WheelEvent) {
  zoomBy(event.deltaY > 0 ? 1.09 : 1 / 1.09);
}

function onStagePointerDown(event: PointerEvent) {
  if (event.button !== 0) return;
  emit("clear-selection");
  panState.value = {
    startX: event.clientX,
    startY: event.clientY,
    originPanX: pan.value.x,
    originPanY: pan.value.y,
  };
  (event.currentTarget as HTMLElement)?.setPointerCapture?.(event.pointerId);
}

function onNodePointerDown(event: PointerEvent, node: HfsmStateNode) {
  if (event.button !== 0) return;
  if (props.connectMode) {
    emit("connect-click", node.id);
    return;
  }
  emit("select-state", node.id);
  dragState.value = {
    mode: "move",
    stateId: node.id,
    startClientX: event.clientX,
    startClientY: event.clientY,
    originX: node.layout.x,
    originY: node.layout.y,
    originW: nodeWidth(node),
    originH: nodeHeight(node),
    isGroup: node.kind === "group",
    moved: false,
  };
  stageEl.value?.setPointerCapture?.(event.pointerId);
}

function onResizePointerDown(event: PointerEvent, node: HfsmStateNode) {
  if (event.button !== 0) return;
  emit("select-state", node.id);
  dragState.value = {
    mode: "resize",
    stateId: node.id,
    startClientX: event.clientX,
    startClientY: event.clientY,
    originX: node.layout.x,
    originY: node.layout.y,
    originW: nodeWidth(node),
    originH: nodeHeight(node),
    isGroup: true,
    moved: false,
  };
  stageEl.value?.setPointerCapture?.(event.pointerId);
}

function onPointerMove(event: PointerEvent) {
  if (dragState.value) {
    const dx = (event.clientX - dragState.value.startClientX) * zoom.value;
    const dy = (event.clientY - dragState.value.startClientY) * zoom.value;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragState.value.moved = true;
    if (!dragState.value.moved) return;

    if (dragState.value.mode === "move") {
      emit("move-state", {
        stateId: dragState.value.stateId,
        x: Math.round(dragState.value.originX + dx),
        y: Math.round(dragState.value.originY + dy),
        includeDescendants: dragState.value.isGroup,
      });
    } else {
      emit("resize-state", {
        stateId: dragState.value.stateId,
        width: Math.max(160, Math.round(dragState.value.originW + dx)),
        height: Math.max(96, Math.round(dragState.value.originH + dy)),
      });
    }
    return;
  }

  if (panState.value) {
    const dx = (event.clientX - panState.value.startX) * zoom.value;
    const dy = (event.clientY - panState.value.startY) * zoom.value;
    pan.value = {
      x: panState.value.originPanX - dx,
      y: panState.value.originPanY - dy,
    };
  }
}

function onPointerUp(event: PointerEvent) {
  dragState.value = null;
  panState.value = null;
  stageEl.value?.releasePointerCapture?.(event.pointerId);
}

onMounted(() => {
  fitView();
  window.addEventListener("resize", updateViewport);
});

defineExpose({ fitView });
</script>

<style scoped>
.hfsm-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  background: #0d121b;
  overflow: hidden;
  cursor: grab;
  user-select: none;
}
.hfsm-canvas.is-panning { cursor: grabbing; }
.hfsm-canvas.is-connecting { cursor: crosshair; }
.hfsm-svg { width: 100%; height: 100%; display: block; }

.hfsm-node { cursor: move; }
.hfsm-canvas.is-connecting .hfsm-node { cursor: crosshair; }

.group-box {
  fill: rgba(30, 41, 59, 0.52);
  stroke: #475569;
  stroke-width: 1.75;
  stroke-dasharray: 6 4;
}
.group-header {
  fill: rgba(51, 65, 85, 0.65);
}
.group-title {
  fill: #e2e8f0;
  font-size: 13px;
  font-weight: 700;
}
.group-badge {
  fill: #94a3b8;
  font-size: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.resize-handle {
  fill: #64748b;
  cursor: nwse-resize;
  opacity: 0.7;
}
.resize-handle:hover { fill: #f59e0b; opacity: 1; }

.leaf-box {
  fill: #182234;
  stroke: #64748b;
  stroke-width: 1.6;
}
.leaf-title {
  fill: #f8fafc;
  font-size: 13px;
  font-weight: 600;
}
.leaf-meta {
  fill: #94a3b8;
  font-size: 10.5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.initial-marker circle { fill: #38bdf8; }
.initial-marker line { stroke: #38bdf8; stroke-width: 2; }

.hook-enter { fill: #34d399; }
.hook-update { fill: #38bdf8; }
.hook-exit { fill: #fb7185; }

.hfsm-node.is-selected .group-box,
.hfsm-node.is-selected .leaf-box {
  stroke: #f59e0b;
  stroke-width: 2.6;
}
.hfsm-node.is-connect-source .group-box,
.hfsm-node.is-connect-source .leaf-box {
  stroke: #38bdf8;
  stroke-width: 2.8;
}
.hfsm-node.is-active .group-box {
  stroke: #10b981;
  fill: rgba(16, 185, 129, 0.12);
}
.hfsm-node.is-active-leaf .leaf-box {
  stroke: #34d399;
  stroke-width: 2.8;
  fill: #12332c;
}
.hfsm-node.has-error .group-box,
.hfsm-node.has-error .leaf-box {
  stroke: #ef4444;
  stroke-width: 2.5;
}
.hfsm-node.has-warning .group-box,
.hfsm-node.has-warning .leaf-box {
  stroke: #eab308;
}

.hfsm-edge { cursor: pointer; }
.edge-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 14;
}
.edge-line {
  fill: none;
  stroke: #94a3b8;
  stroke-width: 1.75;
}
.edge-pill {
  fill: #0f172a;
  stroke: #334155;
  stroke-width: 1;
}
.edge-label {
  fill: #cbd5e1;
  font-size: 10.5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  pointer-events: none;
}

.hfsm-edge:hover .edge-line { stroke: #e2e8f0; stroke-width: 2.2; }
.hfsm-edge.is-selected .edge-line { stroke: #f59e0b; stroke-width: 2.6; }
.hfsm-edge.is-selected .edge-pill { stroke: #f59e0b; fill: #2a1d0b; }
.hfsm-edge.is-last-fired .edge-line { stroke: #34d399; stroke-width: 2.6; }
.hfsm-edge.is-last-fired .edge-pill { stroke: #34d399; }
.hfsm-edge.has-error .edge-line { stroke: #ef4444; stroke-width: 2.4; }
.hfsm-edge.has-error .edge-pill { stroke: #ef4444; }

.canvas-controls {
  position: absolute;
  right: 12px;
  bottom: 12px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  background: rgba(15, 23, 42, 0.9);
  border: 1px solid #334155;
  border-radius: 6px;
}
.canvas-controls button {
  background: #1e293b;
  color: #e2e8f0;
  border: 1px solid #475569;
  border-radius: 4px;
  padding: 2px 8px;
  font-size: 12px;
  cursor: pointer;
}
.canvas-controls button:hover { border-color: #f59e0b; }
.zoom-readout {
  min-width: 40px;
  text-align: center;
  color: #94a3b8;
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.connect-banner {
  position: absolute;
  left: 50%;
  top: 12px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  border-radius: 6px;
  background: rgba(14, 116, 144, 0.92);
  border: 1px solid #38bdf8;
  color: #f0f9ff;
  font-size: 12.5px;
}
.connect-banner button {
  background: #0f172a;
  color: #e2e8f0;
  border: 1px solid #38bdf8;
  border-radius: 4px;
  padding: 2px 8px;
  cursor: pointer;
}
</style>
