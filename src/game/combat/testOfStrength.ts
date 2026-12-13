import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import type { AttackMove } from "./attackSelection";
import type { Engagement } from "./Engagement";
import { rotate } from "./geometry";
import { BUTTON } from "./input/buttons";
import { acceptedMashButton } from "./matRules";
import type { Match } from "./Match";
import type { PairedMoves, PairPlacement } from "./pairedMoves";
import type { StateRegistry } from "./stateRegistry";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

const PHASES = {
  entry: { states: [STATE.STRENGTH_ENTRY_ACTOR, STATE.STRENGTH_ENTRY_RECEIVER], files: [11945, 11946] },
  struggle: { states: [STATE.STRENGTH_STRUGGLE_ACTOR, STATE.STRENGTH_STRUGGLE_RECEIVER], files: [11947, 11948] },
  exchange: { states: [STATE.STRENGTH_EXCHANGE_ACTOR, STATE.STRENGTH_EXCHANGE_RECEIVER], files: [11949, 11950] },
} as const;
type Phase = keyof typeof PHASES;

// VPG design: TEST-OF-STRENGTH-SPEC TS-D2 and TS-D3.
const WIN_THRESHOLD = 60;
const STRUGGLE_UPDATES = 150;

interface Contest {
  readonly initiator: Wrestler;
  readonly opponent: Wrestler;
  readonly lastTick: [number, number];
  readonly lastPress: [number, number];
  readonly lastButton: [number, number];
  phase: Phase;
  phaseStartedAt: number;
  meter: number;
  winner: Wrestler | null;
}

export interface StrengthSnapshot {
  readonly actor: number;
  readonly receiver: number;
  readonly meter: number;
  readonly limit: number;
}

interface StrengthOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly placement: (file: number) => PairPlacement;
  readonly moves: PairedMoves;
  readonly finishes: { readonly footwork: AttackMove; readonly salto: AttackMove };
  readonly healthRatio: (w: Wrestler) => number;
}

export class TestOfStrength {
  private readonly active = new WeakMap<Engagement, Contest>();
  readonly files: readonly number[];

  constructor(private readonly options: StrengthOptions) {
    this.files = [
      ...Object.values(PHASES).flatMap(({ files }) => files),
      ...Object.values(options.finishes).flatMap(({ master }) => [master.actorFile, master.receiverFile]),
    ];
    // VPG design: TEST-OF-STRENGTH-SPEC TS-D6.
    for (const [phase, { states }] of Object.entries(PHASES)) {
      states.forEach((id, i) => options.states.define({
        id, name: `Test of Strength ${phase} ${i === 0 ? "actor" : "receiver"}`,
        paired: true, parent: "Engaged.LockUp", update: (w, match) => this.update(w, match),
      }));
    }
  }

  snapshot(w: Wrestler): StrengthSnapshot | null {
    const contest = w.engagement && this.active.get(w.engagement);
    if (contest?.phase !== "struggle") return null;
    return Object.freeze({ actor: contest.initiator.index, receiver: contest.opponent.index, meter: contest.meter, limit: WIN_THRESHOLD });
  }

  start(pair: Engagement, match: Match): void {
    const contest: Contest = {
      initiator: pair.actor, opponent: pair.receiver, lastTick: [-1, -1],
      lastPress: [-Infinity, -Infinity], lastButton: [0, 0], phase: "entry",
      phaseStartedAt: match.tick, meter: 0, winner: null,
    };
    this.play(pair, contest, "entry", match);
    this.active.set(pair, contest);
  }

  private play(pair: Engagement, contest: Contest, phase: Phase, match: Match): void {
    const { files, states } = PHASES[phase];
    const loop = phase === "struggle";
    const [aPlayer, bPlayer] = files.map(file => new AnimationPlayer(this.options.clips.get(file), loop, !loop));
    const placement = this.options.placement(files[1]);
    const actor = contest.winner ?? contest.initiator;
    const receiver = actor === contest.initiator ? contest.opponent : contest.initiator;
    const a = actor.body!, b = receiver.body!, offset = rotate(placement.translation, a.yaw);
    const endpoints = phase === "entry" ? null : [a.pelvis, b.pelvis] as const;
    match.pair("testOfStrength", actor, states[0], receiver, states[1], pair);
    pair.move = null;
    // VPG design: TEST-OF-STRENGTH-SPEC TS-D1. Start from the actor's spot and use the front fit.
    b.position.x = a.position.x + offset.x;
    b.position.z = a.position.z + offset.z;
    b.yaw = a.yaw + placement.yaw;
    a.animation = aPlayer;
    b.animation = bPlayer;
    if (endpoints) {
      // VPG design: TEST-OF-STRENGTH-SPEC TS-D2–D3. Align the two pelvis midpoints
      // across the clip change with one translation, preserving the paired placement.
      const from = a.pelvis, to = b.pelvis;
      const x = (endpoints[0].x + endpoints[1].x - from.x - to.x) / 2;
      const z = (endpoints[0].z + endpoints[1].z - from.z - to.z) / 2;
      for (const body of [a, b]) {
        body.position.x += x;
        body.position.z += z;
      }
    }
    for (const member of [actor, receiver]) {
      const body = member.body!;
      member.frame = 0;
      body.previousPosition = { ...body.position };
      body.previousYaw = body.yaw;
      body.loc.updateSides(body.position, body.pelvis);
    }
    contest.phase = phase;
    contest.phaseStartedAt = match.tick;
  }

  private update(w: Wrestler, match: Match): void {
    const pair = w.engagement!, contest = this.active.get(pair)!;
    const role = w === contest.initiator ? 0 : 1;
    if (contest.phaseStartedAt === match.tick || contest.lastTick[role] === match.tick) return;
    contest.lastTick[role] = match.tick;
    const body = w.body!, player = body.animation!;
    body.previousPosition = { ...body.position };
    body.previousYaw = body.yaw;
    if (!player.done) {
      const delta = rotate(player.advance(), body.yaw);
      body.position.x += delta.x;
      body.position.z += delta.z;
      w.frame = player.frame;
    }
    body.loc.updateSides(body.position, body.pelvis);

    if (contest.phase === "struggle") {
      if (!contest.winner) this.mash(w, role, contest, match.tick);
      if (w !== pair.receiver) return;
      if (contest.winner) this.finish(pair, contest, match);
      else if (match.tick - contest.phaseStartedAt >= STRUGGLE_UPDATES) {
        // VPG design: TEST-OF-STRENGTH-SPEC TS-D3. Only a negative meter displaces the initiator.
        contest.winner = contest.meter < 0 ? contest.opponent : contest.initiator;
        this.play(pair, contest, "exchange", match);
      }
    } else if (w === pair.receiver && player.done && pair.actor.body!.animation!.done) {
      if (contest.phase === "entry") this.play(pair, contest, "struggle", match);
      else this.finish(pair, contest, match);
    }
  }

  private mash(w: Wrestler, role: 0 | 1, contest: Contest, tick: number): void {
    const button = acceptedMashButton(w.pad.pressed, tick, contest.lastPress[role]);
    if (!button) return;
    contest.lastPress[role] = tick;
    contest.lastButton[role] = button;
    // VPG design: TEST-OF-STRENGTH-SPEC TS-D2. The two wrestlers push the same meter.
    const direction = role === 0 ? 1 : -1;
    contest.meter += direction * (4 + 4 * this.options.healthRatio(w));
    if (Math.abs(contest.meter) >= WIN_THRESHOLD) {
      contest.meter = direction * WIN_THRESHOLD;
      contest.winner = w;
    }
  }

  private finish(pair: Engagement, contest: Contest, match: Match): void {
    // VPG design: TEST-OF-STRENGTH-SPEC TS-D4. A winner with no accepted presses defaults to Footwork.
    const winner = contest.winner!, initiatorWon = winner === contest.initiator;
    const loser = initiatorWon ? contest.opponent : contest.initiator;
    const move = contest.lastButton[initiatorWon ? 0 : 1] === BUTTON.B
      ? this.options.finishes.salto : this.options.finishes.footwork;
    this.options.moves.prepare(winner, move, winner, loser, match, STATE.MOVE_ACTOR, STATE.MOVE_RECEIVER, pair, "move")();
    this.active.delete(pair);
  }
}
