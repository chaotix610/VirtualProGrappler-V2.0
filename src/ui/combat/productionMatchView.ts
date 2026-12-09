/**
 * Production Singles presentation helpers (MODE-D8, MODE-D9, SAVE-D6, SAVE-D8).
 * File: src/ui/combat/productionMatchView.ts
 *
 * Pure projections shared by `ProductionMatch.vue`, its pause and result
 * dialogs and their tests: player-facing result labels with slot prefixes for
 * mirrors, the S5-alpha commit request built from a committed result, the
 * save-status state machine and sanitized recovery and save-failure copy.
 * Nothing here touches the DOM, Babylon or the save coordinator.
 */
import { isMatchCommitEligible } from "@/data/save/progress";
import type { MatchCompletionCommitRequest, MatchParticipantRecord } from "@/data/save/progress";
import type { DrawReason, MatchFinish } from "@/game/combat/director/types";
import type { MatchCameraMode } from "@/renderer/matchArenaPresets";
import type { MatchRecovery, MatchResult, MatchResultCommitEvent } from "./matchSession";
import type { ResolvedSinglesLaunch } from "./singlesSetup";

export const FINISH_LABELS: Readonly<Record<MatchFinish, string>> = Object.freeze({
  pinfall: "Pinfall",
  submission: "Submission",
  ko: "KO",
  count_out: "Count-out",
  time_limit: "Time limit",
});

export const DRAW_LABELS: Readonly<Record<DrawReason, string>> = Object.freeze({
  double_ko: "Double KO",
  double_count_out: "Double count-out",
  time_limit: "Time limit draw",
});

export const CAMERA_CHOICES: readonly { readonly value: MatchCameraMode; readonly label: string }[] = Object.freeze([
  { value: "default", label: "Default" },
  { value: "stageWide", label: "Stage Wide" },
  { value: "highAngle", label: "High Angle" },
] as const);

/** S5-alpha result persistence as the result screen shows it. */
export type MatchSaveState = "idle" | "saving" | "saved" | "temporary" | "failed" | "skipped";

export const SAVE_MESSAGES = Object.freeze({
  saving: "Saving match result…",
  saved: "Match result saved.",
  temporary: "Saved for this temporary session — download a backup from Save Data to keep your progress.",
  skipped: "Spectated CPU vs. CPU matches are not recorded in Exhibition stats.",
} as const);

/** `P1 · STEVE AUSTIN`: the slot prefix disambiguates mirror matches. */
export function slotLabel(index: number, name: string | null): string {
  return `P${index + 1} · ${name ?? "Unknown"}`;
}

export interface MatchResultView {
  readonly decisive: boolean;
  readonly winner: string | null;
  readonly loser: string | null;
  readonly drawReason: string | null;
  readonly finish: string;
  readonly elapsed: string;
}

export function projectResultView(result: MatchResult): MatchResultView {
  const decisive = result.winner !== null && result.loser !== null;
  return Object.freeze({
    decisive,
    winner: decisive ? slotLabel(result.winner!, result.winnerName) : null,
    loser: decisive ? slotLabel(result.loser!, result.loserName) : null,
    drawReason: decisive ? null : result.drawReason ? DRAW_LABELS[result.drawReason] : "Draw",
    finish: FINISH_LABELS[result.kind] ?? "Match end",
    elapsed: result.clock,
  });
}

/**
 * The exact S5-alpha request for one committed result, or null when this
 * launch cannot be recorded (no originating save, or a result from a
 * different launch). Retain the returned object across Retry Saving so the
 * same `runId` deduplicates.
 */
export function buildMatchCommitRequest(
  launch: ResolvedSinglesLaunch, event: MatchResultCommitEvent, completedAt: string,
): MatchCompletionCommitRequest | null {
  const saveId = event.originSaveId;
  if (!saveId || event.arenaKey !== launch.arenaKey) return null;
  const participant = (slot: 0 | 1): MatchParticipantRecord => {
    const writer = launch.writers[slot];
    const wrestler = launch.participants[slot];
    return Object.freeze({
      slot,
      wrestlerId: event.participantIds[slot],
      wrestlerSource: wrestler.wrestlerSource === "user" ? "user" : "bundled",
      displayName: wrestler.displayName,
      control: writer.kind === "human" ? "human" : "cpu",
      cpuDifficulty: writer.kind === "cpu" ? writer.difficulty : null,
    });
  };
  const result = event.result;
  const rules = event.rules;
  return Object.freeze({
    saveId,
    runId: event.runId,
    mode: "exhibition_singles",
    completedAt,
    arenaId: launch.arenaId,
    arenaDisplayName: launch.arenaDisplayName,
    participants: Object.freeze([participant(0), participant(1)] as const),
    rules: Object.freeze({
      pinfall: rules.pinfall, submission: rules.submission,
      countOut: Object.freeze({ enabled: rules.countOut.enabled, limit: rules.countOut.limit }),
      ko: rules.ko, timeLimitMinutes: rules.timeLimitMinutes, ropeBreak: rules.ropeBreak,
    }),
    result: Object.freeze({
      kind: result.kind, winner: result.winner, loser: result.loser, drawReason: result.drawReason,
      tick: result.tick, elapsedActiveTicks: result.elapsedActiveTicks,
    }),
    phase: "ending",
    halt: null,
  });
}

/** SAVE-D6: CPU vs. CPU watch matches and invalid requests are never submitted. */
export function matchCommitEligible(request: MatchCompletionCommitRequest | null): request is MatchCompletionCommitRequest {
  if (!request) return false;
  return isMatchCommitEligible({
    phase: request.phase, halt: request.halt, rules: request.rules, result: request.result,
    participants: request.participants,
  });
}

/** What the result screen says when a write fails; never raw storage or validation text. */
export function saveFailureMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  const text = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (name === "QuotaExceededError" || /quota|not enough browser storage/i.test(text)) {
    return "Browser storage is full. Free space in Options → Save Data, then retry.";
  }
  if (/no longer exists/i.test(text)) {
    return "The save selected for this match no longer exists. Your other saves are unchanged.";
  }
  if (/closed|reconnect|invalidated/i.test(text)) {
    return "Local storage closed during the match. Retry, or download a backup from Save Data.";
  }
  return "The match result could not be saved. Retry, or download a backup from Save Data.";
}

const UNSAFE_TEXT = /[\\/]|\.(?:glb|json|png|jpe?g|csv|ts|js)\b|\bat\s+\S+\s*\(|Error:|user-image:|blob:|https?:|\bclip\b|\bstate\b|\b0x[0-9a-f]+\b|\{|\}/i;

/** A short player-facing line, or `fallback` when `text` could leak paths, IDs or exception detail. */
export function sanitizePlayerMessage(text: unknown, fallback: string): string {
  if (typeof text !== "string") return fallback;
  const line = text.trim();
  if (!line || line.length > 240 || line.includes("\n") || UNSAFE_TEXT.test(line)) return fallback;
  return line;
}

export interface RecoveryView {
  readonly title: "Match unavailable" | "Match interrupted";
  readonly message: string;
  readonly canRematch: boolean;
}

/** The session's recovery, re-sanitized at the presentation boundary. */
export function recoveryView(recovery: MatchRecovery): RecoveryView {
  const fallback = recovery.kind === "unavailable" ? "The match could not be loaded." : "The match could not continue.";
  return Object.freeze({
    title: recovery.kind === "unavailable" ? "Match unavailable" : "Match interrupted",
    message: sanitizePlayerMessage(recovery.message, fallback),
    canRematch: recovery.canRematch,
  });
}
