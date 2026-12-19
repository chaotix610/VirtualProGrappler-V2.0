"""Compose the pilot comparison sheets from render_pilot.py tiles (Python 3 + Pillow).

    python3 -I compose_sheets.py --austin <tile dir> --trio <tile dir>

Tile names: <variant>_<shot>.png (Austin: orig/A/B/C) and
<model>_<orig|A>_<shot>.png (trio). Labels read pilot_metrics.json.
"""

import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
BG = (28, 29, 31)
FG = (235, 235, 235)
ACCENT = (255, 214, 92)


def font(size, bold=False):
    try:
        return ImageFont.truetype(BOLD if bold else FONT, size)
    except OSError:
        return ImageFont.load_default()


def tile(path, label=None):
    im = Image.open(path).convert("RGB")
    if label:
        draw = ImageDraw.Draw(im)
        f = font(15, True)
        w = draw.textlength(label, font=f)
        draw.rectangle((4, 4, 14 + w, 26), fill=(0, 0, 0))
        draw.text((9, 6), label, font=f, fill=ACCENT)
    return im


def grid(rows):
    """rows: list of lists of images -> one image (rows stacked, cells side by side)."""
    width = max(sum(im.width for im in row) for row in rows)
    height = sum(max(im.height for im in row) for row in rows)
    out = Image.new("RGB", (width, height), BG)
    y = 0
    for row in rows:
        x = 0
        for im in row:
            out.paste(im, (x, y))
            x += im.width
        y += max(im.height for im in row)
    return out


def banner(width, height, texts):
    """texts: list of (x, y, text, size, bold, colour)."""
    out = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(out)
    for x, y, text, size, bold, colour in texts:
        draw.text((x, y), text, font=font(size, bold), fill=colour)
    return out


def stack(images):
    return grid([[im] for im in images])


def austin_sheet(tiles, metrics, out):
    m = metrics["models"]["steve_austin"]
    tris0 = m["original"]["triangles"]
    variants = [("orig", "Original"), ("A", "Preset A"), ("B", "Preset B"), ("C", "Preset C")]

    def head(key, name):
        if key == "orig":
            return f"{name}: {tris0} tris"
        p = m["presets"][key]
        return f"{name}: {p['triangles']} tris ({p['triangles_delta_pct']:+.0f}%)"

    left = grid([[tile(f"{tiles}/{k}_{shot}.png", f"{name} · {what}") for k, name in variants]
                 for shot, what in (("full_tex", "textured"), ("full_clay", "clay"))])
    right = grid([[tile(f"{tiles}/{k}_{shot}.png", f"{name} · {what}") for k, name in variants]
                  for shot, what in (("head_tex", "head/torso"), ("head_clay", "head/torso clay"),
                                     ("arm_tex", "arm/hand"), ("arm_clay", "arm/hand clay"))])
    legs = grid([[tile(f"{tiles}/{k}_legs_tex.png", f"{name} · kneepads/boots") for k, name in variants]
                 + [tile(f"{tiles}/{k}_legs_clay.png", f"{name} · kneepads/boots clay") for k, name in variants]])
    width = left.width + right.width
    col = left.width // 4
    title = banner(width, 92, [
        (16, 10, "Steve Austin: Original vs Preset A / B / C (bind pose; EEVEE textured, Workbench clay)", 28, True, FG),
        (16, 52, "A = per-bone merge + smooth + hard edges >80° (seams >65°) + Weighted Normals (keep sharp).  "
                 "B = A + 5 mm bevel on hard edges >=70°.  C = A + 10 mm bevel on edges >=75° + face-area-with-angle weighting.  "
                 "Recommended: A.", 16, False, (200, 200, 200)),
    ])
    header = banner(width, 34, [(i * col + 10, 6, head(k, name), 18, True, ACCENT)
                                for block in (0, 1) for i, (k, name) in
                                [(j + 4 * block, v) for j, v in enumerate(variants)]])
    sheet = stack([title, header, grid([[left, right]]), legs])
    sheet.save(out, quality=90, optimize=True)
    return sheet.size


def trio_sheet(tiles, metrics, out):
    models = [("steve_austin", "Steve Austin"), ("aki_man", "AKI Man"), ("cactus_jack", "Cactus Jack")]
    shots = [("front_tex", "front"), ("34_tex", "3/4"), ("close_tex", "close-up"),
             ("34_clay", "3/4 clay"), ("pose_tex", "big_clothesline f12")]
    rows = []
    for model, name in models:
        m = metrics["models"][model]
        a = m["presets"][metrics["recommended_preset"]]
        pose = m.get("animation_pose_check", {})
        cells = []
        for shot, what in shots:
            cells.append(tile(f"{tiles}/{model}_orig_{shot}.png", f"Original · {what}"))
            cells.append(tile(f"{tiles}/{model}_A_{shot}.png", f"Preset A · {what}"))
        strip = grid([cells])
        info = (f"{name}:  {m['original']['vertices']}→{a['vertices']} glTF verts ({a['vertices_delta_pct']:+.1f}%),  "
                f"{a['triangles']} tris (+0%),  {a['bytes_delta']:+d} bytes,  multi_vg {a['multi_vg']},  "
                f"hit-radius Δ max {a['hit_radii_max_abs_delta_cm']:.2f} cm,  corner UVs identical: "
                f"{a['uv']['corner_uvs_positions_bones_identical_to_original']},  posed-vertex Δ max "
                f"{pose.get('max_posed_vertex_deviation_m', float('nan')):.1e} m")
        rows.append(stack([banner(strip.width, 34, [(12, 6, info, 17, True, ACCENT)]), strip]))
    width = rows[0].width
    title = banner(width, 64, [
        (16, 8, "Pilot trio: Original vs recommended Preset A (EEVEE textured, Workbench clay, embedded animation pose)", 26, True, FG),
        (16, 40, "Same glTF importer for both columns; posed tiles use the GLB's own big_clothesline animation at frame 12.",
         15, False, (200, 200, 200)),
    ])
    sheet = stack([title] + rows)
    sheet.save(out, quality=90, optimize=True)
    return sheet.size


def main(argv):
    austin = argv[argv.index("--austin") + 1]
    trio = argv[argv.index("--trio") + 1]
    metrics = json.load(open(os.path.join(HERE, "pilot_metrics.json")))
    renders = os.path.join(HERE, "renders")
    os.makedirs(renders, exist_ok=True)
    print(austin_sheet(austin, metrics, os.path.join(renders, "preset_comparison_austin.jpg")))
    print(trio_sheet(trio, metrics, os.path.join(renders, "pilot_trio_before_after.jpg")))


if __name__ == "__main__":
    main(sys.argv[1:])
