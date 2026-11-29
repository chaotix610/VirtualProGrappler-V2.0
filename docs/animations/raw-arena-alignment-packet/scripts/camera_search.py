"""Hard-cam preset search for the Match Dev Tool (RAW arena, candidate B2 placement, sim metres).

    python3 -B camera_search.py

Brute-forces Babylon ArcRotateCamera presets on the stage side (alpha = -pi/2; position = target +
r (cos a sin b, cos b, sin a sin b), right-handed scene, vertical fov 0.8 rad, 960 x 600 = 1.6 aspect) and keeps
the ones that frame the whole ring platform down to the near skirt, the far apron and the stage screen, with the
camera below the ceiling trusses (y < 9.6 m) and at least `beta_max` pitched down; then ranks them by on-screen
wrestler height at the launch fixture (P1/P2 at x = -/+1.10 m). Numbers are B2 world positions (analysis.json).
"""
import math

import numpy as np

B, R, TY, TZ = np.meshgrid(np.arange(0.95, 1.50, 0.01), np.arange(7, 22, 0.25), np.arange(0.6, 4.0, 0.1),
                           np.arange(-1, 6.1, 0.25), indexing="ij")
B, R, TY, TZ = (a.ravel() for a in (B, R, TY, TZ))
cam = np.stack([np.zeros_like(B), TY + R * np.cos(B), TZ - R * np.sin(B)], 1)
tgt = np.stack([np.zeros_like(B), TY, TZ], 1)
f = tgt - cam
f /= np.linalg.norm(f, axis=1, keepdims=True)
right = np.cross(f, [0, 1, 0])
right /= np.linalg.norm(right, axis=1, keepdims=True)
up = np.cross(right, f)
T, ASPECT = math.tan(0.4), 1.6


def project(p):
    d = np.asarray(p, float)[None, :] - cam
    z, x, y = (d * f).sum(1), (d * right).sum(1), (d * up).sum(1)
    return 0.5 + 0.5 * x / (z * T * ASPECT), 0.5 - 0.5 * y / (z * T), z


RING = [[s * 2.8, 0, -2.8] for s in (1, -1)] + [[s * 2.8, 0.9, -2.8] for s in (1, -1)] + [[s * 2.8, 0.9, 2.8] for s in (1, -1)]
SCREEN = {"whole stage screen": [[s * 4.86, 9.40, 25.9] for s in (1, -1)] + [[0, 4.54, 25.9]],
          "screen lettering band (y <= 7.5 m)": [[s * 2.6, 7.5, 25.9] for s in (1, -1)] + [[0, 4.54, 25.9]]}
HEADS, FEET = [[s * 1.1, 2.47, 0] for s in (1, -1)], [[s * 1.1, 0.9, 0] for s in (1, -1)]
size = np.mean([project(p)[1] for p in FEET], 0) - np.mean([project(p)[1] for p in HEADS], 0)

for beta_max in (1.25, 1.20, 1.15):
    for label, screen in SCREEN.items():
        ok = (cam[:, 1] <= 9.6) & (cam[:, 1] >= 1.5) & (B <= beta_max + 1e-9) & (cam[:, 2] >= -16.5)
        for p in RING + screen:
            x, y, z = project(p)
            ok &= (x >= 0.01) & (x <= 0.99) & (y >= 0.01) & (y <= 0.99) & (z > 0)
        idx = np.where(ok)[0]
        print(f"beta <= {beta_max:.2f}, {label}: {len(idx)} presets")
        for i in idx[np.argsort(-size[idx])][:3]:
            print(f"   wrestler height {size[i]:.3f} of frame  beta={B[i]:.2f} radius={R[i]:.2f} "
                  f"target=(0, {TY[i]:.1f}, {TZ[i]:.2f})  camera={np.round(cam[i], 2).tolist()}")
