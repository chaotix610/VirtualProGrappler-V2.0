"""Blender 5.0.1 headless study for the apron-grapple and post-crash packet (factory startup, nothing saved).

    /opt/blender/blender -b --factory-startup --python blender_study.py -- <work_dir>

Reads <work_dir>/prepare.json and inputs.npz (written by prepare.py), creates only the new scene
"VPG Apron Post Review", and writes <work_dir>/study.json plus Workbench tiles in <work_dir>/raw/.
Engine metres (+Y up) map to Blender as (x, y, z) -> (x, -z, y). No GLB goes through Blender's importer: bodies are
each animation GLB's own reference mesh and the ring props are ring-standard.glb meshes after the B2 wrapper.

Part A: every swept candidate is placed in the world on ring side 0 (the actor root at lateral 0, radial r, yaw A;
the receiver by the pair placement). Per frame (shorter clip held): BVHTree.overlap between the two bodies (core faces
= pelvis, abdomen, chest, neck, head, upper legs; hand faces = hands, fingers, forearms) and between each body and the
platform (canvas + apron meshes), the side-0 ropes and the other ring parts (posts, turnbuckles, other ropes), plus
the deepest vertex inside the visual platform box (|x|, |z| <= 2.80, y <= 0.90). The representative of each
(kind, context, receiver facing) is core-free with the most window hand frames, then the fewest rope frames, then
the shallowest platform penetration.
Part B: each post set-up is checked against the post, turnbuckle and platform meshes per frame.
"""
import json
import math
import os
import sys

import bpy
import mathutils
import numpy as np
from mathutils.bvhtree import BVHTree

SCENE = "VPG Apron Post Review"
CORE = {0, 1, 2, 3, 4, 6, 13}
HANDS = {8, 9, 10, 15, 16, 17}
SKIRT, MAT = 2.80, 0.90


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


def hold(V, n):
    return np.concatenate([V, np.repeat(V[-1:], n - len(V), 0)]) if len(V) < n else V


def platform_depth(V):
    inside = (np.abs(V[:, 0]) < SKIRT) & (np.abs(V[:, 2]) < SKIRT) & (V[:, 1] < MAT)
    if not inside.any():
        return 0.0
    W = V[inside]
    return float(np.minimum(np.minimum(SKIRT - np.abs(W[:, 0]), SKIRT - np.abs(W[:, 2])), MAT - W[:, 1]).max())


class Props:
    def __init__(self, data, groups):
        def merge(names):
            vs, ts, base = [], [], 0
            for nm in names:
                v, t = data[f"prop_{nm}"], data[f"proptris_{nm}"]
                vs.append(v)
                ts.append(t + base)
                base += len(v)
            return np.concatenate(vs), np.concatenate(ts)
        names = list(groups)
        self.meshes = {
            "platform": merge([n for n in names if groups[n] == "ring_platform"]),
            "ropes_side0": merge([n for n in names if n.startswith("rope-north-")]),
            "posts": merge([n for n in names if n.startswith("ring-post-")]),
            "turnbuckles": merge([n for n in names if n.startswith("turnbuckle-")]),
            "other_ropes": merge([n for n in names if n.startswith("rope-") and not n.startswith("rope-north-")]),
        }
        self.trees = {k: bvh(*m) for k, m in self.meshes.items()}


def part_a(prep, data, props):
    out = {}
    for kind, k in prep["part_a"].items():
        af, rf = k["actor"], k["receiver"]
        va, vr = data[f"v{af}"], data[f"v{rf}"]
        n = max(len(va), len(vr))
        va, vr = hold(va, n), hold(vr, n)
        ta, tr = data[f"tris{af}"], data[f"tris{rf}"]
        fa, fr = data[f"vj{af}"][ta[:, 0]], data[f"vj{rf}"][tr[:, 0]]
        a_core, a_hand = [int(j) in CORE for j in fa], [int(j) in HANDS for j in fa]
        r_core = [int(j) in CORE for j in fr]
        w0, w1, _ = k["window"]
        kout = {}
        for ctx, cres in k["contexts"].items():
            y = 0.9 if ctx != "A>R" else 0.0
            ya = 0.0 if ctx != "A>R" else MAT
            for face, grp in cres["by_facing"].items():
                rows = []
                for cand in grp["top"]:
                    A, r = cand["actor_yaw"], cand["r"]
                    base = np.array([0.0, ya, r])
                    Wa = rot_y(va, A) + base
                    Wr = rot_y(rot_y(vr, cand["yaw"]) + np.array([cand["x"], y, cand["z"]]), A) + base
                    core_f = hand_f = 0
                    max_core = 0
                    hits = {"receiver": {p: 0 for p in props.trees}, "actor": {p: 0 for p in props.trees}}
                    for f in range(n):
                        Ta, Tr = bvh(Wa[f], ta), bvh(Wr[f], tr)
                        pairs = Ta.overlap(Tr)
                        cc = sum(1 for i, j in pairs if a_core[i] and r_core[j])
                        max_core = max(max_core, cc)
                        core_f += cc > 0
                        if w0 <= f <= w1 and any(a_hand[i] for i, _ in pairs):
                            hand_f += 1
                        for who, T in (("receiver", Tr), ("actor", Ta)):
                            for p, PT in props.trees.items():
                                if T.overlap(PT):
                                    hits[who][p] += 1
                    rows.append(dict(cand, bvh={"frames": n, "max_core_pairs": max_core, "core_frames": core_f,
                                                "window_hand_frames": hand_f, "prop_overlap_frames": hits,
                                                "receiver_platform_depth_cm": round(max(platform_depth(W) for W in Wr) * 100, 1),
                                                "actor_platform_depth_cm": round(max(platform_depth(W) for W in Wa) * 100, 1)}))
                clean = [r_ for r_ in rows if r_["bvh"]["max_core_pairs"] == 0]
                pool = clean or rows
                rep = min(pool, key=lambda r_: (-r_["bvh"]["window_hand_frames"],
                                                r_["bvh"]["prop_overlap_frames"]["receiver"]["ropes_side0"],
                                                r_["bvh"]["receiver_platform_depth_cm"] + r_["bvh"]["actor_platform_depth_cm"]))
                kout[f"{ctx} {face}"] = {"candidates": rows, "clean": len(clean), "representative": rep}
                print(f"  A kind {kind} {ctx} {face}: clean {len(clean)}/{len(rows)}; rep yaw {rep['yaw']} "
                      f"({rep['x']}, {rep['z']}) A {rep['actor_yaw']} r {rep['r']}: hands {rep['bvh']['window_hand_frames']}, "
                      f"ropes {rep['bvh']['prop_overlap_frames']['receiver']['ropes_side0']}, depth "
                      f"{rep['bvh']['receiver_platform_depth_cm']}/{rep['bvh']['actor_platform_depth_cm']}", flush=True)
        out[kind] = kout
    return out


def part_b(prep, data, props):
    tris = data["tris_body"]
    out = {}
    for key in prep["part_b"]["setups"]:
        V = data[f"pball_{key}"]
        hits = {p: [] for p in props.trees}
        for f, W in enumerate(V):
            T = bvh(W, tris)
            for p, PT in props.trees.items():
                if T.overlap(PT):
                    hits[p].append(f)
        out[key] = {"frames": int(len(V)), "overlap_frames": hits,
                    "platform_depth_cm": round(max(platform_depth(W) for W in V) * 100, 1)}
        print(f"  B {key}: overlaps {{{', '.join(f'{p}: {len(v)}' for p, v in hits.items() if v)}}} "
              f"platform depth {out[key]['platform_depth_cm']} cm", flush=True)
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


def box(sc, name, lo, hi, color):
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    v = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]])
    f = [(4, 5, 6), (4, 6, 7), (0, 2, 1), (0, 3, 2), (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6),
         (3, 0, 4), (3, 4, 7)]
    return mesh_obj(sc, name, v, f, color)


COLORS = {"platform": (0.62, 0.70, 0.82, 1.0), "ropes_side0": (0.85, 0.15, 0.15, 1.0), "posts": (0.25, 0.25, 0.28, 1.0),
          "turnbuckles": (0.20, 0.30, 0.65, 1.0), "other_ropes": (0.85, 0.15, 0.15, 1.0)}


def render(sc, cam, props, rows, raw_dir, sheet):
    os.makedirs(raw_dir, exist_ok=True)
    manifest = []
    for row in rows:
        statics = [mesh_obj(sc, f"prop_{k}", *props.meshes[k], COLORS[k]) for k in row["props"]]
        statics.append(box(sc, "floor", (-8, -0.02, -8), (8, 0.0, 8), (0.86, 0.87, 0.89, 1.0)))
        allv = np.concatenate([b for t in row["tiles"] for b, _, _ in t["bodies"]])
        lo, hi = allv.min(0) - 0.25, allv.max(0) + 0.25
        lo[1] = min(lo[1], -0.05)
        hi[1] = max(hi[1], 2.2 if row.get("tall") else hi[1])
        centre = (lo + hi) / 2
        d = np.asarray(row["view_dir"], float)
        d /= np.linalg.norm(d)
        right = np.cross([0, 1.0, 0], d)
        right /= np.linalg.norm(right)
        up2 = np.cross(d, right)
        corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
        cam.data.ortho_scale = max(np.ptp(corners @ right), np.ptp(corners @ up2)) * 1.04
        cam.location = mathutils.Vector(eng2bl(centre + d * 30).tolist())
        basis = mathutils.Matrix([eng2bl(right).tolist(), eng2bl(up2).tolist(), eng2bl(d).tolist()]).transposed()
        cam.rotation_euler = basis.to_euler()
        for ti, tile in enumerate(row["tiles"]):
            objs = [mesh_obj(sc, f"b{k}", v, t, col) for k, (v, t, col) in enumerate(tile["bodies"])]
            path = os.path.join(raw_dir, f"{sheet}_{row['id']}_{ti}.png")
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True, scene=sc.name)
            manifest.append({"row": row["id"], "label": row["label"], "file": os.path.basename(path), "title": tile["title"]})
            for o in objs:
                me = o.data
                bpy.data.objects.remove(o, do_unlink=True)
                bpy.data.meshes.remove(me)
        for o in statics:
            me = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            bpy.data.meshes.remove(me)
    json.dump(manifest, open(os.path.join(raw_dir, f"{sheet}_manifest.json"), "w"), indent=1)
    print(f"rendered {len(manifest)} tiles for {sheet}")


def a_rows(prep, data, res):
    ACT, REC = (1.0, 0.45, 0.30, 1.0), (0.30, 0.55, 1.0, 1.0)
    rows = []
    for kind, k in prep["part_a"].items():
        af, rf = k["actor"], k["receiver"]
        va, vr = data[f"v{af}"], data[f"v{rf}"]
        n = max(len(va), len(vr))
        va, vr = hold(va, n), hold(vr, n)
        for key, g in res[kind].items():
            ctx, face = key.split(" ")
            rep = g["representative"]
            y = 0.9 if ctx != "A>R" else 0.0
            base = np.array([0.0, 0.0 if ctx != "A>R" else MAT, rep["r"]])
            tiles = []
            for f in sorted({int(round(x)) for x in np.linspace(0, n - 1, 5)}):
                Wa = rot_y(va[f], rep["actor_yaw"]) + base
                Wr = rot_y(rot_y(vr[f], rep["yaw"]) + np.array([rep["x"], y, rep["z"]]), rep["actor_yaw"]) + base
                tiles.append({"title": f"f{f}", "bodies": [(Wa, data[f"tris{af}"], ACT), (Wr, data[f"tris{rf}"], REC)]})
            b = rep["bvh"]
            what = "approved catalog placement" if face == "catalog" else f"receiver facing {face}"
            label = (f"kind {kind} {ctx} {what}: {af}/{rf} yaw {rep['yaw']} ({rep['x']:+.2f}, {y:.2f}, "
                     f"{rep['z']:+.2f}), actor yaw {rep['actor_yaw']} r {rep['r']:.2f} | core {b['max_core_pairs']}, "
                     f"hands {b['window_hand_frames']}, rope frames {b['prop_overlap_frames']['receiver']['ropes_side0']}, "
                     f"platform depth {b['receiver_platform_depth_cm']}/{b['actor_platform_depth_cm']} cm")
            rows.append({"id": f"k{kind}-{ctx.replace('>', '')}-{face}", "label": label, "view_dir": [1.0, 0.18, 0.0],
                         "tiles": tiles, "props": ["platform", "ropes_side0"]})
    return rows


def b_rows(prep, data):
    BODY = (1.0, 0.45, 0.30, 1.0)
    rows = []
    for key, s in prep["part_b"]["setups"].items():
        tiles = []
        for t, (fid, f) in enumerate(s["render_frames"]):
            tiles.append({"title": f"{fid} f{f}", "bodies": [(data[f"pb_{key}_{t}"], data["tris_body"], BODY)]})
        view = [0.0, 0.2, 1.0] if key == "B0" else [1.0, 0.25, 1.0]
        keep = ["platform", "ropes_side0", "other_ropes"] if key == "B0" else list(COLORS)
        rows.append({"id": f"post{key.replace(chr(39), 'p')}", "label": s["label"], "view_dir": view, "tiles": tiles,
                     "tall": True, "props": keep})
    return rows


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    work = argv[0]
    prep = json.load(open(os.path.join(work, "prepare.json")))
    data = np.load(os.path.join(work, "inputs.npz"))
    props = Props(data, prep["props"])
    study = {"blender": bpy.app.version_string, "scene": SCENE}
    study["part_a"] = part_a(prep, data, props)
    study["part_b"] = part_b(prep, data, props)
    json.dump(study, open(os.path.join(work, "study.json"), "w"), indent=1)

    sc = bpy.data.scenes.new(SCENE)
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "OBJECT"
    sc.display.shading.show_object_outline = True
    sc.render.resolution_x = sc.render.resolution_y = 260
    sc.render.image_settings.file_format = "PNG"
    sc.world = bpy.data.worlds.new("vpg_world")
    sc.world.color = (0.96, 0.96, 0.97)
    cam = bpy.data.objects.new("vpg_cam", bpy.data.cameras.new("vpg_cam"))
    sc.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.clip_end = 200
    sc.camera = cam
    raw = os.path.join(work, "raw")
    render(sc, cam, props, a_rows(prep, data, study["part_a"]), raw, "apron")
    render(sc, cam, props, b_rows(prep, data), raw, "post")


main()
