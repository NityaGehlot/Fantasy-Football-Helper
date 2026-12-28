import { test } from "node:test";
import assert from "node:assert/strict";
import { leagueChatId, dmChatId, cleanText, cardForViewer, isUnread, joinLink, parseJoin, visibleMessages, dmPartnerFor, type TradeCard } from "../app/services/leagueChatCore";

test("chat ids: one-to-one ids don't depend on who starts the chat", () => {
  assert.equal(leagueChatId("1"), "league_1");
  assert.equal(dmChatId("1", "b", "a"), "dm_1_a_b");
  assert.equal(dmChatId("1", "a", "b"), "dm_1_a_b");
});

test("message text: trimmed, 1-1000 characters", () => {
  assert.equal(cleanText("  hi "), "hi");
  assert.equal(cleanText("   "), null);
  assert.equal(cleanText("x".repeat(1000))?.length, 1000);
  assert.equal(cleanText("x".repeat(1001)), null);
});

test("trade card reads from each person's own side", () => {
  const p = (id: string) => ({ id, name: `P${id}`, position: "RB" });
  const card: TradeCard = { fromOwnerId: "A", toOwnerId: "B", fromRosterId: 1, toRosterId: 2, fromGives: [p("1")], toGives: [p("2")] };
  assert.deepEqual(cardForViewer(card, "A"), { youGive: [p("1")], youGet: [p("2")], partnerRosterId: 2, mine: true });
  assert.deepEqual(cardForViewer(card, "B"), { youGive: [p("2")], youGet: [p("1")], partnerRosterId: 1, mine: false });
  assert.equal(cardForViewer(card, "C"), null);
});

test("unread: newer message from someone else", () => {
  assert.equal(isUnread(10, "them", 5, "me"), true);
  assert.equal(isUnread(10, "me", 5, "me"), false);
  assert.equal(isUnread(10, "them", null, "me"), true);
  assert.equal(isUnread(null, null, null, "me"), false);
  assert.equal(isUnread(10, "them", 10, "me"), false);
});

test("join links", () => {
  assert.equal(joinLink("https://nityagehlot.github.io", "/Fantasy-Football-Helper", "123"), "https://nityagehlot.github.io/Fantasy-Football-Helper/?join=123");
  assert.equal(parseJoin("?join=123"), "123");
  assert.equal(parseJoin("?join=12a"), null);
  assert.equal(parseJoin(""), null);
});

test("blocked people's messages are hidden; everyone else's stay", () => {
  const msgs = [{ from: "a", text: "1" }, { from: "b", text: "2" }, { from: "a", text: "3" }];
  assert.deepEqual(visibleMessages(msgs, new Set(["a"])).map(m => m.text), ["2"]);
  assert.equal(visibleMessages(msgs, new Set()).length, 3);
});

test("a chat goes to whoever claims the team now", () => {
  const claims = [{ ownerId: "o1", uid: "new", teamName: "T", displayName: "D" }];
  assert.equal(dmPartnerFor(claims, "o1")?.uid, "new");
  assert.equal(dmPartnerFor(claims, "o2"), null);
});

// ---- final review fixes ----
import { normalizeTradeCard, reachableChat } from "../app/services/leagueChatCore";

test("a malformed trade card is dropped or cleaned, never crashes the chat", () => {
  assert.equal(normalizeTradeCard({}), null);
  assert.equal(normalizeTradeCard({ fromOwnerId: "a", toOwnerId: "b", fromRosterId: 1, toRosterId: 2, fromGives: "x", toGives: [] }), null);
  assert.equal(normalizeTradeCard(null), null);
  const c = normalizeTradeCard({ fromOwnerId: "a", toOwnerId: "b", fromRosterId: 1, toRosterId: 2, fromGives: [{ id: 5, name: { evil: 1 }, position: "RB" }, "junk"], toGives: [] })!;
  assert.deepEqual(c.fromGives, [{ id: "5", name: "Unknown player", position: "RB" }]);
});

test("only chats you can open count toward the unread badge", () => {
  const claims = [{ ownerId: "oa", uid: "me", teamName: "A", displayName: "" }, { ownerId: "ob", uid: "bob", teamName: "B", displayName: "" }];
  assert.equal(reachableChat({ kind: "league", members: [] }, claims, "me"), true);
  assert.equal(reachableChat({ kind: "dm", members: ["bob", "me"] }, claims, "me"), true);
  assert.equal(reachableChat({ kind: "dm", members: ["gone", "me"] }, claims, "me"), false);
});

test("edit/delete: only your own, real, not-yet-deleted messages", async () => {
  const { canChangeMessage } = await import("../app/services/leagueChatCore");
  assert.equal(canChangeMessage({ from: "me", text: "hi" }, "me"), true);
  assert.equal(canChangeMessage({ from: "you", text: "hi" }, "me"), false);
  assert.equal(canChangeMessage({ from: "me", text: "", deleted: true }, "me"), false);
  assert.equal(canChangeMessage({ from: "me", text: "Alex joined", system: "join" }, "me"), false);
  assert.equal(canChangeMessage({ from: "me", text: "hi" }, null), false);
});

test("firestore.rules: editing changes only text + editedAt, on your own live message", () => {
  const rules = require("fs").readFileSync("firestore.rules", "utf8");
  const edit = rules.slice(rules.indexOf("// Editing your own message"));
  assert.ok(rules.includes("// Editing your own message"));
  assert.match(edit, /resource\.data\.from == request\.auth\.uid/);
  assert.match(edit, /affectedKeys\(\)\.hasOnly\(\['text', 'editedAt'\]\)/);
  assert.match(edit, /request\.resource\.data\.editedAt == request\.time/);
  assert.match(edit, /request\.resource\.data\.text\.size\(\) >= 1 && request\.resource\.data\.text\.size\(\) <= 1000/);
  assert.match(edit, /resource\.data\.get\('deleted', false\) != true/);
});
