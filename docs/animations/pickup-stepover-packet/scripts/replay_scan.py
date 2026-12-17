"""Replays the 110 M10-08 CPU gate runs and counts the moments the pick-up (56) and the step-overs (158/159) could
change (read-only for the repo).

    python3 -I -B docs/animations/pickup-stepover-packet/scripts/replay_scan.py <work_dir>

The gate's two replay tests (`passes 3600-update CPU-vs-CPU ...` and `passes 3600-update scripted-human-vs-CPU ...`,
tests/combat/cpuIntegration.test.ts) are copied into the packet's temporary work directory. Four text edits instrument
the copy: the relative `./matchDevHarness` import becomes absolute,
`afterAll` is imported, a hook after `trace.push(row);` reads the live match, and an afterAll writes the record. Vitest
runs that copy alone (`--maxWorkers=1`, `-t "passes 3600-update"`) with a temporary config that extends
vitest.config.ts. The copy and config are deleted on exit. Writes replays.json in work_dir.

Per update and wrestler the hook compares the previous update (state, pelvis, surface) with this update's pad and
state, and counts, by writer kind (cpu / human):
* r_press_near_lying: in 1, R pressed (fresh edge), opponent in 49, pelvises < 100 apart, same surface;
* r_down_near_lying: the same with R held (down) instead of pressed, which is what 1 reads for guard today;
* run_press_near_lying: in 1, C-Down pressed, opponent in 49, < 100 apart, same surface (158 candidates);
* run_stopped_by_lying: 3 -> 1 this update with the opponent in 49 and <= 70 apart (159 candidates);
plus each state's first tick per run (56, 57, 158 and 159 must never appear).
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

HOOK = """
type __PsCount = Record<string, Record<string, number>>;
const __psRuns: { seed: string; writers: string; updates: number; states: Record<string, number>[]; counts: __PsCount; postures: Record<string, number> }[] = [];
let __psCurrent: (typeof __psRuns)[number] | null = null;
let __psLast: { state: number; x: number; z: number; bits: number; posture: string }[] | null = null;
function __psVisit(seed: bigint, writers: readonly EffectiveWriter[], row: TraceRow, wrestlers: readonly Wrestler[]): void {
  const key = `${seed}|${JSON.stringify(writers)}`;
  if (!__psCurrent || `${__psCurrent.seed}|${__psCurrent.writers}` !== key || row.tick <= __psCurrent.updates) {
    __psCurrent = { seed: String(seed), writers: JSON.stringify(writers), updates: 0, states: [{}, {}], counts: {}, postures: {} };
    __psRuns.push(__psCurrent);
    __psLast = null;
  }
  const run = __psCurrent;
  run.updates = row.tick;
  row.states.forEach((s, i) => { const m = run.states[i]; if (!(s in m)) m[s] = row.tick; });
  const last = __psLast;
  if (last) for (const i of [0, 1]) {
    const o = 1 - i, me = last[i], them = last[o], pad = row.pads[i], kind = writers[i].kind;
    const gap = Math.hypot(me.x - them.x, me.z - them.z), same = (me.bits & them.bits) !== 0;
    const bump = (name: string) => { (run.counts[name] ??= {})[kind] = (run.counts[name][kind] ?? 0) + 1; };
    if (me.state === 1 && them.state === 49 && same && gap < 100) {
      bump("in_1_near_lying");
      if (pad.pressed & BUTTON.R) { bump("r_press_near_lying"); run.postures[them.posture] = (run.postures[them.posture] ?? 0) + 1; }
      if (pad.down & BUTTON.R) bump("r_down_near_lying");
      if (pad.pressed & BUTTON.C_DOWN) bump("run_press_near_lying");
    }
    if (me.state === 3 && row.states[i] === 1 && them.state === 49 && same && gap <= 70) bump("run_stopped_by_lying");
    if (me.state === 3 && them.state === 49 && same && gap <= 120) bump("running_within_120_of_lying");
  }
  __psLast = wrestlers.map(w => ({ state: w.state, x: w.body!.pelvis.x, z: w.body!.pelvis.z, bits: w.body!.loc.bits,
    posture: w.posture.lying ? (w.posture.sitting ? (w.posture.faceDown ? "all fours" : "sitting") : w.posture.faceDown ? "face down" : "face up") : "standing" }));
}
afterAll(async () => {
  const fs = await import("node:fs");
  fs.writeFileSync(process.env.PS_REPLAY_OUT!, JSON.stringify(__psRuns));
});
"""


def main() -> None:
    work = Path(sys.argv[1])
    work.mkdir(parents=True, exist_ok=True)
    text = SRC.read_text()
    edits = [
        ('from "./matchDevHarness";', f'from "{(REPO / "tests/combat/matchDevHarness").as_posix()}";'),
        ("    trace.push(row);\n", "    trace.push(row);\n    __psVisit(seed, writers, row, match.wrestlers);\n"),
        ('import { beforeAll, describe, expect, it } from "vitest";',
         'import { afterAll, beforeAll, describe, expect, it } from "vitest";'),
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
        env = dict(os.environ, PS_REPLAY_OUT=str(out))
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
    totals: dict[str, dict[str, int]] = {}
    runs_with: dict[str, int] = {}
    postures: dict[str, int] = {}
    for r in runs:
        for i, m in enumerate(r["states"]):
            for s in m:
                union.setdefault(s, [0, 0])[i] += 1
        for name, by in r["counts"].items():
            runs_with[name] = runs_with.get(name, 0) + 1
            for kind, n in by.items():
                totals.setdefault(name, {}).setdefault(kind, 0)
                totals[name][kind] += n
        for p, n in r["postures"].items():
            postures[p] = postures.get(p, 0) + n
    data = {"source": "tests/combat/cpuIntegration.test.ts (two 3600-update replay tests, copied unchanged + read-only hook)",
            "runs": len(runs), "updates_total": sum(r["updates"] for r in runs),
            "counts_by_writer": {k: dict(sorted(v.items())) for k, v in sorted(totals.items())},
            "runs_with_at_least_one": dict(sorted(runs_with.items())),
            "opponent_posture_at_r_press": dict(sorted(postures.items())),
            "new_states_visited": {s: union.get(str(s), [0, 0]) for s in (56, 57, 158, 159)},
            "state_union_run_counts": dict(sorted(union.items(), key=lambda kv: int(kv[0])))}
    (work / "replays.json").write_text(json.dumps(data, indent=1) + "\n")
    print(f"replays: {len(runs)} runs, {data['updates_total']} updates; R pressed near a lying opponent "
          f"{totals.get('r_press_near_lying', {})}; runs stopped by a lying opponent {totals.get('run_stopped_by_lying', {})}")


if __name__ == "__main__":
    main()
