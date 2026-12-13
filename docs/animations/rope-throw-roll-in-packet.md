# Front C-Up rope throw and roll-in packet

Reviewed **2026-12-12** with Blender 5.0.1 (headless, factory startup, nothing
saved). This packet identifies the clips for front-hold `C-Up`. The user
described the move on 2026-12-12: with the D-pad toward nearby ropes it throws
the defender out of the ring, and from the floor with the D-pad toward the ring
it rolls the defender back in. See
[back-hold-run-option-packet §1–§2](back-hold-run-option-packet.md#2-source-facts).
No `src/`, test, catalog or schema file changed. Until this slice is
integrated, front `C-Up` stays ineligible under BH-D2.

Reproduce everything (about one minute) from the repository root:

```sh
docs/animations/rope-throw-roll-in-packet/scripts/run_all.sh [work_dir]
```

| Output | Content |
|---|---|
| [analysis.json](rope-throw-roll-in-packet/analysis.json) | Identity, start continuity, end-pose fits, the 0.10–1.30 m geometry sweep and the refined window checks |
| [rope_throw_roll_in.jpg](rope-throw-roll-in-packet/screenshots/rope_throw_roll_in.jpg) | Both moves in ring context at the recommended distances: ropes, apron ledge, skirt, floor |
| [scripts/](rope-throw-roll-in-packet/scripts) | Identity and endings, ring-geometry sweep, Blender tile renderer, and sheet and output builders |

## 1. Summary

1. **Identity.** `11995/11996` is the throw-out and `11997/11998` the
   roll-in. Ring-positions Increment 2 found them but held them back because
   their selectors were unknown. Both start exactly as the ordinary whip start
   `11981/11982` (actor 0.6 / 0.4 cm, receiver 0.5 cm). Both continue the front
   lock-up loop (3.6 / 1.7 cm) at its approved placement `[0,0,0.74] m / 180°`.
   - **Throw-out:** the receiver ends **lying face up on the floor**, 1.55 m
     below his start.
   - **Roll-in:** the receiver ends **lying face up on the ring mat**, 0.27 m
     above a floor start.

   `13036–13039` are joint-identical duplicates.
2. **The receiver is thrown behind the thrower.** He passes the thrower, who
   sidesteps 0.52 m, and lands 1.69–1.76 m behind the thrower's start. The
   thrower must therefore have **his back to the ropes** for the throw-out, or
   to the ring for the roll-in. The D-pad direction is toward the thrower's
   back.
3. **Placement windows.**
   - **Throw-out:** with the thrower's pelvis **0.45–0.50 m inside the rope
     line**, his fingers stay within 0–5 cm of the rope line. The receiver
     lands completely past the apron edge, with at most a 5 cm fingertip graze
     of the skirt edge on 2–4 frames.
   - **Roll-in:** with the thrower **0.50–0.80 m outside the skirt**, the
     receiver rolls through the ropes and ends fully inside them on the mat.
     The thrower never enters the platform; only his hands reach over the
     apron.
4. **Endings.** In both moves the thrower ends in stance `12519`, turned about
   **180°** (1.2 / 1.35 cm). The receiver ends lying face up `12520`, turned
   **−100°** after the throw-out (3.5 cm) and **−71°** after the roll-in
   (4.5 cm). The receiver finishes 1.7 m from his body origin, so integration
   must carry each world pelvis across the handoff (the D9-D3 lesson).

## 2. Identity

| Role | File | Path | Samples | Duplicate | Start vs whip start / lock-up end |
|---|---|---|---:|---|---|
| Throw-out actor | `11995` | `unidentified/unnamed/unnamed-11995.glb` | 47 | `13036` | 0.6 / 3.6 cm |
| Throw-out receiver | `11996` | `shared/irish-whip/irish-whip-target-11996.glb` | 61 | `13037` | 0.5 / 1.7 cm |
| Roll-in actor | `11997` | `unidentified/named-by-similarity/reversal-11997.glb` | 49 | `13038` | 0.4 / 3.6 cm |
| Roll-in receiver | `11998` | `shared/irish-whip/irish-whip-target-11998.glb` | 55 | `13039` | 0.5 / 1.7 cm |

Each file's embedded `extras.file` equals its number. No timing CSV has a row
for these files. The GLB lengths of 46/60 and 48/54 half-frames are the
`UNVERIFIED` stand-in clocks. The actor half finishes first and holds its final
sample.

Two related pairs remain unidentified: `11999/12000` (receiver ends doubled over,
standing, 19.5 cm from stance) and `12823/12824` (receiver on all fours). No
source or user description selects them.

## 3. Placement and ring geometry

World frame: rope side 0 on +Z, rope line at 2.30 m, skirt at 2.80, apron edge at
2.95, mat at 0.90, floor at 0. The rope strands sit 0.40 / 0.76 / 1.19 m above the
mat (RAW B2 scaling). In the throw-out the thrower faces the ring centre, on the
mat. In the roll-in he faces away from the ring, on the floor. The receiver
stays at the lock-up placement in the thrower's frame.

**Throw-out** (`refined_window` in `analysis.json`):

| Thrower pelvis inside rope line | Thrower deepest past the rope line | Receiver skirt or ledge contact | Receiver end, nearest joint |
|---:|---:|---|---:|
| 0.30 m | 20.2 cm (fingers) | none | 3.29 m |
| 0.40 m | 10.2 cm | 1 frame, about 0 cm | 3.19 m |
| **0.45 m** | **5.2 cm** | 2 frames, about 0 cm | **3.14 m** |
| **0.50 m** | **0.2 cm** | 4 frames, 5.0 cm (fingers) | **3.09 m** |
| 0.60 m | none | 6 frames, 14.6 cm | 2.99 m |
| 0.70 m | none | 8 frames, 21.3 cm | 2.89 m (on the apron) |

At the rope line, with the thrower at 0.45–0.50 m, the receiver's body spans
0.43–1.07 m above the mat. That is
**through the ropes**: under the top strand and across the middle one. Rope
deformation is not simulated, so the middle strand visibly clips through him
for a few frames. The engine's touch distance (`BODY_RADIUS` 33 cm) is slightly
closer than the clean 0.45–0.50 m band.

**Roll-in:**

| Thrower outside the skirt | Thrower joints inside the platform | Receiver joints below the mat inside the skirt | Receiver max height within 10 cm of the rope line | Receiver end, farthest joint |
|---:|---:|---|---:|---:|
| 0.40 m | 0 | frames 27–34 | 47.8 cm | 1.83 m |
| 0.50 m | 0 | none | 47.8 cm | 1.93 m |
| **0.60 m** | 0 | none | 47.6 cm | **2.03 m** |
| **0.65 m** | 0 | none | 58.1 cm | **2.08 m** |
| 0.80 m | 0 | none | 69.4 cm | 2.23 m |
| 0.90 m | 0 | none | 69.4 cm | 2.33 m (on the rope line) |

The receiver rolls between the bottom (0.40 m) and middle (0.76 m) strands. He
grazes the bottom strand by up to 8 cm at 0.50–0.60 m.

![Throw-out and roll-in in ring context](rope-throw-roll-in-packet/screenshots/rope_throw_roll_in.jpg)

## 4. Endings

| Pair | Half | Best match | Fit | End turn (engine sign) | Proposed state / location |
|---|---|---|---:|---:|---|
| Throw-out | actor `11995` | stance `12519` | 1.21 cm | −179.5° (use 180°) | `48`, ring |
| Throw-out | receiver `11996` | lying face up `12520` | 3.50 cm | −100.0° | `49`, floor |
| Roll-in | actor `11997` | stance `12519` | 1.35 cm | −177.5° (use 180°) | `48`, floor |
| Roll-in | receiver `11998` | lying face up `12520` | 4.51 cm | −71.0° | `49`, ring |

Each final pelvis lies 1.7 m from the receiver's body origin. As in
`Mat.advanceRelease` after D9-D3, the handoff must rebase each member onto its
last committed world pelvis.

## 5. Rule status

- **User-confirmed behavior:** front `C-Up` with the D-pad toward nearby ropes
  throws the defender out of the ring. From the floor, with the D-pad toward
  the ring, it rolls the defender back in.
- **Clip facts:** identities, start continuity, the throw direction behind the
  thrower, and the end poses.
- **Not traced:** the original proximity test, the direction tolerance, and
  any strength, Spirit or reversal condition. No source state number exists
  for the throw; only the source's own "`C-Up` + toward a touched rope/skirt"
  transit gate for a single wrestler (`nm-ring-geometry.csv`) is analogous.
- **Unidentified:** `11999/12000` and `12823/12824`.

## 6. Decisions

**User decisions, 2026-12-12:** RT-D2 as recommended (back to the boundary, D-pad toward it, anchored at
0.50 / 0.65 m). RT-D4: mid-ring front `C-Up` does nothing and stays ineligible. RT-D1, RT-D3 and RT-D5 are adopted
as recommended for integration, and the user can revisit them.

- **RT-D1: identity.** **Recommended:** map `11995/11996` (throw-out) and
  `11997/11998` (roll-in), with `UNVERIFIED` baked clocks, the approved front
  lock-up placement as the start (`likely`), and the duplicates unused.
- **RT-D2: orientation and gate.** **Recommended:** the option is eligible
  when all of these hold:
  - the rope side (throw-out) or the skirt (roll-in) lies behind the thrower,
    within ±45°;
  - the D-pad points toward it;
  - the thrower's pelvis is 0.30–0.60 m inside the rope line, or 0.40–0.90 m
    outside the skirt.

  The pair is then anchored perpendicular to that side, with the thrower at
  **0.50 m** (throw-out) or **0.65 m** (roll-in), as corner hang and corner
  lock-ups already anchor. Alternative: when the thrower faces the ropes,
  rotate the pair about its midpoint so the thrower's back faces them. This is
  a 180° swap that jumps about 1.5 m. Alternative: no anchoring, which gives
  oblique throws and variable landings.
- **RT-D3: endings.** **Recommended:** use the table in §4. Turns are 180° for
  the thrower, −100° / −71° for the receiver. Each member's committed world
  pelvis carries across the handoff, and locations are set (receiver to the
  floor or the ring).
- **RT-D4: mid-ring `C-Up` and the other pairs.** Front `C-Up` away from any
  rope or skirt stays ineligible (BH-D2) until a source or the user describes
  it. `11999/12000` and `12823/12824` stay unmapped.
- **RT-D5: visual limits.** Accept the middle-strand clipping in the throw-out
  and the bottom-strand graze in the roll-in, since rope deformation is not
  simulated.
