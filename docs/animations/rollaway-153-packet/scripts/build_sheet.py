"""Stitch the Blender tiles from <work_dir>/raw into the packet's JPEG contact sheets.

    python3 -I build_sheet.py <work_dir> <screenshots_dir>

Each sheet row is one manifest row (one clip, one chain, one seam or one arena scenario). Its caption is built
from measure.json / study.json, and each tile carries the title blender_study.py gave it. Writes
<work_dir>/sheets.json (file, rows, pixel size).
"""
import json
import os
import sys
import textwrap

from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
BODY = ("Bodies are each animation GLB's own reference skinned mesh (698 vertices) at the sample the engine draws. "
        "Engine +Z points up the image in the top views; 'axis' views look along the body axis.")


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def family_label(fid, m):
    ident, mo = m["identities"][fid], m["motion"][fid]
    name = ident["animation_name"] if ident["csv"] else f"{ident['animation_name']} (no CSV row)"
    p = mo["posture_first_mid_last"]
    trav = mo["pelvis_travel_m"]
    end = f", CSV end code {ident['csv']['end_code']}" if ident["csv"] else ""
    return (f"{fid} {name}: {mo['samples']} samples, {mo['phase_length']} updates{end}; {p[0]} -> {p[1]} -> {p[2]}; "
            f"roll {mo['roll_deg_total']} deg; authored pelvis travel x {trav[0]} m, y {trav[1]} m; "
            f"lowest vertex {round(-mo['mesh_min_y_m']['min'] * 100, 1)} cm below the mat")


def chain_label(row, m):
    ch = m["chains"][row["plan"]]
    hand = "; ".join(f"u{h['update']} {h['from']}->{h['to']} {h['mean_cm']}/{h['max_cm']} cm" for h in ch["handoffs"])
    return (f"{row['plan']} [{' -> '.join(map(str, ch['phases']))}], {ch['updates']} updates: seams (mean/max) {hand}; "
            f"pelvis travel {ch['pelvis_travel_m']} m; ends {ch['end_posture']}")


def seam_label(row):
    a, t = row["as_is"], row["turned"]
    return (f"{row['from']} last drawn -> {row['to']} first ({row['group']}): as-is {a['mean_cm']}/{a['max_cm']} cm "
            f"(pelvis xz {a['pelvis_xz_cm']} cm); turned {t['turn_deg']} deg + pelvis rebase {t['mean_cm']}/"
            f"{t['max_cm']} cm (mean/max joint distance). Orange = outgoing, blue = incoming.")


def arena_label(key, m, s):
    meta, st = m["scenarios"][key], s["scenarios"][key]
    hits = ", ".join(f"{g} {len(u)}" for g, u in sorted(st["overlap_updates"].items()) if g != "platform" and u)
    push = "transit (no wall push)" if meta["transit"] else (
        f"wall push {meta['total_push_cm']} cm total (first at u{meta['first_push_update']})")
    return (f"{key}: start pelvis {meta['start_pelvis_m']} m, yaw {meta['yaw_deg']} deg, {meta['updates']} updates, "
            f"{push}; pelvis end {meta['pelvis_end_m']} m; BVH overlap updates: {hits or 'none beyond the mat'}; "
            f"platform penetration {st['max_platform_penetration_cm']} cm")


def build(raw, out_path, rows, title, legend):
    f_title, f_text, f_tile = font(BOLD, 20), font(FONT, 14), font(FONT, 13)
    tile = Image.open(os.path.join(raw, rows[0]["tiles"][0]["file"])).size
    cols = max(len(r["tiles"]) for r in rows)
    width = max(cols * tile[0], 960)
    chars = max(60, width // 8)
    head = [title] + textwrap.wrap(legend, chars)
    head_h = 34 + 20 * (len(head) - 1) + 10
    wrapped = [textwrap.wrap(r["label"], chars) for r in rows]
    height = head_h + sum(10 + 18 * len(w) + tile[1] for w in wrapped)
    sheet = Image.new("RGB", (width, height), "white")
    d = ImageDraw.Draw(sheet)
    d.text((8, 6), head[0], fill="black", font=f_title)
    for i, line in enumerate(head[1:]):
        d.text((8, 34 + 20 * i), line, fill=(60, 60, 60), font=f_text)
    y = head_h
    for r, lines in zip(rows, wrapped):
        d.line([(0, y + 2), (width, y + 2)], fill=(170, 170, 170))
        for i, line in enumerate(lines):
            d.text((8, y + 6 + 18 * i), line, fill="black", font=f_text)
        y += 10 + 18 * len(lines)
        for c, t in enumerate(r["tiles"]):
            im = Image.open(os.path.join(raw, t["file"])).convert("RGB")
            sheet.paste(im, (c * tile[0], y))
            d.text((c * tile[0] + 6, y + 4), t["title"], fill="black", font=f_tile)
        y += tile[1]
    sheet.save(out_path, quality=86, optimize=True)
    return {"file": os.path.basename(out_path), "rows": [r["id"] for r in rows], "size": [width, height]}


def grouped(manifest):
    rows = []
    for e in manifest:
        if not rows or rows[-1]["id"] != e["row"]:
            rows.append({"id": e["row"], "tiles": []})
        rows[-1]["tiles"].append(e)
    return rows


def main():
    work, out = sys.argv[1], sys.argv[2]
    raw = os.path.join(work, "raw")
    m = json.load(open(os.path.join(work, "measure.json")))
    s = json.load(open(os.path.join(work, "study.json")))
    prep = json.load(open(os.path.join(work, "prepare.json")))
    man = {k: grouped(json.load(open(os.path.join(raw, f"{k}_manifest.json"))))
           for k in ("family", "chains", "seams", "arena")}
    os.makedirs(out, exist_ok=True)

    fam = man["family"]
    for r in fam:
        r["label"] = family_label(r["id"][3:], m)
    plans = {r["id"]: r for r in prep["rows"]["chains"]}
    chains = man["chains"]
    for r in chains:
        r["plan"] = plans[r["id"]]["plan"]
        r["label"] = chain_label(r, m)
    seam_meta = {r["id"]: r for r in prep["rows"]["seams"]}
    seams = man["seams"]
    for r in seams:
        r["label"] = seam_label(seam_meta[r["id"]])
    keys = list(prep["scenarios"])
    arena = man["arena"]
    for r in arena:
        r["label"] = arena_label(keys[int(r["id"][2:])], m, s)

    in_ring = [r for r in chains if "out" not in r["plan"].split(",")[0] and "roll out" not in r["plan"]]
    out_rows = [r for r in chains if r not in in_ring]
    sheets = [
        ("roll_family.jpg", fam,
         "State-153 roll family 12135-12140, kinds 12204/12218/12229/12243 and the unidentified roll-outs 12141/12142",
         BODY + " Five samples per clip seen along the body axis (clip frame, mat at the bottom edge), plus a top "
                "view of every sample (pelvis travel visible as the spread)."),
        ("exit_chains.jpg", in_ring,
         "Roll-away chains in the ring: entry, roll cycle, exit and get-up, per engine update (proposed turn/rebase)",
         BODY + " Tiles are 3/4 views at the listed update "
                "(u = update, s = clip sample); the last tile is a top view of every third update."),
        ("rollout_chains.jpg", out_rows,
         "Roll-out chains: entry and the unidentified 12141/12142 roll under the bottom rope to the floor (side view)",
         BODY + " Seen along the body axis: lateral travel runs across the tile, the floor plane is drawn 0.90 m below the mat; the drop happens "
                "after about 1.0-1.2 m of travel. Last tile: top view of every third update."),
        ("seams.jpg", seams,
         "Seams: as-is engine handoff versus the proposed turn + pelvis rebase",
         BODY + " Columns: as-is along the axis, as-is top, turned along the axis, turned top. A handoff seam is the "
                "jump between the outgoing clip's last drawn sample and the incoming clip's first sample."),
        ("arena_clearance.jpg", arena,
         "Arena clearance: engine-corrected roll paths against ring-standard.glb, the combat floor walls and posts",
         "Blender 5.0.1 BVH study per update. Column 1: top view, grey every 4th update, orange first, blue last. "
         "Columns 2-5: 3/4 views. Ring props: platform, ropes (red), posts and turnbuckles; floor obstacles are "
         "4 cm slabs on the combat floor walls (skirt 0.90 m, steps 0.60 m, barricade 1.00 m)."),
    ]
    made = [build(raw, os.path.join(out, name), rows, title, legend) for name, rows, title, legend in sheets]
    for e in made:
        print(f"{e['file']}: {len(e['rows'])} rows, {e['size'][0]}x{e['size'][1]}")
    json.dump(made, open(os.path.join(work, "sheets.json"), "w"), indent=1)


main()
