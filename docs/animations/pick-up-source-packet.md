# Pick-up source packet (56/57)

Reviewed **2026-11-25** by headless decoding of the shared pick-up clips and a
Blender mesh check (Blender 5.0.1, MCP add-on 1.8, protocol 15). This is the
review the [ground placement review](ground-placement-review.md#pick-up-step-1-56)
left open: it recorded the four step-1 placements (decision 7) and found that
steps 4 and 5 do not continue step 3. They do not need to: they are
**branches**. The user **approved all four recommendations on 2026-11-25** and
they were integrated the same day ([integration](#integration),
[decision log §38](../combat/IMPLEMENTATION-DECISIONS.md#38-pick-up-5657--2026-11-25)).

## Findings

| Topic | Finding | Status |
| --- | --- | --- |
| Branches | Step 1 lifts the head, then **either** step 2 (pull him up) **or** step 5 (sit him up and let go). After step 2, **either** step 3 **or** step 4. Every join continues in one frame (1–5 cm, pair relation 0–3 cm) | Measured |
| Step 3 | Stands the opponent up: face up he ends about 0.9 m away, roughly facing the attacker; face down, 0.3 m ahead with his back to him | Measured, visual |
| Step 4 | Face up: the opponent swings as he rises and the attacker ends **doubled over** (12562's first pose, 3.5–4 cm). Face down: both end in the **back-hold loop's** poses (1.6–1.9 cm), 12–15 cm closer than its approved placement | Measured, visual |
| Step 5 | The opponent is left **sitting up** (face up, 0.6 cm from 12220) or **on all fours** (face down, 1 cm from lying pose 26) | Measured, visual |
| Short form | Picks up a **sitting or kneeling** opponent (receiver starts 0–1.6 cm from 12220 / 12245); step 1, then the same two endings as steps 3 / 4 | Measured |
| Source | 56: from standing, R near a lying opponent (< 100). 57 makes a **type-11 roll** automatically, "(health ≤ 128)", result unverified. 56 sets 1/24/48/52, 57 sets 1/24/48/49/52/95/96. No timing rows | Source facts |

Machine-readable results: [`analysis_results.json`](pick-up-source-packet/analysis_results.json)
(starts, ends, joins, relations, fitted end turns) and
[`mesh_results.json`](pick-up-source-packet/mesh_results.json) (short-form
placements).

## The clips

All are embedded-GLB identities in `assets/animations/shared/ground/picking-up/`
(actor file; receiver = actor + 1), none in the file map yet. Approach =
the opponent's posture × the side his head is on, seen by the attacker
standing at his side (the review's decision 7):

| Approach | Opponent | Head on the attacker's | Step 1 | 2 | 3 | 4 | 5 | Short form 1 / 2 / 3 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | face up | left | 12248 | 12174 | 12178 | 12182 | 12198 | 12206 / 12210 / 12214 |
| 2 | face up | right | 12250 | 12176 | 12180 | 12184 | 12200 | 12208 / 12212 / 12216 |
| 3 | face down | right | 12254 | 12188 | 12192 | 12196 | 12225 | 12233 / 12237 / 12241 |
| 4 | face down | left | 12252 | 12186 | 12190 | 12194 | 12223 | 12231 / 12235 / 12239 |

Baked lengths (samples − 1): step 1 18/16/16/16, step 2 26, step 3 22/22/18/20,
step 4 26 (receiver 20) / 26 (20) / 18 / 18, step 5 22/22/26/28 (receiver 26),
short form 28/28/24/24, 22, 26 (receiver 20) / 26 (20) / 14 / 14. The face-up
short form's steps 2 and 3 are byte-identical to long steps 3 and 4.
11951/11952 in the same folder are unpaired and belong to neither chain.

## Branch structure

Every candidate join was measured in raw clip coordinates
(`analysis_results.json` → `joins`):

| Join | Actor / receiver pose | Absolute | Pair relation change |
| --- | --- | --- | --- |
| 1 → 2 | 1.1–4.9 / 1.0–2.5 cm | 1.1–4.9 / 1.0–2.5 | 0–1 cm |
| 2 → 3 | 1.4–2.7 / 1.7–2.2 | 1.3–3.0 / 1.7–1.9 | 1–2.2 cm |
| 2 → 4 | 1.1–1.6 / 1.9–2.2 | 1.3–2.1 / 1.8–2.3 | 1.4–3.2 cm |
| 1 → 5 | 1.1–4.9 / 1.0–2.5 | 1.1–4.9 / 1.0–2.5 | 0–1 cm |
| short 1 → 2, 1 → 3 | 1.2–2.0 / 0.9–2.2 | 1.1–1.8 / 1.4–1.9 | 1–2 cm |
| 3 → 4 (not a join) | 17–29 / 42–52 | 34–44 / 42–55 | 24–56 cm |
| 2 → 5 (not a join) | 40–54 / 47–63 | 50–67 / 44–63 | 58–72 cm |

So steps 3 and 4 both start where step 2 ends, and step 5 where step 1 ends.
The review's 17–104 cm "jumps" were 3 → 4 and 4 → 5, which are not joins.
All steps of an approach share the step-1 placement.

![Face up: steps 3, 4 and 5](pick-up-source-packet/screenshots/face_up_branches.png)

![Face down: steps 3, 4 and 5](pick-up-source-packet/screenshots/face_down_branches.png)

## Endings

With the step-1 placement applied (relation = the receiver's pelvis in the
attacker's facing frame):

| Ending | Attacker ends | Receiver ends | Receiver relation |
| --- | --- | --- | --- |
| Step 3, face up | back to stance (12519), 0.8–0.9 cm | standing-ish, 14.3 cm from stance (16 from dazed) | 77–88 cm ahead, 35–45 to the side, facing −144° to −147° |
| Step 3, face down | back to stance, 0.9–1.0 cm | the same, 14.4 cm | 30–36 cm ahead, back turned (24–37°) |
| Step 4, face up | doubled over (12562 frame 0), 3.5–4.0 cm | back to stance, 1.4–1.7 cm | about 1 m ahead, facing ±151–156° |
| Step 4, face down | back-hold actor pose (11909), 1.6 cm | back-hold target pose (11910), 1.8 cm | 2.5–5.6 cm ahead, 10–14° (the loop: 17.8 cm, 15°) |
| Step 5 | back to stance, 1.4–2.3 cm | sitting pose 25 / kneeling pose 26, 0.6–1.0 cm | 75–86 cm away |

The attacker's endings all match a free pose within 4 cm. Fitted end turns
(engine sign, to the next state's first frame) are in `analysis_results.json` →
`endTurns`, for example ±81–89° for the attacker after step 3, ±75–80° into
12562 after the face-up step 4, ±89–90° into the back hold. Step 3's receiver
matches no free pose closer than 14 cm, so going to 48 changes his pose by
about 14 cm.

The face-down step 4 matches the in-ring back hold (decision log §30) to the
pose, but the opponent stands 12–15 cm closer than the approved 0.47 m loop
placement. Handing off to the loop with that placement moves him 12–15 cm, the
same order as the other handoffs the engine already accepts.

## Short form

The short form's step 1 starts with the attacker exactly as long step 1 starts
(0–5 cm) and the opponent sitting (face up, 12220, 0 cm) or kneeling (face down,
12245, 1.6 cm), the poses step 5 leaves him in. Placement:

- **Face up (1, 2):** the long placement. Short steps 2/3 are long steps 3/4 and
  join in the same frame; at that placement the hands hold the head from frame 5
  to the end with no core overlap.
- **Face down (3, 4):** kneeling up moves the opponent's root 29 cm, and at the
  long placement the attacker's legs stand in the opponent on all 25 frames (192
  deep vertices). A contact search puts him at **[−0.31, 0, 0.99] m / 90°**
  (approach 3) and **[0.31, 0, 0.99] m / 270°** (approach 4): 34 and 81 deep
  vertices on step 1, hands on the opponent from frame 13. Deriving the
  placement from step 5's root travel instead ([−0.52, 0, 0.75]) overlaps the
  cores.

![Short forms](pick-up-source-packet/screenshots/short_forms.png)

## Rules the slice must follow

From the specs and research tables, unchanged:

- R from standing (1), near a lying opponent within 100 units, enters 56/57
  (`nm-player-states.csv` row 56; Blueprint §6.1 lists R as guard, pick up, out
  of the corner or 64). As for 70, only a wrestler in **49** is a target (§28).
- 57 rolls **type 11** (REVERSALS §8: Spirit table 100 → 600 … 0 → 100; the
  intermediate values are not recorded) without any input, with the note
  "(health ≤ 128)"; what success plays is an open item (REVERSALS §9).
- 56 can set 1, 24, 48, 52; 57 can set 1, 24, 48, 49, 52, 95, 96. 24 (stuck in
  the corner) and 52 (tree of woe) are corner outcomes for milestone 9.

## Decisions requested

All four were approved as recommended on 2026-11-25.

1. **Clips, placement and entry:** use the tree above. R from standing within
   100 units of an opponent in 49 (same area) picks him up instead of guarding.
   Approach by posture × the side of him the attacker stands on (head on his
   left or right); sitting and kneeling opponents get the short form. The
   attacker walks to the step-1 start spot over step 1 (code motion, as in the
   70 setup; the opponent does not move), at the recorded placements (short
   forms 3/4 at the fitted ones). Baked lengths as `mat-fallback` clocks and
   the fitted end turns. `UNVERIFIED` (recommended).
2. **Full or half:** R still held at the end of step 1 picks him up fully
   (step 2); released, step 5 leaves him sitting or kneeling (attacker 48,
   opponent 49 in that posture). The short form always picks up fully
   (recommended, as for the drag's C-Left). Alternatives: always full from
   lying (step 5 unused), or always half first (two presses to stand him up).
3. **The opponent's roll and the ending:** after step 2 (the short form's
   step 1), when the opponent's health is at most 128 he rolls type 11 on the
   six Spirit bands, filled evenly between the recorded ends (100: 600,
   81–99: 500, 61–80: 400, 31–60: 300, 11–30: 200, 0–10: 100 per 1000).
   Face up: success plays step 4 (he hits back; the attacker goes to 51 on the
   stun timer, the opponent to 48); failure plays step 3 (both to 48). Face
   down: success plays step 3 (he stands free, back turned; both to 48);
   failure plays step 4 into the back hold (decision 4). `UNVERIFIED`
   (recommended). Alternatives: roll at any health; no roll (always step 3).
4. **Face-down step 4:** hand off to the in-ring back hold (81/82, loop
   11909/11910 at its approved placement, the opponent moved 12–15 cm), where
   the attacker picks 73–80 or releases as in any back hold (recommended). Or a
   random back move from 73–80 in 95/96 (the source's 57 setters list 95/96;
   the engine's chained back grapple), or leave step 4 face down unused.

## Integration

Done on 2026-11-25:

- **Data:** the 64 files are verified identities in `animation-file-map.json`
  with `mat-fallback` clocks, the next state's end code (1, 3 → 51, 44/45) and
  the fitted end turns in `src/data/combat/animations.ts`; `pickUpConfig` in
  `src/data/combat/ground.ts` (preloaded with the ground files).
- **Engine:** `src/game/combat/pickUp.ts` runs 56/57: the lift with the walk to
  the start spot, each later step re-anchoring the attacker and placing the
  opponent by the approach's placement, the R decision, the type-11 roll
  (`pickUpReversalChance`, `PICK_UP_ROLL_MAX_HEALTH`), and the endings. End
  turns are applied first and both pelvises kept where the player last saw
  them; the face-down counter re-anchors both members onto the back-hold loop
  and forms the hold through `Grapples.prepareLockup`, whose positioning slides
  the opponent the remaining 12–15 cm. `StrikeInput` gives R's press to the
  pick-up before the guard.
- **Validation:** `tests/combat/pickUp.test.ts` drives every branch with real
  clips through the preview (step changes under 8 cm mean joint jump, attacker
  endings under 9 cm; the stand-up's receiver up to 22 cm, his hunched end
  pose); the combat Chromium gate drives a real-input pick-up.

## Method and reproduction

1. `node docs/animations/pick-up-source-packet/scripts/analyze.mjs` decodes the
   chains with the grapple packet's `glb.mjs` and writes `analysis_results.json`.
2. In Blender (MCP, one short call per line):
   `exec(open(".../pick-up-source-packet/scripts/blender_pickup.py").read())`,
   then `P = bpy.app.driver_namespace["vpg_pickup"]` and `P.setup()`,
   `P.build()`, `P.cache()`, `P.short_fit()`, `P.save()` and `P.renders()`. It
   reuses the ground review's `blender_ground.py` in its own scene.
3. `python3 docs/animations/pick-up-source-packet/scripts/sheet.py` builds the
   contact sheets.

Not established: the source's branch selectors (which input or roll picks
step 2 or 5, and step 3 or 4), type 11's intermediate values and what "health
≤ 128" gates, the corner outcomes (24, 52), 11951/11952, and skinned rendering
in the game.
