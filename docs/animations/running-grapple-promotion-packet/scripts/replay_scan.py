"""Replays the 110 M10-08 CPU gate runs and records every voluntary run's approach to its opponent, so the proposed
CPU running-grapple press rule (RGP-D spec) can be counted against the unchanged replays (read-only for the repo).

    python3 -I -B docs/animations/running-grapple-promotion-packet/scripts/replay_scan.py <work_dir>

Method: the running-grapple packet's replay_scan.py (itself from the chained-counters packet). The gate's two replay
tests (`passes 3600-update CPU-vs-CPU ...` and `passes 3600-update scripted-human-vs-CPU ...`,
tests/combat/cpuIntegration.test.ts) are copied into the packet's temporary work directory with four text edits (an
absolute harness import, `afterAll` imported, a hook after `trace.push(row);`, an afterAll that writes the record) and
run alone (`--maxWorkers=1`, `-t "passes 3600-update"`) with a temporary config extending vitest.config.ts. The copy and
config are deleted on exit. Writes replays_raw.json in work_dir; promote.py applies the press rule.

Per update and wrestler in voluntary running (state 3, run bit 0x20 clear) the hook stores: the writer kind (cpu /
human), the run's index, the tick, the opponent's state, engagement, lying posture, whether both share the location
bits, the pelvis gap (cm), the bearing error of the opponent from the runner's yaw (deg) and the facing class (104 when
the opponent faces the runner within 90 degrees, else 105; runningGrapples.ts runningGrappleSlot). It also stores the
runner's pad words so a held A could be seen (none is expected).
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
interface __RgpRow { k: string; run: number; tick: number; ts: number; te: number; ly: number; same: number; gap: number; th: number; slot: number; a2: number }
const __rgpRuns: { seed: string; writers: string; updates: number; runs: number; rows: __RgpRow[] }[] = [];
let __rgpCurrent: (typeof __rgpRuns)[number] | null = null;
let __rgpLast: { state: number; bits: number; down: number }[] | null = null;
const __rgpRunId: number[] = [0, 0];
function __rgpVisit(seed: bigint, writers: readonly EffectiveWriter[], row: TraceRow, wrestlers: readonly Wrestler[]): void {
  const key = `${seed}|${JSON.stringify(writers)}`;
  if (!__rgpCurrent || `${__rgpCurrent.seed}|${__rgpCurrent.writers}` !== key || row.tick <= __rgpCurrent.updates) {
    __rgpCurrent = { seed: String(seed), writers: JSON.stringify(writers), updates: 0, runs: 0, rows: [] };
    __rgpRuns.push(__rgpCurrent);
    __rgpLast = null;
  }
  const run = __rgpCurrent;
  run.updates = row.tick;
  const now = wrestlers.map((w, i) => ({ state: w.state, bits: w.body!.run.bits, down: row.pads[i].down }));
  const last = __rgpLast;
  for (const i of [0, 1]) {
    const me = wrestlers[i], them = wrestlers[1 - i], b = me.body!, o = them.body!;
    if (me.state !== 3 || (b.run.bits & 0x20) !== 0) continue;
    if (!last || last[i].state !== 3) { run.runs++; __rgpRunId[i] = run.runs; }
    const dx = o.pelvis.x - b.pelvis.x, dz = o.pelvis.z - b.pelvis.z;
    const bearing = Math.atan2(dx, dz) * 180 / Math.PI;
    const th = (((bearing - b.yaw) % 360) + 540) % 360 - 180;
    const facing = Math.abs((((o.yaw - (bearing + 180)) % 360) + 540) % 360 - 180);
    run.rows.push({ k: writers[i].kind, run: __rgpRunId[i], tick: row.tick, ts: them.state, te: them.engagement ? 1 : 0,
      ly: them.posture.lying ? 1 : 0, same: b.loc.bits === o.loc.bits ? 1 : 0, gap: Math.round(Math.hypot(dx, dz) * 10) / 10,
      th: Math.round(th * 10) / 10, slot: facing <= 90 ? 104 : 105,
      a2: last && (row.pads[i].down & BUTTON.A) && (last[i].down & BUTTON.A) ? 1 : 0 });
  }
  __rgpLast = now;
}
afterAll(async () => {
  const fs = await import("node:fs");
  fs.writeFileSync(process.env.RGP_REPLAY_OUT!, JSON.stringify(__rgpRuns));
});
"""


def main() -> None:
    work = Path(sys.argv[1])
    work.mkdir(parents=True, exist_ok=True)
    text = SRC.read_text()
    edits = [
        ('from "./matchDevHarness";', f'from "{(REPO / "tests/combat/matchDevHarness").as_posix()}";'),
        ("    trace.push(row);\n", "    trace.push(row);\n    __rgpVisit(seed, writers, row, match.wrestlers);\n"),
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
        env = dict(os.environ, RGP_REPLAY_OUT=str(out))
        cmd = ["npx", "vitest", "run", "--config", str(tmp / "vitest.config.mjs"), "--root", str(REPO),
               "--maxWorkers=1", "-t", "passes 3600-update", str(tmp / "replays.test.ts")]
        res = subprocess.run(cmd, cwd=REPO, env=env, capture_output=True, text=True)
        if res.returncode != 0:
            sys.stdout.write(res.stdout[-4000:] + res.stderr[-4000:])
            raise SystemExit("replay_scan: vitest failed")
        runs = json.loads(out.read_text())
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print(f"replays: {len(runs)} runs, {sum(r['updates'] for r in runs)} updates, "
          f"{sum(r['runs'] for r in runs)} voluntary runs, {sum(len(r['rows']) for r in runs)} running updates")


if __name__ == "__main__":
    main()
