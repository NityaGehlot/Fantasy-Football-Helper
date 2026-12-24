import { test } from "node:test";
import assert from "node:assert/strict";
import { kickoffDue, lineupNeedsAction, ideaFingerprint, newBestIdea, inQuietHours, lineupPushText, tradePushText } from "../../app/backend/push/decide";

const NOW = Date.parse("2026-11-29T12:00:00Z");

test("lineup push goes out only for the kickoff 80-100 minutes away, once", () => {
  assert.equal(kickoffDue(["2026-11-29T13:30:00Z", "2026-11-29T14:00:00Z"], NOW, new Set()), "2026-11-29T13:30:00Z");
  assert.equal(kickoffDue(["2026-11-29T13:30:00Z"], NOW, new Set(["2026-11-29T13:30:00Z"])), null);
  assert.equal(kickoffDue(["2026-11-29T13:15:00Z"], NOW, new Set()), "2026-11-29T13:15:00Z"); // 75 min: a late run still sends
  assert.equal(kickoffDue(["2026-11-29T12:40:00Z"], NOW, new Set()), null); // 40 minutes: too late to help
  assert.equal(kickoffDue(["2026-11-29T13:45:00Z"], NOW, new Set()), null); // 105 minutes: next run
});

test("only lineups with something to do get a push", () => {
  assert.equal(lineupNeedsAction({ swaps: [] }), false);
  assert.equal(lineupNeedsAction({ swaps: [{ gain: 2 }] }), true);
  assert.equal(lineupNeedsAction({ swaps: [], problems: ["Kenneth Walker is out and nobody on your bench can replace him. Pick up a RB."] }), true);
  assert.equal(lineupNeedsAction({ swaps: [], emptySlots: ["FLEX"] }), true);
  assert.equal(lineupNeedsAction({ swaps: [{ gain: 0 }], problems: [], emptySlots: [] }), false);
});

test("trade ideas are remembered by who moves, in any order", () => {
  const p = (id: string) => ({ id });
  assert.equal(ideaFingerprint({ give: [p("b"), p("a")], get: [p("c")] }), ideaFingerprint({ give: [p("a"), p("b")], get: [p("c")] }));
  const ideas = [{ give: [p("a")], get: [p("c")] }, { give: [p("x")], get: [p("y")] }];
  assert.equal(newBestIdea(ideas, new Set([ideaFingerprint(ideas[0])])), ideas[1]);
  assert.equal(newBestIdea(ideas, new Set(ideas.map(ideaFingerprint))), null);
});

test("no trade pushes overnight (US Eastern)", () => {
  assert.equal(inQuietHours(Date.parse("2026-12-15T08:00:00Z")), true); // 3am EST
  assert.equal(inQuietHours(Date.parse("2026-12-15T17:00:00Z")), false); // noon EST
  assert.equal(inQuietHours(Date.parse("2026-09-15T03:30:00Z")), true); // 11:30pm EDT
  assert.equal(inQuietHours(Date.parse("2026-09-15T13:00:00Z")), false); // 9am EDT
});

test("push wording", () => {
  assert.deepEqual(lineupPushText("goongent", 2, 6.4), { title: "Lineup check · goongent", body: "Make 2 swaps for +6.4 projected points before kickoff." });
  assert.deepEqual(lineupPushText("goongent", 0, 0, "Kenneth Walker is out and nobody on your bench can replace him. Pick up a RB."), { title: "Lineup check · goongent", body: "Kenneth Walker is out and nobody on your bench can replace him. Pick up a RB." });
  assert.deepEqual(lineupPushText("goongent", 1, 2.5), { title: "Lineup check · goongent", body: "Make 1 swap for +2.5 projected points before kickoff." });
  const idea = { give: [{ id: "1", name: "Jahmyr Gibbs" }], get: [{ id: "2", name: "Deebo Samuel" }], myGain: 3.1 };
  assert.deepEqual(tradePushText("goongent", idea), { title: "New trade idea · goongent", body: "Your Jahmyr Gibbs for Deebo Samuel: +3.1 pts/wk for your lineup." });
});

import { runPush, type PushTarget, type SenderDeps } from "../../app/backend/push/sender";

const SUNDAY = Date.parse("2026-11-29T16:30:00Z"); // 11:30am EST, 90 min before 13:00 ET kickoffs
const KICK = "2026-11-29T18:00:00Z";
const sub = (id: string) => ({ id, endpoint: `https://push.example/${id}`, keys: { p256dh: "p", auth: "a" } });
const target = (over: Partial<PushTarget> = {}): PushTarget => ({
  uid: "u1", prefs: { lineupCheck: true, tradeIdeas: true }, subscriptions: [sub("s1"), sub("s2")],
  leagues: [{ leagueId: "L1", ownerId: "o1", untouchable: [] }], ...over,
});
function fakeDeps(over: Partial<SenderDeps> = {}) {
  const state = new Map<string, string[]>();
  const sent: { sub: string; payload: any }[] = [];
  const removed: string[] = [];
  const deps: SenderDeps = {
    lineupCheck: async () => ({ leagueName: "goongent", swaps: [{ gain: 3 }], problems: [], emptySlots: [], kickoffs: [KICK] }),
    tradeIdeas: async () => ({ leagueName: "goongent", open: true, ideas: [{ give: [{ id: "1", name: "A" }], get: [{ id: "2", name: "B" }], myGain: 2 }] }),
    leagueCurrent: async () => true,
    getState: async (uid, key) => state.get(`${uid}/${key}`) ?? [],
    setState: async (uid, key, v) => void state.set(`${uid}/${key}`, v),
    send: async (s, payload) => { sent.push({ sub: s.id, payload }); return "ok"; },
    removeSubscription: async (_uid, id) => void removed.push(id),
    now: () => SUNDAY,
    ...over,
  };
  return { deps, sent, removed, state };
}

test("lineup push reaches every browser; dead ones are removed; never repeated", async () => {
  const f = fakeDeps({ send: async (s, payload) => { f.sent.push({ sub: s.id, payload }); return s.id === "s1" ? "gone" : "ok"; } });
  const r = await runPush("lineup", [target()], f.deps);
  assert.deepEqual(r, { checked: 1, sent: 1, removed: 1, failed: 0 });
  assert.deepEqual(f.removed, ["s1"]);
  assert.equal(f.sent.find(x => x.sub === "s2")!.payload.url, "?open=lineup-check&league=L1");
  const again = await runPush("lineup", [target({ subscriptions: [sub("s2")] })], f.deps);
  assert.equal(again.sent, 0);
});

test("lineup alerts off, old leagues and broken leagues are skipped", async () => {
  const off = fakeDeps();
  assert.equal((await runPush("lineup", [target({ prefs: { lineupCheck: false, tradeIdeas: true } })], off.deps)).sent, 0);
  const old = fakeDeps({ leagueCurrent: async () => false });
  assert.equal((await runPush("lineup", [target()], old.deps)).sent, 0);
  const broken = fakeDeps({ lineupCheck: async (leagueId) => { if (leagueId === "A") throw new Error("Sleeper down"); return { leagueName: "B", swaps: [{ gain: 1 }], problems: [], emptySlots: [], kickoffs: [KICK] }; } });
  const r = await runPush("lineup", [target({ leagues: [{ leagueId: "A", ownerId: "o", untouchable: [] }, { leagueId: "B", ownerId: "o", untouchable: [] }] })], broken.deps);
  assert.equal(r.failed, 1);
  assert.equal(r.sent, 1);
});

test("trade push: one new idea, not after the deadline, not overnight, not twice", async () => {
  const f = fakeDeps({ now: () => Date.parse("2026-11-29T17:00:00Z") });
  assert.equal((await runPush("trades", [target()], f.deps)).sent, 1);
  assert.equal(f.sent[0].payload.url, "?open=trades&league=L1");
  assert.equal((await runPush("trades", [target()], f.deps)).sent, 0); // same idea again
  const closed = fakeDeps({ tradeIdeas: async () => ({ leagueName: "g", open: false, ideas: [{ give: [{ id: "1", name: "A" }], get: [{ id: "2", name: "B" }], myGain: 2 }] }) });
  assert.equal((await runPush("trades", [target()], closed.deps)).sent, 0);
  const night = fakeDeps({ now: () => Date.parse("2026-12-15T08:00:00Z") });
  assert.equal((await runPush("trades", [target()], night.deps)).sent, 0);
});

import { leagueIsCurrent } from "../../app/backend/push/decide";

test("only this season's unfinished leagues get pushes", () => {
  assert.equal(leagueIsCurrent({ season: "2026", status: "in_season" }, { season: "2026" }), true);
  assert.equal(leagueIsCurrent({ season: "2026", status: "complete" }, { season: "2026" }), false);
  assert.equal(leagueIsCurrent({ season: "2025", status: "in_season" }, { season: "2026" }), false);
  assert.equal(leagueIsCurrent({ season: "2026", status: "in_season" }, null), true);
  assert.equal(leagueIsCurrent(null, { season: "2026" }), false);
});

import { allowedPushEndpoint, kickoffsToMark } from "../../app/backend/push/decide";

test("review fix: missing Sleeper projections or game times never send a false 'out' push", async () => {
  const f = fakeDeps({ lineupCheck: async () => ({ leagueName: "g", swaps: [], problems: ["Josh Allen is out and nobody on your bench can replace him. Pick up a QB."], emptySlots: [], kickoffs: [KICK], degraded: true }) });
  const r = await runPush("lineup", [target()], f.deps);
  assert.equal(r.sent, 0);
  assert.equal(r.failed, 1);
});

test("review fix: a Sleeper error looking up the league counts as a failure, not a silent skip", async () => {
  const f = fakeDeps({ leagueCurrent: async () => { throw new Error("Sleeper down"); } });
  const r = await runPush("lineup", [target()], f.deps);
  assert.equal(r.failed, 1);
});

test("review fix: only real browser push services are accepted as endpoints", () => {
  assert.equal(allowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"), true);
  assert.equal(allowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x"), true);
  assert.equal(allowedPushEndpoint("https://wns2-par02p.notify.windows.com/w/?token=x"), true);
  assert.equal(allowedPushEndpoint("https://web.push.apple.com/abc"), true);
  assert.equal(allowedPushEndpoint("https://evil.example.com/hang"), false);
  assert.equal(allowedPushEndpoint("https://fcm.googleapis.com.evil.com/x"), false);
  assert.equal(allowedPushEndpoint("http://fcm.googleapis.com/x"), false);
  assert.equal(allowedPushEndpoint("not a url"), false);
});

test("review fix: kickoffs close together get one lineup push, not two", async () => {
  const now = Date.parse("2026-11-29T16:30:00Z");
  assert.deepEqual(kickoffsToMark(["2026-11-29T17:55:00Z", "2026-11-29T18:05:00Z", "2026-11-29T21:25:00Z"], now), ["2026-11-29T17:55:00Z", "2026-11-29T18:05:00Z"]);
  const f = fakeDeps({ lineupCheck: async () => ({ leagueName: "g", swaps: [{ gain: 2 }], problems: [], emptySlots: [], kickoffs: ["2026-11-29T17:55:00Z", "2026-11-29T18:05:00Z"] }) });
  assert.equal((await runPush("lineup", [target({ subscriptions: [sub("s1")] })], f.deps)).sent, 1);
  f.deps.now = () => now + 15 * 60 * 1000;
  assert.equal((await runPush("lineup", [target({ subscriptions: [sub("s1")] })], f.deps)).sent, 0);
});
