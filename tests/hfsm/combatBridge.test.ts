import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Match } from "@/game/combat/Match";
import { compileHfsmToStateRegistry } from "@/game/hfsm/combatBridge";
import { parseHfsmJson, serializeHfsmDocument } from "@/game/hfsm/model";
import { createSampleWrestlerContext, sampleWrestlerRegistry } from "@/game/hfsm/sampleRegistry";

const loadSampleDoc = () =>
  parseHfsmJson(readFileSync(new URL("../../data/hfsm/wrestler-core.hfsm.json", import.meta.url), "utf8"));

describe("HFSM -> VPG StateRegistry / Match bridge", () => {
  it("compiles the structured HFSM into VPG's StateRegistry and drives Match transitions deterministically", () => {
    const doc = loadSampleDoc();
    const compiled = compileHfsmToStateRegistry(doc, sampleWrestlerRegistry);
    const match = new Match({ seed: 42n, states: compiled.states });

    const wrestler = match.addWrestler({ state: 0 });
    const ctx = createSampleWrestlerContext();
    compiled.bindWrestler(wrestler, ctx);

    // Enter initial state through Match.setState so StateRegistry runs parent->leaf enter hooks.
    match.setState(wrestler, compiled.initialNumericId);
    expect(wrestler.state).toBe(1); // Neutral -> numericId 1
    expect(compiled.activeStateId(wrestler)).toBe("standing_neutral");
    expect(compiled.states.isIn(wrestler.state, compiled.groupSuperstateName.get("standing")!)).toBe(true);
    expect(ctx.log).toEqual(["enterStanding", "clearVelocity"]);

    // Sibling transition Neutral -> Moving keeps Standing active without re-running enterStanding
    ctx.log.length = 0;
    compiled.enqueueEvent(wrestler, "MOVE_INPUT");
    match.update();
    expect(wrestler.state).toBe(3); // Moving -> numericId 3
    expect(compiled.activeStateId(wrestler)).toBe("standing_moving");
    expect(ctx.log).toEqual(["startMovement"]);

    // Moving -> Attacking (guarded by hasStamina)
    compiled.enqueueEvent(wrestler, "ATTACK_INPUT");
    match.update();
    expect(wrestler.state).toBe(34);
    expect(ctx.stamina).toBe(90);

    // Parent transition from Standing -> Stunned via TAKE_HEAVY_HIT
    compiled.enqueueEvent(wrestler, "TAKE_HEAVY_HIT");
    match.update();
    expect(wrestler.state).toBe(50);
    expect(compiled.activeStateId(wrestler)).toBe("stunned");
    expect(compiled.states.isIn(wrestler.state, compiled.groupSuperstateName.get("standing")!)).toBe(false);
    expect(ctx.stunTicksRemaining).toBe(60);

    // Subsequent 30 Hz ticks run Stunned's onUpdate (`tickStun`)
    match.update();
    match.update();
    expect(ctx.stunTicksRemaining).toBe(58);

    // Stunned -> Downed -> Recovering -> Standing (Neutral)
    compiled.enqueueEvent(wrestler, "KNOCKDOWN");
    match.update();
    expect(wrestler.state).toBe(49);

    compiled.enqueueEvent(wrestler, "GET_UP_INPUT");
    match.update();
    expect(wrestler.state).toBe(79);

    compiled.enqueueEvent(wrestler, "ANIM_RECOVER_END");
    match.update();
    expect(wrestler.state).toBe(1);
    expect(compiled.activeStateId(wrestler)).toBe("standing_neutral");
  });

  it("produces identical Match state trajectories before and after JSON save/load round-trip", () => {
    const events = [
      "MOVE_INPUT",
      "ATTACK_INPUT",
      "ANIM_ATTACK_END",
      "GRAPPLE_CONNECTED",
      "MOVE_SELECTED",
      "ANIM_MOVE_END",
      "KNOCKDOWN",
      "GET_UP_INPUT",
      "ANIM_RECOVER_END",
    ];

    const simulate = (jsonText: string) => {
      const compiled = compileHfsmToStateRegistry(parseHfsmJson(jsonText), sampleWrestlerRegistry);
      const match = new Match({ seed: 99n, states: compiled.states });
      const w = match.addWrestler({ state: 0 });
      const ctx = createSampleWrestlerContext();
      compiled.bindWrestler(w, ctx);
      match.setState(w, compiled.initialNumericId);

      const states: number[] = [w.state];
      for (const ev of events) {
        compiled.enqueueEvent(w, ev);
        match.update();
        states.push(w.state);
      }
      return { states, log: ctx.log, stamina: ctx.stamina };
    };

    const raw = serializeHfsmDocument(loadSampleDoc());
    const reloaded = serializeHfsmDocument(parseHfsmJson(raw));
    expect(simulate(reloaded)).toEqual(simulate(raw));
  });
});
