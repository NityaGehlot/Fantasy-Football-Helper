// scripts/push/send.ts
// Sends FF Helper's browser push notifications. Run by .github/workflows/push-notifications.yml:
//   MODE=lineup  -> lineup check 80-100 minutes before each kickoff
//   MODE=trades  -> new trade ideas
// Needs secrets FIREBASE_SERVICE_ACCOUNT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// Logs counts only: never endpoints, user ids or names.

import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import webpush from 'web-push';
import { runPush, type PushTarget, type SenderDeps } from '../../app/backend/push/sender';
import { allowedPushEndpoint, leagueIsCurrent } from '../../app/backend/push/decide';
import { getLineupCheck } from '../../app/backend/services/lineupCheck';
import { tradeIdeasFor } from '../../app/backend/services/tradeIdeasFor';
import { getLeague, getNflState } from '../../app/backend/services/sleeperServer';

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
  if (mode !== 'lineup' && mode !== 'trades') fail('MODE must be "lineup" or "trades"');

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

main().catch(err => fail(`Push run failed: ${err?.message ?? 'unknown error'}`));
