<p align="center">
  <img src="assets/brand/ext-128.png" width="96" height="96" alt="FF Helper logo">
</p>

<h1 align="center">FF Helper</h1>

<p align="center">
  Fantasy Football Helper: smarter advice for your Sleeper league.<br>
  <strong><a href="https://nityagehlot.github.io/Fantasy-Football-Helper/">Open the app</a></strong>
</p>

---

FF Helper connects to your Sleeper league and helps you make every weekly decision:

- **Live scores and win odds** for your matchup, with projected points for every player.
- **Lineup check**: compares your lineup with the best one for the week, using Sleeper's
  projections in your league's scoring, and lists the swaps.
- **Injury, bye and IR help**: alerts for starters who are out or on bye, and what to do about it.
- **Trade agent**: finds trades that help both lineups, grades offers you receive, suggests
  counter-offers, and knows your league's trade deadline.
- **Waivers**: who to pick up and drop, with FAAB bid ranges.
- **AI assistant**: ask who to start, sit, trade for or draft; answers explain their reasoning.
- **News**: player and team news with pictures, plus the players and teams you follow.

## Browser extension

Sleeper only shares trade offers once they're accepted. The FF Helper extension (Chrome, Edge or
Brave on a computer) brings your pending offers into the Trades tab, graded. Set it up in the app:
account menu (profile icon, top right) → **Browser extension**. It reads only the trades Sleeper's
website shows you; it never sees your Sleeper password and never sends or accepts trades.
Details: [`docs/extension-setup.md`](docs/extension-setup.md) and
[`extension/PRIVACY.md`](extension/PRIVACY.md).

## Run it locally

```bash
npm install
npx expo start --web        # the app, at http://localhost:8081
```

The data backend (league analysis, trade engine, AI assistant):

```bash
cd app/backend && npm install && npm run dev    # http://127.0.0.1:4000
```

The AI assistant uses a local [Ollama](https://ollama.com) model (`mistral` by default; set
`OLLAMA_MODEL` to change it). Player stats, news, injuries and projections come from the companion
[nfl-data](https://github.com/NityaGehlot/nfl-data) repository, refreshed by its GitHub Actions.

## Tests

```bash
npm test             # unit tests
npm run typecheck    # app, backend and extension
```

## Deployment

Every push to `main` builds the web app and publishes it to GitHub Pages
(`.github/workflows/deploy-pages.yml`).
