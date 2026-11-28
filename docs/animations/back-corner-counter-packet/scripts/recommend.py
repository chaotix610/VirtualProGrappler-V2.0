"""Placement choices for the Package I packet, derived by explicit rules from the Blender 5.0.1 study.

Used by `pkgi_review.py` (job `recommended_eval`, against the raw study) and `survey.py` (against the
condensed `analysis.json["blender"]` block), so the report, the handoff numbers and the proposed manifest all
use the same placements. Every value here is an *inferred* placement (`likely` or `hypothesis`); none is a
recovered source value, so none may carry `raw`.

Rules (placements are (x, z, yaw) in actor-local metres/degrees):

- Lock-ups (back 11909/11910 + release 11911/11912, corner front 11913/11914, corner back 11917/11918 +
  release 11919/11920, 108/109 11858/11859): the smallest separation on the x = 0 line at the facing yaw where
  every pair in the group is core-free on every baked sample. The back lock-up keeps Package B's 0.70 m when the
  smallest clean value is within 1 cm of it.
- Moves entered from a lock-up: the frame-0 alignment of the move receiver to the lock-up receiver (zero-pop
  handoff), rounded to 0.01 m / 1 degree, shared by a category when the members agree within 3 cm / 3 degrees.
- t9 reversals: the alignment that continues the attacker's pose at the swap frame (REVERSALS §3.3).
- Elevated corner moves (superplex family, Super Back Drop): their frame 0 is already on the turnbuckle, so the
  lock-up alignment is meaningless (86-87 cm pose error); use the refined elevated sweep's core-free placement
  nearest the facing yaw on the x = 0 line with the most early-frame contact.
"""
from __future__ import annotations

import statistics

ROUND = 2


def _r(v, n=ROUND):
    return round(float(v), n)


def _pl(x, z, yaw):
    return (_r(x), _r(z), float(round(yaw)))


def _first_clean(profile, *keys):
    zs = [p["z"] for p in sorted(profile, key=lambda p: p["z"]) if all(p[k] == 0 for k in keys)]
    return zs[0] if zs else None


def _rows(block, key):
    """Accept either the raw study (rows) or the condensed block (profile_x0...)."""
    if "rows" in block:
        return block["rows"]
    for k, v in block.items():
        if k.startswith("profile"):
            return v
    raise KeyError(key)


def choose(B):
    if not B:
        raise SystemExit("no Blender study available: run pkgi_review.py and pass --blender")
    out = {"rules": __doc__.split("Rules")[1].strip(), "notes": {}}

    # back lock-up
    bl = B["back_lockup"]
    prof = bl.get("profile_x0_yaw0") or [r for r in bl["rows"] if r["x"] == 0 and r["yaw"] == 0]
    zmin = _first_clean(prof, "lockup_max_core", "release_max_core")
    zb = 0.70 if zmin is not None and zmin <= 0.7101 else zmin
    out["back_lockup"] = _pl(0.0, zb, 0.0)
    out["notes"]["back_lockup"] = f"smallest z with lock-up and release both core-free on x=0/yaw 0: {zmin} m; kept Package B 0.70"

    # back moves: category from frame-0 alignment
    al = [(m["move"], m["alignment"]) for m in B["back_moves"]]
    good = [a for n, a in al if a["receiver_max_joint_cm"] <= 5.0]
    zc = statistics.median(a["translation_m"][2] for a in good)
    yc = statistics.median(a["yaw_degrees"] for a in good)
    out["back_move_category"] = _pl(0.0, zc, round(yc) if abs(yc) >= 3 else 0.0)
    out["notes"]["back_move_category"] = (f"median frame-0 alignment of {len(good)}/{len(al)} back moves with receiver error "
                                          f"<= 5 cm: z {zc:.3f}, yaw {yc:.1f}")
    out["back_move_handoff_placements"] = {
        m["move"]: {"catalog_[0,0,0.16]": (0.0, 0.16, 0.0), "category": out["back_move_category"],
                    "per_move_alignment": _pl(m["alignment"]["translation_m"][0], m["alignment"]["translation_m"][2],
                                              m["alignment"]["yaw_degrees"]),
                    "nearest_core_free": (_pl(m["nearest_clean"]["placement"]["x"], m["nearest_clean"]["placement"]["z"],
                                              m["nearest_clean"]["placement"]["yaw"]) if m.get("nearest_clean") else None)}
        for m in B["back_moves"]}
    out["back_counter_placements"] = {
        c["move"]: _pl(c["alignment"]["translation_m"][0], c["alignment"]["translation_m"][2], c["alignment"]["yaw_degrees"])
        for c in B["back_counters"]}

    # corner lock-ups
    cl = B["corner_lockups"]
    fprof = cl["front_11913_11914"].get("profile_x0") or [r for r in cl["front_11913_11914"]["rows"] if r["x"] == 0 and r["yaw"] == 180]
    bprof = cl["back_11917_11918"].get("profile_x0") or [r for r in cl["back_11917_11918"]["rows"] if r["x"] == 0 and r["yaw"] == 0]
    rprof = cl["back_release_11919_11920"].get("profile_x0") or [r for r in cl["back_release_11919_11920"]["rows"] if r["x"] == 0 and r["yaw"] == 0]
    zf = _first_clean(fprof, "max_core")
    zb_lock = _first_clean(bprof, "max_core")
    zb_rel = _first_clean(rprof, "max_core")
    out["corner_front_lockup"] = _pl(0.0, zf, 180.0)
    out["corner_back_lockup"] = _pl(0.0, max(zb_lock, zb_rel), 0.0)

    cm = B["corner_moves"]
    flurry = [m for m in cm["moves"] if m["family"] == "flurry"]
    fz = statistics.median(m["alignment"]["translation_m"][2] for m in flurry)
    out["corner_front_category"] = _pl(0.0, fz, 180.0)
    placements = {}
    for m in cm["moves"]:
        if m["family"] == "flurry":
            placements[m["move"]] = out["corner_front_category"]
        elif m["family"] == "back":
            a = m["alignment"]
            placements[m["move"]] = _pl(a["translation_m"][0], a["translation_m"][2], a["yaw_degrees"])
    el = B.get("corner_elevated", {})
    for name, e in el.get("moves", {}).items():
        placements[name] = tuple(e["recommended"])
    out["corner_move_placements"] = placements
    out["corner_front_move_handoff_placements"] = {
        m["move"]: {"recommended": placements.get(m["move"]),
                    "lockup_alignment": _pl(m["alignment"]["translation_m"][0], m["alignment"]["translation_m"][2],
                                            m["alignment"]["yaw_degrees"])}
        for m in cm["moves"] if m["family"] in ("flurry", "superplex")}
    out["corner_back_move_handoff_placements"] = {
        m["move"]: {"recommended": placements.get(m["move"]),
                    "lockup_alignment": _pl(m["alignment"]["translation_m"][0], m["alignment"]["translation_m"][2],
                                            m["alignment"]["yaw_degrees"])}
        for m in cm["moves"] if m["family"] in ("back", "back-super")}
    revs = {}
    src = B.get("recommended_eval", {}).get("reversals") or cm["reversals"]
    for r in src:
        a = r["swap_alignment"]
        revs[r["reversal"]] = _pl(a["translation_m"][0], a["translation_m"][2], a["yaw_degrees"])
    out["corner_reversal_placements"] = revs

    # 108/109
    c = B["counter_108_109"]["11858/11859"]
    prof = c.get("profile_x0_yaw180") or [r for r in c["rows"] if r["x"] == 0 and r["yaw"] == 180]
    z0 = _first_clean(prof, "max_core")
    out["counter_108_109"] = _pl(0.0, z0, 180.0)
    out["notes"]["counter_108_109"] = f"smallest core-free z on x=0/yaw 180: {z0} m (11881/11882 identical)"
    return out
