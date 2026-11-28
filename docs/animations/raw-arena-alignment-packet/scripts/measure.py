"""RAW is WAR arena / ring landmark audit, candidate wrapper transforms, residuals and character contacts.

    python3 -B measure.py <sim_fixtures.json> [<out analysis.json>] [--babylon=<babylon_probe.json>]

* Decodes every GLB `loadArena(scene, raw)` loads (ring, both step placements, floor, barricade, outer, RAW
  stage, lit ceiling) exactly (pure numpy; glTF space = Babylon right-handed world space).
* Builds the candidate runtime wrappers (sim metres = M · glTF metres; no GLB is changed) and evaluates every
  landmark against the simulation geometry of src/data/combat/movement.ts / nm-ring-geometry.csv.
* Skins steve_austin.glb and the rebuilt aki_man.glb with the approved Form L pipeline (0.01 m/unit) from the
  real simulation poses recorded by sim_fixtures.probe.ts, and measures sole / ledge / turnbuckle / floor /
  barricade contact for every candidate.
Writes analysis.json (default: ../analysis.json). Reads only.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from arena_tools import (CEILING, HERE, REPO, RING, STEPS, STEPS_PLACEMENTS, Glb, apply, load, load_steps, r,
                         similarity, trs, yaw_matrix)
from rig_tools import MODELS, Model, joints, parents, qconj, qmul, qrot

FLOOR = "assets/environments/arenas/shared/models/floor/arena_floor.glb"
BARRICADE = "assets/environments/arenas/shared/models/barricade/barricade.glb"
OUTER = "assets/environments/arenas/shared/models/outer/arena_outer.glb"
STAGE = "assets/environments/arenas/shared/models/stage/raw_stage.glb"
UNIT = 0.01  # METRES_PER_GAME_UNIT

# ----------------------------------------------------------------------------- simulation geometry (metres)
SIM = {
    "floor_y": 0.0, "canvas_y": 0.90, "rope": 2.30, "rope_band_y": [0.90, 2.20], "apron_track": 2.65,
    "apron_box": [2.35, 2.95], "apron_track_limit": 1.78, "skirt": 2.80, "post": 2.80, "corner": 2.30,
    "barricade_side_x": 5.30, "barricade_side_z": [-6.15, 4.55], "barricade_entrance_z": 5.30,
    "aisle_half_width": 1.40, "aisle_end_z": 8.00, "barricade_far_z": -6.90, "table_front_z": -5.30,
    "table_half_width": 1.13, "barricade_band_y": [0.0, 1.0],
    "steps_c0": [[2.19, 2.80], [3.15, 3.78], [3.78, 3.15], [2.80, 2.19]],
}


def polygon_centroid(p):
    p = np.asarray(p, float)
    x, z = p[:, 0], p[:, 1]
    x1, z1 = np.roll(x, -1), np.roll(z, -1)
    a = x * z1 - x1 * z
    area = a.sum() / 2
    return np.array([((x + x1) * a).sum() / (6 * area), ((z + z1) * a).sum() / (6 * area)]), abs(area)


# ----------------------------------------------------------------------------- GLB landmarks (glTF space)

def ring_landmarks(ring: Glb) -> dict:
    canvas = ring.part("canvas")
    lo, hi = canvas.bounds
    ropes = {}
    for side in ("north", "south", "east", "west"):
        for level in ("bottom", "middle", "top"):
            p = ring.part(f"rope-{side}-{level}")
            a, b = p.bounds
            axis = 2 if side in ("north", "south") else 0  # the coordinate that is constant along the rope
            along = 0 if axis == 2 else 2
            ropes[f"{side}-{level}"] = {
                "line": float((a[axis] + b[axis]) / 2), "axis": "z" if axis == 2 else "x",
                "y": float((a[1] + b[1]) / 2), "radius": float((b[1] - a[1]) / 2),
                "along": [float(a[along]), float(b[along])]}
    x_lines = [ropes["west-top"]["line"], ropes["east-top"]["line"]]
    z_lines = [ropes["north-top"]["line"], ropes["south-top"]["line"]]
    rope_center = np.array([sum(x_lines) / 2, sum(z_lines) / 2])
    posts = {}
    for c in ("nw", "ne", "sw", "se"):
        a, b = ring.part(f"ring-post-{c}").bounds
        posts[c] = {"center": r([(a[0] + b[0]) / 2, (a[2] + b[2]) / 2], 5), "y": r([a[1], b[1]], 5),
                    "radius": round(float((b[0] - a[0]) / 2), 5)}
    pads = {}
    for c in ("nw", "ne", "sw", "se"):
        for level in ("bottom", "middle", "top"):
            a, b = ring.part(f"turnbuckle-pad-{c}-{level}").bounds
            pads[f"{c}-{level}"] = {"min": r(a, 5), "max": r(b, 5), "center": r((a + b) / 2, 5)}
    # The *-bottom pad meshes also carry each corner's vertical connector; use the top pad for the perch.
    skirt_bottom = min(ring.part(f"apron-{s}").bounds[0][1] for s in ("north", "south", "east", "west"))
    return {
        "canvas": {"y": float(hi[1]), "x": r([lo[0], hi[0]], 5), "z": r([lo[2], hi[2]], 5),
                   "center": r([(lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2], 5),
                   "half_span": r([(hi[0] - lo[0]) / 2, (hi[2] - lo[2]) / 2], 5), "is_single_quad": len(canvas.triangles) == 2},
        "skirt": {"bottom_y": float(skirt_bottom), "top_y": float(hi[1]), "height": float(hi[1] - skirt_bottom),
                  "planes": {"x_max (glTF +x, 'apron-east')": float(hi[0]), "x_min ('apron-west')": float(lo[0]),
                             "z_max ('apron-south')": float(hi[2]), "z_min ('apron-north')": float(lo[2])}},
        "rope_center": r(rope_center, 5),
        "rope_half_span": r([(x_lines[0] - x_lines[1]) / 2, (z_lines[0] - z_lines[1]) / 2], 5),
        "rope_heights_y": {lv: ropes[f"north-{lv}"]["y"] for lv in ("bottom", "middle", "top")},
        "rope_heights_above_canvas": {lv: round(ropes[f"north-{lv}"]["y"] - float(hi[1]), 5) for lv in ("bottom", "middle", "top")},
        "ropes": ropes, "posts": posts, "turnbuckle_pads": pads,
        "apron_ledge_width_outside_ropes": {
            "+x": round(float(hi[0] - x_lines[0]), 5), "-x": round(float(x_lines[1] - lo[0]), 5),
            "+z": round(float(hi[2] - z_lines[0]), 5), "-z": round(float(z_lines[1] - lo[2]), 5)},
        "canvas_center_minus_rope_center": r(np.array([(lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2]) - rope_center, 5),
        "bounds": {"min": r(ring.bounds[0], 5), "max": r(ring.bounds[1], 5)},
    }


def barricade_landmarks(b: Glb) -> dict:
    v = b.parts[0].vertices
    ys = np.unique(np.round(v[:, 1], 4))
    return {
        "inner_faces": {
            "side_x": [-6.36, 6.36], "side_z_extent": [-5.475, 5.565],
            "far_z": -6.315, "far_x_extent": [-5.52, 5.52],
            "entrance_z": 6.405, "entrance_x_extent_each_side": [1.68, 5.52],
            "aisle_x": [-1.672, 1.688], "aisle_z_extent": [6.405, 9.41],
            "chamfer_entrance": [[6.36, 5.565], [5.52, 6.405]], "chamfer_far": [[6.36, -5.475], [5.52, -6.315]],
        },
        "outer_faces": {"side_x": [-6.56, 6.56], "far_z": -6.515, "entrance_z": 6.605},
        "thickness": 0.2, "y_levels": r(ys, 4), "top_y": [1.375, 1.45], "bottom_y": [-0.025, 0.0],
        "note": "Read from the face list (scripts: measure.py `barricade_faces`); node scale (-1,-1,-1) flips the "
                "winding, so the GLB face normals point away from the ring.",
        "bounds": {"min": r(b.bounds[0], 5), "max": r(b.bounds[1], 5)},
    }


def barricade_faces(b: Glb) -> list:
    p = b.parts[0]
    n, c, a = p.face_normals(), p.face_centroids(), p.face_areas()
    out = []
    for i in np.argsort(-a):
        if a[i] < 0.5:
            continue
        t = p.vertices[p.triangles[i]]
        out.append({"area": round(float(a[i]), 3), "normal_from_winding": r(n[i], 3),
                    "x": r([t[:, 0].min(), t[:, 0].max()], 4), "y": r([t[:, 1].min(), t[:, 1].max()], 4),
                    "z": r([t[:, 2].min(), t[:, 2].max()], 4)})
    return out


def steps_landmarks(steps: list[Glb]) -> list:
    out = []
    for placement, g in zip(STEPS_PLACEMENTS, steps):
        v = g.parts[0].vertices
        top = v[v[:, 1] > 1.2]
        low = v[(v[:, 1] < 0.4) & (v[:, 1] > 0.2)]
        hull = v[:, [0, 2]]
        out.append({"corner_name_in_code": placement["corner"], "position": placement["position"],
                    "quaternion": placement["quaternion"],
                    "bounds": {"min": r(v.min(0), 4), "max": r(v.max(0), 4)},
                    "footprint_center": r((hull.min(0) + hull.max(0)) / 2, 4),
                    "high_end_center": r(top[:, [0, 2]].mean(0), 4), "low_step_center": r(low[:, [0, 2]].mean(0), 4),
                    "top_y": float(v[:, 1].max()), "base_y": float(v[:, 1].min()),
                    "quadrant": f"({'+' if hull.mean(0)[0] > 0 else '-'}x, {'+' if hull.mean(0)[1] > 0 else '-'}z)"})
    return out


def part_table(g: Glb) -> list:
    rows = []
    for p in g.parts:
        lo, hi = p.bounds
        rows.append({"name": p.name, "material": p.material, "min": r(lo, 4), "max": r(hi, 4),
                     "vertices": len(p.vertices), "triangles": len(p.triangles)})
    return rows


# ----------------------------------------------------------------------------- candidate wrappers

RING_PLATFORM = ("canvas", "apron-north", "apron-south", "apron-east", "apron-west")



def ring_group(name: str) -> str:
    """Which runtime wrapper a ring mesh (a top-level node under __root__) is parented to."""
    if name in RING_PLATFORM:
        return "ring_platform"
    if name.startswith(("turnbuckle", "ring-post")):
        return "ring_turnbuckles"
    if name.startswith(("rope-north", "rope-south")):
        return "ring_ropes_x"   # constant z, the rope runs along x
    if name.startswith(("rope-east", "rope-west")):
        return "ring_ropes_z"   # constant x, the rope runs along z
    raise KeyError(name)


RING_GROUPS = ("ring_platform", "ring_turnbuckles", "ring_ropes_x", "ring_ropes_z")


def candidates(L: dict) -> dict:
    rc = np.array(L["ring"]["rope_center"])
    cc = np.array(L["ring"]["canvas"]["center"])
    cy = L["ring"]["canvas"]["y"]
    floor_y = L["floor"]["y"]
    rope_hs = L["ring"]["rope_half_span"][0]
    canvas_hs = L["ring"]["canvas"]["half_span"][0]
    skirt_h = L["ring"]["skirt"]["height"]
    pad_inner = min(abs(v) for c in ("nw", "ne", "sw", "se") for v in
                    (np.array(L["ring"]["turnbuckle_pads"][f"{c}-top"]["min"])[[0, 2]] - rc).tolist() +
                    (np.array(L["ring"]["turnbuckle_pads"][f"{c}-top"]["max"])[[0, 2]] - rc).tolist())
    s = {
        "rope": SIM["rope"] / rope_hs,                       # rope lines -> ±2.30
        "canvas_265": SIM["apron_track"] / canvas_hs,        # canvas edge -> ±2.65 (as briefed)
        "skirt": SIM["skirt"] / canvas_hs,                   # canvas edge / skirt -> ±2.80
        "env": SIM["barricade_side_x"] / L["barricade"]["inner_faces"]["side_x"][1],  # side barricades -> ±5.30
        "steps": SIM["canvas_y"] / max(st["top_y"] for st in L["steps"]),             # steps top -> 0.90
        "platform_y_full_skirt": SIM["canvas_y"] / skirt_h,  # whole skirt between floor and canvas
        "turnbuckles": SIM["rope"] / pad_inner,              # top pads' inner faces on the rope lines
        "post_exact": SIM["post"] / float(np.mean([np.mean(np.abs(np.array(p["center"]) - rc)) for p in L["ring"]["posts"].values()])),
    }

    def ring_wrapper(sx, center, sy=None, sz=None):
        """Scale about `center` (glTF xz), canvas plane -> 0.90 m, centre -> sim origin."""
        sy = sx if sy is None else sy
        sz = sx if sz is None else sz
        m = np.diag([sx, sy, sz, 1.0])
        m[:3, 3] = [-sx * center[0], SIM["canvas_y"] - sy * cy, -sz * center[1]]
        return m

    def env_wrapper(k):
        m = np.diag([k, k, k, 1.0])
        m[:3, 3] = [0, -k * floor_y, 0]
        return m

    def steps_nodes(k):
        """`ring-steps` node TRS (replaces RING_STEPS_PLACEMENTS in a match scene): base on the floor, high end toward
        the ring corner, footprint centred on the sim step quad at c0 and its mirror c2."""
        centroid, _ = polygon_centroid(np.array(SIM["steps_c0"]))
        authored = load(STEPS)
        P = steps_local(authored)
        node_q = authored.gltf["nodes"][0]["rotation"]
        nodes = []
        for corner, sign, psi in (("c0", 1, 45.0), ("c2", -1, 225.0)):
            q = yaw_quat(psi, node_q)
            v = apply(trs((0, 0, 0), q, (k, k, k)), P)
            fpc = (v[:, [0, 2]].min(0) + v[:, [0, 2]].max(0)) / 2
            t = [sign * centroid[0] - fpc[0], -float(v[:, 1].min()), sign * centroid[1] - fpc[1]]
            nodes.append({"corner": corner, "matrix": trs(t, q, (k, k, k)), "position": r(t, 6), "quaternion": r(q, 8),
                          "scaling": [round(k, 6)] * 3, "yaw_about_y_deg": psi})
        return nodes

    out = {}
    for key, k, center, label in (
            ("A1", s["rope"], rc, "single uniform wrapper for every part: ropes -> ±2.30 m, canvas -> 0.90 m"),
            ("A2", s["canvas_265"], cc, "single uniform wrapper: canvas edge -> ±2.65 m (apron track), canvas -> 0.90 m"),
            ("A3", s["env"], rc, "single uniform wrapper: side barricades -> ±5.30 m, canvas -> 0.90 m")):
        m = ring_wrapper(k, center)
        out[key] = {"label": label, "scales": {"uniform": k},
                    "groups": {g: m for g in RING_GROUPS + ("environment",)}, "steps": m}
    split = {"ring_platform": ring_wrapper(s["skirt"], cc), "environment": env_wrapper(s["env"])}
    out["B1"] = {
        "label": "split: ring platform (canvas + skirt) -> skirt ±2.80 m; ring structure (ropes, pads, posts) uniform -> "
                 "ropes ±2.30 m; environment -> barricades ±5.30 m with the floor on y = 0; steps fitted to the sim c0/c2 quads",
        "scales": {"ring_platform": s["skirt"], "ring_structure": s["rope"], "environment": s["env"], "steps": s["steps"]},
        "groups": {**split, **{g: ring_wrapper(s["rope"], rc) for g in RING_GROUPS[1:]}},
        "steps": steps_nodes(s["steps"]),
    }
    k_tb, k_rope = s["turnbuckles"], s["rope"]
    out["B2"] = {
        "label": f"split, fitted ring: as B1, but turnbuckles + posts uniform {k_tb:.6f} (top pads' inner faces on the rope "
                 f"lines), ropes scaled {k_tb:.6f} along their length and in y and {k_rope:.6f} across (rope lines ±2.30 m)",
        "scales": {"ring_platform": s["skirt"], "ring_turnbuckles": k_tb, "ring_ropes_along_and_y": k_tb, "ring_ropes_across": k_rope,
                   "environment": s["env"], "steps": s["steps"]},
        "groups": {**split, "ring_turnbuckles": ring_wrapper(k_tb, rc),
                   "ring_ropes_x": ring_wrapper(k_tb, rc, k_tb, k_rope),
                   "ring_ropes_z": ring_wrapper(k_rope, rc, k_tb, k_tb)},
        "steps": steps_nodes(s["steps"]),
    }
    platform_full = ring_wrapper(s["skirt"], cc, s["platform_y_full_skirt"])
    return {"candidates": out, "s": s, "ring_wrapper": ring_wrapper, "platform_full_skirt": platform_full}


def steps_local(authored: Glb) -> np.ndarray:
    """The steps mesh POSITION data (node-local), recovered from the authored world vertices."""
    return apply(np.linalg.inv(authored.node_world[0]), authored.parts[0].vertices)


def yaw_quat(psi_deg, node_q):
    half = math.radians(psi_deg) / 2
    return qmul(np.array([0, math.sin(half), 0, math.cos(half)]), np.asarray(node_q, float))


# ----------------------------------------------------------------------------- characters (Form L from sim channels)

def form_l(model: Model, frame: dict) -> np.ndarray:
    """Exactly CombatCharacterRig.applyPose at alpha = 1: pelvis = pose[0] (units), pelvis rot = pelvisRotation ⊗ B(0),
    children: t = rotate(B(p)^-1, translation_m) / 0.01 / S(p), q = B(p)^-1 ⊗ q ⊗ B(j). Returns skinned vertices (m)."""
    B = model.bind_rotations()
    S = model.rest_scales()
    par = parents()
    ch = frame["channels"]
    out = {}
    for j in range(19):
        p = par[j]
        if p < 0:
            out[j] = (np.asarray(frame["pose"][0], float), qmul(np.asarray(ch["pelvisRotation"], float), B[j]))
        else:
            t = np.asarray(ch["translations"][j], float)
            out[j] = (qrot(qconj(B[p]), t) / UNIT / S[p], qmul(qmul(qconj(B[p]), np.asarray(ch["rotations"][j], float)), B[j]))
    W = model.pose_world(out, model.wrapper(UNIT))
    return model.skin(W), W


FOOT_BONES = ("left-foot", "right-foot", "left-lower-leg", "right-lower-leg")


def character_frames(models: dict, fixtures: dict, keys: list[str], step: int = 1) -> dict:
    out = {}
    names = joints()
    foot_j = [names.index(n) for n in ("left-foot", "right-foot")]
    for key in keys:
        frames = fixtures[key]["frames"][::step]
        rows = {}
        for mname, model in models.items():
            verts, jerr, feet = [], 0.0, []
            for f in frames:
                v, W = form_l(model, f)
                jerr = max(jerr, float(np.abs(W[:, :3, 3] - np.asarray(f["pose"]) * UNIT).max()))
                verts.append(v)
                feet.append(np.isin(model.vbone, foot_j))
            rows[mname] = {"vertices": verts, "max_joint_error_m": jerr, "foot_mask": feet[0], "vbone": model.vbone}
        out[key] = {"frames": frames, "models": rows}
    return out


# ----------------------------------------------------------------------------- evaluation

def mapped(m, pts):
    return apply(m, pts)


def trs_of(m: np.ndarray) -> dict:
    """Decompose T · R_y · S (S diagonal, positive) into Babylon TransformNode fields."""
    lin = m[:3, :3]
    sx, sy, sz = np.linalg.norm(lin[:, 0]), np.linalg.norm(lin[:, 1]), np.linalg.norm(lin[:, 2])
    R = lin / np.array([sx, sy, sz])
    yaw = math.degrees(math.atan2(R[0, 2], R[0, 0]))
    return {"position": r(m[:3, 3], 6), "scaling": r([sx, sy, sz], 6), "yaw_deg": round(yaw, 6),
            "rotationQuaternion_xyzw": r([0, math.sin(math.radians(yaw) / 2), 0, math.cos(math.radians(yaw) / 2)], 8)}


def box(m, lo, hi):
    a, b = apply(m, [lo, hi])
    return np.minimum(a, b), np.maximum(a, b)


def babylon_summary(path: Path) -> dict:
    """Trimmed babylon_probe.json (RH/LH audit, candidate scene, camera frames, lighting statistics)."""
    b = json.loads(path.read_text())
    audit = {}
    for side in ("rightHanded", "leftHanded"):
        a = b["audit"][side]
        audit[side] = {k: a[k] for k in ("roots", "meshCounts", "warnings", "billboardCards", "arcRotateCameras", "glowLayer", "groupBounds")}
        audit[side]["billboardCards"] = a["billboardCards"][:3]
        audit[side]["landmarkMeshes"] = [m for m in a["meshes"] if m["name"] in
                                         ("canvas", "ring-post-nw", "ring-steps", "ringside_barricade", "floor_ringside", "ramp", "center_screen", "glow_01", "beam_1")]
    audit["comparison"] = b["audit"]["comparison"]
    return {"babylon": b["babylon"], "browser": b["browser"], "candidate": b["candidate"], "pageErrors": b["errors"],
            "failedRequests": b.get("failedRequests"), "audit": audit, "candidateScene": {k: v for k, v in b["build"].items() if k != "warnings"},
            "frames": b["frames"], "lighting_hardcam_default": b["lighting"], "lighting_closeup": b["lightingCloseUp"],
            "landmarkScene": {"counts": b["landmarkBuild"]["counts"], "crashFrame": b["landmarkBuild"]["crashFrame"]}}


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--babylon=")]
    babylon = next((Path(a.split("=", 1)[1]) for a in sys.argv[1:] if a.startswith("--babylon=")), None)
    sim_path = Path(args[0])
    out_path = Path(args[1]) if len(args) > 1 else HERE.parent / "analysis.json"
    sim = json.loads(sim_path.read_text())
    fixtures = sim["fixtures"]

    ring = load(RING)
    steps = load_steps()
    floor, barricade, outer, stage, ceiling = (load(p) for p in (FLOOR, BARRICADE, OUTER, STAGE, CEILING))
    L = {
        "ring": ring_landmarks(ring),
        "floor": {"y": float(floor.bounds[1][1]), "x": r([floor.bounds[0][0], floor.bounds[1][0]], 4),
                  "z": r([floor.bounds[0][2], floor.bounds[1][2]], 4), "parts": part_table(floor)},
        "barricade": barricade_landmarks(barricade),
        "steps": steps_landmarks(steps),
        "steps_authored_node": load(STEPS).gltf["nodes"][0],
        "outer": {"bounds": {"min": r(outer.bounds[0], 4), "max": r(outer.bounds[1], 4)}, "parts": part_table(outer)},
        "stage": {"bounds": {"min": r(stage.bounds[0], 4), "max": r(stage.bounds[1], 4)}, "parts": part_table(stage)},
        "ceiling": {"bounds": {"min": r(ceiling.bounds[0], 4), "max": r(ceiling.bounds[1], 4)},
                    "glow_cards": len(ceiling.named("glow_")), "beam_cards": len(ceiling.named("beam_")),
                    "beam_min_y": round(float(min(p.bounds[0][1] for p in ceiling.named("beam_"))), 4),
                    "glow_y": r([min(p.bounds[0][1] for p in ceiling.named("glow_")), max(p.bounds[1][1] for p in ceiling.named("glow_"))], 4),
                    "parts": [row for row in part_table(ceiling) if not row["name"].startswith(("glow_", "beam_"))]},
        "ring_mesh_groups": {p.name: ring_group(p.name) for p in ring.parts},
    }
    C = candidates(L)
    cands, s = C["candidates"], C["s"]
    rl = L["ring"]
    rc = np.array(rl["rope_center"])
    cy = rl["canvas"]["y"]
    bf = L["barricade"]["inner_faces"]
    rope_r = rl["ropes"]["north-top"]["radius"]

    def rope_point(side, level="top"):
        rope = rl["ropes"][f"{side}-{level}"]
        p = [rc[0], rope["y"], rc[1]]
        p[0 if rope["axis"] == "x" else 2] = rope["line"]
        return p

    rope_side = {"+x": "west", "-x": "east", "+z": "north", "-z": "south"}

    def landmarks(c) -> list:
        G = c["groups"]
        rows = []

        def add(name, group, p, axis, target, note=None):
            q = apply(G[group], [p])[0]
            val = float(np.mean(np.abs(q[[0, 2]]))) if axis == "diag" else float(q[axis])
            rows.append({"landmark": name, "group": group, "sim_target_m": target, "mapped_m": round(val, 4),
                         "error_cm": None if target is None else round((val - target) * 100, 2), **({"note": note} if note else {})})

        cv = rl["canvas"]
        add("canvas top y", "ring_platform", [cv["center"][0], cy, cv["center"][1]], 1, SIM["canvas_y"])
        for side, axis, sign, edge in (("+x", 0, 1, cv["x"][1]), ("-x", 0, -1, cv["x"][0]), ("+z", 2, 1, cv["z"][1]), ("-z", 2, -1, cv["z"][0])):
            p = [rc[0], cy, rc[1]]
            p[axis] = edge
            add(f"canvas edge / skirt {side}", "ring_platform", p, axis, sign * SIM["skirt"])
        add("skirt bottom y", "ring_platform", [rc[0], rl["skirt"]["bottom_y"], cv["z"][1]], 1, SIM["floor_y"],
            "below the floor is hidden; > 0 would leave a gap")
        for side, name in rope_side.items():
            group = "ring_ropes_x" if name in ("north", "south") else "ring_ropes_z"
            add(f"rope line {side}", group, rope_point(name), 0 if side[1] == "x" else 2, (1 if side[0] == "+" else -1) * SIM["rope"])
        for lv in ("bottom", "middle", "top"):
            add(f"{lv} rope centre y", "ring_ropes_x", rope_point("north", lv), 1,
                2.13 if lv == "top" else None, "target: 11745 apron hands / 12092 perch soles (≈2.12–2.14 m)" if lv == "top" else None)
        for cname, post in rl["posts"].items():
            add(f"post {cname} centre (|x|,|z| mean)", "ring_turnbuckles", [post["center"][0], post["y"][1], post["center"][1]], "diag", SIM["post"])
        add("post top y", "ring_turnbuckles", [rl["posts"]["nw"]["center"][0], rl["posts"]["nw"]["y"][1], rl["posts"]["nw"]["center"][1]], 1, None)
        for cname in ("nw", "ne", "sw", "se"):
            pad = rl["turnbuckle_pads"][f"{cname}-top"]
            add(f"top pad {cname} centre (|x|,|z| mean)", "ring_turnbuckles", pad["center"], "diag", None)
        pad = rl["turnbuckle_pads"]["nw-top"]
        add("top pad top y", "ring_turnbuckles", [pad["center"][0], pad["max"][1], pad["center"][2]], 1, None)
        add("top pad inner face (per axis)", "ring_turnbuckles", [pad["min"][0], pad["center"][1], pad["min"][2]], "diag", SIM["rope"],
            "the rope lines should meet the pads")
        env = [
            ("floor surface y", [0, L["floor"]["y"], 0], 1, SIM["floor_y"]),
            ("barricade side wall +x (inner face)", [bf["side_x"][1], 0.5, 0], 0, SIM["barricade_side_x"]),
            ("barricade side wall -x (inner face)", [bf["side_x"][0], 0.5, 0], 0, -SIM["barricade_side_x"]),
            ("barricade entrance wall +z", [3.0, 0.5, bf["entrance_z"]], 2, SIM["barricade_entrance_z"]),
            ("barricade far wall -z (sim far wall)", [3.0, 0.5, bf["far_z"]], 2, SIM["barricade_far_z"]),
            ("barricade far wall -z (sim announce-table front)", [0.0, 0.5, bf["far_z"]], 2, SIM["table_front_z"]),
            ("entrance aisle wall +x", [bf["aisle_x"][1], 0.5, 7.0], 0, SIM["aisle_half_width"]),
            ("entrance aisle wall -x", [bf["aisle_x"][0], 0.5, 7.0], 0, -SIM["aisle_half_width"]),
            ("entrance aisle end (floor end) z", [0, 0.5, L["floor"]["z"][1]], 2, SIM["aisle_end_z"]),
            ("side wall end / chamfer start, entrance side z", [bf["side_x"][1], 0.5, bf["side_z_extent"][1]], 2, SIM["barricade_side_z"][1]),
            ("side wall end / chamfer start, far side z", [bf["side_x"][1], 0.5, bf["side_z_extent"][0]], 2, SIM["barricade_side_z"][0]),
            ("barricade top y", [6.36, 1.4, 0], 1, SIM["barricade_band_y"][1]),
        ]
        for name, p, axis, target in env:
            add(name, "environment", p, axis, target)
        return rows

    def steps_world(c):
        if isinstance(c["steps"], np.ndarray):
            return [apply(c["steps"], g.parts[0].vertices) for g in steps]
        base = steps_local(load(STEPS))
        return [apply(n["matrix"], base) for n in c["steps"]]

    quad = np.array(SIM["steps_c0"])
    quad_c, quad_area = polygon_centroid(quad)

    def steps_eval(c):
        res = []
        for v in steps_world(c):
            fp = v[:, [0, 2]]
            cen = (fp.min(0) + fp.max(0)) / 2
            nearest = min((quad_c, -quad_c), key=lambda t: np.linalg.norm(cen - t))
            res.append({"footprint_center": r(cen, 4), "quadrant": f"({'+' if cen[0] > 0 else '-'}x, {'+' if cen[1] > 0 else '-'}z)",
                        "top_y": round(float(v[:, 1].max()), 4), "base_y": round(float(v[:, 1].min()), 4),
                        "on_a_sim_step_corner": bool(cen[0] * cen[1] > 0),
                        "distance_to_nearest_sim_step_centroid_cm": round(float(np.linalg.norm(cen - nearest)) * 100, 1)})
        return res

    models = {"steve_austin": Model(MODELS / "steve_austin.glb"), "aki_man": Model(MODELS / "aki_man.glb")}
    keys = ["F1_p1", "F1_p2", "F2_apron", "F2_apron_ends", "F3_perch", "F4_floor", "F5_crash"]
    chars = character_frames(models, fixtures, keys)
    J = joints()
    foot = [J.index("left-foot"), J.index("right-foot")]
    hands = [J.index(n) for n in ("left-hand", "left-fingers", "right-hand", "right-fingers")]

    # F4b: the floor body pushed against the skirt wall (z = 280) by the sim's wall sphere (radius >= 30 units).
    def skirt_contact_shift(frame):
        P = np.asarray(frame["pose"])
        zc = (P[:, 2].min() + P[:, 2].max()) / 2
        radius = max(30.0, (P[:, 0].max() - P[:, 0].min()) / 2, (P[:, 2].max() - P[:, 2].min()) / 2)
        return (280.0 + radius - zc) * UNIT

    def contacts(c):
        G = c["groups"]
        canvas_y = float(apply(G["ring_platform"], [[0, cy, 0]])[0][1])
        e_lo, e_hi = box(G["ring_platform"], [rl["canvas"]["x"][0], cy, rl["canvas"]["z"][0]], [rl["canvas"]["x"][1], cy, rl["canvas"]["z"][1]])
        floor_y = float(apply(G["environment"], [[0, L["floor"]["y"], 0]])[0][1])
        top_rope = apply(G["ring_ropes_x"], [rope_point("north")])[0]
        rope_sy = float(np.linalg.norm(G["ring_ropes_x"][:3, 1]))
        top_rope_surface = float(top_rope[1]) + rope_r * rope_sy
        pad = rl["turnbuckle_pads"]["nw-top"]  # glTF (+x, +z) corner == sim c0 (identity orientation)
        p_lo, p_hi = box(G["ring_turnbuckles"], pad["min"], pad["max"])
        post = rl["posts"]["nw"]
        post_c = apply(G["ring_turnbuckles"], [[post["center"][0], 2.5, post["center"][1]]])[0]
        post_r = post["radius"] * float(np.linalg.norm(G["ring_turnbuckles"][:3, 0]))
        barricade_x = float(apply(G["environment"], [[bf["side_x"][1], 0.5, 0]])[0][0])
        res = {"surfaces": {"canvas_y": round(canvas_y, 4), "floor_y": round(floor_y, 4),
                            "platform_edges_x": r([e_lo[0], e_hi[0]], 4), "platform_edges_z": r([e_lo[2], e_hi[2]], 4),
                            "top_rope_centre_y": round(float(top_rope[1]), 4), "top_rope_top_surface_y": round(top_rope_surface, 4),
                            "c0_top_pad_box": {"min": r(p_lo, 4), "max": r(p_hi, 4)}, "c0_post_centre": r(post_c[[0, 2]], 4),
                            "c0_post_radius": round(post_r, 4), "barricade_+x_face": round(barricade_x, 4)}}
        for mname in models:
            m = {}
            gaps = [float(v[:, 1].min()) - canvas_y for k in ("F1_p1", "F1_p2") for v in chars[k]["models"][mname]["vertices"]]
            m["F1_faceoff_sole_minus_canvas_mm"] = r([min(gaps) * 1000, max(gaps) * 1000], 2)
            row = chars["F2_apron"]["models"][mname]
            fm, hm = np.isin(row["vbone"], foot), np.isin(row["vbone"], hands)
            V = row["vertices"]
            m["F2_apron_sole_minus_canvas_mm"] = r([min(float(v[:, 1].min()) - canvas_y for v in V) * 1000,
                                                    max(float(v[:, 1].min()) - canvas_y for v in V) * 1000], 2)
            m["F2_apron_heel_overhang_past_edge_cm"] = round((max(float(v[fm, 2].max()) for v in V) - float(e_hi[2])) * 100, 1)
            m["F2_apron_toes_outside_rope_line_cm"] = round((min(float(v[fm, 2].min()) for v in V) - SIM["rope"]) * 100, 1)
            m["F2_apron_hands_z_min_minus_rope_line_cm"] = round((min(float(v[hm, 2].min()) for v in V) - float(top_rope[2])) * 100, 1)
            m["F2_apron_hand_centre_y_minus_top_rope_centre_cm"] = round((float(np.mean([v[hm, 1].mean() for v in V])) - float(top_rope[1])) * 100, 1)
            over = []
            for v in chars["F2_apron_ends"]["models"][mname]["vertices"]:
                f = v[fm]
                over.append(round(float(max((f[:, 0] - e_hi[0]).max(), (e_lo[0] - f[:, 0]).max(), (f[:, 2] - e_hi[2]).max())) * 100, 1))
            m["F2_track_ends_and_corner_heel_overhang_cm"] = {"(+178, 265)": over[0], "(-178, 265)": over[1], "(265, 265) corner": over[2]}
            row = chars["F3_perch"]["models"][mname]
            feet = np.concatenate([v[fm] for v in row["vertices"]])
            soles = feet[feet[:, 1] < feet[:, 1].min() + 0.03]
            body = np.concatenate(row["vertices"])
            inside = (soles[:, 0] >= p_lo[0]) & (soles[:, 0] <= p_hi[0]) & (soles[:, 2] >= p_lo[2]) & (soles[:, 2] <= p_hi[2])
            m["F3_perch"] = {
                "soles_min_y": round(float(feet[:, 1].min()), 4),
                "sole_minus_top_rope_top_surface_cm": round((float(feet[:, 1].min()) - top_rope_surface) * 100, 1),
                "sole_minus_top_pad_top_cm": round((float(feet[:, 1].min()) - float(p_hi[1])) * 100, 1),
                "sole_vertices_over_c0_top_pad_box": f"{int(inside.sum())}/{len(soles)}",
                "soles_xz_box": {"x": r([soles[:, 0].min(), soles[:, 0].max()], 3), "z": r([soles[:, 2].min(), soles[:, 2].max()], 3)},
                "body_clearance_to_c0_post_cm": round((float(np.min(np.hypot(body[:, 0] - post_c[0], body[:, 2] - post_c[2]))) - post_r) * 100, 1),
            }
            V = chars["F4_floor"]["models"][mname]["vertices"]
            m["F4_floor_sole_minus_floor_mm"] = r([min(float(v[:, 1].min()) - floor_y for v in V) * 1000,
                                                  max(float(v[:, 1].min()) - floor_y for v in V) * 1000], 2)
            frames4 = chars["F4_floor"]["frames"]
            m["F4b_floor_body_at_skirt_wall_front_minus_skirt_plane_cm"] = round(
                (min(float(v[:, 2].min()) + skirt_contact_shift(f) for f, v in zip(frames4, V)) - float(e_hi[2])) * 100, 1)
            V = chars["F5_crash"]["models"][mname]["vertices"]
            m["F5_wall_crash"] = {"max_body_x": round(max(float(v[:, 0].max()) for v in V), 4),
                                  "max_body_x_minus_barricade_face_cm": round((max(float(v[:, 0].max()) for v in V) - barricade_x) * 100, 1),
                                  "max_joint_x_units": round(max(max(p[0] for p in f["pose"]) for f in chars["F5_crash"]["frames"]), 2)}
            res[mname] = m
        return res

    report = {}
    for key, c in cands.items():
        report[key] = {
            "label": c["label"], "scales": {k: round(v, 6) for k, v in c["scales"].items()},
            "groups": {g: {"matrix": r(m, 6), "babylon_transform_node": trs_of(m)} for g, m in c["groups"].items()},
            "steps": "authored RING_STEPS_PLACEMENTS carried by the single wrapper" if isinstance(c["steps"], np.ndarray) else
            [{k: v for k, v in n.items() if k != "matrix"} for n in c["steps"]],
            "steps_check": steps_eval(c),
            "landmarks": landmarks(c),
            "contacts": contacts(c),
        }
    # skirt texture option for the B candidates' platform group
    full = C["platform_full_skirt"]
    skirt_option = {
        "uniform_platform": {"platform_y_scale": round(s["skirt"], 6), "skirt_bottom_y": round(float(apply(cands["B1"]["groups"]["ring_platform"], [[0, rl["skirt"]["bottom_y"], 0]])[0][1]), 4),
                             "visible_fraction_of_skirt_texture": round(SIM["canvas_y"] / (rl["skirt"]["height"] * s["skirt"]), 4)},
        "full_skirt_platform": {"platform_y_scale": round(s["platform_y_full_skirt"], 6), "skirt_bottom_y": round(float(apply(full, [[0, rl["skirt"]["bottom_y"], 0]])[0][1]), 4),
                                "visible_fraction_of_skirt_texture": 1.0, "vertical_texture_squash": round(s["platform_y_full_skirt"] / s["skirt"], 4),
                                "babylon_transform_node": trs_of(full)},
    }

    analysis = {
        "generator": "docs/animations/raw-arena-alignment-packet/scripts/measure.py",
        "conventions": {
            "glTF_space": "metres as authored, +Y up, right-handed; == Babylon world when scene.useRightHandedSystem = true",
            "babylon_left_handed": "glTF (x, y, z) -> Babylon LH world (-x, y, z) through __root__ (rotation 180° about Y, scaling (1, 1, -1))",
            "sim_space": "game units / 100 = metres, +Y up, right-handed; rotate(v, yaw) = R_y(yaw) turns +Z toward +X",
            "wrapper": "sim metres = M · glTF metres; each M is one parent TransformNode (position, rotationQuaternion, scaling) "
                       "over the loaded meshes; no GLB is modified; orientation is the identity (no yaw, no mirror) in every candidate",
            "corner_names": "the ring GLB's corner names (nw/ne/sw/se) follow ArenaScene's left-handed view; glTF (+x, +z) is "
                            "'nw' and coincides with sim corner c0 (+230, +230) under the identity orientation",
        },
        "simulation_geometry_m": SIM,
        "glb_landmarks_gltf_space": L,
        "barricade_faces": barricade_faces(barricade),
        "scales": {k: round(v, 6) for k, v in s.items()},
        "candidates": report,
        "platform_skirt_option": skirt_option,
        "character_checks": {
            "pipeline": "Form L exactly as CombatCharacterRig.applyPose (alpha 1) from the recorded Body.poseChannels; "
                        "wrapper = R_y(-root yaw) · (0.01 / root scale); glTF rigid skinning",
            "models": {k: {"path": str(m.path.relative_to(REPO)), "root": m.root_trs, "vertices": len(m.pos)} for k, m in models.items()},
            "max_joint_error_vs_sim_pose_um": {k: round(max(chars[f]["models"][k]["max_joint_error_m"] for f in chars) * 1e6, 4) for k in models},
            "fixtures": {k: {"note": fixtures[k]["note"], "files": sorted({f["file"] for f in fixtures[k]["frames"]}),
                             "states": sorted({f["state"] for f in fixtures[k]["frames"]}),
                             "position_first": fixtures[k]["frames"][0]["position"], "position_last": fixtures[k]["frames"][-1]["position"],
                             "yaw_first": fixtures[k]["frames"][0]["yaw"], "frames": len(fixtures[k]["frames"])} for k in fixtures},
        },
    }
    if babylon:
        analysis["babylon_runtime"] = babylon_summary(babylon)
    out_path.write_text(json.dumps(analysis, indent=1) + "\n")
    print(f"wrote {out_path}")
    return analysis


if __name__ == "__main__":
    main()
