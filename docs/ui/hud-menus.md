# HUD menus

Production Singles and Match Dev Tool use the shared HUD dialog frame for
pause, loading, results, recovery, and confirmations. Match Setup and Settings
use the [Configuration Menus kit](configuration-menus.md).

| Frame | Where it appears |
| --- | --- |
| `pause` | Match pause decks with a controller badge. P1 can resume, change camera or audio settings, or select an exit. Match Dev also exposes opponent control, diagnostics, and reset. |
| `hud` | Loading, result, recovery, and confirmation dialogs. Main Menu and Controls reuse this frame for prompts. |

The frame provides the SVG caps and scrollable content area. The host owns
titles, buttons, focus, input routing, and when the match clock resumes.
Binary prompts use the shared boolean dialog with the current selection and
a cancel route. Keep match counts and participant Spirit indicators in the
in-match HUD. [Dialog frame](../../src/ui/combat/MatchHudDialogFrame.vue) ·
[Boolean dialog](../../src/ui/combat/MatchHudBooleanDialog.vue) ·
[Spirit Meter HUD](spirit-meter-hud.md)

Design artwork is in [Pause menu SVG](pause-menu.svg) and
[HUD menu SVG](hud-menus.svg). The production and development browser suites
cover pause, rejoin, match results, and focus restoration.
[Production Singles tests](../../tests/browser/singles-match.spec.ts) ·
[Match Dev tests](../../tests/browser-combat/match-dev-tool.spec.ts)
