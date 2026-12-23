import { test } from "node:test";
import assert from "node:assert/strict";
import { tradeDeadline } from "../../app/backend/utils/tradeDeadline";

const league = (deadline: number | undefined, status = "in_season") => ({ status, settings: { trade_deadline: deadline } });

test("deadline ahead: open, with weeks left", () => {
  assert.deepEqual(tradeDeadline(league(11), { week: 9, season_type: "regular" }), {
    deadlineWeek: 11, open: true, weeksLeft: 2, label: "Trade deadline: Week 11 (2 weeks left)",
  });
});

test("deadline week itself: still open, last chance", () => {
  const d = tradeDeadline(league(11), { week: 11, season_type: "regular" });
  assert.equal(d.open, true);
  assert.equal(d.label, "Trade deadline is this week (Week 11)");
});

test("past the deadline, playoffs or a finished season: closed", () => {
  assert.equal(tradeDeadline(league(11), { week: 12, season_type: "regular" }).open, false);
  assert.equal(tradeDeadline(league(11), { week: 12, season_type: "regular" }).label, "Trades are closed: your league's deadline was Week 11");
  assert.equal(tradeDeadline(league(13), { week: 1, season_type: "post" }).open, false);
  assert.equal(tradeDeadline(league(99, "complete"), { week: 18, season_type: "regular" }).open, false);
});

test("no deadline (Sleeper's 99, missing) or the offseason: open", () => {
  assert.deepEqual(tradeDeadline(league(99), { week: 15, season_type: "regular" }), {
    deadlineWeek: null, open: true, weeksLeft: null, label: "No trade deadline in this league",
  });
  assert.equal(tradeDeadline(league(undefined), { week: 15, season_type: "regular" }).deadlineWeek, null);
  assert.equal(tradeDeadline(league(11, "pre_draft"), { week: 0, season_type: "off" }).open, true);
  assert.equal(tradeDeadline(league(11), null).open, true); // unknown week: don't block
});
