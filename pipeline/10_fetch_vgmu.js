// Download the archived VGMU (Burdenko) anatomy guidelines from the Wayback Machine.
// Wayback rate-limits aggressively: one request at a time with backoff.
const fs = require('fs');
const path = require('path');

const LIST = 'D:/Anatomi/_assets/terms/_vrn_pdfs.txt';
const OUT = 'D:/Anatomi/_assets/terms/_vrn_pdf';
fs.mkdirSync(OUT, { recursive: true });

const urls = fs
  .readFileSync(LIST, 'utf8')
  .split(/\r?\n/)
  .map((s) => s.trim())
  .filter((s) => s && s.endsWith('.pdf'))
  .filter((s) => /guidelines/i.test(s));

console.log('candidate pdfs', urls.length);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithTimeout(url, ms = 90000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal, redirect: 'follow' });
  } finally {
    clearTimeout(t);
  }
}

async function main() {
  let ok = 0;
  let fail = 0;
  let skipped = 0;
  for (const orig of urls) {
    const name = orig.split('/').pop();
    const dest = path.join(OUT, name);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 5000) { skipped++; continue; }

    const wayback = `https://web.archive.org/web/2020id_/${orig}`;
    let done = false;
    for (let attempt = 0; attempt < 4 && !done; attempt++) {
      try {
        const res = await fetchWithTimeout(wayback);
        if (res.status === 429) {
          const wait = 8000 * (attempt + 1);
          console.log('429, waiting', wait, 'ms');
          await sleep(wait);
          continue;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 2000) throw new Error('too small');
        fs.writeFileSync(dest, buf);
        ok++;
        done = true;
        console.log('ok', name, (buf.length / 1024).toFixed(0) + 'KB');
      } catch (e) {
        if (attempt === 3) {
          fail++;
          console.log('fail', name, e.message);
        } else {
          await sleep(4000);
        }
      }
    }
    await sleep(3500);
  }
  console.log('downloaded', ok, 'skipped', skipped, 'failed', fail);
}

main().catch((e) => {
  console.error('ERR', e.message);
  process.exitCode = 1;
});
