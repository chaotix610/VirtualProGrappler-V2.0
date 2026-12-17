/**
 * Ground-grapple packet engine probe (read-only; never edits src/, tests/ or data/).
 *
 *   GG_PROBE_OUT=<work>/engine_probe.json npx vitest run \
 *     --config docs/animations/ground-grapples-packet/scripts/vitest.probe.config.mts
 *
 * Plays the four Package G reviewed ground moves through the real StrikePreview / Mat / PairedMoves code
 * (ground setup 12168 -> move 85/86 -> hold or pin continuation) at two world headings, and records every
 * update's state, clip file, body position/yaw and world joints for both wrestlers. The packet uses the
 * recorded per-update joint steps to validate its Python model of the engine handoffs (receiver-anchored move
 * start, root-motion body travel, end turns, and the actor-anchored continuation placement). It also records the
 * real CPU capability certificate's ground openers (buildHostCapabilityCertificate) for all 23 playable Singles
 * movesets against Steve Austin, to check the packet's Python certificate replica.
 * Fixture set-up copies tests/combat/strikeClips.test.ts ("runs ground setup into reviewed slot ...").
 */
import { readFile, writeFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { combatCatalog } from "../../../../src/data/combat/catalog";
import { loadStrikeClips } from "../../../../src/data/combat/strikeClips";
import { loadModelHitRadii } from "../../../../src/data/combat/hitRadii";
import { StrikePreview } from "../../../../src/ui/combat/strikePreview";
import { buildHostCapabilityCertificate } from "../../../../src/ui/combat/matchBootstrap";
import { SINGLES_INVENTORY } from "../../../../src/data/combat/singlesRoster";
import { Match } from "../../../../src/game/combat/Match";
import { rotate } from "../../../../src/game/combat/geometry";
import { VirtualPad } from "../../../../src/game/VirtualController";
import type { StrikeClipLibrary } from "../../../../src/data/combat/strikeClips";

const roster = combatCatalog.wrestlers.slice(0, 4), movesets = roster.map(w => w.moveset);
const bytes = async (path: string) => {
  const buffer = await readFile(new URL(`../../../../${path}`, import.meta.url));
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
};
let clips: StrikeClipLibrary, radii: readonly number[];
beforeAll(async () => {
  [clips, radii] = await Promise.all([loadStrikeClips(movesets, combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: 0.01 }, bytes)]);
});
const catalogPlacement = (file: number) => {
  const placement = combatCatalog.clip(file).placement;
  if (!placement) throw new Error(`File ${file} lacks paired placement`);
  return placement;
};

const cases = [
  { slot: 236, owner: 1, code: 46, z: -75 },
  { slot: 238, owner: 0, code: 47, z: 75 },
  { slot: 240, owner: 0, code: 46, z: 75 },
  { slot: 246, owner: 0, code: 45, z: 75 },
];
const round = (v: number) => Math.round(v * 100) / 100;

describe("ground-grapple packet engine probe", () => {
  it("records the reviewed ground moves through the real engine", async () => {
    const out: unknown[] = [];
    for (const yaw of [0, 90]) for (const c of cases) {
      const preview = new StrikePreview(clips, () => radii, catalogPlacement, clips.load);
      const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
      const competitors = [roster[c.owner], roster[1 - c.owner]];
      const players = [0, 1].map(index => match.addWrestler({ source: new VirtualPad(), ...competitors[index], state: 1,
        regions: preview.regions, body: { position: { x: 0, y: 90, z: index * 66 }, yaw: index * 180, speed: 2, movementStyle: 0 } }));
      preview.motion.initializeFocus(match);
      const [actor, receiver] = players;
      Object.assign(actor.body!.position, rotate({ x: 0, y: 0, z: c.z }, yaw), { y: 90 });
      Object.assign(receiver.body!.position, { x: 0, y: 90, z: 0 });
      receiver.body!.yaw = yaw;
      receiver.setEndPosture(c.code);
      match.setState(receiver, 49);
      preview.timers.extendGetUp(receiver, 400);
      expect(preview.mat.requestGroundGrapple(actor, receiver, match)).toBe(true);
      const frames: unknown[] = [];
      const snap = () => frames.push(players.map(w => ({
        state: w.state, file: w.body!.animation!.clip.file, frame: w.frame,
        position: [round(w.body!.position.x), round(w.body!.position.z)], yaw: round(w.body!.yaw),
        joints: w.body!.joints.map(j => [round(j.x), round(j.y), round(j.z)]),
      })));
      snap();
      for (let u = 0; u < 260; u++) {
        if (preview.loadingMove) await new Promise(resolve => setTimeout(resolve, 5));
        let spins = 0;
        while (preview.loadingMove && spins++ < 400) await new Promise(resolve => setTimeout(resolve, 5));
        match.update();
        snap();
        if (actor.state === 48 && receiver.state === 49) break;
        if (preview.handoffReason) break;
      }
      out.push({ slot: c.slot, owner: competitors[0].profile.id, code: c.code, start_offset_cm: c.z, yaw,
        handoff: preview.handoffReason, frames });
    }
    const austin = combatCatalog.wrestlers.find(w => w.profile.id === "steve-austin")!;
    const certificates: Record<string, number[]> = {};
    for (const entry of SINGLES_INVENTORY) {
      const source = combatCatalog.wrestlers.find(w => w.profile.id === (entry.movesetDonor ?? entry.id))!;
      const cert = buildHostCapabilityCertificate(source, [austin], { clips, directed: true, pinSupported: true,
        submissionCrawlSupported: false });
      certificates[entry.id] = cert.groundOpeners.map(opener => opener.slot).sort((a, b) => a - b);
    }
    const dest = process.env.GG_PROBE_OUT;
    if (dest) await writeFile(dest, JSON.stringify({ cases: out, certificates }));
    expect(out.length).toBe(8);
  }, 120_000);
});
