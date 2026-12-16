"""Reference-table and source facts for state 153 (rolling sideways on the mat).

    python3 -I docs/animations/rollaway-153-packet/scripts/facts.py <work_dir>

Pure Python. Quotes the No Mercy state rows around 49/79/153, the engine-animation rows of the roll family and its
neighbours, every match-result row that writes the per-wrestler +0x94 result bits (the bit that gates 153 is
`+0x94&1`), the slot-235 winner-taunt row, the ring-geometry rows a roll can meet, every other CSV row that names
state 153 or a mat roll, and the current VPG source lines the integration contract changes (file, line, text).
Writes <work_dir>/facts.json.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ra_common as c  # noqa: E402

ac = c.ac
CSVS = ["nm-player-states.csv", "nm-engine-animations.csv", "nm-match-results.csv", "nm-match-rules.csv",
        "nm-slot-map.csv", "nm-ring-geometry.csv", "nm-movement.csv", "nm-move-timing.csv", "nm-move-data.csv",
        "nm-ai.csv"]
ENGINE_CLIPS = c.ROLL_FAMILY + (12141, 12142, 12153, 12158, 12220, 12245, 12157, 12877, 12878, 12202, 12227, 12520,
                                12521)
# (label, repo-relative file, regex): the source lines the Integration Contract refers to.
SOURCE = [
    ("recovery playback type", "src/game/combat/recovery.ts", r"export interface RecoveryPlayback"),
    ("recovery playback option", "src/game/combat/recovery.ts", r"readonly recoveryPlayback:"),
    ("get-up selection option", "src/game/combat/recovery.ts", r"readonly selectGetUp:"),
    ("state 153 definition", "src/game/combat/recovery.ts", r"\[153, \"rolling on the mat\"\]"),
    ("lying get-up gate", "src/game/combat/recovery.ts", r"getUp !== 0 \|\| w\.pad\.stick\.tilted"),
    ("lying selection call", "src/game/combat/recovery.ts", r"const next = this\.options\.selectGetUp"),
    ("sequence preflight", "src/game/combat/recovery.ts", r"Preflight the whole sequence"),
    ("advance root motion", "src/game/combat/recovery.ts", r"const delta = rotate\(player\.advance\(\), body\.yaw\)"),
    ("finish end turn", "src/game/combat/recovery.ts", r"body\.yaw \+= clip\.endTurn"),
    ("finish location code", "src/game/combat/recovery.ts", r"body\.loc\.applyCode\(clip\.locationCode"),
    ("finish chains phases", "src/game/combat/recovery.ts", r"match\.setState\(w, next, w\.step \+ 1\)"),
    ("preview hooks", "src/ui/combat/strikePreview.ts", r"export interface StrikePreviewHooks"),
    ("preview 153 gap", "src/ui/combat/strikePreview.ts", r"if\(state===153\)return null"),
    ("preview get-up phases", "src/ui/combat/strikePreview.ts", r"return \[\{file,loop:false,rootMotion:true\},\{file:12157"),
    ("preview selectGetUp", "src/ui/combat/strikePreview.ts", r"selectGetUp:\(\)=>79"),
    ("preview blockers", "src/ui/combat/strikePreview.ts", r"obstructed:others\.some"),
    ("preview afterUpdate physics", "src/ui/combat/strikePreview.ts", r"else this\.motion\.physics\(w,m\)"),
    ("preload recovery files", "src/data/combat/strikeClips.ts", r"const recoveryFiles=\["),
    ("recovery fallbacks", "src/data/combat/animations.ts", r"const recoveryFallbacks"),
    ("engine location codes", "src/data/combat/animations.ts", r"const engineLocationCodes"),
    ("engine end-turn sign", "src/data/combat/animations.ts", r"Engine CSV turns use the opposite sign"),
    ("player continueWith", "src/game/combat/animation.ts", r"continueWith\(clip: AnimationClip\)"),
    ("player localJoints", "src/game/combat/animation.ts", r"localJoints\(\): readonly Vec3\[\]"),
    ("body rebasePelvis", "src/game/combat/body.ts", r"rebasePelvis\(endpoint: Vec2\)"),
    ("location applyCode", "src/game/combat/location.ts", r"applyCode\(code: number, base: Vec3\)"),
    ("transition protection", "src/game/combat/transitions.ts", r"case STATE\.MAT_ROLL"),
    ("cpu perception down", "src/game/combat/cpu/perception.ts", r"STATE\.MAT_ROLL\) return \"down\""),
    ("cpu writes its pad", "src/game/combat/Match.ts", r"control\.kind === \"cpu\""),
    ("cpu mash policy", "src/game/combat/cpu/policy.ts", r"Due mash in 49/50/51/52"),
    ("state ids", "src/game/combat/types.ts", r"MAT_ROLL"),
    ("lying physics wall radius", "src/game/combat/locomotion.ts", r"const sphere = wallSphere\(b\.position, b\.joints, minimum\)"),
    ("bootstrap hooks", "src/ui/combat/matchBootstrap.ts", r"const directedHooks: StrikePreviewHooks"),
    ("M10-08 gate", "tests/combat/cpuIntegration.test.ts", r"describe\(\"M10-08 CPU Enablement Gate\""),
    ("get-up phase test", "tests/combat/strikeClips.test.ts", r"plays both real get-up phases"),
]


def source_lines():
    out = []
    for label, rel, pat in SOURCE:
        path = c.REPO / rel
        rx = re.compile(pat)
        hits = [{"line": i + 1, "text": line.strip()[:220]}
                for i, line in enumerate(path.read_text().splitlines()) if rx.search(line)]
        out.append({"label": label, "file": rel, "hits": hits})
    return out


def main():
    work = Path(sys.argv[1])
    work.mkdir(parents=True, exist_ok=True)
    tables = {name: ac.read_csv(name) for name in CSVS if (ac.REF / name).exists()}
    res = {"tables_read": {k: len(v) for k, v in tables.items()}}

    states = {r["state_id"]: r for r in tables["nm-player-states.csv"]}
    keep = ("handler", "anvil_family_label", "label", "role", "multi_step", "accepts_input", "entered_from",
            "leaves_to", "timing_rule", "tag", "sample_animations", "notes")
    res["states"] = {s: {k: states[s][k] for k in keep if k in states[s]}
                     for s in ("48", "49", "78", "79", "153", "154", "155") if s in states}

    eng = {r["anim_id"]: r for r in tables["nm-engine-animations.csv"]}
    res["engine_animations"] = {str(f): eng.get(str(f)) for f in ENGINE_CLIPS}
    res["engine_animations_absent"] = [f for f in ENGINE_CLIPS if str(f) not in eng]

    bits = []
    for name in ("nm-match-results.csv", "nm-match-rules.csv"):
        for i, r in enumerate(tables[name]):
            text = " | ".join(f"{k}={v}" for k, v in r.items() if v)
            if "0x94" in text:
                bits.append({"table": name, "row": i + 2, "key": next(iter(r.values())),
                             "writes": [m.group(0) for m in re.finditer(r"[A-Za-z ]*\+?0x94 ?\|= ?0x[0-9A-Fa-f]+|"
                                                                          r"[A-Za-z ]*\+?0x94 ?\|= ?\d+|winner \|=\d+",
                                                                          text)]})
    res["result_bit_rows"] = bits
    slots = {r["slot"]: r for r in tables["nm-slot-map.csv"]}
    res["slot_235"] = slots.get("235")
    res["bit_readers"] = {
        "+0x94&1": "state 153 entered_from '49 (+0x94&1)' (nm-player-states)",
        "+0x94&4": "slot 235 standing taunts 'match-over flag 0x8016B599&0x40 and +0x94&4 (winner) in the ring'",
        "writers_of_bit_1": [b["key"] for b in bits if any(re.search(r"\|= ?1\b", w) for w in b["writes"])],
        "writers_of_bit_4": [b["key"] for b in bits if any(re.search(r"\|= ?4\b", w) for w in b["writes"])],
    }

    geom = ac.geometry_rows()
    res["ring_geometry_rows"] = {k: {kk: v[kk] for kk in ("area_location_bit", "x_min", "x_max", "z_min", "z_max",
                                                           "y_min", "y_max", "what_touching_it_allows", "tag", "notes")}
                                 for k, v in geom.items()
                                 if re.search(r"ropes, side 0|apron box|skirt|ring posts|steps|barricade|canvas|floor",
                                              k)}

    pat = re.compile(r"(^|[^0-9.x])153([^0-9]|$)|rolling (sideways )?on the mat|roll(s|ing)? (away|out|under)|"
                     r"rolling under", re.I)
    mentions = []
    for name, rows in tables.items():
        for i, r in enumerate(rows):
            text = " | ".join(f"{k}={v}" for k, v in r.items() if v)
            if pat.search(text):
                mentions.append({"table": name, "row": i + 2, "text": text[:400]})
    res["mentions_153_or_roll"] = mentions
    res["source"] = source_lines()
    res["summary"] = {
        "state_153": "Confirmed row: handler 0x8011f590, self, entered only from 49 when +0x94&1, leaves_to and "
                     "inputs not traced, timing 'anim 15-23' (the ten roll-family clips are 15, 18, 22 and 23 "
                     "updates long)",
        "bit_1": "Only the Pinfall result writes +0x94|=1 (the loser; the winner gets |=4). Slot 235 reads +0x94&4 "
                 "for the winner's automatic post-match taunt. Inferred: NM's 153 is the pinned loser's post-match "
                 "roll on the mat, not a gameplay roll-away",
        "gameplay_roll": "No CSV row ties 153 to a D-pad input, a get-up timer or an opponent position; a "
                         "player-driven roll-away is VPG design",
        "roll_out": "States 154/155 (rolling under the ropes, handler 0x8011fde8) exist; 12141/12142 have no "
                    "engine-animation row",
    }
    c.dump(res, work / "facts.json")
    print(f"facts: {len(res['engine_animations'])} engine rows ({len(res['engine_animations_absent'])} absent), "
          f"{len(bits)} +0x94 rows, {len(mentions)} mentions, {len(res['source'])} source anchors, "
          f"missing anchors {[s['label'] for s in res['source'] if not s['hits']]}")


if __name__ == "__main__":
    main()
