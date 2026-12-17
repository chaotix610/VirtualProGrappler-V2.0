"""Assemble analysis.json (with proposed_data) from the stage outputs.

    python3 -I -B build_outputs.py <work_dir> <packet_dir>

Inputs: enum.json (enumerate.py), measure.json (measure.py final + finish), engine_probe.json (engine_probe.test.ts),
scan.json (Blender version), the screenshots written by build_sheet.py. Output: <packet_dir>/analysis.json.

proposed_data rules (docs/combat/GROUND-GRAPPLES-SPEC.md GG-D1, GG-D3, GG-D4):
* opener / reversal receiver: the measured placement (class yaw, on-axis distance), status from measure.py.
* continuation receiver: the opener placement when re-using it keeps the receiver within 3 cm (mean) of the opener's
  last drawn pose under the GG-D2 re-base, otherwise the closed-form derived placement (2 dp / 0.1 deg).
* yaw is normalised to (-180, 180]; rotation_xyzw = [0, sin(yaw/2), 0, cos(yaw/2)] rounded to 6 dp; no raw block.
"""
from __future__ import annotations

import hashlib
import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import enumerate as E  # noqa: E402
import gg_common as g  # noqa: E402

REUSE_CM = 3.0


def clean(x, nd=4):
    if isinstance(x, float):
        v = round(x, nd)
        return 0.0 if v == 0 else v
    if isinstance(x, dict):
        return {k: clean(v, nd) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [clean(v, nd) for v in x]
    return x


def norm_yaw(y: float) -> float:
    y = round(float(y), 1)
    y = ((y + 180.0) % 360.0) - 180.0
    y = 180.0 if abs(y + 180.0) < 1e-9 else y
    return 0.0 if y == 0 else y


def placement(t, yaw, status) -> dict:
    y = norm_yaw(yaw)
    h = math.radians(y) / 2
    q = [0.0, round(math.sin(h), 6), 0.0, round(math.cos(h), 6)]
    q = [0.0 if v == 0 else v for v in q]
    tx, tz = round(float(t[0]), 2), round(float(t[2]), 2)
    return {"translation_m": [0.0 if tx == 0 else tx, 0.0, 0.0 if tz == 0 else tz], "yaw_degrees": y,
            "rotation_xyzw": q, "status": status}


def current(fid: int) -> dict:
    e = g.catalog_entry(fid) or {}
    p = e.get("placement")
    if not p:
        return {"status": "missing"}
    st = p["status"].split(":")[0]
    return {"status": st, "translation_m": p["translation_m"], "yaw_degrees": p["yaw_degrees"]}


def same_place(a: dict, cur: dict) -> bool:
    if "translation_m" not in cur:
        return False
    return (all(abs(float(x) - float(y)) < 0.005 for x, y in zip(a["translation_m"], cur["translation_m"]))
            and abs(g.wrap(a["yaw_degrees"] - float(cur["yaw_degrees"]))) < 0.05)


def proposals(meas: dict) -> list[dict]:
    out = []
    for m in meas["moves"]:
        role = "reversal" if m["family"] == "reversal" else "opener"
        e = g.catalog_entry(m["receiver"])
        p = placement(m["placement"]["translation_m"], m["placement"]["yaw_degrees"], m["status"])
        cur = current(m["receiver"])
        gated = ["GG-D1"] + (["GG-D7"] if role == "reversal" else [])
        out.append({"catalog_id": e["id"], "file": m["receiver"], "path": e["path"], "role": role,
                    "master": m["master"], "name": m["name"], "slots": m["slots"], "actor_file": m["actor"],
                    "placement": p, "current": cur,
                    "change": "unchanged" if (cur["status"] == "likely" and same_place(p, cur)) else
                    ("changed" if cur["status"] == "likely" else "new"),
                    "flags": m["flags"], "decisions": gated})
        c = m["continuation"]
        if not c:
            continue
        e = g.catalog_entry(c["receiver"])
        reuse = c["model"]["rebased"]["receiver_mean_cm_if_opener_placement_reused"] <= REUSE_CM
        src = m["placement"] if reuse else c["placement"]
        p = placement(src["translation_m"], src["yaw_degrees"], c["status"])
        cur = current(c["receiver"])
        dec = ["GG-D2", "GG-D3"] + (["GG-D4"] if c["receiver"] == 16136 else [])
        out.append({"catalog_id": e["id"], "file": c["receiver"], "path": e["path"], "role": "continuation",
                    "master": c["master"], "name": f"{m['name']} (continuation)", "slots": [c["slot"]],
                    "parent_master": m["master"], "actor_file": c["actor"], "placement": p, "current": cur,
                    "placement_source": "opener placement re-used (<= 3 cm under the GG-D2 re-base)" if reuse
                    else "closed-form derived placement (GG-D2 re-base)",
                    "change": "unchanged" if (cur["status"] == "likely" and same_place(p, cur)) else
                    ("changed" if cur["status"] == "likely" else "new"),
                    "flags": c.get("flags", []), "decisions": dec})
    return out


def certificates(enum: dict, props: list[dict]) -> dict:
    likely = {p["file"]: p["actor_file"] for p in props if p["placement"]["status"] == "likely"}
    rule = lambda a, r: likely.get(r) == a and not g.clip_gap(a) and not g.clip_gap(r)  # noqa: E731
    W = {w["id"]: w for w in g.wrestlers()}
    after, human_after = {}, {}
    for p in g.playable():
        slots = g.resolve_moveset(p["moveset_from"], W[p["moveset_from"]]["moveset"]["slots"])
        cert = E.certificate(slots, rule)
        after[p["id"]] = sorted(int(s) for s, v in cert.items() if v["certified"])
        hum = []
        for s in g.ALL_SLOTS:
            atk = g.attack(slots, s)
            if atk and s not in g.REVERSAL_SLOTS:
                ok, _ = E.certify(slots, atk, rule)
                if ok:
                    hum.append(s)
        human_after[p["id"]] = hum
    now = {wid: sorted(int(s) for s, v in c.items() if v["certified"]) for wid, c in enum["cpu_certificate_now"].items()}
    return {"now_replica": now, "after_proposed_likely": after, "human_selectable_after_proposed_likely": human_after}


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main(work: Path, pkt: Path) -> None:
    enum = g.read_json(work / "enum.json")
    meas = g.read_json(work / "measure.json")
    probe = g.read_json(work / "engine_probe.json")
    blender = g.read_json(work / "scan.json")["blender"]
    props = proposals(meas)
    certs = certificates(enum, props)
    probe_match = {wid: probe["certificates"].get(wid) == certs["now_replica"].get(wid) for wid in certs["now_replica"]}

    moves = []
    for x in enum["moves"]:
        moves.append({k: x[k] for k in ("master", "record", "name", "flags_hex", "slots", "approach", "family",
                                         "special_only", "ending", "reviewed_opener")}
                     | {"actor": {k: x["actor"][k] for k in ("file", "catalog_id", "path", "identity_gap", "timing_gap")},
                        "receiver": {k: x["receiver"][k] for k in ("file", "catalog_id", "path", "identity_gap",
                                                                   "timing_gap", "placement_status")},
                        "continuation": None if not x["continuation"] else {
                            "master": x["continuation"]["master"], "slot": x["continuation"]["slot"],
                            "actor": x["continuation"]["actor"]["file"], "receiver": x["continuation"]["receiver"]["file"],
                            "receiver_catalog_id": x["continuation"]["receiver"]["catalog_id"],
                            "receiver_placement_status": x["continuation"]["receiver"]["placement_status"],
                            "reviewed": x["continuation"]["reviewed"]},
                        "playable_wrestlers": x["playable_wrestlers"], "reference_wrestler_count": len(x["reference_wrestlers"])})

    shots = sorted((pkt / "screenshots").glob("*.jpg"))
    flagged = [{"name": m["name"], "master": m["master"], "file": m["receiver"], "role": "opener", "flags": m["flags"]}
               for m in meas["moves"] if m["flags"]]
    flagged += [{"name": m["name"] + " (continuation)", "master": m["continuation"]["master"],
                 "file": m["continuation"]["receiver"], "role": "continuation", "flags": m["continuation"]["flags"]}
                for m in meas["moves"] if m["continuation"] and m["continuation"]["flags"]]
    n = lambda role, st: sum(1 for p in props if p["role"] == role and p["placement"]["status"] == st)  # noqa: E731
    summary = {
        "masters_reference": enum["counts"]["reference_masters"], "masters_playable": enum["counts"]["playable_masters"],
        "playable_openers": sum(1 for p in props if p["role"] == "opener"),
        "playable_reversals": sum(1 for p in props if p["role"] == "reversal"),
        "playable_continuations": sum(1 for p in props if p["role"] == "continuation"),
        "identity_gaps": len(enum["gaps"]["playable_identity_gaps"]) + len(enum["gaps"]["reference_identity_gaps"]),
        "timing_gaps": len(enum["gaps"]["playable_timing_gaps"]) + len(enum["gaps"]["reference_timing_gaps"]),
        "handoff_identity_gaps_in_ground_set": len(enum["gaps"]["in_reference_ground_set"]),
        "receivers_unreviewed_now": sum(1 for p in props if p["current"]["status"] != "likely"),
        "proposed": {r: {"likely": n(r, "likely"), "hypothesis": n(r, "hypothesis")}
                     for r in ("opener", "reversal", "continuation")},
        "proposed_changes_to_reviewed": [p["catalog_id"] for p in props if p["change"] == "changed"],
        "flagged_entries": len(flagged),
        "calibration_in_window": sum(1 for c in meas["calibration"] if c["verified_in_window"]),
        "calibration_total": len(meas["calibration"]),
        "cpu_certificate_replica_matches_engine": all(probe_match.values()),
    }
    analysis = {
        "packet": "ground-grapples-packet",
        "generator": "docs/animations/ground-grapples-packet/scripts/run_all.sh",
        "blender": blender,
        "summary": summary,
        "proposed_data": props,
        "enumeration": {
            "slots": enum["slots"], "counts": enum["counts"],
            "playable_slot_table": {p["id"]: {"moveset_from": p["moveset_from"], "slots": p["slots"]} for p in enum["playable"]},
            "moves": moves, "reference_only_masters": enum["reference_only"],
            "reference_wrestlers_fully_covered": enum["reference_wrestlers_fully_covered"],
            "unused_ground_actor_clips": [u["id"] for u in enum["unused_ground_actor_clips"]],
            "moveset_replica_mismatches_vs_resolved_csv": enum["moveset_replica_mismatches_vs_resolved_csv"],
        },
        "audit": {"gaps": enum["gaps"], "placement_census_playable": enum["placement_census_playable"]},
        "geometry": {"rule": meas["rule"], "classes": meas["classes"], "calibration": meas["calibration"],
                     "moves": meas["moves"], "flagged": flagged},
        "engine_probe": {"cases": meas["probe"], "certificate_replica_matches_engine": probe_match},
        "cpu_certificate": certs,
        "screenshots": [{"file": f"screenshots/{p.name}", "sha256": sha(p)} for p in shots],
    }
    analysis = clean(analysis)
    analysis["proposed_data"] = clean(props, 6)  # rotation_xyzw keeps 6 dp
    (pkt / "analysis.json").write_text(json.dumps(analysis, indent=1, sort_keys=False) + "\n")
    print(f"analysis.json: {len(props)} proposed placements ({summary['proposed']}), {len(flagged)} flagged, "
          f"certificate replica matches engine: {summary['cpu_certificate_replica_matches_engine']}")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
