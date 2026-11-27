# Ordinary grapple contract audit

Status: **Package C closed 2026-11-27** (audit-only scope confirmed, `moveEnding`/`attackEnding` parity verified across all ending kinds, and narrow `ContinuationResolutionError` classification enforced). See [ordinary-grapple-source-packet.md](../animations/ordinary-grapple-source-packet.md) for Package B's Blender evidence packet and pending user approvals.

This is an implementation boundary, not an approval of missing gameplay rules.
The source-backed numeric identities below may be loaded or preflighted only
when a caller supplies the corresponding selector. The preview must continue
to report a named gap while any required selector is absent.

## Current numeric resources

| Resource | Numeric identity | Current status | Safe use now |
| --- | ---: | --- | --- |
| Weak grab attempt | 11892 | GLB identity verified; 22-update fallback clock and contact window 13–14 are approved `UNVERIFIED` stand-ins | Loaded by the strike clip boundary; may enter state 80 only |
| Strong grab attempt | 11893 | GLB identity verified; 34-update fallback clock and contact window 20–21 are approved `UNVERIFIED` stand-ins | Loaded by the strike clip boundary; may enter state 80 only |
| Base lock-up actor | 11905 | GLB identity verified; gameplay timing, loop/root-motion choice and placement are missing | Identity/preflight only; `clipDefinition` must reject it |
| Base lock-up receiver | 11906 | GLB identity verified; gameplay timing, loop/root-motion choice and placement are missing | Identity/preflight only; `clipDefinition` must reject it |
| Front lock-up moves | Slots 1, 2, 3, 4, 5, 10, 15, …, 60 | The explicit in-ring scope is the front lock-up table; slots 5–60 also have derived reversal variants | Resolve a selected slot, then preflight its two files and reversal policy |
| Back lock-up/counter scope | Slots 70, 73–80, 84–85, 159–162 | Audited numerically for links, continuations and giant substitutions; several receiver placements remain missing | Resolve selected rows only; do not treat placement gaps as loadable resources |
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
| Contact candidates | VPG grapple contract / Blueprint §5.2 | Ordered `GrabContact[]`; each candidate needs target eligibility plus joint, radius and reach definitions | `null` means missing geometry; `[]` means a completed search with no contact. The preview supplies `null`. |
| Candidate order | VPG grapple contract | Stable order before `Grapples` chooses the first valid contact | Not supplied by renderer or GLB resemblance. |
| Front lock-up setup | Source packet for 11905/11906 or explicit approval | Actor/receiver playbacks, loop and root-motion flags, paired placement, and six positioning updates | `Grapples` reports `lock-up setup`; no production selector exists. |
| Lock-up timing | Gameplay timing source, not GLB sample count | Numeric playback length/end behavior for both 11905 and 11906 | Missing. `clipDefinition(11905/11906)` intentionally throws. |
| Lock-up variants | VPG contract plus reversal tables | Hold bits and variant selection for front/back/turnbuckle/apron cases | Only the existing numeric hooks and reversal module are available. |
| Release | Source-backed finishing pair or approved stand-in | Actor and receiver finishing playbacks with selection conditions | `Grapples` reports `lock-up release`; preview supplies `null`. |
| Ordinary move playback | Selected move master and timing/placement records | Actor/receiver files, placement, end code and continuation policy | Numeric moveset resolution exists; no ordinary standing-grapple preload or production path is enabled. |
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

## Evidence still needed from package B

- Paired 11905/11906 gameplay timing and exact handoff samples.
- Placement and root-motion decisions at multiple headings.
- A source-backed or explicitly approved release pair.
- Contact joints/radii/reach and candidate ordering policy.
- Which front-lock-up variants are in the first supported in-ring slice.

