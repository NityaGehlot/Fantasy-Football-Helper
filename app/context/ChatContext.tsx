// app/context/ChatContext.tsx
// League chat for the active league: claims your team, keeps chats, unread counts and blocks live,
// and pops up new messages for chats you don't have open.

import React, { createContext, ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useFantasy } from './FantasyContext';
import { auth } from '../services/firebase';
import { getLeagueUsers } from '../services/sleeperAPI';
import { showNow } from '../services/pushNotifications';
import {
  claimTeam,
  listenBlocked,
  listenChatStates,
  listenClaims,
  listenMyChats,
  markRead,
  type ChatState,
  type ChatSummary,
} from '../services/leagueChat';
import { isUnread, reachableChat, type Claim } from '../services/leagueChatCore';

export type ClaimStatus = 'none' | 'claiming' | 'claimed' | { takenBy: string } | 'error';

type ChatContextType = {
  leagueId: string | null;
  myUid: string | null;
  claims: Claim[];
  myClaim: Claim | null;
  claimStatus: ClaimStatus;
  chats: ChatSummary[];
  states: Record<string, ChatState>;
  unreadCount: number;
  unread: (chat: ChatSummary) => boolean;
  blocked: Set<string>;
  // The chat on screen right now (so it's marked read and doesn't pop up)
  activeChatId: string | null;
  setActiveChatId: (id: string | null) => void;
  retryClaim: () => void;
};

const ChatContext = createContext<ChatContextType | undefined>(undefined);

export function ChatProvider({ children }: { children: ReactNode }) {
  const { myTeam, activeLeagueId } = useFantasy();
  const uid = auth.currentUser?.uid ?? null;
  const leagueId = activeLeagueId ?? null;
  const [claims, setClaims] = useState<Claim[]>([]);
  const [claimStatus, setClaimStatus] = useState<ClaimStatus>('none');
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [states, setStates] = useState<Record<string, ChatState>>({});
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [claimNonce, setClaimNonce] = useState(0);

  // Claim your team in this league (first claim wins).
  useEffect(() => {
    if (!uid || !leagueId || !myTeam || myTeam.leagueId !== leagueId) {
      setClaimStatus('none');
      return;
    }
    let cancelled = false;
    setClaimStatus('claiming');
    (async () => {
      try {
        const users: any[] = (await getLeagueUsers(leagueId).catch(() => [])) ?? [];
        const me = users.find(u => String(u.user_id) === String(myTeam.ownerId));
        const r = await claimTeam(uid, leagueId, {
          ownerId: String(myTeam.ownerId),
          teamName: myTeam.teamName || me?.metadata?.team_name || me?.display_name || 'Team',
          displayName: me?.display_name || myTeam.teamName || 'Someone',
        });
        if (!cancelled) setClaimStatus(r === 'claimed' || r === 'mine' ? 'claimed' : r);
      } catch {
        if (!cancelled) setClaimStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uid, leagueId, myTeam?.ownerId, myTeam?.leagueId, claimNonce]);

  useEffect(() => {
    if (!uid || !leagueId) {
      setClaims([]);
      return;
    }
    return listenClaims(leagueId, setClaims);
  }, [uid, leagueId]);

  const myClaim = useMemo(() => claims.find(c => c.uid === uid) ?? null, [claims, uid]);

  useEffect(() => {
    if (!uid || !leagueId || !myClaim) {
      setChats([]);
      return;
    }
    return listenMyChats(uid, leagueId, setChats);
  }, [uid, leagueId, !!myClaim]);

  useEffect(() => (uid ? listenChatStates(uid, setStates) : undefined), [uid]);
  useEffect(() => (uid ? listenBlocked(uid, setBlocked) : undefined), [uid]);

  const unread = (c: ChatSummary) =>
    !!uid &&
    c.id !== activeChatId &&
    reachableChat(c, claims, uid) &&
    !(c.lastMessageFrom && blocked.has(c.lastMessageFrom)) &&
    isUnread(c.lastMessageAt, c.lastMessageFrom, states[c.id]?.lastReadAt ?? null, uid);
  const unreadCount = chats.filter(unread).length;

  // The chat on screen: mark read whenever something new arrives.
  const active = chats.find(c => c.id === activeChatId);
  useEffect(() => {
    if (uid && activeChatId) markRead(uid, activeChatId).catch(() => undefined);
  }, [uid, activeChatId, active?.lastMessageAt]);

  // Pop up new messages in chats you don't have open (not muted, not blocked), once per chat a minute.
  const seenAt = useRef<Record<string, number>>({});
  const poppedAt = useRef<Record<string, number>>({});
  const firstLoad = useRef(true);
  useEffect(() => {
    if (!uid) return;
    const claimName = (u: string | null) => claims.find(c => c.uid === u)?.teamName ?? 'Someone';
    for (const c of chats) {
      const at = c.lastMessageAt ?? 0;
      const before = seenAt.current[c.id];
      seenAt.current[c.id] = at;
      if (firstLoad.current || before === undefined || at <= before) continue;
      if (c.id === activeChatId || states[c.id]?.muted || !unread(c)) continue;
      if (Date.now() - (poppedAt.current[c.id] ?? 0) < 60_000) continue;
      poppedAt.current[c.id] = Date.now();
      const title = c.kind === 'league' ? 'League chat' : claimName(c.lastMessageFrom);
      showNow(title, c.lastMessagePreview.slice(0, 80), { chatId: c.id }).catch(() => undefined);
    }
    if (chats.length) firstLoad.current = false;
  }, [chats]);

  return (
    <ChatContext.Provider
      value={{
        leagueId,
        myUid: uid,
        claims,
        myClaim,
        claimStatus,
        chats,
        states,
        unreadCount,
        unread,
        blocked,
        activeChatId,
        setActiveChatId,
        retryClaim: () => setClaimNonce(n => n + 1),
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export const useChat = () => {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used within ChatProvider');
  return ctx;
};
