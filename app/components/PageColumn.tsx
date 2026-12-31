// components/PageColumn.tsx
// On wide windows the navigator keeps each screen to a readable column. For screens that are
// one long scrolling page, the column would put the scrollbar beside the content, in the middle
// of the window. Those screens scroll at full width instead and center their content with this.

import { createContext, useContext } from 'react';

export const PageColumnContext = createContext<number | null>(null);

/** Style for a full-width ScrollView's content: the screen's column, centered. Empty when unused. */
export function usePageColumn(): { width?: '100%'; maxWidth?: number; alignSelf?: 'center' } {
  const maxWidth = useContext(PageColumnContext);
  return maxWidth ? { width: '100%', maxWidth, alignSelf: 'center' } : {};
}
