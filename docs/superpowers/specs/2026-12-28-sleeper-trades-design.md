# Project G: send and answer Sleeper trades from FF Helper

## Why

FF Helper already finds trades (Trade ideas), lets you hand-build and grade one ("Build or grade
a trade", the "Trade for him" sheet), and shows the offers you've received in Sleeper (through
the browser extension) with a grade. Acting on any of them still means rebuilding the trade by
hand in Sleeper. Project G removes that step: one click in FF Helper, a confirm, and the trade is
sent, accepted or declined in Sleeper.

## Goals

- **Send** a trade from FF Helper: from a Trade idea, from "Build or grade a trade", and from the
  "Trade for him" sheet. Players only.
- **Accept** or **decline** an offer you received, from the offers list on the Trades tab.
- Every action asks first, in FF Helper, naming the other team and both sides:
  "Send this trade to Tirth123? You give: A, B. You get: C." with Send / Cancel.
- After the click, say plainly what happened: "Sent to Tirth123", "Accepted", "Declined", or
  the exact reason it didn't work, with the existing "Propose in Sleeper" steps as a fallback.
- Counter an offer = build the counter in "Build or grade a trade" (the grader's counter idea is
  pre-filled) and send it; the original offer stays until you decline it.

## Non-goals

- Draft picks and FAAB in sent trades (later; the trade tools here are players-only today).
- Phones and browsers without the extension: they keep "Propose in Sleeper" (steps + message).
- Anything automatic: no trade is ever sent, accepted or declined without your click and confirm.
- Lineup changes, waiver claims, adds/drops (same mechanism could do them later; not now).
- Other platforms (project F).

## Anti-goals (a failure even if it "works")

- FF Helper's website, its servers or Firestore ever receiving or storing your Sleeper login.
- The extension storing your Sleeper login (in chrome.storage or anywhere outside the Sleeper
  tab's memory).
- Any page other than FF Helper being able to make the extension send or accept a trade.
- A trade going out that differs from what the confirm showed.
- Silent failure: the person must always know whether it happened.

## Constraints

- Sleeper's public API is read-only. Sending/accepting uses Sleeper's private GraphQL API
  (`https://sleeper.com/graphql`), the same one sleeper.com uses, with the signed-in user's
  token. It is undocumented: the exact mutation names and fields must be confirmed against the
  real site, and may change without notice.
- The extension already runs a script inside sleeper.com's page (`content-main.ts`) and one on
  FF Helper's pages (`app-bridge.ts`). Manifest V3, Chrome 111+.
- The extension is installed from a zip (`public/ffhelper-extension.zip`), so users must update
  it to get this; the app must detect an extension too old to send trades.
- Free: no new paid services. No backend needed.

## Approaches considered

- **A. Website → extension directly, in the same browser (chosen).** The FF Helper page asks the
  extension (via `app-bridge.ts` → background worker → the open Sleeper tab), which makes the
  request from inside the Sleeper page and reports back. Fast; nothing new in Firestore; only
  works where the extension is installed.
- **B. Through Firestore.** The app writes a "send this trade" request to the account; the
  extension picks it up. Would allow starting from a phone while the computer has Sleeper open,
  but is slower, needs new Firestore rules, and a stored request could go out late.
- **C. Extension keeps a copy of the Sleeper login** and calls Sleeper by itself. Works without a
  Sleeper tab but stores a key to the whole account. Rejected.

The user chose A, with one click in FF Helper plus a confirm (over "set it up and confirm in
Sleeper's own screen").

## How it works (decided)

1. **Button.** Where "Propose in Sleeper" appears today, a primary "Send in Sleeper" button is
   added when the extension is installed and new enough; offers get "Accept" and "Decline".
   Without the extension, today's buttons stay as they are.
2. **Confirm.** An FF Helper dialog shows the other team and exactly which players move each way.
3. **Request.** The page posts a trade request to `app-bridge.ts` (window.postMessage, same
   origin only). The bridge forwards it to the background worker, which accepts it only from FF
   Helper's own pages (`isAppPage`, same check as one-click connect).
4. **Sleeper tab.** The background worker finds an open sleeper.com tab (none → error "Open
   sleeper.com in this browser and sign in, then try again"). It sends the request to that tab;
   the page script makes the GraphQL request with the Sleeper page's own sign-in.
5. **Sign-in.** The page script reuses the authorization Sleeper's own page already sends on its
   GraphQL requests, kept only in the page's memory for that tab, never stored or posted to the
   extension/background/FF Helper. If it hasn't seen one yet: error "Reload your Sleeper tab".
6. **Result** goes back the same way. Success refreshes the Trades tab; errors show Sleeper's
   message in plain words plus the "Propose in Sleeper" fallback.
7. **Checks before sending:** both rosters still have those players (fresh rosters from Sleeper's
   public API); the league ID matches; at most one request in flight; requests older than 60 s
   are dropped.

## Privacy copy changes

`extension/PRIVACY.md`, the popup and the Browser extension page must stop saying the extension
"can't send, accept or change trades". New wording: it sends, accepts or declines a trade only
when you confirm it in FF Helper, from your open Sleeper tab, using that tab's sign-in, which it
never saves or sends anywhere else.

## Testing

- Unit tests (pure code): request validation and origin checks, building the GraphQL variables
  from a trade, mapping Sleeper's responses/errors to messages, the version check.
- The real mutation format can only be confirmed on sleeper.com in the user's browser. First live
  test: decline (or accept) a real pending offer, or send a trade the user is happy either way to
  see accepted. The builder should add a dev-only "dry run" that shows the request without sending.

## Left to the builder

- Exact GraphQL mutation text and variables (confirm against sleeper.com; record what Sleeper's
  own page sends when proposing/accepting, if available).
- How the page script obtains the authorization (from Sleeper's own request headers) within the
  rules above.
- UI placement details and wording, following the app's existing button styles.
- Extension version bump and the "update your extension" prompt.
