// Merge per-system export metadata into the app catalog and copy the models.
// Blender is Z-up, glTF export is Y-up: y' = z, z' = -y.
const fs = require('fs');
const path = require('path');

const ROOT = 'D:/Anatomi';
const META_DIR = path.join(ROOT, 'data/systems');
const MODEL_DIR = path.join(ROOT, 'data/models');
const OUT_DIR = path.join(ROOT, 'apps/web/public/data');
const OUT_MODELS = path.join(OUT_DIR, 'models');

const SYSTEM_TO_APP = {
  osteology: 'skeleton',
  arthrology: 'joints',
  insertions: 'insertions',
  muscular: 'muscles',
  cardiovascular: 'vessels',
  nervous: 'nervous',
  visceral: 'viscera',
  regions: 'regions',
};

function toYUp(min, max) {
  return {
    bbMin: [min[0], min[2], -max[1]],
    bbMax: [max[0], max[2], -min[1]],
  };
}

fs.mkdirSync(OUT_MODELS, { recursive: true });

let terms = {};
const termsPath = path.join(ROOT, 'data/terms.json');
if (fs.existsSync(termsPath)) {
  terms = JSON.parse(fs.readFileSync(termsPath, 'utf8'));
  console.log('terms entries:', Object.keys(terms).length);
}

let descriptions = {};
const descPath = path.join(ROOT, 'data/descriptions.json');
if (fs.existsSync(descPath)) {
  descriptions = JSON.parse(fs.readFileSync(descPath, 'utf8'));
  console.log('descriptions:', Object.keys(descriptions).length);
}

const systems = [];
const instances = [];

const files = fs.existsSync(META_DIR) ? fs.readdirSync(META_DIR).filter((f) => f.endsWith('.json')) : [];
for (const f of files) {
  const meta = JSON.parse(fs.readFileSync(path.join(META_DIR, f), 'utf8'));
  const appId = SYSTEM_TO_APP[meta.system] || meta.system;
  const glbSrc = path.join(MODEL_DIR, meta.file);
  if (!fs.existsSync(glbSrc)) {
    console.log('missing glb for', meta.system, meta.file);
    continue;
  }
  fs.copyFileSync(glbSrc, path.join(OUT_MODELS, meta.file));
  systems.push({
    id: appId,
    file: meta.file,
    tris: meta.tris,
    verts: meta.verts,
    bytes: fs.statSync(glbSrc).size,
    count: meta.instances.length,
  });
  for (const inst of meta.instances) {
    const { bbMin, bbMax } = toYUp(inst.bbMin, inst.bbMax);
    const concept = inst.concept ?? inst.name;
    const t = terms[concept] || terms[inst.name] || {};
    const d = descriptions[concept];
    instances.push({
      sid: inst.sid,
      key: inst.key ?? inst.name,
      concept,
      side: inst.side ?? 'm',
      name: inst.name ?? concept,
      system: appId,
      materials: inst.materials,
      parts: inst.parts,
      srcTris: inst.srcTris,
      bbMin,
      bbMax,
      latin: t.latin,
      ru: t.ru,
      ta2: t.ta2,
      source: t.source,
      reviewed: t.reviewed ?? false,
      summary: d?.summary,
      summarySource: d?.source,
      summaryReviewed: d?.reviewed ?? false,
    });
  }
}

instances.sort((a, b) => a.sid - b.sid);

// Attachment patches are named after the muscle they belong to
// ("Subscapularis muscle-Scapular insertion"): link them to that muscle so the UI
// can jump from an attachment point to the whole muscle.
const muscleConcepts = [...new Set(instances.filter((i) => i.system === 'muscles').map((i) => i.concept))];
muscleConcepts.sort((a, b) => b.length - a.length); // longest match first

const stripMuscle = (s) => s.toLowerCase().replace(/\s+muscles?$/i, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let cur = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}

function muscleOf(concept) {
  const candidates = [concept.split(/\s+-\s+/)[0], concept.split(/\s+on\s+/i)[0], concept.split(/-/)[0]];
  for (const raw of candidates) {
    const c = stripMuscle((raw || '').trim());
    if (!c) continue;
    for (const m of muscleConcepts) {
      if (stripMuscle(m) === c) return m;
    }
    // tolerate "subscapularis" vs "subscapular" and similar spelling drift
    for (const m of muscleConcepts) {
      const d = levenshtein(stripMuscle(m), c);
      if (d <= 2 && Math.abs(stripMuscle(m).length - c.length) <= 3) return m;
    }
  }
  return null;
}

let linked = 0;
for (const inst of instances) {
  if (inst.system !== 'insertions') continue;
  const m = muscleOf(inst.concept);
  if (m) {
    inst.parentConcept = m;
    linked++;
  }
}
console.log(`insertions linked to muscles: ${linked}`);

// Attachments do not need their own text: they explain where the muscle attaches.
const byConcept = new Map();
for (const inst of instances) {
  if (!byConcept.has(inst.concept)) byConcept.set(inst.concept, []);
  byConcept.get(inst.concept).push(inst);
}
let attachmentTexts = 0;
for (const inst of instances) {
  if (inst.system !== 'insertions' || inst.summary) continue;
  const parent = inst.parentConcept ? byConcept.get(inst.parentConcept)?.[0] : null;
  const name = parent?.ru || parent?.latin || inst.parentConcept;
  if (!name) continue;
  inst.summary = `Место прикрепления мышцы «${name}»: точка, где мышца соединяется с костью или фасцией. Если включить слой «Мышцы» и нажать «Показать мышцу», видно её целиком.`;
  inst.summarySource = 'rule';
  attachmentTexts++;
}
console.log(`attachment descriptions: ${attachmentTexts}`);

// Body regions get a short, honest note: they are landmarks, not organs.
let regionTexts = 0;
for (const inst of instances) {
  if (inst.system !== 'regions' || inst.summary) continue;
  const name = inst.ru || inst.latin || inst.concept;
  if (!name) continue;
  inst.summary = `${name} — участок поверхности тела. Границы области используют при осмотре и описании локализации органов, болей и повреждений.`;
  inst.summarySource = 'rule';
  regionTexts++;
}
console.log(`region descriptions: ${regionTexts}`);

const catalog = {
  generatedAt: new Date().toISOString(),
  totalTris: systems.reduce((s, x) => s + x.tris, 0),
  totalBytes: systems.reduce((s, x) => s + x.bytes, 0),
  systems,
  instances,
};
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'catalog.json'), JSON.stringify(catalog));

console.log('systems:', systems.length);
systems.forEach((s) => console.log(`  ${s.id.padEnd(12)} ${String(s.count).padStart(5)} inst ${String(s.tris).padStart(9)} tris ${(s.bytes / 1e6).toFixed(2)} MB`));
console.log('instances:', instances.length);
console.log('total', (catalog.totalBytes / 1e6).toFixed(1), 'MB', (catalog.totalTris / 1e6).toFixed(2), 'M tris');
