import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { backend } from './editor/backend';
import { DiagramCanvas } from './editor/DiagramCanvas';
import {
  attachNavigationForSave,
  bootstrapWindowSession,
  buildSubmachineWindowUrl,
  createDefaultNavigationState,
  generateSessionToken,
  saveSharedDocument,
  saveWindowNavigation,
  SHARED_DOC_PREFIX,
} from './editor/navigationStore';
import { openPreset, presets } from './editor/presets';
import {
  openExternalGraph,
  openSavedDocument,
  runAutoLayout,
  trackLatestRequest,
  type OpenedDocument,
} from './editor/session';
import {
  useDiagramInteraction,
  type SubmachineMenuCommand,
} from './editor/useDiagramInteraction';
import type {
  LayoutComparison,
  LayoutMetrics,
  RegionDisplayMode,
  StateMachineDocument,
  WindowNavigationState,
} from './types/graph';
import { MetricsPanel } from './ui/MetricsPanel';
import { Toolbar } from './ui/Toolbar';

const SAVE_FILE_NAME = 'state-machine-layout.json';

function menuItemsForMode(mode: RegionDisplayMode): Array<[SubmachineMenuCommand, string]> {
  switch (mode) {
    case 'expanded':
      return [
        ['collapse', 'Collapse Submachine'],
        ['fade', 'Fade Submachine'],
        ['hide', 'Hide Submachine Contents'],
        ['open-window', 'Open Submachine in New Window'],
      ];
    case 'faded':
    case 'hidden':
      return [
        ['restore', 'Show Submachine Normally'],
        ['collapse', 'Collapse Submachine'],
        ['open-window', 'Open Submachine in New Window'],
      ];
    case 'collapsed':
      return [
        ['expand', 'Expand Submachine'],
        ['compact', 'Expand Compactly'],
        ['open-window', 'Open Submachine in New Window'],
      ];
    case 'compact':
      return [
        ['expand', 'Expand Submachine'],
        ['collapse', 'Collapse Submachine'],
        ['open-window', 'Open Submachine in New Window'],
      ];
  }
}

export function App() {
  const [session] = useState(() =>
    bootstrapWindowSession(window.location.search, window.localStorage),
  );
  const [doc, setDocState] = useState<StateMachineDocument | null>(session.initialDoc);
  const [comparison, setComparison] = useState<LayoutComparison | null>(null);
  const [status, setStatus] = useState({ text: '載入範例或匯入 JSON 開始。', isError: false });
  const notify = useCallback((text: string) => setStatus({ text, isError: false }), []);

  const setDoc = useCallback(
    (next: StateMachineDocument) => {
      setDocState(next);
      try {
        saveSharedDocument(window.localStorage, session.docId, next);
      } catch {
        // Ignore storage quota or private-browsing errors
      }
    },
    [session.docId],
  );

  const persistNav = useCallback(
    (nav: WindowNavigationState) => {
      try {
        saveWindowNavigation(window.localStorage, session.docId, session.winId, nav);
      } catch {
        // Window navigation remains functional in memory even if storage is unavailable
      }
    },
    [session.docId, session.winId],
  );

  const openSubmachineWindow = useCallback(
    (regionId: string) => {
      if (doc) setDoc(doc);
      const childWinId = generateSessionToken('win');
      const url = buildSubmachineWindowUrl(window.location.href, session.docId, childWinId, regionId);
      window.open(url, '_blank', 'popup,width=1120,height=780,noopener,noreferrer');
    },
    [doc, session.docId, setDoc],
  );

  const editor = useDiagramInteraction(doc, setDoc, notify, {
    initialNavigation: session.initialNav,
    onNavigationChange: persistNav,
    onOpenSubmachineWindow: openSubmachineWindow,
  });

  // Fit newly opened focused submachine windows once on mount.
  const shouldAutoFitChild = useRef(
    Boolean(session.focusRegionId && session.initialDoc && !session.hasStoredNav),
  );
  useEffect(() => {
    if (shouldAutoFitChild.current && doc) {
      shouldAutoFitChild.current = false;
      editor.fitToView(doc, session.initialNav);
    }
  }, [doc, editor.fitToView, session.initialNav]);

  // Keep URL query params populated so refreshing or spawning sub-windows preserves shared identity.
  useEffect(() => {
    const url = new URL(window.location.href);
    let dirty = false;
    if (!url.searchParams.has('docId')) {
      url.searchParams.set('docId', session.docId);
      dirty = true;
    }
    if (!url.searchParams.has('winId')) {
      url.searchParams.set('winId', session.winId);
      dirty = true;
    }
    if (dirty) {
      window.history.replaceState(window.history.state, '', url);
    }
  }, [session.docId, session.winId]);

  // Listen for shared document updates saved from sibling windows.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== `${SHARED_DOC_PREFIX}${session.docId}` || !event.newValue) return;
      try {
        setDocState(backend.loadSavedDocument(event.newValue));
      } catch {
        // Ignore malformed external updates
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [session.docId]);

  const lastMetrics = useRef<LayoutMetrics | null>(null);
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
    setStatus({
      text: `${action}失敗：${error instanceof Error ? error.message : String(error)}`,
      isError: true,
    });

  const open = (action: string, produce: () => OpenedDocument) => {
    try {
      const opened = produce();
      setDoc(opened.doc);
      setComparison(opened.comparison);
      editor.reset();

      const navBlock = opened.doc.navigation;
      const restoredNav =
        navBlock?.windows[session.winId] ??
        (navBlock?.activeWindowId ? navBlock.windows[navBlock.activeWindowId] : undefined) ??
        (navBlock ? Object.values(navBlock.windows)[0] : undefined);

      const nextNav = restoredNav ?? createDefaultNavigationState(null);
      editor.applyNavigationState(nextNav);
      if (!restoredNav) {
        editor.fitToView(opened.doc, nextNav);
      }
      notify(opened.notice ?? `${action}完成。`);
    } catch (error) {
      fail(action, error);
    }
  };

  const [startOpenRequest] = useState(trackLatestRequest);

  const openFile = (action: string, file: File, parse: (text: string) => OpenedDocument) => {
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
    startOpenRequest();
    open('載入範例', () => openPreset(presets[index]));
  };

  const save = () => {
    if (!doc) return;
    const withNav = attachNavigationForSave(
      doc,
      session.docId,
      session.winId,
      editor.navigationState,
      window.localStorage,
    );
    const url = URL.createObjectURL(
      new Blob([backend.exportDocument(withNav)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = SAVE_FILE_NAME;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    notify(`已匯出 ${SAVE_FILE_NAME}。`);
  };

  const focusedRegion = editor.focusRegionId
    ? doc?.regions.find((r) => r.id === editor.focusRegionId)
    : undefined;

  const modeHint =
    editor.mode === 'add-state'
      ? '點畫布放置新狀態（Esc 取消）'
      : editor.mode === 'add-transition'
        ? editor.pendingSource
          ? '再點目標節點；點同一個節點會建立自環（Esc 取消）'
          : '先點來源節點（Esc 取消）'
        : '拖曳空白處平移；滾輪或 Ctrl± 縮放；聚焦畫布按 1/2/3 切換層級；右鍵點擊邊界開啟子機選單';

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>State Machine Diagram Layout Editor</h1>
        {focusedRegion && (
          <span className="focus-badge" data-focused-region={focusedRegion.id}>
            Submachine: {focusedRegion.label ?? focusedRegion.id}
          </span>
        )}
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
        hierarchyDepth={editor.navigationState.hierarchyDepth}
        onHierarchyDepthChange={editor.setHierarchyDepth}
        isFocusedSubmachineWindow={Boolean(editor.focusRegionId)}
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
            <div
              className="context-menu"
              role="menu"
              style={{ left: editor.menu.x, top: editor.menu.y }}
            >
              <div className="context-menu-header">Submachine Display</div>
              {menuItemsForMode(editor.menu.displayMode).map(([cmd, label]) => (
                <button
                  key={cmd}
                  type="button"
                  role="menuitem"
                  onClick={() => editor.executeMenuCommand(cmd)}
                >
                  {label}
                </button>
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
