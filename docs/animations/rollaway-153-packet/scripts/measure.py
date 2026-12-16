"""Clip, seam, travel, chain and arena-space measurements for state 153 (pure Python + numpy).

    python3 -I docs/animations/rollaway-153-packet/scripts/measure.py <work_dir>

Reads <work_dir>/scan.json (scan.py) and the repository GLBs and CSVs. Writes <work_dir>/measure.json, plus the
Blender inputs <work_dir>/inputs.npz (reference skinned mesh of every clip used, clip frame, every baked sample;
ring props after the B2 wrapper; floor obstacle slabs) and <work_dir>/prepare.json (BVH scenarios and render rows as
clip/frame/yaw/offset instances).

Engine semantics modelled (src/game/combat/recovery.ts, animation.ts, locomotion.ts, collision.ts):
- a phase of CSV length L over S baked samples draws sample min(k, S - 1) after update k; its last drawn sample before
  the next phase is min(L - 1, S - 1); rootMotion phases move Body.position by the pelvis XZ delta;
- proposed VPG extensions are measured separately: a per-phase `turn` (yaw added at the handoff) with a pelvis XZ
  rebase, and a per-update body-local code-driven `travel`;
- lying/rolling states use wallSphere(base, joints, 0) against the four rope walls in the ring (wallPush), and the
  floor walls + posts on the floor; a transit skips both.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402

import ra_common as c  # noqa: E402

ROLL_OUT = (12141, 12142)
CLIPS = c.ROLL_FAMILY + ROLL_OUT
ROPE_ROLLS = (11852, 11853, 11854, 11855, 11856, 11857, 13018, 13019)
LYING_ALL = tuple(c.LYING_CODE)
EXIT_TARGETS = (12158, 12245, 12153, 12878, 12521, 12877, 12520, 12227, 12202, 12204, 12218, 12229, 12243, 12136)
OTHER = (12157, 12519, 12220, 12166)
ENGINE = c.csv_rows("nm-engine-animations.csv", "anim_id")


def csv_length(fid: int):
    row = ENGINE.get(str(fid))
    return int(row["length_updates"]) if row else None


def phase_length(fid: int) -> int:
    """CSV clock, else the engine's approved fallback (12245: 24), else the baked half-frames (stand-in)."""
    return csv_length(fid) or {12245: 24, 12220: 30, 12202: 42, 12227: 42, 12520: 30, 12521: 30}.get(fid) or \
        len(c.joints(fid)) - 1


def last_drawn(fid: int) -> int:
    return min(phase_length(fid) - 1, len(c.joints(fid)) - 1)


def r3(v):
    return [round(float(x), 3) for x in v]


# ----------------------------------------------------------------------------- 1. identities
def identities(scan):
    amap = {int(e["file"]): e["clipId"] for e in json.loads((c.REPO / "data/animations/animation-file-map.json")
                                                            .read_text())["animations"]}
    cat = {a["path"]: a for a in json.loads((c.REPO / "data/animations/animations.json").read_text())["animations"]}
    out = {}
    for fid in CLIPS:
        d = c.ac.decode(fid)
        g, _ = c.rt.read_glb(c.ANIM / c.path_of(fid), json_only=True)
        row = ENGINE.get(str(fid))
        out[str(fid)] = {
            "path": f"assets/animations/{c.path_of(fid)}",
            "asset_extras_animation_file": (g.get("asset", {}).get("extras") or {}).get("animation_file"),
            "animation_extras_file": (g["animations"][0].get("extras") or {}).get("file"),
            "animation_name": g["animations"][0].get("name"),
            "samples": d["samples"], "played_half_frames": d["samples"] - 1, "time_30hz": d["time_ok"],
            "animations_json_id": cat.get(c.path_of(fid), {}).get("id"),
            "animations_json_name": cat.get(c.path_of(fid), {}).get("name"),
            "file_map_clip_id": amap.get(fid),
            "csv": {k: row[k] for k in ("anvil_name", "length_updates", "end_code", "end_code_next_state",
                                        "end_turn_units", "travel_x", "travel_y", "travel_z_forward", "used_by")}
            if row else None,
            "duplicates": scan["duplicates"].get(str(fid), []),
        }
    return out


# ----------------------------------------------------------------------------- 2. per-clip motion
TORSO_JOINTS = ("pelvis", "lower-abdomen", "upper-body")


def contact_slide(fid, band=0.02, upto=None):
    """Per sample pair: mean XZ displacement of the torso vertices (pelvis, abdomen, chest skin) in the lowest `band`
    metres at the first sample. Zero means the torso rolls on the mat without slipping. Limbs are excluded: their
    lowest points swing through the mat plane in the pinned cycles and would switch the band between body parts."""
    V = c.mesh_frames(fid)
    vj = c.vertex_joint(fid)
    torso = np.isin(vj, [c.J(x) for x in TORSO_JOINTS])
    n = len(V) if upto is None else upto + 1
    out = []
    for f in range(n - 1):
        y = V[f, torso, 1]
        sel = y < y.min() + band
        out.append((V[f + 1, torso][sel] - V[f, torso][sel]).mean(0)[[0, 2]])
    return np.asarray(out)


def hull_perimeter(pts):
    pts = np.unique(np.round(pts, 5), axis=0)
    pts = pts[np.lexsort((pts[:, 1], pts[:, 0]))]

    def half(points):
        h = []
        for p in points:
            while len(h) >= 2 and np.cross(h[-1] - h[-2], p - h[-2]) <= 0:
                h.pop()
            h.append(p)
        return h
    hull = half(pts)[:-1] + half(pts[::-1])[:-1]
    hull = np.asarray(hull)
    return float(np.linalg.norm(np.roll(hull, -1, 0) - hull, axis=1).sum())


def clip_motion(fid):
    P = c.joints(fid)
    V = c.mesh_frames(fid)
    vj = c.vertex_joint(fid)
    ra = c.roll_angles(P)
    n = len(P)
    trav = P[-1, 0] - P[0, 0]
    axis0 = P[0, c.HEAD] - P[0, 0]
    across = np.array([axis0[2], 0.0, -axis0[0]])
    across /= np.linalg.norm(across) + 1e-12
    right = c.body_right(P[0])
    radii = [c.wall_sphere(p)[1] for p in P]
    yaw_radii = {}
    for yaw in range(0, 91, 15):
        W = c.rot_y(P, yaw)
        yaw_radii[str(yaw)] = round(max(c.wall_sphere(p)[1] for p in W) * 100, 1)
    slide = contact_slide(fid, upto=24 if fid in ROLL_OUT else None)
    torso = np.isin(vj, [c.J(x) for x in ("pelvis", "lower-abdomen", "upper-body")])
    perims = []
    for f in range(n):
        a = c.body_axis(P[f])
        e1 = np.cross(a, [0.0, 1.0, 0.0])
        if np.linalg.norm(e1) < 1e-6:
            continue
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(a, e1)
        Q = V[f, torso] - P[f, 0]
        perims.append(hull_perimeter(np.stack([Q @ e1, Q @ e2], 1)))
    mesh_min = V[:, :, 1].min(1)
    return {
        "samples": n, "csv_length": csv_length(fid), "phase_length": phase_length(fid),
        "posture_by_sample": [c.posture(p) for p in P],
        "posture_first_mid_last": [c.posture(P[0]), c.posture(P[n // 2]), c.posture(P[-1])],
        "roll_deg_total": round(float(ra[-1]), 1), "roll_deg_by_sample": [round(float(x), 1) for x in ra],
        "axis_yaw_first_last_deg": [round(c.axis_yaw(P[0]), 1), round(c.axis_yaw(P[-1]), 1)],
        "pelvis_y_m": {"first": round(float(P[0, 0, 1]), 3), "min": round(float(P[:, 0, 1].min()), 3),
                       "max": round(float(P[:, 0, 1].max()), 3), "last": round(float(P[-1, 0, 1]), 3)},
        "pelvis_travel_m": r3(trav),
        "pelvis_travel_across_body_axis_m": round(float(trav @ across), 3),
        "pelvis_travel_toward_own_right_m": round(float(trav @ right), 3),
        "pelvis_x_by_sample_m": [round(float(x), 3) for x in P[:, 0, 0] - P[0, 0, 0]],
        "min_joint_y_m": round(float(P[:, :, 1].min()), 3),
        "mesh_min_y_m": {"min": round(float(mesh_min.min()), 3), "sample": int(mesh_min.argmin()),
                         "below_0_samples": int((mesh_min < -0.005).sum())},
        "mesh_min_y_by_sample_m": [round(float(x), 3) for x in mesh_min],
        "wall_sphere_radius_cm": {"min": round(min(radii) * 100, 1), "max": round(max(radii) * 100, 1),
                                  "max_by_yaw_deg": yaw_radii},
        "contact_slide_cm_per_update": {"mean_abs_x": round(float(np.abs(slide[:, 0]).mean() * 100), 2),
                                        "sum_x": round(float(slide[:, 0].sum() * 100), 1),
                                        "sum_z": round(float(slide[:, 1].sum() * 100), 1)},
        "no_slip_implied_travel_x_m": round(float((P[24, 0, 0] - P[0, 0, 0] if fid in ROLL_OUT else trav[0])
                                                  - slide[:, 0].sum()), 3),
        "no_slip_window": "samples 0-24 (pre-drop)" if fid in ROLL_OUT else "whole clip",
        "torso_centre_height_m": round(float(P[:, [0, c.J("lower-abdomen"), c.J("upper-body")], 1].mean()), 3),
        "no_slip_profile_x_cm": [round(float(-x * 100), 2) for x in slide[:, 0]],
        "torso_section_perimeter_m": {"median": round(float(np.median(perims)), 3) if perims else None,
                                      "min": round(float(min(perims)), 3) if perims else None,
                                      "max": round(float(max(perims)), 3) if perims else None},
    }


def roll_rates(motion):
    """Authored metres of lateral pelvis travel per degree of roll: half rolls 12135/12137 and the pre-drop full
    revolution of 12141/12142 (samples 0..24)."""
    out = {}
    for fid in (12135, 12137):
        m = motion[str(fid)]
        out[str(fid)] = {"travel_x_m": m["pelvis_travel_m"][0], "roll_deg": m["roll_deg_total"],
                         "m_per_360": round(abs(m["pelvis_travel_m"][0] / m["roll_deg_total"]) * 360, 3)}
    for fid in ROLL_OUT:
        P = c.joints(fid)
        ra = c.roll_angles(P)
        f = int(np.argmin(np.abs(np.abs(ra) - 360.0)))
        tx = float(P[f, 0, 0] - P[0, 0, 0])
        drop = int(np.argmax(P[:, 0, 1] < P[0, 0, 1] - 0.05))
        out[str(fid)] = {"revolution_sample": f, "travel_x_m_at_revolution": round(tx, 3),
                         "updates": f, "cm_per_update": round(abs(tx) / f * 100, 2),
                         "m_per_360": round(abs(tx / ra[f]) * 360, 3),
                         "drop_starts_sample": drop,
                         "pelvis_x_at_drop_start_m": round(float(P[drop, 0, 0] - P[0, 0, 0]), 3),
                         "pelvis_x_last_on_mat_m": round(float(P[drop - 1, 0, 0] - P[0, 0, 0]), 3),
                         "pelvis_drop_m": round(float(P[0, 0, 1] - P[-1, 0, 1]), 3)}
    return out


# ----------------------------------------------------------------------------- 3. seams
def handoff(a, b, a_rm=True, b_frame=0, a_frame=None, y_shift=0.0):
    """Seam from clip a's last drawn sample to clip b's frame `b_frame` as the engine draws it today (no turn), and
    with the best yaw turn + pelvis XZ rebase (proposed). y_shift adds a surface change to b (roll-out to floor)."""
    A, B = c.joints(a), c.joints(b)
    fa = last_drawn(a) if a_frame is None else a_frame
    pa = A[fa]
    shift = (A[fa, 0] - A[0, 0]) if a_rm else np.zeros(3)
    shift = np.array([shift[0], y_shift, shift[2]])
    pb = B[b_frame]
    asis = c.pose_metrics(pa, pb + shift)
    best = c.best_turn(pa, pb + np.array([0.0, y_shift, 0.0]))
    return {"from": a, "from_sample": int(fa), "to": b, "to_sample": int(b_frame), "as_is": asis, "turned": best,
            "postures": [c.posture(pa), c.posture(pb)]}


def lying_entry_seams():
    """49 lying loop (every end-code pose and the four canonical poses) into the three roll entries."""
    rows = []
    for lie in LYING_ALL:
        P = c.joints(lie)
        for entry in (12135, 12137, 12136):
            E = c.joints(entry)
            rows.append({"lying": lie, "code": c.LYING_CODE[lie], "posture": c.posture(P[0]), "entry": entry,
                         "as_is": c.pose_metrics(P[0], E[0]), "turned": c.best_turn(P[0], E[0])})
    summary = {}
    for entry in (12135, 12137, 12136):
        for post in ("face up", "face down"):
            sel = [r for r in rows if r["entry"] == entry and r["posture"] == post]
            if not sel:
                continue
            asis = sorted(r["as_is"]["mean_cm"] for r in sel)
            turned = sorted(r["turned"]["mean_cm"] for r in sel)
            summary[f"{entry} from {post}"] = {
                "poses": len(sel), "as_is_mean_cm_min_median_max": [asis[0], asis[len(asis) // 2], asis[-1]],
                "turned_mean_cm_min_median_max": [turned[0], turned[len(turned) // 2], turned[-1]],
                "canonical": next((r for r in sel if r["lying"] in (12520, 12521)), None)}
    return {"rows": rows, "summary": summary}


def fit_lying(fid, frame):
    """Replica of src/game/combat/lyingFit.ts fitLyingPose on the canonical candidates, from the outgoing pelvis
    quaternion, then the drawn seam after body.yaw += turn and rebasePelvis."""
    d = c.ac.decode(fid)
    out = d["q"][frame, 0] / np.linalg.norm(d["q"][frame, 0])
    x, _, z, _ = out
    if 1 - 2 * (x * x + z * z) > math.cos(math.radians(20)):
        return {"fallback": "upright source"}
    best = None
    for cand, code in ((12520, 46), (12521, 47), (12202, 44), (12227, 45)):
        q = c.ac.decode(cand)["q"][0, 0]
        q = q / np.linalg.norm(q)
        a = float(out @ q)
        b = float(out @ c.rt.qmul(np.array([0.0, 1.0, 0.0, 0.0]), q))
        score = math.hypot(a, b)
        if best is None or score > best[0] + 1e-8:
            turn = 0.0 if score <= 1e-8 else math.degrees(2 * math.atan2(b, a))
            best = (score, cand, code, c.wrap(turn))
    score, cand, code, turn = best
    pa = c.joints(fid)[frame]
    pb = c.rot_y(c.joints(cand)[0], turn)
    pb = pb + np.array([pa[0, 0] - pb[0, 0], 0.0, pa[0, 2] - pb[0, 2]])
    return {"candidate": cand, "end_code": code, "turn_deg": round(turn, 1), "score": round(score, 4),
            "drawn_seam": c.pose_metrics(pa, pb)}


def seams():
    out = {"links": [], "exits": [], "rollout_exits": [], "kinds": []}
    for a, rm in ((12135, True), (12137, True), (12136, False)):
        for b in (12139, 12140) + ROLL_OUT:
            out["links"].append(handoff(a, b, rm))
    for a in (12139, 12140):
        for b in (12139, 12140) + ROLL_OUT:
            out["links"].append(handoff(a, b, False))
    ends = ((12135, True), (12137, True), (12136, False), (12139, False), (12140, False))
    for a, rm in ends:
        for b in EXIT_TARGETS:
            out["exits"].append(handoff(a, b, rm))
        # reversed gather: 12136 played backwards starts at its last sample and ends at sample 0
        out["exits"].append({**handoff(a, 12136, rm, b_frame=len(c.joints(12136)) - 1), "note": "12136 reversed"})
    rev = c.joints(12136)
    out["reverse_12136_end"] = {t: c.best_turn(rev[0], c.joints(t)[0]) for t in (12878, 12521, 12158)}
    for a in ROLL_OUT:
        for b in (12877, 12520, 12153, 12166, 12878, 12521, 12158, 12204):
            out["rollout_exits"].append(handoff(a, b, True, y_shift=-c.MAT_Y))
    out["synthetic_lying_fit"] = {str(a): fit_lying(a, last_drawn(a)) for a, _ in ends}
    # standing rolls under the ropes (11852-11857, 13018/13019; nm-movement 'roll out under the ropes'): first and
    # last samples against the roll-cycle ends and the lying poses (they are ring transits from stance, not exits)
    rope = {}
    for r in ROPE_ROLLS:
        R = c.joints(r)
        rope[str(r)] = {"start_posture": c.posture(R[0]), "end_posture": c.posture(R[-1]),
                        "pelvis_y_first_last_m": [round(float(R[0, 0, 1]), 3), round(float(R[-1, 0, 1]), 3)],
                        "start_vs_roll_ends": {str(a): c.best_turn(c.joints(a)[last_drawn(a)], R[0])
                                               for a in (12139, 12140, 12136)},
                        "start_vs_lying": {str(t): c.best_turn(c.joints(t)[0], R[0]) for t in (12877, 12878)}}
    out["rope_rolls_from_stance"] = rope
    # kinds 1-4: their own starts/ends, end-code poses and the roll family
    for k in c.ROLL_KINDS:
        K = c.joints(k)
        code = int(ENGINE[str(k)]["end_code"])
        pose = next(f for f, cc in c.LYING_CODE.items() if cc == code)
        row = {"file": k, "end_code": code, "end_code_pose": pose,
               "start_posture": c.posture(K[0]), "end_posture": c.posture(K[-1]),
               "end_vs_code_pose": c.best_turn(K[last_drawn(k)], c.joints(pose)[0]),
               "end_vs_code_pose_as_is": c.pose_metrics(K[last_drawn(k)], c.joints(pose)[0] + np.array(
                   [K[-1, 0, 0] - K[0, 0, 0], 0, K[-1, 0, 2] - K[0, 0, 2]])),
               "loop_wrap": c.pose_metrics(K[last_drawn(k)], K[0]),
               "start_vs": {str(t): c.best_turn(c.joints(t)[0], K[0]) for t in (12202, 12227, 12218, 12243)},
               "start_vs_roll_ends": {str(a): c.best_turn(c.joints(a)[last_drawn(a)], K[0])
                                      for a in (12135, 12137, 12136, 12139, 12140)},
               "end_vs_roll_entries": {str(t): c.best_turn(K[last_drawn(k)], c.joints(t)[0])
                                       for t in (12135, 12137, 12136)},
               "end_vs_getup_starts": {str(t): c.best_turn(K[last_drawn(k)], c.joints(t)[0])
                                       for t in (12153, 12158, 12220, 12245)}}
        out["kinds"].append(row)
    return out


# ----------------------------------------------------------------------------- 4. chains (engine playback)
AUTHORED_RATE = {}


def authored_m_per_360():
    """Mean authored lateral pelvis travel per 360 degrees of roll over 12135, 12137 (half rolls) and the pre-drop
    revolution of 12141/12142."""
    if not AUTHORED_RATE:
        rates = []
        for fid in (12135, 12137) + ROLL_OUT:
            P = c.joints(fid)
            ra = c.roll_angles(P)
            f = len(P) - 1 if fid not in ROLL_OUT else int(np.argmin(np.abs(np.abs(ra) - 360.0)))
            rates.append(abs(float(P[f, 0, 0] - P[0, 0, 0]) / float(ra[f])) * 360.0)
        AUTHORED_RATE["m_per_360"] = float(np.mean(rates))
        AUTHORED_RATE["each"] = [round(r, 3) for r in rates]
    return AUTHORED_RATE["m_per_360"]


def cycle_travel(fid, mode="calibrated"):
    """Per-update body-local code-driven travel for a pinned cycle (12139/12140), metres along clip X:
    `calibrated` = authored m-per-360 x the roll increment of each sample step (recommended);
    `uniform` = the same total spread evenly; `no_slip` = minus the torso contact slide; `none` = zero.
    The direction is the no-slip direction (the side the torso rolls toward)."""
    P = c.joints(fid)
    sl = contact_slide(fid)
    L = phase_length(fid)
    sign = -np.sign(sl[:, 0].sum())
    inc = np.abs(np.diff(c.roll_angles(P)))
    if mode == "calibrated":
        prof = sign * inc * authored_m_per_360() / 360.0
    elif mode == "uniform":
        tot = sign * inc.sum() * authored_m_per_360() / 360.0
        prof = np.full(len(inc), tot / len(inc))
    elif mode == "no_slip":
        prof = -sl[:, 0]
    else:
        prof = np.zeros(len(inc))
    t = np.zeros((L, 2))
    t[:min(L, len(prof)), 0] = prof[:L]
    return t


REVERSED: dict = {}


class Playback:
    """Engine-faithful Recovery playback of a phase list, per update, with optional proposed turn/travel and the
    lying wall push. Records drawn joints, Body.position and the push."""

    def __init__(self, start_pelvis, yaw, surface_y, walls=None, posts=None, floor=False):
        self.pos = np.array([0.0, 0.0])
        self.yaw = yaw
        self.surface = surface_y
        self.start_pelvis = np.asarray(start_pelvis, float)
        self.walls, self.posts, self.floor = walls or [], posts or [], floor
        self.frames = []
        self.pushes = []
        self.first = True

    def draw(self, fid, s, extra, rm=False, reverse=False):
        """AnimationPlayer.localJoints(): a rootMotion phase pins the pelvis XZ at its frame-0 value (the extracted
        travel already moved Body.position)."""
        Pc = REVERSED[fid] if reverse else c.joints(fid)
        P = Pc[s].copy()
        if rm:
            P[:, 0] -= Pc[s, 0, 0] - Pc[0, 0, 0]
            P[:, 2] -= Pc[s, 0, 2] - Pc[0, 0, 2]
        W = c.rot_y(P, self.yaw)
        W[:, 0] += self.pos[0] + extra[0]
        W[:, 2] += self.pos[1] + extra[1]
        W[:, 1] += self.surface
        return W

    def run(self, phases, transit=False):
        """phases: dicts {fid, rm, turn, travel ([L, 2] body-local) | None, surface_after}."""
        for pi, ph in enumerate(phases):
            fid = ph["fid"]
            P = c.joints(fid)
            if ph.get("reverse"):
                P = P[::-1].copy()
                REVERSED[fid] = P
            S, L = len(P), ph.get("length") or phase_length(fid)
            if self.first:
                # place the first phase so its frame-0 pelvis lands on start_pelvis
                p0 = c.rot_y(P[0, 0], self.yaw)
                self.pos = self.start_pelvis - p0[[0, 2]]
                self.first = False
            else:
                prev = self.frames[-1]["joints"][0]
                self.yaw += ph.get("turn", 0.0)
                if ph.get("turn") or ph.get("rebase"):
                    p0 = c.rot_y(P[0, 0], self.yaw)
                    self.pos = prev[[0, 2]] - p0[[0, 2]]
            extra = np.zeros(2)
            rev = bool(ph.get("reverse"))
            self.frames.append({"fid": fid, "sample": (S - 1) if rev else 0,
                                "joints": self.draw(fid, 0, extra, False, rev), "yaw": self.yaw,
                                "pos": self.pos.copy(), "extra": extra.copy(), "surface": self.surface, "phase": pi})
            for k in range(1, L + 1):
                s = min(k, S - 1)
                sp = min(k - 1, S - 1)
                if ph["rm"]:
                    d = c.rot_y(np.array([P[s, 0, 0] - P[sp, 0, 0], 0.0, P[s, 0, 2] - P[sp, 0, 2]]), self.yaw)
                    self.pos = self.pos + d[[0, 2]]
                if ph.get("travel") is not None:
                    t = ph["travel"][k - 1]
                    d = c.rot_y(np.array([t[0], 0.0, t[1]]), self.yaw)
                    self.pos = self.pos + d[[0, 2]]
                if k == L:
                    break          # done: the next phase's frame 0 replaces this update's pose
                W = self.draw(fid, s, extra, ph["rm"], rev)
                push = np.zeros(2)
                if not transit:
                    push = self.push(W)
                    self.pos = self.pos + push
                    W[:, 0] += push[0]
                    W[:, 2] += push[1]
                self.pushes.append(float(np.linalg.norm(push)))
                self.frames.append({"fid": fid, "sample": (S - 1 - s) if rev else s, "joints": W, "yaw": self.yaw,
                                    "pos": self.pos.copy(),
                                    "extra": extra.copy(), "surface": self.surface, "phase": pi,
                                    "push_cm": float(np.linalg.norm(push) * 100)})
            if ph.get("surface_after") is not None:
                self.surface = ph["surface_after"]
        return self

    def push(self, W):
        total = np.zeros(2)
        cen, r = c.wall_sphere(W)
        for wall in self.walls:
            p = c.wall_push(cen + total, r, wall)
            if p is not None:
                if self.floor:
                    (ax, az), _, (nx, nz) = wall
                    signed = (cen[0] + total[0] - ax) * nx + (cen[1] + total[1] - az) * nz
                    if signed < 0:
                        continue
                total = total + p
        for post in self.posts:
            r2 = max(r, 0.30)
            d = cen + total - post
            gap = float(np.linalg.norm(d))
            if gap < r2:
                total = total + d / (gap or 1.0) * (r2 - gap)
        return total


def plan(name):
    """Named phase lists (VPG design candidates)."""
    up = c.MAT_Y
    tr = {f: cycle_travel(f, "calibrated") for f in (12139, 12140)}
    P = {
        "R1 face up, roll to own right, get up": [
            dict(fid=12135, rm=True), dict(fid=12139, rm=False, turn=180.0, travel=tr[12139]),
            dict(fid=12158, rm=True, rebase=True), dict(fid=12157, rm=True)],
        "L1 face up, roll to own left, get up": [
            dict(fid=12137, rm=True), dict(fid=12140, rm=False, turn=180.0, travel=tr[12140]),
            dict(fid=12158, rm=True, rebase=True), dict(fid=12157, rm=True)],
        "D1 face down, gather, roll, get up": [
            dict(fid=12136, rm=False), dict(fid=12139, rm=False, travel=tr[12139]),
            dict(fid=12158, rm=True, rebase=True), dict(fid=12157, rm=True)],
        "R0 face up, half roll to own right, get up": [
            dict(fid=12135, rm=True), dict(fid=12158, rm=True, turn=180.0), dict(fid=12157, rm=True)],
        "R1-lie face up, roll right, lie face down": [
            dict(fid=12135, rm=True), dict(fid=12139, rm=False, turn=180.0, travel=tr[12139]),
            dict(fid=12521, rm=False, rebase=True, length=30)],
        "R1-out face up, roll right, roll out to the floor": [
            dict(fid=12135, rm=True), dict(fid=12139, rm=False, turn=180.0, travel=tr[12139]),
            dict(fid=12141, rm=True, rebase=True, surface_after=0.0), dict(fid=12877, rm=False, turn=180.0,
                                                                            rebase=True, length=30)],
        "Dout face down at the ropes, gather, roll out to the floor": [
            dict(fid=12136, rm=False), dict(fid=12142, rm=True, rebase=True, surface_after=0.0),
            dict(fid=12877, rm=False, turn=180.0, rebase=True, length=30)],
        "Rout face up, half roll right, roll out to the floor": [
            dict(fid=12135, rm=True), dict(fid=12141, rm=True, turn=180.0, surface_after=0.0),
            dict(fid=12877, rm=False, turn=180.0, rebase=True, length=30)],
        "R1-rev face up, roll right, reverse gather, get up": [
            dict(fid=12135, rm=True), dict(fid=12139, rm=False, turn=180.0, travel=tr[12139]),
            dict(fid=12136, rm=False, rebase=True, reverse=True), dict(fid=12158, rm=True, rebase=True),
            dict(fid=12157, rm=True)],
        "S1-rev sitting, lie back, roll right, reverse gather, get up": [
            dict(fid=12204, rm=True), dict(fid=12135, rm=True, rebase=True),
            dict(fid=12139, rm=False, turn=180.0, travel=tr[12139]),
            dict(fid=12136, rm=False, rebase=True, reverse=True), dict(fid=12158, rm=True, rebase=True),
            dict(fid=12157, rm=True)],
        "F1-rev all fours, lie flat, gather, roll, reverse gather, get up": [
            dict(fid=12229, rm=True), dict(fid=12136, rm=False, rebase=True), dict(fid=12139, rm=False, travel=tr[12139]),
            dict(fid=12136, rm=False, rebase=True, reverse=True), dict(fid=12158, rm=True, rebase=True),
            dict(fid=12157, rm=True)],
        "L1-rev face up, roll left, reverse gather, get up": [
            dict(fid=12137, rm=True), dict(fid=12140, rm=False, turn=180.0, travel=tr[12140]),
            dict(fid=12136, rm=False, rebase=True, reverse=True), dict(fid=12158, rm=True, rebase=True),
            dict(fid=12157, rm=True)],
        "D1-rev face down, gather, roll, reverse gather, get up": [
            dict(fid=12136, rm=False), dict(fid=12139, rm=False, travel=tr[12139]),
            dict(fid=12136, rm=False, rebase=True, reverse=True), dict(fid=12158, rm=True, rebase=True),
            dict(fid=12157, rm=True)],
        "D1L-rev face down, gather, roll the other way, reverse gather, get up": [
            dict(fid=12136, rm=False), dict(fid=12140, rm=False, travel=tr[12140]),
            dict(fid=12136, rm=False, rebase=True, reverse=True), dict(fid=12158, rm=True, rebase=True),
            dict(fid=12157, rm=True)],
        "R0-rev face up, half roll right, reverse gather, get up": [
            dict(fid=12135, rm=True), dict(fid=12136, rm=False, turn=180.0, reverse=True),
            dict(fid=12158, rm=True, rebase=True), dict(fid=12157, rm=True)],
        "L0-rev face up, half roll left, reverse gather, get up": [
            dict(fid=12137, rm=True), dict(fid=12136, rm=False, turn=180.0, reverse=True),
            dict(fid=12158, rm=True, rebase=True), dict(fid=12157, rm=True)],
    }
    _ = up
    return P[name]


PLANS = ("R1-rev face up, roll right, reverse gather, get up", "L1-rev face up, roll left, reverse gather, get up",
         "D1-rev face down, gather, roll, reverse gather, get up",
         "D1L-rev face down, gather, roll the other way, reverse gather, get up",
         "R0-rev face up, half roll right, reverse gather, get up",
         "L0-rev face up, half roll left, reverse gather, get up",
         "S1-rev sitting, lie back, roll right, reverse gather, get up",
         "F1-rev all fours, lie flat, gather, roll, reverse gather, get up",
         "R1 face up, roll to own right, get up", "L1 face up, roll to own left, get up",
         "D1 face down, gather, roll, get up", "R0 face up, half roll to own right, get up",
         "R1-lie face up, roll right, lie face down", "R1-out face up, roll right, roll out to the floor",
         "Dout face down at the ropes, gather, roll out to the floor",
         "Rout face up, half roll right, roll out to the floor")


def chain_report(name, pb):
    fr = pb.frames
    handoffs = []
    for i in range(1, len(fr)):
        if fr[i]["phase"] != fr[i - 1]["phase"]:
            handoffs.append({"from": fr[i - 1]["fid"], "from_sample": fr[i - 1]["sample"], "to": fr[i]["fid"],
                             "update": i, **c.pose_metrics(fr[i - 1]["joints"], fr[i]["joints"])})
    steps = [float(np.linalg.norm(fr[i]["joints"] - fr[i - 1]["joints"], axis=-1).mean() * 100) for i in range(1, len(fr))]
    pel = np.array([f["joints"][0] for f in fr])
    return {"plan": name, "updates": len(fr) - 1,
            "phases": [p["fid"] for p in plan(name)],
            "handoffs": handoffs,
            "pelvis_travel_m": r3(pel[-1] - pel[0]),
            "max_lateral_pelvis_m": round(float(np.abs(pel[:, 0] - pel[0, 0]).max()), 3),
            "pelvis_x_by_update_m": [round(float(x), 3) for x in pel[:, 0] - pel[0, 0]],
            "mean_joint_step_cm": {"median": round(float(np.median(steps)), 1), "max": round(float(max(steps)), 1)},
            "end_posture": c.posture(fr[-1]["joints"] - np.array([0, fr[-1]["surface"], 0])),
            "total_push_cm": round(sum(pb.pushes) * 100, 1)}


def chains():
    out = {}
    for name in PLANS:
        pb = Playback((0.0, 0.0), 0.0, c.MAT_Y).run(plan(name), transit=True)
        out[name] = chain_report(name, pb)
    # travel model comparison on the cycles: foot skate of the contact band per update for uniform vs contact
    comp = {"authored_m_per_360": round(authored_m_per_360(), 3), "authored_each_m_per_360": AUTHORED_RATE["each"]}
    for fid in (12139, 12140):
        sl = contact_slide(fid)
        for mode in ("calibrated", "uniform", "no_slip", "none"):
            t = cycle_travel(fid, mode)[:len(sl), 0]
            skate = np.abs(sl[:, 0] + t)
            comp[f"{fid} {mode}"] = {"total_travel_m": round(float(t.sum()), 3),
                                     "cm_per_update": [round(float(x) * 100, 2) for x in cycle_travel(fid, mode)[:, 0]],
                                     "torso_slide_cm_per_update_mean": round(float(skate.mean() * 100), 2),
                                     "torso_slide_cm_max": round(float(skate.max() * 100), 2)}
    for fid in (12135, 12137) + ROLL_OUT:
        sl = contact_slide(fid, upto=24 if fid in ROLL_OUT else None)
        comp[f"{fid} authored"] = {"torso_slide_cm_per_update_mean": round(float(np.abs(sl[:, 0]).mean() * 100), 2),
                                   "torso_slide_cm_max": round(float(np.abs(sl[:, 0]).max() * 100), 2)}
    return out, comp


# ----------------------------------------------------------------------------- 5. arena space
def ring_space():
    """Required pelvis distance from the rope on the roll side for each plan to run without a wall push, with the
    body axis parallel to that rope (roll straight at it), at the B2 ring (+Z rope at 2.30 m)."""
    walls = c.rope_walls()
    out = {}
    for name in PLANS:
        if "out" in name:
            continue
        # yaw so the roll travels toward +Z: the plans roll toward -X at yaw 0 (R) / +X (L); find by trial
        best = None
        for yaw in (-90.0, 90.0):
            pb = Playback((0.0, 0.0), yaw, c.MAT_Y).run(plan(name), transit=True)
            pel = np.array([f["joints"][0] for f in pb.frames])
            if pel[-1, 2] - pel[0, 2] > 0.05 or best is None:
                best = (yaw, pb)
        yaw, pb = best
        need = 0.0
        for f in pb.frames:
            cen, r = c.wall_sphere(f["joints"])
            need = max(need, (cen[1] - f["joints"][0, 2]) + r + (f["joints"][0, 2] - pb.frames[0]["joints"][0, 2]))
        back = 0.0
        for f in pb.frames[:1]:
            cen, r = c.wall_sphere(f["joints"])
            back = max(back, r - (cen[1] - f["joints"][0, 2]))
        # simulate at the closest legal start (lying pose just clear of the rope behind and in front)
        res = {"yaw_deg": yaw, "pelvis_to_rope_needed_m": round(need, 3),
               "pelvis_to_far_rope_needed_m": round(back, 3),
               "lateral_band_m (pelvis |z| allowed)": round(c.ROPE - need, 3)}
        sims = {}
        for gap in (0.8, 1.2, 1.6, round(need, 2)):
            z0 = c.ROPE - gap
            pbw = Playback((0.0, z0), yaw, c.MAT_Y, walls=walls).run(plan(name))
            pel = np.array([f["joints"][0] for f in pbw.frames])
            sims[f"start {gap:.2f} m from the rope"] = {
                "total_push_cm": round(sum(pbw.pushes) * 100, 1), "max_push_cm_per_update": round(max(pbw.pushes) * 100, 1),
                "travel_lost_m": round(float((pel[-1, 2] - pel[0, 2]) - (np.array([f["joints"][0] for f in pb.frames])[-1, 2]
                                                                           - pb.frames[0]["joints"][0, 2])), 3),
                "first_push_update": next((i for i, p in enumerate(pbw.pushes) if p > 1e-6), None)}
        res["simulated"] = sims
        out[name] = res
    # resting 49 push-out: pelvis distance from a rope a lying pose settles at (axis parallel to the rope)
    rest = {}
    for lie in (12520, 12521, 12877, 12878, 12202, 12227):
        P = c.joints(lie)[0]
        for yaw in (0.0, 90.0):
            W = c.rot_y(P, yaw)
            cen, r = c.wall_sphere(W)
            rest[f"{lie} yaw {int(yaw)}"] = {"radius_m": round(r, 3),
                                              "pelvis_min_from_rope_m": round(r - (cen[1] - W[0, 2]), 3)}
    out["lying_rest_clearance"] = rest
    return out


def rollout_geometry():
    """Where a roll-out (12141/12142) must start so its drop meets the visual platform edge (2.80 m) and the combat
    apron box outer edge (2.95 m); and what the lying wall sphere allows."""
    out = {}
    plat = c.ac.platform_extent()
    edge = plat["x_m"][1]
    for fid in ROLL_OUT:
        P = c.joints(fid)
        drop = int(np.argmax(P[:, 0, 1] < P[0, 0, 1] - 0.05))
        on = abs(float(P[drop - 1, 0, 0] - P[0, 0, 0]))
        at = abs(float(P[drop, 0, 0] - P[0, 0, 0]))
        lat = np.abs(P[:, :, 0] - P[0, 0, 0])
        # body half width beyond the pelvis toward the travel, while still on the mat
        reach = float(lat[drop - 1].max() - on)
        out[str(fid)] = {"drop_between_pelvis_travel_m": [round(on, 3), round(at, 3)],
                         "leading_reach_beyond_pelvis_at_drop_m": round(reach, 3),
                         "start_pelvis_from_centre_for_visual_edge_m": round(edge - (on + at) / 2, 3),
                         "start_pelvis_from_rope_for_visual_edge_m": round(c.ROPE - (edge - (on + at) / 2), 3),
                         "start_pelvis_from_centre_for_combat_apron_edge_m": round(c.APRON_OUT - (on + at) / 2, 3),
                         "lands_pelvis_from_centre_m (visual-edge start)": round(edge - (on + at) / 2 + abs(float(P[-1, 0, 0] - P[0, 0, 0])), 3)}
    out["visual_platform"] = plat
    out["ropes_side0"] = c.ac.rope_lines()
    return out


def pb_vertices(fr):
    """World skinned-mesh vertices of a Playback frame (the same placement as the Blender instances)."""
    b = pb_instance(fr, COL["roll"])
    return c.rot_y(c.mesh_frames(b["fid"])[b["s"]], b["yaw"]) + np.asarray(b["off"])


def rollout_sweep():
    """Roll-out (transit) start sweep toward the +Z ropes and a lateral landing sweep along side 0.

    Per start gap (pelvis distance from the rope plane at 2.30 m): the update where the pelvis leaves mat height,
    the pelvis position there against the visual platform edge (2.80 m), updates where the pelvis is still at mat
    height beyond the edge (hovering), the deepest vertex penetration into the platform volume after the drop
    (distance to its nearest face: the body falling through the edge), updates whose body crosses the bottom-rope plane above the rope's underside, and the landing pelvis.
    Lateral: per pelvis offset along the side, whether the body after the drop enters the c0 steps outline below
    0.60 m or a visual post cylinder."""
    edge = c.ac.platform_extent()["z_m"][1]
    rope = c.ac.rope_lines()["rope-north-bottom"]
    rope_under = rope["y_m"] - rope["thickness_m"] / 2
    posts = c.ac.post_cylinders()
    steps = [[(x / 100, z / 100) for x, z in poly] for poly in c.ac.sim_walls()["steps"]]
    plans = {"Dout": "Dout face down at the ropes, gather, roll out to the floor",
             "Rout": "Rout face up, half roll right, roll out to the floor"}

    def yaw_for(name, brg):
        return c.wrap(brg - roll_bearing(name))

    def run(name, start):
        pb = Playback(start, yaw_for(name, 0.0), c.MAT_Y).run(plan(name), transit=True)
        return pb.frames, [pb_vertices(f) for f in pb.frames]

    out = {"visual_edge_m": edge, "bottom_rope_underside_m": round(rope_under, 4),
           "bottom_rope_above_canvas_m": round(rope_under - c.MAT_Y, 4), "starts": {}, "lateral": {}}
    for key, name in plans.items():
        out_phase = next(i for i, p in enumerate(plan(name)) if p["fid"] in ROLL_OUT)
        rows = []
        for gap in np.round(np.arange(0.40, 1.61, 0.10), 2):
            frames, verts = run(name, (0.0, c.ROPE - gap))
            pel = np.array([f["joints"][0] for f in frames])
            first = next(i for i, f in enumerate(frames) if f["phase"] == out_phase)
            y_on = pel[first, 1]
            drop = next(i for i in range(first, len(frames)) if pel[i, 1] < y_on - 0.05)
            hover = [i for i in range(first, drop) if pel[i, 2] > edge + 0.10]
            deep = 0.0
            for V in verts[drop:]:
                # penetration into the platform volume: distance to its nearest face (top, side)
                d = np.minimum(np.minimum(c.MAT_Y - V[:, 1], edge - np.abs(V[:, 2])), edge - np.abs(V[:, 0]))
                deep = max(deep, float(d.max()))
            cut, over = [], 0.0
            for i, V in enumerate(verts):
                band = V[np.abs(V[:, 2] - c.ROPE) < 0.02, 1]
                if band.size and band.max() > rope_under:
                    cut.append(i)
                    over = max(over, float(band.max() - rope_under))
            rows.append({"gap_m": float(gap), "start_pelvis_z_m": round(c.ROPE - float(gap), 3),
                         "drop_update": drop, "pelvis_z_before_drop_m": round(float(pel[drop - 1, 2]), 3),
                         "pelvis_z_at_drop_m": round(float(pel[drop, 2]), 3),
                         "drop_minus_edge_m": round(float(pel[drop, 2]) - edge, 3),
                         "hover_updates": len(hover),
                         "platform_penetration_after_drop_cm": round(deep * 100, 1),
                         "bottom_rope_cut_updates": len(cut),
                         "bottom_rope_max_overlap_cm": round(over * 100, 1),
                         "landing_pelvis_z_m": round(float(pel[-1, 2]), 3)})
        ok = [r for r in rows if r["hover_updates"] == 0 and r["platform_penetration_after_drop_cm"] < 30.0]
        best = min(rows, key=lambda r: abs(r["drop_minus_edge_m"]))
        out["starts"][key] = {"plan": name, "rows": rows,
                              "edge_matched_gap_m": best["gap_m"],
                              "gaps_without_hover_and_under_10cm_penetration_m": [r["gap_m"] for r in ok]}
        lat = []
        gap = best["gap_m"]
        for along in np.round(np.arange(-2.20, 2.21, 0.20), 2):
            frames, verts = run(name, (float(along), c.ROPE - gap))
            after = np.concatenate(verts[next(i for i, f in enumerate(frames) if f["phase"] == out_phase):])
            low = after[after[:, 1] < 0.60]
            step_hits = int(sum(c.ac.inside_polygon((p[0], p[2]), poly) for poly in steps for p in low[::3]))
            post_hit = min(float(np.linalg.norm(after[:, [0, 2]] - np.array(pc["axis_xz_m"]), axis=1).min())
                           - pc["radius_m"] for pc in posts.values())
            xs = np.concatenate([V[:, 0] for V in verts])
            lat.append({"pelvis_along_m": float(along), "body_x_extent_m": [round(float(xs.min()), 3),
                                                                            round(float(xs.max()), 3)],
                        "step_vertices_below_0.60m": step_hits, "post_surface_clearance_m": round(post_hit, 3)})
        clear = [r["pelvis_along_m"] for r in lat if r["step_vertices_below_0.60m"] == 0
                 and r["post_surface_clearance_m"] > 0.0]
        out["lateral"][key] = {"gap_m": gap, "rows": lat,
                               "clear_pelvis_along_m": [min(clear), max(clear)] if clear else None}
    return out


# ----------------------------------------------------------------------------- 6. Blender inputs
COL = {"roll": (1.0, 0.45, 0.30, 1.0), "next": (0.30, 0.55, 1.0, 1.0), "ghost": (0.75, 0.75, 0.78, 1.0),
       "exit": (0.35, 0.75, 0.40, 1.0)}


def inst(fid, s, yaw, off, color):
    return {"fid": int(fid), "s": int(s), "yaw": float(yaw), "off": [float(x) for x in off], "color": list(color)}


def pb_instance(fr, color):
    """Instance of a Playback frame: clip sample drawn at (yaw, pos + extra + push, surface)."""
    W = c.rot_y(c.joints(fr["fid"])[fr["sample"]], fr["yaw"])
    off = fr["joints"][0] - W[0]
    # vertices follow the drawn pelvis: the instance offset maps clip sample -> drawn joints exactly
    return inst(fr["fid"], fr["sample"], fr["yaw"], off, color)


ROLL_CLIPS = (12135, 12137, 12139, 12140) + ROLL_OUT


def roll_bearing(name):
    """World bearing (yaw 0) of the pelvis travel over the plan's rolling phases."""
    ph = plan(name)
    last = max(i for i, p in enumerate(ph) if p["fid"] in ROLL_CLIPS)
    pb = Playback((0.0, 0.0), 0.0, 0.0).run(ph[:last + 1], transit=True)
    t = pb.frames[-1]["joints"][0] - pb.frames[0]["joints"][0]
    return c.bearing(t)


def rest_gap(name, yaw):
    """Pelvis distance from a rope ahead at which the plan's first pose rests against it (wallSphere radius minus
    the centre's lead over the pelvis toward the roll)."""
    ph = plan(name)
    P = c.rot_y(c.joints(ph[0]["fid"])[0], yaw)
    cen, r = c.wall_sphere(P)
    d = np.array([math.sin(math.radians(roll_bearing(name) + yaw)), math.cos(math.radians(roll_bearing(name) + yaw))])
    return r + float((cen - P[0, [0, 2]]) @ d)


def scenarios():
    """BVH scenarios in the ring/floor/apron: engine-corrected paths (wall push on) unless a transit."""
    walls = c.rope_walls()
    sw = c.ac.sim_walls()
    fwalls = [((w["a"][0] / 100, w["a"][1] / 100), (w["b"][0] / 100, w["b"][1] / 100), tuple(w["normal"]))
              for w in sw["walls"]]
    posts = [np.array(p) / 100 for p in sw["posts"]]
    R1 = "R1-rev face up, roll right, reverse gather, get up"
    R0 = "R0-rev face up, half roll right, reverse gather, get up"
    DOUT = "Dout face down at the ropes, gather, roll out to the floor"
    ROUT = "Rout face up, half roll right, roll out to the floor"

    def yaw_for(name, bearing):
        return c.wrap(bearing - roll_bearing(name))

    ring = dict(surface=c.MAT_Y, walls=walls)
    floor = dict(surface=0.0, walls=fwalls, posts=posts, floor=True)
    y_r1_n = yaw_for(R1, 0.0)
    gap_rest = rest_gap(R1, y_r1_n)
    gap_out = rest_gap(DOUT, yaw_for(DOUT, 0.0))
    sc = {
        "A ring centre, R1 toward the +Z rope": dict(plan=R1, start=(0.0, 0.0), bearing=0.0, **ring),
        "B ring, resting against the +Z rope, R1 at it": dict(plan=R1, start=(0.0, c.ROPE - gap_rest), bearing=0.0, **ring),
        "C ring, resting against the +Z rope, R1 away": dict(plan=R1, start=(0.0, c.ROPE - gap_rest), bearing=180.0, **ring),
        "D ring, 1.30 m from the +Z rope, R0 at it": dict(plan=R0, start=(0.0, c.ROPE - 1.30), bearing=0.0, **ring),
        "E ring corner, 0.80 m from both ropes, R1 at the +Z rope": dict(plan=R1, start=(c.ROPE - 0.95, c.ROPE - 0.80),
                                                                         bearing=0.0, **ring),
        "F roll-out (transit): face down resting at the +Z ropes, 12136 -> 12142": dict(
            plan=DOUT, start=(0.0, c.ROPE - gap_out), bearing=0.0, transit=True, surface=c.MAT_Y),
        "G roll-out (transit): face up 1.20 m from the +Z ropes, 12135 -> 12141": dict(
            plan=ROUT, start=(0.0, c.ROPE - 1.20), bearing=0.0, transit=True, surface=c.MAT_Y),
        "H roll-out (transit) 1.60 m along side 0 toward the c0 steps": dict(
            plan=DOUT, start=(1.60, c.ROPE - gap_out), bearing=0.0, transit=True, surface=c.MAT_Y),
        "I floor, 0.80 m from the skirt, R1 at it": dict(plan=R1, start=(0.0, -(c.SKIRT + 0.80)), bearing=0.0, **floor),
        "J floor, beside the c0 steps, R1 at them": dict(plan=R1, start=(4.45, 3.00), bearing=-90.0, **floor),
        "K floor, 0.80 m from the side barricade, R1 at it": dict(plan=R1, start=(5.30 - 0.80, 0.0), bearing=90.0,
                                                                  **floor),
        "L apron, lying along side 0, R0 outward (no apron wall)": dict(plan=R0, start=(0.0, 2.62), bearing=0.0,
                                                                         transit=True, surface=c.MAT_Y),
    }
    out, meta = {}, {}
    for key, s_ in sc.items():
        yaw = yaw_for(s_["plan"], s_["bearing"])
        pb = Playback(s_["start"], yaw, s_["surface"], walls=s_.get("walls"), posts=s_.get("posts"),
                      floor=s_.get("floor", False)).run(plan(s_["plan"]), transit=s_.get("transit", False))
        frames = pb.frames
        pel = np.array([f["joints"][0] for f in frames])
        clear = []
        for f in frames:
            cen, r = c.wall_sphere(f["joints"])
            clear.append(min((c.ROPE - abs(cen[0])) - r, (c.ROPE - abs(cen[1])) - r))
        out[key] = [pb_instance(f, COL["roll"]) for f in frames]
        meta[key] = {"plan": s_["plan"], "start_pelvis_m": [round(float(x), 3) for x in s_["start"]],
                     "roll_bearing_deg": s_["bearing"], "yaw_deg": round(yaw, 1),
                     "transit": bool(s_.get("transit", False)), "updates": len(frames) - 1,
                     "total_push_cm": round(sum(pb.pushes) * 100, 1),
                     "max_push_cm": round(max(pb.pushes or [0.0]) * 100, 1),
                     "first_push_update": next((i for i, p_ in enumerate(pb.pushes) if p_ > 1e-6), None),
                     "pelvis_travel_m": r3(pel[-1] - pel[0]),
                     "pelvis_end_m": r3(pel[-1]),
                     "surface_m": s_["surface"],
                     "ring_wall_sphere_min_clearance_m": round(float(min(clear)), 3)}
    meta["_rest_gaps_m"] = {"R1 face up": round(gap_rest, 3), "Dout face down": round(gap_out, 3)}
    return out, meta


def render_rows(seam_res):
    """Contact-sheet rows as instance lists per tile."""
    rows = {"family": [], "chains": [], "seams": []}
    # 1. family: side (along the body axis) and top views at 5 samples, plus a top ghost of all samples
    for fid in CLIPS:
        P = c.joints(fid)
        n = len(P)
        picks = sorted({int(round(x)) for x in np.linspace(0, n - 1, 5)})
        tiles = [{"title": f"s{s}", "view": "axis", "bodies": [inst(fid, s, 0.0, (0, 0, 0), COL["roll"])]} for s in picks]
        tiles.append({"title": "top: all samples", "view": "top",
                      "bodies": [inst(fid, s, 0.0, (0, 0, 0), COL["ghost"] if s not in (0, n - 1) else
                                      (COL["roll"] if s == 0 else COL["next"])) for s in range(0, n, 2)] +
                      [inst(fid, n - 1, 0.0, (0, 0, 0), COL["next"])]})
        rows["family"].append({"id": f"fam{fid}", "clip": fid, "tiles": tiles})
    # 2. chains: up to 9 key updates per plan, 3/4 view (roll-outs: along the body axis, so the lateral travel and
    # the 0.9 m drop read directly); transit playback at the ring centre
    for name in PLANS:
        out = "roll out" in name
        view = "axis" if out else "three_quarter"
        # roll-outs start on the mat (0.90 m) and end on the floor (0); in-ring chains are drawn on y = 0
        pb = Playback((0.0, 0.0), 0.0, c.MAT_Y if out else 0.0).run(plan(name), transit=True)
        fr = pb.frames
        starts = [i for i, f in enumerate(fr) if f["sample"] == 0]
        if out:
            drop = [i for i, f in enumerate(fr) if f["fid"] in ROLL_OUT and f["sample"] in (14, 28, 34, 40)]
            keys = sorted(set(starts + drop + [len(fr) - 1]))
        else:
            keys = sorted(set(starts + [len(fr) - 1] +
                              [(a + b) // 2 for a, b in zip(starts, starts[1:] + [len(fr) - 1])]))
        tiles = []
        for i in keys[:9]:
            f = fr[i]
            tiles.append({"title": f"u{i} {f['fid']} s{f['sample']}", "view": view,
                          "bodies": [pb_instance(f, COL["roll"])]})
        rows["chains"].append({"id": f"chain{len(rows['chains'])}", "plan": name, "tiles": tiles,
                               "trail": [pb_instance(fr[i], COL["ghost"]) for i in range(0, len(fr), 3)]})
    # 3. seams: outgoing last drawn (orange) vs incoming frame 0 (blue), as-is and turned; axis + top views
    picks = [("links", 12135, 12139), ("links", 12135, 12140), ("links", 12136, 12139), ("links", 12139, 12139),
             ("links", 12139, 12141), ("exits", 12139, 12158), ("exits", 12139, 12245), ("exits", 12139, 12878),
             ("exits", 12135, 12158), ("rollout_exits", 12141, 12877), ("rollout_exits", 12141, 12153)]
    for group, a, b in picks:
        h = next(x for x in seam_res[group] if x["from"] == a and x["to"] == b and x.get("to_sample", 0) == 0)
        A, B = c.joints(a), c.joints(b)
        fa = h["from_sample"]
        y_shift = -c.MAT_Y if group == "rollout_exits" else 0.0
        rm = a in (12135, 12137, 12141, 12142)
        shift = (A[fa, 0] - A[0, 0]) if rm else np.zeros(3)
        asis_off = (float(shift[0]), y_shift, float(shift[2]))
        turn = h["turned"]["turn_deg"]
        pb0 = c.rot_y(B[0, 0], turn)
        turn_off = (float(A[fa, 0, 0] - pb0[0]), y_shift, float(A[fa, 0, 2] - pb0[2]))
        tiles = []
        for view in ("axis", "top"):
            tiles.append({"title": f"as-is {view}", "view": view,
                          "bodies": [inst(a, fa, 0.0, (0, 0, 0), COL["roll"]), inst(b, 0, 0.0, asis_off, COL["next"])]})
        for view in ("axis", "top"):
            tiles.append({"title": f"turn {turn:+.0f} {view}", "view": view,
                          "bodies": [inst(a, fa, 0.0, (0, 0, 0), COL["roll"]), inst(b, 0, turn, turn_off, COL["next"])]})
        rows["seams"].append({"id": f"seam{a}-{b}", "from": a, "to": b, "group": group,
                              "as_is": h["as_is"], "turned": h["turned"], "tiles": tiles})
    return rows


def export_inputs(work, scen, rows):
    used = set()
    for lst in scen.values():
        used |= {i["fid"] for i in lst}
    for grp in rows.values():
        for r in grp:
            for t in r["tiles"]:
                used |= {b["fid"] for b in t["bodies"]}
            used |= {b["fid"] for b in r.get("trail", [])}
    arrays = {}
    for fid in sorted(used):
        arrays[f"v{fid}"] = c.mesh_frames(fid).astype(np.float32)
        arrays[f"tris{fid}"] = c.mesh_tris(fid)
    props = c.ac.ring_props()
    groups = {}
    for name, m in props.items():
        arrays[f"prop_{name}"] = m["verts"].astype(np.float32)
        arrays[f"proptris_{name}"] = m["tris"].astype(np.int32)
        groups[name] = m["group"]
    # floor obstacles as vertical slabs from the combat floor walls (heights from nm-ring-geometry.csv)
    sw = c.ac.sim_walls()
    slabs = {"skirt": [], "steps": [], "barricade": [], "announceTable": []}
    height = {"skirt": 0.90, "steps": 0.60, "barricade": 1.00, "announceTable": 1.00}
    for w in sw["walls"]:
        a, b, n = np.array(w["a"]) / 100, np.array(w["b"]) / 100, np.array(w["normal"])
        h = height[w["piece"]]
        t = 0.04
        q = [a, b, b - n * t, a - n * t]
        base = len(slabs[w["piece"]]) * 8
        slabs[w["piece"]].append((q, h, base))
    for piece, items in slabs.items():
        V, T = [], []
        for q, h, _ in items:
            b0 = len(V)
            for y in (0.0, h):
                for p in q:
                    V.append([p[0], y, p[1]])
            for f in ((0, 1, 2), (0, 2, 3), (4, 6, 5), (4, 7, 6), (0, 4, 5), (0, 5, 1), (1, 5, 6), (1, 6, 2),
                      (2, 6, 7), (2, 7, 3), (3, 7, 4), (3, 4, 0)):
                T.append([b0 + f[0], b0 + f[1], b0 + f[2]])
        arrays[f"floor_{piece}"] = np.asarray(V, np.float32)
        arrays[f"floortris_{piece}"] = np.asarray(T, np.int32)
    np.savez_compressed(work / "inputs.npz", **arrays)
    return {"clips": sorted(used), "prop_groups": groups, "floor_pieces": list(slabs)}


def main():
    work = Path(sys.argv[1])
    scan = json.loads((work / "scan.json").read_text())
    motion = {str(f): clip_motion(f) for f in CLIPS + (12158, 12245, 12153, 12521, 12878, 12520, 12877)}
    rates = roll_rates(motion)
    seam_res = seams()
    entry = lying_entry_seams()
    ch, travel_cmp = chains()
    space = ring_space()
    rog = rollout_geometry()
    sweep = rollout_sweep()
    scen, scen_meta = scenarios()
    rows = render_rows(seam_res)
    inputs = export_inputs(work, scen, rows)
    result = {"identities": identities(scan), "motion": motion, "roll_rates": rates, "seams": seam_res,
              "lying_entry": entry, "chains": ch, "travel_model_comparison": travel_cmp, "ring_space": space,
              "rollout_geometry": rog, "rollout_sweep": sweep, "scenarios": scen_meta}
    c.dump(result, work / "measure.json")
    c.dump({"scenarios": scen, "scenario_meta": scen_meta, "rows": rows, "inputs": inputs,
            "mat_y": c.MAT_Y}, work / "prepare.json")
    print("measure: clips", len(CLIPS), "| plans", len(ch), "| scenarios", len(scen),
          "| render rows", {k: len(v) for k, v in rows.items()})
    for k, v in rates.items():
        print("  rate", k, v)
    for k, v in ch.items():
        print("  chain", k, [(h["from"], h["to"], h["mean_cm"], h["max_cm"]) for h in v["handoffs"]],
              "travel", v["pelvis_travel_m"])
    for k, v in travel_cmp.items():
        print("  travel", k, v)


if __name__ == "__main__":
    main()
