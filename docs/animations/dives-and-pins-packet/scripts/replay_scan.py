"""Replays the 110 M10-08 CPU gate runs and records which states each wrestler visits (read-only for the repo).

    python3 -I -B docs/animations/dives-and-pins-packet/scripts/replay_scan.py <work_dir>

The gate's two replay tests (`passes 3600-update CPU-vs-CPU ...` and `passes 3600-update scripted-human-vs-CPU ...`,
tests/combat/cpuIntegration.test.ts) are copied unchanged into a temporary directory under the git-ignored
node_modules/ (so `vitest` resolves), with exactly three text edits: the relative `./matchDevHarness` import becomes
absolute, one line after `trace.push(row);` records each update's per-wrestler states, and an afterAll writes the
record. Vitest runs that copy alone (`--maxWorkers=1`, `-t "passes 3600-update"`) with a temporary config that
extends vitest.config.ts. The copy and config are deleted on exit. Writes replays.json in work_dir: every run's
label, seed, writer list, update count and the set and first tick of each visited state per wrestler, plus the
union over all runs.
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
const __dvRuns: { label: string; seed: string; writers: string; updates: number; states: Record<string, number>[] }[] = [];
let __dvCurrent: { label: string; seed: string; writers: string; updates: number; states: Record<string, number>[] } | null = null;
function __dvVisit(seed: bigint, writers: readonly EffectiveWriter[], row: TraceRow): void {
  const key = `${seed}|${JSON.stringify(writers)}`;
  if (!__dvCurrent || __dvCurrent.label !== key || row.tick <= __dvCurrent.updates) {
    __dvCurrent = { label: key, seed: String(seed), writers: JSON.stringify(writers), updates: 0, states: [{}, {}] };
    __dvRuns.push(__dvCurrent);
  }
  __dvCurrent.updates = row.tick;
  row.states.forEach((s, i) => { const m = __dvCurrent!.states[i]; if (!(s in m)) m[s] = row.tick; });
}
afterAll(async () => {
  const fs = await import("node:fs");
  fs.writeFileSync(process.env.DV_REPLAY_OUT!, JSON.stringify(__dvRuns));
});
"""


def main() -> None:
    work = Path(sys.argv[1])
    work.mkdir(parents=True, exist_ok=True)
    text = SRC.read_text()
    edits = [
        ('from "./matchDevHarness";', f'from "{(REPO / "tests/combat/matchDevHarness").as_posix()}";'),
        ("    trace.push(row);\n", "    trace.push(row);\n    __dvVisit(seed, writers, row);\n"),
        ('import { beforeAll, describe, expect, it } from "vitest";',
         'import { afterAll, beforeAll, describe, expect, it } from "vitest";'),
        ("const MAX_SINGLES_UPDATES = 3600;\n", "const MAX_SINGLES_UPDATES = 3600;\n" + HOOK),
    ]
    for old, new in edits:
        if text.count(old) != 1:
            raise SystemExit(f"replay_scan: anchor not found exactly once: {old!r}")
        text = text.replace(old, new)
    tmp = Path(tempfile.mkdtemp(prefix=".vpg-dives-replays-", dir=REPO / "node_modules"))
    try:
        (tmp / "replays.test.ts").write_text(text)
        (tmp / "vitest.config.mjs").write_text(
            f'import base from "{(REPO / "vitest.config.ts").as_posix()}";\n'
            "export default { ...base, test: { ...base.test, include: [\"" + (tmp / "replays.test.ts").as_posix()
            + "\"], dir: \"" + tmp.as_posix() + "\" } };\n")
        out = work / "replays_raw.json"
        env = dict(os.environ, DV_REPLAY_OUT=str(out))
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
    for r in runs:
        for i, m in enumerate(r["states"]):
            for s in m:
                union.setdefault(s, [0, 0])[i] += 1
    data = {"source": "tests/combat/cpuIntegration.test.ts (two 3600-update replay tests, copied unchanged + state hook)",
            "runs": len(runs), "updates_total": sum(r["updates"] for r in runs),
            "runs_detail": [{"seed": r["seed"], "writers": json.loads(r["writers"]), "updates": r["updates"],
                             "states": [dict(sorted(m.items(), key=lambda kv: int(kv[0]))) for m in r["states"]]}
                            for r in runs],
            "state_union_run_counts": dict(sorted(union.items(), key=lambda kv: int(kv[0])))}
    (work / "replays.json").write_text(json.dumps(data, indent=1) + "\n")
    dives = {s: union[s] for s in union if int(s) in (10, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 99)}
    print(f"replays: {len(runs)} runs, {data['updates_total']} updates; climb/dive/99 states visited: {dives or 'none'}")


if __name__ == "__main__":
    main()
