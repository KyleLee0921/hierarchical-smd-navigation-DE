import { describe, expect, it } from 'vitest';
import {
  attachNavigationForSave,
  bootstrapWindowSession,
  buildSubmachineWindowUrl,
  createDefaultNavigationState,
  saveSharedDocument,
  saveWindowNavigation,
  type StorageLike,
} from '../../src/editor/navigationStore';
import { sampleDoc } from './sampleDoc';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('navigationStore multi-window session persistence', () => {
  it('shares underlying document identity while isolating per-window viewport and depth', () => {
    const storage = new MemoryStorage();
    const doc = sampleDoc();

    const main = bootstrapWindowSession('', storage);
    saveSharedDocument(storage, main.docId, doc);
    saveWindowNavigation(storage, main.docId, main.winId, {
      ...createDefaultNavigationState(null),
      viewport: { x: 10, y: 20, scale: 0.8 },
      hierarchyDepth: 1,
    });

    const childUrl = buildSubmachineWindowUrl(
      'http://127.0.0.1:4179/',
      main.docId,
      'win-child-1',
      'work',
    );
    const child = bootstrapWindowSession(new URL(childUrl).search, storage);

    expect(child.docId).toBe(main.docId);
    expect(child.winId).toBe('win-child-1');
    expect(child.focusRegionId).toBe('work');
    expect(child.initialDoc?.nodes).toMatchObject(doc.nodes);
    expect(child.initialNav.hierarchyDepth).toBe(3);

    saveWindowNavigation(storage, child.docId, child.winId, {
      ...child.initialNav,
      viewport: { x: -50, y: 12, scale: 3.5 },
      showExternalConnections: false,
    });

    const bundled = attachNavigationForSave(
      doc,
      main.docId,
      main.winId,
      {
        ...createDefaultNavigationState(null),
        viewport: { x: 10, y: 20, scale: 0.8 },
        hierarchyDepth: 1,
      },
      storage,
    );

    expect(bundled.navigation?.activeWindowId).toBe(main.winId);
    expect(Object.keys(bundled.navigation?.windows ?? {}).sort()).toEqual(
      [main.winId, 'win-child-1'].sort(),
    );
    expect(bundled.navigation?.windows['win-child-1'].showExternalConnections).toBe(false);
  });

  it('falls back safely when URL focus region does not exist or stored nav is corrupted', () => {
    const storage = new MemoryStorage();
    const doc = sampleDoc();
    saveSharedDocument(storage, 'doc-1', doc);
    storage.setItem('smd-nav:win:doc-1:w1', '{broken-json');

    const boot = bootstrapWindowSession('?docId=doc-1&winId=w1&focus=nonexistent', storage);
    expect(boot.focusRegionId).toBeNull();
    expect(boot.initialDoc).not.toBeNull();
    expect(boot.initialNav).toEqual(createDefaultNavigationState(null));
  });
});
