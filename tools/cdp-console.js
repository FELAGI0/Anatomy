// Capture page console messages and uncaught exceptions while reloading.
// usage: node tools/cdp-console.js [url] [seconds]
const PORT = process.env.CDP_PORT || 9222;

async function main() {
  const url = process.argv[2] || 'http://127.0.0.1:5173/';
  const seconds = Number(process.argv[3] || 10);

  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const pages = list.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  const page = pages.find((p) => p.url.includes('5173')) || pages[0];
  if (!page) throw new Error('no page');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const msgId = ++id;
      pending.set(msgId, { resolve, reject });
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      console.log('EXCEPTION:', d.exception?.description || d.text, `@${d.url}:${d.lineNumber}`);
    }
    if (msg.method === 'Runtime.consoleAPICalled') {
      const text = msg.params.args
        .map((a) => a.value ?? a.description ?? a.type)
        .join(' ');
      console.log(`console.${msg.params.type}:`, text);
    }
    if (msg.method === 'Log.entryAdded') {
      const e = msg.params.entry;
      if (e.level === 'error' || e.level === 'warning') console.log(`log.${e.level}:`, e.text, e.url || '');
    }
  });

  await new Promise((r) => ws.addEventListener('open', r));
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Page.navigate', { url });
  await new Promise((r) => setTimeout(r, seconds * 1000));
  const body = await send('Runtime.evaluate', {
    expression: 'document.body.innerText.slice(0, 300)',
    returnByValue: true,
  });
  console.log('--- body text ---');
  console.log(body.result.value);
  ws.close();
}

main().catch((e) => {
  console.error('ERR', e.message);
  process.exitCode = 1;
});
