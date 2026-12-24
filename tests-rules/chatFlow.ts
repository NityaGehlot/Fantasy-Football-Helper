// Run: see tests-rules/README.md (needs the Firestore + Auth emulators).
// Two people in one league use the real app chat code against the emulators (real rules).
import assert from 'node:assert/strict';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../app/services/firebase';
import * as chat from '../app/services/leagueChat';
import { cardForViewer, leagueChatId, type Claim } from '../app/services/leagueChatCore';

const L = '111222333';
const as = async (email: string) => {
  try { await createUserWithEmailAndPassword(auth, email, 'secret123'); } catch { await signInWithEmailAndPassword(auth, email, 'secret123'); }
  return auth.currentUser!.uid;
};
const once = <T,>(sub: (cb: (v: T) => void) => () => void) =>
  new Promise<T>(res => { const off = sub(v => { off(); res(v); }); });
const step = (s: string) => console.log('ok  ' + s);

(async () => {
  const alice = await as('alice@test.dev');
  assert.equal(await chat.claimTeam(alice, L, { ownerId: 'oa', teamName: "Alice's Team", displayName: 'alice' }), 'claimed');
  assert.equal(await chat.claimTeam(alice, L, { ownerId: 'oa', teamName: "Alice's Team", displayName: 'alice' }), 'mine');
  step('alice claims her team (and again: already hers)');

  const bob = await as('bob@test.dev');
  assert.equal(await chat.claimTeam(bob, L, { ownerId: 'ob', teamName: "Bob's Team", displayName: 'bob' }), 'claimed');
  step('bob claims his team');

  const mallory = await as('mallory@test.dev');
  assert.deepEqual(await chat.claimTeam(mallory, L, { ownerId: 'oa', teamName: "Alice's Team", displayName: 'm' }), { takenBy: 'alice' });
  step("mallory can't take alice's team");

  await signInWithEmailAndPassword(auth, 'alice@test.dev', 'secret123');
  const claims = await once<Claim[]>(cb => chat.listenClaims(L, cb));
  assert.equal(claims.length, 2);
  const me = claims.find(c => c.uid === alice)!, them = claims.find(c => c.uid === bob)!;
  const dmId = await chat.ensureDmChat(L, me, them);
  const card = { fromOwnerId: 'oa', toOwnerId: 'ob', fromRosterId: 1, toRosterId: 2, fromGives: [{ id: '10', name: 'A RB', position: 'RB' }], toGives: [{ id: '20', name: 'B WR', position: 'WR' }] };
  await chat.sendMessage(dmId, alice, 'How about this?', card);
  await chat.sendMessage(leagueChatId(L), alice, 'Hi league');
  step('alice opens a one-to-one chat with bob, sends a trade, posts in the league chat');

  await signInWithEmailAndPassword(auth, 'bob@test.dev', 'secret123');
  const chats = await new Promise<chat.ChatSummary[]>(res => {
    const off = chat.listenMyChats(bob, L, cs => { if (cs.length === 2) { off(); res(cs); } });
  });
  const dm = chats.find(c => c.kind === 'dm')!;
  assert.equal(dm.lastMessageFrom, alice);
  const msgs = await new Promise<chat.ChatMessage[]>(res => { const off = chat.listenMessages(dmId, m => { if (m.length) { off(); res(m); } }); });
  const view = cardForViewer(msgs[0].trade!, 'ob')!;
  assert.deepEqual(view.youGet.map(p => p.name), ['A RB']);
  assert.equal(view.partnerRosterId, 1);
  const leagueMsgs = await new Promise<chat.ChatMessage[]>(res => { const off = chat.listenMessages(leagueChatId(L), m => { if (m.length >= 1) { off(); res(m); } }); });
  assert.deepEqual(leagueMsgs.map(m => m.text), ['Hi league']); // join notices come from the server job
  step('bob sees both chats and the trade flipped (he gets A RB)');

  await chat.markRead(bob, dmId);
  await chat.setMuted(bob, leagueChatId(L), true);
  await chat.blockUser(bob, alice);
  step('bob marks read, mutes the league chat, blocks alice');

  await signInWithEmailAndPassword(auth, 'alice@test.dev', 'secret123');
  await assert.rejects(chat.sendMessage(dmId, alice, 'still there?'));
  step("alice can't message bob after he blocked her");
  await chat.sendMessage(leagueChatId(L), alice, 'oops wrong chat');
  const lm = await new Promise<chat.ChatMessage[]>(res => { const off = chat.listenMessages(leagueChatId(L), m => { if (m.length >= 2 && m.every(x => x.createdAt)) { off(); res(m); } }); });
  await chat.deleteMessage(leagueChatId(L), lm[lm.length - 1].id);
  assert.equal((await getDoc(doc(db, 'chats', leagueChatId(L)))).data()!.lastMessagePreview, 'Message deleted');
  await chat.deleteMessage(dmId, msgs[0].id);
  const del = await getDoc(doc(db, 'chats', dmId, 'messages', msgs[0].id));
  assert.equal(del.data()!.deleted, true); assert.equal(del.data()!.trade, undefined);
  step('alice deletes her own messages (trade removed; the chat preview no longer shows the text)');

  await signInWithEmailAndPassword(auth, 'mallory@test.dev', 'secret123');
  await assert.rejects(getDoc(doc(db, 'chats', dmId, 'messages', msgs[0].id)));
  await assert.rejects(getDoc(doc(db, 'chats', leagueChatId(L))));
  step("mallory (not in the league) can't read either chat");

  await signInWithEmailAndPassword(auth, 'bob@test.dev', 'secret123');
  await chat.unblockUser(bob, alice);
  await signInWithEmailAndPassword(auth, 'alice@test.dev', 'secret123');
  await chat.releaseMyClaim(alice, L);
  await assert.rejects(chat.sendMessage(dmId, alice, 'after leaving'));
  await assert.rejects(chat.sendMessage(leagueChatId(L), alice, 'after leaving'));
  step("after leaving the league, alice can't post in the league chat or her old one-to-one chat");
  await signInWithEmailAndPassword(auth, 'mallory@test.dev', 'secret123');
  assert.equal(await chat.claimTeam(mallory, L, { ownerId: 'oc', teamName: 'C', displayName: 'm' }), 'claimed');
  step('a freed-up team can be claimed');
  console.log('ALL OK');
  process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
