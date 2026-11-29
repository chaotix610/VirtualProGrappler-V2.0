<template>
  <aside class="match-outputs" aria-label="Match developer outputs" tabindex="0">
    <section v-for="panel in visible" :key="panel" :aria-label="panel">
      <h2>{{ panel }}</h2>
      <pre>{{ format(details[panel]) }}</pre>
    </section>
  </aside>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { DeviceSnapshot } from "@/game/InputRouter";
import { OUTPUT_PANELS, type FixtureSnapshot, type OutputPanel, type ParticipantSnapshot } from "./matchDevSnapshots";
import type { MatchDevView } from "./matchDevSession";

const props = defineProps<{ view: MatchDevView; fixture: FixtureSnapshot | null; devices: DeviceSnapshot }>();
const visible = computed(() => OUTPUT_PANELS.filter(panel => props.view.presentation.outputs.includes(panel)));
const details = computed<Partial<Record<OutputPanel, unknown>>>(() => {
  const game = props.view.gameplay;
  if (!game) return {};
  const director = props.view.director;
  const forPlayers = <T,>(read: (player: ParticipantSnapshot) => T) =>
    Object.fromEntries(game.participants.map(player => [player.index, read(player)]));
  const selected = new Set(visible.value);
  const outputs: Partial<Record<OutputPanel, unknown>> = {};
  if (selected.has("Clock")) outputs.Clock = {
    ...game.clock,
    phase: director?.phase ?? null,
    elapsedActiveTicks: director?.elapsedActiveTicks ?? null,
    clock: director?.clock ?? null,
    remainingActiveTicks: director?.remainingActiveTicks ?? null,
    block: props.view.blockReason,
  };
  if (selected.has("Input")) outputs.Input = forPlayers(player => {
    const isP2 = player.index === 1;
    const slot = player.index === 0 ? 0 : props.view.opponent === "controller2" ? 1 : null;
    const device = slot === null ? null : props.devices.slots[slot];
    const mode = player.index === 0
      ? "Player 1"
      : props.view.opponent === "controller2"
        ? "Controller 2"
        : props.view.opponent === "cpu"
          ? "CPU"
          : "Idle";
    const cpu = isP2 ? {
      writer: props.view.cpu.writer,
      preset: props.view.cpu.preset,
      gesture: props.view.cpu.gesture,
      decisionTick: props.view.cpu.decisionTick,
      withheld: props.view.cpu.withheld,
    } : undefined;
    return {
      slot, device: device?.label ?? null, status: device?.state ?? null, mode,
      ...(cpu ? { cpu } : {}),
      ...player.input,
    };
  });
  if (selected.has("State & Move")) outputs["State & Move"] = forPlayers(player => player.state);
  if (selected.has("Position & Focus")) outputs["Position & Focus"] = forPlayers(({ spatial: { pose: _pose, ...position } }) => position);
  if (selected.has("Condition & Attitude")) outputs["Condition & Attitude"] = forPlayers(player => ({
    ...player.condition, specialTimer: player.attitude.timer,
  }));
  if (selected.has("Damage & Effects")) outputs["Damage & Effects"] = props.view.effects;
  if (selected.has("Timers & Referee")) outputs["Timers & Referee"] = {
    referee: director
      ? {
        phase: director.phase,
        elapsedActiveTicks: director.elapsedActiveTicks,
        clock: director.clock,
        rules: director.rules,
        pin: director.referee,
        countOut: director.countOut,
        result: director.result,
        halt: director.halt,
        cues: props.view.directorCues.slice(-12),
      }
      : "Undirected",
    participants: forPlayers(player => player.timers),
  };
  if (selected.has("Rule & Asset Gaps")) outputs["Rule & Asset Gaps"] = props.view.diagnostic ?? [];
  if (selected.has("Fixture & Movesets")) outputs["Fixture & Movesets"] = props.fixture;
  return outputs;
});

function format(value: unknown): string {
  if (Array.isArray(value) && !value.length) return "Empty";
  return JSON.stringify(value ?? null, (_key, field) => field ?? "Unavailable", 2);
}
</script>

<style scoped>
.match-outputs { max-height: 100%; overflow: auto; width: min(24rem, 100%); pointer-events: auto; }
section { background: #121419f5; border-left: 2px solid #d09662; margin-bottom: .4rem; }
h2 { font-size: .9rem; margin: 0; padding: .5rem .7rem; background: #24242c; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; padding: .6rem .7rem; margin: 0; font-size: .75rem; color: #dfdce0; }
</style>
