// Experiment: how much more Russian can be matched from Wikidata without inventing
// anything — only by matching names more tolerantly. Prints samples for eyeballing.
const fs = require('fs');
const path = require('path');

const ROOT = 'D:/Anatomi';
const TERMS = path.join(ROOT, 'data/terms.json');
const WIKIDATA = path.join(ROOT, '_assets/terms/wikidata_ta98_labels.csv');
const SYSTEMS = path.join(ROOT, 'data/systems');

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['"`\u2018\u2019\u201c\u201d*]/g, '')
    .replace(/[^a-zа-яё0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const STOP = new Set(['of', 'the', 'and', 'part', 'muscle', 'muscles', 'bone', 'bones', 'nerve', 'nerves', 'artery', 'vein', 'ligament', 'left', 'right', 'superior', 'inferior', 'anterior', 'posterior', 'medial', 'lateral', 'deep', 'superficial', 'long', 'short']);

function tokens(s) {
  return norm(s).split(' ').filter((t) => t && !STOP.has(t));
}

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

const wd = fs.readFileSync(WIKIDATA, 'utf8').trim().split(/\r?\n/).slice(1);
const ruByEn = new Map();
for (const line of wd) {
  const c = splitCsvLine(line);
  if (c[3] && c[4]) ruByEn.set(norm(c[3]), c[4]);
}
const wdKeys = [...ruByEn.keys()].map((k) => ({ key: k, tokens: tokens(k) }));
console.log('wikidata english keys', ruByEn.size);

const terms = JSON.parse(fs.readFileSync(TERMS, 'utf8'));
const concepts = new Set();
for (const f of fs.readdirSync(SYSTEMS).filter((x) => x.endsWith('.json'))) {
  const meta = JSON.parse(fs.readFileSync(path.join(SYSTEMS, f), 'utf8'));
  for (const inst of meta.instances) concepts.add(inst.concept ?? inst.name);
}

const missing = [...concepts].filter((c) => !terms[c]?.ru);
console.log('concepts without russian', missing.length);

let exact = 0, fuzzy = 0, subset = 0, ambiguous = 0;
const samples = [];

for (const concept of missing) {
  const k = norm(concept);
  if (ruByEn.has(k)) { exact++; continue; }

  const ct = tokens(concept);
  if (ct.length < 2) continue;

  // edit distance on the normalized string
  let bestD = Infinity;
  let bestRu = null;
  let ties = 0;
  for (const cand of wdKeys) {
    if (Math.abs(cand.key.length - k.length) > 5) continue;
    const d = levenshtein(k, cand.key);
    if (d < bestD) { bestD = d; bestRu = ruByEn.get(cand.key); ties = 1; }
    else if (d === bestD) ties++;
  }
  if (bestRu && bestD <= 2 && ties === 1) {
    fuzzy++;
    if (samples.length < 12) samples.push([concept, bestRu, `edit ${bestD}`]);
    continue;
  }

  // token containment: every concept token appears in the candidate
  let found = null;
  let count = 0;
  for (const cand of wdKeys) {
    if (cand.tokens.length !== ct.length) continue;
    let inter = 0;
    for (const t of ct) if (cand.tokens.includes(t)) inter++;
    if (inter === ct.length) { found = ruByEn.get(cand.key); count++; }
  }
  if (found && count === 1) {
    subset++;
    if (samples.length < 24) samples.push([concept, found, 'tokens']);
  } else if (count > 1) ambiguous++;
}

console.log({ exact, fuzzy, subset, ambiguous });
console.log('\nsamples:');
samples.forEach(([c, ru, how]) => console.log(`  [${how}] ${c}  ->  ${ru}`));
