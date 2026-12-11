// Descriptions for the regular families of the skeleton: ribs, costal cartilages,
// vertebrae, teeth, metacarpals, metatarsals, phalanges, sesamoids.
// The text is rule-based, so it stays consistent and can be regenerated.
const fs = require('fs');
const path = require('path');

const CATALOG = 'D:/Anatomi/apps/web/public/data/catalog.json';
const OUT = 'D:/Anatomi/data/descriptions/04-skeleton-families.csv';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

const catalog = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));
const concepts = new Set();
for (const i of catalog.instances) if (i.system === 'skeleton') concepts.add(i.concept);

const rows = [];

function ribDescription(n) {
  if (n === 1) return 'I ребро — самое короткое и широкое ребро. Имеет головку, шейку и уплощённое тело с бугорком передней лестничной мышцы; на его верхней поверхности проходит борозда подключичной артерии.';
  if (n === 2) return 'II ребро — короткое ребро с шероховатостью для передней зубчатой мышцы. Соединяется с грудиной собственным хрящом.';
  if (n <= 7) return `${ROMAN[n - 1]} ребро — истинное ребро: собственный реберный хрящ соединяет его с грудиной. Имеет головку, шейку и тело с углом.`;
  if (n <= 10) return `${ROMAN[n - 1]} ребро — ложное ребро: его хрящ соединяется с хрящом вышележащего ребра, а не с грудиной напрямую.`;
  return `${ROMAN[n - 1]} ребро — свободное (колеблющееся) ребро: передний конец не достигает грудины и лежит в мышцах брюшной стенки.`;
}

for (const concept of concepts) {
  let m;

  // ribs
  m = concept.match(/^(\d+)(?:st|d|rd|th) rib$/i);
  if (m) {
    const n = Number(m[1]);
    rows.push([concept, ribDescription(n)]);
    continue;
  }

  // costal cartilages
  m = concept.match(/^(\d+)(?:st|d|rd|th) costal cartilage$/i);
  if (m) {
    const n = Number(m[1]);
    rows.push([concept, `Реберный хрящ ${ROMAN[n - 1]} ребра — гиалиновый хрящ между костным ребром и грудиной. Придаёт грудной клетке эластичность при дыхании.`]);
    continue;
  }

  // vertebrae: C1..C7, T1..T12, L1..L5
  m = concept.match(/^([CTL])(\d+)$/);
  if (m) {
    if (concept === 'C1') rows.push([concept, 'Атлант (I шейный позвонок) — не имеет тела и остистого отростка. Состоит из передней и задней дуг и сочленяется с черепом и II шейным позвонком.']);
    else if (concept === 'C2') rows.push([concept, 'Осевой позвонок (II шейный) — имеет зуб, вокруг которого вращается атлант и голова.']);
    else if (m[1] === 'C') rows.push([concept, `Шейный позвонок ${ROMAN[Number(m[2]) - 1]} — небольшое тело, отверстие в поперечном отростке и раздвоенный остистый отросток, кроме VII, у которого отросток длинный и не раздвоенный.`]);
    else if (m[1] === 'T') rows.push([concept, `Грудной позвонок ${ROMAN[Number(m[2]) - 1]} — несёт рёберные ямки на теле и поперечных отростках для сочленения с рёбрами.`]);
    else rows.push([concept, `Поясничный позвонок ${ROMAN[Number(m[2]) - 1]} — массивное тело, высокие поперечные отростки, остистый отросток направлен назад и вниз.`]);
    continue;
  }

  // teeth: "11-Upper medial incisor"
  m = concept.match(/^(\d{2})-(.+)$/);
  if (m) {
    const fdi = Number(m[1]);
    const kind = m[2].toLowerCase();
    const upper = fdi < 30;
    const jaw = upper ? 'верхней челюсти' : 'нижней челюсти';
    let text = '';
    if (kind.includes('incisor')) text = `Фронтальный зуб ${jaw}, служит для откусывания пищи.`;
    else if (kind.includes('canine')) text = `Клык ${jaw} — конусовидный зуб для разрывания пищи.`;
    else if (kind.includes('premolar')) text = `Премоляр ${jaw} — зуб с двумя бугорками для раздавливания пищи.`;
    else if (kind.includes('molar')) text = `Моляр ${jaw} — крупный зуб с несколькими бугорками для перетирания пищи.`;
    if (text) rows.push([concept, text]);
    continue;
  }

  // metacarpals / metatarsals
  m = concept.match(/^(\d+)(?:st|d|rd|th) (metacarpal|metatarsal) bone$/i);
  if (m) {
    const n = Number(m[1]);
    rows.push([
      concept,
      m[2] === 'metacarpal'
        ? `Пястная кость ${ROMAN[n - 1]} — трубчатая кость кисти: основание сочленяется с костью запястья, головка с проксимальной фалангой.`
        : `Плюсневая кость ${ROMAN[n - 1]} — трубчатая кость стопы: основание сочленяется с костью предплюсны, головка с проксимальной фалангой.`,
    ]);
    continue;
  }

  // phalanges
  m = concept.match(/^(Proximal|Middle|Distal) phalanx of (\d+)(?:st|d|nd|rd|th)? finger( of foot)?$/i);
  if (m) {
    const part = { proximal: 'Проксимальная', middle: 'Средняя', distal: 'Дистальная' }[m[1].toLowerCase()];
    const n = Number(m[2]);
    const where = m[3] ? 'стопы' : 'кисти';
    const what = m[3] ? 'плюсневой' : 'пястной';
    rows.push([concept, `${part} фаланга ${ROMAN[n - 1]} пальца ${where} — трубчатая кость пальца; основание сочленяется с ${part === 'Проксимальная' ? what + ' костью' : 'вышележащей фалангой'}.`]);
    continue;
  }

  if (/^Sesamoid bones of foot$/i.test(concept)) {
    rows.push([concept, 'Сесамовидные кости стопы — мелкие кости в толще сухожилий у головки плюсневой кости. Увеличивают рычаг мышц и защищают сухожилие.']);
  }
}

const lines = ['concept;summary_ru;source;reviewed'];
for (const [c, s] of rows) lines.push(`${c};${s};rule;false`);
fs.writeFileSync(OUT, lines.join('\n') + '\n', 'utf8');
console.log('строк:', rows.length);
console.log(rows.slice(0, 3).map(([c, s]) => `  ${c}: ${s.slice(0, 60)}`).join('\n'));
