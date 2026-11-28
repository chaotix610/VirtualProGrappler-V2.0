"""Reproducible headless survey for the Package I source packet (back and corner lock-ups, 108/109 grab counters).

Run from the repository root (about 15 s):

    python3 -I docs/animations/back-corner-counter-packet/scripts/survey.py [--blender <pkgi_review output.json>]

Writes `analysis.json` and `proposed-catalog-manifest.json` next to this folder:

- identity: `asset.extras.animation_file == animations[0].extras.file == key` for every GLB in scope, catalog
  id, file map, `identical_to`; byte-level (whole file, BIN chunk, JSON fields) and decoded-sample equality;
- timing: `nm-engine-animations.csv` / `nm-move-timing.csv` joins (missing rows reported as `UNVERIFIED`,
  never filled from samples) and the `nm-player-states.csv` / `nm-slot-map.csv` rows for 81/82/85/86/107-109;
- kinematics: root travel, loop wrap, end facing against the next-state pose with the `cc155344` engine
  end-turn convention (`endTurn = -end_turn_units * 360 / 4096`);
- pose identity: lock-up candidates against the stuck-in-corner clips and the frame 0 of every corner move;
- the Rock / Steve Austin / Undertaker / Kane back, corner, giant and reversal slots;
- handoffs at headings 0, 90, 180 and 275 (lock-up loop -> release -> 12519, lock-up -> moves/reversals,
  t9 swaps, grab attempt + 107 block -> 108/109 -> 48 / 51);
- with `--blender`, the Blender 5.0.1 BVH study from `pkgi_review.py` (condensed) under `blender`; without it the
  previous `analysis.json` block is kept.

Never modifies any GLB, catalog, CSV or source file.
"""
from __future__ import annotations

import csv
import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
import glb_tools as gt  # noqa: E402
import pkgi_common as pc  # noqa: E402

PACKET = SCRIPT_DIR.parent
OUT = PACKET / "analysis.json"
MANIFEST = PACKET / "proposed-catalog-manifest.json"
DATA = gt.REPO / "data" / "reference" / "no-mercy"
F = pc.F
H = pc.HEADINGS

WRESTLERS = {0: "The Rock", 4: "Steve Austin", 8: "Undertaker", 12: "Kane"}
SLOTS = list(range(73, 86)) + list(range(107, 140)) + [161, 162]

FAMILIES = {
    "grab attempts / stance": [11892, 11893, 11737, 12519],
    "front lock-up (Package B/D reference)": [11905, 11906],
    "back lock-up / release": [11909, 11910, 11911, 11912],
    "lock-up spins": [11929, 11930, 11933, 11934, 11937, 11938, 11939, 11940],
    "corner lock-up candidates": [11913, 11914, 11915, 11916, 11917, 11918, 11919, 11920],
    "other lock-up candidates": [11921, 11922, 11923, 11924, 11925, 11926, 11927, 11928, 12438],
    "stuck in the corner (24)": [12050, 12051, 12052, 12056, 12057, 12058, 12059, 12060],
    "leaning in the corner / on the ropes (23)": [12147, 12148, 12149, 12150],
    "grapple block (107) / grab counter (108/109)": [11877, 11878, 11879, 11880, 11858, 11859, 11881, 11882],
    "end-state references": [12562, 12563, 12556],
    "back grapple moves (73-81, 161)": [14380, 14381, 14442, 14443, 14404, 14405, 14382, 14383, 14480, 14481, 14440,
                                        14441, 14414, 14415, 14482, 14483, 14618, 14619, 14394, 14395, 14434, 14435,
                                        14384, 14385, 14432, 14433, 17162, 17163],
    "back reversals (84/85/162)": [14763, 14764, 14767, 14768, 14761, 14762, 14769, 14770, 17164, 17165],
    "turnbuckle front moves and reversals": [15572, 15573, 15562, 15563, 15510, 15511, 15520, 15521, 15558, 15559, 15532,
                                             15533, 15560, 15561, 15600, 15601, 15630, 15631, 15598, 15599, 15468,
                                             15469, 15460, 15461, 15462, 15463, 15464, 15465, 15602, 15603, 15604,
                                             15605, 15606, 15607, 13090, 13091],
    "turnbuckle back moves and reversals": [15706, 15707, 15698, 15699, 15700, 15701, 15704, 15705],
}
EQUALITY_PAIRS = [(11877, 11878), (11879, 11880), (11858, 11881), (11859, 11882), (11877, 11879), (11937, 11939),
                  (11938, 11940), (11915, 15465), (11916, 15464), (12050, 12051)]
REFS = {12519: "48 back to stance", 12562: "51 doubled over", 12056: "24 stuck, code 7 (slumped, faces the ring)",
        12057: "24 stuck, code 8 (bent over the turnbuckle, faces the corner)", 11737: "1 standing"}


def r3(v, n=3):
    return [round(float(x), n) for x in v]


def ang(a):
    return pc.ang(a)


def shape(p):
    return gt.pelvis_relative(p)


def best_yaw(pose, ref):
    a, b = shape(pose), shape(ref)
    best = (0.0, 1e9)
    for t in np.arange(-180.0, 180.0, 1.0):
        d = gt.max_joint_cm(a, gt.roty(b, t))
        if d < best[1]:
            best = (float(t), d)
    for t in np.arange(best[0] - 1.0, best[0] + 1.0, 0.1):
        d = gt.max_joint_cm(a, gt.roty(b, t))
        if d < best[1]:
            best = (float(t), d)
    return round(ang(best[0]), 1), round(best[1], 1)


def csv_row(fid):
    r = gt.engine_rows().get(fid)
    if not r:
        return None
    return {"length_updates": int(r["length_updates"]), "frames": int(r["frames"]), "end_code": int(r["end_code"]),
            "end_code_next_state": r["end_code_next_state"], "end_turn_units": int(r["end_turn_units"]),
            "end_turn_deg": float(r["end_turn_deg"]), "engine_end_turn_deg": round(-int(r["end_turn_units"]) * 360 / 4096, 2),
            "travel_units": [int(r["travel_x"]), int(r["travel_y"]), int(r["travel_z_forward"])],
            "used_by": r["used_by"], "anvil_name": r["anvil_name"]}


def timing_rows(fid):
    out = []
    for r in gt.move_timing_rows().get(fid, []):
        out.append({"record": int(r["record_index"]), "name": r["name"], "role": r["role"],
                    "length_half_frames": int(r["length_half_frames"]),
                    "end_code": int(r["end_code"]) if r["end_code"] else None,
                    "end_state": r["end_state_if_record_lets_it_pick"],
                    "end_angle_deg": float(r["end_angle_deg"]) if r["end_angle_deg"] else None,
                    "t9_reversal_frame": int(r["t9_reversal_frame"] or 0),
                    "t9_effective": int(r["t9_reversal_frame_effective"] or 1)})
    return out


# ----------------------------------------------------------------------------- identity and inventory

def inventory():
    out = []
    for fam, fids in FAMILIES.items():
        for fid in fids:
            rel = pc.FILES[fid]
            c = gt.decode(rel)
            Fr = c["frames"]
            pel = Fr[:, 0]
            trav = pel[-1] - pel[0]
            cat = gt.catalog_by_path().get(rel) or {}
            row = csv_row(fid)
            mt = timing_rows(fid)
            out.append({
                "file": fid, "path": rel, "family": fam, "anim_name": c["animation_name"], "catalog_id": cat.get("id"),
                "catalog_placement": cat.get("placement"), "in_animation_file_map": fid in gt.file_map(),
                "identical_to": [d["id"] for d in cat.get("identical_to", [])],
                "embedded_id_ok": c["asset_animation_file"] == c["animation_extras_file"] == fid,
                "samples": c["samples"], "played_half_frames": c["played_half_frames"], "time_step_ok": bool(c["time_step_ok"]),
                "engine_csv": row, "move_timing": mt,
                "timing_status": "engine CSV" if row else ("move timing (record)" if mt else "UNVERIFIED: no CSV row"),
                "pelvis_first_m": r3(pel[0]), "pelvis_y_min_max_m": [round(float(pel[:, 1].min()), 3), round(float(pel[:, 1].max()), 3)],
                "root_travel_m": r3(trav), "loop_wrap_cm": round(gt.max_joint_cm(Fr[0], Fr[-1]), 1),
                "start_posture": gt.posture_label(gt.body_frame(Fr[0])),
            })
    return out


def _flat(o, p=""):
    if isinstance(o, dict):
        for k, v in o.items():
            yield from _flat(v, f"{p}/{k}")
    elif isinstance(o, list):
        for i, v in enumerate(o):
            yield from _flat(v, f"{p}[{i}]")
    else:
        yield p, o


def equality():
    rows = []
    for a, b in EQUALITY_PAIRS:
        pa, pb = gt.ASSETS / pc.FILES[a], gt.ASSETS / pc.FILES[b]
        ga, ba = gt.read_glb(pa)
        gb, bb = gt.read_glb(pb)
        ja, jb = dict(_flat(ga)), dict(_flat(gb))
        diff = sorted(k for k in set(ja) | set(jb) if ja.get(k) != jb.get(k))
        A, B = F(a), F(b)
        rows.append({
            "files": [a, b], "file_bytes_identical": pa.read_bytes() == pb.read_bytes(),
            "bin_chunk_identical": hashlib.sha256(ba).hexdigest() == hashlib.sha256(bb).hexdigest(),
            "json_fields_differing": diff if len(diff) <= 8 else f"{len(diff)} fields (different accessor layout)",
            "samples": [len(A), len(B)],
            "decoded_max_joint_cm_all_samples": pc.max_cm(A.reshape(-1, 3), B.reshape(-1, 3)) if len(A) == len(B) else None,
            "engine_csv": [csv_row(a), csv_row(b)],
        })
    return rows


def pose_identity():
    """Frame 0 of each lock-up candidate against every frame of the stuck-in-corner clips (best yaw), and the
    frame 0 of each corner move against frame 0 of the lock-up candidates."""
    cands = [11913, 11914, 11917, 11918, 11919, 11920, 11921, 11922, 11925, 11926, 12438, 11905, 11906, 11909, 11910]
    corner = [12056, 12057, 12052, 12050, 12058, 12059, 12060, 12147, 12148, 12150]
    vs_corner = {}
    for c in cands:
        X = F(c)[0]
        row = {}
        for k in corner:
            Y = F(k)
            best = min(((*best_yaw(X, Y[f]), f) for f in range(0, len(Y), 2)), key=lambda t: t[1])
            row[str(k)] = {"cm": best[1], "yaw": best[0], "frame": best[2]}
        vs_corner[str(c)] = row
    moves = {}
    groups = [("front", CF_MOVES + CF_REVS), ("back", CB_MOVES + CB_REVS)]
    for side, lst in groups:
        for label, a, t, *_ in lst:
            A, T = F(a), F(t)
            moves[label] = {
                "actor": a, "target": t,
                "actor_f0_vs": {str(c): best_yaw(A[0], F(c)[0]) for c in (11913, 11917, 11905, 11909)},
                "target_f0_vs": {str(c): best_yaw(T[0], F(c)[0]) for c in (11914, 11918, 12056, 12057, 11906, 11910)},
                "actor_pelvis_f0_m": r3(A[0, 0]), "target_pelvis_f0_m": r3(T[0, 0]),
            }
    other = {}
    for label, d in (("kind 8 (11921/11922) vs ringside grapple to apron 145-147", "moves/ringside/grapple-to-apron"),
                     ("kind 4 (11925/11926) vs apron grapple from apron 149-151", "moves/apron/grapple-from-apron")):
        a, t = (11921, 11922) if "kind 8" in label else (11925, 11926)
        best = []
        for p in sorted((gt.ASSETS / d).glob("*.glb")):
            rel = str(p.relative_to(gt.ASSETS))
            X = gt.decode(rel)["frames"][0]
            best.append((min(best_yaw(X, F(a)[0])[1], best_yaw(X, F(t)[0])[1]), p.name))
        best.sort()
        other[label] = [{"clip": n, "cm": d_} for d_, n in best[:4]]
    return {"lockup_f0_vs_corner_clips": vs_corner, "corner_moves_f0": moves, "apron_lockup_hint": other}


# ----------------------------------------------------------------------------- roster

def roster_slots():
    mm = {r["master_id"]: r for r in csv.DictReader((DATA / "nm-master-moves.csv").open(newline=""))}
    rv = {r["record"]: r for r in csv.DictReader((DATA / "nm-reversal-variants.csv").open(newline=""))}
    params = {r["roster_index"]: r for r in csv.DictReader((DATA / "nm-wrestler-params.csv").open(newline=""))}
    out = []
    for r in csv.DictReader((DATA / "nm-resolved-movesets.csv").open(newline="")):
        w, slot = int(r["wrestler_id"]), int(r["slot"])
        if w not in WRESTLERS or slot not in SLOTS:
            continue
        m = mm.get(r["master_id"], {})
        att = int(m["attacker_anim_file"]) if m.get("attacker_anim_file") else None
        rec = [x for x in timing_rows(att) if str(x["record"]) == r["damage_record"] and x["role"] == "attacker"] if att else []
        v = rv.get(r["damage_record"], {})
        out.append({"wrestler": WRESTLERS[w], "slot": slot, "master": int(r["master_id"]), "record": int(r["damage_record"]),
                    "attacker_file": att, "receiver_file": int(m["receiver_anim_file"]) if m.get("receiver_anim_file") else None,
                    "attacker_path": pc.FILES.get(att), "record_name": rec[0]["name"] if rec else None,
                    "length_half_frames": rec[0]["length_half_frames"] if rec else None,
                    "end_code": rec[0]["end_code"] if rec else None, "t9_effective": rec[0]["t9_effective"] if rec else None,
                    "reversible": v.get("reversible"), "variant_n_by_style": [int(v.get(f"style{i}", 0) or 0) for i in range(6)],
                    "filled_by": r["filled_by"]})
    styles = {WRESTLERS[w]: {"reversal_style": int(params[str(w)]["f01_reversal_style_+0x01_4b"]),
                             "weight_class": params[str(w)]["runtime_weight_class"]} for w in WRESTLERS}
    return {"slots": sorted(out, key=lambda e: (e["slot"], e["wrestler"])), "wrestler_params": styles}


def source_rows():
    st = {r["state_id"]: r for r in csv.DictReader((DATA / "nm-player-states.csv").open(newline=""))}
    sm = {r["slot"]: r for r in csv.DictReader((DATA / "nm-slot-map.csv").open(newline=""))}
    keep_st = ["23", "24", "48", "51", "80", "81", "82", "85", "86", "107", "108", "109"]
    keep_sm = ["73", "77", "81", "84", "85", "107", "108", "109", "113", "118", "123", "128", "130", "131", "132",
               "134", "135", "136", "138", "161", "162"]
    pick = ("label", "role", "accepts_input", "entered_from", "leaves_to", "timing_rule", "tag", "static_setter_targets",
            "sample_animations", "notes")
    return {"player_states": {k: {f: st[k][f] for f in pick if st[k].get(f)} for k in keep_st},
            "slot_map": {k: {f: sm[k][f] for f in ("category", "states", "input", "conditions", "notes") if sm[k].get(f)}
                         for k in keep_sm}}


# ----------------------------------------------------------------------------- kinematics and handoffs

BACK_LOCKUP = (0.0, 0.70, 0.0)
FRONT_LOCKUP = (0.0, 0.74, 180.0)
CATALOG_BACK = (0.0, 0.16, 0.0)

BACK_MOVES = [("Falling Back Drop", 14380, 14381), ("Shin Breaker 01", 14442, 14443), ("Surfboard Stretch", 14404, 14405),
              ("Atomic Drop", 14382, 14383), ("Reverse DDT 02", 14480, 14481), ("Forearm Smash", 14440, 14441),
              ("School Boy", 14414, 14415), ("Big Clothesline", 14482, 14483), ("Rear Naked Choke", 14618, 14619),
              ("Abdominal Stretch", 14394, 14395), ("Sideslam", 14434, 14435), ("Sleeper Hold", 14384, 14385),
              ("Reverse Suplex", 14432, 14433), ("Historic Back Drop (161 giant)", 17162, 17163)]
BACK_COUNTERS = [("Counter Elbow Strike (84)", 14763, 14764), ("Counter Grapple (85)", 14767, 14768),
                 ("Counter Groin Kick (85)", 14761, 14762), ("Counter Russian Leg Sweep (85)", 14769, 14770),
                 ("Hip Push Escape (162 giant defender)", 17164, 17165)]
CF_MOVES = [("Shoulder Thrusts", 15572, 15573), ("Eye Rake on Ropes", 15532, 15533), ("Knee Strikes", 15562, 15563),
            ("10 Punch", 15520, 15521), ("Foot Choke", 15510, 15511), ("Mudhole Stomping", 15558, 15559),
            ("Walk on The Rope", 15560, 15561), ("Superplex", 15600, 15601), ("Super RB", 15630, 15631),
            ("Super DDT", 15598, 15599)]
CF_REVS = [("Flurry reversal 1/4 HH", 15468, 15469), ("Flurry reversal 2/4", 15460, 15461),
           ("Flurry reversal 3/4", 15462, 15463), ("Flurry reversal 4/4", 15464, 15465),
           ("Superplex reversal 1/3", 15602, 15603), ("Superplex reversal 2/3", 15604, 15605),
           ("Superplex reversal 3/3", 15606, 15607)]
CB_MOVES = [("Forearm Smash (turnbuckle back)", 15706, 15707), ("Super Back Drop", 15698, 15699)]
CB_REVS = [("Turnbuckle back reversal 1/1 (131/133)", 15700, 15701), ("Turnbuckle back reversal 1/1 (135/137)", 15704, 15705)]


def end_facing(fid, ref, rm=True):
    X = F(fid)
    yaw, cm = best_yaw(X[-1], F(ref)[0])
    return {"reference": ref, "glb_end_facing_deg": yaw, "match_cm": cm}


def back_lockup_kinematics(placement):
    A, T = F(11909), F(11910)
    RA, RT = F(11911), F(11912)
    out = {"placement": placement, "11910_pelvis_z_f0_m": round(float(T[0, 0, 2]), 3),
           "target_pelvis_ahead_of_actor_pelvis_m": None, "loop_wrap": {}, "release": {}}
    la, lt = pc.pair_world(A, T, 0, 0, placement)
    out["target_pelvis_ahead_of_actor_pelvis_m"] = round(float(lt[0, 2] - la[0, 2]), 3)
    out["loop_wrap"] = {"actor_cm": pc.max_cm(A[0], A[-1]), "target_cm": pc.max_cm(T[0], T[-1])}
    # release (shared origin with the lock-up; both with root motion)
    ra_end, rt_end = pc.pair_world(RA, RT, len(RA) - 1, len(RT) - 1, placement)
    ra0, rt0 = pc.pair_world(RA, RT, 0, 0, placement)
    sep0 = math.hypot(*(rt0[0] - ra0[0])[[0, 2]])
    sep1 = math.hypot(*(rt_end[0] - ra_end[0])[[0, 2]])
    fa = end_facing(11911, 12519)
    ft = end_facing(11912, 12519)
    # facing of each member in the actor's start frame: actor start yaw 0, receiver start yaw = placement yaw
    a_end_world = ang(0.0 + fa["glb_end_facing_deg"])
    t_end_world = ang(placement[2] + ft["glb_end_facing_deg"])
    # bearing from receiver to actor at the end
    d = ra_end[0] - rt_end[0]
    bearing_to_actor = math.degrees(math.atan2(d[0], d[2]))
    out["release"] = {
        "actor_travel_m": r3(RA[-1, 0] - RA[0, 0]), "target_travel_m": r3(RT[-1, 0] - RT[0, 0]),
        "start_vs_lockup_f0_cm": [pc.max_cm(RA[0], A[0]), pc.max_cm(RT[0], T[0])],
        "pelvis_separation_m": {"start": round(sep0, 3), "end": round(sep1, 3)},
        "actor_end_vs_12519": fa, "target_end_vs_12519": ft,
        "actor_end_facing_world_deg": round(a_end_world, 1), "target_end_facing_world_deg": round(t_end_world, 1),
        "bearing_target_to_actor_at_end_deg": round(bearing_to_actor, 1),
        "target_faces_actor_error_deg": round(abs(ang(t_end_world - bearing_to_actor)), 1),
        "proposed_engine_end_turn_deg": {"11911": 0.0, "11912": 180.0},
        "proposed_csv_equivalent_end_turn_units": {"11911": 0, "11912": -2048},
        "end_turn_note": ("No CSV row exists for 11911/11912. Engine end turn is glTF +Y yaw "
                          "(endTurn = -end_turn_units * 360/4096, cc155344); a +180 engine turn equals CSV-style -2048 "
                          "units. The +180/-180 sign is indistinguishable for a half turn."),
    }
    # handoffs at four headings
    rows = []
    for label, X, Y, xa, xb in (("lock-up loop wrap 11909 f30 -> f0", A, A, -1, 0), ("lock-up loop wrap 11910 f30 -> f0", T, T, -1, 0)):
        rows.append({"step": label, "cm": pc.max_cm(X[xa], Y[xb])})
    out["handoffs"] = rows
    out["lockup_to_release"] = pc.lockup_to_move(A, T, placement, RA, RT, placement)
    # release end -> 12519 (48), with the proposed end turns (as-is and re-based)
    S = F(12519)
    res = {}
    for h in H:
        r_root, r_yaw = pc.receiver_root(np.zeros(2), h, placement)
        a = pc.end_handoff(RA, (0.0, 0.0), h, S[0], 0.0)
        t = pc.end_handoff(RT, r_root, r_yaw, S[0], 180.0)
        t0 = pc.end_handoff(RT, r_root, r_yaw, S[0], 0.0)
        res[str(int(h))] = {"actor_as_is_cm": a[0], "actor_rebased_cm": a[1], "target_as_is_cm_turn_180": t[0],
                            "target_rebased_cm_turn_180": t[1], "target_rebased_cm_no_turn": t0[1]}
    out["release_to_12519"] = {"by_heading": res, **res["0"],
                               "identical_at_headings": len({pc.json_key(v) for v in res.values()}) == 1,
                               "note": "11912 keeps its authored -0.28 m frame-0 pelvis offset, so the as-is 12519 start pops by it; re-basing removes it"}
    return out


def move_handoffs(LA, LT, lock_place, moves, placements):
    out = []
    for label, a, t in moves:
        p = placements.get(label, {})
        row = {"move": label, "actor": a, "target": t}
        for key, pl in p.items():
            if pl is None:
                continue
            row[key] = pc.lockup_to_move(LA, LT, lock_place, F(a), F(t), pl)
            row[key]["placement"] = list(pl)
        out.append(row)
    return out


def counter_handoffs(placements):
    """Back lock-up -> the defender's own 84/85/162: the defender keeps its root/yaw and plays the counter actor;
    the attacker is re-placed relative to the defender."""
    LA, LT = F(11909), F(11910)
    out = []
    for label, a, t in BACK_COUNTERS:
        pl = placements.get(label)
        rows = {}
        for h in H:
            la, lt = pc.pair_world(LA, LT, 0, 0, BACK_LOCKUP, (0.0, 0.0), h)
            d_root, d_yaw = pc.receiver_root(np.zeros(2), h, BACK_LOCKUP)
            ca, ct = pc.pair_world(F(a), F(t), 0, 0, pl, d_root, d_yaw)
            rows[str(int(h))] = {"defender_cm": pc.max_cm(lt, ca), "attacker_cm": pc.max_cm(la, ct),
                                 "attacker_pelvis_cm": pc.pelvis_cm(la, ct)}
        out.append({"move": label, "actor": a, "target": t, "placement": list(pl), "by_heading": rows, **rows["0"],
                    "identical_at_headings": len({pc.json_key(v) for v in rows.values()}) == 1})
    return out


def spins():
    out = {}
    for label, a, t, start, prev_label in (("kind 5 front->back, actor ends behind", 11929, 11930, FRONT_LOCKUP, "front"),
                                           ("kind 6 front->back, target ends behind", 11937, 11938, FRONT_LOCKUP, "front"),
                                           ("kind 13 back->front", 11933, 11934, BACK_LOCKUP, "back")):
        A, T = F(a), F(t)
        LA, LT = (F(11905), F(11906)) if prev_label == "front" else (F(11909), F(11910))
        la, lt = pc.pair_world(LA, LT, 0, 0, start)
        al = pc.align_placement(lt, T[0])
        pl = (al["translation_m"][0], al["translation_m"][2], al["yaw_degrees"])
        ea = {str(r): best_yaw(A[-1], F(r)[0]) for r in (11909, 11910, 11905, 11906)}
        et = {str(r): best_yaw(T[-1], F(r)[0]) for r in (11909, 11910, 11905, 11906)}
        a_end, t_end = pc.pair_world(A, T, len(A) - 1, len(T) - 1, pl)
        d = t_end[0] - a_end[0]
        out[f"{a}/{t}"] = {
            "label": label, "samples": [len(A), len(T)], "csv": [csv_row(a), csv_row(t)],
            "actor_travel_m": r3(A[-1, 0] - A[0, 0]), "target_travel_m": r3(T[-1, 0] - T[0, 0]),
            "start_actor_vs_lockup_actor_cm": pc.max_cm(A[0], LA[0]), "start_alignment_to_lockup_receiver": al,
            "end_actor_vs": ea, "end_target_vs": et,
            "end_pelvis_offset_target_minus_actor_m": r3(d),
        }
        # end arrangement -> the lock-up it leads into, with the measured end turns applied
        ya = out[f"{a}/{t}"]["end_actor_vs"]["11909" if prev_label == "front" else "11905"][0]
        nxt = (BACK_LOCKUP, F(11909), F(11910), "11910") if prev_label == "front" else (FRONT_LOCKUP, F(11905), F(11906), "11906")
        npl, NA, NT, tref = nxt
        if a == 11937:      # kind 6: the TARGET ends behind, so the roles of the back lock-up swap
            ya = out[f"{a}/{t}"]["end_target_vs"]["11909"][0]
        a_root = pc.rot_xz(pc.travel_xz(A, len(A) - 1), 0.0)
        t_root0, t_yaw0 = pc.receiver_root(np.zeros(2), 0.0, pl)
        t_root = t_root0 + pc.rot_xz(pc.travel_xz(T, len(T) - 1), t_yaw0)
        if a == 11937:
            new_actor_world = pc.world(NA[0], t_root, t_yaw0 + ya)
            na_root, na_yaw = t_root, t_yaw0 + ya
            nr_root, nr_yaw = pc.receiver_root(na_root, na_yaw, npl)
            jump_new_actor = pc.max_cm(t_end, new_actor_world)
            jump_new_target = pc.max_cm(a_end, pc.world(NT[0], nr_root, nr_yaw))
        else:
            na_root, na_yaw = a_root, ya
            nr_root, nr_yaw = pc.receiver_root(na_root, na_yaw, npl)
            jump_new_actor = pc.max_cm(a_end, pc.world(NA[0], na_root, na_yaw))
            jump_new_target = pc.max_cm(t_end, pc.world(NT[0], nr_root, nr_yaw))
        out[f"{a}/{t}"]["end_to_next_lockup"] = {"next_lockup_placement": list(npl), "applied_end_turn_deg": ya,
                                                 "new_actor_cm": jump_new_actor, "new_target_cm": jump_new_target}
    return out


def corner_kinematics():
    out = {}
    A, T = F(11913), F(11914)
    BA, BT = F(11917), F(11918)
    RA, RT = F(11919), F(11920)
    out["front_lockup_11913_11914"] = {"loop_wrap_cm": [pc.max_cm(A[0], A[-1]), pc.max_cm(T[0], T[-1])],
                                       "target_f0_vs_12056": best_yaw(T[0], F(12056)[0]),
                                       "target_f0_vs_12056_any_frame": min((best_yaw(T[0], F(12056)[f]) for f in range(31)), key=lambda t: t[1]),
                                       "actor_f0_vs_11905": best_yaw(A[0], F(11905)[0])}
    out["back_lockup_11917_11918"] = {"loop_wrap_cm": [pc.max_cm(BA[0], BA[-1]), pc.max_cm(BT[0], BT[-1])],
                                      "target_f0_vs_12057_any_frame": min((best_yaw(BT[0], F(12057)[f]) for f in range(33)), key=lambda t: t[1]),
                                      "actor_f0_vs_11909": best_yaw(BA[0], F(11909)[0])}
    out["back_release_11919_11920"] = {
        "start_vs_lockup_f0_cm": [pc.max_cm(RA[0], BA[0]), pc.max_cm(RT[0], BT[0])],
        "actor_travel_m": r3(RA[-1, 0] - RA[0, 0]), "target_travel_m": r3(RT[-1, 0] - RT[0, 0]),
        "actor_end_vs_12519": end_facing(11919, 12519), "target_end_vs_12519": end_facing(11920, 12519),
        "target_end_vs_12057": best_yaw(RT[-1], F(12057)[0]), "target_end_vs_12059_f0": best_yaw(RT[-1], F(12059)[0]),
        "target_end_vs_12056": best_yaw(RT[-1], F(12056)[0])}
    pl = (0.0, 0.38, 0.0)
    ra_end, rt_end = pc.pair_world(RA, RT, len(RA) - 1, len(RT) - 1, pl)
    d = ra_end[0] - rt_end[0]
    b2a = math.degrees(math.atan2(d[0], d[2]))
    t_face = ang(pl[2] + end_facing(11920, 12519)["glb_end_facing_deg"])
    S = F(12519)
    hh = {}
    for h in H:
        r_root, r_yaw = pc.receiver_root(np.zeros(2), h, pl)
        a_ = pc.end_handoff(RA, (0.0, 0.0), h, S[0], 0.0)
        t_ = pc.end_handoff(RT, r_root, r_yaw, S[0], 180.0)
        hh[str(int(h))] = {"actor_as_is_cm": a_[0], "actor_rebased_cm": a_[1], "target_as_is_cm_turn_180": t_[0], "target_rebased_cm_turn_180": t_[1]}
    out["back_release_11919_11920"].update({
        "placement": list(pl), "pelvis_separation_end_m": round(float(np.hypot(d[0], d[2])), 3),
        "target_end_facing_world_deg": round(t_face, 1), "bearing_target_to_actor_deg": round(b2a, 1),
        "target_faces_actor_error_deg": round(abs(ang(t_face - b2a)), 1),
        "proposed_engine_end_turn_deg": {"11919": 0.0, "11920": 180.0},
        "to_12519": {"by_heading": hh, **hh["0"], "identical_at_headings": len({pc.json_key(v) for v in hh.values()}) == 1}})
    # the front corner has no shared release; rev 4/4 (= 11915/11916) is the only push-off
    out["front_release_candidates"] = {"11915/11916 = flurry reversal 4/4 (15465/15464)": True,
                                       "15464_actor_end_vs_12056": best_yaw(F(15464)[-1], F(12056)[0]),
                                       "15465_target_end_vs_12519": end_facing(15465, 12519)}
    # 24 -> lock-up entry poses
    out["stuck_loop_to_lockup_target"] = {"12056_f0_to_11914_f0_cm": pc.max_cm(F(12056)[0], T[0]),
                                          "12057_f0_to_11918_f0_cm": pc.max_cm(F(12057)[0], BT[0]),
                                          "12056_best_frame_to_11914": min(((pc.max_cm(F(12056)[f], T[0]), f) for f in range(31))),
                                          "12057_best_frame_to_11918": min(((pc.max_cm(F(12057)[f], BT[0]), f) for f in range(33)))}
    return out


def swap_rows(placements, rev_placements, moves, revs, move_of):
    out = []
    for label, a, t in revs:
        base = move_of[label]
        bm = [m for m in moves if m[0] == base][0]
        bp = placements.get(base)
        rp = rev_placements.get(label)
        if bp is None or rp is None:
            continue
        r = pc.swap_handoff(F(bm[1]), F(bm[2]), bp, F(a), F(t), rp, 1)
        r.update({"reversal": label, "base_move": base, "base_placement": list(bp), "reversal_placement": list(rp)})
        out.append(r)
    return out


def counter_108_109(placement):
    """Grab attempt (weak 11892 f13-14 / strong 11893 f20-21) + 107 block (11878 f0-4, counter window B2 <= 4) ->
    11858 (blocker, actor) / 11859 (grabber, receiver) at `placement`; then 11858 -> 12519 (48) and
    11859 -> 12562 (51, engine end turn +0.35 deg)."""
    Bk, C, R = F(11878), F(11858), F(11859)
    out = {"placement": list(placement), "by_attempt": {}}
    for att, win in ((11892, (13, 14)), (11893, (20, 21))):
        G = F(att)
        rows = []
        for f in win:
            for k in range(5):
                blocker_root = pc.rot_xz(pc.travel_xz(Bk, k), 0.0)
                # grabber starts at distance D facing the blocker (yaw 180); contact distance band from the
                # Blender study: pelvis separation 57-96 units at the grab frame
                for sep_units in (60, 70, 80, 90):
                    g_pel = G[f, 0]
                    b_pel = pc.world(Bk[k], (0.0, 0.0), 0.0)[0]
                    # place the grabber start so that its frame-f pelvis is sep_units ahead of the blocker pelvis
                    start_z = b_pel[2] + sep_units / 100.0 + g_pel[2]
                    g_world = pc.world(G[f], (0.0, start_z), 180.0)
                    b_world = pc.world(Bk[k], (0.0, 0.0), 0.0)
                    ca, ct = pc.pair_world(C, R, 0, 0, placement, blocker_root, 0.0)
                    al = pc.align_placement(g_world - np.array([blocker_root[0], 0.0, blocker_root[1]]), R[0])
                    rows.append({"attempt_frame": f, "block_frame": k, "pelvis_separation_units": sep_units,
                                 "blocker_cm": pc.max_cm(b_world, ca), "grabber_cm": pc.max_cm(g_world, ct),
                                 "grabber_pelvis_cm": pc.pelvis_cm(g_world, ct), "zero_pop_placement": al})
        out["by_attempt"][str(att)] = {
            "rows": rows,
            "blocker_cm_range": [min(r["blocker_cm"] for r in rows), max(r["blocker_cm"] for r in rows)],
            "grabber_cm_range": [min(r["grabber_cm"] for r in rows), max(r["grabber_cm"] for r in rows)],
            "zero_pop_z_range_m": [min(r["zero_pop_placement"]["translation_m"][2] for r in rows),
                                   max(r["zero_pop_placement"]["translation_m"][2] for r in rows)],
        }
    # heading invariance on one representative case
    G = F(11892)
    reps = {}
    for h in H:
        b_world = pc.world(Bk[2], (0.0, 0.0), h)
        start = pc.rot_xz((0.0, b_world[0, 2] * 0 + 0.0), h)
        g_pel = G[13, 0]
        start_z = Bk[2, 0, 2] + 0.80 + g_pel[2]
        g_world = pc.world(G[13], pc.rot_xz((0.0, start_z), h), h + 180.0)
        broot = pc.rot_xz(pc.travel_xz(Bk, 2), h)
        ca, ct = pc.pair_world(C, R, 0, 0, placement, broot, h)
        reps[str(int(h))] = {"blocker_cm": pc.max_cm(b_world, ca), "grabber_cm": pc.max_cm(g_world, ct)}
    out["heading_check_11892_f13_block_f2_sep80"] = {"by_heading": reps,
                                                     "identical_at_headings": len({pc.json_key(v) for v in reps.values()}) == 1}
    # exits (as-is and re-based)
    S, D = F(12519), F(12562)
    exits = {}
    for h in H:
        r_root, r_yaw = pc.receiver_root(np.zeros(2), h, placement)
        a_ = pc.end_handoff(C, (0.0, 0.0), h, S[0], 0.0)
        t_ = pc.end_handoff(R, r_root, r_yaw, D[0], 0.35)
        exits[str(int(h))] = {"blocker_to_12519_as_is_cm": a_[0], "blocker_to_12519_rebased_cm": a_[1],
                              "grabber_to_12562_as_is_cm": t_[0], "grabber_to_12562_rebased_cm": t_[1]}
    out["exits"] = {"by_heading": exits, **exits["0"],
                    "identical_at_headings": len({pc.json_key(v) for v in exits.values()}) == 1,
                    "blocker_end_vs_12519": end_facing(11858, 12519), "grabber_end_vs_12562": end_facing(11859, 12562),
                    "grabber_end_vs_12519": end_facing(11859, 12519)}
    # block variants: kind-1/2 (11877/11878) vs #1/#2 (11879/11880)
    out["block_variants"] = {
        "11878_vs_11879_f0_cm": pc.max_cm(F(11878)[0], F(11879)[0]),
        "11878_end_vs_12519": end_facing(11878, 12519), "11879_end_vs_12519": end_facing(11879, 12519),
        "11878_f0_vs_11737": best_yaw(F(11878)[0], F(11737)[0]), "11879_f0_vs_11737": best_yaw(F(11879)[0], F(11737)[0]),
        "block_f4_to_11858_f0_cm": {"11878": pc.max_cm(F(11878)[4], C[0]), "11879": pc.max_cm(F(11879)[4], C[0])},
    }
    return out


def category_alignment():
    """Frame-0 alignment of EVERY catalogued pair in a category to its lock-up receiver (zero-pop placement), to test
    whether a category placement holds beyond the four sandbox wrestlers. Elevated starts (receiver pelvis > 1.2 m)
    are reported separately."""
    cat = gt.catalog()["animations"]
    by_path = gt.catalog_by_path()
    out = {}
    for label, d, lock, place_ in (("back grapple", "moves/grappling/back-grapple", (11909, 11910), BACK_LOCKUP),
                                    ("turnbuckle front", "moves/turnbuckle/front-grapple", (11913, 11914), None),
                                    ("turnbuckle back", "moves/turnbuckle/back-grapple", (11917, 11918), None)):
        out[label] = {"directory": d, "lockup": list(lock), "pairs": []}
    return out


def category_rows(out, rec):
    cat = gt.catalog()["animations"]
    places = {"back grapple": rec["back_lockup"], "turnbuckle front": rec["corner_front_lockup"], "turnbuckle back": rec["corner_back_lockup"]}
    for label, blk in out.items():
        LA, LT = F(blk["lockup"][0]), F(blk["lockup"][1])
        _, lt = pc.pair_world(LA, LT, 0, 0, places[label])
        la = pc.world(LA[0], (0.0, 0.0), 0.0)
        rows = []
        for e in cat:
            if e["directory"] != blk["directory"] or e.get("role") != "target" or not e.get("pair"):
                continue
            ap = e["pair"].get("actor_path")
            try:
                A, T = gt.decode(ap)["frames"], gt.decode(e["path"])["frames"]
            except Exception:  # noqa: BLE001 - a missing GLB is reported, not guessed
                rows.append({"target_id": e["id"], "error": "decode failed"})
                continue
            al = pc.align_placement(lt, T[0])
            rows.append({"target_id": e["id"], "actor_id": e["pair"].get("actor_id"), "elevated": bool(T[0, 0, 1] > 1.2),
                         "actor_f0_vs_lockup_actor_cm": pc.max_cm(A[0], la), "alignment": al,
                         "catalog_placement": (e.get("placement") or {}).get("translation_m")})
        ok = [r for r in rows if "alignment" in r and not r["elevated"] and r["alignment"]["receiver_max_joint_cm"] <= 5.0
              and r["actor_f0_vs_lockup_actor_cm"] <= 15.0]
        zs = sorted(r["alignment"]["translation_m"][2] for r in ok)
        ys = sorted(r["alignment"]["yaw_degrees"] % 360 for r in ok)
        blk["pairs"] = rows
        starts = [r for r in rows if "alignment" in r and "part-2" not in r["target_id"]]
        ground = [r for r in starts if not r["elevated"]]
        blk["starting_pairs"] = {"part_2_continuations_excluded": sum(1 for r in rows if "part-2" in r["target_id"]),
                                 "starting_pairs": len(starts), "elevated": len(starts) - len(ground), "ground_level": len(ground),
                                 "ground_z_m_min_max": [min(r["alignment"]["translation_m"][2] for r in ground),
                                                        max(r["alignment"]["translation_m"][2] for r in ground)] if ground else None,
                                 "ground_within_5cm": sum(1 for r in ground if r["alignment"]["receiver_max_joint_cm"] <= 5.0),
                                 "ground_not_entered_from_the_lockup": [r["target_id"] for r in ground if "reversal" in r["target_id"]]}
        blk["summary"] = {"pairs": len(rows), "elevated_starts": sum(1 for r in rows if r.get("elevated")),
                          "aligned_within_5cm_and_actor_within_15cm": len(ok),
                          "z_m_min_median_max": [zs[0], zs[len(zs) // 2], zs[-1]] if zs else None,
                          "yaw_deg_min_median_max": [ys[0], ys[len(ys) // 2], ys[-1]] if ys else None}
    return out


# ----------------------------------------------------------------------------- Blender result condensing

def condense_blender(B):
    if not B:
        return None
    out = {"meta": B.get("meta")}
    if "back_lockup" in B:
        bl = B["back_lockup"]
        out["back_lockup"] = {k: v for k, v in bl.items() if k != "rows"}
        out["back_lockup"]["profile_x0_yaw0"] = [r for r in bl["rows"] if r["x"] == 0 and r["yaw"] == 0]
        out["back_lockup"]["clean_both_by_line"] = _lines(bl["rows"], lambda r: r["lockup_max_core"] == 0 and r["release_max_core"] == 0)
    if "back_release_detail" in B:
        out["back_release_detail"] = B["back_release_detail"]
    if "back_grab" in B:
        out["back_grab"] = {k: {kk: vv for kk, vv in v.items() if kk != "profile"} | {
            "profile_clean_or_contact": [p for p in v["profile"] if p["grip"] or p["core"]][:60]} for k, v in B["back_grab"].items()}
    for key in ("spins", "back_moves", "back_counters", "corner_geometry"):
        if key in B:
            out[key] = B[key]
    if "corner_lockups" in B:
        out["corner_lockups"] = {}
        for k, v in B["corner_lockups"].items():
            yaw = 180.0 if k.startswith("front") else 0.0
            out["corner_lockups"][k] = {kk: vv for kk, vv in v.items() if kk != "rows"}
            out["corner_lockups"][k]["profile_x0"] = [r for r in v["rows"] if r["x"] == 0 and r["yaw"] == yaw]
            out["corner_lockups"][k]["clean_by_line"] = _lines(v["rows"], lambda r: r["max_core"] == 0)
    if "corner_moves" in B:
        out["corner_moves"] = B["corner_moves"]
    if "counter_108_109" in B:
        out["counter_108_109"] = {}
        for k, v in B["counter_108_109"].items():
            out["counter_108_109"][k] = {"clean_band_x0_yaw180": v["clean_band_x0_yaw180"],
                                         "profile_x0_yaw180": [r for r in v["rows"] if r["x"] == 0 and r["yaw"] == 180.0],
                                         "clean_by_line": _lines(v["rows"], lambda r: r["max_core"] == 0)}
    for key in ("corner_elevated", "recommended_eval", "renders"):
        if key in B:
            out[key] = B[key]
    return out


def _lines(rows, ok):
    lines = {}
    for r in rows:
        if ok(r):
            lines.setdefault(f"yaw {r['yaw']} x {r['x']}", []).append(r["z"])
    return {k: [min(v), max(v), len(v)] for k, v in sorted(lines.items())}


# ----------------------------------------------------------------------------- main

def main():
    args = sys.argv[1:]
    blender = None
    if "--blender" in args:
        blender = condense_blender(json.loads(Path(args[args.index("--blender") + 1]).read_text()))
    elif OUT.exists():
        blender = json.loads(OUT.read_text()).get("blender")
    import recommend  # noqa: E402  (placement choices derived from the Blender study; see recommend.py)
    rec = recommend.choose(blender)
    a = {
        "packet": "Package I: back and corner lock-ups, 108/109 grab counters",
        "conventions": {
            "units": "metres in placements, game units (1 unit = 1 cm) in contact distances",
            "placement": "receiver root relative to the actor root in actor-local metres (x, z) plus yaw about +Y",
            "end_turn": "engine endTurn = -end_turn_units * 360 / 4096 (cc155344)",
            "handoff": "root-motion semantics of AnimationPlayer/PairedMoves; headings 0, 90, 180, 275",
            "ring": "rope corner (230, 230), post (280, 280), stuck-in-corner root 56.6 units inside the corner on the diagonal",
        },
        "inventory": inventory(),
        "equality": equality(),
        "source_rows": source_rows(),
        "roster": roster_slots(),
        "pose_identity": pose_identity(),
        "back_lockup": back_lockup_kinematics(BACK_LOCKUP),
        "spins": spins(),
        "corner": corner_kinematics(),
        "recommended": rec,
    }
    a["back_move_handoffs"] = move_handoffs(F(11909), F(11910), BACK_LOCKUP, BACK_MOVES, rec["back_move_handoff_placements"])
    a["back_counter_handoffs"] = counter_handoffs(rec["back_counter_placements"])
    a["corner_move_handoffs"] = {
        "front": move_handoffs(F(11913), F(11914), rec["corner_front_lockup"], CF_MOVES, rec["corner_front_move_handoff_placements"]),
        "back": move_handoffs(F(11917), F(11918), rec["corner_back_lockup"], CB_MOVES, rec["corner_back_move_handoff_placements"]),
    }
    move_of = {"Flurry reversal 1/4 HH": "Shoulder Thrusts", "Flurry reversal 2/4": "Shoulder Thrusts",
               "Flurry reversal 3/4": "Shoulder Thrusts", "Flurry reversal 4/4": "Shoulder Thrusts",
               "Superplex reversal 1/3": "Superplex", "Superplex reversal 2/3": "Superplex", "Superplex reversal 3/3": "Superplex",
               "Turnbuckle back reversal 1/1 (131/133)": "Forearm Smash (turnbuckle back)",
               "Turnbuckle back reversal 1/1 (135/137)": "Super Back Drop"}
    a["t9_swaps"] = swap_rows(rec["corner_move_placements"], rec["corner_reversal_placements"], CF_MOVES + CB_MOVES,
                              CF_REVS + CB_REVS, move_of)
    # every flurry move swaps into the reversal family it derives: check the style-0 reversal (3/4) from each
    flurry = []
    for label, a_, t_ in CF_MOVES[:7]:
        bp = rec["corner_move_placements"].get(label)
        rp = rec["corner_reversal_placements"].get("Flurry reversal 3/4")
        if bp and rp:
            r = pc.swap_handoff(F(a_), F(t_), bp, F(15462), F(15463), rp, 1)
            flurry.append({"base_move": label, "reversal": "Flurry reversal 3/4", **{k: r[k] for k in ("defender_cm", "attacker_cm", "attacker_pelvis_cm", "identical_at_headings")}})
    a["t9_swaps_style0_from_each_flurry_move"] = flurry
    a["counter_108_109"] = counter_108_109(rec["counter_108_109"])
    a["category_alignment"] = category_rows(category_alignment(), rec)
    a["blender"] = blender
    OUT.write_text(json.dumps(a, indent=1) + "\n")
    import manifest  # noqa: E402
    MANIFEST.write_text(json.dumps(manifest.build(a), indent=1) + "\n")
    print(f"wrote {OUT.relative_to(gt.REPO)} and {MANIFEST.relative_to(gt.REPO)}")


if __name__ == "__main__":
    main()
