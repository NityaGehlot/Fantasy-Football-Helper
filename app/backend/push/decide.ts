// app/backend/push/decide.ts
// What the push sender sends, and when (pure code, no I/O).

const MIN = 60 * 1000;
// Runs come every ~15 minutes and can be late, so any run 45-100 minutes before kickoff sends
// (once: pushState remembers it).
const WINDOW_FROM = 45 * MIN;
const WINDOW_TO = 100 * MIN;

/** The earliest kickoff 45-100 minutes from now that hasn't had its lineup push yet. */
export function kickoffDue(kickoffs: string[], now: number, sent: Set<string>): string | null {
  const due = [...new Set(kickoffs)]
    .filter(k => !sent.has(k))
    .filter(k => {
      const until = Date.parse(k) - now;
      return until >= WINDOW_FROM && until <= WINDOW_TO;
    })
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return due[0] ?? null;
}

/** Worth a push: swaps that gain points, a starter who can't play, or an empty starting spot. */
export function lineupNeedsAction(check: { swaps: { gain: number }[]; problems?: string[]; emptySlots?: string[] }): boolean {
  const gain = check.swaps.reduce((s, x) => s + (Number(x.gain) || 0), 0);
  return gain > 0 || (check.problems?.length ?? 0) > 0 || (check.emptySlots?.length ?? 0) > 0;
}

/** Same trade, whatever order the players are listed in. */
export function ideaFingerprint(idea: { give: { id: string }[]; get: { id: string }[] }): string {
  const ids = (ps: { id: string }[]) => ps.map(p => String(p.id)).sort().join(',');
  return `${ids(idea.give)}>${ids(idea.get)}`;
}

/** The best (first-ranked) idea not sent before. */
export function newBestIdea<T extends { give: { id: string }[]; get: { id: string }[] }>(ideas: T[], sent: Set<string>): T | null {
  return ideas.find(i => !sent.has(ideaFingerprint(i))) ?? null;
}

/** 10pm-8am US Eastern: no trade pushes. */
export function inQuietHours(now: number): boolean {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date(now)));
  return hour >= 22 || hour < 8;
}

export function lineupPushText(leagueName: string, swaps: number, gain: number, problem?: string): { title: string; body: string } {
  const title = `Lineup check · ${leagueName}`;
  if (swaps > 0 && gain > 0) {
    return { title, body: `Make ${swaps} swap${swaps === 1 ? '' : 's'} for +${gain.toFixed(1)} projected points before kickoff.` };
  }
  return { title, body: problem || 'Games start in 90 minutes. Check your lineup before kickoff.' };
}

export function tradePushText(leagueName: string, idea: { give: { name: string }[]; get: { name: string }[]; myGain: number }): { title: string; body: string } {
  const names = (ps: { name: string }[]) => ps.map(p => p.name).join(' and ');
  return {
    title: `New trade idea · ${leagueName}`,
    body: `Your ${names(idea.give)} for ${names(idea.get)}: +${idea.myGain.toFixed(1)} pts/wk for your lineup.`,
  };
}

/** A league worth pushing for: this NFL season's, and not finished. */
export function leagueIsCurrent(league: { season?: string | number; status?: string } | null, state: { season?: string | number } | null): boolean {
  if (!league) return false;
  if (league.status === 'complete') return false;
  if (state?.season != null && league.season != null) return String(league.season) === String(state.season);
  return true;
}

/** After a lineup push: every kickoff up to 100 minutes away is covered by it. */
export function kickoffsToMark(kickoffs: string[], now: number): string[] {
  return [...new Set(kickoffs)].filter(k => {
    const until = Date.parse(k) - now;
    return until > 0 && until <= WINDOW_TO;
  }).sort();
}

// Browser push services (Chrome/Edge/Android, Firefox, Windows, Safari). Anything else is refused,
// so nobody can point the sender at their own server.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/, /^web\.push\.apple\.com$/];

export function allowedPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && PUSH_HOSTS.some(h => h.test(u.hostname));
  } catch {
    return false;
  }
}
