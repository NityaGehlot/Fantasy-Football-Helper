// app/components/WakeBanner.tsx
// The free server sleeps when nobody uses it. While it wakes up (about a minute), say so, so the
// errors other screens show meanwhile make sense.

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { getWakeState, onWakeState } from '../services/apiBaseUrl';

export default function WakeBanner() {
  const { colors } = useTheme();
  const [state, setState] = useState(getWakeState());
  useEffect(() => onWakeState(setState), []);
  if (state !== 'waking') return null;
  return (
    <View
      accessibilityRole="alert"
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: colors.warningSoft }}
    >
      <ActivityIndicator size="small" color={colors.text} />
      <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>
        Waking up the server… League data loads in about a minute.
      </Text>
    </View>
  );
}
