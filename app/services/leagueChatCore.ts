// app/services/leagueChatCore.ts
// League chat rules with no Firebase or UI, so they can be tested.

export type Claim = { ownerId: string; uid: string; teamName: string; displayName: string };
export type CardPlayer = { id: string; name: string; position: string };
export type TradeCard = {
  fromOwnerId: string;
  toOwnerId: string;
  fromRosterId: number;
  toRosterId: number;
  fromGives: CardPlayer[];
  toGives: CardPlayer[];
};

export const MAX_MESSAGE_LENGTH = 1000;

export const leagueChatId = (leagueId: string) => `league_${leagueId}`;

/** Same id whoever starts the chat. */
export const dmChatId = (leagueId: string, a: string, b: string) => `dm_${leagueId}_${[a, b].sort().join('_')}`;

export function cleanText(text: string): string | null {
  const t = String(text ?? '').trim();
  return t.length === 0 || t.length > MAX_MESSAGE_LENGTH ? null : t;
}

/** The trade from the reader's side: what they give and get. Null for anyone not in the trade. */
export function cardForViewer(card: TradeCard, viewerOwnerId: string) {
  if (viewerOwnerId === card.fromOwnerId) {
    return { youGive: card.fromGives, youGet: card.toGives, partnerRosterId: card.toRosterId, mine: true };
  }
  if (viewerOwnerId === card.toOwnerId) {
    return { youGive: card.toGives, youGet: card.fromGives, partnerRosterId: card.fromRosterId, mine: false };
  }
  return null;
}

/** A chat is unread when its last message is someone else's and newer than when you last read it. */
export function isUnread(lastMessageAt: number | null, lastMessageFrom: string | null, lastReadAt: number | null, myUid: string): boolean {
  if (lastMessageAt == null || !lastMessageFrom || lastMessageFrom === myUid) return false;
  return lastReadAt == null || lastMessageAt > lastReadAt;
}

export const joinLink = (origin: string, base: string, leagueId: string) => `${origin}${base}/?join=${encodeURIComponent(leagueId)}`;

export function parseJoin(search: string): string | null {
  const id = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('join');
  return id && /^\d{1,30}$/.test(id) ? id : null;
}

export function visibleMessages<T extends { from: string }>(messages: T[], blocked: Set<string>): T[] {
  return blocked.size ? messages.filter(m => !blocked.has(m.from)) : messages;
}

/** Whoever claims that Sleeper team now (a team can change hands). */
export function dmPartnerFor(claims: Claim[], ownerId: string): Claim | null {
  return claims.find(c => c.ownerId === ownerId) ?? null;
}

/** A trade card from the database, cleaned up: wrong shapes are dropped so a bad card can't crash the chat. */
export function normalizeTradeCard(raw: any): TradeCard | null {
  if (!raw || typeof raw !== 'object') return null;
  if (!Array.isArray(raw.fromGives) || !Array.isArray(raw.toGives)) return null;
  const str = (v: any, fallback: string) => (typeof v === 'string' || typeof v === 'number' ? String(v) : fallback);
  const players = (list: any[]): CardPlayer[] =>
    list
      .filter(p => p && typeof p === 'object')
      .slice(0, 10)
      .map(p => ({ id: str(p.id, ''), name: str(p.name, 'Unknown player').slice(0, 60), position: str(p.position, '').slice(0, 6) }));
  const fromRosterId = Number(raw.fromRosterId);
  const toRosterId = Number(raw.toRosterId);
  if (!Number.isFinite(fromRosterId) || !Number.isFinite(toRosterId)) return null;
  if (typeof raw.fromOwnerId !== 'string' || typeof raw.toOwnerId !== 'string') return null;
  return { fromOwnerId: raw.fromOwnerId, toOwnerId: raw.toOwnerId, fromRosterId, toRosterId, fromGives: players(raw.fromGives), toGives: players(raw.toGives) };
}

/** The league chat, or a one-to-one chat whose partner still has a team claimed (so it has a row to open). */
export function reachableChat(chat: { kind: string; members: string[] }, claims: Claim[], myUid: string): boolean {
  if (chat.kind === 'league') return true;
  const other = chat.members.find(m => m !== myUid);
  return !!other && claims.some(c => c.uid === other);
}

/** You can edit or delete your own messages, unless already deleted or a join notice. */
export function canChangeMessage(m: { from: string; text: string; deleted?: boolean; system?: string }, myUid: string | null): boolean {
  return !!myUid && m.from === myUid && !m.deleted && !m.system;
}
