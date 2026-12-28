import { test } from "node:test";
import assert from "node:assert/strict";
import { defenseFollowed, toggledDefense } from "../app/services/favoritesFilter";

test("a team defense counts as followed when its team or the defense itself is followed", () => {
  assert.equal(defenseFollowed({ players: [], teams: ["CHI"] }, "CHI"), true);
  assert.equal(defenseFollowed({ players: ["CHI"], teams: [] }, "chi"), true);
  assert.equal(defenseFollowed({ players: [], teams: ["DET"] }, "CHI"), false);
});

test("following a defense saves its team; unfollowing clears both", () => {
  assert.deepEqual(toggledDefense({ players: ["4046"], teams: ["DET"] }, "CHI"), { players: ["4046"], teams: ["DET", "CHI"] });
  assert.deepEqual(toggledDefense({ players: ["CHI", "4046"], teams: ["CHI", "DET"] }, "CHI"), { players: ["4046"], teams: ["DET"] });
});
