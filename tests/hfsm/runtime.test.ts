import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHfsmJson, serializeHfsmDocument } from "@/game/hfsm/model";
import { HfsmRuntime, HfsmValidationError } from "@/game/hfsm/runtime";
import { createSampleWrestlerContext, sampleWrestlerRegistry } from "@/game/hfsm/sampleRegistry";
import type { HfsmDocument } from "@/game/hfsm/types";

const loadSampleDoc = () =>
  parseHfsmJson(readFileSync(new URL("../../data/hfsm/wrestler-core.hfsm.json", import.meta.url), "utf8"));

describe("HfsmRuntime deterministic interpreter", () => {
  it("initializes into nested Standing -> Neutral with parent-to-child entry actions", () => {
    const ctx = createSampleWrestlerContext();
    const runtime = new HfsmRuntime(loadSampleDoc(), sampleWrestlerRegistry, ctx);

    expect(runtime.activeLeafId).toBe("standing_neutral");
    expect(runtime.activePath).toEqual(["standing", "standing_neutral"]);
    expect(runtime.isIn("standing")).toBe(true);
    expect(runtime.isIn("standing_neutral")).toBe(true);
    expect(ctx.log).toEqual(["enterStanding", "clearVelocity"]);
  });

  it("preserves LCA on sibling transitions inside Standing without re-entering Standing", () => {
    const ctx = createSampleWrestlerContext();
    const runtime = new HfsmRuntime(loadSampleDoc(), sampleWrestlerRegistry, ctx);
    ctx.log.length = 0;

    const r1 = runtime.dispatch("MOVE_INPUT");
    expect(r1.transitioned).toBe(true);
    expect(runtime.activePath).toEqual(["standing", "standing_moving"]);
    expect(r1.exitedStates).toEqual(["standing_neutral"]);
    expect(r1.enteredStates).toEqual(["standing_moving"]);
    expect(ctx.isMoving).toBe(true);
    expect(ctx.log).toEqual(["startMovement"]);

    const r2 = runtime.dispatch("ATTACK_INPUT");
    expect(r2.transitioned).toBe(true);
    expect(runtime.activeLeafId).toBe("standing_attacking");
    expect(ctx.isMoving).toBe(false);
    expect(ctx.activeAttack).toBe(true);
    expect(ctx.stamina).toBe(90);
    expect(ctx.log).toEqual(["startMovement", "stopMovement", "startAttack"]);

    // Animation notify completes attack back to Neutral
    const r3 = runtime.dispatch({ id: "ANIM_ATTACK_END", source: "animationNotify" });
    expect(r3.transitioned).toBe(true);
    expect(runtime.activeLeafId).toBe("standing_neutral");
    expect(ctx.log).toEqual(["startMovement", "stopMovement", "startAttack", "finishAttack", "clearVelocity"]);
  });

  it("bubbles gameplay events from nested Standing leaves to Standing parent transitions", () => {
    const ctx = createSampleWrestlerContext();
    const runtime = new HfsmRuntime(loadSampleDoc(), sampleWrestlerRegistry, ctx);
    runtime.dispatch("ATTACK_INPUT");
    expect(runtime.activeLeafId).toBe("standing_attacking");
    ctx.log.length = 0;

    // TAKE_HEAVY_HIT is defined on `standing`, not `standing_attacking`.
    const hit = runtime.dispatch("TAKE_HEAVY_HIT");
    expect(hit.transitioned).toBe(true);
    expect(hit.transitionId).toBe("tr_standing_to_stunned");
    expect(hit.exitedStates).toEqual(["standing_attacking", "standing"]);
    expect(hit.enteredStates).toEqual(["stunned"]);
    expect(runtime.activePath).toEqual(["stunned"]);
    expect(ctx.log).toEqual(["finishAttack", "applyStun"]);
    expect(ctx.stunTicksRemaining).toBe(60);

    // Tick updates run `tickStun`
    runtime.update();
    runtime.update();
    expect(ctx.stunTicksRemaining).toBe(58);
  });

  it("enforces guards and records blocked guard diagnostics without transitioning", () => {
    const ctx = createSampleWrestlerContext({ stamina: 5, groundedReady: false });
    const runtime = new HfsmRuntime(loadSampleDoc(), sampleWrestlerRegistry, ctx);

    const blockedAttack = runtime.dispatch("ATTACK_INPUT");
    expect(blockedAttack.transitioned).toBe(false);
    expect(blockedAttack.blockedGuards).toEqual([{ transitionId: "tr_neutral_to_attacking", guard: "hasStamina" }]);
    expect(runtime.activeLeafId).toBe("standing_neutral");

    // Knockdown to Downed, then block GET_UP_INPUT while groundedReady is false
    expect(runtime.dispatch("KNOCKDOWN").transitioned).toBe(true);
    expect(runtime.activeLeafId).toBe("downed");
    const blockedGetUp = runtime.dispatch("GET_UP_INPUT");
    expect(blockedGetUp.transitioned).toBe(false);
    expect(blockedGetUp.blockedGuards).toEqual([{ transitionId: "tr_downed_to_recovering", guard: "isGroundedReady" }]);

    // Once ready, get up and recover back to Standing -> Neutral via animation notify
    ctx.groundedReady = true;
    expect(runtime.dispatch("GET_UP_INPUT").transitioned).toBe(true);
    expect(runtime.activeLeafId).toBe("recovering");
    expect(ctx.protectedTransition).toBe(true);
    expect(runtime.dispatch("ANIM_RECOVER_END").transitioned).toBe(true);
    expect(runtime.activePath).toEqual(["standing", "standing_neutral"]);
    expect(ctx.protectedTransition).toBe(false);
  });

  it("preserves identical runtime behavior across serialize -> parse round-trip", () => {
    const events = [
      "MOVE_INPUT",
      "ATTACK_INPUT",
      "ANIM_ATTACK_END",
      "GRAPPLE_CONNECTED",
      "MOVE_SELECTED",
      "ANIM_MOVE_END",
      "TAKE_HEAVY_HIT",
      "KNOCKDOWN",
      "GET_UP_INPUT",
      "ANIM_RECOVER_END",
    ];

    const runSequence = (doc: HfsmDocument) => {
      const ctx = createSampleWrestlerContext();
      const rt = new HfsmRuntime(doc, sampleWrestlerRegistry, ctx);
      const visited: string[] = [rt.activeLeafId];
      for (const ev of events) {
        rt.dispatch(ev);
        rt.update();
        visited.push(rt.activeLeafId);
      }
      return { visited, log: ctx.log, stamina: ctx.stamina };
    };

    const original = loadSampleDoc();
    const roundTripped = parseHfsmJson(serializeHfsmDocument(original));
    expect(runSequence(roundTripped)).toEqual(runSequence(original));
  });

  it("rejects invalid models with HfsmValidationError instead of failing silently", () => {
    const broken: HfsmDocument = {
      ...loadSampleDoc(),
      initialStateId: "missing_state",
    };
    expect(() => new HfsmRuntime(broken, sampleWrestlerRegistry, createSampleWrestlerContext())).toThrow(
      HfsmValidationError,
    );
  });

  it("keeps src/game/hfsm/ pure and deterministic (no DOM, Babylon, or non-deterministic clock APIs)", () => {
    const root = new URL("../../src/game/hfsm/", import.meta.url);
    const files = readdirSync(root, { recursive: true }).filter((name) => String(name).endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(new URL(String(file), root), "utf8");
      expect(source, String(file)).not.toMatch(
        /@babylonjs|\b(?:window|navigator|document)\.|Math\.random|Date\.now|performance\.now|requestAnimationFrame/,
      );
    }
  });
});
