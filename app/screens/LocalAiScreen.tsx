// app/screens/LocalAiScreen.tsx
// "Use AI on your computer": set up Ollama (free, runs on your own computer), allow this site,
// test the connection and turn it on. Without it the chat answers with the app's computed advice.

import { usePageColumn } from '../components/PageColumn';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Switch, Text, View, useWindowDimensions } from 'react-native';
import { GuideHero, GuidePanel, HeroChip, StepTrack } from '../components/Guide';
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
import { radius, type Palette, display } from '../theme';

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
  const pageColumn = usePageColumn();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const wide = useWindowDimensions().width >= 900;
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

  const stepsList = LOCAL_AI_STEPS[system];
  const setup = (
    <GuidePanel title="Set it up" icon="construct-outline">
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
      <StepTrack
        sentences
        steps={[
          ...stepsList.map(step => ({
            title: step.title,
            body:
              step.link || step.command ? (
                <>
                  {step.link && (
                    <Pressable onPress={() => Linking.openURL(step.link!)} style={styles.primaryBtn} accessibilityRole="link">
                      <Ionicons name="download-outline" size={16} color={colors.onPrimary} />
                      <Text style={styles.primaryText}>Download Ollama</Text>
                    </Pressable>
                  )}
                  {step.command && (
                    <View style={styles.commandRow}>
                      <Text style={styles.command} selectable>{step.command}</Text>
                      <Pressable onPress={() => copy(step.command!)} style={styles.copyBtn} accessibilityRole="button" accessibilityLabel="Copy">
                        <Ionicons name={copied === step.command ? 'checkmark' : 'copy-outline'} size={15} color={colors.primary} />
                        <Text style={styles.copyText}>{copied === step.command ? 'Copied' : 'Copy'}</Text>
                      </Pressable>
                    </View>
                  )}
                </>
              ) : undefined,
          })),
          {
            title: 'Test the connection',
            done: !!check?.ok,
            body: (
              <Text style={styles.stepText}>
                Click Test connection. If Chrome asks to let this site look for devices on your local network, choose Allow: that
                is how it reaches the AI on your computer.
              </Text>
            ),
          },
        ]}
      />
    </GuidePanel>
  );

  const status = (
    <GuidePanel title="Status" icon="flash-outline" accent>
      <View style={styles.statusRow}>
        <View style={[styles.dot, { backgroundColor: settings.enabled ? colors.success : colors.textSubtle }]} />
        <Text style={styles.statusText}>
          {settings.enabled ? `On: answers come from ${settings.model}` : 'Off: chat uses computed answers'}
        </Text>
        <Switch
          value={settings.enabled}
          onValueChange={toggle}
          accessibilityLabel="Use AI on your computer"
          trackColor={{ true: colors.primary, false: colors.surfaceMuted }}
        />
      </View>
      <Pressable style={[styles.secondaryBtn, styles.wideBtn]} onPress={() => runTest()} disabled={testing} accessibilityRole="button">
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
    </GuidePanel>
  );

  const needs = (
    <GuidePanel title="What you need" icon="desktop-outline">
      <View style={styles.specs}>
        {[
          ['8 GB', 'memory or more'],
          ['5 GB', 'free space'],
          ['$0', 'free, forever'],
        ].map(([big, small]) => (
          <View key={big} style={styles.spec}>
            <Text style={styles.specBig}>{big}</Text>
            <Text style={styles.specSmall}>{small}</Text>
          </View>
        ))}
      </View>
      <View style={styles.privacy}>
        <Ionicons name="lock-closed-outline" size={16} color={colors.success} />
        <Text style={styles.privacyText}>
          Your questions and team go to the AI on your own computer, not to anyone else. Ollama only answers this website.
        </Text>
      </View>
    </GuidePanel>
  );

  const warn = (isPhone || isSafari) && (
    <View style={styles.warnBanner}>
      <Ionicons name="information-circle-outline" size={18} color={colors.text} />
      <Text style={styles.warnText}>
        {isPhone
          ? "Phones can't run the AI, so on this device the chat uses computed answers. Set it up on a computer to get written explanations there."
          : "Safari doesn't let websites reach the AI on your computer. Use Chrome, Edge, Brave or Firefox for written explanations; Safari gets computed answers."}
      </Text>
    </View>
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={[pageColumn, styles.content]}>
      <GuideHero
        icon="sparkles"
        title="Use AI on your computer"
        lede="A free AI model (Ollama) on your own computer writes the chat's advice, privately. Without it, the chat still answers with the app's computed picks."
        status={<HeroChip text={settings.enabled ? `On · ${settings.model}` : 'Off'} on={settings.enabled} />}
      />
      {warn}
      {wide ? (
        <View style={styles.cols}>
          <View style={styles.colMain}>{setup}</View>
          <View style={styles.colSide}>{status}{needs}</View>
        </View>
      ) : (
        <>
          {status}
          {setup}
          {needs}
        </>
      )}
    </ScrollView>
  );
}

const makeStyles = (c: Palette) => ({
  container: { flex: 1, backgroundColor: c.background },
  content: { padding: 16, paddingBottom: 40, width: '100%' as const, maxWidth: 1040, alignSelf: 'center' as const, gap: 16 },
  cols: { flexDirection: 'row' as const, gap: 16, alignItems: 'flex-start' as const },
  colMain: { flex: 3, minWidth: 0, gap: 16 },
  // Stays in view beside the long column on the web, so there's no dead space under it.
  colSide: { flex: 2, minWidth: 0, gap: 16, ...(Platform.OS === 'web' ? ({ position: 'sticky', top: 16 } as any) : null) },
  note: { fontSize: 13, lineHeight: 19, color: c.textMuted },
  warnBanner: { flexDirection: 'row' as const, gap: 10, alignItems: 'flex-start' as const, padding: 14, borderRadius: 16, backgroundColor: c.warningSoft },
  warnText: { flex: 1, fontSize: 14, lineHeight: 20, color: c.text },
  statusRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { flex: 1, fontSize: 15, fontWeight: '700' as const, color: c.text },
  result: { flexDirection: 'row' as const, gap: 8, alignItems: 'flex-start' as const, padding: 12, borderRadius: 14 },
  resultText: { flex: 1, fontSize: 14, lineHeight: 20, color: c.text },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 },
  chip: { borderWidth: 1, borderColor: c.border, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  chipActive: { backgroundColor: c.primarySoft, borderColor: c.primary },
  chipText: { fontSize: 13, color: c.text },
  chipTextActive: { color: c.primary, fontWeight: '800' as const },
  tabs: { flexDirection: 'row' as const, gap: 4, padding: 4, borderRadius: radius.pill, backgroundColor: c.surfaceMuted, alignSelf: 'flex-start' as const },
  tab: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: radius.pill },
  tabActive: { backgroundColor: c.primary },
  tabText: { fontSize: 14, fontWeight: '700' as const, color: c.textMuted },
  tabTextActive: { color: c.onPrimary, fontWeight: '800' as const },
  stepText: { fontSize: 14, lineHeight: 21, color: c.textMuted },
  commandRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, backgroundColor: c.background, borderRadius: 12, borderWidth: 1, borderColor: c.border, padding: 10, paddingLeft: 12 },
  command: { flex: 1, minWidth: 0, ...(Platform.OS === 'web' ? ({ wordBreak: 'break-all' } as any) : null), fontSize: 13, lineHeight: 19, color: c.text, fontFamily: Platform.select({ web: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', default: undefined }) },
  copyBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, paddingHorizontal: 12, minHeight: 34, borderRadius: radius.pill, borderWidth: 1, borderColor: c.primary },
  copyText: { color: c.primary, fontWeight: '700' as const, fontSize: 13 },
  primaryBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 8, alignSelf: 'flex-start' as const, backgroundColor: c.primary, borderRadius: radius.pill, paddingHorizontal: 18, minHeight: 44 },
  primaryText: { color: c.onPrimary, fontWeight: '800' as const, fontSize: 14 },
  secondaryBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 8, alignSelf: 'flex-start' as const, borderWidth: 1.5, borderColor: c.primary, borderRadius: radius.pill, paddingHorizontal: 18, minHeight: 44 },
  wideBtn: { alignSelf: 'stretch' as const },
  secondaryText: { color: c.primary, fontWeight: '800' as const, fontSize: 14 },
  specs: { flexDirection: 'row' as const, gap: 8 },
  spec: { flex: 1, minWidth: 0, alignItems: 'center' as const, paddingVertical: 12, borderRadius: 14, backgroundColor: c.surfaceMuted },
  specBig: { ...display, fontSize: 32, lineHeight: 34, color: c.text },
  specSmall: { fontSize: 12, fontWeight: '600' as const, color: c.textMuted, textAlign: 'center' as const },
  privacy: { flexDirection: 'row' as const, gap: 8, alignItems: 'flex-start' as const },
  privacyText: { flex: 1, fontSize: 13, lineHeight: 19, color: c.textMuted },
});
