"""Builds spec_overlap.npz/.json for blender_tool.py: every used record against every reaction its target could play.

    python3 -I -B docs/animations/ground-strikes-packet/scripts/overlap_spec.py <work_dir>

Stage (gs_common.Stage, GS-D4): the attacker starts 90 cm from the target's pelvis beside it (bearing 90, the side of
a lying target), facing the torso, and is steered so the strike lands on the torso line. From the first hit-window
update the target plays the reaction. Bodies are sampled 0, 2, 4, 6, 8 and 12 updates after the hit. Reaction "pose"
is the control: the target does not react. Tile id = record|target pose file|reaction|updates after the hit.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gs_common as gs  # noqa: E402

AFTER = (0, 2, 4, 6, 8, 12)
LABELS = {65: ("face up", "face down"), 66: ("face up", "face down", "sitting, face up", "sitting, face down"),
          67: ("sitting, face up",), 68: ("sitting, face down",)}
REACT = {"face up": (12901, 12902, 12903), "face down": (12904, 12905, 12906),
         "sitting, face up": (12204, 12205, 12218, 12219), "sitting, face down": (12229, 12230, 12243, 12244)}


def main() -> None:
    out = Path(sys.argv[1])
    sp = gs.Spec("overlap")
    tgt: dict[str, dict] = {}
    for rid, rec in gs.read_json(out / "facts.json")["records"].items():
        if not rec["reference_uses"]:
            continue
        for label in LABELS[rec["category"]]:
            st = gs.Stage(rec, label, 90.0, 90.0)
            for k in AFTER:
                u = st.begin + k
                t, yaw = st.attacker(u)
                body = sp.body(f"a{rid}_{st.pose}_{k}", rec["actor_file"], u, t, yaw)
                for reaction in (None, *REACT[label]):
                    f, s = st.target(u, reaction)
                    key = f"t{f}_{s}_{st.pose}"
                    if key not in tgt:
                        tgt[key] = sp.body(key, f, s, st.target_t, 0.0, gs.TARGET_C)
                    sp.tile("o", f"{rid}|{st.pose}|{reaction or 'pose'}|{k}", "top", "", [body, tgt[key]])
    sp.write(out)
    print(f"overlap spec: {len(sp.tiles)} tiles, {len(sp.arrays)} arrays")


if __name__ == "__main__":
    main()
