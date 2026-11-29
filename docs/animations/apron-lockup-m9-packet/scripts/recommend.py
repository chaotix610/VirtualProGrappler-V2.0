"""Explicit rules that turn the Package J Blender study into recommended (proposed) placements.

Used by `pkgj_review.py` (later jobs and the contact sheets) and by `survey.py` (handoffs, manifest), so every
number in the packet comes from the same rule. Nothing here is a recovered source value: every result is a
proposal (`likely` for the lock-ups, `hypothesis` for moves/counters) that needs user approval.

Rules
1. Apron lock-up (kind 8 with its release kind 11; kind 4 with its release kind 12): on the x = 0 / yaw 180 line of
   the BVH grid, take the smallest z from which BOTH the lock-up and its release are core-free on every sample and
   stay core-free up to the top of the sweep; add 0.01 m (the Package I margin) and round to 0.01 m.
2. Moves (145-147, 149-151): the frame-0 alignment placement to the lock-up receiver (the placement that continues
   the receiver's lock-up pose with no pop), rounded to 0.01 m / 1 degree. Packages E-I used the same pose-alignment
   rule; the BVH result at that placement is reported, never silently replaced by a core-free placement.
3. Counters (148, 152; defender plays its own slot as actor and keeps its root): the alignment of the counter's
   receiver frame 0 to the attacker's lock-up pose, rounded the same way.
"""
from __future__ import annotations

LOCKUPS = ("kind8", "kind4")


def lockup(R, name, yaw=180.0, x=0.0):
    rows = sorted([r for r in R["apron_lockups"][name]["rows"] if r["yaw"] == yaw and r["x"] == x], key=lambda r: r["z"])
    ok = [r["lockup_max_core"] == 0 and r["release_max_core"] == 0 for r in rows]
    zmin = None
    for i in range(len(rows)):
        if all(ok[i:]):
            zmin = rows[i]["z"]
            break
    if zmin is None:
        raise ValueError(f"no contiguous core-free band for {name}")
    return (0.0, round(zmin + 0.01, 2), yaw)


def _r(p):
    return (round(p[0], 2) + 0.0, round(p[1], 2) + 0.0, float(round(p[2])) + 0.0)


def choose(R):
    rec = {"rules": __doc__}
    for name in LOCKUPS:
        rec[name] = lockup(R, name)
        line = sorted([r for r in R["apron_lockups"][name]["rows"] if r["yaw"] == 180.0 and r["x"] == 0.0], key=lambda r: r["z"])
        rec[f"{name}_smallest_clean_z"] = round(rec[name][1] - 0.01, 2)
        rec[f"{name}_line"] = [[r["z"], r["lockup_max_core"], r["release_max_core"]] for r in line]
    rec["moves"] = {}
    for m in R.get("apron_moves", []):
        al = m["alignment"]
        rec["moves"][m["move"]] = _r((al["translation_m"][0], al["translation_m"][2], al["yaw_degrees"]))
    return rec
