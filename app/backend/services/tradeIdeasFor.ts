// app/backend/services/tradeIdeasFor.ts
// The trade ideas for one team: used by POST /trade-ideas and by the push sender.

import { getLeagueContext } from "./leagueContext";
import { getNflState } from "./sleeperServer";
import { addPlayoffSchedules } from "./advisor";
import { playoffTradeNote } from "./playoffSchedule";
import { generateTradeIdeas, type TradeIdea } from "./tradeEngine";
import { tradeDeadline, type TradeDeadline } from "../utils/tradeDeadline";

export class TeamNotFoundError extends Error {
  constructor() { super("Your team was not found in this league."); }
}

export async function tradeIdeasFor(
  leagueId: string,
  opts: { rosterId?: number; ownerId?: string; untouchable?: string[] } = {}
): Promise<{ leagueName: string; season: number | string; deadline: TradeDeadline; ideas: TradeIdea[] }> {
  const ctx = await getLeagueContext(leagueId, opts.rosterId, opts.ownerId);
  if (!ctx.me) throw new TeamNotFoundError();
  const leagueName = String((ctx.league as any)?.name ?? "your league");
  // Past your league's trade deadline: no ideas (they couldn't be made anyway).
  const deadline = tradeDeadline(ctx.league, await getNflState().catch(() => null));
  if (!deadline.open) return { leagueName, season: ctx.values.season, deadline, ideas: [] };
  await addPlayoffSchedules(ctx);
  const others = ctx.teams.filter(t => t.rosterId !== ctx.me!.rosterId);
  const ideas = generateTradeIdeas(ctx.me, others, ctx.slots, {
    maxIdeas: 6,
    perPartner: 2,
    untouchable: (opts.untouchable ?? []).map(String),
  }).map(idea => {
    const note = playoffTradeNote(idea.give, idea.get);
    return note ? { ...idea, reasons: [...idea.reasons, note] } : idea;
  });
  return { leagueName, season: ctx.values.season, deadline, ideas };
}
