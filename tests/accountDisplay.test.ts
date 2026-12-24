import { test } from "node:test";
import assert from "node:assert/strict";
import { accountDisplay } from "../app/services/accountDisplay";

test("Google sign-in: the account photo and Gmail address are shown", () => {
  const d = accountDisplay({ email: "fan@gmail.com", photoURL: "https://lh3.googleusercontent.com/a/x=s96-c", providerData: [{ providerId: "google.com", photoURL: null }] } as any);
  assert.equal(d.photoURL, "https://lh3.googleusercontent.com/a/x=s96-c");
  assert.equal(d.email, "fan@gmail.com");
  assert.equal(d.initial, "F");
});

test("the provider's photo is used when the account itself has none", () => {
  const d = accountDisplay({ email: "fan@gmail.com", photoURL: null, providerData: [{ providerId: "google.com", photoURL: "https://lh3.googleusercontent.com/p" }] } as any);
  assert.equal(d.photoURL, "https://lh3.googleusercontent.com/p");
});

test("email/password accounts get their first letter, never a broken image", () => {
  const d = accountDisplay({ email: "nitya@example.com", photoURL: "", providerData: [] } as any);
  assert.equal(d.photoURL, null);
  assert.equal(d.initial, "N");
  assert.equal(accountDisplay(null).initial, "?");
  assert.equal(accountDisplay({ email: null, photoURL: "http://insecure/x.png", providerData: [] } as any).photoURL, null);
});
