/**
 * Executable design note. Teaching focus: pick-up (56/57) eligibility, branching, alignment,
 * endings, timer restoration, shared boundaries, and transition protection.
 * File: tests/combat/pickUp.test.ts
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { PICK_UP_FILES } from "@/data/combat/pickUp";
import { loadStrikeClips } from "@/data/combat/strikeClips";
import type { StrikeClipLibrary } from "@/data/combat/strikeClips";
import type { ClipLibrary } from "@/game/combat/animation";
import { angleDifference, bearing, distance, heading, rotate } from "@/game/combat/geometry";
import type { Vec2, Vec3 } from "@/game/combat/geometry";
import { BUTTON } from "@/game/combat/input/buttons";
import type { PadSnapshot } from "@/game/combat/input/inputWords";
import { Match } from "@/game/combat/Match";
import { PICK_UP_ROLL_MAX_HEALTH, pickUpReversalChance } from "@/game/combat/reversalRules";
import { strikeCandidates } from "@/game/combat/strikeGeometry";
import { inTransition } from "@/game/combat/transitions";
import { STATE } from "@/game/combat/types";
import type { Wrestler } from "@/game/combat/Wrestler";
import { StrikePreview, type CombatGap, type StrikePreviewHooks } from "@/ui/combat/strikePreview";

const repo = new URL("../../", import.meta.url);
const readBytes = async (path: string): Promise<ArrayBuffer> => {
  const buf = await readFile(new URL(path, repo));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
};
const roster = combatCatalog.wrestlers.slice(0, 3);

let clips: StrikeClipLibrary;
let radii: readonly number[];

beforeAll(async () => {
  [clips, radii] = await Promise.all([
    loadStrikeClips(roster.map(w => w.moveset), combatCatalog, readBytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: 0.01 }, readBytes),
  ]);
});

class TestPad {
  buttons = 0;
  private last = 0;
  sample(): PadSnapshot {
    const pressed = this.buttons & ~this.last;
    this.last = this.buttons;
    return { down: this.buttons, pressed, stick: { x: 0, y: 0 } };
  }
}

interface RigOptions {
  code?: number;
  floor?: boolean;
  actorControl?: "human" | "cpu";
  hooks?: StrikePreviewHooks;
  clipLibrary?: ClipLibrary;
  count?: 2 | 3;
}

function rig(options: RigOptions = {}) {
  const gaps: CombatGap[] = [];
  const lib = options.clipLibrary ?? clips;
  const hooks: StrikePreviewHooks = {
    pickUp: true,
    onGap: gap => gaps.push(gap),
    ...options.hooks,
  };
  const preview = new StrikePreview(
    lib,
    () => radii,
    file => combatCatalog.clip(file).placement!,
    clips.load,
    hooks,
  );
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const count = options.count ?? 2;
  const pads = Array.from({ length: count }, () => new TestPad());
  const y = options.floor ? 0 : 90;
  const wrestlers = Array.from({ length: count }, (_, i) =>
    match.addWrestler({
      source: pads[i],
      control: i === 0 && options.actorControl === "cpu" ? { kind: "cpu", writePad: () => {} } : { kind: "human" },
      ...roster[i],
      state: 1,
      regions: preview.regions,
      body: { position: { x: 0, y, z: i * 80 }, yaw: i * 180, speed: 2, movementStyle: 0 },
    }),
  );
  preview.motion.initializeFocus(match);
  if (options.floor) {
    for (const w of wrestlers) w.body!.loc.applyCode(2, w.body!.position);
  }
  const [a, b] = wrestlers;
  a.body!.position.x = 0; a.body!.position.z = -80; a.body!.yaw = 0;
  b.body!.position.x = 0; b.body!.position.z = 0; b.body!.yaw = 0;
  b.setEndPosture(options.code ?? 46);
  match.setState(b, STATE.LYING);
  preview.timers.extendGetUp(b, 400);
  for (const w of wrestlers) {
    w.body!.previousPosition = { ...w.body!.position };
    w.body!.previousYaw = w.body!.yaw;
    w.body!.commitPose(true);
  }
  return { preview, match, a, b, c: wrestlers[2] ?? null, pads, pad: pads[0], gaps };
}

function pelvisAt(w: Wrestler, to: Vec2): void {
  w.body!.rebasePelvis(to);
  w.body!.previousPosition = { ...w.body!.position };
  w.body!.commitPose(true);
}

function besideTarget(a: Wrestler, b: Wrestler, gap: number, bearingDeg: number): void {
  const p = b.body!.pelvis;
  const o = rotate({ x: 0, y: 0, z: gap }, b.body!.yaw + bearingDeg);
  a.body!.yaw = bearing({ x: -o.x, z: -o.z });
  pelvisAt(a, { x: p.x + o.x, z: p.z + o.z });
  a.body!.previousYaw = a.body!.yaw;
  a.body!.commitPose(true);
}

const maxJointStep = (from: readonly Vec3[], to: readonly Vec3[]): number =>
  Math.max(...to.map((j, i) => Math.hypot(j.x - from[i].x, j.y - from[i].y, j.z - from[i].z)));

describe("pick-up (56/57) — PICKUP-AND-STEPOVER-SPEC PS-D1..PS-D9, PS-D14..PS-D15", () => {
  it("enters 56/57 on fresh R at 70 and 99 cm, and guards on 100 cm, held R, CPU writer, hook off, or already in 76", () => {
    for (const gap of [70, 99]) {
      const r = rig();
      besideTarget(r.a, r.b, gap, 90);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect([r.a.state, r.b.state], `gap ${gap}`).toEqual([STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER]);
      expect(r.a.body!.animation!.clip.file).toBe(12248);
      expect(r.b.body!.animation!.clip.file).toBe(12249);
    }

    // 100 cm -> guards on same update.
    {
      const r = rig();
      besideTarget(r.a, r.b, 100, 90);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect(r.a.state).toBe(STATE.GUARD);
      expect(r.b.state).toBe(STATE.LYING);
    }

    // R held from previous update -> stays in 76, never enters 56.
    {
      const r = rig();
      besideTarget(r.a, r.b, 120, 90);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect(r.a.state).toBe(STATE.GUARD);
      besideTarget(r.a, r.b, 80, 90);
      r.match.update();
      expect(r.a.state).toBe(STATE.GUARD);
      expect(r.b.state).toBe(STATE.LYING);
    }

    // R held from previous update when entering state 1 (e.g. out of 48) -> guards, never picks up.
    {
      const r = rig();
      besideTarget(r.a, r.b, 80, 90);
      r.match.setState(r.a, STATE.BACK_TO_STANCE);
      r.pad.buttons = BUTTON.R;
      r.match.update(); // 48 finishes -> enters 1 with R already down in InputWords history
      expect(r.a.state).toBe(STATE.STANDING);
      r.match.update(); // standing sees down=R, pressed=0 -> guards on same update
      expect(r.a.state).toBe(STATE.GUARD);
      expect(r.b.state).toBe(STATE.LYING);
    }

    // CPU writer -> guards on same update by default (PS-D14), enters 56/57 when pickUpAllowed opts it in (CPU-D1).
    {
      const r = rig({ actorControl: "cpu" });
      besideTarget(r.a, r.b, 80, 90);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect(r.a.state).toBe(STATE.GUARD);
    }
    {
      const r = rig({ actorControl: "cpu", hooks: { pickUp: true, pickUpAllowed: () => true } });
      besideTarget(r.a, r.b, 80, 90);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect([r.a.state, r.b.state]).toEqual([STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER]);
    }

    // Default StrikePreview (hooks.pickUp off) -> guards on same update (PS-D14).
    {
      const r = rig({ hooks: { pickUp: false } });
      besideTarget(r.a, r.b, 80, 90);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect(r.a.state).toBe(STATE.GUARD);
    }
  });

  it("checks facing cone (45 deg), zero gap, surface, apron, state 24 / 79, and Run priority over R (PS-D3)", () => {
    // Post-focus yaw: faceFocus turns up to turnLimit (30 deg) toward target before StrikeInput runs.
    // Start 75 deg off -> after 30 deg turn, 45 deg off -> eligible!
    {
      const r = rig();
      besideTarget(r.a, r.b, 80, 90);
      const exactYaw = r.a.body!.yaw;
      r.a.body!.yaw = exactYaw + 75;
      r.a.body!.commitPose(true);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect([r.a.state, r.b.state]).toEqual([STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER]);
    }

    // Start 77 deg off -> after 30 deg turn, 47 deg off (> 45 deg) -> guards on same update.
    {
      const r = rig();
      besideTarget(r.a, r.b, 80, 90);
      r.a.body!.yaw += 77;
      r.a.body!.commitPose(true);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect(r.a.state).toBe(STATE.GUARD);
    }

    // Behind (180 deg off) -> guards.
    {
      const r = rig();
      besideTarget(r.a, r.b, 80, 90);
      r.a.body!.yaw += 180;
      r.a.body!.commitPose(true);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect(r.a.state).toBe(STATE.GUARD);
    }

    // Zero pelvis gap -> guards.
    {
      const r = rig();
      pelvisAt(r.b, { x: 0, z: 0 });
      pelvisAt(r.a, { x: 0, z: 0 });
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect(r.a.state).toBe(STATE.GUARD);
    }

    // Different surfaces (actor in ring, target on floor) -> guards.
    {
      const r = rig();
      besideTarget(r.a, r.b, 80, 90);
      r.b.body!.loc.applyCode(2, r.b.body!.position);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect(r.a.state).toBe(STATE.GUARD);
    }

    // On apron -> not eligible for pick-up (apron stays standing / guard route).
    {
      const r = rig();
      r.a.body!.loc.applyCode(3, r.a.body!.position);
      r.b.body!.loc.applyCode(3, r.b.body!.position);
      besideTarget(r.a, r.b, 80, 90);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect(r.a.state).not.toBe(STATE.PICK_UP_ACTOR);
    }

    // Target in state 24 (corner stuck) -> guards.
    {
      const r = rig();
      r.b.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
      r.match.setState(r.b, STATE.CORNER_STUCK);
      besideTarget(r.a, r.b, 80, 90);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect(r.a.state).toBe(STATE.GUARD);
    }

    // Target in state 79 (getting up) -> guards.
    {
      const r = rig();
      r.match.setState(r.b, STATE.GETTING_UP);
      besideTarget(r.a, r.b, 80, 90);
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect(r.a.state).toBe(STATE.GUARD);
    }

    // Simultaneous C-Down (Run) + R preserves Run priority (starts Run, which then consumes R as evade 6, never 56/57).
    {
      const r = rig();
      besideTarget(r.a, r.b, 80, 90);
      r.pad.buttons = BUTTON.C_DOWN | BUTTON.R;
      r.match.update();
      expect([STATE.RUNNING, STATE.EVADE_ROLL]).toContain(r.a.state);
      expect(r.a.state).not.toBe(STATE.PICK_UP_ACTOR);
      expect(r.b.state).toBe(STATE.LYING);
    }
  });

  it("plays all 4 approaches x long/short x hold/release x roll outcomes with clean seams and endings (PS-D4..PS-D7)", () => {
    const cases: { code: number; side: 1 | -1; form: "long" | "short"; holdR: boolean; rollSuccess: boolean; expected: string }[] = [];
    for (const code of [46, 47, 44, 45]) {
      const form = code >= 46 ? "long" : "short";
      const faceDown = code === 45 || code === 47;
      for (const side of [1, -1] as const) {
        if (form === "long") {
          cases.push({ code, side, form, holdR: false, rollSuccess: false, expected: "48/49" });
        }
        for (const rollSuccess of [false, true]) {
          const expected = faceDown
            ? (rollSuccess ? "48/50" : "81/82")
            : (rollSuccess ? "51/48" : "48/50");
          cases.push({ code, side, form, holdR: true, rollSuccess, expected });
        }
      }
    }

    expect(cases).toHaveLength(20);
    for (const c of cases) {
      const r = rig({ code: c.code });
      r.preview.condition.set(r.b, { health: 80 });
      r.match.rng.draw = () => (c.rollSuccess ? 0 : 999);
      besideTarget(r.a, r.b, 85, c.side * 90);

      let prevA = r.a.body!.pose;
      let prevB = r.b.body!.pose;
      let prevPhase: string | null = null;
      let startStepA = 0, startStepB = 0;
      let maxJoinA = 0, maxJoinB = 0;
      let endStepA = 0, endStepB = 0;
      let finished = false;

      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect([r.a.state, r.b.state]).toEqual([STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER]);
      startStepA = maxJointStep(prevA, r.a.body!.pose);
      startStepB = maxJointStep(prevB, r.b.body!.pose);
      prevA = r.a.body!.pose;
      prevB = r.b.body!.pose;
      prevPhase = r.preview.pickUp.phase(r.a);

      if (!c.holdR) r.pad.buttons = 0;

      for (let u = 0; u < 110; u++) {
        r.match.update();
        const stepA = maxJointStep(prevA, r.a.body!.pose);
        const stepB = maxJointStep(prevB, r.b.body!.pose);
        prevA = r.a.body!.pose;
        prevB = r.b.body!.pose;

        const nowPhase = r.preview.pickUp.phase(r.a);
        if (r.a.state !== STATE.PICK_UP_ACTOR) {
          endStepA = stepA;
          endStepB = stepB;
          finished = true;
          break;
        }
        if (nowPhase !== prevPhase) {
          maxJoinA = Math.max(maxJoinA, stepA);
          maxJoinB = Math.max(maxJoinB, stepB);
          prevPhase = nowPhase;
        }
      }

      const tag = `code=${c.code} side=${c.side} holdR=${c.holdR} roll=${c.rollSuccess}`;
      expect(finished, tag).toBe(true);
      expect(`${r.a.state}/${r.b.state}`, tag).toBe(c.expected);
      expect(startStepA, `${tag} startA`).toBeLessThanOrEqual(20.01);
      expect(startStepB, `${tag} startB`).toBeLessThanOrEqual(20.01);
      // Probe measured joins up to 16.4 cm attacker / 14.5 cm receiver (analysis.json measured.engine.pickup.endings).
      expect(maxJoinA, `${tag} joinA`).toBeLessThanOrEqual(16.5);
      expect(maxJoinB, `${tag} joinB`).toBeLessThanOrEqual(16.01);
      expect(endStepA, `${tag} endA`).toBeLessThanOrEqual(20.01);
      expect(endStepB, `${tag} endB`).toBeLessThanOrEqual(20.01);

      if (c.expected === "48/50") {
        expect(r.preview.timers.snapshot(r.b).stun, tag).toBeGreaterThan(0);
      } else if (c.expected === "51/48") {
        expect(r.preview.timers.snapshot(r.a).stun, tag).toBeGreaterThan(0);
      } else if (c.expected === "81/82") {
        const sep = distance(r.a.body!.pelvis, r.b.body!.pelvis);
        expect(sep, `${tag} back-hold pelvis gap`).toBeGreaterThanOrEqual(30);
        expect(sep, `${tag} back-hold pelvis gap`).toBeLessThanOrEqual(45);
      } else if (c.expected === "48/49") {
        expect(r.b.posture.sitting, tag).toBe(true);
        expect(r.b.posture.faceDown, tag).toBe(c.code === 47);
        expect(r.b.body!.animation!.clip.file, tag).toBe(c.code === 47 ? 12227 : 12202);
      }
      expect(r.preview.handoff, tag).toBeNull();
      expect(r.gaps, tag).toEqual([]);
    }
  });

  it("restores saved getUp countdown and knockdowns after a half pick-up (PS-D8)", () => {
    const r = rig({ code: 46 });
    r.match.rng.draw = () => 999; // prevent type-7 quick-recovery on 49 re-entry
    // Seed a specific countdown and knockdown count before the pick-up.
    r.preview.timers.restoreGetUp(r.b, { getUp: 180, knockdowns: 2 });
    const before = r.preview.timers.snapshot(r.b);
    expect(before).toMatchObject({ getUp: 180, knockdowns: 2 });

    besideTarget(r.a, r.b, 85, 90);
    r.pad.buttons = BUTTON.R;
    r.match.update();
    expect([r.a.state, r.b.state]).toEqual([STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER]);
    r.pad.buttons = 0;

    for (let u = 0; u < 80 && r.a.state === STATE.PICK_UP_ACTOR; u++) r.match.update();
    expect([r.a.state, r.b.state]).toEqual([STATE.BACK_TO_STANCE, STATE.LYING]);
    const after = r.preview.timers.snapshot(r.b);
    expect(after.knockdowns).toBe(2);
    expect(Math.abs(after.getUp - before.getUp)).toBeLessThanOrEqual(2);
  });

  it("skips the type-11 roll above health 128 or when attacker is in Special and receiver is not (PS-D4)", () => {
    expect(PICK_UP_ROLL_MAX_HEALTH).toBe(128);
    expect([100, 90, 70, 50, 20, 0].map(pickUpReversalChance)).toEqual([600, 500, 400, 300, 200, 100]);

    // Health > 128 -> no RNG draw, face-up stands up (48/50).
    {
      const r = rig({ code: 44 }); // short form: lift -> roll -> stand/counter
      r.preview.condition.set(r.b, { health: 129 });
      let draws = 0;
      r.match.rng.draw = () => { draws++; return 0; };
      besideTarget(r.a, r.b, 85, 90);
      r.pad.buttons = BUTTON.R;
      for (let u = 0; u < 80 && r.a.state !== STATE.BACK_TO_STANCE; u++) r.match.update();
      expect(draws).toBe(0);
      expect([r.a.state, r.b.state]).toEqual([STATE.BACK_TO_STANCE, STATE.DAZED]);
    }

    // Attacker in Special, receiver not -> no RNG draw even at health <= 128.
    {
      const r = rig({ code: 44 });
      r.preview.condition.set(r.b, { health: 60 });
      r.preview.spirit.set(r.a, { spirit: 100, mode: "special" });
      let draws = 0;
      r.match.rng.draw = () => { draws++; return 0; };
      besideTarget(r.a, r.b, 85, 90);
      r.pad.buttons = BUTTON.R;
      for (let u = 0; u < 80 && r.a.state !== STATE.BACK_TO_STANCE; u++) r.match.update();
      expect(draws).toBe(0);
      expect([r.a.state, r.b.state]).toEqual([STATE.BACK_TO_STANCE, STATE.DAZED]);
    }

    // Both in Special and health <= 128 -> roll IS made and succeeds when draw = 0.
    {
      const r = rig({ code: 44 });
      r.preview.condition.set(r.b, { health: 60 });
      r.preview.spirit.set(r.a, { spirit: 100, mode: "special" });
      r.preview.spirit.set(r.b, { spirit: 100, mode: "special" });
      let draws = 0;
      r.match.rng.draw = () => { draws++; return 0; };
      besideTarget(r.a, r.b, 85, 90);
      r.pad.buttons = BUTTON.R;
      for (let u = 0; u < 80 && r.a.state !== STATE.DOUBLED_OVER; u++) r.match.update();
      expect(draws).toBe(1);
      expect([r.a.state, r.b.state]).toEqual([STATE.DOUBLED_OVER, STATE.BACK_TO_STANCE]);
    }
  });

  it("reports a nonfatal pick-up gap and lets R guard when a required clip is missing (PS-D3)", () => {
    const missingId = PICK_UP_FILES[0]; // 12174 (approach 1 long pull)
    const partial: ClipLibrary = {
      get(file) {
        if (file === missingId) throw new Error(`Missing ${file}`);
        return clips.get(file);
      },
    };
    const r = rig({ code: 46, clipLibrary: partial });
    besideTarget(r.a, r.b, 85, 90);
    r.pad.buttons = BUTTON.R;
    r.match.update();

    expect(r.a.state).toBe(STATE.GUARD);
    expect(r.b.state).toBe(STATE.LYING);
    expect(r.preview.handoff).toBeNull();
    expect(r.preview.namedGap()).toBeNull();
    expect(r.preview.pickUp.pending(r.a)).toBe("pick-up");
    expect(r.preview.pickUp.missingFile(r.a)).toBe(missingId);
    expect(r.gaps).toEqual([expect.objectContaining({ dependency: "pick-up", clip: missingId })]);
  });

  it("applies shared wall-boundary displacement to both wrestlers on ring and floor (PS-D9)", () => {
    // Ring: near the +Z ropes.
    {
      const r = rig({ code: 46 });
      pelvisAt(r.b, { x: 0, z: 185 });
      r.b.body!.yaw = 90;
      besideTarget(r.a, r.b, 85, -90); // actor on +Z side toward the ropes
      r.match.rng.draw = () => 999;
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect([r.a.state, r.b.state]).toEqual([STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER]);
      const startB = { ...r.b.body!.position };
      let shifted = false;
      for (let u = 0; u < 80 && r.a.state === STATE.PICK_UP_ACTOR; u++) {
        r.match.update();
        if (distance(r.b.body!.position, startB) > 1) shifted = true;
      }
      expect(shifted).toBe(true);
      expect([r.a.state, r.b.state]).toEqual([STATE.BACK_TO_STANCE, STATE.DAZED]);
    }

    // Floor: near the outer barricade.
    {
      const r = rig({ code: 46, floor: true });
      pelvisAt(r.b, { x: 455, z: 0 });
      r.b.body!.yaw = 0;
      besideTarget(r.a, r.b, 85, 90); // actor on +X side toward barricade
      r.match.rng.draw = () => 999;
      r.pad.buttons = BUTTON.R;
      r.match.update();
      expect([r.a.state, r.b.state]).toEqual([STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER]);
      const startB = { ...r.b.body!.position };
      let shifted = false;
      for (let u = 0; u < 80 && r.a.state === STATE.PICK_UP_ACTOR; u++) {
        r.match.update();
        if (distance(r.b.body!.position, startB) > 1) shifted = true;
      }
      expect(shifted).toBe(true);
      expect([r.a.state, r.b.state]).toEqual([STATE.BACK_TO_STANCE, STATE.DAZED]);
    }
  });

  it("protects 56/57 via inTransition and exposes 50 waiting step after stand finish (PS-D15)", () => {
    const r = rig({ code: 44, count: 3 });
    r.match.rng.draw = () => 999;
    besideTarget(r.a, r.b, 85, 90);
    pelvisAt(r.c!, { x: -120, z: 0 });
    r.c!.body!.yaw = 90;

    r.pad.buttons = BUTTON.R;
    r.match.update();
    expect([r.a.state, r.b.state]).toEqual([STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER]);
    expect(inTransition(r.a)).toBe(true);
    expect(inTransition(r.b)).toBe(true);
    expect(strikeCandidates(r.c!, r.match.wrestlers, r.b)).toEqual([]);

    for (let u = 0; u < 80 && r.a.state === STATE.PICK_UP_ACTOR; u++) r.match.update();
    expect([r.a.state, r.b.state]).toEqual([STATE.BACK_TO_STANCE, STATE.DAZED]);
    // 48 is inTransition; 50 step 0 (waiting) is attackable (inTransition === false).
    expect(inTransition(r.a)).toBe(true);
    expect(r.b.step).toBe(0);
    expect(inTransition(r.b)).toBe(false);
    expect(strikeCandidates(r.c!, r.match.wrestlers, r.b)).toEqual([r.b]);
  });

  it("falls back to eased 48/48 around pre-handoff pelvises if the back-hold handoff is declined (PS-D7)", () => {
    const r = rig({ code: 45 });
    r.preview.condition.set(r.b, { health: 80 });
    r.match.rng.draw = () => 999; // face-down failure -> counter -> back hold
    r.preview.grapples.prepareLockup = () => null;
    besideTarget(r.a, r.b, 85, 90);
    r.pad.buttons = BUTTON.R;
    r.match.update();
    expect([r.a.state, r.b.state]).toEqual([STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER]);

    let beforeA = r.a.body!.pelvis;
    let beforeB = r.b.body!.pelvis;
    for (let u = 0; u < 80 && r.a.state === STATE.PICK_UP_ACTOR; u++) {
      beforeA = r.a.body!.pelvis;
      beforeB = r.b.body!.pelvis;
      r.match.update();
    }
    expect([r.a.state, r.b.state]).toEqual([STATE.BACK_TO_STANCE, STATE.BACK_TO_STANCE]);
    expect(distance(r.a.body!.pelvis, beforeA)).toBeLessThan(15);
    expect(distance(r.b.body!.pelvis, beforeB)).toBeLessThan(15);
  });
});
