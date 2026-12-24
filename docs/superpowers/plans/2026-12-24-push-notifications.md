# Push Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Browser push for the lineup check (80-100 min before kickoff) and new trade ideas, delivered with the tab closed, sent by a GitHub Actions job started on time by cron-job.org.

**Architecture:** Pure decision modules (`app/backend/push/*`) decide what to send; a sender script (`scripts/push/send.ts`) loads users from Firestore with the Admin SDK, runs the existing lineup-check / trade-idea code, and sends with `web-push`. The web app registers a service worker, saves its push subscription and preferences to Firestore, and opens the right screen from `?open=`.

**Tech Stack:** TypeScript (node:test via ts-node), firebase-admin, web-push, Expo web, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-24-push-notifications-design.md`

## Global Constraints

- Lineup push window: kickoff 80-100 minutes away; once per `(user, league, kickoff)`; only when there is something to do (swaps with total gain > 0, or a starter out/doubtful).
- Trade push: only ideas not sent before (fingerprint = sorted give ids + `>` + sorted get ids); at most one push per user per run; none when `tradeDeadline(...).open === false`; none between 22:00 and 08:00 America/New_York.
- Untouchable players respected (stored at `users/{uid}/leagues/{leagueId}.untouchable: string[]`).
- Only leagues whose Sleeper `season` equals the current NFL season and `status !== 'complete'`.
- 404/410 from a push endpoint → delete that subscription.
- Logs: counts only, never endpoints, uids or names.
- Secrets: `FIREBASE_SERVICE_ACCOUNT` (JSON), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, VAPID subject `mailto:` from secret `VAPID_SUBJECT`.
- App env: `EXPO_PUBLIC_VAPID_PUBLIC_KEY` (Pages build passes it from the secret).
- Web subscribers get no local browser pop-ups for lineup checks and trade ideas; in-app list unchanged.

## Review Focus

1. A user with push on in two browsers → both get the push; one expired endpoint doesn't stop the other.
2. Two kickoff windows within 100 minutes of a run (e.g. 1:00 and 4:05 on the same Sunday) → only the window 80-100 minutes away is pushed; the later one waits for its own run.
3. Sleeper or nfl-data fails for one league → that league is skipped and logged as a count; other users still get pushes.
4. Firestore service account missing or bad in the workflow → job fails with a clear message, sends nothing.
5. `?open=trades` on a signed-out visit → no crash; sign-in shows, then nothing is forced open.

---

### Task 1: Decision logic (pure)

**Files:** Create `app/backend/push/decide.ts`; Test `tests/backend/push.test.ts`

**Interfaces — Produces:**
- `kickoffDue(kickoffs: string[], now: number, sent: Set<string>): string | null` → the earliest ISO kickoff 80-100 min away not in `sent`.
- `lineupNeedsAction(check: { swaps: { gain: number }[]; alerts?: { kind: string }[] }): boolean` → swaps total gain > 0, or an alert kind in `out`, `doubtful`, `bye`, `empty`.
- `ideaFingerprint(idea: { give: { id: string }[]; get: { id: string }[] }): string`
- `newBestIdea<T extends {...}>(ideas: T[], sent: Set<string>): T | null` → first idea (already ranked) whose fingerprint isn't sent.
- `inQuietHours(now: number): boolean` → 22:00-08:00 America/New_York.
- `lineupPushText(leagueName, swaps, gain, outName?)` and `tradePushText(leagueName, idea)` → `{ title, body }`.

- [ ] Step 1: tests — now=12:00Z with kickoffs 13:30Z (90m), 14:00Z (120m) → `kickoffDue` = 13:30Z; same with 13:30Z in `sent` → null; 13:15Z (75m) → null; `lineupNeedsAction({swaps:[]})` false, `{swaps:[{gain:2}]}` true, `{swaps:[], alerts:[{kind:'out'}]}` true; fingerprint order-independent (`give [b,a]` == `give [a,b]`); `newBestIdea` skips sent; `inQuietHours` at 03:00 America/New_York true, 12:00 false (use a winter date to avoid DST ambiguity and one summer date); text: `lineupPushText('goongent', 2, 6.4)` → `{ title: 'Lineup check · goongent', body: 'Make 2 swaps for +6.4 projected points before kickoff.' }`.
- [ ] Step 2: `npm test` → FAIL (module missing). Step 3: implement. Step 4: PASS.

### Task 2: Sender with injected I/O

**Files:** Create `app/backend/push/sender.ts`; Test `tests/backend/push.test.ts`

**Interfaces — Consumes:** Task 1. **Produces:**
- `type PushTarget = { uid: string; prefs: { lineupCheck: boolean; tradeIdeas: boolean }; subscriptions: { id: string; endpoint: string; keys: { p256dh: string; auth: string } }[]; leagues: { leagueId: string; ownerId: string; untouchable: string[] }[] }`
- `type SenderDeps = { lineupCheck(leagueId, ownerId): Promise<{ leagueName; swaps; alerts; kickoffs }>; tradeIdeas(leagueId, ownerId, untouchable): Promise<{ leagueName; open: boolean; ideas }>; leagueCurrent(leagueId): Promise<boolean>; getState(uid, key): Promise<string[]>; setState(uid, key, values: string[]): Promise<void>; send(sub, payload): Promise<'ok' | 'gone' | 'error'>; removeSubscription(uid, id): Promise<void>; now(): number }`
- `runPush(mode: 'lineup' | 'trades', targets: PushTarget[], deps: SenderDeps): Promise<{ checked: number; sent: number; removed: number; failed: number }>`
- Payload: `{ title, body, url }` with `url` = `?open=lineup-check&league=<id>` or `?open=trades&league=<id>`.
- State keys: `lineup-<leagueId>` (sent kickoffs), `trades-<leagueId>` (sent fingerprints, keep newest 200).

- [ ] Step 1: tests with fake deps — lineup push sent to both subscriptions of a user (Review Focus 1), one returns `gone` → `removeSubscription` called, `removed: 1`, other still `sent`; second run with same state → nothing sent; prefs `lineupCheck:false` → skipped; trades: deadline closed → none; quiet hours → none; new idea → one push and fingerprints saved; `lineupCheck` throws for league A → league B still pushed and `failed: 1` (Review Focus 3); `leagueCurrent` false → skipped.
- [ ] Steps 2-4: FAIL → implement → PASS.

### Task 3: Firestore loader + script + workflow

**Files:** Create `scripts/push/send.ts`, `.github/workflows/push-notifications.yml`, `docs/push-setup.md`; Modify `package.json` (deps `firebase-admin`, `web-push`; devDep `@types/web-push`; script `"push:send": "ts-node --transpile-only scripts/push/send.ts"`)

- [ ] Step 1: `send.ts`: reads `MODE` (`lineup`|`trades`), parses `FIREBASE_SERVICE_ACCOUNT` (missing/invalid → `console.error('FIREBASE_SERVICE_ACCOUNT secret is missing or not valid JSON')` and exit 1, Review Focus 4); loads targets (users with ≥1 doc in `pushSubscriptions`; prefs default both true; leagues with `favoriteTeamOwnerId`); wires deps to `getLineupCheck`, the `/trade-ideas` logic extracted into `app/backend/services/tradeIdeasFor.ts` (`tradeIdeasFor(leagueId, ownerId, untouchable)`, also used by the route), `getLeague` + `getNflState` for `leagueCurrent`, Firestore `users/{uid}/pushState/{key}` for state, `web-push` for `send` (404/410 → `'gone'`); prints `runPush` counts.
- [ ] Step 2: workflow: `workflow_dispatch` input `mode` (choice lineup/trades), `schedule` `17 */6 * * *` running trades as a backup; Node 22, `npm ci`, `npm run push:send` with env from secrets.
- [ ] Step 3: `docs/push-setup.md`: generate VAPID keys (`npx web-push generate-vapid-keys`), add the 4 secrets, Firebase service account JSON (Project settings → Service accounts → Generate new private key), fine-grained token (this repo, Actions: read and write), two cron-job.org jobs with exact URL `https://api.github.com/repos/NityaGehlot/Fantasy-Football-Helper/actions/workflows/push-notifications.yml/dispatches`, method POST, headers `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, body `{"ref":"main","inputs":{"mode":"lineup"}}` every 15 min Thu/Sat/Sun/Mon 10:00-22:00 America/New_York, and `{"ref":"main","inputs":{"mode":"trades"}}` every 6 hours.
- [ ] Step 4: route `/trade-ideas` uses `tradeIdeasFor`; `npm test` + typecheck pass; `MODE=trades npm run push:send` without the secret exits 1 with the message.

### Task 4: Firestore rules + untouchables in Firestore

**Files:** Modify `firestore.rules`, `tests-rules/rules.test.cjs`, `app/services/tradeAgent.ts`, `app/services/userService.ts`

- [ ] Step 1: rules tests — owner can create/delete `users/{uid}/pushSubscriptions/x`, others can't; owner can read but not write `pushState`; owner can set `untouchable` on own league doc.
- [ ] Step 2: rules: `pushSubscriptions` owner read/write; `pushState` owner read only.
- [ ] Step 3: `loadUntouchables` reads `users/{uid}/leagues/{leagueId}.untouchable` first, falls back to AsyncStorage and copies it up once; `saveUntouchables` writes both. Signed-out: AsyncStorage only.
- [ ] Step 4: rules tests via emulator pass; `npm test` pass.

### Task 5: Web app — service worker, subscribe, preferences, `?open=`

**Files:** Create `public/sw.js`, `app/services/webPush.ts`; Modify `app/context/NotificationContext.tsx`, the notification settings UI (where `setPushEnabled` is toggled), `App.tsx` or `AppNavigator.tsx` (read `?open=`), `.github/workflows/deploy-pages.yml` (`EXPO_PUBLIC_VAPID_PUBLIC_KEY: ${{ secrets.VAPID_PUBLIC_KEY }}`); Test `tests/webPush.test.ts`

**Interfaces — Produces:**
- pure `subscriptionId(endpoint: string): string` (stable short hash), `openTarget(search: string): { screen: 'lineup-check' | 'trades'; leagueId?: string } | null`
- `enableWebPush(uid: string): Promise<'subscribed' | 'unsupported' | 'denied' | 'no-key'>`, `disableWebPush(uid: string): Promise<void>`, `savePushPrefs(uid, prefs)`, `loadPushPrefs(uid)`

- [ ] Step 1: tests — `subscriptionId` same endpoint → same id, different → different; `openTarget('?open=trades&league=1')` → `{screen:'trades', leagueId:'1'}`; `openTarget('')` → null; `openTarget('?open=nope')` → null.
- [ ] Step 2-4: FAIL → implement → PASS.
- [ ] Step 5: `sw.js`: `push` → `showNotification(title, { body, icon: base + '/push-icon.png' (copy assets/brand/ext-128.png to public/push-icon.png), data: { url } })`; `notificationclick` → focus an open client and navigate, else `clients.openWindow(base + url)`. Register at `${EXPO_BASE_URL}/sw.js` with scope `${EXPO_BASE_URL}/`.
- [ ] Step 6: turning notifications on (web, signed in) also calls `enableWebPush`; off calls `disableWebPush`; when subscribed, NotificationContext skips `showNow`/`scheduleAt` for lineup checks and trade ideas. Settings shows the two toggles and the iPhone home-screen note.
- [ ] Step 7: `?open=` handled after sign-in only (Review Focus 5): lineup-check → Fantasy tab with the lineup check; trades → Trades tab.

### Task 6: End-to-end + reviews + push

- [ ] Playwright: serve a build, register the service worker, deliver a test push (generated VAPID keys, local `web-push` send to the subscription) and check a notification is shown and its click opens `?open=trades`; if headless Chromium can't receive push, test the worker's `push`/`notificationclick` handlers by dispatching synthetic events and record that limit.
- [ ] security-review and code-review; fix important findings test-first.
- [ ] verification-before-completion: `npm test`, typecheck, rules tests, e2e.
- [ ] Commit and push to `main` only when the user asks.
