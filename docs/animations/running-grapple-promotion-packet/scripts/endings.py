"""Ending seams on the skinned meshes: the five lying -1A actors and the Two-Handed Facebuster's end code 13.

    python3 -I -B endings.py <work_dir>        (-> endings.json)

* Lying actors: last sample against the state-49 pose of the end code (rg_common.lying_pose_file: 20 -> 12877,
  38 -> 12895) at the engine end turn, pelvises aligned (what moveEndings.ts does when the file is in
  ACTOR_LYING_FILES). Joint mean (clip skeleton) and per-model vertex mean / max.
* Two-Handed Facebuster 16770 (code 13): against stance 12519 (what endState(13) = 48 plays) and the kneel rise 12157
  (what code 2 plays), at the engine turn and at the best yaw.
* Every NM timing row with end code 13: the same stance seam, so 16770's seam can be ranked against the code-13 clips
  VPG already plays as "back to stance".
* DEV-06 render blend: 3 ticks (CombatCharacterRig.ts DEFAULT_BLEND_TICKS) = 6 half-frame samples at 30 updates/s;
  the per-sample displacement a seam spreads over is seam / 6.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rgp_common as g  # noqa: E402
import contact as K  # noqa: E402
import numpy as np  # noqa: E402

c = g.c
BLEND_SAMPLES = 6


def code13_survey() -> dict:
    rows = []
    for rec, roles in c.timing_rows_by_record().items():
        for role, row in roles.items():
            if int(row["end_code"] or -1) != 13:
                continue
            fid = int(row["anim_file"])
            try:
                E = c.P(fid, -1)
            except Exception:  # noqa: BLE001 - files missing from the census are listed, not measured
                rows.append({"record": rec, "role": role, "file": fid, "measured": False})
                continue
            turn = c.engine_turn(float(row["end_angle_deg"] or 0))
            T = c.P(c.STANCE, 0)
            seam = c.joint_dist(c.rot_y(c.rel(T), turn), c.rel(E))
            kneel = c.joint_dist(c.rot_y(c.rel(c.P(c.KNEEL_RISE, 0)), turn), c.rel(E))
            rows.append({"record": rec, "role": role, "file": fid, "measured": True, "engine_turn": turn,
                         "stance_cm": round(seam, 1), "kneel_rise_cm": round(kneel, 1),
                         "pelvis_height_cm": round(float(E[0, 1]) * 100, 1)})
    files = {}
    for r in rows:
        if r["measured"]:
            files.setdefault(r["file"], r)
    s = np.array([r["stance_cm"] for r in files.values()])
    return {"rows": len(rows), "files": len(files), "unmeasured_rows": sum(not r["measured"] for r in rows),
            "stance_cm_percentiles": {str(q): round(float(np.percentile(s, q)), 1) for q in (10, 25, 50, 75, 90)},
            "stance_cm_max": round(float(s.max()), 1),
            "share_at_or_above_16770": round(float((s >= files.get(16770, {"stance_cm": 99})["stance_cm"] - 1e-9).mean()), 3),
            "nearer_kneel_than_stance": sum(r["kneel_rise_cm"] < r["stance_cm"] for r in files.values()),
            "by_file": sorted(files.values(), key=lambda r: -r["stance_cm"])}


def main() -> None:
    work = Path(sys.argv[1])
    fams = g.family_rows()
    lying = []
    for mid, f in fams.items():
        if f["actor"] not in g.ACTOR_LYING:
            continue
        code = f["actor_timing"]["end_code"]
        seam = K.end_seam(f["actor"], code, f["actor_timing"]["end_turn"], c.lying_pose_file(code))
        seam |= {"master": mid, "name": f["name"], "blend_cm_per_sample": round(seam["joint_cm_engine_turn"] / BLEND_SAMPLES, 2)}
        lying.append(seam)
    thf = fams[3710]
    turn = thf["actor_timing"]["end_turn"]
    out = {"blend_samples": BLEND_SAMPLES, "lying_actors": sorted(lying, key=lambda r: r["file"]),
           "two_handed_facebuster": {"stance": K.end_seam(thf["actor"], 13, turn, c.STANCE),
                                     "kneel_rise": K.end_seam(thf["actor"], 13, turn, c.KNEEL_RISE)},
           "code13_survey": code13_survey()}
    g.write_json(work / "endings.json", out)
    for r in out["lying_actors"]:
        print(f"{r['file']} {r['name']}: code {r['end_code']} -> {r['next_file']} joint {r['joint_cm_engine_turn']} cm "
              f"(best {r['joint_cm_best_yaw']} @ {r['best_yaw']}), austin {r['steve_austin']}, aki {r['aki_man']}")
    for k, v in out["two_handed_facebuster"].items():
        print(f"THF {k}: joint {v['joint_cm_engine_turn']} (best {v['joint_cm_best_yaw']} @ {v['best_yaw']}) "
              f"austin {v['steve_austin']} aki {v['aki_man']} pelvis {v['pelvis_height_cm']}")
    s = out["code13_survey"]
    print({k: v for k, v in s.items() if k != "by_file"})
    print(s["by_file"][:8])


if __name__ == "__main__":
    main()
