"""Render specs for the promotion packet's contact sheets (blender_promo.py render, then the running-grapple packet's
build_sheet.py). Every body is a character mesh (steve_austin.glb attacker in orange, aki_man.glb receiver in blue)
posed by rgp_common.Character.pose (Form L); grey is a pose being replaced or a standing target; red boxes mark the
deepest penetration beyond the allowance at that frame (rgp_common / promote.py rule).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rgp_common as g  # noqa: E402
import numpy as np  # noqa: E402

c = g.c
ACTOR_C, RECV_C, GHOST_C = (1.0, 0.5, 0.25, 1.0), (0.3, 0.5, 1.0, 1.0), (0.62, 0.63, 0.67, 1.0)
ALT_C, MARK_C = (0.35, 0.8, 0.45, 1.0), (0.9, 0.1, 0.12, 1.0)
VIEWS = {"side": [1.0, 0.2, 0.0], "three_quarter": [1.0, 0.55, 0.45], "front": [0.0, 0.25, -1.0],
         "back_three_quarter": [-1.0, 0.45, -0.6], "top": [0.02, 1.0, 0.05], "left_side": [-1.0, 0.25, 0.1]}


class Sheet:
    def __init__(self, name: str, title: str, legend: str, width=250, height=220):
        self.name, self.title, self.legend = name, title, legend
        self.arrays, self.tiles, self.rows, self.size, self.n = {}, [], [], (width, height), 0

    def tris(self, model: str) -> str:
        k = f"tris_{model}"
        if k not in self.arrays:
            self.arrays[k] = g.character(model).tris.astype(np.int32)
        return k

    def body(self, model: str, fid: int, f: int, t=(0, 0, 0), yaw=0.0, color=ACTOR_C) -> dict:
        self.n += 1
        key = f"v{self.n}"
        ch = g.character(model)
        self.arrays[key] = np.asarray(c.place(ch.pose(fid, f), t, yaw), np.float32)
        return {"key": key, "tris": self.tris(model), "color": list(color), "file": fid, "sample": int(f)}

    def verts(self, model: str, verts: np.ndarray, color) -> dict:
        self.n += 1
        key = f"v{self.n}"
        self.arrays[key] = np.asarray(verts, np.float32)
        return {"key": key, "tris": self.tris(model), "color": list(color)}

    def tile(self, group: str, view: str, caption: str, bodies: list[dict], boxes=None) -> dict:
        tid = f"t{len(self.tiles):03d}"
        self.tiles.append({"id": tid, "group": group, "view_dir": VIEWS[view], "bodies": bodies, "boxes": boxes or []})
        return {"id": tid, "caption": caption}

    def row(self, note: str, cells: list[dict]) -> None:
        self.rows.append({"note": note, "cells": cells})

    def write(self, out: Path) -> None:
        out.mkdir(parents=True, exist_ok=True)
        np.savez_compressed(out / f"spec_{self.name}.npz", **self.arrays)
        (out / f"spec_{self.name}.json").write_text(json.dumps(
            {"sheet": self.name, "width": self.size[0], "height": self.size[1], "pad": 0.15, "mat_margin": 0.3,
             "tiles": self.tiles}))
        (out / f"layout_{self.name}.json").write_text(json.dumps(
            {"title": self.title, "legend": self.legend, "rows": self.rows}, indent=1))


def marker(p, size=0.06) -> dict:
    p = np.asarray(p, float)
    return {"lo": (p - size).tolist(), "hi": (p + size).tolist(), "color": list(MARK_C)}
