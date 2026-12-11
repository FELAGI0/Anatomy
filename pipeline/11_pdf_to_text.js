// Extract text from the VGMU guideline PDFs, keeping visual line structure.
// pdfjs is ESM-only, so it is loaded dynamically.
const fs = require('fs');
const path = require('path');

const DIR = 'D:/Anatomi/_assets/terms/_vrn_pdf';
const OUT = 'D:/Anatomi/_assets/terms/_vrn_txt';

// These PDFs embed Cyrillic through a font whose ToUnicode table is effectively
// UTF-8 bytes reinterpreted as cp1251. Undo that round-trip.
const CP1251_DECODE = new Map();
{
  const dec = new TextDecoder('windows-1251');
  for (let b = 0; b < 256; b++) {
    const ch = dec.decode(Uint8Array.from([b]));
    if (!CP1251_DECODE.has(ch)) CP1251_DECODE.set(ch, b);
  }
}
const utf8 = new TextDecoder('utf-8', { fatal: false });

function fixMojibake(s) {
  const cyrCap = (s.match(/[РС]/g) || []).length;
  if (s.length < 6 || cyrCap / s.length < 0.12) return s;
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const b = CP1251_DECODE.get(s[i]);
    if (b === undefined) return s;
    bytes[i] = b;
  }
  const fixed = utf8.decode(bytes);
  const bad = (fixed.match(/\uFFFD/g) || []).length;
  return bad > fixed.length * 0.1 ? s : fixed;
}

async function main() {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  fs.mkdirSync(OUT, { recursive: true });

  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.pdf'));
  console.log('pdfs', files.length);

  for (const file of files) {
    const src = path.join(DIR, file);
    const dest = path.join(OUT, file.replace(/\.pdf$/, '.txt'));
    if (fs.existsSync(dest)) continue;

    try {
      const data = new Uint8Array(fs.readFileSync(src));
      const doc = await pdfjs.getDocument({ data, useSystemFonts: true, isEvalSupported: false }).promise;
      const lines = [];
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        const rows = new Map();
        for (const item of content.items) {
          if (!item.str || !item.transform) continue;
          const y = Math.round(item.transform[5]);
          const x = item.transform[4];
          if (!rows.has(y)) rows.set(y, []);
          rows.get(y).push({ x, str: fixMojibake(item.str) });
        }
        const ys = [...rows.keys()].sort((a, b) => b - a);
        for (const y of ys) {
          const parts = rows.get(y).sort((a, b) => a.x - b.x).map((i) => i.str);
          const line = parts.join(' ').replace(/\s+/g, ' ').trim();
          if (line) lines.push(line);
        }
        lines.push('');
      }
      fs.writeFileSync(dest, lines.join('\n'), 'utf8');
      console.log('ok', file, doc.numPages, 'pages,', lines.length, 'lines');
    } catch (e) {
      console.log('fail', file, e.message);
    }
  }
}

main().catch((e) => {
  console.error('ERR', e.message);
  process.exitCode = 1;
});
