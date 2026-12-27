// app/services/llmOptions.ts
// Model settings for the AI on the user's computer. Same values as the server's LLM_OPTIONS
// (app/backend/services/llm.ts; a test keeps them equal), so answers match either way.
export const LLM_OPTIONS = {
  temperature: 0.3,
  num_ctx: 6144,
  num_predict: 800,
};
