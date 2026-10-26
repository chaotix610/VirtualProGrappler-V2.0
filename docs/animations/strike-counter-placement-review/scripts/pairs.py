"""Shared helpers for the strike-counter placement review (read-only; no repo data is written).

Decodes this project's baked GLBs the same way src/data/combat/clips.ts does and returns world joint
positions in glTF metres (+Y up, wrestler faces +Z). Pairs are resolved through catalog `pair` metadata.
"""
import json, math, struct, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[4]
CATALOG = json.loads((ROOT / "data/animations/animations.json").read_text())
BY_ID = {a["id"]: a for a in CATALOG["animations"]}
JOINTS = [j["node"] for j in CATALOG["skeleton"]]

TARGETS = [
    (15021, "standing-clothesline-01-strong-strike-counter-part-1-target"),
    (15032, "throat-thrust-01-counter-target"),
    (15048, "spinning-back-kick-04-counter-target"),
    (15108, "mongolian-chop-strong-strike-counter-target"),
    (15122, "roundhouse-middle-kick-01-counter-part-1-target"),
    (15229, "diving-spinning-lariat-counter-target"),
    (15232, "diving-shoulder-block-counter-target"),
    (15255, "shoulder-block-running-strike-counter-target"),
    (15347, "strong-attack-d-pad-b-target"),
    (15403, "front-special-grapple-special-counter-punch-target"),
    (15407, "dragon-screw-counter-02-target"),
    (15411, "standing-clothesline-01-counter-kick-target"),
    (15415, "elbow-crush-counter-target"),
    (15417, "pushing-takedown-counter-target"),
    (15421, "leg-push-takedown-counter-target"),
    (15423, "manhattan-drop-counter-target"),
    (15433, "low-blow-counter-03-target"),
    (15451, "counter-stunner-target"),
    (15453, "special-back-grapple-target"),
    (15455, "enzuigiri-kick-reversal-target"),
]


def pair(target_id):
    """(actor entry, target entry) through the catalog's explicit pair metadata only."""
    target = BY_ID[target_id]
    actor = BY_ID[target["pair"]["actor_id"]]
    assert target["pair"]["actor_path"] == actor["path"]
    assert actor["pair"]["target_id"] == target_id and actor["pair"]["target_path"] == target["path"]
    return actor, target


def _qmul(a, b):
    x, y, z, w = a; X, Y, Z, W = b
    return (w*X + x*W + y*Z - z*Y, w*Y - x*Z + y*W + z*X, w*Z + x*Y - y*X + z*W, w*W - x*X - y*Y - z*Z)


def _qrot(v, q):
    x, y, z, w = q
    tx, ty, tz = 2*(y*v[2]-z*v[1]), 2*(z*v[0]-x*v[2]), 2*(x*v[1]-y*v[0])
    return (v[0]+w*tx+y*tz-z*ty, v[1]+w*ty+z*tx-x*tz, v[2]+w*tz+x*ty-y*tx)


def glb(path):
    data = (ROOT / "assets/animations" / path).read_bytes()
    n = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20+n])
    off = 20 + n
    blen = struct.unpack_from("<I", data, off)[0]
    return doc, data[off+8:off+8+blen]


def frames(path):
    """World joint positions per baked sample, metres, catalog skeleton order."""
    doc, bin_ = glb(path)
    def acc(i):
        a = doc["accessors"][i]; bv = doc["bufferViews"][a["bufferView"]]
        k = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
        start = bv.get("byteOffset", 0) + a.get("byteOffset", 0); stride = bv.get("byteStride", k*4)
        return [struct.unpack_from("<%df" % k, bin_, start + r*stride) for r in range(a["count"])]
    nodes = doc["nodes"]; parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    anim = doc["animations"][0]
    chans = [(c["target"]["node"], c["target"]["path"], acc(anim["samplers"][c["sampler"]]["output"])) for c in anim["channels"]]
    count = len(chans[0][2])
    idx = [next(i for i, n in enumerate(nodes) if n.get("name") == j) for j in JOINTS]
    out = []
    for f in range(count):
        loc = [[tuple(n.get("translation", (0, 0, 0))), tuple(n.get("rotation", (0, 0, 0, 1)))] for n in nodes]
        for node, kind, vals in chans:
            loc[node][0 if kind == "translation" else 1] = vals[f]
        cache = {}
        def world(i):
            if i in cache: return cache[i]
            p, q = loc[i]
            if i in parent:
                pp, pq = world(parent[i]); r = _qrot(p, pq)
                p, q = (pp[0]+r[0], pp[1]+r[1], pp[2]+r[2]), _qmul(pq, q)
            cache[i] = (p, q); return cache[i]
        out.append([world(i)[0] for i in idx])
    return out


def place(p, t, yaw):
    """Engine convention (geometry.rotate): rotate about +Y by yaw degrees, then add t (metres)."""
    s, c = math.sin(math.radians(yaw)), math.cos(math.radians(yaw))
    return (t[0] + p[0]*c + p[2]*s, t[1] + p[1], t[2] + p[2]*c - p[0]*s)


def facing(frame):
    """Facing yaw (engine bearing, 0 = +Z) from the hip axis; a wrestler's left hip is at +X at rest."""
    l, r = frame[JOINTS.index("left-upper-leg")], frame[JOINTS.index("right-upper-leg")]
    lx, lz = l[0]-r[0], l[2]-r[2]
    return math.degrees(math.atan2(-lz, lx))  # forward = (-L.z, L.x) -> bearing atan2(fx, fz)
