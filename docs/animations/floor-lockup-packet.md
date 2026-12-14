# Floor (ringside) lock-up packet

Reviewed **2026-12-12** on the merged lock-up option branch (`77733c01`). The
user chose **full floor lock-ups** on 2026-12-12: a front grab on the floor
becomes a normal lock-up with the wrestler's usual moves. The roll-in
([rope packet](rope-throw-roll-in-packet.md)) depends on them. This packet
scopes that slice and records a production defect found on the way. No `src/`,
test, catalog or schema file changed.

Reproduce everything (about half a minute) from the repository root:

```sh
docs/animations/floor-lockup-packet/scripts/run_all.sh [work_dir]
```

| Output | Content |
|---|---|
| [analysis.json](floor-lockup-packet/analysis.json) | Current floor grabs, `134/135` kind survey, location codes, slot 287 and the `0x1800` flag, move reach |
| [scripts/](floor-lockup-packet/scripts) | `floor_grab.probe.ts` (real-input grab probe, Vitest) and `floor_scope.py` (tables and GLB survey) |

## 1. Summary

1. **Production defect.** In Production Singles, a grab made by a wrestler on
   the floor ends the match. In the real-input probe the grab connects at tick
   13 on the south, east and north aisles. The pair enters `134/135` (engagement
   `apron`) and stops with **"Missing shared ringside grapple kind selector"**,
   which MODE-D9 turns into "Match interrupted".
   `PositionPairs.ringsideGrab` sends every floor-origin grab to `134/135`
   unless the opponent stands on the apron (slot 154). No kind is selected for
   a floor or in-ring opponent.
2. **The source supports floor lock-ups.**
   - Slot **287**, "Substitute for a Rope or Corner Move Started Outside", is
     played at move start when the attacker is outside (location bits
     `0x3C4`). That only makes sense if lock-up moves are performed on the
     floor.
   - All 256 reference movesets assign slot 287: Piledriver 04 in 240,
     Piledrivers 01–03 in the rest.
   - REVERSALS §4 still routes a floor grab on an in-ring or outside opponent to
     `134/135`, "not a lock-up". The `134/135` state's setter targets are
     `81 82`.
3. **Ordinary lock-up moves stay on the floor.** Every move-timing row of
   every front or back lock-up table record (slots 1–60, 73–81, all 256
   movesets) has location code **0**, "no change". None snaps the pair to ring
   height.
4. **Few moves need the substitute.** Only 104 of 12,484 lock-up assignments
   carry the `0x1800` ropes/corner flag (slots 30 and 35: mostly Rope Drop
   Clothesline, plus Running Knee Strike and Somersault Kick). On the floor
   these become slot 287. In the ring they still route to the `89/90` carry
   gap.
5. **Moves often reach the walls.** The ringside aisle is 2.5 m wide (skirt at
   2.80 m, side barricades at 5.30 m). Measured from the pair's frame-0
   midpoint over 280 placed lock-up records:

   | Reach | Share of moves |
   |---|---:|
   | ≤ 1.25 m (fits from the aisle centre) | 27% |
   | ≤ 2.0 m | 70% |
   | ≤ 2.5 m | 88% |

   The median is 1.62 m, the 90th percentile 2.58 m and the maximum 3.70 m
   (Bulldog). Most floor moves will touch the skirt or barricade, so the
   existing shared pair boundary translation (BLEND-D9-D4) will act far more
   often than at the ropes.
6. **The `134/135` kinds are not lock-up entries.** None of the twelve clips
   ends in the front lock-up pose; the closest is 10.5 cm. Kinds 1/2/3/5 pull
   the receiver from the apron or ring to the floor. Kinds 4/6
   (`13074/13075`, `12914/12915`) are floor takedowns that end with the
   receiver lying. Their selectors are still untraced.

## 2. Current floor grabs (probe)

| Case | Result |
|---|---|
| Both on the floor, south aisle | `80` → `134/135` at tick 13 → **Missing shared ringside grapple kind selector** |
| Both on the floor, east aisle | same |
| Both on the floor, north aisle | same |
| Attacker on the floor at the skirt, receiver in the ring at the ropes (1.05 m apart) | grab missed, no contact |

The CPU's legal actions never advertise a floor grab (its legality certificates
exclude the floor), so only humans reach this.

## 3. Decisions

**User decision, 2026-12-12:** FL-D1 to FL-D6 approved as recommended. Humans get floor lock-ups first; the
CPU follows in a later increment. Integration goes to the single `src/` writer (Codex gpt-6.2-sol).

- **FL-D1: floor-to-floor grabs.** **Recommended:** both wrestlers on the
  floor use the ordinary grab windows and the front `11905–11908` or back
  `11909–11912` lock-up at its approved placement, on the floor surface. The
  pair enters `81/82` with the normal pick table, timers, reversals and
  release. This replaces the `134/135` route for floor-to-floor contact.
  `UNVERIFIED`: REVERSALS §4's "not a lock-up" routing conflicts with the user's
  game knowledge and slot 287.
- **FL-D2: floor options.**
  - `C-Down` whips on the floor. The whipped runner already crashes into the
    barricade or steps via state `21`.
  - Front `C-Up` with the D-pad toward the ring is the roll-in (RT).
  - `L` (no corners) and the back options stay ineligible, as do all other
    unbuilt options (BH-D2).
- **FL-D3: slot 287.** **Recommended:** a lock-up move with the `0x1800` flag
  that starts on the floor plays the owner's slot 287 instead, with its
  reversal variants `288+`.
- **FL-D4: walls.** **Recommended:** keep the existing shared pair boundary
  translation and report pushes. Alternative: refuse moves that do not fit, for
  which no source rule exists.
- **FL-D5: other floor-origin grabs.** **Recommended:** a floor grab on an
  in-ring opponent resolves as an ordinary miss, the approved miss-to-48 rule,
  until the `134/135` kind 3/5 selectors are traced. Kinds 4/6 stay unmapped.
  Slot 154 (opponent standing on the apron) is unchanged.
  *(Update 2026-12-14, AG-D1/AG-D2: standing floor grabs at a standing (`state 1`)
  in-ring opponent now enter `134/135` via kind 3 facing ≤ 60° or kind 4 back/side-on;
  non-standing cross-surface contacts remain misses.)*
- **FL-D6: CPU.** **Recommended:** humans first. The CPU's certificates keep
  floor grabs unadvertised until a later increment certifies floor lock-ups
  (as Package K staged CPU activation), so the M10-08 traces stay identical.
