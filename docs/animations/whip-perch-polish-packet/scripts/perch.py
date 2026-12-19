"""Perch-grab review (Rack Em Up 4230, Super Back Drop 4250, control Throw 4240): the CT-D6 arc rule replayed joint by
joint, the engine's entry and ending seams, and the Blender jobs for mesh-level ring clearance and body contact.

    python3 -I -B perch.py <work_dir> spec      (reads engine_proposed.json; writes perch_arcs.json, ring_c<k>.npz/.json,
                                                 sweep_p<master>.npz/.json)
    python3 -I -B perch.py <work_dir> summary   (reads perch_arcs.json, ring_c<k>.out.json, p<master>.out.json;
                                                 writes perch.json)

* arcs: `StandingCounters.clearPerchArc` (src/game/combat/standingCounters.ts, CT-D6) evaluates every authored clip frame
  at the anchored root: every joint >= 30 cm (XZ) from each sim post, every joint at or below the rope wall's yMax
  (220 cm) on the ring side of each rope wall (receiver tolerance 4 cm), and the last pelvis inside the ring. The
  replay uses the probe's recorded root and yaw for each check, must reproduce every engine verdict, and reports which
  joints fail, where and by how much.
* seams: from the engine trajectories (gameplay joints `j`, drawn joints `d`, cm): the entry seam (the last drawn
  pre-entry pose -> the pair's first drawn pose: the attacker's approach pose and the receiver's stable perch, state 10)
  and the ending seam (the pair's last drawn pose -> the first drawn release pose), with the per-update drawn motion
  over the ten updates after the release (the CS-D4 / prepareEnd easing).
* variants (evidence for WP-D8): the sim post is an unbounded vertical cylinder and the rope wall a solid plane up to
  220 cm, while the B2 post ends at 2.313 m and the ropes are three 3.7 cm cords. Both variants keep the post rule
  only below the post top. `torso_only`: the rope and post rules on the torso joints (pelvis, abdomen, chest, neck,
  head; limbs exempt). `torso_rope_post_below_top`: the torso-only rope rule plus the all-joint post rule.
* ring: each run's drawn bodies (Form L of steve_austin.glb and aki_man.glb on the engine's gameplay joints, both
  pairings) against the B2 ring meshes of the run's corner (post, pads, bolts) and every rope, per update. Posts and
  ropes are closed after welding vertices by position, so a penetration depth is reported for them; the pads are open
  where they wrap the post (6-24 boundary edges), so only their overlaps and nearest distances are reported. The canvas
  is a single quad, so canvas depth is measured here from the vertex heights (mat y 0.90 m).
* offset sweep (WP-D7): Rack Em Up's attacker moved back from the corner along its facing by 0-0.30 m with the receiver
  on the perch; the torso-only and any-joint rope excess and a joint-level hand gap at each offset.
* contact: the authored pair at the receiver's catalog placement (the engine anchors the receiver on the perch and
  draws both clips from one root, so this is the drawn relative pose), every frame, both pairings: core overlap and
  the nearer attacker hand's gap, as in the whip sweeps.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402
import wp_common as wp  # noqa: E402

ct = wp.ct
MASTERS = (4240, 4230, 4250)
POST_CLEARANCE, RECEIVER_TOL = 30.0, 4.0
NAMES = wp.rt.joints()
CLOSED_KINDS = ("post", "rope")
TORSO = (0, 1, 2, 3, 4)


def walls_of(ring: dict) -> list[tuple]:
    out = []
    for w in ring["rope_walls"]:
        a, b = np.array(w["a"], float), np.array(w["b"], float)
        t = (b - a) / np.linalg.norm(b - a)
        n = np.array([t[1], -t[0]])
        if np.dot(-a, n) < 0:
            n = -n
        out.append((a, n, float(w["yMax"])))
    return out


def arc(fid: int, root, yaw: float, receiver: bool, posts: np.ndarray, walls: list) -> dict:
    P = ct.P(fid) * 100
    tol = RECEIVER_TOL if receiver else 0.0
    post_min, rope_min, fails = (1e9, None), (1e9, None), {}
    for f in range(len(P)):
        Jw = wp.rot_y(P[f], yaw) + np.asarray(root, float)
        for j in range(19):
            xz = Jw[j, [0, 2]]
            dp = float(np.min(np.linalg.norm(posts - xz, axis=1)))
            if dp < post_min[0]:
                post_min = (dp, (f, j, Jw[j, 1]))
            if dp < POST_CLEARANCE:
                fails.setdefault(("post", j), []).append((f, POST_CLEARANCE - dp, Jw[j, 1]))
            for a, n, ymax in walls:
                if Jw[j, 1] <= ymax:
                    s = float(np.dot(xz - a, n))
                    if s < rope_min[0]:
                        rope_min = (s, (f, j, Jw[j, 1]))
                    if s < -tol:
                        fails.setdefault(("rope", j), []).append((f, -s - tol, Jw[j, 1]))
    last = wp.rot_y(P[-1], yaw)[0] + np.asarray(root, float)
    last_inside = all(float(np.dot(last[[0, 2]] - a, n)) >= 0 for a, n, _ in walls)
    torso_rope = max([x[1] for (rule, j), v in fails.items() if rule == "rope" and j in TORSO for x in v], default=0.0)
    top = post_top()
    torso_post = max([x[1] for (rule, j), v in fails.items() if rule == "post" and j in TORSO for x in v if x[2] < top], default=0.0)
    low_post = max([x[1] for (rule, j), v in fails.items() if rule == "post" for x in v if x[2] < top], default=0.0)
    variants = {"torso_only": {"pass": torso_rope == 0 and torso_post == 0 and last_inside,
                               "torso_rope_excess_cm": wp.r(torso_rope, 1), "torso_post_excess_cm": wp.r(torso_post, 1)},
                "torso_rope_post_below_top": {"pass": torso_rope == 0 and low_post == 0 and last_inside,
                                              "torso_rope_excess_cm": wp.r(torso_rope, 1), "post_excess_below_top_cm": wp.r(low_post, 1)}}
    rows = []
    for (rule, j), v in sorted(fails.items(), key=lambda kv: -max(x[1] for x in kv[1])):
        worst = max(v, key=lambda x: x[1])
        frames = sorted({x[0] for x in v})
        rows.append({"rule": rule, "joint": NAMES[j], "frames": [frames[0], frames[-1]], "count": len(frames),
                     "worst_excess_cm": wp.r(worst[1], 1), "worst_frame": worst[0], "worst_height_cm": wp.r(worst[2], 1)})
    return {"file": fid, "receiver": receiver, "frames": len(P), "verdict": not fails and last_inside,
            "post_min_cm": wp.r(post_min[0], 1), "post_min_at": {"frame": post_min[1][0], "joint": NAMES[post_min[1][1]],
                                                                 "height_cm": wp.r(post_min[1][2], 1)},
            "rope_min_signed_cm": wp.r(rope_min[0], 1), "rope_min_at": {"frame": rope_min[1][0], "joint": NAMES[rope_min[1][1]],
                                                                        "height_cm": wp.r(rope_min[1][2], 1)},
            "last_pelvis_inside": last_inside, "failures": rows, "variants": variants}


def post_top() -> float:
    """B2 post mesh top in sim cm (all four posts share it)."""
    return max(float(p["verts"][:, 1].max()) for p in wp.ring_parts() if p["kind"] == "post") * 100


def run_key(p: dict) -> tuple:
    c = p["cfg"]
    return (p["master"], c["corner"], c["diag"], c["mode"])


def arcs(engine: dict) -> list[dict]:
    posts = np.array([[p[0], p[1]] for p in engine["ring"]["posts"]], float)
    walls = walls_of(engine["ring"])
    out, seen = [], set()
    for p in engine["perch"]:
        for c in p["perch_checks"]:
            if "file" not in c:
                continue
            k = (p["master"], p["cfg"]["corner"], p["cfg"]["diag"], c["file"])
            if k in seen:
                continue
            seen.add(k)
            row = arc(c["file"], c["root"], c["yaw"], c["receiver"], posts, walls)
            row |= {"master": p["master"], "corner": p["cfg"]["corner"], "diag": p["cfg"]["diag"], "engine_verdict": c["verdict"],
                    "root": c["root"], "yaw": c["yaw"]}
            out.append(row)
    return out


SWEEP_MASTER, SWEEP_BACK_M = 4230, (0.0, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30)
HANDS = tuple(NAMES.index(n) for n in ("left-hand", "right-hand"))


def offset_sweep(engine: dict, m: int = SWEEP_MASTER) -> dict:
    """Clearance tweak for Rack Em Up (WP-D7): move the attacker back from the corner along its facing by d (the receiver
    stays on the perch) and re-check the torso-only rope rule and the any-joint rope rule, with the nearer attacker hand's
    joint gap to the receiver's joints (best 40 % window of frames, a joint-level grip proxy) at each d."""
    posts = np.array([[p[0], p[1]] for p in engine["ring"]["posts"]], float)
    walls = walls_of(engine["ring"])
    fa, fb = ct.master_files(m)
    A, B = ct.P(fa) * 100, ct.P(fb) * 100
    n = min(len(A), len(B))
    k = max(1, round(0.4 * n))
    rows, seen = [], set()
    for p in engine["perch"]:
        if p["master"] != m:
            continue
        key = (p["cfg"]["corner"], p["cfg"]["diag"])
        checks = {c["file"]: c for c in p["perch_checks"] if "file" in c}
        if key in seen or fa not in checks or fb not in checks:
            continue
        seen.add(key)
        ca, cb = checks[fa], checks[fb]
        fwd = wp.rot_y(np.array([[0.0, 0.0, 1.0]]), ca["yaw"])[0]
        Bw = np.stack([wp.rot_y(B[f], cb["yaw"]) for f in range(n)]) + np.asarray(cb["root"], float)
        for d in SWEEP_BACK_M:
            root = np.asarray(ca["root"], float) - fwd * d * 100
            res = arc(fa, root, ca["yaw"], False, posts, walls)
            Aw = np.stack([wp.rot_y(A[f], ca["yaw"]) for f in range(n)]) + root
            gap = np.array([min(float(np.min(np.linalg.norm(Bw[f] - Aw[f, h], axis=1))) for h in HANDS) for f in range(n)])
            windows = [float(gap[i:i + k].mean()) for i in range(0, n - k + 1)]
            rows.append({"corner": key[0], "diag": key[1], "back_m": d,
                         "torso_rope_excess_cm": res["variants"]["torso_only"]["torso_rope_excess_cm"],
                         "any_rope_excess_cm": max([f["worst_excess_cm"] for f in res["failures"] if f["rule"] == "rope"], default=0.0),
                         "hand_gap_best40_cm": wp.r(min(windows), 1)})
    worst = [{"back_m": d, **{f: max(r[f] for r in rows if r["back_m"] == d)
                               for f in ("torso_rope_excess_cm", "any_rope_excess_cm", "hand_gap_best40_cm")}} for d in SWEEP_BACK_M]
    return {"master": m, "files": [fa, fb], "checks": len(seen), "worst_over_checks": worst, "rows": rows}


def jump(a, b) -> dict:
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = np.linalg.norm(a - b, axis=1)
    j = int(np.argmax(d))
    return {"max_cm": wp.r(float(d[j]), 1), "joint": NAMES[j], "pelvis_cm": wp.r(float(d[0]), 1)}


def seams(run: dict) -> dict:
    fr = run["frames"]
    pair = [i for i, f in enumerate(fr) if f["a"]["s"] == 136]
    if not pair:
        return {"entered": False}
    i0, i1 = pair[0], pair[-1]
    pre, first, last = fr[i0 - 1], fr[i0], fr[i1]
    out = {"entered": True, "updates": {"actor": sum(1 for f in fr if f["a"]["s"] == 136),
                                        "receiver": sum(1 for f in fr if f["b"]["s"] == 137)},
           "pre_entry": {"actor": [pre["a"]["s"], pre["a"]["st"], pre["a"]["f"]], "receiver": [pre["b"]["s"], pre["b"]["st"], pre["b"]["f"]]},
           "entry": {"actor": jump(pre["a"]["d"], first["a"]["d"]), "receiver": jump(pre["b"]["d"], first["b"]["d"])}}
    ends = {}
    for side, state in (("a", 136), ("b", 137)):
        idx = [i for i, f in enumerate(fr) if f[side]["s"] == state]
        k = idx[-1]
        if k + 1 >= len(fr):
            continue
        a, b = fr[k][side], fr[k + 1][side]
        follow = [float(np.max(np.linalg.norm(np.asarray(fr[i + 1][side]["d"], float) - np.asarray(fr[i][side]["d"], float), axis=1)))
                  for i in range(k + 1, min(k + 11, len(fr) - 1))]
        ends["actor" if side == "a" else "receiver"] = {
            "last": [a["s"], a["f"], a["fr"]], "next": [b["s"], b["f"], b["fr"]], "drawn": jump(a["d"], b["d"]),
            "gameplay": jump(a["j"], b["j"]), "next_updates_max_step_cm": wp.r(max(follow), 1) if follow else None,
            "yaw_change_deg": wp.r(wp.wrap(b["y"] - a["y"]), 1)}
    out["ending"] = ends
    return out


def body_frames(run: dict) -> list[dict]:
    fr = run["frames"]
    pair = [i for i, f in enumerate(fr) if f["a"]["s"] == 136 or f["b"]["s"] == 137]
    i0, i1 = max(0, pair[0] - 1), min(len(fr) - 1, pair[-1] + 1)
    return fr[i0:i1 + 1]


def spec(work: Path) -> None:
    engine = wp.read_json(work / "engine_proposed.json")
    rows = arcs(engine)
    mismatch = [r for r in rows if r["verdict"] != r["engine_verdict"]]
    runs = {run_key(p): p for p in engine["perch"]}
    seam_rows = {f"{k[0]}:{k[1]}:{k[2]}:{k[3]}": seams(p) for k, p in runs.items()}
    wp.write_json(work / "perch_arcs.json", {"arcs": rows, "mismatches": len(mismatch), "seams": seam_rows,
                                             "offset_sweep": offset_sweep(engine)})
    if mismatch:
        raise SystemExit(f"perch: {len(mismatch)} arc verdicts differ from the engine")
    # ring jobs: one per corner; per master the run that draws the pair (head for the control, bypass for the two
    # gated grabs), first perch endpoint
    parts_meta = {}
    for c in range(4):
        arrays, jobs, parts = {}, [], []
        for p in wp.corner_parts(c):
            key = p["name"]
            arrays[f"pv_{key}"] = p["verts"].astype(np.float32)
            arrays[f"pt_{key}"] = p["tris"]
            parts.append({"name": key, "kind": p["kind"], "verts": f"pv_{key}", "tris": f"pt_{key}", "closed": p["kind"] in CLOSED_KINDS})
            parts_meta[key] = p["kind"]
        for name in wp.MODELS:
            arrays[f"tris_{name}"] = wp.tris(name)
            arrays[f"vj_{name}"] = wp.vert_joint(name)
        for m in MASTERS:
            diag = 239.9 if m != 4250 else 233.1
            mode = "head" if m == 4240 else "bypass"
            run = runs[(m, c, diag, mode)]
            frames = body_frames(run)
            bodies = []
            for actor_model, receiver_model in wp.PAIRINGS:
                for role, side, model in (("actor", "a", actor_model), ("receiver", "b", receiver_model)):
                    V = np.stack([wp.engine_body(model, f[side])[0] for f in frames]).astype(np.float32)
                    key = f"{m}_{role}_{model}"
                    arrays[f"v_{key}"] = V
                    bodies.append({"verts": f"v_{key}", "tris": f"tris_{model}", "vj": f"vj_{model}", "role": role, "model": model,
                                   "ticks": [f["t"] for f in frames], "states": [f[side]["s"] for f in frames],
                                   "files": [f[side]["f"] for f in frames], "samples": [f[side]["fr"] for f in frames],
                                   "min_y_m": [float(v[:, 1].min()) for v in V]})
            jobs.append({"id": f"{m}_c{c}", "master": m, "corner": c, "run": run["id"], "parts": [p["name"] for p in parts],
                         "bodies": bodies})
        np.savez_compressed(work / f"ring_c{c}.npz", **arrays)
        wp.write_json(work / f"ring_c{c}.json", {"parts": parts, "jobs": jobs})
    # body contact: the authored pair at the receiver's catalog placement, every frame
    for m in MASTERS:
        a, b = ct.master_files(m)
        n = min(wp.samples(a), wp.samples(b))
        pl = ct.catalog_entry(b)["placement"]
        t, yaw = pl["translation_m"], pl["yaw_degrees"]
        arrays = {}
        for name in wp.MODELS:
            arrays[f"tris_{name}"] = wp.tris(name)
            arrays[f"tj_{name}"] = wp.tri_joint(name)
            arrays[f"vj_{name}"] = wp.vert_joint(name)
            arrays[f"A_{name}"] = wp.body_track(name, a, range(n))
            arrays[f"R_{name}"] = wp.body_track(name, b, range(n))
        job = {"id": f"track_{m}", "kind": "track", "frames": list(range(n)), "placements": [[t[0], t[2], yaw]], "leg_grip": False}
        np.savez_compressed(work / f"sweep_p{m}.npz", **arrays)
        wp.write_json(work / f"sweep_p{m}.json", {"jobs": [job], "pairings": [list(p) for p in wp.PAIRINGS]})
    print(f"perch: {len(rows)} arc checks replayed, 0 verdict mismatches; 4 ring specs, {len(MASTERS)} contact specs")


def ring_summary(work: Path, spec_rows: dict) -> dict:
    out = {}
    for c in range(4):
        sp = wp.read_json(work / f"ring_c{c}.json")
        res = wp.read_json(work / f"ring_c{c}.out.json")
        for job_spec, job in zip(sp["jobs"], res["jobs"]):
            m = job_spec["master"]
            for body_spec, body in zip(job_spec["bodies"], job["bodies"]):
                key = (m, body["role"], body["model"])
                row = out.setdefault(key, {})
                kinds = {}
                for i, cell in enumerate(body["frames"]):
                    if job_spec["bodies"][0]["states"][i] not in (136, 137) and body_spec["states"][i] not in (136, 137):
                        continue   # pre-entry / post-release context frames
                    for kind, (pairs, dist, depth, joint) in cell.items():
                        k = kinds.setdefault(kind, {"overlap_updates": 0, "max_pairs": 0, "min_dist_cm": 999.0, "max_depth_cm": 0.0,
                                                    "worst": None, "touch_joints": set()})
                        if pairs:
                            k["overlap_updates"] += 1
                            k["touch_joints"].add(NAMES[joint] if joint is not None else "?")
                        k["max_pairs"] = max(k["max_pairs"], pairs)
                        if dist < k["min_dist_cm"]:
                            k["min_dist_cm"] = dist
                            k["nearest"] = {"tick": body_spec["ticks"][i], "file": body_spec["files"][i], "sample": body_spec["samples"][i],
                                            "joint": NAMES[joint] if joint is not None else None}
                        if depth > k["max_depth_cm"]:
                            k["max_depth_cm"] = depth
                            k["worst"] = {"tick": body_spec["ticks"][i], "file": body_spec["files"][i], "sample": body_spec["samples"][i],
                                          "joint": NAMES[joint] if joint is not None else None}
                canvas = min(y for y, s in zip(body_spec["min_y_m"], body_spec["states"]) if s in (136, 137))
                row[f"c{c}"] = {kind: {**{kk: vv for kk, vv in k.items() if kk != "touch_joints"}, "touch_joints": sorted(k["touch_joints"])}
                                for kind, k in sorted(kinds.items())} | {"canvas_depth_cm": wp.r(max(0.0, (wp.MAT_Y - canvas) * 100), 1)}
    rows = []
    for (m, role, model), per in sorted(out.items()):
        worst = {}
        for c, cells in per.items():
            for kind, k in cells.items():
                if kind == "canvas_depth_cm":
                    worst["canvas_depth_cm"] = max(worst.get("canvas_depth_cm", 0.0), k)
                    continue
                w = worst.setdefault(kind, {"overlap_updates_max": 0, "max_depth_cm": 0.0, "min_dist_cm": 999.0, "touch_joints": set()})
                w["overlap_updates_max"] = max(w["overlap_updates_max"], k["overlap_updates"])
                w["max_depth_cm"] = max(w["max_depth_cm"], k["max_depth_cm"])
                w["min_dist_cm"] = min(w["min_dist_cm"], k["min_dist_cm"])
                w["touch_joints"] |= set(k["touch_joints"])
        rows.append({"master": m, "role": role, "model": model, "per_corner": per,
                     "worst": {k: ({**v, "touch_joints": sorted(v["touch_joints"])} if isinstance(v, dict) else v) for k, v in worst.items()}})
    return {"rows": rows}


def contact_summary(work: Path) -> list[dict]:
    out = []
    for m in MASTERS:
        res = wp.read_json(work / f"p{m}.out.json")
        job = res["jobs"][0]
        rows = []
        for p in job["pairings"]:
            per = np.array([[np.nan if v is None else v for v in row] for row in p["grid"][0][3]], float)
            core = per[:, 0] + per[:, 1]
            near = np.minimum(per[:, 3], per[:, 4])
            n = len(per)
            k = max(2, int(math.ceil(0.4 * n)))
            windows = [float(near[i:i + k].mean()) for i in range(0, n - k + 1)]
            best = int(np.argmin(windows))
            rows.append({"actor_mesh": p["actor"], "receiver_mesh": p["receiver"], "frames": n, "core": wp.r(float(core.mean()), 2),
                         "core_frames": int((core > 0).sum()), "core_max": int(core.max()),
                         "grip_cm": wp.r(windows[best], 2), "grip_window": [best, best + k - 1],
                         "grip_quartile_cm": wp.r(float(np.quantile(near, 0.25)), 2),
                         "hand_gap_cm_by_frame": [wp.r(float(x), 1) for x in near]})
        worst = max(rows, key=lambda r: r["core"] / 10 + r["grip_cm"])
        out.append({"master": m, "placement": ct.catalog_entry(ct.master_files(m)[1])["placement"], "pairings": rows,
                    "score": wp.r(worst["core"] / 10 + worst["grip_cm"], 3)})
    return out


def summary(work: Path) -> None:
    arc_doc = wp.read_json(work / "perch_arcs.json")
    by = {}
    for r in arc_doc["arcs"]:
        by.setdefault((r["master"], r["file"]), []).append(r)
    arc_rows = []
    for (m, fid), rs in sorted(by.items()):
        fails = {}
        for r in rs:
            for f in r["failures"]:
                k = (f["rule"], f["joint"])
                cur = fails.get(k)
                if cur is None or f["worst_excess_cm"] > cur["worst_excess_cm"]:
                    fails[k] = f
        arc_rows.append({"master": m, "file": fid, "receiver": rs[0]["receiver"], "checks": len(rs),
                         "engine_pass": sum(r["engine_verdict"] for r in rs), "replay_pass": sum(r["verdict"] for r in rs),
                         "variant_pass": {k: sum(r["variants"][k]["pass"] for r in rs) for k in rs[0]["variants"]},
                         "variant_worst": {k: {kk: max(r["variants"][k][kk] for r in rs) for kk in rs[0]["variants"][k] if kk != "pass"}
                                           for k in rs[0]["variants"]},
                         "post_min_cm": min(r["post_min_cm"] for r in rs), "rope_min_signed_cm": min(r["rope_min_signed_cm"] for r in rs),
                         "worst_failures": sorted(fails.values(), key=lambda f: -f["worst_excess_cm"])})
    seams_by_master = {}
    for k, s in arc_doc["seams"].items():
        m, c, diag, mode = k.split(":")
        seams_by_master.setdefault(int(m), []).append({"corner": int(c), "diag": float(diag), "mode": mode, **s})
    wp.write_json(work / "perch.json", {"post_top_cm": wp.r(post_top(), 1), "arcs": arc_rows, "arc_detail": arc_doc["arcs"], "seams": seams_by_master,
                                        "ring": ring_summary(work, arc_doc), "contact": contact_summary(work),
                                        "offset_sweep": arc_doc["offset_sweep"]})
    print("perch: summary written")


if __name__ == "__main__":
    {"spec": spec, "summary": summary}[sys.argv[2]](Path(sys.argv[1]))
