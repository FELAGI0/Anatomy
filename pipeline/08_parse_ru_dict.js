// Parse Russian-Latin glossaries from the downloaded teaching PDFs into a
// latin -> russian map. Output: data/terms/_ru_dict.csv
const fs = require('fs');
const path = require('path');

const SRC = 'D:/Anatomi/_assets/terms/_ru_src';
const OUT = 'D:/Anatomi/data/terms/_ru_dict.csv';

const files = ['nsmu_latin2.txt', 'usma_ru_lat_dict.txt'];

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zа-яё ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const pairs = new Map();
let scanned = 0;

for (const f of files) {
  const p = path.join(SRC, f);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, 'utf8');
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    scanned++;
    // "Русский термин - latin term"  (also en dash / em dash / colon)
    const m = line.match(/^([А-ЯЁA-Zа-яё][^\-–—:]{2,90}?)\s*[-–—:]\s*([a-zA-Z][a-zA-Z .()0-9]{2,80})$/);
    if (!m) continue;
    const ru = m[1].trim();
    const la = m[2].trim().replace(/\.$/, '');
    if (!/[а-яё]/i.test(ru)) continue;      // russian side must contain cyrillic
    if (!/[a-z]/i.test(la)) continue;
    if (/^(рис|табл|см|стр)/i.test(ru)) continue;
    const key = norm(la);
    if (!key || key.length < 3) continue;
    if (!pairs.has(key)) pairs.set(key, { ru, la });
  }
}

const lines = ['latin_norm;latin;ru'];
for (const [k, v] of pairs) lines.push(`${k};${v.la};${v.ru}`);
fs.mkdirSync('D:/Anatomi/data/terms', { recursive: true });
fs.writeFileSync(OUT, lines.join('\n') + '\n', 'utf8');

console.log('scanned lines', scanned);
console.log('parsed pairs', pairs.size);
[...pairs.values()].slice(0, 8).forEach((v) => console.log('  ', v.la, '=>', v.ru));
