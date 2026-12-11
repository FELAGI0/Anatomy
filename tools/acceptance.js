// Приёмочный тест приложения: поднимает headless-браузер, проходит по ключевым
// сценариям и печатает PASS/FAIL. Работает против любого адреса — локального,
// прод-стека или задеплоенного VPS.
//
//   node tools/acceptance.js http://127.0.0.1:5173
//   node tools/acceptance.js http://127.0.0.1:8088 --keep-open
//
// Требуется установленный Microsoft Edge (или Chrome) в стандартном месте.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const URL_ARG = process.argv[2] || 'http://127.0.0.1:5173';
const KEEP_OPEN = process.argv.includes('--keep-open');
const PORT = 9333;

const EDGE_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findBrowser() {
  for (const p of EDGE_CANDIDATES) if (fs.existsSync(p)) return p;
  throw new Error('не нашёл Edge/Chrome в стандартных путях');
}

async function waitForTarget(timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      /* браузер ещё поднимается */
    }
    await sleep(300);
  }
  throw new Error('браузер не ответил по CDP');
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    const errors = [];
    ws.addEventListener('open', () =>
      resolve({
        errors,
        send(method, params = {}) {
          return new Promise((res, rej) => {
            const msgId = ++id;
            pending.set(msgId, { res, rej });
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
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error)));
        else res(msg.result);
        return;
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        errors.push(d.exception?.description || d.text);
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        errors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      }
      if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        errors.push(msg.params.entry.text);
      }
    });
  });
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

async function evaluate(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval error');
  return r.result.value;
}

async function waitFor(cdp, expression, timeoutMs = 30000, step = 400) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      if (await evaluate(cdp, expression)) return true;
    } catch {
      /* страница ещё грузится */
    }
    await sleep(step);
  }
  return false;
}

async function main() {
  const browser = findBrowser();  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'anatomi-acceptance-'));
  const proc = spawn(
    browser,
    [
      '--headless=new',
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
      '--hide-scrollbars',
      '--window-size=1600,900',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profile}`,
      URL_ARG,
    ],
    { stdio: 'ignore', detached: true },
  );

  let cdp;
  try {
    const wsUrl = await waitForTarget();
    cdp = await connect(wsUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Page.enable');

    // 1. страница и каталог
    const catalogOk = await waitFor(cdp, `!!(window.viewer && window.viewer.getCatalog())`, 40000);
    check('каталог загружен', catalogOk);
    if (!catalogOk) {
      const body = await evaluate(cdp, `document.body.innerText.slice(0,120)`).catch(() => '');
      console.log(`      страница: ${String(body).replace(/\s+/g, ' ').slice(0, 100)}`);
      return finish();
    }

    const counts = await evaluate(
      cdp,
      `(()=>{const c=window.viewer.getCatalog(); return {inst:c.instances.length, sys:c.systems.length};})()`,
    );
    check('структуры и системы', counts.inst > 2000 && counts.sys === 8, `${counts.inst} структур, ${counts.sys} систем`);

    // 2. скелет отрисован
    const skelOk = await waitFor(cdp, `window.viewer.systems.has('skeleton')`, 30000);
    check('скелет загружен', skelOk);

    // 3. выбор структуры кликом по её экранной позиции
    await evaluate(cdp, `window.viewer.resetView(); for(let i=0;i<30;i++) window.viewer.renderOnce(); 1`);
    const target = await evaluate(
      cdp,
      `(()=>{const v=window.viewer; const inst=[...v.instanceBySid.values()].find(i=>i.concept==='Humerus'&&i.side==='r') || [...v.instanceBySid.values()].find(i=>i.system==='skeleton');
        if(!inst) return null; const p=v.screenPosOf(inst.sid); return {sid:inst.sid, x:Math.round(p[0]), y:Math.round(p[1]), concept:inst.concept};})()`,
    );
    check('структура найдена для клика', !!target, target ? `${target.concept} @ ${target.x},${target.y}` : '');

    if (target) {
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await cdp.send('Input.dispatchMouseEvent', {
          type,
          x: target.x,
          y: target.y,
          button: 'left',
          clickCount: 1,
        });
      }
      const picked = await waitFor(cdp, `window.viewer.uniforms.uSelSid.value === ${target.sid}`, 5000);
      check('клик выбирает структуру', picked);

      const card = await evaluate(cdp, `document.querySelector('.card-title')?.innerText || ''`);
      check('карточка показывает название', card.length > 2, card.replace(/\n/g, ' '));
    }

    // 4. поиск
    await evaluate(
      cdp,
      `(()=>{const el=document.querySelector('.search input'); const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(el,'позвонок'); el.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`,
    );
    await sleep(600);
    const found = await evaluate(cdp, `document.querySelectorAll('.result').length`);
    check('поиск находит структуры', found > 0, `${found} результатов`);

    // 5. догрузка второй системы
    await evaluate(
      cdp,
      `(async()=>{await window.viewer.ensureSystem('muscles'); window.viewer.setSystemVisible('muscles', true); return 1;})()`,
    );
    const musclesOk = await evaluate(cdp, `window.viewer.systems.has('muscles')`);
    check('система грузится по требованию', musclesOk);

    // 6. рентген и разрез не роняют сцену
    await evaluate(cdp, `window.viewer.setXray(true); window.viewer.setClipEnabled(true); window.viewer.setClip('z',0.5); window.viewer.renderOnce(); 1`);
    const modes = await evaluate(
      cdp,
      `JSON.stringify({xray: window.viewer.uniforms.uXray.value, clip: window.viewer.uniforms.uClipOn.value})`,
    );
    const m = JSON.parse(modes);
    check('рентген и разрез включаются', m.xray === 1 && m.clip === 1);

    // 7. API правок
    const health = await evaluate(
      cdp,
      `(async()=>{try{const r=await fetch('/api/health'); const j=await r.json(); return j.ok===true;}catch(e){return false;}})()`,
    );
    check('API правок отвечает', health === true);

    // 8. нет ошибок в консоли страницы
    await sleep(800);
    const hardErrors = cdp.errors.filter((e) => !/favicon|404 \(Not Found\)/i.test(e));
    check('ошибок в консоли нет', hardErrors.length === 0, hardErrors.slice(0, 2).join(' | '));
  } finally {
    if (!KEEP_OPEN) {
      try {
        process.kill(-proc.pid);
      } catch {
        try {
          proc.kill();
        } catch {
          /* уже закрыт */
        }
      }
      try {
        fs.rmSync(profile, { recursive: true, force: true });
      } catch {
        /* профиль ещё занят — не критично */
      }
    }
  }

  finish();
}

function finish() {
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} проверок пройдено`);
  if (failed.length) {
    console.log('ПРОВАЛЕНО:');
    failed.forEach((f) => console.log('  -', f.name));
    process.exitCode = 1;
    return;
  }
  console.log('всё в порядке');
}

main().catch((e) => {
  console.error('ОШИБКА:', e.message);
  process.exitCode = 2;
});
