"""Source-table, documentation and HEAD-code facts for the 91/92, 93/94, 95/96, 102/103, 136/137 and 208/209 packet.

    python3 -I -B facts.py <work_dir>        -> <work_dir>/facts.json

Everything here is read, never inferred: CSV rows quoted verbatim (selected columns), documentation lines located by
pattern (file + line + text), and HEAD source constants extracted by regular expressions. Fails if an expected anchor
is missing, so a stale fact cannot slip into analysis.json.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ct_common as ct  # noqa: E402

STATE_IDS = (1, 3, 4, 10, 80, 81, 82, 85, 86, 89, 90, 91, 92, 93, 94, 95, 96, 100, 101, 102, 103, 105, 106, 107, 108,
             109, 121, 122, 123, 124, 125, 134, 135, 136, 137, 141, 149, 159, 160, 161, 162, 190, 194, 195, 208, 209)
SLOT_IDS = tuple(range(73, 96)) + (104, 105, 106, 107, 108, 109, 113, 118, 123, 131, 133, 141, 142, 159, 160, 161, 162,
                                    181, 185, 190, 200, 207, 287)
STATE_COLS = ("handler", "label", "role", "accepts_input", "entered_from", "leaves_to", "tag", "static_setter_targets",
              "sample_animations", "notes")
SLOT_COLS = ("category", "states", "input", "conditions", "tag", "notes")


def grep_doc(rel: str, pattern: str, limit: int = 3) -> list[dict]:
    text = (ct.REPO / rel).read_text().splitlines()
    rx = re.compile(pattern)
    hits = [{"file": rel, "line": i + 1, "text": line.strip()[:400]} for i, line in enumerate(text) if rx.search(line)]
    if not hits:
        raise SystemExit(f"facts: anchor {pattern!r} not found in {rel}")
    return hits[:limit]


def src(rel: str) -> str:
    return (ct.REPO / rel).read_text()


def must(rx: str, text: str, what: str, flags=0) -> re.Match:
    m = re.search(rx, text, flags)
    if not m:
        raise SystemExit(f"facts: HEAD anchor missing: {what}")
    return m


def numbers(s: str) -> list[int]:
    s = re.sub(r"//[^\n]*", "", s)
    return [int(x) for x in re.findall(r"\d+", s)]


def head_code() -> dict:
    types = src("src/game/combat/types.ts")
    state_block = must(r"export const STATE = \{(.*?)\} as const;", types, "STATE", re.S).group(1)
    state_ids = sorted({int(v) for v in re.findall(r":\s*(\d+)", state_block)})
    front = src("src/game/combat/frontLockup.ts")
    targets = must(r"const TARGET_STATES[^=]*= new Set\(\[(.*?)\]\)", front, "TARGET_STATES", re.S).group(1)
    trans = src("src/game/combat/transitions.ts")
    climb = must(r"case STATE\.TURNBUCKLE_CLIMB:\s*return (w\.step !== 3);", trans, "climb protection").group(1)
    rules = src("src/game/combat/grappleRules.ts")
    direct = numbers(must(r"DIRECT_CHAIN_SLOTS[^=]*= new Set\(\[(.*?)\]\)", rules, "DIRECT_CHAIN_SLOTS").group(1))
    rev = src("src/game/combat/reversals.ts")
    weak = numbers(must(r"CHAINED_WEAK_BACK[^=]*= Object\.freeze\(\[(.*?)\]\)", rev, "CHAINED_WEAK_BACK").group(1))
    strong = numbers(must(r"CHAINED_STRONG_BACK[^=]*= Object\.freeze\(\[(.*?)\]\)", rev, "CHAINED_STRONG_BACK").group(1))
    tb = numbers(must(r"CHAINED_TURNBUCKLE_FRONT[^=]*= new Set\(\[(.*?)\]\)", rev, "CHAINED_TURNBUCKLE_FRONT").group(1))
    chained_calls = len(re.findall(r'85,\s*86,\s*pair,\s*"chained"', rev))
    performer = bool(re.search(r"availableAttack\(actor\.moveset!, chosenSlot", rev))
    giant_fallback = must(r"const giantFallbackSlot = (.*?);", rev, "giantFallbackSlot").group(1)
    handoffs = src("src/data/combat/pairedHandoffs.ts")
    link_block = must(r"export const counterLinkPlacements.*?new Map\(\[(.*?)\]\);", handoffs, "counterLinkPlacements", re.S).group(1)
    link_records = [int(x) for x in re.findall(r"\[\s*(\d+),\s*\{\s*slot:", link_block)]
    endings = src("src/game/combat/moveEndings.ts")
    lying = numbers(must(r"const ACTOR_LYING_FILES[^=]*= new Set\(\[(.*?)\]\);", endings, "ACTOR_LYING_FILES", re.S).group(1))
    grapples = src("src/game/combat/grapples.ts")
    tb_src = src("src/game/combat/turnbuckle.ts")
    climb_d0 = float(must(r"point\.x - outward\.x \* ([\d.]+)", tb_src, "climb start radius").group(1))
    perch = int(must(r"const PERCH_FILE = (\d+);", tb_src, "PERCH_FILE").group(1))
    hold_perch = must(r"const HOLD_PERCH = (.*?);", tb_src, "HOLD_PERCH").group(1)
    loco = src("src/game/combat/locomotion.ts")
    return {
        "state_ids_defined": state_ids,
        "pair_states_absent": [s for s in (91, 92, 93, 94, 95, 96, 102, 103, 136, 137, 208, 209) if s not in state_ids],
        "grab_target_states": numbers(targets),
        "grab_targets_include_runners": all(s in numbers(targets) for s in (3, 4)),
        "grab_targets_include_turnbuckle_10": 10 in numbers(targets),
        "climb_in_transition_rule": climb,
        "direct_chain_slots": direct,
        "chained_weak_back": weak, "chained_strong_back": strong, "chained_turnbuckle_front": tb,
        "chained_link_states": [85, 86] if chained_calls else [], "chained_prepare_calls_85_86": chained_calls,
        "chained_link_moveset": "performer (actor.moveset)" if performer else "?",
        "giant_fallback_rule": giant_fallback,
        "counter_link_placement_records": link_records,
        "actor_lying_files": lying,
        "grapples_defines_states": sorted({int(x) for x in re.findall(r"\[\[(\d+),\"", grapples)}
                                         | {int(x) for x in re.findall(r"\[(\d+),\"(?:lock-up|performing|receiving)", grapples)}),
        "turnbuckle_climb_start_radius_cm": climb_d0, "perch_file": perch, "hold_perch_buttons": hold_perch,
        "whipped_runner_ignores_whipper_push": bool(re.search(r"other !== this\.whips\.get\(w\)\?\.whipper", loco)),
        "strong_whip_tracked": "strongWhip" in loco,
    }


def doc_refs() -> dict:
    return {
        "hfsm_pairs": grep_doc("docs/combat/HFSM-BLUEPRINT.md", r"All of these are pairs: .*91/92, 93/94, 95/96"),
        "hfsm_catches": grep_doc("docs/combat/HFSM-BLUEPRINT.md", r"Catches \.+ 91 / 92 whip catch"),
        "hfsm_counters": grep_doc("docs/combat/HFSM-BLUEPRINT.md", r"102 / 103 turnbuckle-strike counter"),
        "hfsm_turnbuckle": grep_doc("docs/combat/HFSM-BLUEPRINT.md", r"136 / 137 grab on a turnbuckle opponent"),
        "hfsm_chained": grep_doc("docs/combat/HFSM-BLUEPRINT.md", r"Chained \.+ 93 / 94 giant, 95 / 96 back"),
        "hfsm_options": grep_doc("docs/combat/HFSM-BLUEPRINT.md", r"208 / 209 lock-up option"),
        "hfsm_cage": grep_doc("docs/combat/HFSM-BLUEPRINT.md", r"cage \.+ 190, 194"),
        "reversals_strike_counter_102": grep_doc("docs/combat/REVERSALS.md", r"107.109"),
        "reversals_turnbuckle_grab": grep_doc("docs/combat/REVERSALS.md", r"Slots 141 / 142 aren't a reversal roll"),
        "reversals_giant_chained": grep_doc("docs/combat/REVERSALS.md", r"\*\*Chained grapples\*\*: when a finished move links"),
        "move_system_links": grep_doc("docs/combat/MOVE-SYSTEM.md", r"73.80 \(back grapples\)\|a random slot in that group of four, then 95 / 96"),
        "move_system_whip_catch": grep_doc("docs/combat/MOVE-SYSTEM.md", r"whip catch 91/92"),
        "back_grapple_decision_7": grep_doc("docs/animations/back-grapple-source-packet.md", r"Chained states:\*\* 95/96 sharing"),
        "back_grapple_decision_6": grep_doc("docs/animations/back-grapple-source-packet.md", r"Chained moveset:\*\* the owner's"),
        "back_grapple_approved": grep_doc("docs/animations/back-grapple-source-packet.md", r"All seven were approved as recommended"),
        "pickup_ps_d7": grep_doc("docs/combat/PICKUP-AND-STEPOVER-SPEC.md", r"PS-D7:\*\* 95/96"),
        "test_of_strength_c_right": grep_doc("docs/combat/TEST-OF-STRENGTH-SPEC.md", r"Its No Mercy pair `208/209` is untraced"),
        "bh_d2_c_right": grep_doc("docs/animations/back-hold-run-option-packet.md", r"`C-Right` \(`208/209`, mapping untraced\)"),
        "package_j_c_right": grep_doc("docs/combat/PACKAGE-J-CONTRACT-AUDIT.md", r"208/209` input mapping is untraced"),
        "giant159_unreachable": grep_doc("docs/animations/giant159-kc-followup-packet.md", r"Irish-whip grapples 86.95 \(states 91/92\)"),
        "transition_protection": grep_doc("docs/combat/TRANSITION-PROTECTION-AUDIT.md", r"(?i)turnbuckle|climb", 4),
        "handoff_next_work": grep_doc("docs/HANDOFF.md", r"58/59.*60/61", 2),
        "match_rules_cage": [{"file": "data/reference/no-mercy/nm-match-rules.csv", "line": i + 2, "text": row["option"] + ": " + row["effect"]}
                             for i, row in enumerate(ct.read_csv("nm-match-rules.csv")) if "Cage" in row["option"]],
    }


def link_records() -> list[dict]:
    """Every move record with a link into a grapple slot, and its owners among the 64 reference and 23 playable."""
    play_sets = {p["moveset"] for p in ct.playable()}
    owners: dict[int, list] = {}
    for wid, slots in ct.movesets().items():
        for slot, v in slots.items():
            owners.setdefault(v["master"], []).append((wid, slot))
    out = []
    for rec, row in sorted(ct.records().items()):
        link = int(row["link_slot"] or 0)
        if link not in (45, 50, 55, 60, 70, 73, 74, 75, 76, 77, 78, 79, 80, 81, 85, 108, 113, 118, 123):
            continue
        for mid, m in sorted(ct.masters().items()):
            if int(m["damage_record"]) != rec:
                continue
            o = owners.get(mid, [])
            out.append({"record": rec, "name": row["name"], "link": link, "master": mid,
                        "files": list(ct.master_files(mid)), "flags": row["flags_set"],
                        "slots": sorted({s for _, s in o}), "owners_64": len({w for w, _ in o}),
                        "owners_playable": sorted({w for w, _ in o if w in play_sets})})
    return out


def link_target_counts() -> dict:
    counts: dict[int, int] = {}
    for row in ct.records().values():
        link = int(row["link_slot"] or 0)
        if link:
            counts[link] = counts.get(link, 0) + 1
    return {str(k): v for k, v in sorted(counts.items())}


def git_facts() -> dict:
    def git(*args):
        return subprocess.run(["git", *args], cwd=ct.REPO, capture_output=True, text=True, check=True).stdout.strip()
    return {"base": git("log", "-1", "--format=%H %cs %s", "fcf8703a"),
            "back_grapple_packet_commit": git("log", "-1", "--format=%h %cs %s", "--", "docs/animations/back-grapple-source-packet.md"),
            "chained_link_code_commit": git("log", "-1", "--format=%h %cs %s", "-S", "prepareChainedLink(move: PairedMove", "--", "src/game/combat/reversals.ts")}


def main() -> None:
    work = Path(sys.argv[1])
    st, sl = ct.states(), ct.slot_rows()
    facts = {
        "states": {str(s): {k: st[s][k] for k in STATE_COLS} for s in STATE_IDS},
        "slots": {str(s): {k: sl[s][k] for k in SLOT_COLS} for s in SLOT_IDS},
        "links": link_records(),
        "link_target_counts": link_target_counts(),
        "head_code": head_code(),
        "docs": doc_refs(),
        "git": git_facts(),
    }
    ct.write_json(work / "facts.json", facts)
    hc = facts["head_code"]
    print(f"facts: {len(facts['links'])} link masters; absent pair states {hc['pair_states_absent']}; "
          f"grab targets include runners={hc['grab_targets_include_runners']} turnbuckle={hc['grab_targets_include_turnbuckle_10']}")


if __name__ == "__main__":
    main()
