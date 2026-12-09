/**
 * Multi-window shared document identity & independent window navigation persistence.
 *
 * Each open browser window shares the same underlying StateMachineDocument via `docId`
 * in localStorage, while maintaining its own independent `WindowNavigationState`
 * keyed by `(docId, winId)`.
 */
import {
  MAX_VIEWPORT_SCALE,
  type RegionDisplayMode,
  type StateMachineDocument,
  type WindowNavigationState,
} from '../types/graph';
import { exportDocument, loadSavedDocument } from '../model/serialization';

export const SHARED_DOC_PREFIX = 'smd-nav:doc:';
export const WINDOW_STATE_PREFIX = 'smd-nav:win:';

export interface StorageLike {
  readonly length?: number;
  key?(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface WindowBootstrapContext {
  docId: string;
  winId: string;
  focusRegionId: string | null;
  initialDoc: StateMachineDocument | null;
  initialNav: WindowNavigationState;
  hasStoredNav: boolean;
}

const VALID_MODES = new Set<string>(['expanded', 'collapsed', 'faded', 'hidden', 'compact']);

export function generateSessionToken(prefix: string): string {
  const rand = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}`;
}

export function createDefaultNavigationState(focusRegionId: string | null = null): WindowNavigationState {
  return {
    viewport: { x: 0, y: 0, scale: 1 },
    hierarchyDepth: 3,
    focusRegionId,
    showExternalConnections: true,
    modeOverrides: {},
  };
}

export function validateWindowNavigationState(
  raw: unknown,
  doc: StateMachineDocument | null,
): WindowNavigationState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const vp = rec.viewport;
  if (!vp || typeof vp !== 'object' || Array.isArray(vp)) return null;
  const vpRec = vp as Record<string, unknown>;
  const x = vpRec.x;
  const y = vpRec.y;
  const scale = vpRec.scale;
  if (
    typeof x !== 'number' || !Number.isFinite(x) ||
    typeof y !== 'number' || !Number.isFinite(y) ||
    typeof scale !== 'number' || !Number.isFinite(scale) ||
    scale <= 0 || scale > MAX_VIEWPORT_SCALE
  ) {
    return null;
  }

  if (rec.hierarchyDepth !== 1 && rec.hierarchyDepth !== 2 && rec.hierarchyDepth !== 3) return null;
  if (typeof rec.showExternalConnections !== 'boolean') return null;

  const focusRegionId = typeof rec.focusRegionId === 'string' ? rec.focusRegionId : null;
  if (focusRegionId && doc && !doc.regions.some((r) => r.id === focusRegionId)) {
    return null;
  }

  if (!rec.modeOverrides || typeof rec.modeOverrides !== 'object' || Array.isArray(rec.modeOverrides)) {
    return null;
  }
  const knownRegionIds = new Set(doc?.regions.flatMap((r) => [r.id, r.submachineId ?? r.id]) ?? []);
  const modeOverrides: Record<string, RegionDisplayMode> = {};
  for (const [id, mode] of Object.entries(rec.modeOverrides as Record<string, unknown>)) {
    if (typeof mode !== 'string' || !VALID_MODES.has(mode)) return null;
    if (knownRegionIds.size > 0 && !knownRegionIds.has(id)) return null;
    modeOverrides[id] = mode as RegionDisplayMode;
  }

  return {
    viewport: { x, y, scale },
    hierarchyDepth: rec.hierarchyDepth,
    focusRegionId,
    showExternalConnections: rec.showExternalConnections,
    modeOverrides,
  };
}

export function bootstrapWindowSession(
  locationSearch: string,
  storage: StorageLike,
): WindowBootstrapContext {
  const params = new URLSearchParams(locationSearch);
  const docId = params.get('docId') || generateSessionToken('doc');
  const winId = params.get('winId') || `main-${docId}`;
  let focusRegionId: string | null = params.get('focus') || null;

  let initialDoc: StateMachineDocument | null = null;
  const rawDoc = storage.getItem(`${SHARED_DOC_PREFIX}${docId}`);
  if (rawDoc) {
    try {
      initialDoc = loadSavedDocument(rawDoc);
    } catch {
      initialDoc = null;
    }
  }

  if (focusRegionId && (!initialDoc || !initialDoc.regions.some((r) => r.id === focusRegionId))) {
    focusRegionId = null;
  }

  let storedNav: WindowNavigationState | null = null;
  const rawNav = storage.getItem(`${WINDOW_STATE_PREFIX}${docId}:${winId}`);
  if (rawNav) {
    try {
      storedNav = validateWindowNavigationState(JSON.parse(rawNav), initialDoc);
    } catch {
      storedNav = null;
    }
  }

  const hasStoredNav = storedNav !== null;
  const fromDoc = initialDoc?.navigation?.windows[winId] ?? null;
  let initialNav = storedNav ?? fromDoc ?? createDefaultNavigationState(focusRegionId);

  if (focusRegionId && initialNav.focusRegionId !== focusRegionId) {
    initialNav = { ...initialNav, focusRegionId };
  }

  return { docId, winId, focusRegionId, initialDoc, initialNav, hasStoredNav };
}

export function saveSharedDocument(
  storage: StorageLike,
  docId: string,
  doc: StateMachineDocument,
): void {
  storage.setItem(`${SHARED_DOC_PREFIX}${docId}`, exportDocument(doc));
}

export function saveWindowNavigation(
  storage: StorageLike,
  docId: string,
  winId: string,
  nav: WindowNavigationState,
): void {
  storage.setItem(`${WINDOW_STATE_PREFIX}${docId}:${winId}`, JSON.stringify(nav));
}

export function buildSubmachineWindowUrl(
  currentUrl: string,
  docId: string,
  childWinId: string,
  focusRegionId: string,
): string {
  const url = new URL(currentUrl);
  url.searchParams.set('docId', docId);
  url.searchParams.set('winId', childWinId);
  url.searchParams.set('focus', focusRegionId);
  return url.toString();
}

export function attachNavigationForSave(
  doc: StateMachineDocument,
  docId: string,
  activeWinId: string,
  activeNav: WindowNavigationState,
  storage?: StorageLike,
): StateMachineDocument {
  const windows: Record<string, WindowNavigationState> = {
    ...(doc.navigation?.windows ?? {}),
  };

  if (storage && typeof storage.length === 'number' && typeof storage.key === 'function') {
    const prefix = `${WINDOW_STATE_PREFIX}${docId}:`;
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const wId = k.slice(prefix.length);
      const raw = storage.getItem(k);
      if (!raw) continue;
      try {
        const parsed = validateWindowNavigationState(JSON.parse(raw), doc);
        if (parsed) windows[wId] = parsed;
      } catch {
        // Ignore unrelated or malformed entries
      }
    }
  }

  windows[activeWinId] = {
    ...activeNav,
    viewport: { ...activeNav.viewport },
    modeOverrides: { ...activeNav.modeOverrides },
  };

  return {
    ...doc,
    navigation: {
      version: 1,
      activeWindowId: activeWinId,
      windows,
    },
  };
}
