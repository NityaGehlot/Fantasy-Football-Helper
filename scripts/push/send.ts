// scripts/push/send.ts
// Sends FF Helper's browser push notifications. Run by .github/workflows/push-notifications.yml:
//   MODE=lineup  -> lineup check 80-100 minutes before each kickoff
//   MODE=trades  -> new trade ideas
//   MODE=messages -> unread league chat messages (and removes fake team claims)
// Needs secrets FIREBASE_SERVICE_ACCOUNT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// Logs counts only: never endpoints, user ids or names.

import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import webpush from 'web-push';
import { runPush, type PushTarget, type SenderDeps } from '../../app/backend/push/sender';
import { allowedPushEndpoint, leagueIsCurrent } from '../../app/backend/push/decide';
import { getLineupCheck } from '../../app/backend/services/lineupCheck';
import { tradeIdeasFor } from '../../app/backend/services/tradeIdeasFor';
import { getLeague, getLeagueUsers, getNflState } from '../../app/backend/services/sleeperServer';
import { fakeClaims, messagePushes, worthCounting, type ChatForPush } from '../../app/backend/push/messages';
import type { Firestore } from 'firebase-admin/firestore';

// Limits per account, so one account can't slow the run down for everyone.
const MAX_SUBSCRIPTIONS = 5;
const MAX_LEAGUES = 10;
const SEND_TIMEOUT_MS = 10_000;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  const mode = process.env.MODE;
  if (mode !== 'lineup' && mode !== 'trades' && mode !== 'messages') fail('MODE must be "lineup", "trades" or "messages"');

  let account: any;
  try {
    account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '');
  } catch {
    fail('FIREBASE_SERVICE_ACCOUNT secret is missing or not valid JSON');
  }
  if (!account?.project_id || !account?.private_key) fail('FIREBASE_SERVICE_ACCOUNT secret is missing or not valid JSON');
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) fail('VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT secrets are required');
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  initializeApp({ credential: cert(account) });
  const db = getFirestore();

  // Everyone with at least one browser signed up for push.
  const subsSnap = await db.collectionGroup('pushSubscriptions').get();
  const byUser = new Map<string, PushTarget['subscriptions']>();
  for (const d of subsSnap.docs) {
    const uid = d.ref.parent.parent?.id;
    const data = d.data();
    if (!uid || !data?.endpoint || !data?.keys?.p256dh || !data?.keys?.auth) continue;
    if (!allowedPushEndpoint(String(data.endpoint))) continue;
    const list = byUser.get(uid) ?? [];
    if (list.length >= MAX_SUBSCRIPTIONS) continue;
    list.push({ id: d.id, endpoint: String(data.endpoint), keys: { p256dh: String(data.keys.p256dh), auth: String(data.keys.auth) } });
    byUser.set(uid, list);
  }

  if (mode === 'messages') return runMessages(db, byUser);

  const leagueNames = new Map<string, string>();
  const targets: PushTarget[] = [];
  for (const [uid, subscriptions] of byUser) {
    const userDoc = await db.doc(`users/${uid}`).get();
    const prefs = userDoc.data()?.pushPrefs ?? {};
    const leaguesSnap = await db.collection(`users/${uid}/leagues`).get();
    const leagues = leaguesSnap.docs
      .map(d => ({ id: d.id, ...d.data() } as any))
      .filter(l => l.favoriteTeamOwnerId)
      .slice(0, MAX_LEAGUES)
      .map(l => {
        if (l.name) leagueNames.set(String(l.leagueId ?? l.id), String(l.name));
        return {
          leagueId: String(l.leagueId ?? l.id),
          ownerId: String(l.favoriteTeamOwnerId),
          untouchable: Array.isArray(l.untouchable) ? l.untouchable.map(String) : [],
        };
      });
    targets.push({ uid, subscriptions, leagues, prefs: { lineupCheck: prefs.lineupCheck !== false, tradeIdeas: prefs.tradeIdeas !== false } });
  }

  const state = await getNflState().catch(() => null);
  const currentCache = new Map<string, Promise<boolean>>();
  const nameOf = (leagueId: string, fallback?: string) => leagueNames.get(leagueId) ?? fallback ?? 'your league';

  const deps: SenderDeps = {
    lineupCheck: async (leagueId, ownerId) => {
      const c = await getLineupCheck(leagueId, undefined, ownerId);
      return { leagueName: nameOf(leagueId), swaps: c.swaps, problems: c.problems, emptySlots: c.emptySlots, kickoffs: c.kickoffs, degraded: c.degraded };
    },
    tradeIdeas: async (leagueId, ownerId, untouchable) => {
      const r = await tradeIdeasFor(leagueId, { ownerId, untouchable });
      return { leagueName: nameOf(leagueId, r.leagueName), open: r.deadline.open, ideas: r.ideas };
    },
    leagueCurrent: leagueId => {
      if (!currentCache.has(leagueId)) {
        // A Sleeper error here throws, so the run counts it as a failed team instead of hiding it.
        currentCache.set(leagueId, getLeague(leagueId).then((l: any) => leagueIsCurrent(l, state)));
      }
      return currentCache.get(leagueId)!;
    },
    getState: async (uid, key) => {
      const d = await db.doc(`users/${uid}/pushState/${key}`).get();
      const v = d.data()?.values;
      return Array.isArray(v) ? v.map(String) : [];
    },
    setState: async (uid, key, values) => {
      await db.doc(`users/${uid}/pushState/${key}`).set({ values, updatedAt: new Date() });
    },
    send: async (sub, payload) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), { TTL: 60 * 60, timeout: SEND_TIMEOUT_MS });
        return 'ok';
      } catch (err: any) {
        return err?.statusCode === 404 || err?.statusCode === 410 ? 'gone' : 'error';
      }
    },
    removeSubscription: async (uid, id) => {
      await db.doc(`users/${uid}/pushSubscriptions/${id}`).delete();
    },
    now: () => Date.now(),
  };

  const r = await runPush(mode, targets, deps);
  console.log(`${mode}: ${targets.length} people, ${r.checked} teams checked, ${r.sent} notifications sent, ${r.removed} expired subscriptions removed, ${r.failed} teams skipped after errors`);
}

async function sendTo(db: Firestore, uid: string, subs: PushTarget['subscriptions'], payload: { title: string; body: string; url: string }) {
  let sent = 0;
  let removed = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), { TTL: 60 * 60, timeout: SEND_TIMEOUT_MS });
      sent++;
    } catch (err: any) {
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        await db.doc(`users/${uid}/pushSubscriptions/${sub.id}`).delete().catch(() => undefined);
        removed++;
      }
    }
  }
  return { sent, removed };
}

const millis = (v: any): number | null => (v && typeof v.toMillis === 'function' ? v.toMillis() : null);
const MAX_CHATS = 500;

async function runMessages(db: Firestore, byUser: Map<string, PushTarget['subscriptions']>) {
  const now = Date.now();
  const since = new Date(now - 24 * 60 * 60_000);

  // 1. New claims (last day): remove ones for people who aren't in that Sleeper league, and post
  //    "X joined as Team" in the league chat for the real ones (once).
  let fake = 0;
  let joined = 0;
  for (const leagueRef of await db.collection('leagueMembers').listDocuments()) {
    const recent = await leagueRef.collection('claims').where('claimedAt', '>', since).get();
    if (recent.empty) continue;
    const lid = leagueRef.id;
    const users = await getLeagueUsers(lid).catch(() => null);
    if (!Array.isArray(users)) continue; // Sleeper down: check again next run
    const ids = new Set(users.map((u: any) => String(u.user_id)));
    const claims = recent.docs.map(d => ({ ownerId: d.id, uid: String(d.data().uid), data: d.data() }));
    const fakes = new Set(fakeClaims(claims, ids));
    for (const c of claims) {
      if (fakes.has(c.ownerId)) {
        await db.runTransaction(async tx => {
          const uidRef = db.doc(`leagueMembers/${lid}/uids/${c.uid}`);
          const u = await tx.get(uidRef);
          tx.delete(db.doc(`leagueMembers/${lid}/claims/${c.ownerId}`));
          if (u.exists && String(u.data()?.ownerId) === c.ownerId) tx.delete(uidRef);
        });
        fake++;
      } else if (!c.data.announced) {
        const chatRef = db.doc(`chats/league_${lid}`);
        const chat = await chatRef.get();
        if (!chat.exists) {
          await chatRef.set({ leagueId: lid, kind: 'league', members: [], ownerIds: {}, lastMessageAt: null, lastMessageFrom: null, lastMessagePreview: '' });
        }
        const name = String(c.data.displayName || 'Someone').slice(0, 80);
        const team = String(c.data.teamName || 'a team').slice(0, 80);
        await chatRef.collection('messages').add({ from: c.uid, text: `${name} joined as ${team}`, system: 'join', createdAt: c.data.claimedAt ?? new Date() });
        await db.doc(`leagueMembers/${lid}/claims/${c.ownerId}`).update({ announced: true });
        joined++;
      }
    }
  }

  // 2. Push unread messages.
  const chatsSnap = await db.collection('chats').where('lastMessageAt', '>', since).limit(MAX_CHATS).get();
  const leagueNames = new Map<string, string>();
  const leagueName = async (lid: string) => {
    if (!leagueNames.has(lid)) leagueNames.set(lid, await getLeague(lid).then((l: any) => String(l?.name || 'Your league')).catch(() => 'Your league'));
    return leagueNames.get(lid)!;
  };
  const memberCache = new Map<string, Map<string, string>>(); // league -> uid -> ownerId
  const membersOf = async (lid: string) => {
    if (!memberCache.has(lid)) {
      const snap = await db.collection(`leagueMembers/${lid}/uids`).get();
      memberCache.set(lid, new Map(snap.docs.map(x => [x.id, String(x.data().ownerId)])));
    }
    return memberCache.get(lid)!;
  };
  const prefsCache = new Map<string, boolean>();
  const messagesOn = async (uid: string) => {
    if (!prefsCache.has(uid)) prefsCache.set(uid, (await db.doc(`users/${uid}`).get()).data()?.pushPrefs?.messages !== false);
    return prefsCache.get(uid)!;
  };

  const chats: ChatForPush[] = [];
  for (const d of chatsSnap.docs) {
    const c = d.data();
    const lastAt = millis(c.lastMessageAt);
    const from = String(c.lastMessageFrom ?? '');
    const lid = String(c.leagueId ?? '');
    if (!lastAt || !from || !lid || now - lastAt < 2 * 60_000) continue;
    const members = await membersOf(lid);
    // Only current league members (a removed claim gets nothing), with push on in a browser.
    const candidates = (c.kind === 'dm' ? (Array.isArray(c.members) ? c.members.map(String) : []) : [...members.keys()]).filter(
      (u: string) => u !== from && members.has(u) && byUser.has(u)
    );
    if (!candidates.length) continue;
    const recipients: ChatForPush['recipients'] = [];
    for (const uid of candidates) {
      const [stateDoc, blockedDoc, pushStateDoc, prefsOn] = await Promise.all([
        db.doc(`users/${uid}/chatState/${d.id}`).get(),
        db.doc(`users/${uid}/blocked/${from}`).get(),
        db.doc(`users/${uid}/pushState/msg-${d.id}`).get(),
        messagesOn(uid),
      ]);
      const info = {
        uid,
        muted: stateDoc.data()?.muted === true,
        blockedSender: blockedDoc.exists,
        prefsOn,
        notifiedAt: typeof pushStateDoc.data()?.notifiedAt === 'number' ? (pushStateDoc.data()!.notifiedAt as number) : null,
        lastReadAt: millis(stateDoc.data()?.lastReadAt),
      };
      // The cheap checks first; count unread messages (an aggregate, about one read) only if a push could go out.
      if (!worthCounting(info, lastAt, from)) continue;
      let q = db.collection(`chats/${d.id}/messages`) as FirebaseFirestore.Query;
      if (info.lastReadAt !== null) q = q.where('createdAt', '>', new Date(info.lastReadAt));
      const unread = (await q.count().get()).data().count;
      recipients.push({ ...info, unread });
    }
    if (!recipients.length) continue;
    const senderOwner = members.get(from);
    const senderClaim = senderOwner ? await db.doc(`leagueMembers/${lid}/claims/${senderOwner}`).get() : null;
    chats.push({
      id: d.id,
      leagueName: await leagueName(lid),
      senderName: String(senderClaim?.data()?.teamName || 'Someone'),
      lastMessageAt: lastAt,
      lastMessageFrom: from,
      preview: String(c.lastMessagePreview ?? ''),
      recipients,
    });
  }

  let sent = 0;
  let removed = 0;
  const pushes = messagePushes(chats, now);
  for (const p of pushes) {
    const r = await sendTo(db, p.uid, byUser.get(p.uid) ?? [], { title: p.title, body: p.body, url: p.url });
    sent += r.sent;
    removed += r.removed;
    await db.doc(`users/${p.uid}/pushState/msg-${p.chatId}`).set({ notifiedAt: p.lastMessageAt, updatedAt: new Date() });
  }
  console.log(`messages: ${chats.length} chats with someone to notify, ${pushes.length} people notified, ${sent} notifications sent, ${removed} expired subscriptions removed, ${fake} fake team claims removed, ${joined} join notices posted`);
}

main().catch(err => fail(`Push run failed: ${err?.message ?? 'unknown error'}`));
