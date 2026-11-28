"""Headless audit + retarget verification for the skinned combat renderer packet; writes analysis.json.

    python3 -I docs/characters/skinned-renderer-rig-packet/scripts/audit.py \
        [--blender <blender-study.json>] [--babylon <babylon-results.json>] [--lighting <lighting.json>]
        [--fixture-dir <dir>]

* Rest-pose / scale / facing / skin / material audit of all 23 character GLBs and the animation-GLB rig.
* Retarget verification of packet §4 (forms W and L) against two counter-examples, on every review clip,
  at headings 0/90/180/275 and an off-origin position, for steve_austin and aki_man (+ roster spot checks).
* Alignment metrics (foot-to-surface y, pelvis delta, joint error, vertex deviation) and three scale
  policies; tick-interpolation artefacts.
* `--fixture-dir` writes numpy-skinned vertices for `babylon_check.mjs --fixture`.
* `--blender` / `--babylon` / `--lighting` embed the Blender 5.0.1 study, the Babylon NullEngine results
  (`babylon_runs.py`) and the Chromium/WebGL lighting statistics (`babylon_lighting.mjs` + `build_lighting_sheet.py`).
Pure numpy; reads only repository files; about 1 minute.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import rig_tools as rt  # noqa: E402

PACKET = Path(__file__).resolve().parents[1]
OUT = PACKET / "analysis.json"
UNIT = 0.01                       # skeleton-exact policy: 1 model unit = 1 game unit = 1 cm
HEADINGS = (0.0, 90.0, 180.0, 275.0)
OFFSET = (0.37, 0.0, -0.23)       # arbitrary off-origin body position used with every heading
SPOT = ("aki_man", "steve_austin", "andre_the_giant", "chris_jericho", "chyna")
SOLO = {11737: "standing (movement style 0)", 11752: "walk forward", 11839: "run", 12877: "lying on the mat",
        12092: "perched on the turnbuckle"}
# (label, actor file, receiver file, placement x, z, yaw) -- approved catalog placements
PAIRS = (
    ("strike counter part 1 (P1)", 15020, 15021, -0.10, 0.80, 180.0),
    ("strike counter hold (P2)", 15022, 15023, 0.28, -0.55, 180.0),
    ("front lock-up", 11905, 11906, 0.0, 0.74, 180.0),
    ("back lock-up", 11909, 11910, 0.0, 0.70, 0.0),
    ("corner front lock-up", 11913, 11914, 0.0, 0.70, 180.0),
    ("apron lock-up kind 8", 11921, 11922, 0.0, 0.73, 180.0),
    ("pin approach 1", 12256, 12257, 0.0, 0.96, 0.0),
    ("grab counter 108/109", 11858, 11859, 0.0, 0.62, 180.0),
)
FEET = (rt.J("left-foot"), rt.J("right-foot"))
CHANNEL_JOINTS = tuple(rt.J(n) for n in ("pelvis", "lower-abdomen", "upper-body", "left-upper-arm", "right-upper-arm",
                                         "left-upper-leg", "right-upper-leg"))


def r(x, nd=4):
    return None if x is None else round(float(x), nd)


def review_files():
    out = dict(SOLO)
    for label, a, t, *_ in PAIRS:
        out.setdefault(a, f"{label}: actor")
        out.setdefault(t, f"{label}: receiver")
    return out


# ----------------------------------------------------------------------------- rest-pose audit

def materials(m: rt.Model) -> dict:
    g = m.g
    mats = g.get("materials", [])
    pbr = [x.get("pbrMetallicRoughness", {}) for x in mats]
    wrap = {10497: "REPEAT", 33648: "MIRRORED_REPEAT", 33071: "CLAMP_TO_EDGE"}
    filt = {9728: "NEAREST", 9729: "LINEAR", 9984: "NEAREST_MIPMAP_NEAREST", 9987: "LINEAR_MIPMAP_LINEAR"}
    return {
        "count": len(mats),
        "alpha_modes": sorted({x.get("alphaMode", "OPAQUE") for x in mats}),
        "alpha_cutoffs": sorted({x.get("alphaCutoff", 0.5) for x in mats if x.get("alphaMode") == "MASK"}),
        "double_sided": all(x.get("doubleSided", False) for x in mats),
        "metallic": sorted({p.get("metallicFactor", 1.0) for p in pbr}),
        "roughness": sorted({p.get("roughnessFactor", 1.0) for p in pbr}),
        "base_color_factor": sorted({tuple(p.get("baseColorFactor", (1, 1, 1, 1))) for p in pbr}),
        "base_color_textures": sum("baseColorTexture" in p for p in pbr),
        "other_maps": sorted({k for x in mats for k in x if k.endswith("Texture")} |
                             {k for p in pbr for k in p if k.endswith("Texture") and k != "baseColorTexture"}),
        "emissive": any(any(x.get("emissiveFactor", (0, 0, 0))) for x in mats),
        "images": len(g.get("images", [])),
        "image_types": sorted({i.get("mimeType", "?") for i in g.get("images", [])}),
        "samplers": [{"mag": filt.get(s.get("magFilter")), "min": filt.get(s.get("minFilter")),
                      "wrapS": wrap.get(s.get("wrapS", 10497)), "wrapT": wrap.get(s.get("wrapT", 10497))}
                     for s in g.get("samplers", [])],
        "vertex_colors": "COLOR_0" in m.attributes,
        "extensions": g.get("extensionsUsed", []),
        "animations": len(g.get("animations", [])),
    }


def anim_rig() -> dict:
    c = rt.decode_clip(rt.path_of(11737))
    mesh = c["mesh"]
    bind = np.linalg.inv(mesh["ibm"])
    J = bind[:, :3, 3]
    v = mesh["pos"]
    vb = mesh["jnt"][:, 0]
    toes = v[np.isin(vb, FEET)].mean(0) - J[list(FEET)].mean(0)
    return {
        "file": "assets/animations/" + c["path"], "root_node": "steve-austin-armature (identity)",
        "metres_per_unit": UNIT, "root_scale": 1.0, "root_yaw_deg": 0.0, "native_facing": "+Z" if toes[2] > 0 else "-Z",
        "rest_rotations": "identity on every joint", "rigid_weights": bool(np.all((mesh["wts"] > 0).sum(1) == 1)),
        "vertices": int(len(v)), "triangles": int(len(mesh["tris"])),
        "height_m": r(v[:, 1].max() - v[:, 1].min()), "mesh_min_y_m": r(v[:, 1].min()), "mesh_max_y_m": r(v[:, 1].max()),
        "width_m": r(v[:, 0].max() - v[:, 0].min()),
        "pelvis_rest_y_m": r(J[0, 1]), "foot_joint_rest_y_m": r(J[FEET[0], 1]), "head_joint_rest_y_m": r(J[rt.J("head"), 1]),
        "pelvis_above_mesh_bottom_m": r(J[0, 1] - v[:, 1].min()),
        "segment_lengths_m": {rt.joints()[j]: r(np.linalg.norm(c["rest_t"][j]), 4) for j in range(1, 19)},
        "per_bone_vertices": np.bincount(vb, minlength=19).tolist(),
    }


def rest_shape_nn(m: rt.Model) -> dict:
    """Per-bone symmetric nearest-vertex distance between the normalized model bind mesh and the animation
    GLB's rest mesh (both feet-down, facing +Z, skeleton-exact). 0 == the same body."""
    c = rt.decode_clip(rt.path_of(11737))
    W = m.wrapper(UNIT)
    vm = (W @ np.c_[m.pos, np.ones(len(m.pos))].T).T[:, :3]
    # move pelvis to the animation rig's 0.98 m
    vm[:, 1] += 0.98 - (W @ np.r_[m.joint_world_rest()[0], 1])[1]
    va, vb = c["mesh"]["pos"], c["mesh"]["jnt"][:, 0]
    out = {}
    for j in range(19):
        A, B = vm[m.vbone == j], va[vb == j]
        if len(A) == 0 or len(B) == 0:
            out[rt.MODEL_BONES[j]] = None
            continue
        d = np.linalg.norm(A[:, None] - B[None], axis=2)
        out[rt.MODEL_BONES[j]] = r(max(d.min(1).max(), d.min(0).max()), 4)
    return out


def model_row(m: rt.Model, austin: rt.Model, spot: bool) -> dict:
    s = m.root_scale()
    J = m.joint_world_rest()
    v = m.pos
    toes = v[np.isin(m.vbone, FEET)].mean(0) - J[list(FEET)].mean(0)
    k = UNIT / s
    seg = {}
    for j in range(1, 19):
        t = np.asarray(m.nodes[m.jnode[j]].get("translation", (0, 0, 0)), float)
        seg[rt.MODEL_BONES[j]] = {"units": r(np.linalg.norm(t), 3), "authored_m": r(np.linalg.norm(t) * s, 4),
                                  "normalized_m": r(np.linalg.norm(t) * UNIT, 4)}
    same_rig = None
    if m.path != austin.path:
        same_rig = {
            "joint_trs_max_abs_diff": r(max(np.abs(m.rest_local[a] - austin.rest_local[b]).max()
                                            for a, b in zip(m.jnode, austin.jnode)), 9),
            "ibm_max_abs_diff": r(np.abs(m.ibm - austin.ibm).max(), 9),
            "root_trs_equal": m.root_trs["rotation"] == austin.root_trs["rotation"] and m.root_trs["scale"] == austin.root_trs["scale"],
        }
    B = m.bind_rotations()
    row = {
        "file": str(m.path.relative_to(rt.REPO)), "root_node": m.root_trs,
        "root_scale": s, "root_yaw_deg": r(m.facing_yaw(), 6), "native_facing": "+Z" if toes[2] > 0 else "-Z",
        "scale_vs_animation_rig": r(s / UNIT, 6), "normalization": {"wrapper_yaw_deg": r(-m.facing_yaw(), 6), "wrapper_scale": r(k, 9)},
        "rigid_weights": m.rigid, "vertices": int(len(v)), "triangles": int(len(m.tris)),
        "zero_vertex_bones": [rt.MODEL_BONES[j] for j in range(19) if not np.any(m.vbone == j)],
        "ibm_vs_node_rest_max_abs": r(m.ibm_consistency(), 9),
        "authored": {"height_m": r(v[:, 1].max() - v[:, 1].min()), "mesh_min_y_m": r(v[:, 1].min()), "mesh_max_y_m": r(v[:, 1].max()),
                     "width_m": r(v[:, 0].max() - v[:, 0].min()), "pelvis_y_m": r(J[0, 1]), "foot_joint_y_m": r(J[FEET[0], 1]),
                     "head_joint_y_m": r(J[rt.J("head"), 1]), "pelvis_above_mesh_bottom_m": r(J[0, 1] - v[:, 1].min())},
        "normalized": {"height_m": r((v[:, 1].max() - v[:, 1].min()) * k), "pelvis_above_mesh_bottom_m": r((J[0, 1] - v[:, 1].min()) * k),
                       "foot_joint_above_mesh_bottom_m": r((J[FEET[0], 1] - v[:, 1].min()) * k),
                       "width_m": r((v[:, 0].max() - v[:, 0].min()) * k)},
        "bind_rotation_x180_joints": [rt.MODEL_BONES[j] for j in range(19) if rt.axis_angle(B[j])[1] > 90],
        "bind_rotation_max_dev_from_table_deg": r(max(float(rt.qangle_deg(B[j], [1, 0, 0, 0] if rt.axis_angle(B[j])[1] > 90 else [0, 0, 0, 1]))
                                                     for j in range(19)), 6),
        "joint_node_scale_max_dev": r(np.abs(m.rest_scales() - 1).max(), 9),
        "same_rig_as_steve_austin": same_rig,
        "materials": materials(m),
    }
    if spot:
        row["segment_lengths"] = seg
        row["per_bone_vertices"] = np.bincount(m.vbone, minlength=19).tolist()
        row["rest_shape_nn_vs_animation_mesh_m"] = rest_shape_nn(m)
        # skeleton shape after normalization vs animation rig (pelvis-relative)
        W = m.wrapper(UNIT)
        Jn = (W @ np.c_[J, np.ones(19)].T).T[:, :3]
        Ja = np.linalg.inv(rt.decode_clip(rt.path_of(11737))["mesh"]["ibm"])[:, :3, 3]
        row["normalized_skeleton_vs_animation_rig_max_m"] = r(np.abs((Jn - Jn[0]) - (Ja - Ja[0])).max(), 9)
    return row


# ----------------------------------------------------------------------------- retarget verification

def expected_vertices(m: rt.Model, P, Q):
    """Rigid ground truth: move each bone's normalized bind vertices by the animation bone's delta from rest
    (the animation rig's rest rotation is identity). Independent of B_c and of the model's IBMs."""
    W = m.wrapper(UNIT)
    vb = (W @ np.c_[m.pos, np.ones(len(m.pos))].T).T[:, :3]
    Jr = (W @ np.c_[m.joint_world_rest(), np.ones(19)].T).T[:, :3]
    return rt.qrot(Q[m.vbone], vb - Jr[m.vbone]) + P[m.vbone]


def per_bone_nn(a, ab, b, bb):
    worst = 0.0
    for j in range(19):
        A, B = a[ab == j], b[bb == j]
        if len(A) and len(B):
            d = np.linalg.norm(A[:, None] - B[None], axis=2)
            worst = max(worst, d.min(1).max(), d.min(0).max())
    return worst


def anim_mesh_sim(clip, f, position, yaw, root_motion=False):
    va = rt.clip_mesh(clip, min(f, clip["samples"] - 1))
    if root_motion:
        d = clip["P"][min(f, clip["samples"] - 1), 0] - clip["P"][0, 0]
        va[:, 0] -= d[0]
        va[:, 2] -= d[2]
    return rt.qrot(rt.qyaw(yaw), va) + np.asarray(position, float)


def verify_clip(m: rt.Model, fid: int, frames=None, mesh_compare=True) -> dict:
    clip = rt.decode_clip(rt.path_of(fid))
    W = m.wrapper(UNIT)
    frames = range(clip["samples"]) if frames is None else frames
    acc = {k: 0.0 for k in ("W_joint_m", "L_joint_m", "W_vs_L_vertex_m", "W_vs_rigid_truth_vertex_m", "part_rotation_deg",
                            "closed_form_vs_rigid_truth_vertex_m",
                            "naive_rename_joint_m", "naive_rename_vertex_m", "naive_channels_joint_m",
                            "naive_channels_vertex_m", "rotation_only_joint_m", "rotation_only_vertex_m",
                            "vs_animation_mesh_per_bone_nn_m", "foot_y_vs_animation_m", "min_y_vs_animation_m")}
    acc["naive_rename_max_min_y_m"] = -9.0
    B = m.bind_rotations()
    animb = clip["mesh"]["jnt"][:, 0]
    for yaw in HEADINGS:
        for f in frames:
            P, Q = rt.sim_pose(clip, f, OFFSET, yaw, root_motion=True)
            jw = m.pose_world(rt.retarget_world(m, P, Q, UNIT), W)
            jl = m.pose_world(rt.retarget_local(m, clip, f, UNIT, OFFSET, yaw, True), W)
            vw, vl = m.skin(jw), m.skin(jl)
            truth = expected_vertices(m, P, Q)
            acc["W_joint_m"] = max(acc["W_joint_m"], np.linalg.norm(jw[:, :3, 3] - P, axis=1).max())
            acc["L_joint_m"] = max(acc["L_joint_m"], np.linalg.norm(jl[:, :3, 3] - P, axis=1).max())
            acc["W_vs_L_vertex_m"] = max(acc["W_vs_L_vertex_m"], np.linalg.norm(vw - vl, axis=1).max())
            acc["W_vs_rigid_truth_vertex_m"] = max(acc["W_vs_rigid_truth_vertex_m"], np.linalg.norm(vw - truth, axis=1).max())
            vcf = m.skin(m.pose_world(rt.retarget_closed_form(clip, f, UNIT, OFFSET, yaw, True), W))
            acc["closed_form_vs_rigid_truth_vertex_m"] = max(acc["closed_form_vs_rigid_truth_vertex_m"], np.linalg.norm(vcf - truth, axis=1).max())
            for j in range(19):
                R = jw[j, :3, :3] / np.linalg.norm(jw[j, :3, 0])
                acc["part_rotation_deg"] = max(acc["part_rotation_deg"], float(rt.qangle_deg(rt.qmul(rt.m2q(R), rt.qconj(B[j])), Q[j])))
            for key, fn in (("naive_rename", rt.retarget_naive_rename), ("naive_channels", rt.retarget_naive),
                            ("rotation_only", rt.retarget_rotation_only)):
                jx = m.pose_world(fn(m, clip, f, UNIT, OFFSET, yaw, True), W)
                vx = m.skin(jx)
                acc[f"{key}_joint_m"] = max(acc[f"{key}_joint_m"], np.linalg.norm(jx[:, :3, 3] - P, axis=1).max())
                acc[f"{key}_vertex_m"] = max(acc[f"{key}_vertex_m"], np.linalg.norm(vx - truth, axis=1).max())
                if key == "naive_rename":
                    acc["naive_rename_max_min_y_m"] = max(acc["naive_rename_max_min_y_m"], vx[:, 1].min())
            if mesh_compare and yaw == HEADINGS[0]:
                va = anim_mesh_sim(clip, f, OFFSET, yaw, True)
                foot_c = vw[np.isin(m.vbone, FEET), 1].min()
                foot_a = va[np.isin(animb, FEET), 1].min()
                acc["foot_y_vs_animation_m"] = max(acc["foot_y_vs_animation_m"], abs(foot_c - foot_a))
                acc["min_y_vs_animation_m"] = max(acc["min_y_vs_animation_m"], abs(vw[:, 1].min() - va[:, 1].min()))
                if f % 3 == 0:
                    acc["vs_animation_mesh_per_bone_nn_m"] = max(acc["vs_animation_mesh_per_bone_nn_m"],
                                                                 per_bone_nn(vw, m.vbone, va, animb))
    out = {k: r(v, 7) for k, v in acc.items()}
    out["samples"] = clip["samples"]
    return out


# ----------------------------------------------------------------------------- alignment + policies

def policy_pose(m: rt.Model, clip, f, policy, position=(0, 0, 0), yaw=0.0):
    """Joint world matrices for a scale policy. skeleton_exact: §4 (unit 0.01). authored_sim_pelvis: the model
    keeps its authored size, the pelvis follows the simulation pelvis. authored_uniform: the whole pose is
    scaled by s_authored / 0.01 about the body root (feet stay on the mat, reach and contact grow)."""
    s = m.root_scale()
    if policy == "skeleton_exact":
        W = m.wrapper(UNIT)
        return m.pose_world(rt.retarget_local(m, clip, f, UNIT, position, yaw), W)
    W = m.wrapper(s)
    loc = rt.retarget_local(m, clip, f, UNIT, position, yaw)   # child channels in model units (cm)
    Pw, _ = rt.sim_pose(clip, f, position, yaw)
    if policy == "authored_sim_pelvis":
        loc[0] = (Pw[0] / s, loc[0][1])
    elif policy == "authored_uniform":
        loc[0] = ((np.asarray(position, float) / s) + (Pw[0] - np.asarray(position, float)) / UNIT, loc[0][1])
    return m.pose_world(loc, W)


def alignment(m: rt.Model, fid: int) -> dict:
    clip = rt.decode_clip(rt.path_of(fid))
    animb = clip["mesh"]["jnt"][:, 0]
    rows = {}
    for policy in ("skeleton_exact", "authored_sim_pelvis", "authored_uniform"):
        foot, low, pel, joint = [], [], [], []
        for f in range(clip["samples"]):
            jw = policy_pose(m, clip, f, policy)
            v = m.skin(jw)
            va = anim_mesh_sim(clip, f, (0, 0, 0), 0.0)
            P, _ = rt.sim_pose(clip, f)
            foot.append(v[np.isin(m.vbone, FEET), 1].min() - va[np.isin(animb, FEET), 1].min())
            low.append(v[:, 1].min() - va[:, 1].min())
            pel.append(np.linalg.norm(jw[0, :3, 3] - P[0]))
            joint.append(np.linalg.norm(jw[:, :3, 3] - P, axis=1).max())
        foot, low = np.array(foot), np.array(low)
        rows[policy] = {"foot_y_error_m": {"min": r(foot.min()), "max": r(foot.max()), "max_abs": r(np.abs(foot).max())},
                        "lowest_vertex_y_error_m": {"min": r(low.min()), "max": r(low.max())},
                        "pelvis_delta_m_max": r(max(pel)), "joint_error_m_max": r(max(joint))}
    va0 = anim_mesh_sim(clip, 0, (0, 0, 0), 0.0)
    rows["animation_mesh"] = {"lowest_vertex_y_m_range": [r(min(anim_mesh_sim(clip, f, (0, 0, 0), 0)[:, 1].min() for f in range(clip["samples"]))),
                                                          r(max(anim_mesh_sim(clip, f, (0, 0, 0), 0)[:, 1].min() for f in range(clip["samples"])))],
                              "foot_min_y_frame0_m": r(va0[np.isin(animb, FEET), 1].min())}
    return rows


def interpolation(m: rt.Model, fid: int) -> dict:
    """Half-tick (alpha 0.5) rendering: form W with lerped positions + slerped world rotations versus form L
    with slerped local rotations. Bone-length change of the 12 joints without translation channels."""
    clip = rt.decode_clip(rt.path_of(fid))
    W = m.wrapper(UNIT)
    par = rt.parents()
    worst_len, worst_vert = 0.0, 0.0
    for f in range(clip["samples"] - 1):
        P0, Q0 = rt.sim_pose(clip, f)
        P1, Q1 = rt.sim_pose(clip, f + 1)
        P = (P0 + P1) / 2
        Q = np.array([slerp(Q0[j], Q1[j], 0.5) for j in range(19)])
        for j in range(19):
            if j in CHANNEL_JOINTS:
                continue
            L = np.linalg.norm(P[j] - P[par[j]])
            worst_len = max(worst_len, abs(L - np.linalg.norm(clip["rest_t"][j])))
        vw = m.skin(m.pose_world(rt.retarget_world(m, P, Q, UNIT), W))
        # form L at alpha 0.5: slerp local rotations, lerp local channels, pelvis world from lerp/slerp
        B = m.bind_rotations()
        loc = {}
        for j in range(19):
            p = par[j]
            if p < 0:
                loc[j] = (P[0] / UNIT, rt.qmul(Q[0], B[0]))
            else:
                t = (clip["t"][f, j] + clip["t"][f + 1, j]) / 2
                q = slerp(clip["q"][f, j], clip["q"][f + 1, j], 0.5)
                loc[j] = (rt.qrot(rt.qconj(B[p]), t) / UNIT, rt.qmul(rt.qmul(rt.qconj(B[p]), q), B[j]))
        vl = m.skin(m.pose_world(loc, W))
        worst_vert = max(worst_vert, np.linalg.norm(vw - vl, axis=1).max())
    return {"W_lerp_bone_length_change_mm_max": r(worst_len * 1000, 3), "W_vs_L_half_tick_vertex_mm_max": r(worst_vert * 1000, 3)}


def slerp(a, b, t):
    a, b = rt.qnorm(a), rt.qnorm(b)
    d = float(np.dot(a, b))
    if d < 0:
        b, d = -b, -d
    if d > 0.9995:
        return rt.qnorm(a + t * (b - a))
    th = math.acos(d)
    return (math.sin((1 - t) * th) * a + math.sin(t * th) * b) / math.sin(th)


def fixture(m: rt.Model, rel: str, frames, yaw=37.0, pos=(0.3, 0.0, -0.2)) -> dict:
    clip = rt.decode_clip(rel)
    W = m.wrapper(UNIT)
    out = {}
    for f in frames:
        P, Q = rt.sim_pose(clip, f, pos, yaw, root_motion=False)
        out[str(f)] = np.round(m.skin(m.pose_world(rt.retarget_world(m, P, Q, UNIT), W)), 7).tolist()
    return {"model": str(m.path.relative_to(rt.REPO)), "clip": rel, "yaw": yaw, "position": list(pos), "frames": out}


# ----------------------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--blender")
    ap.add_argument("--babylon")
    ap.add_argument("--lighting")
    ap.add_argument("--fixture-dir")
    a = ap.parse_args()
    austin = rt.Model(rt.MODELS / "steve_austin.glb")
    models = {p.stem: rt.Model(p) for p in sorted(rt.MODELS.glob("*.glb"))}
    if a.fixture_dir:
        d = Path(a.fixture_dir)
        d.mkdir(parents=True, exist_ok=True)
        walk = rt.path_of(11752)
        for name in ("steve_austin", "aki_man"):
            (d / f"{name}_walk.json").write_text(json.dumps(fixture(models[name], walk, (0, 6, 12, 18, 24))))
        print("fixtures written to", d)
    analysis = {
        "generated_by": "docs/characters/skinned-renderer-rig-packet/scripts/audit.py",
        "conventions": {"units": "metres unless named; game units = cm", "axes": "glTF/engine: +Y up, right-handed, clips face +Z",
                        "quaternion": "[x, y, z, w], Hamilton product a*b applies b first (clips.ts multiply, Babylon multiplyToRef)",
                        "unit_policy_recommended_m_per_model_unit": UNIT, "headings_deg": HEADINGS, "off_origin_position_m": OFFSET},
        "animation_rig": anim_rig(),
        "models": {name: model_row(m, austin, name in SPOT) for name, m in models.items()},
    }
    files = review_files()
    ver = {}
    for name in ("steve_austin", "aki_man"):
        ver[name] = {}
        for fid, label in files.items():
            ver[name][str(fid)] = {"label": label, **verify_clip(models[name], fid)}
            print("verify", name, fid, ver[name][str(fid)]["W_vs_rigid_truth_vertex_m"], flush=True)
    for name in ("andre_the_giant", "chris_jericho", "chyna"):
        ver[name] = {str(fid): {"label": files[fid], **verify_clip(models[name], fid, frames=range(0, 40, 4))}
                     for fid in (11752, 15021, 11906)}
    analysis["retarget_verification"] = ver
    al = {}
    for name in ("steve_austin", "aki_man"):
        al[name] = {str(fid): {"label": label, **alignment(models[name], fid)} for fid, label in files.items()}
    analysis["alignment"] = al
    analysis["interpolation"] = {name: {str(fid): interpolation(models[name], fid) for fid in files}
                                 for name in ("steve_austin", "aki_man")}
    analysis["hit_radii_cm"] = hit_radii_section(models)
    analysis["channel_survey"] = channel_survey()
    analysis["model_summary"] = summary(analysis)
    if a.babylon:
        analysis["babylon"] = json.loads(Path(a.babylon).read_text())
    if a.lighting:
        light = json.loads(Path(a.lighting).read_text())
        for v in light.get("setups", {}).values():
            v["file"] = Path(v["file"]).name
        analysis.setdefault("babylon", {})["lighting"] = light
    if a.blender:
        analysis["blender"] = json.loads(Path(a.blender).read_text())
    OUT.write_text(json.dumps(analysis, indent=1) + "\n")
    print("wrote", OUT)


def joint_hit_radius(joint: int, extent: float) -> float:
    """src/game/combat/strikeGeometry.ts jointHitRadius (joint is 1-based)."""
    k = 2.6 if joint == 1 else 1.5 if joint in (2, 5, 15) else 1.25 if joint == 3 else 1 if joint == 4 else 3 if joint in (11, 16) else 2
    return 0.5 * k * extent


def hit_radii(pos, vbone, scale=1.0) -> list:
    """src/data/combat/hitRadii.ts numericHitRadii on bind-pose world vertices (game units), optionally scaled."""
    out = []
    for j in range(19):
        v = pos[vbone == j] * 100 * scale
        ext = 0.0 if len(v) == 0 else max(v[:, 0].max() - v[:, 0].min(), v[:, 2].max() - v[:, 2].min())
        out.append(round(joint_hit_radius(j + 1, ext), 2))
    return out


def hit_radii_section(models) -> dict:
    c = rt.decode_clip(rt.path_of(11737))
    anim = hit_radii(c["mesh"]["pos"], c["mesh"]["jnt"][:, 0])
    out = {"animation_mesh": anim, "joints": list(rt.MODEL_BONES)}
    for name in SPOT:
        m = models[name]
        auth = hit_radii(m.pos, m.vbone)
        norm = hit_radii(m.pos, m.vbone, UNIT / m.root_scale())
        out[name] = {"authored": auth, "skeleton_exact": norm,
                     "authored_over_animation_mean": r(np.mean([a / b for a, b in zip(auth, anim) if b]), 3),
                     "skeleton_exact_over_animation_mean": r(np.mean([a / b for a, b in zip(norm, anim) if b]), 3)}
    return out


def channel_survey() -> dict:
    """Every animation GLB: which nodes carry channels, and how far the non-pelvis translation channels move
    from the rest offsets (why rotation-only retargeting is not enough)."""
    stats, worst, files = {}, {}, 0
    for p in sorted(rt.ANIM.rglob("*.glb")):
        g, binary = rt.read_glb(p)
        files += 1
        nodes, an = g["nodes"], g["animations"][0]
        for ch in an["channels"]:
            name, path = nodes[ch["target"]["node"]]["name"], ch["target"]["path"]
            key = f"{name}.{path}"
            s = stats.setdefault(key, {"files": 0, "max_dev_from_rest_m": 0.0})
            s["files"] += 1
            if path == "translation" and name != "pelvis":
                v = rt.accessor(g, binary, an["samplers"][ch["sampler"]]["output"])
                d = float(np.linalg.norm(v - np.asarray(nodes[ch["target"]["node"]].get("translation", (0, 0, 0))), axis=1).max())
                if d > s["max_dev_from_rest_m"]:
                    s["max_dev_from_rest_m"], worst[key] = d, str(p.relative_to(rt.ANIM))
    for k, s in stats.items():
        s["max_dev_from_rest_m"] = r(s["max_dev_from_rest_m"], 4)
        if k in worst:
            s["worst_file"] = worst[k]
    return {"animation_glbs": files, "channels": stats}


def summary(analysis) -> list:
    rows = []
    for name, m in analysis["models"].items():
        rows.append({"model": name, "root_yaw_deg": m["root_yaw_deg"], "root_scale": round(m["root_scale"], 9),
                     "native_facing": m["native_facing"], "authored_height_m": m["authored"]["height_m"],
                     "normalized_height_m": m["normalized"]["height_m"], "rigid": m["rigid_weights"],
                     "same_rig_as_austin": None if m["same_rig_as_steve_austin"] is None else
                     (m["same_rig_as_steve_austin"]["joint_trs_max_abs_diff"] < 1e-5 and m["same_rig_as_steve_austin"]["ibm_max_abs_diff"] < 1e-5)})
    return rows


if __name__ == "__main__":
    main()
