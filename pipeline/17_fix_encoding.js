// Repair double-encoded (UTF-8 read as cp1251) cells in the term CSVs.
// The damage came from appending rows through PowerShell; the data itself is recoverable.
const fs = require('fs');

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

const files = ['D:/Anatomi/data/terms/manual.csv'];
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  let fixed = 0;
  const out = text.split(/\r?\n/).map((line) => {
    if (!line.trim()) return line;
    const cells = line.split(';').map((c) => {
      if (looksBroken(c)) {
        fixed++;
        return repair(c);
      }
      return c;
    });
    return cells.join(';');
  });
  fs.writeFileSync(file, out.join('\n'), 'utf8');
  console.log(file, 'repaired cells:', fixed);
}
