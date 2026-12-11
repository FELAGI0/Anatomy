import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnatomyViewer, type InstanceMeta } from './viewer/AnatomyViewer';
import { SYSTEMS, tissueOf } from './palette';
import CorrectionForm from './ui/CorrectionForm';

type Progress = { done: number; total: number; label: string };

const SYSTEM_LABEL = new Map(SYSTEMS.map((s) => [s.id, s]));

export default function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<AnatomyViewer | null>(null);

  const [progress, setProgress] = useState<Progress | null>({ done: 0, total: 8, label: 'старт' });
  const [download, setDownload] = useState<{ label: string; ratio: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [instances, setInstances] = useState<InstanceMeta[]>([]);
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<InstanceMeta | null>(null);
  const [query, setQuery] = useState('');
  const [isolate, setIsolate] = useState(false);
  const [xray, setXray] = useState(false);
  const [clipOn, setClipOn] = useState(false);
  const [clipAxis, setClipAxis] = useState<'x' | 'y' | 'z'>('z');
  const [clipT, setClipT] = useState(0.55);
  const [stats, setStats] = useState<{ tris: number; mb: number }>({ tris: 0, mb: 0 });
  const [panelOpen, setPanelOpen] = useState(() => typeof window === 'undefined' || window.innerWidth > 900);
  const [loadingSys, setLoadingSys] = useState<Record<string, boolean>>({});
  const [hover, setHover] = useState<{ inst: InstanceMeta; x: number; y: number } | null>(null);
  const [overridesCount, setOverridesCount] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const visibleRef = useRef<Record<string, boolean>>({});

  // --- init viewer
  useEffect(() => {
    if (!hostRef.current || viewerRef.current) return;
    const viewer = new AnatomyViewer(hostRef.current);
    viewerRef.current = viewer;
    (window as unknown as { viewer: AnatomyViewer }).viewer = viewer;

    viewer.onPick = (sid) => {
      const inst = sid != null ? viewer.getInstance(sid) : undefined;
      setSelected(inst ?? null);
      viewer.setSelected(sid);
    };

    viewer.onHover = (sid, x, y) => {
      if (sid == null) {
        setHover(null);
        return;
      }
      const inst = viewer.getInstance(sid);
      if (inst) setHover({ inst, x, y });
    };

    viewer.loadCatalog().then(async () => {
      const catalog = viewer.getCatalog();
      setInstances(catalog?.instances ?? []);
      const tris = catalog?.systems.reduce((a, s) => a + s.tris, 0) ?? 0;
      const bytes = catalog?.systems.reduce((a, s) => a + s.bytes, 0) ?? 0;
      setStats({ tris, mb: bytes / 1e6 });

      // only the default layers are downloaded up front; the rest load on demand
      const next: Record<string, boolean> = {};
      for (const s of SYSTEMS) next[s.id] = s.defaultOn;
      setVisible(next);

      for (const s of SYSTEMS.filter((x) => x.defaultOn)) {
        setProgress({ done: 0, total: 1, label: s.ru });
        await viewer.ensureSystem(s.id, (state, ratio) => {
          setDownload(state === 'ready' ? null : { label: s.ru, ratio: ratio ?? 0 });
        });
        viewer.setSystemVisible(s.id, true);
      }
      setDownload(null);
      setProgress(null);
      setReady(true);
      requestAnimationFrame(() => viewer.resize());

      // deep links: ?q=humerus&select=<sid>&system=muscles,vessels
      const params = new URLSearchParams(window.location.search);
      const sysParam = params.get('system');
      if (sysParam) {
        for (const id of sysParam.split(',').filter(Boolean)) {
          await viewer.ensureSystem(id);
          viewer.setSystemVisible(id, true);
          setVisible((prev) => ({ ...prev, [id]: true }));
        }
      }
      const sidParam = params.get('select');
      if (sidParam) {
        const sid = Number(sidParam);
        const inst = catalog?.instances.find((i) => i.sid === sid);
        if (inst) {
          await viewer.ensureSystem(inst.system);
          viewer.setSystemVisible(inst.system, true);
          setVisible((prev) => ({ ...prev, [inst.system]: true }));
          setSelected(inst);
          viewer.setSelected(inst.sid);
          viewer.focusInstance(inst.sid, true);
        }
      }
      const qParam = params.get('q');
      if (qParam) setQuery(qParam);

      // terminology corrections made in the app take priority over the bundled drafts
      try {
        const res = await fetch('/api/terms/overrides');
        if (res.ok) {
          const data = (await res.json()) as { concepts?: Record<string, { ru?: string; latin?: string }> };
          const concepts = data.concepts ?? {};
          const count = Object.keys(concepts).length;
          if (count) {
            viewer.applyTermOverrides(concepts);
            setInstances((prev) => prev.map((i) => ({ ...i, ...(concepts[i.concept] ?? {}) })));
            setSelected((prev) => (prev && concepts[prev.concept] ? { ...prev, ...concepts[prev.concept] } : prev));
            setOverridesCount(count);
          }
        }
      } catch {
        /* API optional: the atlas works without it */
      }
    }).catch((err) => {
      console.error('load failed', err);
      setProgress(null);
      setLoadError('Не удалось загрузить модель. Проверьте соединение и обновите страницу.');
    });

    return () => {
      viewer.dispose();
      viewerRef.current = null;
    };
  }, []);

  const toggleSystem = useCallback(async (id: string) => {
    const v = viewerRef.current;
    if (!v) return;
    const willShow = !(visibleRef.current[id] ?? false);
    setVisible((prev) => {
      const next = { ...prev, [id]: willShow };
      visibleRef.current = next;
      return next;
    });
    if (willShow && !v.hasSystem(id)) {
      const label = SYSTEMS.find((s) => s.id === id)?.ru ?? id;
      setLoadingSys((prev) => ({ ...prev, [id]: true }));
      await v.ensureSystem(id, (state, ratio) => {
        setDownload(state === 'ready' ? null : { label, ratio: ratio ?? 0 });
      });
      setDownload(null);
      setLoadingSys((prev) => ({ ...prev, [id]: false }));
    }
    v.setSystemVisible(id, willShow);
  }, []);

  const pickInstance = useCallback(async (inst: InstanceMeta) => {
    const v = viewerRef.current;
    if (!v) return;
    if (!v.hasSystem(inst.system)) {
      const label = SYSTEMS.find((s) => s.id === inst.system)?.ru ?? inst.system;
      setLoadingSys((prev) => ({ ...prev, [inst.system]: true }));
      await v.ensureSystem(inst.system, (state, ratio) => {
        setDownload(state === 'ready' ? null : { label, ratio: ratio ?? 0 });
      });
      setDownload(null);
      setLoadingSys((prev) => ({ ...prev, [inst.system]: false }));
    }
    setVisible((prev) => {
      if (prev[inst.system]) return prev;
      const next = { ...prev, [inst.system]: true };
      visibleRef.current = next;
      v.setSystemVisible(inst.system, true);
      return next;
    });
    setSelected(inst);
    v.setSelected(inst.sid);
    v.focusInstance(inst.sid);
    if (window.innerWidth <= 900) setPanelOpen(false);
  }, []);

  useEffect(() => {
    viewerRef.current?.setIsolate(isolate);
  }, [isolate]);
  useEffect(() => {
    viewerRef.current?.setXray(xray);
  }, [xray]);
  useEffect(() => {
    const v = viewerRef.current;
    if (!v) return;
    v.setClipEnabled(clipOn);
    if (clipOn) v.setClip(clipAxis, clipT);
  }, [clipOn, clipAxis, clipT]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: InstanceMeta[] = [];
    for (const inst of instances) {
      const hay = `${inst.ru ?? ''} ${inst.latin ?? ''} ${inst.concept}`.toLowerCase();
      if (hay.includes(q)) out.push(inst);
    }
    // real structures first, attachment patches after, biggest first inside each group
    out.sort((a, b) => {
      const ai = a.system === 'insertions' ? 1 : 0;
      const bi = b.system === 'insertions' ? 1 : 0;
      if (ai !== bi) return ai - bi;
      return b.srcTris - a.srcTris;
    });
    return out.slice(0, 200);
  }, [query, instances]);

  const title = selected ? selected.ru || selected.latin || selected.concept : null;
  const tissue = selected ? tissueOf(tissueIdOf(selected)) : null;

  const muscleInstance = useMemo(() => {
    if (!selected?.parentConcept) return null;
    const sameSide = instances.find(
      (i) => i.concept === selected.parentConcept && i.system === 'muscles' && i.side === selected.side,
    );
    return sameSide ?? instances.find((i) => i.concept === selected.parentConcept && i.system === 'muscles') ?? null;
  }, [selected, instances]);

  return (
    <div className="app">
      <header className="topbar">
        <button className="menu-btn" onClick={() => setPanelOpen((v) => !v)} aria-label="Системы">
          ☰
        </button>
        <div className="brand">
          <span className="brand-mark" />
          <div>
            <div className="brand-title">Анатомия 3D</div>
            <div className="brand-sub">интерактивный атлас · ВГМУ</div>
          </div>
        </div>

        <div className="search">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск: лопатка, scapula, плечевая…"
            spellCheck={false}
          />
          {query && (
            <button className="search-clear" onClick={() => setQuery('')} aria-label="Очистить">
              ×
            </button>
          )}
        </div>

        <div className="modes">
          <button className={isolate ? 'chip on' : 'chip'} onClick={() => setIsolate((v) => !v)}>
            Изоляция
          </button>
          <button className={xray ? 'chip on' : 'chip'} onClick={() => setXray((v) => !v)}>
            Рентген
          </button>
          <button className={clipOn ? 'chip on' : 'chip'} onClick={() => setClipOn((v) => !v)}>
            Разрез
          </button>
        </div>
      </header>

      <main className="stage">
        <aside className={panelOpen ? 'panel left' : 'panel left collapsed'}>
          <div className="panel-head">
            <span>Системы</span>
            <button className="ghost" onClick={() => setPanelOpen((v) => !v)}>
              {panelOpen ? '‹' : '›'}
            </button>
          </div>
          <div className="systems">
            {SYSTEMS.map((s) => (
              <label key={s.id} className={visible[s.id] ? 'sys on' : 'sys'}>
                <input type="checkbox" checked={!!visible[s.id]} onChange={() => toggleSystem(s.id)} />
                <span className="dot" style={{ background: systemColor(s.id) }} />
                <span className="sys-name">{s.ru}</span>
                {loadingSys[s.id] && <span className="sys-spinner" />}
              </label>
            ))}
          </div>

          {query && (
            <div className="results">
              <div className="results-head">Найдено: {filtered.length}</div>
              {filtered.map((inst) => (
                <button key={inst.sid} className="result" onClick={() => pickInstance(inst)}>
                  <span className="res-ru">
                    {inst.ru || inst.concept}
                    {inst.side !== 'm' && <em className="side">{inst.side === 'l' ? ' лев.' : ' прав.'}</em>}
                    {inst.system === 'insertions' && <em className="side"> · прикрепление</em>}
                  </span>
                  <span className="res-lat">{inst.latin || inst.concept}</span>
                </button>
              ))}
              {filtered.length === 0 && <div className="empty">Ничего не найдено</div>}
            </div>
          )}
        </aside>

        <div className="viewport" ref={hostRef}>
          {hover && (
            <div className="tooltip" style={{ left: hover.x, top: hover.y }}>
              <span className="tt-ru">{hover.inst.ru || hover.inst.concept}</span>
              {hover.inst.latin && <span className="tt-la">{hover.inst.latin}</span>}
            </div>
          )}
          {(progress || download) && (
            <div className="loader">
              <div className="loader-ring" />
              <div className="loader-text">
                {download
                  ? `Загрузка: ${download.label} · ${Math.round(download.ratio * 100)}%`
                  : `Загрузка · ${progress?.done ?? 0}/${progress?.total ?? 1}`}
              </div>
              <div className="loader-bar">
                <div
                  style={{
                    width: `${Math.round(
                      (download ? download.ratio : (progress?.done ?? 0) / Math.max(progress?.total ?? 1, 1)) * 100,
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {loadError && (
            <div className="loader">
              <div className="loader-error">{loadError}</div>
              <button className="primary" onClick={() => window.location.reload()}>
                Обновить
              </button>
            </div>
          )}

          {ready && (
            <div className="viewbar">
              {(['front', 'back', 'left', 'right', 'top'] as const).map((v) => (
                <button key={v} className="ghost" onClick={() => viewerRef.current?.setView(v)}>
                  {viewLabel(v)}
                </button>
              ))}
              <button className="ghost" onClick={() => viewerRef.current?.resetView()}>
                Сброс
              </button>
            </div>
          )}

          {clipOn && (
            <div className="clipbar">
              <div className="clip-axes">
                {(['x', 'y', 'z'] as const).map((a) => (
                  <button
                    key={a}
                    className={clipAxis === a ? 'ghost on' : 'ghost'}
                    onClick={() => setClipAxis(a)}
                  >
                    {a === 'x' ? 'сагитт.' : a === 'y' ? 'гориз.' : 'фронт.'}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={clipT}
                onChange={(e) => setClipT(Number(e.target.value))}
              />
            </div>
          )}

          {selected && (
            <div className="card">
              <button className="card-close" onClick={() => { setSelected(null); viewerRef.current?.setSelected(null); }}>
                ×
              </button>
              <div className="card-kicker">
                <span className="dot" style={{ background: systemColor(selected.system) }} />
                {SYSTEM_LABEL.get(selected.system)?.ru ?? selected.system}
                {tissue && <span className="tissue">{tissue.ru}</span>}
              </div>
              <h2 className="card-title">
                {selected.system === 'insertions' && <span className="kind">место прикрепления</span>}
                {title}
                {selected.side !== 'm' && <span className="side-tag">{selected.side === 'l' ? 'левая' : 'правая'}</span>}
              </h2>
              {selected.ru && selected.latin && <div className="card-latin">{selected.latin}</div>}
              <div className="card-en">
                {selected.concept}
                {selected.ta2 ? ` · ${selected.ta2}` : ''}
              </div>
              <div className="card-source">{sourceLabel(selected.source)}</div>
              {selected.summary && (
                <div className="card-summary">
                  <p>{selected.summary}</p>
                </div>
              )}
              <div className="card-rows">
                {selected.ta2 && (
                  <div className="row">
                    <span>ID TA2</span>
                    <b>{selected.ta2}</b>
                  </div>
                )}
                <div className="row">
                  <span>Треугольников</span>
                  <b>{selected.srcTris.toLocaleString('ru-RU')}</b>
                </div>
                <div className="row">
                  <span>Частей</span>
                  <b>{selected.parts}</b>
                </div>
              </div>
              <div className="card-actions">
                <button className="primary" onClick={() => viewerRef.current?.focusInstance(selected.sid)}>
                  Приблизить
                </button>
                <button
                  className="primary ghost-style"
                  onClick={() => {
                    setIsolate((v) => !v);
                  }}
                >
                  {isolate ? 'Показать всё' : 'Только эта структура'}
                </button>
                {muscleInstance && (
                  <button className="primary ghost-style" onClick={() => pickInstance(muscleInstance)}>
                    Показать мышцу
                  </button>
                )}
              </div>

              <CorrectionForm
                inst={selected}
                onApplied={(concept, patch) => {
                  viewerRef.current?.applyTermOverrides({ [concept]: patch });
                  setInstances((prev) => prev.map((i) => (i.concept === concept ? { ...i, ...patch } : i)));
                  setSelected((prev) => (prev && prev.concept === concept ? { ...prev, ...patch } : prev));
                  setOverridesCount((c) => c + 1);
                }}
              />
              <div className="card-draft">Название — черновик: проверьте по методичке</div>
            </div>
          )}
        </div>
      </main>

      <footer className="statusbar">
        <span>{stats.tris.toLocaleString('ru-RU')} треугольников</span>
        <span>{stats.mb.toFixed(1)} МБ моделей</span>
        {overridesCount > 0 && <span className="corrections-live">правок: {overridesCount}</span>}
        <span className="grow" />
        <span className="hint">ЛКМ — вращать · колесо — зум · ПКМ — сдвиг · клик — выбрать структуру</span>
      </footer>
    </div>
  );
}

function sideLabel(side: string): string {
  return side === 'l' ? 'левая сторона' : side === 'r' ? 'правая сторона' : '';
}

function sourceLabel(source?: string): string {
  if (!source) return '';
  const parts = String(source).split('+');
  const labels: string[] = [];
  for (const p of parts) {
    if (p === 'ta2') labels.push('латынь: TA2');
    else if (p === 'za-lexicon') labels.push('латынь: Z-Anatomy');
    else if (p === 'vgmu') labels.push('рус.: методичка ВГМУ');
    else if (p === 'wikidata') labels.push('рус.: Wikidata');
    else if (p === 'dictionary') labels.push('рус.: учебный глоссарий');
    else if (p === 'seed' || p === 'manual') labels.push('рус.: ручная выверка');
    else if (p === 'composed') labels.push('рус.: составное');
    else if (p === 'review') labels.push('проверено');
  }
  return labels.join(' · ');
}

function tissueIdOf(inst: InstanceMeta): number {
  const map: Record<string, number> = {
    Bone: 1, Cartilage: 2, Teeth: 3, Ligament: 4, Muscles: 5,
    'Muscular origin': 6, 'Muscular ending': 7, Artery: 8, Vein: 9,
    Nerve: 10, Brain: 11, Nucleus: 12, 'White matter': 13, Cerebellum: 14,
    LCR: 15, Organ: 16, Mucosa: 17, Gland: 18, Intestine: 19, Lung: 20,
    Bronchi: 21, Ductus: 22, Peritoneum: 23, Skin: 24, 'Skin-in': 25,
    Eye: 26, Cornea: 27, Black: 28, Default: 29,
  };
  return map[inst.materials[0]] ?? 29;
}

function systemColor(id: string): string {
  switch (id) {
    case 'skeleton':
      return '#e7dcc6';
    case 'joints':
      return '#cfd9b4';
    case 'muscles':
      return '#b04a3f';
    case 'insertions':
      return '#8fbf9f';
    case 'vessels':
      return '#c03a2b';
    case 'nervous':
      return '#e6c245';
    case 'viscera':
      return '#c98f4e';
    case 'regions':
      return '#e0bda8';
    default:
      return '#9aa4b2';
  }
}

function viewLabel(v: string): string {
  return { front: 'Спереди', back: 'Сзади', left: 'Слева', right: 'Справа', top: 'Сверху' }[v] ?? v;
}
