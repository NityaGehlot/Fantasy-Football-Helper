import { test } from "node:test";
import assert from "node:assert/strict";
import { subscriptionId, openTarget, skipLocalPopup, vapidKeyBytes } from "../app/services/webPushCore";

test("each browser's subscription gets a stable id", () => {
  const a = subscriptionId("https://fcm.googleapis.com/fcm/send/abc");
  assert.equal(a, subscriptionId("https://fcm.googleapis.com/fcm/send/abc"));
  assert.notEqual(a, subscriptionId("https://fcm.googleapis.com/fcm/send/abd"));
  assert.match(a, /^[a-z0-9]{8,32}$/);
});

test("tapping a push opens the right screen", () => {
  assert.deepEqual(openTarget("?open=trades&league=1"), { screen: "trades", leagueId: "1" });
  assert.deepEqual(openTarget("?open=lineup-check&league=99"), { screen: "lineup-check", leagueId: "99" });
  assert.deepEqual(openTarget("?open=trades"), { screen: "trades" });
  assert.equal(openTarget(""), null);
  assert.equal(openTarget("?open=nope"), null);
});

test("with push on, the browser doesn't also pop up lineup checks and trade ideas", () => {
  const n = (id: string, kind: string) => ({ id, kind }) as any;
  assert.equal(skipLocalPopup(n("check:1:2026-11-29T18:00:00Z", "lineup_check"), true), true);
  assert.equal(skipLocalPopup(n("trade:1:123", "trade"), true), true);
  assert.equal(skipLocalPopup(n("offer:1:9", "trade"), true), false); // trade offers aren't pushed
  assert.equal(skipLocalPopup(n("trade:1:123", "trade"), false), false);
});

test("VAPID key text becomes the bytes the browser needs", () => {
  assert.deepEqual([...vapidKeyBytes("AQID_-8")], [1, 2, 3, 255, 239]);
});

import { webPushFlagKey } from "../app/services/webPushCore";

test("review fix: push sign-up is remembered per account, not per browser", () => {
  assert.notEqual(webPushFlagKey("alice"), webPushFlagKey("bob"));
});
