// One-off: the description CSVs used ';' both as a separator and inside the text,
// so summaries were truncated. Rewrite them with '|' as the separator.
const fs = require('fs');
const path = require('path');

const DIR = 'D:/Anatomi/data/descriptions';

for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.csv'))) {
  const full = path.join(DIR, file);
  const lines = fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) continue;
  const header = lines[0].split(';');
  const out = ['concept|summary_ru|source|reviewed'];
  let fixed = 0;

  for (const line of lines.slice(1)) {
    const cells = line.split(';');
    if (cells.length < 4) continue;
    const concept = cells[0];
    const reviewed = cells[cells.length - 1];
    const source = cells[cells.length - 2];
    const summary = cells.slice(1, cells.length - 2).join(';').trim();
    if (cells.length > 4) fixed++;
    out.push(`${concept}|${summary}|${source}|${reviewed}`);
  }

  fs.writeFileSync(full, out.join('\n') + '\n', 'utf8');
  console.log(`${file}: строк ${lines.length - 1}, склеено обратно ${fixed}`);
}
