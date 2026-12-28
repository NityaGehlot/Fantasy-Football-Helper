import { test } from "node:test";
import assert from "node:assert/strict";
import { confirmTradeText, rosterCheck, canTradeInSleeper, runTradeAction, newRequestId } from "../app/services/sleeperTrades";

const now = Date.now();
const accept = { kind: 'accept', requestId: 'r2', leagueId: '1373341326396907520', transactionId: '1180000000000000000', leg: 16, createdAt: now };

function fakeWin(version: string | null) {
  const listeners = new Set<(e: any) => void>();
  const w: any = {
    document: { documentElement: { getAttribute: () => version } },
    location: { origin: 'https://nityagehlot.github.io' },
    posted: [] as any[],
    postMessage(d: any) { w.posted.push(d); },
    addEventListener(_: string, f: any) { listeners.add(f); },
    removeEventListener(_: string, f: any) { listeners.delete(f); },
    emit(data: any) { for (const f of [...listeners]) f({ source: w, origin: w.location.origin, data }); },
    listenerCount: () => listeners.size,
  };
  return w;
}

test('confirm text names the team and both sides', () => {
  assert.equal(confirmTradeText('propose', 'Tirth123', ['Travis Kelce', 'KC DEF'], ['CeeDee Lamb']),
    'Send this trade to Tirth123?\n\nYou give: Travis Kelce, KC DEF\nYou get: CeeDee Lamb');
  assert.equal(confirmTradeText('accept', 'Tirth123', ['A'], ['B']), 'Accept this trade from Tirth123?\n\nYou give: A\nYou get: B');
  assert.equal(confirmTradeText('reject', 'Tirth123', ['A'], ['B']), 'Decline this trade from Tirth123?\n\nYou give: A\nYou get: B');
  assert.equal(confirmTradeText('propose', 'X', [], ['B']), 'Send this trade to X?\n\nYou give: nothing\nYou get: B');
});
test('roster check blocks trades whose players moved', () => {
  const rosters = [{ roster_id: 1, players: ['k'] }, { roster_id: 2, players: ['l'] }];
  assert.equal(rosterCheck(rosters, 1, 2, ['k'], ['l'], {}), null);
  assert.equal(rosterCheck(rosters, 1, 2, ['x'], ['l'], { x: 'Kelce' }), 'Kelce is no longer on your team. Refresh and try again.');
  assert.equal(rosterCheck(rosters, 1, 2, ['k'], ['y'], { y: 'Lamb' }), 'Lamb is no longer on their team. Refresh and try again.');
  assert.equal(rosterCheck([{ roster_id: 1, players: null }], 1, 2, ['k'], [], {}), 'k is no longer on your team. Refresh and try again.');
});
test('extension version gates the buttons', () => {
  const doc = (v: string | null) => ({ documentElement: { getAttribute: () => v } });
  assert.equal(canTradeInSleeper(doc('1.1.0')), true);
  assert.equal(canTradeInSleeper(doc('1.0.0')), false);
  assert.equal(canTradeInSleeper(doc(null)), false);
});
test('runTradeAction posts the request and resolves with the matching reply only', async () => {
  const w = fakeWin('1.1.0');
  const p = runTradeAction(accept as any, w, 1000);
  assert.deepEqual(w.posted[0], { tag: 'ffh-trade-v1', action: accept });
  w.emit({ tag: 'ffh-trade-result-v1', requestId: 'other', result: { ok: false, error: 'busy' } });
  w.emit({ tag: 'ffh-trade-result-v1', requestId: 'r2', result: { ok: true } });
  assert.deepEqual(await p, { ok: true });
  assert.equal(w.listenerCount(), 0);
});
test('runTradeAction times out, and refuses without a new enough extension', async () => {
  assert.deepEqual(await runTradeAction(accept as any, fakeWin('1.1.0'), 50), { ok: false, error: 'timeout' });
  assert.deepEqual(await runTradeAction(accept as any, fakeWin('1.0.0'), 50), { ok: false, error: 'old_extension' });
  assert.deepEqual(await runTradeAction(accept as any, fakeWin(null), 50), { ok: false, error: 'no_extension' });
});
test('request ids are unique', () => {
  assert.notEqual(newRequestId(), newRequestId());
  assert.ok(newRequestId().length <= 64);
});

test('accept/decline confirm names draft picks and FAAB too', () => {
  assert.equal(
    confirmTradeText('accept', 'T', ['Travis Kelce'], ['CeeDee Lamb'], { give: ['2027 1st round pick', '$15 FAAB'], get: [] }),
    'Accept this trade from T?\n\nYou give: Travis Kelce, 2027 1st round pick, $15 FAAB\nYou get: CeeDee Lamb'
  );
});

import { markOfferHandled, withoutHandled } from "../app/services/sleeperTrades";
test("an offer you accepted or declined leaves the list right away", () => {
  const offers = [{ transactionId: "a" }, { transactionId: "b" }];
  assert.deepEqual(withoutHandled(offers), offers);
  markOfferHandled("a");
  assert.deepEqual(withoutHandled(offers), [{ transactionId: "b" }]);
});
