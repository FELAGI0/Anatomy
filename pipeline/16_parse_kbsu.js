// Parse the Russian-Latin somatic terminology list published by KBSU (2007).
// The document is paginated HTML with <table> rows: "Русский термин | Latin term".
const fs = require('fs');

const PAGES = [
  'https://studfile.net/preview/6328187/',
  'https://studfile.net/preview/6328187/page:2/',
  'https://studfile.net/preview/6328187/page:3/',
  'https://studfile.net/preview/6328187/page:4/',
];

const CYR = /[А-Яа-яЁё]/;
const LAT = /[A-Za-z]/;

const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
}

function stripTags(s) {
  return decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

async function main() {
  const pairs = new Map();
  let rows = 0;
  let parsedRows = 0;

  for (const url of PAGES) {
    const res = await fetch(url, {
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        accept: 'text/html',
      },
    });
    if (!res.ok) {
      console.log('skip', url, res.status);
      continue;
    }
    const html = await res.text();
    const tables = html.match(/<table[\s\S]*?<\/table>/gi) || [];
    console.log(url, 'tables:', tables.length);

    for (const table of tables) {
      const trs = table.match(/<tr[\s\S]*?<\/tr>/gi) || [];
      for (const tr of trs) {
        rows++;
        const cells = (tr.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) || []).map(stripTags);
        if (cells.length < 2) continue;
        const [a, b] = cells;
        if (!a || !b) continue;

        let ru = a;
        let la = b;
        if (!CYR.test(ru) || !LAT.test(la) || CYR.test(la)) continue;
        ru = ru.replace(/[.;:,]+$/, '').trim();
        la = la.replace(/[.;:,]+$/, '').trim();
        if (ru.replace(/[^А-Яа-яЁё]/g, '').length < 3) continue;
        if (la.replace(/[^A-Za-z]/g, '').length < 3) continue;
        if (la.split(' ').length > 7) continue;

        const key = norm(la);
        if (!key || key.length < 4) continue;
        parsedRows++;
        if (!pairs.has(key)) pairs.set(key, { latin: la, ru });
      }
    }
    await new Promise((r) => setTimeout(r, 800));
  }

  const lines = ['latin_norm;latin;ru;source'];
  for (const [k, v] of pairs) lines.push(`${k};${v.latin};${v.ru};kbsu`);
  fs.mkdirSync('D:/Anatomi/data/terms', { recursive: true });
  fs.writeFileSync('D:/Anatomi/data/terms/_kbsu.csv', lines.join('\n') + '\n', 'utf8');

  console.log('rows scanned', rows, 'pairs parsed', parsedRows, 'unique', pairs.size);
  [...pairs.values()].slice(0, 8).forEach((v) => console.log('  ', v.latin, '=>', v.ru));
}

main().catch((e) => {
  console.error('ERR', e.message);
  process.exitCode = 1;
});
