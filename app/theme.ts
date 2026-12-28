// app/theme.ts
// Shared colors and spacing so screens look consistent, in light and dark mode.
// Screens read the active palette with useTheme() / useThemedStyles() from context/ThemeContext.

export type Palette = {
  background: string;
  surface: string;
  surfaceMuted: string;
  sidebar: string; // the left tab rail on wide windows: a soft tint so it stands apart from the page
  sidebarActive: string; // the selected tab's pill on that rail
  surfaceRaised: string;
  border: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  overlay: string;
  shadowColor: string;
};

// One accent, taken from the logo's violet: buttons, active tabs, selection. Everything else is
// neutral, so scores and real warnings (red/amber) are what stand out.
export const lightColors: Palette = {
  background: '#f4f5f7',
  surface: '#ffffff',
  surfaceMuted: '#eff0f4',
  sidebar: '#ebe9f8',
  sidebarActive: '#ffffff',
  surfaceRaised: '#ffffff',
  border: '#e3e5eb',
  text: '#14161c',
  textMuted: '#5a5f6b',
  textSubtle: '#8b909b',
  primary: '#5140e0',
  primarySoft: '#eeecfd',
  onPrimary: '#ffffff',
  success: '#15803d',
  successSoft: '#dcf5e4',
  danger: '#c62828',
  dangerSoft: '#fde8e8',
  warning: '#a85d06',
  warningSoft: '#fdf1d8',
  overlay: 'rgba(12, 14, 22, 0.42)',
  shadowColor: 'rgba(16, 18, 28, 0.07)',
};

export const darkColors: Palette = {
  // "Stadium night": deep navy instead of neutral black, like the dark modes of the big
  // fantasy apps, so the violet accent and team colors glow.
  background: '#0b1020',
  surface: '#131a2c',
  surfaceMuted: '#1a2238',
  sidebar: '#141a33',
  sidebarActive: '#2a2763',
  surfaceRaised: '#202a42',
  border: '#26304a',
  text: '#edf0f7',
  textMuted: '#a3abc0',
  textSubtle: '#848fab',
  primary: '#9d93ff',
  primarySoft: '#241f52',
  onPrimary: '#0b1020',
  success: '#4ade80',
  successSoft: '#0f2e26',
  danger: '#f47c7c',
  dangerSoft: '#3a1a24',
  warning: '#f5b83d',
  warningSoft: '#33280f',
  overlay: 'rgba(3, 6, 18, 0.65)',
  shadowColor: 'rgba(0, 0, 0, 0.45)',
};

// Light palette, for code that hasn't moved to useTheme() yet.
export const colors = lightColors;

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };

// Light sheen and pinstripes over a team-color band (web), so dark team colors like the
// Bears' navy still stand off the dark page. Native ignores backgroundImage.
export const teamSheen: any = {
  backgroundImage:
    'linear-gradient(135deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 55%), repeating-linear-gradient(115deg, rgba(255,255,255,0.05) 0 2px, transparent 2px 14px)',
  borderWidth: 1,
  borderColor: 'rgba(255,255,255,0.12)',
};

// Soft, close shadow: lifts a card off the page without a heavy halo
export const shadowFor = (c: Palette) => ({
  boxShadow: `0px 1px 2px ${c.shadowColor}, 0px 4px 12px ${c.shadowColor}`,
  elevation: 2,
});

// 4px grid
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

// Type scale (size / line height). Numbers use tabular figures so columns line up.
export const type = {
  caption: { fontSize: 12, lineHeight: 16 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 22 },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '600' as const },
  section: { fontSize: 20, lineHeight: 28, fontWeight: '700' as const },
  screen: { fontSize: 26, lineHeight: 32, fontWeight: '800' as const, letterSpacing: -0.4 },
  score: { fontSize: 32, lineHeight: 36, fontWeight: '800' as const, letterSpacing: -0.6, fontVariant: ['tabular-nums' as const] },
};
export const numeric = { fontVariant: ['tabular-nums' as const] };

// Condensed scoreboard face for names, scores and big numbers: the app's signature type.
// Use it large (24px+), never for body text.
export const display = { fontFamily: 'BebasNeue_400Regular', fontWeight: '400' as const, letterSpacing: 0.5 };

// Widest the content column grows on a desktop screen
export const CONTENT_MAX_WIDTH = 1040;
export const shadow = shadowFor(lightColors);

// Text color that stays readable on a colored badge: dark text on light colors (yellow TE,
// teal RB), white text on dark ones.
export function readableOn(hex: string): string {
  const m = String(hex).replace('#', '');
  const full = m.length === 3 ? m.split('').map(c => c + c).join('') : m.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255);
  if ([r, g, b].some(v => Number.isNaN(v))) return '#ffffff';
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return luminance > 0.4 ? '#111827' : '#ffffff';
}

export const positionColors: Record<string, string> = {
  QB: '#e5484d',
  RB: '#12a594',
  WR: '#3b82f6',
  TE: '#f0a020',
  K: '#8e4ec6',
  DEF: '#6b7280',
  FLEX: '#8b8f99',
};

export const getPositionColor = (pos: string) => positionColors[String(pos).toUpperCase()] ?? '#aaaaaa';

// Mix a hex color toward black (amount < 0) or white (amount > 0)
export function shade(hex: string, amount: number): string {
  const m = String(hex).replace('#', '');
  const full = m.length === 3 ? m.split('').map(c => c + c).join('') : m.slice(0, 6);
  const target = amount < 0 ? 0 : 255;
  const a = Math.abs(amount);
  const out = [0, 2, 4].map(i => {
    const v = parseInt(full.slice(i, i + 2), 16);
    return Math.round(v + (target - v) * a).toString(16).padStart(2, '0');
  });
  return out.some(x => x === 'NaN') ? hex : `#${out.join('')}`;
}

/** Position badge colors: a soft tint of the position color with darker (or, in dark mode, lighter) text of the same hue. */
export function positionChip(pos: string, isDark: boolean): { backgroundColor: string; color: string } {
  const hue = getPositionColor(pos);
  return isDark
    ? { backgroundColor: `${hue}33`, color: shade(hue, 0.45) }
    : { backgroundColor: `${hue}24`, color: shade(hue, -0.38) };
}

/** "Yet to play" badge: the full position color, lifted a little so it reads as lit, with readable text. */
export function litChip(pos: string): { backgroundColor: string; color: string } {
  const backgroundColor = shade(getPositionColor(pos), 0.15);
  // Whichever of white or deep navy reads better on it
  const lum = (h: string) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const L = lum(backgroundColor);
  const onWhite = 1.05 / (L + 0.05);
  const onNavy = (L + 0.05) / (lum('#0b1020') + 0.05);
  return { backgroundColor, color: onWhite >= onNavy ? '#ffffff' : '#0b1020' };
}

/** The panel every pop-up uses: rounded, a hairline edge and a deep soft shadow so it floats above the page. */
export const popupSurface = (c: Palette) => ({
  width: '100%' as const,
  maxHeight: '90%' as const,
  backgroundColor: c.surfaceRaised,
  borderRadius: 26,
  padding: 20,
  borderWidth: 1,
  borderColor: c.border,
  boxShadow: '0px 30px 60px rgba(10, 12, 20, 0.28), 0px 2px 8px rgba(10, 12, 20, 0.10)',
  elevation: 12,
});
