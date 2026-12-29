// app/services/aiSetupNote.ts
// Chat replies can end with a line pointing to the AI setup in Settings. The chat screen swaps
// that line for a card with a button straight to the setup page.

const SETUP = /\n*\s*Want a written explanation\? Set up free AI on your computer: Settings › Use AI on your computer\.\s*$/;
const UNREACHABLE = /⚠️ Couldn't reach the AI on your computer\. Check Settings › Use AI on your computer\.\s*$/;

export type AiNote = 'setup' | 'unreachable' | null;

/** The reply without the settings line, and which card to show in its place. */
export function splitAiSetupNote(text: string): { text: string; note: AiNote } {
  if (SETUP.test(text)) return { text: text.replace(SETUP, '').trimEnd(), note: 'setup' };
  if (UNREACHABLE.test(text)) return { text: text.replace(UNREACHABLE, '').trimEnd(), note: 'unreachable' };
  return { text, note: null };
}
