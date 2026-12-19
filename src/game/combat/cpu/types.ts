/**
 * CPU controller contract types. Teaching focus: the CPU sees frozen, public
 * facts and answers with ordinary N64 pad words, exactly like a person.
 * File: src/game/combat/cpu/types.ts
 *
 * CPU-SPEC M10-01–M10-05 (CPU-D1–D8). Plain TypeScript: no engine object,
 * callback, pad history, RNG or hidden timer ever reaches the policy.
 */
import type { PadSnapshot } from "../input/inputWords";

export type CpuDifficulty = "easy" | "normal" | "hard";

/** M10-05: VPG policy values in 30 Hz updates or per-thousand probabilities. */
export interface CpuPreset {
  readonly difficulty: CpuDifficulty;
  /** Free decision cadence (updates). */
  readonly decisionCadence: number;
  /** Minimum observation-to-response delay (updates). */
  readonly reactionDelay: number;
  /** Guard / running evade attempt (‰). */
  readonly guardEvade: number;
  /** Timed counter / reversal attempt (‰). */
  readonly timedCounter: number;
  /** Strong preference when weak and strong are legal (‰). */
  readonly strongPreference: number;
  /** Grapple preference when grapple and strike are legal (‰). */
  readonly grapplePreference: number;
  /** Voluntary run preference on a legal open approach (‰). */
  readonly runPreference: number;
  /** Mash interval in 49/50/51/52, pins and submissions (updates, at least 3). */
  readonly mashInterval: number;
  /** Safe taunt opportunity (‰). */
  readonly tauntOpportunity: number;
  /** Full activation / certified Special! pick when eligible (‰). */
  readonly specialPreference: number;
  /** Once-per-run running grapple chance (‰). */
  readonly runningGrapple: number;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D3. Chance (‰) per voluntary run at a lying foe to throw 98 vs run through / hurdle 159. */
  readonly runningGroundStrike: number;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D5. Base chance (‰) to pick up (56/57) a lying foe when off cooldown. */
  readonly pickUpOpportunity: number;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D7. Chance (‰) per knockdown to roll away (153) from a close standing foe when enabled. */
  readonly matRollOpportunity: number;
}

export type SurfaceView = "ring" | "apron" | "floor" | "turnbuckle" | "other";
export type SpiritModeView = "empty" | "normal" | "full" | "special";
export type CardinalDirection = "none" | "up" | "down" | "left" | "right";
export type LockupVariant = "front" | "back" | "corner" | "backCorner" | "apron";

export interface Point3 { readonly x: number; readonly y: number; readonly z: number }
export interface PostureView { readonly lying: boolean; readonly faceDown: boolean; readonly sitting: boolean }

/** M10-03: public visible phases. A pending 34/80 selection reads as `stance`. */
export type VisiblePhase =
  | "stance" | "walk" | "run" | "attack" | "grab" | "paired" | "reaction" | "stunned" | "down"
  | "recovery" | "transit" | "climb" | "perch" | "taunt" | "guard" | "other";

/** What a member visibly does now, as copied by the adapter (no strength, slot or contact data). */
export interface VisibleFacts {
  /** Visible leaf (state 1 while a 34/80 choice is unresolved). */
  readonly actionId: number;
  readonly phase: VisiblePhase;
  /** True while the member's committed displacement closes on the observer. */
  readonly approaching: boolean;
  /** Run kind once observable; null when not running. */
  readonly running: "voluntary" | "whipped" | null;
  /** Observation identity: changes on any visible state, pair or pose change. */
  readonly key: string;
}

/** One visible wrestler as the adapter copies it. */
export interface MemberFacts {
  readonly index: number;
  readonly available: boolean;
  /** Available and out of a protected transition. Individual attacks still have their own target rules. */
  readonly attackable: boolean;
  /** Live target eligibility, including a grab attempt still shown as stance. */
  readonly runningGrappleTarget?: boolean;
  readonly position: Point3;
  readonly pelvis: Point3;
  readonly head: Point3 | null;
  readonly feet: Point3 | null;
  readonly yaw: number;
  readonly surface: SurfaceView;
  readonly baseSide: number;
  readonly touchedWalls: readonly number[];
  readonly leaf: number;
  readonly posture: PostureView;
  /** Observed corner, front or back stance pose (state 24 or a corner/back pair variant). */
  readonly cornerPose: boolean;
  readonly health: number;
  readonly maxHealth: number;
  readonly bleeding: boolean;
  readonly ko: boolean;
  readonly spirit: number;
  readonly spiritMode: SpiritModeView;
  readonly visible: VisibleFacts;
}

export type EngagementPhase =
  | "positioning" | "picking" | "releasing" | "setup" | "decision" | "dragging" | "executing"
  | "entry" | "hold" | "release" | "defeat" | "move" | "other";

export interface EngagementFacts {
  /** Opaque per-pair identity assigned by the adapter. */
  readonly id: number;
  readonly kind: string;
  readonly actorIndex: number;
  readonly receiverIndex: number;
  readonly phase: EngagementPhase;
  /** Visible anchored ring corner c0..c3 during a corner lock-up; null for non-corner / rope-lean holds. */
  readonly corner?: number | null;
  readonly variant: {
    readonly front: boolean;
    readonly back: boolean;
    readonly corner: boolean;
    readonly apron: boolean;
    readonly strong: boolean;
  };
  /** Recorded public Special! at grab entry, own actor pairs only. */
  readonly specialAtGrab: boolean | null;
  /** 69/73/75 receiver holds only: the hold's public kind. */
  readonly holdKind: "cover" | "pinHold" | "submission" | null;
  /** Submission record flag `no_crawl_to_the_ropes` (73 only). */
  readonly noCrawl: boolean | null;
}

/** The Director's published official timing; null in the Sandbox. */
export interface DirectorTimingView {
  readonly clockTicks: number;
  readonly pinCount: 0 | 1 | 2 | 3;
  /** A shared count-out is running (sequence ticks above 0). */
  readonly countOutActive: boolean;
  readonly countOutCount: number;
  readonly outside: readonly [boolean, boolean];
}

/** Own movement affordances (copied locomotion query). */
export interface AffordanceFacts {
  readonly contacts: readonly { readonly id: number; readonly side: number; readonly normal: { readonly x: number; readonly z: number };
    readonly transit: 110 | 111 | "step" | "table" | null }[];
  readonly corner: number | null;
  readonly apron: { readonly side: number; readonly along: number; readonly limit: number; readonly nearStep: boolean } | null;
  readonly committed: boolean;
}

/** Everything one CPU turn may read, before observation ages are assigned. */
export interface PerceptionFacts {
  readonly tick: number;
  readonly selfIndex: number;
  readonly focusIndex: number | null;
  readonly self: MemberFacts;
  readonly focus: MemberFacts | null;
  readonly engagement: EngagementFacts | null;
  readonly director: DirectorTimingView | null;
  readonly affordances: AffordanceFacts | null;
}

export interface MemberView extends Omit<MemberFacts, "visible"> {}

export interface SpacingView {
  /** Horizontal pelvis distance. */
  readonly distance: number;
  /** World bearing from self to focus (degrees, 0 = +z). */
  readonly bearing: number;
  /** Signed bearing minus own yaw (degrees, −180..180). */
  readonly facingError: number;
  /** Focus yaw minus own yaw (degrees, −180..180). */
  readonly relativeHeading: number;
  /** Which side of the focus self stands on. */
  readonly facingSide: "front" | "back" | "left" | "right";
  readonly sameSurface: boolean;
  readonly sameRopeSector: boolean;
}

export interface VisibleActionView {
  readonly index: number;
  readonly actionId: number;
  readonly phase: VisiblePhase;
  /** Updates since this observation token was first seen (0 on first sight). */
  readonly age: number;
  readonly approaching: boolean;
  readonly running: "voluntary" | "whipped" | null;
  readonly token: number;
  readonly firstVisibleTick: number;
}

export interface EngagementView extends Omit<EngagementFacts, "specialAtGrab"> {
  readonly role: "actor" | "receiver";
  readonly specialAtGrab: boolean | null;
}

export interface TimingView {
  /** Updates since self's current visible observation began. */
  readonly selfAge: number;
  /** Updates since focus's current visible observation began, or null. */
  readonly focusAge: number | null;
  /** Updates since the current pair phase was first observed, or null. */
  readonly pairAge: number | null;
  readonly director: DirectorTimingView | null;
}

export type ActionClass =
  | "taunt" | "strike" | "grapple" | "ground" | "groundStrike" | "runningGroundStrike" | "pickUp" | "stepOver"
  | "matRoll" | "rollover" | "run" | "runningStrike" | "runningGrapple" | "evade" | "guard"
  | "grappleBlock" | "counter" | "pick" | "special" | "release" | "mash" | "transit";

/** A pad recipe. Directions are D-pad bits kept through the release sample. */
export interface GestureSpec {
  /** tap: 1 edge + release; hold: 8 down samples + release; stick/combo: tilt (+button) + centered release; rTap: neutral, R, neutral. */
  readonly kind: "tap" | "hold" | "stick" | "combo" | "rTap";
  readonly button: number;
  readonly direction: number;
  /** Extra held bits for supported directional/perch holds (e.g. C-Down). */
  readonly extra: number;
  readonly stick: { readonly x: number; readonly y: number };
  /** Hold length for `hold` gestures (8, or up to 5 for a guard). */
  readonly samples: number;
  /** Leading neutral samples to flush `recent` before an incompatible pick. */
  readonly lead: number;
}

/** M10-03 `actions`: one legal, certified gesture for the current context. */
export interface CpuAction {
  readonly id: string;
  readonly cls: ActionClass;
  readonly strength: "weak" | "strong" | null;
  readonly gesture: GestureSpec;
  /** Resolved candidate slots (or destination states for transits/options). */
  readonly branches: readonly number[];
  /** Which certificate entry admitted it. */
  readonly certificate: string;
  /** Leaves that count as progress while the gesture is unresolved. */
  readonly progress: readonly number[];
}

/** M10-03: frozen per-turn perception. */
export interface CpuPerception {
  readonly tick: number;
  readonly selfIndex: number;
  readonly focusIndex: number | null;
  readonly self: MemberView;
  readonly focus: MemberView | null;
  readonly spacing: SpacingView | null;
  readonly visibleAction: { readonly self: VisibleActionView; readonly focus: VisibleActionView | null };
  readonly engagement: EngagementView | null;
  readonly timing: TimingView;
  readonly affordances: AffordanceFacts | null;
  readonly actions: readonly CpuAction[];
}

export interface CertifiedStrike {
  readonly strength: "weak" | "strong";
  readonly direction: CardinalDirection;
  readonly branches: readonly number[];
}

export interface CertifiedLockupPick {
  readonly variant: LockupVariant;
  readonly strong: boolean;
  readonly special: boolean;
  /** True when the actor stands on the apron (apron-to-ring lock-up). */
  readonly apronActor: boolean;
  readonly button: number;
  readonly direction: Exclude<CardinalDirection, "right">;
  /** Resolved move slot, or null for an option (front whip). */
  readonly slot: number | null;
  /** Option destination states (front or front-corner whip 11/12). */
  readonly option: readonly [number, number] | null;
  /** True for elevated corner moves and front-corner whip that require a true corner anchor c0..c3. */
  readonly cornerAnchorOnly?: boolean;
}

export interface CertifiedGroundOpener {
  readonly atHead: boolean;
  readonly faceDown: boolean;
  readonly sitting: boolean;
  readonly slot: number;
}

export type CertifiedRunningGrapple = {
  readonly slot: 104 | 105;
  readonly master: number;
  readonly holdCm: readonly [number, number];
};

/** M10-03: what this roster/moveset and arena may legally attempt. */
export interface CapabilityCertificate {
  readonly key: string;
  readonly strikes: readonly CertifiedStrike[];
  readonly runningStrike: boolean;
  readonly runningGrapple: { readonly front: CertifiedRunningGrapple | null; readonly back: CertifiedRunningGrapple | null };
  readonly runningEvade: { readonly r: boolean; readonly l: boolean };
  readonly grabs: Readonly<Record<LockupVariant, boolean>>;
  readonly lockupPicks: readonly CertifiedLockupPick[];
  readonly lockupRelease: Readonly<Record<LockupVariant, boolean>>;
  readonly groundOpeners: readonly CertifiedGroundOpener[];
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / GS-D12. Slots 209-216 + 14 ground reactions loaded. */
  readonly groundStrike: boolean;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / PS-D14. 64 pick-up files + 11909/11910 loaded and host hook enabled. */
  readonly pickUp: boolean;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / PS-D14. Hurdle clip 11980 loaded and host hook enabled. */
  readonly runHurdle: boolean;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / CPU-D6. Standing step-over clip 11979 opt-in (default false in 1v1). */
  readonly stepOver: boolean;
  /** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / CPU-D7. Mat roll-away 153 opt-in. */
  readonly matRoll: boolean;
  readonly rollover: boolean;
  readonly taunts: { readonly standing: boolean; readonly corner: boolean; readonly apron: boolean; readonly perch: boolean };
  readonly transits: { readonly leaveRing: boolean; readonly enterRing: boolean; readonly slideIn: boolean };
  readonly defense: {
    readonly guard: boolean;
    readonly grappleBlock: boolean;
    readonly lockupRoll: boolean;
    readonly groundRoll: boolean;
    readonly dazedRoll: boolean;
  };
  readonly mash: {
    readonly stun: boolean;
    readonly pin: boolean;
    readonly pinHold: boolean;
    /** `no_crawl_to_the_ropes` submissions: presses only feed the escape timer. */
    readonly submissionNoCrawl: boolean;
    /** CPU-D6/MATREC-D7: a crawl adapter (or the approved `false` stand-in) handles crawl-capable presses. */
    readonly submissionCrawlSupported: boolean;
  };
}

/** A CPU writer's per-update intent, recorded for diagnostics. */
export interface CpuDiagnostic {
  readonly writer: "cpu";
  readonly preset: CpuDifficulty;
  readonly gesture: string | null;
  readonly decisionTick: number | null;
  readonly withheld: string | null;
  readonly lastPad: PadSnapshot;
}
