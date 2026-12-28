# Project G: Send and Answer Sleeper Trades Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One click (plus a confirm) in FF Helper sends a trade, or accepts or declines an offer, in Sleeper through the browser extension.

**Architecture:** The web app posts a validated trade request to the extension's `app-bridge.ts`. The background worker accepts it only from FF Helper pages, finds an open sleeper.com tab and hands it to `content-relay.ts`, which passes it into the page script (`content-main.ts`). The page script makes Sleeper's GraphQL request with the authorization Sleeper's own page uses, kept in that tab's memory only. The result travels back the same way. All rules live in one pure module shared by the extension and the app.

**Tech Stack:** TypeScript, Chrome MV3 extension (esbuild via `npm run build:extension`), Expo/React Native web, node:test (`npm test`), `npm run typecheck`.

**Spec:** `docs/superpowers/specs/2026-12-28-sleeper-trades-design.md`

## Global Constraints

- Nothing is sent, accepted or declined without a click and a confirm naming the other team and both sides: "Send this trade to {team}? You give: {names}. You get: {names}."
- The Sleeper authorization never leaves the sleeper.com page's memory: not in chrome.storage, not posted to relay/background/app, not in Firestore.
- Only FF Helper pages (`isAppPage` in `extension/src/messages.ts`) can start an action.
- Players only (no draft picks, no FAAB). At most one action in flight. Requests older than 60 s are dropped.
- Extension version becomes `1.1.0`. The app shows trade buttons only when `data-ffh-extension` is ≥ `1.1.0`; otherwise today's "Propose in Sleeper" stays.
- Every outcome is shown: "Sent to {team}", "Accepted", "Declined", or the reason plus the "Propose in Sleeper" steps.
- Free; no backend; no new Firestore rules.

## Review Focus

1. Player IDs that aren't numbers (team defenses such as `"KC"`) must be accepted in give/get (Task 1 test).
2. The roster changed since the idea was made (a player was dropped or traded): block the send with a plain message (Task 3 test).
3. No Sleeper tab open, or the tab hasn't made a signed-in request yet: specific, actionable error, never a hang (Tasks 1–2 tests: `signed_out` / `no_sleeper_tab`, 20 s timeout).
4. A second click while one is in flight: refused with "busy", not sent twice (Task 2 test).
5. Sleeper's GraphQL returns `errors` with HTTP 200: treated as failure with Sleeper's message (Task 1 test).

---

### Task 1: Shared trade-action rules (pure)

**Files:**
- Create: `extension/src/tradeActions.ts`
- Test: `tests/extension/tradeActions.test.ts`

**Interfaces:**
- Produces:
  - `TRADE_REQ_TAG = 'ffh-trade-v1'`, `TRADE_RESULT_TAG = 'ffh-trade-result-v1'`, `TRADE_EXEC_TAG = 'ffh-trade-exec-v1'`, `TRADE_EXEC_RESULT_TAG = 'ffh-trade-exec-result-v1'`, `MIN_TRADE_VERSION = '1.1.0'`, `SLEEPER_GRAPHQL = 'https://sleeper.com/graphql'`
  - `type TradeAction = { kind: 'propose'; requestId: string; leagueId: string; myRosterId: number; partnerRosterId: number; give: string[]; get: string[]; createdAt: number } | { kind: 'accept' | 'reject'; requestId: string; leagueId: string; transactionId: string; leg: number; createdAt: number }`
  - `type TradeError = 'invalid' | 'expired' | 'busy' | 'no_sleeper_tab' | 'signed_out' | 'sleeper_error' | 'network' | 'timeout' | 'dry_run' | 'old_extension' | 'no_extension' | 'roster_changed'`
  - `type TradeResult = { ok: true; transactionId?: string } | { ok: false; error: TradeError; message?: string }`
  - `isTradeAction(data: unknown, now: number): data is TradeAction`
  - `graphqlRequest(a: TradeAction, ops?: Partial<Record<TradeAction['kind'], string>>): { operationName: string; query: string; variables: Record<string, unknown> }`
  - `authFromFetchArgs(input: unknown, init?: unknown): string | null`
  - `resultFromSleeper(status: number, json: unknown, kind: TradeAction['kind']): TradeResult`
  - `versionAtLeast(v: string | null | undefined, min: string): boolean`
  - `tradeResultText(r: TradeResult, kind: TradeAction['kind'], partner: string): string`

- [ ] **Step 1: Write the failing tests**

```ts
const now = 1_800_000_000_000;
const propose = { kind: 'propose', requestId: 'r1', leagueId: '1373341326396907520', myRosterId: 1, partnerRosterId: 2, give: ['4046', 'KC'], get: ['9509'], createdAt: now };
const accept = { kind: 'accept', requestId: 'r2', leagueId: '1373341326396907520', transactionId: '1180000000000000000', leg: 16, createdAt: now };

test('valid actions pass; team-defense ids are allowed', () => {
  assert.equal(isTradeAction(propose, now), true);
  assert.equal(isTradeAction(accept, now + 59_000), true);
});
test('bad or stale actions are refused', () => {
  assert.equal(isTradeAction({ ...propose, createdAt: now - 61_000 }, now), false);      // older than 60 s
  assert.equal(isTradeAction({ ...propose, give: [] , get: [] }, now), false);           // empty trade
  assert.equal(isTradeAction({ ...propose, get: ['4046'] }, now), false);                // same player both sides
  assert.equal(isTradeAction({ ...propose, partnerRosterId: 1 }, now), false);           // trading with yourself
  assert.equal(isTradeAction({ ...propose, leagueId: 'abc' }, now), false);
  assert.equal(isTradeAction({ ...propose, give: Array(11).fill('1') }, now), false);    // max 10 per side
  assert.equal(isTradeAction({ ...accept, transactionId: '' }, now), false);
  assert.equal(isTradeAction('x', now), false);
});
test('propose variables: each player is added to the receiver and dropped by the sender', () => {
  const g = graphqlRequest(propose as any);
  assert.equal(g.operationName, 'propose_trade');
  assert.deepEqual(g.variables, {
    league_id: '1373341326396907520',
    k_adds: ['4046', 'KC', '9509'], v_adds: [2, 2, 1],
    k_drops: ['4046', 'KC', '9509'], v_drops: [1, 1, 2],
    draft_picks: [], waiver_budget: [],
  });
});
test('accept/reject variables, and a query Sleeper itself sent is preferred', () => {
  assert.deepEqual(graphqlRequest(accept as any).variables, { league_id: accept.leagueId, transaction_id: accept.transactionId, leg: 16 });
  assert.equal(graphqlRequest({ ...accept, kind: 'reject' } as any).operationName, 'reject_trade');
  assert.equal(graphqlRequest(accept as any, { accept: 'mutation accept_trade(...) { x }' }).query, 'mutation accept_trade(...) { x }');
});
test('the authorization is read from Sleeper\'s own fetch arguments in any header form', () => {
  assert.equal(authFromFetchArgs('https://sleeper.com/graphql', { headers: { Authorization: 'tok' } }), 'tok');
  assert.equal(authFromFetchArgs('https://sleeper.com/graphql', { headers: [['authorization', 'tok']] }), 'tok');
  assert.equal(authFromFetchArgs('https://sleeper.com/graphql', { headers: new Headers({ authorization: 'tok' }) }), 'tok');
  assert.equal(authFromFetchArgs('https://example.com/graphql', { headers: { Authorization: 'tok' } }), null);
  assert.equal(authFromFetchArgs('https://sleeper.com/graphql', {}), null);
});
test('Sleeper responses become results; GraphQL errors at HTTP 200 are failures', () => {
  assert.deepEqual(resultFromSleeper(200, { data: { propose_trade: { transaction_id: '9' } } }, 'propose'), { ok: true, transactionId: '9' });
  assert.deepEqual(resultFromSleeper(200, { errors: [{ message: 'Player not on roster' }] }, 'propose'), { ok: false, error: 'sleeper_error', message: 'Player not on roster' });
  assert.equal((resultFromSleeper(401, {}, 'accept') as any).error, 'signed_out');
  assert.equal((resultFromSleeper(500, null, 'accept') as any).error, 'network');
});
test('versions and messages', () => {
  assert.equal(versionAtLeast('1.1.0', MIN_TRADE_VERSION), true);
  assert.equal(versionAtLeast('1.10.0', '1.9.0'), true);
  assert.equal(versionAtLeast('1.0.0', MIN_TRADE_VERSION), false);
  assert.equal(versionAtLeast(null, MIN_TRADE_VERSION), false);
  assert.equal(tradeResultText({ ok: true }, 'propose', 'Tirth123'), 'Sent to Tirth123');
  assert.equal(tradeResultText({ ok: true }, 'accept', 'Tirth123'), 'Accepted');
  assert.equal(tradeResultText({ ok: true }, 'reject', 'Tirth123'), 'Declined');
  assert.match(tradeResultText({ ok: false, error: 'no_sleeper_tab' }, 'propose', 'X'), /Open sleeper\.com in this browser and sign in/);
  assert.match(tradeResultText({ ok: false, error: 'signed_out' }, 'propose', 'X'), /Reload your Sleeper tab/);
  assert.match(tradeResultText({ ok: false, error: 'sleeper_error', message: 'Trade deadline passed' }, 'propose', 'X'), /Trade deadline passed/);
});
```

- [ ] **Step 2: Run** `node --require ts-node/register --test tests/extension/tradeActions.test.ts` — Expected: FAIL (module not found).

- [ ] **Step 3: Implement `extension/src/tradeActions.ts`**
  - Ids: `leagueId`/`transactionId` match `/^\d{5,25}$/`; player ids match `/^[A-Za-z0-9]{1,10}$/`; roster ids integers 1–40; `requestId` 1–64 chars; `leg` 1–25.
  - Default mutations (unconfirmed until Task 6): `propose_trade($league_id: Snowflake!, $k_adds: [String], $v_adds: [Int], $k_drops: [String], $v_drops: [Int], $draft_picks: [String], $waiver_budget: [String])`, `accept_trade($league_id: Snowflake!, $transaction_id: Snowflake!, $leg: Int!)`, `reject_trade(...)` with the same arguments as accept; each selects `{ transaction_id status }`.
  - `authFromFetchArgs`: URL from a string, `URL` or `Request`-like `{url}`; host must be `sleeper.com` or `*.sleeper.com` (or `sleeper.app`); headers from plain object (case-insensitive), array of pairs, `Headers`-like `.get`, or `input.headers` when `input` is a Request.
  - Error text (exact): `no_sleeper_tab` "Open sleeper.com in this browser and sign in, then try again."; `signed_out` "Reload your Sleeper tab (and sign in), then try again."; `busy` "Another trade action is still running. Wait a moment."; `timeout` "Sleeper didn't answer in time. Check your Sleeper tab before trying again."; `old_extension` "Update the FF Helper extension to send trades from here."; `roster_changed` uses `message`; `sleeper_error` "Sleeper said: {message}"; others "Couldn't reach Sleeper. Try again."; `dry_run` "Dry run: nothing was sent.".

- [ ] **Step 4: Run** the test — Expected: PASS.

- [ ] **Step 5: Commit** `git add extension/src/tradeActions.ts tests/extension/tradeActions.test.ts && git commit -m "Trade actions: shared rules for sending/answering Sleeper trades"`

### Task 2: Extension plumbing (bridge → background → Sleeper tab → page)

**Files:**
- Modify: `extension/src/app-bridge.ts`, `extension/src/background.ts`, `extension/src/content-relay.ts`, `extension/src/content-main.ts`, `extension/manifest.json` (version `1.1.0`, description)
- Create: `extension/src/tradeRouter.ts` (pure helpers for the background)
- Test: `tests/extension/tradeRouter.test.ts`

**Interfaces:**
- Consumes: everything from Task 1.
- Produces:
  - `pickSleeperTab(tabs: { id?: number; url?: string; active?: boolean; lastAccessed?: number }[]): number | null` — a tab on `https://sleeper.com/`, preferring one under `/leagues/`, then active, then most recently used.
  - `createTradeGate(): { start(requestId: string): boolean; finish(requestId: string): void }` — one action at a time.
  - Page messages: app → bridge `{ tag: TRADE_REQ_TAG, action }`; bridge → app `{ tag: TRADE_RESULT_TAG, requestId, result }`; relay → page `{ tag: TRADE_EXEC_TAG, action }`; page → relay `{ tag: TRADE_EXEC_RESULT_TAG, requestId, result }`.
  - Background message `{ type: 'trade', action }` (from `isAppPage` senders only) replies a `TradeResult`; tab message `{ type: 'exec-trade', action }` to the relay.

- [ ] **Step 1: Write the failing tests**

```ts
test('picks the Sleeper league tab', () => {
  assert.equal(pickSleeperTab([{ id: 1, url: 'https://example.com' }, { id: 2, url: 'https://sleeper.com/settings' }, { id: 3, url: 'https://sleeper.com/leagues/1/team' }]), 3);
  assert.equal(pickSleeperTab([{ id: 2, url: 'https://sleeper.com/', lastAccessed: 5 }, { id: 4, url: 'https://sleeper.com/', lastAccessed: 9 }]), 4);
  assert.equal(pickSleeperTab([{ id: 1, url: 'https://evil.com/?https://sleeper.com/' }]), null);
  assert.equal(pickSleeperTab([]), null);
});
test('only one trade action at a time', () => {
  const g = createTradeGate();
  assert.equal(g.start('a'), true);
  assert.equal(g.start('b'), false);
  g.finish('a');
  assert.equal(g.start('b'), true);
});
```

- [ ] **Step 2: Run** `node --require ts-node/register --test tests/extension/tradeRouter.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement**
  - `tradeRouter.ts` as above.
  - `app-bridge.ts`: on a same-origin `TRADE_REQ_TAG` message, `chrome.runtime.sendMessage({ type: 'trade', action })`, reply `TRADE_RESULT_TAG` with the result (`{ ok:false, error:'network' }` on failure). No confirm here (the app confirms).
  - `background.ts`: handle `type: 'trade'` only when `isAppPage(sender.url)`; reject with `invalid` if `!isTradeAction(action, Date.now())`, `busy` if the gate is taken; `chrome.tabs.query({ url: 'https://sleeper.com/*' })` → `pickSleeperTab` (null → `no_sleeper_tab`); `chrome.tabs.sendMessage(tabId, { type: 'exec-trade', action })` with a 20 s timeout (`timeout`); always `finish` the gate. No new permissions (host permission on sleeper.com covers tab URL queries).
  - `content-relay.ts`: on `exec-trade` from the extension, post `{ tag: TRADE_EXEC_TAG, action }` to the page and resolve with the matching `TRADE_EXEC_RESULT_TAG` reply (same requestId, same origin, 20 s).
  - `content-main.ts`: in the existing fetch wrapper, `authFromFetchArgs(args[0], args[1])` updates a module-level `let sleeperAuth: string | null` (memory only); XHR `setRequestHeader('authorization', v)` for Sleeper URLs does the same. When a Sleeper GraphQL request body has `operationName` in `propose_trade|accept_trade|reject_trade`, remember its `query` text in memory for `graphqlRequest(..., ops)`. On `TRADE_EXEC_TAG`: re-validate with `isTradeAction`; no auth → `signed_out`; if `localStorage.getItem('ffh_trade_dry_run') === '1'` reply `{ ok:false, error:'dry_run', message: JSON of the request without the auth }`; else `origFetch(SLEEPER_GRAPHQL, { method:'POST', headers:{ 'content-type':'application/json', authorization: sleeperAuth }, body })` → `resultFromSleeper`. Update the file's header comment (it now sends trades you confirm).
  - `manifest.json`: `"version": "1.1.0"`; description "Shows your pending Sleeper trade offers in FF Helper and sends, accepts or declines trades you confirm there."

- [ ] **Step 4: Run** the test, then `npm run typecheck` and `npm run build:extension` — Expected: PASS, no type errors, zip rebuilt.

- [ ] **Step 5: Commit** `git add extension tests/extension/tradeRouter.test.ts public/ffhelper-extension.zip && git commit -m "Extension: route confirmed trade actions to the open Sleeper tab"`

### Task 3: App service

**Files:**
- Create: `app/services/sleeperTrades.ts`
- Test: `tests/sleeperTrades.test.ts`

**Interfaces:**
- Consumes: Task 1 (`TradeAction`, `TradeResult`, tags, `versionAtLeast`, `MIN_TRADE_VERSION`, `tradeResultText`).
- Produces:
  - `extensionVersion(doc?: { documentElement?: { getAttribute(n: string): string | null } }): string | null`
  - `canTradeInSleeper(doc?): boolean`
  - `confirmTradeText(kind: TradeAction['kind'], partner: string, giveNames: string[], getNames: string[]): string`
  - `rosterCheck(rosters: { roster_id: number; players?: string[] | null }[], myRosterId: number, partnerRosterId: number, give: string[], get: string[], names: Record<string, string>): string | null` — null when OK, else e.g. "Kelce is no longer on your team. Refresh and try again."
  - `runTradeAction(action: TradeAction, win?: WindowLike, timeoutMs?: number): Promise<TradeResult>` (default 30 s; `no_extension` if not installed, `old_extension` if < 1.1.0)
  - `newRequestId(): string`

- [ ] **Step 1: Write the failing tests**

```ts
test('confirm text names the team and both sides', () => {
  assert.equal(confirmTradeText('propose', 'Tirth123', ['Travis Kelce', 'KC DEF'], ['CeeDee Lamb']),
    'Send this trade to Tirth123?\n\nYou give: Travis Kelce, KC DEF\nYou get: CeeDee Lamb');
  assert.equal(confirmTradeText('accept', 'Tirth123', ['A'], ['B']), 'Accept this trade from Tirth123?\n\nYou give: A\nYou get: B');
  assert.equal(confirmTradeText('reject', 'Tirth123', ['A'], ['B']), 'Decline this trade from Tirth123?\n\nYou give: A\nYou get: B');
});
test('roster check blocks trades whose players moved', () => {
  const rosters = [{ roster_id: 1, players: ['k'] }, { roster_id: 2, players: ['l'] }];
  assert.equal(rosterCheck(rosters, 1, 2, ['k'], ['l'], {}), null);
  assert.equal(rosterCheck(rosters, 1, 2, ['x'], ['l'], { x: 'Kelce' }), 'Kelce is no longer on your team. Refresh and try again.');
  assert.equal(rosterCheck(rosters, 1, 2, ['k'], ['y'], { y: 'Lamb' }), 'Lamb is no longer on their team. Refresh and try again.');
});
test('extension version gates the buttons', () => {
  const doc = (v: string | null) => ({ documentElement: { getAttribute: () => v } });
  assert.equal(canTradeInSleeper(doc('1.1.0')), true);
  assert.equal(canTradeInSleeper(doc('1.0.0')), false);
  assert.equal(canTradeInSleeper(doc(null)), false);
});
// fakeWin(version): { document.documentElement.getAttribute → version, location.origin 'https://nityagehlot.github.io',
//   posted: any[], postMessage(d) pushes to posted, addEventListener/removeEventListener('message'), emit(data) calls
//   listeners with { source: fakeWin, origin: location.origin, data } }
test('runTradeAction posts the request and resolves with the matching reply only', async () => {
  const w = fakeWin('1.1.0');
  const p = runTradeAction(accept as any, w as any, 1000);
  assert.deepEqual(w.posted[0], { tag: 'ffh-trade-v1', action: accept });
  w.emit({ tag: 'ffh-trade-result-v1', requestId: 'other', result: { ok: false, error: 'busy' } });
  w.emit({ tag: 'ffh-trade-result-v1', requestId: 'r2', result: { ok: true } });
  assert.deepEqual(await p, { ok: true });
  assert.equal(w.listenerCount(), 0);
});
test('runTradeAction times out, and refuses without a new enough extension', async () => {
  assert.deepEqual(await runTradeAction(accept as any, fakeWin('1.1.0') as any, 50), { ok: false, error: 'timeout' });
  assert.deepEqual(await runTradeAction(accept as any, fakeWin('1.0.0') as any, 50), { ok: false, error: 'old_extension' });
  assert.deepEqual(await runTradeAction(accept as any, fakeWin(null) as any, 50), { ok: false, error: 'no_extension' });
});
```

- [ ] **Step 2: Run** `node --require ts-node/register --test tests/sleeperTrades.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `app/services/sleeperTrades.ts` (listen for `message` events with `event.source === win`, same origin, `TRADE_RESULT_TAG`, matching `requestId`; remove the listener on finish).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `git add app/services/sleeperTrades.ts tests/sleeperTrades.test.ts && git commit -m "App: send trade actions to the extension"`

### Task 4: Buttons in the app

**Files:**
- Create: `app/components/SleeperTradeButton.tsx`
- Modify: `app/screens/TradeIdeasScreen.tsx`, `app/components/TradeForSheet.tsx`, `app/components/TradeGradeCard.tsx` (+ the props it needs from `TradeGrader.tsx`), `app/components/TradeOffers.tsx`
- Test: `tests/sleeperTradeButton.test.ts` (pure helper `tradeButtonState`)

**Interfaces:**
- Consumes: Task 3.
- Produces:
  - `tradeButtonState(installedVersion: string | null, running: boolean): 'hidden' | 'update' | 'ready' | 'running'`
  - `<SleeperTradeButton kind leagueId partner={{ rosterId, teamName }} myRosterId give={TradeIdeaPlayer[] | {id,name}[]} get={...} transactionId? leg? onDone?(result) compact? />` — renders nothing on non-web; 'update' shows a small "Update the extension to send from here" link to the Extension screen; 'ready' shows "Send in Sleeper" / "Accept" / "Decline" (Decline styled secondary/danger). On press: (propose only) fetch fresh rosters `getRosters(leagueId, { force: true })` → `rosterCheck`; `window.confirm(confirmTradeText(...))`; `runTradeAction`; show `tradeResultText` under the button (green on ok, red on error); on error also show "Or propose it yourself in Sleeper" linking `sleeperLeagueUrl(leagueId)`.

- [ ] **Step 1: Failing test** for `tradeButtonState` (`null,false`→hidden; `'1.0.0',false`→update; `'1.1.0',false`→ready; `'1.1.0',true`→running).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** the component and place it:
  - Trade ideas card: next to "Propose in Sleeper" (`TradeIdeasScreen.tsx` ~line 215), `kind='propose'`, idea's partner/give/get; on ok, keep the card and show the result.
  - "Trade for him" sheet (`TradeForSheet.tsx`, above "How to propose it in Sleeper"): the picked idea.
  - `TradeGradeCard.tsx`: when `r.mode === 'send' && r.verdict === 'send'` → propose the graded trade; each counter in "Better versions to send" and each counter for a received offer → propose that counter (pass `partnerRosterId`, `myRosterId`, players from `TradeGrader`).
  - `TradeOffers.tsx`: for each extension offer (`ExtensionTrade` with `transactionId`) → Accept and Decline (`leg` = current NFL week from `getNFLState()`); after ok, bump `nonce` to refresh.
- [ ] **Step 4: Run** the test, `npm test`, `npm run typecheck` — Expected: all pass.
- [ ] **Step 5: Commit** `git add app/components app/screens tests/sleeperTradeButton.test.ts && git commit -m "Trades: Send in Sleeper, Accept and Decline buttons"`

### Task 5: Privacy copy, guide, docs

**Files:**
- Modify: `extension/PRIVACY.md`, `extension/README.md`, `extension/src/popup.html` (if it says it can't send trades), `app/screens/ExtensionScreen.tsx`, `app/services/appGuide.ts`, `app/services/tradeFormat.ts` (line 116 hint), `docs/extension-setup.md`, `docs/hosting.md` (league activity no longer needs the backend)
- Test: `tests/extension/privacyCopy.test.ts`

- [ ] **Step 1: Failing test:** `PRIVACY.md` does not contain "can't send, accept or change trades" and does contain "only when you confirm it in FF Helper" and "never saves or sends"; `appGuide.ts` mentions "Send in Sleeper".
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Update copy** per the spec's "Privacy copy changes": it sends, accepts or declines a trade only when you confirm it in FF Helper, from your open Sleeper tab, using that tab's sign-in, which it never saves or sends anywhere else. Extension screen: "Update to version 1.1 to send and answer trades from FF Helper" when the installed version is older. Rebuild the zip.
- [ ] **Step 4: Run** `npm test`, `npm run typecheck`, `npm run build:extension`, `CI=1 npx expo export -p web` — Expected: all pass.
- [ ] **Step 5: Commit** `git add -A extension app docs tests public/ffhelper-extension.zip && git commit -m "Extension privacy copy and guide for sending trades"`

### Task 6: Live check with the user (needs their browser)

- [ ] **Step 1:** User installs the new zip (Extension screen › Download, then chrome://extensions › Load unpacked / replace) and confirms the Extension screen shows version 1.1.0.
- [ ] **Step 2: Dry run:** in the **sleeper.com** tab's console run `localStorage.setItem('ffh_trade_dry_run','1')`, then click "Decline" on a real offer in FF Helper and copy the "Dry run" message. Expected: shows `reject_trade` with the right league and transaction ids and no authorization.
- [ ] **Step 3:** If the user has done any trade action in Sleeper since loading the tab, the captured query text is used; otherwise compare the default mutation with what Sleeper's page sends (user opens DevTools › Network on sleeper.com, proposes/declines once, copies the request payload) and fix the defaults in `tradeActions.ts` with a test.
- [ ] **Step 4:** Remove the dry-run flag; do one real action the user chooses (decline an offer, or send a trade they're happy either way about). Expected: "Declined"/"Sent to …", and Sleeper shows the same.

---

## Self-review

- Spec coverage: send from ideas/builder/trade-for (Task 4), accept/decline (Task 4), counter via builder (Task 4, TradeGradeCard counters), confirm text (Task 3), outcome text + fallback (Tasks 1, 4), auth in page memory only (Task 2), origin check (Task 2), stale/one-in-flight (Tasks 1–2), roster re-check (Task 3), version gate + update prompt (Tasks 3–5), privacy copy (Task 5), dry run + live test (Tasks 2, 6). No gaps.
- Types: `TradeAction`, `TradeResult`, `TradeError` defined once in Task 1 and used unchanged after.
