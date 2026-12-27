const DEFAULT_API_URL = "http://127.0.0.1:4000";

export function getApiBaseUrl(): string {
  return (
    process.env.EXPO_PUBLIC_API_URL ||
    process.env.VITE_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    DEFAULT_API_URL
  ).replace(/\/$/, "");
}

/** True for a server on this machine (development), false for the hosted server. */
export function isLocalApi(url: string): boolean {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url);
}

export type WakeState = "unknown" | "waking" | "awake";
let wakeState: WakeState = "unknown";
const wakeListeners = new Set<(s: WakeState) => void>();
const setWake = (s: WakeState) => {
  if (s === wakeState) return;
  wakeState = s;
  wakeListeners.forEach(fn => fn(s));
};
export const getWakeState = () => wakeState;
export function onWakeState(fn: (s: WakeState) => void): () => void {
  wakeListeners.add(fn);
  return () => wakeListeners.delete(fn);
}

/**
 * The free server sleeps when nobody uses it and takes about a minute to wake. Ping it when the
 * app opens so it's usually awake by the time it's needed. If it hasn't answered after
 * `bannerAfterMs`, the app shows "Waking up the server…" until it does (other screens may show
 * errors meanwhile). Fire and forget; never throws.
 */
export function wakeServer(base: string = getApiBaseUrl(), fetchFn: typeof fetch = fetch, bannerAfterMs = 2500): void {
  if (isLocalApi(base)) return;
  let answered = false;
  // unref: in Node (tests) a pending ping mustn't keep the process alive; browsers ignore it.
  const later = (fn: () => void, ms: number) => {
    const t: any = setTimeout(fn, ms);
    t?.unref?.();
    return t;
  };
  const timer = later(() => {
    if (!answered) setWake("waking");
  }, bannerAfterMs);
  const started = Date.now();
  const ping = (): void => {
    let p: Promise<Response>;
    try {
      p = Promise.resolve(fetchFn(`${base}/`));
    } catch {
      return;
    }
    p.then(r => {
      if (r.ok) {
        answered = true;
        clearTimeout(timer);
        setWake("awake");
      } else throw new Error(String(r.status));
    }).catch(() => {
      // Keep trying for about two minutes while it boots, then give up quietly.
      if (Date.now() - started < 120000) later(ping, 10000);
      else setWake("unknown");
    });
  };
  ping();
}
