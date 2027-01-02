// components/visibleScrollbar.ts
// Web only: side-by-side panes (Messages, Home, player pages) each scroll on their own, but macOS hides
// scrollbars until you scroll, so it looks like one page. Panes marked with
// VISIBLE_SCROLLBAR always show a thin themed scrollbar of their own.

import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { scrollbarCss } from '../services/scrollbarCss';

/** Spread onto a ScrollView: <ScrollView {...VISIBLE_SCROLLBAR} />. */
export const VISIBLE_SCROLLBAR: any = Platform.OS === 'web' ? { dataSet: { scrollbar: 'visible' } } : {};

/** Adds (and keeps in step with the theme) the stylesheet for VISIBLE_SCROLLBAR panes. Called once, in AppNavigator. */
export function useVisibleScrollbars(): void {
  const { colors } = useTheme();
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    let el = document.getElementById('ffh-scrollbars') as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = 'ffh-scrollbars';
      document.head.appendChild(el);
    }
    el.textContent = scrollbarCss(colors.textSubtle, colors.textMuted, 'transparent');
  }, [colors.textSubtle, colors.textMuted]);
}
