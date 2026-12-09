import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { backend } from './editor/backend';
import { DiagramCanvas } from './editor/DiagramCanvas';
import { openPreset, presets } from './editor/presets';
import {
  openExternalGraph,
  openSavedDocument,
  runAutoLayout,
  trackLatestRequest,
  type OpenedDocument,
} from './editor/session';
import { useDiagramInteraction } from './editor/useDiagramInteraction';
import {
  documentForSave,
  defaultView,
  makeSubmachineWindowUrl,
  parseStoredView,
  persistSharedDocument,
  persistWindowView,
  readWindowBootstrap,
  VIEW_STORAGE_PREFIX,
} from './editor/windowSession';
import type { LayoutComparison, LayoutMetrics, StateMachineDocument } from './types/graph';
import { MetricsPanel } from './ui/MetricsPanel';
import { Toolbar } from './ui/Toolbar';

const SAVE_FILE_NAME = 'state-machine-layout.json';

export function App() {
  const [bootstrap] = useState(() => readWindowBootstrap(window.location.search, window.localStorage));
  const [doc, setDocState] = useState<StateMachineDocument | null>(bootstrap.document);
  const [comparison, setComparison] = useState<LayoutComparison | null>(null);
  const [status, setStatus] = useState({ text: '載入範例或匯入 JSON 開始。', isError: false });
  const notify = useCallback((text: string) => setStatus({ text, isError: false }), []);
  const setDoc = useCallback((next: StateMachineDocument) => {
    setDocState(next);
    try { persistSharedDocument(window.localStorage, bootstrap.sessionId, next); } catch { /* Storage may be unavailable or full. */ }
  }, [bootstrap.sessionId]);
  const persistView = useCallback((view: typeof bootstrap.view) => {
    try { persistWindowView(window.localStorage, bootstrap.sessionId, bootstrap.viewId, view); } catch { /* View preferences remain usable for this window. */ }
  }, [bootstrap.sessionId, bootstrap.viewId]);
  const openSubmachine = useCallback((regionId: string) => {
    if (doc) setDoc(doc);
    const viewId = `view-${globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36)}`;
    const url = makeSubmachineWindowUrl(window.location.href, bootstrap.sessionId, viewId, regionId);
    window.open(url, '_blank', 'popup,width=1100,height=780,noopener,noreferrer');
  }, [bootstrap.sessionId, doc, setDoc]);
  const editor = useDiagramInteraction(doc, setDoc, notify, {
    initialView: bootstrap.view,
    focusedSubmachineId: bootstrap.focusedSubmachineId,
    persistView,
    onOpenSubmachine: openSubmachine,
  });
  const fitNewWindow = useRef(Boolean(bootstrap.focusedSubmachineId && bootstrap.document && !window.localStorage.getItem(`${VIEW_STORAGE_PREFIX}${bootstrap.sessionId}:${bootstrap.viewId}`)));
  useEffect(() => {
    if (fitNewWindow.current && doc) {
      fitNewWindow.current = false;
      editor.fitToView(doc, bootstrap.view);
    }
  }, [doc, editor.fitToView, bootstrap.view]);
  const lastMetrics = useRef<LayoutMetrics | null>(null);
  // Defer O(E^2) metric recomputation while actively dragging so large graphs stay responsive.
  const metrics = useMemo(() => {
    if (!doc) {
      lastMetrics.current = null;
      return null;
    }
    if (editor.isDragging && lastMetrics.current) {
      return lastMetrics.current;
    }
    const evaluated = backend.evaluateLayout(doc);
    lastMetrics.current = evaluated;
    return evaluated;
  }, [doc, editor.isDragging]);

  const fail = (action: string, error: unknown) =>
    setStatus({ text: `${action}失敗：${error instanceof Error ? error.message : String(error)}`, isError: true });

  const open = (action: string, produce: () => OpenedDocument) => {
    try {
      const opened = produce();
      setDoc(opened.doc);
      setComparison(opened.comparison);
      editor.reset();
      const presentation = opened.doc.presentation;
      const savedView = presentation?.views[bootstrap.viewId]
        ?? (presentation?.activeViewId ? presentation.views[presentation.activeViewId] : undefined)
        ?? (presentation ? Object.values(presentation.views)[0] : undefined);
      const nextView = savedView ?? defaultView();
      editor.setViewState(nextView);
      if (!savedView) editor.fitToView(opened.doc, nextView);
      notify(opened.notice ?? `${action}完成。`);
    } catch (error) {
      fail(action, error);
    }
  };

  const [startOpenRequest] = useState(trackLatestRequest);

  const openFile = (action: string, file: File, parse: (text: string) => OpenedDocument) => {
    // A file chosen earlier may finish reading later; it must not replace the newer choice.
    const isLatest = startOpenRequest();
    file.text().then(
      (text) => {
        if (isLatest()) open(action, () => parse(text));
      },
      (error: unknown) => {
        if (isLatest()) fail(action, error);
      },
    );
  };

  const loadPreset = (index: number) => {
    startOpenRequest(); // any file still being read is now out of date
    open('載入範例', () => openPreset(presets[index]));
  };

  const save = () => {
    if (!doc) return;
    const otherViews: Record<string, typeof editor.viewState> = {};
    const prefix = `${VIEW_STORAGE_PREFIX}${bootstrap.sessionId}:`;
    for (let index = 0; index < window.localStorage.length; index++) {
      const key = window.localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      try {
        const view = parseStoredView(JSON.parse(window.localStorage.getItem(key) ?? 'null'), doc);
        if (view) otherViews[key.slice(prefix.length)] = view;
      } catch { /* Ignore malformed preferences from another window. */ }
    }
    otherViews[bootstrap.viewId] = editor.viewState;
    const saved = documentForSave(doc, otherViews, bootstrap.viewId);
    const url = URL.createObjectURL(new Blob([backend.exportDocument(saved)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = SAVE_FILE_NAME;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    notify(`已匯出 ${SAVE_FILE_NAME}。`);
  };

  const modeHint =
    editor.mode === 'add-state'
      ? '點畫布放置新狀態（Esc 取消）'
      : editor.mode === 'add-transition'
        ? editor.pendingSource
          ? '再點目標節點；點同一個節點會建立自環（Esc 取消）'
          : '先點來源節點（Esc 取消）'
        : '拖曳節點或空白處平移；滾輪縮放；畫布聚焦後按 1/2/3 切換階層；右鍵開啟區域選單';

  useEffect(() => {
    const url = new URL(window.location.href);
    let changed = false;
    if (!url.searchParams.has('smdDoc')) { url.searchParams.set('smdDoc', bootstrap.sessionId); changed = true; }
    if (!url.searchParams.has('smdView')) { url.searchParams.set('smdView', bootstrap.viewId); changed = true; }
    if (changed) window.history.replaceState(window.history.state, '', url);
  }, [bootstrap.sessionId, bootstrap.viewId]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== `hierarchical-smd:document:${bootstrap.sessionId}` || !event.newValue) return;
      try { setDocState(backend.loadSavedDocument(event.newValue)); } catch { /* Ignore malformed cross-window updates. */ }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [bootstrap.sessionId]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>State Machine Diagram Layout Editor</h1>
      </header>
      <Toolbar
        presetNames={presets.map((preset) => preset.name)}
        hasDocument={doc !== null}
        mode={editor.mode}
        onLoadPreset={loadPreset}
        onImportExternal={(file) => openFile('匯入外部 JSON', file, openExternalGraph)}
        onSave={save}
        onLoadSaved={(file) => openFile('載入儲存檔', file, openSavedDocument)}
        onAutoLayout={() => doc && open('自動排版', () => runAutoLayout(doc))}
        onFitView={() => doc && editor.fitToView(doc)}
        onModeChange={editor.setMode}
        hierarchyDepth={editor.viewState.hierarchyDepth}
        onHierarchyDepthChange={editor.setHierarchyDepth}
        focusedSubmachine={Boolean(editor.focusedSubmachineId)}
        showExternalConnections={editor.showExternalConnections}
        onToggleExternalConnections={editor.toggleExternalConnections}
      />
      <main className="app-main">
        <section className="canvas-area">
          <DiagramCanvas
            svgRef={editor.svgRef}
            graph={editor.graph}
            viewport={editor.viewport}
            selection={editor.selection}
            mode={editor.mode}
            pendingSource={editor.pendingSource}
            handlers={editor.handlers}
          />
          {!doc && <p className="canvas-hint">載入範例或匯入外部 JSON 開始</p>}
          {editor.menu && (
            <div className="context-menu" role="menu" style={{ left: editor.menu.x, top: editor.menu.y }}>
              <div className="context-menu-header">Submachine Display</div>
              {(editor.menu.displayMode === 'expanded'
                ? [['collapse', 'Collapse Submachine'], ['fade', 'Fade Submachine'], ['hide', 'Hide Submachine Contents'], ['open-window', 'Open in New Window']]
                : editor.menu.displayMode === 'faded' || editor.menu.displayMode === 'hidden'
                  ? [['restore', 'Show Submachine Normally'], ['collapse', 'Collapse Submachine'], ['open-window', 'Open in New Window']]
                  : editor.menu.displayMode === 'collapsed'
                    ? [['expand', 'Expand Submachine'], ['compact', 'Expand Compactly'], ['open-window', 'Open in New Window']]
                    : [['expand-full', 'Expand Submachine'], ['collapse', 'Collapse Submachine'], ['open-window', 'Open in New Window']]
              ).map(([action, label]) => (
                <button key={action} type="button" role="menuitem" onClick={() => editor.runMenuAction(action as Parameters<typeof editor.runMenuAction>[0])}>{label}</button>
              ))}
            </div>
          )}
        </section>
        <MetricsPanel current={metrics} comparison={comparison} />
      </main>
      <footer className="status-bar">
        <span role="status" className={status.isError ? 'error' : undefined}>
          {status.text}
        </span>
        <span className="mode-hint">{modeHint}</span>
      </footer>
    </div>
  );
}
