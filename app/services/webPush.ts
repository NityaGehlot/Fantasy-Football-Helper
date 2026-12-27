// app/services/webPush.ts
// Browser push for the web app: signs this browser up so the push job on GitHub
// (scripts/push/send.ts) can notify it even when FF Helper's tab is closed.

import { Platform } from 'react-native';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from './firebase';
import { subscriptionId, vapidKeyBytes, webPushFlagKey } from './webPushCore';

export type PushPrefs = { lineupCheck: boolean; tradeIdeas: boolean; messages: boolean };
export const DEFAULT_PUSH_PREFS: PushPrefs = { lineupCheck: true, tradeIdeas: true, messages: true };

const BASE = process.env.EXPO_BASE_URL ?? '';
const VAPID_PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY ?? '';

const nav = (): any => (globalThis as any).navigator;
const win = (): any => (globalThis as any).window;

export function webPushSupported(): boolean {
  // The design preview build stays out of push so it can't replace the real app's subscription
  if (process.env.EXPO_PUBLIC_PREVIEW === '1') return false;
  return Platform.OS === 'web' && !!nav()?.serviceWorker && !!win()?.PushManager;
}

/** iPhone/iPad Safari only allows push for apps added to the home screen. */
export function needsHomeScreen(): boolean {
  if (Platform.OS !== 'web') return false;
  const ua = String(nav()?.userAgent ?? '');
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && (nav()?.maxTouchPoints ?? 0) > 1);
  const standalone = win()?.matchMedia?.('(display-mode: standalone)')?.matches || nav()?.standalone === true;
  return ios && !standalone;
}

/** True when this account turned push on in this browser (the open tab then skips its own pop-ups). */
export function webPushOn(uid: string | null | undefined): boolean {
  if (!uid) return false;
  try {
    return Platform.OS === 'web' && win()?.localStorage?.getItem(webPushFlagKey(uid)) === '1';
  } catch {
    return false;
  }
}

function setFlag(uid: string, on: boolean) {
  try {
    if (on) win()?.localStorage?.setItem(webPushFlagKey(uid), '1');
    else win()?.localStorage?.removeItem(webPushFlagKey(uid));
  } catch {
    // private mode etc.
  }
}

async function registration(): Promise<any> {
  await nav().serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/` });
  return nav().serviceWorker.ready;
}

/** Sign this browser up for push. Call after notification permission is granted. */
export async function enableWebPush(uid: string): Promise<'subscribed' | 'unsupported' | 'denied' | 'no-key'> {
  if (!webPushSupported() || needsHomeScreen()) return 'unsupported';
  if (!VAPID_PUBLIC_KEY) return 'no-key';
  if ((globalThis as any).Notification?.permission !== 'granted') return 'denied';
  const reg = await registration();
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(VAPID_PUBLIC_KEY) }));
  const json = sub.toJSON();
  if (!json?.endpoint || !json?.keys?.p256dh || !json?.keys?.auth) return 'unsupported';
  await setDoc(doc(db, 'users', uid, 'pushSubscriptions', subscriptionId(json.endpoint)), {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
    createdAt: Date.now(),
  });
  setFlag(uid, true);
  return 'subscribed';
}

/** Stop push for this browser (also called before signing out, while the account can still delete it). */
export async function disableWebPush(uid: string | null): Promise<void> {
  if (uid) setFlag(uid, false);
  if (!webPushSupported()) return;
  const reg = await nav().serviceWorker.getRegistration(`${BASE}/`).catch(() => null);
  const sub = await reg?.pushManager?.getSubscription().catch(() => null);
  if (!sub) return;
  if (uid) await deleteDoc(doc(db, 'users', uid, 'pushSubscriptions', subscriptionId(sub.endpoint))).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

export async function loadPushPrefs(uid: string): Promise<PushPrefs> {
  const snap = await getDoc(doc(db, 'users', uid)).catch(() => null);
  const p = snap?.data()?.pushPrefs ?? {};
  return { lineupCheck: p.lineupCheck !== false, tradeIdeas: p.tradeIdeas !== false, messages: p.messages !== false };
}

export async function savePushPrefs(uid: string, prefs: PushPrefs): Promise<void> {
  await setDoc(doc(db, 'users', uid), { pushPrefs: prefs }, { merge: true });
}

/** Tapped pushes while the app is already open arrive as a message from the service worker. */
export function onServiceWorkerOpen(handler: (search: string) => void): () => void {
  if (!webPushSupported()) return () => undefined;
  const listener = (e: any) => {
    if (e?.data?.type === 'ffh-open' && typeof e.data.search === 'string') handler(e.data.search);
  };
  nav().serviceWorker.addEventListener('message', listener);
  return () => nav().serviceWorker.removeEventListener('message', listener);
}
