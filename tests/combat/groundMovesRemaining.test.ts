/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/groundMovesRemaining.test.ts
 *
 * GROUND-MOVES-REMAINING-SPEC (GM-D1..GM-D10): the 71 measured ground receiver rows, the Ultimate Punching end-turn
 * undo (GM-D3), the 11 Character Creator hold parents (GM-D4), the German suplex's lying finish (GM-D6) and the
 * Special! opener wall fit with its base-slot fallback (GM-D7), played with gameplay clips through StrikePreview.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { groundGrappleClips } from "../../src/data/combat/groundGrappleClips";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { fittedContinuationParents } from "../../src/data/combat/pairedHandoffs";
import { loadStrikeClips } from "../../src/data/combat/strikeClips";
import type { StrikeClipLibrary } from "../../src/data/combat/strikeClips";
import type { ResolvedMoveset } from "../../src/data/combat/types";
import { resolveCreatedWrestlerMoveset } from "../../src/data/save/wrestlers";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { angleDifference } from "../../src/game/combat/geometry";
import type { Vec3 } from "../../src/game/combat/geometry";
import { Match } from "../../src/game/combat/Match";
import { attackEnding } from "../../src/game/combat/moveEndings";
import { VirtualPad } from "../../src/game/VirtualController";
import { StrikePreview } from "../../src/ui/combat/strikePreview";

const bytes = async (path: string) => {
  const buffer = await readFile(new URL(`../../${path}`, import.meta.url));
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
};
// Same strict lookup as CombatSandbox: catalog placement only, no fallback.
const catalogPlacement = (file: number) => {
  const placement = combatCatalog.clip(file).placement;
  if (!placement) throw new Error(`File ${file} lacks paired placement`);
  return placement;
};
const wrestler = (id: string) => combatCatalog.wrestlers.find(w => w.profile.id === id)!;
const benoit = wrestler("chris-benoit"), austin = wrestler("steve-austin"), bradshaw = wrestler("bradshaw");
/** A Character Creator wrestler: Austin's moveset with the given slots overridden (as the editor stores them). */
const created = (slotOverrides: Record<string, number>): typeof austin => ({
  ...austin, moveset: resolveCreatedWrestlerMoveset({ donorId: "steve-austin", slotOverrides }) as ResolvedMoveset,
});

let clips: StrikeClipLibrary, radii: readonly number[];
beforeAll(async () => {
  [clips, radii] = await Promise.all([
    loadStrikeClips([benoit.moveset, austin.moveset], combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: 0.01 }, bytes),
  ]);
}, 60_000);

type Competitor = typeof austin;
function host(actor: Competitor, load: (files: readonly number[]) => Promise<void> = clips.load) {
  const preview = new StrikePreview(clips, () => radii, catalogPlacement, load);
  preview.sandboxRefereeCount = 0;
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const players = [actor, austin].map((entry, index) => match.addWrestler({
    source: new VirtualPad(), ...entry, state: 1, regions: preview.regions,
    body: { position: { x: 0, y: 90, z: index * 66 }, yaw: index * 180, speed: 2, movementStyle: 0 },
  }));
  preview.motion.initializeFocus(match);
  return { preview, match, players };
}
type Host = ReturnType<typeof host>;

// Lying end code of each class's receiver (46 face up, 47 face down, 44 sitting, 45 all fours) and the attacker's side
// (packet probe layout, receiver facing +z).
const CLASS: Record<number, readonly [code: number, z: number]> = {
  236: [46, -70], 238: [47, 70], 240: [46, 70], 242: [47, -70], 244: [44, -70], 246: [45, 70], 248: [44, 70], 250: [45, -70],
};
const SPECIAL_BASE: Record<number, number> = { 155: 236, 156: 238, 157: 240, 158: 242 };

/** Put the actor at the receiver's head or feet for this slot, with the receiver facing +z. */
function placeForGroundMove(h: Host, slot: number, { at = { x: 0, z: 0 }, special = slot < 236 } = {}): number {
  const [actor, receiver] = h.players;
  const base = SPECIAL_BASE[slot] ?? slot, [code, z] = CLASS[base];
  Object.assign(actor.body!.position, { x: at.x, y: 90, z: at.z + z });
  actor.body!.yaw = z < 0 ? 0 : 180;
  Object.assign(receiver.body!.position, { x: at.x, y: 90, z: at.z });
  receiver.body!.yaw = 0;
  for (const w of h.players) w.body!.commitPose(true);
  receiver.setEndPosture(code);
  h.match.setState(receiver, 49);
  h.preview.timers.extendGetUp(receiver, 4000);
  if (special) h.preview.spirit.set(actor, { spirit: 100, mode: "special", timer: 600 });
  return base;
}

function grab(h: Host, slot: number, options?: Parameters<typeof placeForGroundMove>[2]): void {
  const base = placeForGroundMove(h, slot, options);
  const [actor, receiver] = h.players;
  expect(h.preview.mat.requestGroundGrapple(actor, receiver, h.match)).toBe(true);
  // groundGrappleBaseSlot: 236 + 8 (sitting) + 4 (at the feet) + 2 (face down).
  expect(h.preview.mat.groundSnapshot(actor)?.atHead).toBe((base - 236) % 8 < 4);
}

interface Change {
  readonly update: number;
  readonly states: readonly number[];
  readonly files: readonly number[];
  /** Largest joint step per member on the update that changed state or clip. */
  readonly step: readonly number[];
  /** Yaw change per member on that update. */
  readonly turn: readonly number[];
}
const maxStep = (a: readonly Vec3[], b: readonly Vec3[]) =>
  Math.max(...a.map((joint, index) => Math.hypot(joint.x - b[index].x, joint.y - b[index].y, joint.z - b[index].z)));

/** Play (awaiting on-demand loads) until `done`, logging every state or clip change. */
async function play(h: Host, done: () => boolean, limit = 600) {
  const { preview, match, players } = h;
  const look = () => ({
    pose: players.map(w => w.body!.pose.map(joint => ({ ...joint }))),
    states: players.map(w => w.state), files: players.map(w => w.body!.animation!.clip.file), yaw: players.map(w => w.body!.yaw),
  });
  const changes: Change[] = [];
  let was = look();
  for (let update = 0; update < limit && !done() && preview.handoff === null; update++) {
    if (preview.loadingMove) await vi.waitFor(() => expect(preview.loadingMove).toBe(false));
    match.update();
    const now = look();
    if (now.files.some((file, i) => file !== was.files[i]) || now.states.some((state, i) => state !== was.states[i])) {
      changes.push({
        update, states: now.states, files: now.files,
        step: now.pose.map((pose, i) => maxStep(pose, was.pose[i])), turn: now.yaw.map((yaw, i) => angleDifference(yaw, was.yaw[i])),
      });
    }
    was = now;
  }
  return changes;
}
const free = (h: Host) => h.players.every(w => w.engagement === null && w.state < 60);
const summary = (changes: readonly Change[]) => changes.map(({ states, files }) => [states, files]);

describe("GROUND-MOVES-REMAINING-SPEC Singles ground moves (GM-D2, GM-D6)", () => {
  it("plays Benoit's Armbar 01 (155) through its reviewed submission loop into the (48, 49) release", async () => {
    const load = vi.fn(clips.load);
    const h = host(benoit, load);
    grab(h, 155);
    const [actor] = h.players;
    const changes = await play(h, () => free(h));
    expect(load.mock.calls.flat(2)).toEqual([15737, 15738, 15739, 15740]);
    expect(summary(changes)).toEqual([
      [[85, 86], [15737, 15738]],
      [[72, 73], [15739, 15740]],
      [[48, 49], [12519, 12520]],
    ]);
    expect(h.preview.namedGap()).toBeNull();
    expect(h.preview.handoffReason).toBeNull();
    // GG-D2 hand-off within the measured 1–32 cm joint steps, no actor turn; the release uses the 20 cm blend.
    const [, hold, release] = changes;
    hold.step.forEach(step => expect(step).toBeLessThanOrEqual(32));
    expect(hold.turn[0]).toBeCloseTo(0, 6);
    release.step.forEach(step => expect(step).toBeLessThanOrEqual(20 + 1e-6));
    expect(actor.state).toBe(48);
  }, 60_000);

  it("lands Benoit's Release German Suplex (158) with both wrestlers lying (49, 49) where it fits", async () => {
    const load = vi.fn(clips.load);
    const h = host(benoit, load);
    // The receiver lies 1.2 m off centre and is thrown toward the centre: the suplex fits inside the ropes.
    grab(h, 158, { at: { x: 0, z: 120 } });
    const [actor, receiver] = h.players;
    const changes = await play(h, () => free(h));
    expect(load.mock.calls.flat(2)).toEqual([16500, 16501]);
    expect(summary(changes)).toEqual([
      [[85, 86], [16500, 16501]],
      [[49, 49], [12877, 12878]],
    ]);
    expect(h.preview.namedGap()).toBeNull();
    // GM-D6: the attacker keeps its lying end (code 20) instead of a forced 55 cm jump to stance.
    expect([actor.lastEndCode, actor.posture.lying, receiver.posture.lying]).toEqual([20, true, true]);
    expect(changes[1].step[0]).toBeLessThanOrEqual(16);
    for (const w of h.players) {
      expect(w.body!.joints.every(joint => Math.max(Math.abs(joint.x), Math.abs(joint.z)) <= 230)).toBe(true);
    }
  }, 60_000);

  it("resolves the German suplex attacker's release to state 49 (GM-D6)", () => {
    const suplex = availableAttack(benoit.moveset, 158, combatCatalog)!;
    expect([suplex.master.id, suplex.master.actorFile, clipDefinition(16500).endCode, clipDefinition(16501).endCode])
      .toEqual([11920, 16500, 20, 21]);
    expect(attackEnding(benoit.moveset, suplex, 20, 21, combatCatalog)).toEqual({ kind: "release", actorState: 49, receiverState: 49 });
    // Control: the same lying end on an unlisted actor file still returns to stance (48).
    const unlisted = { ...suplex, master: { ...suplex.master, actorFile: 16502 } };
    expect(attackEnding(benoit.moveset, unlisted, 20, 21, combatCatalog)).toMatchObject({ actorState: 48 });
  });
});

describe("GROUND-MOVES-REMAINING-SPEC GM-D7 Special! opener wall fit", () => {
  /** Everything after the move starts: states, files, frames and root transforms per update. */
  async function trace(h: Host) {
    const rows: string[] = [];
    await play(h, () => {
      if (h.players[0].state >= 85 || rows.length) {
        rows.push(JSON.stringify(h.players.map(w => [w.state, w.body!.animation!.clip.file, w.frame,
          Math.round(w.body!.position.x * 1e6), Math.round(w.body!.position.z * 1e6), Math.round(w.body!.yaw * 1e6)])));
      }
      return free(h);
    });
    return rows;
  }

  it("falls back from 158 to Benoit's base slot 242 when the suplex would cross the near ropes", async () => {
    const load = vi.fn(clips.load);
    const h = host(benoit, load);
    // Thrown toward the rope at z = -230: the receiver would travel to z ≈ -440.
    grab(h, 158, { at: { x: 0, z: -120 } });
    const fallback = await trace(h);
    expect(load.mock.calls.flat(2)).toEqual([16500, 16501, 16502, 16503]);
    expect(h.preview.namedGap()).toBeNull();
    expect(h.preview.handoffReason).toBeNull();
    expect(h.players.map(w => w.state)).toEqual([48, 49]);
    expect((JSON.parse(fallback[0]) as number[][]).map(member => member.slice(0, 2))).toEqual([[85, 16502], [86, 16503]]);

    // The fallback is the base slot exactly as it plays without Special! at the same spot.
    const base = host(benoit);
    grab(base, 242, { at: { x: 0, z: -120 } });
    expect(await trace(base)).toEqual(fallback);
  }, 60_000);

  it("also falls back at dead centre, where the suplex's 3.2 m throw reaches past the 2.30 m ropes", async () => {
    const h = host(benoit);
    grab(h, 158);
    const changes = await play(h, () => free(h));
    expect(summary(changes)[0]).toEqual([[85, 86], [16502, 16503]]);
    expect(h.preview.namedGap()).toBeNull();
  }, 60_000);

  it("keeps the other Special! openers and every base slot ungated", async () => {
    // Armbar 01 fits at dead centre.
    const armbar = host(benoit);
    grab(armbar, 155);
    expect(summary(await play(armbar, () => free(armbar)))[0]).toEqual([[85, 86], [15737, 15738]]);
    // A Character Creator wrestler with the German suplex in base slot 242 plays it at the ropes, as before GM-D7.
    const h = host(created({ 242: 11920 }));
    grab(h, 242, { at: { x: 0, z: -120 } });
    const changes = await play(h, () => free(h));
    expect(summary(changes)).toEqual([[[85, 86], [16500, 16501]], [[49, 49], [12877, 12878]]]);
  }, 60_000);
});

describe("GROUND-MOVES-REMAINING-SPEC GM-D3 Ultimate Punching hand-off", () => {
  it("registers 15879 -> 15881 to undo the opener's -146.6° actor end turn", () => {
    expect(clipDefinition(15879).endTurn).toBeCloseTo(-146.6, 1);
    expect(fittedContinuationParents.get(15881)).toEqual(new Map([[15879, null]]));
  });

  it("enters the Ultimate Punching hold with the attacker's yaw unchanged and plays to the release", async () => {
    const h = host(created({ 155: 16700 }));
    grab(h, 155);
    const [actor] = h.players;
    let startYaw = Number.NaN;
    const loopYaws: number[] = [];
    const changes = await play(h, () => {
      if (actor.state === 85 && Number.isNaN(startYaw)) startYaw = actor.body!.yaw;
      if (actor.state === 72) loopYaws.push(actor.body!.yaw);
      return free(h);
    });
    expect(summary(changes)).toEqual([
      [[85, 86], [15879, 15880]],
      [[72, 73], [15881, 15882]],
      [[48, 49], [12519, 12520]],
    ]);
    expect(h.preview.namedGap()).toBeNull();
    // CS-D3 undo: no -146.6° turn at the hand-off or at the loop wraps, and a continuous hand-off.
    expect(changes[1].turn[0]).toBeCloseTo(0, 6);
    expect(loopYaws.length).toBeGreaterThan(30);
    for (const yaw of loopYaws) expect(angleDifference(yaw, startYaw)).toBeCloseTo(0, 6);
    changes[1].step.forEach(step => expect(step).toBeLessThanOrEqual(20));
  }, 60_000);
});

// Packet units (analysis.json `units`): master, the slot the Character Creator offers it in, the opener files and
// the continuation files (null for a release).
const UNITS: readonly (readonly [master: number, slot: number, opener: readonly [number, number], hold: readonly [number, number] | null])[] = [
  [11500, 236, [15737, 15738], [15739, 15740]], [11510, 236, [15747, 15748], [15739, 15740]],
  [11540, 236, [15809, 15810], [15811, 15812]], [11550, 236, [15779, 15780], [15781, 15782]],
  [11610, 236, [15819, 15820], [15821, 15822]], [11630, 236, [15799, 15800], [15801, 15802]],
  [11640, 236, [15769, 15770], [15771, 15772]], [11650, 236, [15759, 15760], [15761, 15762]],
  [11660, 236, [15935, 15936], [15871, 15872]], [11700, 238, [15995, 15996], [15987, 15988]],
  [11740, 240, [16300, 16301], [16302, 16303]], [11750, 240, [16330, 16331], [16332, 16333]],
  [11760, 240, [16380, 16381], [16382, 16383]], [11810, 240, [16320, 16321], [16322, 16323]],
  [11890, 242, [16470, 16471], [16472, 16473]], [11920, 242, [16500, 16501], null],
  [11970, 244, [16083, 16084], [16085, 16086]], [11980, 244, [16093, 16094], [16095, 16096]],
  [11990, 244, [16073, 16074], [16075, 16076]], [12000, 244, [16063, 16064], [16065, 16066]],
  [12020, 244, [16123, 16124], [16125, 16126]], [16640, 155, [15829, 15830], [15831, 15832]],
  [16660, 155, [15789, 15790], [15791, 15792]], [16670, 155, [15923, 15924], [15925, 15926]],
  [16680, 155, [15849, 15850], [15851, 15852]], [16690, 155, [15933, 15934], null],
  [16700, 155, [15879, 15880], [15881, 15882]], [16710, 155, [15945, 15946], [15947, 15948]],
  [16730, 156, [16025, 16026], [16027, 16028]], [16740, 156, [16015, 16016], [16017, 16018]],
  [16760, 157, [16360, 16361], [16362, 16363]], [16780, 157, [16392, 16393], [16394, 16395]],
  [16810, 158, [16504, 16505], [16506, 16507]],
];
const GM_D4_PARENTS = [11540, 11550, 11610, 11620, 11640, 11650, 11700, 11740, 11750, 16660, 16670];

describe("GROUND-MOVES-REMAINING-SPEC Character Creator parity (GM-D1, GM-D4, GM-D8)", () => {
  it("loads all 33 promoted custom units' opener and hold for humans and the CPU alike", () => {
    expect(UNITS).toHaveLength(33);
    for (const [master, slot, opener, hold] of UNITS) {
      const { moveset } = created({ [slot]: master });
      const attack = availableAttack(moveset, slot, combatCatalog)!;
      expect([attack.master.id, attack.master.actorFile, attack.master.receiverFile], String(master)).toEqual([master, ...opener]);
      const files = [...opener, ...(hold ?? [])];
      expect(groundGrappleClips(moveset, attack, combatCatalog), String(master)).toEqual(files);
      expect(groundGrappleClips(moveset, attack, combatCatalog, { cpu: true }), String(master)).toEqual(files);
      const ending = attackEnding(moveset, attack, clipDefinition(opener[0]).endCode, clipDefinition(opener[1]).endCode, combatCatalog);
      if (hold) {
        expect(ending.kind === "hold" || ending.kind === "pin", String(master)).toBe(true);
        const continuation = (ending as { continuation: { master: { actorFile: number; receiverFile: number } } }).continuation;
        expect([continuation.master.actorFile, continuation.master.receiverFile], String(master)).toEqual(hold);
      } else expect(ending.kind, String(master)).toBe("release");
    }
  });

  it("allocates a continuation for each of the 11 GM-D4 hold masters", () => {
    for (const master of GM_D4_PARENTS) {
      const slot = master >= 16000 ? 155 : master === 11700 ? 238 : master >= 11740 ? 240 : 236;
      const { moveset } = created({ [slot]: master });
      const continuationSlot = moveset.slots.get(slot)!.continuationSlot!;
      expect(continuationSlot, String(master)).toBeGreaterThanOrEqual(292);
      expect(moveset.slots.get(continuationSlot)?.master, String(master)).toBe(master + 1);
    }
  });

  it("keeps the hypothesis units gated: Eye Gouge, Sleeper Hold and Russian Neck Drop", () => {
    const eyeGouge = availableAttack(bradshaw.moveset, 236, combatCatalog)!;
    expect(groundGrappleClips(bradshaw.moveset, eyeGouge, combatCatalog)).toEqual([15899, 15900]);
    expect(groundGrappleClips(bradshaw.moveset, eyeGouge, combatCatalog, { cpu: true })).toBeNull();
    for (const [slot, master] of [[236, 11620], [156, 16750]] as const) {
      const { moveset } = created({ [slot]: master });
      const attack = availableAttack(moveset, slot, combatCatalog)!;
      expect(groundGrappleClips(moveset, attack, combatCatalog), String(master)).toBeNull();
      expect(groundGrappleClips(moveset, attack, combatCatalog, { cpu: true }), String(master)).toBeNull();
    }
  });

  it.each([
    { name: "Rear Naked Choke / Delay", slot: 238, master: 11700, files: [[15995, 15996], [15987, 15988]] },
    { name: "Dragon Sleeper", slot: 236, master: 11540, files: [[15809, 15810], [15811, 15812]] },
    { name: "Armbar 02", slot: 236, master: 11510, files: [[15747, 15748], [15739, 15740]] },
    { name: "Front Headlock (Special!)", slot: 155, master: 16660, files: [[15789, 15790], [15791, 15792]] },
  ])("plays a created wrestler's $name ($master in $slot) to its release", async ({ slot, master, files }) => {
    const h = host(created({ [slot]: master }));
    grab(h, slot);
    const changes = await play(h, () => free(h));
    expect(summary(changes).slice(0, 2)).toEqual([[[85, 86], files[0]], [[72, 73], files[1]]]);
    expect(changes.slice(2).map(change => change.states)).toEqual([[48, 49]]);
    expect(changes[2].files[0]).toBe(12519);
    expect(h.preview.namedGap()).toBeNull();
    expect(h.preview.handoffReason).toBeNull();
  }, 60_000);

  it("plays every promoted custom unit from its opener to its end with no named gap", async () => {
    for (const [master, slot, opener, hold] of UNITS) {
      const h = host(created({ [slot]: master }));
      // The German suplex sits in base slot 242 here, which GM-D7 leaves ungated; give it room anyway.
      grab(h, slot, master === 11920 ? { at: { x: 0, z: 120 } } : {});
      const changes = await play(h, () => free(h), 900);
      const label = `${master} in ${slot}`;
      expect(h.preview.handoffReason, label).toBeNull();
      expect(h.preview.namedGap(), label).toBeNull();
      expect(summary(changes)[0], label).toEqual([[85, 86], opener]);
      if (hold) expect(changes[1].files, label).toEqual(hold);
      expect(free(h), label).toBe(true);
      expect([48, 49], label).toContain(h.players[0].state);
    }
  }, 120_000);

  it("declines an uncertified Sleeper Hold opener before pairing or requesting clips", () => {
    const stage = vi.fn(clips.load);
    const h = host(created({ 236: 11620 }), stage);
    placeForGroundMove(h, 236);
    const [actor, receiver] = h.players;
    expect(h.preview.mat.requestGroundGrapple(actor, receiver, h.match)).toBe(false);
    expect(h.players.map(w => w.state)).toEqual([1, 49]);
    expect(h.match.engagements).toHaveLength(0);
    expect(stage).not.toHaveBeenCalled();
    expect(h.preview.handoffReason).toBeNull();
  });

  it("uses the certified face-down base opener when Russian Neck Drop is assigned in Special!", async () => {
    const h = host(created({ 156: 16750 }));
    grab(h, 156);
    const changes = await play(h, () => h.players[0].state === 85);
    const opener = availableAttack(austin.moveset, 238, combatCatalog)!;
    expect(summary(changes)).toEqual([[[85, 86], [opener.master.actorFile, opener.master.receiverFile]]]);
    expect(h.preview.activeMove(h.players[0])?.slot).toBe(238);
    expect(h.preview.handoffReason).toBeNull();
  }, 60_000);
});
