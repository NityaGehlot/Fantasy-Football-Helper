// app/screens/LocalAiScreen.tsx
// "Use AI on your computer": set up Ollama (free, runs on your own computer), allow this site,
// test the connection and turn it on. Without it the chat answers with the app's computed advice.

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '../components/Icon';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import {
  checkLocalAi,
  getLocalAiSettings,
  saveLocalAiSettings,
  DEFAULT_LOCAL_AI,
  type LocalAiCheck,
  type LocalAiSettings,
} from '../services/localAi';
import { detectSystem, LOCAL_AI_STEPS, type LocalAiSystem } from '../services/localAiSteps';
import { radius, type Palette } from '../theme';

const SYSTEMS: { id: LocalAiSystem; label: string }[] = [
  { id: 'mac', label: 'Mac' },
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Linux' },
];

function checkMessage(check: LocalAiCheck, model: string): string {
  if (check.ok) return `Connected. ${model} is ready, and chat answers now come from your computer.`;
  if (check.reason === 'blocked') return "Ollama is running but doesn't allow this site yet. Do step 3, then quit and reopen Ollama.";
  if (check.reason === 'no-model')
    return check.models?.length
      ? `Ollama is running, but ${model} isn't installed. Run "ollama pull ${model}", or pick one of your models below.`
      : `Ollama is running, but no model is installed. Run "ollama pull ${model}".`;
  return "Can't reach Ollama. It isn't running, or it doesn't allow this site yet (step 3). Open Ollama and try again.";
}

export default function LocalAiScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const ua = Platform.OS === 'web' ? String((globalThis as any).navigator?.userAgent ?? '') : '';
  const [system, setSystem] = useState<LocalAiSystem>(detectSystem(ua));
  const [settings, setSettings] = useState<LocalAiSettings>(DEFAULT_LOCAL_AI);
  const [check, setCheck] = useState<LocalAiCheck | null>(null);
  const [testing, setTesting] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  // Phones can't run Ollama, and Safari blocks a secure page from calling localhost.
  const isPhone = Platform.OS !== 'web' || /iPhone|iPad|Android/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|Firefox/i.test(ua);

  useEffect(() => {
    getLocalAiSettings().then(setSettings);
  }, []);

  const update = async (next: LocalAiSettings) => {
    setSettings(next);
    await saveLocalAiSettings(next);
  };

  const runTest = async (s = settings) => {
    setTesting(true);
    const result = await checkLocalAi(s);
    setCheck(result);
    setTesting(false);
    return result;
  };

  const toggle = async (on: boolean) => {
    if (!on) return update({ ...settings, enabled: false });
    const result = await runTest();
    // Turn it on once it works; a failed test explains what's missing instead.
    if (result.ok) await update({ ...settings, enabled: true });
  };

  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text);
    setCopied(text);
    setTimeout(() => setCopied(c => (c === text ? null : c)), 2000);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.h1}>Use AI on your computer</Text>
      <Text style={styles.lede}>
        The chat can write its advice with a free AI model that runs on your own computer (Ollama). It costs nothing, and
        your questions stay on your computer. Without it, the chat still answers with the app's computed picks.
      </Text>
      <Text style={styles.note}>You need a Mac, Windows or Linux computer with 8 GB of memory or more, and about 5 GB of free space.</Text>

      {(isPhone || isSafari) && (
        <View style={styles.warnBanner}>
          <Ionicons name="information-circle-outline" size={18} color={colors.text} />
          <Text style={styles.warnText}>
            {isPhone
              ? "Phones can't run the AI, so on this device the chat uses computed answers. Set it up on a computer to get written explanations there."
              : "Safari doesn't let websites reach the AI on your computer. Use Chrome, Edge, Brave or Firefox for written explanations; Safari gets computed answers."}
          </Text>
        </View>
      )}

      <View style={styles.statusCard}>
        <View style={styles.statusRow}>
          <View style={[styles.dot, { backgroundColor: settings.enabled ? colors.success : colors.textSubtle }]} />
          <Text style={styles.statusText}>
            {settings.enabled ? `On: chat answers come from ${settings.model} on this computer` : 'Off: chat uses computed answers'}
          </Text>
          <Switch
            value={settings.enabled}
            onValueChange={toggle}
            accessibilityLabel="Use AI on your computer"
            trackColor={{ true: colors.primary, false: colors.surfaceMuted }}
          />
        </View>
        <Pressable
          style={styles.secondaryBtn}
          onPress={() => runTest()}
          disabled={testing}
          accessibilityRole="button"
        >
          {testing ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name="refresh-outline" size={16} color={colors.primary} />}
          <Text style={styles.secondaryText}>Test connection</Text>
        </Pressable>
        {check && (
          <View style={[styles.result, { backgroundColor: check.ok ? colors.successSoft : colors.warningSoft }]}>
            <Ionicons name={check.ok ? 'checkmark-circle' : 'alert-circle-outline'} size={18} color={check.ok ? colors.success : colors.warning} />
            <Text style={styles.resultText}>{checkMessage(check, settings.model)}</Text>
          </View>
        )}
        {check && check.models && check.models.length > 0 && (
          <View style={{ gap: 6 }}>
            <Text style={styles.note}>Model to use</Text>
            <View style={styles.chips}>
              {check.models.map(m => {
                const name = m.replace(/:latest$/, '');
                const active = name === settings.model || m === settings.model;
                return (
                  <Pressable
                    key={m}
                    onPress={() => update({ ...settings, model: name })}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
      </View>

      <Text style={styles.h2}>Set it up</Text>
      <View style={styles.tabs} accessibilityRole="tablist">
        {SYSTEMS.map(s => (
          <Pressable
            key={s.id}
            onPress={() => setSystem(s.id)}
            style={[styles.tab, system === s.id && styles.tabActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: system === s.id }}
          >
            <Text style={[styles.tabText, system === s.id && styles.tabTextActive]}>{s.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.steps}>
        {LOCAL_AI_STEPS[system].map((step, i) => (
          <View key={`${system}-${i}`} style={styles.step}>
            <Text style={styles.stepNum}>{i + 1}</Text>
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={styles.stepText}>{step.title}</Text>
              {step.link && (
                <Pressable onPress={() => Linking.openURL(step.link!)} style={styles.primaryBtn} accessibilityRole="link">
                  <Ionicons name="download-outline" size={16} color={colors.onPrimary} />
                  <Text style={styles.primaryText}>Download Ollama</Text>
                </Pressable>
              )}
              {step.command && (
                <View style={styles.commandRow}>
                  <Text style={styles.command} selectable>
                    {step.command}
                  </Text>
                  <Pressable onPress={() => copy(step.command!)} style={styles.copyBtn} accessibilityRole="button" accessibilityLabel="Copy">
                    <Ionicons name={copied === step.command ? 'checkmark' : 'copy-outline'} size={15} color={colors.primary} />
                    <Text style={styles.copyText}>{copied === step.command ? 'Copied' : 'Copy'}</Text>
                  </Pressable>
                </View>
              )}
            </View>
          </View>
        ))}
        <View style={styles.step}>
          <Text style={styles.stepNum}>{LOCAL_AI_STEPS[system].length + 1}</Text>
          <Text style={styles.stepText}>
            Come back here and click Test connection. If Chrome asks to let this site look for devices on your local
            network, choose Allow: that is how it reaches the AI on your computer.
          </Text>
        </View>
      </View>
      <Text style={styles.note}>
        Ollama only answers this website (that's what step 3 sets). Your questions and team go to the AI on your own
        computer, not to anyone else.
      </Text>
    </ScrollView>
  );
}

const makeStyles = (c: Palette) => ({
  container: { flex: 1, backgroundColor: c.background },
  content: { padding: 16, paddingBottom: 40, width: '100%' as const, maxWidth: 680, alignSelf: 'center' as const, gap: 12 },
  h1: { fontSize: 26, lineHeight: 31, fontWeight: '800' as const, color: c.text, letterSpacing: -0.4 },
  lede: { fontSize: 15, lineHeight: 22, color: c.textMuted },
  h2: { fontSize: 18, fontWeight: '800' as const, color: c.text, marginTop: 14 },
  note: { fontSize: 13, lineHeight: 19, color: c.textMuted },
  warnBanner: { flexDirection: 'row' as const, gap: 10, alignItems: 'flex-start' as const, padding: 12, borderRadius: radius.md, backgroundColor: c.warningSoft },
  warnText: { flex: 1, fontSize: 14, lineHeight: 20, color: c.text },
  statusCard: { backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: 14, gap: 12 },
  statusRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { flex: 1, fontSize: 15, fontWeight: '700' as const, color: c.text },
  result: { flexDirection: 'row' as const, gap: 8, alignItems: 'flex-start' as const, padding: 10, borderRadius: radius.md },
  resultText: { flex: 1, fontSize: 14, lineHeight: 20, color: c.text },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 },
  chip: { borderWidth: 1, borderColor: c.border, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  chipActive: { backgroundColor: c.primarySoft, borderColor: c.primary },
  chipText: { fontSize: 13, color: c.text },
  chipTextActive: { color: c.primary, fontWeight: '800' as const },
  tabs: { flexDirection: 'row' as const, gap: 4, padding: 4, borderRadius: radius.pill, backgroundColor: c.surfaceMuted, alignSelf: 'flex-start' as const },
  tab: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: radius.pill },
  tabActive: { backgroundColor: c.surface },
  tabText: { fontSize: 14, fontWeight: '600' as const, color: c.textMuted },
  tabTextActive: { color: c.text, fontWeight: '800' as const },
  steps: { gap: 14 },
  step: { flexDirection: 'row' as const, gap: 10, alignItems: 'flex-start' as const },
  stepNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: c.primarySoft, color: c.primary, fontWeight: '800' as const, fontSize: 12, textAlign: 'center' as const, lineHeight: 22 },
  stepText: { flex: 1, fontSize: 14, lineHeight: 21, color: c.text },
  commandRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, backgroundColor: c.surfaceMuted, borderRadius: radius.md, padding: 10 },
  command: { flex: 1, fontSize: 13, lineHeight: 19, color: c.text, fontFamily: Platform.select({ web: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', default: undefined }) },
  copyBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: c.primary },
  copyText: { color: c.primary, fontWeight: '700' as const, fontSize: 13 },
  primaryBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, alignSelf: 'flex-start' as const, backgroundColor: c.primary, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9 },
  primaryText: { color: c.onPrimary, fontWeight: '800' as const, fontSize: 14 },
  secondaryBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, alignSelf: 'flex-start' as const, borderWidth: 1.5, borderColor: c.primary, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9 },
  secondaryText: { color: c.primary, fontWeight: '800' as const, fontSize: 14 },
});
