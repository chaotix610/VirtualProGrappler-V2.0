/**
 * Detached winner presentation player. Teaching focus: one-shot slot-235 pose
 * playback anchored at the winner's final committed transform, isolated from
 * simulation updates, Spirit, RNG, and combat geometry.
 * File: src/ui/combat/matchWinnerPresentation.ts
 *
 * MATCH-DIRECTOR-SPEC §5 (DIR-D6).
 */
import { AnimationPlayer } from "@/game/combat/animation";
import type { AnimationClip, ClipLibrary } from "@/game/combat/animation";
import { availableAttack } from "@/game/combat/attackSelection";
import type { AttackCatalog } from "@/game/combat/attackSelection";
import { LOCATION } from "@/game/combat/location";
import { STATE } from "@/game/combat/types";
import { Wrestler } from "@/game/combat/Wrestler";

export const WINNER_TAUNT_SLOT = 235;

export interface WinnerPoseOverride {
  readonly wrestler: Wrestler;
  readonly alpha: number;
}

/**
 * Resolve slot 235 for a winner and verify that its loaded clip carries pose
 * channels before entering `ending`.
 */
export function resolveWinnerTauntClip(
  winner: Wrestler,
  clips: ClipLibrary,
  catalog: AttackCatalog,
): AnimationClip | null {
  if (!winner.moveset) return null;
  const move = availableAttack(winner.moveset, WINNER_TAUNT_SLOT, catalog);
  if (!move) return null;
  try {
    const clip = clips.get(move.master.actorFile);
    if (!clip || clip.length < 1 || !clip.frames.length || !clip.localChannels?.length) return null;
    return clip;
  } catch {
    return null;
  }
}

/**
 * Plays slot 235 once on a detached Wrestler/Body copy anchored at the
 * winner's final committed position and yaw. Never mutates simulation state.
 */
export class MatchWinnerPresentation {
  readonly winnerIndex: number;
  readonly clip: AnimationClip;
  readonly detached: Wrestler;
  private readonly player: AnimationPlayer;
  private steps = 0;
  private finished = false;

  constructor(winner: Wrestler, clip: AnimationClip) {
    const body = winner.body;
    if (!body) throw new Error("Winner presentation requires a committed wrestler body");
    this.winnerIndex = winner.index;
    this.clip = clip;
    this.detached = new Wrestler(winner.index, {
      state: STATE.STANDING,
      body: {
        position: { ...body.position },
        yaw: body.yaw,
        speed: body.speed,
        movementStyle: body.movementStyle,
      },
    });
    // Anchor at the final position/yaw without applying root travel to combat geometry.
    this.player = new AnimationPlayer(clip, false, false);
    this.detached.body!.focus = body.focus;
    this.detached.body!.animation = this.player;
    this.detached.frame = 0;
    this.detached.body!.commitPose(true);
  }

  get done(): boolean { return this.finished; }
  get elapsed(): number { return this.steps; }
  get duration(): number { return this.clip.length; }

  /** Advance one 30 Hz presentation step on the detached player. Returns true once settled. */
  step(): boolean {
    if (this.finished) return true;
    this.player.advance();
    this.steps++;
    this.detached.frame = this.player.frame;
    this.detached.body!.commitPose(false);
    if (this.player.done || this.steps >= this.clip.length) {
      this.finished = true;
    }
    return this.finished;
  }

  /** Build the per-slot override map consumed by `MatchArenaScene.render`. */
  overrideMap(alpha: number): ReadonlyMap<number, WinnerPoseOverride> {
    return new Map([[this.winnerIndex, Object.freeze({
      wrestler: this.detached,
      alpha: this.finished ? 1 : Math.max(0, Math.min(1, alpha)),
    })]]);
  }
}

/**
 * Create a detached winner presentation only when the winner is free,
 * standing on the ring surface, and has a verified slot-235 clip with channels.
 */
export function createWinnerPresentation(
  winner: Wrestler | null | undefined,
  clips: ClipLibrary,
  catalog: AttackCatalog,
): MatchWinnerPresentation | null {
  if (!winner?.body || winner.engagement || winner.state !== STATE.STANDING || winner.body.loc.bits !== LOCATION.RING) {
    return null;
  }
  const clip = resolveWinnerTauntClip(winner, clips, catalog);
  return clip ? new MatchWinnerPresentation(winner, clip) : null;
}
