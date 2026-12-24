import { test } from "node:test";
import assert from "node:assert/strict";
import { isRelayMessage, RELAY_TAG } from "../../extension/src/messages";
import { shouldWrite } from "../../extension/src/writeGate";
import type { CapturedTrade } from "../../extension/src/capture";

const t = (id: string, status = "proposed"): CapturedTrade => ({
  transactionId: id, leagueId: "1", status, type: "trade", creator: null, rosterIds: [1, 2],
  adds: {}, drops: {}, draftPicks: [], waiverBudget: [], created: null,
});

test("only our own relay messages are accepted", () => {
  assert.equal(isRelayMessage({ tag: RELAY_TAG, trades: [t("1")], seenGraphql: true }), true);
  assert.equal(isRelayMessage({ tag: "other", trades: [], seenGraphql: true }), false);
  assert.equal(isRelayMessage({ tag: RELAY_TAG, trades: "x", seenGraphql: true }), false);
  assert.equal(isRelayMessage({ tag: RELAY_TAG, trades: Array.from({ length: 201 }, (_, i) => t(String(i))), seenGraphql: true }), false);
  assert.equal(isRelayMessage("hello"), false);
});

test("a trade is saved at most every 30 seconds unless its status changes", () => {
  const last = new Map<string, { at: number; status: string }>();
  assert.equal(shouldWrite(last, t("9"), 0), true);
  last.set("9", { at: 0, status: "proposed" });
  assert.equal(shouldWrite(last, t("9"), 10_000), false);
  assert.equal(shouldWrite(last, t("9", "complete"), 10_000), true);
  assert.equal(shouldWrite(last, t("9"), 31_000), true);
});

import { isPairRequest, PAIR_TAG } from "../../extension/src/messages";
import { setupSteps } from "../../app/services/extensionTrades";

test("one-click connect: only a well-formed request from the app page is accepted", () => {
  assert.equal(isPairRequest({ tag: PAIR_TAG, code: "AB3DEF7H", label: "Nitya" }), true);
  assert.equal(isPairRequest({ tag: PAIR_TAG, code: "bad", label: "Nitya" }), false);
  assert.equal(isPairRequest({ tag: PAIR_TAG, code: "AB3DEF7H" }), false); // must say whose account
  assert.equal(isPairRequest({ tag: "other", code: "AB3DEF7H", label: "x" }), false);
  assert.equal(isPairRequest({ tag: PAIR_TAG, code: "AB3DEF7H", label: "x".repeat(200) }), false);
});

test("setup checklist ticks itself off", () => {
  assert.deepEqual(setupSteps({ installed: false, linked: false }).map(s => s.done), [false, false, false]);
  assert.deepEqual(setupSteps({ installed: true, linked: false }).map(s => s.done), [true, true, false]);
  assert.deepEqual(setupSteps({ installed: true, linked: true }).map(s => s.done), [true, true, true]);
  assert.equal(setupSteps({ installed: false, linked: true })[2].done, true); // linked from another computer
});

import { pairConfirmText } from "../../extension/src/messages";

test("the connect confirmation names the account from the pairing record and the asking site", () => {
  const text = pairConfirmText("Nitya", "localhost:8081");
  assert.match(text, /Nitya's account/);
  assert.match(text, /localhost:8081/);
});

import { isAppPage } from "../../extension/src/messages";

test("one-click connect works from the local app and the GitHub Pages app only", () => {
  assert.equal(isAppPage("http://localhost:8081/"), true);
  assert.equal(isAppPage("https://nityagehlot.github.io/Fantasy-Football-Helper/"), true);
  assert.equal(isAppPage("https://nityagehlot.github.io/some-other-project/"), false);
  assert.equal(isAppPage("http://nityagehlot.github.io/Fantasy-Football-Helper/"), false);
  assert.equal(isAppPage("https://evil.example.com/"), false);
});
