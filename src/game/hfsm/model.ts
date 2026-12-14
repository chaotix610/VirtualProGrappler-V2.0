/**
 * Structured HFSM parsing, canonical serialization, hierarchy queries, and
 * immutable edit operations.
 * File: src/game/hfsm/model.ts
 */
import type {
  HfsmDocument,
  HfsmLayout,
  HfsmStateKind,
  HfsmStateNode,
  HfsmTransition,
} from "./types";

export const DEFAULT_LEAF_WIDTH = 160;
export const DEFAULT_LEAF_HEIGHT = 48;
export const DEFAULT_GROUP_WIDTH = 360;
export const DEFAULT_GROUP_HEIGHT = 220;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out = value.filter((item): item is string => typeof item === "string" && item.length > 0);
  return out.length > 0 ? out : undefined;
}

function normalizeLayout(raw: unknown, kind: HfsmStateKind): HfsmLayout {
  if (!isRecord(raw) || typeof raw.x !== "number" || typeof raw.y !== "number" || !Number.isFinite(raw.x) || !Number.isFinite(raw.y)) {
    throw new Error("State node layout must have finite numeric x and y coordinates.");
  }
  const layout: { x: number; y: number; width?: number; height?: number } = {
    x: Math.round(raw.x),
    y: Math.round(raw.y),
  };
  if (typeof raw.width === "number" && Number.isFinite(raw.width) && raw.width >= 60) {
    layout.width = Math.round(raw.width);
  } else if (kind === "group") {
    layout.width = DEFAULT_GROUP_WIDTH;
  }
  if (typeof raw.height === "number" && Number.isFinite(raw.height) && raw.height >= 32) {
    layout.height = Math.round(raw.height);
  } else if (kind === "group") {
    layout.height = DEFAULT_GROUP_HEIGHT;
  }
  return layout;
}

function normalizeState(raw: unknown): HfsmStateNode {
  if (!isRecord(raw)) throw new Error("Each HFSM state entry must be an object.");
  const kind = raw.kind === "group" ? "group" : raw.kind === "leaf" ? "leaf" : null;
  if (!kind) throw new Error(`Invalid state kind for "${String(raw.id ?? "")}": expected "leaf" or "group".`);
  if (typeof raw.id !== "string") throw new Error("HFSM state is missing string id.");
  if (typeof raw.label !== "string") throw new Error(`HFSM state "${raw.id}" is missing string label.`);
  if (raw.parentId !== null && typeof raw.parentId !== "string") {
    throw new Error(`HFSM state "${raw.id}" has invalid parentId.`);
  }

  const state: {
    id: string;
    label: string;
    kind: HfsmStateKind;
    parentId: string | null;
    initialStateId?: string | null;
    onEnter?: string[];
    onExit?: string[];
    onUpdate?: string[];
    numericId?: number;
    paired?: boolean;
    description?: string;
    layout: HfsmLayout;
  } = {
    id: raw.id,
    label: raw.label,
    kind,
    parentId: raw.parentId,
    layout: normalizeLayout(raw.layout, kind),
  };

  if (typeof raw.initialStateId === "string" || raw.initialStateId === null) {
    if (kind === "group" || raw.initialStateId !== null) state.initialStateId = raw.initialStateId;
  }
  const onEnter = asStringArray(raw.onEnter);
  if (onEnter) state.onEnter = onEnter;
  const onExit = asStringArray(raw.onExit);
  if (onExit) state.onExit = onExit;
  const onUpdate = asStringArray(raw.onUpdate);
  if (onUpdate) state.onUpdate = onUpdate;
  if (typeof raw.numericId === "number") state.numericId = raw.numericId;
  if (typeof raw.paired === "boolean") state.paired = raw.paired;
  if (typeof raw.description === "string" && raw.description.length > 0) state.description = raw.description;

  return state;
}

function normalizeTransition(raw: unknown): HfsmTransition {
  if (!isRecord(raw)) throw new Error("Each HFSM transition entry must be an object.");
  if (typeof raw.id !== "string") throw new Error("HFSM transition is missing string id.");
  if (typeof raw.sourceId !== "string") throw new Error(`HFSM transition "${raw.id}" is missing string sourceId.`);
  if (typeof raw.targetId !== "string") throw new Error(`HFSM transition "${raw.id}" is missing string targetId.`);
  if (typeof raw.event !== "string") throw new Error(`HFSM transition "${raw.id}" is missing string event.`);

  const transition: {
    id: string;
    sourceId: string;
    targetId: string;
    event: string;
    label?: string;
    guard?: string | null;
    actions?: string[];
    priority?: number;
    description?: string;
  } = {
    id: raw.id,
    sourceId: raw.sourceId,
    targetId: raw.targetId,
    event: raw.event,
  };

  if (typeof raw.label === "string" && raw.label.length > 0) transition.label = raw.label;
  if (typeof raw.guard === "string" && raw.guard.length > 0) transition.guard = raw.guard;
  const actions = asStringArray(raw.actions);
  if (actions) transition.actions = actions;
  if (typeof raw.priority === "number" && Number.isInteger(raw.priority) && raw.priority !== 0) {
    transition.priority = raw.priority;
  }
  if (typeof raw.description === "string" && raw.description.length > 0) transition.description = raw.description;

  return transition;
}

/** Parse and normalize an unknown JSON value into an `HfsmDocument`. */
export function parseHfsmDocument(input: unknown): HfsmDocument {
  if (!isRecord(input)) throw new Error("HFSM document must be a JSON object.");
  if (input.schemaVersion !== 1) {
    throw new Error(`Unsupported HFSM schemaVersion: ${String(input.schemaVersion)}. Expected 1.`);
  }
  if (typeof input.id !== "string") throw new Error("HFSM document is missing string id.");
  if (typeof input.name !== "string") throw new Error("HFSM document is missing string name.");
  if (typeof input.initialStateId !== "string") throw new Error("HFSM document is missing string initialStateId.");
  if (!Array.isArray(input.states)) throw new Error("HFSM document states must be an array.");
  if (!Array.isArray(input.transitions)) throw new Error("HFSM document transitions must be an array.");

  const doc: {
    $schema?: string;
    schemaVersion: 1;
    id: string;
    name: string;
    description?: string;
    registryId?: string;
    initialStateId: string;
    states: HfsmStateNode[];
    transitions: HfsmTransition[];
  } = {
    schemaVersion: 1,
    id: input.id,
    name: input.name,
    initialStateId: input.initialStateId,
    states: input.states.map(normalizeState),
    transitions: input.transitions.map(normalizeTransition),
  };

  if (typeof input.$schema === "string" && input.$schema.length > 0) doc.$schema = input.$schema;
  if (typeof input.description === "string" && input.description.length > 0) doc.description = input.description;
  if (typeof input.registryId === "string" && input.registryId.length > 0) doc.registryId = input.registryId;

  return canonicalizeHfsmDocument(doc);
}

/** Parse an HFSM JSON string into a normalized `HfsmDocument`. */
export function parseHfsmJson(jsonText: string): HfsmDocument {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (error) {
    throw new Error(`Invalid HFSM JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  return parseHfsmDocument(raw);
}

/** Produce a clean canonical object with deterministic key order for clean diffs. */
export function canonicalizeHfsmDocument(doc: HfsmDocument): HfsmDocument {
  const states: HfsmStateNode[] = doc.states.map((state) => {
    const out: {
      id: string;
      label: string;
      kind: HfsmStateKind;
      parentId: string | null;
      initialStateId?: string | null;
      onEnter?: string[];
      onExit?: string[];
      onUpdate?: string[];
      numericId?: number;
      paired?: boolean;
      description?: string;
      layout: HfsmLayout;
    } = {
      id: state.id,
      label: state.label,
      kind: state.kind,
      parentId: state.parentId,
      layout: {
        x: Math.round(state.layout.x),
        y: Math.round(state.layout.y),
        ...(state.layout.width !== undefined ? { width: Math.round(state.layout.width) } : {}),
        ...(state.layout.height !== undefined ? { height: Math.round(state.layout.height) } : {}),
      },
    };
    if (state.kind === "group") {
      out.initialStateId = state.initialStateId ?? null;
    } else if (state.initialStateId !== undefined && state.initialStateId !== null) {
      out.initialStateId = state.initialStateId;
    }
    if (state.onEnter && state.onEnter.length > 0) out.onEnter = [...state.onEnter];
    if (state.onExit && state.onExit.length > 0) out.onExit = [...state.onExit];
    if (state.onUpdate && state.onUpdate.length > 0) out.onUpdate = [...state.onUpdate];
    if (state.numericId !== undefined) out.numericId = state.numericId;
    if (state.paired !== undefined) out.paired = state.paired;
    if (state.description && state.description.length > 0) out.description = state.description;
    return out;
  });

  const transitions: HfsmTransition[] = doc.transitions.map((t) => {
    const out: {
      id: string;
      sourceId: string;
      targetId: string;
      event: string;
      label?: string;
      guard?: string | null;
      actions?: string[];
      priority?: number;
      description?: string;
    } = {
      id: t.id,
      sourceId: t.sourceId,
      targetId: t.targetId,
      event: t.event,
    };
    if (t.label && t.label.length > 0) out.label = t.label;
    if (t.guard && t.guard.length > 0) out.guard = t.guard;
    if (t.actions && t.actions.length > 0) out.actions = [...t.actions];
    if (t.priority !== undefined && t.priority !== 0) out.priority = t.priority;
    if (t.description && t.description.length > 0) out.description = t.description;
    return out;
  });

  return {
    ...(doc.$schema ? { $schema: doc.$schema } : {}),
    schemaVersion: 1,
    id: doc.id,
    name: doc.name,
    ...(doc.description ? { description: doc.description } : {}),
    ...(doc.registryId ? { registryId: doc.registryId } : {}),
    initialStateId: doc.initialStateId,
    states,
    transitions,
  };
}

/** Serialize an `HfsmDocument` to stable pretty-printed JSON with a trailing newline. */
export function serializeHfsmDocument(doc: HfsmDocument): string {
  return `${JSON.stringify(canonicalizeHfsmDocument(doc), null, 2)}\n`;
}

// ---------------------------------------------------------------------------
// Hierarchy query helpers
// ---------------------------------------------------------------------------

export function buildStateMap(doc: HfsmDocument): Map<string, HfsmStateNode> {
  return new Map(doc.states.map((s) => [s.id, s]));
}

export function getChildStates(doc: HfsmDocument, parentId: string | null): HfsmStateNode[] {
  return doc.states.filter((s) => s.parentId === parentId);
}

/** Returns ancestor chain from outermost top-level state to the state itself (guards against cycles). */
export function getStatePath(doc: HfsmDocument, stateId: string): HfsmStateNode[] {
  const byId = buildStateMap(doc);
  const path: HfsmStateNode[] = [];
  const visited = new Set<string>();
  let current = byId.get(stateId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    path.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

export function getDescendantIds(doc: HfsmDocument, ancestorId: string): Set<string> {
  const result = new Set<string>();
  const queue = [ancestorId];
  while (queue.length > 0) {
    const parent = queue.shift()!;
    for (const state of doc.states) {
      if (state.parentId === parent && !result.has(state.id)) {
        result.add(state.id);
        queue.push(state.id);
      }
    }
  }
  return result;
}

export function isDescendantOf(doc: HfsmDocument, candidateId: string, ancestorId: string): boolean {
  if (candidateId === ancestorId) return false;
  return getDescendantIds(doc, ancestorId).has(candidateId);
}

/**
 * Resolve a target state (which may be a group) down to its concrete initial leaf.
 * Returns null if a cycle or missing initial state prevents resolution.
 */
export function resolveInitialLeafId(doc: HfsmDocument, startStateId: string): string | null {
  const byId = buildStateMap(doc);
  const visited = new Set<string>();
  let current = byId.get(startStateId);
  while (current) {
    if (visited.has(current.id)) return null;
    visited.add(current.id);
    if (current.kind === "leaf") return current.id;
    if (!current.initialStateId) return null;
    const next = byId.get(current.initialStateId);
    if (!next || next.parentId !== current.id) return null;
    current = next;
  }
  return null;
}

/** Generate a unique stable ID derived from a base slug. */
export function generateStableId(base: string, existingIds: ReadonlySet<string>): string {
  const cleaned = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^[0-9]/, (d) => `s_${d}`);
  const prefix = cleaned || "state";
  if (!existingIds.has(prefix)) return prefix;
  let suffix = 2;
  while (existingIds.has(`${prefix}_${suffix}`)) suffix++;
  return `${prefix}_${suffix}`;
}

// ---------------------------------------------------------------------------
// Immutable graph edit operations (used by both the editor and tests)
// ---------------------------------------------------------------------------

export interface CreateStateInput {
  readonly id?: string;
  readonly label: string;
  readonly kind: HfsmStateKind;
  readonly parentId?: string | null;
  readonly layout: HfsmLayout;
  readonly numericId?: number;
  readonly paired?: boolean;
  readonly description?: string;
}

export function createState(
  doc: HfsmDocument,
  input: CreateStateInput,
): { readonly doc: HfsmDocument; readonly state: HfsmStateNode } {
  const existing = new Set(doc.states.map((s) => s.id));
  const id = input.id && !existing.has(input.id) ? input.id : generateStableId(input.id ?? input.label, existing);
  const parentId = input.parentId ?? null;
  const state: HfsmStateNode = {
    id,
    label: input.label,
    kind: input.kind,
    parentId,
    ...(input.kind === "group" ? { initialStateId: null } : {}),
    ...(input.numericId !== undefined ? { numericId: input.numericId } : {}),
    ...(input.paired !== undefined ? { paired: input.paired } : {}),
    ...(input.description ? { description: input.description } : {}),
    layout: {
      x: Math.round(input.layout.x),
      y: Math.round(input.layout.y),
      width: Math.round(input.layout.width ?? (input.kind === "group" ? DEFAULT_GROUP_WIDTH : DEFAULT_LEAF_WIDTH)),
      height: Math.round(input.layout.height ?? (input.kind === "group" ? DEFAULT_GROUP_HEIGHT : DEFAULT_LEAF_HEIGHT)),
    },
  };

  let states = [...doc.states, state];
  let initialStateId = doc.initialStateId;

  // If this is the first child added to a group without an initial state, select it automatically.
  if (parentId !== null) {
    states = states.map((node) =>
      node.id === parentId && node.kind === "group" && !node.initialStateId
        ? { ...node, initialStateId: id }
        : node,
    );
  } else if (!initialStateId) {
    initialStateId = id;
  }

  return { doc: { ...doc, initialStateId, states }, state };
}

export function renameState(doc: HfsmDocument, stateId: string, label: string): HfsmDocument {
  return {
    ...doc,
    states: doc.states.map((s) => (s.id === stateId ? { ...s, label } : s)),
  };
}

export function updateState(
  doc: HfsmDocument,
  stateId: string,
  patch: Partial<Omit<HfsmStateNode, "id" | "parentId">>,
): HfsmDocument {
  return {
    ...doc,
    states: doc.states.map((s) => {
      if (s.id !== stateId) return s;
      const next: HfsmStateNode = {
        ...s,
        ...patch,
        layout: patch.layout ? { ...s.layout, ...patch.layout } : s.layout,
      };
      if (next.kind === "leaf" && "initialStateId" in next) {
        const { initialStateId: _removed, ...rest } = next;
        return rest;
      }
      return next;
    }),
  };
}

export function moveStateLayout(
  doc: HfsmDocument,
  stateId: string,
  x: number,
  y: number,
  options: { readonly includeDescendants?: boolean } = {},
): HfsmDocument {
  const target = doc.states.find((s) => s.id === stateId);
  if (!target) return doc;
  const dx = Math.round(x) - Math.round(target.layout.x);
  const dy = Math.round(y) - Math.round(target.layout.y);
  if (dx === 0 && dy === 0) return doc;

  const movedIds = new Set<string>([stateId]);
  if (options.includeDescendants) {
    for (const desc of getDescendantIds(doc, stateId)) movedIds.add(desc);
  }

  return {
    ...doc,
    states: doc.states.map((s) =>
      movedIds.has(s.id)
        ? { ...s, layout: { ...s.layout, x: Math.round(s.layout.x) + dx, y: Math.round(s.layout.y) + dy } }
        : s,
    ),
  };
}

export function reparentState(doc: HfsmDocument, stateId: string, newParentId: string | null): HfsmDocument {
  const state = doc.states.find((s) => s.id === stateId);
  if (!state || state.parentId === newParentId) return doc;
  if (newParentId === stateId) return doc;
  if (newParentId !== null) {
    const newParent = doc.states.find((s) => s.id === newParentId);
    if (!newParent || newParent.kind !== "group") return doc;
    if (isDescendantOf(doc, newParentId, stateId)) return doc;
  }

  const oldParentId = state.parentId;
  let states = doc.states.map((s) => (s.id === stateId ? { ...s, parentId: newParentId } : s));

  // Repair old parent's initialStateId if it pointed at the moved state.
  if (oldParentId !== null) {
    const remaining = states.filter((s) => s.parentId === oldParentId);
    states = states.map((s) =>
      s.id === oldParentId && s.initialStateId === stateId
        ? { ...s, initialStateId: remaining[0]?.id ?? null }
        : s,
    );
  }

  // If new parent had no initialStateId, assign the newly moved child.
  if (newParentId !== null) {
    states = states.map((s) =>
      s.id === newParentId && !s.initialStateId ? { ...s, initialStateId: stateId } : s,
    );
  }

  let initialStateId = doc.initialStateId;
  if (oldParentId === null && initialStateId === stateId) {
    const nextTop = states.find((s) => s.parentId === null);
    initialStateId = nextTop?.id ?? "";
  }

  return { ...doc, initialStateId, states };
}

export function setInitialState(doc: HfsmDocument, parentId: string | null, childId: string): HfsmDocument {
  const child = doc.states.find((s) => s.id === childId);
  if (!child || child.parentId !== parentId) return doc;
  if (parentId === null) {
    return { ...doc, initialStateId: childId };
  }
  return {
    ...doc,
    states: doc.states.map((s) => (s.id === parentId && s.kind === "group" ? { ...s, initialStateId: childId } : s)),
  };
}

/** Delete a state, its descendants, and any transitions referencing deleted states. */
export function deleteState(doc: HfsmDocument, stateId: string): HfsmDocument {
  const target = doc.states.find((s) => s.id === stateId);
  if (!target) return doc;

  const removed = new Set<string>([stateId, ...getDescendantIds(doc, stateId)]);
  let states = doc.states.filter((s) => !removed.has(s.id));

  if (target.parentId !== null && !removed.has(target.parentId)) {
    const siblings = states.filter((s) => s.parentId === target.parentId);
    states = states.map((s) =>
      s.id === target.parentId && s.initialStateId && removed.has(s.initialStateId)
        ? { ...s, initialStateId: siblings[0]?.id ?? null }
        : s,
    );
  }

  let initialStateId = doc.initialStateId;
  if (removed.has(initialStateId)) {
    const topLevel = states.find((s) => s.parentId === null);
    initialStateId = topLevel?.id ?? "";
  }

  const transitions = doc.transitions.filter((t) => !removed.has(t.sourceId) && !removed.has(t.targetId));
  return { ...doc, initialStateId, states, transitions };
}

export interface CreateTransitionInput {
  readonly id?: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly event: string;
  readonly label?: string;
  readonly guard?: string | null;
  readonly actions?: readonly string[];
  readonly priority?: number;
  readonly description?: string;
}

export function createTransition(
  doc: HfsmDocument,
  input: CreateTransitionInput,
): { readonly doc: HfsmDocument; readonly transition: HfsmTransition } {
  const existing = new Set(doc.transitions.map((t) => t.id));
  const defaultBase = `tr_${input.sourceId}_to_${input.targetId}`;
  const id = input.id && !existing.has(input.id) ? input.id : generateStableId(input.id ?? defaultBase, existing);
  const transition: HfsmTransition = {
    id,
    sourceId: input.sourceId,
    targetId: input.targetId,
    event: input.event,
    ...(input.label ? { label: input.label } : {}),
    ...(input.guard ? { guard: input.guard } : {}),
    ...(input.actions && input.actions.length > 0 ? { actions: [...input.actions] } : {}),
    ...(input.priority !== undefined && input.priority !== 0 ? { priority: input.priority } : {}),
    ...(input.description ? { description: input.description } : {}),
  };
  return {
    doc: { ...doc, transitions: [...doc.transitions, transition] },
    transition,
  };
}

export function updateTransition(
  doc: HfsmDocument,
  transitionId: string,
  patch: Partial<Omit<HfsmTransition, "id">>,
): HfsmDocument {
  return {
    ...doc,
    transitions: doc.transitions.map((t) => (t.id === transitionId ? { ...t, ...patch } : t)),
  };
}

export function deleteTransition(doc: HfsmDocument, transitionId: string): HfsmDocument {
  return {
    ...doc,
    transitions: doc.transitions.filter((t) => t.id !== transitionId),
  };
}
