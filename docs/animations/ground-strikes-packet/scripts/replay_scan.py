"""Runs the 110 M10-08 CPU gate replays with and without the ground-strike prototype (read-only for the repo).

    python3 -I -B docs/animations/ground-strikes-packet/scripts/replay_scan.py <work_dir>

The gate's two replay tests (`passes 3600-update CPU-vs-CPU ...`, 25 matchups, and `passes 3600-update
scripted-human-vs-CPU ...`, 30 matchups; each matchup runs twice) are copied from tests/combat/cpuIntegration.test.ts
into a temporary directory under the git-ignored node_modules/ (so `vitest` resolves). The only edits: the relative
`./matchDevHarness` import becomes absolute, the two 180 s test limits become 600 s, and hooks are added after the
rig is created, after `trace.push(row);` and at the end. All of the gate's own assertions stay. Vitest runs the copy
alone (`--maxWorkers=1`, `-t "passes 3600-update"`) once per mode:

* baseline: a matchup's first run is the untouched engine; its second run adds the prototype in "observe" mode, which
  records when the B chooser would start a ground strike and does nothing. The gate's own first-equals-second check
  therefore proves that observing is inert.
* human: both runs carry the prototype as proposed (GS-D1 to GS-D12; only a human-controlled attacker starts one).
* all: both runs carry the prototype with no control check.
* ground_baseline / ground_human: only the scripted-human test, with the scripted human also tapping B every fourth
  update while standing (state 1) within 115 cm of a focus lying in state 49 (otherwise the gate's script, which never
  presses B next to a lying opponent). ground_baseline runs today's engine (second run observing); ground_human runs
  the prototype in both runs.
* The ground modes also run eight directed 240-update cases appended to the copy (seed 42n, no director, the gate's
  createCpuMatchRig): a human attacker 90 cm from and facing a hard CPU lying in state 49 (B on the first update) and a
  hard CPU standing in the same place beside a lying idle wrestler, for each of the four lying postures; each case runs
  twice and asserts runtime.namedGap() is null on every update.

Each run's trace rows (pads, states, pairs, positions, health, spirit, timers, both random streams, result) are
hashed, and the rows' own hashes locate the first update that differs from the baseline. Writes replays.json.
Set GS_REUSE=1 to reuse replays_<mode>_raw.json files already in work_dir (development only; run_all.sh never sets it).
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
MODES = ("baseline", "human", "all", "ground_baseline", "ground_human")

HOOK = """
import { createHash as __gsHash } from "node:crypto";
import { readFileSync as __gsRead, writeFileSync as __gsWrite } from "node:fs";
import { installGroundStrikes as __gsInstall, patchBodyPush as __gsPush, withGroundClips as __gsClips } from "@PROTOTYPE@";
import { bytes as __gsBytes } from "@HARNESS@";
const __gsMode = process.env.GS_MODE as "baseline" | "human" | "all";
const __gsRuns: any[] = [];
const __gsSeen = new Map<string, number>();
let __gsCurrent: any = null;
function __gsGroundPad(slot: number, w: Wrestler, run: MatchRun): PadSnapshot {
  const b = w.body, o = b?.focus;
  if (b && o?.body && o.state === 49 && w.state === 1 && Math.hypot(o.body.pelvis.x - b.pelvis.x, o.body.pelvis.z - b.pelvis.z) < 115) {
    if (run.match.tick % 4 !== 0) return EMPTY_PAD;
    __gsCurrent.presses++;
    return padWord(BUTTON.B, BUTTON.B);
  }
  return scriptedHumanPad(slot, w, run);
}
const __gsScript = (slot: number, w: Wrestler, run: MatchRun): PadSnapshot =>
  process.env.GS_SCRIPT === "ground" ? __gsGroundPad(slot, w, run) : scriptedHumanPad(slot, w, run);
async function __gsPrepare(resources: any): Promise<any> {
  if (__gsMode === "baseline") return resources;
  __gsPush();
  const facts = JSON.parse(__gsRead(process.env.GS_FACTS!, "utf8"));
  return { ...resources, prepared: { ...resources.prepared, clips: await __gsClips(resources.prepared.clips, facts, __gsBytes) } };
}
function __gsStart(seed: bigint, writers: readonly EffectiveWriter[], rig: any): any {
  const key = `${seed}|${JSON.stringify(writers)}`, nth = (__gsSeen.get(key) ?? 0) + 1;
  __gsSeen.set(key, nth);
  const run: any = { seed: String(seed), writers, nth, installed: __gsMode !== "baseline" || nth === 2, triggers: [], outcomes: [], presses: 0, rows: [], states: [{}, {}], result: null };
  __gsRuns.push(run);
  __gsCurrent = run;
  if (run.installed) __gsInstall(rig.run.runtime, { mode: __gsMode === "baseline" ? "observe" : __gsMode, clips: loaded.prepared.clips,
    onTrigger: t => run.triggers.push(t), onOutcome: o => run.outcomes.push(o) });
  return run;
}
function __gsRow(run: any, row: TraceRow): void {
  run.rows.push(__gsHash("sha256").update(JSON.stringify(row)).digest("hex").slice(0, 12));
  run.result = row.result;
  row.states.forEach((s, i) => { run.states[i][s] = (run.states[i][s] ?? 0) + 1; });
}
const __gsDirected: any[] = [];
afterAll(() => { __gsWrite(process.env.GS_REPLAY_OUT!, JSON.stringify({ runs: __gsRuns, directed: __gsDirected })); });
"""


DIRECTED = """
describe("ground-strike directed cases (packet copy only)", () => {
  it("ground-strike directed cases at seed 42n", async () => {
    const cases = [
      { label: "human attacker, lying hard CPU", writers: [{ kind: "human", slot: 0 }, { kind: "cpu", difficulty: "hard" }] },
      { label: "hard CPU attacker, lying idle wrestler", writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }] },
    ] as const;
    for (const c of cases) for (const code of [46, 47, 44, 45]) {
      const passes: any[] = [];
      for (let pass = 0; pass < 2; pass++) {
        const rig = createCpuMatchRig({ seed: 42n, director: null, writers: c.writers as unknown as EffectiveWriter[],
          humanScript: (_slot, w, run) => w.index === 0 && run.match.tick < 1 ? padWord(BUTTON.B, BUTTON.B) : EMPTY_PAD });
        const { match, runtime } = rig.run, [a, t] = match.wrestlers;
        const record: any = { label: c.label, code, triggers: [], outcomes: [], states: [[], []], rows: [] };
        __gsInstall(runtime as any, { mode: __gsMode === "baseline" ? "observe" : __gsMode, clips: loaded.prepared.clips,
          onTrigger: x => record.triggers.push(x), onOutcome: x => record.outcomes.push(x) });
        Object.assign(a.body!.position, { x: -90, y: MAT_HEIGHT, z: 0 }); a.body!.yaw = 90;
        Object.assign(t.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 }); t.body!.yaw = 0;
        t.setEndPosture(code);
        match.setState(t, 49);
        (runtime as any).timers.extendGetUp(t, 150);
        a.body!.commitPose(true); t.body!.commitPose(true);
        const health = runtime.condition.snapshot(t).health;
        for (let u = 0; u < 240; u++) {
          await rig.stepOne();
          expect(runtime.namedGap(), `${c.label} ${code} tick ${match.tick}`).toBeNull();
          match.wrestlers.forEach((w, i) => { if (record.states[i].at(-1) !== w.state) record.states[i].push(w.state); });
          record.rows.push(JSON.stringify(match.wrestlers.map(w => [w.state, w.step, w.body!.position.x.toFixed(2),
            w.body!.position.z.toFixed(2), w.body!.yaw.toFixed(2), runtime.condition.snapshot(w).health, runtime.spirit.snapshot(w).spirit])));
        }
        record.target_health_change = runtime.condition.snapshot(t).health - health;
        passes.push(record);
      }
      const { rows, ...first } = passes[0];
      __gsDirected.push({ ...first, replay_identical: JSON.stringify(rows) === JSON.stringify(passes[1].rows) });
    }
  }, 120_000);
});
"""


def copy_text() -> str:
    text = SRC.read_text()
    harness = (REPO / "tests/combat/matchDevHarness").as_posix()
    hook = HOOK.replace("@PROTOTYPE@", (HERE / "ground_strikes_prototype").as_posix()).replace("@HARNESS@", harness)
    edits = [
        ('from "./matchDevHarness";', f'from "{harness}";', 1),
        ('import { beforeAll, describe, expect, it } from "vitest";',
         'import { afterAll, beforeAll, describe, expect, it } from "vitest";', 1),
        ("const MAX_SINGLES_UPDATES = 3600;\n", "const MAX_SINGLES_UPDATES = 3600;\n" + hook, 1),
        ("loaded = await loadFixture(); }, 30_000);", "loaded = await __gsPrepare(await loadFixture()); }, 60_000);", 1),
        ("  const { match, runtime, director } = rig.run;\n",
         "  const { match, runtime, director } = rig.run;\n  const __gsRun = __gsStart(seed, writers, rig);\n", 1),
        ("    trace.push(row);\n", "    trace.push(row);\n    __gsRow(__gsRun, row);\n", 1),
        ("  }, 180_000);\n", "  }, 600_000);\n", 2),
        ("runAuditedSingles(seed, writers, MAX_SINGLES_UPDATES, scriptedHumanPad)",
         "runAuditedSingles(seed, writers, MAX_SINGLES_UPDATES, __gsScript)", 2),
    ]
    for old, new, n in edits:
        if text.count(old) != n:
            raise SystemExit(f"replay_scan: anchor not found exactly {n} time(s): {old!r}")
        text = text.replace(old, new)
    return text + DIRECTED


def run_mode(mode: str, text: str, work: Path) -> list[dict]:
    out = work / f"replays_{mode}_raw.json"
    if os.environ.get("GS_REUSE") == "1" and out.exists():
        return load(out)
    ground = mode.startswith("ground_")
    tmp = Path(tempfile.mkdtemp(prefix=".vpg-ground-replays-", dir=REPO / "node_modules"))
    try:
        (tmp / "replays.test.ts").write_text(text)
        (tmp / "vitest.config.mjs").write_text(
            f'import base from "{(REPO / "vitest.config.ts").as_posix()}";\n'
            "export default { ...base, test: { ...base.test, include: [\"" + (tmp / "replays.test.ts").as_posix()
            + "\"], dir: \"" + tmp.as_posix() + "\" } };\n")
        env = dict(os.environ, GS_REPLAY_OUT=str(out), GS_MODE=mode.removeprefix("ground_"),
                   GS_SCRIPT="ground" if ground else "gate", GS_FACTS=str(work / "facts.json"))
        cmd = ["npx", "vitest", "run", "--config", str(tmp / "vitest.config.mjs"), "--root", str(REPO), "--maxWorkers=1",
               "-t", "passes 3600-update scripted-human|ground-strike directed" if ground else "passes 3600-update",
               str(tmp / "replays.test.ts")]
        res = subprocess.run(cmd, cwd=REPO, env=env, capture_output=True, text=True)
        if res.returncode != 0:
            sys.stdout.write(res.stdout[-6000:] + res.stderr[-6000:])
            raise SystemExit(f"replay_scan: the gate's own checks failed in mode {mode}")
        return load(out)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def load(path: Path) -> dict:
    data = json.loads(path.read_text())
    return data if isinstance(data, dict) else {"runs": data, "directed": []}


def label(run: dict) -> str:
    return " vs ".join(w["kind"] if w["kind"] != "cpu" else f"cpu {w['difficulty']}" for w in run["writers"])


def main() -> None:
    work = Path(sys.argv[1])
    work.mkdir(parents=True, exist_ok=True)
    text = copy_text()
    loaded = {mode: run_mode(mode, text, work) for mode in MODES}
    raw = {mode: v["runs"] for mode, v in loaded.items()}
    key = lambda r: (r["seed"], json.dumps(r["writers"], sort_keys=True))
    base = {key(r): r for r in raw["baseline"] if r["nth"] == 1}
    seen = {key(r): r for r in raw["baseline"] if r["nth"] == 2}
    data: dict = {"source": "tests/combat/cpuIntegration.test.ts, the two 3600-update replay tests with their own assertions",
                  "matchups": len(base), "runs_per_mode": len(raw["baseline"]), "modes": {}, "matchup_rows": []}
    for mode in ("human", "all"):
        firsts = {key(r): r for r in raw[mode] if r["nth"] == 1}
        groups: dict[str, dict] = {}
        for k, b in base.items():
            run = firsts[k]
            kind = "cpu_vs_cpu" if all(w["kind"] == "cpu" for w in b["writers"]) else "scripted_human_vs_cpu"
            g = groups.setdefault(kind, {"matchups": 0, "identical_to_baseline": 0, "strikes_started": 0, "strikes_connected": 0, "started_by": {}})
            first_diff = next((i + 1 for i, (x, y) in enumerate(zip(b["rows"], run["rows"])) if x != y),
                              None if len(b["rows"]) == len(run["rows"]) else min(len(b["rows"]), len(run["rows"])) + 1)
            g["matchups"] += 1
            g["identical_to_baseline"] += first_diff is None and b["result"] == run["result"]
            g["strikes_started"] += len(run["triggers"])
            g["strikes_connected"] += sum(o["hit"] for o in run["outcomes"])
            for t in run["triggers"]:
                g["started_by"][t["control"]] = g["started_by"].get(t["control"], 0) + 1
            if mode == "human":
                watched = seen[k]
                data["matchup_rows"].append({
                    "seed": b["seed"], "wrestlers": label(b), "kind": kind, "baseline_updates": len(b["rows"]),
                    "would_start_human": sum(t["control"] == "human" for t in watched["triggers"]),
                    "would_start_cpu": sum(t["control"] != "human" for t in watched["triggers"]),
                    "first_would_start_update": watched["triggers"][0]["tick"] if watched["triggers"] else None,
                    "first_started_update": run["triggers"][0]["tick"] if run["triggers"] else None,
                    "first_different_update": first_diff, "updates_with_prototype": len(run["rows"]),
                    "result": [b["result"], run["result"]]})
        data["modes"][mode] = groups
    gbase = {key(r): r for r in raw["ground_baseline"] if r["nth"] == 1}
    gseen = {key(r): r for r in raw["ground_baseline"] if r["nth"] == 2}
    rows, files, nexts = [], {}, {}
    for k, b in gbase.items():
        run = next(r for r in raw["ground_human"] if r["nth"] == 1 and key(r) == k)
        again = next(r for r in raw["ground_human"] if r["nth"] == 2 and key(r) == k)
        first_diff = next((i + 1 for i, (x, y) in enumerate(zip(b["rows"], run["rows"])) if x != y),
                          None if len(b["rows"]) == len(run["rows"]) else min(len(b["rows"]), len(run["rows"])) + 1)
        for o in run["outcomes"]:
            files[str(o["file"])] = files.get(str(o["file"]), 0) + 1
            nexts[str(o["next"])] = nexts.get(str(o["next"]), 0) + 1
        rows.append({"seed": b["seed"], "wrestlers": label(b), "updates": [len(b["rows"]), len(run["rows"])],
                     "b_presses_at_lying_focus": run["presses"], "would_start_today": len(gseen[k]["triggers"]),
                     "started": len(run["triggers"]), "started_by": sorted({t["control"] for t in run["triggers"]}),
                     "states": sorted({t["state"] for t in run["triggers"]}), "connected": sum(o["hit"] for o in run["outcomes"]),
                     "first_started_update": run["triggers"][0]["tick"] if run["triggers"] else None,
                     "first_different_update": first_diff, "replay_identical": run["rows"] == again["rows"],
                     "result": [b["result"], run["result"]]})
    data["ground_script"] = {
        "matchups": len(rows), "b_presses_at_lying_focus": sum(r["b_presses_at_lying_focus"] for r in rows),
        "strikes_started": sum(r["started"] for r in rows), "strikes_connected": sum(r["connected"] for r in rows),
        "matchups_with_a_strike": sum(r["started"] > 0 for r in rows),
        "started_by": sorted({c for r in rows for c in r["started_by"]}), "states": sorted({s for r in rows for s in r["states"]}),
        "reaction_files": dict(sorted(files.items())), "attacker_next_states": dict(sorted(nexts.items())),
        "matchups_identical_to_today": sum(r["first_different_update"] is None for r in rows),
        "replays_identical": sum(r["replay_identical"] for r in rows), "rows": rows}
    names = {46: "face up", 47: "face down", 44: "sitting, face up", 45: "sitting, face down"}
    data["directed_cases"] = []
    for today, proto in zip(loaded["ground_baseline"]["directed"], loaded["ground_human"]["directed"]):
        assert (today["label"], today["code"]) == (proto["label"], proto["code"])
        data["directed_cases"].append({
            "case": today["label"], "target": names[today["code"]],
            "today": {"attacker_states": today["states"][0], "target_states": today["states"][1],
                      "would_start": [f"{t['control']} {t['state']} slot {t['slot']} record {t['record']}" for t in today["triggers"]],
                      "target_health_change": today["target_health_change"], "replay_identical": today["replay_identical"]},
            "proposal": {"attacker_states": proto["states"][0], "target_states": proto["states"][1],
                         "started": [f"{t['control']} {t['state']} slot {t['slot']} record {t['record']}" for t in proto["triggers"]],
                         "outcomes": [{"hit": o["hit"], "reaction": o["file"], "next": o["next"]} for o in proto["outcomes"]],
                         "target_health_change": proto["target_health_change"], "replay_identical": proto["replay_identical"]}})
    data["baseline_visits_97_98_99"] = {s: sum(s in m for r in base.values() for m in r["states"]) for s in ("97", "98", "99")}
    (work / "replays.json").write_text(json.dumps(data, indent=1) + "\n")
    g = {k: v for k, v in data["ground_script"].items() if k != "rows"}
    print("replays:", json.dumps(data["modes"]), "\nground script:", json.dumps(g))
    for c in data["directed_cases"]:
        print("directed:", json.dumps(c))


if __name__ == "__main__":
    main()
