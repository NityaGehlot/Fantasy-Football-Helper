import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFENSE_NEWS_FILES, defenseNews } from "../app/services/teamNews";

const players: Record<string, any> = {
  a: { full_name: "Montez Sweat", position: "DE", team: "CHI", depth_chart_order: 1 },
  b: { full_name: "Jaylon Johnson", position: "CB", team: "CHI" },
  c: { full_name: "Caleb Williams", position: "QB", team: "CHI" },
  d: { full_name: "Aidan Hutchinson", position: "DE", team: "DET" },
  e: { full_name: "Jaquan Brisker", position: "S", team: "CHI" },
};
const art = (player: string, title: string, published = "2026-12-27T12:00:00Z") => ({ player, title, published, category: "general" });

test("a team defense page shows only that team's defensive players' news", () => {
  const news = [
    art("Montez Sweat", "Sweat records two sacks"),
    art("Caleb Williams", "Williams throws for 300"),
    art("Aidan Hutchinson", "Hutchinson dominant again"),
    art("Jaylon Johnson", "Johnson picks off a pass"),
    art("Jaquan Brisker", "Brisker returns from injury"),
  ];
  const picked = defenseNews(news, players, "CHI", 10, Date.parse("2026-12-28T00:00:00Z")).map(a => a.player).sort();
  assert.deepEqual(picked, ["Jaquan Brisker", "Jaylon Johnson", "Montez Sweat"]);
  assert.ok(DEFENSE_NEWS_FILES.includes("s") && DEFENSE_NEWS_FILES.includes("dl") && DEFENSE_NEWS_FILES.includes("lb"));
});
