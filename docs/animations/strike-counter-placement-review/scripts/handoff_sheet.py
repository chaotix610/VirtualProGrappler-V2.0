"""Combine handoff_check.render() PNGs into two labelled sheets (run outside Blender; needs Pillow):
- 15021-15023_handoff.jpg: rows = views, columns = the ticks around the seam, plus a 50/50 overlay of the
  processed-but-unshown seam frame and the first hold frame.
- 15023_p2_compare.jpg: the hold at the approved P2 and at the second pass's end-hold P2', same camera.
"""
import json, pathlib, sys
from PIL import Image, ImageDraw

review = pathlib.Path(__file__).resolve().parents[1]
shots = review / "screenshots"
views, tile, head = ("side", "front34", "top"), 220, 18
check = json.loads((review / "handoff_check.json").read_text())


def load(name):
    im = Image.open(shots / name).convert("RGBA")
    bg = Image.new("RGBA", im.size, "white")
    bg.alpha_composite(im)
    return bg.convert("RGB")


def sheet(title, rows, columns, image, out):
    s = Image.new("RGB", (tile * len(columns), head + (tile + head) * len(rows)), "white")
    d = ImageDraw.Draw(s)
    d.text((4, 2), title, fill="black")
    for r, row in enumerate(rows):
        y0 = head + r * (tile + head)
        for c, (col, label) in enumerate(columns):
            d.text((c * tile + 4, y0 + 2), f"{row[1]} {label}", fill="black")
            s.paste(image(row[0], col).resize((tile, tile)), (c * tile, y0 + head))
    s.save(shots / out, quality=82)
    print(out)


p = check["placements"]
seam = [("p1f32", "f32"), ("p1f33", "f33 last shown"), ("p1f34", "f34 seam, not shown"),
        ("p2f00", "hold f0 first shown"), ("p2f01", "hold f1"), ("p2f02", "hold f2"), ("overlay", "f34 + hold f0")]
sheet(f"15021 -> 15023 handoff, engine world frame: P1 {p['15021']} m, P2 {p['15023']} m, yaw 180  blue=actor red=target",
      [(v, v) for v in views], seam,
      lambda v, tag: Image.blend(load(f"handoff_{v}_p1f34.png"), load(f"handoff_{v}_p2f00.png"), 0.5)
      if tag == "overlay" else load(f"handoff_{v}_{tag}.png"),
      "15021-15023_handoff.jpg")

s = check["p2_search"]
a, b = s["approved_p2"], s["end_hold_p2"]
rows = [((v, tag), f"{v} {name}") for v in views for tag, name in (("P2", "P2"), ("P2alt", "P2'"))]
sheet(f"15023 hold: P2 {p['15023']} core {a['max_core']}, grip {a['grip_frames']}/{s['updates']} | "
      f"P2' {b['translation_m']} core {b['max_core']}, grip {b['grip_frames']}/{s['updates']}, pop {b['seam_root_pop_cm']} cm",
      rows, [(f, f"f{f}") for f in (0, 10, 20, 29)],
      lambda row, f: load(f"compare_{row[1]}_{row[0]}_f{f:03d}.png"),
      "15023_p2_compare.jpg")

if "--prune" in sys.argv:
    for pattern in ("handoff_*.png", "compare_*.png"):
        for f in shots.glob(pattern):
            f.unlink()
