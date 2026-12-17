"""Builds the Blender render specs (spec_<sheet>.npz/.json) and sheet layouts (layout_<sheet>.json) for the
ground-strikes packet from facts.json, measure.json and probe.json.

    python3 -I -B docs/animations/ground-strikes-packet/scripts/tiles.py <work_dir>

Placement (no hand-tuned offsets): gs_common.Stage, the GS-D4 contact stage. The target's canonical state-49 pose
(12520 / 12521 / 12202 / 12227) is put with its pelvis over the origin at clip yaw 0. The attacker starts `distance`
cm away on an engine bearing from that pelvis, facing the nearest point of the target's pelvis-chest line, and (when
steered) glides at most 6 cm per update until the first hit-window update so that the strike joints' centroid lands
on that line. From the first window update the target plays its reaction clip in place (all reactions have zero root
travel). Attacker endings use VPG's AnimationPlayer rule: a new clip starts at the body position the old clip's root
motion reached, turned by the old clip's end turn.

Sheets: standing_ground_strikes (97), running_ground_strikes (98), lying_reactions (12901-12906), sitting_reactions
(the two sitting / all-fours quartets) and attacker_endings (VPG's 48 hand-off against the proposed 79 get-up).
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gs_common as gs  # noqa: E402
import numpy as np  # noqa: E402

A, T, G, ALT = gs.ATTACKER_C, gs.TARGET_C, gs.GHOST_C, gs.ALT_C
RED, GREEN = (0.9, 0.15, 0.15, 1.0), (0.1, 0.65, 0.2, 1.0)
FRONT, SIDE, BEHIND = 0.0, 90.0, 180.0      # engine bearings from the target's pelvis (clips face +Z)


class Sheet(gs.Spec):
    def __init__(self, name, title, legend, width=300, height=300):
        super().__init__(name, width, height)
        self.title, self.legend, self.rows, self.n = title, legend, [], 0

    def key(self):
        self.n += 1
        return f"v{self.n}"

    def row(self, note, cells):
        self.rows.append({"note": note, "cells": cells})

    def layout(self, out: Path):
        gs.write_json(out / f"layout_{self.sheet}.json", {"title": self.title, "legend": self.legend, "rows": self.rows})


def strike_mark(st: gs.Stage, update: int) -> list[float]:
    """World centroid of the record's strike joints at `update` (metres)."""
    fid = st.rec["actor_file"]
    t, yaw = st.attacker(update)
    pts = gs.place(gs.P(fid, min(update, gs.samples(fid) - 1)), t, yaw)[[j - 1 for j in gs.strike_joints(st.rec)]]
    return [float(v) for v in pts.mean(0)]


def pair(sh: Sheet, st: gs.Stage, update: int, reaction: int | None, color=A, wire=False) -> list[dict]:
    t, yaw = st.attacker(update)
    attacker = sh.body(sh.key(), st.rec["actor_file"], update, t, yaw, color, wire)
    fid, s = st.target(update, reaction)
    return [attacker, sh.body(sh.key(), fid, s, st.target_t, 0.0, T)]


LIFT = 2.4     # marks are drawn above both bodies, for the top views


def marks(st: gs.Stage, update: int) -> list[dict]:
    x, _, z = strike_mark(st, update)
    return [{"pos": [x, LIFT, z], "color": list(RED), "half": 0.045},
            {"pos": [float(st.aim[0]), LIFT + 0.05, float(st.aim[2])], "color": list(GREEN), "half": 0.03}]


def views(approach: float) -> tuple[str, str]:
    """(three-quarter view from beyond the target, view across the attacker-target line)."""
    return ("three_quarter" if approach == BEHIND else "back_three_quarter"), ("side" if approach in (FRONT, BEHIND) else "front")


def length(rec) -> int:
    return rec["timing"]["length"]


def probe_row(probe, rid, label):
    return next((r for r in probe["strikes"] if str(r["record"]) == str(rid) and r["target"] == label), None)


def strike_sheet(name, title, state, rows, facts, meas, probe):
    sh = Sheet(name, title,
               "Orange = attacker, blue = target in its canonical state-49 pose (reaction from the hit update on), "
               "columns 2-3 are top views at the first hit-window update with a red square = centroid of the record's "
               "strike joints and a green square = aim point (nearest point of the target's pelvis-chest line); column "
               "4 looks across the attacker-target line at the same update. 'Steered' = GS-D4: turn and glide at most "
               "6 cm per update before the first window update. Columns 1 and 5 look from beyond the target.")
    for rid, label, approach, distance, reaction in rows:
        rec = facts["records"][rid]
        st, raw = gs.Stage(rec, label, approach, distance), gs.Stage(rec, label, approach, distance, steer=False)
        b, end = st.begin, length(rec)
        c = meas["contact"][rid][label]
        g = f"{rid}_{label}"
        cells, (quarter, across) = [], views(approach)
        for tid, update, stage, view, caption, mk in (
                ("start", 0, st, quarter, "update 0 (B pressed)", False),
                ("raw", b, raw, "top", f"update {b}, no steering (top)", True),
                ("hit", b, st, "top", f"update {b}, steered (top)", True),
                ("across", b, st, across, f"update {b}, steered, across the line", False),
                ("end", end, st, quarter, f"update {end}: clip end (code {rec['timing']['end_code']})", False)):
            react = reaction if update >= b and stage is st else None
            tile = f"{g}_{tid}".replace(" ", "_").replace(",", "")
            sh.tile(f"{g}_{view}".replace(" ", "_").replace(",", ""), tile, view, caption,
                    pair(sh, stage, update, react), marks(stage, update) if mk else [])
            cells.append({"id": tile, "caption": caption})
        pr = probe_row(probe, rid, label)
        gap = c["strike_skin_above_torso_top_cm"]
        note = (f"{rid} {rec['name']} (state {state}, slot{'s' if len(rec['slots_used']) > 1 else ''} "
                f"{', '.join(map(str, rec['slots_used']))}; {rec['reference_uses']} slot entries in the 64 reference "
                f"movesets), target "
                f"{label}, attacker {distance:.0f} cm away at bearing {approach:.0f}. Window {b}-{rec['timing']['hit_window'][1]} "
                f"of {end}. Over the legal placements the joint test would connect in "
                f"{c['joint_test_share'] * 100:.0f}%; unsteered strike-to-torso p50 {c['strike_to_torso_no_steer_cm']['p50']:.0f} cm; "
                f"steering shift p50 {c['steer_shift_to_torso_cm']['p50']:.0f} cm; strike skin "
                f"{'above' if gap > 0 else 'below'} the torso top by {abs(gap):.0f} cm.")
        if pr:
            note += (f" Engine probe (prototype, this pose): hit at update {pr['hit']['update']}, "
                     f"{pr['hit']['strike_from_torso_cm']:.0f} cm from the torso line (no steering "
                     f"{pr['without_steer']['strike_from_torso_cm']:.0f} cm), reaction {pr['reaction']}, "
                     f"{pr['damage']} damage.")
        sh.row(note, cells)
    return sh


def reaction_sheet(name, title, legend, rows, facts, meas):
    sh = Sheet(name, title, legend)
    for rid, label, approach, reaction, why in rows:
        rec = facts["records"][rid]
        st = gs.Stage(rec, label, approach, 90.0)
        n = gs.samples(reaction) - 1
        info = meas["reactions"].get(str(reaction))
        cells = []
        for k in sorted({0, 4, 8, n}):
            u = st.begin + k
            tid = f"{reaction}_{k}"
            sh.tile(f"g{reaction}", tid, views(approach)[0], "", pair(sh, st, u, reaction))
            cells.append({"id": tid, "caption": f"{reaction} sample {k} (attacker update {u})"})
        what = (f"{info['length']} updates, end code {info['end_code']} -> 49, root travel {info['root_travel_cm']:.0f} cm, "
                f"starts {info['start_seam_canonical_cm']:.1f} cm from the canonical pose, ends "
                f"{info['end_seam_cm']:.1f} cm from loop {info['end_loop']}") if info else ""
        sh.row(f"{reaction}: {why}. Shown under {rid} {rec['name']} from bearing {approach:.0f}. {what}.", cells)
    return sh


def chain(fid_end: int, sample_end: int, t, yaw, end_turn, files) -> list[tuple[int, int, np.ndarray, float]]:
    """VPG AnimationPlayer hand-off: each next clip starts where the previous clip's root motion left the body."""
    out, prev, s_prev = [], fid_end, sample_end
    t = np.asarray(t, float)
    for fid, s in files:
        moved = gs.rot_y((gs.P(prev, s_prev)[0] - gs.P(prev, 0)[0]) * [1, 0, 1], yaw)
        t, yaw = t + moved, yaw + end_turn
        end_turn = 0.0
        out.append((fid, s, t.copy(), yaw))
        prev, s_prev = fid, gs.samples(fid) - 1
    return out


def endings_sheet(facts, meas, probe):
    sh = Sheet("attacker_endings", "Attacker endings: VPG's 48 hand-off vs the proposed 79 get-up (GS-D8)",
               "Orange = attacker, grey wire = the attack clip's last sample, blue = target. VPG today sends every "
               "ground strike to 48 (flags 0x2000, no 'no return to stance'), which plays 12519 for one update and then "
               "stance 11737. The proposal sends end code 2 (hands and knees) to 79 with 12157 only and codes 20-47 "
               "(lying) to 79 through Recovery's lying get-up (12153 face up) and 12157. Codes 1 / 13 stay on 48.")
    rows = (("1118", "face up", SIDE), ("1157", "face up", SIDE), ("1125", "face up", SIDE), ("1124", "face up", SIDE),
            ("1142", "face up", SIDE), ("1144", "face up", SIDE))
    for rid, label, approach in rows:
        rec = facts["records"][rid]
        st = gs.Stage(rec, label, approach, 100.0 if rec["category"] == 66 else 90.0)
        fid, code = rec["actor_file"], rec["timing"]["end_code"]
        last = gs.samples(fid) - 1
        t, yaw = st.attacker(length(rec))
        turn = rec["timing"]["engine_end_turn_deg"]
        target = sh.body(sh.key(), st.pose, 0, st.target_t, 0.0, T)
        ghost = sh.body(sh.key(), fid, last, t, yaw, G, True)
        g = f"e{rid}"
        today = chain(fid, last, t, yaw, turn, [(12519, 0), (11737, 0)])
        # A clip played from its start keeps one translation (world = start + R(joints)), so the last sample of
        # 12157 uses the translation its first sample got.
        if code == 2:
            (first,) = chain(fid, last, t, yaw, turn, [(12157, 0)])
            proposal, plan = [first, (12157, gs.samples(12157) - 1, first[2], first[3])], "79: 12157"
        elif code >= 20:
            first, then = chain(fid, last, t, yaw, turn, [(12153, 0), (12157, 0)])
            proposal, plan = [first, (12157, gs.samples(12157) - 1, then[2], then[3])], "79: 12153 -> 12157"
        else:
            proposal, plan = today, "48 (unchanged)"
        cells = [{"id": f"{g}_0", "caption": f"update {length(rec)}: last attack sample"}]
        sh.tile(g, f"{g}_0", views(approach)[0], "", [sh.body(sh.key(), fid, last, t, yaw, A), target])
        for k, (nf, s, tt, yy) in enumerate((today[0], proposal[0], proposal[1]), 1):
            body = sh.body(sh.key(), nf, s, tt, yy, A)
            sh.tile(g, f"{g}_{k}", views(approach)[0], "", [body, target, ghost] if k < 3 else [body, target])
            cap = ("today: 48 plays 12519" if k == 1 else
                   f"proposal: {nf} first sample" if k == 2 else
                   f"proposal: {nf} last sample" if s else f"proposal: then {nf} (stance)")
            cells.append({"id": f"{g}_{k}", "caption": cap})
        c = meas["clips"][rid]
        pr = probe_row(probe, rid, label)
        note = (f"{rid} {rec['name']} (state {97 if rec['category'] == 65 else 98}), end code {code} "
                f"({rec['timing']['end_kind']}), end turn {turn:.1f} deg; proposal {plan}. Pose seam (yaw-fitted) to "
                f"12519 {c['end_seams']['12519'][0]:.0f} cm, to the best next clip {c['best_next']['file']} "
                f"{c['best_next']['pose_cm']:.0f} cm.")
        if pr:
            note += (f" Engine probe: largest joint jump on the hand-off {pr['handoff_joint_jump_cm']:.0f} cm with the "
                     f"proposal, {pr['ending_through_48']['handoff_joint_jump_cm']:.0f} cm through today's 48.")
        sh.row(note, cells)
    return sh


def main() -> None:
    out = Path(sys.argv[1])
    facts, meas, probe = (gs.read_json(out / f) for f in ("facts.json", "measure.json", "probe.json"))
    sheets = [
        strike_sheet("standing_ground_strikes", "State 97: standing ground strikes (slots 209 / 210 / 213 / 214)", 97,
                     (("1118", "face up", SIDE, 90.0, 12901), ("1148", "face up", SIDE, 90.0, 12901),
                      ("1149", "face down", SIDE, 90.0, 12904), ("1186", "sitting, face up", FRONT, 90.0, 12204),
                      ("1217", "sitting, face down", SIDE, 90.0, 12229), ("1210", "sitting, face down", SIDE, 90.0, 12243)),
                     facts, meas, probe),
        strike_sheet("running_ground_strikes", "State 98: running ground strikes (slots 211 / 212 / 215 / 216)", 98,
                     (("1163", "face up", SIDE, 100.0, 12901), ("1157", "face up", SIDE, 100.0, 12901),
                      ("1152", "face up", SIDE, 100.0, 12901), ("1161", "sitting, face up", FRONT, 100.0, 12204),
                      ("1154", "face down", SIDE, 100.0, 12904)),
                     facts, meas, probe),
        reaction_sheet("lying_reactions", "12901-12906: hit while lying on the mat by a ground attack (state 99)",
                       "Orange = attacker (steered, GS-D4), blue = target playing the reaction from the first hit-window "
                       "update. Kind 1 (12901 face up / 12904 face down) is the proposed default and is always used "
                       "for drops; kinds 2 and 3 are proposed for attackers who stay on their feet when the target's "
                       "health is below 64 / 32 (GS-D5, VPG design).",
                       (("1118", "face up", SIDE, 12901, "kind 1, face up"),
                        ("1142", "face up", SIDE, 12902, "kind 2, face up"),
                        ("1148", "face up", SIDE, 12903, "kind 3, face up"),
                        ("1118", "face down", SIDE, 12904, "kind 1, face down"),
                        ("1142", "face down", SIDE, 12905, "kind 2, face down"),
                        ("1148", "face down", SIDE, 12906, "kind 3, face down")), facts, meas),
        reaction_sheet("sitting_reactions", "Sitting and all-fours targets: the two candidate reaction quartets",
                       "Orange = attacker, blue = target. Motion and end codes are measured; the source routing is "
                       "unverified. GS-D6 (VPG design): quartet A (12204 / 12218 / 12229 / 12243, engine rows 'rolling on "
                       "the mat') for hits from the front, quartet B (12205 / 12219 / 12230 / 12244, no timing rows) from "
                       "behind; base damage >= 4 knocks the target flat, otherwise it flinches and stays. The motion "
                       "supports the direction for 12204, 12218 / 12219, 12230 and 12244; 12205 and 12243 are not "
                       "directional; 12229 drifts 10-16 cm forward (toward a front attacker).",
                       (("1186", "sitting, face up", FRONT, 12204, "sitting -> flat, from the front (A)"),
                        ("1186", "sitting, face up", BEHIND, 12205, "sitting -> flat, from behind (B, unnamed)"),
                        ("1172", "sitting, face up", FRONT, 12218, "sitting flinch, from the front (A)"),
                        ("1172", "sitting, face up", BEHIND, 12219, "sitting flinch, from behind (B, unnamed)"),
                        ("1217", "sitting, face down", FRONT, 12229, "all fours -> flat, from the front (A)"),
                        ("1217", "sitting, face down", BEHIND, 12230, "all fours crushed flat, from behind (B, unnamed)"),
                        ("1239", "sitting, face down", FRONT, 12243, "all-fours flinch, from the front (A)"),
                        ("1239", "sitting, face down", BEHIND, 12244, "all-fours flinch, from behind (B, no file-map row)")),
                       facts, meas),
        endings_sheet(facts, meas, probe),
    ]
    for sh in sheets:
        sh.write(out)
        sh.layout(out)
        print(f"{sh.sheet}: {len(sh.tiles)} tiles")
    gs.write_json(out / "sheets.json", [sh.sheet for sh in sheets])


if __name__ == "__main__":
    main()
