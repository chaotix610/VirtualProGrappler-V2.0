# Remaining ground moves: evidence packet (71 receivers, headless Blender 5.0.1)

**Spec:** [GROUND-MOVES-REMAINING-SPEC](../combat/GROUND-MOVES-REMAINING-SPEC.md) (`GM-D1..GM-D10`, awaiting
approval). **Base:** `edded9b8` (branch `chaotix610/packet-ground-moves-full`). **Outputs:**
[`analysis.json`](ground-moves-remaining-packet/analysis.json) (`proposed_data` holds every catalog row, the
`fittedContinuationParents` rows, the `continuationParents` masters and the one source edit), five PNG contact sheets in
[`screenshots/`](ground-moves-remaining-packet/screenshots/) and the scripts in
[`scripts/`](ground-moves-remaining-packet/scripts/). **Reproduce:**
`bash docs/animations/ground-moves-remaining-packet/scripts/run_all.sh` (about three minutes; two consecutive runs gave
byte-identical `analysis.json` and PNGs).

The packet builds on the [ground-grapples packet](ground-grapples-packet.md) (GG, Batch 3) and the
[continuation-seams packet](continuation-seams-packet.md) (CS, Batch 4) and reuses their method unchanged: the CS
packet's `blender_tool.py` (Blender BVH overlap, torso depth, limb gaps) run through the headless CLI
(`/opt/blender/blender -b --factory-startup --python …`, nothing saved, never the MCP socket on port 9876), the
giant159-kc packet's `common.py` (decoding, timing, rigid fits) and the Batch-5 CPU probe
(`docs/combat/cpu-batch34-probe/probe.test.ts`). Nothing under `src/`, `data/`, `tests/`, `assets/` or `dist/` was
touched; every engine result comes from read-only Vitest probes, with the spec's contract applied in memory by
`contract.mts`.

## 1. Findings

1. **Population.** The 71 `moves/ground/` receivers that are not `likely` at `edded9b8`: 47 upper-body (45 `assumed`,
   2 `hypothesis`), 17 lower-body (16 `assumed`, 1 `hypothesis`) and 7 in `moves/ground/reversals/` (`assumed`). They
   belong to 40 opener masters (the family base of their category): 38 opener receivers plus 33 continuation
   receivers; the openers of Armbar 01 (`15738`) and Eye Gouge (`15900`) are already `likely`. Every receiver has a
   file id (catalog `moves` uses), a matching `pair.actor_path` and timing rows for both members; no `clipGap`. The only
   identity gap on the edges is `13090` (the reversal variants 432/572/582/1216 into Armbar 01 part 2), which no
   style can reach (every style selects variant offset 1).
2. **Nothing plays today.** The engine probe plays the 36 selectable opener units as custom Character Creator
   wrestlers (the move in its slot), plus the 4 bundled owner cases. The 4 reversal-folder masters have no selector.
   All 40 plays stop: Armbar 01 and Eye Gouge with "Missing hold continuation", the others with "Missing ground
   move". None of them certifies its ground slot for the CPU.
3. **Singles.**
   - *Armbar 01 part 2* `15740`: **promote**. With the opener at its reviewed 1.00 m, the GG-D2 continuity fit
     `[0.21, 0, 0.25] / -2.5°` (residual 6.49 cm, seams 7.34 / 6.39 cm) keeps an actor limb on the defender in 100 %
     of 24 loop samples with 1.28 cm torso depth. No hand is on the defender at 1.00 m (one hand 0 %); hands
     arrive from an opener distance of 1.10 m. The CS packet held it back for the hands; the contact rule of both
     packets counts any limb.
   - *Release German Suplex* `16501`: **promote at 1.50 m** (class 1.40 m: 14.6 cm torso depth; 1.50 m: limb 75 %,
     depth 8.0 cm; the actor snaps 10 cm at the start). Its actor ends lying (GM-D6), and its 3.31 m reach needs a
     wall decision (GM-D7).
   - *Eye Gouge part 2* `15902`: **stays `hypothesis`**. No opener distance in the class window (0.80–1.20 m) passes
     both rules. At the reviewed 1.00 m the loop's torso depth is 11.78 cm (rule ≤ 10). The loop passes from 1.25 m
     (the CS packet measured 9.2 cm at 1.25 m), where the opener's limb contact falls to 58.3 % (rule ≥ 60). The reviewed opener itself
     measures 14.12 cm depth at 1.00 m. Promotion under a pair tolerance is offered for approval (GM-D2).
4. **60 `likely`, 11 `hypothesis`** under the objective rules of §2.3. The 11:
   - Eye Gouge part 2;
   - Sleeper Hold `15750` / `15752` (passes from 1.25 m, a 0.25 m snap);
   - Russian Neck Drop `16036` (13–15 cm depth at every on-axis distance; it passes only off the kneel axis, about
     0.2–0.4 m to the side);
   - the 7 reversal-folder receivers (Not Played slots 252–255; identity contact fails).
5. **Ten openers sit off their class distance** within the ±0.20 m snap window (RNC 246 precedent):
   - Dragon Sleeper and Neck Wrench 1.20 m;
   - Eastern Stretch, Front Headlock (155) and Goku-Raku Stretch 1.15 m;
   - Surfboard Stretch and Triangle Hold 1.05 m;
   - Ne-han 0.85 m (class 0.80);
   - Recliner Pin 1.25 m (class 1.10);
   - Release German Suplex 1.50 m (class 1.40).

   The head-grab opener shared by Dragon Sleeper, Eye Gouge, Neck Wrench, Sleeper Hold and Surfboard Stretch
   (identical kneel seam 1.94 cm) has 11.8–14.1 cm torso depth at the 1.00 m class distance. In the engine the snap
   moves the attacker: start steps measure 17–25 cm at 0.15–0.20 m.
6. **Continuations.** All 33 continuation receivers and the 3 extra edges fit with residual ≤ 6.49 cm, hand-off
   seams ≤ 7.34 / 6.39 cm and loop closure ≤ 5.32 cm. Ultimate Punching's loop `15881` carries a -146.6° end turn in
   its timing row, but neither its wraps (CS-D3 removed the wrap step) nor its release apply it: the probe turns the
   attacker 0°.
   - Ultimate Punching's opener ends with a -146.6° actor turn. Its edge `15879 → 15881` must be registered for the
     CS-D3 turn undo (GM-D3).
   - Armbar 02 shares Armbar 01's part 2 row (receiver seam 2.49 cm).
   - Venis Grind and Punch shares the reviewed MPP part 2 row `15872` (fit `[0.00, 0, 1.01] / 0`).
   - RNC / Delay shares the reviewed RNC part 2 row `15988` (fit `[0.00, 0, 1.10] / -179.5`).
7. **Eleven played hold masters are not continuation parents.**
   - The masters: 11540, 11550, 11610, 11620, 11640, 11650, 11700, 11740, 11750, 16660 and 16670. The Character
     Creator offers them, but `resolveMoveset` allocates no continuation, so they stop with "Missing ground move"
     even with `likely` rows (measured on RNC / Delay 11700).
   - The reversal-folder masters 12100 / 12120 and the unreachable reversal 566 are left out (GM-D4).
8. **Release ends.**
   - The German suplex attacker's last pose is 2.86 cm from the face-up loop, but `attackEnding` sends it to stance
     48 unless `16500` is in `ACTOR_LYING_FILES` (GM-D6). With the edit the probe ends in `(49, 49)` with a 15.75 cm
     attacker step.
   - People's Elbow (actor end code 12) stands up to `12519` with a 92 cm maximum joint step (mean 28.8 cm), the
     same class of exit as Elbow crush in the CS packet.
   - Russian Neck Drop and Ebi attackers end 1.88 / 1.78 cm from the `12157` kneel-to-stand start.
9. **Wall fit.**
   - The German suplex reaches 3.31 m and the Russian Neck Drop 3.27 m from the defender's start pelvis; the half
     ring is 2.30 m. Every other unit stays within 1.90 m.
   - From the probe's start about 1.2 m off centre, the German suplex crosses a rope plane by 1.27 cm (GM-D7).
   - The Recliner Pin's kick-out touches a rope plane (0 cm, inherited from the kick-out clips).
10. **Reversal folder (slots 252–255, "Not Played": no selector in the match code).**
    - The clips share one authored frame. Triangle Hold `16268/16269` at identity reproduces Armbar
      `16258/16259`'s frame 0 with the roles swapped (3.63 / 3.72 cm), and Ebi `16288/16289` reproduces Rear Naked
      Choke `16278/16279`'s frame 0 exactly (0.00 cm), so slot 253 reverses 252 and slot 255 reverses 254. Each
      opener's last pose is the start of its loop.
    - Identity is therefore the authored placement, but contact fails: Armbar limb 58.3 %, Triangle 33.3 % (the
      bodies separate mid-move and in the loop), RNC 14.6 cm depth, Ebi 12.3 cm. All 7 rows become `hypothesis` at
      identity (GM-D5).
11. **CPU and M10-08.**
    - With the contract, the 529 directed certificates go from 4,140 to **4,186** (+46: Chris Benoit 6 → 8, because
      155 Armbar 01 and 158 Release German Suplex now certify and so release 236 and 242). Bradshaw and Bull
      Buchanan stay at 7 (Eye Gouge).
    - The 110 Austin / AKI Man replays are unchanged (`orderedTraceAggregateSha256` `4fe3acbc…`).
    - The startup set stays at 914 files with no population file; the on-demand ground-opener delta is **+0** (Strategy
      A).
    - Custom Character Creator wrestlers: 33 of the 36 selectable units now play to their end and certify (0
      today). With the 4 bundled owner cases, 35 of 40 plays reach their end.
12. **Unit suite with the contract: 1805 passed, 6 failed.** All 6 pin today's values: the CS catalog rows of
    `15740` / `16501`, Armbar 01's CPU-D4 loader, 23 → 24 fitted edges, 273 → 284 continuation parents and
    Benoit's 6 → 8 certificates (spec §8 lists the edits).

## 2. Inputs, conventions and method

### 2.1 Conventions

The conventions are those of every animation packet:
- metres and degrees unless a key says cm; +Y up; a clip faces +Z;
- a placement `(t, yaw)` puts the receiver's clip frame at the actor's position + `rotate(t, actorYaw)`, facing
  `actorYaw + yaw`;
- catalog rows round to 0.01 m and 0.5°, yaw in (-180, 180], `rotation_xyzw = [0, sin(y/2), 0, cos(y/2)]` (6 dp),
  and never carry `raw`;
- seams are mean joint distances.

### 2.2 Measurements

- **Class.** The class (end, posture) of a unit comes from its slot (`matRules.groundGrappleBaseSlot` /
  `groundGrappleSpecialSlot`). Its distance and yaw come from `matRules.groundClassPlacement` as integrated
  (CS-D7): head / face-up 1.00 m 0°, head / face-down 1.10 m 180°, feet / face-up 1.40 m 180°, feet / face-down
  1.40 m 0°, head / sitting 0.80 m 0°, feet / sitting 1.30 m 180°, head / all-fours 1.10 m 180°, feet / all-fours
  1.00 m 0°. No remaining receiver uses the all-fours or feet / sitting classes; the class reference rows of
  `upper_body.png` / `lower_body.png` show all four postures.
- **Opener sweep.** The receiver is swept along +Z at the class yaw from 0.20 to 1.90 m (0.05 m steps), 24 samples
  from frame 0 to the last drawn frame. The sweep reports:
  - BVH triangle overlap;
  - the deepest defender torso vertex inside the attacker's torso;
  - the attacker's hand, forearm, foot and shin gaps to the defender's surface (a limb within 3 cm is contact).
- **Continuation (GG-D2 hand-off).** The attacker loop starts on the opener's drawn pelvis (`Mat.prepareHold`
  rebase). Its yaw keeps the opener's end turn unless the edge is registered (CS-D3). The defender placement is the
  closed-form rigid fit of the loop's first defender pose onto the opener defender's last drawn pose
  (`common.continuity_placement`), computed for every opener distance of the class window and swept over 24 loop
  samples.
- **Wide sweep.** Where no window distance passes the opener rule, a wide sweep covers x -0.4..0.4 m, z -0.4..1.9 m
  and yaw 0 / 180°.
- **Reversal folder.** The shared-frame residuals and a 3-DOF grid around identity (yaw ±10°, x / z ±0.1 m).

### 2.3 Rules (all must hold for `likely`; `analysis.json` `rules`)

| Rule | Test |
|---|---|
| O1 | opener contact at the catalog distance: a limb within 3 cm in ≥ 60 % of samples and torso depth ≤ 10 cm |
| O2 | start snap \|catalog z − class z\| ≤ 0.20 m (RNC 246 precedent: 1.30 m against class 1.10 m) |
| O3 | kneel `12168` last pose → actor frame 0 ≤ 15 cm, class lying loop → receiver frame 0 ≤ 10 cm (pelvis-relative, best yaw) |
| C1 | continuation loop at the fitted placement: limb contact in 100 % of samples, torso depth ≤ 10 cm |
| C2 | hand-off seams (actor and receiver) ≤ 10 cm |
| C3 | every opener the continuation rests on is `likely` |
| R1 | reversal folder: shared-frame residual ≤ 5 cm, identity contact as O1 |
| F1 | file identity, actor path and timing rows present |

### 2.4 Choosing the opener distance

1. Take the distance nearest the class (or the reviewed distance of an already-`likely` opener) where the opener
   and, for a hold, its continuation both pass.
2. Otherwise take the nearest distance where the opener passes; its continuation stays `hypothesis`.
3. Otherwise take the smallest O1 violation in the window; the row stays `hypothesis`.

A reviewed opener keeps its row unless step 1 finds a distance for the pair (no reviewed row moves in this packet).

## 3. Openers (40 units)

| Master | Move | Slot / class | Opener files | Distance (m) | Why | Limb % | Depth cm | Kneel→actor cm | Loop→receiver cm | Opener row | Engine (custom) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 11500 | Armbar 01 | 236 head/face_up | 15737/15738 | 1.00 (class 1.0) | reviewed distance (pair passes) | 100.0 | 3.46 | 3.05 | 2.9 | reviewed | plays |
| 11510 | Armbar 02 | 236 head/face_up | 15747/15748 | 1.00 (class 1.0) | class | 100.0 | 2.09 | 12.69 | 0.22 | `likely` | plays |
| 11540 | Dragon Sleeper | 236 head/face_up | 15809/15810 | 1.20 (class 1.0) | nearest distance where the pair passes | 75.0 | 8.49 | 1.94 | 2.9 | `likely` | plays |
| 11550 | Eastern Stretch | 236 head/face_up | 15779/15780 | 1.15 (class 1.0) | nearest distance where the pair passes | 95.8 | 8.85 | 3.68 | 2.83 | `likely` | plays |
| 11560 | Eye Gouge | 236 head/face_up | 15899/15900 | 1.00 (class 1.0) | reviewed distance kept (no distance passes for the pair) | 100.0 | 14.12 | 1.94 | 2.9 | reviewed | Missing hold continuation |
| 11610 | Neck Wrench | 236 head/face_up | 15819/15820 | 1.20 (class 1.0) | nearest distance where the pair passes | 70.8 | 4.26 | 1.94 | 2.9 | `likely` | plays |
| 11620 | Sleeper Hold | 236 head/face_up | 15749/15750 | 1.20 (class 1.0) | smallest O1 violation in the window (no distance passes) | 70.8 | 10.58 | 1.94 | 2.9 | `hypothesis` (O1) | Missing ground move |
| 11630 | Strangle Hold | 236 head/face_up | 15799/15800 | 1.00 (class 1.0) | class | 100.0 | 0.00 | 2.12 | 2.9 | `likely` | plays |
| 11640 | Surfboard Stretch | 236 head/face_up | 15769/15770 | 1.05 (class 1.0) | nearest distance where the pair passes | 100.0 | 7.71 | 1.94 | 2.9 | `likely` | plays |
| 11650 | Triangle Hold | 236 head/face_up | 15759/15760 | 1.05 (class 1.0) | nearest distance where the pair passes | 87.5 | 8.37 | 2.14 | 2.9 | `likely` | plays |
| 11660 | Venis Grind and Punch | 236 head/face_up | 15935/15936 | 1.00 (class 1.0) | class | 91.7 | 0.00 | 2.55 | 2.75 | `likely` | plays |
| 11700 | Rear Naked Choke /Delay | 238 head/face_down | 15995/15996 | 1.10 (class 1.1) | class | 95.8 | 7.02 | 2.09 | 5.22 | `likely` | plays |
| 11740 | Ankle Lock | 240 feet/face_up | 16300/16301 | 1.40 (class 1.4) | class | 95.8 | 0.00 | 3.48 | 2.9 | `likely` | plays |
| 11750 | Boston Crab | 240 feet/face_up | 16330/16331 | 1.40 (class 1.4) | class | 100.0 | 7.16 | 4.09 | 2.9 | `likely` | plays |
| 11760 | Figure 4 Leg Lock | 240 feet/face_up | 16380/16381 | 1.40 (class 1.4) | class | 100.0 | 0.00 | 1.73 | 2.9 | `likely` | plays |
| 11810 | Reverse Figure 4 Leg Lock | 240 feet/face_up | 16320/16321 | 1.40 (class 1.4) | class | 100.0 | 0.00 | 4.24 | 3.16 | `likely` | plays |
| 11890 | Indian Deathlock | 242 feet/face_down | 16470/16471 | 1.40 (class 1.4) | class | 95.8 | 0.00 | 6.02 | 5.13 | `likely` | plays |
| 11920 | Release German Suplex | 242 feet/face_down | 16500/16501 | 1.50 (class 1.4) | nearest distance where the pair passes | 75.0 | 8.02 | 2.47 | 5.04 | `likely` | plays |
| 11970 | Buffalo Sleeper Hold | 244 head/sitting | 16083/16084 | 0.80 (class 0.8) | class | 95.8 | 0.00 | 1.5 | 1.33 | `likely` | plays |
| 11980 | Dragon Sleeper Hold | 244 head/sitting | 16093/16094 | 0.80 (class 0.8) | class | 87.5 | 0.62 | 3.57 | 0.81 | `likely` | plays |
| 11990 | Eastern Stretch | 244 head/sitting | 16073/16074 | 0.80 (class 0.8) | class | 95.8 | 0.00 | 1.5 | 1.33 | `likely` | plays |
| 12000 | Front Headlock | 244 head/sitting | 16063/16064 | 0.80 (class 0.8) | class | 83.3 | 1.44 | 3.57 | 0.81 | `likely` | plays |
| 12020 | Ne-han | 244 head/sitting | 16123/16124 | 0.85 (class 0.8) | nearest distance where the pair passes | 100.0 | 6.86 | 4.33 | 1.37 | `likely` | plays |
| 12100 | Armbar | 252 None | 16258/16259 | 0.00 (class n/a) | smallest O1 violation in the window (no distance passes) | 58.3 | 0.00 | - | - | `hypothesis` (O1) | - |
| 12110 | Triangle Hold | 253 None | 16268/16269 | 0.00 (class n/a) | smallest O1 violation in the window (no distance passes) | 33.3 | 0.00 | - | - | `hypothesis` (O1) | - |
| 12120 | Rear Naked Choke | 254 None | 16278/16279 | 0.00 (class n/a) | smallest O1 violation in the window (no distance passes) | 100.0 | 14.59 | - | - | `hypothesis` (O1) | - |
| 12130 | Ebi | 255 None | 16288/16289 | 0.00 (class n/a) | smallest O1 violation in the window (no distance passes) | 62.5 | 12.30 | - | - | `hypothesis` (O1) | - |
| 16640 | Bow Pin | 155 head/face_up | 15829/15830 | 1.00 (class 1.0) | class | 91.7 | 0.00 | 3.23 | 2.9 | `likely` | plays |
| 16660 | Front Headlock | 155 head/face_up | 15789/15790 | 1.15 (class 1.0) | nearest distance where the pair passes | 75.0 | 8.35 | 11.91 | 0.22 | `likely` | plays |
| 16670 | Gangsta Stretch | 155 head/face_up | 15923/15924 | 1.00 (class 1.0) | class | 83.3 | 0.00 | 2.88 | 2.78 | `likely` | plays |
| 16680 | Goku-Raku Stretch | 155 head/face_up | 15849/15850 | 1.15 (class 1.0) | nearest distance where the pair passes | 100.0 | 9.66 | 5.78 | 3.37 | `likely` | plays |
| 16690 | People's Elbow | 155 head/face_up | 15933/15934 | 1.00 (class 1.0) | class | 95.8 | 0.00 | 2.32 | 3.25 | `likely` | plays |
| 16700 | Ultimate Punching | 155 head/face_up | 15879/15880 | 1.00 (class 1.0) | class | 100.0 | 7.23 | 3.53 | 3.71 | `likely` | plays |
| 16710 | Undertaker's Pin | 155 head/face_up | 15945/15946 | 1.00 (class 1.0) | class | 100.0 | 5.48 | 1.5 | 6.8 | `likely` | plays |
| 16730 | Recliner Pin | 156 head/face_down | 16025/16026 | 1.25 (class 1.1) | nearest distance where the pair passes | 100.0 | 7.96 | 3.83 | 5.32 | `likely` | plays |
| 16740 | Rings of Saturn | 156 head/face_down | 16015/16016 | 1.10 (class 1.1) | class | 87.5 | 3.52 | 2.88 | 5.16 | `likely` | plays |
| 16750 | Russian Neck Drop | 156 head/face_down | 16035/16036 | 0.90 (class 1.1) | smallest O1 violation in the window (no distance passes) | 75.0 | 10.38 | 3.7 | 4.83 | `hypothesis` (O1) | Missing ground move |
| 16760 | Figure 4 Pin | 157 feet/face_up | 16360/16361 | 1.40 (class 1.4) | class | 100.0 | 2.52 | 1.5 | 2.9 | `likely` | plays |
| 16780 | Spinning Toe Hold | 157 feet/face_up | 16392/16393 | 1.40 (class 1.4) | class | 95.8 | 0.00 | 1.85 | 2.9 | `likely` | plays |
| 16810 | Ankle Lock | 158 feet/face_down | 16504/16505 | 1.40 (class 1.4) | class | 100.0 | 0.00 | 1.5 | 5.13 | `likely` | plays |

## 4. Continuations

| Opener → continuation | Mode (opener end turn) | Placement [x, 0, z] / yaw | Fit residual cm | Seams actor / receiver cm | Loop limb % | Loop depth cm | Closure cm | Catalog row | Status |
|---|---|---|---|---|---|---|---|---|---|
| 15737 → 15739/15740 Armbar 01 | kept (-0°) | [0.21, 0, 0.25] / -2.5 | 6.49 | 7.34 / 6.39 | 100.0 | 1.28 | 0.00 | defines | `likely` |
| 15747 → 15739/15740 Armbar 02 | kept (-0°) | [0.21, 0, 0.24] / -1 | 2.51 | 3.52 / 2.49 | 100.0 | 1.58 | 0.00 | shares | `likely` |
| 15809 → 15811/15812 Dragon Sleeper | kept (-0°) | [0.00, 0, 0.54] / -0.5 | 1.74 | 1.75 / 1.78 | 100.0 | 1.47 | 0.91 | defines | `likely` |
| 15779 → 15781/15782 Eastern Stretch | kept (-0°) | [0.00, 0, 1.15] / 1.5 | 1.91 | 5.62 / 1.93 | 100.0 | 9.68 | 2.18 | defines | `likely` |
| 15899 → 15901/15902 Eye Gouge | kept (-0°) | [-0.01, 0, 1.02] / -0.5 | 3.09 | 0.75 / 3.13 | 100.0 | 11.78 | 0.52 | defines | `hypothesis` (C1) |
| 15819 → 15821/15822 Neck Wrench | kept (-0°) | [-0.00, 0, 0.58] / 0.5 | 0.93 | 0.91 / 0.89 | 100.0 | 8.59 | 2.33 | defines | `likely` |
| 15749 → 15751/15752 Sleeper Hold | kept (-0°) | [0.00, 0, 0.48] / 0.5 | 2.41 | 0.65 / 2.45 | 100.0 | 8.34 | 0.69 | defines | `hypothesis` (C3) |
| 15799 → 15801/15802 Strangle Hold | kept (-0°) | [-0.01, 0, -0.00] / -0.5 | 1.07 | 0.70 / 1.28 | 100.0 | 0.00 | 0.49 | defines | `likely` |
| 15769 → 15771/15772 Surfboard Stretch | kept (-0°) | [-0.05, 0, 0.46] / 0 | 1.58 | 1.48 / 1.44 | 100.0 | 1.01 | 1.36 | defines | `likely` |
| 15759 → 15761/15762 Triangle Hold | kept (-0°) | [0.25, 0, 0.45] / -1 | 1.99 | 2.10 / 2.00 | 100.0 | 9.94 | 0.72 | defines | `likely` |
| 15935 → 15871/15872 Venis Grind and Punch | kept (-0°) | [0.00, 0, 1.01] / 0 | 2.15 | 5.15 / 2.23 | 100.0 | 6.65 | 5.32 | shares | reviewed row kept |
| 15995 → 15987/15988 Rear Naked Choke /Delay | kept (-0°) | [0.00, 0, 1.10] / -179.5 | 0.51 | 2.26 / 0.57 | 100.0 | 6.97 | 0.79 | shares | reviewed row kept |
| 16300 → 16302/16303 Ankle Lock | kept (-0°) | [-0.00, 0, 1.39] / -179.5 | 3.02 | 1.39 / 3.04 | 100.0 | 0.00 | 1.39 | defines | `likely` |
| 16330 → 16332/16333 Boston Crab | kept (-0°) | [0.00, 0, 1.40] / -179.5 | 0.68 | 1.02 / 0.77 | 100.0 | 6.99 | 1.09 | defines | `likely` |
| 16380 → 16382/16383 Figure 4 Leg Lock | kept (-0°) | [-0.00, 0, 1.40] / 179.5 | 0.58 | 0.67 / 0.69 | 100.0 | 0.00 | 0.29 | defines | `likely` |
| 16320 → 16322/16323 Reverse Figure 4 Leg Lock | kept (-0°) | [-0.00, 0, 1.40] / -179.5 | 1.81 | 1.00 / 1.75 | 100.0 | 0.00 | 1.66 | defines | `likely` |
| 16470 → 16472/16473 Indian Deathlock | kept (-0°) | [-0.01, 0, 1.39] / 0.5 | 0.32 | 3.09 / 0.80 | 100.0 | 2.48 | 2.66 | defines | `likely` |
| 16083 → 16085/16086 Buffalo Sleeper Hold | kept (-0°) | [-0.00, 0, 0.80] / 0.5 | 1.40 | 2.38 / 1.46 | 100.0 | 4.04 | 0.56 | defines | `likely` |
| 16093 → 16095/16096 Dragon Sleeper Hold | kept (-0°) | [0.00, 0, 0.81] / -0.5 | 0.58 | 1.05 / 0.56 | 100.0 | 1.45 | 0.54 | defines | `likely` |
| 16073 → 16075/16076 Eastern Stretch | kept (-0°) | [0.00, 0, 0.79] / 3.5 | 2.54 | 4.89 / 2.61 | 100.0 | 2.88 | 2.18 | defines | `likely` |
| 16063 → 16065/16066 Front Headlock | kept (-0°) | [0.00, 0, 0.80] / 1.5 | 1.59 | 2.44 / 1.76 | 100.0 | 1.70 | 1.31 | defines | `likely` |
| 16123 → 16125/16126 Ne-han | kept (-0°) | [-0.01, 0, 0.83] / -0.5 | 1.53 | 1.46 / 1.59 | 100.0 | 8.76 | 1.32 | defines | `likely` |
| 16258 → 16260/16261 Armbar | kept (-0°) | [0.08, 0, -0.02] / -1 | 6.11 | 7.93 / 6.12 | 4.2 | 0.00 | 1.75 | defines | `hypothesis` (C3, C1) |
| 16268 → 16270/16271 Triangle Hold | kept (-0°) | [-0.00, 0, -0.00] / 0.5 | 1.59 | 0.91 / 1.70 | 0.0 | 0.00 | 1.56 | defines | `hypothesis` (C3, C1) |
| 16278 → 16280/16281 Rear Naked Choke | kept (-0°) | [-0.00, 0, -0.00] / 0 | 1.17 | 0.82 / 1.21 | 100.0 | 13.20 | 1.39 | defines | `hypothesis` (C3, C1) |
| 15829 → 15831/15832 Bow Pin | kept (-0°) | [-0.00, 0, 0.30] / 0 | 0.04 | 1.88 / 0.02 | 100.0 | 0.00 | 0.28 | defines | `likely` |
| 15789 → 15791/15792 Front Headlock | kept (-0°) | [-0.00, 0, 1.14] / 1.5 | 2.02 | 1.67 / 2.03 | 100.0 | 8.90 | 1.31 | defines | `likely` |
| 15923 → 15925/15926 Gangsta Stretch | kept (-0°) | [-0.00, 0, 1.00] / 0.5 | 1.24 | 1.60 / 1.37 | 100.0 | 0.00 | 1.18 | defines | `likely` |
| 15849 → 15851/15852 Goku-Raku Stretch | kept (-0°) | [0.01, 0, 1.15] / 1 | 1.68 | 2.72 / 1.71 | 100.0 | 6.43 | 0.87 | defines | `likely` |
| 15879 → 15881/15882 Ultimate Punching | undone (-146.6°) | [0.03, 0, 1.01] / -3 | 2.90 | 5.39 / 2.90 | 100.0 | 7.37 | 2.76 | defines | `likely` |
| 15945 → 15947/15948 Undertaker's Pin | kept (-0°) | [-0.00, 0, 0.97] / 0 | 0.39 | 1.49 / 0.39 | 100.0 | 1.65 | 0.28 | defines | `likely` |
| 16025 → 16027/16028 Recliner Pin | kept (-0°) | [0.00, 0, 1.25] / 180 | 1.14 | 0.66 / 1.19 | 100.0 | 8.69 | 1.19 | defines | `likely` |
| 16015 → 16017/16018 Rings of Saturn | kept (-0°) | [0.02, 0, 1.10] / -179.5 | 2.17 | 1.98 / 2.23 | 100.0 | 2.51 | 1.64 | defines | `likely` |
| 16360 → 16362/16363 Figure 4 Pin | kept (-0°) | [-0.00, 0, 1.39] / -179.5 | 0.79 | 1.68 / 0.98 | 100.0 | 0.00 | 0.65 | defines | `likely` |
| 16392 → 16394/16395 Spinning Toe Hold | kept (-0°) | [0.00, 0, 1.40] / -179.5 | 1.47 | 1.46 / 1.49 | 100.0 | 0.00 | 1.52 | defines | `likely` |
| 16504 → 16506/16507 Ankle Lock | kept (-0°) | [-0.00, 0, 1.39] / -1.5 | 2.00 | 0.56 / 2.07 | 100.0 | 0.00 | 0.72 | defines | `likely` |

The continuation rows are the defining edge's fit. The three shared edges are:
- Armbar 02 → `15740`;
- Venis → `15872`;
- RNC / Delay → `15988`.

Each keeps the shared row: its receiver seam with the shared row is ≤ 10 cm and the loop contact is unchanged.

## 5. The three Singles receivers

| Receiver | Today | Measured | Proposed |
|---|---|---|---|
| `15740` Armbar 01 part 2 (Benoit 155; also Armbar 02, The Rock's reference 236) | `[0.21, 0, 0.25] / -2.5°` `hypothesis` | opener 1.00 m (reviewed): loop limb 100 %, one hand 0 %, depth 1.28 cm; from opener 1.10 m one hand 78–100 %, two hands from 1.20 m (65 %) | `likely`, same values |
| `15902` Eye Gouge part 2 (Bradshaw, Bull Buchanan 236) | `[-0.01, 0, 1.02] / -0.4°` `hypothesis` | loop depth by opener distance 0.80–1.20 m: 10.95, 12.57, 14.18, 13.12, **11.78 (1.00)**, 12.30, 13.32, 12.74, 11.41 cm; the opener fails O1 from 1.25 m (58.3 %) | `hypothesis` at `[-0.01, 0, 1.02] / -0.5°` (GM-D2 offers promotion) |
| `16501` Release German Suplex (Benoit 158) | `[0, 0, 1.40] / 0°` `hypothesis` | torso depth 13.1–14.8 cm from 1.10 to 1.40 m, 10.85 cm at 1.45 m, **8.02 cm at 1.50 m** (limb 75 %), 8.55 cm at 1.55 m | `likely` `[0, 0, 1.50] / 0°` + GM-D6 + GM-D7 |

## 6. Engine probes (custom Character Creator wrestler per unit, plus the bundled owners)

| Play | Today | Proposed | States | Start step max cm (A/R) | Hand-off step max cm | Rope clearance cm |
|---|---|---|---|---|---|---|
| `custom:236:11500` | Missing hold continuation | plays | (85, 86) → (72, 73) → (48, 49) | 10.17 / 10.07 | 26.33 / 24.07 | 112.83 |
| `owner:chris-benoit:155:11500` | Missing hold continuation | plays | (85, 86) → (72, 73) → (48, 49) | 10.17 / 10.07 | 26.33 / 24.07 | 112.83 |
| `custom:236:11510` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 25.99 / 3 | 24.95 / 6.28 | 108.73 |
| `custom:236:11540` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 20.31 / 10.07 | 14.59 / 6.01 | 97.15 |
| `custom:236:11550` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 18.32 / 9.97 | 20.36 / 4.31 | 99.02 |
| `custom:236:11560` | Missing hold continuation | Missing hold continuation | (85, 86) | 7.5 / 10.07 | - | 112.83 |
| `owner:bradshaw:236:11560` | Missing hold continuation | Missing hold continuation | (85, 86) | 7.5 / 10.07 | - | 112.83 |
| `owner:bull-buchanan:236:11560` | Missing hold continuation | Missing hold continuation | (85, 86) | 7.5 / 10.07 | - | 112.83 |
| `custom:236:11610` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 20.31 / 10.07 | 3.97 / 2.41 | 97.15 |
| `custom:236:11620` | Missing ground move | Missing ground move | - | - | - | 112.83 |
| `custom:236:11630` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 8.99 / 10.07 | 4.27 / 5.19 | 112.83 |
| `custom:236:11640` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 7.42 / 10.07 | 7.05 / 4.96 | 112.15 |
| `custom:236:11650` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 11.88 / 10.07 | 11.53 / 4.83 | 63.77 |
| `custom:236:11660` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 11.08 / 6.6 | 12.8 / 5.92 | 112.83 |
| `custom:238:11700` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 8.98 / 13.1 | 19.21 / 1.01 | 102.83 |
| `custom:240:11740` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 8.39 / 10.07 | 4.82 / 7.5 | 72.83 |
| `custom:240:11750` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 11.53 / 10.07 | 3.06 / 1.41 | 72.83 |
| `custom:240:11760` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 5.94 / 10.07 | 2.91 / 1.21 | 72.83 |
| `custom:240:11810` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 11.94 / 9.09 | 6.53 / 4.92 | 72.83 |
| `custom:242:11890` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 17.56 / 11.22 | 5.97 / 1.09 | 72.83 |
| `custom:242:11920` | Missing ground move | plays | (85, 86) → (49, 49) | 9.57 / 10.71 | - | -1.27 |
| `owner:chris-benoit:158:11920` | Missing ground move | plays | (85, 86) → (49, 49) | 9.57 / 10.71 | - | -1.27 |
| `custom:244:11970` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 3.59 / 4.4 | 11.04 / 3.51 | 128.92 |
| `custom:244:11980` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 8.21 / 5.35 | 5.88 / 1.55 | 128.92 |
| `custom:244:11990` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 3.59 / 4.56 | 23.63 / 6.19 | 128.92 |
| `custom:244:12000` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 8.21 / 5.35 | 6.12 / 4.18 | 128.92 |
| `custom:244:12020` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 11.89 / 9.86 | 10.32 / 6.85 | 104.55 |
| `custom:155:16640` | Missing ground move | plays | (85, 86) → (68, 69) → (68, 69) → (49, 49) | 10.39 / 10.07 | 31.93 / 0.23 | 80.35 |
| `custom:155:16660` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 24.87 / 3 | 3.37 / 4.83 | 94.66 |
| `custom:155:16670` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 8.76 / 10.62 | 11.31 / 2.4 | 98.06 |
| `custom:155:16680` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 22.79 / 10.58 | 10.46 / 3.5 | 99.85 |
| `custom:155:16690` | Missing ground move | plays | (85, 86) → (48, 49) | 9.84 / 10.33 | - | 109.87 |
| `custom:155:16700` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 11.44 / 16.75 | 14.03 / 4.64 | 112.82 |
| `custom:155:16710` | Missing ground move | plays | (85, 86) → (68, 69) → (68, 69) → (49, 49) | 3.59 / 21.6 | 6.15 / 1 | 69.74 |
| `custom:156:16730` | Missing ground move | plays | (85, 86) → (68, 69) → (68, 69) → (49, 49) | 16.65 / 15.98 | 2.51 / 2.89 | 0 |
| `custom:156:16740` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 8.76 / 11.43 | 5.59 / 8.53 | 102.83 |
| `custom:156:16750` | Missing ground move | Missing ground move | - | - | - | 102.83 |
| `custom:157:16760` | Missing ground move | plays | (85, 86) → (68, 69) → (68, 69) → (49, 49) | 3.59 / 9.96 | 8.92 / 2.69 | 52.33 |
| `custom:157:16780` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 7.51 / 10.07 | 10.5 / 3.02 | 59.96 |
| `custom:158:16810` | Missing ground move | plays | (85, 86) → (72, 73) → (48, 49) | 3.59 / 11.09 | 1.33 / 7.81 | 72.83 |

Start steps are the attacker's snap from the class kneel to the catalog distance (the defender is anchored). The
hand-off step is the largest joint step when the loop starts. The probe position is the same for every unit (about
1.2 m off centre).
- Every hold leaves its loop for `(48, 49)` with the 20 cm blended step of the reviewed ground holds.
- The pins leave through the generic kick-out clips `12280/12281` (62–155 cm steps, as recorded by the CS packet for
  pin kick-outs).

## 7. CPU certificates, M10-08 and preload

| Probe | Engine at `edded9b8` | With the contract |
|---|---|---|
| 529 directed certificates (`certificates529.sha256`) | `b644dc5e…`, 4,140 ground openers | `7c3a875f…`, **4,186** |
| Chris Benoit ground openers | 6 (236 withheld by 155, 242 by 158) | **8** |
| Bradshaw / Bull Buchanan | 7 / 7 | 7 / 7 (Eye Gouge part 2 stays `hypothesis`) |
| 110 M10-08 replays (`orderedTraceAggregateSha256`) | `4fe3acbc…` | `4fe3acbc…` (unchanged) |
| Startup set (this packet's probe) | 914 files, no population file | 914 files, no population file |
| `preload.groundOpenersOnDemand` (Strategy A) | +0 files | **+0 files** |
| `preload.groundOpenersIfPreloaded` (Strategy B, not used) | 134 files (all 23) | 140 files |

## 8. Reversal folder (slots 252–255)

| Master | Slot | Files | Shared frame (cm) | Identity contact | Grid ±10° / ±0.1 m | Rows |
|---|---|---|---|---|---|---|
| 12100 Armbar | 252 | 16258/16259 + 16260/16261 | vs 12110: 3.63 / 3.72 | limb 58.3 %, depth 0 | 17 of 45 pass (nearest `[0, 0, 0.10] / 0`) | `hypothesis` (O1; loop C1 4.2 %) |
| 12110 Triangle Hold | 253 | 16268/16269 + 16270/16271 | vs 12100: 3.72 / 3.63 | limb 33.3 % | 0 of 45 | `hypothesis` (O1; loop 0 %) |
| 12120 Rear Naked Choke | 254 | 16278/16279 + 16280/16281 | vs 12130: 0.00 / 0.00 | depth 14.6 cm | 8 of 45 (nearest `[0, 0, 0] / -10`, 9.4 cm) | `hypothesis` (O1; loop 13.2 cm) |
| 12130 Ebi | 255 | 16288/16289 | vs 12120: 0.00 / 0.00 | limb 62.5 %, depth 12.3 cm | 0 of 45 | `hypothesis` (O1) |

Every opener start is 20–48 cm from the kneel and 19–30 cm from the nearest lying loop: these moves start from a
seated tangle, not from the kneel. No selector reaches them (nm-slot-map). The editor offers one candidate for each
slot, and every one of the 64 reference wrestlers stores 253 and 255. The opener files' wall fit
(`Mat.groundReversalFits`) would matter only after a selector exists: the opener reach is 1.74 / 1.89 / 0.96 /
1.55 m.

## 9. Contact sheets (`screenshots/`, PNG, Blender Workbench, Steve Austin reference mesh)

| Sheet | Rows |
|---|---|
| `singles.png` | Armbar 01 (opener at 1.00 m, hold hand-off, loop), Eye Gouge (opener, hand-off at 1.00 m, loop at opener 1.20 m), Release German Suplex (side view at 1.50 m, top view of the whole move) |
| `upper_body.png` | head-end class references (kneel against face-up, face-down, sitting, all-fours), Strangle Hold, Dragon Sleeper, Bow Pin, Ultimate Punching (face up), RNC / Delay, Recliner Pin, Rings of Saturn (face down), Buffalo Sleeper, Ne-han (sitting), People's Elbow, the `hypothesis` Sleeper Hold and Russian Neck Drop (window best and the off-axis wide-sweep pass) |
| `lower_body.png` | feet-end class references, Ankle Lock, Boston Crab, Figure 4 Leg Lock, Reverse Figure 4, Indian Deathlock, Figure 4 Pin, Spinning Toe Hold, Ankle Lock (158) |
| `continuations.png` | hand-offs (opener's last pose as ghosts) for Armbar 01, Armbar 02 (shared row), Ultimate Punching (turn undone, plus the turn-kept start of today), Venis (shared MPP row), RNC / Delay (shared RNC row), Eastern Stretch, Recliner Pin, Ne-han, Eye Gouge |
| `reversals.png` | the four reversal-folder masters at identity with the role-swapped mate's frame 0 as ghosts, three samples and the loop |

## 10. Anomalies

- **CS held-back note.** The CS packet's held-back note for Armbar 01 part 2 ("bodies interpenetrate 13–14 cm" at
  1.00 m) does not reproduce: the same placement measures 1.28 cm over 24 loop samples. The CS analysis kept no
  sweep for that variant. Its "no hand touches" part does reproduce (one hand 0 %).
- **Eye Gouge opener depth.** The reviewed Eye Gouge opener `15900` (GG, `likely` at 1.00 m) measures 14.12 cm
  torso depth at 1.00 m under this packet's O1. Its row is not changed; GM-D2 records the inconsistency.
- **Russian Neck Drop axis.** Russian Neck Drop's only passing placements are 0.2–0.4 m off the kneel axis (wide
  sweep: 12 of 240 pass), so the clip pair looks authored for a side-on attacker.
- **People's Elbow exit.** The attacker ends code 12 (state 1) and is sent to stance with a 92 cm maximum joint step.
- **Pin kick-outs.** The pins' kick-out clips `12280/12281` step 62–155 cm; this was recorded before and is outside
  the scope of this packet.
- **Unreachable reversal parent.** Master 566 (Double Chokelift Slam reversal variant 3) is a hold parent missing
  from `continuationParents` but unreachable.

## 11. Reproduction and scripts

`run_all.sh` checks that `src/`, `data/`, `assets/`, `tests/`, the CPU probe and the GG / CS / giant159-kc / rig
packets match `edded9b8`. It also checks for Blender 5.0.1. It then runs, in order:

- `enumerate.py`: population, units, shared parents;
- `probe.test.ts` (engine today);
- `measure.py fit`, followed by Blender sweep round 1;
- `measure.py cont`, followed by Blender sweep round 2;
- `measure.py read`, which writes `proposed.json`;
- `probe.test.ts` with the contract;
- the CPU probe today and with the contract;
- `tiles.py`, the Blender render and `build_sheet.py` (PNG, 256-colour palette);
- `build_outputs.py`.

Python needs numpy and Pillow; Node needs the repository's `node_modules`. `vitest.probe.config.mts` also runs the
repository suite with the contract (`GM_SUITE=1`, spec §8).
