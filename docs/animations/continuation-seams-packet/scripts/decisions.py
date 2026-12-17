"""The values this packet proposes (metres / degrees), one place for measure.py, the engine contract and the sheets.

Nothing here is read back as evidence: measure.py compares every value with its own continuity fit and Blender sweep and
fails when a value leaves the tolerance stated there.
"""

# ---- Part A: continuation edges ---------------------------------------------------------------------------------

# CS-D1: continuation actor file -> parent actor files that start on the parent's drawn pelvis.
REBASE = {13599: [13597, 13621, 13669, 15468, 16835], 13609: [13585, 13683, 13737], 13637: [13635],
          13661: [13295, 13659], 13729: [13727], 13335: [13333], 13769: [13767, 13881, 15219], 13793: [13791],
          13807: [13805], 13915: [15288], 14568: [14566], 14578: [14536], 15366: [13763], 15376: [15374]}
# CS-D2: edges whose receiver placement differs from the shared catalog row.
OVERRIDE = {(13599, 15468): ([0.02, 0.0, 0.31], -176.0), (13599, 16835): ([0.17, 0.0, 0.24], -172.0)}
# CS-D2: new catalog placements of continuation receivers (status rule: see measure.status_a).
CONTINUATION = {13600: ([0, 0, 0.03], 180.0), 13610: ([0, 0, 0.06], 180.0), 13638: ([0, 0, -1.17], 180.0),
                13662: ([-0.10, 0, -0.65], 180.0), 13688: ([0, 0, 0.65], 180.0), 13730: ([0, 0, -2.75], 180.0),
                13336: ([0, 0, 0.65], 180.0), 13770: ([0.47, 0, 0.14], -178.0), 13794: ([-0.04, 0, -0.34], -179.5),
                13808: ([0, 0, 0.18], 178.5), 13916: ([0, 0, 0.12], 180.0), 14569: ([0, 0, -0.65], 0.0)}
# CS-D2: parents whose own receiver placement is stale.
PARENT = {13296: ([-0.10, 0, 0.35], 180.0), 15220: ([0, 0, 0.95], 180.0)}
# Edges left exactly as they are.
KEEP = {(15020, 15022): "approved and pinned hand-off (blendD9 T5)", (15121, 13165): "already 3 cm / 1 cm",
        (13565, 13687): "already under 4 cm; only the raw 0.63 becomes 0.65",
        (13685, 13687): "already under 4 cm; only the raw 0.63 becomes 0.65"}

# ---- Part B: ground grapples ------------------------------------------------------------------------------------

# CS-D7: class distance (receiver in the kneeling attacker's frame); the other five classes keep their value.
CLASS = {("feet", "face_down"): 1.40, ("head", "sitting"): 0.80, ("feet", "sitting"): 1.30}
# CS-D8: hypothesis openers (receiver file -> z, status). Yaw is the class yaw.
OPENER = {15840: (1.00, "likely"), 16104: (0.80, "likely"), 16054: (0.80, "likely"), 16114: (0.80, "likely"),
          16154: (1.30, "likely"), 16427: (1.40, "likely"), 16441: (1.40, "likely"), 16451: (1.40, "likely"),
          16461: (1.40, "likely"), 16481: (1.40, "likely"), 16491: (1.40, "likely"), 16503: (1.40, "likely"),
          16501: (1.40, "hypothesis"), 17315: (1.30, "likely"), 17319: (1.00, "likely")}
# Continuations of those openers, refitted to the opener's last frame. The openers of 15740 and 15902 keep 1.00.
PART2 = {15842: 15840, 16106: 16104, 16056: 16054, 16116: 16114, 16156: 16154, 16443: 16441, 16453: 16451,
         16463: 16461, 16483: 16481, 16493: 16491}
HOLD_BACK = {15740: 15738, 15902: 15900}
# CS-D5: reversal receiver -> slot; the value is the inverse of the class placement.
REVERSAL = {16038: 237, 16040: 239, 16515: 241, 16517: 243, 16164: 245, 16166: 247, 17317: 249, 17321: 251}
# Open question: the head/face-up class, measured but not proposed.
HEAD_FACE_UP_REVIEW = 1.25
