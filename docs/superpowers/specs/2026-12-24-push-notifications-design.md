# Real push notifications (project B)

Date: 2026-12-24 · Approach A (chosen by the user)

## Intent

People open FF Helper from the GitHub Pages link
(https://nityagehlot.github.io/Fantasy-Football-Helper/), in a browser. Two alerts should reach
them even when the FF Helper tab is closed and their computer's backend isn't running:

1. **Lineup check** about 90 minutes before each kickoff (when inactive lists come out): "Make 2
   swaps for +6.4 projected points" (or "Kenneth Walker is out"), tap → the lineup check.
2. **Trade ideas**: when the trade agent finds a new good trade for their team, tap → Trades tab.

Today both only happen while the app is open (`app/services/pushNotifications.ts` schedules
locally; the trade agent scans only while the app runs).

## Goals

- Browser push (Web Push) that arrives with the tab closed: Chrome, Edge, Firefox on computers
  and Android; iPhone/iPad Safari when FF Helper is added to the home screen (Apple's rule).
- Lineup reminder lands 80-100 minutes before each kickoff window, once per window per team.
- Trade-idea pushes only for ideas the person hasn't been sent before; at most one push per run;
  none after the league's trade deadline.
- People choose which alerts they get (both on by default once they allow notifications) and can
  turn push off.
- Free: GitHub Actions (public repo: free minutes), Firestore (free tier), Web Push (no fees),
  cron-job.org (free).

## Non-goals

- Native phone app push (Expo push / app stores).
- Email or SMS. Chat-message notifications (project C will reuse this pipeline).
- Hosting the backend (project E). The sender runs on GitHub, not on the user's computer.

## Anti-goals

- Spamming: repeated pushes for the same idea or the same kickoff, pushes at 3am, pushes with no
  action to take (lineup already optimal and nobody hurt).
- Leaking data: push subscriptions and league info stay in Firestore under the person's account;
  secrets only in GitHub/Firebase secrets; nothing personal in logs.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | GitHub Actions job, started on time by cron-job.org, reads Firestore, sends Web Push | Free, on time, reuses the backend's TypeScript code; one-time setup of secrets and a token |
| B | Firebase Cloud Functions on a schedule | Needs Firebase's pay-as-you-go plan (card on file) |
| C | Free always-on server with its own cron | Free tiers sleep and miss the window |

GitHub's own `schedule:` trigger is not reliable for timing (the news job set to every 2 hours
ran about every 9), so an outside cron service starts the job.

## Design

### 1. In the app (web): subscribe

- `public/sw.js` service worker: shows the push (title, body, icon = logo) and on click focuses
  or opens the app at a link carrying what to open (`?open=lineup-check` / `?open=trades`).
- On the web, when the person turns notifications on (existing permission flow), register the
  service worker, subscribe with the VAPID public key (`EXPO_PUBLIC_VAPID_PUBLIC_KEY`), and save the
  subscription to Firestore `users/{uid}/pushSubscriptions/{id}` (`{ endpoint, keys, createdAt,
  userAgent }`; id = hash of the endpoint).
- A "Phone and desktop alerts" section in the notification settings: toggles for *Lineup check
  before kickoff* and *New trade ideas*, saved as `users/{uid}.pushPrefs = { lineupCheck: true,
  tradeIdeas: true }`, plus a note for iPhone users to add FF Helper to the home screen first.
- On load, the app reads `?open=` and opens the lineup check or the Trades tab.
- Signed-out users can't get push (subscriptions belong to an account).

### 2. The sender: `scripts/push/send.ts` (runs in GitHub Actions)

- Reads with the Firebase Admin SDK (service account secret) every user who has
  `pushSubscriptions`, their `pushPrefs`, and their leagues with a team set
  (`users/{uid}/leagues/{leagueId}.favoriteTeamOwnerId`, already written by the app).
- **Mode `lineup`:** for each league/team, call the backend's existing `getLineupCheck(leagueId,
  undefined, ownerId)` (same code the app uses). If a kickoff window starts in 80-100 minutes and
  there's something to do (swaps with gain, or a starter out/doubtful), send one push. Remember it
  in `users/{uid}/pushState/lineup-{leagueId}-{kickoff}` so the next run doesn't repeat it.
- **Mode `trades`:** for each league/team, if `tradeDeadline(...)` is open, run the same trade
  ideas the `/trade-ideas` route builds; take ideas not in `users/{uid}/pushState/trades-{leagueId}`
  (stored as idea fingerprints, give+get player ids), send one push for the best new one ("New
  trade idea in goongent: your X for their Y, +3.1 pts/wk"), and save the fingerprints.
- Quiet hours: no trade pushes between 10pm and 8am US Eastern.
- Sends with the `web-push` library (VAPID keys from secrets). A 404/410 reply means the
  subscription is gone: delete it.
- Logs only counts ("lineup: 12 teams checked, 3 pushes sent, 1 expired subscription removed").

### 3. Scheduling

- `.github/workflows/push-notifications.yml`: `workflow_dispatch` with input `mode`
  (`lineup` | `trades`), plus a slow `schedule:` backup (trades every 6 hours).
- cron-job.org calls GitHub's "run workflow" API:
  - `mode=lineup` every 15 minutes on game days (Thu, Sat, Sun, Mon; US Eastern 10:00-22:00,
    plus Saturday late-season windows). The job itself decides whether a kickoff is 80-100
    minutes away, so the cron schedule never needs editing.
  - `mode=trades` every 6 hours.
- One-time setup for the user (written up in `docs/push-setup.md`): generate VAPID keys (a
  one-line command), add GitHub secrets `FIREBASE_SERVICE_ACCOUNT`, `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`; create a fine-grained GitHub token limited to this repo with "Actions:
  read and write" and paste it into two cron-job.org jobs; add the VAPID public key to the Pages
  build.

### 4. Firestore rules

Add owner read/write for `users/{uid}/pushSubscriptions/{id}` and owner read for
`users/{uid}/pushState/{id}` (written only by the Admin SDK); `pushPrefs` sits on the user
document, already owner-writable. Rules tests extended accordingly.

## Calls made after the builder check (author's calls, check these)

- **Untouchable players are respected.** The list moves from the browser (AsyncStorage
  `ffh_trade_untouchable_v1:{leagueId}:{rosterId}`) to the league document in Firestore
  (`users/{uid}/leagues/{leagueId}.untouchable`), copied over automatically the first time the app
  loads it, so the sender never suggests trading a player the person locked.
- **No double alerts.** For people subscribed to push on the web, the app stops showing its own
  browser pop-ups for the lineup check and trade ideas (push replaces them); the in-app
  notification list keeps working as today. Phone builds and unsubscribed users are unchanged.
- **Only this season's leagues.** The sender skips leagues whose Sleeper season isn't the current
  NFL season or whose status is complete, so old leagues with a team set never trigger pushes.

## Testing

- Unit: kickoff-window selection (80-100 min, multiple windows, already-sent), "something to do"
  rule, trade-idea fingerprints / new-idea selection, quiet hours, deadline gating, expired-
  subscription cleanup (send function injected), `?open=` handling.
- Rules tests for the new paths.
- End-to-end in a browser (Playwright): service worker registers, a push sent with a test VAPID
  key is shown and clicking it opens the right screen.
- Real check by the user: run the workflow manually with `mode=trades` after setup.

## Left to the builder

File layout under `scripts/push/`, exact copy of push texts, settings UI styling, how the
service worker is added to the Expo web build, fingerprint format.
