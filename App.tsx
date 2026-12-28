import AppNavigator from './app/AppNavigator';
import AuthGate from "./app/components/AuthGate";
import { Provider as PaperProvider, MD3DarkTheme, MD3LightTheme } from 'react-native-paper';
import { useEffect } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { ThemeProvider, useTheme } from './app/context/ThemeContext';
import { wakeServer } from './app/services/apiBaseUrl';
import WakeBanner from './app/components/WakeBanner';
import { useFonts, BebasNeue_400Regular } from '@expo-google-fonts/bebas-neue';

// Browser-only finishing: crisp text, a visible keyboard focus ring, the page background behind
// overscroll, and no motion for people who turn it off.
function useWebPolish(accent: string, background: string) {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    let el = document.getElementById('ffh-polish') as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = 'ffh-polish';
      document.head.appendChild(el);
    }
    el.textContent = `
      html, body { background: ${background}; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; }
      :focus-visible { outline: 2px solid ${accent}; outline-offset: 2px; border-radius: 6px; }
      [role="button"], [role="tab"], a { cursor: pointer; }
      @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 1ms !important; transition-duration: 1ms !important; } }
    `;
  }, [accent, background]);
}

// Only in the design preview build: says what this is and links back to the live app
function PreviewBar() {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: colors.primary }}>
      <Text style={{ color: colors.onPrimary, fontSize: 13, fontWeight: '600' }}>Previewing the new design</Text>
      <Pressable onPress={() => Linking.openURL('/Fantasy-Football-Helper/')} accessibilityRole="link">
        <Text style={{ color: colors.onPrimary, fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' }}>Open the current app</Text>
      </Pressable>
    </View>
  );
}

// Paper (menus, dialogs) follows the app's light/dark setting.
function ThemedApp() {
  const { isDark, colors } = useTheme();
  const base = isDark ? MD3DarkTheme : MD3LightTheme;
  const paperTheme = {
    ...base,
    roundness: 3,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      surface: colors.surfaceRaised,
      onSurface: colors.text,
      onSurfaceVariant: colors.textMuted,
      outlineVariant: colors.border,
      elevation: { ...base.colors.elevation, level2: colors.surfaceRaised },
    },
  };
  useWebPolish(colors.primary, colors.background);
  return (
    <PaperProvider theme={paperTheme}>
      {process.env.EXPO_PUBLIC_PREVIEW === '1' && <PreviewBar />}
      {/* The server starts waking at launch either way; the banner only matters once signed in. */}
      <AuthGate>
        <WakeBanner />
        <AppNavigator />
      </AuthGate>
    </PaperProvider>
  );
}

export default function App() {
  useEffect(() => wakeServer(), []);
  // The scoreboard face for big numbers and names. Text renders in the system font until it loads.
  useFonts({ BebasNeue_400Regular });
  return (
    <ThemeProvider>
      <ThemedApp />
    </ThemeProvider>
  );
}
