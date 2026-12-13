# Style-4 flurry reversal `t0=5` packet

Reviewed **2026-12-13** with Blender 5.0.1 (headless, factory startup, nothing
saved). This packet answers the gate that
[PACKAGE-K-CONTRACT-AUDIT](../combat/PACKAGE-K-CONTRACT-AUDIT.md) left open:
"`15460/15461` has `t0=5` on both members… `Location.applyCode(5)` throws and
host CPU preflight rejects it. Keep it gated until code 5 is traced." No
`src/`, test, catalog or schema file changed.

```sh
docs/animations/flurry-t0-5-packet/scripts/run_all.sh [work_dir]
```

| Output | Content |
|---|---|
| [analysis.json](flurry-t0-5-packet/analysis.json) | Location-code-5 rows, end-pose fits, pelvis heights and paths |
| [flurry_rev_2_of_4.jpg](flurry-t0-5-packet/screenshots/flurry_rev_2_of_4.jpg) | Six samples at the catalog placement, side view, corner-post marker behind the reversing actor's start |

## 1. Findings

1. **Code 5 belongs to one record only.** Record 639, "rev 2/4" (the
   turnbuckle-front flurry reversal chosen by reversal style 4), is the only
   record in all 4,189 move-timing rows with location code 5. The actor is
   `15460` (39 half-frames, end code 1, end angle 180.0°). The receiver is
   `15461` (42 half-frames, end code 7, 179.6°, `t0` high nibble 4).
   MOVEMENT §2.5 defines codes 1–4, 6 and 7, but not 5.
2. **Both members end at mat height.**
   - The actor ends in **stance `12519`**, within 1.56 cm (pelvis 89 cm).
   - The receiver ends in **stuck-in-the-corner `11914`**, within 1.01 cm
     (pelvis 78 cm).
   - Neither is elevated; the perch `12092` fits 38–42 cm off.
   - End code 7 already sends the receiver to state **24** (in the corner).
3. **The reversal swaps places, as authored.** At the catalog placement
   (`[0, 0, 0.76] m / −178°`, `hypothesis`, Package I), the actor travels
   96 cm to within 17 cm of the receiver's start. The receiver travels 66 cm to
   within 13 cm of the actor's start. Because the reversing actor starts in the
   corner, the original attacker ends there, stuck in the corner, which matches
   end code 7.

## 2. Rule status

- **Source facts:** the record's timing row (end codes 1/7, turns, code 5), the
  clip identities and the end poses.
- **Not traced:** the engine's meaning of code 5, and the receiver's `t0` high
  nibble 4.
- **Evidence-based reading:** every member ends on the ring mat, and the
  receiver re-enters the corner through end code 7. Code 5 is therefore
  equivalent to "ring" for this record.

## 3. Decision

**User decision, 2026-12-13:** FX-D1 approved as recommended. Integration is queued after floor lock-ups.

- **FX-D1.** **Recommended:** map code 5 to ring (code 1) **for record 639
  only**, `UNVERIFIED`, citing this packet, and open the style-4 rev 2/4
  route. The actor goes to `48`. The receiver goes to `24` at the corner anchor
  it reaches, reusing the Package I corner behavior. The CPU preflight then
  accepts it like the other flurry reversals. Leave `t0` high nibble 4 unused.
  Alternative: keep the route gated until the code is traced in the engine.
