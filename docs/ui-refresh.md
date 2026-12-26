# UI refresh (preview)

A calmer, more finished look for FF Helper. It lives on its own branch and is published next to the live app so it can be reviewed before anything changes for users.

- Preview: https://nityagehlot.github.io/Fantasy-Football-Helper/preview/
- Live app (unchanged): https://nityagehlot.github.io/Fantasy-Football-Helper/

## What changed

**Icons.** Every icon now comes from one thin-line set (Feather) with the same 2px stroke, through `app/components/Icon.tsx`. Screens still ask for Ionicons names; `app/components/iconMap.ts` maps each to its Feather match. A test fails if a new icon has no match or a file imports Ionicons directly.

**Colour.** Each Home section has its own small tinted icon (amber news, rose favorites, green trending, violet compare), news cards without a picture take their category's colour, and the matchup card is tinted violet. One accent, the violet from the logo (`#5140e0` light, `#9d93ff` dark), on cool neutral greys. Green and red are kept for meaning only: win odds, good and bad news, injuries. Position badges are soft tints with text in the same hue (`PosBadge`); a test checks their contrast in both themes.

**Type.** Sentence case everywhere: no all-caps labels, no tracked-out letter spacing. Scores and projections use tabular numbers so columns line up, and the score is the largest text on the Fantasy screen.

**Layout.** On a wide screen the bottom tab bar becomes a side rail and the dashboards use the room: Home splits into news and favorites on the left, Compare and Trending on the right; Fantasy puts the team picker, scoreboard and advice in a left panel that stays in view, with the roster on the right. Chat and reading screens stay narrow (860px) so lines don't run on. On a laptop, Home, Fantasy and Messages fill the window and each column scrolls by itself. On Home, Compare players sits at the top left and the news row has arrow buttons. On Fantasy, every team shows at once and League activity is in the left panel. Messages uses a split view: the open chat on the left, the chat list on the right. The sidebar button at the top left hides or shows the rail; the arrows at the bottom of the rail shrink it to icons. Both choices are remembered on this browser. News arrows sit at the end of the filter row, never on top of the cards. Headers are left-aligned, with three round icon buttons (Help, Notifications, Settings) and the profile photo.

**Pop-ups.** Every sheet and dialog shares one surface (`popupSurface` in `app/theme.ts`): 20px corners, a hairline border, one deep shadow, a title, and a close button in the same place. The Help pop-up lost its wall of topics; its suggested questions are quiet rows.

**Less on screen.**
- The Fantasy screen shows the live scoreboard *or* the result box, never both.
- The Assistant toolbar is one row, with replies as plain text instead of bubbles.
- The player page's "Compare" button is now a secondary button.

**Empty states.** Trades and Messages explain what's missing and give one button ("Go to Fantasy") to fix it (`EmptyState`).

**Sign-in.** Same layout, retuned to the new greys and violet.

## Checked

- **Tests and typecheck:** 275 tests pass, plus new tests for icons and badge contrast; typecheck is clean.
- **Navigation:** a browser script clicks through 20 steps at phone width (430px) and desktop width (1400px), with no page errors:
  - every tab;
  - the Roster/Matchup toggle;
  - a player page and back;
  - the league switcher;
  - the Settings menu and each of its items (Leagues, Browser extension, Dark);
  - Compare players and back;
  - Help, and the tour.

## Not changed

- What the app does: features, data and AI answers are all the same.
- Push notifications are switched off in the preview build only, so a test subscription can't get mixed up with the live app's.

## How it's published

`.github/workflows/deploy-pages.yml` on main builds the live app from main, as before. It then also builds the branch named in `PREVIEW_BRANCH` into `/preview/`. That step is marked `continue-on-error`, so a broken preview can never block the live deploy. With the preview flag on, the build shows a thin bar linking back to the live app.

## Adopt or drop

- **Adopt:** merge `claude/ui-refresh-preview-1798106214` into main, then delete the "Build design preview" step from the workflow.
- **Drop:** delete the "Build design preview" step. The next deploy removes `/preview/`.
