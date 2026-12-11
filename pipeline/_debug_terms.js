// Debug why specific concepts do not resolve, and how many Russian labels we can still gain.
const fs = require('fs');
const path = require('path');

const ROOT = 'D:/Anatomi';
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['"`\u2018\u2019\u201c\u201d*]/g, '')
    .replace(/[^a-zа-яё0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const normEn = (s) =>
  norm(s)
    .replace(/\b(\d+(?:st|nd|rd|th)|2d|3d)\b/g, (m) =>
      ({ '1st': 'first', '2d': 'second', '2nd': 'second', '3d': 'third', '3rd': 'third', '4th': 'fourth', '5th': 'fifth', '6th': 'sixth', '7th': 'seventh', '8th': 'eighth', '9th': 'ninth', '10th': 'tenth', '11th': 'eleventh', '12th': 'twelfth' }[m] || m),
    )
    .replace(/\b(muscles?|bones?|nerves?|ligaments?)\b/g, ' ')
    .replace(/\b(of the|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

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

const lex = JSON.parse(fs.readFileSync(path.join(ROOT, '_assets/terms/zanatomy_terms.json'), 'utf8'));
const lexExact = new Map();
for (const r of lex) if (r.en && r.la) lexExact.set(normEn(r.en), r.la);

const wd = fs.readFileSync(path.join(ROOT, '_assets/terms/wikidata_ta98_labels.csv'), 'utf8').trim().split(/\r?\n/).slice(1);
const ruByEn = new Map();
for (const line of wd) {
  const c = splitCsvLine(line);
  if (c[3] && c[4]) ruByEn.set(normEn(c[3]), c[4]);
}

const ta2 = fs.readFileSync(path.join(ROOT, '_assets/terms/ta2_terms.csv'), 'utf8').trim().split(/\r?\n/).slice(1);
const ta2ByEn = new Map();
for (const line of ta2) {
  const c = splitCsvLine(line);
  for (const en of [c[13], c[14]]) {
    const k = normEn(en || '');
    if (k && !ta2ByEn.has(k)) ta2ByEn.set(k, { latin: c[11], en });
  }
}

const concepts = new Set();
for (const f of fs.readdirSync(path.join(ROOT, 'data/systems'))) {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/systems', f), 'utf8'));
  for (const i of m.instances) concepts.add(i.concept ?? i.name);
}

const probes = [
  'Intercostal arteries', 'Intercostal veins', 'coronary artery', 'testicular vein',
  'medial segment of liver', 'ascending lumbal vein', 'Internal intercosatlis muscles',
];
for (const p of probes) {
  const k = normEn(p);
  console.log('\nPROBE', JSON.stringify(p), '->', JSON.stringify(k));
  console.log('  lex:', lexExact.get(k) || lexExact.get(k.replace(/\barteries\b/, 'artery')) || '—');
  console.log('  ta2:', ta2ByEn.get(k)?.latin || '—');
  console.log('  ru by en:', ruByEn.get(k) || '—');
}

// how many concepts can gain Russian through the English label alone
let gain = 0;
let noLatin = 0;
const samples = [];
for (const c of concepts) {
  const k = normEn(c);
  const hasRu = ruByEn.get(k);
  if (hasRu) gain++;
  if (!lexExact.has(k) && !ta2ByEn.has(k)) {
    noLatin++;
    if (samples.length < 10) samples.push(c);
  }
}
console.log('\nconcepts', concepts.size, 'with russian by english', gain, 'without latin', noLatin);
console.log('unmatched samples:', samples.join(' | '));
