import type { AnimationTiming, ResolvedMoveset } from "../../data/combat/types";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import { isGrabTarget } from "./frontLockup";
import { angleDifference, bearing } from "./geometry";
import type { RingGeometry } from "./geometry";
import { LOCATION } from "./location";
import type { PairPlacement } from "./pairedMoves";
import type { ContactSample } from "./standingCounters";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

export interface RunningGrappleSelection {
  readonly start: AttackMove;
  readonly move: AttackMove;
}

export interface RunningGrappleAttempt extends RunningGrappleSelection {
  readonly target: Wrestler;
  readonly timing: AnimationTiming;
  previous: ContactSample | null;
  contacted: boolean;
}

export interface RunningGrappleOptions {
  readonly geometry: RingGeometry;
  readonly timings: ReadonlyMap<number, AnimationTiming>;
  readonly reviewedPlacement: (receiverFile: number) => PairPlacement | null;
  readonly stage: (actor: Wrestler, selection: RunningGrappleSelection, tick: number, complete: (ready: boolean) => void) => void;
  readonly clearRun: (w: Wrestler) => void;
  readonly endingReady: (actorEnd: number, receiverEnd: number) => boolean;
}

export function runningGrappleSlot(actor: Wrestler, target: Wrestler): 104 | 105 {
  const from = actor.body!.pelvis, to = target.body!.pelvis;
  const approach = bearing({ x: to.x - from.x, z: to.z - from.z });
  return Math.abs(angleDifference(target.body!.yaw, approach + 180)) <= 90 ? 104 : 105;
}

export function isRunningGrappleTarget(actor: Wrestler, target: Wrestler): boolean {
  const body = actor.body, other = target.body;
  if (actor === target || !body?.available || !other?.animation || body.loc.bits !== other.loc.bits ||
    (body.loc.bits !== LOCATION.RING && body.loc.bits !== LOCATION.FLOOR) ||
    (body.loc.bits === LOCATION.FLOOR && (body.position.y !== 0 || other.position.y !== 0)) ||
    !isGrabTarget(target) || target.state === STATE.CORNER_STUCK) return false;
  return !(target.state === STATE.RUNNING || target.state === STATE.REBOUND) || (other.run.bits & 0x28) !== 0x28;
}

export function runningGrappleSelection(moveset: ResolvedMoveset, slot: 104 | 105, catalog: AttackCatalog): RunningGrappleSelection | null {
  const start = availableAttack(moveset, slot, catalog);
  if (!start) return null;
  const id = start.master.id;
  // The 20 running grapple families occupy base masters 3520 through 3710.
  if (id < 3520 || id > 3710 || id % 10 !== 0 || id !== start.master.familyBase) return null;
  const master = catalog.masters.get(id + 2);
  const record = master && catalog.records.get(master.record);
  if (!master || !record || master.familyBase !== id || master.noAnimation) return null;
  return { start, move: { slot, master, record } };
}

export function runningGrappleFiles({ start, move }: RunningGrappleSelection): readonly [number, number, number] {
  return [start.master.actorFile, move.master.actorFile, move.master.receiverFile];
}
