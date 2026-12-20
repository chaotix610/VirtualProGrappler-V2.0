import type { AnimationTiming, ResolvedMoveset } from "../../data/combat/types";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import { BODY_RADIUS } from "./collision";
import { grabContacts, GRAB_PELVIS_CAP, isGrabTarget } from "./frontLockup";
import { angleDifference, bearing, distance, heading } from "./geometry";
import type { RingGeometry, Vec2 } from "./geometry";
import { LOCATION } from "./location";
import { attackEnding } from "./moveEndings";
import type { PairPlacement } from "./pairedMoves";
import { lyingPoseFile } from "./reactionRules";
import type { ContactSample } from "./standingCounters";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

export interface RunningGrappleSelection {
  readonly slot: 104 | 105;
  readonly start: AttackMove;
  readonly move: AttackMove;
}

export interface RunningGrappleAttempt extends RunningGrappleSelection {
  readonly target: Wrestler;
  readonly timing: AnimationTiming;
  readonly atContact: boolean;
  previous: ContactSample | null;
  contacted: boolean;
}

export interface RunningGrappleOptions {
  readonly geometry: RingGeometry;
  readonly timings: ReadonlyMap<number, AnimationTiming>;
  readonly reviewedPlacement: (receiverFile: number) => PairPlacement | null;
  readonly stage: (actor: Wrestler, selection: RunningGrappleSelection, tick: number, complete: (ready: boolean) => void) => void;
  readonly clearRun: (w: Wrestler) => void;
  readonly runStep: (w: Wrestler) => number;
  readonly endingReady: (files: readonly [number, number]) => boolean;
  readonly allowed?: RunningGrappleAllowed;
}

export type RunningGrappleAllowed = (w: Wrestler, slot: 104 | 105) => boolean;
export const humanRunningGrappleOnly: RunningGrappleAllowed = w => w.control.kind === "human";

export function runningGrappleSlot(actor: Wrestler, target: Wrestler): 104 | 105 {
  return runningGrappleSlotFor(actor.body!.pelvis, target.body!.pelvis, target.body!.yaw);
}

export function runningGrappleSlotFor(from: Vec2, to: Vec2, targetYaw: number): 104 | 105 {
  const approach = bearing({ x: to.x - from.x, z: to.z - from.z });
  return Math.abs(angleDifference(targetYaw, approach + 180)) <= 90 ? 104 : 105;
}

/** RGP-D8/D9: a supported release and the startup pose clips for both wrestlers. */
export function runningGrappleRecoveryFiles(moveset: ResolvedMoveset, move: AttackMove, actorEnd: number,
  receiverEnd: number, catalog: AttackCatalog): readonly [number, number] | null {
  const lyingActor = lyingPoseFile(actorEnd);
  const actorFile = actorEnd === 2 ? 12157 : actorEnd === 1 || actorEnd === 13 ? 12519 : lyingActor;
  const receiverFile = lyingPoseFile(receiverEnd);
  if (actorFile === undefined || receiverFile === undefined) return null;
  const end = attackEnding(moveset, move, actorEnd, receiverEnd, catalog);
  return end.kind === "release" && end.receiverState === STATE.LYING &&
    end.actorState === (lyingActor === undefined ? STATE.BACK_TO_STANCE : STATE.LYING) ? [actorFile, receiverFile] : null;
}

export function isRunningGrappleTarget(actor: Wrestler, target: Wrestler): boolean {
  const body = actor.body, other = target.body;
  if (actor === target || !body?.available || !other?.animation || body.loc.bits !== other.loc.bits ||
    (body.loc.bits !== LOCATION.RING && body.loc.bits !== LOCATION.FLOOR) ||
    (body.loc.bits === LOCATION.FLOOR && (body.position.y !== 0 || other.position.y !== 0)) ||
    !isGrabTarget(target) || target.state === STATE.CORNER_STUCK) return false;
  return !(target.state === STATE.RUNNING || target.state === STATE.REBOUND) || (other.run.bits & 0x28) !== 0x28;
}

/** A press may catch current reach or the body contact from this update's run step. */
export function runningGrappleContact(actor: Wrestler, target: Wrestler, step: number, geometry: RingGeometry): boolean {
  const body = actor.body!, from = body.pelvis, to = target.body!.pelvis;
  const offset = { x: to.x - from.x, z: to.z - from.z };
  if (Math.abs(angleDifference(bearing(offset), body.yaw)) > 80 || distance(from, to) > GRAB_PELVIS_CAP) return false;
  if (grabContacts(actor, [target], geometry)?.length) return true;
  const forward = heading(body.yaw);
  const travel = Math.max(0, Math.min(step, offset.x * forward.x + offset.z * forward.z));
  return Math.hypot(offset.x - forward.x * travel, offset.z - forward.z * travel) <= 2 * BODY_RADIUS;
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
  return { slot, start, move: { slot, master, record } };
}

export function runningGrappleFiles({ start, move }: RunningGrappleSelection): readonly [number, number, number] {
  return [start.master.actorFile, move.master.actorFile, move.master.receiverFile];
}
