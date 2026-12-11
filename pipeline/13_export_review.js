// Export a review worksheet: everything a medic should confirm, most important first.
// Opens in Excel/LibreOffice with ';' separator.
const fs = require('fs');
const path = require('path');

const ROOT = 'D:/Anatomi';
const META_DIR = path.join(ROOT, 'data/systems');
const TERMS = path.join(ROOT, 'data/terms.json');
const OUT_DIR = path.join(ROOT, 'data/review');

const terms = JSON.parse(fs.readFileSync(TERMS, 'utf8'));

const concepts = new Map();
for (const f of fs.readdirSync(META_DIR).filter((f) => f.endsWith('.json'))) {
  const meta = JSON.parse(fs.readFileSync(path.join(META_DIR, f), 'utf8'));
  for (const inst of meta.instances) {
    const c = inst.concept ?? inst.name;
    const e = concepts.get(c) || { tris: 0, systems: new Set(), parts: 0 };
    e.tris += inst.srcTris;
    e.parts++;
    e.systems.add(meta.system);
    concepts.set(c, e);
  }
}

const rows = [];
for (const [concept, info] of concepts) {
  const t = terms[concept] || {};
  const missingRu = !t.ru;
  const missingLatin = !t.latin;
  if (!missingRu && !missingLatin && t.reviewed) continue;
  rows.push({
    concept,
    latin: t.latin || '',
    ru: t.ru || '',
    system: [...info.systems].join(','),
    tris: info.tris,
    status: missingRu && missingLatin ? 'нет обоих' : missingRu ? 'нет русского' : missingLatin ? 'нет латыни' : 'не проверено',
  });
}

rows.sort((a, b) => b.tris - a.tris);

fs.mkdirSync(OUT_DIR, { recursive: true });
const lines = ['concept;latin;ru;system;tris;status;комментарий_рецензента'];
for (const r of rows) lines.push(`${r.concept};${r.latin};${r.ru};${r.system};${r.tris};${r.status};`);
fs.writeFileSync(path.join(OUT_DIR, 'review.csv'), '\uFEFF' + lines.join('\n') + '\n', 'utf8');

const stats = {
  total: rows.length,
  noRu: rows.filter((r) => !r.ru).length,
  noLatin: rows.filter((r) => !r.latin).length,
};
fs.writeFileSync(path.join(OUT_DIR, 'README.md'), `# Лист вычитки терминов

Откройте \`review.csv\` в Excel или LibreOffice (разделитель — точка с запятой).
Строки отсортированы по значимости структуры (число треугольников).

- Колонка \`ru\` — предлагаемое русское название (пусто, если не нашлось).
- Колонка \`latin\` — латынь из TA2.
- Заполните/исправьте \`ru\` и \`latin\`, при желании добавьте комментарий.
- Готовый файл положите в \`data/review/reviewed.csv\` и запустите
  \`node pipeline/14_import_review.js\` — правки попадут в глоссарий с пометкой «проверено».

Всего строк: ${stats.total}, без русского: ${stats.noRu}, без латыни: ${stats.noLatin}.
`, 'utf8');

console.log('rows', rows.length, 'no russian', stats.noRu, 'no latin', stats.noLatin);
console.log('wrote', path.join(OUT_DIR, 'review.csv'));
