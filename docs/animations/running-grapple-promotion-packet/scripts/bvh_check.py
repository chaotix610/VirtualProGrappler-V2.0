"""Cross-checks the convex-hull depth measure with Blender's triangle BVH on the real character meshes.

    python3 -I -B bvh_check.py spec <work_dir>        (detail.json -> bvh_spec.npz / bvh_spec.json)
    <blender> --background --factory-startup --python blender_promo.py -- bvh bvh_spec.npz bvh_spec.json bvh.json
    python3 -I -B bvh_check.py summary <work_dir>     (bvh.json + detail.json -> bvh_summary.json)

For every family at its proposed placement (RG-D6 or refined), both model orders and every sample, Blender's
BVHTree.overlap lists the intersecting triangle pairs of the two posed meshes, classed core-core (head / torso on head /
torso), leg-on-core and other, and find_nearest gives the nearer hand's surface gap to the receiver. The summary
compares the share of samples with core-core triangle intersections against the share whose hull depth exceeds the
4 cm core allowance, and the triangle-exact hand gap at sample 0 against the sampled one.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rgp_common as g  # noqa: E402
import grid as G  # noqa: E402
import numpy as np  # noqa: E402

c = g.c


def spec(work: Path) -> None:
    detail = g.read_json(work / "detail.json")
    arrays, jobs = {}, []
    for name in g.MODELS:
        ch = g.character(name)
        arrays[f"tris_{name}"] = ch.tris.astype(np.int32)
        arrays[f"trij_{name}"] = ch.vbone[ch.tris[:, 0]].astype(np.int32)
        arrays[f"vj_{name}"] = ch.vbone.astype(np.int32)
    fams = g.family_rows()
    for mid in g.PROMOTE + g.GATED_LIKELY + g.CALIBRATION:
        f, sel = fams[mid], detail["select"][str(mid)]
        t = [sel["chosen"]["x"], 0.0, sel["chosen"]["d"]]
        yaw = f["catalog_placement"]["yaw_degrees"]
        n = min(c.samples(f["actor"]), c.samples(f["receiver"]))
        for o, (an, rn) in enumerate(G.ORDERS):
            A, R = g.character(an), g.character(rn)
            va = np.stack([A.pose(f["actor"], k) for k in range(n)]).astype(np.float32)
            vr = np.stack([c.place(R.pose(f["receiver"], k), t, yaw) for k in range(n)]).astype(np.float32)
            arrays[f"a{mid}_{o}"], arrays[f"r{mid}_{o}"] = va, vr
            jobs.append({"id": f"{mid}_{o}", "actor": {"verts": f"a{mid}_{o}", "tris": f"tris_{an}", "tri_joint": f"trij_{an}",
                                                         "vert_joint": f"vj_{an}"},
                         "receiver": {"verts": f"r{mid}_{o}", "tris": f"tris_{rn}", "tri_joint": f"trij_{rn}",
                                      "vert_joint": f"vj_{rn}"}})
    np.savez_compressed(work / "bvh_spec.npz", **arrays)
    g.write_json(work / "bvh_spec.json", {"jobs": jobs})


def summary(work: Path) -> None:
    detail, res = g.read_json(work / "detail.json"), g.read_json(work / "bvh.json")
    out = {"blender": res["blender"], "families": {}}
    for job in res["jobs"]:
        mid, o = (int(x) for x in job["id"].split("_"))
        det = detail["detail"][str(mid)]
        d = det["chosen"] if detail["select"][str(mid)]["changed"] else det["base"]
        F = np.array(job["frames"], float)
        hull = np.array([r[0] for r in (det_frames(detail, mid, o))])
        out["families"].setdefault(str(mid), []).append({
            "order": list(G.ORDERS[o]),
            "core_core_triangle_share": round(float((F[:, 0] > 0).mean()), 3),
            "core_core_hull_over_4cm_share": round(float((hull > 4.0).mean()), 3),
            "core_core_hull_any_share": round(float((hull > 0.0).mean()), 3),
            "leg_on_core_triangle_share": round(float((F[:, 1] > 0).mean()), 3),
            "any_triangle_share": round(float((F[:, :3].sum(1) > 0).mean()), 3),
            "hand_gap_f0_triangle_cm": round(float(F[0, 3]), 1),
            "hand_gap_f0_sampled_cm": d["by_order"][o]["nearer_hand_f0_cm"]})
    agree = [r["core_core_triangle_share"] >= r["core_core_hull_over_4cm_share"] for v in out["families"].values() for r in v]
    out["triangle_share_covers_hull_share"] = f"{sum(agree)}/{len(agree)}"
    g.write_json(work / "bvh_summary.json", out)
    for mid, v in out["families"].items():
        print(mid, [(r["core_core_triangle_share"], r["core_core_hull_over_4cm_share"], r["hand_gap_f0_triangle_cm"],
                     r["hand_gap_f0_sampled_cm"]) for r in v])


def det_frames(detail: dict, mid: int, o: int) -> list:
    det = detail["detail"][str(mid)]
    key = "chosen_frames" if detail["select"][str(mid)]["changed"] else "base_frames"
    return det[key][o]


if __name__ == "__main__":
    {"spec": spec, "summary": summary}[sys.argv[1]](Path(sys.argv[2]))
