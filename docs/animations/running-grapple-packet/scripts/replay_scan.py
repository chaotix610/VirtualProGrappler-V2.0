"""Replays the 110 M10-08 CPU gate runs and counts the moments a running grapple (slots 104/105, a new running A
branch) would touch (read-only for the repo).

    python3 -I -B docs/animations/running-grapple-packet/scripts/replay_scan.py <work_dir>

Method copied from the chained-counters packet's replay_scan.py: the gate's two replay tests (`passes 3600-update
CPU-vs-CPU ...` and `passes 3600-update scripted-human-vs-CPU ...`, tests/combat/cpuIntegration.test.ts) are copied
into the packet's temporary work directory. Four text edits instrument the copy: the relative `./matchDevHarness`
import becomes absolute, `afterAll` is imported, a hook after `trace.push(row);` reads the live match, and an afterAll
writes the record. Vitest runs that copy alone (`--maxWorkers=1`, `-t "passes 3600-update"`) with a temporary config
that extends vitest.config.ts. The copy and config are deleted on exit. Writes replays.json in work_dir.

Per update and wrestler the hook compares the previous update (state, run bits, pelvis, yaw, pad) with this update and
counts, by writer kind (cpu / human):
* voluntary_run_start / whipped_run_start: the wrestler enters 3 without / with run bit 0x20;
* a_down_two_while_running_{voluntary,whipped}: in 3 (both updates), A down this update and the last (the slot-map
  104 rule), split by run bit 0x20;
* a_down_two_running_target_{front,back}: the voluntary ones whose opponent's pelvis is within 200 cm and within
  80 degrees of the runner's facing, opponent facing the runner (|yaw difference| > 90: slot 104) or away (105);
* ..._target_eligible: those whose opponent is in a grabContacts TARGET_STATE (1-5, 23, 24, 34-37, 45, 50, 51, 53,
  76, 77, 80, 107);
* runner_meets_blocker: a voluntary runner within 200 cm and 80 degrees of an opponent in 107 (the grapple block);
* b_press_while_running_voluntary: today's running strike entry, for scale;
plus each state's first tick per run (160 and 161 must never appear).
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
SRC = REPO / "tests" / "combat" / "cpuIntegration.test.ts"
NEW_STATES = (159, 160, 161)
COUNTERS = ("voluntary_run_start", "whipped_run_start", "a_down_two_while_running_voluntary", "a_down_two_while_running_whipped",
            "a_down_two_running_target_front", "a_down_two_running_target_back", "a_down_two_running_target_front_eligible",
            "a_down_two_running_target_back_eligible", "runner_meets_blocker", "b_press_while_running_voluntary")
WRITERS = ("cpu", "human", "idle")  # EffectiveWriter kinds (src/game/combat/cpu/writers.ts)

HOOK = """
type __RgCount = Record<string, Record<string, number>>;
interface __RgLast { state: number; bits: number; x: number; z: number; yaw: number; down: number }
const __rgRuns: { seed: string; writers: string; updates: number; states: Record<string, number>[]; counts: __RgCount }[] = [];
let __rgCurrent: (typeof __rgRuns)[number] | null = null;
let __rgLast: __RgLast[] | null = null;
const __rgTargets = new Set([1, 2, 3, 4, 5, 23, 24, 34, 35, 36, 37, 45, 50, 51, 53, 76, 77, 80, 107]);
function __rgVisit(seed: bigint, writers: readonly EffectiveWriter[], row: TraceRow, wrestlers: readonly Wrestler[]): void {
  const key = `${seed}|${JSON.stringify(writers)}`;
  if (!__rgCurrent || `${__rgCurrent.seed}|${__rgCurrent.writers}` !== key || row.tick <= __rgCurrent.updates) {
    __rgCurrent = { seed: String(seed), writers: JSON.stringify(writers), updates: 0, states: [{}, {}], counts: {} };
    __rgRuns.push(__rgCurrent);
    __rgLast = null;
  }
  const run = __rgCurrent;
  run.updates = row.tick;
  row.states.forEach((s, i) => { const m = run.states[i]; if (!(s in m)) m[s] = row.tick; });
  const now: __RgLast[] = wrestlers.map((w, i) => ({ state: w.state, bits: w.body!.run.bits, x: w.body!.pelvis.x, z: w.body!.pelvis.z,
    yaw: w.body!.yaw, down: row.pads[i].down }));
  const last = __rgLast;
  if (last) for (const i of [0, 1]) {
    const o = 1 - i, me = now[i], them = now[o], was = last[i], pad = row.pads[i], kind = writers[i].kind;
    const bump = (name: string) => { (run.counts[name] ??= {})[kind] = (run.counts[name][kind] ?? 0) + 1; };
    const whipped = (me.bits & 0x20) !== 0;
    if (me.state === 3 && was.state !== 3) bump(whipped ? "whipped_run_start" : "voluntary_run_start");
    const gap = Math.hypot(them.x - me.x, them.z - me.z);
    const bearing = Math.atan2(them.x - me.x, them.z - me.z) * 180 / Math.PI;
    const aim = Math.abs((((bearing - me.yaw) % 360) + 540) % 360 - 180);
    const facing = Math.abs((((me.yaw - them.yaw) % 360) + 540) % 360 - 180);
    const ahead = gap <= 200 && aim <= 80;
    if (me.state === 3 && was.state === 3 && (pad.down & BUTTON.A) && (was.down & BUTTON.A)) {
      bump(whipped ? "a_down_two_while_running_whipped" : "a_down_two_while_running_voluntary");
      if (!whipped && ahead) {
        const side = facing > 90 ? "front" : "back";
        bump(`a_down_two_running_target_${side}`);
        if (__rgTargets.has(them.state)) bump(`a_down_two_running_target_${side}_eligible`);
      }
    }
    if (me.state === 3 && !whipped && ahead && them.state === 107) bump("runner_meets_blocker");
    if (me.state === 3 && !whipped && (pad.pressed & BUTTON.B)) bump("b_press_while_running_voluntary");
  }
  __rgLast = now;
}
afterAll(async () => {
  const fs = await import("node:fs");
  fs.writeFileSync(process.env.RG_REPLAY_OUT!, JSON.stringify(__rgRuns));
});
"""


def main() -> None:
    work = Path(sys.argv[1])
    work.mkdir(parents=True, exist_ok=True)
    text = SRC.read_text()
    edits = [
        ('from "./matchDevHarness";', f'from "{(REPO / "tests/combat/matchDevHarness").as_posix()}";'),
        ("    trace.push(row);\n", "    trace.push(row);\n    __rgVisit(seed, writers, row, match.wrestlers);\n"),
        ('import { beforeAll, describe, expect, it, vi } from "vitest";',
         'import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";'),
        ("const MAX_SINGLES_UPDATES = 3600;\n", "const MAX_SINGLES_UPDATES = 3600;\n" + HOOK),
    ]
    for old, new in edits:
        if text.count(old) != 1:
            raise SystemExit(f"replay_scan: anchor not found exactly once: {old!r}")
        text = text.replace(old, new)
    tmp = Path(tempfile.mkdtemp(prefix="replays-", dir=work))
    try:
        (tmp / "replays.test.ts").write_text(text)
        (tmp / "vitest.config.mjs").write_text(
            f'import base from "{(REPO / "vitest.config.ts").as_posix()}";\n'
            "export default { ...base, cacheDir: \"" + (work / "vite-cache-replays").as_posix() + "\", test: { ...base.test, include: [\""
            + (tmp / "replays.test.ts").as_posix() + "\"], dir: \"" + tmp.as_posix() + "\" } };\n")
        out = work / "replays_raw.json"
        env = dict(os.environ, RG_REPLAY_OUT=str(out))
        cmd = ["npx", "vitest", "run", "--config", str(tmp / "vitest.config.mjs"), "--root", str(REPO),
               "--maxWorkers=1", "-t", "passes 3600-update", str(tmp / "replays.test.ts")]
        res = subprocess.run(cmd, cwd=REPO, env=env, capture_output=True, text=True)
        if res.returncode != 0:
            sys.stdout.write(res.stdout[-4000:] + res.stderr[-4000:])
            raise SystemExit("replay_scan: vitest failed")
        runs = json.loads(out.read_text())
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    union: dict[str, list[int]] = {}
    totals: dict[str, dict[str, int]] = {name: {kind: 0 for kind in WRITERS} for name in COUNTERS}
    runs_with: dict[str, int] = {name: 0 for name in COUNTERS}
    for r in runs:
        for i, m in enumerate(r["states"]):
            for s in m:
                union.setdefault(s, [0, 0])[i] += 1
        for name, by in r["counts"].items():
            if name not in totals or set(by) - set(WRITERS):
                raise SystemExit(f"replay_scan: unexpected counter {name} {sorted(by)}")
            runs_with[name] += 1
            for kind, n in by.items():
                totals[name][kind] += n
    data = {"source": "tests/combat/cpuIntegration.test.ts (two 3600-update replay tests, copied unchanged + read-only hook)",
            "runs": len(runs), "updates_total": sum(r["updates"] for r in runs),
            "counts_by_writer": {k: totals[k] for k in COUNTERS},
            "runs_with_at_least_one": {k: runs_with[k] for k in COUNTERS},
            "run_lengths_below_3600": sorted(r["updates"] for r in runs if r["updates"] < 3600),
            "new_states_visited": {s: union.get(str(s), [0, 0]) for s in NEW_STATES},
            "state_union_run_counts": dict(sorted(union.items(), key=lambda kv: int(kv[0])))}
    (work / "replays.json").write_text(json.dumps(data, indent=1) + "\n")
    print(f"replays: {len(runs)} runs, {data['updates_total']} updates; A held while running "
          f"{totals['a_down_two_while_running_voluntary']}; runner meets blocker {totals['runner_meets_blocker']}")


if __name__ == "__main__":
    main()
