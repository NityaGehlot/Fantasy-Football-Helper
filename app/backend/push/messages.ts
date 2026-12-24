// app/backend/push/messages.ts
// Who gets a push for unread league-chat messages, and which team claims are fake.
// Pure: the job in scripts/push/send.ts gathers the data and sends.

const WAIT_MS = 2 * 60_000; // give people a moment: they may be reading in the app already

export type ChatForPush = {
  id: string;
  leagueName: string;
  senderName: string;
  lastMessageAt: number;
  lastMessageFrom: string;
  preview: string;
  recipients: {
    uid: string;
    muted: boolean;
    blockedSender: boolean;
    prefsOn: boolean;
    notifiedAt: number | null;
    lastReadAt: number | null;
    unread: number;
  }[];
};

export type MessagePush = { uid: string; chatId: string; title: string; body: string; url: string; lastMessageAt: number };

export function messagePushes(chats: ChatForPush[], now: number): MessagePush[] {
  const out: MessagePush[] = [];
  for (const c of chats) {
    if (now - c.lastMessageAt < WAIT_MS) continue;
    const preview = c.preview.slice(0, 80);
    for (const r of c.recipients) {
      if (r.unread <= 0 || !worthCounting(r, c.lastMessageAt, c.lastMessageFrom)) continue;
      out.push({
        uid: r.uid,
        chatId: c.id,
        title: `${c.leagueName} · ${c.senderName}`,
        body: r.unread > 1 ? `${r.unread} new messages: ${preview}` : preview,
        url: `?open=chat&chat=${c.id}`,
        lastMessageAt: c.lastMessageAt,
      });
    }
  }
  return out;
}

/** Claimed Sleeper owner ids that aren't actually in the league. */
export function fakeClaims(claims: { ownerId: string }[], leagueUserIds: Set<string>): string[] {
  return claims.map(c => c.ownerId).filter(id => !leagueUserIds.has(id));
}

type RecipientInfo = Omit<ChatForPush['recipients'][number], 'unread'>;

/**
 * Whether this person could get a push for the chat at all; the job checks this before it
 * counts unread messages (the costly part). One push per chat until they read it: after a
 * push, nothing more until they've opened the chat again.
 */
export function worthCounting(r: RecipientInfo, lastMessageAt: number, lastMessageFrom: string): boolean {
  if (r.uid === lastMessageFrom || r.muted || r.blockedSender || !r.prefsOn) return false;
  if (r.lastReadAt !== null && r.lastReadAt >= lastMessageAt) return false;
  if (r.notifiedAt !== null && (r.notifiedAt >= lastMessageAt || r.lastReadAt === null || r.lastReadAt < r.notifiedAt)) return false;
  return true;
}
