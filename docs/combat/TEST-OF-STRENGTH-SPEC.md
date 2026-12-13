# Test of Strength spec (VPG feature)

**Status: integrated 2026-12-13** (worker `2cc16abd`, merged `178353de`;
[§49](IMPLEMENTATION-DECISIONS.md#49-test-of-strength-integrated-and-the-live-state-map-flags--2026-12-13)).
**Approved by the user, 2026-12-13** (TS-D1..D6 as drafted; TS-D5: the CPU does not start one yet). No Mercy stores a complete
Test of Strength but never plays it
([evidence packet](../animations/test-of-strength-packet.md)). The user asked
for it as a **new VPG feature**. Every rule below is a VPG design decision
(`VPG design`), not a reproduction. The clips, records and the existing mash
framework are reused unchanged.

## Clips and seams

| Step | Actor / receiver | Length (samples) | Seam into it |
|---|---|---:|---|
| Entry: hands lock overhead | `11945/11946` | 49 | front lock-up `11913` 3.5 cm, `11905` 4.1 cm |
| Struggle loop: crouched knuckle lock | `11947/11948` | 51 | `11945` 2.0 cm, closes on itself 0.0 cm |
| Exchange: receiver forced down, fights back up | `11949/11950` | 195 | `11947` 1.5 cm, returns to `11947` 1.2 cm |
| Finish A: Footwork Reversal Throw, record 736 | `15458/15459` | 185 | `11947` 1.6 / 2.9 cm |
| Finish B: Double Wrist Arm Salto, record 735 | `15456/15457` | 104 / 106 | `11947` 1.0 / 0.4 cm |

- **Placement.** The receiver sits at `[−0.007, 0, 0.728] m / −178.1°` from
  the front fit; the actor stays where he was in the lock-up.
- **Role swap.** When the defender wins, he plays the actor half from his own
  spot. The lock is nearly symmetric: the two halves' poses differ by 9.6 cm,
  and the swapped finish seams are 9.7–10.3 cm. The existing paired-move blend
  covers that.

## Decisions (approved)

- **TS-D1 Entry.**
  - **Input:** `C-Right` in a standing **front** lock-up starts it, in the
    ring or on the floor (floor lock-ups act like ring lock-ups).
  - **Excluded:** rope-lean and corner holds, apron holds and back holds.
  - **Why `C-Right`:** it is the only front lock-up button with nothing
    assigned today. Its No Mercy pair `208/209` is untraced, so `C-Right` is
    ignored now. If `208/209` is ever traced, this choice is revisited.
  - **Priority:** in the pick order, `C-Right` keeps its slot (Run → L → C-Up
    → C-Right → A → B).
- **TS-D2 Struggle.**
  - **Input:** both wrestlers mash any of A, B, L or R, the same buttons and
    3-update press spacing as the pin kick-out (`MAT_MASH_BUTTONS`).
  - **Push:** each accepted press moves a shared meter toward the presser by
    `4 + 4 × health / maxHealth`, so between 4 and 8 points. Healthier
    wrestlers push harder, in line with the brick-wall rule.
  - **Win:** the first to push the meter **60** points his way wins.
  - **Display:** the meter shows in the HUD.
  - **Tunables:** the numbers are starting values; the shape is the decision.
- **TS-D3 Stalemate.**
  - **Trigger:** if nobody wins within 150 updates (5 s), the exchange
    `11949/11950` plays.
  - **Roles:** the current leader is the actor, so the trailing wrestler is
    the one forced down. The leader then wins. On a dead-even meter the
    wrestler who started the Test of Strength leads.
  - **Input:** the exchange is a transition, so inputs are ignored.
  - **Guarantee:** every Test of Strength ends in a finish, because the
    original has no break-apart clip.
- **TS-D4 Finish.**
  - **Choice:** the winner's last accepted button picks the move.
    - **A, L or R → Footwork Reversal Throw** (12 damage; the loser ends
      lying, the winner stays up).
    - **B → Double Wrist Arm Salto** (15 damage; both end lying).
  - **Trade-off:** more damage, or keeping your feet.
  - **Mechanics:** each plays as an ordinary paired move of its record: base
    damage, Spirit +7/−5, pin chance, end codes, location code 0. Records
    735/736 are not reversible, so there is no reversal roll.
- **TS-D5 CPU.**
  - **Struggle:** the CPU mashes at its difficulty's existing interval (9 /
    6 / 3 updates).
  - **Finish:** it picks the Footwork Reversal Throw.
  - **Starting one:** recommended: the CPU does not start a Test of Strength
    in this increment, as with floor grabs, so certificates and replays stay
    unchanged. Alternative: the CPU may start one from a front lock-up at the
    same low weight as its other lock-up options.
- **TS-D6 Engine.**
  - **States:** new VPG-only actor/receiver states under `Engaged.LockUp`
    (entry, struggle, exchange). The finishes reuse the paired-move states
    `85/86`.
  - **Transitions:** the entry and the exchange count as transitions under TP.
    The struggle loop is protected like an ordinary lock-up hold.
  - **Walls:** the shared wall solver fits long finishes near walls, as for
    other long moves.
  - **Docs:** the state diagram is rebuilt with the new states marked
    `VPG design`.
