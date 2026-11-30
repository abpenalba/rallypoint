(() => {
  const appEl = document.getElementById('app');
  const toastEl = document.getElementById('toast');

  const state = {
    view: 'list', // 'list' | 'detail'
    tournamentId: null,
    creating: false,
    expandedMatchId: null, // which match has its score-entry form open
  };

  // ---------------- API helpers ----------------

  async function api(path, options = {}) {
    const res = await fetch(`/api${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    let data = null;
    const text = await res.text();
    if (text) {
      try { data = JSON.parse(text); } catch (e) { data = null; }
    }
    if (!res.ok) {
      const message = (data && data.error) || `Request failed (${res.status})`;
      throw new Error(message);
    }
    return data;
  }

  function showToast(message, isError = false) {
    toastEl.textContent = message;
    toastEl.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      toastEl.className = 'toast';
    }, 3200);
  }

  function esc(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  // ---------------- Navigation ----------------

  document.getElementById('homeBtn').addEventListener('click', () => {
    state.view = 'list';
    state.tournamentId = null;
    render();
  });

  function goToTournament(id) {
    state.view = 'detail';
    state.tournamentId = id;
    state.expandedMatchId = null;
    render();
  }

  // ---------------- Root render ----------------

  async function render() {
    if (state.view === 'list') {
      await renderListView();
    } else {
      await renderDetailView();
    }
  }

  // ================= LIST VIEW =================

  async function renderListView() {
    appEl.innerHTML = `<div class="section-eyebrow">tournament roster</div>
      <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
        <h1 class="section-title">All Tournaments</h1>
        <button class="btn btn-primary" id="newTBtn" type="button">+ New Tournament</button>
      </div>
      <div id="createPanelSlot"></div>
      <div id="listSlot" style="margin-top:22px;"></div>`;

    document.getElementById('newTBtn').addEventListener('click', () => {
      state.creating = !state.creating;
      renderCreatePanel();
    });

    renderCreatePanel();

    let tournaments = [];
    try {
      tournaments = await api('/tournaments');
    } catch (err) {
      showToast(err.message, true);
    }
    renderTournamentList(tournaments);
  }

  function renderCreatePanel() {
    const slot = document.getElementById('createPanelSlot');
    if (!state.creating) { slot.innerHTML = ''; return; }

    slot.innerHTML = `
      <div class="panel" style="margin-top:18px;">
        <div class="section-eyebrow">set up</div>
        <h2 class="section-title" style="font-size:19px;">New Tournament</h2>
        <form id="createForm">
          <div class="field">
            <label for="tName">Tournament name</label>
            <input type="text" id="tName" placeholder="e.g. Summer Smash 2026" required />
          </div>
          <div class="field">
            <label>Sport</label>
            <div class="radio-pills" data-group="sport">
              <button type="button" class="radio-pill active" data-value="pickleball">Pickleball</button>
              <button type="button" class="radio-pill" data-value="table_tennis">Table Tennis</button>
            </div>
          </div>
          <div class="field">
            <label>Format</label>
            <div class="radio-pills" data-group="format">
              <button type="button" class="radio-pill active" data-value="single_elimination">Single Elimination</button>
              <button type="button" class="radio-pill" data-value="round_robin">Round Robin</button>
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="pointsToWin">Points to win a game</label>
              <input type="number" id="pointsToWin" value="11" min="1" />
            </div>
            <div class="field">
              <label for="winBy">Win by</label>
              <input type="number" id="winBy" value="2" min="1" />
            </div>
            <div class="field">
              <label>Best of</label>
              <div class="radio-pills" data-group="bestOf">
                <button type="button" class="radio-pill" data-value="1">1</button>
                <button type="button" class="radio-pill active" data-value="3">3</button>
                <button type="button" class="radio-pill" data-value="5">5</button>
              </div>
            </div>
          </div>
          <div id="createError"></div>
          <div style="display:flex; gap:10px; margin-top:8px;">
            <button type="submit" class="btn btn-primary">Create Tournament</button>
            <button type="button" class="btn btn-ghost" id="cancelCreate">Cancel</button>
          </div>
        </form>
      </div>`;

    slot.querySelectorAll('.radio-pills').forEach((group) => {
      group.addEventListener('click', (e) => {
        const btn = e.target.closest('.radio-pill');
        if (!btn) return;
        group.querySelectorAll('.radio-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.getElementById('cancelCreate').addEventListener('click', () => {
      state.creating = false;
      renderCreatePanel();
    });

    document.getElementById('createForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('tName').value.trim();
      const sport = slot.querySelector('[data-group="sport"] .active').dataset.value;
      const format = slot.querySelector('[data-group="format"] .active').dataset.value;
      const bestOf = Number(slot.querySelector('[data-group="bestOf"] .active').dataset.value);
      const pointsToWin = Number(document.getElementById('pointsToWin').value);
      const winBy = Number(document.getElementById('winBy').value);
      const errSlot = document.getElementById('createError');
      errSlot.innerHTML = '';

      try {
        const t = await api('/tournaments', {
          method: 'POST',
          body: JSON.stringify({ name, sport, format, pointsToWin, winBy, bestOf }),
        });
        state.creating = false;
        showToast(`"${t.name}" created — add players to get started.`);
        goToTournament(t.id);
      } catch (err) {
        errSlot.innerHTML = `<div class="error-msg">${esc(err.message)}</div>`;
      }
    });
  }

  function renderTournamentList(tournaments) {
    const slot = document.getElementById('listSlot');
    if (!tournaments.length) {
      slot.innerHTML = `<div class="empty-state">
        <span class="ball-icon">●</span>
        No tournaments yet. Create one to build a bracket and start keeping score.
      </div>`;
      return;
    }
    const sportLabel = { pickleball: 'Pickleball', table_tennis: 'Table Tennis' };
    const formatLabel = { single_elimination: 'Single Elim', round_robin: 'Round Robin' };
    const statusLabel = { setup: 'Setup', in_progress: 'In Progress', completed: 'Completed' };

    slot.innerHTML = `<div class="card-grid">
      ${tournaments.map((t) => `
        <div class="t-card" data-id="${t.id}">
          <div class="t-card-meta">
            <span class="badge badge-sport">${sportLabel[t.sport]}</span>
            <span class="badge badge-format">${formatLabel[t.format]}</span>
            <span class="badge badge-${t.status}">${statusLabel[t.status]}</span>
          </div>
          <h3>${esc(t.name)}</h3>
          <div class="t-card-foot">
            ${t.playerCount} player${t.playerCount === 1 ? '' : 's'} · best of ${t.bestOf} · to ${t.pointsToWin}
            ${t.champion ? `<br/>🏆 ${esc(t.champion.name)}` : ''}
          </div>
        </div>
      `).join('')}
    </div>`;

    slot.querySelectorAll('.t-card').forEach((card) => {
      card.addEventListener('click', () => goToTournament(card.dataset.id));
    });
  }

  // ================= DETAIL VIEW =================

  async function renderDetailView() {
    appEl.innerHTML = `<div id="detailSlot"></div>`;
    let t;
    try {
      t = await api(`/tournaments/${state.tournamentId}`);
    } catch (err) {
      showToast(err.message, true);
      state.view = 'list';
      return render();
    }

    const sportLabel = { pickleball: 'Pickleball', table_tennis: 'Table Tennis' };
    const formatLabel = { single_elimination: 'Single Elimination', round_robin: 'Round Robin' };
    const statusLabel = { setup: 'Setup', in_progress: 'In Progress', completed: 'Completed' };

    const champion = t.championId ? t.players.find((p) => p.id === t.championId) : null;

    const slot = document.getElementById('detailSlot');
    slot.innerHTML = `
      <div class="t-header">
        <button class="back-link" id="backBtn" type="button">&larr; ALL TOURNAMENTS</button>
        <h1>${esc(t.name)}</h1>
        <div class="t-header-meta">
          <span class="badge badge-sport">${sportLabel[t.sport]}</span>
          <span class="badge badge-format">${formatLabel[t.format]}</span>
          <span class="badge badge-${t.status}">${statusLabel[t.status]}</span>
          <span class="badge" style="color:#3d5148;">Best of ${t.bestOf} · to ${t.pointsToWin}, win by ${t.winBy}</span>
        </div>
        ${champion ? `<div class="champion-banner">🏆 Champion: ${esc(champion.name)}</div>` : ''}
      </div>
      <div id="bodySlot"></div>
    `;

    document.getElementById('backBtn').addEventListener('click', () => {
      state.view = 'list';
      render();
    });

    const bodySlot = document.getElementById('bodySlot');

    if (t.status === 'setup') {
      renderSetupPanel(bodySlot, t);
    } else if (t.format === 'single_elimination') {
      renderBracketPanel(bodySlot, t);
    } else {
      await renderRoundRobinPanel(bodySlot, t);
    }
  }

  // ---------- Setup phase: roster management ----------

  function renderSetupPanel(container, t) {
    container.innerHTML = `
      <div class="panel">
        <div class="section-eyebrow">step 1</div>
        <h2 class="section-title" style="font-size:19px;">Players / Teams</h2>
        <p style="color:#3d5148; font-size:13.5px; margin-top:-4px;">
          ${t.format === 'single_elimination'
            ? 'Order matters here — it sets the seeding. Top seed goes first.'
            : 'Everyone plays everyone once. Order doesn\u2019t affect scheduling.'}
        </p>
        <ul class="roster-list" id="rosterList">
          ${t.players.map((p, idx) => `
            <li class="roster-item" data-id="${p.id}">
              <span class="roster-seed">#${idx + 1}</span>
              <span class="roster-name">${esc(p.name)}</span>
              <div class="roster-move-btns">
                <button class="icon-btn" data-move="up" title="Move up" ${idx === 0 ? 'disabled' : ''}>&uarr;</button>
                <button class="icon-btn" data-move="down" title="Move down" ${idx === t.players.length - 1 ? 'disabled' : ''}>&darr;</button>
                <button class="icon-btn" data-remove title="Remove">&times;</button>
              </div>
            </li>
          `).join('') || '<li style="color:#3d5148; font-size:13.5px; padding:8px 0;">No players added yet.</li>'}
        </ul>
        <form class="add-player-row" id="addPlayerForm">
          <input type="text" id="newPlayerName" placeholder="Player or team name" required />
          <button type="submit" class="btn btn-primary btn-sm">Add</button>
        </form>
        <hr class="divider" />
        <button class="btn btn-primary" id="genBracketBtn" type="button" ${t.players.length < 2 ? 'disabled' : ''}>
          Generate ${t.format === 'single_elimination' ? 'Bracket' : 'Schedule'}
        </button>
        ${t.players.length < 2 ? '<div class="error-msg">Add at least 2 players to continue.</div>' : ''}
      </div>
    `;

    document.getElementById('addPlayerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('newPlayerName');
      const name = input.value.trim();
      if (!name) return;
      try {
        await api(`/tournaments/${t.id}/players`, {
          method: 'POST',
          body: JSON.stringify({ name }),
        });
        render();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    container.querySelectorAll('[data-remove]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.closest('.roster-item').dataset.id;
        try {
          await api(`/tournaments/${t.id}/players/${id}`, { method: 'DELETE' });
          render();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    container.querySelectorAll('[data-move]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const dir = btn.dataset.move;
        const ids = t.players.map((p) => p.id);
        const item = btn.closest('.roster-item');
        const idx = ids.indexOf(item.dataset.id);
        const swapWith = dir === 'up' ? idx - 1 : idx + 1;
        if (swapWith < 0 || swapWith >= ids.length) return;
        [ids[idx], ids[swapWith]] = [ids[swapWith], ids[idx]];
        try {
          await api(`/tournaments/${t.id}/players/order`, {
            method: 'PUT',
            body: JSON.stringify({ orderedPlayerIds: ids }),
          });
          render();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    document.getElementById('genBracketBtn').addEventListener('click', async () => {
      try {
        await api(`/tournaments/${t.id}/generate-bracket`, { method: 'POST' });
        showToast('Bracket generated — good luck out there.');
        render();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  // ---------- Single elimination bracket ----------

  function playerName(t, id) {
    if (!id) return null;
    const p = t.players.find((pl) => pl.id === id);
    return p ? p.name : 'Unknown';
  }

  function renderBracketPanel(container, t) {
    const rounds = [];
    for (let r = 0; r < t.totalRounds; r++) {
      rounds.push(t.matches.filter((m) => m.round === r).sort((a, b) => a.position - b.position));
    }
    const roundName = (r, total) => {
      const remaining = total - r;
      if (remaining === 1) return 'Final';
      if (remaining === 2) return 'Semifinals';
      if (remaining === 3) return 'Quarterfinals';
      return `Round ${r + 1}`;
    };

    container.innerHTML = `
      <div class="panel">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <div class="section-eyebrow">bracket</div>
            <h2 class="section-title" style="font-size:19px;">Single Elimination</h2>
          </div>
          <button class="btn btn-ghost btn-sm" id="resetBtn" type="button">Reset bracket</button>
        </div>
        <div class="bracket-scroll">
          <div class="bracket">
            ${rounds.map((matches, r) => `
              <div class="bracket-round">
                <div class="bracket-round-label">${roundName(r, t.totalRounds)}</div>
                <div class="bracket-matches">
                  ${matches.map((m) => renderMatchCard(t, m, r < t.totalRounds - 1)).join('')}
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;

    wireMatchCards(container, t);

    document.getElementById('resetBtn').addEventListener('click', async () => {
      if (!confirm('Reset this bracket? All recorded scores will be cleared but players stay.')) return;
      try {
        await api(`/tournaments/${t.id}/reset-bracket`, { method: 'POST' });
        showToast('Bracket reset.');
        render();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  function renderMatchCard(t, m, hasNext) {
    const p1 = playerName(t, m.player1Id);
    const p2 = playerName(t, m.player2Id);
    const p1Wins = m.games.filter((g) => g.player1Score > g.player2Score).length;
    const p2Wins = m.games.filter((g) => g.player2Score > g.player1Score).length;
    const isOpen = state.expandedMatchId === m.id;
    const canScore = m.status !== 'bye' && m.status !== 'completed' && p1 && p2;

    return `
      <div class="match-wrap ${hasNext ? 'has-next' : ''}">
        <div class="match-card ${m.status === 'bye' ? 'is-bye' : ''}" data-match-id="${m.id}">
          <div class="match-slot ${m.winnerId && m.winnerId === m.player1Id ? 'winner' : ''}">
            <span class="slot-name ${!p1 ? 'tbd' : ''}">${p1 ? esc(p1) : 'TBD'}</span>
            <span class="slot-score">${p1 ? p1Wins : ''}</span>
          </div>
          <div class="match-slot ${m.winnerId && m.winnerId === m.player2Id ? 'winner' : ''}">
            <span class="slot-name ${!p2 ? 'tbd' : ''}">${p2 ? esc(p2) : (m.status === 'bye' ? 'BYE' : 'TBD')}</span>
            <span class="slot-score">${p2 ? p2Wins : ''}</span>
          </div>
          <div class="match-status-row">
            <span>${statusText(m)}</span>
            ${canScore ? `<button class="match-action-btn" data-toggle-score="${m.id}">${isOpen ? 'Close' : 'Enter score'}</button>` : ''}
            ${m.status === 'completed' ? `<button class="match-action-btn" data-undo="${m.id}">Undo</button>` : ''}
          </div>
        </div>
        ${isOpen ? renderScoreEntry(t, m, p1, p2) : ''}
      </div>
    `;
  }

  function statusText(m) {
    if (m.status === 'bye') return 'Bye';
    if (m.status === 'completed') return 'Final';
    if (m.status === 'in_progress') return `Game ${m.games.length + 1}`;
    return 'Not started';
  }

  function renderScoreEntry(t, m, p1, p2) {
    const gamesChips = m.games.map((g, i) =>
      `<span class="game-chip">G${i + 1}: ${g.player1Score}-${g.player2Score}</span>`
    ).join('');
    return `
      <div class="score-entry" data-score-form="${m.id}">
        ${m.games.length ? `<div class="game-history on-light">${gamesChips}</div>` : ''}
        <form data-submit-game="${m.id}">
          <div class="score-entry-row">
            <label>${esc(p1)}</label>
            <input type="number" min="0" name="p1" required />
          </div>
          <div class="score-entry-row">
            <label>${esc(p2)}</label>
            <input type="number" min="0" name="p2" required />
          </div>
          <div class="score-form-error"></div>
          <button type="submit" class="btn btn-primary btn-sm">Record Game</button>
        </form>
      </div>
    `;
  }

  function wireMatchCards(container, t) {
    container.querySelectorAll('[data-toggle-score]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.toggleScore;
        state.expandedMatchId = state.expandedMatchId === id ? null : id;
        render();
      });
    });

    container.querySelectorAll('[data-undo]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.undo;
        try {
          await api(`/tournaments/${t.id}/matches/${id}/games/last`, { method: 'DELETE' });
          showToast('Last game undone.');
          render();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    container.querySelectorAll('[data-submit-game]').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = form.dataset.submitGame;
        const p1 = Number(form.querySelector('[name="p1"]').value);
        const p2 = Number(form.querySelector('[name="p2"]').value);
        const errSlot = form.querySelector('.score-form-error');
        try {
          await api(`/tournaments/${t.id}/matches/${id}/games`, {
            method: 'POST',
            body: JSON.stringify({ player1Score: p1, player2Score: p2 }),
          });
          state.expandedMatchId = null;
          render();
        } catch (err) {
          errSlot.innerHTML = `<div class="error-msg">${esc(err.message)}</div>`;
        }
      });
    });
  }

  // ---------- Round robin ----------

  async function renderRoundRobinPanel(container, t) {
    let standings = [];
    try {
      standings = await api(`/tournaments/${t.id}/standings`);
    } catch (err) {
      showToast(err.message, true);
    }

    const rounds = [];
    for (let r = 0; r < t.totalRounds; r++) {
      const matches = t.matches.filter((m) => m.round === r);
      if (matches.length) rounds.push({ round: r, matches });
    }

    container.innerHTML = `
      <div class="panel" style="margin-bottom:20px;">
        <div class="section-eyebrow">standings</div>
        <h2 class="section-title" style="font-size:19px;">Leaderboard</h2>
        <table class="standings-table">
          <thead>
            <tr>
              <th>#</th><th>Player</th><th>W</th><th>L</th><th>Games</th><th>Pt Diff</th>
            </tr>
          </thead>
          <tbody>
            ${standings.map((s, i) => `
              <tr>
                <td class="rank-num">${i + 1}</td>
                <td class="name-cell">${esc(s.name)}</td>
                <td>${s.wins}</td>
                <td>${s.losses}</td>
                <td>${s.gamesWon}-${s.gamesLost}</td>
                <td>${s.pointsFor - s.pointsAgainst >= 0 ? '+' : ''}${s.pointsFor - s.pointsAgainst}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="panel">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <div class="section-eyebrow">schedule</div>
            <h2 class="section-title" style="font-size:19px;">Matches</h2>
          </div>
          <button class="btn btn-ghost btn-sm" id="resetBtn" type="button">Reset schedule</button>
        </div>
        <div class="rr-rounds">
          ${rounds.map(({ round, matches }) => `
            <div>
              <div class="rr-round-label">Round ${round + 1}</div>
              <div class="rr-match-grid">
                ${matches.map((m) => renderMatchCard(t, m, false)).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    wireMatchCards(container, t);

    document.getElementById('resetBtn').addEventListener('click', async () => {
      if (!confirm('Reset the schedule? All recorded scores will be cleared but players stay.')) return;
      try {
        await api(`/tournaments/${t.id}/reset-bracket`, { method: 'POST' });
        showToast('Schedule reset.');
        render();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  render();
})();
