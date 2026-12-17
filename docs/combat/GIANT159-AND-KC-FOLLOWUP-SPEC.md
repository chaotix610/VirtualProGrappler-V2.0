# Giant fallbacks, missing receiver placements, KC-D4 review and link-183 seams (`GP-D1..GP-D8`)

**Status: integrated (`GP-D1..GP-D8` plus `"giant fallback 159 plays"` Chromium smoke test approved and merged 2026-12-17, `453345aa` / `17e2a7a2`).** Evidence:
[giant-159 / kick-catch follow-up packet](../animations/giant159-kc-followup-packet.md) (headless Blender 5.0.1,
`analysis.json`, seven contact sheets, reproducible with
`docs/animations/giant159-kc-followup-packet/scripts/run_all.sh`).

**Source status.**

- **Confirmed** (REVERSALS §2.6, `nm-player-states.csv`, the runtime's own resolution):
  - a move whose record does not work on a giant (weight class `0x1000`) becomes **159** (front) or **161** (back);
    the giant's reversals are **160** (t9 swap out of 159) and **162** (immediate, back lock-up);
  - Andre the Giant is the only playable giant (style 0; every style selects 160);
  - records **861**, **2061**, **2064** and **2095** end in a `counter` link to the owner's slot **183**
    (`moveEndings.attackEnding`); record 1688 has no owner.
- **Identified by this packet:**
  - `17160/17161` (160) are the same take as `17159/17158` from frame 52;
  - `13331/13332` (2061) and `13343/13344` (2064) are the same take as the knee strikes they reverse;
  - 30 hold/pin continuations are the same take as their parent move; nine of them carry a `raw` category
    placement that contradicts the take.
- **Not in any source table:** every placement, the actor-root rebases and the link placements. Every rule below
  is **VPG design**.

## Clips and seams

| Item | Today | Proposed | Packet |
|---|---|---|---|
| 159 `17158/17159` (all 23 playable wrestlers vs Andre) | no placement: "lacks paired placement" | `[-0.02,0,0.75]/177`, start seam 6.45 cm mean over the lock-up loop, torso 39/71 samples | §§1, 3 |
| 160 `17160/17161` swap at 52 | no placement; giant would pop 25.0 cm | `17160` re-based (pop 0.0), `[0.02,0,0.75]/-177` (0.07 cm) | §3 |
| 161 `17162/17163` | `[0,0,0.39]/0` hypothesis | unchanged values, `likely` (continuity agrees within 0.7 cm / 1.3°) | §3 |
| 162 `17164/17165` | `[-0.01,0,-0.70]/4`, giant pops 30.6 cm | `17164` re-based (4.9 cm), `[0.01,0,-0.40]/0` (5.8 cm, torso-free) | §3 |
| Other reachable receivers without placement | 31 throw "lacks paired placement" | 31 placements (7 `likely`, 24 `hypothesis`) | §4 |
| Hold/pin continuation actor | 42 of 57 edges pop > 10 cm (≤ 210 cm) | 30 same-take edges re-based: 29 ≤ 4.95 cm, one 18.7 cm | §5 |
| Nine same-take back-hold receivers | `raw` `[0,0,0.16]/0`: 21–30 cm receiver seam | parent's `[0,0,0.39]/0`: 0.7–3.6 cm | §5 |
| KC-D4 Manhattan Drop / Counter Stunner | family A: torso 13/32 and 1/52 | `[0.01,0,1.12]/-174` (7/32), `[-0.03,0,1.12]/-174` (0/52) | §6 |
| Link 2061 → 183 (M10-08 seed 1, tick 2720) | 43.4 cm receiver snap | 4.5 cm with a per-record placement | §7 |

Placements are receiver placements relative to the actor (`translation_m`, `yaw_degrees`; MOVE-SYSTEM §6.2), rounded
to 0.01 m / 0.5°, yaw written in (−180°, 180°] (so 186° is written −174°).

## Decisions (awaiting approval)

- **GP-D1 Giant 159 placement.**
  - **Recommended:** `17159` `[-0.02, 0, 0.75] / 177°`, `likely`. It is the lock-up continuity fit
    `[-0.02, 0, 0.72] / -178°` moved inside its ±5° / ±0.06 m BVH grid for fewer torso samples (48 → 39 of 71,
    pairs 2807 → 1976) at ≤ 2 cm more seam (5.34 → 6.45 cm mean, 11.67 cm max over the loop).
  - **Alternatives:**
    - (b) the plain continuity fit `[-0.02, 0, 0.72] / -178°`: best seam, most intersection;
    - (c) the front lock-up value `[0, 0, 0.74] / 180°` (5.71 cm);
    - (d) torso-free `[0.03, 0, 0.85] / 172.5°`: a 17 cm start seam and the hug-and-lift loses its grip.
  - **Open:** both bodies are Austin's reference mesh; Andre's bulkier model intersects more, so 39/71 is a lower
    bound. Review in play.
- **GP-D2 Giant 160 (reversal of 159).**
  - **Recommended:** add `17160` to the PK-D5 actor-root rebase (`PairedMoveOptions.rebaseActorRoot`), and set
    `17161` to `[0.02, 0, 0.75] / -177°`, `likely` (same take: 0.07 cm). Without the rebase the giant keeps
    17159's root travel (−7, −24 cm) and pops 25.0 cm.
  - **Alternative:** (b) no rebase and `[0.09, 0, 0.99] / -177°`: receiver continuous, giant pops 25.0 cm.
  - **Open:** with the rebase the 159 hug continues (23/42 torso samples), as authored.
- **GP-D3 Giant 161 and 162 (back).**
  - **Recommended:**
    - `17163`: keep `[0, 0, 0.39] / 0°`, promote to `likely`;
    - add `17164` to the actor-root rebase and set `17165` to `[0.01, 0, -0.40] / 0°`, `likely` (5.83 cm, 0 torso
      samples). Today Andre's `17164` starts 31 cm from his lock-up pelvis (root z +2 vs −29 cm).
  - **Alternative:** (b) keep `17165` at `[-0.01, 0, -0.70] / 4°` with the 30.6 cm giant pop.
  - **Open:** none.
- **GP-D4 KC-D4 five-move review.**
  - **Recommended:** override the two moves that pass the rule below; keep family A (`[-0.03, 0, 1.08] / 191°`) for
    Pushing Takedown (5470), Sidewalk Slam (5480) and Capture Suplex (5550).
    - `15423` Manhattan Drop Counter (5460): `[0.01, 0, 1.12] / -174°`, torso samples 13 → 7, catch seam 4.96 cm;
    - `15451` Counter Stunner (5560): `[-0.03, 0, 1.12] / -174°`, torso 1 → 0, catch seam 4.05 cm.
    - Both stay `hypothesis`.
  - **Rule:** override only if a candidate with a catch-sample-14 seam ≤ 5 cm removes the torso samples, or halves
    the torso pairs and cuts the torso samples by a quarter.
  - **Alternatives:** (b) keep family A for all five (as integrated, KC-D4 (a)); (c) torso-free
    `[-0.07, 0, 1.08] / 201°` for 5460 at a 6.5 cm seam.
  - **Open:** the overrides' worst mid-loop seam rises to 10.7 cm (from 7.3 / 8.7 cm). The KC-D10 render blend
    hides the posture part; the root is drawn exactly.
- **GP-D5 The other 31 reachable receivers without a placement.**
  - **Recommended:** the 31 placements in the data table below (packet §4): 1 front swap variant, 2 back
    counters, 3 apron moves, 13 strike counters and 12 hold/pin continuations.
    - Lock-up, swap and apron starts use the continuity fit (`likely` when every reference is firm).
    - Strike counters (no fixed previous pose) use an exact duplicate, a same take, a chain fit or a BVH line under
      the facing prior (yaw 180°, tx 0), and stay `hypothesis`.
    - Same-take continuations keep the parent's placement.
  - **Alternatives:**
    - (b) add only the 7 `likely` rows and leave the rest as named gaps;
    - (c) also gate the 134 unreachable receivers (out of scope here).
  - **Open:** the strike-counter starts depend on where the striker stands when the counter fires; review in
    play. `13442` has a rebase alternative `[0, 0, 0.66] / 180°` (actor 1.6 cm) if the swap actor is later
    re-based.
- **GP-D6 Hold/pin continuation actor pop.**
  - **Problem:** `Mat.prepareHold` starts a continuation with `rootMotion: false` and no pelvis rebase, after
    `PairedMoves` has added the parent's root travel to `body.position`. A continuation authored in the parent's
    take is drawn displaced by the parent's whole travel: 42 of 57 reachable edges pop > 10 cm (10 Punch 43 cm,
    15 owners; Headlock 29 cm, 16 owners; Dragon Rana pin 210 cm).
  - **Recommended:**
    - (a) For the 30 listed same-take edges (parent actor file → continuation actor file), set the actor's x/z at
      continuation entry so the continuation's first pelvis is the parent's last drawn pelvis. The yaw stays as
      `applyEnding` left it (BLEND-D9's facing contract), then the receiver is aligned as today. 29 edges drop to
      ≤ 4.95 cm. Stalling Piledriver `13975 → 13977` keeps its 44.3° end turn and drops only from 20.4 to
      18.7 cm (receiver 18.2 → 18.0 cm). No listed edge gets worse.
    - (b) Correct the nine same-take back-hold receivers from their `raw` `[0, 0, 0.16] / 0°` to their parent's
      `[0, 0, 0.39] / 0°`, `hypothesis`, without `raw`. Receiver seam 21–25 cm → 0.7–3.6 cm with (a). They also
      improve without (a), and the one other edge into `14579` (`14536`, not same take) drops 18.1 → 4.9 cm.
  - **Alternatives:**
    - (c) No runtime change; apply only (b) (receiver seams 0.8–7.6 cm, actor pops stay).
    - (d) Re-base every continuation from a finished paired move (57 edges). The 27 edges outside the same take
      have unreviewed receiver placements, so this is not recommended.
    - (e) Also undo the parent's end turn on the two same-take edges that have one: `13977` 18.7 → 0.33 cm and
      `13967` 1.96 → 1.27 cm. This changes the facing after those holds.
  - **Open:**
    - the `13977` end turn, see (e);
    - 19 of the 27 edges outside the same take keep receiver seams > 10 cm at their existing `raw` catalog values
      (`analysis.json → continuation_actor_jump_audit[*].receiver_seam_cm`). They need a separate review.
- **GP-D7 Records that link to 183.**
  - **Recommended:**
    - a per-source-record placement for the slot-183 receiver when 183 is entered through the counter link of
      record 861, 2061, 2064 or 2095, `hypothesis`. Every owner's 183 starts within 4.9 cm (2061: 43.4 → 4.5 cm
      in M10-08);
    - promote `13332` and `13344` (`[0, 0, 0.63] / 180°`) to `likely` and drop `raw`. They are the same take as
      the knee strikes they reverse (0.0 cm).
  - **Alternatives:**
    - (b) accept the snap (today);
    - (c) `blendEntry` for these links: smooths the posture, not the 33–77 cm root jump;
    - (d) skip the record's `endTurn` on the link. 2061 still jumps 33 cm, and its actor seam rises
      (9.6 → 17.4 cm).
  - **Open:** 2064 and 2095 have no playable owner today; their values come from the 64-wrestler reference
    owners.
- **GP-D8 M10-08 and test impact.**
  - **Recommended:** keep the M10-08 gate's assertions unchanged (no named gap, approach/offense/recovery seen,
    identical replays).
    - GP-D7 changes Austin's 183 receiver start after record 2061 (seed 1, tick 2720). GP-D6 changes any listed
      continuation the CPU enters.
    - The traces change, but the test compares each run with its own replay, so no golden data needs an update.
    - GP-D5 opens no lock-up branch for Austin or AKI Man.
      - Their newly placed receivers 17159/17161 need a giant.
      - CPU certificates still reject an opener whose hold continuation is not `likely` (M10-04), so the
        turnbuckle continuations 15523/15565/15575 stay out.
      - `13166` is reached only from the strike counters 191–201. M10-08 has never reached them: today it would
        report a named gap.
  - **Open:** if a seed stops showing approach, offense or recovery after the change, report it rather than tune
    the seed.

## Integration contract (for the TypeScript worker, after approval)

Mark every rule in code with `// VPG design: GIANT159-AND-KC-FOLLOWUP-SPEC GP-Dn.`, and data without a source row
with `// UNVERIFIED: GIANT159-AND-KC-FOLLOWUP-SPEC GP-Dn.` The contract assumes the recommended choices. A
different approved alternative changes only the rows it names. The exact values are in
`docs/animations/giant159-kc-followup-packet/analysis.json` → `proposed_data`.

### Data

1. **`data/animations/animations.json`**: set `placement` on these 48 entries (`proposed_data.catalog_placements`,
   matched by `id`). Leave every other field unchanged. Where marked, remove the old `raw` object. No other entry
   changes.

   | File | Catalog id | translation_m | yaw_degrees | rotation_xyzw | status | Decision |
   |---|---|---|---|---|---|---|
   | `17159` | `historic-body-slam-target` | [-0.02, 0, 0.75] | 177 | [0, 0.999657, 0, 0.026177] | likely | GP-D1 |
   | `17161` | `push-away-escape-from-a-throw-target` | [0.02, 0, 0.75] | -177 | [0, -0.999657, 0, 0.026177] | likely | GP-D2 |
   | `17163` | `historic-back-drop-target` | [0, 0, 0.39] | 0 | [0, 0, 0, 1] | likely | GP-D3 |
   | `17165` | `hip-push-escape-from-a-throw-target` | [0.01, 0, -0.4] | 0 | [0, 0, 0, 1] | likely | GP-D3 |
   | `15423` | `manhattan-drop-counter-target` | [0.01, 0, 1.12] | -174 | [0, -0.99863, 0, 0.052336] | hypothesis | GP-D4 |
   | `15451` | `counter-stunner-target` | [-0.03, 0, 1.12] | -174 | [0, -0.99863, 0, 0.052336] | hypothesis | GP-D4 |
   | `13166` | `move-n0204-reversal-variant-4-target` | [0.24, 0, 0.57] | -179.5 | [0, -0.99999, 0, 0.004363] | likely | GP-D5 |
   | `13442` | `move-n0449-reversal-target` | [0.03, 0, 0.73] | -177.5 | [0, -0.999762, 0, 0.021815] | likely | GP-D5 |
   | `14766` | `counter-snapmare-target` | [-0.05, 0, -0.79] | -2 | [0, -0.017452, 0, 0.999848] | hypothesis | GP-D5 |
   | `14772` | `counter-back-flip-target` | [-0.02, 0, -0.77] | 3.5 | [0, 0.030539, 0, 0.999534] | hypothesis | GP-D5 |
   | `15058` | `jumping-front-dropkick-strong-strike-counter-target` | [0, 0, 1.02] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15063` | `dropkick-to-knee-01-counter-target` | [0, 0, 0.76] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15090` | `high-spinning-wheel-kick-counter-target` | [0, 0, 1] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15119` | `russian-hook-punch-counter-target` | [0, 0, 0.88] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15220` | `clothesline-l-02-counter-part-1-target` | [0, 0, 1.42] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15239` | `spinning-wheel-kick-01-running-strike-counter-target` | [0, 0, 0.94] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15261` | `thump-running-strike-counter-target` | [0, 0, 0.86] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15289` | `spear-counter-part-1-target` | [0, 0, 1.06] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15345` | `strong-attack-b-target` | [0, 0, 1.1] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15357` | `strong-attack-a-b-target` | [0, 0, 1.1] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15363` | `falling-arm-breaker-target` | [0.28, 0, 1.07] | -165 | [0, -0.991445, 0, 0.130526] | hypothesis | GP-D5 |
   | `15365` | `back-slide-target` | [-0.03, 0, 0.85] | 179.5 | [0, 0.99999, 0, 0.004363] | hypothesis | GP-D5 |
   | `15367` | `back-slide-part-2-target` | [-0.03, 0, 0.85] | 179.5 | [0, 0.99999, 0, 0.004363] | hypothesis | GP-D5 |
   | `15375` | `mahistrol-cradle-special-counter-punch-target` | [0, 0, 0.7] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15377` | `mahistrol-cradle-special-counter-punch-part-2-target` | [-0.24, 0, -0.6] | -179.5 | [0, -0.99999, 0, 0.004363] | hypothesis | GP-D5 |
   | `15471` | `flury-part-2-target` | [0, 0, 0.7] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15491` | `multiple-clothesline-turnbuckle-front-weak-part-2-target` | [0, 0, 0.7] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15513` | `foot-choke-part-2-target` | [0, 0, 0.7] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15523` | `10-punch-part-2-target` | [0, 0, 0.7] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15539` | `thump-turnbuckle-front-weak-part-2-target` | [0, 0, 0.7] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15565` | `knee-strikes-part-2-target` | [0, 0, 0.7] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15575` | `shoulder-thrusts-turnbuckle-front-weak-part-2-target` | [0, 0, 0.7] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15637` | `stink-face-part-2-target` | [0, 0, 0.7] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `15689` | `dragon-rana-part-2-target` | [0, 0, 0.7] | 180 | [0, 1, 0, 0] | hypothesis | GP-D5 |
   | `16836` | `sunset-flip-over-ropes-target` | [0.04, 0, 0.85] | -173 | [0, -0.998135, 0, 0.061049] | likely | GP-D5 |
   | `16844` | `suplex-to-outside-target` | [0.03, 0, 0.75] | 176.5 | [0, 0.999534, 0, 0.030539] | likely | GP-D5 |
   | `16856` | `powerbomb-to-outside-target` | [-0.02, 0, 0.7] | -171.5 | [0, -0.99725, 0, 0.074108] | likely | GP-D5 |
   | `14387` | `sleeper-hold-back-weak-part-2-target` | [0, 0, 0.39] | 0 | [0, 0, 0, 1] | hypothesis | GP-D6 (drop raw) |
   | `14397` | `abdominal-stretch-back-weak-part-2-target` | [0, 0, 0.39] | 0 | [0, 0, 0, 1] | hypothesis | GP-D6 (drop raw) |
   | `14407` | `surfboard-stretch-back-weak-part-2-target` | [0, 0, 0.39] | 0 | [0, 0, 0, 1] | hypothesis | GP-D6 (drop raw) |
   | `14417` | `school-boy-part-2-target` | [0, 0, 0.39] | 0 | [0, 0, 0, 1] | hypothesis | GP-D6 (drop raw) |
   | `14509` | `german-suplex-pin-part-2-target` | [0, 0, 0.39] | 0 | [0, 0, 0, 1] | hypothesis | GP-D6 (drop raw) |
   | `14579` | `german-suplex-roll-pin-part-2-target` | [0, 0, 0.39] | 0 | [0, 0, 0, 1] | hypothesis | GP-D6 (drop raw) |
   | `14621` | `rear-naked-choke-back-strong-part-2-target` | [0, 0, 0.39] | 0 | [0, 0, 0, 1] | hypothesis | GP-D6 (drop raw) |
   | `14661` | `abdominal-neck-wrench-part-2-target` | [0, 0, 0.39] | 0 | [0, 0, 0, 1] | hypothesis | GP-D6 (drop raw) |
   | `14742` | `multiple-german-suplex-part-2-target` | [0, 0, 0.39] | 0 | [0, 0, 0, 1] | hypothesis | GP-D6 (drop raw) |
   | `13332` | `knee-strikes-01-reversal-catch-target` | [0, 0, 0.63] | 180 | [0, 1, 0, 0] | likely | GP-D7 (drop raw) |
   | `13344` | `knee-strikes-02-reversal-catch-target` | [0, 0, 0.63] | 180 | [0, 1, 0, 0] | likely | GP-D7 (drop raw) |

   - Write the numbers as JSON numbers (`0.4`, `1`, `-174`), as the catalog does.
   - All 48 are `group: "moves"` entries, and the schema has no per-id rule for any of them. The schema's
     `placement` already accepts these values, so `data/schemas/animations.schema.json` does not change.

### Source

2. **New `src/data/combat/pairedHandoffs.ts`** (GP-D2/D3/D6/D7). Its imports follow the existing `src/data/combat`
   modules. Do not use `grappleResources.ts`, which must keep zero production callers.

   ```ts
   import type { PairPlacement } from "@/game/combat/pairedMoves";

   // UNVERIFIED: GIANT159-AND-KC-FOLLOWUP-SPEC GP-D2/GP-D3. Giant reversals start on the giant's drawn pelvis.
   export const giantReversalActorRootRebaseFiles: ReadonlySet<number> = new Set([17160, 17164]);

   // UNVERIFIED: GIANT159-AND-KC-FOLLOWUP-SPEC GP-D6. Same-take hold/pin continuations:
   // continuation actor file -> parent actor files whose last pose it continues.
   export const sameTakeContinuationParents: ReadonlyMap<number, ReadonlySet<number>> = new Map([
     [13265, new Set([13263])], [13649, new Set([13647])], [13781, new Set([13779])], [13819, new Set([13817])],
     [13869, new Set([13867])], [13967, new Set([13965])], [13977, new Set([13975])], [14003, new Set([14001])],
     [14322, new Set([14320])], [14340, new Set([14338])], [14386, new Set([14384])], [14396, new Set([14394])],
     [14406, new Set([14404])], [14416, new Set([14414])], [14508, new Set([14506])], [14578, new Set([14576])],
     [14620, new Set([14618])], [14660, new Set([14658])], [14741, new Set([14739])], [15366, new Set([15364])],
     [15440, new Set([15438])], [15470, new Set([15466])], [15490, new Set([15488])], [15512, new Set([15510])],
     [15522, new Set([15520])], [15538, new Set([15536])], [15564, new Set([15562])], [15574, new Set([15572])],
     [15636, new Set([15634])], [15688, new Set([15686])],
   ]);

   // UNVERIFIED: GIANT159-AND-KC-FOLLOWUP-SPEC GP-D7. Slot-183 receiver placement (cm, degrees) when 183 is
   // entered through the counter link of these records; the actor is the record's actor after its endTurn.
   export const counterLinkPlacements: ReadonlyMap<number, {readonly slot:number;readonly placement:PairPlacement}> = new Map([
     [861, {slot:183, placement:{translation:{x:-2, y:0, z:119}, yaw:175}}],
     [2061, {slot:183, placement:{translation:{x:24, y:0, z:74}, yaw:-159.5}}],
     [2064, {slot:183, placement:{translation:{x:11, y:0, z:32}, yaw:-159.5}}],
     [2095, {slot:183, placement:{translation:{x:20, y:0, z:85}, yaw:-163.5}}],
   ]);
   ```

   The edge list is `proposed_data.continuation_pelvis_rebase.edges`. `14578` is also reached from `14536`
   (not the same take), so the parent set matters.
3. **`src/ui/combat/strikePreview.ts`** (GP-D2/D3), line 326:

   ```ts
   rebaseActorRoot:actorFile=>elevatedCornerDefenderRootRebaseFiles.has(actorFile)
     || giantReversalActorRootRebaseFiles.has(actorFile)});
   ```

   - `PairedMoves.prepare` applies it only when an engagement already exists and the actor already has a player.
     This is true for the 160 swap: the giant is on `17159` and `swap.activate()` reuses the engagement. It is also
     true for the 162 immediate counter: the giant is on the back lock-up `11910`.
   - Leave `elevatedCornerDefenderRootRebaseFiles` unchanged. `packageKAudit.test.ts` pins its contents.
4. **`src/game/combat/pairedMoves.ts`** (GP-D7): add a last optional parameter to `prepare`,
   `placementOverride?:PairPlacement`, and use
   `const placement=placementOverride ?? this.options.placement(move.master.receiverFile);`. With an override, the
   catalog lookup is skipped. All four slot-183 receivers have a catalog placement anyway. The finite check stays.
5. **`src/game/combat/strikeCombat.ts`** (GP-D7), `prepareEnd`, counter branch (line 94):

   ```ts
   if(end.kind==="counter") {
     // VPG design: GIANT159-AND-KC-FOLLOWUP-SPEC GP-D7. Catch-pose records place 183's receiver per record.
     const link=counterLinkPlacements.get(move.move.record.id);
     return this.counters.moves.prepare(move.owner,end.slot,move.actor,move.receiver,match,100,101,pair,"counter",
       null,undefined,link?.slot===end.slot ? link.placement : undefined);
   }
   ```

   - The override's actor yaw is the one `PairedMoves.finish` leaves after `applyEnding`, so the record's
     `endTurn` is already applied. That is what the packet measured.
6. **`src/game/combat/mat.ts`** (GP-D6): in `prepareHold`, call a new private helper as the first statement of
   each of the three continuation commit closures, before `commitPin` or `commitSubmission`. These are the pin
   continuation, the pin-hold (`PIN_HOLD_ACTOR`) and the submission closures. The direct entries `startPin`,
   `startPinHold` and `startSubmission` do not change.

   ```ts
   // VPG design: GIANT159-AND-KC-FOLLOWUP-SPEC GP-D6. A same-take continuation starts on the parent's drawn pelvis.
   private continueSameTake(move: PairedMove, continuation: AttackMove): void {
     const actorFile = continuation.master.actorFile;
     if (!sameTakeContinuationParents.get(actorFile)?.has(move.actorClip.file)) return;
     const b = move.actor.body!;
     // The parent's player is still installed; applyEnding has already turned the body by its endTurn.
     const local = b.animation!.localJoints()[0];
     const drawn = rotate(local, b.yaw - move.actorClip.endTurn);
     const first = rotate(this.options.clips.get(actorFile).frames[0][0], b.yaw);
     b.position.x += drawn.x - first.x;
     b.position.z += drawn.z - first.z;
     b.previousPosition = { ...b.position };
   }
   ```

   - The receiver is aligned afterwards by the existing `alignPair` / `alignReceiver` against the new actor
     position.
   - If a turnbuckle hold enters a continuation through any path other than `prepareHold`, call the same helper
     there. The nine turnbuckle edges in the list (`15470` … `15688`) assume it.
7. **No change:** `matchBootstrap.ts` (its placement lookup reads the new values), `frontGrappleClips.ts` and
   `strikeClips.ts`.
   - No loading change is needed:
     - a lock-up pick loads the selected move and its reversal variant on demand, 159–162 included (the
       existing 159/161/162 tests reach that path); `frontGrappleClips`' `hasPair` accepts 159/160 once their
       receivers have a placement;
     - 183 is preloaded by `strikeClipFiles` (180–185);
     - `13331/13332` are loaded with the derived front variants.
   - `transitions.ts` and `locomotion.ts` do not change either.
   - The coordinator updates `docs/HANDOFF.md`, `IMPLEMENTATION-DECISIONS.md` and REVERSALS §2.6 after merge.

### Unit tests

- **`tests/combat/catalog.test.ts`**
  - In "resolves kick-catch timing and both reviewed placement families", drop `15423` and `15451` from the
    family-A list. Add a case asserting the GP-D4 values for both: `translation {x:1,y:0,z:112}` and
    `{x:-3,y:0,z:112}`, `yaw -174`, `hypothesis`.
  - New "giant fallback placements" case: `clipDefinition(f).placement` for `17159`, `17161`, `17163` and `17165`
    equals the table (cm), all `likely`.
  - New case over the 48 rows: each catalog entry's `placement` equals the table exactly, with no `raw` key. Hard
    code the table or read `analysis.json` at test time; hard-coding is preferred so the test does not depend on
    the packet.
- **`tests/combat/grappleResources.test.ts`**, "reports every gap for the first four roster profiles":
  - the counts become `[263, 1, 79, 22]`: the eight 159/160 rows turn `ready`;
  - `unplaced` is empty;
  - replace the "front giant substitutions still lack reviewed placements" block with
    `expect(unplaced).toEqual([])`.
- **`tests/combat/carries.test.ts`**, "substitutes Big Boss Man's slot 159 against a giant and never carries":
  - the move now starts: `activeMove` `{slot:159, record:747}`, actor on `17158` and receiver on `17159` at
    frame 0;
  - the receiver is at `actor + rotate({x:-2,y:0,z:75}, actor.yaw)` (±0.01 cm), yaw `actor.yaw + 177`;
  - `handoffReason` is `null`; there is still no carry plan.
- **`tests/combat/packageIAudit.test.ts`**, "counts absent placement separately…":
  - `counts(continuations)` becomes
    `{"inferred from category (back grapple)": 9, "inferred from category (front grapple)": 14, hypothesis: 11}`;
  - `missingFiles(continuations)` becomes `[]`.
  - The nine back-grapple rows there are turnbuckle continuations, not the GP-D6 back holds. If a count moves
    anyway, re-derive it from the table above.
- **`tests/combat/backCornerCounter.test.ts`**, "reports elevated slot %i as a strict move gap"
  (`123, 128, 134, 136, 138`): re-run it. If a row now starts because GP-D5 placed its continuation
  (`15491`, `15539`, `15637`, `15689`), replace that row with an assertion that the move starts, or with a slot
  that still lacks data.
- **New `tests/combat/giantFallbacks.test.ts`** (harness as in `backCornerCounter.test.ts`, real clips, a
  `StrikePreview` so `rebaseActorRoot` is wired):
  - **159 → 160:** a non-giant attacker vs Andre, front lock-up, a strong pick that substitutes 159, with the
    reversal forced (`pair.reversal.reversed = true`, Andre's style selects 160).
    - Step to the swap (frame 52).
    - Andre's drawn pelvis x/z is the same before and after the swap (±0.01 cm).
    - The attacker is at `andre + rotate({x:2,y:0,z:75}, andre.yaw)`, yaw `andre.yaw − 177`.
  - **162:** Andre as the defender in a back lock-up, the immediate counter (as the existing 162 row).
    - Andre's drawn pelvis x/z is unchanged across the start (±0.01 cm).
    - The receiver is at `andre + rotate({x:1,y:0,z:-40}, andre.yaw)`, yaw unchanged.
  - **161:** unchanged values. `assertPlacement(..., 0, 39, 0, true)` in `backCornerCounter.test.ts` keeps
    passing.
- **`tests/combat/strikeCounters.test.ts`** (or `strikeCombat` tests; GP-D7):
  - Austin as the actor of record 2061 (`13331/13332`) ends into his 183 (`15416/15417`). After the hand-off the
    receiver is at `actor + rotate({x:24,y:0,z:74}, actor.yaw)` (±0.01 cm) with yaw `actor.yaw − 159.5`. The
    actor's yaw includes 2061's `endTurn` (−20.7°).
  - A counter link from a record not in the map (the kick-catch 183 from 105/106) still uses the catalog
    placement.
- **`tests/combat/mat.test.ts`** (GP-D6, real clips):
  - **10 Punch** `15520/15521` → `15522/15523`: at continuation entry, the actor's drawn pelvis x/z equals the
    parent's last drawn pelvis (±0.01 cm). The receiver is at `actor + rotate({x:0,y:0,z:70}, actor.yaw)`, yaw
    +180.
  - **Sleeper Hold** `14384/14385` → `14386/14387`: the same, with `{x:0,y:0,z:39}` and yaw +0.
  - **Not listed:** a continuation whose (parent, continuation) pair is not in the map keeps today's position.
    Use `14536 → 14578` or a synthetic clip.
- **`tests/combat/cpuIntegration.test.ts`** (M10-08): run unchanged. It must pass as is (GP-D8).

### Browser test (optional, `tests/browser-combat/`)

A Chromium smoke test, "giant fallback 159 plays": Austin (P1) vs Andre (P2) in the combat sandbox.

1. Front lock-up, then a strong pick whose record does not work on a giant.
2. Expect P1 on `animation 17158` and P2 on `17159`.
3. Step to the end: no "Preview paused" or "Match interrupted" text, then `checkRuntime()`.
4. Screenshot `giant-159.png`.

The coordinator decides whether to add it.

### Gate

```sh
npx vitest run --maxWorkers=2
npm run typecheck
npx vite build --outDir <temporary dir> --emptyOutDir
npm run test:browser:combat   # only if the optional browser test is added
```

Leave `npm run test:browser` to the coordinator: it rebuilds the tracked `dist/`. For browser runs, export
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to the installed Chromium.

## Open questions

1. **GP-D1/GP-D2:** the giant torso contacts are measured on two Austin meshes. Review 159/160 with Andre's
   model in play before promoting other giant data.
2. **GP-D5:** the 13 strike-counter placements are contact-geometry hypotheses. Review them in play, worst first:
   Spear and Mahistrol Cradle (authored torso contact), then Clothesline L 02 at 1.42 m.
3. **GP-D6 (e):** undo Stalling Piledriver's 44.3° end turn on its same-take continuation, or keep the
   BLEND-D9 facing contract (18.7 cm)?
4. **GP-D6 follow-up:** 19 continuation edges outside the same take keep receiver seams > 10 cm at their
   existing `raw` category values (up to 3.3 m: `13727 → 13730`). A separate packet should review them.
5. **GP-D4:** accept the 10.7 cm worst mid-loop seam of the two overrides, or keep family A for all five?
