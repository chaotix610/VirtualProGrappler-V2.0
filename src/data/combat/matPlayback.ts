import type { Engagement } from "@/game/combat/Engagement";
import { matApproach } from "@/game/combat/matSelectors";
import type { GroundGrappleSetup, MatPlayback, MatReleasePlan, MatReleaseReason, PinCoverPlan, RolloverPlan } from "@/game/combat/mat";
import type { PairPlacement } from "@/game/combat/pairedMoves";
import { lyingPoseFile } from "@/game/combat/reactionRules";
import { STATE } from "@/game/combat/types";
import type { Wrestler } from "@/game/combat/Wrestler";
import { clipDefinition } from "./animations";

const pinEntries = [12256, 12266, 12276, 12286] as const;

export const canonicalLyingCandidates = [
  { file: 12520, endCode: 46 },
  { file: 12521, endCode: 47 },
  { file: 12202, endCode: 44 },
  { file: 12227, endCode: 45 },
] as const;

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
  const pose = receiver.body?.animation, currentFile = lyingPoseFile(receiver.lastEndCode ?? -1);
  const fallback = sitting ? (faceDown ? 12227 : 12202) : (faceDown ? 12521 : 12520);
  const file = pose?.loop && pose.clip.file === currentFile ? currentFile : fallback;
  return {
    actor: { file: 12168, loop: false, rootMotion: false },
    receiver: { file, loop: true, rootMotion: false },
  };
}

export function rolloverPlayback(actor: Wrestler, receiver: Wrestler): RolloverPlan | null {
  const { faceDown, sitting } = receiver.posture;
  const base = faceDown ? 12358 : 12366;
  const file = base + 2 * (approach(actor, receiver) - 1);
  const placement = clipDefinition(file + 1).placement;
  if (!placement) return null;
  return {
    ...playbackPair(file, false, true),
    placement,
    anchorReceiver: true,
    // The rollover pairs begin flat. The existing mat transitions lower either raised pose in place.
    ...(sitting && {
      entry: {
        actor: { file: 12168, loop: false, rootMotion: false },
        receiver: { file: faceDown ? 12229 : 12204, loop: false, rootMotion: true },
      },
    }),
  };
}

/**
 * One ground drag: entry, then the loop replayed as a one-shot each cycle (chained so the cycle's
 * travel carries), then the let-go. Clearances are game units (centimetres).
 */
export interface GroundDragPlaybackPlan {
  readonly entry: { readonly actor: MatPlayback; readonly receiver: MatPlayback };
  readonly loop: { readonly actor: MatPlayback; readonly receiver: MatPlayback };
  readonly letGo: { readonly actor: MatPlayback; readonly receiver: MatPlayback };
  readonly placement: PairPlacement;
  readonly anchorReceiver: boolean;
  /** Room needed behind the actor root for entry plus let-go; refuse the entry below it. */
  readonly entryClearance: number;
  /** Room needed behind the actor root for one more cycle plus let-go; let go instead below it. */
  readonly lookAheadClearance: number;
  /** Lateral half-width the pair occupies across the drag. */
  readonly lateralHalfWidth: number;
}

interface GroundDragGroup {
  readonly faceDown: boolean;
  readonly atHead: boolean;
  readonly entry: number;
  readonly entryClearance: number;
  readonly lookAheadClearance: number;
  readonly lateralHalfWidth: number;
}

// UNVERIFIED: continuity-and-mat-gaps-packet MATREC-D1 (identified by motion). Entry actor file by
// receiver (faceDown, atHead); loop = entry + 2, let-go = entry + 4, receiver = actor + 1.
// Clearances are the packet's measured wall-sphere distances (metres × 100) for the MATREC-D5
// look-ahead rule (VPG design).
const groundDragGroups: readonly GroundDragGroup[] = [
  { faceDown: false, atHead: true, entry: 12326, entryClearance: 16.4, lookAheadClearance: 78.4, lateralHalfWidth: 92.8 },
  { faceDown: false, atHead: false, entry: 12334, entryClearance: 14.9, lookAheadClearance: 65.4, lateralHalfWidth: 89.9 },
  { faceDown: true, atHead: true, entry: 12342, entryClearance: 16.4, lookAheadClearance: 79.4, lateralHalfWidth: 87.8 },
  { faceDown: true, atHead: false, entry: 12350, entryClearance: 14.9, lookAheadClearance: 76.4, lateralHalfWidth: 86.5 },
];

/** Ground drag playback for a receiver lying face up or face down, gripped at the head or the feet. */
export function groundDragPlayback(_actor: Wrestler, receiver: Wrestler, atHead: boolean): GroundDragPlaybackPlan {
  const { faceDown } = receiver.posture;
  const group = groundDragGroups.find(entry => entry.faceDown === faceDown && entry.atHead === atHead)!;
  // MATREC-D2: the hypothesis placement is the same on all three receiver clips; the entry's anchors the pair.
  const placement = clipDefinition(group.entry + 1).placement;
  if (!placement) throw new Error(`Ground drag receiver ${group.entry + 1} lacks its catalog placement`);
  return {
    entry: playbackPair(group.entry, false, true),
    loop: playbackPair(group.entry + 2, false, true),
    letGo: playbackPair(group.entry + 4, false, true),
    placement,
    anchorReceiver: true,
    entryClearance: group.entryClearance,
    lookAheadClearance: group.lookAheadClearance,
    lateralHalfWidth: group.lateralHalfWidth,
  };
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

/**
 * VPG design: DIVES-AND-PINS-SPEC DV-D7. An endsInPin dive's auto-pin: approach 2 (12266 family). The entry is the
 * diver's cover A+1 and the receiver's 12267, both one-shot without root motion; the receiver is anchored and the
 * diver glides over 6 entry updates to the cover placement, then the hold 12268 / 12269 re-aligns the pair.
 */
export function divePinPlayback(cover: number, coverPlacement: PairPlacement): PinCoverPlan | null {
  const placement = clipDefinition(12269).placement;
  if (!placement || !coverPlacement) return null;
  return {
    ...playbackPair(12268, true, false),
    placement,
    anchorReceiver: true,
    entry: {
      actor: { file: cover, loop: false, rootMotion: false },
      receiver: { file: 12267, loop: false, rootMotion: false },
    },
    entryPlacement: coverPlacement,
    entryGlide: 6,
  };
}

function immediateRelease(): MatReleasePlan {
  return { kind: "immediate", actorState: STATE.BACK_TO_STANCE, receiverState: STATE.LYING };
}

function releasePlan(pair: Engagement, reason: MatReleaseReason, directed: boolean): MatReleasePlan | null {
  if (pair.kind === "submission" && (reason === "escape" || reason === "ropeBreak" || (directed && reason === "release"))) {
    return immediateRelease();
  }
  // VPG design: MATCH-DIRECTOR-SPEC DIR-D1. A directed 74/75 hold has no release clip.
  if (directed && pair.actor.state === STATE.PIN_HOLD_ACTOR && reason !== "escape") return immediateRelease();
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

/** Undirected release playback: the selector every caller outside a directed match uses. */
export function matReleasePlayback(pair: Engagement, reason: MatReleaseReason): MatReleasePlan | null {
  return releasePlan(pair, reason, false);
}

/**
 * Directed-match release playback (DIR-D1). As matReleasePlayback, plus an immediate 48/49 release
 * for a 74/75 pin-type hold on kick-out, rope break or rules-disabled release, and for a
 * submission on rules-disabled release.
 */
export function directedMatReleasePlayback(pair: Engagement, reason: MatReleaseReason): MatReleasePlan | null {
  return releasePlan(pair, reason, true);
}
