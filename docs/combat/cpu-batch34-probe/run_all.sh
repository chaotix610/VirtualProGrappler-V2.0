#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$DIR/../../.." && pwd)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/vpg-cpu-b34-probe.XXXXXX")"
trap 'rm -rf -- "$WORK"' EXIT

cd "$REPO"

run_mode() {
  local mode="$1"
  local out="$WORK/$mode.json"
  local cache="$WORK/cache-$mode"
  mkdir -p "$cache"
  echo "[cpu-batch34-probe] running mode=$mode ..."
  CPU_B34_MODE="$mode" CPU_B34_OUT="$out" CPU_B34_CACHE="$cache" TMPDIR="$cache" \
    npx vitest run --maxWorkers=1 --config "$DIR/vitest.probe.config.mts"
}

run_mode baseline
run_mode optin
run_mode optin-matroll

node -e '
const fs = require("node:fs");
const path = require("node:path");
const work = process.argv[1];
const out = process.argv[2];
const baseline = JSON.parse(fs.readFileSync(path.join(work, "baseline.json"), "utf8"));
const optin = JSON.parse(fs.readFileSync(path.join(work, "optin.json"), "utf8"));
const optinMatRoll = JSON.parse(fs.readFileSync(path.join(work, "optin-matroll.json"), "utf8"));

const analysis = {
  probeVersion: "cpu-batch34-optin-v1",
  baseCommit: "fcf8703a",
  preload: optin.preload,
  baseline: {
    certificates529: baseline.certificates529,
    m10_08: baseline.m10_08,
  },
  optin: {
    certificates529: optin.certificates529,
    m10_08: optin.m10_08,
    directedCases: optin.directedCases,
  },
  optinWithMatRoll153: {
    certificates529: optinMatRoll.certificates529,
    m10_08: optinMatRoll.m10_08,
    directedCases: optinMatRoll.directedCases,
  },
  comparison: {
    finishRatePct: {
      baseline: baseline.m10_08.finishRatePct,
      optin: optin.m10_08.finishRatePct,
      optinWithMatRoll153: optinMatRoll.m10_08.finishRatePct,
    },
    avgDurationUpdates: {
      baseline: baseline.m10_08.avgDurationUpdates,
      optin: optin.m10_08.avgDurationUpdates,
      optinWithMatRoll153: optinMatRoll.m10_08.avgDurationUpdates,
    },
    avgFinalHealthPerWrestler: {
      baseline: baseline.m10_08.avgFinalHealthPerWrestler,
      optin: optin.m10_08.avgFinalHealthPerWrestler,
      optinWithMatRoll153: optinMatRoll.m10_08.avgFinalHealthPerWrestler,
    },
    totalStrikeEffects: {
      baseline: baseline.m10_08.totalStrikeEffects,
      optin: optin.m10_08.totalStrikeEffects,
      optinWithMatRoll153: optinMatRoll.m10_08.totalStrikeEffects,
    },
    totalPairedEffects: {
      baseline: baseline.m10_08.totalPairedEffects,
      optin: optin.m10_08.totalPairedEffects,
      optinWithMatRoll153: optinMatRoll.m10_08.totalPairedEffects,
    },
    totalWrenchEffects: {
      baseline: baseline.m10_08.totalWrenchEffects,
      optin: optin.m10_08.totalWrenchEffects,
      optinWithMatRoll153: optinMatRoll.m10_08.totalWrenchEffects,
    },
    pinEntries: {
      baseline: baseline.m10_08.totals.pinEntries,
      optin: optin.m10_08.totals.pinEntries,
      optinWithMatRoll153: optinMatRoll.m10_08.totals.pinEntries,
    },
    submissionEntries: {
      baseline: baseline.m10_08.totals.submissionEntries,
      optin: optin.m10_08.totals.submissionEntries,
      optinWithMatRoll153: optinMatRoll.m10_08.totals.submissionEntries,
    },
    voluntaryRunsStoppedAtLying: {
      baseline: baseline.m10_08.totals.voluntaryRunsStoppedAtLying,
      optin: optin.m10_08.totals.voluntaryRunsStoppedAtLying,
      optinWithMatRoll153: optinMatRoll.m10_08.totals.voluntaryRunsStoppedAtLying,
    },
    groundOpenersMeanPerPair: {
      baseline: baseline.certificates529.groundOpenersMean,
      optin: optin.certificates529.groundOpenersMean,
    },
  },
};

fs.writeFileSync(out, JSON.stringify(analysis, null, 2) + "\n", "utf8");
console.log("[cpu-batch34-probe] wrote", out);
' "$WORK" "$DIR/analysis.json"
