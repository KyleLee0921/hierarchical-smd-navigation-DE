import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { backend } from './editor/backend';
import { DiagramCanvas } from './editor/DiagramCanvas';
import { demoIndex, openPreset, presets } from './editor/presets';
import { openExternalGraph, openSavedDocument, runAutoLayout, trackLatestRequest, type OpenedDocument } from './editor/session';
import { useDiagramInteraction } from './editor/useDiagramInteraction';
import {
  collectViews, defaultView, documentForSave, DOCUMENT_STORAGE_PREFIX, getBrowserStorage,
  makeSubmachineWindowUrl, newId, persistSharedDocument, persistWindowView, readWindowBootstrap,
} from './editor/windowSession';
import type { DiagramViewState, LayoutComparison, LayoutMetrics, StateMachineDocument } from './types/graph';
import { DisplayMenu } from './ui/DisplayMenu';
import { Hierarchy } from './ui/Hierarchy';
import { MetricsPanel } from './ui/MetricsPanel';
import { FileTools, Toolbar } from './ui/Toolbar';

const SAVE_FILE_NAME = 'state-machine-layout.json';
const localFile = window.location.protocol === 'file:';

function initialSession() {
  const storage = getBrowserStorage();
  const search = localFile ? location.hash.slice(1) : location.search;
  const initial = readWindowBootstrap(search, storage ?? { getItem: () => null, setItem: () => {} });
  const fresh = !new URLSearchParams(search).has('smdDoc');
  if (fresh) initial.document = openPreset(presets[demoIndex]).doc;
  return { ...initial, storage, fresh };
}

export function App() {
  const [initial] = useState(initialSession);
  const { storage } = initial;
  const [{ sessionId, viewId }, setSession] = useState({ sessionId: initial.sessionId, viewId: initial.viewId });
  const [doc, setDocState] = useState(initial.document);
  const [comparison, setComparison] = useState<LayoutComparison | null>(null);
  const [panel, setPanel] = useState(() => window.innerWidth >= 960);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 960px)');
    const adapt = () => setPanel(desktop.matches);
    desktop.addEventListener('change', adapt);
    return () => desktop.removeEventListener('change', adapt);
  }, []);
  const [status, setStatus] = useState({
    text: !initial.document ? '找不到此視窗的圖形，請開啟存檔或載入範例。' :
      initial.fresh ? '已開啟三層訂單範例' : '已還原視窗',
    isError: !initial.document,
  });
  const notify = useCallback((text: string) => setStatus({ text, isError: false }), []);
  const fail = (action: string, error: unknown) =>
    setStatus({ text: `${action}失敗：${error instanceof Error ? error.message : String(error)}`, isError: true });
  const [storageWarning, setStorageWarning] = useState(!storage);
  const dirty = useRef(initial.fresh);
  const setDoc = useCallback((next: StateMachineDocument) => {
    dirty.current = true;
    setDocState(next);
  }, []);
  const persistView = useCallback((view: DiagramViewState) => {
    if (!storage) return;
    try { persistWindowView(storage, sessionId, viewId, view); } catch { setStorageWarning(true); }
  }, [storage, sessionId, viewId]);
  const openSubmachine = (regionId: string) => {
    if (!doc || !storage) return fail('開啟新視窗', '瀏覽器未允許本機儲存，請改用階層導覽。');
    try {
      // Reading an existing snapshot must not overwrite a newer edit from a sibling.
      if (dirty.current || !storage.getItem(DOCUMENT_STORAGE_PREFIX + sessionId)) persistSharedDocument(storage, sessionId, doc);
      const url = makeSubmachineWindowUrl(location.href, sessionId, newId(), regionId);
      const popup = window.open(url, '_blank', 'popup,width=1100,height=780');
      if (popup) popup.opener = null;
      else fail('開啟新視窗', '請允許彈出式視窗，或使用階層導覽。');
    } catch (error) { fail('開啟新視窗', error); }
  };

  const editor = useDiagramInteraction(doc, setDoc, notify, {
    initialView: initial.view, persistView, onOpenSubmachine: openSubmachine,
  });
  const fitInitial = useRef(Boolean(initial.document && !initial.hasSavedView));
  useLayoutEffect(() => {
    if (fitInitial.current && doc) {
      fitInitial.current = false;
      editor.fitToView(doc, initial.view);
    }
  }, [doc, editor.fitToView, initial.view]);

  // A drag can produce hundreds of intermediate models. Only publish its final
  // geometry. Updates received from another window are never echoed back.
  useEffect(() => {
    if (!storage || !doc || editor.isDragging || !dirty.current) return;
    try {
      persistSharedDocument(storage, sessionId, doc);
      dirty.current = false;
    } catch { setStorageWarning(true); }
  }, [storage, sessionId, doc, editor.isDragging]);
  useEffect(() => {
    const url = new URL(location.href);
    const params = localFile ? new URLSearchParams() : url.searchParams;
    params.set('smdDoc', sessionId);
    params.set('smdView', viewId);
    if (editor.focusedSubmachineId) params.set('submachine', editor.focusedSubmachineId);
    else params.delete('submachine');
    if (localFile) url.hash = params.toString();
    if (url.href !== location.href) window.history.replaceState(window.history.state, '', url);
  }, [sessionId, viewId, editor.focusedSubmachineId]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== DOCUMENT_STORAGE_PREFIX + sessionId || !event.newValue || dirty.current) return;
      try {
        const next = backend.loadSavedDocument(event.newValue);
        if (editor.focusedSubmachineId && !next.regions.some(r => r.id === editor.focusedSubmachineId)) {
          editor.reset();
          editor.setViewState(defaultView());
          editor.fitToView(next, defaultView());
        }
        setDocState(next);
        setComparison(null);
      } catch { fail('同步圖形', '無法讀取其他視窗的資料。'); }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [sessionId, editor.focusedSubmachineId, editor.fitToView, editor.reset, editor.setViewState]);

  const lastMetrics = useRef<LayoutMetrics | null>(null);
  const metrics = useMemo(() => {
    if (!doc || !panel) return null;
    if (editor.isDragging && lastMetrics.current) return lastMetrics.current;
    lastMetrics.current = backend.evaluateLayout(doc);
    return lastMetrics.current;
  }, [doc, editor.isDragging, panel]);

  const [startOpenRequest] = useState(trackLatestRequest);
  const open = (action: string, produce: () => OpenedDocument) => {
    try {
      const opened = produce();
      const presentation = opened.doc.presentation;
      const activeId = presentation?.activeViewId ?? Object.keys(presentation?.views ?? {})[0];
      const savedView = activeId ? presentation?.views[activeId] : undefined;
      // Opening a different file detaches this window only. Existing popups keep
      // their document, edits and viewport even when a new file reuses region IDs.
      const id = newId();
      setSession({ sessionId: id, viewId: activeId ?? 'main-' + id });
      setDoc(opened.doc);
      setComparison(opened.comparison);
      editor.reset();
      editor.setViewState(savedView ?? defaultView());
      if (!savedView) editor.fitToView(opened.doc, defaultView());
      notify(opened.notice ?? `${action}完成`);
    } catch (error) { fail(action, error); }
  };
  const openFile = (action: string, file: File, parse: (text: string) => OpenedDocument) => {
    const isLatest = startOpenRequest();
    file.text().then(
      text => { if (isLatest()) open(action, () => parse(text)); },
      error => { if (isLatest()) fail(action, error); },
    );
  };
  const loadPreset = (index: number) => {
    startOpenRequest();
    open('載入範例', () => openPreset(presets[index]));
  };
  const layout = () => {
    if (!doc) return;
    try {
      const result = runAutoLayout(doc);
      editor.reset();
      setDoc(result.doc);
      setComparison(result.comparison);
      editor.fitToView(result.doc);
      notify('已重新排版');
    } catch (error) { fail('排版', error); }
  };
  const save = () => {
    if (!doc) return;
    const views = collectViews(storage, sessionId, doc);
    views[viewId] = editor.viewState;
    const saved = documentForSave(doc, views, viewId);
    const url = URL.createObjectURL(new Blob([backend.exportDocument(saved)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = SAVE_FILE_NAME;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`已匯出 ${SAVE_FILE_NAME}`);
  };
  const showView = (view: DiagramViewState, fit = false) => {
    editor.reset();
    editor.setViewState(view);
    if (doc && fit) editor.fitToView(doc, view);
    editor.svgRef.current?.focus();
    if (window.innerWidth < 960) setPanel(false);
  };
  const focus = doc?.regions.find(r => r.id === editor.focusedSubmachineId);
  const title = focus?.label ?? focus?.id ?? (typeof doc?.metadata?.name === 'string' ? doc.metadata.name : '完整狀態機');
  useEffect(() => { document.title = title + ' · 階層狀態機'; }, [title]);
  const modeHint = editor.mode === 'add-state' ? '點畫布放置狀態，按 Esc 取消' :
    editor.mode === 'add-transition' ? (editor.pendingSource ? '點選目標狀態，按 Esc 取消' : '點選來源狀態，按 Esc 取消') :
      '拖曳空白處平移　·　滾輪縮放　·　右鍵操作子機　·　1 / 2 / 3 切換階層';

  return <div className="app-shell">
    <header className="app-header">
      <div className="brand">
        <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect width="32" height="32" rx="9" fill="#1759cf"/>
          <g stroke="white" strokeWidth="1.8"><rect x="6" y="7" width="13" height="12" rx="3"/>
            <rect x="13" y="13" width="13" height="12" rx="3" fill="#1759cf"/></g>
          <path d="M17 19h5" stroke="white" strokeWidth="2" strokeLinecap="round"/>
        </svg>
        <h1>階層狀態機</h1>
      </div>
      <span className="doc-title" title={title}>{title}</span>
      <FileTools hasDocument={!!doc} onSave={save}
        onImportExternal={file => openFile('匯入外部 JSON', file, openExternalGraph)}
        onLoadSaved={file => openFile('載入儲存檔', file, openSavedDocument)} />
    </header>
    <div className="tool-row">
      <Toolbar presetNames={presets.map(p => p.name)} hasDocument={!!doc} mode={editor.mode}
        onLoadPreset={loadPreset} onAutoLayout={layout} onModeChange={editor.setMode}
        hierarchyDepth={editor.viewState.hierarchyDepth} onHierarchyDepthChange={editor.setHierarchyDepth}
        focusedSubmachine={!!focus} showExternalConnections={editor.showExternalConnections}
        onToggleExternalConnections={editor.toggleExternalConnections} />
      <button className="panel-switch" aria-expanded={panel} onClick={() => setPanel(!panel)}>{panel ? '收起側欄' : '階層導覽'}</button>
    </div>
    <main className="app-main">
      <section className="canvas-area">
        <DiagramCanvas svgRef={editor.svgRef} graph={editor.graph} viewport={editor.viewport}
          selection={editor.selection} mode={editor.mode} pendingSource={editor.pendingSource} handlers={editor.handlers}/>
        {!doc && <p className="canvas-hint">請載入範例或匯入 JSON</p>}
        {doc && <div className="zoom-tools">
          <button aria-label="縮小" onClick={() => editor.zoomBy(1/1.25)}>−</button>
          <output aria-label="縮放比例">{Math.round(editor.viewport.scale * 100)}%</output>
          <button aria-label="放大" onClick={() => editor.zoomBy(1.25)}>＋</button>
          <button onClick={() => { editor.fitToView(doc); editor.svgRef.current?.focus(); }}>符合畫面</button>
        </div>}
        {editor.menu && <DisplayMenu menu={editor.menu} onAction={editor.runMenuAction} onClose={editor.dismissMenu} />}
      </section>
      {panel && <aside className="sidebar" aria-label="導覽與統計">
        {doc && <Hierarchy doc={doc} graph={editor.graph} focus={editor.focusedSubmachineId}
          onFocus={id => showView(defaultView(id), true)} onOpen={openSubmachine} onRestore={view => showView(view)} />}
        <section className="legend">
          <h2>顯示模式</h2>
          <div><i className="expanded"/>展開<i className="collapsed"/>收合</div>
          <div><i className="faded"/>淡化<i className="hidden"/>隱藏</div>
          <div><i className="compact"/>緊湊展開</div>
          <p>在子機邊界按右鍵切換模式。收合後可選擇緊湊展開，再用滾輪放大內容。</p>
        </section>
        <MetricsPanel current={metrics} comparison={comparison} />
      </aside>}
    </main>
    <footer className="status-bar">
      <span role="status" className={status.isError ? 'error' : undefined}>{status.text}</span>
      {storageWarning ? <span className="error">無法自動儲存，請匯出 JSON。</span> : <span className="mode-hint">{modeHint}</span>}
    </footer>
  </div>;
}
