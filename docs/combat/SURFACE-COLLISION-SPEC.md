# Surface collision types

Specified **2026-12-13** from the user's design direction. The clip evidence is
in [surface-collision-packet](../animations/surface-collision-packet.md). This
spec defines what happens when an Irish-whipped (or forced-running) wrestler
hits an arena surface. Each surface carries a collision type, so new arena
areas only need their surfaces tagged.

**Direct diagonal arrival update (2026-12-20).** An ordinary in-ring whip
tracks the selected corner from the released wrestler's position. On
arrival, the defender enters state `24` with the `12052` back-first impact,
then leans facing into the ring in `12056`. The protected impact gives way to
the front turnbuckle move window. Blender measured a 2.7 cm impact-to-lean
seam and 4.6 cm from the lean to receiver clip `11914`. The prior collision
proposal below records its original route. Explicit stop-and-turn counters
still play `12055`.

## 1. The user's rules

- **The ring is the only special environment.** Inside the ring, only the
  ropes and the corners differ. A wrestler running or whipped diagonally always
  heads in a straight line from where he is to the ring corner in that
  diagonal direction. This rule already exists (MOVEMENT §3.7 in-ring diagonal
  corner rule; `PositionPairs.startWhip` aims diagonal whips at the corner).
  Outside the ring, diagonals use world directions.
- **Floor lock-ups behave exactly like ring lock-ups** (FL-D1..D6, integrated).
- **Wrestlers in a transition cannot be attacked**
  ([TRANSITION-PROTECTION-AUDIT](TRANSITION-PROTECTION-AUDIT.md)).

## 2. Collision types

| Type | Used by | On a whipped collision |
|---|---|---|
| `ropes` | ring ropes (4 sides) | North, south, east or west whips run into the ropes, rebound (state `4`) and run back. **Existing behavior.** |
| `turnbuckle` | the 4 ring corners | Diagonal whips run straight to the corner. On contact the wrestler turns around and stops standing in the corner, facing the ring, in the **front turnbuckle defender** position (front state `24`). That position allows the front turnbuckle strikes and grapples. |
| `fixture` | barricades, ring steps, ring skirt / apron edge, announce table (SC-D4; posts moved to `post` by PC-D1) | The wrestler turns and hits the surface with his **back**, then stands there **dazed** for a time that depends on his health. |
| `post` | ring posts (default, PC-D1) | Within **55** units, the runner keeps his run yaw and enters state **`22`** (`12625` = `12603`, no counter, 45 updates), ending **lying face up (`49`)**. Per-arena `collision.posts` overrides allow `"fixture"` or `"brick"`. |
| `brick` | none yet (future arena walls, e.g. backstage) | The wrestler hits the surface **face first**. Depending on health he either stands there **dazed** or falls backwards to the ground, face up. |

## 3. Behavior per type (evidence-based proposal)

| Type | Sequence (clips) | State and timer | Evidence |
|---|---|---|---|
| `ropes` | unchanged: `11953` → `11954` rebound | `4` → `3` | Package H |
| `turnbuckle` | arrival turn `12055` (state `25`, ends standing turned 180°) → front corner dazed loop `12056` → exit `12058` → `48` | `25` → **front `24`**. Dazed duration is the existing positional (type-2) stun, `100 − (Spirit/2 + Health/4)`, 0 in Special!. Replaces today's `25` → standing. | `12055` end → `12056` f0: 15.2 cm (render-blended seam); `12058` ends in stance (1.8 cm) |
| `fixture` | yaw snap so the back faces the surface, then `12147` impact → `12148` dazed loop → `12149` exit → `48` | Reuses the rope-lean machinery (state `23`) on the wrestler's current surface, back placed against the fixture. Type-2 stun as for `23`. | seams 0.65 / 1.23 cm; `12149` returns to standing |
| `brick` | `12005` face-first impact, then a health roll: **stays up**: `12003` (stumbles, sits, rises) → `50` dazed (stun type 4); **falls**: `12603` (knocked flat backward) → `49` face up | The roll is the existing state-21 type-3 roll (success stays up, failure falls). Stun type 4 is `180 − (Spirit/2 + Health/4)`. | `12603`: 1.40 m backward, ends face up within 0.7 cm, never reaches past the impact; `12662` (a backward somersault) and `12929` (falls into the wall) rejected |

Positioning and triggers follow the existing state `21` rule (Package J): the
impact starts with the pelvis about 1.00 m from a face-first surface. A
back-first surface is placed against the back, as `23`/`24` already do.
Transition protection treats every impact, turn and exit clip as a transition.
Only the dazed loops and the dazed state `50` are attackable.

## 4. Data model

- Every wall or surface in the arena geometry gets a `collision` field:
  `"ropes" | "turnbuckle" | "fixture" | "brick" | "post"` (`"post"` valid on ring posts only, `PostCollision`).
- Built-in defaults:
  - rope walls are `ropes`;
  - ring corners are `turnbuckle`;
  - ring posts are `post`;
  - skirt, steps, barricades and the announce-table box are `fixture`.
- The Arena Editor can later expose the field per piece. A saved arena without
  the field gets the defaults, following the usual migration rules.
- Engine code reads the type through the existing plain-TS geometry boundary.
  No Babylon or arena-asset imports in `src/game/`.

## 5. Decisions

**User decision, 2026-12-13:** SC-D1 to SC-D4 approved as written. Integration goes to the single `src/` writer
after transition protection (TP).

- **SC-D1** clip choices in §3: `12603` for the brick fall; the rope-lean set
  for fixtures.
- **SC-D2** whip into a ring corner ends in the front `24` dazed loop instead of
  standing. This changes Package K's pinned results.
- **SC-D3** brick wall uses the state-21 type-3 roll; success is dazed (`12003`
  → `50`), failure falls (`12603` → `49`). `12004`, which recovers to stance,
  is no longer used for brick walls.
- **SC-D4** the `collision` field and defaults in §4.

**Amendment SC-D3b, user decision 2026-12-13.** The brick outcome is an automatic roll by health. The wrestler stays up
dazed (`12005 → 12003 → 50`) with probability `health / maxHealth`, otherwise he falls (`12005 → 12603 → 49`, face up).
No button press is needed. This replaces the reversal-press and Spirit counter roll that the first SC integration
reused (`c1dc7871`). The amendment adds one RNG draw per brick impact. No bundled arena has brick surfaces, so current
replays are unaffected. Corner and rope whip counters are unchanged.

**Amendment PC-D1..PC-D6, user decision 2026-12-14.** Ring posts default to a dedicated `"post"` collision value
([APRON-AND-POST22-DECISIONS.md](APRON-AND-POST22-DECISIONS.md#2-post-crash-decisions-pc)), amending SC-D4.
A whipped floor runner within 55 units enters transition-protected state `22` (`WHIPPED_POST_CRASH`) keeping his run yaw
(no rebase), plays `12625` (file-map alias to `knocked-flat-kind-2`, 45 updates, no counter), and ends lying face up (`49`).
Per-arena `collision.posts` overrides still permit `"fixture"` or `"brick"`.
