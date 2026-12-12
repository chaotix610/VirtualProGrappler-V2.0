"""Assembles the Blender Workbench tiles into the packet's contact sheets (Pillow).

    python3 -I docs/animations/pin-kickout-turn-packet/scripts/build_sheet.py <raw_dir> <out_dir> <seams.json>

One JPEG per release reason (kick-out, rope break): rows A1-A4 at world heading 0, columns outgoing / shipped /
rebased with the recorded turn / rebased with the best full-joint turn. Blue = pinning actor (The Rock's
moveset on the Austin rig), orange = pinned receiver, grey wireframe = the actor's outgoing pose.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

COLS = ("out", "shipped", "rebased", "best")
HEAD = 46
CAP = 34


def font(size):
    for name in ("DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def main():
    raw, out_dir, seams = Path(sys.argv[1]), Path(sys.argv[2]), json.loads(Path(sys.argv[3]).read_text())
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest = {m["id"]: m for m in json.loads((raw / "pin_release_seams_manifest.json").read_text())}
    summary = seams["summary"]
    f_title, f_row, f_cap = font(17), font(14), font(12)
    for reason, label in (("kickOut", "kick-out (step 3)"), ("ropeBreak", "rope break / release (step 4)")):
        tiles = [[Image.open(raw / manifest[f"{reason}_A{a}_{c}"]["file"]) for c in COLS] for a in (1, 2, 3, 4)]
        w, h = tiles[0][0].size
        sheet = Image.new("RGB", (w * 4, HEAD + 4 * (h + CAP + 22)), (30, 33, 40))
        d = ImageDraw.Draw(sheet)
        d.text((10, 8), f"BLEND-D9-D3 pin {label}: actor seam into recovery at heading 0", fill=(235, 235, 240),
               font=f_title)
        d.text((10, 28), "blue = actor, orange = receiver, grey wire = actor's outgoing pose; numbers are the "
               "actor's max joint jump / pelvis XZ jump over 4 headings", fill=(180, 184, 195), font=f_cap)
        y = HEAD
        for a in (1, 2, 3, 4):
            s = summary[f"{reason}_A{a}_actor"]
            d.text((10, y + 3), f"A{a}  {s['files'][0]} -> {s['files'][1]}   data end turn {s['data_end_turn_deg']:+.5f} deg",
                   fill=(235, 235, 240), font=f_row)
            y += 22
            for k, c in enumerate(COLS):
                sheet.paste(tiles[a - 1][k], (k * w, y))
                title = manifest[f"{reason}_A{a}_{c}"]["title"]
                if c == "out":
                    stats = ""
                elif c == "shipped":
                    m = s["shipped_max"]
                    stats = f"{m['max_joint_cm']:.1f} / {m['pelvis_xz_cm']:.1f} cm"
                elif c == "rebased":
                    m = s["rebase_shipped_turn_max"]
                    stats = f"{m['max_joint_cm']:.1f} / {m['pelvis_xz_cm']:.1f} cm"
                else:
                    m = s["rebase_best_joint_fit_max"]
                    stats = f"{m['max_joint_cm']:.1f} / {m['pelvis_xz_cm']:.1f} cm"
                d.rectangle([k * w, y + h, (k + 1) * w - 1, y + h + CAP], fill=(22, 24, 30))
                d.text((k * w + 6, y + h + 3), title, fill=(220, 222, 230), font=f_cap)
                d.text((k * w + 6, y + h + 18), stats, fill=(255, 196, 120), font=f_cap)
            y += h + CAP
        path = out_dir / f"pin_{'kickout' if reason == 'kickOut' else 'rope_break'}_seams.jpg"
        sheet.save(path, quality=88)
        print(f"wrote {path}")


if __name__ == "__main__":
    main()
