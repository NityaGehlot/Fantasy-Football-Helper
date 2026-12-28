// extension/src/content-main.ts
// Runs inside sleeper.com's page. Reads (never changes) the responses Sleeper's website already
// fetched, picks out trades, and hands only those to the relay script.
// Sending trades: when you confirm a send, accept or decline in FF Helper, this script makes that
// one request to Sleeper with the sign-in Sleeper's own page uses. That sign-in is kept only in
// this tab's memory: it is never stored, and never posted to the extension, FF Helper or anyone.
// It never reads cookies or storage (except FF Helper's own dry-run switch).

import { findTrades, leagueIdFromUrl } from './capture';
import { RELAY_TAG, type RelayMessage } from './messages';
import {
  authFromFetchArgs, graphqlRequest, isTradeAction, withOfferLeg, resultFromSleeper, SLEEPER_GRAPHQL, TRADE_PAGE_TIMEOUT_MS,
  TRADE_EXEC_RESULT_TAG, TRADE_EXEC_TAG, type TradeAction, type TradeResult,
} from './tradeActions';

const MAX_BYTES = 5_000_000;
// Offer id -> the week Sleeper filed it under, from the trades this tab has loaded (memory only).
const offerLegs = new Map<string, number>();
let reportedSeen = false;

const isSleeper = (url: string) => {
  try {
    const h = new URL(url, location.href).hostname;
    return h === 'sleeper.com' || h.endsWith('.sleeper.com') || h === 'sleeper.app' || h.endsWith('.sleeper.app');
  } catch {
    return false;
  }
};

function handle(url: string, body: unknown) {
  try {
    let json = body;
    if (typeof body === 'string') {
      if (body.length > MAX_BYTES || !/"trade"/.test(body)) {
        if (!reportedSeen) post([], url);
        return;
      }
      json = JSON.parse(body);
    }
    const trades = findTrades(json, leagueIdFromUrl(location.href));
    for (const t of trades) if (t.leg) offerLegs.set(t.transactionId, t.leg);
    if (trades.length || !reportedSeen) post(trades, url);
  } catch {
    // not JSON, or anything unexpected: ignore, never break Sleeper
  }
}

function post(trades: RelayMessage['trades'], url: string) {
  reportedSeen = true;
  const msg: RelayMessage = { tag: RELAY_TAG, trades, seenGraphql: /graphql/.test(url) };
  window.postMessage(msg, location.origin);
}

// The sign-in Sleeper's page sends, and the trade mutations it sends: this tab's memory only.
let sleeperAuth: string | null = null;
// Counts only, for the dry run: how many Sleeper requests this tab made, and how the sign-in was seen.
const seen = { sleeperRequests: 0, graphqlRequests: 0, signInVia: '' as '' | 'fetch' | 'xhr' };
const seenOps: Partial<Record<TradeAction['kind'], string>> = {};
const OP_KIND: Record<string, TradeAction['kind']> = { propose_trade: 'propose', accept_trade: 'accept', reject_trade: 'reject' };

function noteRequest(input: unknown, init: unknown, via: 'fetch' | 'xhr' = 'fetch') {
  try {
    const url = typeof input === 'string' ? input : String((input as any)?.url ?? (input as any)?.href ?? '');
    if (isSleeper(url)) {
      seen.sleeperRequests++;
      if (/graphql/.test(url)) seen.graphqlRequests++;
    }
    const a = authFromFetchArgs(input, init);
    if (a) {
      sleeperAuth = a;
      seen.signInVia = via;
    }
    const body = (init as any)?.body;
    if (typeof body === 'string' && body.length < 50_000 && /_trade/.test(body)) {
      const j = JSON.parse(body);
      const kind = OP_KIND[String(j?.operationName)];
      if (kind && typeof j.query === 'string' && j.query.length < 5_000) seenOps[kind] = j.query;
    }
  } catch {
    // ignore
  }
}

const origFetch = window.fetch;
window.fetch = async function (this: unknown, ...args: Parameters<typeof fetch>) {
  noteRequest(args[0], args[1]);
  const res = await origFetch.apply(this, args);
  try {
    if (isSleeper(res.url)) res.clone().text().then(t => handle(res.url, t), () => undefined);
  } catch {
    // ignore
  }
  return res;
} as typeof fetch;

// One load listener per XHR object; it reads whichever URL that object last opened.
const xhrUrl = new WeakMap<XMLHttpRequest, string>();
const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
XMLHttpRequest.prototype.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
  if (String(name).toLowerCase() === 'authorization') noteRequest(xhrUrl.get(this) ?? '', { headers: { authorization: value } }, 'xhr');
  return origSetHeader.call(this, name, value);
};
const origOpen = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: any[]) {
  if (!xhrUrl.has(this)) {
    this.addEventListener('load', () => {
      const u = xhrUrl.get(this) ?? '';
      if (!isSleeper(u)) return;
      try {
        const body = this.responseType === '' || this.responseType === 'text' ? this.responseText : this.responseType === 'json' ? this.response : null;
        if (body != null) handle(u, body);
      } catch {
        // ignore
      }
    });
  }
  xhrUrl.set(this, String(url));
  return (origOpen as any).call(this, method, url, ...rest);
} as typeof XMLHttpRequest.prototype.open;

// A trade action you confirmed in FF Helper, passed in by the relay script.
async function runTrade(requested: TradeAction): Promise<TradeResult> {
  const action = withOfferLeg(requested, offerLegs);
  const body = graphqlRequest(action, seenOps);
  let dryRun = false;
  try {
    dryRun = localStorage.getItem('ffh_trade_dry_run') === '1';
  } catch {
    // ignore
  }
  if (dryRun) {
    // What would be sent, plus what this tab has seen. Never the sign-in itself.
    const report = {
      signInSeen: !!sleeperAuth,
      signInVia: seen.signInVia || null,
      sleeperRequestsSeen: seen.sleeperRequests,
      graphqlRequestsSeen: seen.graphqlRequests,
      usingSleepersOwnQuery: !!seenOps[action.kind],
      offerWeekFromSleeper: action.kind === 'propose' ? null : offerLegs.get(action.transactionId) ?? null,
      request: body,
    };
    return { ok: false, error: 'dry_run', message: JSON.stringify(report, null, 1) };
  }
  if (!sleeperAuth) return { ok: false, error: 'no_sign_in' };
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TRADE_PAGE_TIMEOUT_MS);
  try {
    const res = await origFetch(SLEEPER_GRAPHQL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: sleeperAuth },
      body: JSON.stringify(body),
      credentials: 'include',
      signal: abort.signal,
    });
    const json = await res.json().catch(() => null);
    return resultFromSleeper(res.status, json, action.kind);
  } catch {
    return { ok: false, error: abort.signal.aborted ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

window.addEventListener('message', async event => {
  const d = event.data as any;
  if (event.source !== window || event.origin !== location.origin || d?.tag !== TRADE_EXEC_TAG) return;
  const action = d.action;
  const requestId = typeof action?.requestId === 'string' ? action.requestId : '';
  const result: TradeResult = isTradeAction(action, Date.now()) ? await runTrade(action) : { ok: false, error: 'invalid' };
  window.postMessage({ tag: TRADE_EXEC_RESULT_TAG, requestId, result }, location.origin);
});
