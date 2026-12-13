# Mid-rope whip packet

Reviewed **2026-12-13** on the merged surface-collision branch. This packet
covers the Irish whip (`C-Down`) from a rope-lean hold, where the receiver is in
state `23` against the ropes away from any corner. BH-D2 made it ineligible
until now. No `src/` change was made.

```sh
python3 -I docs/animations/mid-rope-whip-packet/scripts/mid_rope.py docs/animations/mid-rope-whip-packet/analysis.json
```

## Findings

1. **Same clips as the corner whip.** The rope-lean hold already uses the
   front-corner lock-up `11913/11914` at `[0, 0, 0.70] m / 180°`. Package K
   showed that the corner whip start `11991/11992` begins from that pose
   (3.0 / 3.4 cm) and chains through `11983/11984` (re-based) into the run
   `11839`.
2. **Straight across by default.** The receiver is pulled from 0.74 m to
   0.12 m in front of the actor's start, then launched from 0.12 m to
   −1.72 m. That is **0.0° from the rope's inward normal**, straight across the
   ring toward the opposite ropes.
3. **Rope contact.** In the hold the receiver's back is the rope plane. At
   the start of the pull it presses 9.7 cm further into the ropes, a visible
   lean into flexible ropes. The release never reaches the ropes.
4. **Aiming at a corner.** Rotating the pair about the receiver's pelvis
   before the start aims the throw, the way the in-ring whip already aims:

   | Rotation | Hold / start / release penetration past the rope plane |
   |---:|---|
   | 0° | 0.0 / 9.7 / none |
   | 15° | 0.4 / 9.5 / none |
   | 30° | 3.6 / 12.3 / none |
   | 45° | 15.5 / 16.7 (actor's arm) / none |
   | 60° | 26.1 / 33.6 / 12.0 |
   | 75° | 34.6 / 60.9 / 42.7 |

   The two far corners need 26.6° from mid-rope and at most 43.1° from a point
   0.30 m from the post (`analysis.json → far_corner_aim_deg`). Every far-corner
   throw therefore stays within the clean-to-acceptable band. The two corners
   on the receiver's own rope would need about 90° and cannot be reached.

## Decision

**User decision, 2026-12-13:** MR-D1 approved as recommended.

- **MR-D1.** **Recommended:**
  - `C-Down` from a rope-lean hold plays `11991/11992 → 11983/11984 →
    11839`.
  - With no D-pad, or the D-pad toward the opposite rope or along the rope,
    the receiver goes **straight across**.
  - With a D-pad diagonal toward a **far** corner, the pair rotates (at most
    45°) so the receiver runs straight to that corner, which is the user's
    diagonal rule.
  - Diagonals toward the near corners count as straight across.
  - The runner then meets the opposite ropes or the turnbuckle under the
    surface collision types: rebound, or arrival in the front `24` dazed
    loop.
  - Reversal handling follows the corner whip: resisted `11993/11994` when
    the defender wins the roll.
