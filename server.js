const express = require('express');
const path = require('path');
const tournamentsRouter = require('./routes/tournaments');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/tournaments', tournamentsRouter);

// Fallback to the SPA shell for any non-API route.
app.get(/^(?!\/api).*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Pickle Tourney server running at http://localhost:${PORT}`);
});
