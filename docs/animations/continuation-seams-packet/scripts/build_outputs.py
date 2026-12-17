"""Writes analysis.json for the continuation-seam / ground-reversal packet (pure Python).

    python3 -I -B build_outputs.py <work_dir> <analysis.json>

Collects the two engine probes (today.json: the engine at 8776e8ae; proposed_probe.json: the same engine with the
spec's contract applied in memory), measure.json (seams and continuity fits), sweeps.json (Blender BVH contact) and
proposed.json into one deterministic file. `proposed_data` holds the catalog rows keyed by catalog `id` and `file`
(0.01 m / 0.5 deg, rotation_xyzw, status, never `raw`), the CS-D1/CS-D2 map for pairedHandoffs.ts, the CS-D7 class
distances and the exact source edits of contract.mts. Every row's `current` value is checked against the catalog the
probe ran on, and every row that replaces another packet's proposal names it under `supersedes`.
"""
from __future__ import annotations

import hashlib
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import decisions as D  # noqa: E402
from cs_common import *  # noqa: E402,F403

BASE_COMMIT = "8776e8ae2a2f2051e291fb07d3e58eab4fec00c2"
SOURCES = ("data/animations/animations.json", "src/data/combat/pairedHandoffs.ts", "src/data/combat/groundGrappleClips.ts",
           "src/game/combat/mat.ts", "src/game/combat/matRules.ts", "src/game/combat/locomotion.ts",
           "src/game/combat/strikeCombat.ts", "src/ui/combat/strikePreview.ts", "src/ui/combat/matchBootstrap.ts",
           "src/data/combat/strikeClips.ts", "src/data/combat/movement.ts", "src/game/combat/collision.ts")


def sha(path: str) -> str:
    return hashlib.sha256((REPO / path).read_bytes()).hexdigest()


def r1(x):
    return c.r(x, 2)


# ----------------------------------------------------------------------------- engine probes

def last_change(log: list[dict], states=None) -> dict | None:
    rows = [l for l in log if l["event"] == "change" and (states is None or l["to"][0][0] in states)]
    return rows[-1] if rows else None


def step(l: dict | None, names=("actor", "receiver")) -> dict | None:
    """One engine update's change: states and files after it, and how far each wrestler's drawn joints moved (cm)."""
    if l is None:
        return None
    a, b = l["step"]
    return {"update": l["u"], "to_states": l["to"][0], "to_files": l["to"][1],
            f"{names[0]}_cm": {"mean": a["mean"], "max": a["max"], "pelvis": a["pelvis"]},
            f"{names[1]}_cm": {"mean": b["mean"], "max": b["max"], "pelvis": b["pelvis"]}, "turn_deg": l["turn"]}


def engine_edge(e: dict) -> dict:
    entry = next((l for l in e["log"] if l["event"] == "change" and l["to"][0][0] in (68, 72, 74)), None)
    return {"entry": step(entry), "wrap_turns_deg": [l["turn"] for l in e["log"] if l["event"] == "wrap"],
            "release": step(last_change(e["log"], (48, 49))), "stopped": e["reason"]}


AD = ("attacker", "defender")


def reversal_frames(frames: list[dict], start: int, end: int) -> dict:
    """Retain the updates around the seams and clearance extrema over the paired move."""
    paired = [f for f in frames if start <= f["update"] < end]
    members = list(zip(*(f["members"] for f in paired)))
    return {
        "start_updates": [f for f in frames if start - 4 <= f["update"] <= start + 4],
        "exit_updates": [f for f in frames if end - 4 <= f["update"] <= end],
        "paired_clearance": {
            name: {"min_joint_clearance_cm": min(m["joint_clearance_cm"] for m in samples),
                   "max_sphere_push_cm": max(m["sphere_push_cm"] for m in samples)}
            for name, samples in zip(AD, members)
        },
    }


def engine(today: dict, prop: dict) -> dict:
    key = lambda e: f"{e['parent'][0]}->{e['files'][0]}"  # noqa: E731
    tp = {key(e): e for e in prop["edges"]}
    edges = [{"edge": key(e), "parent_files": e["parent"], "files": e["files"], "kind": e["kind"], "name": e["name"],
              "owners": e["owners"], "slots": e["slots"], "today": engine_edge(e), "proposed": engine_edge(tp[key(e)])}
             for e in today["edges"]]
    rk = lambda e: (e["slot"], e["yaw"], tuple(e["at"]))  # noqa: E731
    rp = {rk(e): e for e in prop["reversals"]}
    reversals = []
    for e in today["reversals"]:
        p = rp[rk(e)]
        start, rise = step(p["log"][0], AD), step(last_change(p["log"], (48, 49)), AD)
        reversals.append({"slot": e["slot"], "anchor": {"yaw_deg": e["yaw"], "at_cm": e["at"]},
                          "today": {"stopped": e["reason"], "end_states": e["end"], "fetched": e["fetched"],
                                    "last_updates": e["frames"][-5:]},
                          "proposed": {"stopped": p["reason"], "end_states": p["end"], "fetched": p["fetched"],
                                       "players": "attacker (kneels, ends lying) then defender (reverses, rises)",
                                       "start": start, "rise": rise,
                                       "updates": reversal_frames(p["frames"], start["update"], rise["update"]),
                                       "travel_cm": p["travel"], "farthest_joint_cm": p["far"]}})
    op = {e["files"][0]: e for e in prop["openers"]}
    openers = []
    for e in today["openers"]:
        p = op[e["files"][0]]
        openers.append({"files": e["files"], "name": e["name"], "slot": e["slot"], "owners": e["owners"],
                        "today": {"stopped": e.get("reason"), "states": [l["to"][0] for l in e["log"] if l["event"] == "change"]},
                        "proposed": {"stopped": p.get("reason"), "states": [l["to"][0] for l in p["log"] if l["event"] == "change"],
                                     "worst_step_cm": max([max(l["step"][0]["mean"], l["step"][1]["mean"]) for l in p["log"]
                                                           if l["event"] == "change"] or [0.0])}})
    certs = {"today": today["certificates"], "proposed": prop["certificates"],
             "identical": today["certificates"] == prop["certificates"]}
    return {"edges": edges, "reversals": reversals, "openers": openers, "cpu_certificates": certs}


# ----------------------------------------------------------------------------- proposed data

def supersedes() -> dict[int, str]:
    out = {}
    for name in ("ground-grapples-packet", "giant159-kc-followup-packet"):
        data = c.read_json(REPO / "docs" / "animations" / name / "analysis.json")["proposed_data"]
        rows = data if isinstance(data, list) else data.get("catalog_placements", [])
        for row in rows:
            fid = row.get("file", row.get("receiver_file"))
            out[fid] = f"{name} {row.get('decision', 'proposal')}"
    return out


def proposed_data(prop: dict, contract: dict) -> dict:
    sup = supersedes()
    rows = []
    for row in sorted(prop["rows"], key=lambda r: (r["decision"], r["file"])):
        e = c.entry(row["file"])
        cur = e.get("placement")
        assert row["id"] == e["id"] and row["path"] == e["path"], row["file"]
        assert row["current"] == cur, (row["file"], "current placement differs from the catalog")
        assert "raw" not in row["placement"]
        rows.append({"id": row["id"], "file": row["file"], "path": row["path"], "decision": row["decision"],
                     "current": None if cur is None else {k: v for k, v in cur.items() if k != "raw"} | {"has_raw": "raw" in cur},
                     "placement": row["placement"], "evidence": row["why"],
                     **({"supersedes": sup[row["file"]]} if row["file"] in sup else {})})
    assert len({r["id"] for r in rows}) == len(rows), "one row per catalog id"
    fitted = [{"continuation_actor_file": f["continuation"], "parent_actor_file": f["parent"],
               "receiver_placement_cm_deg": None if f["placement"] is None else
               {"translation": {"x": f["placement"][0], "y": 0, "z": f["placement"][1]}, "yaw": f["placement"][2]}}
              for f in prop["fitted"]]
    classes = [{"end": end, "posture": posture, "today_cm": round(CLASS_NOW[(end, posture)][0] * 100),
                "proposed_cm": round(D.CLASS.get((end, posture), CLASS_NOW[(end, posture)][0]) * 100),
                "yaw_deg": CLASS_NOW[(end, posture)][1]} for end, posture in CLASS_NOW]
    return {"base_commit": BASE_COMMIT, "catalog_placements": rows, "fitted_continuation_parents": fitted,
            "ground_class_distances": classes, "source_edits": contract["edits"], "test_edits": contract["testEdits"]}


HELD_BACK = {15737: "Missing hold continuation", 15899: "Missing hold continuation", 16500: "Missing ground move"}


def check(eng: dict) -> None:
    """What the spec claims about the proposed engine (contract applied)."""
    for e in eng["edges"]:
        p = e["proposed"]
        assert p["stopped"] is None and not any(abs(t) > 1e-6 for w in p["wrap_turns_deg"] for t in w), e["edge"]
        assert max(p["entry"]["actor_cm"]["mean"], p["entry"]["receiver_cm"]["mean"]) <= 10.0, e["edge"]
        assert max(p["release"]["actor_cm"]["max"], p["release"]["receiver_cm"]["max"]) <= 20.01, e["edge"]  # CS-D4 easing
    for v in eng["reversals"]:
        p = v["proposed"]
        assert v["today"]["stopped"] == "Missing ground reversal", v
        assert p["stopped"] is None and p["end_states"] == [49, 48] and p["rise"]["to_files"][1] == 12157, v
        assert sorted(p["fetched"]) == sorted(p["start"]["to_files"]), v
        assert p["rise"]["defender_cm"]["mean"] <= 8.0 and p["rise"]["attacker_cm"]["mean"] <= 8.0, v
    for o in eng["openers"]:
        assert o["proposed"]["stopped"] == HELD_BACK.get(o["files"][0]), o
    assert eng["cpu_certificates"]["identical"] and not eng["cpu_certificates"]["proposed"]["reversal_files_at_startup"]


def main() -> None:
    w, dest = Path(sys.argv[1]), Path(sys.argv[2])
    m, s = c.read_json(w / "measure.json"), c.read_json(w / "sweeps.json")
    today, prop_probe, prop = c.read_json(w / "today.json"), c.read_json(w / "proposed_probe.json"), c.read_json(w / "proposed.json")
    ground_path = {f"{e['parent_files'][0]}->{e['files'][0]}" for e in m["edges"] if e["ground_path"]}
    out = {
        "packet": "docs/animations/continuation-seams-packet.md",
        "spec": "docs/combat/CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC.md",
        "base_commit": BASE_COMMIT,
        "tools": {"blender": s["blender"], "engine_probe": "vitest (scripts/probe.test.ts), seed 42n",
                  "conventions": "metres and degrees unless a key says cm; +Y up; clips face +Z; a placement puts the "
                                 "receiver's clip frame in the actor's frame; seams are mean joint distances"},
        "inputs_sha256": {p: sha(p) for p in SOURCES},
        "decisions": {"CS-D1 rebase": {str(k): v for k, v in D.REBASE.items()},
                      "CS-D2 overrides": [{"continuation": k[0], "parent": k[1], "t": v[0], "yaw": v[1]}
                                          for k, v in sorted(D.OVERRIDE.items())],
                      "kept": [{"edge": f"{k[0]}->{k[1]}", "why": v} for k, v in sorted(D.KEEP.items(), key=lambda kv: kv[0][::-1])],
                      "CS-D7 classes": [{"class": list(k), "z": v} for k, v in D.CLASS.items()],
                      "head_face_up_review_z": D.HEAD_FACE_UP_REVIEW},
        "part_a": {"edges": [e | {"ground_path_link": f"{e['parent_files'][0]}->{e['files'][0]}" in ground_path}
                             for e in m["edges"]],
                   "end_turns": m["end_turns"], "reversal_13295_swaps": m["reversal_13295_swaps"],
                   "continuation_loops_bvh": s["continuation_loops"]},
        "part_b": {"kneel_clearance": s["kneel"], "class_contact_curves": s["classes"], "openers": m["openers"],
                   "continuations": m["part2"], "held_back_continuations": m["held_back_part2"],
                   "continuations_bvh": s["part2_proposed"], "reversals": m["reversals"],
                   "cocky_pin_receiver_loop_end_turn_deg": m["cocky_pin_receiver_loop_end_turn_deg"],
                   "ground_receiver_contact_by_z": s["ground"]},
        "engine": (eng := engine(today, prop_probe)),
        "proposed_data": proposed_data(prop, prop_probe["contract"]),
    }
    check(eng)
    data = out.pop("proposed_data")  # already catalog-rounded (rotation_xyzw keeps 6 dp)
    out = r1(out) | {"proposed_data": data}
    text = json.dumps(out, indent=1, sort_keys=False, ensure_ascii=True) + "\n"
    assert '"raw":' not in json.dumps(out["proposed_data"]), "proposed_data must not carry raw"
    dest.write_text(text)
    print(f"wrote {dest} ({len(text) // 1024} KiB), {len(out['proposed_data']['catalog_placements'])} catalog rows, "
          f"{len(out['proposed_data']['source_edits'])} source edits")


if __name__ == "__main__":
    main()
