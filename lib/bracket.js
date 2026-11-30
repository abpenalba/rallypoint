// Bracket generation utilities: single-elimination seeding and
// round-robin scheduling (circle method).

const { v4: uuidv4 } = require('uuid');

function nextPowerOf2(n) {
  return Math.pow(2, Math.ceil(Math.log2(n)));
}

// Standard tournament seeding order for a bracket of `size` slots.
// Returns an array of length `size` where each entry is the seed number
// (1-indexed) that belongs in that slot, guaranteeing top seeds meet as
// late as possible and byes are distributed evenly among top seeds.
function seedSlotOrder(size) {
  let seeds = [1, 2];
  while (seeds.length < size) {
    const sum = seeds.length * 2 + 1;
    const next = [];
    for (const s of seeds) {
      next.push(s);
      next.push(sum - s);
    }
    seeds = next;
  }
  return seeds;
}

/**
 * Generate a single-elimination bracket.
 * players: array of { id, name, seed } - already sorted/assigned by seed (1 = best).
 * Returns { matches, totalRounds }
 * Match shape: { id, round, position, player1Id, player2Id, winnerId,
 *                 status, games: [] }
 * round is 0-indexed. position is 0-indexed within the round.
 */
function generateSingleElimination(players) {
  const n = players.length;
  if (n < 2) throw new Error('Need at least 2 players to generate a bracket');

  const size = nextPowerOf2(n);
  const totalRounds = Math.log2(size);
  const slotOrder = seedSlotOrder(size); // seed number per slot index

  // Map seed number -> player (seed numbers beyond n are byes)
  const seedToPlayer = {};
  players.forEach((p, idx) => {
    seedToPlayer[idx + 1] = p; // players array assumed already ordered by seed
  });

  const slots = slotOrder.map((seedNum) => seedToPlayer[seedNum] || null);

  const matches = [];
  const roundsMatches = []; // roundsMatches[r] = array of match objects for round r

  // Round 0
  const round0 = [];
  for (let i = 0; i < size / 2; i++) {
    const p1 = slots[i * 2];
    const p2 = slots[i * 2 + 1];
    const match = {
      id: uuidv4(),
      round: 0,
      position: i,
      player1Id: p1 ? p1.id : null,
      player2Id: p2 ? p2.id : null,
      winnerId: null,
      status: 'pending',
      games: [],
    };
    // Bye handling: if exactly one side is empty, the other auto-advances.
    if (p1 && !p2) {
      match.winnerId = p1.id;
      match.status = 'bye';
    } else if (p2 && !p1) {
      match.winnerId = p2.id;
      match.status = 'bye';
    }
    round0.push(match);
    matches.push(match);
  }
  roundsMatches.push(round0);

  // Subsequent rounds - create empty shells, then propagate bye winners down.
  for (let r = 1; r < totalRounds; r++) {
    const count = size / Math.pow(2, r + 1);
    const roundMatches = [];
    for (let i = 0; i < count; i++) {
      const match = {
        id: uuidv4(),
        round: r,
        position: i,
        player1Id: null,
        player2Id: null,
        winnerId: null,
        status: 'pending',
        games: [],
      };
      roundMatches.push(match);
      matches.push(match);
    }
    roundsMatches.push(roundMatches);
  }

  // Propagate any round-0 byes forward (a bye can cascade if brackets are tiny).
  for (let r = 0; r < totalRounds - 1; r++) {
    for (const m of roundsMatches[r]) {
      if (m.winnerId) {
        propagateWinner(roundsMatches, r, m.position, m.winnerId);
      }
    }
  }

  return { matches, totalRounds };
}

// Places a winner into the correct slot of the next round, and if that
// creates another auto-resolved bye-less/bye match, cascades further.
function propagateWinner(roundsMatches, round, position, winnerId) {
  const nextRound = round + 1;
  if (nextRound >= roundsMatches.length) return; // was the final
  const nextMatch = roundsMatches[nextRound][Math.floor(position / 2)];
  const slot = position % 2; // 0 -> player1, 1 -> player2
  if (slot === 0) nextMatch.player1Id = winnerId;
  else nextMatch.player2Id = winnerId;
}

/**
 * Round-robin scheduling using the circle method.
 * players: array of { id, name }
 * Returns { matches, totalRounds } where every player faces every other
 * player exactly once. If odd number of players, a "bye" dummy is used.
 */
function generateRoundRobin(players) {
  const n = players.length;
  if (n < 2) throw new Error('Need at least 2 players for round robin');

  const list = players.map((p) => p.id);
  const hasBye = list.length % 2 !== 0;
  if (hasBye) list.push(null); // bye placeholder

  const numPlayers = list.length;
  const totalRounds = numPlayers - 1;
  const half = numPlayers / 2;

  const matches = [];
  let arr = list.slice();

  for (let r = 0; r < totalRounds; r++) {
    for (let i = 0; i < half; i++) {
      const a = arr[i];
      const b = arr[numPlayers - 1 - i];
      if (a === null || b === null) continue; // skip bye pairing
      matches.push({
        id: uuidv4(),
        round: r,
        position: i,
        player1Id: a,
        player2Id: b,
        winnerId: null,
        status: 'pending',
        games: [],
      });
    }
    // Rotate all but the first element
    const fixed = arr[0];
    const rest = arr.slice(1);
    rest.unshift(rest.pop());
    arr = [fixed, ...rest];
  }

  return { matches, totalRounds };
}

module.exports = {
  nextPowerOf2,
  seedSlotOrder,
  generateSingleElimination,
  generateRoundRobin,
  propagateWinner,
};
