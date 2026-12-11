// Find strings that are UTF-8 text misdecoded as cp1251 and re-encoded (double encoding).
const fs = require('fs');
const path = require('path');

const dec = new TextDecoder('windows-1251');
const CP = new Map();
for (let b = 0; b < 256; b++) {
  const ch = dec.decode(Uint8Array.from([b]));
  if (!CP.has(ch)) CP.set(ch, b);
}
const utf8 = new TextDecoder('utf-8', { fatal: true });

function looksBroken(s) {
  if (!s || s.length < 4) return false;
  const caps = (s.match(/[РС]/g) || []).length;
  return caps / s.length > 0.15 && /[РС][РСРѕР°РµРё]/.test(s);
}

function repair(s) {
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const b = CP.get(s[i]);
    if (b === undefined) return s;
    bytes[i] = b;
  }
  try {
    return utf8.decode(bytes);
  } catch {
    return s;
  }
}

const files = [
  'D:/Anatomi/data/terms.json',
  'D:/Anatomi/data/terms/manual.csv',
  'D:/Anatomi/data/terms/manual_batch2.csv',
  'D:/Anatomi/apps/web/public/data/catalog.json',
].filter((f) => fs.existsSync(f));

for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const broken = new Set();
  if (file.endsWith('.json')) {
    const data = JSON.parse(text);
    const walk = (v) => {
      if (typeof v === 'string') {
        if (looksBroken(v)) broken.add(v);
      } else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(data);
  } else {
    for (const line of text.split(/\r?\n/)) {
      for (const cell of line.split(';')) {
        if (looksBroken(cell)) broken.add(cell);
      }
    }
  }
  console.log(`\n${path.basename(file)}: ${broken.size} подозрительных`);
  [...broken].slice(0, 8).forEach((b) => console.log('  ', b, '->', repair(b)));
}
