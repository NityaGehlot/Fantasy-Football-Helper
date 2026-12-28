// extension/src/tradeActions.ts
// Sending, accepting or declining a Sleeper trade that the person confirmed in FF Helper. Pure
// code shared by the extension and the app (no DOM, no chrome APIs; unit-tested in tests/extension).
// Sleeper's GraphQL API is undocumented: the default mutations below are our best reading of it,
// and a mutation Sleeper's own page sends is preferred when the page script has seen one.

export const TRADE_REQ_TAG = 'ffh-trade-v1';
export const TRADE_RESULT_TAG = 'ffh-trade-result-v1';
export const TRADE_EXEC_TAG = 'ffh-trade-exec-v1';
export const TRADE_EXEC_RESULT_TAG = 'ffh-trade-exec-result-v1';
export const MIN_TRADE_VERSION = '1.1.0';
export const SLEEPER_GRAPHQL = 'https://sleeper.com/graphql';
export const TRADE_MAX_AGE_MS = 60_000;
// The Sleeper request is cut off first, so the page always answers (sent, failed or "timeout")
// before the relay, the background worker and the app stop waiting for it.
export const TRADE_PAGE_TIMEOUT_MS = 15_000;
export const TRADE_RELAY_TIMEOUT_MS = 20_000;
export const TRADE_APP_TIMEOUT_MS = 30_000;
const MAX_PER_SIDE = 10;

export type TradeAction =
  | { kind: 'propose'; requestId: string; leagueId: string; myRosterId: number; partnerRosterId: number; give: string[]; get: string[]; createdAt: number }
  | { kind: 'accept' | 'reject'; requestId: string; leagueId: string; transactionId: string; leg: number; createdAt: number };

export type TradeError =
  | 'invalid' | 'expired' | 'busy' | 'no_sleeper_tab' | 'tab_not_ready' | 'no_sign_in' | 'signed_out' | 'sleeper_error' | 'network'
  | 'timeout' | 'dry_run' | 'old_extension' | 'no_extension' | 'roster_changed';

export type TradeResult = { ok: true; transactionId?: string } | { ok: false; error: TradeError; message?: string };

const SNOWFLAKE = /^\d{5,25}$/;
const PLAYER = /^[A-Za-z0-9]{1,10}$/;
const isRoster = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 40;
const isPlayers = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= MAX_PER_SIDE && v.every(p => typeof p === 'string' && PLAYER.test(p)) && new Set(v).size === v.length;

/** A well-formed, fresh (≤ 60 s old) trade action. */
export function isTradeAction(data: unknown, now: number): data is TradeAction {
  const d = data as any;
  if (!d || typeof d !== 'object') return false;
  if (typeof d.requestId !== 'string' || d.requestId.length < 1 || d.requestId.length > 64) return false;
  if (typeof d.leagueId !== 'string' || !SNOWFLAKE.test(d.leagueId)) return false;
  if (typeof d.createdAt !== 'number' || now - d.createdAt > TRADE_MAX_AGE_MS || d.createdAt - now > TRADE_MAX_AGE_MS) return false;
  if (d.kind === 'propose') {
    if (!isRoster(d.myRosterId) || !isRoster(d.partnerRosterId) || d.myRosterId === d.partnerRosterId) return false;
    if (!isPlayers(d.give) || !isPlayers(d.get) || d.give.length + d.get.length === 0) return false;
    return !d.give.some((p: string) => d.get.includes(p));
  }
  if (d.kind === 'accept' || d.kind === 'reject') {
    return typeof d.transactionId === 'string' && SNOWFLAKE.test(d.transactionId) && Number.isInteger(d.leg) && d.leg >= 1 && d.leg <= 25;
  }
  return false;
}

const OP: Record<TradeAction['kind'], string> = { propose: 'propose_trade', accept: 'accept_trade', reject: 'reject_trade' };

const DEFAULT_QUERY: Record<TradeAction['kind'], string> = {
  propose:
    'mutation propose_trade($league_id: Snowflake!, $k_adds: [String], $v_adds: [Int], $k_drops: [String], $v_drops: [Int], $draft_picks: [String], $waiver_budget: [String]) ' +
    '{ propose_trade(league_id: $league_id, k_adds: $k_adds, v_adds: $v_adds, k_drops: $k_drops, v_drops: $v_drops, draft_picks: $draft_picks, waiver_budget: $waiver_budget) { transaction_id status } }',
  accept:
    'mutation accept_trade($league_id: Snowflake!, $transaction_id: Snowflake!, $leg: Int!) ' +
    '{ accept_trade(league_id: $league_id, transaction_id: $transaction_id, leg: $leg) { transaction_id status } }',
  reject:
    'mutation reject_trade($league_id: Snowflake!, $transaction_id: Snowflake!, $leg: Int!) ' +
    '{ reject_trade(league_id: $league_id, transaction_id: $transaction_id, leg: $leg) { transaction_id status } }',
};

/** The GraphQL body for an action. `ops` holds query text Sleeper's own page sent, if seen. */
export function graphqlRequest(a: TradeAction, ops: Partial<Record<TradeAction['kind'], string>> = {}) {
  const operationName = OP[a.kind];
  const query = ops[a.kind] || DEFAULT_QUERY[a.kind];
  if (a.kind === 'propose') {
    // Every player moves: added to the receiving roster, dropped by the sending one.
    const ids = [...a.give, ...a.get];
    const to = [...a.give.map(() => a.partnerRosterId), ...a.get.map(() => a.myRosterId)];
    const from = [...a.give.map(() => a.myRosterId), ...a.get.map(() => a.partnerRosterId)];
    return {
      operationName, query,
      variables: { league_id: a.leagueId, k_adds: ids, v_adds: to, k_drops: ids, v_drops: from, draft_picks: [], waiver_budget: [] } as Record<string, unknown>,
    };
  }
  return { operationName, query, variables: { league_id: a.leagueId, transaction_id: a.transactionId, leg: a.leg } as Record<string, unknown> };
}

function urlOf(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input && typeof input === 'object') {
    const u = (input as any).url ?? (input as any).href;
    if (typeof u === 'string') return u;
  }
  return '';
}

const isSleeperHost = (h: string) => h === 'sleeper.com' || h.endsWith('.sleeper.com') || h === 'sleeper.app' || h.endsWith('.sleeper.app');

function headerFrom(h: unknown): string | null {
  if (!h || typeof h !== 'object') return null;
  if (typeof (h as any).get === 'function') return (h as any).get('authorization') ?? null;
  if (Array.isArray(h)) {
    const pair = h.find(p => Array.isArray(p) && String(p[0]).toLowerCase() === 'authorization');
    return pair ? String(pair[1]) : null;
  }
  for (const [k, v] of Object.entries(h)) if (k.toLowerCase() === 'authorization' && typeof v === 'string') return v;
  return null;
}

/** The Authorization header Sleeper's own page sent to a Sleeper address (fetch arguments), or null. */
export function authFromFetchArgs(input: unknown, init?: unknown): string | null {
  try {
    const host = new URL(urlOf(input), 'https://sleeper.com').hostname;
    if (!isSleeperHost(host)) return null;
  } catch {
    return null;
  }
  const v = headerFrom((init as any)?.headers) ?? headerFrom((input as any)?.headers);
  return v && v.trim() ? v : null;
}

/** Sleeper's HTTP status + JSON → result. GraphQL errors at HTTP 200 are failures. */
export function resultFromSleeper(status: number, json: unknown, kind: TradeAction['kind']): TradeResult {
  if (status === 401 || status === 403) return { ok: false, error: 'signed_out' };
  const j = json as any;
  const msg = Array.isArray(j?.errors) && j.errors.length ? String(j.errors[0]?.message ?? 'Unknown error').slice(0, 200) : null;
  if (msg) return /unauthor|not logged|sign in|authenticat/i.test(msg) ? { ok: false, error: 'signed_out' } : { ok: false, error: 'sleeper_error', message: msg };
  if (status < 200 || status >= 300 || !j || typeof j !== 'object') return { ok: false, error: 'network' };
  const out = j.data?.[OP[kind]];
  if (!out) return { ok: false, error: 'sleeper_error', message: 'Sleeper did not confirm the change.' };
  const id = out.transaction_id != null ? String(out.transaction_id) : undefined;
  return id ? { ok: true, transactionId: id } : { ok: true };
}

/** The status to save on an offer once Sleeper took the answer, so it stops showing; else null. */
export function handledStatus(a: Pick<TradeAction, 'kind'>, r: TradeResult): 'complete' | 'rejected' | null {
  if (!r.ok || a.kind === 'propose') return null;
  return a.kind === 'accept' ? 'complete' : 'rejected';
}

/** Accept/decline with the week the offer was made, when the Sleeper tab saw it. */
export function withOfferLeg(a: TradeAction, legs: Map<string, number>): TradeAction {
  if (a.kind === 'propose') return a;
  const leg = legs.get(a.transactionId);
  return leg ? { ...a, leg } : a;
}

/** "1.10.0" ≥ "1.9.0". */
export function versionAtLeast(v: string | null | undefined, min: string): boolean {
  if (!v) return false;
  const a = v.split('.').map(n => parseInt(n, 10) || 0);
  const b = min.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
}

/** What to tell the person after an action. */
export function tradeResultText(r: TradeResult, kind: TradeAction['kind'], partner: string): string {
  if (r.ok) return kind === 'propose' ? `Sent to ${partner}` : kind === 'accept' ? 'Accepted' : 'Declined';
  switch (r.error) {
    case 'no_sleeper_tab': return 'Open sleeper.com in this browser and sign in, then try again.';
    case 'tab_not_ready': return 'Reload your Sleeper tab: it was open before the extension updated. Then try again.';
    case 'no_sign_in': return "FF Helper hasn't seen your Sleeper sign-in in that tab yet. Open your league on sleeper.com (or reload it), then try again.";
    case 'signed_out': return "Sleeper says you're signed out. Sign in on sleeper.com, then try again.";
    case 'busy': return 'Another trade action is still running. Wait a moment.';
    case 'timeout': return "Sleeper didn't answer in time. Check your Sleeper tab before trying again.";
    case 'old_extension': return 'Update the FF Helper extension to send trades from here.';
    case 'no_extension': return 'Install the FF Helper extension to send trades from here.';
    case 'roster_changed': return r.message ?? 'A player in this trade has moved. Refresh and try again.';
    case 'sleeper_error': return `Sleeper said: ${r.message ?? 'something went wrong'}`;
    case 'dry_run': return 'Dry run: nothing was sent.';
    default: return "Couldn't reach Sleeper. Try again.";
  }
}
