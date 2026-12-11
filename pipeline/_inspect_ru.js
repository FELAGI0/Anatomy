// Look at the raw shape of the Russian source files to improve the parser.
const fs = require('fs');
const path = require('path');

const dir = 'D:/Anatomi/_assets/terms/_ru_src';
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.txt'))) {
  const text = fs.readFileSync(path.join(dir, f), 'utf8');
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  console.log('===', f, lines.length, 'lines');
  // lines with both cyrillic and latin
  let both = 0;
  const samples = [];
  for (const l of lines) {
    if (/[а-яё]/i.test(l) && /[a-z]/i.test(l)) {
      both++;
      if (samples.length < 12) samples.push(l.trim().slice(0, 110));
    }
  }
  console.log('cyrillic+latin lines:', both);
  samples.forEach((s) => console.log('   ', s));
}
