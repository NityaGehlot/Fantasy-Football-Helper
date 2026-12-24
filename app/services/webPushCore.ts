// app/services/webPushCore.ts
// Pure helpers for browser push (no DOM, no Firebase), so they can be tested.

/** A short id for a push subscription, stable for the same browser endpoint. */
export function subscriptionId(endpoint: string): string {
  // Two FNV-1a 32-bit hashes with different seeds: 16 hex characters.
  const fnv = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < endpoint.length; i++) {
      h ^= endpoint.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  };
  return fnv(0x811c9dc5) + fnv(0x2f6b3a1d);
}

/** Per-account memory that this browser is signed up for push. */
export function webPushFlagKey(uid: string): string {
  return `ffh_webpush_v2:${uid}`;
}

export type OpenTarget = { screen: 'lineup-check' | 'trades'; leagueId?: string } | { screen: 'chat'; chatId: string };

/** What a tapped push asks to open (`?open=trades&league=123`). */
export function openTarget(search: string): OpenTarget | null {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const screen = q.get('open');
  if (screen === 'chat') {
    const chatId = q.get('chat') ?? '';
    return /^(league_\d{1,30}|dm_\d{1,30}_[A-Za-z0-9]{1,128}_[A-Za-z0-9]{1,128})$/.test(chatId) ? { screen, chatId } : null;
  }
  if (screen !== 'lineup-check' && screen !== 'trades') return null;
  const leagueId = q.get('league');
  return leagueId ? { screen, leagueId } : { screen };
}

/** With web push on, these come as real pushes, so the open tab doesn't pop them up too. */
export function skipLocalPopup(n: { id: string; kind: string }, webPushOn: boolean): boolean {
  if (!webPushOn) return false;
  return n.kind === 'lineup_check' || n.id.startsWith('trade:');
}

/** The VAPID public key (base64url text) as bytes, for pushManager.subscribe. */
export function vapidKeyBytes(key: string): Uint8Array {
  const b64 = key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (key.length % 4)) % 4);
  const raw = atob(b64);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
