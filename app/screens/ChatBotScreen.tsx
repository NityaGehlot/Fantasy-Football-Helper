import React, { useEffect, useRef, useState } from "react";
import { usePageColumn } from '../components/PageColumn';
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Keyboard,
  Pressable
} from "react-native";
import { Ionicons } from '../components/Icon';
import PopMenu from '../components/PopMenu';
import { useFantasy } from "../context/FantasyContext";
import { useTheme, useThemedStyles } from "../context/ThemeContext";
import { display, radius, shadowFor, type Palette } from "../theme";
import { TourTarget } from '../components/TourTarget';
import { splitAiSetupNote } from '../services/aiSetupNote';
import ChatReply from '../components/ChatReply';
import StartSitPicker from "../components/StartSitPicker";
import AiRecord from "../components/AiRecord";
import LocalAiStatus from "../components/LocalAiStatus";
import BrandMark from '../components/BrandMark';

const BLANK = "____";

// One-tap questions covering each kind of advice the assistant can give. Templates with
// blanks fill the input box instead of sending, so you can type the player names.
// "Start or sit?" opens a picker of your own players instead of sending text.
const SUGGESTIONS: { label: string; icon: keyof typeof Ionicons.glyphMap; text: string; template?: boolean; picker?: boolean }[] = [
  { label: "Start or sit?", icon: "people-outline", text: "", picker: true },
  { label: "Set my lineup", icon: "list", text: "Who should I start this week?" },
  { label: "Compare players", icon: "git-compare-outline", text: `Should I start ${BLANK} or ${BLANK} this week?`, template: true },
  { label: "Waiver pickups", icon: "add-circle-outline", text: "Who are the best waiver pickups for my team?" },
  { label: "Trade ideas", icon: "swap-horizontal", text: "Who should I trade for?" },
  { label: "Who to draft", icon: "podium-outline", text: "Who should I draft next?" },
];

export default function ChatBotScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const {
    chatMessages,
    isChatTyping,
    sendChatMessage,
    stopChatReply,
    markChatAsRead,
    chatPersistenceEnabled,
    setChatPersistenceEnabled,
    clearChatHistory,
    myTeam,
    leagues,
    activeLeagueId
  } = useFantasy();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const askedRef = useRef<number | null>(null);

  // A question sent here from a notification ("Ask AI what to do"): send it once the right
  // league (and its team) is open, so the answer uses that team.
  useEffect(() => {
    const { ask, leagueId, nonce } = route.params ?? {};
    if (!ask || askedRef.current === nonce || isChatTyping) return;
    if (leagueId && leagueId !== activeLeagueId) return;
    askedRef.current = nonce ?? Date.now();
    sendChatMessage(String(ask));
    navigation.setParams({ ask: undefined, leagueId: undefined, nonce: undefined });
  }, [route.params, activeLeagueId, myTeam?.ownerId, isChatTyping]);
  const leagueName = leagues.find(l => l.leagueId === activeLeagueId)?.name;

  const [input, setInput] = useState("");
  const [selection, setSelection] = useState<{ start: number; end: number } | undefined>(undefined);
  const scrollRef = useRef<ScrollView | null>(null);
  const inputRef = useRef<TextInput | null>(null);

  useFocusEffect(
    React.useCallback(() => {
      markChatAsRead();
    }, [chatMessages.length, markChatAsRead])
  );

  const hasBlank = input.includes(BLANK);

  // Highlight the next ____ so typing a name replaces it.
  const selectNextBlank = (text: string, from = 0) => {
    const at = text.indexOf(BLANK, from);
    const idx = at >= 0 ? at : text.indexOf(BLANK);
    if (idx < 0) return setSelection(undefined);
    setSelection({ start: idx, end: idx + BLANK.length });
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isChatTyping || trimmed.includes(BLANK)) return;

    Keyboard.dismiss();
    setInput("");
    setSelection(undefined);
    await sendChatMessage(trimmed);
  };

  const fillTemplate = (text: string) => {
    setInput(text);
    selectNextBlank(text);
  };

  const useSuggestion = (s: (typeof SUGGESTIONS)[number]) => {
    if (s.picker) {
      setPickerOpen(true);
    } else if (s.template) {
      setInput(s.text);
      selectNextBlank(s.text);
    } else {
      send(s.text);
    }
  };

  // Enter sends (web); Tab jumps to the next blank in a template.
  const handleKeyPress = (e: any) => {
    const key = e.nativeEvent.key;
    if (key === "Tab" && hasBlank) {
      e.preventDefault?.();
      selectNextBlank(input, (selection?.end ?? 0));
    } else if (key === "Enter") {
      send(input);
    }
  };

  const pageColumn = usePageColumn();
  return (
    <View style={styles.container}>
      {/* Who the answers are for, then the AI status and chat options. On a phone the
          two groups stack; on a wide window they share one row. */}
      <View style={[styles.toolbar, pageColumn]}>
        <TouchableOpacity
          style={styles.context}
          disabled={!!myTeam}
          onPress={() => navigation.navigate("MainTabs", { screen: "Fantasy" })}
          accessibilityRole={myTeam ? undefined : "button"}
        >
          <Ionicons
            name={myTeam ? "shield-checkmark" : "alert-circle"}
            size={15}
            color={myTeam ? colors.success : colors.warning}
          />
          {myTeam ? (
            <Text style={styles.contextText} numberOfLines={1}>
              Advising <Text style={styles.contextStrong}>{myTeam.teamName}</Text>{leagueName ? ` in ${leagueName}` : ""}
            </Text>
          ) : (
            <Text style={[styles.contextText, { color: colors.warning, fontWeight: "700" }]} numberOfLines={1}>
              Pick your team on the Fantasy tab first
            </Text>
          )}
        </TouchableOpacity>

        <View style={styles.controls}>
          <LocalAiStatus />
          <AiRecord />
          <PopMenu
            visible={menuOpen}
            onDismiss={() => setMenuOpen(false)}
            width={290}
            anchor={
              <TouchableOpacity style={styles.optionBtn} onPress={() => setMenuOpen(true)} accessibilityLabel="Chat options">
                <Ionicons name="ellipsis-horizontal" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            }
            items={[
              {
                key: 'saveHistory',
                label: chatPersistenceEnabled ? 'Stop saving chat history' : 'Save chat on this device',
                icon: 'bookmark-outline',
                onPress: () => { setMenuOpen(false); setChatPersistenceEnabled(!chatPersistenceEnabled); },
              },
              {
                key: 'clear',
                label: 'Clear this chat',
                icon: 'trash-outline',
                danger: true,
                disabled: isChatTyping,
                onPress: () => { setMenuOpen(false); clearChatHistory(); },
              },
            ]}
          />
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.chat}
        contentContainerStyle={[pageColumn, { paddingVertical: 8, paddingHorizontal: 12 }]}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
      >
        {chatMessages.length === 0 && (
          <View style={styles.welcome}>
            <View style={{ marginBottom: 4 }}>
              <BrandMark size={56} />
            </View>
            <Text style={styles.welcomeTitle}>Ask your assistant</Text>
            <Text style={styles.welcomeText}>Lineups, pickups, trades, the draft. Answers use your roster, matchups and injuries.</Text>
          </View>
        )}

        {chatMessages.map(m => {
          const isUser = m.role === "user";
          const isPending = !isUser && m.text === "" && isChatTyping;
          const { text: shown, note } = isUser ? { text: m.text, note: null } : splitAiSetupNote(m.text);
          return (
            <View key={m.id} style={[styles.row, isUser ? styles.rowUser : styles.rowBot]}>
              {!isUser && (
                <View style={{ marginRight: 6 }}>
                  <BrandMark size={26} />
                </View>
              )}
              <View style={[styles.bubble, isUser ? styles.userBubble : styles.botBubble, { gap: 10 }]}>
                {(isPending || !!shown) &&
                  (isUser || isPending ? (
                    <Text style={isUser ? styles.userText : styles.botText} selectable>
                      {isPending ? "Thinking…" : shown}
                    </Text>
                  ) : (
                    <ChatReply text={shown} style={styles.botText} />
                  ))}
                {note && (
                  <Pressable
                    onPress={() => navigation.navigate("LocalAi")}
                    accessibilityRole="link"
                    style={({ pressed, hovered }: any) => [styles.aiCard, (pressed || hovered) && { borderColor: colors.primary }]}
                  >
                    <View style={styles.aiCardIcon}>
                      <Ionicons name="sparkles" size={18} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.aiCardTitle}>{note === "setup" ? "Set up AI on your computer" : "Check your AI setup"}</Text>
                      <Text style={styles.aiCardText}>
                        {note === "setup"
                          ? "It's free and private, and lets the assistant answer any question and explain its picks."
                          : "The AI on your computer didn't answer. Make sure Ollama is running, then test the connection."}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.primary} />
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.suggestions, pageColumn]}
        contentContainerStyle={{ gap: 8, paddingRight: 8 }}
        keyboardShouldPersistTaps="handled"
      >
        {SUGGESTIONS.map(s => (
          <TourTarget key={s.label} id={s.picker ? 'start-sit' : `ask-${s.label}`}>
          <TouchableOpacity
            style={[styles.suggestion, isChatTyping && { opacity: 0.5 }]}
            onPress={() => useSuggestion(s)}
            disabled={isChatTyping}
          >
            <Ionicons name={s.icon} size={14} color={colors.primary} />
            <Text style={styles.suggestionText}>{s.label}</Text>
          </TouchableOpacity>
          </TourTarget>
        ))}
      </ScrollView>

      <StartSitPicker
        visible={pickerOpen}
        team={myTeam}
        onClose={() => setPickerOpen(false)}
        onAsk={q => send(q)}
        onTypeOwn={fillTemplate}
      />

      {hasBlank && <Text style={[styles.blankHint, pageColumn]}>Replace each ____ with a player name (Tab jumps to the next one).</Text>}

      <View style={[styles.inputRow, pageColumn]}>
        <TextInput
          ref={inputRef}
          value={input}
          onChangeText={t => {
            setInput(t);
            setSelection(undefined);
          }}
          selection={selection}
          onSelectionChange={() => selection && setSelection(undefined)}
          onKeyPress={handleKeyPress}
          placeholder="Ask about lineups, waivers, trades, or the draft…"
          placeholderTextColor={colors.textSubtle}
          style={styles.input}
          multiline={false}
        />
        {isChatTyping ? (
          <TouchableOpacity onPress={stopChatReply} style={[styles.sendBtn, styles.stopBtn]} accessibilityRole="button" accessibilityLabel="Stop the reply">
            <View style={styles.stopSquare} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={() => send(input)}
            style={[styles.sendBtn, (!input.trim() || hasBlank) && { opacity: 0.5 }]}
            disabled={hasBlank}
            accessibilityLabel="Send"
          >
            <Ionicons name="send" size={18} color={colors.onPrimary} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const makeStyles = (c: Palette) => ({
  container: { flex: 1, padding: 12, backgroundColor: c.background },
  toolbar: { flexDirection: "row" as const, flexWrap: "wrap" as const, alignItems: "center" as const, columnGap: 12, rowGap: 8, marginBottom: 6 },
  context: { flexGrow: 1, flexBasis: 260, minWidth: 0, flexDirection: "row" as const, alignItems: "center" as const, gap: 6 },
  contextStrong: { fontWeight: "800" as const, color: c.text },
  controls: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
  contextText: { flex: 1, fontSize: 13, color: c.textMuted },
  optionBtn: { width: 34, height: 34, alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: c.surface, borderRadius: 17, borderWidth: 1, borderColor: c.border },
  optionBtnText: { color: c.text, fontSize: 12, fontWeight: "600" as const },
  // Reaches the window edges so its scrollbar sits at the far right; the padding comes back inside.
  chat: { flex: 1, marginHorizontal: -12 },
  welcome: { alignItems: "center" as const, padding: 24, gap: 8 },
  welcomeIcon: { width: 54, height: 54, borderRadius: 27, backgroundColor: c.primarySoft, alignItems: "center" as const, justifyContent: "center" as const },
  welcomeTitle: { ...display, fontSize: 36, lineHeight: 38, color: c.text },
  welcomeText: { fontSize: 14, color: c.textMuted, textAlign: "center" as const, lineHeight: 20, maxWidth: 420 },
  row: { flexDirection: "row" as const, alignItems: "flex-end" as const, marginVertical: 4 },
  rowUser: { justifyContent: "flex-end" as const },
  rowBot: { justifyContent: "flex-start" as const },
  avatar: { width: 26, height: 26, borderRadius: 13, backgroundColor: c.primary, alignItems: "center" as const, justifyContent: "center" as const, marginRight: 6 },
  bubble: { maxWidth: "82%" as const, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.lg },
  userBubble: { backgroundColor: c.primary, borderBottomRightRadius: 4 },
  // The assistant answers as plain text on the page, like a document; only your own messages are bubbles
  botBubble: { backgroundColor: "transparent", paddingHorizontal: 4, maxWidth: "92%" as const },
  userText: { color: c.onPrimary, fontSize: 15, lineHeight: 21 },
  botText: { color: c.text, fontSize: 15, lineHeight: 23 },
  aiCard: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: c.primarySoft, backgroundColor: c.surface, maxWidth: 460 },
  aiCardIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: c.primarySoft, transform: [{ rotate: '-6deg' }] },
  aiCardTitle: { fontSize: 15, fontWeight: '800' as const, color: c.text },
  aiCardText: { fontSize: 13, lineHeight: 18, color: c.textMuted, marginTop: 2 },
  suggestions: { flexGrow: 0, marginBottom: 8 },
  suggestion: { flexDirection: "row" as const, alignItems: "center" as const, gap: 5, backgroundColor: c.primarySoft, borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 12 },
  suggestionText: { color: c.primary, fontWeight: "700" as const, fontSize: 13 },
  blankHint: { fontSize: 12, color: c.textMuted, marginBottom: 6, marginLeft: 4 },
  inputRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
  input: { flex: 1, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, paddingVertical: 10, paddingHorizontal: 14, borderRadius: radius.pill, fontSize: 15, color: c.text },
  sendBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: c.primary, alignItems: "center" as const, justifyContent: "center" as const },
  stopBtn: { backgroundColor: c.text },
  stopSquare: { width: 14, height: 14, borderRadius: 3, backgroundColor: c.background },
});
