// app/backend/services/startSitFallback.ts
// The computed answer to "start A or B?" when no AI writes one: start whoever Sleeper projects
// to score more this week, with each player's projection and injury.

export type StartSitCandidate = { name: string; position: string; projection: number | null; injury?: string | null };

const pts = (n: number) => n.toFixed(2);

export function startSitFallback(players: StartSitCandidate[], startCount: number): string {
  const sorted = [...players].sort((a, b) => (b.projection ?? -Infinity) - (a.projection ?? -Infinity));
  const count = Math.max(1, Math.min(startCount, sorted.length));
  const starters = sorted.slice(0, count);
  const rest = sorted.slice(count);

  let first: string;
  if (sorted.every(p => p.projection === null)) {
    first = "No projections for this week yet, so compare the stats below.";
  } else if (count === 1) {
    const next = rest.find(p => p.projection !== null);
    const vs = next && starters[0].projection !== null ? ` (${pts(starters[0].projection)} vs ${pts(next.projection!)} pts)` : "";
    first = `**Start ${starters[0].name}**: higher Sleeper projection this week${vs}.`;
  } else {
    const names = starters.map(p => p.name);
    const list = names.length === 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    first = `**Start ${list}**: higher Sleeper projections this week.`;
  }

  const lines = sorted.map(p => {
    const proj = p.projection === null ? "no projection yet" : `${pts(p.projection)} pts projected`;
    return `• ${p.name} (${p.position}): ${proj}${p.injury ? `, ${p.injury}` : ""}`;
  });
  return [first, ...lines].join("\n");
}
