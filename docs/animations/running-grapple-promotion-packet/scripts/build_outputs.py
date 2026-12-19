"""Writes the promotion packet's analysis.json: facts, measurements, verdicts and proposed_data.

    python3 -I -B build_outputs.py <work_dir> <packet_dir>

Verdict (VPG design, packet section 3 and spec RGP-D1). At the proposed placement (RG-D6, or the small refinement /
connect repair of promote.py), in the worse model order and on every sample:
  V1 clip: mean excess, p90 excess and grip no worse than the worst of the seven approved likely -1A families at their
     RG-D6 placements (the six playable / reference calibration families and the Two-Handed Facebuster).
  V2 intended contact: the family's contact (rgp_common.CONTACT) within 3 cm on at least half of the samples before
     impact (a round threshold below the weakest approved family, Release German Suplex 0.528), or unbroken for at least
     8 samples (4 updates: longer than the 3-tick DEV-06 render blend, so the hold is seen; the share alone undercounts
     moves whose hold is mid-clip, like a head scissors).
  V3 connect: every body-contact distance 62-95 cm whose grab passes also passes the 50 cm RG-D4 entry.
  V4 ending: the actor's end code is supported (1, 2; 13 under RGP-D9; lying 20 / 38 under RGP-D8).
  V5 visual: the contact sheet shows the hold at the peak and the landing without a body passing through the other
     (VISUAL below records the reading of each PNG).
likely = V1..V5 all pass; otherwise hypothesis. No raw fields are written.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rgp_common as g  # noqa: E402

c = g.c
INTENDED_SHARE = 0.5
INTENDED_RUN = 8
SUPPORTED_ACTOR_CODES = {1: "stance (RG-D7)", 2: "kneel rise 12157 (RG-D7)", 13: "stance 12519 via 48 (RGP-D9)",
                         20: "lying 12877 (RGP-D8)", 38: "lying 12895 (RGP-D8)"}

# V5: the reading of each family's contact sheet (screenshots/), at the proposed placement.
VISUAL = {
    3660: (True, "family_3660.png: from behind, the actor's arm wraps the receiver's head (s17) and both drop face-first "
                 "together (s38); same in the swapped-model row."),
    3590: (True, "family_3590.png: the arm hooks the neck from the front (s12), the receiver rotates over and lands beside "
                 "the actor (s20); the refined placement removes the RG-D6 hand gap."),
    3540: (True, "family_3540.png / sequence_3540.png: the actor climbs onto the shoulders (s13), hangs inverted with the "
                 "legs around the head and neck (s19-s32, gap 0) and flips the receiver over (s39); the inverted actor's "
                 "torso dips into the receiver's chest at s32-s34 (12.4 cm beyond the allowance, as deep as the approved "
                 "Release German Suplex)."),
    3580: (True, "family_3580.png / sequence_3580.png: the feet plant on the receiver's torso (s8) and the receiver is "
                 "thrown over the actor; both land apart, as a monkey flip does."),
    3550: (False, "family_3550.png: the inverted receiver's head and torso sink into the actor (s42-s45, 5-9 cm beyond the "
                  "allowance) at RG-D6 and refined placements."),
    3570: (False, "family_3570.png / sequence_3570.png: the swing reads (headlock held s8-s55), but the receiver's head "
                  "passes through the actor's torso while the actor wraps the shoulders (s24-s31) and at s44 (9-12 cm "
                  "beyond the allowance)."),
    3560: (False, "family_3560.png: the receiver's torso sinks into the actor's hips while both are inverted (s28, 5-7 cm "
                  "beyond the allowance)."),
    3600: (True, "family_3600.png / rock_spinning_ddt_facing.png: arm around the neck while spinning (s9), the receiver's "
                 "head driven down beside the actor's head (s45); at yaw 0 they land side by side head to feet instead."),
    3610: (False, "family_3610.png: the receiver's head is inside the actor's chest at s2 (13.3 cm beyond the allowance) "
                  "and the bodies separate long before the receiver lands."),
    3620: (False, "family_3620.png: front facelock at s6 (5.8-9.0 cm beyond the allowance), then the bodies separate "
                  "before the receiver lands."),
    3630: (False, "family_3630.png: the lifted receiver's torso is inside the actor (s31, 8.9 cm beyond the allowance at "
                  "RG-D6)."),
    3650: (False, "family_3650.png: the receiver's torso is pressed into the actor's chest (s5, 10.7-13.0 cm beyond the "
                  "allowance)."),
    3690: (False, "family_3690.png: the receiver's torso sinks into the actor's back while flipped over (s33, 10.2-12.6 cm "
                  "beyond the allowance)."),
    3710: (True, "two_handed_facebuster.png: hands on the receiver's head from behind (s7), face driven to the mat (s22); "
                 "the code-13 end pose is a standing guard pose like every other code-13 clip, not a kneel."),
}


def worst(d: dict) -> dict:
    return d["worst"] | {"intended_share": d["intended_contact_share_min"], "intended_run": d["intended_contact_longest_run_min"]}


def main() -> None:
    work, pkt = Path(sys.argv[1]), Path(sys.argv[2])
    detail = g.read_json(work / "detail.json")
    end = g.read_json(work / "endings.json")
    cpu = g.read_json(work / "cpu_window.json")
    bvh = g.read_json(work / "bvh_summary.json")
    old = g.read_json(g.OLD.parent / "analysis.json")
    old_rows = {r["file"]: r for r in old["proposed_data"]["placements"]}
    fams, owners = g.family_rows(), g.playable_owners()
    sel, det = detail["select"], detail["detail"]

    approved = list(g.CALIBRATION + g.GATED_LIKELY)
    env = {k: max(det[str(m)]["base"]["worst"][k] for m in approved) for k in ("clip_mean_cm", "clip_p90_cm", "grip_cm")}
    env_share = min(det[str(m)]["base"]["intended_contact_share_min"] for m in approved)
    lying_seams = {r["file"]: r for r in end["lying_actors"]}

    verdicts, placements, lying_add = {}, [], []
    for mid in g.PROMOTE + g.GATED_LIKELY:
        f, s, d = fams[mid], sel[str(mid)], det[str(mid)]
        ch = s["chosen"]
        w = worst(d["chosen"])
        code = f["actor_timing"]["end_code"]
        checks = {
            "V1_clip": w["clip_mean_cm"] <= env["clip_mean_cm"] and w["clip_p90_cm"] <= env["clip_p90_cm"]
            and w["grip_cm"] <= env["grip_cm"],
            "V2_intended_contact": w["intended_share"] >= INTENDED_SHARE or w["intended_run"] >= INTENDED_RUN,
            "V3_connect_62_95": d["connect_chosen"]["body_contact_clean"],
            "V4_ending": code in SUPPORTED_ACTOR_CODES,
            "V5_visual": VISUAL[mid][0],
        }
        verdict = "likely" if all(checks.values()) else "hypothesis"
        note = None
        if mid in g.GATED_LIKELY:
            # already approved likely: the question is the code-13 gate and the 93-95 cm entry failure (RGP-D9)
            at_d6 = {"V1_clip": True, "V2_intended_contact": True, "V3_connect_62_95": d["connect_base"]["body_contact_clean"],
                     "V4_ending": True, "V5_visual": True}
            verdict = "likely"
            note = ("stays likely (approved). At RG-D6 every check but V3 passes (entry fails at body contact 93-95 cm, "
                    "a whiff); the connect-repaired placement passes V3 but its grip ("
                    f"{w['grip_cm']} cm) exceeds the envelope set by its own RG-D6 grip ({env['grip_cm']} cm). RGP-D9 offers both.")
            checks = {"at_rg_d6": at_d6, "at_connect_repair": checks}
        t = [round(ch["x"], 3), 0.0, round(ch["d"], 3)]
        yaw = f["catalog_placement"]["yaw_degrees"]
        verdicts[str(mid)] = {
            "name": f["name"], "slot": f["slot"], "pair": [f["actor"], f["receiver"]], "playable_owners": owners.get(mid, []),
            "status_now": f["catalog_placement"]["status"], "verdict": verdict, "checks": checks,
            "rg_d6": {"translation_m": f["catalog_placement"]["translation_m"], "yaw_degrees": yaw, **worst(d["base"]),
                      "connect_62_95_clean": d["connect_base"]["body_contact_clean"]},
            "proposed": {"translation_m": t, "yaw_degrees": yaw, "offset_m": ch["offset_m"], "changed": s["changed"],
                         "connect_repaired": s["connect_repaired"], **w},
            "actor_end_code": code, "actor_end": SUPPORTED_ACTOR_CODES.get(code, "unsupported"),
            "lying_seam_cm": lying_seams[f["actor"]]["joint_cm_engine_turn"] if f["actor"] in lying_seams else None,
            "visual": VISUAL[mid][1]} | ({"note": note} if note else {})
        if verdict != "likely":
            continue
        if verdict == f["catalog_placement"]["status"] and not s["changed"]:
            continue
        row = old_rows[f["receiver"]]
        change = "promote" if f["catalog_placement"]["status"] != "likely" else "refine (RGP-D9 option a, connect repair)"
        placements.append({k: row[k] for k in ("file", "path", "record", "master", "family", "name", "role", "slot", "actor_file")}
                          | {"change": change + (" + refine" if s["changed"] and change == "promote" else ""),
                             "placement": {"translation_m": t, "yaw_degrees": yaw, "rotation_xyzw": c.quat(yaw), "status": "likely"}})
        if f["actor"] in g.ACTOR_LYING:
            lying_add.append(f["actor"])

    out = {
        "packet": "running-grapple-promotion-packet",
        "base": {"head": "ea2b5bca1a7e1ca923ff406215d65938035a5b21",
                 "subject": "Docs: record GM-D1..GM-D10 and RG-D1..RG-D11 integration (§55) and rebuild state map"},
        "blender": bvh["blender"],
        "conventions": old["conventions"] | {
            "attempt_frame": "the -1A actor's clip at the origin; the receiver's clip placed by translation_m / yaw_degrees",
            "model_orders": [list(o) for o in (("steve_austin", "aki_man"), ("aki_man", "steve_austin"))],
            "skinning": "Form L (docs/characters/skinned-renderer-rig-packet.md section 4.3), rigid one-joint vertices"},
        "rule": detail["rule"] | {"envelope_from_approved": {"families": approved, **env, "intended_share_min": env_share},
                                  "intended_share_threshold": INTENDED_SHARE, "intended_run_threshold": INTENDED_RUN,
                                  "supported_actor_end_codes": {str(k): v for k, v in SUPPORTED_ACTOR_CODES.items()}},
        "confirmed": {"families": {str(m): {k: fams[m][k] for k in ("name", "side", "slot", "start", "window", "actor", "receiver")}
                                   | {"actor_end_code": fams[m]["actor_timing"]["end_code"],
                                      "receiver_end_code": fams[m]["receiver_timing"]["end_code"],
                                      "playable_owners": owners.get(m, [])}
                                   for m in g.PROMOTE + g.GATED_LIKELY + g.CALIBRATION}},
        "measured": {
            "selection": sel,
            "families": {k: {kk: v[kk] for kk in ("kind", "key_frames", "base", "chosen", "connect_base", "connect_chosen",
                                                   "press_chosen", "markers") if kk in v}
                         | ({"opposite_facing_detail": v["opposite_facing_detail"]} if "opposite_facing_detail" in v else {})
                         for k, v in det.items()},
            "endings": end, "bvh_cross_check": bvh, "cpu_window": cpu},
        "verdicts": verdicts,
        "proposed_data": {
            "placements": placements,
            "actor_lying_files_add": sorted(lying_add),
            "two_handed_facebuster_code_13": "ungate (RGP-D9): endState(13) = 48 plays stance 12519, 10.2 cm seam like the "
                                             f"other {end['code13_survey']['files']} code-13 files",
            "cpu": {"certificate_field": "runningGrapple: { front: CertifiedRunningGrapple | null; back: CertifiedRunningGrapple | null }"
                                         " with CertifiedRunningGrapple = { slot, master, holdCm } (RGP-D10)",
                    "press_theta_deg": cpu["press_theta_deg"],
                    "hold_start_band_cm_by_family": {k: v for k, v in cpu["hold_start_band_cm_by_family"].items()
                                                     if k in {str(m) for m in g.CALIBRATION + g.GATED_LIKELY}
                                                     or verdicts.get(k, {}).get("verdict") == "likely"},
                    "preset_running_grapple_per_mille": cpu["proposed_per_mille"]}},
        "untraced_or_deferred": [
            "The press band comes from a static-target collision-push model (contact.press_envelope); an engine probe must "
            "confirm it before the CPU rule ships (spec RGP-D12).",
            "In-play review of the promoted families with the real renderer (blend, shading) is still advised; the PNGs are "
            "Workbench renders of the posed meshes.",
            "Families left hypothesis keep their RG-D6 rows; their best small-box placements are evidence only.",
            "The -2A (alternate) rows are not reviewed here (RG-D6 keeps them hypothesis).",
        ],
    }
    g.write_json(pkt / "analysis.json", out)
    for mid, v in verdicts.items():
        print(mid, v["name"], v["verdict"], v["checks"], v["proposed"]["translation_m"])
    print("placements:", [(p["file"], p["change"], p["placement"]["translation_m"]) for p in placements], "lying:", lying_add)
    print("envelope:", env, env_share)


if __name__ == "__main__":
    main()
