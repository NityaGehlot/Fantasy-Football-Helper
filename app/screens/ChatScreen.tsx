// app/screens/ChatScreen.tsx
// One chat: the league chat or a one-to-one chat. Trade cards, delete your own messages,
// mute, and block (one-to-one).

import { VISIBLE_SCROLLBAR } from '../components/visibleScrollbar';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { enterKeyAction, insertNewline } from '../services/composerKeys';
import { createStickyHover } from '../services/stickyHover';

// A browser with a real keyboard and mouse: Enter sends there (phones keep Return = new line).
const IS_COMPUTER =
  Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
import { Ionicons } from '../components/Icon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useChat } from '../context/ChatContext';
import { blockUser, deleteMessage, editMessage, listenMessages, sendMessage, setMuted, unblockUser, type ChatMessage } from '../services/leagueChat';
import { MAX_MESSAGE_LENGTH, cleanText, visibleMessages, type TradeCard, canChangeMessage } from '../services/leagueChatCore';
import TradeCardView from '../components/TradeCardView';
import { radius, type Palette } from '../theme';

const clock = (ms: number | null) =>
  ms ? new Date(ms).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'sending…';

/** The chat screen on phones: one chat, full screen, title and buttons in the top bar. */
export default function ChatScreen() {
  const route = useRoute<any>();
  return <ChatPane chatId={route.params?.chatId} draftTrade={route.params?.draftTrade} />;
}

/**
 * One chat. Full screen on its own (ChatScreen), or `embedded` beside the chat list on a wide
 * Messages screen, where it draws its own title bar.
 */
export function ChatPane({ chatId, draftTrade, embedded = false }: { chatId: string; draftTrade?: TradeCard | null; embedded?: boolean }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<any>();
  const { chats, claims, myClaim, myUid, states, blocked, setActiveChatId } = useChat();
  const chat = chats.find(c => c.id === chatId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<TradeCard | null>(draftTrade ?? null);
  const [selected, setSelected] = useState<string | null>(null);
  // Message being edited (its text is in the box), and the one under the mouse.
  const [editing, setEditing] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const hover = useMemo(() => createStickyHover(setHovered), []);
  useEffect(() => () => hover.dispose(), [hover]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const isDm = chatId?.startsWith('dm_');
  const otherUid = isDm && chat ? chat.members.find(m => m !== myUid) ?? null : null;
  const other = otherUid ? claims.find(c => c.uid === otherUid) : null;
  const muted = states[chatId]?.muted === true;
  const isBlocked = !!otherUid && blocked.has(otherUid);
  const nameOf = (uid: string) => claims.find(c => c.uid === uid)?.teamName ?? 'Former member';

  // A different chat (or a new trade to attach): start the composer fresh.
  useEffect(() => {
    setDraft(draftTrade ?? null);
    setText('');
    setSelected(null);
    setError(null);
  }, [chatId, draftTrade]);
  useEffect(() => {
    setActiveChatId(chatId);
    return () => setActiveChatId(null);
  }, [chatId]);
  useEffect(() => (chatId ? listenMessages(chatId, setMessages) : undefined), [chatId]);
  useEffect(() => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 50);
  }, [messages.length]);

  const title = isDm ? other?.teamName ?? 'Chat' : 'League chat';
  const headerButtons =
myUid ? (
          <View style={{ flexDirection: 'row', gap: 14, marginRight: 12 }}>
            <Pressable onPress={() => setMuted(myUid, chatId, !muted)} accessibilityLabel={muted ? 'Unmute' : 'Mute'} hitSlop={8}>
              <Ionicons name={muted ? 'notifications-off' : 'notifications-outline'} size={20} color={colors.primary} />
            </Pressable>
            {otherUid && (
              <Pressable
                onPress={() => (isBlocked ? unblockUser(myUid, otherUid) : blockUser(myUid, otherUid))}
                accessibilityLabel={isBlocked ? 'Unblock' : 'Block'}
                hitSlop={8}
              >
                <Ionicons name={isBlocked ? 'person-add-outline' : 'ban-outline'} size={20} color={isBlocked ? colors.primary : colors.danger} />
              </Pressable>
            )}
          </View>
        ) : null;
  useLayoutEffect(() => {
    if (embedded) return;
    navigation.setOptions({ title, headerRight: () => headerButtons });
  }, [embedded, navigation, title, muted, isBlocked, otherUid, myUid, chatId, colors]);

  const shown = useMemo(() => visibleMessages(messages, blocked), [messages, blocked]);
  const canSend = !!myClaim && !isBlocked && !sending && (!!cleanText(text) || (!editing && !!draft));

  const startEdit = (m: ChatMessage) => {
    setEditing(m.id);
    setText(m.text);
    setSelected(null);
    setError(null);
  };
  const cancelEdit = () => {
    setEditing(null);
    setText('');
  };
  const remove = (m: ChatMessage) => {
    setSelected(null);
    const ok = Platform.OS !== 'web' || typeof window === 'undefined' || window.confirm('Delete this message? Everyone will see "Message deleted".');
    if (!ok) return;
    if (editing === m.id) cancelEdit();
    deleteMessage(chatId, m.id).catch(() => setError("Couldn't delete that message. Check your connection."));
  };

  const send = async () => {
    if (!myUid || !canSend) return;
    setSending(true);
    setError(null);
    try {
      if (editing) {
        await editMessage(chatId, editing, text);
        setEditing(null);
        setText('');
        return;
      }
      await sendMessage(chatId, myUid, text, draft ?? undefined);
      setText('');
      setDraft(null);
    } catch (e: any) {
      setError(
        e?.message?.includes('1,000')
          ? e.message
          : editing
            ? "Couldn't save your edit. Check your connection and try again."
            : "Couldn't send. Check your connection, or this person may have blocked you."
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {embedded && (
        <View style={styles.paneHeader}>
          <View style={[styles.paneAvatar, !isDm && { backgroundColor: colors.primary }]}>
            {isDm ? (
              <Text style={styles.paneInitial}>{title.slice(0, 1).toUpperCase()}</Text>
            ) : (
              <Ionicons name="people" size={17} color={colors.onPrimary} />
            )}
          </View>
          <Text style={styles.paneTitle} numberOfLines={1}>{title}</Text>
          {headerButtons}
        </View>
      )}
      {!isDm && (
        <Text style={styles.who} numberOfLines={2}>
          Here: {claims.map(c => `${c.teamName}${c.displayName ? ` (${c.displayName})` : ''}`).join(', ') || 'just you so far'}
        </Text>
      )}
      <ScrollView ref={scrollRef} {...(embedded ? VISIBLE_SCROLLBAR : null)} style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 8 }}>
        {shown.length === 0 && <Text style={styles.empty}>No messages yet. Say hi!</Text>}
        {shown.map(m => {
          if (m.system === 'join') return <Text key={m.id} style={styles.system}>{m.text}</Text>;
          const mine = m.from === myUid;
          const changeable = canChangeMessage(m, myUid);
          // Edit/Delete: on hover with a mouse, or after a long press on a phone.
          const showActions = changeable && ((IS_COMPUTER && hovered === m.id) || selected === m.id);
          return (
            <Pressable
              key={m.id}
              style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}
              onHoverIn={() => hover.enter(m.id)}
              onHoverOut={() => hover.leave(m.id)}
            >
              {!mine && !isDm && <Text style={styles.from}>{nameOf(m.from)}</Text>}
              <Pressable
                onLongPress={() => changeable && setSelected(selected === m.id ? null : m.id)}
                onPress={() => selected && setSelected(null)}
                style={[styles.bubble, mine ? styles.mine : styles.theirs, editing === m.id && styles.editingBubble]}
              >
                {m.deleted ? (
                  <Text style={[styles.text, styles.deleted]}>Message deleted</Text>
                ) : (
                  <>
                    <Text style={[styles.text, mine && { color: colors.onPrimary }]} selectable>{m.text}</Text>
                    {m.trade && <TradeCardView card={m.trade} />}
                  </>
                )}
              </Pressable>
              <View style={styles.metaRow}>
                {changeable && (
                  // Always laid out so the row doesn't jump on hover; hidden and unclickable until shown.
                  <View style={[styles.actions, !showActions && styles.actionsHidden]} pointerEvents={showActions ? 'auto' : 'none'}>
                    <Pressable style={styles.actionBtn} onPress={() => startEdit(m)} accessibilityRole="button" accessibilityLabel="Edit message" hitSlop={6} onHoverIn={() => hover.enter(m.id, 'button')} onHoverOut={() => hover.leave(m.id, 'button')}>
                      <Ionicons name="create-outline" size={14} color={colors.textMuted} />
                      <Text style={styles.actionText}>Edit</Text>
                    </Pressable>
                    <Pressable style={styles.actionBtn} onPress={() => remove(m)} accessibilityRole="button" accessibilityLabel="Delete message" hitSlop={6} onHoverIn={() => hover.enter(m.id, 'button')} onHoverOut={() => hover.leave(m.id, 'button')}>
                      <Ionicons name="trash-outline" size={14} color={colors.danger} />
                      <Text style={[styles.actionText, { color: colors.danger }]}>Delete</Text>
                    </Pressable>
                  </View>
                )}
                <Text style={styles.time}>
                  {clock(m.createdAt)}
                  {m.editedAt && !m.deleted ? ' · edited' : ''}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {draft && (
        <View style={styles.draft}>
          <View style={{ flex: 1 }}><TradeCardView card={draft} compact /></View>
          <Pressable onPress={() => setDraft(null)} accessibilityLabel="Remove trade" hitSlop={8}>
            <Ionicons name="close-circle" size={20} color={colors.textMuted} />
          </Pressable>
        </View>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
      {!myClaim ? (
        <Text style={styles.notice}>Pick your team on the Fantasy tab to chat.</Text>
      ) : isBlocked ? (
        <Text style={styles.notice}>You blocked this person. Unblock them (top right) to chat.</Text>
      ) : (
        <View>
        {editing && (
          <View style={styles.editBar}>
            <Ionicons name="create-outline" size={15} color={colors.primary} />
            <Text style={styles.editBarText}>Editing message{IS_COMPUTER ? ' · Enter to save, Esc to cancel' : ''}</Text>
            <Pressable onPress={cancelEdit} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.editCancel}>Cancel</Text>
            </Pressable>
          </View>
        )}
        <View style={styles.composer}>
          <TextInput
            value={text}
            onChangeText={t => setText(t.slice(0, MAX_MESSAGE_LENGTH))}
            placeholder={editing ? 'Edit your message' : draft ? 'Add a note about the trade' : 'Message'}
            placeholderTextColor={colors.textSubtle}
            style={styles.input}
            multiline
            onKeyPress={(e: any) => {
              const ev = e.nativeEvent ?? {};
              if (ev.key === 'Escape' && editing) {
                e.preventDefault?.();
                return cancelEdit();
              }
              const action = enterKeyAction(ev, IS_COMPUTER);
              if (action === 'default') return;
              e.preventDefault?.();
              if (action === 'send') return void send();
              // Cmd/Ctrl+Enter: add a line break at the cursor
              const el = ev.target as HTMLTextAreaElement | undefined;
              const start = el?.selectionStart ?? text.length;
              const end = el?.selectionEnd ?? start;
              const next = insertNewline(text, start, end);
              setText(next.text.slice(0, MAX_MESSAGE_LENGTH));
              requestAnimationFrame(() => el?.setSelectionRange?.(next.cursor, next.cursor));
            }}
          />
          <Pressable style={[styles.send, !canSend && { opacity: 0.4 }]} onPress={send} disabled={!canSend} accessibilityLabel={editing ? 'Save edit' : 'Send'}>
            <Ionicons name={editing ? 'checkmark' : 'send'} size={18} color={colors.onPrimary} />
          </Pressable>
        </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const makeStyles = (c: Palette) => ({
  paneHeader: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.surface },
  paneAvatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: c.surfaceMuted },
  paneInitial: { fontWeight: '800' as const, color: c.text, fontSize: 15 },
  paneTitle: { flex: 1, fontSize: 17, fontWeight: '700' as const, color: c.text },
  who: { fontSize: 12, color: c.textMuted, paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.surface },
  empty: { textAlign: 'center' as const, color: c.textMuted, marginTop: 30 },
  system: { textAlign: 'center' as const, color: c.textSubtle, fontSize: 12, marginVertical: 4 },
  from: { fontSize: 12, color: c.textMuted, marginBottom: 2, marginLeft: 4 },
  bubble: { maxWidth: '85%' as const, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.lg },
  mine: { backgroundColor: c.primary },
  theirs: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  text: { fontSize: 15, color: c.text, lineHeight: 20 },
  deleted: { fontStyle: 'italic' as const, color: c.textMuted },
  time: { fontSize: 11, color: c.textSubtle, marginTop: 2, marginHorizontal: 4 },
  metaRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10 },
  actions: { flexDirection: 'row' as const, gap: 10 },
  actionsHidden: { opacity: 0 },
  actionBtn: { flexDirection: 'row' as const, gap: 4, alignItems: 'center' as const, paddingVertical: 5, paddingHorizontal: 8, borderRadius: 999 },
  actionText: { fontSize: 12, fontWeight: '700' as const, color: c.textMuted },
  editingBubble: { opacity: 0.6 },
  editBar: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.primarySoft },
  editBarText: { flex: 1, fontSize: 13, fontWeight: '600' as const, color: c.text },
  editCancel: { fontSize: 13, fontWeight: '700' as const, color: c.primary },
  draft: { flexDirection: 'row' as const, gap: 8, alignItems: 'flex-start' as const, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface },
  error: { color: c.danger, fontSize: 12, paddingHorizontal: 14, paddingTop: 6, backgroundColor: c.surface },
  notice: { textAlign: 'center' as const, color: c.textMuted, padding: 14, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface },
  composer: { flexDirection: 'row' as const, gap: 8, alignItems: 'flex-end' as const, padding: 10, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface },
  input: { flex: 1, minHeight: 40, maxHeight: 120, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12, paddingVertical: 9, color: c.text, fontSize: 15, backgroundColor: c.background },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.primary, alignItems: 'center' as const, justifyContent: 'center' as const },
});
