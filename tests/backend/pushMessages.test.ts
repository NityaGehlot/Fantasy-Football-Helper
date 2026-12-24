import { test } from "node:test";
import assert from "node:assert/strict";
import { messagePushes, fakeClaims, type ChatForPush } from "../../app/backend/push/messages";
import { openTarget } from "../../app/services/webPushCore";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const MIN = 60_000;
const chat = (over: Partial<ChatForPush> = {}, rec: Partial<ChatForPush["recipients"][number]> = {}): ChatForPush => ({
  id: "dm_1_a_b",
  leagueName: "goongent",
  senderName: "Mike's Team",
  lastMessageAt: NOW - 3 * MIN,
  lastMessageFrom: "a",
  preview: "Want to swap my RB for your WR? ".repeat(4),
  recipients: [{ uid: "b", muted: false, blockedSender: false, prefsOn: true, notifiedAt: null, lastReadAt: null, unread: 3, ...rec }],
  ...over,
});

test("a message under 2 minutes old waits (they may still be reading)", () => {
  assert.deepEqual(messagePushes([chat({ lastMessageAt: NOW - MIN })], NOW), []);
});

test("unread messages older than 2 minutes send one push with a count", () => {
  const c = chat();
  assert.deepEqual(messagePushes([c], NOW), [
    { uid: "b", chatId: "dm_1_a_b", title: "goongent · Mike's Team", body: "3 new messages: " + c.preview.slice(0, 80), url: "?open=chat&chat=dm_1_a_b", lastMessageAt: c.lastMessageAt },
  ]);
});

test("one unread message: the body is just the preview", () => {
  const [p] = messagePushes([chat({ preview: "hi" }, { unread: 1 })], NOW);
  assert.equal(p.body, "hi");
});

test("muted, blocked sender, push off, already notified, nothing unread or the sender: no push", () => {
  assert.deepEqual(messagePushes([chat({}, { muted: true })], NOW), []);
  assert.deepEqual(messagePushes([chat({}, { blockedSender: true })], NOW), []);
  assert.deepEqual(messagePushes([chat({}, { prefsOn: false })], NOW), []);
  assert.deepEqual(messagePushes([chat({}, { notifiedAt: NOW - 3 * MIN })], NOW), []);
  assert.deepEqual(messagePushes([chat({}, { unread: 0 })], NOW), []);
  assert.deepEqual(messagePushes([chat({}, { uid: "a" })], NOW), []);
});

test("an earlier push you've since read doesn't stop one for newer messages", () => {
  assert.equal(messagePushes([chat({}, { notifiedAt: NOW - 30 * MIN, lastReadAt: NOW - 25 * MIN })], NOW).length, 1);
});

test("30 messages in one chat still send one push per person", () => {
  const out = messagePushes([chat({}, { unread: 30 })], NOW);
  assert.equal(out.length, 1);
  assert.match(out[0].body, /^30 new messages: /);
});

test("league chat: every member but the sender, titled with the league", () => {
  const c = chat({ id: "league_1", senderName: "Mike's Team", recipients: [
    { uid: "a", muted: false, blockedSender: false, prefsOn: true, notifiedAt: null, lastReadAt: null, unread: 0 },
    { uid: "b", muted: false, blockedSender: false, prefsOn: true, notifiedAt: null, lastReadAt: null, unread: 2 },
    { uid: "c", muted: false, blockedSender: false, prefsOn: true, notifiedAt: null, lastReadAt: null, unread: 1 },
  ] });
  const out = messagePushes([c], NOW);
  assert.deepEqual(out.map(p => p.uid), ["b", "c"]);
  assert.equal(out[0].title, "goongent · Mike's Team");
});

test("claims for people who aren't in the Sleeper league are fake", () => {
  assert.deepEqual(fakeClaims([{ ownerId: "1" }, { ownerId: "x" }], new Set(["1"])), ["x"]);
  assert.deepEqual(fakeClaims([{ ownerId: "1" }], new Set(["1"])), []);
});

test("a tapped message push opens that chat", () => {
  assert.deepEqual(openTarget("?open=chat&chat=dm_1_a_b"), { screen: "chat", chatId: "dm_1_a_b" });
  assert.equal(openTarget("?open=chat"), null);
  assert.equal(openTarget("?open=chat&chat=../../x"), null);
});

// ---- final review fixes ----
import { worthCounting } from "../../app/backend/push/messages";

test("a slow chat sends one push until you read it", () => {
  // notified about an earlier message, not read since: no new push
  assert.deepEqual(messagePushes([chat({}, { notifiedAt: NOW - 30 * MIN, lastReadAt: NOW - 60 * MIN })], NOW), []);
  assert.deepEqual(messagePushes([chat({}, { notifiedAt: NOW - 30 * MIN, lastReadAt: null })], NOW), []);
  // read after that push: the next messages push again
  assert.equal(messagePushes([chat({}, { notifiedAt: NOW - 30 * MIN, lastReadAt: NOW - 20 * MIN })], NOW).length, 1);
});

test("the job only counts messages for people who could get a push", () => {
  const r = { uid: "b", muted: false, blockedSender: false, prefsOn: true, notifiedAt: null, lastReadAt: null };
  assert.equal(worthCounting(r, NOW, "a"), true);
  assert.equal(worthCounting({ ...r, muted: true }, NOW, "a"), false);
  assert.equal(worthCounting({ ...r, prefsOn: false }, NOW, "a"), false);
  assert.equal(worthCounting({ ...r, blockedSender: true }, NOW, "a"), false);
  assert.equal(worthCounting({ ...r, lastReadAt: NOW }, NOW, "a"), false);
  assert.equal(worthCounting({ ...r, notifiedAt: NOW - MIN }, NOW, "a"), false);
  assert.equal(worthCounting({ ...r, uid: "a" }, NOW, "a"), false);
});
