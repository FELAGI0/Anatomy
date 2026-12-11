// Second-pass parser for the VGMU guidelines: angiology/neurology lists that use
// different layouts than the numbered osteology tables:
//   "Верхняя полая вена V. cava superior"      (russian first, abbreviated latin)
//   "1. A. subclavia - подключичная артерия"   (latin first, dash)
// Pairs that contradict themselves on side/position are dropped.
const fs = require('fs');
const path = require('path');

const DIR = 'D:/Anatomi/_assets/terms/_vrn_txt';
const OUT = 'D:/Anatomi/data/terms/_vgmu_angio.csv';

const CYR = /[А-Яа-яЁё]/;
const LAT = /[A-Za-z]/;

const ABBR = {
  v: 'vena', vv: 'venae', a: 'arteria', aa: 'arteriae', n: 'nervus', nn: 'nervi',
  m: 'musculus', mm: 'musculi', lig: 'ligamentum', ligg: 'ligamenta',
  r: 'ramus', rr: 'rami', gl: 'glandula', gll: 'glandulae',
  art: 'articulatio', artt: 'articulationes', proc: 'processus', for: 'foramen',
  can: 'canalis', fasc: 'fasciculus', nucl: 'nucleus', gangl: 'ganglion', gangll: 'ganglia',
  coll: 'collateralis', dors: 'dorsalis', prof: 'profundus', sup: 'superficialis',
};

function expandLatin(s) {
  return s.replace(/\b([A-Za-z]{1,5})\./g, (m, ab) => ABBR[ab.toLowerCase()] || m);
}

const norm = (s) =>
  expandLatin(String(s || ''))
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b(musculus|musculi)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const PAIRS = [
  [/\bsuperior\b|\bsuperius\b/i, /верхн/i, /нижн/i],
  [/\binferior\b|\binferius\b/i, /нижн/i, /верхн/i],
  [/\banterior\b/i, /передн/i, /задн/i],
  [/\bposterior\b/i, /задн/i, /передн/i],
  [/\bdexter\b|\bdextra\b/i, /прав/i, /лев/i],
  [/\bsinister\b|\bsinistra\b/i, /лев/i, /прав/i],
  [/\bsuperficialis\b/i, /поверхн/i, /глуб/i],
  [/\bprofundus\b|\bprofunda\b/i, /глуб/i, /поверхн/i],
  [/\bmedialis\b/i, /медиальн/i, /латеральн/i],
  [/\blateralis\b/i, /латеральн/i, /медиальн/i],
  [/\bmajor\b/i, /больш/i, /мал/i],
  [/\bminor\b/i, /мал/i, /больш/i],
  [/\bexternus\b|\bexterna\b/i, /наружн/i, /внутренн/i],
  [/\binternus\b|\binterna\b/i, /внутренн/i, /наружн/i],
];

function contradicts(latin, ru) {
  return PAIRS.some(([lat, ok, bad]) => lat.test(latin) && bad.test(ru) && !ok.test(ru));
}

const clean = (s) => s.replace(/\s+/g, ' ').replace(/[«»"]/g, '').replace(/[.;:,]+$/, '').trim();

const pairs = new Map();
let scanned = 0;
let rejected = 0;

if (fs.existsSync(DIR)) {
  for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.txt'))) {
    for (const raw of fs.readFileSync(path.join(DIR, file), 'utf8').split(/\r?\n/)) {
      const line = raw.replace(/\s+/g, ' ').trim();
      if (!line || line.length > 140) continue;
      if (!CYR.test(line) || !LAT.test(line)) continue;
      scanned++;

      let ru = '';
      let la = '';

      // "1. A. subclavia - подключичная артерия"
      const m1 = line.match(/^\d{1,3}[.)]?\s*(.+?)\s+[-–—]\s+(.+)$/);
      if (m1) {
        const a = clean(m1[1]);
        const b = clean(m1[2]);
        if (!CYR.test(a) && CYR.test(b)) { la = a; ru = b; }
        else if (CYR.test(a) && !CYR.test(b)) { ru = a; la = b; }
      }

      // "Верхняя полая вена V. cava superior"
      if (!ru || !la) {
        const m2 = line.match(/^(\d{1,3}[.)]\s*)?([А-ЯЁ][А-Яа-яЁё\s\-(),]{3,80}?)\s+([A-Z][A-Za-z]*\.?\s?[a-z][A-Za-z\s.\-]*)$/);
        if (m2) {
          const a = clean(m2[2]);
          const b = clean(m2[3]);
          if (CYR.test(a) && !CYR.test(b)) { ru = a; la = b; }
        }
      }

      if (!ru || !la) continue;
      if (!CYR.test(ru) || !LAT.test(la) || CYR.test(la)) continue;
      if (ru.replace(/[^А-Яа-яЁё]/g, '').length < 3) continue;
      if (la.replace(/[^A-Za-z]/g, '').length < 3) continue;

      // prose, not a term: definitions sneak into these lists
      if (/(небольш|участок|являет|располож|котор|представля|поверхности [а-я])/i.test(ru)) {
        rejected++;
        continue;
      }
      if (ru.split(' ').length > 6) {
        rejected++;
        continue;
      }
      if (!/^[А-ЯЁ]/.test(ru)) {
        rejected++;
        continue;
      }

      const latinFull = expandLatin(la);
      if (contradicts(latinFull, ru)) {
        rejected++;
        continue;
      }

      const key = norm(latinFull);
      if (!key || key.length < 4) continue;
      if (!pairs.has(key)) pairs.set(key, { latin: latinFull, ru });
    }
  }
}

const lines = ['latin_norm;latin;ru;source'];
for (const [k, v] of pairs) lines.push(`${k};${v.latin};${v.ru};vgmu-angio`);
fs.mkdirSync('D:/Anatomi/data/terms', { recursive: true });
fs.writeFileSync(OUT, lines.join('\n') + '\n', 'utf8');

console.log(`строк с латынью: ${scanned}, пар: ${pairs.size}, отклонено по противоречию: ${rejected}`);
[...pairs.values()].slice(0, 10).forEach((v) => console.log('  ', v.latin, '=>', v.ru));
