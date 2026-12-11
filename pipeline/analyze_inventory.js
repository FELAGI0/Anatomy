const fs = require('fs');
const inv = JSON.parse(fs.readFileSync('D:/Anatomi/_assets/inventory.json', 'utf8'));
const objs = inv.objects;

// top-level root for each object: first element of its collection chain
function topOf(o) {
  if (!o.colls.length) return '(none)';
  return o.colls[0][0];
}

const byTop = new Map();
const byMat = new Map();
const byTopMat = new Map();
let totalT = 0, totalV = 0;

for (const o of objs) {
  totalT += o.t; totalV += o.v;
  const t = topOf(o);
  const e = byTop.get(t) || { n: 0, t: 0, v: 0 };
  e.n++; e.t += o.t; e.v += o.v; byTop.set(t, e);

  const m = (o.mats[0] || '(no material)');
  const me = byMat.get(m) || { n: 0, t: 0 };
  me.n++; me.t += o.t; byMat.set(m, me);

  const k = t + ' | ' + m;
  const km = byTopMat.get(k) || { n: 0, t: 0 };
  km.n++; km.t += o.t; byTopMat.set(k, km);
}

const fmt = n => n.toLocaleString('ru-RU');
console.log('TOTAL meshes', objs.length, 'tris', fmt(totalT), 'verts', fmt(totalV));
console.log('\n== BY TOP-LEVEL COLLECTION ==');
[...byTop.entries()].sort((a,b)=>b[1].t-a[1].t).forEach(([k,v]) =>
  console.log(`${String(v.n).padStart(5)} obj ${String(fmt(v.t)).padStart(10)} tris  ${k}`));

console.log('\n== BY MATERIAL ==');
[...byMat.entries()].sort((a,b)=>b[1].t-a[1].t).forEach(([k,v]) =>
  console.log(`${String(v.n).padStart(5)} obj ${String(fmt(v.t)).padStart(10)} tris  ${k}`));

console.log('\n== TOP x MATERIAL (top 30) ==');
[...byTopMat.entries()].sort((a,b)=>b[1].t-a[1].t).slice(0,30).forEach(([k,v]) =>
  console.log(`${String(v.n).padStart(5)} obj ${String(fmt(v.t)).padStart(10)} tris  ${k}`));

// duplicates: name ending .001/.002
const dup = objs.filter(o => /\.[0-9]{3}$/.test(o.name));
console.log('\nduplicate-suffixed objects:', dup.length, 'tris', fmt(dup.reduce((s,o)=>s+o.t,0)));

// what is in Regions / skin
const skin = objs.filter(o => o.mats.some(m => m && /skin/i.test(m)));
console.log('\nskin-material objects:', skin.length, 'tris', fmt(skin.reduce((s,o)=>s+o.t,0)));
console.log('sample skin:', skin.slice(0,10).map(o=>o.name).join(' | '));

// bounds of all
const mn=[1e9,1e9,1e9], mx=[-1e9,-1e9,-1e9];
for (const o of objs) for (let i=0;i<3;i++){ mn[i]=Math.min(mn[i],o.bb_min[i]); mx[i]=Math.max(mx[i],o.bb_max[i]); }
console.log('\nscene bounds', mn.map(x=>x.toFixed(3)), mx.map(x=>x.toFixed(3)));

// materials with color
console.log('\n== MATERIAL COLORS ==');
Object.entries(inv.materials).forEach(([k,v]) => console.log(k.padEnd(22), JSON.stringify(v.diffuse)));
