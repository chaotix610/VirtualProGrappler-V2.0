"""Blender 5.0.1 headless study for the dazed-counter / state-104 roll-away packet (factory startup, nothing saved).

    /opt/blender/blender -b --factory-startup --python-exit-code 1 --python blender_study.py -- <work_dir>

Reads <work_dir>/prepare.json and inputs.npz (prepare.py), creates only the new scene "VPG Dazed Counter Review",
and writes <work_dir>/study.json plus Workbench tiles and manifests in <work_dir>/raw/. Engine metres (+Y up) map
to Blender as (x, y, z) -> (x, -z, y). No GLB goes through Blender's importer: bodies are the animation GLBs' own
reference (Austin) mesh, the ring props are ring-standard.glb meshes after the B2 wrapper, the barricade and steps
are barricade.glb / ring-steps.glb after the match-scene transforms (all prepared by prepare.py).

Part A (BVH): every representative set-up is placed in the world from its simulated per-update positions (wall
push included) and checked per frame (29 roll frames plus the state-48 stance) with BVHTree.overlap against the
platform, ropes, posts, turnbuckles, barricade and steps groups. Also per frame: the deepest vertex under the
surface (canvas +0.90 m in the ring, floor 0 outside), and for ring set-ups the furthest vertex beyond a rope line
(|x| or |z| > 2.30 m).
Part B (renders): start seams (each dazed-family source pose against 11887 frame 0 at the same body position and
yaw), end seams (11887's last frame against 12519 / 11737 frame 0 at the engine end turn, and the state-6 roll
15320 for comparison), the 11887 / 15320 / 12105 candidate comparison and the representative path strobes.
"""
import json
import math
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Dazed Counter Review"
ROPE, SKIRT = 2.30, 2.80
GROUPS = ("platform", "ropes", "posts", "turnbuckles", "barricade", "steps")
COLORS = {"platform": (0.62, 0.70, 0.82, 1.0), "ropes": (0.85, 0.15, 0.15, 1.0), "posts": (0.25, 0.25, 0.28, 1.0),
          "turnbuckles": (0.20, 0.30, 0.65, 1.0), "barricade": (0.35, 0.35, 0.38, 1.0),
          "steps": (0.55, 0.45, 0.35, 1.0)}
ROLL, OTHER, STAND, SOURCE = (1.0, 0.45, 0.30, 1.0), (0.30, 0.55, 1.0, 1.0), (0.25, 0.75, 0.35, 1.0), (0.30, 0.55, 1.0, 1.0)
VIEWS = {"front": [0.0, 0.12, 1.0], "left side (+X)": [1.0, 0.12, 0.0], "top": [0.0, 1.0, 0.0001],
         "three-quarter": [1.0, 0.7, 1.0]}


def eng2bl(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def rot_y(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def bvh(verts, tris):
    return BVHTree.FromPolygons(np.asarray(verts, float).tolist(), np.asarray(tris).tolist(), all_triangles=True)


def place(V, yaw, pos_cm, base_y):
    return rot_y(V, yaw) + np.array([pos_cm[0] / 100.0, base_y, pos_cm[1] / 100.0])


def setup_frames(s, data, turn):
    """World vertices per frame of one set-up: 29 roll frames, then the 48 stance (12519 frame 0)."""
    V = data["roll_local"]
    out = [place(V[f], s["yaw_deg"], p, s["base_y_m"]) for f, p in enumerate(s["positions_cm"])]
    out.append(place(data["dst_12519"], s["yaw_deg"] + turn, s["stand_48_position_cm"], s["base_y_m"]))
    return out


def platform_depth(V):
    """Deepest vertex inside the visual platform box (|x|, |z| < 2.80, y < 0.90), metres."""
    inside = (np.abs(V[:, 0]) < SKIRT) & (np.abs(V[:, 2]) < SKIRT) & (V[:, 1] < 0.90)
    if not inside.any():
        return 0.0
    W = V[inside]
    return float(np.minimum(np.minimum(SKIRT - np.abs(W[:, 0]), SKIRT - np.abs(W[:, 2])), 0.90 - W[:, 1]).max())


def wall_depth(Vcm, w):
    """Furthest vertex (cm) behind one combat wall line within its span and height band (0 when none)."""
    a, b, n = np.asarray(w["a"], float), np.asarray(w["b"], float), np.asarray(w["normal"], float)
    xz = Vcm[:, [0, 2]]
    d = b - a
    t = ((xz - a) @ d) / float(d @ d)
    signed = (xz - a) @ n
    y0, y1 = w["band_cm"]
    m = (t >= 0) & (t <= 1) & (Vcm[:, 1] >= y0) & (Vcm[:, 1] <= y1)
    return round(float(max(0.0, -signed[m].min())) if m.any() else 0.0, 1)


def part_a(prep, data, props):
    tris = data["tris"]
    turn = prep["engine_end_turn_deg"]
    out = {}
    for key, s in prep["setups"].items():
        frames = setup_frames(s, data, turn)
        hits = {g: [] for g in props.trees}
        under, beyond, skirt = [], [], []
        walls = {w["name"]: [] for w in s["touched_wall_lines_cm"]}
        for f, W in enumerate(frames):
            T = bvh(W, tris)
            for g, PT in props.trees.items():
                if T.overlap(PT):
                    hits[g].append(f)
            under.append(round(float(max(0.0, s["base_y_m"] - W[:, 1].min()) * 100), 1))
            if s["surface"] == "ring":
                beyond.append(round(float(max(0.0, np.abs(W[:, [0, 2]]).max() - ROPE) * 100), 1))
            else:
                skirt.append(round(platform_depth(W) * 100, 1))
            for w in s["touched_wall_lines_cm"]:
                walls[w["name"]].append(wall_depth(W * 100.0, w))
        row = {"frames": len(frames), "frame_labels": "0-28 roll, 29 = state-48 stance",
               "overlap_frames": hits, "below_surface_cm_per_frame": under,
               "max_below_surface_cm": max(under),
               "beyond_touched_combat_walls_cm": {k: {"max": max(v), "per_frame": v} for k, v in walls.items()}}
        if beyond:
            row["beyond_rope_line_cm_per_frame"] = beyond
            row["max_beyond_rope_line_cm"] = max(beyond)
        if skirt:
            row["into_platform_box_cm_per_frame"] = skirt
            row["max_into_platform_box_cm"] = max(skirt)
        out[key] = row
        print(f"  A {key}: overlaps {{{', '.join(f'{g}: {len(v)}' for g, v in hits.items() if v)}}} "
              f"below surface {row['max_below_surface_cm']} cm"
              + (f", beyond rope line {row['max_beyond_rope_line_cm']} cm" if beyond else "")
              + (f", into platform box {row['max_into_platform_box_cm']} cm" if skirt else "")
              + ", beyond touched walls " + str({k: v["max"] for k, v in row["beyond_touched_combat_walls_cm"].items()}),
              flush=True)
    return out


def merge(parts):
    vs, ts, base = [], [], 0
    for v, t in parts:
        vs.append(v)
        ts.append(t + base)
        base += len(v)
    return np.concatenate(vs), np.concatenate(ts)


class Props:
    """Prop meshes (prepare.json prop_meshes order) and one BVH tree per group."""
    def __init__(self, prep, data):
        self.items = [(m["group"], np.asarray(m["centroid_m"], float), data[f"pm{i}_v"], data[f"pm{i}_t"])
                      for i, m in enumerate(prep["prop_meshes"])]
        self.trees = {g: bvh(*merge([(v, t) for gg, _, v, t in self.items if gg == g])) for g in GROUPS}

    def visible(self, groups, view_dir, centre, cull):
        """Merged meshes per group; with cull, rope/post/turnbuckle meshes nearer the camera than the bodies are
        left out so the side views are not hidden behind the near ropes."""
        d = np.asarray(view_dir, float)
        d = np.array([d[0], 0.0, d[2]])
        out = {}
        for g in groups:
            parts = []
            for gg, cen, v, t in self.items:
                if gg != g:
                    continue
                if cull and g in ("ropes", "posts", "turnbuckles") and float((cen - centre) @ d) > 0.0:
                    continue
                parts.append((v, t))
            if parts:
                out[g] = merge(parts)
        return out


# ----------------------------------------------------------------------------- rendering
def mesh_obj(sc, name, verts, tris, color):
    me = bpy.data.meshes.new(name)
    me.from_pydata(eng2bl(verts).tolist(), [], np.asarray(tris).tolist())
    me.update()
    obj = bpy.data.objects.new(name, me)
    obj.color = color
    sc.collection.objects.link(obj)
    return obj


def floor_obj(sc, y):
    v = np.array([[-9, y, -9], [9, y, -9], [9, y, 9], [-9, y, 9]], float)
    return mesh_obj(sc, "floor", v, [(0, 2, 1), (0, 3, 2)], (0.86, 0.87, 0.89, 1.0))


def remove(objs):
    for o in objs:
        me = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.meshes.remove(me)


def aim(cam, verts, view_dir, margin):
    lo, hi = verts.min(0) - margin, verts.max(0) + margin
    centre = (lo + hi) / 2
    d = np.asarray(view_dir, float)
    d /= np.linalg.norm(d)
    up = np.array([0.0, 0.0, -1.0]) if abs(d[1]) > 0.99 else np.array([0.0, 1.0, 0.0])
    right = np.cross(up, d)
    right /= np.linalg.norm(right)
    up2 = np.cross(d, right)
    corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
    cam.data.ortho_scale = max(np.ptp(corners @ right), np.ptp(corners @ up2)) * 1.04
    cam.location = mathutils.Vector(eng2bl(centre + d * 40).tolist())
    basis = mathutils.Matrix([eng2bl(right).tolist(), eng2bl(up2).tolist(), eng2bl(d).tolist()]).transposed()
    cam.rotation_euler = basis.to_euler()


def render(sc, cam, props, rows, raw_dir, sheet):
    os.makedirs(raw_dir, exist_ok=True)
    manifest = []
    for row in rows:
        for ti, tile in enumerate(row["tiles"]):
            allv = np.concatenate([b for b, _, _ in tile["bodies"]])
            aim(cam, allv, tile["view"], tile.get("margin", 0.15))
            top = abs(np.asarray(tile["view"], float)[1]) > 0.99 * np.linalg.norm(tile["view"])
            shown = props.visible(row.get("props", []), tile["view"], (allv.min(0) + allv.max(0)) / 2, not top)
            objs = [mesh_obj(sc, f"prop_{g}", v, t, COLORS[g]) for g, (v, t) in shown.items()]
            objs.append(floor_obj(sc, row.get("floor_y", 0.0)))
            objs += [mesh_obj(sc, f"b{k}", v, t, col) for k, (v, t, col) in enumerate(tile["bodies"])]
            path = os.path.join(raw_dir, f"{sheet}_{row['id']}_{ti}.png")
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True, scene=sc.name)
            manifest.append({"row": row["id"], "label": row["label"], "file": os.path.basename(path),
                             "title": tile["title"]})
            remove(objs)
    json.dump(manifest, open(os.path.join(raw_dir, f"{sheet}_manifest.json"), "w"), indent=1)
    print(f"rendered {len(manifest)} tiles for {sheet}", flush=True)


def seam_rows(prep, data):
    tris = data["tris"]
    C0 = data["roll_local"][0]
    rows = []
    for i, (label, sf) in enumerate(prep["seam_frames"].items()):
        S = data[sf["array"]]
        tiles = [{"title": v, "view": d, "bodies": [(S, tris, SOURCE), (C0, tris, ROLL)]}
                 for v, d in VIEWS.items() if v != "three-quarter"]
        rows.append({"id": f"s{i}", "tiles": tiles,
                     "label": f"{label}: {sf['file']} frame {sf['frame']} (blue, the source's median keep-yaw seam, "
                              f"{sf['keep_yaw_cm']} cm mean joint distance) and 11887 frame 0 (orange) at the same "
                              f"body position and yaw"})
    return rows


def end_rows(prep, data, measure):
    tris = data["tris"]
    turn = prep["engine_end_turn_deg"]
    last = data["roll_local"][-1]
    rows = []
    for i, (ref, name) in enumerate(((12519, "48 back to stance 12519"), (11737, "1 standing 11737 (movement style 0)"))):
        D = rot_y(data[f"dst_{ref}"], turn)
        seam = measure["end_seams"]["11887"][name]
        tiles = [{"title": v, "view": d, "bodies": [(last, tris, ROLL), (D, tris, STAND)]}
                 for v, d in VIEWS.items() if v != "three-quarter"]
        rows.append({"id": f"e{i}", "tiles": tiles,
                     "label": f"11887 last frame (orange, root motion extracted) and {ref} frame 0 (green) at the engine "
                              f"end turn {turn} deg: {seam['engine_end_turn_cm']} cm world mean, pelvis offset "
                              f"{seam['pelvis_offset_m']} m (best yaw {seam['best_yaw_about_origin_deg']} deg)"})
    # The state-6 roll for comparison (move-CSV turn).
    seam = measure["end_seams"]["15320"]["48 back to stance 12519"]
    rows.append({"id": "e2", "label": f"For comparison, the shipped state-6 Roll 15320's last frame (blue) and 12519 frame 0 "
                                      f"(green) at its -160 deg move-CSV turn: {seam['engine_end_turn_cm']} cm world mean",
                 "tiles": [{"title": v, "view": d, "bodies": [(data["cmp_15320_local_last"], tris, OTHER),
                                                             (rot_y(data["dst_12519"], -160.0), tris, STAND)]}
                           for v, d in VIEWS.items() if v != "three-quarter"]})
    return rows


def candidate_rows(prep, data, measure):
    tris = data["tris"]
    A, B, Dg = data["roll_clip"], data["cmp_15320_clip"], data["dodge_12105_clip"]
    rel = measure["rotation_15320_to_11887"]
    frames = [0, 7, 14, 21, 28]
    rows = []
    for i, (view, d) in enumerate((("top", VIEWS["top"]), ("left side (+X)", VIEWS["left side (+X)"]))):
        rows.append({"id": f"c{i}", "label": f"11887 Roll #1 (orange) and the state-6 Roll 15320 (blue) in their own clip "
                                             f"frames, {view} view: same motion, 11887 turned about +Y",
                     "tiles": [{"title": f"f{f}", "view": d, "margin": 0.3, "bodies": [(A[f], tris, ROLL), (B[f], tris, OTHER)]}
                               for f in frames]})
    yaw, shift = rel["rigid_yaw_deg"], rel["rigid_shift_m"]
    Bt = rot_y(B, yaw) + np.array([shift[0], 0.0, shift[1]])
    rows.append({"id": "c2", "label": f"15320 turned {yaw} deg and shifted {shift} m (blue) over 11887 (orange), top view: "
                                      f"{rel['rigid_mean_cm']} cm mean joint residual over all frames",
                 "tiles": [{"title": f"f{f}", "view": VIEWS["top"], "margin": 0.3, "bodies": [(A[f], tris, ROLL), (Bt[f], tris, OTHER)]}
                           for f in frames]})
    df = [0, 5, 11, 17, 22]
    rows.append({"id": "c3", "label": "12105 Crouch dodge #1 (engine CSV: state 76 steps 3/4), three-quarter view: "
                                      "the front-strike dodge candidate (joint-identical to the strike-counter dodges)",
                 "tiles": [{"title": f"f{f}", "view": VIEWS["three-quarter"], "margin": 0.2, "bodies": [(Dg[f], tris, OTHER)]}
                           for f in df]})
    return rows


def path_rows(prep, data, study, surface):
    tris = data["tris"]
    turn = prep["engine_end_turn_deg"]
    rows = []
    for key, s in prep["setups"].items():
        if s["surface"] != surface:
            continue
        frames = setup_frames(s, data, turn)
        strobe = list(range(0, 29, 4)) + [28]
        n = len(strobe)
        cols = [(1.0, 0.75 - 0.45 * k / (n - 1), 0.30 - 0.2 * k / (n - 1), 1.0) for k in range(n)]
        bodies = [(frames[f], tris, cols[k]) for k, f in enumerate(strobe)] + [(frames[-1], tris, STAND)]
        pushes = s["push_cm_per_update"]
        fmax = int(np.argmax(pushes)) if max(pushes) > 0 else 14
        a = study["part_a"][key]
        hit = ", ".join(f"{g} {len(v)}" for g, v in a["overlap_frames"].items() if v and g != "platform") or "none"
        behind = ", ".join(f"{k} {v['max']}" for k, v in a["beyond_touched_combat_walls_cm"].items())
        props = ["platform", "ropes", "posts", "turnbuckles"] + (["barricade", "steps"] if surface == "floor" else [])
        side = [s["view_xz"][0], 0.75, s["view_xz"][1]]
        label = (f"{key} {s['label']}: start ({s['start_cm'][0]}, {s['start_cm'][1]}) cm yaw {s['yaw_deg']} -> end "
                 f"({s['end_cm'][0]}, {s['end_cm'][1]}) cm (unpushed {s['unpushed_end_cm']}), travel {s['travel_cm']} cm, "
                 f"wall push {s['total_push_cm']} cm + {s['stand_48_push_cm']} cm at 48, walls {s['walls_touched'] or 'none'}; "
                 f"BVH prop frames (excluding platform): {hit}; deepest under surface {a['max_below_surface_cm']} cm; "
                 f"mesh behind touched combat walls (cm): {behind or 'none'}")
        tiles = [
            {"title": "top: f0..f28 every 4 + 48 (green)", "view": VIEWS["top"], "margin": 0.6, "bodies": bodies},
            {"title": "side strobe", "view": side, "margin": 0.4, "bodies": bodies},
            {"title": f"f{fmax} ({'largest push ' + str(pushes[fmax]) + ' cm' if max(pushes) > 0 else 'mid-roll'})",
             "view": side, "margin": 0.6, "bodies": [(frames[fmax], tris, ROLL)]},
            {"title": "state 48 stance after the roll", "view": side, "margin": 0.6,
             "bodies": [(frames[-1], tris, STAND)]},
        ]
        rows.append({"id": key, "label": label, "tiles": tiles, "props": props,
                     "floor_y": 0.0})
    return rows


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    work = argv[0]
    prep = json.load(open(os.path.join(work, "prepare.json")))
    measure = json.load(open(os.path.join(work, "measure.json")))
    data = dict(np.load(os.path.join(work, "inputs.npz")))
    props = Props(prep, data)
    study = {"blender": bpy.app.version_string, "scene": SCENE}
    study["part_a"] = part_a(prep, data, props)
    json.dump(study, open(os.path.join(work, "study.json"), "w"), indent=1)

    sc = bpy.data.scenes.new(SCENE)
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_object_outline = True
    sc.render.resolution_x = sc.render.resolution_y = 280
    sc.render.image_settings.file_format = "PNG"
    sc.world = bpy.data.worlds.new("vpg_world")
    sc.world.color = (0.96, 0.96, 0.97)
    cam = bpy.data.objects.new("vpg_cam", bpy.data.cameras.new("vpg_cam"))
    sc.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.clip_end = 200
    sc.camera = cam
    raw = os.path.join(work, "raw")
    render(sc, cam, props, seam_rows(prep, data), raw, "seams")
    render(sc, cam, props, end_rows(prep, data, measure), raw, "ends")
    render(sc, cam, props, candidate_rows(prep, data, measure), raw, "candidates")
    render(sc, cam, props, path_rows(prep, data, study, "ring"), raw, "ring")
    render(sc, cam, props, path_rows(prep, data, study, "floor"), raw, "floor")


main()
