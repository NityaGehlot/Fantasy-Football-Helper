// app/services/leagueChat.ts
// League chat in Firestore: team claims, chats, messages, read state, mutes and blocks.
// Who may read or write what is enforced by firestore.rules.

import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { cleanText, dmChatId, leagueChatId, normalizeTradeCard, type Claim, type TradeCard } from './leagueChatCore';

export type ChatSummary = {
  id: string;
  leagueId: string;
  kind: 'league' | 'dm';
  members: string[];
  ownerIds: Record<string, string>;
  lastMessageAt: number | null;
  lastMessageFrom: string | null;
  lastMessagePreview: string;
};

export type ChatMessage = {
  id: string;
  from: string;
  text: string;
  trade?: TradeCard;
  system?: 'join';
  createdAt: number | null;
  deleted?: boolean;
  editedAt?: number | null;
};

export type ChatState = { lastReadAt: number | null; muted: boolean };

const millis = (v: any): number | null => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : null);

const toSummary = (id: string, d: any): ChatSummary => ({
  id,
  leagueId: String(d?.leagueId ?? ''),
  kind: d?.kind === 'dm' ? 'dm' : 'league',
  members: Array.isArray(d?.members) ? d.members.map(String) : [],
  ownerIds: d?.ownerIds ?? {},
  lastMessageAt: millis(d?.lastMessageAt),
  lastMessageFrom: d?.lastMessageFrom ?? null,
  lastMessagePreview: String(d?.lastMessagePreview ?? ''),
});

// ---------- Claims ----------

export async function claimTeam(
  uid: string,
  leagueId: string,
  team: { ownerId: string; teamName: string; displayName: string }
): Promise<'claimed' | 'mine' | { takenBy: string }> {
  const claimRef = doc(db, 'leagueMembers', leagueId, 'claims', team.ownerId);
  const existing = await getDoc(claimRef);
  if (existing.exists()) {
    const c = existing.data() as any;
    if (c.uid === uid) return 'mine';
    // Taken: let go of any other team you held here, so you never show up as the wrong team.
    const mineNow = await getDoc(doc(db, 'leagueMembers', leagueId, 'uids', uid)).catch(() => null);
    if (mineNow?.exists()) await releaseClaim(uid, leagueId, String((mineNow.data() as any).ownerId)).catch(() => undefined);
    return { takenBy: String(c.displayName || c.teamName || 'someone else') };
  }
  // One batch: drop your old claim in this league (switching teams) and take the new one.
  const mine = await getDoc(doc(db, 'leagueMembers', leagueId, 'uids', uid));
  const oldOwnerId = mine.exists() ? String((mine.data() as any).ownerId) : null;
  const batch = writeBatch(db);
  if (oldOwnerId) {
    batch.delete(doc(db, 'leagueMembers', leagueId, 'claims', oldOwnerId));
    batch.delete(doc(db, 'leagueMembers', leagueId, 'uids', uid));
  }
  batch.set(claimRef, {
    uid,
    teamName: team.teamName.slice(0, 80),
    displayName: team.displayName.slice(0, 80),
    claimedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'leagueMembers', leagueId, 'uids', uid), { ownerId: team.ownerId, claimedAt: serverTimestamp() });
  await batch.commit();

  // Make sure the league chat exists. The "joined as" notice is posted by the server job.
  const chatId = leagueChatId(leagueId);
  const chat = await getDoc(doc(db, 'chats', chatId)).catch(() => null);
  if (chat && !chat.exists()) {
    await setDoc(doc(db, 'chats', chatId), {
      leagueId, kind: 'league', members: [], ownerIds: {}, lastMessageAt: null, lastMessageFrom: null, lastMessagePreview: '',
    }).catch(() => undefined); // someone else may have just created it
  }
  return 'claimed';
}

export async function releaseClaim(uid: string, leagueId: string, ownerId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'leagueMembers', leagueId, 'claims', ownerId));
  batch.delete(doc(db, 'leagueMembers', leagueId, 'uids', uid));
  await batch.commit();
}

export function listenClaims(leagueId: string, cb: (claims: Claim[]) => void): () => void {
  return onSnapshot(
    collection(db, 'leagueMembers', leagueId, 'claims'),
    snap => cb(snap.docs.map(d => ({ ownerId: d.id, uid: String(d.data().uid), teamName: String(d.data().teamName ?? ''), displayName: String(d.data().displayName ?? '') }))),
    () => cb([])
  );
}

// ---------- Chats ----------

/** Your one-to-one chats in this league plus the league chat. */
export function listenMyChats(uid: string, leagueId: string, cb: (chats: ChatSummary[]) => void): () => void {
  let dms: ChatSummary[] = [];
  let league: ChatSummary | null = null;
  const emit = () => cb([...(league ? [league] : []), ...dms]);
  const off1 = onSnapshot(
    query(collection(db, 'chats'), where('members', 'array-contains', uid)),
    snap => {
      dms = snap.docs.map(d => toSummary(d.id, d.data())).filter(c => c.leagueId === leagueId);
      emit();
    },
    () => { dms = []; emit(); }
  );
  const off2 = onSnapshot(
    doc(db, 'chats', leagueChatId(leagueId)),
    snap => {
      league = snap.exists() ? toSummary(snap.id, snap.data()) : null;
      emit();
    },
    () => { league = null; emit(); }
  );
  return () => { off1(); off2(); };
}

/** Open (or create) the one-to-one chat between two claimed teams. */
export async function ensureDmChat(leagueId: string, me: Claim, them: Claim): Promise<string> {
  const id = dmChatId(leagueId, me.uid, them.uid);
  const ref = doc(db, 'chats', id);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    const members = [me.uid, them.uid].sort();
    await setDoc(ref, {
      leagueId, kind: 'dm', members, ownerIds: { [me.uid]: me.ownerId, [them.uid]: them.ownerId },
      lastMessageAt: null, lastMessageFrom: null, lastMessagePreview: '',
    });
  }
  return id;
}

// ---------- Messages ----------

export function listenMessages(chatId: string, cb: (messages: ChatMessage[]) => void, limit = 50): () => void {
  return onSnapshot(
    query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt'), limitToLast(limit)),
    snap =>
      cb(
        snap.docs.map(d => {
          const m = d.data() as any;
          return {
            id: d.id,
            from: String(m.from),
            text: String(m.text ?? ''),
            trade: normalizeTradeCard(m.trade) ?? undefined,
            system: m.system === 'join' ? 'join' : undefined,
            createdAt: millis(m.createdAt),
            deleted: m.deleted === true,
            editedAt: millis(m.editedAt),
          };
        })
      ),
    () => cb([])
  );
}

export async function sendMessage(chatId: string, uid: string, text: string, trade?: TradeCard): Promise<void> {
  const clean = cleanText(text || (trade ? 'Trade idea' : ''));
  if (!clean) throw new Error('Messages need 1 to 1,000 characters.');
  await addDoc(collection(db, 'chats', chatId, 'messages'), {
    from: uid,
    text: clean,
    ...(trade ? { trade } : {}),
    createdAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'chats', chatId), {
    lastMessageAt: serverTimestamp(),
    lastMessageFrom: uid,
    lastMessagePreview: clean.slice(0, 120),
  }).catch(() => undefined);
}

export async function editMessage(chatId: string, messageId: string, text: string): Promise<void> {
  const clean = cleanText(text);
  if (!clean) throw new Error('Messages need 1 to 1,000 characters.');
  await updateDoc(doc(db, 'chats', chatId, 'messages', messageId), { text: clean, editedAt: serverTimestamp() });
  // Keep the chat list's preview in step when it was the newest message.
  const newest = await getDocs(query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'desc'), limit(1))).catch(() => null);
  if (newest?.docs[0]?.id === messageId) {
    await updateDoc(doc(db, 'chats', chatId), { lastMessagePreview: clean.slice(0, 120) }).catch(() => undefined);
  }
}

export async function deleteMessage(chatId: string, messageId: string): Promise<void> {
  await updateDoc(doc(db, 'chats', chatId, 'messages', messageId), { deleted: true, text: '', trade: deleteField() });
  // If it was the newest message, don't leave its text in the chat list or in a push.
  const newest = await getDocs(query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'desc'), limit(1))).catch(() => null);
  if (newest?.docs[0]?.id === messageId) {
    await updateDoc(doc(db, 'chats', chatId), { lastMessagePreview: 'Message deleted' }).catch(() => undefined);
  }
}

// ---------- Read state, mute, block ----------

export function listenChatStates(uid: string, cb: (states: Record<string, ChatState>) => void): () => void {
  return onSnapshot(
    collection(db, 'users', uid, 'chatState'),
    snap => {
      const out: Record<string, ChatState> = {};
      snap.docs.forEach(d => (out[d.id] = { lastReadAt: millis(d.data().lastReadAt), muted: d.data().muted === true }));
      cb(out);
    },
    () => cb({})
  );
}

export const markRead = (uid: string, chatId: string) =>
  setDoc(doc(db, 'users', uid, 'chatState', chatId), { lastReadAt: serverTimestamp() }, { merge: true });

export const setMuted = (uid: string, chatId: string, muted: boolean) =>
  setDoc(doc(db, 'users', uid, 'chatState', chatId), { muted }, { merge: true });

export function listenBlocked(uid: string, cb: (blocked: Set<string>) => void): () => void {
  return onSnapshot(collection(db, 'users', uid, 'blocked'), snap => cb(new Set(snap.docs.map(d => d.id))), () => cb(new Set()));
}

export const blockUser = (uid: string, other: string) => setDoc(doc(db, 'users', uid, 'blocked', other), { at: serverTimestamp() });
export const unblockUser = (uid: string, other: string) => deleteDoc(doc(db, 'users', uid, 'blocked', other));

/** Leaving a league in FF Helper: let go of your team claim there (if you have one). */
export async function releaseMyClaim(uid: string, leagueId: string): Promise<void> {
  const mine = await getDoc(doc(db, 'leagueMembers', leagueId, 'uids', uid));
  if (mine.exists()) await releaseClaim(uid, leagueId, String((mine.data() as any).ownerId));
}
