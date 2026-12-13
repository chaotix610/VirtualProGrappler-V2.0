# Transition protection audit

**Integrated 2026-12-13** as `6ecf962a` (merged `1f56d39f`). Phase table, replay audit and gate:
[integration report](transition-protection/integration-report.md).

Audited **2026-12-13** on `b1b0136e` (code reading of the target filters). On
2026-12-13 the user required that "a character [cannot] be attacked while in
the middle of a transition where you can do nothing", such as getting up from
the mat or going from the ropes back to standing. This audit lists where the
engine allows that today and proposes one rule. No `src/` change was made.

## 1. Target filters today

| Attack path | Filter | Source |
|---|---|---|
| Standing and running strikes | target state in `INITIAL_STRIKE_TARGET_STATES` `{1,2,3,4,5,7,9,23,24,27,28,34–37,45,53,76,77}`, not lying (state 9 excepted), plus the linked-strike exception for `50/51` | `src/game/combat/strikeGeometry.ts` |
| Grabs (lock-ups, grab counters) | target state in `TARGET_STATES` `{1,2,3,4,5,23,24,34–37,45,50,51,53,76,77,80,107}` | `src/game/combat/frontLockup.ts` |
| Ground grapples, manual pins, rollovers | target in state `49` only (approved C4) | `src/game/combat/mat.ts` and selectors |
| Turnbuckle dives | **no state filter**: any available target not in an engagement whose joints the dive's strike points reach | `src/game/combat/turnbuckle.ts` `diving` |

## 2. Exposure of transitional phases

| Transitional phase | Strikes | Grabs | Ground / pin | Dives |
|---|---|---|---|---|
| `79` getting up (both phases) | protected | protected | protected (C4) | **exposed** |
| `153` rolling on the mat | protected | protected | protected | **exposed** |
| `48` back to stance (after moves and recoveries) | protected | protected | — | **exposed** |
| `23` rope lean: **exit** clip `12149` back to standing | **exposed** | **exposed** | — | **exposed** |
| `24` corner: **exit** clips `12058` / `12059` back to standing | **exposed** | **exposed** | — | **exposed** |
| `50` / `51` stun **recovery** (step 1, the recovery clip) | linked strike only | **exposed** | — | **exposed** |
| `52` tree-of-woe recovery | protected | protected | — | **exposed** |
| Ring transits `110/111`, slide-in `155`, falls `112`, climbs `10` (non-perch phases) | protected | protected | — | **exposed** |

Phases that are **not** transitions and stay attackable by design:
- the dazed **loops** of `23`/`24` (`12148`, `12056`/`12057`), which are the
  "front turnbuckle defender" window the user wants for corner moves;
- the **wait** step of `50/51` (dazed on the feet);
- hit reactions `45` and stagger `53` (strike links);
- lying `49` (ground moves and pins).

## 3. Rule (TP-D1 to TP-D3)

**User decisions, 2026-12-13:** TP-D1 and TP-D3 as recommended. For **TP-D2** the user chose to protect the
**impact too**: entry into the ropes or corner (`12147`, `12052`/`12057`) counts as a transition. Attacks become
possible only once the wrestler is settled in the dazed loop.

- **TP-D1.** Add one engine predicate, `inTransition(w)`. It is true for:
  - states `79`, `153`, `48`, `52`, `110`, `111`, `155` and `112`;
  - climb `10` outside its perch phase;
  - step 1 of `50/51`;
  - the entry and exit clips of `23`/`24` (entry added by TP-D2).

  Every attack path checks it before choosing or connecting with a target: the
  strike target filter, grab contacts, mat target eligibility, dive hit tests
  and the CPU perception "attackable" fact. A dive or running attack aimed at
  a transitioning wrestler misses; bodies still collide.
- **TP-D2.** Entry into the ropes or corner (`12147`, `12052`/`12057`) stays
  attackable, so a whip into the corner can be followed by a corner attack.
  Alternative: protect it too, delaying corner follow-ups until the dazed loop
  starts.
- **TP-D3.** Hit reactions `45`/`53` stay attackable, so strike combos and
  links are unchanged.
- **Determinism.** No RNG draws change. CPU legality certificates and the
  M10-08 replays will change wherever the CPU used to attack during these
  phases. The integration must report the differences, regenerate nothing
  silently, and keep every certificate green.
