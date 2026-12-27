// app/backend/services/chatReply.ts
// How /fantasy-chat answers once the prompt is built. A server with a model writes the answer
// itself. A server without one (the free hosted setup) either hands the prompt to the browser,
// which sends it to the AI on the user's computer, or answers with the computed advice.

export const NO_AI_NOTE =
  "\n\nWant a written explanation? Set up free AI on your computer: Settings › Use AI on your computer.";

export const NO_AI_GENERAL =
  "This question needs the AI to answer. Questions that work without it:\n" +
  "• Who should I start this week?\n" +
  "• Any good waiver pickups?\n" +
  "• Give me trade ideas";

export type PromptBody = { mode: "prompt"; prompt: string; prefix: string; fallback: string };

export type ChatReply =
  | { kind: "model" }
  | { kind: "prompt"; body: PromptBody }
  | { kind: "reply"; body: { reply: string } };

export function chatReply(opts: {
  prompt: string;
  prefix: string;
  fallback: string;
  localAi: boolean;
  provider: string;
}): ChatReply {
  const { prompt, prefix, fallback, localAi, provider } = opts;
  if (provider !== "none") return { kind: "model" };
  if (localAi) return { kind: "prompt", body: { mode: "prompt", prompt, prefix, fallback } };
  return { kind: "reply", body: { reply: prefix + (fallback || NO_AI_GENERAL) + NO_AI_NOTE } };
}
