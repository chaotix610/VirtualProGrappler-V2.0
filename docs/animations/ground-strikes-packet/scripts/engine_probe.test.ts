/**
 * Ground-strikes packet engine probe (read-only; never edits src/, tests/ or data/).
 *
 *   GS_FACTS=<work>/facts.json GS_PROBE_OUT=<work>/probe.json npx vitest run \
 *     --config docs/animations/ground-strikes-packet/scripts/vitest.probe.config.mts
 *
 * Runs ground_strikes_prototype.ts inside the real StrikePreview / Match / Recovery / Reactions code with the real
 * clips (Steve Austin attacks Chris Jericho, both on Austin's hit radii), driven by B on a VirtualPad:
 *
 * 1. `today`: what B does now next to a lying opponent (standing) and while running at him.
 * 2. `strikes`: every roster record against every posture its slots allow, 90 cm beside the target: hit update,
 *    reaction file, damage, both state sequences, the strike's distance from the torso at contact, the slides, and the
 *    pose jump into the attacker's next state, with the proposal and with VPG's present 48 hand-off, and the slides in
 *    the 30 updates after the strike, when the push is back on.
 * 3. `push`: the same with today's body push between the two wrestlers.
 * 4. `timers`: the get-up clock before the strike and after 99 -> 49 for five health levels.
 * 5. `miss`: a target that gets up before the hit window.
 * 6. `joint_byte_20`: jointStrikeConnects on the Double Axe Handle record.
 * 7. `preload`: startup clip counts and bytes today, with GS-D11 added.
 */
import { readFile, writeFile } from "node:fs/promises";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { clipDefinition } from "../../../../src/data/combat/animations";
import { combatCatalog } from "../../../../src/data/combat/catalog";
import { loadModelHitRadii } from "../../../../src/data/combat/hitRadii";
import { SINGLES_INVENTORY } from "../../../../src/data/combat/singlesRoster";
import { loadStrikeClips, strikeClipFiles } from "../../../../src/data/combat/strikeClips";
import type { StrikeClipLibrary } from "../../../../src/data/combat/strikeClips";
import type { AttackMove } from "../../../../src/game/combat/attackSelection";
import { distance } from "../../../../src/game/combat/geometry";
import { Match } from "../../../../src/game/combat/Match";
import { jointStrikeConnects } from "../../../../src/game/combat/strikeGeometry";
import { VirtualPad } from "../../../../src/game/VirtualController";
import { StrikePreview } from "../../../../src/ui/combat/strikePreview";
import { groundStrikeJoints, installGroundStrikes, patchBodyPush, REACTIONS, UNNAMED, withGroundClips } from "./ground_strikes_prototype";
import type { GroundOutcome, PrototypeOptions } from "./ground_strikes_prototype";

const POSTURE: Record<string, number> = { "face up": 46, "face down": 47, "sitting, face up": 44, "sitting, face down": 45 };
const LABELS: Record<number, string[]> = { 65: ["face up", "face down"], 66: Object.keys(POSTURE), 67: ["sitting, face up"], 68: ["sitting, face down"] };
const bytes = async (path: string) => {
  const b = await readFile(new URL(`../../../../${path}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const r1 = (v: number) => Math.round(v * 10) / 10;
const by = (id: string) => combatCatalog.wrestlers.find(w => w.profile.id === id)!;
let clips: StrikeClipLibrary, radii: readonly number[], facts: any;
const out: Record<string, unknown> = {};
let undo: (() => void) | null = null;
afterEach(() => { undo?.(); undo = null; });

beforeAll(async () => {
  facts = JSON.parse(await readFile(process.env.GS_FACTS!, "utf8"));
  const base = await loadStrikeClips([by("steve-austin").moveset, by("chris-jericho").moveset], combatCatalog, bytes);
  clips = await withGroundClips(base, facts, bytes);
  radii = await loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: 0.01 }, bytes);
}, 120_000);

function scene(options: Partial<PrototypeOptions> & { install?: boolean; code: number; gap?: number; state?: 1 | 3; health?: number }) {
  const preview = new StrikePreview(clips, () => radii, file => combatCatalog.clip(file).placement!, clips.load);
  const outcomes: GroundOutcome[] = [];
  if (options.install !== false) installGroundStrikes(preview, { mode: "human", clips, onOutcome: o => outcomes.push(o), ...options });
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const [attacker, target] = [by("steve-austin"), by("chris-jericho")].map((who, index) => match.addWrestler({ source: pads[index], ...who, state: 1,
    regions: preview.regions, body: { position: { x: index ? 0 : options.gap ?? 90, y: 90, z: 0 }, yaw: index ? 0 : -90, speed: 2, movementStyle: 0 } }));
  preview.motion.initializeFocus(match);
  preview.spirit.set(attacker, 50); preview.spirit.set(target, 50);
  if (options.health !== undefined) preview.condition.set(target, { health: options.health });
  target.setEndPosture(options.code);
  match.setState(target, 49);
  target.body!.commitPose(true);
  return { preview, match, pads, attacker, target, outcomes };
}

const torsoGap = (point: { x: number; z: number }, joints: readonly { x: number; z: number }[]) => {
  const a = joints[0], b = joints[2], dx = b.x - a.x, dz = b.z - a.z, size = dx * dx + dz * dz;
  const k = size ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / size)) : 0;
  return Math.hypot(point.x - a.x - dx * k, point.z - a.z - dz * k);
};

function play(record: any, label: string, options: Partial<PrototypeOptions>, running: boolean) {
  const move: AttackMove = { slot: 0, master: combatCatalog.masters.get(record.master)!, record: combatCatalog.records.get(record.record)! };
  const s = scene({ ...options, code: POSTURE[label], pick: slot => ({ ...move, slot }) });
  const { preview, match, pads, attacker, target } = s;
  preview.timers.extendGetUp(target, 600);
  if (running) { attacker.body!.run.direction = { x: -1, z: 0 }; match.setState(attacker, 3); attacker.body!.yaw = -90; }
  const joints = groundStrikeJoints(move.record), health = preview.condition.snapshot(target).health;
  const targetStart = { ...target.body!.position }, states: string[][] = [[], []];
  let hit: Record<string, unknown> | null = null, attackEnd: number | null = null, jump = 0, next = 0, endGap = 0;
  let ended = { target: targetStart, attacker: { ...attacker.body!.position } }, endStates: string[][] = states;
  let previous = attacker.body!.joints.map(j => ({ ...j }));
  pads[0].setInput("b", true);
  for (let u = 1; u <= 220; u++) {
    const before = attacker.state;
    match.update();
    if (u === 1) pads[0].setInput("b", false);
    [attacker, target].forEach((w, i) => { const tag = `${w.state}:${w.body!.animation!.clip.file}`; if (states[i].at(-1) !== tag) states[i].push(tag); });
    if (!hit && attacker.step === 2) {
      const pose = attacker.body!.joints, at = joints.map(j => pose[j - 1]);
      const mean = { x: at.reduce((v, p) => v + p.x, 0) / at.length, z: at.reduce((v, p) => v + p.z, 0) / at.length };
      hit = { update: u, frame: attacker.frame, strike_from_torso_cm: r1(torsoGap(mean, target.body!.joints)) };
    }
    if (attackEnd === null && [97, 98].includes(before) && ![97, 98].includes(attacker.state)) {
      attackEnd = u; next = attacker.state; endGap = distance(attacker.body!.pelvis, target.body!.pelvis);
      // The last attack pose against the first pose of the next state.
      jump = Math.max(...attacker.body!.joints.map((j, k) => Math.hypot(j.x - previous[k].x, j.y - previous[k].y, j.z - previous[k].z)));
      ended = { target: { ...target.body!.position }, attacker: { ...attacker.body!.position } };
      endStates = states.map(list => [...list]);
    }
    if (attackEnd !== null && u === attackEnd + 30) break;
    previous = attacker.body!.joints.map(j => ({ ...j }));
  }
  const outcome = s.outcomes[0];
  return { state: running ? 98 : 97, hit, reaction: outcome?.file ?? null, shift_cm: outcome ? r1(outcome.shift) : null, next, end_update: attackEnd,
    damage: health - preview.condition.snapshot(target).health, end_gap_cm: r1(endGap), handoff_joint_jump_cm: r1(jump),
    attacker_states: endStates[0], target_states: endStates[1],
    target_moved_cm: r1(Math.hypot(ended.target.x - targetStart.x, ended.target.z - targetStart.z)),
    next_30_updates: { target_moved_cm: r1(Math.hypot(target.body!.position.x - ended.target.x, target.body!.position.z - ended.target.z)),
      attacker_moved_cm: r1(Math.hypot(attacker.body!.position.x - ended.attacker.x, attacker.body!.position.z - ended.attacker.z)) },
    halted: preview.handoffReason };
}

describe("ground-strikes packet engine probe", () => {
  it("records what B does today next to and running at a lying opponent", () => {
    const rows: unknown[] = [];
    for (const [label, code] of Object.entries(POSTURE)) {
      const s = scene({ install: false, code });
      s.preview.timers.extendGetUp(s.target, 600);
      s.pads[0].setInput("b", true);
      const seen: number[] = [];
      for (let u = 0; u < 40; u++) { s.match.update(); if (u === 1) s.pads[0].setInput("b", false); if (seen.at(-1) !== s.attacker.state) seen.push(s.attacker.state); }
      rows.push({ target: label, attacker_states: seen, file: s.attacker.body!.animation!.clip.file, target_state: s.target.state,
        strike_effects: s.preview.strikeEffects });
      const t = scene({ install: false, code, gap: 125 });
      t.preview.timers.extendGetUp(t.target, 600);
      t.attacker.body!.run.direction = { x: -1, z: 0 }; t.match.setState(t.attacker, 3);
      t.pads[0].setInput("b", true);
      const run: number[] = [];
      for (let u = 0; u < 20; u++) { t.match.update(); if (run.at(-1) !== t.attacker.state) run.push(t.attacker.state); }
      rows.push({ target: label, running: true, attacker_states: run, stopped_at_cm: r1(distance(t.attacker.body!.pelvis, t.target.body!.pelvis)) });
    }
    out.today = rows;
    expect(rows).toHaveLength(8);
  });

  it("plays every roster ground strike through the prototype", () => {
    undo = patchBodyPush();
    const rows: any[] = [];
    for (const record of Object.values<any>(facts.records).filter(r => r.reference_uses > 0)) {
      for (const label of LABELS[record.category]) {
        const proposal = play(record, label, {}, record.category === 66);
        const today = play(record, label, { steer: false, getUp: false }, record.category === 66);
        rows.push({ record: record.record, name: record.name, target: label, ...proposal,
          without_steer: { hit_update: (today.hit as any)?.update ?? null, strike_from_torso_cm: (today.hit as any)?.strike_from_torso_cm ?? null },
          ending_through_48: { next: today.next, handoff_joint_jump_cm: today.handoff_joint_jump_cm } });
      }
    }
    out.strikes = rows;
    for (const row of rows) {
      expect(row.halted, `${row.record} ${row.target}`).toBeNull();
      expect(row.hit, `${row.record} ${row.target} never hit`).not.toBeNull();
      expect(row.damage).toBeGreaterThan(0);
    }
  }, 120_000);

  it("plays the same strikes with today's body push", () => {
    const rows: unknown[] = [];
    for (const record of Object.values<any>(facts.records).filter(r => r.reference_uses > 0 && r.category !== 66)) {
      const label = LABELS[record.category][0], row = play(record, label, {}, false);
      rows.push({ record: record.record, name: record.name, target: label, target_moved_cm: row.target_moved_cm, end_gap_cm: row.end_gap_cm,
        strike_from_torso_cm: (row.hit as any)?.strike_from_torso_cm ?? null });
    }
    out.push = rows;
  }, 60_000);

  it("records the get-up clock after a ground strike", () => {
    undo = patchBodyPush();
    const rows: unknown[] = [];
    for (const health of [255, 180, 120, 60, 20]) {
      const s = scene({ code: 46, health });
      s.preview.condition.set(s.target, { health, lastDamage: 40 });
      s.preview.timers.extendGetUp(s.target, 100);
      const first = s.preview.timers.snapshot(s.target);
      s.pads[0].setInput("b", true); s.match.update(); s.pads[0].setInput("b", false);
      const seq: string[] = [`${s.target.state}`]; let back: unknown = null, up: number | null = null, free: number | null = null, hitAt: number | null = null;
      for (let u = 2; u < 160; u++) {
        s.match.update();
        if (seq.at(-1) !== `${s.target.state}`) {
          seq.push(`${s.target.state}`);
          if (s.target.state === 99) hitAt = u;
          if (s.target.state === 49) back = s.preview.timers.snapshot(s.target);
          if (s.target.state === 1) up ??= u;
        }
        if (s.attacker.state === 1) free ??= u;
        if (up !== null && free !== null) break;
      }
      rows.push({ health, before: first, after: back, target_states: seq, hit_update: hitAt, target_standing_update: up, attacker_free_update: free });
    }
    out.timers = rows;
    expect(rows).toHaveLength(5);
  });

  it("misses a target that gets up before the window", () => {
    undo = patchBodyPush();
    const s = scene({ code: 46 });
    const spirit = s.preview.spirit.snapshot(s.attacker).spirit, health = s.preview.condition.snapshot(s.target).health;
    s.preview.timers.extendGetUp(s.target, 6);
    s.pads[0].setInput("b", true); s.match.update(); s.pads[0].setInput("b", false);
    const seen: number[] = [s.attacker.state], other: number[] = [s.target.state];
    for (let u = 0; u < 60; u++) { s.match.update(); if (seen.at(-1) !== s.attacker.state) seen.push(s.attacker.state); if (other.at(-1) !== s.target.state) other.push(s.target.state); }
    out.miss = { record: s.outcomes[0].record, hit: s.outcomes[0].hit, attacker_states: seen, target_states: other, miss_spirit: s.outcomes.length
      ? combatCatalog.records.get(s.outcomes[0].record)!.diveMissSpirit : null, spirit_before: spirit,
      spirit_after_60: s.preview.spirit.snapshot(s.attacker).spirit, target_health_change: s.preview.condition.snapshot(s.target).health - health };
    expect(s.outcomes[0].hit).toBe(false);
  });

  it("shows jointStrikeConnects rejecting the list byte of the Double Axe Handle", () => {
    const pose = clips.get(12519).frames[0], record = combatCatalog.records.get(1172)!;
    let error = "";
    try { jointStrikeConnects(record.strikePoints, pose, radii, pose, radii); } catch (e) { error = String(e); }
    out.joint_byte_20 = { record: 1172, strike_points: record.strikePoints, error, expanded: groundStrikeJoints(record) };
    expect(error).toMatch(/Invalid strike joint/);
  });

  it("measures the startup preload", async () => {
    const size = async (file: number) => (await bytes(clipDefinition(file).path)).byteLength;
    const total = async (files: readonly number[]) => r1((await Promise.all(files.map(size))).reduce((a, b) => a + b, 0) / 1024);
    const slots = [209, 210, 211, 212, 213, 214, 215, 216], rows: unknown[] = [];
    const reaction = (await Promise.all([...REACTIONS.map(size), ...Object.keys(UNNAMED).map(async f =>
      (await bytes(`assets/animations/${facts.unnamed_sitting_reactions[f].path}`)).byteLength)])).reduce((a, b) => a + b, 0) / 1024;
    const inventory = SINGLES_INVENTORY.map(entry => by(entry.movesetDonor ?? entry.id).moveset);
    for (const [label, sets] of [["steve-austin + aki-man (Austin's moveset)", [by("steve-austin").moveset]],
      ["essa-rios + andre-the-giant", [by("essa-rios").moveset, by("andre-the-giant").moveset]], ["all 23 playable", inventory]] as const) {
      const now = strikeClipFiles(sets, combatCatalog), have = new Set(now);
      const added = [...new Set(sets.flatMap(m => slots.map(slot => combatCatalog.masters.get(m.slots.get(slot)!.master)!.actorFile)))].filter(f => !have.has(f));
      rows.push({ movesets: label, files_today: now.length, kib_today: await total(now), attack_files_added: added.length, attack_kib_added: await total(added) });
    }
    out.preload = { rows, reaction_files: REACTIONS.filter(f => !strikeClipFiles([], combatCatalog).includes(f)).length + Object.keys(UNNAMED).length,
      reaction_kib: r1(reaction) };
  }, 60_000);

  it("writes the record", async () => {
    await writeFile(process.env.GS_PROBE_OUT!, JSON.stringify(out, null, 1));
    expect(Object.keys(out)).toHaveLength(7);
  });
});
