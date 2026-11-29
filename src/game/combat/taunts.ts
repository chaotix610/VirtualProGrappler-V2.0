/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/taunts.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { ActiveMoveIdentity, MoveRecord } from "../../data/combat/types";
import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog } from "./attackSelection";
import type { CombatCondition } from "./condition";
import { rotate } from "./geometry";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import { endState } from "./reactionRules";
import type { CombatSpirit } from "./spirit";
import type { StateRegistry } from "./stateRegistry";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

export const KNEEL_FILE = 12168;
export const MOCK_TAUNT_WINDOW = 7;
export const MOCK_TAUNT_SLOTS = Object.freeze([227, 228, 229, 231] as const);

export interface StickVector {
  readonly x: number;
  readonly y: number;
}

export interface TauntInstance {
  owner: Wrestler;
  slot: number | null;
  master: number | null;
  file: number;
  record: MoveRecord | null;
  readonly initialStick: StickVector;
  readonly mockEligible: boolean;
  mocked: boolean;
}

export interface TauntOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly catalog: AttackCatalog;
  readonly spirit: CombatSpirit;
  readonly condition: CombatCondition;
  readonly inCorner: (w: Wrestler) => boolean;
  readonly afterUpdate?: (w: Wrestler, match: Match) => void;
}

/** nm-slot-map rows 227–229: quadrant of atan2(x, y) -> 0 up, 1 right, 2 down, 3 left. */
export function stickTauntQuadrant(x: number, y: number): 0 | 1 | 2 | 3 {
  if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) {
    throw new RangeError("Stick taunt quadrant requires a non-zero finite vector");
  }
  const degrees = Math.atan2(x, y) * 180 / Math.PI;
  return Math.floor(((degrees + 360 + 45) % 360) / 90) as 0 | 1 | 2 | 3;
}

/** MOVE-SYSTEM §8.4: angle >= 135 deg between initial and current stick vectors. */
export function isOppositeStickSwing(initial: StickVector, current: StickVector): boolean {
  const len0Sq = initial.x * initial.x + initial.y * initial.y;
  const len1Sq = current.x * current.x + current.y * current.y;
  if (len0Sq === 0 || len1Sq === 0) return false;
  const dot = initial.x * current.x + initial.y * current.y;
  return dot < 0 && 2 * dot * dot >= len0Sq * len1Sq;
}

export function isTaunting(w: Wrestler): boolean {
  return w.state === STATE.TAUNT || w.state === STATE.CORNER_TAUNT;
}

/** MOVE-SYSTEM §8.4: solo taunt states 27 and 28, kneel 12168, Special! activation and mock taunts. */
export class Taunts {
  private readonly active = new WeakMap<Wrestler, TauntInstance>();
  private readonly processedAt = new WeakMap<Wrestler, number>();

  constructor(private readonly options: TauntOptions) {
    for (const [id, name] of [[STATE.TAUNT, "taunt"], [STATE.CORNER_TAUNT, "corner taunt"]] as const) {
      options.states.define({
        id,
        name,
        parent: "Match.Taunting",
        enter: w => this.play(w),
        update: (w, m) => {
          this.update(w, m);
          options.afterUpdate?.(w, m);
        },
        exit: w => { this.active.delete(w); },
      });
    }
  }

  instance(w: Wrestler): TauntInstance | null {
    return this.active.get(w) ?? null;
  }

  activeMove(w: Wrestler): ActiveMoveIdentity | null {
    const instance = this.active.get(w);
    if (!instance) return null;
    const { owner, slot, master, record } = instance;
    return Object.freeze({
      slot, master, record: record?.id ?? null, owner: owner.index, ownerId: owner.profile?.id ?? null,
      nextSlot: slot === null ? null : owner.moveset?.continuations.get(slot) ?? null,
    });
  }

  /** State-1 corner contact handler (nm-slot-map row 232): D-pad into corner + stick tilted -> 28. */
  requestCorner(w: Wrestler, match: Match): boolean {
    if (w.state !== STATE.STANDING || w.engagement || !w.body || !w.pad.stick.tilted) return false;
    if (!(w.body.loc.bits & LOCATION.RING) || !this.options.inCorner(w)) return false;
    return this.startSlot(w, match, STATE.CORNER_TAUNT, 232, {
      step: 0,
      mockEligible: false,
      startsSpecialWhenFull: true,
      advanceFirstFrame: true,
    });
  }

  /** State-1 stick handler (MOVE-SYSTEM §8.4): 230 when full/Special!, 227/228/229, or kneel 12168. */
  requestStanding(w: Wrestler, match: Match): boolean {
    if (this.requestCorner(w, match)) return true;
    if (w.state !== STATE.STANDING || w.engagement || !w.body || !w.pad.stick.tilted) return false;
    if (!(w.body.loc.bits & LOCATION.RING)) return false;
    const spirit = this.options.spirit.snapshot(w);
    if (spirit.mode === "full" || spirit.mode === "special") {
      return this.startSlot(w, match, STATE.TAUNT, 230, {
        step: 0,
        mockEligible: false,
        startsSpecialWhenFull: true,
        advanceFirstFrame: true,
      });
    }
    const quadrant = stickTauntQuadrant(w.pad.stick.x, w.pad.stick.y);
    if (quadrant === 2) return this.startKneel(w, match, true);
    const slot = quadrant === 0 ? 227 : quadrant === 1 ? 229 : 228;
    return this.startSlot(w, match, STATE.TAUNT, slot, {
      step: 0,
      mockEligible: true,
      startsSpecialWhenFull: false,
      advanceFirstFrame: true,
    });
  }

  /** Getting-up stick handler from 78 or 79 (nm-slot-map row 231): enters 27 step 2. */
  requestGettingUp(w: Wrestler, match: Match): boolean {
    if ((w.state !== STATE.QUICK_RECOVERY && w.state !== STATE.GETTING_UP) || w.engagement || !w.body || !w.pad.stick.tilted) {
      return false;
    }
    return this.startSlot(w, match, STATE.TAUNT, 231, {
      step: 2,
      mockEligible: true,
      startsSpecialWhenFull: false,
      advanceFirstFrame: true,
    });
  }

  requestApron(w: Wrestler, match: Match): boolean {
    if (w.state !== STATE.STANDING || w.body?.loc.bits !== LOCATION.APRON) return false;
    return this.startSlot(w, match, STATE.TAUNT, 234, {
      startsSpecialWhenFull: true, advanceFirstFrame: true,
    });
  }

  startKneel(w: Wrestler, match: Match, advanceFirstFrame = false): boolean {
    if (match.wrestlers[w.index] !== w || !w.body || w.engagement) {
      throw new Error("A kneel requires an unpaired match member with a body");
    }
    this.options.clips.get(KNEEL_FILE);
    const instance: TauntInstance = {
      owner: w,
      slot: null,
      master: null,
      file: KNEEL_FILE,
      record: null,
      initialStick: { x: w.pad.stick.x, y: w.pad.stick.y },
      mockEligible: false,
      mocked: false,
    };
    const same = w.state === STATE.TAUNT;
    this.active.set(w, instance);
    match.setState(w, STATE.TAUNT, 0);
    if (same) this.play(w);
    if (advanceFirstFrame) this.update(w, match, false);
    return true;
  }

  startSlot(
    w: Wrestler,
    match: Match,
    state: 27 | 28,
    slot: number,
    config: {
      readonly step?: number;
      readonly mockEligible?: boolean;
      readonly startsSpecialWhenFull?: boolean;
      readonly advanceFirstFrame?: boolean;
    } = {},
  ): boolean {
    if (match.wrestlers[w.index] !== w || !w.body || w.engagement) {
      throw new Error("A solo taunt requires an unpaired match member with a body");
    }
    if (!w.moveset) throw new Error("A slot taunt requires a resolved moveset");
    const move = availableAttack(w.moveset, slot, this.options.catalog);
    if (!move) return false;
    this.options.clips.get(move.master.actorFile);
    if (config.startsSpecialWhenFull && this.options.spirit.snapshot(w).mode === "full") {
      this.options.spirit.startSpecial(w);
    }
    const instance: TauntInstance = {
      owner: w,
      slot,
      master: move.master.id,
      file: move.master.actorFile,
      record: move.record,
      initialStick: { x: w.pad.stick.x, y: w.pad.stick.y },
      mockEligible: config.mockEligible ?? false,
      mocked: false,
    };
    const same = w.state === state;
    this.active.set(w, instance);
    match.setState(w, state, config.step ?? 0);
    if (same) this.play(w);
    if (config.advanceFirstFrame) this.update(w, match, false);
    return true;
  }

  private play(w: Wrestler): void {
    const instance = this.active.get(w);
    if (!instance) throw new Error(`State ${w.state} requires a selected taunt`);
    w.body!.animation = new AnimationPlayer(this.options.clips.get(instance.file), false, true);
    w.frame = 0;
  }

  private update(w: Wrestler, match: Match, capturePrevious = true): void {
    if (this.processedAt.get(w) === match.tick) return;
    this.processedAt.set(w, match.tick);
    const instance = this.active.get(w);
    if (!instance) throw new Error(`State ${w.state} requires a selected taunt`);
    const b = w.body!;
    if (capturePrevious) {
      b.previousPosition = { ...b.position };
      b.previousYaw = b.yaw;
    }

    if (
      w.state === STATE.TAUNT
      && instance.mockEligible
      && !instance.mocked
      && w.frame < MOCK_TAUNT_WINDOW
      && w.pad.stick.tilted
      && isOppositeStickSwing(instance.initialStick, w.pad.stick)
    ) {
      this.tryMockTaunt(w, instance, match);
    }

    const player = b.animation!;
    const delta = rotate(player.advance(), b.yaw);
    b.position.x += delta.x;
    b.position.z += delta.z;
    w.frame = player.frame;

    if (player.done) {
      const record = instance.record;
      const next = instance.slot === 234 ? STATE.STANDING
        : record ? (record.noReturnToStance ? endState(player.clip.endCode) : STATE.BACK_TO_STANCE) : endState(player.clip.endCode);
      match.states.get(next);
      if (record) this.options.condition.completeTaunt(w, b.focus, record);
      b.yaw += player.clip.endTurn;
      b.loc.applyCode(player.clip.locationCode ?? 0, b.position);
      w.setEndPosture(player.clip.endCode);
      match.setState(w, next);
    }
  }

  private tryMockTaunt(w: Wrestler, instance: TauntInstance, match: Match): void {
    const focus = w.body?.focus;
    if (!focus?.moveset) return;
    const focusSpecial = this.options.spirit.snapshot(focus).special;
    const slot = focusSpecial ? 230 : MOCK_TAUNT_SLOTS[match.rng.draw() % MOCK_TAUNT_SLOTS.length];
    const move = availableAttack(focus.moveset, slot, this.options.catalog);
    if (!move) return;
    this.options.clips.get(move.master.actorFile);
    instance.owner = focus;
    instance.slot = slot;
    instance.master = move.master.id;
    instance.file = move.master.actorFile;
    instance.record = move.record;
    instance.mocked = true;
    this.play(w);
  }
}

