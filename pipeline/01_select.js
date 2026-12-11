// Build the canonical object selection from inventory.json.
// Sides are derived from geometry (x sign), not from names: Z-Anatomy stores many
// left-side bones as mirrored copies named "Humerus.r.027".
const fs = require('fs');
const inv = JSON.parse(fs.readFileSync('D:/Anatomi/_assets/inventory.json', 'utf8'));

const CANON = new Set([
  '1:Skeletal system',
  '2:Muscular insertions',
  '3:Muscular system',
  '4:Cardiovascular system',
  '5:Nervous system',
  '6:Visceral systems',
  '7:Regions of human body',
]);

const ALIASES = [
  [/^LAcrimal/, 'Lacrimal'],
];

function normalizeName(raw) {
  let n = raw.replace(/\.(\d{3})$/, '');
  for (const [re, to] of ALIASES) n = n.replace(re, to);
  let nameSide = null;
  if (/^left\s+/i.test(n)) { nameSide = 'l'; n = n.replace(/^left\s+/i, ''); }
  else if (/^right\s+/i.test(n)) { nameSide = 'r'; n = n.replace(/^right\s+/i, ''); }
  if (/\.l$/i.test(n)) { nameSide = nameSide ?? 'l'; n = n.replace(/\.l$/i, ''); }
  else if (/\.r$/i.test(n)) { nameSide = nameSide ?? 'r'; n = n.replace(/\.r$/i, ''); }
  return { concept: n.trim(), nameSide };
}

function sideFromPosition(o) {
  const cx = (o.bb_min[0] + o.bb_max[0]) / 2;
  if (cx > 0.02) return 'l'; // model faces +Y, so +X is the subject's left
  if (cx < -0.02) return 'r';
  return 'm';
}

function rootsOf(o) {
  const s = new Set();
  for (const chain of o.colls) if (chain.length) s.add(chain[0]);
  return [...s];
}
function hasColl(o, name) {
  return o.colls.some((ch) => ch.includes(name));
}

const kept = [];
const skipped = [];

for (const o of inv.objects) {
  const roots = rootsOf(o);
  const canonRoots = roots.filter((r) => CANON.has(r));
  if (canonRoots.length === 0) { skipped.push(o.name); continue; }

  // imported junk in the source file: no anatomical name at all.
  // Note: "C1", "T7", "L5" are legit vertebrae — they must survive.
  const bare = o.name.replace(/\.(\d{3})$/, '').replace(/\.(l|r)$/i, '');
  const hasLetters = /[A-Za-zА-Яа-я]/.test(bare);
  if (/^grp\d+$/i.test(bare) || !hasLetters) { skipped.push(o.name); continue; }

  let system;
  if (canonRoots.includes('1:Skeletal system')) system = hasColl(o, 'Arthrology') ? 'arthrology' : 'osteology';
  else if (canonRoots.includes('3:Muscular system')) system = 'muscular';
  else if (canonRoots.includes('2:Muscular insertions')) system = 'insertions';
  else if (canonRoots.includes('4:Cardiovascular system')) system = 'cardiovascular';
  else if (canonRoots.includes('5:Nervous system')) system = 'nervous';
  else if (canonRoots.includes('6:Visceral systems')) system = 'visceral';
  else system = 'regions';

  const { concept, nameSide } = normalizeName(o.name);
  let side = sideFromPosition(o);
  if (side === 'm' && nameSide) side = nameSide;

  kept.push({
    name: o.name,
    concept,
    side,
    key: `${concept}#${side}`,
    v: o.v,
    t: o.t,
    system,
    mat: o.mats[0] || null,
    mats: o.mats,
    uv: o.uv,
    bb: [o.bb_min, o.bb_max],
  });
}

// stats
const bySys = new Map();
const byKey = new Map();
for (const k of kept) {
  const e = bySys.get(k.system) || { n: 0, t: 0, v: 0 };
  e.n++; e.t += k.t; e.v += k.v; bySys.set(k.system, e);
  const g = byKey.get(k.key) || { key: k.key, concept: k.concept, side: k.side, system: k.system, n: 0, t: 0 };
  g.n++; g.t += k.t; byKey.set(k.key, { ...g });
}

const fmt = (n) => n.toLocaleString('ru-RU');
console.log('objects kept', kept.length, 'tris', fmt(kept.reduce((s, k) => s + k.t, 0)));
console.log('instances', byKey.size);
console.log('\n== SYSTEMS ==');
[...bySys.entries()].sort((a, b) => b[1].t - a[1].t)
  .forEach(([k, v]) => console.log(`  ${k.padEnd(15)} ${String(v.n).padStart(5)} obj ${String(fmt(v.t)).padStart(10)} tris`));

const sides = { l: 0, r: 0, m: 0 };
for (const g of byKey.values()) sides[g.side]++;
console.log('\ninstances by side', sides);

const weird = [...byKey.values()].filter((g) => g.side !== 'm' && g.n > 1).slice(0, 8);
console.log('\nsample multi-part instances:', weird.map((w) => `${w.key} (${w.n})`).join(', '));

fs.writeFileSync('D:/Anatomi/_assets/selection.json', JSON.stringify({ kept, skipped, generatedAt: new Date().toISOString() }));
console.log('\nwrote selection.json');
