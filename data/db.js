// Simple JSON-file "database" layer.
// All tournament data lives in db.json at the project root.
// Reads/writes are synchronous and serialized through a tiny write queue
// so concurrent requests don't corrupt the file.

const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'db.json');

function ensureDB() {
  if (!fs.existsSync(DB_PATH)) {
    const initial = { tournaments: [] };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf-8');
  }
}

function readDB() {
  ensureDB();
  const raw = fs.readFileSync(DB_PATH, 'utf-8');
  try {
    return JSON.parse(raw);
  } catch (err) {
    // Corrupt file safety net - back it up and start fresh rather than crash.
    const backupPath = DB_PATH + '.corrupt.' + Date.now() + '.bak';
    fs.copyFileSync(DB_PATH, backupPath);
    const fresh = { tournaments: [] };
    fs.writeFileSync(DB_PATH, JSON.stringify(fresh, null, 2), 'utf-8');
    return fresh;
  }
}

// Serialize writes so two near-simultaneous requests can't race each other.
let writeChain = Promise.resolve();
function writeDB(data) {
  writeChain = writeChain.then(() => {
    const tmpPath = DB_PATH + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, DB_PATH);
  });
  return writeChain;
}

module.exports = { readDB, writeDB, DB_PATH };
