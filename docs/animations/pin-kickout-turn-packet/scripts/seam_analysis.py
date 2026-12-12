"""BLEND-D9-D3 pin kick-out seam analysis (pure Python + numpy; never writes a GLB or a repository file except
the packet outputs named below).

    python3 -I docs/animations/pin-kickout-turn-packet/scripts/seam_analysis.py <kickout_recordings.json> <out_dir>

Input: the read-only runtime recording of `kickout_record.probe.ts` (StrikePreview + Match, 4 approaches x 4 headings,
kick-out and rope break, plus the rollover 54/55 completion as a control). For every case it takes the last committed tick in the release clip (state 68/69) and the
first committed tick after `Mat.advanceRelease` hands both wrestlers to recovery, and measures the seam each wrestler
shows: pelvis world XZ jump, every joint's world displacement, the pelvis world-rotation angle and the horizontal
pelvis->head bearing.

Counterfactuals use the recorded incoming pose itself. `Body.joints` is position + rotate(localJoints, yaw), so a
different end turn is the recorded incoming pose rotated about the body origin by (candidate - recorded turn), and the
pelvis world rotation is pre-multiplied by the matching +Y quaternion (Body.commitPose). A pelvis rebase
(`Body.rebasePelvis(outgoing pelvis)`, the pattern `Grapples.finishRelease`, `Mat.finishDrag` and `PositionPairs`
already use) is a horizontal translation of the whole incoming pose. The alternative face-up posture for the A3 actor
uses the receiver's own 12520 local joints at the same frame.

Outputs in <out_dir>: seams.json (all numbers) and render_tiles.npz/json for `blender_tool.py`.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "docs" / "animations" / "continuity-and-mat-gaps-packet" / "scripts"))
import packet_tools as pt  # noqa: E402

HEAD, NECK, PELVIS = 4, 3, 0
FEET = (7, 14)


def rot_y(v, deg):
    """rotate(v, yaw) of src/game/combat/geometry.ts (right-handed about +Y, +Z towards +X for positive yaw)."""
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def qy(deg):
    h = math.radians(deg) / 2
    return np.array([0.0, math.sin(h), 0.0, math.cos(h)])


def wrap(deg):
    return (deg + 180.0) % 360.0 - 180.0


def bearing(v):
    return math.degrees(math.atan2(v[0], v[2]))


class Pose:
    """One committed wrestler pose: world joints (cm), body origin (cm), yaw, Form L channels."""

    def __init__(self, snap):
        self.snap = snap
        self.joints = np.asarray(snap["pose"], float)
        self.origin = np.asarray(snap["position"], float)
        self.yaw = float(snap["yaw"])
        ch = snap["channels"]
        self.pq = np.asarray(ch["pelvisRotation"], float)
        self.rot = np.asarray(ch["rotations"], float)
        self.trans = np.asarray(ch["translations"], float)

    def variant(self, turn_delta=0.0, rebase_to=None, local_from=None):
        """The same body with the yaw changed by turn_delta about its origin and, optionally, the pelvis rebased
        horizontally onto rebase_to (world cm). local_from swaps in another pose's local joints/channels."""
        src = local_from or self
        local = rot_y(src.joints - src.origin, -src.yaw)
        joints = self.origin + rot_y(local, self.yaw + turn_delta)
        pq = pt.qnorm(pt.qmul(qy(self.yaw + turn_delta), pt.qmul(pt.qconj(qy(src.yaw)), src.pq)))
        origin = self.origin.copy()
        if rebase_to is not None:
            shift = np.array([rebase_to[0] - joints[PELVIS, 0], 0.0, rebase_to[2] - joints[PELVIS, 2]])
            joints = joints + shift
            origin = origin + shift
        v = Pose.__new__(Pose)
        v.snap, v.joints, v.origin, v.yaw = None, joints, origin, self.yaw + turn_delta
        v.pq, v.rot, v.trans = pq, src.rot, src.trans
        return v


def seam(out: Pose, inc: Pose):
    d = np.linalg.norm(inc.joints - out.joints, axis=1)
    dxz = np.linalg.norm((inc.joints - out.joints)[:, [0, 2]], axis=1)
    ax_out = out.joints[HEAD] - out.joints[PELVIS]
    ax_in = inc.joints[HEAD] - inc.joints[PELVIS]
    return {
        "pelvis_xz_cm": round(float(dxz[PELVIS]), 2),
        "head_cm": round(float(d[HEAD]), 2),
        "feet_cm": round(float(max(d[FEET[0]], d[FEET[1]])), 2),
        "max_joint_cm": round(float(d.max()), 2),
        "mean_joint_cm": round(float(d.mean()), 2),
        "pelvis_rotation_deg": round(float(pt.qangle(out.pq, inc.pq)), 2),
        "body_axis_deg": round(abs(wrap(bearing(ax_in) - bearing(ax_out))), 2),
    }


def best_turn(out: Pose, inc: Pose, metric, rebase, local_from=None):
    """Least-residual absolute end turn (recorded turn + delta) by a 0.01-degree scan, refined around the best."""
    def cost(delta):
        v = inc.variant(delta, out.joints[PELVIS] if rebase else None, local_from)
        return metric(out, v)
    grid = np.arange(-180.0, 180.0, 0.5)
    costs = [cost(x) for x in grid]
    x0 = grid[int(np.argmin(costs))]
    fine = np.arange(x0 - 0.5, x0 + 0.5, 0.01)
    costs = [cost(x) for x in fine]
    return float(fine[int(np.argmin(costs))]), float(min(costs))


def mean_joint(out, v):
    return float(np.linalg.norm(v.joints - out.joints, axis=1).mean())


def pelvis_rot(out, v):
    return float(pt.qangle(out.pq, v.pq))


def analyse(rec):
    timing = rec["timing"]
    rows, tiles = [], []
    for c in rec["cases"]:
        T = c["handoffTick"]
        by_tick = {t["actor"]["tick"]: t for t in c["ticks"]}
        t0, t1 = by_tick[T - 1], by_tick[T]
        row = {"reason": c["reason"], "approach": c["approach"], "heading": c["heading"], "release": c["release"],
               "release_tick": c["releaseTick"], "handoff_tick": T, "members": {}}
        for role in ("actor", "receiver"):
            out, inc = Pose(t0[role]), Pose(t1[role])
            applied = wrap(inc.yaw - out.yaw)
            m = {
                "out": {"state": t0[role]["state"], "file": t0[role]["file"], "frame": t0[role]["frame"]},
                "in": {"state": t1[role]["state"], "file": t1[role]["file"], "frame": t1[role]["frame"],
                       "lastEndCode": t1[role]["lastEndCode"], "faceDown": t1[role]["faceDown"]},
                "data_end_turn_deg": round(timing[str(t0[role]["file"])]["endTurn"], 5),
                "applied_turn_deg": round(applied, 5),
                "pelvis_offset_from_origin_cm": {
                    "out": round(float(np.linalg.norm((out.joints[PELVIS] - out.origin)[[0, 2]])), 2),
                    "in": round(float(np.linalg.norm((inc.joints[PELVIS] - inc.origin)[[0, 2]])), 2)},
                "shipped": seam(out, inc),
            }
            cand = {"turn_0": -applied, "opposite_sign": -2 * applied}
            m["no_rebase"] = {k: dict(seam(out, inc.variant(dv)), turn_deg=round(applied + dv, 3))
                              for k, dv in cand.items() if role == "actor" and c["reason"] == "kickOut"}
            m["rebase"] = {
                "shipped_turn": dict(seam(out, inc.variant(0.0, out.joints[PELVIS])), turn_deg=round(applied, 3)),
                "turn_0": dict(seam(out, inc.variant(-applied, out.joints[PELVIS])), turn_deg=0.0),
            }
            dv, _ = best_turn(out, inc, mean_joint, True)
            m["rebase"]["best_joint_fit"] = dict(seam(out, inc.variant(dv, out.joints[PELVIS])),
                                                  turn_deg=round(wrap(applied + dv), 2))
            dv, _ = best_turn(out, inc, pelvis_rot, True)
            m["rebase"]["best_pelvis_fit"] = dict(seam(out, inc.variant(dv, out.joints[PELVIS])),
                                                   turn_deg=round(wrap(applied + dv), 2))
            if role == "actor" and c["reason"] == "kickOut" and t1[role]["file"] == 12521:
                # Posture identity check: the face-up 12520 instead of the face-down 12521 recovery pose.
                alt = Pose(t1["receiver"])
                assert t1["receiver"]["file"] == 12520 and t1["receiver"]["frame"] == t1[role]["frame"]
                dv, _ = best_turn(out, inc, mean_joint, True, alt)
                m["alt_posture_12520"] = dict(seam(out, inc.variant(dv, out.joints[PELVIS], alt)),
                                              turn_deg=round(wrap(applied + dv), 2))
            row["members"][role] = m
        rows.append(row)
        if c["heading"] == 0 and c["reason"] in ("kickOut", "ropeBreak"):
            tiles.append(tile_bodies(c, t0, t1, row))
    return rows, tiles


def tile_bodies(c, t0, t1, row):
    """Channels for the contact sheet: outgoing pair, the shipped incoming pair, and the rebased incoming actor."""
    out_a, inc_a, out_r, inc_r = Pose(t0["actor"]), Pose(t1["actor"]), Pose(t0["receiver"]), Pose(t1["receiver"])
    a = row["members"]["actor"]
    best = a["rebase"]["best_joint_fit"]["turn_deg"]
    shipped = a["applied_turn_deg"]
    rebased = inc_a.variant(0.0, out_a.joints[PELVIS])
    rebased_best = inc_a.variant(wrap(best - shipped), out_a.joints[PELVIS])
    return {"reason": c["reason"], "approach": c["approach"], "release": c["release"], "shipped_turn": shipped,
            "best_turn": best, "out": (out_a, out_r), "shipped": (inc_a, inc_r), "rebased": (rebased, inc_r),
            "rebased_best": (rebased_best, inc_r)}


def summary(rows):
    out = {}
    for reason in dict.fromkeys(r["reason"] for r in rows):
        for role in ("actor", "receiver"):
            for ap in (1, 2, 3, 4):
                sel = [r["members"][role] for r in rows if r["reason"] == reason and r["approach"] == ap]
                key = f"{reason}_A{ap}_{role}"
                s = {k: max(m["shipped"][k] for m in sel) for k in sel[0]["shipped"]}
                rb = {k: max(m["rebase"]["shipped_turn"][k] for m in sel) for k in sel[0]["shipped"]}
                bj = {k: max(m["rebase"]["best_joint_fit"][k] for m in sel) for k in sel[0]["shipped"]}
                turns = sorted({m["rebase"]["best_joint_fit"]["turn_deg"] for m in sel})
                out[key] = {"files": [sel[0]["out"]["file"], sel[0]["in"]["file"]],
                            "data_end_turn_deg": sel[0]["data_end_turn_deg"],
                            "shipped_max": s, "rebase_shipped_turn_max": rb, "rebase_best_joint_fit_max": bj,
                            "best_joint_fit_turns_deg": turns}
    return out


def render_spec(tiles, out_dir):
    """Workbench tiles: per row (reason x approach at heading 0) outgoing / shipped / rebased with turn."""
    BLUE, RED, GHOST = (0.25, 0.45, 1.0, 1.0), (1.0, 0.45, 0.3, 1.0), (0.35, 0.36, 0.4, 1.0)
    arrays, spec_tiles = {}, []
    tris_key = "tris"
    for row in tiles:
        g = f"{row['reason']}_A{row['approach']}"
        out_a = row["out"][0]
        shots = [("out", "outgoing (last release frame)", row["out"], False),
                 ("shipped", f"shipped: turn {row['shipped_turn']:+.2f}, no rebase", row["shipped"], True),
                 ("rebased", f"rebase + turn {row['shipped_turn']:+.2f}", row["rebased"], True),
                 ("best", f"rebase + best turn {row['best_turn']:+.2f}", row["rebased_best"], True)]
        for sid, title, (a, r), ghost in shots:
            bodies = []
            for k, (p, col) in enumerate(((a, BLUE), (r, RED))):
                verts, _ = pt.retarget("steve_austin", p.joints[PELVIS] / 100.0, p.pq, p.rot, p.trans)
                key = f"{g}_{sid}_{k}"
                arrays[key] = verts.astype(np.float32)
                bodies.append({"key": key, "color": list(col), "tris": tris_key, "role": ["actor", "receiver"][k]})
            if ghost:
                verts, _ = pt.retarget("steve_austin", out_a.joints[PELVIS] / 100.0, out_a.pq, out_a.rot, out_a.trans)
                key = f"{g}_{sid}_ghost"
                arrays[key] = verts.astype(np.float32)
                bodies.append({"key": key, "color": list(GHOST), "tris": tris_key, "wire": True, "role": "ghost"})
            spec_tiles.append({"id": f"{g}_{sid}", "group": g, "view": "custom", "view_dir": [0.55, 0.95, 0.75],
                               "bodies": bodies, "floor": 0.90, "title": title})
    m = pt.model("steve_austin")[0]
    arrays[tris_key] = m.tris.astype(np.int32)
    np.savez_compressed(out_dir / "render_tiles.npz", **arrays)
    (out_dir / "render_tiles.json").write_text(json.dumps(
        {"sheet": "pin_release_seams", "width": 320, "height": 260, "pad": 0.2, "mat_margin": 0.3,
         "tiles": spec_tiles}, indent=1))


def main():
    rec = json.loads(Path(sys.argv[1]).read_text())
    out_dir = Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    rows, tiles = analyse(rec)
    result = {"actor_profile": rec["actor"], "receiver_profile": rec["receiver"], "timing": rec["timing"],
              "summary": summary(rows), "cases": rows}
    (out_dir / "seams.json").write_text(json.dumps(result, indent=1))
    render_spec(tiles, out_dir)
    print(f"{len(rows)} cases; wrote {out_dir / 'seams.json'} and render_tiles.*")


if __name__ == "__main__":
    main()
