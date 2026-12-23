// extension/src/messages.ts
// The message the page script sends to the relay script (window.postMessage), and its check.

import type { CapturedTrade } from './capture';

export const RELAY_TAG = 'ffh-trades-v1';
const MAX = 200;

export type RelayMessage = { tag: typeof RELAY_TAG; trades: CapturedTrade[]; seenGraphql: boolean };

export function isRelayMessage(data: unknown): data is RelayMessage {
  const d = data as any;
  return !!d && typeof d === 'object' && d.tag === RELAY_TAG && Array.isArray(d.trades) && d.trades.length <= MAX && typeof d.seenGraphql === 'boolean';
}

// One-click connect: the FF Helper app page asks the extension (through app-bridge.ts) to link
// this browser with a fresh pairing code. `label` names the account so the person can confirm.
export const PAIR_TAG = 'ffh-pair-v1';
export const PAIR_RESULT_TAG = 'ffh-pair-result-v1';
export const INSTALLED_ATTR = 'data-ffh-extension';

export type PairRequest = { tag: typeof PAIR_TAG; code: string; label: string };

export function isPairRequest(data: unknown): data is PairRequest {
  const d = data as any;
  return (
    !!d && typeof d === 'object' && d.tag === PAIR_TAG &&
    typeof d.code === 'string' && /^[A-HJ-NP-Z2-9]{8}$/.test(d.code) &&
    typeof d.label === 'string' && d.label.length > 0 && d.label.length <= 60
  );
}

// Pages the one-click connect works from: the FF Helper web app. Add the app's own web address
// here (and to manifest.json's app-bridge matches) once it's hosted online.
export const APP_HOSTS = ['localhost', '127.0.0.1'];

export function isAppPage(url: string | undefined): boolean {
  try {
    const u = new URL(String(url));
    return (u.protocol === 'http:' || u.protocol === 'https:') && APP_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}

/** The confirmation shown before one-click connect: the account name comes from the pairing
 * record (read by the extension, not supplied by the page), plus the site that asked. */
export function pairConfirmText(accountLabel: string, host: string): string {
  return `${host} wants to connect this browser's FF Helper extension to ${accountLabel}'s account.\n\nIt will send the pending trades you see on sleeper.com to that account. Connect?`;
}
