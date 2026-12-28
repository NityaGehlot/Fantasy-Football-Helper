// extension/src/background.ts
// The extension's background worker: links to your FF Helper account with a one-time code and
// saves the pending trades the page script found to your account (Firestore, per firestore.rules).

import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth/web-extension';
import { deleteDoc, doc, getDoc, getFirestore, setDoc, updateDoc } from 'firebase/firestore/lite';
import { firebaseConfig } from '../../app/services/firebaseConfig';
import { normalizeCode } from '../../app/services/pairingCode';
import type { CapturedTrade } from './capture';
import { shouldWrite } from './writeGate';
import { isAppPage } from './messages';
import { handledStatus, isTradeAction, TRADE_RELAY_TIMEOUT_MS, type TradeAction, type TradeResult } from './tradeActions';
import { createTradeGate, pickSleeperTab } from './tradeRouter';

const VERSION = chrome.runtime.getManifest().version;
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

type Link = { uid: string; label: string; linkedAt: number };
type Capture = { transactionId: string; status: string; rosterIds: number[]; leagueId: string | null; at: number };
type Status = { link: Link | null; unlinked: boolean; lastSyncAt: number | null; captures: Capture[]; seenSleeper: boolean };

const lastWrite = new Map<string, { at: number; status: string }>();
let lastDeviceSync = 0;

const getLink = async (): Promise<Link | null> => ((await chrome.storage.local.get('link')).link as Link) ?? null;

async function me(): Promise<string> {
  await auth.authStateReady();
  return auth.currentUser?.uid ?? (await signInAnonymously(auth)).user.uid;
}

function browserName(): string {
  const ua = navigator.userAgent;
  const name = /Edg\//.test(ua) ? 'Edge' : (navigator as any).brave ? 'Brave' : /OPR\//.test(ua) ? 'Opera' : 'Chrome';
  const os = /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'computer';
  return `${name} on ${os}`;
}

const isDenied = (e: any) => String(e?.code ?? e?.message ?? '').includes('permission-denied');

/** Link this browser to the account that made the code. */
async function claimCode(input: string): Promise<{ ok: true; label: string } | { error: 'invalid' | 'expired_or_used' | 'network' }> {
  const code = normalizeCode(input);
  if (!code) return { error: 'invalid' };
  try {
    const extUid = await me();
    const ref = doc(db, 'extensionPairings', code);
    let snap;
    try {
      snap = await getDoc(ref);
    } catch (e) {
      if (isDenied(e)) return { error: 'expired_or_used' }; // expired codes can't be read
      throw e;
    }
    const p = snap.data() as any;
    if (!snap.exists() || (p.claimedBy && p.claimedBy !== extUid)) return { error: 'expired_or_used' };
    if (!p.claimedBy) await updateDoc(ref, { claimedBy: extUid });
    const now = Date.now();
    const device = doc(db, 'users', p.uid, 'linkedDevices', extUid);
    // If this browser is still listed from an earlier link, remove that record first: the rules
    // only let an existing record change its sync fields.
    await deleteDoc(device).catch(() => undefined);
    await setDoc(device, { code, browser: browserName(), linkedAt: now, lastSyncAt: null, version: VERSION });
    const link: Link = { uid: p.uid, label: String(p.label ?? 'your account'), linkedAt: now };
    await chrome.storage.local.set({ link, unlinked: false });
    return { ok: true, label: link.label };
  } catch (e) {
    return isDenied(e) ? { error: 'expired_or_used' } : { error: 'network' };
  }
}

/** The account name on a pairing code (for the one-click confirmation), without claiming it. */
async function peekCode(input: string): Promise<{ label: string } | { error: 'invalid' | 'expired_or_used' | 'network' }> {
  const code = normalizeCode(input);
  if (!code) return { error: 'invalid' };
  try {
    await me();
    const snap = await getDoc(doc(db, 'extensionPairings', code));
    const p = snap.data() as any;
    if (!snap.exists() || p?.claimedBy) return { error: 'expired_or_used' };
    return { label: String(p.label ?? 'an FF Helper account').slice(0, 60) };
  } catch (e) {
    return isDenied(e) ? { error: 'expired_or_used' } : { error: 'network' };
  }
}

async function unlinkHere() {
  const link = await getLink();
  if (link) {
    try {
      await deleteDoc(doc(db, 'users', link.uid, 'linkedDevices', await me()));
    } catch {
      // already unlinked from the app
    }
  }
  await chrome.storage.local.set({ link: null, unlinked: false });
}

async function remember(trades: CapturedTrade[]) {
  const { captures = [] } = (await chrome.storage.session.get('captures')) as { captures?: Capture[] };
  const now = Date.now();
  const fresh = trades.map(t => ({ transactionId: t.transactionId, status: t.status, rosterIds: t.rosterIds, leagueId: t.leagueId, at: now }));
  // Newest first, one line per trade.
  const ids = new Set(fresh.map(c => c.transactionId));
  await chrome.storage.session.set({ captures: [...fresh, ...captures.filter(c => !ids.has(c.transactionId))].slice(0, 20), seenSleeper: true });
}

async function saveTrades(trades: CapturedTrade[]) {
  const now = Date.now();
  try {
    const link = await getLink();
    if (!link) return;
    const extUid = await me();
    for (const t of trades) {
      if (!t.leagueId || !shouldWrite(lastWrite, t, now)) continue;
      const first = !lastWrite.has(t.transactionId);
      const { leg: _leg, ...fields } = t; // the week stays in the extension (Firestore rules list the fields)
      await setDoc(
        doc(db, 'users', link.uid, 'pendingTrades', t.transactionId),
        { ...fields, seenAt: now, source: 'extension', ...(first ? { capturedAt: now } : {}) },
        { merge: true }
      );
      lastWrite.set(t.transactionId, { at: now, status: t.status });
    }
    if (trades.length && now - lastDeviceSync > 30_000) {
      lastDeviceSync = now;
      await updateDoc(doc(db, 'users', link.uid, 'linkedDevices', extUid), { lastSyncAt: now, version: VERSION });
      await chrome.storage.local.set({ lastSyncAt: now });
    }
  } catch (e) {
    // Unlinked from the app: stop saving and tell the popup.
    if (isDenied(e)) await chrome.storage.local.set({ link: null, unlinked: true });
  }
}

async function status(): Promise<Status> {
  const local = await chrome.storage.local.get(['link', 'unlinked', 'lastSyncAt']);
  const session = await chrome.storage.session.get(['captures', 'seenSleeper']);
  return {
    link: (local.link as Link) ?? null,
    unlinked: !!local.unlinked,
    lastSyncAt: (local.lastSyncAt as number) ?? null,
    captures: (session.captures as Capture[]) ?? [],
    seenSleeper: !!session.seenSleeper,
  };
}

// A trade action the person confirmed in the FF Helper app: run it in their open Sleeper tab.
const tradeGate = createTradeGate();
// A little longer than the relay, so the relay's own answer (even "timeout") arrives first.
const TRADE_TIMEOUT_MS = TRADE_RELAY_TIMEOUT_MS + 2_000;

async function runTrade(action: unknown): Promise<TradeResult> {
  if (!isTradeAction(action, Date.now())) return { ok: false, error: 'invalid' };
  const a = action as TradeAction;
  if (!tradeGate.start(a.requestId)) return { ok: false, error: 'busy' };
  try {
    const tabs = await chrome.tabs.query({ url: 'https://sleeper.com/*' });
    const tabId = pickSleeperTab(tabs);
    if (tabId == null) return { ok: false, error: 'no_sleeper_tab' };
    const timeout = new Promise<TradeResult>(r => setTimeout(() => r({ ok: false, error: 'timeout' }), TRADE_TIMEOUT_MS));
    const run = chrome.tabs
      .sendMessage(tabId, { type: 'exec-trade', action: a })
      .then((r: any) => (r && typeof r.ok === 'boolean' ? (r as TradeResult) : ({ ok: false, error: 'network' } as TradeResult)))
      // The tab was opened before the extension was installed/updated: no relay script in it.
      .catch(() => ({ ok: false, error: 'tab_not_ready' }) as TradeResult);
    const result = await Promise.race([run, timeout]);
    await markSavedOffer(a, result);
    return result;
  } finally {
    tradeGate.finish(a.requestId);
  }
}

// After Sleeper took an accept/decline, mark the saved offer so FF Helper stops listing it.
async function markSavedOffer(a: TradeAction, r: TradeResult) {
  const status = handledStatus(a, r);
  if (!status || a.kind === 'propose') return;
  try {
    const link = await getLink();
    if (!link) return;
    const ref = doc(db, 'users', link.uid, 'pendingTrades', a.transactionId);
    if (!(await getDoc(ref)).exists()) return;
    const now = Date.now();
    await updateDoc(ref, { status, seenAt: now });
    lastWrite.set(a.transactionId, { at: now, status });
  } catch {
    // The next time Sleeper's page loads the trade, the new status is saved anyway.
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === 'trade') {
    if (sender.id !== chrome.runtime.id || !isAppPage(sender.url)) return;
    runTrade(msg.action).then(reply);
    return true;
  }
  // Trades only come from our own content script on sleeper.com.
  if (msg?.type === 'trades') {
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith('https://sleeper.com/')) return;
    const trades = (Array.isArray(msg.trades) ? msg.trades : []).slice(0, 200) as CapturedTrade[];
    // Offline or sign-in trouble: skip this batch; the next Sleeper response retries.
    remember(trades).then(() => saveTrades(trades)).catch(() => undefined);
    return;
  }
  // One-click connect from the FF Helper web app: first the account name for the confirmation
  // (read from the pairing record), then the claim once the person has confirmed.
  if ((msg?.type === 'peek' || msg?.type === 'claim') && sender.id === chrome.runtime.id && isAppPage(sender.url)) {
    (msg.type === 'peek' ? peekCode(String(msg.code ?? '')) : claimCode(String(msg.code ?? ''))).then(reply);
    return true;
  }
  // Everything else must come from one of this extension's own pages (the popup).
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(''))) return;
  if (msg?.type === 'claim') claimCode(String(msg.code ?? '')).then(reply);
  else if (msg?.type === 'unlink') unlinkHere().then(() => reply({ ok: true }));
  else if (msg?.type === 'status') status().then(reply);
  else return;
  return true; // reply comes later
});
