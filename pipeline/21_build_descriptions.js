// Build data/descriptions.json from every CSV in data/descriptions/.
// CSV format (semicolon separated, header required):
//   concept;summary_ru;source;reviewed
// A row may also target a system: concept = "system:skeleton".
const fs = require('fs');
const path = require('path');

const DIR = 'D:/Anatomi/data/descriptions';
const OUT = 'D:/Anatomi/data/descriptions.json';

const map = {};
let files = 0;
let rows = 0;
const skipped = [];

if (fs.existsSync(DIR)) {
  for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.csv'))) {
    files++;
    const text = fs.readFileSync(path.join(DIR, file), 'utf8').replace(/^\uFEFF/, '');
    const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
    if (!lines.length) continue;
    // '|' is the preferred separator: summaries contain commas and semicolons
    const sep = lines[0].includes('|') ? '|' : ';';
    const header = lines[0].split(sep).map((h) => h.trim().toLowerCase());
    const idx = (n) => header.indexOf(n);

    for (const line of lines.slice(1)) {
      const cells = line.split(sep).map((c) => c.trim());
      const get = (n) => (idx(n) >= 0 ? cells[idx(n)] ?? '' : '');
      const concept = get('concept');
      const summary = get('summary_ru') || get('summary');
      if (!concept || !summary) continue;
      if (summary.includes('<') || summary.includes('>')) {
        skipped.push(`${concept}: html-теги`);
        continue;
      }
      rows++;
      map[concept] = {
        summary,
        source: get('source') || 'draft',
        reviewed: (get('reviewed') || '').toLowerCase() === 'true',
      };
    }
  }
}

fs.writeFileSync(OUT, JSON.stringify(map, null, 0));
console.log(`файлов: ${files}, строк: ${rows}, описаний: ${Object.keys(map).length}`);
if (skipped.length) {
  console.log(`пропущено: ${skipped.length}`);
  skipped.slice(0, 5).forEach((s) => console.log('  ', s));
}
