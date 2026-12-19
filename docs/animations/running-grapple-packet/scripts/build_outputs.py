"""Writes the running-grapple packet's analysis.json from the work directory.

    python3 -I -B build_outputs.py <work_dir> <packet_dir>

Reads facts.json, measure.json, placements.json, track.out.json, verify.out.json, engine.json and replays.json.
Sections: `confirmed` = read from sources (GLBs, catalog, CSVs, HEAD code) with no inference; `measured` = numbers this
packet computed (decoder, Blender importer and BVH, engine probe, replays); `proposed_data` = the VPG-design rows a
later phase would write (placements carry `status` "likely" or "hypothesis", never `raw`); `untraced_or_deferred` =
what no source here settles. Every number is rounded; the file carries no run time or checkout path.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rg_common as c  # noqa: E402
import numpy as np  # noqa: E402
from measure import grab_contact  # noqa: E402

SNAP_M = 0.45   # CT-D2 snap bound (horizontal)


def connect_range(start: int, window: list[int], actor: int, receiver: int, t, yaw: float) -> dict:
    """Grab-window samples x target distances D (cm, pelvis ahead of the runner's pelvis, target on the heading line facing
    as the placement says) where the VPG grab test passes and the receiver snap to the proposed placement is <= 45 cm."""
    stance = c.P(c.STANCE, 0)
    s0 = c.rot_y(stance[c.PELVIS] * np.array([1, 0, 1]), yaw)
    A0, R0 = c.P(actor, 0), c.P(receiver, 0)
    out, union = {}, set()
    for k in window:
        S = c.P(start, k)
        root = np.array([S[0, 0] - A0[0, 0], 0.0, S[0, 2] - A0[0, 2]])
        placed = c.place(R0, root + np.asarray(t, float), yaw)[c.PELVIS]
        ok, snaps = [], []
        for d in range(0, 201):
            tgt = c.place(stance, np.array([0.0, 0.0, S[c.PELVIS, 2] + d / 100.0]) - s0, yaw)
            if not grab_contact(S, tgt):
                continue
            snap = c.horiz(tgt[c.PELVIS] - placed)
            if snap <= SNAP_M:
                ok.append(d)
                snaps.append(snap)
        out[str(k)] = {"d_cm": [ok[0], ok[-1]] if ok else None, "count": len(ok),
                       "snap_cm_min": round(min(snaps) * 100, 1) if snaps else None}
        union |= set(ok)
    return {"by_window_sample": out, "union_d_cm": [min(union), max(union)] if union else None, "union_count": len(union)}


def track_summary(frames: list) -> dict:
    F = np.array(frames, float)
    core = F[:, 0] + F[:, 1]
    near = np.minimum(F[:, 3], F[:, 4])
    k = max(2, int(round(len(F) * 0.4)))
    return {"frames": len(F), "frames_with_core": int((core > 0).sum()), "core_mean": round(float(core.mean()), 1),
            "core_max": int(core.max()), "other_mean": round(float(F[:, 2].mean()), 1),
            "nearer_hand_cm_f0": round(float(near[0]), 1), "nearer_hand_cm_first_40pct_mean": round(float(near[:k].mean()), 1),
            "nearer_hand_cm_max": round(float(near.max()), 1)}


def verify_summary(v: dict) -> dict:
    worst, frames_ok, n = 0.0, True, 0
    for f in v["files"]:
        P = c.P(f["file"])
        B = np.array([pts for _, pts in f["poses"]], float)
        worst = max(worst, float(np.abs(B - P).max()) * 100)
        frames_ok &= f["frame_range"] == [0.0, float(len(P) - 1)] and f["bones"] == 19 and not f["missing_joints"]
        n += len(f["poses"])
    return {"blender": v["blender"].split(" (")[0], "glbs": len(v["files"]), "samples": n, "fps": 30,
            "max_joint_deviation_cm": round(worst, 4), "frame_ranges_and_bones_ok": bool(frames_ok)}


def kib(files) -> int:
    return int(round(sum((c.ANIM / c.glb_index()[f]).stat().st_size for f in files) / 1024))


def main() -> None:
    work, pkt = Path(sys.argv[1]), Path(sys.argv[2])
    facts, measure, placed = (c.read_json(work / n) for n in ("facts.json", "measure.json", "placements.json"))
    engine, replays = c.read_json(work / "engine.json"), c.read_json(work / "replays.json")
    track = {j["id"]: j["frames"] for j in c.read_json(work / "track.out.json")["jobs"]}
    rows = {r["record"]: r for r in placed["rows"]}

    # ------------------------------------------------------------------ confirmed
    attempt_file = facts["files"][str(c.ATTEMPT_FILE)]
    same_as_attempt = sorted(int(f) for f, v in facts["files"].items() if v["content"] == attempt_file["content"] and int(f) != c.ATTEMPT_FILE)
    families = []
    for fam in facts["families"]:
        rec = lambda m: {k: m[k] for k in ("master", "record", "key", "actor", "receiver_field", "flags_hex", "base_damage", "own_spirit_gain",
                                             "their_spirit_change", "attack_with_joint", "connect_points", "attack_to_joint", "reversible",
                                             "link_slot")} | {"timing": m["timing"]}
        families.append({"master": fam["master"], "name": fam["name"], "side": fam["side"], "slot": fam["slot"], "category": fam["category"],
                         "start": rec(fam["start"]), "connect": rec(fam["connect"]), "alternate": rec(fam["alternate"]),
                         "moves_json": fam["moves_json"]})
    confirmed = {
        "census": facts["census"] | {"running_grapple_glbs": facts["running_files"], "embedded_ids_agree": facts["all_ids_agree"],
                                     "unique_contents": facts["unique_contents"],
                                     "catalog_identical_to_matches_content": facts["catalog_identical_to_matches_content"]},
        "identity_groups": facts["identity_groups"],
        "attempt_11904": {"path": c.glb_index()[c.ATTEMPT_FILE], "embedded": {k: attempt_file[k] for k in ("embedded", "ids_agree", "decoded_samples", "catalog_samples", "catalog_played_half_frames", "catalog_identical_to")},
                          "same_content_start_files": same_as_attempt,
                          "engine_csv_row": facts["engine_csv_rows"].get(str(c.ATTEMPT_FILE)),
                          "file_map": facts["file_map"].get(str(c.ATTEMPT_FILE)), "src_mentions": facts["head_code"]["src_mentions_11904"],
                          "runtime_identity_gap": engine["moves"]["attempt_11904"]},
        "families": families,
        "roster": facts["roster"], "playable_giants": facts["playable_giants"], "playable_slot90_to_91": facts["playable_slot90_to_91"],
        "slot_rows": facts["slots"], "state_rows": facts["states"], "movement_run": facts["movement_run"],
        "head_code": facts["head_code"], "doc_refs": facts["doc_refs"],
    }

    # ------------------------------------------------------------------ measured
    attempts = {}
    for fid, a in measure["attempts"].items():
        attempts[fid] = {k: v for k, v in a.items() if k != "per_sample"} | {
            "pelvis_cm_by_sample": [s["pelvis_cm"] for s in a["per_sample"]],
            "speed_cm_per_update_by_sample": [s["speed_cm_per_update"] for s in a["per_sample"]],
            "hands_at_window": [{k: s[k] for k in s if k.endswith("_cm") and "hand" in k or k.endswith("radius_cm")} | {"sample": s["sample"]}
                                for s in a["per_sample"] if a["window"][0] <= s["sample"] <= a["window"][1]]}
    pairs = []
    mp = {p["record"]: p for p in measure["pairs"]}
    groups = {}
    for key, g in placed["by_content"].items():
        p0 = mp[int(g["members"][0].split(":")[0])]
        rng = connect_range(p0["start"], p0["window"], p0["actor"], p0["receiver"], g["translation_m"], g["yaw_degrees"])
        groups[key] = {k: g[k] for k in ("members", "translation_m", "yaw_degrees", "line_x_m", "fit", "tests", "d_band_within_0_5_score_m",
                                         "opposite_facing_line", "coarse_off_line_side", "coarse_off_line_opposite", "assumed_catalog",
                                         "proxy_free_fit", "ring", "line_side_every_4cm", "line_opposite_every_4cm")} | {
            "track_at_proposed": track_summary(track[key]),
            "track_at_assumed_catalog": track_summary(track[f"assumed {p0['actor']}/{p0['receiver']}"]),
            "connect_range": rng}
    for p in measure["pairs"]:
        r = rows[p["record"]]
        pairs.append({k: p[k] for k in ("family", "name", "side", "slot", "role", "record", "master", "key", "actor", "receiver", "actor_path",
                                        "receiver_path", "content_key", "placement_key", "start", "window", "opposite_side_yaw", "line_x_m", "samples",
                                        "receiver_f0_vs_stance_after_turn", "receiver_f0_vs_run", "actor_f0_vs_run", "actor_f0_vs_stance_pose_cm",
                                        "connect_seam", "ends", "root_travel_cm")} | {"status": r["proposed"]["status"], "status_failures": r["status_failures"]})
    opts = {}
    for name, o in engine["preload"]["options"].items():
        opts[name] = {k: v for k, v in o.items() if k != "worst_directed_pair"} | {
            "added_kib": kib(o["added_files"]),
            "worst_directed_pair": {k: v for k, v in o["worst_directed_pair"].items() if k != "files"} | {"kib": kib(o["worst_directed_pair"]["files"])}}
    block = measure["block_107"]
    measured = {
        "blender_importer_crosscheck": verify_summary(c.read_json(work / "verify.out.json")),
        "attempts": attempts, "attempt_content_of_start": measure["attempt_content_of_start"],
        "attempt_file_by_content": measure["attempt_file_by_content"], "run_cycles": measure["run_cycles"],
        "pairs": pairs, "placement_groups": groups,
        "proxy_line_fits_by_content": {u["key"]: {k: u[k] for k in ("actor", "receiver", "members", "line_180", "line_0", "free")} for u in measure["unique_pairs"]},
        "block_107": block,
        "engine_probe": {"ring": engine["ring"], "runner_a_press_today": engine["runner"],
                         "slots_104_105": [{k: r.get(k) for k in ("wrestler", "slot", "master", "record", "key", "name", "worksOnGiant", "reversible")} |
                                           {"start_file": (r.get("start") or {}).get("file"), "connect_files": [((r.get("connect") or {}).get(x) or {}).get("file") for x in ("actor", "receiver")],
                                            "alternate_files": [((r.get("alternate") or {}).get(x) or {}).get("file") for x in ("actor", "receiver")],
                                            "file_gaps": sorted({g for x in ("start",) for g in [((r.get(x) or {}).get("gap"))] if g} |
                                                                {((r.get(m) or {}).get(x) or {}).get("gap") for m in ("connect", "alternate") for x in ("actor", "receiver")} - {None}),
                                            "receiver_placement_status": (((r.get("connect") or {}).get("receiver") or {}).get("placement") or {}).get("status")}
                                           for r in engine["moves"]["rows"]],
                         "preload": {k: v for k, v in engine["preload"].items() if k != "options"} | {"options": opts}},
        "replays": replays,
    }

    # ------------------------------------------------------------------ proposed
    placements = [{"file": r["receiver"], "path": r["receiver_path"], "record": r["record"], "master": r["master"], "family": r["family"],
                   "name": r["name"], "role": r["role"], "slot": r["slot"], "actor_file": r["actor"], "placement": r["proposed"]}
                  for r in placed["rows"]]
    t575 = c.timing_of(575, "attacker")
    proposed = {
        "placements": placements,
        "attempt_file_11904": {"file_map_identity": c.glb_index()[c.ATTEMPT_FILE],
                               "timing_fallback": {"length": t575["length"], "endCode": t575["end_code"], "endTurn": t575["end_turn"],
                                                   "windowBegin": t575["t3"], "windowEnd": t575["t4"],
                                                   "source": "the start-record row of every identical-content start file (record 575 and 13 more)"},
                               "runtime_use": "none required: each family plays its own --K start file, 14 of which are content-identical to 11904"},
        "grab": {"window": "start record t3..t4 (20-21; 15-16 Neck Breaker / Bulldog; 19-20 Rock Spinning DDT / Face Crushers)",
                 "contact": "frontLockup.ts grabContacts geometry (hand radius BODY_RADIUS * 0.8 + reach / 2, pelvis gap <= 96 cm, aim <= 80 deg)",
                 "snap_bound_m": SNAP_M, "facing": "slot 104 when the target faces the runner (|aim + 180 - target yaw| <= 90), 105 otherwise"},
        "miss": {"after_clip": "the start clip plays to its end (end code 1, turn 0 or 20) then 48 -> 1", "rows": "start-record timing"},
    }
    untraced = [
        "States 160/161 (handlers 0x80129f04 / 0x8012a034) are untraced: whether the original snaps the receiver, and when.",
        "The original placement of running-grapple pairs: the catalog's [0, 0, 0] / 0 is an assumption (raw 0/0); no source table holds it.",
        "The -2A selector: no traced code chooses master + 4; the opposite-facing reading rests on clip content and mesh fits only.",
        "11904's own engine timing row (absent from the engine CSV like 11892/11893/11902/11903).",
        "Running attempts at a cornered opponent (108 / 130) and at an apron opponent (145) are named in the slot map but not measured here.",
        "The 107 block of a running attempt beyond the slot-90 sentence (0x801269DC): the attempt's own outcome and timing.",
        "Giant handling: every running record has works_on_a_giant, so the 0x1000 substitution (grapples.ts:483) never fires; whether the original "
        "plays something else for a giant is untraced.",
    ]
    data = {"packet": "running-grapple-packet", "base": facts["base"],
            "conventions": {"units": "metres, +Y up, clips face +Z, 30 updates per second",
                            "placement": "receiver root = actor root + rotate(translation_m, actorYaw), facing actorYaw + yaw_degrees",
                            "csv_end_angle": "engine endTurn = csv >= 180 ? 360 - csv : -csv"},
            "placement_rule": placed["rule"],
            "confirmed": confirmed, "measured": measured, "proposed_data": proposed, "untraced_or_deferred": untraced}
    c.write_json(pkt / "analysis.json", c.r(data, 3))
    likely = sum(1 for p in placements if p["placement"]["status"] == "likely")
    print(f"analysis.json: {len(placements)} proposed placements ({likely} likely), {len(groups)} placement groups")


if __name__ == "__main__":
    main()
