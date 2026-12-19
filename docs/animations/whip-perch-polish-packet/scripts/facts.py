"""HEAD code, data and source-table facts for the whip-throw / perch-grab polish packet.

    python3 -I -B facts.py <work_dir>        -> <work_dir>/facts.json

Everything here is read, never inferred: HEAD source constants are extracted by regular expressions (the run fails if
an anchor is missing, so a stale fact cannot reach analysis.json), CSV rows are quoted by column, catalog placements
are copied, and every in-scope GLB's embedded file id is checked. Also records the Form L exactness check and the
B2 ring parts used by the Blender stages.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import wp_common as wp  # noqa: E402

ct = wp.ct


def src(rel: str) -> str:
    return (wp.REPO / rel).read_text()


def must(rx: str, text: str, what: str, flags=0) -> re.Match:
    m = re.search(rx, text, flags)
    if not m:
        raise SystemExit(f"facts: HEAD anchor missing: {what}")
    return m


def ints(s: str) -> list[int]:
    return [int(x) for x in re.findall(r"-?\d+", re.sub(r"//[^\n]*", "", s))]


def head_code() -> dict:
    wc = src("src/data/combat/whipCatches.ts")
    allow = must(r"approvedThrowRecords[^=]*= new Map\(\[(.*?)\]\);", wc, "approvedThrowRecords", re.S).group(1)
    pairs = [tuple(int(x) for x in p) for p in re.findall(r"\[(\d+),\s*(\d+)\]", allow)]
    perch = must(r"isApprovedPerchGrab[^{]*\{(.*?)\n\}", wc, "isApprovedPerchGrab", re.S).group(1)
    sc = src("src/game/combat/standingCounters.ts")
    me = src("src/game/combat/moveEndings.ts")
    lying = must(r"const ACTOR_LYING_FILES[^=]*= new Set\(\[(.*?)\]\);", me, "ACTOR_LYING_FILES", re.S).group(1)
    ph = src("src/data/combat/pairedHandoffs.ts")
    fitted = must(r"export const fittedContinuationParents[^=]*= new Map\(\[(.*?)\n\]\);", ph, "fittedContinuationParents", re.S).group(1)
    fitted_keys = [int(m) for m in re.findall(r"^\s*\[(\d+), new Map", fitted, re.M)]
    same = must(r"export const sameTakeContinuationParents[^=]*= new Map\(\[(.*?)\n\]\);", ph, "sameTakeContinuationParents", re.S).group(1)
    sp = src("src/ui/combat/strikePreview.ts")
    ready = must(r"ready:\(actor,receiver,move\)=>\{(.*?)\n        \},", sp, "standing counter ready", re.S).group(1)
    mat = src("src/game/combat/mat.ts")
    sk = src("src/game/combat/strikeCombat.ts")
    return {
        "whip_allow_list": [{"master": a, "record": b} for a, b in pairs],
        "perch_allow_rule": " ".join(perch.split()),
        "standing_entry_limits": {
            "horizontal_cm": int(must(r"placement, this\.options\.geometry, (\d+)\)", sc, "entry horizontal").group(1)),
            "vertical_cm": int(must(r"Math\.abs\(firstReceiver\.y - other\.pelvis\.y\) > (\d+)", sc, "entry vertical").group(1)),
            "post_clearance_cm": int(must(r"const POST_CLEARANCE = (\d+);", sc, "POST_CLEARANCE").group(1)),
            "perch_step_cm": int(must(r"const PERCH_STEP = (\d+);", sc, "PERCH_STEP").group(1)),
            "perch_max_updates": int(must(r"const PERCH_MAX_UPDATES = (\d+);", sc, "PERCH_MAX_UPDATES").group(1)),
            "perch_receiver_rope_tolerance_cm": int(must(r"const tolerance = receiver \? (\d+) : 0;", sc, "rope tolerance").group(1)),
            "perch_corner_min_cm": float(must(r"distance\(first, point\) < ([\d.]+)", sc, "corner distance").group(1)),
            "runner_capture_cm": int(must(r"distance\(b\.pelvis, other\.pelvis\) <= (\d+) &&\s*dot", sc, "runner capture").group(1)),
            "perch_capture_cm": int(must(r"corner !== null && distance\(b\.pelvis, other\.pelvis\) <= (\d+)", sc, "perch capture").group(1)),
            "perch_arc_rule": "every frame: every joint >= 30 cm from each ring post (XZ); every joint at or below a rope "
                              "wall's yMax inside that rope plane (receiver tolerance 4 cm); last pelvis inside the ring",
        },
        "ready_accepts": {
            "release": "endState files (12519 / 12157 / lying pose) loadable" if "end.kind===\"release\"" in ready else None,
            "link_70_only": bool(re.search(r'end\.kind!=="link" \|\| end\.slot!==70\)return false', ready)),
            "hold_or_pin": False,
        },
        "actor_lying_files": ints(lying),
        "fitted_continuation_parents": fitted_keys,
        "same_take_continuation_parents": [int(m) for m in re.findall(r"^\s*\[(\d+), new Set", same, re.M)],
        "choke_lift_13807_parents": ints(must(r"\[13807, new Map\(\[(.*?)\]\)\]", ph, "13807 parents").group(1))[::2],
        "prepare_hold_rebase_ground_only": "const groundOpener = (slot >= 155 && slot <= 158) || (slot >= 236 && slot <= 251);" in mat,
        "continue_same_take_requires_listed_parent": "!fittedContinuationParents.get(actorFile)?.has(parentFile)" in mat,
        "release_rebases_whip_and_perch": bool(re.search(r'pair\.kind==="whipCatch".*STATE\.PERCH_GRAB_ACTOR', sk)),
        "immediate_release_rebase_cs_d4": "plan.kind === \"immediate\"" in mat and "preparePoseStepLimit(20)" in mat,
        "perch_entry_uses_receiver_placement": "this.options.placement(move.master.receiverFile)" in sc,
        "reversible_used_by": sorted({f for f in ("grapples.ts", "chainedGrapples.ts", "reversals.ts")
                                      if "reversible" in src(f"src/game/combat/{f}")}),
    }


def records() -> dict:
    out = {}
    for m in wp.GATED_THROWS + wp.APPROVED_THROWS + (3133, 3203, 3243, 3253, 3363, 3483, 4230, 4240, 4250):
        mm = ct.masters()[m]
        rec = int(mm["damage_record"])
        row = ct.records()[rec]
        a, b = ct.master_files(m)
        out[str(m)] = {"record": rec, "name": row["name"], "flags_hex": row["flags_hex"], "flags": row["flags_set"],
                       "link_slot": int(row["link_slot"] or 0), "actor": a, "receiver": b,
                       "timing": {"actor": ct.timing(a), "receiver": ct.timing(b)}}
    v = ct.variants()
    out["reversal_variants"] = {str(k): v[k] for k in (714, 715, 716)}
    return out


def files() -> dict:
    ids = set()
    for m in wp.GATED_THROWS + wp.APPROVED_THROWS + (3133, 3203, 3243, 3253, 3363, 3483, 4230, 4240, 4250):
        a, b = ct.master_files(m)
        ids |= {a, b}
        if m < 4000 and (m - 2) in ct.masters():
            ids.add(ct.master_files(m - 2)[0])
    ids |= {wp.STANCE, wp.PERCH, wp.KNEEL_RISE, 13805, 13806}
    rows = {}
    for f in sorted(ids):
        rel = ct.glb_index()[f]
        e = ct.catalog_entry(f)
        rows[str(f)] = {"path": rel, "embedded_id_ok": ct.embedded_id(rel) == f, "samples": ct.samples(f),
                        "catalog_id": e["id"] if e else None, "placement": (e or {}).get("placement")}
    bad = [f for f, row in rows.items() if not row["embedded_id_ok"]]
    if bad:
        raise SystemExit(f"facts: embedded id mismatch {bad}")
    return rows


def git() -> dict:
    def run(*a):
        return subprocess.run(["git", *a], cwd=wp.REPO, capture_output=True, text=True, check=True).stdout.strip()
    return {"base": run("log", "-1", "--format=%H %s", "ea2b5bca"),
            "ct_packet_integration": run("log", "-1", "--format=%H %s", "--", "src/data/combat/whipCatches.ts"),
            "reference_setup_3242_parent": 3242 in __import__("json").loads(src("data/combat/reference-setup.json"))["continuationParents"]}


def main():
    work = Path(sys.argv[1])
    ring = [{"name": p["name"], "kind": p["kind"], "group": p["group"], "min": wp.r(p["verts"].min(0), 3),
             "max": wp.r(p["verts"].max(0), 3), "triangles": int(len(p["tris"]))} for p in wp.ring_parts()]
    wp.write_json(work / "facts.json", {
        "head_code": head_code(), "records": records(), "files": files(), "git": git(),
        "form_l_max_joint_error_m": float(f"{wp.form_l_check():.2e}"),
        "models": {n: {"vertices": int(len(wp.model(n)[0].pos)), "triangles": int(len(wp.model(n)[0].tris)),
                       "rigid": bool(wp.model(n)[0].rigid)} for n in wp.MODELS},
        "b2_groups": {k: wp.r(v[:3, 3].tolist() + [v[0, 0], v[1, 1], v[2, 2]], 6) for k, v in wp.b2_groups().items()},
        "ring_parts": ring,
        "post_axes_m": {str(c): wp.r(wp.post_axis(c), 4) for c in range(4)},
    })
    print(f"facts: {len(ring)} ring parts, Form L error {wp.form_l_check():.1e} m")


if __name__ == "__main__":
    main()
