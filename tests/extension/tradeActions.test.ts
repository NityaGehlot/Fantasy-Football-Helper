import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isTradeAction, graphqlRequest, authFromFetchArgs, resultFromSleeper, versionAtLeast, tradeResultText, MIN_TRADE_VERSION,
} from "../../extension/src/tradeActions";

const now = 1_800_000_000_000;
const propose = { kind: 'propose', requestId: 'r1', leagueId: '1373341326396907520', myRosterId: 1, partnerRosterId: 2, give: ['4046', 'KC'], get: ['9509'], createdAt: now };
const accept = { kind: 'accept', requestId: 'r2', leagueId: '1373341326396907520', transactionId: '1180000000000000000', leg: 16, createdAt: now };

test('valid actions pass; team-defense ids are allowed', () => {
  assert.equal(isTradeAction(propose, now), true);
  assert.equal(isTradeAction(accept, now + 59_000), true);
});
test('bad or stale actions are refused', () => {
  assert.equal(isTradeAction({ ...propose, createdAt: now - 61_000 }, now), false);
  assert.equal(isTradeAction({ ...propose, give: [], get: [] }, now), false);
  assert.equal(isTradeAction({ ...propose, get: ['4046'] }, now), false);
  assert.equal(isTradeAction({ ...propose, partnerRosterId: 1 }, now), false);
  assert.equal(isTradeAction({ ...propose, leagueId: 'abc' }, now), false);
  assert.equal(isTradeAction({ ...propose, give: Array(11).fill('1') }, now), false);
  assert.equal(isTradeAction({ ...accept, transactionId: '' }, now), false);
  assert.equal(isTradeAction({ ...accept, kind: 'steal' }, now), false);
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
test("the authorization is read from Sleeper's own fetch arguments in any header form", () => {
  assert.equal(authFromFetchArgs('https://sleeper.com/graphql', { headers: { Authorization: 'tok' } }), 'tok');
  assert.equal(authFromFetchArgs('https://sleeper.com/graphql', { headers: [['authorization', 'tok']] }), 'tok');
  assert.equal(authFromFetchArgs('https://sleeper.com/graphql', { headers: new Headers({ authorization: 'tok' }) }), 'tok');
  assert.equal(authFromFetchArgs('https://api.sleeper.app/graphql', { headers: { authorization: 'tok' } }), 'tok');
  assert.equal(authFromFetchArgs('https://example.com/graphql', { headers: { Authorization: 'tok' } }), null);
  assert.equal(authFromFetchArgs('https://notsleeper.com/graphql', { headers: { Authorization: 'tok' } }), null);
  assert.equal(authFromFetchArgs('https://sleeper.com/graphql', {}), null);
});
test('Sleeper responses become results; GraphQL errors at HTTP 200 are failures', () => {
  assert.deepEqual(resultFromSleeper(200, { data: { propose_trade: { transaction_id: '9' } } }, 'propose'), { ok: true, transactionId: '9' });
  assert.deepEqual(resultFromSleeper(200, { errors: [{ message: 'Player not on roster' }] }, 'propose'), { ok: false, error: 'sleeper_error', message: 'Player not on roster' });
  assert.equal((resultFromSleeper(401, {}, 'accept') as any).error, 'signed_out');
  assert.equal((resultFromSleeper(500, null, 'accept') as any).error, 'network');
  assert.equal((resultFromSleeper(200, { data: { accept_trade: null } }, 'accept') as any).ok, false);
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
  assert.match(tradeResultText({ ok: false, error: 'signed_out' }, 'propose', 'X'), /signed out/);
  assert.match(tradeResultText({ ok: false, error: 'sleeper_error', message: 'Trade deadline passed' }, 'propose', 'X'), /Trade deadline passed/);
});

import { TRADE_PAGE_TIMEOUT_MS, TRADE_RELAY_TIMEOUT_MS, TRADE_APP_TIMEOUT_MS } from "../../extension/src/tradeActions";
test('each hop gives up before the one waiting on it, so a late answer is never mistaken for none', () => {
  assert.ok(TRADE_PAGE_TIMEOUT_MS < TRADE_RELAY_TIMEOUT_MS);
  assert.ok(TRADE_RELAY_TIMEOUT_MS < TRADE_APP_TIMEOUT_MS);
});

test('each way a Sleeper tab can be not ready gets its own fix', () => {
  assert.match(tradeResultText({ ok: false, error: 'tab_not_ready' } as any, 'reject', 'X'), /Reload your Sleeper tab: it was open before the extension updated/);
  assert.match(tradeResultText({ ok: false, error: 'no_sign_in' } as any, 'reject', 'X'), /hasn't seen your Sleeper sign-in/);
  assert.match(tradeResultText({ ok: false, error: 'signed_out' }, 'reject', 'X'), /Sleeper says you're signed out/);
});

import { withOfferLeg } from "../../extension/src/tradeActions";
test("accept/decline use the week the offer was made when the Sleeper tab saw it", () => {
  const legs = new Map([["1180000000000000000", 14]]);
  assert.equal((withOfferLeg(accept as any, legs) as any).leg, 14);
  assert.equal((withOfferLeg({ ...accept, transactionId: "1180000000000000001" } as any, legs) as any).leg, 16); // unknown: keep
  assert.deepEqual(withOfferLeg(propose as any, legs), propose);
});

import { handledStatus } from "../../extension/src/tradeActions";
test("after a sent answer the saved offer is marked so it stops showing", () => {
  assert.equal(handledStatus({ kind: "reject" } as any, { ok: true }), "rejected");
  assert.equal(handledStatus({ kind: "accept" } as any, { ok: true }), "complete");
  assert.equal(handledStatus({ kind: "propose" } as any, { ok: true }), null);
  assert.equal(handledStatus({ kind: "reject" } as any, { ok: false, error: "network" }), null);
});
