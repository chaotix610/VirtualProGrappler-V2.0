"""Exhaustive scan of every animation GLB against the two shared kick-catch clips (pure Python + numpy).

    python3 -I docs/animations/kick-catch-packet/scripts/scan.py <work_dir>

For each of the 5,789 GLBs under assets/animations (joints-only decoder of
docs/animations/back-hold-run-option-packet/scripts/scan.py, checked against rig_tools on the catch clips):

* identity: embedded asset.extras.animation_file, the animation's extras.file, name, path, sample count;
* sample hash: SHA-1 of the world joint samples rounded to 0.1 mm, so byte-identical motion is found whatever the
  file id or name (an exact duplicate of 11888/11889 would share the hash);
* pose distance of every sample to the catcher (11888) and kicker (11889) at samples 0, 4, 7 and 14, both
  pelvis-relative with the best yaw (posture) and without yaw, and to their left/right mirror images (a catch of
  the other leg would match the mirror);
* clips whose first sample continues out of the catch (start ~ catch final sample) and clips whose last sample
  enters it (end ~ catch sample 0).
Writes scan.json (summary, all matches under the thresholds, the 25 nearest clips per reference, every clip's file
id and hash for the identity audit). Read-only.
"""
from __future__ import annotations

import hashlib
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np  # noqa: E402

import kc_common as kc  # noqa: E402

sys.path.insert(0, str(kc.REPO / "docs" / "animations" / "back-hold-run-option-packet" / "scripts"))
from scan import joints_only  # noqa: E402

REF_SAMPLES = (0, 4, 7, 14)
MATCH_CM = 10.0      # posture (best-yaw) distance that counts as "the same pose"
NEAR_CM = 15.0       # kept in the near list
MIRROR = [kc.J(n.replace("left", "TMP").replace("right", "left").replace("TMP", "right")) for n in kc.rt.joints()]


def mirror(p):
    q = np.asarray(p, float)[..., MIRROR, :].copy()
    q[..., 0] *= -1.0
    return q


def sample_hash(P) -> str:
    return hashlib.sha1(np.round(np.asarray(P) * 1e4).astype(np.int64).tobytes()).hexdigest()


def yaw_fit_all(ref, frames):
    """Best-yaw pelvis-relative distance (cm) of every frame to ref; returns (dist[F], yaw[F])."""
    E = kc.rel(ref)
    T = frames - frames[:, :1, :]
    num = (E[None, :, 0] * T[:, :, 2] - E[None, :, 2] * T[:, :, 0]).sum(1)
    den = (E[None, :, 0] * T[:, :, 0] + E[None, :, 2] * T[:, :, 2]).sum(1)
    yaw = np.degrees(np.arctan2(num, den))
    c, s = np.cos(np.radians(yaw))[:, None], np.sin(np.radians(yaw))[:, None]
    R = np.stack([T[:, :, 0] * c + T[:, :, 2] * s, T[:, :, 1], -T[:, :, 0] * s + T[:, :, 2] * c], -1)
    return np.linalg.norm(R - E[None], axis=-1).mean(1) * 100, yaw


def raw_all(ref, frames):
    E = kc.rel(ref)
    T = frames - frames[:, :1, :]
    return np.linalg.norm(T - E[None], axis=-1).mean(1) * 100


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    refs, check = {}, {}
    for role, fid in (("catcher", kc.CATCHER_FILE), ("kicker", kc.KICKER_FILE)):
        Pj = joints_only(kc.ANIM / kc.path_of(fid))["P"]
        check[str(fid)] = float(np.abs(Pj - kc.P(fid)).max())
        for s in REF_SAMPLES:
            refs[f"{role}_{s}"] = Pj[s]
            refs[f"{role}_{s}_mirror"] = mirror(Pj[s])
    ref_hash = {str(f): sample_hash(joints_only(kc.ANIM / kc.path_of(f))["P"]) for f in (kc.CATCHER_FILE, kc.KICKER_FILE)}
    catch_first = {"catcher": refs["catcher_0"], "kicker": refs["kicker_0"]}
    catch_last = {"catcher": refs["catcher_14"], "kicker": refs["kicker_14"]}
    paths = sorted(kc.ANIM.rglob("*.glb"))
    rows, failures, matches, enter, leave = [], [], [], [], []
    nearest = {k: [] for k in refs}
    hashes: dict[str, list[str]] = {}
    for p in paths:
        rel_path = str(p.relative_to(kc.ANIM))
        try:
            c = joints_only(p)
        except Exception as e:  # noqa: BLE001
            failures.append([rel_path, repr(e)[:120]])
            continue
        g = kc.glb_json_head(p)
        asset_file = (g.get("asset", {}).get("extras") or {}).get("animation_file")
        Pc = c["P"]
        h = sample_hash(Pc)
        hashes.setdefault(h, []).append(rel_path)
        row = {"path": rel_path, "asset_file": asset_file, "anim_file": c["file"], "name": c["name"],
               "samples": int(len(Pc)), "hash": h[:16]}
        rows.append(row)
        if rel_path in kc.CATCH_PATHS.values():
            continue
        best = {}
        for k, ref in refs.items():
            d, yaw = yaw_fit_all(ref, Pc)
            i = int(np.argmin(d))
            best[k] = (float(d[i]), i, float(yaw[i]))
            nearest[k].append({"path": rel_path, "file": asset_file, "name": c["name"], "cm": round(float(d[i]), 2),
                               "sample": i, "yaw": round(float(yaw[i]), 1), "samples": int(len(Pc))})
        hit = {k: v for k, v in best.items() if v[0] <= MATCH_CM}
        if hit:
            matches.append({"path": rel_path, "file": asset_file, "name": c["name"], "samples": int(len(Pc)),
                            "refs": {k: {"cm": round(v[0], 2), "sample": v[1], "yaw": round(v[2], 1)} for k, v in sorted(hit.items())}})
        for role in ("catcher", "kicker"):
            ds, _ = yaw_fit_all(catch_last[role], Pc[:1])
            de, _ = yaw_fit_all(catch_first[role], Pc[-1:])
            if ds[0] <= NEAR_CM:
                leave.append({"role": role, "path": rel_path, "file": asset_file, "name": c["name"],
                              "start_vs_catch_final_cm": round(float(ds[0]), 2)})
            if de[0] <= NEAR_CM:
                enter.append({"role": role, "path": rel_path, "file": asset_file, "name": c["name"],
                              "end_vs_catch_first_cm": round(float(de[0]), 2)})
    for k in nearest:
        nearest[k] = sorted(nearest[k], key=lambda x: (x["cm"], x["path"]))[:25]
    dup_catch = {f: [p for p in hashes.get(h, [])] for f, h in ref_hash.items()}
    ids = [r["asset_file"] for r in rows if r["asset_file"] is not None]
    result = {
        "glbs_scanned": len(paths), "failures": failures,
        "decoder_check_max_abs_m": check,
        "with_asset_file": len(ids), "distinct_asset_files": len(set(ids)),
        "glbs_without_asset_file": sorted(r["path"] for r in rows if r["asset_file"] is None),
        "anim_extras_disagree": sorted(r["path"] for r in rows if r["asset_file"] != r["anim_file"]),
        "embedded_11888": [r["path"] for r in rows if 11888 in (r["asset_file"], r["anim_file"])],
        "embedded_11889": [r["path"] for r in rows if 11889 in (r["asset_file"], r["anim_file"])],
        "catch_sample_hashes": ref_hash,
        "glbs_sharing_catch_hash": dup_catch,
        "distinct_sample_hashes": len(hashes),
        "thresholds_cm": {"match": MATCH_CM, "near": NEAR_CM},
        "ref_samples": list(REF_SAMPLES),
        "pose_matches": sorted(matches, key=lambda m: (min(v["cm"] for v in m["refs"].values()), m["path"])),
        "clips_leaving_catch": sorted(leave, key=lambda m: (m["start_vs_catch_final_cm"], m["path"])),
        "clips_entering_catch": sorted(enter, key=lambda m: (m["end_vs_catch_first_cm"], m["path"])),
        "nearest": nearest,
        "neighbour_files": [r for r in rows if r["asset_file"] is not None and 11880 <= r["asset_file"] <= 11895],
        "seconds": round(time.time() - t0, 1),
    }
    kc.write_json(out / "scan.json", result)
    print(f"scan: {len(paths)} GLBs, {len(matches)} pose matches <= {MATCH_CM} cm, {len(leave)} leaving, "
          f"{len(enter)} entering, catch-hash duplicates {dup_catch}, {len(failures)} failures, {result['seconds']} s")


if __name__ == "__main__":
    main()
