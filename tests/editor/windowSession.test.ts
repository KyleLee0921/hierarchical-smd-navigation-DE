import { describe, expect, it } from 'vitest';
import { documentForSave, makeSubmachineWindowUrl, persistSharedDocument, persistWindowView, readWindowBootstrap, VIEW_STORAGE_PREFIX, DOCUMENT_STORAGE_PREFIX, type KeyValueStorage } from '../../src/editor/windowSession';
import { exportDocument, loadSavedDocument } from '../../src/model/serialization';
import { sampleDoc } from './sampleDoc';

class MemoryStorage implements KeyValueStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe('window session contracts', () => {
  it('shares the semantic document but reads independent per-window viewport state', () => {
    const storage = new MemoryStorage();
    persistSharedDocument(storage, 'doc-1', sampleDoc());
    persistWindowView(storage, 'doc-1', 'window-a', { viewport: { x: 10, y: 20, scale: 2 }, hierarchyDepth: 2, showExternalConnections: true, displayOverrides: {} });
    persistWindowView(storage, 'doc-1', 'window-b', { viewport: { x: -30, y: 5, scale: 0.8 }, hierarchyDepth: 1, focusedSubmachineId: 'work', showExternalConnections: false, displayOverrides: {} });
    const first = readWindowBootstrap('?smdDoc=doc-1&smdView=window-a', storage);
    const second = readWindowBootstrap('?smdDoc=doc-1&smdView=window-b&submachine=work', storage);
    expect(first.document?.nodes.map((node) => node.id)).toEqual(['idle', 'load', 'save']);
    expect(first.view.viewport.scale).toBe(2);
    expect(second.view.viewport.scale).toBe(0.8);
    expect(second.view.focusedSubmachineId).toBe('work');
    expect(second.document?.edges.map((edge) => [edge.source, edge.target])).toEqual(sampleDoc().edges.map((edge) => [edge.source, edge.target]));
  });

  it('creates a nested-window URL without losing the app path or query values', () => {
    const url = new URL(makeSubmachineWindowUrl('https://example.test/app?theme=dark', 'doc', 'view-2', 'nested'));
    expect(url.pathname).toBe('/app');
    expect(url.searchParams.get('theme')).toBe('dark');
    expect(url.searchParams.get('smdDoc')).toBe('doc');
    expect(url.searchParams.get('smdView')).toBe('view-2');
    expect(url.searchParams.get('submachine')).toBe('nested');
  });

  it('ignores malformed stored documents and invalid per-window viewport values', () => {
    const storage = new MemoryStorage();
    storage.setItem(`${DOCUMENT_STORAGE_PREFIX}damaged`, '{not-json');
    storage.setItem(`${VIEW_STORAGE_PREFIX}damaged:view`, JSON.stringify({ viewport: { x: 0, y: 0, scale: 99999 }, hierarchyDepth: 2, showExternalConnections: true, displayOverrides: {} }));
    const bootstrap = readWindowBootstrap('?smdDoc=damaged&smdView=view', storage);
    expect(bootstrap.document).toBeNull();
    expect(bootstrap.view.viewport.scale).toBe(1);
  });

  it('saves all supplied independent view settings without changing the semantic graph', () => {
    const doc = sampleDoc();
    const saved = documentForSave(doc, { main: { viewport: { x: 0, y: 0, scale: 1 }, hierarchyDepth: 3, showExternalConnections: true, displayOverrides: {} } });
    expect(saved.presentation?.views.main.hierarchyDepth).toBe(3);
    expect(saved.edges).toEqual(doc.edges);
    expect(saved.nodes).toEqual(doc.nodes);
  });
});


it('round-trips an active view and deep zoom without resetting the viewport', () => {
  const view = { viewport: { x: -120, y: 90, scale: 256 }, hierarchyDepth: 2 as const, showExternalConnections: false, displayOverrides: { work: 'compact' as const } };
  const saved = documentForSave(sampleDoc(), { 'original-window': view }, 'original-window');
  const loaded = loadSavedDocument(exportDocument(saved));
  expect(loaded.presentation?.activeViewId).toBe('original-window');
  expect(loaded.presentation?.views['original-window']).toEqual(view);
  const storage = new MemoryStorage();
  persistSharedDocument(storage, 'doc', loaded);
  persistWindowView(storage, 'doc', 'original-window', view);
  expect(readWindowBootstrap('?smdDoc=doc&smdView=original-window', storage).view).toEqual(view);
});

it('imports the parallel D&E navigation format and preserves moved labels and bends', () => {
  const legacy = sampleDoc();
  const stored = {
    ...legacy,
    edges: legacy.edges.map(edge => ({ ...edge, labelOffset: { x: 345, y: 79 } })),
    regions: legacy.regions.map(r => ({ ...r, localLayout: {
      version: 1, nodes: {}, regions: {}, edgeWaypoints: { inner: [{ x: 190, y: 50 }] },
    } })),
    navigation: { version: 1, activeWindowId: 'nested', windows: {
      nested: { focusRegionId: 'work', viewport: { x: 20, y: -45, scale: 3.5 },
        modeOverrides: { work: 'compact' }, hierarchyDepth: 2, showExternalConnections: false },
    } },
  };
  const doc = loadSavedDocument(stored);
  expect(doc.presentation?.activeViewId).toBe('nested');
  expect(doc.presentation?.views.nested).toMatchObject({ focusedSubmachineId: 'work', hierarchyDepth: 2,
    displayOverrides: { work: 'compact' }, showExternalConnections: false, viewport: { x: 20, y: -45, scale: 3.5 } });
  expect(doc.edges[0].labelPosition).toEqual({ x: 345, y: 79 });
  expect(doc.regions[0].localLayout?.transitions.inner).toEqual([{ x: 190, y: 50 }]);
  expect(loadSavedDocument(exportDocument(doc))).toEqual(doc);
});

it('does not let a stale override from a hierarchical diagram poison a flat saved file', () => {
  const storage = new MemoryStorage();
  persistSharedDocument(storage, 'flat', { ...sampleDoc(), regions: [], nodes: sampleDoc().nodes.map(n => ({ ...n, regionId: null })) });
  persistWindowView(storage, 'flat', 'a', { viewport: { x: 5, y: 6, scale: 2 }, hierarchyDepth: 1,
    showExternalConnections: true, displayOverrides: { work: 'hidden' } });
  const recovered = readWindowBootstrap('?smdDoc=flat&smdView=a', storage);
  expect(recovered.hasSavedView).toBe(false);
  expect(recovered.view.displayOverrides).toEqual({});
});
