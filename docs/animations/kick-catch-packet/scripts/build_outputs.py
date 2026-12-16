"""Writes the kick-catch packet's analysis.json from the work directory (deterministic: no times, no work paths).

    python3 -I build_outputs.py <work_dir> <analysis.json>

Inputs: facts.json, scan.json, measure.json, fit_coarse.json, overlap_validate.json, overlap_moves.json, the
layout_<sheet>.json files and the repository sources named in SOURCE_ANCHORS (line numbers are looked up, so the
packet stays correct while the files are unchanged and fails loudly when an anchor disappears).
"""
from __future__ import annotations

import math
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import kc_common as kc  # noqa: E402

LEAVE_ENTER_CM = 5.0
SHEETS = {"catch_pair": "catch_pair.jpg", "catch_placement": "catch_placement.jpg", "kick_entry": "kick_entry.jpg",
          "followup_starts": "followup_starts.jpg", "followup_overlap": "followup_overlap.jpg", "record170": "record170.jpg"}
SOURCE_ANCHORS = [
    ("src/game/combat/strikeCounters.ts", r'\[\[105,"catching a kick"\],\[106,"kick caught"\]\]', "105/106 state definitions"),
    ("src/game/combat/strikeCounters.ts", r"w\.frame=w\.body\.animation\.frame", "105/106 enter freezes the contact pose"),
    ("src/game/combat/strikeCounters.ts", r'options\.afterUpdate\(w,m,"shared"\)', "105/106 update uses the shared pair boundary"),
    ("src/game/combat/strikeCounters.ts", r'match\.pair\("counter",defender,105,attacker,106\)', "catch pair: defender 105, attacker 106"),
    ("src/game/combat/strikeCounters.ts", r"kickCatchLimit\(this\.options\.special\(attacker\)\)", "catch clock limit"),
    ("src/game/combat/strikeCounters.ts", r"answer\.immediateSlot===185", "Special! catch goes straight to 185"),
    ("src/game/combat/strikeCounters.ts", r"if\(this\.options\.special\(w\)\)", "catcher in Special! -> 185 on his turn"),
    ("src/game/combat/strikeCounters.ts", r"const slot=a\?183:184", "A wins over B"),
    ("src/game/combat/strikeCounters.ts", r"\+\+caught\.age>=caught\.limit", "timeout -> kicker's own 182"),
    ("src/game/combat/strikeCounters.ts", r"this\.moves\.start\(owner,slot,actor,receiver,match,100,101,pair\)", "follow-up re-uses the pair as 100/101"),
    ("src/game/combat/guardRules.ts", r"export function kickCatchLimit", "90 / 30 update window"),
    ("src/game/combat/pairedMoves.ts", r"const placement=this\.options\.placement\(move\.master\.receiverFile\)", "receiver placement lookup"),
    ("src/game/combat/pairedMoves.ts", r'const blendEntry=existing\?\.kind==="testOfStrength"', "blendEntry is only set for Test of Strength"),
    ("src/game/combat/pairedMoves.ts", r"if\(!move\.blendEntry\)w\.body!\.commitPose\(true\)", "unblended snap at follow-up start"),
    ("src/game/combat/locomotion.ts", r"const SHARED_BOUNDARY_STATES", "100/101/105/106 already use the paired boundary"),
    ("src/game/combat/locomotion.ts", r"private pairedBoundary\(", "shared pair wall/rope solver"),
    ("src/game/combat/frontLockup.ts", r"export function clampLockupTravel\(", "endpoint pre-clamp used by lock-ups"),
    ("src/game/combat/transitions.ts", r"export function inTransition\(", "transition-protected states (no 100/101/105/106)"),
    ("src/data/combat/strikeClips.ts", r"export const strikeCounterSlots", "slots 180-185 already preloaded"),
    ("src/data/combat/strikeClips.ts", r"const sharedFiles=", "shared files preloaded for strike previews"),
    ("src/data/combat/animations.ts", r"const lockupFallbacks", "UNVERIFIED fallback timing maps"),
    ("src/data/combat/animations.ts", r"export function clipGap\(", "identity / timing gate"),
    ("src/ui/combat/matchBootstrap.ts", r"lacks paired placement", "missing placement throws at follow-up start"),
]


def anchors() -> list[dict]:
    out = []
    for rel, pattern, why in SOURCE_ANCHORS:
        lines = (kc.REPO / rel).read_text().splitlines()
        hits = [i + 1 for i, line in enumerate(lines) if re.search(pattern, line)]
        if not hits:
            raise SystemExit(f"source anchor missing: {rel} /{pattern}/")
        out.append({"file": rel, "line": hits[0], "what": why, "text": lines[hits[0] - 1].strip()[:200]})
    return out


def quat_y(deg: float) -> list[float]:
    h = math.radians(deg) / 2
    return [0, round(math.sin(h), 6), 0, round(math.cos(h), 6)]


def scan_summary(scan: dict) -> dict:
    keep = ("glbs_scanned", "failures", "decoder_check_max_abs_m", "with_asset_file", "distinct_asset_files",
            "glbs_without_asset_file", "anim_extras_disagree", "embedded_11888", "embedded_11889", "glbs_sharing_catch_hash",
            "distinct_sample_hashes", "thresholds_cm", "ref_samples")
    out = {k: scan[k] for k in keep}
    for key, field in (("clips_leaving_catch", "start_vs_catch_final_cm"), ("clips_entering_catch", "end_vs_catch_first_cm")):
        rows = scan[key]
        out[key] = {
            "counts_by_threshold_cm": {str(th): {role: sum(1 for r in rows if r["role"] == role and r[field] <= th)
                                                 for role in ("catcher", "kicker")} for th in (2.5, 5.0, 10.0, 15.0)},
            f"within_{LEAVE_ENTER_CM:g}_cm": [r for r in rows if r[field] <= LEAVE_ENTER_CM]}
    out["nearest_top5"] = {k: v[:5] for k, v in scan["nearest"].items()}
    out["pose_matches_count"] = len(scan["pose_matches"])
    out["neighbour_files"] = scan["neighbour_files"]
    return out


def overlap_summary(validate: dict, moves: dict, followups: dict) -> dict:
    catch = []
    starts = {}
    for t in validate["tiles"]:
        if t["tile"].startswith("catch_s"):
            catch.append({"sample": int(t["tile"][7:]), "grip_tri_pairs": t["by_category"]["grip"],
                          "grip_hand_tri_pairs": t["grip_hand_tri_pairs"], "torso": t["by_category"]["torso"],
                          "other": t["by_category"]["other"], "kicker_leg_to_catcher_grip_cm": t["kicker_leg_to_catcher_grip_cm"],
                          "lowest_vertex_cm": t["lowest_cm"]})
        else:
            _, mid, label = t["tile"].split("_")
            starts.setdefault(mid, {})[label] = {"by_category": t["by_category"], "grip_hand_tri_pairs": t["grip_hand_tri_pairs"],
                                                 "kicker_leg_to_catcher_grip_cm": t["kicker_leg_to_catcher_grip_cm"],
                                                 "top_joint_pairs": t["by_joint_pair"]}
    whole = {}
    for t in moves["tiles"]:
        mid, label, s = t["tile"].split("__")
        w = whole.setdefault(mid, {}).setdefault(label, {"samples": 0, "torso_samples": 0, "max_torso": 0, "max_torso_sample": None,
                                                         "max_total": 0, "per_sample_total": []})
        w["samples"] += 1
        tor = t["by_category"]["torso"]
        w["per_sample_total"].append([int(s), t["overlap_tri_pairs"], tor])
        if tor:
            w["torso_samples"] += 1
        if tor > w["max_torso"]:
            w["max_torso"], w["max_torso_sample"] = tor, int(s)
        w["max_total"] = max(w["max_total"], t["overlap_tri_pairs"])
    both = [c for c in catch if c["grip_hand_tri_pairs"]["left"] and c["grip_hand_tri_pairs"]["right"]]
    return {"catch_pair_at_recommended": {"samples": len(catch), "grip_only": sum(1 for c in catch if c["torso"] == 0 and c["other"] == 0),
                                          "both_hands": len(both), "per_sample": catch},
            "followup_start": starts, "followup_whole_move": whole,
            "categories": "grip = catcher hand/fingers/forearm/upper-arm vs kicker right shin/foot; torso = pelvis/abdomen/"
                          "chest/neck/head vs the same; other = anything else (BVH triangle-pair intersections, not distances)"}


def followup_table(m: dict, ov: dict, facts: dict) -> list[dict]:
    used23 = {}
    for p in facts["playable"]:
        for s in kc.FOLLOW_SLOTS:
            used23.setdefault(str(p["slots"][str(s)]), set()).add(p["id"])
    rows = []
    for mid, f in sorted(m["followups"].items(), key=lambda kv: int(kv[0])):
        wc = f.get("with_catalog_placement")
        whole = ov["followup_whole_move"].get(mid, {})
        fam_torso = whole.get("family", {})
        proposal = "family placement (KC-D4)"
        if fam_torso.get("max_torso", 0):
            proposal += f"; review torso intersection {fam_torso['max_torso']} tri pairs at s{fam_torso['max_torso_sample']}"
        rows.append({"master": int(mid), "record": f["record"], "name": kc.display_name(f["name"], f["actor_glb"]), "slots": f["slots"],
                     "files": [f["actor_file"], f["receiver_file"]], "moved_member": f["moved_member"],
                     "used_by_playable": sorted(used23.get(mid, [])),
                     "catalog_placement": f["catalog_placement"], "family_placement": f["family_placement"],
                     "continuity_placement": f["continuity_placement"],
                     "posture_seam_cm_s14": [f["posture_seam_cm"]["catcher_s14"], f["posture_seam_cm"]["kicker_s14"]],
                     "posture_seam_cm_worst_loop": [f["posture_seam_cm"]["catcher_worst_loop"], f["posture_seam_cm"]["kicker_worst_loop"]],
                     "moved_world_seam_cm_s14": None if wc is None else wc["moved_world_seam_cm_s14"],
                     "moved_root_jump_cm": None if wc is None else wc["moved_root_jump_cm"],
                     "moved_yaw_jump_deg": None if wc is None else wc["moved_yaw_jump_deg"],
                     "family_moved_world_seam_cm_s14": f["with_family_placement"]["moved_world_seam_cm_s14"],
                     "family_moved_world_seam_cm_worst_loop": f["with_family_placement"]["moved_world_seam_cm_worst_loop"],
                     "anchored_member": f["anchored_member"], "anchored_world_seam_cm_s14": f["anchored_world_seam_cm_s14"],
                     "start_overlap": ov["followup_start"].get(mid),
                     "whole_move_torso": {k: {"max": v["max_torso"], "at_sample": v["max_torso_sample"], "samples": v["torso_samples"]}
                                          for k, v in whole.items()},
                     "proposal": proposal})
    return rows


def placement_json(t, yaw, status="hypothesis") -> dict:
    return {"translation_m": t, "yaw_degrees": yaw, "rotation_xyzw": quat_y(yaw), "status": status}


def proposed_data(m: dict) -> dict:
    rec = m["fit"]["recommended"]
    by_file = kc.catalog_by_file()
    receivers = []
    for mid, f in sorted(m["followups"].items(), key=lambda kv: int(kv[0])):
        cat = by_file[f["receiver_file"]]
        fp = f["family_placement"]
        receivers.append({"master": int(mid), "receiver_file": f["receiver_file"], "id": cat["id"], "path": cat["path"],
                          "current": cat.get("placement"), "family": placement_json(fp["t"], fp["yaw"])})
    fallback = {str(fid): {"length": m["clips"][str(fid)]["played_half_frames"], "endCode": 0, "endTurn": 0} for fid in (kc.CATCHER_FILE, kc.KICKER_FILE)}
    return {
        "animation_file_map_entries": [{"file": kc.CATCHER_FILE, "clipId": "catching-a-kick"},
                                       {"file": kc.KICKER_FILE, "clipId": "kick-caught-by-the-actor"}],
        "catalog_entries": {
            "catching-a-kick": {"role": "actor", "pair": {"target_id": "kick-caught-by-the-actor",
                                                          "target_path": kc.CATCH_PATHS[kc.KICKER_FILE]}},
            "kick-caught-by-the-actor": {"role": "target", "pair": {"actor_id": "catching-a-kick", "actor_path": kc.CATCH_PATHS[kc.CATCHER_FILE]},
                                         "placement": placement_json(rec["t"], rec["yaw"])}},
        "timing_fallback": fallback,
        "followup_receiver_placements_kc_d4_option_a": receivers,
        "hold_continuation_placements_kc_d4_option_a": [
            {"master": c["master"], "continuation_record": c["continuation_record"], "receiver_file": c["files"][1], "id": c["ids"][1],
             "current": c["catalog_placement"], "family": placement_json(c["family_placement"]["t"], c["family_placement"]["yaw"]),
             "seam_cm": [c["actor_end_to_start_cm"], c["receiver_end_to_start_cm"]]}
            for c in m["hold_continuations"] if c.get("files")],
        "note": "No timing row exists; length = GLB played half-frames, end code 0 (stay), no end turn. UNVERIFIED.",
    }


def main():
    w, dest = Path(sys.argv[1]), Path(sys.argv[2])
    facts, scan, m = (kc.read_json(w / n) for n in ("facts.json", "scan.json", "measure.json"))
    validate, moves = kc.read_json(w / "overlap_validate.json"), kc.read_json(w / "overlap_moves.json")
    ov = overlap_summary(validate, moves, m["followups"])
    audit = m["audit"]
    sheets = {}
    for key, jpg in SHEETS.items():
        lay = kc.read_json(w / f"layout_{key}.json")
        sheets[jpg] = {"title": lay["title"], "legend": lay["legend"], "rows": [r["note"] for r in lay["rows"]]}
    out = {
        "packet": "kick-catch-packet",
        "blender": validate["blender"],
        "conventions": "metres, +Y up, clips face +Z; placement (t, yaw) puts the receiver at actor + rotate(t, actorYaw) "
                       "facing actorYaw + yaw (MOVE-SYSTEM §6.2). Catcher = state 105 = catch actor 11888; kicker = state "
                       "106 = catch receiver 11889. cm values are joint distances unless named otherwise.",
        "identity": {"glbs": facts["glbs"], "neighbour_files": facts["neighbour_files"], "states": facts["states"],
                     "slot_map": facts["slot_map"], "catch_named_timing_rows": facts["catch_named_timing_rows"]},
        "scan": scan_summary(scan),
        "clips": m["clips"],
        "record170": {"facts": facts["record170"], "geometry": m["record170"]},
        "records_linking_183": facts["records_linking_183"],
        "placement": {**m["fit"], "contact_at_recommended": m["contact_at_recommended"],
                      "bvh_validation": ov["catch_pair_at_recommended"]},
        "entry": {"guard": m["guard_entry"], "kicks": m["kick_entry"]},
        "followups": followup_table(m, ov, facts),
        "followup_detail": m["followups"],
        "overlap": {"categories": ov["categories"], "followup_start": ov["followup_start"], "followup_whole_move": ov["followup_whole_move"]},
        "roster": {"slot_master_counts_64": facts["slot_master_counts_64"], "slot_master_counts_23": facts["slot_master_counts_23"],
                   "playable": facts["playable"], "costume_moveset_conflicts": facts["costume_moveset_conflicts"],
                   "costume_movesets": facts["costume_movesets"], "audit_summary_64": audit["summary_64"],
                   "audit_summary_23_by_moveset_source": audit["summary_23_by_moveset_source"],
                   "flags": audit["flags"], "wrestlers": audit["rows"]},
        "proposed_data": proposed_data(m),
        "source_anchors": anchors(),
        "screenshots": sheets,
    }
    kc.write_json(dest, out)
    print(f"wrote {dest}: {len(out['followups'])} follow-ups, {len(audit['flags'])} audit flags, {len(out['source_anchors'])} anchors")


if __name__ == "__main__":
    main()
