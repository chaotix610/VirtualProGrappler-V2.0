"""Shared helpers for the ground-grapple packet (pure Python + numpy; reads the repository, never writes a GLB).

Conventions match the other animation packets: metres, +Y up, a clip faces +Z, and engine yaw is `rotate()` in
src/game/combat/geometry.ts (a right-handed turn about +Y: x' = x cos + z sin, z' = -x sin + z cos). A placement
(t, yaw) puts the receiver's clip frame at actor position + rotate(t, actorYaw), facing actorYaw + yaw
(PairedMoves.prepare, MOVE-SYSTEM §6.2). Ground moves anchor the receiver instead (Mat.alignPair with
anchorReceiver): the actor is moved to receiver position - rotate(t, receiverYaw - yaw) and turned to
receiverYaw - yaw, so the relative transform is the same and only who moves differs.

The moveset resolution below mirrors src/data/combat/movesets.ts (resolveReferenceMoveset / resolveMoveset),
src/game/combat/moveEndings.ts (attackEnding) and src/data/combat/animations.ts (identity and timing gaps), read
from the same data files, so the packet can enumerate every playable wrestler without running TypeScript.
"""
from __future__ import annotations

import csv
import json
import math
import re
import struct
import sys
from functools import lru_cache
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
PKT = HERE.parent
REPO = HERE.parents[3]
NM = REPO / "data" / "reference" / "no-mercy"
ANIM = REPO / "assets" / "animations"
sys.path.insert(0, str(REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"))
import rig_tools as rt  # noqa: E402

J = rt.J
PELVIS, HEAD, NECK = 0, J("head"), J("neck")
LF, RF = J("left-foot"), J("right-foot")
LH, RH, LFI, RFI = J("left-hand"), J("right-hand"), J("left-fingers"), J("right-fingers")
HANDS = (LH, RH, LFI, RFI)

KNEEL_FILE = 12168                                  # ground setup actor (state 70), nm-engine-animations.csv
POSTURE_FILES = {"face_up": 12520, "face_down": 12521, "sitting": 12202, "all_fours": 12227}
STANCE_FILE = 12519
STORED_SLOTS = (155, 156, 157, 158, 236, 238, 240, 242, 244, 246, 248, 250)
REVERSAL_SLOTS = (237, 239, 241, 243, 245, 247, 249, 251)
ALL_SLOTS = tuple(sorted(STORED_SLOTS + REVERSAL_SLOTS))
# Mat.groundGrappleBaseSlot / groundGrappleSpecialSlot (src/game/combat/matRules.ts).
SLOT_POSTURE = {236: ("head", "face_up"), 238: ("head", "face_down"), 240: ("feet", "face_up"),
                242: ("feet", "face_down"), 244: ("head", "sitting"), 246: ("head", "all_fours"),
                248: ("feet", "sitting"), 250: ("feet", "all_fours"),
                155: ("head", "face_up"), 156: ("head", "face_down"), 157: ("feet", "face_up"),
                158: ("feet", "face_down")}
for _s in REVERSAL_SLOTS:
    SLOT_POSTURE[_s] = SLOT_POSTURE[_s - 1]
SPECIAL_BASE = {155: 236, 156: 238, 157: 240, 158: 242}
# The Package G reviewed pairs (src/data/combat/groundGrappleClips.ts reviewedPairs, receiver -> actor).
REVIEWED = {15910: 15909, 15976: 15975, 15978: 15977, 16423: 16422, 16134: 16133, 16136: 16135}
HANDOFF_IDENTITY_GAPS = (14793, 14903, 15014, 15019, 15076, 15096, 15099, 15102, 15114, 15127, 15247, 15257, 15286,
                         15292, 15295, 15311, 15334, 15338, 17524)


# ----------------------------------------------------------------------------- files and data

def read_csv(name: str) -> list[dict]:
    with open(NM / name, newline="") as fh:
        return list(csv.DictReader(fh))


def read_json(path) -> dict:
    return json.loads(Path(path).read_text())


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, sort_keys=False) + "\n")


def glb_json_head(path: Path) -> dict:
    with open(path, "rb") as fh:
        head = fh.read(20)
        n = struct.unpack("<I", head[12:16])[0]
        return json.loads(fh.read(n))


@lru_cache(maxsize=None)
def embedded_paths() -> dict[int, list[str]]:
    """Embedded file id -> every animation GLB path carrying it (asset.extras.animation_file)."""
    out: dict[int, list[str]] = {}
    for p in sorted(ANIM.rglob("*.glb")):
        g = glb_json_head(p)
        fid = (g.get("asset", {}).get("extras") or {}).get("animation_file")
        if fid is not None:
            out.setdefault(int(fid), []).append(str(p.relative_to(ANIM)))
    return out


@lru_cache(maxsize=None)
def catalog() -> dict:
    return read_json(REPO / "data/animations/animations.json")


@lru_cache(maxsize=None)
def catalog_by_id() -> dict[str, dict]:
    return {a["id"]: a for a in catalog()["animations"]}


@lru_cache(maxsize=None)
def records() -> dict[int, dict]:
    return {int(r["record_index"]): r for r in read_csv("nm-move-data.csv")}


@lru_cache(maxsize=None)
def masters() -> dict[int, dict]:
    out = {}
    for r in read_csv("nm-master-moves.csv"):
        out[int(r["master_id"])] = {"id": int(r["master_id"]), "record": int(r["damage_record"]),
                                    "familyBase": int(r["family_base"]), "actorFile": int(r["attacker_anim_file"]),
                                    "receiverFile": int(r["receiver_anim_file"])}
    return out


@lru_cache(maxsize=None)
def identities() -> dict[int, str]:
    """animations.ts identities: the explicit file map, then every catalog `moves` use (record + role)."""
    out: dict[int, str] = {}
    for e in read_json(REPO / "data/animations/animation-file-map.json")["animations"]:
        out[int(e["file"])] = e["clipId"]
    recs = records()
    for clip in catalog()["animations"]:
        for use in clip.get("moves") or []:
            rec = recs[int(use["record"])]
            f = rec["attacker_anim_file"] if use["role"] == "actor" else rec["receiver_anim_file"]
            if f:
                prev = out.get(int(f))
                if prev and prev != clip["id"]:
                    raise ValueError(f"ambiguous {f}: {prev}/{clip['id']}")
                out[int(f)] = clip["id"]
    return out


@lru_cache(maxsize=None)
def move_timing() -> dict[int, dict]:
    out = {}
    for t in read_csv("nm-move-timing.csv"):
        out.setdefault(int(t["anim_file"]), t)
    return out


@lru_cache(maxsize=None)
def engine_timing() -> dict[int, dict]:
    return {int(r["anim_id"]): r for r in read_csv("nm-engine-animations.csv")}


@lru_cache(maxsize=None)
def fallback_files() -> frozenset[int]:
    """Files with a hard-coded fallback clock in src/data/combat/animations.ts (read as text)."""
    text = (REPO / "src/data/combat/animations.ts").read_text()
    return frozenset(int(m) for m in re.findall(r"\[(\d{5}),\{length:", text))


def clip_gap(fid: int) -> str | None:
    if fid not in identities():
        return "identity"
    if fid in move_timing() or fid in engine_timing() or fid in fallback_files():
        return None
    return "timing"


def end_code(fid: int) -> int | None:
    t = move_timing().get(fid)
    if t:
        return int(t["end_code"])
    e = engine_timing().get(fid)
    return int(e["end_code"]) if e else None


def timing_summary(fid: int) -> dict | None:
    t = move_timing().get(fid)
    if t:
        csv_turn = float(t["end_angle_deg"])
        return {"source": "nm-move-timing.csv", "length_half_frames": int(t["length_half_frames"]),
                "end_code": int(t["end_code"]), "end_turn_deg": (360 - csv_turn) if csv_turn >= 180 else -csv_turn,
                "repeat": bool(int(t["repeat_flag"])), "location_code": int(t["location_after_t0_low"]),
                "anvil_name": t["anvil_anim_name"]}
    e = engine_timing().get(fid)
    if e:
        return {"source": "nm-engine-animations.csv", "length_half_frames": int(e["length_updates"]),
                "end_code": int(e["end_code"]), "end_turn_deg": -float(e["end_turn_units"]) * 360 / 4096,
                "anvil_name": e["anvil_name"]}
    return None


def catalog_entry(fid: int) -> dict | None:
    cid = identities().get(fid)
    return catalog_by_id().get(cid) if cid else None


def path_of(fid: int) -> str:
    e = catalog_entry(fid)
    if e:
        return e["path"]
    return embedded_paths()[fid][0]


def placement_status(fid: int) -> str:
    """likely / hypothesis / assumed / missing / no-identity (the catalog's placement on this receiver file)."""
    e = catalog_entry(fid)
    if not e:
        return "no-identity"
    p = e.get("placement")
    if not p:
        return "missing"
    s = p["status"]
    return "assumed" if s.startswith("assumed") else s


# ----------------------------------------------------------------------------- moveset resolution

@lru_cache(maxsize=None)
def slot_defs() -> dict[int, dict]:
    return {s["slot"]: s for s in read_json(REPO / "data/combat/move-slots.json")["slots"]}


@lru_cache(maxsize=None)
def setup() -> dict:
    return read_json(REPO / "data/combat/reference-setup.json")


@lru_cache(maxsize=None)
def base_by_file() -> dict[int, list[int]]:
    out: dict[int, list[int]] = {}
    for m in masters().values():
        if m["id"] == m["familyBase"]:
            out.setdefault(m["actorFile"], []).append(m["id"])
    return out


def resolve_moveset(wrestler_id: str, stored: list[dict]) -> dict:
    """movesets.ts resolveReferenceMoveset + resolveMoveset: slot -> {master, record, filledBy, continuationSlot}."""
    ms = masters()
    repairs = {r["slot"]: r["master"] for r in setup()["storedSlotRepairs"] if r["wrestlerId"] == wrestler_id}
    slots: dict[int, dict | None] = {i: None for i in range(1, 292)}

    def fill(slot, mid, by, parent=None):
        m = ms[mid]
        slots[slot] = {"slot": slot, "master": mid, "record": m["record"], "filledBy": by, "continuationSlot": None,
                       "parentSlot": parent}

    for e in stored:
        if e["slot"] in repairs:
            fill(e["slot"], repairs[e["slot"]], "stored")
        elif e.get("animationFile"):
            cands = base_by_file().get(e["animationFile"], [])
            if len(cands) != 1:
                raise ValueError(f"{wrestler_id}/{e['slot']}: {len(cands)} base masters")
            fill(e["slot"], cands[0], "stored")
    for f in setup()["fixedSlots"]:
        fill(f["slot"], f["master"], "fixed")
    for d in slot_defs().values():
        if d["fill"] != "derived":
            continue
        base = slots.get(d["derived_from"]["base_slot"])
        if not base:
            continue
        cand = ms.get(base["master"] + 2 * d["derived_from"]["variant"])
        if cand and cand["familyBase"] == ms[base["master"]]["familyBase"]:
            fill(d["slot"], cand["id"], "derived")
    holds = set(setup()["continuationParents"]) | set(setup()["emptyContinuationParents"])
    nxt = 292
    for s in range(1, 292):
        p = slots[s]
        if not p or p["master"] not in holds:
            continue
        if p["master"] + 1 in ms:
            fill(nxt, p["master"] + 1, "continuation", s)
        else:
            slots[nxt] = None
        p["continuationSlot"] = nxt
        nxt += 1
    return slots


def attack(slots: dict, slot: int) -> dict | None:
    e = slots.get(slot)
    if not e:
        return None
    m = masters()[e["master"]]
    if m["actorFile"] == 13090 and m["receiverFile"] == 13091:
        return None
    return {"slot": slot, "master": m, "record": records()[m["record"]]}


def end_state(code: int | None) -> int | None:
    """reactionRules.endState: lying end codes 20-47 -> 49, standing codes -> 48/51/50/24/52/1."""
    if code is None:
        return None
    if 20 <= code <= 47:
        return 49
    if code in (0, 1, 2, 13, 49):
        return 48
    return {3: 51, 4: 50, 7: 24, 8: 24, 10: 52}.get(code, 1)


def ending(slots: dict, atk: dict) -> dict:
    """moveEndings.attackEnding (ground subset) -> {kind, continuation slot, states}."""
    rec, slot = atk["record"], atk["slot"]
    link = int(rec["link_slot"])
    flags = int(rec["flags_hex"], 16)
    if link:
        if link in (186, 188, 190, 192, 194, 196, 198):
            return {"kind": "strike", "slot": link}
        if 180 <= link <= 203:
            return {"kind": "counter", "slot": link}
        return {"kind": "link", "slot": link}
    if flags & 0x400:
        cs = slots[slot]["continuationSlot"]
        if not cs:
            return {"kind": "hold-error", "error": "no allocated continuation"}
        cont = attack(slots, cs)
        if not cont:
            return {"kind": "hold-error", "error": f"continuation {cs} unavailable"}
        return {"kind": "hold", "pin_type": bool(flags & 0x200), "states": [74, 75] if flags & 0x200 else [72, 73],
                "continuation_slot": cs, "continuation": cont}
    if "ends_in_a_pin" in rec["flags_set"].split(";") or flags & 0x200:
        cs = slots[slot]["continuationSlot"]
        if cs is None or slots.get(cs) is None:
            return {"kind": "pin", "states": [68, 69], "continuation": None}
        cont = attack(slots, cs)
        if not cont:
            return {"kind": "pin-error", "error": f"continuation {cs} unavailable"}
        return {"kind": "pin", "states": [68, 69], "continuation_slot": cs, "continuation": cont}
    ac, rc = end_code(atk["master"]["actorFile"]), end_code(atk["master"]["receiverFile"])
    if rc == 6:
        return {"kind": "lockup"}
    a_state = end_state(ac)
    no_return = "no_return_to_stance" in rec["flags_set"].split(";")
    return {"kind": "release", "states": [a_state if no_return else 48, end_state(rc)], "end_codes": [ac, rc]}


def playable() -> list[dict]:
    """SINGLES_INVENTORY (src/data/combat/singlesRoster.ts, read as text): id, model, moveset source."""
    text = (REPO / "src/data/combat/singlesRoster.ts").read_text()
    block = text[text.index("SINGLES_INVENTORY"):text.index("].map(entry")]
    out = []
    for m in re.finditer(r'\{ id: "([^"]+)", model: "([^"]+)"[^}]*?\}', block):
        donor = re.search(r'movesetDonor: "([^"]+)"', m.group(0))
        out.append({"id": m.group(1), "model": m.group(2), "moveset_from": donor.group(1) if donor else m.group(1)})
    return out


@lru_cache(maxsize=None)
def wrestlers() -> list[dict]:
    return read_json(NM / "_all-wrestlers.json")["wrestlers"]


# ----------------------------------------------------------------------------- clips and geometry

_CLIPS: dict = {}


def clip(fid: int) -> dict:
    if fid not in _CLIPS:
        _CLIPS[fid] = rt.decode_clip(path_of(fid))
    return _CLIPS[fid]


def P(fid: int, f: int | None = None) -> np.ndarray:
    """World joints [samples, 19, 3] (metres) or one sample; negative f counts from the end, f clamps."""
    c = clip(fid)["P"]
    if f is None:
        return c
    if f < 0:
        f += len(c)
    return c[max(0, min(f, len(c) - 1))]


def mesh(fid: int, f: int) -> np.ndarray:
    c = clip(fid)
    return rt.clip_mesh(c, max(0, min(f, c["samples"] - 1)))


def tris(fid: int) -> np.ndarray:
    return clip(fid)["mesh"]["tris"].astype(np.int32)


def tri_joint(fid: int) -> np.ndarray:
    m = clip(fid)["mesh"]
    return m["jnt"][m["tris"][:, 0], 0].astype(np.int32)


def vert_joint(fid: int) -> np.ndarray:
    return clip(fid)["mesh"]["jnt"][:, 0].astype(np.int32)


def rel(p):
    p = np.asarray(p, float)
    return p - p[..., :1, :]


def rot_y(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


def place(p, t, yaw):
    return rot_y(p, yaw) + np.asarray(t, float)


def wrap(d: float) -> float:
    return (d + 180.0) % 360.0 - 180.0


def world_dist(a, b) -> float:
    """World mean joint distance (cm): location + posture + facing."""
    return float(np.linalg.norm(np.asarray(a) - np.asarray(b), axis=-1).mean() * 100)


def pose_dist(a, b) -> float:
    """Pelvis-relative mean joint distance (cm), no yaw: posture + facing."""
    return float(np.linalg.norm(rel(a) - rel(b), axis=-1).mean() * 100)


def yaw_fit(end, target) -> tuple[float, float]:
    """Pelvis-relative pose distance after the best yaw about +Y: (cm, yaw) with rot_y(rel(target), yaw) ~ rel(end)."""
    E, T = rel(end), rel(target)
    num = float((E[:, 0] * T[:, 2] - E[:, 2] * T[:, 0]).sum())
    den = float((E[:, 0] * T[:, 0] + E[:, 2] * T[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    return float(np.linalg.norm(rot_y(T, yaw) - E, axis=1).mean() * 100), yaw


def facing(p) -> float:
    """Bearing (deg, engine sign) of hips x spine, calibrated like tests/combat/animations.test.ts facing()."""
    hips = p[J("left-upper-leg")] - p[J("right-upper-leg")]
    spine = p[NECK] - p[PELVIS]
    n = np.array([hips[1] * spine[2] - hips[2] * spine[1], 0.0, hips[0] * spine[1] - hips[1] * spine[0]])
    return math.degrees(math.atan2(n[0], n[2]))


def body_axis(p) -> float:
    """Heading (deg) of the pelvis -> head direction projected on the floor (where a lying body's head points)."""
    d = p[HEAD] - p[PELVIS]
    return math.degrees(math.atan2(d[0], d[2]))


def quat_y(deg: float) -> list[float]:
    h = math.radians(deg) / 2
    return [0.0, round(math.sin(h), 6), 0.0, round(math.cos(h), 6)]


def r(x, n=2):
    if isinstance(x, dict):
        return {k: r(v, n) for k, v in x.items()}
    if isinstance(x, (list, tuple, np.ndarray)):
        return [r(v, n) for v in x]
    if x is None or isinstance(x, (bool, str)):
        return x
    if isinstance(x, (int, np.integer)):
        return int(x)
    v = round(float(x), n)
    return 0.0 if v == 0 else v
