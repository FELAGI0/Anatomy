// Tiny API for terminology corrections.
// No dependencies: node:http + node:sqlite (Node 24).
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const PORT = Number(process.env.PORT || 3000);
const DB_PATH = process.env.DB_PATH || './data/app.db';

mkdirSync(dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec(`
  CREATE TABLE IF NOT EXISTS corrections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    concept TEXT NOT NULL,
    field TEXT NOT NULL,
    value TEXT NOT NULL,
    comment TEXT,
    author TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_corrections_concept ON corrections(concept);
`);

const insert = db.prepare(
  'INSERT INTO corrections (concept, field, value, comment, author, created_at) VALUES (?, ?, ?, ?, ?, ?)',
);
const listAll = db.prepare('SELECT * FROM corrections ORDER BY id DESC LIMIT 1000');
const latest = db.prepare('SELECT concept, field, value FROM corrections ORDER BY id ASC');

const ALLOWED_FIELDS = new Set(['ru', 'latin', 'summary']);

function json(res, code, body) {
  const data = JSON.stringify(body);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'cache-control': 'no-store',
  });
  res.end(data);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new Error('too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const path = url.pathname;

  if (req.method === 'OPTIONS') return json(res, 204, {});

  try {
    if (path === '/api/health') {
      return json(res, 200, { ok: true, corrections: db.prepare('SELECT COUNT(*) AS n FROM corrections').get().n });
    }

    if (path === '/api/corrections' && req.method === 'GET') {
      const concept = url.searchParams.get('concept');
      const rows = concept
        ? db.prepare('SELECT * FROM corrections WHERE concept = ? ORDER BY id DESC').all(concept)
        : listAll.all();
      return json(res, 200, { items: rows });
    }

    if (path === '/api/corrections' && req.method === 'POST') {
      const body = await readBody(req);
      const concept = String(body.concept || '').trim();
      const field = String(body.field || 'ru').trim();
      const value = String(body.value || '').trim();
      const comment = String(body.comment || '').slice(0, 500);
      const author = String(body.author || '').slice(0, 80);

      if (!concept || concept.length > 200) return json(res, 400, { error: 'bad concept' });
      if (!ALLOWED_FIELDS.has(field)) return json(res, 400, { error: 'bad field' });
      if (!value || value.length > 200) return json(res, 400, { error: 'bad value' });

      insert.run(concept, field, value, comment, author, new Date().toISOString());
      return json(res, 201, { ok: true });
    }

    // aggregated overrides for the client: latest value per (concept, field)
    if (path === '/api/terms/overrides') {
      const map = new Map();
      for (const row of latest.all()) {
        const key = row.concept;
        const entry = map.get(key) || {};
        entry[row.field] = row.value;
        map.set(key, entry);
      }
      return json(res, 200, { concepts: Object.fromEntries(map) });
    }

    return json(res, 404, { error: 'not found' });
  } catch (err) {
    return json(res, 500, { error: String(err && err.message ? err.message : err) });
  }
});

server.listen(PORT, () => {
  console.log(`api listening on :${PORT}, db ${DB_PATH}`);
});
