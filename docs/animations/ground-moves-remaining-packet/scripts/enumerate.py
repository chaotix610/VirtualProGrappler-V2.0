"""Population, identities, timing and owners of the 71 remaining ground receivers (pure Python).

    python3 -I -B enumerate.py <work_dir>        # writes <work_dir>/enum.json

The population is every catalog entry under `moves/ground/` with `role: "target"` whose placement status is not
`likely` (3 `hypothesis` + 68 `assumed`). Each receiver is joined to the No Mercy masters that play it
(nm-master-moves.csv), their records (nm-move-data.csv), timing rows (nm-move-timing.csv), the 64 reference movesets
(nm-resolved-movesets.csv), the 23 playable Singles wrestlers (singlesRoster.ts donors) and the hold-continuation rule
of src/data/combat/movesets.ts (continuation = master + 1 when the parent is in reference-setup.json
continuationParents / emptyContinuationParents).
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from gm_common import *  # noqa: E402,F403

SETUP = json.loads((REPO / "data/combat/reference-setup.json").read_text())
HOLD_PARENTS = set(SETUP["continuationParents"]) | set(SETUP["emptyContinuationParents"])
FILE_MAP = {int(e["file"]): e["clipId"] for e in
            json.loads((REPO / "data/animations/animation-file-map.json").read_text())["animations"]}


def population() -> list[dict]:
    out = []
    for a in c.catalog():
        p = a.get("placement")
        if "moves/ground/" not in a.get("path", "") or a.get("role") != "target" or not p or p["status"] == "likely":
            continue
        out.append(a)
    return sorted(out, key=lambda a: a["path"])


def file_of(entry_id: str) -> int:
    files = [f for f, e in c.file_entries().items() if e["id"] == entry_id]
    assert len(files) == 1, (entry_id, files)
    return files[0]


def kind_of(rec: dict) -> str:
    flags = int(rec["flags_hex"], 16)
    if flags & 0x400:
        return "pin_hold" if flags & 0x200 else "submission"
    if "ends_in_a_pin" in rec["flags_set"] or flags & 0x200:
        return "pin"
    return "release"


def is_hold(m: int) -> bool:
    """A master whose record ends in a hold or pin with a +1 continuation master (moveEndings.ts flags)."""
    ms, recs = c.masters(), c.records()
    if m not in ms or m + 1 not in ms or not I(ms[m + 1]["attacker_anim_file"]) or not I(ms[m]["attacker_anim_file"]):
        return False
    rec = recs[int(ms[m]["damage_record"])]
    return kind_of(rec) != "release" and int(ms[m + 1]["family_base"]) == int(ms[m]["family_base"])


def masters_by_file(key: str) -> dict[int, list[int]]:
    out: dict[int, list[int]] = {}
    for m in c.masters().values():
        f = I(m[key])
        if f:
            out.setdefault(f, []).append(int(m["master_id"]))
    return out


def owners() -> tuple[dict[int, list], dict[int, list]]:
    """master -> [(reference wrestler, slot)] and master -> [(playable wrestler, slot)]."""
    ref: dict[int, list] = {}
    for wid, slots in c.resolved_slots().items():
        for s, (m, _, _) in slots.items():
            ref.setdefault(m, []).append([wid, s])
    play: dict[int, list] = {}
    for w in c.playable():
        for s, (m, _, _) in c.resolved_slots()[w["moveset_from"]].items():
            play.setdefault(m, []).append([w["id"], s])
    return ref, play


def main(w: Path) -> None:
    pop = population()
    assert len(pop) == 71, len(pop)
    by_recv, ms, recs = masters_by_file("receiver_anim_file"), c.masters(), c.records()
    ref_own, play_own = owners()
    cats = {}
    for a in c.catalog():
        for use in a.get("moves") or []:
            if use.get("category_id") is not None:
                cats.setdefault(int(use["record"]), set()).add(int(use["category_id"]))
    receivers, units = [], {}
    for a in pop:
        rf = file_of(a["id"])
        actor = next(x for x in c.catalog() if x["id"] == a["pair"]["actor_id"])
        af = file_of(actor["id"])
        tm = c.timing_rows()
        masters = sorted(by_recv.get(rf, []))
        assert masters, rf
        roles = set()
        for m in masters:
            M = ms[m]
            base = int(M["family_base"])
            if m == base:
                roles.add("opener")
            elif m - 1 in ms and is_hold(m - 1):
                roles.add("continuation")
        receivers.append({
            "file": rf, "id": a["id"], "path": a["path"], "name": a["name"], "actor_file": af,
            "actor_id": actor["id"], "actor_path": actor["path"],
            "pair_actor_path": a["pair"]["actor_path"], "actor_path_matches": a["pair"]["actor_path"] == actor["path"],
            "folder": "/".join(a["path"].split("/")[2:4]) if "reversals" not in a["path"] else "reversals",
            "placement_today": a["placement"], "status_today": a["placement"]["status"].split(":")[0],
            "masters": masters, "roles": sorted(roles),
            "identity": {f: ("file-map" if f in FILE_MAP else "catalog-moves-use") for f in (af, rf)},
            "timing_rows": {f: f in tm for f in (af, rf)},
        })
    # Opener units: family-base masters whose receiver or continuation receiver is in the population.
    pop_files = {r["file"] for r in receivers}
    for m, M in sorted(ms.items()):
        if m != int(M["family_base"]) or not I(M["attacker_anim_file"]):
            continue
        rf, nxt = int(M["receiver_anim_file"]), ms.get(m + 1)
        cont = None
        if is_hold(m) and nxt and I(nxt["attacker_anim_file"]):
            cont = [int(nxt["attacker_anim_file"]), int(nxt["receiver_anim_file"])]
        rec = recs[int(M["damage_record"])]
        category = sorted(cats.get(int(M["damage_record"]), []))
        ground = [k for k in category if k in CATEGORY_SLOT]
        if not ground or not (rf in pop_files or (cont and cont[1] in pop_files)):
            continue
        units[m] = {
            "master": m, "name": rec["name"].replace("(( no name OK ))", "").strip(), "record": int(M["damage_record"]),
            "files": [int(M["attacker_anim_file"]), rf], "kind": kind_of(rec), "flags": rec["flags_hex"],
            "categories": category, "slot": CATEGORY_SLOT[ground[0]],
            "class": cls_name(CATEGORY_CLASS[ground[0]]) if ground[0] in CATEGORY_CLASS else None,
            "continuation_master": m + 1 if cont else None, "continuation_files": cont,
            # movesets.ts allocates a continuation slot only for reference-setup.json hold parents.
            "hold_parent_in_reference_setup": m in HOLD_PARENTS if cont else None,
            "reference_owners": ref_own.get(m, []), "playable_owners": play_own.get(m, []),
        }
    # Every continuation receiver of the population lists all parents that reach it (master + 1 rule), including
    # standing-origin reversal variants (derived slots) that share the clip.
    shared = []
    for r in receivers:
        if "continuation" not in r["roles"]:
            continue
        for m in r["masters"]:
            p = m - 1
            if p not in ms or not is_hold(p):
                continue
            P_ = ms[p]
            base = int(P_["family_base"])
            shared.append({"continuation_master": m, "continuation_files": [r["actor_file"], r["file"]],
                           "parent_master": p, "parent_files": [int(P_["attacker_anim_file"]), int(P_["receiver_anim_file"])],
                           "family_base": base, "variant": (p - base) // 2 if p != base else 0,
                           "family_name": recs[int(ms[base]["damage_record"])]["name"],
                           "hold_parent_in_reference_setup": p in HOLD_PARENTS,
                           "reference_owners_of_base": ref_own.get(base, []),
                           "playable_owners_of_base": play_own.get(base, [])})
    # Continuations of population openers that are already `likely` (shared receivers outside the population).
    for u in units.values():
        cf = u["continuation_files"]
        if cf and cf[1] not in pop_files:
            u["continuation_shared_likely"] = {"file": cf[1], "placement": c.entry(cf[1])["placement"],
                                               "other_parents": sorted({int(ms[m - 1]["attacker_anim_file"]) for m in
                                                                        by_recv.get(cf[1], []) if m - 1 in ms and is_hold(m - 1)} -
                                                                       {u["files"][0]})}
    covered = {f for u in units.values() for f in [u["files"][1]] + ([u["continuation_files"][1]] if u["continuation_files"] else [])}
    missing = sorted(pop_files - covered)
    assert not missing, missing
    counts = {}
    for r in receivers:
        key = "reversals" if r["folder"] == "reversals" else r["path"].split("/")[2]
        counts.setdefault(key, {}).setdefault(r["status_today"], 0)
        counts[key][r["status_today"]] += 1
    write_json(w / "enum.json", {"receivers": receivers, "units": [units[k] for k in sorted(units)],
                                 "shared_continuation_parents": shared, "counts": counts,
                                 "hold_parents_missing": sorted(({s["parent_master"] for s in shared}
                                                                 | {u["master"] for u in units.values() if u["continuation_files"]})
                                                                - HOLD_PARENTS)})
    print(f"enumerate: {len(receivers)} receivers, {len(units)} opener units, {len(shared)} continuation parent links")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
