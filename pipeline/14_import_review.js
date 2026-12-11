// Import the filled review worksheet back into the glossary.
// Reads data/review/reviewed.csv (same columns as review.csv) and writes
// data/terms/reviewed.csv with reviewed=true, which wins over the automatic rows.
const fs = require('fs');
const path = require('path');

const SRC = 'D:/Anatomi/data/review/reviewed.csv';
const OUT = 'D:/Anatomi/data/terms/reviewed.csv';

if (!fs.existsSync(SRC)) {
  console.error(`Нет файла ${SRC}`)
  console.error('Скопируйте data/review/review.csv в reviewed.csv, заполните и запустите снова.');
  process.exit(1);
}

const text = fs.readFileSync(SRC, 'utf8').replace(/^\uFEFF/, '').trim();
const lines = text.split(/\r?\n/);
const header = lines[0].split(';').map((h) => h.trim().toLowerCase());
const idx = (name) => header.indexOf(name);
const iConcept = idx('concept');
const iLatin = idx('latin');
const iRu = idx('ru');

if (iConcept < 0) {
  console.error('В файле нет колонки concept');
  process.exit(1);
}

const out = ['concept;latin;ru;ta2;source;reviewed'];
let n = 0;
for (const line of lines.slice(1)) {
  const c = line.split(';').map((s) => s.trim());
  const concept = c[iConcept];
  if (!concept) continue;
  const latin = iLatin >= 0 ? c[iLatin] || '' : '';
  const ru = iRu >= 0 ? c[iRu] || '' : '';
  if (!latin && !ru) continue;
  out.push(`${concept};${latin};${ru};;review;true`);
  n++;
}

fs.writeFileSync(OUT, out.join('\n') + '\n', 'utf8');
console.log(`импортировано ${n} строк -> ${OUT}`);
console.log('Дальше: node pipeline/05_build_terms.js && node pipeline/04_build_catalog.js');
