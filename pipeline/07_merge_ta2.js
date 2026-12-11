// Merge three layers into one terminology table for the model:
//   1. Latin  — Z-Anatomy's own lexicon (en->la for every name it ships),
//               with fuzzy matching because the model's names drift from the lexicon
//               ("6th rib" vs "Sixth rib", "Bracioradialis", stray apostrophes).
//   2. TA2 id — matched by normalized Latin against the parsed FIPAT TA2 table.
//   3. Russian — hand-written draft first, then Wikidata labels matched by Latin or English.
// Output: data/terms/ta2_auto.csv  (concept;latin;ru;ta2;source;reviewed)
const fs = require('fs');
const path = require('path');

const ROOT = 'D:/Anatomi';
const LEXICON = path.join(ROOT, '_assets/terms/zanatomy_terms.json');
const TA2_CSV = path.join(ROOT, '_assets/terms/ta2_terms.csv');
const WIKIDATA = path.join(ROOT, '_assets/terms/wikidata_ta98_labels.csv');
const SEED = path.join(ROOT, 'data/terms/_seed.csv');
const SYSTEMS = path.join(ROOT, 'data/systems');
const OUT = path.join(ROOT, 'data/terms/ta2_auto.csv');

const ORDINALS = {
  '1st': 'first', '2d': 'second', '2nd': 'second', '3d': 'third', '3rd': 'third',
  '4th': 'fourth', '5th': 'fifth', '6th': 'sixth', '7th': 'seventh', '8th': 'eighth',
  '9th': 'ninth', '10th': 'tenth', '11th': 'eleventh', '12th': 'twelfth',
};

function base(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['"`\u2018\u2019\u201c\u201d*]/g, '')
    .replace(/[^a-zа-яё0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normEn(s) {
  let t = base(s);
  t = t.replace(/\b(\d+(?:st|nd|rd|th)|2d|3d)\b/g, (m) => ORDINALS[m] || m);
  t = t.replace(/\b(muscles?|bones?|nerves?|ligaments?)\b/g, ' ');
  t = t.replace(/\b(of the|the)\b/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

const normLa = (s) =>
  base(s)
    .replace(/\b(musculus|musculi|musculorum)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const titleLatin = (s) => {
  const t = String(s || '').trim();
  if (!t) return '';
  if (t === t.toUpperCase()) return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array(n + 1);
  let cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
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
  let cur = '';
  let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

// ---------- lexicon
const lexExact = new Map();
const lexKeys = [];
if (fs.existsSync(LEXICON)) {
  const lex = JSON.parse(fs.readFileSync(LEXICON, 'utf8'));
  for (const row of lex) {
    if (!row.en || !row.la) continue;
    const k = normEn(row.en);
    if (!k) continue;
    if (!lexExact.has(k)) { lexExact.set(k, row.la); lexKeys.push(k); }
  }
}
console.log('lexicon keys', lexExact.size);

// ---------- TA2 table (latin -> id)
const ta2ByLatin = new Map();
if (fs.existsSync(TA2_CSV)) {
  const lines = fs.readFileSync(TA2_CSV, 'utf8').trim().split(/\r?\n/).slice(1);
  for (const line of lines) {
    const c = splitCsvLine(line);
    const id = c[0];
    const latin = c[11];
    if (!latin) continue;
    ta2ByLatin.set(normLa(latin), { id, latin: titleLatin(latin) });
  }
}
console.log('ta2 terms', ta2ByLatin.size);

// ---------- russian (wikidata, by latin and by english)
const ruByLatin = new Map();
const ruByEn = new Map();
if (fs.existsSync(WIKIDATA)) {
  const lines = fs.readFileSync(WIKIDATA, 'utf8').trim().split(/\r?\n/).slice(1);
  for (const line of lines) {
    const c = splitCsvLine(line);
    const latin = c[2];
    const en = c[3];
    const ru = c[4];
    if (!ru) continue;
    if (latin) ruByLatin.set(normLa(latin), ru);
    if (en) ruByEn.set(normEn(en), ru);
  }
}
console.log('wikidata russian', ruByLatin.size, '/', ruByEn.size);

// ---------- russian dictionary parsed from teaching glossaries
const ruDict = new Map();
const RU_DICT = path.join(ROOT, 'data/terms/_ru_dict.csv');
if (fs.existsSync(RU_DICT)) {
  const lines = fs.readFileSync(RU_DICT, 'utf8').trim().split(/\r?\n/).slice(1);
  for (const line of lines) {
    const c = line.split(';');
    if (c[0] && c[2]) ruDict.set(c[0].trim(), c[2].trim());
  }
}
console.log('russian dictionary', ruDict.size);

// ---------- hand written drafts
const seed = new Map();
if (fs.existsSync(SEED)) {
  const lines = fs.readFileSync(SEED, 'utf8').trim().split(/\r?\n/).slice(1);
  for (const line of lines) {
    const c = line.split(';').map((s) => s.trim());
    if (c[0]) seed.set(c[0], { latin: c[1], ru: c[2] });
  }
}
console.log('seed rows', seed.size);

// ---------- model concepts
const concepts = new Map();
for (const f of fs.readdirSync(SYSTEMS).filter((f) => f.endsWith('.json'))) {
  const meta = JSON.parse(fs.readFileSync(path.join(SYSTEMS, f), 'utf8'));
  for (const inst of meta.instances) {
    const c = inst.concept ?? inst.name;
    const e = concepts.get(c) || { tris: 0 };
    e.tris += inst.srcTris;
    concepts.set(c, e);
  }
}
console.log('concepts in model', concepts.size);

function matchLexicon(concept) {
  const k = normEn(concept);
  if (!k) return null;
  if (lexExact.has(k)) return lexExact.get(k);

  // fuzzy over lexicon keys
  let best = null;
  let bestD = Infinity;
  for (const key of lexKeys) {
    if (Math.abs(key.length - k.length) > 6) continue;
    const d = levenshtein(k, key);
    if (d < bestD) { bestD = d; best = key; }
    if (d === 1) break;
  }
  if (best && bestD <= 2) return lexExact.get(best);

  // token-subset: "scapular part of deltoid" should find "deltoid"
  const kt = new Set(k.split(' ').filter(Boolean));
  let bestScore = 0;
  let bestKey = null;
  for (const key of lexKeys) {
    const lt = key.split(' ').filter(Boolean);
    if (lt.length < 1) continue;
    let inter = 0;
    for (const t of lt) if (kt.has(t)) inter++;
    const jacc = inter / (kt.size + lt.size - inter);
    if (jacc > bestScore) { bestScore = jacc; bestKey = key; }
  }
  if (bestKey && bestScore >= 0.72) return lexExact.get(bestKey);
  return null;
}

const rows = [];
let latinLex = 0;
let withTa2 = 0;
let ruSeed = 0;
let ruWiki = 0;
let ruDictHit = 0;

for (const [concept, info] of [...concepts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  const s = seed.get(concept);
  let latin = '';
  const lx = matchLexicon(concept);
  if (lx) { latin = titleLatin(lx); latinLex++; }
  if (!latin && s?.latin) latin = s.latin;

  let ta2id = '';
  if (latin) {
    const hit = ta2ByLatin.get(normLa(latin));
    if (hit) { ta2id = hit.id; withTa2++; }
  }

  let ru = '';
  if (s?.ru) { ru = s.ru; ruSeed++; }
  else if (latin) {
    ru = ruDict.get(normLa(latin)) || ruByLatin.get(normLa(latin)) || ruByEn.get(normEn(concept)) || '';
    if (ru) {
      if (ruDict.has(normLa(latin))) ruDictHit++;
      else ruWiki++;
    }
  }

  rows.push({ concept, latin, ru, ta2: ta2id, tris: info.tris });
}

const lines = ['concept;latin;ru;ta2;source;reviewed'];
for (const r of rows) lines.push(`${r.concept};${r.latin};${r.ru};${r.ta2};auto;false`);
fs.writeFileSync(OUT, lines.join('\n') + '\n', 'utf8');

const pct = (a, b) => `${((a / b) * 100).toFixed(1)}%`;
const withLatin = rows.filter((r) => r.latin).length;
const withRu = rows.filter((r) => r.ru).length;
console.log(`\nconcepts ${rows.length}`);
console.log(`latin   ${withLatin} (${pct(withLatin, rows.length)})`);
console.log(`ta2 id  ${withTa2} (${pct(withTa2, rows.length)})`);
console.log(`russian ${withRu} (${pct(withRu, rows.length)}) — seed ${ruSeed}, dictionary ${ruDictHit}, wikidata ${ruWiki}`);
console.log(`wrote ${OUT}`);

const missing = rows.filter((r) => !r.latin).sort((a, b) => b.tris - a.tris);
console.log(`\nno latin: ${missing.length}; biggest:`);
missing.slice(0, 10).forEach((m) => console.log(`  ${String(m.tris).padStart(7)} tris  ${m.concept}`));
