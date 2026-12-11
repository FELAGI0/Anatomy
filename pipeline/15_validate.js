// Data sanity checks for the built catalog and models. Fails loudly on regressions.
const fs = require('fs');
const path = require('path');

const ROOT = 'D:/Anatomi';
const PUBLIC = path.join(ROOT, 'apps/web/public/data');
const CATALOG = path.join(PUBLIC, 'catalog.json');

const problems = [];
const notes = [];

function fail(msg) {
  problems.push(msg);
}

if (!fs.existsSync(CATALOG)) {
  console.error('НЕТ catalog.json — сначала запустите pipeline/04_build_catalog.js');
  process.exit(1);
}

const catalog = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));

// --- instances
const sids = new Set();
const concepts = new Set();
let noLatin = 0;
let noRu = 0;

for (const inst of catalog.instances) {
  if (sids.has(inst.sid)) fail(`дублирующийся sid ${inst.sid}`);
  sids.add(inst.sid);

  if (!inst.concept) fail(`пустой concept у sid ${inst.sid}`);
  concepts.add(inst.concept);

  for (const k of ['x', 'y', 'z']) {
    const i = { x: 0, y: 1, z: 2 }[k];
    if (!Number.isFinite(inst.bbMin[i]) || !Number.isFinite(inst.bbMax[i])) {
      fail(`нечисловой bbox у ${inst.concept} (${k})`);
    }
    if (inst.bbMin[i] > inst.bbMax[i]) fail(`перевёрнутый bbox у ${inst.concept} (${k})`);
  }

  if (!inst.latin) noLatin++;
  if (!inst.ru) noRu++;
}

// --- whole-body bounds (a human is ~1.5-2 m tall)
let minY = Infinity;
let maxY = -Infinity;
for (const inst of catalog.instances) {
  minY = Math.min(minY, inst.bbMin[1]);
  maxY = Math.max(maxY, inst.bbMax[1]);
}
const height = maxY - minY;
if (height < 1.4 || height > 2.1) fail(`рост модели ${height.toFixed(2)} м вне разумных пределов`);
else notes.push(`рост ${height.toFixed(2)} м`);

// --- models on disk and their custom attributes
const glbDir = path.join(PUBLIC, 'models');
let totalBytes = 0;
for (const sys of catalog.systems) {
  const file = path.join(glbDir, sys.file);
  if (!fs.existsSync(file)) {
    fail(`нет файла модели ${sys.file}`);
    continue;
  }
  const size = fs.statSync(file).size;
  totalBytes += size;
  if (size < 10000) fail(`${sys.file} подозрительно мал (${size} B)`);

  const buf = fs.readFileSync(file);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  const prims = (json.meshes || []).flatMap((m) => m.primitives || []);
  if (!prims.length) fail(`${sys.file}: нет примитивов`);
  for (const p of prims) {
    if (!('_SID' in p.attributes)) fail(`${sys.file}: нет атрибута _SID`);
    if (!('_TIS' in p.attributes)) fail(`${sys.file}: нет атрибута _TIS`);
  }
  if (json.extensionsUsed?.includes('EXT_meshopt_compression')) notes.push(`${sys.file}: meshopt`);
}

// --- Russian must not contradict the Latin on side/position words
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

let contradictions = 0;
const seenConcept = new Set();
for (const inst of catalog.instances) {
  if (seenConcept.has(inst.concept)) continue;
  seenConcept.add(inst.concept);
  if (!inst.latin || !inst.ru) continue;
  for (const [lat, ok, bad] of PAIRS) {
    if (lat.test(inst.latin) && bad.test(inst.ru) && !ok.test(inst.ru)) {
      contradictions++;
      if (contradictions <= 5) fail(`противоречие «${inst.latin}» → «${inst.ru}» (${inst.concept})`);
      break;
    }
  }
}

// --- nothing may sit outside the body envelope (catches misplaced parts)
const OUTSIDE = { x: 0.6, yMin: -0.05, yMax: 2.0, z: 0.5 };
let outside = 0;
for (const inst of catalog.instances) {
  const cx = (inst.bbMin[0] + inst.bbMax[0]) / 2;
  const cy = (inst.bbMin[1] + inst.bbMax[1]) / 2;
  const cz = (inst.bbMin[2] + inst.bbMax[2]) / 2;
  if (Math.abs(cx) > OUTSIDE.x || cy < OUTSIDE.yMin || cy > OUTSIDE.yMax || Math.abs(cz) > OUTSIDE.z) {
    outside++;
    if (outside <= 5) fail(`структура вне тела: ${inst.concept} (${cx.toFixed(2)}, ${cy.toFixed(2)}, ${cz.toFixed(2)})`);
  }
}

// --- terminology coverage
const total = catalog.instances.length;
const pct = (n) => `${Math.round((n / total) * 100)}%`;

// --- text that got double-encoded somewhere (UTF-8 read as cp1251)
let broken = 0;
for (const inst of catalog.instances) {
  for (const field of ['ru', 'latin', 'concept']) {
    const s = inst[field];
    if (typeof s === 'string' && s.length > 4) {
      const caps = (s.match(/[РС]/g) || []).length;
      if (caps / s.length > 0.15 && /[РС][РСРѕР°РµРё]/.test(s)) {
        broken++;
        if (broken <= 3) fail(`похоже на двойную кодировку: ${inst.sid} ${field} "${s.slice(0, 40)}"`);
      }
    }
  }
}

console.log('=== проверка данных ===');
console.log(`систем: ${catalog.systems.length}, структур: ${total}, концептов: ${concepts.size}`);
console.log(`моделей: ${(totalBytes / 1e6).toFixed(1)} МБ, треугольников: ${(catalog.totalTris / 1e6).toFixed(2)} млн`);
console.log(`латынь: ${total - noLatin} (${pct(total - noLatin)}), русский: ${total - noRu} (${pct(total - noRu)})`);
notes.forEach((n) => console.log('  ·', n));

if (problems.length) {
  console.log(`\nОШИБКИ (${problems.length}):`);
  problems.slice(0, 40).forEach((p) => console.log('  ✗', p));
  process.exit(1);
}
console.log('\nвсё в порядке');
