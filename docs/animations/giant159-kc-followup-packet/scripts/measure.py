"""Measurements for the giant-159 / kick-catch follow-up packet (pure Python + numpy; Blender runs between stages).

    python3 -I -B measure.py prefit <work_dir>   # seams, continuity fits, whole-move sweep specs
    python3 -I -B measure.py mid    <work_dir>   # read the sweeps; giant 159, KC and strike-counter picks; chain fits;
                                                 # local BVH sweep specs around every other proposal
    python3 -I -B measure.py post   <work_dir>   # giant 160 local sweep spec (depends on the chosen 159 placement)
    python3 -I -B measure.py final  <work_dir>   # read the local sweeps; final proposals, link-183 seams; measure.json

Needs scan.json (scan.py) and facts.json (facts.py) in work_dir and the Blender `sweep` outputs `<spec>_out.json`.
All placements are receiver placements relative to the actor frame (MOVE-SYSTEM §6.2). Packet §3 states the rules:

* Lock-up starts (159, 161, 162, back counters 84/85, apron 150/151): the *continuity placement* -- the receiver's
  sample 0 rigidly fitted onto the mean pose the looping lock-up leaves the receiver in (every loop sample is a
  possible start), in the anchored actor's frame. Seams are reported as mean / max over the loop samples.
* Chain starts (t9 swaps, links, counter links, hold/pin continuations): the continuity placement against the
  parent's last drawn pair, for every parent edge of every owner (scan.json `parents`), with the runtime hand-off
  (common.handoff). When the actor itself jumps more than ACTOR_JUMP_CM (its clip does not start where the runtime
  leaves it) the receiver is fitted relative to the *drawn* actor instead ("pair" mode) and the jump is reported.
* Strike counters (no fixed previous pose: the striker is anywhere in reach): an exact duplicate of an already placed
  pair, else a chain start with a small residual, else a whole-move Blender BVH contact sweep (least torso samples,
  contact at sample 0, most contact samples, then the medoid of the best region).
* Giant 159 and the five KC-D4 moves: a whole-move Blender BVH grid, fewest torso samples within a start-seam limit.
* Every other proposal gets a local BVH grid (+-5 deg, +-0.06 m); a neighbour replaces the continuity point only if it
  has fewer torso samples at a start seam no more than LOCAL_SEAM_SLACK_CM worse.
"""
from __future__ import annotations

import sys
from collections import defaultdict
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np  # noqa: E402

import common as c  # noqa: E402

FL, BL, AL, CATCH = c.FRONT_LOCKUP, c.BACK_LOCKUP, c.APRON_TO_RING_LOCKUP, c.CATCH
KC_MOVES = {"5460": ("Manhattan Drop Counter", 15422, 15423), "5470": ("Pushing Takedown Counter", 15416, 15417),
            "5560": ("Counter Stunner", 15450, 15451), "5480": ("Sidewalk Slam Counter", 15424, 15425),
            "5550": ("Capture Suplex Counter", 15436, 15437)}
LINK_RECORDS = (861, 1688, 2061, 2064, 2095)
STEP = 2                 # every sweep samples every 2nd half-frame (and the last)
ACTOR_JUMP_CM = 10.0     # above this the actor's own start jump is a runtime issue; fit the receiver to the drawn actor
LOCAL_SEAM_SLACK_CM = 2.0
SEAM_LIMITS = (3.0, 5.0, 8.0, 10.0)
CHAIN_RESIDUAL_CM = 5.0  # strike counters: a chain start this good beats the contact sweep
DUPLICATE_CM = 0.5
FAR_TZ, LOW_CONTACT = 1.70, 0.3  # strike counters: a torso-free pick this far / this little contact is rejected
SAME_TAKE_CM = 6.0
LOCAL_METHODS = ("continuity", "chain continuity", "same take", "same take (reverse)")
ADJUSTABLE = ("continuity", "chain continuity")  # a shared take is authoritative; only fits may move       # a continuation whose two start poses equal the parent's end poses unmoved shares its take


def span(a, b, step):
    n = int(round((b - a) / step))
    return [round(a + i * step, 4) for i in range(n + 1)]


GIANT_GRID = {"yaws": span(170.0, 190.0, 2.5), "txs": span(-0.09, 0.12, 0.03), "tzs": span(0.64, 1.00, 0.03)}
KC_GRID = {"yaws": span(181.0, 201.0, 5.0), "txs": span(-0.15, 0.09, 0.04), "tzs": span(0.96, 1.20, 0.04)}
SC_GRID = {"yaws": span(157.5, 202.5, 7.5), "txs": span(-0.18, 0.18, 0.06), "tzs": span(0.30, 1.80, 0.1)}
SC_FACING = {"yaws": [180.0], "txs": [0.0], "tzs": span(0.30, 1.80, 0.02)}  # the facing prior, 2 cm steps
LOCAL = {"yaws": span(-5.0, 5.0, 2.5), "txs": span(-0.06, 0.06, 0.03), "tzs": span(-0.06, 0.06, 0.03)}


def samples_of(a: int, b: int, step: int = STEP) -> list[int]:
    n = max(c.clip(a)["samples"], c.clip(b)["samples"])
    return sorted(set(range(0, n, step)) | {n - 1})


def grid(g: dict) -> list[list[float]]:
    return [[y, x, z] for y in g["yaws"] for x in g["txs"] for z in g["tzs"]]


def local_grid(t, yaw) -> list[list[float]]:
    return [[c.norm_yaw(round(yaw + y, 1)), round(t[0] + x, 3), round(t[2] + z, 3)]
            for y in LOCAL["yaws"] for x in LOCAL["txs"] for z in LOCAL["tzs"]]


def key(yaw, t) -> tuple:
    return (round(float(yaw), 3), round(float(t[0]), 4), round(float(t[2]), 4))


# ----------------------------------------------------------------------------- references and seams
# A reference is one way the runtime can start the move: the anchored actor's frame (origin, yaw) and the receiver
# poses the previous state may leave (one pose for a chain, every loop sample for a lock-up).

def lockup_ref(label: str, L: dict, anchor: str, rf: int, af: int, rebase: bool = False) -> dict:
    """anchor "actor": the lock-up actor stays (origin frame); "receiver": the lock-up defender becomes the actor
    (back counters 84/85 and 162) and the old lock-up actor is the new receiver. rebase: PK-D5's rebaseActorRoot
    moves the new actor so its first pelvis lands on the drawn pelvis of the current loop sample (one frame each)."""
    n = c.clip(L["actor"])["samples"]
    acts = [c.P(L["actor"], s) for s in range(n)]
    recs = [c.place(c.P(L["receiver"], s), L["t"], L["yaw"]) for s in range(n)]
    if anchor == "actor":
        origin, yaw, targets, actor_prev = [0.0, 0.0, 0.0], 0.0, recs, acts
    else:
        origin, yaw, targets, actor_prev = list(L["t"]), L["yaw"], acts, recs
    origins = [list(origin)] * n
    if rebase:
        first = c.rot_y(c.P(af, 0)[0], yaw)
        origins = [[float(p[0][0] - first[0]), float(origin[1]), float(p[0][2] - first[2])] for p in actor_prev]
    seams = [c.world_dist(c.place(c.P(af, 0), o, yaw), p) for o, p in zip(origins, actor_prev)]
    return {"from": label, "kind": "lockup", "mode": "rebase" if rebase else "runtime", "origin": origin, "yaw": yaw,
            "origins": origins, "targets": targets,
            "actor_seam_cm": {"mean": float(np.mean(seams)), "min": min(seams), "max": max(seams)}}


def chain_ref(label: str, kind: str, pa: int, pr: int, pt, py, af: int, rf: int) -> dict:
    """Parent pair (pa, pr) placed at (pt, py) hands off at its last frame to (af, rf): the actor keeps its body
    (root travel, endTurn of the finished move), the receiver is re-placed."""
    fa, fr = c.last_frame(pa), c.last_frame(pr)
    pos, yw = c.handoff(pa, fa, [0, 0, 0], 0.0, c.timing(pa)["endTurn"])
    old_a, old_r = c.P(pa, fa), c.place(c.P(pr, fr), pt, py)
    actor_seam = c.world_dist(c.place(c.P(af, 0), pos, yw), old_a)
    st = {"actor_cm": c.world_dist(c.P(af, 0), old_a), "receiver_cm": c.world_dist(c.P(rf, 0), c.P(pr, fr))}
    st["is"] = st["actor_cm"] <= SAME_TAKE_CM and st["receiver_cm"] <= SAME_TAKE_CM
    ref = {"from": label, "kind": kind, "parent_files": [pa, pr], "parent_placement": {"t": list(pt), "yaw": py},
           "frames": [fa, fr], "runtime_origin": pos.tolist(), "runtime_yaw": yw, "actor_seam_cm": actor_seam,
           "same_take": st, "targets": [old_r]}
    if actor_seam <= ACTOR_JUMP_CM:
        ref.update(mode="runtime", origin=pos.tolist(), yaw=yw)
    else:
        yT, tT, resA = c.rigid_fit(c.P(af, 0), old_a)
        ref.update(mode="pair", origin=tT, yaw=yT, pair_actor_fit_cm=resA)
    return ref


def swap_ref(label: str, base_a: int, base_r: int, bt, by, af: int, rf: int, f: int, rebase: bool) -> dict:
    """t9 swap: the base receiver becomes the anchored actor of the variant (no endTurn), the base actor is
    re-placed. Without PK-D5's rebaseActorRoot the new actor keeps the base receiver's root travel."""
    pos, yw = c.handoff(base_r, f, bt, by, 0.0)
    old_recv = c.place(c.P(base_r, f), bt, by)
    if rebase:
        first = c.rot_y(c.P(af, 0)[0], yw)
        pos = np.array([old_recv[0][0] - first[0], pos[1], old_recv[0][2] - first[2]])
    return {"from": label, "kind": "swap", "mode": "rebase" if rebase else "runtime", "frame": f,
            "base_files": [base_a, base_r], "base_placement": {"t": list(bt), "yaw": by},
            "origin": pos.tolist(), "yaw": yw, "targets": [c.P(base_a, f)],
            "actor_seam_cm": c.world_dist(c.place(c.P(af, 0), pos, yw), old_recv),
            "same_take_cm": {"actor": c.world_dist(c.P(af, 0), c.P(base_r, f)),
                             "receiver": c.world_dist(c.P(rf, 0), c.P(base_a, f))},
            "base_receiver_root_travel_cm": ((c.P(base_r, f)[0] - c.P(base_r, 0)[0])[[0, 2]] * 100).tolist()}


def origins(ref: dict) -> list:
    return ref.get("origins") or [ref["origin"]] * len(ref["targets"])


def fit_ref(rf: int, ref: dict) -> tuple[list, float, float]:
    """Continuity placement against the mean target, each target taken in its own actor frame."""
    local = np.mean([c.to_frame(p, o, ref["yaw"]) for p, o in zip(ref["targets"], origins(ref))], axis=0)
    yaw, t, res = c.rigid_fit(c.P(rf, 0), local)
    return t, c.wrap(yaw), res


def seam(rf: int, t, yaw, ref: dict) -> dict:
    placed = c.place(c.P(rf, 0), t, yaw)
    s = [c.world_dist(c.place(placed, o, ref["yaw"]), p) for p, o in zip(ref["targets"], origins(ref))]
    return {"mean": float(np.mean(s)), "max": max(s)}


def worst_seam(rf: int, t, yaw, refs: list[dict]) -> float:
    return max((seam(rf, t, yaw, ref)["mean"] for ref in refs), default=0.0)


def best_of_refs(rf: int, refs: list[dict]):
    """Rounded continuity fit of every reference; keep the one with the smallest worst (over references) mean seam."""
    best = None
    for ref in refs:
        t, yaw, res = fit_ref(rf, ref)
        ref["continuity"] = {"t": t, "yaw": yaw, "fit_residual_cm": res}
        tr, yr = c.rounded(t, yaw)
        w = worst_seam(rf, tr, yr, refs)
        if best is None or w < best["worst_seam_cm"] - 1e-9:
            best = {"t": tr, "yaw": yr, "worst_seam_cm": w, "from": ref["from"]}
    return best


def same_take_choice(rf: int, refs: list[dict]):
    """Same-take parents: the continuation keeps the parent's receiver placement exactly (catalog, non-raw first)."""
    st = [r_ for r_ in refs if r_.get("same_take", {}).get("is")]
    if not st:
        return None
    firm = [r_ for r_ in st if r_.get("parent_source", "").startswith("catalog") and "raw" not in r_["parent_source"]]
    best = None
    for r_ in firm or st:
        p = r_["parent_placement"]
        w = worst_seam(rf, p["t"], p["yaw"], refs)
        if best is None or w < best["worst_seam_cm"] - 1e-9:
            best = {"t": list(p["t"]), "yaw": p["yaw"], "worst_seam_cm": w, "from": r_["from"]}
    return best


def public(ref: dict) -> dict:
    return {k: v for k, v in ref.items() if k not in ("targets", "origins")}


# ----------------------------------------------------------------------------- Part A1: giant fallbacks

def giant(facts: dict, p159=None) -> dict:
    out = {}
    r159 = lockup_ref("front lock-up 11905/11906", FL, "actor", 17159, 17158)
    t, yaw, res = fit_ref(17159, r159)
    tr, yr = c.rounded(t, yaw)
    out["159"] = {"files": [17158, 17159], "timing": {"actor": c.timing(17158), "receiver": c.timing(17159)},
                  "lockup": FL, "actor_seam_cm": r159["actor_seam_cm"],
                  "actor_posture_cm": c.yaw_fit(c.P(17158, 0), c.P(FL["actor"], 0))[0],
                  "continuity": {"t": t, "yaw": yaw, "fit_residual_cm": res},
                  "continuity_rounded": {"t": tr, "yaw": yr},
                  "receiver_seam_cm": {"continuity_rounded": seam(17159, tr, yr, r159),
                                       "front_lockup_placement": seam(17159, FL["t"], FL["yaw"], r159)}}
    base = p159 or {"t": tr, "yaw": yr}
    if p159:
        out["159"]["receiver_seam_cm"]["chosen"] = seam(17159, p159["t"], p159["yaw"], r159)
    f = c.timing(17158)["t9"]
    out["160"] = {"frame": f, "files": [17160, 17161], "base_placement": {"t": base["t"], "yaw": base["yaw"]},
                  "timing": {"actor": c.timing(17160), "receiver": c.timing(17161)},
                  "defender_styles_selecting_160": facts["giant_variant_styles"]}
    for rebase in (False, True):
        ref = swap_ref("159 t9 swap", 17158, 17159, base["t"], base["yaw"], 17160, 17161, f, rebase)
        t, yaw, res = fit_ref(17161, ref)
        trr, yrr = c.rounded(t, yaw)
        out["160"][ref["mode"]] = {**public(ref), "continuity": {"t": t, "yaw": yaw, "fit_residual_cm": res},
                                   "continuity_rounded": {"t": trr, "yaw": yrr},
                                   "receiver_seam_cm_rounded": seam(17161, trr, yrr, ref)}
    r161 = lockup_ref("back lock-up 11909/11910", BL, "actor", 17163, 17162)
    p = c.placement(17163)
    t, yaw, res = fit_ref(17163, r161)
    out["161"] = {"files": [17162, 17163], "timing": {"actor": c.timing(17162), "receiver": c.timing(17163)},
                  "catalog": {"t": p[0], "yaw": p[1], "status": p[2], "raw": p[3]},
                  "actor_seam_cm": r161["actor_seam_cm"], "receiver_seam_cm_catalog": seam(17163, p[0], p[1], r161),
                  "continuity": {"t": t, "yaw": yaw, "fit_residual_cm": res}}
    r162 = lockup_ref("back lock-up 11909/11910, giant defender", BL, "receiver", 17165, 17164)
    p = c.placement(17165)
    t, yaw, res = fit_ref(17165, r162)
    out["162"] = {"files": [17164, 17165], "timing": {"actor": c.timing(17164), "receiver": c.timing(17165)},
                  "catalog": {"t": p[0], "yaw": p[1], "status": p[2], "raw": p[3]},
                  "actor_seam_cm": r162["actor_seam_cm"],
                  "actor_posture_cm": c.yaw_fit(c.P(17164, 0), c.P(BL["receiver"], 0))[0],
                  "actor_root_cm": {"lockup_receiver_s0": (c.P(BL["receiver"], 0)[0] * 100).tolist(),
                                    "17164_s0": (c.P(17164, 0)[0] * 100).tolist()},
                  "receiver_seam_cm_catalog": seam(17165, p[0], p[1], r162),
                  "continuity": {"t": t, "yaw": yaw, "fit_residual_cm": res}}
    rb = lockup_ref("back lock-up, giant defender, 17164 re-based", BL, "receiver", 17165, 17164, rebase=True)
    t, yaw, res = fit_ref(17165, rb)
    trr, yrr = c.rounded(t, yaw)
    out["162"]["rebase"] = {"actor_seam_cm": rb["actor_seam_cm"], "continuity": {"t": t, "yaw": yaw, "fit_residual_cm": res},
                            "continuity_rounded": {"t": trr, "yaw": yrr},
                            "receiver_seam_cm_rounded": seam(17165, trr, yrr, rb),
                            "receiver_seam_cm_catalog_placement": seam(17165, p[0], p[1], rb)}
    return out


# ----------------------------------------------------------------------------- Part A2: other missing receivers

def classify(slots: list[int]) -> str:
    if any(5 < s <= 64 for s in slots):
        return "swap"
    if any(s in (84, 85) for s in slots):
        return "back counter"
    if any(149 <= s <= 151 for s in slots):
        return "apron"
    if any(180 <= s <= 203 for s in slots):
        return "strike counter"
    return "continuation"


def parent_placement(row: dict, proposals: dict):
    """(t, yaw, source) of a parent row's receiver placement: catalog (even raw, flagged) or this packet's own."""
    p = row["placement"]
    if p:
        return p["translation_m"], p["yaw_degrees"], "catalog raw" if p["raw"] else f"catalog {p['status']}"
    rf = row["files"][1]
    if str(rf) in proposals:
        return proposals[str(rf)]["t"], proposals[str(rf)]["yaw"], "this packet"
    return None


def references(m: dict, by: dict, proposals: dict, exclude=None) -> tuple[list[dict], list[str]]:
    rf, af, slots = m["receiver_file"], m["actor_file"], m["slots"]
    kind = classify(slots)
    refs, skipped, seen = [], [], {}
    if kind == "swap":
        for w in m["owners"]:
            for s in slots:
                base = by[w].get(((s - 1) // 5) * 5)
                if not base or not base["placement"]:
                    continue
                ba, br = base["files"]
                bt, byaw = base["placement"]["translation_m"], base["placement"]["yaw_degrees"]
                k = (ba, br, tuple(bt), byaw)
                if k in seen:
                    seen[k]["owners"].append(w)
                    continue
                f = c.timing(ba)["t9"]
                ref = swap_ref(f"slot {base['slot']} {base['name']} t9 {f}", ba, br, bt, byaw, af, rf, f, False)
                ref["owners"] = [w]
                rb = swap_ref("rebase", ba, br, bt, byaw, af, rf, f, True)
                t, yaw, res = fit_ref(rf, rb)
                ref["rebase_alternative"] = public(rb) | {"continuity": {"t": t, "yaw": yaw, "fit_residual_cm": res},
                                                          "continuity_rounded": dict(zip(("t", "yaw"), c.rounded(t, yaw)))}
                seen[k] = ref
                refs.append(ref)
    if kind == "back counter":
        refs.append(lockup_ref("back lock-up 11909/11910 (defender's own 84/85)", BL, "receiver", rf, af))
    if kind == "apron":
        refs.append(lockup_ref("apron-to-ring lock-up 11925/11926", AL, "actor", rf, af))
    for w, a, ekind in m["parents"]:
        row = by[w].get(a)
        if not row or row["files"][1] is None:
            continue
        pp = parent_placement(row, proposals)
        pa, pr = row["files"]
        if exclude and [pa, pr] == exclude:
            continue
        if pp is None:
            skipped.append(f"{w} slot {a} ({ekind}): parent receiver {pr} has no placement")
            continue
        k = (pa, pr, tuple(pp[0]), pp[1], ekind)
        if k in seen:
            seen[k]["owners"].append(w)
            continue
        ref = chain_ref(f"slot {a} {row['name']} [{pa}/{pr}] {ekind} ({pp[2]})", ekind, pa, pr, pp[0], pp[1], af, rf)
        ref["owners"] = [w]
        ref["parent_source"] = pp[2]
        seen[k] = ref
        refs.append(ref)
    return refs, sorted(set(skipped))


def sibling_pool(facts: dict) -> list[dict]:
    """Placed strike-counter pairs (slots 180-185 and odd 187-203 of all 64 reference wrestlers), no `raw`."""
    pool, seen = [], set()
    for rec in facts["strike_counter_records"]:
        a, r_ = rec["files"]
        if r_ in seen:
            continue
        seen.add(r_)
        try:
            p = c.placement(r_)
        except KeyError:
            continue
        if p is None or p[3]:
            continue
        pool.append({"record": rec["record"], "name": rec["name"], "files": [a, r_], "t": p[0], "yaw": p[1], "status": p[2]})
    return pool


def nearest_sibling(a: int, r_: int, pool: list[dict]) -> dict | None:
    """The placed sibling whose two start poses match best (rigid fits of both sample 0s)."""
    best = None
    for s in pool:
        if s["files"] == [a, r_]:
            continue
        ya, ta, ra = c.rigid_fit(c.P(a, 0), c.P(s["files"][0], 0))
        back = c.rot_y(c.place(c.P(s["files"][1], 0), s["t"], s["yaw"]) - np.asarray(ta), -ya)
        yr, tr, rr = c.rigid_fit(c.P(r_, 0), back)
        whole = None
        if c.clip(a)["samples"] == c.clip(s["files"][0])["samples"] and \
                c.clip(r_)["samples"] == c.clip(s["files"][1])["samples"]:
            whole = max(float(np.abs(c.P(a) - c.P(s["files"][0])).max()),
                        float(np.abs(c.P(r_) - c.P(s["files"][1])).max())) * 100
        cand = {"sibling": s, "t": tr, "yaw": c.wrap(yr), "actor_cm": ra, "receiver_cm": rr, "sum_cm": ra + rr,
                "whole_clip_max_joint_diff_cm": whole}
        if best is None or cand["sum_cm"] < best["sum_cm"]:
            best = cand
    return best


# ----------------------------------------------------------------------------- Blender sweep results

def sweep_table(w: Path, name: str) -> tuple[list[int], dict]:
    d = c.read_json(w / f"{name}_out.json")
    return d["samples"], {(yaw, tx, tz): per for yaw, tx, tz, per in d["rows"]}


def summarize(samples: list[int], per: list) -> dict:
    torso = [p[1] for p in per]
    pairs = [p[0] for p in per]
    return {"samples": len(per), "torso_samples": sum(1 for x in torso if x), "torso_pairs": int(sum(torso)),
            "torso_max": int(max(torso)), "contact_samples": sum(1 for x in pairs if x), "pairs": int(sum(pairs)),
            "contact_s0": pairs[0] > 0,
            "worst_sample": int(samples[int(np.argmax(torso))]) if max(torso) else None,
            "torso_sample_list": [s for s, x in zip(samples, torso) if x]}


def choose(table: dict, samples: list[int], seam_of, limit: float):
    ok = [(k, summarize(samples, per), seam_of(k)) for k, per in table.items()]
    ok = [x for x in ok if x[2] <= limit]
    if not ok:
        return None
    k, v, s = min(ok, key=lambda x: (x[1]["torso_samples"], x[1]["torso_pairs"], x[2]))
    return {"yaw": k[0], "t": [k[1], 0.0, k[2]], "seam_cm": s, **v}


def contact_pick(table: dict, samples: list[int]) -> dict:
    """Strike counters: least torso samples, then contact at sample 0, then the most contact samples (within one
    of the best); the medoid of that region (yaw/10 deg, t/0.1 m) so the pick sits inside it."""
    rows = [(k, summarize(samples, per)) for k, per in table.items()]
    lo = min(v["torso_samples"] for _, v in rows)
    rows = [x for x in rows if x[1]["torso_samples"] == lo]
    if any(v["contact_s0"] for _, v in rows):
        rows = [x for x in rows if x[1]["contact_s0"]]
    top = max(v["contact_samples"] for _, v in rows)
    region = [x for x in rows if x[1]["contact_samples"] >= top - 1]
    pts = np.array([[k[0] / 10, k[1] / 0.1, k[2] / 0.1] for k, _ in region])
    centre = pts.mean(0)
    i = int(np.argmin(((pts - centre) ** 2).sum(1)))
    k, v = region[i]
    return {"yaw": k[0], "t": [k[1], 0.0, k[2]], **v, "region_size": len(region), "candidates": len(table),
            "region_span": {"yaw": [float(pts[:, 0].min() * 10), float(pts[:, 0].max() * 10)],
                            "tx": [float(pts[:, 1].min() / 10), float(pts[:, 1].max() / 10)],
                            "tz": [float(pts[:, 2].min() / 10), float(pts[:, 2].max() / 10)]}}


def facing_pick(table: dict, samples: list[int], grip_first: bool = False) -> dict:
    """Strike counters under the facing prior (yaw 180, tx 0: the guard answer starts with the two facing each
    other, like every placed strike counter): along the distance line, the least torso samples, contact at sample 0
    when possible, the most contact samples (within one of the best), then the middle of the longest contiguous
    qualifying run."""
    line = sorted(((k[2], summarize(samples, per)) for k, per in table.items()
                   if k[0] == 180.0 and k[1] == 0.0 and round(k[2] / 0.02, 6).is_integer()), key=lambda x: x[0])
    pool = [i for i in range(len(line)) if line[i][1]["contact_s0"]] if grip_first else list(range(len(line)))
    pool = pool or list(range(len(line)))
    lo = min(line[i][1]["torso_samples"] for i in pool)
    ok = [i in pool and line[i][1]["torso_samples"] == lo for i in range(len(line))]
    if any(ok[i] and line[i][1]["contact_s0"] for i in range(len(line))):
        ok = [ok[i] and line[i][1]["contact_s0"] for i in range(len(line))]
    top = max(line[i][1]["contact_samples"] for i in range(len(line)) if ok[i])
    ok = [ok[i] and line[i][1]["contact_samples"] >= top - 1 for i in range(len(line))]
    runs, cur = [], []
    for i, flag in enumerate(ok):
        if flag:
            cur.append(i)
        elif cur:
            runs.append(cur)
            cur = []
    if cur:
        runs.append(cur)
    run = max(runs, key=len)
    tz, v = line[run[len(run) // 2]]
    out = {"yaw": 180.0, "t": [0.0, 0.0, tz], **v, "run_tz": [line[run[0]][0], line[run[-1]][0]],
           "rule": "grip first" if grip_first else "torso first",
           "line": [[z, x["torso_samples"], x["contact_samples"], x["contact_s0"]] for z, x in line]}
    # A torso-free pick that ends up at the far end of the line or barely touching is not a counter: the move's
    # torso contact is authored (cradles, slams). Then keep the grip (contact at sample 0) and minimise torso samples.
    if not grip_first and (tz >= FAR_TZ or v["contact_samples"] < LOW_CONTACT * v["samples"]):
        alt = facing_pick(table, samples, grip_first=True)
        alt["torso_first_rejected"] = {k: out[k] for k in ("t", "torso_samples", "contact_samples", "contact_s0", "run_tz")}
        return alt
    return out


def local_choice(table: dict, samples: list[int], centre, seam_of) -> dict:
    ck = key(centre["yaw"], centre["t"])
    base = summarize(samples, table[ck])
    base_seam = seam_of(ck)
    out = {"centre": {"yaw": centre["yaw"], "t": centre["t"], "seam_cm": base_seam, **base}, "adjusted": None}
    if base["torso_samples"] == 0:
        return out
    ok = [(k, summarize(samples, per), seam_of(k)) for k, per in table.items()]
    ok = [x for x in ok if x[2] <= base_seam + LOCAL_SEAM_SLACK_CM]
    k, v, s = min(ok, key=lambda x: (x[1]["torso_samples"], x[1]["torso_pairs"], x[2]))
    if v["torso_samples"] < base["torso_samples"]:
        out["adjusted"] = {"yaw": k[0], "t": [k[1], 0.0, k[2]], "seam_cm": s, **v}
    return out


# ----------------------------------------------------------------------------- Part B / C helpers

def kc_seams(receiver: int, t, yaw) -> dict:
    """Moved (kicker receiver) world seam at catch samples 0..14 when the follow-up's receiver uses (t, yaw)."""
    out = []
    for s in range(15):
        catch_k = c.place(c.P(CATCH["receiver"], s), CATCH["t"], CATCH["yaw"])
        out.append(c.world_dist(catch_k, c.place(c.P(receiver, 0), t, yaw)))
    return {"s14": out[14], "worst": max(out), "by_sample": out}


def links(facts: dict, kc_override: dict) -> dict:
    out = {}
    for rec in LINK_RECORDS:
        info = facts["link_records"][str(rec)]
        ra, rr = info["files"]
        p = c.placement(rr)
        fa, fr = c.last_frame(ra), c.last_frame(rr)
        turn = c.timing(ra)["endTurn"]
        row = {"record": rec, "name": info["name"], "files": [ra, rr], "receiver_placement":
               None if p is None else {"t": p[0], "yaw": p[1], "status": p[2], "raw": p[3]},
               "timing": {"actor": c.timing(ra), "receiver": c.timing(rr)}, "last_frames": [fa, fr],
               "end_vs_catch_posture_cm": {"actor_vs_11888_s0": c.yaw_fit(c.P(ra, fa), c.P(CATCH["actor"], 0))[0],
                                           "receiver_vs_11889_s0": c.yaw_fit(c.P(rr, fr), c.P(CATCH["receiver"], 0))[0]},
               "owners": info["owners"], "playable_owners": info["playable_owners"], "targets": {}}
        for master, tgt in sorted(info["targets_183"].items()):
            fa183, fr183 = tgt["files"]
            variants = {"family_a": {"t": c.FAMILY_A[0], "yaw": c.FAMILY_A[1]}}
            if master in kc_override:
                variants["part_b_override"] = kc_override[master]
            res = {"name": tgt["name"], "record": tgt["record"], "files": [fa183, fr183], "owners": tgt["owners"],
                   "seams": {}}
            for turn_mode in ("runtime_end_turn", "no_end_turn"):
                pos, yw = c.handoff(ra, fa, [0, 0, 0], 0.0, turn if turn_mode == "runtime_end_turn" else 0.0)
                actor_seam = c.world_dist(c.place(c.P(fa183, 0), pos, yw), c.P(ra, fa))
                for label, v in variants.items():
                    if p is None:
                        res["seams"][f"{turn_mode}/{label}"] = {"actor_cm": actor_seam, "receiver_cm": None}
                        continue
                    old_r = c.place(c.P(rr, fr), p[0], p[1])
                    new_r = c.place(c.place(c.P(fr183, 0), v["t"], v["yaw"]), pos, yw)
                    res["seams"][f"{turn_mode}/{label}"] = {
                        "actor_cm": actor_seam, "receiver_cm": c.world_dist(new_r, old_r),
                        "receiver_root_jump_cm": float(np.linalg.norm((new_r[0] - old_r[0])[[0, 2]]) * 100)}
                if p is not None:
                    t, y, resid = c.continuity_placement(fr183, c.place(c.P(rr, fr), p[0], p[1]), pos, yw)
                    res[f"continuity_183_placement/{turn_mode}"] = {"t": t, "yaw": y, "fit_residual_cm": resid}
            row["targets"][master] = res
        link_override(row, ra, rr, p, fa, fr, turn)
        row["start_evidence"] = record_start_evidence(info, ra, rr, p)
        out[str(rec)] = row
    return out


def link_override(row: dict, ra: int, rr: int, p, fa: int, fr: int, turn: float) -> None:
    """One receiver placement per source record for its link into slot 183 (every target's receiver starts from the
    same caught pose): the rounded per-target continuity fit (runtime endTurn) with the smallest worst seam."""
    if p is None or not row["targets"]:
        row["link_placement"] = None
        return
    pos, yw = c.handoff(ra, fa, [0, 0, 0], 0.0, turn)
    old_r = c.place(c.P(rr, fr), p[0], p[1])
    refs = {m: {"from": m, "origin": pos.tolist(), "yaw": yw, "targets": [old_r]} for m in row["targets"]}
    best = None
    for m, tgt in row["targets"].items():
        cont = tgt["continuity_183_placement/runtime_end_turn"]
        tr, yr = c.rounded(cont["t"], cont["yaw"])
        seams = {k: seam(row["targets"][k]["files"][1], tr, yr, ref)["mean"] for k, ref in refs.items()}
        if best is None or max(seams.values()) < max(best["seams_cm"].values()) - 1e-9:
            best = {"t": tr, "yaw": yr, "fitted_on": m, "seams_cm": seams}
    row["link_placement"] = best


def record_start_evidence(info: dict, ra: int, rr: int, p) -> list[dict]:
    """Derived front-table variants (slots 6-64 not on a multiple of 5): the record starts by a t9 swap out of the
    owner's base slot; a shared take (both start poses equal the base pair at t9) pins the record's own placement."""
    out, seen = [], set()
    for o in info["owners"]:
        s = o["slot"]
        if not (5 < s <= 64) or s % 5 == 0:
            continue
        base = c.resolved_slots()[o["wrestler"]].get(((s - 1) // 5) * 5)
        if not base:
            continue
        mm = c.masters()[base[0]]
        ba, br = int(mm["attacker_anim_file"]), int(mm["receiver_anim_file"])
        if (ba, br) in seen:
            continue
        seen.add((ba, br))
        bp = c.placement(br)
        if bp is None:
            continue
        f = c.timing(ba)["t9"]
        item = {"base_slot": ((s - 1) // 5) * 5, "base_record": base[1], "base_name": c.records()[base[1]]["name"],
                "base_files": [ba, br], "base_placement": {"t": bp[0], "yaw": bp[1], "status": bp[2]}, "t9": f}
        for rebase in (False, True):
            ref = swap_ref("start", ba, br, bp[0], bp[1], ra, rr, f, rebase)
            t, yaw, res = fit_ref(rr, ref)
            item[ref["mode"]] = {"actor_seam_cm": ref["actor_seam_cm"], "same_take_cm": ref["same_take_cm"],
                                 "continuity": {"t": t, "yaw": yaw, "fit_residual_cm": res},
                                 "seam_cm_at_record_placement": None if p is None else seam(rr, p[0], p[1], ref)["mean"]}
        out.append(item)
    return out


# ----------------------------------------------------------------------------- stages

def prefit(w: Path) -> None:
    facts, scan = c.read_json(w / "facts.json"), c.read_json(w / "scan.json")
    g = giant(facts)
    c.write_sweep_spec(w, "sweep_giant159", 17158, 17159, samples_of(17158, 17159), grid(GIANT_GRID))
    for mid_, (_, a, rcv) in KC_MOVES.items():
        c.write_sweep_spec(w, f"sweep_kc{mid_}", a, rcv, samples_of(a, rcv), grid(KC_GRID))
    sc = [m for m in scan["missing"] if m["reachable"] != "no" and classify(m["slots"]) == "strike counter"]
    for m in sc:
        a, rf = m["actor_file"], m["receiver_file"]
        cand = grid(SC_FACING)
        cand += [x for x in grid(SC_GRID) if x not in cand]
        c.write_sweep_spec(w, f"sweep_sc{rf}", a, rf, samples_of(a, rf), cand)
    c.write_json(w / "prefit.json", c.r({"giant": g, "strike_counter_sweeps": [m["receiver_file"] for m in sc]}, 4))
    (w / "sweeps.txt").write_text("\n".join(["sweep_giant159"] + [f"sweep_kc{k}" for k in KC_MOVES] +
                                            [f"sweep_sc{m['receiver_file']}" for m in sc]) + "\n")
    print(f"prefit: giant 159 continuity {c.r(g['159']['continuity_rounded'])}; sweeps giant159, kc x5, "
          f"strike counters {[m['receiver_file'] for m in sc]}")


def missing_rows(w: Path, facts: dict, scan: dict, by: dict) -> dict:
    pool = sibling_pool(facts)
    proposals, missing = {}, {}
    todo = [m for m in scan["missing"] if m["reachable"] != "no" and m["receiver_file"] not in (17159, 17161)]
    order = sorted(todo, key=lambda m: (classify(m["slots"]) != "strike counter", min(m["slots"])))
    for _pass in range(2):  # continuations hanging off this packet's own proposals resolve on the second pass
        for m in order:
            rf, af = m["receiver_file"], m["actor_file"]
            kind = classify(m["slots"])
            refs, skipped = references(m, by, proposals)
            row = {"receiver_file": rf, "actor_file": af, "record": m["record"], "name": m["name"], "slots": m["slots"],
                   "owners": m["owners"], "reachable": m["reachable"], "kind": kind, "catalog_id": c.entry(rf)["id"],
                   "timing": {"actor": c.timing(af), "receiver": c.timing(rf)}, "skipped_parents": skipped}
            prop = None
            if kind == "strike counter":
                sib = nearest_sibling(af, rf, pool)
                samples, table = sweep_table(w, f"sweep_sc{rf}")
                pick = facing_pick(table, samples)
                row["sibling"] = sib
                row["sweep"] = pick
                row["unconstrained_contact_pick"] = contact_pick(table, samples)
                chain_best = best_of_refs(rf, refs) if refs else None
                rev = reverse_same_take(m, by, scan, proposals)
                row["same_take_children"] = rev
                firm_rev = [x for x in rev if x["placement"]]
                if sib and sib["sum_cm"] <= DUPLICATE_CM:
                    prop = {"t": c.rounded(sib["t"], sib["yaw"])[0], "yaw": c.rounded(sib["t"], sib["yaw"])[1],
                            "method": "exact duplicate", "from": f"{sib['sibling']['name']} {sib['sibling']['files']}"}
                elif firm_rev:
                    x = firm_rev[0]
                    prop = {"t": x["placement"]["t"], "yaw": x["placement"]["yaw"], "method": "same take (reverse)",
                            "from": f"continuation {x['files']} shares the take; its placement {x['placement']['from']}"}
                elif chain_best and all(r_["continuity"]["fit_residual_cm"] <= CHAIN_RESIDUAL_CM for r_ in refs):
                    prop = {"t": chain_best["t"], "yaw": chain_best["yaw"], "method": "chain continuity",
                            "from": chain_best["from"]}
                else:
                    prop = {"t": pick["t"], "yaw": pick["yaw"], "method": "facing contact sweep",
                            "from": "Blender BVH distance line at yaw 180, tx 0"}
            elif refs:
                b = best_of_refs(rf, refs)
                st = same_take_choice(rf, refs)
                prop = ({"t": st["t"], "yaw": st["yaw"], "method": "same take", "from": st["from"]} if st else
                        {"t": b["t"], "yaw": b["yaw"], "method": "continuity", "from": b["from"]})
            if prop:
                prop["yaw"] = c.norm_yaw(prop["yaw"])
                prop["worst_seam_cm"] = worst_seam(rf, prop["t"], prop["yaw"], refs) if refs else None
                proposals[str(rf)] = prop
            row["references"] = [public(r_) | ({"seam_cm_at_proposal": seam(rf, prop["t"], prop["yaw"], r_)}
                                               if prop else {}) for r_ in refs]
            row["proposed"] = prop
            missing[str(rf)] = row
    return missing


def reverse_same_take(m: dict, by: dict, scan: dict, proposals: dict) -> list[dict]:
    """Hold/pin continuations of this receiver's slots that share its take: their placement, fitted from their other
    parents (or their catalog entry), is this receiver's placement too."""
    out, seen = [], set()
    missing = {x["receiver_file"]: x for x in scan["missing"]}
    for w in m["owners"]:
        for s in m["slots"]:
            row = by[w].get(s)
            if not row or row["files"] != [m["actor_file"], m["receiver_file"]] or not row["ending"]:
                continue
            nxt = row["ending"]["next"]
            child = by[w].get(nxt)
            if not child or row["ending"]["kind"] not in ("hold", "pin") or child["files"][1] is None:
                continue
            ca, cr = child["files"]
            if (ca, cr) in seen:
                continue
            seen.add((ca, cr))
            ref = chain_ref("same-take test", "test", m["actor_file"], m["receiver_file"], [0, 0, 0], 0.0, ca, cr)
            if not ref["same_take"]["is"]:
                continue
            item = {"files": [ca, cr], "same_take": ref["same_take"], "placement": None}
            if child["placement"] and not child["placement"]["raw"]:
                item["placement"] = {"t": child["placement"]["translation_m"], "yaw": child["placement"]["yaw_degrees"],
                                     "from": f"catalog {child['placement']['status']}"}
            elif cr in missing:
                refs, _ = references(missing[cr], by, proposals, exclude=[m["actor_file"], m["receiver_file"]])
                if refs:
                    b = same_take_choice(cr, refs) or best_of_refs(cr, refs)
                    item["placement"] = {"t": b["t"], "yaw": b["yaw"], "from": f"fitted from {b['from']}"}
            out.append(item)
    return out


def effective_placement(fid: int, missing: dict):
    """The receiver placement the runtime reads once this packet's GP-D5 proposals are in: the proposal, else the
    catalog value (with its status and whether it is a `raw` category value)."""
    row = missing.get(str(fid))
    if row and row.get("final"):
        return {"t": list(row["final"]["t"]), "yaw": row["final"]["yaw"], "status": None, "raw": False,
                "source": "this packet (GP-D5)"}
    p = c.placement(fid)
    return None if p is None else {"t": p[0], "yaw": p[1], "status": p[2], "raw": p[3], "source": "catalog"}


def placement_differs(a: dict, b: dict) -> bool:
    return (float(np.linalg.norm(np.subtract(a["t"], b["t"]))) > 0.005
            or abs(c.wrap(a["yaw"] - b["yaw"])) > 0.25)


def rebased_handoff(pa: int, pr: int, pp: dict, af: int, rf: int, t=None, yaw=None):
    """GP-D6: the continuation actor's first pelvis on the parent's last drawn pelvis (x/z; the parent's endTurn kept,
    as applyEnding leaves it), receiver re-placed at (t, yaw). Returns (actor cm, receiver cm or None)."""
    fa, fr = c.last_frame(pa), c.last_frame(pr)
    pos, yw = c.handoff(pa, fa, [0, 0, 0], 0.0, c.timing(pa)["endTurn"])
    old_a, old_r = c.P(pa, fa), c.place(c.P(pr, fr), pp["t"], pp["yaw"])
    first = c.rot_y(c.P(af, 0)[0], yw)
    pos = np.array([old_a[0][0] - first[0], pos[1], old_a[0][2] - first[2]])
    actor = c.world_dist(c.place(c.P(af, 0), pos, yw), old_a)
    recv = None if t is None else c.world_dist(c.place(c.place(c.P(rf, 0), t, yaw), pos, yw), old_r)
    return actor, recv


def continuation_audit(scan: dict, by: dict, missing: dict) -> tuple[list[dict], list[dict]]:
    """Every reachable hold/pin continuation edge of the 23 playable wrestlers (placed or not): the actor's start jump
    under the runtime hand-off (PairedMoves accumulates root travel; mat.ts plays the continuation with rootMotion
    false and no pelvis rebase), whether the continuation shares the parent's take, and the receiver seam with the
    placements the runtime reads. Same-take edges also get the GP-D6 result (actor pelvis re-based at entry). A
    same-take continuation whose catalog placement differs from its parent's is a GP-D6 receiver correction: in one
    take the receiver keeps the parent's placement exactly. Returns (edges, corrections)."""
    edges = {}
    for row in scan["rows"]:
        if row["via"] not in ("hold", "pin") or row["reachable"] not in ("yes", "edge") or row["files"][1] is None:
            continue
        for a, kind in row["parents"]:
            parent = by[row["wrestler"]].get(a)
            if not parent or parent["files"][1] is None or parent["reachable"] not in ("yes", "edge"):
                continue
            k = (tuple(parent["files"]), tuple(row["files"]))
            if k not in edges:
                pa, pr = parent["files"]
                af, rf = row["files"]
                ref = chain_ref("audit", kind, pa, pr, [0, 0, 0], 0.0, af, rf)
                edges[k] = {"parent_files": [pa, pr], "files": [af, rf], "kind": kind, "parent_name": parent["name"],
                            "actor_jump_cm": ref["actor_seam_cm"], "same_take": ref["same_take"],
                            "parent_root_travel_cm": float(np.linalg.norm(
                                (c.P(pa, c.last_frame(pa))[0] - c.P(pa, 0)[0])[[0, 2]]) * 100),
                            "receiver_placed": row["placement"] is not None,
                            "receiver_raw": bool(row["placement"] and row["placement"]["raw"]), "owners": set(),
                            "slots": set()}
            edges[k]["owners"].add(row["wrestler"])
            edges[k]["slots"].add((a, row["slot"]))
    out = [{**v, "owners": sorted(v["owners"]), "slots": sorted(v["slots"])} for v in edges.values()]
    corrections = {}
    for e in out:
        (pa, pr), (af, rf) = e["parent_files"], e["files"]
        pp, cp = effective_placement(pr, missing), effective_placement(rf, missing)
        e["parent_end_turn_deg"] = c.timing(pa)["endTurn"]
        e["parent_receiver_placement"], e["receiver_placement"] = pp, cp
        if e["same_take"]["is"]:
            e["gp_d6_rebased_actor_cm"] = rebased_handoff(pa, pr, pp or {"t": [0, 0, 0], "yaw": 0.0}, af, rf)[0]
            if pp and cp and cp["source"] == "catalog" and placement_differs(cp, pp):
                corrections.setdefault(rf, {"receiver_file": rf, "same_take_parent_files": [pa, pr],
                                            "parent_name": e["parent_name"], "current": cp, "placement": pp})
    for e in out:
        (pa, pr), (af, rf) = e["parent_files"], e["files"]
        pp, cp = e["parent_receiver_placement"], e["receiver_placement"]
        if not (pp and cp):
            continue
        ref = chain_ref("audit", e["kind"], pa, pr, pp["t"], pp["yaw"], af, rf)
        rs = {"runtime": seam(rf, cp["t"], cp["yaw"], ref)["mean"]}
        if e["same_take"]["is"]:
            rs["gp_d6"] = rebased_handoff(pa, pr, pp, af, rf, cp["t"], cp["yaw"])[1]
        fix = corrections.get(rf)
        if fix:
            ft, fy = fix["placement"]["t"], fix["placement"]["yaw"]
            rs["runtime_corrected"] = seam(rf, ft, fy, ref)["mean"]
            if e["same_take"]["is"]:
                rs["gp_d6_corrected"] = rebased_handoff(pa, pr, pp, af, rf, ft, fy)[1]
        e["receiver_seam_cm"] = rs
    fixes = []
    for rf, fix in sorted(corrections.items()):
        into = [e for e in out if e["files"][1] == rf]
        fix["edges"] = [{"parent_files": e["parent_files"], "same_take": e["same_take"]["is"],
                         "receiver_seam_cm": e["receiver_seam_cm"]} for e in into]
        fixes.append(fix)
    return sorted(out, key=lambda x: -x["actor_jump_cm"]), fixes


def by_wrestler(scan: dict) -> dict:
    by = defaultdict(dict)
    for row in scan["rows"]:
        by[row["wrestler"]][row["slot"]] = row
    return by


def mid(w: Path) -> None:
    facts, scan = c.read_json(w / "facts.json"), c.read_json(w / "scan.json")
    by = by_wrestler(scan)
    # Giant 159: whole-move grid, start seam = mean receiver seam over the lock-up loop.
    r159 = lockup_ref("front lock-up 11905/11906", FL, "actor", 17159, 17158)
    samples, table = sweep_table(w, "sweep_giant159")
    seam159 = lambda k: seam(17159, [k[1], 0, k[2]], k[0], r159)["mean"]  # noqa: E731
    cont = giant(facts)["159"]["continuity_rounded"]
    ck = min(table, key=lambda k: abs(c.wrap(k[0] - cont["yaw"])) + abs(k[1] - cont["t"][0]) + abs(k[2] - cont["t"][2]))
    fl_k = key(FL["yaw"], FL["t"])
    giant159 = {"grid": GIANT_GRID, "candidates": len(table), "samples": samples,
                "continuity_grid_point": {"yaw": ck[0], "t": [ck[1], 0, ck[2]], "seam_cm": seam159(ck),
                                          **summarize(samples, table[ck])},
                "front_lockup_point": {"yaw": fl_k[0], "t": [fl_k[1], 0, fl_k[2]], "seam_cm": seam159(fl_k),
                                       **summarize(samples, table[fl_k])} if fl_k in table else None,
                "by_seam_limit": {str(lim): choose(table, samples, seam159, lim) for lim in SEAM_LIMITS},
                "pareto": []}
    best_torso = None
    for k in sorted(table, key=lambda k: (seam159(k), k)):
        v = summarize(samples, table[k])
        if best_torso is None or v["torso_samples"] < best_torso:
            best_torso = v["torso_samples"]
            giant159["pareto"].append({"yaw": k[0], "t": [k[1], 0, k[2]], "seam_cm": seam159(k), **v})
    # Part B: KC five moves.
    kc, overrides = {}, {}
    for mid_, (name, a, rcv) in KC_MOVES.items():
        samples, table = sweep_table(w, f"sweep_kc{mid_}")
        seam_kc = lambda k, rcv=rcv: kc_seams(rcv, [k[1], 0, k[2]], k[0])["s14"]  # noqa: E731
        fam = key(CATCH["yaw"], CATCH["t"])
        entry = {"name": name, "files": [a, rcv], "samples": samples, "candidates": len(table),
                 "family": {"seams": kc_seams(rcv, CATCH["t"], CATCH["yaw"]), **summarize(samples, table[fam])},
                 "by_seam_limit": {str(lim): choose(table, samples, seam_kc, lim) for lim in SEAM_LIMITS},
                 "torso_free_min_seam": None}
        free = [(seam_kc(k), k) for k, per in table.items() if summarize(samples, per)["torso_samples"] == 0]
        if free:
            s, k = min(free)
            entry["torso_free_min_seam"] = {"yaw": k[0], "t": [k[1], 0.0, k[2]], "seam_cm": s,
                                            "worst_cm": kc_seams(rcv, [k[1], 0, k[2]], k[0])["worst"]}
        b5, fm = entry["by_seam_limit"]["5.0"], entry["family"]
        # GP rule: override only when the <=5 cm candidate removes the torso samples or halves the torso pairs
        # while cutting the torso samples by at least a quarter (packet §3.4).
        if b5 and key(b5["yaw"], b5["t"]) != fam and (
                (b5["torso_samples"] == 0 < fm["torso_samples"]) or
                (b5["torso_pairs"] <= fm["torso_pairs"] / 2 and b5["torso_samples"] <= fm["torso_samples"] * 0.75)):
            overrides[mid_] = {"t": b5["t"], "yaw": b5["yaw"]}
            entry["override_seams"] = kc_seams(rcv, b5["t"], b5["yaw"])
        kc[mid_] = entry
    missing = missing_rows(w, facts, scan, by)
    local = []
    for rf, row in missing.items():
        if row["proposed"] and row["proposed"]["method"] in LOCAL_METHODS:
            p = row["proposed"]
            c.write_sweep_spec(w, f"local_m{rf}", row["actor_file"], int(rf), samples_of(row["actor_file"], int(rf)),
                               local_grid(p["t"], p["yaw"]))
            local.append(f"local_m{rf}")
    g = giant(facts)
    for gk, (a, rcv) in {"161": (17162, 17163), "162": (17164, 17165)}.items():
        p = c.placement(rcv)
        cand = local_grid(p[0], p[1])
        if gk == "162":
            cr = g["162"]["rebase"]["continuity_rounded"]
            cand += [x for x in local_grid(cr["t"], cr["yaw"]) if x not in cand]
        c.write_sweep_spec(w, f"local_g{gk}", a, rcv, samples_of(a, rcv), cand)
        local.append(f"local_g{gk}")
    c.write_sweep_spec(w, "local_g159", 17158, 17159, samples_of(17158, 17159), local_grid(cont["t"], cont["yaw"]))
    local.append("local_g159")
    c.write_json(w / "mid.json", c.r({"giant159": giant159, "kc": kc, "kc_overrides_at_5cm": overrides,
                                      "missing": missing}, 4))
    (w / "sweeps.txt").write_text("\n".join(local) + "\n")
    print(f"mid: giant 159 pareto {len(giant159['pareto'])} points; KC overrides at <=5 cm {sorted(overrides)}; "
          f"{len(missing)} other missing receivers, {sum(1 for r_ in missing.values() if r_['proposed'])} proposed")


def post(w: Path) -> None:
    """Between the local sweeps and final. GP-D1 rule for 159: the rounded continuity placement, moved inside its
    local grid only for fewer torso samples at <= LOCAL_SEAM_SLACK_CM more mean seam (the same rule as every other
    proposal). 160 depends on that choice, so its local sweep spec is written here."""
    facts = c.read_json(w / "facts.json")
    g = giant(facts)
    r159 = lockup_ref("front lock-up 11905/11906", FL, "actor", 17159, 17158)
    samples, table = sweep_table(w, "local_g159")
    loc = local_choice(table, samples, g["159"]["continuity_rounded"],
                       lambda k: seam(17159, [k[1], 0, k[2]], k[0], r159)["mean"])
    pick = loc["adjusted"] or loc["centre"]
    p159 = {"t": pick["t"], "yaw": pick["yaw"], "seam_cm": pick["seam_cm"], "torso_samples": pick["torso_samples"],
            "samples": pick["samples"], "method": "continuity + BVH local grid" if loc["adjusted"] else "continuity"}
    g160 = giant(facts, p159)["160"]
    p, q = g160["runtime"]["continuity_rounded"], g160["rebase"]["continuity_rounded"]
    cand = local_grid(p["t"], p["yaw"])
    cand += [x for x in local_grid(q["t"], q["yaw"]) if x not in cand]
    c.write_sweep_spec(w, "local_g160", 17160, 17161, samples_of(17160, 17161), cand)
    c.write_json(w / "post.json", c.r({"p159": p159, "local159": loc}, 4))
    (w / "sweeps.txt").write_text("local_g160\n")
    print(f"post: 159 pick {c.r(p159)}; 160 runtime continuity {c.r(p)}")


def final(w: Path) -> None:
    facts, scan, m = c.read_json(w / "facts.json"), c.read_json(w / "scan.json"), c.read_json(w / "mid.json")
    by = by_wrestler(scan)
    pst = c.read_json(w / "post.json")
    p159 = pst["p159"]
    g = giant(facts, p159)
    g["159"]["local"] = pst["local159"]
    samples, table = sweep_table(w, "local_g160")
    for mode in ("runtime", "rebase"):
        r160 = swap_ref("159 t9 swap", 17158, 17159, p159["t"], p159["yaw"], 17160, 17161, g["160"]["frame"],
                        mode == "rebase")
        g["160"][mode]["local"] = local_choice(table, samples, g["160"][mode]["continuity_rounded"],
                                               lambda k, r160=r160: seam(17161, [k[1], 0, k[2]], k[0], r160)["mean"])
    for gk, (a, rcv), ref in (("161", (17162, 17163), lockup_ref("back", BL, "actor", 17163, 17162)),
                              ("162", (17164, 17165), lockup_ref("back giant", BL, "receiver", 17165, 17164))):
        samples, table = sweep_table(w, f"local_g{gk}")
        cat = g[gk]["catalog"]
        g[gk]["local"] = local_choice(table, samples, {"t": cat["t"], "yaw": cat["yaw"]},
                                      lambda k, rcv=rcv, ref=ref: seam(rcv, [k[1], 0, k[2]], k[0], ref)["mean"])
    rb = lockup_ref("back giant rebase", BL, "receiver", 17165, 17164, rebase=True)
    samples, table = sweep_table(w, "local_g162")
    g["162"]["rebase"]["local"] = local_choice(table, samples, g["162"]["rebase"]["continuity_rounded"],
                                               lambda k: seam(17165, [k[1], 0, k[2]], k[0], rb)["mean"])
    proposals = {k: v["proposed"] for k, v in m["missing"].items() if v["proposed"]}
    for rf, row in m["missing"].items():
        p = row["proposed"]
        if not p:
            continue
        if p["method"] in LOCAL_METHODS:
            refs, _ = references(next(x for x in scan["missing"] if x["receiver_file"] == int(rf)), by, proposals)
            samples, table = sweep_table(w, f"local_m{rf}")
            row["local"] = local_choice(table, samples, p, lambda k, rf=int(rf), refs=refs:
                                        worst_seam(rf, [k[1], 0, k[2]], k[0], refs))
            adj = row["local"]["adjusted"] if p["method"] in ADJUSTABLE else None
            row["final"] = ({"t": adj["t"], "yaw": adj["yaw"], "method": p["method"] + " + BVH local grid",
                             "worst_seam_cm": adj["seam_cm"], "torso_samples": adj["torso_samples"],
                             "samples": adj["samples"]} if adj else
                            {"t": p["t"], "yaw": p["yaw"], "method": p["method"], "worst_seam_cm": p["worst_seam_cm"],
                             "torso_samples": row["local"]["centre"]["torso_samples"],
                             "samples": row["local"]["centre"]["samples"]})
        else:
            samples, table = sweep_table(w, f"sweep_sc{rf}")
            k = key(p["yaw"], p["t"])
            v = summarize(samples, table[k]) if k in table else None
            row["final"] = {"t": p["t"], "yaw": p["yaw"], "method": p["method"], "worst_seam_cm": p["worst_seam_cm"],
                            "torso_samples": v["torso_samples"] if v else None,
                            "samples": v["samples"] if v else None, "on_grid": v}
    link = links(facts, m["kc_overrides_at_5cm"])
    audit, fixes = continuation_audit(scan, by, m["missing"])
    result = {"continuation_actor_jump_audit": audit, "same_take_receiver_corrections": fixes, "giant": g, "giant159_sweep": m["giant159"], "giant159_pick": p159, "missing": m["missing"],
              "kc": m["kc"], "kc_overrides_at_5cm": m["kc_overrides_at_5cm"], "links": link,
              "rules": {"step": STEP, "actor_jump_cm": ACTOR_JUMP_CM, "local_seam_slack_cm": LOCAL_SEAM_SLACK_CM,
                        "seam_limits": SEAM_LIMITS, "chain_residual_cm": CHAIN_RESIDUAL_CM,
                        "duplicate_cm": DUPLICATE_CM, "grids": {"giant": GIANT_GRID, "kc": KC_GRID,
                                                                "strike_counter": SC_GRID, "local": LOCAL}}}
    c.write_json(w / "measure.json", c.r(result, 3))
    print(f"final: 159 {c.r(p159)}; 160 local adjusted {bool(g['160']['runtime']['local']['adjusted'])}; "
          f"{sum(1 for r_ in m['missing'].values() if r_.get('final'))} missing receivers with a final placement; "
          f"links {len(link)}")


def main():
    stage, w = sys.argv[1], Path(sys.argv[2])
    {"prefit": prefit, "mid": mid, "post": post, "final": final}[stage](w)


if __name__ == "__main__":
    main()
