// Parse the term lists inside the VGMU (Burdenko) department guidelines.
// Formats seen in the wild:
//   "7. Твёрдое небо Palatum durum"
//   "9 Грудина Sternum"          (no dot)
//   "1. ПОЗВОНОК VERTEBRA"        (all caps)
//   wrapped latin on the next line
// Output: data/terms/_vgmu.csv  (latin_norm;latin;ru;source)
const fs = require('fs');
const path = require('path');

const DIR = 'D:/Anatomi/_assets/terms/_vrn_txt';
const OUT = 'D:/Anatomi/data/terms/_vgmu.csv';

const CYR = /[А-Яа-яЁё]/;
const LAT = /[A-Za-z]/;

const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function clean(s) {
  return s.replace(/\s+/g, ' ').replace(/[«»"]/g, '').replace(/[.;:,]+$/, '').trim();
}

const NUM = /^(\d{1,3})\s*[.)]?\s+(.+)$/;
const SPLIT = /^(.*[А-Яа-яЁё][.)]?)\s+([A-Za-z][A-Za-z\-. ]*)$/;

const pairs = new Map();
let candidates = 0;
let parsed = 0;
const perFile = [];

if (fs.existsSync(DIR)) {
  for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.txt'))) {
    const raw = fs.readFileSync(path.join(DIR, file), 'utf8').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim());
    let local = 0;
    for (let i = 0; i < raw.length; i++) {
      const line = raw[i];
      const m = line.match(NUM);
      if (!m) continue;
      candidates++;
      let body = m[2];

      // join a wrapped latin continuation
      const next = raw[i + 1] || '';
      if (/^[a-z][a-z\-. ]{2,40}$/.test(next)) {
        const joined = body + ' ' + next;
        if (SPLIT.test(joined)) body = joined;
      }

      const parts = body.match(SPLIT);
      if (!parts) continue;
      const ru = clean(parts[1]);
      const la = clean(parts[2]);
      if (!CYR.test(ru) || !LAT.test(la) || CYR.test(la)) continue;
      if (ru.replace(/[^А-Яа-яЁё]/g, '').length < 3) continue;
      if (la.replace(/[^A-Za-z]/g, '').length < 3) continue;
      if (/^(см|рис|табл|стр)/i.test(ru)) continue;
      if (la.split(' ').length > 6) continue;

      const key = norm(la);
      if (!key || key.length < 4) continue;

      parsed++;
      local++;
      const prev = pairs.get(key);
      if (!prev || ru.length > prev.ru.length) pairs.set(key, { latin: la, ru, file });
    }
    perFile.push([file, local]);
  }
}

const lines = ['latin_norm;latin;ru;source'];
for (const [k, v] of pairs) lines.push(`${k};${v.latin};${v.ru};vgmu:${v.file.replace('.txt', '')}`);
fs.mkdirSync('D:/Anatomi/data/terms', { recursive: true });
fs.writeFileSync(OUT, lines.join('\n') + '\n', 'utf8');

console.log('numbered lines', candidates, 'parsed pairs', parsed, 'unique', pairs.size);
const top = perFile.filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 12);
top.forEach(([f, n]) => console.log('  ', String(n).padStart(4), f));
console.log('sample:');
[...pairs.values()].slice(0, 6).forEach((v) => console.log('   ', v.latin, '=>', v.ru));
