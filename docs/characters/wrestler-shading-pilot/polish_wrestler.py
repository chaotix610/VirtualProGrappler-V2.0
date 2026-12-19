"""VPG wrestler smooth-shading pilot (Stage 1), for Blender 5.0.1.

Smooth shading with hard-edge preservation, optional subtle bevels, and
Weighted Normals for the rigid 19-bone wrestler GLBs. The rig, the 119
animations, the materials and the PNG bytes are never re-exported: only the
mesh accessors are rebuilt and spliced back into the original GLB container.

Headless:
    /opt/blender/blender -b --factory-startup --python polish_wrestler.py -- \
        --input assets/characters/models/steve_austin.glb \
        --output docs/characters/wrestler-shading-pilot/exports/steve_austin.glb \
        --preset B [--metrics out.json]

Live session (Blender MCP):
    ns = {"__name__": "vpg_polish_wrestler"}
    exec(open(PATH).read(), ns)
    metrics = ns["polish"](input_path, output_path, preset="B", keep=True)

Presets: "none" (byte-identical round trip, validates the splice), "A", "B"
and "C" (see PRESETS). Pipeline per model:

 1. Parse the GLB and rebuild the mesh with bmesh in glTF mesh space, one
    material slot per primitive, one rigid vertex group per skin joint and
    the glTF TEXCOORD_0 values stored unchanged in the "UVMap" layer. The
    stored NORMAL data (per-primitive normals split at every material edge)
    is discarded, so no stale custom normals reach the result.
 2. Merge coincident vertices only inside the same bone (KD-tree, 1 um).
    UVs stay per-loop, so seams keep their exact UVs. A face whose merged
    vertex set already exists (a doubled face) keeps its own vertex layer.
 3. Smooth every face; mark hard edges by dihedral angle (and by angle on
    UV seams); non-manifold edges stay hard.
 4. Presets B/C: one-segment, clamped bevel on hard structural edges that
    sit inside one material, have continuous UVs on both sides and belong to
    textured faces. New vertices inherit the single bone of their segment and
    get UVs re-interpolated (float64) on the source triangle they lie on.
 5. Enforce and verify rigid skinning (one group, weight 1.0).
 6. Weighted Normal modifier (keep_sharp=True), evaluated, never applied.
 7. Triangulate, de-duplicate (vertex, normal, UV) per primitive, and splice
    POSITION/NORMAL/TEXCOORD_0/JOINTS_0/WEIGHTS_0/indices back into the
    original accessors. Every other JSON value and bufferView byte is kept.
 8. Re-read the output and verify the invariants; raise on any failure.

Deterministic: no randomness, input order drives every traversal, and the
JSON is re-serialized in the input's own number style.
"""

import argparse
import hashlib
import json
import math
import os
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector, kdtree

PILOT_SCENE = "VPG Wrestler Shading Pilot"
WORK_COLLECTION = "pilot_work"

# Linear sizes are glTF mesh-space metres (bind pose, ~1.94 m tall).
BASE = {
    "merge": True,
    "merge_distance": 1e-6,
    "sharp_angle": 80.0,          # dihedral angle above which an edge stays hard
    "seam_sharp_angle": 65.0,     # lower threshold on UV-seam / material edges
    "smooth_bones": [],           # bone names kept smooth (no angle/seam hard splits)
    "bevel": False,
    "bevel_width": 0.0,
    "bevel_angle": 0.0,           # only edges at least this sharp are bevelled
    "bevel_min_length": 0.0,
    "weighted_normals": True,
    "wn_mode": "FACE_AREA",
    "wn_weight": 50,
    "wn_thresh": 0.01,
}
PRESETS = {
    "none": {"merge": False, "keep_source_normals": True, "weighted_normals": False,
             "sharp_angle": 180.0, "seam_sharp_angle": None},
    "A": {},
    # Subtle chamfer on the hard structural edges (>= 70 deg, >= 3 cm), 5 mm wide.
    "B": {"bevel": True, "bevel_width": 0.005, "bevel_angle": 70.0, "bevel_min_length": 0.03},
    # Wider (10 mm) but more selective (>= 75 deg) chamfer, angle-aware weighting.
    "C": {"bevel": True, "bevel_width": 0.010, "bevel_angle": 75.0, "bevel_min_length": 0.02,
          "wn_mode": "FACE_AREA_WITH_ANGLE"},
}

_COMPONENT = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
_WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}
_ATTRS = ("POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0")


def preset_config(preset, overrides=None):
    if preset not in PRESETS:
        raise ValueError(f"Unknown preset {preset!r}; choose from {sorted(PRESETS)}")
    cfg = dict(BASE, keep_source_normals=False)
    cfg.update(PRESETS[preset])
    cfg.update(overrides or {})
    cfg["preset"] = preset
    return cfg


# --------------------------------------------------------------------- GLB I/O

class Glb:
    def __init__(self, data):
        magic, version, length = struct.unpack_from("<III", data, 0)
        if magic != 0x46546C67 or version != 2 or length != len(data):
            raise ValueError("Not a glTF 2.0 binary")
        json_len, json_type = struct.unpack_from("<II", data, 12)
        if json_type != 0x4E4F534A:
            raise ValueError("First GLB chunk must be JSON")
        self.json_raw = data[20:20 + json_len]
        self.doc = json.loads(self.json_raw)
        at = 20 + json_len
        bin_len, bin_type = struct.unpack_from("<II", data, at)
        if bin_type != 0x004E4942 or at + 8 + bin_len != len(data):
            raise ValueError("Expected exactly one JSON chunk and one BIN chunk")
        self.bin = data[at + 8:at + 8 + bin_len]
        self.data = data
        if len(self.doc.get("buffers", [])) != 1 or "uri" in self.doc["buffers"][0]:
            raise ValueError("Expected one embedded buffer")

    def view_bytes(self, index):
        view = self.doc["bufferViews"][index]
        start = view.get("byteOffset", 0)
        return self.bin[start:start + view["byteLength"]]

    def accessor(self, index):
        acc = self.doc["accessors"][index]
        if "sparse" in acc:
            raise ValueError("Sparse accessors are not supported")
        view = self.doc["bufferViews"][acc["bufferView"]]
        dtype = np.dtype(_COMPONENT[acc["componentType"]])
        width = _WIDTH[acc["type"]]
        if view.get("byteStride", width * dtype.itemsize) != width * dtype.itemsize:
            raise ValueError("Interleaved accessors are not supported")
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        arr = np.frombuffer(self.bin, dtype=dtype, count=acc["count"] * width, offset=start)
        return arr.reshape(acc["count"], width) if width > 1 else arr


def _js_number(x):
    """ECMAScript Number#toString for a finite double (JSON.stringify style)."""
    if x == 0:
        return "0"
    sign = "-" if x < 0 else ""
    text = repr(abs(x))
    mantissa, _, exp = text.partition("e")
    whole, _, frac = mantissa.partition(".")
    digits = (whole + frac).lstrip("0")
    exp10 = (int(exp) if exp else 0) - len(frac)
    stripped = digits.rstrip("0")
    exp10 += len(digits) - len(stripped)
    digits, k = stripped, len(stripped)
    n = k + exp10
    if k <= n <= 21:
        out = digits + "0" * (n - k)
    elif 0 < n <= 21:
        out = digits[:n] + "." + digits[n:]
    elif -6 < n <= 0:
        out = "0." + "0" * (-n) + digits
    else:
        e = n - 1
        tail = ("+" if e >= 0 else "-") + str(abs(e))
        out = (digits if k == 1 else digits[0] + "." + digits[1:]) + "e" + tail
    return sign + out


def dump_json(obj, style):
    """Compact JSON in the input's number style ("py" = json.dumps, "js")."""
    parts = []

    def emit(value):
        if value is True:
            parts.append("true")
        elif value is False:
            parts.append("false")
        elif value is None:
            parts.append("null")
        elif isinstance(value, int):
            parts.append(int.__repr__(value))
        elif isinstance(value, float):
            if not math.isfinite(value):
                raise ValueError("Non-finite number in glTF JSON")
            parts.append(float.__repr__(value) if style == "py" else _js_number(value))
        elif isinstance(value, str):
            parts.append(json.dumps(value, ensure_ascii=(style == "py")))
        elif isinstance(value, (list, tuple)):
            parts.append("[")
            for i, item in enumerate(value):
                if i:
                    parts.append(",")
                emit(item)
            parts.append("]")
        elif isinstance(value, dict):
            parts.append("{")
            for i, (key, item) in enumerate(value.items()):
                if i:
                    parts.append(",")
                parts.append(json.dumps(key, ensure_ascii=(style == "py")))
                parts.append(":")
                emit(item)
            parts.append("}")
        else:
            raise TypeError(type(value))

    emit(obj)
    return "".join(parts).encode("utf-8")


def json_style(glb):
    """The number style that reproduces the input JSON chunk byte for byte."""
    raw = glb.json_raw.rstrip(b" ")
    for style in ("py", "js"):
        if dump_json(glb.doc, style) == raw:
            return style
    return None


def _pad4(data, fill):
    return data + fill * ((4 - len(data) % 4) % 4)


def splice_mesh(glb, replacements):
    """Rewrite selected accessors in the original container.

    ``replacements`` maps accessor index -> (bytes, count, min, max). Each
    replaced accessor must own its bufferView. All other bufferViews are
    copied byte for byte, repacked in index order with 4-byte alignment.
    """
    doc = json.loads(glb.json_raw)
    owners = {}
    for i, acc in enumerate(doc["accessors"]):
        owners.setdefault(acc["bufferView"], []).append(i)
    new_views = {}
    for index, (data, count, lo, hi) in replacements.items():
        acc = doc["accessors"][index]
        if owners[acc["bufferView"]] != [index] or acc.get("byteOffset", 0) != 0:
            raise ValueError(f"Accessor {index} does not own its bufferView")
        acc["count"] = count
        if lo is not None:
            acc["min"], acc["max"] = lo, hi
        new_views[acc["bufferView"]] = data
    image_views = {img["bufferView"] for img in doc.get("images", []) if "bufferView" in img}
    if image_views & set(new_views):
        raise ValueError("Refusing to rewrite an image bufferView")
    out = bytearray()
    for i, view in enumerate(doc["bufferViews"]):
        data = new_views.get(i, glb.view_bytes(i))
        out += b"\0" * ((4 - len(out) % 4) % 4)
        view["byteOffset"] = len(out)
        view["byteLength"] = len(data)
        out += data
    doc["buffers"][0]["byteLength"] = len(out)
    style = json_style(glb) or "py"
    json_chunk = _pad4(dump_json(doc, style), b" ")
    bin_chunk = _pad4(bytes(out), b"\0")
    total = 12 + 8 + len(json_chunk) + 8 + len(bin_chunk)
    return (struct.pack("<III", 0x46546C67, 2, total)
            + struct.pack("<II", len(json_chunk), 0x4E4F534A) + json_chunk
            + struct.pack("<II", len(bin_chunk), 0x004E4942) + bin_chunk)


# ----------------------------------------------------------------- mesh source

def read_source(glb):
    doc = glb.doc
    skinned = [n for n in doc["nodes"] if "mesh" in n and "skin" in n]
    if len(skinned) != 1 or len(doc["meshes"]) != 1 or len(doc["skins"]) != 1:
        raise ValueError("Expected exactly one skinned mesh, one mesh and one skin")
    skin = doc["skins"][0]
    joint_names = [doc["nodes"][j]["name"] for j in skin["joints"]]
    prims = []
    for p_index, prim in enumerate(doc["meshes"][0]["primitives"]):
        if prim.get("mode", 4) != 4 or prim.get("targets"):
            raise ValueError("Only plain triangle primitives are supported")
        attrs = prim["attributes"]
        required = set(_ATTRS) - {"TEXCOORD_0"}
        if not required <= set(attrs) or not set(attrs) <= set(_ATTRS):
            raise ValueError(f"Unexpected attributes {sorted(attrs)}")
        weights = glb.accessor(attrs["WEIGHTS_0"]).astype(np.float64)
        joints = glb.accessor(attrs["JOINTS_0"]).astype(np.int64)
        nonzero = (weights != 0).sum(axis=1)
        if (nonzero != 1).any() or (weights.max(axis=1) != 1.0).any():
            raise ValueError("Source mesh is not rigidly skinned")
        bone = joints[np.arange(len(joints)), weights.argmax(axis=1)]
        material = doc["materials"][prim["material"]]
        pbr = material.get("pbrMetallicRoughness", {})
        factor = pbr.get("baseColorFactor", [1, 1, 1, 1])
        hidden = ("baseColorTexture" not in pbr and material.get("alphaMode") == "MASK"
                  and factor[3] < material.get("alphaCutoff", 0.5))
        prims.append({
            "index": p_index,
            "position": glb.accessor(attrs["POSITION"]).copy(),
            "normal": glb.accessor(attrs["NORMAL"]).copy(),
            "uv": (glb.accessor(attrs["TEXCOORD_0"]).copy() if "TEXCOORD_0" in attrs
                   else np.zeros((len(weights), 2), dtype=np.float32)),
            "has_uv": "TEXCOORD_0" in attrs,
            "bone": bone,
            "tris": glb.accessor(prim["indices"]).astype(np.int64).reshape(-1, 3),
            "textured": "baseColorTexture" in pbr and "TEXCOORD_0" in attrs,
            "hidden": hidden,
            "material": prim["material"],
        })
    return joint_names, prims


def merge_vertices(prims, cfg):
    """Global source vertex -> canonical vertex, merging only within one bone."""
    positions = np.concatenate([p["position"] for p in prims])
    bones = np.concatenate([p["bone"] for p in prims])
    canon = np.full(len(positions), -1, dtype=np.int64)
    if not cfg["merge"]:
        return np.arange(len(positions)), positions, bones
    for bone in sorted(set(bones.tolist())):
        members = np.nonzero(bones == bone)[0]
        tree = kdtree.KDTree(len(members))
        for i in members:
            tree.insert(Vector(positions[i].tolist()), int(i))
        tree.balance()
        for i in members:                       # input order -> deterministic
            if canon[i] >= 0:
                continue
            canon[i] = i
            for _, j, _ in tree.find_range(Vector(positions[i].tolist()), cfg["merge_distance"]):
                if canon[j] < 0:
                    canon[j] = i
    return canon, positions, bones


def build_bmesh(joint_names, prims, cfg):
    canon, positions, bones = merge_vertices(prims, cfg)
    bm = bmesh.new()
    deform = bm.verts.layers.deform.verify()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    src_layer = bm.loops.layers.int.new("src_vertex")
    verts = {}
    used = [set()]
    doubled = 0
    base = 0
    for prim in prims:
        for tri in prim["tris"]:
            src = [base + int(i) for i in tri]
            ids = [int(canon[s]) for s in src]
            if len(set(ids)) < 3:
                raise ValueError("Merge collapsed a triangle")
            key = frozenset(ids)
            layer = 0
            while key in used[layer]:
                layer += 1
                if layer == len(used):
                    used.append(set())
            used[layer].add(key)
            doubled += layer > 0
            face_verts = []
            for s, c in zip(src, ids):
                v = verts.get((c, layer))
                if v is None:
                    v = bm.verts.new(positions[c].tolist())
                    v[deform][int(bones[c])] = 1.0
                    verts[(c, layer)] = v
                face_verts.append(v)
            face = bm.faces.new(face_verts)
            face.material_index = prim["index"]
            face.smooth = True
            for loop, s in zip(face.loops, src):
                local = s - base
                loop[uv_layer].uv = prim["uv"][local].tolist()
                loop[src_layer] = s
        base += len(prim["position"])
    bm.verts.index_update()
    bm.edges.index_update()
    bm.faces.index_update()
    bm.normal_update()                          # new faces start without normals
    return bm, {"doubled_faces_kept_separate": doubled, "merged_vertices": len(bm.verts),
                "source_vertices": int(len(positions))}


# ------------------------------------------------------------------ processing

def _face_uv(face, vert, uv_layer):
    for loop in face.loops:
        if loop.vert is vert:
            return loop[uv_layer].uv
    raise KeyError("vertex not in face")


def _uv_continuous(edge, uv_layer, eps=1e-6):
    """Both faces of a manifold edge give its two vertices the same UVs."""
    faces = edge.link_faces
    if len(faces) != 2:
        return False
    return all((_face_uv(faces[0], v, uv_layer) - _face_uv(faces[1], v, uv_layer)).length <= eps
               for v in edge.verts)


def _is_seam(edge, uv_layer):
    faces = edge.link_faces
    return (len(faces) != 2 or faces[0].material_index != faces[1].material_index
            or not _uv_continuous(edge, uv_layer))


def count_uv_seams(bm, uv_layer):
    seams = [e for e in bm.edges if len(e.link_faces) == 2 and _is_seam(e, uv_layer)]
    return len(seams), sum(e.calc_length() for e in seams)


def mark_hard_edges(bm, cfg, uv_layer, joint_names=None):
    sharp_angle = math.radians(cfg["sharp_angle"])
    seam_angle = None if cfg["seam_sharp_angle"] is None else math.radians(cfg["seam_sharp_angle"])
    smooth_bone_names = set(cfg.get("smooth_bones") or ())
    smooth_groups = ({i for i, n in enumerate(joint_names) if n in smooth_bone_names}
                     if joint_names and smooth_bone_names else set())
    deform = bm.verts.layers.deform.verify() if smooth_groups else None
    stats = {"hard_edges": 0, "hard_edges_by_angle": 0, "hard_edges_on_seams": 0,
             "uv_seams": 0, "non_manifold": 0, "boundary": 0}
    for edge in bm.edges:
        faces = edge.link_faces
        if len(faces) != 2:
            stats["boundary" if len(faces) < 2 else "non_manifold"] += 1
            edge.smooth = False
            continue
        angle = edge.calc_face_angle(0.0)
        seam = _is_seam(edge, uv_layer)
        edge.seam = seam
        stats["uv_seams"] += seam
        if smooth_groups and all(any(g in smooth_groups for g in v[deform].keys()) for v in edge.verts):
            edge.smooth = True
            continue
        by_angle = angle > sharp_angle
        on_seam = not by_angle and seam and seam_angle is not None and angle > seam_angle
        edge.smooth = not (by_angle or on_seam)
        stats["hard_edges_by_angle"] += by_angle
        stats["hard_edges_on_seams"] += on_seam
        stats["hard_edges"] += by_angle or on_seam
    for face in bm.faces:
        face.smooth = True
    return stats


def select_bevel_edges(bm, cfg, uv_layer, prims):
    """Hard structural edges whose whole neighbourhood is one textured material,
    one UV island (no seam touches either end) and one bone, so the bevel can
    neither tear UVs nor blend skin weights."""
    textured = {p["index"] for p in prims if p["textured"] and not p["hidden"]}
    deform = bm.verts.layers.deform.verify()
    limit = math.radians(cfg["bevel_angle"])
    chosen = []
    for edge in bm.edges:
        faces = edge.link_faces
        if len(faces) != 2 or faces[0].material_index != faces[1].material_index:
            continue
        if faces[0].material_index not in textured:
            continue
        if edge.calc_length() < cfg["bevel_min_length"] or edge.calc_face_angle(0.0) < limit:
            continue
        around = {f for v in edge.verts for f in v.link_faces}
        if {f.material_index for f in around} != {faces[0].material_index}:
            continue
        if len({g for f in around for v in f.verts for g in v[deform].keys()}) != 1:
            continue
        if any(_is_seam(e, uv_layer) for v in edge.verts for e in v.link_edges):
            continue
        chosen.append(edge)
    return chosen


def _patch_triangles(chosen, uv_layer):
    """Float64 corner positions and UVs of every face touching a bevelled vertex."""
    faces = sorted({f for e in chosen for v in e.verts for f in v.link_faces}, key=lambda f: f.index)
    return [(np.array([l.vert.co[:] for l in f.loops], dtype=np.float64),
             np.array([l[uv_layer].uv[:] for l in f.loops], dtype=np.float64)) for f in faces]


def _segment_distance(p, a, b):
    d = b - a
    t = min(1.0, max(0.0, float((p - a) @ d / (d @ d))))
    return float(np.linalg.norm(p - (a + t * d)))


def _closest_on_triangle(p, corners, uvs):
    """(distance, UV at the closest point) for one source triangle, float64."""
    a, b, c = corners
    v0, v1, v2 = b - a, c - a, p - a
    d00, d01, d11 = v0 @ v0, v0 @ v1, v1 @ v1
    d20, d21 = v2 @ v0, v2 @ v1
    den = d00 * d11 - d01 * d01
    if den <= 0:
        return None
    w1 = (d11 * d20 - d01 * d21) / den
    w2 = (d00 * d21 - d01 * d20) / den
    w = np.array([1 - w1 - w2, w1, w2])
    if w.min() >= 0:
        normal = np.cross(v0, v1)
        distance = abs(float(v2 @ normal)) / float(np.linalg.norm(normal))
    else:
        distance = min(_segment_distance(p, a, b), _segment_distance(p, b, c), _segment_distance(p, c, a))
        w = np.clip(w, 0.0, None)
        w = w / w.sum()
    return distance, w @ uvs


def _reproject_bevel_uvs(new_verts, triangles, uv_layer, width):
    """Re-derive the UV of every vertex the bevel created from the source
    surface (float64 barycentric interpolation, closest point for the few
    corner-patch vertices that sit inside the old surface).

    bmesh averages bevel UVs in pointer-hash order, so they vary by one
    float32 ULP between runs; this makes exports deterministic. Several
    source triangles can be equally close (shared edges, and coplanar
    stacked surfaces with different UVs, e.g. AKI Man's hands): bmesh's own
    UV, which is topologically right, picks among them, and the lowest
    triangle index breaks ties, so ULP noise cannot change the result."""
    changed = tears = off_surface = 0
    max_shift = max_distance = 0.0
    for vert in sorted(new_verts, key=lambda v: v.index):
        p = np.array(vert.co[:], dtype=np.float64)
        loops = list(vert.link_loops)
        current = [np.array(l[uv_layer].uv[:], dtype=np.float64) for l in loops]
        tears += int(any(np.abs(c - current[0]).max() > 1e-6 for c in current))
        hits = [h for h in (_closest_on_triangle(p, c, u) for c, u in triangles) if h is not None]
        nearest = min(h[0] for h in hits)
        near = [h for h in hits if h[0] <= nearest + 1e-6]
        errors = [float(np.abs(h[1] - current[0]).max()) for h in near]
        best = min(errors)
        distance, uv = next(h for h, e in zip(near, errors) if e <= best + 1e-5)
        shift = max(float(np.abs(c - uv).max()) for c in current)
        max_shift = max(max_shift, shift)
        max_distance = max(max_distance, distance)
        off_surface += int(distance > 1e-5)
        changed += int(shift > 0)
        for l in loops:
            l[uv_layer].uv = uv.tolist()
    if max_distance > 1.5 * width:
        raise ValueError(f"Bevel vertex lies {max_distance} m off the source surface")
    return {"bevel_uv_vertices_reprojected": len(new_verts), "bevel_uv_vertices_changed": changed,
            "bevel_uv_max_change_from_bmesh": max_shift, "bevel_uv_tears_repaired": tears,
            "bevel_vertices_off_source_surface": off_surface,
            "bevel_vertex_max_distance_from_source_surface_m": max_distance}


def bevel_edges(bm, cfg, uv_layer, prims):
    chosen = select_bevel_edges(bm, cfg, uv_layer, prims)
    seams_before = count_uv_seams(bm, uv_layer)
    stats = {"bevelled_edges": len(chosen), "bevel_faces": 0, "uv_seams_before_bevel": seams_before[0],
             "uv_seam_length_before_bevel": seams_before[1]}
    if not chosen:
        stats.update(uv_seams_after_bevel=seams_before[0], uv_seam_length_after_bevel=seams_before[1])
        return stats
    triangles = _patch_triangles(chosen, uv_layer)
    geom = sorted({v for e in chosen for v in e.verts}, key=lambda v: v.index)
    geom += sorted(chosen, key=lambda e: e.index)
    result = bmesh.ops.bevel(
        bm, geom=geom, offset=cfg["bevel_width"], offset_type="OFFSET",
        profile_type="SUPERELLIPSE", segments=1, profile=0.5, affect="EDGES",
        clamp_overlap=True, material=-1, loop_slide=True, mark_seam=False,
        mark_sharp=False, harden_normals=False, face_strength_mode="NONE",
        miter_outer="SHARP", miter_inner="SHARP", spread=0.1, vmesh_method="ADJ")
    bm.verts.index_update()
    bm.edges.index_update()
    bm.faces.index_update()
    for face in result["faces"]:
        face.smooth = True
    stats.update(_reproject_bevel_uvs(result["verts"], triangles, uv_layer, cfg["bevel_width"]))
    bm.normal_update()
    seams_after = count_uv_seams(bm, uv_layer)
    stats.update(bevel_faces=len(result["faces"]), uv_seams_after_bevel=seams_after[0],
                 uv_seam_length_after_bevel=seams_after[1])
    return stats


def enforce_rigid(bm):
    """Every vertex keeps exactly one bone at weight 1.0; report any repair."""
    deform = bm.verts.layers.deform.verify()
    second_bone = drift = 0
    bone = np.empty(len(bm.verts), dtype=np.int64)
    for v in bm.verts:
        groups = sorted(((w, -g) for g, w in v[deform].items() if w > 0), reverse=True)
        if not groups:
            raise ValueError(f"Vertex {v.index} has no bone after processing")
        g = -groups[0][1]
        second_bone += len(groups) > 1
        drift += len(groups) == 1 and groups[0][0] != 1.0
        v[deform].clear()
        v[deform][g] = 1.0
        bone[v.index] = g
    multi = sum(1 for v in bm.verts if len(v[deform]) != 1)
    if multi or second_bone:
        raise ValueError(f"{second_bone} vertices gained a second bone; {multi} remain multi-bone")
    return bone, {"multi_vg": multi, "vertices_with_second_bone": second_bone,
                  "weights_renormalised_from_float_drift": drift}


def _work_scene():
    scene = bpy.data.scenes.get(PILOT_SCENE) or bpy.data.scenes.new(PILOT_SCENE)
    collection = bpy.data.collections.get(WORK_COLLECTION)
    if collection is None:
        collection = bpy.data.collections.new(WORK_COLLECTION)
    if collection.name not in scene.collection.children:
        scene.collection.children.link(collection)
    return scene, collection


def evaluate_mesh(bm, joint_names, prims, cfg, name, keep):
    """bmesh -> object with the Weighted Normal modifier -> evaluated arrays."""
    scene, collection = _work_scene()
    old = bpy.data.objects.get(name)
    if old is not None:
        old_mesh = old.data
        bpy.data.objects.remove(old)
        if old_mesh.users == 0:
            bpy.data.meshes.remove(old_mesh)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    for joint in joint_names:
        obj.vertex_groups.new(name=joint)
    for p in prims:
        mesh.materials.append(None)
    if cfg["weighted_normals"]:
        mod = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
        mod.mode = cfg["wn_mode"]
        mod.weight = cfg["wn_weight"]
        mod.thresh = cfg["wn_thresh"]
        mod.keep_sharp = True
    view_layer = scene.view_layers[0]
    view_layer.update()                     # creates the depsgraph if needed
    depsgraph = view_layer.depsgraph
    depsgraph.update()
    evaluated = obj.evaluated_get(depsgraph)
    em = bpy.data.meshes.new_from_object(evaluated, preserve_all_data_layers=True, depsgraph=depsgraph)
    try:
        nv, nl = len(em.vertices), len(em.loops)
        co = np.empty(nv * 3, dtype=np.float32)
        em.vertices.foreach_get("co", co)
        normals = np.empty(nl * 3, dtype=np.float32)
        em.corner_normals.foreach_get("vector", normals)
        uv = np.empty(nl * 2, dtype=np.float32)
        em.uv_layers["UVMap"].uv.foreach_get("vector", uv)
        loop_vert = np.empty(nl, dtype=np.int64)
        em.loops.foreach_get("vertex_index", loop_vert)
        src = np.empty(nl, dtype=np.int64)
        em.attributes["src_vertex"].data.foreach_get("value", src)
        em.calc_loop_triangles()
        nt = len(em.loop_triangles)
        tri_loops = np.empty(nt * 3, dtype=np.int64)
        em.loop_triangles.foreach_get("loops", tri_loops)
        tri_mat = np.empty(nt, dtype=np.int64)
        em.loop_triangles.foreach_get("material_index", tri_mat)
        tri_poly = np.empty(nt, dtype=np.int64)
        em.loop_triangles.foreach_get("polygon_index", tri_poly)
    finally:
        bpy.data.meshes.remove(em)
    if not keep:
        bpy.data.objects.remove(obj)
        bpy.data.meshes.remove(mesh)
    return {
        "co": co.reshape(-1, 3), "normal": normals.reshape(-1, 3), "uv": uv.reshape(-1, 2),
        "loop_vert": loop_vert, "src": src, "tri_loops": tri_loops.reshape(-1, 3),
        "tri_mat": tri_mat, "tri_poly": tri_poly, "object": obj if keep else None,
    }


# ---------------------------------------------------------------------- export

def build_primitives(ev, bone, prims, cfg):
    """Per material: de-duplicated (vertex, normal, UV) arrays and indices."""
    source_normals = np.concatenate([p["normal"] for p in prims])
    out = {}
    for prim in prims:
        mi = prim["index"]
        tris = ev["tri_loops"][ev["tri_mat"] == mi]
        if cfg["keep_source_normals"]:
            # Round trip: vertices keyed and ordered by source index.
            base = sum(len(p["position"]) for p in prims[:mi])
            order = np.arange(len(prim["position"]))
            loop_src = ev["src"] - base
            first_loop = {}
            for loop in tris.reshape(-1):
                first_loop.setdefault(int(loop_src[loop]), int(loop))
            if sorted(first_loop) != order.tolist():
                raise ValueError("Round trip lost a source vertex")
            remap = {s: s for s in order.tolist()}
            loops = [first_loop[s] for s in order.tolist()]
            positions = ev["co"][ev["loop_vert"][loops]]
            normals = source_normals[base + order]
            uvs = ev["uv"][loops]
            bones = bone[ev["loop_vert"][loops]]
            indices = np.array([remap[int(loop_src[l])] for l in tris.reshape(-1)], dtype=np.int64)
        else:
            lookup = {}
            rows = []
            indices = []
            for loop in tris.reshape(-1):
                loop = int(loop)
                n = ev["normal"][loop].astype(np.float64)
                n = (n / np.linalg.norm(n)).astype(np.float32)
                uv = ev["uv"][loop]
                key = (int(ev["loop_vert"][loop]), n.tobytes(), uv.tobytes())
                index = lookup.get(key)
                if index is None:
                    index = lookup[key] = len(rows)
                    rows.append((key[0], n, uv))
                indices.append(index)
            vidx = np.array([r[0] for r in rows], dtype=np.int64)
            positions = ev["co"][vidx]
            normals = np.array([r[1] for r in rows], dtype=np.float32).reshape(-1, 3)
            uvs = np.array([r[2] for r in rows], dtype=np.float32).reshape(-1, 2)
            bones = bone[vidx]
            indices = np.array(indices, dtype=np.int64)
        if len(positions) >= 65535 or bones.max() > 255:
            raise ValueError("Primitive exceeds uint16 indices or uint8 joints")
        joints = np.zeros((len(bones), 4), dtype=np.uint8)
        joints[:, 0] = bones
        weights = np.zeros((len(bones), 4), dtype=np.float32)
        weights[:, 0] = 1.0
        out[mi] = {
            "POSITION": positions.astype(np.float32), "NORMAL": normals.astype(np.float32),
            "TEXCOORD_0": uvs.astype(np.float32), "JOINTS_0": joints, "WEIGHTS_0": weights,
            "indices": indices.astype(np.uint16),
        }
    return out


def replacements_for(glb, built):
    reps = {}
    for mi, prim in enumerate(glb.doc["meshes"][0]["primitives"]):
        data = built[mi]
        for attr in (a for a in _ATTRS if a in prim["attributes"]):
            acc = glb.doc["accessors"][prim["attributes"][attr]]
            arr = data[attr]
            expected = {"POSITION": 5126, "NORMAL": 5126, "TEXCOORD_0": 5126,
                        "JOINTS_0": 5121, "WEIGHTS_0": 5126}[attr]
            if acc["componentType"] != expected:
                raise ValueError(f"Unexpected component type for {attr}")
            lo = hi = None
            if arr.tobytes() == glb.view_bytes(acc["bufferView"]):
                lo, hi = acc.get("min"), acc.get("max")   # unchanged data keeps its bounds
            elif "min" in acc:
                lo = [float(v) for v in arr.min(axis=0)]
                hi = [float(v) for v in arr.max(axis=0)]
            reps[prim["attributes"][attr]] = (arr.tobytes(), len(arr), lo, hi)
        acc = glb.doc["accessors"][prim["indices"]]
        if acc["componentType"] != 5123:
            raise ValueError("Expected uint16 indices")
        reps[prim["indices"]] = (data["indices"].tobytes(), len(data["indices"]), None, None)
    return reps


# ------------------------------------------------------------------ validation

def mesh_view_indices(doc):
    views = set()
    for prim in doc["meshes"][0]["primitives"]:
        for index in list(prim["attributes"].values()) + [prim["indices"]]:
            views.add(doc["accessors"][index]["bufferView"])
    return views


def _sha(data):
    return hashlib.sha256(data).hexdigest()


def mesh_stats(glb):
    """glTF-level counts and checks for one GLB (no Blender needed)."""
    doc = glb.doc
    verts = tris = 0
    max_normal_error = 0.0
    uv_min = [math.inf, math.inf]
    uv_max = [-math.inf, -math.inf]
    rigid = True
    per_material_uv = {}
    for prim in doc["meshes"][0]["primitives"]:
        a = prim["attributes"]
        p = glb.accessor(a["POSITION"])
        n = glb.accessor(a["NORMAL"]).astype(np.float64)
        w = glb.accessor(a["WEIGHTS_0"])
        j = glb.accessor(a["JOINTS_0"])
        idx = glb.accessor(prim["indices"])
        verts += len(p)
        tris += len(idx) // 3
        max_normal_error = max(max_normal_error, float(np.abs(np.linalg.norm(n, axis=1) - 1).max()))
        rigid &= bool(((w != 0).sum(axis=1) == 1).all() and (w[:, 0] == 1).all() and (j[:, 1:] == 0).all())
        if "TEXCOORD_0" not in a:
            continue
        uv = glb.accessor(a["TEXCOORD_0"]).astype(np.float64)
        uv_min = [min(uv_min[k], float(uv[:, k].min())) for k in range(2)]
        uv_max = [max(uv_max[k], float(uv[:, k].max())) for k in range(2)]
        per_material_uv[prim["material"]] = [[float(uv[:, 0].min()), float(uv[:, 1].min())],
                                             [float(uv[:, 0].max()), float(uv[:, 1].max())]]
    views = mesh_view_indices(doc)
    other = b"".join(glb.view_bytes(i) for i in range(len(doc["bufferViews"])) if i not in views)
    images = b"".join(glb.view_bytes(img["bufferView"]) for img in doc.get("images", []))
    rest = {k: v for k, v in doc.items() if k not in ("accessors", "bufferViews", "buffers")}
    return {
        "bytes": len(glb.data), "vertices": verts, "triangles": tris,
        "primitives": len(doc["meshes"][0]["primitives"]),
        "materials": len(doc.get("materials", [])), "textures": len(doc.get("textures", [])),
        "images": len(doc.get("images", [])), "animations": len(doc.get("animations", [])),
        "nodes": len(doc["nodes"]), "rigid_single_bone_weight_1": rigid,
        "max_normal_length_error": max_normal_error, "uv_bounds": [uv_min, uv_max],
        "uv_bounds_per_material": per_material_uv,
        "sha256_non_mesh_buffer_views": _sha(other), "sha256_image_bytes": _sha(images),
        "sha256_json_without_mesh_storage": _sha(dump_json(rest, "py")),
    }


def verify(original, polished):
    """Raise unless only the mesh accessors changed and every rule holds."""
    a, b = original.doc, polished.doc
    for key in set(a) | set(b):
        if key not in ("accessors", "bufferViews", "buffers") and a.get(key) != b.get(key):
            raise AssertionError(f"Top-level glTF value {key!r} changed")
    if len(a["accessors"]) != len(b["accessors"]) or len(a["bufferViews"]) != len(b["bufferViews"]):
        raise AssertionError("Accessor or bufferView count changed")
    mesh_acc = set()
    for prim in a["meshes"][0]["primitives"]:
        mesh_acc.update(list(prim["attributes"].values()) + [prim["indices"]])
    for i, (x, y) in enumerate(zip(a["accessors"], b["accessors"])):
        if i in mesh_acc:
            x = {k: v for k, v in x.items() if k not in ("count", "min", "max")}
            y = {k: v for k, v in y.items() if k not in ("count", "min", "max")}
        if x != y:
            raise AssertionError(f"Accessor {i} changed")
    views = mesh_view_indices(a)
    for i, (x, y) in enumerate(zip(a["bufferViews"], b["bufferViews"])):
        keys = lambda v: {k: w for k, w in v.items() if k not in ("byteOffset", "byteLength")}
        if keys(x) != keys(y):
            raise AssertionError(f"bufferView {i} metadata changed")
        if i not in views and original.view_bytes(i) != polished.view_bytes(i):
            raise AssertionError(f"bufferView {i} bytes changed")
    root = b["nodes"][b["scenes"][b["scene"]]["nodes"][0]]
    if root.get("scale") != [0.010966712608933449] * 3 or root.get("rotation") != [0, 1, 0, 6.123234262925839e-17]:
        raise AssertionError("Root transform changed")
    stats = mesh_stats(polished)
    if not stats["rigid_single_bone_weight_1"]:
        raise AssertionError("Output skin weights are not rigid")
    if stats["max_normal_length_error"] > 1e-5:
        raise AssertionError("Output normals are not unit length")
    if stats["animations"] != len(a.get("animations", [])):
        raise AssertionError("Animation count changed")
    return stats


# ------------------------------------------------------------------------ main

def polish(input_path, output_path=None, preset="B", keep=False, overrides=None, name=None):
    """Run the pipeline. Returns a metrics dict; writes output_path if given."""
    cfg = preset_config(preset, overrides)
    with open(input_path, "rb") as handle:
        original = Glb(handle.read())
    joint_names, prims = read_source(original)
    bm, merge_stats = build_bmesh(joint_names, prims, cfg)
    uv_layer = bm.loops.layers.uv["UVMap"]
    hard_stats = mark_hard_edges(bm, cfg, uv_layer, joint_names) if not cfg["keep_source_normals"] else {}
    bevel_stats = {"bevelled_edges": 0, "bevel_faces": 0}
    if cfg["bevel"]:
        bevel_stats = bevel_edges(bm, cfg, uv_layer, prims)
        hard_stats = mark_hard_edges(bm, cfg, uv_layer, joint_names)   # chamfers soften what they replace
    bone, rigid_stats = enforce_rigid(bm)
    stem = os.path.splitext(os.path.basename(input_path))[0]
    ev = evaluate_mesh(bm, joint_names, prims, cfg, name or f"{stem}_{preset}", keep)
    bm.free()
    built = build_primitives(ev, bone, prims, cfg)
    data = splice_mesh(original, replacements_for(original, built))
    polished = Glb(data)
    after = verify(original, polished)
    before = mesh_stats(original)
    for key in ("sha256_non_mesh_buffer_views", "sha256_image_bytes", "sha256_json_without_mesh_storage"):
        if before[key] != after[key]:
            raise AssertionError(f"{key} changed")
    if output_path:
        os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
        with open(output_path, "wb") as handle:
            handle.write(data)
    return {
        "input": input_path, "output": output_path, "preset": preset, "config": cfg,
        "json_number_style": json_style(original),
        "byte_identical_to_input": data == original.data,
        "before": before, "after": after,
        "blender": {**merge_stats, **hard_stats, **bevel_stats, **rigid_stats,
                    "blender_vertices_final": int(len(ev["co"])), "blender_triangles_final": int(len(ev["tri_loops"]))},
        "object": ev["object"].name if ev["object"] else None,
    }


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--input", required=True)
    parser.add_argument("--output")
    parser.add_argument("--preset", default="B", choices=sorted(PRESETS))
    parser.add_argument("--metrics", help="write the metrics JSON here")
    parser.add_argument("--set", action="append", default=[], metavar="KEY=JSON",
                        help="override one preset value, e.g. --set bevel_width=0.005")
    args = parser.parse_args(argv)
    overrides = {}
    for item in args.set:
        key, _, value = item.partition("=")
        overrides[key] = json.loads(value)
    metrics = polish(args.input, args.output, args.preset, overrides=overrides)
    text = json.dumps(metrics, indent=2, sort_keys=True)
    if args.metrics:
        with open(args.metrics, "w") as handle:
            handle.write(text + "\n")
    summary = {k: metrics[k] for k in ("preset", "byte_identical_to_input")}
    summary.update({"tris": [metrics["before"]["triangles"], metrics["after"]["triangles"]],
                    "verts": [metrics["before"]["vertices"], metrics["after"]["vertices"]],
                    "bytes": [metrics["before"]["bytes"], metrics["after"]["bytes"]]})
    print("VPG_POLISH", json.dumps(summary))


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
