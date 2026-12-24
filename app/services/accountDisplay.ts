// services/accountDisplay.ts
// What the profile button shows: the Google account photo when there is one, otherwise the
// first letter of the email, plus the email it's signed in with.

type UserLike = { email?: string | null; displayName?: string | null; photoURL?: string | null; providerData?: { photoURL?: string | null }[] } | null;

export function accountDisplay(user: UserLike): { photoURL: string | null; initial: string; email: string } {
  const photos = [user?.photoURL, ...(user?.providerData ?? []).map(p => p?.photoURL)];
  const photoURL = photos.find(u => typeof u === "string" && /^https:\/\//.test(u)) ?? null;
  const email = user?.email ?? "";
  const initial = (email || user?.displayName || "?").trim().charAt(0).toUpperCase() || "?";
  return { photoURL, initial, email };
}
