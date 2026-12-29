// app/components/TourTarget.tsx
// Marks a button the app tour can point at. The tour measures it on screen and draws a ring around it.

import React, { useCallback } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';

export type Rect = { x: number; y: number; width: number; height: number };

const targets = new Map<string, Set<View>>();
// Targets that stand for a whole tab button (icon + label), not just the piece we wrap.
const wholeTab = new WeakSet<object>();

/** tab: the wrapped piece sits inside a tab button; highlight the whole button so its label is inside the ring. */
export function TourTarget({ id, children, style, tab }: { id: string; children: React.ReactNode; style?: StyleProp<ViewStyle>; tab?: boolean }) {
  const ref = useCallback(
    (node: View | null) => {
      // Ref callbacks get the node on mount and null on unmount; keep a set per id (some buttons render twice).
      if (node) {
        if (!targets.has(id)) targets.set(id, new Set());
        targets.get(id)!.add(node);
        if (tab) wholeTab.add(node);
        (ref as any).node = node;
      } else {
        const prev = (ref as any).node;
        if (prev) targets.get(id)?.delete(prev);
      }
    },
    [id, tab],
  );
  return (
    <View ref={ref} collapsable={false} style={style}>
      {children}
    </View>
  );
}

function measure(node: View): Promise<Rect | null> {
  if (wholeTab.has(node) && Platform.OS === 'web') {
    const btn = (node as any)?.closest?.('[role="tab"]') as HTMLElement | null;
    if (btn) {
      const r = btn.getBoundingClientRect();
      return Promise.resolve(r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null);
    }
  }
  return new Promise(resolve => {
    try {
      node.measureInWindow((x, y, width, height) => {
        if (!(width > 0 && height > 0)) return resolve(null);
        // On phones the tab label sits under the icon: stretch the box down to include it.
        resolve(wholeTab.has(node) ? { x: x - 8, y, width: width + 16, height: height + 18 } : { x, y, width, height });
      });
    } catch {
      resolve(null);
    }
  });
}

/** Where the first of these targets that is on screen sits, or null when none is. */
export async function findTarget(ids: string[], win: { width: number; height: number }): Promise<Rect | null> {
  for (const id of ids) {
    for (const node of targets.get(id) ?? []) {
      const r = await measure(node);
      if (r && r.x + r.width > 0 && r.y + r.height > 0 && r.x < win.width && r.y < win.height) return r;
    }
  }
  return null;
}

/** Scroll the first of these targets that exists into the middle of the screen (web), so the ring isn't off-screen. */
export function revealTarget(ids: string[]) {
  if (Platform.OS !== 'web') return;
  for (const id of ids) {
    for (const node of targets.get(id) ?? []) {
      const el = node as any;
      const r = el?.getBoundingClientRect?.();
      if (!r || r.width === 0 || r.height === 0) continue;
      if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      return;
    }
  }
}
