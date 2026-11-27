"""Stitch Workbench frames into labeled JPEG contact sheets for Package B."""
import os
from PIL import Image, ImageDraw

PACKET_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(PACKET_DIR, "screenshots", "raw")
OUT = os.path.join(PACKET_DIR, "screenshots")

SHEETS = [
    ("front_lockup_z63_vs_z74.jpg", [
        ("11905/11906 z=0.63 (move-cat, core overlap) — side", "front_lockup_z63", "side", [0, 10, 15, 25, 30]),
        ("11905/11906 z=0.63 — front34", "front_lockup_z63", "front34", [0, 10, 15, 25, 30]),
        ("11905/11906 z=0.74 (core-free 0/31) — side", "front_lockup_z74", "side", [0, 10, 15, 25, 30]),
        ("11905/11906 z=0.74 — front34", "front_lockup_z74", "front34", [0, 10, 15, 25, 30]),
        ("11905/11906 z=0.74 — top", "front_lockup_z74", "top", [0, 10, 15, 25, 30]),
    ]),
    ("front_release_z63_vs_z74.jpg", [
        ("11907/11908 z=0.63 — side", "front_release_z63", "side", [0, 6, 12, 18, 26]),
        ("11907/11908 z=0.74 (core-free 0/27) — side", "front_release_z74", "side", [0, 6, 12, 18, 26]),
        ("11907/11908 z=0.74 — front34", "front_release_z74", "front34", [0, 6, 12, 18, 26]),
        ("11907/11908 z=0.74 — top", "front_release_z74", "top", [0, 6, 12, 18, 26]),
    ]),
    ("back_lockup_and_release_z70.jpg", [
        ("11909/11910 back lock-up z=0.70 yaw=0 (core-free) — side", "back_lockup_z70", "side", [0, 15, 30]),
        ("11909/11910 back lock-up z=0.70 — front34", "back_lockup_z70", "front34", [0, 15, 30]),
        ("11911/11912 back release z=0.70 yaw=0 (core-free) — side", "back_release_z70", "side", [0, 10, 20, 38]),
        ("11911/11912 back release z=0.70 — front34", "back_release_z70", "front34", [0, 10, 20, 38]),
    ]),
    ("grab_attempts_contact_window.jpg", [
        ("11892 weak grab vs 11737 at z=1.40 yaw=180 — side", "weak_grab_vs_stance_z140", "side", [0, 10, 13, 14, 22]),
        ("11892 weak grab vs 11737 at z=1.40 — front34", "weak_grab_vs_stance_z140", "front34", [0, 10, 13, 14, 22]),
        ("11893 strong grab vs 11737 at z=1.05 yaw=180 — side", "strong_grab_vs_stance_z105", "side", [0, 10, 19, 20, 21, 34]),
        ("11893 strong grab vs 11737 at z=1.05 — front34", "strong_grab_vs_stance_z105", "front34", [0, 10, 19, 20, 21, 34]),
    ]),
    ("lockup_variants_identification.jpg", [
        ("kind-4 (11925/11926) — side/front34", "kind4_lockup_id", "side", [0, 15]),
        ("kind-7 (11917/11918) — side/front34", "kind7_lockup_id", "side", [0, 12]),
        ("kind-8 (11921/11922) — side/front34", "kind8_lockup_id", "side", [0, 15]),
        ("kind-5 (11929/11930) — side", "kind5_trans_id", "side", [0, 10, 20]),
        ("kind-6 (11937/11938) — side", "kind6_trans_id", "side", [0, 10, 20]),
        ("kind-13 (11933/11934) — side", "kind13_trans_id", "side", [0, 15, 30]),
    ]),
]

TILE = 280
HDR = 24
for fname, rows in SHEETS:
    cols = max(len(r[3]) for r in rows)
    w = cols * TILE
    h = len(rows) * (TILE + HDR)
    canvas = Image.new("RGB", (w, h), (26, 26, 30))
    draw = ImageDraw.Draw(canvas)
    for ri, (label, prefix, view, frames) in enumerate(rows):
        y0 = ri * (TILE + HDR)
        draw.rectangle([0, y0, w, y0 + HDR], fill=(42, 42, 48))
        draw.text((8, y0 + 5), label, fill=(235, 235, 240))
        for ci, f in enumerate(frames):
            p = os.path.join(RAW, f"{prefix}_{view}_f{f:03d}.png")
            if not os.path.exists(p):
                continue
            im = Image.open(p).convert("RGB").resize((TILE, TILE), Image.Resampling.LANCZOS)
            canvas.paste(im, (ci * TILE, y0 + HDR))
            draw.rectangle([ci * TILE + 4, y0 + HDR + 4, ci * TILE + 56, y0 + HDR + 22], fill=(0, 0, 0))
            draw.text((ci * TILE + 8, y0 + HDR + 7), f"f={f}", fill=(255, 235, 130))
    out_path = os.path.join(OUT, fname)
    canvas.save(out_path, "JPEG", quality=88)
    print("Wrote", out_path)
