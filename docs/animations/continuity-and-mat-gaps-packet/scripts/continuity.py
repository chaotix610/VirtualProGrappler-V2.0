"""Part A: measured transition discontinuities and the render-only cross-clip blend sweep (DEV-06).

    python3 -I docs/animations/continuity-and-mat-gaps-packet/scripts/continuity.py <sim_recordings.json> <out_dir>

Reads the recorder output (`sim_record.probe.ts`), writes `<out_dir>/continuity.json` (merged into analysis.json by
`build_outputs.py`) and `<out_dir>/blend_tiles.npz` + `blend_tiles.json` (vertex tiles for `blender_render.py`).
Pure numpy; never writes a GLB or any repository file.
"""
from __future__ import annotations

import json
import sys

sys.dont_write_bytecode = True   # keep __pycache__ out of the repository (also for rig_tools.py)
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packet_tools as pt  # noqa: E402

GROUPS = {
    "1 locomotion & stance": ["T1_locomotion", "T1b_run_rebound"],
    "2 strike / reaction / stun / recovery": ["T2a_strike_stun", "T2b_parry_punch_stun51", "T2c_stun50"],
    "3 knockdown / lying / two-phase 79": ["T3_knockdown_getup"],
    "4 lock-up / move / break-off / t9": ["T4a_lockup_move", "T4b_lockup_breakoff", "T4c_t9_swap"],
    "5 reviewed counter 15021 -> 15023": ["T5_counter_15021_15023"],
    "6 ring / apron / floor transit": ["T6_ring_transit"],
}
ALPHAS = (0.0, 0.25, 0.5, 0.75)          # 120 Hz render samples between 30 Hz ticks
BASE = {"exempt_snap": True, "pelvis": "auto", "max_change_deg": 90.0}
POLICIES = {
    "N0_hard_cut": {"ticks": 0, **BASE},
    "N1_today": {"ticks": 1, **BASE},
    **{f"offset_linear_N{n}": {"ticks": n, "mode": "offset", "curve": "linear", **BASE} for n in (2, 3, 4)},
    **{f"offset_smooth_N{n}": {"ticks": n, "mode": "offset", "curve": "smooth", **BASE} for n in (2, 3, 4)},
    **{f"crossfade_linear_N{n}": {"ticks": n, "mode": "crossfade", "curve": "linear", **BASE} for n in (2, 3, 4)},
    "offset_linear_N3_pelvis_world": {"ticks": 3, "mode": "offset", "curve": "linear", **BASE, "pelvis": "world"},
    "offset_linear_N3_pelvis_swing": {"ticks": 3, "mode": "offset", "curve": "linear", **BASE, "pelvis": "swing"},
    "offset_linear_N3_pelvis_none": {"ticks": 3, "mode": "offset", "curve": "linear", **BASE, "pelvis": "none"},
    "offset_linear_N3_no_flip_guard": {"ticks": 3, "mode": "offset", "curve": "linear", **BASE, "max_change_deg": None},
}
RECOMMENDED = "offset_linear_N3"     # confirmed (or replaced) by the sweep summary below; see choose()
MODELS = ("steve_austin", "aki_man")


def group_of(name):
    return next(g for g, names in GROUPS.items() if name in names)


def shape(pose, yaw_deg):
    """Joints relative to the pelvis, in the body frame (yaw removed): what a local-channel blend can change."""
    p = np.asarray(pose, float) / 100.0
    rel = p - p[0]
    return pt.rt.qrot(pt.rt.qyaw(-yaw_deg), rel)


def world_q(frame, snap=False):
    return pt.Channels.of(frame, snap).world()[1]


def classify(pf, cf):
    if cf.get("snap"):
        return "snap (commitPose(true))"
    if pf["state"] == cf["state"]:
        return "in-state chain"
    if pf["state"] == 48 and cf["state"] == 1:
        return "stance 48 -> 1"
    return "state change"


def joint_stats(a, b):
    d = np.linalg.norm(np.asarray(a, float) - np.asarray(b, float), axis=-1)
    return float(d.max()), float(d.mean()), int(np.argmax(d))


def events(frames):
    out = []
    for k in range(1, len(frames)):
        pf, cf = frames[k - 1], frames[k]
        if pt.is_clip_switch(pf, cf):
            out.append(("switch", k))
        elif pt.is_loop_wrap(pf, cf):
            out.append(("loop wrap", k))
    return out


def in_clip_steps(frames):
    """Per-clip maximum per-tick joint step away from switches (the authored motion speed)."""
    best = {}
    for k in range(1, len(frames)):
        pf, cf = frames[k - 1], frames[k]
        if pf["player"] != cf["player"] or cf.get("snap") or pt.is_loop_wrap(pf, cf):
            continue
        m, _, _ = joint_stats(cf["pose"], pf["pose"])
        best[cf["file"]] = max(best.get(cf["file"], 0.0), m)
    return best


def audit(rec_name, member, frames, clip_speed):
    rows = []
    for kind, k in events(frames):
        pf, cf = frames[k - 1], frames[k]
        snap = bool(cf.get("snap"))
        start_pose = cf["snapPose"] if snap else cf["pose"]
        # what is drawn: today, a snap jumps instantly prev -> snapPose; a non-snap switch is slerped over one tick
        step_max, step_mean, step_j = joint_stats(cf["pose"], pf["pose"])
        pop_max, pop_mean, pop_j = joint_stats(start_pose, pf["pose"]) if snap else (0.0, 0.0, -1)
        pelvis_step = float(np.linalg.norm(np.subtract(cf["pose"][0], pf["pose"][0])))
        pelvis_pop = float(np.linalg.norm(np.subtract(start_pose[0], pf["pose"][0]))) if snap else 0.0
        sh_prev = shape(pf["pose"], pf["poseYaw"])
        sh_new = shape(start_pose, cf["previousPoseYaw"] if snap else cf["poseYaw"])
        shape_max, shape_mean, shape_j = joint_stats(sh_new * 100, sh_prev * 100)
        qa = pt.qangle(world_q(cf, snap) if snap else world_q(cf), world_q(pf))
        off = pt.Offset(pt.Channels.of(pf), pt.Channels.of(cf, snap))
        # neighbours: authored per-tick motion just before / after
        before = joint_stats(pf["pose"], frames[k - 2]["pose"])[0] if k >= 2 and frames[k - 2]["player"] == pf["player"] else None
        after = joint_stats(frames[k + 1]["pose"], cf["pose"])[0] if k + 1 < len(frames) and frames[k + 1]["player"] == cf["player"] and not frames[k + 1].get("snap") else None
        neighbour = max([v for v in (before, after) if v is not None], default=None)
        jump = pop_max if snap else step_max
        rows.append({
            "recording": rec_name, "member": member, "tick": cf["tick"], "event": kind,
            "kind": "loop wrap" if kind == "loop wrap" else classify(pf, cf),
            "from": {"state": pf["state"], "file": pf["file"], "frame": pf["frame"]},
            "to": {"state": cf["state"], "file": cf["file"], "frame": cf["frame"]},
            "snap": snap,
            "joint_step_cm": {"max": pt.r(step_max, 2), "mean": pt.r(step_mean, 2), "joint": pt.JOINTS[step_j]},
            "snap_pop_cm": {"max": pt.r(pop_max, 2), "mean": pt.r(pop_mean, 2), "joint": pt.JOINTS[pop_j] if snap else None} if snap else None,
            "pelvis_jump_cm": pt.r(pelvis_pop if snap else pelvis_step, 2),
            "root_relative_shape_cm": {"max": pt.r(shape_max, 2), "mean": pt.r(shape_mean, 2), "joint": pt.JOINTS[shape_j]},
            "bone_angle_deg": {"max": pt.r(float(qa.max()), 1), "mean": pt.r(float(qa.mean()), 1), "joint": pt.JOINTS[int(np.argmax(qa))]},
            "pelvis_change_deg": pt.r(off.pelvis_change_deg, 1), "pelvis_twist_change_deg": pt.r(off.pelvis_twist_deg, 1),
            "both_upright": off.upright, "flip_guard": pt.flip_guard(off, 90.0) and kind == "switch",
            "neighbour_step_cm": pt.r(neighbour, 2),
            "excess_over_neighbour_cm": pt.r(jump - neighbour, 2) if neighbour is not None else None,
            "clip_max_step_cm": {"from": pt.r(clip_speed.get(pf["file"]), 2), "to": pt.r(clip_speed.get(cf["file"]), 2)},
        })
    return rows


# ----------------------------------------------------------------------------- blend sweep

def local_points(ch: pt.Channels, ref: pt.Channels):
    """Root-relative joints in the frame of today's pelvis twist (pelvis translation and simulated yaw removed)."""
    P, _ = ch.world()
    _, tw = pt.swing_twist_y(ref.pq)
    return pt.rt.qrot(pt.qconj(tw), P - P[0])


def near_events(samples, frames, N, kinds=("switch",)):
    """Only the render samples inside some event window (the metrics never look elsewhere)."""
    spans = [(k - 3, k - 1 + max(N, 1) + 2) for kind, k in events(frames) if kind in kinds]
    return [s_ for s_ in samples if any(lo <= s_["tau"] <= hi for lo, hi in spans)]


def sample_metrics(samples, frames):
    """Per render sample: world joints, local joints, deviation from today's drawing."""
    rest = pt.bone_lengths(pt.Channels.of(frames[0]).world()[0])
    out = []
    for s_ in samples:
        Pd, _ = s_["disp"].world()
        Pr, _ = s_["ref"].world()
        Ld, Lr = pt.bone_lengths(Pd), pt.bone_lengths(Pr)
        out.append({
            "tau": s_["tau"], "k": s_["k"], "world": Pd, "local": local_points(s_["disp"], s_["ref"]),
            "dev": float(np.linalg.norm(Pd - Pr, axis=-1).max()),
            "pelvis_err": float(np.linalg.norm(Pd[0] - Pr[0])),
            "yaw_err": pt.angle_of(pt.qmul(pt.swing_twist_y(s_["disp"].pq)[1], pt.qconj(pt.swing_twist_y(s_["ref"].pq)[1]))),
            "fixed": max(abs(Ld[j - 1] - rest[j - 1]) for j in pt.FIXED_BONES),
            "animated": max(abs(Ld[j - 1] - Lr[j - 1]) for j in pt.ANIMATED_T),
        })
    return out


def window(ms, k_switch, N, k_next=None):
    """Render samples from tau = k-2 to k-1+max(N,1)+1, ending before the next switch's first sample."""
    lo, hi = k_switch - 2, k_switch - 1 + max(N, 1) + 1
    if k_next is not None:
        hi = min(hi, k_next - 1 - 0.25)
    return [m for m in ms if lo - 1e-9 <= m["tau"] <= hi + 1e-9]


def next_switch(frames, k):
    return next((k2 for kind, k2 in events(frames) if kind == "switch" and k2 > k), None)


def window_metrics(ms, k_switch, N, k_next=None):
    w = window(ms, k_switch, N, k_next)
    if len(w) < 2:
        return None
    step = lambda key: max(float(np.linalg.norm(w[i][key] - w[i - 1][key], axis=-1).max()) for i in range(1, len(w)))
    return {
        "peak_world_step_cm": step("world") * 100, "peak_local_step_cm": step("local") * 100,
        "max_dev_from_sim_cm": max(m["dev"] for m in w) * 100,
        "dev_over_1cm_samples": sum(m["dev"] > 0.01 for m in w),
        "pelvis_position_error_um": max(m["pelvis_err"] for m in w) * 1e6,
        "pelvis_yaw_error_deg": max(m["yaw_err"] for m in w),
        "fixed_bone_length_error_um": max(m["fixed"] for m in w) * 1e6,
        "animated_offset_change_mm": max(m["animated"] for m in w) * 1e3,
    }


def authored_local_speed(ms, frames):
    """Per clip file: the largest local (root-relative) step per render sample that today's renderer draws inside the
    clip, away from switches, snaps and loop wraps: the authored motion speed a blended seam is compared with."""
    def valid(k):
        pf, cf = frames[k - 1], frames[k]
        return pf["player"] == cf["player"] and not cf.get("snap") and not pt.is_loop_wrap(pf, cf)

    best = {}
    for i in range(1, len(ms)):
        k0, k = ms[i - 1]["k"], ms[i]["k"]
        if not (valid(k) and valid(k0)):
            continue
        d = float(np.linalg.norm(ms[i]["local"] - ms[i - 1]["local"], axis=-1).max()) * 100
        f_ = frames[k]["file"]
        best[f_] = max(best.get(f_, 0.0), d)
    return best


def sweep(recs):
    by_policy, speeds = {}, {}
    t0 = time.time()
    for pname, pol in POLICIES.items():
        per_event = []
        for rec_name, rec in recs.items():
            for member, frames in rec["frames"].items():
                samples = pt.blend_window(frames, pol, ALPHAS)
                ms = sample_metrics(samples if pname == "N1_today" else near_events(samples, frames, pol["ticks"]), frames)
                if pname == "N1_today":
                    for f_, v in authored_local_speed(ms, frames).items():
                        speeds[f_] = max(speeds.get(f_, 0.0), v)
                for kind, k in events(frames):
                    if kind != "switch":
                        continue
                    m = window_metrics(ms, k, pol["ticks"], next_switch(frames, k))
                    if m is None:
                        continue
                    per_event.append({"recording": rec_name, "member": member, "tick": frames[k]["tick"],
                                      "snap": bool(frames[k].get("snap")), "from": frames[k - 1]["file"],
                                      "to": frames[k]["file"], **{a: pt.r(b, 3) for a, b in m.items()}})
        by_policy[pname] = per_event
    print(f"sweep {time.time() - t0:.1f}s", file=sys.stderr)
    return by_policy, speeds


def summarize(by_policy, speeds):
    """Visible seams: non-snap switches whose today's peak local step exceeds both clips' authored peak local speed
    by more than 25% + 1 cm. A blended seam is 'smoothed' when its peak local step is back within that bound."""
    bound = lambda e: 1.25 * max(speeds.get(e["from"], 0.0), speeds.get(e["to"], 0.0)) + 1.0
    today = {(e["recording"], e["member"], e["tick"]): e for e in by_policy["N1_today"]}
    visible = sorted(key for key, e in today.items() if not e["snap"] and e["peak_local_step_cm"] > bound(e))
    keys = set(visible)
    out = {}
    for pname, evs in by_policy.items():
        sel = [e for e in evs if (e["recording"], e["member"], e["tick"]) in keys]
        red = [1 - e["peak_local_step_cm"] / max(today[(e["recording"], e["member"], e["tick"])]["peak_local_step_cm"], 1e-9)
               for e in sel]
        out[pname] = {
            "visible_events": len(sel),
            "smoothed_fraction": pt.r(sum(e["peak_local_step_cm"] <= bound(e) for e in sel) / len(sel), 3),
            "peak_local_step_cm": {"median": pt.r(float(np.median([e["peak_local_step_cm"] for e in sel])), 2),
                                   "max": pt.r(max(e["peak_local_step_cm"] for e in sel), 2)},
            "median_reduction_vs_today": pt.r(float(np.median(red)), 3),
            "peak_world_step_cm_max": pt.r(max(e["peak_world_step_cm"] for e in sel), 2),
            "max_dev_from_sim_cm": {"median_visible": pt.r(float(np.median([e["max_dev_from_sim_cm"] for e in sel])), 2),
                                    "max_all": pt.r(max(e["max_dev_from_sim_cm"] for e in evs), 2)},
            "pelvis_position_error_um": pt.r(max(e["pelvis_position_error_um"] for e in evs), 4),
            "pelvis_yaw_error_deg_max": pt.r(max(e["pelvis_yaw_error_deg"] for e in evs), 3),
            "fixed_bone_length_error_um": pt.r(max(e["fixed_bone_length_error_um"] for e in evs), 4),
            "animated_offset_change_mm": pt.r(max(e["animated_offset_change_mm"] for e in evs), 2),
        }
    return out, visible


def question(recs, which, variants):
    """Snap and loop-wrap questions for the recommended curve: each variant overrides the recommended policy."""
    res = []
    for rec_name, rec in recs.items():
        for member, frames in rec["frames"].items():
            for label, override in variants:
                pol = {**POLICIES[RECOMMENDED], **override}
                ms = sample_metrics(near_events(pt.blend_window(frames, pol, ALPHAS), frames, pol["ticks"],
                                                ("switch", "loop wrap")), frames)
                for kind, k in events(frames):
                    hit = (kind == "switch" and frames[k].get("snap")) if which == "snap" else kind == "loop wrap"
                    if not hit:
                        continue
                    m = window_metrics(ms, k, pol["ticks"], next_switch(frames, k))
                    if m:
                        res.append({"recording": rec_name, "member": member, "tick": frames[k]["tick"], "variant": label,
                                    "from": frames[k - 1]["file"], "to": frames[k]["file"],
                                    **{a: pt.r(b, 3) for a, b in m.items()}})
    return res


def mesh_sweep(recs, visible, policies):
    """Peak per-render-sample vertex step of the Form L skinned steve_austin.glb / aki_man.glb on visible seams."""
    out, keys = [], set(visible)
    for rec_name, rec in recs.items():
        for member, frames in rec["frames"].items():
            for pname in policies:
                pol = POLICIES[pname]
                samples = pt.blend_window(frames, pol, ALPHAS)
                for kind, k in events(frames):
                    if kind != "switch" or (rec_name, member, frames[k]["tick"]) not in keys:
                        continue
                    lo, hi = k - 2, k - 1 + max(pol["ticks"], 1) + 1
                    k2 = next_switch(frames, k)
                    if k2 is not None:
                        hi = min(hi, k2 - 1.25)
                    win = [s_ for s_ in samples if lo - 1e-9 <= s_["tau"] <= hi + 1e-9]
                    row = {"recording": rec_name, "member": member, "tick": frames[k]["tick"], "policy": pname,
                           "from": frames[k - 1]["file"], "to": frames[k]["file"]}
                    for name in MODELS:
                        verts = [pt.retarget(name, s_["disp"].pelvis, s_["disp"].pq, s_["disp"].rot, s_["disp"].trans)[0]
                                 for s_ in win]
                        row[f"{name}_peak_vertex_step_cm"] = pt.r(max(float(np.linalg.norm(verts[i] - verts[i - 1], axis=-1).max())
                                                                       for i in range(1, len(verts))) * 100, 2)
                    out.append(row)
    return out


def form_l_check(recs):
    """Form L on steve_austin.glb and aki_man.glb reproduces the simulation joints (rig packet section 4.3)."""
    out = {}
    for name in MODELS:
        worst, n = 0.0, 0
        for rec in recs.values():
            for fr in rec["frames"].values():
                for f in fr[::7]:
                    c = pt.Channels.of(f)
                    _, jw = pt.retarget(name, c.pelvis, c.pq, c.rot, c.trans)
                    worst = max(worst, float(np.abs(jw[:, :3, 3] - np.asarray(f["pose"]) / 100).max()))
                    n += 1
        out[name] = {"poses": n, "max_joint_error_um": pt.r(worst * 1e6, 3)}
    return out


def choose(summary):
    """Knee of the offset-decay/linear family: the smallest N for which one more tick would add less than 10
    percentage points of median seam-pop reduction (deviation from the simulation keeps growing with N)."""
    red = {n: summary[f"offset_linear_N{n}"]["median_reduction_vs_today"] for n in (2, 3, 4)}
    for n in (2, 3):
        if red[n + 1] - red[n] < 0.10:
            return f"offset_linear_N{n}"
    return "offset_linear_N4"


# ----------------------------------------------------------------------------- contact-sheet tiles

SHEET = [  # (label, recording, member, tick of the first incoming sample)
    ("48 -> 1 stance: 12519 -> 11737 (Rock, after his strike)", "T2a_strike_stun", "P1", 45),
    ("strike reaction onset: 11737 -> 12531 (Austin)", "T2a_strike_stun", "P2", 30),
    ("run stop: 11839 -> 11737 (Rock, Run press)", "T1_locomotion", "P1", 48),
    ("stun 50 recovery: 12556 -> 12557 (Austin)", "T2c_stun50", "P2", 16),
    ("lock-up break-off: 11906 -> 11908 (Austin, receiver)", "T4b_lockup_breakoff", "P2", 31),
    ("posture-flip guard: 13540 -> 12877 drawn as today (Austin)", "T3_knockdown_getup", "P2", 126),
    ("snap kept: counter handoff 15020 -> 15022 (Austin, approved 7.17 cm jump)", "T5_counter_15021_15023", "P2", 79,
     (-1.25, -1.0, -0.75, -0.5, 0.0)),   # last pre-snap sample, then inside the snap tick (next tick = release)
]
SHEET_TAUS = (-1.0, -0.5, 0.0, 1.0, 2.0)     # relative to k-1 ... rendered at k-1, k-0.5, k, k+1, k+2


def tiles(recs, policy_name):
    meta, arrays = [], {}
    for si, entry in enumerate(SHEET):
        label, rec_name, member, tick = entry[:4]
        taus = entry[4] if len(entry) > 4 else SHEET_TAUS
        frames = recs[rec_name]["frames"][member]
        k = next(i for i, f in enumerate(frames) if f["tick"] == tick)
        rows = {}
        for row_name, pol in (("today", POLICIES["N1_today"]), ("recommended", POLICIES[policy_name])):
            samples = pt.blend_window(frames, pol, ALPHAS)
            rows[row_name] = {round(s["tau"], 3): s for s in samples}
        for ti, rel in enumerate(taus):
            tau = round(k + rel, 3)
            for row_name in ("today", "recommended"):
                s = rows[row_name][tau]
                v, _ = pt.retarget("steve_austin", s["disp"].pelvis, s["disp"].pq, s["disp"].rot, s["disp"].trans)
                arrays[f"s{si}_t{ti}_{row_name}"] = v.astype(np.float32)
                ghost, _ = pt.retarget("steve_austin", s["ref"].pelvis, s["ref"].pq, s["ref"].rot, s["ref"].trans)
                arrays[f"s{si}_t{ti}_{row_name}_ref"] = ghost.astype(np.float32)
                dev = float(np.linalg.norm(s["disp"].world()[0] - s["ref"].world()[0], axis=-1).max()) * 100
                meta.append({"sheet": si, "tile": ti, "row": row_name, "tau": tau, "rel": rel, "label": label,
                             "switch_tick": frames[k]["tick"],
                             "tick": frames[min(int(np.ceil(tau)), len(frames) - 1)]["tick"],
                             "from": frames[k - 1]["file"], "to": frames[k]["file"], "dev_cm": pt.r(dev, 1),
                             "yaw": frames[k]["poseYaw"]})
    m, _, _, _ = pt.model("steve_austin")
    arrays["tris"] = m.tris.astype(np.int32)
    return meta, arrays


def main():
    src, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    recs = json.loads(src.read_text())["recordings"]
    if "--tiles-only" in sys.argv:
        meta, arrays = tiles(recs, RECOMMENDED)
        np.savez_compressed(out_dir / "blend_tiles.npz", **arrays)
        (out_dir / "blend_tiles.json").write_text(json.dumps({"policy": RECOMMENDED, "taus": SHEET_TAUS, "tiles": meta}, indent=1))
        return
    rows = []
    for name, rec in recs.items():
        for member, frames in rec["frames"].items():
            rows += audit(name, member, frames, in_clip_steps(frames))
    for r_ in rows:
        r_["group"] = group_of(r_["recording"])
    fk_err = 0.0
    for rec in recs.values():
        for fr in rec["frames"].values():
            for f in fr:
                fk_err = max(fk_err, float(np.abs(pt.Channels.of(f).world()[0] * 100 - np.asarray(f["pose"])).max()))
    by_policy, speeds = sweep(recs)
    summary, visible = summarize(by_policy, speeds)
    chosen = choose(summary)
    snaps = question(recs, "snap", [("snap kept (exempt)", {"exempt_snap": True}),
                                    ("blend local across snap", {"exempt_snap": False})])
    loops = question(recs, "loop", [("loop wrap not blended", {"loops": False}), ("loop wrap blended", {"loops": True})])
    mesh = mesh_sweep(recs, visible, ["N0_hard_cut", "N1_today", RECOMMENDED])
    meta, arrays = tiles(recs, RECOMMENDED)
    np.savez_compressed(out_dir / "blend_tiles.npz", **arrays)
    (out_dir / "blend_tiles.json").write_text(json.dumps({"policy": RECOMMENDED, "taus": SHEET_TAUS, "tiles": meta}, indent=1))
    result = {
        "recordings": {n: {"note": r_["note"], "ticks": len(r_["log"])} for n, r_ in recs.items()},
        "fk_vs_sim_pose_max_um": pt.r(fk_err * 1e4, 3),
        "form_l_models": form_l_check(recs),
        "transitions": rows,
        "policies": POLICIES,
        "render_samples_per_tick": len(ALPHAS),
        "authored_peak_local_step_cm": {str(k): pt.r(v, 2) for k, v in sorted(speeds.items())},
        "sweep_summary": summary,
        "sweep_choice_rule": "smallest-N offset-decay policy that smooths >= 90% of visible seams (linear before smooth)",
        "sweep_choice": chosen,
        "recommended": RECOMMENDED,
        "visible_events": [list(v) for v in visible],
        "sweep_events": by_policy,
        "snap_question": snaps,
        "loop_question": loops,
        "mesh_sweep": mesh,
    }
    (out_dir / "continuity.json").write_text(json.dumps(result, indent=1))
    print(json.dumps({"fk_um": result["fk_vs_sim_pose_max_um"], "form_l": result["form_l_models"], "choice": chosen,
                      "summary": summary}, indent=1))


if __name__ == "__main__":
    main()
