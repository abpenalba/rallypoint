# Rallypoint — Pickleball & Table Tennis Tournament Manager

A self-contained web app for running pickleball or table tennis tournaments:
add players, generate a bracket (single elimination) or full schedule (round
robin), enter game scores as you play, and let the app auto-advance winners
and track standings.

**Database:** a single `db.json` file on disk — no external database, no
sign-up, nothing to configure. The whole app is Node + Express on the
backend and vanilla HTML/CSS/JS on the frontend.

## Quick start

```bash
npm install
npm start
```

Then open **http://localhost:3000** in your browser.

The server listens on port `3000` by default. Set `PORT=xxxx` in the
environment to change it.

## What it does

- **Create a tournament** — name it, pick the sport (Pickleball or Table
  Tennis), pick a format (Single Elimination or Round Robin), and set the
  scoring rules (points to win a game, win-by margin, best-of-N games).
- **Build the roster** — add players/teams one at a time. For single
  elimination, the order you list them in is the seeding order (drag isn't
  needed — use the up/down arrows to reorder).
- **Generate the bracket / schedule**
  - *Single elimination*: uses standard tournament seeding so top seeds are
    spread apart and meet as late as possible. Non-power-of-2 player counts
    get byes, distributed fairly and auto-advanced.
  - *Round robin*: every player faces every other player exactly once,
    scheduled with the classic circle method. An odd number of players gets
    a bye each round.
- **Score matches** — open a match card, enter the final score of a game
  (e.g. `11-7`), and submit. The server validates it against your win
  condition (must reach the points-to-win total and lead by the win-by
  margin) before accepting it. Once a player wins enough games to clinch
  the match (based on best-of-N), the match is marked final and — for
  single elimination — the winner is automatically placed into their next
  bracket match.
- **Undo** — misclick a score? Undo the last game recorded for a match;
  if that reverses a completed match, the app safely retracts the
  advancement (as long as the next match hasn't started).
- **Standings** — round robin tournaments get a live leaderboard sorted by
  wins, then point differential.
- **Reset** — clear all recorded results for a tournament and regenerate
  from the same roster.

## Project structure

```
pickle-tourney/
├── server.js              Express app entrypoint
├── db.json                The "database" — created automatically on first run
├── data/
│   └── db.js               Read/write helpers for db.json (atomic writes)
├── lib/
│   ├── bracket.js           Single-elim seeding + round-robin scheduling
│   └── scoring.js           Game/match validation and win-condition logic
├── routes/
│   └── tournaments.js       REST API (tournaments, players, bracket, scoring)
└── public/
    ├── index.html            App shell
    ├── styles.css            Design system (court-scoreboard theme)
    └── app.js                Frontend logic (fetch-based, no framework)
```

## API reference

All endpoints are under `/api/tournaments`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/` | List all tournaments (summary) |
| POST | `/` | Create a tournament `{name, sport, format, pointsToWin, winBy, bestOf}` |
| GET | `/:id` | Get full tournament detail (players, matches, status) |
| DELETE | `/:id` | Delete a tournament |
| POST | `/:id/players` | Add a player `{name}` (setup phase only) |
| DELETE | `/:id/players/:playerId` | Remove a player (setup phase only) |
| PUT | `/:id/players/order` | Reorder players/seeding `{orderedPlayerIds: [...]}` |
| POST | `/:id/generate-bracket` | Build the bracket/schedule from current roster |
| POST | `/:id/reset-bracket` | Clear matches and go back to setup |
| POST | `/:id/matches/:matchId/games` | Record a completed game `{player1Score, player2Score}` |
| DELETE | `/:id/matches/:matchId/games/last` | Undo the most recently recorded game |
| GET | `/:id/standings` | Computed standings (wins, losses, point diff) |

## Notes on the JSON "database"

`data/db.js` reads and writes `db.json` as a whole document (`{ tournaments: [...] }`).
Writes go through a small promise queue and an atomic rename (write to a
`.tmp` file, then rename over the real file) so concurrent requests can't
corrupt it. This is intentionally simple — fine for a club, league, or local
event running on one machine. If you outgrow a single JSON file (huge
tournaments, many simultaneous organizers), swap `data/db.js` for a real
database without touching the rest of the app; the rest of the code only
calls `readDB()` / `writeDB()`.
