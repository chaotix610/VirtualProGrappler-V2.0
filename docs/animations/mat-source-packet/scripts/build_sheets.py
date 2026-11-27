"""Build compact Workbench JPEG contact sheets for the Package G mat source packet.

Reads raw PNGs rendered by `mat_review.py` under `screenshots/raw/` and writes 5 labeled
JPEG contact sheets under `screenshots/`:
  1. rollover_54_55_approaches.jpg
  2. pin_68_69_approaches.jpg
  3. pin_kickout_and_release.jpg
  4. ground_grapple_zero_vs_verified.jpg
  5. ground_setup_12168.jpg
"""
from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw

PACKET = Path(__file__).resolve().parent.parent
RAW = PACKET / "screenshots" / "raw"
OUT = PACKET / "screenshots"


def build_sheet(filename: str, title: str, rows: list[tuple[str, list[tuple[str, str]]]], tile: int = 260) -> Path:
    hdr_h = 28
    row_hdr = 22
    cap_h = 18
    cols = max(len(r[1]) for r in rows)
    width = cols * tile
    height = hdr_h + len(rows) * (row_hdr + tile + cap_h)
    canvas = Image.new("RGB", (width, height), (20, 22, 27))
    draw = ImageDraw.Draw(canvas)
    draw.rectangle([0, 0, width, hdr_h], fill=(32, 36, 44))
    draw.text((10, 8), title, fill=(245, 248, 255))

    y = hdr_h
    for row_label, cells in rows:
        draw.rectangle([0, y, width, y + row_hdr], fill=(28, 31, 38))
        draw.text((8, y + 4), row_label, fill=(190, 215, 255))
        y += row_hdr
        for ci, (png_name, caption) in enumerate(cells):
            x = ci * tile
            im = Image.open(RAW / png_name).convert("RGB").resize((tile, tile), Image.Resampling.LANCZOS)
            canvas.paste(im, (x, y))
            draw.rectangle([x, y + tile, x + tile, y + tile + cap_h], fill=(24, 26, 32))
            draw.text((x + 6, y + tile + 3), caption, fill=(220, 224, 232))
        y += tile + cap_h

    out_path = OUT / filename
    canvas.save(out_path, "JPEG", quality=88, optimize=True)
    return out_path


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    sheets = [
        build_sheet(
            "rollover_54_55_approaches.jpg",
            "Package G — Rollover (54/55) Verified Cardinal Placements (Blue = Actor, Red = Target)",
            [
                ("A1 Head dn->up (12358/12359, [0,0,1.15], yaw 180 deg)", [
                    ("s1_dn_a1_front34_f000.png", "f0"), ("s1_dn_a1_front34_f012.png", "f12"),
                    ("s1_dn_a1_front34_f018.png", "f18"), ("s1_dn_a1_front34_f032.png", "f32 (up @ +180)"),
                ]),
                ("A2 Right Side dn->up (12360/12361, [0,0,0.78], yaw -90 deg)", [
                    ("s1_dn_a2_front34_f000.png", "f0"), ("s1_dn_a2_front34_f006.png", "f6"),
                    ("s1_dn_a2_front34_f012.png", "f12"), ("s1_dn_a2_front34_f024.png", "f24 (up @ +180)"),
                ]),
                ("A3 Feet dn->up (12362/12363, [0,0,1.15], yaw 0 deg)", [
                    ("s1_dn_a3_front34_f000.png", "f0"), ("s1_dn_a3_front34_f012.png", "f12"),
                    ("s1_dn_a3_front34_f018.png", "f18"), ("s1_dn_a3_front34_f032.png", "f32 (up @ +180)"),
                ]),
                ("A4 Left Side dn->up (12364/12365, [0,0,0.78], yaw +90 deg)", [
                    ("s1_dn_a4_front34_f000.png", "f0"), ("s1_dn_a4_front34_f006.png", "f6"),
                    ("s1_dn_a4_front34_f012.png", "f12"), ("s1_dn_a4_front34_f024.png", "f24 (up @ +180)"),
                ]),
                ("A1 Head up->dn (12366/12367, [0,0,1.15], yaw 0 deg)", [
                    ("s1_up_a1_front34_f000.png", "f0"), ("s1_up_a1_front34_f012.png", "f12"),
                    ("s1_up_a1_front34_f018.png", "f18"), ("s1_up_a1_front34_f032.png", "f32 (dn @ +180)"),
                ]),
                ("A2 Right Side up->dn (12368/12369, [0,0,0.80], yaw +90 deg)", [
                    ("s1_up_a2_front34_f000.png", "f0"), ("s1_up_a2_front34_f006.png", "f6"),
                    ("s1_up_a2_front34_f012.png", "f12"), ("s1_up_a2_front34_f024.png", "f24 (dn @ +180)"),
                ]),
                ("A3 Feet up->dn (12370/12371, [0,0,1.15], yaw 180 deg)", [
                    ("s1_up_a3_front34_f000.png", "f0"), ("s1_up_a3_front34_f012.png", "f12"),
                    ("s1_up_a3_front34_f018.png", "f18"), ("s1_up_a3_front34_f032.png", "f32 (dn @ +180)"),
                ]),
                ("A4 Left Side up->dn (12372/12373, [0,0,0.80], yaw -90 deg)", [
                    ("s1_up_a4_front34_f000.png", "f0"), ("s1_up_a4_front34_f006.png", "f6"),
                    ("s1_up_a4_front34_f012.png", "f12"), ("s1_up_a4_front34_f024.png", "f24 (dn @ +180)"),
                ]),
            ],
            tile=220,
        ),
        build_sheet(
            "pin_68_69_approaches.jpg",
            "Package G — Pinning (68/69) Approaches 1-4 Entry & Hold Loop (Blue = Actor, Red = Target)",
            [
                ("Pin A1 Head (12256-12259, [0,0,0.96], yaw 0 deg) — double-leg press", [
                    ("s2_p1_e_side_f000.png", "step-1 f0 (side)"), ("s2_p1_e_side_f016.png", "step-1 f16 (side)"),
                    ("s2_p1_h_side_f015.png", "step-2 hold f15 (side)"), ("s2_p1_h_top_f015.png", "step-2 hold f15 (top)"),
                ]),
                ("Pin A2 Right Side (12266-12269, [0.35,0,1.03], yaw +90 deg) — flat lateral press", [
                    ("s2_p2_e_side_f000.png", "step-1 f0 (side)"), ("s2_p2_e_side_f014.png", "step-1 f14 (side)"),
                    ("s2_p2_h_side_f015.png", "step-2 hold f15 (side)"), ("s2_p2_h_top_f015.png", "step-2 hold f15 (top)"),
                ]),
                ("Pin A3 Feet (12276-12279, [0,0,1.42], yaw 180 deg) — climb-up single-leg hook", [
                    ("s2_p3_e_side_f000.png", "step-1 f0 (side)"), ("s2_p3_e_side_f018.png", "step-1 f18 (side)"),
                    ("s2_p3_h_side_f015.png", "step-2 hold f15 (side)"), ("s2_p3_h_top_f015.png", "step-2 hold f15 (top)"),
                ]),
                ("Pin A4 Left Side (12286-12289, [-0.26,0,0.95], yaw -90 deg) — lateral leg hook", [
                    ("s2_p4_e_side_f000.png", "step-1 f0 (side)"), ("s2_p4_e_side_f020.png", "step-1 f20 (side)"),
                    ("s2_p4_h_side_f015.png", "step-2 hold f15 (side)"), ("s2_p4_h_top_f015.png", "step-2 hold f15 (top)"),
                ]),
            ],
            tile=260,
        ),
        build_sheet(
            "pin_kickout_and_release.jpg",
            "Package G — Pin Step-3 Kick-Out vs Step-4 Release (Same Shared Placement per Approach)",
            [
                ("Pin A1 (12260/12261 kick-out | 12262/12263 release)", [
                    ("s3_p1_k_front34_f010.png", "kick-out f10"), ("s3_p1_k_front34_f030.png", "kick-out f30 (act lying)"),
                    ("s3_p1_r_front34_f015.png", "release f15"), ("s3_p1_r_front34_f036.png", "release f36 (act stand)"),
                ]),
                ("Pin A2 (12270/12271 kick-out | 12272/12273 release)", [
                    ("s3_p2_k_front34_f010.png", "kick-out f10"), ("s3_p2_k_front34_f030.png", "kick-out f30 (act lying)"),
                    ("s3_p2_r_front34_f025.png", "release f25"), ("s3_p2_r_front34_f058.png", "release f58 (act stand)"),
                ]),
                ("Pin A3 (12280/12281 kick-out | 12282/12283 release)", [
                    ("s3_p3_k_front34_f010.png", "kick-out f10"), ("s3_p3_k_front34_f030.png", "kick-out f30 (act lying)"),
                    ("s3_p3_r_front34_f020.png", "release f20"), ("s3_p3_r_front34_f045.png", "release f45 (act stand)"),
                ]),
                ("Pin A4 (12290/12291 kick-out | 12292/12293 release)", [
                    ("s3_p4_k_front34_f010.png", "kick-out f10"), ("s3_p4_k_front34_f027.png", "kick-out f27 (act lying)"),
                    ("s3_p4_r_front34_f025.png", "release f25"), ("s3_p4_r_front34_f058.png", "release f58 (act stand)"),
                ]),
            ],
            tile=260,
        ),
        build_sheet(
            "ground_grapple_zero_vs_verified.jpg",
            "Package G — Ground Grapple Spot-Check: Catalog Assumed [0,0,0]/0deg (Col 1) vs Verified Cardinal Placements",
            [
                ("236 Head Pound (15909/15910) — assumed [0,0,0] vs verified [0,0,1.00] yaw 0", [
                    ("s4_hp_zero_front34_f013.png", "ASSUMED [0,0,0] f13 (MISS)"),
                    ("s4_hp_ver_front34_f000.png", "verified [0,0,1.00] f0"),
                    ("s4_hp_ver_front34_f013.png", "verified [0,0,1.00] f13"),
                    ("s4_hp_ver_front34_f026.png", "verified [0,0,1.00] f26"),
                ]),
                ("238 Sitting Reverse Armbar (15975/15976 + p2 15977/15978) — assumed vs verified [0,0,1.10] yaw 180", [
                    ("s4_ab_zero_front34_f015.png", "ASSUMED [0,0,0] p2 f15 (AIR)"),
                    ("s4_ab_ver_front34_f000.png", "verified [0,0,1.10] f0"),
                    ("s4_ab_ver_front34_f027.png", "verified [0,0,1.10] f27"),
                    ("s4_ab2_ver_front34_f015.png", "verified p2 [0,0,1.10] f15"),
                ]),
                ("240 Groin Knee Drop (16422/16423) — assumed [0,0,0] vs verified [0,0,1.40] yaw 180", [
                    ("s4_gk_zero_front34_f041.png", "ASSUMED [0,0,0] f41 (MISS)"),
                    ("s4_gk_ver_front34_f000.png", "verified [0,0,1.40] f0"),
                    ("s4_gk_ver_front34_f041.png", "verified [0,0,1.40] f41"),
                    ("s4_gk_ver_front34_f082.png", "verified [0,0,1.40] f82"),
                ]),
                ("246 Mahistrol Cradle (16133/16134 + p2 16135/16136) — assumed vs verified [0,0,1.10/1.30] yaw 180", [
                    ("s4_mc_zero_front34_f006.png", "ASSUMED [0,0,0] p2 (2.6m GAP)"),
                    ("s4_mc_ver_front34_f000.png", "verified [0,0,1.10] f0"),
                    ("s4_mc_ver_front34_f029.png", "verified [0,0,1.10] f29"),
                    ("s4_mc2_ver_front34_f006.png", "verified p2 [0,0,1.30] f6"),
                ]),
            ],
            tile=260,
        ),
        build_sheet(
            "ground_setup_12168.jpg",
            "Package G — Ground Approach Setup 12168 (going-down-on-one-knee, CSV len=10, 3.4cm from 12519 -> kneeling @ y=0.70m)",
            [
                ("12168 Side View (f0, f3, f6, f10)", [
                    ("s5_knee_side_f000.png", "f0 (stand 3.4cm)"), ("s5_knee_side_f003.png", "f3"),
                    ("s5_knee_side_f006.png", "f6"), ("s5_knee_side_f010.png", "f10 (kneel y=0.70m)"),
                ]),
                ("12168 Front-3/4 View (f0, f3, f6, f10)", [
                    ("s5_knee_front34_f000.png", "f0"), ("s5_knee_front34_f003.png", "f3"),
                    ("s5_knee_front34_f006.png", "f6"), ("s5_knee_front34_f010.png", "f10"),
                ]),
            ],
            tile=260,
        ),
    ]
    for p in sheets:
        print(f"Wrote {p.name} ({p.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
