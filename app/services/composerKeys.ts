// app/services/composerKeys.ts
// Message box keys on a computer: Enter sends, Cmd/Ctrl+Enter or Shift+Enter starts a new line.
// Phones (and typing with an input method, e.g. Japanese or Chinese) keep normal behaviour.

export type EnterKey = { key: string; shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean; isComposing?: boolean; keyCode?: number };
export type EnterAction = "send" | "newline" | "default";

/** `computer`: a browser with a real keyboard and mouse (not a phone). */
export function enterKeyAction(e: EnterKey, computer: boolean): EnterAction {
  if (!computer || e.key !== "Enter") return "default";
  if (e.isComposing || e.keyCode === 229) return "default"; // confirming an input-method character
  if (e.metaKey || e.ctrlKey) return "newline"; // browsers don't add a line for these, so we do
  if (e.shiftKey) return "default"; // the browser adds the line itself
  return "send";
}

export function insertNewline(text: string, start: number, end: number): { text: string; cursor: number } {
  return { text: `${text.slice(0, start)}\n${text.slice(end)}`, cursor: start + 1 };
}
