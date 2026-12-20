import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import type { Engagement } from "./Engagement";
import { bothOnFloor } from "./frontLockup";
import { angleDifference, bearing, distance, rotate, turnToward, unit } from "./geometry";
import type { RingGeometry, Vec2, Wall } from "./geometry";
import { lockupOptionAvailable } from "./grappleRules";
import type { GrabContact, LockupOptionAction } from "./grapples";
import { BUTTON } from "./input/buttons";
import { LOCATION, MAT_HEIGHT } from "./location";
import { diagonalCorner, dpadDirection } from "./locomotion";
import type { Locomotion } from "./locomotion";
import type { Match } from "./Match";
import type { PairPlacement } from "./pairedMoves";
import { endState } from "./reactionRules";
import { effectiveReversalFrame } from "./reversalRules";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

const APRON_PAIRS = new Map<number, readonly [number, number]>([
  [1, [11890, 11891]], [3, [13072, 13073]], [4, [13074, 13075]], [5, [12912, 12913]],
]);
// UNVERIFIED: rope-throw-roll-in-packet RT-D1. No source leaf is traced.
const ROPE_THROW_STEP = 4;

interface PositionPair {
  readonly startedAt: number;
  readonly corner: number | null;
  readonly reversalFrame: number | null;
  readonly complete: [boolean, boolean];
  readonly move: AttackMove | null;
  readonly origin: [number, number];
  readonly blocked?: boolean;
  readonly ropeThrow?: boolean;
  readonly floorWhipYaw?: number | null;
  readonly ropeContact?: WhipRopeContact;
  phase: "start" | "release";
}

interface WhipRopeContact {
  readonly wall: Wall;
  push: number;
}

interface PositionPairStart {
  readonly corner?: number | null;
  readonly reversalFrame?: number | null;
  readonly move?: AttackMove | null;
  readonly blocked?: boolean;
  readonly floorWhipYaw?: number | null;
  readonly ropeWhip?: { readonly wall: Wall; readonly yaw: number };
}

interface PositionPairOptions {
  readonly clips: ClipLibrary;
  readonly catalog: AttackCatalog;
  readonly placement: (file: number) => PairPlacement;
  readonly geometry: RingGeometry;
  readonly motion: Locomotion;
  readonly missing: (w: Wrestler, gap: string) => void;
  readonly ropeThrowResources: (pair: Engagement, files: readonly number[]) => "loading" | "missing" | null;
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
    // HANDLING-STATES-SPEC HS-D14: 58/59 and 60/61 stay gaps; Carries owns 89/90.
    for (const [ids, gap] of [
      [[58, 59], "carry playback"], [[60, 61], "untraced corner pair"],
    ] as const) {
      for (const id of ids) options.motion.states.define({ id, name: gap, paired: true, parent: "Engaged.Handling",
        update: w => options.missing(w, gap) });
    }
  }

  ropeThrowAvailable(pair: Engagement): boolean {
    return this.ropeThrowWall(pair) !== undefined;
  }

  private ropeThrowWall(pair: Engagement): Wall | undefined {
    const a = pair.actor.body, b = pair.receiver.body;
    if (!a || !b || a.loc.bits !== b.loc.bits) return;
    const floor = a.loc.bits === LOCATION.FLOOR;
    if (!floor && a.loc.bits !== LOCATION.RING) return;
    const walls = floor ? this.options.geometry.ringside?.walls ?? [] : this.options.geometry.walls;
    const pelvis = a.pelvis, input = dpadDirection(pair.actor.pad.down);
    return walls.find(({ a: point, normal, type, side }) => {
      if (floor && (type !== 0x10 || side < 0)) return false;
      const clearance = (pelvis.x - point.x) * normal.x + (pelvis.z - point.z) * normal.z;
      // UNVERIFIED: rope-throw-roll-in-packet RT-D2. Keep the crossing clear of posts and skirt corners.
      const lateral = pelvis.x * normal.z - pelvis.z * normal.x;
      const rounding = 1e-8; // Preserve inclusive limits after rotation of world pelvis samples.
      return clearance >= (floor ? 40 : 30) - rounding && clearance <= (floor ? 90 : 60) + rounding
        && Math.abs(lateral) <= 200 + rounding
        && Math.abs(angleDifference(bearing(normal), a.yaw)) <= 45
        && input.x * normal.x + input.z * normal.z < 0;
    });
  }

  lockupOption(pair: Engagement, button: number, match: Match): LockupOptionAction | null {
    const { actor, receiver, corner: cornerAnchor } = pair;
    const floor = bothOnFloor(actor, receiver);
    const wall = button === BUTTON.C_UP ? this.ropeThrowWall(pair) : undefined;
    const rope = this.options.geometry.walls.find(wall => wall.side === pair.ropeLeanSide && wall.collision === "ropes");
    if (!lockupOptionAvailable(pair.hold, button, { hasCornerAnchor: cornerAnchor !== null, hasRopeAnchor: rope !== undefined,
      ropeThrowAvailable: wall !== undefined, floor })) return null;
    if (wall) {
      const files = floor ? [11997, 11998] as const : [11995, 11996] as const;
      return () => this.options.ropeThrowResources(pair, files) ?? this.startRopeThrow(pair, match, wall, files, floor);
    }
    if (pair.hold.turnbuckle) {
      if (pair.reversal.reversed) {
        // UNVERIFIED: elevated-corner-whip-packet.md §6 PK-D9. Resisted/blocked corner whip 11993/11994 -> 48/48.
        return () => {
          pair.reversal.reversed = false;
          this.start(actor, receiver, match, [11, 12], [11993, 11994], pair, { blocked: true });
        };
      }
      // UNVERIFIED: elevated-corner-whip-packet.md §6 PK-D8. Front-corner whip 11991/11992 -> 11983/11984 -> 11839.
      const plan = cornerAnchor !== null ? { corner: (cornerAnchor + 2) % 4 } : this.midRopeWhip(pair, rope!);
      return () => this.start(actor, receiver, match, [11, 12], [11991, 11992], pair, plan);
    }
    if (button === BUTTON.C_DOWN) {
      const direction = this.whipInput(actor), diagonal = diagonalCorner(direction);
      const corner = floor ? null : diagonal;
      // FL-D2: Floor diagonals aim in world space. Only ring whips target corners.
      const floorWhipYaw = floor && diagonal !== null ? bearing(direction) : null;
      // UNVERIFIED: Package H inc 2 D5, the start pair has no traced t9.
      const reversalFrame = pair.reversal.reversed ? effectiveReversalFrame(null) : null;
      return () => this.startWhip(actor, receiver, match, pair, { corner, reversalFrame, floorWhipYaw });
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

  private midRopeWhip(pair: Engagement, rope: Wall): PositionPairStart {
    const input = this.whipInput(pair.actor);
    const { normal } = rope;
    const inwardYaw = bearing(normal);
    // MR-D1: The inward component identifies a far diagonal; cardinals and near diagonals go straight across.
    const corner = input.x * normal.x + input.z * normal.z > 0 ? diagonalCorner(input) : null;
    if (corner === null) return { ropeWhip: { wall: rope, yaw: inwardYaw } };
    const target = this.options.geometry.corners[corner], pelvis = pair.receiver.body!.pelvis;
    const aim = bearing({ x: target.x - pelvis.x, z: target.z - pelvis.z });
    return { corner, ropeWhip: { wall: rope, yaw: turnToward(inwardYaw, aim, 45) } };
  }

  private whipInput(actor: Wrestler): Vec2 {
    const { pad } = actor, previous = actor.input.history[1];
    // The chooser also accepts C-Down's previous sample after the directional tap has been released.
    const current = dpadDirection(pad.down | pad.pressed);
    return current.x || current.z || pad.pressAge(BUTTON.C_DOWN) !== 1
      ? current : dpadDirection(previous.down | previous.pressed);
  }

  private startWhip(actor: Wrestler, receiver: Wrestler, match: Match, pair: Engagement,
    plan: PositionPairStart): void {
    const { corner = null, floorWhipYaw = null } = plan;
    if (corner !== null) {
      // UNVERIFIED: Package H inc 2. Aim a diagonal whip at the selected
      // corner before posing the pair so the release retains its heading.
      const point = this.options.geometry.corners[corner], from = actor.body!.position;
      actor.body!.yaw = bearing({ x: point.x - from.x, z: point.z - from.z }) + 180;
    } else if (floorWhipYaw !== null) {
      actor.body!.yaw = floorWhipYaw + 180;
    }
    this.start(actor, receiver, match, [11, 12], [11981, 11982], pair, plan);
  }

  ringsideGrab(actor: Wrestler, contact: GrabContact, match: Match): boolean | "miss" {
    if (actor.body!.loc.bits !== LOCATION.FLOOR) return false;
    const receiver = contact.target;
    // UNVERIFIED: floor-lockup-packet FL-D1. Same-floor contact uses the ordinary lock-up.
    if (receiver.body!.loc.bits === LOCATION.FLOOR) return false;
    if (receiver.body!.loc.bits === LOCATION.APRON && receiver.state === 1 && actor.moveset) {
      const move = availableAttack(actor.moveset, 154, this.options.catalog);
      if (move) {
        this.start(actor, receiver, match, [156, 157], [move.master.actorFile, move.master.receiverFile], undefined, { move });
        return true;
      }
    }
    // UNVERIFIED: APRON-AND-POST22-DECISIONS AG-D1. REVERSALS §4.2 sends ring receivers to 134/135;
    // the source kind selector is untraced. Facing the grabber -> kind 3, otherwise kind 4.
    if (receiver.body!.loc.bits === LOCATION.RING && receiver.state === 1) {
      const toActor = bearing({ x: actor.body!.pelvis.x - receiver.body!.pelvis.x,
        z: actor.body!.pelvis.z - receiver.body!.pelvis.z });
      const kind = Math.abs(angleDifference(receiver.body!.yaw, toActor)) <= 60 ? 3 : 4;
      return this.sharedApron(kind, actor, receiver, match);
    }
    // FL-D5: Other cross-surface contacts are ordinary misses.
    return "miss";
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
    existing?: Engagement, { corner = null, reversalFrame = null, move = null, blocked = false, floorWhipYaw = null,
      ropeWhip }: PositionPairStart = {},
  ): void {
    const aPlayer = new AnimationPlayer(this.options.clips.get(actorFile), false, true);
    const bPlayer = new AnimationPlayer(this.options.clips.get(receiverFile), false, true);
    const placement = this.options.placement(receiverFile);
    if (ropeWhip) {
      const a = actor.body!, pelvis = receiver.body!.pelvis;
      const yaw = ropeWhip.yaw - placement.yaw;
      const offset = rotate(placement.translation, yaw);
      const root = rotate(bPlayer.joints[0], ropeWhip.yaw);
      // Preserve the receiver's world pelvis without changing the pair's authored placement.
      a.position.x = pelvis.x - root.x - offset.x;
      a.position.z = pelvis.z - root.z - offset.z;
      a.yaw = yaw;
    }
    const pair = match.pair(actorState === 11 ? "whip" : actorState === 62 ? "option" : "apron",
      actor, actorState, receiver, receiverState, existing);
    const ropeContact = ropeWhip && { wall: ropeWhip.wall, push: 0 };
    this.installPlayback(pair, aPlayer, bPlayer, placement, ropeContact);
    pair.hold.whipMode = actorState === 11;
    this.active.set(pair, { startedAt: match.tick, corner, reversalFrame, origin: [actor.body!.yaw, receiver.body!.yaw],
      complete: [false, false], phase: "start", move, blocked, floorWhipYaw, ropeContact });
  }

  private installPlayback(pair: Engagement, aPlayer: AnimationPlayer, bPlayer: AnimationPlayer, placement: PairPlacement,
    ropeContact?: WhipRopeContact): void {
    const { actor, receiver } = pair, a = actor.body!, b = receiver.body!;
    const offset = rotate(placement.translation, a.yaw);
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
    if (ropeContact) this.constrainWhipStart(pair, ropeContact);
    a.commitPose(true);
    b.commitPose(true);
    pair.move = null;
  }

  private constrainWhipStart(pair: Engagement, contact: WhipRopeContact): void {
    const { wall: { a: point, normal }, push } = contact;
    const bodies = [pair.actor.body!, pair.receiver.body!];
    // MR-D1: allow the authored rope flex, with a shared correction for the live anchor's depth.
    // Recompute from the uncorrected pose so the correction dissipates as the pair moves away.
    contact.push = Math.max(0, ...bodies.flatMap(body => body.joints.map(joint =>
      (point.x - joint.x) * normal.x + (point.z - joint.z) * normal.z + push - 17)));
    const change = contact.push - push;
    if (!change) return;
    for (const body of bodies) {
      body.position.x += normal.x * change;
      body.position.z += normal.z * change;
      body.loc.updateSides(body.position, body.pelvis);
    }
  }

  private startRopeThrow(pair: Engagement, match: Match, wall: Wall, [actorFile, receiverFile]: readonly [number, number],
    rollIn: boolean): "missing" | void {
    let aPlayer: AnimationPlayer, bPlayer: AnimationPlayer, placement: PairPlacement;
    try {
      aPlayer = new AnimationPlayer(this.options.clips.get(actorFile), false, true);
      bPlayer = new AnimationPlayer(this.options.clips.get(receiverFile), false, true);
      this.options.clips.get(12519);
      this.options.clips.get(12520);
      placement = this.options.placement(receiverFile);
      if (!placement) throw new Error(`Missing placement for ${receiverFile}`);
    } catch {
      this.options.missing(pair.actor, "lock-up rope throw playback");
      return "missing";
    }
    const { actor, receiver } = pair, a = actor.body!, b = receiver.body!;
    const pelvis = a.pelvis, { a: point, normal } = wall;
    const clearance = (pelvis.x - point.x) * normal.x + (pelvis.z - point.z) * normal.z;
    const shift = (rollIn ? 65 : 50) - clearance;
    match.pair("option", actor, STATE.LOCKUP_ACTOR, receiver, STATE.LOCKUP_RECEIVER, pair);
    a.yaw = bearing(normal);
    a.animation = aPlayer;
    a.rebasePelvis({ x: pelvis.x + shift * normal.x, z: pelvis.z + shift * normal.z });
    this.installPlayback(pair, aPlayer, bPlayer, placement);
    b.previousPosition = { ...b.position };
    b.previousYaw = b.yaw;
    match.setState(actor, actor.state, ROPE_THROW_STEP);
    match.setState(receiver, receiver.state, ROPE_THROW_STEP);
    this.active.set(pair, { startedAt: match.tick, corner: null, reversalFrame: null, origin: [a.yaw, b.yaw],
      complete: [false, false], phase: "start", move: null, ropeThrow: true });
  }

  update(w: Wrestler, match: Match): void {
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
    if (pair.kind === "whip" && bothOnFloor(pair.actor, pair.receiver)) this.options.motion.physics(w, match, "shared");
    else b.loc.updateSides(b.position, b.pelvis);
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
      this.startWhip(receiver, actor, match, pair, { corner: action.corner, floorWhipYaw: action.floorWhipYaw });
      return;
    }
    if (action.phase === "start") {
      if (action.ropeContact) this.constrainWhipStart(pair, action.ropeContact);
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
    const directCorner = action.corner !== null && !pair.hold.turnbuckle;
    this.options.motion.prepareWhippedRun(receiver, actor, match, action.corner, pair.hold.strong, directCorner);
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
    if (action.ropeThrow) {
      // RT-D3: the final advance is not drawn. Preserve the last committed world pelvis on each half.
      const bodies = [actor.body!, receiver.body!];
      const endpoints = bodies.map(body => body.pose[0]);
      match.release(pair, STATE.BACK_TO_STANCE, STATE.LYING);
      [actor, receiver].forEach((member, index) => {
        const body = bodies[index];
        body.rebasePelvis(endpoints[index]);
        body.previousPosition = { ...body.position };
        body.previousYaw = body.yaw;
        body.loc.touched = [];
        body.loc.updateSides(body.position, body.pelvis);
        body.commitPose(true);
        this.options.motion.prepareRopeThrowLanding(member);
      });
      return;
    }
    if (pair.kind === "option") this.options.treeOfWoe(receiver, pair.hold.strong);
    else this.options.finishApron(pair, action.move, match);
    match.release(pair, endState(actor.lastEndCode!), endState(receiver.lastEndCode!));
  }
}
