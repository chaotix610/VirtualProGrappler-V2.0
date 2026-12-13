# Test of Strength packet

Reviewed **2026-12-13** with Blender 5.0.1 (headless, factory startup, nothing
saved). This packet closes the HANDOFF item "the `11945–11950` crouched
tie-up chain into `15456–15459`". No `src/`, test, catalog or schema file
changed.

```sh
docs/animations/test-of-strength-packet/scripts/run_all.sh [work_dir]
```

| Output | Content |
|---|---|
| [analysis.json](test-of-strength-packet/analysis.json) | Slot 153, records 735/736, reversal variants, moveset use, every reference to `11945–11949`, chain fits |
| [test_of_strength_chain.jpg](test-of-strength-packet/screenshots/test_of_strength_chain.jpg) | Five samples each of `11945`, `11947`, `11949`, `15456`, `15458`, placed from the front lock-up fit |

## 1. Findings

1. **It is a Test of Strength, not the style-4 flurry.** The
   [back-hold packet](back-hold-run-option-packet.md) called `15456–15459`
   "the style-4 flurry moves", and HANDOFF and the decision log (§44) carried
   that label forward. It was wrong:
   - The flurry reversal is record 639, `15460/15461`, already integrated
     (FX-D1).
   - `15456/15457` is record 735, **Double Wrist Arm Salto**, and
     `15458/15459` is record 736, **Footwork Reversal Throw**. Both are
     category 30, Test of Strength, in the catalog folder
     `moves/grappling/test-of-strength/`.
2. **The chain is one move set.** The renders show:
   - `11945/11946`: from the front lock-up both wrestlers raise their arms
     and lock hands overhead.
   - `11947/11948`: a static crouched knuckle-lock struggle (loop closure
     0.0 cm).
   - `11949/11950`: a 194-sample exchange in which one wrestler is forced
     down to the mat and fights back up to the same crouch.
   - Either move can then finish:
     - Salto: both wrestlers end lying (end code 20).
     - Footwork Throw: the receiver ends lying (code 28), the actor upright
       (code 2).
   - Every seam fits within 4 cm: the entry from the lock-up is
     `11913 → 11945` 3.5 cm, and the rest are under 2 cm (`11945 → 15456`
     1.7 cm, `11947 → 15456` 1.0 cm, `11949 → 11947` 1.2 cm).
3. **No Mercy never plays any of it.**
   - **Slot 153** "Test of Strength (Not Played)": "No selector found",
     stored only.
   - **Records 735/736:** not reversible, and every reversal style is 0.
   - **Master ids 4430/4440:** absent from all 64,308 resolved moveset rows.
   - **`11945–11949`:** in no reference table at all (the engine animation
     table included), so no state ever plays them. `11950` appears only as an
     unrelated master id.

## 2. What this means for the engine

- Nothing is missing from the reproduction: the original game has no Test of
  Strength state, input or CPU rule to copy. The HANDOFF item closes as
  **unused content**.
- Building it would be a **new feature**, not a reproduction. The clips are
  complete and fit together (§1.2). The rules would have to be designed:
  - entry input;
  - struggle input and winner rule;
  - damage, using records 735/736 (base 15/12, pin chance 3/1);
  - CPU use.
