/**
 * Actionable static validator for structured HFSM documents.
 * Checks identifiers, hierarchy invariants, initial states, transition endpoints,
 * static reachability, optional behavior-registry references, and VPG numeric bindings.
 * File: src/game/hfsm/validate.ts
 */
import type {
  HfsmBehaviorRegistry,
  HfsmDiagnostic,
  HfsmDocument,
  HfsmStateNode,
  HfsmValidationResult,
} from "./types";

const EMPTY_NO_MERCY_IDS = new Set([83, 84, 87, 88, 162]);

export function validateHfsm(
  doc: HfsmDocument,
  registry?: HfsmBehaviorRegistry<any>,
): HfsmValidationResult {
  const diagnostics: HfsmDiagnostic[] = [];
  const push = (d: HfsmDiagnostic) => diagnostics.push(d);

  if (!doc.id || doc.id.trim().length === 0) {
    push({ severity: "error", code: "MISSING_MACHINE_ID", message: "HFSM document is missing a machine ID." });
  }

  // 1. State IDs, labels, and VPG numeric bindings
  const statesById = new Map<string, HfsmStateNode>();
  const childrenByParent = new Map<string | null, HfsmStateNode[]>();
  const numericOwners = new Map<number, string>();

  for (const state of doc.states) {
    if (!state.id || state.id.trim().length === 0) {
      push({
        severity: "error",
        code: "MISSING_STATE_ID",
        message: `State "${state.label || "(unnamed)"}" is missing a stable ID.`,
      });
      continue;
    }
    if (statesById.has(state.id)) {
      push({
        severity: "error",
        code: "DUPLICATE_STATE_ID",
        stateId: state.id,
        message: `Duplicate state ID "${state.id}". State IDs must be unique.`,
      });
    } else {
      statesById.set(state.id, state);
    }

    const list = childrenByParent.get(state.parentId) ?? [];
    list.push(state);
    childrenByParent.set(state.parentId, list);

    if (!state.label || state.label.trim().length === 0) {
      push({
        severity: "warning",
        code: "EMPTY_STATE_LABEL",
        stateId: state.id,
        message: `State "${state.id}" has an empty label.`,
      });
    }

    if (state.numericId !== undefined) {
      if (state.kind === "group") {
        push({
          severity: "error",
          code: "GROUP_HAS_NUMERIC_ID",
          stateId: state.id,
          message: `Compound state "${state.id}" cannot bind numericId ${state.numericId}; only leaf states map to numeric StateIds.`,
        });
      } else if (!Number.isInteger(state.numericId) || state.numericId < 0 || EMPTY_NO_MERCY_IDS.has(state.numericId)) {
        push({
          severity: "error",
          code: "INVALID_NUMERIC_ID",
          stateId: state.id,
          message: `State "${state.id}" has invalid VPG numericId ${state.numericId}.`,
        });
      } else if (numericOwners.has(state.numericId)) {
        push({
          severity: "error",
          code: "DUPLICATE_NUMERIC_ID",
          stateId: state.id,
          message: `Numeric state ID ${state.numericId} is already bound to "${numericOwners.get(state.numericId)}" and duplicated on "${state.id}".`,
        });
      } else {
        numericOwners.set(state.numericId, state.id);
      }
    }
  }

  // 2. Parent pointers & cycle detection
  const cyclicIds = new Set<string>();
  for (const state of statesById.values()) {
    if (state.parentId !== null) {
      const parent = statesById.get(state.parentId);
      if (!parent) {
        push({
          severity: "error",
          code: "INVALID_PARENT",
          stateId: state.id,
          refId: state.parentId,
          message: `State "${state.id}" references unknown parent "${state.parentId}".`,
        });
      } else if (parent.kind !== "group") {
        push({
          severity: "error",
          code: "PARENT_NOT_GROUP",
          stateId: state.id,
          refId: parent.id,
          message: `State "${state.id}" has parent "${parent.id}", which is a leaf state instead of a group.`,
        });
      }
    }

    // Walk up parent chain to detect cycles
    const seen = new Set<string>([state.id]);
    let cursor = state.parentId ? statesById.get(state.parentId) : undefined;
    while (cursor) {
      if (seen.has(cursor.id)) {
        if (!cyclicIds.has(state.id)) {
          cyclicIds.add(state.id);
          push({
            severity: "error",
            code: "PARENT_CYCLE",
            stateId: state.id,
            message: `State "${state.id}" is part of a parent hierarchy cycle.`,
          });
        }
        break;
      }
      seen.add(cursor.id);
      cursor = cursor.parentId ? statesById.get(cursor.parentId) : undefined;
    }
  }

  // 3. Initial states (root and groups)
  if (!doc.initialStateId || doc.initialStateId.trim().length === 0) {
    push({
      severity: "error",
      code: "MISSING_ROOT_INITIAL",
      message: "Machine is missing a root initialStateId.",
    });
  } else {
    const rootInit = statesById.get(doc.initialStateId);
    if (!rootInit) {
      push({
        severity: "error",
        code: "INVALID_ROOT_INITIAL",
        refId: doc.initialStateId,
        message: `Root initialStateId "${doc.initialStateId}" does not match any state.`,
      });
    } else if (rootInit.parentId !== null) {
      push({
        severity: "error",
        code: "ROOT_INITIAL_NOT_TOP_LEVEL",
        stateId: rootInit.id,
        message: `Root initialStateId "${rootInit.id}" must be a top-level state (parentId: null), not a child of "${rootInit.parentId}".`,
      });
    }
  }

  for (const state of statesById.values()) {
    const children = childrenByParent.get(state.id) ?? [];
    if (state.kind === "group") {
      if (children.length === 0) {
        push({
          severity: "error",
          code: "EMPTY_GROUP",
          stateId: state.id,
          message: `Compound state "${state.id}" has no child states.`,
        });
      }
      if (!state.initialStateId) {
        push({
          severity: "error",
          code: "MISSING_GROUP_INITIAL",
          stateId: state.id,
          message: `Compound state "${state.id}" must specify an initialStateId.`,
        });
      } else {
        const init = statesById.get(state.initialStateId);
        if (!init) {
          push({
            severity: "error",
            code: "INVALID_GROUP_INITIAL",
            stateId: state.id,
            refId: state.initialStateId,
            message: `Compound state "${state.id}" initialStateId "${state.initialStateId}" does not exist.`,
          });
        } else if (init.parentId !== state.id) {
          push({
            severity: "error",
            code: "GROUP_INITIAL_NOT_CHILD",
            stateId: state.id,
            refId: init.id,
            message: `Compound state "${state.id}" initialStateId "${init.id}" is not a direct child of "${state.id}".`,
          });
        }
      }
    } else if (state.initialStateId) {
      push({
        severity: "error",
        code: "LEAF_HAS_INITIAL",
        stateId: state.id,
        refId: state.initialStateId,
        message: `Leaf state "${state.id}" cannot define initialStateId "${state.initialStateId}".`,
      });
    }
  }

  // 4. Transitions & registry checks
  const transitionIds = new Set<string>();
  const outgoing = new Map<string, string[]>();

  for (const transition of doc.transitions) {
    if (!transition.id || transition.id.trim().length === 0) {
      push({
        severity: "error",
        code: "MISSING_TRANSITION_ID",
        message: `Transition from "${transition.sourceId}" to "${transition.targetId}" is missing a stable ID.`,
      });
    } else if (transitionIds.has(transition.id)) {
      push({
        severity: "error",
        code: "DUPLICATE_TRANSITION_ID",
        transitionId: transition.id,
        message: `Duplicate transition ID "${transition.id}". Transition IDs must be unique.`,
      });
    } else {
      transitionIds.add(transition.id);
    }

    const hasSource = statesById.has(transition.sourceId);
    const hasTarget = statesById.has(transition.targetId);

    if (!hasSource) {
      push({
        severity: "error",
        code: "MISSING_TRANSITION_SOURCE",
        transitionId: transition.id,
        refId: transition.sourceId,
        message: `Transition "${transition.id}" references missing source state "${transition.sourceId}".`,
      });
    }
    if (!hasTarget) {
      push({
        severity: "error",
        code: "MISSING_TRANSITION_TARGET",
        transitionId: transition.id,
        refId: transition.targetId,
        message: `Transition "${transition.id}" references missing target state "${transition.targetId}".`,
      });
    }
    if (!transition.event || transition.event.trim().length === 0) {
      push({
        severity: "error",
        code: "MISSING_TRANSITION_EVENT",
        transitionId: transition.id,
        message: `Transition "${transition.id}" is missing an event/trigger identifier.`,
      });
    }

    if (hasSource && hasTarget) {
      const list = outgoing.get(transition.sourceId) ?? [];
      list.push(transition.targetId);
      outgoing.set(transition.sourceId, list);
    }

    if (registry) {
      if (transition.event && !(transition.event in registry.events)) {
        push({
          severity: "error",
          code: "UNKNOWN_EVENT",
          transitionId: transition.id,
          refId: transition.event,
          message: `Transition "${transition.id}" references unknown event "${transition.event}" in registry "${registry.id}".`,
        });
      }
      if (transition.guard && !(transition.guard in registry.guards)) {
        push({
          severity: "error",
          code: "UNKNOWN_GUARD",
          transitionId: transition.id,
          refId: transition.guard,
          message: `Transition "${transition.id}" references unknown guard "${transition.guard}" in registry "${registry.id}".`,
        });
      }
      for (const actionId of transition.actions ?? []) {
        if (!(actionId in registry.actions)) {
          push({
            severity: "error",
            code: "UNKNOWN_ACTION",
            transitionId: transition.id,
            refId: actionId,
            message: `Transition "${transition.id}" references unknown action "${actionId}" in registry "${registry.id}".`,
          });
        }
      }
    }
  }

  // Registry checks for state entry/exit/update action refs
  if (registry) {
    for (const state of statesById.values()) {
      for (const [hook, list] of [
        ["onEnter", state.onEnter],
        ["onExit", state.onExit],
        ["onUpdate", state.onUpdate],
      ] as const) {
        for (const actionId of list ?? []) {
          if (!(actionId in registry.actions)) {
            push({
              severity: "error",
              code: "UNKNOWN_ACTION",
              stateId: state.id,
              refId: actionId,
              message: `State "${state.id}" ${hook} references unknown action "${actionId}" in registry "${registry.id}".`,
            });
          }
        }
      }
    }
  }

  // 5. Reachability analysis (starting from root initial state)
  const rootInit = doc.initialStateId ? statesById.get(doc.initialStateId) : undefined;
  if (rootInit && rootInit.parentId === null) {
    const reachable = new Set<string>();
    const queue: string[] = [];

    const markEnter = (stateId: string) => {
      // Entering a state marks the state, its ancestors, and descends into any group's initial child.
      const localVisited = new Set<string>();
      let anc = statesById.get(stateId);
      while (anc && !localVisited.has(anc.id)) {
        localVisited.add(anc.id);
        if (!reachable.has(anc.id)) {
          reachable.add(anc.id);
          queue.push(anc.id);
        }
        anc = anc.parentId ? statesById.get(anc.parentId) : undefined;
      }

      let desc = statesById.get(stateId);
      const downVisited = new Set<string>();
      while (desc && desc.kind === "group" && desc.initialStateId && !downVisited.has(desc.id)) {
        downVisited.add(desc.id);
        const child = statesById.get(desc.initialStateId);
        if (!child || child.parentId !== desc.id) break;
        if (!reachable.has(child.id)) {
          reachable.add(child.id);
          queue.push(child.id);
        }
        desc = child;
      }
    };

    markEnter(rootInit.id);
    while (queue.length > 0) {
      const currentId = queue.shift()!;
      for (const targetId of outgoing.get(currentId) ?? []) {
        markEnter(targetId);
      }
    }

    for (const state of statesById.values()) {
      if (!reachable.has(state.id)) {
        push({
          severity: "warning",
          code: "UNREACHABLE_STATE",
          stateId: state.id,
          message: `State "${state.label || state.id}" (${state.id}) is unreachable from initial state "${doc.initialStateId}".`,
        });
      }
    }
  }

  const errors = diagnostics.filter((d) => d.severity === "error");
  const warnings = diagnostics.filter((d) => d.severity === "warning");

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    diagnostics,
  };
}
