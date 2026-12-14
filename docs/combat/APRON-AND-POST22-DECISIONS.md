# Apron grapple selectors and post crash 22: decisions

Written **2026-12-14** on top of `4d45596c`. The evidence is in
[apron-grapple-and-post-crash-packet](../animations/apron-grapple-and-post-crash-packet.md)
(Blender 5.0.1 headless; `scripts/run_all.sh` reproduces it in about 90 s).

**Status: approved, 2026-12-14 (AG-D1..AG-D6 and PC-D1..PC-D6 Option A approved as recommended).** After approval, Codex
integrates the contract in §3. Every stand-in without a source row keeps an `UNVERIFIED` marker in code
that cites this file and the decision number.

## 1. Apron grapple decisions (AG)

### AG-D1 — Floor → ring selector: kind 3 when the receiver faces the grabber, kind 4 otherwise

Today `PositionPairs.ringsideGrab` treats a floor grab at a ring opponent as a miss (FL-D5), because
REVERSALS §4.2's 134/135 selector is untraced. Kind 3 (`13072/13073`) and kind 5 are wired in
`APRON_PAIRS`, but only `sharedApron(1)` has a caller.

- **Recommendation.** Use this rule when the floor actor's grab contact finds a ring receiver in state 1
  (standing):
  - **Receiver faces the grabber** (his facing within 60° of the bearing from receiver to actor):
    **kind 3**, `13072/13073`. He is pulled out to the floor and ends face up there.
  - **Otherwise** (back turned or side-on): **kind 4**, `13074/13075`. His legs are taken and he falls
    face down in the ring; the grabber stays on the floor.
  - Every other ring-receiver state keeps the FL-D5 miss.
- **Evidence.**
  - Kind 3 is feasible only for a receiver inside the ropes facing out (F>R out: 10 of 12 clean, and
    the approved catalog placement is clean).
  - Kind 4 is clean for a ring receiver at every facing (in 12/12, side 10/12, out 12/12), with the most
    margin when his back is turned.
  - Kind 4's receiver ends face down on his own level (12521, 5.4 cm).
- **Pros.** Uses two authored, BVH-clean pairs instead of a miss. REVERSALS §4.2 says this contact goes
  to 134/135. The receiver snaps less than 60° for kind 3 and less than 120° for kind 4.
- **Cons.** The selector is a VPG rule: the source leaf that picks a kind is untraced. Kind 4's hand
  contact is short (6–11 window frames).
- **Alternatives.**
  - (a) Keep FL-D5 as it is: the contact is a miss, and kinds 3 and 4 stay unused.
  - (b) Kind 3 only, at any facing: up to a 180° snap.
  - (c) Pick kind 3 or kind 4 at random, ignoring facing.

### AG-D2 — Kind 4 data stand-ins (needed by AG-D1)

- **Recommendation.**
  - File-map entries `13074 → grappling-from-the-apron-kind-4` and
    `13075 → grappled-from-the-apron-kind-4`. Both clips are already in the catalog without a placement.
  - Catalog placement on `13075`: translation **[−0.20, 0.90, 1.40]**, yaw **345°**, status
    `hypothesis`. This is the floor actor with a back-turned ring receiver: core 0, 6 hand frames, actor
    radial interval 3.47–3.60 m.
  - Ring-position timing fallbacks `13074 {length: 26, endCode: 1}` and
    `13075 {length: 26, endCode: 23}`. Code 23 is lying face down → 49. No end turn and no location
    stand-in: both wrestlers stay on their own surface.
- **Alternatives.** The F>R side-on placement (yaw 300°, [−0.50, 0.90, 1.40], 7 hand frames). Or no
  catalog placement, which would leave the pair to the generic placement fallback.

### AG-D3 — Kinds 5 and 6 are not selected

- **Recommendation.** No selector plays kind 5 or kind 6.
  - Kind 5 (`12912/12913`, = records 717/718) is kind 3 entered at its frame 8.
  - Kind 6 (`12914/12915`) is kind 4 entered at its frame 4.
  - Their receivers start 11–21 cm from every standing pose.
  - Records 717/718 are used by no slot and no moveset (0 of 64,308 resolved rows).
  - Kind 5's existing `APRON_PAIRS` entry and catalog placement stay as data. Kind 6 gets no entry.
- **Pros.** No starting pop. No invented trigger.
- **Cons.** Two authored pairs stay unused.
- **Alternatives.** (a) Use 5 and 6 as 50 % variants of 3 and 4, with a blend over the first samples.
  (b) Remove kind 5 from `APRON_PAIRS`.

### AG-D4 — Kind 2 stays unwired

- **Recommendation.** Do not wire kind 2 (`13070/13071`).
  - Its receiver's first frame is frame 12 of `13067`, an uncatalogued **front** kick, at 2.2 cm.
  - No slot, record or move plays `13067`.
  - The only traced apron counter, slot 219 (records 740/741), plays back kicks; kind 1 already matches
    them (16864 f12, 4.6 cm).
  - Every other library frame is at least 15.8 cm from kind 2's start.
  - Record it as a source gap.
- **Alternatives.**
  - (a) A VPG counter for slot 219 when the move is the weak kick 741, with a ≥ 15.8 cm pop.
  - (b) New VPG content: add `13067` as an apron front kick with kind 2 as its counter. This needs a
    catalog entry, timing and a slot.

### AG-D5 — Apron receivers keep slot 154 and the slot-219 counter only

- **Recommendation.** No change for apron receivers:
  - A standing apron receiver gets slot 154 (156/157, record 746).
  - The slot-219 kick counter plays kind 1.
  - Any other apron receiver state keeps the FL-D5 miss.
  - Kinds 4 and 6 are not used for apron receivers, although they fit geometrically (F>A in: 10/12 and
    12/12 clean).
- **Why.** The slot map says slot 154 handles every ringside grab at a standing apron opponent, so a
  kind-4 apron route would conflict with a traced rule. Both kept routes stay BVH-clean at their
  approved placements (kind 1 17 hand frames, 154 17 hand frames).
- **Alternative.** Kind 4 when the apron receiver's back is turned, and 154 otherwise. This contradicts
  the slot-154 note.

### AG-D6 — Strike counters into 134/135: slot 219 only

- **Recommendation.** Keep the runtime rule (slot 219, `age < 3`, not from behind → kind 1). Record
  REVERSALS' *"playing 73 or 219"* as a documentation error: slot 73 is *Back grapple weak* and cannot be
  struck. The REVERSALS text is fixed by the doc owner; no code change.
- **Alternative.** Treat 73 as a typo for another strike slot. No candidate fits.

## 2. Post crash decisions (PC)

### PC-D1 — Ring posts default to a new `post` collision (state 22)

- **Recommendation.** Option A for all three arenas (`raw_is_war`, `royal_rumble`, `monday_nitro`).
  They share the ring and carry no collision overrides.
  - A whipped runner within 55 units of a post enters **state 22**, plays **12625**, and ends **lying
    face up (49)**.
  - Per-arena overrides can still pick `fixture` or `brick` for posts.
  - This **amends SC-D4** (user decision 2026-12-13), which listed posts as `fixture`. Every other piece
    keeps its default.
- **Evidence.**
  - Trigger [Confirmed]: `nm-movement.csv`, `nm-ring-geometry.csv`. End [Confirmed]: engine row 12625,
    45 updates, end 46 → 49. REVERSALS §7.3: no counter.
  - Blender: no overlap with any ring part on any frame.
  - Under today's fixture option (B), the body enters the 7.3 cm visual post by **6.8 cm** on four frames
    and ends standing.
- **Pros.** The only source-backed post behaviour. 12625 is sample-identical to the catalogued 12603, so
  no new asset is needed. The thin post never has to hold a back lean.
- **Cons.**
  - It changes an approved user decision.
  - On the diagonal there is a 0.3–23 cm air gap at impact; the trigger is measured from (±2.80, ±2.80)
    while the visual post axis is 8.9 cm further in.
  - At the recommended anchor (PC-D3), limbs clip the skirt by up to 10.8 cm (c1) or 20.8 cm (c3) on
    25 of 179 post-first runs.
- **Alternatives.**
  - **(B) Keep `fixture`** (status quo): penetrates the post by 6.8 cm and ends standing (12149 → 48).
  - **(B′) `fixture` with a post-only plane offset of 0.068 m:** −0.2 cm, one BVH frame; still standing.
  - **(C) `brick` override:** no code. It uses the 100-unit trigger, 12005 → health roll → 12003 dazed or
    12603 fall, and leaves 18.5 cm to the barricade on the diagonal.

### PC-D2 — Trigger and reachable posts: as in the source

- **Recommendation.** Keep the existing test in `whippedSurfaceContact`:
  - floor runner;
  - pelvis within **55 units** of the combat post (±280, ±280);
  - post ahead (`toward(post) >= 0`);
  - the post is checked before the walls.
- **Reachable posts.** Only c1 (280, −280) and c3 (−280, 280) can be hit: 117 and 62 of 792 runs. At c0
  and c2 the steps and skirt always come first. Accept this; it follows from the source steps.
- **Alternative.** Measure the radius from the visual post axis, which would add a render constant to
  combat geometry.

### PC-D3 — State 22 keeps the run yaw and does not rebase

- **Recommendation.** On entry, keep `b.yaw` and the position. The clip's 1.40 m backward travel retraces
  the runner's free run-up.
  - Over all 179 post-first runs: 0 barricade crossings.
  - The pelvis stays at least 30 cm from the walls on 176 runs; the existing wall push handles the
    other 3.
  - Limbs clip the skirt on 25 runs.
- **Alternatives.**
  - (a) Face the post, brick style: the fall crosses the barricade on 50 of 179 runs.
  - (b) Rebase forward until the body touches the post: 73 runs end up inside the post and 109 inside
    the platform.

### PC-D4 — 12625 reuses the `knocked-flat-kind-2` clip by file-map alias

- **Recommendation.** Add `{ "file": 12625, "clipId": "knocked-flat-kind-2" }` to
  `data/animations/animation-file-map.json`. There is precedent: `12542` and `12544` both map to
  `staggering-backward-kind-2`. Timing then comes from 12625's own engine-CSV row (`timingSource:
  "engine-csv"`, length 45, end code 46).
- **Alternatives.**
  - (a) A new catalog clip for `unidentified/unnamed/unnamed-12625.glb`. Same samples, plus a second
    asset load.
  - (b) Play 12603 directly. No data change, but the clip no longer carries the engine number 12625.

### PC-D5 — Schema: a `post` value for posts only

- **Recommendation.**
  - `SurfaceCollision` gains `"post"`. Walls exclude it.
  - New `PostCollision = SolidCollision | "post"`.
  - `RingPost.collision: PostCollision`.
  - `ArenaCollisionOverrides.posts?: PostCollision`.
  - Built-in posts default to `"post"`. Saved arenas without the field get the default; saved arenas
    with `posts: "fixture"` or `"brick"` keep that choice.
- **Alternatives.**
  - (a) Keep the type as it is and special-case posts in locomotion. That hides the behaviour from the
    data.
  - (b) Allow `post` on every piece. It has no meaning for walls.

### PC-D6 — State 22 runtime semantics

- **Recommendation.**
  - `STATE.WHIPPED_POST_CRASH = 22`, parent `Moving.Whipped`, transition-protected for the whole clip.
  - No reversal or counter window (REVERSALS §7.3).
  - On exit, clear run bit `0x20` and the whip record, as state 21 does.
  - The end code leads to 49 (lying face up), and the normal lying and getting-up flow applies.
  - CPU perception treats 22 as a reaction leaf, like 21.
- **Alternative.** Allow attacks during the fall. This contradicts TP-D1–D3.

## 3. Integration contract for Codex (after approval)

The scope depends on the approvals. AG-D1 and AG-D2 go together; PC-D1 and PC-D3 to PC-D6 go together.
AG-D3 to AG-D6 and PC-D2 need no code beyond what is listed.

### 3.1 `src/game/combat/geometry.ts` (PC-D5)

```ts
export type SurfaceCollision = "ropes" | "turnbuckle" | "fixture" | "brick" | "post";
export type SolidCollision = Extract<SurfaceCollision, "fixture" | "brick">;
// UNVERIFIED: APRON-AND-POST22-DECISIONS PC-D5. VPG collision value for ring posts only.
export type PostCollision = SolidCollision | "post";
export interface RingPost extends Vec2 { readonly collision: PostCollision }
// Wall.collision becomes:
readonly collision: Exclude<SurfaceCollision, "turnbuckle" | "post">;
```

### 3.2 `src/data/combat/movement.ts` (PC-D1, PC-D5)

- Change the post default to `collision: "post" as const`.
- Change the override type to
  `Readonly<Partial<Record<Exclude<FixturePiece, "posts">, SolidCollision>> & { posts?: PostCollision }>`.
- `ringGeometryForArena` is otherwise unchanged; its `overrides.posts ?? post.collision` already
  carries the new value.
- `src/data/arenas.ts` needs no change (it reuses the type). Saved arenas round-trip as today.

### 3.3 `src/game/combat/types.ts` (PC-D6)

Add `WHIPPED_POST_CRASH: 22` to `STATE`.

### 3.4 `src/game/combat/locomotion.ts` (PC-D1, PC-D3, PC-D6)

- **`whippedSurfaceContact`.** The trigger is unchanged: `distance(post, pelvis) <= (post.collision ===
  "brick" ? 100 : 55) && toward(post) >= 0`. When the found post has `collision === "post"`, call
  `this.startPostCrash(w, match)` and return `true`. Otherwise keep `startSolidImpact(...)`.
- **New method `startPostCrash(w, match)`.** Preload `this.clips.get(12625)`. Change neither `b.yaw` nor
  the position (PC-D3). Then `match.setState(w, STATE.WHIPPED_POST_CRASH)`.
- **New state, defined next to state 21:**

  ```ts
  // UNVERIFIED: APRON-AND-POST22-DECISIONS PC-D1/PC-D6. nm-movement "ring post radius" -> 22 [Confirmed];
  // engine row 12625 (45 updates, end 46 -> 49) [Confirmed]; handler 0x8010e9ac untraced.
  this.define({ id: STATE.WHIPPED_POST_CRASH, name: "whipped into a ring post", parent: "Moving.Whipped",
    enter: w => this.play(w, 12625, false, true, true),
    update: (w, m) => this.postCrash(w, m),
    exit: w => { this.body(w).run.bits &= ~0x20; this.whips.delete(w); } });
  ```

- **`postCrash(w, m)`.** `if (!this.advance(w)) return;` then follow `wallCrash`'s final branch:
  `const endpoint = b.pelvis, next = endState(b.animation!.clip.endCode); m.states.get(next);
  this.endTurn(w); m.setState(w, next); b.rebasePelvis(endpoint);`. The expected `next` is 49.
- **`startSolidImpact`.** Its signature keeps `SolidCollision`. Posts reach it only with `fixture` or
  `brick`.

### 3.5 `src/game/combat/transitions.ts` and `src/game/combat/cpu/perception.ts` (PC-D6)

- `inTransition`: add `case STATE.WHIPPED_POST_CRASH:` to the always-true group, next to
  `WHIPPED_WALL_CRASH`.
- `perception.ts`: add `STATE.WHIPPED_POST_CRASH` to `REACTION_LEAVES`.

### 3.6 `src/data/combat/animations.ts` and `data/animations/*` (PC-D4, AG-D2)

- `animation-file-map.json`: add `{ "file": 12625, "clipId": "knocked-flat-kind-2" }`,
  `{ "file": 13074, "clipId": "grappling-from-the-apron-kind-4" }` and
  `{ "file": 13075, "clipId": "grappled-from-the-apron-kind-4" }`.
- `animations.json`: on `grappled-from-the-apron-kind-4`, add
  `"placement": { "translation_m": [-0.2, 0.9, 1.4], "yaw_degrees": 345.0,
  "rotation_xyzw": [0, 0.1305261922, 0, -0.9914448614], "status": "hypothesis" }`, in the same format as
  `grappled-from-the-apron-kind-3`.
- `animations.ts`:
  - Add `12625` to `locomotionFiles`.
  - Add to `ringPositionFallbacks`: `[13074,{length:26,endCode:1}],[13075,{length:26,endCode:23}]`, with
    `// UNVERIFIED: APRON-AND-POST22-DECISIONS AG-D2`.
  - No `engineLocationCodes` entry.

### 3.7 `src/game/combat/positionPairs.ts` (AG-D1, AG-D3)

- `APRON_PAIRS` gains `[4, [13074, 13075]]`. Keep 1, 3 and 5; do not add 2 or 6.
- In `ringsideGrab`, after the apron branch and before the FL-D5 `return "miss"`:

  ```ts
  // UNVERIFIED: APRON-AND-POST22-DECISIONS AG-D1. REVERSALS §4.2 sends ring receivers to 134/135;
  // the source kind selector is untraced. Facing the grabber -> kind 3, otherwise kind 4.
  if (receiver.body!.loc.bits === LOCATION.RING && receiver.state === 1) {
    const toActor = bearing({ x: actor.body!.pelvis.x - receiver.body!.pelvis.x,
                              z: actor.body!.pelvis.z - receiver.body!.pelvis.z });
    const kind = Math.abs(angleDifference(receiver.body!.yaw, toActor)) <= 60 ? 3 : 4;
    return this.sharedApron(kind, actor, receiver, match);
  }
  ```

- `sharedApron` already requires the actor on `FLOOR` and, for kinds other than 1, the receiver on
  `RING`. It needs no change.

### 3.8 Tests

- **`tests/combat/apronLockupM9.test.ts:334`.** The post half of this test must now expect
  `[22, 12625]`. After 45 updates the runner is in 49, lying face up, with `inTransition` true until
  then. Keep `expectFixtureLean` for a new case built with
  `ringGeometryForArena({ posts: "fixture" })`, and add `{ posts: "brick" }` → `[21, 12005]`.
- **`tests/combat/location.test.ts:20`.** Defaults: posts `"post"`, every other ringside piece
  `"fixture"`.
- **`tests/save/persistence.test.ts:51`.** A legacy arena without `collision` gets `"post"` posts; a
  `posts: "fixture"` override round-trips.
- **`tests/combat/animations.test.ts`.** `clipDefinition(12625)` → path
  `shared/hit-reactions/knocked-flat-kind-2.glb`, `timingSource "engine-csv"`, length 45, end code 46.
  `clipDefinition(13075)` → `ring-position-fallback`, end code 23, placement as in §3.6.
- **`tests/combat/ringPositions.test.ts`** (next to the `sharedApron` cases at about lines 916–982),
  floor actor at radial 3.5 m on side 0:
  - Ring receiver at radial 2.1 m facing the actor → 134/135 with 13072/13073.
  - The same receiver turned 180° → 13074/13075.
  - Turned 90° → kind 4.
  - Apron standing receiver → 156/157 (unchanged).
  - Floor receiver → `false` (FL-D1).
  - Ring receiver in state 50 → `"miss"`.
- **Browser (`tests/browser-combat/`).** One whip at the c1 post in `raw_is_war`: the runner enters 22
  and ends lying.

### 3.9 Documentation (doc owner, after integration)

- `SURFACE-COLLISION-SPEC.md`: §2 type table (add `post`), §4 defaults (posts → `post`), §5 (record
  the PC decisions as an amendment to SC-D4).
- `REVERSALS.md`: §4.2 (selector AG-D1) and the strike-counter line (AG-D6).
- The FL-D5 note in the floor-lockup packet.
- `IMPLEMENTATION-DECISIONS.md` and `HANDOFF.md` per the usual rules.
