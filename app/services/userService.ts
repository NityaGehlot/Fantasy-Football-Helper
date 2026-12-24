// app/services/userService.ts

import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  collection,
  getDocs,
  deleteDoc,
  deleteField,
  updateDoc,
} from "firebase/firestore";
import { db } from "./firebase";
import type { MyTeam, LeagueDoc, UserProfile } from "../types/user";

/**
 * Ensure a user document exists for the given uid. Safe to call repeatedly.
 */
export async function createUserIfNotExists(uid: string, email?: string | null) {
  if (!uid) throw new Error("uid is required");
  const userRef = doc(db, "users", uid);
  const snap = await getDoc(userRef);
  if (!snap.exists()) {
    await setDoc(userRef, {
      email: email ?? null,
      createdAt: serverTimestamp(),
      myTeam: null,
    });
  } else if (email) {
    // keep email up-to-date
    await setDoc(userRef, { email }, { merge: true });
  }
}

/**
 * Set or clear the user's current team in their profile document.
 */
export async function setMyTeam(uid: string, team: MyTeam | null) {
  if (!uid) throw new Error("uid is required");
  await setDoc(doc(db, "users", uid), { myTeam: team }, { merge: true });
}

export async function getMyTeam(uid: string): Promise<MyTeam | null> {
  if (!uid) return null;
  const snap = await getDoc(doc(db, "users", uid));
  if (!snap.exists()) return null;
  const data = snap.data() as UserProfile;
  return data?.myTeam ?? null;
}

/**
 * Set or clear the user's favorite team name for a specific league.
 * Stored on the league doc: `users/{uid}/leagues/{leagueId}.favoriteTeamName` / `.favoriteTeamOwnerId`
 */
export type FavoriteTeam = { teamName: string; ownerId: string };

export async function setFavoriteTeamForLeague(uid: string, leagueId: string, team: FavoriteTeam | null) {
  if (!uid || !leagueId) throw new Error("uid and leagueId required");
  await setDoc(
    doc(db, "users", uid, "leagues", leagueId),
    {
      favoriteTeamName: team?.teamName ?? null,
      favoriteTeamOwnerId: team?.ownerId ?? null,
      favoriteTeamUpdatedAt: serverTimestamp(),
      // clean up full-roster fields saved by an earlier version
      myTeam: deleteField(),
      myTeamUpdatedAt: deleteField(),
    },
    { merge: true }
  );
}

export async function getFavoriteTeamForLeague(uid: string, leagueId: string): Promise<FavoriteTeam | null> {
  if (!uid || !leagueId) return null;
  const snap = await getDoc(doc(db, "users", uid, "leagues", leagueId));
  if (!snap.exists()) return null;
  const data = snap.data() as LeagueDoc;
  if (!data?.favoriteTeamName && !data?.favoriteTeamOwnerId) return null;
  return {
    teamName: data.favoriteTeamName ?? "",
    ownerId: data.favoriteTeamOwnerId ?? "",
  };
}

/**
 * Leagues are stored as subcollection `users/{uid}/leagues/{leagueId}`
 */
export async function addLeagueForUser(uid: string, leagueId: string, name: string) {
  if (!uid || !leagueId) throw new Error("uid and leagueId required");
  const leagueRef = doc(db, "users", uid, "leagues", leagueId);
  await setDoc(leagueRef, { leagueId, name, createdAt: serverTimestamp() });
}

export async function removeLeagueForUser(uid: string, leagueId: string) {
  if (!uid || !leagueId) return;
  await deleteDoc(doc(db, "users", uid, "leagues", leagueId));
}

export async function listUserLeagues(uid: string): Promise<LeagueDoc[]> {
  if (!uid) return [];
  const snap = await getDocs(collection(db, "users", uid, "leagues"));
  return snap.docs.map(d => d.data() as LeagueDoc);
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  if (!uid) return null;
  const snap = await getDoc(doc(db, "users", uid));
  if (!snap.exists()) return null;
  return snap.data() as UserProfile;
}

/**
 * The league the user had open last, so a refresh (or another device) reopens it.
 * Stored on the profile doc: `users/{uid}.lastLeagueId`
 */
export async function setLastLeagueForUser(uid: string, leagueId: string | null) {
  if (!uid) return;
  await setDoc(doc(db, "users", uid), { lastLeagueId: leagueId ?? null }, { merge: true });
}

export async function getLastLeagueForUser(uid: string): Promise<string | null> {
  if (!uid) return null;
  const snap = await getDoc(doc(db, "users", uid));
  if (!snap.exists()) return null;
  const value = (snap.data() as UserProfile)?.lastLeagueId;
  return value ? String(value) : null;
}

/**
 * Favorite (followed) players and NFL teams, for news on the Home screen.
 * Stored on the profile doc: `users/{uid}.favorites = { players: [ids], teams: ["KC", ...] }`
 */
export type Favorites = { players: string[]; teams: string[] };

export async function getFavoritesForUser(uid: string): Promise<Favorites | null> {
  if (!uid) return null;
  const snap = await getDoc(doc(db, "users", uid));
  if (!snap.exists()) return null;
  const fav = (snap.data() as UserProfile)?.favorites;
  return fav ? { players: (fav.players ?? []).map(String), teams: (fav.teams ?? []).map(String) } : null;
}

export async function setFavoritesForUser(uid: string, favorites: Favorites) {
  if (!uid) return;
  await setDoc(doc(db, "users", uid), { favorites }, { merge: true });
}

/** Untouchable players for a league, saved in your account (null = never saved there). */
export async function loadLeagueUntouchables(uid: string, leagueId: string): Promise<string[] | null> {
  const snap = await getDoc(doc(db, "users", uid, "leagues", leagueId));
  const v = snap.data()?.untouchable;
  return Array.isArray(v) ? v.map(String) : null;
}

/** Saves untouchables on the league document (only if you've saved that league). */
export async function saveLeagueUntouchables(uid: string, leagueId: string, ids: string[]): Promise<void> {
  await updateDoc(doc(db, "users", uid, "leagues", leagueId), { untouchable: ids });
}
