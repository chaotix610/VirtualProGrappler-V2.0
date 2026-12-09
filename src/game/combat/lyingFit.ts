import { multiplyQuaternion } from "./animation";
import type { PoseQuaternion } from "./animation";
import { DEGREES } from "./geometry";
import { endPosture } from "./reactionRules";
import type { EndPosture } from "./reactionRules";

export interface LyingCandidate {
  readonly file: number;
  readonly endCode: number;
}

type SampledCandidate = LyingCandidate & { readonly pelvis: PoseQuaternion | undefined };

export type LyingFit =
  | { readonly candidate: LyingCandidate; readonly yaw: number }
  | { readonly fallback: "source channels" | "upright source" | "candidate channels" };

function normalized(q: PoseQuaternion | undefined): PoseQuaternion | null {
  if (!q) return null;
  const norm = Math.hypot(...q);
  if (!Number.isFinite(norm) || norm < 1e-8) return null;
  return [q[0]/norm, q[1]/norm, q[2]/norm, q[3]/norm];
}

function dot(a: PoseQuaternion, b: PoseQuaternion): number {
  return a[0]*b[0] + a[1]*b[1] + a[2]*b[2] + a[3]*b[3];
}

// UNVERIFIED: BLEND-D9-CONTINUITY-TRIAGE.md §2.3 D9-D2
export function fitLyingPose(
  outgoing: PoseQuaternion | undefined, candidates: readonly SampledCandidate[], existing: EndPosture,
): LyingFit {
  const out = normalized(outgoing);
  if (!out) return { fallback: "source channels" };
  const [x, , z] = out;
  // Reserve the explicit fallback for a nearly vertical pelvis. The audited
  // open-flight landings include forward-canted poses at roughly 25–30°.
  if (1 - 2*(x*x + z*z) > Math.cos(20 * DEGREES)) return { fallback: "upright source" };

  const tolerance = 1e-8;
  let best: LyingFit = { fallback: "candidate channels" }, bestScore = -1, bestKeepsPosture = false;
  for (const candidate of candidates) {
    const input = normalized(candidate.pelvis);
    if (!input) continue;
    const a = dot(out, input), b = dot(out, multiplyQuaternion([0, 1, 0, 0], input));
    const score = Math.hypot(a, b);
    const posture = endPosture(candidate.endCode);
    const keepsPosture = posture.faceDown === existing.faceDown && posture.sitting === existing.sitting;
    if (score > bestScore + tolerance || (Math.abs(score - bestScore) <= tolerance && keepsPosture && !bestKeepsPosture)) {
      const turn = score <= tolerance ? 0 : 2*Math.atan2(b, a)/DEGREES;
      best = { candidate, yaw: ((turn + 540) % 360) - 180 };
      bestScore = score;
      bestKeepsPosture = keepsPosture;
    }
  }
  return best;
}
