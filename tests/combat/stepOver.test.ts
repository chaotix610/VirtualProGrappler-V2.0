/**
 * Executable design note. Teaching focus: step-over (158) and running hurdle (159)
 * eligibility, glide, collision exclusion, wall/post path checks, priority, and aborts.
 * File: tests/combat/stepOver.test.ts
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { RUN_HURDLE_FILE, STEP_OVER_FILE } from "@/data/combat/stepOver";
import { loadStrikeClips } from "@/data/combat/strikeClips";
import type { StrikeClipLibrary } from "@/data/combat/strikeClips";
import { AnimationPlayer } from "@/game/combat/animation";
import type { ClipLibrary } from "@/game/combat/animation";
import { angleDifference, bearing, distance, heading } from "@/game/combat/geometry";
import type { Vec2, Vec3 } from "@/game/combat/geometry";
import { BUTTON } from "@/game/combat/input/buttons";
import type { PadSnapshot } from "@/game/combat/input/inputWords";
import { Match } from "@/game/combat/Match";
import { strikeCandidates } from "@/game/combat/strikeGeometry";
import { inTransition } from "@/game/combat/transitions";
import { STATE } from "@/game/combat/types";
import type { Wrestler } from "@/game/combat/Wrestler";
import { StrikePreview, type StrikePreviewHooks } from "@/ui/combat/strikePreview";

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
  style?: number;
  speed?: 1 | 2 | 3;
  actorControl?: "human" | "cpu";
  hooks?: StrikePreviewHooks;
  clipLibrary?: ClipLibrary;
  count?: 2 | 3;
}

function rig(options: RigOptions = {}) {
  const preview = new StrikePreview(
    options.clipLibrary ?? clips,
    () => radii,
    file => combatCatalog.clip(file).placement!,
    clips.load,
    { stepOver: true, ...options.hooks },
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
      body: {
        position: { x: 0, y, z: i * 90 },
        yaw: 0,
        speed: i === 0 ? (options.speed ?? 2) : 2,
        movementStyle: i === 0 ? (options.style ?? 0) : 0,
      },
    }),
  );
  preview.motion.initializeFocus(match);
  if (options.floor) {
    for (const w of wrestlers) w.body!.loc.applyCode(2, w.body!.position);
  }
  const [a, b] = wrestlers;
  a.body!.yaw = 0;
  b.body!.yaw = 90;
  b.setEndPosture(options.code ?? 46);
  match.setState(b, STATE.LYING);
  preview.timers.extendGetUp(b, 400);
  pelvisAt(b, { x: 0, z: 0 });
  pelvisAt(a, { x: 0, z: -90 });
  for (const w of wrestlers) {
    w.body!.previousPosition = { ...w.body!.position };
    w.body!.previousYaw = w.body!.yaw;
    w.body!.commitPose(true);
  }
  return { preview, match, a, b, c: wrestlers[2] ?? null, pads, pad: pads[0] };
}

function pelvisAt(w: Wrestler, to: Vec2): void {
  w.body!.rebasePelvis(to);
  w.body!.previousPosition = { ...w.body!.position };
  w.body!.commitPose(true);
}

const maxJointStep = (from: readonly Vec3[], to: readonly Vec3[]): number =>
  Math.max(...to.map((j, i) => Math.hypot(j.x - from[i].x, j.y - from[i].y, j.z - from[i].z)));

describe("step-over (158) and run hurdle (159) — PICKUP-AND-STEPOVER-SPEC PS-D10..PS-D15", () => {
  it("steps over a perpendicular face-up or face-down body at 67/80/95/99 cm (PS-D10, PS-D11)", () => {
    for (const code of [46, 47]) {
      for (const gap of [67, 80, 95, 99]) {
        const r = rig({ code });
        pelvisAt(r.b, { x: 0, z: 0 });
        pelvisAt(r.a, { x: 0, z: -gap });
        const targetStart = { ...r.b.body!.pelvis };
        const beforePose = r.a.body!.pose;

        r.pad.buttons = BUTTON.C_DOWN;
        r.match.update();
        const startStep = maxJointStep(beforePose, r.a.body!.pose);
        r.pad.buttons = 0;

        const tag = `code=${code} gap=${gap}`;
        expect(r.a.state, tag).toBe(STATE.STEP_OVER);
        expect(r.a.body!.animation!.clip.file, tag).toBe(STEP_OVER_FILE);
        expect(startStep, tag).toBeLessThanOrEqual(20.01);

        const states: number[] = [r.a.state];
        for (let u = 0; u < 35; u++) {
          r.match.update();
          if (states.at(-1) !== r.a.state) states.push(r.a.state);
        }
        expect(states, tag).toEqual([STATE.STEP_OVER, STATE.BACK_TO_STANCE, STATE.STANDING]);
        const past = r.a.body!.pelvis.z - targetStart.z;
        expect(past, `${tag} past`).toBeGreaterThanOrEqual(110);
        expect(past, `${tag} past`).toBeLessThanOrEqual(118);
        expect(distance(r.b.body!.pelvis, targetStart), `${tag} target moved`).toBeLessThan(0.01);
        const toTarget = bearing({ x: r.b.body!.pelvis.x - r.a.body!.pelvis.x, z: r.b.body!.pelvis.z - r.a.body!.pelvis.z });
        expect(Math.abs(angleDifference(r.a.body!.yaw, toTarget)), `${tag} faces target`).toBeLessThan(2);
      }
    }
  });

  it("preserves ordinary Run when 158 eligibility fails (PS-D10, PS-D11)", () => {
    const checkFallsThroughToRun = (label: string, setup: (r: ReturnType<typeof rig>) => void, buttons: number = BUTTON.C_DOWN, expectedState: number = STATE.RUNNING) => {
      const r = rig();
      setup(r);
      r.pad.buttons = buttons;
      r.match.update();
      expect(r.a.state, label).toBe(expectedState);
    };

    checkFallsThroughToRun("C-Down with D-pad", () => {}, BUTTON.C_DOWN | BUTTON.UP);
    // At 55 cm (< 60 cm), 158 declines, startRun enters 3, and the ordinary <= 66 cm body stop returns to 1 on the same tick.
    checkFallsThroughToRun("forward gap < 60", r => { pelvisAt(r.a, { x: 0, z: -55 }); }, BUTTON.C_DOWN, STATE.STANDING);
    checkFallsThroughToRun("45 deg off perpendicular", r => { r.b.body!.yaw = 45; pelvisAt(r.b, { x: 0, z: 0 }); });
    // Keep actor facing straight (+Z) toward a third wrestler so lying body stays 30 cm lateral after faceFocus.
    {
      const r = rig({ count: 3 });
      pelvisAt(r.c!, { x: 0, z: 150 });
      r.a.body!.focus = r.c!;
      pelvisAt(r.b, { x: 30, z: 0 });
      pelvisAt(r.a, { x: 0, z: -85 });
      r.a.body!.yaw = 0;
      r.pad.buttons = BUTTON.C_DOWN;
      r.match.update();
      expect(r.a.state, "30 cm lateral offset").toBe(STATE.RUNNING);
    }
    checkFallsThroughToRun("sitting body (44)", r => {
      r.b.setEndPosture(44);
      r.match.setState(r.b, STATE.STANDING);
      r.b.setEndPosture(44);
      r.match.setState(r.b, STATE.LYING);
      r.preview.timers.extendGetUp(r.b, 400);
      pelvisAt(r.b, { x: 0, z: 0 });
    });
    checkFallsThroughToRun("damage pose 28 (non-crossable)", r => {
      r.b.setEndPosture(28);
      r.b.body!.animation = new AnimationPlayer(clips.get(12877 + (28 - 20)), true, false);
      pelvisAt(r.b, { x: 0, z: 0 });
    });
    checkFallsThroughToRun("get-up < 27", r => {
      r.preview.timers.restoreGetUp(r.b, { getUp: 26, knockdowns: 1 });
    });
    checkFallsThroughToRun("125 cm from ropes", r => {
      pelvisAt(r.b, { x: 0, z: 230 - 125 });
      pelvisAt(r.a, { x: 0, z: 230 - 125 - 95 });
    });
  });

  it("hurdles during a voluntary run (3 > 159 > 3) with eased steps <= 30 cm including style 6 (PS-D12, PS-D13)", () => {
    for (const style of [0, 4, 6]) {
      const r = rig({ style, speed: 2 });
      pelvisAt(r.b, { x: 0, z: 0 });
      pelvisAt(r.a, { x: 0, z: -180 });
      const targetStart = { ...r.b.body!.pelvis };

      r.pad.buttons = BUTTON.C_DOWN;
      r.match.update();
      r.pad.buttons = 0;
      expect(r.a.state).toBe(STATE.RUNNING);

      const states: number[] = [r.a.state];
      let prevPose = r.a.body!.pose;
      let startStep = 0, endStep = 0;
      let sawHurdle = false;
      for (let u = 0; u < 50; u++) {
        const before = r.a.state;
        r.match.update();
        const step = maxJointStep(prevPose, r.a.body!.pose);
        prevPose = r.a.body!.pose;
        if (before === STATE.RUNNING && r.a.state === STATE.RUN_HURDLE) {
          sawHurdle = true;
          startStep = step;
          expect(r.a.body!.animation!.clip.file).toBe(RUN_HURDLE_FILE);
        } else if (before === STATE.RUN_HURDLE && r.a.state === STATE.RUNNING) {
          endStep = step;
          // Run cycle from sample 0 (not run start 11835/11836).
          const expectedCycle = style <= 3 ? 11839 : 11840 + style - 4;
          expect(r.a.body!.animation!.clip.file, `style ${style}`).toBe(expectedCycle);
          break;
        }
        if (states.at(-1) !== r.a.state) states.push(r.a.state);
      }
      if (states.at(-1) !== r.a.state) states.push(r.a.state);
      expect(sawHurdle, `style ${style}`).toBe(true);
      expect(states, `style ${style}`).toEqual([STATE.RUNNING, STATE.RUN_HURDLE, STATE.RUNNING]);
      expect(startStep, `style ${style} start`).toBeLessThanOrEqual(30.01);
      expect(endStep, `style ${style} end`).toBeLessThanOrEqual(30.01);
      expect(distance(r.b.body!.pelvis, targetStart), `style ${style} target moved`).toBeLessThan(0.01);
      expect(r.a.body!.pelvis.z - targetStart.z, `style ${style} past`).toBeGreaterThan(100);
    }
  });

  it("rebounds normally off the ropes after a clean 159 hurdle (PS-D13)", () => {
    const r = rig({ code: 46 });
    pelvisAt(r.b, { x: 0, z: 230 - 185 }); // 185 cm from +Z ropes (clear for 159)
    pelvisAt(r.a, { x: 0, z: 230 - 185 - 150 });
    r.pad.buttons = BUTTON.C_DOWN;
    r.match.update();
    r.pad.buttons = 0;

    const states: number[] = [r.a.state];
    for (let u = 0; u < 60; u++) {
      r.match.update();
      if (states.at(-1) !== r.a.state) states.push(r.a.state);
    }
    expect(states.slice(0, 4)).toEqual([STATE.RUNNING, STATE.RUN_HURDLE, STATE.RUNNING, STATE.REBOUND]);
  });

  it("preserves ordinary routes when 159 eligibility fails (PS-D12)", () => {
    const runTowardBody = (label: string, setup: (r: ReturnType<typeof rig>) => void, maxTicks = 25) => {
      const r = rig();
      pelvisAt(r.b, { x: 0, z: 0 });
      pelvisAt(r.a, { x: 0, z: -130 });
      setup(r);
      const states: number[] = [];
      for (let u = 0; u < maxTicks; u++) {
        r.match.update();
        states.push(r.a.state);
      }
      expect(states, label).not.toContain(STATE.RUN_HURDLE);
      return { r, states };
    };

    // Whipped run (bits & 0x20) -> never hurdles.
    runTowardBody("whipped run", r => {
      r.preview.motion.prepareWhippedRun(r.a, r.b, r.match, null, false);
      r.match.setState(r.a, STATE.RUNNING);
    });

    // State 4 (rebound step 1) -> never hurdles.
    runTowardBody("rebound state 4", r => {
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 3;
      r.a.body!.run.reboundSide = 2; // south ropes -> running north (+Z)
      r.match.setState(r.a, STATE.REBOUND, 1);
      r.a.body!.animation = new AnimationPlayer(clips.get(11954), false, false);
    });

    // Duck-around (running step 4) -> never hurdles.
    runTowardBody("duck-around", r => {
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
      r.preview.motion.prepareRunningDuck(r.a, r.match)!();
    });

    // All fours (45) -> stops instead of hurdling.
    runTowardBody("all fours 45", r => {
      r.match.setState(r.b, STATE.STANDING);
      r.b.setEndPosture(45);
      r.match.setState(r.b, STATE.LYING);
      r.preview.timers.extendGetUp(r.b, 400);
      pelvisAt(r.b, { x: 0, z: 0 });
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
    });

    // Non-crossable damage pose 32 -> stops instead of hurdling.
    runTowardBody("damage pose 32", r => {
      r.b.setEndPosture(32);
      r.b.body!.animation = new AnimationPlayer(clips.get(12877 + (32 - 20)), true, false);
      pelvisAt(r.b, { x: 0, z: 0 });
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
    });

    // Get-up < 20 -> stops instead of hurdling.
    runTowardBody("get-up < 20", r => {
      r.preview.timers.restoreGetUp(r.b, { getUp: 19, knockdowns: 1 });
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
    });

    // Body behind the runner (within 66 cm, running away from body) -> stops/leaves, never hurdles.
    runTowardBody("body behind runner", r => {
      pelvisAt(r.a, { x: 0, z: 55 });
      r.a.body!.yaw = 0;
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
    }, 5);

    // 170 cm from ropes -> path touches rope wall, so 159 is rejected and runner stops.
    runTowardBody("170 cm from ropes", r => {
      pelvisAt(r.b, { x: 0, z: 230 - 170 });
      pelvisAt(r.a, { x: 0, z: 230 - 170 - 120 });
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
    });
  });

  it("keeps priority for running strike (7), running ground strike (98), runner collision (5), and guard collision (5/77) (PS-D12)", () => {
    // Running ground strike (98) wins over 159 when B is pressed before physics.
    {
      const r = rig({ code: 46 });
      pelvisAt(r.b, { x: 0, z: 0 });
      pelvisAt(r.a, { x: 0, z: -72 });
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
      r.pad.buttons = BUTTON.B;
      r.match.update();
      expect(r.a.state).toBe(STATE.RUNNING_GROUND_STRIKE);
    }

    // Running standing strike (7) wins over 159 when focus is standing and B is pressed.
    {
      const r = rig({ code: 46, count: 3 });
      pelvisAt(r.b, { x: 0, z: 0 });
      pelvisAt(r.c!, { x: 0, z: 40 });
      r.a.body!.focus = r.c!;
      pelvisAt(r.a, { x: 0, z: -72 });
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
      r.pad.buttons = BUTTON.B;
      r.match.update();
      expect(r.a.state).toBe(STATE.RUNNING_STRIKE);
    }

    // Opposing runner (5) takes priority over lying blocker.
    {
      const r = rig({ code: 46, count: 3 });
      pelvisAt(r.b, { x: 0, z: 0 });
      pelvisAt(r.c!, { x: 0, z: -5 });
      r.c!.body!.yaw = 180;
      r.c!.body!.run.direction = { x: 0, z: -1 };
      r.c!.body!.run.bits = 4;
      r.match.setState(r.c!, STATE.RUNNING);
      pelvisAt(r.a, { x: 0, z: -65 });
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
      r.match.update();
      expect(r.a.state).toBe(STATE.RUNNER_COLLISION);
    }

    // Guarding opponent (76 -> 77) takes priority over lying blocker.
    {
      const r = rig({ code: 46, count: 3 });
      pelvisAt(r.b, { x: 0, z: 0 });
      pelvisAt(r.c!, { x: 0, z: -5 });
      r.match.setState(r.c!, STATE.GUARD);
      pelvisAt(r.a, { x: 0, z: -65 });
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
      r.match.update();
      expect([r.a.state, r.c!.state]).toEqual([STATE.RUNNER_COLLISION, STATE.BLOCK]);
    }
  });

  it("handles safe floor passage and rejects barricade / post paths (PS-D11)", () => {
    // Open side lane on floor: both 158 and 159 pass cleanly.
    {
      const r = rig({ floor: true, code: 46 });
      r.a.body!.yaw = 0;
      r.b.body!.yaw = 90;
      pelvisAt(r.b, { x: 425, z: 0 });
      pelvisAt(r.a, { x: 425, z: -90 });
      r.pad.buttons = BUTTON.C_DOWN;
      r.match.update();
      expect(r.a.state).toBe(STATE.STEP_OVER);
    }
    {
      const r = rig({ floor: true, code: 46 });
      r.a.body!.yaw = 0;
      r.b.body!.yaw = 90;
      pelvisAt(r.b, { x: 425, z: 0 });
      pelvisAt(r.a, { x: 425, z: -130 });
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
      let sawHurdle = false;
      for (let u = 0; u < 20; u++) {
        r.match.update();
        if (r.a.state === STATE.RUN_HURDLE) { sawHurdle = true; break; }
      }
      expect(sawHurdle).toBe(true);
    }

    // Toward barricade: rejected for 158 (falls through to Run).
    {
      const r = rig({ floor: true, code: 46 });
      const dir = heading(90);
      r.a.body!.yaw = 90;
      r.b.body!.yaw = 180;
      pelvisAt(r.b, { x: 440, z: 0 });
      pelvisAt(r.a, { x: 440 - 95 * dir.x, z: -95 * dir.z });
      r.pad.buttons = BUTTON.C_DOWN;
      r.match.update();
      expect(r.a.state).toBe(STATE.RUNNING);
    }

    // Toward floor post: rejected for 158 and 159.
    {
      const r = rig({ floor: true, code: 46 });
      const dir = heading(135);
      r.a.body!.yaw = 135;
      r.b.body!.yaw = 225;
      pelvisAt(r.b, { x: -337, z: 337 });
      pelvisAt(r.a, { x: -337 - 95 * dir.x, z: 337 - 95 * dir.z });
      r.pad.buttons = BUTTON.C_DOWN;
      r.match.update();
      expect(r.a.state).toBe(STATE.RUNNING);
    }
  });

  it("aborts to eased 48 and clears collision exclusion if target leaves 49 mid-crossing (PS-D11)", () => {
    const r = rig({ code: 46 });
    pelvisAt(r.b, { x: 0, z: 0 });
    pelvisAt(r.a, { x: 0, z: -90 });
    r.pad.buttons = BUTTON.C_DOWN;
    r.match.update();
    r.pad.buttons = 0;
    expect(r.a.state).toBe(STATE.STEP_OVER);
    expect(r.preview.stepOver.crossing(r.a)).toBe(r.b);

    r.match.update();
    r.match.update();
    // Force target out of 49 mid-playback.
    r.match.setState(r.b, STATE.GETTING_UP);
    const before = r.a.body!.pose;
    r.match.update();
    expect(r.a.state).toBe(STATE.BACK_TO_STANCE);
    expect(r.preview.stepOver.crossing(r.a)).toBeNull();
    expect(maxJointStep(before, r.a.body!.pose)).toBeLessThanOrEqual(20.01);
  });

  it("refuses CPU writers and default-off hooks, handles missing clips gracefully, and sets inTransition (PS-D14, PS-D15)", () => {
    // CPU writer refused for 158 and 159 by default, permitted when hurdleAllowed / stepOverAllowed opt it in (CPU-D1).
    {
      const r = rig({ actorControl: "cpu" });
      r.pad.buttons = BUTTON.C_DOWN;
      r.match.update();
      expect(r.a.state).toBe(STATE.RUNNING);
      r.pad.buttons = 0;
      for (let u = 0; u < 20; u++) {
        r.match.update();
        expect(r.a.state).not.toBe(STATE.RUN_HURDLE);
      }
    }
    {
      const r = rig({ actorControl: "cpu", hooks: { stepOver: true, hurdleAllowed: () => true } });
      pelvisAt(r.a, { x: 0, z: -130 });
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
      for (let u = 0; u < 20 && r.a.state !== STATE.RUN_HURDLE; u++) r.match.update();
      expect(r.a.state).toBe(STATE.RUN_HURDLE);
    }

    // Hooks off -> refused for 158 and 159.
    {
      const r = rig({ hooks: { stepOver: false } });
      r.pad.buttons = BUTTON.C_DOWN;
      r.match.update();
      expect(r.a.state).toBe(STATE.RUNNING);
      r.pad.buttons = 0;
      for (let u = 0; u < 20; u++) {
        r.match.update();
        expect(r.a.state).not.toBe(STATE.RUN_HURDLE);
      }
    }

    // Missing 11979 / 11980 clips resolve as ordinary eligibility failures without stopping match.
    {
      const partial: ClipLibrary = {
        get(file) {
          if (file === STEP_OVER_FILE || file === RUN_HURDLE_FILE) throw new Error(`Missing ${file}`);
          return clips.get(file);
        },
      };
      const r = rig({ clipLibrary: partial });
      r.pad.buttons = BUTTON.C_DOWN;
      r.match.update();
      expect(r.a.state).toBe(STATE.RUNNING);
      r.pad.buttons = 0;
      for (let u = 0; u < 20; u++) {
        r.match.update();
        expect(r.a.state).not.toBe(STATE.RUN_HURDLE);
      }
      expect(r.preview.handoff).toBeNull();
      expect(r.preview.namedGap()).toBeNull();
    }

    // inTransition protects 158 & 159 while crossed opponent stays targetable in 49 (PS-D15).
    {
      const r = rig({ code: 46, count: 3 });
      pelvisAt(r.c!, { x: -120, z: 0 });
      r.pad.buttons = BUTTON.C_DOWN;
      r.match.update();
      expect(r.a.state).toBe(STATE.STEP_OVER);
      expect(inTransition(r.a)).toBe(true);
      expect(inTransition(r.b)).toBe(false);
      expect(strikeCandidates(r.c!, r.match.wrestlers)).toEqual([]);
      // Crossed opponent in 49 remains eligible for ground attacks / pick-up from a third wrestler.
      expect(r.b.state).toBe(STATE.LYING);
      expect(r.b.engagement).toBeNull();
    }
    {
      const r = rig({ code: 46, count: 3 });
      pelvisAt(r.c!, { x: -120, z: 0 });
      pelvisAt(r.a, { x: 0, z: -130 });
      r.a.body!.run.direction = { x: 0, z: 1 };
      r.a.body!.run.bits = 4;
      r.match.setState(r.a, STATE.RUNNING);
      for (let u = 0; u < 20 && r.a.state !== STATE.RUN_HURDLE; u++) r.match.update();
      expect(r.a.state).toBe(STATE.RUN_HURDLE);
      expect(inTransition(r.a)).toBe(true);
      expect(inTransition(r.b)).toBe(false);
      expect(strikeCandidates(r.c!, r.match.wrestlers)).toEqual([]);
      expect(r.b.state).toBe(STATE.LYING);
      expect(r.b.engagement).toBeNull();
    }
  });
});
