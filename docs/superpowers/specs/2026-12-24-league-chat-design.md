# League chat (project C)

Date: 2026-12-24 · Approved in conversation ("mostly my own league of friends, that sounds right")

## Intent

Let people in the same Sleeper league talk inside FF Helper: a league group chat, one-to-one
chats, and above all "Message about this trade", which opens a chat with the other team with
the trade attached. Today the trade agent writes a pitch message you copy into Sleeper by hand.

Who it's for: mostly the owner's own league of friends, who open FF Helper from the GitHub Pages
link. Sleeper offers no way for other apps to send its messages, so this only connects league-mates
who all use FF Helper.

## Goals

- A **Messages** tab, per league (the active league, like the other tabs):
  - **League chat**: everyone in the league who's on FF Helper.
  - **One-to-one chats** with each team whose owner is on FF Helper.
  - Teams not on FF Helper are listed with **Invite**, which copies a join link to paste into
    Sleeper's own chat.
- **Message about this trade** on trade ideas, trade offers, and hand-built trades. It opens the
  one-to-one chat with that team and attaches a **trade card**.
- **Trade card**: who gives what, shown from the reader's side ("You give / You get"), with
  **Grade it for me**, which runs the app's existing trade grader for the reader's own team.
- Unread counts on the Messages tab, and a notification for new messages (in-app pop-up while the
  tab is open; browser push when it's closed, using project B's pipeline).
- Delete your own messages; mute a chat; block a person (they can't message you one-to-one and
  their league-chat messages are hidden from you).
- Text only, up to 1,000 characters per message.

## Non-goals

- Photos, files, reactions, typing indicators, read receipts per person, editing messages.
- Sending or accepting trades in Sleeper (project G).
- Chatting across leagues, or with people outside the league.
- Moderation tools beyond delete-own, mute and block.

## Anti-goals

- Anyone outside the league reading the messages. Only the people in a conversation can read it.
- Showing email addresses. People appear as their Sleeper team (team name and Sleeper display
  name, which the league already shows everyone).
- Notification spam: one push per chat per round of new messages, never one per message.

## Identity (who's who)

- Sleeper has no sign-in other apps can use, so FF Helper can't prove which Sleeper team is yours.
- For a league of friends that's acceptable. A team can be **claimed by only one FF Helper account**
  (the first to claim it); you claim your team when you pick it, as today.
- Everyone in the league sees which teams are claimed, so friends would notice a mix-up. If your
  team is already claimed by someone else, the app says so and tells you to ask the league (no
  automatic take-over).
- You can release your claim (switching teams, or leaving the league in FF Helper).
- Not built: the browser-extension Sleeper check (it was considered; mostly-friends leagues don't
  need it).

## Approaches considered

**Where the messages live and how they arrive**

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Firestore, with live updates in the open app; the project-B GitHub job, started by cron-job.org every 5 minutes, sends browser push for messages nobody has read | Free; instant while the app is open; up to ~5-10 minutes late when the tab is closed |
| B | Firestore plus a Cloud Function on each new message | Instant push, but needs Firebase's pay-as-you-go plan (rejected in project B) |
| C | The sender's browser sends the push directly | Would put the private push key in every browser: anyone could send pushes as FF Helper. Not safe |

**Identity**: extension-verified teams (considered; heavier, computer-only) vs. **first claim wins
(chosen)** for a friends league.

## Design

### Data (Firestore)

- `leagueMembers/{leagueId}/teams/{ownerId}`: `{ uid, teamName, displayName, claimedAt }`, one
  per claimed Sleeper team.
- `leagueMembers/{leagueId}/uids/{uid}`: `{ ownerId, claimedAt }`, so rules can check "is this
  account in the league" with one lookup.
- `chats/{chatId}`: `{ leagueId, kind: 'league' | 'dm', members: [uid…], ownerIds: {uid: ownerId},
  lastMessageAt, lastMessageFrom, lastMessagePreview }`.
  - League chat id: `league_{leagueId}`. Membership comes from `leagueMembers` (not stored).
  - One-to-one id: `dm_{leagueId}_{uidA}_{uidB}` (the two uids sorted).
- `chats/{chatId}/messages/{id}`: `{ from: uid, text, trade?: TradeCard, createdAt (server time),
  deleted?: true }`.
- `users/{uid}/chatState/{chatId}`: `{ lastReadAt, muted }`.
- `users/{uid}/blocked/{otherUid}`: `{ at }`.

### Rules (in `firestore.rules`, with emulator tests)

- Claiming: create `teams/{ownerId}` only if it doesn't exist and `uid == auth.uid`, together with
  the matching `uids/{uid}` doc; only the claimer can delete their claim. Readable by signed-in
  league members.
- League chat messages: read and create only by accounts with a `uids/{uid}` doc in that league;
  `from == auth.uid`; `createdAt == request.time`; text 1-1000 chars.
- One-to-one chats: only the two members can read; creating needs both to be league members and
  the other person not to have blocked you.
- Messages can't be edited; the author can set `deleted: true` and clear the text.
- `chatState` and `blocked`: owner only.

### App

- **Messages tab** (between Trades and Assistant): the league chat at the top, then one-to-one
  chats newest first with unread badges, then "Not on FF Helper yet" teams with **Invite**.
- **Chat screen**: messages with team name and time, your own on the right; a composer; long-press
  your own message to delete; menu with mute and block.
- **Trade card** inside messages; **Grade it for me** calls the existing `/grade-trade` with the
  reader's own team (works once the backend is reachable, as today: locally now, online after
  project E). While the backend can't be reached, the card still shows the players.
- **Message about this trade**: in trade ideas, trade offers and the hand-built trade sheet. If the
  other team isn't on FF Helper, it offers Invite instead (plus the existing copy-pitch flow).
- **Join link**: `…/Fantasy-Football-Helper/?join={leagueId}`. Opening it (after sign-in) adds the
  league to your account and asks you to pick your team.
- Live updates with Firestore listeners while the app is open; the tab badge counts chats with
  messages newer than your `lastReadAt`. An in-app pop-up for a new message unless that chat is
  open or muted.

### Push for new messages

- The project-B job gets `mode=messages`; a third cron-job.org job starts it every 5 minutes.
- For each chat with a message newer than a member's `lastReadAt` and older than 2 minutes (so
  people chatting live aren't pushed), not muted, not from someone they blocked, and not already
  notified: one push per chat, e.g. "goongent · Mike's Team: 3 new messages" with the last message's
  first 80 characters; tap → that chat.
- New toggle in the notification settings: **New messages** (on by default). No quiet hours.
- `pushState` remembers the last message time notified per chat.

## Calls made after the builder check (author's calls, check these)

- **Outsiders who know the league id.** Firestore rules can't ask Sleeper whether a team is real,
  so someone who skips the app could claim a made-up team and read the league chat. Three layers,
  no moderation tools:
  1. The app only lets you claim a team that's in the league's Sleeper rosters.
  2. Every claim posts "Alex joined as Mike's Team" in the league chat, and the chat header lists
     who's here, so friends see a stranger at once.
  3. The 5-minute push job checks every claim against Sleeper's league members and deletes claims
     for teams that don't exist (fake team ids), with their one-to-one chats.
  Claiming a real team nobody has claimed yet can't be prevented this way; the join notice is how
  friends notice it.
- **Co-owners.** One account per Sleeper team (the roster's owner). A co-owner of a co-managed team
  can't claim it; rare in a friends league, and it keeps one-to-one chats one person per team.

## Testing

- Rules tests for every path above, including: non-member can't read league chat; third person
  can't read a one-to-one chat; blocked person can't start a chat; can't claim a claimed team;
  can't post as someone else; can't edit others' messages.
- Unit tests: chat id building, unread counting, trade card flipping to the reader's side,
  message-push selection (2-minute delay, muted, blocked, already notified, one push per chat).
- Browser check of the Messages tab and chat screen with two signed-in test accounts against the
  Firestore emulator.

## Left to the builder

Screen layout and styling (match the app's existing cards and dark mode), message list paging
(load the newest 50, more on scroll), exact copy, how listeners are shared between tab and screen.
