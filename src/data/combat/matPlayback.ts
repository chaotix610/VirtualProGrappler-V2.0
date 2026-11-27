import type { Engagement } from "@/game/combat/Engagement";
import { matApproach } from "@/game/combat/matSelectors";
import type { GroundGrappleSetup, MatReleasePlan, MatReleaseReason, PinCoverPlan, RolloverPlan } from "@/game/combat/mat";
import { STATE } from "@/game/combat/types";
import type { Wrestler } from "@/game/combat/Wrestler";
import { clipDefinition } from "./animations";

const pinEntries = [12256, 12266, 12276, 12286] as const;

function approach(actor: Wrestler, receiver: Wrestler, faceDown = receiver.posture.faceDown) {
  return matApproach(actor.body!.position, receiver.body!.position, receiver.body!.yaw, faceDown);
}

function playbackPair(actorFile: number, loop: boolean, rootMotion: boolean) {
  return {
    actor: { file: actorFile, loop, rootMotion },
    receiver: { file: actorFile + 1, loop, rootMotion },
  };
}

/** The target stays in its current pose while the attacker kneels. */
export function groundSetupPlayback(receiver: Wrestler): GroundGrappleSetup {
  const { sitting, faceDown } = receiver.posture;
  const file = sitting ? (faceDown ? 12227 : 12202) : (faceDown ? 12521 : 12520);
  return {
    actor: { file: 12168, loop: false, rootMotion: false },
    receiver: { file, loop: true, rootMotion: false },
  };
}

export function rolloverPlayback(actor: Wrestler, receiver: Wrestler): RolloverPlan | null {
  const base = receiver.posture.faceDown ? 12358 : 12366;
  const file = base + 2 * (approach(actor, receiver) - 1);
  const placement = clipDefinition(file + 1).placement;
  return placement ? { ...playbackPair(file, false, true), placement, anchorReceiver: true } : null;
}

export function pinCoverPlayback(actor: Wrestler, receiver: Wrestler, manual: boolean): PinCoverPlan | null {
  const entry = pinEntries[approach(actor, receiver, false) - 1];
  const hold = entry + 2;
  const placement = clipDefinition(hold + 1).placement;
  if (!placement) return null;
  return {
    ...playbackPair(hold, true, false),
    placement,
    ...(manual ? { entry: playbackPair(entry, false, false), anchorReceiver: true } : {}),
  };
}

export function matReleasePlayback(pair: Engagement, reason: MatReleaseReason): MatReleasePlan | null {
  if (pair.kind === "submission" && (reason === "escape" || reason === "ropeBreak")) {
    return { kind: "immediate", actorState: STATE.BACK_TO_STANCE, receiverState: STATE.LYING };
  }
  if (pair.actor.state !== STATE.PIN_ACTOR || reason === "escape") return null;
  const holdFile = pair.actor.body!.animation!.clip.file;
  const entry = pinEntries.find(file => file + 2 === holdFile);
  const kickOut = reason === "kickOut";
  const release = (entry ?? pinEntries[approach(pair.actor, pair.receiver, false) - 1]) + (kickOut ? 4 : 6);
  const placement = entry === undefined ? clipDefinition(release + 1).placement : null;
  return {
    kind: "clips",
    ...playbackPair(release, false, true),
    actorState: kickOut ? STATE.LYING : STATE.BACK_TO_STANCE,
    receiverState: STATE.LYING,
    ...(placement ? { placement, anchorReceiver: true } : {}),
  };
}
