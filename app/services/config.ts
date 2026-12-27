// config.ts
// Sign-in can be switched off for local screenshot builds only (EXPO_PUBLIC_AUTH_DISABLED=1).
export const AUTH_ENABLED = process.env.EXPO_PUBLIC_AUTH_DISABLED !== '1';
