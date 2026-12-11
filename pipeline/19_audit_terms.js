// Audit: does the Russian name contradict the Latin one on side/position words?
// Catches things like "V. cava inferior" -> "Верхняя полая вена".
const fs = require('fs');

const PAIRS = [
  // latin, russian
  [/\bsuperior\b|\bsuperius\b/i, /верхн/i, /нижн/i],
  [/\binferior\b|\binferius\b/i, /нижн/i, /верхн/i],
  [/\banterior\b/i, /передн/i, /задн/i],
  [/\bposterior\b/i, /задн/i, /передн/i],
  [/\bdexter\b|\bdextra\b|\bdextrum\b/i, /прав/i, /лев/i],
  [/\bsinister\b|\bsinistra\b|\bsinistrum\b/i, /лев/i, /прав/i],
  [/\bsuperficialis\b/i, /поверхн/i, /глуб/i],
  [/\bprofundus\b|\bprofunda\b/i, /глуб/i, /поверхн/i],
  [/\bmedialis\b/i, /медиальн/i, /латеральн/i],
  [/\blateralis\b/i, /латеральн/i, /медиальн/i],
  [/\bmajor\b/i, /больш/i, /мал/i],
  [/\bminor\b/i, /мал/i, /больш/i],
  [/\bexternus\b|\bexterna\b/i, /наружн/i, /внутренн/i],
  [/\binternus\b|\binterna\b/i, /внутренн/i, /наружн/i],
  [/\bproximalis\b/i, /проксимальн/i, /дистальн/i],
  [/\bdistalis\b/i, /дистальн/i, /проксимальн/i],
];

const terms = JSON.parse(fs.readFileSync('D:/Anatomi/data/terms.json', 'utf8'));

let checked = 0;
const issues = [];
for (const [concept, t] of Object.entries(terms)) {
  if (!t.latin || !t.ru) continue;
  checked++;
  for (const [latRe, okRe, badRe] of PAIRS) {
    if (latRe.test(t.latin) && badRe.test(t.ru) && !okRe.test(t.ru)) {
      issues.push({ concept, latin: t.latin, ru: t.ru, source: t.source });
      break;
    }
  }
}

console.log(`проверено пар: ${checked}`);
console.log(`противоречий: ${issues.length}`);
for (const i of issues.slice(0, 25)) {
  console.log(`  ${i.latin} | ${i.ru}  (${i.concept}, ${i.source})`);
}

fs.writeFileSync('D:/Anatomi/data/review/audit.json', JSON.stringify(issues, null, 1));
