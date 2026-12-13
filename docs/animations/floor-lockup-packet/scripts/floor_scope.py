"""Scoping evidence for floor (ringside) lock-ups.

    python3 -I docs/animations/floor-lockup-packet/scripts/floor_scope.py <out_dir>

Pure Python + numpy over the reference tables and every animation GLB (joints-only decoder from the back-hold
packet's scan.py). Writes floor_scope.json with:
* apron_grapple_kinds: every 134/135 "Grappling / Grappled from the apron" clip, its start pose against the stance and
  the weak grab attempt, its end pose against the front lock-up halves, and its pelvis height change;
* lockup_location_codes: the move-timing location code of every front/back lock-up table record (slots 1-60, 73-81)
  across all 256 reference movesets;
* outside_substitute: slot 287 coverage and the lock-up records carrying the 0x1800 ropes/corner flag;
* reach: for every placed lock-up record, the largest horizontal distance of any joint of either body from the pair's
  frame-0 pelvis midpoint over the whole move (actor at the clip origin, receiver at its catalog placement).
"""
from __future__ import annotations

import collections
import csv
import json
import math
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "docs" / "animations" / "back-hold-run-option-packet" / "scripts"))
import scan  # noqa: E402

REF = REPO / "data" / "reference" / "no-mercy"
LOCK_SLOTS = set(range(1, 61)) | set(range(73, 82))


def rel(P):
    return P - P[..., :1, :]


def dist(a, b):
    return float(np.linalg.norm(rel(a) - rel(b), axis=-1).mean() * 100)


def rot_y(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def main():
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    J, PATH, NAME = {}, {}, {}
    for p in sorted(scan.ANIM.rglob("*.glb")):
        c = scan.joints_only(p)
        if c["file"] is not None and c["file"] not in J:
            J[c["file"]], PATH[c["file"]], NAME[c["file"]] = c["P"], str(p.relative_to(scan.ANIM)), c["name"]
    catalog = {x["path"]: x for x in json.loads((REPO / "data/animations/animations.json").read_text())["animations"]}

    lock_a, lock_r, stance, attempt = J[11905], J[11906], J[11737][0], J[11892][0]
    kinds = []
    for f in sorted(J):
        if re.search(r"grappl(ing|ed) from the apron", NAME[f] or "", re.I):
            P = J[f]
            kinds.append({"file": f, "name": NAME[f], "path": PATH[f], "samples": int(len(P)),
                          "start_vs_stance_cm": round(dist(P[0], stance), 1),
                          "start_vs_weak_attempt_cm": round(dist(P[0], attempt), 1),
                          "end_vs_lockup_actor_cm": round(min(dist(P[-1], x) for x in lock_a), 1),
                          "end_vs_lockup_receiver_cm": round(min(dist(P[-1], x) for x in lock_r), 1),
                          "pelvis_y_cm": [round(float(P[0, 0, 1] * 100)), round(float(P[-1, 0, 1] * 100))]})

    timing = collections.defaultdict(list)
    for r in csv.DictReader(open(REF / "nm-move-timing.csv")):
        timing[r["record_index"]].append(r)
    data = {r["record_index"]: r for r in csv.DictReader(open(REF / "nm-move-data.csv"))}
    sets = list(csv.DictReader(open(REF / "nm-resolved-movesets.csv")))
    codes, carry, carry_names = collections.Counter(), collections.Counter(), collections.Counter()
    lock_records, assignments = {}, 0
    by_wrestler = collections.defaultdict(dict)
    for r in sets:
        slot = int(r["slot"])
        by_wrestler[r["wrestler_id"]][slot] = r
        if slot not in LOCK_SLOTS:
            continue
        assignments += 1
        for row in timing.get(r["damage_record"], []):
            codes[row["location_after_t0_low"]] += 1
        rec = data.get(r["damage_record"])
        if rec:
            lock_records[r["damage_record"]] = rec
            flags = int(rec["flags_hex"], 16) if rec["flags_hex"] else 0
            if flags & 0x1800:
                carry[slot] += 1
                carry_names[rec["name"]] += 1
    sub = collections.Counter(timing.get(w[287]["damage_record"], [{"name": "?"}])[0]["name"]
                              for w in by_wrestler.values() if 287 in w)

    reach, skipped = [], collections.Counter()
    for key, rec in lock_records.items():
        try:
            a, r = int(rec["attacker_anim_file"]), int(rec["receiver_anim_file"])
        except ValueError:
            skipped["no file"] += 1
            continue
        if a not in J or r not in J:
            skipped["no file"] += 1
            continue
        placement = catalog.get(PATH[r], {}).get("placement")
        if not placement:
            skipped["no placement"] += 1
            continue
        A = J[a]
        B = rot_y(J[r], placement["yaw_degrees"]) + np.asarray(placement["translation_m"])
        mid = (A[0, 0] + B[0, 0]) / 2
        pts = np.concatenate([A.reshape(-1, 3), B.reshape(-1, 3)])
        reach.append({"record": int(key), "name": rec["name"],
                      "reach_m": round(float(np.linalg.norm((pts - mid)[:, [0, 2]], axis=1).max()), 3)})
    rs = np.array([x["reach_m"] for x in reach])
    result = {
        "apron_grapple_kinds": kinds,
        "lockup_location_codes": {"assignments": assignments, "timing_rows_by_code": dict(codes)},
        "outside_substitute": {"wrestlers": len(by_wrestler), "with_slot_287": sum(287 in w for w in by_wrestler.values()),
                               "slot_287_moves": dict(sub), "carry_flag_assignments": sum(carry.values()),
                               "carry_flag_by_slot": dict(carry), "carry_flag_moves": dict(carry_names)},
        "reach": {"measured": len(reach), "skipped": dict(skipped),
                  "fraction_within_m": {str(x): round(float((rs <= x).mean()), 3) for x in (1.0, 1.25, 1.5, 2.0, 2.5)},
                  "median_m": round(float(np.median(rs)), 3), "p90_m": round(float(np.percentile(rs, 90)), 3),
                  "max": max(reach, key=lambda x: x["reach_m"]), "records": sorted(reach, key=lambda x: x["reach_m"])},
    }
    (out_dir / "floor_scope.json").write_text(json.dumps(result, indent=1))
    print(json.dumps({k: v for k, v in result.items() if k != "reach"} | {"reach": {k: v for k, v in result["reach"].items() if k != "records"}}, indent=1)[:3000])


if __name__ == "__main__":
    main()
