/**
 * Read-only probe: what a real-input grab does today when the attacker stands on the ringside floor.
 *
 * StrikePreview + Match (seed 7, The Rock vs Steve Austin, normalized Austin radii). Both wrestlers are put on the
 * floor (location code 2, y 0) in the ringside aisle on each side of the ring, facing each other at the ordinary
 * grab spacing; P1 taps A (weak grab) and the probe runs until the grab resolves. A second case puts the receiver in
 * the ring next to the ropes. It records states, files, engagement kind and the preview's named gap (which
 * Production Singles turns into "Match interrupted", MODE-D9). Writes $PROBE_OUT only.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { clipDefinition } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { COMBAT_MODEL_ROOT_SCALE } from "@/data/combat/skeleton";
import { loadStrikeClips, type StrikeClipLibrary } from "@/data/combat/strikeClips";
import { bearing } from "@/game/combat/geometry";
import { Match } from "@/game/combat/Match";
import { VirtualPad } from "@/game/VirtualController";
import { StrikePreview } from "@/ui/combat/strikePreview";

const OUT = process.env.PROBE_OUT ?? join(tmpdir(), "vpg-floor-probe", "floor_grab.json");
const roster = combatCatalog.wrestlers.slice(0, 4);
const bytes = async (path: string) => {
  const data = await readFile(join(process.cwd(), path));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
};

let clips: StrikeClipLibrary;
let radii: readonly number[];
beforeAll(async () => {
  [clips, radii] = await Promise.all([
    loadStrikeClips(roster.map(w => w.moveset), combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: COMBAT_MODEL_ROOT_SCALE }, bytes),
  ]);
});

type Spot = { x: number; z: number; code: number };
function run(a: Spot, r: Spot) {
  const preview = new StrikePreview(clips, () => radii, file => {
    const placement = clipDefinition(file).placement;
    if (!placement) throw new Error(`Missing catalog placement ${file}`);
    return placement;
  }, clips.load);
  const match = new Match({ seed: 7n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const spots = [a, r];
  const [actor, receiver] = [0, 1].map(index => match.addWrestler({ ...roster[index], state: 1, source: pads[index],
    regions: preview.regions,
    body: { position: { x: spots[index].x, y: spots[index].code === 2 ? 0 : 90, z: spots[index].z },
      yaw: bearing({ x: spots[1 - index].x - spots[index].x, z: spots[1 - index].z - spots[index].z }),
      speed: 2, movementStyle: 0 } }));
  for (const [w, s] of [[actor, a], [receiver, r]] as const) w.body!.loc.applyCode(s.code, w.body!.position);
  preview.motion.initializeFocus(match);
  const trace: string[] = [];
  pads[0].setInput("a", true);
  pads[0].setInput("a", false);
  for (let i = 0; i < 60 && preview.handoff === null; i++) {
    match.update();
    trace.push(`t${match.tick} ${actor.state}/${actor.body!.animation!.clip.file} ${receiver.state}/${receiver.body!.animation!.clip.file}`);
  }
  return {
    actor: { start: a, loc: actor.body!.loc.bits, state: actor.state },
    receiver: { start: r, loc: receiver.body!.loc.bits, state: receiver.state },
    engagement: actor.engagement?.kind ?? null, gap: preview.handoffReason, namedGap: preview.namedGap()?.reason ?? null,
    trace: trace.slice(-8),
  };
}

it("records floor-origin grabs", () => {
  const rows: Record<string, unknown> = {};
  // Ringside aisle on each side (skirt 280, barricade 530): both on the floor, 66 cm apart along the aisle.
  rows.floorFloorSouth = run({ x: -33, z: -400, code: 2 }, { x: 33, z: -400, code: 2 });
  rows.floorFloorEast = run({ x: 400, z: -33, code: 2 }, { x: 400, z: 33, code: 2 });
  rows.floorFloorNorth = run({ x: 33, z: 400, code: 2 }, { x: -33, z: 400, code: 2 });
  // Attacker on the floor at the skirt, receiver in the ring at the ropes.
  rows.floorToRing = run({ x: 0, z: 320, code: 2 }, { x: 0, z: 215, code: 1 });
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ note: "Floor-origin grabs today (read-only probe).", rows }, null, 1));
  expect(Object.keys(rows)).toHaveLength(4);
});
