// app/backend/push/sender.ts
// Decides and sends the lineup-check and trade-idea pushes for every subscribed user.
// All I/O comes in through SenderDeps, so this runs the same in tests and in the GitHub job.

import { kickoffsToMark, kickoffDue, lineupNeedsAction, ideaFingerprint, newBestIdea, inQuietHours, lineupPushText, tradePushText } from './decide';

export type PushSubscriptionRecord = { id: string; endpoint: string; keys: { p256dh: string; auth: string } };

export type PushTarget = {
  uid: string;
  prefs: { lineupCheck: boolean; tradeIdeas: boolean };
  subscriptions: PushSubscriptionRecord[];
  leagues: { leagueId: string; ownerId: string; untouchable: string[] }[];
};

type IdeaLike = { give: { id: string; name: string }[]; get: { id: string; name: string }[]; myGain: number };

export type PushPayload = { title: string; body: string; url: string };

export type SenderDeps = {
  lineupCheck(leagueId: string, ownerId: string): Promise<{ leagueName: string; swaps: { gain: number }[]; problems: string[]; emptySlots: string[]; kickoffs: string[]; degraded?: boolean }>;
  tradeIdeas(leagueId: string, ownerId: string, untouchable: string[]): Promise<{ leagueName: string; open: boolean; ideas: IdeaLike[] }>;
  leagueCurrent(leagueId: string): Promise<boolean>;
  getState(uid: string, key: string): Promise<string[]>;
  setState(uid: string, key: string, values: string[]): Promise<void>;
  send(sub: PushSubscriptionRecord, payload: PushPayload): Promise<'ok' | 'gone' | 'error'>;
  removeSubscription(uid: string, id: string): Promise<void>;
  now(): number;
};

export type PushRunResult = { checked: number; sent: number; removed: number; failed: number };

const KEEP_KICKOFFS = 50;
const KEEP_IDEAS = 200;

export async function runPush(mode: 'lineup' | 'trades', targets: PushTarget[], deps: SenderDeps): Promise<PushRunResult> {
  const result: PushRunResult = { checked: 0, sent: 0, removed: 0, failed: 0 };
  if (mode === 'trades' && inQuietHours(deps.now())) return result;

  for (const t of targets) {
    if (mode === 'lineup' ? !t.prefs.lineupCheck : !t.prefs.tradeIdeas) continue;
    let subs = [...t.subscriptions];

    // Sends to every browser the person signed up; true if at least one received it.
    const deliver = async (payload: PushPayload): Promise<boolean> => {
      let delivered = false;
      for (const sub of [...subs]) {
        const r = await deps.send(sub, payload).catch(() => 'error' as const);
        if (r === 'ok') delivered = true;
        if (r === 'gone') {
          subs = subs.filter(s => s.id !== sub.id);
          await deps.removeSubscription(t.uid, sub.id).catch(() => undefined);
          result.removed++;
        }
      }
      return delivered;
    };

    for (const league of t.leagues) {
      if (subs.length === 0) break;
      try {
        if (!(await deps.leagueCurrent(league.leagueId))) continue;
        result.checked++;

        if (mode === 'lineup') {
          const check = await deps.lineupCheck(league.leagueId, league.ownerId);
          // Without Sleeper's projections or game times every starter looks "out": never push that.
          if (check.degraded) throw new Error('lineup data unavailable');
          const key = `lineup-${league.leagueId}`;
          const sent = await deps.getState(t.uid, key);
          const kickoff = kickoffDue(check.kickoffs, deps.now(), new Set(sent));
          if (!kickoff || !lineupNeedsAction(check)) continue;
          const gain = check.swaps.reduce((s, x) => s + (Number(x.gain) || 0), 0);
          const problem = check.problems[0]
            ?? (check.emptySlots.length ? `You have an empty starting spot (${check.emptySlots.join(', ')}). Fill it before kickoff.` : undefined);
          const text = lineupPushText(check.leagueName, check.swaps.length, gain, problem);
          if (await deliver({ ...text, url: `?open=lineup-check&league=${encodeURIComponent(league.leagueId)}` })) {
            result.sent++;
            await deps.setState(t.uid, key, [...new Set([...sent, kickoff, ...kickoffsToMark(check.kickoffs, deps.now())])].slice(-KEEP_KICKOFFS));
          }
        } else {
          const scan = await deps.tradeIdeas(league.leagueId, league.ownerId, league.untouchable);
          if (!scan.open) continue;
          const key = `trades-${league.leagueId}`;
          const sent = await deps.getState(t.uid, key);
          const idea = newBestIdea(scan.ideas.filter(i => i.myGain > 0), new Set(sent));
          if (!idea) continue;
          const text = tradePushText(scan.leagueName, idea);
          if (await deliver({ ...text, url: `?open=trades&league=${encodeURIComponent(league.leagueId)}` })) {
            result.sent++;
            // Remember every idea shown now, so the next run only pushes genuinely new ones.
            const all = [...new Set([...sent, ...scan.ideas.map(ideaFingerprint)])];
            await deps.setState(t.uid, key, all.slice(-KEEP_IDEAS));
            break; // at most one trade push per person per run
          }
        }
      } catch {
        result.failed++;
      }
    }
  }
  return result;
}
