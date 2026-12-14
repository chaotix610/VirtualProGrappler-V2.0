/**
 * Deterministic Hierarchical Finite State Machine runtime interpreter.
 * Driven directly by a validated `HfsmDocument` and `HfsmBehaviorRegistry`.
 * Pure TypeScript — no DOM, Babylon, or wall-clock dependencies.
 * File: src/game/hfsm/runtime.ts
 */
import { buildStateMap, getStatePath, resolveInitialLeafId } from "./model";
import type {
  HfsmBehaviorRegistry,
  HfsmDiagnostic,
  HfsmDocument,
  HfsmEventPayload,
  HfsmStateNode,
  HfsmTransition,
} from "./types";
import { validateHfsm } from "./validate";

export class HfsmValidationError extends Error {
  constructor(
    message: string,
    readonly diagnostics: readonly HfsmDiagnostic[],
  ) {
    super(message);
    this.name = "HfsmValidationError";
  }
}

export interface HfsmTraceEntry {
  readonly step: number;
  readonly tick: number;
  readonly kind: "init" | "transition" | "ignored" | "update";
  readonly event?: HfsmEventPayload;
  readonly transitionId?: string;
  readonly fromLeafId: string | null;
  readonly toLeafId: string | null;
  readonly exitedStates: readonly string[];
  readonly enteredStates: readonly string[];
  readonly executedActions: readonly string[];
  readonly blockedGuards: readonly { readonly transitionId: string; readonly guard: string }[];
}

export interface HfsmDispatchResult {
  readonly transitioned: boolean;
  readonly transitionId: string | null;
  readonly fromLeafId: string;
  readonly toLeafId: string;
  readonly exitedStates: readonly string[];
  readonly enteredStates: readonly string[];
  readonly executedActions: readonly string[];
  readonly blockedGuards: readonly { readonly transitionId: string; readonly guard: string }[];
}

export interface HfsmAvailableTransition {
  readonly transition: HfsmTransition;
  readonly sourceStateId: string;
  readonly guardPassed: boolean;
  readonly eventSource: string;
}

export interface HfsmRuntimeOptions {
  readonly maxTraceEntries?: number;
}

export class HfsmRuntime<TContext> {
  private readonly statesById: Map<string, HfsmStateNode>;
  private readonly transitionsBySource: Map<string, HfsmTransition[]>;
  private readonly maxTraceEntries: number;
  private currentLeafId = "";
  private currentPath: string[] = [];
  private tickCount = 0;
  private stepCount = 0;
  private readonly history: HfsmTraceEntry[] = [];
  private contextValue: TContext;

  constructor(
    readonly doc: HfsmDocument,
    readonly registry: HfsmBehaviorRegistry<TContext>,
    context: TContext,
    options: HfsmRuntimeOptions = {},
  ) {
    const validation = validateHfsm(doc, registry);
    if (!validation.valid) {
      const summary = validation.errors.map((e) => `[${e.code}] ${e.message}`).join("; ");
      throw new HfsmValidationError(`Cannot start invalid HFSM "${doc.id}": ${summary}`, validation.errors);
    }

    this.contextValue = context;
    this.maxTraceEntries = options.maxTraceEntries ?? 250;
    this.statesById = buildStateMap(doc);
    this.transitionsBySource = new Map();

    // Group transitions by sourceId, sorted by descending priority (stable document order on ties).
    for (const transition of doc.transitions) {
      const bucket = this.transitionsBySource.get(transition.sourceId) ?? [];
      bucket.push(transition);
      this.transitionsBySource.set(transition.sourceId, bucket);
    }
    for (const bucket of this.transitionsBySource.values()) {
      bucket.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    }

    this.enterInitial();
  }

  get context(): TContext {
    return this.contextValue;
  }

  get activeLeafId(): string {
    return this.currentLeafId;
  }

  get activePath(): readonly string[] {
    return this.currentPath;
  }

  get tick(): number {
    return this.tickCount;
  }

  get trace(): readonly HfsmTraceEntry[] {
    return this.history;
  }

  isIn(stateId: string): boolean {
    return this.currentPath.includes(stateId);
  }

  reset(nextContext?: TContext): void {
    if (nextContext !== undefined) this.contextValue = nextContext;
    this.tickCount = 0;
    this.stepCount = 0;
    this.history.length = 0;
    this.enterInitial();
  }

  /** Advance one deterministic logic update, executing parent-to-leaf `onUpdate` actions. */
  update(): readonly string[] {
    this.tickCount++;
    const executedActions: string[] = [];
    for (const stateId of this.currentPath) {
      const state = this.statesById.get(stateId);
      for (const actionId of state?.onUpdate ?? []) {
        this.runAction(actionId, { phase: "update", stateId });
        executedActions.push(actionId);
      }
    }
    if (executedActions.length > 0) {
      this.recordTrace({
        kind: "update",
        fromLeafId: this.currentLeafId,
        toLeafId: this.currentLeafId,
        exitedStates: [],
        enteredStates: [],
        executedActions,
        blockedGuards: [],
      });
    }
    return executedActions;
  }

  /**
   * Dispatch a gameplay, animation-notify, timer, or system event.
   * Evaluates transitions from the active leaf outward to ancestors (hierarchical bubbling).
   */
  dispatch(eventInput: string | HfsmEventPayload): HfsmDispatchResult {
    const payload = this.normalizeEvent(eventInput);
    const fromLeafId = this.currentLeafId;
    const blockedGuards: { readonly transitionId: string; readonly guard: string }[] = [];

    let matched: HfsmTransition | null = null;
    for (let i = this.currentPath.length - 1; i >= 0; i--) {
      const candidateSourceId = this.currentPath[i];
      const candidates = this.transitionsBySource.get(candidateSourceId) ?? [];
      for (const transition of candidates) {
        if (transition.event !== payload.id) continue;
        if (transition.guard) {
          const guardDef = this.registry.guards[transition.guard];
          if (!guardDef.evaluate(this.contextValue, payload)) {
            blockedGuards.push({ transitionId: transition.id, guard: transition.guard });
            continue;
          }
        }
        matched = transition;
        break;
      }
      if (matched) break;
    }

    if (!matched) {
      this.recordTrace({
        kind: "ignored",
        event: payload,
        fromLeafId,
        toLeafId: fromLeafId,
        exitedStates: [],
        enteredStates: [],
        executedActions: [],
        blockedGuards,
      });
      return {
        transitioned: false,
        transitionId: null,
        fromLeafId,
        toLeafId: fromLeafId,
        exitedStates: [],
        enteredStates: [],
        executedActions: [],
        blockedGuards,
      };
    }

    const targetLeafId = resolveInitialLeafId(this.doc, matched.targetId);
    if (!targetLeafId) {
      throw new Error(`Transition "${matched.id}" target "${matched.targetId}" could not resolve to a leaf state.`);
    }

    const oldPath = [...this.currentPath];
    const newPath = getStatePath(this.doc, targetLeafId).map((s) => s.id);

    // Compute lowest common ancestor. Explicit self-transition exits & re-enters the source state.
    let lcaLength = 0;
    while (lcaLength < oldPath.length && lcaLength < newPath.length && oldPath[lcaLength] === newPath[lcaLength]) {
      lcaLength++;
    }
    if (matched.sourceId === matched.targetId) {
      const selfIdx = oldPath.indexOf(matched.sourceId);
      if (selfIdx >= 0) lcaLength = Math.min(lcaLength, selfIdx);
    }

    const exitedStates = oldPath.slice(lcaLength).reverse();
    const enteredStates = newPath.slice(lcaLength);
    const executedActions: string[] = [];

    for (const stateId of exitedStates) {
      const state = this.statesById.get(stateId);
      for (const actionId of state?.onExit ?? []) {
        this.runAction(actionId, { phase: "exit", stateId, transitionId: matched.id, event: payload });
        executedActions.push(actionId);
      }
    }

    for (const actionId of matched.actions ?? []) {
      this.runAction(actionId, { phase: "transition", transitionId: matched.id, event: payload });
      executedActions.push(actionId);
    }

    this.currentLeafId = targetLeafId;
    this.currentPath = newPath;

    for (const stateId of enteredStates) {
      const state = this.statesById.get(stateId);
      for (const actionId of state?.onEnter ?? []) {
        this.runAction(actionId, { phase: "enter", stateId, transitionId: matched.id, event: payload });
        executedActions.push(actionId);
      }
    }

    this.recordTrace({
      kind: "transition",
      event: payload,
      transitionId: matched.id,
      fromLeafId,
      toLeafId: targetLeafId,
      exitedStates,
      enteredStates,
      executedActions,
      blockedGuards,
    });

    return {
      transitioned: true,
      transitionId: matched.id,
      fromLeafId,
      toLeafId: targetLeafId,
      exitedStates,
      enteredStates,
      executedActions,
      blockedGuards,
    };
  }

  /** Inspect outgoing transitions from the active state path with live guard evaluation. */
  availableTransitions(): HfsmAvailableTransition[] {
    const out: HfsmAvailableTransition[] = [];
    for (let i = this.currentPath.length - 1; i >= 0; i--) {
      const sourceStateId = this.currentPath[i];
      for (const transition of this.transitionsBySource.get(sourceStateId) ?? []) {
        const eventMeta = this.registry.events[transition.event];
        const payload: HfsmEventPayload = { id: transition.event, source: eventMeta?.source };
        const guardPassed = transition.guard
          ? this.registry.guards[transition.guard].evaluate(this.contextValue, payload)
          : true;
        out.push({
          transition,
          sourceStateId,
          guardPassed,
          eventSource: eventMeta?.source ?? "gameplay",
        });
      }
    }
    return out;
  }

  private enterInitial(): void {
    const initialLeafId = resolveInitialLeafId(this.doc, this.doc.initialStateId);
    if (!initialLeafId) {
      throw new Error(`Root initialStateId "${this.doc.initialStateId}" could not resolve to a leaf state.`);
    }
    const path = getStatePath(this.doc, initialLeafId).map((s) => s.id);
    this.currentLeafId = initialLeafId;
    this.currentPath = path;

    const executedActions: string[] = [];
    for (const stateId of path) {
      const state = this.statesById.get(stateId);
      for (const actionId of state?.onEnter ?? []) {
        this.runAction(actionId, { phase: "enter", stateId });
        executedActions.push(actionId);
      }
    }

    this.recordTrace({
      kind: "init",
      fromLeafId: null,
      toLeafId: initialLeafId,
      exitedStates: [],
      enteredStates: [...path],
      executedActions,
      blockedGuards: [],
    });
  }

  private normalizeEvent(input: string | HfsmEventPayload): HfsmEventPayload {
    if (typeof input === "string") {
      const descriptor = this.registry.events[input];
      return { id: input, source: descriptor?.source };
    }
    const descriptor = this.registry.events[input.id];
    return {
      ...input,
      source: input.source ?? descriptor?.source,
    };
  }

  private runAction(actionId: string, info: Parameters<HfsmBehaviorRegistry<TContext>["actions"][string]["execute"]>[1]): void {
    const action = this.registry.actions[actionId];
    if (!action) throw new Error(`Unknown HFSM action "${actionId}" in registry "${this.registry.id}".`);
    action.execute(this.contextValue, info);
  }

  private recordTrace(entry: Omit<HfsmTraceEntry, "step" | "tick">): void {
    this.stepCount++;
    this.history.push({
      step: this.stepCount,
      tick: this.tickCount,
      ...entry,
    });
    if (this.history.length > this.maxTraceEntries) {
      this.history.splice(0, this.history.length - this.maxTraceEntries);
    }
  }
}
