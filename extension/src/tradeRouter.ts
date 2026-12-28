// extension/src/tradeRouter.ts
// Background-worker helpers for trade actions: which Sleeper tab runs the request, and only one
// action at a time. Pure code (unit-tested in tests/extension).

export type TabLike = { id?: number; url?: string; active?: boolean; lastAccessed?: number };

const onSleeper = (url: string | undefined) => {
  try {
    const u = new URL(String(url));
    return u.protocol === 'https:' && u.hostname === 'sleeper.com';
  } catch {
    return false;
  }
};

/** A sleeper.com tab, preferring a league page, then the active tab, then the most recently used. */
export function pickSleeperTab(tabs: TabLike[]): number | null {
  const ok = tabs.filter(t => typeof t.id === 'number' && onSleeper(t.url));
  if (!ok.length) return null;
  const score = (t: TabLike) => [new URL(String(t.url)).pathname.startsWith('/leagues/') ? 1 : 0, t.active ? 1 : 0, t.lastAccessed ?? 0];
  ok.sort((a, b) => {
    const x = score(a), y = score(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
    return 0;
  });
  return ok[0].id as number;
}

/** One trade action at a time. */
export function createTradeGate() {
  let current: string | null = null;
  return {
    start(requestId: string): boolean {
      if (current) return false;
      current = requestId;
      return true;
    },
    finish(requestId: string): void {
      if (current === requestId) current = null;
    },
  };
}
