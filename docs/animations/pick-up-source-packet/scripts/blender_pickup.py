"""Blender-side checks for the pick-up (56/57) source packet.

Reuses the ground placement review's tooling (blender_ground.py: "S<actor file>" keys for shared pairs, actor file + 1
as the receiver). One short MCP call per line; state lives in bpy.app.driver_namespace:

    exec(open(".../pick-up-source-packet/scripts/blender_pickup.py").read())
    P = bpy.app.driver_namespace["vpg_pickup"]
    P.setup(); P.build(); P.cache()
    P.short_fit()      # short-form step 1 contact at the long placement, the step-5-derived one and the fitted one
    P.save()           # ../mesh_results.json
    P.renders()        # ../screenshots (branch strips for approaches 1 and 3, short forms 1 and 3)
"""
import json, types
import bpy

REPO = "/home/Development/GitHub/chaotix610/VirtualProGrappler-V2/"
PACKET = REPO + "docs/animations/pick-up-source-packet/"
HANDS = {"left-hand", "left-fingers", "right-hand", "right-fingers"}
LEGS = {"left-upper-leg", "left-lower-leg", "left-foot", "right-upper-leg", "right-lower-leg", "right-foot"}
# Long-form placements (ground placement review, decision 7) and the branch files per approach.
LONG = {1: ((0.06, 0, 0.76), 90, [12248, 12174, 12178, 12182, 12198]), 2: ((-0.06, 0, 0.76), 270, [12250, 12176, 12180, 12184, 12200]),
        3: ((-0.23, 0, 0.75), 90, [12254, 12188, 12192, 12196, 12225]), 4: ((0.22, 0, 0.76), 270, [12252, 12186, 12190, 12194, 12223])}
SHORT = {1: [12206, 12210, 12214], 2: [12208, 12212, 12216], 3: [12233, 12237, 12241], 4: [12231, 12235, 12239]}
CANDIDATES = {  # short-form placements tried: the long one, the step-5-derived one, the contact fit
    1: [(0.06, 0.76, 90), (0.09, 0.76, 90)], 2: [(-0.06, 0.76, 270), (-0.09, 0.76, 270)],
    3: [(-0.23, 0.75, 90), (-0.52, 0.75, 90), (-0.31, 0.99, 90)], 4: [(0.22, 0.76, 270), (0.51, 0.76, 270), (0.31, 0.99, 270)],
}

M = bpy.app.driver_namespace.get("vpg_pickup") or types.SimpleNamespace()
bpy.app.driver_namespace["vpg_pickup"] = M
M.__dict__.setdefault("results", {})


def setup():
    exec(open(REPO + "docs/animations/ground-placement-review/scripts/blender_ground.py").read(), {"__name__": "vpg_ground_loader"})
    M.G = bpy.app.driver_namespace["vpg_ground"]
    M.keys = ["S%d" % f for _, _, files in LONG.values() for f in files] + ["S%d" % f for files in SHORT.values() for f in files]
    return len(M.keys)


def build():
    return M.G.build(M.keys)


def cache():
    return {k: M.G.cache(k) for k in M.keys}


def _score(key, x, z, yaw):
    G = M.G
    C = G.cache_data[key]
    ab, tb, fs = C["ab"], C["tb"], sorted(C["data"])
    hands = legs = core = 0
    for f in fs:
        pr = G._pairs(key, f, yaw, x, z)
        hands += any(ab[i] in HANDS for i, j in pr)
        legs += any(ab[i] in LEGS for i, j in pr)
        core += any(ab[i] in G.CORE and tb[j] in G.CORE for i, j in pr)
    d = G.depth(key, yaw, x, z, step=4)
    return {"samples": len(fs), "hand_contact": hands, "leg_contact": legs, "core_overlap": core, "deep_total": d[0], "deep_worst": d[1]}


def short_fit():
    out = {}
    for ap, files in SHORT.items():
        out[ap] = {}
        for x, z, yaw in CANDIDATES[ap]:
            label = "%.2f, 0, %.2f m / %d" % (x, z, yaw)
            out[ap][label] = {"S%d" % f: _score("S%d" % f, x, z, yaw) for f in files[:2]}
    M.results["short_form_placements"] = out
    return out


def save():
    with open(PACKET + "mesh_results.json", "w") as fh:
        json.dump({"generated": "2026-11-25", "blender": bpy.app.version_string, **M.results}, fh, indent=1)
        fh.write("\n")
    return PACKET + "mesh_results.json"


def renders(out_dir=PACKET + "screenshots"):
    G = M.G
    w = []
    for ap in (1, 3):
        t, yaw, files = LONG[ap]
        for f in files[2:]:
            n = G.frames_of("S%d" % f)
            w += G.render("S%d" % f, t, yaw, [0, n // 2, n], "a%d" % ap, out_dir, views=("high",), size=280)
    for ap, (x, z, yaw) in ((1, (0.06, 0.76, 90)), (3, (-0.31, 0.99, 90))):
        for f in SHORT[ap]:
            n = G.frames_of("S%d" % f)
            w += G.render("S%d" % f, (x, 0, z), yaw, [0, n // 2, n], "short%d" % ap, out_dir, views=("high",), size=280)
    return w


for _n in ("setup", "build", "cache", "short_fit", "save", "renders", "_score"):
    setattr(M, _n, globals()[_n])
