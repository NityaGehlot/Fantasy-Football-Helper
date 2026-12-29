import { test } from "node:test";
import assert from "node:assert/strict";
import { startSitFallback } from "../../app/backend/services/startSitFallback";

test("startSitFallback: picks the higher Sleeper projection", () => {
  const text = startSitFallback(
    [
      { name: "Kyren Williams", position: "RB", projection: 9.4 },
      { name: "Zach Charbonnet", position: "RB", projection: 11.91 },
    ],
    1
  );
  const lines = text.split("\n");
  assert.equal(lines[0], "**Start Zach Charbonnet**: higher Sleeper projection this week (11.91 vs 9.40 pts).");
  assert.equal(lines[1], "• Zach Charbonnet (RB): 11.91 pts projected");
  assert.equal(lines[2], "• Kyren Williams (RB): 9.40 pts projected");
});

test("startSitFallback: two starters out of three WRs", () => {
  const text = startSitFallback(
    [
      { name: "A One", position: "WR", projection: 8 },
      { name: "B Two", position: "WR", projection: 14.5 },
      { name: "C Three", position: "WR", projection: 12 },
    ],
    2
  );
  assert.match(text.split("\n")[0], /^\*\*Start B Two and C Three\*\*: higher Sleeper projections this week/);
});

test("startSitFallback: a missing projection sorts last; injury shown", () => {
  const text = startSitFallback(
    [
      { name: "No Proj", position: "TE", projection: null },
      { name: "Hurt Guy", position: "TE", projection: 6.2, injury: "questionable (ankle)" },
    ],
    1
  );
  const lines = text.split("\n");
  assert.match(lines[0], /^\*\*Start Hurt Guy\*\*/);
  assert.equal(lines[1], "• Hurt Guy (TE): 6.20 pts projected, questionable (ankle)");
  assert.equal(lines[2], "• No Proj (TE): no projection yet");
});

test("startSitFallback: no projections at all", () => {
  const text = startSitFallback(
    [
      { name: "X", position: "QB", projection: null },
      { name: "Y", position: "QB", projection: null },
    ],
    1
  );
  assert.equal(text.split("\n")[0], "No projections for this week yet, so compare the stats below.");
});
