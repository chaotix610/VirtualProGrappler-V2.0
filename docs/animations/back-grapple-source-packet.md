# Back-grapple source packet

Reviewed **2026-11-24** by headless decoding of the repository GLBs against the
real catalog and moveset pipeline. This is the evidence for the back-hold slice
that the slot-77 reversal links need, following the
[grapple source packet](grapple-source-packet.md) (package B) for the front
hold. The user **approved every recommended option on 2026-11-24**
([below](#decisions-requested)), and they were integrated the same day
([Back and corner lock-up checkpoint](../combat/IMPLEMENTATION-DECISIONS.md#31-package-i-back-and-corner-lock-ups-and-108109-grab-counters--2026-11-27)).
They are VPG stand-ins, marked `UNVERIFIED` in code, not recovered rules.

**Outcome**

| Required input | Finding | Status |
| --- | --- | --- |
| Back-move placement | Every one of the 103 placed back-grapple clips carries `raw` **16 units / turn 0** | Recovered source constant (already in the catalog) |
| Back-hold identity | **11909/11910** (`lock-up-…-kind-3`), verified from both embedded fields | Source fact |
| Back-hold playback | Seamless 30-update loop without root travel; 53 back moves start in its pose | GLB evidence; no timing row |
| Back-hold placement | **[0, 0, 0.47] m, yaw 0**, fitted to those 53 moves' first frames | Proposed stand-in |
| Release | **11911/11912** (kind 9): starts in the hold pose, ends upright 1.5 m apart, receiver facing the grabber | Proposed stand-in |
| Contact and positioning | No source; the approved front band and positioning pattern carry over | Proposed VPG design |
| Back counters 84/85 | All eight start in the hold pose with roles swapped; per-file placements fitted | Proposed stand-ins |
| Chained back grapples | The links work once the clips load, but the handoff pops 20–70 cm, like the existing t9 swaps | Needs a decision |

Machine-readable results: [`inventory.json`](back-grapple-source-packet/inventory.json)
(catalog and movesets), [`analysis_results.json`](back-grapple-source-packet/analysis_results.json)
(decoded clips) and the proposed changes in
[`manifest.json`](back-grapple-source-packet/manifest.json).

## Rules the slice must follow

From the specs and research tables, unchanged:

- A grab connecting from behind forms a **back hold**. It uses the same
  lock-up states **81/82** with the back bit (`nm-slot-map.csv` rows 73–81;
  Blueprint §5.2).
- Picks: weak A/B → **73/74 / 75/76**, strong A/B → **77/78 / 79/80**,
  Special! stick → **81** (REVERSALS §4.2). L is front-only. Run and C‑Up open
  the back options 127/128 and 129/130, which stay `lock-up option` gaps.
- A won reversal roll in a back hold: the defender plays **his own 84**
  (weak hold) or **85** (strong) as the actor, or 162 as a giant
  (REVERSALS §3.1). Moves that can't lift a giant become 161.
- A record link into 73–76 or 77–80 picks **a random slot of that four** and
  plays it as pair **95/96**, "chained back grapple" (MOVE-SYSTEM §6.4;
  `nm-player-states.csv`).

## Inventory

For the preview roster (Rock, Austin, Undertaker, Kane;
[`inventory.json`](back-grapple-source-packet/inventory.json)):

- **73–81:** 13 distinct move pairs, every receiver placed at the recovered
  16/0. Some are holds or pins (Rock's 77 Surfboard Stretch, Undertaker's 77
  Abdominal Stretch, Kane's 77 Sleeper Hold, Austin's 77 School Boy) and need
  their continuations loaded.
- **84/85:** 14763/14764 (84 for all four), 14767/14768 (Rock's 85),
  14761/14762 (Austin's 85) and 14769/14770 (Undertaker's and Kane's 85).
  None has a placement.
- **161/162:** 17162–17165, unplaced and only used against giants. None of
  the four is a giant, so they stay out of this slice.
- **Links into 77:** 12 front-reversal rows (six distinct reversal pairs,
  for example Rock's slot 11 *Headlock Takedown reversal*, 13445/13446). Each
  ends on end code 6 with the receiver turned 180°, so the reverser finishes
  behind the opponent. Across the whole roster, 131 moveset records link
  into 73–80.

## Identity and timing

| File | Clip | Played half-frames | Timing row |
| ---: | --- | ---: | --- |
| 11909 | `lock-up-actor-kind-3` | 30 | none |
| 11910 | `lock-up-target-kind-3` | 30 | none |
| 11911 | `lock-up-actor-kind-9` | 38 | none |
| 11912 | `lock-up-target-kind-9` | 38 | none |

`asset.extras.animation_file` and the animation's `extras.file` both equal the
file number. The back counters (14751–14774) have move-CSV timing through
their records.

## The back hold

**Which pair.** Each lock-up "kind" was scored by how many of the 103
source-placed back moves start in its poses (both halves within 5 cm mean,
pelvis-relative). Kinds 13, 3, 9 and the unnamed 11935/11936 all start in the
back pose (54–60 moves), but only **kind 3** loops: frame 30 matches frame 0
within 1.5 / 2.2 cm, the pelvis wanders 3 / 2.2 cm, and its largest step is
about 4 cm. The others travel 39–77 cm, so they are transitions out of the
hold.

**Placement.** The lock-up clips are exported with a different origin from
the move clips: 11910's pelvis sits at z −29, the back-move receivers' near
+3. The hold therefore cannot reuse 16/0. Fitting 11910's placement so its
first pose continues each of the 53 moves' first poses (at their recovered
16/0) gives x 0 (±1), **z 45–53, median 47**, yaw 0 (±2.5), residual 1.9 cm
median.

| Hold placement | Receiver jump at a back-move start (min / median / max) |
| --- | --- |
| **[0, 0, 0.47] m / 0** | 1.4 / 3.6 / 10.8 cm |
| raw 16/0 | 30.6 / 33.0 / 40.8 cm |

The actor never moves at a move start (1.5 / 6.8 / 19.8 cm, pose only). At
0.47 m the pelvises are 18 cm apart: a tight waistlock. Mesh overlap was not
checked.

## Release

Candidates that start in the hold pose, each fitted to continue the hold at
0.47 m ([`release_candidates`](back-grapple-source-packet/analysis_results.json)):

| Pair | Updates | Start jump (actor / receiver) | End |
| --- | ---: | --- | --- |
| **11911/11912** (kind 9) | 38 | 1.6 / 3.9 cm at 0.46 m / 0 | Both upright, 1.50 m apart; receiver turned to face the grabber |
| 11935/11936 (unnamed) | 26 | 1.9 / 2.0 cm at 0.13 m / 7.5° | Upright, 0.62 m apart; receiver turned about 170° |
| 11933/11934 (kind 13) | 30 | 10.3 / 5.2 cm at 0.16 m / 5° | Upright, 0.68 m apart |

Kind 9 starts at the hold's own placement and ends cleanly apart, like the
front release 11907/11908. Fitting its final poses to the standing stance
(11737) gives end turns of **−9° (actor) and +167° (receiver)** in engine
sign, to about ±5° (the final poses differ from the stance by 14 cm mean).
In the research-CSV convention that the stand-in tables use, they are +9 and
−167. Both halves travel (55 / 77 cm), so the release needs root motion. As
for the front, the release selection is evidence-based, not traced.

## Back counters (84/85)

All eight back counters start in the hold pose with the roles swapped. The
counter's actor matches the hold's front member (0.6–5.5 cm mean) and its
receiver the member behind (0.7–4.5 cm). The defender keeps his base, so
each fit places the grabber relative to him:

| Counter | Receiver file | Placement | Start jump (defender / grabber) |
| --- | ---: | --- | --- |
| Elbow Strike (84, all four) | 14764 | [0, 0, −0.61] m / 0 | 4.6 / 2.5 cm |
| Grapple (Rock's 85) | 14768 | [0, 0, −0.55] m / 0 | 7.5 / 6.1 cm |
| Groin Kick (Austin's 85) | 14762 | [0.01, 0, −0.63] m / 0 | 4.8 / 11.1 cm |
| Russian Leg Sweep (Taker's, Kane's 85) | 14770 | [0, 0, −0.62] m / 0 | 5.3 / 5.2 cm |

The other four (14752, 14766, 14772, 14774) fit at −0.49 to −0.61 m / 0 with
jumps under 8 cm; see the manifest.

## Grab from behind

No source gives the contact geometry or the positioning motion for a back
hold. The grabber's hands reach 63–69 cm ahead of his pelvis on window frames
13–14 / 20–21 (joint-based), which the approved front band (0.56–0.94 m ahead,
within 0.3 m of the facing line) covers. The proposal reuses that band and
mirrors the approved positioning: over six updates the grabber turns to face
the receiver, while the receiver slides along the line between them to 0.47 m
and turns to the grabber's yaw. No mesh contact test was run for a target
with his back turned.

## Chained back grapples

The existing `Reversals.prepareChainedLink` already handles links into 73–80
(random slot of four, giant roll). In the preview it stops with
`nextSlot = 77` only because the back clips aren't loaded. Three things need
deciding before enabling it.

**Handoff.** The six linking reversals end in the hold's poses (actor 2.5–4.2
cm, receiver about 10 cm mean, pose only), but not at the engine's positions.
Their first frames are exported 15–35 cm from their origins, and delta root
motion never moves the base by that offset. Measured over every reachable back
move ([`linked_handoffs`](back-grapple-source-packet/analysis_results.json)):

| Handoff | Actor | Receiver |
| --- | --- | --- |
| Link into a back move, current engine | 20–48 cm | 30–70 cm |
| The same, keeping the actor's pelvis continuous | 6–11 cm | 42–58 cm |
| **Existing, approved t9 swap** into the same reversals | 22–36 cm (choke takedown 6) | 22–36 cm (6) |

So the link pop is the same engine-wide limitation the approved front-reversal
swaps already show, not something the back slice introduces. No simple
re-placement removes it. Renderer blending, or a later engine-wide continuity
rule, are the candidates.

**Whose moveset.** Every preview link into 77 comes from a derived
front-reversal slot. Its owner is the attacker; its performer is the defender
who reversed. Blueprint §8 sketches `queueLink(mv.actor, mv.owner, link)`, and
MOVE-SYSTEM §6.4 says links retain the moveset owner, so the reverser would
perform a slot read from the attacker's moveset. `prepareChainedLink` reads
`actor.moveset`, the performer's own.

**Which states.** The source plays chained back grapples as **95/96**, with
their own handlers (0x800e9680/0x800e9724), whose differences from 85/86 are
not traced. The code uses 85/86.

## Decisions requested

All seven were approved as recommended on 2026-11-24.

1. **Back-hold placement and loop:** 11909/11910 loop every 30 updates
   without root motion, receiver at **[0, 0, 0.47] m / 0** (recommended), or
   at the raw 16/0 (33 cm pop at every move start).
2. **Release:** 11911/11912 immediately from the current loop phase (38
   updates, root motion, end code 1, end turns −9° / +167°), then 48
   (recommended), or 11935/11936.
3. **Contact and positioning:** reuse the approved front band and mirror the
   front positioning (recommended).
4. **Back counters:** the fitted per-file placements above, status
   `hypothesis` (recommended).
5. **Chained handoff:** enable links into 73–80 with the current handoff,
   recording the pops as a known limitation with the t9 swaps (recommended),
   or keep them stopped until a continuity rule exists.
6. **Chained moveset:** the owner's, as the specs say (recommended), or the
   performer's, as the code does.
7. **Chained states:** 95/96 sharing 85/86's playback (recommended), or keep
   85/86.

## Method and reproduction

1. `npx vitest run --config docs/animations/back-grapple-source-packet/scripts/packet.vitest.config.mjs`
   runs `scripts/inventory.check.test.ts` against the real `src/` catalog and
   moveset pipeline, with Vitest's root and caches in a temporary directory
   (tracked `node_modules` stays unchanged). It writes `inventory.json`.
3. `python3 docs/animations/back-grapple-source-packet/scripts/apply_placements.py`
   writes `placements.json` from the counter fits and applies the approved
   back-counter placements to `data/animations/animations.json` (only those
   eight entries; re-running is a no-op).
2. `node docs/animations/back-grapple-source-packet/scripts/analyze.mjs`
   decodes the GLBs with the grapple packet's `glb.mjs` (which mirrors
   `numericClip`) and writes `analysis_results.json`. Handoffs follow the
   engine: world joint = base + rotate(sample, yaw), the base following the
   pelvis during a move (root motion), the end turn added at the clip end, and
   `PairedMoves.prepare` re-placing the receiver from the actor's base.

Not established: mesh overlap or contact (no Blender session was used for this
packet), skinned rendering, other wrestler models, source gameplay timing for
11909–11912, the release and positioning policies, and how the original game
handles the reversal and link handoffs.
