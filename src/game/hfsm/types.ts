/**
 * Pure HFSM data model, behavior-registry, and validation types.
 * Independent of DOM, Vue, Babylon, and wall-clock APIs.
 * File: src/game/hfsm/types.ts
 */

export type HfsmStateKind = "leaf" | "group";

export type HfsmEventSource = "gameplay" | "animationNotify" | "timer" | "system";

export interface HfsmLayout {
  readonly x: number;
  readonly y: number;
  readonly width?: number;
  readonly height?: number;
}

export interface HfsmStateNode {
  readonly id: string;
  readonly label: string;
  readonly kind: HfsmStateKind;
  readonly parentId: string | null;
  readonly initialStateId?: string | null;
  readonly onEnter?: readonly string[];
  readonly onExit?: readonly string[];
  readonly onUpdate?: readonly string[];
  readonly numericId?: number;
  readonly paired?: boolean;
  readonly description?: string;
  readonly layout: HfsmLayout;
}

export interface HfsmTransition {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly event: string;
  readonly label?: string;
  readonly guard?: string | null;
  readonly actions?: readonly string[];
  readonly priority?: number;
  readonly description?: string;
}

export interface HfsmDocument {
  readonly $schema?: string;
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly registryId?: string;
  readonly initialStateId: string;
  readonly states: readonly HfsmStateNode[];
  readonly transitions: readonly HfsmTransition[];
}

export interface HfsmEventDescriptor {
  readonly id: string;
  readonly label: string;
  readonly source: HfsmEventSource;
  readonly description?: string;
}

export interface HfsmGuardDescriptor<TContext = unknown> {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly evaluate: (context: TContext, event: HfsmEventPayload) => boolean;
}

export interface HfsmActionDescriptor<TContext = unknown> {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly execute: (context: TContext, info: HfsmActionInvocation) => void;
}

export interface HfsmEventPayload {
  readonly id: string;
  readonly source?: HfsmEventSource;
  readonly data?: Readonly<Record<string, unknown>>;
}

export interface HfsmActionInvocation {
  readonly phase: "enter" | "exit" | "update" | "transition";
  readonly stateId?: string;
  readonly transitionId?: string;
  readonly event?: HfsmEventPayload;
}

/**
 * Typed registry mapping stable string IDs in an HFSM asset to game-side
 * event metadata, guard predicates, and action callbacks.
 */
export interface HfsmBehaviorRegistry<TContext = unknown> {
  readonly id: string;
  readonly name: string;
  readonly events: Readonly<Record<string, HfsmEventDescriptor>>;
  readonly guards: Readonly<Record<string, HfsmGuardDescriptor<TContext>>>;
  readonly actions: Readonly<Record<string, HfsmActionDescriptor<TContext>>>;
}

export type HfsmDiagnosticSeverity = "error" | "warning";

export type HfsmDiagnosticCode =
  | "MISSING_MACHINE_ID"
  | "MISSING_STATE_ID"
  | "DUPLICATE_STATE_ID"
  | "MISSING_TRANSITION_ID"
  | "DUPLICATE_TRANSITION_ID"
  | "INVALID_PARENT"
  | "PARENT_NOT_GROUP"
  | "PARENT_CYCLE"
  | "MISSING_ROOT_INITIAL"
  | "INVALID_ROOT_INITIAL"
  | "ROOT_INITIAL_NOT_TOP_LEVEL"
  | "MISSING_GROUP_INITIAL"
  | "INVALID_GROUP_INITIAL"
  | "GROUP_INITIAL_NOT_CHILD"
  | "LEAF_HAS_INITIAL"
  | "EMPTY_GROUP"
  | "MISSING_TRANSITION_SOURCE"
  | "MISSING_TRANSITION_TARGET"
  | "MISSING_TRANSITION_EVENT"
  | "UNREACHABLE_STATE"
  | "UNKNOWN_EVENT"
  | "UNKNOWN_GUARD"
  | "UNKNOWN_ACTION"
  | "EMPTY_STATE_LABEL"
  | "INVALID_NUMERIC_ID"
  | "DUPLICATE_NUMERIC_ID"
  | "GROUP_HAS_NUMERIC_ID";

export interface HfsmDiagnostic {
  readonly severity: HfsmDiagnosticSeverity;
  readonly code: HfsmDiagnosticCode;
  readonly message: string;
  readonly stateId?: string;
  readonly transitionId?: string;
  readonly refId?: string;
}

export interface HfsmValidationResult {
  readonly valid: boolean;
  readonly errors: readonly HfsmDiagnostic[];
  readonly warnings: readonly HfsmDiagnostic[];
  readonly diagnostics: readonly HfsmDiagnostic[];
}
