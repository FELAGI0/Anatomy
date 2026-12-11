// Look for likely typos in the atlas-derived Latin by matching it against TA2 spellings.
// Read-only: prints candidates, changes nothing.
const fs = require('fs');
const path = require('path');

const ROOT = 'D:/Anatomi';
const TA2_CSV = path.join(ROOT, '_assets/terms/ta2_terms.csv');

const base = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\b(musculus|musculi|musculorum)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let cur = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}

function splitCsvLine(line) {
  const out = [];
  let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const ta2 = [];
for (const line of fs.readFileSync(TA2_CSV, 'utf8').trim().split(/\r?\n/).slice(1)) {
  const c = splitCsvLine(line);
  const latin = (c[11] || '').replace(/[♂♀]/g, '').replace(/^\((.*)\)$/g, '$1').trim();
  if (latin) ta2.push({ latin, norm: base(latin) });
}

const terms = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/terms.json'), 'utf8'));
const candidates = [];
for (const [concept, t] of Object.entries(terms)) {
  if (!t.latin) continue;
  if ((t.source || '').includes('ta2')) continue; // already confirmed by TA2
  const a = base(t.latin);
  if (!a) continue;
  let best = null;
  let bestD = Infinity;
  for (const cand of ta2) {
    if (cand.norm.split(' ').length !== a.split(' ').length) continue;
    if (cand.norm.split(' ')[0] !== a.split(' ')[0]) continue;
    const d = levenshtein(a, cand.norm);
    if (d < bestD) { bestD = d; best = cand; }
  }
  if (best && bestD > 0 && bestD <= 2) candidates.push({ concept, from: t.latin, to: best.latin, d: bestD });
}

console.log('кандидатов на исправление:', candidates.length);
candidates.slice(0, 25).forEach((c) => console.log(`  [${c.d}] ${c.from}  ->  ${c.to}`));
fs.writeFileSync(path.join(ROOT, 'data/review/latin_typos.json'), JSON.stringify(candidates, null, 1));
