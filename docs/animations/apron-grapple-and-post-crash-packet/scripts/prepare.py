"""Placement sweeps and post-crash set-ups for the Blender study (pure Python + numpy).

    python3 -I docs/animations/apron-grapple-and-post-crash-packet/scripts/prepare.py <work_dir>

Part A (shared apron grapples, every kind 1-6 and slot 154). The ring edge is side 0 (outward normal +Z, ropes at
2.30 m, visual platform and skirt at 2.80 m, surface 0.90 m). Three surface contexts:
  F>A  actor on the floor, receiver standing on the apron (placement y +0.90)
  F>R  actor on the floor, receiver inside the ropes (y +0.90)
  A>R  actor on the apron, receiver inside the ropes, same level (y 0). Both-on-floor is not a 134/135 context:
       FL-D1 sends same-floor grabs to the ordinary lock-up.
  1. Joint pre-filter over yaw 0-345 (15), x -1.0..1.0 (0.1), z -0.6..1.8 (0.1): no actor/receiver core joints closer
     than 0.16 m on any frame, and an actor hand/forearm joint within 0.12 m of a receiver bone segment on >= 4 frames
     of the contact window (12 samples before the receiver's height onset to 4 after).
  2. Vertex surface rules for each survivor at actor yaws 135-225 (actor facing the ring within 45 deg): actor and
     receiver vertices more than 0.15 m below a surface stay outside the skirt (2.80); an upright receiver on the
     platform keeps one foot on it (<= 2.95, the CSV apron box), a lying one keeps its torso on it; A>R keeps the
     actor's feet on the apron strip. These are the ring-positions-inc2 rules; Blender then measures the penetration
     into the visual props (platform edge 2.80). The feasible actor radial interval is intersected with the
     receiver's frame-0 area (apron: pelvis 2.35-2.95; ring: <= 2.20). Each candidate also gets the receiver's
     facing relative to the ring (out = toward the floor side, in = toward the ring centre, side; +-60 deg) and its
     joint hand-contact count.
  3. The best KEEP (12) per (kind, context, facing) go to Blender for BVH verification against each other and the
     ring, plus the approved catalog placement of kinds 1, 3, 5 and 154 in its own context ("catalog" rows).

Part B (post crash). Post c1 (2.80, -2.80) has no steps; the steps quads at c0/c2 cover those posts. Set-ups follow
the engine code in src/game/combat/locomotion.ts:
  A   state 22 as recorded: 12625 from the 0.55 m trigger on the diagonal run, facing the run, root motion.
  A'  the same, moved along the diagonal run so the body first touches the visual post (contact-anchored).
  B   current SC `fixture`: yaw away from the post, hands of 12148 on the plane through the combat post,
      12147 -> 12148 -> 12149 with the per-frame joint push (constrainFixturePose).
  B'  B with the post plane moved out by B's measured penetration.
  B0  control: the same fixture chain against the middle of the side-1 skirt.
  C   posts as `brick` (existing override): pelvis 1.00 m from the post, facing it, 12005 -> 12603 (the fall branch).
Reachability: straight forced runs at every heading (5 deg) and lateral offset (-0.5..0.5 m) toward each post,
stepping 10.5 units per update, with the engine's trigger order (post first, then solid walls within 1.00 m).
Option A sweep: 12625 at every post-first trigger with three anchors (run yaw; run yaw moved to contact; yaw
facing the post), measured against the visual post, the platform and every floor wall.
Writes prepare.json and inputs.npz.
"""
from __future__ import annotations

import math
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402

import common as c  # noqa: E402

YAWS = np.arange(0, 360, 15)
XS = np.round(np.arange(-1.0, 1.0001, 0.1), 2)
ZS = np.round(np.arange(-0.6, 1.8001, 0.1), 2)
ACTOR_YAWS = [180, 165, 195, 150, 210, 135, 225]
TOL, SUPPORT, EDGE = 0.15, 0.06, 2.95
HAND_CONTACT, HAND_FRAMES = 0.12, 4
CONTEXTS = {"F>A": 0.9, "F>R": 0.9, "A>R": 0.0}
KEEP = 12
CATALOG_CONTEXT = {1: "F>A", 154: "F>A", 3: "F>R", 5: "F>R"}


def window(Pr):
    h = Pr[:, 0, 1]
    moved = np.nonzero(np.abs(h - h[0]) > 0.25)[0]
    on = int(moved[0]) if len(moved) else len(h) - 1
    return max(0, on - 12), on + 4, on


def hold(P, n):
    return np.concatenate([P, np.repeat(P[-1:], n - len(P), 0)]) if len(P) < n else P


_PAR = c.rt.parents()
SEG_A = np.array([p for p in _PAR if p >= 0])
SEG_B = np.array([i for i, p in enumerate(_PAR) if p >= 0])


def segment_distance(points, R):
    """Distance from each point [..., k, 3] to each bone segment (parent -> child) of R [..., 19, 3]: [..., k, 18]."""
    a, b = R[..., SEG_A, :], R[..., SEG_B, :]
    ab = b - a
    ap = points[..., :, None, :] - a[..., None, :, :]
    t = np.clip((ap * ab[..., None, :, :]).sum(-1) / np.maximum((ab * ab).sum(-1)[..., None, :], 1e-9), 0, 1)
    q = a[..., None, :, :] + t[..., None] * ab[..., None, :, :]
    return np.linalg.norm(points[..., :, None, :] - q, axis=-1)


def joint_prefilter(Pa, Pr, y):
    """Survivors: no core joints within 0.16 m on any frame; an actor hand/forearm joint within 0.12 m of a receiver
    bone segment on >= 4 frames of the contact window. Returns (yaw, x, z, window contact frames, min core distance)."""
    n = max(len(Pa), len(Pr))
    Pa, Pr = hold(Pa, n), hold(Pr, n)
    w0, w1, on = window(Pr)
    win = np.arange(w0, min(w1, n - 1) + 1)
    gx, gz = np.meshgrid(XS, ZS, indexing="ij")
    off = np.stack([gx.ravel(), np.full(gx.size, y), gz.ravel()], 1)          # [G, 3]
    out = []
    for yaw in YAWS:
        R = c.rot_y(Pr, yaw)                                                  # [n, 19, 3]
        core = R[:, c.CORE][None] + off[:, None, None]                        # [G, n, 7, 3]
        d = np.linalg.norm(Pa[:, c.CORE][None, :, :, None] - core[:, :, None], axis=-1).min(axis=(2, 3))
        ok = d.min(1) >= 0.16
        allr = R[win][None] + off[:, None, None]                              # [G, w, 19, 3]
        dh = segment_distance(np.broadcast_to(Pa[win][:, c.HANDS], allr.shape[:2] + (6, 3)), allr).min(axis=(2, 3))
        hands = (dh <= HAND_CONTACT).sum(1)
        for g in np.nonzero(ok & (hands >= HAND_FRAMES))[0]:
            out.append((int(yaw), float(off[g, 0]), float(off[g, 2]), int(hands[g]), round(float(d[g].min()), 3)))
    return out, (w0, w1, on)


def support_sets(V, pel, level, groups):
    """Per frame, the vertex index sets that may support the body on a surface at `level` (clip frame; rotation
    about +Y does not change heights). Upright (pelvis >= 0.45 m above): either foot; lying (0.05-0.45 m, nothing
    more than TOL below): the torso. Each set holds that element's vertices within -TOL..+SUPPORT of the surface."""
    sets = []
    for f, (fr, py) in enumerate(zip(V, pel)):
        h = py - level
        if h >= 0.45:
            keys = ("left foot", "right foot")
        elif 0.05 <= h < 0.45 and fr[:, 1].min() >= level - TOL:
            keys = ("torso",)
        else:
            continue
        band = (fr[:, 1] >= level - TOL) & (fr[:, 1] <= level + SUPPORT)
        idx = [np.nonzero(band & groups[k])[0] for k in keys]
        idx = [i for i in idx if len(i)]
        if idx:
            sets.append((f, idx))
    return sets


def zproj(V, yaws):
    """World z of clip-frame points after rotating by each yaw: [len(yaws), ...]."""
    h = np.radians(np.asarray(yaws, float)).reshape((-1,) + (1,) * (V.ndim - 1))
    return -V[..., 0] * np.sin(h) + V[..., 2] * np.cos(h)


def bound_from(zw, sets):
    """Max over support frames of the least-outward element's outermost z, per actor yaw: [A]."""
    b = np.full(zw.shape[0], -np.inf)
    for f, idx in sets:
        best = np.min(np.stack([zw[:, f, i].max(-1) for i in idx], 0), 0)
        b = np.maximum(b, best)
    return b


def catalog_placement(receiver_file):
    """Approved catalog placement (yaw, x, z) of a receiver file plus its joint metrics, or None."""
    fmap = {e["file"]: e["clipId"] for e in __import__("json").loads(c.rt.FILE_MAP.read_text())["animations"]}
    entry = next((a for a in c.rt.catalog()["animations"] if a["id"] == fmap.get(receiver_file)), None)
    pl = entry and entry.get("placement")
    if not pl:
        return None
    (x, y, z), yaw = pl["translation_m"], pl["yaw_degrees"]
    af = next(a for a, r in c.APRON.values() if r == receiver_file)
    Pa, Pr = c.joints(af), c.joints(receiver_file)
    n = max(len(Pa), len(Pr))
    Pa, Pr = hold(Pa, n), hold(Pr, n)
    w0, w1, _ = window(Pr)
    R = c.rot_y(Pr, yaw) + np.array([x, y, z])
    win = np.arange(w0, min(w1, n - 1) + 1)
    dh = segment_distance(Pa[win][:, c.HANDS], R[win]).min(axis=(1, 2))
    core = np.linalg.norm(Pa[:, c.CORE][:, :, None] - R[:, c.CORE][:, None], axis=-1).min()
    return (int(round(yaw)) % 360, float(x), float(z), int((dh <= HAND_CONTACT).sum()), round(float(core), 3))


def part_a(out):
    res, arrays = {}, {}
    A = np.array(ACTOR_YAWS, float)
    for kind, (af, rf) in c.APRON.items():
        Pa, Pr = c.joints(af), c.joints(rf)
        n = max(len(Pa), len(Pr))
        Pa_h, Pr_h = hold(Pa, n), hold(Pr, n)
        va, vr = c.clip_vertices(af), c.clip_vertices(rf)
        arrays[f"v{af}"], arrays[f"v{rf}"] = va, vr
        ja, jr = c.vertex_joint(af), c.vertex_joint(rf)
        arrays[f"vj{af}"], arrays[f"vj{rf}"] = ja, jr
        arrays[f"tris{af}"], arrays[f"tris{rf}"] = c.decode(af)["mesh"]["tris"], c.decode(rf)["mesh"]["tris"]
        sub = slice(None, None, 2)
        Va, Vr = hold(va, n)[:, sub], hold(vr, n)[:, sub]
        ga = {k: np.isin(ja[sub], v) for k, v in (*c.FEET.items(), ("torso", c.TORSO))}
        gr = {k: np.isin(jr[sub], v) for k, v in (*c.FEET.items(), ("torso", c.TORSO))}
        rec_face0 = c.facing(Pr[0])
        kres = {"actor": af, "receiver": rf, "samples": [int(len(Pa)), int(len(Pr))], "contexts": {}}
        za = zproj(Va, A)                                             # [A, n, Vs]
        za_pel0 = zproj(Pa[0, 0], A)                                  # [A]
        for ctx, y in CONTEXTS.items():
            floor_actor = ctx != "A>R"
            y_ring = 0.9 if floor_actor else 0.0
            a_low = Va[..., 1] < (0.9 if floor_actor else 0.0) - TOL
            lo_a = np.where(a_low.any(), c.SKIRT - np.where(a_low[None], za, np.inf).min(axis=(1, 2)), -np.inf)
            hi_a = np.full(len(A), np.inf)
            if not floor_actor:
                hi_a = np.minimum(EDGE - bound_from(za, support_sets(Va, Pa_h[:, 0, 1], 0.0, ga)), c.APRON_OUT - za_pel0)
                lo_a = np.maximum(lo_a, c.APRON_IN - za_pel0)
            r_low = (Vr[..., 1] + y) < y_ring - TOL
            r_sets = support_sets(Vr + np.array([0, y, 0]), Pr_h[:, 0, 1] + y, y_ring, gr)
            survivors, (w0, w1, on) = joint_prefilter(Pa, Pr, y)
            kres["window"] = [w0, w1, on]
            approved = catalog_placement(rf) if CATALOG_CONTEXT.get(kind) == ctx else None
            todo = [(yw, x, z, h, d, False) for yw, x, z, h, d in survivors]
            if approved:
                todo.append(approved + (True,))
                kres["catalog_placement"] = approved[:3]
            cands = []
            for yaw, x, z, hands, dmin, is_catalog in todo:
                Rv = c.rot_y(Vr, yaw) + np.array([x, y, z])
                zr = zproj(Rv, A)                                     # [A, n, Vs]
                lo = lo_a.copy()
                if r_low.any():
                    lo = np.maximum(lo, c.SKIRT - np.where(r_low[None], zr, np.inf).min(axis=(1, 2)))
                hi = np.minimum(hi_a, EDGE - bound_from(zr, r_sets))
                rp0 = zproj(c.rot_y(Pr[0, 0], yaw) + np.array([x, y, z]), A)
                if ctx == "F>A":
                    lo, hi = np.maximum(lo, c.APRON_IN - rp0), np.minimum(hi, c.APRON_OUT - rp0)
                else:
                    hi = np.minimum(hi, 2.20 - rp0)
                ks = np.nonzero(hi - lo >= 0)[0]
                if is_catalog:
                    ks = ks if len(ks) else [int(np.argmax(hi - lo))]
                for k in ks:
                    bearing = c.wrap(A[k] + yaw + rec_face0)
                    face = "out" if abs(bearing) <= 60 else "in" if abs(c.wrap(bearing - 180)) <= 60 else "side"
                    cands.append({"yaw": yaw, "x": x, "z": z, "actor_yaw": int(A[k]), "r_lo": round(float(lo[k]), 3),
                                  "r_hi": round(float(hi[k]), 3), "r": round(float(lo[k] + hi[k]) / 2, 3),
                                  "margin_cm": round(float(hi[k] - lo[k]) * 100, 1), "hand_frames_joint": hands,
                                  "core_joint_min_m": dmin, "receiver_facing": face,
                                  "receiver_bearing_deg": round(bearing, 1), "catalog": is_catalog})
            groups = {}
            for cnd in cands:
                groups.setdefault("catalog" if cnd["catalog"] else cnd["receiver_facing"], []).append(cnd)
            ctx_res = {"joint_survivors": len(survivors), "surface_feasible": len(cands), "by_facing": {}}
            for face, lst in groups.items():
                lst.sort(key=lambda d: (-d["hand_frames_joint"], -d["margin_cm"], abs(d["actor_yaw"] - 180)))
                distinct, seen = [], set()
                for d in lst:
                    k = (d["yaw"], d["x"], d["z"])
                    if k in seen:
                        continue
                    seen.add(k)
                    distinct.append(d)
                ctx_res["by_facing"][face] = {"count": len(lst), "placements": len(seen),
                                              "placement_yaws": sorted({d["yaw"] for d in lst}),
                                              "max_hand_frames_joint": lst[0]["hand_frames_joint"],
                                              "top": distinct[:KEEP]}
            kres["contexts"][ctx] = ctx_res
            print(f"  kind {kind} {ctx}: joint {len(survivors)}, surface {len(cands)}, "
                  + ", ".join(f"{f} {v['placements']}p max {v['max_hand_frames_joint']}" for f, v in ctx_res["by_facing"].items()),
                  flush=True)
        res[str(kind)] = kres
    return res, arrays


# ----------------------------------------------------------------------------- Part B
def bearing(v):
    return math.degrees(math.atan2(v[0], v[1]))


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def place_chain(chain, origin_pelvis_xz, yaw, root_motion=True):
    """World vertices/joints for consecutive clips, pelvis-continuous, yaw fixed. Returns list of (fid, f, V, P)."""
    frames, offset = [], None
    for k, fid in enumerate(chain):
        V, P = c.clip_vertices(fid), c.joints(fid)
        if offset is None:
            p0 = c.rot_y(P[0, 0], yaw)
            offset = np.array([origin_pelvis_xz[0] - p0[0], 0.0, origin_pelvis_xz[1] - p0[2]])
        else:
            prev = frames[-1][3][0]
            p0 = c.rot_y(P[0, 0], yaw)
            offset = np.array([prev[0] - p0[0], 0.0, prev[2] - p0[2]])
        for f in range(len(P)):
            frames.append((fid, f, c.rot_y(V[f], yaw) + offset, c.rot_y(P[f], yaw) + offset))
    return frames


def post_metrics(frames, post, walls, steps):
    """Per-frame gaps (cm): visual post surface, platform square; plus end clearances."""
    ax = np.array(post["axis_xz_m"])
    r, (y0, y1) = post["radius_m"], post["y_m"]
    rows = []
    for fid, f, V, P in frames:
        d = np.linalg.norm(V[:, [0, 2]] - ax, axis=1) - r
        in_band = (V[:, 1] >= y0) & (V[:, 1] <= y1)
        post_gap = float(d[in_band].min()) if in_band.any() else float("inf")
        low = V[V[:, 1] < c.MAT_Y - 0.02]
        plat = np.maximum(np.abs(low[:, 0]), np.abs(low[:, 2])) - c.SKIRT if len(low) else np.array([np.inf])
        rows.append({"file": fid, "frame": f, "post_gap_cm": round(post_gap * 100, 1),
                     "platform_gap_cm": round(float(plat.min()) * 100, 1),
                     "pelvis_xz_m": [round(float(P[0, 0]), 3), round(float(P[0, 2]), 3)],
                     "pelvis_y_m": round(float(P[0, 1]), 3)})
    end = frames[-1][2]
    wall_gaps = {}
    for w in walls:
        a, b, n = np.array(w["a"]) / 100, np.array(w["b"]) / 100, np.array(w["normal"])
        s = b - a
        t = np.clip(((end[:, [0, 2]] - a) @ s) / (s @ s), 0, 1)
        dist = np.linalg.norm(end[:, [0, 2]] - (a + t[:, None] * s), axis=1)
        wall_gaps.setdefault(w["piece"], []).append(float(dist.min()))
    inside_steps = any(c.inside_polygon((v[0] * 100, v[2] * 100), poly) for poly in steps for v in end[::7])
    return rows, {k: round(min(v) * 100, 1) for k, v in wall_gaps.items()}, inside_steps


def reachability(geo):
    walls = [dict(w, a=np.array(w["a"]) / 100, b=np.array(w["b"]) / 100, normal=np.array(w["normal"]))
             for w in geo["walls"]]
    step_polys = [[(x / 100, z / 100) for x, z in p] for p in geo["steps"]]
    speed = 0.105
    res = {}
    for post in geo["posts"]:
        p = np.array(post, float) / 100
        name = f"({int(post[0])}, {int(post[1])})"
        tally, post_first, dists, headings, triggers = {}, 0, [], set(), []
        for th in range(0, 360, 5):
            d = np.array([math.sin(math.radians(th)), math.cos(math.radians(th))])
            perp = np.array([d[1], -d[0]])
            for L in np.arange(-0.5, 0.5001, 0.1):
                path0 = p + perp * L

                def valid(q):
                    if max(abs(q[0]), abs(q[1])) < c.SKIRT + c.WALL_RADIUS:
                        return False
                    if abs(q[0]) > 5.0 or q[1] > 5.0 or q[1] < -6.6:
                        return False
                    return not any(c.inside_polygon(q, poly) for poly in step_polys)
                # the runner needs 2 m of free floor before the closest approach
                if not all(valid(path0 - d * s) for s in np.arange(0.6, 2.6, 0.1)):
                    tally["no floor run-up"] = tally.get("no floor run-up", 0) + 1
                    continue
                s = 2.6
                while s > 0.6 and not valid(path0 - d * s):
                    s -= 0.1
                outcome = "none"
                for _ in range(80):
                    q = path0 - d * s
                    if np.linalg.norm(q - p) <= c.POST_TRIGGER and (p - q) @ d >= 0:
                        outcome = "post"
                        dists.append(float(np.linalg.norm(q - p)))
                        triggers.append([[round(float(q[0]), 4), round(float(q[1]), 4)], d.tolist(), th])
                        break
                    hit = None
                    for w in walls:
                        gap = (q - w["a"]) @ w["normal"]
                        if gap < 0 or gap > 1.0 or d @ w["normal"] >= 0:
                            continue
                        seg = w["b"] - w["a"]
                        proj = (q - w["a"]) @ seg
                        if 0 <= proj <= seg @ seg:
                            hit = w["piece"]
                            break
                    if hit:
                        outcome = hit
                        break
                    s -= speed
                tally[outcome] = tally.get(outcome, 0) + 1
                if outcome == "post":
                    post_first += 1
                    headings.add(th)
        res[name] = {"runs": sum(tally.values()), "outcomes": tally, "post_first": post_first,
                     "post_first_headings_deg": sorted(headings),
                     "trigger_distance_m": [round(min(dists), 3), round(max(dists), 3)] if dists else None,
                     "triggers": triggers}
    return res


def option_a_sweep(geo, posts_meta, reach, contact_axis_m):
    """12625 at every post-first trigger of the reachability runs.

    "A run": no rebase, yaw = the run heading (the whipped runner keeps facing its run).
    "A' run": the same yaw, pelvis moved forward along the run until it is contact_axis_m from the visual post axis
    (the distance at which set-up A' first touches the post), or to the closest approach when the line passes wider.
    "A face": no rebase, yaw turned to face the combat post (the brick-style yaw), kept to show its end positions.
    Per run: minimum gap to the visual post (cm), to the platform square, end-pose clearance to each wall piece and the
    frames with a vertex behind a wall face (inside its span, within 0.5 m of it, below the piece's height)."""
    V0 = c.clip_vertices(12625)
    P0 = c.joints(12625)
    walls = [dict(w, a=np.array(w["a"]) / 100, b=np.array(w["b"]) / 100, normal=np.array(w["normal"]))
             for w in geo["walls"]]
    height = {"skirt": c.MAT_Y - 0.02, "steps": c.MAT_Y - 0.02, "barricade": 1.0, "announceTable": 1.0}
    out = {}
    for name, r in reach.items():
        if not r["triggers"]:
            continue
        post = np.array([float(v) for v in name.strip("()").split(",")]) / 100
        meta = next(m for m in posts_meta.values() if m["combat_post_units"] == [post[0] * 100, post[1] * 100])
        axis, radius, (y0, y1) = np.array(meta["axis_xz_m"]), meta["radius_m"], meta["y_m"]
        rows = {"A run": [], "A' run": [], "A face": []}
        for q, d, th in r["triggers"]:
            q, d = np.array(q), np.array(d)
            for key in rows:
                pelvis, yaw, shift = q, float(th), 0.0
                if key == "A' run":
                    rel = axis - q
                    along = float(rel @ d)
                    disc = along ** 2 - (float(rel @ rel) - contact_axis_m ** 2)
                    shift = max(0.0, along - math.sqrt(disc) if disc >= 0 else along)
                    pelvis = q + d * shift
                elif key == "A face":
                    yaw = math.degrees(math.atan2(post[0] - q[0], post[1] - q[1]))
                p0 = c.rot_y(P0[0, 0], yaw)
                off = np.array([pelvis[0] - p0[0], 0.0, pelvis[1] - p0[2]])
                W = c.rot_y(V0, yaw) + off
                dpost = np.linalg.norm(W[..., [0, 2]] - axis, axis=-1) - radius
                band = (W[..., 1] >= y0) & (W[..., 1] <= y1)
                post_gap = float(np.where(band, dpost, np.inf).min())
                low = W[..., 1] < c.MAT_Y - 0.02
                plat = np.where(low, np.maximum(np.abs(W[..., 0]), np.abs(W[..., 2])) - c.SKIRT, np.inf).min()
                end = W[-1][:, [0, 2]]
                path = (c.rot_y(P0[:, 0], yaw) + off)[:, [0, 2]]
                clear, behind, pelvis_gap = {}, {}, {}
                for w in walls:
                    seg = w["b"] - w["a"]
                    tp = ((path - w["a"]) @ seg) / (seg @ seg)
                    gp = (path - w["a"]) @ w["normal"]
                    ok = (tp >= 0) & (tp <= 1) & (gp > -0.5)
                    if ok.any():
                        pelvis_gap[w["piece"]] = min(pelvis_gap.get(w["piece"], np.inf), float(gp[ok].min()))
                for w in walls:
                    seg = w["b"] - w["a"]
                    t = np.clip(((end - w["a"]) @ seg) / (seg @ seg), 0, 1)
                    dist = float(np.linalg.norm(end - (w["a"] + t[:, None] * seg), axis=1).min())
                    clear[w["piece"]] = min(clear.get(w["piece"], np.inf), dist)
                    tt = ((W[..., [0, 2]] - w["a"]) @ seg) / (seg @ seg)
                    gap = (W[..., [0, 2]] - w["a"]) @ w["normal"]
                    hit = ((gap < -0.02) & (gap > -0.5) & (tt >= 0) & (tt <= 1) & (W[..., 1] < height[w["piece"]]))
                    n = int(hit.any(axis=1).sum())
                    if n:
                        behind[w["piece"]] = max(behind.get(w["piece"], 0), n)
                rows[key].append({"heading_deg": th, "trigger_pelvis_m": q.round(3).tolist(), "shift_m": round(shift, 3),
                                  "post_gap_cm": round(post_gap * 100, 1), "platform_gap_cm": round(float(plat) * 100, 1),
                                  "end_pelvis_m": [round(float(v), 3) for v in (c.rot_y(P0[-1, 0], yaw) + off)[[0, 2]]],
                                  "end_clearance_cm": {k: round(v * 100, 1) for k, v in clear.items()},
                                  "pelvis_min_wall_gap_cm": {k: round(v * 100, 1) for k, v in pelvis_gap.items()},
                                  "frames_behind_a_wall": behind})
        summary = {}
        for key, rr in rows.items():
            pieces = sorted({k for x in rr for k in x["frames_behind_a_wall"]})
            summary[key] = {
                "runs": len(rr),
                "shift_m": [min(x["shift_m"] for x in rr), max(x["shift_m"] for x in rr)],
                "post_gap_cm": [min(x["post_gap_cm"] for x in rr), max(x["post_gap_cm"] for x in rr)],
                "runs_touching_post": sum(1 for x in rr if x["post_gap_cm"] <= 0.5),
                "runs_penetrating_post": sum(1 for x in rr if x["post_gap_cm"] < -0.5),
                "platform_gap_cm_min": min(x["platform_gap_cm"] for x in rr),
                "runs_into_platform": sum(1 for x in rr if x["platform_gap_cm"] < -0.5),
                "end_clearance_cm_min": {k: min(x["end_clearance_cm"][k] for x in rr) for k in rr[0]["end_clearance_cm"]},
                "runs_behind_a_wall": {k: sum(1 for x in rr if k in x["frames_behind_a_wall"]) for k in pieces},
                "pelvis_min_wall_gap_cm": {k: min(x["pelvis_min_wall_gap_cm"].get(k, np.inf) for x in rr)
                                           for k in ("skirt", "barricade")},
                "runs_pelvis_within_30cm_of_a_wall": sum(1 for x in rr if min(
                    [v for k, v in x["pelvis_min_wall_gap_cm"].items() if k in ("skirt", "barricade", "steps")] or [999]) < 30),
            }
            print(f"  sweep {name} {key}: {summary[key]}")
        out[name] = {"summary": summary, "runs": rows}
    return out


def part_b():
    geo = c.sim_walls()
    posts = c.post_cylinders()
    post = posts["ring-post-sw"]                       # (+x, -z): combat post c1 (280, -280)
    cp = np.array(post["combat_post_units"], float) / 100
    out_diag = unit(cp)
    run_dir = -out_diag
    yaw_run = bearing(run_dir)
    trig = cp + out_diag * c.POST_TRIGGER
    setups = {}
    # A: 12625 at the trigger, facing the run.
    setups["A"] = {"chain": [12625], "yaw": yaw_run, "pelvis": trig.tolist(),
                   "label": "A  state 22: 12625 from the 0.55 m trigger, facing the run"}
    # A': contact-anchored along the run.
    frames = place_chain([12625], trig, yaw_run)
    gaps = [r["post_gap_cm"] for r in post_metrics(frames[:12], post, geo["walls"], geo["steps"])[0]]
    shift = max(0.0, min(gaps) / 100)
    setups["A'"] = {"chain": [12625], "yaw": yaw_run, "pelvis": (trig + run_dir * shift).tolist(),
                    "shift_m": round(shift, 3), "label": f"A' 12625 moved {shift * 100:.0f} cm along the diagonal run to touch the post"}
    # B: SC fixture on the post (locomotion.ts enterPositionalStun + constrainFixturePose).
    n = out_diag
    hands = float((c.joints(12148)[0, c.J("left-hand"), 2] + c.joints(12148)[0, c.J("right-hand"), 2]) / 2)
    P147 = c.joints(12147)
    travel = float(P147[-1, 0, 2] - P147[0, 0, 2])
    yaw_b = bearing(n)
    origin = cp + n * (-hands - travel)                # clip-frame origin, as body.position
    pel0 = origin + c.rot_y(P147[0, 0], yaw_b)[[0, 2]]
    setups["B"] = {"chain": [12147, 12148, 12149], "yaw": yaw_b, "pelvis": pel0.tolist(), "fixture_point": cp.tolist(),
                   "fixture_normal": n.tolist(), "hands_z_m": round(hands, 3), "entry_travel_m": round(travel, 3),
                   "label": "B  SC fixture (current): 12147 > 12148 > 12149, back to the post"}
    wall_pt, wall_n = np.array([c.SKIRT, 0.0]), np.array([1.0, 0.0])
    origin0 = wall_pt + wall_n * (-hands - travel)
    setups["B0"] = {"chain": [12147, 12148, 12149], "yaw": bearing(wall_n),
                    "pelvis": (origin0 + c.rot_y(P147[0, 0], bearing(wall_n))[[0, 2]]).tolist(),
                    "fixture_point": wall_pt.tolist(), "fixture_normal": wall_n.tolist(),
                    "label": "B0 control: the same fixture chain on the side-1 skirt"}
    setups["C"] = {"chain": [12005, 12603], "yaw": yaw_run, "pelvis": (cp + out_diag * 1.0).tolist(),
                   "label": "C  posts as brick: 12005 > 12603 (fall branch), pelvis 1.00 m from the post"}
    results, arrays = {}, {}

    def run(key, s):
        frames = place_chain(s["chain"], np.array(s["pelvis"]), s["yaw"])
        if "fixture_point" in s:                       # per-frame joint push out of the fixture plane
            pt, nn = np.array(s["fixture_point"]), np.array(s["fixture_normal"])
            pushed = []
            for fid, f, V, P in frames:
                push = max(0.0, float(((pt - P[:, [0, 2]]) @ nn).max()))
                dv = np.array([nn[0] * push, 0.0, nn[1] * push])
                pushed.append((fid, f, V + dv, P + dv))
            frames = pushed
        rows, end_walls, end_in_steps = post_metrics(frames, post, geo["walls"], geo["steps"])
        hand_rows = [{"file": fid, "frame": f, "hand_y_m": [round(float(P[c.J('left-hand'), 1]), 3),
                                                             round(float(P[c.J('right-hand'), 1]), 3)]}
                     for fid, f, V, P in frames]
        first_contact = next((r for r in rows if r["post_gap_cm"] <= 0.5 or r["platform_gap_cm"] <= 0.5), None)
        results[key] = dict(s, frames=len(frames), per_frame=rows, hands=hand_rows[::4],
                            min_post_gap_cm=min(r["post_gap_cm"] for r in rows),
                            min_platform_gap_cm=min(r["platform_gap_cm"] for r in rows),
                            first_contact=first_contact, end_pelvis_xz_m=rows[-1]["pelvis_xz_m"],
                            end_pelvis_y_m=rows[-1]["pelvis_y_m"], end_wall_clearance_cm=end_walls,
                            end_inside_steps=end_in_steps,
                            end_fit_12520=c.fit(frames[-1][3], c.reference_pose("lying face up 12520"), 2.0),
                            end_fit_12519=c.fit(frames[-1][3], c.reference_pose("stance 12519"), 2.0))
        picks = sorted({int(round(x)) for x in np.linspace(0, len(frames) - 1, 6)})
        results[key]["render_frames"] = [[frames[i][0], frames[i][1]] for i in picks]
        for t, i in enumerate(picks):
            arrays[f"pb_{key}_{t}"] = frames[i][2].astype(np.float32)
        arrays[f"pball_{key}"] = np.stack([fr[2] for fr in frames]).astype(np.float32)
        print(f"  B {key}: min post gap {results[key]['min_post_gap_cm']} cm, platform {results[key]['min_platform_gap_cm']} cm, "
              f"end pelvis {results[key]['end_pelvis_xz_m']} y {results[key]['end_pelvis_y_m']}, walls {end_walls}")

    for key, s in setups.items():
        run(key, s)
        if key == "B":
            # B': the same fixture chain with the plane moved out by B's measured penetration (post offset).
            off = max(0.0, -results["B"]["min_post_gap_cm"] / 100)
            nn = np.array(s["fixture_normal"])
            run("B'", dict(s, pelvis=(np.array(s["pelvis"]) + nn * off).tolist(),
                           fixture_point=(np.array(s["fixture_point"]) + nn * off).tolist(), plane_offset_m=round(off, 3),
                           label=f"B' fixture with the post plane moved out {off * 100:.1f} cm (B's penetration)"))
    arrays["tris_body"] = c.decode(12625)["mesh"]["tris"]
    reach = reachability(geo)
    a_pelvis = np.array(setups["A'"]["pelvis"])
    contact_axis = float(np.linalg.norm(a_pelvis - np.array(post["axis_xz_m"])))
    contact_combat = float(np.linalg.norm(a_pelvis - cp))
    results["A'"]["contact_distance_m"] = {"visual_axis": round(contact_axis, 3), "combat_post": round(contact_combat, 3)}
    return {"post_used": "ring-post-sw (combat post c1 at (280, -280); no steps at c1/c3)", "posts": posts,
            "platform": c.platform_extent(), "ropes": c.rope_lines(), "setups": results,
            "reachability": reach, "option_a_sweep": option_a_sweep(geo, posts, reach, contact_axis)}, arrays


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    a, arrays = part_a(out)
    b, barrays = part_b()
    arrays.update(barrays)
    props = c.ring_props()
    for name, m in props.items():
        arrays[f"prop_{name}"] = m["verts"].astype(np.float32)
        arrays[f"proptris_{name}"] = m["tris"]
    np.savez_compressed(out / "inputs.npz", **arrays)
    c.dump({"part_a": a, "part_b": b, "props": {k: v["group"] for k, v in props.items()},
            "seconds": round(time.time() - t0, 1)}, out / "prepare.json")
    for post, r in b["reachability"].items():
        print(f"  reach {post}: {r['outcomes']} post-first headings {r['post_first_headings_deg'][:3]}..")
    print(f"prepare: {time.time() - t0:.1f} s")


if __name__ == "__main__":
    main()
