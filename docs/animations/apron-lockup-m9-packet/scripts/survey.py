"""Reproducible headless survey for the Package J source packet (apron lock-ups 145-152, whip wall crash 21, over
the top rope 112, apron corner continuation, handling-state inventory).

Run from the repository root (about 30 s):

    python3 -I docs/animations/apron-lockup-m9-packet/scripts/survey.py [--blender <pkgj_review output.json>]

Writes `analysis.json` and `proposed-catalog-manifest.json` next to this folder:

- identity: `asset.extras.animation_file == animations[0].extras.file == key` for every GLB in scope, catalog id,
  explicit file map, move-record join; byte-level (whole file, BIN chunk, JSON fields) and decoded-sample equality;
- timing: `nm-engine-animations.csv` / `nm-move-timing.csv` joins (missing rows reported as `UNVERIFIED`, never
  filled from samples), location codes, end codes and the `cc155344` engine end turn
  (engine CSV: `-end_turn_units * 360 / 4096`; move CSV: `360 - a` for a >= 180, else `-a`), plus the
  `nm-player-states.csv` / `nm-slot-map.csv` rows for the states and slots in scope;
- the Rock / Steve Austin / Undertaker / Kane apron slots 145-154;
- kinematics: root travel, vertical pelvis change, loop wrap, end facing against the next-state pose;
- world end states at the side-0 apron anchor (pkgj_common.move_anchor) and their surface / location-code check;
- handoffs at headings 0, 90, 180 and 275 (lock-up -> move, lock-up -> 148/152 counter, release -> stance,
  run -> 12005 -> 12004/12003 -> 48/50);
- the handling-state inventory: frame-0 pose search of every shared/unidentified clip against the cornered and
  lock-up poses, and the carry records (flags 0x1800) with their continuation loops;
- with `--blender`, the Blender 5.0.1 study from `pkgj_review.py` (condensed) under `blender`.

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
import pkgj_common as pc  # noqa: E402
import recommend  # noqa: E402

PACKET = SCRIPT_DIR.parent
OUT = PACKET / "analysis.json"
MANIFEST = PACKET / "proposed-catalog-manifest.json"
DATA = gt.REPO / "data" / "reference" / "no-mercy"
F = pc.F
H = pc.HEADINGS

WRESTLERS = {0: "The Rock", 4: "Steve Austin", 8: "Undertaker", 12: "Kane"}
SLOTS = list(range(145, 155))

FAMILIES = {
    "grab attempts / stances / apron walk": [11892, 11893, 11902, 11903, 11737, 12519, 11745, 11754, 11757],
    "front lock-up reference": [11905, 11906, 11907, 11908],
    "apron lock-up kind 8 / release kind 11 (ring attacker, apron defender)": [11921, 11922, 11923, 11924],
    "apron lock-up kind 4 / release kind 12 (apron attacker, ring defender)": [11925, 11926, 11927, 11928],
    "moves/ringside/grapple-to-apron": [16825, 16826, 16827, 16828, 16829, 16830, 16859, 16860],
    "moves/apron/grapple-from-apron": [16831, 16832, 16833, 16834, 16835, 16836, 16837, 16838, 16839, 16840, 16841,
                                       16842, 16843, 16844, 16847, 16848, 16849, 16850, 16853, 16854, 16855, 16856,
                                       16857, 16858],
    "unreferenced files in the apron range": [16845, 16846, 16851, 16852],
    "shared apron grapple references (134/135, 156/157)": [11890, 11891, 16870, 16871],
    "state 21 wall crash": [12003, 12004, 12005, 12006, 12007, 11839],
    "state 112 over the top rope": [12143, 12144, 12145, 12146, 12151, 12152, 12908, 12909, 12911, 12162, 12163,
                                    13054, 13055, 13056, 13057, 13058, 13059, 13060, 13061, 12910, 12126],
    "end-state references": [12556, 12557, 12558, 12562, 12877, 12878, 12886],
    "apron corner / turnbuckle route": [12092, 12093, 12094, 12095, 12096, 12097, 12098, 12907],
    "corner / lock-up references (handling search)": [12050, 12056, 12057, 12058, 12060, 12147, 12148, 12149, 12150,
                                                      11909, 11910, 11913, 11914, 11917, 11918],
    "carry records (89/90 identity evidence)": [13829, 13830, 13831, 13832, 13475, 13476, 13477, 13478],
    "corner handling candidates (58/59, 60/61)": [12061, 12062, 12063, 12064, 12065, 12066, 12067, 12068, 12069, 12070,
                                                  12071, 12072, 12073, 12559],
    "corner links carried forward (out of scope)": [12099, 12100, 12101, 12102, 11991, 11992, 11993, 11994, 15600, 15601,
                                                    15698, 15699],
}
EQUALITY_PAIRS = [(12006, 12003), (12007, 12004), (12910, 12126), (13056, 13054), (13057, 13055), (13060, 13058),
                  (13061, 13059), (16829, 16825), (16830, 16826), (16845, 16841), (16846, 16842), (12145, 12146),
                  (12162, 12163), (11902, 11903)]
LYING = {c: 12877 + (c - 20) for c in range(20, 44)}
NEXT_POSE = {0: 12519, 1: 12519, 2: 12519, 3: 12562, 4: 12556, 13: 12519, 49: 12519}
SURFACE = {1: ("ring", pc.MAT), 2: ("floor", 0.0), 3: ("apron", pc.MAT), 7: ("area 7", pc.MAT)}


def r3(v, n=3):
    return [round(float(x), n) for x in v]


def best_yaw(pose, ref):
    a, b = gt.pelvis_relative(pose), gt.pelvis_relative(ref)
    best = (0.0, 1e9)
    for t in np.arange(-180.0, 180.0, 1.0):
        d = gt.max_joint_cm(a, gt.roty(b, t))
        if d < best[1]:
            best = (float(t), d)
    for t in np.arange(best[0] - 1.0, best[0] + 1.0, 0.1):
        d = gt.max_joint_cm(a, gt.roty(b, t))
        if d < best[1]:
            best = (float(t), d)
    return round(pc.ang(best[0]), 1), round(best[1], 1)


def engine_turn_from_move_csv(a):
    return 360.0 - a if a >= 180 else -a


def csv_row(fid):
    r = gt.engine_rows().get(fid)
    if not r:
        return None
    return {"length_updates": int(r["length_updates"]), "frames": int(r["frames"]), "end_code": int(r["end_code"]),
            "end_code_next_state": r["end_code_next_state"], "end_turn_units": int(r["end_turn_units"]),
            "engine_end_turn_deg": round(-int(r["end_turn_units"]) * 360 / 4096, 2),
            "pelvis_y_first_last_units": [int(r["pelvis_y_first"]), int(r["pelvis_y_last"])],
            "travel_units": [int(r["travel_x"]), int(r["travel_y"]), int(r["travel_z_forward"])],
            "used_by": r["used_by"], "anvil_name": r["anvil_name"]}


def timing_rows(fid):
    out = []
    for r in gt.move_timing_rows().get(fid, []):
        a = float(r["end_angle_deg"]) if r["end_angle_deg"] else 0.0
        out.append({"record": int(r["record_index"]), "name": r["name"], "role": r["role"],
                    "length_half_frames": int(r["length_half_frames"]),
                    "end_code": int(r["end_code"]) if r["end_code"] else None,
                    "end_state": r["end_state_if_record_lets_it_pick"], "end_angle_deg": a,
                    "engine_end_turn_deg": round(engine_turn_from_move_csv(a), 1),
                    "repeat": int(r["repeat_flag"] or 0), "location_code": int(r["location_after_t0_low"] or 0),
                    "t0_high": int(r["t0_high"] or 0), "t9_effective": int(r["t9_reversal_frame_effective"] or 1),
                    "t16_location_switch_frame": int(r["t16_location_switch_or_table_break_frame"] or 0)})
    return out


def catalog_record_join(fid, rel):
    cat = gt.catalog_by_path().get(rel) or {}
    recs = []
    for u in cat.get("moves") or []:
        recs.append({"record": u.get("record"), "role": u.get("role")})
    return recs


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
                "catalog_move_records": catalog_record_join(fid, rel),
                "embedded_id_ok": c["asset_animation_file"] == c["animation_extras_file"] == fid,
                "samples": c["samples"], "played_half_frames": c["played_half_frames"], "time_step_ok": bool(c["time_step_ok"]),
                "engine_csv": row, "move_timing": mt,
                "timing_status": "engine CSV" if row else ("move timing (record)" if mt else "UNVERIFIED: no CSV row"),
                "pelvis_first_m": r3(pel[0]), "pelvis_last_m": r3(pel[-1]),
                "pelvis_y_min_max_m": [round(float(pel[:, 1].min()), 3), round(float(pel[:, 1].max()), 3)],
                "joint_y_min_m": round(float(Fr[:, :, 1].min()), 3),
                "root_travel_m": r3(trav), "pelvis_dy_m": round(float(trav[1]), 3),
                "loop_wrap_cm": round(gt.max_joint_cm(Fr[0], Fr[-1]), 1),
                "start_posture": gt.posture_label(gt.body_frame(Fr[0])), "end_posture": gt.posture_label(gt.body_frame(Fr[-1])),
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
            "frame0_cm": pc.max_cm(A[0], B[0]), "frame0_best_yaw": best_yaw(A[0], B[0]),
            "csv": [csv_row(a) or (timing_rows(a)[:1] or None), csv_row(b) or (timing_rows(b)[:1] or None)],
        })
    return rows


# ----------------------------------------------------------------------------- roster and source rows

def roster_slots():
    mm = {r["master_id"]: r for r in csv.DictReader((DATA / "nm-master-moves.csv").open(newline=""))}
    rv = {r["record"]: r for r in csv.DictReader((DATA / "nm-reversal-variants.csv").open(newline=""))}
    md = {r["record_index"]: r for r in csv.DictReader((DATA / "nm-move-data.csv").open(newline=""))}
    out = []
    for r in csv.DictReader((DATA / "nm-resolved-movesets.csv").open(newline="")):
        w, slot = int(r["wrestler_id"]), int(r["slot"])
        if w not in WRESTLERS or slot not in SLOTS:
            continue
        m = mm.get(r["master_id"], {})
        att = int(m["attacker_anim_file"]) if m.get("attacker_anim_file") else None
        rec_ = md.get(r["damage_record"], {})
        v = rv.get(r["damage_record"], {})
        out.append({"wrestler": WRESTLERS[w], "slot": slot, "master": int(r["master_id"]), "record": int(r["damage_record"]),
                    "record_name": rec_.get("name"), "attacker_file": att,
                    "receiver_file": int(m["receiver_anim_file"]) if m.get("receiver_anim_file") else None,
                    "attacker_path": pc.FILES.get(att), "flags": rec_.get("flags_set"), "reversible": v.get("reversible"),
                    "filled_by": r["filled_by"]})
    filled = {(e["wrestler"], e["slot"]) for e in out}
    empty = [{"wrestler": w, "slot": s} for w in WRESTLERS.values() for s in SLOTS if (w, s) not in filled]
    return {"slots": sorted(out, key=lambda e: (e["slot"], e["wrestler"])), "empty": empty}


def source_rows():
    st = {r["state_id"]: r for r in csv.DictReader((DATA / "nm-player-states.csv").open(newline=""))}
    sm = {r["slot"]: r for r in csv.DictReader((DATA / "nm-slot-map.csv").open(newline=""))}
    keep_st = ["21", "22", "48", "50", "58", "59", "60", "61", "81", "82", "85", "86", "89", "90", "110", "111", "112"]
    keep_sm = [str(s) for s in range(145, 155)]
    pick = ("label", "role", "accepts_input", "entered_from", "leaves_to", "timing_rule", "tag", "sample_animations", "notes")
    used_by = {}
    for fid, r in gt.engine_rows().items():
        for k in ("58", "59", "60", "61", "89", "90"):
            if f"state {k} " in r["used_by"] or r["used_by"].startswith(f"{k} "):
                used_by.setdefault(k, []).append(fid)
    return {"player_states": {k: {f: st[k][f] for f in pick if st.get(k, {}).get(f)} for k in keep_st},
            "slot_map": {k: {f: sm[k][f] for f in ("category", "states", "input", "conditions", "notes") if sm[k].get(f)}
                         for k in keep_sm},
            "engine_csv_rows_used_by_58_59_60_61_89_90": used_by}


# ----------------------------------------------------------------------------- apron lock-ups

def lockup_kinematics(rec):
    out = {}
    for name, lock, rel, apron, ring_ref, apron_ref in (("kind8", pc.KIND8, pc.KIND8_REL, "receiver", 12519, 11745),
                                                       ("kind4", pc.KIND4, pc.KIND4_REL, "actor", 12519, 11745)):
        p = rec[name]
        LA, LT, RA, RT = F(lock[0]), F(lock[1]), F(rel[0]), F(rel[1])
        a_root, a_yaw, r_root, r_yaw = pc.apron_anchor(p, apron)
        e = {"placement": list(p), "apron_member": apron,
             "loop_wrap_cm": [round(gt.max_joint_cm(LA[0], LA[-1]), 1), round(gt.max_joint_cm(LT[0], LT[-1]), 1)],
             "release_origin_cm": [pc.max_cm(LA[0], RA[0]), pc.max_cm(LT[0], RT[0])],
             "lockup_f0_vs_apron_stance_11745": {"actor": best_yaw(LA[0], F(11745)[0]), "receiver": best_yaw(LT[0], F(11745)[0])},
             "lockup_f0_vs_standing_11737": {"actor": best_yaw(LA[0], F(11737)[0]), "receiver": best_yaw(LT[0], F(11737)[0])},
             "pelvis_separation_f0_m": None}
        aw, tw = pc.pair_world(LA, LT, 0, 0, p, a_root, a_yaw)
        e["pelvis_separation_f0_m"] = round(float(np.hypot(aw[0, 0] - tw[0, 0], aw[0, 2] - tw[0, 2])), 3)
        # world pelvis paths at the anchor
        paths = {}
        for who, X, root, yaw in (("actor", RA, a_root, a_yaw), ("receiver", RT, r_root, r_yaw)):
            zs = [float(pc.world(X[f], root, yaw)[0][2]) for f in range(len(X))]
            paths[who] = {"pelvis_z_range_m": [round(min(zs), 3), round(max(zs), 3)], "pelvis_z_end_m": round(zs[-1], 3)}
        for who, X, root, yaw in (("actor", LA, a_root, a_yaw), ("receiver", LT, r_root, r_yaw)):
            zs = [float(pc.world(X[f], root, yaw)[0][2]) for f in range(len(X))]
            paths[who]["lockup_pelvis_z_range_m"] = [round(min(zs), 3), round(max(zs), 3)]
        e["world_pelvis_at_anchor"] = paths
        e["ring_member_root_z_m"] = round(float((a_root if apron == "receiver" else r_root)[1]), 3)
        # release end facing and handoffs
        ends = {}
        for who, X in (("actor", RA), ("receiver", RT)):
            on_apron = (who == apron)
            ref = apron_ref if on_apron else ring_ref
            yaw, cm = best_yaw(X[-1], F(ref)[0])
            alt = best_yaw(X[-1], F(ring_ref if on_apron else apron_ref)[0])
            ends[who] = {"surface": "apron" if on_apron else "ring", "reference": ref, "glb_end_facing_deg": yaw, "match_cm": cm,
                         "other_stance": {"reference": ring_ref if on_apron else apron_ref, "facing": alt[0], "cm": alt[1]}}
        e["release_end"] = ends
        if name == "kind4":
            B = F(12559)
            e["apron_actor_bridge_12559"] = {"release_end_vs_12559_f0": best_yaw(RA[-1], B[0]), "12559_end_vs_11745": best_yaw(B[-1], F(11745)[0]),
                                             "12559_csv": csv_row(12559)}
        hand = {}
        for h in H:
            ar, ay, rr, ry = a_root, a_yaw + h, r_root, r_yaw + h
            # rotate the whole arrangement about the world origin by h (rigid; identical numbers expected)
            ar = pc.rot_xz(a_root, h)
            rr = pc.rot_xz(r_root, h)
            row = {}
            for who, X, root, yaw in (("actor", RA, ar, ay), ("receiver", RT, rr, ry)):
                ref = apron_ref if who == apron else ring_ref
                turn = round(ends[who]["glb_end_facing_deg"] / 90.0) * 90.0 if abs(ends[who]["glb_end_facing_deg"]) > 45 else 0.0
                asis, reb, pop = pc.end_handoff(X, root, yaw, F(ref)[0], turn)
                row[who] = {"next": ref, "engine_turn_used": turn, "as_is_cm": asis, "rebased_cm": reb}
            # lock-up loop -> release (shared origin), at the loop point and the worst lock-up frame
            worst = [0.0, 0.0]
            for k in range(len(LA)):
                la, lt = pc.pair_world(LA, LT, k, k, p, ar, ay)
                ra, rt = pc.pair_world(RA, RT, 0, 0, p, ar, ay)
                worst = [max(worst[0], pc.max_cm(la, ra)), max(worst[1], pc.max_cm(lt, rt))]
            la, lt = pc.pair_world(LA, LT, 0, 0, p, ar, ay)
            ra, rt = pc.pair_world(RA, RT, 0, 0, p, ar, ay)
            row["lockup_to_release_cm"] = {"loop_point": [pc.max_cm(la, ra), pc.max_cm(lt, rt)], "worst_lockup_frame": worst}
            hand[str(int(h))] = row
        vals = {json.dumps(v, sort_keys=True) for v in hand.values()}
        e["handoffs"] = {"by_heading": hand, "identical_at_headings": len(vals) == 1}
        out[name] = e
    return out


def grab_entries():
    """Grab attempt clips relevant across the ropes: window frames, pelvis travel by the window (root motion) and
    the apron attempts' maximum hand reach (their window is UNVERIFIED: no CSV row)."""
    out = {}
    for fid in (11892, 11893, 11902, 11903):
        X = F(fid)
        reach = [float(max(X[f, gt.J("left-hand"), 2], X[f, gt.J("right-hand"), 2]) - X[f, 0, 2]) for f in range(len(X))]
        out[str(fid)] = {"samples": len(X), "pelvis_travel_m": r3(X[-1, 0] - X[0, 0]),
                         "pelvis_z_by_frame_m": [round(float(X[f, 0, 2] - X[0, 0, 2]), 3) for f in range(len(X))],
                         "max_hand_reach_frame": int(np.argmax(reach)), "max_hand_reach_m": round(max(reach), 3),
                         "f0_vs_apron_stance_11745": best_yaw(X[0], F(11745)[0]), "f0_vs_standing_11737": best_yaw(X[0], F(11737)[0])}
    return out


# ----------------------------------------------------------------------------- moves and counters

def classify_area(z):
    if z < pc.ROPE:
        return "ring"
    if pc.APRON_IN <= z <= pc.APRON_OUT:
        return "apron" if z < pc.SKIRT else "apron edge / floor"
    if z > pc.APRON_OUT:
        return "floor"
    return "rope line"


def pelvis_crossings(X, root, yaw, base=pc.MAT, plane=pc.ROPE):
    """Frames where the pelvis passes the rope plane (|z| = 2.30 on side 0) and its height above the mat there."""
    W = np.array([pc.world(X[f][:1], root, yaw, base)[0] for f in range(len(X))])
    out = []
    for f in range(1, len(W)):
        z0, z1 = W[f - 1, 2] - plane, W[f, 2] - plane
        if z0 == 0 or z0 * z1 < 0:
            t = 0.0 if z0 == z1 else z0 / (z0 - z1)
            h = W[f - 1, 1] + t * (W[f, 1] - W[f - 1, 1]) - pc.MAT
            out.append({"frame": round(f - 1 + t, 2), "direction": "out" if z1 > z0 else "in", "pelvis_height_above_mat_m": round(float(h), 3)})
    return out


def end_state(X, root, yaw, timing, base=pc.MAT):
    """Final world state of one member (joints) and its consistency with the record's location / end code."""
    last = pc.world(X[-1], root, yaw, base)
    pel = last[0]
    feet = [last[gt.J("left-foot")], last[gt.J("right-foot")]]
    low = float(last[:, 1].min())
    level = "floor" if low < 0.45 else "ring/apron level"
    code = timing["location_code"] if timing else None
    endc = timing["end_code"] if timing else None
    area = classify_area(abs(float(pel[2])))
    res = {"pelvis_world_m": r3(pel), "lowest_joint_y_m": round(low, 3), "level": level, "area": area,
           "feet_z_m": [round(float(f[2]), 3) for f in feet], "location_code": code, "end_code": endc}
    if code in SURFACE:
        sname, sy = SURFACE[code]
        nxt = LYING.get(endc) or NEXT_POSE.get(endc, 12519)
        if nxt == 12519 and sname == "apron":
            nxt = 11745      # standing idle on the apron (locomotion.ts standingIdleFile)
        N = F(nxt)
        res["next_pose"] = nxt
        shifted = X[-1].copy()
        shifted[:, 1] += base - sy          # draw the final pose relative to the new surface
        yaw_, cm_ = best_yaw(shifted, N[0])
        res["end_facing"] = {"next_pose": nxt, "glb_facing_deg": yaw_, "match_cm": cm_,
                             "engine_end_turn_deg": timing["engine_end_turn_deg"], "raw_csv_angle_deg": timing["end_angle_deg"],
                             "engine_sign_error_deg": round(abs(pc.ang(yaw_ - timing["engine_end_turn_deg"])), 1)}
        res["vertical_pop_cm"] = round(float((sy + N[0, 0, 1]) - pel[1]) * 100, 1)
        exp_area = {"ring": "ring", "floor": "floor", "apron": "apron"}.get(sname)
        res["code_surface"] = sname
        res["area_matches_code"] = (exp_area == area) or (sname == "floor" and area == "apron edge / floor")
    elif code == 0:
        res["code_surface"] = "unchanged"
    return res


def tm_ok(t):
    return bool(t) and t.get("end_code") is not None


def move_rows(rec):
    out = []
    for label, a, t, slots, kind, role in pc.APRON_MOVES:
        A, T = F(a), F(t)
        lp = rec[kind]
        mp = rec["moves"][label]
        a_root, a_yaw, r_root, r_yaw, starts = pc.move_anchor(kind, role, lp, mp)
        ta = [x for x in timing_rows(a) if x["role"] == "attacker"]
        tt = [x for x in timing_rows(t) if x["role"] == "receiver"]
        ta, tt = (ta[0] if ta else None), (tt[0] if tt else None)
        lock = pc.KIND8 if kind == "kind8" else pc.KIND4
        LA, LT = F(lock[0]), F(lock[1])
        if role == "move":
            hand = pc.lockup_to_move(LA, LT, lp, A, T, mp)
            jumps = {"actor_f0_cm": hand["actor_f0_cm"], "receiver_f0_cm": hand["receiver_f0_cm"],
                     "actor_worst_cm": hand["actor_worst_cm"], "receiver_worst_cm": hand["receiver_worst_cm"]}
        else:
            hand = pc.counter_handoff(LA, LT, lp, A, T, mp)
            jumps = {"defender_cm": hand["defender_cm"], "attacker_cm": hand["attacker_cm"], "attacker_pelvis_cm": hand["attacker_pelvis_cm"]}
        row = {"move": label, "actor": a, "target": t, "slots": slots, "lockup": kind, "role": role,
               "sandbox": label in pc.SANDBOX_MOVES, "placement": list(mp), "lockup_placement": list(lp),
               "actor_start": starts[0], "receiver_start": starts[1],
               "timing": {"actor": ta, "receiver": tt},
               "glb": {"actor": {"samples": len(A), "travel_m": r3(A[-1, 0] - A[0, 0]), "dy_m": round(float(A[-1, 0, 1] - A[0, 0, 1]), 3),
                                 "end_posture": gt.posture_label(gt.body_frame(A[-1]))},
                       "receiver": {"samples": len(T), "travel_m": r3(T[-1, 0] - T[0, 0]), "dy_m": round(float(T[-1, 0, 1] - T[0, 0, 1]), 3),
                                    "end_posture": gt.posture_label(gt.body_frame(T[-1]))}},
               "world_roots": {"actor": [r3(a_root), round(pc.ang(a_yaw), 1)], "receiver": [r3(r_root), round(pc.ang(r_yaw), 1)]},
               "end_state": {"actor": end_state(A, a_root, a_yaw, ta), "receiver": end_state(T, r_root, r_yaw, tt)},
               "handoff": jumps, "handoff_identical_at_headings": hand["identical_at_headings"]}
        row["pelvis_rope_crossings"] = {"actor": pelvis_crossings(A, a_root, a_yaw), "receiver": pelvis_crossings(T, r_root, r_yaw)}
        if tm_ok(ta) and ta["end_code"] == 0 or tm_ok(tt) and tt["end_code"] == 0:
            row["note"] = "end code 0: continuation / hold link (not a terminal pose); end-state pop not meaningful"
        out.append(row)
    return out


# ----------------------------------------------------------------------------- state 21 and state 112

def wall_crash_rows():
    run, I = F(11839), F(12005)
    entry = []
    for f in range(len(run)):
        entry.append({"run_frame": f, "as_is_cm": pc.max_cm(run[f], I[0]),
                      "pelvis_rebased_cm": pc.max_cm(gt.pelvis_relative(run[f]), gt.pelvis_relative(I[0])),
                      "best_yaw": best_yaw(I[0], run[f])})
    best = min(entry, key=lambda r: r["pelvis_rebased_cm"])
    chain = {}
    for name, nxt, end_ref in (("success 12005 -> 12004 -> 48", 12004, 12519), ("failure 12005 -> 12003 -> 50", 12003, 12556)):
        X = F(nxt)
        hand = {}
        for h in H:
            root0 = np.zeros(2)
            last_i = pc.world(I[-1], root0, h)
            body = root0 + pc.rot_xz(pc.travel_xz(I, len(I) - 1), h)
            first_asis = pc.world(X[0], body, h)
            off = np.array([X[0, 0, 0], 0.0, X[0, 0, 2]])
            first_reb = pc.world(X[0] - off, (last_i[0, 0], last_i[0, 2]), h)
            asis, reb, _ = pc.end_handoff(X, body, h, F(end_ref)[0], 0.0)
            hand[str(int(h))] = {"impact_to_next_as_is_cm": pc.max_cm(last_i, first_asis), "impact_to_next_rebased_cm": pc.max_cm(last_i, first_reb),
                                 "end_to_state_as_is_cm": asis, "end_to_state_rebased_cm": reb}
        vals = {json.dumps(v, sort_keys=True) for v in hand.values()}
        yaw, cm = best_yaw(X[-1], F(end_ref)[0])
        chain[name] = {"by_heading": hand, "identical_at_headings": len(vals) == 1, **hand["0"],
                       "end_facing_vs_next": {"reference": end_ref, "facing": yaw, "cm": cm},
                       "travel_m": r3(X[-1, 0] - X[0, 0])}
    return {"timing": {str(f): csv_row(f) for f in (12003, 12004, 12005, 12006, 12007)},
            "entry_from_run": {"best": best, "frame0": entry[0]}, "chain": chain,
            "impact_end_feet_ahead_of_pelvis_m": [round(float(I[-1, gt.J(j), 2] - I[-1, 0, 2]), 3) for j in ("left-foot", "right-foot")],
            "recovery_12004_travel_m": r3(F(12004)[-1, 0] - F(12004)[0, 0]),
            "failure_12003_min_pelvis_y_m": round(float(F(12003)[:, 0, 1].min()), 3)}


OVER_TOP = [12143, 12144, 12151, 12908, 12909, 12911, 12145, 12146, 12152, 13054, 13055, 13058, 13059, 12162, 12163, 12910]


def over_top_rows(bt=None):
    bt = bt or {}
    out = {}
    fall_ends = {}
    for fid in (12143, 12144, 12151, 12908, 12909, 12911):
        fall_ends[fid] = F(fid)[-1]
    for fid in OVER_TOP + [13056, 13057, 13060, 13061]:
        X = F(fid)
        row = csv_row(fid)
        e = {"engine_csv": row, "samples": len(X), "travel_m": r3(X[-1, 0] - X[0, 0]),
             "horizontal_travel_m": round(float(np.hypot(*(X[-1, 0] - X[0, 0])[[0, 2]])), 3),
             "pelvis_dy_m": round(float(X[-1, 0, 1] - X[0, 0, 1]), 3), "pelvis_y_max_m": round(float(X[:, 0, 1].max()), 3),
             "start_posture": gt.posture_label(gt.body_frame(X[0])), "end_posture": gt.posture_label(gt.body_frame(X[-1]))}
        if row:
            code = row["end_code"]
            nxt = LYING.get(code) or NEXT_POSE.get(code, 12519)
            refs = [nxt] + ([12558] if code == 4 else [])
            fac = []
            for ref in refs:
                yaw, cm = best_yaw(X[-1], F(ref)[0])
                fac.append({"reference": ref, "glb_end_facing_deg": yaw, "match_cm": cm,
                            "engine_turn_deg": row["engine_end_turn_deg"], "raw_csv_turn_deg": -row["engine_end_turn_deg"],
                            "engine_sign_error_deg": round(abs(pc.ang(yaw - row["engine_end_turn_deg"])), 1),
                            "raw_sign_error_deg": round(abs(pc.ang(yaw + row["engine_end_turn_deg"])), 1)})
            e["end_facing"] = fac
        b = bt.get(str(fid))
        if b and "start_sweep_ring" in b:
            yaw = b["world_yaw"]
            p0 = pc.rot_xz((X[0, 0, 0], X[0, 0, 2]), yaw)
            cr = {}
            for lab, z0 in (("at_pelvis_2.00", 2.00), ("at_clean_start", (b["start_sweep_ring"].get("clean_nearest_2.00") or {}).get("z0"))):
                if z0 is None:
                    continue
                root = np.array([-p0[0], z0 - p0[1]])
                cr[lab] = {"z0": z0, "crossings": pelvis_crossings(X, root, yaw)}
            e["pelvis_rope_crossings"] = cr
        if fid in (12162, 12163):
            e["frame0_vs_fall_ends"] = {str(k): best_yaw(X[0], v) for k, v in fall_ends.items()}
            e["frame0_vs_lying"] = {str(k): best_yaw(X[0], F(k)[0]) for k in (12877, 12878, 12886)}
        out[str(fid)] = e
    return out


# ----------------------------------------------------------------------------- handling-state inventory

def handling_inventory():
    """Frame 0 of every shared/unidentified GLB against the cornered references (24 stuck / 23 leaning / corner
    lock-up targets) and against the lock-up references, best yaw; list everything within 15 cm that is not itself a
    reference or an already identified corner/lock-up clip."""
    idx = {}
    for p in sorted(gt.ASSETS.rglob("*.glb")):
        rel = str(p.relative_to(gt.ASSETS))
        if rel.startswith(("shared/", "unidentified/")):
            idx[rel] = gt.header(p)["asset_animation_file"]
    corner_refs = [12056, 12057, 12050, 12058, 12147, 12148, 12149, 12150, 11914, 11918]
    lock_refs = [11905, 11906, 11909, 11910]
    known = set(corner_refs + lock_refs + [12051, 12052, 12059, 12060, 11913, 11915, 11916, 11917, 11919, 11920, 11907, 11908,
                                           11911, 11912, 11921, 11922, 11923, 11924, 11925, 11926, 11927, 11928, 11929, 11930,
                                           11933, 11934, 11937, 11938, 11939, 11940, 12438])
    R_c = {r: gt.pelvis_relative(F(r)[0]) for r in corner_refs}
    R_l = {r: gt.pelvis_relative(F(r)[0]) for r in lock_refs}
    rots = np.arange(-180.0, 180.0, 5.0)

    def fast(pose, refs):
        a = gt.pelvis_relative(pose)
        best = (None, 1e9, 0.0)
        for k, b in refs.items():
            for t in rots:
                d = gt.max_joint_cm(a, gt.roty(b, t))
                if d < best[1]:
                    best = (k, d, t)
        return best
    cands_c, cands_l, scanned = [], [], 0
    for rel, fid in idx.items():
        try:
            X = gt.decode(rel)["frames"]
        except Exception:  # noqa: BLE001
            continue
        scanned += 1
        if fid in known:
            continue
        c = fast(X[0], R_c)
        if c[1] <= 15.0:
            cands_c.append({"file": fid, "path": rel, "nearest_ref": c[0], "cm": round(c[1], 1), "yaw": c[2],
                            "engine_csv_used_by": (gt.engine_rows().get(fid) or {}).get("used_by")})
        lk = fast(X[0], R_l)
        trav = float(np.hypot(*(X[-1, 0] - X[0, 0])[[0, 2]]))
        if lk[1] <= 12.0:
            cands_l.append({"file": fid, "path": rel, "nearest_ref": lk[0], "cm": round(lk[1], 1), "yaw": lk[2],
                            "root_travel_m": round(trav, 3), "engine_csv_used_by": (gt.engine_rows().get(fid) or {}).get("used_by")})
    # carry records
    md = {r["record_index"]: r for r in csv.DictReader((DATA / "nm-move-data.csv").open(newline=""))}
    carry = []
    for r in md.values():
        if r["flags_hex"] and int(r["flags_hex"], 16) & 0x1800:
            carry.append({"record": int(r["record_index"]), "name": r["name"], "flags": r["flags_set"],
                          "attacker_file": int(r["attacker_anim_file"]), "receiver_file": int(r["receiver_anim_file"])})
    roster = []
    cs = {str(c["record"]) for c in carry}
    for r in csv.DictReader((DATA / "nm-resolved-movesets.csv").open(newline="")):
        if int(r["wrestler_id"]) in WRESTLERS and r["damage_record"] in cs:
            roster.append({"wrestler": WRESTLERS[int(r["wrestler_id"])], "slot": int(r["slot"]), "record": int(r["damage_record"]),
                           "name": md[r["damage_record"]]["name"]})
    loops = {}
    for main, cont in ((13475, 13477), (13476, 13478), (13829, 13831), (13830, 13832)):
        M, C = F(main), F(cont)
        loops[f"{main}->{cont}"] = {"continuation_f0_vs_main_f0": best_yaw(C[0], M[0]), "continuation_f0_vs_main_end": best_yaw(C[0], M[-1]),
                                    "main_f0_vs_front_lockup": best_yaw(M[0], F(11905 if main in (13475, 13829) else 11906)[0]),
                                    "continuation_wrap_cm": round(gt.max_joint_cm(C[0], C[-1]), 1),
                                    "continuation_travel_m": r3(C[-1, 0] - C[0, 0]), "main_travel_m": r3(M[-1, 0] - M[0, 0]),
                                    "timing": {"main": timing_rows(main), "continuation": timing_rows(cont)}}
    return {"scanned_shared_unidentified_glbs": scanned, "cornered_candidates_within_15cm": sorted(cands_c, key=lambda r: r["cm"]),
            "lockup_start_candidates_within_12cm": sorted(cands_l, key=lambda r: r["cm"]),
            "carry_records_flag_0x1800": carry, "carry_records_in_sandbox_movesets": roster, "carry_clip_structure": loops}


# ----------------------------------------------------------------------------- Blender condensation

def condense_blender(B):
    out = {"meta": B.get("meta")}
    if "apron_lockups" in B:
        A = B["apron_lockups"]
        out["apron_lockups"] = {"grid": A["grid"]}
        for k in ("kind8", "kind4"):
            e = A[k]
            line = sorted([r for r in e["rows"] if r["yaw"] == 180.0 and r["x"] == 0.0], key=lambda r: r["z"])
            out["apron_lockups"][k] = {
                "lockup_clean_band_x0_yaw180": e["lockup_clean_band_x0_yaw180"], "release_clean_band_x0_yaw180": e["release_clean_band_x0_yaw180"],
                "clean_band_by_line": e["clean_band_by_line"], "at_front_lockup_0.74": e["at_front_lockup_0.74"],
                "x0_yaw180_line": [{k2: r[k2] for k2 in ("z", "lockup_max_core", "lockup_core_frames", "lockup_grip_frames",
                                                          "release_max_core", "release_core_frames", "release_grip_frames")} for r in line],
                "placements_swept": len(e["rows"])}
    if "apron_grab" in B:
        out["apron_grab"] = {k: {kk: v for kk, v in e.items() if kk != "profile"} for k, e in B["apron_grab"].items()}
    if "apron_moves" in B:
        out["apron_moves"] = B["apron_moves"]
    if "apron_world" in B:
        out["apron_world"] = B["apron_world"]
    if "wall_crash" in B:
        out["wall_crash"] = B["wall_crash"]
    if "over_the_top" in B:
        ot = {}
        for k, e in B["over_the_top"].items():
            d = {kk: v for kk, v in e.items() if not kk.startswith("start_sweep")}
            s = e.get("start_sweep_ring")
            if s:
                d["start_sweep_ring"] = {kk: v for kk, v in s.items() if kk != "rows"}
                d["start_sweep_ring"]["rows_every_0.10"] = [r for r in s["rows"] if abs((r["z0"] * 100) % 10) < 1e-6]
            b = e.get("start_sweep_barricade")
            if b:
                d["start_sweep_barricade"] = {"clean_z0": b["clean_z0"], "best": b["best"]}
            ot[k] = d
        out["over_the_top"] = ot
    if "apron_corner" in B:
        out["apron_corner"] = B["apron_corner"]
    if "handling" in B:
        out["handling"] = B["handling"]
    if "recommended_eval" in B:
        out["recommended_eval"] = B["recommended_eval"]
    return out


# ----------------------------------------------------------------------------- main

CONVENTIONS = {
    "units": "placements in metres (actor-local), contact distances in game units (1 unit = 1 cm)",
    "axes": "+Y up; a clip starts facing +Z; rotate(v, yaw) right-handed about +Y; bearing = atan2(x, z)",
    "placement": "receiver root relative to the actor root in actor-local metres plus a yaw (PairedMoves.prepare); y comes from the members' surfaces",
    "engine_end_turn": "engine CSV: -end_turn_units * 360 / 4096; move CSV: 360 - a (a >= 180) else -a (cc155344, src/data/combat/timing.ts)",
    "world": "ring side 0 (+Z): ropes z = 2.30 (band 0-1.30 m above the mat), apron 2.35-2.95 (1D track 2.65, tangential limit 1.78, box +-2.08), skirt 2.80, post (2.80, 2.80), floor y = 0, ring/apron y = 0.90; ring wall-sphere limit 2.00",
    "anchor": "apron member on the track (0, 2.65) facing the ring (yaw 180); the ring member is derived from the placement",
    "handoffs": "as-is = next clip frame 0 at the body root (AnimationPlayer); re-based = next frame-0 pelvis on the previous final pelvis (continueWith); headings 0/90/180/275",
    "bvh_sets": "core = pelvis, lower-abdomen, upper-body, neck, head, upper legs on both bodies; grip = arm faces x other torso; hand = actor hand/forearm faces x any receiver face",
}


def main():
    args = sys.argv[1:]
    B = None
    if "--blender" in args:
        B = json.loads(Path(args[args.index("--blender") + 1]).read_text())
    prev = json.loads(OUT.read_text()) if OUT.exists() else {}
    blender = condense_blender(B) if B else prev.get("blender")
    if not blender:
        raise SystemExit("run with --blender <study.json> the first time")
    rec = recommend.choose({"apron_lockups": B["apron_lockups"], "apron_moves": B["apron_moves"]}) if B else prev["recommended"]
    rec = {k: (list(v) if isinstance(v, tuple) else v) for k, v in rec.items() if k != "rules"}
    rec["moves"] = {k: list(v) for k, v in rec["moves"].items()}
    a = {
        "packet": "Package J - apron lock-ups 145-152, whip wall crash 21, over the top rope 112, apron corner and handling states",
        "review_date": "2026-11-27", "base_commit": "c4f69366",
        "tools": {"blender": (blender.get("meta") or {}).get("blender"), "decoder": "glb_tools.decode (clips.ts forward kinematics)"},
        "conventions": CONVENTIONS,
        "recommended": rec,
        "inventory": inventory(),
        "equality": equality(),
        "roster": roster_slots(),
        "source_rows": source_rows(),
        "lockups": lockup_kinematics({"kind8": tuple(rec["kind8"]), "kind4": tuple(rec["kind4"])}),
        "grab_attempts": grab_entries(),
        "moves": move_rows({"kind8": tuple(rec["kind8"]), "kind4": tuple(rec["kind4"]), "moves": {k: tuple(v) for k, v in rec["moves"].items()}}),
        "wall_crash_21": wall_crash_rows(),
        "over_the_top_112": over_top_rows(blender.get("over_the_top", {})),
        "handling_inventory": handling_inventory(),
        "blender": blender,
    }
    bad = [e["file"] for e in a["inventory"] if not e["embedded_id_ok"] or not e["time_step_ok"]]
    a["identity_summary"] = {"glbs": len(a["inventory"]), "embedded_id_mismatches": bad,
                             "untimed": [e["file"] for e in a["inventory"] if e["timing_status"].startswith("UNVERIFIED")]}
    OUT.write_text(json.dumps(a, indent=1) + "\n")
    import manifest
    MANIFEST.write_text(json.dumps(manifest.build(a), indent=1) + "\n")
    print(f"wrote {OUT.relative_to(gt.REPO)} and {MANIFEST.relative_to(gt.REPO)}")


if __name__ == "__main__":
    main()
