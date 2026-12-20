"""Source rows, catalog entries, records, roster use, HEAD code facts, Form L exactness and RAW is WAR B2 ring heights
for the missing 1v1 moves packet, part 1 (slots 217, 218, 225, 270 and the 219/220/221 controls).

    python3 -I -B facts.py <work_dir>        -> <work_dir>/facts.json

Everything is read from the repository at run time: nm-*.csv source tables (through ct_common), the animation
catalog, src/ code lines (matched by pattern, so the packet cites the HEAD line numbers it ran against) and the
shipped ring GLB under the B2 wrappers.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402
import m1_common as m  # noqa: E402

ct, wp = m.ct, m.wp

# (id, file, regex): each must match exactly one line at HEAD.
CODE = [
    ("strike_states", "src/game/combat/strikes.ts", r"const strikeStates = \[\[34,"),
    ("strike_start_states", "src/game/combat/strikes.ts", r"start\(w:Wrestler,match:Match,state:7\|26\|32\|34\|35\|36\|37"),
    ("strike_flags_37", "src/game/combat/strikes.ts", r"state===37\?HIT\.RECOVERING"),
    ("strike_end_48", "src/game/combat/strikes.ts", r"noReturnToStance\?endState\(player\.clip\.endCode\):48"),
    ("strike_reversed", "src/game/combat/strikes.ts", r"const reversed=\[61,269,270,271,278\]"),
    ("strike_219_flip", "src/game/combat/strikes.ts", r"slot===219 \? w\.body!\.yaw \+ 180"),
    ("strike_219_counter", "src/game/combat/strikes.ts", r"if\(slot===219 && !behind && age<3"),
    ("strike_apron_block", "src/game/combat/strikes.ts", r"if\(w\.state===26 \|\| w\.state===32\)"),
    ("guard_answer_states", "src/game/combat/guardRules.ts", r"if\(!\[7,34,35,36,37\]\.includes\(strike\.state\)\)"),
    ("guard_fresh_not_37", "src/game/combat/guardRules.ts", r"!\[36,37\]\.includes\(strike\.state\)"),
    ("solo_strike_slots", "src/data/combat/strikeClips.ts", r"export const soloStrikeSlots"),
    ("strike_clip_preload", "src/data/combat/strikeClips.ts", r"for\(const slot of \[\.\.\.soloStrikeSlots"),
    ("recovery_taunt_hook", "src/game/combat/recovery.ts", r"w\.state === 79 && this\.options\.gettingUpTaunt"),
    ("recovery_phase_rebase", "src/game/combat/recovery.ts", r"following\.playback\.turn \|\| following\.playback\.rebase"),
    ("getting_up_taunt", "src/game/combat/taunts.ts", r"requestGettingUp\(w: Wrestler, match: Match\): boolean"),
    ("corner_taunt", "src/game/combat/taunts.ts", r"requestCorner\(w: Wrestler, match: Match\): boolean"),
    ("in_corner", "src/game/combat/locomotion.ts", r"inCorner\(w: Wrestler\): boolean"),
    ("corner_approach", "src/game/combat/locomotion.ts", r"if \(corner !== null && b\.loc\.bits === LOCATION\.RING\) step = Math\.min\(step, distance\(b\.position, cornerApproach"),
    ("back_to_stance_kneel", "src/game/combat/locomotion.ts", r"else if \(this\.kneelRises\.delete\(w\)\) this\.play\(w, 12157"),
    ("prepare_kneel_rise", "src/game/combat/strikeCombat.ts", r"move\.actorClip\.endCode===2\)options\.motion\.prepareKneelRise"),
    ("standing_input_order", "src/game/combat/strikeInput.ts", r"if\(this\.taunt\?\.corner\?\.\(w,match\)\)return true;"),
    ("standing_grab", "src/game/combat/strikeInput.ts", r"if\(w\.pad\.pressed&BUTTON\.A && this\.grab\?\.\(w,match\)\)return true;"),
    ("tb_states", "src/game/combat/turnbuckle.ts", r"for \(const id of \[117, 121, 122, 123\]\)"),
    ("tb_apron_271", "src/game/combat/turnbuckle.ts", r"const move = this\.move\(w, 271\);"),
    ("tb_apron_strike", "src/game/combat/turnbuckle.ts", r"if \(this\.options\.apronStrike\(w, match\)\) return true;"),
    ("tb_launch", "src/game/combat/turnbuckle.ts", r"private launch\(w: Wrestler, target: Wrestler, move: AttackMove"),
    ("tb_min_travel", "src/game/combat/turnbuckle.ts", r"minTravel = state === 117 \? 60"),
    ("tb_body_yaw", "src/game/combat/turnbuckle.ts", r"const bodyYaw = yaw \+ \(move\.record\.flags & 8 \|\| state === 117"),
    ("tb_cover_aim", "src/game/combat/turnbuckle.ts", r"const coverAim = DIVE_OUTCOMES\.get\(clip\.file\)\?\.coverAim;"),
    ("tb_play_no_root", "src/game/combat/turnbuckle.ts", r"this\.play\(w, clip\.file, false, false\);"),
    ("tb_closed_height", "src/game/combat/turnbuckle.ts", r"dive\.startHeight \+ \(dive\.endHeight - dive\.startHeight\) \* age / duration"),
    ("tb_lying_hit_now", "src/game/combat/turnbuckle.ts", r"else this\.options\.diveLyingHit\(w, target, dive\.move, match\);"),
    ("tb_end_state", "src/game/combat/turnbuckle.ts", r"match\.setState\(w, endState\(endCode\)\);"),
    ("tb_resources", "src/game/combat/turnbuckle.ts", r"private resources\(w: Wrestler, actorFile: number\): boolean"),
    ("over_top_rebase", "src/game/combat/locomotion.ts", r"const b = this\.body\(w\), clip = b\.animation!\.clip, endpoint = b\.pelvis;"),
    ("walking_style_editor", "src/data/characters/movesetEditor.ts", r"id === \"walking_style\""),
]


def code_fact(path: str, pattern: str) -> dict:
    lines = (m.REPO / path).read_text().splitlines()
    hits = [(i + 1, line.strip()) for i, line in enumerate(lines) if re.search(pattern, line)]
    if len(hits) != 1:
        raise SystemExit(f"facts.py: {path} /{pattern}/ matched {len(hits)} lines")
    n, text = hits[0]
    return {"ref": f"{path}:{n}", "text": text[:220]}


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=m.REPO, capture_output=True, text=True, check=True).stdout.strip()


def file_row(fid: int) -> dict:
    t = m.timing(fid)
    e = ct.catalog_entry(fid) or {}
    p = m.P(fid)
    rec = m.record(t["record"])
    return {
        "file": fid, "catalog_id": e.get("id"), "path": e.get("path"), "name": e.get("name"), "samples": m.samples(fid),
        "timing": t, "record": t["record"], "record_name": rec["name"],
        "strike_points": m.strike_points(t["record"]),
        "masters": m.masters_by_record().get(t["record"], []),
        "pelvis_y_first_last_m": [m.r(p[0, 0, 1], 3), m.r(p[-1, 0, 1], 3)],
    }


def ring_heights() -> dict:
    out: dict = {"ropes": {}, "pads_c0": {}, "post_c0": None}
    for p in wp.ring_parts():
        v = p["verts"]
        lo, hi = v.min(0), v.max(0)
        if p["kind"] == "rope":
            out["ropes"][p["name"]] = {"y": [m.r(lo[1], 3), m.r(hi[1], 3)], "x": [m.r(lo[0], 3), m.r(hi[0], 3)],
                                      "z": [m.r(lo[2], 3), m.r(hi[2], 3)]}
        if p["kind"] == "pad" and "-nw-" in p["name"]:
            out["pads_c0"][p["name"]] = {"y": [m.r(lo[1], 3), m.r(hi[1], 3)], "xz_min": [m.r(lo[0], 3), m.r(lo[2], 3)],
                                        "xz_max": [m.r(hi[0], 3), m.r(hi[2], 3)]}
        if p["name"] == "ring-post-nw":
            out["post_c0"] = {"y": [m.r(lo[1], 3), m.r(hi[1], 3)], "xz_min": [m.r(lo[0], 3), m.r(lo[2], 3)],
                              "xz_max": [m.r(hi[0], 3), m.r(hi[2], 3)]}
        if p["kind"] == "canvas":
            out["canvas"] = {"y": m.r(hi[1], 3), "half": m.r(hi[0], 3)}
    # Rope tiers by height (any side): bottom / middle / top.
    ys = sorted({tuple(v["y"]) for v in out["ropes"].values()})
    tiers = []
    for y in ys:
        if not tiers or y[0] - tiers[-1][1] > 0.1:
            tiers.append(list(y))
        else:
            tiers[-1] = [min(tiers[-1][0], y[0]), max(tiers[-1][1], y[1])]
    out["rope_tiers_world_y"] = tiers
    out["rope_tiers_above_mat"] = [[m.r(a - m.MAT_Y, 3), m.r(b - m.MAT_Y, 3)] for a, b in tiers]
    planes = sorted({abs(v) for rr in out["ropes"].values() for ax in ("x", "z") if rr[ax][1] - rr[ax][0] < 0.1
                     for v in rr[ax]})
    out["rope_planes_abs"] = [m.r(min(planes), 3), m.r(max(planes), 3)]
    return out


def main() -> None:
    work = Path(sys.argv[1])
    files = {}
    for slot, fids in {**m.SLOT_FILES, **m.CONTROLS}.items():
        files[str(slot)] = [file_row(f) for f in fids]
    for fid in sorted(set(m.GETUP_FIRST.values()) | {m.KNEEL_RISE, m.STANCE, m.CYCLE_STANCE, m.APRON_STANCE,
                                                       m.LYING_FACE_UP, m.LYING_FACE_DOWN, m.MATCH_RUN,
                                                       *m.MATCH_WALKS.values()}):
        e = ct.catalog_entry(fid) or {}
        files.setdefault("shared", []).append({"file": fid, "catalog_id": e.get("id"), "samples": m.samples(fid)})
    roster = {}
    for slot in (217, 218, 219, 225, 270):
        roster[str(slot)] = {"reference": {str(k): v for k, v in sorted(m.roster_use(slot).items())},
                             "singles": {str(k): v for k, v in sorted(m.singles_use(slot).items())}}
    m.write_json(work / "facts.json", {
        "base": {"commit": git("rev-parse", "HEAD"), "subject": git("log", "-1", "--format=%s")},
        "form_l_max_error_m": float(wp.form_l_check()),
        "files": files, "roster": roster,
        "reference_roster_size": len(ct.movesets()), "singles_size": len(ct.playable()),
        "code": {k: code_fact(p, rx) for k, p, rx in CODE},
        "ring": ring_heights(),
        "walk_speed_cm_per_update": {"toward": [4.5, 5.25, 6.0, 6.75], "away": [3.4, 3.7, 4.0, 4.3],
                                     "source": "data/reference/no-mercy/nm-movement.csv rows 2-12 (units/update = cm)"},
    })
    print(f"facts: {sum(len(v) for v in files.values())} files, {len(CODE)} code facts, "
          f"Form L {wp.form_l_check():.2e} m")


if __name__ == "__main__":
    main()
