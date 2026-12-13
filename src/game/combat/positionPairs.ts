import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import type { Engagement } from "./Engagement";
import { bearing, distance, rotate, unit } from "./geometry";
import type { RingGeometry } from "./geometry";
import { lockupOptionAvailable } from "./grappleRules";
import type { GrabContact } from "./grapples";
import { BUTTON } from "./input/buttons";
import { LOCATION, MAT_HEIGHT } from "./location";
import { diagonalCorner, dpadDirection } from "./locomotion";
import type { Locomotion } from "./locomotion";
import type { Match } from "./Match";
import type { PairPlacement } from "./pairedMoves";
import { endState } from "./reactionRules";
import { effectiveReversalFrame } from "./reversalRules";
import type { Wrestler } from "./Wrestler";

const APRON_PAIRS = new Map<number, readonly [number, number]>([
  [1, [11890, 11891]], [3, [13072, 13073]], [5, [12912, 12913]],
]);

interface PositionPair {
  readonly startedAt: number;
  readonly corner: number | null;
  readonly reversalFrame: number | null;
  readonly complete: [boolean, boolean];
  readonly move: AttackMove | null;
  readonly origin: [number, number];
  readonly blocked?: boolean;
  phase: "start" | "release";
}

interface PositionPairOptions {
  readonly clips: ClipLibrary;
  readonly catalog: AttackCatalog;
  readonly placement: (file: number) => PairPlacement;
  readonly geometry: RingGeometry;
  readonly motion: Locomotion;
  readonly missing: (w: Wrestler, gap: string) => void;
  readonly treeOfWoe: (w: Wrestler, strong: boolean) => void;
  readonly finishApron: (pair: Engagement, move: AttackMove | null, match: Match) => void;
}

/** Shared animations with their own exits instead of the ordinary move-record ending dispatch. */
export class PositionPairs {
  private readonly active = new WeakMap<Engagement, PositionPair>();
  private readonly advancedAt = new WeakMap<Wrestler, number>();

  constructor(private readonly options: PositionPairOptions) {
    for (const [id, name] of [
      [11, "Irish whip actor"], [12, "Irish whip receiver"],
      [62, "tree of woe setup actor"], [63, "tree of woe setup receiver"],
      [134, "shared ringside grapple actor"], [135, "shared ringside grapple receiver"],
      [156, "slot 154 actor"], [157, "slot 154 receiver"],
    ] as const) {
      options.motion.states.define({ id, name, paired: true, parent: id >= 134 ? "Engaged.Apron" : "Engaged.LockUpOptions",
        update: (w, m) => this.update(w, m) });
    }
    for (const [ids, gap] of [
      [[58, 59], "carry playback"], [[60, 61], "untraced corner pair"], [[89, 90], "lock-up carry playback"],
    ] as const) {
      for (const id of ids) options.motion.states.define({ id, name: gap, paired: true, parent: "Engaged.Handling",
        update: w => options.missing(w, gap) });
    }
  }

  lockupOption(pair: Engagement, button: number, match: Match): (() => void) | null {
    const { actor, receiver, corner: cornerAnchor } = pair;
    if (!lockupOptionAvailable(pair.hold, button, cornerAnchor !== null)) return null;
    if (pair.hold.turnbuckle && cornerAnchor !== null) {
      if (pair.reversal.reversed) {
        // UNVERIFIED: elevated-corner-whip-packet.md §6 PK-D9. Resisted/blocked corner whip 11993/11994 -> 48/48.
        return () => {
          pair.reversal.reversed = false;
          this.start(actor, receiver, match, [11, 12], [11993, 11994], pair, null, null, null, true);
        };
      }
      // UNVERIFIED: elevated-corner-whip-packet.md §6 PK-D8. Front-corner whip 11991/11992 -> 11983/11984 -> 11839.
      const oppositeCorner = (cornerAnchor + 2) % 4;
      return () => this.start(actor, receiver, match, [11, 12], [11991, 11992], pair, oppositeCorner, null);
    }
    if (button === BUTTON.C_DOWN) {
      const corner = diagonalCorner(dpadDirection(actor.pad.down));
      // UNVERIFIED: Package H inc 2 D5, the start pair has no traced t9.
      const reversalFrame = pair.reversal.reversed ? effectiveReversalFrame(null) : null;
      return () => this.startWhip(actor, receiver, match, pair, corner, reversalFrame);
    }
    if (button !== BUTTON.L) return null;
    return () => {
      const b = actor.body!;
      const corner = this.options.geometry.corners.reduce((a, c) => distance(b.position, c) < distance(b.position, a) ? c : a);
      // UNVERIFIED: Package H inc 2 D12. Anchor the actor on the inward diagonal.
      const outward = unit(corner);
      b.position.x = corner.x - outward.x * 56.6;
      b.position.z = corner.z - outward.z * 56.6;
      b.yaw = bearing(outward);
      this.start(actor, receiver, match, [62, 63], [12074, 12075], pair);
    };
  }

  private startWhip(actor: Wrestler, receiver: Wrestler, match: Match, pair: Engagement,
    corner: number | null, reversalFrame: number | null): void {
    if (corner !== null) {
      // UNVERIFIED: Package H inc 2. Aim a diagonal whip at the selected
      // corner before posing the pair so the release retains its heading.
      const point = this.options.geometry.corners[corner], from = actor.body!.position;
      actor.body!.yaw = bearing({ x: point.x - from.x, z: point.z - from.z }) + 180;
    }
    this.start(actor, receiver, match, [11, 12], [11981, 11982], pair, corner, reversalFrame);
  }

  ringsideGrab(actor: Wrestler, contact: GrabContact, match: Match): boolean {
    if (actor.body!.loc.bits !== LOCATION.FLOOR) return false;
    const receiver = contact.target;
    if (receiver.body!.loc.bits === LOCATION.APRON && receiver.state === 1 && actor.moveset) {
      const move = availableAttack(actor.moveset, 154, this.options.catalog);
      if (move) {
        this.start(actor, receiver, match, [156, 157], [move.master.actorFile, move.master.receiverFile], undefined, null, null, move);
        return true;
      }
    }
    match.pair("apron", actor, 134, receiver, 135);
    return true;
  }

  sharedApron(kind: number, actor: Wrestler, receiver: Wrestler, match: Match): boolean {
    const files = APRON_PAIRS.get(kind);
    if (!files) {
      this.options.missing(actor, `shared apron grapple kind ${kind}`);
      return false;
    }
    const surface = kind === 1 ? LOCATION.APRON : LOCATION.RING;
    if (actor.body?.loc.bits !== LOCATION.FLOOR || receiver.body?.loc.bits !== surface) return false;
    this.start(actor, receiver, match, [134, 135], files);
    return true;
  }

  private start(actor: Wrestler, receiver: Wrestler, match: Match,
    [actorState, receiverState]: readonly [number, number], [actorFile, receiverFile]: readonly [number, number],
    existing?: Engagement, corner: number | null = null, reversalFrame: number | null = null, move: AttackMove | null = null,
    blocked = false,
  ): void {
    const a = actor.body!, b = receiver.body!;
    const aPlayer = new AnimationPlayer(this.options.clips.get(actorFile), false, true);
    const bPlayer = new AnimationPlayer(this.options.clips.get(receiverFile), false, true);
    const placement = this.options.placement(receiverFile);
    const offset = rotate(placement.translation, a.yaw);
    const pair = match.pair(actorState === 11 ? "whip" : actorState === 62 ? "option" : "apron",
      actor, actorState, receiver, receiverState, existing);
    for (const w of [actor, receiver]) {
      w.body!.previousPosition = { ...w.body!.position };
      w.body!.previousYaw = w.body!.yaw;
      w.frame = 0;
    }
    b.position.x = a.position.x + offset.x;
    b.position.z = a.position.z + offset.z;
    b.yaw = a.yaw + placement.yaw;
    // Each member keeps its current surface height. The placement y documents
    // the vertical difference while the receiver's GLB supplies the descent.
    if (pair.kind === "apron") {
      a.position.y = 0;
      b.position.y = MAT_HEIGHT;
    }
    a.animation = aPlayer;
    b.animation = bPlayer;
    a.commitPose(true);
    b.commitPose(true);
    pair.move = null;
    pair.hold.whipMode = actorState === 11;
    this.active.set(pair, { startedAt: match.tick, corner, reversalFrame, origin: [a.yaw, b.yaw],
      complete: [false, false], phase: "start", move, blocked });
  }

  private update(w: Wrestler, match: Match): void {
    const pair = w.engagement!, action = this.active.get(pair);
    if (!action) {
      this.options.missing(w, pair.kind === "apron" ? "shared ringside grapple kind selector" : "positional pair playback");
      return;
    }
    if (action.startedAt === match.tick || this.advancedAt.get(w) === match.tick) return;
    this.advancedAt.set(w, match.tick);
    const actor = w === pair.actor, index = actor ? 0 : 1;
    const b = w.body!, player = b.animation!;
    if (!action.complete[index]) {
      b.previousPosition = { ...b.position };
      b.previousYaw = b.yaw;
      const delta = rotate(player.advance(), b.yaw);
      b.position.x += delta.x;
      b.position.z += delta.z;
      w.frame = player.frame;
      action.complete[index] = player.done;
    }
    b.loc.updateSides(b.position, b.pelvis);
    if (actor) return;
    if (pair.kind === "whip") {
      this.updateWhip(pair, action, match);
      return;
    }
    if (action.complete.every(Boolean)) this.finish(pair, action, match);
  }

  private updateWhip(pair: Engagement, action: PositionPair, match: Match): void {
    const { actor, receiver } = pair;
    if (action.blocked) {
      if (!action.complete.every(Boolean)) return;
      const bodies = [actor.body!, receiver.body!];
      const endpoints = bodies.map(body => body.pelvis);
      for (const [index, w] of [actor, receiver].entries()) {
        const b = w.body!, { clip } = b.animation!;
        b.yaw = action.origin[index] + clip.endTurn;
        b.loc.applyCode(clip.locationCode ?? 0, b.position);
        w.setEndPosture(1);
      }
      this.active.delete(pair);
      match.release(pair, 48, 48);
      bodies.forEach((body, index) => {
        body.rebasePelvis(endpoints[index]);
        body.previousPosition = { ...body.position };
        body.previousYaw = body.yaw;
        body.commitPose(true);
      });
      return;
    }
    if (action.reversalFrame !== null && receiver.frame >= action.reversalFrame) {
      pair.reversal.reversed = false;
      pair.reversal.swapDone = true;
      pair.hold.swapped = !pair.hold.swapped;
      this.startWhip(receiver, actor, match, pair, action.corner, null);
      return;
    }
    if (action.phase === "start") {
      if (!action.complete.every(Boolean)) return;
      const cornerWhip = pair.hold.turnbuckle;
      for (const [w, file] of [[actor, 11983], [receiver, 11984]] as const) {
        const b = w.body!;
        const nextClip = this.options.clips.get(file);
        if (cornerWhip) {
          // PK-D8: 11991/11992 end ~90 cm deeper into the ring than 11981/11982.
          // Zero local root offset and rebase pelvis so 11991/11992 -> 11983/11984 -> 11839/12519 are all seamless.
          const endpoint = b.pelvis;
          const origin = nextClip.frames[0][0];
          b.animation = new AnimationPlayer(nextClip, false, true, { x: origin.x, z: origin.z });
          b.rebasePelvis(endpoint);
          b.previousPosition = { ...b.position };
          b.commitPose(true);
        } else {
          b.animation = b.animation!.continueWith(nextClip);
        }
        w.frame = 0;
        match.setState(w, w.state, 1);
      }
      action.phase = "release";
      action.complete.fill(false);
      return;
    }
    if (!action.complete[1]) return;
    // The shorter receiver half reaches its run loop while the whipper
    // finishes the remaining release frames on the way back to stance.
    this.options.motion.prepareWhipFollowThrough(actor);
    this.options.motion.prepareWhippedRun(receiver, actor, match, action.corner, pair.hold.strong);
    receiver.setEndPosture(12);
    this.active.delete(pair);
    match.release(pair, 48, 3);
  }

  private finish(pair: Engagement, action: PositionPair, match: Match): void {
    const { actor, receiver } = pair;
    for (const [index, w] of [actor, receiver].entries()) {
      const b = w.body!, { clip } = b.animation!;
      b.yaw = action.origin[index] + clip.endTurn;
      b.loc.applyCode(clip.locationCode ?? 0, b.position);
      w.setEndPosture(clip.endCode);
    }
    this.active.delete(pair);
    if (pair.kind === "option") this.options.treeOfWoe(receiver, pair.hold.strong);
    else this.options.finishApron(pair, action.move, match);
    match.release(pair, endState(actor.lastEndCode!), endState(receiver.lastEndCode!));
  }
}
