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

function cleanTa2Latin(s) {
  return String(s || '')
    .replace(/[♂♀→←]/g, '')
    .replace(/^\((.*)\)$/g, '$1') // TA2 marks some preferred terms with parentheses
    .replace(/\s+/g, ' ')
    .trim();
}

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

// ---------- TA2 table (latin -> id) and (english -> {latin,id})
const ta2ByLatin = new Map();
const ta2ByEn = new Map();
if (fs.existsSync(TA2_CSV)) {
  const lines = fs.readFileSync(TA2_CSV, 'utf8').trim().split(/\r?\n/).slice(1);
  for (const line of lines) {
    const c = splitCsvLine(line);
    const id = c[0];
    const latin = cleanTa2Latin(c[11]);
    if (!latin) continue;
    const entry = { id, latin: titleLatin(latin) };
    ta2ByLatin.set(normLa(latin), entry);
    for (const en of [c[13], c[14], ...(c[15] || '').split(';')]) {
      const k = normEn(en || '');
      if (k && !ta2ByEn.has(k)) ta2ByEn.set(k, entry);
    }
  }
}
console.log('ta2 terms', ta2ByLatin.size, '/ english', ta2ByEn.size);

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

// ---------- russian dictionaries parsed from teaching material
// every file has the shape: latin_norm;latin;ru[;source]
function loadRuGlossary(file) {
  const map = new Map();
  if (!fs.existsSync(file)) return map;
  const lines = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1);
  for (const line of lines) {
    const c = line.split(';');
    const latin = c[1];
    const ru = c[2];
    if (!latin || !ru) continue;
    const key = normLa(latin);
    if (key && !map.has(key)) map.set(key, ru.trim());
  }
  return map;
}

const ruDict = loadRuGlossary(path.join(ROOT, 'data/terms/_ru_dict.csv'));
const ruVgmu = loadRuGlossary(path.join(ROOT, 'data/terms/_vgmu.csv'));
const ruKbsu = loadRuGlossary(path.join(ROOT, 'data/terms/_kbsu.csv'));
const ruAngio = loadRuGlossary(path.join(ROOT, 'data/terms/_vgmu_angio.csv'));
console.log('russian dictionaries: dict', ruDict.size, 'vgmu', ruVgmu.size, 'kbsu', ruKbsu.size, 'angio', ruAngio.size);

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

// qualifiers that Z-Anatomy adds to muscle parts but TA2 does not use as a head term
const QUALIFIER_PREFIXES = [
  'long head of ', 'short head of ', 'medial head of ', 'lateral head of ',
  'transverse head of ', 'oblique head of ', 'scapular part of ', 'clavicular part of ',
  'humeral part of ', 'sternal part of ', 'costal part of ', 'vertebral part of ',
  'superficial part of ', 'deep part of ', 'ascending part of ', 'descending part of ',
  'transverse part of ', 'oblique part of ', 'anterior part of ', 'posterior part of ',
  'medial part of ', 'lateral part of ', 'inferior part of ', 'superior part of ',
];

function stripQualifiers(k) {
  let t = k;
  for (const p of QUALIFIER_PREFIXES) {
    if (t.startsWith(p)) { t = t.slice(p.length); break; }
  }
  return t.trim();
}

const PLURALS = [
  ['arteries', 'artery'], ['veins', 'vein'], ['nerves', 'nerve'], ['muscles', 'muscle'],
  ['ligaments', 'ligament'], ['bones', 'bone'], ['branches', 'branch'], ['rami', 'ramus'],
  ['ganglia', 'ganglion'], ['cartilages', 'cartilage'], ['glands', 'gland'], ['nuclei', 'nucleus'],
];

function singularVariants(k) {
  const out = [];
  for (const [pl, sg] of PLURALS) {
    if (new RegExp(`\\b${pl}\\b`).test(k)) out.push(k.replace(new RegExp(`\\b${pl}\\b`, 'g'), sg));
  }
  return out;
}

const HOW = {};

function resolveLatin(concept) {
  const raw = normEn(concept);
  if (!raw) return null;
  const variants = new Set([raw]);
  const dash = raw.split(' - ').shift();
  if (dash && dash !== raw) variants.add(dash.trim());
  const base = raw.split(/[-–—]/).shift();
  if (base && base !== raw) variants.add(base.trim());
  for (const v of [...variants]) {
    const stripped = stripQualifiers(v);
    if (stripped && stripped !== v) variants.add(stripped);
  }
  for (const v of [...variants]) for (const sv of singularVariants(v)) variants.add(sv);

  // 1. exact match. TA2 spelling wins, but only when it is clearly the same term:
  // otherwise a weird concept name ("...-Humeral insertion") attaches to an unrelated
  // TA2 entry just because the english matched loosely.
  for (const v of variants) {
    const lex = lexExact.get(v);
    const ta2 = ta2ByEn.get(v);
    if (ta2 && lex) {
      const a = normLa(lex);
      const b = normLa(ta2.latin);
      // "Musculus corrugator supercilii" vs "Corrugator supercilii": keep the fuller atlas form
      if (/^musculus\s/i.test(lex) && !/^musculus\s/i.test(ta2.latin)) {
        return { latin: lex, how: 'lex-exact' };
      }
      const sameHead = a.split(' ')[0] === b.split(' ')[0];
      if (sameHead && levenshtein(a, b) <= 5) return { latin: ta2.latin, id: ta2.id, how: 'ta2-fix' };
      return { latin: lex, how: 'lex-exact' };
    }
    if (ta2) return { latin: ta2.latin, id: ta2.id, how: 'ta2-exact' };
    if (lex) return { latin: lex, how: 'lex-exact' };
  }

  // 2. small edit distance against the lexicon
  for (const v of variants) {
    if (v.length < 4) continue;
    let best = null;
    let bestD = Infinity;
    for (const key of lexKeys) {
      if (Math.abs(key.length - v.length) > 3) continue;
      const d = levenshtein(v, key);
      if (d < bestD) { bestD = d; best = key; }
      if (d === 1) break;
    }
    if (best && bestD <= 2) return { latin: lexExact.get(best), how: 'lex-fuzzy' };
  }

  // 3. token subset against the lexicon
  for (const v of variants) {
    const kt = new Set(v.split(' ').filter(Boolean));
    if (!kt.size) continue;
    let bestScore = 0;
    let bestKey = null;
    for (const key of lexKeys) {
      const lt = key.split(' ').filter(Boolean);
      let inter = 0;
      for (const t of lt) if (kt.has(t)) inter++;
      const jacc = inter / (kt.size + lt.size - inter);
      if (jacc > bestScore) { bestScore = jacc; bestKey = key; }
    }
    if (bestKey && bestScore >= 0.8) return { latin: lexExact.get(bestKey), how: 'lex-subset' };
  }

  return null;
}

const ROMAN = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V' };

// Safe compositional names: the term is a standard base plus a spine level or a digit.
function composeRussian(concept) {
  const disc = concept.match(/^Intervertebral disc\s+(.+)$/i);
  if (disc) return `Межпозвоночный диск ${disc[1]}`;

  const vert = concept.match(/^(C|T|L)(\d+)$/);
  if (vert) {
    const map = { C: 'Шейный позвонок', T: 'Грудной позвонок', L: 'Поясничный позвонок' };
    return `${map[vert[1]]} ${vert[2]}`;
  }

  const phalanx = concept.match(/^(Proximal|Middle|Distal) phalanx of (\d+)(?:st|nd|rd|th|d)? finger( of foot)?$/i);
  if (phalanx) {
    const part = { proximal: 'Проксимальная', middle: 'Средняя', distal: 'Дистальная' }[phalanx[1].toLowerCase()];
    const digit = ROMAN[Number(phalanx[2])];
    const where = phalanx[3] ? 'стопы' : 'кисти';
    if (part && digit) return `${part} фаланга ${digit} пальца ${where}`;
  }

  if (/^Sesamoid bones of foot$/i.test(concept)) return 'Сесамовидные кости стопы';
  if (/^Sesamoid bones of hand$/i.test(concept)) return 'Сесамовидные кости кисти';

  return '';
}

const rows = [];
let latinLex = 0;
let withTa2 = 0;
let ruSeed = 0;
let ruWiki = 0;
let ruDictHit = 0;
let ruVgmuHit = 0;
let ruKbsuHit = 0;
let composedRu = 0;
let insertionComposed = 0;

// "Abductor hallucis on medial process of calcaneal tuberosity" and
// "Deltoid muscle-Humeral insertion" both describe a muscle attachment.
function musclePartFor(concept) {
  const m1 = concept.match(/^(.+?)\s+on\s+/i);
  if (m1) return m1[1].trim();
  const m2 = concept.match(/^(.+?)[-–—]/);
  if (m2 && /insertion|origin|attachement/i.test(concept)) return m2[1].trim();
  return null;
}

for (const [concept, info] of [...concepts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  const s = seed.get(concept);
  let latin = '';
  let ta2id = '';
  const hit = resolveLatin(concept);
  if (hit) {
    latin = titleLatin(hit.latin);
    ta2id = hit.id || '';
    HOW[hit.how] = (HOW[hit.how] || 0) + 1;
  }
  if (!latin && s?.latin) latin = s.latin;

  if (latin && !ta2id) {
    const byLatin = ta2ByLatin.get(normLa(latin));
    if (byLatin) { ta2id = byLatin.id; withTa2++; }
  } else if (ta2id) {
    withTa2++;
  }

  let ru = '';
  let ruSrc = '';
  if (s?.ru) { ru = s.ru; ruSeed++; ruSrc = 'seed'; }
  else if (latin) {
    const key = normLa(latin);
    ru = ruVgmu.get(key) || ruAngio.get(key) || ruKbsu.get(key) || ruDict.get(key) || ruByLatin.get(key) || ruByEn.get(normEn(concept)) || '';
    if (ru) {
      if (ruVgmu.has(key)) { ruVgmuHit++; ruSrc = 'vgmu'; }
      else if (ruAngio.has(key)) { ruVgmuHit++; ruSrc = 'vgmu'; }
      else if (ruKbsu.has(key)) { ruKbsuHit++; ruSrc = 'glossary'; }
      else if (ruDict.has(key)) { ruDictHit++; ruSrc = 'dictionary'; }
      else { ruWiki++; ruSrc = 'wikidata'; }
    }
  }

  // muscle attachment patches: name them after the muscle they belong to
  if (!latin || !ru) {
    const mp = musclePartFor(concept);
    if (mp) {
      const sub = resolveLatin(mp);
      if (sub?.latin) {
        if (!latin) latin = titleLatin(sub.latin);
        const subRu = seed.get(mp)?.ru || ruDict.get(normLa(sub.latin)) || ruByLatin.get(normLa(sub.latin)) || ruByEn.get(normEn(mp)) || '';
        if (!ru && subRu) { ru = `Прикрепление: ${subRu.charAt(0).toLowerCase()}${subRu.slice(1)}`; insertionComposed++; }
      }
    }
  }

  if (!ru) {
    const composed = composeRussian(concept);
    if (composed) { ru = composed; composedRu++; ruSrc = 'composed'; }
  }

  if (ru) ru = ru.charAt(0).toUpperCase() + ru.slice(1);

  const sourceParts = [];
  if (latin) sourceParts.push(ta2id ? 'ta2' : 'za-lexicon');
  if (ruSrc) sourceParts.push(ruSrc);

  rows.push({ concept, latin, ru, ta2: ta2id, tris: info.tris, source: sourceParts.join('+') || 'none' });
}

const lines = ['concept;latin;ru;ta2;source;reviewed'];
for (const r of rows) lines.push(`${r.concept};${r.latin};${r.ru};${r.ta2};${r.source};false`);
fs.writeFileSync(OUT, lines.join('\n') + '\n', 'utf8');

const pct = (a, b) => `${((a / b) * 100).toFixed(1)}%`;
const withLatin = rows.filter((r) => r.latin).length;
const withRu = rows.filter((r) => r.ru).length;
console.log(`\nconcepts ${rows.length}`);
console.log(`latin   ${withLatin} (${pct(withLatin, rows.length)})`);
console.log(`ta2 id  ${withTa2} (${pct(withTa2, rows.length)})`);
console.log(`russian ${withRu} (${pct(withRu, rows.length)}) — seed ${ruSeed}, dictionary ${ruDictHit}, wikidata ${ruWiki}`);
console.log(`wrote ${OUT}`);
console.log('match strategies', HOW);

const missing = rows.filter((r) => !r.latin).sort((a, b) => b.tris - a.tris);
console.log(`\nno latin: ${missing.length}; biggest:`);
missing.slice(0, 10).forEach((m) => console.log(`  ${String(m.tris).padStart(7)} tris  ${m.concept}`));
