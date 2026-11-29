"""Read-only geometry helpers for the multi-stage arena alignment packet (RAW is WAR, Royal Rumble, Monday Nitro).

Pure Python + numpy. Never writes to any GLB. All coordinates are **glTF space** (metres as authored, +Y up,
right-handed) unless a function says otherwise; glTF space equals Babylon world space when
`scene.useRightHandedSystem = true` (the loader's `__root__` is the identity there).

The GLB decoder, the B2 derivation, the ring/steps landmarks and the Form L character skinning are reused unchanged
from the approved RAW packet (`docs/animations/raw-arena-alignment-packet/scripts/arena_tools.py`, `measure.py`), which
in turn shares `rig_tools.py` with the skinned-renderer rig packet. Importing them never writes bytecode (`-B` and
`sys.dont_write_bytecode`).
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
RAW_SCRIPTS = REPO / "docs" / "animations" / "raw-arena-alignment-packet" / "scripts"
RAW_ANALYSIS = REPO / "docs" / "animations" / "raw-arena-alignment-packet" / "analysis.json"
sys.path.insert(0, str(RAW_SCRIPTS))
from arena_tools import CEILING, RING, STEPS, STEPS_PLACEMENTS, Glb, apply, load, r, trs  # noqa: E402,F401
import measure as raw_measure  # noqa: E402  (B2 candidates, ring/steps landmarks, Form L, SIM targets)
from rig_tools import accessor, read_glb  # noqa: E402

STAGES_JSON = "data/environments/stages.json"
ARENAS_DIR = REPO / "data" / "environments" / "arenas"
UNIT = 0.01

# src/renderer/ArenaLoader.ts LIGHT_CARDS (name prefix -> kind).
LIGHT_CARDS = {
    "flare_": {"billboard": True, "twinkle": True, "bloom": True},
    "glow_": {"billboard": True, "twinkle": False, "bloom": True},
    "haze_": {"billboard": False, "twinkle": False, "bloom": False},
    "beam_": {"billboard": False, "twinkle": False, "bloom": False},
}


def light_kind(name: str) -> str | None:
    return next((p for p in LIGHT_CARDS if name.startswith(p)), None)


# ----------------------------------------------------------------------------- repository data

def stages() -> list[dict]:
    return json.loads((REPO / STAGES_JSON).read_text())["stages"]


def stage_by_id(sid: str) -> dict:
    return next(s for s in stages() if s["id"] == sid)


def arenas() -> dict[str, dict]:
    """Bundled arenas keyed by file name (src/data/arenas.ts: the filename is the id)."""
    return {p.stem: {**json.loads(p.read_text()), "id": p.stem} for p in sorted(ARENAS_DIR.glob("*.json"))}


def arena_parts(arena: dict) -> list[str]:
    """src/data/arenas.ts `arenaParts` for the stage form: floor, barricade, outer (falling back to the stage's first
    listed piece), then the stage GLB, all at zero offset / rotation."""
    st = stage_by_id(arena["stage"])
    out = []
    for field, lst in (("floor", "floors"), ("barricade", "barricades"), ("outer", "outers")):
        glb = arena.get(field) or (st[lst][0] if st[lst] else "")
        if glb:
            out.append(glb)
    out.append(st["glb"])
    return out


# ----------------------------------------------------------------------------- GLB inventory

def glb_inventory(rel: str) -> dict:
    """Roots (TRS + determinant), meshes, materials, embedded images and light cards of one GLB, in glTF space."""
    g = load(rel)
    gl = g.gltf
    roots = []
    for i in gl["scenes"][gl.get("scene", 0)]["nodes"]:
        n = gl["nodes"][i]
        roots.append({"node": i, "name": n.get("name"),
                      **{k: r(n[k], 6) for k in ("translation", "rotation", "scale", "matrix") if k in n},
                      "world_det": round(float(np.linalg.det(g.node_world[i][:3, :3])), 6),
                      "children": len(n.get("children", []))})
    meshes = {}
    for p in g.parts:
        lo, hi = p.bounds
        row = meshes.setdefault(p.name, {"name": p.name, "materials": [], "primitives": 0, "vertices": 0, "triangles": 0,
                                         "min": lo.copy(), "max": hi.copy(), "light_card": light_kind(p.name)})
        row["materials"].append(p.material)
        row["primitives"] += 1
        row["vertices"] += len(p.vertices)
        row["triangles"] += len(p.triangles)
        row["min"], row["max"] = np.minimum(row["min"], lo), np.maximum(row["max"], hi)
    rows = []
    for row in meshes.values():
        row["min"], row["max"] = r(row["min"], 4), r(row["max"], 4)
        if row["light_card"]:
            node = next(p.node for p in g.parts if p.name == row["name"])
            row["authored_translation"] = r(g.node_world[node][:3, 3], 4)
            row.update(LIGHT_CARDS[row["light_card"]])
        rows.append(row)
    lo, hi = g.bounds
    return {"path": rel, "bounds": {"min": r(lo, 4), "max": r(hi, 4)}, "roots": roots, "mesh_count": len(rows),
            "primitive_count": len(g.parts), "meshes": rows,
            "materials": sorted({m.get("name") for m in gl.get("materials", [])} - {None}),
            "images": len(gl.get("images", [])),
            "light_cards": {k: sum(1 for m in rows if m["light_card"] == k) for k in LIGHT_CARDS if any(m["light_card"] == k for m in rows)},
            "zero_vertex_meshes": [m["name"] for m in rows if m["vertices"] == 0]}


def triangles_of(g: Glb, skip=lambda name: False) -> tuple[np.ndarray, list[str]]:
    """All triangles of a decoded GLB as [n, 3, 3] world-space vertices plus the owning mesh name per triangle."""
    tris, names = [], []
    for p in g.parts:
        if skip(p.name):
            continue
        tris.append(p.vertices[p.triangles])
        names += [p.name] * len(p.triangles)
    return (np.concatenate(tris) if tris else np.zeros((0, 3, 3))), names


def read_normals(rel: str, mesh_name: str) -> np.ndarray:
    """World-space vertex normals (unit) of one mesh, from its NORMAL attribute (inverse-transpose of the node world)."""
    g = load(rel)
    gl, binary = read_glb(REPO / rel)
    out = []
    for i, n in enumerate(gl["nodes"]):
        if n.get("name") != mesh_name or "mesh" not in n:
            continue
        W = g.node_world[i][:3, :3]
        N = np.linalg.inv(W).T
        for prim in gl["meshes"][n["mesh"]]["primitives"]:
            if "NORMAL" in prim["attributes"]:
                v = accessor(gl, binary, prim["attributes"]["NORMAL"]) @ N.T
                out.append(v / np.linalg.norm(v, axis=1, keepdims=True))
    return np.concatenate(out) if out else np.zeros((0, 3))


# ----------------------------------------------------------------------------- landmarks

def _plane_groups(p, axis: int, tol: float = 0.012) -> list[dict]:
    """Vertical, axis-aligned triangles of a mesh grouped by their plane coordinate (area-weighted)."""
    n, c, a = p.face_normals(), p.face_centroids(), p.face_areas()
    sel = np.where((np.abs(n[:, axis]) > 0.995) & (np.abs(n[:, 1]) < 0.05) & (a > 1e-4))[0]
    order = sel[np.argsort(c[sel, axis])]
    groups: list[list[int]] = []
    for i in order:
        if groups and abs(c[i, axis] - c[groups[-1][-1], axis]) <= tol:
            groups[-1].append(i)
        else:
            groups.append([i])
    other = 2 if axis == 0 else 0
    out = []
    for idx in groups:
        t = p.vertices[p.triangles[idx]]
        area = float(a[idx].sum())
        out.append({"coord": float((c[idx, axis] * a[idx]).sum() / area), "area": area,
                    "extent": [float(t[..., axis].min()), float(t[..., axis].max())],
                    "along": [float(t[..., other].min()), float(t[..., other].max())],
                    "y": [float(t[..., 1].min()), float(t[..., 1].max())],
                    "segments": _segments([(float(tt[:, other].min()), float(tt[:, other].max())) for tt in t])})
    return out


def _segments(intervals, gap: float = 0.02) -> list[list[float]]:
    out: list[list[float]] = []
    for lo, hi in sorted(intervals):
        if out and lo <= out[-1][1] + gap:
            out[-1][1] = max(out[-1][1], hi)
        else:
            out.append([lo, hi])
    return [[round(a, 4), round(b, 4)] for a, b in out]


def barricade_landmarks(g: Glb) -> dict:
    """Inner (ring-facing) faces of a ringside barricade, found from its face list, plus its footprint centre."""
    p = g.parts[0]
    xs, zs = _plane_groups(p, 0), _plane_groups(p, 2)
    big_x = [q for q in xs if q["area"] > 5]
    side_plus = min((q for q in big_x if q["coord"] > 0), key=lambda q: q["coord"])
    side_minus = max((q for q in big_x if q["coord"] < 0), key=lambda q: q["coord"])
    far = max((q for q in zs if q["coord"] < 0 and q["area"] > 5), key=lambda q: q["coord"])
    # Entrance faces run inside the side walls (the side walls' own end caps sit at |x| = 6.36..6.56).
    inside = (side_minus["coord"] + 0.05, side_plus["coord"] - 0.05)

    def interior(q):
        return [s for s in q["segments"] if s[1] - s[0] > 0.5 and s[0] < inside[1] and s[1] > inside[0]]
    ent_planes = [q for q in zs if q["coord"] > 0 and interior(q)]
    entrance = min(ent_planes, key=lambda q: q["coord"])
    ent_inner = [q for q in ent_planes if q["coord"] < entrance["coord"] + 0.05]
    segments = _segments([tuple(s) for q in ent_inner for s in interior(q)])
    cx = (side_plus["coord"] + side_minus["coord"]) / 2
    gaps = [[segments[i][1], segments[i + 1][0]] for i in range(len(segments) - 1)]
    entrance_gap = next((gp for gp in gaps if gp[0] < cx < gp[1]), None)
    aisle = [q for q in xs if q["along"][0] >= entrance["coord"] - 0.02 and q["area"] > 0.5]
    aisle_plus = min((q for q in aisle if q["coord"] > cx), key=lambda q: q["coord"], default=None)
    aisle_minus = max((q for q in aisle if q["coord"] < cx), key=lambda q: q["coord"], default=None)
    # The aisle walls lean slightly (normals tilt up to 0.03 in y): report the face point nearest the aisle centre.
    aisle_near = None if aisle_plus is None else [aisle_minus["extent"][1], aisle_plus["extent"][0]]
    lo, hi = g.bounds
    return {
        "mesh": p.name,
        "inner_faces": {
            "side_x": [round(side_minus["coord"], 4), round(side_plus["coord"], 4)],
            "side_z_extent": r(side_plus["along"], 4),
            "far_z": round(far["coord"], 4), "far_x_extent": r(far["along"], 4),
            "entrance_z": round(entrance["coord"], 4), "entrance_segments_x": segments,
            "entrance_gap_x": r(entrance_gap, 4) if entrance_gap else None,
            "aisle_x": None if aisle_near is None else r(aisle_near, 4),
            "aisle_z_extent": None if aisle_plus is None else r(aisle_plus["along"], 4),
        },
        "centre_xz": r([cx, (far["coord"] + entrance["coord"]) / 2], 4),
        "half_width_x": round((side_plus["coord"] - side_minus["coord"]) / 2, 4),
        "half_depth_z": round((entrance["coord"] - far["coord"]) / 2, 4),
        "inner_face_y": r([side_plus["y"][0], side_plus["y"][1]], 4),
        "thickness": round(float(min(q["coord"] for q in big_x if q["coord"] > side_plus["coord"] + 0.05) - side_plus["coord"]), 4),
        "bounds": {"min": r(lo, 4), "max": r(hi, 4)},
    }


def covered_xz(points: np.ndarray, tris: np.ndarray) -> np.ndarray:
    """True where an (x, z) point lies inside (or on) any triangle's xz projection."""
    pts = np.atleast_2d(points)
    out = np.zeros(len(pts), bool)
    if not len(tris):
        return out
    a, b, c = tris[:, 0, [0, 2]], tris[:, 1, [0, 2]], tris[:, 2, [0, 2]]
    for i in range(0, len(pts), 4096):
        q = pts[i:i + 4096, None, :]

        def side(p1, p2):
            return (q[..., 0] - p2[None, :, 0]) * (p1[None, :, 1] - p2[None, :, 1]) - (p1[None, :, 0] - p2[None, :, 0]) * (q[..., 1] - p2[None, :, 1])
        d1, d2, d3 = side(a, b), side(b, c), side(c, a)
        e = 1e-9
        neg = (d1 < -e) | (d2 < -e) | (d3 < -e)
        pos = (d1 > e) | (d2 > e) | (d3 > e)
        out[i:i + 4096] = (~(neg & pos)).any(1)
    return out


def floor_landmarks(g: Glb, centre_guess) -> dict:
    """Ringside floor: surface y, square ring hole (found by coverage along the axes) and any entrance floor."""
    tris, names = triangles_of(g)
    ys = np.unique(np.round(tris[..., 1], 5))
    cx, cz = centre_guess
    vx = np.unique(np.round(tris[..., 0].ravel(), 4))
    vz = np.unique(np.round(tris[..., 2].ravel(), 4))

    def edge(values, sign, axis):
        vals = sorted((v for v in values if (v - (cx if axis == 0 else cz)) * sign > 0.5), key=lambda v: abs(v - (cx if axis == 0 else cz)))
        for v in vals:
            q = [v + 0.005 * sign, cz] if axis == 0 else [cx, v + 0.005 * sign]
            if covered_xz(np.array([q]), tris)[0]:
                return float(v)
        return None
    hole = {"x": [edge(vx, -1, 0), edge(vx, 1, 0)], "z": [edge(vz, -1, 2), edge(vz, 1, 2)]}
    hole_c = [(hole["x"][0] + hole["x"][1]) / 2, (hole["z"][0] + hole["z"][1]) / 2]
    lo, hi = g.bounds
    parts = [{"name": p.name, "material": p.material, "min": r(p.bounds[0], 4), "max": r(p.bounds[1], 4)} for p in g.parts]
    return {"y": float(hi[1]), "y_levels": r(ys, 5), "flat": bool(len(ys) == 1),
            "ring_hole": {"x": r(hole["x"], 4), "z": r(hole["z"], 4), "centre_xz": r(hole_c, 4),
                          "half_span": r([(hole["x"][1] - hole["x"][0]) / 2, (hole["z"][1] - hole["z"][0]) / 2], 4)},
            "x": r([lo[0], hi[0]], 4), "z": r([lo[2], hi[2]], 4), "parts": parts}


# ----------------------------------------------------------------------------- simulation walls and rays

def sim_floor_walls(geometry: dict) -> list[dict]:
    """The real ringSide floor walls (src/data/combat/movement.ts via the sim probe), in metres, with labels."""
    out = []
    for i, w in enumerate(geometry["floorWalls"]):
        a = np.array([w["a"]["x"], w["a"]["z"]]) * UNIT
        b = np.array([w["b"]["x"], w["b"]["z"]]) * UNIT
        nrm = np.array([w["normal"]["x"], w["normal"]["z"]], float)
        kind = {16: "skirt", 8: "barricade", 0: "steps"}.get(w["type"], str(w["type"]))
        out.append({"index": i, "type": w["type"], "kind": kind, "a": r(a, 4), "b": r(b, 4), "inward_normal": r(nrm, 6),
                    "y": [None if w["yMin"] is None else w["yMin"] * UNIT, None if w["yMax"] is None else w["yMax"] * UNIT],
                    "label": wall_label(a, b)})
    return out


def wall_label(a, b) -> str:
    ax, az, bx, bz = (round(float(v), 2) for v in (*a, *b))
    if ax == bx and abs(ax) == 5.30:
        return f"side {'+x' if ax > 0 else '-x'} (x {ax:+.2f})"
    if ax == bx and abs(ax) == 1.40:
        return f"aisle wall {'+x' if ax > 0 else '-x'} (x {ax:+.2f})"
    if ax == bx and abs(ax) == 1.13:
        return f"table side {'+x' if ax > 0 else '-x'} (x {ax:+.2f})"
    if az == bz == 5.30:
        return f"entrance {'+x' if ax + bx > 0 else '-x'} (z +5.30)"
    if az == bz == 8.00:
        return "aisle end (z +8.00)"
    if az == bz == -6.90:
        return f"far wall {'+x' if ax + bx > 0 else '-x'} (z -6.90)"
    if az == bz == -5.30:
        return "announce-table front (z -5.30)"
    if az * bz > 0 and abs(abs(ax) - abs(bx)) == 0.75:
        return f"chamfer {'entrance' if az > 0 else 'far'} {'+x' if ax + bx > 0 else '-x'}"
    return f"({ax}, {az}) -> ({bx}, {bz})"


def ray_hits(origins: np.ndarray, dirs: np.ndarray, tris: np.ndarray, tmax: float = np.inf) -> tuple[np.ndarray, np.ndarray]:
    """Möller–Trumbore, double-sided. Returns the nearest hit distance (inf if none) and triangle index per ray."""
    O = np.atleast_2d(origins).astype(float)
    D = np.atleast_2d(dirs).astype(float)
    D = D / np.linalg.norm(D, axis=1, keepdims=True)
    best_t = np.full(len(O), np.inf)
    best_i = np.full(len(O), -1)
    if not len(tris):
        return best_t, best_i
    v0, e1, e2 = tris[:, 0], tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0]
    for s in range(0, len(tris), 2048):
        E1, E2, V0 = e1[s:s + 2048], e2[s:s + 2048], v0[s:s + 2048]
        h = np.cross(D[:, None, :], E2[None])
        det = np.einsum("ntk,tk->nt", h, E1)
        ok = np.abs(det) > 1e-12
        inv = np.where(ok, 1.0 / np.where(ok, det, 1), 0)
        sv = O[:, None, :] - V0[None]
        u = np.einsum("ntk,ntk->nt", sv, h) * inv
        q = np.cross(sv, E1[None])
        v = np.einsum("nk,ntk->nt", D, q) * inv
        t = np.einsum("tk,ntk->nt", E2, q) * inv
        hit = ok & (u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9) & (t > 1e-6) & (t <= tmax)
        t = np.where(hit, t, np.inf)
        j = t.argmin(1)
        tj = t[np.arange(len(O)), j]
        better = tj < best_t
        best_t[better] = tj[better]
        best_i[better] = j[better] + s
    return best_t, best_i


def point_triangle_distance(p: np.ndarray, tris: np.ndarray) -> np.ndarray:
    """Exact distance from one point to every triangle (Ericson, Real-Time Collision Detection §5.1.5), with the
    region tests applied in Ericson's order (first match wins)."""
    a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]
    ab, ac, bc = b - a, c - a, c - b
    ap, bp, cp = p - a, p - b, p - c
    d1, d2 = (ab * ap).sum(1), (ac * ap).sum(1)
    d3, d4 = (ab * bp).sum(1), (ac * bp).sum(1)
    d5, d6 = (ab * cp).sum(1), (ac * cp).sum(1)
    va, vb, vc = d3 * d6 - d5 * d4, d5 * d2 - d1 * d6, d1 * d4 - d3 * d2

    def safe(x):
        return np.where(np.abs(x) < 1e-18, 1e-18, x)
    denom = safe(va + vb + vc)
    res = a + ab * (vb / denom)[:, None] + ac * (vc / denom)[:, None]  # face region (the fallback)
    done = np.zeros(len(tris), bool)
    regions = [
        ((d1 <= 0) & (d2 <= 0), a),
        ((d3 >= 0) & (d4 <= d3), b),
        ((vc <= 0) & (d1 >= 0) & (d3 <= 0), a + ab * (d1 / safe(d1 - d3))[:, None]),
        ((d6 >= 0) & (d5 <= d6), c),
        ((vb <= 0) & (d2 >= 0) & (d6 <= 0), a + ac * (d2 / safe(d2 - d6))[:, None]),
        ((va <= 0) & ((d4 - d3) >= 0) & ((d5 - d6) >= 0), b + bc * ((d4 - d3) / safe((d4 - d3) + (d5 - d6)))[:, None]),
    ]
    for mask, point in regions:
        m = mask & ~done
        res[m] = point[m]
        done |= m
    return np.linalg.norm(p - res, axis=1)


def wrapper_matrix(t: dict) -> np.ndarray:
    """Babylon TransformNode fields {position, scaling, rotationQuaternion} -> 4x4 (sim metres = M · glTF metres)."""
    return trs(t["position"], t.get("rotationQuaternion", (0, 0, 0, 1)), t["scaling"])


def node_fields(m: np.ndarray, nd: int = 6) -> dict:
    """Identity-rotation 4x4 -> TransformNode fields, rounded like matchArenaPresets.ts (6 decimals)."""
    s = [float(np.linalg.norm(m[:3, k])) for k in range(3)]
    return {"position": [round(float(v), nd) + 0.0 for v in m[:3, 3]], "scaling": [round(v, nd) for v in s],
            "rotationQuaternion": [0, 0, 0, 1]}


def arc_camera(alpha: float, beta: float, radius: float, target) -> np.ndarray:
    """Babylon ArcRotateCamera position: target + r (cos a sin b, cos b, sin a sin b)."""
    t = np.asarray(target, float)
    return t + radius * np.array([math.cos(alpha) * math.sin(beta), math.cos(beta), math.sin(alpha) * math.sin(beta)])
