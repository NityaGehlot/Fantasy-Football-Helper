// app/components/LocalAiStatus.tsx
// Chat toolbar status: is the AI on your computer connected, or does the chat use computed
// answers? Tapping it opens the setup page. Shown only on the hosted site (a local server
// running its own AI doesn't need it).

import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTheme } from '../context/ThemeContext';
import { checkLocalAi, getLocalAiSettings, onLocalAiSettings, type LocalAiSettings } from '../services/localAi';
import { getApiBaseUrl, isLocalApi } from '../services/apiBaseUrl';
import { radius } from '../theme';

type State = { kind: 'off' } | { kind: 'checking' } | { kind: 'on'; model: string } | { kind: 'unreachable' };

export default function LocalAiStatus() {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const [state, setState] = useState<State>({ kind: 'off' });
  const hosted = !isLocalApi(getApiBaseUrl());

  const refresh = useCallback(async (s?: LocalAiSettings) => {
    const settings = s ?? (await getLocalAiSettings());
    if (!settings.enabled) return setState({ kind: 'off' });
    setState({ kind: 'checking' });
    const check = await checkLocalAi(settings);
    setState(check.ok ? { kind: 'on', model: settings.model } : { kind: 'unreachable' });
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (hosted) refresh();
    }, [hosted, refresh])
  );
  useEffect(() => onLocalAiSettings(s => refresh(s)), [refresh]);

  if (!hosted) return null;
  const label =
    state.kind === 'on'
      ? `AI on your computer: ${state.model}`
      : state.kind === 'checking'
        ? 'Checking AI…'
        : state.kind === 'unreachable'
          ? "Can't reach your AI · Fix"
          : 'Computed answers · Set up AI';
  const dot = state.kind === 'on' ? colors.success : state.kind === 'unreachable' ? colors.warning : colors.textSubtle;

  return (
    <Pressable
      onPress={() => navigation.navigate('LocalAi')}
      accessibilityRole="button"
      accessibilityLabel={`${label}. Open AI setup`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} />
      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}
