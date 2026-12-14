/**
 * Bridge that compiles a validated structured `HfsmDocument` + `HfsmBehaviorRegistry`
 * directly into VPG's `StateRegistry`, so the exact same JSON asset drives
 * deterministic 30 Hz `Match` execution with native LCA enter/exit semantics.
 * File: src/game/hfsm/combatBridge.ts
 */
import type { Match } from "../combat/Match";
import { StateRegistry } from "../combat/stateRegistry";
import type { StateId } from "../combat/types";
import type { Wrestler } from "../combat/Wrestler";
import { buildStateMap, getStatePath, resolveInitialLeafId } from "./model";
import { HfsmValidationError } from "./runtime";
import type {
  HfsmBehaviorRegistry,
  HfsmDocument,
  HfsmEventPayload,
  HfsmStateNode,
  HfsmTransition,
} from "./types";
import { validateHfsm } from "./validate";

export interface CompiledCombatHfsm<TContext> {
  readonly doc: HfsmDocument;
  readonly states: StateRegistry;
  readonly initialNumericId: StateId;
  readonly stateIdToNumeric: ReadonlyMap<string, StateId>;
  readonly numericToStateId: ReadonlyMap<StateId, string>;
  readonly groupSuperstateName: ReadonlyMap<string, string>;
  /** Attach per-wrestler behavior context before entering or updating the machine. */
  bindWrestler(wrestler: Wrestler, context: TContext): void;
  /** Queue a gameplay or animation-notify event to be processed on the wrestler's next `Match.update()` turn. */
  enqueueEvent(wrestler: Wrestler, event: string | HfsmEventPayload): void;
  /** Read the wrestler's current HFSM leaf state ID from `wrestler.state`. */
  activeStateId(wrestler: Wrestler): string | null;
}

export interface CompileCombatHfsmOptions {
  /** Existing registry to populate; defaults to a fresh `StateRegistry`. */
  readonly targetRegistry?: StateRegistry;
  /** Superstate name under which top-level HFSM groups/leaves are mounted. Defaults to `"Wrestler"`. */
  readonly rootSuperstate?: string;
  /** Namespace prefix for compiled HFSM superstates so they never collide with built-in groups. */
  readonly superstatePrefix?: string;
  /**
   * When true, leaf states marked `paired: true` retain `paired: true` in `StateRegistry`
   * (requiring `Match.pair()`). Defaults to false so single-wrestler HFSM flows can run via `Match.setState()`.
   */
  readonly honorPairedFlags?: boolean;
}

function depthOf(state: HfsmStateNode, byId: Map<string, HfsmStateNode>): number {
  let depth = 0;
  let cursor = state.parentId ? byId.get(state.parentId) : undefined;
  while (cursor) {
    depth++;
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }
  return depth;
}

/**
 * Compile a validated `HfsmDocument` into VPG's `StateRegistry`.
 *
 * Every compound group becomes a `SuperstateDef` (with `enter`, `exit`, `update` hooks)
 * and every leaf becomes a `StateDef` bound to its `numericId`. During each wrestler's
 * turn in `Match.update()`, queued events bubble from active leaf up to ancestors;
 * matching transitions execute transition actions and delegate state commitment to
 * `match.setState(wrestler, targetNumericId)`, letting `StateRegistry.prepare()` run
 * LCA exit/enter hooks natively.
 */
export function compileHfsmToStateRegistry<TContext>(
  doc: HfsmDocument,
  registry: HfsmBehaviorRegistry<TContext>,
  options: CompileCombatHfsmOptions = {},
): CompiledCombatHfsm<TContext> {
  const validation = validateHfsm(doc, registry);
  if (!validation.valid) {
    const summary = validation.errors.map((e) => `[${e.code}] ${e.message}`).join("; ");
    throw new HfsmValidationError(`Cannot compile invalid HFSM "${doc.id}": ${summary}`, validation.errors);
  }

  const states = options.targetRegistry ?? new StateRegistry();
  const rootSuperstate = options.rootSuperstate ?? "Wrestler";
  const prefix = options.superstatePrefix ?? `HFSM.${doc.id}`;
  const honorPairedFlags = options.honorPairedFlags ?? false;

  const byId = buildStateMap(doc);
  const stateIdToNumeric = new Map<string, StateId>();
  const numericToStateId = new Map<StateId, string>();
  const groupSuperstateName = new Map<string, string>();

  // Ensure every leaf has a numericId binding.
  for (const state of doc.states) {
    if (state.kind !== "leaf") continue;
    if (state.numericId === undefined) {
      throw new Error(
        `Leaf state "${state.id}" is missing numericId; VPG StateRegistry compilation requires explicit numericId bindings.`,
      );
    }
    stateIdToNumeric.set(state.id, state.numericId);
    numericToStateId.set(state.numericId, state.id);
  }

  const initialLeafId = resolveInitialLeafId(doc, doc.initialStateId);
  if (!initialLeafId) {
    throw new Error(`Root initialStateId "${doc.initialStateId}" does not resolve to a leaf state.`);
  }
  const initialNumericId = stateIdToNumeric.get(initialLeafId)!;

  // Prepare per-source sorted transitions.
  const transitionsBySource = new Map<string, HfsmTransition[]>();
  for (const tr of doc.transitions) {
    const list = transitionsBySource.get(tr.sourceId) ?? [];
    list.push(tr);
    transitionsBySource.set(tr.sourceId, list);
  }
  for (const list of transitionsBySource.values()) {
    list.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  }

  const contexts = new WeakMap<Wrestler, TContext>();
  const queues = new WeakMap<Wrestler, HfsmEventPayload[]>();

  const getContext = (wrestler: Wrestler): TContext => {
    const ctx = contexts.get(wrestler);
    if (ctx === undefined) {
      throw new Error(`Wrestler #${wrestler.index} has no HFSM context bound. Call bindWrestler() first.`);
    }
    return ctx;
  };

  const runActions = (
    wrestler: Wrestler,
    actionIds: readonly string[] | undefined,
    phase: "enter" | "exit" | "update" | "transition",
    stateId?: string,
    transitionId?: string,
    event?: HfsmEventPayload,
  ): void => {
    if (!actionIds || actionIds.length === 0) return;
    const ctx = getContext(wrestler);
    for (const actionId of actionIds) {
      registry.actions[actionId].execute(ctx, { phase, stateId, transitionId, event });
    }
  };

  // 1. Register compound groups top-down as VPG superstates.
  const groups = doc.states
    .filter((s) => s.kind === "group")
    .sort((a, b) => depthOf(a, byId) - depthOf(b, byId));

  for (const group of groups) {
    const superName = `${prefix}.${group.id}`;
    groupSuperstateName.set(group.id, superName);
    const parentName = group.parentId ? groupSuperstateName.get(group.parentId)! : rootSuperstate;
    states.defineSuperstate({
      name: superName,
      parent: parentName,
      enter: group.onEnter?.length
        ? (w) => {
            if (contexts.has(w)) runActions(w, group.onEnter, "enter", group.id);
          }
        : undefined,
      exit: group.onExit?.length
        ? (w) => {
            if (contexts.has(w)) runActions(w, group.onExit, "exit", group.id);
          }
        : undefined,
      update: group.onUpdate?.length
        ? (w) => {
            if (contexts.has(w)) runActions(w, group.onUpdate, "update", group.id);
          }
        : undefined,
    });
  }

  // 2. Register leaves with their numericId, parent superstate, and event-driven update.
  const processQueuedEvents = (wrestler: Wrestler, match: Match, leafId: string): void => {
    const queue = queues.get(wrestler);
    if (!queue || queue.length === 0) return;

    const path = getStatePath(doc, leafId).map((s) => s.id);
    const ctx = getContext(wrestler);

    while (queue.length > 0) {
      const event = queue.shift()!;
      let matched: HfsmTransition | null = null;

      for (let i = path.length - 1; i >= 0; i--) {
        const candidates = transitionsBySource.get(path[i]) ?? [];
        for (const transition of candidates) {
          if (transition.event !== event.id) continue;
          if (transition.guard && !registry.guards[transition.guard].evaluate(ctx, event)) {
            continue;
          }
          matched = transition;
          break;
        }
        if (matched) break;
      }

      if (!matched) continue;

      const targetLeafId = resolveInitialLeafId(doc, matched.targetId)!;
      const targetNumericId = stateIdToNumeric.get(targetLeafId)!;
      runActions(wrestler, matched.actions, "transition", undefined, matched.id, event);
      match.setState(wrestler, targetNumericId, 0);
      return; // Commit at most one transition per update pass so hooks & stateRevision stay deterministic.
    }
  };

  for (const state of doc.states) {
    if (state.kind !== "leaf") continue;
    const numericId = stateIdToNumeric.get(state.id)!;
    const parentName = state.parentId ? groupSuperstateName.get(state.parentId)! : rootSuperstate;

    states.define({
      id: numericId,
      name: state.label || state.id,
      parent: parentName,
      paired: honorPairedFlags ? Boolean(state.paired) : false,
      enter: state.onEnter?.length
        ? (w) => {
            if (contexts.has(w)) runActions(w, state.onEnter, "enter", state.id);
          }
        : undefined,
      exit: state.onExit?.length
        ? (w) => {
            if (contexts.has(w)) runActions(w, state.onExit, "exit", state.id);
          }
        : undefined,
      update: (w, match) => {
        if (!contexts.has(w)) return;
        runActions(w, state.onUpdate, "update", state.id);
        processQueuedEvents(w, match, state.id);
      },
    });
  }

  return {
    doc,
    states,
    initialNumericId,
    stateIdToNumeric,
    numericToStateId,
    groupSuperstateName,
    bindWrestler(wrestler: Wrestler, context: TContext) {
      contexts.set(wrestler, context);
      if (!queues.has(wrestler)) queues.set(wrestler, []);
    },
    enqueueEvent(wrestler: Wrestler, event: string | HfsmEventPayload) {
      const payload: HfsmEventPayload =
        typeof event === "string"
          ? { id: event, source: registry.events[event]?.source }
          : { ...event, source: event.source ?? registry.events[event.id]?.source };
      const queue = queues.get(wrestler) ?? [];
      queue.push(payload);
      queues.set(wrestler, queue);
    },
    activeStateId(wrestler: Wrestler): string | null {
      return numericToStateId.get(wrestler.state) ?? null;
    },
  };
}
