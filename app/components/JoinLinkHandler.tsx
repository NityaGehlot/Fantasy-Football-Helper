// app/components/JoinLinkHandler.tsx
// Opening an invite link (?join={leagueId}) adds that league to your account, switches to it
// and opens the Fantasy tab so you can pick your team. Web only.

import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useFantasy } from '../context/FantasyContext';
import { parseJoin } from '../services/leagueChatCore';
import { openTab } from '../navigationRef';

export default function JoinLinkHandler() {
  const { leagues, leaguesLoaded, addLeague, setActiveLeagueId } = useFantasy();
  const done = useRef(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || done.current || !leaguesLoaded) return;
    const loc = (globalThis as any)?.location;
    const id = loc ? parseJoin(String(loc.search ?? '')) : null;
    if (!id) return;
    done.current = true;
    // Strip ?join= from the address bar so a refresh doesn't repeat it.
    try {
      const url = new URL(loc.href);
      url.searchParams.delete('join');
      (globalThis as any).history?.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {}
    (async () => {
      try {
        if (!leagues.some(l => l.leagueId === id)) await addLeague(id);
        setActiveLeagueId(id);
        openTab('Fantasy');
      } catch {
        // bad or private league id: addLeague shows its own error
      }
    })();
  }, [leaguesLoaded]);

  return null;
}
