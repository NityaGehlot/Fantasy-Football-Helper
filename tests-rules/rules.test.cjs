// Firestore rules tests. Needs Java + the Firebase emulator:
//   npx -p firebase-tools -p @firebase/rules-unit-testing firebase emulators:exec --only firestore --project demo-ffh "node --test tests-rules/rules.test.cjs"
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { initializeTestEnvironment, assertSucceeds, assertFails } = require("@firebase/rules-unit-testing");
// Use the same Firebase copy as @firebase/rules-unit-testing (not the app's).
const fsPath = require.resolve("firebase/firestore", { paths: [path.dirname(require.resolve("@firebase/rules-unit-testing"))] });
const { doc, getDoc, setDoc, updateDoc, deleteDoc, Timestamp, serverTimestamp } = require(fsPath);

let env;
const MIN = 60 * 1000;
const ts = ms => Timestamp.fromMillis(Date.now() + ms);

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-ffh",
    firestore: { rules: fs.readFileSync(path.join(__dirname, "..", "firestore.rules"), "utf8") },
  });
});
after(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const as = uid => env.authenticatedContext(uid).firestore();
const seed = (p, data) => env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), p), data));
// Seeded pairings (rules disabled) use explicit times; app-created ones use the server's clock.
const pairingDoc = (over = {}) => ({ uid: "alice", label: "Alice", createdAt: ts(0), claimedBy: null, ...over });
const newPairing = (over = {}) => ({ uid: "alice", label: "Alice", createdAt: serverTimestamp(), claimedBy: null, ...over });
const trade = id => ({ transactionId: id, leagueId: "1", status: "proposed", type: "trade", creator: "u", rosterIds: [1, 2], adds: {}, drops: {}, draftPicks: [], waiverBudget: [], created: 1, seenAt: 1, capturedAt: 1, source: "extension" });

test("owner can save to their own account document (favorites, my team)", async () => {
  await assertSucceeds(setDoc(doc(as("alice"), "users/alice"), { favorites: { players: [], teams: [] } }, { merge: true }));
  await assertFails(setDoc(doc(as("bob"), "users/alice"), { x: 1 }));
});

test("leagues stay owner-only", async () => {
  await assertSucceeds(setDoc(doc(as("alice"), "users/alice/leagues/1"), { leagueId: "1" }));
  await assertFails(getDoc(doc(as("bob"), "users/alice/leagues/1")));
});

test("app can create a pairing code for itself only, timed by the server clock", async () => {
  await assertSucceeds(setDoc(doc(as("alice"), "extensionPairings/ABCDEFGH"), newPairing()));
  await assertFails(setDoc(doc(as("alice"), "extensionPairings/ABCDEFGJ"), newPairing({ uid: "bob" })));
  // A device clock that's off can't set the time (skewed createdAt is rejected).
  await assertFails(setDoc(doc(as("alice"), "extensionPairings/ABCDEFGK"), newPairing({ createdAt: ts(5 * MIN) })));
});

test("extension claims a fresh code once, then links itself", async () => {
  await seed("extensionPairings/ABCDEFGH", pairingDoc());
  const ext = as("ext1");
  await assertSucceeds(updateDoc(doc(ext, "extensionPairings/ABCDEFGH"), { claimedBy: "ext1" }));
  await assertFails(updateDoc(doc(as("ext2"), "extensionPairings/ABCDEFGH"), { claimedBy: "ext2" }));
  await assertSucceeds(setDoc(doc(ext, "users/alice/linkedDevices/ext1"), { code: "ABCDEFGH", browser: "Chrome", linkedAt: 1, lastSyncAt: null, version: "1.0.0" }));
  // another extension can't link with someone else's claim
  await assertFails(setDoc(doc(as("ext2"), "users/alice/linkedDevices/ext2"), { code: "ABCDEFGH", browser: "x", linkedAt: 1, lastSyncAt: null, version: "1" }));
});

test("expired codes can't be read or claimed", async () => {
  await seed("extensionPairings/OLDCODE2", pairingDoc({ createdAt: ts(-11 * MIN) }));
  await assertFails(getDoc(doc(as("ext1"), "extensionPairings/OLDCODE2")));
  await assertFails(updateDoc(doc(as("ext1"), "extensionPairings/OLDCODE2"), { claimedBy: "ext1" }));
});

test("only a linked extension can save trades, and only the owner can read them", async () => {
  await assertFails(setDoc(doc(as("ext1"), "users/alice/pendingTrades/9"), trade("9")));
  await seed("users/alice/linkedDevices/ext1", { code: "ABCDEFGH", browser: "x", linkedAt: 1, lastSyncAt: null, version: "1" });
  await assertSucceeds(setDoc(doc(as("ext1"), "users/alice/pendingTrades/9"), trade("9")));
  await assertFails(setDoc(doc(as("ext1"), "users/alice/pendingTrades/9"), { ...trade("9"), token: "secret" }));
  await assertSucceeds(getDoc(doc(as("alice"), "users/alice/pendingTrades/9")));
  await assertFails(getDoc(doc(as("bob"), "users/alice/pendingTrades/9")));
  await assertFails(getDoc(doc(as("ext1"), "users/alice/pendingTrades/9")));
});

test("after unlinking, the extension can't save anymore", async () => {
  await seed("users/alice/linkedDevices/ext1", { code: "ABCDEFGH", browser: "x", linkedAt: 1, lastSyncAt: null, version: "1" });
  await assertSucceeds(deleteDoc(doc(as("alice"), "users/alice/linkedDevices/ext1")));
  await assertFails(setDoc(doc(as("ext1"), "users/alice/pendingTrades/9"), trade("9")));
});

test("an extension can unlink itself, but not other browsers", async () => {
  await seed("users/alice/linkedDevices/ext1", { code: "ABCDEFGH", browser: "x", linkedAt: 1, lastSyncAt: null, version: "1" });
  await seed("users/alice/linkedDevices/ext2", { code: "ABCDEFGJ", browser: "y", linkedAt: 1, lastSyncAt: null, version: "1" });
  await assertFails(deleteDoc(doc(as("ext1"), "users/alice/linkedDevices/ext2")));
  await assertSucceeds(deleteDoc(doc(as("ext1"), "users/alice/linkedDevices/ext1")));
});

test("a browser whose device record still exists can re-link with a new code (remove, then add)", async () => {
  await seed("users/alice/linkedDevices/ext1", { code: "OLDCODE2", browser: "x", linkedAt: 1, lastSyncAt: null, version: "1" });
  await seed("extensionPairings/NEWCODE2", pairingDoc({ claimedBy: "ext1" }));
  const ext = as("ext1");
  // Overwriting the old record is an update, which only allows sync fields:
  await assertFails(setDoc(doc(ext, "users/alice/linkedDevices/ext1"), { code: "NEWCODE2", browser: "y", linkedAt: 2, lastSyncAt: null, version: "1" }));
  // ...so the extension removes its own record first, then creates it again.
  await assertSucceeds(deleteDoc(doc(ext, "users/alice/linkedDevices/ext1")));
  await assertSucceeds(setDoc(doc(ext, "users/alice/linkedDevices/ext1"), { code: "NEWCODE2", browser: "y", linkedAt: 2, lastSyncAt: null, version: "1" }));
});

const pushSub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "p", auth: "a" }, createdAt: 1, userAgent: "Chrome" };

test("push subscriptions: only you can add, see or remove yours", async () => {
  await assertSucceeds(setDoc(doc(as("alice"), "users/alice/pushSubscriptions/s1"), pushSub));
  await assertSucceeds(getDoc(doc(as("alice"), "users/alice/pushSubscriptions/s1")));
  await assertFails(getDoc(doc(as("bob"), "users/alice/pushSubscriptions/s1")));
  await assertFails(setDoc(doc(as("bob"), "users/alice/pushSubscriptions/s2"), pushSub));
  await assertFails(setDoc(doc(as("alice"), "users/alice/pushSubscriptions/s3"), { ...pushSub, extra: 1 }));
  await assertSucceeds(deleteDoc(doc(as("alice"), "users/alice/pushSubscriptions/s1")));
});

test("push state is written only by the sender; you can read yours", async () => {
  await seed("users/alice/pushState/trades-1", { values: ["a>b"] });
  await assertSucceeds(getDoc(doc(as("alice"), "users/alice/pushState/trades-1")));
  await assertFails(getDoc(doc(as("bob"), "users/alice/pushState/trades-1")));
  await assertFails(setDoc(doc(as("alice"), "users/alice/pushState/trades-1"), { values: [] }));
});

test("you can save untouchable players and alert choices", async () => {
  await assertSucceeds(setDoc(doc(as("alice"), "users/alice/leagues/1"), { untouchable: ["4046"] }, { merge: true }));
  await assertSucceeds(setDoc(doc(as("alice"), "users/alice"), { pushPrefs: { lineupCheck: true, tradeIdeas: false } }, { merge: true }));
});

test("review fix: push endpoints must be a real browser push service", async () => {
  await assertFails(setDoc(doc(as("alice"), "users/alice/pushSubscriptions/s9"), { ...pushSub, endpoint: "https://evil.example.com/hang" }));
  await assertSucceeds(setDoc(doc(as("alice"), "users/alice/pushSubscriptions/s9"), { ...pushSub, endpoint: "https://fcm.googleapis.com/fcm/send/abc" }));
});

// ---------- League chat ----------
const { writeBatch } = require(fsPath);
const claimBatch = (uid, lid, ownerId, over = {}) => {
  const db = as(uid);
  const b = writeBatch(db);
  b.set(doc(db, `leagueMembers/${lid}/claims/${ownerId}`), { uid, teamName: `Team ${ownerId}`, displayName: uid, claimedAt: serverTimestamp(), ...over });
  b.set(doc(db, `leagueMembers/${lid}/uids/${uid}`), { ownerId, claimedAt: serverTimestamp() });
  return b.commit();
};
const msg = (from, text = "hi") => ({ from, text, createdAt: serverTimestamp() });
const seedMember = async (uid, lid, ownerId) => {
  await seed(`leagueMembers/${lid}/claims/${ownerId}`, { uid, teamName: `Team ${ownerId}`, displayName: uid, claimedAt: 1 });
  await seed(`leagueMembers/${lid}/uids/${uid}`, { ownerId, claimedAt: 1 });
};
const leagueChat = { leagueId: "1", kind: "league", members: [], ownerIds: {}, lastMessageAt: null, lastMessageFrom: null, lastMessagePreview: "" };
const dm = { leagueId: "1", kind: "dm", members: ["alice", "bob"], ownerIds: { alice: "oa", bob: "ob" }, lastMessageAt: null, lastMessageFrom: null, lastMessagePreview: "" };

test("claims: one account per team, one team per account per league", async () => {
  await assertSucceeds(claimBatch("alice", "1", "oa"));
  await assertFails(claimBatch("bob", "1", "oa"));
  await assertFails(claimBatch("alice", "1", "oc"));
  await assertSucceeds(claimBatch("bob", "1", "ob"));
});

test("claims: both docs together, and only for yourself", async () => {
  await assertFails(setDoc(doc(as("alice"), "leagueMembers/1/uids/alice"), { ownerId: "oa", claimedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(as("alice"), "leagueMembers/1/claims/oa"), { uid: "alice", teamName: "T", displayName: "a", claimedAt: serverTimestamp() }));
  const db = as("alice"); const b = writeBatch(db);
  b.set(doc(db, "leagueMembers/1/claims/oa"), { uid: "bob", teamName: "T", displayName: "b", claimedAt: serverTimestamp() });
  b.set(doc(db, "leagueMembers/1/uids/bob"), { ownerId: "oa", claimedAt: serverTimestamp() });
  await assertFails(b.commit());
});

test("claims: only the claimer can release", async () => {
  await seedMember("alice", "1", "oa");
  const release = uid => { const db = as(uid); const b = writeBatch(db); b.delete(doc(db, "leagueMembers/1/claims/oa")); b.delete(doc(db, "leagueMembers/1/uids/alice")); return b.commit(); };
  await assertFails(release("bob"));
  await assertSucceeds(release("alice"));
});

test("league chat: members only", async () => {
  await seedMember("alice", "1", "oa");
  await assertSucceeds(setDoc(doc(as("alice"), "chats/league_1"), leagueChat));
  await assertSucceeds(setDoc(doc(as("alice"), "chats/league_1/messages/m1"), msg("alice")));
  await assertFails(getDoc(doc(as("carol"), "chats/league_1/messages/m1")));
  await assertFails(setDoc(doc(as("carol"), "chats/league_1/messages/m2"), msg("carol")));
  await assertSucceeds(getDoc(doc(as("alice"), "chats/league_1/messages/m1")));
});

test("league chat: can't post as someone else, empty or too long", async () => {
  await seedMember("alice", "1", "oa"); await seed("chats/league_1", leagueChat);
  await assertFails(setDoc(doc(as("alice"), "chats/league_1/messages/m1"), msg("bob")));
  await assertFails(setDoc(doc(as("alice"), "chats/league_1/messages/m2"), msg("alice", "")));
  await assertFails(setDoc(doc(as("alice"), "chats/league_1/messages/m3"), msg("alice", "x".repeat(1001))));
});

test("messages: only the author can delete, and can't rewrite", async () => {
  await seedMember("alice", "1", "oa"); await seedMember("bob", "1", "ob"); await seed("chats/league_1", leagueChat);
  await seed("chats/league_1/messages/m1", { from: "alice", text: "hi", createdAt: 1 });
  await assertFails(updateDoc(doc(as("bob"), "chats/league_1/messages/m1"), { deleted: true, text: "" }));
  await assertFails(updateDoc(doc(as("alice"), "chats/league_1/messages/m1"), { text: "edited" }));
  await assertSucceeds(updateDoc(doc(as("alice"), "chats/league_1/messages/m1"), { deleted: true, text: "" }));
});

test("one-to-one chat: only the two people; blocked people can't message", async () => {
  await seedMember("alice", "1", "oa"); await seedMember("bob", "1", "ob"); await seedMember("carol", "1", "oc");
  await assertSucceeds(setDoc(doc(as("alice"), "chats/dm_1_alice_bob"), dm));
  await assertSucceeds(setDoc(doc(as("bob"), "chats/dm_1_alice_bob/messages/m1"), msg("bob")));
  await assertFails(getDoc(doc(as("carol"), "chats/dm_1_alice_bob")));
  await assertFails(getDoc(doc(as("carol"), "chats/dm_1_alice_bob/messages/m1")));
  await assertFails(setDoc(doc(as("alice"), "chats/dm_1_alice_dave"), { ...dm, members: ["alice", "dave"] }));
  await seed("users/bob/blocked/alice", { at: 1 });
  await assertFails(setDoc(doc(as("alice"), "chats/dm_1_alice_bob/messages/m2"), msg("alice")));
});

test("one-to-one chat: someone who blocked you can't be messaged in a new chat either", async () => {
  await seedMember("alice", "1", "oa"); await seedMember("bob", "1", "ob");
  await seed("users/bob/blocked/alice", { at: 1 });
  await assertFails(setDoc(doc(as("alice"), "chats/dm_1_alice_bob"), dm));
});

test("chat summary: members may only update the last-message fields", async () => {
  await seedMember("alice", "1", "oa"); await seed("chats/league_1", leagueChat);
  await assertSucceeds(updateDoc(doc(as("alice"), "chats/league_1"), { lastMessageAt: serverTimestamp(), lastMessageFrom: "alice", lastMessagePreview: "hi" }));
  await assertFails(updateDoc(doc(as("alice"), "chats/league_1"), { kind: "dm" }));
  await assertFails(updateDoc(doc(as("carol"), "chats/league_1"), { lastMessageAt: serverTimestamp(), lastMessageFrom: "carol", lastMessagePreview: "x" }));
});

test("chat state and blocks are private", async () => {
  await assertSucceeds(setDoc(doc(as("alice"), "users/alice/chatState/league_1"), { lastReadAt: 1, muted: false }));
  await assertFails(getDoc(doc(as("bob"), "users/alice/chatState/league_1")));
  await assertSucceeds(setDoc(doc(as("alice"), "users/alice/blocked/bob"), { at: 1 }));
  await assertFails(getDoc(doc(as("bob"), "users/alice/blocked/bob")));
});

// ---------- League chat: final review fixes ----------
const goodCard = { fromOwnerId: "oa", toOwnerId: "ob", fromRosterId: 1, toRosterId: 2, fromGives: [{ id: "1", name: "A", position: "RB" }], toGives: [] };

test("trade cards must have the right shape (C1)", async () => {
  await seedMember("alice", "1", "oa"); await seed("chats/league_1", leagueChat);
  await assertFails(setDoc(doc(as("alice"), "chats/league_1/messages/m1"), { ...msg("alice"), trade: {} }));
  await assertFails(setDoc(doc(as("alice"), "chats/league_1/messages/m2"), { ...msg("alice"), trade: { ...goodCard, fromGives: "x" } }));
  await assertFails(setDoc(doc(as("alice"), "chats/league_1/messages/m3"), { ...msg("alice"), trade: { ...goodCard, evil: 1 } }));
  await assertSucceeds(setDoc(doc(as("alice"), "chats/league_1/messages/m4"), { ...msg("alice"), trade: goodCard }));
});

test("people no longer in the league can't post in their old one-to-one chats (I1)", async () => {
  await seedMember("bob", "1", "ob");
  await seed("chats/dm_1_alice_bob", dm); // alice's claim was removed
  await assertFails(setDoc(doc(as("alice"), "chats/dm_1_alice_bob/messages/m1"), msg("alice")));
  await assertFails(updateDoc(doc(as("alice"), "chats/dm_1_alice_bob"), { lastMessageAt: serverTimestamp(), lastMessageFrom: "alice", lastMessagePreview: "x" }));
});

test("chat summaries can't be forged (I4)", async () => {
  await seedMember("alice", "1", "oa"); await seedMember("bob", "1", "ob"); await seed("chats/league_1", leagueChat);
  await assertFails(updateDoc(doc(as("alice"), "chats/league_1"), { lastMessageAt: Timestamp.fromMillis(32503680000000), lastMessageFrom: "alice", lastMessagePreview: "x" }));
  await assertFails(setDoc(doc(as("alice"), "chats/dm_1_alice_bob"), { ...dm, lastMessageFrom: "bob", lastMessagePreview: "fake" }));
  await assertFails(setDoc(doc(as("alice"), "chats/dm_1_alice_bob"), { ...dm, ownerIds: { a: "1", b: "2", c: "3" } }));
  await assertFails(setDoc(doc(as("alice"), "chats/league_2"), { ...leagueChat, leagueId: "2" }));
});

test("join notices come only from the server, and can't be deleted (I8)", async () => {
  await seedMember("alice", "1", "oa"); await seed("chats/league_1", leagueChat);
  await assertFails(setDoc(doc(as("alice"), "chats/league_1/messages/m1"), { ...msg("alice"), system: "join" }));
  await seed("chats/league_1/messages/j1", { from: "alice", text: "alice joined", system: "join", createdAt: 1 });
  await assertFails(updateDoc(doc(as("alice"), "chats/league_1/messages/j1"), { deleted: true, text: "" }));
});

test("deleting your last message can blank the preview without making the chat unread (I3)", async () => {
  await seedMember("alice", "1", "oa");
  await seed("chats/league_1", { ...leagueChat, lastMessageAt: Timestamp.fromMillis(1000), lastMessageFrom: "alice", lastMessagePreview: "oops" });
  await assertSucceeds(updateDoc(doc(as("alice"), "chats/league_1"), { lastMessagePreview: "Message deleted" }));
  await assertFails(updateDoc(doc(as("alice"), "chats/league_1"), { lastMessagePreview: "something else" }));
});
