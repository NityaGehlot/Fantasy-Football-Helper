// app/services/stickyHover.ts
// Hover state for buttons that appear on hover (chat Edit/Delete, "Change in Sleeper").
// On the web, moving onto a Pressable inside a hovered Pressable makes the outer one report
// "hover ended" (react-native-web's `contain` behaviour), so the row would hide its own button
// right as you reach it. Here the row and its buttons are separate sources: the button stays
// while any of them is hovered, and hides only after all have been left for a moment.

export function createStickyHover(
  onChange: (id: string | null) => void,
  delayMs = 500,
  setT: (fn: () => void, ms: number) => any = setTimeout,
  clearT: (id: any) => void = clearTimeout
) {
  let current: string | null = null;
  const active = new Set<string>(); // sources hovering `current`
  let timer: any = null;
  const cancel = () => { if (timer !== null) { clearT(timer); timer = null; } };
  return {
    enter(id: string, source = 'row') {
      cancel();
      if (current !== id) { current = id; active.clear(); onChange(id); }
      active.add(source);
    },
    leave(id: string, source = 'row') {
      if (current !== id) return;
      active.delete(source);
      if (active.size > 0) return;
      cancel();
      timer = setT(() => { timer = null; if (current === id && active.size === 0) { current = null; onChange(null); } }, delayMs);
    },
    dispose: cancel,
  };
}
