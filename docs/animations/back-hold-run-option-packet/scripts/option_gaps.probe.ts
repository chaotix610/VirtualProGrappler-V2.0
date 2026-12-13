/**
 * Read-only probe: what each lock-up option button does today in an ordinary front and back hold.
 *
 * Same harness as tests/combat/backCornerCounter.test.ts (StrikePreview + Match, seed 7, The Rock holding
 * Steve Austin, normalized Austin radii, `prepareLockup` + six positioning updates). For each hold and each option
 * button it taps the button once and records the preview's named gap (which Production Singles turns into
 * "Match interrupted", MODE-D9), the resulting states/files and the pick timer. Writes $PROBE_OUT only.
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
import { rotate } from "@/game/combat/geometry";
import type { HoldBits } from "@/game/combat/grapples";
import { Match } from "@/game/combat/Match";
import { VirtualPad, type VirtualInput } from "@/game/VirtualController";
import { StrikePreview } from "@/ui/combat/strikePreview";

const OUT = process.env.PROBE_OUT ?? join(tmpdir(), "vpg-back-hold-probe", "option_gaps.json");
const roster = combatCatalog.wrestlers.slice(0, 4);
const hold: HoldBits = { back: false, turnbuckle: false, attackerOnApron: false, defenderOnApron: false,
  strong: false, specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false };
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

function setup() {
  const preview = new StrikePreview(clips, () => radii, file => {
    const placement = clipDefinition(file).placement;
    if (!placement) throw new Error(`Missing catalog placement ${file}`);
    return placement;
  }, clips.load);
  const match = new Match({ seed: 7n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const [actor, target] = [0, 1].map(index => match.addWrestler({ ...roster[index], state: 1, source: pads[index],
    regions: preview.regions,
    body: { position: rotate({ x: 0, y: 90, z: index * 145 }, 0), yaw: 0, speed: 2, movementStyle: 0 } }));
  preview.motion.initializeFocus(match);
  const tick = (n = 1) => { for (let i = 0; i < n; i++) match.update(); };
  return { preview, match, pads, actor, target, tick };
}

it("records each lock-up option button in ordinary front and back holds", () => {
  const rows: unknown[] = [];
  for (const back of [false, true]) for (const key of ["cDown", "l", "cUp", "cRight"] as VirtualInput[]) {
    const h = setup();
    const pair = h.preview.grapples.prepareLockup(h.actor, h.target, { ...hold, back }, h.match)!();
    h.tick(6);
    const before = { states: [h.actor.state, h.target.state], pickTimer: pair.pickTimer };
    h.pads[0].setInput(key, true);
    h.pads[0].setInput(key, false);
    h.tick();
    rows.push({
      hold: back ? "back" : "front", button: key, before,
      gap: h.preview.handoffReason, namedGap: h.preview.namedGap()?.reason ?? null,
      after: { states: [h.actor.state, h.target.state],
        files: [h.actor.body!.animation!.clip.file, h.target.body!.animation!.clip.file], pickTimer: pair.pickTimer },
    });
  }
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ note: "Lock-up option buttons today (read-only probe).", rows }, null, 1));
  expect(rows).toHaveLength(8);
});
