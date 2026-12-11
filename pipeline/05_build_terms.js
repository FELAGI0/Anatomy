// Build data/terms.json from every CSV in data/terms/.
// CSV format (semicolon separated, header required):
//   concept;latin;ru;ta2;source;reviewed
// "concept" must match the Z-Anatomy English term (without side suffix).
const fs = require('fs');
const path = require('path');

const DIR = 'D:/Anatomi/data/terms';
const OUT = 'D:/Anatomi/data/terms.json';

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  if (!lines.length) return [];
  const header = lines[0].split(';').map((h) => h.trim().toLowerCase());
  const idx = (name) => header.indexOf(name);
  const rows = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(';').map((c) => c.trim());
    const get = (n) => (idx(n) >= 0 ? cells[idx(n)] ?? '' : '');
    const concept = get('concept');
    if (!concept) continue;
    rows.push({
      concept,
      latin: get('latin'),
      ru: get('ru'),
      ta2: get('ta2'),
      source: get('source'),
      reviewed: (get('reviewed') || '').toLowerCase() === 'true',
    });
  }
  return rows;
}

const terms = {};
let files = 0;
let rows = 0;
const conflicts = [];

if (fs.existsSync(DIR)) {
  for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.csv') && !f.startsWith('_'))) {
    files++;
    const parsed = parseCsv(fs.readFileSync(path.join(DIR, f), 'utf8'));
    for (const r of parsed) {
      rows++;
      const prev = terms[r.concept];
      const clashLatin = prev?.latin && r.latin && prev.latin !== r.latin;
      const clashRu = prev?.ru && r.ru && prev.ru !== r.ru;
      if (clashLatin || clashRu) {
        conflicts.push(`${r.concept}: "${prev.ru}" vs "${r.ru}" (${f})`);
        continue;
      }
      terms[r.concept] = {
        latin: r.latin || prev?.latin,
        ru: r.ru || prev?.ru,
        ta2: r.ta2 || prev?.ta2,
        source: r.source || prev?.source,
        reviewed: r.reviewed || prev?.reviewed || false,
      };
    }
  }
}

fs.writeFileSync(OUT, JSON.stringify(terms, null, 0));
console.log(`files=${files} rows=${rows} unique=${Object.keys(terms).length}`);
console.log(`reviewed=${Object.values(terms).filter((t) => t.reviewed).length}`);
if (conflicts.length) {
  console.log(`conflicts=${conflicts.length}`);
  conflicts.slice(0, 10).forEach((c) => console.log('  ' + c));
}
