// Inspect a .glb: print JSON chunk summary (meshes, primitives, attributes, materials, images, sizes).
const fs = require('fs');
const path = process.argv[2];
const buf = fs.readFileSync(path);
const magic = buf.readUInt32LE(0);
if (magic !== 0x46546c67) throw new Error('not glb');
const version = buf.readUInt32LE(4);
const total = buf.readUInt32LE(8);
let off = 12;
const chunks = [];
while (off < total) {
  const len = buf.readUInt32LE(off);
  const type = buf.readUInt32LE(off + 4);
  chunks.push({ len, type, start: off + 8 });
  off += 8 + len;
}
const jsonChunk = chunks.find(c => c.type === 0x4e4f534a);
const json = JSON.parse(buf.slice(jsonChunk.start, jsonChunk.start + jsonChunk.len).toString('utf8'));

console.log('glb bytes', buf.length, 'version', version, 'chunks', chunks.map(c => c.len));
console.log('meshes', json.meshes?.length, 'nodes', json.nodes?.length, 'materials', json.materials?.length, 'images', json.images?.length, 'accessors', json.accessors?.length);

for (const m of json.meshes || []) {
  console.log('MESH', m.name, 'prims', m.primitives.length);
  for (const p of m.primitives) {
    const attrs = Object.entries(p.attributes).map(([k, v]) => `${k}:${v}`);
    const cnt = json.accessors[p.indices]?.count;
    console.log('  prim mat=' + p.material, 'idx=' + cnt, attrs.join(' '));
  }
}
console.log('MATERIALS', (json.materials || []).map(m => m.name));
console.log('extensionsUsed', json.extensionsUsed);
const acc = json.accessors || [];
const big = acc.map((a, i) => ({ i, n: a.count, t: a.type, c: a.componentType })).sort((a, b) => b.n - a.n).slice(0, 12);
console.log('biggest accessors', big);
if (json.images) console.log('images', json.images.map(i => ({ mime: i.mimeType, bv: i.bufferView })));
const bv = json.bufferViews || [];
console.log('bufferViews', bv.length, 'total bytes', bv.reduce((s, b) => s + b.byteLength, 0));
