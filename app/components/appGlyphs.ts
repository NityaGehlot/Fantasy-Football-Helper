// components/appGlyphs.ts
// The shapes behind AppIcons.tsx, kept in plain TypeScript so tests can check them.
// Rules: 24×24 grid, 2px stroke, round caps and joins, about 2px padding, no fills.

export type Part = { d?: string; rect?: { x: number; y: number; w: number; h: number; r: number }; fill?: boolean };

// `fill: true` marks the outline that gets tinted when the icon is active.
export const GLYPHS: Record<string, Part[]> = {
  home: [
    { d: 'M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z', fill: true },
  ],
  football: [
    { d: 'M5.6 18.4C3.4 16.2 4 10.6 7.6 7S16.2 3.4 18.4 5.6 20 13.4 16.4 17 7.8 20.6 5.6 18.4z', fill: true },
    { d: 'M9 15l6-6' },
    { d: 'M10 12l2 2M12 10l2 2' },
  ],
  trades: [
    { d: 'M4 8h15M15 4l4 4-4 4' },
    { d: 'M20 16H5M9 12l-4 4 4 4' },
  ],
  messages: [
    { d: 'M4 10.5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2V15a2 2 0 0 1-2 2H9.5L6 20v-3a2 2 0 0 1-2-2z', fill: true },
    { d: 'M9 8.5V6a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2h-2' },
  ],
  assistant: [
    { d: 'M20 12a8 8 0 0 1-11.7 7.1L4 20l1-4.1A8 8 0 1 1 20 12z', fill: true },
    { d: 'M12 7.5l1.2 3.3 3.3 1.2-3.3 1.2-1.2 3.3-1.2-3.3-3.3-1.2 3.3-1.2z' },
  ],
  sparkles: [
    { d: 'M11 3.5l1.9 5.1 5.1 1.9-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z', fill: true },
    { d: 'M18.5 15v5M16 17.5h5' },
  ],
  medkit: [
    { rect: { x: 3, y: 7, w: 18, h: 13, r: 2 }, fill: true },
    { d: 'M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7' },
    { d: 'M12 10.5v6M9 13.5h6' },
  ],
  trophy: [
    { d: 'M7 4h10v5a5 5 0 0 1-10 0z', fill: true },
    { d: 'M7 6H5a1 1 0 0 0-1 1v1a3 3 0 0 0 3 3M17 6h2a1 1 0 0 1 1 1v1a3 3 0 0 1-3 3' },
    { d: 'M12 14v3.5M8.5 20h7M9.5 17.5h5' },
  ],
  newspaper: [
    { d: 'M4 5.5A1.5 1.5 0 0 1 5.5 4h10A1.5 1.5 0 0 1 17 5.5V18a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2z', fill: true },
    { d: 'M17 9h2.5a.5.5 0 0 1 .5.5V18a2 2 0 0 1-2 2' },
    { d: 'M7.5 8.5h6M7.5 12h6M7.5 15.5h4' },
  ],
  // The sidebar toggle: a panel with an arrow that points the way it will move.
  'sidebar-close': [
    { rect: { x: 3, y: 4, w: 18, h: 16, r: 2.5 }, fill: true },
    { d: 'M9 4v16' },
    { d: 'M16 10l-2 2 2 2' },
  ],
  'sidebar-open': [
    { rect: { x: 3, y: 4, w: 18, h: 16, r: 2.5 }, fill: true },
    { d: 'M9 4v16' },
    { d: 'M14 10l2 2-2 2' },
  ],
};

export type AppIconName = keyof typeof GLYPHS;

// Names drawn by hand for FF Helper (AppIcons.tsx) because the line set has no good match.
export const CUSTOM_FOR: Record<string, AppIconName> = {
  'american-football': 'football',
  medkit: 'medkit',
  bandage: 'medkit',
  sparkles: 'sparkles',
  trophy: 'trophy',
  newspaper: 'newspaper',
  chatbubbles: 'messages',
  'chatbubble-ellipses': 'assistant',
  'swap-horizontal': 'trades',
};
