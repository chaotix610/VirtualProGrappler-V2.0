/**
 * Read-only 30 Hz recorder for the BLEND-D9-D3 pin kick-out turn packet.
 *
 * Mirrors `tests/combat/strikeClips.test.ts` "plays cover %i through entry, hold, kick-out": two-wrestler
 * StrikePreview + Match (seed 42, The Rock as the pinning actor and Steve Austin as the pinned receiver, normalized
 * Austin hit radii, strict catalog placement), the receiver lying face up (end code 46) at the origin with the actor
 * at the approach offset, `sandboxRefereeCount = 0`, and no input, so the hold count runs out and the shared
 * kick-out pair plays. Four approaches (cover entries 12256/12266/12276/12286) at four world headings
 * (0, 90, 180, 275 degrees, as in the rollover test).
 *
 * Every committed tick records, per wrestler: state, clip file and frame, position, yaw, the committed world pose
 * (19 joints, game units), the Form L channels (pelvis world rotation including yaw, local rotations, local
 * translations in metres), last end code and face-down posture. It also records the catalog/timing facts of every
 * clip involved. Nothing in the repository is written; the JSON goes to $PROBE_OUT.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { clipDefinition } from "@/data/combat/animations";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { loadStrikeClips, type StrikeClipLibrary } from "@/data/combat/strikeClips";
import { Match } from "@/game/combat/Match";
import { multiplyQuaternion } from "@/game/combat/animation";
import { DEGREES, rotate, type Vec3 } from "@/game/combat/geometry";
import type { Wrestler } from "@/game/combat/Wrestler";
import { VirtualPad } from "@/game/VirtualController";
import { StrikePreview } from "@/ui/combat/strikePreview";

const OUT = process.env.PROBE_OUT ?? join(tmpdir(), "vpg-pin-kickout-probe", "kickout_recordings.json");
const roster = combatCatalog.wrestlers.slice(0, 4);
const movesets = roster.map(w => w.moveset);
const bytes = async (path: string) => {
  const data = await readFile(join(process.cwd(), path));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
};

let clips: StrikeClipLibrary;
let radii: readonly number[];
beforeAll(async () => {
  [clips, radii] = await Promise.all([
    loadStrikeClips(movesets, combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: 0.01 }, bytes),
  ]);
});

const catalogPlacement = (file: number) => {
  const placement = combatCatalog.clip(file).placement;
  if (!placement) throw new Error(`Paired file ${file} lacks placement`);
  return placement;
};

function previewMatch() {
  const preview = new StrikePreview(clips, () => radii, catalogPlacement, clips.load);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const players = pads.map((source, index) => match.addWrestler({
    source, ...roster[index], state: 1, regions: preview.regions,
    body: { position: { x: 0, y: 90, z: index * 66 }, yaw: index * 180, speed: 2, movementStyle: 0 },
  }));
  preview.motion.initializeFocus(match);
  return { preview, match, players };
}

const r = (v: number, k = 1e8) => Math.round(v * k) / k;
const v3 = (p: Readonly<Vec3>, k = 1e6) => [r(p.x, k), r(p.y, k), r(p.z, k)];

function snapshot(w: Wrestler, tick: number) {
  const b = w.body!, player = b.animation!, ch = b.poseChannels;
  return {
    tick, state: w.state, file: player.clip.file, frame: w.frame, loop: player.loop,
    position: v3(b.position), yaw: r(b.yaw), lastEndCode: w.lastEndCode ?? null, faceDown: w.posture.faceDown,
    pose: b.pose.map(p => v3(p)),
    channels: ch ? {
      pelvisRotation: ch.pelvisRotation.map(q => r(q)),
      rotations: ch.rotations.map(q => q.map(c => r(c))),
      translations: ch.translations.map(t => v3(t, 1e9)),
    } : null,
  };
}

const ENTRIES = [12256, 12266, 12276, 12286] as const;
const APPROACHES = [{ x: 0, z: -85 }, { x: 85, z: 0 }, { x: 0, z: 85 }, { x: -85, z: 0 }] as const;
const HEADINGS = [0, 90, 180, 275] as const;
const AFTER = 8;

it("records the pin kick-out, rope-break and rollover seams at four headings", async () => {
  const cases: unknown[] = [];
  for (const reason of ["kickOut", "ropeBreak"] as const)
  for (const [index, entry] of ENTRIES.entries()) for (const heading of HEADINGS) {
    const h = previewMatch();
    const [actor, receiver] = h.players;
    Object.assign(actor.body!.position, rotate({ ...APPROACHES[index], y: 0 }, heading), { y: 90 });
    Object.assign(receiver.body!.position, { x: 0, y: 90, z: 0 });
    receiver.body!.yaw = heading;
    receiver.setEndPosture(46);
    h.match.setState(receiver, 49);
    h.preview.timers.extendGetUp(receiver, 120);
    h.preview.sandboxRefereeCount = 0;
    expect(h.preview.mat.startPin(actor, receiver, h.match)).not.toBeNull();
    type Tick = { actor: ReturnType<typeof snapshot>; receiver: ReturnType<typeof snapshot> };
    const ticks: Tick[] = [];
    const record = () => ticks.push({ actor: snapshot(actor, h.match.tick), receiver: snapshot(receiver, h.match.tick) });
    record();
    let releaseTick = -1, handoffTick = -1, shifted = false, holdTicks = 0;
    for (let guard = 0; guard < 400; guard++) {
      h.match.update();
      // Rope break as in strikeClips.test.ts: one hold update, then move the pair so the receiver meets the east ropes.
      const phase = h.preview.mat.pinSnapshot(receiver)?.phase;
      if (phase === "hold") holdTicks++;
      if (reason === "ropeBreak" && !shifted && holdTicks === 2) {
        const shift = 240 - receiver.body!.position.x;
        actor.body!.position.x += shift;
        receiver.body!.position.x += shift;
        shifted = true;
      }
      record();
      if (releaseTick < 0 && phase === "release") releaseTick = h.match.tick;
      if (handoffTick < 0 && actor.state !== 68) handoffTick = h.match.tick;
      if (handoffTick >= 0 && h.match.tick >= handoffTick + AFTER) break;
    }
    expect(releaseTick).toBeGreaterThan(0);
    expect(handoffTick).toBeGreaterThan(releaseTick);
    const release = entry + (reason === "kickOut" ? 4 : 6);
    expect(ticks.find(t => t.actor.tick === releaseTick)!.actor.file).toBe(release);
    const atHandoff = ticks.find(t => t.actor.tick === handoffTick)!;
    expect(atHandoff.receiver.state).toBe(49);
    if (reason === "kickOut") {
      expect(atHandoff.actor.state).toBe(49);
      expect(atHandoff.actor.file).toBe(entry === 12276 ? 12521 : 12520);
    } else {
      expect(atHandoff.actor.state).toBe(48);
    }
    cases.push({ reason, approach: index + 1, entry, release: [release, release + 1], heading, releaseTick, handoffTick, ticks });
  }
  // Control: the rollover 54/55 completion path (strikeClips.test.ts "preserves rollover head/feet"), both directions.
  for (const faceDown of [false, true]) for (const [index, approach] of APPROACHES.entries()) for (const heading of HEADINGS) {
    const h = previewMatch();
    const [actor, receiver] = h.players;
    const offset = faceDown ? { x: -approach.x, z: -approach.z } : approach;
    Object.assign(actor.body!.position, rotate({ ...offset, y: 0 }, heading), { y: 90 });
    Object.assign(receiver.body!.position, { x: 0, y: 90, z: 0 });
    receiver.body!.yaw = heading;
    receiver.setEndPosture(faceDown ? 47 : 46);
    h.match.setState(receiver, 49);
    h.preview.timers.extendGetUp(receiver, 120);
    expect(h.preview.mat.requestRollover(actor, h.match)).toBe(true);
    const base = (faceDown ? 12358 : 12366) + index * 2;
    type Tick = { actor: ReturnType<typeof snapshot>; receiver: ReturnType<typeof snapshot> };
    const ticks: Tick[] = [{ actor: snapshot(actor, h.match.tick), receiver: snapshot(receiver, h.match.tick) }];
    expect(ticks[0].actor.file).toBe(base);
    const startTick = h.match.tick;
    let handoffTick = -1;
    for (let guard = 0; guard < 200; guard++) {
      h.match.update();
      ticks.push({ actor: snapshot(actor, h.match.tick), receiver: snapshot(receiver, h.match.tick) });
      if (handoffTick < 0 && actor.state !== 54) handoffTick = h.match.tick;
      if (handoffTick >= 0 && h.match.tick >= handoffTick + AFTER) break;
    }
    const atHandoff = ticks.find(t => t.actor.tick === handoffTick)!;
    expect([atHandoff.actor.state, atHandoff.receiver.state]).toEqual([48, 49]);
    cases.push({ reason: faceDown ? "rolloverFromFaceDown" : "rolloverFromFaceUp", approach: index + 1, entry: base,
      release: [base, base + 1], heading, releaseTick: startTick, handoffTick, ticks });
  }
  const files = [...ENTRIES.flatMap(e => [e, e + 1, e + 2, e + 3, e + 4, e + 5, e + 6, e + 7]),
    ...Array.from({ length: 16 }, (_, i) => 12358 + i), 12519, 12520, 12521];
  const timing = Object.fromEntries(files.map(file => {
    const d = clipDefinition(file);
    const c = combatCatalog.clip(file);
    return [file, {
      length: d.length, playedHalfFrames: d.playedHalfFrames, endCode: d.endCode, endTurn: d.endTurn,
      timingSource: d.timingSource, placement: c.placement ?? null,
    }];
  }));
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({
    note: "BLEND-D9-D3 pin kick-out recordings (read-only probe); poses in game units, channels in metres.",
    actor: roster[0].profile.name ?? "actor", receiver: roster[1].profile.name ?? "receiver",
    timing, cases, yawFits: await yawFits(),
  }));
  expect(cases).toHaveLength(64);
});

/**
 * BLEND-D9-CONTINUITY-TRIAGE.md §2.2 closed-form yaw fit, reproduced exactly: the actor's local pelvis rotation at
 * the sampled endpoint against the recovery pose's frame 0, after a world-Y turn δ. With a = dot(qOut, qIn) and
 * b = dot(qOut, Y(180)·qIn), δ = 2·atan2(b, a) maximizes |a·cos(δ/2) + b·sin(δ/2)|. Both the triage endpoint
 * min(length, playedHalfFrames) and the runtime's last drawn frame (length − 1) are reported.
 */
async function yawFits() {
  const pairs = [[12260, 12520], [12270, 12520], [12280, 12521], [12290, 12520]] as const;
  const fits: Record<string, unknown> = {};
  for (const [file, lying] of pairs) {
    await clips.load([file, lying]);
    const [pin, rest] = [clips.get(file), clips.get(lying)];
    const qIn = rest.localChannels![0].rotations[0];
    const flipped = multiplyQuaternion([0, 1, 0, 0], qIn);
    const dot = (p: readonly number[], q: readonly number[]) => p.reduce((s, v, i) => s + v * q[i], 0);
    const at = (frame: number) => {
      const qOut = pin.localChannels![frame].rotations[0];
      const a = dot(qOut, qIn), b = dot(qOut, flipped);
      const delta = 2 * Math.atan2(b, a) / DEGREES;
      const turn = ((delta + 180) % 360 + 360) % 360 - 180;
      return { frame, turnDeg: r(turn, 1e5), residualDeg: r(2 * Math.acos(Math.min(1, Math.hypot(a, b))) / DEGREES, 1e3),
        atZeroDeg: r(2 * Math.acos(Math.min(1, Math.abs(a))) / DEGREES, 1e3) };
    };
    const d = clipDefinition(file);
    fits[file] = { lying, triageEndpoint: at(Math.min(d.length, d.playedHalfFrames)), lastDrawn: at(d.length - 1) };
  }
  return fits;
}
