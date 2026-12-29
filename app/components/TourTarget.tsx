// app/components/TourTarget.tsx
// Marks a button the app tour can point at. The tour measures it on screen and draws a ring around it.

import React, { useCallback } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

export type Rect = { x: number; y: number; width: number; height: number };

const targets = new Map<string, Set<View>>();

export function TourTarget({ id, children, style }: { id: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const ref = useCallback(
    (node: View | null) => {
      // Ref callbacks get the node on mount and null on unmount; keep a set per id (some buttons render twice).
      if (node) {
        if (!targets.has(id)) targets.set(id, new Set());
        targets.get(id)!.add(node);
        (ref as any).node = node;
      } else {
        const prev = (ref as any).node;
        if (prev) targets.get(id)?.delete(prev);
      }
    },
    [id],
  );
  return (
    <View ref={ref} collapsable={false} style={style}>
      {children}
    </View>
  );
}

function measure(node: View): Promise<Rect | null> {
  return new Promise(resolve => {
    try {
      node.measureInWindow((x, y, width, height) => resolve(width > 0 && height > 0 ? { x, y, width, height } : null));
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
