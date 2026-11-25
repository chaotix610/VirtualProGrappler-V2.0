"""Blender-side checks for the ground drag source packet (12326–12357).

Reuses the ground placement review's tooling (blender_ground.py) and adds "D<actor file>" keys for the drag pairs,
which live in assets/animations/unidentified/ rather than shared/. Run each step as its own short MCP call (the
namespace resets per call; state lives in bpy.app.driver_namespace):

    exec(open(".../drag-source-packet/scripts/blender_drag.py").read())
    D = bpy.app.driver_namespace["vpg_drag"]
    D.setup()             # load blender_ground.py and register the D keys
    D.build()             # import the 12 entry/loop/let-go pairs (about 4 s)
    D.cache()             # evaluate both skinned meshes per frame
    D.regions()           # per loop: placements (aligned yaw) where the hands hold the gripped limb on every frame, no core overlap
    D.check()             # entry/loop/let-go at the proposed placements: grip frames, core overlap, deep vertices
    D.compare()           # deep-vertex totals at the proposed placement, the region centre and (face up head) the 70 spot
    D.save()              # writes ../mesh_results.json
    D.renders(out_dir)    # Workbench sheets used by the packet

Conventions are blender_ground.py's: engine metres, the target placed relative to the actor at identity.
"""
import json, os, types
import bpy

REPO = "/home/Development/GitHub/chaotix610/VirtualProGrappler-V2/"
PACKET = REPO + "docs/animations/drag-source-packet/"
POOL = "assets/animations/unidentified/"
HANDS = {"left-hand", "left-fingers", "right-hand", "right-fingers"}
GROUPS = {
    # name: (first actor file, gripped receiver bones, aligned yaw, proposed placement x, z in metres)
    "faceUpHead": (12326, {"left-hand", "left-forearm", "right-hand", "right-forearm", "left-upper-arm", "right-upper-arm"}, 0, 0.0, 1.30),
    "faceUpFeet": (12334, {"right-foot", "right-lower-leg"}, 180, 0.0, 1.50),
    "faceDownHead": (12342, {"right-forearm", "right-hand", "right-upper-arm"}, 180, 0.0, 1.30),
    "faceDownFeet": (12350, {"left-foot", "left-lower-leg"}, 0, 0.0, 1.40),
}
CATEGORY = {"faceUpHead": (0.0, 1.0), "faceUpFeet": (0.0, 1.5), "faceDownHead": (0.0, 1.3), "faceDownFeet": (0.0, 1.4)}

M = bpy.app.driver_namespace.get("vpg_drag") or types.SimpleNamespace()
bpy.app.driver_namespace["vpg_drag"] = M
M.__dict__.setdefault("results", {})


def _path(file):
    # Catalogued since the integration (2026-11-25): shared/ground/dragging/, via the explicit file map.
    fm = json.load(open(REPO + "data/animations/animation-file-map.json"))
    clip = next((e["clipId"] for e in fm["animations"] if e["file"] == file), None)
    if clip:
        cat = json.load(open(REPO + "data/animations/animations.json"))
        entry = next((a for a in cat["animations"] if a["id"] == clip), None)
        if entry:
            return "assets/animations/" + entry["path"]
    direct = POOL + "unnamed/unnamed-%d.glb" % file
    if os.path.exists(REPO + direct):
        return direct
    for d, _, fs in os.walk(REPO + POOL):
        for f in fs:
            if f.endswith(".glb") and str(file) in f:
                return os.path.relpath(os.path.join(d, f), REPO)
    raise KeyError(file)


def setup():
    exec(open(REPO + "docs/animations/ground-placement-review/scripts/blender_ground.py").read(), {"__name__": "vpg_ground_loader"})
    G = bpy.app.driver_namespace["vpg_ground"]
    drag = {}
    for base, *_ in GROUPS.values():
        for off, part in ((0, "entry"), (2, "loop"), (4, "letGo")):
            a = base + off
            drag["D%d" % a] = (_path(a), _path(a + 1), "drag %s %d/%d" % (part, a, a + 1))
    g = G.build.__globals__
    original = g["pair_paths"]
    g["pair_paths"] = lambda key, _o=original, _d=drag: _d[key] if key in _d else _o(key)
    G.pair_paths = g["pair_paths"]
    M.G, M.keys = G, sorted(drag)
    return M.keys


def build():
    return M.G.build(M.keys)


def cache():
    return {k: M.G.cache(k, step=1) for k in M.keys}


def _grip(key, limb, yaw, x, z):
    G = M.G
    C = G.cache_data[key]
    ab, tb, fs = C["ab"], C["tb"], sorted(C["data"])
    grip, core = [], []
    for f in fs:
        pr = G._pairs(key, f, yaw, x, z)
        if any(ab[i] in HANDS and tb[j] in limb for i, j in pr):
            grip.append(f)
        if any(ab[i] in G.CORE and tb[j] in G.CORE for i, j in pr):
            core.append(f)
    return fs, grip, core


def regions(step=0.025):
    out = {}
    for name, (base, limb, yaw, x0, z0) in GROUPS.items():
        key = "D%d" % (base + 2)
        ok = []
        for dx in range(-6, 7):
            for dz in range(-8, 9):
                x, z = round(x0 + dx * step, 3), round(z0 + dz * step, 3)
                fs, grip, core = _grip(key, limb, yaw, x, z)
                if len(grip) == len(fs) and not core:
                    ok.append((x, z))
        out[name] = {
            "loop": key, "yaw": yaw, "searched": {"x": [round(x0 - 6 * step, 3), round(x0 + 6 * step, 3)], "z": [round(z0 - 8 * step, 3), round(z0 + 8 * step, 3)], "step_m": step},
            "valid_count": len(ok),
            "centre_m": [round(sum(p[0] for p in ok) / len(ok), 3), round(sum(p[1] for p in ok) / len(ok), 3)] if ok else None,
            "x_range_m": [min(p[0] for p in ok), max(p[0] for p in ok)] if ok else None,
            "z_range_m": [min(p[1] for p in ok), max(p[1] for p in ok)] if ok else None,
        }
    M.results["regions"] = out
    return out


def check():
    G = M.G
    out = {}
    for name, (base, limb, yaw, x, z) in GROUPS.items():
        row = {"placement_m": [x, 0, z], "yaw": yaw}
        for off, part in ((0, "entry"), (2, "loop"), (4, "letGo")):
            key = "D%d" % (base + off)
            fs, grip, core = _grip(key, limb, yaw, x, z)
            d = G.depth(key, yaw, x, z, step=4)
            row[part] = {"samples": len(fs), "grip_frames": G._ranges(grip), "grip_count": len(grip), "core_frames": G._ranges(core),
                         "deep_vertices": {"total": d[0], "worst": d[1], "worst_frame": d[2], "frames": d[3]}}
        out[name] = row
    M.results["proposed"] = out
    return out


def compare():
    G = M.G
    out = {}
    for name, (base, limb, yaw, x, z) in GROUPS.items():
        key = "D%d" % (base + 2)
        pts = {"proposed": (x, z), "category_70_spot": CATEGORY[name]}
        centre = M.results.get("regions", {}).get(name, {}).get("centre_m")
        if centre:
            pts["region_centre"] = tuple(centre)
        row = {}
        for label, (px, pz) in pts.items():
            d = G.depth(key, yaw, px, pz, step=4)
            _, grip, core = _grip(key, limb, yaw, px, pz)
            row[label] = {"placement_m": [px, 0, pz], "deep_total": d[0], "deep_worst": d[1], "grip_count": len(grip), "core_frames": len(core)}
        out[name] = row
    M.results["compare"] = out
    return out


def save():
    with open(PACKET + "mesh_results.json", "w") as fh:
        json.dump({"generated": "2026-11-24", "blender": bpy.app.version_string, **M.results}, fh, indent=1)
        fh.write("\n")
    return PACKET + "mesh_results.json"


def renders(out_dir=PACKET + "screenshots"):
    G = M.G
    w = []
    for name, (base, limb, yaw, x, z) in GROUPS.items():
        w += G.render("D%d" % (base + 2), (x, 0, z), yaw, [0, 13], name, out_dir, views=("side", "top"), size=300)
    w += G.render("D12328", (0, 0, 1.0), 0, [13], "faceUpHead_at70spot", out_dir, views=("side",), size=300)
    w += G.render("D12326", (0, 0, 1.3), 0, [0, 11, 22], "faceUpHead_entry", out_dir, views=("side",), size=300)
    w += G.render("D12330", (0, 0, 1.3), 0, [0, 10], "faceUpHead_letGo", out_dir, views=("side",), size=300)
    return w


for _n in ("setup", "build", "cache", "regions", "check", "compare", "save", "renders", "_grip", "_path"):
    setattr(M, _n, globals()[_n])
M.GROUPS, M.CATEGORY = GROUPS, CATEGORY
