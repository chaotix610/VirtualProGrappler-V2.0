"""Combine render_evidence() frames into one labelled sheet per (pair, placement): rows = views, columns = moments."""
import collections, json, pathlib, re, sys
from PIL import Image, ImageDraw

review = pathlib.Path(__file__).resolve().parents[1]
shots = review / "screenshots"
decisions = {d["file"]: d for d in json.loads((review / "placements.json").read_text())["entries"]}
groups = collections.defaultdict(dict)
for p in shots.glob("*_f[0-9][0-9][0-9].png"):
    fid, tag, view, frame = re.match(r"(\d+)_(\w+?)_(side|front34|top)_f(\d+)\.png", p.name).groups()
    groups[(int(fid), tag)].setdefault(view, {})[int(frame)] = p
tile, head = 220, 18
for (fid, tag), views in sorted(groups.items()):
    order = [v for v in ("side", "front34", "top") if v in views]
    frames = sorted({f for v in views.values() for f in v})
    sheet = Image.new("RGB", (tile * len(frames), head + (tile + head) * len(order)), "white")
    d = ImageDraw.Draw(sheet)
    dec = decisions[fid]
    if tag == "final":
        t, yaw, label = dec["translation_m"], dec["yaw_degrees"], dec["status"]
    else:
        c = dec["candidates"][int(tag.removeprefix("rejected"))]
        t, yaw, label = c["translation_m"], c["yaw_degrees"], "REJECTED candidate"
    d.text((4, 2), f"{fid} {dec['id']}  t={t} m  yaw={yaw}  [{label}]  blue=actor red=target", fill="black")
    for r, v in enumerate(order):
        y0 = head + r * (tile + head)
        for c, f in enumerate(frames):
            d.text((c * tile + 4, y0 + 2), f"{v} frame {f}", fill="black")
            if f in views[v]:
                im = Image.open(views[v][f]).convert("RGBA")
                bg = Image.new("RGBA", im.size, "white"); bg.alpha_composite(im)
                sheet.paste(bg.convert("RGB").resize((tile, tile)), (c * tile, y0 + head))
    out = shots / f"{fid}_{tag}.jpg"
    sheet.save(out, quality=82)
    print(out.name)
if "--prune" in sys.argv:
    for p in shots.glob("*_f[0-9][0-9][0-9].png"):
        p.unlink()
