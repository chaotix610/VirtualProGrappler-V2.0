/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/stateRegistry.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Match } from "./Match";
import type { Wrestler } from "./Wrestler";
import { STATE } from "./types";
import type { StateDef, StateId, SuperstateDef } from "./types";

const EMPTY_STATES = new Set([83, 84, 87, 88, 162]);
const VPG_STATES: ReadonlySet<number> = new Set([
  STATE.STRENGTH_ENTRY_ACTOR, STATE.STRENGTH_ENTRY_RECEIVER,
  STATE.STRENGTH_STRUGGLE_ACTOR, STATE.STRENGTH_STRUGGLE_RECEIVER,
  STATE.STRENGTH_EXCHANGE_ACTOR, STATE.STRENGTH_EXCHANGE_RECEIVER,
  STATE.LOCKUP_SPIN_ACTOR, STATE.LOCKUP_SPIN_RECEIVER,
]);
const GROUPS = [
  "Match", "Match.Taunting", "Control", "Control.Defending", "Control.Approach",
  "Moving", "Moving.Running", "Moving.Whipped", "Moving.RingTransit", "Moving.Turnbuckle",
  "Attacking", "Attacking.Strikes", "Attacking.GroundStrikes", "Attacking.Dives",
  "Reacting", "Stunned", "Down", "Engaged", "Engaged.Grab", "Engaged.LockUp",
  "Engaged.LockUpOptions", "Engaged.Move", "Engaged.Catches", "Engaged.Counters",
  "Engaged.Ground", "Engaged.Holds", "Engaged.Handling", "Engaged.Apron",
  "Engaged.Turnbuckle", "Engaged.Chained", "OutOfScope",
] as const;

/** Numeric leaves with hierarchical enter/exit and shared parent rules. */
export class StateRegistry {
  private leaves = new Map<StateId, StateDef>();
  private parents = new Map<string, SuperstateDef>();

  constructor() {
    this.parents.set("Wrestler", Object.freeze({ name: "Wrestler", parent: null }));
    for (const name of GROUPS) {
      const separator = name.lastIndexOf(".");
      this.defineSuperstate({ name, parent: separator < 0 ? "Wrestler" : name.slice(0, separator) });
    }
    this.define({
      id: STATE.PRE_BELL, name: "pre-bell", parent: "Match",
      // Wait for a setup/director transition. This is not a match director implementation.
      update() {},
    });
  }

  defineSuperstate(definition: SuperstateDef): this {
    if (this.parents.has(definition.name)) throw new Error(`Duplicate superstate: ${definition.name}`);
    if (definition.parent === null || !this.parents.has(definition.parent)) {
      throw new Error(`Unknown superstate parent: ${definition.parent}`);
    }
    this.parents.set(definition.name, Object.freeze({ ...definition }));
    return this;
  }

  define(definition: StateDef): this {
    if (!VPG_STATES.has(definition.id) &&
        (!Number.isInteger(definition.id) || definition.id < 0 || definition.id > 210 || EMPTY_STATES.has(definition.id))) {
      throw new RangeError(`Not an allocated leaf state: ${definition.id}`);
    }
    if (this.leaves.has(definition.id)) throw new Error(`Duplicate state: ${definition.id}`);
    if (!this.parents.has(definition.parent)) throw new Error(`Unknown parent: ${definition.parent}`);
    this.leaves.set(definition.id, Object.freeze({ ...definition }));
    return this;
  }

  get(id: StateId): StateDef {
    const state = this.leaves.get(id);
    if (!state) throw new Error(`State ${id} has not been implemented/registered`);
    return state;
  }

  isIn(id: StateId, parent: string): boolean { return this.path(id).some(node => node.name === parent); }

  update(wrestler: Wrestler, match: Match): void {
    const revision = wrestler.stateRevision;
    const definition = this.get(wrestler.state);
    // Walk from the broadest superstate toward the leaf. A parent can provide
    // shared rules (for example, all moving states) and a leaf can specialize
    // them. If a parent transitions the wrestler, stop: the old leaf must not
    // continue executing after its state has changed.
    for (const parent of this.path(definition.id)) {
      parent.update?.(wrestler, match);
      if (wrestler.stateRevision !== revision) return;
    }
    definition.update(wrestler, match);
  }

  enterInitial(wrestler: Wrestler, match: Match): void {
    const revision = wrestler.stateRevision;
    for (const parent of this.path(wrestler.state)) {
      parent.enter?.(wrestler, match);
      if (wrestler.stateRevision !== revision) return;
    }
    this.get(wrestler.state).enter?.(wrestler, match);
  }

  /** Capture both halves before a pair mutation so all new states commit before enter hooks. */
  prepare(wrestler: Wrestler, next: StateId): { exit(match: Match): void; enter(match: Match): void } {
    const previous = this.get(wrestler.state);
    const target = this.get(next);
    if (previous.id === target.id) return { exit() {}, enter() {} };
    const oldPath = this.path(previous.id);
    const newPath = this.path(target.id);
    let common = 0;
    while (common < oldPath.length && common < newPath.length && oldPath[common] === newPath[common]) common++;
    return {
      exit: match => {
        previous.exit?.(wrestler, match);
        for (const parent of oldPath.slice(common).reverse()) parent.exit?.(wrestler, match);
      },
      enter: match => {
        const revision = wrestler.stateRevision;
        for (const parent of newPath.slice(common)) {
          parent.enter?.(wrestler, match);
          if (wrestler.stateRevision !== revision) return;
        }
        target.enter?.(wrestler, match);
      },
    };
  }

  private path(id: StateId): SuperstateDef[] {
    const result: SuperstateDef[] = [];
    let name: string | null = this.get(id).parent;
    // Build root-to-leaf order even though each node stores only its parent.
    // `prepare` uses the same path to find the lowest common ancestor and run
    // only the exit/enter hooks that actually changed.
    while (name !== null) {
      const parent: SuperstateDef = this.parents.get(name)!;
      result.unshift(parent);
      name = parent.parent;
    }
    return result;
  }
}
