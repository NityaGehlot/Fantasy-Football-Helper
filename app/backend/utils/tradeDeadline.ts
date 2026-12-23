// app/backend/utils/tradeDeadline.ts
// Your league's trade deadline (Sleeper's settings.trade_deadline: the last week trades are
// allowed; 99 means no deadline). Pure code, used by the trade agent, the assistant and the app.

export type TradeDeadline = {
  deadlineWeek: number | null; // null = no deadline
  open: boolean; // can trades still be made?
  weeksLeft: number | null;
  label: string;
};

const NO_DEADLINE = 99;

export function tradeDeadline(league: any, state: { week?: number | string; season_type?: string } | null): TradeDeadline {
  const raw = Number(league?.settings?.trade_deadline);
  const deadlineWeek = Number.isFinite(raw) && raw > 0 && raw < NO_DEADLINE ? raw : null;
  const status = String(league?.status ?? "");
  const seasonType = String(state?.season_type ?? "");
  const week = Number(state?.week);

  if (status === "complete") {
    return { deadlineWeek, open: false, weeksLeft: null, label: "Trades are closed: this league's season is over" };
  }
  if (deadlineWeek === null) {
    return { deadlineWeek: null, open: true, weeksLeft: null, label: "No trade deadline in this league" };
  }
  if (seasonType === "post") {
    return { deadlineWeek, open: false, weeksLeft: null, label: `Trades are closed: your league's deadline was Week ${deadlineWeek}` };
  }
  // Offseason, preseason or an unknown week: nothing to block yet.
  if (seasonType !== "regular" || !Number.isFinite(week) || week <= 0) {
    return { deadlineWeek, open: true, weeksLeft: null, label: `Trade deadline: Week ${deadlineWeek}` };
  }
  if (week > deadlineWeek) {
    return { deadlineWeek, open: false, weeksLeft: null, label: `Trades are closed: your league's deadline was Week ${deadlineWeek}` };
  }
  const weeksLeft = deadlineWeek - week;
  const label =
    weeksLeft === 0
      ? `Trade deadline is this week (Week ${deadlineWeek})`
      : `Trade deadline: Week ${deadlineWeek} (${weeksLeft} week${weeksLeft === 1 ? "" : "s"} left)`;
  return { deadlineWeek, open: true, weeksLeft, label };
}
