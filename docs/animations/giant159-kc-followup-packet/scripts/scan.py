"""Part A scan: which playable paired-move receivers still lack a catalog placement (pure Python, read-only).

    python3 -I -B scan.py <work_dir>

Reads placement_scan.json (the runtime probe, placement_scan.probe.ts) and classifies every row by slot family:
whether the Production Singles runtime can reach it today (a selector and implemented states), with the evidence.
A derived front/turnbuckle reversal variant is reachable only when some playable defender's reversal style selects it
(`reversalVariantOffset`, profile parameter 1); slot 160 additionally needs the giant (Andre) as the defender.
Continuations and links are reachable when their parent is. Writes scan.json in work_dir.
"""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

sys.dont_write_bytecode = True

# (first, last, family, reachable, evidence). Reachable: "yes", "edge" (a rare timing case), "no".
FAMILIES = [
    (1, 4, "front weak A", "yes", "grappleRules lock-up picks; states 81/82 -> 85/86"),
    (5, 64, "front lock-up table", "yes", "grappleRules lock-up picks; derived variants via resolveLockupReversal"),
    (65, 69, "combo list", "no", "combo style only, no selector"),
    (70, 70, "front special", "yes", "lock-up Special!"),
    (71, 72, "combo / second special", "no", "no selector"),
    (73, 81, "back lock-up table", "yes", "back lock-up picks"),
    (82, 83, "combo / second special", "no", "no selector"),
    (84, 85, "back counter (defender's own)", "yes", "resolveLockupReversal hold.back -> 84/85 (non-giant defender)"),
    (86, 95, "Irish whip grapple", "no", "states 91/92 not implemented (state map)"),
    (96, 97, "double-team whip grapple", "no", "multi-man (131-133)"),
    (98, 103, "unused", "no", "never filled"),
    (104, 105, "running grapple", "no", "no selector for slots 104/105 in src/game/combat"),
    (106, 107, "unused", "no", "never filled"),
    (108, 128, "front turnbuckle table", "yes", "turnbuckle lock-up picks; derived variants via resolveLockupReversal"),
    (129, 129, "second turnbuckle special", "no", "frontGrappleClips returns a gap for 129"),
    (130, 138, "back turnbuckle table", "yes", "turnbuckle back lock-up picks"),
    (139, 139, "second turnbuckle special", "no", "frontGrappleClips returns a gap for 139"),
    (140, 140, "unused", "no", "never filled"),
    (141, 142, "turnbuckle counter grapple", "no", "states 136/137 not implemented"),
    (143, 144, "unused", "no", "never filled"),
    (145, 152, "apron lock-up tables", "yes", "grappleRules apron picks 145-147 / 149-151, reversals 148/152"),
    (153, 153, "test of strength", "no", "VPG feature plays its own clips, not the slot"),
    (154, 154, "ringside grapple", "yes", "slot 154 (156/157)"),
    (159, 162, "giant fallback", "yes", "Grapples.prepareMove giant substitution; reversals"),
    (163, 171, "double team / unused", "no", "multi-man"),
    (172, 175, "weak strikes (solo)", "solo", "actor file only"),
    (176, 179, "strong strikes 43/44", "no", "states 43/44 not implemented; standingStrikeChoice never returns 176-179"),
    (180, 181, "counter punch", "yes", "guardAnswer: 172/173 vs fresh guard -> 180/181 (defender owns)"),
    (182, 185, "kick catch follow-ups", "yes", "StrikeCounters 105/106"),
    (186, 186, "strong strike (solo)", "solo", "actor file only"),
    (187, 187, "strong strike counter", "yes", "guardAnswer 186 -> 187 (attacker owns)"),
    (188, 188, "strong strike (solo)", "solo", "actor file only"),
    (189, 189, "strong strike counter", "yes", "guardAnswer 188 -> 189"),
    (190, 190, "strong strike (solo)", "solo", "actor file only"),
    (191, 191, "strong strike counter", "yes", "guardAnswer 190 -> 191"),
    (192, 199, "running attack / its counter", "yes", "guardAnswer state 7, 192-198 -> +1 (odd slots); even slots solo"),
    (200, 203, "corner running attack / its counter", "edge", "200/202 need a corner target (state 24 or running into the "
     "corner, strikeInput.ts), which cannot be guarding (76/77) at contact"),
    (204, 206, "tree-of-woe strike / strong strike", "solo", "actor file only"),
    (207, 208, "whip corner counter / evasion", "solo", "strikeClipFiles plays 207/208 as solo"),
    (209, 216, "ground attacks 97/98", "no", "states 97/98 not implemented"),
    (217, 217, "recovering attack (solo)", "solo", "actor file only"),
    (218, 223, "apron strikes / stomps", "no", "states 31/33/41/42 not implemented (219 is solo)"),
    (224, 235, "entrances / taunts", "solo", "actor file only"),
    (252, 255, "armbar / choke reversals", "no", "no selector"),
    (256, 281, "dives", "solo", "turnbuckle.ts launches the actor file; 279-281 are double-team"),
    (282, 286, "unused / combo", "no", "no selector"),
    (287, 291, "outside substitution", "yes", "outsideSlot 287 (and its reversal variants)"),
]


def family(slot: int):
    for a, b, name, reach, why in FAMILIES:
        if a <= slot <= b:
            if slot % 2 == 0 and 192 <= slot <= 202:
                return name, "solo", "running strike (solo)"
            return name, reach, why
    return "continuation", "parent", "hold/pin continuation or link: reachable when its parent is"


def main() -> None:
    w = Path(sys.argv[1])
    probe = json.loads((w / "placement_scan.json").read_text())
    wrestlers = probe["wrestlers"]
    styles = sorted({x["reversalStyle"] for x in wrestlers})
    giants = [x for x in wrestlers if x["weightClass"] == 0x1000]
    giant_styles = sorted({x["reversalStyle"] for x in giants})
    rows_out, missing = [], defaultdict(lambda: {"owners": set(), "slots": set(), "routes": set(), "parents": set()})
    for wr in wrestlers:
        by_slot = {r["slot"]: r for r in wr["rows"]}
        reach: dict[int, str] = {}
        why_of: dict[int, tuple[str, str]] = {}
        # Variants selected by any playable defender's style (front/turnbuckle swaps; 159 only by a giant defender).
        selected = set()
        for r in wr["rows"]:
            if r.get("variantsByStyle"):
                use = giant_styles if r["slot"] == 159 else styles
                selected |= {r["variantsByStyle"][s] for s in use}
        for r in wr["rows"]:
            name, rch, why = family(r["slot"]) if r["via"] == "slot" else ("link/continuation", "no", "")
            if r["via"] == "slot" and r.get("derivedFrom") is not None and r["slot"] <= 162 and rch == "yes" \
                    and r["slot"] not in (84, 85, 148, 152, 162):
                rch = "yes" if r["slot"] in selected else "no"
                why = (f"selected by a playable defender style {styles}" if rch == "yes"
                       else f"no playable defender style {styles} selects it")
            reach[r["slot"]] = "no" if rch in ("solo", "parent") else rch
            why_of[r["slot"]] = (name, why)
        # Links, counter links and hold/pin continuations inherit reachability from any reachable parent.
        parents = defaultdict(list)
        for a, b, kind in wr["edges"]:
            parents[b].append([a, kind])
        rank = {"no": 0, "edge": 1, "yes": 2}
        changed = True
        while changed:
            changed = False
            for a, b, kind in wr["edges"]:
                if b in reach and rank[reach[a]] > rank[reach[b]]:
                    reach[b] = reach[a]
                    why_of[b] = (why_of[b][0], f"{kind} from slot {a}")
                    changed = True
        for r in sorted(wr["rows"], key=lambda r: r["slot"]):
            name, why = why_of[r["slot"]]
            rch = reach[r["slot"]] if family(r["slot"])[1] != "solo" or r["via"] != "slot" else "solo"
            if r.get("noAnimation"):
                continue
            row = {"wrestler": wr["id"], "slot": r["slot"], "via": r["via"], "from": r["from"], "parents": parents.get(r["slot"], []),
                   "family": name,
                   "reachable": rch, "evidence": why, "record": r["record"], "name": r["name"],
                   "files": [r["actorFile"], r["receiverFile"]], "placement": r["receiverPlacement"],
                   "gaps": [g for g in (r["actorGap"], r["receiverGap"]) if g], "ending": r["ending"],
                   "endingError": r["endingError"]}
            rows_out.append(row)
            if r["receiverFile"] is not None and not r["receiverGap"] and r["receiverPlacement"] is None:
                m = missing[(r["receiverFile"], r["record"], r["name"], r["actorFile"])]
                m["owners"].add(wr["id"])
                m["slots"].add(r["slot"])
                m["routes"].add((r["slot"], rch, name, r["via"], r["from"]))
                m["parents"] |= {(wr["id"], a, kind) for a, kind in parents.get(r["slot"], [])}
    out_missing = []
    for (rf, rec, nm, af), m in sorted(missing.items(), key=lambda kv: (min(kv[1]["slots"]), kv[0][0])):
        levels = {x[1] for x in m["routes"]}
        level = "yes" if "yes" in levels else "edge" if "edge" in levels else "no"
        out_missing.append({"receiver_file": rf, "actor_file": af, "record": rec, "name": nm, "slots": sorted(m["slots"]),
                            "owners": sorted(m["owners"]), "reachable": level,
                            "routes": sorted([list(x) for x in m["routes"]], key=lambda x: (x[0], str(x[4]))),
                            "parents": sorted([list(x) for x in m["parents"]])})
    raw_count = len({(r["files"][1], r["record"], r["placement"]["status"]) for r in rows_out
                  if r["placement"] and r["placement"]["raw"] and r["reachable"] in ("yes", "edge")})
    summary = {
        "playable": len(wrestlers), "playable_reversal_styles": styles, "giants": [g["id"] for g in giants],
        "rows": len(rows_out),
        "missing_receivers_total": len(out_missing),
        "missing_receivers_reachable": [m["receiver_file"] for m in out_missing if m["reachable"] == "yes"],
        "missing_receivers_edge": [m["receiver_file"] for m in out_missing if m["reachable"] == "edge"],
        "missing_receivers_unreachable": len([m for m in out_missing if m["reachable"] == "no"]),
        "reachable_receivers_with_raw_placement": raw_count,
        "ending_errors_reachable": sorted({(r["wrestler"], r["slot"], r["endingError"]) for r in rows_out
                                           if r["endingError"] and r["reachable"] == "yes"}),
    }
    (w / "scan.json").write_text(json.dumps({"families": [list(f) for f in FAMILIES], "summary": summary,
                                             "missing": out_missing, "rows": rows_out}, indent=1) + "\n")
    print(f"scan: {len(out_missing)} receivers without placement, reachable {summary['missing_receivers_reachable']}, "
          f"edge {summary['missing_receivers_edge']}")


if __name__ == "__main__":
    main()
