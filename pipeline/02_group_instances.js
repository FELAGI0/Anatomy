// Group selection by base name (fragments like Scapula.r.023 belong to Scapula.r).
const fs = require('fs');
const sel = JSON.parse(fs.readFileSync('D:/Anatomi/_assets/selection.json', 'utf8')).kept;

const R = /\.(\d{3})$/;
const groups = new Map();
for (const o of sel) {
  const base = o.name.replace(R, '');
  const g = groups.get(base) || { base, system: o.system, mats: new Set(), n: 0, t: 0, members: [] };
  g.n++; g.t += o.t; g.members.push(o.name);
  o.mats.forEach(m => m && g.mats.add(m));
  groups.set(base, g);
}
console.log('instances (grouped):', groups.size, 'of', sel.length, 'objects');
const multi = [...groups.values()].filter(g => g.n > 1).sort((a, b) => b.t - a.t);
console.log('multi-member groups:', multi.length, 'tris', multi.reduce((s, g) => s + g.t, 0).toLocaleString('ru-RU'));
console.log('\ntop multi-member groups:');
multi.slice(0, 25).forEach(g => console.log(`  ${String(g.n).padStart(3)} parts ${String(g.t).padStart(7)} tris  ${g.base}  [${g.system}]`));

// per system instance counts
const bySys = new Map();
for (const g of groups.values()) {
  const e = bySys.get(g.system) || { n: 0, t: 0 };
  e.n++; e.t += g.t; bySys.set(g.system, e);
}
console.log('\ninstances per system:');
[...bySys.entries()].sort((a, b) => b[1].t - a[1].t).forEach(([k, v]) => console.log(`  ${k.padEnd(15)} ${String(v.n).padStart(5)} inst ${v.t.toLocaleString('ru-RU').padStart(10)} tris`));

// names with side suffix
const side = { r: 0, l: 0, none: 0 };
for (const g of groups.values()) {
  if (/\.r$/.test(g.base)) side.r++;
  else if (/\.l$/.test(g.base)) side.l++;
  else side.none++;
}
console.log('\nside suffix:', side);

fs.writeFileSync('D:/Anatomi/_assets/instances.json', JSON.stringify(
  [...groups.values()].map(g => ({ base: g.base, system: g.system, mats: [...g.mats], parts: g.n, t: g.t })), null, 0));
console.log('wrote instances.json');
