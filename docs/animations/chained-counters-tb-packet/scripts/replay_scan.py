"""Replays the 110 M10-08 CPU gate runs and counts the moments 91/92 (whip and runner catches), 136/137 (grabs on a
climbing or perched opponent) and the chained links (85/86 "chained", the 93-96 stand-in) touch (read-only for the repo).

    python3 -I -B docs/animations/chained-counters-tb-packet/scripts/replay_scan.py <work_dir>

The gate's two replay tests (`passes 3600-update CPU-vs-CPU ...` and `passes 3600-update scripted-human-vs-CPU ...`,
tests/combat/cpuIntegration.test.ts) are copied into the packet's temporary work directory. Four text edits instrument
the copy: the relative `./matchDevHarness` import becomes absolute, `afterAll` is imported, a hook after
`trace.push(row);` reads the live match, and an afterAll writes the record. Vitest runs that copy alone
(`--maxWorkers=1`, `-t "passes 3600-update"`) with a temporary config that extends vitest.config.ts. The copy and
config are deleted on exit. Writes replays.json in work_dir.

Per update and wrestler the hook compares the previous update (state, step, run bits, pelvis, joints, engagement) with
this update and counts, by writer kind (cpu / human):
* a_press_vs_runner_{whipped,voluntary}: in 1, A pressed, opponent in 3/4 and < 150 cm (pelvis), opponent whipped
  (run bit 0x20) or not;
* grab_on_runner_{whipped,voluntary}: 1 -> 80 this update with the opponent in 3/4 and < 150 cm, and
  grab_on_runner_voluntary_facing_160: the voluntary ones whose runner faces the grabber (|yaw difference| >= 1821
  units, the slot 86/88 condition);
* lockup_from_runner: a lock-up (81/82) that starts within 30 updates of a grab on a runner;
* a_press_vs_turnbuckle_{climbing,perched}: in 1, A pressed, opponent in 10 (step 0 / 3) and < 200 cm;
* chained_start: a "chained" engagement starts (actor side), with each wrestler's largest joint jump that update;
* whip_runs: an opponent gains run bit 0x20;
plus each state's first tick per run (91-96, 102/103, 136/137 and 208/209 must never appear).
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
NEW_STATES = (91, 92, 93, 94, 95, 96, 102, 103, 136, 137, 208, 209)
COUNTERS = ("a_press_vs_runner_whipped", "a_press_vs_runner_voluntary", "grab_on_runner_whipped", "grab_on_runner_voluntary",
            "grab_on_runner_voluntary_facing_160", "lockup_from_runner", "a_press_vs_turnbuckle_climbing",
            "a_press_vs_turnbuckle_perched", "chained_start", "whip_runs")  # every counter is reported, zeros included
WRITERS = ("cpu", "human", "idle")  # EffectiveWriter kinds (src/game/combat/cpu/writers.ts)

HOOK = """
type __CtCount = Record<string, Record<string, number>>;
interface __CtLast { state: number; step: number; bits: number; x: number; z: number; yaw: number; joints: { x: number; y: number; z: number }[]; pair: string | null }
const __ctRuns: { seed: string; writers: string; updates: number; states: Record<string, number>[]; counts: __CtCount; chained: number[][] }[] = [];
let __ctCurrent: (typeof __ctRuns)[number] | null = null;
let __ctLast: __CtLast[] | null = null;
let __ctGrabAt = [-1000, -1000];
function __ctVisit(seed: bigint, writers: readonly EffectiveWriter[], row: TraceRow, wrestlers: readonly Wrestler[]): void {
  const key = `${seed}|${JSON.stringify(writers)}`;
  if (!__ctCurrent || `${__ctCurrent.seed}|${__ctCurrent.writers}` !== key || row.tick <= __ctCurrent.updates) {
    __ctCurrent = { seed: String(seed), writers: JSON.stringify(writers), updates: 0, states: [{}, {}], counts: {}, chained: [] };
    __ctRuns.push(__ctCurrent);
    __ctLast = null;
    __ctGrabAt = [-1000, -1000];
  }
  const run = __ctCurrent;
  run.updates = row.tick;
  row.states.forEach((s, i) => { const m = run.states[i]; if (!(s in m)) m[s] = row.tick; });
  const now: __CtLast[] = wrestlers.map((w, i) => ({ state: w.state, step: w.step, bits: w.body!.run.bits, x: w.body!.pelvis.x, z: w.body!.pelvis.z, yaw: w.body!.yaw,
    joints: w.body!.joints.map(j => ({ x: j.x, y: j.y, z: j.z })), pair: row.pairs[i] }));
  const last = __ctLast;
  if (last) for (const i of [0, 1]) {
    const o = 1 - i, me = last[i], them = last[o], pad = row.pads[i], kind = writers[i].kind;
    const gap = Math.hypot(me.x - them.x, me.z - them.z);
    const bump = (name: string) => { (run.counts[name] ??= {})[kind] = (run.counts[name][kind] ?? 0) + 1; };
    const runner = them.state === 3 || them.state === 4, whipped = (them.bits & 0x20) !== 0;
    if (me.state === 1 && runner && gap < 150 && (pad.pressed & BUTTON.A)) bump(whipped ? "a_press_vs_runner_whipped" : "a_press_vs_runner_voluntary");
    if (me.state === 1 && now[i].state === 80 && runner && gap < 150) {
      bump(whipped ? "grab_on_runner_whipped" : "grab_on_runner_voluntary");
      // slot 86/88 also covers a non-whipped runner facing you: |yaw difference| >= 1821/4096 turn (160.0 deg)
      const diff = Math.abs((((me.yaw - them.yaw) % 360) + 540) % 360 - 180);
      if (!whipped && diff >= 1821 * 360 / 4096) bump("grab_on_runner_voluntary_facing_160");
      __ctGrabAt[i] = row.tick;
    }
    if (now[i].pair?.startsWith("lockup:") && !me.pair?.startsWith("lockup:") && now[i].pair.endsWith(`${i}->${o}`) && row.tick - __ctGrabAt[i] <= 30) bump("lockup_from_runner");
    if (me.state === 1 && them.state === 10 && gap < 200 && (pad.pressed & BUTTON.A)) bump(them.step === 3 ? "a_press_vs_turnbuckle_perched" : "a_press_vs_turnbuckle_climbing");
    if (!(them.bits & 0x20) && (now[o].bits & 0x20)) bump("whip_runs");
    if (now[i].pair?.startsWith("chained:") && now[i].pair.endsWith(`${i}->${o}`) && me.pair !== now[i].pair) {
      bump("chained_start");
      const jump = (w: number) => Math.max(...now[w].joints.map((j, k) => Math.hypot(j.x - last[w].joints[k].x, j.y - last[w].joints[k].y, j.z - last[w].joints[k].z)));
      run.chained.push([row.tick, Math.round(jump(i) * 10) / 10, Math.round(jump(o) * 10) / 10]);
    }
  }
  __ctLast = now;
}
afterAll(async () => {
  const fs = await import("node:fs");
  fs.writeFileSync(process.env.CT_REPLAY_OUT!, JSON.stringify(__ctRuns));
});
"""


def main() -> None:
    work = Path(sys.argv[1])
    work.mkdir(parents=True, exist_ok=True)
    text = SRC.read_text()
    edits = [
        ('from "./matchDevHarness";', f'from "{(REPO / "tests/combat/matchDevHarness").as_posix()}";'),
        ("    trace.push(row);\n", "    trace.push(row);\n    __ctVisit(seed, writers, row, match.wrestlers);\n"),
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
        env = dict(os.environ, CT_REPLAY_OUT=str(out))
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
    chained = []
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
        chained += r["chained"]
    jumps = sorted(max(c[1], c[2]) for c in chained)
    data = {"source": "tests/combat/cpuIntegration.test.ts (two 3600-update replay tests, copied unchanged + read-only hook)",
            "runs": len(runs), "updates_total": sum(r["updates"] for r in runs),
            "counts_by_writer": {k: totals[k] for k in COUNTERS},
            "runs_with_at_least_one": {k: runs_with[k] for k in COUNTERS},
            "run_lengths_below_3600": sorted(r["updates"] for r in runs if r["updates"] < 3600),
            "chained_starts": len(chained),
            "chained_largest_joint_jump_cm_min_median_max": [jumps[0], jumps[len(jumps) // 2], jumps[-1]] if jumps else None,
            "new_states_visited": {s: union.get(str(s), [0, 0]) for s in NEW_STATES},
            "state_union_run_counts": dict(sorted(union.items(), key=lambda kv: int(kv[0])))}
    (work / "replays.json").write_text(json.dumps(data, indent=1) + "\n")
    print(f"replays: {len(runs)} runs, {data['updates_total']} updates; grabs on runners "
          f"{ {k: v for k, v in totals.items() if k.startswith('grab_on_runner')} }; chained starts {len(chained)}")


if __name__ == "__main__":
    main()
