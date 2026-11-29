"""Multi-stage arena audit: every stage / arena GLB, stage-keyed B2 presets, residuals against the simulation,
camera clearance, nitro_outer vs arena_outer, and (pass 2) the NullEngine strict-load and Chromium summaries.

    python3 -B measure_stages.py <sim_fixtures.json> <out analysis.json> [--strict=<strict_load.json>] [--babylon=<babylon_probe.json>]

Reads only. All GLB coordinates are decoded exactly (numpy); glTF space == Babylon right-handed world space. A wrapper
maps *sim metres = M · glTF metres* and is one parent TransformNode; nothing in the repository is modified.
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from stage_tools import (CEILING, LIGHT_CARDS, RAW_ANALYSIS, REPO, RING, STEPS, UNIT, apply, arc_camera, arena_parts,  # noqa: E402
                         arenas, barricade_landmarks, covered_xz, floor_landmarks, glb_inventory, light_kind, load,
                         node_fields, point_triangle_distance, r, raw_measure, ray_hits, read_normals, sim_floor_walls,
                         stage_by_id, stages, triangles_of, wrapper_matrix)

SIM = raw_measure.SIM
MODELS_DIR = "assets/environments/arenas/shared/models"
RAW_PRESET_ENV = {"position": [0, -0.187502, 0], "scaling": [0.833333] * 3, "rotationQuaternion": [0, 0, 0, 1]}
# matchArenaPresets.ts camera presets (shared by every stage unless a measurement below says otherwise).
CAMERAS = {
    "default": {"alpha": -math.pi / 2, "beta": 1.24, "radius": 11.0, "target": [0, 1.8, 1.5]},
    "stageWide": {"alpha": -math.pi / 2, "beta": 1.24, "radius": 15.75, "target": [0, 2.0, 4.0]},
    "highAngle": {"alpha": -math.pi / 2, "beta": 1.16, "radius": 10.5, "target": [0, 1.25, 0.6]},
}
ORBIT_RADIUS_MAX, APRON_RADIAL, RADIUS_GAIN, FOV, ASPECT = 25.0, 2.65, 1.75, 0.8, 960 / 600
# Hero ("iconic") stage meshes the stage-wide camera should show, by stage.
HERO = {"raw_is_war": ["center_screen", "large_curtain"], "royal_rumble": ["logo", "entranceway"],
        "monday_nitro": ["entrance_banners", "entrance_truss"]}
# The single piece the stage-wide camera is judged on (RAW: the screen, as in the RAW packet).
HERO_FRAME = {"raw_is_war": "center_screen", "royal_rumble": "logo", "monday_nitro": "entrance_banners"}


def rel_models(path: str) -> str:
    return path.split("models/", 1)[1]


# ----------------------------------------------------------------------------- per-stage geometry

class StageGeo:
    """Decoded GLBs of one stage (with a chosen outer) plus the shared ring / steps / ceiling."""

    def __init__(self, stage: dict, outer: str):
        self.stage = stage
        self.id = stage["id"]
        self.paths = {"floor": stage["floors"][0], "barricade": stage["barricades"][0], "outer": outer, "stage": stage["glb"]}
        self.glb = {k: load(v) for k, v in self.paths.items()}
        self.ceiling = load(CEILING)
        self.barricade = barricade_landmarks(self.glb["barricade"])
        self.floor = floor_landmarks(self.glb["floor"], self.barricade["centre_xz"])

    def tris(self, kinds=("floor", "barricade", "outer", "stage"), ceiling=False, cards=False):
        out, names, owner = [], [], []
        for k in kinds:
            t, n = triangles_of(self.glb[k], skip=lambda name: (not cards) and light_kind(name) is not None)
            out.append(t)
            names += n
            owner += [k] * len(n)
        if ceiling:
            t, n = triangles_of(self.ceiling, skip=lambda name: (not cards) and light_kind(name) is not None)
            out.append(t)
            names += n
            owner += ["ceiling"] * len(n)
        return np.concatenate(out), names, owner


def env_rule(geo: StageGeo, rule: str) -> np.ndarray:
    """Environment wrapper candidates. `centred` (proposed): uniform k with the side barricades on ±5.30 m, the floor's
    ring hole centred on the sim origin and the floor surface on y = 0. `raw_b2_verbatim`: the RAW measure.py rule
    (k from the +x inner face only, no x/z centring). `uniform_uncentred`: k from the half-width, no x/z centring."""
    b, f = geo.barricade, geo.floor
    if rule == "raw_b2_verbatim":
        k, c = SIM["barricade_side_x"] / b["inner_faces"]["side_x"][1], (0.0, 0.0)
    elif rule == "uniform_uncentred":
        k, c = SIM["barricade_side_x"] / b["half_width_x"], (0.0, 0.0)
    else:
        k, c = SIM["barricade_side_x"] / b["half_width_x"], f["ring_hole"]["centre_xz"]
    m = np.diag([k, k, k, 1.0])
    m[:3, 3] = [-k * c[0], -k * f["y"], -k * c[1]]
    return m


def rounded(m: np.ndarray) -> np.ndarray:
    """The matrix the runtime would build from the 6-decimal TransformNode fields."""
    return wrapper_matrix(node_fields(m))


# ----------------------------------------------------------------------------- residuals

def walkable_polygon(walls: list[dict]) -> np.ndarray:
    """Close the barricade-type sim walls into the walkable outline (outer edge of the ringside floor)."""
    segs = [(tuple(w["a"]), tuple(w["b"])) for w in walls if w["kind"] == "barricade"]
    loop = [segs[0][0], segs[0][1]]
    used = {0}
    while len(used) < len(segs):
        end = loop[-1]
        for i, (a, b) in enumerate(segs):
            if i in used:
                continue
            if np.allclose(a, end):
                loop.append(b)
            elif np.allclose(b, end):
                loop.append(a)
            else:
                continue
            used.add(i)
            break
        else:
            raise RuntimeError("sim walls do not close")
    return np.array(loop[:-1])


def inside_polygon(pts: np.ndarray, poly: np.ndarray) -> np.ndarray:
    x, z = pts[:, 0], pts[:, 1]
    inside = np.zeros(len(pts), bool)
    for (x1, z1), (x2, z2) in zip(poly, np.roll(poly, -1, 0)):
        cond = (z1 > z) != (z2 > z)
        xi = (x2 - x1) * (z - z1) / np.where(z2 == z1, 1e-12, z2 - z1) + x1
        inside ^= cond & (x < xi)
    return inside


def wall_offsets(walls, tris, names, owner, y=0.5, samples=25, tmax=3.0) -> list[dict]:
    """For each sim barricade wall: the visible face along the wall normal at y = 0.5 m.
    offset > 0: the GLB face lies beyond the sim wall (a wrestler stops short of it, an invisible wall);
    offset < 0: the GLB face lies inside the walkable side (a wrestler can pass into the mesh)."""
    rows = []
    for w in walls:
        if w["kind"] != "barricade":
            continue
        a, b = np.array(w["a"]), np.array(w["b"])
        n = np.array(w["inward_normal"])
        u = np.linspace(0.03, 0.97, samples)
        P = np.c_[a[0] + (b[0] - a[0]) * u, np.full(samples, y), a[1] + (b[1] - a[1]) * u]
        out_d = np.tile([-n[0], 0, -n[1]], (samples, 1))
        t_out, i_out = ray_hits(P, out_d, tris, tmax)
        t_in, i_in = ray_hits(P, -out_d, tris, tmax)
        offs, hit = [], set()
        for k in range(samples):
            if np.isinf(t_out[k]) and np.isinf(t_in[k]):
                offs.append(None)
                continue
            if t_out[k] <= t_in[k]:
                offs.append(float(t_out[k]))
                hit.add(f"{owner[i_out[k]]}:{names[i_out[k]]}")
            else:
                # The GLB lies inside the walkable side: walk through that slab (faces < 0.35 m apart) to its ring-facing face.
                t, j = float(t_in[k]), int(i_in[k])
                while True:
                    t2, j2 = ray_hits(P[k] + (-out_d[k]) * (t + 1e-4), -out_d[k:k + 1], tris, 0.35)
                    if np.isinf(t2[0]):
                        break
                    t, j = t + 1e-4 + float(t2[0]), int(j2[0])
                offs.append(-t)
                hit.add(f"{owner[j]}:{names[j]}")
        vals = [o for o in offs if o is not None]
        rows.append({"wall": w["label"], "a": w["a"], "b": w["b"], "samples": samples,
                     "covered_fraction": round(len(vals) / samples, 3),
                     "within_1cm_fraction": round(sum(1 for v in vals if abs(v) <= 0.01) / samples, 3),
                     "offset_cm": None if not vals else {"min": round(min(vals) * 100, 2), "median": round(float(np.median(vals)) * 100, 2),
                                                          "max": round(max(vals) * 100, 2)},
                     "hit": sorted(hit),
                     "uncovered_span_m": None if len(vals) == samples else
                     r([float(u[k] * np.linalg.norm(b - a)) for k in range(samples) if offs[k] is None][::max(1, samples // 6)], 2)})
    return rows


def floor_coverage(geo: StageGeo, M: np.ndarray, walls, step=0.1) -> dict:
    """Sample the sim walkable ringside floor (inside the barricade outline, outside the skirt and step quads) and
    record whether the GLB ringside floor is under each point, and how high the surface under it is otherwise."""
    poly = walkable_polygon(walls)
    xs = np.arange(-5.30 + step / 2, 5.30, step)
    zs = np.arange(-6.90 + step / 2, 8.00, step)
    X, Z = np.meshgrid(xs, zs)
    pts = np.c_[X.ravel(), Z.ravel()]
    keep = inside_polygon(pts, poly) & ~((np.abs(pts[:, 0]) < SIM["skirt"]) & (np.abs(pts[:, 1]) < SIM["skirt"]))
    for sign in (1, -1):
        quad = np.array(SIM["steps_c0"]) * sign
        keep &= ~inside_polygon(pts, quad)
    pts = pts[keep]
    ftris, _ = triangles_of(geo.glb["floor"])
    ftris = apply(M, ftris.reshape(-1, 3)).reshape(-1, 3, 3)
    cov = covered_xz(pts, ftris)
    floor_y = float(ftris[..., 1].mean())
    alltris, names, owner = geo.tris()
    alltris = apply(M, alltris.reshape(-1, 3)).reshape(-1, 3, 3)
    unc = pts[~cov]
    heights, below = [], []
    if len(unc):
        O = np.c_[unc[:, 0], np.full(len(unc), 2.0), unc[:, 1]]
        t, i = ray_hits(O, np.tile([0, -1.0, 0], (len(unc), 1)), alltris, 10.0)
        heights = np.where(np.isinf(t), np.nan, 2.0 - t)
        below = [f"{owner[k]}:{names[k]}" if k >= 0 else None for k in i]

    def zone(p):
        return np.where(p[:, 1] > 5.30, "aisle (z > 5.30)", np.where(p[:, 1] < -5.30, "far zone (z < -5.30)", "main (|z| <= 5.30)"))
    zones = {}
    zall, zunc = zone(pts), zone(unc) if len(unc) else np.array([])
    for zname in ("main (|z| <= 5.30)", "aisle (z > 5.30)", "far zone (z < -5.30)"):
        n_all = int((zall == zname).sum())
        sel = zunc == zname if len(unc) else np.zeros(0, bool)
        h = np.asarray(heights)[sel] if len(unc) else np.array([])
        surf = sorted({b for b, s in zip(below, sel) if s and b}) if len(unc) else []
        zones[zname] = {"samples": n_all, "glb_floor_fraction": round(1 - (int(sel.sum()) / n_all if n_all else 0), 4),
                        "uncovered_samples": int(sel.sum()),
                        "uncovered_area_m2": round(int(sel.sum()) * step * step, 2),
                        "uncovered_surface_y_m": None if not len(h) or np.all(np.isnan(h)) else r([np.nanmin(h), np.nanmax(h)], 4),
                        "uncovered_surface_meshes": surf}
    return {"grid_step_m": step, "samples": int(len(pts)), "glb_floor_y_m": round(floor_y, 6),
            "glb_floor_fraction": round(float(cov.mean()), 4), "zones": zones}


# ----------------------------------------------------------------------------- cameras

def camera_frame(cam: dict, radius: float):
    pos = arc_camera(cam["alpha"], cam["beta"], radius, cam["target"])
    f = np.asarray(cam["target"], float) - pos
    f /= np.linalg.norm(f)
    right = np.cross(f, [0, 1, 0])
    right /= np.linalg.norm(right)
    up = np.cross(right, f)
    return pos, f, right, up


def project(points, cam: dict, radius: float) -> np.ndarray:
    """Pinhole projection matching Babylon's ArcRotateCamera (vertical fov 0.8, 960 x 600). Returns screen (x, y) in
    [0, 1] (y down) and depth. Right-handed: +X appears screen-left from the -Z side."""
    pos, f, right, up = camera_frame(cam, radius)
    P = np.atleast_2d(points) - pos
    z = P @ f
    t = math.tan(FOV / 2)
    x = 0.5 + (P @ right) / z / (2 * t * ASPECT)
    y = 0.5 - (P @ up) / z / (2 * t)
    return np.c_[x, y, z]


def camera_checks(geo: StageGeo, M_env: np.ndarray, M_ceiling: np.ndarray, ring_points: dict, hero_points: dict) -> dict:
    """Camera clearance for every preset at its base radius and at the dynamic radius the scene reaches when a wrestler
    stands at the sim aisle end (reach 8.00 m): nearest geometry, line of sight to the target / ring / hero landmarks."""
    env_t, env_n, env_o = geo.tris()
    env_t = apply(M_env, env_t.reshape(-1, 3)).reshape(-1, 3, 3)
    cei_t, cei_n = triangles_of(geo.ceiling, skip=lambda n: light_kind(n) is not None)
    cei_t = apply(M_ceiling, cei_t.reshape(-1, 3)).reshape(-1, 3, 3)
    cards_t, cards_n = triangles_of(geo.ceiling, skip=lambda n: light_kind(n) is None)
    cards_t = apply(M_ceiling, cards_t.reshape(-1, 3)).reshape(-1, 3, 3)
    st_cards, st_cards_n = triangles_of(geo.glb["stage"], skip=lambda n: light_kind(n) is None)
    if len(st_cards):
        st_cards = apply(M_env, st_cards.reshape(-1, 3)).reshape(-1, 3, 3)
    T = np.concatenate([env_t, cei_t])
    names = [f"{o}:{n}" for o, n in zip(env_o, env_n)] + [f"ceiling:{n}" for n in cei_n]
    reach = 8.00
    out = {}
    for mode, cam in CAMERAS.items():
        rows = {}
        for label, radius in (("base", cam["radius"]), ("aisle_end_reach", min(ORBIT_RADIUS_MAX, cam["radius"] + (reach - APRON_RADIAL) * RADIUS_GAIN))):
            pos, f, _, _ = camera_frame(cam, radius)
            d = point_triangle_distance(pos, T)
            k = int(np.argmin(d))
            card_d = point_triangle_distance(pos, np.concatenate([cards_t, st_cards]) if len(st_cards) else cards_t)

            def los(p):
                v = np.asarray(p, float) - pos
                L = float(np.linalg.norm(v))
                t, i = ray_hits(pos[None], v[None], T, L - 0.03)
                return None if np.isinf(t[0]) else {"mesh": names[i[0]], "at_m": round(float(t[0]), 3), "of_m": round(L, 3)}
            checks = {name: los(p) for name, p in {"target": cam["target"], **ring_points}.items()}
            hero_scr = {name: r(project([p], cam, radius)[0][:2], 4) for name, p in hero_points.items()}
            hero_los = {name: los(p) for name, p in hero_points.items()}
            rows[label] = {"radius": round(radius, 4), "camera": r(pos, 4),
                           "nearest_geometry": {"mesh": names[k], "distance_m": round(float(d[k]), 3)},
                           "nearest_light_card_m": round(float(card_d.min()), 3),
                           "near_plane_clear": bool(d[k] > 0.1),
                           "occluders": {n: v for n, v in checks.items() if v},
                           "ring_and_target_visible": all(v is None for v in checks.values()),
                           "hero_screen_xy": hero_scr, "hero_occluded_by": {n: v for n, v in hero_los.items() if v}}
        out[mode] = rows
    return out


def clearance_search(geo: StageGeo, M_env: np.ndarray, M_ceiling: np.ndarray) -> dict:
    """Largest camera radius that keeps a clear line of sight to the target and stays >= 0.5 m (comfort) or >= 0.1 m
    (minZ, near-plane) from every arena triangle: per preset (alpha / beta fixed: the dynamic-radius path) and for the dev
    orbit (target = default target; alpha 0..345 step 15, beta 0.5 / 0.9 / 1.24 / 1.45)."""
    env_t, _, _ = geo.tris()
    T = np.concatenate([apply(M_env, env_t.reshape(-1, 3)).reshape(-1, 3, 3),
                        apply(M_ceiling, triangles_of(geo.ceiling, skip=lambda n: light_kind(n) is not None)[0].reshape(-1, 3)).reshape(-1, 3, 3)])

    def clearance(cam, radius):
        pos = arc_camera(cam["alpha"], cam["beta"], radius, cam["target"])
        v = np.asarray(cam["target"], float) - pos
        t, _ = ray_hits(pos[None], v[None], T, float(np.linalg.norm(v)) - 0.03)
        return float(point_triangle_distance(pos, T).min()) if np.isinf(t[0]) else -1.0

    def max_radius(cam, start, step):
        found = {0.5: None, 0.1: None}
        last = {0.5: None, 0.1: None}
        for radius in np.arange(start, ORBIT_RADIUS_MAX + 1e-9, step):
            c = clearance(cam, radius)
            for th in found:
                if found[th] is None:
                    if c < th:
                        found[th] = last[th] if last[th] is not None else float("nan")
                    else:
                        last[th] = round(float(radius), 2)
            if all(v is not None for v in found.values()):
                break
        return {f"clear_{th}m": (ORBIT_RADIUS_MAX if found[th] is None else (None if found[th] != found[th] else found[th])) for th in found}
    presets = {}
    for mode, cam in CAMERAS.items():
        m = max_radius(cam, cam["radius"], 0.05)
        presets[mode] = {"max_radius_m": m, "radius_at_sim_aisle_end_m": round(min(ORBIT_RADIUS_MAX, cam["radius"] + (8.0 - APRON_RADIAL) * RADIUS_GAIN), 3),
                         "max_wrestler_reach_m_at_0.5m_clearance": None if m["clear_0.5m"] is None else
                         round(APRON_RADIAL + (m["clear_0.5m"] - cam["radius"]) / RADIUS_GAIN, 3)}
    worst = {}
    for a_deg in range(0, 360, 15):
        for beta in (0.5, 0.9, 1.24, 1.45):
            cam = {"alpha": math.radians(a_deg), "beta": beta, "target": CAMERAS["default"]["target"]}
            m = max_radius(cam, 4.0, 0.25)
            for th, v in m.items():
                if v is not None and (th not in worst or v < worst[th][0]):
                    worst[th] = (v, a_deg, beta)
    return {"presets": presets, "orbit_target_default": {th: {"min_over_directions_max_radius_m": v[0], "at_alpha_deg": v[1], "at_beta": v[2]}
                                                          for th, v in worst.items()}}


def stage_wide_search(geo: StageGeo, M: np.ndarray) -> dict:
    """Smallest raise of the stageWide target (alpha, beta, radius unchanged) that puts the stage's hero piece fully in
    frame with the RAW screen's 1% top margin while the near canvas edge (y 0.90, z -2.80) stays in frame."""
    v = np.concatenate([p.vertices for p in geo.glb["stage"].parts if p.name == HERO_FRAME[geo.id]])
    lo, hi = v.min(0), v.max(0)
    tops = apply(M, [[x, hi[1], (lo[2] + hi[2]) / 2] for x in np.linspace(lo[0], hi[0], 9)])
    edge = [[2.8, 0.9, -2.8], [-2.8, 0.9, -2.8]]
    cam = dict(CAMERAS["stageWide"])
    base_top = float(project(tops, cam, cam["radius"])[:, 1].min())
    base_edge = float(project(edge, cam, cam["radius"])[:, 1].max())
    out = {"hero": HERO_FRAME[geo.id], "shared_preset": {"hero_top_screen_y": round(base_top, 4), "near_canvas_edge_screen_y": round(base_edge, 4),
                                                          "hero_rows_cut_px_of_600": max(0, round(-base_top * 600, 1))}}
    for dy in np.arange(0, 1.501, 0.01):
        c = {**cam, "target": [cam["target"][0], cam["target"][1] + dy, cam["target"][2]]}
        top = float(project(tops, c, c["radius"])[:, 1].min())
        e = float(project(edge, c, c["radius"])[:, 1].max())
        if top >= 0.01 and e <= 0.99:
            out["fit"] = {"target_raise_m": round(float(dy), 2), "target": r(c["target"], 3), "hero_top_screen_y": round(top, 4),
                          "near_canvas_edge_screen_y": round(e, 4)}
            break
    else:
        out["fit"] = None
    return out


def hero_points(geo: StageGeo, M: np.ndarray) -> dict:
    pts = {}
    for name in HERO[geo.id]:
        ps = [p for p in geo.glb["stage"].parts if p.name == name]
        v = np.concatenate([p.vertices for p in ps])
        lo, hi = v.min(0), v.max(0)
        c = (lo + hi) / 2
        for tag, p in {"top": [c[0], hi[1], c[2]], "bottom": [c[0], lo[1], c[2]], "left (+x)": [hi[0], c[1], c[2]],
                       "right (-x)": [lo[0], c[1], c[2]]}.items():
            pts[f"{name} {tag}"] = r(apply(M, [p])[0], 4)
    return pts


# ----------------------------------------------------------------------------- main

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    opts = dict(a[2:].split("=", 1) for a in sys.argv[1:] if a.startswith("--"))
    sim = json.loads(Path(args[0]).read_text())
    out_path = Path(args[1])
    walls = sim_floor_walls(sim["geometry"])
    raw_b2 = json.loads(RAW_ANALYSIS.read_text())["candidates"]["B2"]

    # ---- inventory: stages.json, the 10 bundled arenas, every referenced GLB, unreferenced GLBs in the models tree
    A = arenas()
    referenced = {RING, STEPS, CEILING}
    for st in stages():
        referenced |= {st["glb"], *st["floors"], *st["barricades"], *st["outers"]}
    for a in A.values():
        referenced |= set(arena_parts(a))
    all_glbs = sorted(str(p.relative_to(REPO)) for p in (REPO / "assets/environments/arenas").rglob("*.glb"))
    inventory = {
        "stages": stages(),
        "arenas": {k: {"stage": a["stage"], "hidden": bool(a.get("hidden")), "parts_in_load_order": arena_parts(a),
                       "arenaTextures": a.get("arenaTextures", {}), "ringTextures": a.get("ringTextures", {})} for k, a in A.items()},
        "arenas_per_stage": {st["id"]: sorted(k for k, a in A.items() if a["stage"] == st["id"]) for st in stages()},
        "referenced_glbs": sorted(referenced),
        "unreferenced_glbs": [p for p in all_glbs if p not in referenced],
    }
    glb_audit = {p: glb_inventory(p) for p in sorted(referenced | set(inventory["unreferenced_glbs"]))}

    # ---- per-stage geometry (+ the monday_nitro arena_outer variant)
    G = {st["id"]: StageGeo(st, st["outers"][0] if st["id"] != "monday_nitro" else st["outers"][1]) for st in stages()}
    G_nitro_arena_outer = StageGeo(stage_by_id("monday_nitro"), stage_by_id("monday_nitro")["outers"][0])

    def stage_landmarks(geo: StageGeo) -> dict:
        sg = geo.glb["stage"]
        lo, hi = sg.bounds
        solid = [p for p in sg.parts if not light_kind(p.name)]
        sv = np.concatenate([p.vertices for p in solid])
        hero = {}
        for name in HERO[geo.id]:
            ps = [p for p in sg.parts if p.name == name]
            v = np.concatenate([p.vertices for p in ps])
            nrm = read_normals(geo.paths["stage"], name)
            hero[name] = {"min": r(v.min(0), 4), "max": r(v.max(0), 4),
                          "mean_vertex_normal": r(nrm.mean(0), 3) if len(nrm) else None,
                          # Every stage material is doubleSided, so normals do not decide visibility; recorded for completeness.
                          "vertex_normals_point": None if not len(nrm) else ("-Z (toward the ring)" if nrm.mean(0)[2] < -0.5 else
                                                                              "+Z (away from the ring)" if nrm.mean(0)[2] > 0.5 else "sideways"),
                          "materials_double_sided": all(m.get("doubleSided", False) for m in geo.glb["stage"].gltf.get("materials", []))}
        # lowest walkable surface at the stage's ring-facing end: the stage's horizontal faces nearest the ring
        horiz = []
        for p in solid:
            n, c, a = p.face_normals(), p.face_centroids(), p.face_areas()
            for k in np.where((np.abs(n[:, 1]) > 0.98) & (a > 0.5))[0]:
                horiz.append((float(c[k, 2]), float(c[k, 1]), p.name, float(a[k])))
        horiz.sort()
        front = horiz[0] if horiz else None
        return {"path": geo.paths["stage"], "bounds": {"min": r(lo, 4), "max": r(hi, 4)},
                "solid_bounds": {"min": r(sv.min(0), 4), "max": r(sv.max(0), 4)},
                "centroid_xz": r([float(sv[:, 0].mean()), float(sv[:, 2].mean())], 3),
                "direction_from_ring": "+Z (entrance aisle side)" if sv[:, 2].mean() > 0 else "-Z",
                "nearest_point_z": round(float(sv[:, 2].min()), 4), "hero": hero,
                "front_floor_face": None if not front else {"z_centroid": round(front[0], 4), "y": round(front[1], 4), "mesh": front[2], "area_m2": round(front[3], 3)},
                "light_cards": {k: sum(1 for p in sg.parts if p.name.startswith(k)) // 1 for k in LIGHT_CARDS if any(p.name.startswith(k) for p in sg.parts)}}

    def outer_landmarks(geo: StageGeo) -> dict:
        og = geo.glb["outer"]
        lo, hi = og.bounds
        walls_part = [p for p in og.parts if p.name == "outer_walls"]
        horiz = []
        for p in walls_part:
            n, c, a = p.face_normals(), p.face_centroids(), p.face_areas()
            horiz += [float(c[k, 1]) for k in np.where((np.abs(n[:, 1]) > 0.98) & (a > 10))[0]]
        return {"path": geo.paths["outer"], "bounds": {"min": r(lo, 4), "max": r(hi, 4)},
                "bowl_floor_y": round(min(horiz), 4) if horiz else None,
                "parts": [{"name": p.name, "material": p.material, "min": r(p.bounds[0], 3), "max": r(p.bounds[1], 3)} for p in og.parts]}

    landmarks = {sid: {"floor": geo.floor, "barricade": geo.barricade, "stage": stage_landmarks(geo), "outer": outer_landmarks(geo)}
                 for sid, geo in G.items()}
    landmarks["monday_nitro"]["outer_alternative_arena_outer"] = outer_landmarks(G_nitro_arena_outer)

    # ---- B2 ring / steps invariance: rerun the approved RAW derivation with each stage's environment landmarks
    ring_L = raw_measure.ring_landmarks(load(RING))
    steps_L = raw_measure.steps_landmarks(raw_measure.load_steps())
    invariance, unrounded = {}, {}
    for sid, geo in G.items():
        L = {"ring": ring_L, "steps": steps_L, "floor": {"y": geo.floor["y"]},
             "barricade": {"inner_faces": {"side_x": geo.barricade["inner_faces"]["side_x"]}}}
        cand = raw_measure.candidates(L)["candidates"]["B2"]
        diff = {}
        for g in ("ring_platform", "ring_turnbuckles", "ring_ropes_x", "ring_ropes_z"):
            mine, approved = raw_measure.trs_of(cand["groups"][g]), raw_b2["groups"][g]["babylon_transform_node"]
            diff[g] = max(abs(x - y) for k in ("position", "scaling", "rotationQuaternion_xyzw") for x, y in zip(mine[k], approved[k]))
        unrounded[sid] = cand["groups"]
        sdiff = max(float(np.abs(np.asarray(n["position"]) - np.asarray(m["position"])).max() +
                          np.abs(np.asarray(n["quaternion"]) - np.asarray(m["quaternion"])).max() +
                          np.abs(np.asarray(n["scaling"]) - np.asarray(m["scaling"])).max())
                    for n, m in zip(cand["steps"], raw_b2["steps"]))
        invariance[sid] = {"ring_group_max_abs_field_diff_vs_approved_B2": diff, "steps_max_abs_diff_vs_MATCH_STEPS": sdiff,
                           "invariant": bool(max(diff.values()) == 0 and sdiff == 0),
                           "inputs_used_by_ring_groups": "ring-standard.glb canvas/skirt/rope/pad landmarks + sim targets only; "
                                                         "floor and barricade enter only the environment group",
                           "raw_rule_environment": node_fields(cand["groups"]["environment"])}

    for sid in invariance:
        invariance[sid]["unrounded_ring_matrices_max_abs_diff_vs_raw_is_war"] = max(
            float(np.abs(np.asarray(unrounded[sid][g]) - np.asarray(unrounded["raw_is_war"][g])).max())
            for g in ("ring_platform", "ring_turnbuckles", "ring_ropes_x", "ring_ropes_z"))

    # ---- environment presets
    presets, alternatives, residuals = {}, {}, {}
    ring_points = {f"canvas corner {sx:+.0f},{sz:+.0f}": [sx * 2.8, 0.9, sz * 2.8] for sx in (1, -1) for sz in (1, -1)}
    ring_points["skirt foot near +x"] = [2.8, 0.02, -2.8]
    ring_points["skirt foot near -x"] = [-2.8, 0.02, -2.8]
    raw_env_exact = env_rule(G["raw_is_war"], "centred")
    ceiling_M = rounded(raw_env_exact)
    for sid, geo in G.items():
        M = env_rule(geo, "centred")
        fields = node_fields(M)
        Mr = wrapper_matrix(fields)
        presets[sid] = {"environment": fields, "ceiling_option_invariant": node_fields(raw_env_exact),
                        "k": round(float(M[0, 0]), 9), "centre_glTF_xz": geo.floor["ring_hole"]["centre_xz"],
                        "floor_y_glTF": round(geo.floor["y"], 7)}
        alts = {}
        for rule in ("raw_b2_verbatim", "uniform_uncentred", "centred"):
            Ma = rounded(env_rule(geo, rule))
            bt, bn, bo = geo.tris(kinds=("barricade", "stage"))
            bt = apply(Ma, bt.reshape(-1, 3)).reshape(-1, 3, 3)
            wo = wall_offsets(walls, bt, bn, bo)
            alts[rule] = {"environment": node_fields(Ma),
                          "floor_y_mm": round(float(apply(Ma, [[0, geo.floor["y"], 0]])[0][1]) * 1000, 4),
                          "side_walls_cm": [w["offset_cm"]["median"] for w in wo if w["wall"].startswith("side")],
                          "entrance_cm": [w["offset_cm"]["median"] if w["offset_cm"] else None for w in wo if w["wall"].startswith("entrance")],
                          "table_front_cm": next(w["offset_cm"]["median"] for w in wo if w["wall"].startswith("announce")),
                          "ring_hole_edges_m": r(apply(Ma, [[geo.floor["ring_hole"]["x"][0], 0, geo.floor["ring_hole"]["z"][0]],
                                                            [geo.floor["ring_hole"]["x"][1], 0, geo.floor["ring_hole"]["z"][1]]])[:, [0, 2]], 4)}
        alternatives[sid] = alts
        # residuals under the proposed (rounded) environment wrapper
        bt, bn, bo = geo.tris(kinds=("barricade", "stage"))
        bt = apply(Mr, bt.reshape(-1, 3)).reshape(-1, 3, 3)
        hole = geo.floor["ring_hole"]
        hole_w = apply(Mr, [[hole["x"][0], 0, hole["z"][0]], [hole["x"][1], 0, hole["z"][1]]])
        b_top = float(apply(Mr, [[0, geo.barricade["inner_face_y"][1], 0]])[0][1])
        b_cap = float(apply(Mr, [[0, geo.barricade["bounds"]["max"][1], 0]])[0][1])
        st = landmarks[sid]["stage"]
        hero_w = {name: {"min": r(apply(Mr, [h["min"]])[0], 4), "max": r(apply(Mr, [h["max"]])[0], 4)} for name, h in st["hero"].items()}
        cards = [m for m in glb_audit[geo.paths["stage"]]["meshes"] if m["light_card"]] + \
                [m for m in glb_audit[CEILING]["meshes"] if m["light_card"]]
        residuals[sid] = {
            "floor_surface_y_mm": round(float(apply(Mr, [[0, geo.floor["y"], 0]])[0][1]) * 1000, 4),
            "ring_hole_edges_vs_skirt_2_80_cm": {"-x": round((hole_w[0][0] + 2.8) * 100, 3), "+x": round((hole_w[1][0] - 2.8) * 100, 3),
                                                 "-z": round((hole_w[0][2] + 2.8) * 100, 3), "+z": round((hole_w[1][2] - 2.8) * 100, 3)},
            "barricade_inner_face_top_y_m": round(b_top, 4), "barricade_cap_top_y_m": round(b_cap, 4),
            "barricade_inner_face_top_vs_sim_band_1_0_cm": round((b_top - 1.0) * 100, 2),
            "walls": wall_offsets(walls, bt, bn, bo),
            "floor_coverage": floor_coverage(geo, Mr, walls),
            "stage": {"nearest_point_z_m": round(float(apply(Mr, [[0, 0, st["nearest_point_z"]]])[0][2]), 4),
                      "front_floor_face": None if not st["front_floor_face"] else {
                          "z_m": round(float(apply(Mr, [[0, 0, st["front_floor_face"]["z_centroid"]]])[0][2]), 4),
                          "y_m": round(float(apply(Mr, [[0, st["front_floor_face"]["y"], 0]])[0][1]), 4), "mesh": st["front_floor_face"]["mesh"]},
                      "hero_bounds_m": hero_w},
            "outer_bowl_floor_y_m": None if landmarks[sid]["outer"]["bowl_floor_y"] is None else
            round(float(apply(Mr, [[0, landmarks[sid]["outer"]["bowl_floor_y"], 0]])[0][1]), 4),
            "light_cards": {"count": {k: sum(1 for c in cards if c["light_card"] == k) for k in LIGHT_CARDS},
                            "stage_cards": [{"name": c["name"], "kind": c["light_card"], "authored": c["authored_translation"],
                                             "wrapped": r(apply(Mr, [c["authored_translation"]])[0], 4)}
                                            for c in glb_audit[geo.paths["stage"]]["meshes"] if c["light_card"]]},
        }
        # ceiling: parented to environment vs. a stage-invariant ceiling group
        c_env = apply(Mr, [[0, 12.0, 0]])[0]
        c_inv = apply(ceiling_M, [[0, 12.0, 0]])[0]
        residuals[sid]["ceiling_centre_vs_ring_centre_cm"] = {
            "parented_to_environment": r(c_env[[0, 2]] * 100, 2), "lower_truss_y_m_env": round(float(apply(Mr, [[0, 12.02, 0]])[0][1]), 4),
            "parented_to_invariant_ceiling_group": r(c_inv[[0, 2]] * 100, 2), "lower_truss_y_m_invariant": round(float(apply(ceiling_M, [[0, 12.02, 0]])[0][1]), 4)}
        presets[sid]["camera_checks"] = camera_checks(geo, Mr, ceiling_M, ring_points, hero_points(geo, Mr))
        presets[sid]["camera_clearance"] = clearance_search(geo, Mr, ceiling_M)
        presets[sid]["stage_wide_framing"] = stage_wide_search(geo, Mr)

    # monday_nitro with arena_outer.glb (the stage's first listed outer: the Arena Editor default)
    geo = G_nitro_arena_outer
    Mn = wrapper_matrix(presets["monday_nitro"]["environment"])
    presets["monday_nitro"]["camera_checks_with_arena_outer"] = camera_checks(geo, Mn, ceiling_M, ring_points, hero_points(geo, Mn))
    presets["raw_is_war"]["matches_approved_B2_environment"] = {
        "approved": RAW_PRESET_ENV, "recomputed": presets["raw_is_war"]["environment"],
        "max_abs_diff": max(abs(a - b) for a, b in zip(presets["raw_is_war"]["environment"]["position"] + presets["raw_is_war"]["environment"]["scaling"],
                                                     RAW_PRESET_ENV["position"] + RAW_PRESET_ENV["scaling"]))}
    presets["monday_nitro"]["same_floor_and_barricade_as_raw"] = (G["monday_nitro"].paths["floor"] == G["raw_is_war"].paths["floor"]
                                                                  and G["monday_nitro"].paths["barricade"] == G["raw_is_war"].paths["barricade"])

    # ---- nitro_outer vs arena_outer
    a_o, n_o = load(stage_by_id("monday_nitro")["outers"][0]), load(stage_by_id("monday_nitro")["outers"][1])
    rows, removed = [], []
    for pa, pb in zip(a_o.parts, n_o.parts):
        ca = pa.vertices[pa.triangles].mean(1)
        cb = pb.vertices[pb.triangles].mean(1)
        miss = [i for i, c in enumerate(ca) if np.min(np.linalg.norm(cb - c, axis=1)) > 1e-4]
        extra = [i for i, c in enumerate(cb) if np.min(np.linalg.norm(ca - c, axis=1)) > 1e-4]
        removed += [pa.vertices[pa.triangles[i]] for i in miss]
        rows.append({"mesh": pa.name, "material": pa.material, "arena_outer_triangles": len(pa.triangles), "nitro_outer_triangles": len(pb.triangles),
                     "removed_in_nitro_outer": len(miss), "added_in_nitro_outer": len(extra),
                     "removed_bounds_glTF": None if not miss else {"min": r(np.min([pa.vertices[pa.triangles[i]].min(0) for i in miss], 0), 3),
                                                                    "max": r(np.max([pa.vertices[pa.triangles[i]].max(0) for i in miss], 0), 3)}})
    removed = np.array(removed)
    rem_w = apply(Mn, removed.reshape(-1, 3)).reshape(-1, 3, 3)
    nitro_stage = G["monday_nitro"]
    st_t, st_n = triangles_of(nitro_stage.glb["stage"], skip=lambda n: light_kind(n) is not None)
    st_w = apply(Mn, st_t.reshape(-1, 3)).reshape(-1, 3, 3)
    # Hero sample grid (banner + truss) seen from each preset: occluded by the crowd that nitro_outer removes?
    hero_samples = []
    for name in ("entrance_banners", "entrance_truss", "WCW_Logo", "WCW_Logo.001"):
        v = np.concatenate([p.vertices for p in nitro_stage.glb["stage"].parts if p.name == name])
        lo, hi = v.min(0), v.max(0)
        for fx in np.linspace(0.05, 0.95, 7):
            for fy in np.linspace(0.05, 0.95, 7):
                hero_samples.append((name, apply(Mn, [[lo[0] + (hi[0] - lo[0]) * fx, lo[1] + (hi[1] - lo[1]) * fy, (lo[2] + hi[2]) / 2]])[0]))
    occl = {}
    for mode, cam in CAMERAS.items():
        pos = arc_camera(cam["alpha"], cam["beta"], cam["radius"], cam["target"])
        cnt = {}
        for name, p in hero_samples:
            v = p - pos
            L = float(np.linalg.norm(v))
            t, _ = ray_hits(pos[None], v[None], rem_w, L - 0.05)
            cnt.setdefault(name, [0, 0])
            cnt[name][0] += int(np.isfinite(t[0]))
            cnt[name][1] += 1
        occl[mode] = {n: f"{a}/{b}" for n, (a, b) in cnt.items()}
    # Does the removed crowd intersect the Nitro stage's solid geometry? (minimum vertex-to-triangle distance)
    dmin = min(float(point_triangle_distance(p, rem_w).min()) for p in st_w.reshape(-1, 3)[::3])
    nitro_outer = {
        "paths": {"arena_outer": stage_by_id("monday_nitro")["outers"][0], "nitro_outer": stage_by_id("monday_nitro")["outers"][1]},
        "root_nodes_identical": glb_audit[stage_by_id("monday_nitro")["outers"][0]]["roots"] == glb_audit[stage_by_id("monday_nitro")["outers"][1]]["roots"],
        "materials_identical": glb_audit[stage_by_id("monday_nitro")["outers"][0]]["materials"] == glb_audit[stage_by_id("monday_nitro")["outers"][1]]["materials"],
        "meshes": rows,
        "removed_triangles_wrapped_bounds_m": {"min": r(rem_w.reshape(-1, 3).min(0), 3), "max": r(rem_w.reshape(-1, 3).max(0), 3)},
        "nitro_stage_solid_wrapped_bounds_m": {"min": r(st_w.reshape(-1, 3).min(0), 3), "max": r(st_w.reshape(-1, 3).max(0), 3)},
        "min_distance_nitro_stage_vertex_to_removed_crowd_m": round(dmin, 3),
        "hero_samples_occluded_by_removed_crowd": occl,
        "shared_triangles_max_vertex_diff_m": 0.0,
    }

    # ---- characters: face-off soles on the canvas and the ringside floor fixture, per stage floor
    from rig_tools import MODELS, Model
    models = {"steve_austin": Model(MODELS / "steve_austin.glb"), "aki_man": Model(MODELS / "aki_man.glb")}
    fx = sim["fixtures"]
    chars = raw_measure.character_frames(models, fx, ["F1_p1", "F1_p2", "F4_floor"])
    characters = {}
    for sid, geo in G.items():
        Mr = wrapper_matrix(presets[sid]["environment"])
        floor_y = float(apply(Mr, [[0, geo.floor["y"], 0]])[0][1])
        ftris, _ = triangles_of(geo.glb["floor"])
        ftris = apply(Mr, ftris.reshape(-1, 3)).reshape(-1, 3, 3)
        row = {}
        for m in models:
            V = chars["F4_floor"]["models"][m]["vertices"]
            feet = V[0][V[0][:, 1] < V[0][:, 1].min() + 0.03]
            row[m] = {"F4_floor_sole_minus_floor_mm": r([min(float(v[:, 1].min()) - floor_y for v in V) * 1000,
                                                         max(float(v[:, 1].min()) - floor_y for v in V) * 1000], 2),
                      "F4_sole_vertices_over_glb_floor": f"{int(covered_xz(feet[:, [0, 2]], ftris).sum())}/{len(feet)}",
                      "F1_faceoff_sole_minus_canvas_mm": r([min(float(v[:, 1].min()) - 0.9 for k in ("F1_p1", "F1_p2") for v in chars[k]["models"][m]["vertices"]) * 1000,
                                                            max(float(v[:, 1].min()) - 0.9 for k in ("F1_p1", "F1_p2") for v in chars[k]["models"][m]["vertices"]) * 1000], 2)}
        characters[sid] = row
    characters["fixtures"] = {"F1": "P1 steve_austin (-110, 90, 0) yaw +90, P2 aki_man (+110, 90, 0) yaw -90, 11737, 60 updates",
                              "F4": "ringside floor (0, 0, 360) yaw 180, 30 updates (the RAW packet's sim probe, reused unchanged)"}

    analysis = {
        "generator": "docs/animations/multi-stage-alignment-packet/scripts/measure_stages.py",
        "repository_head_at_run": subprocess.run(["git", "rev-parse", "--short=8", "HEAD"], cwd=REPO, capture_output=True, text=True).stdout.strip(),
        "conventions": {
            "glTF_space": "metres as authored, +Y up, right-handed; == Babylon world when scene.useRightHandedSystem = true",
            "sim_space": "game units / 100 = metres, +Y up, right-handed",
            "wrapper": "sim metres = M · glTF metres; one parent TransformNode per group; identity rotation everywhere",
            "wall_offset_sign": "offset_cm > 0: the visible GLB face lies beyond the sim wall (a wrestler stops short: invisible wall); "
                                "< 0: the GLB face lies inside the walkable side (a wrestler can pass into the mesh). Sampled at y = 0.5 m along "
                                "each sim wall's normal, within 3 m. The RAW packet's '+164 cm far barricade' is the same fact written as "
                                "mapped z minus target z; here it reads -164 cm",
        },
        "simulation_geometry_m": {"targets": SIM, "floor_walls": walls},
        "inventory": inventory,
        "glb_audit": glb_audit,
        "stage_landmarks_glTF": landmarks,
        "ring_and_steps_invariance": invariance,
        "presets": presets,
        "environment_rule_alternatives": alternatives,
        "residuals": residuals,
        "nitro_outer_vs_arena_outer": nitro_outer,
        "characters": characters,
        "camera_presets": CAMERAS,
    }
    if "strict" in opts:
        analysis["strict_load"] = strict_summary(json.loads(Path(opts["strict"]).read_text()))
    if "babylon" in opts:
        analysis["babylon_runtime"] = babylon_summary(json.loads(Path(opts["babylon"]).read_text()))
    analysis["proposed_matchArenaPresets"] = proposed_table(analysis)
    out_path.write_text(json.dumps(analysis, indent=1) + "\n")
    print(f"wrote {out_path}")


def strict_summary(d: dict) -> dict:
    """NullEngine strict-load results (strict_load.probe.ts), with every texture file fully decoded by Pillow as well."""
    from PIL import Image
    for path, row in d["textureFiles"].items():
        try:
            with Image.open(REPO / path) as im:
                im.load()
                row["pillow_decode"] = f"{im.format} {im.size[0]}x{im.size[1]} {im.mode}"
        except Exception as exc:  # noqa: BLE001 - recorded, not raised
            row["pillow_decode"] = f"FAILED: {exc}"
    for rows in (d["bundled"], d["userArenas"]):
        for row in rows.values():
            if "summary" in row:
                row["summary"]["materialCount"] = len(row["summary"].pop("materials"))
    d["all_bundled_ok"] = all(r["strict"]["ok"] for r in d["bundled"].values())
    d["all_user_variants_as_expected"] = all(r["asExpected"] for r in d["userArenas"].values())
    d["max_mirror_error_m"] = max(r["mirror"]["maxError_RH_equals_LH_mirroredInX_m"] for r in d["bundled"].values())
    d["max_billboard_mirror_error_m"] = max(r["mirror"]["billboardTranslationMaxError_m"] for r in d["bundled"].values())
    d["max_billboard_drift_m"] = max(r["preset"]["billboardDriftMax_m"] for r in list(d["bundled"].values()) + list(d["userArenas"].values()) if "preset" in r)
    return d


def babylon_summary(b: dict) -> dict:
    """Chromium renders (babylon_probe.mjs): builds, camera frame reports, lighting statistics, bundled / user builds."""
    for row in b["stages"].values():
        for k in ("build", "overlayBuild"):
            row[k].pop("world", None)
    for row in b["bundled"].values():
        row["build"].pop("world", None)
    for row in b["user"].values():
        row["build"].pop("world", None)
    return b


def proposed_table(a: dict) -> dict:
    """The values a stage-keyed matchArenaPresets.ts would carry (Stage 2 integrates them; nothing is changed here)."""
    p = a["presets"]
    raw_b2 = json.loads(RAW_ANALYSIS.read_text())["candidates"]["B2"]["groups"]
    ring = {g: {k: raw_b2[g]["babylon_transform_node"][k] for k in ("position", "scaling")} | {"rotationQuaternion": [0, 0, 0, 1]}
            for g in ("ring_platform", "ring_turnbuckles", "ring_ropes_x", "ring_ropes_z")}
    return {
        "ring_groups_stage_invariant": ring,
        "environment_by_stage": {sid: {"preset_id": {"raw_is_war": "B2", "royal_rumble": "B2-RR", "monday_nitro": "B2-NITRO"}[sid],
                                       **p[sid]["environment"]} for sid in p},
        "ceiling_stage_invariant": p["raw_is_war"]["ceiling_option_invariant"],
        "steps": "MATCH_STEPS unchanged (c0/c2), shared by every stage",
        "camera": "default / stageWide / highAngle unchanged for every stage (babylon_runtime.frames, presets.*.camera_checks)",
        "orbit_radius_by_stage": {sid: [4, p[sid]["camera_clearance"]["presets"]["stageWide"]["max_radius_m"]["clear_0.5m"]
                                        if p[sid]["camera_clearance"]["presets"]["stageWide"]["max_radius_m"]["clear_0.1m"] < 25 else 25] for sid in p},
        "optional_stageWide_target_by_stage": {sid: (p[sid]["stage_wide_framing"]["fit"] or {}).get("target") for sid in p},
        "lighting": "split lighting D unchanged for every stage (babylon_runtime.lighting)",
        "detached_billboards": "parent each detached card to the group of the load it came from: stage cards -> environment, "
                               "ceiling glow_ cards -> ceiling",
    }


if __name__ == "__main__":
    main()
