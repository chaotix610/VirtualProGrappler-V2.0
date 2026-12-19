import type { MatchDevFixture } from "@/data/combat/matchDevFixture";
import type { Profile } from "@/data/combat/types";
import { BUTTON } from "@/game/combat/input/buttons";
import { LOCATION } from "@/game/combat/location";
import type { MatchRun } from "./matchBootstrap";
import type { CombatEffect, CombatGap } from "./strikePreview";

export const OUTPUT_PANELS = [
  "Clock", "Input", "State & Move", "Position & Focus", "Condition & Attitude",
  "Damage & Effects", "Timers & Referee", "Rule & Asset Gaps", "Fixture & Movesets",
] as const;
export type OutputPanel = typeof OUTPUT_PANELS[number];

export type MatchEffect = CombatEffect & {
  readonly completedTick: number;
  readonly generation: number;
  readonly sequence: number;
};
export type MatchDiagnostic = CombatGap & { readonly tick: number };

export function participantLabel(profile: Profile): string {
  return profile.displayName?.trim() || profile.shortName || profile.name;
}

/** Copy completed simulation data without sampling pads or advancing RNG. */
export function readGameplay({ match, runtime }: MatchRun) {
  const participants = match.wrestlers.map(w => {
    const body = w.body!;
    const pair = w.engagement;
    const pad = w.pad;
    const testOfStrength = runtime.testOfStrength.snapshot(w);
    return Object.freeze({
      index: w.index,
      name: participantLabel(w.profile!),
      ...(testOfStrength ? { testOfStrength } : {}),
      input: Object.freeze({
        down: pad.down, pressed: pad.pressed, recent: pad.recent, stick: pad.stick,
        decisions: Object.freeze(Object.fromEntries(Object.entries(BUTTON).map(([name, bit]) => {
          const age = pad.pressAge(bit);
          return [name, Object.freeze({ tapHold: pad.tapHold(bit), heldUpdates: pad.heldUpdates(bit),
            pressAge: Number.isFinite(age) ? age : null })];
        }))),
      }),
      state: Object.freeze({
        leaf: w.state, name: match.states.get(w.state).name, step: w.step, frame: w.frame,
        clip: body.animation?.clip.file ?? null, move: runtime.activeMove(w), nextSlot: runtime.nextSlot,
      }),
      spatial: Object.freeze({
        ...body.position, yaw: body.yaw, locationBits: body.loc.bits,
        location: Object.entries(LOCATION).filter(([, bit]) => body.loc.bits & bit)
          .map(([name]) => name.toLowerCase().replaceAll("_", " ")).join(", ") || "Unavailable",
        focus: body.focus?.index ?? null,
        pair: pair && Object.freeze({ kind: pair.kind, actor: pair.actor.index, receiver: pair.receiver.index }),
        pose: Object.freeze(body.pose.map(joint => Object.freeze({ ...joint }))),
      }),
      condition: runtime.condition.snapshot(w),
      attitude: runtime.spirit.snapshot(w),
      timers: runtime.clocks(w),
    });
  });

  return Object.freeze({
    clock: Object.freeze({ tick: match.tick, seed: match.rng.seed.toString(), rng: match.rng.stateHex,
      nextStart: match.start, lastPass: Object.freeze([...match.lastTurnOrder]) }),
    participants: Object.freeze(participants),
  });
}

export type GameplaySnapshot = ReturnType<typeof readGameplay>;
export type ParticipantSnapshot = GameplaySnapshot["participants"][number];

export function readFixture(fixture: MatchDevFixture, alignment: string, lighting: string) {
  return Object.freeze({
    arena: fixture.arena.id, stage: fixture.stage.id, provenance: "Bundled arena",
    arenaPath: fixture.arenaPath, seed: fixture.seed.toString(), selectedClips: fixture.startupClipFiles.length,
    runningGrapples: fixture.runningGrapples,
    hitRadii: Object.freeze({
      mode: `Normalized per model · ${fixture.hitRadii.rootScale} m/unit`,
      sources: Object.freeze(fixture.participants.map(row => Object.freeze({ index: row.index, model: row.modelPath }))),
    }),
    alignment, lighting,
    referee: "Official singles Match Director · 12-update approach, counts 1 / 2 / 3 on eligible pin-hold updates 30 / 60 / 90; shared ringside count-out 10",
    participants: Object.freeze(fixture.participants.map(row => Object.freeze({
      index: row.index, id: row.id, name: participantLabel(row.profile), costume: row.costume,
      rosterIndex: row.profile.rosterIndex, profile: row.profilePath, model: row.modelPath, hitRadii: row.modelPath,
      moveset: row.movesetProvenance,
      weightLb: row.profile.weightLb, weightFactor: row.profile.weightFactor, weightClass: row.profile.weightClass,
      sourceParameters: row.profile.sourceParameters, parameters: row.profile.parameters,
    }))),
  });
}

export type FixtureSnapshot = ReturnType<typeof readFixture>;
