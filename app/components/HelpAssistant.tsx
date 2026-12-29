// app/components/HelpAssistant.tsx
// "?" in the top bar: ask how anything in the app works. Answers come from the app guide
// (worded by the AI when it's running) with buttons that take you to the right screen.

import React, { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from './Icon';
import { SheetHeader, useSheetLayout } from './Sheet';
import HeaderIconButton from './HeaderIconButton';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { askAppHelp } from '../services/appHelp';
import { GUIDE, type GuideTopic } from '../services/appGuide';
import { openTutorial } from '../services/onboarding';
import { openTab } from '../navigationRef';
import { radius, shadowFor, type Palette, popupSurface, display, shade, teamSheen } from '../theme';

type Msg = { role: 'user' | 'help'; text: string; topics?: GuideTopic[] };

const STARTERS = ['How do I add my league?', 'What do the win odds mean?', 'How does IR work?', 'How do I get start/sit advice?', 'How do notifications work?'];

export default function HelpAssistant() {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const scroll = useRef<ScrollView | null>(null);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setInput('');
    setMsgs(m => [...m, { role: 'user', text: question }]);
    setBusy(true);
    const answer = await askAppHelp(question);
    setMsgs(m => [...m, { role: 'help', text: answer.text, topics: answer.topics }]);
    setBusy(false);
  };

  const sheetLayout = useSheetLayout();
  return (
    <>
      <HeaderIconButton icon="help-circle-outline" label="Help: how to use the app" onPress={() => setOpen(true)} />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={[styles.backdrop, sheetLayout.backdrop]} onPress={() => setOpen(false)}>
          <Pressable style={[styles.sheet, sheetLayout.sheet]} onPress={e => e.stopPropagation?.()}>
            <SheetHeader
              title="App help"
              icon="compass"
              onClose={() => setOpen(false)}
            />
            {/* The tour is the fastest way to learn the app, so it gets the loudest spot. */}
            <Pressable
              onPress={() => { setOpen(false); openTutorial(); }}
              accessibilityRole="button"
              accessibilityLabel="Take the app tour"
              style={({ pressed, hovered }: any) => [styles.tourCard, (pressed || hovered) && { opacity: 0.92 }]}
            >
              <View style={styles.tourIcon} aria-hidden>
                <Ionicons name="compass" size={22} color="#ffffff" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.tourTitle}>Take the tour</Text>
                <Text style={styles.tourSub}>A one-minute walk through every tab</Text>
              </View>
              <View style={styles.tourGo} aria-hidden>
                <Ionicons name="play" size={16} color={colors.primary} />
              </View>
            </Pressable>
            <ScrollView ref={scroll} style={{ maxHeight: 400 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
              {msgs.length === 0 && (
                <View style={{ gap: 6 }}>
                  <Text style={styles.intro}>Ask anything, or tap a question:</Text>
                  {STARTERS.map(s => (
                    <Pressable key={s} style={styles.starter} onPress={() => ask(s)}>
                      <Text style={styles.starterText}>{s}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {msgs.map((m, i) => (
                <View key={i} style={[styles.bubble, m.role === 'user' ? styles.userBubble : styles.helpBubble]}>
                  <Text style={m.role === 'user' ? styles.userText : styles.helpText}>{m.text}</Text>
                  {m.topics
                    ?.filter(t => t.screen)
                    .slice(0, 2)
                    .map(t => (
                      <Pressable
                        key={t.id}
                        style={styles.go}
                        onPress={() => {
                          setOpen(false);
                          openTab(t.screen!);
                        }}
                      >
                        <Ionicons name="arrow-forward-circle" size={15} color={colors.primary} />
                        <Text style={styles.goText}>{t.goLabel ?? `Go to ${t.screen}`}</Text>
                      </Pressable>
                    ))}
                </View>
              ))}
              {busy && <ActivityIndicator style={{ padding: 8 }} />}
            </ScrollView>
            <View style={styles.inputRow}>
              <TextInput
                value={input}
                onChangeText={setInput}
                onSubmitEditing={() => ask(input)}
                placeholder="e.g. How do I see my win odds?"
                placeholderTextColor={colors.textSubtle}
                style={styles.input}
              />
              <Pressable style={[styles.send, (!input.trim() || busy) && { opacity: 0.5 }]} onPress={() => ask(input)} disabled={!input.trim() || busy} accessibilityLabel="Ask">
                <Ionicons name="send" size={16} color={colors.onPrimary} />
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const makeStyles = (c: Palette) => ({
  backdrop: { flex: 1, backgroundColor: c.overlay, justifyContent: 'center' as const, alignItems: 'center' as const, padding: 16 },
  sheet: { ...popupSurface(c), maxWidth: 460 },
  header: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, marginBottom: 10 },
  title: { flex: 1, fontSize: 19, fontWeight: '800' as const, color: c.text },
  tourCard: { ...teamSheen, borderWidth: 0, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, padding: 14, marginBottom: 14, borderRadius: 18, overflow: 'hidden' as const, backgroundColor: shade(c.primary, c.background === '#0b1020' ? -0.45 : -0.1) },
  tourIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: 'rgba(255,255,255,0.18)', transform: [{ rotate: '-6deg' }] },
  tourTitle: { ...display, fontSize: 26, lineHeight: 28, color: '#ffffff' },
  tourSub: { fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  tourGo: { width: 36, height: 36, borderRadius: 18, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: '#ffffff' },
  intro: { fontSize: 13, color: c.textMuted, lineHeight: 18 },
  starter: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 12 },
  starterText: { color: c.text, fontWeight: '500' as const, fontSize: 14 },
  bubble: { borderRadius: radius.md, padding: 10, marginVertical: 4, maxWidth: '92%' as const },
  userBubble: { alignSelf: 'flex-end' as const, backgroundColor: c.primary },
  helpBubble: { alignSelf: 'flex-start' as const, backgroundColor: c.surfaceMuted },
  userText: { color: c.onPrimary, fontSize: 14 },
  helpText: { color: c.text, fontSize: 14, lineHeight: 20 },
  go: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 5, marginTop: 8 },
  goText: { color: c.primary, fontWeight: '700' as const, fontSize: 13 },
  inputRow: { flexDirection: 'row' as const, gap: 8, marginTop: 10 },
  input: { flex: 1, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceMuted, color: c.text, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 9, fontSize: 14 },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.primary, alignItems: 'center' as const, justifyContent: 'center' as const },
});
