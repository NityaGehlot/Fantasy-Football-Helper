// app/components/ExtensionPromoCard.tsx
// Home card pointing to the browser extension, shown until a browser is linked (or dismissed).

import React, { useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { auth } from '../services/firebase';
import { watchLinkedDevices } from '../services/extensionLink';
import { radius, type Palette } from '../theme';

const DISMISSED_KEY = 'ffh_extension_promo_dismissed_v1';

export default function ExtensionPromoCard() {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<any>();
  const [linked, setLinked] = useState<boolean | null>(null);
  const [dismissed, setDismissed] = useState(true);
  const uid = auth.currentUser?.uid ?? null;

  useEffect(() => {
    AsyncStorage.getItem(DISMISSED_KEY).then(v => setDismissed(v === '1')).catch(() => setDismissed(false));
  }, []);
  useEffect(() => (uid ? watchLinkedDevices(uid, d => setLinked(d.length > 0)) : undefined), [uid]);

  if (!uid || dismissed || linked !== false) return null;
  const dismiss = () => {
    setDismissed(true);
    AsyncStorage.setItem(DISMISSED_KEY, '1').catch(() => undefined);
  };
  return (
    <Pressable style={styles.card} onPress={() => navigation.navigate('Extension')} accessibilityRole="button" accessibilityLabel="Get the FF Helper browser extension">
      <Image source={require('../../assets/brand/ext-48.png')} style={styles.icon} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>See trade offers people send you</Text>
        <Text style={styles.body}>Sleeper only shares offers once they're accepted. The FF Helper browser extension brings pending ones here, graded.</Text>
        <Text style={styles.link}>Set up the extension</Text>
      </View>
      <Pressable onPress={dismiss} hitSlop={10} accessibilityLabel="Hide this card">
        <Ionicons name="close" size={18} color={colors.textMuted} />
      </Pressable>
    </Pressable>
  );
}

const makeStyles = (c: Palette) => ({
  card: { flexDirection: 'row' as const, gap: 12, alignItems: 'flex-start' as const, marginHorizontal: 16, marginTop: 18, padding: 14, borderRadius: radius.lg, backgroundColor: c.primarySoft, borderWidth: 1, borderColor: c.border },
  icon: { width: 40, height: 40, borderRadius: 10 },
  title: { fontSize: 15, fontWeight: '800' as const, color: c.text },
  body: { fontSize: 13, lineHeight: 18, color: c.textMuted, marginTop: 2 },
  link: { fontSize: 13, fontWeight: '800' as const, color: c.primary, marginTop: 6 },
});
