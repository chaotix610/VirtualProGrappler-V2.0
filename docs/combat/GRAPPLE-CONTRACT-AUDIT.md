# Ordinary grapple contract audit

Status: implementation plan package C, reviewed 2026-11-03; integration
review passed 2026-11-24
([decision log §29](IMPLEMENTATION-DECISIONS.md#29-package-c-integration-review--2026-11-24)).
The audit remains audit-only. Its ending dispatch is tested against the runtime
resolver, and only a typed `MissingContinuationError` is reported as a
`continuation` gap.

This is an implementation boundary, not an approval of missing gameplay rules.
The source-backed numeric identities below may be loaded or preflighted only
when a caller supplies the corresponding selector. The preview must continue
to report a named gap while any required selector is absent.

## Current numeric resources

| Resource | Numeric identity | Current status | Safe use now |
| --- | ---: | --- | --- |
| Weak grab attempt | 11892 | GLB identity verified; 22-update fallback clock and contact window 13–14 are approved `UNVERIFIED` stand-ins | Loaded by the strike clip boundary; may enter state 80 only |
| Strong grab attempt | 11893 | GLB identity verified; 34-update fallback clock and contact window 20–21 are approved `UNVERIFIED` stand-ins | Loaded by the strike clip boundary; may enter state 80 only |
| Base lock-up actor | 11905 | GLB identity verified; approved `UNVERIFIED` 30-update loop, no root motion (2026-11-23) | Played by `FrontLockup` for an in-ring front hold |
| Base lock-up receiver | 11906 | As 11905; placed `[0, 0, 0.63]` m / 180° from the actor | Played by `FrontLockup` for an in-ring front hold |
| Front release | 11907 / 11908 | GLB identities verified; approved `UNVERIFIED` 26-update release with root motion | Played on timer expiry or R from a front hold |
| Front lock-up moves | Slots 1, 2, 3, 4, 5, 10, 15, …, 60 | The explicit in-ring scope is the front lock-up table; slots 5–60 also have derived reversal variants | Preloaded with their variants, slot 70 and continuations (`frontLockupPreloadSlots`) |
| Back hold, moves and counters | 11909–11912; slots 73–81, 84–85 | Approved 2026-11-24 ([back-grapple packet](../animations/back-grapple-source-packet.md)): loop at 0.47 m / 0°, release 11911/11912, back moves at the recovered 16/0, fitted counter placements | Preloaded; played by `FrontLockup` for an in-ring back hold and by chained links (95/96) |
| Giant substitutions | Slots 159–162 | Audited; receiver placements missing | Resolve selected rows only; do not treat placement gaps as loadable resources |
| Other standing grapples | Numeric slots after the front families | Catalog data exists, but no single supported in-ring selector/variant contract has been approved | Do not add to the preload boundary |

The current `loadStrikeClips` boundary intentionally includes the two attempt
files, ground-grapple families, counters, taunts, evasion and shared defense
clips. The package-C `grappleResourceAudit`/`grappleClipFiles` boundary audits
the explicit standing scope and follows only selected links and continuations;
it does not load every catalog master. A future ordinary-grapple call site must
pass the exact actor/receiver files selected for the active move, its approved
reversal, and any continuation; it must not expand the boundary by scanning all
catalog masters.

## Missing-rule table

| Required input | Owning source or rule | Representation required by the engine | Current result |
| --- | --- | --- | --- |
| Contact candidates | VPG grapple contract / Blueprint §5.2 | Ordered `GrabContact[]`; each candidate needs target eligibility plus joint, radius and reach definitions | Approved mesh-calibrated band (0.56–0.94 m ahead, ≤ 0.3 m across), non-lying, same area; `UNVERIFIED`. The radius/reach formula stays untraced. |
| Candidate order | VPG grapple contract | Stable order before `Grapples` chooses the first valid contact | Ascending player index, as strikes. |
| Front lock-up setup | Source packet for 11905/11906 or explicit approval | Actor/receiver playbacks, loop and root-motion flags, paired placement, and six positioning updates | Approved and implemented for plain front holds; back/turnbuckle/apron report `lock-up setup`. |
| Lock-up timing | Gameplay timing source, not GLB sample count | Numeric playback length/end behavior for both 11905 and 11906 | No source row; approved `UNVERIFIED` loop of 30 (`lockup-fallback`). |
| Lock-up variants | VPG contract plus reversal tables | Hold bits and variant selection for front/back/turnbuckle/apron cases | Only the existing numeric hooks and reversal module are available. |
| Release | Source-backed finishing pair or approved stand-in | Actor and receiver finishing playbacks with selection conditions | Approved 11907/11908 for plain front holds, started immediately; others report `lock-up release`. |
| Ordinary move playback | Selected move master and timing/placement records | Actor/receiver files, placement, end code and continuation policy | Front-table moves play from the lock-up in the preview (package D, 2026-11-23). Links to back grapples (slot 77) stop with `nextSlot`. |
| Reversal playback | Reversal variant source and defender eligibility | Explicit selected numeric slot/files; no fallback by filename or resemblance | Existing reversal hooks remain active in tests; unsupported variants stay gaps. |
| Continuation | Move record `endsInPin`/flags plus an explicit continuation selection | Selected actor/receiver continuation files only | Ground continuations are in the current boundary; standing continuations are not eagerly loaded. |

## Preflight rule for package D

Before creating the pair or changing either member to state 81/82, the
production path must verify, in this order:

1. Contact search returned an ordered candidate list, not missing geometry.
2. The selected target is available and eligible for the requested front
   lock-up.
3. Both lock-up playbacks have numeric timing and approved placement.
4. The selected move, reversal (when applicable), and continuation (when
   applicable) resolve to numeric files present in the selected clip library.
5. The release pair is available before any path that can break off.

Failure leaves the grab or lock-up intact, reports the owning gap once, and
does not partially create an engagement. No fixture selector or GLB sample
count may satisfy any of these checks in production.

## Evidence from package B

Package B delivered its evidence on 2026-11-23 in the
[grapple source packet](../animations/grapple-source-packet.md). The user
approved the recommended stand-ins below the same day
([settled decisions](IMPLEMENTATION-DECISIONS.md#1-settled-decisions)). They
satisfy this audit's preflight as approved `UNVERIFIED` stand-ins, not as
recovered source rules.

- 11905/11906 timing: no source row. Approved `UNVERIFIED` 30-update loop,
  no root motion. Handoff samples are measured.
- Placement: `[0, 0, 0.63]` m / 180°, from the 241 source-placed moves that
  start in the lock-up pose. Handoff magnitudes are heading-independent.
- Release: 11907/11908 (length 26, end code 1, end turn 0, root motion),
  started immediately from the current loop phase and marked `UNVERIFIED`.
  Its selection is evidence-based, not traced.
- Contacts: candidate pelvis 0.56–0.94 m ahead and within 0.3 m of the
  grabber's facing line, in ascending player index (mesh-calibrated).
- Positioning: linearly over six updates, the grabber turns to face the
  receiver while the receiver slides along the line between them into the
  placement.
- First slice: base in-ring front lock-up only. Other lock-up kinds and the
  back/turnbuckle/apron releases remain gaps.

