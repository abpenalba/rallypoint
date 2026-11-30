const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { readDB, writeDB } = require('../data/db');
const {
  generateSingleElimination,
  generateRoundRobin,
} = require('../lib/bracket');
const { validateGameScore, computeMatchWinner } = require('../lib/scoring');

const router = express.Router();

const SPORTS = ['pickleball', 'table_tennis'];
const FORMATS = ['single_elimination', 'round_robin'];

function findTournament(db, id) {
  return db.tournaments.find((t) => t.id === id);
}

function summarize(t) {
  return {
    id: t.id,
    name: t.name,
    sport: t.sport,
    format: t.format,
    status: t.status,
    playerCount: t.players.length,
    pointsToWin: t.pointsToWin,
    winBy: t.winBy,
    bestOf: t.bestOf,
    createdAt: t.createdAt,
    champion: t.championId
      ? t.players.find((p) => p.id === t.championId) || null
      : null,
  };
}

// ---------- Tournament CRUD ----------

router.get('/', (req, res) => {
  const db = readDB();
  res.json(db.tournaments.map(summarize));
});

router.post('/', (req, res) => {
  const {
    name,
    sport,
    format,
    pointsToWin = 11,
    winBy = 2,
    bestOf = 3,
  } = req.body || {};

  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Tournament name is required.' });
  }
  if (!SPORTS.includes(sport)) {
    return res.status(400).json({ error: `sport must be one of: ${SPORTS.join(', ')}` });
  }
  if (!FORMATS.includes(format)) {
    return res.status(400).json({ error: `format must be one of: ${FORMATS.join(', ')}` });
  }
  if (![1, 3, 5, 7].includes(Number(bestOf))) {
    return res.status(400).json({ error: 'bestOf must be 1, 3, 5, or 7.' });
  }

  const db = readDB();
  const tournament = {
    id: uuidv4(),
    name: name.trim(),
    sport,
    format,
    pointsToWin: Number(pointsToWin),
    winBy: Number(winBy),
    bestOf: Number(bestOf),
    status: 'setup', // setup -> in_progress -> completed
    players: [],
    matches: [],
    totalRounds: 0,
    championId: null,
    createdAt: new Date().toISOString(),
  };
  db.tournaments.push(tournament);
  writeDB(db);
  res.status(201).json(tournament);
});

router.get('/:id', (req, res) => {
  const db = readDB();
  const t = findTournament(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Tournament not found.' });
  res.json(t);
});

router.delete('/:id', (req, res) => {
  const db = readDB();
  const idx = db.tournaments.findIndex((t) => t.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Tournament not found.' });
  db.tournaments.splice(idx, 1);
  writeDB(db);
  res.status(204).end();
});

// ---------- Players ----------

router.post('/:id/players', (req, res) => {
  const db = readDB();
  const t = findTournament(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Tournament not found.' });
  if (t.status !== 'setup') {
    return res.status(400).json({ error: 'Cannot add players after the bracket has been generated.' });
  }
  const { name } = req.body || {};
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Player/team name is required.' });
  }
  const player = { id: uuidv4(), name: name.trim() };
  t.players.push(player);
  writeDB(db);
  res.status(201).json(player);
});

router.delete('/:id/players/:playerId', (req, res) => {
  const db = readDB();
  const t = findTournament(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Tournament not found.' });
  if (t.status !== 'setup') {
    return res.status(400).json({ error: 'Cannot remove players after the bracket has been generated.' });
  }
  const idx = t.players.findIndex((p) => p.id === req.params.playerId);
  if (idx === -1) return res.status(404).json({ error: 'Player not found.' });
  t.players.splice(idx, 1);
  writeDB(db);
  res.status(204).end();
});

// Reorder players (sets seeding order for single elimination).
// Body: { orderedPlayerIds: [id1, id2, ...] }
router.put('/:id/players/order', (req, res) => {
  const db = readDB();
  const t = findTournament(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Tournament not found.' });
  if (t.status !== 'setup') {
    return res.status(400).json({ error: 'Cannot reorder players after the bracket has been generated.' });
  }
  const { orderedPlayerIds } = req.body || {};
  if (!Array.isArray(orderedPlayerIds) || orderedPlayerIds.length !== t.players.length) {
    return res.status(400).json({ error: 'orderedPlayerIds must include every current player exactly once.' });
  }
  const byId = Object.fromEntries(t.players.map((p) => [p.id, p]));
  const reordered = orderedPlayerIds.map((id) => byId[id]);
  if (reordered.some((p) => !p)) {
    return res.status(400).json({ error: 'orderedPlayerIds contains an unknown player id.' });
  }
  t.players = reordered;
  writeDB(db);
  res.json(t.players);
});

// ---------- Bracket generation ----------

router.post('/:id/generate-bracket', (req, res) => {
  const db = readDB();
  const t = findTournament(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Tournament not found.' });
  if (t.status !== 'setup') {
    return res.status(400).json({ error: 'Bracket has already been generated for this tournament.' });
  }
  if (t.players.length < 2) {
    return res.status(400).json({ error: 'Need at least 2 players to generate a bracket.' });
  }

  let result;
  if (t.format === 'single_elimination') {
    result = generateSingleElimination(t.players);
  } else {
    result = generateRoundRobin(t.players);
  }

  t.matches = result.matches;
  t.totalRounds = result.totalRounds;
  t.status = 'in_progress';

  // If any round-0 byes already produced a champion (2-player edge case
  // handled naturally since a 2-player final has no byes), check completion.
  checkTournamentCompletion(t);

  writeDB(db);
  res.json(t);
});

// Reset a tournament back to setup (keeps players, clears matches).
router.post('/:id/reset-bracket', (req, res) => {
  const db = readDB();
  const t = findTournament(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Tournament not found.' });
  t.matches = [];
  t.totalRounds = 0;
  t.status = 'setup';
  t.championId = null;
  writeDB(db);
  res.json(t);
});

// ---------- Scoring ----------

// Submit a completed game's score for a match.
router.post('/:id/matches/:matchId/games', (req, res) => {
  const db = readDB();
  const t = findTournament(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Tournament not found.' });

  const match = t.matches.find((m) => m.id === req.params.matchId);
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  if (match.status === 'completed') {
    return res.status(400).json({ error: 'This match is already completed.' });
  }
  if (match.status === 'bye') {
    return res.status(400).json({ error: 'This match was decided by a bye.' });
  }
  if (!match.player1Id || !match.player2Id) {
    return res.status(400).json({ error: 'Both players for this match are not yet determined.' });
  }

  const { player1Score, player2Score } = req.body || {};
  const validation = validateGameScore(
    Number(player1Score),
    Number(player2Score),
    t.pointsToWin,
    t.winBy
  );
  if (!validation.valid) {
    return res.status(400).json({ error: validation.error });
  }

  match.games.push({
    player1Score: Number(player1Score),
    player2Score: Number(player2Score),
  });
  match.status = 'in_progress';

  const result = computeMatchWinner(match, t.bestOf);
  if (result.winnerId) {
    match.winnerId = result.winnerId;
    match.status = 'completed';
    advanceWinnerIfNeeded(t, match);
  }

  checkTournamentCompletion(t);

  writeDB(db);
  res.json(match);
});

// Undo the most recently entered game for a match (also un-completes it
// and retracts any advancement into the next round if needed).
router.delete('/:id/matches/:matchId/games/last', (req, res) => {
  const db = readDB();
  const t = findTournament(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Tournament not found.' });

  const match = t.matches.find((m) => m.id === req.params.matchId);
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  if (match.status === 'bye') {
    return res.status(400).json({ error: 'Bye matches cannot be edited.' });
  }
  if (match.games.length === 0) {
    return res.status(400).json({ error: 'No games recorded for this match yet.' });
  }

  const wasCompleted = match.status === 'completed';
  match.games.pop();

  if (wasCompleted && t.format === 'single_elimination') {
    retractAdvancement(t, match);
  }

  match.winnerId = null;
  match.status = match.games.length > 0 ? 'in_progress' : 'pending';
  t.championId = null;
  if (t.status === 'completed') t.status = 'in_progress';

  writeDB(db);
  res.json(match);
});

// ---------- Standings ----------

router.get('/:id/standings', (req, res) => {
  const db = readDB();
  const t = findTournament(db, req.params.id);
  if (!t) return res.status(404).json({ error: 'Tournament not found.' });
  res.json(computeStandings(t));
});

// ---------- Helpers ----------

function advanceWinnerIfNeeded(t, match) {
  if (t.format !== 'single_elimination') return;
  const nextRound = match.round + 1;
  const nextMatch = t.matches.find(
    (m) => m.round === nextRound && m.position === Math.floor(match.position / 2)
  );
  if (!nextMatch) return; // match was the final
  const slot = match.position % 2;
  if (slot === 0) nextMatch.player1Id = match.winnerId;
  else nextMatch.player2Id = match.winnerId;
}

function retractAdvancement(t, match) {
  const nextRound = match.round + 1;
  const nextMatch = t.matches.find(
    (m) => m.round === nextRound && m.position === Math.floor(match.position / 2)
  );
  if (!nextMatch) return;
  const slot = match.position % 2;
  // Only clear it if that next match hasn't started being played yet,
  // to avoid silently invalidating games already recorded downstream.
  if (nextMatch.games.length > 0) return;
  if (slot === 0) nextMatch.player1Id = null;
  else nextMatch.player2Id = null;
  nextMatch.winnerId = null;
  nextMatch.status = 'pending';
}

function checkTournamentCompletion(t) {
  if (t.matches.length === 0) return;
  if (t.format === 'single_elimination') {
    const finalMatch = t.matches.find((m) => m.round === t.totalRounds - 1);
    if (finalMatch && finalMatch.winnerId) {
      t.status = 'completed';
      t.championId = finalMatch.winnerId;
    }
  } else {
    const allDone = t.matches.every(
      (m) => m.status === 'completed' || m.status === 'bye'
    );
    if (allDone) {
      t.status = 'completed';
      const standings = computeStandings(t);
      t.championId = standings.length ? standings[0].playerId : null;
    }
  }
}

function computeStandings(t) {
  const stats = {};
  for (const p of t.players) {
    stats[p.id] = {
      playerId: p.id,
      name: p.name,
      wins: 0,
      losses: 0,
      gamesWon: 0,
      gamesLost: 0,
      pointsFor: 0,
      pointsAgainst: 0,
    };
  }
  for (const m of t.matches) {
    if (m.status !== 'completed') continue;
    const p1 = stats[m.player1Id];
    const p2 = stats[m.player2Id];
    if (!p1 || !p2) continue;
    for (const g of m.games) {
      p1.pointsFor += g.player1Score;
      p1.pointsAgainst += g.player2Score;
      p2.pointsFor += g.player2Score;
      p2.pointsAgainst += g.player1Score;
      if (g.player1Score > g.player2Score) p1.gamesWon++, p2.gamesLost++;
      else p2.gamesWon++, p1.gamesLost++;
    }
    if (m.winnerId === p1.playerId) {
      p1.wins++;
      p2.losses++;
    } else {
      p2.wins++;
      p1.losses++;
    }
  }
  const list = Object.values(stats);
  list.sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    const aDiff = a.pointsFor - a.pointsAgainst;
    const bDiff = b.pointsFor - b.pointsAgainst;
    if (bDiff !== aDiff) return bDiff - aDiff;
    return b.pointsFor - a.pointsFor;
  });
  return list;
}

module.exports = router;
