// Scoring rules shared by pickleball and table tennis in this app:
// a game is won by reaching `pointsToWin` with a lead of at least `winBy`.
// A match is won by whoever wins a majority of games in `bestOf`.

function validateGameScore(p1Score, p2Score, pointsToWin, winBy) {
  if (
    !Number.isInteger(p1Score) ||
    !Number.isInteger(p2Score) ||
    p1Score < 0 ||
    p2Score < 0
  ) {
    return { valid: false, error: 'Scores must be non-negative whole numbers.' };
  }
  if (p1Score === p2Score) {
    return { valid: false, error: 'A game cannot end in a tie.' };
  }
  const max = Math.max(p1Score, p2Score);
  const min = Math.min(p1Score, p2Score);
  if (max < pointsToWin) {
    return {
      valid: false,
      error: `Winning score must be at least ${pointsToWin}.`,
    };
  }
  if (max - min < winBy) {
    return {
      valid: false,
      error: `Winner must lead by at least ${winBy} points (deuce rule).`,
    };
  }
  return { valid: true };
}

function gamesNeededToWin(bestOf) {
  return Math.floor(bestOf / 2) + 1;
}

// Given a match's games array, determine if the match has an overall winner.
function computeMatchWinner(match, bestOf) {
  const needed = gamesNeededToWin(bestOf);
  let p1Wins = 0;
  let p2Wins = 0;
  for (const g of match.games) {
    if (g.player1Score > g.player2Score) p1Wins++;
    else p2Wins++;
  }
  if (p1Wins >= needed) return { winnerId: match.player1Id, p1Wins, p2Wins };
  if (p2Wins >= needed) return { winnerId: match.player2Id, p1Wins, p2Wins };
  return { winnerId: null, p1Wins, p2Wins };
}

module.exports = { validateGameScore, gamesNeededToWin, computeMatchWinner };
