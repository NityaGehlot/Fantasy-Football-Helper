# League Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A per-league Messages tab (league chat + one-to-one chats), "Message about this trade" with a trade card, and push for unread messages.

**Architecture:** Pure helpers (`app/services/leagueChatCore.ts`) hold ids, unread counting, trade-card flipping and join links; `app/services/leagueChat.ts` wraps Firestore (claims, chats, messages, read state, blocks); `ChatContext` keeps live listeners for the active league. The project-B push job gains `mode=messages`, whose decisions live in pure `app/backend/push/messages.ts`; it also deletes fake claims.

**Tech Stack:** Expo/React Native web, Firebase Auth + Firestore (web SDK in the app, Admin SDK in the job), node:test via ts-node, Firestore emulator (firebase-tools@13).

**Spec:** `docs/superpowers/specs/2026-12-24-league-chat-design.md`

## Global Constraints

- Firestore paths (exact): `leagueMembers/{leagueId}/claims/{ownerId}` `{uid, teamName, displayName, claimedAt}`; `leagueMembers/{leagueId}/uids/{uid}` `{ownerId, claimedAt}`; `chats/{chatId}` `{leagueId, kind, members, ownerIds, lastMessageAt, lastMessageFrom, lastMessagePreview}`; `chats/{chatId}/messages/{id}` `{from, text, trade?, system?, createdAt, deleted?}`; `users/{uid}/chatState/{chatId}` `{lastReadAt, muted}`; `users/{uid}/blocked/{otherUid}` `{at}`.
- Ruling vs spec: claims collection is named `claims` (spec says `teams`) so the job's collection-group query can't collide with other `teams` collections.
- Chat ids: league `league_{leagueId}`; one-to-one `dm_{leagueId}_{uidA}_{uidB}`, uids sorted.
- Message text: trimmed, 1-1000 characters. Push preview: first 80 characters.
- One account per Sleeper team (roster owner); one team per account per league; first claim wins.
- People appear as Sleeper team name + Sleeper display name; never email.
- Message push: unread, older than 2 minutes, not muted, not from someone the reader blocked, not already notified, pushPrefs.messages !== false; one push per chat; no quiet hours.
- Join link: `{origin}{EXPO_BASE_URL}/?join={leagueId}`.

## Review Focus

1. A team's claimer releases it (switches team) → their old one-to-one chats stay readable to both, but new messages to that team go to the new claimer's chat, not the old one.
2. Someone sends 30 messages in a minute → the recipient gets one push for the chat, not 30.
3. A message arrives for a chat you have open in the app → it's marked read immediately; no pop-up, no push.
4. Blocked person posts in the league chat → hidden for the blocker, still visible to everyone else.
5. Backend unreachable (GitHub Pages today) → the trade card shows players; "Grade it for me" says the grader isn't available instead of spinning.

---

### Task 1: Pure chat helpers

**Files:** Create `app/services/leagueChatCore.ts`; Test `tests/leagueChat.test.ts`

**Interfaces — Produces:**
- `leagueChatId(leagueId: string): string`, `dmChatId(leagueId: string, a: string, b: string): string`
- `cleanText(text: string): string | null` (trimmed; null when empty or > 1000)
- `type TradeCard = { fromOwnerId: string; toOwnerId: string; fromRosterId: number; toRosterId: number; fromGives: CardPlayer[]; toGives: CardPlayer[] }`, `type CardPlayer = { id: string; name: string; position: string }`
- `cardForViewer(card: TradeCard, viewerOwnerId: string): { youGive: CardPlayer[]; youGet: CardPlayer[]; partnerRosterId: number; mine: boolean } | null` (null when the viewer is neither side)
- `isUnread(lastMessageAt: number | null, lastMessageFrom: string | null, lastReadAt: number | null, myUid: string): boolean` (your own last message never counts)
- `joinLink(origin: string, base: string, leagueId: string): string`, `parseJoin(search: string): string | null` (digits only)
- `visibleMessages<T extends { from: string }>(messages: T[], blocked: Set<string>): T[]` (Review Focus 4)
- `dmPartnerFor(claims: Claim[], ownerId: string): Claim | null` — the team's current claimer, so a chat after a re-claim goes to the new person (Review Focus 1)

- [ ] Step 1: tests — `dmChatId('1','b','a') === dmChatId('1','a','b') === 'dm_1_a_b'`; `cleanText('  hi ') === 'hi'`, `cleanText('   ') === null`, `cleanText('x'.repeat(1001)) === null`, 1000 chars ok; `cardForViewer` for the receiver flips sides and gives `partnerRosterId = fromRosterId`, for an outsider returns null; `isUnread(10,'them',5,'me')` true, `(10,'me',5,'me')` false, `(10,'them',null,'me')` true, `(null,…)` false; `joinLink('https://nityagehlot.github.io','/Fantasy-Football-Helper','123') === 'https://nityagehlot.github.io/Fantasy-Football-Helper/?join=123'`; `parseJoin('?join=123')==='123'`, `parseJoin('?join=12a')===null`. `visibleMessages` drops only blocked senders' messages; `dmPartnerFor` returns the claim for that ownerId (after a re-claim, the new uid), null when unclaimed.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: run → PASS.

### Task 2: Firestore rules + emulator tests

**Files:** Modify `firestore.rules`, `firestore.rules.previous` (copy of the current rules), `tests-rules/rules.test.cjs`

- [ ] Step 1: tests (helper `claim(uid, lid, ownerId)` = batch of both docs):
  - claim own team in one batch succeeds; second account claiming same ownerId fails; same account claiming a second team in the same league fails; writing `uids` without the matching `claims` doc fails; writing a claim with `uid` of someone else fails.
  - releasing (batch delete both) by the claimer succeeds, by another fails.
  - league chat: member creates `chats/league_1` and posts `{from: me, text, createdAt: serverTimestamp()}`; non-member can't read or post; `from` someone else fails; text '' or 1001 chars fails; editing someone else's message fails; author sets `deleted: true, text: ''` succeeds; author changing text to something else fails.
  - one-to-one: both members can read and post; a third league member can't read; creating with a non-member fails; when B has `users/B/blocked/A`, A can't create the chat or post in it.
  - chat doc update by a member limited to `lastMessageAt`, `lastMessageFrom`, `lastMessagePreview`.
  - `chatState` and `blocked` owner-only.
- [ ] Step 2: run `NODE_PATH=<rulesdeps> npx -y -p firebase-tools@13 firebase emulators:exec --only firestore --project demo-ffh "node --test tests-rules/rules.test.cjs"` → new tests FAIL.
- [ ] Step 3: rules. Claims create requires `request.resource.data.uid == request.auth.uid` and `getAfter(.../uids/$(request.auth.uid)).data.ownerId == ownerId`; uids create requires `uid == auth.uid`, `!exists` (implicit in create) and `getAfter(.../claims/$(request.resource.data.ownerId)).data.uid == auth.uid`. Membership function `inLeague(lid) = exists(/leagueMembers/$(lid)/uids/$(request.auth.uid))`. Claims and uids readable by league members (and by any signed-in user for `claims`, so a newcomer can see which teams are taken).
- [ ] Step 4: run → all PASS.

### Task 3: Firestore client + ChatContext

**Files:** Create `app/services/leagueChat.ts`, `app/context/ChatContext.tsx`; Modify `app/AppNavigator.tsx` (wrap in `ChatProvider` inside `NotificationProvider`)

**Interfaces — Consumes:** Task 1 (`Claim` type lives in leagueChatCore). **Produces:**
- `claimTeam(uid, leagueId, team: {ownerId, teamName, displayName}): Promise<'claimed' | 'mine' | {takenBy: string}>` (takenBy = that claim's teamName/displayName; posts the join system message `{system: 'join', text: '{displayName} joined as {teamName}'}` on first claim)
- `releaseClaim(uid, leagueId, ownerId): Promise<void>`
- `listenClaims(leagueId, cb: (claims: Claim[]) => void): () => void`, `type Claim = { ownerId; uid; teamName; displayName }`
- `listenMyChats(uid, leagueId, cb)`, `listenMessages(chatId, cb, limit = 50)`, `sendMessage(chatId, uid, text, trade?)`, `deleteMessage(chatId, id)`, `markRead(uid, chatId)`, `setMuted(uid, chatId, muted)`, `blockUser(uid, other)`, `unblockUser(uid, other)`, `ensureDmChat(leagueId, me: Claim, them: Claim): Promise<string>`
- `useChat(): { claims; myClaim; claimStatus: 'none' | 'claimed' | {takenBy}; chats: ChatSummary[]; unreadCount: number; blocked: Set<string>; openChat(id) ; activeChatId }`

- [ ] Step 1: ChatContext claims the active league's team when `myTeam` and the user are set (Sleeper display name from `getLeagueUsers`), releases the old claim when the team changes, keeps listeners for claims, chats, chatState and blocked, and computes `unreadCount` with `isUnread` (blocked senders excluded).
- [ ] Step 2: `npm run typecheck` → clean; `npm test` → PASS.

### Task 4: Messages tab, chat screen, trade card, entry points, join link

**Files:** Create `app/screens/MessagesScreen.tsx`, `app/screens/ChatScreen.tsx`, `app/components/TradeCardView.tsx`, `app/components/MessageTradeButton.tsx`; Modify `app/AppNavigator.tsx` (tab `Messages` between Trades and ChatBot with unread badge; stack screen `Chat`), `app/screens/TradeIdeasScreen.tsx` (idea + offer cards), `app/components/TradeForSheet.tsx` (hand-built trade), `app/navigationRef.ts` (`openTab` accepts 'Messages')

- [ ] Step 1: MessagesScreen — claim status banner (taken → "Mike's Team is already claimed by Alex in FF Helper. Ask your league." with a team switch hint); league chat row; one-to-one rows newest first with unread dots; "Not on FF Helper yet" teams with **Invite** (copies `joinLink`, "Copied" for 2 s via expo-clipboard).
- [ ] Step 2: ChatScreen — header with who's here (league) or team name (DM) and a menu (Mute/Unmute, Block/Unblock for DMs); messages newest at bottom, own on the right, system join lines centered, deleted shown as "Message deleted"; long-press own → Delete; composer disabled with a reason when not claimed; marks read on open and on each new message while open; blocked users' messages hidden.
- [ ] Step 3: TradeCardView — `cardForViewer`; "You give / You get"; **Grade it for me** → existing grade-trade client with `partnerRosterId`, `give` = youGive ids, `get` = youGet ids, `mode: 'receive'` for the receiver and `'send'` for the sender; on network failure shows "The trade grader isn't available right now." (Review Focus 5).
- [ ] Step 4: MessageTradeButton(`{ partnerOwnerId, partnerRosterId, give, get }`) — partner claimed → `ensureDmChat` then open Chat with a prefilled trade card draft; not claimed → Invite (copy join link) with the existing copy-pitch still available.
- [ ] Step 5: join link — on load after sign-in, `parseJoin(location.search)`: if the league isn't in the account, `addLeague(id)` then switch to it and open Fantasy (team pick); strip `?join=` from the address bar.
- [ ] Step 6: in-app pop-up — new message in a chat that isn't open and isn't muted → `showNow` once per chat per minute (Review Focus 3: open chat → none).
- [ ] Step 7: `npm run typecheck`, `npm test` → clean/PASS.

### Task 5: Push for unread messages + fake-claim cleanup

**Files:** Create `app/backend/push/messages.ts`; Test `tests/backend/pushMessages.test.ts`; Modify `scripts/push/send.ts` (mode `messages`), `.github/workflows/push-notifications.yml` (choice option `messages`), `app/services/webPush.ts` + `app/components/NotificationBell.tsx` (toggle `messages`, "New messages"), `app/services/webPushCore.ts` (`openTarget` accepts `open=chat&chat={id}`), `docs/push-setup.md` (third cron job, every 5 minutes, body `{"ref":"main","inputs":{"mode":"messages"}}`)

**Interfaces — Produces:**
- `type ChatForPush = { id: string; leagueName: string; senderName: string; lastMessageAt: number; lastMessageFrom: string; preview: string; recipients: { uid: string; muted: boolean; blockedSender: boolean; prefsOn: boolean; notifiedAt: number | null; unread: number }[] }`
- `messagePushes(chats, now): { uid: string; chatId: string; title: string; body: string; url: string; lastMessageAt: number }[]`
- `fakeClaims(claims: { ownerId: string }[], leagueUserIds: Set<string>): string[]`

- [ ] Step 1: tests — message 1 minute old → no push; 3 minutes old, unread → one push `{ title: 'goongent · Mike's Team', body: '3 new messages: ' + first 80 chars, url: '?open=chat&chat=dm_1_a_b' }`; 1 unread → body is just the preview; muted / blocked sender / prefs off / already notified (`notifiedAt >= lastMessageAt`) / sender themself → none; 30 messages in one chat → one push (Review Focus 2); `fakeClaims([{ownerId:'1'},{ownerId:'x'}], new Set(['1']))` → `['x']`; `openTarget('?open=chat&chat=dm_1_a_b')` → `{ screen: 'chat', chatId: 'dm_1_a_b' }`.
- [ ] Steps 2-4: FAIL → implement → PASS.
- [ ] Step 5: send.ts `messages`: query `chats` where `lastMessageAt > now - 1 day`; build recipients (league chat: `leagueMembers/{lid}/uids`; DM: members); read chatState, blocked, pushPrefs, pushState `msg-{chatId}`; send through the existing `deliver` path with subscriptions; save `notifiedAt`. Cleanup: claims created in the last day (collection group `claims`, `claimedAt > now - 1 day`) checked against Sleeper `getLeagueUsers`; delete fake claim + its uids doc. Log counts only.
- [ ] Step 6: `npm test`, typecheck, `MODE=messages npm run push:send` without secrets exits 1 with the existing message.

### Task 6: End-to-end, reviews, push

- [ ] Playwright with the Firestore + Auth emulators: two accounts claim two teams in one league, A sends a trade card to B, B sees it flipped ("You get" = A's players) and the unread badge; third account can't read the one-to-one chat.
- [ ] Final whole-branch review on the most capable model, covering security; fix Critical/Important test-first.
- [ ] `npm test`, typecheck, rules tests, e2e. Commit and push to `main` only when the user asks.
