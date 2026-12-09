"""Combine blender_grapple.render() frames into one labelled sheet per (pair, tag): rows = views, columns = frames.

Run with system Python + Pillow:  python3 contact_sheets.py [--prune]
"""
import collections, pathlib, re, sys
from PIL import Image, ImageDraw

packet = pathlib.Path(__file__).resolve().parents[1]
shots = packet / "screenshots"
LABELS = {
    ("LU", "final"): "11905/11906 base lock-up loop at [0, 0, 0.63] m / 180 deg (recommended; source front-grapple constant)",
    ("LU", "alt085"): "11905/11906 at [0, 0, 0.85] m / 180 deg (mesh-only grip fit; NOT recommended: pops every move start)",
    ("RL", "final"): "11907/11908 release candidate at the lock-up placement [0, 0, 0.63] m / 180 deg",
    ("HB", "raw063"): "head-butt-02 calibration at its raw 63 units / turn 512: heads meet on frames 19-22",
    ("HB", "alt080"): "head-butt-02 at 0.80 m: heads never meet (the headbutt misses)",
    ("GW", "contact063"): "11892 weak attempt vs standing 11737; target 0.63 m ahead of grabber pelvis at frame 14",
    ("GS", "contact063"): "11893 strong attempt vs standing 11737; target 0.63 m ahead of grabber pelvis at frame 20/21",
}
groups = collections.defaultdict(dict)
for p in shots.glob("*_f[0-9][0-9][0-9].png"):
    key, tag, view, frame = re.match(r"([A-Z]+)_(\w+?)_(side|front34|top)_f(\d+)\.png", p.name).groups()
    groups[(key, tag)].setdefault(view, {})[int(frame)] = p
tile, head = 220, 18
for (key, tag), views in sorted(groups.items()):
    order = [v for v in ("side", "front34", "top") if v in views]
    frames = sorted({f for v in views.values() for f in v})
    sheet = Image.new("RGB", (max(tile * len(frames), 900), head + (tile + head) * len(order)), "white")
    d = ImageDraw.Draw(sheet)
    d.text((4, 2), f"{LABELS.get((key, tag), key + ' ' + tag)}  |  blue=actor red=target", fill="black")
    for r, v in enumerate(order):
        y0 = head + r * (tile + head)
        for c, f in enumerate(frames):
            d.text((c * tile + 4, y0 + 2), f"{v} frame {f}", fill="black")
            if f in views[v]:
                im = Image.open(views[v][f]).convert("RGBA")
                bg = Image.new("RGBA", im.size, "white"); bg.alpha_composite(im)
                sheet.paste(bg.convert("RGB").resize((tile, tile)), (c * tile, y0 + head))
    out = shots / f"{key}_{tag}.jpg"
    sheet.save(out, quality=82)
    print(out.name)
if "--prune" in sys.argv:
    for p in shots.glob("*_f[0-9][0-9][0-9].png"):
        p.unlink()
