// app/services/sleeperTrades.ts
// Send, accept or decline a Sleeper trade through the FF Helper browser extension (1.1+), after
// the person confirms it here. The extension runs it in their open Sleeper tab; this side only
// builds the request, double-checks the rosters and waits for the answer.

import {
  MIN_TRADE_VERSION, TRADE_APP_TIMEOUT_MS, TRADE_REQ_TAG, TRADE_RESULT_TAG, versionAtLeast,
  type TradeAction, type TradeResult,
} from '../../extension/src/tradeActions';

export type { TradeAction, TradeResult } from '../../extension/src/tradeActions';
export { tradeResultText } from '../../extension/src/tradeActions';

type DocLike = { documentElement?: { getAttribute(n: string): string | null } | null };
type WindowLike = {
  document?: DocLike;
  location: { origin: string };
  postMessage(data: unknown, origin: string): void;
  addEventListener(type: 'message', f: (e: any) => void): void;
  removeEventListener(type: 'message', f: (e: any) => void): void;
};

const defaultDoc = (): DocLike | undefined => (globalThis as any).document;

// Offers accepted or declined from here. Hidden at once, before Sleeper's data catches up.
const handledOffers = new Set<string>();
export function markOfferHandled(transactionId: string) {
  handledOffers.add(transactionId);
}
export function withoutHandled<T extends { transactionId: string }>(offers: T[]): T[] {
  return offers.filter(o => !handledOffers.has(o.transactionId));
}

/** The installed extension's version (the app-bridge script marks the page), or null. */
export function extensionVersion(doc: DocLike | undefined = defaultDoc()): string | null {
  return doc?.documentElement?.getAttribute('data-ffh-extension') ?? null;
}

export const canTradeInSleeper = (doc: DocLike | undefined = defaultDoc()) => versionAtLeast(extensionVersion(doc), MIN_TRADE_VERSION);

const list = (names: string[]) => (names.length ? names.join(', ') : 'nothing');

/** The confirmation shown before anything is sent. */
export function confirmTradeText(
  kind: TradeAction['kind'],
  partner: string,
  giveNames: string[],
  getNames: string[],
  // Draft picks / FAAB that also move (received offers), so the confirm names everything.
  extras: { give: string[]; get: string[] } = { give: [], get: [] }
): string {
  giveNames = [...giveNames, ...extras.give];
  getNames = [...getNames, ...extras.get];
  const head = kind === 'propose' ? `Send this trade to ${partner}?` : kind === 'accept' ? `Accept this trade from ${partner}?` : `Decline this trade from ${partner}?`;
  return `${head}\n\nYou give: ${list(giveNames)}\nYou get: ${list(getNames)}`;
}

/** Null when both rosters still have their players, else a message naming the first one that moved. */
export function rosterCheck(
  rosters: { roster_id: number; players?: string[] | null }[],
  myRosterId: number,
  partnerRosterId: number,
  give: string[],
  get: string[],
  names: Record<string, string>
): string | null {
  const has = (rid: number) => new Set((rosters.find(r => Number(r.roster_id) === rid)?.players ?? []).map(String));
  const mine = has(myRosterId);
  const theirs = has(partnerRosterId);
  const gone = (id: string, where: string) => `${names[id] ?? id} is no longer on ${where} team. Refresh and try again.`;
  for (const id of give) if (!mine.has(id)) return gone(id, 'your');
  for (const id of get) if (!theirs.has(id)) return gone(id, 'their');
  return null;
}

export const newRequestId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Hand the action to the extension and wait for its answer (default 30 s). */
export function runTradeAction(action: TradeAction, win: WindowLike = globalThis as any, timeoutMs = TRADE_APP_TIMEOUT_MS): Promise<TradeResult> {
  const version = extensionVersion(win.document);
  if (!version) return Promise.resolve({ ok: false, error: 'no_extension' });
  if (!versionAtLeast(version, MIN_TRADE_VERSION)) return Promise.resolve({ ok: false, error: 'old_extension' });
  return new Promise(resolve => {
    const finish = (r: TradeResult) => {
      win.removeEventListener('message', onMessage);
      clearTimeout(timer);
      resolve(r);
    };
    const onMessage = (e: any) => {
      const d = e?.data;
      if (e?.source !== win || e?.origin !== win.location.origin || d?.tag !== TRADE_RESULT_TAG || d.requestId !== action.requestId) return;
      finish(d.result && typeof d.result.ok === 'boolean' ? d.result : { ok: false, error: 'network' });
    };
    const timer = setTimeout(() => finish({ ok: false, error: 'timeout' }), timeoutMs);
    win.addEventListener('message', onMessage);
    win.postMessage({ tag: TRADE_REQ_TAG, action }, win.location.origin);
  });
}

/** What the "Send in Sleeper" / "Accept" / "Decline" button shows. */
export function tradeButtonState(installedVersion: string | null, running: boolean): 'hidden' | 'update' | 'ready' | 'running' {
  if (!installedVersion) return 'hidden';
  if (!versionAtLeast(installedVersion, MIN_TRADE_VERSION)) return 'update';
  return running ? 'running' : 'ready';
}
