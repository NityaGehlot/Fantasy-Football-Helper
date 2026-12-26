import { test } from "node:test";
import assert from "node:assert/strict";
import { sleeperLeagueUrl, sleeperTeamUrl, shouldOfferSleeperSwap } from "../app/services/externalLinks";

test("the team link opens your team page in that league", () => {
  assert.equal(sleeperLeagueUrl("1373341326396907520"), "https://sleeper.com/leagues/1373341326396907520");
  assert.equal(sleeperTeamUrl("1373341326396907520"), "https://sleeper.com/leagues/1373341326396907520/team");
});

test("injured starters get the swap button only before kickoff", () => {
  assert.equal(shouldOfferSleeperSwap("Out"), true);
  assert.equal(shouldOfferSleeperSwap("Doubtful", "pre"), true);
  assert.equal(shouldOfferSleeperSwap("Questionable"), true);
  assert.equal(shouldOfferSleeperSwap("IR"), true);
  assert.equal(shouldOfferSleeperSwap("Out", "in"), false);
  assert.equal(shouldOfferSleeperSwap("Out", "post"), false);
  assert.equal(shouldOfferSleeperSwap("ACTIVE"), false);
  assert.equal(shouldOfferSleeperSwap(null), false);
});
