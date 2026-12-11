// Minimal Chrome DevTools Protocol driver: evaluate JS in the page and take screenshots.
// Node 24 has a global WebSocket, so no dependencies are needed.
//
// usage:
//   node tools/cdp.js eval "expr"
//   node tools/cdp.js shot out.png [width height]
//   node tools/cdp.js nav "http://..."
//   node tools/cdp.js click x y

const PORT = process.env.CDP_PORT || 9222;

async function getPage() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  const list = await res.json();
  const pages = list.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!pages.length) throw new Error('no page target');
  const preferred =
    pages.find((p) => (process.env.CDP_URL_MATCH || '5173') && p.url.includes(process.env.CDP_URL_MATCH || '5173')) ||
    pages[0];
  return preferred.webSocketDebuggerUrl;
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    ws.addEventListener('open', () =>
      resolve({
        send(method, params = {}) {
          return new Promise((res2, rej2) => {
            const msgId = ++id;
            pending.set(msgId, { res2, rej2 });
            ws.send(JSON.stringify({ id: msgId, method, params }));
          });
        },
        close: () => ws.close(),
      }),
    );
    ws.addEventListener('error', reject);
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { res2, rej2 } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej2(new Error(JSON.stringify(msg.error)));
        else res2(msg.result);
      }
    });
  });
}

async function main() {
  const [, , cmd, ...args] = process.argv;
  const wsUrl = await getPage();
  const cdp = await connect(wsUrl);

  if (cmd === 'eval') {
    const expression = args.join(' ');
    const r = await cdp.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      allowUnsafeEvalBlockedByCSP: true,
    });
    if (r.exceptionDetails) {
      console.error('EXCEPTION', JSON.stringify(r.exceptionDetails, null, 1));
      process.exitCode = 1;
    } else {
      console.log(JSON.stringify(r.result.value, null, 1));
    }
  } else if (cmd === 'shot') {
    const [out, w, h] = args;
    if (w && h) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: Number(w),
        height: Number(h),
        deviceScaleFactor: 1,
        mobile: false,
      });
      await new Promise((r) => setTimeout(r, 400));
    }
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const fs = await import('node:fs');
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
    console.log('wrote', out);
  } else if (cmd === 'nav') {
    await cdp.send('Page.navigate', { url: args[0] });
    await new Promise((r) => setTimeout(r, 500));
    console.log('navigated');
  } else if (cmd === 'text') {
    const text = args.join(' ');
    await cdp.send('Runtime.evaluate', { expression: `document.querySelector('${process.env.TEXT_SELECTOR || '.search input'}')?.focus()` });
    await cdp.send('Input.insertText', { text });
    console.log('typed', text);
  } else if (cmd === 'click') {
    const [x, y] = args.map(Number);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    console.log('clicked', x, y);
  } else {
    console.error('unknown command');
    process.exitCode = 2;
  }
  cdp.close();
}

main().catch((e) => {
  console.error('ERR', e.message);
  process.exitCode = 1;
});
