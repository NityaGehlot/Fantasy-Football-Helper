import AppNavigator from './app/AppNavigator';
import AuthGate from "./app/components/AuthGate";
import { Provider as PaperProvider, MD3DarkTheme, MD3LightTheme } from 'react-native-paper';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { ThemeProvider, useTheme } from './app/context/ThemeContext';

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
      <AuthGate>
        <AppNavigator />
      </AuthGate>
    </PaperProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ThemedApp />
    </ThemeProvider>
  );
}
